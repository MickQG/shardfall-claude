import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { UNIT_DEFS } from '../data/defs';
import { OWNER_COLORS } from '../render/colors';
import { BUILDING_RIGS, crystalShape } from './buildings3d';
import { addEnvironment, configureRenderer, configureSunShadow, createComposer, glowLevels, matchLights } from './lighting3d';
import { aimPoint, cameraAngle, FADE_IN_MS, FADE_OUT_MS, HQ_SPOT, SCENE_CAST, SCENE_FOV, SCENE_PITCH, sceneFraming, sceneSlots, shardPlan, TARGET_HEIGHT, type SceneFaction, type SceneSlot } from '../render/menuPlan';
import { bodyPose, restingMotion, rideMotion } from './motion';
import { castFromStandIns, Instancer } from './instancer';
import { GpuTimer } from './gpuTimer';
import { PR_MAX, ResolutionGovernor } from './resolution';
import { poseRig, rigStyle, rigTree, type RigDef, type RigPose, type RigTree } from './rig';
import { newMember, squadFigure, squadFootprint, stepSquad, type Crowd, type Footprint, type Member } from './squad3d';
import { UNIT_RIGS } from './units3d';
import { crystalMaterial, modelMaterials, setSurface } from './surface3d';
import { airY } from './air3d';
import { noiseNormalMap } from './noiseNormal';
import { patchedGroundTexture } from './terrain3d';
import { HAZE_COLOR } from './horizon3d';
import { CombatFx } from './fx3d';
import type { Built } from './kit';

/**
 * The live faction scene behind the menu (MENU-10, MENU-11): the picked faction's hero and every other unit kind standing in
 * a ring around its HQ on a patch of ground, in the in-game models with render-only idle motion, lit like a match (late
 * afternoon sun, cool ambient light, bloom). The camera circles the HQ slowly and close, one turn every 75 s, so each unit in turn stands large in front. Loaded with a dynamic import so
 * the menu appears before three.js arrives. Render-only: no sim, no unseeded randomness (a seeded hash makes the ground and the
 * idle wander), nothing is read from the game.
 */

export interface MenuSceneOptions {
  faction: SceneFaction;
  /** Draw once and hold still (Low quality, or reduced motion). */
  still: boolean;
  /** Surface detail on the models (R3D-23): High. Default true. */
  detail?: boolean;
  /** Show the harvesters' working effects (GPU particles): High, with motion. Default true while animating. */
  effects?: boolean;
  /** Called after the first frame is drawn, so the menu can retire its backdrop. */
  onReady?: () => void;
}

export interface MenuScene {
  readonly canvas: HTMLCanvasElement;
  /** Show the other faction: a crossfade of at most 0.6 s (or at once while holding still). */
  setFaction(f: SceneFaction): void;
  /** Hold still (draw once) or animate. */
  setStill(still: boolean): void;
  /** Surface detail and working effects follow the quality preset: on for High. */
  setDetail(on: boolean, effects?: boolean): void;
  /** Pause while the unit sheet covers the scene. */
  setPaused(paused: boolean): void;
  /** Stop drawing, free everything and release the WebGL context. */
  dispose(): void;
}

const SEED = 4242;
const FOV = SCENE_FOV;
const PITCH = SCENE_PITCH;
/** The sun is lower than a match's, for long shadows. */
const SUN_AT: readonly [number, number, number] = [-10, 8, 7];
/** Distance haze and the horizon of the dusk sky, per faction: halfway between the dusk tint and the match's horizon haze (R3D-25, `HAZE_COLOR`), so the menu and a match share one sky. */
const midHex = (a: number, b: number): number => new THREE.Color(a).lerp(new THREE.Color(b), 0.5).getHex();
export const HAZE: Record<SceneFaction, number> = { human: midHex(0x28304a, HAZE_COLOR), alien: midHex(0x3a3042, HAZE_COLOR), crystal: midHex(0x1f3646, HAZE_COLOR) };
/** The sky above the horizon: the haze colour darkened toward the top. */
export const SKY_TOP_SHADE = 0.8;
/** The farthest the camera stands from the HQ (a wide screen backs it off), tiles. Fog starts behind the stage and has swallowed the ground well before its edge. */
export const CAMERA_MAX_DIST = 30;
export const FOG_NEAR = 34;
export const FOG_FAR = 80;
export const GROUND_RADIUS = 160;
const GROUND: Record<SceneFaction, readonly [number, number, number]> = { human: [92, 90, 72], alien: [84, 70, 72], crystal: [66, 84, 92] };
/** Where a working harvester throws and drops: model-forward offsets (tiles ahead, up) of its cutter or maw, its hopper, and its tail. */
export const WORK_SPOTS = { metal: { cut: [1.2, 0.1], hop: [-0.1, 0.7], tail: [-0.7, 0.35] }, organic: { cut: [0.75, 0.06], hop: [0.55, 0.32], tail: [-0.8, 0.3] } } as const;

/**
 * How high a figure stands in the scene, tiles: an aircraft at its in-match flying height (`airY`, SHB-2: the Flicker
 * and the Choir higher than other aircraft), everything else on the ground. Before round 5 the aircraft stood on the
 * ground, and as they bobbed and banked they clipped into it (owner, 2026-12-06). The ground is flat, so the height is
 * the same wherever a squad wanders.
 */
export const figureLift = (def: RigDef): number => airY(def);

/** One mining cycle of the hauler, ms (as the unit sheet's preview). */
const MINE_MS = 2400;
const STILL: RigPose = { turret: 0, kick: 0, lunge: 0, pitch: 0, roll: 0, bob: 0, phase: 0, stride: 0, dist: 0, turnRate: 0, time: 0, reach: 0, walker: false };

/** One drawn part of a figure: its node, and the batches it is drawn in (MENU-17). */
interface DrawnPart {
  obj: THREE.Object3D;
  litKey: string;
  lit: THREE.BufferGeometry | null;
  mat: THREE.Material;
  glowKey: string;
  glow: THREE.BufferGeometry | null;
  glowMat: THREE.Material;
  stand: THREE.BufferGeometry | null;
}

/** Half the side of the sun's shadow box, tiles: it covers the whole ring of units and the shard field around the HQ (MENU-17). */
export const MENU_SHADOW_HALF = 13;

/** The sun's shadows are redrawn every this many frames while the scene moves (MENU-17): it only breathes and sways. */
export const MENU_SHADOW_EVERY = 2;

interface Figure {
  def: RigDef;
  trees: RigTree[];
  members: Member[];
  /** A squad's figure footprint (SQD-9), and the squads near it whose figures its own ease clear of. */
  fp: Footprint | null;
  crowd: Crowd | null;
  near: Crowd[];
  group: THREE.Group;
  heading: number;
  x: number;
  z: number;
  seed: number;
  building: boolean;
  /** The hauler: mines the shard field (cutter turning, bed filling, a chomp for the Gorger). */
  working?: boolean;
}

/** A vertical gradient from `horizon` (bottom) to a darker `top`, for the sky. */
function skyTexture(horizon: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 128;
  const g = c.getContext('2d')!;
  const base = new THREE.Color(horizon);
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, `#${base.clone().multiplyScalar(SKY_TOP_SHADE).getHexString()}`);
  grad.addColorStop(1, `#${base.getHexString()}`);
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The match's ground look (R3D-24) on the menu's patch of ground: `GROUND_TILES` tiles square, mirrored outward under the fog. */
export const GROUND_TILES = 48;
function groundTexture(rgb: readonly [number, number, number]): THREE.DataTexture {
  const tex = patchedGroundTexture(rgb, GROUND_TILES);
  const t = new THREE.DataTexture(tex.data, tex.width, tex.height, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  // The disc's UV spans its diameter once: repeat so one texture is GROUND_TILES tiles wide, centred on the HQ.
  const rep = (2 * GROUND_RADIUS) / GROUND_TILES;
  t.repeat.set(rep, rep);
  t.offset.set(0.5 - 0.5 * rep, 0.5 - 0.5 * rep);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

class Scene3d implements MenuScene {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 160);
  private composer: EffectComposer;
  private mats: ReturnType<typeof modelMaterials>;
  private metal: THREE.MeshStandardMaterial;
  private organic: THREE.MeshStandardMaterial;
  private crystal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.25, emissive: 0x0c3a34 });
  /** The Shardborn's own crystal material (SHB-4), as the match draws them. */
  private facet = crystalMaterial();
  private glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new THREE.Color().setScalar(glowLevels(true).glow) });
  private hiveGlow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new THREE.Color().setScalar(glowLevels(true).hive) });
  private groundMat = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0, normalMap: noiseNormalMap(128, 8, 5, 1), normalScale: new THREE.Vector2(0.7, 0.7) });
  /** The harvesters' chips and grit (R3D-19): GPU particles, High with motion only. */
  private fx: CombatFx | null = null;
  private fxAllowed: boolean;
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private gritAt = 0;
  private stage = new THREE.Group();
  /** Geometry owned by the ground (index 0) and by the current stage. */
  private geos: THREE.BufferGeometry[] = [];
  private figures: Figure[] = [];
  private crystalGeo = new Map<string, { lit?: THREE.BufferGeometry | null; glow?: THREE.BufferGeometry | null }>();
  private target = new THREE.Vector3();
  private faction: SceneFaction;
  private still: boolean;
  private paused = false;
  private raf = 0;
  private t0 = 0;
  private last = 0;
  private time = 0;
  private swap = 0;
  private timer = 0;
  private gone = false;
  private ro: ResizeObserver;
  private w = 0;
  private h = 0;
  /** How far the camera stands from the HQ so the ring clears the panel (MENU-11), tiles. */
  private dist = 30;
  /** A camera angle forced by a test (radians), or null to follow the orbit. */
  private forced: number | null = null;
  /** The figures' parts, drawn through instanced batches with the match's shadow stand-ins (MENU-17). */
  private parts: DrawnPart[] = [];
  private figInst: Instancer | null = null;
  private frameNo = 0;
  /** Sharpness follows the frame rate as in the match (PERF-2, MENU-17). */
  private res = new ResolutionGovernor(Math.min(PR_MAX, window.devicePixelRatio || 1));
  private gpuTimer: GpuTimer;

  constructor(private host: HTMLElement, o: MenuSceneOptions) {
    this.faction = o.faction;
    this.fxAllowed = o.effects !== false && o.detail !== false;
    this.mats = modelMaterials(o.detail !== false);
    this.metal = this.mats.metal;
    this.organic = this.mats.organic;
    this.still = o.still;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    configureRenderer(this.renderer);
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.autoUpdate = false;
    castFromStandIns(this.renderer);
    this.gpuTimer = new GpuTimer(this.renderer.getContext());
    this.canvas = this.renderer.domElement;
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity .45s ease-out';
    host.appendChild(this.canvas);
    const { sun, hemi } = matchLights();
    sun.color.setHex(0xffcf9c);
    sun.intensity = 2.7;
    hemi.intensity = 0.8;
    // One shadow map: the ring of units and the shard field, loose crystals included, are about 26 tiles across.
    configureSunShadow(sun, MENU_SHADOW_HALF, 1024, 40);
    // The sun stands over the HQ for good: its shadow box covers the whole ring and field, so the orbit never moves the
    // shadow map and shadows neither crawl nor need redrawing for the camera (MENU-17).
    sun.position.set(HQ_SPOT.x + SUN_AT[0], SUN_AT[1], HQ_SPOT.z + SUN_AT[2]);
    sun.target.position.set(HQ_SPOT.x, 0, HQ_SPOT.z);
    this.scene.add(hemi, sun, sun.target, this.stage);
    addEnvironment(this.scene, this.renderer);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(GROUND_RADIUS, 64).rotateX(-Math.PI / 2), this.groundMat);
    ground.receiveShadow = true;
    this.geos.push(ground.geometry);
    const nm = this.groundMat.normalMap!;
    nm.repeat.set((2 * GROUND_RADIUS) / 3, (2 * GROUND_RADIUS) / 3);
    this.scene.add(ground);
    this.composer = createComposer(this.renderer, this.scene, this.camera);
    this.build(this.faction);
    // A test hook: dispatch `shardfall-orbit` with an angle in `detail` (radians), or null to follow the orbit again.
    this.canvas.addEventListener('shardfall-orbit', (e) => {
      this.forced = (e as CustomEvent<number | null>).detail;
      this.draw(this.time);
    });
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(host);
    this.fit();
    // Draw the first frame (the shaders compile now), then show it.
    this.draw(0);
    o.onReady?.();
    requestAnimationFrame(() => {
      if (!this.gone) this.canvas.style.opacity = '1';
    });
    if (!this.still) this.loop();
  }

  private clearStage(): void {
    this.stage.traverse((o) => (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).dispose());
    this.stage.clear();
    this.parts = [];
    for (const g of this.geos.splice(1)) g.dispose();
    this.figures = [];
  }

  /**
   * Record a model's parts to be drawn at its tree's nodes, as the match does (MENU-17): each shape is built once per
   * build and drawn through an instanced batch, casting its shadow from the shape's low-detail stand-in (PERF-4).
   */
  private dress(def: RigDef, kind: string, tree: RigTree, hive: boolean, shapes: Map<string, Built>): void {
    const team = OWNER_COLORS[0] ?? 0xffffff;
    const style = rigStyle(def);
    const lit = style === 'crystal' ? this.facet : style === 'organic' ? this.organic : this.metal;
    for (const d of tree.drawn) {
      const make = def.shapes[d.geo];
      if (!make) continue;
      const key = `${kind}/${d.geo}`;
      let b = shapes.get(key);
      if (!b) {
        b = make().build(team);
        shapes.set(key, b);
        for (const g of [b.lit, b.glow, b.shadow]) if (g) this.geos.push(g);
      }
      this.parts.push({ obj: d.obj, litKey: `${key}|L`, lit: b.lit, mat: lit, glowKey: `${key}|G`, glow: b.glow, glowMat: hive ? this.hiveGlow : this.glow, stand: b.shadow ?? null });
    }
  }

  /** Queue every figure's parts at their nodes' current places (MENU-17). */
  private drawParts(): void {
    const inst = this.figInst;
    if (!inst) return;
    this.stage.updateMatrixWorld();
    inst.begin();
    for (const p of this.parts) {
      if (p.lit) inst.push(p.litKey, p.lit, p.mat, true, p.obj.matrixWorld, undefined, 0, p.stand);
      if (p.glow) inst.push(p.glowKey, p.glow, p.glowMat, false, p.obj.matrixWorld);
    }
    inst.end();
  }

  private build(f: SceneFaction): void {
    this.clearStage();
    this.canvas.dataset.faction = f;
    const haze = HAZE[f];
    (this.scene.background as THREE.Texture | null)?.dispose();
    this.scene.background = skyTexture(haze);
    this.scene.fog = new THREE.Fog(haze, FOG_NEAR, FOG_FAR);
    this.groundMat.map?.dispose();
    this.groundMat.map = groundTexture(GROUND[f]);
    this.groundMat.needsUpdate = true;
    const cast = SCENE_CAST[f];
    const slots = sceneSlots(f);
    this.figInst = new Instancer(this.stage);
    const shapes = new Map<string, Built>();
    const add = (kind: string, s: SceneSlot, i: number): Figure | null => {
      const building = !!BUILDING_RIGS[kind];
      const make = UNIT_RIGS[kind] ?? BUILDING_RIGS[kind];
      if (!make) return null;
      const def = make();
      const n = building ? 1 : (UNIT_DEFS[kind]?.squad ?? 1);
      const group = new THREE.Group();
      const trees: RigTree[] = [];
      for (let k = 0; k < n; k++) {
        const tree = rigTree(def);
        this.dress(def, kind, tree, building && kind.startsWith('ali_'), shapes);
        tree.root.scale.setScalar(def.scale ?? 1);
        group.add(tree.root);
        trees.push(tree);
      }
      group.position.set(s.x, 0, s.z);
      this.stage.add(group);
      const seed = SEED + i * 17;
      // Squads stand and wander in their match formation, spaced by their footprint (SQD-9, SQD-12).
      const fp = n > 1 ? squadFootprint(kind, def) : null;
      const members = n > 1 ? trees.map((_, k) => newMember({ x: s.x, z: s.z, heading: s.heading, seed }, k, n, fp)) : [];
      const crowd = n > 1 ? { members, alive: n, fp } : null;
      const fig: Figure = { def, trees, members, fp, crowd, near: [], group, heading: s.heading, x: s.x, z: s.z, seed, building };
      this.figures.push(fig);
      return fig;
    };
    add(cast.hq, { x: HQ_SPOT.x, z: HQ_SPOT.z, heading: 0 }, 9);
    add(cast.hero, slots[cast.hero]!, 0);
    cast.others.forEach((k, i) => add(k, slots[k]!, i + 1));
    const hauler = add(cast.hauler, slots[cast.hauler]!, 8);
    if (hauler) hauler.working = true;
    // Each squad eases clear of the figures of squads standing near it, as in a match (SQD-9).
    for (const f of this.figures) {
      if (!f.crowd) continue;
      for (const o of this.figures) if (o !== f && o.crowd && Math.hypot(o.x - f.x, o.z - f.z) < 3) f.near.push(o.crowd);
    }
    // The shard field beside the HQ and loose crystals in front: the match's crystal models and material, instanced.
    const inst = new Instancer(this.stage);
    inst.begin();
    const plan = shardPlan(f);
    for (const c of [...plan.field, ...plan.loose]) {
      const key = `crystal/${c.level}v${c.variant}`;
      let b = this.crystalGeo.get(key);
      if (!b) {
        b = crystalShape(c.level, c.variant * 31 + c.level).build(0);
        this.crystalGeo.set(key, b);
        for (const g of [b.lit, b.glow]) if (g) this.geos.push(g);
      }
      const m = new THREE.Matrix4().makeRotationY(c.yaw).setPosition(c.x, 0, c.z);
      if (b.lit) inst.push(`${key}|L`, b.lit, this.crystal, true, m);
      if (b.glow) inst.push(`${key}|G`, b.glow, this.glow, false, m);
    }
    inst.end();
    this.crystalGeo.clear();
    this.target.set(HQ_SPOT.x, TARGET_HEIGHT, HQ_SPOT.z);
    this.pose(0, 0.016);
  }

  /** The point `fwd` ahead of a figure and `up` above the ground, into `out`. */
  private ahead(f: Figure, spot: readonly [number, number], out: THREE.Vector3): THREE.Vector3 {
    const s = f.def.scale ?? 1;
    return out.set(f.x + Math.cos(f.heading) * spot[0] * s, spot[1] * s, f.z + Math.sin(f.heading) * spot[0] * s);
  }

  /** The working hauler's chips and grit at the cutter or maw, and a puff of grit at its tail now and then (R3D-19). */
  private workFx(f: Figure, now: number): void {
    const fx = this.fx;
    if (!fx) return;
    const spots = WORK_SPOTS[f.def.organic ? 'organic' : 'metal'];
    fx.harvest(1, this.ahead(f, spots.cut, this.v), this.ahead(f, spots.hop, this.v2), !!f.def.organic, false, now);
    if (!f.def.organic && now - this.gritAt > 320) {
      this.gritAt = now;
      fx.dust(this.ahead(f, spots.tail, this.v), 0.7, now);
    }
  }

  /** The effects layer: made on first use, only when allowed and animating. */
  private ensureFx(): CombatFx | null {
    if (!this.fxAllowed || this.still) {
      if (this.fx) this.fx.root.visible = false;
      return null;
    }
    if (!this.fx) {
      this.fx = new CombatFx();
      this.fx.setLights(false);
      this.scene.add(this.fx.root);
      this.fx.setScale((this.h * this.renderer.getPixelRatio()) / (2 * Math.tan((FOV * Math.PI) / 360)));
    }
    this.fx.root.visible = true;
    return this.fx;
  }

  /** Idle motion for every figure at `now` ms: breathing and sway from the game's own body model, squads that wander. */
  private pose(now: number, dt: number): void {
    this.ensureFx();
    for (const f of this.figures) {
      if (f.working && !f.building) this.workFx(f, now);
      const def = f.def;
      const walker = def.move === 'walker';
      const squad = f.members.length > 0;
      // The shared squad step (SQD-12): the same formation, spacing, facing and walk as in a match.
      if (squad) stepSquad(f.members, { x: f.x, z: f.z, vx: 0, vz: 0, heading: f.heading, aiming: false, aim: f.heading, alive: f.members.length, t: now, dt, seed: f.seed, free: () => true, fp: f.fp, others: f.near });
      f.trees.forEach((tree, i) => {
        const mm = squad ? f.members[i]! : null;
        const m = mm ? mm.motion : restingMotion(f.heading);
        const lift = f.building ? 0 : figureLift(def);
        if (mm) {
          tree.root.position.set(mm.x - f.x, lift, mm.z - f.z);
          tree.root.rotation.set(0, -mm.yaw, 0);
        } else {
          tree.root.position.set(0, lift, 0);
          tree.root.rotation.set(0, -f.heading, 0);
        }
        if (f.building) {
          poseRig(tree, { ...STILL, time: now });
          return;
        }
        // A strolling figure walks (its stride follows the ground it covers), as in a match (SQD-12).
        const gait = mm ? squadFigure(def, mm, i, f.seed, now) : null;
        const pose = gait ?? bodyPose(def.move, m, 0, now, f.seed + i, def.walk);
        const work = f.working ? { load: ((now + f.seed * 97) % MINE_MS) / MINE_MS, drum: (now / 1000) * 14, head: 1, feed: 1 } : null;
        if (def.ride) {
          const ride = rideMotion(def.ride, m.stride, now, f.seed + i);
          pose.pitch += ride.pitch;
          pose.roll += ride.roll;
          pose.bob += ride.bob;
        }
        const walk = gait ? { phase: gait.phase, stride: gait.stride, dist: gait.dist, turnRate: gait.turnRate, crouch: gait.crouch } : { phase: i * 1.7 };
        poseRig(tree, { ...STILL, turret: 0.3 * Math.sin(now / 2600 + f.seed), pitch: pose.pitch, roll: pose.roll, bob: pose.bob, time: now, reach: def.radius * 0.25, walker, ...walk, ...work });
      });
    }
    this.drawParts();
  }

  private fit(): void {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(this.res.max);
    this.renderer.setSize(w, h, false);
    this.fitBuffers();
    const pr = this.res.ratio;
    this.camera.aspect = w / h;
    this.frameGroup();
    this.fx?.setScale((h * pr) / (2 * Math.tan((FOV * Math.PI) / 360)));
    if (this.still || this.paused) this.draw(this.time);
  }

  /**
   * Size the post-processing buffers to the governor's ratio (PERF-2): the canvas keeps its size and the last pass scales
   * up to it, so a change of sharpness costs no slow frame (PERF-3).
   */
  private fitBuffers(): void {
    this.composer.setPixelRatio(this.res.ratio);
    this.composer.setSize(Math.max(1, this.w), Math.max(1, this.h));
  }

  /** Frame the whole group in the free strip right of the panel from 1600 px up (MENU-11): back off and shift the picture right. */
  private frameGroup(): void {
    const { dist, shift } = sceneFraming(this.w, this.h);
    this.dist = Math.min(CAMERA_MAX_DIST, dist);
    this.camera.setViewOffset(this.w, this.h, -shift, 0, this.w, this.h);
    this.camera.updateProjectionMatrix();
  }

  /** Place the camera `t` seconds into the orbit (or at the fixed angle while holding still) and draw. */
  private draw(t: number, shadows = true): void {
    if (this.gone) return;
    const a = this.forced ?? cameraAngle(t, this.still);
    const d = this.dist;
    const cp = Math.cos(PITCH);
    // Aim between the HQ and the unit nearest the camera, so that unit stands large in the middle with the HQ behind it.
    const aim = aimPoint(this.faction, a);
    this.target.set(aim.x, TARGET_HEIGHT, aim.z);
    this.camera.position.set(this.target.x + Math.cos(a) * cp * d, this.target.y + Math.sin(PITCH) * d, this.target.z + Math.sin(a) * cp * d);
    this.camera.lookAt(this.target);
    if (shadows) this.renderer.shadowMap.needsUpdate = true;
    this.composer.render();
  }

  private loop(): void {
    cancelAnimationFrame(this.raf);
    if (this.gone || this.still || this.paused) return;
    this.last = 0;
    this.t0 = 0;
    const frame = (now: number): void => {
      if (this.gone || this.still || this.paused) return;
      if (!this.t0) this.t0 = now - this.time * 1000;
      const interval = this.last ? now - this.last : 0;
      const dt = this.last ? Math.min(0.05, interval / 1000) : 0.016;
      this.last = now;
      this.time = (now - this.t0) / 1000;
      const cpu0 = performance.now();
      this.pose(now, dt);
      this.fx?.update(now, dt);
      const prep = performance.now() - cpu0;
      this.gpuTimer.begin();
      this.draw(this.time, this.frameNo++ % MENU_SHADOW_EVERY === 0);
      this.gpuTimer.end();
      this.gpuTimer.poll();
      if (interval > 0 && this.res.step(interval, prep, this.gpuTimer.ms)) this.fitBuffers();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  setFaction(f: SceneFaction): void {
    if (f === this.faction || this.gone) return;
    this.faction = f;
    const token = ++this.swap;
    clearTimeout(this.timer);
    const apply = (): void => {
      if (this.gone || token !== this.swap) return;
      this.build(f);
      this.frameGroup();
      this.draw(this.time);
      this.canvas.style.opacity = '1';
    };
    // Held still, or the unit sheet is up: swap at once. Otherwise fade out, swap, fade in (MENU-10: within 0.6 s).
    if (this.still || this.paused) {
      apply();
      return;
    }
    this.canvas.style.transition = `opacity ${FADE_OUT_MS}ms ease-in`;
    this.canvas.style.opacity = '0';
    this.timer = window.setTimeout(() => {
      this.canvas.style.transition = `opacity ${FADE_IN_MS}ms ease-out`;
      apply();
    }, FADE_OUT_MS);
  }

  setStill(still: boolean): void {
    if (still === this.still || this.gone) return;
    this.still = still;
    if (still) {
      cancelAnimationFrame(this.raf);
      this.ensureFx();
      this.draw(this.time);
    } else this.loop();
  }

  setDetail(on: boolean, effects = on): void {
    if (this.gone) return;
    this.fxAllowed = on && effects;
    setSurface(this.metal, 'metal', on);
    setSurface(this.organic, 'organic', on);
    this.metal.needsUpdate = this.organic.needsUpdate = true;
    this.ensureFx();
    if (this.still || this.paused) this.draw(this.time);
  }

  setPaused(paused: boolean): void {
    if (paused === this.paused || this.gone) return;
    this.paused = paused;
    if (paused) cancelAnimationFrame(this.raf);
    else this.loop();
  }

  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.timer);
    this.ro.disconnect();
    this.clearStage();
    for (const g of this.geos) g.dispose();
    this.groundMat.map?.dispose();
    (this.scene.background as THREE.Texture | null)?.dispose();
    for (const m of [this.metal, this.organic, this.crystal, this.facet, this.glow, this.hiveGlow, this.groundMat]) m.dispose();
    this.scene.environment?.dispose();
    this.fx?.root.removeFromParent();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}

/** Mount the faction scene in `host`. Throws if WebGL is unavailable; the caller then keeps the drifting backdrop. */
export function mountMenuScene(host: HTMLElement, o: MenuSceneOptions): MenuScene {
  return new Scene3d(host, o);
}

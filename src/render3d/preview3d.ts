import * as THREE from 'three';
import { UNIT_DEFS, type UnitDef } from '../data/defs';
import { OWNER_COLORS } from '../render/colors';
import { FP, TICKS_PER_SECOND } from '../sim';
import { chargeDelay, CombatFx, focusJunction, LOOKS, RAIL_CHARGE_MS } from './fx3d';
import { bodyPose, elevationReady, ELEV_DOWN_MS, ELEV_UP_MS, elevTarget, HEAD_MS, rideMotion, slew, missileLaunchAt, podOpen, salvoOf, POD_OPEN_MS, follow, heroHeave, SQUAD_SMOOTH_TIME, gaitPhase, gunYaw, readyToFire, restingMotion, stepMotion, turnToward, turretOnBody, TURRET_RATE, walkerFacing, type Follow, type MotionState } from './motion';
import { bodyTurnsToAim, flyExtra, poseRig, recoil, rigStyle, rigTree, strikeAfter, strikeSideOf, turretReach, type RigDef, type RigStyle, type RigTree } from './rig';
import { newMember, slot, squadFigure, squadFootprint, stepSquad, type Footprint, type Member } from './squad3d';
import { BUILDING_RIGS } from './buildings3d';
import { UNIT_RIGS } from './units3d';
import { crystalMaterial, modelMaterials } from './surface3d';
import { extremePoints, fitPicture, viewDir, type V3 } from './iconFit';

/**
 * Unit previews for the unit sheet (INF-6, INF-8): one small three.js scene that shows a unit's in-game model on a
 * plinth, turning slowly and cycling between moving and working, plus still pictures of every model for the sheet's
 * list. One WebGL context serves both. Render-only; nothing here touches the sim.
 *
 * The unit moves the way it does in a match: a virtual position travels a weaving path at the unit's real speed and
 * the game's own code turns that into motion (the follow spring, hull turning, squat, banking and gait from
 * `motion.ts`, squad members from `squad3d.ts`), while the plinth keeps the unit in the middle like a treadmill.
 * Armed units then fire with the game's muzzle flashes and shots (`fx3d.ts`); harvesters mine and unload instead.
 */

/** Camera field of view, degrees, and its elevation above the plinth, radians. */
export const PREVIEW_FOV = 30;
export const PREVIEW_PITCH = 0.42;
/** Turntable speed, radians per second. */
export const SPIN = 0.45;
/** The yaw a unit starts the sheet's turn at: its front three-quarter faces the camera (the camera stands at azimuth about 0.76), so a hauler's cargo bed and a Gorger's claws show from the first moment. */
export const START_YAW = -0.2;
/** How high an aircraft flies over the plinth in a preview, tiles: lower than in a match (AIR_Y), so it stays in the picture. */
const PREVIEW_AIR_Y = 0.5;
/** An aircraft's lift over the plinth in a preview; nothing else is lifted. */
const airLift = (def: RigDef): number => (def.move === 'air' ? PREVIEW_AIR_Y + flyExtra(def) * 0.6 : 0);

/** One cycle, ms: moving, coming to a stop, then working (firing, or mining and unloading). */
export const MOVE_MS = 3400;
export const SETTLE_MS = 500;
export const MINE_MS = 2400;
export const CYCLE_MS = 7600;
/** How long a harvester tips out its load, ms (the rest of its unload beat the bed settles back). */
export const UNLOAD_MS = 900;

/**
 * Camera distance that fits a sphere of `radius` in view, `margin` times its size, through the narrower of the vertical
 * and horizontal fields of view of a canvas `aspect` wide (pure).
 */
export function fitDistance(radius: number, aspect = 1, margin = 1.12, fovDeg = PREVIEW_FOV): number {
  const v = (fovDeg * Math.PI) / 180;
  const h = 2 * Math.atan(Math.tan(v / 2) * aspect);
  return (radius * margin) / Math.sin(Math.min(v, h) / 2);
}

export type PreviewAct = 'move' | 'settle' | 'fire' | 'mine' | 'unload';

/**
 * What a preview shows at time `t` (ms since it opened), pure: it moves along a weaving course (`steer`, the
 * direction of travel in radians), stops, then works. Armed units fire; harvesters, which have no weapon, mine and
 * then unload. `into` is how long the current beat has run, ms.
 */
export function previewBeat(t: number, harvester: boolean): { act: PreviewAct; into: number; steer: number } {
  const c = ((t % CYCLE_MS) + CYCLE_MS) % CYCLE_MS;
  if (c < MOVE_MS) return { act: 'move', into: c, steer: 0.55 * Math.sin((2 * Math.PI * c) / MOVE_MS) };
  if (c < MOVE_MS + SETTLE_MS) return { act: 'settle', into: c - MOVE_MS, steer: 0 };
  const w = c - MOVE_MS - SETTLE_MS;
  if (!harvester) return { act: 'fire', into: w, steer: 0 };
  return w < MINE_MS ? { act: 'mine', into: w, steer: 0 } : { act: 'unload', into: w - MINE_MS, steer: 0 };
}

/** A unit's speed in a match, tiles per second (its definition's speed is fixed-point units per tick). */
export const tilesPerSecond = (speed: number): number => (speed * TICKS_PER_SECOND) / FP;

/**
 * The preview's travel pace as a share of match speed (INF-6). The close-up camera makes match speed look hurried, so
 * the unit strolls at under half of it; the gait, turning and body motion still come from the game's own code.
 */
export const PREVIEW_PACE = 0.42;

/** Time between a unit's shots in a match, ms (its weapon cooldown), but at least 450 ms so each one reads. */
export const shotEvery = (d: Pick<UnitDef, 'weapon'>): number => Math.max(450, ((d.weapon?.cooldown ?? 20) * 1000) / TICKS_PER_SECOND);

/** The Focus demo's loop (spec 035), ms: beams come on, are held, then go off; and how often a held beam is renewed. */
export const FOCUS_CYCLE_MS = 4600;
export const FOCUS_ON_MS = 500;
export const FOCUS_OFF_MS = 3400;
const FOCUS_TICK_MS = 250;
/** The Focus demo's target dummy's height, tiles. */
const FOCUS_DUMMY_H = 0.9;

/**
 * Where the Focus demo (spec 035) stands its lenses and target, tiles on the ground (x, z): the lead lens, two feeding
 * lenses a couple of tiles behind it to either side (within Focus's 4 tiles), and the target dummy ahead of the lead.
 */
export function focusLayout(): { lead: readonly [number, number]; feeders: readonly (readonly [number, number])[]; target: readonly [number, number] } {
  return { lead: [0, 0], feeders: [[-1.5, -1.4], [-1.5, 1.4]], target: [4.2, 0] };
}

/**
 * Where figure `i` of a squad of `n` stands on the plinth in its still pose, tiles: the squad's own firing line as in a
 * match (SQD-12), where some kneel, spaced by its figures' body footprint (`fp`) so no two touch (HVY-8, SQD-9).
 */
export function previewSlot(i: number, n: number, fp: Footprint | null): [number, number] {
  return slot('fire', i, n, fp);
}

/** The footprint a squad kind's figures keep apart by (HVY-8, SQD-9): every squad's, none for a lone unit. */
export function spacedFootprint(kind: string, def: RigDef): Footprint | null {
  const d = UNIT_DEFS[kind];
  return d && (d.squad ?? 1) > 1 ? squadFootprint(kind, def) : null;
}

/** How far to the side of its heading a preview aims while it fires, radians: a steady aim, held for the burst (SQD-12). */
export const PREVIEW_AIM = 0.35;

interface Model {
  kind: string;
  group: THREE.Group;
  trees: RigTree[];
  def: RigDef;
  radius: number;
  centreY: number;
  /** A squad's figure footprint, by which its figures stand apart (HVY-8, SQD-9); null for a lone unit. */
  fp: Footprint | null;
}

/** A playing preview's state: the same quantities the game keeps for a unit on the map (view3d's UnitObj). */
interface Live {
  /** The virtual position the unit travels to, and its drawn (spring-followed) position, tiles. */
  tx: number;
  tz: number;
  follow: Follow;
  motion: MotionState;
  members: Member[];
  figureYaw: number;
  turretYaw: number;
  aim: number;
  lastFire: number[];
  lunge: number;
  /** When its last claw blow began and how many it has thrown, so the arms alternate (R3D-37). */
  strikeAt: number;
  strikes: number;
  nextShot: number;
  muzzleTurn: number;
  /** Shots due, by figure; `muzzle` picks a salvo shot's own muzzle (the Monolith's shards, spec 035), `charge` how long it glows first (SHB-45). */
  pending: { at: number; figure: number; muzzle?: number; charge?: number }[];
  /** The Paladin's pods in the preview (HERO-8): when the salvo started and the missiles still to leave, ms. */
  podSince: number;
  missiles: number[];
  load: number;
  tip: number;
  drum: number;
  /** Harvest head lowered / feeding, and the howitzer's barrel elevation, 0..1 (R3D-30..32). */
  work: number;
  elev: number;
  /** How far a pitching gun or lens is tilted toward the target, radians (the Lens Array's lens, spec 035). */
  pitch: number;
  act: PreviewAct | '';
}

const SEED = 11;

/** What the preview needs to know of a unit beyond its model: how fast it goes, its squad, load and weapons. */
export type PreviewUnit = Pick<UnitDef, 'speed' | 'squad' | 'capacity' | 'weapon' | 'weapon2'>;

/**
 * Models a preview can show besides the game's own (SHB-5): rigs by kind, and the unit definitions that drive the units
 * among them. Render-side only; the Shardborn mockup passes its draft roster here, so it never enters UNIT_DEFS.
 */
export interface PreviewModels {
  rigs: Readonly<Record<string, () => RigDef>>;
  units?: Readonly<Record<string, PreviewUnit>>;
}

/** One model in a same-scale row (SHB-5's scale row). */
export interface RowEntry {
  kind: string;
  owner: number;
}

export class UnitPreview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(PREVIEW_FOV, 1, 0.05, 100);
  private mats = modelMaterials();
  private metal = this.mats.metal;
  private organic = this.mats.organic;
  private glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private plinth: THREE.Mesh;
  private rim: THREE.Mesh;
  private geos = new Map<string, { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }>();
  private model: Model | null = null;
  private live: HTMLCanvasElement | null = null;
  private raf = 0;
  private start = 0;
  private last = 0;
  private owner = 0;
  private state: Live | null = null;
  /** The game's combat and harvest effects (R3D-9, R3D-19), drawn in the preview's scene. */
  private fx = new CombatFx();
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  /** The crystal material (SHB-4), made only when a crystal model is first shown. */
  private crystal: THREE.MeshStandardMaterial | null = null;

  constructor(private extra?: PreviewModels) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);
    this.scene.add(new THREE.HemisphereLight(0xc4d6ff, 0x2a2620, 1.1));
    const key = new THREE.DirectionalLight(0xffe6c4, 2.6);
    key.position.set(3, 6, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = key.shadow.camera.bottom = -3;
    key.shadow.camera.right = key.shadow.camera.top = 3;
    key.shadow.bias = -0.0005;
    this.scene.add(key);
    const back = new THREE.DirectionalLight(0x8fd8ff, 1.3);
    back.position.set(-4, 3, -5);
    this.scene.add(back);
    this.plinth = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.04, 0.08, 64), new THREE.MeshStandardMaterial({ color: 0x16202a, roughness: 0.7, metalness: 0.3 }));
    this.plinth.position.y = -0.04;
    this.plinth.receiveShadow = true;
    this.scene.add(this.plinth);
    this.rim = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.018, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, toneMapped: false, side: THREE.DoubleSide }));
    this.rim.rotation.x = -Math.PI / 2;
    this.rim.position.y = 0.002;
    this.scene.add(this.rim);
    this.scene.add(this.fx.root);
  }

  /** Whether a WebGL context could be created (INF-8: the sheet works without pictures otherwise). */
  static create(extra?: PreviewModels): UnitPreview | null {
    try {
      return new UnitPreview(extra);
    } catch {
      return null;
    }
  }

  private geo(kind: string, def: RigDef, name: string, team: number): { lit: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null } {
    const k = `${kind}/${name}|${team}`;
    let g = this.geos.get(k);
    if (!g) {
      const make = def.shapes[name];
      g = make ? make().build(team) : { lit: null, glow: null };
      this.geos.set(k, g);
    }
    return g;
  }

  /** A kind's rig: one of the game's, or one of the extra models (SHB-5). */
  private rigOf(kind: string): (() => RigDef) | undefined {
    return this.extra?.rigs[kind] ?? UNIT_RIGS[kind] ?? BUILDING_RIGS[kind];
  }

  /** A unit kind's definition: the game's, or an extra model's (SHB-5); undefined for a building. */
  private unitOf(kind: string): PreviewUnit | undefined {
    return UNIT_DEFS[kind] ?? this.extra?.units?.[kind];
  }

  /** The lit material for a style (SHB-4): metal, chitin, or crystal (made on first use). */
  private material(style: RigStyle): THREE.Material {
    if (style === 'crystal') return (this.crystal ??= crystalMaterial());
    return style === 'organic' ? this.organic : this.metal;
  }

  private build(kind: string, owner: number): Model {
    const make = this.rigOf(kind);
    if (!make) throw new Error(`no 3D model for ${kind}`);
    const def = make();
    const team = OWNER_COLORS[owner] ?? 0xffffff;
    const group = new THREE.Group();
    const n = this.unitOf(kind)?.squad ?? 1;
    const fp = spacedFootprint(kind, def);
    const lit = this.material(rigStyle(def));
    const trees: RigTree[] = [];
    for (let i = 0; i < n; i++) {
      const tree = rigTree(def);
      for (const d of tree.drawn) {
        const g = this.geo(kind, def, d.geo, team);
        if (g.lit) {
          const m = new THREE.Mesh(g.lit, lit);
          m.castShadow = true;
          m.receiveShadow = true;
          d.obj.add(m);
        }
        if (g.glow) d.obj.add(new THREE.Mesh(g.glow, this.glow));
      }
      const slot = previewSlot(i, n, fp);
      tree.root.position.set(slot[0], airLift(def), slot[1]);
      tree.root.scale.setScalar(def.scale ?? 1);
      group.add(tree.root);
      trees.push(tree);
    }
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    // Squad members stand in their formation (measured above) and wander a little round their slots: leave room for that.
    const radius = Math.max(0.35, Math.hypot(size.x, size.z) / 2, size.y * 0.6, n > 1 ? 0.75 : 0);
    return { kind, group, trees, def, radius, centreY: Math.max(0.15, size.y * 0.45), fp };
  }

  private show(m: Model, owner: number): void {
    if (this.model) this.scene.remove(this.model.group);
    this.model = m;
    this.scene.add(m.group);
    const r = m.radius;
    this.plinth.scale.set(r * 1.25, 1, r * 1.25);
    this.rim.scale.set(r * 1.25, r * 1.25, 1);
    (this.rim.material as THREE.MeshBasicMaterial).color.setHex(OWNER_COLORS[owner] ?? 0xffffff);
  }

  /** Point the camera at the model so it fills a canvas `aspect` wide. */
  private frame(aspect: number, margin: number): void {
    const m = this.model;
    const fit = this.pictureFit;
    if (fit) {
      // A button picture (UI-17) or a row (SHB-5): aimed and backed off to fit the models' own bounds.
      const dir = fit.dir ?? viewDir(PREVIEW_PITCH);
      this.camera.position.set(fit.target[0] + dir[0] * fit.dist, fit.target[1] + dir[1] * fit.dist, fit.target[2] + dir[2] * fit.dist);
      this.camera.lookAt(fit.target[0], fit.target[1], fit.target[2]);
      this.camera.near = fit.dist / 20;
      this.camera.far = fit.dist * 6;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      return;
    }
    if (!m) return;
    const d = fitDistance(m.radius, aspect, margin);
    this.camera.position.set(Math.cos(PREVIEW_PITCH) * d * 0.72, m.centreY + Math.sin(PREVIEW_PITCH) * d, Math.cos(PREVIEW_PITCH) * d * 0.69);
    this.camera.lookAt(0, m.centreY, 0);
    this.camera.near = d / 20;
    this.camera.far = d * 6;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** A point `fwd` tiles ahead of the unit (along `angle`), `up` above the plinth, in the scene (into `out`). */
  private ahead(angle: number, fwd: number, up: number, out: THREE.Vector3): THREE.Vector3 {
    const m = this.model;
    out.set(Math.cos(angle) * fwd, up, Math.sin(angle) * fwd);
    return m ? m.group.localToWorld(out) : out;
  }

  /** A still pose for pictures and reduced motion: standing in formation, turret a little to the side, bed full. */
  private poseStill(m = this.model): void {
    if (!m) return;
    const n = m.trees.length;
    m.trees.forEach((tree, i) => {
      const slot = previewSlot(i, n, m.fp);
      tree.root.position.set(slot[0], airLift(m.def), slot[1]);
      tree.root.rotation.set(0, 0, 0);
      poseRig(tree, { turret: 0.3, kick: 0, lunge: 0, pitch: 0, roll: 0, bob: 0, phase: i * 1.7, stride: 0, dist: 0, turnRate: 0, time: 0, reach: m.def.radius * 0.25, walker: m.def.move === 'walker', crouch: n > 1 ? i % 2 : 0, load: 1 });
    });
  }

  /**
   * Advance a playing preview one frame (`now` ms on the page clock, `t` ms since it opened, `dt` s), as the game
   * advances a unit on the map: travel, hull and turret, squad members, firing or harvesting, then the rig's pose.
   */
  private step(now: number, t: number, dt: number): void {
    const m = this.model;
    const s = this.state;
    if (!m || !s) return;
    const d = this.unitOf(m.kind);
    const def = m.def;
    const harvester = (d?.capacity ?? 0) > 0;
    const beat = previewBeat(t, harvester);
    if (beat.act !== s.act) {
      if (beat.act === 'fire') {
        s.nextShot = now + 250;
        // A steady aim for the whole burst (SQD-12), a little to one side so the turn to it shows.
        s.aim = s.motion.heading + PREVIEW_AIM;
      }
      s.act = beat.act;
    }
    // Travel: the virtual position runs at the unit's match speed; the drawn one follows it as on the map (R3D-10).
    // A building (static) stays on its plinth and only turns (SHB-5).
    if (beat.act === 'move' && def.move !== 'static') {
      const v = tilesPerSecond(d?.speed ?? 30) * PREVIEW_PACE * dt;
      s.tx += Math.cos(beat.steer) * v;
      s.tz += Math.sin(beat.steer) * v;
    }
    const px = s.follow.x;
    const pz = s.follow.z;
    // A squad's centre follows a little more softly, as on the map (R3D-10, SQD-12).
    follow(s.follow, s.tx, s.tz, dt, s.members.length > 0 ? SQUAD_SMOOTH_TIME : undefined);
    s.motion = stepMotion(s.motion, s.follow.x - px, s.follow.z - pz, dt, def.turn ?? 4, def.walk?.blend);
    const mo = s.motion;
    // Working: the aim holds steady on a bearing a little to the side (SQD-12); otherwise it rests along the hull.
    const firing = beat.act === 'fire';
    if (!firing) s.aim = mo.heading;
    // A Shardborn lens tilts down toward its target on the ground while it fires, and back to level after (spec 035).
    if (rigStyle(def) === 'crystal') {
      const want = firing ? Math.atan2(0.3 - def.height * (def.scale ?? 1), Math.max(m.radius * 2, d?.weapon?.range ?? 5)) : 0;
      s.pitch += (want - s.pitch) * Math.min(1, dt * 5);
    }
    s.turretYaw = turnToward(s.turretYaw, firing ? s.aim : mo.heading, TURRET_RATE * dt);
    const squad = s.members.length > 0;
    if (squad) {
      stepSquad(s.members, { x: s.follow.x, z: s.follow.z, vx: s.follow.vx, vz: s.follow.vz, heading: mo.heading, aiming: firing, aim: s.aim, alive: s.members.length, t: now, dt, seed: SEED, free: () => true, fp: m.fp });
    } else if (bodyTurnsToAim(def)) s.figureYaw = turnToward(s.figureYaw, walkerFacing(firing, s.aim, mo.heading), 8 * dt);
    // Shots, as the game fires them: once the turret is on target, every standing figure a beat apart (R3D-9).
    if (firing && def.weapon && now >= s.nextShot) {
      // As in a match (AIM-1): a turret or a lone walker's body must point at the aim before the shot leaves.
      const reach = turretReach(def);
      const turreted = reach > 0 || (!squad && bodyTurnsToAim(def));
      const body = !squad && bodyTurnsToAim(def) ? s.figureYaw : mo.heading;
      if (readyToFire(turreted, gunYaw(body, s.turretYaw, reach), s.aim, now - s.nextShot) && elevationReady(def.weapon === 'howitzer', s.elev, now - s.nextShot)) {
        // A rail gathers its charge first (WLK-10).
        // A salvo weapon (spec 035: the Splinter's shards, the Monolith's and Heartstone's beams) fires its shots a gap apart.
        const salvo = d?.weapon?.salvo;
        const gapMs = ((salvo?.gap ?? 0) * 1000) / TICKS_PER_SECOND;
        // A charging weapon (the Monolith's shards, every Shardborn beam: SHB-45) charges each shot in turn, then fires it
        // from its own muzzle; a held laser only as its beam starts.
        const charge = def.charge && !this.fx.holding(m.trees[0]?.muzzles[0], def.weapon) ? def.charge : 0;
        for (let i = 0; i < m.trees.length; i++)
          for (let k = 0; k < (salvo?.count ?? 1); k++) s.pending.push({ at: now + i * 55 + k * (gapMs + charge) + charge + chargeDelay(def.weapon), figure: i, ...(charge > 0 ? { muzzle: k, charge } : {}) });
        if (def.weapon === 'claw') {
          s.lunge = now;
          s.strikeAt = now;
          s.strikes++;
        }
        s.nextShot = now + (d ? shotEvery(d) : 1000);
      }
    }
    // A howitzer raises its barrel while it has a target or has fired lately (R3D-32).
    if (def.weapon === 'howitzer') s.elev = slew(s.elev, elevTarget(firing, now - Math.max(-1e9, ...s.lastFire)), dt, ELEV_UP_MS, ELEV_DOWN_MS);
    // Harvesting (R3D-19): the cutter turns and the bed fills, then the bed tips and empties.
    if (harvester) {
      const organic = rigStyle(def) === 'organic';
      // The Tumbler (SHB-19) gathers into the hole in its side and pours out behind it, as in a match.
      const crystal = rigStyle(def) === 'crystal';
      const mining = beat.act === 'mine';
      const unloading = beat.act === 'unload' && beat.into < UNLOAD_MS;
      s.tip += ((unloading ? 1 : 0) - s.tip) * Math.min(1, dt * (unloading ? 9 : 3));
      s.work = slew(s.work, mining ? 1 : 0, dt, HEAD_MS, HEAD_MS);
      const h = mo.heading;
      if (mining) {
        s.drum += dt * 14;
        s.load = Math.min(1, s.load + (dt * 1000) / MINE_MS);
        if (organic && now - s.lunge > 700) s.lunge = now; // a chomp
        if (crystal) this.fx.harvest(1, this.ahead(h, 0.6, 0.05, this.v), this.ahead(h, 0, 0.55, this.v2), false, false, now);
        else this.fx.harvest(1, organic ? this.ahead(h, 0.75, 0.06, this.v) : this.ahead(h, 1.2, 0.1, this.v), organic ? this.ahead(h, 0.55, 0.32, this.v2) : this.ahead(h, -0.1, 0.7, this.v2), organic, false, now);
      } else if (unloading) {
        s.load = Math.max(0, s.load - (dt * 1000) / UNLOAD_MS);
        if (s.tip > 0.3 && crystal) this.fx.harvest(1, this.ahead(h, -0.2, 0.6, this.v), this.ahead(h, -0.7, 0.08, this.v2), false, true, now);
        else if (s.tip > 0.3) this.fx.harvest(1, organic ? this.ahead(h, 0.6, 0.3, this.v) : this.ahead(h, -0.5, 0.45, this.v), organic ? this.ahead(h, 0.95, 0.05, this.v2) : this.ahead(h, -0.42, 0.18, this.v2), organic, true, now);
      }
    }
    // The rig, posed exactly as poseUnit poses it in a match.
    const walker = def.move === 'walker';
    const turns = bodyTurnsToAim(def);
    m.trees.forEach((tree, i) => {
      const mm = squad ? s.members[i]! : null;
      const fm = mm ? mm.motion : mo;
      if (mm) {
        tree.root.position.set(mm.x - s.follow.x, airLift(def), mm.z - s.follow.z);
        tree.root.rotation.set(0, -mm.yaw, 0);
      } else {
        tree.root.position.set(0, airLift(def), 0);
        tree.root.rotation.set(0, -(turns ? s.figureYaw : mo.heading), 0);
      }
      // A squad figure's gait comes from the shared squad step, as in a match (SQD-12).
      const gait = mm ? squadFigure(def, mm, i, SEED, now) : null;
      const phase = gait ? gait.phase : gaitPhase(fm.dist, def.stride ?? 1) + i * 1.7 + SEED;
      const pose = gait ?? bodyPose(def.move, fm, phase, now, SEED + i, def.walk);
      if (def.ride) {
        const ride = rideMotion(def.ride, fm.stride, now, SEED + i);
        pose.pitch += ride.pitch;
        pose.roll += ride.roll;
        pose.bob += ride.bob;
      }
      const heave = heroHeave(def.weapon, now - (s.lastFire[i] ?? -1e9));
      poseRig(tree, {
        turret: turretOnBody(s.turretYaw, mm ? mm.yaw : turns ? s.figureYaw : mo.heading),
        kick: recoil(now - (s.lastFire[i] ?? -1e9)),
        lunge: now - s.lunge < 260 ? Math.sin(((now - s.lunge) / 260) * Math.PI) : 0,
        strike: strikeAfter(now - s.strikeAt),
        strikeSide: strikeSideOf(s.strikes),
        pitch: pose.pitch + heave.pitch,
        roll: pose.roll,
        bob: pose.bob + heave.bob,
        phase,
        stride: fm.stride,
        dist: fm.dist,
        turnRate: fm.turnRate,
        time: now,
        reach: def.radius * 0.25,
        walker,
        crouch: mm?.crouch ?? 0,
        load: harvester ? s.load : 1,
        tip: s.tip,
        drum: s.drum,
        head: s.work,
        feed: s.work,
        elev: s.elev,
        aim: s.pitch,
        pod: this.unitOf(m.kind)?.weapon2 ? podOpen(now - s.podSince, salvoOf(m.kind, 1000 / TICKS_PER_SECOND)) : 0,
      });
    });
    m.group.rotation.y = START_YAW + (t / 1000) * SPIN;
    m.group.updateMatrixWorld(true);
    this.firePending(now);
    this.fx.update(now, dt);
  }

  /** Fire the shots now due from their figures' muzzles, with the game's flash and shot (R3D-9). */
  private firePending(now: number): void {
    const m = this.model;
    const s = this.state;
    if (!m || !s || !m.def.weapon) return;
    const look = m.def.weapon;
    const w = this.unitOf(m.kind)?.weapon;
    const flight = ((w?.flight ?? 0) * 1000) / TICKS_PER_SECOND;
    const melee = look === 'claw';
    s.pending = s.pending.filter((p) => {
      if (p.at > now) {
        // The coils light up while a rail charges (WLK-10).
        const muzzle = m.trees[p.figure]?.muzzles[0];
        if (muzzle && chargeDelay(look) > 0 && p.at - now <= RAIL_CHARGE_MS) {
          muzzle.getWorldPosition(this.v);
          this.v2.setFromMatrixColumn(muzzle.matrixWorld, 0).normalize();
          this.fx.railCharge(look, this.v, this.v2, (m.def.coils ?? []).map((c) => c * (m.def.scale ?? 1)), 1 - (p.at - now) / RAIL_CHARGE_MS, now);
        }
        // A shard gathers its charge before its shot (spec 035), as does every Shardborn beam's muzzle (SHB-45).
        const own = p.muzzle !== undefined ? m.trees[p.figure]?.muzzles[p.muzzle % Math.max(1, m.trees[p.figure]!.muzzles.length)] : undefined;
        const charge = p.charge ?? 0;
        if (own && charge > 0 && p.at - now <= charge) {
          own.getWorldPosition(this.v);
          this.v2.setFromMatrixColumn(own.matrixWorld, 0).normalize();
          const size = m.def.chargeSize ?? 1;
          this.fx.shardCharge(look, this.v, this.v2, (m.def.chargeLength ?? 0.5) * (m.def.scale ?? 1), 1 - (p.at - now) / charge, now, size);
        }
        return true;
      }
      const tree = m.trees[p.figure];
      if (!tree) return false;
      // Shots fly out to the weapon's real range, off the plinth, as at a target in a match; claws strike just ahead.
      const reach = melee ? m.def.radius + 0.3 : Math.max(m.radius * 2, w?.range ?? 5);
      const to = this.ahead(s.aim, reach, 0.05, new THREE.Vector3());
      const muzzle = !tree.muzzles.length ? undefined : p.muzzle !== undefined ? tree.muzzles[p.muzzle % tree.muzzles.length] : tree.muzzles[s.muzzleTurn++ % tree.muzzles.length];
      if (muzzle) {
        muzzle.getWorldPosition(this.v);
        this.v2.setFromMatrixColumn(muzzle.matrixWorld, 0).normalize();
        // The shot goes where the barrel points (AIM-1): out along its line to the weapon's range, down to the ground.
        if (!melee) {
          const flat = Math.hypot(this.v2.x, this.v2.z) || 1;
          to.set(this.v.x + (this.v2.x / flat) * reach, to.y, this.v.z + (this.v2.z / flat) * reach);
        }
        // A continuous beam flashes when it starts, not on every damage tick (spec 035).
        if (!this.fx.holding(muzzle, look)) this.fx.muzzle(look, this.v, this.v2, now);
        this.fx.shot(look, this.v, to, flight, now, false, muzzle);
      } else this.fx.shot(look, tree.root.getWorldPosition(this.v).setY(0.3), to, flight, now);
      // A Shardborn shot that bursts over an area (the Heartstone's crystal blasts, spec 035) bursts where it lands, as the
      // simulation's splash would: a beam at once, a flying crystal when it arrives.
      if (w?.splash && LOOKS[look].crystal) {
        if (LOOKS[look].beam) this.fx.burst(look, to, w.splash, now);
        else this.fx.landSplash(to, w.splash);
      }
      s.lastFire[p.figure] = now;
      const pod = this.unitOf(m.kind)?.weapon2;
      if (pod && now - s.podSince > (pod.cooldown * 1000) / TICKS_PER_SECOND) {
        // The pods open and send their salvo up out of the tubes with the cannon's shot (HERO-8, same as in a match).
        const v = salvoOf(m.kind, 1000 / TICKS_PER_SECOND);
        s.podSince = now;
        s.missiles = Array.from({ length: v.count }, (_, i) => now + missileLaunchAt(v, i));
      }
      return false;
    });
    this.fireMissiles(now);
  }

  /** Launch the salvo missiles that are due from the tube mouths of the pods, one pod after the other (HERO-8). */
  private fireMissiles(now: number): void {
    const m = this.model;
    const s = this.state;
    if (!m || !s || s.missiles.length === 0) return;
    const w = this.unitOf(m.kind)?.weapon2;
    const tree = m.trees[0];
    if (!w || !tree) return;
    const pods = tree.drawn.filter((d) => d.geo === 'pod');
    const flightMs = Math.max(80, ((w.flight ?? 1) * 1000) / TICKS_PER_SECOND - POD_OPEN_MS);
    const later: number[] = [];
    for (const at of s.missiles) {
      if (at > now) {
        later.push(at);
        continue;
      }
      const pod = pods[s.muzzleTurn++ % Math.max(1, pods.length)];
      if (!pod) continue;
      this.v.set(0.3, 0, 0);
      pod.obj.localToWorld(this.v);
      pod.obj.getWorldPosition(this.v2);
      this.v2.negate().add(this.v).normalize();
      const to = this.ahead(s.aim, Math.max(m.radius * 2, w.range), 0.05, new THREE.Vector3());
      this.fx.muzzle('missile', this.v, this.v2, now);
      this.fx.shot('missile', this.v, to, flightMs - (now - at), now);
    }
    s.missiles = later;
  }

  /** Set while a button picture is drawn: the camera's aim and distance (UI-17). */
  private pictureFit: { target: V3; dist: number; dir?: V3 } | null = null;

  private draw(canvas: HTMLCanvasElement, margin = 1.32): void {
    const w = Math.max(1, canvas.clientWidth || canvas.width);
    const h = Math.max(1, canvas.clientHeight || canvas.height);
    const pr = this.renderer.getPixelRatio();
    if (this.renderer.domElement.width !== Math.round(w * pr) || this.renderer.domElement.height !== Math.round(h * pr)) this.renderer.setSize(w, h, false);
    this.frame(w / h, margin);
    this.fx.setScale((h * pr) / (2 * Math.tan((PREVIEW_FOV * Math.PI) / 360)));
    this.renderer.render(this.scene, this.camera);
    const g = canvas.getContext('2d');
    if (!g) return;
    if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
      canvas.width = Math.round(w * pr);
      canvas.height = Math.round(h * pr);
    }
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(this.renderer.domElement, 0, 0, canvas.width, canvas.height);
  }

  /** A still picture of a unit (INF-6) or a building (UI-17), three-quarter view, as a PNG data URL of `w` by `h` CSS pixels. With no `margin` the whole model is fitted with ICON_EDGE clear on its tighter sides, with no plinth; a `margin` is the older sphere fit. */
  picture(kind: string, owner: number, w: number, h: number, margin?: number): string {
    const keep = this.model;
    const keepOwner = this.owner;
    const m = this.build(kind, owner);
    this.show(m, owner);
    this.poseStill();
    m.group.rotation.y = -0.35;
    this.fx.root.visible = false;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    this.renderer.setPixelRatio(1);
    if (margin === undefined) {
      m.group.updateMatrixWorld(true);
      // No plinth or ring in these pictures, and the fit uses the model's visible vertices only (never a hidden object or a box around it).
      this.plinth.visible = false;
      this.rim.visible = false;
      this.pictureFit = fitPicture(fitPoints(m.group), viewDir(PREVIEW_PITCH), PREVIEW_FOV, w / h);
    }
    try {
      this.draw(c, margin ?? 1);
    } finally {
      this.pictureFit = null;
      this.plinth.visible = true;
      this.rim.visible = true;
    }
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.fx.root.visible = true;
    this.scene.remove(m.group);
    this.model = null;
    if (keep) this.show(keep, keepOwner);
    return c.toDataURL('image/png');
  }

  /**
   * A still picture of several models side by side at one scale (SHB-5's scale row), left to right, over a ground of
   * one-tile squares, as a PNG data URL of `w` by `h` CSS pixels.
   */
  row(entries: readonly RowEntry[], w: number, h: number): string {
    const keep = this.model;
    const keepOwner = this.owner;
    if (keep) this.scene.remove(keep.group);
    this.model = null;
    const row = new THREE.Group();
    let x = 0;
    for (const e of entries) {
      const m = this.build(e.kind, e.owner);
      this.poseStill(m);
      // Turned three-quarters toward the camera, which looks from +Z.
      m.group.rotation.y = -0.6;
      m.group.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(m.group);
      m.group.position.x = x - box.min.x;
      x += box.max.x - box.min.x + 0.3;
      row.add(m.group);
    }
    const span = Math.max(1, x - 0.3);
    row.position.x = -span / 2;
    this.scene.add(row);
    const cells = Math.ceil(span) + 2;
    const grid = new THREE.GridHelper(cells, cells, 0x34506a, 0x1f3142);
    grid.position.y = 0.001;
    this.scene.add(grid);
    this.plinth.visible = false;
    this.rim.visible = false;
    this.fx.root.visible = false;
    const dir: V3 = [0, Math.sin(0.38), Math.cos(0.38)];
    this.pictureFit = { ...fitPicture(fitPoints(row), dir, PREVIEW_FOV, w / h, 0.04), dir };
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    this.renderer.setPixelRatio(1);
    try {
      this.draw(c, 1);
    } finally {
      this.pictureFit = null;
      this.plinth.visible = true;
      this.rim.visible = true;
      this.fx.root.visible = true;
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      this.scene.remove(row, grid);
      grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
    }
    if (keep) this.show(keep, keepOwner);
    return c.toDataURL('image/png');
  }

  /** Show `kind` animated in `canvas` until `stop` (INF-6). */
  play(kind: string, owner: number, canvas: HTMLCanvasElement): void {
    this.stop();
    this.live = canvas;
    this.owner = owner;
    const m = this.build(kind, owner);
    this.show(m, owner);
    const n = m.trees.length;
    this.state = {
      tx: 0,
      tz: 0,
      follow: { x: 0, z: 0, vx: 0, vz: 0 },
      motion: restingMotion(0),
      members: n > 1 ? m.trees.map((_, i) => newMember({ x: 0, z: 0, heading: 0, seed: SEED }, i, n, m.fp)) : [],
      figureYaw: 0,
      turretYaw: 0,
      aim: 0,
      lastFire: [],
      lunge: -1e9,
      strikeAt: -1e9,
      strikes: 0,
      nextShot: Infinity,
      muzzleTurn: 0,
      pending: [],
      podSince: -1e9,
      missiles: [],
      load: 0,
      tip: 0,
      drum: 0,
      work: 0,
      elev: 0,
      pitch: 0,
      act: '',
    };
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const frame = (now: number): void => {
      if (!this.live) return;
      if (!this.start) this.start = this.last = now;
      if (reduce) {
        this.poseStill();
        m.group.rotation.y = -0.35;
      } else this.step(now, now - this.start, Math.min(0.05, (now - this.last) / 1000));
      this.last = now;
      this.draw(this.live);
      this.raf = requestAnimationFrame(frame);
    };
    this.start = 0;
    this.raf = requestAnimationFrame(frame);
  }


  stop(): void {
    cancelAnimationFrame(this.raf);
    this.live = null;
    const f = this.focus;
    if (f) {
      this.focus = null;
      this.scene.remove(f.group, f.grid);
      f.grid.geometry.dispose();
      (f.grid.material as THREE.Material).dispose();
      f.dummy.geometry.dispose();
      (f.dummy.material as THREE.Material).dispose();
      this.pictureFit = null;
      this.plinth.visible = true;
      this.rim.visible = true;
    }
  }

  /** The Focus demo while it plays (spec 035): its lenses and target dummy, and the tile grid under them. */
  private focus: { group: THREE.Group; grid: THREE.GridHelper; dummy: THREE.Mesh } | null = null;

  /**
   * The Focus demo (spec 035) in `canvas` until `stop`: three `kind` models (Lens Arrays) a couple of tiles apart over a
   * tile grid, and a target dummy. In a loop the two feeding lenses hold beams into the lead lens, which holds one
   * thicker, brighter beam on the target; then the beams go off. Returns what it shows, for the mockup's checks.
   */
  playFocus(kind: string, owner: number, canvas: HTMLCanvasElement): { lenses: number; leadWidth: number; feederWidth: number } {
    this.stop();
    if (this.model) this.scene.remove(this.model.group);
    this.model = null;
    this.live = canvas;
    this.owner = owner;
    const at = focusLayout();
    const group = new THREE.Group();
    const lenses = [at.lead, ...at.feeders].map(([x, z]) => {
      const m = this.build(kind, owner);
      m.group.position.set(x, 0, z);
      group.add(m.group);
      return m;
    });
    const dummy = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, FOCUS_DUMMY_H, 8), new THREE.MeshStandardMaterial({ color: 0x5b6672, roughness: 0.6, metalness: 0.4 }));
    dummy.position.set(at.target[0], FOCUS_DUMMY_H / 2, at.target[1]);
    dummy.castShadow = true;
    group.add(dummy);
    const grid = new THREE.GridHelper(12, 12, 0x34506a, 0x1f3142);
    grid.position.set(2, 0.001, 0);
    this.scene.add(group, grid);
    this.focus = { group, grid, dummy };
    this.plinth.visible = false;
    this.rim.visible = false;
    const lead = lenses[0]!;
    const target = new THREE.Vector3(at.target[0], FOCUS_DUMMY_H * 0.6, at.target[1]);
    // Each lens faces what it fires at, its lens tilted toward it: the lead the dummy, the feeders the lead's lens.
    const pose = (m: Model, now: number, aimAt: THREE.Vector3 | null): void => {
      const tree = m.trees[0]!;
      const p = m.group.position;
      const heading = aimAt ? Math.atan2(aimAt.z - p.z, aimAt.x - p.x) : 0;
      m.group.rotation.y = -heading;
      let aim = 0;
      const muzzle = tree.muzzles[0];
      if (aimAt && muzzle) {
        m.group.updateMatrixWorld(true);
        const y = muzzle.getWorldPosition(this.v).y;
        aim = Math.atan2(aimAt.y - y, Math.max(0.5, Math.hypot(aimAt.x - p.x, aimAt.z - p.z)));
      }
      poseRig(tree, { turret: 0, kick: 0, lunge: 0, pitch: 0, roll: 0, bob: 0, phase: 0, stride: 0, dist: 0, turnRate: 0, time: now, reach: m.def.radius * 0.25, walker: m.def.move === 'walker', crouch: 0, load: 1, aim });
    };
    const leadAt = new THREE.Vector3();
    const place = (now: number): void => {
      pose(lead, now, target);
      lead.group.updateMatrixWorld(true);
      // The feeders beam into the Focus junction just in front of the lead lens's face (SHB-19).
      const m = lead.trees[0]?.muzzles[0];
      if (m) focusJunction(m, leadAt);
      for (const f of lenses.slice(1)) pose(f, now, leadAt);
      group.updateMatrixWorld(true);
    };
    place(0);
    const dir: V3 = [0.25, Math.sin(0.55), Math.cos(0.55)];
    const n = Math.hypot(...dir);
    const view: V3 = [dir[0] / n, dir[1] / n, dir[2] / n];
    this.pictureFit = { ...fitPicture(fitPoints(group), view, PREVIEW_FOV, Math.max(1, canvas.clientWidth) / Math.max(1, canvas.clientHeight), 0.08), dir: view };
    let next = 0;
    const fire = (look: 'lensBeam' | 'focusBeam', muzzle: THREE.Object3D | undefined, to: THREE.Vector3, now: number): void => {
      if (!muzzle) return;
      if (look === 'focusBeam') focusJunction(muzzle, this.v);
      else muzzle.getWorldPosition(this.v);
      this.v2.setFromMatrixColumn(muzzle.matrixWorld, 0).normalize();
      if (!this.fx.holding(muzzle, look)) this.fx.muzzle(look, this.v, this.v2, now);
      this.fx.shot(look, this.v, to, 0, now, false, muzzle);
    };
    const frame = (now: number): void => {
      if (!this.live) return;
      if (!this.start) this.start = this.last = now;
      const t = (now - this.start) % FOCUS_CYCLE_MS;
      place(now);
      if (t >= FOCUS_ON_MS && t < FOCUS_OFF_MS && now >= next) {
        next = now + FOCUS_TICK_MS;
        for (const f of lenses.slice(1)) fire('lensBeam', f.trees[0]?.muzzles[0], leadAt, now);
        // The lead fires once its feeders' light reaches it.
        if (t >= FOCUS_ON_MS + FOCUS_TICK_MS) fire('focusBeam', lead.trees[0]?.muzzles[0], target, now);
      }
      this.fx.update(now, Math.min(0.05, (now - this.last) / 1000));
      this.last = now;
      this.draw(this.live);
      this.raf = requestAnimationFrame(frame);
    };
    this.start = 0;
    this.raf = requestAnimationFrame(frame);
    return { lenses: lenses.length, leadWidth: LOOKS.focusBeam.width, feederWidth: LOOKS.lensBeam.width };
  }

  /** Free the models and the WebGL context (a temporary preview that drew its pictures, UI-17). */
  dispose(): void {
    this.stop();
    for (const g of this.geos.values()) {
      g.lit?.dispose();
      g.glow?.dispose();
    }
    this.geos.clear();
    this.plinth.geometry.dispose();
    this.rim.geometry.dispose();
    for (const m of [this.metal, this.organic, this.glow, this.crystal]) m?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/**
 * The points a button picture is fitted to (UI-17): the extreme vertices, in world space, of every visible mesh under `root`.
 * Objects that are hidden, or sit under a hidden parent, and anything that is not a mesh (sprites, helpers, lights) count for nothing.
 */
export function fitPoints(root: THREE.Object3D): V3[] {
  root.updateMatrixWorld(true);
  const xyz: number[] = [];
  const v = new THREE.Vector3();
  root.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      xyz.push(v.x, v.y, v.z);
    }
  });
  return extremePoints(xyz);
}

/** A kind's fit points at rest, tiles (squads in their preview formation), for the button-picture fit's test (UI-17). Needs no GPU. */
export function restFitPoints(kind: string): V3[] {
  const make = UNIT_RIGS[kind] ?? BUILDING_RIGS[kind];
  if (!make) throw new Error(`no 3D model for ${kind}`);
  const def = make();
  const n = UNIT_DEFS[kind]?.squad ?? 1;
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial();
  for (let i = 0; i < n; i++) {
    const tree = rigTree(def);
    for (const d of tree.drawn) {
      const b = def.shapes[d.geo]?.().build(0xffffff);
      for (const g of [b?.lit, b?.glow]) if (g) d.obj.add(new THREE.Mesh(g, mat));
    }
    const slot = previewSlot(i, n, spacedFootprint(kind, def));
    tree.root.position.set(slot[0], 0, slot[1]);
    tree.root.scale.setScalar(def.scale ?? 1);
    group.add(tree.root);
  }
  group.rotation.y = -0.35;
  return fitPoints(group);
}

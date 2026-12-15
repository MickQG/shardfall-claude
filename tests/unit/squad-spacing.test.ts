import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { UNIT_DEFS } from '../../src/data/defs';
import { FP } from '../../src/sim';
import { angleDiff, bodyPose, follow, gaitPhase, SQUAD_SMOOTH_TIME, turretOnBody, type Follow } from '../../src/render3d/motion';
import { previewSlot, spacedFootprint } from '../../src/render3d/preview3d';
import { eachBodyPoint, poseRig, rigBodyFootprint, rigFootprint, rigPoints, rigTree, weaponParts, type RigDef, type RigTree } from '../../src/render3d/rig';
import { CELL, FIGURE_GAP, figureRadius, MARCH_START, MARCH_STOP, MAX_FACING_OFFSET, newMember, overlap, slot, spacing, squadFigure, squadFootprint, squadMode, stepSquad, type Crowd, type Footprint, type Member, type Mode, type SquadFrame } from '../../src/render3d/squad3d';
import { INFANTRY_FIGURE_SCALE, INFANTRY_KINDS, UNIT_RIGS } from '../../src/render3d/units3d';
import { SQUAD_FIGURE_SCALE_2D } from '../../src/render/unitArt';

const HEAVY = ['hum_bastion', 'ali_carapace', 'shb_facetguard'] as const;
/** Every squad kind that has a 3D model: light infantry, anti-armour, raiders and heavy infantry. */
const SQUADS = Object.keys(UNIT_DEFS).filter((k) => (UNIT_DEFS[k]!.squad ?? 1) > 1 && UNIT_RIGS[k]);
const LIGHT = SQUADS.filter((k) => UNIT_DEFS[k]!.role !== 'heavyinf');

/** A figure ready to be posed and measured: its rig, every drawn point in each part's own frame, and which parts are its weapon. */
interface Figure {
  def: RigDef;
  tree: RigTree;
  pts: THREE.Vector3[][];
  weapon: boolean[];
}

function figure(kind: string): Figure {
  const def = UNIT_RIGS[kind]!();
  const tree = rigTree(def);
  const pts = rigPoints(def, tree);
  return { def, tree, pts, weapon: weaponParts(tree, pts) };
}

/**
 * The bounding box a member's body covers on the ground, in its own frame (x forward, z right), tiles: its parts posed
 * as the match view poses them (stride, body sway, kneeling, recoil), measured from every body point. Weapons (barrels,
 * a muzzle-carrying part) are left out: they may brush past each other, bodies may not (SQD-9).
 */
function measuredBox(f: Figure, m: Member, i: number, seed: number, t: number, kick: number): Footprint {
  const phase = gaitPhase(m.motion.dist, f.def.stride ?? 1) + i * 1.7 + seed;
  const pose = bodyPose(f.def.move, m.motion, phase, t, seed + i);
  poseRig(f.tree, { turret: 0, kick, lunge: 0, pitch: pose.pitch, roll: pose.roll, bob: pose.bob, phase, stride: m.motion.stride, dist: m.motion.dist, turnRate: m.motion.turnRate, time: t, reach: 0, walker: f.def.move === 'walker', crouch: m.crouch });
  f.tree.root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  eachBodyPoint(f.tree, f.pts, f.weapon, (p) => box.expandByPoint(v.copy(p)));
  const s = f.def.scale ?? 1;
  return { x0: box.min.x * s, x1: box.max.x * s, z0: box.min.z * s, z1: box.max.z * s };
}

/** A squad on the move in a scripted run: where it is, how fast it goes and whether it fires, at time `s` seconds. */
type Script = (s: number) => { x: number; z: number; vx: number; vz: number; heading: number; aiming: boolean; aim: number };

interface Squad {
  kind: string;
  fig: Figure;
  fp: Footprint;
  seed: number;
  members: Member[];
  alive: number;
  script: Script;
}

function squad(kind: string, seed: number, script: Script): Squad {
  const fig = figure(kind);
  const fp = rigFootprint(fig.def);
  const n = UNIT_DEFS[kind]!.squad!;
  const at = script(0);
  return { kind, fig, fp, seed, members: Array.from({ length: n }, (_, i) => newMember({ x: at.x, z: at.z, heading: at.heading, seed }, i, n, fp)), alive: n, script };
}

/**
 * Run squads side by side as the match view does (their members ease clear of each other's, HVY-8, SQD-9) for `secs`
 * seconds at 60 frames a second, measuring every figure's box every few frames; returns each overlap found.
 */
function run(squads: Squad[], secs: number): string[] {
  const problems: string[] = [];
  const dt = 1 / 60;
  for (let k = 0; k < secs * 60; k++) {
    const t = k * dt * 1000;
    for (const q of squads) {
      const at = q.script(k * dt);
      const others: Crowd[] = squads.filter((o) => o !== q).map((o) => ({ members: o.members, alive: o.alive, fp: o.fp }));
      const f: SquadFrame = { ...at, alive: q.alive, t, dt, seed: q.seed, free: () => true, fp: q.fp, others };
      stepSquad(q.members, f);
    }
    // Squads placed in one another to begin with ease apart within half a second (SQD-9: a soft push, never a jump).
    if (k % 4 !== 0 || k < 30) continue;
    const boxes = squads.flatMap((q) => q.members.slice(0, q.alive).map((m, i) => ({ q, i, m, box: measuredBox(q.fig, m, i, q.seed, t, k % 16 === 0 ? 1 : 0) })));
    for (let a = 0; a < boxes.length; a++) {
      for (let b = a + 1; b < boxes.length; b++) {
        const A = boxes[a]!;
        const B = boxes[b]!;
        if (overlap(A.m.x, A.m.z, A.m.yaw, A.box, B.m.x, B.m.z, B.m.yaw, B.box)) problems.push(`${(k / 60).toFixed(2)} s: ${A.q.kind} #${A.i} in ${B.q.kind} #${B.i}`);
      }
    }
  }
  return problems;
}

/** Marches east for 3 s, turns north for 2 s, stands for 8 s, fires at a target sweeping round it for 8 s, then marches on. */
const patrol =
  (x0: number, z0: number): Script =>
  (s) => {
    const v = 0.5;
    if (s < 3) return { x: x0 + v * s, z: z0, vx: v, vz: 0, heading: 0, aiming: false, aim: 0 };
    const x1 = x0 + v * 3;
    if (s < 5) return { x: x1, z: z0 + v * (s - 3), vx: 0, vz: v, heading: Math.PI / 2, aiming: false, aim: 0 };
    const z1 = z0 + v * 2;
    if (s < 13) return { x: x1, z: z1, vx: 0, vz: 0, heading: Math.PI / 2, aiming: false, aim: 0 };
    if (s < 21) return { x: x1, z: z1, vx: 0, vz: 0, heading: Math.PI / 2, aiming: true, aim: Math.PI / 2 + (s - 13) * 0.6 };
    return { x: x1 - v * (s - 21), z: z1, vx: -v, vz: 0, heading: Math.PI, aiming: false, aim: 0 };
  };

/** Stands still at a spot, firing between `from` and `to` seconds at a fixed bearing. */
const stand =
  (x: number, z: number, heading: number, from = 4, to = 12, aim = heading): Script =>
  (s) => ({ x, z, vx: 0, vz: 0, heading, aiming: s >= from && s < to, aim });

describe('heavy infantry figures keep apart (HVY-8)', () => {
  it('HVY-8: each heavy infantry figure has a footprint that holds its drawn parts in every pose, wider than a rifle squad leaves room for', () => {
    for (const kind of HEAVY) {
      const fp = rigBodyFootprint(UNIT_RIGS[kind]!());
      expect(fp.x1 - fp.x0, kind).toBeGreaterThan(0.25);
      // Wider than the gap the rifle squads' formation leaves between neighbours (0.3 in a firing line, 0.2 in a wedge):
      // spacing them as riflemen is what made them stand in each other.
      expect(fp.z1 - fp.z0, kind).toBeGreaterThan(0.3);
      expect(spacedFootprint(kind, UNIT_RIGS[kind]!())).toEqual(fp);
      expect(squadFootprint(kind, UNIT_RIGS[kind]!())).toEqual(fp);
    }
    // Every squad is spaced by its footprint now (SQD-9); a lone unit has none.
    expect(spacedFootprint('hum_rifleman', UNIT_RIGS.hum_rifleman!())).toEqual(rigBodyFootprint(UNIT_RIGS.hum_rifleman!()));
    expect(spacedFootprint('hum_tank', UNIT_RIGS.hum_tank!())).toBeNull();
  });

  it('HVY-8: the figures of one heavy infantry squad never overlap, marching, turning, standing, firing and marching on', () => {
    for (const kind of HEAVY) expect(run([squad(kind, 11, patrol(10, 10))], 26), kind).toEqual([]);
  });

  it('HVY-8: two heavy infantry squads standing as close as the simulation lets them, side by side or one behind the other, never put a figure in another', () => {
    for (const kind of HEAVY) {
      // The simulation keeps two units' centres at least their two radii apart (SIM-9).
      const gap = (UNIT_DEFS[kind]!.radius * 2) / FP;
      expect(run([squad(kind, 3, stand(10, 10, 0)), squad(kind, 4, stand(10, 10 + gap, 0))], 14), `${kind} side by side`).toEqual([]);
      expect(run([squad(kind, 5, stand(10, 10, 0)), squad(kind, 6, stand(10 + gap, 10, 0, 2, 10, 0.5))], 14), `${kind} one behind the other`).toEqual([]);
    }
    // Different factions' heavies brawling at close quarters, and one squad marching past another standing still.
    expect(run([squad('hum_bastion', 7, stand(10, 10, 0, 1, 14, 0)), squad('ali_carapace', 8, stand(10 + 0.69, 10, Math.PI, 1, 14, Math.PI))], 14)).toEqual([]);
    expect(run([squad('shb_facetguard', 9, stand(12, 10.7, 0)), squad('hum_bastion', 10, (s) => ({ x: 10 + 0.4 * s, z: 10, vx: 0.4, vz: 0, heading: 0, aiming: false, aim: 0 }))], 10)).toEqual([]);
  });

  it('HVY-8 SQD-9: in the unit sheet preview every squad stands apart, standing and kneeling', () => {
    for (const kind of SQUADS) {
      const def = UNIT_RIGS[kind]!();
      const fp = spacedFootprint(kind, def);
      const n = UNIT_DEFS[kind]!.squad!;
      const boxes = Array.from({ length: n }, (_, i) => {
        const [x, z] = previewSlot(i, n, fp);
        const m = newMember({ x, z, heading: 0, seed: 1 }, 0, 1);
        m.crouch = i % 2;
        return { m, box: measuredBox(figure(kind), m, i, 0, 0, 0) };
      });
      for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) expect(overlap(boxes[a]!.m.x, boxes[a]!.m.z, 0, boxes[a]!.box, boxes[b]!.m.x, boxes[b]!.m.z, 0, boxes[b]!.box), `${kind} ${a} and ${b}`).toBe(false);
    }
  });
});

/** Step squads as the match view does for `secs` seconds, calling `each` after every frame with the frame's number. */
function steps(squads: Squad[], secs: number, each: (k: number) => void): void {
  const dt = 1 / 60;
  for (let k = 0; k < secs * 60; k++) {
    for (const q of squads) {
      const others: Crowd[] = squads.filter((o) => o !== q).map((o) => ({ members: o.members, alive: o.alive, fp: o.fp }));
      stepSquad(q.members, { ...q.script(k * dt), alive: q.alive, t: k * dt * 1000, dt, seed: q.seed, free: () => true, fp: q.fp, others });
    }
    each(k);
  }
}

/** A script whose squad position is drawn as the match view draws it: through the squad's spring (R3D-10). Call once a frame. */
const followed = (script: Script): Script => {
  let st: Follow | null = null;
  return (s) => {
    const at = script(s);
    if (!st) st = { x: at.x, z: at.z, vx: 0, vz: 0 };
    follow(st, at.x, at.z, 1 / 60, SQUAD_SMOOTH_TIME);
    return { ...at, x: st.x, z: st.z, vx: st.vx, vz: st.vz };
  };
};

describe('infantry squads keep apart without twitching (SQD-9, SQD-10, SQD-11)', () => {
  it('SQD-9: the keep-apart circle is the body\'s, not the weapon\'s, so squads stand about half a tile apart, not two', () => {
    for (const kind of ['hum_rifleman', 'shb_shardling', 'shb_lancer', 'shb_facetguard']) {
      const def = UNIT_RIGS[kind]!();
      expect(figureRadius(squadFootprint(kind, def)), kind).toBeLessThan(figureRadius(rigFootprint(def)) - 0.03);
    }
    // Light squads' figures stand under 0.95 tiles apart (the long-bodied Skitterer and long-striding Lancer the widest) and heavy infantry
    // under 1.05 (the broad Carapace); riflemen under half a tile (drawn 1.3 times larger since SQD-13, closer since SQD-14).
    for (const kind of SQUADS) expect(spacing(squadFootprint(kind, UNIT_RIGS[kind]!())), kind).toBeLessThan(UNIT_DEFS[kind]!.role === 'heavyinf' ? 1.05 : 0.95);
    expect(spacing(squadFootprint('hum_rifleman', UNIT_RIGS.hum_rifleman!()))).toBeLessThan(0.47);
  });

  it('SQD-9: every squad formation spaces its figures by the circle round their footprint plus a gap, in every formation', () => {
    for (const kind of SQUADS) {
      const fp = squadFootprint(kind, UNIT_RIGS[kind]!());
      const r = figureRadius(fp);
      // The circle is the body's, standing and walking, whichever way it turns; a kneeling figure counts by its width.
      expect(r, kind).toBeGreaterThanOrEqual(Math.max(-fp.z0, fp.z1) - 1e-9);
      // Weapons are not in it: it is never wider than the whole figure's, and the barrels and weapon parts of rifles,
      // shard guns and splinters reach beyond it.
      expect(r, kind).toBeLessThanOrEqual(figureRadius(rigFootprint(UNIT_RIGS[kind]!())) + 1e-9);
      expect(spacing(fp), kind).toBeGreaterThanOrEqual(2 * r + FIGURE_GAP + 2 * CELL - 1e-9);
      const n = UNIT_DEFS[kind]!.squad!;
      for (const mode of ['march', 'idle', 'fire'] as Mode[]) {
        for (let a = 0; a < n; a++) {
          for (let b = a + 1; b < n; b++) {
            const [ax, az] = slot(mode, a, n, fp);
            const [bx, bz] = slot(mode, b, n, fp);
            // Two figures each anywhere in their own cell still stand a circle's width plus the gap apart.
            expect(Math.hypot(ax - bx, az - bz) - 2 * CELL, `${kind} ${mode} ${a}-${b}`).toBeGreaterThanOrEqual(2 * r + FIGURE_GAP - 1e-9);
          }
        }
      }
    }
  });

  it('SQD-9: light and heavy squads never overlap over 600+ frames walking, turning, idling and firing, and each wander spot stays in its cell', () => {
    for (const kind of SQUADS) {
      const q = squad(kind, 21, patrol(10, 10));
      expect(run([q], 26), kind).toEqual([]);
      const n = q.members.length;
      q.members.forEach((m, i) => {
        const near = (['march', 'idle', 'fire'] as Mode[]).some((mode) => {
          const [sx, sz] = slot(mode, m.slot, n, q.fp);
          return Math.hypot(m.lx - sx, m.lz - sz) <= CELL + 1e-9;
        });
        expect(near, `${kind} #${i}`).toBe(true);
      });
    }
  });

  it('SQD-9: two light squads side by side or one behind the other, and a light squad marching past a heavy one, never put a figure in another', () => {
    for (const kind of LIGHT) {
      const gap = (UNIT_DEFS[kind]!.radius * 2) / FP;
      expect(run([squad(kind, 3, stand(10, 10, 0)), squad(kind, 4, stand(10, 10 + gap, 0))], 12), `${kind} side by side`).toEqual([]);
      expect(run([squad(kind, 5, stand(10, 10, 0)), squad(kind, 6, stand(10 + gap, 10, 0, 2, 10, 0.5))], 12), `${kind} one behind the other`).toEqual([]);
    }
    expect(run([squad('hum_bastion', 9, stand(12, 10.7, 0)), squad('hum_rifleman', 10, (s) => ({ x: 10 + 0.4 * s, z: 10, vx: 0.4, vz: 0, heading: 0, aiming: false, aim: 0 }))], 10)).toEqual([]);
    expect(run([squad('ali_skitter', 12, stand(10, 10, 0, 1, 12, 0)), squad('hum_rifleman', 13, stand(10.6, 10, Math.PI, 1, 12, Math.PI))], 12)).toEqual([]);
  });

  it('SQD-9: figures never jump or shake: each frame a figure moves only a little, its step changing smoothly, standing, walking and firing beside another squad', () => {
    for (const [a, b] of [['hum_rifleman', 'hum_rifleman'], ['hum_bastion', 'ali_carapace'], ['shb_lancer', 'shb_facetguard']] as const) {
      const qs = [squad(a, 31, followed(patrol(10, 10))), squad(b, 32, followed(patrol(10, 10 + (UNIT_DEFS[b]!.radius * 2) / FP)))];
      const last = qs.map((q) => q.members.map((m) => [m.x, m.z, 0, 0]));
      let worstStep = 0;
      let worstChange = 0;
      steps(qs, 26, (k) => {
        qs.forEach((q, s) =>
          q.members.forEach((m, i) => {
            const p = last[s]![i]!;
            const dx = m.x - p[0]!;
            const dz = m.z - p[1]!;
            if (k > 0) {
              worstStep = Math.max(worstStep, Math.hypot(dx, dz));
              worstChange = Math.max(worstChange, Math.hypot(dx - p[2]!, dz - p[3]!));
            }
            last[s]![i] = [m.x, m.z, dx, dz];
          }),
        );
      });
      // At most 3 tiles a second (the fastest squad runs about 1.1), and the step never lurches by over 0.6 tiles a second in a frame.
      expect(worstStep, `${a} ${b}`).toBeLessThan(0.05);
      expect(worstChange, `${a} ${b}`).toBeLessThan(0.01);
    }
  });

  it('SQD-10: a squad starts marching only above one speed and stops below a lower one, and its figures pick no new spots while its speed wavers between them', () => {
    expect(MARCH_START).toBeGreaterThan(MARCH_STOP);
    expect(squadMode('idle', 0.15, false)).toBe('idle');
    expect(squadMode('march', 0.15, false)).toBe('march');
    expect(squadMode('fire', 0.15, true)).toBe('fire');
    expect(squadMode('idle', MARCH_START + 0.01, true)).toBe('march');
    expect(squadMode('march', MARCH_STOP - 0.01, true)).toBe('fire');
    // A squad creeping along with its drawn speed wavering between the two marks.
    const q = squad('hum_rifleman', 41, (s) => {
      const v = 0.15 + 0.04 * Math.sin(s * 9);
      return { x: 10 + 0.15 * s, z: 10, vx: v, vz: 0, heading: 0, aiming: false, aim: 0 };
    });
    // Once marching (it starts above MARCH_START), it stays marching.
    q.script = ((inner) => (s: number) => (s < 1 ? { ...inner(s), vx: 0.4 } : inner(s)))(q.script);
    const picks: number[] = [];
    steps([q], 12, (k) => {
      for (const m of q.members) expect(m.mode).toBe('march');
      if (k === 60 * 2) picks.push(...q.members.map((m) => m.picks));
    });
    // Only the slow marching re-picks (1.2 to 2.4 s each) in the next 10 s: at most 9 each, never a flurry.
    q.members.forEach((m, i) => expect(m.picks - picks[i]!).toBeLessThanOrEqual(9));
  });

  it('SQD-11: marching or idle, each figure faces a little its own way, within 20 degrees of the heading plus its glances; marching it holds its own offset', () => {
    for (const kind of ['hum_rifleman', 'ali_spitter', 'hum_bastion']) {
      const q = squad(kind, 51, (s) => ({ x: 10 + 0.5 * s, z: 10, vx: 0.5, vz: 0, heading: 0, aiming: false, aim: 0 }));
      steps([q], 4, () => {});
      const yaws = q.members.map((m) => angleDiff(0, m.yaw));
      for (const y of yaws) expect(Math.abs(y), kind).toBeLessThanOrEqual(MAX_FACING_OFFSET + 0.02);
      // Not all the same way.
      expect(Math.max(...yaws) - Math.min(...yaws), kind).toBeGreaterThan(0.05);
    }
  });

  it('SQD-11: while a squad fires, every figure faces the aim within 5 degrees, kneeling or sidestepping, and its weapon points along it', () => {
    for (const kind of SQUADS) {
      const aim = 1.1;
      const q = squad(kind, 61, stand(10, 10, 0, 1, 30, aim));
      const fig = figure(kind);
      let worst = 0;
      let worstGun = 0;
      steps([q], 12, (k) => {
        if (k < 60 * 2) return;
        q.members.forEach((m, i) => {
          worst = Math.max(worst, Math.abs(angleDiff(m.yaw, aim)));
          if (k % 120 !== 0) return;
          // The figure posed as the match view poses it: turned by its yaw, any turret on the figure's own body.
          fig.tree.root.rotation.set(0, -m.yaw, 0);
          const gait = squadFigure(fig.def, m, i, q.seed, k * 16);
          poseRig(fig.tree, { turret: turretOnBody(aim, m.yaw), kick: 0, lunge: 0, pitch: gait.pitch, roll: gait.roll, bob: gait.bob, phase: gait.phase, stride: gait.stride, dist: gait.dist, turnRate: gait.turnRate, time: k * 16, reach: 0, walker: fig.def.move === 'walker', crouch: gait.crouch });
          fig.tree.root.updateMatrixWorld(true);
          const muzzle = fig.tree.muzzles[0];
          if (!muzzle) return;
          const dir = new THREE.Vector3().setFromMatrixColumn(muzzle.matrixWorld, 0);
          worstGun = Math.max(worstGun, Math.abs(angleDiff(Math.atan2(dir.z, dir.x), aim)));
        });
      });
      expect(worst, kind).toBeLessThan((5 * Math.PI) / 180);
      expect(worstGun, kind).toBeLessThan((8 * Math.PI) / 180);
    }
  });

  it('SQD-11: with a steady target no figure twitches: its turn never reverses from one frame to the next, firing, marching or beside another squad', () => {
    for (const kind of ['hum_rifleman', 'shb_shardling', 'hum_bastion', 'ali_carapace']) {
      const gap = (UNIT_DEFS[kind]!.radius * 2) / FP;
      const qs = [squad(kind, 71, stand(10, 10, 0, 1, 30, 0.7)), squad(kind, 72, (s) => ({ x: 10, z: 10 + gap, vx: 0, vz: 0, heading: 0, aiming: s > 1, aim: 0.7 })), squad(kind, 73, (s) => ({ x: 14 + 0.5 * s, z: 14, vx: 0.5, vz: 0, heading: 0, aiming: false, aim: 0 }))];
      const prev = qs.map((q) => q.members.map((m) => [m.yaw, 0]));
      let reversals = 0;
      steps(qs, 10, (k) => {
        qs.forEach((q, s) =>
          q.members.forEach((m, i) => {
            const p = prev[s]![i]!;
            const turn = angleDiff(p[0]!, m.yaw);
            // A turn of over a quarter of a degree one way, then over a quarter of a degree back the next frame.
            if (k > 90 && Math.abs(turn) > 0.004 && Math.abs(p[1]!) > 0.004 && Math.sign(turn) !== Math.sign(p[1]!)) reversals++;
            prev[s]![i] = [m.yaw, turn];
          }),
        );
      });
      expect(reversals, kind).toBe(0);
    }
  });
});

describe('one squad step for the match, the preview and the menu (SQD-12)', () => {
  it('SQD-12: the preview stands a squad in the match\'s firing line, spaced by the same footprint', () => {
    for (const kind of SQUADS) {
      const def = UNIT_RIGS[kind]!();
      const fp = spacedFootprint(kind, def);
      expect(fp, kind).toEqual(squadFootprint(kind, def));
      const n = UNIT_DEFS[kind]!.squad!;
      for (let i = 0; i < n; i++) expect(previewSlot(i, n, fp), kind).toEqual(slot('fire', i, n, fp));
    }
  });

  it('SQD-12: the match view, the preview and the menu scene all step squads and pose their figures through the shared squad step', () => {
    for (const f of ['src/render3d/view3d.ts', 'src/render3d/preview3d.ts', 'src/render3d/menuScene3d.ts']) {
      const src = readFileSync(f, 'utf8');
      for (const call of ['stepSquad(', 'squadFigure(', 'squadFootprint(']) expect(src, `${f} ${call}`).toContain(call);
      // Spaced by the footprint for every squad, never only heavy infantry's.
      expect(src, f).not.toMatch(/spaced \? .*fp/);
    }
    const preview = readFileSync('src/render3d/preview3d.ts', 'utf8');
    // The preview's squad centre follows as in a match, and it holds a steady aim while it fires (no sweeping aim).
    expect(preview).toContain('SQUAD_SMOOTH_TIME');
    expect(preview).not.toMatch(/s\.aim = mo\.heading \+ [\d.]+ \* Math\.sin/);
    const menu = readFileSync('src/render3d/menuScene3d.ts', 'utf8');
    expect(menu).toContain('fp: f.fp, others: f.near');
  });

  it('SQD-12: a strolling figure walks: its gait strides and its walk cycle follows the ground it covers, and it stands still when it stops', () => {
    const def = UNIT_RIGS.hum_rifleman!();
    const fp = squadFootprint('hum_rifleman', def);
    const members = [0, 1, 2].map((i) => newMember({ x: 5, z: 5, heading: 0, seed: 3 }, i, 3, fp));
    let strode = 0;
    let settled = 1;
    const phases: number[] = [];
    // Idle in the menu scene: still, then the squad's spot moves and the figures walk after it.
    for (let k = 0; k < 600; k++) {
      const x = k < 300 ? 5 : 5 + Math.min(1, (k - 300) / 60) * 1.5;
      stepSquad(members, { x, z: 5, vx: 0, vz: 0, heading: 0, aiming: false, aim: 0, alive: 3, t: (k * 1000) / 60, dt: 1 / 60, seed: 3, free: () => true, fp });
      const g = squadFigure(def, members[0]!, 0, 3, (k * 1000) / 60);
      strode = Math.max(strode, g.stride);
      if (k > 500) settled = Math.min(settled, g.stride);
      phases.push(g.phase);
    }
    expect(strode).toBeGreaterThan(0.5);
    // The walk cycle advanced while it walked, and stands still once it has settled.
    expect(phases[420]! - phases[300]!).toBeGreaterThan(1);
    expect(settled).toBeLessThan(0.2);
  });
});

/** Each infantry kind's figure scale and stride before round 11 (spec 039), to hold SQD-13's "1.3 times its old size". */
const OLD_FIGURES: Readonly<Record<string, { scale: number; stride?: number }>> = {
  hum_rifleman: { scale: 1.35, stride: 0.46 },
  hum_rocketeer: { scale: 1.45, stride: 0.46 },
  hum_bastion: { scale: 1.55, stride: 0.5 },
  ali_skitter: { scale: 1.35, stride: 0.26 },
  ali_spitter: { scale: 1.3, stride: 0.3 },
  ali_carapace: { scale: 1.55, stride: 0.4 },
  shb_shardling: { scale: 1.25 },
  shb_lancer: { scale: 1.15, stride: 0.42 },
  shb_facetguard: { scale: 1.4 },
};
/** Each infantry kind's footprint radius in the simulation, 1/256 tiles: unchanged by SQD-13. */
const SIM_RADIUS: Readonly<Record<string, number>> = { hum_rifleman: 80, hum_rocketeer: 80, hum_bastion: 88, ali_skitter: 70, ali_spitter: 76, ali_carapace: 88, shb_shardling: 80, shb_lancer: 80, shb_facetguard: 88 };

describe('larger infantry figures, standing closer (SQD-13, SQD-14)', () => {
  it('SQD-13: every infantry figure, light and heavy, of every faction, is drawn at 1.3 times its old size, its stride with it so its feet still plant', () => {
    expect(INFANTRY_FIGURE_SCALE).toBe(1.3);
    expect([...INFANTRY_KINDS].sort()).toEqual([...SQUADS].sort());
    expect(Object.keys(OLD_FIGURES).sort()).toEqual([...SQUADS].sort());
    for (const kind of SQUADS) {
      const def = UNIT_RIGS[kind]!();
      const old = OLD_FIGURES[kind]!;
      expect(def.scale, kind).toBeCloseTo(old.scale * 1.3, 9);
      if (old.stride === undefined) expect(def.stride, kind).toBeUndefined();
      else expect(def.stride, kind).toBeCloseTo(old.stride * 1.3, 9);
      // Its body measured at the drawn size: 1.3 times the circle round the old figure's.
      const before = rigBodyFootprint({ ...def, scale: old.scale, ...(old.stride !== undefined ? { stride: old.stride } : {}) });
      expect(figureRadius(squadFootprint(kind, def)) / figureRadius(before), kind).toBeCloseTo(1.3, 6);
    }
    // Nothing else is drawn larger.
    for (const kind of Object.keys(UNIT_RIGS)) if (!SQUADS.includes(kind)) expect(INFANTRY_KINDS, kind).not.toContain(kind);
  });

  it('SQD-13: the match view, the unit sheet\'s preview and the menu scene draw a figure at its rig\'s scale; the classic view draws squads 1.3 times larger', () => {
    for (const f of ['src/render3d/view3d.ts', 'src/render3d/preview3d.ts', 'src/render3d/menuScene3d.ts']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).toContain('UNIT_RIGS[');
      expect(src, f).toMatch(/root\.scale\.setScalar\(def\.scale \?\? 1\)/);
    }
    expect(SQUAD_FIGURE_SCALE_2D).toBeCloseTo(0.8 * 1.3, 9);
    expect(readFileSync('src/render/unitArt.ts', 'utf8')).toContain('const figureScale = mates.length > 0 ? SQUAD_FIGURE_SCALE_2D : 1;');
  });

  it('SQD-13: units\' footprints in the simulation are unchanged', () => {
    for (const kind of SQUADS) expect(UNIT_DEFS[kind]!.radius, kind).toBe(SIM_RADIUS[kind]);
  });

  it('SQD-14: figures stand closer: the circle round the body at the new size plus a smaller gap, so a rifle squad\'s stand about 0.45 tiles apart and heavy infantry\'s about 0.65', () => {
    // Round 10 kept a gap of 0.03 and 0.03 of wander room each side.
    expect(FIGURE_GAP).toBeLessThan(0.03);
    expect(CELL).toBeLessThan(0.03);
    expect(FIGURE_GAP).toBeGreaterThan(0);
    for (const kind of SQUADS) {
      const fp = squadFootprint(kind, UNIT_RIGS[kind]!());
      const r = figureRadius(fp);
      expect(spacing(fp), kind).toBeCloseTo(2 * r + FIGURE_GAP + 2 * CELL, 9);
      // Closer for their size than round 10 stood them: shoulder to shoulder, little more than a body's width apart.
      const old = (2 * r) / 1.3 + 0.09;
      expect(spacing(fp) / (2 * r), kind).toBeLessThan(old / ((2 * r) / 1.3));
      expect(spacing(fp) / (2 * r), kind).toBeLessThan(1.15);
    }
    const rifle = spacing(squadFootprint('hum_rifleman', UNIT_RIGS.hum_rifleman!()));
    expect(rifle).toBeGreaterThan(0.43);
    expect(rifle).toBeLessThan(0.47);
    for (const kind of ['hum_bastion', 'shb_facetguard']) {
      const heavy = spacing(squadFootprint(kind, UNIT_RIGS[kind]!()));
      expect(heavy, kind).toBeGreaterThan(0.6);
      expect(heavy, kind).toBeLessThan(0.68);
    }
  });

  it('SQD-14: bodies never touch at any yaw: two figures each anywhere in their cells stand two body circles and a gap apart, in the match\'s formations and the preview', () => {
    for (const kind of SQUADS) {
      const def = UNIT_RIGS[kind]!();
      const fp = squadFootprint(kind, def);
      const r = figureRadius(fp);
      // Every body point, standing or walking, whichever way the figure turns, is inside the circle.
      const f = figure(kind);
      for (const [stride, phase] of [[0, 0], [1, 0], [1, Math.PI / 2], [1, Math.PI]] as const) {
        poseRig(f.tree, { turret: 0, kick: 0, lunge: 0, pitch: 0, roll: 0, bob: 0, phase, stride, dist: 0, turnRate: 0, time: 0, reach: 0, walker: def.move === 'walker', crouch: 0 });
        f.tree.root.updateMatrixWorld(true);
        eachBodyPoint(f.tree, f.pts, f.weapon, (p) => expect(Math.hypot(p.x, p.z) * (def.scale ?? 1), kind).toBeLessThanOrEqual(r + 1e-9));
      }
      const n = UNIT_DEFS[kind]!.squad!;
      for (const at of [(i: number) => previewSlot(i, n, fp), (i: number) => slot('march', i, n, fp), (i: number) => slot('idle', i, n, fp), (i: number) => slot('fire', i, n, fp)]) {
        for (let a = 0; a < n; a++) {
          for (let b = a + 1; b < n; b++) {
            const [ax, az] = at(a);
            const [bx, bz] = at(b);
            expect(Math.hypot(ax - bx, az - bz) - 2 * CELL, `${kind} ${a}-${b}`).toBeGreaterThanOrEqual(2 * r + FIGURE_GAP - 1e-9);
          }
        }
      }
    }
  });

  it('SQD-14: two squads crowded side by side never put a figure in another, and a figure crowded far from its spot walks back rather than jumping', () => {
    for (const [a, b] of [['hum_rifleman', 'hum_bastion'], ['shb_lancer', 'shb_facetguard'], ['ali_skitter', 'ali_carapace']] as const) {
      const gap = (UNIT_DEFS[b]!.radius * 2) / FP;
      expect(run([squad(a, 81, stand(10, 10, 0, 1, 12, 0.4)), squad(b, 82, stand(10, 10 + gap, 0, 1, 12, 0.4))], 12), `${a} ${b}`).toEqual([]);
      const qs = [squad(a, 83, followed(patrol(10, 10))), squad(b, 84, followed(patrol(10, 10 + gap)))];
      const last = qs.map((q) => q.members.map((m) => [m.x, m.z]));
      let worst = 0;
      steps(qs, 26, (k) => {
        qs.forEach((q, s) =>
          q.members.forEach((m, i) => {
            const p = last[s]![i]!;
            if (k > 0) worst = Math.max(worst, Math.hypot(m.x - p[0]!, m.z - p[1]!));
            last[s]![i] = [m.x, m.z];
          }),
        );
      });
      expect(worst, `${a} ${b}`).toBeLessThan(0.05);
    }
  });
});

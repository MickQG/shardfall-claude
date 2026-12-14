import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { UNIT_DEFS } from '../../src/data/defs';
import { FP } from '../../src/sim';
import { bodyPose, gaitPhase } from '../../src/render3d/motion';
import { previewSlot, spacedFootprint } from '../../src/render3d/preview3d';
import { poseRig, rigFootprint, rigTree, type RigDef, type RigTree } from '../../src/render3d/rig';
import { newMember, overlap, stepSquad, type Crowd, type Footprint, type Member, type SquadFrame } from '../../src/render3d/squad3d';
import { UNIT_RIGS } from '../../src/render3d/units3d';

const HEAVY = ['hum_bastion', 'ali_carapace', 'shb_facetguard'] as const;

/** A figure ready to be posed and measured: its rig and every drawn point, in each part's own frame. */
interface Figure {
  def: RigDef;
  tree: RigTree;
  pts: THREE.Vector3[][];
}

function figure(kind: string): Figure {
  const def = UNIT_RIGS[kind]!();
  const tree = rigTree(def);
  const pts = tree.drawn.map((d) =>
    def.shapes[d.geo]!().pieces.flatMap((p) => {
      const pos = p.geo.getAttribute('position');
      return Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i));
    }),
  );
  return { def, tree, pts };
}

/**
 * The bounding box a member's drawn figure covers on the ground, in its own frame (x forward, z right), tiles: its
 * parts posed as the match view poses them (stride, body sway, kneeling, recoil), measured from every drawn point.
 */
function measuredBox(f: Figure, m: Member, i: number, seed: number, t: number, kick: number): Footprint {
  const phase = gaitPhase(m.motion.dist, f.def.stride ?? 1) + i * 1.7 + seed;
  const pose = bodyPose(f.def.move, m.motion, phase, t, seed + i);
  poseRig(f.tree, { turret: 0, kick, lunge: 0, pitch: pose.pitch, roll: pose.roll, bob: pose.bob, phase, stride: m.motion.stride, dist: m.motion.dist, turnRate: m.motion.turnRate, time: t, reach: 0, walker: f.def.move === 'walker', crouch: m.crouch });
  f.tree.root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  f.tree.drawn.forEach((d, k) => {
    for (const p of f.pts[k]!) box.expandByPoint(v.copy(p).applyMatrix4(d.obj.matrixWorld));
  });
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
 * Run squads side by side as the match view does (each steps its members clear of the others', HVY-8) for `secs`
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
    if (k % 4 !== 0) continue;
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
      const fp = rigFootprint(UNIT_RIGS[kind]!());
      expect(fp.x1 - fp.x0, kind).toBeGreaterThan(0.25);
      // Wider than the gap the rifle squads' formation leaves between neighbours (0.3 in a firing line, 0.2 in a wedge):
      // spacing them as riflemen is what made them stand in each other.
      expect(fp.z1 - fp.z0, kind).toBeGreaterThan(0.3);
      expect(spacedFootprint(kind, UNIT_RIGS[kind]!())).toEqual(fp);
    }
    expect(spacedFootprint('hum_rifleman', UNIT_RIGS.hum_rifleman!())).toBeNull();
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

  it('HVY-8: in the unit sheet preview the heavy infantry pair stands apart, standing and kneeling', () => {
    for (const kind of HEAVY) {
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

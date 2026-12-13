import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SOUND_QUEUE_KEEP, SOUND_STARTS_PER_FRAME, StartQueue } from '../../src/audio/startQueue';
import { CombatFx } from '../../src/render3d/fx3d';
import { Instancer } from '../../src/render3d/instancer';
import { poseRig, rigTree, type RigPose, type RigTree } from '../../src/render3d/rig';
import { UNIT_RIGS } from '../../src/render3d/units3d';
import { SCATTER_CHUNK } from '../../src/render3d/view3d';

/** A walking, aiming, firing pose at time `t`. */
const poseAt = (t: number): RigPose => ({
  turret: Math.sin(t / 300),
  kick: (t % 400) / 400,
  lunge: 0,
  pitch: 0.02 * Math.sin(t / 200),
  roll: 0.01,
  bob: 0.02,
  phase: t / 250,
  stride: 1,
  dist: t / 500,
  turnRate: 0.2,
  time: t,
  reach: 0.1,
  walker: true,
  crouch: 0,
  elev: 0.5,
  aim: 0.1,
});

/** Every node recomposed every frame, as before PERF-8. */
const thaw = (tree: RigTree): RigTree => {
  tree.root.traverse((n) => (n.matrixAutoUpdate = true));
  return tree;
};

describe('PERF-8: rig parts that never move keep their built matrix', () => {
  it('PERF-8: only the root, animated nodes and leg links are recomposed each frame; the rest are frozen', () => {
    for (const kind of Object.keys(UNIT_RIGS)) {
      const tree = rigTree(UNIT_RIGS[kind]!());
      const moving = new Set<THREE.Object3D>([tree.root]);
      for (const a of tree.anims) {
        moving.add(a.obj);
        for (const l of a.links ?? []) moving.add(l);
      }
      tree.root.traverse((n) => expect(n.matrixAutoUpdate, `${kind}`).toBe(moving.has(n)));
    }
  });

  it('PERF-8: every drawn part and muzzle of every unit model ends each frame exactly where recomposing every node would put it', () => {
    for (const kind of Object.keys(UNIT_RIGS)) {
      const def = UNIT_RIGS[kind]!();
      const frozen = rigTree(def);
      const full = thaw(rigTree(def));
      for (let t = 0; t < 2000; t += 170) {
        for (const tree of [frozen, full]) {
          tree.root.position.set(t / 400, 0, Math.sin(t / 500));
          tree.root.rotation.y = t / 900;
          poseRig(tree, poseAt(t));
          tree.root.updateMatrixWorld(true);
        }
        const nodes = [...frozen.drawn.map((d) => d.obj), ...frozen.muzzles];
        const twins = [...full.drawn.map((d) => d.obj), ...full.muzzles];
        nodes.forEach((n, i) => {
          const a = n.matrixWorld.elements;
          const b = twins[i]!.matrixWorld.elements;
          for (let k = 0; k < 16; k++) expect(a[k], `${kind} t=${t}`).toBeCloseTo(b[k]!, 9);
        });
      }
    }
  });
});

describe('PERF-9: what never moves is never recomposed', () => {
  it('PERF-9: instanced batches and their shadow stand-ins keep their own (identity) matrix', () => {
    const parent = new THREE.Group();
    const inst = new Instancer(parent);
    const geo = new THREE.BoxGeometry();
    const stand = new THREE.BoxGeometry();
    const m = new THREE.Matrix4().makeTranslation(3, 0, 2);
    inst.begin();
    for (let i = 0; i < 40; i++) inst.push('a', geo, new THREE.MeshStandardMaterial(), true, m, undefined, 0, stand);
    inst.end();
    const meshes = parent.children as THREE.InstancedMesh[];
    expect(meshes.length).toBe(2); // the batch and its shadow stand-in, regrown in place
    for (const mesh of meshes) {
      expect(mesh.matrixAutoUpdate).toBe(false);
      expect(mesh.matrix.equals(new THREE.Matrix4())).toBe(true);
    }
  });

  it('PERF-9: the effect pools never recompose their own matrix', () => {
    const fx = new CombatFx();
    const pools = fx.root.children.filter((c) => (c as THREE.InstancedMesh).isInstancedMesh && (c as THREE.Mesh).geometry.getAttribute('instanceOpacity'));
    expect(pools.length).toBe(3);
    for (const p of pools) expect(p.matrixAutoUpdate).toBe(false);
  });
});

describe('PERF-10: fewer draw calls for the same picture', () => {
  const at = new THREE.Vector3(10, 0, 10);
  const drawables = (fx: CombatFx): THREE.Object3D[] => {
    const out: THREE.Object3D[] = [];
    fx.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints) out.push(o);
    });
    return out;
  };
  const pool = (fx: CombatFx, order: number): THREE.InstancedMesh => fx.root.children.find((c) => (c as THREE.InstancedMesh).isInstancedMesh && c.renderOrder === order && (c as THREE.Mesh).geometry.getAttribute('instanceOpacity')) as THREE.InstancedMesh;

  it('PERF-10: scorch marks, acid puddles and shockwave rings are each one instanced draw, however many show', () => {
    const fx = new CombatFx();
    const before = drawables(fx).length;
    for (let i = 0; i < 40; i++) fx.explosion(new THREE.Vector3(i, 0, i % 7), 1, i * 10);
    fx.shot('acidBig', new THREE.Vector3(0, 0.3, 0), at, 300, 0);
    for (let t = 16; t <= 420; t += 16) fx.update(t, 0.016);
    expect(drawables(fx).length).toBe(before);
    const scorches = pool(fx, 2);
    const puddles = pool(fx, 3);
    expect(scorches.count).toBe(24); // the whole pool shows, in one draw
    expect(puddles.count).toBeGreaterThan(0);
    expect(fx.puddles.filter((p) => p.mesh.visible).length).toBe(puddles.count);
  });

  it('PERF-10: each mark keeps its own colour and fades on its own opacity', () => {
    const fx = new CombatFx();
    fx.explosion(new THREE.Vector3(5, 0, 5), 1, 0);
    fx.update(100, 0.016);
    const scorches = pool(fx, 2);
    const alpha = scorches.geometry.getAttribute('instanceOpacity');
    const first = alpha.getX(0);
    expect(first).toBeCloseTo(0.75);
    fx.update(12000, 0.016);
    expect(alpha.getX(0)).toBeLessThan(first);
    expect(alpha.getX(0)).toBeGreaterThan(0);
    const c = new THREE.Color();
    scorches.getColorAt(0, c);
    expect(c.getHex()).toBe(0x0a0806);
    // Once faded out, a mark is no longer drawn.
    fx.update(20000, 0.016);
    expect(scorches.count).toBe(0);
  });

  it('PERF-10: scattered plants and stones are grouped in chunks of 32 tiles', () => {
    expect(SCATTER_CHUNK).toBe(32);
  });
});

describe('PERF-11: sound starts are spread over frames', () => {
  it('PERF-11: at most two sounds start in a frame, the rest wait in order', () => {
    expect(SOUND_STARTS_PER_FRAME).toBe(2);
    const q = new StartQueue<number>();
    for (let i = 0; i < 5; i++) q.push(i);
    const started: number[][] = [];
    for (let f = 0; f < 4; f++) {
      const now: number[] = [];
      q.drain((x) => now.push(x));
      started.push(now);
    }
    expect(started).toEqual([[0, 1], [2, 3], [4], []]);
  });

  it('PERF-11: a burst far beyond what can start soon lets its oldest go', () => {
    expect(SOUND_QUEUE_KEEP).toBe(8);
    const q = new StartQueue<number>();
    for (let i = 0; i < 30; i++) q.push(i);
    expect(q.length).toBe(SOUND_QUEUE_KEEP);
    expect(q.dropped).toBe(30 - SOUND_QUEUE_KEEP);
    const out: number[] = [];
    q.drain((x) => out.push(x));
    expect(out).toEqual([22, 23]);
  });
});

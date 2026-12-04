import { Shape, type Paint, type V3 } from './kit';
import { crystalRigs, type RigDef, type RigNode } from './rig';

/**
 * Shardborn building models (SHB-3), milestone 0: shown only by the mockup page (`?mockup=shardborn`, SHB-5), never in a
 * match. The buildings here are PLACEHOLDERS (faceted crystal growths filling their footprints) until the real models
 * replace them; the tables' names, keys and shapes stay as they are.
 *
 * How to write a model here (the same conventions as `buildings3d.ts`; see `rig.ts` for every field):
 * - Axes and scale: forward is +X, up is +Y, +Z to the right; one tile is one unit; the origin is the footprint's ground
 *   centre. A building `w` by `h` tiles (`src/data/shardborn.ts`) spans x in [-w/2, w/2] and z in [-h/2, h/2]; fill it as
 *   the other factions' buildings do (theirs are about 0.06 inside the edges, Vrax hives spill a little over). Keep the
 *   tall parts toward the back (-X, -Z): the game camera looks from +X +Z and must see the front.
 * - Shapes: `shapes` maps names to functions that build a `Shape` (`kit.ts`: box, cyl, cone, ball, lathe, ring, hull,
 *   slab, strut, rock); `root` is a tree of nodes, each drawing one shape (`geo`) at its `at`/`rot`, optionally animated
 *   (`anim`) and with `kids`. `def(w, h, height, shapes, kids)` below makes the usual building rig: a static `body` shape
 *   plus any extra nodes (a turret, a turning prism, a spinning ring).
 * - Material: every table goes through `crystalRigs`, which gives each rig the crystal style (SHB-4): flat-shaded facets,
 *   glossy, slightly transparent, each facet glowing faintly in its own colour. Do not set `organic` or `style`. Prefer
 *   few-sided pieces (`seg` 3 to 6, `rock` with `detail: 0`): they read as cut crystal.
 * - Colours: the palette below for the crystal, `'team'` (the owner's colour) on the brightest facets so each building
 *   shows its team colour (SHB-3); `glow: true` for lit seeds, wells and intakes.
 * - Animation: `spin` (a turning prism head or ring), `breathe` (a pulsing seed), `turret` (the Refractor's head turns
 *   to its target). Armed buildings (Refractor) need a `{ muzzle: true }` node, its +X along the shot, and a `weapon` look.
 * - The Root Spire's dock (ECO-7, R3D-22): in a match a refinery's dock is drawn as its own model on the pad tile beside
 *   the footprint. `SHB_DOCK_RIGS.shb_root` stands on the pad's centre with +X pointing away from the building, whose wall
 *   is at x = -0.5; `SHB_DOCK_INTAKE.shb_root` is how far in from the pad's centre the Tumbler unloads (the glowing intake
 *   at the spire's foot). The mockup draws the dock against the spire's +X side.
 * - Check your work: `npx tsx scripts/mockup-shot.ts --out <dir> shb_root lineup` saves pictures of the mockup;
 *   `npx vitest run tests/unit/shardborn.test.ts` checks every model builds and fills its footprint.
 */

const PALE = 0xbfe3ee;
const MID = 0x7fb4c8;
const DEEP = 0x35566e;
const CORE = 0xd6fbff;
/** The dark rooted ground the crystals grow from. */
const BED = 0x1c2a36;

const shape = (): Shape => new Shape();

const def = (w: number, h: number, height: number, shapes: RigDef['shapes'], kids: RigNode[] = [], o: Partial<RigDef> = {}): RigDef => ({
  shapes,
  root: { kids: [{ geo: 'body' }, ...kids] },
  move: 'static',
  radius: Math.max(w, h) / 2,
  height,
  ...o,
});

/** A low faceted bed of crystal ground filling a `w` by `h` footprint. */
function bed(s: Shape, w: number, h: number): Shape {
  s.hull([[w / 2 - 0.05, -h / 2 + 0.2], [w / 2 - 0.05, h / 2 - 0.2], [w / 2 - 0.25, h / 2 - 0.04], [-w / 2 + 0.25, h / 2 - 0.04], [-w / 2 + 0.05, h / 2 - 0.2], [-w / 2 + 0.05, -h / 2 + 0.2], [-w / 2 + 0.25, -h / 2 + 0.04], [w / 2 - 0.25, -h / 2 + 0.04]], 0.08, BED, { bevel: 0.03 });
  return s;
}

/** A crystal spike of radius `r` and height `len`, standing at `at` and leaning by `rot`. */
function spike(s: Shape, at: V3, len: number, r: number, paint: Paint, rot: V3 = [0, 0, 0]): Shape {
  return s.cone(r, len, paint, { at: [at[0], at[1] + len / 2, at[2]], rot, seg: 5 });
}

function core(): RigDef {
  return def(3, 3, 2.2, {
    body: () => {
      const s = bed(shape(), 3, 3);
      s.rock(0.7, DEEP, 23, { at: [-0.2, 0.4, -0.2], rough: 0.3 });
      spike(s, [-0.3, 0.2, -0.3], 1.9, 0.32, PALE);
      spike(s, [0.2, 0.1, -0.5], 1.3, 0.22, MID, [-0.2, 0, -0.15]);
      spike(s, [-0.6, 0.1, 0.3], 1.4, 0.24, 'team', [0.2, 0, 0.15]);
      spike(s, [0.5, 0.05, 0.5], 0.8, 0.18, 'team', [0.25, 0, -0.3]);
      spike(s, [-0.9, 0.05, -0.8], 1.0, 0.2, MID);
      s.ball(0.25, CORE, { at: [0.35, 0.35, 0.1], seg: 6, glow: true });
      return s;
    },
  });
}

function well(): RigDef {
  return def(2, 2, 1.3, {
    body: () => {
      const s = bed(shape(), 2, 2);
      s.cyl(0.45, 0.05, CORE, { at: [0, 0.1, 0], seg: 8, glow: true });
      s.ring(0.5, 0.05, DEEP, { at: [0, 0.1, 0], seg: 8 });
      return s;
    },
    ring: () => {
      const s = shape();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        spike(s, [Math.cos(a) * 0.65, 0, Math.sin(a) * 0.65], 0.9 + (i % 2) * 0.3, 0.12, i % 2 ? 'team' : PALE, [Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2]);
      }
      return s;
    },
  }, [{ geo: 'ring', at: [0, 0.08, 0], anim: { k: 'spin', axis: 'y', rate: 0.15 } }]);
}

function root(): RigDef {
  return def(3, 2, 1.9, {
    body: () => {
      const s = bed(shape(), 3, 2);
      spike(s, [-0.5, 0.05, 0], 1.8, 0.3, PALE);
      spike(s, [-0.5, 0.05, 0], 1.2, 0.36, 'team', [0, 0.5, 0]);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        s.strut([-0.5, 0.15, 0], [-0.5 + Math.cos(a) * 1.15, 0.05, Math.sin(a) * 0.8], 0.07, i % 2 ? MID : DEEP, { r2: 0.02, seg: 4 });
      }
      s.rock(0.3, MID, 29, { at: [0.6, 0.2, -0.4] });
      return s;
    },
  });
}

function garden(): RigDef {
  return def(2, 2, 0.9, {
    body: () => {
      const s = bed(shape(), 2, 2);
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < 4; i++) spike(s, [-0.6 + row * 0.6, 0.05, -0.6 + i * 0.4], 0.35 + ((row + i) % 3) * 0.15, 0.1, (row + i) % 3 === 0 ? 'team' : (row + i) % 2 ? PALE : MID);
      return s;
    },
  });
}

function forge(): RigDef {
  return def(3, 3, 1.6, {
    body: () => {
      const s = bed(shape(), 3, 3);
      for (const z of [0.55, -0.55]) s.rock(0.85, DEEP, z > 0 ? 31 : 37, { at: [-0.2, 0.6, z], scale: [1, 1, 0.6], rough: 0.25 });
      s.ball(0.35, CORE, { at: [0.1, 0.45, 0], seg: 6, glow: true });
      for (let i = 0; i < 5; i++) spike(s, [-0.2 + (i % 2) * 0.2, 0.2, -0.3 + i * 0.15], 0.5, 0.08, i % 2 ? 'team' : PALE, [0, 0, -0.5]);
      return s;
    },
  });
}

function refractor(): RigDef {
  return def(1, 1, 1.0, {
    body: () => {
      const s = shape();
      s.cyl(0.49, 0.1, BED, { at: [0, 0.05, 0], seg: 6 });
      s.cyl(0.16, 0.55, MID, { at: [0, 0.37, 0], r2: 0.24, seg: 6 });
      s.ring(0.22, 0.03, 'team', { at: [0, 0.3, 0], seg: 6 });
      return s;
    },
    head: () => {
      const s = shape();
      s.ball(0.06, CORE, { seg: 6, glow: true });
      s.cone(0.14, 0.28, PALE, { at: [0.08, 0, 0], rot: [0, 0, -Math.PI / 2], seg: 4 });
      s.cone(0.12, 0.16, 'team', { at: [-0.06, 0, 0], rot: [0, 0, Math.PI / 2], seg: 4 });
      return s;
    },
  }, [{ anim: { k: 'turret' }, at: [0, 0.75, 0], geo: 'head', kids: [{ muzzle: true, at: [0.24, 0, 0] }] }], { weapon: 'pulse' });
}

function vault(): RigDef {
  return def(2, 2, 1.5, {
    body: () => {
      const s = bed(shape(), 2, 2);
      for (let i = 0; i < 4; i++) s.cyl(0.75 - i * 0.14, 0.24, i % 2 ? 'team' : PALE, { at: [-0.1, 0.2 + i * 0.28, -0.1], r2: 0.8 - i * 0.14, seg: 6, open: false });
      s.ball(0.16, CORE, { at: [-0.1, 1.35, -0.1], seg: 6, glow: true });
      return s;
    },
  });
}

function cascade(): RigDef {
  return def(3, 3, 2.6, {
    body: () => {
      const s = bed(shape(), 3, 3);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        s.rock(0.45, DEEP, 41 + i, { at: [-0.3 + Math.cos(a) * 0.55, 0.25, -0.3 + Math.sin(a) * 0.55], rough: 0.35 });
      }
      spike(s, [-0.3, 0.3, -0.3], 2.3, 0.26, PALE);
      for (let i = 0; i < 3; i++) s.ring(0.3 - i * 0.06, 0.03, CORE, { at: [-0.3, 0.9 + i * 0.45, -0.3], seg: 6, glow: true });
      spike(s, [0.5, 0.05, 0.6], 0.7, 0.15, 'team', [0.3, 0, -0.3]);
      return s;
    },
  });
}

/** The Root Spire's dock (ECO-7, R3D-22): a glowing intake on the pad at the spire's foot, where Tumblers unload. */
function rootDock(): RigDef {
  return def(1, 1, 0.4, {
    body: () => {
      const s = shape();
      s.cyl(0.46, 0.04, BED, { at: [0, 0.02, 0], seg: 6 });
      s.cyl(0.22, 0.04, CORE, { at: [-SHB_DOCK_INTAKE.shb_root!, 0.05, 0], seg: 6, glow: true });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        spike(s, [-SHB_DOCK_INTAKE.shb_root! + Math.cos(a) * 0.28, 0.03, Math.sin(a) * 0.28], 0.2, 0.05, i % 2 ? 'team' : PALE, [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4]);
      }
      return s;
    },
  });
}

/** How far in from the pad's centre the Root Spire's intake takes the load (as `DOCK_INTAKE` in buildings3d.ts). */
export const SHB_DOCK_INTAKE: Readonly<Record<string, number>> = { shb_root: 0.45 };

/** The Root Spire's dock model (as `DOCK_RIGS` in buildings3d.ts), in the crystal style (SHB-4). */
export const SHB_DOCK_RIGS: Readonly<Record<string, () => RigDef>> = crystalRigs({ shb_root: rootDock });

/** Shardborn building models by kind (SHB-3), every one in the crystal style (SHB-4). Same shape as `BUILDING_RIGS`. */
export const SHB_BUILDING_RIGS: Readonly<Record<string, () => RigDef>> = crystalRigs({
  shb_core: core,
  shb_well: well,
  shb_root: root,
  shb_garden: garden,
  shb_forge: forge,
  shb_refractor: refractor,
  shb_vault: vault,
  shb_cascade: cascade,
});

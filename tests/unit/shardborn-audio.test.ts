import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BUILDING_DEFS, buildingDef, UNIT_DEFS, unitDef } from '../../src/data/defs';
import { worldSoundFor, type SoundWho } from '../../src/audio/plan';
import {
  ackRecipe,
  ACK_KINDS,
  CRYSTAL_ATTACK,
  CRYSTAL_ONLY,
  CRYSTAL_RING,
  CRYSTAL_SOUNDS,
  CRYSTAL_TOP,
  GLASS,
  MOVE_CLASSES,
  MOVE_LOOPS,
  moveClass,
  moveLoopSamples,
  paletteOf,
  recipeFor,
  WORLD_SOUNDS,
  type Layer,
  type Recipe,
  type WorldName,
} from '../../src/audio/recipes';
import { createGame, FP, snapshot, submit, tick, type Game, type MapDef, type SimEvent } from '../../src/sim';

const SHB_UNITS = Object.keys(UNIT_DEFS).filter((k) => k.startsWith('shb_'));
const SHB_BUILDINGS = Object.keys(BUILDING_DEFS).filter((k) => k.startsWith('shb_'));
const OWNER = 1;
/** Ids 100+ are the Shardborn kinds, in the order of SHB_UNITS then SHB_BUILDINGS. */
const KINDS = [...SHB_UNITS, ...SHB_BUILDINGS];
const who: SoundWho = { kindOf: (id) => KINDS[id - 100], factionOf: (o) => (o === OWNER ? 'crystal' : 'human'), boomFaction: () => 'crystal' };
const shot = (src: number, weapon: string, extra: Partial<Extract<SimEvent, { t: 'shot' }>> = {}): SimEvent => ({ t: 'shot', x: 0, y: 0, tx: FP, ty: 0, weapon, owner: OWNER, air: false, flight: 0, src, ...extra });

/** Every world event a Shardborn kind can make, as the sim emits them. */
function shardbornEvents(): SimEvent[] {
  const ev: SimEvent[] = [];
  KINDS.forEach((kind, i) => {
    const id = 100 + i;
    const w = (UNIT_DEFS[kind] ?? BUILDING_DEFS[kind])?.weapon;
    // A channelled laser always holds (SHB-13); a laser that does not is a pulse (the Choir's, SHB-50).
    if (w) ev.push(shot(id, w.look ?? w.type, w.channel ? { hold: 10 } : {}), shot(id, w.look ?? w.type, { volley: 1, delay: 3, ...(w.channel ? { hold: 10 } : {}) }));
    if (w?.type === 'prism') ev.push(shot(id, 'prism', { bounce: true }));
    if (w?.channel) ev.push(shot(id, 'laser', { hold: 10 }), shot(id, 'laser', { hold: 10, focus: 3 }), shot(id, 'lensFeed', { hold: 10 }));
    ev.push({ t: 'die', x: 0, y: 0, big: true, owner: OWNER, id, kind }, { t: 'die', x: 0, y: 0, big: false, owner: OWNER, id, kind }, { t: 'die', x: 0, y: 0, big: false, owner: OWNER, id, kind, crushed: true });
    if (BUILDING_DEFS[kind]) ev.push({ t: 'place', x: 0, y: 0, owner: OWNER, id, kind });
    if (BUILDING_DEFS[kind]?.superweapon) ev.push({ t: 'launch', x: 0, y: 0, tx: 0, ty: 0, owner: OWNER, kind, delay: 100 }, { t: 'strike', x: 0, y: 0, owner: OWNER, kind, r: 4 });
    if (BUILDING_DEFS[kind]?.mines) ev.push({ t: 'mine', x: 0, y: 0, owner: OWNER, id, amount: 10 });
    if (UNIT_DEFS[kind]?.repair) ev.push({ t: 'mend', x: 0, y: 0, owner: OWNER, id, to: 101, area: true });
  });
  ev.push({ t: 'shatter', x: 0, y: 0, owner: OWNER, amount: 40 }, { t: 'boom', x: 0, y: 0, r: 1.2 });
  return ev;
}

const length = (r: Recipe): number => Math.max(...r.layers.map((l) => l.at + l.dur));
const gains = (r: Recipe): number => r.layers.reduce((s, l) => s + l.gain, 0);

describe('the crystal palette (SHB-32)', () => {
  it('SHB-32: every world sound a Shardborn kind makes resolves to a crystal recipe, never an Aegis or Vrax one', () => {
    const names = new Set<WorldName>();
    for (const e of shardbornEvents()) {
      const s = worldSoundFor(e, 0, who);
      expect(s.faction, `${e.t} ${JSON.stringify(e)}`).toBe('crystal');
      const r = recipeFor(s.name, 'crystal');
      expect(r, `${e.t} ${s.name}`).toBeDefined();
      expect(r).not.toEqual(recipeFor(s.name, 'human'));
      expect(r).not.toEqual(recipeFor(s.name, 'alien'));
      names.add(s.name);
    }
    // Each listed sound has its own: shard volleys, prism beam and bounce, held laser and Focus, rail beams, the Heartstone's
    // beam (LSR-3), deaths, the shard patch, growing, mining, the Choir's heal and the Starfall Engine's charge and strike.
    for (const n of ['zap', 'rocket', 'laser', 'bounce', 'lance', 'focus', 'pulse', 'rail', 'heartBeam', 'boom', 'pop', 'bigboom', 'crunch', 'shatter', 'grow', 'mine', 'weld', 'sw_launch', 'sw_strike'] as const) expect(names, n).toContain(n);
    // The Shardborn's own sounds stay silent in the Aegis and Vrax palettes; their shared sounds are unchanged.
    for (const n of CRYSTAL_ONLY) for (const f of ['human', 'alien'] as const) expect(recipeFor(n, f), `${f} ${n}`).toBeUndefined();
    expect(worldSoundFor({ t: 'place', x: 0, y: 0, owner: 0, id: 1, kind: 'hum_reactor' }, 0, who).faction).toBe('human');
  });

  it('SHB-32: the shot names follow the weapon: the Splinter\'s rockets are a shard volley, Lens lasers held, joined lasers Focus, the Heartstone\'s beam its own (LSR-3)', () => {
    const id = (k: string): number => 100 + KINDS.indexOf(k);
    expect(worldSoundFor(shot(id('shb_shardling'), 'pierce'), 0, who).name).toBe('zap');
    expect(worldSoundFor(shot(id('shb_lancer'), 'rocket'), 0, who).name).toBe('rocket');
    expect(worldSoundFor(shot(id('shb_flicker'), 'prism'), 0, who).name).toBe('laser');
    expect(worldSoundFor(shot(id('shb_flicker'), 'prism', { bounce: true }), 0, who).name).toBe('bounce');
    expect(worldSoundFor(shot(id('shb_lens'), 'laser', { hold: 10 }), 0, who).name).toBe('lance');
    expect(worldSoundFor(shot(id('shb_lens'), 'laser', { hold: 10, focus: 2 }), 0, who).name).toBe('focus');
    const feed = worldSoundFor(shot(id('shb_lens'), 'lensFeed'), 0, who);
    expect(feed.name).toBe('focus');
    expect(feed.gain).toBeLessThan(worldSoundFor(shot(id('shb_lens'), 'laser', { focus: 2 }), 0, who).gain);
    expect(worldSoundFor(shot(id('shb_geode'), 'rail'), 0, who).name).toBe('rail');
    expect(worldSoundFor(shot(id('shb_heartstone'), 'heartBeam'), 0, who).name).toBe('heartBeam');
    // The Splinter's rocket is glass, not the Aegis rocket's noise whoosh.
    expect(recipeFor('rocket', 'crystal')!.layers.some((l) => l.src === 'noise')).toBe(false);
  });

  it('SHB-32: the crystal palette is glassy: ringing whole-number partials with soft attacks; no inharmonic metal, no wet formants or gurgles, no hard clicks', () => {
    const c = paletteOf('crystal');
    const a = paletteOf('human');
    const v = paletteOf('alien');
    expect(c.inharmonic).toBe(0);
    expect(c.ringing).toBe(0);
    expect(c.formantNoise).toBe(0);
    expect(c.lowClicks).toBe(0);
    expect(c.wet).toBe(0);
    expect(c.hardClicks).toBe(0);
    expect(c.glass).toBeGreaterThanOrEqual(CRYSTAL_SOUNDS.length);
    // The other palettes keep what marks them, and have little or none of the glass.
    expect(a.inharmonic).toBeGreaterThan(0);
    expect(a.hardClicks).toBeGreaterThan(0);
    expect(v.wet).toBeGreaterThan(0);
    expect(v.formantNoise).toBeGreaterThan(0);
    expect(c.glass).toBeGreaterThan(5 * (a.glass + v.glass));
    expect(GLASS.every((r) => Number.isInteger(r))).toBe(true);
    for (const name of CRYSTAL_SOUNDS) {
      const r = recipeFor(name, 'crystal')!;
      // AUD-5 holds: an attack and a body or tail.
      expect(r.layers.length, name).toBeGreaterThanOrEqual(2);
      expect(r.layers.some((l) => l.role === 'attack'), name).toBe(true);
      expect(r.layers.some((l) => l.role !== 'attack'), name).toBe(true);
      // A soft attack: every attack layer is a tone that swells in, not a click.
      for (const l of r.layers.filter((x) => x.role === 'attack')) {
        expect(l.src, name).toBe('osc');
        expect(l.attack ?? 0, name).toBeGreaterThanOrEqual(0.005);
      }
      // It rings: a tonal layer that sounds on at least a tenth of a second.
      expect(r.layers.some((l) => l.src === 'osc' && l.role !== 'attack' && l.dur >= 0.1), `${name} rings`).toBe(true);
      // Noise only as fine fragments or falling debris, one filter, never formant bands.
      for (const l of r.layers.filter((x) => x.src === 'noise')) {
        expect(l.filters?.length, name).toBe(1);
        expect(l.filters?.[0]?.type, name).not.toBe('bandpass');
      }
    }
  });

  it('SHB-32: a Shardborn building finishing rings in glass; everyone else keeps the shared cue', () => {
    const b = recipeFor('built', 'crystal')!;
    expect(b).not.toEqual(recipeFor('built', 'human'));
    expect(recipeFor('built', 'alien')).toEqual(recipeFor('built', 'human'));
    expect(length(b)).toBeLessThan(0.5);
    expect(Math.max(...b.layers.map((l) => l.gain))).toBeLessThanOrEqual(0.1);
    expect(b.layers.every((l) => l.src === 'osc' && l.wave === 'sine')).toBe(true);
    // Hover, click and the rest do not change with the faction.
    for (const n of ['hover', 'click', 'ready', 'alert', 'deny'] as const) expect(recipeFor(n, 'crystal')).toEqual(recipeFor(n, 'human'));
  });

  it('SHB-32: the loudness rules hold: no crystal sound is hotter than the loudest Aegis or Vrax sound of its name, and mining stays faint', () => {
    for (const name of WORLD_SOUNDS) {
      const c = gains(recipeFor(name, 'crystal')!);
      const other = Math.max(gains(recipeFor(name, 'human')!), gains(recipeFor(name, 'alien')!));
      expect(c, name).toBeLessThanOrEqual(other * 1.15);
    }
    const biggest = Math.max(...WORLD_SOUNDS.map((n) => gains(recipeFor(n, 'human')!)));
    for (const name of CRYSTAL_ONLY) expect(gains(recipeFor(name, 'crystal')!), name).toBeLessThan(biggest);
    expect(gains(recipeFor('mine', 'crystal')!)).toBeLessThan(0.05);
    // The dense-battle render (AUD-12) and the idle soundscape (AUD-8, AUD-10) play the crystal palette too (checked through
    // the real graph by the e2e).
    const offline = readFileSync('src/audio/offline.ts', 'utf8');
    expect(offline).toContain("['human', 'alien', 'crystal']");
    expect(offline).toContain('CRYSTAL_SOUNDS');
    expect(offline).toContain('MOVE_CLASSES.map');
  });
});

describe('Shardborn movement (SHB-32)', () => {
  it('SHB-32 SHB-50: Tumblers and Flickers hum and the Choir hovers airily; the Monolith, Lens Array and Heartstone step on glass; the Geode rolls; squads patter', () => {
    for (const k of ['shb_tumbler', 'shb_flicker']) expect(moveClass(k), k).toBe('glassHum');
    expect(moveClass('shb_choir')).toBe('glassHover');
    for (const k of ['shb_monolith', 'shb_lens', 'shb_heartstone']) expect(moveClass(k), k).toBe('glassStep');
    expect(moveClass('shb_geode')).toBe('glassRoll');
    for (const k of ['shb_shardling', 'shb_lancer']) expect(moveClass(k), k).toBe('glassPatter');
    for (const k of SHB_UNITS) expect(moveClass(k), k).toMatch(/^glass/);
  });

  it('SHB-32: the crystal loops are low and soft (AUD-8): under the walkers and over the infantry steps, below 800 Hz and smooth', () => {
    const rate = 22050;
    const loud = (c: (typeof MOVE_CLASSES)[number]): number => {
      const d = moveLoopSamples(c, rate);
      let s = 0;
      for (const v of d) s += v * v;
      return Math.sqrt(s / d.length) * MOVE_LOOPS[c].level;
    };
    for (const c of ['glassHum', 'glassStep', 'glassRoll', 'glassPatter', 'glassHover'] as const) {
      expect(MOVE_LOOPS[c].filter.f, c).toBeLessThanOrEqual(800);
      expect(loud(c), c).toBeLessThan(loud('walker'));
      expect(loud(c), c).toBeGreaterThanOrEqual(loud('infantry'));
    }
    // Hums and footfalls are the bigger ones; the patter is the soft one.
    expect(loud('glassPatter')).toBeLessThan(loud('glassStep'));
  });
});

describe('Shardborn acknowledgements (SHB-32)', () => {
  it('SHB-32: Shardborn units answer in a crystal voice, pitched by kind: a glass tone with soft attacks, no clicks or chitters', () => {
    for (const k of SHB_UNITS) {
      for (const mode of ['select', 'command'] as const) {
        const r = ackRecipe(k, mode)!;
        expect(r, k).toBeDefined();
        expect(r.layers.every((l) => l.src === 'osc'), `${k} has no noise`).toBe(true);
        expect(r.layers.every((l) => !l.wobble && !l.trill), `${k} is not wet`).toBe(true);
        expect(r.layers.every((l) => (l.ratios ?? [1]).every((x) => Number.isInteger(x))), `${k} is not metal`).toBe(true);
        expect(r.layers.every((l) => (l.attack ?? 0) >= 0.005), `${k} attacks softly`).toBe(true);
        expect(r.layers.some((l) => (l.ratios?.length ?? 1) >= 3), `${k} rings`).toBe(true);
      }
    }
    // Pitched by kind: the Heartstone speaks below the Flicker.
    const base = (k: string): number => ackRecipe(k, 'select')!.layers.find((l) => l.role === 'body')!.freq!;
    expect(base('shb_heartstone')).toBeLessThan(base('shb_flicker'));
  });
});

describe('the sim tells the sound what grows and mines (SHB-32)', () => {
  const W = 40;
  const open = (shards: (x: number, y: number) => number = () => 0): MapDef => ({
    width: W,
    height: W,
    heights: new Array<number>(W * W).fill(0),
    blocked: new Array<number>(W * W).fill(0),
    shards: Array.from({ length: W * W }, (_, i) => shards(i % W, Math.floor(i / W))),
  });
  const events = (g: Game, n: number): SimEvent[] => {
    const ev: SimEvent[] = [];
    for (let i = 0; i < n; i++) {
      tick(g);
      ev.push(...g.state.events);
    }
    return ev;
  };

  it('SHB-32: placing a building is an event at its centre, and a Root Spire drawing shards up is one each time it takes', () => {
    const g = createGame({
      seed: 1,
      map: open((x, y) => (x === 6 && y === 8 ? 1000 : 0)),
      players: [{ faction: 'crystal', credits: 5000 }, { faction: 'human', credits: 0 }],
      buildings: [
        { owner: 0, kind: 'shb_core', tx: 20, ty: 20 },
        { owner: 0, kind: 'shb_root', tx: 8, ty: 9 },
        { owner: 1, kind: 'hum_hq', tx: 34, ty: 34 },
      ],
    });
    const core = snapshot(g).buildings.find((b) => b.kind === 'shb_core')!.id;
    const mines = events(g, 21).filter((e) => e.t === 'mine');
    expect(mines.length).toBe(3);
    const root = g.state.buildings.find((b) => b.kind === 'shb_root')!;
    expect(mines[0]).toMatchObject({ owner: 0, id: root.id, amount: buildingDef('shb_root').mines!.take, x: (8 + 1.5) * FP, y: (9 + 1) * FP });
    submit(g, { type: 'produce', player: 0, source: core, kind: 'shb_well' });
    events(g, buildingDef('shb_well').buildTime + 1);
    submit(g, { type: 'place', player: 0, source: core, tx: 14, ty: 20 });
    const placed = events(g, 1).filter((e) => e.t === 'place');
    expect(placed).toHaveLength(1);
    expect(placed[0]).toMatchObject({ owner: 0, kind: 'shb_well', x: 15 * FP, y: 21 * FP });
    expect(worldSoundFor(placed[0]!, 0, { kindOf: () => undefined, factionOf: () => 'crystal', boomFaction: () => 'crystal' })).toMatchObject({ name: 'grow', faction: 'crystal' });
    expect(unitDef('shb_monolith').repair?.area).toBe(true);
  });
});

describe('the crystal sound sits with the main score (SHB-42)', () => {
  /** The highest partial a layer sounds, Hz: a sine's top ratio over its highest pitch, or a noise layer's low-pass cutoff. */
  const top = (l: Layer): number => {
    if (l.src === 'noise') return Math.max(...(l.filters ?? []).map((f) => (f.type === 'lowpass' ? Math.max(f.f, f.to ?? 0) : Infinity)), l.filters?.length ? 0 : Infinity);
    // Only a sine's partials are its ratios; any other wave carries harmonics without end.
    if (l.wave !== 'sine') return Infinity;
    return Math.max(l.freq ?? 440, l.to ?? 0) * Math.max(...(l.ratios ?? [1]));
  };
  /** How fast a layer swells in, s, as the engine plays it (its attack, at most a third of its length). */
  const attack = (l: Layer): number => Math.min(l.attack ?? 0.004, l.dur / 3);
  const shb = ACK_KINDS.filter((k) => k.startsWith('shb_'));
  const all = (): [string, Recipe][] => [
    ...CRYSTAL_SOUNDS.map((n): [string, Recipe] => [n, recipeFor(n, 'crystal')!]),
    ...shb.flatMap((k) => (['select', 'command'] as const).map((m): [string, Recipe] => [`${k} ${m}`, ackRecipe(k, m)!])),
    ['built', recipeFor('built', 'crystal')!],
  ];

  it('SHB-42: no partial of any crystal recipe, acknowledgement or building cue is above 1.6 kHz', () => {
    expect(CRYSTAL_TOP).toBe(1600);
    expect(all().length).toBe(CRYSTAL_SOUNDS.length + shb.length * 2 + 1);
    for (const [name, r] of all()) for (const l of r.layers) expect(top(l), `${name} ${l.role} ${l.freq ?? 'noise'}`).toBeLessThanOrEqual(CRYSTAL_TOP);
  });

  it('SHB-42: no crystal partial starts faster than 0.015 s, and no ring lasts more than 1.2 s', () => {
    expect(CRYSTAL_ATTACK).toBe(0.015);
    expect(CRYSTAL_RING).toBe(1.2);
    for (const [name, r] of all()) {
      for (const l of r.layers) {
        expect(attack(l), `${name} ${l.role} ${l.freq ?? 'noise'}`).toBeGreaterThanOrEqual(CRYSTAL_ATTACK);
        // Every tone rings at most 1.2 s; only a deep fall (under 80 Hz) carries a great death's weight longer.
        if (l.src === 'osc' && (l.freq ?? 0) >= 80) expect(l.dur, `${name} ${l.freq} Hz`).toBeLessThanOrEqual(CRYSTAL_RING);
      }
    }
  });

  it('SHB-42: a Shardborn acknowledgement is one soft glass tone, with no struck interval and no octave ping over it; the building cue is one soft low tone', () => {
    /** Whether every layer of a recipe is the same glass tone: whole-number partials on one pitch, give or take a hair. */
    const oneTone = (r: Recipe): boolean => {
      const f0 = r.layers[0]!.freq!;
      return r.layers.every((l) => l.src === 'osc' && l.wave === 'sine' && Math.abs(Math.log2(l.freq! / f0)) < 0.01 && JSON.stringify(l.ratios) === JSON.stringify(GLASS));
    };
    for (const k of shb) {
      for (const m of ['select', 'command'] as const) {
        const r = ackRecipe(k, m)!;
        expect(oneTone(r), `${k} ${m}`).toBe(true);
        // Soft: no attack layer struck over it.
        expect(r.layers.every((l) => l.role !== 'attack'), `${k} ${m}`).toBe(true);
      }
    }
    const b = recipeFor('built', 'crystal')!;
    expect(oneTone(b)).toBe(true);
    expect(b.layers[0]!.freq).toBeLessThanOrEqual(330);
    expect(b.layers.every((l) => l.role !== 'attack')).toBe(true);
  });

  it('SHB-42: the sounds stay distinct and audible: different recipes per name, deaths heavier than shots, and levels kept', () => {
    const seen = new Set<string>();
    for (const n of CRYSTAL_SOUNDS) {
      const key = JSON.stringify(recipeFor(n, 'crystal'));
      expect(seen.has(key), n).toBe(false);
      seen.add(key);
    }
    // Deaths and blasts carry a low weight and last longer than the shots.
    for (const death of ['pop', 'boom', 'bigboom', 'colossus', 'sw_strike'] as const) {
      expect(length(recipeFor(death, 'crystal')!), death).toBeGreaterThan(length(recipeFor('zap', 'crystal')!));
      expect(gains(recipeFor(death, 'crystal')!), death).toBeGreaterThan(gains(recipeFor('zap', 'crystal')!));
    }
    // Focus is fuller than one lens.
    expect(gains(recipeFor('focus', 'crystal')!)).toBeGreaterThan(gains(recipeFor('lance', 'crystal')!));
    // Not silenced: every crystal sound is at least half as loud, summed, as the quieter of the Aegis and Vrax ones of its name
    // (bar the Choir's heal, kept a soft shimmer by design).
    for (const n of WORLD_SOUNDS.filter((x) => x !== 'weld')) expect(gains(recipeFor(n, 'crystal')!), n).toBeGreaterThan(0.5 * Math.min(gains(recipeFor(n, 'human')!), gains(recipeFor(n, 'alien')!)));
  });
});

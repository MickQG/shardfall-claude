import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILDING_DEFS, DAMAGE_PCT, FACTIONS, UNIT_DEFS, type ArmorType, type DamageType, type Faction, type UnitDef, type WeaponDef } from '../src/data/defs';
import { unitTier } from '../src/ui/unitInfo';

/** Generates docs/UNITS.md, the unit stat sheet (STAT-1), from the unit and building definitions. */

const TICKS = 20; // the sim runs 20 ticks a second (TICKS_PER_SECOND in src/sim)
const FP = 256; // fixed-point units in one tile

const FACTION_NAME: Record<Faction, string> = { human: 'Aegis Union (human)', alien: 'Vrax Hive (alien)', crystal: 'Shardborn (crystal)' };

const n1 = (x: number): string => String(Math.round(x * 10) / 10);
const secs = (ticks: number): string => n1(ticks / TICKS);
const tilesPerSec = (speed: number): string => n1((speed * TICKS) / FP);

const weapons = (d: UnitDef): WeaponDef[] => [d.weapon, d.weapon2].filter((w): w is WeaponDef => !!w);
const shots = (w: WeaponDef): number => w.salvo?.count ?? 1;
/**
 * Damage per second of one weapon against an armour class. A squad's weapon damage is already the whole squad's at full
 * strength (`unitDamage` in src/sim/units.ts scales it down as figures fall), so it is not multiplied by the figures.
 */
const wDps = (w: WeaponDef, armor: ArmorType): number => {
  if (armor === 'air' ? !w.antiAir : !w.antiGround) return 0;
  return (((w.damage * shots(w) * TICKS) / w.cooldown) * DAMAGE_PCT[w.type][armor]) / 100;
};
const dps = (d: UnitDef, armor: ArmorType): number => weapons(d).reduce((s, w) => s + wDps(w, armor), 0);

const join = (xs: string[]): string => (xs.length ? xs.join(' / ') : '-');
const damageCell = (d: UnitDef): string => join(weapons(d).map((w) => (w.salvo ? `${w.damage} x${w.salvo.count}` : String(w.damage))));
const rangeCell = (d: UnitDef): string => join(weapons(d).map((w) => n1(w.range)));
const typeCell = (d: UnitDef): string => join(weapons(d).map((w) => w.type));
const cooldownCell = (d: UnitDef): string => join(weapons(d).map((w) => secs(w.cooldown)));
const antiAir = (d: UnitDef): string => {
  const ws = weapons(d).filter((w) => w.antiAir);
  if (!ws.length) return 'no';
  return ws.some((w) => w.highReach) ? 'yes (high flyers)' : 'yes';
};

function traits(d: UnitDef): string {
  const t: string[] = [];
  if (d.hero) t.push('hero');
  if (d.walker) t.push('walker');
  if (d.crusher) t.push('crusher');
  if (d.uncrushable) t.push('uncrushable');
  if (d.air) t.push('air');
  if (d.hitOnlyBy) t.push('high flyer');
  if (d.regen) t.push(`regen ${d.regen}/s`);
  for (const w of weapons(d)) {
    if (w.splash) t.push(`splash ${w.splash}`);
    if (w.indirect) t.push(w.minRange ? `indirect, min range ${w.minRange}` : 'indirect');
    if (w.channel) t.push('channel');
  }
  if (d.firesMoving) t.push('fires moving');
  if (d.aura) t.push(`aura +${d.aura.pct}% dmg ${d.aura.range} tiles`);
  if (d.boost) t.push(`boost +${d.boost.pct}% dmg ${d.boost.range} tiles`);
  if (d.resonant) t.push('resonant');
  if (d.choir) t.push(`choir ${d.choir} tiles`);
  if (d.shatter) t.push(`shatter ${d.shatter}%`);
  if (d.repair) t.push(`repair ${d.repair.rate}/s${d.repair.area ? ' area' : ''} ${d.repair.range} tiles`);
  if (d.carries?.length) t.push(`carries ${d.carries.map((k) => UNIT_DEFS[k]?.name ?? k).join(', ')}`);
  if (d.capacity) t.push(`carries ${d.capacity} shards`);
  return t.length ? t.join('; ') : '-';
}

const table = (head: string[], rows: string[][]): string => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

const unitsOf = (f: Faction): [string, UnitDef][] => Object.entries(UNIT_DEFS).filter(([, d]) => d.faction === f);

function factionTable(f: Faction): string {
  const head = ['Unit', 'Tier', 'Role', 'Cost', 'Build (s)', 'HP', 'Armour', 'Squad', 'Speed (tiles/s)', 'Range', 'Damage', 'Type', 'Cooldown (s)', 'DPS light', 'DPS heavy', 'DPS structure', 'Anti-air', 'Traits'];
  const rows = unitsOf(f).map(([, d]) => [
    d.name, String(unitTier(d)), d.hero ? 'hero' : d.role, String(d.cost), secs(d.buildTime), String(d.hp), d.armor, String(d.squad ?? 1), tilesPerSec(d.speed),
    rangeCell(d), damageCell(d), typeCell(d), cooldownCell(d), n1(dps(d, 'light')), n1(dps(d, 'heavy')), n1(dps(d, 'structure')), antiAir(d), traits(d),
  ]);
  return `### ${FACTION_NAME[f]}\n\n${table(head, rows)}`;
}

const ROLE_GROUPS: [string, (d: UnitDef) => boolean][] = [
  ['Infantry and raiders', (d) => !d.hero && (d.role === 'infantry' || d.role === 'raider')],
  ['Anti-armour', (d) => !d.hero && d.role === 'antiarmor'],
  ['Heavy infantry', (d) => d.role === 'heavyinf'],
  ['Tanks', (d) => !d.hero && d.role === 'tank'],
  ['Artillery', (d) => d.role === 'artillery'],
  ['Walkers', (d) => d.role === 'walker'],
  ['Heroes', (d) => !!d.hero],
  ['Scouts', (d) => d.role === 'scout'],
  ['Air and support', (d) => d.role === 'air' || d.role === 'support'],
  ['Harvesters', (d) => d.role === 'harvester'],
];

function compareSection(): string {
  const head = ['Faction', 'Unit', 'Cost', 'HP', 'Speed (tiles/s)', 'Range', 'DPS light', 'DPS heavy', 'HP per 100 cost', 'DPS light per 100 cost', 'DPS heavy per 100 cost'];
  const out = ['## Compare by role', '', 'Squad units count the whole squad. Per-100-cost figures divide by the unit cost.'];
  for (const [title, test] of ROLE_GROUPS) {
    const rows: string[][] = [];
    for (const f of FACTIONS) {
      for (const [, d] of unitsOf(f).filter(([, u]) => test(u))) {
        const per = (x: number): string => n1((x * 100) / d.cost);
        rows.push([FACTION_NAME[f].split(' (')[0] as string, d.name, String(d.cost), String(d.hp), tilesPerSec(d.speed), rangeCell(d), n1(dps(d, 'light')), n1(dps(d, 'heavy')), per(d.hp), per(dps(d, 'light')), per(dps(d, 'heavy'))]);
      }
    }
    if (rows.length) out.push('', `### ${title}`, '', table(head, rows));
  }
  return out.join('\n');
}

function buildingSection(): string {
  const head = ['Building', 'Tier', 'Cost', 'Build (s)', 'Power', 'HP', 'Weapon'];
  const out = ['## Buildings'];
  for (const f of FACTIONS) {
    const rows = Object.values(BUILDING_DEFS)
      .filter((b) => b.faction === f)
      .map((b) => {
        const w = b.weapon;
        const sw = b.superweapon;
        const wt = w
          ? `${w.damage} ${w.type}, range ${n1(w.range)}, every ${secs(w.cooldown)} s${w.antiAir ? ', anti-air' : ''}`
          : sw
            ? `superweapon: ${sw.damage} damage, radius ${sw.radius}, charge ${secs(sw.charge)} s`
            : '-';
        return [b.name, String(b.tier), String(b.cost), secs(b.buildTime), b.power > 0 ? `+${b.power}` : String(b.power), String(b.hp), wt];
      });
    out.push('', `### ${FACTION_NAME[f]}`, '', table(head, rows));
  }
  return out.join('\n');
}

const ARMOURS: ArmorType[] = ['light', 'heavy', 'structure', 'air'];

/** The markdown of docs/UNITS.md (STAT-1). Pure: the same data always gives the same text. */
export function statSheet(): string {
  const dmgRows = (Object.keys(DAMAGE_PCT) as DamageType[]).map((t) => [t, ...ARMOURS.map((a) => `${DAMAGE_PCT[t][a]}%`)]);
  const parts = [
    '# Shardfall unit stat sheet',
    'Generated by `npm run statsheet` from src/data - do not edit by hand.',
    [
      '## Legend',
      '',
      `- Units use fixed-point numbers: speed is per tick, ${FP} = 1 tile, and the sim runs ${TICKS} ticks a second, so tiles/s = speed x ${TICKS} / ${FP}. Build time and cooldown are in ticks, shown here in seconds (ticks / ${TICKS}).`,
      '- Armour classes: light (infantry, scouts), heavy (vehicles, walkers, heavy infantry), structure (buildings), air.',
      '- Damage types are in the table below; each deals a percentage of its damage to each armour class.',
      '- Squad: figures in an infantry squad. Damage is for the whole squad and falls as figures fall, so DPS here is for a full squad; HP is the squad total.',
      '- Damage: per shot, with `xN` for a salvo of N shots. Units with a second weapon show both, separated by `/` (Range, Damage, Type, Cooldown).',
      '- DPS: damage x salvo shots / cooldown (s) x the damage-type percentage; both weapons are summed, and a weapon that cannot hit that target (ground or air) adds nothing. Channelled weapons count damage per cooldown the same way.',
      '- Anti-air: whether any weapon hits air; "high flyers" means it also reaches the Shardborn high flyers.',
    ].join('\n'),
    `## Damage type vs armour\n\n${table(['Damage type', ...ARMOURS], dmgRows)}`,
    `## Units by faction\n\n${FACTIONS.map(factionTable).join('\n\n')}`,
    compareSection(),
    buildingSection(),
  ];
  return parts.join('\n\n') + '\n';
}

if (process.argv[1]?.endsWith('statsheet.ts')) {
  const file = new URL('../docs/UNITS.md', import.meta.url);
  mkdirSync(dirname(fileURLToPath(file)), { recursive: true });
  writeFileSync(file, statSheet());
  console.log('Wrote docs/UNITS.md');
}

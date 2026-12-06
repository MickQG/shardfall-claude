import { BUILDING_DEFS, UNIT_DEFS, type Faction } from '../data/defs';
import type { RigStyle } from './rig';

/**
 * Each faction's material style (SHB-4, SHB-19): Aegis paints metal, the Vrax grow chitin, the Shardborn are crystal.
 * A full table over `Faction`, so a new faction cannot fall through to another's look by accident.
 */
export const FACTION_STYLE: Readonly<Record<Faction, RigStyle>> = { human: 'metal', alien: 'organic', crystal: 'crystal' };

/** The faction of a unit or building kind (a dock counts as its refinery's: `shb_root_dock`), or undefined for none. */
export function kindFaction(kind: string): Faction | undefined {
  const base = kind.endsWith('_dock') ? kind.slice(0, -5) : kind;
  return UNIT_DEFS[base]?.faction ?? BUILDING_DEFS[base]?.faction;
}

/** The material style a kind is drawn and dies in (SHB-19); kinds of no faction (props, shard crystals) are undefined. */
export function kindStyle(kind: string): RigStyle | undefined {
  const f = kindFaction(kind);
  return f ? FACTION_STYLE[f] : undefined;
}

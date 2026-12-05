import { FACTIONS, type Faction } from '../data/defs';

/**
 * Which factions a match uses, from the URL and the menu (SHB-17). Pure: `?faction=` is the player's, `?enemy=` the
 * opponent's.
 */

/** A faction name from a URL parameter, or `fallback` when it is missing or unknown. */
export const factionOf = (raw: string | null, fallback: Faction): Faction => FACTIONS.find((f) => f === raw) ?? fallback;

/** The opponent a faction faces unless one is picked: Aegis and Vrax face each other as before; the Shardborn face Aegis. */
export const defaultEnemy = (f: Faction): Faction => (f === 'human' ? 'alien' : f === 'alien' ? 'human' : 'human');

/** The two factions of a match from its URL: the player's, and the opponent's (never absent; defaults per `defaultEnemy`). */
export function factionsOfParams(params: URLSearchParams): [Faction, Faction] {
  const mine = factionOf(params.get('faction'), 'human');
  return [mine, factionOf(params.get('enemy'), defaultEnemy(mine))];
}

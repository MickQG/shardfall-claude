import { MAP_SEED_MAX, MAPS, mapSeedOf, mapStarts, resolveMapSeed, skirmishMap, type MapId } from '../data/maps';
import { AudioEngine } from '../audio/engine';
import { wireUiSounds } from './uiSounds';
import { thumbCanvas } from './mapThumb';
import { loadSettings, personalityChoiceOf, safeStorage, saveSettings, type PersonalityChoice, type Settings } from './settings';
import { setActiveMatch, type Match } from '../net/lobby';
import { mountOnlinePanel, ONLINE_CSS } from './onlinePanel';
import { createUnitSheet, FACTION_INFO } from './unitSheet';
import { basicsHtml, controlsHtml } from './controlsHelp';
import { ensureTheme, wordmarkSvg } from './theme';
import { defaultEnemy } from './factionPick';
import type { Faction } from '../data/defs';
import { chooseRenderer, probeGpu } from '../render/chooseRenderer';
import { holdStill } from '../render/menuPlan';
import type { MenuScene } from '../render3d/menuScene3d';

/**
 * Main menu (MENU-1..3, MENU-8..16): a full-screen layout with a left rail (wordmark, Single player, Multiplayer, Units,
 * How to play, Settings) and a translucent panel for the chosen mode, over a slowly drifting backdrop. The `.scene`
 * element behind the rail and panel is the mount point for the live 3D faction scene (MENU-10). The menu wears the
 * picked faction's skin (MENU-12). Every panel fits the window without scrolling (MENU-16).
 */
const CSS = `
#menu { position: fixed; inset: 0; display: grid; grid-template-columns: minmax(240px, 300px) 1fr; color: var(--ink); font: 15px/1.45 var(--font-body); background: var(--void); overflow: hidden; overflow: clip; }
#menu .bg { position: absolute; inset: -20%; pointer-events: none; background:
  radial-gradient(40% 35% at 20% 30%, #0f3a3355, transparent 70%), radial-gradient(35% 30% at 80% 70%, #1d2f6655, transparent 70%),
  radial-gradient(30% 25% at 65% 20%, #3a1f4a44, transparent 70%); animation: menu-drift 26s ease-in-out infinite alternate; }
#menu[data-faction="crystal"] .bg { background: radial-gradient(40% 35% at 20% 30%, #0f3a4a55, transparent 70%), radial-gradient(35% 30% at 80% 70%, #2a1f6655, transparent 70%), radial-gradient(30% 25% at 65% 20%, #3a1f6a44, transparent 70%); }
#menu[data-faction="alien"] .bg { background: radial-gradient(40% 35% at 20% 30%, #3a4a1255, transparent 70%), radial-gradient(35% 30% at 80% 70%, #4a2f1255, transparent 70%), radial-gradient(30% 25% at 65% 20%, #2a3a1244, transparent 70%); }
#menu .grid { position: absolute; inset: 0; pointer-events: none; opacity: .18; background-image: linear-gradient(var(--edge) 1px, transparent 1px), linear-gradient(90deg, var(--edge) 1px, transparent 1px); background-size: 48px 48px; mask-image: radial-gradient(ellipse at 60% 60%, #000 20%, transparent 75%); }
#menu .scene { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
#menu.scene3d .bg, #menu.scene3d .grid { display: none; }
@keyframes menu-drift { from { transform: translate(-3%, -2%) rotate(0deg); } to { transform: translate(3%, 2%) rotate(4deg); } }
@keyframes panel-in { from { opacity: 0; transform: translateX(14px); } to { opacity: 1; transform: none; } }
#menu .rail { position: relative; display: flex; flex-direction: column; gap: clamp(3px, .7vh, 6px); padding: clamp(14px, 4vh, 36px) 22px clamp(12px, 2.6vh, 24px); background: linear-gradient(90deg, rgba(5,9,13,.92), rgba(5,9,13,.7)); border-right: 1px solid var(--edge); overflow: auto; }
#menu h1 { margin: 0; line-height: 0; }
#menu h1 .wordmark { display: block; width: 100%; max-width: 252px; height: auto; }
#menu .tag { font-family: var(--font-head); font-stretch: 87.5%; color: var(--ink-dim); letter-spacing: .16em; text-transform: uppercase; font-size: 12px; margin: 6px 0 clamp(10px, 2.6vh, 24px); }
#menu .nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; padding: 11px 14px; border: 1px solid transparent; border-radius: var(--r-s); clip-path: var(--clip-s); background: transparent; color: var(--ink-dim); font-family: var(--font-head); font-stretch: 87.5%; text-transform: uppercase; font-weight: 700; font-size: 17px; text-align: left; cursor: pointer; letter-spacing: .1em; }
#menu .nav:hover, #menu .nav:focus-visible { background: var(--field); color: var(--ink); outline: none; }
#menu .nav:focus-visible { border-color: var(--edge-hi); }
#menu .nav.sel { background: var(--sel-bg); border-color: var(--edge); color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
#menu .badge { font-size: 10px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; padding: 4px 7px; border-radius: 999px; background: var(--badge-bg); color: var(--warn); border: 1px solid var(--edge); }
#menu .main { position: relative; overflow: auto; padding: clamp(12px, 3vh, 36px) clamp(16px, 2.6vw, 56px); }
#menu .panel { max-width: 860px; box-sizing: border-box; padding: clamp(12px, 2.6vh, 24px) clamp(14px, 1.8vw, 26px) clamp(14px, 3vh, 28px); background: var(--glass); border: 1px solid var(--edge); border-radius: var(--r); clip-path: var(--clip); box-shadow: var(--frame-shadow); }
#menu section { display: none; flex-direction: column; gap: clamp(8px, 1.8vh, 18px); }
#menu section.on { display: flex; animation: panel-in .2s ease-out both; }
#menu h2 { margin: 0 0 -3px; font-size: 14px; letter-spacing: .18em; color: var(--ink-dim); font-weight: 700; }
#menu h3.grp { margin: 4px 0 -4px; font-size: 14px; letter-spacing: .16em; color: var(--accent-2); }
#menu .faction { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(10px, 1.2vw, 16px); }
#menu .card { position: relative; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-start; text-align: left; color: inherit; font: inherit; cursor: pointer; padding: clamp(20px, 3vh, 26px) 16px clamp(10px, 1.8vh, 16px); border-radius: var(--r); clip-path: var(--clip); border: 1px solid var(--edge); background: var(--panel-big); box-shadow: var(--frame-shadow); transition: border-color .14s; }
#menu .card::after { content: ''; position: absolute; right: -40px; top: -40px; width: 160px; height: 160px; border-radius: 50%; background: radial-gradient(circle, var(--c) 0%, transparent 70%); opacity: .12; }
#menu .card:hover { border-color: var(--edge-hi); }
/* The Aegis card is angular and lightly technical (MENU-12): the two original chamfers, thin brackets in the other two corners and a small tech label. Flat, no glow. */
#menu .card[data-faction="human"] { --clip: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px); }
#menu .card[data-faction="human"]::after { display: none; }
/* The Shardborn card wears its skin's asymmetric facet cut (theme.ts). */
#menu .card .trim { position: absolute; inset: 7px; pointer-events: none; opacity: .6; --b: var(--c);
  background:
    linear-gradient(var(--b), var(--b)) 100% 0 / 12px 1px no-repeat, linear-gradient(var(--b), var(--b)) 100% 0 / 1px 12px no-repeat,
    linear-gradient(var(--b), var(--b)) 0 100% / 12px 1px no-repeat, linear-gradient(var(--b), var(--b)) 0 100% / 1px 12px no-repeat; }
#menu .card.sel .trim { opacity: 1; }
#menu .card .tag { position: absolute; right: 18px; top: 11px; font-family: var(--font-head); font-stretch: 87.5%; font-size: 9.5px; letter-spacing: .16em; text-transform: uppercase; color: var(--ink-dim); opacity: .85; white-space: nowrap; pointer-events: none; }
@container (max-width: 310px) { #menu .card .tag { display: none; } }
/* The picked faction (MENU-1): a thick inset frame and glow in the faction's accent, a tinted fill, a SELECTED badge; the others dim and lift on hover. */
#menu .card .pick { position: absolute; top: 0; left: 16px; display: inline-flex; align-items: center; gap: 6px; height: 16px; margin: 0; padding: 0 9px 0 7px; font: 800 10.5px/1 var(--font-head); font-stretch: 87.5%; letter-spacing: .16em; text-transform: uppercase; color: #04121a; background: var(--c); clip-path: polygon(0 0, 100% 0, calc(100% - 6px) 100%, 0 100%); visibility: hidden; pointer-events: none; }
#menu .card.sel .pick { visibility: visible; }
#menu .card.sel .pick::before { content: '\\2713'; font-size: 12px; }
#menu .card.sel { border-color: var(--c); background: linear-gradient(135deg, color-mix(in srgb, var(--c) 26%, #0b1118), color-mix(in srgb, var(--c) 8%, #0b1118)); box-shadow: inset 0 0 0 3px var(--c), inset 0 0 34px color-mix(in srgb, var(--c) 45%, transparent); }
#menu .card.sel::after { opacity: .3; }
#menu .faction .card:not(.sel) { opacity: .62; filter: saturate(.7); transition: opacity .14s, filter .14s, border-color .14s, transform .14s; }
#menu .faction .card:not(.sel):hover, #menu .faction .card:not(.sel):focus-visible { opacity: 1; filter: none; border-color: var(--c); box-shadow: inset 0 0 0 1px var(--c), inset 0 0 18px color-mix(in srgb, var(--c) 22%, transparent); transform: translateY(-2px); }
#menu .faction .card:focus-visible { outline: 2px solid var(--ink); outline-offset: -4px; }
#menu .card h3 { margin: 0 0 1px; font-size: 20px; line-height: 1.2; letter-spacing: .08em; color: var(--c); }
#menu .card .sub { font-family: var(--font-head); font-stretch: 87.5%; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-dim); margin-bottom: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* At most two lines of description (MENU-16); the whole text is in the paragraph's title. The hero line below is never cut (MENU-7). */
#menu .card p { margin: 0; color: var(--ink); font-size: 13px; line-height: 1.4; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
#menu .card { container-type: inline-size; }
#menu .card .hero { margin-top: 8px; font: 600 12px/1.3 var(--font-head); font-stretch: 87.5%; letter-spacing: .01em; color: var(--ink); overflow-wrap: anywhere; }
@media (max-width: 480px) { #menu .card { padding: 22px 12px 14px; } }
#menu .card .hero b { color: var(--c); }
/* The opponent's faction (MENU-16): one-line chips, name on the left and the SELECTED badge on the right. */
#menu .faction.enemy .card { flex-direction: row; align-items: center; gap: 8px; height: clamp(34px, 4.6vh, 42px); padding: 0 12px 0 14px; }
#menu .faction.enemy .card h3 { margin: 0; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#menu .faction.enemy .card .pick { position: static; order: 2; margin-left: auto; flex: none; }
#menu .faction.enemy .card::after { width: 110px; height: 110px; right: -30px; top: -38px; }
#menu .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
#menu .row .seg { align-self: auto; }
#menu .row .seg[aria-label="Personality"] button { padding-left: 11px; padding-right: 11px; }
#menu #units-btn { display: inline-flex; align-items: center; gap: 8px; padding: clamp(7px, 1.2vh, 10px) 14px; border-radius: var(--r-s); clip-path: var(--clip-s); border: 1px solid var(--edge); background: var(--sel-bg); color: var(--accent); font: inherit; font-weight: 600; font-size: 14px; cursor: pointer; }
#menu #units-btn:hover, #menu #units-btn:focus-visible { border-color: var(--accent); outline: none; }
#menu #units-btn svg { width: 18px; height: 18px; }
#menu .seg { display: inline-flex; align-self: flex-start; border: 1px solid var(--edge); border-radius: var(--r-s); clip-path: var(--clip-s); overflow: hidden; background: var(--field); }
#menu .seg button { padding: clamp(7px, 1.2vh, 10px) 16px; border: 0; background: transparent; color: var(--ink); font: inherit; font-weight: 600; font-size: 14px; cursor: pointer; }
#menu .seg button + button { border-left: 1px solid var(--edge); }
#menu .seg button:hover { background: var(--sel-bg); }
#menu .seg button.sel { background: var(--sel-bg); color: var(--accent); }
#menu .maps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: clamp(10px, 1.1vw, 14px); }
#menu .map { display: flex; flex-direction: column; justify-content: flex-start; text-align: left; color: inherit; font: inherit; cursor: pointer; padding: clamp(8px, 1.3vh, 12px) 11px; border-radius: var(--r-s); clip-path: var(--clip-s); border: 1px solid var(--edge); background: var(--field); transition: border-color .14s; }
#menu .map:hover { border-color: var(--edge-hi); }
#menu .map.sel { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
#menu .map .thumb { height: clamp(46px, 6.6vh, 64px); display: flex; align-items: center; justify-content: center; overflow: hidden; margin-bottom: 4px; }
#menu .map canvas { width: clamp(32px, 4.6vh, 44px); height: clamp(32px, 4.6vh, 44px); image-rendering: pixelated; transform: rotate(45deg); border-radius: 3px; box-shadow: 0 0 0 1px var(--edge); }
#menu .map b { display: block; font-size: 14.5px; }
/* Map blurbs show at most two lines (MENU-16); the whole text is in the title. */
#menu .map span { font-size: 12px; line-height: 1.35; color: var(--ink-dim); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
#menu .map .gen { display: flex; gap: 6px; margin-top: auto; padding-top: 6px; align-items: center; }
#menu .map .gen input { width: 0; flex: 1; min-width: 0; padding: 5px 7px; border-radius: 6px; border: 1px solid var(--edge); background: var(--void); color: var(--ink); font: inherit; font-size: 13px; font-variant-numeric: tabular-nums; }
#menu .map .gen button { padding: 5px 9px; border-radius: 6px; border: 1px solid var(--edge); background: var(--sel-bg); color: var(--accent); font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer; }
#menu .actions { display: flex; align-items: center; gap: 14px; margin-top: 2px; }
#menu #go { padding: 10px 44px; font-family: var(--font-head); font-stretch: 87.5%; font-weight: 800; font-size: 20px; letter-spacing: .2em; border-radius: var(--r-s); clip-path: var(--clip-s); border: 0; cursor: pointer; background: var(--btn-bg); color: var(--accent-ink); }
#menu #go:hover, #menu #go:focus-visible { filter: brightness(1.08); outline: none; }
#menu .note { color: var(--ink-dim); font-size: 12.5px; }
#menu .field { display: flex; align-items: center; gap: 14px; padding: clamp(8px, 1.5vh, 14px) 16px; border-radius: var(--r-s); clip-path: var(--clip-s); border: 1px solid var(--edge); background: var(--field); max-width: 640px; }
#menu .field label { flex: 1; color: var(--ink); }
#menu .field small { display: block; color: var(--ink-dim); font-size: 12px; }
#menu input[type=range] { width: clamp(110px, 38%, 200px); accent-color: var(--accent); }
#menu input[type=checkbox] { width: 20px; height: 20px; accent-color: var(--accent); }
/* How to play in two columns (MENU-16): one table per group of keys, kept whole within a column. */
#menu .controls-cols { columns: 2; column-gap: clamp(18px, 2.4vw, 32px); }
#menu .controls-cols table.controls { break-inside: avoid; margin-bottom: clamp(4px, 1vh, 10px); }
#menu table.controls { border-collapse: collapse; width: 100%; font-size: 13px; line-height: 1.3; }
#menu table.controls th { text-align: left; padding: 0 0 3px; font-family: var(--font-head); font-stretch: 87.5%; text-transform: uppercase; letter-spacing: .16em; font-size: 14px; color: var(--accent-2); border-bottom: 1px solid var(--edge); }
#menu table.controls td { padding: 2px 10px 1px 0; vertical-align: top; }
#menu table.controls td.keys { color: var(--accent); font-weight: 600; width: 30%; padding-right: 12px; }
#menu ol.basics { margin: 0; padding-left: 22px; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: repeat(3, auto); grid-auto-flow: column; gap: 4px clamp(26px, 3vw, 40px); font-size: 13px; line-height: 1.35; }
#menu ol.basics li::marker { color: var(--accent); font-weight: 700; }
#menu .fade { position: fixed; inset: 0; z-index: 5; background: #000; opacity: 0; pointer-events: none; transition: opacity .35s ease-in; }
#menu.leaving .fade { opacity: 1; pointer-events: auto; }
@media (prefers-reduced-motion: reduce) { #menu .bg { animation: none; } #menu section.on { animation: none; } #menu .fade { transition: none; } }
/* Settings in two columns where the width allows (MENU-16). */
@media (min-width: 861px) {
  #menu section[data-panel="settings"].on { display: grid; grid-template-columns: 1fr 1fr; align-items: stretch; }
  #menu section[data-panel="settings"] > h2, #menu section[data-panel="settings"] h3, #menu section[data-panel="settings"] > .note { grid-column: 1 / -1; }
  #menu section[data-panel="settings"] .field { max-width: none; }
}
/* Short windows (MENU-16): a narrower rail and tighter type and spacing, so every panel still fits without scrolling. */
@media (max-height: 760px) and (min-width: 861px) {
  #menu { grid-template-columns: minmax(220px, 264px) 1fr; }
  #menu .nav { padding: 9px 12px; font-size: 16px; }
  #menu .card h3 { font-size: 19px; }
  #menu table.controls, #menu ol.basics { font-size: 12.5px; }
  #menu ol.basics { grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(2, auto); }
}
@media (max-height: 640px) and (min-width: 861px) {
  #menu { font-size: 14px; grid-template-columns: minmax(210px, 240px) 1fr; }
  #menu .tag { margin-bottom: 10px; }
  #menu .nav { padding: 8px 12px; font-size: 15px; }
  #menu h2 { font-size: 13px; }
  #menu .card h3 { font-size: 18px; }
  #menu .card p { font-size: 12.5px; }
  #menu .map b { font-size: 14px; }
  #menu .map[data-map="generated"] > span { -webkit-line-clamp: 1; line-clamp: 1; }
  #menu h3.grp { margin: 0 0 -4px; font-size: 13px; }
}
/* Tall windows have room for the whole descriptions. */
@media (min-height: 880px) and (min-width: 861px) { #menu .card p, #menu .map span { -webkit-line-clamp: 4; line-clamp: 4; } #menu table.controls td.keys { white-space: nowrap; width: 1%; } }
@media (max-width: 1100px) { #menu .maps { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 860px) { #menu .controls-cols { columns: 1; } #menu ol.basics { grid-template-columns: 1fr; grid-template-rows: none; grid-auto-flow: row; } #menu { display: block; overflow: auto; } #menu .rail { overflow: visible; border-right: 0; border-bottom: 1px solid var(--edge); padding: 24px 16px 12px; } #menu .main { overflow: visible; padding: 20px 16px 28px; } #menu .panel { padding: 18px 14px 22px; } #menu .faction, #menu .maps { grid-template-columns: 1fr; } }
`;

type Pick = { faction: Faction; enemy: Faction | null; difficulty: 'easy' | 'medium' | 'hard'; personality: PersonalityChoice };
type Mode = 'single' | 'multi' | 'howto' | 'settings';

/** How long START fades the menu to black before the game loads (MENU-13). */
const LEAVE_MS = 380;

/** The Aegis card's hero line (MENU-7). */
export const HUMAN_HERO_LINE = 'Paladin, a giant assault walker with cannons and missiles.';

export const MENU_FACTIONS = [
  { id: 'human', sub: 'Humans · armour and firepower', text: 'Structured combined arms: rifle squads, rocketeers, tanks and artillery behind pulse turrets.', hero: HUMAN_HERO_LINE },
  { id: 'alien', sub: 'Aliens · speed and regeneration', text: 'Fast, organic swarms: skitterers, spitters and brutes that heal between fights.', hero: 'Dreadstrider, a towering six-legged walker with an acid cannon.' },
  { id: 'crystal', sub: 'Crystal beings · focus and volleys', text: 'Silent faceted crystals: shard beams that bounce, lenses that focus into one laser, and fallen heavies that leave shards behind.', hero: 'Heartstone, a crystal colossus that fires blasts in threes.' },
] as const;

export function showMenu(): void {
  ensureTheme();
  const style = document.createElement('style');
  style.textContent = CSS + ONLINE_CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'menu';
  root.className = 'skin';
  root.dataset.faction = 'human';
  const factionCards = MENU_FACTIONS.map((f) => {
    const info = FACTION_INFO[f.id];
    const tech = f.id === 'human' ? '<i class="trim" aria-hidden="true"></i><span class="tag" aria-hidden="true">AEG-01 // Combined arms</span>' : '';
    return `<button class="card skin" data-faction="${f.id}" style="--c:${info.color}">${tech}<span class="pick" aria-hidden="true">Selected</span><h3>${info.name}</h3><div class="sub">${f.sub}</div><p title="${f.text}">${f.text}</p><div class="hero">Hero: <b>${f.hero}</b></div></button>`;
  }).join('');
  // The opponent's faction: the same three, picked separately; the default is a faction other than the player's (SHB-17).
  // Compact one-line chips (MENU-16).
  const enemyCards = MENU_FACTIONS.map((f) => `<button class="card skin" data-enemy="${f.id}" style="--c:${FACTION_INFO[f.id].color}" title="${f.sub}"><span class="pick" aria-hidden="true">Selected</span><h3>${FACTION_INFO[f.id].name}</h3></button>`).join('');
  root.innerHTML = `
    <div class="bg"></div><div class="grid"></div><div class="scene"></div>
    <nav class="rail" aria-label="Main menu">
      <h1>${wordmarkSvg()}</h1>
      <div class="tag">Real-time strategy · Aegis · Vrax · Shardborn</div>
      <button class="nav" data-mode="single">Single player</button>
      <button class="nav" data-mode="multi">Multiplayer <span class="badge" id="mp-badge" hidden>Unavailable</span></button>
      <button class="nav" id="info-btn" aria-label="Unit info">Units</button>
      <button class="nav" data-mode="howto">How to play</button>
      <button class="nav" data-mode="settings">Settings</button>
    </nav>
    <div class="main"><div class="panel">
      <section data-panel="single">
        <h2 class="hdr">Choose your faction</h2>
        <div class="faction">${factionCards}</div>
        <h2 class="hdr">Opponent</h2>
        <div class="faction enemy" role="group" aria-label="Opponent faction">${enemyCards}</div>
        <div class="row"><div class="seg" role="group" aria-label="Opponent"><button data-diff="easy">Easy</button><button data-diff="medium">Medium</button><button data-diff="hard">Hard</button></div><div class="seg" role="group" aria-label="Personality" title="How the opponent plays: revealed when the game ends"><button data-pers="random">Random</button><button data-pers="raider">Raider</button><button data-pers="balanced">Balanced</button><button data-pers="doomsday">Doomsday</button></div><button id="units-btn" aria-label="View units"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2 3 7l9 5 9-5-9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/></svg>View units</button></div>
        <h2 class="hdr">Map</h2>
        <div class="maps">${MAPS.map((m) => `<button class="map" data-map="${m.id}"><div class="thumb"></div><b>${m.name}</b><span title="${m.blurb}">${m.blurb}</span></button>`).join('')}<div class="map" data-map="generated" role="button" tabindex="0"><div class="thumb"></div><b>Generated</b><span title="A new fair map from a seed: reroll it or enter a seed to replay one.">A new fair map from a seed: reroll it or enter a seed to replay one.</span><div class="gen"><input id="map-seed" inputmode="numeric" aria-label="Map seed" maxlength="6"><button id="reroll" title="A new random map">Reroll</button></div></div></div>
        <div class="actions"><button id="go">START</button><span class="note">Enter to start</span></div>
      </section>
      <section data-panel="multi">
        <h2 class="hdr">Multiplayer</h2>
        <div id="mp"></div>
      </section>
      <section data-panel="howto">
        <h2 class="hdr">How to play</h2>
        <h3 class="grp">Controls</h3>
        <div data-howto="controls">${controlsHtml(true)}</div>
        <h3 class="grp">Basics</h3>
        <div data-howto="basics">${basicsHtml()}</div>
      </section>
      <section data-panel="settings">
        <h2 class="hdr">Settings</h2>
        <div class="field"><label>Graphics quality<small>High adds bloom, shadows, particles and decor</small></label><div class="seg"><button data-quality="high">High</button><button data-quality="low">Low</button></div></div>
        <div role="group" aria-label="Sound" data-group="sound" style="display:contents">
          <h3 class="grp">Sound</h3>
          <div class="field"><label for="set-mute">Mute all</label><input id="set-mute" type="checkbox"></div>
          <div class="field"><label for="set-volume">Master volume</label><input id="set-volume" type="range" min="0" max="100" step="5"></div>
        </div>
        <div role="group" aria-label="Music" data-group="music" style="display:contents">
          <h3 class="grp">Music</h3>
          <div class="field"><label for="set-music">Music on<small>Sound effects stay on when music is off</small></label><input id="set-music" type="checkbox"></div>
          <div class="field"><label for="set-music-volume">Music volume</label><input id="set-music-volume" type="range" min="0" max="100" step="5"></div>
        </div>
        <p class="note">Saved on this device. M mutes all sound. Reduced motion follows your system setting.</p>
      </section>
    </div></div>
    <div class="fade"></div>`;
  document.body.appendChild(root);
  // Map thumbnails, drawn from the maps themselves.
  root.querySelectorAll<HTMLElement>('[data-map]:not([data-map="generated"])').forEach((b) => b.querySelector('.thumb')?.appendChild(thumbCanvas(skirmishMap(b.dataset.map as MapId), mapStarts(b.dataset.map as MapId))));
  // Listeners on the window end with the menu, so none is left behind when an online match starts in this page.
  const life = new AbortController();
  let scene: MenuScene | null = null;
  const sheet = createUnitSheet(life.signal, (open) => scene?.setPaused(open));
  let settings: Settings = loadSettings(safeStorage());
  const save = (patch: Partial<Settings>): void => {
    settings = { ...loadSettings(safeStorage()), ...patch };
    saveSettings(safeStorage(), settings);
  };
  // Menu music (AUD-4): browsers block autoplay, so it starts on the first click or key press. Mute all, Master volume,
  // Music on and Music volume (MENU-15) are remembered; M toggles Mute all.
  const music = new AudioEngine();
  music.setMuted(settings.muted);
  music.setVolume(settings.volume);
  music.setMusicOn(settings.musicOn);
  music.setMusicVolume(settings.musicVolume);
  // Hovering and clicking menu buttons (AUD-11).
  wireUiSounds(root, music, life.signal);
  const musicSeed = Date.now() % 100000;
  const muteBox = root.querySelector<HTMLInputElement>('#set-mute')!;
  const showMuted = (): void => {
    muteBox.checked = settings.muted;
  };
  const setMuted = (m: boolean): void => {
    save({ muted: m });
    music.setMuted(m);
    showMuted();
  };
  const beginMusic = (): void => {
    music.unlock();
    music.startMusic(musicSeed, true, pick.faction);
  };
  window.addEventListener('pointerdown', beginMusic, { signal: life.signal, once: true });
  window.addEventListener('keydown', beginMusic, { signal: life.signal, once: true });
  showMuted();
  const pick: Pick & { map: MapId; mapSeed: number } = { faction: 'human', enemy: null, difficulty: 'medium', personality: settings.personality, map: settings.map, mapSeed: resolveMapSeed(settings.mapSeed) };
  // The Generated card (MENU-6): its thumbnail and seed box follow the current map seed, which is always one that
  // produces a map (MAP-9).
  const seedBox = root.querySelector<HTMLInputElement>('#map-seed')!;
  const genThumb = root.querySelector<HTMLElement>('[data-map="generated"] .thumb')!;
  const showSeed = (): void => {
    seedBox.value = String(pick.mapSeed);
    genThumb.replaceChildren(thumbCanvas(skirmishMap('generated', pick.mapSeed), mapStarts('generated', pick.mapSeed)));
  };
  const useSeed = (raw: number): void => {
    pick.mapSeed = resolveMapSeed(raw);
    pick.map = 'generated';
    save({ map: pick.map, mapSeed: pick.mapSeed });
    showSeed();
    online.refresh();
    sync();
  };
  showSeed();
  seedBox.addEventListener('change', () => useSeed(mapSeedOf(seedBox.value, pick.mapSeed)));
  let mode: Mode = 'single';
  /** The opponent's faction: the picked one, or a faction other than the player's. */
  const enemyOf = (): Faction => pick.enemy ?? defaultEnemy(pick.faction);
  // The live faction scene (MENU-10): in the 3D view only, loaded after the menu is up so three.js never delays it.
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let sceneClosed = false;
  const closeScene = (): void => {
    sceneClosed = true;
    scene?.dispose();
    scene = null;
    document.body.dataset.menuScene = 'off';
  };
  if (chooseRenderer(new URLSearchParams(location.search).get('renderer'), probeGpu()) === '3d') {
    void import('../render3d/menuScene3d')
      .then((m) => {
        if (sceneClosed) return;
        scene = m.mountMenuScene(root.querySelector<HTMLElement>('.scene')!, { faction: pick.faction, still: holdStill(settings.quality, reduceMotion), detail: settings.quality !== 'low', effects: !reduceMotion, onReady: () => root.classList.add('scene3d') });
        document.body.dataset.menuScene = 'on';
        if (sheet.isOpen()) scene.setPaused(true);
      })
      .catch(() => undefined); // no scene: the drifting backdrop stays
  }
  const volume = root.querySelector<HTMLInputElement>('#set-volume')!;
  const musicBox = root.querySelector<HTMLInputElement>('#set-music')!;
  const musicVol = root.querySelector<HTMLInputElement>('#set-music-volume')!;
  volume.value = String(Math.round(settings.volume * 100));
  musicVol.value = String(Math.round(settings.musicVolume * 100));
  musicBox.checked = settings.musicOn;
  muteBox.addEventListener('change', () => setMuted(muteBox.checked));
  volume.addEventListener('input', () => {
    save({ volume: Number(volume.value) / 100 });
    music.setVolume(Number(volume.value) / 100);
  });
  musicBox.addEventListener('change', () => {
    save({ musicOn: musicBox.checked });
    music.setMusicOn(musicBox.checked);
  });
  musicVol.addEventListener('input', () => {
    save({ musicVolume: Number(musicVol.value) / 100 });
    music.setMusicVolume(Number(musicVol.value) / 100);
  });
  // The safety net of MENU-16: should the shown panel still be taller than its area, it scales down, to no less than
  // 80 %. One measurement per panel change or window resize; the phone layout scrolls instead.
  const main = root.querySelector<HTMLElement>('.main')!;
  const panel = root.querySelector<HTMLElement>('.panel')!;
  const fitPanel = (): void => {
    panel.style.zoom = '';
    if (matchMedia('(max-width: 860px)').matches) return;
    const cs = getComputedStyle(main);
    const room = main.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const need = panel.offsetHeight;
    if (need > room) panel.style.zoom = String(Math.max(0.8, Math.floor((room / need) * 1000) / 1000));
  };
  window.addEventListener('resize', fitPanel, { signal: life.signal });
  void document.fonts.ready.then(fitPanel);
  const sync = (): void => {
    // The skin follows the picked faction card (MENU-12).
    root.dataset.faction = pick.faction;
    root.querySelectorAll<HTMLElement>('[data-mode]').forEach((e) => e.classList.toggle('sel', e.dataset.mode === mode));
    root.querySelectorAll<HTMLElement>('[data-panel]').forEach((e) => e.classList.toggle('on', e.dataset.panel === mode));
    root.querySelectorAll<HTMLElement>('[data-faction]').forEach((e) => e.classList.toggle('sel', e.dataset.faction === pick.faction));
    root.querySelectorAll<HTMLElement>('[data-enemy]').forEach((e) => e.classList.toggle('sel', e.dataset.enemy === enemyOf()));
    root.querySelectorAll<HTMLElement>('[data-diff]').forEach((e) => e.classList.toggle('sel', e.dataset.diff === pick.difficulty));
    root.querySelectorAll<HTMLElement>('[data-pers]').forEach((e) => e.classList.toggle('sel', e.dataset.pers === pick.personality));
    root.querySelectorAll<HTMLElement>('[data-map]').forEach((e) => e.classList.toggle('sel', e.dataset.map === pick.map));
    root.querySelectorAll<HTMLElement>('[data-quality]').forEach((e) => e.classList.toggle('sel', e.dataset.quality === settings.quality));
    fitPanel();
  };
  // An online match starts in this page, keeping its connection: the menu goes and the game loads (NET-1).
  const startOnline = (m: Match): void => {
    setActiveMatch(m);
    music.stopMusic(0.8);
    life.abort();
    closeScene();
    sheet.close();
    root.remove();
    document.getElementById('unit-info')?.remove();
    style.remove();
    history.replaceState(null, '', `?faction=${m.setup.factions[m.me]}&enemy=${m.setup.factions[1 - m.me]}&map=${m.setup.map}${m.setup.mapSeed !== undefined ? `&mapseed=${m.setup.mapSeed}` : ''}&online=${m.room}`);
    void import('../game');
  };
  const online = mountOnlinePanel(root.querySelector<HTMLElement>('#mp')!, root.querySelector<HTMLElement>('#mp-badge')!, {
    pick: () => ({ faction: pick.faction, map: pick.map, mapSeed: pick.mapSeed }),
    seed: () => (crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000_000),
    start: startOnline,
  });

  // START fades the menu to black before the game loads; with reduced motion it goes at once (MENU-13).
  let starting = false;
  const start = (): void => {
    if (starting) return;
    starting = true;
    music.stopMusic(0.8);
    const search = `?faction=${pick.faction}&enemy=${enemyOf()}&difficulty=${pick.difficulty}&personality=${pick.personality}&map=${pick.map}${pick.map === 'generated' ? `&mapseed=${pick.mapSeed}` : ''}`;
    if (reduceMotion) {
      closeScene();
      location.search = search;
      return;
    }
    root.classList.add('leaving');
    // The scene stops and lets go of its WebGL context under the black fade, just before the game loads.
    setTimeout(() => {
      closeScene();
      location.search = search;
    }, LEAVE_MS);
  };
  root.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest('[data-mode],[data-faction],[data-diff],[data-pers],[data-map],[data-quality],#go,#info-btn,[data-enemy],#units-btn,#reroll') as HTMLElement | null;
    // The menu root carries the skin's data-faction: a click on bare menu is not a pick.
    if (!t || t === root || starting) return;
    if (t.id === 'info-btn' || t.id === 'units-btn') return sheet.open(pick.faction, enemyOf());
    if (t.id === 'go') return start();
    if (t.id === 'reroll') return useSeed(crypto.getRandomValues(new Uint32Array(1))[0]! % MAP_SEED_MAX);
    if (t.dataset.mode) mode = t.dataset.mode as Mode;
    else if (t.dataset.enemy) pick.enemy = t.dataset.enemy as Faction;
    else if (t.dataset.faction) {
      pick.faction = t.dataset.faction as Pick['faction'];
      scene?.setFaction(pick.faction);
      music.setThemeFaction(pick.faction);
      online.refresh();
    }
    else if (t.dataset.diff) pick.difficulty = t.dataset.diff as Pick['difficulty'];
    else if (t.dataset.pers) {
      pick.personality = personalityChoiceOf(t.dataset.pers);
      save({ personality: pick.personality });
    }
    else if (t.dataset.quality) {
      save({ quality: t.dataset.quality === 'low' ? 'low' : 'high' });
      scene?.setDetail(settings.quality !== 'low', settings.quality !== 'low' && !reduceMotion);
      scene?.setStill(holdStill(settings.quality, reduceMotion));
    }
    else if (t.dataset.map) {
      pick.map = t.dataset.map === 'generated' ? 'generated' : (MAPS.find((m) => m.id === t.dataset.map)?.id ?? pick.map);
      save({ map: pick.map });
      online.refresh();
    }
    sync();
  });
  // Keyboard: Up and Down move through the rail and Enter starts a single-player game; the unit sheet has its own keys.
  const navs = [...root.querySelectorAll<HTMLButtonElement>('.rail .nav')];
  window.addEventListener(
    'keydown',
    (e) => {
      if (sheet.isOpen() || e.target instanceof HTMLInputElement) return;
      if (e.key === 'm' || e.key === 'M') setMuted(!settings.muted);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const i = navs.indexOf(document.activeElement as HTMLButtonElement);
        const next = navs[(i + (e.key === 'ArrowDown' ? 1 : navs.length - 1)) % navs.length] ?? navs[0]!;
        next.focus();
        if (next.dataset.mode) {
          mode = next.dataset.mode as Mode;
          sync();
        }
        e.preventDefault();
      } else if (e.key === 'Enter' && mode === 'single' && !(document.activeElement instanceof HTMLButtonElement && document.activeElement.closest('.rail'))) {
        start();
      }
    },
    { signal: life.signal },
  );
  sync();
}

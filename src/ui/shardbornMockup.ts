import { UNIT_DEFS } from '../data/defs';
import { SHARDBORN_BUILDINGS, SHARDBORN_UNITS } from '../data/shardborn';
import { UnitPreview, type PreviewModels } from '../render3d/preview3d';
import type { RigDef, RigNode } from '../render3d/rig';
import { SHB_BUILDING_RIGS, SHB_DOCK_RIGS } from '../render3d/shardbornBuildings';
import { SHB_UNIT_RIGS } from '../render3d/shardbornUnits';

/**
 * The Shardborn model mockup (SHB-5), at `?mockup=shardborn`: no game is loaded. It shows a lineup of every Shardborn
 * unit and building in the owner's team colour (owner 0), each labelled; a detail view of one model turning on a plinth
 * and moving as in the unit sheet (INF-6), opened by clicking a card or straight from `&kind=<kind>`; and a scale row
 * with each Shardborn unit between an Aegis and a Vrax counterpart, drawn at one scale; and the Focus demo (spec 035),
 * three Lens Arrays joining their beams on a target, opened from its card or from `&kind=focus`. `main.ts` imports this module
 * only for that URL, so the game never loads it.
 *
 * The page marks its progress for scripts (scripts/mockup-shot.ts): `body[data-mockup="ready"]` once every picture is
 * drawn, and `body[data-detail="<kind>"]` once a detail view has drawn its first frames.
 */

/** The Focus demo's name in the page and its URL (`&kind=focus`), and the unit it shows. */
export const FOCUS = 'focus';
const FOCUS_UNIT = 'shb_lens';

/** The owner whose team colour the Shardborn models wear (SHB-5), and each counterpart faction's usual one. */
const OWNER = 0;
const AEGIS_OWNER = 0;
const VRAX_OWNER = 1;

/**
 * Each Shardborn unit's Aegis and Vrax counterparts for the scale row, by role. The Choir, the Shardborn's fast attacker
 * (SHB-46, SHB-49), stands beside the other factions' fast attackers, the Hornet and the Glare Skimmer.
 */
export const COUNTERPARTS: Readonly<Record<string, readonly [string, string]>> = {
  shb_tumbler: ['hum_hauler', 'ali_gorger'],
  shb_shardling: ['hum_rifleman', 'ali_skitter'],
  shb_lancer: ['hum_rocketeer', 'ali_spitter'],
  shb_flicker: ['hum_buggy', 'ali_stalker'],
  shb_geode: ['hum_tank', 'ali_brute'],
  shb_lens: ['hum_artillery', 'ali_lobber'],
  shb_choir: ['hum_hornet', 'ali_skimmer'],
  shb_facetguard: ['hum_bastion', 'ali_carapace'],
  shb_monolith: ['hum_sentinel', 'ali_thresher'],
  shb_heartstone: ['hum_paladin', 'ali_strider'],
};

/**
 * A building drawn with its dock against its +X side (R3D-22): in a match the dock is a model of its own on the pad tile;
 * here the two are one rig, so the Root Spire's intake shows beside it.
 */
export function withDock(building: () => RigDef, dock: () => RigDef, w: number): () => RigDef {
  return () => {
    const b = building();
    const d = dock();
    const shapes = { ...b.shapes };
    for (const [k, v] of Object.entries(d.shapes)) shapes[`dock:${k}`] = v;
    const rename = (n: RigNode): RigNode => ({ ...n, geo: n.geo === undefined ? undefined : `dock:${n.geo}`, kids: n.kids?.map(rename) });
    return { ...b, shapes, root: { kids: [b.root, { at: [w / 2 + 0.5, 0, 0], kids: [rename(d.root)] }] } };
  };
}

/** The models the mockup's preview shows besides the game's own: the Shardborn rigs and the draft unit definitions. */
export function mockupModels(): PreviewModels {
  const rigs: Record<string, () => RigDef> = { ...SHB_UNIT_RIGS, ...SHB_BUILDING_RIGS };
  for (const [kind, dock] of Object.entries(SHB_DOCK_RIGS)) {
    const b = SHB_BUILDING_RIGS[kind];
    const def = SHARDBORN_BUILDINGS[kind];
    if (b && def) rigs[kind] = withDock(b, dock, def.w);
  }
  return { rigs, units: SHARDBORN_UNITS };
}

const CSS = `
html, body { height: auto; overflow: auto; }
body { max-width: none; transform: none; user-select: text; -webkit-user-select: text; margin: 0; background: #070b10; color: #dfe8e2; font: 14px/1.45 system-ui, 'Segoe UI', sans-serif; }
#mockup { --c: #9fe6ff; max-width: 1240px; margin: 0 auto; padding: 22px 20px 60px; }
#mockup h1 { margin: 0 0 4px; font-size: 24px; color: var(--c); letter-spacing: .02em; }
#mockup h2 { margin: 28px 0 10px; font-size: 13px; letter-spacing: .2em; text-transform: uppercase; color: #8aa0b4; }
#mockup .note { margin: 0; color: #8aa0b4; font-size: 13px; }
#mockup .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
#mockup .card { display: flex; flex-direction: column; align-items: stretch; gap: 6px; padding: 8px; border: 1px solid #1c2e3e; border-radius: 10px; background: linear-gradient(160deg, #0d151d, #080c11); color: inherit; font: inherit; text-align: left; cursor: pointer; }
#mockup .card:hover, #mockup .card:focus-visible { border-color: color-mix(in srgb, var(--c) 55%, transparent); outline: none; }
#mockup .pic { aspect-ratio: 4 / 3; border-radius: 7px; background: radial-gradient(ellipse at 50% 70%, #1a2836, #0a1016); display: flex; align-items: center; justify-content: center; overflow: hidden; }
#mockup .pic img { width: 100%; height: 100%; object-fit: contain; }
#mockup .card b { font-size: 14.5px; }
#mockup .card small { color: #8aa0b4; font-size: 12px; }
#mockup .scale { display: flex; flex-direction: column; gap: 10px; }
#mockup .row { border: 1px solid #1c2e3e; border-radius: 10px; background: #0a1016; overflow: hidden; }
#mockup .row img { display: block; width: 100%; height: auto; }
#mockup .row .labels { display: grid; grid-template-columns: repeat(3, 1fr); padding: 6px 12px; font-size: 12.5px; color: #8aa0b4; border-top: 1px solid #1c2e3e; }
#mockup .row .labels b { color: var(--c); }
#mockup-detail { position: fixed; inset: 0; display: none; background: rgba(3,6,10,.88); align-items: center; justify-content: center; padding: 20px; box-sizing: border-box; }
#mockup-detail.open { display: flex; }
#mockup-detail .sheet { width: min(1000px, 100%); height: min(640px, 100%); display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); background: linear-gradient(160deg, #0d151d, #080c11); border: 1px solid #28405a; border-radius: 14px; overflow: hidden; }
#mockup-detail .stage { position: relative; background: radial-gradient(ellipse at 50% 62%, color-mix(in srgb, #9fe6ff 12%, #121c26) 0%, #070b10 70%); }
#mockup-detail .stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
#mockup-detail .facts { padding: 22px; display: flex; flex-direction: column; gap: 10px; border-left: 1px solid #1c2e3e; }
#mockup-detail h3 { margin: 0; font-size: 26px; color: #9fe6ff; }
#mockup-detail .facts p { margin: 0; color: #b6c7d6; font-size: 13px; }
#mockup-detail .close { align-self: flex-start; margin-top: auto; padding: 8px 16px; border: 1px solid #28405a; background: #101c27; color: inherit; border-radius: 8px; cursor: pointer; font: inherit; }
`;

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** The plain facts under a model's name in its card and detail view. */
function factsOf(kind: string): { name: string; line: string; more: string } {
  if (kind === FOCUS) {
    return { name: 'Focus', line: 'Three Lens Arrays join their beams', more: 'The two feeding lenses hold beams of light to a point just in front of the lead lens, where the joined beam starts: one thicker, brighter laser on the target: their combined damage plus 25% for each lens that joins, up to three (spec 035).' };
  }
  const u = SHARDBORN_UNITS[kind];
  if (u) {
    const tiles = (u.radius / 256).toFixed(2);
    return { name: u.name, line: `${u.role ?? 'unit'}${u.squad ? ` · squad of ${u.squad}` : ''}`, more: `Radius ${tiles} tiles · ${u.hp} hp · speed ${u.speed}${u.weapon ? ` · ${u.weapon.type} ${u.weapon.damage} dmg, range ${u.weapon.range}` : ''}` };
  }
  const b = SHARDBORN_BUILDINGS[kind]!;
  return { name: b.name, line: `building · ${b.w}×${b.h} tiles`, more: `Tier ${b.tier ?? 1} · ${b.hp} hp · power ${b.power}${b.weapon ? ` · ${b.weapon.type} ${b.weapon.damage} dmg, range ${b.weapon.range}` : ''}` };
}

const nextFrame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

/** Build the mockup page in `document.body` (SHB-5). */
export function showMockup(params: URLSearchParams): void {
  document.title = 'Shardfall · Shardborn mockup';
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  // The game's full-window frame is not needed: the page scrolls.
  document.getElementById('app')?.remove();
  const units = Object.keys(SHARDBORN_UNITS);
  const buildings = Object.keys(SHARDBORN_BUILDINGS);
  const card = (kind: string): string => {
    const f = factsOf(kind);
    return `<button class="card" data-kind="${kind}"><span class="pic"></span><b>${esc(f.name)}</b><small>${esc(f.line)}</small></button>`;
  };
  const root = document.createElement('main');
  root.id = 'mockup';
  root.innerHTML = `<h1>Shardborn · model mockup</h1>
    <p class="note">Milestone 0 (spec 035): the third faction's draft models in the owner's team colour. Click a model to see it move.</p>
    <h2>Units</h2><div class="grid" data-lineup="units">${units.map(card).join('')}</div>
    <h2>Buildings</h2><div class="grid" data-lineup="buildings">${buildings.map(card).join('')}</div>
    <h2>Focus</h2><div class="grid" data-lineup="focus"><button class="card demo" data-kind="${FOCUS}"><span class="pic"><small>Three Lens Arrays, two feeding the lead</small></span><b>Focus</b><small>Lens Arrays join their beams</small></button></div>
    <h2>Scale: Aegis · Shardborn · Vrax</h2><div class="scale">${units
      .map((k) => {
        const [hum, ali] = COUNTERPARTS[k]!;
        return `<div class="row" data-scale="${k}"><div class="img"></div><div class="labels"><span>${esc(UNIT_DEFS[hum]?.name ?? hum)}</span><b>${esc(SHARDBORN_UNITS[k]!.name)}</b><span>${esc(UNIT_DEFS[ali]?.name ?? ali)}</span></div></div>`;
      })
      .join('')}</div>`;
  document.body.appendChild(root);

  const detail = document.createElement('div');
  detail.id = 'mockup-detail';
  detail.setAttribute('role', 'dialog');
  detail.setAttribute('aria-modal', 'true');
  detail.innerHTML = `<div class="sheet"><div class="stage"><canvas aria-label="3D model"></canvas></div><div class="facts"><h3></h3><p class="line"></p><p class="more"></p><button class="close" data-close>Back to the lineup</button></div></div>`;
  document.body.appendChild(detail);

  const preview = UnitPreview.create(mockupModels());
  if (!preview) {
    root.insertAdjacentHTML('beforeend', '<p class="note">3D preview unavailable (no WebGL).</p>');
    document.body.dataset.mockup = 'ready';
    return;
  }

  const open = (kind: string): void => {
    const f = factsOf(kind);
    detail.querySelector('h3')!.textContent = f.name;
    detail.querySelector('.line')!.textContent = f.line;
    detail.querySelector('.more')!.textContent = f.more;
    detail.classList.add('open');
    delete document.body.dataset.detail;
    const canvas = detail.querySelector('canvas')!;
    if (kind === FOCUS) {
      // The Focus demo (spec 035): what it shows is marked on the stage for the page's checks.
      const shown = preview.playFocus(FOCUS_UNIT, OWNER, canvas);
      const stage = detail.querySelector<HTMLElement>('.stage')!;
      stage.dataset.lenses = String(shown.lenses);
      stage.dataset.leadWidth = String(shown.leadWidth);
      stage.dataset.feederWidth = String(shown.feederWidth);
    } else preview.play(kind, OWNER, canvas);
    // A few frames later the model is on screen.
    void nextFrame().then(nextFrame).then(nextFrame).then(() => {
      if (detail.classList.contains('open')) document.body.dataset.detail = kind;
    });
    const url = new URL(location.href);
    url.searchParams.set('kind', kind);
    history.replaceState(null, '', url);
  };
  // The lineup's pictures, a few per frame so the page stays responsive; opened straight onto a detail view, they wait
  // until it closes, so the moving model has the GPU to itself (a screenshot script's detail shots come quicker).
  let drawing = false;
  const drawPictures = async (): Promise<void> => {
    if (drawing) return;
    drawing = true;
    for (const el of root.querySelectorAll<HTMLElement>('.card:not(.demo)')) {
      const kind = el.dataset.kind!;
      el.querySelector('.pic')!.innerHTML = `<img alt="${esc(factsOf(kind).name)}" src="${preview.picture(kind, OWNER, 320, 240)}">`;
      await nextFrame();
    }
    for (const el of root.querySelectorAll<HTMLElement>('[data-scale]')) {
      const kind = el.dataset.scale!;
      const [hum, ali] = COUNTERPARTS[kind]!;
      const src = preview.row([{ kind: hum, owner: AEGIS_OWNER }, { kind, owner: OWNER }, { kind: ali, owner: VRAX_OWNER }], 1200, 300);
      el.querySelector('.img')!.innerHTML = `<img alt="${esc(SHARDBORN_UNITS[kind]!.name)} beside its counterparts" src="${src}">`;
      await nextFrame();
    }
    document.body.dataset.mockup = 'ready';
  };
  const close = (): void => {
    void drawPictures();
    preview.stop();
    detail.classList.remove('open');
    delete document.body.dataset.detail;
    const url = new URL(location.href);
    url.searchParams.delete('kind');
    history.replaceState(null, '', url);
  };
  root.addEventListener('click', (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>('[data-kind]')?.dataset.kind;
    if (k) open(k);
  });
  detail.querySelector('[data-close]')!.addEventListener('click', close);
  detail.addEventListener('click', (e) => {
    if (e.target === detail) close();
  });
  addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Escape' && detail.classList.contains('open')) close();
  });

  const start = params.get('kind');
  if (start && (SHARDBORN_UNITS[start] || SHARDBORN_BUILDINGS[start] || start === FOCUS)) open(start);
  else void drawPictures();
}

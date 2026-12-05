import type { Faction } from '../data/defs';

/**
 * The three faction skins (UI-16, MENU-12), the font stacks (MENU-9) and the wordmark (MENU-8). The menu, HUD, sidebar,
 * loading screen and score screen read only these tokens: `data-faction="human|alien|crystal"` on a root element with the
 * `skin` class chooses the skin. Everything is CSS custom properties and inline SVG; no font or image file exists.
 */
export type SkinId = Faction;

/** Headings and labels: a condensed face already on the device (MENU-9). */
export const FONT_HEAD = "'Bahnschrift', 'DIN Condensed', 'DIN Alternate', 'Roboto Condensed', 'Arial Narrow', sans-serif";
/** Body text (MENU-9). */
export const FONT_BODY = "'Bahnschrift', 'Segoe UI', system-ui, sans-serif";

const SHARED: Record<string, string> = { '--ink': '#dfe8e2', '--ink-dim': '#9fb1c2', '--void': '#070b10', '--bad': '#ff9a8a', '--good': '#8fe0a8', '--badge-bg': '#3a2f12', '--shard': '#2fc7b0' };

/** Colour tokens of each skin. Solid `--panel-top`/`--panel-bot` are the opaque equivalents of the panel gradient, for the contrast check (UI-21). */
export const SKINS: Record<SkinId, Record<string, string>> = {
  human: {
    '--accent': '#6fd3ff',
    '--accent-2': '#6fd3ff',
    '--accent-ink': '#04121a',
    '--warn': '#e0b040',
    '--panel': 'linear-gradient(180deg, rgba(24,34,46,.92), rgba(10,15,22,.92))',
    '--panel-big': 'var(--panel)',
    '--glass': 'linear-gradient(180deg, rgba(24,34,46,.88), rgba(10,15,22,.9))',
    '--panel-top': '#17202c',
    '--panel-bot': '#0a0f16',
    '--field': '#0d151e',
    '--sel-bg': '#12303f',
    '--edge': '#3d5b76',
    '--edge-hi': '#a9c2d6',
    '--btn-bg': 'linear-gradient(#6fd3ff, #3da8d8)',
    '--btn-lo': '#3da8d8',
    // Angular frames: a 10 px chamfer on the top-left and bottom-right corners, and a 1 px top bevel.
    '--r': '0',
    '--r-s': '0',
    '--clip': 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
    '--clip-s': 'polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px)',
    '--clip-doc': 'var(--clip)',
    '--frame-shadow': 'inset 0 1px 0 var(--edge-hi)',
    '--hazard': 'repeating-linear-gradient(135deg, var(--warn) 0 5px, transparent 5px 10px)',
    '--hazard-h': '3px',
  },
  alien: {
    '--accent': '#b6ff5c',
    '--accent-2': '#e0a43a',
    '--accent-ink': '#0f1406',
    '--warn': '#e0a43a',
    '--panel': 'radial-gradient(120% 140% at 0% 0%, rgba(38,34,18,.92), rgba(12,11,7,.92))',
    '--panel-big': 'var(--panel)',
    '--glass': 'radial-gradient(120% 140% at 0% 0%, rgba(38,34,18,.88), rgba(12,11,7,.9))',
    '--panel-top': '#242011',
    '--panel-bot': '#0b0b07',
    '--field': '#11110a',
    '--sel-bg': '#222d0e',
    '--edge': '#55602c',
    '--edge-hi': '#8c9a4a',
    '--btn-bg': 'linear-gradient(#b6ff5c, #7bc22a)',
    '--btn-lo': '#7bc22a',
    // Organic chitin frames: asymmetric corners and a faint inner glow.
    '--r': '18px 6px 18px 6px',
    '--r-s': '10px 4px 10px 4px',
    '--clip': 'none',
    '--clip-s': 'none',
    '--clip-doc': 'none',
    '--frame-shadow': 'inset 0 0 14px rgba(182,255,92,.10)',
    '--hazard': 'linear-gradient(90deg, var(--accent-2), transparent 85%)',
    '--hazard-h': '2px',
  },
  crystal: {
    '--accent': '#5ff2e0',
    '--accent-2': '#b98cff',
    '--accent-ink': '#04161a',
    '--warn': '#e8c26a',
    // Thin facet lines, on the big frames only (`--panel-big`): a teal stroke along the upper-left cut, a violet one along the lower-right cut, and two faint diagonal fracture lines. Small and dense elements use the plain `--panel` and `--glass`.
    '--facet': 'linear-gradient(135deg, transparent 8.4px, rgba(95,242,224,.85) 8.4px, rgba(95,242,224,.85) 9.9px, transparent 9.9px) 0 0 / 20px 20px no-repeat, linear-gradient(315deg, transparent 5.6px, rgba(185,140,255,.85) 5.6px, rgba(185,140,255,.85) 7px, transparent 7px) 100% 100% / 16px 16px no-repeat, linear-gradient(112deg, transparent 0 71%, rgba(95,242,224,.07) 71% calc(71% + 1px), transparent calc(71% + 1px)), linear-gradient(112deg, transparent 0 86%, rgba(185,140,255,.09) 86% calc(86% + 1px), transparent calc(86% + 1px))',
    '--panel': 'linear-gradient(135deg, rgba(20,30,46,.92), rgba(14,10,30,.93))',
    '--panel-big': 'var(--facet), var(--panel)',
    '--glass': 'linear-gradient(135deg, rgba(20,30,46,.88), rgba(14,10,30,.9))',
    '--panel-top': '#141d2c',
    '--panel-bot': '#0d0a1c',
    '--field': '#0a1220',
    '--sel-bg': '#10303a',
    '--edge': '#3b6674',
    '--edge-hi': '#8fe6dc',
    '--btn-bg': 'linear-gradient(135deg, #5ff2e0, #3aa8c8)',
    '--btn-lo': '#3aa8c8',
    // Faceted frames (SHB-17), big HUD frames only: all four corners cut, unevenly like a struck gem (14 px upper left, 6 upper right, 10 lower right, 4 lower left), with padding of at least 8 px so no text reaches a cut. Small and dense elements get `--clip-s`, a plain 4 px even chamfer; documents (the help sheet) `--clip-doc`, the same.
    '--r': '0',
    '--r-s': '0',
    '--clip': 'polygon(14px 0, calc(100% - 6px) 0, 100% 6px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 4px 100%, 0 calc(100% - 4px), 0 14px)',
    '--clip-s': 'polygon(4px 0, calc(100% - 4px) 0, 100% 4px, 100% calc(100% - 4px), calc(100% - 4px) 100%, 4px 100%, 0 calc(100% - 4px), 0 4px)',
    '--clip-doc': 'var(--clip-s)',
    '--frame-shadow': 'inset 0 1px 0 var(--edge-hi), inset 1px 0 0 rgba(95,242,224,.3), inset 0 -2px 0 rgba(185,140,255,.3)',
    '--hazard': 'linear-gradient(90deg, var(--accent-2), var(--accent) 50%, transparent)',
    '--hazard-h': '3px',
  },
};

/** Pairs of text colour and the colour behind it that the skins must keep readable (UI-21). */
export const CONTRAST_PAIRS: readonly { fg: string; bg: string; large?: boolean }[] = [
  ...['--panel-top', '--panel-bot', '--field', '--sel-bg', '--void'].flatMap((bg) => ['--ink', '--ink-dim', '--accent'].map((fg) => ({ fg, bg }))),
  ...['--panel-top', '--panel-bot'].flatMap((bg) => ['--accent-2', '--warn', '--bad', '--good'].map((fg) => ({ fg, bg }))),
  { fg: '--warn', bg: '--badge-bg' },
  // The logo's FALL in shard teal is a large heading on the rail (MENU-8): 3:1 is the floor.
  ...['--panel-top', '--panel-bot'].map((bg) => ({ fg: '--shard', bg, large: true })),
  { fg: '--accent-ink', bg: '--accent' },
  { fg: '--accent-ink', bg: '--btn-lo' },
];

/** WCAG relative luminance of a `#rrggbb` colour. */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/** WCAG contrast ratio of two `#rrggbb` colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The token value of a skin, falling back to the shared ones. */
export const tokenOf = (skin: SkinId, name: string): string => SKINS[skin][name] ?? SHARED[name] ?? '';

const decl = (m: Record<string, string>): string => Object.entries(m).map(([k, v]) => `${k}: ${v};`).join(' ');

/** Skin tokens, font variables and the shared frame helpers every skinned root can use. */
export function themeCss(): string {
  return `
.skin { ${decl(SHARED)} --font-head: ${FONT_HEAD}; --font-body: ${FONT_BODY}; font-family: var(--font-body); color: var(--ink); }
.skin[data-faction="human"] { ${decl(SKINS.human)} }
.skin[data-faction="alien"] { ${decl(SKINS.alien)} }
.skin[data-faction="crystal"] { ${decl(SKINS.crystal)} }
.skin .head, .skin h1, .skin h2, .skin h3, .skin h4 { font-family: var(--font-head); font-stretch: 87.5%; text-transform: uppercase; letter-spacing: .1em; }
.skin .frame { background: var(--panel-big); border: 1px solid var(--edge); border-radius: var(--r); clip-path: var(--clip); box-shadow: var(--frame-shadow); }
.skin .hdr { position: relative; padding-bottom: 6px; }
.skin .hdr::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: var(--hazard-h); background: var(--hazard); opacity: .35; border-radius: 2px; }
/* Shardborn headers are angular (SHB-17): a violet diamond before the text and a rule that ends in a slanted cut. */
.skin[data-faction="crystal"] .hdr::before { content: ''; display: inline-block; width: 9px; height: 9px; margin-right: 9px; background: var(--accent-2); clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%); vertical-align: .05em; }
.skin[data-faction="crystal"] .hdr::after { opacity: .6; border-radius: 0; clip-path: polygon(0 0, 100% 0, calc(100% - 3px) 100%, 0 100%); }
`;
}

/** Adds the theme to the page once. */
export function ensureTheme(): void {
  if (document.getElementById('theme-css')) return;
  const s = document.createElement('style');
  s.id = 'theme-css';
  s.textContent = themeCss();
  document.head.appendChild(s);
}

/** The in-game crystals' colours (`crystalShape`): the teal body and the pale cyan glowing core. The logo uses them in both skins (MENU-8). */
export const SHARD_BODY = '#2fc7b0';
export const SHARD_CORE = '#9ffcff';

/**
 * The Shardfall wordmark (MENU-8): a flat shard emblem split by a diagonal fracture into two offset pieces (the smaller upper
 * one, in the crystals' pale cyan core colour, shifted up and right of the larger teal body piece), beside SHARDFALL drawn
 * once in the heading face: SHARD in the ink colour, FALL in shard teal. Nothing crosses the letters; no bevel, chrome or
 * glow. The colours are the shards' own and do not change with the skin. The text is fitted with `textLength`, so it fills
 * the same width whichever face the device has.
 */
export function wordmarkSvg(): string {
  const text = `<text x="32" y="37" textLength="220" lengthAdjust="spacingAndGlyphs" style="fill:var(--ink,#eef4f8);font-family:var(--font-head);font-stretch:87.5%;font-weight:700;font-size:38px;letter-spacing:.05em" aria-hidden="true">SHARD<tspan style="fill:${SHARD_BODY}">FALL</tspan></text>`;
  // Emblem: a 20 x 48 diamond cut along y = 29 - 0.6x; the upper piece moves up and right, leaving a gap of about 1.5 px.
  return `<svg class="wordmark" viewBox="0 0 252 48" role="img" aria-label="Shardfall" xmlns="http://www.w3.org/2000/svg">`
    + `<g transform="translate(2 5) scale(.87)"><polygon points="10,0 18.21,18.07 2.19,27.69 0,22" transform="translate(.95 -2.3)" style="fill:${SHARD_CORE}"/><polygon points="18.21,18.07 20,22 10,48 2.19,27.69" style="fill:${SHARD_BODY}"/></g>`
    + `${text}</svg>`;
}

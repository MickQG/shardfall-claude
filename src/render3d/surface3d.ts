import * as THREE from 'three';
import { TEAL, VIOLET } from './shardbornPalette';

/**
 * Procedural surface detail for the model materials (R3D-23): no textures, no extra draw calls. Units and buildings are
 * instanced meshes whose vertices keep their object-space position and normal (the UVs are stripped in `Shape.build`),
 * so a few lines of shader chunk turn them into something with panels, wear and creases.
 *
 * Metal: edge wear (lighter, less rough) where the surface turns sharply, and darker crevices (low on the model, under
 * downward faces). Organic: the same crevice darkening. There is deliberately no panel seam, grid, chequer or other
 * repeating pattern on any unit or building: their markings are modelled. Every line is anti-aliased with screen-space derivatives and fades out where a
 * cell spans less than a couple of pixels, so nothing shimmers when zoomed out. The fog-of-war mask is not applied to
 * these materials, so their program keys stay distinct from the mask's.
 */

export type SurfaceKind = 'metal' | 'organic';

/** Program cache keys: distinct from each other and from the unexplored mask's ('unexplored-mask'). */
export const SURFACE_KEYS: Record<SurfaceKind, string> = { metal: 'surface-metal', organic: 'surface-organic' };

/** Size of one panel (metal) and one plate (organic) in model units: a few per tile, so they read at play zoom. */
export const PANEL = 0.3;
export const PLATE = 0.24;

const VERTEX_DECL = 'varying vec3 vSdPos;\nvarying vec3 vSdNrm;\n';
const VERTEX_SET = `#include <begin_vertex>
  vSdPos = transformed;
  vSdNrm = objectNormal;`;

/** Shared GLSL: the projection onto the dominant axis plane, and a fade for cells too small to see. */
const COMMON = `varying vec3 vSdPos;
varying vec3 vSdNrm;
vec2 sdProject( vec3 p, vec3 n ) {
  vec3 a = abs( n );
  float ax = step( a.y, a.x ) * step( a.z, a.x );
  float ay = ( 1.0 - ax ) * step( a.z, a.y );
  float az = 1.0 - ax - ay;
  return ax * ( p.zy + vec2( 3.1, 0.0 ) ) + ay * ( p.xz + vec2( 0.0, 7.3 ) ) + az * ( p.xy + vec2( 5.7, 1.9 ) );
}
float sdHash( vec2 c ) { return fract( sin( dot( c, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
`;

const METAL_COLOR = `#include <color_fragment>
  float sdWear = 0.0;
  {
    vec3 sdN = normalize( vSdNrm );
    vec2 q = sdProject( vSdPos, sdN ) / ${PANEL.toFixed(3)};
    vec2 fw = fwidth( q );
    float fade = 1.0 - smoothstep( 0.22, 0.5, max( fw.x, fw.y ) );
    float edge = smoothstep( 0.25, 1.0, length( fwidth( sdN ) ) );
    sdWear = edge * 0.9 * fade;
    float ao = mix( 0.74, 1.0, smoothstep( -0.9, 0.35, sdN.y ) ) * mix( 0.78, 1.0, smoothstep( -0.05, 0.3, vSdPos.y ) );
    vec3 c = diffuseColor.rgb;
    c = mix( c, c * 1.3 + 0.025, sdWear * 0.55 );
    diffuseColor.rgb = c * ao;
  }`;
const METAL_ROUGH = `#include <roughnessmap_fragment>
  roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.55, sdWear );`;

const ORGANIC_COLOR = `#include <color_fragment>
  {
    vec3 sdN = normalize( vSdNrm );
    vec2 pp = sdProject( vSdPos, sdN );
    float fwq = max( fwidth( pp.x ), fwidth( pp.y ) ) / ${PLATE.toFixed(3)};
    float fade = 1.0 - smoothstep( 0.22, 0.5, fwq );
    float ao = mix( 0.78, 1.0, smoothstep( -0.9, 0.35, sdN.y ) ) * mix( 0.82, 1.0, smoothstep( -0.05, 0.3, vSdPos.y ) );
    diffuseColor.rgb *= ao;
  }`;

/** The shader edits for a kind, as plain strings, so tests can see what is injected without a GL context. */
export function surfaceChunks(kind: SurfaceKind): { vertexDecl: string; vertexSet: string; fragmentDecl: string; color: string; rough: string | null } {
  return { vertexDecl: VERTEX_DECL, vertexSet: VERTEX_SET, fragmentDecl: COMMON, color: kind === 'metal' ? METAL_COLOR : ORGANIC_COLOR, rough: kind === 'metal' ? METAL_ROUGH : null };
}

/** Rewrites a shader's source with the surface detail of `kind` (R3D-23). */
export function patchSurface(shader: { vertexShader: string; fragmentShader: string }, kind: SurfaceKind): void {
  const c = surfaceChunks(kind);
  shader.vertexShader = VERTEX_DECL + shader.vertexShader.replace('#include <begin_vertex>', c.vertexSet);
  let frag = shader.fragmentShader.replace('#include <color_fragment>', c.color);
  if (c.rough) frag = frag.replace('#include <roughnessmap_fragment>', c.rough);
  shader.fragmentShader = c.fragmentDecl + frag;
}

/** Give `mat` the surface detail of `kind`: the shader edit and a program key of its own. */
export function applySurface(mat: THREE.Material, kind: SurfaceKind): void {
  mat.onBeforeCompile = (shader) => patchSurface(shader, kind);
  mat.customProgramCacheKey = () => SURFACE_KEYS[kind];
}

/** Turn the surface detail on or off (Low drops it): off is the stock shader under a program key of its own. */
export function setSurface(mat: THREE.Material, kind: SurfaceKind, on: boolean): void {
  if (on) return applySurface(mat, kind);
  mat.onBeforeCompile = () => {};
  mat.customProgramCacheKey = () => `plain-${kind}`;
}

/**
 * The metal and organic model materials, one definition for the match, the menu scene and the unit sheet (R3D-31), so they
 * cannot drift apart. `detail` is the surface detail of R3D-23 (High); Low gets the plain shaders.
 */
export function modelMaterials(detail = true): { metal: THREE.MeshStandardMaterial; organic: THREE.MeshStandardMaterial } {
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.38 });
  const organic = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.05 });
  setSurface(metal, 'metal', detail);
  setSurface(organic, 'organic', detail);
  return { metal, organic };
}

/** Program cache key of the crystal material (SHB-4), distinct from the metal and organic ones. */
export const CRYSTAL_KEY = 'surface-crystal';
/** How see-through a crystal facet is (SHB-4): slightly. */
export const CRYSTAL_OPACITY = 0.9;
/**
 * How matte the crystal is (SHB-4; owner, 2026-12-05: less shine, so the team colour reads at the game's zoom): a soft,
 * satin roughness, no metalness and a dim share of the sky's reflections. Its glow stays; its highlights are muted.
 */
export const CRYSTAL_ROUGHNESS = 0.62;
export const CRYSTAL_ENV = 0.35;

const glsl = (hex: number): string => {
  const c = new THREE.Color(hex);
  return `vec3( ${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)} )`;
};

/**
 * The crystal glow (SHB-4): each facet gives off its own colour, more where it turns away from the eye (its rim) and the
 * brighter the colour is, so the pale crystal glows from inside and the team-coloured facets most. Pale, unsaturated
 * facets also catch a little teal or violet light, the hue picked by which way the facet faces, so neighbouring facets differ
 * as the crystal turns; saturated (team-coloured) facets keep their own colour, and glow a little more, so ownership reads.
 * The rim light is kept low (owner, 2026-12-05) so the crystal reads matte rather than glassy. Injected after
 * the emissive map, where the shaded `normal` and `vViewPosition` are known.
 */
const CRYSTAL_GLOW = `#include <emissivemap_fragment>
  {
    vec3 cn = normalize( normal );
    float rim = 1.0 - abs( dot( cn, normalize( vViewPosition ) ) );
    float bright = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) );
    float dim = min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) );
    float sat = ( bright - dim ) / max( bright, 0.001 );
    float pale = 1.0 - smoothstep( 0.3, 0.6, sat );
    float hue = 0.5 + 0.5 * sin( dot( cn, vec3( 6.1, 9.7, 4.3 ) ) );
    vec3 facetLight = mix( ${glsl(TEAL)}, ${glsl(VIOLET)}, hue );
    totalEmissiveRadiance += diffuseColor.rgb * ( 0.12 + 0.2 * rim * rim ) * ( 0.5 + 0.5 * bright ) + diffuseColor.rgb * ( 1.0 - pale ) * 0.3;
    totalEmissiveRadiance += facetLight * pale * ( 0.06 + 0.22 * rim * rim ) * bright;
  }`;

/** The crystal shader edit as plain text, so tests can see it without a GL context (SHB-4). */
export const crystalChunk = (): string => CRYSTAL_GLOW;

/**
 * The Shardborn's crystal material (SHB-4), the third style beside metal and organic: faceted (flat-shaded, one normal per
 * facet), satin rather than glossy, a faint inner glow in each facet's own colour, and slightly transparent. Model colours come from the
 * vertex colours as for the other styles, so team paint shows in the brightest facets.
 */
export function crystalMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: CRYSTAL_ROUGHNESS, metalness: 0, envMapIntensity: CRYSTAL_ENV, flatShading: true, transparent: true, opacity: CRYSTAL_OPACITY });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', CRYSTAL_GLOW);
  };
  m.customProgramCacheKey = () => CRYSTAL_KEY;
  return m;
}

import * as THREE from "three";
import { BORDE } from "@/lib/calles";
import { DESPEJE } from "@/lib/despeje";
import {
  foliageUrl,
  pbrUrl,
  type BarkTexture,
  type FoliageTexture,
  type SoilTexture,
} from "./atlas";
import { ALTO_DEL_HORIZONTE_GLSL } from "./horizonte";
import { conSombraLejana } from "./sombraLejana";

/**
 * Materiales del paisaje: follaje, corteza y terreno. Son `MeshStandardMaterial` de three.js (la misma luz, sombras,
 * niebla y reflejos que el resto del visor) con unos retoques en el shader:
 *
 * - Follaje: luz "envolvente" y un poco de luz que atraviesa las hojas a contraluz, normales de copa en las dos caras
 *   (sin invertirlas atrás) y el recorte de las hojas compensado a la distancia (si no, las copas lejanas se vacían).
 * - Árboles: los que quedan pegados a la cámara o justo delante de la casa se desvanecen con un tramado fino, para que un
 *   tronco o una rama no tapen el modelo.
 * - Terreno: el suelo del lote alrededor de la casa, el propio del lugar más allá y la hojarasca bajo los árboles, fundidos
 *   entre sí y sin que se note la repetición de la textura; a lo lejos, el tono del monte; en la costa, la arena mojada.
 */

/* ------------------------------------------------------------------------------------------------ texturas */

const loader = () => new THREE.TextureLoader();
const cache = new Map<string, Promise<THREE.Texture>>();

function load(
  url: string,
  color: boolean,
  repeat: boolean,
  anisotropy: number,
): Promise<THREE.Texture> {
  const key = `${url}|${anisotropy}`;
  let p = cache.get(key);
  if (!p) {
    p = loader()
      .loadAsync(url)
      .then((t) => {
        t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
        t.anisotropy = anisotropy;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.needsUpdate = true;
        return t;
      });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

export const loadFoliage = (name: FoliageTexture, small: boolean) =>
  load(foliageUrl(name, small), true, false, small ? 2 : 4);

export type PBRSet = { map: THREE.Texture; normalMap: THREE.Texture; orm: THREE.Texture };
export const loadPBRSet = (
  name: BarkTexture | SoilTexture,
  small: boolean,
  anisotropy = 4,
): Promise<PBRSet> =>
  Promise.all([
    load(pbrUrl(name, "albedo", small), true, true, anisotropy),
    load(pbrUrl(name, "normal", small), false, true, anisotropy),
    load(pbrUrl(name, "orm", small), false, true, anisotropy),
  ]).then(([map, normalMap, orm]) => ({ map, normalMap, orm }));

/* ------------------------------------------------------------------------------------------------ shaders */

const BAYER = /* glsl */ `
float landscapeBayer( vec2 p ) {
  vec2 q = mod( floor( p ), 4.0 );
  int i = int( q.x + q.y * 4.0 );
  const float m[16] = float[16]( 0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0 );
  return ( m[i] + 0.5 ) / 16.0;
}`;

const num = (v: number) => v.toFixed(3);
/**
 * La misma cuenta que `quedaALaVista`: `casa` es su centro en el espacio de la cámara y su radio (0 = no despejar). `uDespeje` es la
 * casa y `uDespejeMalla`, la malla hecha desde fotos cuando se muestra al lado: cada una abre su propio hueco.
 */
const DESPEJE_GLSL = /* glsl */ `
uniform vec4 uDespeje;
uniform vec4 uDespejeMalla;
float quedaALaVista( vec3 p, vec4 casa ) {
  if ( casa.w <= 0.0 ) return 1.0;
  float lejos = length( casa.xyz ), hacia = dot( p, casa.xyz / lejos );
  float costado = sqrt( max( 0.0, dot( p, p ) - hacia * hacia ) );
  float fuera = smoothstep( ${num(DESPEJE.borde[0])}, ${num(DESPEJE.borde[1])}, costado / ( casa.w * max( hacia, 0.0 ) / lejos + ${num(DESPEJE.aire)} ) );
  float delante = 1.0 - smoothstep( lejos - casa.w * ${num(DESPEJE.hasta[0])}, lejos - casa.w * ${num(DESPEJE.hasta[1])}, hacia );
  return mix( 1.0, fuera, delante );
}
float quedaLibre( vec3 p ) {
  return min( quedaALaVista( p, uDespeje ), quedaALaVista( p, uDespejeMalla ) );
}
// lo que se aparta entero (una casa, una barca): cuenta el punto de su esfera que queda más cerca de la línea de la vista
float quedaEntera( vec3 medio, float radio, vec4 casa ) {
  if ( casa.w <= 0.0 ) return 1.0;
  vec3 hacia = normalize( casa.xyz ), lado = medio - dot( medio, hacia ) * hacia;
  return quedaALaVista( medio - lado * min( 1.0, radio / max( length( lado ), 0.001 ) ), casa );
}
float quedaEntera( vec3 medio, float radio ) {
  return min( quedaEntera( medio, radio, uDespeje ), quedaEntera( medio, radio, uDespejeMalla ) );
}`;
/**
 * Desvanecido tramado de lo que queda a menos de `uFadeNear` metros de la cámara y de lo que se interpone entre la cámara y la
 * casa (`quedaLibre`). En el bosque, que se dibuja en instancias, se abre un hueco píxel por píxel; los árboles que plantó la
 * persona se desvanecen enteros (`vPlanta`), para que no queden puntas de ramas flotando.
 */
const FADE = /* glsl */ `
#include <clipping_planes_fragment>
{
  float queda = 1.0;
  if ( uFadeNear > 0.0 ) queda = smoothstep( uFadeNear * 0.35, uFadeNear, length( vViewPosition ) );
  if ( vPlanta >= 0.0 ) queda = min( queda, vPlanta );
  else queda = min( queda, quedaLibre( - vViewPosition ) );
  if ( queda < landscapeBayer( gl_FragCoord.xy ) ) discard;
}`;
/** La misma cuenta que `quedaDePlanta`. */
const PLANTA_GLSL = /* glsl */ `
float quedaDePlanta( vec3 pie, vec3 eje, vec4 casa ) {
  if ( casa.w <= 0.0 ) return 1.0;
  vec3 hacia = normalize( casa.xyz );
  vec3 a = pie - dot( pie, hacia ) * hacia, b = eje - dot( eje, hacia ) * hacia;
  return quedaALaVista( pie + eje * clamp( - dot( a, b ) / max( dot( b, b ), 0.0001 ), 0.0, 1.0 ), casa );
}`;
/** `uAlto`: alto de la especie (0 = no hace falta despejarla). */
const FADE_PLANTA = /* glsl */ `#include <begin_vertex>
#ifdef USE_INSTANCING
  vPlanta = - 1.0;
#else
  vPlanta = 1.0;
  if ( uPlantados > 0.5 && uAlto > 0.0 ) {
    vec3 pie = modelViewMatrix[ 3 ].xyz, eje = modelViewMatrix[ 1 ].xyz * uAlto;
    vPlanta = min( quedaDePlanta( pie, eje, uDespeje ), quedaDePlanta( pie, eje, uDespejeMalla ) );
  }
#endif`;

export type FadeUniform = { value: number };
/**
 * Lo que comparten todos los materiales de la vegetación para no tapar la vista (ver `FADE`). `plantados`: 0 mientras la persona
 * planta o mueve árboles, para verlos enteros.
 */
export type Despeje = {
  cerca: FadeUniform;
  casa: { value: THREE.Vector4 };
  malla: { value: THREE.Vector4 };
  plantados: FadeUniform;
};

export function patchFade(
  shader: THREE.WebGLProgramParametersWithUniforms,
  despeje: Despeje,
  alto: number,
) {
  shader.uniforms.uFadeNear = despeje.cerca;
  shader.uniforms.uDespeje = despeje.casa;
  shader.uniforms.uDespejeMalla = despeje.malla;
  shader.uniforms.uPlantados = despeje.plantados;
  shader.uniforms.uAlto = { value: alto };
  shader.vertexShader =
    `uniform float uPlantados;\nuniform float uAlto;\nvarying float vPlanta;\n${DESPEJE_GLSL}\n${PLANTA_GLSL}\n${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      FADE_PLANTA,
    );
  shader.fragmentShader =
    `uniform float uFadeNear;\nvarying float vPlanta;\n${DESPEJE_GLSL}\n${BAYER}\n${shader.fragmentShader}`.replace(
      "#include <clipping_planes_fragment>",
      FADE,
    );
}

/** Lo mismo para los cables, sin tramado: cada tramo por su cuenta o, si tiene `dueno`, junto con la barca que lo lleva. */
export function patchHilos(shader: THREE.WebGLProgramParametersWithUniforms, despeje: Despeje) {
  shader.uniforms.uFadeNear = despeje.cerca;
  shader.uniforms.uDespeje = despeje.casa;
  shader.uniforms.uDespejeMalla = despeje.malla;
  shader.vertexShader =
    `attribute vec4 dueno;\nvarying vec3 vVista;\nvarying float vEntero;\n${DESPEJE_GLSL}\n${shader.vertexShader}`.replace(
      "#include <project_vertex>",
      `#include <project_vertex>
vVista = mvPosition.xyz;
vEntero = - 1.0;
if ( uDespeje.w > 0.0 && dueno.w > 0.0 ) vEntero = quedaEntera( ( modelViewMatrix * vec4( dueno.xyz, 1.0 ) ).xyz, dueno.w );`,
    );
  shader.fragmentShader =
    `uniform float uFadeNear;\nvarying vec3 vVista;\nvarying float vEntero;\n${DESPEJE_GLSL}\n${shader.fragmentShader}`.replace(
      "#include <opaque_fragment>",
      `if ( uFadeNear > 0.0 ) diffuseColor.a *= smoothstep( uFadeNear * 0.35, uFadeNear, length( vVista ) );
if ( vEntero >= 0.0 ) diffuseColor.a *= vEntero;
else diffuseColor.a *= quedaLibre( vVista );
// la placa los dibuja siempre de un píxel: de lejos un cable es mucho más fino que eso
diffuseColor.a *= clamp( pow( 32.0 / max( length( vVista ), 1.0 ), 0.9 ), 0.06, 1.0 );
#include <opaque_fragment>`,
    );
}

/** ¿Se está dibujando con varias muestras por píxel? Ver `bordesDeHojas`. */
const variasMuestras = { value: 0 };
/**
 * Con varias muestras por píxel, la transparencia de la hoja decide cuántas tapa (`alphaToCoverage`): los bordes quedan suaves y, de lejos, entre
 * las hojas se ve lo de atrás. Sin ellas (calidad Alta, la captura en 4K) cada píxel es hoja o no es. El mismo material se dibuja de las dos
 * formas, así que se mira en cada pasada.
 */
function bordesDeHojas(gl: THREE.WebGLRenderer) {
  const destino = gl.getRenderTarget();
  variasMuestras.value = (destino ? destino.samples > 0 : gl.getContextAttributes().antialias)
    ? 1
    : 0;
}

/** Follaje: tarjetas con hojas recortadas (atlas con transparencia). `despeje`: compartido por toda la vegetación. */
export function createFoliageMaterial(
  map: THREE.Texture,
  despeje: Despeje,
  o: {
    wrap?: number;
    translucency?: number;
    roughness?: number;
    color?: THREE.ColorRepresentation;
    /** Alto de la especie, si la persona la puede plantar delante de la casa (m). */
    alto?: number;
    /** Cuánto se rellena el follaje a la distancia: una copa no se tiene que vaciar; un pasto, sí. */
    lleno?: number;
    /** Pastos y matas: les llega la sombra de lo que tienen alrededor (ver `sombraLejana.ts`). */
    alPie?: boolean;
  } = {},
) {
  const material = new THREE.MeshStandardMaterial({
    map,
    color: o.color ?? "#ffffff",
    alphaTest: 0.5,
    alphaToCoverage: true,
    // La transparencia de la hoja solo decide cuántas muestras tapa: no se guarda en la imagen. Si se guarda, el borde de las hojas deja ver el
    // fondo de la página a través del visor (three siempre pide un lienzo con transparencia, aunque se le diga que no).
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    side: THREE.DoubleSide,
    roughness: o.roughness ?? 0.82,
    metalness: 0,
    vertexColors: true,
    // las hojas reflejan poco el cielo (si no, el follaje se ve celeste a la distancia)
    envMapIntensity: 0.3,
  });
  const image = map.image as { width?: number; height?: number } | undefined;
  const mapSize = new THREE.Vector2(image?.width ?? 1024, image?.height ?? 1024);
  const wrap = o.wrap ?? 0.5,
    trans = o.translucency ?? 0.32,
    lleno = (o.lleno ?? 0.12).toFixed(3);
  material.onBeforeCompile = (shader) => {
    patchFade(shader, despeje, o.alto ?? 0);
    shader.uniforms.uMapSize = { value: mapSize };
    shader.uniforms.uVariasMuestras = variasMuestras;
    shader.fragmentShader =
      `uniform vec2 uMapSize;\nuniform float uVariasMuestras;\n${shader.fragmentShader}`
        // las normales de copa valen para las dos caras de la tarjeta
        .replace(
          "#include <normal_fragment_begin>",
          THREE.ShaderChunk.normal_fragment_begin.replace("normal *= faceDirection;", ""),
        )
        // a la distancia, el promedio de los mapas reduce la opacidad: se compensa para que la copa no se vacíe
        .replace(
          "#include <alphatest_fragment>",
          /* glsl */ `
        #ifdef USE_MAP
          // El recorte se lee de un nivel de detalle acotado (a lo lejos, el promedio de los mapas convertiría la tarjeta en un
          // cuadrado opaco) y se compensa un poco, para que la copa no se vacíe.
          vec2 mdx = dFdx( vMapUv * uMapSize ), mdy = dFdy( vMapUv * uMapSize );
          float cutLod = min( 3.0, max( 0.0, 0.5 * log2( max( dot( mdx, mdx ), dot( mdy, mdy ) ) ) ) );
          float hoja = textureLod( map, vMapUv, cutLod ).a * opacity * ( 1.0 + ${lleno} * cutLod );
          if ( uVariasMuestras > 0.5 ) {
            // de cerca, el borde neto; de lejos, tan tupida como el promedio
            hoja = clamp( ( hoja - alphaTest ) * mix( 3.0, 1.4, cutLod / 3.0 ) + 0.5, 0.0, 1.0 );
            if ( hoja < 0.13 ) discard;
            diffuseColor.a = hoja;
          } else {
            if ( hoja < alphaTest ) discard;
            diffuseColor.a = 1.0;
          }
        #endif`,
        )
        // De frente al sol, el brillo de cada tarjeta entera blanquea la copa: en un árbol real lo reparten miles de hojas. Y las
        // hojas del otro lado, que se ven por los claros de la copa, no reflejan el cielo (quedaban azules).
        .replace(
          "#include <lights_fragment_end>",
          /* glsl */ `#include <lights_fragment_end>
        // la luz del ambiente también atraviesa la hoja: le llega de los dos lados
        reflectedLight.indirectDiffuse *= ${(1 + trans).toFixed(3)};
        reflectedLight.directSpecular *= 0.3;
        reflectedLight.indirectSpecular *= smoothstep( - 0.1, 0.5, dot( geometryNormal, geometryViewDir ) );`,
        )
        // Luz envolvente y algo de luz que atraviesa las hojas cuando el sol queda detrás. Solo en la parte difusa: el brillo
        // especular sigue con la luz de siempre (si se le suma luz por detrás, se dispara y deja manchas blancas).
        .replace(
          "#include <lights_physical_pars_fragment>",
          THREE.ShaderChunk.lights_physical_pars_fragment.replace(
            "reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );",
            `float wrapNL = saturate( ( dot( geometryNormal, directLight.direction ) + ${wrap.toFixed(3)} ) / ${(1 + wrap).toFixed(3)} );
          float backLit = pow( saturate( dot( geometryViewDir, - directLight.direction ) ), 3.0 );
          vec3 leafIrradiance = directLight.color * ( wrapNL + ${trans.toFixed(3)} * backLit );
          reflectedLight.directDiffuse += leafIrradiance * BRDF_Lambert( material.diffuseContribution ) * ( 1.0 - F );`,
          ),
        );
    if (o.alPie) conSombraLejana(shader, { planta: true });
  };
  material.customProgramCacheKey = () => `follaje-${wrap}-${trans}-${lleno}-${!!o.alPie}`;
  material.onBeforeRender = bordesDeHojas;
  return material;
}

/** Sombra de las tarjetas de follaje: recorta las hojas igual que el material. */
export function createFoliageDepthMaterial(map: THREE.Texture) {
  return new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
}

/** Corteza escaneada (color, relieve, rugosidad y oclusión) con el desvanecido cercano. */
export function createBarkMaterial(
  set: PBRSet,
  despeje: Despeje,
  { color = "#ffffff", alto = 0 }: { color?: THREE.ColorRepresentation; alto?: number } = {},
) {
  const material = new THREE.MeshStandardMaterial({
    map: set.map,
    color,
    normalMap: set.normalMap,
    roughnessMap: set.orm,
    aoMap: set.orm,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    normalScale: new THREE.Vector2(1.2, 1.2),
  });
  material.onBeforeCompile = (shader) => patchFade(shader, despeje, alto);
  material.customProgramCacheKey = () => "corteza";
  // La oclusión ambiental dibuja los objetos con un material propio, sin este desvanecido: una rama que ya no se ve dejaba su
  // mancha oscura sobre la pared. Mientras se despeja la casa, los troncos quedan afuera de esa pasada (ver `renderPipeline`).
  Object.defineProperty(material.userData, "noAO", {
    enumerable: true,
    get: () => despeje.casa.value.w > 0,
  });
  return material;
}

/* ------------------------------------------------------------------------------------------------ terreno */

const TERRAIN_NOISE = /* glsl */ `
varying vec3 vSuelo;
varying vec2 vCampo;
uniform sampler2D uSoilMap;
uniform sampler2D uSoilNormal;
uniform sampler2D uSoilOrm;
uniform sampler2D uMasks;
uniform float uSoilTile;
uniform float uMaskExtent;
uniform float uFarStart;
uniform vec3 uFarColor;
uniform vec3 uMeadowTint;
uniform vec4 uBaseTint;
uniform vec2 uGris;
uniform vec4 uSoilTint;
uniform float uSombra;
#ifdef OTRO_SUELO
uniform sampler2D uLugarMap;
uniform sampler2D uLugarNormal;
uniform sampler2D uLugarOrm;
uniform vec4 uLugarTint;
uniform vec3 uCasa;
#ifdef POR_MANCHAS
uniform float uDonde;
#endif
#endif
#ifdef CON_MAR
uniform float uMar;
#endif
float bordeSombra( vec4 p ) {
  vec2 q = abs( p.xy / p.w - 0.5 );
  return 1.0 - smoothstep( 0.4, 0.495, max( q.x, q.y ) );
}
float terrainHash( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float terrainNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( terrainHash( i ), terrainHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( terrainHash( i + vec2( 0.0, 1.0 ) ), terrainHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float terrainFbm( vec2 p ) {
  return terrainNoise( p ) * 0.55 + terrainNoise( p * 2.07 + 5.3 ) * 0.3 + terrainNoise( p * 4.11 - 2.1 ) * 0.15;
}
const mat2 terrainRot = mat2( 0.8, -0.6, 0.6, 0.8 );
// Lectura sin repetición a la vista: cada zona mira la muestra desde otro punto y se funde con la de al lado (en equipos
// modestos, la repetición común). Las derivadas son las de la UV continua, para que no se note el salto.
#ifdef SUELO_SIMPLE
  #define LEER( t, uv ) texture2D( t, uv )
  #define PREPARAR
#else
  vec2 leeA, leeB, leeX, leeY;
  float leeK;
  void prepararLectura( vec2 uv ) {
    float n = terrainNoise( uv * 0.21 + 3.7 ) * 9.0, i = floor( n );
    leeA = sin( vec2( 3.0, 7.0 ) * i );
    leeB = sin( vec2( 3.0, 7.0 ) * ( i + 1.0 ) );
    leeK = smoothstep( 0.3, 0.7, n - i );
    leeX = dFdx( uv );
    leeY = dFdy( uv );
  }
  vec4 leerSuelto( sampler2D t, vec2 uv ) {
    return mix( textureGrad( t, uv + leeA, leeX, leeY ), textureGrad( t, uv + leeB, leeX, leeY ), leeK );
  }
  #define LEER( t, uv ) leerSuelto( t, uv )
  #define PREPARAR prepararLectura( vMapUv );
#endif
// Pasto de campo y no de cancha (tinte.a = 1): algo menos saturado, con manchones secos y otros más verdes y oscuros.
vec3 entonarSuelo( vec3 c, vec4 tinte, float gris, float mancha ) {
  c *= tinte.rgb;
  c = mix( vec3( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) ), c, ( 1.0 - 0.24 * tinte.a ) * ( 1.0 - gris ) );
  c = mix( c, c * vec3( 1.34, 1.13, 0.6 ), smoothstep( 0.5, 0.8, mancha ) * 0.8 * tinte.a );
  return mix( c, c * vec3( 0.8, 0.9, 0.74 ), ( 1.0 - smoothstep( 0.16, 0.42, mancha ) ) * 0.6 * tinte.a );
}
#ifdef COSTERO
/**
 * Médanos (Punta del Diablo): el pasto ralo lleva sus propios tonos, verde apagado en los bajos y pajizo en lo alto, con el detalle de
 * la foto, y avanza sobre la arena brizna por brizna.
 * "base" y "otro" son las lecturas de los dos suelos y uDonde dice cuál es el pasto; "tupido", cuánto pastizal cerrado hay (0–1), y
 * "desdeElAire", cuánto se lee el suelo desde lejos. Deja en "cual" cuánto se ve del segundo y en "bulto", el alto de las matas.
 */
vec3 sueloDeCosta( vec3 base, vec3 otro, vec2 en, float calle, float tupido, float n1, float n2, float desdeElAire, inout float cual, out float bulto ) {
  vec3 yerba = mix( base, otro, uDonde ), arena = mix( otro, base, uDonde );
  float cubre = mix( 1.0 - cual, cual, uDonde ), hebra = dot( yerba, vec3( 0.2126, 0.7152, 0.0722 ) ) / 0.072;
  float medio = terrainNoise( en * 0.83 + 5.0 ), menudo = terrainNoise( en * 3.7 ), brizna = terrainNoise( en * 17.0 ) * 0.6 + terrainNoise( en * 43.0 ) * 0.4;
  // claros de arena dentro del pasto, más chicos que las manchas del reparto
  cubre *= 1.0 - ( 0.85 - 0.7 * tupido ) * smoothstep( 0.54, 0.9, medio * 0.62 + menudo * 0.38 + 0.42 * ( brizna - 0.5 ) );
  float orilla = 4.0 * cubre * ( 1.0 - cubre );
  cubre = smoothstep( 0.3, 0.7, cubre + orilla * ( 0.3 * ( hebra - 1.0 ) + 0.3 * ( menudo - 0.5 ) + 1.3 * ( brizna - 0.5 ) ) );
  float bajo = smoothstep( 0.34, 0.66, terrainFbm( en * 0.05 + 21.0 ) );
  vec3 verde = mix( vec3( 0.165, 0.17, 0.068 ), vec3( 0.088, 0.115, 0.036 ), bajo );
  float pajizo = clamp( 0.18 + 0.75 * smoothstep( 0.36, 0.72, 0.55 * medio + 0.45 * n1 ) - 0.32 * bajo + 0.3 * ( menudo - 0.5 ), 0.0, 1.0 );
  yerba = mix( verde, vec3( 0.315, 0.25, 0.135 ), pajizo ) * mix( 1.0, clamp( hebra, 0.2, 2.4 ), 0.9 ) * ( 0.78 + 0.44 * brizna );
  // donde el pueblo lo corta y junta agua, césped bien verde
  yerba = mix( yerba, vec3( 0.088, 0.14, 0.032 ) * ( 0.7 + 0.6 * brizna ), 0.75 * smoothstep( 0.55, 0.68, terrainFbm( en * 0.041 + 60.0 ) ) * ( 1.0 - 0.6 * pajizo ) );
  // ladera arriba el pastizal es cerrado: se ve más oscuro y pardo, porque las matas se dan sombra
  yerba *= mix( vec3( 1.0 ), mix( vec3( 0.6, 0.58, 0.52 ), vec3( 0.42, 0.44, 0.38 ), desdeElAire ), tupido );
  // desde el aire el matorral se lee como bultos oscuros, pegados unos a otros
  float mata = terrainNoise( en * 0.29 + 90.0 ) * 0.58 + terrainNoise( en * 0.77 + 12.0 ) * 0.42;
  bulto = smoothstep( 0.42, 0.72, mata ) * tupido * desdeElAire * ( 1.0 - smoothstep( 0.0, 0.3, calle ) );
  yerba = mix( yerba, vec3( 0.036, 0.043, 0.017 ) * ( 0.6 + 0.9 * terrainNoise( en * 2.3 ) ), 0.85 * smoothstep( 0.12, 0.4, bulto ) );
  arena *= mix( vec3( 1.06, 0.815, 0.735 ), vec3( 1.17, 0.92, 0.845 ), n1 ) * ( 0.95 + 0.1 * medio );
  // el viento la peina: vetas largas, apenas más claras o más oscuras
  arena *= 1.0 + 0.13 * ( terrainNoise( vec2( dot( en, vec2( 0.34, - 0.94 ) ) * 0.055, dot( en, vec2( 0.94, 0.34 ) ) * 0.36 ) ) - 0.5 ) + 0.1 * ( terrainNoise( en * 0.24 + 33.0 ) - 0.5 );
  // al costado de la calle y donde termina en la playa, la arena queda apisonada
  arena *= mix( vec3( 1.0 ), vec3( 0.87, 0.85, 0.84 ), smoothstep( 0.02, 0.5, calle + 0.3 * ( medio - 0.5 ) ) );
  cual = mix( 1.0 - cubre, cubre, uDonde );
  return mix( arena, yerba, cubre );
}
/** Dónde hay balasto: en la calzada, con el borde comido por el pasto y la arena; cerca de la playa la arena lo tapa. */
float hayBalasto( vec2 en, float calle, float sobreElMar ) {
  float borde = calle + 0.2 * ( terrainNoise( en * 0.9 + 3.0 ) - 0.5 ) + 0.16 * ( terrainNoise( en * 6.1 ) - 0.5 );
  float seco = smoothstep( 4.2, 6.8, sobreElMar + 3.2 * ( terrainFbm( en * 0.16 + 9.0 ) - 0.5 ) );
  return smoothstep( ${(BORDE - 0.07).toFixed(3)}, ${(BORDE + 0.07).toFixed(3)}, borde ) * seco;
}
/** El asfalto de la avenida: gastado, más claro donde pisan las ruedas, con parches y arena volada en los bordes. */
vec3 asfalto( vec2 en, float calle, float n1, float n2 ) {
  float grano = terrainNoise( en * 9.0 ) * 0.6 + terrainNoise( en * 23.0 ) * 0.4;
  vec3 col = vec3( 0.205, 0.173, 0.15 ) * ( 0.82 + 0.36 * grano ) * ( 0.86 + 0.3 * n2 );
  float huella = 1.0 - smoothstep( 0.04, 0.16, abs( calle - 0.66 ) );
  col *= 1.0 + 0.16 * huella;
  // remiendos más negros, de bordes rectos
  vec2 q = en * mat2( 0.92, 0.39, - 0.39, 0.92 ) / vec2( 5.5, 2.3 );
  col *= 1.0 - 0.34 * step( 0.9, terrainNoise( floor( q ) * 7.31 + 3.0 ) ) * smoothstep( 0.02, 0.06, min( min( fract( q.x ), 1.0 - fract( q.x ) ), min( fract( q.y ), 1.0 - fract( q.y ) ) ) );
  float volada = ( 1.0 - smoothstep( ${BORDE.toFixed(3)}, 0.6, calle ) ) * smoothstep( 0.3, 0.7, n1 + 0.3 * ( grano - 0.5 ) );
  return mix( col, vec3( 0.36, 0.25, 0.18 ), 0.6 * volada );
}
/** El balasto: más claro y parejo en las huellas de los autos, con piedra suelta entre ellas y tierra más oscura en los bordes. */
vec3 balastoDeCalle( vec3 piedra, vec2 en, float calle, float n1, float n2 ) {
  // las huellas se corren un poco de un lado a otro, y en unos tramos se marcan más
  float corre = 0.08 * ( terrainNoise( en * 0.13 + 17.0 ) - 0.5 );
  float al = calle + corre;
  float huella = max( 1.0 - smoothstep( 0.035, 0.085, abs( al - 0.85 ) ), 0.75 * ( 1.0 - smoothstep( 0.03, 0.09, abs( al - 0.55 ) ) ) );
  huella *= 0.55 + 0.45 * smoothstep( 0.3, 0.62, terrainNoise( en * 0.21 + 40.0 ) );
  float media = dot( piedra, vec3( 0.2126, 0.7152, 0.0722 ) );
  piedra = mix( piedra, vec3( 0.52, 0.262, 0.16 ) * ( 0.8 + 0.85 * media ), 0.72 * huella );
  // entre las huellas y contra el borde queda la piedra suelta, y el agua marca la tierra
  float suelta = ( 1.0 - huella ) * smoothstep( 0.35, 0.7, terrainNoise( en * 0.7 + 3.0 ) * 0.6 + terrainNoise( en * 2.9 ) * 0.4 );
  piedra *= 1.0 - 0.2 * suelta;
  piedra = mix( piedra, piedra * vec3( 0.7, 0.66, 0.62 ), 0.7 * ( 1.0 - smoothstep( 0.3, 0.46, calle ) ) );
  piedra *= mix( vec3( 0.86, 0.84, 0.84 ), vec3( 1.08, 1.12, 1.14 ), smoothstep( 0.3, 0.7, n1 ) ) * ( 0.88 + 0.24 * n2 );
  return piedra * ( 0.92 + 0.16 * terrainNoise( en * 2.3 + 8.0 ) );
}
#endif`;

const TERRAIN_MAP = /* glsl */ `
vec2 wxz = vSuelo.xz;
vec2 maskUv = wxz / ( 2.0 * uMaskExtent ) + 0.5;
// más allá de los mapas del suelo mandan los datos de cada vértice (vCampo: monte y pastizal lejanos)
float afuera = smoothstep( 0.82, 0.98, 2.0 * max( abs( maskUv.x - 0.5 ), abs( maskUv.y - 0.5 ) ) );
vec4 masks = texture2D( uMasks, maskUv );
masks.rg *= 1.0 - afuera;
masks.b = mix( masks.b, vCampo.y, afuera );
float n1 = terrainFbm( wxz * 0.09 );
float n2 = terrainFbm( wxz * 0.021 + 7.0 );
#ifdef COSTERO
  masks.a *= 1.0 - afuera;
  float litter = hayBalasto( wxz, masks.a, vSuelo.y - uMar );
  float negro = smoothstep( ${(BORDE - 0.05).toFixed(3)}, ${(BORDE + 0.05).toFixed(3)}, masks.g + 0.1 * ( terrainNoise( wxz * 1.3 + 3.0 ) - 0.5 ) );
#else
  float litter = smoothstep( 0.22, 0.78, masks.g + ( n1 - 0.5 ) * 0.55 );
#endif
float farK = smoothstep( uFarStart - 45.0, uFarStart + 45.0, length( wxz ) ) * vCampo.x;
vec2 soilUv = wxz / uSoilTile;
vec3 terrainCol = vec3( 1.0 );
float lugar = 0.0;
#ifdef OTRO_SUELO
  // el suelo elegido queda alrededor de la casa, con un borde irregular; más allá, el del lugar
  lugar = smoothstep( uCasa.z + 3.0, uCasa.z + 9.0, length( wxz - uCasa.xy ) + ( n1 - 0.5 ) * 11.0 );
  #ifdef POR_MANCHAS
    // detrás de la playa se reparten: el pasto donde hay pastizal y la arena donde no
    float corre = ( n1 - 0.5 ) * 0.9 + ( n2 - 0.5 ) * 0.5;
    #ifdef COSTERO
      // donde no hay nada de pasto, la arena queda limpia
      corre *= smoothstep( 0.0, 0.16, masks.b );
    #endif
    float cubre = smoothstep( 0.12, 0.88, masks.b * 0.95 + corre );
    lugar *= mix( 1.0 - cubre, cubre, uDonde );
  #endif
  // el borde no es un degradé: el pasto avanza sobre la arena en manchas y briznas
  lugar += ( ( terrainNoise( wxz * 1.7 ) - 0.5 ) * 1.1 + ( terrainNoise( wxz * 7.3 ) - 0.5 ) * 0.8 ) * 4.0 * lugar * ( 1.0 - lugar );
  lugar = smoothstep( 0.24, 0.76, lugar );
#endif
#ifdef USE_MAP
  PREPARAR
  float mancha = terrainFbm( wxz * 0.11 + 11.0 ) + ( n2 - 0.5 ) * 0.4;
  // segunda lectura girada y a otra escala: suma variación amplia
  vec3 baseCol = mix( LEER( map, vMapUv ).rgb, texture2D( map, terrainRot * vMapUv * 0.37 + 0.31 ).rgb, 0.3 + 0.3 * n2 );
  #ifdef COSTERO
    // de lejos la foto del suelo se ve repetida: queda su tono medio, y el dibujo lo ponen el relieve y las manchas
    float desdeElAire = smoothstep( 26.0, 100.0, length( vViewPosition ) ), bulto = 0.0;
    baseCol = mix( baseCol, textureLod( map, vMapUv, 16.0 ).rgb, 0.96 * desdeElAire );
    vec3 otroCol = mix( LEER( uLugarMap, vMapUv ).rgb, texture2D( uLugarMap, terrainRot * vMapUv * 0.37 + 0.31 ).rgb, 0.3 + 0.3 * n2 );
    otroCol = mix( otroCol, textureLod( uLugarMap, vMapUv, 16.0 ).rgb, 0.96 * desdeElAire );
    baseCol = sueloDeCosta( baseCol, otroCol, wxz, masks.a, smoothstep( 0.6, 0.85, masks.b ), n1, n2, desdeElAire, lugar, bulto );
  #else
    baseCol = entonarSuelo( baseCol, uBaseTint, uGris.x, mancha );
    #ifdef OTRO_SUELO
      vec3 lugarCol = mix( LEER( uLugarMap, vMapUv ).rgb, texture2D( uLugarMap, terrainRot * vMapUv * 0.37 + 0.31 ).rgb, 0.3 + 0.3 * n2 );
      baseCol = mix( baseCol, entonarSuelo( lugarCol, uLugarTint, uGris.y, mancha ), lugar );
    #endif
  #endif
  vec3 soilCol = texture2D( uSoilMap, soilUv ).rgb;
  soilCol = mix( soilCol, texture2D( uSoilMap, terrainRot * soilUv * 0.41 + 0.17 ).rgb, 0.25 + 0.3 * n1 );
  soilCol = mix( soilCol, vec3( dot( soilCol, vec3( 0.2126, 0.7152, 0.0722 ) ) ), uSoilTint.a );
  soilCol *= uSoilTint.rgb;
  #ifdef COSTERO
    soilCol = mix( balastoDeCalle( soilCol, wxz, masks.a, n1, n2 ), asfalto( wxz, masks.g, n1, n2 ), negro );
  #endif
  terrainCol = mix( baseCol, soilCol, litter );
#endif
// pastizal alto (más seco), variación amplia de tono y sombra de las copas
terrainCol *= mix( vec3( 1.0 ), uMeadowTint, masks.b * ( 0.45 + 0.4 * n1 ) );
terrainCol *= 0.8 + 0.25 * n2;
terrainCol *= 1.0 - uSombra * masks.r;
float mojado = 0.0;
#ifdef CON_MAR
  // arena mojada donde llegan las olas y, debajo del agua, el fondo
  mojado = 1.0 - smoothstep( uMar + 0.2, uMar + 0.78 + ( n1 - 0.5 ) * 0.6, vSuelo.y );
  terrainCol *= mix( vec3( 1.0 ), vec3( 0.46, 0.44, 0.44 ), mojado );
#endif
// a lo lejos: el monte visto desde arriba
vec3 canopy = uFarColor * ( 0.62 + 0.7 * terrainFbm( wxz * 0.14 ) ) * ( 0.8 + 0.4 * n2 );
#ifdef COSTERO
  // el monte de la costa es bajo y cerrado: copas redondas de tamaño parejo, con sombra entre una y otra
  float copa = terrainNoise( wxz * 0.15 + 7.0 ) * 0.62 + terrainNoise( wxz * 0.34 ) * 0.38;
  canopy *= mix( 0.42, 1.25, smoothstep( 0.3, 0.7, copa ) );
#endif
terrainCol = mix( terrainCol, canopy, farK );
diffuseColor.rgb *= terrainCol;`;

type SueloMapas = {
  map: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
  aoMap?: THREE.Texture;
};
/** Tinte de un suelo: color y cuánto varía como pasto de campo (0 = nada, 1 = manchones secos y verdes). */
export type TinteSuelo = { color: THREE.Color; verde: number; gris?: number };

/**
 * Terreno: `base` es el pasto o la arena del lote (los mismos mapas del suelo de siempre, con su repetición en metros),
 * `lugar`, el suelo propio del entorno cuando es otro (rodea al del lote) y `soil`, la hojarasca bajo los árboles.
 * `masks`: sombra de las copas (R), hojarasca (G) y pastizal (B) sobre ±`maskExtent` m.
 */
export function createTerrainMaterial(
  base: SueloMapas,
  lugar: SueloMapas | null,
  soil: PBRSet | null,
  masks: THREE.Texture,
  o: {
    soilTile: number;
    maskExtent: number;
    farStart: number;
    farColor: THREE.Color;
    meadowTint: THREE.Color;
    baseTint: TinteSuelo;
    lugarTint: TinteSuelo;
    /** Los dos suelos se reparten por manchas: 1 = el del lugar va donde hay pastizal, 0 = donde no lo hay. `null`: el del lugar rodea al del lote. */
    manchas?: 0 | 1 | null;
    /** Color de la hojarasca, cuánto se apaga hacia el gris (0–1) y cuánto oscurecen el suelo las copas (0–1). */
    soilTint: THREE.Color;
    soilGris?: number;
    sombra: number;
    /** Centro (x, z) y radio de la casa en el paisaje: hasta ahí, y unos metros más, llega el suelo del lote. */
    casa: THREE.Vector3;
    /** Nivel del mar, si lo hay. */
    mar: number | null;
    /** Equipos modestos: menos lecturas de textura. */
    simple: boolean;
    /**
     * Médanos y calles: los dos suelos (con `manchas`) llevan los tonos de `sueloDeCosta`, y `soil` no es hojarasca sino el balasto de
     * las calles. Necesita el nivel del mar.
     */
    costero?: boolean;
  },
) {
  const material = new THREE.MeshStandardMaterial({
    map: base.map,
    ...(base.normalMap ? { normalMap: base.normalMap } : {}),
    ...(base.roughnessMap ? { roughnessMap: base.roughnessMap } : {}),
    ...(base.aoMap ? { aoMap: base.aoMap } : {}),
    roughness: 1,
    metalness: 0,
  });
  const neutral = soil ?? {
    map: base.map,
    normalMap: base.normalMap ?? base.map,
    orm: base.roughnessMap ?? base.map,
  };
  const tinte = (t: TinteSuelo) => new THREE.Vector4(t.color.r, t.color.g, t.color.b, t.verde);
  const uniforms: Record<string, THREE.IUniform> = {
    uSoilMap: { value: neutral.map },
    uSoilNormal: { value: neutral.normalMap },
    uSoilOrm: { value: neutral.orm },
    uMasks: { value: masks },
    uSoilTile: { value: o.soilTile },
    uMaskExtent: { value: o.maskExtent },
    uFarStart: { value: o.farStart },
    uFarColor: { value: o.farColor },
    uMeadowTint: { value: o.meadowTint },
    uBaseTint: { value: tinte(o.baseTint) },
    uGris: { value: new THREE.Vector2(o.baseTint.gris ?? 0, o.lugarTint.gris ?? 0) },
    uSoilTint: {
      value: new THREE.Vector4(o.soilTint.r, o.soilTint.g, o.soilTint.b, o.soilGris ?? 0),
    },
    uSombra: { value: o.sombra },
  };
  const defines: Record<string, string> = {};
  if (o.simple) defines.SUELO_SIMPLE = "";
  if (lugar) {
    defines.OTRO_SUELO = "";
    uniforms.uLugarMap = { value: lugar.map };
    uniforms.uLugarNormal = { value: lugar.normalMap ?? lugar.map };
    uniforms.uLugarOrm = { value: lugar.roughnessMap ?? lugar.map };
    uniforms.uLugarTint = { value: tinte(o.lugarTint) };
    uniforms.uCasa = { value: o.casa };
    if (o.manchas != null) {
      defines.POR_MANCHAS = "";
      uniforms.uDonde = { value: o.manchas };
      if (o.costero) defines.COSTERO = "";
    }
  }
  if (o.mar !== null) {
    defines.CON_MAR = "";
    uniforms.uMar = { value: o.mar };
  }
  material.defines = { ...material.defines, ...defines };
  material.userData.terrainUniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      `attribute vec2 campo;\nvarying vec3 vSuelo;\nvarying vec2 vCampo;\n${o.costero ? ALTO_DEL_HORIZONTE_GLSL : ""}\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>\nvSuelo = transformed;\nvCampo = campo;${
          // sube igual que el mar, así la orilla lejana no se corta
          o.costero
            ? `\ntransformed.y += haciaElHorizonte( ( modelMatrix * vec4( transformed, 1.0 ) ).xyz );`
            : ""
        }`,
      );
    shader.fragmentShader = `${TERRAIN_NOISE}\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", TERRAIN_MAP)
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `
        float roughnessFactor = roughness, sueloTapado = 1.0;
        #ifdef USE_ROUGHNESSMAP
          // oclusión y aspereza vienen en la misma imagen: se leen juntas (este suelo ya ocupa casi todas las texturas que admite una placa)
          vec2 sueloOR = LEER( roughnessMap, vRoughnessMapUv ).rg;
          #ifdef OTRO_SUELO
            sueloOR = mix( sueloOR, LEER( uLugarOrm, vRoughnessMapUv ).rg, lugar );
          #endif
          sueloOR = mix( sueloOR, texture2D( uSoilOrm, soilUv ).rg, litter );
          #ifdef COSTERO
            sueloOR = mix( sueloOR, vec2( 0.96, 0.94 ), desdeElAire );
          #endif
          sueloTapado = sueloOR.r;
          roughnessFactor *= sueloOR.g;
        #endif
        roughnessFactor = mix( roughnessFactor, 0.24, mojado );`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 mapN = LEER( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
          #ifdef OTRO_SUELO
            mapN = mix( mapN, LEER( uLugarNormal, vNormalMapUv ).xyz * 2.0 - 1.0, lugar );
          #endif
          vec3 soilN = texture2D( uSoilNormal, soilUv ).xyz * 2.0 - 1.0;
          #ifdef COSTERO
            soilN.xy *= 1.0 - 0.75 * negro;
          #endif
          mapN = mix( mapN, soilN, litter );
          mapN.xy *= normalScale * ( 1.0 - farK ) * ( 1.0 - 0.8 * mojado );
          #ifdef COSTERO
            mapN.xy *= 1.0 - desdeElAire;
          #endif
          normal = normalize( tbn * mapN );
          #ifdef COSTERO
          {
            // las matas tienen bulto: un lado queda al sol y el otro, en sombra. La pendiente sale de cómo cambia el alto entre píxeles
            vec3 px = - dFdx( vViewPosition ), py = - dFdy( vViewPosition );
            vec3 r1 = cross( py, normal ), r2 = cross( normal, px );
            // (bien lejos cada copa ocupa menos de un píxel: ahí queda solo su tono)
            float alto = mix( 2.1 * bulto * ( 1.0 - litter ) * smoothstep( 55.0, 130.0, length( vViewPosition ) ), 4.5 * copa, farK ) * ( 1.0 - smoothstep( 260.0, 820.0, length( vViewPosition ) ) ), area = max( abs( dot( px, r1 ) ), 0.00001 );
            vec3 cae = ( dFdx( alto ) * r1 + dFdy( alto ) * r2 ) / area;
            normal = normalize( normal - cae * min( 1.0, 1.4 / max( length( cae ), 0.001 ) ) );
          }
          #endif
        #endif`,
      )
      // El mapa de sombras del sol solo cubre los alrededores de la casa: hacia su borde la sombra se va, en vez de cortarse.
      .replace(
        "#include <lights_fragment_begin>",
        THREE.ShaderChunk.lights_fragment_begin.replace(
          "directionalLightShadow.shadowIntensity,",
          "directionalLightShadow.shadowIntensity * bordeSombra( vDirectionalShadowCoord[ i ] ),",
        ),
      )
      .replace(
        "#include <aomap_fragment>",
        THREE.ShaderChunk.aomap_fragment.replace("texture2D( aoMap, vAoMapUv ).r", "sueloTapado"),
      );
    conSombraLejana(shader, { suelo: true });
  };
  material.customProgramCacheKey = () => `terreno ${Object.keys(defines).join(" ")}`;
  return material;
}

/** Mapas del suelo (sombra, hojarasca, pastizal) como textura. Sin datos, un texel neutro (sin bosque). */
export function masksTexture(data: Uint8Array | null, size: number): THREE.DataTexture {
  const tex = data
    ? new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
    : new THREE.DataTexture(
        new Uint8Array([0, 0, 0, 255]),
        1,
        1,
        THREE.RGBAFormat,
        THREE.UnsignedByteType,
      );
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

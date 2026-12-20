import * as THREE from "three";
import {
  foliageUrl,
  pbrUrl,
  type BarkTexture,
  type FoliageTexture,
  type SoilTexture,
} from "./atlas";

/**
 * Materiales del paisaje: follaje, corteza y terreno. Son `MeshStandardMaterial` de three.js (la misma luz, sombras,
 * niebla y reflejos que el resto del visor) con unos retoques en el shader:
 *
 * - Follaje: luz "envolvente" y un poco de luz que atraviesa las hojas a contraluz, normales de copa en las dos caras
 *   (sin invertirlas atrás) y el recorte de las hojas compensado a la distancia (si no, las copas lejanas se vacían).
 * - Árboles: cerca de la cámara se desvanecen con un tramado fino, para que un tronco o una rama no tapen la vista.
 * - Terreno: pasto (o arena) y hojarasca del bosque que se funden según la sombra de las copas, sin que se note la
 *   repetición de la textura, y a lo lejos el tono del monte.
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

/** Desvanecido tramado de lo que queda a menos de `uFadeNear` metros de la cámara. */
const FADE = /* glsl */ `
#include <clipping_planes_fragment>
if ( uFadeNear > 0.0 ) {
  float camDist = length( vViewPosition );
  if ( camDist < uFadeNear && smoothstep( uFadeNear * 0.35, uFadeNear, camDist ) < landscapeBayer( gl_FragCoord.xy ) ) discard;
}`;

export type FadeUniform = { value: number };

function patchFade(shader: THREE.WebGLProgramParametersWithUniforms, fadeNear: FadeUniform) {
  shader.uniforms.uFadeNear = fadeNear;
  shader.fragmentShader = `uniform float uFadeNear;\n${BAYER}\n${shader.fragmentShader}`.replace(
    "#include <clipping_planes_fragment>",
    FADE,
  );
}

/**
 * Follaje: tarjetas con hojas recortadas (atlas con transparencia). `fadeNear`: compartido por todos los materiales del
 * paisaje (0 = sin desvanecer, por ejemplo en las capturas).
 */
export function createFoliageMaterial(
  map: THREE.Texture,
  fadeNear: FadeUniform,
  o: {
    wrap?: number;
    translucency?: number;
    roughness?: number;
    color?: THREE.ColorRepresentation;
  } = {},
) {
  const material = new THREE.MeshStandardMaterial({
    map,
    color: o.color ?? "#ffffff",
    alphaTest: 0.5,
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
    trans = o.translucency ?? 0.32;
  material.onBeforeCompile = (shader) => {
    patchFade(shader, fadeNear);
    shader.uniforms.uMapSize = { value: mapSize };
    shader.fragmentShader = `uniform vec2 uMapSize;\n${shader.fragmentShader}`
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
          diffuseColor.a = textureLod( map, vMapUv, cutLod ).a * opacity * ( 1.0 + 0.12 * cutLod );
        #endif
        #include <alphatest_fragment>`,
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
  };
  material.customProgramCacheKey = () => `follaje-${wrap}-${trans}`;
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
export function createBarkMaterial(set: PBRSet, fadeNear: FadeUniform) {
  const material = new THREE.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    roughnessMap: set.orm,
    aoMap: set.orm,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    normalScale: new THREE.Vector2(1.2, 1.2),
  });
  material.onBeforeCompile = (shader) => patchFade(shader, fadeNear);
  material.customProgramCacheKey = () => "corteza";
  return material;
}

/* ------------------------------------------------------------------------------------------------ terreno */

const TERRAIN_NOISE = /* glsl */ `
varying vec3 vTerrainWorld;
uniform sampler2D uSoilMap;
uniform sampler2D uSoilNormal;
uniform sampler2D uSoilOrm;
uniform sampler2D uMasks;
uniform float uSoilTile;
uniform float uMaskExtent;
uniform float uForestOuter;
uniform vec3 uFarColor;
uniform vec3 uMeadowTint;
uniform vec3 uBaseTint;
uniform float uGrassVariation;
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
const mat2 terrainRot = mat2( 0.8, -0.6, 0.6, 0.8 );`;

const TERRAIN_MAP = /* glsl */ `
vec2 wxz = vTerrainWorld.xz;
vec4 masks = texture2D( uMasks, wxz / ( 2.0 * uMaskExtent ) + 0.5 );
float n1 = terrainFbm( wxz * 0.09 );
float n2 = terrainFbm( wxz * 0.021 + 7.0 );
float litter = smoothstep( 0.22, 0.78, masks.g + ( n1 - 0.5 ) * 0.55 );
float farK = smoothstep( uForestOuter - 45.0, uForestOuter + 45.0, length( wxz ) );
vec2 soilUv = wxz / uSoilTile;
vec3 terrainCol = vec3( 1.0 );
#ifdef USE_MAP
  vec3 baseCol = texture2D( map, vMapUv ).rgb;
  // segunda lectura girada y a otra escala: se rompe la repetición de la textura
  baseCol = mix( baseCol, texture2D( map, terrainRot * vMapUv * 0.37 + 0.31 ).rgb, 0.3 + 0.3 * n2 ) * uBaseTint;
  // pasto de campo y no de cancha: algo menos saturado, con manchones más secos (amarillentos) y otros más verdes y oscuros
  float luma = dot( baseCol, vec3( 0.2126, 0.7152, 0.0722 ) );
  baseCol = mix( vec3( luma ), baseCol, 1.0 - 0.24 * uGrassVariation );
  float patchN = terrainFbm( wxz * 0.11 + 11.0 ) + ( n2 - 0.5 ) * 0.4;
  baseCol = mix( baseCol, baseCol * vec3( 1.34, 1.13, 0.6 ), smoothstep( 0.5, 0.8, patchN ) * 0.8 * uGrassVariation );
  baseCol = mix( baseCol, baseCol * vec3( 0.8, 0.9, 0.74 ), ( 1.0 - smoothstep( 0.16, 0.42, patchN ) ) * 0.6 * uGrassVariation );
  vec3 soilCol = texture2D( uSoilMap, soilUv ).rgb;
  soilCol = mix( soilCol, texture2D( uSoilMap, terrainRot * soilUv * 0.41 + 0.17 ).rgb, 0.25 + 0.3 * n1 );
  terrainCol = mix( baseCol, soilCol, litter );
#endif
// pastizal alto (más seco) entre el lote y el bosque, variación amplia de tono y sombra de las copas
terrainCol *= mix( vec3( 1.0 ), uMeadowTint, masks.b * ( 0.45 + 0.4 * n1 ) );
terrainCol *= 0.8 + 0.25 * n2;
terrainCol *= 1.0 - 0.42 * masks.r;
// a lo lejos: el monte visto desde arriba
vec3 canopy = uFarColor * ( 0.62 + 0.7 * terrainFbm( wxz * 0.14 ) ) * ( 0.8 + 0.4 * n2 );
terrainCol = mix( terrainCol, canopy, farK );
diffuseColor.rgb *= terrainCol;`;

/**
 * Terreno: `base` es el pasto o la arena del lote (los mismos mapas del suelo de siempre, con su repetición en metros) y
 * `soil`, la hojarasca del bosque. `masks`: sombra de las copas (R), hojarasca (G) y pastizal (B) sobre ±`maskExtent` m.
 */
export function createTerrainMaterial(
  base: {
    map: THREE.Texture;
    normalMap?: THREE.Texture;
    roughnessMap?: THREE.Texture;
    aoMap?: THREE.Texture;
  },
  soil: PBRSet | null,
  masks: THREE.Texture,
  o: {
    soilTile: number;
    maskExtent: number;
    forestOuter: number;
    farColor: THREE.Color;
    meadowTint: THREE.Color;
    baseTint: THREE.Color;
    grassVariation: number;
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
  const uniforms = {
    uSoilMap: { value: neutral.map },
    uSoilNormal: { value: neutral.normalMap },
    uSoilOrm: { value: neutral.orm },
    uMasks: { value: masks },
    uSoilTile: { value: o.soilTile },
    uMaskExtent: { value: o.maskExtent },
    uForestOuter: { value: o.forestOuter },
    uFarColor: { value: o.farColor },
    uMeadowTint: { value: o.meadowTint },
    uBaseTint: { value: o.baseTint },
    uGrassVariation: { value: o.grassVariation },
  };
  material.userData.terrainUniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 vTerrainWorld;\n${shader.vertexShader}`.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nvTerrainWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
    );
    shader.fragmentShader = `${TERRAIN_NOISE}\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", TERRAIN_MAP)
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `
        float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          roughnessFactor *= mix( texture2D( roughnessMap, vRoughnessMapUv ).g, texture2D( uSoilOrm, soilUv ).g, litter );
        #endif`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
          vec3 soilN = texture2D( uSoilNormal, soilUv ).xyz * 2.0 - 1.0;
          mapN = mix( mapN, soilN, litter );
          mapN.xy *= normalScale * ( 1.0 - farK );
          normal = normalize( tbn * mapN );
        #endif`,
      )
      // oclusión: la del pasto o la arena y la de la hojarasca, mezcladas igual que el color
      .replace(
        "#include <aomap_fragment>",
        THREE.ShaderChunk.aomap_fragment.replace(
          "float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;",
          "float ambientOcclusion = ( mix( texture2D( aoMap, vAoMapUv ).r, texture2D( uSoilOrm, soilUv ).r, litter ) - 1.0 ) * aoMapIntensity + 1.0;",
        ),
      );
  };
  material.customProgramCacheKey = () => "terreno";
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

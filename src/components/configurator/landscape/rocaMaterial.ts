import * as THREE from "three";
import { TEXTURE_TILE_M } from "./atlas";
import { patchFade, type Despeje, type PBRSet } from "./materials";

/**
 * Granito de la costa. La piedra no tiene coordenadas de textura: el grano se proyecta desde los tres ejes, en metros, así que todas
 * las rocas tienen la misma escala y ninguna se estira, sea un canto o un macizo de veinte metros. Encima van las manchas de líquenes,
 * la franja oscura y mojada donde llega el mar y la arena que se junta al pie.
 *
 * Los modelos traen por vértice cuánto cielo ve cada punto y cuán metido está en una grieta (ver `tools/paisaje/rocas.py`).
 */

/** Cuánto se apaga hacia el gris la foto de la piedra, que es más ocre que el granito de la costa. */
export const GRIS_GRANITO = 0.44;

const VERTICE = /* glsl */ `
attribute vec2 abierto;
varying vec3 vRocaP;
varying vec3 vRocaN;
varying vec3 vRocaD;`;
const EN_SU_LUGAR = /* glsl */ `
#include <project_vertex>
{
  mat3 bm = mat3( instanceMatrix );
  vRocaP = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
  vRocaN = normalize( bm * ( normal / vec3( dot( bm[0], bm[0] ), dot( bm[1], bm[1] ), dot( bm[2], bm[2] ) ) ) );
  vRocaD = vec3( abierto, vRocaP.y - instanceMatrix[3].y );
}`;

const PARTES = /* glsl */ `
varying vec3 vRocaP;
varying vec3 vRocaN;
varying vec3 vRocaD;
uniform sampler2D uGranito;
uniform sampler2D uGranitoN;
uniform sampler2D uGranitoOrm;
uniform vec3 uArena;
uniform mat3 normalMatrix;
#ifdef CON_MAR
uniform float uMar;
#endif
float rocaHash( vec3 p ) {
  p = fract( p * 0.1031 );
  p += dot( p, p.zyx + 31.32 );
  return fract( ( p.x + p.y ) * p.z );
}
float rocaRuido( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  vec3 u = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( mix( rocaHash( i ), rocaHash( i + vec3( 1, 0, 0 ) ), u.x ), mix( rocaHash( i + vec3( 0, 1, 0 ) ), rocaHash( i + vec3( 1, 1, 0 ) ), u.x ), u.y ),
    mix( mix( rocaHash( i + vec3( 0, 0, 1 ) ), rocaHash( i + vec3( 1, 0, 1 ) ), u.x ), mix( rocaHash( i + vec3( 0, 1, 1 ) ), rocaHash( i + vec3( 1, 1, 1 ) ), u.x ), u.y ),
    u.z
  );
}
float rocaFbm( vec3 p ) {
  return rocaRuido( p ) * 0.54 + rocaRuido( p * 2.17 + 5.1 ) * 0.29 + rocaRuido( p * 4.63 - 3.3 ) * 0.17;
}
vec3 rocaPesos, rocaUV;
vec4 desdeTresLados( sampler2D t, float k ) {
  vec3 q = rocaUV * k;
  return texture2D( t, q.zy ) * rocaPesos.x + texture2D( t, q.xz ) * rocaPesos.y + texture2D( t, q.xy ) * rocaPesos.z;
}`;

const COLOR = /* glsl */ `
vec3 rocaNorte = normalize( vRocaN );
rocaPesos = pow( abs( rocaNorte ), vec3( 4.0 ) );
rocaPesos /= rocaPesos.x + rocaPesos.y + rocaPesos.z;
rocaUV = vRocaP / ${TEXTURE_TILE_M.granito.toFixed(2)};
float mancha = rocaRuido( vRocaP * 0.34 ), veta = rocaFbm( vRocaP * 0.92 + 9.0 ), grano = rocaRuido( vRocaP * 7.3 + 3.0 );
vec3 piedra = desdeTresLados( uGranito, 1.0 ).rgb;
#ifndef ROCA_SIMPLE
  // segunda lectura, más grande: que de lejos no se note la repetición
  piedra = mix( piedra, desdeTresLados( uGranito, 0.23 ).rgb, 0.42 );
#endif
// granito gris apenas rosado: la foto es de una piedra más ocre
piedra = mix( piedra, vec3( dot( piedra, vec3( 0.2126, 0.7152, 0.0722 ) ) ), ${GRIS_GRANITO.toFixed(2)} ) * vec3( 1.24, 1.14, 1.1 );
piedra *= 0.84 + 0.36 * mancha;
piedra = mix( piedra, piedra * vec3( 1.1, 0.98, 0.9 ), smoothstep( 0.45, 0.75, veta ) );
float arriba = smoothstep( 0.1, 0.8, rocaNorte.y );
float secaDesde = - 100.0, mojada = 0.0;
#ifdef CON_MAR
  secaDesde = uMar + 1.5;
  float alcance = uMar + 0.75 + 0.9 * mancha + 0.35 * ( veta - 0.5 );
  mojada = 1.0 - smoothstep( alcance - 0.35, alcance + 0.25, vRocaP.y );
#endif
// líquenes: manchas grises oscuras en lo alto y algunas anaranjadas del lado que más luz recibe
float seca = smoothstep( secaDesde, secaDesde + 0.7, vRocaP.y + 0.5 * veta );
vec3 corrido = vRocaP + 0.5 * vec3( veta, mancha, grano );
float liquen = seca * smoothstep( 0.5, 0.64, rocaFbm( corrido * 1.7 + 3.0 ) + 0.1 * arriba );
piedra = mix( piedra, piedra * vec3( 0.52, 0.53, 0.5 ), 0.7 * liquen );
float naranja = seca * smoothstep( 0.63, 0.7, rocaFbm( corrido * 2.6 + 27.0 ) ) * smoothstep( - 0.35, 0.5, rocaNorte.y ) * smoothstep( 0.4, 0.62, mancha );
piedra = mix( piedra, vec3( 0.36, 0.2, 0.065 ) * ( 0.7 + 0.6 * grano ), 0.55 * naranja );
// arena junta al pie
float pie = 1.0 - smoothstep( 0.02, 0.2 + 0.32 * mancha, vRocaD.z + 0.12 * ( grano - 0.5 ) );
piedra = mix( piedra, uArena * ( 0.8 + 0.3 * grano ), 0.55 * pie * ( 1.0 - mojada ) * smoothstep( 0.0, 0.5, rocaNorte.y + 0.45 ) );
// donde moja el mar: negra y brillante, con un verdín apenas arriba del agua
#ifdef CON_MAR
  float verdin = smoothstep( uMar - 0.3, uMar + 0.1, vRocaP.y ) * ( 1.0 - smoothstep( uMar + 0.35, uMar + 0.85, vRocaP.y + 0.3 * veta ) );
  piedra = mix( piedra, piedra * vec3( 0.42, 0.42, 0.41 ), mojada );
  piedra = mix( piedra, vec3( 0.045, 0.055, 0.026 ), 0.6 * verdin * smoothstep( 0.3, 0.6, grano + 0.3 * veta ) );
#endif
piedra *= mix( 0.5, 1.0, smoothstep( 0.15, 0.95, vRocaD.y ) );
diffuseColor.rgb *= piedra;`;

const NORMAL = /* glsl */ `
#ifndef ROCA_SIMPLE
{
  vec3 q = rocaUV, n = rocaNorte;
  float k = 1.15 * ( 1.0 - 0.55 * mojada );
  vec3 tx = texture2D( uGranitoN, q.zy ).xyz * 2.0 - 1.0, ty = texture2D( uGranitoN, q.xz ).xyz * 2.0 - 1.0, tz = texture2D( uGranitoN, q.xy ).xyz * 2.0 - 1.0;
  rocaNorte = normalize(
    vec3( tx.xy * k + n.zy, n.x ).zyx * rocaPesos.x + vec3( ty.xy * k + n.xz, n.y ).xzy * rocaPesos.y + vec3( tz.xy * k + n.xy, n.z ) * rocaPesos.z
  );
}
#endif
normal = normalize( normalMatrix * rocaNorte );`;

/** La luz del cielo que llega a cada punto: la que calculó la herramienta para el modelo, sin otra textura. */
const OCLUSION = /* glsl */ `
float ambientOcclusion = mix( 0.3, 1.0, smoothstep( 0.08, 0.72, vRocaD.x ) ) * mix( 0.55, 1.0, vRocaD.y );
reflectedLight.indirectDiffuse *= ambientOcclusion;
#if defined( USE_ENVMAP ) && defined( STANDARD )
  reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), ambientOcclusion, material.roughness );
#endif`;

export function createRocaMaterial(
  set: PBRSet,
  despeje: Despeje,
  o: { mar: number | null; arena: THREE.Color; simple: boolean },
) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const uniforms: Record<string, THREE.IUniform> = {
    uGranito: { value: set.map },
    uGranitoN: { value: set.normalMap },
    uGranitoOrm: { value: set.orm },
    uArena: { value: o.arena },
  };
  const defines: Record<string, string> = {};
  if (o.simple) defines.ROCA_SIMPLE = "";
  if (o.mar !== null) {
    defines.CON_MAR = "";
    uniforms.uMar = { value: o.mar };
  }
  material.defines = { ...material.defines, ...defines };
  material.onBeforeCompile = (shader) => {
    patchFade(shader, despeje, 0);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `${VERTICE}\n${shader.vertexShader}`.replace(
      "#include <project_vertex>",
      EN_SU_LUGAR,
    );
    shader.fragmentShader = `${PARTES}\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", COLOR)
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `
        #ifdef ROCA_SIMPLE
          float roughnessFactor = 0.86;
        #else
          float roughnessFactor = clamp( desdeTresLados( uGranitoOrm, 1.0 ).g, 0.55, 1.0 );
        #endif
        roughnessFactor = mix( roughnessFactor, 0.3, mojada );`,
      )
      .replace("#include <normal_fragment_maps>", NORMAL)
      .replace("#include <aomap_fragment>", OCLUSION);
  };
  material.customProgramCacheKey = () => `roca ${Object.keys(defines).join(" ")}`;
  return material;
}

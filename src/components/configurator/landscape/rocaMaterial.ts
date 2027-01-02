import * as THREE from "three";
import { RUMBO_MAR } from "@/lib/costa";
import { AZAR_JUNTAS, JUNTAS, RUMBO_GRIETAS } from "@/lib/granito";
import { TEXTURE_TILE_M } from "./atlas";
import { patchFade, type Despeje, type PBRSet } from "./materials";
import { conSombraLejana } from "./sombraLejana";

/**
 * Granito de la costa. La piedra no tiene coordenadas de textura: el grano se proyecta desde los tres ejes, en metros, así que todas
 * las rocas tienen la misma escala y ninguna se estira, sea un canto o una laja de veinte metros. Encima van las manchas de líquenes,
 * la franja oscura y mojada donde llega el mar, con sus mejillones en Punta del Diablo, y la arena que se junta al pie.
 *
 * Los modelos traen por vértice cuánto cielo ve cada punto y cuán metido está en una grieta (ver `tools/paisaje/rocas.py`).
 *
 * Las lajas de Punta del Diablo (`EN_LOSA`, ver `Granito.tsx`) son una sola malla que sigue el relieve de `src/lib/granito.ts`. Sus
 * grietas se dibujan acá, píxel por píxel, sobre la misma trama de juntas con la que se hizo el relieve: quedan nítidas de cerca sin
 * necesitar una malla más fina. De cerca también aparece el grano grueso del granito: feldespato claro y rosado, y mica negra.
 */

/** Cuánto se apaga hacia el gris la foto de la piedra, que es más ocre que el granito de la costa. */
export const GRIS_GRANITO = 0.44;
/** Las lajas de Punta del Diablo van más hacia el gris pardo. */
const GRIS_LOSA = 0.72;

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

/** Las lajas: `losa` trae el lugar en la trama de las juntas y cuánto asoma la piedra de la arena. */
const VERTICE_LOSA = /* glsl */ `
attribute vec2 abierto;
attribute vec3 losa;
varying vec3 vRocaP;
varying vec3 vRocaN;
varying vec3 vRocaD;
varying vec2 vTrama;`;
const EN_LA_LOSA = /* glsl */ `
#include <project_vertex>
vRocaP = transformed;
vRocaN = normal;
vRocaD = vec3( abierto, losa.z );
vTrama = losa.xy;`;
/** La cuenta de `juntaEn`, con los mismos números al azar. Deja la distancia a la junta, cuán abierta está y hacia dónde queda. */
const GRIETAS = /* glsl */ `
#ifdef EN_LOSA
varying vec2 vTrama;
uniform sampler2D uAzar;
float azarDe( int i, int j, int k ) {
  int n = ( i * 73 + j * 179 + k * 283 ) & 4095;
  return texelFetch( uAzar, ivec2( n & 63, n >> 6 ), 0 ).r;
}
float corte( int i, int fila, float paso ) {
  return ( float( i ) + ${JUNTAS.corrida.toFixed(3)} * ( azarDe( i, fila, 5 ) - 0.5 ) ) * paso;
}
vec4 juntaEn( vec2 q ) {
  const float ANCHO = ${JUNTAS.ancho.toFixed(3)}, LARGO = ${JUNTAS.largo.toFixed(3)};
  int i = int( floor( q.y / ANCHO ) );
  if ( q.y < corte( i, 0, ANCHO ) ) i --;
  else if ( q.y >= corte( i + 1, 0, ANCHO ) ) i ++;
  float corrido = q.x + azarDe( i, 1, 7 ) * LARGO;
  int j = int( floor( corrido / LARGO ) );
  if ( corrido < corte( j, i + 40, LARGO ) ) j --;
  else if ( corrido >= corte( j + 1, i + 40, LARGO ) ) j ++;
  float abajo = q.y - corte( i, 0, ANCHO ), arriba = corte( i + 1, 0, ANCHO ) - q.y;
  float izq = azarDe( j, i, 17 ) < ${JUNTAS.cerradas.toFixed(3)} ? 99.0 : corrido - corte( j, i + 40, LARGO );
  float der = azarDe( j + 1, i, 17 ) < ${JUNTAS.cerradas.toFixed(3)} ? 99.0 : corte( j + 1, i + 40, LARGO ) - corrido;
  float db = min( abajo, arriba ), da = min( izq, der );
  return db < da
    ? vec4( db, 0.5 + 0.5 * azarDe( abajo < arriba ? i : i + 1, int( floor( q.x / 26.0 ) ), 13 ), 0.0, abajo < arriba ? 1.0 : - 1.0 )
    : vec4( da, 0.35 + 0.65 * azarDe( izq < der ? j : j + 1, i, 31 ), izq < der ? 1.0 : - 1.0, 0.0 );
}
vec4 grieta, fina;
float hendija, rajada;
/** Las grietas chicas, entre las grandes: la misma trama, más apretada. No están en toda la piedra: van en manchas, más cerca del agua. */
const float MENUDA = 2.7;
#endif`;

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
}
${GRIETAS}`;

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
#ifdef PARDO
  // granito gris pardo, de un tono que cambia de un lomo a otro
  piedra = mix( piedra, vec3( dot( piedra, vec3( 0.2126, 0.7152, 0.0722 ) ) ), ${GRIS_LOSA.toFixed(2)} ) * mix( vec3( 1.2, 1.05, 0.93 ), vec3( 1.13, 1.07, 1.03 ), rocaRuido( vRocaP * 0.11 + 4.0 ) );
  piedra *= 0.94 + 0.3 * mancha;
  piedra = mix( piedra, piedra * vec3( 1.07, 0.99, 0.88 ), smoothstep( 0.45, 0.75, veta ) );
  {
    // el agua de lluvia deja chorreaduras oscuras en las caras paradas
    float parada = 1.0 - smoothstep( 0.35, 0.8, rocaNorte.y );
    float baja = rocaRuido( vec3( vRocaP.x * 1.9, vRocaP.y * 0.16, vRocaP.z * 1.9 ) ) * 0.65 + rocaRuido( vec3( vRocaP.x * 5.3, vRocaP.y * 0.3, vRocaP.z * 5.3 ) ) * 0.35;
    piedra *= 1.0 - 0.5 * parada * smoothstep( 0.46, 0.68, baja );
  }
#else
  // granito gris apenas rosado: la foto es de una piedra más ocre
  piedra = mix( piedra, vec3( dot( piedra, vec3( 0.2126, 0.7152, 0.0722 ) ) ), ${GRIS_GRANITO.toFixed(2)} ) * vec3( 1.24, 1.14, 1.1 );
  piedra *= 0.84 + 0.36 * mancha;
  piedra = mix( piedra, piedra * vec3( 1.1, 0.98, 0.9 ), smoothstep( 0.45, 0.75, veta ) );
#endif
float arriba = smoothstep( 0.1, 0.8, rocaNorte.y );
float secaDesde = - 100.0, mojada = 0.0, mejillones = 0.0;
#ifdef CON_MAR
  secaDesde = uMar + 1.5;
  float alcance = uMar + 0.75 + 0.9 * mancha + 0.35 * ( veta - 0.5 );
  mojada = 1.0 - smoothstep( alcance - 0.35, alcance + 0.25, vRocaP.y );
#endif
// líquenes: manchas grises oscuras en lo alto y algunas anaranjadas del lado que más luz recibe
float seca = smoothstep( secaDesde, secaDesde + 0.7, vRocaP.y + 0.5 * veta );
vec3 corrido = vRocaP + 0.5 * vec3( veta, mancha, grano );
float liquen = seca * smoothstep( 0.5, 0.64, rocaFbm( corrido * 1.7 + 3.0 ) + 0.1 * arriba );
#ifdef PARDO
  // arriba el sol y la lluvia la dejaron clara; los líquenes apenas la manchan
  piedra *= mix( vec3( 1.0 ), vec3( 1.42, 1.37, 1.28 ), seca * arriba );
  piedra = mix( piedra, piedra * vec3( 0.68, 0.68, 0.65 ), 0.5 * liquen );
  #ifdef CON_MAR
    // entre la franja negra y la piedra seca, el óxido: una banda anaranjada, más ancha en unas partes que en otras
    float desdeElMar = vRocaP.y - uMar + 1.1 * ( mancha - 0.5 ) + 0.7 * ( veta - 0.5 );
    float oxido = smoothstep( 0.8, 1.3, desdeElMar ) * ( 1.0 - smoothstep( 1.7, 3.7, desdeElMar ) );
    piedra = mix( piedra, piedra * vec3( 0.98, 0.74, 0.53 ), ( 0.55 + 0.35 * smoothstep( 0.4, 0.65, veta ) ) * oxido );
  #endif
#else
  piedra = mix( piedra, piedra * vec3( 0.52, 0.53, 0.5 ), 0.7 * liquen );
#endif
float naranja = seca * smoothstep( 0.63, 0.7, rocaFbm( corrido * 2.6 + 27.0 ) ) * smoothstep( - 0.35, 0.5, rocaNorte.y ) * smoothstep( 0.4, 0.62, mancha );
piedra = mix( piedra, vec3( 0.36, 0.2, 0.065 ) * ( 0.7 + 0.6 * grano ), 0.55 * naranja );
// arena junta al pie
float pie = 1.0 - smoothstep( 0.02, 0.2 + 0.32 * mancha, vRocaD.z + 0.12 * ( grano - 0.5 ) );
piedra = mix( piedra, uArena * ( 0.8 + 0.3 * grano ), 0.55 * pie * ( 1.0 - mojada ) * smoothstep( 0.0, 0.5, rocaNorte.y + 0.45 ) );
#ifdef EN_LOSA
  // y una capa finita justo donde la laja sale de la arena: el encuentro no queda cortado con tijera
  float alRas = ( 1.0 - smoothstep( 0.0, 0.05 + 0.12 * mancha, vRocaD.z + 0.09 * ( grano - 0.5 ) ) ) * smoothstep( 0.1, 0.6, rocaNorte.y );
#endif
// donde moja el mar: negra y brillante, con un verdín apenas arriba del agua
#ifdef CON_MAR
  float verdin = smoothstep( uMar - 0.3, uMar + 0.1, vRocaP.y ) * ( 1.0 - smoothstep( uMar + 0.35, uMar + 0.85, vRocaP.y + 0.3 * veta ) );
  piedra = mix( piedra, piedra * vec3( 0.42, 0.42, 0.41 ), mojada );
  piedra = mix( piedra, vec3( 0.045, 0.055, 0.026 ), 0.6 * verdin * smoothstep( 0.3, 0.6, grano + 0.3 * veta ) );
#ifdef PARDO
  // mejillones: una franja negra y apretada en la línea del agua, más rala arriba, donde se mezcla con algas verdes y se ve la piedra
  float hastaDonde = uMar + 0.34 + 0.62 * mancha + 0.5 * ( veta - 0.5 );
  mejillones = 1.0 - smoothstep( hastaDonde - 0.3, hastaDonde + 0.12, vRocaP.y + 0.5 * ( grano - 0.5 ) );
  float algas = smoothstep( hastaDonde - 0.35, hastaDonde + 0.05, vRocaP.y ) * ( 1.0 - smoothstep( hastaDonde + 0.1, hastaDonde + 0.42, vRocaP.y ) );
  algas *= smoothstep( 0.55, 0.7, rocaFbm( vRocaP * vec3( 1.9, 1.1, 1.9 ) + 31.0 ) + 0.06 * rocaNorte.y );
  piedra = mix( piedra, vec3( 0.075, 0.1, 0.02 ) * ( 0.5 + 0.9 * grano ), 0.62 * algas );
  if ( mejillones > 0.0 ) {
    float valvas = 0.5;
    #ifndef ROCA_SIMPLE
      // de cerca se ve cada valva; de lejos, una costra pareja
      float cerca = 1.0 - smoothstep( 5.0, 16.0, length( vViewPosition ) );
      valvas = mix( 0.5, rocaRuido( vRocaP * 34.0 ) * 0.62 + rocaRuido( vRocaP * vec3( 71.0, 53.0, 71.0 ) + 11.0 ) * 0.38, cerca );
    #endif
    vec3 costra = mix( vec3( 0.006, 0.006, 0.008 ), vec3( 0.032, 0.033, 0.043 ), smoothstep( 0.3, 0.7, valvas ) );
    costra = mix( costra, uArena * 0.34, 0.5 * smoothstep( 0.62, 0.8, rocaFbm( vRocaP * 2.1 + 60.0 ) + 0.16 * rocaNorte.y ) );
    piedra = mix( piedra, costra, 0.95 * mejillones );
  }
#endif
#endif
#ifdef EN_LOSA
  piedra = mix( piedra, uArena * mix( 0.95, 0.6, mojada ) * ( 0.86 + 0.24 * grano ), 0.9 * alRas );
#endif
#ifdef EN_LOSA
{
  // grietas: un trazo oscuro y angosto, con arena o tierra adentro en las que quedan lejos del agua
  grieta = juntaEn( vTrama + 0.09 * vec2( veta - 0.5, grano - 0.5 ) );
  float ancho = 0.05 + 0.13 * grieta.y;
  float nitidez = max( fwidth( vTrama.x ) + fwidth( vTrama.y ), 0.012 );
  hendija = ( 1.0 - smoothstep( ancho, ancho + nitidez + 0.05, grieta.x ) ) * min( 1.0, 2.2 * ancho / nitidez ) * smoothstep( 0.08, 0.45, vRocaD.z );
  piedra *= 1.0 - 0.46 * grieta.y * ( 1.0 - smoothstep( 0.0, 0.44, grieta.x ) );
  piedra = mix( piedra, mix( vec3( 0.03, 0.027, 0.022 ), uArena * 0.42, seca * smoothstep( 0.4, 0.62, mancha ) ), 0.86 * hendija );
  fina = vec4( 9.0, 0.0, 0.0, 0.0 );
  rajada = 0.0;
  #ifndef ROCA_SIMPLE
    rajada = smoothstep( 0.3, 0.5, rocaRuido( vRocaP * 0.06 + 50.0 ) + 0.24 * ( 1.0 - seca ) );
    if ( rajada > 0.0 ) {
      fina = juntaEn( vTrama * MENUDA + vec2( 31.0, 17.0 ) + 2.6 * vec2( mancha - 0.5, veta - 0.5 ) );
      fina.x /= MENUDA;
      // muchas se pierden a mitad de camino
      rajada *= smoothstep( 0.24, 0.46, rocaRuido( vRocaP * 0.55 + 80.0 ) + 0.3 * ( fina.y - 0.6 ) );
      float trazo = 0.025 + 0.06 * fina.y;
      piedra *= 1.0 - 0.3 * rajada * ( 1.0 - smoothstep( 0.0, 0.3, fina.x ) );
      piedra *= 1.0 - 0.8 * rajada * ( 1.0 - smoothstep( trazo, trazo + nitidez + 0.02, fina.x ) ) * min( 1.0, 2.6 * trazo / nitidez );
    }
  #endif
}
#endif
#ifndef ROCA_SIMPLE
{
  // grano grueso, solo de cerca: cristales claros y rosados de feldespato y pintas negras de mica
  float cerca = 1.0 - smoothstep( 2.0, 11.0, length( vViewPosition ) );
  if ( cerca > 0.0 ) {
    float cristal = rocaRuido( vRocaP * 74.0 ), mica = rocaRuido( vRocaP * 121.0 + 40.0 );
    piedra *= 1.0 + cerca * ( 0.42 * smoothstep( 0.6, 0.78, cristal ) - 0.12 );
    piedra = mix( piedra, piedra * vec3( 1.12, 0.97, 0.88 ), cerca * smoothstep( 0.5, 0.7, rocaRuido( vRocaP * 47.0 + 9.0 ) ) );
    piedra *= 1.0 - 0.62 * cerca * smoothstep( 0.72, 0.84, mica );
  }
}
#endif
piedra *= mix( 0.5, 1.0, smoothstep( 0.15, 0.95, vRocaD.y ) );
diffuseColor.rgb *= piedra;`;

const COS = Math.cos(RUMBO_GRIETAS),
  SEN = Math.sin(RUMBO_GRIETAS);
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
#if defined( CON_MAR ) && defined( PARDO ) && ! defined( ROCA_SIMPLE )
if ( mejillones > 0.0 ) {
  // cada valva mira para un lado
  float cerca = mejillones * ( 1.0 - smoothstep( 4.0, 14.0, length( vViewPosition ) ) );
  if ( cerca > 0.0 ) {
    vec3 q = vRocaP * 34.0;
    rocaNorte = normalize( rocaNorte + 0.8 * cerca * ( vec3( rocaRuido( q + 3.0 ), rocaRuido( q + 41.0 ), rocaRuido( q + 87.0 ) ) - 0.5 ) );
  }
}
#endif
#ifdef EN_LOSA
{
  // el canto de la grieta: la piedra se vuelca hacia adentro en los últimos centímetros
  vec2 haciaAfuera = vec2( grieta.z * ${COS.toFixed(4)} - grieta.w * ${SEN.toFixed(4)}, grieta.z * ${SEN.toFixed(4)} + grieta.w * ${COS.toFixed(4)} );
  vec3 borde = vec3( haciaAfuera.x * ${RUMBO_MAR.x.toFixed(4)} - haciaAfuera.y * ${RUMBO_MAR.z.toFixed(4)}, 0.0, haciaAfuera.x * ${RUMBO_MAR.z.toFixed(4)} + haciaAfuera.y * ${RUMBO_MAR.x.toFixed(4)} );
  float vuelca = grieta.y * exp( - grieta.x / 0.2 ) * ( 1.0 - smoothstep( 70.0, 240.0, length( vViewPosition ) ) );
  rocaNorte = normalize( rocaNorte - borde * 1.1 * vuelca );
  #ifndef ROCA_SIMPLE
  if ( rajada > 0.0 ) {
    // los bloques chicos quedaron con el lomo redondeado
    vec2 alLado = vec2( fina.z * ${COS.toFixed(4)} - fina.w * ${SEN.toFixed(4)}, fina.z * ${SEN.toFixed(4)} + fina.w * ${COS.toFixed(4)} );
    vec3 canto = vec3( alLado.x * ${RUMBO_MAR.x.toFixed(4)} - alLado.y * ${RUMBO_MAR.z.toFixed(4)}, 0.0, alLado.x * ${RUMBO_MAR.z.toFixed(4)} + alLado.y * ${RUMBO_MAR.x.toFixed(4)} );
    rocaNorte = normalize( rocaNorte - canto * 0.8 * rajada * exp( - fina.x / 0.26 ) * ( 1.0 - smoothstep( 90.0, 300.0, length( vViewPosition ) ) ) );
  }
  #endif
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

let tablaDeJuntas: THREE.DataTexture | null = null;
/** La tabla de números al azar de `granito.ts`, para leerla desde el shader. */
function azarDeJuntas(): THREE.DataTexture {
  if (!tablaDeJuntas) {
    tablaDeJuntas = new THREE.DataTexture(
      AZAR_JUNTAS,
      64,
      64,
      THREE.RedFormat,
      THREE.UnsignedByteType,
    );
    tablaDeJuntas.needsUpdate = true;
  }
  return tablaDeJuntas;
}

/** `losa`: para la malla de lajas de `Granito.tsx`; si no, para las piedras que se dibujan en instancias. */
export function createRocaMaterial(
  set: PBRSet,
  despeje: Despeje,
  o: {
    mar: number | null;
    arena: THREE.Color;
    simple: boolean;
    losa?: boolean;
    /** Tono gris pardo, con chorreaduras: el del granito de Punta del Diablo. */
    pardo?: boolean;
  },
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
  if (o.pardo) defines.PARDO = "";
  if (o.mar !== null) {
    defines.CON_MAR = "";
    uniforms.uMar = { value: o.mar };
  }
  if (o.losa) {
    defines.EN_LOSA = "";
    uniforms.uAzar = { value: azarDeJuntas() };
  }
  material.defines = { ...material.defines, ...defines };
  material.onBeforeCompile = (shader) => {
    // las lajas son parte del terreno: no se apartan de delante de la cámara
    if (!o.losa) patchFade(shader, despeje, 0);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `${o.losa ? VERTICE_LOSA : VERTICE}\n${shader.vertexShader}`.replace(
      "#include <project_vertex>",
      o.losa ? EN_LA_LOSA : EN_SU_LUGAR,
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
        roughnessFactor = mix( mix( roughnessFactor, 0.42, mojada ), 0.64, mejillones );`,
      )
      .replace("#include <normal_fragment_maps>", NORMAL)
      .replace("#include <aomap_fragment>", OCLUSION);
    conSombraLejana(shader);
  };
  material.customProgramCacheKey = () => `roca ${Object.keys(defines).join(" ")}`;
  return material;
}

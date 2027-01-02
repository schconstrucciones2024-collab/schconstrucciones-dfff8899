import * as THREE from "three";
import type { Escenario } from "@/config/escenarios";
import { RUMBO_MAR } from "@/lib/costa";
import { OLA, PIE, type PieDePiedra } from "@/lib/olas";
import { uniformsDelCielo } from "../cieloUniforms";
import { ALTO_DEL_HORIZONTE_GLSL } from "./horizonte";
import { MAR_CIELO_GLSL, conLuzDeMar, marReflejo } from "./marComun";

/**
 * Material del mar abierto. Cada ola llega cuando dice la malla (`onda`, ver `src/lib/olas.ts`): levanta el agua, se empina donde hay
 * poco fondo, rompe y deja una estela de espuma que se deshace; después sube por la arena y vuelve. Contra la piedra, la espuma bulle
 * con cada golpe.
 */

const N = (v: number) => v.toFixed(4);

/** La ola en un punto; la usan el vértice (que sube y baja) y el píxel (normal, color y espuma). */
const OLA_GLSL = /* glsl */ `
#define PERIODO ${N(OLA.periodo)}
#define ALTO_OLA ${N(OLA.alto)}
uniform float uTiempo;
float azar1( float p ) { p = fract( p * 0.1031 ); p *= p + 33.33; p *= p + p; return fract( p ); }
float ruido1( float x ) { float i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f ); return mix( azar1( i ), azar1( i + 1.0 ), f ); }
// cada ola es más alta o más baja que una común, y tampoco es pareja a lo largo de la costa
float porteDeOla( float cual, float lado ) {
  float q = azar1( cual * 1.37 + 5.1 );
  return 0.5 + 0.45 * q + 0.8 * ( ruido1( lado * 0.021 + q * 83.0 ) - 0.42 );
}
struct Ola {
  float u;     // 0 en la cresta; crece hacia atrás hasta 1, que es la cresta que viene
  float valle; // dónde está el punto más bajo
  float cual;  // número de ola
  float alto;  // m
  float rota;  // 0–1
  float h;     // 0–1, forma
  float dh;    // cómo cambia la forma con u
};
Ola olaEn( float fase, float hondo, float fuerza, float lado ) {
  Ola o;
  float bajo = 1.0 - smoothstep( 1.2, 6.5, hondo );
  o.valle = mix( 0.5, 0.78, bajo );
  o.u = fract( fase );
  float ante = step( o.valle, o.u );
  o.cual = floor( fase ) + ante;
  float llega = ALTO_OLA * porteDeOla( o.cual, lado ) * fuerza * ( 1.0 + 0.4 * bajo );
  // con poca agua no puede ser más alta: ahí se rompe
  float tope = 0.6 * max( hondo, 0.0 ) + 0.06;
  o.alto = min( llega, tope );
  o.rota = smoothstep( 0.92, 1.4, llega / tope );
  float q = mix( o.u / o.valle, ( 1.0 - o.u ) / ( 1.0 - o.valle ), ante );
  float filo = mix( 1.2, 2.6, bajo ), c = max( 0.5 + 0.5 * cos( PI * q ), 0.0001 );
  o.h = pow( c, filo );
  o.dh = - filo * pow( c, filo - 1.0 ) * 0.5 * PI * sin( PI * q ) * mix( 1.0 / o.valle, - 1.0 / ( 1.0 - o.valle ), ante );
  return o;
}`;

const VERTICE = /* glsl */ `
attribute vec4 mar;
attribute vec4 onda;
attribute float alza;
varying vec4 vMar;
varying vec4 vOnda;
varying vec3 vMarLocal;
varying vec3 vMarMundo;
${ALTO_DEL_HORIZONTE_GLSL}
${OLA_GLSL}`;

const CABECERA = /* glsl */ `
varying vec4 vMar;      // metros mar adentro, lugar a lo largo de la costa, profundidad y cuánta roca hay en la orilla
varying vec4 vOnda;     // cuándo llega cada ola (s), con cuánta fuerza y cuántas entran por metro (x, z del paisaje)
varying vec3 vMarLocal;
varying vec3 vMarMundo;
uniform vec3 uSomera;
uniform vec3 uHonda;
uniform vec3 uTurbia;
uniform float uOlas;
uniform sampler2D uAgua;
uniform sampler2D uPie;
uniform vec4 uPieEn;
uniform mat4 uMarGiro;
${OLA_GLSL}
${MAR_CIELO_GLSL}
const mat2 CRUZADA = mat2( 0.788, 0.616, - 0.616, 0.788 );`;

const COLOR = /* glsl */ `
float off = vMar.x, lado = vMar.y, hondo = vMar.z, fuerza = vOnda.y;
vec2 aca = vMarLocal.xz;
float lejos = length( vViewPosition );
float porMetro = max( length( vOnda.zw ), 0.004 );
Ola ola = olaEn( ( uTiempo - vOnda.x ) / PERIODO, hondo, fuerza, lado );
float grandes = texture2D( uAgua, aca / 210.0 ).a;
vec2 deriva = vec2( 0.011, - 0.007 ) * uTiempo;
vec4 fina = texture2D( uAgua, aca / 6.3 + deriva );
#ifdef SIMPLE
float trama = smoothstep( 0.05, 0.95, mix( fina.r, texture2D( uAgua, aca / 31.0 ).r, 0.65 * smoothstep( 20.0, 120.0, lejos ) ) );
float media = grandes;
#else
vec4 gruesa = texture2D( uAgua, CRUZADA * aca / 17.0 + 0.4 * deriva );
// de lejos se lee el encaje grande, que es el que se ve en las tomas aéreas
vec4 ancha = texture2D( uAgua, aca / 47.0 + 0.16 * deriva + 0.05 * ( gruesa.gb - 0.5 ) );
float trama = mix( 0.56 * fina.r + 0.44 * gruesa.r, 0.16 * fina.r + 0.38 * gruesa.r + 0.46 * ancha.r, smoothstep( 15.0, 110.0, lejos ) );
trama = smoothstep( 0.16, 0.84, trama );
float media = mix( gruesa.a, ancha.a, 0.5 );
#endif

// la ola que vuelca: un labio que va por delante de la cresta y, detrás, la estela que se deshace
float viene = step( ola.valle, ola.u );
float labio = 0.7 + 3.0 * texture2D( uAgua, vec2( lado / 17.0, ola.cual * 0.37 ) ).a;
float rolo = viene * ( 1.0 - smoothstep( labio - 0.55, labio + 0.2, ( 1.0 - ola.u ) / porMetro ) );
float detras = ola.u / porMetro;
float estela = ( 1.0 - viene ) * ( 0.5 * exp( - detras / 2.6 ) + 0.5 * exp( - detras / 12.0 ) ) * ( 1.0 - smoothstep( ola.valle - 0.12, ola.valle, ola.u ) );

// espuma vieja que queda flotando donde rompen casi todas
float zona = smoothstep( 0.7, 1.5, 1.25 * ALTO_OLA * fuerza / ( 0.6 * max( hondo, 0.0 ) + 0.06 ) );
// frente a las rocas el agua es honda enseguida: el encaje queda contra la piedra y mar adentro se ve el agua oscura
float abierta = vMar.w * smoothstep( 8.0, 44.0, off );
float vieja = zona * ( 0.07 + 0.36 * smoothstep( 0.34, 0.68, media ) ) * ( 1.0 - 0.96 * abierta );
estela *= 1.0 - 0.88 * abierta;
// ahí tampoco hay rompientes largas: la ola llega entera hasta la piedra
float rompe = ola.rota * max( rolo * ( 1.0 - 0.9 * abierta ), estela );

// contra la piedra bulle, más con cada golpe
vec2 st = vec2( aca.x * ${N(RUMBO_MAR.x)} + aca.y * ${N(RUMBO_MAR.z)}, - aca.x * ${N(RUMBO_MAR.z)} + aca.y * ${N(RUMBO_MAR.x)} );
vec2 enPie = vec2( ( st.y - uPieEn.y ) / uPieEn.w, ( st.x - uPieEn.x ) / uPieEn.z );
float piedra = ${N(PIE.hasta)};
if ( enPie.x > 0.0 && enPie.x < 1.0 && enPie.y > 0.0 && enPie.y < 1.0 ) piedra *= texture2D( uPie, enPie ).r;
float bate = fuerza * ( 0.4 + 0.6 * exp( - 4.0 * ola.u ) * porteDeOla( ola.cual, lado ) );
float contra = 1.0 - smoothstep( 0.2, 0.8 + 3.6 * bate + 9.0 * bate * fuerza * smoothstep( 0.3, 0.7, media ), piedra );
// el encaje que la corriente se lleva mar adentro
contra = max( contra, 0.56 * bate * ( 1.0 - smoothstep( 2.0, 8.0 + 20.0 * fuerza, piedra ) ) * smoothstep( 0.34, 0.64, 0.6 * media + 0.4 * grandes ) );

// el agua que sube por la arena después de cada ola, y vuelve
float tierra = max( - off, 0.0 );
float faseOrilla = ( uTiempo - vOnda.x + tierra / ${N(OLA.resaca)} ) / PERIODO;
float uo = fract( faseOrilla );
float va = uo < 0.36 ? 1.0 - pow( 1.0 - uo / 0.36, 2.0 ) : 1.0 - pow( ( uo - 0.36 ) / 0.64, 2.0 );
float sube = fuerza * ( 1.6 + 5.4 * porteDeOla( floor( faseOrilla ), lado ) );
float desde = off + sube * va - 1.7 * ( texture2D( uAgua, vec2( lado / 23.0, 0.31 ) ).a - 0.5 ) - 0.7 * ( texture2D( uAgua, aca / 9.0 ).a - 0.5 ) - 0.16 * ( trama - 0.5 );
float subiendo = 1.0 - smoothstep( 0.3, 0.52, uo );
float orla = max( 1.0 - smoothstep( 0.1, mix( 0.55, 1.7, subiendo ), desde ), ( 1.0 - smoothstep( 0.6, 5.0, desde ) ) * mix( 0.2, 0.5, subiendo ) ) * ( 1.0 - smoothstep( 1.0, 5.0, off ) );

float hay = 1.0 - ( 1.0 - rompe ) * ( 1.0 - vieja ) * ( 1.0 - min( contra, 1.0 ) ) * ( 1.0 - orla );
float ancho = mix( 0.08, 0.3, smoothstep( 60.0, 420.0, lejos ) );
// espuma cerrada y, alrededor, el velo fino que deja al deshacerse
float cerrada = smoothstep( 1.0 - ancho - hay, 1.0 + ancho - hay, trama );
float velo = smoothstep( 0.9 - ancho - 1.3 * hay, 1.05 + ancho - 1.3 * hay, trama );
float espuma = ( 0.62 * cerrada + 0.38 * velo ) * smoothstep( 0.0, 0.1, hay );
#ifndef SIMPLE
float burbuja = mix( 1.0, 0.74 + 0.4 * texture2D( uAgua, aca / 1.7 ).r, 1.0 - smoothstep( 6.0, 30.0, lejos ) );
#else
float burbuja = 1.0;
#endif

// color del agua: arena en suspensión en la orilla, oliva con poco fondo y azul tinta mar adentro
vec3 agua = mix( uHonda, uSomera, exp( - max( hondo, 0.0 ) * 0.42 ) );
agua = mix( agua, uTurbia, 0.6 * exp( - max( hondo, 0.0 ) * 0.9 ) * ( 0.6 + 0.8 * media ) );
// las plumas de arena que el oleaje arranca del fondo y estira mar adentro
float pluma = smoothstep( 0.44, 0.66, 0.65 * grandes + 0.35 * media ) * exp( - max( off, 0.0 ) / 70.0 );
agua = mix( agua, mix( uSomera, uTurbia, 0.5 ), 0.5 * pluma );
agua *= 0.8 + 0.4 * grandes;
// donde la ola se afina, arriba, la luz la atraviesa
agua += uSomera * 0.3 * smoothstep( 0.35, 1.0, ola.h ) * smoothstep( 0.3, 0.9, ola.alto ) * smoothstep( 5.0, 1.6, hondo );
diffuseColor.rgb = mix( agua, vec3( 0.6, 0.63, 0.63 ) * ( 0.76 + 0.24 * trama ) * burbuja, espuma );
diffuseColor.a = smoothstep( 0.0, 0.28, desde ) * mix( 0.2 + 0.8 * ( 1.0 - exp( - max( hondo, 0.0 ) * 1.5 ) ), 0.97, espuma );
if ( diffuseColor.a < 0.004 ) discard;`;

const NORMAL = /* glsl */ `
{
  float nitida = 1.0 - smoothstep( 0.16, 0.5, fwidth( ( uTiempo - vOnda.x ) / PERIODO ) );
  vec2 pend = - ola.dh * ola.alto * vOnda.zw * nitida * smoothstep( 0.05, 0.5, hondo );
  // olas chicas del viento, en dos tamaños que se cruzan
  float viento = uOlas * smoothstep( - 0.2, 1.6, hondo ) * ( 1.0 - 0.75 * espuma );
  vec2 c1 = texture2D( uAgua, aca / 23.0 + vec2( 0.021, 0.013 ) * uTiempo ).gb - 0.5;
  pend += c1 * 0.5 * viento;
#ifndef SIMPLE
  vec2 c2 = texture2D( uAgua, CRUZADA * aca / 7.9 + vec2( - 0.05, 0.03 ) * uTiempo ).gb - 0.5;
  pend += ( c2 * CRUZADA ) * 0.36 * viento;
#endif
  // la espuma tiene bulto
  pend += 0.5 * espuma * ( 1.0 - smoothstep( 20.0, 60.0, lejos ) ) * ( fina.gb - 0.5 );
  vec3 base = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
  vec3 empuje = ( vec4( - pend.x, 0.0, - pend.y, 0.0 ) * uMarGiro ).xyz;
  normal = normalize( ( viewMatrix * vec4( normalize( base / max( base.y, 0.3 ) + empuje ), 0.0 ) ).xyz );
}`;

const REFLEJO = /* glsl */ `
#include <emissivemap_fragment>
{
${marReflejo({ cielo: 0.62, tope: 0.5, desde: 0.14, hasta: 260 })}
  // una lámina fina de agua sobre la arena también refleja
  diffuseColor.a = max( diffuseColor.a, smoothstep( 0.0, 0.28, desde ) * fresnel );
}`;

export function texturaDePie({ ancho, alto, data }: PieDePiedra): THREE.DataTexture {
  const t = new THREE.DataTexture(data, ancho, alto, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
export function texturaDeAgua(data: Uint8Array<ArrayBuffer>, n: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function createMarAbierto(
  colores: NonNullable<Escenario["mar"]>,
  agua: THREE.Texture,
  pie: THREE.Texture,
  zona: PieDePiedra,
  simple: boolean,
) {
  const material = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      roughness: 0.17,
      metalness: 0,
      transparent: true,
    }),
    uniforms = {
      uTiempo: { value: 12 },
      uSomera: { value: new THREE.Color(colores.somera) },
      uHonda: { value: new THREE.Color(colores.honda) },
      uTurbia: { value: new THREE.Color(colores.turbia ?? colores.somera) },
      uOlas: { value: colores.olas },
      uAgua: { value: agua },
      uPie: { value: pie },
      uPieEn: { value: new THREE.Vector4(zona.s, zona.t, zona.largoS, zona.largoT) },
      uMarGiro: { value: new THREE.Matrix4() },
      ...uniformsDelCielo(),
    };
  if (simple) material.defines = { ...material.defines, SIMPLE: "" };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    // después de `common`, que define PI
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTICE}`)
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
vMar = mar;
vOnda = onda;
vMarLocal = transformed;
if ( alza > 0.0 ) {
  Ola ola = olaEn( ( uTiempo - onda.x ) / PERIODO, mar.z, onda.y, mar.y );
  transformed.y += alza * ( ola.alto * ola.h - 0.3 * min( ALTO_OLA * 0.75 * onda.y, 0.6 * max( mar.z, 0.0 ) ) );
}
transformed.y += haciaElHorizonte( ( modelMatrix * vec4( transformed, 1.0 ) ).xyz );
vMarMundo = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`,
      );
    shader.fragmentShader = conLuzDeMar(
      shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${CABECERA}`)
        .replace("#include <map_fragment>", COLOR)
        .replace(
          "#include <roughnessmap_fragment>",
          "float roughnessFactor = mix( mix( roughness, 0.4, smoothstep( 40.0, 500.0, lejos ) ), 0.9, espuma );",
        )
        .replace("#include <normal_fragment_maps>", NORMAL)
        .replace("#include <emissivemap_fragment>", REFLEJO),
    );
  };
  material.customProgramCacheKey = () => `mar abierto${simple ? " simple" : ""}`;
  return { material, uniforms };
}

import * as THREE from "three";
import { cieloUniforms } from "../cieloUniforms";
import { idle } from "./libre";
import { patchFade, type Despeje } from "./materials";
import { conSombraLejana } from "./sombraLejana";
import { CAPA, ESCALA_ALERO, ESCALA_CENTRO, TINTE_MAXIMO } from "./puebloMalla";

/**
 * El material de todo el pueblo: un solo programa para paredes, techos, maderas, vidrios y barcas. Las cinco fotos van en una textura
 * de capas (`tools/paisaje/pueblo.py`), cada pieza las tiñe con su color y acá se les suma lo que las despega de la foto: la sombra
 * del alero, el salpicado de tierra al pie, las chorreaduras, el óxido de algunas chapas y el verdín de la paja. De noche se encienden
 * algunas ventanas y los faroles.
 *
 * Una casa que se interpone entre la cámara y la de SCH se desvanece entera, como los árboles (ver `patchFade`).
 */

/** Medidas reales de cada foto (m, de ancho y de alto), en el orden de `CAPA`. */
const MEDIDAS: readonly (readonly [number, number])[] = [
  [1, 1],
  [2.5, 1.853],
  [2.7, 2.7],
  [2, 2],
  [1, 1],
];
/** Cuánto se marca el relieve de cada foto. */
const RELIEVE = [0.7, 1.35, 1.1, 1, 1] as const;

export type FotosDelPueblo = { color: THREE.DataArrayTexture; relieve: THREE.DataArrayTexture };

/** Una tira de fotos cuadradas, una debajo de la otra, como textura de capas. Se corta en tandas para no trabar el visor. */
async function cargarTira(url: string, color: boolean): Promise<THREE.DataArrayTexture> {
  const imagen = await new THREE.ImageLoader().loadAsync(url);
  await imagen.decode?.().catch(() => undefined);
  const lado = imagen.width,
    capas = Math.round(imagen.height / lado),
    lienzo = document.createElement("canvas"),
    datos = new Uint8Array(lado * lado * 4 * capas);
  lienzo.width = lienzo.height = lado;
  const ctx = lienzo.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No se pudo leer la textura del pueblo.");
  for (let k = 0; k < capas; k++) {
    ctx.drawImage(imagen, 0, k * lado, lado, lado, 0, 0, lado, lado);
    datos.set(ctx.getImageData(0, 0, lado, lado).data, k * lado * lado * 4);
    await idle(50);
  }
  const t = new THREE.DataArrayTexture(datos, lado, lado, capas);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = lado > 512 ? 8 : 2;
  t.needsUpdate = true;
  return t;
}
const guardadas = new Map<boolean, Promise<FotosDelPueblo>>();
export function cargarFotosDelPueblo(chicas: boolean): Promise<FotosDelPueblo> {
  let p = guardadas.get(chicas);
  if (!p) {
    const cola = chicas ? "-512.webp" : ".webp";
    p = Promise.all([
      cargarTira(`/paisaje/pueblo-color${cola}`, true),
      cargarTira(`/paisaje/pueblo-relieve${cola}`, false),
    ]).then(([color, relieve]) => ({ color, relieve }));
    p.catch(() => guardadas.delete(chicas));
    guardadas.set(chicas, p);
  }
  return p;
}

const VERTICE = /* glsl */ `
attribute vec4 tinte;
attribute vec4 pieza;
attribute vec4 centro;
attribute vec2 alero;
varying vec2 vCorre;
varying vec4 vTinte;
varying vec2 vAlero;
varying vec4 vLugar;
flat varying vec3 vPieza;`;
const EN_SU_LUGAR = /* glsl */ `
#include <project_vertex>
vCorre = uv;
vTinte = tinte;
vAlero = alero / ${ESCALA_ALERO.toFixed(1)};
vPieza = pieza.xyz;
// alturas desde el piso de la casa (su centro está dos metros más arriba)
vLugar = vec4( transformed, transformed.y - centro.y / ${ESCALA_CENTRO.toFixed(1)} + 2.0 );
if ( uDespeje.w > 0.0 ) {
  // la casa entera, medida en el punto que queda más cerca de la línea de la vista
  vec3 medio = ( modelViewMatrix * vec4( centro.xyz / ${ESCALA_CENTRO.toFixed(1)}, 1.0 ) ).xyz, hacia = normalize( uDespeje.xyz );
  vec3 lado = medio - dot( medio, hacia ) * hacia;
  vPlanta = quedaALaVista( medio - lado * min( 1.0, centro.w / ${ESCALA_CENTRO.toFixed(1)} / max( length( lado ), 0.001 ) ), uDespeje );
}
// de lejos, las aberturas pintadas sobre la pared van apenas por delante
gl_Position.z -= pieza.w * 0.0000024 * gl_Position.w;`;

const PARTES = /* glsl */ `
uniform sampler2DArray uFotos;
uniform sampler2DArray uRelieve;
uniform float uDia;
varying vec2 vCorre;
varying vec4 vTinte;
varying vec2 vAlero;
varying vec4 vLugar;
flat varying vec3 vPieza;
const vec2 MEDIDAS[5] = vec2[5]( ${MEDIDAS.map(([a, b]) => `vec2( ${a.toFixed(3)}, ${b.toFixed(3)} )`).join(", ")} );
const float MARCADO[5] = float[5]( ${RELIEVE.map((v) => v.toFixed(2)).join(", ")} );
float puebloHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float puebloRuido( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( puebloHash( i ), puebloHash( i + vec2( 1, 0 ) ), f.x ), mix( puebloHash( i + vec2( 0, 1 ) ), puebloHash( i + vec2( 1, 1 ) ), f.x ), f.y );
}
mat3 marcoDeLaCara( vec3 p, vec3 n, vec2 q ) {
  vec3 q0 = dFdx( p ), q1 = dFdy( p );
  vec2 st0 = dFdx( q ), st1 = dFdy( q );
  vec3 a = cross( q1, n ), b = cross( n, q0 );
  vec3 t = a * st0.x + b * st1.x, u = a * st0.y + b * st1.y;
  float d = max( dot( t, t ), dot( u, u ) );
  float k = d == 0.0 ? 0.0 : inversesqrt( d );
  return mat3( t * k, u * k, n );
}
int capa;
vec3 relieveDeLaFoto;
float cieloAbierto;`;

const COLOR = /* glsl */ `
capa = int( vPieza.x + 0.5 );
float suerte = vPieza.z / 255.0;
vec3 pintura = vTinte.rgb * vTinte.rgb * ${TINTE_MAXIMO.toFixed(1)};
relieveDeLaFoto = vec3( 0.5, 0.5, 0.62 );
cieloAbierto = vTinte.a;
float mancha = puebloRuido( vLugar.xz * 0.62 + vLugar.y * 0.4 + suerte * 40.0 ), fina = puebloRuido( vCorre * vec2( 5.3, 1.1 ) + suerte * 90.0 );
if ( capa < 5 ) {
  vec2 q = vCorre / MEDIDAS[capa] + suerte * vec2( 7.3, 3.1 );
  pintura *= texture( uFotos, vec3( q.x, - q.y, float( capa ) ) ).rgb;
  relieveDeLaFoto = texture( uRelieve, vec3( q.x, - q.y, float( capa ) ) ).xyz;
}
if ( capa != ${CAPA.vidrio} ) {
  pintura *= 0.88 + 0.24 * mancha;
  // tierra salpicada al pie de las paredes
  float alPie = 1.0 - smoothstep( - 0.05, 0.35 + 0.5 * mancha, vLugar.w );
  if ( capa == ${CAPA.revoque} || capa == ${CAPA.ladrillo} || capa == ${CAPA.madera} ) pintura = mix( pintura, pintura * vec3( 0.68, 0.6, 0.5 ), 0.62 * alPie );
  // la sombra del alero, y las chorreaduras que bajan desde ahí
  float bajoAlero = vAlero.x - vAlero.y * abs( vCorre.x );
  cieloAbierto *= mix( 0.46, 1.0, smoothstep( 0.0, 1.1, bajoAlero ) );
  if ( capa == ${CAPA.revoque} ) {
    pintura *= 1.0 - 0.15 * smoothstep( 0.55, 0.9, fina ) * exp( - bajoAlero * 0.8 );
    pintura = mix( pintura, pintura * vec3( 0.88, 0.86, 0.81 ), smoothstep( 0.5, 0.85, puebloRuido( vCorre * 0.9 + suerte * 17.0 ) ) );
  }
}
if ( capa == ${CAPA.quincha} ) {
  // paja más lavada en unos lugares, y con verdín en otros
  pintura *= 0.8 + 0.42 * puebloRuido( vCorre * vec2( 2.6, 0.45 ) + suerte * 31.0 );
  pintura = mix( pintura, pintura * vec3( 0.7, 0.82, 0.56 ), 0.75 * smoothstep( 0.56, 0.78, mancha ) * step( 0.35, suerte ) );
}
if ( capa == ${CAPA.chapa} ) {
  // en algunas casas la chapa ya se está picando, sobre todo por los solapes
  float solape = smoothstep( 0.9, 1.0, abs( fract( vCorre.y / 2.4 + suerte ) * 2.0 - 1.0 ) );
  float corre = puebloRuido( vCorre * vec2( 3.4, 0.5 ) + suerte * 53.0 ) * 0.6 + puebloRuido( vCorre * vec2( 9.0, 1.3 ) + suerte * 19.0 ) * 0.4;
  float oxido = smoothstep( 0.52, 0.8, corre + 0.22 * solape ) * smoothstep( 0.5, 0.75, fract( suerte * 7.0 ) );
  pintura = mix( pintura * ( 1.0 - 0.18 * solape ), vec3( 0.27, 0.13, 0.07 ) * ( 0.75 + 0.5 * fina ), 0.6 * oxido );
  relieveDeLaFoto.z = mix( relieveDeLaFoto.z, 0.9, oxido );
}
diffuseColor.rgb = pintura;`;

const NORMAL = /* glsl */ `
if ( capa < 5 ) {
  vec2 inclina = ( relieveDeLaFoto.xy * 2.0 - 1.0 ) * MARCADO[capa];
  normal = normalize( marcoDeLaCara( - vViewPosition, normal, vCorre ) * vec3( inclina, sqrt( max( 0.05, 1.0 - dot( inclina, inclina ) ) ) ) );
}`;

/** De noche: ventanas cálidas, cada una con su tono, y los faroles de la calle. */
const LUCES = /* glsl */ `
if ( vPieza.y > 0.5 && uDia < 0.98 ) {
  float noche = ( 1.0 - uDia ) * ( 1.0 - uDia );
  vec3 calida = mix( vec3( 1.0, 0.5, 0.18 ), vec3( 1.0, 0.72, 0.42 ), fract( suerte * 13.0 ) );
  totalEmissiveRadiance += vPieza.y > 1.5 ? noche * vec3( 9.0, 6.6, 3.8 ) : noche * calida * ( 0.55 + 0.75 * puebloRuido( vCorre * 1.7 + suerte * 71.0 ) );
}`;

const OCLUSION = /* glsl */ `
reflectedLight.indirectDiffuse *= cieloAbierto;
#if defined( USE_ENVMAP ) && defined( STANDARD )
  reflectedLight.indirectSpecular *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), cieloAbierto, material.roughness );
#endif`;

export function createPuebloMaterial(
  fotos: FotosDelPueblo,
  despeje: Despeje,
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    patchFade(shader, despeje, 0);
    Object.assign(shader.uniforms, {
      uFotos: { value: fotos.color },
      uRelieve: { value: fotos.relieve },
      uDia: cieloUniforms.day,
    });
    shader.vertexShader = `${VERTICE}\n${shader.vertexShader}`.replace(
      "#include <project_vertex>",
      EN_SU_LUGAR,
    );
    shader.fragmentShader = `precision highp sampler2DArray;\n${PARTES}\n${shader.fragmentShader}`
      .replace("#include <map_fragment>", COLOR)
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor = capa == ${CAPA.vidrio} ? 0.08 : relieveDeLaFoto.z;`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `float metalnessFactor = capa == ${CAPA.chapa} ? 0.22 : 0.0;`,
      )
      .replace("#include <normal_fragment_maps>", NORMAL)
      .replace("#include <emissivemap_fragment>", LUCES)
      .replace("#include <aomap_fragment>", OCLUSION);
    conSombraLejana(shader);
  };
  material.customProgramCacheKey = () => "pueblo";
  // mientras se despeja la vista de la casa, lo que se desvanece no tiene que dejar su mancha (ver `createBarkMaterial`)
  Object.defineProperty(material.userData, "noAO", {
    enumerable: true,
    get: () => despeje.casa.value.w > 0,
  });
  return material;
}

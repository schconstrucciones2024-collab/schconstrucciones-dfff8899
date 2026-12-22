import * as THREE from "three";
import { CIELO_GLSL, NUBES_GLSL, cieloUniforms, nubesUniforms } from "./cieloUniforms";
import type { PanelPatch } from "./pbr";

/**
 * Lo que rodea a la casa, para que los vidrios lo reflejen. Lo escribe `Atmosphere`, igual que los colores del cielo.
 * `copas`: altura de los árboles sobre el horizonte (tangente del ángulo; 0 = horizonte limpio). `haciaMar`: hacia dónde queda el
 * mar, donde no hay árboles (0, 0 si no hay mar). `suelo`: la luz que devuelve, en lineal.
 */
export const alrededorUniforms = {
  copas: { value: 0 },
  haciaMar: { value: new THREE.Vector2() },
  suelo: { value: new THREE.Vector3(0.3, 0.27, 0.2) },
};

/** Parte de la luz que deja pasar el vidrio visto de afuera, de día y con las luces prendidas de noche, y visto de adentro. */
const PASA = { dia: 0.2, noche: 0.92, adentro: 0.92 } as const;
/** Lo que refleja de frente: las cuatro caras de un vidrio doble suman algo más del 10 %. */
const DE_FRENTE = 0.13;

const FUNCIONES = /* glsl */ `
varying vec3 vVidrioMundo;
varying float vVidrioLado;
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 sunDir;
uniform float day;
uniform float copas;
uniform vec2 haciaMar;
uniform vec3 suelo;
uniform float vidrioAfuera;
uniform float vidrioLuces;
${CIELO_GLSL}
${NUBES_GLSL}
float vidrioOnda( vec2 p ) {
  return sin( p.x * 2.1 + 1.7 * sin( p.y * 1.3 ) ) * 0.5 + sin( p.y * 2.9 + 1.1 * sin( p.x * 1.9 + 0.6 ) ) * 0.5;
}
float vidrioAzar( float n ) { return fract( sin( n * 127.1 ) * 43758.5453 ); }
// Cuánto tapa una hilera de árboles sueltos en el azimut az y a la altura y (tangente): cada uno con su altura, su copa despareja
// y su tronco. n: cuántos entran en la vuelta entera. fino: ángulo que abarca un píxel, para que los troncos lejanos no titilen.
float vidrioHilera( float az, float y, float n, float alto, float semilla, float fino ) {
  float u = ( az / 6.2831853 + 0.5 ) * n, celda = floor( u ), tapa = 0.0;
  for ( int i = -1; i <= 1; i ++ ) {
    float id = mod( celda + float( i ), n ), a = vidrioAzar( id + semilla ), b = vidrioAzar( id * 1.7 + semilla + 31.0 );
    float x = ( u - celda - float( i ) - 0.5 - ( a - 0.5 ) * 0.8 ) * 6.2831853 / n;
    float h = alto * ( 0.6 + 0.4 * b ), r = h * ( 0.2 + 0.12 * a ), tronco = h * 0.014;
    vec2 d = vec2( x / r, ( y - h + r ) / ( r * 0.9 ) );
    d += vec2( sin( d.y * 6.0 + id * 2.4 ) + 0.5 * sin( d.y * 15.0 + id ), sin( d.x * 7.0 + id * 4.1 ) + 0.5 * sin( d.x * 17.0 + id * 1.3 ) ) * 0.11;
    float borde = 0.1 + fino / r;
    tapa = max( tapa, 1.0 - smoothstep( 0.9 - borde, 0.9 + borde, length( d ) ) );
    tapa = max( tapa, step( y, h - r ) * ( 1.0 - smoothstep( tronco, tronco + fino, abs( x ) ) ) * min( 1.0, 2.0 * tronco / fino ) );
  }
  return tapa;
}
// Lo que se ve en la dirección r: el cielo con sus nubes, los árboles de alrededor y el suelo.
vec3 vidrioAlrededor( vec3 r ) {
  vec3 arriba = normalize( vec3( r.x, max( r.y, 0.0 ), r.z ) );
  vec3 col = conNubes( cieloBase( arriba ), arriba );
  float lejos = max( length( r.xz ), 0.001 ), alto = copas * ( 1.0 - smoothstep( 0.1, 0.45, dot( r.xz, haciaMar ) / lejos ) );
  float az = atan( r.z, r.x ), fino = clamp( fwidth( az ), 0.0005, 0.05 );
  if ( alto > 0.004 ) {
    // de lejos (copas bajas) los árboles se ven más juntos y sin tronco
    float cerca = smoothstep( 0.05, 0.18, copas ), y = r.y / lejos, n = floor( clamp( 11.0 / copas, 40.0, 320.0 ) );
    vec3 pie = cieloBase( normalize( vec3( r.x, 0.03, r.z ) ) ), verde = pie * vec3( 0.15, 0.18, 0.11 );
    // la hilera de atrás, más baja y perdida en la bruma; las matas; y los árboles de adelante
    col = mix( col, mix( verde, pie, 0.3 ), vidrioHilera( az, y, floor( n * 1.7 ), alto * 0.82, 7.0, fino ) );
    float matas = alto * mix( 0.72, 0.36, cerca );
    col = mix( col, mix( verde, pie, 0.14 ), max( 1.0 - smoothstep( matas * 0.6 - fino, matas * 0.7 + fino, y ), vidrioHilera( az, y, floor( n * 3.1 ), matas, 19.0, fino ) ) );
    col = mix( col, verde, vidrioHilera( az, y, n, alto, 0.0, fino ) );
  }
  return mix( suelo, col, smoothstep( -0.02, 0.005, r.y ) );
}`;

const SALIDA = /* glsl */ `
  // Vidrio: refleja más cuanto más de costado se lo mira, y deja ver lo de atrás.
  vec3 vidrioOjo = normalize( vViewPosition );
  vec3 vidrioNormal = inverseTransformDirection( normal, viewMatrix ), vidrioDesde = inverseTransformDirection( vidrioOjo, viewMatrix );
  // La hoja nunca es un espejo perfecto: ondula apenas.
  vec2 enHoja = vec2( vVidrioMundo.x + vVidrioMundo.z, vVidrioMundo.y );
  vec3 deLado = normalize( vec3( - vidrioNormal.z, 0.0, vidrioNormal.x ) + vec3( 0.0001 ) );
  vidrioNormal = normalize( vidrioNormal + ( deLado * vidrioOnda( enHoja ) + vec3( 0.0, 1.0, 0.0 ) * vidrioOnda( enHoja.yx + 4.0 ) ) * 0.0045 );
  float vidrioF = ${DE_FRENTE.toFixed(2)} + ${(1 - DE_FRENTE).toFixed(2)} * pow( 1.0 - clamp( dot( vidrioNormal, vidrioDesde ), 0.0, 1.0 ), 5.0 );
  float deAfuera = step( 0.5, vVidrioLado * vidrioAfuera );
  vec3 espejo = vidrioAlrededor( reflect( - vidrioDesde, vidrioNormal ) ) * deAfuera * vidrioF + reflectedLight.directSpecular;
  // De día se ve oscuro desde afuera: adentro hay mucha menos luz. Con las luces prendidas, al revés.
  float pasa = mix( ${PASA.adentro.toFixed(2)}, mix( ${PASA.dia.toFixed(2)}, ${PASA.noche.toFixed(2)}, vidrioLuces ), deAfuera ) * ( 1.0 - vidrioF );
  gl_FragColor = vec4( ( espejo + totalEmissiveRadiance * deAfuera ) / max( 1.0 - pasa, 0.02 ), 1.0 - pasa );
`;

export type Vidrio = THREE.MeshStandardMaterial & { luces: { value: number } };

/**
 * Vidrio de las aberturas. De afuera refleja el cielo de la hora, las nubes y los árboles, y deja ver el interior más oscuro, como
 * en una foto; de adentro es transparente. `exterior`: hacia qué lado de la abertura (±z) queda la calle; 0 en un tabique.
 */
export function crearVidrio(exterior: 1 | -1 | 0): Vidrio {
  const luces = { value: 0 },
    m = new THREE.MeshStandardMaterial({
      color: "#000000",
      roughness: 0.08,
      metalness: 0,
      envMapIntensity: 0,
      transparent: true,
      depthWrite: false,
      emissive: "#ffcf86",
      emissiveIntensity: 0,
    });
  m.customProgramCacheKey = () => "vidrio";
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, cieloUniforms, nubesUniforms, alrededorUniforms, {
      vidrioAfuera: { value: exterior },
      vidrioLuces: luces,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec3 vVidrioMundo;\nvarying float vVidrioLado;",
      )
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvVidrioMundo = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvVidrioLado = objectNormal.z;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FUNCIONES}`)
      .replace("#include <opaque_fragment>", SALIDA);
  };
  return Object.assign(m, { luces });
}

/** Lo que refleja el aluminio cuando el reflejo se mete en la casa, donde no hay cielo. */
const REFLEJO_ADENTRO = 0.05;

/**
 * Aluminio de los marcos y las hojas. Un metal visto casi de filo refleja como un espejo, y los cantos que miran hacia el vidrio
 * reflejan el interior de la casa, no el cielo: sin esto, alrededor de cada hoja corre una raya clara. `exterior`: como en el vidrio.
 */
export function aluminioDeAbertura(exterior: 1 | -1 | 0): PanelPatch {
  return {
    customProgramCacheKey: () => (exterior === 0 ? "aluminio-tabique" : "aluminio"),
    onBeforeCompile: (shader) => {
      if (exterior === 0) return;
      shader.uniforms.aluminioAfuera = { value: exterior };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform float aluminioAfuera;\nvarying vec3 vAluminioCalle;",
        )
        .replace(
          "#include <defaultnormal_vertex>",
          "#include <defaultnormal_vertex>\nvAluminioCalle = normalMatrix * vec3( 0.0, 0.0, aluminioAfuera );",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vAluminioCalle;")
        .replace(
          "#include <lights_fragment_maps>",
          `#include <lights_fragment_maps>
          radiance *= mix( ${REFLEJO_ADENTRO.toFixed(2)}, 1.0, smoothstep( - 0.1, 0.3, dot( reflect( - geometryViewDir, geometryNormal ), normalize( vAluminioCalle ) ) ) );`,
        );
    },
  };
}

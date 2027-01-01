import * as THREE from "three";
import { CIELO_GLSL, NUBES_GLSL, cieloUniforms, nubesUniforms } from "../cieloUniforms";

/**
 * El cielo que se ve y el cielo que alumbra. Los dos usan la misma cuenta (`CIELO_GLSL`) y las mismas nubes: lo que se refleja en la chapa y lo
 * que hay detrás de la casa es lo mismo.
 */

export const DOMO_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize( position );
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

const DOMO_FRAGMENT = /* glsl */ `
uniform vec3 sunDir;
uniform vec3 moonDir;
uniform vec3 solDisco;
uniform float stars;
uniform float day;
varying vec3 vDir;
${CIELO_GLSL}
${NUBES_GLSL}
float azar( vec3 p ) {
  p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
// Estrellas redondas, de brillo distinto: un punto por celda, en unas pocas celdas.
float estrella( vec3 d ) {
  vec3 p = d * 190.0, celda = floor( p );
  float h = azar( celda );
  if ( h < 0.993 ) return 0.0;
  float brillo = fract( h * 977.0 );
  vec3 o = fract( p ) - 0.5 - 0.5 * ( vec3( azar( celda + 1.0 ), azar( celda + 2.0 ), azar( celda + 3.0 ) ) - 0.5 );
  return ( 1.0 - smoothstep( 0.08, 0.2 + 0.12 * brillo, length( o ) ) ) * ( 0.35 + 0.9 * brillo * brillo );
}
float manchas( vec2 p ) {
  return 0.5 + 0.5 * sin( p.x * 3.1 + 1.9 * sin( p.y * 2.3 + 0.7 ) ) * sin( p.y * 2.7 + 1.3 * sin( p.x * 2.9 ) );
}
void main() {
  vec3 d = normalize( vDir );
  float queda;
  vec3 limpio = cieloBase( d ), col = conNubes( limpio, d, queda );
  // el disco del sol, del tamaño del de verdad
  col += solDisco * ( 1.0 - smoothstep( 0.0049, 0.0057, distance( d, sunDir ) ) ) * queda * queda;
  float noche = ( 1.0 - day ) * smoothstep( -0.03, 0.05, moonDir.y );
  if ( noche > 0.0 ) {
    // la luna llena: disco con sus manchas y un halo apenas
    vec3 lado = normalize( cross( moonDir, vec3( 0.0, 1.0, 0.0 ) ) ), alto = cross( lado, moonDir );
    vec2 p = vec2( dot( d, lado ), dot( d, alto ) ) / 0.0078;
    float r = length( p ), disco = ( 1.0 - smoothstep( 0.93, 1.05, r ) ) * step( 0.0, dot( d, moonDir ) );
    col += vec3( 0.86, 0.9, 1.0 ) * noche * queda * ( disco * ( 0.95 - 0.38 * manchas( p * 1.4 + 2.0 ) ) + 0.05 * exp( - max( r - 1.0, 0.0 ) * 0.35 ) + 0.018 * exp( - r * 0.045 ) );
  }
  // con el cielo todavía claro no se ven
  col += estrella( d ) * stars * queda * 0.8 * smoothstep( 0.03, 0.25, d.y ) * ( 1.0 - smoothstep( 0.02, 0.16, dot( limpio, vec3( 0.2126, 0.7152, 0.0722 ) ) ) );
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef TONE_MAPPING
    // directo a la pantalla: un punto de ruido, para que el degradé no haga bandas
    vec3 q = fract( vec3( gl_FragCoord.xyx ) * 0.1031 );
    q += dot( q, q.yzx + 33.33 );
    gl_FragColor.rgb += ( fract( ( q.x + q.y ) * q.z ) - 0.5 ) / 255.0;
  #endif
}`;

/** Material del domo del cielo. Comparte los uniforms: alcanza con escribirlos una vez por hora. */
export const crearDomo = () =>
  new THREE.ShaderMaterial({
    uniforms: { ...cieloUniforms, ...nubesUniforms },
    defines: { NUBES_SUAVES: 1 },
    vertexShader: DOMO_VERTEX,
    fragmentShader: DOMO_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

/**
 * El mismo cielo como fuente de luz y, bajo el horizonte, el suelo: la luz que rebota en la arena o en el pasto. No lleva el disco del sol, que
 * ya es la luz principal. `tinte`: cuánto color del cielo llega (ver `Reflections`).
 */
export const CIELO_COMO_LUZ_FRAGMENT = /* glsl */ `
uniform vec3 sunDir;
uniform vec3 suelo;
uniform vec3 relleno;
uniform float tinte;
varying vec3 vDir;
${CIELO_GLSL}
${NUBES_GLSL}
void main() {
  vec3 d = normalize( vDir ), arriba = normalize( vec3( d.x, max( d.y, 0.0 ), d.z ) );
  vec3 col = conNubes( cieloBase( arriba ), arriba ) + relleno;
  col = mix( vec3( dot( col, vec3( 0.2126, 0.7152, 0.0722 ) ) ), col, tinte );
  gl_FragColor = vec4( mix( suelo, col, smoothstep( -0.05, 0.02, d.y ) ), 1.0 );
}`;

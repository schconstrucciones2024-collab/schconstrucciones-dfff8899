import * as THREE from "three";

/**
 * Cielo que se está mostrando en este cuadro, como uniforms compartidos: los escribe `Atmosphere` y los leen, sin pasar por
 * React, el domo del cielo y el mar (que lo refleja). Los colores están en lineal.
 */
export const cieloUniforms = {
  zenith: { value: new THREE.Color("#2f78c4") },
  horizon: { value: new THREE.Color("#cfe6f5") },
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  moonDir: { value: new THREE.Vector3(0, -1, 0) },
  stars: { value: 0 },
  day: { value: 1 },
};
/** Hacia dónde está la luz que da sombra en este momento: el sol o, de noche, la luna. */
export const luzDelCielo = new THREE.Vector3(0, 1, 0);

/**
 * Degradé del cielo en la dirección `d` (GLSL; usa los uniforms `zenith`, `horizon` y `sunDir`), con el resplandor del sol
 * aparte. Al amanecer y al atardecer el color cálido queda del lado del sol y cerca del horizonte: enfrente el cielo es de un
 * azul rosado, como a la hora azul, y no todo naranja.
 */
export const CIELO_GLSL = /* glsl */ `
vec3 cieloBase( vec3 d ) {
  float crepusculo = smoothstep( 0.5, 0.12, sunDir.y ) * smoothstep( -0.8, -0.5, sunDir.y );
  float haciaSol = 0.5 + 0.5 * dot( normalize( d.xz + vec2( 0.00001 ) ), normalize( sunDir.xz + vec2( 0.00001 ) ) );
  float gris = dot( horizon, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 frente = mix( zenith * 1.5, vec3( 0.98, 0.93, 1.02 ) * gris, 0.5 );
  vec3 borde = mix( horizon, mix( frente, horizon, smoothstep( 0.2, 1.0, haciaSol ) ), crepusculo );
  return mix( borde, zenith, pow( clamp( d.y, 0.0, 1.0 ), mix( 0.55, 0.45, crepusculo ) ) );
}`;

/**
 * Nubes del domo. La forma sale de un cielo fotografiado (ver `tools/paisaje/nubes.py`), guardada sin color: acá se tiñen con el
 * cielo de la hora. `nubesHay`: cuánto se ven (0 = despejado o todavía sin cargar); `nubesGiro`: deriva, en vueltas.
 */
export const nubesUniforms = {
  nubes: { value: null as THREE.Texture | null },
  nubesHay: { value: 0 },
  nubesGiro: { value: 0 },
};

/** Agrega las nubes al color `col` del cielo en la dirección `d` (GLSL; va después de `CIELO_GLSL` y usa también `day`). */
export const NUBES_GLSL = /* glsl */ `
uniform sampler2D nubes;
uniform float nubesHay;
uniform float nubesGiro;
vec3 conNubes( vec3 col, vec3 d ) {
  if ( nubesHay <= 0.0 || d.y <= 0.0 ) return col;
  // la imagen es medio cielo en azimut y altura; arriba está la luz de la nube y abajo, lo que tapa
  vec2 p = vec2( atan( d.z, d.x ) / 6.2831853 + nubesGiro, clamp( asin( d.y ) / 1.5707963, 0.001, 0.999 ) * 0.5 );
  float tapa = texture2D( nubes, p ).r, clara = texture2D( nubes, vec2( p.x, p.y + 0.5 ) ).r;
  clara = min( clara * clara, tapa );
  // con el sol alto son blancas; con el sol bajo toman el color del horizonte de ese lado
  vec3 pie = cieloBase( normalize( vec3( d.x, 0.05, d.z ) ) );
  float alto = day * smoothstep( 0.1, 0.5, sunDir.y );
  vec3 luz = mix( pie * 1.15, vec3( 1.12, 1.1, 1.08 ), alto );
  vec3 sombra = mix( mix( zenith, pie, 0.35 ) * 0.8, mix( zenith, horizon, 0.5 ) * 0.62, alto );
  // a contraluz se encienden los bordes finos
  float borde = tapa * ( 1.0 - tapa ) * 3.0 * pow( max( dot( d, normalize( sunDir ) ), 0.0 ), 8.0 );
  vec3 nube = clara * ( 1.0 + borde ) * luz + ( tapa - clara ) * sombra;
  // cerca del horizonte se pierden en la bruma
  float queda = nubesHay * smoothstep( 0.02, 0.14, d.y );
  return col * ( 1.0 - tapa * queda ) + nube * queda;
}`;

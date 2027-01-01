import * as THREE from "three";
import { CIELO_GLSL, NUBES_GLSL, uniformsDelCielo } from "./cieloUniforms";
import type { PanelPatch } from "./pbr";

/**
 * Lo que rodea a la casa, para que los vidrios lo reflejen. Lo escriben `Atmosphere`, igual que los colores del cielo, y `DeckModel`.
 * `copas`: altura de los árboles sobre el horizonte (tangente del ángulo; 0 = horizonte limpio). `haciaMar`: hacia dónde queda el
 * mar, donde no hay árboles (0, 0 si no hay mar). `sueloColor`: color del suelo; `sueloCielo` y `sueloSol`: la luz que devolvería si fuera blanco,
 * la que le llega del cielo y la del sol. `deckEn`: centro del deck (x, z) y altura de sus tablas (y; 0 = no hay); `deckMide`: medio ancho, medio
 * fondo y coseno y seno de su giro; `deckTecho`: altura de su techo (0 = no tiene). Los colores están en lineal.
 */
export const alrededorUniforms = {
  copas: { value: 0 },
  haciaMar: { value: new THREE.Vector2() },
  sueloColor: { value: new THREE.Vector3(0.55, 0.49, 0.36) },
  sueloCielo: { value: new THREE.Vector3(0.1, 0.12, 0.15) },
  sueloSol: { value: new THREE.Vector3(0.5, 0.48, 0.42) },
  deckEn: { value: new THREE.Vector3() },
  deckMide: { value: new THREE.Vector4(1, 1, 1, 0) },
  deckTecho: { value: 0 },
  deckColor: { value: new THREE.Vector3(0.45, 0.32, 0.2) },
};

/**
 * Parte de la luz que deja pasar el vidrio, visto de afuera y visto de adentro. De día un ambiente se ve oscuro desde la calle porque adentro hay
 * mucha menos luz (ver `luz/`), no porque el vidrio la tape.
 */
const PASA = { afuera: 0.84, adentro: 0.92 } as const;
/** Lo que refleja de frente: un vidrio simple, el 8 %; las cuatro caras de uno doble suman alrededor del 15 %. */
const DE_FRENTE = 0.12;

const FUNCIONES = /* glsl */ `
varying vec3 vVidrioMundo;
varying float vVidrioLado;
uniform vec3 sunDir;
uniform float copas;
uniform vec2 haciaMar;
uniform vec3 sueloColor;
uniform vec3 sueloCielo;
uniform vec3 sueloSol;
uniform vec3 deckEn;
uniform vec4 deckMide;
uniform float deckTecho;
uniform vec3 deckColor;
uniform float vidrioAfuera;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
#endif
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
// Un punto en el marco del deck: x a lo ancho, y hacia afuera de la casa, los dos desde su centro.
vec2 enElDeck( vec3 p ) {
  vec2 d = p.xz - deckEn.xz;
  return vec2( deckMide.z * d.x - deckMide.w * d.y, deckMide.w * d.x + deckMide.z * d.y );
}
// El suelo o el deck que se refleja desde el punto p hacia abajo, con las sombras que tiene encima.
vec3 vidrioSuelo( vec3 p, vec3 r, vec3 pie ) {
  float baja = max( - r.y, 0.001 ), largo = min( max( p.y, 0.0 ) / baja, 90.0 ), hasta = ( p.y - deckEn.y ) / baja;
  vec3 toca = p + r * largo, color = sueloColor * ( 0.94 + 0.05 * vidrioOnda( toca.xz * 1.3 ) + 0.04 * vidrioOnda( toca.zx * 4.1 ) );
  vec2 d = enElDeck( p + r * hasta );
  float tabla = d.y / 0.145, fina = fwidth( tabla );
  if ( deckEn.y > 0.0 && hasta > 0.0 && abs( d.x ) < deckMide.x && abs( d.y ) < deckMide.y ) {
    // cada tabla con su tono, y la junta entre una y otra mientras se la pueda distinguir
    float junta = smoothstep( 0.95 - fina, 0.95 + fina, abs( fract( tabla ) - 0.5 ) * 2.0 ) * clamp( 1.0 - 2.0 * fina, 0.0, 1.0 );
    color = deckColor * ( 0.88 + 0.24 * vidrioAzar( floor( tabla ) + 3.0 ) ) * ( 1.0 - 0.5 * junta );
    toca = p + r * hasta;
    largo = hasta;
  }
  float sol = 1.0;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  DirectionalLightShadow s = directionalLightShadows[ 0 ];
  sol = getShadow( directionalShadowMap[ 0 ], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, directionalShadowMatrix[ 0 ] * vec4( toca + vec3( 0.0, 0.03, 0.0 ), 1.0 ) );
#endif
  return mix( pie, color * ( sueloCielo + sueloSol * sol ), exp( - 0.01 * largo ) );
}
// Lo que se ve desde el punto p en la dirección r: el cielo con sus nubes, los árboles de alrededor y el suelo.
vec3 vidrioAlrededor( vec3 p, vec3 r ) {
  vec3 arriba = normalize( vec3( r.x, max( r.y, 0.0 ), r.z ) );
  vec3 col = conNubes( cieloBase( arriba ), arriba );
  float lejos = max( length( r.xz ), 0.001 ), alto = copas * ( 1.0 - smoothstep( 0.1, 0.45, dot( r.xz, haciaMar ) / lejos ) );
  float az = atan( r.z, r.x ), fino = clamp( fwidth( az ), 0.0005, 0.05 );
  vec3 pie = cieloBase( normalize( vec3( r.x, 0.03, r.z ) ) );
  if ( alto > 0.004 ) {
    // de lejos (copas bajas) los árboles se ven más juntos y sin tronco
    float cerca = smoothstep( 0.05, 0.18, copas ), y = r.y / lejos, n = floor( clamp( 11.0 / copas, 40.0, 320.0 ) );
    vec3 verde = pie * vec3( 0.15, 0.18, 0.11 );
    // la hilera de atrás, más baja y perdida en la bruma; las matas; y los árboles de adelante
    col = mix( col, mix( verde, pie, 0.3 ), vidrioHilera( az, y, floor( n * 1.7 ), alto * 0.82, 7.0, fino ) );
    float matas = alto * mix( 0.72, 0.36, cerca );
    col = mix( col, mix( verde, pie, 0.14 ), max( 1.0 - smoothstep( matas * 0.6 - fino, matas * 0.7 + fino, y ), vidrioHilera( az, y, floor( n * 3.1 ), matas, 19.0, fino ) ) );
    col = mix( col, verde, vidrioHilera( az, y, n, alto, 0.0, fino ) );
  }
  // el techo del deck, visto desde abajo
  vec2 t = enElDeck( p + r * ( deckTecho - p.y ) / max( r.y, 0.001 ) );
  if ( deckTecho > p.y && r.y > 0.0 && abs( t.x ) < deckMide.x && abs( t.y ) < deckMide.y ) col = deckColor * sueloCielo * 0.7;
  return mix( vidrioSuelo( p, r, pie ), col, smoothstep( -0.02, 0.005, r.y ) );
}`;

const SALIDA = /* glsl */ `
  // Vidrio: refleja más cuanto más de costado se lo mira, y deja ver lo de atrás. El color es lo que agrega; el alfa, lo que tapa.
  vec3 vidrioOjo = normalize( vViewPosition );
  vec3 vidrioNormal = inverseTransformDirection( normal, viewMatrix ), vidrioDesde = inverseTransformDirection( vidrioOjo, viewMatrix );
  // La hoja nunca es un espejo perfecto: ondula apenas.
  vec2 enHoja = vec2( vVidrioMundo.x + vVidrioMundo.z, vVidrioMundo.y );
  vec3 deLado = normalize( vec3( - vidrioNormal.z, 0.0, vidrioNormal.x ) + vec3( 0.0001 ) );
  vidrioNormal = normalize( vidrioNormal + ( deLado * vidrioOnda( enHoja ) + vec3( 0.0, 1.0, 0.0 ) * vidrioOnda( enHoja.yx + 4.0 ) ) * 0.0045 );
  float vidrioF = ${DE_FRENTE.toFixed(2)} + ${(1 - DE_FRENTE).toFixed(2)} * pow( 1.0 - clamp( dot( vidrioNormal, vidrioDesde ), 0.0, 1.0 ), 5.0 );
  float deAfuera = step( 0.5, vVidrioLado * vidrioAfuera );
  vec3 espejo = vidrioAlrededor( vVidrioMundo, reflect( - vidrioDesde, vidrioNormal ) ) * deAfuera * vidrioF + reflectedLight.directSpecular;
  float pasa = mix( ${PASA.adentro.toFixed(2)}, ${PASA.afuera.toFixed(2)}, deAfuera ) * ( 1.0 - vidrioF );
  gl_FragColor = vec4( espejo, 1.0 - pasa );
`;

/**
 * En la calidad Económica la placa mezcla colores ya listos para la pantalla, no luz, y el reflejo casi desaparecería sobre lo de atrás. Acá se buscan
 * el color y el alfa que, con esa mezcla, dan lo mismo que sumar la luz: la recta que coincide con un fondo oscuro y con uno claro.
 */
const SIN_POSTPRODUCCION = /* glsl */ `
#ifdef TONE_MAPPING
  const vec3 vidrioLuma = vec3( 0.2126, 0.7152, 0.0722 );
  const vec2 fondos = vec2( 0.15, 0.7 );
  vec3 refleja = pow( gl_FragColor.rgb, vec3( 2.2 ) );
  vec2 mezcla = pow( dot( refleja, vidrioLuma ) + pasa * pow( fondos, vec2( 2.2 ) ), vec2( 0.4545 ) );
  float quedaFondo = ( mezcla.y - mezcla.x ) / ( fondos.y - fondos.x );
  gl_FragColor = vec4( max( pow( refleja + pasa * pow( fondos.x, 2.2 ), vec3( 0.4545 ) ) - fondos.x * quedaFondo, 0.0 ), 1.0 - quedaFondo );
#endif
`;

/**
 * Vidrio de las aberturas. De afuera refleja el cielo de la hora, las nubes y los árboles, y deja ver el interior más oscuro, como
 * en una foto; de adentro es transparente. `exterior`: hacia qué lado de la abertura (±z) queda la calle; 0 en un tabique.
 */
export function crearVidrio(exterior: 1 | -1 | 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: "#000000",
    roughness: 0.08,
    metalness: 0,
    envMapIntensity: 0,
    transparent: true,
    depthWrite: false,
    // lo que refleja se suma; lo de atrás ya trae su bruma
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    fog: false,
  });
  m.customProgramCacheKey = () => "vidrio";
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniformsDelCielo(), alrededorUniforms, {
      vidrioAfuera: { value: exterior },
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
      // van después de las sombras de three: las usan
      .replace(
        "#include <shadowmap_pars_fragment>",
        `#include <shadowmap_pars_fragment>\n${FUNCIONES}`,
      )
      .replace("#include <opaque_fragment>", SALIDA)
      .replace(
        "#include <colorspace_fragment>",
        `#include <colorspace_fragment>\n${SIN_POSTPRODUCCION}`,
      );
  };
  return m;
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

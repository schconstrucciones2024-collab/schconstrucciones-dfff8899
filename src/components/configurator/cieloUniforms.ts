import * as THREE from "three";
import { CIELO_ALT, CIELO_AZ, MIE_G } from "@/lib/atmosfera";
import type { CieloDeLaHora } from "@/lib/cieloDeLaHora";
import { BRUMA_NUBES } from "@/lib/nubesMedias";
import { MAPA_GLSL } from "./cielo/nubesGlsl";

/** La tabla del cielo (`CieloDeLaHora`), lista para la placa: abajo el aire y arriba el polvo, en coma flotante de 16 bits. */
function tablaDelCielo(): THREE.DataTexture {
  const t = new THREE.DataTexture(
    new Uint16Array(CIELO_AZ * CIELO_ALT * 2 * 4),
    CIELO_AZ,
    CIELO_ALT * 2,
    THREE.RGBAFormat,
    THREE.HalfFloatType,
  );
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/**
 * Cielo que se está mostrando en este cuadro, como uniforms compartidos: los escribe `Atmosphere` y los leen, sin pasar por
 * React, el domo del cielo, los reflejos, los vidrios y el mar. Los colores están en lineal. `sunDir` es el sol que pinta el cielo (ver
 * `solDelCielo`); `zenith` y `horizon`, los colores en el cenit y a ras del horizonte.
 */
export const cieloUniforms = {
  cieloTabla: { value: tablaDelCielo() },
  zenith: { value: new THREE.Color("#2f78c4") },
  horizon: { value: new THREE.Color("#cfe6f5") },
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  moonDir: { value: new THREE.Vector3(0, -1, 0) },
  stars: { value: 0 },
  day: { value: 1 },
  /** Brillo del disco del sol. */
  solDisco: { value: new THREE.Color(0, 0, 0) },
};
/** Hacia dónde está la luz que da sombra en este momento: el sol o, de noche, la luna. */
export const luzDelCielo = new THREE.Vector3(0, 1, 0);

/** Cuánto más que lo que alumbra brilla el disco del sol. El de verdad son miles de veces más: alcanza con que encandile. */
const DISCO = 11;

/**
 * Cuánto color del cielo llega a las superficies que alumbra. El ojo se adapta a la luz de cada lugar y ve casi blanca una pared en sombra que
 * en una foto sin corregir sale azul. En las vistas sin techo el cielo entra de lleno en los ambientes: con el color de afuera, las sombras
 * sobre un piso blanco quedaban celestes.
 */
export const TINTE_DEL_CIELO = { afuera: 0.62, interior: 0.16 } as const;
export const tinteDelCielo = (interior: boolean) =>
  TINTE_DEL_CIELO[interior ? "interior" : "afuera"];
/** El cielo que se está mostrando, para quien necesita la cuenta y no los uniforms. */
export const cieloPuesto = { valor: null as CieloDeLaHora | null };

/** Pone el cielo de la hora en los uniforms. */
export function ponerCielo(cielo: CieloDeLaHora) {
  const { tabla, sol, cenit, horizonte, estado, principal, solEnNubes, cieloEnNubes } = cielo;
  cieloPuesto.valor = cielo;
  const t = cieloUniforms.cieloTabla.value,
    datos = t.image.data as Uint16Array,
    n = CIELO_AZ * CIELO_ALT;
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) {
      datos[i * 4 + c] = THREE.DataUtils.toHalfFloat(Math.min(tabla.aire[i * 3 + c]!, 60000));
      datos[(n + i) * 4 + c] = THREE.DataUtils.toHalfFloat(
        Math.min(tabla.polvo[i * 3 + c]!, 60000),
      );
    }
  t.needsUpdate = true;
  cieloUniforms.zenith.value.setRGB(...cenit);
  cieloUniforms.horizon.value.setRGB(...horizonte);
  cieloUniforms.sunDir.value.set(...sol);
  cieloUniforms.moonDir.value.set(...estado.moonDir);
  cieloUniforms.stars.value = estado.stars;
  cieloUniforms.day.value = estado.day;
  const [r, g, b] = sol[1] > -0.02 ? principal.color : [0, 0, 0];
  cieloUniforms.solDisco.value.setRGB(r * DISCO, g * DISCO, b * DISCO);
  luzDelCielo.set(...principal.hacia);
  nubesUniforms.nubesSol.value.setRGB(...solEnNubes);
  nubesUniforms.nubesCielo.value.setRGB(...cieloEnNubes);
}

/**
 * Color del cielo en la dirección `d` (GLSL; usa los uniforms `cieloTabla` y `sunDir`), con el halo del sol y sin su disco. Bajo el
 * horizonte sigue el color del horizonte. El polvo dispersa casi todo hacia adelante: por eso su fase se calcula acá y no en la tabla.
 */
export const CIELO_GLSL = /* glsl */ `
uniform sampler2D cieloTabla;
vec3 cieloBase( vec3 d ) {
  const vec2 tam = vec2( ${CIELO_AZ}.0, ${CIELO_ALT}.0 );
  float y = clamp( d.y, 0.0, 1.0 );
  float az = acos( clamp( dot( normalize( d.xz + vec2( 0.00001 ) ), normalize( sunDir.xz + vec2( 0.00001 ) ) ), -1.0, 1.0 ) ) / 3.14159265;
  vec2 uv = ( vec2( az, sqrt( asin( y ) / 1.57079633 ) ) * ( tam - 1.0 ) + 0.5 ) / tam * vec2( 1.0, 0.5 );
  float c = dot( normalize( vec3( d.x, y, d.z ) ), sunDir );
  const float g = ${MIE_G.toFixed(3)};
  float fase = 0.11936621 * ( 1.0 - g * g ) * ( 1.0 + c * c ) / ( ( 2.0 + g * g ) * pow( max( 1.0 + g * g - 2.0 * g * c, 0.0001 ), 1.5 ) );
  return texture2D( cieloTabla, uv ).rgb + texture2D( cieloTabla, uv + vec2( 0.0, 0.5 ) ).rgb * fase;
}`;

/**
 * Nubes: el mapa de medio cielo que calcula `MotorDeNubes`. Guarda cuánta luz del sol y cuánta del cielo dispersa la nube en cada
 * dirección, cuánto deja ver lo de atrás y a qué distancia está; acá se le pone el color de la hora. Son dos mapas porque con el cielo en
 * movimiento se va pasando de uno al siguiente (`nubesMezcla`), cada uno corrido por el viento desde que se calculó (`nubesCorre`, km).
 * `nubesHay`: cuánto se ven (0 = despejado o todavía sin calcular).
 */
export const nubesUniforms = {
  nubesA: { value: null as THREE.Texture | null },
  nubesB: { value: null as THREE.Texture | null },
  nubesMezcla: { value: 0 },
  nubesHay: { value: 0 },
  nubesCorreA: { value: new THREE.Vector2() },
  nubesCorreB: { value: new THREE.Vector2() },
  nubesSol: { value: new THREE.Color(1, 1, 1) },
  nubesCielo: { value: new THREE.Color(0.2, 0.25, 0.3) },
};
/** Lo que hace falta para llamar a `cieloBase` y `conNubes` desde otro material (el mar, por ejemplo). */
export const uniformsDelCielo = () => ({ ...cieloUniforms, ...nubesUniforms });
/** Aumenta cada vez que las nubes que se ven son otras: los reflejos se rehacen cuando cambia. */
export const versionDeNubes = { valor: 0 };

/**
 * Agrega las nubes al color `col` del cielo en la dirección `d` (GLSL; va después de `CIELO_GLSL`). `queda`: cuánto del cielo de atrás se ve. Con
 * `NUBES_SUAVES` los bordes salen más cuidados: lo usa el cielo que se ve; a un reflejo no le hace falta.
 */
export const NUBES_GLSL = /* glsl */ `
uniform sampler2D nubesA;
uniform sampler2D nubesB;
uniform float nubesMezcla;
uniform float nubesHay;
uniform vec2 nubesCorreA;
uniform vec2 nubesCorreB;
uniform vec3 nubesSol;
uniform vec3 nubesCielo;
${MAPA_GLSL}
#ifdef NUBES_SUAVES
// Cada punto del mapa ocupa varios píxeles de la pantalla. Con una curva cúbica (cuatro lecturas en lugar de una) el borde de una nube no hace escalones.
vec4 leerNubes( sampler2D mapa, vec2 uv ) {
  vec2 tam = vec2( textureSize( mapa, 0 ) ), p = uv * tam - 0.5, f = fract( p ), q = 1.0 - f;
  vec2 b = ( 4.0 - 3.0 * f * f * ( 2.0 - f ) ) / 6.0, ab = b + q * q * q / 6.0;
  vec2 desde = ( p - f - 0.5 + b / ab ) / tam, hasta = ( p - f + 1.5 + f * f * f / 6.0 / ( 1.0 - ab ) ) / tam;
  return mix(
    mix( texture2D( mapa, hasta ), texture2D( mapa, vec2( desde.x, hasta.y ) ), ab.x ),
    mix( texture2D( mapa, vec2( hasta.x, desde.y ) ), texture2D( mapa, desde ), ab.x ), ab.y );
}
#else
  #define leerNubes( mapa, uv ) texture2D( mapa, uv )
#endif
vec4 nubesDelMapa( sampler2D mapa, vec3 d, vec2 corre ) {
  if ( corre.x != 0.0 || corre.y != 0.0 ) {
    // dónde estaba esa nube cuando se calculó el mapa
    float t = 3.4 / ( d.y + sqrt( d.y * d.y + 6.8 * ( 1.0 - d.y * d.y ) / 12720.0 ) );
    vec2 p = d.xz * t + corre;
    d = normalize( vec3( p.x, max( 1.7 - dot( p, p ) / 12720.0, 0.0001 ), p.y ) );
  }
  return leerNubes( mapa, mapaDelCielo( d ) );
}
vec3 conNubes( vec3 col, vec3 d, out float queda ) {
  queda = 1.0;
  if ( nubesHay <= 0.0 || d.y <= 0.0 ) return col;
  vec4 n = nubesDelMapa( nubesA, d, nubesCorreA );
  if ( nubesMezcla > 0.0 ) n = mix( n, nubesDelMapa( nubesB, d, nubesCorreB ), nubesMezcla );
  float hay = nubesHay * smoothstep( 0.0, 0.012, d.y );
  queda = mix( 1.0, n.z, hay );
  vec3 aire = exp( - n.w * vec3( ${BRUMA_NUBES.map((v) => v.toFixed(3)).join(", ")} ) );
  return col * queda + hay * mix( col * ( 1.0 - n.z ), nubesSol * n.x + nubesCielo * n.y, aire );
}
vec3 conNubes( vec3 col, vec3 d ) { float queda; return conNubes( col, d, queda ); }`;

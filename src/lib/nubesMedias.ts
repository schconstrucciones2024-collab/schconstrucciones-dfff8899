import type { Rgb } from "./atmosfera";

/**
 * Las nubes en promedio: cuánta luz agregan al cielo según la altura a la que se mira, sin importar dónde está cada una. Hace falta donde se
 * suman muchas direcciones a la vez: la luz que reciben las paredes y el reflejo del cielo en el mar lejano, donde cada píxel junta miles de
 * olas. Las cantidades salen de promediar todo alrededor el mapa que calcula la placa (`cielo/nubesGlsl.ts`): cerca del horizonte se ven
 * más, una detrás de otra.
 */
const ARRIBA = 0.035,
  ABAJO = 0.19,
  /** Con cuánta altura (rad) dejan de encimarse. */
  CAE = 0.28,
  /** Por cada parte de luz del cielo que devuelven, cuánta del sol y cuánto cielo tapan. */
  DEL_SOL = 0.19,
  TAPAN = 1.35,
  /** Distancia a las que se ven mirando hacia arriba (km). */
  LEJOS = 1.6;
/** Cuánto pierde por kilómetro la luz de una nube en el camino hasta acá: de lejos se funden con el horizonte. */
export const BRUMA_NUBES: Rgb = [0.021, 0.027, 0.045];

/** Suma a `cielo` (el color del cielo despejado a la altura de seno `y`) las nubes que hay en promedio a esa altura. */
export function sumarNubes(cielo: Rgb, y: number, delSol: Rgb, delCielo: Rgb): Rgb {
  if (y <= 0) return cielo;
  const hay = ARRIBA + ABAJO * Math.exp(-Math.asin(Math.min(y, 1)) / CAE),
    km = LEJOS / Math.max(y, 0.03);
  for (let c = 0; c < 3; c++) {
    const llega = Math.exp(-km * BRUMA_NUBES[c]!);
    cielo[c]! += llega * hay * (DEL_SOL * delSol[c]! + delCielo[c]! - TAPAN * cielo[c]!);
  }
  return cielo;
}

const f = (v: number) => v.toFixed(4);
/** Lo mismo para la placa. Usa los uniforms de las nubes (ver `cieloUniforms.ts`). */
export const NUBES_MEDIAS_GLSL = /* glsl */ `
vec3 conNubesMedias( vec3 col, float y ) {
  y = clamp( y, 0.03, 1.0 );
  float hay = nubesHay * ( ${f(ARRIBA)} + ${f(ABAJO)} * exp( - asin( y ) / ${f(CAE)} ) );
  vec3 llega = exp( - ${f(LEJOS)} / y * vec3( ${BRUMA_NUBES.map(f).join(", ")} ) );
  return col + llega * hay * ( ${f(DEL_SOL)} * nubesSol + nubesCielo - ${f(TAPAN)} * col );
}`;

import type { Point } from "@/config/geometry";
import { LANDSCAPE, clearingDistance, smoothstep, type CostaDelBioma } from "./landscape";

/**
 * Lo que comparten los paisajes con mar (la costa de médanos y Punta del Diablo): las coordenadas de la costa y las cuentas de la
 * orilla. El mar queda siempre para el mismo lado del paisaje; lo que la persona elige es cuánto se gira todo alrededor de la casa.
 */

/** Hacia dónde queda el mar (unitario): al fondo de la vista de entrada, un poco a la derecha. */
export const RUMBO_MAR = { x: 0.342, z: -0.9397 } as const;

/** Coordenadas de la costa: `s`, distancia hacia el mar, y `t`, a lo largo de la orilla (crece hacia la derecha, mirando al mar). */
export const enCosta = (x: number, z: number) => ({
  s: x * RUMBO_MAR.x + z * RUMBO_MAR.z,
  t: -x * RUMBO_MAR.z + z * RUMBO_MAR.x,
});
/** Punto del terreno que está en (`s`, `t`). */
export const desdeCosta = (s: number, t: number) => ({
  x: s * RUMBO_MAR.x - t * RUMBO_MAR.z,
  z: s * RUMBO_MAR.z + t * RUMBO_MAR.x,
});
/** Metros mar adentro (positivo) o tierra adentro (negativo). */
export const marAdentro = (mar: CostaDelBioma, x: number, z: number): number => mar.afuera(x, z);
/** Hacia dónde queda la tierra desde un punto (largo 1, en las coordenadas del paisaje): la orilla da vueltas. */
export function tierraAdentro(mar: CostaDelBioma, x: number, z: number): Point {
  const e = 0.6,
    gx = mar.afuera(x - e, z) - mar.afuera(x + e, z),
    gz = mar.afuera(x, z - e) - mar.afuera(x, z + e),
    l = Math.hypot(gx, gz);
  return l > 1e-6 ? { x: gx / l, z: gz / l } : { x: -RUMBO_MAR.x, z: -RUMBO_MAR.z };
}

/** La costa de un paisaje con la orilla casi derecha: a cada punto `t` le corresponde una sola distancia `s`. */
export const costaDerecha = (nivel: number, orilla: (t: number) => number): CostaDelBioma => ({
  nivel,
  orilla,
  afuera: (x, z) => {
    const { s, t } = enCosta(x, z);
    return s - orilla(t);
  },
});

/** 1 fuera del lote, 0 adentro, con una transición de `ancho` metros: el lote queda siempre plano. */
export const fueraDelLote = (x: number, z: number, ancho: number) =>
  smoothstep(LANDSCAPE.flat, LANDSCAPE.flat + ancho, clearingDistance(x, z));

/** Lo que asoma de `v` por encima de cero, con el arranque redondeado: una loma sale del llano sin quiebre. */
export const loma = (v: number, suave = 0.05) => (v + Math.sqrt(v * v + suave * suave)) / 2;

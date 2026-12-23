import { LANDSCAPE, clearingDistance, smoothstep, type CostaDelBioma } from "./landscape";

/**
 * Lo que comparten los paisajes con mar (la costa de médanos y la punta de rocas): las coordenadas de la costa y las cuentas de la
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
export function marAdentro(mar: CostaDelBioma, x: number, z: number): number {
  const { s, t } = enCosta(x, z);
  return s - mar.orilla(t);
}

/** 1 fuera del lote, 0 adentro, con una transición de `ancho` metros: el lote queda siempre plano. */
export const fueraDelLote = (x: number, z: number, ancho: number) =>
  smoothstep(LANDSCAPE.flat, LANDSCAPE.flat + ancho, clearingDistance(x, z));

/** Lo que asoma de `v` por encima de cero, con el arranque redondeado: una loma sale del llano sin quiebre. */
export const loma = (v: number, suave = 0.05) => (v + Math.sqrt(v * v + suave * suave)) / 2;

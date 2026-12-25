import { smoothstep } from "./landscape";
import { aLaLinea } from "./litoral";

/**
 * Calles de arena y sendas del entorno Punta del Diablo, en las coordenadas de la costa (`s`, hacia el mar; `t`, hacia la derecha). El
 * trazado es inventado: del lugar toma que las calles son de arena, sin cordón ni vereda, y que una baja hasta la playa de las barcas.
 */
/** Calles de arena del pueblo, en las coordenadas de la costa. La primera pasa por detrás del lote y baja a la playa de las barcas. */
export const CALLES: readonly { ancho: number; puntos: readonly (readonly [number, number])[] }[] =
  [
    {
      ancho: 5.6,
      puntos: [
        [-120, -300],
        [-86, -210],
        [-62, -130],
        [-52, -70],
        [-50, -20],
        [-48, 22],
        [-38, 52],
        [-16, 76],
        [14, 90],
        [44, 96],
        [70, 92],
      ],
    },
    {
      ancho: 4.6,
      puntos: [
        [14, 90],
        [26, 112],
        [40, 128],
        [62, 134],
        [84, 128],
      ],
    },
    {
      ancho: 4.6,
      puntos: [
        [-48, 22],
        [-84, 34],
        [-130, 44],
        [-200, 52],
        [-300, 60],
      ],
    },
    {
      ancho: 4.4,
      puntos: [
        [-16, 76],
        [-34, 104],
        [-58, 132],
        [-84, 158],
        [-104, 186],
      ],
    },
    {
      ancho: 4.4,
      puntos: [
        [-52, -70],
        [-96, -78],
        [-150, -84],
        [-230, -88],
      ],
    },
  ];
/** Senda de la casa a la playa, por el abra del médano. */
export const SENDA: readonly (readonly [number, number])[] = [
  [13, 3],
  [24, 6],
  [34, 5],
  [46, 7],
  [56, 6],
];

/** Cuánto de calle hay en un lugar (0–1). */
export function calleEn(s: number, t: number): number {
  let k = 0;
  if (s < 110 && s > -310 && t > -310 && t < 200)
    for (const { ancho, puntos } of CALLES)
      k = Math.max(k, 1 - smoothstep(ancho * 0.34, ancho * 0.72, aLaLinea(puntos, s, t).d));
  if (s > 8 && s < 60 && Math.abs(t - 5) < 6)
    k = Math.max(k, 0.7 * (1 - smoothstep(0.5, 1.7, aLaLinea(SENDA, s, t).d)));
  return k;
}

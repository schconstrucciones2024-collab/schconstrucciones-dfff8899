import type { Color } from "@/lib/pueblo";

/** Los tintes que comparten las casas, los cercos y las barcas del pueblo (ver `Malla.pinta`). */
export const VIDRIO: Color = [0.035, 0.045, 0.05],
  MADERA: Color = [0.95, 0.92, 0.88],
  MADERA_NUEVA: Color = [0.86, 0.62, 0.4],
  HIERRO: Color = [0.07, 0.07, 0.075],
  BLANCO: Color = [0.78, 0.76, 0.71];
export const por = (c: Color, k: number): Color => [c[0] * k, c[1] * k, c[2] * k];
/** La foto de las tablas es gris: este tinte la lleva al color de una madera pintada. */
export const pintada = (c: Color): Color => [c[0] * 2.2, c[1] * 2.4, c[2] * 2.5];

import type { FinishId } from "@/config/materials";

/** Pintura de los contramarcos, el alféizar, los esquineros y la cenefa (madera pintada, satinada). */
export const TRIM_COLOR = "#e9e7e1";
/** Marco de las puertas de madera y zócalos de las terminaciones de madera: liso, un punto más oscuro que la hoja. */
export const FRAME_WOOD = "#a87d55";
/** Pintura de los marcos de puerta y zócalos en las terminaciones de paredes lisas. */
export const PAINTED_TRIM = "#e9e7e2";
/** Las puertas interiores van pintadas en las terminaciones de paredes lisas; en las de madera, de madera. */
export const PAINTED_DOORS: ReadonlySet<FinishId> = new Set(["moderna", "esencial", "clasica"]);
/** Color de los marcos de puerta y zócalos interiores según la terminación. */
export const woodTrimColor = (finish: FinishId) =>
  PAINTED_DOORS.has(finish) ? PAINTED_TRIM : FRAME_WOOD;

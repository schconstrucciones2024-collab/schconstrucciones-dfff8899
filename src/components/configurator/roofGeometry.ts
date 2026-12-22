import { offsetContour } from "@/config/geometry";
import {
  GABLE_OVERLAP,
  ROOF_TRIM,
  fasciaGeometry,
  flashingGeometry,
  flatSheetGeometry,
  gableGeometry,
  ridgeGeometry,
  sheetGeometry,
  soffitGeometry,
} from "@/config/roofMeshes";
import { ROOF_SEAT, gableWalls, roofLift, roofShape, type RoofShape } from "@/config/roofShape";
import { exteriorThickness } from "@/config/systems";
import { TOP_WALL_HEIGHT, type HouseConfig } from "@/store/useConfigurator";

/**
 * Techo de las casas livianas (woodframe), separado del componente para poder probarlo: los faldones de chapa, las paredes que
 * siguen hasta el techo y sus remates. La forma sale de `roofShape` (compartida con la construcción tradicional). Las coordenadas
 * son las de la casa y las alturas empiezan en 0 sobre el borde superior del muro (`TOP_WALL_HEIGHT` sobre el piso de la última
 * planta).
 */
export { GABLE_OVERLAP, ROOF_SEAT, ROOF_TRIM, roofLift };

export type RoofConfig = Pick<
  HouseConfig,
  "contour" | "roofType" | "roofPitch" | "roofDirection" | "overhang" | "finish"
>;

/** Forma del techo de una casa liviana: el alero se mide desde el eje del muro. */
export function woodframeRoof(c: RoofConfig): RoofShape {
  return roofShape({
    contour: c.contour,
    roofType: c.roofType,
    roofPitch: c.roofPitch,
    roofDirection: c.roofDirection,
    reach: c.overhang,
    thickness: exteriorThickness(c.finish),
  });
}

export function buildRoofGeometry(c: RoofConfig, shape = woodframeRoof(c)) {
  return {
    g: sheetGeometry(shape),
    flat: flatSheetGeometry(shape),
    ends: gableGeometry(
      gableWalls(shape, c.contour, exteriorThickness(c.finish)),
      c.contour,
      TOP_WALL_HEIGHT,
    ),
  };
}

/**
 * Remates del techo de chapa: la cenefa en todo el borde (aleros y frontones), el cielorraso del alero (por debajo del faldón,
 * desde la cara exterior del muro hasta la cenefa), la cumbrera sobre las aristas altas y la babeta de los bordes inclinados.
 * Le dan al techo su espesor: sin ellos la chapa se ve como una hoja de papel.
 */
export function buildRoofTrim(c: RoofConfig, shape = woodframeRoof(c)) {
  return {
    fascia: fasciaGeometry(shape),
    soffit: soffitGeometry(shape, offsetContour(c.contour, exteriorThickness(c.finish) / 2)),
    ridge: ridgeGeometry(shape),
    flashing: flashingGeometry(shape),
  };
}

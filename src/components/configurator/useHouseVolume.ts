import { useMemo } from "react";
import { GEOMETRY, bounds } from "@/config/geometry";
import { FLOOR_BASE, FLOOR_STEP, useConfigurator } from "@/store/useConfigurator";
import type { HouseVolume } from "@/lib/cameraViews";
import { SEPARACION, anchoSumado } from "@/lib/mallaReferencia";
import { mallaAlLado, useFotosCasa } from "@/store/useFotosCasa";

/** Huella, posición, giro y altura de la casa tal como están en el diseño (para cámara y vegetación). */
export function useHouseVolume(): HouseVolume {
  const contour = useConfigurator((s) => s.config.contour),
    position = useConfigurator((s) => s.config.position),
    rotation = useConfigurator((s) => s.config.rotation),
    floors = useConfigurator((s) => s.config.floors);
  return useMemo(() => ({ contour, position, rotation, height: FLOOR_BASE + floors * FLOOR_STEP + (GEOMETRY.topWallHeight - GEOMETRY.wallHeight) }), [contour, position, rotation, floors]);
}

/** Lugar que ocupa la malla hecha desde fotos cuando se muestra al lado de la casa (si no, `null`), para que tampoco la tape la vegetación. */
export function useVolumenDeMalla(): HouseVolume | null {
  const house = useHouseVolume(),
    escala = useFotosCasa(mallaAlLado);
  return useMemo(() => {
    if (!escala) return null;
    const { maxX, minZ, maxZ, width } = bounds(house.contour),
      hasta = maxX + anchoSumado(width, escala),
      desde = maxX + SEPARACION;
    return {
      ...house,
      height: house.height * escala,
      contour: [{ x: desde, z: minZ }, { x: hasta, z: minZ }, { x: hasta, z: maxZ }, { x: desde, z: maxZ }],
    };
  }, [house, escala]);
}

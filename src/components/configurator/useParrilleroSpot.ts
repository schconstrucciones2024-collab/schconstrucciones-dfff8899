import { useMemo } from "react";
import { parrilleroRects, toWorld as frameToHouse } from "@/config/parrilleroGeometry";
import type { ParrilleroSpot } from "@/lib/cameraViews";
import { isDay, rakingHour, formatHour } from "@/lib/skyModel";
import { toWorld } from "@/lib/vegetation";
import { useConfigurator } from "@/store/useConfigurator";
import { useEntorno } from "@/store/useEntorno";
import { useParrilleroInfo } from "./useParrilleroInfo";

/** Dónde quedó el parrillero en el mundo (movido, girado y con la altura de su base), para llevar la cámara hasta él. */
export function useParrilleroSpot(): ParrilleroSpot | null {
  const c = useConfigurator((s) => s.config),
    { frame, pose, relation } = useParrilleroInfo(c),
    { enabled, side } = c.parrillero,
    { position, rotation } = c,
    lift = relation.lift;
  return useMemo(() => {
    if (!enabled || !frame) return null;
    const rects = parrilleroRects(side, frame.length, pose),
      house = { position, rotation },
      center = toWorld(frameToHouse(frame, rects.center.x, rects.center.z), house),
      // Ejes del parrillero en el marco de la casa (los mismos giros que `ParrilleroScene`), llevados al mundo.
      angle = Math.atan2(-frame.right.z, frame.right.x) + rects.angle,
      dir = (x: number, z: number) =>
        toWorld(
          {
            x: x * Math.cos(angle) + z * Math.sin(angle),
            z: -x * Math.sin(angle) + z * Math.cos(angle),
          },
          { position: { x: 0, z: 0 }, rotation },
        );
    return { center, facing: dir(rects.mouth, 0), along: dir(0, 1), lift };
  }, [enabled, frame, side, pose, position, rotation, lift]);
}

/** Lleva la cámara al parrillero y, de día, pone la hora en la que el sol le da de costado a la boca. */
export function verParrillero(spot: ParrilleroSpot) {
  const { view, setView } = useConfigurator.getState(),
    e = useEntorno.getState();
  if (view !== "exterior") setView("exterior");
  if (isDay(e.hour)) {
    const hour = rakingHour(spot.facing);
    if (hour !== e.hour) {
      e.setHour(hour);
      e.setNotice(
        `Parrillero con la luz de las ${formatHour(hour)}, cuando el sol le da de costado. Podés cambiar la hora en Día y noche.`,
      );
    }
  }
  e.goTo("parrillero");
}

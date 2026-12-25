import { useMemo } from "react";
import { escenarioDe, type Escenario, type Giro } from "@/config/escenarios";
import { BIOMAS } from "@/lib/biomas";
import type { Bioma, LandscapeLevel } from "@/lib/landscape";
import { useEntorno } from "@/store/useEntorno";
import { useRenderFx } from "@/store/useRenderFx";

/** Calidad del paisaje: la de render, sin Ultra en equipos limitados (celulares, pocos núcleos). */
export function useLandscapeLevel(): LandscapeLevel {
  const quality = useRenderFx((s) => s.quality);
  const limited = useRenderFx((s) => s.limits.limited);
  return limited && quality === "ultra" ? "alto" : quality;
}

/** Entorno que está a la vista, con su bioma y su giro alrededor de la casa. */
export function useEscenarioVisto(): { escenario: Escenario; bioma: Bioma; giro: Giro } {
  const id = useEntorno((s) => s.escenarioVisto),
    giro = useEntorno((s) => s.escenarioGiro);
  return useMemo(() => ({ escenario: escenarioDe(id), bioma: BIOMAS[id], giro }), [id, giro]);
}
/** Giro en radianes para el grupo de three.js que lleva todo el paisaje. */
export const giroRad = (giro: Giro) => (giro * Math.PI) / 180;

import { useMemo } from "react";
import { DECK_WALL, deckPlacement, resolveDeck } from "@/config/deckGeometry";
import { OPENINGS_CATALOG } from "@/config/openingsCatalog";
import { exteriorThickness } from "@/config/systems";
import { alPaisaje } from "@/config/escenarios";
import { apoyoDe, conApoyo, type Apoyo } from "@/lib/apoyo";
import { toWorld } from "@/lib/vegetation";
import { useConfigurator } from "@/store/useConfigurator";
import { useHouseVolume } from "../useHouseVolume";
import { useParrilleroInfo } from "../useParrilleroInfo";
import { useEscenarioVisto } from "./escenarioVisto";

/** Dónde apoya la casa del diseño, con su deck y su parrillero, en las coordenadas del paisaje. */
export function useApoyo(): Apoyo {
  const c = useConfigurator((s) => s.config),
    house = useHouseVolume(),
    { giro } = useEscenarioVisto(),
    { status } = useParrilleroInfo(c);
  return useMemo(() => {
    const espesor = exteriorThickness(c.finish),
      deck = resolveDeck(c.deck, c.contour, espesor),
      puerta = c.openings.find(
        (o) => o.floor === 0 && o.wall === DECK_WALL && OPENINGS_CATALOG[o.type].door,
      ),
      lugar = deck.enabled
        ? deckPlacement(c.contour, espesor, deck, puerta ? puerta.offset : null)
        : null;
    return apoyoDe(
      house,
      giro,
      [...(lugar?.corners ?? []), ...status.corners].map((p) => toWorld(p, house)),
    );
  }, [c.finish, c.deck, c.contour, c.openings, house, giro, status.corners]);
}

/** Altura de lo que se pisa en un punto del mundo (no del paisaje), con la casa puesta. */
export function useSuelo(): (x: number, z: number) => number {
  const { bioma, giro } = useEscenarioVisto(),
    apoyo = useApoyo();
  return useMemo(() => {
    const altura = conApoyo(bioma, apoyo);
    return (x, z) => {
      const p = alPaisaje(x, z, giro);
      return altura(p.x, p.z);
    };
  }, [bioma, giro, apoyo]);
}

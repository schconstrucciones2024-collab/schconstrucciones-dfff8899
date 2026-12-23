import type { Point } from "@/config/geometry";
import { DEFAULT_DECK, type DeckConfig } from "@/config/deck";
import { DECK_WALL, deckPlacement, resolveDeck } from "@/config/deckGeometry";
import { PLAN_CATALOG } from "@/config/layoutProposals";
import { OPENINGS_CATALOG } from "@/config/openingsCatalog";
import { exteriorThickness } from "@/config/systems";
import { hojas, type Abertura } from "@/lib/aberturas";
import type { MundoPaseo } from "@/lib/paseo";
import { indiceDeSolidos, type Solido } from "@/lib/solidos";
import {
  aberturasDeLaCasa,
  solidosDeLaCasa,
  type DeckEnPlanta,
} from "@/components/configurator/mundoDePaseo";
import { buildLayoutProposal, initialConfig, type HouseConfig } from "@/store/useConfigurator";

/** Casas armadas para caminarlas en los tests: sobre terreno liso, sin árboles, con las puertas donde se pida. */
export type CasaCaminable = {
  c: HouseConfig;
  solidos: Solido[];
  aberturas: Abertura[];
  /** `abierta`: cuánto está abierta cada una (0 a 1), todas igual o según su id. */
  mundo: (abierta: number | ((id: string) => number)) => MundoPaseo;
};

export const conDeck = (c: HouseConfig, deck: Partial<DeckConfig>): HouseConfig => ({
  ...c,
  deck: { ...DEFAULT_DECK, enabled: true, ...deck },
});
function deckDe(c: HouseConfig): DeckEnPlanta | null {
  const espesor = exteriorThickness(c.finish),
    deck = resolveDeck(c.deck, c.contour, espesor);
  if (!deck.enabled) return null;
  const puerta = c.openings.find(
      (o) => o.floor === 0 && o.wall === DECK_WALL && OPENINGS_CATALOG[o.type].door,
    ),
    lugar = deckPlacement(c.contour, espesor, deck, puerta ? puerta.offset : null);
  return lugar ? { deck, lugar, obstaculo: null } : null;
}
export function casaCaminable(c: HouseConfig): CasaCaminable {
  const solidos = solidosDeLaCasa(c, deckDe(c), []),
    aberturas = aberturasDeLaCasa(c, solidos),
    cerca = indiceDeSolidos(solidos);
  return {
    c,
    solidos,
    aberturas,
    mundo: (a) => ({
      solidos: cerca,
      hojas: aberturas.flatMap((o) => hojas(o, typeof a === "number" ? a : a(o.id))),
      troncos: () => [],
      suelo: () => 0,
      limite: 60,
      agua: null,
    }),
  };
}

const limites = (c: HouseConfig, aire: number) => ({
  x0: Math.min(...c.contour.map((p) => p.x)) - aire,
  x1: Math.max(...c.contour.map((p) => p.x)) + aire,
  z0: Math.min(...c.contour.map((p) => p.z)) - aire,
  z1: Math.max(...c.contour.map((p) => p.z)) + aire,
});
export const limitesDe = (c: HouseConfig) => limites(c, 5);
/** Un lugar del terreno, al costado de la casa. */
export const afuera = (c: HouseConfig): Point => ({ x: limites(c, 4).x1, z: limites(c, 4).z1 });

/** Las casas de arranque y todas las distribuciones del catálogo. */
export const CASAS: [string, HouseConfig][] = [
  ["inicial woodframe", initialConfig("woodframe")],
  ["inicial tradicional", initialConfig("tradicional")],
  ...PLAN_CATALOG.map((p): [string, HouseConfig] => [
    `${p.system ?? "woodframe"} ${p.id}`,
    buildLayoutProposal(initialConfig(p.system ?? "woodframe"), p),
  ]),
];

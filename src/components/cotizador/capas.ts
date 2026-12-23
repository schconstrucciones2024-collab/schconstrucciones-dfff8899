import type { DeckConfig } from "@/config/deck";
import type { ExtraId } from "@/config/extras";
import {
  PAINT_TEXTOS,
  estimatePaintSurfaces,
  paintIsActive,
  type PaintConfig,
} from "@/config/paint";
import { PARRILLERO_NOMBRES, parrilleroIsActive, type ParrilleroConfig } from "@/config/parrillero";
import {
  calculateLogistics,
  deckExtra,
  estimateFor,
  formatUSD,
  getLogisticsZone,
  paintCounts,
  paintExtra,
  parrilleroExtra,
  rateFor,
  withExtras,
  type Areas,
  type Category,
  type LogisticsSelection,
  type SystemId,
} from "@/lib/cotizador";

/** Todo lo elegido en el cotizador, menos la terminación. */
export type Cotizacion = {
  areas: Areas;
  logistics: LogisticsSelection;
  system: SystemId;
  deck: DeckConfig;
  paint: PaintConfig;
  parrillero: ParrilleroConfig;
};

/** Una capa de la cuenta: qué es, cuánto suma y cómo se lee. `valor` en null: todavía no tiene precio (se cotiza aparte). */
export type Capa = {
  id: "obra" | "logistica" | ExtraId;
  nombre: string;
  detalle: string;
  valor: number | null;
  texto: string;
  puesta: boolean;
};

/**
 * La cuenta de una opción, separada en capas: obra base, logística y cada extra. Es solo la presentación: los importes salen
 * de `lib/cotizador.ts` y el total es el mismo que va en el resumen de WhatsApp.
 */
export function capasDe(
  c: Cotizacion,
  category: Category,
): { capas: Capa[]; total: number | null; hayExtras: boolean } {
  const m2 = c.areas[category.id] ?? 0,
    base = estimateFor(category, m2),
    log = calculateLogistics(base, c.logistics),
    zona = getLogisticsZone(c.logistics.zoneId),
    dq = deckExtra(c.deck, c.logistics),
    pq = paintExtra(c.paint, category.id, estimatePaintSurfaces(m2, c.system), c.logistics),
    rq = parrilleroExtra(c.parrillero, c.logistics),
    conPintura = paintIsActive(c.paint),
    conParrillero = parrilleroIsActive(c.parrillero),
    aparte = "A cotizar";
  // La logística de los extras ya va adentro de cada extra: la capa "Logística" es la de la obra.
  const plata = (v: number | null) => (v === null ? aparte : formatUSD(v));
  const capas: Capa[] = [
    {
      id: "obra",
      nombre: "Obra base",
      detalle: `${m2} m² × ${formatUSD(rateFor(category.id, category.price, m2))}`,
      valor: base,
      texto: formatUSD(base),
      puesta: true,
    },
    {
      id: "logistica",
      nombre: "Logística",
      detalle: log.separateTrip
        ? "El viaje se cotiza aparte"
        : log.percentage === 0
          ? "Sin costo en Punta del Diablo"
          : `${zona.label}, ${log.percentage}% de la obra`,
      valor: log.surcharge,
      texto: plata(log.surcharge),
      puesta: log.percentage > 0,
    },
    {
      id: "deck",
      nombre: c.deck.roofed ? "Deck techado" : "Deck y techado",
      detalle: c.deck.enabled ? `${String(dq.area).replace(".", ",")} m²` : "Opcional",
      valor: c.deck.enabled ? dq.total : 0,
      texto: plata(dq.total),
      puesta: c.deck.enabled,
    },
    {
      id: "pintura",
      nombre: "Pintura",
      detalle: !conPintura
        ? "Opcional"
        : pq.pending
          ? "El revoque se presupuesta aparte"
          : "Mano de obra y materiales",
      valor: conPintura ? (paintCounts(pq) ? pq.total : null) : 0,
      texto: paintCounts(pq) ? plata(pq.total) : PAINT_TEXTOS.aCotizar,
      puesta: conPintura,
    },
    {
      id: "parrillero",
      nombre: "Parrillero",
      detalle: conParrillero ? PARRILLERO_NOMBRES[c.parrillero.finish] : "Opcional",
      valor: conParrillero ? rq.total : 0,
      texto: plata(rq.total),
      puesta: conParrillero,
    },
  ];
  return {
    capas,
    total: withExtras(log.total, dq, pq, rq).totalConExtras,
    hayExtras: c.deck.enabled || conPintura || conParrillero,
  };
}

/** "Moderna cuesta USD 3.000 más que Rústica y Allwood, USD 5.400 más que Moderna": diferencias de obra base. */
export function diferencias(filas: { nombre: string; base: number }[]): string {
  const orden = [...filas].sort((a, b) => a.base - b.base);
  const frases = orden
    .slice(1)
    .map(
      (f, i) =>
        `${f.nombre} cuesta ${formatUSD(f.base - orden[i].base)} más que ${orden[i].nombre}`,
    );
  return frases.length < 2
    ? frases.join("")
    : `${frases.slice(0, -1).join(", ")} y ${frases[frases.length - 1]}`;
}

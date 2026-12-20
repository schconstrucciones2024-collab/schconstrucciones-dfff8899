// Reglas del diseñador de casas de la app: medidas, superficie, aberturas y resumen. Sin React ni three, para poder probarlas.
import { LOGISTICS_ZONES, SYSTEMS, formatUSD, quote, type SystemId, type ZoneId } from "./cotizador";

export type RoofId = "dos-aguas" | "un-agua" | "plano";
export const ROOFS: { id: RoofId; label: string }[] = [
  { id: "dos-aguas", label: "2 aguas" },
  { id: "un-agua", label: "1 agua" },
  { id: "plano", label: "Plano" },
];

export type Design = {
  /** Metros de frente. */
  frente: number;
  /** Metros de fondo. */
  fondo: number;
  plantas: 1 | 2;
  techo: RoofId;
  deck: boolean;
  system: SystemId;
  category: Record<SystemId, string>;
  zone: ZoneId;
};

export const LIMITS = { frente: { min: 4, max: 14 }, fondo: { min: 4, max: 16 } } as const;
/** Altura de cada planta en la vista, en metros. Es una representación: la altura real se define en el proyecto. */
export const STOREY_HEIGHT = 2.6;
export const DECK_DEPTH = 1.6;

export const DEFAULT_DESIGN: Design = {
  frente: 8,
  fondo: 6,
  plantas: 1,
  techo: "dos-aguas",
  deck: true,
  system: "woodframe",
  category: { woodframe: "rustica", tradicional: "esencial" },
  zone: "local",
};

const clampInt = (value: unknown, min: number, max: number, fallback: number): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

/** Devuelve siempre un diseño válido, también a partir de datos guardados incompletos o viejos. */
export function normalizeDesign(raw: unknown): Design {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof Design, unknown>>;
  const saved = (r.category && typeof r.category === "object" ? r.category : {}) as Partial<Record<SystemId, unknown>>;
  const category = { ...DEFAULT_DESIGN.category };
  for (const system of ["woodframe", "tradicional"] as const) {
    if (SYSTEMS[system].categories.some((c) => c.id === saved[system])) category[system] = saved[system] as string;
  }
  return {
    frente: clampInt(r.frente, LIMITS.frente.min, LIMITS.frente.max, DEFAULT_DESIGN.frente),
    fondo: clampInt(r.fondo, LIMITS.fondo.min, LIMITS.fondo.max, DEFAULT_DESIGN.fondo),
    plantas: r.plantas === 2 ? 2 : 1,
    techo: ROOFS.some((roof) => roof.id === r.techo) ? (r.techo as RoofId) : DEFAULT_DESIGN.techo,
    deck: typeof r.deck === "boolean" ? r.deck : DEFAULT_DESIGN.deck,
    system: r.system === "tradicional" ? "tradicional" : "woodframe",
    category,
    zone: LOGISTICS_ZONES.some((z) => z.id === r.zone) ? (r.zone as ZoneId) : "local",
  };
}

/** Superficie cubierta: frente por fondo, por cada planta. El deck no suma. */
export const designArea = (d: Design): number => d.frente * d.fondo * d.plantas;

export const designQuote = (d: Design) => quote(d.system, d.category[d.system], designArea(d), d.zone);

export type Wall = "frente" | "fondo" | "izquierda" | "derecha";
export type Opening = {
  wall: Wall;
  kind: "puerta" | "ventana";
  /** Planta, desde 0. */
  floor: number;
  /** Distancia del centro de la abertura al centro de la pared, en metros. */
  offset: number;
  width: number;
  height: number;
  /** Altura del borde inferior sobre el piso de su planta. */
  sill: number;
};

/** Aberturas de la vista: entrada y ventanal al frente, y una ventana por pared en cada planta. */
export function designOpenings(d: Design): Opening[] {
  const out: Opening[] = [];
  const quarter = d.frente / 4;
  const wide = Math.min(2.4, d.frente * 0.3);
  for (let floor = 0; floor < d.plantas; floor++) {
    if (floor === 0) {
      out.push({ wall: "frente", kind: "puerta", floor, offset: -quarter, width: 0.9, height: 2.05, sill: 0 });
      out.push({ wall: "frente", kind: "ventana", floor, offset: quarter, width: wide, height: 2.05, sill: 0 });
    } else {
      out.push({ wall: "frente", kind: "ventana", floor, offset: -quarter, width: 1.2, height: 1.1, sill: 0.95 });
      out.push({ wall: "frente", kind: "ventana", floor, offset: quarter, width: 1.2, height: 1.1, sill: 0.95 });
    }
    out.push({ wall: "izquierda", kind: "ventana", floor, offset: 0, width: Math.min(1.5, d.fondo * 0.3), height: 1.1, sill: 0.95 });
    out.push({ wall: "derecha", kind: "ventana", floor, offset: 0, width: Math.min(1.5, d.fondo * 0.3), height: 1.1, sill: 0.95 });
    out.push({ wall: "fondo", kind: "ventana", floor, offset: 0, width: 1.2, height: 0.6, sill: 1.45 });
  }
  return out;
}

/** Texto del diseño para acompañar una consulta. */
export function designSummary(d: Design): string {
  const q = designQuote(d);
  const roof = ROOFS.find((r) => r.id === d.techo)?.label ?? "";
  const lines = [
    "Diseño armado en la app:",
    `${d.frente} m de frente × ${d.fondo} m de fondo, ${d.plantas === 2 ? "2 plantas" : "1 planta"} (${q.area} m² cubiertos)`,
    `Techo: ${roof}${d.deck ? " · con deck al frente" : ""}`,
    `${SYSTEMS[d.system].name} · ${q.category.name} · ${formatUSD(q.rate)} el m²${q.discount ? ` (descuento por superficie ${q.discount}%)` : ""}`,
    `Ubicación de la obra: ${q.zone.label}`,
  ];
  if (q.surcharge > 0) lines.push(`Costo logístico extra (${q.zone.percentage}%): ${formatUSD(q.surcharge)}`);
  lines.push(`Total estimado: ${formatUSD(q.total)}`);
  return lines.join("\n");
}

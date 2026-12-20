// Tarifas y zonas del cotizador de SCH. La fuente oficial es src/lib/cotizador.ts del sitio;
// src/test/mobileData.test.ts comprueba que estos valores coincidan con ella.

export const AREA_MIN = 10;
export const AREA_MAX = 500;
export const AREA_DEFAULT = 40;

export type SystemId = "woodframe" | "tradicional";
export type Category = { id: string; name: string; price: number; detail: string };

export const SYSTEMS: Record<SystemId, { name: string; categories: Category[] }> = {
  woodframe: {
    name: "Woodframe",
    categories: [
      { id: "rustica", name: "Rústica", price: 850, detail: "Paredes y cielorraso de chapones cepillados" },
      { id: "moderna", name: "Moderna", price: 900, detail: "Paredes y cielorraso de drywall" },
      { id: "allwood", name: "Allwood", price: 990, detail: "Paredes de tablas machimbradas de pino" },
    ],
  },
  tradicional: {
    name: "Tradicional",
    categories: [
      { id: "esencial", name: "Esencial", price: 1200, detail: "Ladrillo, revoque común y techo liviano" },
      { id: "clasica", name: "Clásica", price: 1400, detail: "Losa de hormigón armado y porcelanato" },
    ],
  },
};

/** Descuento por superficie, solo en construcción tradicional. */
export const VOLUME_TIERS = [
  { from: 90, discount: 8 },
  { from: 65, discount: 5 },
] as const;

export const LOGISTICS_ZONES = [
  { id: "local", label: "Punta del Diablo", places: "Sin costo logístico extra", percentage: 0 },
  { id: "near", label: "Hasta 50 km", places: "Chuy, Barra del Chuy, Santa Teresa", percentage: 6 },
  { id: "medium", label: "50–150 km", places: "Rocha, La Paloma", percentage: 10 },
  { id: "long", label: "150–300 km", places: "Maldonado, Punta del Este, Montevideo", percentage: 15 },
  { id: "far", label: "Más de 300 km", places: "Canelones, Soriano, litoral, norte", percentage: 19 },
] as const;
export type ZoneId = (typeof LOGISTICS_ZONES)[number]["id"];

export function clampArea(value: number): number {
  if (!Number.isFinite(value)) return AREA_DEFAULT;
  return Math.min(AREA_MAX, Math.max(AREA_MIN, Math.round(value)));
}

export const volumeDiscount = (system: SystemId, area: number): number =>
  system === "tradicional" ? (VOLUME_TIERS.find((t) => area >= t.from)?.discount ?? 0) : 0;

export function quote(system: SystemId, categoryId: string, areaInput: number, zoneId: ZoneId) {
  const categories = SYSTEMS[system].categories;
  const category = categories.find((c) => c.id === categoryId) ?? categories[0]!;
  const area = clampArea(areaInput);
  const discount = volumeDiscount(system, area);
  const rate = Math.round((category.price * (100 - discount)) / 100);
  const base = area * rate;
  const zone = LOGISTICS_ZONES.find((z) => z.id === zoneId) ?? LOGISTICS_ZONES[0];
  const surcharge = Math.round((base * zone.percentage) / 100);
  return { category, area, discount, rate, base, zone, surcharge, total: base + surcharge };
}

export function formatUSD(value: number): string {
  return "USD " + Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function quoteMessage(system: SystemId, q: ReturnType<typeof quote>): string {
  const lines = [
    "Hola SCH, hice esta cotización en la app:",
    `${SYSTEMS[system].name} · ${q.category.name} · ${q.area} m²`,
    `Precio por m²: ${formatUSD(q.rate)}${q.discount ? ` (descuento por superficie ${q.discount}%)` : ""}`,
    `Construcción: ${formatUSD(q.base)}`,
    `Ubicación de la obra: ${q.zone.label}`,
  ];
  if (q.surcharge > 0) lines.push(`Costo logístico extra (${q.zone.percentage}%): ${formatUSD(q.surcharge)}`);
  lines.push(`Total estimado: ${formatUSD(q.total)}`);
  return lines.join("\n");
}

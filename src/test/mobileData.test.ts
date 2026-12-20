import { describe, expect, it } from "vitest";
import { LOGISTICS_ZONES, SYSTEMS, estimateFor } from "@/lib/cotizador";
import { VOLUME_TIERS } from "@/config/tradicional";
import { PROJECT_FACTS } from "@/data/projectFacts";
import { SERVICE_GROUPS } from "@/data/serviceCatalog";
import * as mobile from "../../expo/lib/cotizador";
import mobileFacts from "../../expo/lib/data/obras-facts.json";
import mobileServices from "../../expo/lib/data/servicios.json";

/** La app móvil no puede importar el código del sitio: estas pruebas avisan si sus datos se desactualizan. */
describe("datos de la app móvil", () => {
  it("usa las mismas tarifas por m² que el cotizador del sitio", () => {
    for (const system of ["woodframe", "tradicional"] as const) {
      expect(mobile.SYSTEMS[system].categories.map((c) => [c.id, c.price])).toEqual(SYSTEMS[system].categories.map((c) => [c.id, c.price]));
    }
  });

  it("usa los mismos descuentos por superficie y zonas de logística", () => {
    expect(mobile.VOLUME_TIERS).toEqual(VOLUME_TIERS);
    expect(mobile.LOGISTICS_ZONES.map((z) => [z.id, z.label, z.percentage])).toEqual(LOGISTICS_ZONES.map((z) => [z.id, z.label, z.max]));
  });

  it("calcula el mismo precio que el sitio", () => {
    for (const system of ["woodframe", "tradicional"] as const) {
      for (const category of SYSTEMS[system].categories) {
        for (const area of [10, 40, 64, 65, 89, 90, 500]) {
          expect(mobile.quote(system, category.id, area, "local").base).toBe(estimateFor(category, area));
        }
      }
    }
  });

  it("muestra las mismas obras y servicios (regenerar con: bun tools/sync-mobile-data.ts)", () => {
    expect(mobileFacts).toEqual(JSON.parse(JSON.stringify(PROJECT_FACTS)));
    expect(mobileServices).toEqual(JSON.parse(JSON.stringify(SERVICE_GROUPS)));
  });
});

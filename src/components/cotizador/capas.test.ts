import { describe, expect, it } from "vitest";
import { DEFAULT_DECK } from "@/config/deck";
import { DEFAULT_PAINT } from "@/config/paint";
import { DEFAULT_PARRILLERO } from "@/config/parrillero";
import {
  AREA_MAX,
  AREA_MIN,
  DEFAULT_LOGISTICS,
  SYSTEMS,
  calculateLogistics,
  createAreas,
  estimateFor,
  type SystemId,
} from "@/lib/cotizador";
import { leeBusqueda } from "./busqueda";
import { capasDe, diferencias, type Cotizacion } from "./capas";

const SISTEMAS = Object.keys(SYSTEMS) as SystemId[];
const simple = (system: SystemId): Cotizacion => ({
  areas: createAreas(),
  logistics: DEFAULT_LOGISTICS,
  system,
  deck: { ...DEFAULT_DECK, enabled: false },
  paint: { ...DEFAULT_PAINT, enabled: false },
  parrillero: { ...DEFAULT_PARRILLERO, enabled: false },
});
const suma = (capas: { valor: number | null }[]) => capas.reduce((t, c) => t + (c.valor ?? 0), 0);

describe("la cuenta por capas", () => {
  it("sin extras ni viaje es solo la obra base", () => {
    for (const system of SISTEMAS)
      for (const categoria of SYSTEMS[system].categories) {
        const c = simple(system);
        const { capas, total, hayExtras } = capasDe(c, categoria);
        expect(capas.map((x) => x.id)).toEqual([
          "obra",
          "logistica",
          "deck",
          "pintura",
          "parrillero",
        ]);
        expect(capas.filter((x) => x.puesta).map((x) => x.id)).toEqual(["obra"]);
        expect(total).toBe(estimateFor(categoria, c.areas[categoria.id]!));
        expect(hayExtras).toBe(false);
      }
  });

  it("las capas suman lo mismo que el total que va en el resumen", () => {
    for (const system of SISTEMAS)
      for (const categoria of SYSTEMS[system].categories)
        for (const m2 of [AREA_MIN, 65, AREA_MAX]) {
          const c: Cotizacion = {
            ...simple(system),
            areas: { ...createAreas(), [categoria.id]: m2 },
            logistics: { zoneId: "medium", separateTrip: false },
            deck: { ...DEFAULT_DECK, enabled: true },
            parrillero: { ...DEFAULT_PARRILLERO, enabled: true },
          };
          const { capas, total, hayExtras } = capasDe(c, categoria);
          expect(hayExtras).toBe(true);
          expect(capas.find((x) => x.id === "logistica")!.valor).toBe(
            calculateLogistics(estimateFor(categoria, m2), c.logistics).surcharge,
          );
          expect(Math.abs(suma(capas) - total!)).toBeLessThanOrEqual(1);
        }
  });

  it("lo que se cotiza aparte no suma y deja el total sin cerrar", () => {
    const c: Cotizacion = {
      ...simple("woodframe"),
      logistics: { zoneId: "far", separateTrip: true },
    };
    const { capas, total } = capasDe(c, SYSTEMS.woodframe.categories[0]!);
    const viaje = capas.find((x) => x.id === "logistica")!;
    expect(viaje).toMatchObject({
      valor: null,
      texto: "A cotizar",
      detalle: "El viaje se cotiza aparte",
    });
    expect(total).toBeNull();
  });
});

describe("la frase que compara las opciones", () => {
  it("va de la más económica a la más cara, de a un escalón", () => {
    expect(
      diferencias([
        { nombre: "Allwood", base: 39600 },
        { nombre: "Rústica", base: 34000 },
        { nombre: "Moderna", base: 36000 },
      ]),
    ).toBe("Moderna cuesta USD 2.000 más que Rústica y Allwood cuesta USD 3.600 más que Moderna");
    expect(
      diferencias([
        { nombre: "Esencial", base: 10 },
        { nombre: "Clásica", base: 30 },
      ]),
    ).toBe("Clásica cuesta USD 20 más que Esencial");
    expect(diferencias([{ nombre: "Única", base: 10 }])).toBe("");
  });
});

describe("lo que se eligió antes de entrar al cotizador", () => {
  it("lee el sistema, la terminación y los metros de la dirección", () => {
    expect(leeBusqueda({ sistema: "woodframe", terminacion: "moderna", m2: "72" })).toEqual({
      sistema: "woodframe",
      terminacion: "moderna",
      m2: 72,
    });
    expect(leeBusqueda({ sistema: "tradicional" })).toEqual({ sistema: "tradicional" });
    expect(leeBusqueda({})).toEqual({});
  });

  it("ignora lo que no existe en vez de romper la página", () => {
    expect(leeBusqueda({ sistema: "adobe", terminacion: "moderna", m2: "mil" })).toEqual({});
    // Una terminación del otro sistema tampoco vale.
    expect(leeBusqueda({ sistema: "tradicional", terminacion: "moderna" })).toEqual({
      sistema: "tradicional",
    });
    for (const m2 of [AREA_MIN - 1, AREA_MAX + 1, 40.5, "", null, "1e9", {}])
      expect(leeBusqueda({ m2 })).toEqual({});
  });
});

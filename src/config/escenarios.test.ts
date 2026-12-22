import { describe, expect, it } from "vitest";
import { BIOMAS } from "@/lib/biomas";
import { LANDSCAPE, UNDERGROWTH_RADIUS } from "@/lib/landscape";
import { hexToRgb } from "@/lib/skyModel";
import {
  ESCENARIO_IDS,
  ESCENARIO_INICIAL,
  ESCENARIOS,
  GIROS,
  alMundo,
  alPaisaje,
  colorDelRebote,
  escenarioDe,
  normalizarGiro,
} from "./escenarios";

describe("entornos del visor", () => {
  it("son cuatro paisajes 3D, cada uno con su terreno y sin nombres repetidos", () => {
    expect(ESCENARIO_IDS).toEqual(["claro", "pradera", "costa", "monte"]);
    expect(new Set(ESCENARIOS.map((e) => e.name)).size).toBe(ESCENARIOS.length);
    for (const e of ESCENARIOS) {
      expect(BIOMAS[e.id].id).toBe(e.id);
      expect(escenarioDe(e.id)).toBe(e);
      expect(e.hint.length).toBeGreaterThan(10);
      expect(e.texto.length).toBeGreaterThan(30);
    }
    expect(escenarioDe(ESCENARIO_INICIAL).id).toBe("claro");
  });

  it("solo la costa tiene mar", () => {
    expect(ESCENARIOS.filter((e) => e.mar).map((e) => e.id)).toEqual(["costa"]);
  });

  it("la cámara se aleja lo suficiente para ver la casa entera y no llega al borde del paisaje", () => {
    for (const e of ESCENARIOS) {
      expect(e.camara.lejos, e.id).toBeGreaterThanOrEqual(40);
      expect(e.camara.lejos, e.id).toBeLessThan(BIOMAS[e.id].outer);
    }
  });

  it("se puede caminar fuera del lote, pero no más allá de donde crece el pasto", () => {
    for (const e of ESCENARIOS) {
      expect(e.camara.paseo, e.id).toBeGreaterThan(LANDSCAPE.flat);
      expect(e.camara.paseo, e.id).toBeLessThan(UNDERGROWTH_RADIUS);
    }
  });
});

describe("luz que el suelo le devuelve a la casa", () => {
  const verdor = (hex: string) => {
    const [r, g, b] = hexToRgb(hex);
    return g - (r + b) / 2;
  };
  it("manda el suelo del lote: la arena no tiñe los aleros de verde aunque alrededor haya pasto", () => {
    expect(verdor(colorDelRebote("arena", "pasto"))).toBeLessThan(
      verdor(colorDelRebote("cesped", "pasto")) * 0.5,
    );
    expect(verdor(colorDelRebote("cesped", "arena"))).toBeGreaterThan(
      verdor(colorDelRebote("arena", "arena")),
    );
  });
  it("cuando el entorno repite el suelo del lote, es exactamente ese color", () => {
    for (const lote of ["arena", "cesped"] as const)
      expect(colorDelRebote(lote, "lote")).toBe(
        colorDelRebote(lote, lote === "arena" ? "arena" : "pasto"),
      );
  });
});

describe("giro del entorno", () => {
  it("se ajusta al cuarto de vuelta más cercano: el lote es cuadrado", () => {
    expect([0, 44, 46, 180, 271, 359, -90, 450].map(normalizarGiro)).toEqual([
      0, 0, 90, 180, 270, 0, 270, 90,
    ]);
    expect(normalizarGiro(Number.NaN)).toBe(0);
    expect(new Set(GIROS.map((g) => g.id))).toEqual(new Set([0, 90, 180, 270]));
  });

  it("ida y vuelta entre la casa y el paisaje no mueve el punto", () => {
    for (const { id } of GIROS) {
      const p = alPaisaje(3.2, -7.5, id),
        q = alMundo(p.x, p.z, id);
      expect(q.x).toBeCloseTo(3.2, 12);
      expect(q.z).toBeCloseTo(-7.5, 12);
      expect(Math.hypot(p.x, p.z)).toBeCloseTo(Math.hypot(3.2, -7.5), 12);
    }
  });
});

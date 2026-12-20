import { describe, expect, it } from "bun:test";

import { DEFAULT_DESIGN, designArea, designOpenings, designQuote, designSummary, normalizeDesign } from "./disenador";

describe("diseñador", () => {
  it("la superficie es frente por fondo por planta y el deck no suma", () => {
    expect(designArea({ ...DEFAULT_DESIGN, frente: 8, fondo: 6, plantas: 1, deck: true })).toBe(48);
    expect(designArea({ ...DEFAULT_DESIGN, frente: 8, fondo: 6, plantas: 2, deck: false })).toBe(96);
  });

  it("cotiza con las tarifas del cotizador", () => {
    // 48 m² rústica a USD 850.
    expect(designQuote({ ...DEFAULT_DESIGN, frente: 8, fondo: 6 }).total).toBe(40800);
    // 96 m² tradicional esencial: USD 1200 con 8% de descuento, más 6% de logística.
    const q = designQuote({ ...DEFAULT_DESIGN, frente: 8, fondo: 6, plantas: 2, system: "tradicional", zone: "near" });
    expect(q.rate).toBe(1104);
    expect(q.total).toBe(105984 + 6359);
  });

  it("corrige diseños guardados fuera de rango o incompletos", () => {
    const d = normalizeDesign({ frente: 99, fondo: -3, plantas: 7, techo: "cupula", system: "x", category: { woodframe: "nada" }, zone: "luna" });
    expect(d).toEqual({ ...DEFAULT_DESIGN, frente: 14, fondo: 4 });
    expect(normalizeDesign(null)).toEqual(DEFAULT_DESIGN);
  });

  it("ninguna abertura se sale de su pared ni de su planta", () => {
    for (const frente of [4, 8, 14]) {
      for (const fondo of [4, 9, 16]) {
        for (const plantas of [1, 2] as const) {
          const d = { ...DEFAULT_DESIGN, frente, fondo, plantas };
          const openings = designOpenings(d);
          expect(openings.filter((o) => o.kind === "puerta")).toHaveLength(1);
          for (const o of openings) {
            const length = o.wall === "frente" || o.wall === "fondo" ? frente : fondo;
            expect(Math.abs(o.offset) + o.width / 2).toBeLessThan(length / 2);
            expect(o.sill + o.height).toBeLessThan(2.6);
            expect(o.floor).toBeLessThan(plantas);
          }
          const front = openings.filter((o) => o.wall === "frente" && o.floor === 0);
          expect(front[0]!.offset + front[0]!.width / 2).toBeLessThan(front[1]!.offset - front[1]!.width / 2);
        }
      }
    }
  });

  it("el resumen lleva medidas, sistema y total", () => {
    const text = designSummary({ ...DEFAULT_DESIGN, frente: 8, fondo: 6 });
    expect(text).toContain("8 m de frente × 6 m de fondo");
    expect(text).toContain("48 m²");
    expect(text).toContain("Total estimado: USD 40.800");
  });
});

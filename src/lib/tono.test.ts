import { describe, expect, it } from "vitest";
import { CURVA, TONO_GLSL, luzPara, tono } from "./tono";

const gris = (v: number) => tono([v, v, v])[0];

describe("curva de tono", () => {
  it("lleva el negro a negro, nunca pasa de blanco y siempre sube", () => {
    expect(gris(0)).toBe(0);
    let antes = 0;
    for (let v = 0.005; v < 40; v *= 1.15) {
      const t = gris(v);
      expect(t, `${v}`).toBeGreaterThanOrEqual(antes);
      expect(t).toBeLessThanOrEqual(1);
      antes = t;
    }
    expect(gris(40)).toBeGreaterThan(0.98);
  });
  it("en los medios tonos un color se ve casi como en la carta", () => {
    for (const v of [0.2, 0.3, 0.4, 0.5])
      expect(Math.abs(gris(v) / v - 1), `${v}`).toBeLessThan(0.08);
  });
  it("las sombras bajan con suavidad, sin cerrarse", () => {
    expect(gris(0.02)).toBeGreaterThan(0.01);
    expect(gris(0.02)).toBeLessThan(0.02);
  });
  it("lo muy claro conserva diferencias: una pared blanca al sol no se quema", () => {
    expect(gris(1)).toBeLessThan(0.88);
    expect(gris(1.4) - gris(1)).toBeGreaterThan(0.04);
  });
  it("lo muy brillante se acerca al blanco y los colores comunes no se tocan", () => {
    const fuerte = tono([12, 4, 1]),
      comun = tono([0.5, 0.25, 0.1]);
    expect(fuerte[2]).toBeGreaterThan(0.7);
    expect(comun[0] / comun[2]).toBeGreaterThan(5);
  });
  it("se puede pedir la luz que da un gris exacto", () => {
    for (const v of [0.01, 0.05, 0.2, 0.5, 0.9]) expect(gris(luzPara(v)), `${v}`).toBeCloseTo(v, 6);
  });
  it("el código para la placa usa los mismos números", () => {
    expect(TONO_GLSL).toContain("vec3 CustomToneMapping( vec3 color )");
    expect(TONO_GLSL).toContain(CURVA.medio.toFixed(4));
    expect(TONO_GLSL).toContain("toneMappingExposure");
    expect(TONO_GLSL).not.toMatch(/NaN|undefined|Infinity/);
  });
});

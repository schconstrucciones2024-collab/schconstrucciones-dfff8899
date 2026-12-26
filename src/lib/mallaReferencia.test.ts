import { describe, expect, it } from "vitest";
import { SEPARACION, anchoSumado, encajar } from "./mallaReferencia";

describe("malla de referencia", () => {
  const caja = { min: { x: -1, y: -0.5, z: -2 }, max: { x: 1, y: 0.5, z: 4 } };
  it("toma el ancho de la casa, apoya en el suelo y queda centrada", () => {
    const e = encajar(caja, 0, 8);
    expect(e.escala).toBe(4);
    expect(e.corrimiento.map((v) => v + 0)).toEqual([0, 0.5, -1]);
  });
  it("girada un cuarto de vuelta, el ancho sale del otro lado", () => {
    expect(encajar(caja, 1, 12).escala).toBe(2);
    expect(encajar(caja, 3, 12).escala).toBe(2);
  });
  it("al lado de la casa ocupa su ancho más la separación", () => {
    expect(anchoSumado(9, 1.5)).toBe(SEPARACION + 13.5);
  });
});

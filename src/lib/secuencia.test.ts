import { describe, expect, it } from "vitest";
import {
  cubre,
  fundido,
  mezclaEn,
  obraEn,
  ordenDeCarga,
  recorridoDe,
  RECORRIDO,
  reposoEn,
} from "./secuencia";

describe("secuencia de la portada", () => {
  it("va del arranque a la casa terminada y vuelve", () => {
    expect(obraEn(0)).toBe(0);
    expect(obraEn(RECORRIDO.arranque)).toBe(0);
    expect(obraEn(RECORRIDO.final)).toBe(1);
    expect(obraEn(1)).toBe(1);
    for (const p of [0, 0.2, 0.55, 1]) expect(obraEn(recorridoDe(p))).toBeCloseTo(p, 6);
  });

  it("baja todos los cuadros una sola vez, empezando por los extremos", () => {
    for (const n of [0, 1, 2, 5, 28, 29]) {
      const orden = ordenDeCarga(n);
      expect(orden).toHaveLength(n);
      expect(new Set(orden).size).toBe(n);
    }
    expect(ordenDeCarga(9).slice(0, 5)).toEqual([8, 0, 4, 2, 6]);
  });

  it("mezcla los dos cuadros listos más cercanos", () => {
    const cuadros = [0.1, 0.3, 0.5, 1];
    expect(mezclaEn(0.4, cuadros, () => true)).toEqual({ a: 1, b: 2, t: expect.closeTo(0.5, 6) });
    // si falta uno, usa los que tiene a cada lado
    expect(mezclaEn(0.4, cuadros, (i) => i !== 2)).toEqual({
      a: 1,
      b: 3,
      t: expect.closeTo(1 / 7, 6),
    });
    expect(mezclaEn(0.05, cuadros, () => true)).toEqual({ a: 0, b: 0, t: 0 });
    expect(mezclaEn(1, cuadros, () => true)).toEqual({ a: 3, b: 3, t: 0 });
    expect(mezclaEn(0.4, cuadros, () => false)).toBeNull();
  });

  it("funde en el medio y deja un solo cuadro el resto del tiempo", () => {
    for (const t of [0, 0.1, 0.2]) expect(fundido(t)).toBe(0);
    expect(fundido(0.5)).toBeCloseTo(0.5, 6);
    for (const t of [0.8, 0.9, 1]) expect(fundido(t)).toBe(1);
    for (let t = 0; t < 1; t += 0.05) expect(fundido(t + 0.05)).toBeGreaterThanOrEqual(fundido(t));
  });

  it("al detenerse queda en un cuadro entero, sin saltar a uno lejano", () => {
    const cuadros = [0.1, 0.3, 0.5, 1];
    const todos = () => true;
    expect(reposoEn(0.32, cuadros, todos)).toBe(0.3);
    expect(reposoEn(0.42, cuadros, todos)).toBe(0.5);
    expect(reposoEn(1, cuadros, todos)).toBe(1);
    // antes del primer cuadro está la primera pantalla
    expect(reposoEn(0.02, cuadros, todos)).toBe(0);
    expect(reposoEn(0.08, cuadros, todos)).toBe(0.1);
    // solo cuentan los que ya están listos
    expect(reposoEn(0.32, cuadros, (i) => i !== 1)).toBe(0.5);
    expect(reposoEn(0.9, cuadros, (i) => i < 3)).toBe(0.5);
    expect(reposoEn(0.4, cuadros, () => false)).toBeNull();
  });

  it("cubre el lienzo sin deformar la imagen", () => {
    expect(cubre(1920, 1080, 1440, 900)).toEqual({ x: -80, y: 0, w: 1600, h: 900 });
    const alto = cubre(864, 1728, 390, 844);
    expect(alto.w / alto.h).toBeCloseTo(0.5, 6);
    expect(alto.w).toBeGreaterThanOrEqual(390);
  });
});

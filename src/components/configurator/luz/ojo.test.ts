import { beforeEach, describe, expect, it } from "vitest";
import { ojo, type Mirada } from "./ojo";

/** Deja que el ojo se acostumbre durante `s` segundos. */
const quedarse = (comparada: number, s: number, desde?: Mirada) => {
  for (let t = 0; t < s; t += 1 / 60) ojo.mirar(comparada, 1 / 60, desde);
  return ojo.factor;
};

describe("el ojo se acostumbra a la luz del lugar", () => {
  beforeEach(() => {
    ojo.factor = 1;
  });
  it("afuera no cambia la exposición", () => {
    expect(ojo.mirar(1, 1 / 60)).toBe(false);
    expect(ojo.factor).toBe(1);
  });
  it("nunca oscurece, aunque adentro haya más luz que afuera (de noche, con la lámpara)", () => {
    expect(quedarse(40, 3)).toBe(1);
  });
  it("al entrar se aclara de a poco y al salir vuelve", () => {
    ojo.mirar(0.1, 1 / 60);
    expect(ojo.factor).toBeGreaterThan(1);
    expect(ojo.factor).toBeLessThan(1.2);
    const adentro = quedarse(0.1, 3);
    expect(adentro).toBeGreaterThan(1.5);
    expect(quedarse(1, 3)).toBe(1);
  });
  it("tiene un tope, más bajo en las vistas sin techo", () => {
    const caminando = quedarse(0, 6);
    expect(caminando).toBeGreaterThan(2);
    expect(caminando).toBeLessThan(3);
    ojo.factor = 1;
    const adentro = quedarse(0, 6, "adentro");
    ojo.factor = 1;
    const deArriba = quedarse(0, 6, "deArriba");
    expect(adentro).toBeLessThan(1.5);
    expect(deArriba).toBeLessThan(adentro);
    expect(deArriba).toBeGreaterThanOrEqual(1);
  });
  it("cuando termina de acostumbrarse deja de pedir cuadros", () => {
    quedarse(0.2, 6);
    expect(ojo.mirar(0.2, 1 / 60)).toBe(false);
  });
});

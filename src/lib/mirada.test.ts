import { describe, expect, it } from "vitest";
import { MOUSE, enElBorde, esTiron, giroDelMouse, inclinar } from "./mirada";
import { acotarMirada } from "./paseo";

describe("giroDelMouse", () => {
  it("a la derecha gira a la derecha, y hacia arriba mira hacia arriba", () => {
    expect(giroDelMouse(10, 0).giro).toBeLessThan(0);
    expect(giroDelMouse(-10, 0).giro).toBeGreaterThan(0);
    expect(giroDelMouse(0, -10).sube).toBeGreaterThan(0);
    expect(giroDelMouse(0, 10).sube).toBeLessThan(0);
  });
  it("cruzar una pantalla común de lado a lado es, más o menos, media vuelta", () => {
    const grados = (Math.abs(giroDelMouse(1920, 0).giro) * 180) / Math.PI;
    expect(grados).toBeGreaterThan(150);
    expect(grados).toBeLessThan(210);
  });
});

describe("esTiron", () => {
  const quieto = { dx: 0, dy: 0 };
  it("le cree a una mano, aunque vaya rápido", () => {
    let antes = quieto;
    // arranca de a poco, llega a 24 px/ms y frena
    for (const dx of [3, 20, 90, 260, 400, 380, 220, 60, 4]) {
      expect(esTiron(dx, dx / 5, antes, 17)).toBe(false);
      antes = { dx, dy: dx / 5 };
    }
  });
  it("descarta un salto de media ventana en medio de movimientos chicos, y el que lo deshace", () => {
    expect(esTiron(960, 4, { dx: 3, dy: 1 }, 17)).toBe(true);
    expect(esTiron(-960, 0, { dx: 960, dy: 4 }, 17)).toBe(true);
    expect(esTiron(4, 1, { dx: -960, dy: 0 }, 17)).toBe(false);
  });
  it("descarta uno que va para otro lado", () => {
    expect(esTiron(0, -500, { dx: 40, dy: 0 }, 17)).toBe(true);
  });
  it("si la página va lenta, cada movimiento trae más camino y vale", () => {
    expect(esTiron(500, 0, quieto, 17)).toBe(true);
    expect(esTiron(500, 0, quieto, 100)).toBe(false);
  });
  it("después de un rato quieto tampoco le cree a cualquier cosa", () => {
    expect(esTiron(1900, 0, quieto, 60_000)).toBe(true);
  });
});

describe("enElBorde", () => {
  it("solo gira cerca de los costados, y hacia ese lado", () => {
    expect(enElBorde(500, 1000)).toBe(0);
    expect(enElBorde(200, 1000)).toBe(0);
    expect(enElBorde(5, 1000)).toBeLessThan(0);
    expect(enElBorde(995, 1000)).toBeGreaterThan(0);
  });
  it("arranca despacio y llega al máximo contra el borde", () => {
    expect(enElBorde(1000, 1000)).toBe(1);
    expect(enElBorde(0, 1000)).toBe(-1);
    expect(enElBorde(1040, 1000)).toBe(1);
    expect(enElBorde(870, 1000)).toBeLessThan(0.02);
    for (let x = 861; x < 1000; x += 5)
      expect(enElBorde(x + 5, 1000)).toBeGreaterThan(enElBorde(x, 1000));
  });
  it("en una vista angosta deja casi todo el lugar para mirar", () => {
    expect(enElBorde(60, 300)).toBe(0);
    expect(enElBorde(240, 300)).toBe(0);
  });
});

describe("inclinar", () => {
  const alto = 600,
    // lleva el puntero hasta una altura, de a poco, como en el paseo
    llevar = (mira: number, de: number, a: number) => {
      const paso = Math.sign(a - de) * 5;
      for (let y = de; y !== a; y += paso)
        mira = acotarMirada(mira + inclinar(mira, y, y + paso, alto));
      return mira;
    };
  it("de punta a punta de la vista llega a ver arriba y abajo, venga de donde venga", () => {
    expect(llevar(0, 300, 0)).toBeCloseTo(MOUSE.arriba, 1);
    expect(llevar(0, 300, alto)).toBeCloseTo(MOUSE.abajo, 1);
    // entró por arriba mirando al piso, o por abajo mirando al cielo: con ir y volver alcanza
    for (const desde of [5, 100, 300, 500, 595])
      for (const mira of [-1.2, -0.5, 0, 0.4, 1.15]) {
        const abajo = llevar(mira, desde, alto),
          arriba = llevar(abajo, alto, 0);
        expect(arriba).toBeGreaterThan(MOUSE.arriba - 0.05);
        expect(llevar(arriba, 0, alto)).toBeLessThan(MOUSE.abajo + 0.05);
      }
  });
  it("va para donde va el puntero, y nunca pega un salto", () => {
    for (const mira of [-1.2, -0.9, 0, 0.75, 1.15])
      for (const de of [1, 80, 300, 599])
        for (const dy of [-1, 1]) {
          const cambia = inclinar(mira, de, de - dy, alto);
          expect(Math.sign(cambia)).toBe(dy);
          expect(Math.abs(cambia)).toBeGreaterThanOrEqual(MOUSE.porPixel);
          expect(Math.abs(cambia)).toBeLessThanOrEqual(MOUSE.porPixel * 3);
        }
  });
  it("sin moverse hacia arriba o abajo no cambia nada", () => {
    expect(Math.abs(inclinar(0.2, 300, 300, alto))).toBe(0);
  });
});

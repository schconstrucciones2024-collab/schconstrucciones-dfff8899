import { describe, expect, it } from "vitest";
import {
  CUERPO,
  adentro,
  apartar,
  frena,
  indiceDeSolidos,
  masCercano,
  rectangulo,
  sobre,
  type Solido,
} from "./solidos";

const L = [
  { x: 0, z: 0 },
  { x: 8, z: 0 },
  { x: 8, z: 3 },
  { x: 3, z: 3 },
  { x: 3, z: 8 },
  { x: 0, z: 8 },
];
const cerca = (x: number, z: number, ring = L) => masCercano(x, z, ring, { d: 0, x: 0, z: 0 });

describe("cuerpos para chocar", () => {
  it("la distancia es negativa adentro y el punto cae sobre el borde", () => {
    expect(cerca(1, 1).d).toBeCloseTo(-1);
    expect(cerca(5, 5)).toMatchObject({ d: 2 });
    expect(cerca(10, 1).x).toBeCloseTo(8);
    expect(adentro(1, 6, L)).toBe(true);
    expect(adentro(6, 6, L)).toBe(false);
  });
  it("el rectángulo girado conserva sus medidas", () => {
    const r = rectangulo(2, -1, 3, 0.5, 0.6),
      lado = (a: number, b: number) => Math.hypot(r[a]!.x - r[b]!.x, r[a]!.z - r[b]!.z);
    expect(lado(0, 1)).toBeCloseTo(6);
    expect(lado(1, 2)).toBeCloseTo(1);
    expect(adentro(2 + 2.9 * Math.cos(0.6), -1 + 2.9 * Math.sin(0.6), r)).toBe(true);
  });
  it("aparta justo lo que falta, también desde adentro", () => {
    const s: Solido = { ring: rectangulo(0, 0, 2, 1), y0: 0, y1: 2 };
    for (const [x, z] of [
      [0, 1.1],
      [0.3, 0.9],
      [2.1, 0],
      [2.1, 1.1],
    ] as const) {
      const a = apartar(x, z, s, 0.22)!;
      expect(cerca(x + a.x, z + a.z, s.ring).d).toBeCloseTo(0.22, 5);
    }
    expect(apartar(0, 1.5, s, 0.22)).toBeNull();
  });
  it("en el hueco de una losa no hay losa", () => {
    const losa: Solido = {
      ring: rectangulo(0, 0, 4, 4),
      huecos: [rectangulo(1, 1, 1, 1.5)],
      y0: 2.6,
      y1: 2.8,
    };
    expect(sobre(1, 1, losa)).toBe(false);
    expect(sobre(-2, -2, losa)).toBe(true);
    expect(apartar(1, 1, losa, 0.22)).toBeNull();
    const a = apartar(1.9, 1, losa, 0.22)!;
    expect(1.9 + a.x).toBeCloseTo(2 - 0.22);
  });
  it("frena lo que está entre la rodilla y la cabeza; un escalón de más adelante, no", () => {
    const s = (y0: number, y1: number, escalon = false): Solido => ({ ring: L, y0, y1, escalon });
    expect(frena(s(0, 0.2), 0)).toBe(false);
    expect(frena(s(0, 0.9), 0)).toBe(true);
    expect(frena(s(CUERPO.alto + 0.01, 3), 0)).toBe(false);
    expect(frena(s(0, 0.36), 0)).toBe(true);
    expect(frena(s(0, 0.36, true), 0)).toBe(false);
  });
  it("el índice no se pierde ninguno de los que pueden tocar el cuerpo", () => {
    const todos: Solido[] = Array.from({ length: 300 }, (_, i) => ({
        ring: rectangulo(((i * 37) % 41) - 20, ((i * 53) % 43) - 21, 0.1 + (i % 7) * 0.5, 0.06, i),
        y0: 0,
        y1: 2,
      })),
      en = indiceDeSolidos(todos);
    let vistos = 0;
    for (let x = -20; x <= 20; x += 1.7)
      for (let z = -20; z <= 20; z += 1.3) {
        const hay = en(x, z);
        vistos = Math.max(vistos, hay.length);
        for (const s of todos) if (cerca(x, z, s.ring).d < CUERPO.radio) expect(hay).toContain(s);
      }
    expect(vistos).toBeLessThan(40);
  });
});

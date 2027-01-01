import { describe, expect, it } from "vitest";
import { detectRooms, distance, inside, presetPolygon, project } from "@/config/geometry";
import { FLOOR_STEP, floorBase, initialConfig, resizeConfig } from "@/store/useConfigurator";
import { lamparasDeLaCasa, lugaresDeLampara } from "./lampara";

const FORMAS = ["rectangular", "L", "U", "T", "escalonada"] as const;

describe("las luces de la casa", () => {
  it("quedan adentro y lejos de las paredes, también en las plantas con entrantes", () => {
    for (const forma of FORMAS)
      for (const cuantas of [1, 2, 3]) {
        const polygon = presetPolygon(forma, 72),
          lugares = lugaresDeLampara({ polygon }, cuantas);
        expect(lugares.length, `${forma} ${cuantas}`).toBe(cuantas);
        for (const p of lugares) {
          expect(inside(p, polygon), `${forma} ${cuantas}`).toBe(true);
          const pared = Math.min(
            ...polygon.map((a, i) =>
              distance(project(p, a, polygon[(i + 1) % polygon.length]!).point, p),
            ),
          );
          expect(pared, `${forma} ${cuantas}`).toBeGreaterThan(0.6);
        }
      }
  });

  it("hay al menos una en cada ambiente de cada planta, a la altura de un cielorraso", () => {
    const c = resizeConfig(initialConfig(), { m2: 110, floors: 2 }),
      luces = lamparasDeLaCasa(c);
    for (let planta = 0; planta < c.floors; planta++) {
      const piso = floorBase(c) + planta * FLOOR_STEP,
        deLaPlanta = luces.filter((l) => l.en[1] > piso && l.en[1] < piso + FLOOR_STEP);
      for (const r of detectRooms(c.contour, c.walls[planta] ?? []))
        expect(
          deLaPlanta.some((l) => inside({ x: l.en[0], z: l.en[2] }, r.polygon)),
          `${planta} ${r.id}`,
        ).toBe(true);
      for (const l of deLaPlanta) expect(l.en[1] - piso).toBeCloseTo(2.15, 5);
    }
    // con la casa cortada, las de las plantas que no se dibujan quedan apagadas
    expect(lamparasDeLaCasa(c, 0).every((l) => l.en[1] < floorBase(c) + FLOOR_STEP)).toBe(true);
  });

  it("un ambiente grande se reparte entre varias y uno chico no encandila", () => {
    const c = resizeConfig(initialConfig(), { m2: 60, floors: 1 }),
      luces = lamparasDeLaCasa(c),
      ambientes = detectRooms(c.contour, c.walls[0] ?? []),
      en = (r: (typeof ambientes)[number]) =>
        luces.filter((l) => inside({ x: l.en[0], z: l.en[2] }, r.polygon)),
      porTamano = [...ambientes].sort((a, b) => a.area - b.area),
      chico = en(porTamano[0]!),
      grande = en(porTamano.at(-1)!);
    expect(grande.length).toBeGreaterThanOrEqual(chico.length);
    const suma = (l: typeof luces) => l.reduce((s, v) => s + v.color[0], 0);
    expect(suma(grande)).toBeGreaterThan(suma(chico));
    // cálidas, sin llegar al naranja
    const [r, , b] = luces[0]!.color;
    expect(r / b).toBeGreaterThan(1.5);
    expect(r / b).toBeLessThan(4);
  });
});

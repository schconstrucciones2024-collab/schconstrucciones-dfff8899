import { describe, expect, it } from "vitest";
import type { Counter, Segment } from "@/config/geometry";
import { PLAN_CATALOG } from "@/config/layoutProposals";
import {
  buildLayoutProposal,
  designWalls,
  initialConfig,
  type HouseConfig,
} from "@/store/useConfigurator";
import { mesadaAlReves } from "./mueblesGeometria";

type Mesada = Pick<Counter, "x" | "z" | "rotation" | "length" | "depth" | "shape">;
const pared = (
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  thickness = 0.1,
): Pick<Segment, "a" | "b" | "thickness"> => ({
  a: { x: x0, z: z0 },
  b: { x: x1, z: z1 },
  thickness,
});
/** Mesada recta apoyada contra una pared que corre a lo largo de x, en z = 0: con `rotation` 0 el respaldo mira a −z. */
const mesada = (cambios: Partial<Mesada> = {}): Mesada => ({
  x: 0,
  z: 0.35,
  rotation: 0,
  length: 1.2,
  depth: 0.6,
  shape: "lineal",
  ...cambios,
});

describe("de qué lado va la grifería de una mesada", () => {
  it("con el respaldo contra la pared queda como está; con el frente contra la pared, se da vuelta", () => {
    const w = [pared(-2, 0, 2, 0)];
    expect(mesadaAlReves(mesada(), w)).toBe(false);
    expect(mesadaAlReves(mesada({ rotation: Math.PI }), w)).toBe(true);
    expect(mesadaAlReves(mesada({ z: -0.35 }), w)).toBe(true);
    expect(mesadaAlReves(mesada({ z: -0.35, rotation: Math.PI }), w)).toBe(false);
  });

  it("vale para cualquier orientación de la casa (también en diagonal)", () => {
    for (let g = 0; g < 360; g += 15) {
      const a = (g * Math.PI) / 180,
        gira = (x: number, z: number) => ({
          x: x * Math.cos(a) - z * Math.sin(a),
          z: x * Math.sin(a) + z * Math.cos(a),
        }),
        w = [{ a: gira(-2, 0), b: gira(2, 0), thickness: 0.1 }],
        en = gira(0, 0.35);
      expect(mesadaAlReves(mesada({ ...en, rotation: a }), w), `${g}°`).toBe(false);
      expect(mesadaAlReves(mesada({ ...en, rotation: a + Math.PI }), w), `${g}° dada vuelta`).toBe(
        true,
      );
    }
  });

  it("no toca una isla, una mesada entre dos paredes, una en L ni una que apenas roza la punta de una pared", () => {
    const dadaVuelta = mesada({ rotation: Math.PI });
    expect(mesadaAlReves({ ...dadaVuelta, z: 1.4 }, [pared(-2, 0, 2, 0)])).toBe(false);
    expect(mesadaAlReves(dadaVuelta, [pared(-2, 0, 2, 0), pared(-2, 0.75, 2, 0.75)])).toBe(false);
    expect(mesadaAlReves({ ...dadaVuelta, shape: "L" }, [pared(-2, 0, 2, 0)])).toBe(false);
    expect(mesadaAlReves(dadaVuelta, [pared(0.5, 0, 2, 0)])).toBe(false);
    // la pared del costado, perpendicular, no cuenta
    expect(mesadaAlReves(dadaVuelta, [pared(0.65, -1, 0.65, 2)])).toBe(false);
  });

  it("en todas las distribuciones, ninguna mesada con pared queda con la canilla del lado de la habitación", () => {
    const casas: [string, HouseConfig][] = [
      ["inicial woodframe", initialConfig("woodframe")],
      ["inicial tradicional", initialConfig("tradicional")],
      ...PLAN_CATALOG.filter((p) => p.version === 2).map((p): [string, HouseConfig] => [
        p.id,
        buildLayoutProposal(initialConfig(p.system ?? "woodframe"), p),
      ]),
    ];
    const mal: string[] = [];
    let vueltas = 0,
      total = 0;
    for (const [nombre, c] of casas)
      for (const v of c.counters.filter((k) => k.shape !== "L")) {
        const w = designWalls(c, v.floor),
          alReves = mesadaAlReves(v, w);
        total++;
        if (alReves) vueltas++;
        const puesta = alReves ? { ...v, rotation: v.rotation + Math.PI } : v;
        if (mesadaAlReves(puesta, w)) mal.push(`${nombre}: ${v.id}`);
        // con el respaldo libre y sin pared adelante: se dibujaría suelta en medio del ambiente
        if (!mesadaAlReves({ ...puesta, rotation: puesta.rotation + Math.PI }, w))
          mal.push(`${nombre}: ${v.id} no tiene una pared detrás (o tiene una a cada lado)`);
      }
    expect(total).toBeGreaterThan(20);
    expect(vueltas).toBeGreaterThan(0);
    expect(mal).toEqual([]);
  });
});

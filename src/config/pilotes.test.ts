import { describe, expect, it } from "vitest";
import { distance, inside, offsetContour, presetPolygon, signedArea, type Point } from "./geometry";
import { PLAN_CATALOG } from "./layoutProposals";
import { PILOTES, basePilotes, tirantesPiso } from "./pilotes";
import { buildLayoutProposal, initialConfig } from "@/store/useConfigurator";

const PLANS: [string, Point[]][] = [
  ...(["rectangular", "L", "U", "T", "escalonada"] as const).flatMap((f) =>
    [24, 48, 72, 120, 200].flatMap((area): [string, Point[]][] => [
      [`${f} ${area} m²`, presetPolygon(f, area)],
      [`${f} ${area} m² alargada`, presetPolygon(f, area, true)],
    ]),
  ),
  ...PLAN_CATALOG.map((p): [string, Point[]] => [
    p.id,
    buildLayoutProposal(initialConfig("woodframe"), p).contour,
  ]),
  [
    "trapecio",
    [
      { x: -5, z: -3 },
      { x: 5, z: -3 },
      { x: 3.5, z: 3 },
      { x: -5, z: 3 },
    ],
  ],
];

describe("base de pilotes", () => {
  it("todos los pilotes y las vigas quedan debajo de la casa, sin asomar", () => {
    for (const [name, contour] of PLANS) {
      const { pilotes, vigas } = basePilotes(contour),
        // la cara exterior de un pilote no pasa del eje del muro
        zone = offsetContour(contour, -PILOTES.radioBase + 0.03);
      expect(pilotes.length, name).toBeGreaterThanOrEqual(4);
      for (const p of pilotes) expect(inside(p, zone), name).toBe(true);
      for (const v of vigas)
        for (const p of [v.a, v.b]) expect(inside(p, contour), name).toBe(true);
    }
  });

  it("cada esquina saliente de la planta tiene un pilote al lado", () => {
    for (const [name, contour] of PLANS) {
      const { pilotes } = basePilotes(contour),
        n = contour.length;
      contour.forEach((p, i) => {
        const [a, b] = [contour[(i + n - 1) % n]!, contour[(i + 1) % n]!],
          convex =
            ((p.x - a.x) * (b.z - p.z) - (p.z - a.z) * (b.x - p.x)) * signedArea(contour) > 0;
        if (convex)
          expect(
            Math.min(...pilotes.map((q) => distance(p, q))),
            `${name} esquina ${i}`,
          ).toBeLessThan(0.45);
      });
    }
  });

  it("ningún tramo de viga queda sin apoyo más allá de la separación máxima, y no hay pilotes encimados", () => {
    for (const [name, contour] of PLANS) {
      const { pilotes, vigas } = basePilotes(contour);
      for (const v of vigas) {
        const len = distance(v.a, v.b);
        expect(v.apoyos[0], name).toBeCloseTo(PILOTES.vuelo, 6);
        expect(v.apoyos.at(-1), name).toBeCloseTo(len - PILOTES.vuelo, 6);
        v.apoyos
          .slice(1)
          .forEach((u, i) =>
            expect(u - v.apoyos[i]!, name).toBeLessThan(PILOTES.separacion * 1.01),
          );
      }
      pilotes.forEach((p, i) => {
        for (const q of pilotes.slice(i + 1)) expect(distance(p, q), name).toBeGreaterThan(0.29);
      });
    }
  });

  it("en una casa rectangular los pilotes forman una grilla pareja", () => {
    const { pilotes, vigas } = basePilotes(presetPolygon("rectangular", 60)),
      xs = new Set(pilotes.map((p) => p.x.toFixed(3))),
      zs = new Set(pilotes.map((p) => p.z.toFixed(3)));
    expect(pilotes).toHaveLength(xs.size * zs.size);
    expect(vigas).toHaveLength(Math.min(xs.size, zs.size));
  });

  it("los tirantes del piso cruzan las vigas de pared a pared, sin asomar, y se empalman sobre una viga", () => {
    for (const [name, contour] of PLANS) {
      const base = basePilotes(contour),
        across = base.along === "x" ? ("z" as const) : ("x" as const),
        tirantes = tirantesPiso(contour, base),
        // ninguna punta queda fuera del eje de los muros
        ends = tirantes.flatMap((t) => [t.a, t.b]);
      expect(tirantes.length, name).toBeGreaterThan(3);
      for (const p of ends) expect(inside(p, contour), name).toBe(true);
      for (const t of tirantes) {
        expect(distance(t.a, t.b), name).toBeLessThanOrEqual(PILOTES.tirante.largo + 1e-6);
        const next = tirantes.find((q) => q !== t && distance(q.a, t.b) < 1e-6);
        if (next)
          expect(
            base.vigas.some((v) => Math.abs(v.a[across] - t.b[across]) < 1e-6),
            name,
          ).toBe(true);
      }
      const us = [...new Set(tirantes.map((t) => t.a[base.along].toFixed(3)))]
        .map(Number)
        .sort((p, q) => p - q);
      us.slice(1).forEach((u, i) =>
        expect(u - us[i]!, name).toBeLessThanOrEqual(PILOTES.tirante.cada + 1e-3),
      );
    }
  });

  it("el dibujo de cada pilote depende solo de su lugar: no cambia al volver a armar la escena", () => {
    const contour = presetPolygon("L", 80);
    expect(basePilotes(contour)).toEqual(basePilotes(contour.map((p) => ({ ...p }))));
    expect(
      new Set(basePilotes(contour).pilotes.map((p) => p.azar.toFixed(4))).size,
    ).toBeGreaterThan(5);
  });
});

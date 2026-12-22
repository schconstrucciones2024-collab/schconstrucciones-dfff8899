import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { bounds, distance, inside, offsetContour, presetPolygon, type Point } from "./geometry";
import {
  CHAPA,
  GOTERON,
  ROOF_TRIM,
  fasciaGeometry,
  flashingGeometry,
  flatSheetGeometry,
  gableGeometry,
  ridgeGeometry,
  sheetGeometry,
  soffitGeometry,
} from "./roofMeshes";
import { MIN_EAVE, ROOF_SEAT, gableWalls, roofShape, type RoofSpec } from "./roofShape";

/** Todas las plantas del diseñador (más un trapecio, que solo admite una caída) con sus techos, pendientes, aleros y direcciones. */
const PLANS: [string, Point[]][] = [
  ...(["rectangular", "L", "U", "T", "escalonada"] as const).map((f): [string, Point[]] => [
    f,
    presetPolygon(f, 72),
  ]),
  ["alargada", presetPolygon("rectangular", 60, true)],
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
const THICKNESS = 0.15;
const cases: [string, RoofSpec][] = PLANS.flatMap(([name, contour]) =>
  (["una", "dos", "plano"] as const).flatMap((roofType) =>
    (["x", "z"] as const).flatMap((roofDirection) =>
      [
        [5, 0],
        [22, 0.25],
        [40, 0.8],
      ].map(([roofPitch, reach]): [string, RoofSpec] => [
        `${name} ${roofType} ${roofDirection} ${roofPitch}° alero ${reach}`,
        {
          contour,
          roofType,
          roofPitch: roofPitch!,
          roofDirection,
          reach: reach!,
          thickness: THICKNESS,
        },
      ]),
    ),
  ),
);

const vertices = (g: THREE.BufferGeometry) => {
  const p = g.getAttribute("position");
  return Array.from({ length: p.count }, (_, i) => ({ x: p.getX(i), y: p.getY(i), z: p.getZ(i) }));
};
/** Largo total de las aristas sueltas (de un solo triángulo) de una malla: 0 si está cerrada. */
function openEdges(g: THREE.BufferGeometry): number {
  const v = vertices(g),
    id = (p: { x: number; y: number; z: number }) =>
      `${Math.round(p.x * 5e3)},${Math.round(p.y * 5e3)},${Math.round(p.z * 5e3)}`,
    seen = new Map<string, number>();
  for (let i = 0; i < v.length; i += 3)
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ] as const) {
      const [p, q] = [id(v[i + a]!), id(v[i + b]!)];
      if (p !== q)
        seen.set(
          p < q ? `${p}|${q}` : `${q}|${p}`,
          (seen.get(p < q ? `${p}|${q}` : `${q}|${p}`) ?? 0) + 1,
        );
    }
  let total = 0;
  for (const [key, n] of seen)
    if (n % 2) {
      const [p, q] = key.split("|").map((s) => s.split(",").map((k) => Number(k) / 5e3)) as [
        number[],
        number[],
      ];
      total += Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
    }
  return total;
}

describe("forma del techo", () => {
  it("el borde del techo pasa siempre de la cara exterior del muro, aun con alero 0", () => {
    for (const [name, spec] of cases) {
      const shape = roofShape(spec),
        face = offsetContour(spec.contour, THICKNESS / 2 + MIN_EAVE - 1e-3);
      for (const p of shape.outline) expect(inside(p, face, false), name).toBe(false);
    }
  });

  it("los tramos del borde recorren toda la vuelta, sin saltos de altura entre uno y el siguiente", () => {
    for (const [name, spec] of cases) {
      const { edges } = roofShape(spec);
      edges.forEach((e, i) => {
        const next = edges[(i + 1) % edges.length]!;
        expect(distance(e.b, next.a), name).toBeLessThan(1e-6);
        expect(Math.abs(e.hb - next.ha), name).toBeLessThan(1e-6);
      });
    }
  });

  it("la chapa nunca queda por debajo del borde superior del muro, y en el punto más bajo apoya justo sobre él", () => {
    for (const [name, spec] of cases) {
      const shape = roofShape(spec),
        face = offsetContour(spec.contour, THICKNESS / 2),
        heights = face.flatMap((a, i) => {
          const b = face[(i + 1) % face.length]!;
          return Array.from({ length: 9 }, (_, k) =>
            shape.heightAt({ x: a.x + ((b.x - a.x) * k) / 8, z: a.z + ((b.z - a.z) * k) / 8 }),
          );
        });
      expect(Math.min(...heights), name).toBeGreaterThan(ROOF_SEAT / 2);
      expect(Math.min(...heights), name).toBeLessThan(ROOF_SEAT + 1e-6);
    }
  });

  it("los frontones cubren el muro hasta la chapa en todo el perímetro", () => {
    for (const [name, spec] of cases) {
      const shape = roofShape(spec),
        walls = gableWalls(shape, spec.contour, THICKNESS),
        face = offsetContour(spec.contour, THICKNESS / 2);
      face.forEach((a, side) => {
        const b = face[(side + 1) % face.length]!,
          len = distance(a, b);
        for (let k = 0.5; k < 9; k++) {
          const t = (k / 9) * len,
            p = { x: a.x + ((b.x - a.x) * t) / len, z: a.z + ((b.z - a.z) * t) / len },
            need = shape.heightAt(p) - ROOF_SEAT,
            w = walls.find(
              (g) =>
                g.side === side && distance(a, g.a) <= t + 1e-6 && t <= distance(a, g.b) + 1e-6,
            );
          if (need < 1e-4) continue;
          expect(w, `${name} lado ${side}`).toBeDefined();
          const s = (t - distance(a, w!.a)) / distance(w!.a, w!.b);
          expect(w!.ha + (w!.hb - w!.ha) * s, `${name} lado ${side}`).toBeCloseTo(need, 4);
        }
      });
    }
  });
});

describe("mallas del techo", () => {
  it("cada pieza sigue la altura del techo: cenefa, cielorraso, cumbrera y babetas quedan pegadas a la chapa", () => {
    for (const [name, spec] of cases) {
      const shape = roofShape(spec),
        wall = offsetContour(spec.contour, THICKNESS / 2),
        T = ROOF_TRIM,
        // Altura de la pieza respecto de la chapa: la menor y la mayor.
        within = (piece: string, g: THREE.BufferGeometry, lo: number, hi: number) => {
          const d = vertices(g).map((v) => v.y - shape.heightAt(v));
          if (!d.length) return;
          expect(Math.min(...d), `${name} ${piece}`).toBeGreaterThan(lo - 1e-4);
          expect(Math.max(...d), `${name} ${piece}`).toBeLessThan(hi + 1e-4);
        };
      within("cenefa", fasciaGeometry(shape), T.fasciaLip - T.fascia, T.fasciaLip);
      within("cumbrera", ridgeGeometry(shape), 0, T.ridgeLift);
      within("babeta", flashingGeometry(shape), -T.flashingDrop, T.flashingLift);
      within("cielorraso", soffitGeometry(shape, wall), -T.fascia, T.fasciaLip - T.fascia + 0.002);
    }
  });

  it("la cenefa es un anillo cerrado: los ingletes coinciden y no queda ninguna rendija", () => {
    for (const [name, spec] of cases) {
      const g = fasciaGeometry(roofShape(spec));
      expect(openEdges(g), name).toBeLessThan(0.02);
    }
  });

  it("la cenefa de chapa va sin canto de abajo: el cielorraso llega hasta su cara y tapa el revés", () => {
    for (const [name, spec] of cases) {
      const shape = roofShape(spec),
        entera = vertices(fasciaGeometry(shape)),
        chapa = vertices(fasciaGeometry(shape, false)),
        adentro = offsetContour(shape.outline, -ROOF_TRIM.fasciaThickness / 2),
        cielorraso = ROOF_TRIM.fasciaLip - ROOF_TRIM.fascia + 0.001;
      expect(entera.length - chapa.length, name).toBe(shape.edges.length * 6);
      for (const p of chapa)
        if (inside(p, adentro))
          expect(p.y - shape.heightAt(p), name).toBeGreaterThan(cielorraso + 5e-4);
      // y por afuera la cara baja lo mismo que siempre
      expect(Math.min(...chapa.map((p) => p.y - shape.heightAt(p))), name).toBeCloseTo(
        ROOF_TRIM.fasciaLip - ROOF_TRIM.fascia,
        6,
      );
    }
  });

  it("la cenefa no asoma sobre la chapa: en el alero queda por debajo y en los otros bordes la tapa la babeta", () => {
    for (const [name, spec] of cases) {
      const shape = roofShape(spec),
        v = vertices(fasciaGeometry(shape)),
        // Caras de dos triángulos: cuatro por tramo de alero y seis en los demás. Los remates de las puntas van al final.
        caras = (kind: string) => (kind === "alero" ? 4 : 6) * 6;
      let desde = 0;
      for (const e of shape.edges) {
        const tramo = v.slice(desde, (desde += caras(e.kind))),
          asoma = Math.max(...tramo.map((p) => p.y - shape.heightAt(p)));
        expect(tramo.length, name).toBe(caras(e.kind));
        expect(asoma, `${name}: ${e.kind}`).toBeLessThan(
          e.kind === "alero" ? 0 : ROOF_TRIM.flashingLift,
        );
      }
    }
  });

  it("la chapa cubre toda la superficie del techo y su goterón pasa de la cenefa en los aleros", () => {
    for (const [name, spec] of cases) {
      const shape = roofShape(spec),
        area = (g: THREE.BufferGeometry) => {
          const v = vertices(g);
          let s = 0;
          for (let i = 0; i < v.length; i += 3)
            s +=
              Math.abs(
                (v[i + 1]!.x - v[i]!.x) * (v[i + 2]!.z - v[i]!.z) -
                  (v[i + 2]!.x - v[i]!.x) * (v[i + 1]!.z - v[i]!.z),
              ) / 2;
          return s;
        },
        eaves = shape.edges.filter((e) => e.kind === "alero"),
        flat = area(flatSheetGeometry(shape)),
        drip = eaves.reduce((s, e) => s + distance(e.a, e.b) * GOTERON, 0),
        outline =
          Math.abs(
            shape.outline.reduce(
              (s, p, i) =>
                s +
                p.x * shape.outline[(i + 1) % shape.outline.length]!.z -
                shape.outline[(i + 1) % shape.outline.length]!.x * p.z,
              0,
            ),
          ) / 2;
      expect(flat, name).toBeCloseTo(outline, 2);
      // Solo los aleros que corren a lo largo de los nervios llevan goterón (el lado oblicuo de una planta trapezoidal, no).
      const total = area(sheetGeometry(shape));
      expect(total, name).toBeGreaterThan(outline - 1e-2);
      expect(total, name).toBeLessThan(outline + drip + 1e-2);
    }
  });

  it("los nervios corren a favor de la caída y son del alto indicado", () => {
    for (const [name, spec] of cases) {
      const shape = roofShape(spec),
        above = vertices(sheetGeometry(shape)).map((v) => v.y - shape.heightAt(v));
      expect(Math.max(...above), name).toBeCloseTo(CHAPA.alto, 3);
      expect(Math.min(...above), name).toBeGreaterThan(-GOTERON - 1e-3);
    }
  });

  it("el frontón continúa la textura del muro: misma altura y mismo origen a lo largo del lado", () => {
    const contour = presetPolygon("L", 60),
      shape = roofShape({
        contour,
        roofType: "dos",
        roofPitch: 20,
        roofDirection: "x",
        reach: 0.3,
        thickness: THICKNESS,
      }),
      g = gableGeometry(gableWalls(shape, contour, THICKNESS), contour, 3.2),
      v = vertices(g),
      uv = g.getAttribute("uv");
    v.forEach((p, i) => expect(uv.getY(i)).toBeCloseTo(3.2 + p.y, 5));
    expect(Math.max(...v.map((p) => p.x))).toBeCloseTo(bounds(contour).maxX + THICKNESS / 2, 4);
  });

  it("todas las mallas son válidas: normales unitarias y sin valores NaN", () => {
    for (const [name, spec] of cases) {
      const shape = roofShape(spec);
      for (const g of [
        sheetGeometry(shape),
        flatSheetGeometry(shape),
        fasciaGeometry(shape),
        flashingGeometry(shape),
        ridgeGeometry(shape),
      ]) {
        const n = g.getAttribute("normal");
        let worst = 0;
        for (let i = 0; i < n.count; i++)
          worst = Math.max(worst, Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1));
        expect(worst, name).toBeLessThan(1e-3);
        expect(
          (g.getAttribute("position").array as Float32Array).every(Number.isFinite),
          name,
        ).toBe(true);
      }
    }
  });
});

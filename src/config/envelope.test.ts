import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ENVELOPE, buildEnvelope, type EnvelopeInput, type EnvelopePart } from "./envelope";
import { distance, inside, offsetContour, presetPolygon, type Point } from "./geometry";
import { roofShape } from "./roofShape";

const base: EnvelopeInput = {
  contour: presetPolygon("rectangular", 48),
  finish: "clasica",
  thickness: 0.2,
  floors: 1,
  groundTop: 0.1,
  floorBase: 0.3,
  floorStep: 2.85,
  wallHeight: 2.65,
  slabThickness: 0.2,
  roofType: "plano",
  roofPitch: 8,
  roofDirection: "x",
  overhang: 0.25,
};
const ids = (parts: EnvelopePart[]) => parts.map((p) => p.id).sort();
const box = (p: EnvelopePart | undefined) => {
  p?.geometry.computeBoundingBox();
  return p?.geometry.boundingBox;
};
const part = (parts: EnvelopePart[], id: string) => parts.find((p) => p.id === id);
const top = base.floorBase + base.wallHeight;

describe("envolvente de la construcción tradicional", () => {
  it("la Clásica es una losa plana con antepecho, remate, membrana y bajada, sin techo de chapa", () => {
    const parts = buildEnvelope(base);
    expect(ids(parts)).toEqual(["antepecho", "bajadas", "losa", "membrana", "remate", "zocalo"]);
    const E = ENVELOPE;
    expect(box(part(parts, "remate"))?.max.y).toBeCloseTo(
      top + E.slab + E.parapetHeight + E.copingHeight,
    );
    // el antepecho está por encima de la membrana, que es plana
    const deck = box(part(parts, "membrana"));
    expect(deck?.max.y).toBeCloseTo(deck?.min.y ?? NaN);
    expect(box(part(parts, "antepecho"))?.max.y).toBeGreaterThan(deck?.max.y ?? Infinity);
  });

  it("el zócalo va de la base al piso terminado más unos centímetros y sobresale del muro", () => {
    const z = box(part(buildEnvelope(base), "zocalo"));
    expect(z?.min.y).toBeCloseTo(base.groundTop);
    expect(z?.max.y).toBeCloseTo(base.floorBase + ENVELOPE.plinthHeight);
    const b = box(part(buildEnvelope({ ...base, contour: base.contour }), "losa"));
    const xs = base.contour.map((p) => p.x);
    // la cornisa de la losa sobresale de la cara exterior del muro (eje + 0,10 m)
    expect((b?.max.x ?? 0) - Math.max(...xs)).toBeCloseTo(0.1 + ENVELOPE.slabProjection);
  });

  it("el zócalo se corta en las puertas al filo de la jamba, y debajo queda entero como umbral", () => {
    const face = base.thickness / 2 + ENVELOPE.plinthProjection,
      side = (contour: Point[], k: number) => {
        const n = contour.length,
          [a, b] = [contour[k % n]!, contour[(k + 1) % n]!],
          len = distance(a, b),
          dir = { x: (b.x - a.x) / len, z: (b.z - a.z) / len },
          at = (t: number, off: number, s = 1) => ({
            x: a.x + dir.x * t + dir.z * off * s,
            z: a.z + dir.z * t - dir.x * off * s,
          }),
          out = inside(at(len / 2, 0.01), contour) ? -1 : 1,
          // la cara a la vista llega a la esquina de afuera, o termina contra el otro muro si la esquina es entrante
          corner = (t: number, to: number) =>
            inside(at(t + to * 0.01, 0.01, out), contour) ? face + 0.01 : 0.01 - face;
        return { len, at, out, from: corner(0, -1), to: len - corner(len, 1) };
      };
    for (const form of ["rectangular", "L", "U", "T", "escalonada"] as const) {
      const contour = presetPolygon(form, 72);
      contour.forEach((_, k) => {
        const s = side(contour, k),
          gap = { side: k, from: s.len / 2 - 0.5, to: s.len / 2 + 0.5 };
        if (gap.from < s.from + 0.05 || gap.to > s.to - 0.05) return;
        const mesh = new THREE.Mesh(
            part(buildEnvelope({ ...base, contour, gaps: [gap] }), "zocalo")!.geometry,
            new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
          ),
          /** Desde afuera, de frente al muro: ¿lo primero que se toca es la cara del zócalo? */
          covered = (v: ReturnType<typeof side>, t: number, y: number) => {
            const [p, q] = [v.at(t, face + 0.05, v.out), v.at(t, 0, v.out)],
              ray = new THREE.Raycaster(
                new THREE.Vector3(p.x, y, p.z),
                new THREE.Vector3(q.x - p.x, 0, q.z - p.z).normalize(),
                0,
                0.055,
              );
            return ray.intersectObject(mesh).length > 0;
          },
          name = `${form}, lado ${k}`,
          above = base.floorBase + 0.1,
          below = base.floorBase - 0.05;
        for (const t of [gap.from + 0.01, s.len / 2, gap.to - 0.01]) {
          expect(covered(s, t, above), `${name}: el zócalo tapa la puerta`).toBe(false);
          expect(covered(s, t, below), `${name}: falta el umbral`).toBe(true);
        }
        // El umbral queda apenas más bajo que el piso: a la misma altura, titilaría con el escalón que se le apoya encima.
        const medio = s.at(s.len / 2, face - 0.01, s.out),
          [tapa] = new THREE.Raycaster(
            new THREE.Vector3(medio.x, base.floorBase + 0.05, medio.z),
            new THREE.Vector3(0, -1, 0),
          ).intersectObject(mesh),
          escalon = base.floorBase - tapa!.point.y;
        expect(escalon, name).toBeGreaterThan(0.002);
        expect(escalon, name).toBeLessThan(0.01);
        for (const t of [s.from, gap.from - 0.01, gap.to + 0.01, s.to])
          expect(covered(s, t, above), `${name}: hueco a ${t.toFixed(2)} m`).toBe(true);
        // y el lado que sigue queda entero
        const next = side(contour, k + 1);
        for (const t of [next.from, next.len / 2, next.to])
          expect(covered(next, t, above), `${name}: hueco en el lado de al lado`).toBe(true);
      });
    }
  });

  it("la Esencial lleva chapa con frontones, cenefa, cielorraso, zinguería, canaleta y bajada; sin losa ni antepecho", () => {
    for (const roofType of ["una", "dos"] as const) {
      const parts = buildEnvelope({ ...base, finish: "esencial", roofType });
      expect(ids(parts)).toEqual([
        "bajadas",
        "canaleta",
        "cenefa",
        "chapa",
        "cielorraso",
        "frontones",
        "zingueria",
        "zocalo",
      ]);
      expect(box(part(parts, "chapa"))?.max.y).toBeGreaterThan(top);
    }
  });

  it("la doble agua también se arma en una planta en L", () => {
    const parts = buildEnvelope({
      ...base,
      finish: "esencial",
      roofType: "dos",
      contour: presetPolygon("L", 60),
    });
    expect(ids(parts)).toContain("chapa");
    expect(ids(parts)).toContain("cenefa");
    expect(box(part(parts, "chapa"))?.max.y).toBeGreaterThan(top);
  });

  it("canaletas y bajadas se adaptan a cualquier planta: una canaleta por alero, afuera de la cenefa, y las bajadas pegadas al muro", () => {
    for (const form of ["rectangular", "L", "U", "T", "escalonada"] as const)
      for (const roofType of ["una", "dos"] as const)
        for (const roofDirection of ["x", "z"] as const)
          for (const overhang of [0, 0.25, 0.8]) {
            const contour = presetPolygon(form, 72),
              input = {
                ...base,
                finish: "esencial" as const,
                contour,
                roofType,
                roofDirection,
                overhang,
              },
              parts = buildEnvelope(input),
              name = `${form} ${roofType} ${roofDirection} alero ${overhang}`,
              shape = roofShape({
                contour,
                roofType,
                roofDirection,
                roofPitch: base.roofPitch,
                reach: 0.1 + overhang,
                thickness: 0.2,
              }),
              points = (id: string) => {
                const p = part(parts, id)!.geometry.getAttribute("position");
                return Array.from({ length: p.count }, (_, i) => ({
                  x: p.getX(i),
                  y: p.getY(i),
                  z: p.getZ(i),
                }));
              },
              eaves = shape.edges.filter((e) => e.kind === "alero"),
              gutter = points("canaleta");
            for (const e of eaves) {
              const along = {
                  x: (e.b.x - e.a.x) / distance(e.a, e.b),
                  z: (e.b.z - e.a.z) / distance(e.a, e.b),
                },
                on = gutter
                  .filter((v) => {
                    const d = (v.x - e.a.x) * e.out.x + (v.z - e.a.z) * e.out.z;
                    return d > -1e-4 && d < ENVELOPE.gutterDepth + 0.01;
                  })
                  .map((v) => (v.x - e.a.x) * along.x + (v.z - e.a.z) * along.z);
              expect(Math.min(...on.filter((t) => t > -1e-3)), name).toBeLessThan(1e-3);
              expect(
                Math.max(...on.filter((t) => t < distance(e.a, e.b) + 1e-3)),
                name,
              ).toBeGreaterThan(distance(e.a, e.b) - 1e-3);
            }
            // ninguna canaleta se mete en la cenefa ni queda por encima de la chapa
            const outline = shape.outline;
            expect(
              gutter.some((v) => inside(v, offsetContour(outline, -1e-3), false)),
              name,
            ).toBe(false);
            expect(
              Math.max(...gutter.map((v) => v.y - top - shape.heightAt(v))),
              name,
            ).toBeLessThan(0.05);
            // las bajadas llegan al piso, no atraviesan el muro y no se separan de él más de lo que sale el alero
            const pipes = points("bajadas"),
              wall = offsetContour(contour, 0.1 - 1e-3);
            expect(Math.min(...pipes.map((v) => v.y)), name).toBeLessThan(base.groundTop + 0.05);
            expect(
              pipes.some((v) => v.y < top - 0.7 && inside(v, wall, false)),
              name,
            ).toBe(false);
          }
  });

  it("entre plantas no hay cintas ni franjas: la pared es continua y el techo sube una planta", () => {
    expect(ids(buildEnvelope(base))).not.toContain("cintas");
    const parts = buildEnvelope({ ...base, floors: 2 });
    expect(ids(parts)).not.toContain("cintas");
    // con dos plantas el techo sube una planta
    expect(box(part(parts, "remate"))?.max.y).toBeGreaterThan(
      (box(part(buildEnvelope(base), "remate"))?.max.y ?? 0) + 2.8,
    );
  });

  it("todas las geometrías son válidas: posición, normal y UV, sin valores NaN", () => {
    const cases: EnvelopeInput[] = [
      base,
      { ...base, floors: 3, contour: presetPolygon("U", 80) },
      { ...base, finish: "esencial", roofType: "una", roofDirection: "z" },
      { ...base, finish: "esencial", roofType: "dos", contour: presetPolygon("T", 70), floors: 2 },
    ];
    for (const input of cases)
      for (const p of buildEnvelope(input)) {
        for (const name of ["position", "normal", "uv"])
          expect(p.geometry.getAttribute(name), `${p.id}:${name}`).toBeDefined();
        const pos = p.geometry.getAttribute("position").array as ArrayLike<number>;
        expect(pos.length).toBeGreaterThan(0);
        expect(Array.from(pos).every(Number.isFinite), p.id).toBe(true);
      }
  });
});

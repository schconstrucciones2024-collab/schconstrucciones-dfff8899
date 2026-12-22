import { describe, expect, it } from "vitest";
import { PLAN_CATALOG } from "@/config/layoutProposals";
import {
  distance,
  GEOMETRY,
  inside,
  offsetContour,
  presetPolygon,
  project,
  signedArea,
} from "@/config/geometry";
import { exteriorThickness } from "@/config/systems";
import { OPENINGS_CATALOG } from "@/config/openingsCatalog";
import {
  buildLayoutProposal,
  designWalls,
  initialConfig,
  resolveWall,
} from "@/store/useConfigurator";
import { buildRoofTrim, ROOF_TRIM, woodframeRoof } from "./roofGeometry";
import { exteriorTrim, interiorSide, roofOverWall, wallLocalRing, WALL_TRIM } from "./wallSolid";
import { baseboards } from "./baseboards";
import { BATH_MAX_AREA, isBathName, roomRegions } from "./bathTiling";

const plans = PLAN_CATALOG.filter(
  (p) => p.version === 2 && (p.system ?? "woodframe") === "woodframe",
);
const ROOFS = ["una", "dos", "plano"] as const;
const near = (p: { x: number; z: number }, ring: { x: number; z: number }[]) =>
  Math.min(...ring.map((a, i) => distance(project(p, a, ring[(i + 1) % ring.length]!).point, p)));

describe("remates del techo de chapa", () => {
  it("la cenefa corre por todo el borde del techo, sin piezas sueltas, en todas las distribuciones y formas de techo", () => {
    for (const plan of plans)
      for (const roofType of ROOFS) {
        const c = { ...buildLayoutProposal(initialConfig("woodframe"), plan), roofType },
          outline = offsetContour(c.contour, c.overhang),
          fascia = buildRoofTrim(c).fascia,
          pos = fascia.getAttribute("position"),
          normal = fascia.getAttribute("normal");
        expect(pos.count, `${plan.id} ${roofType}`).toBeGreaterThan(0);
        for (let i = 0; i < pos.count; i++)
          expect(
            near({ x: pos.getX(i), z: pos.getZ(i) }, outline),
            `${plan.id} ${roofType}`,
            // en las esquinas entrantes el inglete llega a la diagonal del espesor
          ).toBeLessThan(ROOF_TRIM.fasciaThickness * Math.SQRT2 + 1e-4);
        // el borde completo: el canto de abajo, del lado de afuera, mide lo mismo que el perímetro del techo
        let length = 0;
        for (let i = 0; i < pos.count; i += 3) {
          if (normal.getY(i) > -0.5) continue;
          const tri = [0, 1, 2].map((k) => ({ x: pos.getX(i + k), z: pos.getZ(i + k) }));
          tri.forEach((a, k) => {
            const b = tri[(k + 1) % 3]!;
            if (near(a, outline) < 1e-4 && near(b, outline) < 1e-4) length += distance(a, b);
          });
        }
        const perimeter = outline.reduce(
          (s, a, i) => s + distance(a, outline[(i + 1) % outline.length]!),
          0,
        );
        expect(length, `${plan.id} ${roofType}`).toBeCloseTo(perimeter, 1);
      }
  });

  it("el cielorraso del alero queda afuera de los muros y mira hacia abajo", () => {
    for (const plan of plans)
      for (const roofType of ROOFS) {
        const c = { ...buildLayoutProposal(initialConfig("woodframe"), plan), roofType },
          wall = offsetContour(c.contour, exteriorThickness(c.finish) / 2 - 1e-3),
          g = buildRoofTrim(c).soffit,
          pos = g.getAttribute("position"),
          nrm = g.getAttribute("normal");
        expect(pos.count, `${plan.id} ${roofType}`).toBeGreaterThan(0);
        for (let i = 0; i < pos.count; i++) {
          expect(
            inside({ x: pos.getX(i), z: pos.getZ(i) }, wall, false),
            `${plan.id} ${roofType}`,
          ).toBe(false);
          expect(nrm.getY(i), `${plan.id} ${roofType}`).toBeLessThan(0);
        }
      }
  });

  it("la cumbrera va sobre la arista alta del techo a dos aguas y no existe en el techo a un agua ni en el plano", () => {
    const plan = plans.find((p) => p.footprint === "rectangular")!;
    for (const roofType of ROOFS) {
      const c = { ...buildLayoutProposal(initialConfig("woodframe"), plan), roofType },
        count = buildRoofTrim(c).ridge.getAttribute("position").count;
      if (roofType === "dos") expect(count).toBeGreaterThan(0);
      else expect(count).toBe(0);
    }
  });
});

describe("remates del siding", () => {
  it("esquineros en las esquinas salientes, hacia afuera, y el siding baja hasta tapar el borde del piso", () => {
    const c = initialConfig("woodframe"),
      walls = designWalls(c, 0).filter((w) => w.id.startsWith("edge-"));
    for (const w of walls) {
      const seg = resolveWall(c, w.id, 0)!,
        ring = wallLocalRing(seg, designWalls(c, 0)),
        side = interiorSide(seg, c.contour),
        length = distance(seg.a, seg.b),
        { skirt, trim } = exteriorTrim(ring, side, length, 2.6, true, GEOMETRY.slabThickness);
      // rectángulo: las dos puntas de cada muro son esquinas salientes → dos esquineros y la tabla de remate
      expect(trim).toHaveLength(3);
      for (const b of trim) expect(Math.sign(b.pos[2]), w.id).toBe(-side);
      expect(skirt).toHaveLength(1);
      expect(skirt[0]!.pos[1] - skirt[0]!.size[1] / 2).toBeCloseTo(
        -(GEOMETRY.slabThickness + WALL_TRIM.skirtBelow),
        6,
      );
      expect(skirt[0]!.pos[1] + skirt[0]!.size[1] / 2).toBeCloseTo(0, 6);
    }
  });
});

describe("esquineros y techo", () => {
  it("en la última planta llegan hasta la chapa, sin pasarla ni quedarse cortos, en todas las plantas y techos", () => {
    for (const form of ["rectangular", "L", "U", "T", "escalonada"] as const)
      for (const roofType of ROOFS)
        for (const roofDirection of ["x", "z"] as const)
          for (const [roofPitch, overhang] of [
            [6, 0],
            [25, 0.3],
            [40, 0.8],
          ] as const) {
            const contour = presetPolygon(form, 72),
              c = {
                ...initialConfig("woodframe"),
                contour,
                walls: [[]],
                openings: [],
                roofType,
                roofDirection,
                roofPitch,
                overhang,
              },
              roof = woodframeRoof(c),
              walls = designWalls(c, 0).filter((w) => w.id.startsWith("edge-")),
              name = `${form} ${roofType} ${roofDirection} ${roofPitch}°`;
            let posts = 0;
            for (const w of walls) {
              const seg = resolveWall(c, w.id, 0)!,
                roofAt = roofOverWall(seg, roof.heightAt),
                args = [
                  wallLocalRing(seg, designWalls(c, 0)),
                  interiorSide(seg, contour),
                  distance(seg.a, seg.b),
                  3.2,
                  true,
                  GEOMETRY.slabThickness,
                ] as const,
                flat = exteriorTrim(...args).trim,
                { trim } = exteriorTrim(...args, roofAt);
              trim.forEach((b, i) => {
                if (b.size[1] < 1) return; // la tabla de abajo
                posts++;
                const top = b.pos[1] + b.size[1] / 2 - 3.2,
                  under = [-1, 1].flatMap((sx) =>
                    [-1, 1].map((sz) =>
                      roofAt(b.pos[0] + (sx * b.size[0]) / 2, b.pos[2] + (sz * b.size[2]) / 2),
                    ),
                  );
                expect(top, name).toBeCloseTo(Math.min(...under) - WALL_TRIM.underRoof, 6);
                // nunca baja respecto del muro más que lo que baja la chapa
                expect(b.pos[1] - b.size[1] / 2, name).toBeCloseTo(
                  flat[i]!.pos[1] - flat[i]!.size[1] / 2,
                  6,
                );
              });
            }
            // un esquinero por cara en cada esquina saliente y un listón en cada entrante
            const concave = contour.filter((p, i) => {
              const [a, b] = [
                contour[(i + contour.length - 1) % contour.length]!,
                contour[(i + 1) % contour.length]!,
              ];
              return (
                ((p.x - a.x) * (b.z - p.z) - (p.z - a.z) * (b.x - p.x)) * signedArea(contour) < 0
              );
            }).length;
            expect(posts, name).toBe((contour.length - concave) * 2 + concave);
          }
  });
});

describe("zócalos", () => {
  it("corren por las paredes de los ambientes, no entran a los baños y se cortan en las puertas", () => {
    for (const plan of plans) {
      const c = buildLayoutProposal(initialConfig("woodframe"), plan);
      for (let floor = 0; floor < c.floors; floor++) {
        const boards = baseboards(c, floor);
        expect(boards.length, plan.id).toBeGreaterThan(0);
        const baths = roomRegions(
          c,
          floor,
          (name, area) => area <= BATH_MAX_AREA && isBathName(name),
        ).map((r) => r.rings[0]!);
        const doors = c.openings
          .filter((o) => o.floor === floor && OPENINGS_CATALOG[o.type].sill === 0)
          .map((o) => {
            const seg = resolveWall(c, o.wall, floor)!,
              len = distance(seg.a, seg.b),
              d = { x: (seg.b.x - seg.a.x) / len, z: (seg.b.z - seg.a.z) / len };
            return {
              x: (seg.a.x + seg.b.x) / 2 + d.x * o.offset,
              z: (seg.a.z + seg.b.z) / 2 + d.z * o.offset,
              half: OPENINGS_CATALOG[o.type].width / 2 - 0.01,
            };
          });
        for (const b of boards) {
          const mid = {
            x: b.a.x + (b.dir.x * (b.t0 + b.t1)) / 2 + b.n.x * 0.01,
            z: b.a.z + (b.dir.z * (b.t0 + b.t1)) / 2 + b.n.z * 0.01,
          };
          expect(
            baths.some((r) => inside(mid, r, false)),
            `${plan.id}: zócalo en un baño`,
          ).toBe(false);
          // ninguna puerta queda tapada: el centro de cada puerta está lejos del tramo del zócalo (sobre la misma recta)
          for (const d of doors) {
            const rel = { x: d.x - b.a.x, z: d.z - b.a.z },
              t = rel.x * b.dir.x + rel.z * b.dir.z,
              off = Math.abs(rel.x * b.dir.z - rel.z * b.dir.x);
            if (off > 0.2) continue;
            expect(
              t + d.half <= b.t0 + 1e-6 || t - d.half >= b.t1 - 1e-6,
              `${plan.id}: zócalo cruzando una puerta`,
            ).toBe(true);
          }
        }
      }
    }
  });
});

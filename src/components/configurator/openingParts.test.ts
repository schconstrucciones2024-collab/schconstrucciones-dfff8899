import { describe, expect, it } from "vitest";
import { OPENINGS_CATALOG, OPENING_TYPES, type OpeningType } from "@/config/openingsCatalog";
import {
  allParts,
  openingParts,
  OPENING_PARTS as P,
  type OpeningSetting,
  type PartBox,
} from "./openingParts";

const EPS = 1e-6;
const lo = (b: PartBox, k: 0 | 1 | 2) => b.pos[k] - b.size[k] / 2;
const hi = (b: PartBox, k: 0 | 1 | 2) => b.pos[k] + b.size[k] / 2;
/** Volumen compartido por dos cajas (0 si solo se tocan). */
const overlap = (a: PartBox, b: PartBox) =>
  ([0, 1, 2] as const).reduce<number>(
    (v, k) => v * Math.max(0, Math.min(hi(a, k), hi(b, k)) - Math.max(lo(a, k), lo(b, k))),
    1,
  );

const SETTINGS: (OpeningSetting & { name: string })[] = [
  { name: "muro exterior de woodframe", thickness: 0.15, exterior: 1, masonry: false },
  {
    name: "muro exterior de woodframe, calle del otro lado",
    thickness: 0.15,
    exterior: -1,
    masonry: false,
  },
  { name: "tabique interior", thickness: 0.1, exterior: 0, masonry: false },
  { name: "muro de mampostería", thickness: 0.2, exterior: -1, masonry: true },
];
const cases = SETTINGS.flatMap((s) =>
  OPENING_TYPES.map((type) => ({ type, s, parts: openingParts(type, s) })),
);
const label = (type: OpeningType, s: { name: string }) => `${type} en ${s.name}`;

describe("piezas de puertas y ventanas", () => {
  it("todas las piezas son cajas de medidas positivas", () => {
    for (const { type, s, parts } of cases)
      for (const b of allParts(parts))
        for (const k of [0, 1, 2] as const) expect(b.size[k], label(type, s)).toBeGreaterThan(0);
  });

  it("la carpintería, el vidrio, la hoja y el revestimiento quedan dentro del vano y del espesor del muro", () => {
    for (const { type, s, parts } of cases) {
      const spec = OPENINGS_CATALOG[type],
        sill = Math.max(0, spec.sill),
        h = s.thickness / 2 + P.liningLip;
      for (const b of [
        ...parts.frame,
        ...parts.sash,
        ...parts.glass,
        ...parts.leaf,
        ...parts.lining,
      ]) {
        if (parts.frame.includes(b) && hi(b, 1) <= P.threshold + EPS) continue; // el umbral de las puertas sale un poco afuera
        expect(lo(b, 0), label(type, s)).toBeGreaterThanOrEqual(-spec.width / 2 - EPS);
        expect(hi(b, 0), label(type, s)).toBeLessThanOrEqual(spec.width / 2 + EPS);
        expect(lo(b, 1), label(type, s)).toBeGreaterThanOrEqual(sill - EPS);
        expect(hi(b, 1), label(type, s)).toBeLessThanOrEqual(sill + spec.height + EPS);
        expect(Math.abs(lo(b, 2)), label(type, s)).toBeLessThanOrEqual(h + EPS);
        expect(Math.abs(hi(b, 2)), label(type, s)).toBeLessThanOrEqual(h + EPS);
      }
    }
  });

  it("las ventanas tienen dos hojas corredizas en rieles distintos, que se solapan al centro, y un vidrio dentro de cada una", () => {
    for (const { type, s, parts } of cases) {
      if (type === "entrada" || type === "interior") {
        expect(parts.sash, label(type, s)).toHaveLength(0);
        expect(parts.glass, label(type, s)).toHaveLength(0);
        continue;
      }
      expect(parts.glass, label(type, s)).toHaveLength(2);
      const [left, right] = [parts.sash.slice(0, 4), parts.sash.slice(4)];
      const span = (boxes: PartBox[], k: 0 | 1 | 2) => [
        Math.min(...boxes.map((b) => lo(b, k))),
        Math.max(...boxes.map((b) => hi(b, k))),
      ];
      const [lx, rx] = [span(left, 0), span(right, 0)],
        [lz, rz] = [span(left, 2), span(right, 2)];
      // se solapan en x lo que dice `meet` y no comparten riel (sus profundidades no se cruzan)
      expect(lx[1]! - rx[0]!).toBeCloseTo(P.meet, 6);
      expect(
        Math.min(lz[1]!, rz[1]!) - Math.max(lz[0]!, rz[0]!),
        label(type, s),
      ).toBeLessThanOrEqual(EPS);
      parts.glass.forEach((g, i) => {
        const sash = i === 0 ? left : right;
        expect(lo(g, 0)).toBeGreaterThan(span(sash, 0)[0]!);
        expect(hi(g, 0)).toBeLessThan(span(sash, 0)[1]!);
        expect(lo(g, 2)).toBeGreaterThan(span(sash, 2)[0]!);
        expect(hi(g, 2)).toBeLessThan(span(sash, 2)[1]!);
      });
    }
  });

  it("cada hoja entra en el canal del marco fijo, sin pasarse, para que la unión no deje ver la luz de atrás", () => {
    for (const { type, s, parts } of cases) {
      if (parts.sash.length === 0) continue;
      const marco = [0, 1].map((k) => [
          Math.min(...parts.frame.map((b) => lo(b, k as 0 | 1))),
          Math.max(...parts.frame.map((b) => hi(b, k as 0 | 1))),
        ]),
        hojas = [0, 1].map((k) => [
          Math.min(...parts.sash.map((b) => lo(b, k as 0 | 1))),
          Math.max(...parts.sash.map((b) => hi(b, k as 0 | 1))),
        ]),
        riel = Math.min(...parts.frame.map((b) => b.size[1]));
      for (const k of [0, 1]) {
        const abajo = k === 1 ? riel : P.frameFace;
        expect(hojas[k]![0]! - marco[k]![0]!, label(type, s)).toBeCloseTo(abajo - P.sashBite, 6);
        expect(marco[k]![1]! - hojas[k]![1]!, label(type, s)).toBeCloseTo(
          P.frameFace - P.sashBite,
          6,
        );
      }
    }
  });

  it("ninguna pieza se mete dentro de otra de distinto material (solo se tocan), salvo el vidrio dentro de su perfil", () => {
    const groups = ["frame", "sash", "trim", "lining", "doorFrame", "leaf", "stone"] as const;
    for (const { type, s, parts } of cases)
      for (let i = 0; i < groups.length; i++)
        for (let j = i + 1; j < groups.length; j++) {
          // El marco fijo y las hojas son del mismo aluminio: la hoja entra en su canal (ver la prueba anterior).
          if (groups[i] === "frame" && groups[j] === "sash") continue;
          for (const a of parts[groups[i]!])
            for (const b of parts[groups[j]!])
              expect(overlap(a, b), `${label(type, s)}: ${groups[i]} y ${groups[j]}`).toBeLessThan(
                1e-9,
              );
        }
  });

  it("del lado de la calle van el contramarco y el alféizar; en un tabique, nada de eso", () => {
    for (const { type, s, parts } of cases) {
      if (s.exterior === 0 || s.masonry) {
        expect(parts.trim, label(type, s)).toHaveLength(0);
        continue;
      }
      const h = s.thickness / 2;
      for (const b of parts.trim) {
        // apoyados en la cara del muro (o, el alféizar, desde el marco), siempre hacia afuera
        const inner = s.exterior === 1 ? lo(b, 2) : -hi(b, 2);
        expect(inner, label(type, s)).toBeGreaterThanOrEqual(h - P.frameRecess - EPS);
      }
      const sill = OPENINGS_CATALOG[type].sill > 0;
      expect(parts.trim.length, label(type, s)).toBe(sill ? 4 : 3);
    }
  });

  it("las puertas tienen picaporte de los dos lados y la hoja no toca el umbral", () => {
    for (const { type, s, parts } of cases) {
      if (type !== "entrada" && type !== "interior") continue;
      const leaf = parts.leaf[0]!;
      const sides = new Set(parts.hardware.map((b) => Math.sign(b.pos[2] - leaf.pos[2])));
      expect(sides, label(type, s)).toEqual(new Set([1, -1]));
      for (const t of parts.frame.filter((b) => hi(b, 1) <= P.threshold + EPS))
        expect(lo(leaf, 1)).toBeGreaterThan(hi(t, 1));
    }
  });

  it("en la construcción tradicional se mantiene el alféizar de hormigón de las ventanas", () => {
    const parts = openingParts("ventana", SETTINGS[3]!);
    expect(parts.stone).toHaveLength(1);
    expect(parts.lining).toHaveLength(0);
    // Se apoya en el borde del vano, apenas más alto que él: a la misma altura, las dos caras titilarían.
    const vano = OPENINGS_CATALOG.ventana.sill,
      piedra = parts.stone[0]!;
    expect(lo(piedra, 1)).toBeLessThan(vano);
    expect(hi(piedra, 1)).toBeGreaterThan(vano + 0.002);
  });
});

import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { cajaGeometry, maderaGeometry, mineralGeometry } from "./maderaMeshes";

const BISEL = 0.004;
/** Una tabla, un tirante a lo largo de z y un poste: los tres con los cantos matados. */
const PIEZAS = [
  [2, 0.025, 0.12],
  [0.07, 0.18, 3],
  [0.16, 2.4, 0.16],
] as const;

describe("maderas con los cantos matados", () => {
  it("miden lo que dicen y el bisel corre por los cantos largos, sea cual sea su dirección", () => {
    for (const size of PIEZAS) {
      const g = cajaGeometry({ size, bevel: BISEL }),
        p = g.getAttribute("position"),
        largo = (size as readonly number[]).indexOf(Math.max(...size)),
        otros = [0, 1, 2].filter((k) => k !== largo);
      g.computeBoundingBox();
      g.boundingBox!.getSize(new THREE.Vector3())
        .toArray()
        .forEach((v, k) => expect(v).toBeCloseTo(size[k]!, 6));
      for (let i = 0; i < p.count; i++) {
        const alBorde = otros.filter((k) => size[k]! / 2 - Math.abs(p.getComponent(i, k)) < 1e-6);
        expect(alBorde.length, `${size}: queda un canto vivo`).toBeLessThan(2);
      }
      g.dispose();
    }
  });

  it("la luz pasa de una cara a la otra a lo ancho del bisel: cada vértice lleva la normal de su cara", () => {
    for (const size of PIEZAS)
      for (const g of [
        maderaGeometry({ size, pos: [1, 2, 3], bevel: BISEL }),
        mineralGeometry({ size, pos: [1, 2, 3], bevel: BISEL }),
      ]) {
        const n = g.getAttribute("normal"),
          p = g.getAttribute("position");
        for (let i = 0; i < n.count; i++) {
          const dir = [0, 1, 2].map((k) => n.getComponent(i, k)),
            cara = dir.findIndex((v) => Math.abs(v) > 0.99);
          expect(cara).toBeGreaterThanOrEqual(0);
          // y ese vértice está sobre esa cara, del lado que dice la normal; el canto de abajo entero sigue a la cara del costado
          const delCanto = cara !== 1 && 2 - p.getY(i) > size[1] / 2 - 1e-6,
            entra = size[cara]! / 2 - (p.getComponent(i, cara) - [1, 2, 3][cara]!) * dir[cara]!;
          expect(Math.min(entra, delCanto ? Math.abs(entra - BISEL) : entra)).toBeCloseTo(0, 5);
        }
        g.dispose();
      }
  });

  it("sin bisel es una caja común", () => {
    const g = cajaGeometry({ size: [1, 1, 1] });
    expect(g.getAttribute("position").count).toBe(24);
    g.dispose();
  });
});

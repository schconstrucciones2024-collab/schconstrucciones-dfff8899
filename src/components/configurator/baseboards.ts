import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Point } from "@/config/geometry";
import type { HouseConfig } from "@/store/useConfigurator";
import { BATH_MAX_AREA, isBathName, roomRegions } from "./bathTiling";
import { OPENING_PARTS } from "./openingParts";

/** Zócalo interior (m): alto, espesor y separación de la cara del muro (el revestimiento interior va 2 mm afuera del muro). */
export const BASEBOARD = { height: 0.07, thickness: 0.012, offset: 0.0025 } as const;

/** Un tramo de zócalo sobre la cara de una pared: de `t0` a `t1` a lo largo de `dir`, desde `a`; `n` apunta al ambiente. */
export type Baseboard = { a: Point; dir: Point; n: Point; t0: number; t1: number };

/**
 * Zócalos de los ambientes (los baños no: llevan cerámica hasta el cielorraso). Corren por cada tramo de pared y se cortan en
 * las puertas: en las que se abren, también donde va el contramarco; bajo las ventanas siguen de largo.
 */
export function baseboards(c: HouseConfig, floor: number): Baseboard[] {
  const out: Baseboard[] = [];
  for (const region of roomRegions(
    c,
    floor,
    (name, area) => !(area <= BATH_MAX_AREA && isBathName(name)),
  ))
    for (const e of region.edges) {
      const add = (t0: number, t1: number) => {
        if (t1 - t0 > 0.02) out.push({ a: e.a, dir: e.dir, n: e.n, t0, t1 });
      };
      let cursor = 0;
      for (const cut of e.cuts) {
        if (cut.sill > 0.05) continue;
        const pad =
            cut.type === "entrada" || cut.type === "interior" ? OPENING_PARTS.casingWidth : 0,
          t0 = Math.max(0, cut.t0 - pad),
          t1 = Math.min(e.len, cut.t1 + pad);
        add(cursor, t0);
        cursor = Math.max(cursor, t1);
      }
      add(cursor, e.len);
    }
  return out;
}

/** Los zócalos de una planta en una sola malla. */
export function baseboardGeometry(boards: Baseboard[]): THREE.BufferGeometry | null {
  if (!boards.length) return null;
  const B = BASEBOARD;
  const geos = boards.map((b) => {
    const len = b.t1 - b.t0,
      mid = (b.t0 + b.t1) / 2,
      d = B.offset + B.thickness / 2,
      g = new THREE.BoxGeometry(len, B.height, B.thickness);
    g.rotateY(-Math.atan2(b.dir.z, b.dir.x));
    g.translate(b.a.x + b.dir.x * mid + b.n.x * d, B.height / 2, b.a.z + b.dir.z * mid + b.n.z * d);
    return g;
  });
  const merged = mergeGeometries(geos);
  geos.forEach((g) => g.dispose());
  return merged;
}

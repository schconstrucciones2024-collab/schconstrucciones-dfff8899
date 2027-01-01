import {
  GEOMETRY,
  bounds,
  detectRooms,
  distance,
  inside,
  project,
  type Point,
} from "@/config/geometry";
import type { Lampara } from "@/lib/volumenDeLuz";
import { FLOOR_STEP, floorBase, type HouseConfig } from "@/store/useConfigurator";

/**
 * Las luces de la casa: una en cada ambiente, o más si es grande. No son luces de three, que atravesarían las paredes o pedirían seis mapas de sombras
 * cada una: entran en la cuenta de la luz de la casa (`VolumenDeLuz.encender`), así que alumbran solo lo que ven, rebotan en las paredes y salen
 * al terreno por las ventanas.
 */

/** Altura sobre el piso (m), hasta dónde llega cada una (m) y su color, lineal: una lámpara cálida, vista por un ojo que ya se acostumbró a ella. */
const ALTO = 2.15;
const ALCANCE = 9;
const CALIDA = [1, 0.716, 0.402] as const;
/** Cuánto alumbran entre todas por metro cuadrado de ambiente. En uno más chico que `CHICO` (m²), hasta la mitad: las paredes quedan más cerca. */
const LUZ = 0.4;
const CHICO = 14;
/** Un ambiente más grande que esto (m²) lleva más de una, repartidas a lo largo; y cuántas como mucho. */
const AREA = 17;
const MAXIMO = 4;
/** Distancia entre los lugares que se prueban (m). */
const PASO = 0.2;

const alBorde = (p: Point, borde: readonly Point[]) =>
  borde.reduce(
    (d, a, i) => Math.min(d, distance(project(p, a, borde[(i + 1) % borde.length]!).point, p)),
    Infinity,
  );

/** Dónde van las `cuantas` lámparas de un ambiente: en el lugar más despejado de cada parte. Nunca quedan en una pared ni afuera. */
export function lugaresDeLampara(
  ambiente: { polygon: Point[]; holes?: Point[][] },
  cuantas: number,
): Point[] {
  const b = bounds(ambiente.polygon),
    anchoX = b.maxX - b.minX,
    anchoZ = b.maxZ - b.minZ,
    enX = anchoX >= anchoZ ? cuantas : 1,
    enZ = anchoX >= anchoZ ? 1 : cuantas,
    bordes = [ambiente.polygon, ...(ambiente.holes ?? [])],
    lugares: Point[] = [];
  for (let n = 0; n < cuantas; n++) {
    const x0 = b.minX + (anchoX * (enX > 1 ? n : 0)) / enX,
      z0 = b.minZ + (anchoZ * (enZ > 1 ? n : 0)) / enZ,
      medio = { x: x0 + anchoX / enX / 2, z: z0 + anchoZ / enZ / 2 };
    let mejor: Point | null = null,
      puntaje = -Infinity;
    for (let x = x0 + PASO / 2; x < x0 + anchoX / enX; x += PASO)
      for (let z = z0 + PASO / 2; z < z0 + anchoZ / enZ; z += PASO) {
        const p = { x, z };
        if (!inside(p, ambiente.polygon) || ambiente.holes?.some((h) => inside(p, h))) continue;
        // cerca del centro de su parte, mientras no quede contra una pared
        const v = Math.min(...bordes.map((borde) => alBorde(p, borde))) - 0.35 * distance(p, medio);
        if (v > puntaje) [mejor, puntaje] = [p, v];
      }
    if (mejor) lugares.push(mejor);
  }
  return lugares;
}

/** Las luces de las plantas que se muestran, de abajo hasta `hasta`, en el marco de la casa. */
export function lamparasDeLaCasa(c: HouseConfig, hasta = c.floors - 1): Lampara[] {
  const base = floorBase(c),
    out: Lampara[] = [];
  for (let planta = 0; planta <= Math.min(hasta, c.floors - 1); planta++)
    for (const ambiente of detectRooms(c.contour, c.walls[planta] ?? [])) {
      const { area } = ambiente,
        lugares = lugaresDeLampara(
          ambiente,
          Math.min(MAXIMO, Math.max(1, Math.round(area / AREA))),
        ),
        luz = (LUZ * area * Math.min(1, 0.5 + (0.5 * area) / CHICO)) / Math.max(1, lugares.length);
      for (const { x, z } of lugares)
        out.push({
          en: [x, base + planta * FLOOR_STEP + Math.min(ALTO, GEOMETRY.wallHeight - 0.3), z],
          color: [CALIDA[0] * luz, CALIDA[1] * luz, CALIDA[2] * luz],
          alcance: ALCANCE,
        });
    }
  return out;
}

import { alPaisaje, type Giro } from "@/config/escenarios";
import type { Point } from "@/config/geometry";
import { smoothstep, type Bioma } from "./landscape";
import { toWorld, type HouseFrame } from "./vegetation";

/**
 * Dónde apoya la casa en un terreno con relieve: debajo de ella, del deck y del parrillero el suelo es plano (y = 0) y alrededor
 * se funde con el del lugar. Si la casa se mueve, crece o gira, el lugar plano la sigue. Es una sola cuenta para la malla del
 * terreno, las plantas, los árboles plantados, la cámara y el paseo a pie.
 */

/** Rectángulo girado, en las coordenadas del paisaje: centro, medios lados y rumbo de su primer lado. */
export type Apoyo = { x: number; z: number; hx: number; hz: number; c: number; s: number };

/** Hasta dónde sigue plano y dónde ya manda el relieve, desde el borde del rectángulo (m). */
export const AIRE_APOYO = { llano: 1.4, hasta: 9 } as const;

/** El rectángulo que ocupan la casa y lo que la rodea. `alrededor`: esquinas del deck en planta y del parrillero, ya en el mundo. */
export function apoyoDe(house: HouseFrame, giro: Giro, alrededor: readonly Point[] = []): Apoyo {
  const o = toWorld({ x: 0, z: 0 }, house),
    e = toWorld({ x: 1, z: 0 }, house),
    c = e.x - o.x,
    s = e.z - o.z,
    puntos = [...house.contour.map((p) => toWorld(p, house)), ...alrededor],
    u = puntos.map((p) => p.x * c + p.z * s),
    v = puntos.map((p) => p.z * c - p.x * s),
    [u0, u1, v0, v1] = puntos.length
      ? [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)]
      : [-4, 4, -4, 4],
    [mu, mv] = [(u0 + u1) / 2, (v0 + v1) / 2],
    centro = alPaisaje(mu * c - mv * s, mu * s + mv * c, giro),
    eje = alPaisaje(c, s, giro);
  return { ...centro, hx: (u1 - u0) / 2, hz: (v1 - v0) / 2, c: eje.x, s: eje.z };
}

/** Cuánto manda el lugar plano en un punto (1 = debajo de la casa, 0 = el relieve tal cual). */
export function llanoEn(a: Apoyo, x: number, z: number): number {
  const dx = x - a.x,
    dz = z - a.z,
    qx = Math.abs(dx * a.c + dz * a.s) - a.hx,
    qz = Math.abs(dz * a.c - dx * a.s) - a.hz,
    d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
  return 1 - smoothstep(AIRE_APOYO.llano, AIRE_APOYO.hasta, d);
}

/** Altura de lo que se pisa con la casa puesta, en las coordenadas del paisaje. */
export const conApoyo = (bioma: Bioma, a: Apoyo) =>
  bioma.relieveEnLote
    ? (x: number, z: number) => bioma.height(x, z) * (1 - llanoEn(a, x, z))
    : bioma.height;

type Vec3 = { x: number; y: number; z: number };
/** Dónde toca el suelo un rayo que baja desde la cámara; `null` si no llega a tocarlo en `hasta` metros. */
export function rayoAlSuelo(
  o: Vec3,
  d: Vec3,
  suelo: (x: number, z: number) => number,
  hasta = 160,
): Point | null {
  const sobra = (k: number) => o.y + d.y * k - suelo(o.x + d.x * k, o.z + d.z * k);
  let antes = 0;
  if (sobra(0) <= 0) return null;
  for (let k = 0.5; k <= hasta; k += Math.max(0.35, k * 0.03)) {
    if (sobra(k) > 0) {
      antes = k;
      continue;
    }
    let a = antes,
      b = k;
    for (let i = 0; i < 14; i++) {
      const m = (a + b) / 2;
      if (sobra(m) > 0) a = m;
      else b = m;
    }
    return { x: o.x + d.x * b, z: o.z + d.z * b };
  }
  return null;
}

/**
 * La pared por capas sin WebGL: a partir del mismo modelo del visor 3D (`wallModel.ts`) calcula las caras que se ven y en qué
 * orden pintarlas, en perspectiva axonométrica. Es código puro: `ParedPlana.tsx` solo pasa el resultado a un lienzo 2D.
 */
import type { WallMaterialKind } from "@/config/wallSystems";
import {
  solidFromSpec,
  specKey,
  type Solid,
  type SolidSpec,
  type Vec2,
  type Vec3,
} from "./wallGeometry";
import type { Part, WallModel } from "./wallModel";

export type Punto = Vec2;
export type CaraPlana = {
  capa: string;
  material: WallMaterialKind;
  /** Contorno, en metros sobre el plano del dibujo (x a la derecha, y hacia abajo). */
  puntos: Punto[];
  /** Lleva las coordenadas de la textura (metros) al dibujo: x = a·u + c·v + e, y = b·u + d·v + f. */
  uv: [number, number, number, number, number, number];
  /** 1 = el color del material; menos, en sombra; más, a pleno sol. */
  luz: number;
  opacidad: number;
  /** Si el canto se dibuja con una línea (las piezas redondas y onduladas, no). */
  linea: boolean;
};
export type ParedEnDibujo = { modelo: WallModel; origen: Vec3 };
export type Mirada = { az: number; el: number };

type Cara = { v: Vec3[]; uv: Vec2[]; n: Vec3 };
const CACHE = new Map<string, Cara[]>();

const punto = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Las caras planas de una pieza: los dos triángulos de cada cuadrilátero se juntan en uno. */
export function carasDe(spec: SolidSpec): Cara[] {
  const clave = specKey(spec);
  const guardada = CACHE.get(clave);
  if (guardada) return guardada;
  const s: Solid = solidFromSpec(spec);
  const caras: Cara[] = [];
  const vert = (i: number): Vec3 => [
    s.positions[i * 3]!,
    s.positions[i * 3 + 1]!,
    s.positions[i * 3 + 2]!,
  ];
  for (let t = 0; t < s.indices.length;) {
    const [a, b, c, d, e, f] = s.indices.slice(t, t + 6) as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const cuadro = t + 6 <= s.indices.length && a === d && (c === e || b === f);
    const orden = cuadro ? (c === e ? [a, b, c, f] : [a, e, b, c]) : [a, b, c];
    t += cuadro ? 6 : 3;
    const v = orden.map(vert);
    const [p, q, r] = v as [Vec3, Vec3, Vec3];
    const x: Vec3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
      y: Vec3 = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n: Vec3 = [
      x[1] * y[2] - x[2] * y[1],
      x[2] * y[0] - x[0] * y[2],
      x[0] * y[1] - x[1] * y[0],
    ];
    const largo = Math.hypot(...n);
    if (largo < 1e-12) continue;
    caras.push({
      v,
      uv: orden.map((i) => [s.uvs[i * 2]!, s.uvs[i * 2 + 1]!]),
      n: [n[0] / largo, n[1] / largo, n[2] / largo],
    });
  }
  CACHE.set(clave, caras);
  return caras;
}

/** Hacia dónde está quien mira, y los ejes del dibujo. */
export function ejes({ az, el }: Mirada): { hacia: Vec3; derecha: Vec3; arriba: Vec3 } {
  const [sa, ca, se, ce] = [Math.sin(az), Math.cos(az), Math.sin(el), Math.cos(el)];
  return { hacia: [sa * ce, se, ca * ce], derecha: [ca, 0, -sa], arriba: [-sa * se, ce, -ca * se] };
}

/** Luz del dibujo: de frente y de arriba, apenas de costado, para que el frente y el canto se distingan. */
const LUZ: Vec3 = [0.22, 0.72, 0.66],
  RELLENO: Vec3 = [-0.57, 0.3, -0.76];
const luzDe = (n: Vec3) =>
  0.48 + 0.85 * Math.max(0, punto(n, LUZ)) + 0.52 * Math.max(0, punto(n, RELLENO));

type Pieza = {
  parte: Part;
  capa: string;
  centro: Vec3;
  min: Vec3;
  max: Vec3;
  caja: [number, number, number, number];
  hondo: number;
};

/** ¿Hay que pintar `a` antes que `b`? 1 sí, −1 al revés, 0 da igual (no se tapan). */
function antes(a: Pieza, b: Pieza, hacia: Vec3): number {
  const E = 1e-4;
  if (
    a.caja[2] <= b.caja[0] + E ||
    b.caja[2] <= a.caja[0] + E ||
    a.caja[3] <= b.caja[1] + E ||
    b.caja[3] <= a.caja[1] + E
  )
    return 0;
  let orden = 0,
    separadas = false;
  for (let k = 0; k < 3; k++) {
    const lado = a.max[k]! <= b.min[k]! + E ? 1 : b.max[k]! <= a.min[k]! + E ? -1 : 0;
    if (!lado) continue;
    separadas = true;
    const o = Math.abs(hacia[k]!) < 1e-6 ? 0 : Math.sign(hacia[k]!) * lado;
    // Si un eje dice una cosa y otro la contraria, ninguna línea de la vista cruza a las dos: no se tapan.
    if (o && orden && o !== orden) return 0;
    if (o) orden = o;
  }
  if (separadas) return orden;
  // Una adentro de la otra (los hierros en el hormigón): lo translúcido va encima.
  const ta = (a.parte.opacity ?? 1) < 1,
    tb = (b.parte.opacity ?? 1) < 1;
  if (ta !== tb) return ta ? -1 : 1;
  return Math.sign(b.hondo - a.hondo);
}

/** De atrás hacia adelante. Si hubiera un ciclo, sigue por la pieza más lejana. */
function ordena(piezas: Pieza[], hacia: Vec3): Pieza[] {
  const n = piezas.length;
  const faltan = new Int32Array(n),
    despues: number[][] = piezas.map(() => []);
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const o = antes(piezas[i]!, piezas[j]!, hacia);
      if (o > 0) {
        despues[i]!.push(j);
        faltan[j]!++;
      } else if (o < 0) {
        despues[j]!.push(i);
        faltan[i]!++;
      }
    }
  const quedan = piezas.map((_, i) => i).sort((a, b) => piezas[a]!.hondo - piezas[b]!.hondo);
  const salida: Pieza[] = [];
  while (quedan.length) {
    const libre = quedan.findIndex((i) => faltan[i] === 0);
    const [i] = quedan.splice(Math.max(0, libre), 1) as [number];
    salida.push(piezas[i]!);
    for (const j of despues[i]!) faltan[j]!--;
  }
  return salida;
}

/**
 * Las caras a la vista de una o dos paredes, listas para pintar en orden. `separacion` va de 0 (armada) a 1 (capa por capa) y
 * `ocultas` son las capas que no se dibujan.
 */
export function dibujaPared(
  paredes: ParedEnDibujo[],
  { az, el, separacion, ocultas }: Mirada & { separacion: number; ocultas: string[] },
): CaraPlana[] {
  const { hacia, derecha, arriba } = ejes({ az, el });
  const piezas: Pieza[] = [];
  for (const { modelo, origen } of paredes)
    for (const capa of modelo.layers) {
      if (ocultas.includes(capa.id)) continue;
      for (const parte of capa.parts) {
        const centro = [0, 1, 2].map(
          (k) =>
            origen[k]! + parte.pos[k]! + (capa.explode[k]! + (parte.ex?.[k] ?? 0)) * separacion,
        ) as Vec3;
        const min: Vec3 = [Infinity, Infinity, Infinity],
          max: Vec3 = [-Infinity, -Infinity, -Infinity];
        const caja: Pieza["caja"] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const cara of carasDe(parte.spec))
          for (const v of cara.v) {
            const p: Vec3 = [v[0] + centro[0], v[1] + centro[1], v[2] + centro[2]];
            for (let k = 0; k < 3; k++) {
              min[k] = Math.min(min[k]!, p[k]!);
              max[k] = Math.max(max[k]!, p[k]!);
            }
            const x = punto(p, derecha),
              y = -punto(p, arriba);
            caja[0] = Math.min(caja[0], x);
            caja[1] = Math.min(caja[1], y);
            caja[2] = Math.max(caja[2], x);
            caja[3] = Math.max(caja[3], y);
          }
        piezas.push({
          parte,
          capa: capa.id,
          centro,
          min,
          max,
          caja,
          hondo: punto(
            [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
            hacia,
          ),
        });
      }
    }

  const salida: CaraPlana[] = [];
  for (const { parte, capa, centro } of ordena(piezas, hacia)) {
    const vistas = carasDe(parte.spec)
      .filter((c) => punto(c.n, hacia) > 1e-4)
      .map((c) => ({ c, hondo: c.v.reduce((s, v) => s + punto(v, hacia), 0) / c.v.length }));
    vistas.sort((a, b) => a.hondo - b.hondo);
    for (const { c } of vistas) {
      const puntos = c.v.map((v): Punto => {
        const p: Vec3 = [v[0] + centro[0], v[1] + centro[1], v[2] + centro[2]];
        return [punto(p, derecha), -punto(p, arriba)];
      });
      const [[u0, v0], [u1, v1], [u2, v2]] = c.uv as [Vec2, Vec2, Vec2];
      const [[x0, y0], [x1, y1], [x2, y2]] = puntos as [Punto, Punto, Punto];
      const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      const de = (p0: number, p1: number, p2: number): Vec2 =>
        Math.abs(det) < 1e-12
          ? [0, 0]
          : [
              ((p1 - p0) * (v2 - v0) - (p2 - p0) * (v1 - v0)) / det,
              ((p2 - p0) * (u1 - u0) - (p1 - p0) * (u2 - u0)) / det,
            ];
      const [a, cc] = de(x0, x1, x2),
        [b, d] = de(y0, y1, y2);
      salida.push({
        capa,
        material: parte.material,
        puntos,
        uv: [a, b, cc, d, x0 - a * u0 - cc * v0, y0 - b * u0 - d * v0],
        luz: luzDe(c.n) * (0.93 + parte.tint * 0.14),
        opacidad: parte.opacity ?? 1,
        linea: parte.spec.k === "box" || parte.spec.k === "lap" || parte.spec.k === "hollow",
      });
    }
  }
  return salida;
}

/** Qué capa hay en un punto del dibujo: la de más adelante. */
export function capaEn(caras: CaraPlana[], x: number, y: number): string | null {
  for (let i = caras.length - 1; i >= 0; i--) {
    const { puntos, capa } = caras[i]!;
    let adentro = false;
    for (let a = 0, b = puntos.length - 1; a < puntos.length; b = a++) {
      const [xa, ya] = puntos[a]!,
        [xb, yb] = puntos[b]!;
      if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) adentro = !adentro;
    }
    if (adentro) return capa;
  }
  return null;
}

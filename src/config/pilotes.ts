import { bounds, distance, signedArea, type Point } from "./geometry";
import { outwardOf } from "./roofShape";

/**
 * Base de pilotes de las casas: dónde va cada pilote y cada viga, calculado a partir de la planta. Las vigas corren a lo largo de
 * la casa, una bajo cada pared de ese lado y las que hagan falta en el medio; los pilotes las sostienen en sus dos puntas, bajo las
 * paredes que las cruzan y, si queda mucha distancia, a mitad de camino. Así todas las esquinas tienen apoyo en cualquier planta.
 *
 * Las medidas son las del dibujo del visor: no son un cálculo de estructura ni dicen cuánto soporta cada pieza.
 */
export const PILOTES = {
  /** Separación máxima entre pilotes de una viga y entre vigas (m). */
  separacion: 2.4,
  /** Dos vigas, o dos pilotes de una misma viga, no van más cerca que esto (salvo que las paredes lo pidan). */
  minima: 0.9,
  /** Del eje del muro al centro del pilote: queda apenas hacia adentro de la pared. */
  retiro: 0.17,
  /** Radio arriba y abajo: un rollizo es más ancho en la base. */
  radio: 0.108,
  radioBase: 0.12,
  /** Las vigas son dos tablas, una a cada lado de la espiga del pilote. */
  viga: { alto: 0.15, ancho: 0.045 },
  espiga: 0.1,
  /** Lo que la viga pasa del último pilote. */
  vuelo: 0.09,
  /** Lo que el pilote se hunde en el suelo. */
  enterrado: 0.35,
  /** Tirantes del piso (de canto, sobre las vigas): separación máxima, sección, largo de cada pieza y retiro a la cara del muro. */
  tirante: { cada: 0.6, alto: 0.15, ancho: 0.045, largo: 4.9, retiro: 0.08 },
} as const;

export type Pilote = Point & {
  /** 0 a 1, distinto en cada pilote y siempre el mismo para la misma posición: de acá sale su giro, su tono y su veta. */
  azar: number;
};
/** Viga: su eje, de punta a punta, y los pilotes que la sostienen (posición a lo largo, desde `a`). */
export type Viga = { a: Point; b: Point; apoyos: number[] };
export type Base = { along: "x" | "z"; pilotes: Pilote[]; vigas: Viga[] };

const EPS = 1e-6;

/** Tramos de la recta «`across` = v» que quedan adentro de la planta. */
function spansAt(
  contour: Point[],
  v: number,
  along: "x" | "z",
  across: "x" | "z",
): [number, number][] {
  const ts: number[] = [];
  contour.forEach((a, i) => {
    const b = contour[(i + 1) % contour.length]!;
    if (a[across] > v !== b[across] > v)
      ts.push(a[along] + ((v - a[across]) / (b[across] - a[across])) * (b[along] - a[along]));
  });
  ts.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < ts.length; i += 2) out.push([ts[i]!, ts[i + 1]!]);
  return out;
}

/** Agrega divisiones parejas donde dos posiciones seguidas quedan a más de `max`. */
function subdivide(vs: number[], max: number): number[] {
  const out: number[] = [];
  vs.forEach((v, i) => {
    const prev = vs[i - 1];
    if (prev !== undefined) {
      const n = Math.ceil((v - prev) / max - 1e-3);
      for (let k = 1; k < n; k++) out.push(prev + ((v - prev) * k) / n);
    }
    out.push(v);
  });
  return out;
}

/** Paredes paralelas a `axis`: posición de la línea de apoyo (hacia adentro de la pared) y tramo que ocupa cada una. */
function wallLines(
  contour: Point[],
  axis: "x" | "z",
  cross: "x" | "z",
): { v: number; from: number; to: number }[] {
  const sign = signedArea(contour) > 0 ? 1 : -1;
  return contour.flatMap((a, i) => {
    const b = contour[(i + 1) % contour.length]!;
    if (distance(a, b) < 0.05 || Math.abs(a[cross] - b[cross]) > 1e-4) return [];
    return [
      {
        v: a[cross] - outwardOf(a, b, sign)[cross] * PILOTES.retiro,
        from: Math.min(a[axis], b[axis]),
        to: Math.max(a[axis], b[axis]),
      },
    ];
  });
}

/**
 * Tirantes del piso: cruzan las vigas de pared a pared. Cada pieza mide como mucho lo que un tirante entero y los empalmes caen
 * sobre una viga.
 */
export function tirantesPiso(
  contour: Point[],
  { along, vigas }: Pick<Base, "along" | "vigas">,
): { a: Point; b: Point }[] {
  const T = PILOTES.tirante,
    across = along === "x" ? "z" : "x",
    b = bounds(contour),
    [from, to] = along === "x" ? [b.minX + 0.11, b.maxX - 0.11] : [b.minZ + 0.11, b.maxZ - 0.11],
    n = Math.max(1, Math.ceil((to - from) / T.cada)),
    out: { a: Point; b: Point }[] = [];
  for (let i = 0; i <= n; i++) {
    const u = from + ((to - from) * i) / n,
      apoyos = vigas
        .filter((v) => v.a[along] <= u && v.b[along] >= u)
        .map((v) => v.a[across])
        .sort((p, q) => p - q);
    // Pegado a una pared que corre en su mismo sentido no hay lugar para un tirante: tiene que entrar con sus dos caras.
    const entra = spansAt(contour, u - 0.1, across, along).flatMap(([p0, p1]) =>
      spansAt(contour, u + 0.1, across, along).map(([q0, q1]): [number, number] => [
        Math.max(p0, q0),
        Math.min(p1, q1),
      ]),
    );
    for (const [s0, s1] of entra) {
      const end = s1 - T.retiro;
      let v = s0 + T.retiro;
      while (end - v > 0.2) {
        const start = v,
          lejos =
            end - start <= T.largo
              ? undefined
              : apoyos
                  .filter((w) => w > start + 0.5 && w < end - 0.5 && w - start <= T.largo)
                  .at(-1),
          stop = lejos ?? end;
        out.push(
          along === "x"
            ? { a: { x: u, z: start }, b: { x: u, z: stop } }
            : { a: { x: start, z: u }, b: { x: stop, z: u } },
        );
        v = stop;
      }
    }
  }
  return out;
}

const azarDe = (p: Point) => {
  const s = Math.sin(p.x * 127.1 + p.z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export function basePilotes(contour: Point[]): Base {
  const P = PILOTES,
    b = bounds(contour),
    along = b.width >= b.depth ? "x" : "z",
    across = along === "x" ? "z" : "x",
    [lo, hi] = along === "x" ? [b.minZ, b.maxZ] : [b.minX, b.maxX];

  // Líneas de vigas: bajo cada pared del lado largo. Los bordes de una planta oblicua que no tienen pared paralela también llevan una.
  type Linea = { v: number; walls: [number, number][] };
  const lineas: Linea[] = [];
  for (const w of wallLines(contour, along, across).sort((p, q) => p.v - q.v)) {
    const same = lineas.find((l) => Math.abs(l.v - w.v) < 0.05);
    if (same) same.walls.push([w.from, w.to]);
    else lineas.push({ v: w.v, walls: [[w.from, w.to]] });
  }
  for (const v of [lo + P.retiro, hi - P.retiro])
    if (!lineas.some((l) => Math.abs(l.v - v) < P.minima)) lineas.push({ v, walls: [] });
  lineas.sort((p, q) => p.v - q.v);

  // Paredes que cruzan las vigas: donde caen, va un pilote. Entre medio, divisiones parejas.
  const cruces = subdivide(
    wallLines(contour, across, along)
      .map((w) => w.v)
      .sort((p, q) => p - q)
      .filter((v, i, all) => i === 0 || v - all[i - 1]! > 0.05),
    P.separacion,
  );

  const vigas: Viga[] = [],
    pilotes: Pilote[] = [];
  const point = (u: number, v: number): Point => (along === "x" ? { x: u, z: v } : { x: v, z: u });
  let previous = -Infinity;
  for (const v of subdivide(
    lineas.map((l) => l.v),
    P.separacion,
  )) {
    const linea = lineas.find((l) => Math.abs(l.v - v) < EPS),
      // Una línea pegada a la anterior solo existe bajo su propia pared.
      close = v - previous < P.minima && !!linea?.walls.length;
    if (!close) previous = v;
    for (const [s0, s1] of spansAt(contour, v, along, across)) {
      const parts: [number, number][] = close
        ? linea.walls.map(([w0, w1]): [number, number] => [Math.max(s0, w0), Math.min(s1, w1)])
        : [[s0, s1]];
      for (const [u0, u1] of parts) {
        if (u1 - u0 < 2 * P.retiro + 0.1) continue;
        const from = u0 + P.retiro,
          to = u1 - P.retiro,
          // Entre las puntas, los cruces que no quedan pegados a otro pilote.
          stops = [from];
        for (const c of cruces)
          if (c - stops[stops.length - 1]! > P.minima && to - c > P.minima) stops.push(c);
        if (to - from > 0.3) stops.push(to);
        const apoyos = subdivide(stops, P.separacion);
        vigas.push({
          a: point(from - P.vuelo, v),
          b: point(apoyos[apoyos.length - 1]! + P.vuelo, v),
          apoyos: apoyos.map((u) => u - from + P.vuelo),
        });
        for (const u of apoyos) {
          const p = point(u, v);
          pilotes.push({ ...p, azar: azarDe(p) });
        }
      }
    }
  }
  return { along, pilotes, vigas };
}

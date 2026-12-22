import * as THREE from "three";
import polygonClipping from "polygon-clipping";
import { distance, planeHeight, type Point } from "./geometry";
import { roofRidges, type GableWall, type RoofEdge, type RoofShape } from "./roofShape";

/**
 * Mallas del techo de chapa a partir de `roofShape`: chapa nervada, paredes bajo el techo, cenefa, cielorraso del alero y
 * zinguería (cumbrera y babetas). Las usan los dos sistemas constructivos. Las alturas se cuentan desde el borde superior de los
 * muros de la última planta y las UV van en metros.
 *
 * Toda pieza que rodea el techo se arma con ingletes: en cada esquina las dos piezas que se encuentran comparten los mismos
 * puntos, y la altura de cada punto sale siempre de `heightAt`. Por eso no quedan huecos ni solapes en ninguna planta.
 */

/** Chapa trapezoidal con su relieve: paso, alto, valle y cresta del nervio (m). Es el mismo perfil del techo del deck (`DECK_LOOK`). */
export const CHAPA = { paso: 0.1, alto: 0.03, valle: 0.03, cresta: 0.03 } as const;
/** Cuánto pasa la chapa de la cenefa en el alero: gotea afuera de la madera. */
export const GOTERON = 0.04;

export const ROOF_TRIM = {
  /** Alto de la cenefa, medido desde la chapa hacia abajo, y su espesor. */
  fascia: 0.18,
  fasciaThickness: 0.025,
  /** Cuánto asoma la cenefa por encima del valle de la chapa: donde la tapa la babeta y en el alero, donde pasa la chapa por encima. */
  fasciaLip: 0.008,
  fasciaLipAlero: -0.004,
  /** Ancho de cada ala de la cumbrera, en planta, y su altura sobre el valle de la chapa (pasa por encima de los nervios). */
  ridgeWing: 0.16,
  ridgeLift: CHAPA.alto + 0.008,
  /** Babeta de los bordes inclinados y altos: ala sobre la chapa, lo que baja sobre la cenefa y su altura sobre el valle. */
  flashingWing: 0.13,
  flashingDrop: 0.055,
  flashingLift: CHAPA.alto + 0.004,
  /** Separación entre la babeta y la cara de la cenefa. */
  flashingGap: 0.004,
} as const;

/** Lo que baja el faldón liso respecto de la chapa: si coincidieran, la chapa se haría sombra a sí misma. */
const FLAT_DROP = 0.002;

const CIERRE = 0.1;

/** El cielorraso del alero va 1 mm por encima del canto inferior de la cenefa, para que sus caras no coincidan. */
const SOFFIT_GAP = 0.001;

type V3 = [number, number, number];
/**
 * Altura de cada vértice sobre el valle de la chapa, normal del faldón sin nervios y, en los faldones, posición en el perfil (en
 * pasos). En los cierres de los nervios la normal va achicada (`CIERRE`): indica la pendiente, pero no son chapa vista.
 */
type OnSheet = { rise: V3; flat?: V3; phase?: V3 };

/** Acumula triángulos con normal y UV; cada uno se ordena para que mire hacia donde se pide. */
class Sink {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private flat: number[] = [];
  private phase: number[] = [];
  private rise: number[] = [];
  tri(
    a: V3,
    b: V3,
    c: V3,
    n: V3,
    ua: [number, number],
    ub: [number, number],
    uc: [number, number],
    sheet?: OnSheet,
  ) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as V3,
      e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as V3,
      facing =
        (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] +
        (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] +
        (e1[0] * e2[1] - e1[1] * e2[0]) * n[2];
    if (Math.abs(facing) < 1e-12) return;
    const corners = [
      [a, ua, 0],
      [b, ub, 1],
      [c, uc, 2],
    ] as const;
    for (const [v, t, i] of facing > 0
      ? corners
      : ([corners[0], corners[2], corners[1]] as const)) {
      this.pos.push(...v);
      this.nor.push(...n);
      this.uv.push(...t);
      this.flat.push(...(sheet?.flat ?? [0, 0, 0]));
      this.phase.push(sheet?.phase?.[i] ?? 0);
      this.rise.push(sheet?.rise[i] ?? 0);
    }
  }
  /** Cuadrilátero plano (o casi): la normal sale de sus vértices y se orienta hacia `facing`. */
  quad(
    p: [V3, V3, V3, V3],
    t: [[number, number], [number, number], [number, number], [number, number]],
    facing: V3,
    rise: [number, number, number, number] = [0, 0, 0, 0],
    flat: V3 = [0, 0, 0],
  ) {
    const d1 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]] as V3,
      d2 = [p[3][0] - p[1][0], p[3][1] - p[1][1], p[3][2] - p[1][2]] as V3;
    let n: V3 = [
      d1[1] * d2[2] - d1[2] * d2[1],
      d1[2] * d2[0] - d1[0] * d2[2],
      d1[0] * d2[1] - d1[1] * d2[0],
    ];
    const l = Math.hypot(...n);
    if (l < 1e-12) return;
    const s = n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] < 0 ? -1 / l : 1 / l;
    n = [n[0] * s, n[1] * s, n[2] * s];
    this.tri(p[0], p[1], p[2], n, t[0], t[1], t[2], { flat, rise: [rise[0], rise[1], rise[2]] });
    this.tri(p[0], p[2], p[3], n, t[0], t[2], t[3], { flat, rise: [rise[0], rise[2], rise[3]] });
  }
  /** Con `sheet`, agrega los atributos que usa `ribShading` para dibujar los nervios. */
  geometry(sheet = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    if (sheet) {
      g.setAttribute("normalLlana", new THREE.Float32BufferAttribute(this.flat, 3));
      g.setAttribute("fase", new THREE.Float32BufferAttribute(this.phase, 1));
      g.setAttribute("nervio", new THREE.Float32BufferAttribute(this.rise, 1));
    }
    return g;
  }
}

const at = (p: Point, y: number): V3 => [p.x, y, p.z];

/** Triángulos en planta de un polígono con huecos. */
function triangles(rings: Point[][]): [Point, Point, Point][] {
  const outer = rings[0];
  if (!outer || outer.length < 3) return [];
  const holes = rings.slice(1),
    flat = [...outer, ...holes.flat()];
  return THREE.ShapeUtils.triangulateShape(
    outer.map((p) => new THREE.Vector2(p.x, p.z)),
    holes.map((r) => r.map((p) => new THREE.Vector2(p.x, p.z))),
  ).map((t) => t.map((i) => flat[i]!) as [Point, Point, Point]);
}

/** Tramos rectos del perfil de la chapa entre dos posiciones a lo largo del alero: de `a` a `b`, con sus alturas. */
function profile(
  from: number,
  to: number,
  origin: number,
): { a: number; b: number; ha: number; hb: number }[] {
  const { paso, alto, valle, cresta } = CHAPA,
    flanco = (paso - valle - cresta) / 2,
    knots: [number, number][] = [
      [0, 0],
      [valle, 0],
      [valle + flanco, alto],
      [valle + flanco + cresta, alto],
      [paso, 0],
    ],
    out: { a: number; b: number; ha: number; hb: number }[] = [];
  for (let k = Math.floor((from - origin) / paso - 1e-9); origin + k * paso < to - 1e-9; k++)
    for (let i = 0; i + 1 < knots.length; i++) {
      const [s0, h0] = knots[i]!,
        [s1, h1] = knots[i + 1]!,
        p0 = origin + k * paso + s0,
        p1 = origin + k * paso + s1,
        a = Math.max(from, p0),
        b = Math.min(to, p1);
      if (b - a < 1e-7) continue;
      const h = (s: number) => h0 + ((h1 - h0) * (s - p0)) / (p1 - p0);
      out.push({ a, b, ha: h(a), hb: h(b) });
    }
  return out;
}

/** Parte de un polígono convexo entre dos posiciones a lo largo del alero. */
function slice(poly: Point[], s: (p: Point) => number, lo: number, hi: number): Point[] {
  let out = poly;
  for (const [limit, sign] of [
    [lo, 1],
    [hi, -1],
  ] as const) {
    const next: Point[] = [];
    out.forEach((p, i) => {
      const q = out[(i + 1) % out.length]!,
        dp = (s(p) - limit) * sign,
        dq = (s(q) - limit) * sign;
      if (dp >= -1e-10) next.push(p);
      if ((dp > 1e-10 && dq < -1e-10) || (dp < -1e-10 && dq > 1e-10)) {
        const k = dp / (dp - dq);
        next.push({ x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k });
      }
    });
    out = next;
    if (out.length < 3) return [];
  }
  return out;
}

const planeNormal = (p: { x: number; z: number }): V3 => {
  const l = Math.hypot(p.x, 1, p.z);
  return [-p.x / l, 1 / l, -p.z / l];
};

/**
 * Chapa trapezoidal con sus nervios, que corren a favor de la caída del agua. En el alero pasa unos centímetros de la cenefa y los
 * nervios van cerrados contra ella. Las UV van en metros: u a lo ancho de los nervios, v a favor de la caída.
 */
export function sheetGeometry(shape: RoofShape): THREE.BufferGeometry {
  const sink = new Sink(),
    alongZ = shape.direction === "x",
    s = (p: Point) => (alongZ ? p.z : p.x),
    t = (p: Point) => (alongZ ? p.x : p.z),
    origin = Math.min(...shape.outline.map(s)),
    stretch = Math.hypot(1, shape.slope),
    uvOf = (p: Point): [number, number] => [s(p), t(p) * stretch],
    phaseOf = (p: Point) => (s(p) - origin) / CHAPA.paso;
  for (const face of shape.faces) {
    const flat = planeNormal(face.plane);
    for (const tri of triangles(face.rings)) {
      const from = Math.min(...tri.map(s)),
        to = Math.max(...tri.map(s));
      for (const st of profile(from, to, origin)) {
        const poly = slice(tri, s, st.a, st.b),
          rib = (st.hb - st.ha) / (st.b - st.a),
          gx = face.plane.x + (alongZ ? 0 : rib),
          gz = face.plane.z + (alongZ ? rib : 0),
          n = planeNormal({ x: gx, z: gz }),
          rise = (p: Point) => st.ha + rib * (s(p) - st.a),
          up = (p: Point) => at(p, planeHeight(face.plane, p) + shape.lift + rise(p));
        for (let i = 1; i + 1 < poly.length; i++) {
          const [p0, p1, p2] = [poly[0]!, poly[i]!, poly[i + 1]!];
          sink.tri(up(p0), up(p1), up(p2), n, uvOf(p0), uvOf(p1), uvOf(p2), {
            flat,
            phase: [phaseOf(p0), phaseOf(p1), phaseOf(p2)],
            rise: [rise(p0), rise(p1), rise(p2)],
          });
        }
      }
    }
  }
  for (const e of shape.edges) {
    const len = distance(e.a, e.b);
    // Solo los bordes nivelados que corren a lo largo del alero muestran el perfil de la chapa.
    if (e.kind === "faldon" || Math.abs(Math.abs(s(e.b) - s(e.a)) - len) > 1e-6) continue;
    const [lo, hi] = [Math.min(s(e.a), s(e.b)), Math.max(s(e.a), s(e.b))],
      edge = (v: number): Point => (alongZ ? { x: e.a.x, z: v } : { x: v, z: e.a.z }),
      down = e.kind === "alero" ? shape.slope * GOTERON : 0,
      flat = planeNormal({ x: -e.out.x * shape.slope, z: -e.out.z * shape.slope });
    for (const st of profile(lo, hi, origin)) {
      const [p, q] = [edge(st.a), edge(st.b)];
      // Cierre del nervio contra la cenefa.
      if (st.ha + st.hb > 1e-6)
        sink.quad(
          [at(p, e.ha), at(q, e.ha), at(q, e.ha + st.hb), at(p, e.ha + st.ha)],
          [
            [st.a, 0],
            [st.b, 0],
            [st.b, st.hb],
            [st.a, st.ha],
          ],
          [e.out.x, 0, e.out.z],
          [0, 0, st.hb, st.ha],
          [flat[0] * CIERRE, flat[1] * CIERRE, flat[2] * CIERRE],
        );
      if (e.kind !== "alero") continue;
      const p2 = { x: p.x + e.out.x * GOTERON, z: p.z + e.out.z * GOTERON },
        q2 = { x: q.x + e.out.x * GOTERON, z: q.z + e.out.z * GOTERON };
      const rib = (st.hb - st.ha) / (st.b - st.a),
        n = planeNormal({
          x: -e.out.x * shape.slope + (alongZ ? 0 : rib),
          z: -e.out.z * shape.slope + (alongZ ? rib : 0),
        }),
        [c0, c1, c2, c3] = [
          at(p, e.ha + st.ha),
          at(q, e.ha + st.hb),
          at(q2, e.ha + st.hb - down),
          at(p2, e.ha + st.ha - down),
        ],
        [f0, f1] = [phaseOf(p), phaseOf(q)];
      sink.tri(c0, c1, c2, n, uvOf(p), uvOf(q), uvOf(q2), {
        flat,
        phase: [f0, f1, f1],
        rise: [st.ha, st.hb, st.hb],
      });
      sink.tri(c0, c2, c3, n, uvOf(p), uvOf(q2), uvOf(p2), {
        flat,
        phase: [f0, f1, f0],
        rise: [st.ha, st.hb, st.ha],
      });
    }
  }
  return sink.geometry(true);
}

/** Los mismos faldones sin nervios, apenas por debajo de la chapa: con ellos se calculan las sombras (ver `RoofSheet`). */
export function flatSheetGeometry(shape: RoofShape): THREE.BufferGeometry {
  const sink = new Sink();
  for (const face of shape.faces) {
    const n = planeNormal(face.plane),
      up = (p: Point) => at(p, planeHeight(face.plane, p) + shape.lift - FLAT_DROP);
    for (const [a, b, c] of triangles(face.rings))
      sink.tri(up(a), up(b), up(c), n, [a.x, a.z], [b.x, b.z], [c.x, c.z]);
  }
  return sink.geometry();
}

/** El frontón arranca un poco por debajo del borde superior del muro para que no quede ninguna rendija entre los dos. */
export const GABLE_OVERLAP = 0.004;

/**
 * Paredes bajo el techo, con las mismas UV que el muro de abajo (a lo largo, desde el centro del lado; en altura, desde el piso de
 * esa planta): la textura sigue sin corte y no se nota dónde termina el muro.
 */
export function gableGeometry(
  walls: GableWall[],
  contour: Point[],
  wallHeight: number,
): THREE.BufferGeometry {
  const pos: number[] = [],
    uv: number[] = [],
    base = -GABLE_OVERLAP;
  for (const g of walls) {
    const w0 = contour[g.side]!,
      w1 = contour[(g.side + 1) % contour.length]!,
      len = distance(w0, w1) || 1,
      dx = (w1.x - w0.x) / len,
      dz = (w1.z - w0.z) / len,
      u = (p: Point) => (p.x - (w0.x + w1.x) / 2) * dx + (p.z - (w0.z + w1.z) / 2) * dz,
      // Orden de los vértices: la normal del triángulo mira hacia afuera de la casa.
      flip = -(g.b.z - g.a.z) * g.out.x + (g.b.x - g.a.x) * g.out.z < 0,
      [p0, p1, h0, h1] = flip ? [g.b, g.a, g.hb, g.ha] : [g.a, g.b, g.ha, g.hb];
    pos.push(
      p0.x,
      base,
      p0.z,
      p1.x,
      base,
      p1.z,
      p1.x,
      h1,
      p1.z,
      p0.x,
      base,
      p0.z,
      p1.x,
      h1,
      p1.z,
      p0.x,
      h0,
      p0.z,
    );
    uv.push(
      u(p0),
      wallHeight + base,
      u(p1),
      wallHeight + base,
      u(p1),
      wallHeight + h1,
      u(p0),
      wallHeight + base,
      u(p1),
      wallHeight + h1,
      u(p0),
      wallHeight + h0,
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Corre hacia adentro los dos lados que se encuentran en el vértice `i` del borde (cada uno lo suyo) y devuelve dónde se cruzan. */
function corner(shape: RoofShape, i: number, before: number, after: number): Point {
  const ring = shape.outline,
    n = ring.length,
    p = ring[i % n]!,
    prev = ring[(i + n - 1) % n]!,
    next = ring[(i + 1) % n]!,
    outOf = (a: Point, b: Point) =>
      shape.edges.find((e) => e.side === ring.indexOf(a) && distance(a, b) > 0)?.out ?? {
        x: 0,
        z: 0,
      },
    o1 = outOf(prev, p),
    o2 = outOf(p, next),
    a1 = { x: p.x - o1.x * before, z: p.z - o1.z * before },
    a2 = { x: p.x - o2.x * after, z: p.z - o2.z * after },
    d1 = { x: p.x - prev.x, z: p.z - prev.z },
    d2 = { x: next.x - p.x, z: next.z - p.z },
    den = d1.x * d2.z - d1.z * d2.x;
  if (Math.abs(den) < 1e-9) return a2;
  const k = ((a2.x - a1.x) * d2.z - (a2.z - a1.z) * d2.x) / den;
  return { x: a1.x + d1.x * k, z: a1.z + d1.z * k };
}

const startsSide = (shape: RoofShape, e: RoofEdge) => distance(e.a, shape.outline[e.side]!) < 1e-6;
const endsSide = (shape: RoofShape, e: RoofEdge) =>
  distance(e.b, shape.outline[(e.side + 1) % shape.outline.length]!) < 1e-6;
/** Las dos puntas del tramo `e`, corridas `inset` hacia adentro; en las esquinas, a inglete con el lado vecino (corrido `neighbor`). */
function insetEdge(
  shape: RoofShape,
  e: RoofEdge,
  inset: number,
  neighbor: (side: number) => number = () => inset,
): [Point, Point] {
  const n = shape.outline.length,
    straight = (p: Point) => ({ x: p.x - e.out.x * inset, z: p.z - e.out.z * inset });
  return [
    startsSide(shape, e)
      ? corner(shape, e.side, neighbor((e.side + n - 1) % n), inset)
      : straight(e.a),
    endsSide(shape, e)
      ? corner(shape, e.side + 1, inset, neighbor((e.side + 1) % n))
      : straight(e.b),
  ];
}

/**
 * Cenefa: la tabla que cierra todo el borde del techo, con ingletes en las esquinas y en los quiebres. Si es de chapa, el cielorraso
 * le cubre el canto de abajo (`underside: false`): oscuro y más fino que un píxel, de lejos se veía como una línea de puntos.
 */
export function fasciaGeometry(shape: RoofShape, underside = true): THREE.BufferGeometry {
  const T = ROOF_TRIM,
    sink = new Sink(),
    lip = (e: RoofEdge) => (e.kind === "alero" ? T.fasciaLipAlero : T.fasciaLip);
  for (const e of shape.edges) {
    const [ia, ib] = insetEdge(shape, e, T.fasciaThickness),
      up = (p: Point, rise: number) => at(p, shape.heightAt(p) + rise),
      bottom = T.fasciaLip - T.fascia,
      len = Math.hypot(distance(e.a, e.b), e.hb - e.ha),
      uv = (
        w0: number,
        w1: number,
      ): [[number, number], [number, number], [number, number], [number, number]] => [
        [0, w0],
        [len, w0],
        [len, w1],
        [0, w1],
      ],
      // Las caras se cortan a la altura de la cenefa del alero: en la esquina, los bordes de una y otra coinciden.
      levels = [...new Set([bottom, T.fasciaLipAlero, lip(e)])];
    // Canto inferior, canto superior y, por tiras, las caras de afuera y de adentro.
    if (underside)
      sink.quad(
        [up(e.a, bottom), up(e.b, bottom), up(ib, bottom), up(ia, bottom)],
        uv(0, T.fasciaThickness),
        [0, -1, 0],
      );
    sink.quad(
      [up(e.a, lip(e)), up(e.b, lip(e)), up(ib, lip(e)), up(ia, lip(e))],
      uv(0, T.fasciaThickness),
      [0, 1, 0],
    );
    levels.slice(1).forEach((y1, i) => {
      const y0 = levels[i]!,
        // sin canto de abajo, la cara de adentro no asoma por debajo del cielorraso
        in0 = underside ? y0 : Math.max(y0, bottom + 2 * SOFFIT_GAP);
      sink.quad(
        [up(e.a, y0), up(e.b, y0), up(e.b, y1), up(e.a, y1)],
        uv(y0 - bottom, y1 - bottom),
        [e.out.x, 0, e.out.z],
      );
      sink.quad([up(ia, in0), up(ib, in0), up(ib, y1), up(ia, y1)], uv(in0 - bottom, y1 - bottom), [
        -e.out.x,
        0,
        -e.out.z,
      ]);
    });
  }
  // Donde se encuentra con la de un alero, que es apenas más baja, se cierra el escalón de la punta.
  for (const e of shape.edges) {
    const [ia, ib] = insetEdge(shape, e, T.fasciaThickness),
      len = distance(e.a, e.b) || 1,
      along = { x: (e.b.x - e.a.x) / len, z: (e.b.z - e.a.z) / len };
    for (const [p, inner, next, dir] of [
      [e.a, ia, shape.edges.find((o) => distance(o.b, e.a) < 1e-6), -1],
      [e.b, ib, shape.edges.find((o) => distance(o.a, e.b) < 1e-6), 1],
    ] as const) {
      if (!next || lip(next) >= lip(e)) continue;
      const y = shape.heightAt(p),
        step = lip(e) - lip(next),
        w = T.fasciaThickness,
        yi = shape.heightAt(inner);
      sink.quad(
        [
          at(p, y + lip(next)),
          at(inner, yi + lip(next)),
          at(inner, yi + lip(e)),
          at(p, y + lip(e)),
        ],
        [
          [0, 0],
          [w, 0],
          [w, step],
          [0, step],
        ],
        [along.x * dir, 0, along.z * dir],
      );
    }
  }
  return sink.geometry();
}

type Ring = [number, number][];
/** polygon-clipping a veces falla con vértices casi coincidentes: se reintenta redondeando y, si no, ese tramo queda sin cielorraso. */
function safeDifference(subject: Ring[], clip: Ring[]) {
  for (const grid of [0, 1e-7, 1e-5]) {
    const snap = (r: Ring): Ring =>
      grid ? r.map(([x, z]) => [Math.round(x / grid) * grid, Math.round(z / grid) * grid]) : r;
    try {
      return polygonClipping.difference(subject.map(snap), clip.map(snap));
    } catch {
      // sigue con una grilla más gruesa
    }
  }
  return [];
}

/** Cielorraso del alero: la parte de cada faldón que queda afuera de los muros (`wallFace`), paralela a la chapa, contra la cenefa. */
export function soffitGeometry(shape: RoofShape, wallFace: Point[]): THREE.BufferGeometry {
  const depth = ROOF_TRIM.fascia - ROOF_TRIM.fasciaLip - SOFFIT_GAP,
    wall: Ring[] = [wallFace.map((p) => [p.x, p.z])],
    alongZ = shape.direction === "x",
    sink = new Sink();
  for (const face of shape.faces) {
    const ring = face.rings[0];
    if (!ring) continue;
    const l = Math.hypot(face.plane.x, 1, face.plane.z),
      n: V3 = [face.plane.x / l, -1 / l, face.plane.z / l],
      y = (p: Point) => at(p, planeHeight(face.plane, p) + shape.lift - depth),
      uv = (p: Point): [number, number] => (alongZ ? [p.z, p.x] : [p.x, p.z]);
    for (const poly of safeDifference([ring.map((p) => [p.x, p.z] as [number, number])], wall)) {
      const rings = poly.map((r) => r.slice(0, -1).map(([x, z]) => ({ x, z })));
      for (const [a, b, c] of triangles(rings)) sink.tri(y(a), y(b), y(c), n, uv(a), uv(b), uv(c));
    }
  }
  return sink.geometry();
}

/** Cumbrera: un ala a cada lado de la arista alta, por encima de los nervios y con el borde doblado hacia la chapa. */
export function ridgeGeometry(shape: RoofShape): THREE.BufferGeometry {
  const T = ROOF_TRIM,
    sink = new Sink(),
    fold = T.ridgeLift - 0.006;
  for (const r of roofRidges(shape)) {
    const w = T.ridgeWing,
      a2 = { x: r.a.x + r.inward.x * w, z: r.a.z + r.inward.z * w },
      b2 = { x: r.b.x + r.inward.x * w, z: r.b.z + r.inward.z * w },
      len = distance(r.a, r.b),
      y = (p: Point, down = 0) => at(p, shape.heightAt(p) + T.ridgeLift - down);
    sink.quad(
      [y(r.a), y(r.b), y(b2), y(a2)],
      [
        [0, 0],
        [len, 0],
        [len, w],
        [0, w],
      ],
      [0, 1, 0],
    );
    sink.quad(
      [y(a2), y(b2), y(b2, fold), y(a2, fold)],
      [
        [0, w],
        [len, w],
        [len, w + fold],
        [0, w + fold],
      ],
      [r.inward.x, 0, r.inward.z],
    );
  }
  return sink.geometry();
}

/**
 * Babeta de los bordes inclinados y altos: tapa el canto de la chapa, baja sobre la cenefa y termina doblada contra el valle. En
 * las esquinas con otro borde con babeta va a inglete; contra un alero sigue hasta el borde de la chapa y queda cerrada.
 */
export function flashingGeometry(shape: RoofShape): THREE.BufferGeometry {
  const T = ROOF_TRIM,
    sink = new Sink(),
    n = shape.outline.length,
    first = (side: number) => shape.edges.find((e) => e.side === side),
    last = (side: number) => shape.edges.filter((e) => e.side === side).at(-1),
    gap = -T.flashingGap,
    wing = T.flashingWing;
  for (const e of shape.edges) {
    if (e.kind === "alero") continue;
    // El vecino de cada punta: si es un alero, la babeta sigue con la chapa hasta el goterón.
    const isEave = (side: number) =>
        (side === (e.side + n - 1) % n ? last(side) : first(side))?.kind === "alero",
      [oa, ob] = insetEdge(shape, e, gap, (side) => (isEave(side) ? -GOTERON : gap)),
      [ia, ib] = insetEdge(shape, e, wing, (side) => (isEave(side) ? -GOTERON : wing)),
      y = (p: Point, k: number) => at(p, shape.heightAt(p) + k),
      len = distance(oa, ob),
      top = T.flashingLift,
      uv = (
        w: number,
      ): [[number, number], [number, number], [number, number], [number, number]] => [
        [0, 0],
        [len, 0],
        [len, w],
        [0, w],
      ];
    sink.quad(
      [y(oa, -T.flashingDrop), y(ob, -T.flashingDrop), y(ob, top), y(oa, top)],
      uv(T.flashingDrop + top),
      [e.out.x, 0, e.out.z],
    );
    sink.quad([y(oa, top), y(ob, top), y(ib, top), y(ia, top)], uv(wing), [0, 1, 0]);
    sink.quad([y(ia, top), y(ib, top), y(ib, 0.004), y(ia, 0.004)], uv(top), [
      -e.out.x,
      0,
      -e.out.z,
    ]);
    // Punta cerrada donde termina sobre un alero.
    const cap = (o: Point, i: Point, away: Point) =>
      sink.quad(
        [y(o, -T.flashingDrop), y(i, -0.002), y(i, top), y(o, top)],
        [
          [0, 0],
          [wing, 0],
          [wing, top],
          [0, top],
        ],
        [o.x - away.x, 0, o.z - away.z],
      );
    if (startsSide(shape, e) && isEave((e.side + n - 1) % n)) cap(oa, ia, ob);
    if (endsSide(shape, e) && isEave((e.side + 1) % n)) cap(ob, ib, oa);
  }
  return sink.geometry();
}

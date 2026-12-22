import {
  bounds,
  distance,
  isOrthogonal,
  offsetContour,
  planeHeight,
  roofFaces,
  roofTents,
  signedArea,
  type Point,
  type RoofFace,
  type RoofPlane,
} from "./geometry";

/**
 * Forma del techo de chapa, calculada una sola vez a partir de la planta y las opciones, para los dos sistemas constructivos.
 * De acá salen los faldones, el muro que sube bajo el techo, la cenefa, el cielorraso del alero, la cumbrera, las canaletas y el
 * alto de los esquineros: todas las piezas le preguntan la altura a la misma función (`heightAt`), así ninguna queda corta,
 * suelta ni pasada al cambiar la planta, la pendiente, el alero o la dirección de la caída.
 *
 * Son funciones puras, en planta (x, z) y con las alturas medidas desde el borde superior de los muros de la última planta.
 */
export type RoofSpec = {
  contour: Point[];
  roofType: "una" | "dos" | "plano";
  /** Pendiente en grados; el techo «plano» de chapa lleva la mínima (`PLANO_PITCH`). */
  roofPitch: number;
  roofDirection: "x" | "z";
  /** Alero (m) desde el eje del muro. */
  reach: number;
  /** Espesor del muro exterior (m). */
  thickness: number;
};

/** Pendiente mínima (grados) del techo «plano» de chapa. */
export const PLANO_PITCH = 3;
/** Holgura entre la chapa y el borde superior del muro: la chapa apoya siempre por encima, nunca a ras (evita el borde blanco que asomaba). */
export const ROOF_SEAT = 0.004;
/** Lo mínimo que el borde del techo pasa de la cara exterior del muro: con menos, la cenefa no cubre el muro ni sus esquineros. */
export const MIN_EAVE = 0.055;

/** Cuánto se sube el techo: lo justo para que, sobre la cara exterior del muro, la chapa quede por encima de su borde superior. */
export function roofLift(slope: number, wallThickness: number): number {
  return (slope * wallThickness) / 2 + ROOF_SEAT;
}

/** Tramo recto del borde del techo, sobre un solo faldón. */
export type RoofEdge = {
  /** Lado de la planta al que pertenece (de `contour[side]` a `contour[side + 1]`). */
  side: number;
  a: Point;
  b: Point;
  ha: number;
  hb: number;
  /** Hacia afuera de la casa, en planta. */
  out: Point;
  /** `alero`: borde bajo, donde cae el agua; `alto`: borde alto y nivelado; `faldon`: borde inclinado, sobre un frontón. */
  kind: "alero" | "alto" | "faldon";
};

/** Pared que continúa desde el borde superior del muro hasta el techo, sobre la cara exterior. */
export type GableWall = { side: number; a: Point; b: Point; ha: number; hb: number; out: Point };

export type RoofShape = {
  slope: number;
  lift: number;
  direction: "x" | "z";
  /** Borde del techo en planta: un vértice por cada vértice del contorno. */
  outline: Point[];
  /** Faldones hasta el borde del techo (cada uno, un polígono con su plano). */
  faces: RoofFace[];
  /** Cara de abajo de la chapa en cualquier punto de la planta o del alero. */
  heightAt: (p: Point) => number;
  edges: RoofEdge[];
};

const clean = (ts: number[], len: number) => {
  const out: number[] = [];
  for (const t of [0, ...ts, len].sort((a, b) => a - b))
    if (!out.length || t - out[out.length - 1]! > 1e-4) out.push(t);
  // El último es siempre el final exacto del lado.
  if (len - out[out.length - 1]! < 1e-4) out[out.length - 1] = len;
  return out;
};

/** Hacia afuera de la planta, para el lado de `a` a `b`. */
export function outwardOf(a: Point, b: Point, sign: number): Point {
  const len = distance(a, b) || 1;
  return { x: (sign * (b.z - a.z)) / len, z: (-sign * (b.x - a.x)) / len };
}

/**
 * Parte el lado `a`–`b` donde el techo cambia de pendiente (cumbreras y limahoyas): entre un corte y el siguiente la altura es
 * una recta. Los cortes salen de los vértices de los faldones, así coinciden exactamente con ellos.
 */
function stretches(
  a: Point,
  b: Point,
  faces: RoofFace[],
  height: (p: Point) => number,
  shift: Point,
): [Point, Point][] {
  const len = distance(a, b);
  if (len < 1e-6) return [];
  const dx = (b.x - a.x) / len,
    dz = (b.z - a.z) / len,
    at = (t: number): Point => ({ x: a.x + dx * t, z: a.z + dz * t }),
    cuts: number[] = [];
  for (const f of faces)
    for (const ring of f.rings)
      for (const p of ring) {
        const x = p.x + shift.x - a.x,
          z = p.z + shift.z - a.z,
          t = x * dx + z * dz;
        if (Math.abs(x * dz - z * dx) < 1e-5 && t > 1e-4 && t < len - 1e-4) cuts.push(t);
      }
  let ts = clean(cuts, len);
  // Los faldones vienen partidos en celdas: solo interesan los cortes donde la altura de verdad cambia de pendiente.
  for (let i = 1; i + 1 < ts.length;) {
    const [t0, t1, t2] = [ts[i - 1]!, ts[i]!, ts[i + 1]!],
      h0 = height(at(t0)),
      line = h0 + ((height(at(t2)) - h0) * (t1 - t0)) / (t2 - t0);
    if (Math.abs(height(at(t1)) - line) < 1e-6) ts = [...ts.slice(0, i), ...ts.slice(i + 1)];
    else i++;
  }
  return ts
    .slice(0, -1)
    .map((t, i) => [i === 0 ? a : at(t), i + 2 === ts.length ? b : at(ts[i + 1]!)]);
}

export function roofShape(s: RoofSpec): RoofShape {
  const b = bounds(s.contour),
    slope = Math.tan(
      ((s.roofType === "plano" ? PLANO_PITCH : Math.max(0, s.roofPitch)) * Math.PI) / 180,
    ),
    lift = roofLift(slope, s.thickness),
    reach = Math.max(s.reach, s.thickness / 2 + MIN_EAVE),
    outline = offsetContour(s.contour, reach),
    dos = s.roofType === "dos" && isOrthogonal(s.contour),
    plane: RoofPlane =
      s.roofDirection === "x"
        ? { x: slope, z: 0, c: -b.minX * slope }
        : { x: 0, z: slope, c: -b.minZ * slope },
    tents = dos ? roofTents(s.contour, s.roofDirection, slope) : null,
    faces: RoofFace[] = dos
      ? roofFaces(s.contour, s.roofDirection, slope, reach)
      : [{ rings: [outline], plane }],
    heightAt = (p: Point) =>
      lift +
      (tents
        ? Math.max(...tents.map(([u, v]) => Math.min(planeHeight(u, p), planeHeight(v, p))))
        : planeHeight(plane, p));
  const sign = signedArea(outline) > 0 ? 1 : -1,
    edges: RoofEdge[] = outline.flatMap((a, side) => {
      const c = outline[(side + 1) % outline.length]!,
        out = outwardOf(a, c, sign);
      return stretches(a, c, faces, heightAt, { x: 0, z: 0 }).map(([p, q]): RoofEdge => {
        const ha = heightAt(p),
          hb = heightAt(q),
          mid = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 },
          inner = heightAt({ x: mid.x - out.x * 0.02, z: mid.z - out.z * 0.02 }),
          kind =
            Math.abs(ha - hb) / Math.max(1e-6, distance(p, q)) > 1e-4
              ? "faldon"
              : inner > (ha + hb) / 2
                ? "alero"
                : "alto";
        return { side, a: p, b: q, ha, hb, out, kind };
      });
    });
  return { slope, lift, direction: s.roofDirection, outline, faces, heightAt, edges };
}

/**
 * Paredes bajo el techo (frontones y muros altos), a ras de la cara EXTERIOR del muro: en cada lado de la planta, los tramos
 * donde el techo queda por encima del borde superior del muro. Cubren el lado entero, de esquina a esquina.
 */
export function gableWalls(shape: RoofShape, contour: Point[], thickness: number): GableWall[] {
  const half = thickness / 2,
    outer = offsetContour(contour, half),
    sign = signedArea(contour) > 0 ? 1 : -1,
    top = (p: Point) => Math.max(0, shape.heightAt(p) - ROOF_SEAT),
    out: GableWall[] = [];
  outer.forEach((a, side) => {
    const c = outer[(side + 1) % outer.length]!,
      dir = outwardOf(a, c, sign);
    for (const [p, q] of stretches(a, c, crossings(shape, a, c), top, { x: 0, z: 0 })) {
      const ha = top(p),
        hb = top(q);
      if (ha + hb > 1e-6) out.push({ side, a: p, b: q, ha, hb, out: dir });
    }
  });
  return out;
}

/** Puntos donde las divisiones entre faldones (y la línea donde el techo cruza el borde del muro) cortan la recta `a`–`b`. */
function crossings(shape: RoofShape, a: Point, b: Point): RoofFace[] {
  const pts: Point[] = [],
    len = distance(a, b) || 1,
    dx = (b.x - a.x) / len,
    dz = (b.z - a.z) / len,
    side = (p: Point) => (p.x - a.x) * dz - (p.z - a.z) * dx;
  for (const f of shape.faces)
    for (const ring of f.rings)
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length]!,
          sp = side(p),
          sq = side(q);
        if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) {
          const k = sp / (sp - sq);
          pts.push({ x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k });
        }
      });
  // Dónde la altura pasa por el borde del muro: ahí la pared empieza a subir.
  const ts = clean(
    pts.map((p) => (p.x - a.x) * dx + (p.z - a.z) * dz).filter((t) => t > 0 && t < len),
    len,
  );
  for (let i = 0; i + 1 < ts.length; i++) {
    const at = (t: number) => ({ x: a.x + dx * t, z: a.z + dz * t }),
      h0 = shape.heightAt(at(ts[i]!)) - ROOF_SEAT,
      h1 = shape.heightAt(at(ts[i + 1]!)) - ROOF_SEAT;
    if ((h0 > 1e-6 && h1 < -1e-6) || (h0 < -1e-6 && h1 > 1e-6))
      pts.push(at(ts[i]! + ((ts[i + 1]! - ts[i]!) * h0) / (h0 - h1)));
  }
  return [{ rings: [pts], plane: { x: 0, z: 0, c: 0 } }];
}

/** Aristas altas entre dos faldones (cumbreras), sin las limahoyas. */
export type Ridge = {
  a: Point;
  b: Point;
  ha: number;
  hb: number;
  /** Hacia adentro del faldón de este lado. */ inward: Point;
};
export function roofRidges(shape: RoofShape): Ridge[] {
  const out: Ridge[] = [];
  for (const face of shape.faces) {
    const ring = face.rings[0];
    if (!ring) continue;
    const ccw = signedArea(ring) > 0;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length]!,
        len = distance(a, b);
      if (len < 1e-6) return;
      const dx = (b.x - a.x) / len,
        dz = (b.z - a.z) / len,
        inward = ccw ? { x: -dz, z: dx } : { x: dz, z: -dx },
        m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 },
        h = (k: number) => shape.heightAt({ x: m.x + inward.x * k, z: m.z + inward.z * k });
      // En el borde del techo del otro lado ya no hay chapa: eso lo resuelve la cenefa, no la cumbrera.
      const onEdge = shape.edges.some((e) => {
        const el = distance(e.a, e.b) || 1,
          ex = (e.b.x - e.a.x) / el,
          ez = (e.b.z - e.a.z) / el,
          t = (m.x - e.a.x) * ex + (m.z - e.a.z) * ez;
        return (
          Math.abs((m.x - e.a.x) * ez - (m.z - e.a.z) * ex) < 1e-5 && t > -1e-5 && t < el + 1e-5
        );
      });
      if (!onEdge && h(0.05) < h(0) - 1e-7 && h(-0.05) < h(0) - 1e-7)
        out.push({ a, b, ha: shape.heightAt(a), hb: shape.heightAt(b), inward });
    });
  }
  return out;
}

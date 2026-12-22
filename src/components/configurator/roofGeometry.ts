import * as THREE from "three";
import polygonClipping from "polygon-clipping";
import {
  bounds,
  distance,
  inside,
  isOrthogonal,
  offsetContour,
  planeHeight,
  project,
  roofFaces,
  signedArea,
  type Point,
  type RoofFace,
} from "@/config/geometry";
import { exteriorThickness } from "@/config/systems";
import { TOP_WALL_HEIGHT, type HouseConfig } from "@/store/useConfigurator";

/**
 * Techo de las casas livianas (woodframe), separado del componente para poder probarlo: los faldones de chapa y los frontones
 * (el muro que sigue hasta el techo). Las coordenadas son las de la casa; el techo se apoya en `TOP_WALL_HEIGHT` sobre el piso de
 * la última planta, así que las alturas empiezan en 0 sobre el borde superior del muro.
 */

/** Holgura entre la chapa y el borde superior del muro: la chapa apoya siempre por encima, nunca a ras (evita el borde blanco que asomaba). */
export const ROOF_SEAT = 0.004;
/** El fronton arranca un poco por debajo del borde superior del muro para que no quede ninguna rendija entre los dos. */
export const GABLE_OVERLAP = 0.004;

/** Cuánto se sube el techo: lo justo para que, sobre la cara exterior del muro, la chapa quede por encima de su borde superior. */
export function roofLift(slope: number, wallThickness: number): number {
  return (slope * wallThickness) / 2 + ROOF_SEAT;
}

type Tri = [THREE.Vector3, THREE.Vector3, THREE.Vector3];

export function buildRoofGeometry(c: Pick<HouseConfig, "contour" | "roofType" | "roofPitch" | "roofDirection" | "overhang" | "finish">) {
  const b = bounds(c.contour),
    slope = Math.tan(((c.roofType === "plano" ? 3 : c.roofPitch) * Math.PI) / 180),
    thickness = exteriorThickness(c.finish),
    half = thickness / 2,
    lift = roofLift(slope, thickness),
    orthogonalGable = c.roofType === "dos" && isOrthogonal(c.contour);

  const faces: RoofFace[] = orthogonalGable
    ? roofFaces(c.contour, c.roofDirection, slope)
    : [{ rings: [c.contour], plane: c.roofDirection === "x" ? { x: slope, z: 0, c: -b.minX * slope } : { x: 0, z: slope, c: -b.minZ * slope } }];
  const roof: RoofFace[] = orthogonalGable
    ? roofFaces(c.contour, c.roofDirection, slope, c.overhang)
    : [{ ...faces[0]!, rings: [offsetContour(c.contour, c.overhang)] }];

  // Faldones. Cada triángulo se ordena para que mire hacia arriba: así la cara "delantera" es la de arriba (la que se ve) en
  // todos los pasos de dibujo, incluida la oclusión ambiental, que solo dibuja caras delanteras.
  const pts: number[] = [],
    uv: number[] = [];
  for (const face of roof) {
    const outer = face.rings[0];
    if (!outer) continue;
    const holes = face.rings.slice(1),
      flat = [...outer, ...holes.flat()],
      indices = THREE.ShapeUtils.triangulateShape(
        outer.map((p) => new THREE.Vector2(p.x, p.z)),
        holes.map((r) => r.map((p) => new THREE.Vector2(p.x, p.z))),
      );
    for (const triangle of indices) {
      const corners = triangle.map((i) => flat[i]);
      if (corners.some((p) => !p)) continue;
      const v = (corners as Point[]).map((p) => new THREE.Vector3(p.x, planeHeight(face.plane, p) + lift, p.z)) as Tri;
      const up = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
      if (up.y < 0) v.reverse();
      for (const q of v) {
        pts.push(q.x, q.y, q.z);
        if (c.roofDirection === "x") uv.push(q.z, q.x);
        else uv.push(q.x, q.z);
      }
    }
  }

  // Frontones: el muro sigue hasta el techo, a ras de la cara EXTERIOR del muro (no del eje) y con el mismo revestimiento, para
  // que no se note un escalón ni un tramo más angosto entre el muro de la casa y el muro que sube bajo el techo.
  const n = c.contour.length,
    sign = signedArea(c.contour) > 0 ? 1 : -1,
    outerCorners = offsetContour(c.contour, half),
    gables: number[] = [],
    gableUv: number[] = [],
    T = TOP_WALL_HEIGHT;
  for (const face of faces) {
    // Solo sobre el borde de la planta, nunca sobre cumbreras ni limahoyas. Un borde del faldón puede cubrir solo una parte del
    // lado de la planta (por ejemplo en una L: el faldón sigue hacia adentro de la casa), así que se toma el tramo que coincide.
    for (const ring of face.rings)
      ring.forEach((a0, i) => {
        const b0 = ring[(i + 1) % ring.length];
        if (!b0) return;
        for (let k = 0; k < n; k++) {
          const w0 = c.contour[k],
            w1 = c.contour[(k + 1) % n];
          if (!w0 || !w1) continue;
          const len = distance(w0, w1);
          if (len < 1e-9) continue;
          const dx = (w1.x - w0.x) / len,
            dz = (w1.z - w0.z) / len,
            off = (p: Point) => Math.abs((p.x - w0.x) * dz - (p.z - w0.z) * dx),
            along = (p: Point) => (p.x - w0.x) * dx + (p.z - w0.z) * dz;
          if (off(a0) > 1e-6 || off(b0) > 1e-6) continue;
          const ta = along(a0),
            tb = along(b0),
            lo = Math.max(Math.min(ta, tb), 0),
            hi = Math.min(Math.max(ta, tb), len);
          if (hi - lo < 1e-6) continue;
          // Hacia afuera del muro (a la cara exterior): en las esquinas, la esquina exterior de la planta; en el resto, un corrimiento perpendicular.
          const nx = sign * dz,
            nz = -sign * dx,
            at = (t: number): Point => {
              if (t <= 1e-6) return outerCorners[k] ?? w0;
              if (t >= len - 1e-6) return outerCorners[(k + 1) % n] ?? w1;
              return { x: w0.x + dx * t + nx * half, z: w0.z + dz * t + nz * half };
            },
            a = at(lo),
            e = at(hi),
            top = (p: Point) => Math.max(0, planeHeight(face.plane, p) + slope * half),
            ha = top(a),
            hb = top(e);
          if (ha + hb < 1e-7) continue;
          const base = -GABLE_OVERLAP,
            // Orden de los vértices: la normal del triángulo mira hacia afuera de la casa.
            tri = new THREE.Vector3(e.x - a.x, 0, e.z - a.z).cross(new THREE.Vector3(0, 1, 0)),
            flip = tri.x * nx + tri.z * nz < 0,
            P = flip ? [e, a] : [a, e],
            H = flip ? [hb, ha] : [ha, hb],
            u = (p: Point) => ((p.x - (w0.x + w1.x) / 2) * dx + (p.z - (w0.z + w1.z) / 2) * dz);
          const [p0, p1] = P as [Point, Point],
            [h0, h1] = H as [number, number];
          gables.push(p0.x, base, p0.z, p1.x, base, p1.z, p1.x, h1, p1.z, p0.x, base, p0.z, p1.x, h1, p1.z, p0.x, h0, p0.z);
          // UV como las del muro de abajo (a lo largo del muro desde su centro; la altura sigue contando desde el piso de esa planta).
          gableUv.push(u(p0), T + base, u(p1), T + base, u(p1), T + h1, u(p0), T + base, u(p1), T + h1, u(p0), T + h0);
        }
      });
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const ends = new THREE.BufferGeometry();
  ends.setAttribute("position", new THREE.Float32BufferAttribute(gables, 3));
  ends.setAttribute("uv", new THREE.Float32BufferAttribute(gableUv, 2));
  ends.computeVertexNormals();
  return { g, ends };
}

/**
 * Remates del techo de chapa: la cenefa en todo el borde (aleros y frontones), el cielorraso del alero (por debajo del
 * faldón, desde la cara exterior del muro hasta la cenefa) y la cumbrera sobre las aristas altas entre faldones. Le dan al
 * techo su espesor: sin ellos la chapa se ve como una hoja de papel.
 */
export const ROOF_TRIM = {
  /** Alto de la cenefa, medido desde la chapa hacia abajo, y su espesor. */
  fascia: 0.18,
  fasciaThickness: 0.025,
  /** Cuánto asoma la cenefa por encima de la chapa (tapa el canto de la chapa). */
  fasciaLip: 0.008,
  /** Ancho de cada ala de la cumbrera, en planta, y su altura sobre la chapa. */
  ridgeWing: 0.12,
  ridgeLift: 0.012,
} as const;

/** El cielorraso del alero va 1 mm por encima del canto inferior de la cenefa, para que sus caras no coincidan. */
const SOFFIT_GAP = 0.001;

type Seg = { a: Point; b: Point; ha: number; hb: number };
type Ring = [number, number][];

/** polygon-clipping a veces falla con vértices casi coincidentes: se reintenta redondeando y, si no, ese tramo queda sin cielorraso. */
function safeDifference(subject: Ring[], clip: Ring[]) {
  for (const grid of [0, 1e-7, 1e-5]) {
    const snap = (r: Ring): Ring => (grid ? r.map(([x, z]) => [Math.round(x / grid) * grid, Math.round(z / grid) * grid]) : r);
    try {
      return polygonClipping.difference(subject.map(snap), clip.map(snap));
    } catch {
      // sigue con una grilla más gruesa
    }
  }
  return [];
}

export function buildRoofTrim(c: Pick<HouseConfig, "contour" | "roofType" | "roofPitch" | "roofDirection" | "overhang" | "finish">) {
  const b = bounds(c.contour),
    slope = Math.tan(((c.roofType === "plano" ? 3 : c.roofPitch) * Math.PI) / 180),
    thickness = exteriorThickness(c.finish),
    lift = roofLift(slope, thickness),
    orthogonalGable = c.roofType === "dos" && isOrthogonal(c.contour),
    outline = offsetContour(c.contour, c.overhang),
    footprint = offsetContour(c.contour, thickness / 2),
    T = ROOF_TRIM;
  const roof: RoofFace[] = orthogonalGable
    ? roofFaces(c.contour, c.roofDirection, slope, c.overhang)
    : [
        {
          rings: [outline],
          plane: c.roofDirection === "x" ? { x: slope, z: 0, c: -b.minX * slope } : { x: 0, z: slope, c: -b.minZ * slope },
        },
      ];
  const sheet = (face: RoofFace, p: Point) => planeHeight(face.plane, p) + lift;
  const onOutline = (p: Point) =>
    outline.some((a, i) => {
      const q = outline[(i + 1) % outline.length]!;
      return distance(project(p, a, q).point, p) < 1e-5;
    });
  const faceAt = (p: Point) => roof.find((f) => f.rings[0] && inside(p, f.rings[0], false));
  /** La parte del segmento a–b que coincide con algún lado del borde del techo. */
  const onOutlineParts = (a: Point, q: Point): [Point, Point][] => {
    const out: [Point, Point][] = [];
    outline.forEach((u, k) => {
      const v = outline[(k + 1) % outline.length]!,
        len = distance(u, v);
      if (len < 1e-9) return;
      const dx = (v.x - u.x) / len,
        dz = (v.z - u.z) / len,
        off = (p: Point) => Math.abs((p.x - u.x) * dz - (p.z - u.z) * dx),
        along = (p: Point) => (p.x - u.x) * dx + (p.z - u.z) * dz;
      if (off(a) > 1e-6 || off(q) > 1e-6) return;
      const ta = along(a),
        tq = along(q),
        t0 = Math.max(Math.min(ta, tq), 0),
        t1 = Math.min(Math.max(ta, tq), len);
      if (t1 - t0 < 1e-6) return;
      const at = (t: number) => ({ x: u.x + dx * t, z: u.z + dz * t });
      out.push(ta <= tq ? [at(t0), at(t1)] : [at(t1), at(t0)]);
    });
    return out;
  };

  // Bordes del techo (cenefa) y aristas altas entre faldones distintos (cumbrera).
  const edges: Seg[] = [],
    ridges: { seg: Seg; inward: Point; face: RoofFace }[] = [];
  for (const face of roof) {
    const ring = face.rings[0];
    if (!ring) continue;
    const ccw = signedArea(ring) > 0;
    ring.forEach((a, i) => {
      const q = ring[(i + 1) % ring.length]!,
        len = distance(a, q);
      if (len < 1e-6) return;
      const m = { x: (a.x + q.x) / 2, z: (a.z + q.z) / 2 },
        seg = { a, b: q, ha: sheet(face, a), hb: sheet(face, q) };
      // Tramos de este lado que son borde del techo (puede ser solo una parte: en una L el faldón sigue hacia adentro).
      for (const part of onOutlineParts(a, q)) edges.push({ a: part[0], b: part[1], ha: sheet(face, part[0]), hb: sheet(face, part[1]) });
      if (onOutline(a) && onOutline(q) && onOutline(m)) return;
      // Normal hacia adentro del faldón (en planta).
      const dx = (q.x - a.x) / len,
        dz = (q.z - a.z) / len,
        inward = ccw ? { x: -dz, z: dx } : { x: dz, z: -dx },
        probe = (k: number) => ({ x: m.x + inward.x * k, z: m.z + inward.z * k });
      const other = faceAt(probe(-0.05));
      if (!other) return;
      const same =
        Math.abs(other.plane.x - face.plane.x) < 1e-9 && Math.abs(other.plane.z - face.plane.z) < 1e-9 && Math.abs(other.plane.c - face.plane.c) < 1e-9;
      if (same) return;
      // Arista alta: este faldón baja al alejarse de ella (en una limahoya sube: ahí no va cumbrera).
      if (planeHeight(face.plane, probe(0.05)) < planeHeight(face.plane, m) - 1e-7) ridges.push({ seg, inward, face });
    });
  }

  // Cenefa: cara exterior (sobre el borde del techo), cara de abajo y cara de arriba (el labio sobre la chapa).
  const fascia: number[] = [],
    fasciaUv: number[] = [];
  const outward = (s: Seg) => {
    const len = distance(s.a, s.b),
      dx = (s.b.x - s.a.x) / len,
      dz = (s.b.z - s.a.z) / len,
      sign = signedArea(outline) > 0 ? 1 : -1;
    return { x: sign * dz, z: -sign * dx, len };
  };
  const quad = (out: number[], uvOut: number[], p: [number, number, number][], uv: [number, number][], facing: THREE.Vector3) => {
    const [p0, p1, p2, p3] = p.map((v) => new THREE.Vector3(...v)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const n = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0)),
      order = n.dot(facing) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const k of order) {
      const v = p[k]!,
        t = uv[k]!;
      out.push(v[0], v[1], v[2]);
      uvOut.push(t[0], t[1]);
    }
  };
  for (const s of edges) {
    const o = outward(s),
      top = (h: number) => h + T.fasciaLip,
      bot = (h: number) => h + T.fasciaLip - T.fascia,
      inA = { x: s.a.x - o.x * T.fasciaThickness, z: s.a.z - o.z * T.fasciaThickness },
      inB = { x: s.b.x - o.x * T.fasciaThickness, z: s.b.z - o.z * T.fasciaThickness },
      up = new THREE.Vector3(0, 1, 0);
    // cara exterior: UV a lo largo del borde (m) y en altura
    quad(
      fascia,
      fasciaUv,
      [
        [s.a.x, bot(s.ha), s.a.z],
        [s.b.x, bot(s.hb), s.b.z],
        [s.b.x, top(s.hb), s.b.z],
        [s.a.x, top(s.ha), s.a.z],
      ],
      [
        [0, 0],
        [o.len, 0],
        [o.len, T.fascia],
        [0, T.fascia],
      ],
      new THREE.Vector3(o.x, 0, o.z),
    );
    // canto inferior y labio superior
    quad(
      fascia,
      fasciaUv,
      [
        [s.a.x, bot(s.ha), s.a.z],
        [s.b.x, bot(s.hb), s.b.z],
        [inB.x, bot(s.hb), inB.z],
        [inA.x, bot(s.ha), inA.z],
      ],
      [
        [0, 0],
        [o.len, 0],
        [o.len, T.fasciaThickness],
        [0, T.fasciaThickness],
      ],
      up.clone().negate(),
    );
    quad(
      fascia,
      fasciaUv,
      [
        [s.a.x, top(s.ha), s.a.z],
        [s.b.x, top(s.hb), s.b.z],
        [inB.x, top(s.hb), inB.z],
        [inA.x, top(s.ha), inA.z],
      ],
      [
        [0, 0],
        [o.len, 0],
        [o.len, T.fasciaThickness],
        [0, T.fasciaThickness],
      ],
      up,
    );
    // cara interior, apenas por encima del cielorraso
    quad(
      fascia,
      fasciaUv,
      [
        [inA.x, bot(s.ha), inA.z],
        [inB.x, bot(s.hb), inB.z],
        [inB.x, top(s.hb), inB.z],
        [inA.x, top(s.ha), inA.z],
      ],
      [
        [0, 0],
        [o.len, 0],
        [o.len, T.fascia],
        [0, T.fascia],
      ],
      new THREE.Vector3(-o.x, 0, -o.z),
    );
  }

  // Cielorraso del alero: la parte de cada faldón que queda afuera de los muros, paralela a la chapa y a la altura del canto
  // inferior de la cenefa. Mira hacia abajo.
  const soffit: number[] = [],
    soffitUv: number[] = [],
    depth = T.fascia - T.fasciaLip - SOFFIT_GAP,
    wall: Ring[] = [footprint.map((p) => [p.x, p.z] as [number, number])];
  for (const face of roof) {
    const ring = face.rings[0];
    if (!ring) continue;
    const parts = safeDifference([ring.map((p) => [p.x, p.z] as [number, number])], wall);
    for (const poly of parts) {
      const rings = poly.map((r) => r.slice(0, -1).map(([x, z]) => ({ x, z })));
      const outer = rings[0];
      if (!outer || outer.length < 3) continue;
      const holes = rings.slice(1),
        flat = [...outer, ...holes.flat()],
        tris = THREE.ShapeUtils.triangulateShape(
          outer.map((p) => new THREE.Vector2(p.x, p.z)),
          holes.map((r) => r.map((p) => new THREE.Vector2(p.x, p.z))),
        );
      for (const tri of tris) {
        const v = tri.map((i) => flat[i]!).map((p) => new THREE.Vector3(p.x, sheet(face, p) - depth, p.z));
        const n = new THREE.Vector3().subVectors(v[1]!, v[0]!).cross(new THREE.Vector3().subVectors(v[2]!, v[0]!));
        if (n.y > 0) v.reverse();
        for (const q of v) {
          soffit.push(q.x, q.y, q.z);
          if (c.roofDirection === "x") soffitUv.push(q.z, q.x);
          else soffitUv.push(q.x, q.z);
        }
      }
    }
  }

  // Cumbrera: un ala sobre cada faldón, a lo largo de la arista alta.
  const ridge: number[] = [],
    ridgeUv: number[] = [];
  for (const r of ridges) {
    const { seg, inward, face } = r,
      w = T.ridgeWing,
      a2 = { x: seg.a.x + inward.x * w, z: seg.a.z + inward.z * w },
      b2 = { x: seg.b.x + inward.x * w, z: seg.b.z + inward.z * w },
      len = distance(seg.a, seg.b),
      y = (p: Point) => sheet(face, p) + T.ridgeLift;
    quad(
      ridge,
      ridgeUv,
      [
        [seg.a.x, y(seg.a), seg.a.z],
        [seg.b.x, y(seg.b), seg.b.z],
        [b2.x, y(b2), b2.z],
        [a2.x, y(a2), a2.z],
      ],
      [
        [0, 0],
        [len, 0],
        [len, w],
        [0, w],
      ],
      new THREE.Vector3(0, 1, 0),
    );
  }

  const geometry = (pos: number[], uv: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  return { fascia: geometry(fascia, fasciaUv), soffit: geometry(soffit, soffitUv), ridge: geometry(ridge, ridgeUv) };
}

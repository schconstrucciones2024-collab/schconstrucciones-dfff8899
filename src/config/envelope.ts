import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { distance, offsetContour, signedArea, type Point } from "./geometry";
import {
  fasciaGeometry,
  flashingGeometry,
  flatSheetGeometry,
  gableGeometry,
  ridgeGeometry,
  sheetGeometry,
  soffitGeometry,
} from "./roofMeshes";
import { gableWalls, roofShape } from "./roofShape";
import type { FinishId } from "./materials";

/**
 * Envolvente de la construcción tradicional: lo que hace que la casa se lea como una obra de mampostería y no como una
 * cabaña. Zócalo de hormigón, muros continuos entre plantas (sin cintas), y arriba, o bien una losa plana con antepecho, remate, membrana y bajada
 * pluvial (Clásica), o bien un techo de chapa bajo y prolijo con frontones de mampostería, cenefa, canaletas y bajadas (Esencial).
 *
 * Son funciones puras (sin React) que devuelven geometrías three.js ya fusionadas por tipo de pieza; el componente
 * `TraditionalEnvelope` les pone el material. Todas las alturas son absolutas (el terreno está en y = 0).
 */
export type PartStyle = "concrete" | "plaster" | "roof" | "metal" | "soffit" | "pipe";
export type EnvelopePart = {
  id: string;
  style: PartStyle;
  geometry: THREE.BufferGeometry;
  /** Solo la chapa: los faldones sin nervios, para las sombras (ver `RoofSheet`). */
  flat?: THREE.BufferGeometry;
};

/** Vano que llega al piso (puerta o ventanal): lado de la planta (de `contour[side]` al vértice siguiente) y dónde empieza y termina, medido desde ese vértice (m). */
export type FloorGap = { side: number; from: number; to: number };

export type EnvelopeInput = {
  contour: Point[];
  finish: FinishId;
  /** Espesor del muro exterior (m). */
  thickness: number;
  floors: number;
  /** Altura donde termina la base (tope de la platea o de los pilotes). */
  groundTop: number;
  /** Nivel del piso terminado de la planta baja. */
  floorBase: number;
  floorStep: number;
  wallHeight: number;
  /** Espesor de la losa de entrepiso. */
  slabThickness: number;
  roofType: "una" | "dos" | "plano";
  roofPitch: number;
  roofDirection: "x" | "z";
  /** Alero medido desde la cara exterior del muro (m). */
  overhang: number;
  /** Puertas y ventanales de la planta baja: ahí el zócalo se corta al ras del piso. */
  gaps?: FloorGap[];
};

/** Medidas de los detalles (m). */
export const ENVELOPE = {
  plinthProjection: 0.03,
  plinthHeight: 0.3,
  slab: 0.18,
  slabProjection: 0.05,
  parapetHeight: 0.5,
  parapetThickness: 0.15,
  copingProjection: 0.03,
  copingHeight: 0.04,
  gutterHeight: 0.09,
  gutterDepth: 0.1,
  gutterWall: 0.004,
  pipeRadius: 0.04,
};

const STYLES: Record<string, PartStyle> = {
  zocalo: "concrete",
  losa: "plaster",
  antepecho: "plaster",
  remate: "concrete",
  frontones: "plaster",
  membrana: "roof",
  chapa: "roof",
  cenefa: "metal",
  cielorraso: "soffit",
  zingueria: "metal",
  canaleta: "metal",
  bajadas: "pipe",
};

type Add = (id: string, g: THREE.BufferGeometry) => void;

/** UV en metros (la textura repite cada tantos metros): planta para lo horizontal, largo del muro × altura para lo vertical. */
function setUV(g: THREE.BufferGeometry) {
  const p = g.getAttribute("position"),
    n = g.getAttribute("normal"),
    uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, p.getX(i), p.getZ(i));
    else uv.setXY(i, -p.getX(i) * n.getZ(i) + p.getZ(i) * n.getX(i), p.getY(i));
  }
  uv.needsUpdate = true;
}

const toShapePoints = (pts: Point[]) => pts.map((p) => new THREE.Vector2(p.x, -p.z));

/** Anillo (o prisma macizo si `inner` es null) que sigue el contorno de la casa, de la altura y0 a y1. Los desplazamientos son
 * desde el eje del muro: positivo hacia afuera, negativo hacia adentro. */
function prism(
  contour: Point[],
  outer: number,
  inner: number | null,
  y0: number,
  y1: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape(toShapePoints(offsetContour(contour, outer)));
  if (inner !== null)
    shape.holes.push(new THREE.Path(toShapePoints(offsetContour(contour, inner))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  setUV(g);
  return g;
}

/**
 * Faja del zócalo por encima del piso: una tabla por lado, a inglete en las esquinas y cortada a plomo en cada puerta o ventanal, al
 * filo de la jamba. `inner` y `outer` son desde el eje del muro, como en `prism`.
 */
function plinthBand(
  contour: Point[],
  inner: number,
  outer: number,
  y0: number,
  y1: number,
  gaps: readonly FloorGap[],
): THREE.BufferGeometry[] {
  const [near, far] = [offsetContour(contour, inner), offsetContour(contour, outer)];
  return contour.flatMap((a, side) => {
    const next = (side + 1) % contour.length,
      b = contour[next]!,
      len = distance(a, b),
      dir = { x: (b.x - a.x) / len, z: (b.z - a.z) / len },
      reach = { x: far[side]!.x - near[side]!.x, z: far[side]!.z - near[side]!.z },
      turn = Math.sign(reach.x * dir.z - reach.z * dir.x),
      out = { x: dir.z * turn, z: -dir.x * turn },
      at = (t: number, off: number) => ({
        x: a.x + dir.x * t + out.x * off,
        z: a.z + dir.z * t + out.z * off,
      }),
      // Los tramos que quedan entre las esquinas y los vanos, cada punta con su borde de adentro y su borde de afuera.
      ends: [Point, Point][] = [[near[side]!, far[side]!]];
    for (const g of gaps.filter((v) => v.side === side).sort((p, q) => p.from - q.from))
      ends.push([at(g.from, inner), at(g.from, outer)], [at(g.to, inner), at(g.to, outer)]);
    ends.push([near[next]!, far[next]!]);
    const pieces: THREE.BufferGeometry[] = [];
    for (let k = 0; k < ends.length; k += 2) {
      const [p, q] = [ends[k]!, ends[k + 1]!],
        g = new THREE.ExtrudeGeometry(new THREE.Shape(toShapePoints([p[0], q[0], q[1], p[1]])), {
          depth: y1 - y0,
          bevelEnabled: false,
        });
      g.rotateX(-Math.PI / 2);
      g.translate(0, y0, 0);
      setUV(g);
      pieces.push(g);
    }
    return pieces;
  });
}

/** Superficie plana horizontal con la forma del contorno desplazado. */
function deck(contour: Point[], offset: number, y: number): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(new THREE.Shape(toShapePoints(offsetContour(contour, offset))));
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  setUV(g);
  return g;
}

/** Caño entre dos puntos. */
function pipe(p0: THREE.Vector3, p1: THREE.Vector3, radius: number): THREE.BufferGeometry {
  const dir = p1.clone().sub(p0),
    len = dir.length();
  const g = new THREE.CylinderGeometry(radius, radius, len, 10, 1, false);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()),
  );
  const mid = p0.clone().add(p1).multiplyScalar(0.5);
  g.translate(mid.x, mid.y, mid.z);
  setUV(g);
  return g;
}

function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!list.length) return null;
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(flat);
  for (const g of list) g.dispose();
  for (const g of flat) g.dispose();
  return merged;
}

/** Losa plana con antepecho, remate de hormigón, membrana y bajada pluvial. */
function addFlatRoof(i: EnvelopeInput, top: number, add: Add) {
  const half = i.thickness / 2,
    E = ENVELOPE;
  const slabTop = top + E.slab,
    parapetInner = half - E.parapetThickness,
    parapetTop = slabTop + E.parapetHeight;
  add("losa", prism(i.contour, half + E.slabProjection, null, top, slabTop));
  add("antepecho", prism(i.contour, half, parapetInner, slabTop, parapetTop));
  add(
    "remate",
    prism(
      i.contour,
      half + E.copingProjection,
      parapetInner - E.copingProjection,
      parapetTop,
      parapetTop + E.copingHeight,
    ),
  );
  add("membrana", deck(i.contour, parapetInner, slabTop + 0.003));
  // Bajada pluvial en la esquina más alejada del origen (un vértice extremo siempre es una esquina saliente).
  let corner = 0;
  i.contour.forEach((p, k) => {
    const best = i.contour[corner];
    if (best && p.x + p.z > best.x + best.z) corner = k;
  });
  const at = offsetContour(i.contour, half + E.pipeRadius)[corner];
  if (at)
    add(
      "bajadas",
      pipe(
        new THREE.Vector3(at.x, 0.02, at.z),
        new THREE.Vector3(at.x, slabTop - 0.05, at.z),
        E.pipeRadius * 1.15,
      ),
    );
}

/** Canaleta abierta: perfil en U de pared fina, con las dos puntas cerradas, pegada a la cenefa a lo largo de un alero. */
function gutter(a: Point, b: Point, out: Point, y: number): THREE.BufferGeometry[] {
  const { gutterHeight: h, gutterDepth: d, gutterWall: w } = ENVELOPE,
    len = distance(a, b),
    dir = { x: (b.x - a.x) / len, z: (b.z - a.z) / len },
    // x: hacia afuera; y: altura; z: a lo largo. Si el cambio de ejes invierte la orientación, se arranca de la otra punta.
    right = out.x * dir.z - out.z * dir.x > 0,
    from = right ? a : b,
    along = right ? dir : { x: -dir.x, z: -dir.z },
    m = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(out.x, 0, out.z),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(along.x, 0, along.z),
    ),
    place = (g: THREE.BufferGeometry, t: number) => {
      g.applyMatrix4(
        new THREE.Matrix4().copy(m).setPosition(from.x + along.x * t, y, from.z + along.z * t),
      );
      setUV(g);
      return g;
    },
    v = (x: number, z: number) => new THREE.Vector2(x, z),
    profile = new THREE.Shape([
      v(0, -h),
      v(d, -h),
      v(d + 0.008, 0),
      v(d + 0.008 - w, 0),
      v(d - w, -h + w),
      v(w, -h + w),
      v(w, 0),
      v(0, 0),
    ]),
    end = () =>
      new THREE.ExtrudeGeometry(new THREE.Shape([v(0, -h), v(d, -h), v(d + 0.008, 0), v(0, 0)]), {
        depth: w,
        bevelEnabled: false,
      });
  return [
    place(new THREE.ExtrudeGeometry(profile, { depth: len, bevelEnabled: false }), 0),
    place(end(), 0),
    place(end(), len - w),
  ];
}

/** Bajada de una canaleta: sale del fondo, dobla hasta el muro, baja pegada a él con sus abrazaderas y termina en un codo. */
function downpipe(outlet: THREE.Vector3, wall: Point, out: Point): THREE.BufferGeometry[] {
  const r = ENVELOPE.pipeRadius,
    x = (p: Point, y: number) => new THREE.Vector3(p.x, y, p.z),
    reach = Math.hypot(outlet.x - wall.x, outlet.z - wall.z),
    top = outlet.y - 0.06 - reach * 0.55,
    path = new THREE.CurvePath<THREE.Vector3>(),
    pts = [
      outlet,
      outlet.clone().setY(outlet.y - 0.05),
      x(wall, top),
      x(wall, 0.2),
      new THREE.Vector3(wall.x + out.x * 0.1, 0.1, wall.z + out.z * 0.1),
    ];
  // Tramos rectos unidos por codos redondeados.
  let from = pts[0]!;
  for (let i = 1; i + 1 < pts.length; i++) {
    const [p, a, b] = [pts[i]!, pts[i - 1]!, pts[i + 1]!],
      k = Math.min(0.05, p.distanceTo(a) / 2, p.distanceTo(b) / 2),
      before = p.clone().lerp(a, k / p.distanceTo(a)),
      after = p.clone().lerp(b, k / p.distanceTo(b));
    if (from.distanceTo(before) > 1e-4) path.add(new THREE.LineCurve3(from, before));
    path.add(new THREE.QuadraticBezierCurve3(before, p, after));
    from = after;
  }
  path.add(new THREE.LineCurve3(from, pts[pts.length - 1]!));
  const tube = new THREE.TubeGeometry(
      path as unknown as THREE.Curve<THREE.Vector3>,
      72,
      r,
      12,
      false,
    ),
    clamps = [0.55, (top + 0.55) / 2, top - 0.25]
      .filter((y, i, all) => y > 0.4 && (i === 0 || y - all[i - 1]! > 0.4))
      .map((y) => {
        const g = new THREE.CylinderGeometry(r + 0.004, r + 0.004, 0.025, 16, 1, false);
        g.translate(wall.x, y, wall.z);
        return g;
      });
  for (const g of [tube, ...clamps]) setUV(g);
  return [tube, ...clamps];
}

/**
 * Techo de chapa de una caída o doble agua sobre muros de mampostería. La forma sale de `roofShape`, igual que en las casas
 * livianas: chapa, frontones, cenefa, cielorraso y zinguería se adaptan a cualquier planta. Cada alero lleva su canaleta y su
 * bajada. Devuelve los faldones sin nervios.
 */
function addPitchedRoof(i: EnvelopeInput, top: number, add: Add): THREE.BufferGeometry {
  const E = ENVELOPE,
    half = i.thickness / 2,
    shape = roofShape({
      contour: i.contour,
      roofType: i.roofType === "dos" ? "dos" : "una",
      roofPitch: i.roofPitch,
      roofDirection: i.roofDirection,
      reach: half + i.overhang,
      thickness: i.thickness,
    }),
    put = (id: string, g: THREE.BufferGeometry) => {
      if (!g.getAttribute("position").count) return g.dispose();
      g.translate(0, top, 0);
      add(id, g);
    };
  put("chapa", sheetGeometry(shape));
  put(
    "frontones",
    gableGeometry(gableWalls(shape, i.contour, i.thickness), i.contour, i.wallHeight),
  );
  put("cenefa", fasciaGeometry(shape, false));
  put("cielorraso", soffitGeometry(shape, offsetContour(i.contour, half)));
  put("zingueria", ridgeGeometry(shape));
  put("zingueria", flashingGeometry(shape));

  const n = shape.outline.length,
    wall = offsetContour(i.contour, half + E.pipeRadius + 0.012);
  for (const e of shape.edges) {
    if (e.kind !== "alero" || distance(e.a, e.b) < 0.4) continue;
    const y = top + e.ha - 0.012;
    for (const g of gutter(e.a, e.b, e.out, y)) add("canaleta", g);
    // La bajada va en una punta del alero que caiga en una esquina saliente de la casa.
    const ends: [Point, Point, number][] = [
        [e.b, e.a, (e.side + 1) % n],
        [e.a, e.b, e.side],
      ],
      found = ends.find(
        ([p, , k]) => distance(p, shape.outline[k]!) < 1e-6 && convexAt(i.contour, k),
      );
    if (!found) continue;
    const [p, q, k] = found,
      len = distance(p, q),
      along = { x: (q.x - p.x) / len, z: (q.z - p.z) / len },
      // Sobre la cara del muro que mira al alero, a unos centímetros de la esquina.
      face = wall[k]!,
      s = half + 0.12,
      at = { x: face.x + along.x * s, z: face.z + along.z * s },
      d = (at.x - p.x) * along.x + (at.z - p.z) * along.z,
      outlet = new THREE.Vector3(
        p.x + along.x * d + (e.out.x * E.gutterDepth) / 2,
        y - E.gutterHeight + 0.004,
        p.z + along.z * d + (e.out.z * E.gutterDepth) / 2,
      );
    for (const g of downpipe(outlet, at, e.out)) add("bajadas", g);
  }
  const flat = flatSheetGeometry(shape);
  flat.translate(0, top, 0);
  return flat;
}

/** ¿El vértice `k` de la planta es una esquina saliente? */
function convexAt(contour: Point[], k: number): boolean {
  const n = contour.length,
    [a, p, b] = [contour[(k + n - 1) % n]!, contour[k]!, contour[(k + 1) % n]!];
  return ((p.x - a.x) * (b.z - p.z) - (p.z - a.z) * (b.x - p.x)) * signedArea(contour) > 0;
}

/** Todas las piezas de la envolvente (zócalo y techo) de una casa tradicional. */
export function buildEnvelope(i: EnvelopeInput): EnvelopePart[] {
  const E = ENVELOPE,
    half = i.thickness / 2,
    top = i.floorBase + (i.floors - 1) * i.floorStep + i.wallHeight;
  const bag = new Map<string, THREE.BufferGeometry[]>();
  const add: Add = (id, g) => {
    const list = bag.get(id);
    if (list) list.push(g);
    else bag.set(id, [g]);
  };
  // Zócalo de hormigón: cubre el canto de la losa del piso y sobresale unos centímetros del revoque. Hasta el piso da toda la vuelta
  // (en las puertas hace de umbral, apenas más bajo que el piso y que el escalón que se le apoya); de ahí para arriba es una faja
  // sobre la cara del muro, que se corta en cada puerta.
  const umbral = i.floorBase - 0.004;
  add("zocalo", prism(i.contour, half + E.plinthProjection, -half, i.groundTop, umbral));
  for (const g of plinthBand(
    i.contour,
    half - 0.002,
    half + E.plinthProjection,
    umbral,
    i.floorBase + E.plinthHeight,
    i.gaps ?? [],
  ))
    add("zocalo", g);
  // Entre plantas no hay cintas: el muro exterior sube hasta la losa siguiente (`exteriorSolidHeight`, en el visor) y la pared se ve continua.
  let flat: THREE.BufferGeometry | undefined;
  if (i.finish === "clasica") addFlatRoof(i, top, add);
  else flat = addPitchedRoof(i, top, add);
  const parts: EnvelopePart[] = [];
  for (const [id, list] of bag) {
    const geometry = merge(list);
    if (geometry)
      parts.push({
        id,
        style: STYLES[id] ?? "plaster",
        geometry,
        ...(id === "chapa" && flat ? { flat } : {}),
      });
  }
  return parts;
}

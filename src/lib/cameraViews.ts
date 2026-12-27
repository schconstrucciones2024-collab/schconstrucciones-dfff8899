import type { Point } from "@/config/geometry";
import { footprintWorld, signedDistance, toWorld, type HouseFrame, type Tree, treeInfo } from "./vegetation";

/**
 * Vistas de cámara del visor "Diseñá tu casa" y reglas para que la cámara no atraviese el suelo ni la casa.
 * Todo son funciones puras (sin Three), así que se prueban sin WebGL.
 */
export type Vec3 = [number, number, number];
export type CameraPose = { position: Vec3; target: Vec3 };
/** Vistas de la casa entera. */
export type PresetId = "frontal" | "lateral" | "aerea" | "fachada" | "auto";
/**
 * Todo lo que se le puede pedir a la cámara: las vistas de la casa, la del parrillero, que existe solo si el diseño lo tiene, la que
 * pone el mar de fondo, en los entornos que lo tienen, y la casa entera, con la que se abre una casa armada desde fotos.
 */
export type VistaId = PresetId | "parrillero" | "mar" | "entera";

export const PRESETS: { id: PresetId; name: string; hint: string }[] = [
  { id: "frontal", name: "Frontal", hint: "La casa completa, de frente" },
  { id: "lateral", name: "Lateral", hint: "La casa de costado" },
  { id: "aerea", name: "Aérea", hint: "Vista desde arriba" },
  { id: "fachada", name: "Fachada", hint: "A la altura de los ojos, frente a la fachada" },
  { id: "auto", name: "Encuadre automático", hint: "Encuadra la casa y la vegetación" },
];
/** Solo se ofrece cuando el diseño tiene parrillero. */
export const PRESET_PARRILLERO = {
  id: "parrillero",
  name: "Parrillero",
  hint: "El parrillero de cerca, a la altura de los ojos",
} as const;

/** Solo se ofrece cuando el entorno tiene mar. */
export const PRESET_MAR = {
  id: "mar",
  name: "Con el mar de fondo",
  hint: "La casa y, detrás, la costa",
} as const;

export type HouseVolume = HouseFrame & { height: number };
export const FOV = 45;
/** Altura mínima de la cámara sobre el suelo en vistas exteriores. */
export const MIN_CAMERA_Y = 0.35;
/** Separación mínima entre la cámara y las paredes en vistas exteriores. */
export const WALL_MARGIN = 0.4;

const tan = (fov: number) => Math.tan((fov * Math.PI) / 360);
/** Distancia para que un recuadro de `w` × `h` m entre en pantalla. */
export function fitDistance(w: number, h: number, aspect: number, fov = FOV): number {
  const t = tan(fov), a = Math.max(aspect, 0.2);
  return Math.max(h / (2 * t), w / (2 * t * a));
}

function contourBox(contour: Point[]) {
  const xs = contour.map((p) => p.x), zs = contour.map((p) => p.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
  return { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, width: maxX - minX, depth: maxZ - minZ };
}
/** Gira un vector horizontal del plano de la casa al mundo. */
const turn = (v: Point, rotation: number): Point => ({ x: v.x * Math.cos(rotation) - v.z * Math.sin(rotation), z: v.x * Math.sin(rotation) + v.z * Math.cos(rotation) });

function pose(center: Point, dir: Point, dist: number, elevation: number, targetY: number): CameraPose {
  const flat = Math.cos(elevation) * dist;
  return {
    position: [center.x + dir.x * flat, targetY + Math.sin(elevation) * dist, center.z + dir.z * flat],
    target: [center.x, targetY, center.z],
  };
}

/**
 * Vista predefinida de la casa. "Frente" es el lado +z del plano (el mismo del visor), "lateral" el lado +x.
 * `trees` solo se usa en el encuadre automático.
 */
export function presetPose(id: PresetId, house: HouseVolume, aspect: number, trees: Tree[] = []): CameraPose {
  const box = contourBox(house.contour);
  const center = toWorld({ x: box.cx, z: box.cz }, house);
  const h = house.height, deg = Math.PI / 180;
  let result: CameraPose;
  if (id === "frontal") {
    const d = fitDistance(box.width * 1.3, h * 1.5, aspect) + box.depth / 2;
    result = pose(center, turn({ x: 0, z: 1 }, house.rotation), d, 10 * deg, h * 0.42);
  } else if (id === "lateral") {
    const d = fitDistance(box.depth * 1.3, h * 1.5, aspect) + box.width / 2;
    result = pose(center, turn({ x: 1, z: 0 }, house.rotation), d, 10 * deg, h * 0.42);
  } else if (id === "aerea") {
    const ext = Math.hypot(box.width, box.depth) * 1.25 + 2;
    const d = fitDistance(ext, ext, aspect) * 1.05;
    result = pose(center, turn({ x: 0.55, z: 0.84 }, house.rotation), d, 55 * deg, 0.3);
  } else if (id === "fachada") {
    const eye = Math.min(1.6, h * 0.5);
    const d = Math.max(4, fitDistance(box.width * 1.15, 0, aspect) + box.depth / 2);
    result = pose(center, turn({ x: 0, z: 1 }, house.rotation), d, 0, eye);
    result.position[1] = eye;
  } else {
    result = frameAll(house, trees, aspect);
  }
  const c = constrainCamera(result.position, house, "exterior");
  return { position: c.position, target: result.target };
}

/** Modos del visor que arrancan mirando la casa desde afuera. */
export type ModoDeArranque = "paisaje" | "liso" | "corte" | "abajo";
/**
 * Vista con la que arranca cada modo, de tres cuartos y con el centro de la casa en el origen. `extent`: el mayor de sus lados; `h`: su
 * alto. En un visor más alto que ancho (un celular a pantalla completa) se aleja lo justo para que la casa siga entrando a lo ancho.
 */
export function arranquePose(extent: number, h: number, aspect: number, modo: ModoDeArranque): CameraPose {
  const lejos = Math.max(1, Math.min(2.4, 1.05 / Math.max(aspect, 0.2)));
  if (modo === "abajo") return { position: [extent * 0.95, 0.45, extent * 1.15 * lejos], target: [0, 0.4, 0] };
  // Con el paisaje, encuadre de render: un poco más bajo y abierto, con el bosque y el cielo detrás de la casa.
  if (modo === "paisaje")
    return { position: [extent * 1.08 * lejos, h * 0.62 + extent * 0.3, extent * 1.32 * lejos], target: [0, h * 0.45, 0] };
  return {
    position: [extent * 0.95 * lejos, h + extent * (modo === "corte" ? 0.7 : 0.4), extent * 1.15 * lejos],
    target: [0, h * 0.42, 0],
  };
}
/** Por cuánto se multiplica la distancia de la cámara cuando el visor cambia de forma, para que a lo ancho siga entrando lo mismo. */
export const alCambiarDeForma = (antes: number, ahora: number): number =>
  Math.min(1, Math.max(antes, 0.2)) / Math.min(1, Math.max(ahora, 0.2));

/** Lugar del parrillero en el mundo: centro de su huella, hacia dónde mira la boca, hacia qué punta queda el hogar y altura de su base. */
export type ParrilleroSpot = { center: Point; facing: Point; along: Point; lift: number };
/** Recuadro que debe entrar en la vista del parrillero (ancho visto de tres cuartos y alto, con aire). */
const PARRILLERO_FRAME = { width: 3.7, height: 4.2, eye: 1.62, angle: 34 } as const;
/**
 * Vista del parrillero: de pie, a la altura de los ojos y de tres cuartos hacia la boca, con la cámara a nivel para que las
 * aristas verticales salgan derechas. De los dos lados posibles usa el de la punta del hogar (queda la casa de fondo); si ahí la
 * cámara cae dentro o muy cerca de la casa, usa el otro.
 */
export function parrilleroPose(
  spot: ParrilleroSpot,
  house: HouseVolume,
  aspect: number,
): CameraPose {
  const f = PARRILLERO_FRAME,
    d = fitDistance(f.width, f.height, aspect) + 0.45,
    a = (f.angle * Math.PI) / 180,
    // El cuerpo alto está del lado del hogar: el encuadre se corre un poco hacia ahí.
    target = { x: spot.center.x + spot.along.x * 0.2, z: spot.center.z + spot.along.z * 0.2 },
    y = spot.lift + f.eye,
    at = (side: 1 | -1): Point => ({
      x: target.x + d * (Math.cos(a) * spot.facing.x + side * Math.sin(a) * spot.along.x),
      z: target.z + d * (Math.cos(a) * spot.facing.z + side * Math.sin(a) * spot.along.z),
    }),
    ring = house.contour.length >= 3 ? footprintWorld(house) : null,
    free = (p: Point) => (ring ? signedDistance(p, ring).d : Infinity);
  const [outer, inner] = [at(1), at(-1)],
    eye = free(outer) >= 1 || free(outer) >= free(inner) ? outer : inner,
    c = constrainCamera([eye.x, y + 0.06, eye.z], house, "exterior");
  return { position: c.position, target: [target.x, y, target.z] };
}

/**
 * Cómo entra la costa en la vista: con la casa corrida a un tercio del cuadro y la costa en el resto, o desde más alto, con la casa
 * en el medio y la costa por encima del techo (para una bahía, que se entiende mejor vista entera).
 */
export type TomaDelMar = "costado" | "alto";
/** Por cuánto se agranda la casa para que quede aire alrededor (a lo ancho y a lo alto), cuánto se corre y cuánto baja la mirada por metro. */
const TOMAS = {
  costado: { ancho: 1.75, alto: 2.3, corre: 0.4, baja: 0.115, ojo: (h: number) => Math.min(6.4, Math.max(3.8, h * 1.25)) },
  alto: { ancho: 1.3, alto: 2.3, corre: 0.04, baja: 0.21, ojo: (h: number) => Math.min(16, Math.max(5.8, h * 1.6)) },
  // En una pantalla parada no entran la casa y la costa a lo ancho: siempre se sube.
  parada: { ancho: 1.25, alto: 3, corre: 0, baja: 0.2, ojo: (h: number) => h * 1.9 + 0.6 },
};
/** La casa en su paisaje: la cámara se para del lado de tierra y mira hacia `mirada` (unitario), donde está la costa. */
export function marPose(mirada: Point, house: HouseVolume, aspect: number, toma: TomaDelMar = "costado"): CameraPose {
  const t = aspect < 1 ? TOMAS.parada : TOMAS[toma],
    ring = footprintWorld(house),
    // la planta vista desde ahí: a lo ancho (hacia la derecha) y a lo hondo
    a = ring.map((p) => -p.x * mirada.z + p.z * mirada.x),
    f = ring.map((p) => p.x * mirada.x + p.z * mirada.z),
    [a0, a1, f0, f1] = [Math.min(...a), Math.max(...a), Math.min(...f), Math.max(...f)],
    en = (costado: number, hondo: number): Point => ({
      x: -costado * mirada.z + hondo * mirada.x,
      z: costado * mirada.x + hondo * mirada.z,
    }),
    d = Math.max(12, fitDistance((a1 - a0 + (f1 - f0) * 0.45) * t.ancho, house.height * t.alto, aspect)),
    hasta = d + (f1 - f0) / 2,
    // media pantalla mide `tan(FOV/2) · aspecto` por metro de distancia: la casa va corrida hacia la derecha
    corre = hasta * tan(FOV) * aspect * t.corre,
    ojo = en((a0 + a1) / 2 - corre, f0 - d),
    blanco = en((a0 + a1) / 2 - corre, (f0 + f1) / 2),
    alto = t.ojo(house.height),
    c = constrainCamera([ojo.x, alto, ojo.z], house, "exterior");
  // cuanto más angosto es el visor, menos baja la mirada: si no, la mitad de abajo sería todo suelo
  return { position: c.position, target: [blanco.x, alto - hasta * t.baja * Math.min(1, 0.35 + 0.65 * aspect), blanco.z] };
}

/** Desde dónde se ve la casa entera (grados, casi lo mismo que la vista de arranque) y qué parte del visor ocupa: el resto es aire para las barras. */
const ENTERA = { giro: 39, sube: 13, ocupa: 0.8 } as const;
/**
 * La casa entera, del suelo a la cumbrera, lo más cerca que se puede y sin contar la vegetación: así se abre una casa armada desde
 * fotos, que puede tener varias plantas. `techo` es cuánto sube el techo sobre los muros y `deck`, cuánto sale del frente (m).
 */
export function enteraPose(house: HouseVolume, techo: number, deck: number, aspect: number): CameraPose {
  const { cx, cz, width, depth } = contourBox(house.contour),
    alto = house.height + techo,
    [g, e] = [(ENTERA.giro * Math.PI) / 180, (ENTERA.sube * Math.PI) / 180],
    alzada = tan(FOV) * ENTERA.ocupa,
    ancho = alzada * Math.max(aspect, 0.2);
  // Cada esquina, medida desde el centro de la casa, pide una distancia: vale la mayor.
  let d = 0;
  for (const x of [-width / 2, width / 2])
    for (const [z, techoAhi] of [[-depth / 2, alto], [depth / 2, alto], [depth / 2 + deck, house.height]] as const)
      for (const y of [-alto / 2, techoAhi - alto / 2]) {
        const hacia = x * Math.sin(g) + z * Math.cos(g),
          cerca = hacia * Math.cos(e) + y * Math.sin(e);
        d = Math.max(
          d,
          cerca + Math.abs(x * Math.cos(g) - z * Math.sin(g)) / ancho,
          cerca + Math.abs(y * Math.cos(e) - hacia * Math.sin(e)) / alzada,
        );
      }
  return pose(toWorld({ x: cx, z: cz }, house), turn({ x: Math.sin(g), z: Math.cos(g) }, house.rotation), d, e, alto / 2);
}

/** Encuadra la casa y toda la vegetación, mirando de tres cuartos. */
export function frameAll(house: HouseVolume, trees: Tree[], aspect: number): CameraPose {
  const pts: { p: Point; r: number }[] = footprintWorld(house).map((p) => ({ p, r: 0 }));
  for (const t of trees) pts.push({ p: { x: t.x, z: t.z }, r: treeInfo(t.kind).radius * t.scale });
  const minX = Math.min(...pts.map((v) => v.p.x - v.r)), maxX = Math.max(...pts.map((v) => v.p.x + v.r));
  const minZ = Math.min(...pts.map((v) => v.p.z - v.r)), maxZ = Math.max(...pts.map((v) => v.p.z + v.r));
  const tall = Math.max(house.height, ...trees.map((t) => treeInfo(t.kind).height * t.scale), 0);
  const center = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
  const radius = Math.hypot(maxX - minX, maxZ - minZ, tall) / 2 + 1;
  const half = Math.atan(tan(FOV) * Math.min(1, Math.max(aspect, 0.2)));
  const dist = (radius / Math.sin(half)) * 1.05;
  const dir = turn({ x: 0.58, z: 0.81 }, house.rotation);
  return pose(center, dir, dist, 24 * (Math.PI / 180), tall * 0.3);
}

export type CameraMode = "exterior" | "interior" | "under";

/**
 * Corrige la posición de la cámara:
 *  - nunca por debajo del suelo (`floorY`: el piso activo en el interior; afuera, el terreno donde queda más bajo que el lote);
 *  - en exterior, nunca dentro del volumen de la casa: si queda adentro o a menos de WALL_MARGIN, la saca hacia afuera.
 * Devuelve la misma posición si no hay nada que corregir.
 */
export function constrainCamera(position: Vec3, house: HouseVolume, mode: CameraMode, floorY = 0): { position: Vec3; changed: boolean } {
  let [x, y, z] = position;
  let changed = false;
  const minY = mode === "interior" ? floorY + 0.25 : mode === "under" ? 0.05 : floorY + MIN_CAMERA_Y;
  if (y < minY) { y = minY; changed = true; }
  if (mode === "exterior" && house.contour.length >= 3 && y < house.height + 0.3) {
    const ring = footprintWorld(house);
    const { d, nearest } = signedDistance({ x, z }, ring);
    if (d < WALL_MARGIN) {
      let dx = x - nearest.x, dz = z - nearest.z;
      if (d < 0) { dx = -dx; dz = -dz; }
      let len = Math.hypot(dx, dz);
      if (len < 1e-6) {
        const c = ring.reduce((a, p) => ({ x: a.x + p.x / ring.length, z: a.z + p.z / ring.length }), { x: 0, z: 0 });
        dx = nearest.x - c.x; dz = nearest.z - c.z; len = Math.hypot(dx, dz) || 1;
      }
      x = nearest.x + (dx / len) * (WALL_MARGIN + 0.02);
      z = nearest.z + (dz / len) * (WALL_MARGIN + 0.02);
      changed = true;
    }
  }
  return { position: changed ? [x, y, z] : position, changed };
}

import { LOT_HALF, type TreeKind } from "./vegetation";

/**
 * Paisaje del visor "Diseñá tu casa": relieve del terreno, bosque y sotobosque como funciones puras (se prueban sin WebGL
 * en `landscape.test.ts`).
 *
 * La casa queda en un claro plano del tamaño del lote, rodeado de lomas suaves con un bosque de pinos y eucaliptos,
 * butiás sueltos en el pastizal, arbustos en los bordes y pastos y helechos en el suelo. Es ilustrativo: no representa
 * un terreno, una ubicación ni una obra reales.
 *
 * Todo sale de una semilla fija: el mismo paisaje en cada visita y en cada equipo (y en las capturas).
 */

export type LandscapeLevel = "economico" | "alto" | "ultra";

export const LANDSCAPE = {
  /** Semilla del paisaje. */
  seed: 20261220,
  /**
   * Medio lado del claro plano (m): el lote cuadrado de ±LOT_HALF donde se ubican la casa y los árboles, esquinas
   * incluidas (la distancia de claro es una superelipse y en la esquina vale LOT_HALF·2^(1/6)), más un borde.
   */
  flat: Math.ceil(LOT_HALF * 2 ** (1 / 6)) + 1,
  /** Ancho de la transición del claro a las lomas. */
  blend: 24,
  /** Radio del terreno: el borde queda siempre perdido en la bruma. */
  radius: 900,
  /** El bosque empieza cerca de este radio (el borde real es irregular) y se ralea hasta `forestOuter`. */
  forestInner: 48,
  forestOuter: 168,
  /** Medio lado de la zona de los mapas del suelo (sombra de las copas y hojarasca). */
  maskExtent: 210,
  /** Densidad de la bruma de día (FogExp2): la casa se ve nítida, el bosque lejano se funde con el cielo. */
  hazeDay: 0.0036,
} as const;

/** Cuánto paisaje se dibuja según la calidad de render (y el equipo). */
export type LandscapeBudget = {
  /** Árboles del bosque (pinos, eucaliptos y butiás). */
  trees: number;
  /** Arbustos sueltos y en los bordes del bosque. */
  shrubs: number;
  /** Matas de pasto alto (verde y seco). */
  tufts: number;
  /** Helechos a la sombra del bosque. */
  ferns: number;
  /** Hasta qué distancia del centro los árboles van con todo el detalle y hasta cuál con detalle medio. */
  lod0: number;
  lod1: number;
  /** Lado de las texturas de follaje y corteza. */
  texture: 512 | 1024;
  /** Lado de la celda del terreno cerca del claro (m). */
  terrainCell: number;
};

export const LANDSCAPE_BUDGET: Record<LandscapeLevel, LandscapeBudget> = {
  economico: {
    trees: 480,
    shrubs: 150,
    tufts: 2400,
    ferns: 160,
    lod0: 58,
    lod1: 96,
    texture: 512,
    terrainCell: 3,
  },
  alto: {
    trees: 950,
    shrubs: 280,
    tufts: 7000,
    ferns: 380,
    lod0: 70,
    lod1: 115,
    texture: 1024,
    terrainCell: 2,
  },
  ultra: {
    trees: 1400,
    shrubs: 400,
    tufts: 12000,
    ferns: 560,
    lod0: 80,
    lod1: 130,
    texture: 1024,
    terrainCell: 1.5,
  },
};

/* --------------------------------------------------------------------------------------------- azar y ruido */

/** Generador pseudoaleatorio con semilla (mulberry32), de 0 a 1. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Ruido de valor suave en el plano, de 0 a 1. */
export function noise2(x: number, z: number, seed = 0): number {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    fx = x - ix,
    fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
    uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz, seed),
    b = hash2(ix + 1, iz, seed),
    c = hash2(ix, iz + 1, seed),
    d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Ruido fractal (octavas giradas para que no se note la grilla), de 0 a 1. */
export function fbm(x: number, z: number, octaves = 4, seed = 0): number {
  let sum = 0,
    amp = 0.5,
    norm = 0,
    px = x,
    pz = z;
  const c = Math.cos(0.62),
    s = Math.sin(0.62);
  for (let i = 0; i < octaves; i++) {
    sum += noise2(px, pz, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    const nx = (px * c - pz * s) * 2.03,
      nz = (px * s + pz * c) * 2.03;
    px = nx + 17.3;
    pz = nz - 9.1;
  }
  return sum / norm;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const smoothstep = (e0: number, e1: number, v: number) => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/* --------------------------------------------------------------------------------------------- terreno */

/** Distancia al centro con forma de cuadrado de esquinas redondeadas (superelipse): el claro sigue la forma del lote. */
export function clearingDistance(x: number, z: number): number {
  const ax = Math.abs(x) / 64,
    az = Math.abs(z) / 64;
  return Math.pow(ax ** 6 + az ** 6, 1 / 6) * 64;
}

/**
 * Altura del terreno (m) en un punto. Es exactamente 0 en todo el claro (la casa, los árboles plantados y el suelo de
 * respaldo siguen en y = 0) y desde ahí solo sube: lomas suaves alrededor, una subida general hacia afuera y cerros lejanos.
 */
export function terrainHeight(x: number, z: number): number {
  const d = clearingDistance(x, z);
  if (d <= LANDSCAPE.flat) return 0;
  const k = smoothstep(LANDSCAPE.flat, LANDSCAPE.flat + LANDSCAPE.blend, d);
  const r = Math.hypot(x, z);
  const hills = Math.max(0, fbm(x * 0.0105 + 3.1, z * 0.0105 - 7.4, 4, 11) - 0.3) * 13;
  const rise = Math.max(0, r - 55) * 0.032;
  const ridges =
    smoothstep(170, 430, r) * Math.pow(fbm(x * 0.0041 - 1.7, z * 0.0041 + 5.2, 4, 23), 1.5) * 80;
  const micro = (fbm(x * 0.085, z * 0.085, 3, 31) - 0.5) * 0.8 * k;
  return Math.max(0, k * (hills + rise + ridges + micro));
}

/** Normal del terreno (diferencias finitas), para inclinar apenas las plantas y orientar el sombreado. */
export function terrainNormal(x: number, z: number, e = 0.75): [number, number, number] {
  const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z),
    hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  const nx = -hx,
    ny = 2 * e,
    nz = -hz,
    len = Math.hypot(nx, ny, nz);
  return [nx / len, ny / len, nz / len];
}

/**
 * Borde del bosque visto desde el centro en la dirección de (x, z): irregular, con entrantes y salientes (nunca entra
 * en el lote). Devuelve la distancia "de claro" (ver `clearingDistance`) a la que empieza el bosque.
 */
export function forestEdge(x: number, z: number): number {
  const a = Math.atan2(z, x);
  const wobble = fbm(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 - 3, 3, 41);
  return clamp(
    LANDSCAPE.forestInner + (wobble - 0.5) * 26,
    LANDSCAPE.flat + 3,
    LANDSCAPE.forestInner + 14,
  );
}

/* --------------------------------------------------------------------------------------------- bosque */

export type ForestTree = {
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  /** Giro sobre el eje vertical (rad). */
  rot: number;
  /** Escala respecto del modelo base de su especie. */
  scale: number;
  /** Inclinación del tronco (rad) y hacia dónde. */
  lean: number;
  leanDir: number;
  /** Cuál de los modelos de la especie. */
  variant: number;
  /** Variación de color del follaje (-1 a 1). */
  tint: number;
  /** Distancia horizontal al centro del claro. */
  dist: number;
};

/** Modelos distintos por especie (cada árbol del bosque usa uno, girado, escalado e inclinado a su manera). */
export const SPECIES_VARIANTS: Record<TreeKind, number> = {
  pino: 5,
  eucalipto: 4,
  palmera: 3,
  arbusto: 3,
};

/** Separación mínima entre troncos (m), según las dos especies. */
const SPACING: Record<TreeKind, number> = { pino: 4.4, eucalipto: 5, palmera: 3, arbusto: 1.6 };

/** Grilla para buscar vecinos rápido al repartir sin que se toquen. */
class SpatialHash {
  private cells = new Map<number, { x: number; z: number; r: number }[]>();
  constructor(private size: number) {}
  private key(ix: number, iz: number) {
    return (ix + 4096) * 8192 + (iz + 4096);
  }
  add(x: number, z: number, r: number) {
    const k = this.key(Math.floor(x / this.size), Math.floor(z / this.size));
    const list = this.cells.get(k);
    if (list) list.push({ x, z, r });
    else this.cells.set(k, [{ x, z, r }]);
  }
  free(x: number, z: number, r: number): boolean {
    const ix = Math.floor(x / this.size),
      iz = Math.floor(z / this.size);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const list = this.cells.get(this.key(ix + dx, iz + dz));
        if (!list) continue;
        for (const p of list)
          if ((p.x - x) ** 2 + (p.z - z) ** 2 < ((p.r + r) / 2) ** 2) return false;
      }
    return true;
  }
}

/** Densidad del bosque (0–1): bosquecillos cerrados, claros y un raleo hacia afuera. */
export function forestDensity(x: number, z: number): number {
  const d = clearingDistance(x, z),
    r = Math.hypot(x, z),
    edge = forestEdge(x, z);
  if (d < edge || r > LANDSCAPE.forestOuter + 12) return 0;
  const groves = smoothstep(0.3, 0.62, fbm(x * 0.024 + 9, z * 0.024 - 2, 4, 53));
  const atEdge = 0.45 + 0.55 * smoothstep(edge, edge + 12, d);
  const fade = 1 - smoothstep(LANDSCAPE.forestOuter - 50, LANDSCAPE.forestOuter + 12, r);
  return clamp((0.12 + 0.88 * groves) * atEdge * fade, 0, 1);
}

/** Especie del bosque en ese lugar: pinares con manchas de eucaliptos plantados. */
export function forestSpecies(x: number, z: number, roll: number): TreeKind {
  const stand = fbm(x * 0.017 + 40, z * 0.017 - 12, 3, 61);
  if (stand > 0.56) return roll < 0.86 ? "eucalipto" : "pino";
  return roll < 0.93 ? "pino" : "eucalipto";
}

/**
 * Reparte el bosque: árboles del borde del claro hacia afuera, más densos en los bosquecillos, sin superponerse y con
 * butiás sueltos en el pastizal. Devuelve `count` árboles del mismo bosque completo: con menos, se ralea sobre todo lejos
 * (los cercanos casi siempre quedan), así cada calidad muestra el mismo paisaje.
 */
export function scatterForest(count: number, seed = LANDSCAPE.seed): ForestTree[] {
  const all = fullForest(seed);
  if (count >= all.length) return all.map(({ priority: _p, ...t }) => t);
  return all
    .slice()
    .sort((a, b) => a.priority - b.priority)
    .slice(0, count)
    .map(({ priority: _p, ...t }) => t);
}

const forests = new Map<number, (ForestTree & { priority: number })[]>();
/** El bosque completo (siempre el mismo para una semilla). */
function fullForest(seed: number): (ForestTree & { priority: number })[] {
  const cached = forests.get(seed);
  if (cached) return cached;
  const rand = rng(seed);
  const hash = new SpatialHash(6);
  const out: (ForestTree & { priority: number })[] = [];
  const outer = LANDSCAPE.forestOuter + 12;
  const make = (kind: TreeKind, x: number, z: number, scale: number, priority: number) => {
    const dist = Math.hypot(x, z);
    out.push({
      kind,
      x,
      y: terrainHeight(x, z),
      z,
      rot: rand() * Math.PI * 2,
      scale,
      lean: rand() * rand() * 0.07,
      leanDir: rand() * Math.PI * 2,
      variant: Math.floor(rand() * SPECIES_VARIANTS[kind]),
      tint: rand() * 2 - 1,
      dist,
      priority,
    });
    hash.add(x, z, SPACING[kind] * scale);
  };
  // Butiás en el pastizal, entre el lote y el bosque: sueltos o en grupitos de dos o tres.
  for (let g = 0; g < 9; g++) {
    const a = rand() * Math.PI * 2,
      x0 = Math.cos(a),
      z0 = Math.sin(a);
    const edge = forestEdge(x0, z0);
    const along = LANDSCAPE.flat + 1 + rand() * Math.max(2, edge - LANDSCAPE.flat - 1);
    const n = rand() < 0.45 ? 1 : rand() < 0.7 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      // radio "de claro" → punto: se escala la dirección hasta esa distancia
      const dir = clearingDistance(x0, z0);
      const x = (x0 / dir) * along + (rand() - 0.5) * 5,
        z = (z0 / dir) * along + (rand() - 0.5) * 5;
      if (clearingDistance(x, z) < LANDSCAPE.flat + 0.5) continue;
      if (!hash.free(x, z, SPACING.palmera)) continue;
      make("palmera", x, z, 0.8 + rand() * 0.45, -1);
    }
  }
  // Bosque: dardos al azar sobre el anillo, aceptados según la densidad y si no pisan a otro.
  for (let i = 0; i < 24000; i++) {
    const a = rand() * Math.PI * 2,
      r = Math.sqrt(LANDSCAPE.flat ** 2 + rand() * (outer ** 2 - LANDSCAPE.flat ** 2));
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    const p = forestDensity(x, z);
    if (p <= 0 || rand() > p) continue;
    const kind = forestSpecies(x, z, rand());
    // uno de cada cuatro, un ejemplar joven (renuevo): llena el espacio entre el suelo y las copas altas
    const young = rand() < 0.26;
    const scale = young
      ? 0.42 + rand() * 0.22
      : kind === "eucalipto"
        ? 0.78 + rand() * 0.45
        : 0.72 + rand() * 0.5;
    if (!hash.free(x, z, SPACING[kind] * scale)) continue;
    make(kind, x, z, scale, rand() * (0.3 + 0.7 * smoothstep(LANDSCAPE.forestInner, outer, r)));
  }
  forests.set(seed, out);
  return out;
}

export type Shrub = {
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
  variant: number;
  tint: number;
  dist: number;
};

/** Arbustos: en el borde del bosque (donde llega más luz) y sueltos adentro, sin pisar troncos. */
export function scatterShrubs(
  count: number,
  trees: ForestTree[],
  seed = LANDSCAPE.seed + 7,
): Shrub[] {
  const rand = rng(seed);
  const hash = new SpatialHash(4);
  for (const t of trees) hash.add(t.x, t.z, 2.2);
  const out: Shrub[] = [];
  const outer = LANDSCAPE.forestOuter;
  for (let i = 0; i < count * 30 && out.length < count; i++) {
    const a = rand() * Math.PI * 2,
      r = Math.sqrt((LANDSCAPE.flat + 2) ** 2 + rand() * (outer ** 2 - (LANDSCAPE.flat + 2) ** 2));
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      d = clearingDistance(x, z),
      edge = forestEdge(x, z);
    if (d < LANDSCAPE.flat + 2) continue;
    const band = Math.exp(-(((d - edge) / 7) ** 2));
    const inside = d > edge ? 0.18 * (1 - smoothstep(100, outer, r)) : 0.06;
    const clump = smoothstep(0.4, 0.7, fbm(x * 0.06, z * 0.06, 3, 71));
    if (rand() > (band * 0.9 + inside) * (0.35 + 0.65 * clump)) continue;
    if (!hash.free(x, z, 2)) continue;
    hash.add(x, z, 2);
    out.push({
      x,
      y: terrainHeight(x, z),
      z,
      rot: rand() * Math.PI * 2,
      scale: 0.6 + rand() * 0.75,
      variant: Math.floor(rand() * SPECIES_VARIANTS.arbusto),
      tint: rand() * 2 - 1,
      dist: Math.hypot(x, z),
    });
  }
  return out;
}

/* --------------------------------------------------------------------------------------------- suelo */

/** Mapas del suelo: sombra de las copas (R), hojarasca del bosque (G) y pastizal alto (B), en una grilla de `size`². */
export type GroundMasks = { size: number; extent: number; data: Uint8Array };

/** Radio de copa aproximado de cada especie (m, para escala 1). */
export const CROWN_RADIUS: Record<TreeKind, number> = {
  pino: 3.6,
  eucalipto: 4.4,
  palmera: 2.6,
  arbusto: 1.1,
};

export function bakeGroundMasks(trees: ForestTree[], shrubs: Shrub[], size = 256): GroundMasks {
  const extent = LANDSCAPE.maskExtent,
    cell = (extent * 2) / size;
  const shade = new Float32Array(size * size);
  const splat = (x: number, z: number, radius: number, strength: number) => {
    const cx = (x + extent) / cell - 0.5,
      cz = (z + extent) / cell - 0.5,
      rc = radius / cell + 1;
    for (let j = Math.max(0, Math.floor(cz - rc)); j <= Math.min(size - 1, Math.ceil(cz + rc)); j++)
      for (
        let i = Math.max(0, Math.floor(cx - rc));
        i <= Math.min(size - 1, Math.ceil(cx + rc));
        i++
      ) {
        const q = (Math.hypot(i - cx, j - cz) * cell) / radius;
        if (q >= 1) continue;
        const k = (1 - q * q) ** 2 * strength,
          idx = j * size + i;
        shade[idx] = 1 - (1 - (shade[idx] ?? 0)) * (1 - k);
      }
  };
  for (const t of trees)
    splat(t.x, t.z, CROWN_RADIUS[t.kind] * t.scale * 1.15, t.kind === "palmera" ? 0.35 : 0.62);
  for (const s of shrubs) splat(s.x, s.z, CROWN_RADIUS.arbusto * s.scale * 1.4, 0.4);
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = -extent + (i + 0.5) * cell,
        z = -extent + (j + 0.5) * cell,
        d = clearingDistance(x, z),
        edge = forestEdge(x, z),
        idx = j * size + i;
      const s = shade[idx] ?? 0;
      const litter = Math.max(
        s * 1.15,
        smoothstep(edge - 3, edge + 9, d) * (0.55 + 0.45 * fbm(x * 0.05, z * 0.05, 3, 83)),
      );
      const meadow =
        smoothstep(LANDSCAPE.flat - 6, LANDSCAPE.flat + 4, d) *
        (1 - smoothstep(edge, edge + 10, d));
      data[idx * 4] = Math.round(clamp(s, 0, 1) * 255);
      data[idx * 4 + 1] = Math.round(clamp(litter, 0, 1) * 255);
      data[idx * 4 + 2] = Math.round(clamp(meadow, 0, 1) * 255);
      data[idx * 4 + 3] = 255;
    }
  return { size, extent, data };
}

/** Lee un canal (0 = sombra, 1 = hojarasca, 2 = pastizal) de los mapas del suelo, interpolado, de 0 a 1. */
export function sampleMask(m: GroundMasks, x: number, z: number, channel: 0 | 1 | 2): number {
  const cell = (m.extent * 2) / m.size;
  const fx = clamp((x + m.extent) / cell - 0.5, 0, m.size - 1),
    fz = clamp((z + m.extent) / cell - 0.5, 0, m.size - 1);
  const i0 = Math.floor(fx),
    j0 = Math.floor(fz),
    i1 = Math.min(m.size - 1, i0 + 1),
    j1 = Math.min(m.size - 1, j0 + 1),
    tx = fx - i0,
    tz = fz - j0;
  const v = (i: number, j: number) => (m.data[(j * m.size + i) * 4 + channel] ?? 0) / 255;
  return (
    (v(i0, j0) * (1 - tx) + v(i1, j0) * tx) * (1 - tz) +
    (v(i0, j1) * (1 - tx) + v(i1, j1) * tx) * tz
  );
}

/* --------------------------------------------------------------------------------------------- sotobosque */

export type PlantKind = "pasto" | "pasto-seco" | "helecho";
export type Plant = {
  kind: PlantKind;
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
  tint: number;
  dist: number;
};

/** Hasta dónde se dibujan pastos y helechos (más lejos no se distinguen y solo cuestan). */
export const UNDERGROWTH_RADIUS = 105;
/** Los pastos altos empiezan a esta distancia "de claro": el lote queda como césped. */
export const MEADOW_START = LOT_HALF - 6;

/**
 * Pastos altos (en matas, más densos hacia el borde del bosque y en los claros del bosque, algunos secos) y helechos (a
 * la sombra). Nunca dentro del lote.
 */
export function scatterUndergrowth(
  tufts: number,
  ferns: number,
  masks: GroundMasks,
  seed = LANDSCAPE.seed + 13,
): Plant[] {
  const rand = rng(seed);
  const out: Plant[] = [];
  const push = (kind: PlantKind, x: number, z: number, scale: number) =>
    out.push({
      kind,
      x,
      y: terrainHeight(x, z),
      z,
      rot: rand() * Math.PI * 2,
      scale,
      tint: rand() * 2 - 1,
      dist: Math.hypot(x, z),
    });
  const R = UNDERGROWTH_RADIUS;
  let placedTufts = 0,
    placedFerns = 0;
  for (let i = 0; i < (tufts + ferns) * 12 && (placedTufts < tufts || placedFerns < ferns); i++) {
    const a = rand() * Math.PI * 2,
      r = Math.sqrt(MEADOW_START ** 2 + rand() * (R ** 2 - MEADOW_START ** 2));
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      d = clearingDistance(x, z);
    if (d < MEADOW_START) continue;
    const shade = sampleMask(masks, x, z, 0),
      meadow = sampleMask(masks, x, z, 2);
    const clump = smoothstep(0.38, 0.68, fbm(x * 0.11, z * 0.11, 3, 97));
    const far = 1 - 0.55 * smoothstep(60, R, r);
    if (placedFerns < ferns && shade > 0.35 && rand() < shade * 0.5 * far) {
      push("helecho", x, z, 0.6 + rand() * 0.6);
      placedFerns++;
      continue;
    }
    if (placedTufts >= tufts) continue;
    const open = (1 - shade) * (0.25 + 0.75 * Math.max(meadow, 0.35));
    if (rand() > open * (0.25 + 0.75 * clump) * far) continue;
    const dry = fbm(x * 0.04 + 7, z * 0.04, 2, 101) > 0.6 ? 0.6 : 0.1;
    push(rand() < dry ? "pasto-seco" : "pasto", x, z, 0.55 + rand() * 0.7);
    placedTufts++;
  }
  return out;
}

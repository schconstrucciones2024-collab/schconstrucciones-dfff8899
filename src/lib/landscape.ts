import type { Pueblo } from "./pueblo";
import { deUna, type Tarea } from "./tandas";
import { LOT_HALF, type TreeKind } from "./vegetation";

/**
 * Paisaje del visor "Diseñá tu casa": relieve del terreno, bosque y sotobosque como funciones puras (se prueban sin WebGL
 * en `landscape.test.ts` y `biomas.test.ts`).
 *
 * La casa queda siempre en un lote plano y lo que hay alrededor depende del `Bioma`: acá está el claro entre lomas con pinos
 * y eucaliptos (`CLARO`, el que se ve de entrada) y el reparto de plantas que usan todos; la pradera, la costa y el monte
 * están en `biomas.ts`. Es ilustrativo: no representa un terreno, una ubicación ni una obra reales.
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

/* --------------------------------------------------------------------------------------------- biomas */

/** Las que se plantaron en los médanos de la costa (ver `landscape/arbolesDeCosta.ts`). */
export type EspecieDeCosta = "acacia" | "pinoCosta" | "eucaliptoCosta";
/** Lo que crece en el paisaje: las especies que se pueden plantar y las que solo aparecen alrededor. */
export type ForestKind = TreeKind | "nativo" | EspecieDeCosta;
export type BiomaId = "claro" | "pradera" | "costa" | "punta" | "monte";

/**
 * Pasto alto en un lugar: probabilidad de que haya una mata (0–1) y qué parte de las matas está seca (0–1). `costa`: en vez del pasto
 * de campo crecen los de la costa, y qué parte (0–1) es pasto dibujante y qué parte, césped; el resto es espartillo.
 */
export type GrassAt = {
  density: number;
  dry: number;
  costa?: { dibujante: number; cesped: number };
};

/**
 * El mar de un paisaje: su nivel respecto del lote (m) y cuántos metros mar adentro (positivo) o tierra adentro (negativo) queda cada
 * punto. Si la costa es casi derecha, `orilla` dice además a qué distancia `s` está en cada punto `t` (ver `enCosta`).
 */
export type CostaDelBioma = {
  nivel: number;
  afuera: (x: number, z: number) => number;
  orilla?: (t: number) => number;
  /** Con olas que se curvan y rompen según el fondo (ver `olas.ts`): la zona de piedra donde bate el mar, en `s` y `t`. */
  oleaje?: { s: readonly [number, number]; t: readonly [number, number] };
};

/** Todo lo que cambia de un paisaje a otro. Las distancias "de claro" son las de `clearingDistance`. */
export type Bioma = {
  id: BiomaId;
  seed: number;
  /** Altura de lo que se pisa (m): exactamente 0 en todo el lote, salvo que el paisaje tenga `relieveEnLote`. */
  height: (x: number, z: number) => number;
  /** Altura de la arena o la tierra sola, si además hay piedra (que dibuja `Granito.tsx`): −∞ donde no asoma ninguna. */
  tierra?: (x: number, z: number) => number;
  piedra?: (x: number, z: number) => number;
  /** El lote también tiene relieve: el terreno se aplana solo debajo de la casa (ver `apoyo.ts`). */
  relieveEnLote?: boolean;
  /** Las casas, los postes y las barcas del lugar, si los hay. */
  pueblo?: () => Pueblo;
  /** Hasta dónde se dibuja la sombra de lo que rodea a la casa (centro y medio lado del cuadrado, m). Sin esto, no proyecta. */
  sombraLejana?: { x: number; z: number; radio: number };
  /** Qué tan al medio de una calle queda cada lugar (ver `calleEn`), y lo mismo contando solo las asfaltadas. */
  calle?: (x: number, z: number) => number;
  asfalto?: (x: number, z: number) => number;
  /** Medio lado de la zona de los mapas del suelo (m), si no alcanza `LANDSCAPE.maskExtent`. */
  mapas?: number;
  /** Distancia "de claro" a la que empieza el bosque en la dirección de (x, z). */
  edge: (x: number, z: number) => number;
  /** Densidad de árboles (0–1) y especie en cada lugar. */
  density: (x: number, z: number) => number;
  species: (x: number, z: number, roll: number) => ForestKind;
  /** Desde qué distancia "de claro" puede haber árboles y hasta qué radio (m) se reparten. */
  inner: number;
  outer: number;
  /** Intentos del reparto: más, cuanto más grande el anillo. */
  darts: number;
  /** Grupos de butiás sueltos en el pastizal. */
  palmGroups: number;
  /** Butiás plantados en un lugar fijo: los de los jardines del pueblo. */
  palmas?: () => readonly { x: number; z: number; porte: number }[];
  /** Probabilidad de arbustos (0–1). */
  shrubs: (x: number, z: number) => number;
  /** Matas de pasto alto: desde qué distancia "de claro" y con qué densidad. */
  grassStart: number;
  grass: (x: number, z: number, shade: number, meadow: number) => GrassAt;
  /** Hojarasca bajo los árboles y pastizal, aparte de la sombra de las copas (0–1). */
  litter: (x: number, z: number) => number;
  meadow: (x: number, z: number) => number;
  /** A lo lejos, donde ya no se dibujan árboles sueltos (desde `start` m): qué parte del suelo es monte visto desde arriba. */
  far: (x: number, z: number) => { canopy: number; start: number };
  /** Cuánta vegetación lleva respecto de `LANDSCAPE_BUDGET`. */
  amount: { trees: number; shrubs: number; tufts: number; ferns: number };
  /** Hasta dónde van los árboles con todo el detalle, respecto de `LANDSCAPE_BUDGET`. */
  lod: number;
  /** El mar, si lo hay. */
  mar?: CostaDelBioma;
  /** De cara al mar los árboles quedan bajos y peinados: cuánto se achica cada uno, cuánto se inclina (rad) y hacia dónde (unitario). */
  viento?: (
    x: number,
    z: number,
  ) => { porte: number; inclina: number; hacia: { x: number; z: number } };
  /** Las matas de pasto crecen en manchones: cuántas lleva cada uno (de… a…) y en qué radio (m). Sin esto van sueltas. */
  matas?: { cuantas: readonly [number, number]; radio: number };
  /** Probabilidad de cortaderas (0–1): matas altas con penachos claros. */
  cortaderas?: (x: number, z: number) => number;
  /** Probabilidad de acacias (0–1): matorrales bajos y cerrados. */
  acacias?: (x: number, z: number) => number;
  /** Hasta dónde llegan los pastos (m); si no se dice, `UNDERGROWTH_RADIUS`. */
  pastoHasta?: number;
  /** Alrededor de qué punto, si no es el lote: donde se camina para un lado más que para el otro. */
  pastoCentro?: { x: number; z: number };
  /** Cuánta hojarasca deja un árbol a su sombra (si no se dice, 1,15). */
  hojarascaCopas?: number;
  /** Bochas sueltas (ver `rocas.ts`): densidad (0–1), cuántas respecto de `ROCAS_SUELTAS` y hasta dónde se reparten (m). */
  rocas?: { densidad: (x: number, z: number) => number; cuantas: number; hasta: number };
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
 * respaldo siguen en y = 0); el resto del relieve lo pone cada bioma.
 */
export const terrainHeight = (x: number, z: number, bioma: Bioma = CLARO): number =>
  bioma.height(x, z);

/** Claro: desde el lote el terreno solo sube, con lomas suaves alrededor, una subida general hacia afuera y cerros lejanos. */
function alturaClaro(x: number, z: number): number {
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
export function terrainNormal(
  x: number,
  z: number,
  e = 0.75,
  bioma: Bioma = CLARO,
): [number, number, number] {
  const hx = bioma.height(x + e, z) - bioma.height(x - e, z),
    hz = bioma.height(x, z + e) - bioma.height(x, z - e);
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
  kind: ForestKind;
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
export const SPECIES_VARIANTS: Record<ForestKind, number> = {
  pino: 5,
  eucalipto: 4,
  palmera: 3,
  arbusto: 3,
  nativo: 5,
  acacia: 6,
  pinoCosta: 6,
  eucaliptoCosta: 4,
};

/** Separación mínima entre troncos (m), según las dos especies. */
const SPACING: Record<ForestKind, number> = {
  pino: 4.4,
  eucalipto: 5,
  palmera: 3,
  arbusto: 1.6,
  nativo: 4.6,
  acacia: 3.1,
  pinoCosta: 4.4,
  eucaliptoCosta: 5,
};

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

/** El claro entre lomas con bosque de pinos y eucaliptos: el paisaje con el que se abre el visor. */
export const CLARO: Bioma = {
  id: "claro",
  seed: LANDSCAPE.seed,
  height: alturaClaro,
  edge: forestEdge,
  density: forestDensity,
  species: forestSpecies,
  inner: LANDSCAPE.flat,
  outer: LANDSCAPE.forestOuter + 12,
  darts: 24000,
  palmGroups: 9,
  shrubs: (x, z) => {
    const d = clearingDistance(x, z),
      edge = forestEdge(x, z);
    if (d < LANDSCAPE.flat + 2) return 0;
    const band = Math.exp(-(((d - edge) / 7) ** 2));
    const inside =
      d > edge ? 0.18 * (1 - smoothstep(100, LANDSCAPE.forestOuter, Math.hypot(x, z))) : 0.06;
    return (band * 0.9 + inside) * matorral(x, z);
  },
  grassStart: LOT_HALF - 6,
  grass: (x, z, shade, meadow) => ({
    density: (1 - shade) * (0.25 + 0.75 * Math.max(meadow, 0.35)),
    dry: fbm(x * 0.04 + 7, z * 0.04, 2, 101) > 0.6 ? 0.6 : 0.1,
  }),
  litter: (x, z) => {
    const edge = forestEdge(x, z);
    return (
      smoothstep(edge - 3, edge + 9, clearingDistance(x, z)) *
      (0.55 + 0.45 * fbm(x * 0.05, z * 0.05, 3, 83))
    );
  },
  meadow: (x, z) => {
    const d = clearingDistance(x, z),
      edge = forestEdge(x, z);
    return (
      smoothstep(LANDSCAPE.flat - 6, LANDSCAPE.flat + 4, d) * (1 - smoothstep(edge, edge + 10, d))
    );
  },
  far: () => ({ canopy: 1, start: LANDSCAPE.forestOuter }),
  amount: { trees: 1, shrubs: 1, tufts: 1, ferns: 1 },
  lod: 1,
};
/** Manchas de arbustos: no crecen parejos sino en matorrales. */
export function matorral(x: number, z: number): number {
  return 0.35 + 0.65 * smoothstep(0.4, 0.7, fbm(x * 0.06, z * 0.06, 3, 71));
}

/**
 * Reparte el bosque: árboles del borde del claro hacia afuera, más densos en los bosquecillos, sin superponerse y con
 * butiás sueltos en el pastizal. Devuelve `count` árboles del mismo bosque completo: con menos, se ralea sobre todo lejos
 * (los cercanos casi siempre quedan), así cada calidad muestra el mismo paisaje.
 */
export function scatterForest(count: number, bioma: Bioma = CLARO): ForestTree[] {
  const all = fullForest(bioma);
  if (count >= all.length) return all.map(({ priority: _p, ...t }) => t);
  return all
    .slice()
    .sort((a, b) => a.priority - b.priority)
    .slice(0, count)
    .map(({ priority: _p, ...t }) => t);
}

/** El viento del mar deja el árbol más bajo e inclinado tierra adentro. No gasta números al azar: el resto del reparto queda igual. */
function peinar(t: ForestTree, bioma: Bioma) {
  const v = bioma.viento?.(t.x, t.z);
  if (!v) return;
  t.scale *= v.porte;
  // una mata que llega al suelo no se vuelca: queda en cuña, más baja del lado del mar
  t.lean = t.kind === "acacia" ? v.inclina * 0.5 : t.lean + v.inclina;
  // `leanDir` se mide en el marco del árbol, que está girado `rot`
  t.leanDir = t.rot - Math.atan2(v.hacia.x, v.hacia.z) + (t.kind === "acacia" ? Math.PI : 0);
}

const forests = new Map<BiomaId, (ForestTree & { priority: number })[]>();
/** El bosque completo de un bioma (siempre el mismo). */
function fullForest(bioma: Bioma): (ForestTree & { priority: number })[] {
  const cached = forests.get(bioma.id);
  if (cached) return cached;
  const rand = rng(bioma.seed);
  const hash = new SpatialHash(6);
  const out: (ForestTree & { priority: number })[] = [];
  const { inner, outer } = bioma;
  const make = (kind: ForestKind, x: number, z: number, scale: number, priority: number) => {
    const dist = Math.hypot(x, z);
    out.push({
      kind,
      x,
      y: bioma.height(x, z),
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
    peinar(out[out.length - 1] as ForestTree, bioma);
    hash.add(x, z, SPACING[kind] * scale);
  };
  // Butiás en el pastizal, entre el lote y el bosque: sueltos o en grupitos de dos o tres.
  for (let g = 0; g < bioma.palmGroups; g++) {
    const a = rand() * Math.PI * 2,
      x0 = Math.cos(a),
      z0 = Math.sin(a);
    const edge = bioma.edge(x0, z0);
    const along = LANDSCAPE.flat + 1 + rand() * Math.max(2, edge - LANDSCAPE.flat - 1);
    const n = rand() < 0.45 ? 1 : rand() < 0.7 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      // radio "de claro" → punto: se escala la dirección hasta esa distancia
      const dir = clearingDistance(x0, z0);
      const x = (x0 / dir) * along + (rand() - 0.5) * 5,
        z = (z0 / dir) * along + (rand() - 0.5) * 5;
      if (clearingDistance(x, z) < LANDSCAPE.flat + 0.5) continue;
      if (!hash.free(x, z, SPACING.palmera) || bioma.meadow(x, z) <= 0) continue;
      make("palmera", x, z, 0.8 + rand() * 0.45, -1);
    }
  }
  for (const p of bioma.palmas?.() ?? []) make("palmera", p.x, p.z, p.porte, -1);
  // Bosque: dardos al azar sobre el anillo, aceptados según la densidad y si no pisan a otro.
  for (let i = 0; i < bioma.darts; i++) {
    const a = rand() * Math.PI * 2,
      r = Math.sqrt(inner ** 2 + rand() * (outer ** 2 - inner ** 2));
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    const p = bioma.density(x, z);
    if (p <= 0 || rand() > p) continue;
    const kind = bioma.species(x, z, rand());
    // uno de cada cuatro, un ejemplar joven (renuevo): llena el espacio entre el suelo y las copas altas
    const young = rand() < 0.26;
    const scale = young
      ? 0.42 + rand() * 0.22
      : kind === "eucalipto"
        ? 0.78 + rand() * 0.45
        : 0.72 + rand() * 0.5;
    if (!hash.free(x, z, SPACING[kind] * scale)) continue;
    make(kind, x, z, scale, rand() * (0.3 + 0.7 * smoothstep(inner + 6, outer, r)));
  }
  // Acacias: matorrales de matas que se tocan, cada una de su porte.
  if (bioma.acacias)
    for (let i = 0; i < bioma.darts; i++) {
      const a = rand() * Math.PI * 2,
        r = Math.sqrt(inner ** 2 + rand() * (outer ** 2 - inner ** 2)),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      if (rand() > bioma.acacias(x, z)) continue;
      const scale = 0.5 + rand() * rand() * 1.1;
      if (!hash.free(x, z, SPACING.acacia * scale)) continue;
      make("acacia", x, z, scale, rand() * (0.3 + 0.7 * smoothstep(inner + 6, outer, r)));
    }
  forests.set(bioma.id, out);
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
export function scatterShrubs(count: number, trees: ForestTree[], bioma: Bioma = CLARO): Shrub[] {
  const rand = rng(bioma.seed + 7);
  const hash = new SpatialHash(4);
  for (const t of trees) hash.add(t.x, t.z, 2.2);
  const out: Shrub[] = [];
  const inner = bioma.inner + 2,
    outer = bioma.outer - 12;
  for (let i = 0; i < count * 30 && out.length < count; i++) {
    const a = rand() * Math.PI * 2,
      r = Math.sqrt(inner ** 2 + rand() * (outer ** 2 - inner ** 2));
    const x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    const p = bioma.shrubs(x, z);
    if (p <= 0 || rand() > p) continue;
    if (!hash.free(x, z, 2)) continue;
    hash.add(x, z, 2);
    out.push({
      x,
      y: bioma.height(x, z),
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

/**
 * Mapas del suelo: sombra de las copas (R), hojarasca del bosque (G), pastizal alto (B) y calles (A), en una grilla de `size`². Donde hay calles
 * no hay hojarasca: G dice cuáles son de asfalto.
 */
export type GroundMasks = { size: number; extent: number; data: Uint8Array };

/** Radio de copa aproximado de cada especie (m, para escala 1). */
export const CROWN_RADIUS: Record<ForestKind, number> = {
  pino: 3.6,
  eucalipto: 4.4,
  palmera: 2.6,
  arbusto: 1.1,
  nativo: 3.7,
  acacia: 2.5,
  pinoCosta: 3.6,
  eucaliptoCosta: 3.9,
};

/** Lo que además de las plantas da sombra al suelo: el pie de una roca. */
export type SombraDePie = { x: number; z: number; radio: number; fuerza: number };

export const bakeGroundMasks = (...args: Parameters<typeof hornearMapas>): GroundMasks =>
  deUna(hornearMapas(...args));
/** Los mapas del suelo, en tandas. */
export function* hornearMapas(
  trees: ForestTree[],
  shrubs: Shrub[],
  size = 256,
  bioma: Bioma = CLARO,
  pies: readonly SombraDePie[] = [],
): Tarea<GroundMasks> {
  const extent = bioma.mapas ?? LANDSCAPE.maskExtent,
    cell = (extent * 2) / size,
    /** A esta distancia alcanza con mirar el pastizal celda por medio: nadie camina por ahí. */
    lejos = bioma.mapas ? LANDSCAPE.maskExtent * 0.8 : Infinity;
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
  for (const p of pies) splat(p.x, p.z, p.radio, p.fuerza);
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    if (j % 8 === 7) yield;
    for (let i = 0; i < size; i++) {
      const x = -extent + (i + 0.5) * cell,
        z = -extent + (j + 0.5) * cell,
        idx = j * size + i;
      const s = shade[idx] ?? 0;
      const litter = Math.max(s * (bioma.hojarascaCopas ?? 1.15), bioma.litter(x, z));
      data[idx * 4] = Math.round(clamp(s, 0, 1) * 255);
      data[idx * 4 + 1] = Math.round(clamp(bioma.asfalto?.(x, z) ?? litter, 0, 1) * 255);
      data[idx * 4 + 2] =
        (i | j) & 1 && Math.max(Math.abs(x), Math.abs(z)) > lejos
          ? (data[((j & ~1) * size + (i & ~1)) * 4 + 2] as number)
          : Math.round(clamp(bioma.meadow(x, z), 0, 1) * 255);
      data[idx * 4 + 3] = bioma.calle ? Math.round(clamp(bioma.calle(x, z), 0, 1) * 255) : 0;
    }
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

export type PlantKind =
  | "pasto"
  | "pasto-seco"
  | "helecho"
  | "cortadera"
  | "dibujante"
  | "espartillo"
  | "espartilloSeco"
  | "cesped";
/** Cómo crecen los pastos de la costa: cuántas matas lleva cada manchón, en qué radio (m) y cuánto se achican hacia el borde. */
const MANCHONES = {
  dibujante: { cuantas: [3, 9], radio: 1.6, achica: 0.3 },
  espartillo: { cuantas: [1, 5], radio: 1.4, achica: 0.55 },
  cesped: { cuantas: [6, 16], radio: 1.5, achica: 0.2 },
} as const;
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

/** Cortaderas que se dibujan según la calidad. */
export const CORTADERAS: Record<LandscapeLevel, number> = { economico: 22, alto: 44, ultra: 60 };
/** Reparte las cortaderas de un bioma, sueltas o de a dos o tres, sin pisar árboles ni arbustos. Con menos cantidad quedan las primeras. */
export function scatterCortaderas(
  count: number,
  trees: ForestTree[],
  shrubs: Shrub[],
  bioma: Bioma,
): Plant[] {
  const { cortaderas } = bioma;
  if (!cortaderas) return [];
  const rand = rng(bioma.seed + 17),
    hash = new SpatialHash(4),
    out: Plant[] = [];
  for (const t of trees) hash.add(t.x, t.z, 2.6);
  for (const s of shrubs) hash.add(s.x, s.z, 2.6);
  const inner = LANDSCAPE.flat + 1,
    outer = 118;
  for (let i = 0; i < count * 120 && out.length < count; i++) {
    const a = rand() * Math.PI * 2,
      r = Math.sqrt(inner ** 2 + rand() * (outer ** 2 - inner ** 2)),
      x0 = Math.cos(a) * r,
      z0 = Math.sin(a) * r,
      juntas = 1 + Math.floor(rand() * 2.6);
    if (rand() > cortaderas(x0, z0)) continue;
    for (let k = 0; k < juntas && out.length < count; k++) {
      const x = x0 + (k ? (rand() - 0.5) * 5 : 0),
        z = z0 + (k ? (rand() - 0.5) * 5 : 0),
        scale = 0.68 + rand() * 0.5,
        rot = rand() * Math.PI * 2,
        tint = rand() * 2 - 1;
      if (clearingDistance(x, z) < inner || !cortaderas(x, z) || !hash.free(x, z, 2.2)) continue;
      hash.add(x, z, 2.2);
      out.push({
        kind: "cortadera",
        x,
        y: bioma.height(x, z),
        z,
        rot,
        scale,
        tint,
        dist: Math.hypot(x, z),
      });
    }
  }
  return out;
}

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
  bioma: Bioma = CLARO,
): Plant[] {
  const rand = rng(bioma.seed + 13);
  const out: Plant[] = [];
  const push = (kind: PlantKind, x: number, z: number, scale: number) =>
    out.push({
      kind,
      x,
      y: bioma.height(x, z),
      z,
      rot: rand() * Math.PI * 2,
      scale,
      tint: rand() * 2 - 1,
      dist: Math.hypot(x, z),
    });
  const R = bioma.pastoHasta ?? UNDERGROWTH_RADIUS,
    centro = bioma.pastoCentro ?? { x: 0, z: 0 },
    start = bioma.grassStart;
  let placedTufts = 0,
    placedFerns = 0;
  for (let i = 0; i < (tufts + ferns) * 12 && (placedTufts < tufts || placedFerns < ferns); i++) {
    const a = rand() * Math.PI * 2,
      r = Math.sqrt(start ** 2 + rand() * (R ** 2 - start ** 2));
    const x = centro.x + Math.cos(a) * r,
      z = centro.z + Math.sin(a) * r;
    if (clearingDistance(x, z) < start) continue;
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
    const { density, dry, costa } = bioma.grass(x, z, shade, meadow);
    if (rand() > density * (0.25 + 0.75 * clump) * far) continue;
    if (costa) {
      const cual = rand(),
        tipo =
          cual < costa.dibujante
            ? "dibujante"
            : cual < costa.dibujante + costa.cesped
              ? "cesped"
              : "espartillo",
        { cuantas, radio, achica } = MANCHONES[tipo],
        n = Math.round(cuantas[0] + (cuantas[1] - cuantas[0]) * rand()),
        grande = 0.72 + rand() * 0.56;
      for (let k = 0; k < n && placedTufts < tufts; k++) {
        const g = rand() * Math.PI * 2,
          lejos = k === 0 ? 0 : Math.sqrt(rand()),
          px = x + Math.cos(g) * lejos * radio,
          pz = z + Math.sin(g) * lejos * radio;
        if (clearingDistance(px, pz) < start || bioma.grass(px, pz, shade, meadow).density <= 0.02)
          continue;
        push(
          tipo === "espartillo" && rand() < dry ? "espartilloSeco" : tipo,
          px,
          pz,
          grande * (1 - achica * lejos) * (0.78 + rand() * 0.44),
        );
        placedTufts++;
      }
      continue;
    }
    if (bioma.matas) {
      // Un manchón: la mata más grande al medio y otras cada vez más chicas alrededor.
      const { cuantas, radio } = bioma.matas,
        n = Math.round(cuantas[0] + (cuantas[1] - cuantas[0]) * rand() * (0.35 + 0.65 * density)),
        grande = 0.75 + rand() * 0.5;
      for (let k = 0; k < n && placedTufts < tufts; k++) {
        const g = rand() * Math.PI * 2,
          lejos = k === 0 ? 0 : Math.sqrt(rand()),
          px = x + Math.cos(g) * lejos * radio * grande,
          pz = z + Math.sin(g) * lejos * radio * grande;
        if (clearingDistance(px, pz) < start) continue;
        push(
          rand() < dry ? "pasto-seco" : "pasto",
          px,
          pz,
          grande * (1 - 0.6 * lejos) * (0.75 + rand() * 0.4),
        );
        placedTufts++;
      }
      continue;
    }
    push(rand() < dry ? "pasto-seco" : "pasto", x, z, 0.55 + rand() * 0.7);
    placedTufts++;
  }
  return out;
}

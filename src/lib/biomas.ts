import {
  CLARO,
  LANDSCAPE,
  clamp,
  clearingDistance,
  fbm,
  matorral,
  smoothstep,
  type Bioma,
  type BiomaId,
} from "./landscape";

/**
 * Los otros paisajes del visor, además del claro entre lomas (`CLARO`, en `landscape.ts`): pradera, costa y monte. Cada uno
 * dice cómo es su relieve, dónde crecen árboles, arbustos y pastos y qué cubre el suelo; el reparto de plantas es el mismo
 * para todos. Son funciones puras: las usan la malla del terreno, la cámara (que no atraviesa las lomas), el paseo a pie y
 * las pruebas.
 *
 * Son ilustrativos: no representan un terreno, una playa ni un lugar reales.
 */

/** 1 fuera del lote, 0 adentro, con una transición de `ancho` metros: el lote queda siempre plano. */
const fueraDelLote = (x: number, z: number, ancho: number) =>
  smoothstep(LANDSCAPE.flat, LANDSCAPE.flat + ancho, clearingDistance(x, z));

/** Lo que asoma de `v` por encima de cero, con el arranque redondeado: una loma sale del llano sin quiebre. */
const loma = (v: number, suave = 0.05) => (v + Math.sqrt(v * v + suave * suave)) / 2;

/* --------------------------------------------------------------------------------------------- pradera */

/** Campo abierto: cuchillas largas y bajas, montes de abrigo a lo lejos y algún árbol suelto. */
function alturaPradera(x: number, z: number): number {
  const k = fueraDelLote(x, z, 46);
  if (k === 0) return 0;
  const r = Math.hypot(x, z),
    lomas = loma(fbm(x * 0.0068 + 11, z * 0.0068 - 4, 3, 111) - 0.36) * 17,
    cuchillas =
      smoothstep(150, 560, r) * Math.pow(fbm(x * 0.0027 - 3, z * 0.0027 + 8, 3, 123), 1.4) * 62,
    fino = (fbm(x * 0.07, z * 0.07, 3, 131) - 0.5) * 0.45;
  return Math.max(0, k * (lomas + cuchillas + fino + Math.max(0, r - 80) * 0.01));
}
/** Montes de abrigo: manchas cerradas y separadas. */
const abrigo = (x: number, z: number) =>
  smoothstep(0.6, 0.67, fbm(x * 0.0118 + 21, z * 0.0118 - 6, 3, 153));

const PRADERA: Bioma = {
  id: "pradera",
  seed: LANDSCAPE.seed + 1000,
  height: alturaPradera,
  edge: () => 72,
  density: (x, z) => {
    const r = Math.hypot(x, z),
      d = clearingDistance(x, z);
    if (d < 50) return 0;
    // Los montes, desde los 80 m; más cerca, solo ejemplares aislados.
    const monte = abrigo(x, z) * smoothstep(74, 92, d);
    return clamp((0.006 + 0.9 * monte) * (1 - smoothstep(235, 270, r)), 0, 1);
  },
  species: (x, z, roll) => {
    if (abrigo(x, z) < 0.25) return roll < 0.62 ? "nativo" : "palmera";
    return fbm(x * 0.009 - 5, z * 0.009, 2, 161) > 0.5
      ? roll < 0.94
        ? "eucalipto"
        : "nativo"
      : roll < 0.8
        ? "nativo"
        : "pino";
  },
  inner: LANDSCAPE.flat,
  outer: 270,
  darts: 42000,
  palmGroups: 12,
  shrubs: (x, z) => {
    const d = clearingDistance(x, z);
    if (d < LANDSCAPE.flat + 3) return 0;
    return (
      (0.05 + 0.5 * smoothstep(0.52, 0.62, fbm(x * 0.0118 + 21, z * 0.0118 - 6, 3, 153))) *
      matorral(x, z)
    );
  },
  grassStart: 27,
  grass: (x, z, shade) => {
    // Pasto alto en manchones, con lomos más secos.
    const seco = fbm(x * 0.02 + 7, z * 0.02 - 3, 3, 171);
    return {
      density:
        (1 - 0.8 * shade) * (0.35 + 0.65 * smoothstep(0.36, 0.6, fbm(x * 0.05, z * 0.05, 3, 173))),
      dry: smoothstep(0.42, 0.66, seco) * 0.75 + 0.06,
    };
  },
  litter: () => 0,
  meadow: (x, z) =>
    smoothstep(26, 44, clearingDistance(x, z)) *
    (0.55 + 0.45 * fbm(x * 0.03 + 3, z * 0.03, 3, 177)),
  far: (x, z) => ({ canopy: 0.95 * abrigo(x, z), start: 245 }),
  amount: { trees: 0.95, shrubs: 0.4, tufts: 2.6, ferns: 0 },
  lod: 1,
};

/* --------------------------------------------------------------------------------------------- costa */

/** Hacia dónde queda el mar (unitario): al fondo de la vista de entrada, un poco a la derecha. */
export const RUMBO_MAR = { x: 0.342, z: -0.9397 } as const;
/** Nivel del mar respecto del lote (m). */
export const NIVEL_MAR = -2.4;
/** Ancho de la playa entre el pie del médano y el agua (m). */
const PLAYA = 36;

/** Coordenadas de la costa: `s`, distancia hacia el mar, y `t`, a lo largo de la orilla. */
export const enCosta = (x: number, z: number) => ({
  s: x * RUMBO_MAR.x + z * RUMBO_MAR.z,
  t: -x * RUMBO_MAR.z + z * RUMBO_MAR.x,
});
/** Punto del terreno que está en (`s`, `t`). */
export const desdeCosta = (s: number, t: number) => ({
  x: s * RUMBO_MAR.x - t * RUMBO_MAR.z,
  z: s * RUMBO_MAR.z + t * RUMBO_MAR.x,
});
/** Dónde está la orilla (distancia `s`) a lo largo de la costa: ondas suaves y, hacia un lado, una punta que cierra la bahía. */
export function orilla(t: number): number {
  return (
    98 +
    6 * Math.sin(t * 0.012 + 0.8) +
    8 * (fbm(t * 0.017 + 3, 1.5, 2, 207) - 0.5) +
    185 * smoothstep(-240, -800, t) +
    70 * smoothstep(320, 900, t)
  );
}
/** Metros mar adentro (positivo) o tierra adentro (negativo). */
export function marAdentro(x: number, z: number): number {
  const { s, t } = enCosta(x, z);
  return s - orilla(t);
}
/** Cuánto médano hay en un lugar (0–1): un cordón a lo largo de la playa y otro más bajo detrás. */
function medano(x: number, z: number): number {
  const { s, t } = enCosta(x, z),
    off = s - orilla(t),
    cordon =
      Math.exp(-(((off + 43) / 9.5) ** 2)) *
      (0.2 + 0.8 * smoothstep(0.36, 0.7, fbm(t * 0.034, 2.2, 3, 211))),
    // Un abra en el cordón, para que desde la casa se vea el agua.
    abra = 1 - 0.75 * Math.exp(-(((t + 9) / 15) ** 2)),
    segundo =
      Math.exp(-(((off + 64) / 10) ** 2)) *
      0.5 *
      smoothstep(0.42, 0.72, fbm(x * 0.045, z * 0.045, 3, 213));
  return cordon * abra + segundo;
}
/** Médanos, playa que baja al mar y, tierra adentro, lomas fijadas con pinos. */
function alturaCosta(x: number, z: number): number {
  const { t } = enCosta(x, z),
    off = marAdentro(x, z),
    playa =
      NIVEL_MAR * Math.pow(clamp((off + PLAYA) / PLAYA, 0, 1), 1.25) - Math.max(0, off) * 0.083,
    k = fueraDelLote(x, z, 15);
  if (k === 0) return Math.max(playa, -16);
  const m = medano(x, z),
    r = Math.hypot(x, z),
    adentro = 1 - smoothstep(-104, -62, off),
    lomas =
      adentro *
      (loma(fbm(x * 0.0125 - 4, z * 0.0125 + 2, 4, 217) - 0.36) * 12 +
        Math.max(0, r - 90) * 0.012 +
        smoothstep(200, 520, r) * fbm(x * 0.005 + 2, z * 0.005 - 6, 3, 223) * 16),
    punta = 8 * smoothstep(-300, -680, t) * (1 - smoothstep(-130, -26, off)),
    // Arena suelta: ondas y montículos en los médanos; la playa queda lisa.
    fino = (fbm(x * 0.13, z * 0.13, 3, 229) - 0.5) * (0.9 * m + 0.25 * adentro);
  return Math.max(-16, playa + k * (2.5 * m + lomas + punta + fino));
}

const COSTA: Bioma = {
  id: "costa",
  seed: LANDSCAPE.seed + 2000,
  height: alturaCosta,
  edge: (x, z) =>
    clamp(50 + (fbm(x * 0.03 + 5, z * 0.03, 2, 241) - 0.5) * 22, LANDSCAPE.flat + 4, 64),
  density: (x, z) => {
    const d = clearingDistance(x, z),
      r = Math.hypot(x, z);
    if (d < COSTA.edge(x, z)) return 0;
    const tierra = 1 - smoothstep(-112, -80, marAdentro(x, z)),
      pinar = smoothstep(0.36, 0.6, fbm(x * 0.021 - 3, z * 0.021 + 7, 4, 251));
    return clamp((0.04 + 0.96 * pinar) * tierra * (1 - smoothstep(180, 250, r)), 0, 1);
  },
  species: (_x, _z, roll) => (roll < 0.86 ? "pino" : roll < 0.97 ? "nativo" : "palmera"),
  inner: LANDSCAPE.flat,
  outer: 250,
  darts: 30000,
  palmGroups: 5,
  shrubs: (x, z) => {
    if (clearingDistance(x, z) < LANDSCAPE.flat + 2) return 0;
    const off = marAdentro(x, z);
    return (
      (1 - smoothstep(-70, -52, off)) *
      (0.1 + 0.4 * Math.exp(-(((off + 78) / 16) ** 2))) *
      matorral(x, z)
    );
  },
  grassStart: 30,
  grass: (x, z, shade) => {
    // Pasto de médano: tupido en el cordón y su lomo, ralo hacia el lote, nada en la playa.
    const off = marAdentro(x, z),
      m = Math.min(1, medano(x, z) * 1.6),
      seco = 1 - smoothstep(-27, -19, off);
    return { density: seco * (0.07 + 0.93 * m) * (1 - 0.6 * shade), dry: 0.42 + 0.35 * m };
  },
  litter: (x, z) =>
    (1 - smoothstep(-104, -76, marAdentro(x, z))) *
    smoothstep(LANDSCAPE.flat, LANDSCAPE.flat + 16, clearingDistance(x, z)) *
    (0.25 + 0.5 * fbm(x * 0.05, z * 0.05, 3, 263)),
  meadow: (x, z) => 0.7 * Math.min(1, medano(x, z)),
  far: (x, z) => ({
    canopy:
      (1 - smoothstep(-128, -88, marAdentro(x, z))) *
      (0.45 + 0.55 * smoothstep(0.36, 0.6, fbm(x * 0.021 - 3, z * 0.021 + 7, 4, 251))),
    start: 205,
  }),
  amount: { trees: 0.62, shrubs: 0.45, tufts: 1.15, ferns: 0 },
  lod: 0.9,
};

/* --------------------------------------------------------------------------------------------- monte */

/** Monte cerrado: el mismo relieve suave, con los árboles bien cerca de la casa. */
function alturaMonte(x: number, z: number): number {
  const k = fueraDelLote(x, z, 30);
  if (k === 0) return 0;
  const r = Math.hypot(x, z),
    lomas = loma(fbm(x * 0.012 - 8, z * 0.012 + 3, 4, 311) - 0.34) * 12,
    lejos = smoothstep(150, 400, r) * Math.pow(fbm(x * 0.0045 + 4, z * 0.0045, 4, 323), 1.5) * 60,
    fino = (fbm(x * 0.09, z * 0.09, 3, 331) - 0.5) * 0.9;
  return Math.max(0, k * (lomas + lejos + fino + Math.max(0, r - 50) * 0.03));
}
/** Borde del claro: entre 19 y 29 m del centro, con entrantes y salientes. */
function bordeMonte(x: number, z: number): number {
  const a = Math.atan2(z, x);
  return clamp(
    23.5 + (fbm(Math.cos(a) * 2.6 - 4, Math.sin(a) * 2.6 + 7, 3, 341) - 0.5) * 20,
    19,
    29,
  );
}

const MONTE: Bioma = {
  id: "monte",
  seed: LANDSCAPE.seed + 3000,
  height: alturaMonte,
  edge: bordeMonte,
  density: (x, z) => {
    const d = clearingDistance(x, z),
      edge = bordeMonte(x, z);
    if (d < edge) return 0;
    const cerrado = smoothstep(0.28, 0.55, fbm(x * 0.03 + 2, z * 0.03 - 9, 4, 353));
    return clamp((0.4 + 0.6 * cerrado) * (1 - smoothstep(105, 150, Math.hypot(x, z))), 0, 1);
  },
  species: (x, z, roll) => {
    // Al borde del claro, árboles nativos de copa baja; adentro asoman eucaliptos y pinos altos.
    const borde = clearingDistance(x, z) < bordeMonte(x, z) + 7,
      rodal = fbm(x * 0.022 + 30, z * 0.022 - 5, 3, 361);
    if (roll < (borde ? 0.72 : 0.5)) return "nativo";
    return rodal > 0.5 ? "eucalipto" : "pino";
  },
  inner: 18,
  outer: 150,
  darts: 26000,
  palmGroups: 0,
  shrubs: (x, z) => {
    const d = clearingDistance(x, z),
      edge = bordeMonte(x, z);
    if (d < edge - 3) return 0;
    return (0.75 * Math.exp(-(((d - edge) / 5) ** 2)) + 0.22) * matorral(x, z);
  },
  grassStart: 11,
  grass: (x, z, shade) => {
    const d = clearingDistance(x, z),
      claro = 1 - smoothstep(bordeMonte(x, z) - 2, bordeMonte(x, z) + 10, d);
    return {
      density: (1 - 0.75 * shade) * (0.16 + 0.55 * claro * smoothstep(11, 20, d)),
      dry: 0.12,
    };
  },
  litter: (x, z) => {
    const edge = bordeMonte(x, z);
    return (
      smoothstep(edge - 4, edge + 7, clearingDistance(x, z)) *
      (0.5 + 0.5 * fbm(x * 0.06, z * 0.06, 3, 373))
    );
  },
  meadow: () => 0,
  far: () => ({ canopy: 1, start: 122 }),
  amount: { trees: 0.85, shrubs: 1.3, tufts: 0.8, ferns: 2.4 },
  lod: 0.62,
};

export const BIOMAS: Record<BiomaId, Bioma> = {
  claro: CLARO,
  pradera: PRADERA,
  costa: COSTA,
  monte: MONTE,
};

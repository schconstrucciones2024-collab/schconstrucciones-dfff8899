import { RUMBO_MAR, desdeCosta, enCosta, fueraDelLote, loma, marAdentro } from "./costa";
import {
  LANDSCAPE,
  clamp,
  clearingDistance,
  fbm,
  matorral,
  smoothstep,
  type Bioma,
  type CostaDelBioma,
  type Macizo,
} from "./landscape";

/**
 * Punta de rocas: una punta de granito que entra en el mar, una playa curva al costado, médanos bajos con pasto y, tierra adentro,
 * monte bajo peinado por el viento. Toma el carácter del paisaje de Punta del Diablo (Rocha), pero el relieve es inventado: no
 * copia ni ubica un lugar real.
 */

const MIX = (a: number, b: number, k: number) => a + (b - a) * k;

/** Nivel del mar respecto del lote (m). */
const NIVEL = -3.2;
/** A lo largo de la costa, dónde está el eje de la punta y su medio ancho (m). */
const EJE = -60,
  ANCHO = 21;
/** Cuánto entra la punta en el mar, en cada lugar de la costa (0–1). */
const entrada = (t: number) => Math.exp(-(((t - EJE) / ANCHO) ** 2));

/** La orilla: una ensenada a la derecha de la punta, que cierra lejos, y otra playa a la izquierda. */
export function orillaPunta(t: number): number {
  return (
    77 +
    36 * entrada(t) +
    3.5 * Math.sin(t * 0.021 + 1.2) +
    6 * (fbm(t * 0.019 + 8, 3.5, 2, 407) - 0.5) +
    150 * smoothstep(120, 620, t) +
    190 * smoothstep(-190, -620, t)
  );
}
const MAR: CostaDelBioma = { nivel: NIVEL, orilla: orillaPunta };

/* ------------------------------------------------------------------------------------------------ rocas */

const enPunta = (s: number, t: number, r: number, pieza: Macizo["pieza"], rot: number): Macizo => ({
  ...desdeCosta(s, t),
  r,
  pieza,
  rot,
});

/** Los macizos, puestos a mano: el lomo de la punta, los que rompen las olas adelante y algunos sueltos hacia la playa y el lote. */
const MACIZOS: readonly Macizo[] = [
  // el lomo de la punta, del pie a la puntera
  enPunta(56, -66, 6.5, "restinga", 0.6),
  enPunta(60, -53, 7, "restinga", 3.9),
  enPunta(67, -61, 8, "punta", 2.1),
  enPunta(69, -73, 7.5, "restinga", 4.2),
  enPunta(73, -50, 7.5, "restinga", 5.4),
  enPunta(79, -64, 9.5, "punta", 0.2),
  enPunta(83, -53, 8, "restinga", 2.8),
  enPunta(86, -75, 7.5, "restinga", 1.4),
  enPunta(90, -46, 6.5, "restinga", 3.3),
  enPunta(92, -61, 9, "punta", 5.1),
  enPunta(98, -71, 7, "restinga", 0.5),
  enPunta(101, -52, 7.5, "restinga", 4.4),
  enPunta(105, -62, 7.5, "punta", 3.0),
  enPunta(114, -55, 6.5, "restinga", 2.5),
  enPunta(115, -66, 5.5, "punta", 3.8),
  // rompientes adelante y al costado
  enPunta(126, -58, 4.6, "restinga", 0.9),
  enPunta(119, -78, 4.2, "punta", 1.9),
  enPunta(103, -37, 4.2, "punta", 4.6),
  enPunta(88, -34, 5.4, "restinga", 5.6),
  enPunta(79, -86, 4.8, "restinga", 2.2),
  // los costados de la punta, que son los que se ven desde la playa
  enPunta(59, -44, 4.6, "restinga", 2.6),
  enPunta(68, -42, 5.8, "punta", 1.2),
  enPunta(77, -42, 6.2, "restinga", 0.1),
  enPunta(85, -44, 5.6, "punta", 5.9),
  enPunta(97, -43, 6, "restinga", 2.0),
  enPunta(108, -46, 5.4, "punta", 4.1),
  enPunta(64, -79, 5, "restinga", 1.7),
  enPunta(75, -80, 5.6, "punta", 3.4),
  enPunta(95, -80, 5.2, "restinga", 5.2),
  // hacia la playa y el lote
  enPunta(76, 47, 4.4, "restinga", 2.9),
  enPunta(83, 57, 3.2, "punta", 0.4),
  enPunta(49, -38, 3.8, "restinga", 1.1),
  { x: -47, z: -24, r: 4.2, pieza: "punta", rot: 3.1 },
  { x: -52, z: -31, r: 3, pieza: "restinga", rot: 0.7 },
  { x: 49, z: -17, r: 2.6, pieza: "restinga", rot: 5 },
];
const cercaDeMacizo = (x: number, z: number) => {
  let k = 0;
  for (const m of MACIZOS) {
    const q = Math.hypot(x - m.x, z - m.z) / m.r;
    if (q < 2.4) k = Math.max(k, 1 - smoothstep(0.9, 2.4, q));
  }
  return k;
};

/** Al pie mismo de un macizo (0–1). */
const pieDeMacizo = (x: number, z: number) => {
  let k = 0;
  for (const m of MACIZOS)
    k = Math.max(k, 1 - smoothstep(0.8, 1.35, Math.hypot(x - m.x, z - m.z) / m.r));
  return k;
};

/** Cuánto de roca tiene el suelo (0–1): la puntera, donde las olas se llevaron la arena, y el pie de los macizos. */
export function rocaEn(x: number, z: number): number {
  const { s, t } = enCosta(x, z),
    borde = 0.5 * (fbm(x * 0.05 + 3, z * 0.05 - 8, 3, 419) - 0.5);
  return clamp(
    Math.max(
      smoothstep(0.2, 0.5, entrada(t) + borde) * smoothstep(66, 88, s + 22 * borde),
      0.9 * smoothstep(0.3, 0.75, pieDeMacizo(x, z) + 0.7 * borde),
    ),
    0,
    1,
  );
}

/* ------------------------------------------------------------------------------------------------ relieve */

/** Médanos (0–1): un cordón bajo a lo largo de la playa, abierto frente a la casa para que se vea el mar, y otro detrás. */
function medano(x: number, z: number): number {
  const { s, t } = enCosta(x, z),
    off = s - orillaPunta(t),
    cordon =
      Math.exp(-(((off + 31) / 6.5) ** 2)) *
      (0.25 + 0.75 * smoothstep(0.36, 0.68, fbm(t * 0.05 + 2, 4.1, 3, 431))),
    abra = 1 - 0.85 * Math.exp(-(((t - 4) / 17) ** 2)),
    segundo =
      Math.exp(-(((off + 52) / 9) ** 2)) *
      0.6 *
      smoothstep(0.42, 0.72, fbm(x * 0.05, z * 0.05, 3, 433));
  return (cordon * abra + segundo) * (1 - smoothstep(0.2, 0.55, entrada(t)));
}

function alturaPunta(x: number, z: number): number {
  const { s, t } = enCosta(x, z),
    off = s - orillaPunta(t),
    d = -off,
    // la playa sube apenas; después, el frente del médano hasta el nivel del lote
    playa =
      off >= 0
        ? NIVEL - off * 0.075
        : MIX(NIVEL + 0.062 * Math.min(d, 26), 0, smoothstep(15, 31, d)),
    // el lomo de la punta: baja hacia el mar y cae de golpe en el borde
    lomo = 0.4 + 1.3 * smoothstep(46, 68, s) - 1.3 * smoothstep(82, 108, s),
    piedra = off >= 0 ? NIVEL - off * 0.26 : MIX(NIVEL, lomo, smoothstep(-1, 12, d)),
    enRoca =
      smoothstep(0.24, 0.72, entrada(t)) * smoothstep(40, 58, s) * (1 - smoothstep(26, 60, off)),
    base = MIX(playa, piedra, enRoca),
    k = fueraDelLote(x, z, 10);
  if (k === 0) return 0;
  const m = medano(x, z),
    r = Math.hypot(x, z),
    adentro = 1 - smoothstep(-112, -66, off),
    lomas =
      adentro *
      (loma(fbm(x * 0.0135 + 6, z * 0.0135 - 3, 4, 439) - 0.38) * 11 +
        Math.max(0, r - 85) * 0.014 +
        smoothstep(190, 520, r) * fbm(x * 0.0048 - 7, z * 0.0048 + 2, 3, 443) * 20),
    // a los costados, lejos, otra punta alta y los médanos grandes que cierran la ensenada
    lejos =
      (9 * smoothstep(-230, -560, t) + 11 * smoothstep(170, 520, t)) *
      (1 - smoothstep(-150, -34, off)) *
      (0.55 + 0.45 * fbm(x * 0.02, z * 0.02, 3, 449)),
    // ondas de arena suelta y, en la roca, lomos y grietas anchas
    fino =
      (fbm(x * 0.15, z * 0.15, 3, 457) - 0.5) * (0.8 * m + 0.25 * adentro) +
      (fbm(x * 0.2 + 5, z * 0.2, 3, 461) - 0.5) * 1.1 * enRoca * smoothstep(-2, 4, d);
  return Math.max(-16, k * (base + 1.75 * m + lomas + lejos + fino));
}

/* ------------------------------------------------------------------------------------------------ bioma */

const adentroDelMar = (x: number, z: number) => marAdentro(MAR, x, z);
/** Monte bajo tierra adentro: manchas cerradas entre pastizales. */
const monteBajo = (x: number, z: number) =>
  smoothstep(0.42, 0.62, fbm(x * 0.024 + 13, z * 0.024 - 4, 4, 467));

export const PUNTA: Bioma = {
  id: "punta",
  seed: LANDSCAPE.seed + 4000,
  height: alturaPunta,
  edge: (x, z) =>
    clamp(52 + (fbm(x * 0.03 - 5, z * 0.03 + 2, 2, 479) - 0.5) * 24, LANDSCAPE.flat + 4, 66),
  density: (x, z) => {
    const d = clearingDistance(x, z),
      r = Math.hypot(x, z);
    if (d < PUNTA.edge(x, z)) return 0;
    const tierra = 1 - smoothstep(-110, -74, adentroDelMar(x, z));
    return clamp((0.03 + 0.97 * monteBajo(x, z)) * tierra * (1 - smoothstep(190, 250, r)), 0, 1);
  },
  // Cerca del mar, monte nativo bajo y algún butiá; los pinos, recién a lo lejos.
  species: (x, z, roll) => {
    const lejos = smoothstep(-130, -190, adentroDelMar(x, z));
    if (roll < 0.05) return "palmera";
    return roll > 1 - 0.55 * lejos ? "pino" : "nativo";
  },
  inner: LANDSCAPE.flat,
  outer: 250,
  darts: 30000,
  palmGroups: 7,
  shrubs: (x, z) => {
    if (clearingDistance(x, z) < LANDSCAPE.flat + 1.5) return 0;
    const off = adentroDelMar(x, z);
    return (
      (1 - smoothstep(-40, -27, off)) *
      (0.14 + 0.6 * Math.exp(-(((off + 56) / 17) ** 2)) + 0.3 * (1 - smoothstep(-120, -80, off))) *
      matorral(x, z) *
      (1 - 0.9 * rocaEn(x, z))
    );
  },
  grassStart: 9,
  grass: (x, z, shade) => {
    // Pasto de médano en el cordón y sus lomos, más ralo hacia la casa; nada en la playa ni en la roca pelada.
    const off = adentroDelMar(x, z),
      lote = MIX(0.8, 1, smoothstep(12, 34, clearingDistance(x, z))),
      m = Math.min(1, medano(x, z) * 1.7),
      seco = 1 - smoothstep(-25, -17, off),
      campo = 1 - smoothstep(-95, -60, off);
    return {
      density:
        seco *
        lote *
        (0.3 + 0.7 * Math.max(m, 0.8 * campo)) *
        (1 - 0.5 * shade) *
        (1 - 0.92 * smoothstep(0.2, 0.6, rocaEn(x, z))),
      dry: 0.34 + 0.3 * m,
    };
  },
  litter: (x, z) => rocaEn(x, z) * (0.62 + 0.5 * fbm(x * 0.11, z * 0.11, 3, 487)),
  hojarascaCopas: 0,
  pastoHasta: 122,
  cortaderas: (x, z) => {
    // detrás del cordón de médanos, en los bajos y al pie de las rocas; nunca en la playa ni sobre la piedra
    const off = adentroDelMar(x, z);
    return (
      (1 - smoothstep(-42, -34, off)) *
      (1 - smoothstep(0.1, 0.35, rocaEn(x, z))) *
      (0.14 + 0.86 * smoothstep(0.44, 0.62, fbm(x * 0.035 - 9, z * 0.035 + 4, 3, 499)))
    );
  },
  // Pasto rastrero por manchas: cerrado tierra adentro y cada vez más abierto hacia la casa y la playa.
  meadow: (x, z) => {
    const off = adentroDelMar(x, z),
      d = clearingDistance(x, z),
      mancha = fbm(x * 0.04, z * 0.04, 3, 491);
    return (
      Math.max(
        0.75 * Math.min(1, medano(x, z) * 1.4),
        0.9 *
          (1 - smoothstep(-92, -58, off)) *
          smoothstep(LANDSCAPE.flat - 2, LANDSCAPE.flat + 10, d) *
          (0.6 + 0.4 * mancha),
        0.76 *
          smoothstep(4, 17, d) *
          (1 - smoothstep(-52, -36, off)) *
          smoothstep(0.36, 0.56, mancha),
      ) *
      (1 - rocaEn(x, z))
    );
  },
  far: (x, z) => ({
    canopy: (1 - smoothstep(-150, -100, adentroDelMar(x, z))) * (0.35 + 0.65 * monteBajo(x, z)),
    start: 205,
  }),
  amount: { trees: 0.5, shrubs: 1.25, tufts: 2.1, ferns: 0 },
  lod: 0.85,
  mar: MAR,
  viento: (x, z) => {
    const cara = smoothstep(-190, -60, adentroDelMar(x, z));
    return {
      porte: MIX(0.92, 0.46, cara),
      inclina: MIX(0.02, 0.2, cara),
      hacia: { x: -RUMBO_MAR.x, z: -RUMBO_MAR.z },
    };
  },
  matas: { cuantas: [2, 10], radio: 1.25 },
  rocas: {
    macizos: MACIZOS,
    densidad: (x, z) => {
      const off = adentroDelMar(x, z),
        { t } = enCosta(x, z);
      if (clearingDistance(x, z) < LANDSCAPE.flat + 2.5 || off > 26) return 0;
      return clamp(
        // al pie de los macizos, en el borde de la punta y, dispersas, en la restinga que cubre el agua
        0.85 * cercaDeMacizo(x, z) +
          0.7 * entrada(t) * Math.exp(-(((off + 3) / 9) ** 2)) +
          0.14 * entrada(t) * smoothstep(-52, -40, off) +
          0.35 * entrada(t) * smoothstep(-6, 2, off) * (1 - smoothstep(6, 24, off)),
        0,
        1,
      );
    },
    cuantas: 1,
  },
};

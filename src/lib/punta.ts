import { RUMBO_MAR, desdeCosta, enCosta } from "./costa";
import { alturaDePiedra, piedraEn, plataforma } from "./granito";
import {
  LANDSCAPE,
  clamp,
  clearingDistance,
  fbm,
  matorral,
  smoothstep,
  type Bioma,
  type CostaDelBioma,
} from "./landscape";
import { aLaLinea, aLaOrilla } from "./litoral";
import { crearPueblo, type Pueblo } from "./pueblo";
import { aLaCalle, asfaltoEn, calleEn, fueraDeCamino, hastaElCamino } from "./calles";

/**
 * Punta del Diablo (Rocha): una ensenada entre dos puntas de granito, playa oceánica, médanos con poco pasto y, sobre la ladera,
 * el pueblo de casas bajas con sus calles de balasto. La silueta de la costa sale de imágenes satelitales y está acortada (ver
 * `litoral.ts`); el relieve fino, las rocas, las plantas y las casas son una interpretación. No copia ni ubica un lugar real: el
 * lote donde está la casa es inventado.
 *
 * Las alturas se piensan desde el nivel del mar y se devuelven desde el piso del lote.
 */

const MIX = (a: number, b: number, k: number) => a + (b - a) * k;

/** El mar. Su nivel respecto del lote se calcula más abajo, con el relieve: la casa está unos seis metros por encima de la playa. */
const MAR: CostaDelBioma = {
  nivel: 0,
  afuera: (x, z) => {
    const { s, t } = enCosta(x, z);
    return aLaOrilla(s, t).afuera;
  },
  oleaje: { s: [-135, 345], t: [-405, 255] },
};

/* ------------------------------------------------------------------------------------------------ relieve */

/** Adentro del lote el médano y las ondas del terreno se suavizan. */
const enElLote = (x: number, z: number) => 1 - smoothstep(30, 48, clearingDistance(x, z));

/** Cresta de médano: lomas con filo de un lado, según un ruido de 0 a 1. */
const filo = (n: number) => 1 - Math.abs(2 * n - 1);

/**
 * El médano grande, pegado al pueblo del otro lado de la punta. Es una hoyada: el viento del mar vació el medio y dejó alrededor una cresta
 * en forma de U, abierta hacia la playa. De afuera se sube de a poco; hacia adentro cae casi a pique. Cada punto: `s`, `t` y alto (m).
 */
const CRESTA: readonly (readonly [number, number, number])[] = [
  [-122, 222, 0.2],
  [-127, 212, 2.6],
  [-132, 200, 5.2],
  [-138, 182, 8.6],
  [-150, 167, 11.4],
  [-170, 158, 13.6],
  [-194, 155, 14.4],
  [-217, 160, 13.2],
  [-236, 172, 11.2],
  [-249, 189, 8.8],
  [-262, 207, 6.8],
  [-280, 222, 7.6],
  [-302, 231, 9.2],
  [-328, 242, 8.4],
  [-352, 262, 3.6],
  [-376, 284, 0.1],
];
/** Una duna baja que parte la hoyada, sujeta por el pasto. */
const LOMO: readonly (readonly [number, number, number])[] = [
  [-176, 194, 0.6],
  [-190, 205, 3.4],
  [-207, 214, 5],
  [-226, 226, 4.4],
  [-244, 240, 1],
];
const sinAlto = (l: readonly (readonly [number, number, number])[]) =>
  l.map(([s, t]) => [s, t] as const);
const LINEA_CRESTA = sinAlto(CRESTA),
  LINEA_LOMO = sinAlto(LOMO);
/** Alto de una cresta a `largo` metros de su comienzo. */
function altoDeCresta(l: readonly (readonly [number, number, number])[], largo: number): number {
  let resta = largo;
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1] as readonly [number, number, number],
      b = l[i] as readonly [number, number, number],
      mide = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (resta <= mide || i === l.length - 1) return MIX(a[2], b[2], smoothstep(0, mide, resta));
    resta -= mide;
  }
  return 0;
}
/** ¿Queda del lado del mar de la cresta? Cuenta cruces hacia la playa: la U está abierta para ese lado. */
function adentroDeLaHoyada(s: number, t: number): boolean {
  let cruces = 0;
  for (let i = 1; i < LINEA_CRESTA.length; i++) {
    const [s0, t0] = LINEA_CRESTA[i - 1] as readonly [number, number],
      [s1, t1] = LINEA_CRESTA[i] as readonly [number, number];
    if (s0 > s !== s1 > s && t > t0 + ((t1 - t0) * (s - s0)) / (s1 - s0)) cruces++;
  }
  return cruces % 2 === 1;
}
/** Alto del médano grande (m) y cuánto de él hay acá (0–1). */
function medanoGrande(s: number, t: number): { alto: number; hay: number } {
  if (s > -84 || s < -400 || t < 96 || t > 300) return { alto: 0, hay: 0 };
  // las crestas de arena no son rectas: el viento las ondula
  const ws = s + 5 * (fbm(s * 0.035 + 4, t * 0.035, 2, 551) - 0.5),
    wt = t + 7 * (fbm(s * 0.03 - 9, t * 0.03 + 5, 2, 553) - 0.5),
    c = aLaLinea(LINEA_CRESTA, ws, wt),
    h = altoDeCresta(CRESTA, c.largo),
    // la arena suelta se para a unos treinta grados
    cae = h * 1.62,
    adentro = adentroDeLaHoyada(ws, wt),
    u = c.d / (adentro ? cae : 40 + h * 0.9),
    cara = u >= 1 ? 0 : adentro ? (1 - u) * (1 - 0.28 * u) : (1 - u * u) * (1 - u) * (1 + 0.55 * u),
    l = aLaLinea(LINEA_LOMO, ws, wt),
    hl = altoDeCresta(LOMO, l.largo),
    lomo = hl * Math.exp(-((l.d / (4 + hl * 1.5)) ** 1.6));
  // adentro de la hoyada y hacia la playa, crestas bajas que corren con el viento
  const chicas =
    1.9 *
    Math.pow(filo(fbm(ws * 0.021 + wt * 0.03 + 6, wt * 0.021 - ws * 0.03, 3, 563)), 2.6) *
    smoothstep(118, 150, t) *
    (1 - 0.8 * Math.min(1, (h * cara) / 6));
  return {
    alto:
      Math.max(h * cara, lomo) +
      chicas +
      0.35 * Math.min(1, h * cara) * (fbm(s * 0.16, t * 0.16, 2, 557) - 0.5),
    hay: smoothstep(-84, -112, s) * smoothstep(96, 120, t) * smoothstep(-400, -360, s),
  };
}

/** Médanos (m): el cordón al pie de la playa, abierto frente a la casa, los montículos de atrás y los grandes de las otras playas. */
function medanos(x: number, z: number, s: number, t: number, d: number, largo: number): number {
  const arena = 1 - smoothstep(0.1, 0.5, aLaOrilla(s, t).roca);
  if (d < 24 || arena === 0) return 0;
  const abra = 1 - 0.92 * Math.exp(-(((t - 6) / 15) ** 2)) * smoothstep(75, 55, d),
    cordon =
      Math.exp(-(((d - 44) / 7.5) ** 2)) *
      (0.35 + 1.75 * smoothstep(0.36, 0.7, fbm(largo * 0.047 + 2, 4.1, 3, 431))),
    atras =
      1.5 *
      smoothstep(46, 58, d) *
      (1 - smoothstep(92, 124, d)) *
      smoothstep(0.44, 0.78, fbm(x * 0.058 + 3, z * 0.058, 3, 433)),
    // del otro lado de la punta y más allá del cerro, la arena está suelta: médanos altos, de cresta marcada
    grandes = smoothstep(-330, -390, s) * smoothstep(150, 200, t) + smoothstep(-400, -470, t) * 0.7,
    altos =
      grandes === 0
        ? 0
        : 8.5 *
          smoothstep(24, 46, d) *
          (1 - smoothstep(88, 128, d)) *
          Math.pow(filo(fbm(x * 0.017 + 8, z * 0.017 + 3, 2, 437)), 1.7) *
          grandes;
  const grande = medanoGrande(s, t);
  return (
    arena *
    (abra *
      (cordon + atras) *
      (1 - 0.72 * enElLote(x, z)) *
      (1 - grandes) *
      (1 - 0.85 * grande.hay) +
      altos +
      // se apaga antes de llegar a la arena mojada
      grande.hay * grande.alto * smoothstep(20, 40, d))
  );
}

/** Lomas del lugar: la del pueblo, sobre la punta, el cerro que cierra la ensenada y el lomo de la punta lejana. */
const lomasDelLugar = (s: number, t: number) =>
  3.4 * Math.exp(-(((s - 10) / 48) ** 2) - ((t - 122) / 40) ** 2) +
  12.5 * Math.exp(-(((s - 262) / 52) ** 2) - ((t + 345) / 34) ** 2) +
  17 * Math.exp(-(((s - 250) / 130) ** 2) - ((t + 985) / 75) ** 2);

/** Fondo del mar frente a la playa: baja de a poco, con dos bancos de arena donde rompen las olas grandes, una fila detrás de la otra. */
const fondo = (h: number) =>
  -0.05 * Math.min(h, 26) -
  0.02 * Math.max(0, h - 26) +
  0.55 * Math.exp(-(((h - 48) / 10) ** 2)) +
  0.6 * Math.exp(-(((h - 78) / 12) ** 2));

/** Altura de la arena, la tierra y el pasto (sin las rocas), desde el nivel del mar. */
function tierraDesdeElMar(x: number, z: number): number {
  const { s, t } = enCosta(x, z),
    o = aLaOrilla(s, t),
    d = -o.afuera;
  if (d < -70) return Math.max(-15, fondo(-d));
  const playa =
      d < 0
        ? fondo(-d)
        : 0.06 * Math.min(d, 34) +
          3.95 * smoothstep(33, 64, d) +
          1.7 * smoothstep(68, 116, d) +
          5.6 * smoothstep(106, 214, d) +
          6 * smoothstep(210, 430, d) +
          8 * smoothstep(420, 900, d),
    // en la costa de piedra el mar se llevó la arena del borde; más adentro queda en los huecos, a ras de las lajas
    piedra =
      plataforma(d) -
      1.6 * (1 - smoothstep(1.5, 11, d)) -
      0.55 +
      1.7 * smoothstep(0.42, 0.72, fbm(s * 0.07 + 4, t * 0.07, 2, 453)) * smoothstep(8, 16, d) +
      4.2 * smoothstep(34, 82, d),
    base = MIX(
      playa,
      d < 0
        ? // al pie de la piedra el agua es más honda; mar adentro el fondo es el mismo en toda la bahía
          MIX(piedra, playa, smoothstep(3, 24, -d))
        : d < 60
          ? piedra
          : MIX(piedra, playa + 1.2, smoothstep(60, 96, d)),
      smoothstep(0.15, 0.75, o.roca),
    ),
    lote = enElLote(x, z),
    seco = smoothstep(20, 50, d),
    ondas =
      seco * (fbm(x * 0.05 - 4, z * 0.05 + 9, 3, 443) - 0.5) * MIX(1.5, 0.7, lote) +
      smoothstep(4, 20, d) * (fbm(x * 0.21, z * 0.21, 2, 457) - 0.5) * 0.24 +
      // cuchillas suaves tierra adentro
      smoothstep(150, 420, d) * (fbm(x * 0.0052 - 7, z * 0.0052 + 2, 3, 449) - 0.35) * 22;
  return (
    base + medanos(x, z, s, t, d, o.largo) + lomasDelLugar(s, t) * smoothstep(4, 40, d) + ondas
  );
}

/** Altura del centro del lote sobre el mar: el terreno se mide desde ahí, que es donde apoya la casa. */
const PISO = tierraDesdeElMar(0, 0);
MAR.nivel = -PISO;

/** Altura de la arena o la tierra desde el piso del lote. */
export const tierraDePunta = (x: number, z: number): number => tierraDesdeElMar(x, z) - PISO;

const sueloParaPiedras = (s: number, t: number) => {
  const p = desdeCosta(s, t);
  return tierraDesdeElMar(p.x, p.z);
};
/** Altura de la piedra desde el piso del lote; −∞ donde no hay. */
export function piedraDePunta(x: number, z: number): number {
  const { s, t } = enCosta(x, z);
  return alturaDePiedra(s, t, sueloParaPiedras) - PISO;
}
/** Lo que se pisa: la arena o, donde asoma, la piedra. */
export const alturaPunta = (x: number, z: number): number =>
  Math.max(tierraDePunta(x, z), piedraDePunta(x, z));

let pueblo: Pueblo | null = null;
/** Las casas, las calles y las barcas: se arman una sola vez, la primera vez que hacen falta. */
export const puebloDePunta = (): Pueblo =>
  (pueblo ??= crearPueblo({ tierra: tierraDePunta, piedra: piedraDePunta }));

/* ------------------------------------------------------------------------------------------------ plantas */

/** Metros tierra adentro. Es lo primero que se mira: donde no crece nada, lo demás no se calcula. */
function tierraAdentroDe(x: number, z: number): number {
  const { s, t } = enCosta(x, z);
  return -aLaOrilla(s, t).afuera;
}
/** Todo lo que deciden las plantas en un lugar: metros tierra adentro, lugar en la costa, calles y piedra. */
function lugar(x: number, z: number) {
  const { s, t } = enCosta(x, z),
    o = aLaOrilla(s, t),
    d = -o.afuera,
    // la piedra tapa el suelo donde queda más alta que la arena; en sus huecos sí crece pasto
    piedra = o.roca > 0.05 || piedraEn(s, t) > 0 ? piedraDePunta(x, z) - tierraDePunta(x, z) : -1,
    /** Donde el suelo puede tener pasto: llega hasta el balasto y hasta las paredes. */
    suelto = 1 - smoothstep(-0.12, 0.02, piedra);
  return {
    s,
    t,
    d,
    roca: o.roca,
    largo: o.largo,
    suelto: suelto * hastaElCamino(s, t),
    libre: suelto * fueraDeCamino(s, t) * (puebloDePunta().ocupado(x, z) ? 0 : 1),
  };
}
/** Frente a la casa, hacia el mar, solo pasto bajo: nada tapa la vista. */
const vistaAlMar = (s: number, t: number) =>
  smoothstep(4, 16, s) * (1 - smoothstep(20, 34, Math.abs(t - 4)));
/** Las playas de más allá de las puntas son arena suelta, casi sin plantas: llega hasta donde termina la ladera del médano grande. */
const arenaSuelta = (s: number, t: number, d: number) => {
  const c = s < -90 && s > -400 && t > 90 ? aLaLinea(LINEA_CRESTA, s, t).d : 99;
  return Math.max(
    smoothstep(-96, -120, s) *
      smoothstep(120, 150, t) *
      (1 -
        smoothstep(26, 44, c + 16 * (fbm(s * 0.07, t * 0.07, 2, 559) - 0.5)) *
          smoothstep(60, 92, d)),
    smoothstep(-330, -380, s) * smoothstep(150, 200, t) * (1 - smoothstep(86, 122, d)),
    smoothstep(-400, -460, t) * (1 - smoothstep(86, 122, d)),
  );
};
/** Las crestas del médano grande las sujeta un pasto rubio y ralo: cuánto hay en cada lugar (0–1). */
function pastoDeCresta(s: number, t: number): number {
  if (s > -96 || s < -390 || t < 110 || t > 290) return 0;
  const c = aLaLinea(LINEA_CRESTA, s, t),
    l = aLaLinea(LINEA_LOMO, s, t);
  return (
    Math.max(
      0.75 * (1 - smoothstep(4, 15, c.d)) * smoothstep(-178, -214, s),
      0.95 * (1 - smoothstep(5, 12, l.d)),
    ) * smoothstep(0.4, 0.58, fbm(s * 0.09 + 3, t * 0.09 - 7, 3, 561))
  );
}
/**
 * Desde dónde crecen las plantas: detrás de la playa, pasando el médano (`desde`, `hasta`: metros hasta el agua); en la costa de piedra,
 * apenas termina la roca, porque ahí no llega la arena volada.
 */
const desdeElAgua = (l: { d: number; roca: number }, desde: number, hasta: number) =>
  Math.max(smoothstep(desde, hasta, l.d), smoothstep(0.4, 0.8, l.roca) * smoothstep(13, 24, l.d));
/** Manchones de pasto: cerrados tierra adentro, abiertos y sueltos en el médano. */
const manchon = (x: number, z: number) => fbm(x * 0.047 + 2, z * 0.047 - 6, 3, 491);
/** Montecitos de acacia y otros matorrales, peinados por el viento, detrás del médano y en los bajos. */
const acacial = (x: number, z: number) =>
  smoothstep(0.5, 0.64, fbm(x * 0.031 + 13, z * 0.031 - 4, 3, 467));
/** El matorral del pueblo: casi continuo al borde de las calles, como cerco, y más abierto entre un terreno y otro. */
function entreLasCasas(x: number, z: number, s: number, t: number): number {
  const borde = aLaCalle(s, t);
  if (borde > 44) return 0;
  const cerco =
      smoothstep(0.8, 1.8, borde) *
      (1 - smoothstep(4.5, 7.5, borde)) *
      smoothstep(0.42, 0.55, fbm(x * 0.06 + 17, z * 0.06 - 3, 2, 521)),
    terreno =
      smoothstep(0.8, 1.8, borde) *
      (1 - smoothstep(28, 44, borde)) *
      smoothstep(0.36, 0.62, fbm(x * 0.045 - 8, z * 0.045 + 21, 3, 523));
  return Math.max(0.9 * cerco, 0.5 * terreno);
}
/** Pinares y eucaliptos plantados para fijar la arena, tierra adentro. */
const pinar = (x: number, z: number) =>
  smoothstep(0.5, 0.62, fbm(x * 0.013 - 9, z * 0.013 + 3, 3, 479));

export const PUNTA: Bioma = {
  id: "punta",
  seed: LANDSCAPE.seed + 4000,
  height: alturaPunta,
  tierra: tierraDePunta,
  piedra: piedraDePunta,
  relieveEnLote: true,
  pueblo: puebloDePunta,
  sombraLejana: { ...desdeCosta(-10, 30), radio: 200 },
  calle: (x, z) => {
    const { s, t } = enCosta(x, z);
    return calleEn(s, t);
  },
  asfalto: (x, z) => {
    const { s, t } = enCosta(x, z);
    return asfaltoEn(s, t);
  },
  mapas: 336,
  edge: () => LANDSCAPE.flat + 12,
  density: (x, z) => {
    const r = Math.hypot(x, z);
    if (r > 300 || clearingDistance(x, z) < LANDSCAPE.flat + 8) return 0;
    if (tierraAdentroDe(x, z) < 96 || puebloDePunta().ocupado(x, z, 2.6)) return 0;
    const l = lugar(x, z);
    return clamp(
      l.libre *
        smoothstep(96, 150, l.d) *
        (0.02 + 0.8 * pinar(x, z)) *
        // entre las casas casi no hay árboles altos: quedan algunos sueltos
        (0.34 + 0.66 * smoothstep(34, 70, aLaCalle(l.s, l.t))) *
        (1 - smoothstep(250, 300, r)) *
        (1 - arenaSuelta(l.s, l.t, l.d)),
      0,
      1,
    );
  },
  species: (x, z, roll) =>
    // los eucaliptos, plantados en montes aparte
    roll < (fbm(x * 0.012 + 31, z * 0.012 - 17, 2, 487) > 0.54 ? 0.8 : 0.06)
      ? "eucaliptoCosta"
      : "pinoCosta",
  inner: LANDSCAPE.flat,
  outer: 300,
  darts: 26000,
  palmGroups: 0,
  palmas: () => puebloDePunta().palmas,
  shrubs: (x, z) => {
    if (clearingDistance(x, z) < LANDSCAPE.flat - 6 || tierraAdentroDe(x, z) < 50) return 0;
    const l = lugar(x, z);
    return (
      0.5 *
      l.libre *
      smoothstep(50, 64, l.d) *
      (1 - vistaAlMar(l.s, l.t)) *
      (1 - arenaSuelta(l.s, l.t, l.d)) *
      matorral(x, z)
    );
  },
  acacias: (x, z) => {
    if (clearingDistance(x, z) < LANDSCAPE.flat + 1 || Math.hypot(x, z) > 280) return 0;
    if (tierraAdentroDe(x, z) < 13 || puebloDePunta().ocupado(x, z, 2)) return 0;
    const l = lugar(x, z);
    return (
      l.libre *
      (1 - smoothstep(210, 280, Math.hypot(x, z))) *
      desdeElAgua(l, 46, 60) *
      (1 - vistaAlMar(l.s, l.t)) *
      Math.max(0.05 + 0.95 * acacial(x, z), entreLasCasas(x, z, l.s, l.t)) *
      (1 - 0.96 * arenaSuelta(l.s, l.t, l.d))
    );
  },
  grassStart: 7,
  grass: (x, z, shade, meadow) => {
    const l = lugar(x, z),
      m = manchon(x, z),
      medano = smoothstep(34, 42, l.d) * (1 - smoothstep(66, 90, l.d)),
      campo = smoothstep(62, 104, l.d);
    return {
      density:
        l.libre *
        smoothstep(33, 41, l.d) *
        (1 - 0.94 * arenaSuelta(l.s, l.t, l.d)) *
        (1 - 0.5 * shade) *
        Math.max(
          medano * (0.16 + 0.84 * smoothstep(0.46, 0.66, m)),
          campo * (0.3 + 0.7 * smoothstep(0.34, 0.56, m)),
          // en los huecos de la piedra, matas tupidas
          0.95 * smoothstep(0.4, 0.8, l.roca) * smoothstep(0.26, 0.44, m) * smoothstep(9, 18, l.d),
        ),
      dry: 0.24 + 0.3 * medano,
      // el dibujante sujeta la arena suelta; el césped tapiza los bajos y los huecos de la piedra
      costa: {
        dibujante: 0.08 + 0.72 * medano,
        cesped:
          (0.5 * (1 - medano) * (1 - smoothstep(40, 56, Math.hypot(x, z))) + 0.4 * l.roca) *
          smoothstep(0.5, 0.75, meadow),
      },
    };
  },
  litter: () => 0,
  hojarascaCopas: 0.25,
  pastoHasta: 180,
  pastoCentro: { x: 35, z: -20 },
  cortaderas: (x, z) => {
    const l = lugar(x, z);
    if (l.libre < 0.5 || l.d < 52 || vistaAlMar(l.s, l.t) > 0.1) return 0;
    if (puebloDePunta().ocupado(x, z, 2.6)) return 0;
    // al borde de las calles, donde junta agua, y sueltas en los bajos
    const borde = aLaCalle(l.s, l.t);
    return (
      0.9 * smoothstep(0.8, 1.8, borde) * (1 - smoothstep(4.2, 8.2, borde)) +
      0.05 * smoothstep(0.56, 0.7, fbm(x * 0.05 - 9, z * 0.05 + 4, 2, 499))
    );
  },
  meadow: (x, z) => {
    const l = lugar(x, z),
      m = manchon(x, z);
    return (
      l.suelto *
      Math.max(
        (1 - 0.95 * arenaSuelta(l.s, l.t, l.d)) *
          Math.max(
            0.62 * smoothstep(35, 45, l.d) * smoothstep(0.42, 0.66, m),
            0.92 * smoothstep(60, 100, l.d) * smoothstep(0.12, 0.38, m + 0.12),
            0.95 *
              smoothstep(0.4, 0.8, l.roca) *
              smoothstep(0.24, 0.42, m) *
              smoothstep(8, 16, l.d),
          ),
        pastoDeCresta(l.s, l.t),
      )
    );
  },
  far: (x, z) => {
    const { s, t } = enCosta(x, z),
      o = aLaOrilla(s, t),
      d = -o.afuera,
      cerro = Math.exp(-(((s - 240) / 92) ** 2) - ((t + 348) / 62) ** 2),
      // del otro lado de la ensenada termina el pueblo y empieza el monte, que sigue hasta la otra punta
      monte =
        smoothstep(-290, -360, t) *
        smoothstep(46, 84, d + 50 * (fbm(x * 0.02, z * 0.02, 2, 571) - 0.5)),
      pueblo = 1 - smoothstep(30, 62, aLaCalle(s, t));
    return {
      canopy: clamp(
        smoothstep(130, 190, d) *
          (0.2 + 0.8 * pinar(x, z)) *
          (1 - arenaSuelta(s, t, d)) *
          (1 - 0.9 * pueblo) +
          1.3 * cerro * smoothstep(12, 22, d + 14 * (fbm(x * 0.05, z * 0.05, 2, 573) - 0.5)) +
          0.95 * monte,
        0,
        1,
      ),
      start: 215,
    };
  },
  amount: { trees: 1, shrubs: 0.35, tufts: 3, ferns: 0 },
  lod: 0.85,
  mar: MAR,
  viento: (x, z) => {
    const { s, t } = enCosta(x, z),
      cara = smoothstep(230, 90, -aLaOrilla(s, t).afuera);
    return {
      porte: MIX(0.95, 0.55, cara),
      inclina: MIX(0.03, 0.2, cara),
      hacia: { x: -RUMBO_MAR.x, z: -RUMBO_MAR.z },
    };
  },
  rocas: {
    hasta: 255,
    densidad: (x, z) => {
      if (clearingDistance(x, z) < LANDSCAPE.flat + 2.5) return 0;
      const { s, t } = enCosta(x, z),
        o = aLaOrilla(s, t),
        hay = piedraEn(s, t);
      if (hay === 0 || calleEn(s, t) > 0.1) return 0;
      // bochas: más en el borde del agua y en la rompiente, algunas arriba de las lajas
      return clamp(hay * (0.2 + 0.8 * Math.exp(-(((o.afuera - 1.5) / 9) ** 2))), 0, 1);
    },
    cuantas: 1.3,
  },
};

import { aLaOrilla } from "./litoral";
import { clamp, fbm, rng, smoothstep } from "./landscape";

/**
 * El granito de la costa de Punta del Diablo: lajas anchas y lomos redondeados, pegados unos a otros, con grietas largas y
 * bochas sueltas arriba. Cada lomo es una cúpula achatada; la piedra es la unión de todas, y donde dos se encuentran queda la
 * hendija en la que se juntan arena y pasto. Es una forma inventada con el carácter de esas rocas, no un relevamiento.
 *
 * Todo en las coordenadas de la costa (`s`, `t`) y con la altura medida desde el nivel del mar.
 */

/** Rumbo de las diaclasas (rad, desde `s` hacia `t`): las grietas largas corren casi a lo largo de la punta. */
export const RUMBO_GRIETAS = 0.3;

/** Afloramientos aparte de la costa: en la playa, cerca de la barranca y a los costados del lote. `alto`: cuánto asoman. */
export const AFLORAMIENTOS: readonly { s: number; t: number; r: number; alto: number }[] = [
  { s: 86, t: 74, r: 15, alto: 1.1 },
  { s: 62, t: 71, r: 8, alto: 1.5 },
  { s: 46, t: 58, r: 12, alto: 1.7 },
  { s: 13, t: 57, r: 9, alto: 1.2 },
  { s: 22, t: -53, r: 9, alto: 1.5 },
  { s: 74, t: -61, r: 9, alto: 0.9 },
  { s: 90, t: -78, r: 6, alto: 0.5 },
  { s: -42, t: 72, r: 9, alto: 1.1 },
];

/** Cuánta piedra a la vista hay en un lugar (0–1), sin contar las formas: la costa rocosa y los afloramientos. */
export function piedraEn(s: number, t: number): number {
  const o = aLaOrilla(s, t),
    d = -o.afuera;
  let k = 0;
  if (o.roca > 0.05 && d > -26 && d < 78) {
    const mancha = fbm(s * 0.045 + 3, t * 0.045 - 8, 3, 419);
    k =
      smoothstep(0.25, 0.75, o.roca) *
      smoothstep(-24, -5, d) *
      // una franja de ancho desparejo contra el mar; tierra adentro queda en manchas, entre la arena y el pasto
      Math.max(
        1 - smoothstep(13, 25, d + 26 * (0.5 - mancha)),
        smoothstep(0.57, 0.67, mancha) * (1 - smoothstep(34, 58, d)),
      );
  }
  for (const a of AFLORAMIENTOS) {
    const q = Math.hypot(s - a.s, t - a.t) / a.r;
    if (q < 1.25)
      k = Math.max(k, 1 - smoothstep(0.75, 1.2, q + 0.5 * (fbm(s * 0.11, t * 0.11, 2, 421) - 0.5)));
  }
  return clamp(k, 0, 1);
}

/** Base de la costa rocosa: la plataforma de la que salen las lajas, según los metros tierra adentro. */
export const plataforma = (d: number) =>
  d < 0 ? -0.8 + d * 0.3 : -0.8 + 4.7 * (1 - Math.exp(-d / 10)) + 0.012 * d;

/* ------------------------------------------------------------------------------------------------ juntas */

/** Números al azar en una tabla fija: el dibujo de las grietas en el shader (`rocaMaterial.ts`) lee la misma y cae justo en su lugar. */
export const AZAR_JUNTAS = (() => {
  const azar = rng(20261225);
  return Uint8Array.from({ length: 4096 }, () => Math.floor(azar() * 256));
})();
const azarDe = (i: number, j: number, k: number) =>
  (AZAR_JUNTAS[(i * 73 + j * 179 + k * 283) & 4095] as number) / 255;
/** Corte `i` de una fila de cortes cada `paso` metros, corridos al azar para que no salgan parejos. */
const corte = (i: number, fila: number, paso: number) =>
  (i + JUNTAS.corrida * (azarDe(i, fila, 5) - 0.5)) * paso;
const COS_G = Math.cos(RUMBO_GRIETAS),
  SEN_G = Math.sin(RUMBO_GRIETAS);
/** Ancho de las fajas y largo de los bloques (m), cuánto se corre cada junta y qué parte de las cortas no llegó a abrirse. */
export const JUNTAS = { ancho: 4.6, largo: 8.2, corrida: 0.66, cerradas: 0.36 } as const;

export type Junta = {
  /** Distancia a la junta más cercana (m), con las esquinas de los bloques redondeadas. */
  d: number;
  /** Cuán abierta está esa junta (0–1). */
  abierta: number;
  /** Cuánto sube o baja la piedra según el bloque (m); hacia la junta, los dos vecinos llegan al mismo nivel. */
  bloque: number;
};
/** Un punto en la trama de las juntas: a lo largo y a lo ancho, con las líneas apenas torcidas, como en la piedra. */
export function enLaTrama(s: number, t: number): { a: number; b: number } {
  const ws =
      s +
      6 * (fbm(s * 0.034 + 9, t * 0.034, 2, 463) - 0.5) +
      1.5 * (fbm(s * 0.17 + 2, t * 0.17, 2, 465) - 0.5),
    wt =
      t +
      8 * (fbm(s * 0.041 - 4, t * 0.041 + 6, 2, 467) - 0.5) +
      1.7 * (fbm(s * 0.16 - 7, t * 0.16, 2, 469) - 0.5);
  return { a: ws * COS_G + wt * SEN_G, b: wt * COS_G - ws * SEN_G };
}
/** Bloque de la faja `i` que pasa por `a`: su número y cuánto falta para la junta de cada punta. */
function enLaFaja(i: number, a: number): { j: number; izq: number; der: number } {
  const LARGO = JUNTAS.largo,
    corrido = a + azarDe(i, 1, 7) * LARGO;
  let j = Math.floor(corrido / LARGO);
  if (corrido < corte(j, i + 40, LARGO)) j--;
  else if (corrido >= corte(j + 1, i + 40, LARGO)) j++;
  return { j, izq: corrido - corte(j, i + 40, LARGO), der: corte(j + 1, i + 40, LARGO) - corrido };
}
/** Casi la mitad de las juntas cortas no llegó a abrirse: ahí el bloque sigue. */
const cerrada = (i: number, j: number) => azarDe(j, i, 17) < JUNTAS.cerradas;
/** Cuánto sube o baja un bloque respecto de los de al lado (m), con su inclinación a lo ancho. */
function nivelDeBloque(i: number, j: number, b: number): number {
  let cual = j;
  for (let k = 0; k < 3 && cerrada(i, cual); k++) cual--;
  const medio = (corte(i, 0, JUNTAS.ancho) + corte(i + 1, 0, JUNTAS.ancho)) / 2;
  return (
    1 * (azarDe(i, 3, 19) - 0.5) +
    0.95 * (azarDe(i, cual, 23) - 0.5) +
    0.24 * (azarDe(i, cual, 29) - 0.5) * (b - medio)
  );
}
/** A cuántos metros de la junta empieza a bajar un bloque hasta el nivel del vecino, si está más alto. */
const VUELCO = 1.2;
const bajada = (salto: number, d: number, vuelco: number = VUELCO) =>
  salto > 0 && d < vuelco ? salto * (1 - d / vuelco) ** 2 : 0;
/** El nivel de una faja en un punto, ya con la bajada hacia el bloque de al lado en la misma faja. */
function nivelEnFaja(i: number, a: number, b: number): number {
  const { j, izq, der } = enLaFaja(i, a),
    propio = nivelDeBloque(i, j, b),
    d = Math.min(izq, der);
  return d < VUELCO
    ? propio - bajada(propio - nivelDeBloque(i, izq < der ? j - 1 : j + 1, b), d)
    : propio;
}
/**
 * Diaclasas del granito: juntas largas casi paralelas, cruzadas por otras más cortas que no coinciden de una faja a la otra. Dividen
 * la piedra en bloques anchos de cantos gastados: el que quedó más alto baja redondeado hasta el de al lado, sin escalones a pique.
 */
export function juntaEn(s: number, t: number): Junta {
  const { a, b } = enLaTrama(s, t),
    ANCHO = JUNTAS.ancho;
  let i = Math.floor(b / ANCHO);
  if (b < corte(i, 0, ANCHO)) i--;
  else if (b >= corte(i + 1, 0, ANCHO)) i++;
  const { j, izq: aIzq, der: aDer } = enLaFaja(i, a),
    b0 = corte(i, 0, ANCHO),
    b1 = corte(i + 1, 0, ANCHO),
    izq = cerrada(i, j) ? 99 : aIzq,
    der = cerrada(i, j + 1) ? 99 : aDer,
    abajo = b - b0 < b1 - b,
    db = Math.min(b - b0, b1 - b),
    da = Math.min(izq, der),
    R = 1.3,
    d = da < R && db < R ? R - Math.hypot(R - da, R - db) : Math.min(da, db),
    abierta =
      db < da
        ? 0.5 + 0.5 * azarDe(abajo ? i : i + 1, Math.floor(a / 26), 13)
        : 0.35 + 0.65 * azarDe(izq < der ? j : j + 1, i, 31),
    borde = abajo ? b0 : b1,
    vecina = abajo ? i - 1 : i + 1,
    // en una faja angosta las dos bajadas se encuentran justo en el medio
    vuelco = Math.min(VUELCO, (b1 - b0) / 2);
  return {
    d: Math.max(0, d),
    abierta,
    // primero baja hacia el bloque de al lado en su faja y recién después hacia la faja vecina: en la esquina de tres bloques no salta
    bloque:
      nivelEnFaja(i, a, b) -
      (db < vuelco
        ? bajada(nivelEnFaja(i, a, borde) - nivelEnFaja(vecina, a, borde), db, vuelco)
        : 0),
  };
}
/**
 * Canto redondeado de los bloques: cuánto baja la piedra a `d` metros de la junta. El fondo de la hendija queda redondeado, para que
 * la malla lo pueda seguir; el tajo fino lo dibuja el material.
 */
function canto(d: number, abierta: number): number {
  const R = 0.8;
  if (d >= R) return 0;
  const q = Math.min(0.82, 1 - d / R);
  return 0.9 * abierta * (1 - Math.sqrt(1 - q * q));
}

/* ------------------------------------------------------------------------------------------------ lomos y bochas */

type Domo = {
  s: number;
  t: number;
  c: number;
  n: number;
  /** Medio largo y medio ancho (m), altura de la base y cuánto sube. */
  a: number;
  b: number;
  base: number;
  alto: number;
  /** Inclinación de la cara de arriba, a lo largo y a lo ancho. */
  ia: number;
  ib: number;
  /** Cuán cuadrada es la planta y cuán chata, la cima. */
  p: number;
  chato: number;
};

/** Altura de una cúpula en un punto; fuera de su planta baja casi a pique. */
function altoDeDomo(o: Domo, s: number, t: number): number {
  const x = s - o.s,
    y = t - o.t,
    u = (x * o.c + y * o.n) / o.a,
    v = (y * o.c - x * o.n) / o.b,
    q2 = Math.pow(Math.abs(u), o.p) + Math.pow(Math.abs(v), o.p),
    q = Math.pow(q2, 1 / o.p);
  if (q > 1.6) return -Infinity;
  const cima = o.base + o.ia * u + o.ib * v;
  return q < 1
    ? cima + o.alto * Math.pow(1 - Math.pow(q, o.chato), 0.6)
    : cima - (q - 1) * o.b * 2.2;
}

const CELDA = 9;
const clave = (i: number, j: number) => (i + 512) * 2048 + (j + 512);
let grilla: Map<number, Domo[]> | null = null;

/** Zonas donde puede haber piedra (s0, s1, t0, t1): para no recorrer todo el paisaje al repartir las lajas. */
const ZONAS = [
  [-130, 250, 40, 258],
  [196, 352, -410, -226],
  ...AFLORAMIENTOS.map((a) => [a.s - a.r, a.s + a.r, a.t - a.r, a.t + a.r]),
] as [number, number, number, number][];

/**
 * Las lajas, los lomos y las piedras chicas, siempre los mismos. `suelo`: altura de la arena o la tierra en un punto, para que los
 * afloramientos que están lejos del agua salgan de ella.
 */
function repartir(suelo: (s: number, t: number) => number): Map<number, Domo[]> {
  const out = new Map<number, Domo[]>(),
    poner = (o: Domo) => {
      const r = Math.max(o.a, o.b) * 1.6;
      for (let i = Math.floor((o.s - r) / CELDA); i <= Math.floor((o.s + r) / CELDA); i++)
        for (let j = Math.floor((o.t - r) / CELDA); j <= Math.floor((o.t + r) / CELDA); j++) {
          const l = out.get(clave(i, j));
          if (l) l.push(o);
          else out.set(clave(i, j), [o]);
        }
    };
  // Cuatro pasadas: lajas anchas y chatas, casi todas para el mismo lado; piedras medianas; bochas que salpican las lajas, y las grandes
  // y redondas que el mar fue separando de la punta.
  const PASADAS = [
    { celda: 13, a: [5, 10.5], b: [3.4, 7], alto: [0.4, 1.3], hay: 0.5, semilla: 1 },
    { celda: 7, a: [2.2, 4.8], b: [1.4, 2.7], alto: [0.45, 1.3], hay: 0.26, semilla: 2 },
    { celda: 3.8, a: [1.1, 2.1], b: [0.9, 1.5], alto: [0.3, 0.95], hay: 0.17, semilla: 3 },
    { celda: 10.5, a: [2.6, 4.8], b: [2.2, 3.7], alto: [1.9, 3.1], hay: 0.5, semilla: 4 },
  ] as const;
  const hechas = new Set<number>();
  for (const [z, [s0, s1, t0, t1]] of ZONAS.entries())
    for (const { celda, a, b, alto, hay, semilla } of PASADAS)
      for (let i = Math.floor(s0 / celda); i <= Math.floor(s1 / celda); i++)
        for (let j = Math.floor(t0 / celda); j <= Math.floor(t1 / celda); j++) {
          const id = clave(i, j) * 5 + semilla;
          if (hechas.has(id)) continue;
          hechas.add(id);
          const azar = rng(id * 7 + 20261225),
            s = (i + azar()) * celda,
            t = (j + azar()) * celda,
            hayPiedra = piedraEn(s, t),
            suerte = azar();
          if (suerte > hay * Math.pow(hayPiedra, 0.7)) continue;
          const o = aLaOrilla(s, t),
            d = -o.afuera;
          // las bochas grandes, solo entre la rompiente y el pie de las lajas
          if (semilla === 4 && (o.roca < 0.6 || d > 1 || d < -15)) continue;
          const entre = ([p, q]: readonly [number, number], k: number) => p + (q - p) * k,
            grande = azar(),
            ang =
              RUMBO_GRIETAS +
              (azar() - 0.5) * (semilla > 2 ? 3 : semilla === 1 ? 0.42 : 0.8) +
              (semilla === 2 && azar() < 0.3 ? Math.PI / 2 : 0),
            af = z >= 2 ? AFLORAMIENTOS[z - 2] : undefined,
            // al pie del agua las piedras van más bajas y separadas; en el lomo de la punta, más altas
            borde = smoothstep(-20, 6, d),
            enCosta = o.roca > 0.4 && d < 40,
            apoyo =
              semilla === 4
                ? -1.5
                : enCosta
                  ? plataforma(d) - 0.25
                  : suelo(s, t) - 0.35 - 0.25 * azar(),
            sube =
              entre(alto, Math.pow(azar(), 1.3)) *
              (semilla === 4
                ? 1
                : enCosta
                  ? 0.62 + 0.55 * smoothstep(2, 16, d)
                  : (af?.alto ?? 1) * 0.72 + 0.1) *
              (semilla === 1 && azar() < 0.24 ? 1.55 : 1);
          const la = entre(a, grande) * (af && semilla === 1 ? 0.42 : 1),
            lb = Math.min(
              la,
              entre(b, 0.35 * grande + 0.65 * azar()) * (af && semilla === 1 ? 0.6 : 1),
            );
          poner({
            s,
            t,
            c: Math.cos(ang),
            n: Math.sin(ang),
            a: la,
            b: lb,
            base: apoyo - 0.3 * (1 - borde),
            alto: sube + 0.35 + 0.3 * borde,
            ia: (azar() - 0.5) * 0.09 * la,
            ib: (azar() - 0.5) * 0.12 * lb,
            // las lajas son más cuadradas y chatas; las bochas, redondas
            p: (semilla < 3 ? 2.4 : 2.1) + azar() * 1.4,
            chato: (semilla < 3 ? 2.7 : 2.1) + azar() * 2,
          });
        }
  return out;
}

/** Unión con el encuentro apenas redondeado: la hendija entre dos lomos no queda como un tajo. */
const unir = (a: number, b: number, k: number) => {
  if (a === -Infinity) return b;
  if (b === -Infinity) return a;
  const h = clamp(0.5 + (0.5 * (a - b)) / k, 0, 1);
  return b + (a - b) * h + k * h * (1 - h);
};

/** Altura de las lajas (sin los lomos de arriba): la plataforma de la costa o el lomo del afloramiento, partido por las juntas. */
function lajas(s: number, t: number, suelo: (s: number, t: number) => number): number {
  const hay = piedraEn(s, t);
  if (hay <= 0.02) return -Infinity;
  const o = aLaOrilla(s, t),
    d = -o.afuera,
    j = juntaEn(s, t);
  let base = -Infinity;
  if (o.roca > 0.2 && d < 80)
    base = Math.max(
      plataforma(d) + 2.2 * (fbm(s * 0.038 - 2, t * 0.038 + 5, 2, 473) - 0.5),
      d > 24 ? suelo(s, t) + 0.35 : -Infinity,
    );
  for (const a of AFLORAMIENTOS) {
    const q = Math.hypot(s - a.s, t - a.t) / a.r;
    if (q < 1.25)
      base = Math.max(
        base,
        suelo(a.s, a.t) * 0.6 + suelo(s, t) * 0.4 + a.alto * (1 - q * q) - 0.15,
      );
  }
  if (base === -Infinity) return base;
  // los afloramientos de tierra adentro están más enterrados: sus bloques casi no sobresalen uno del otro
  const alto =
    base +
    j.bloque * smoothstep(-6, 3, d) * (1 - 0.5 * smoothstep(32, 48, d)) -
    2.6 * (1 - smoothstep(0, 0.75, hay));
  // al borde de la laja la arena ya rellenó las juntas
  return alto - canto(j.d, j.abierta) * smoothstep(0.25, 0.95, alto - suelo(s, t));
}

/** Altura de la piedra sobre el nivel del mar (m); −∞ donde no hay ninguna cerca. */
export function alturaDePiedra(
  s: number,
  t: number,
  suelo: (s: number, t: number) => number,
): number {
  grilla ??= repartir(suelo);
  let y = lajas(s, t, suelo);
  const lista = grilla.get(clave(Math.floor(s / CELDA), Math.floor(t / CELDA)));
  if (lista) for (const o of lista) y = unir(y, altoDeDomo(o, s, t), 0.16);
  if (y === -Infinity) return y;
  // desgaste: la superficie ondula apenas, con hoyos donde se junta el agua
  const alto = y + (fbm(s * 0.42 + 5, t * 0.42, 3, 461) - 0.5) * 0.3;
  // lo que apenas asoma lo tapa la arena: la piedra sale de ella con un borde firme, no como una lámina
  return alto - 0.24 * (1 - smoothstep(0.04, 0.42, alto - suelo(s, t)));
}

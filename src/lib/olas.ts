import { desdeCosta, enCosta } from "./costa";
import { clamp, fbm, smoothstep, type Bioma } from "./landscape";
import { cimaDe, type Roca } from "./rocas";
import type { Tarea } from "./tandas";

/**
 * Cómo llega el oleaje a cada lugar de la costa: cuánto tarda una ola en llegar desde mar abierto y con cuánta fuerza. Las olas van
 * más lento donde hay menos agua, y por eso se curvan hasta quedar paralelas a la playa, dan la vuelta a la punta y llegan mansas a
 * lo que queda a su reparo. De ahí salen las rompientes, la altura del mar y lo que sube el agua por la arena (`marAbierto.ts`).
 *
 * Todo en las coordenadas de la costa (`s`, hacia el mar; `t`, hacia la derecha), en metros y segundos.
 */
export const OLA = {
  /** Segundos entre una ola y la siguiente. */
  periodo: 7.5,
  /** De dónde vienen: ángulo desde el rumbo del mar hacia la derecha (rad). */
  desde: 0.62,
  /** Alto (m) de una ola común en mar abierto. */
  alto: 1.1,
  /** Rapidez del agua que sube por la arena (m/s). */
  resaca: 2.2,
} as const;

const G = 9.81,
  W = (2 * Math.PI) / OLA.periodo,
  /** Rapidez de una ola donde el fondo ya no la frena (m/s). */
  EN_ALTA_MAR = G / W;
/** Rapidez (m/s) de una ola donde hay `hondo` metros de agua. */
export const rapidezDeOla = (hondo: number): number =>
  EN_ALTA_MAR * Math.sqrt(Math.tanh((Math.max(hondo, 0.22) * W * W) / G));

/** Hacia dónde avanza el oleaje en mar abierto (unitario). */
const VA = { s: -Math.cos(OLA.desde), t: -Math.sin(OLA.desde) };
/** Llegada de una ola a un lugar si no hubiera costa ni fondo. */
const enMarAbierto = (s: number, t: number) => (s * VA.s + t * VA.t) / EN_ALTA_MAR;

/** Zona donde se calcula (m) y paso de la grilla. Más afuera el mar se toma como abierto. */
const ZONA = { s: [-420, 440], t: [-660, 500], paso: 5 } as const;
/** Paso (m) y rayos con los que se mide el reparo. */
const REPARO = { paso: 20, rayos: 17, abre: 1.25, largo: 560, salto: 14 } as const;

export type Oleaje = {
  /** Segundos que tarda una ola en llegar. Las diferencias entre lugares vecinos dan el rumbo y el largo de la ola. */
  llega: (s: number, t: number) => number;
  /** Con cuánta fuerza llega (0–1). */
  fuerza: (s: number, t: number) => number;
};

/** Valor de una grilla en un punto, mezclando sus cuatro vecinos. */
const enGrilla =
  (v: Float32Array, n: number, m: number, s0: number, t0: number, paso: number) =>
  (s: number, t: number): number => {
    const u = clamp((s - s0) / paso, 0, n - 1.001),
      w = clamp((t - t0) / paso, 0, m - 1.001),
      i = Math.floor(u),
      j = Math.floor(w),
      fu = u - i,
      fw = w - j,
      k = i * m + j;
    return (
      ((v[k] as number) * (1 - fw) + (v[k + 1] as number) * fw) * (1 - fu) +
      ((v[k + m] as number) * (1 - fw) + (v[k + m + 1] as number) * fw) * fu
    );
  };

/** Cola de prioridad mínima de celdas, ordenadas por su tiempo de llegada. */
class Cola {
  private readonly celdas: number[] = [];
  private readonly tiempos: number[] = [];
  get vacia() {
    return this.celdas.length === 0;
  }
  poner(celda: number, tiempo: number) {
    const { celdas, tiempos } = this;
    let i = celdas.length;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((tiempos[p] as number) <= tiempo) break;
      celdas[i] = celdas[p] as number;
      tiempos[i] = tiempos[p] as number;
      i = p;
    }
    celdas[i] = celda;
    tiempos[i] = tiempo;
  }
  sacar(): number {
    const { celdas, tiempos } = this,
      primera = celdas[0] as number,
      celda = celdas.pop() as number,
      tiempo = tiempos.pop() as number,
      n = celdas.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let h = 2 * i + 1;
        if (h >= n) break;
        if (h + 1 < n && (tiempos[h + 1] as number) < (tiempos[h] as number)) h++;
        if ((tiempos[h] as number) >= tiempo) break;
        celdas[i] = celdas[h] as number;
        tiempos[i] = tiempos[h] as number;
        i = h;
      }
      celdas[i] = celda;
      tiempos[i] = tiempo;
    }
    return primera;
  }
}

/** Calcula el oleaje de un paisaje con mar, en tandas. */
export function* oleajeDe(bioma: Bioma): Tarea<Oleaje> {
  const mar = bioma.mar as NonNullable<Bioma["mar"]>,
    arena = bioma.tierra ?? bioma.height,
    { paso } = ZONA,
    [s0, s1] = ZONA.s,
    [t0, t1] = ZONA.t,
    n = Math.round((s1 - s0) / paso) + 1,
    m = Math.round((t1 - t0) / paso) + 1,
    afuera = new Float32Array(n * m),
    rapidez = new Float32Array(n * m);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const { x, z } = desdeCosta(s0 + i * paso, t0 + j * paso),
        off = mar.afuera(x, z),
        k = i * m + j;
      afuera[k] = off;
      // por la arena el agua sube despacio; más adentro no pasa: la ola da la vuelta a la punta en vez de atravesarla
      rapidez[k] =
        off < -27
          ? 0.2
          : off < 0
            ? OLA.resaca
            : off > 230
              ? EN_ALTA_MAR
              : rapidezDeOla(mar.nivel - arena(x, z)) * (1 - smoothstep(110, 230, off)) +
                EN_ALTA_MAR * smoothstep(110, 230, off);
    }
    if (i % 8 === 7) yield;
  }

  // frente que avanza desde mar abierto («fast marching»): a cada celda le toca el primer instante en que la alcanza
  const llega = new Float32Array(n * m).fill(Infinity),
    lista = new Uint8Array(n * m),
    cola = new Cola();
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const k = i * m + j;
      if ((i > 0 && j > 0 && i < n - 1 && j < m - 1) || (afuera[k] as number) < 60) continue;
      llega[k] = enMarAbierto(s0 + i * paso, t0 + j * paso);
      cola.poner(k, llega[k] as number);
    }
  let cuantas = 0;
  while (!cola.vacia) {
    const k = cola.sacar();
    if (lista[k]) continue;
    lista[k] = 1;
    const i = Math.floor(k / m),
      j = k - i * m;
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const a = i + di,
        b = j + dj,
        q = a * m + b;
      if (a < 0 || b < 0 || a >= n || b >= m || lista[q]) continue;
      const enS = Math.min(
          a > 0 && lista[q - m] ? (llega[q - m] as number) : Infinity,
          a < n - 1 && lista[q + m] ? (llega[q + m] as number) : Infinity,
        ),
        enT = Math.min(
          b > 0 && lista[q - 1] ? (llega[q - 1] as number) : Infinity,
          b < m - 1 && lista[q + 1] ? (llega[q + 1] as number) : Infinity,
        ),
        f = paso / (rapidez[q] as number),
        dif = Math.abs(enS - enT),
        cuando =
          dif < f ? (enS + enT + Math.sqrt(2 * f * f - dif * dif)) / 2 : Math.min(enS, enT) + f;
      if (cuando < (llega[q] as number)) {
        llega[q] = cuando;
        cola.poner(q, cuando);
      }
    }
    if (++cuantas % 6000 === 0) yield;
  }
  yield;
  // donde se juntan dos frentes queda un pico; se redondea, sin mezclar con la tierra ni tocar lo que llega a la playa
  let suave = llega;
  for (let pasada = 0; pasada < 48; pasada++) {
    const otra = suave.slice();
    for (let i = 1; i < n - 1; i++)
      for (let j = 1; j < m - 1; j++) {
        const k = i * m + j,
          off = afuera[k] as number;
        if (off < 12) continue;
        let suma = 0,
          hay = 0;
        for (const q of [k - m, k + m, k - 1, k + 1])
          if ((afuera[q] as number) > 6) {
            suma += suave[q] as number;
            hay++;
          }
        if (hay === 4)
          otra[k] =
            (suave[k] as number) +
            0.8 * smoothstep(12, 60, off) * (suma / 4 - (suave[k] as number));
      }
    suave = otra;
    if (pasada % 8 === 7) yield;
  }

  // reparo: qué parte del mar de donde vienen las olas ve cada lugar
  const p = REPARO.paso,
    nr = Math.round((s1 - s0) / p) + 1,
    mr = Math.round((t1 - t0) / p) + 1,
    ve = new Float32Array(nr * mr),
    tierra = (s: number, t: number) => {
      const i = Math.round((s - s0) / paso),
        j = Math.round((t - t0) / paso);
      return i >= 0 && j >= 0 && i < n && j < m && (afuera[i * m + j] as number) < 0;
    };
  for (let i = 0; i < nr; i++) {
    for (let j = 0; j < mr; j++) {
      const s = s0 + i * p,
        t = t0 + j * p;
      let suma = 0,
        todo = 0;
      for (let r = 0; r < REPARO.rayos; r++) {
        const giro = ((r / (REPARO.rayos - 1)) * 2 - 1) * REPARO.abre,
          peso = Math.cos(giro * 1.1) ** 2,
          c = Math.cos(OLA.desde + giro),
          d = Math.sin(OLA.desde + giro);
        todo += peso;
        let libre = true;
        // los primeros metros no cuentan: en la orilla misma siempre hay tierra al lado
        for (let l = 24; libre && l < REPARO.largo; l += REPARO.salto)
          libre = !tierra(s + c * l, t + d * l);
        if (libre) suma += peso;
      }
      ve[i * mr + j] = suma / todo;
    }
    if (i % 12 === 11) yield;
  }
  const cuando = enGrilla(suave, n, m, s0, t0, paso),
    seVe = enGrilla(ve, nr, mr, s0, t0, p);
  return {
    llega: (s, t) =>
      // las crestas nunca son una línea perfecta
      (s < s0 || t < t0 || s > s1 || t > t1 ? enMarAbierto(s, t) : cuando(s, t)) +
      1.5 * (fbm(s * 0.016 + 5, t * 0.016 - 3, 2, 521) - 0.5),
    fuerza: (s, t) => clamp(1.1 * Math.pow(seVe(s, t), 0.6), 0.1, 1),
  };
}

/** Distancia (0–255, hasta `PIE.hasta` metros) de cada lugar del agua a la piedra que asoma más cerca: ahí bulle la espuma. */
export type PieDePiedra = {
  /** Esquina de la grilla y lo que mide (m), en las coordenadas de la costa. */
  s: number;
  t: number;
  largoS: number;
  largoT: number;
  /** Celdas a lo largo de `t` (ancho de la imagen) y de `s` (alto). */
  ancho: number;
  alto: number;
  data: Uint8Array<ArrayBuffer>;
};
export const PIE = { hasta: 14 } as const;
export function* pieDePiedra(
  bioma: Bioma,
  rocas: readonly Roca[],
  ancho: number,
): Tarea<PieDePiedra> {
  const mar = bioma.mar as NonNullable<Bioma["mar"]>,
    zona = mar.oleaje as NonNullable<typeof mar.oleaje>,
    [s0, s1] = zona.s,
    [t0, t1] = zona.t,
    celda = (t1 - t0) / ancho,
    alto = Math.ceil((s1 - s0) / celda),
    data = new Uint8Array(ancho * alto).fill(255),
    dura = new Uint8Array(ancho * alto);
  for (let i = 0; i < alto; i++) {
    for (let j = 0; j < ancho; j++) {
      const { x, z } = desdeCosta(s0 + (i + 0.5) * celda, t0 + (j + 0.5) * celda),
        off = mar.afuera(x, z);
      if (off > -14 && off < 30 && (bioma.piedra?.(x, z) ?? -Infinity) > mar.nivel - 0.02)
        dura[i * ancho + j] = 1;
    }
    if (i % 12 === 11) yield;
  }
  const alcance = Math.ceil(PIE.hasta / celda),
    /** Anota lo cerca que queda de una piedra de radio `r` todo lo que la rodea. */
    marcar = (i: number, j: number, r: number) => {
      const lejos = alcance + Math.ceil(r / celda);
      for (let a = Math.max(0, Math.floor(i - lejos)); a <= Math.min(alto - 1, i + lejos); a++)
        for (let b = Math.max(0, Math.floor(j - lejos)); b <= Math.min(ancho - 1, j + lejos); b++) {
          const d = Math.max(0, Math.hypot(a - i, b - j) * celda - r) / PIE.hasta,
            k = a * ancho + b;
          if (d < 1) data[k] = Math.min(data[k] as number, Math.round(d * 255));
        }
    };
  for (let i = 0; i < alto; i++) {
    for (let j = 0; j < ancho; j++) {
      const k = i * ancho + j;
      if (!dura[k]) continue;
      data[k] = 0;
      // alcanza con los bordes de la piedra
      if (
        i > 0 &&
        j > 0 &&
        i < alto - 1 &&
        j < ancho - 1 &&
        dura[k - 1] &&
        dura[k + 1] &&
        dura[k - ancho] &&
        dura[k + ancho]
      )
        continue;
      marcar(i, j, celda / 2);
    }
    if (i % 40 === 39) yield;
  }
  for (const p of rocas) {
    if (cimaDe(p) < mar.nivel + 0.05 || p.y > mar.nivel + 0.5) continue;
    const { s, t } = enCosta(p.x, p.z);
    if (s < s0 || s > s1 || t < t0 || t > t1 || mar.afuera(p.x, p.z) < -8) continue;
    marcar((s - s0) / celda - 0.5, (t - t0) / celda - 0.5, p.r * 0.75);
  }
  return { s: s0, t: t0, largoS: alto * celda, largoT: t1 - t0, ancho, alto, data };
}

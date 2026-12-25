import { rng } from "@/lib/landscape";
import type { Color, Planta } from "@/lib/pueblo";
import { cruz, suma, unitario, type Malla, type P3 } from "./puebloMalla";
import { MADERA, por } from "./puebloTintes";

/**
 * Las yucas y los agaves del pueblo y del médano, hoja por hoja. El material del pueblo dibuja solo la cara de adelante, así que cada
 * hoja es una espada cerrada, con su cara de arriba y la de abajo.
 */

/** 2: de cerca, con todas las hojas. 1: las que quedan más allá. 0: en un equipo modesto. */
export type DetalleDePlanta = 0 | 1 | 2;

const YUCA: Color = [0.075, 0.125, 0.042],
  AGAVE: Color = [0.16, 0.215, 0.15],
  SECA: Color = [0.3, 0.235, 0.14],
  FLOR: Color = [0.76, 0.69, 0.47],
  VARA: Color = [0.24, 0.2, 0.09],
  /** Con menos hojas, cada una más ancha: de lejos la planta queda igual de llena. */
  ANCHO_YUCA = [0.13, 0.08, 0.058] as const;

/**
 * Una hoja desde `base` hacia `d`, que baja `cae` metros en la punta. Las del agave son anchas y se doblan (`doblada`); las de la yuca,
 * rectas y duras.
 */
function hoja(
  m: Malla,
  base: P3,
  d: P3,
  largo: number,
  ancho: number,
  cae: number,
  doblada: boolean,
) {
  const l = unitario(Math.abs(d[1]) > 0.97 ? [1, 0, 0] : cruz(d, [0, 1, 0])),
    n = cruz(l, d),
    punta = suma(suma(base, d, largo), [0, -1, 0], cae),
    // la doblada nace más angosta y tiene el ancho mayor antes de la mitad
    pie = doblada ? 0.32 : 0.5,
    a0 = suma(base, l, -ancho * pie),
    a1 = suma(base, l, ancho * pie),
    medio = suma(suma(base, d, largo * 0.46), [0, -1, 0], cae * 0.2),
    b0 = suma(medio, l, -ancho * 0.5),
    b1 = suma(medio, l, ancho * 0.5);
  for (const cara of [1, -1]) {
    // las dos mitades miran un poco para afuera: la hoja es acanalada
    const de = (k: number): P3 =>
        unitario(suma([n[0] * cara, n[1] * cara, n[2] * cara], l, 0.32 * k)),
      ao = cara > 0 ? 1 : 0.7,
      p = [m.punto(a0, de(-1), 0, 0, 0.42), m.punto(a1, de(1), 0, 0, 0.42)];
    if (doblada) p.push(m.punto(b1, de(1), 0, 0, ao), m.punto(b0, de(-1), 0, 0, ao));
    p.push(m.punto(punta, de(0), 0, 0, ao));
    for (const [i, j, k] of doblada
      ? [
          [0, 1, 2],
          [0, 2, 3],
          [3, 2, 4],
        ]
      : [[0, 1, 2]]) {
      const [q, r, t] = [p[i as number], p[j as number], p[k as number]] as [
        number,
        number,
        number,
      ];
      m.triangulo(q, cara > 0 ? r : t, cara > 0 ? t : r);
    }
  }
}
/** Un penacho de hojas que salen de `c` para todos lados, de casi paradas a caídas. */
function roseta(
  m: Malla,
  c: P3,
  o: { hojas: number; largo: number; ancho: number; abre: readonly [number, number]; cae: number },
  color: Color,
  doblada: boolean,
  azar: () => number,
) {
  for (let k = 0; k < o.hojas; k++) {
    // en espiral: ninguna queda justo encima de otra
    const f = (k + 0.5) / o.hojas,
      t = k * 2.39996 + azar() * 0.3,
      alza = o.abre[1] + (o.abre[0] - o.abre[1]) * f ** 0.8 + (azar() - 0.5) * 0.16,
      d: P3 = [Math.cos(alza) * Math.cos(t), Math.sin(alza), Math.cos(alza) * Math.sin(t)];
    m.pinta("liso", por(color, 0.78 + 0.5 * azar()));
    hoja(
      m,
      suma(c, [d[0], 0.4 * d[1], d[2]], o.ancho * 0.5),
      d,
      o.largo * (0.78 + 0.3 * azar()),
      o.ancho,
      o.cae * (0.4 + 0.9 * f) * (0.6 + 0.8 * azar()),
      doblada,
    );
  }
}
/** Una campanita: dos pirámides de cuatro lados unidas por la base. */
function campana(m: Malla, c: P3, r: number, alto: number) {
  const arriba = m.punto([c[0], c[1] + alto * 0.35, c[2]], [0, 1, 0], 0, 0),
    abajo = m.punto([c[0], c[1] - alto * 0.65, c[2]], [0, -1, 0], 0, 0, 0.7),
    ronda = [0, 1, 2, 3].map((k) => {
      const t = (k * Math.PI) / 2,
        n: P3 = [Math.cos(t), 0, Math.sin(t)];
      return m.punto(suma(c, n, r), n, 0, 0);
    });
  for (let k = 0; k < 4; k++) {
    const i = ronda[k] as number,
      j = ronda[(k + 1) % 4] as number;
    m.triangulo(arriba, j, i);
    m.triangulo(abajo, i, j);
  }
}

export function armarPlanta(m: Malla, p: Planta, detalle: DetalleDePlanta) {
  const azar = rng(p.semilla * 449 + 29),
    fina = detalle === 2;
  m.en(p.x, p.y, p.z, p.giro).parte(p.x, p.y + 2, p.z, 0.8, azar());
  if (p.que === "agave") {
    const porte = 0.85 + azar() * 0.4;
    roseta(
      m,
      [0, 0.06, 0],
      {
        hojas: [9, 27, 27][detalle] as number,
        largo: 1.15 * porte,
        ancho: 0.2 * porte,
        abre: [0.12, 1.35],
        cae: 0.2,
      },
      AGAVE,
      detalle > 0,
      azar,
    );
    if (!p.flor) return;
    // la vara de la flor, que da una sola vez, con sus ramas en el tercio de arriba
    const alto = 4.4 + azar() * 1.6;
    m.pinta("liso", VARA);
    m.palo([0, 0, 0], [0.1, alto, 0.06], 0.065, 0.025, fina ? 7 : 4, false);
    const ramas = [5, 8, 13][detalle] as number;
    for (let k = 0; k < ramas; k++) {
      const f = k / (ramas - 1),
        t = k * 2.4,
        y = alto * (0.6 + 0.4 * f),
        r = 0.62 * (1 - 0.72 * f),
        q: P3 = [0.1 * (y / alto) + Math.cos(t) * r, y + 0.12, Math.sin(t) * r];
      m.pinta("liso", VARA);
      if (detalle) m.palo([0.1 * (y / alto), y - 0.06, 0], q, 0.016, 0.01, 4, false);
      m.pinta("liso", [0.34, 0.27, 0.09]);
      campana(m, q, 0.17 * (1 - 0.4 * f), 0.14);
    }
    return;
  }
  const flor = (c: P3, alto: number) => {
    m.pinta("liso", [0.2, 0.13, 0.06]);
    m.palo(c, [c[0], c[1] + alto, c[2]], 0.02, 0.01, 4, false);
    const cuantas = [8, 14, 62][detalle] as number;
    for (let k = 0; k < cuantas; k++) {
      const f = k / cuantas,
        t = k * 2.4,
        r = 0.115 * Math.sin(Math.PI * (0.14 + 0.82 * f)) * (0.55 + 0.6 * azar());
      m.pinta("liso", por(FLOR, 0.82 + azar() * 0.25));
      campana(
        m,
        [c[0] + Math.cos(t) * r, c[1] + alto * (0.42 + 0.58 * f), c[2] + Math.sin(t) * r],
        detalle === 2 ? 0.038 : 0.055,
        detalle === 2 ? 0.095 : 0.13,
      );
    }
  };
  const hojas = [11, 26, 46][detalle] as number;
  if (!p.alto) {
    const largo = 0.55 + azar() * 0.25;
    roseta(
      m,
      [0, 0.05, 0],
      { hojas, largo, ancho: ANCHO_YUCA[detalle] as number, abre: [0.05, 1.45], cae: 0.06 },
      YUCA,
      false,
      azar,
    );
    if (p.flor) flor([0, 0.1, 0], 1.25 + azar() * 0.4);
    return;
  }
  // con tronco: de uno a cuatro, que salen juntos y se abren
  const troncos = 1 + Math.floor(azar() * 3.6);
  for (let k = 0; k < troncos; k++) {
    const t = (k / troncos) * Math.PI * 2 + azar(),
      abre = troncos === 1 ? 0.06 : 0.16 + azar() * 0.2,
      alto = p.alto * (k === 0 ? 1 : 0.55 + azar() * 0.4),
      c: P3 = [Math.cos(t) * abre * alto, alto, Math.sin(t) * abre * alto],
      pie: P3 = [Math.cos(t) * 0.09, -0.15, Math.sin(t) * 0.09];
    m.pinta("madera", por(MADERA, 0.42));
    m.palo(pie, c, 0.1, 0.065, fina ? 8 : 4, false);
    // las hojas secas cuelgan contra el tronco
    roseta(
      m,
      [c[0], c[1] - 0.08, c[2]],
      {
        hojas: [4, 6, 15][detalle] as number,
        largo: 0.42,
        ancho: fina ? 0.045 : 0.1,
        abre: [-1.35, -0.75],
        cae: 0.02,
      },
      SECA,
      false,
      azar,
    );
    roseta(
      m,
      c,
      { hojas, largo: 0.6, ancho: ANCHO_YUCA[detalle] as number, abre: [-0.45, 1.42], cae: 0.08 },
      YUCA,
      false,
      azar,
    );
    if (p.flor && k === 0) flor(c, 0.85);
  }
}

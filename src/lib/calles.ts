import { clamp, smoothstep } from "./landscape";
import { aLaLinea } from "./litoral";

/**
 * Calles y sendas del entorno Punta del Diablo, en las coordenadas de la costa (`s`, hacia el mar; `t`, hacia la derecha). El trazado es
 * inventado. De las fotos de 2025 y 2026 y de las tomas del drone toma que hay una sola avenida asfaltada, que llega de tierra adentro, dobla al
 * pie del médano grande y baja hasta la playa de las barcas; que las demás calles son de balasto rojizo, sin cordón ni vereda; que forman
 * manzanas sobre la ladera y corren largas hacia la punta; que una termina en una explanada sobre las rocas, y que cerca de la playa las tapa
 * la arena.
 */
type Linea = readonly (readonly [number, number])[];
/** Las calles del pueblo, con su ancho (m). La primera pasa por detrás del lote y baja a la playa de las barcas. */
export const CALLES: readonly { ancho: number; puntos: Linea; asfalto?: boolean }[] = [
  {
    ancho: 7,
    puntos: [
      [-120, -300],
      [-86, -210],
      [-62, -130],
      [-52, -70],
      [-50, -20],
      [-48, 22],
      [-38, 52],
      [-16, 76],
      [14, 90],
      [44, 96],
      [70, 92],
    ],
  },
  // la paralela de más arriba
  {
    ancho: 6.4,
    puntos: [
      [-213, -296],
      [-190, -256],
      [-152, -192],
      [-124, -134],
      [-109, -79.4],
      [-105, -24],
      [-107, 39],
      [-93, 84],
      [-58, 132],
    ],
  },
  // hacia la punta
  {
    ancho: 5.6,
    puntos: [
      [14, 90],
      [26, 112],
      [40, 128],
      [62, 134],
      [84, 128],
    ],
  },
  // las que suben la ladera
  {
    ancho: 6,
    puntos: [
      [-48, 22],
      [-84, 34],
      [-130, 44],
      [-189, 50],
    ],
  },
  {
    ancho: 5.6,
    puntos: [
      [-52, -70],
      [-96, -78],
      [-150, -84],
      [-202, -90],
    ],
  },
  // hacia la costa de piedra del otro lado
  {
    ancho: 5.6,
    puntos: [
      [-16, 76],
      [-34, 104],
      [-58, 132],
      [-84, 158],
      [-92, 178],
    ],
  },
  // baja a la playa por el otro extremo de la ensenada
  {
    ancho: 5.6,
    puntos: [
      [-62, -130],
      [-34, -136],
      [-6, -140],
      [30, -144],
    ],
  },
  // la avenida: llega de tierra adentro, dobla junto al médano y se junta con la primera
  {
    ancho: 7.6,
    asfalto: true,
    puntos: [
      [-236, -440],
      [-219, -290],
      [-208, -160],
      [-201, -60],
      [-195, 10],
      [-186, 54],
      [-167, 80],
      [-138, 91],
      [-98, 88],
      [-54, 80],
      [-16, 76],
      [14, 90],
      [36, 95],
    ],
  },
  // al pie del médano grande
  {
    ancho: 5.6,
    puntos: [
      [-142, 91],
      [-180, 101],
      [-224, 106],
      [-270, 122],
      [-322, 156],
      [-380, 206],
    ],
  },
  // entre la paralela y la avenida
  {
    ancho: 5.4,
    puntos: [
      [-152, 46],
      [-154, -20],
      [-158, -84],
      [-176, -140],
      [-207, -176],
    ],
  },
  // del otro lado de la avenida, tierra adentro
  {
    ancho: 5.4,
    puntos: [
      [-226, 106],
      [-242, 60],
      [-248, -10],
      [-252, -90],
      [-262, -190],
    ],
  },
  {
    ancho: 5.2,
    puntos: [
      [-194, 14],
      [-248, 10],
      [-310, 2],
    ],
  },
  // la costanera de la ensenada, detrás del médano bajo
  {
    ancho: 5.2,
    puntos: [
      [-14, -139],
      [-18, -178],
      [-36, -222],
      [-62, -262],
      [-104, -272],
    ],
  },
  // la explanada sobre las rocas, donde termina la calle
  {
    ancho: 25,
    puntos: [
      [-90, 176],
      [-102, 190],
    ],
  },
];
/** La explanada, sin la calle que llega a ella: centro y medio ancho. Ahí se deja el auto para mirar el mar. */
export const EXPLANADA = { s: -96, t: 183, radio: 12 } as const;
/** Senda de arena de la casa a la playa, por el abra del médano. */
export const SENDA: Linea = [
  [13, 3],
  [24, 6],
  [34, 5],
  [46, 7],
  [56, 6],
];

/** Todos los tramos de corrido (inicio, avance e inversa del largo²) y a qué calle van: armar el paisaje pregunta cientos de miles de veces. */
const TRAMOS = Float64Array.from(
    CALLES.flatMap(({ puntos }, calle) =>
      puntos.slice(1).flatMap(([s1, t1], i) => {
        const [s0, t0] = puntos[i] as readonly [number, number],
          ds = s1 - s0,
          dt = t1 - t0;
        return [s0, t0, ds, dt, 1 / (ds * ds + dt * dt), calle];
      }),
    ),
  ),
  ultima = { s: Number.NaN, t: Number.NaN, d: new Float64Array(CALLES.length) };
/** Distancia (m) de un punto al eje de cada calle. Recuerda la última cuenta: suelen preguntar varias veces por el mismo lugar. */
function aLosEjes(ps: number, pt: number): Float64Array {
  const { d } = ultima;
  if (ps === ultima.s && pt === ultima.t) return d;
  d.fill(Infinity);
  for (let i = 0; i < TRAMOS.length; i += 6) {
    const es = ps - (TRAMOS[i] as number),
      et = pt - (TRAMOS[i + 1] as number),
      ds = TRAMOS[i + 2] as number,
      dt = TRAMOS[i + 3] as number,
      k = clamp((es * ds + et * dt) * (TRAMOS[i + 4] as number), 0, 1),
      qs = es - ds * k,
      qt = et - dt * k,
      q = qs * qs + qt * qt,
      calle = TRAMOS[i + 5] as number;
    if (q < (d[calle] as number)) d[calle] = q;
  }
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i] as number);
  ultima.s = ps;
  ultima.t = pt;
  return d;
}

/** Cuánto baja `calleEn` por cada ancho de calle que uno se aparta del medio. En el borde de la calzada vale `BORDE`. */
const CAE = 1 / 0.72;
export const BORDE = 1 - 0.5 * CAE;
/** Qué tan al medio de una calle queda un lugar: 1 en el eje, `BORDE` donde termina el balasto y 0 un poco más allá. */
export function calleEn(s: number, t: number): number {
  const d = aLosEjes(s, t);
  let k = 0;
  for (let i = 0; i < d.length; i++)
    k = Math.max(k, 1 - (CAE * (d[i] as number)) / (CALLES[i] as (typeof CALLES)[number]).ancho);
  return k;
}
/** Lo mismo, solo con las calles asfaltadas. */
export function asfaltoEn(s: number, t: number): number {
  const d = aLosEjes(s, t);
  let k = 0;
  for (let i = 0; i < d.length; i++) {
    const c = CALLES[i] as (typeof CALLES)[number];
    if (c.asfalto) k = Math.max(k, 1 - (CAE * (d[i] as number)) / c.ancho);
  }
  return k;
}
/** Metros desde el borde de la calle más cercana; negativo adentro de la calzada. */
export function aLaCalle(s: number, t: number): number {
  const d = aLosEjes(s, t);
  let k = Infinity;
  for (let i = 0; i < d.length; i++)
    k = Math.min(k, (d[i] as number) - (CALLES[i] as (typeof CALLES)[number]).ancho / 2);
  return k;
}
/** La senda de la casa a la playa (0–1). */
const sendaEn = (s: number, t: number) =>
  s > 8 && s < 60 && Math.abs(t - 5) < 6
    ? 0.7 * (1 - smoothstep(0.5, 1.7, aLaLinea(SENDA, s, t).d))
    : 0;
/** Cuánto lugar dejan a las plantas las calles y la senda (0–1): nada donde se pisa. */
export const fueraDeCamino = (s: number, t: number): number =>
  (1 - smoothstep(0.35 * BORDE, 0.95 * BORDE, calleEn(s, t))) * (1 - sendaEn(s, t));
/** Lo mismo para el pasto corto, que crece hasta el balasto. */
export const hastaElCamino = (s: number, t: number): number =>
  (1 - smoothstep(0.8 * BORDE, 1.3 * BORDE, calleEn(s, t))) * (1 - sendaEn(s, t));

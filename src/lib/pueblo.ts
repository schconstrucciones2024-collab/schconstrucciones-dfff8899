import type { Point } from "@/config/geometry";
import { CALLES, calleEn } from "./calles";
import { desdeCosta, enCosta } from "./costa";
import { fbm, rng, smoothstep } from "./landscape";
import { aLaOrilla } from "./litoral";
import { rectangulo, type Solido } from "./solidos";

/**
 * El pueblo del entorno Punta del Diablo: casas bajas sobre la ladera y entre las piedras de la punta, calles de arena con postes de
 * luz, cercos y barcas en la playa. Las casas son inventadas y sirven solo de fondo: del lugar toman el tipo (techos de quincha y de
 * chapa a dos aguas, paredes blancas, terracota, amarillas o de madera, alguna sobre pilotes) y la altura, que no pasa de los 7,50 m
 * que pide la ordenanza. No copian ninguna casa real ni son obras de SCH.
 *
 * Acá está el reparto, como funciones puras; las mallas se arman en `landscape/puebloGeometria.ts`.
 */

export type Color = readonly [number, number, number];
export type Techo = {
  tipo: "quincha" | "chapa" | "losa";
  /** Cuánto sube por metro hacia la cumbrera; con `aguas: 1`, hacia el fondo. */
  sube: number;
  aguas: 1 | 2;
  alero: number;
  color: Color;
};
export type Casa = {
  x: number;
  z: number;
  /** El frente (+z de la casa) mira hacia (sen giro, cos giro). */
  giro: number;
  /** Medidas del frente y del fondo, y altura de las paredes hasta el alero (m). */
  ancho: number;
  fondo: number;
  muro: number;
  /** La cumbrera va del frente al fondo: el frente es el piñón. */
  pinon: boolean;
  techo: Techo;
  pared: { capa: "revoque" | "madera" | "ladrillo"; color: Color };
  carpinteria: Color;
  postigos: boolean;
  chimenea: boolean;
  galeria: "pergola" | "techada" | null;
  pisos: 1 | 2;
  /** Altura libre sobre pilotes (0 = apoya en el suelo). */
  pilotes: number;
  tanque: boolean;
  /** Altura del piso y hasta dónde bajan los cimientos o los pilotes. */
  piso: number;
  pie: number;
  semilla: number;
};
export type Poste = { x: number; z: number; y: number; alto: number; giro: number; farol: boolean };
/** Dos puntos unidos por un cable que cuelga `comba` metros. */
export type Cable = {
  de: readonly [number, number, number];
  a: readonly [number, number, number];
  comba: number;
};
export type Cerco = { tipo: "tablas" | "alambre"; puntos: Point[]; semilla: number };
export type Barca = {
  x: number;
  z: number;
  y: number;
  /** Hacia dónde apunta la proa: (sen giro, cos giro). `escora`: cuánto se recuesta. */
  giro: number;
  escora: number;
  eslora: number;
  casco: Color;
  franja: Color;
  cabina: Color | null;
  semilla: number;
};
/** Lo suelto en la playa de las barcas. */
export type Bulto = {
  que: "rolo" | "cajon" | "boya" | "red" | "tacho";
  x: number;
  z: number;
  y: number;
  giro: number;
  medida: number;
  semilla: number;
};
export type Pueblo = {
  casas: Casa[];
  postes: Poste[];
  cables: Cable[];
  cercos: Cerco[];
  barcas: Barca[];
  bultos: Bulto[];
  /** ¿Hay algo construido acá, o a menos de `margen` metros (hasta 3)? */
  ocupado: (x: number, z: number, margen?: number) => boolean;
};
/** Cómo es el lugar: alturas desde el piso del lote (la de la piedra, −∞ donde no hay). */
export type Lugar = {
  tierra: (x: number, z: number) => number;
  piedra: (x: number, z: number) => number;
};

/** Altura máxima sobre el terreno que permite la ordenanza de edificación (m). */
export const ALTURA_MAXIMA = 7.5;
/** Las casas empiezan a esta distancia del centro del lote: la de SCH queda siempre sola en su terreno. */
export const LEJOS_DEL_LOTE = 58;

/* ------------------------------------------------------------------------------------------------ casas */

const BLANCO: Color = [0.86, 0.84, 0.79],
  CAL: Color = [0.8, 0.75, 0.65],
  TERRACOTA: Color = [0.52, 0.23, 0.15],
  NARANJA: Color = [0.66, 0.34, 0.16],
  AMARILLO: Color = [0.78, 0.58, 0.26],
  CEMENTO: Color = [0.4, 0.39, 0.37],
  OCRE: Color = [0.62, 0.44, 0.24],
  CELESTE: Color = [0.4, 0.55, 0.62],
  ROSADO: Color = [0.7, 0.47, 0.4],
  VERDE: Color = [0.12, 0.27, 0.18],
  GRIS_MADERA: Color = [0.95, 0.93, 0.9],
  MADERA_OSCURA: Color = [0.5, 0.38, 0.28],
  AZUL: Color = [0.08, 0.2, 0.42],
  LADRILLO: Color = [0.98, 1, 0.86];
const PAREDES: readonly Color[] = [
  BLANCO,
  BLANCO,
  BLANCO,
  CAL,
  CAL,
  TERRACOTA,
  NARANJA,
  AMARILLO,
  CEMENTO,
  OCRE,
  CELESTE,
  ROSADO,
];
const CARPINTERIAS: readonly Color[] = [
  AZUL,
  [0.16, 0.33, 0.3],
  [0.3, 0.17, 0.09],
  [0.75, 0.73, 0.68],
  [0.1, 0.1, 0.1],
  [0.45, 0.1, 0.07],
];
const CHAPAS: readonly Color[] = [
  [0.24, 0.25, 0.26],
  [0.46, 0.47, 0.46],
  [0.56, 0.56, 0.53],
  [0.5, 0.49, 0.46],
  [0.17, 0.28, 0.22],
  [0.36, 0.17, 0.12],
  [0.18, 0.26, 0.36],
];
const QUINCHAS: readonly Color[] = [
  [0.82, 0.76, 0.66],
  [0.7, 0.66, 0.6],
  [0.92, 0.84, 0.7],
  [0.58, 0.53, 0.47],
];

type Modelo = Omit<Casa, "x" | "z" | "giro" | "piso" | "pie">;
/** Una casa al azar entre los tipos del lugar. Las medidas quedan siempre por debajo de `ALTURA_MAXIMA`. */
function modelo(semilla: number): Modelo {
  const azar = rng(semilla * 7919 + 17),
    entre = (a: number, b: number) => a + (b - a) * azar(),
    uno = <T>(xs: readonly T[]): T => xs[Math.floor(azar() * xs.length)] as T,
    tipo = azar(),
    base = {
      semilla,
      carpinteria: uno(CARPINTERIAS),
      postigos: false,
      chimenea: false,
      galeria: null,
      pisos: 1,
      pilotes: 0,
      tanque: azar() < 0.28,
    } satisfies Partial<Modelo>;
  // rancho: paredes blancas y techo de quincha empinado, que baja casi hasta las ventanas
  if (tipo < 0.3) {
    const ancho = entre(4.8, 6.4);
    return {
      ...base,
      ancho,
      fondo: entre(6.4, 9.2),
      muro: entre(2.15, 2.5),
      pinon: azar() < 0.72,
      techo: {
        tipo: "quincha",
        sube: entre(0.92, 1.16),
        aguas: 2,
        alero: 0.5,
        color: uno(QUINCHAS),
      },
      pared: {
        capa: "revoque",
        color: azar() < 0.62 ? uno([BLANCO, CAL, BLANCO]) : uno(PAREDES),
      },
      postigos: azar() < 0.6,
      chimenea: azar() < 0.62,
      galeria: azar() < 0.3 ? "pergola" : null,
      tanque: false,
    };
  }
  // a dos aguas con techo de chapa y altillo, casi siempre con algo de sombra adelante
  if (tipo < 0.56) {
    const ancho = entre(5.4, 7.4);
    return {
      ...base,
      ancho,
      fondo: entre(6.5, 9.5),
      muro: entre(2.5, 3.4),
      pinon: azar() < 0.6,
      techo: {
        tipo: "chapa",
        sube: entre(0.72, 0.98),
        aguas: 2,
        alero: 0.32,
        color: uno(CHAPAS),
      },
      pared: { capa: "revoque", color: uno(PAREDES) },
      postigos: azar() < 0.25,
      chimenea: azar() < 0.55,
      galeria: azar() < 0.4 ? "pergola" : azar() < 0.5 ? "techada" : null,
      tanque: false,
    };
  }
  // cabaña de madera, muchas veces sobre pilotes
  if (tipo < 0.72)
    return {
      ...base,
      ancho: entre(4.2, 5.8),
      fondo: entre(5.2, 7.4),
      muro: entre(2.3, 2.7),
      pinon: azar() < 0.65,
      techo: {
        tipo: azar() < 0.32 ? "quincha" : "chapa",
        sube: entre(0.58, 0.95),
        aguas: 2,
        alero: 0.45,
        color: uno(CHAPAS),
      },
      pared: {
        capa: "madera",
        color: uno([GRIS_MADERA, GRIS_MADERA, MADERA_OSCURA, VERDE, [0.72, 0.71, 0.67], CELESTE]),
      },
      chimenea: azar() < 0.2,
      galeria: azar() < 0.6 ? "techada" : null,
      pilotes: azar() < 0.62 ? entre(0.5, 1.7) : 0,
      tanque: false,
    };
  // de dos plantas, con balcón hacia el mar
  if (tipo < 0.86) {
    const ladrillo = azar() < 0.42;
    return {
      ...base,
      ancho: entre(5.2, 7.2),
      fondo: entre(6, 8.2),
      muro: entre(5, 5.3),
      pinon: true,
      techo: {
        tipo: "chapa",
        sube: entre(0.36, 0.56),
        aguas: 2,
        alero: 0.4,
        color: uno(CHAPAS),
      },
      pared: ladrillo
        ? { capa: "ladrillo", color: LADRILLO }
        : { capa: "revoque", color: uno([BLANCO, AMARILLO, OCRE, CEMENTO, BLANCO, TERRACOTA]) },
      pisos: 2,
      chimenea: azar() < 0.35,
    };
  }
  // caja blanca de techo plano
  return {
    ...base,
    ancho: entre(6, 9.5),
    fondo: entre(5, 7),
    muro: entre(2.9, 3.3),
    pinon: false,
    techo: { tipo: "losa", sube: 0, aguas: 1, alero: 0, color: CAL },
    pared: { capa: "revoque", color: uno([BLANCO, BLANCO, CEMENTO, CAL]) },
    galeria: azar() < 0.5 ? "pergola" : null,
    tanque: azar() < 0.7,
  };
}
/** Altura de la cumbrera sobre el piso (m). */
export const altoDeCasa = (c: Pick<Casa, "muro" | "techo" | "pinon" | "ancho" | "fondo">) =>
  c.techo.tipo === "losa"
    ? c.muro + 0.35
    : c.muro + c.techo.sube * ((c.pinon ? c.ancho : c.fondo) / (c.techo.aguas === 2 ? 2 : 1)) + 0.2;

/** Un punto de la casa (a lo largo del frente, hacia adelante) en el paisaje. */
export const enLaCasa = (c: Pick<Casa, "x" | "z" | "giro">, a: number, b: number): Point => ({
  x: c.x + a * Math.cos(c.giro) + b * Math.sin(c.giro),
  z: c.z - a * Math.sin(c.giro) + b * Math.cos(c.giro),
});
const esquinas = (c: Pick<Casa, "x" | "z" | "giro" | "ancho" | "fondo">, margen = 0): Point[] =>
  (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).map(([a, b]) => enLaCasa(c, a * (c.ancho / 2 + margen), b * (c.fondo / 2 + margen)));
/** Profundidad de la galería, delante del frente (m). */
export const GALERIA = 2.6;

/** Metros a lo largo de una calle, con el lugar y el rumbo en cada uno. */
function alLargo(
  puntos: readonly (readonly [number, number])[],
): (m: number) => { s: number; t: number; ds: number; dt: number } | null {
  return (m) => {
    let resta = m;
    for (let i = 1; i < puntos.length; i++) {
      const [s0, t0] = puntos[i - 1] as readonly [number, number],
        [s1, t1] = puntos[i] as readonly [number, number],
        l = Math.hypot(s1 - s0, t1 - t0);
      if (resta <= l)
        return {
          s: s0 + ((s1 - s0) * resta) / l,
          t: t0 + ((t1 - t0) * resta) / l,
          ds: (s1 - s0) / l,
          dt: (t1 - t0) / l,
        };
      resta -= l;
    }
    return null;
  };
}
/** Giro de una casa cuyo frente mira hacia una dirección de la costa. */
const mirando = (ds: number, dt: number) => {
  const o = desdeCosta(0, 0),
    p = desdeCosta(ds, dt);
  return Math.atan2(p.x - o.x, p.z - o.z);
};
/** Hacia dónde queda el agua más cercana, en la costa. */
function haciaElAgua(s: number, t: number): { ds: number; dt: number } {
  const e = 4,
    gs = aLaOrilla(s + e, t).afuera - aLaOrilla(s - e, t).afuera,
    gt = aLaOrilla(s, t + e).afuera - aLaOrilla(s, t - e).afuera,
    l = Math.hypot(gs, gt) || 1;
  return { ds: gs / l, dt: gt / l };
}

/** Zonas de casas sueltas, lejos de las calles: cuántas, dónde (s0, s1, t0, t1) y qué parte mira al agua. */
const SUELTAS: { cuantas: number; zona: readonly [number, number, number, number] }[] = [
  // sobre la punta, entre las piedras
  { cuantas: 13, zona: [22, 128, 92, 160] },
  // en la ladera que mira a la ensenada
  { cuantas: 15, zona: [-60, 40, -260, -60] },
  // detrás de la costa de piedra del otro lado
  { cuantas: 11, zona: [-116, 14, 132, 226] },
  // loma arriba
  { cuantas: 13, zona: [-190, -72, -130, 130] },
];

function repartirCasas(lugar: Lugar): Casa[] {
  const out: Casa[] = [];
  let semilla = 0;
  const probar = (s: number, t: number, giro: number, m: Modelo): boolean => {
    const { x, z } = desdeCosta(s, t),
      c: Casa = { ...m, x, z, giro, piso: 0, pie: 0 },
      radio = Math.hypot(c.ancho, c.fondo) / 2;
    if (Math.hypot(x, z) < LEJOS_DEL_LOTE + radio) return false;
    // entre el lote y el mar no hay ninguna: la vista queda abierta
    if (s > -12 && Math.abs(t) < 54 + radio) return false;
    if (
      out.some((o) => Math.hypot(o.x - x, o.z - z) < radio + Math.hypot(o.ancho, o.fondo) / 2 + 2.4)
    )
      return false;
    const { afuera, roca } = aLaOrilla(s, t);
    if (-afuera < (roca > 0.6 ? 17 : 54)) return false;
    const pies = [
      ...esquinas(c, 0.3),
      enLaCasa(c, 0, c.fondo / 2 + (c.galeria ? GALERIA : 1.2)),
      c,
    ];
    let bajo = Infinity,
      alto = -Infinity;
    for (const p of pies) {
      const q = enCosta(p.x, p.z);
      if (calleEn(q.s, q.t) > 0.04) return false;
      const y = lugar.tierra(p.x, p.z);
      // sobre la piedra sí, si asoma poco: la casa se apoya arriba
      const r = lugar.piedra(p.x, p.z);
      if (r > y + 0.7) return false;
      bajo = Math.min(bajo, y);
      alto = Math.max(alto, y, r);
    }
    if (alto - bajo > (c.pilotes ? 2.6 : 1.7)) return false;
    c.piso = alto + (c.pilotes || 0.14);
    c.pie = bajo - 0.5;
    if (altoDeCasa(c) + c.piso - lugar.tierra(x, z) > ALTURA_MAXIMA) return false;
    out.push(c);
    return true;
  };
  const azar = rng(20261225);
  for (const { ancho, puntos } of CALLES) {
    const lugarEn = alLargo(puntos);
    for (const lado of [1, -1])
      for (let m = 6 + azar() * 6; ;) {
        const p = lugarEn(m);
        if (!p) break;
        const casa = modelo(++semilla),
          retiro = ancho / 2 + 2.6 + azar() * 4 + casa.fondo / 2 + (casa.galeria ? GALERIA : 0),
          // al costado de la calle: la normal del rumbo
          ns = -p.dt * lado,
          nt = p.ds * lado,
          s = p.s + ns * retiro,
          t = p.t + nt * retiro,
          lejos = Math.hypot(s, t);
        m += casa.ancho + 3.5 + azar() * 7;
        if (lejos > 190 && azar() < (lejos - 190) / 200) continue;
        probar(s, t, mirando(-ns, -nt) + (azar() - 0.5) * 0.12, casa);
      }
  }
  for (const { cuantas, zona } of SUELTAS)
    for (let hechas = 0, i = 0; hechas < cuantas && i < 400; i++) {
      const s = zona[0] + azar() * (zona[1] - zona[0]),
        t = zona[2] + azar() * (zona[3] - zona[2]),
        agua = haciaElAgua(s, t),
        casa = modelo(semilla + 1);
      if (!probar(s, t, mirando(agua.ds, agua.dt) + (azar() - 0.5) * 0.5, casa)) {
        if (i % 9 === 8) semilla++;
        continue;
      }
      semilla++;
      hechas++;
    }
  return out;
}

/* ------------------------------------------------------------------------------------------------ postes, cercos y barcas */

/** Postes de madera a un costado de cada calle, con los cables entre uno y otro. */
function repartirPostes(lugar: Lugar): { postes: Poste[]; cables: Cable[] } {
  const postes: Poste[] = [],
    cables: Cable[] = [],
    azar = rng(4471);
  for (const [n, { ancho, puntos }] of CALLES.entries()) {
    const lugarEn = alLargo(puntos),
      alCostado = (m: number) => {
        const p = lugarEn(m),
          d = ancho / 2 + 0.9;
        return p && { ...p, s: p.s - p.dt * d, t: p.t + p.ds * d };
      };
    let antes: Poste | null = null;
    for (let m = n === 0 ? 8 : 24, i = 0; ; m += 27 + azar() * 5, i++) {
      let p = alCostado(m);
      // en una esquina, el poste se corre hasta salir de la otra calle
      while (p && calleEn(p.s, p.t) > 0.3) p = alCostado((m += 1.5));
      if (!p) break;
      const { s, t } = p,
        { x, z } = desdeCosta(s, t);
      if (-aLaOrilla(s, t).afuera < 30) break;
      const y = Math.max(lugar.tierra(x, z), lugar.piedra(x, z)),
        poste: Poste = {
          x,
          z,
          y,
          alto: 7.2 + azar() * 0.6,
          giro: mirando(p.ds, p.dt) + (azar() - 0.5) * 0.08,
          farol: i % 2 === 1,
        };
      if (antes) {
        const largo = Math.hypot(poste.x - antes.x, poste.z - antes.z);
        for (const lado of [-0.55, 0, 0.55])
          cables.push({ de: puntaDe(antes, lado), a: puntaDe(poste, lado), comba: largo * 0.022 });
      }
      postes.push(poste);
      antes = poste;
    }
  }
  return { postes, cables };
}
/** Dónde se agarra un cable en la cruceta de un poste. */
const puntaDe = (p: Poste, lado: number): [number, number, number] => [
  p.x + Math.cos(p.giro) * lado,
  p.y + p.alto - 0.42 + (lado === 0 ? 0.5 : 0.16),
  p.z - Math.sin(p.giro) * lado,
];

/** Cercos al frente de algunas casas: de tablas gastadas o de palos y alambre. */
function repartirCercos(casas: readonly Casa[]): Cerco[] {
  const out: Cerco[] = [];
  for (const c of casas) {
    const azar = rng(c.semilla * 131 + 5),
      tablas = azar() < 0.16;
    if (!tablas && azar() > 0.34) continue;
    const a = c.ancho / 2 + 2 + azar() * 2,
      b = c.fondo / 2 + (c.galeria ? GALERIA : 0) + 1.5 + azar(),
      atras = -c.fondo / 2 + azar() * 3,
      puntos = [
        enLaCasa(c, -a, atras),
        enLaCasa(c, -a, b),
        enLaCasa(c, a, b),
        enLaCasa(c, a, atras),
      ];
    // si pisa una calle u otra casa, no va
    if (
      puntos.some((p) => {
        const q = enCosta(p.x, p.z);
        return calleEn(q.s, q.t) > 0.05;
      }) ||
      casas.some(
        (o) =>
          o !== c &&
          puntos.some(
            (p) => Math.hypot(p.x - o.x, p.z - o.z) < Math.hypot(o.ancho, o.fondo) / 2 + 0.8,
          ),
      )
    )
      continue;
    // el frente queda abierto para entrar
    const medio = 0.9;
    out.push(
      {
        tipo: tablas ? "tablas" : "alambre",
        puntos: [puntos[0], puntos[1], enLaCasa(c, -medio, b)] as Point[],
        semilla: c.semilla,
      },
      {
        tipo: tablas ? "tablas" : "alambre",
        puntos: [enLaCasa(c, medio, b), puntos[2], puntos[3]] as Point[],
        semilla: c.semilla + 1,
      },
    );
  }
  return out;
}

const ROJO: Color = [0.3, 0.045, 0.03],
  OXIDO: Color = [0.5, 0.13, 0.04];
/** Barcas de pesca en la arena, al reparo de la punta. */
const BARCAS: readonly (Omit<Barca, "x" | "z" | "y"> & { s: number; t: number })[] = [
  {
    s: 75,
    t: 45,
    giro: 0.35,
    escora: 0.05,
    eslora: 7.6,
    casco: ROJO,
    franja: BLANCO,
    cabina: BLANCO,
    semilla: 1,
  },
  {
    s: 72,
    t: 52.5,
    giro: 0.18,
    escora: -0.06,
    eslora: 8.2,
    casco: OXIDO,
    franja: AMARILLO,
    cabina: AMARILLO,
    semilla: 2,
  },
  {
    s: 66,
    t: 55,
    giro: -0.2,
    escora: 0.04,
    eslora: 7,
    casco: [0.07, 0.16, 0.3],
    franja: BLANCO,
    cabina: BLANCO,
    semilla: 3,
  },
  {
    s: 64,
    t: 46,
    giro: 0.5,
    escora: 0.08,
    eslora: 6.2,
    casco: ROJO,
    franja: AMARILLO,
    cabina: null,
    semilla: 4,
  },
  {
    s: 69,
    t: 38.5,
    giro: 0.12,
    escora: -0.04,
    eslora: 7.4,
    casco: [0.06, 0.2, 0.16],
    franja: BLANCO,
    cabina: BLANCO,
    semilla: 5,
  },
  {
    s: 71,
    t: 89.5,
    giro: -0.3,
    escora: 0.05,
    eslora: 6.6,
    casco: OXIDO,
    franja: BLANCO,
    cabina: null,
    semilla: 6,
  },
];

function ponerBarcas(lugar: Lugar): { barcas: Barca[]; bultos: Bulto[] } {
  const barcas = BARCAS.map(({ s, t, giro, ...b }): Barca => {
      const { x, z } = desdeCosta(s, t),
        hacia = mirando(-Math.cos(giro), Math.sin(giro));
      return { ...b, x, z, giro: hacia, y: lugar.tierra(x, z) };
    }),
    azar = rng(9091),
    bultos: Bulto[] = [],
    poner = (que: Bulto["que"], s: number, t: number, medida: number, giro = azar() * Math.PI) => {
      const { x, z } = desdeCosta(s, t),
        y = lugar.tierra(x, z);
      if (lugar.piedra(x, z) > y - 0.1) return;
      if (barcas.some((b) => Math.hypot(b.x - x, b.z - z) < 1.7)) return;
      bultos.push({ que, x, z, y, giro, medida, semilla: bultos.length });
    };
  // los rolos sobre los que se arrastran las barcas, atravesados a lo largo del camino al agua
  for (const b of BARCAS)
    for (let k = 0; k < 4; k++)
      poner(
        "rolo",
        b.s + 5.5 + k * 1.9 + azar() * 0.8,
        b.t + (azar() - 0.5) * 1.4,
        1.9 + azar() * 0.7,
        mirando(1, 0) + (azar() - 0.5) * 0.5,
      );
  for (const [que, s, t, medida] of [
    ["cajon", 69.2, 48.4, 0.55],
    ["cajon", 69.7, 49, 0.55],
    ["cajon", 68.7, 49.1, 0.55],
    ["cajon", 61.4, 51.6, 0.55],
    ["cajon", 61.9, 52.3, 0.55],
    ["red", 70.6, 47.6, 1.25],
    ["red", 62.4, 41.6, 1.5],
    ["red", 72.4, 40.9, 1.05],
    ["boya", 71.6, 48.8, 0.17],
    ["boya", 71.9, 49.3, 0.17],
    ["boya", 63.6, 42.8, 0.2],
    ["boya", 63, 43.2, 0.17],
    ["boya", 73.3, 41.8, 0.17],
    ["tacho", 60.6, 50.7, 0.3],
    ["tacho", 68, 47.9, 0.3],
  ] as const)
    poner(que, s, t, medida);
  return { barcas, bultos };
}

/* ------------------------------------------------------------------------------------------------ todo junto */

const CELDA = 12;
/** Arma el pueblo entero. Es siempre el mismo. */
export function crearPueblo(lugar: Lugar): Pueblo {
  const casas = repartirCasas(lugar),
    { postes, cables } = repartirPostes(lugar),
    cercos = repartirCercos(casas),
    { barcas, bultos } = ponerBarcas(lugar),
    grilla = new Map<
      string,
      { x: number; z: number; c: number; s: number; a: number; b: number }[]
    >(),
    anotar = (x: number, z: number, giro: number, a: number, b: number) => {
      const o = { x, z, c: Math.cos(giro), s: Math.sin(giro), a, b },
        r = Math.hypot(a, b) + 3;
      for (let i = Math.floor((x - r) / CELDA); i <= Math.floor((x + r) / CELDA); i++)
        for (let j = Math.floor((z - r) / CELDA); j <= Math.floor((z + r) / CELDA); j++) {
          const k = `${i}:${j}`,
            l = grilla.get(k);
          if (l) l.push(o);
          else grilla.set(k, [o]);
        }
    };
  for (const c of casas) {
    const g = c.galeria ? GALERIA : 0,
      p = enLaCasa(c, 0, g / 2);
    anotar(p.x, p.z, c.giro, c.ancho / 2 + 0.9, (c.fondo + g) / 2 + 0.9);
  }
  for (const b of barcas) anotar(b.x, b.z, b.giro, 1.8, b.eslora / 2 + 1);
  return {
    casas,
    postes,
    cables,
    cercos,
    barcas,
    bultos,
    ocupado: (x, z, margen = 0) =>
      grilla.get(`${Math.floor(x / CELDA)}:${Math.floor(z / CELDA)}`)?.some((o) => {
        const dx = x - o.x,
          dz = z - o.z;
        return (
          Math.abs(dx * o.c - dz * o.s) < o.a + margen &&
          Math.abs(dx * o.s + dz * o.c) < o.b + margen
        );
      }) ?? false,
  };
}

/** Todo lo que frena a quien camina por el pueblo, en las coordenadas del paisaje. */
export function solidosDelPueblo(p: Pueblo): Solido[] {
  const out: Solido[] = [];
  for (const c of p.casas) {
    const alto = c.piso + altoDeCasa(c);
    // sobre pilotes altos se pasa por debajo; el piso frena si queda a menos de la altura de una persona
    out.push({ ring: esquinas(c), y0: c.pilotes > 1.9 ? c.piso - 0.3 : c.pie, y1: alto });
  }
  for (const { tipo, puntos } of p.cercos)
    for (let i = 1; i < puntos.length; i++) {
      const a = puntos[i - 1] as Point,
        b = puntos[i] as Point,
        l = Math.hypot(b.x - a.x, b.z - a.z);
      out.push({
        ring: rectangulo(
          (a.x + b.x) / 2,
          (a.z + b.z) / 2,
          l / 2,
          0.05,
          Math.atan2(b.z - a.z, b.x - a.x),
        ),
        y0: -40,
        y1: tipo === "tablas" ? 40 : 39,
      });
    }
  for (const b of p.barcas) {
    const s = Math.sin(b.giro),
      c = Math.cos(b.giro),
      l = b.eslora / 2;
    out.push({
      ring: (
        [
          [0, 1],
          [0.75, 0.45],
          [1, 0],
          [0.85, -0.7],
          [0.55, -1],
          [-0.55, -1],
          [-0.85, -0.7],
          [-1, 0],
          [-0.75, 0.45],
        ] as const
      ).map(([a, q]) => ({ x: b.x + a * 1.15 * c + q * l * s, z: b.z - a * 1.15 * s + q * l * c })),
      y0: b.y - 1,
      y1: b.y + 1.5,
    });
  }
  return out;
}
/** Altura que piden las casas en un punto, para que la cámara no las atraviese; −∞ si ahí no hay ninguna. */
export function techoDelPueblo(p: Pueblo, x: number, z: number): number {
  let y = -Infinity;
  for (const c of p.casas) {
    const dx = x - c.x,
      dz = z - c.z;
    if (dx * dx + dz * dz > 196) continue;
    const s = Math.sin(c.giro),
      k = Math.cos(c.giro),
      // metros desde el borde del techo, y cuánto se sube al acercarse
      d = Math.max(
        Math.abs(dx * k - dz * s) - c.ancho / 2 - c.techo.alero,
        Math.abs(dx * s + dz * k) - c.fondo / 2 - c.techo.alero,
      );
    if (d < 2) y = Math.max(y, c.piso + altoDeCasa(c) * (1 - smoothstep(0, 2, d)));
  }
  return y;
}
/** Variación suave para que lo mismo no se vea igual en dos lugares (0–1). */
export const manchaDelPueblo = (x: number, z: number) => fbm(x * 0.09 + 3, z * 0.09 - 5, 2, 503);

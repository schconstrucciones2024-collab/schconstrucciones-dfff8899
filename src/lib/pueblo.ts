import type { Point } from "@/config/geometry";
import { CALLES, EXPLANADA, aLaCalle, calleEn } from "./calles";
import { desdeCosta, enCosta } from "./costa";
import { fbm, rng, smoothstep } from "./landscape";
import { aLaOrilla } from "./litoral";
import { rectangulo, type Solido } from "./solidos";

/**
 * El pueblo del entorno Punta del Diablo: casas bajas sobre la ladera y entre las piedras de la punta, una avenida y calles de balasto con
 * postes de luz, cercos, autos estacionados y barcas en la playa. Las casas son inventadas y sirven solo de fondo. Del lugar toman la altura,
 * que no pasa de los 7,50 m que pide la ordenanza, lo chicas y juntas que están, y la mezcla que se ve en las fotos y en las tomas aéreas de
 * 2025 y 2026: una parte blancas y el resto de colores, techos de chapa roja, gris oscura, verde, azul o naranja, quinchas ya grises, cajas
 * de techo plano, casas a un agua y cabañas de a tres, iguales y en fila. No copian ninguna casa real ni son obras de SCH.
 *
 * Acá está el reparto, como funciones puras; las mallas se arman en `landscape/puebloGeometria.ts`.
 */

export type Color = readonly [number, number, number];
export type Techo = {
  tipo: "quincha" | "chapa" | "losa";
  /** Cuánto sube por metro hacia la cumbrera; con `aguas: 1`, hacia el frente. */
  sube: number;
  aguas: 1 | 2 | 4;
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
  /** Un cuerpo bajo de techo plano pegado al costado (1 = derecha, −1 = izquierda), corrido `corre` metros hacia adelante. */
  ala: { lado: 1 | -1; ancho: number; fondo: number; muro: number; corre: number } | null;
  /** Altura del piso y hasta dónde bajan los cimientos o los pilotes. */
  piso: number;
  pie: number;
  semilla: number;
};
export type Poste = {
  x: number;
  z: number;
  y: number;
  alto: number;
  giro: number;
  farol: boolean;
  /** Madera curada, casi negra (0), o ya gris de sol (1). */
  lavado: number;
};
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
  /** La pieza que sube por la proa. */
  roda: Color;
  cabina: Color | null;
  semilla: number;
};
/** Guinche de hierro con el que se sacan las barcas del agua: mira hacia su barca. `soga`: dónde se ata, en la proa. */
export type Guinche = {
  x: number;
  z: number;
  y: number;
  giro: number;
  soga: readonly [number, number, number];
  semilla: number;
};
/** Lo suelto en la playa de las barcas. */
export type Bulto = {
  que: "rolo" | "cajon" | "boya" | "red" | "tacho" | "palenque";
  x: number;
  z: number;
  y: number;
  giro: number;
  medida: number;
  semilla: number;
};
/** Lo que la gente planta al lado de las casas y ya crece solo en el médano: yucas, con tronco (`alto` > 0) o sin él, y agaves. */
export type Planta = {
  que: "yuca" | "agave";
  x: number;
  z: number;
  y: number;
  giro: number;
  alto: number;
  flor: boolean;
  semilla: number;
};
/** Lo que queda estacionado al costado de las calles y en la explanada. */
export type Auto = {
  que: "auto" | "camioneta" | "rodante";
  x: number;
  z: number;
  y: number;
  /** Hacia dónde apunta el frente: (sen giro, cos giro). */
  giro: number;
  color: Color;
  semilla: number;
};
export type Pueblo = {
  casas: Casa[];
  autos: Auto[];
  postes: Poste[];
  cables: Cable[];
  /** Los cables que bajan de un poste a cada casa. */
  acometidas: Cable[];
  cercos: Cerco[];
  barcas: Barca[];
  guinches: Guinche[];
  bultos: Bulto[];
  plantas: Planta[];
  /** Los butiás de los jardines. Se dibujan con los árboles del paisaje. */
  palmas: { x: number; z: number; porte: number }[];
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

// los blancos, ya curtidos por el sol y la sal
const BLANCO: Color = [0.68, 0.66, 0.62],
  CAL: Color = [0.58, 0.52, 0.43],
  CEMENTO: Color = [0.34, 0.335, 0.325],
  TERRACOTA: Color = [0.52, 0.2, 0.12],
  NARANJA: Color = [0.56, 0.23, 0.1],
  AMARILLO: Color = [0.68, 0.49, 0.2],
  OCRE: Color = [0.5, 0.35, 0.2],
  TURQUESA: Color = [0.2, 0.43, 0.41],
  AZULADO: Color = [0.15, 0.27, 0.45],
  ROSADO: Color = [0.6, 0.33, 0.34],
  LIMA: Color = [0.3, 0.5, 0.14],
  VERDE: Color = [0.12, 0.27, 0.18],
  AZUL: Color = [0.08, 0.2, 0.42],
  LADRILLO: Color = [0.98, 1, 0.86];
/** Elige entre opciones con peso. */
type Pesadas<T> = readonly (readonly [number, T])[];
const PAREDES: Pesadas<Color> = [
  [30, BLANCO],
  [17, CAL],
  [17, CEMENTO],
  [6, TURQUESA],
  [6, AZULADO],
  [5, ROSADO],
  [6, TERRACOTA],
  [5, NARANJA],
  [5, AMARILLO],
  [3, OCRE],
  [2, LIMA],
];
/** Tintes de las tablas: la foto es gris. Al natural, lavadas por el sol o pintadas. */
const TABLAS: Pesadas<Color> = [
  [3, [1.12, 0.68, 0.38]],
  [4, [0.95, 0.38, 0.2]],
  [3, [0.62, 0.38, 0.22]],
  [3, [0.95, 0.93, 0.9]],
  [1, [0.5, 1.45, 1.35]],
  [1, [0.24, 0.62, 0.42]],
  [1, [0.24, 0.55, 1.15]],
  [1, [0.86, 0.17, 0.13]],
  [1, [2, 1.95, 1.85]],
];
const CARPINTERIAS: readonly Color[] = [
  AZUL,
  [0.16, 0.33, 0.3],
  [0.3, 0.17, 0.09],
  [0.75, 0.73, 0.68],
  [0.75, 0.73, 0.68],
  [0.1, 0.1, 0.1],
  [0.45, 0.1, 0.07],
];
const CHAPAS: Pesadas<Color> = [
  // galvanizadas ya opacas, grises oscuras y alguna blanca
  [12, [0.43, 0.43, 0.42]],
  [10, [0.3, 0.31, 0.32]],
  [14, [0.15, 0.155, 0.17]],
  [3, [0.72, 0.72, 0.7]],
  // coloradas, terracota y bordó
  [14, [0.5, 0.06, 0.055]],
  [9, [0.5, 0.17, 0.09]],
  [7, [0.29, 0.045, 0.055]],
  // naranjas, verdes y azules
  [6, [0.62, 0.22, 0.07]],
  [6, [0.09, 0.28, 0.17]],
  [4, [0.06, 0.18, 0.1]],
  [7, [0.06, 0.17, 0.37]],
  [4, [0.12, 0.3, 0.43]],
  [4, [0.3, 0.17, 0.1]],
];
/** La paja nueva es rubia; con los años se pone gris y junta verdín. */
const QUINCHAS: readonly Color[] = [
  [0.46, 0.42, 0.41],
  [0.37, 0.34, 0.34],
  [0.52, 0.46, 0.42],
  [0.43, 0.44, 0.31],
  [0.7, 0.61, 0.49],
];

type Modelo = Omit<Casa, "x" | "z" | "giro" | "piso" | "pie">;
type Tipo =
  "rancho" | "alpina" | "dosAguas" | "dosPlantas" | "unAgua" | "caja" | "cajaAlta" | "cuatroAguas";
/** Cuántas hay de cada tipo, contadas a ojo en las vistas aéreas de julio de 2025. */
const TIPOS: Pesadas<Tipo> = [
  [22, "rancho"],
  [6, "alpina"],
  [18, "dosAguas"],
  [14, "dosPlantas"],
  [13, "unAgua"],
  [11, "caja"],
  [11, "cajaAlta"],
  [6, "cuatroAguas"],
];
/** Una casa al azar entre los tipos del lugar. Las medidas quedan siempre por debajo de `ALTURA_MAXIMA`. */
function modelo(semilla: number, de: Pesadas<Tipo> = TIPOS): Modelo {
  const azar = rng(semilla * 7919 + 17),
    entre = (a: number, b: number) => a + (b - a) * azar(),
    uno = <T>(xs: readonly T[]): T => xs[Math.floor(azar() * xs.length)] as T,
    pesada = <T>(xs: Pesadas<T>): T => {
      let k = azar() * xs.reduce((a, [p]) => a + p, 0);
      for (const [p, x] of xs) if ((k -= p) < 0) return x;
      return (xs[0] as readonly [number, T])[1];
    },
    revoque = (): Casa["pared"] => ({ capa: "revoque", color: pesada(PAREDES) }),
    tablas = (): Casa["pared"] => ({ capa: "madera", color: pesada(TABLAS) }),
    tipo = pesada(de),
    base = {
      semilla,
      carpinteria: uno(CARPINTERIAS),
      postigos: false,
      chimenea: false,
      galeria: null,
      pisos: 1,
      pilotes: 0,
      tanque: false,
      ala: null,
    } satisfies Partial<Modelo>,
    chapa = (aguas: 1 | 2 | 4, sube: number, alero: number): Techo => ({
      tipo: "chapa",
      sube,
      aguas,
      alero,
      color: pesada(CHAPAS),
    }),
    /** Un cuerpo bajo al costado: un dormitorio, un depósito o un estar que se sumó después. */
    ala = (fondo: number, muro: number): Casa["ala"] => {
      const suFondo = fondo * entre(0.5, 0.85);
      return {
        lado: azar() < 0.5 ? 1 : -1,
        ancho: entre(2.4, 4.2),
        fondo: suFondo,
        muro,
        corre: ((fondo - suFondo) / 2) * entre(-0.9, 0.9),
      };
    };
  switch (tipo) {
    // rancho: paredes claras y techo de quincha empinado, que baja casi hasta las ventanas
    case "rancho":
      return {
        ...base,
        ancho: entre(4.8, 6.6),
        fondo: entre(6.4, 9.2),
        muro: entre(2.15, 2.5),
        pinon: azar() < 0.66,
        techo: {
          tipo: "quincha",
          sube: entre(0.92, 1.16),
          aguas: 2,
          alero: 0.5,
          color: uno(QUINCHAS),
        },
        pared:
          azar() < 0.18
            ? tablas()
            : azar() < 0.6
              ? { capa: "revoque", color: uno([BLANCO, CAL, BLANCO]) }
              : revoque(),
        postigos: azar() < 0.42,
        chimenea: azar() < 0.62,
        galeria: azar() < 0.3 ? "pergola" : null,
      };
    // alpina: el techo llega casi al piso
    case "alpina": {
      const deChapa = azar() < 0.65;
      return {
        ...base,
        ancho: entre(4.3, 5.4),
        fondo: entre(5.4, 7.4),
        muro: entre(0.34, 0.5),
        pinon: true,
        techo: deChapa
          ? {
              ...chapa(2, entre(1.6, 1.95), 0.12),
              color: uno([
                [0.5, 0.055, 0.07],
                [0.31, 0.04, 0.06],
                [0.07, 0.29, 0.19],
                [0.2, 0.21, 0.24],
              ]),
            }
          : { tipo: "quincha", sube: entre(1.5, 1.8), aguas: 2, alero: 0.1, color: uno(QUINCHAS) },
        pared: azar() < 0.65 ? tablas() : { capa: "revoque", color: BLANCO },
        chimenea: azar() < 0.2,
      };
    }
    // a dos aguas con techo de chapa y altillo; muchas de madera y algunas sobre pilotes
    case "dosAguas": {
      const deMadera = azar() < 0.4;
      return {
        ...base,
        ancho: entre(4.6, 7),
        fondo: entre(5.6, 9),
        muro: entre(2.4, 3.3),
        pinon: azar() < 0.6,
        techo: chapa(2, entre(0.5, 0.92), 0.36),
        pared: deMadera ? tablas() : revoque(),
        postigos: !deMadera && azar() < 0.14,
        chimenea: azar() < 0.34,
        galeria: azar() < 0.3 ? "pergola" : azar() < 0.55 ? "techada" : null,
        pilotes: deMadera && azar() < 0.5 ? entre(0.5, 1.6) : 0,
      };
    }
    // de dos plantas, con balcón hacia la calle o el mar
    case "dosPlantas":
      return {
        ...base,
        ancho: entre(5, 7),
        fondo: entre(5.8, 8.2),
        muro: entre(4.95, 5.25),
        pinon: azar() < 0.8,
        techo: chapa(2, entre(0.34, 0.56), 0.4),
        pared:
          azar() < 0.24
            ? { capa: "ladrillo", color: LADRILLO }
            : azar() < 0.24
              ? tablas()
              : revoque(),
        pisos: 2,
        chimenea: azar() < 0.3,
      };
    // a un agua: el lado alto, muy vidriado, mira a la calle o al mar
    case "unAgua": {
      const alta = azar() < 0.42,
        deMadera = azar() < 0.5,
        fondo = entre(5, 7.2);
      return {
        ...base,
        ancho: entre(4.8, 7.6),
        fondo,
        muro: alta ? entre(4.7, 5) : entre(2.35, 2.6),
        pinon: false,
        techo: chapa(1, alta ? entre(0.1, 0.17) : entre(0.14, 0.28), 0.7),
        pared: deMadera ? tablas() : revoque(),
        chimenea: azar() < 0.25,
        galeria: !alta && azar() < 0.35 ? "pergola" : null,
        pisos: alta ? 2 : 1,
        pilotes: deMadera && !alta && azar() < 0.4 ? entre(0.5, 1.4) : 0,
      };
    }
    // cajas de techo plano, casi siempre blancas y de a varios cuerpos
    case "caja": {
      const fondo = entre(5, 7),
        muro = entre(2.85, 3.3);
      return {
        ...base,
        ancho: entre(5.4, 8.6),
        fondo,
        muro,
        pinon: false,
        techo: { tipo: "losa", sube: 0, aguas: 1, alero: 0, color: CAL },
        pared: { capa: "revoque", color: azar() < 0.55 ? BLANCO : pesada(PAREDES) },
        galeria: azar() < 0.42 ? "pergola" : null,
        chimenea: azar() < 0.3,
        tanque: azar() < 0.6,
        ala: azar() < 0.4 ? ala(fondo, muro - 0.45) : null,
      };
    }
    case "cajaAlta": {
      const fondo = entre(5, 7.4);
      return {
        ...base,
        ancho: entre(4.8, 7),
        fondo,
        muro: entre(5.25, 5.7),
        pinon: false,
        techo: { tipo: "losa", sube: 0, aguas: 1, alero: 0, color: CAL },
        pared: { capa: "revoque", color: azar() < 0.55 ? BLANCO : pesada(PAREDES) },
        pisos: 2,
        chimenea: azar() < 0.3,
        tanque: azar() < 0.55,
        ala: azar() < 0.62 ? ala(fondo, entre(2.55, 2.75)) : null,
      };
    }
    // de dos plantas y techo a cuatro aguas
    case "cuatroAguas":
      return {
        ...base,
        ancho: entre(5, 6.8),
        fondo: entre(5, 7.2),
        muro: entre(5, 5.25),
        pinon: false,
        techo: chapa(4, entre(0.4, 0.52), 0.5),
        pared: { capa: "revoque", color: uno([BLANCO, CEMENTO, CAL, BLANCO, OCRE]) },
        pisos: 2,
      };
  }
}
/** Las cabañas que se alquilan van muchas veces de a tres, iguales y en fila. */
const CABANAS: Pesadas<Tipo> = [
  [3, "alpina"],
  [4, "dosAguas"],
  [2, "unAgua"],
];
const cabana = (semilla: number): Modelo => ({
  ...modelo(semilla, CABANAS),
  ancho: 4.4 + rng(semilla)() * 0.7,
  galeria: null,
  pilotes: 0,
});

/** Los cuerpos de una casa: el principal y, si tiene, el del costado. */
export function cuerposDe(c: Casa): readonly Casa[] {
  if (!c.ala) return [c];
  const { lado, ancho, fondo, muro, corre } = c.ala,
    { x, z } = enLaCasa(c, (lado * (c.ancho + ancho)) / 2, corre);
  return [
    c,
    {
      ...c,
      x,
      z,
      ancho,
      fondo,
      muro,
      pinon: false,
      techo: { tipo: "losa", sube: 0, aguas: 1, alero: 0, color: CAL },
      postigos: false,
      chimenea: false,
      galeria: null,
      pisos: 1,
      pilotes: 0,
      tanque: false,
      ala: null,
      semilla: c.semilla + 40_000,
    },
  ];
}
/** Altura del techo sobre el piso, por debajo, a `a` metros del medio del frente y `b` hacia adelante. */
export function altoDelTecho(c: Casa, a: number, b: number): number {
  const { tipo, aguas, sube } = c.techo,
    delCostado = c.ancho / 2 - Math.abs(a),
    delFrente = c.fondo / 2 - Math.abs(b);
  if (tipo === "losa") return c.muro + 0.35;
  return (
    c.muro +
    sube *
      (aguas === 1
        ? b + c.fondo / 2
        : aguas === 4
          ? Math.min(delCostado, delFrente)
          : c.pinon
            ? delCostado
            : delFrente)
  );
}
/** Altura de lo más alto del techo sobre el piso (m). */
export const altoDeCasa = (c: Casa) =>
  c.techo.tipo === "losa"
    ? c.muro + 0.35
    : altoDelTecho(c, 0, c.techo.aguas === 1 ? c.fondo / 2 : 0) + 0.2;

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

/** Un lugar de una calle y el rumbo que lleva ahí. */
type EnLaCalle = { s: number; t: number; ds: number; dt: number };
/** Metros a lo largo de una calle, con el lugar y el rumbo en cada uno. */
function alLargo(puntos: readonly (readonly [number, number])[]): (m: number) => EnLaCalle | null {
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

/** ¿Se tocan dos plantas rectangulares? No, si una recta paralela a alguno de sus lados las separa. */
const seTocan = (p: readonly Point[], q: readonly Point[]) =>
  ![p, q].some((r) =>
    r.some((u, i) => {
      const v = r[(i + 1) % r.length] as Point,
        en = (k: Point) => k.x * (v.z - u.z) + k.z * (u.x - v.x),
        a = p.map(en),
        b = q.map(en);
      return Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a);
    }),
  );

/** Zonas de casas sueltas, lejos de las calles: cuántas, dónde (s0, s1, t0, t1) y qué parte mira al agua. */
const SUELTAS: { cuantas: number; zona: readonly [number, number, number, number] }[] = [
  // sobre la punta, entre las piedras
  { cuantas: 15, zona: [22, 128, 92, 160] },
  // en la ladera que mira a la ensenada
  { cuantas: 22, zona: [-60, 46, -290, -60] },
  // detrás de la costa de piedra del otro lado
  { cuantas: 24, zona: [-116, 20, 104, 226] },
  // loma arriba, adentro de las manzanas
  { cuantas: 26, zona: [-200, -112, -150, 80] },
  // las que se animaron a la ladera del médano grande
  { cuantas: 4, zona: [-250, -166, 112, 140] },
];

function repartirCasas(lugar: Lugar): Casa[] {
  const out: Casa[] = [],
    /** Las plantas de todos los cuerpos ya puestos, con el aire que piden alrededor. */
    puestas: { x: number; z: number; radio: number; planta: Point[] }[] = [];
  let semilla = 0;
  const probar = (s: number, t: number, giro: number, m: Modelo, aire = 1.3): boolean => {
    const { x, z } = desdeCosta(s, t),
      c: Casa = { ...m, x, z, giro, piso: 0, pie: 0 },
      cuerpos = cuerposDe(c),
      plantas = cuerpos.map((q) => ({
        x: q.x,
        z: q.z,
        radio: Math.hypot(q.ancho, q.fondo) / 2 + aire,
        planta: esquinas(q, aire),
      }));
    for (const q of plantas) {
      const e = enCosta(q.x, q.z);
      if (Math.hypot(q.x, q.z) < LEJOS_DEL_LOTE + q.radio) return false;
      // entre el lote y el mar no hay ninguna: la vista queda abierta
      if (e.s > -12 && Math.abs(e.t) < 54 + q.radio) return false;
      if (
        puestas.some(
          (o) =>
            Math.hypot(o.x - q.x, o.z - q.z) < o.radio + q.radio && seTocan(o.planta, q.planta),
        )
      )
        return false;
    }
    const { afuera, roca } = aLaOrilla(s, t);
    if (-afuera < (roca > 0.6 ? 17 : 54)) return false;
    const delante = c.fondo / 2 + (c.galeria ? GALERIA : 1.2),
      pies = [
        ...cuerpos.flatMap((q) => esquinas(q, 0.3)),
        // la galería entera, o la vereda de la entrada
        ...[-0.5, 0, 0.5].map((k) => enLaCasa(c, k * c.ancho, delante)),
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
    puestas.push(...plantas);
    return true;
  };
  const azar = rng(20261225);
  // los dos paradores de la explanada, con su galería hacia el medio
  for (const desde of [0.35, 2.6]) {
    const parador: Modelo = {
      ...modelo(++semilla, [[1, "cuatroAguas"]]),
      ancho: 9.6,
      fondo: 7.4,
      muro: 2.75,
      pisos: 1,
      galeria: "techada",
      techo: { tipo: "chapa", sube: 0.46, aguas: 4, alero: 0.8, color: [0.36, 0.36, 0.34] },
      pared: { capa: "madera", color: [0.62, 0.38, 0.22] },
    };
    for (let a = desde; a < desde + 2.2; a += 0.15) {
      const c = Math.cos(a),
        n = Math.sin(a),
        r = EXPLANADA.radio + 2.6 + parador.fondo / 2 + GALERIA;
      if (probar(EXPLANADA.s + c * r, EXPLANADA.t + n * r, mirando(-c, -n), parador)) break;
    }
  }
  for (const { ancho, puntos } of CALLES) {
    // la explanada queda despejada
    if (ancho > 20) continue;
    const lugarEn = alLargo(puntos);
    for (const lado of [1, -1]) {
      /** Una fila sigue derecho desde donde empezó, aunque la calle doble. */
      let fila: {
        casa: Modelo;
        retiro: number;
        faltan: number;
        recta: (m: number) => EnLaCalle;
      } | null = null;
      for (let m = 5 + azar() * 5; ;) {
        const enLaCalle = lugarEn(m);
        if (!enLaCalle) break;
        const p: EnLaCalle = fila ? fila.recta(m) : enLaCalle;
        // al costado de la calle: la normal del rumbo
        const ns = -p.dt * lado,
          nt = p.ds * lado,
          lejos = Math.hypot(p.s, p.t);
        if (!fila && azar() < 0.08 + Math.max(0, (lejos - 190) / 290)) {
          // un terreno sin construir
          m += 9 + azar() * 7;
          continue;
        }
        const enFila = !!fila;
        if (!fila && lejos < 290 && azar() < 0.12) {
          const casa = cabana(++semilla),
            desde = m;
          fila = {
            casa,
            retiro: ancho / 2 + 3 + azar() * 3,
            faltan: 3,
            recta: (hasta) => ({
              ...p,
              s: p.s + p.ds * (hasta - desde),
              t: p.t + p.dt * (hasta - desde),
            }),
          };
        }
        const casa: Modelo = fila
            ? { ...fila.casa, semilla: ++semilla, muro: fila.casa.muro + fila.faltan * 0.004 }
            : modelo(++semilla),
          adelante = fila ? fila.retiro : ancho / 2 + 2.4 + azar() * 4.5,
          retiro = adelante + casa.fondo / 2 + (casa.galeria ? GALERIA : 0),
          poner = (r: number, k: Modelo, tuerce: number) =>
            probar(
              p.s + ns * r,
              p.t + nt * r,
              mirando(-ns, -nt) + (azar() - 0.5) * tuerce,
              k,
              fila ? 0.8 : 1.3,
            ),
          puesta = poner(retiro, casa, fila ? 0 : 0.12);
        // muchos terrenos llevan otra casa al fondo
        if (!fila && azar() < 0.62 - lejos / 900) {
          const otra = modelo(++semilla);
          poner(
            retiro +
              casa.fondo / 2 +
              2.6 +
              azar() * 5 +
              otra.fondo / 2 +
              (otra.galeria ? GALERIA : 0),
            otra,
            0.3,
          );
        }
        if (fila) {
          // si la primera no entra, no hay fila
          fila.faltan--;
          if (!fila.faltan || (!puesta && !enFila)) fila = null;
          m += casa.ancho + 1.8;
        } else m += puesta ? casa.ancho + (casa.ala?.ancho ?? 0) + 1.9 + azar() * 3.8 : 2.2;
      }
    }
  }
  for (const { cuantas, zona } of SUELTAS)
    for (let hechas = 0, i = 0; hechas < cuantas && i < 500; i++) {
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

/* ------------------------------------------------------------------------------------------------ autos */

/** Pinturas de auto: casi todos blancos, grises o negros. */
const PINTURAS: Pesadas<Color> = [
  [9, [0.74, 0.74, 0.72]],
  [7, [0.38, 0.39, 0.4]],
  [5, [0.16, 0.165, 0.18]],
  [4, [0.035, 0.035, 0.04]],
  [4, [0.42, 0.035, 0.03]],
  [3, [0.05, 0.12, 0.28]],
  [2, [0.12, 0.2, 0.15]],
  [1, [0.55, 0.42, 0.2]],
];
/** Medio ancho y medio largo de cada uno (m). */
export const MEDIDA_AUTO = {
  auto: [0.86, 2.05],
  camioneta: [0.93, 2.6],
  rodante: [1.12, 3],
} as const satisfies Record<Auto["que"], readonly [number, number]>;

/** Autos arrimados al costado de las calles, medio subidos al pasto, y los que quedaron en la explanada mirando el mar. */
function estacionar(
  casas: readonly Casa[],
  cercos: readonly Cerco[],
  postes: readonly Poste[],
  lugar: Lugar,
): Auto[] {
  const out: Auto[] = [],
    azar = rng(90127),
    dejar = (s: number, t: number, giro: number, que: Auto["que"], color?: Color): boolean => {
      const { x, z } = desdeCosta(s, t),
        [a, b] = MEDIDA_AUTO[que],
        planta = esquinas({ x, z, giro, ancho: a * 2, fondo: b * 2 }, 0.25),
        cerca = (o: Point, r: number) => Math.hypot(o.x - x, o.z - z) < r;
      // frente al lote no: la entrada queda libre
      if (Math.hypot(x, z) < 36 || -aLaOrilla(s, t).afuera < 24) return false;
      if (planta.some((p) => lugar.piedra(p.x, p.z) > lugar.tierra(p.x, p.z) - 0.05)) return false;
      if (out.some((o) => cerca(o, 6.5)) || postes.some((o) => cerca(o, b + 0.6))) return false;
      if (
        casas.some(
          (c) =>
            cerca(c, 18) &&
            cuerposDe(c).some((q) => seTocan(planta, esquinas(q, c.galeria ? GALERIA : 0.4))),
        ) ||
        cercos.some(({ puntos }) =>
          puntos.some(
            (p, i) => i > 0 && cerca(p, 14) && seTocan(planta, [puntos[i - 1] as Point, p]),
          ),
        )
      )
        return false;
      let suma = PINTURAS.reduce((k, [p]) => k + p, 0) * azar();
      const pintura = PINTURAS.find(([p]) => (suma -= p) < 0) ?? PINTURAS[0];
      out.push({
        que,
        x,
        z,
        y: planta.reduce((k, p) => k + lugar.tierra(p.x, p.z) / 4, 0),
        giro,
        color: color ?? (pintura as readonly [number, Color])[1],
        semilla: out.length + 1,
      });
      return true;
    };
  const { s, t, radio } = EXPLANADA;
  dejar(s + 2, t + 5, mirando(0.2, 1), "rodante", [0.74, 0.73, 0.69]);
  for (const k of [-1, 0.1, 0.9])
    dejar(
      s + k * radio * 0.55,
      t - radio * 0.3 + azar() * 3,
      mirando(0.4, 1) + azar() - 0.5,
      "auto",
    );
  for (const { ancho, puntos } of CALLES) {
    if (ancho > 20) continue;
    const lugarEn = alLargo(puntos);
    for (let m = 9 + azar() * 20; ; m += 15 + azar() * 46) {
      const p = lugarEn(m);
      if (!p) break;
      const lado = azar() < 0.5 ? 1 : -1,
        d = lado * (ancho / 2 + 0.55);
      // en las esquinas no se deja
      if (calleEn(p.s - p.dt * d, p.t + p.ds * d) > 0.42) continue;
      dejar(
        p.s - p.dt * d,
        p.t + p.ds * d,
        mirando(p.ds * lado, p.dt * lado) + (azar() - 0.5) * 0.14,
        azar() < 0.24 ? "camioneta" : "auto",
      );
    }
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
          lavado: azar(),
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

/** El cable que baja del poste más cercano a cada casa, hasta la esquina que queda de ese lado. */
function repartirAcometidas(casas: Casa[], postes: readonly Poste[]): Cable[] {
  const out: Cable[] = [];
  for (const c of casas) {
    const lejos = (p: { x: number; z: number }) => Math.hypot(p.x - c.x, p.z - c.z),
      poste = postes.reduce<Poste | null>((a, p) => (!a || lejos(p) < lejos(a) ? p : a), null);
    if (!poste || lejos(poste) > 32) continue;
    const alPoste = (p: Point) => Math.hypot(p.x - poste.x, p.z - poste.z),
      // en una casa de techo hasta el piso, a la punta del frente
      [a, alto] =
        c.muro < 1.8
          ? [enLaCasa(c, 0, c.fondo / 2), altoDelTecho(c, 0, c.fondo / 2) - 0.5]
          : [
              esquinas(c).reduce((m, p) => (alPoste(p) < alPoste(m) ? p : m)),
              Math.min(c.muro, altoDelTecho(c, 0, c.fondo / 2)) - 0.12,
            ],
      de = puntaDe(poste, 0),
      hasta = [a.x, c.piso + alto, a.z] as const,
      largo = alPoste(a),
      comba = largo * 0.03;
    // que no pase por encima del lote ni atraviese el techo de otra casa
    let libre = true;
    for (let k = 1; k < 10 && libre; k++) {
      const t = k / 10,
        x = de[0] + (hasta[0] - de[0]) * t,
        z = de[2] + (hasta[2] - de[2]) * t,
        y = de[1] + (hasta[1] - de[1]) * t - 4 * comba * t * (1 - t);
      libre =
        Math.hypot(x, z) > 18 &&
        (t > 0.85 || techoDelPueblo({ casas: casas.filter((o) => o !== c) }, x, z) < y);
    }
    if (libre) out.push({ de, a: hasta, comba });
  }
  return out;
}

/** Cercos al frente de algunas casas: de tablas gastadas o de palos y alambre. */
function repartirCercos(casas: readonly Casa[]): Cerco[] {
  const out: Cerco[] = [];
  for (const c of casas) {
    const azar = rng(c.semilla * 131 + 5),
      tablas = azar() < 0.13;
    if (!tablas && azar() > 0.34) continue;
    const a = c.ancho / 2 + (c.ala?.ancho ?? 0) + 1.4 + azar() * 2,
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
          Math.hypot(o.x - c.x, o.z - c.z) < 40 &&
          cuerposDe(o).some((q) => seTocan(puntos, esquinas(q, 0.4))),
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

/** Yucas, agaves y butiás en los jardines, y yucas sueltas en el médano. */
function plantarJardines(
  casas: readonly Casa[],
  cercos: readonly Cerco[],
  lugar: Lugar,
): Pick<Pueblo, "plantas" | "palmas"> {
  const plantas: Planta[] = [],
    palmas: Pueblo["palmas"] = [],
    azar = rng(6203),
    alMar = ({ x, z }: Point) => {
      const { s, t } = enCosta(x, z);
      return -aLaOrilla(s, t).afuera;
    },
    /** ¿Entra algo de `r` metros de radio sin tocar la calle, la piedra, un cerco ni una casa? */
    entra = ({ x, z }: Point, r: number) => {
      const { s, t } = enCosta(x, z),
        cuadro = rectangulo(x, z, r, r, 0);
      return (
        aLaCalle(s, t) > r + 0.3 &&
        lugar.piedra(x, z) < lugar.tierra(x, z) - 0.1 &&
        !casas.some(
          (c) =>
            Math.hypot(c.x - x, c.z - z) < 18 &&
            cuerposDe(c).some((q) =>
              seTocan(
                cuadro,
                q.galeria
                  ? esquinas({ ...q, ...enLaCasa(q, 0, GALERIA / 2), fondo: q.fondo + GALERIA })
                  : esquinas(q),
              ),
            ),
        ) &&
        !cercos.some(({ puntos }) =>
          puntos.some((b, i) => {
            const a = puntos[i - 1];
            if (!a || Math.hypot(b.x - x, b.z - z) > 30) return false;
            const dx = b.x - a.x,
              dz = b.z - a.z,
              k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
            return Math.hypot(x - a.x - dx * k, z - a.z - dz * k) < r;
          }),
        )
      );
    },
    plantar = (que: Planta["que"], p: Point, alto: number, flor: boolean) =>
      plantas.push({
        que,
        ...p,
        y: lugar.tierra(p.x, p.z),
        giro: azar() * Math.PI * 2,
        alto,
        flor,
        semilla: plantas.length,
      });
  for (const c of casas) {
    if (azar() > 0.46) continue;
    const lado = azar() < 0.5 ? -1 : 1,
      suerte = azar(),
      cuantas = azar() < 0.3 ? 2 : 1;
    for (let k = 0; k < cuantas; k++) {
      const p = enLaCasa(
        c,
        lado * (k ? -1 : 1) * (c.ancho / 2 + 0.2 + azar() * 1.4),
        c.fondo / 2 + (c.galeria ? GALERIA : 0) + 1.2 + azar() * 1.6,
      );
      if (suerte < 0.62) {
        if (entra(p, 0.7)) plantar("yuca", p, 0.7 + azar() * 1.7, azar() < 0.25);
      } else if (suerte < 0.8) {
        if (entra(p, 1.1)) plantar("agave", p, 0, azar() < 0.4);
      } else if (entra(p, 1.5) && alMar(p) > 31) palmas.push({ ...p, porte: 0.6 + azar() * 0.4 });
    }
  }
  // en el médano, las yucas crecen al ras del suelo y varias están en flor
  for (let i = 0, puestas = 0; i < 700 && puestas < 34; i++) {
    const t = -150 + azar() * 330,
      en = desdeCosta(-aLaOrilla(0, t).afuera - 36 - azar() * 34, t);
    // ni en la playa ni en el lote
    if (alMar(en) < 30 || Math.hypot(en.x, en.z) < 31 || !entra(en, 0.6)) continue;
    if (plantas.some((q) => Math.hypot(q.x - en.x, q.z - en.z) < 3.5)) continue;
    plantar("yuca", en, 0, azar() < 0.45);
    puestas++;
  }
  return { plantas, palmas };
}

const ROJO: Color = [0.42, 0.028, 0.026],
  NARANJA_VIVO: Color = [0.7, 0.15, 0.022],
  NEGRO: Color = [0.022, 0.022, 0.025],
  AMARILLO_VIVO: Color = [0.7, 0.4, 0.035];
/** Barcas de pesca en la arena, una al lado de la otra y con la proa hacia el pueblo. Van sin nombre ni matrícula. */
const BARCAS: readonly (Omit<Barca, "x" | "z" | "y"> & { s: number; t: number })[] = [
  {
    s: 70.6,
    t: 35.8,
    giro: 0.14,
    escora: 0.05,
    eslora: 7.8,
    casco: ROJO,
    franja: BLANCO,
    roda: NEGRO,
    cabina: AMARILLO_VIVO,
    semilla: 1,
  },
  {
    s: 72.6,
    t: 41.2,
    giro: -0.05,
    escora: -0.05,
    eslora: 8,
    casco: [0.36, 0.03, 0.03],
    franja: BLANCO,
    roda: BLANCO,
    cabina: BLANCO,
    semilla: 2,
  },
  {
    s: 70.8,
    t: 46.7,
    giro: 0.1,
    escora: 0.04,
    eslora: 7.4,
    casco: NARANJA_VIVO,
    franja: BLANCO,
    roda: NARANJA_VIVO,
    cabina: BLANCO,
    semilla: 3,
  },
  {
    s: 73.4,
    t: 52.4,
    giro: -0.12,
    escora: -0.04,
    eslora: 8.6,
    casco: ROJO,
    franja: BLANCO,
    roda: NEGRO,
    cabina: BLANCO,
    semilla: 4,
  },
  {
    s: 69.4,
    t: 57.4,
    giro: 0.04,
    escora: 0.06,
    eslora: 7.2,
    casco: [0.52, 0.12, 0.035],
    franja: BLANCO,
    roda: NEGRO,
    cabina: BLANCO,
    semilla: 5,
  },
  // una más vieja, ya sin cabina, lejos del resto
  {
    s: 71,
    t: 89.5,
    giro: -0.3,
    escora: 0.07,
    eslora: 6.6,
    casco: [0.4, 0.13, 0.06],
    franja: [0.55, 0.53, 0.48],
    roda: [0.3, 0.28, 0.25],
    cabina: null,
    semilla: 6,
  },
];
/** Los guinches, tierra adentro de las barcas: dónde van y de cuál tiran. */
const GUINCHES: readonly (readonly [number, number, number])[] = [
  [58.2, 36.9, 0],
  [57.4, 42.4, 1],
  [58.7, 48.2, 2],
  [57.6, 53.6, 3],
];

function ponerBarcas(lugar: Lugar): { barcas: Barca[]; guinches: Guinche[]; bultos: Bulto[] } {
  const barcas = BARCAS.map(({ s, t, giro, ...b }): Barca => {
      const { x, z } = desdeCosta(s, t),
        hacia = mirando(-Math.cos(giro), Math.sin(giro));
      return { ...b, x, z, giro: hacia, y: lugar.tierra(x, z) };
    }),
    azar = rng(9091),
    guinches = GUINCHES.map(([s, t, cual], semilla): Guinche => {
      const { x, z } = desdeCosta(s, t),
        b = barcas[cual] as Barca,
        proa = b.eslora / 2 + 0.2,
        soga = [b.x + Math.sin(b.giro) * proa, b.y + 0.7, b.z + Math.cos(b.giro) * proa] as const;
      return {
        x,
        z,
        y: lugar.tierra(x, z),
        giro: Math.atan2(soga[0] - x, soga[2] - z),
        soga,
        semilla,
      };
    }),
    bultos: Bulto[] = [],
    poner = (que: Bulto["que"], s: number, t: number, medida: number, giro = azar() * Math.PI) => {
      const { x, z } = desdeCosta(s, t),
        y = lugar.tierra(x, z);
      if (lugar.piedra(x, z) > y - 0.1 || aLaOrilla(s, t).afuera > -1.5) return;
      if (barcas.some((b) => Math.hypot(b.x - x, b.z - z) < 1.7)) return;
      if (guinches.some((g) => Math.hypot(g.x - x, g.z - z) < 1.4)) return;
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
    ["palenque", 57.4, 38.6, 1.9],
    ["palenque", 58, 46.2, 2.2],
    ["palenque", 57.2, 55.2, 1.7],
    ["cajon", 65.2, 43.9, 0.55],
    ["cajon", 65.7, 44.5, 0.55],
    ["cajon", 64.7, 44.6, 0.55],
    ["cajon", 61.4, 51.6, 0.55],
    ["cajon", 61.9, 52.3, 0.55],
    ["red", 66.6, 38.7, 0.85],
    ["red", 62.4, 41.2, 1],
    ["red", 65.4, 49.6, 0.75],
    ["red", 63.2, 56.6, 0.9],
    ["boya", 65.6, 38.9, 0.2],
    ["boya", 65.9, 39.6, 0.17],
    ["boya", 63.6, 42.8, 0.2],
    ["boya", 63, 43.2, 0.17],
    ["boya", 66.3, 50.4, 0.17],
    ["tacho", 60.6, 50.7, 0.3],
    ["tacho", 64.2, 55.4, 0.3],
  ] as const)
    poner(que, s, t, medida);
  return { barcas, guinches, bultos };
}

/* ------------------------------------------------------------------------------------------------ todo junto */

const CELDA = 12;
/** Arma el pueblo entero. Es siempre el mismo. */
export function crearPueblo(lugar: Lugar): Pueblo {
  const casas = repartirCasas(lugar),
    { postes, cables } = repartirPostes(lugar),
    cercos = repartirCercos(casas),
    { barcas, guinches, bultos } = ponerBarcas(lugar),
    autos = estacionar(casas, cercos, postes, lugar),
    { plantas, palmas } = plantarJardines(casas, cercos, lugar),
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
  for (const c of casas.flatMap(cuerposDe)) {
    const g = c.galeria ? GALERIA : 0,
      p = enLaCasa(c, 0, g / 2);
    anotar(p.x, p.z, c.giro, c.ancho / 2 + 0.9, (c.fondo + g) / 2 + 0.9);
  }
  for (const c of autos) {
    const [a, b] = MEDIDA_AUTO[c.que];
    anotar(c.x, c.z, c.giro, a + 0.3, b + 0.3);
  }
  for (const b of barcas) anotar(b.x, b.z, b.giro, 1.8, b.eslora / 2 + 1);
  for (const g of guinches) anotar(g.x, g.z, g.giro, 1, 1.6);
  for (const p of [...plantas, ...palmas]) anotar(p.x, p.z, 0, 0.5, 0.5);
  return {
    casas,
    autos,
    postes,
    cables,
    acometidas: repartirAcometidas(casas, postes),
    cercos,
    barcas,
    guinches,
    bultos,
    plantas,
    palmas,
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
  for (const c of p.casas.flatMap(cuerposDe)) {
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
  for (const c of p.autos) {
    const [a, b] = MEDIDA_AUTO[c.que];
    out.push({
      ring: esquinas({ ...c, ancho: a * 2, fondo: b * 2 }),
      y0: c.y - 1,
      y1: c.y + (c.que === "rodante" ? 2.7 : 1.45),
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
  for (const g of p.guinches)
    out.push({
      ring: rectangulo(g.x, g.z, 1, 0.5, Math.atan2(Math.cos(g.giro), Math.sin(g.giro))),
      y0: g.y - 1,
      y1: g.y + 1.2,
    });
  for (const q of p.plantas) {
    const r = q.que === "agave" ? 0.5 : q.alto ? 0.18 : 0.3;
    out.push({ ring: rectangulo(q.x, q.z, r, r, 0), y0: q.y - 1, y1: q.y + 1.5 });
  }
  return out;
}
/** Altura que piden las casas en un punto, para que la cámara no las atraviese; −∞ si ahí no hay ninguna. */
export function techoDelPueblo(p: Pick<Pueblo, "casas">, x: number, z: number): number {
  let y = -Infinity;
  for (const c of p.casas.flatMap((q) => (Math.hypot(x - q.x, z - q.z) < 18 ? cuerposDe(q) : []))) {
    const dx = x - c.x,
      dz = z - c.z;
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

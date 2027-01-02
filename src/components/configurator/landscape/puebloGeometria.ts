import * as THREE from "three";
import { rng, type Bioma } from "@/lib/landscape";
import {
  GALERIA,
  altoDelTecho,
  cuerposDe,
  type Casa,
  type Cerco,
  type Color,
  type Poste,
  type Pueblo,
} from "@/lib/pueblo";
import type { Tarea } from "@/lib/tandas";
import { armarAuto } from "./autosGeometria";
import { armarBarca, armarBulto, armarGuinche } from "./barcasGeometria";
import { armarPlanta } from "./jardinGeometria";
import { Hilos } from "./puebloHilos";
import { Malla, SIN_BASE, TODAS, type P3 } from "./puebloMalla";
import { BLANCO, HIERRO, MADERA, MADERA_NUEVA, VIDRIO, pintada, por } from "./puebloTintes";

/**
 * Las casas, los postes y los cercos del pueblo, pieza por pieza: paredes con sus huecos, aberturas con marco y vidrio,
 * techos de quincha gruesa, de losa o de chapa a una, dos o cuatro aguas con sus cenefas, galerías, balcones, pilotes con su escalera,
 * chimeneas y tanques.
 *
 * El detalle baja con la distancia: lo que se puede tener cerca al caminar lleva todo (2); la loma, las piezas grandes (1), y lo que
 * queda lejos o se ve en un equipo modesto, los volúmenes con sus aberturas pintadas (0).
 */

export type Detalle = 0 | 1 | 2;
export type Suelo = (x: number, z: number) => number;

const CORTINA: Color = [0.3, 0.28, 0.24],
  LOSA: Color = [0.42, 0.41, 0.39],
  PAJA_CORTADA: Color = [0.62, 0.52, 0.4];

/* ------------------------------------------------------------------------------------------------ aberturas */

type Vano = {
  tipo: "puerta" | "ventana" | "ventanal";
  u: number;
  y: number;
  ancho: number;
  alto: number;
};
/** Las cuatro paredes: 0 el frente, 1 el fondo, 2 la derecha y 3 la izquierda. */
type Lado = 0 | 1 | 2 | 3;
const ALTO_PISO = 2.62;

const esPinon = (c: Casa, lado: Lado) =>
  c.techo.tipo !== "losa" && c.techo.aguas === 2 && (c.pinon ? lado < 2 : lado > 1);
const largoDe = (c: Casa, lado: Lado) => (lado < 2 ? c.ancho : c.fondo);
/** Hasta dónde sube una pared, de izquierda a derecha mirándola de afuera: (metros desde el medio, altura). */
function cresta(c: Casa, lado: Lado): readonly (readonly [number, number])[] {
  const h = largoDe(c, lado) / 2,
    { tipo, aguas, sube } = c.techo,
    // con techo plano, hasta el antepecho
    y = tipo === "losa" ? c.muro + 0.34 : c.muro;
  if (esPinon(c, lado))
    return [
      [-h, y],
      [0, y + sube * h],
      [h, y],
    ];
  // a un agua, el lado alto es el frente
  const alto = tipo !== "losa" && aguas === 1 ? y + sube * c.fondo : y;
  return [
    [-h, lado === 0 || lado === 2 ? alto : y],
    [h, lado === 0 || lado === 3 ? alto : y],
  ];
}
/** Altura de la pared a `u` metros de su medio. */
function altoEn(borde: ReturnType<typeof cresta>, u: number): number {
  for (let i = 1; i < borde.length; i++) {
    const [u0, y0] = borde[i - 1] as readonly [number, number],
      [u1, y1] = borde[i] as readonly [number, number];
    if (u <= u1 || i === borde.length - 1) return y0 + ((y1 - y0) * (u - u0)) / (u1 - u0);
  }
  return 0;
}

/** Las aberturas de una alpina: todas en los piñones, donde entran debajo del techo. */
function vanosDeAlpina(c: Casa, lado: Lado, azar: () => number): Vano[] {
  if (!esPinon(c, lado)) return [];
  const borde = cresta(c, lado),
    entra = (ancho: number, techo: number) => altoEn(borde, ancho / 2 + 0.12) > techo + 0.16,
    out: Vano[] = [];
  for (const [tipo, y, ancho, alto] of lado === 0
    ? ([
        ["ventanal", 0.03, 1.7, 2.02],
        ["puerta", 0, 0.9, 2.02],
        ["ventana", 2.42, 0.95, 0.85],
        ["ventana", 2.42, 0.6, 0.66],
      ] as const)
    : ([
        ["ventana", 0.95, 1, 1.05],
        ["ventana", 2.42, 0.6, 0.66],
      ] as const)) {
    if (out.some((v) => v.y + v.alto > y) || !entra(ancho, y + alto)) continue;
    if (lado === 1 && azar() < 0.3) continue;
    out.push({ tipo, u: 0, y, ancho, alto });
  }
  return out;
}

function vanosDe(c: Casa, lado: Lado, azar: () => number): Vano[] {
  if (c.muro < 1.6) return vanosDeAlpina(c, lado, azar);
  const out: Vano[] = [],
    unAgua = c.techo.tipo !== "losa" && c.techo.aguas === 1,
    largo = largoDe(c, lado),
    dintel = Math.min(2.08, (c.pisos === 2 ? ALTO_PISO : c.muro) - 0.17),
    n = Math.max(2, Math.round(largo / 2.2)),
    paso = largo / n,
    puerta =
      lado === 0
        ? Math.floor(azar() * n)
        : lado === 1 && azar() < 0.55
          ? Math.floor(azar() * n)
          : -1,
    grandes =
      lado === 0 && (c.techo.tipo === "losa" || unAgua || c.galeria !== null || azar() < 0.2),
    aire = c.postigos ? 1.15 : 0.62,
    chicas = 0.76 + azar() * 0.2,
    anchas = 1.05 + azar() * 0.3,
    alta = 0.95 + azar() * 0.2;
  const ventana = (u: number, techo: number): Vano => {
    const ancho = Math.min(
        azar() < 0.4 ? chicas : anchas,
        c.postigos ? paso / 2 - 0.12 : paso - aire,
      ),
      alto = Math.min(alta, techo > ALTO_PISO ? 1.05 : dintel - 0.75);
    return { tipo: "ventana", u, y: techo - alto, ancho, alto };
  };
  for (let i = 0; i < n; i++) {
    const u = -largo / 2 + (i + 0.5) * paso;
    if (i === puerta) out.push({ tipo: "puerta", u, y: 0, ancho: 0.88, alto: dintel });
    else if (grandes && azar() < 0.72)
      out.push({
        tipo: "ventanal",
        u,
        y: 0.03,
        ancho: Math.min(paso - 0.45, 2.1),
        alto: dintel - 0.03,
      });
    else if (azar() < (lado === 0 ? 0.88 : 0.55)) out.push(ventana(u, dintel));
  }
  if (c.pisos === 2) {
    if (lado === 0)
      out.push({
        tipo: "ventanal",
        u: 0,
        y: ALTO_PISO + 0.06,
        ancho: Math.min(1.9, largo - 2.4),
        alto: 2.05,
      });
    for (let i = 0; i < n; i++) {
      const u = -largo / 2 + (i + 0.5) * paso;
      if ((lado === 0 && Math.abs(u) < 1.9) || azar() > (lado === 0 ? 0.8 : 0.5)) continue;
      out.push(ventana(u, ALTO_PISO + 2.08));
    }
  } else if (unAgua && lado === 0) {
    // el paño fijo de arriba, que aprovecha lo que sube el techo
    const y = dintel + 0.3,
      alto = c.muro + c.techo.sube * c.fondo - 0.3 - y;
    if (alto > 0.34)
      out.push({ tipo: "ventanal", u: 0, y, ancho: Math.min(largo - 1.3, 4.6), alto });
  } else if (esPinon(c, lado)) {
    // el altillo: una ventana en el piñón, si entra con aire hasta el techo
    const alto = 0.8,
      ancho = 0.72,
      y = c.muro + 0.1,
      techo = c.muro + c.techo.sube * (largo / 2 - ancho / 2) - 0.42;
    if (techo > y + alto && azar() < 0.85) out.push({ tipo: "ventana", u: 0, y, ancho, alto });
  }
  return out;
}

/** Una pared con sus aberturas, desde `abajo` hasta el techo. */
function fachada(
  m: Malla,
  c: Casa,
  lado: Lado,
  abajo: number,
  detalle: Detalle,
  azar: () => number,
) {
  const largo = largoDe(c, lado),
    hacia = lado < 2 ? c.fondo / 2 : c.ancho / 2,
    [ux, ub, na, nb] = (
      [
        [1, 0, 0, 1],
        [-1, 0, 0, -1],
        [0, -1, 1, 0],
        [0, 1, -1, 0],
      ] as const
    )[lado] as readonly [number, number, number, number],
    en = (u: number, y: number, d: number): P3 => [
      u * ux + na * (hacia + d),
      y,
      u * ub + nb * (hacia + d),
    ],
    n: P3 = [na, 0, nb],
    derecha: P3 = [ux, 0, ub],
    pinon = esPinon(c, lado),
    losa = c.techo.tipo === "losa",
    arriba = cresta(c, lado),
    borde = [
      new THREE.Vector2(-largo / 2, abajo),
      new THREE.Vector2(largo / 2, abajo),
      ...[...arriba].reverse().map(([u, y]) => new THREE.Vector2(u, y)),
    ],
    vanos = vanosDe(c, lado, azar),
    // cara de la abertura, en metros sobre la pared y a `d` del filo
    cara = (u0: number, u1: number, y0: number, y1: number, d: number) =>
      m.cara([en(u0, y0, d), en(u1, y0, d), en(u1, y1, d), en(u0, y1, d)], u0, y0),
    dePared = () => m.pinta(c.pared.capa, c.pared.color);
  dePared();
  if (losa) m.aCieloAbierto();
  else if (pinon) m.bajoTecho(() => altoEn(arriba, 0), c.techo.sube);
  else m.bajoTecho((u) => altoEn(arriba, u));
  m.pared(
    borde,
    detalle === 2
      ? vanos.map(({ u, y, ancho, alto: h }) => [
          new THREE.Vector2(u - ancho / 2, y),
          new THREE.Vector2(u - ancho / 2, y + h),
          new THREE.Vector2(u + ancho / 2, y + h),
          new THREE.Vector2(u + ancho / 2, y),
        ])
      : [],
    (u, y) => en(u, y, 0),
    n,
  );
  m.aCieloAbierto();
  const hoja = c.carpinteria,
    marco = c.pared.capa === "madera" && azar() < 0.6 ? por(BLANCO, 0.9) : hoja;
  for (const v of vanos) {
    const u0 = v.u - v.ancho / 2,
      u1 = v.u + v.ancho / 2,
      y0 = v.y,
      y1 = v.y + v.alto,
      prendida = azar() < 0.46 ? 1 : 0,
      vidrio = () => m.pinta("vidrio", azar() < 0.24 ? CORTINA : VIDRIO, 1, prendida);
    if (detalle < 2) {
      // de lejos: el marco y el vidrio, apenas por delante de la pared
      m.delante = 1;
      if (v.tipo === "puerta") {
        m.pinta("madera", pintada(hoja), 0.8);
        cara(u0, u1, y0, y1, 0.05);
        continue;
      }
      m.pinta("liso", marco, 0.85);
      cara(u0 - 0.05, u1 + 0.05, y0 - 0.05, y1 + 0.05, 0.03);
      m.delante = 2;
      vidrio();
      if (v.ancho > 1 && detalle) {
        cara(u0, v.u - 0.03, y0, y1, 0.06);
        cara(v.u + 0.03, u1, y0, y1, 0.06);
      } else cara(u0, u1, y0, y1, 0.06);
      if (c.postigos && v.tipo === "ventana" && detalle) {
        m.pinta("madera", pintada(hoja), 0.95);
        const h = v.ancho / 2;
        cara(u0 - h - 0.05, u0 - 0.05, y0, y1, 0.06);
        cara(u1 + 0.05, u1 + h + 0.05, y0, y1, 0.06);
      }
      continue;
    }
    const prof = c.pared.capa === "madera" ? 0.08 : 0.15,
      f = -prof;
    // el espesor de la pared alrededor del hueco
    dePared();
    m.pinta(c.pared.capa, c.pared.color, 0.72);
    m.cara([en(u0, y0, 0), en(u0, y0, f), en(u0, y1, f), en(u0, y1, 0)], 0, y0);
    m.cara([en(u1, y0, f), en(u1, y0, 0), en(u1, y1, 0), en(u1, y1, f)], 0, y0);
    m.cara(
      [en(u0, y1, f), en(u1, y1, f), en(u1, y1, 0), en(u0, y1, 0)],
      u0,
      0,
      [0.5, 0.5, 0.7, 0.7],
    );
    m.cara([en(u0, y0, 0), en(u1, y0, 0), en(u1, y0, f), en(u0, y0, f)], u0, 0);
    const barra = 0.055,
      delante = f + 0.05,
      alLargo = (a0: number, a1: number, b0: number, b1: number, d = delante) =>
        cara(a0, a1, b0, b1, d);
    if (v.tipo === "puerta") {
      m.pinta("madera", pintada(hoja), 0.82);
      alLargo(u0 + 0.05, u1 - 0.05, y0, y1 - 0.05, f + 0.02);
      m.pinta("liso", marco, 0.8);
      alLargo(u0, u0 + 0.05, y0, y1);
      alLargo(u1 - 0.05, u1, y0, y1);
      alLargo(u0 + 0.05, u1 - 0.05, y1 - 0.05, y1);
      if (azar() < 0.4) {
        vidrio();
        alLargo(v.u - 0.2, v.u + 0.2, y1 - 0.75, y1 - 0.3, f + 0.03);
      }
      m.pinta("liso", HIERRO);
      const lado2 = azar() < 0.5 ? 1 : -1;
      alLargo(
        v.u + lado2 * 0.33 - 0.015,
        v.u + lado2 * 0.33 + 0.015,
        y0 + 0.95,
        y0 + 1.08,
        f + 0.07,
      );
      continue;
    }
    vidrio();
    cara(u0, u1, y0, y1, f + 0.015);
    m.pinta("liso", marco, 0.85);
    alLargo(u0, u0 + barra, y0, y1);
    alLargo(u1 - barra, u1, y0, y1);
    alLargo(u0 + barra, u1 - barra, y0, y0 + barra);
    alLargo(u0 + barra, u1 - barra, y1 - barra, y1);
    const hojas = v.ancho > 1.75 ? 3 : v.ancho > 0.95 ? 2 : 1;
    for (let k = 1; k < hojas; k++) {
      const u = u0 + (v.ancho * k) / hojas;
      alLargo(u - 0.035, u + 0.035, y0 + barra, y1 - barra, delante + 0.01);
    }
    if (v.tipo === "ventana") {
      if (c.semilla % 3 !== 1)
        alLargo(u0 + barra, u1 - barra, (y0 + y1) / 2 - 0.016, (y0 + y1) / 2 + 0.016);
      // el alféizar
      m.pinta(
        c.pared.capa === "madera" ? "liso" : "revoque",
        c.pared.capa === "madera" ? marco : por(BLANCO, 0.92),
      );
      m.viga(en(u0 - 0.07, y0 - 0.025, 0.02), en(u1 + 0.07, y0 - 0.025, 0.02), 0.11, 0.05, n);
      if (c.postigos) {
        const h = v.ancho / 2;
        for (const [d, s] of [
          [u0 - h / 2 - 0.03, -1],
          [u1 + h / 2 + 0.03, 1],
        ] as const) {
          m.pinta("madera", pintada(hoja));
          m.viga(en(d, y0, 0.03), en(d, y1, 0.03), h - 0.01, 0.04, derecha);
          m.pinta("madera", pintada(por(hoja, 0.85)));
          for (const y of [y0 + v.alto * 0.18, y0 + v.alto * 0.82])
            m.viga(
              en(d - (h / 2 - 0.03) * s, y, 0.06),
              en(d + (h / 2 - 0.03) * s, y, 0.06),
              0.09,
              0.02,
              [0, 1, 0],
              false,
            );
        }
      }
    }
  }
  m.delante = 0;
  return vanos;
}

/* ------------------------------------------------------------------------------------------------ techos */

/** El techo se arma a lo largo de la cumbrera (`e`) y hacia los costados (`r`); esto lo pone sobre la casa. */
const enElTecho =
  (c: Casa) =>
  (e: number, r: number, y: number): P3 =>
    c.pinon ? [r, y, -e] : [e, y, r];

function techoDeQuincha(m: Malla, c: Casa, detalle: Detalle, azar: () => number) {
  const en = enElTecho(c),
    k = c.techo.sube,
    mitad = (c.pinon ? c.ancho : c.fondo) / 2,
    largo = (c.pinon ? c.fondo : c.ancho) / 2 + 0.36,
    grueso = 0.27 * Math.hypot(1, k),
    hasta = mitad + c.techo.alero,
    bajo = (r: number) => c.muro + k * (mitad - r),
    fase = azar() * 40,
    ola = (e: number, r: number) =>
      detalle
        ? 0.045 * Math.sin(e * 1.7 + r * 0.9 + fase) +
          0.035 * Math.sin(e * 3.9 - r * 2.3 + fase * 2)
        : 0,
    // el perfil de media agua, de la cumbrera al alero y por debajo hasta la pared: (r, cuánto del grueso)
    perfil: readonly (readonly [number, number])[] =
      detalle === 2
        ? [
            [0, 0.82],
            [0.16, 0.95],
            [0.4, 1],
            [0.68, 1],
            [0.9, 0.98],
            [0.985, 0.86],
            [1.012, 0.5],
            [1, 0.06],
            [(mitad - 0.12) / hasta, 0],
            [0.004, 0],
          ]
        : [
            [0, 0.9],
            [0.5, 1],
            [0.97, 0.95],
            [1.01, 0.45],
            [0.004, 0],
          ],
    anillos = detalle === 2 ? Math.ceil((largo * 2) / 0.95) + 1 : detalle ? 4 : 2,
    de = (q: readonly [number, number], e: number, s: number): P3 => {
      const r = q[0] * hasta + (q[1] < 0.9 && q[0] > 0.9 ? ola(e, 9) : 0),
        y = bajo(r) + q[1] * grueso + (q[1] > 0.2 && q[0] > 0.05 ? ola(e, r) : 0);
      return en(e, s * r, y);
    };
  for (const s of [1, -1]) {
    m.pinta("quincha", c.techo.color);
    // de la cumbrera (arriba) al alero (abajo): las filas van hacia arriba, así que se recorre al revés
    const filas = perfil.length;
    m.manto(filas, anillos, (i, j) => {
      const q = perfil[filas - 1 - i] as readonly [number, number],
        // que la cara de afuera quede siempre a la derecha, de los dos lados
        e = (j / (anillos - 1) - 0.5) * 2 * largo * s;
      return {
        p: de(q, e, s),
        u: e,
        v: -q[0] * hasta * Math.hypot(1, k) - (q[1] < 0.4 ? 0.3 : 0),
        ao: q[1] < 0.1 ? 0.32 : q[1] < 0.6 ? 0.72 : 1,
      };
    });
    // el canto de la paja en el piñón
    m.pinta("quincha", PAJA_CORTADA, 0.85);
    const arriba = perfil.filter(([, g]) => g > 0.4);
    for (const punta of [1, -1])
      for (let i = 1; i < arriba.length; i++) {
        const q0 = arriba[i - 1] as readonly [number, number],
          q1 = arriba[i] as readonly [number, number],
          e = punta * largo,
          a = de(q0, e, s),
          b = de(q1, e, s),
          b0 = de([Math.min(q1[0], 1), 0], e, s),
          a0 = de([q0[0], 0], e, s);
        if (punta * s < 0) m.cara([a0, b0, b, a], q0[0] * hasta, 0);
        else m.cara([b0, a0, a, b], -q1[0] * hasta, 0);
      }
  }
  // la cumbrera: otra capa de paja atada, a caballo de las dos aguas
  m.pinta("quincha", por(c.techo.color, 0.82));
  const lomo = [-0.42, -0.24, 0, 0.24, 0.42],
    vueltas = detalle === 2 ? anillos * 2 : anillos,
    atada = (i: number, j: number): { e: number; r: number; p: P3 } => {
      const r =
          (lomo[i] as number) *
          (1 + (detalle === 2 && (i === 0 || i === 4) ? 0.16 * Math.sin(j * 2.1) : 0)),
        e = -(j / (vueltas - 1) - 0.5) * 2 * (largo + 0.03);
      return {
        e,
        r,
        p: en(e, r, bajo(Math.abs(r)) + grueso + (i === 2 ? -0.02 : 0.06) + ola(e, 0) * 0.6),
      };
    };
  m.manto(lomo.length, vueltas, (i, j) => {
    const { e, r, p } = atada(i, j);
    return { p, u: e, v: r };
  });
  // en las puntas llega hasta la paja de abajo: entre las dos no se ve el cielo
  m.pinta("quincha", PAJA_CORTADA, 0.8);
  for (const j of [0, vueltas - 1])
    for (let i = 1; i < lomo.length; i++) {
      const q0 = atada(i - 1, j),
        q1 = atada(i, j),
        pie = ({ e, r }: typeof q0) => en(e, r, bajo(Math.abs(r)) + grueso * 0.45);
      if (j > 0) m.cara([pie(q0), pie(q1), q1.p, q0.p], q0.r, 0);
      else m.cara([pie(q1), pie(q0), q0.p, q1.p], -q1.r, 0);
    }
}

function techoDeChapa(m: Malla, c: Casa, detalle: Detalle) {
  const en = enElTecho(c),
    k = c.techo.sube,
    mitad = (c.pinon ? c.ancho : c.fondo) / 2,
    largo = (c.pinon ? c.fondo : c.ancho) / 2 + 0.3,
    hasta = mitad + c.techo.alero,
    y = (r: number) => c.muro + 0.07 + k * (mitad - r),
    baja = Math.hypot(hasta, hasta * k);
  for (const s of [1, -1]) {
    const a = en(s * largo, s * hasta, y(hasta)),
      b = en(-s * largo, s * hasta, y(hasta)),
      a1 = en(s * largo, 0, y(0)),
      b1 = en(-s * largo, 0, y(0));
    m.pinta("chapa", c.techo.color);
    m.cara([b, a, a1, b1], 0, -baja);
    if (detalle) {
      // por abajo, el cielorraso de tablas del alero
      m.pinta("madera", MADERA_NUEVA, 0.42);
      m.cara([bajar(a, 0.05), bajar(b, 0.05), bajar(b1, 0.05), bajar(a1, 0.05)]);
    }
    // cenefas: a lo largo del alero y en los dos piñones
    m.pinta("liso", c.carpinteria);
    m.viga(bajar(a, 0.055), bajar(b, 0.055), 0.03, 0.15, undefined, detalle === 2);
    for (const punta of [1, -1])
      m.viga(
        bajar(en(punta * (largo + 0.012), s * hasta, y(hasta)), 0.055),
        bajar(en(punta * (largo + 0.012), 0, y(0)), 0.055),
        0.03,
        0.17,
        c.pinon ? [0, 0, 1] : [1, 0, 0],
        detalle === 2,
      );
    if (detalle) {
      m.pinta("liso", por(c.techo.color, 0.92));
      const r = 0.2,
        d = 0.03;
      const c0 = en(s * (largo + 0.02), s * r, y(r) + d),
        c1 = en(-s * (largo + 0.02), s * r, y(r) + d),
        d0 = en(s * (largo + 0.02), 0, y(0) + d + 0.015),
        d1 = en(-s * (largo + 0.02), 0, y(0) + d + 0.015);
      m.cara([c1, c0, d0, d1]);
    }
  }
}

const bajar = (p: P3, d: number): P3 => [p[0], p[1] - d, p[2]];

/** A un agua: sube del fondo al frente, donde vuela más. */
function techoDeUnAgua(m: Malla, c: Casa, detalle: Detalle) {
  const A = c.ancho / 2 + 0.3,
    atras = -c.fondo / 2 - 0.3,
    adelante = c.fondo / 2 + c.techo.alero,
    y = (b: number) => c.muro + 0.07 + c.techo.sube * (b + c.fondo / 2),
    en = (s: number, b: number): P3 => [s * A, y(b), b],
    p: [P3, P3, P3, P3] = [en(1, atras), en(-1, atras), en(-1, adelante), en(1, adelante)];
  m.pinta("chapa", c.techo.color);
  m.cara(p);
  if (detalle) {
    m.pinta("madera", MADERA_NUEVA, 0.46);
    m.cara([bajar(p[1], 0.05), bajar(p[0], 0.05), bajar(p[3], 0.05), bajar(p[2], 0.05)]);
  }
  m.pinta("liso", c.carpinteria);
  for (const [i, j, alto] of [
    [0, 1, 0.13],
    [2, 3, 0.2],
    [1, 2, 0.17],
    [3, 0, 0.17],
  ] as const)
    m.viga(
      bajar(p[i], 0.055),
      bajar(p[j], 0.055),
      0.03,
      alto,
      i % 2 ? [1, 0, 0] : [0, 0, 1],
      detalle === 2,
    );
}

/** A cuatro aguas, todas con la misma pendiente: la cumbrera va a lo largo del lado mayor. */
function techoDeCuatroAguas(m: Malla, c: Casa, detalle: Detalle) {
  const A = c.ancho / 2 + c.techo.alero,
    B = c.fondo / 2 + c.techo.alero,
    corto = Math.min(A, B),
    abajo = c.muro + 0.07 - c.techo.sube * c.techo.alero,
    arriba = abajo + c.techo.sube * corto,
    e: readonly P3[] = [
      [-A, abajo, B],
      [A, abajo, B],
      [A, abajo, -B],
      [-A, abajo, -B],
    ],
    // las dos puntas de la cumbrera (la misma, si la planta es cuadrada)
    r0: P3 = [-(A - corto), arriba, B - corto],
    r1: P3 = [A - corto, arriba, -(B - corto)],
    // qué punta le toca a cada esquina
    sobre = A >= B ? [r0, r1, r1, r0] : [r0, r0, r1, r1];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    m.pinta("chapa", c.techo.color);
    m.cara([e[i] as P3, e[j] as P3, sobre[j] as P3, sobre[i] as P3]);
    m.pinta("liso", c.carpinteria);
    m.viga(bajar(e[i] as P3, 0.055), bajar(e[j] as P3, 0.055), 0.03, 0.15, undefined, false);
    if (!detalle) continue;
    // la lima: el caballete que tapa el encuentro de dos aguas
    m.pinta("liso", por(c.techo.color, 0.9));
    m.viga(e[i] as P3, sobre[i] as P3, 0.24, 0.045, undefined, false);
  }
  if (!detalle) return;
  m.viga(r0, r1, 0.26, 0.05, undefined, false);
  m.pinta("liso", BLANCO, 0.5);
  m.caja(-A, A, abajo - 0.05, abajo, -B, B, 8);
}

function techoPlano(m: Malla, c: Casa, detalle: Detalle) {
  const A = c.ancho / 2,
    B = c.fondo / 2,
    y = c.muro + 0.34;
  m.pinta("liso", LOSA, 0.8);
  m.cara([
    [-A, y - 0.24, B],
    [A, y - 0.24, B],
    [A, y - 0.24, -B],
    [-A, y - 0.24, -B],
  ]);
  // el antepecho por dentro y su remate
  m.pinta(c.pared.capa, c.pared.color, 0.75);
  const g = 0.16;
  m.cara([
    [A - g, y - 0.24, B - g],
    [-A + g, y - 0.24, B - g],
    [-A + g, y, B - g],
    [A - g, y, B - g],
  ]);
  m.cara([
    [-A + g, y - 0.24, -B + g],
    [A - g, y - 0.24, -B + g],
    [A - g, y, -B + g],
    [-A + g, y, -B + g],
  ]);
  m.cara([
    [-A + g, y - 0.24, B - g],
    [-A + g, y - 0.24, -B + g],
    [-A + g, y, -B + g],
    [-A + g, y, B - g],
  ]);
  m.cara([
    [A - g, y - 0.24, -B + g],
    [A - g, y - 0.24, B - g],
    [A - g, y, B - g],
    [A - g, y, -B + g],
  ]);
  m.pinta("revoque", por(BLANCO, 0.95));
  const v = detalle ? 0.05 : 0.02,
    t = 0.07;
  m.caja(-A - v, A + v, y, y + t, B - g, B + v);
  m.caja(-A - v, A + v, y, y + t, -B - v, -B + g);
  m.caja(-A - v, -A + g, y, y + t, -B + g, B - g, 1 + 2 + 4);
  m.caja(A - g, A + v, y, y + t, -B + g, B - g, 1 + 2 + 4);
}

/* ------------------------------------------------------------------------------------------------ lo que rodea a la casa */

function chimenea(m: Malla, c: Casa, detalle: Detalle, azar: () => number) {
  const en = enElTecho(c),
    mitad = (c.pinon ? c.ancho : c.fondo) / 2,
    largo = (c.pinon ? c.fondo : c.ancho) / 2,
    r = (azar() < 0.5 ? 1 : -1) * mitad * (0.25 + azar() * 0.25),
    e = (azar() < 0.5 ? 1 : -1) * largo * (0.2 + azar() * 0.45),
    [a, , b] = en(e, r, 0),
    aca = altoDelTecho(c, a, b),
    abajo = aca - 0.45,
    // más alta que la cumbrera; en un techo de una sola agua o plano, lo que hace falta para que tire
    arriba =
      (c.techo.aguas === 2 && c.techo.tipo !== "losa" ? altoDelTecho(c, 0, 0) : aca) +
      0.62 +
      azar() * 0.25,
    ancho = 0.3 + azar() * 0.08,
    fondo = 0.24 + azar() * 0.06;
  if (azar() < 0.22 && c.techo.tipo === "chapa") {
    // caño de estufa
    m.pinta("liso", HIERRO);
    m.palo([a, abajo, b], [a, arriba, b], 0.09, 0.09, detalle === 2 ? 8 : 5);
    m.palo([a, arriba + 0.06, b], [a, arriba + 0.16, b], 0.17, 0.03, detalle === 2 ? 8 : 5);
    return;
  }
  const deLadrillo = c.pared.capa !== "revoque" || azar() < 0.2;
  m.pinta(deLadrillo ? "ladrillo" : "revoque", deLadrillo ? [1, 1, 1] : c.pared.color);
  m.caja(a - ancho, a + ancho, abajo, arriba, b - fondo, b + fondo, SIN_BASE);
  if (!detalle) return;
  m.pinta("revoque", por(BLANCO, 0.85));
  for (const [i, j] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const)
    m.caja(
      a + i * (ancho - 0.05) - 0.05,
      a + i * (ancho - 0.05) + 0.05,
      arriba,
      arriba + 0.16,
      b + j * (fondo - 0.05) - 0.05,
      b + j * (fondo - 0.05) + 0.05,
      1 + 2 + 16 + 32,
    );
  m.caja(
    a - ancho - 0.06,
    a + ancho + 0.06,
    arriba + 0.16,
    arriba + 0.23,
    b - fondo - 0.06,
    b + fondo + 0.06,
  );
}

function tanque(m: Malla, c: Casa, base: number, detalle: Detalle, azar: () => number) {
  const color: Color =
      azar() < 0.4 ? [0.07, 0.075, 0.09] : azar() < 0.5 ? [0.45, 0.44, 0.41] : [0.09, 0.2, 0.36],
    lados = detalle === 2 ? 12 : 7,
    a = c.ancho / 2 - 1,
    b = -c.fondo / 2 + 0.95;
  if (c.techo.tipo === "losa") {
    m.pinta("revoque", por(BLANCO, 0.8));
    m.caja(a - 0.6, a + 0.6, c.muro + 0.1, c.muro + 0.72, b - 0.6, b + 0.6, SIN_BASE);
    m.pinta("liso", color);
    m.palo([a, c.muro + 0.72, b], [a, c.muro + 1.66, b], 0.5, 0.52, lados);
    return;
  }
  // sobre un caballete, al fondo
  const z = -c.fondo / 2 - 1.1;
  m.pinta("madera", MADERA);
  for (const [i, j] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const)
    m.viga(
      [a + i * 0.5, base, z + j * 0.5],
      [a + i * 0.42, 2.7, z + j * 0.42],
      0.1,
      0.1,
      undefined,
      false,
    );
  m.caja(a - 0.62, a + 0.62, 2.7, 2.78, z - 0.62, z + 0.62);
  m.pinta("liso", color);
  m.palo([a, 2.78, z], [a, 3.7, z], 0.48, 0.5, lados);
}

/** Baranda de palos: `puntos` sobre el piso, a la altura `y`. */
function baranda(
  m: Malla,
  puntos: readonly (readonly [number, number])[],
  y: number,
  color: Color,
) {
  m.pinta("madera", color);
  for (let i = 1; i < puntos.length; i++) {
    const [a0, b0] = puntos[i - 1] as readonly [number, number],
      [a1, b1] = puntos[i] as readonly [number, number],
      l = Math.hypot(a1 - a0, b1 - b0),
      n = Math.max(1, Math.round(l / 1.25));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n,
        b = b0 + ((b1 - b0) * k) / n;
      m.caja(a - 0.04, a + 0.04, y, y + 0.96, b - 0.04, b + 0.04, SIN_BASE);
    }
    for (const h of [0.34, 0.64, 0.94])
      m.viga(
        [a0, y + h, b0],
        [a1, y + h, b1],
        h > 0.9 ? 0.1 : 0.035,
        h > 0.9 ? 0.04 : 0.08,
        undefined,
        false,
      );
  }
}

/** Escalones desde el piso de la casa hasta el suelo, hacia adelante. */
function escalera(m: Malla, a: number, b: number, abajo: number, ancho: number, deMadera: boolean) {
  const n = Math.max(1, Math.round(-abajo / 0.18)),
    sube = -abajo / n;
  if (n < 1 || abajo > -0.1) return;
  m.pinta(deMadera ? "madera" : "liso", deMadera ? MADERA : LOSA, 0.9);
  for (let i = 0; i < n; i++) {
    const y = -(i + 1) * sube,
      z = b + i * 0.29;
    if (deMadera) m.caja(a - ancho / 2, a + ancho / 2, y - 0.04, y, z, z + 0.31);
    else m.caja(a - ancho / 2, a + ancho / 2, abajo - 0.3, y, z, z + 0.31, SIN_BASE - 32);
  }
  if (deMadera)
    for (const s of [-1, 1])
      m.viga(
        [a + s * (ancho / 2 - 0.03), -0.1, b],
        [a + s * (ancho / 2 - 0.03), abajo - 0.1, b + n * 0.29],
        0.04,
        0.2,
        [1, 0, 0],
      );
}

/** Galería al frente: con techo propio o pérgola de palos y caña. */
function galeria(m: Malla, c: Casa, suelo: (a: number, b: number) => number, detalle: Detalle) {
  const b0 = c.fondo / 2,
    b1 = b0 + GALERIA,
    A = c.ancho / 2 - 0.05,
    // si la pared del frente es alta, el techo se le apoya a la altura del dintel
    contra = c.pinon || c.techo.aguas === 1 ? 2.52 : Math.max(2.3, c.muro - 0.22),
    adelante = c.galeria === "techada" ? contra - 0.34 : contra - 0.06,
    parantes = c.ancho > 6 ? 4 : 3,
    lados = detalle === 2 ? 7 : 4,
    abajo = Math.min(suelo(-A, b1), suelo(A, b1), suelo(0, b1)) - 0.3;
  // el piso: de tablas sobre pilotes o de cemento
  if (c.pilotes) {
    m.pinta("madera", MADERA, 0.8);
    m.caja(-A, A, -0.1, -0.01, b0, b1);
    m.pinta("madera", por(MADERA, 0.8), 0.8);
    for (let i = 0; i < parantes; i++) {
      const a = -A + 0.1 + ((2 * A - 0.2) * i) / (parantes - 1);
      m.palo(
        [a, suelo(a, b1 - 0.12) - 0.4, b1 - 0.12],
        [a, -0.08, b1 - 0.12],
        0.095,
        0.09,
        lados,
        false,
      );
    }
  } else {
    m.pinta("liso", LOSA, 0.85);
    m.caja(-A, A, abajo, -0.015, b0, b1, SIN_BASE - 32);
  }
  m.pinta("madera", MADERA_NUEVA, 0.9);
  for (let i = 0; i < parantes; i++) {
    const a = -A + 0.1 + ((2 * A - 0.2) * i) / (parantes - 1);
    m.palo([a, -0.02, b1 - 0.14], [a, adelante - 0.06, b1 - 0.14], 0.07, 0.065, lados, false);
  }
  m.viga([-A, adelante, b1 - 0.14], [A, adelante, b1 - 0.14], 0.09, 0.14);
  if (c.galeria === "techada") {
    const quincha = c.techo.tipo === "quincha",
      sale = 0.3,
      baja = ((contra - adelante) / GALERIA) * sale,
      p: [P3, P3, P3, P3] = [
        [-A - 0.18, adelante + 0.1 - baja, b1 + sale - 0.14],
        [A + 0.18, adelante + 0.1 - baja, b1 + sale - 0.14],
        [A + 0.18, contra + 0.1, b0],
        [-A - 0.18, contra + 0.1, b0],
      ];
    m.pinta(quincha ? "quincha" : "chapa", c.techo.color);
    m.cara(p);
    const g = quincha ? 0.16 : 0.04,
      abajoDe = p.map(([a, y, b]): P3 => [a, y - g, b]) as [P3, P3, P3, P3];
    m.pinta("madera", MADERA_NUEVA, 0.4);
    m.cara([abajoDe[1], abajoDe[0], abajoDe[3], abajoDe[2]]);
    m.pinta(quincha ? "quincha" : "liso", quincha ? PAJA_CORTADA : c.carpinteria, 0.9);
    m.cara([abajoDe[0], abajoDe[1], p[1], p[0]]);
    m.cara([abajoDe[1], abajoDe[2], p[2], p[1]]);
    m.cara([abajoDe[3], abajoDe[0], p[0], p[3]]);
  } else {
    // pérgola: tirantes y una estera de caña
    if (detalle === 2) {
      const n = Math.round((2 * A) / 0.75);
      for (let i = 0; i <= n; i++) {
        const a = -A + (2 * A * i) / n;
        m.viga([a, contra + 0.02, b0], [a, adelante + 0.1, b1 + 0.18], 0.05, 0.11, [1, 0, 0]);
      }
    }
    const y0 = contra + 0.1,
      y1 = adelante + 0.18;
    m.pinta("quincha", [1.1, 1, 0.86]);
    m.cara([
      [-A - 0.1, y1, b1 + 0.1],
      [A + 0.1, y1, b1 + 0.1],
      [A + 0.1, y0, b0],
      [-A - 0.1, y0, b0],
    ]);
    m.pinta("quincha", [1, 0.9, 0.76], 0.5);
    m.cara([
      [A + 0.1, y1 - 0.03, b1 + 0.1],
      [-A - 0.1, y1 - 0.03, b1 + 0.1],
      [-A - 0.1, y0 - 0.03, b0],
      [A + 0.1, y0 - 0.03, b0],
    ]);
  }
}

function balcon(m: Malla, c: Casa, base: number, detalle: Detalle) {
  const A = Math.min(c.ancho / 2 - 0.1, 2.1),
    b0 = c.fondo / 2,
    b1 = b0 + 1.35,
    y = ALTO_PISO;
  m.pinta("liso", por(LOSA, 1.15), 0.85);
  m.caja(-A, A, y - 0.14, y, b0, b1);
  m.pinta("madera", MADERA_NUEVA, 0.8);
  for (const s of [-1, 1])
    m.palo(
      [s * (A - 0.1), base - 0.3, b1 - 0.1],
      [s * (A - 0.1), y - 0.14, b1 - 0.1],
      0.08,
      0.075,
      detalle === 2 ? 7 : 4,
      false,
    );
  if (detalle === 2)
    baranda(
      m,
      [
        [-A + 0.04, b0],
        [-A + 0.04, b1 - 0.05],
        [A - 0.04, b1 - 0.05],
        [A - 0.04, b0],
      ],
      y,
      MADERA_NUEVA,
    );
  else {
    m.pinta("madera", MADERA_NUEVA, 0.7);
    m.viga([-A, y + 0.94, b1 - 0.05], [A, y + 0.94, b1 - 0.05], 0.07, 0.07);
    m.viga([-A, y + 0.5, b1 - 0.05], [A, y + 0.5, b1 - 0.05], 0.04, 0.06);
  }
}

/** Pilotes redondos de la cabaña, con su bastidor y la escalera. */
function sobrePilotes(
  m: Malla,
  c: Casa,
  suelo: (a: number, b: number) => number,
  detalle: Detalle,
) {
  const A = c.ancho / 2,
    B = c.fondo / 2,
    nA = Math.max(2, Math.round(c.ancho / 2.3)),
    nB = Math.max(2, Math.round(c.fondo / 2.3)),
    lados = detalle === 2 ? 8 : 4;
  m.pinta("madera", por(MADERA, 0.82), 0.8);
  for (let i = 0; i <= nA; i++)
    for (let j = 0; j <= nB; j++) {
      if (detalle < 2 && i > 0 && i < nA && j > 0 && j < nB) continue;
      const a = -A + 0.12 + ((c.ancho - 0.24) * i) / nA,
        b = -B + 0.12 + ((c.fondo - 0.24) * j) / nB;
      m.palo([a, suelo(a, b) - 0.4, b], [a, -0.2, b], 0.11, 0.105, lados, false);
    }
  m.pinta("madera", MADERA_NUEVA, 0.75);
  m.caja(-A - 0.03, A + 0.03, -0.24, 0.02, -B - 0.03, B + 0.03);
}

/** El cuerpo bajo del costado. Si la casa es de dos plantas, arriba lleva una terraza. */
function armarAla(m: Malla, c: Casa, abajo: number, detalle: Detalle, azar: () => number) {
  const ala = cuerposDe(c)[1];
  if (!ala || !c.ala) return;
  m.en(ala.x, c.piso, ala.z, c.giro);
  // la pared que da a la casa no se ve
  for (const lado of [0, 1, c.ala.lado > 0 ? 2 : 3] as const)
    fachada(m, ala, lado, abajo, detalle, azar);
  techoPlano(m, ala, detalle);
  if (detalle === 2 && c.pisos === 2) {
    const A = (ala.ancho / 2 - 0.08) * c.ala.lado,
      contra = (-ala.ancho / 2) * c.ala.lado,
      B = ala.fondo / 2 - 0.08;
    baranda(
      m,
      [
        [contra, B],
        [A, B],
        [A, -B],
        [contra, -B],
      ],
      ala.muro + 0.38,
      MADERA_NUEVA,
    );
  }
  m.en(c.x, c.piso, c.z, c.giro);
}

/* ------------------------------------------------------------------------------------------------ la casa entera */

export function armarCasa(m: Malla, c: Casa, suelo: Suelo, detalle: Detalle) {
  const azar = rng(c.semilla * 6151 + 31),
    cg = Math.cos(c.giro),
    sg = Math.sin(c.giro),
    // altura del suelo en un punto de la casa, desde su piso
    alli = (a: number, b: number) => suelo(c.x + a * cg + b * sg, c.z - a * sg + b * cg) - c.piso,
    adelante = c.fondo / 2 + (c.galeria ? GALERIA : 0);
  m.en(c.x, c.piso, c.z, c.giro).parte(
    c.x,
    c.piso + 2,
    c.z,
    Math.hypot(c.ancho, c.fondo + (c.galeria ? GALERIA : 0)) / 2 + 0.4,
    azar(),
  );
  const abajo = c.pilotes ? -0.02 : c.pie - c.piso;
  let entrada = 0;
  for (const lado of [0, 1, 2, 3] as const) {
    const vanos = fachada(m, c, lado, abajo, detalle, azar);
    if (lado === 0) entrada = vanos.find((v) => v.tipo === "puerta")?.u ?? 0;
  }
  if (c.techo.tipo === "quincha") techoDeQuincha(m, c, detalle, azar);
  else if (c.techo.tipo === "losa") techoPlano(m, c, detalle);
  else if (c.techo.aguas === 1) techoDeUnAgua(m, c, detalle);
  else if (c.techo.aguas === 4) techoDeCuatroAguas(m, c, detalle);
  else techoDeChapa(m, c, detalle);
  if (c.chimenea) chimenea(m, c, detalle, azar);
  if (c.tanque) tanque(m, c, alli(c.ancho / 2 - 1, -c.fondo / 2 - 1.1) - 0.2, detalle, azar);
  if (c.pilotes) sobrePilotes(m, c, alli, detalle);
  if (c.galeria) galeria(m, c, alli, detalle);
  if (c.pisos === 2) balcon(m, c, alli(0, c.fondo / 2 + 1.2), detalle);
  armarAla(m, c, abajo, detalle, azar);
  if (!detalle) return;
  const ancho = 1.15,
    hasta = alli(entrada, adelante + 0.5);
  if (c.pilotes) {
    const hondo = c.galeria ? 0 : 1.2;
    if (hondo) {
      // descanso delante de la puerta
      m.pinta("madera", MADERA, 0.85);
      m.caja(entrada - 0.8, entrada + 0.8, -0.09, -0.01, adelante, adelante + hondo);
      for (const s of [-1, 1])
        m.palo(
          [entrada + s * 0.72, alli(entrada, adelante + hondo) - 0.4, adelante + hondo - 0.08],
          [entrada + s * 0.72, -0.09, adelante + hondo - 0.08],
          0.07,
          0.07,
          detalle === 2 ? 7 : 4,
          false,
        );
    }
    if (detalle === 2 && c.galeria && c.pilotes > 0.7) {
      const A = c.ancho / 2 - 0.12,
        b = adelante - 0.14;
      baranda(
        m,
        [
          [-A, c.fondo / 2],
          [-A, b],
          [entrada - 0.7, b],
        ],
        -0.01,
        MADERA,
      );
      baranda(
        m,
        [
          [entrada + 0.7, b],
          [A, b],
          [A, c.fondo / 2],
        ],
        -0.01,
        MADERA,
      );
    }
    escalera(m, entrada, adelante + hondo, alli(entrada, adelante + hondo + 0.6), ancho, true);
  } else if (detalle === 2) escalera(m, entrada, adelante, hasta, ancho + 0.3, false);
}

/* ------------------------------------------------------------------------------------------------ postes, cercos y cables */

export function armarPoste(m: Malla, p: Poste, fino: boolean) {
  m.en(p.x, p.y, p.z, p.giro).parte(p.x, p.y + 3, p.z, 0.4, 0.5);
  // casi todos ya grises de sol; alguno, todavía oscuro
  const l = Math.sqrt(p.lavado);
  m.pinta("madera", [0.52 + 0.83 * l, 0.44 + 0.84 * l, 0.38 + 0.74 * l]);
  m.palo([0, -0.6, 0], [0, p.alto, 0], 0.14, 0.09, fino ? 9 : 5);
  m.viga([-0.75, p.alto - 0.45, 0.1], [0.75, p.alto - 0.45, 0.1], 0.09, 0.11, [0, 0, 1]);
  if (fino) {
    m.pinta("liso", [0.5, 0.48, 0.44]);
    for (const a of [-0.55, 0.55])
      m.palo([a, p.alto - 0.4, 0.1], [a, p.alto - 0.24, 0.1], 0.045, 0.03, 6);
    m.palo([0, p.alto, 0], [0, p.alto + 0.12, 0], 0.045, 0.03, 6);
  }
  if (!p.farol) return;
  m.pinta("liso", [0.42, 0.43, 0.43]);
  m.viga([0, p.alto - 1.5, 0], [1.3, p.alto - 1.05, 0], 0.05, 0.05);
  m.pinta("liso", [0.36, 0.37, 0.37]);
  m.caja(1.2, 1.72, p.alto - 1.07, p.alto - 0.98, -0.11, 0.11);
  m.pinta("liso", [0.8, 0.78, 0.72], 1, 2);
  m.caja(1.26, 1.66, p.alto - 1.1, p.alto - 1.07, -0.08, 0.08);
}

/** Hasta qué distancia del lote se ven los cantos de las tablas de un cerco y las hojas de una yuca, una por una (m). */
const CANTOS = 90;
function armarCerco(m: Malla, c: Cerco, suelo: Suelo, fino: boolean, hilos: Hilos) {
  const azar = rng(c.semilla * 77 + 3);
  for (let i = 1; i < c.puntos.length; i++) {
    const p = c.puntos[i - 1] as { x: number; z: number },
      q = c.puntos[i] as { x: number; z: number },
      l = Math.hypot(q.x - p.x, q.z - p.z),
      ux = (q.x - p.x) / l,
      uz = (q.z - p.z) / l,
      giro = Math.atan2(-uz, ux),
      en = (d: number) => {
        const x = p.x + ux * d,
          z = p.z + uz * d;
        return { x, z, y: suelo(x, z) };
      };
    if (c.tipo === "tablas") {
      const paso = fino ? 0.165 : 0.5;
      for (let d = 0.06; d < l; d += paso) {
        const { x, y, z } = en(d),
          alto = 0.92 + (azar() - 0.5) * 0.3,
          ancho = fino ? 0.055 + azar() * 0.02 : 0.22;
        m.en(x, y, z, giro + (azar() - 0.5) * 0.12).parte(x, y, z, 0.2, azar());
        m.pinta("madera", por(MADERA, 0.8 + azar() * 0.35));
        const baja = (azar() - 0.5) * 0.06;
        m.cara(
          [
            [-ancho, -0.2, 0.012],
            [ancho, -0.2, 0.012],
            [ancho, alto + baja, 0.012],
            [-ancho, alto, 0.012],
          ],
          d * 1.7,
          0,
        );
        m.cara(
          [
            [ancho, -0.2, -0.012],
            [-ancho, -0.2, -0.012],
            [-ancho, alto, -0.012],
            [ancho, alto + baja, -0.012],
          ],
          d * 1.7,
          0,
        );
        // el canto de las tablas, solo donde se las puede mirar de cerca
        if (!fino || Math.hypot(x, z) > CANTOS) continue;
        m.cara([
          [-ancho, alto, 0.012],
          [ancho, alto + baja, 0.012],
          [ancho, alto + baja, -0.012],
          [-ancho, alto, -0.012],
        ]);
        m.cara([
          [ancho, -0.2, 0.012],
          [ancho, -0.2, -0.012],
          [ancho, alto + baja, -0.012],
          [ancho, alto + baja, 0.012],
        ]);
        m.cara([
          [-ancho, -0.2, -0.012],
          [-ancho, -0.2, 0.012],
          [-ancho, alto, 0.012],
          [-ancho, alto, -0.012],
        ]);
      }
      continue;
    }
    // palos y alambre: bajo adelante y algo más alto a los costados
    const alto = i === (c.semilla % 2 ? 2 : 1) ? 0.95 : 0.6,
      n = Math.max(1, Math.round(l / 2.2));
    let antes: P3 | null = null;
    for (let k = 0; k <= n; k++) {
      const { x, y, z } = en((l * k) / n),
        h = alto + (azar() - 0.5) * 0.12;
      m.en(x, y, z, azar() * 6).parte(x, y, z, 0.2, azar());
      m.pinta("madera", por(MADERA, 0.6 + azar() * 0.4));
      m.palo(
        [0, -0.3, 0],
        [(azar() - 0.5) * 0.06, h, (azar() - 0.5) * 0.06],
        0.05,
        0.042,
        fino ? 6 : 4,
      );
      const este: P3 = [x, y, z];
      if (antes && fino)
        for (const f of [0.35, 0.65, 0.92])
          hilos.linea([antes[0], antes[1] + alto * f, antes[2]], [x, y + alto * f, z]);
      antes = este;
    }
  }
}

/* ------------------------------------------------------------------------------------------------ el pueblo */

/** En cuántas mallas se reparte, según hacia dónde queda del lote: lo que no entra en la vista no se dibuja. */
const SECTORES = 6;
/** Hasta dónde llega el detalle completo y el mediano (m desde el lote): más allá no se puede caminar. */
const CERCA = 105,
  MEDIO = 175,
  /** En un equipo modesto, las casas de más allá no se dibujan (m): ocuparían unos pocos píxeles. */
  FONDO = 290;

export type MallasDelPueblo = { mallas: THREE.BufferGeometry[]; hilos: THREE.BufferGeometry };
/** Arma el pueblo, casa por casa. `suelo`: altura del terreno o de la piedra. */
export function* mallasDelPueblo(p: Pueblo, suelo: Suelo, fino: boolean): Tarea<MallasDelPueblo> {
  const sectores = Array.from({ length: SECTORES }, () => new Malla()),
    en = (x: number, z: number) =>
      sectores[
        Math.floor(((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * SECTORES) % SECTORES
      ] as Malla,
    hilos = new Hilos();
  for (const c of p.casas) {
    const lejos = Math.hypot(c.x, c.z);
    if (!fino && lejos > FONDO) continue;
    armarCasa(en(c.x, c.z), c, suelo, !fino ? 0 : lejos < CERCA ? 2 : lejos < MEDIO ? 1 : 0);
    yield;
  }
  for (const c of p.postes) armarPoste(en(c.x, c.z), c, fino);
  yield;
  for (const c of p.cercos) {
    const { x, z } = c.puntos[0] as { x: number; z: number };
    if (Math.hypot(x, z) < (fino ? MEDIO : 110)) armarCerco(en(x, z), c, suelo, fino, hilos);
  }
  yield;
  for (const c of p.autos) armarAuto(en(c.x, c.z), c, fino && Math.hypot(c.x, c.z) < CERCA);
  yield;
  for (const b of p.barcas) armarBarca(en(b.x, b.z), b, fino, hilos);
  for (const g of p.guinches) armarGuinche(en(g.x, g.z), g, fino);
  for (const b of p.bultos) armarBulto(en(b.x, b.z), b, fino);
  yield;
  for (const q of p.plantas)
    armarPlanta(en(q.x, q.z), q, !fino ? 0 : Math.hypot(q.x, q.z) < CANTOS ? 2 : 1);
  yield;
  for (const c of [...p.cables, ...p.acometidas]) hilos.tender(c.de, c.a, c.comba, fino ? 9 : 5);
  const mallas: THREE.BufferGeometry[] = [];
  for (const m of sectores) {
    if (m.vertices) mallas.push(m.geometria());
    yield;
  }
  return { mallas, hilos: hilos.geometria() };
}

const armados = new Map<string, MallasDelPueblo>();
/** Las mallas del pueblo de un bioma (`null` si no tiene). Se arman una sola vez por nivel de detalle. */
export function* mallasDePueblo(bioma: Bioma, fino: boolean): Tarea<MallasDelPueblo | null> {
  const clave = `${bioma.id}:${fino}`,
    ya = armados.get(clave),
    pueblo = bioma.pueblo?.();
  if (ya || !pueblo) return ya ?? null;
  yield;
  // se pisa la tierra o la piedra, lo que esté más arriba
  const mallas = yield* mallasDelPueblo(
    pueblo,
    (x, z) =>
      Math.max(bioma.tierra?.(x, z) ?? bioma.height(x, z), bioma.piedra?.(x, z) ?? -Infinity),
    fino,
  );
  armados.set(clave, mallas);
  return mallas;
}

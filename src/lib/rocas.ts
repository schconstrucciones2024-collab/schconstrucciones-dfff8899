import { type Giro, alMundo } from "@/config/escenarios";
import FICHAS from "@/config/rocas.json";
import type { Point } from "@/config/geometry";
import { rng, type Bioma, type LandscapeLevel, type SombraDePie } from "./landscape";
import { marAdentro } from "./costa";
import type { Solido } from "./solidos";

/**
 * Las bochas sueltas de la costa de granito: dónde va cada una y qué parte se puede trepar. Las formas salen de piedras escaneadas y
 * gastadas (`tools/paisaje/rocas.py`); acá, solo el reparto y los choques, como funciones puras. Las lajas y los lomos sobre los que
 * se apoyan están en `granito.ts`.
 */

/** Ficha de cada piedra (medidas para radio 1). `escalones`: contornos en planta, de abajo hacia arriba, en centésimos de radio. */
export type FichaRoca = {
  id: string;
  alto: number;
  niveles: { desde: number; vertices: number; triangulos: number }[];
  escalones: number[][][];
};
export const PIEDRAS = FICHAS.piedras as FichaRoca[];

export type Roca = {
  /** Cuál de las `PIEDRAS`. */
  pieza: number;
  x: number;
  y: number;
  z: number;
  rot: number;
  /** Radio en planta (m) y cuánto se estira a lo alto. */
  r: number;
  alto: number;
  /** Variación de color (−1 a 1). */
  tono: number;
};
/** Altura de la parte más alta de una roca (m). */
export const cimaDe = (p: Roca) => p.y + (PIEDRAS[p.pieza] as FichaRoca).alto * p.r * p.alto;

/** Cuántas se dibujan según la calidad. */
export const ROCAS_SUELTAS: Record<LandscapeLevel, number> = {
  economico: 70,
  alto: 170,
  ultra: 260,
};

/** El punto más bajo del terreno debajo de una roca: ninguna queda con un costado en el aire. */
function apoyoDe(bioma: Bioma, x: number, z: number, r: number): number {
  let y = bioma.height(x, z);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    y = Math.min(y, bioma.height(x + Math.cos(a) * r * 0.7, z + Math.sin(a) * r * 0.7) + 0.05 * r);
  }
  return y;
}

/**
 * Reparte las bochas de un paisaje, de muchos tamaños: pocas grandes y muchas chicas. Con menos cantidad se quedan las más grandes,
 * así cada calidad muestra el mismo lugar.
 */
export function repartirRocas(bioma: Bioma, nivel: LandscapeLevel): Roca[] {
  const { rocas } = bioma;
  if (!rocas) return [];
  const azar = rng(bioma.seed + 29),
    sueltas: Roca[] = [],
    { hasta } = rocas,
    total = Math.round(ROCAS_SUELTAS.ultra * rocas.cuantas);
  for (let i = 0; i < total * 160 && sueltas.length < total; i++) {
    const a = azar() * Math.PI * 2,
      d = Math.sqrt(38 ** 2 + azar() * (hasta ** 2 - 38 ** 2)),
      x = Math.cos(a) * d,
      z = Math.sin(a) * d,
      suerte = azar();
    if (suerte > rocas.densidad(x, z)) continue;
    const r = 0.28 + 2.1 * azar() ** 3.4,
      pieza = Math.floor(azar() * PIEDRAS.length),
      rot = azar() * Math.PI * 2,
      alto = 0.8 + azar() * 0.4,
      tono = azar() * 2 - 1;
    if (sueltas.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * 0.78)) continue;
    const roca: Roca = { pieza, x, y: apoyoDe(bioma, x, z, r), z, rot, r, alto, tono };
    // las que quedarían tapadas por el agua no se ven
    if (bioma.mar && marAdentro(bioma.mar, x, z) > -1 && cimaDe(roca) < bioma.mar.nivel + 0.12)
      continue;
    sueltas.push(roca);
  }
  const quedan = Math.round(ROCAS_SUELTAS[nivel] * rocas.cuantas);
  return sueltas.sort((p, q) => q.r - p.r).slice(0, quedan);
}

/** Sombra que deja cada roca a su alrededor, para los mapas del suelo. */
export const sombrasDeRocas = (rocas: readonly Roca[]): SombraDePie[] =>
  rocas
    .filter((p) => p.r > 0.7)
    .map((p) => ({ x: p.x, z: p.z, radio: p.r * 1.3 + 0.4, fuerza: 0.5 }));

/** Contornos de una roca puesta en su lugar, escalón por escalón: la altura de cada uno y sus aros en planta. */
export function escalonesDe(p: Roca): { y: number; aros: Point[][] }[] {
  const ficha = PIEDRAS[p.pieza] as FichaRoca,
    c = Math.cos(p.rot),
    s = Math.sin(p.rot),
    n = ficha.escalones.length;
  return ficha.escalones.map((aros, k) => ({
    y: p.y + ((k + 1) / n) * ficha.alto * p.r * p.alto,
    aros: aros.map((plano) => {
      const ring: Point[] = [];
      for (let i = 0; i < plano.length; i += 2) {
        const x = ((plano[i] as number) / 100) * p.r,
          z = ((plano[i + 1] as number) / 100) * p.r;
        ring.push({ x: p.x + x * c + z * s, z: p.z - x * s + z * c });
      }
      return ring;
    }),
  }));
}

/**
 * Las rocas como las siente quien camina: cada una es una escalera de contornos. Donde la piedra es tendida, los escalones quedan
 * separados y se sube caminando; donde es empinada, quedan juntos y frena. `alcance`: hasta dónde se puede llegar (m).
 */
export function solidosDeRocas(rocas: readonly Roca[], giro: Giro, alcance: number): Solido[] {
  const out: Solido[] = [];
  for (const p of rocas) {
    if (Math.hypot(p.x, p.z) - p.r > alcance) continue;
    for (const { y, aros } of escalonesDe(p))
      for (const aro of aros)
        out.push({
          ring: aro.map((q) => alMundo(q.x, q.z, giro)),
          y0: p.y - 3,
          y1: y,
          pisable: true,
        });
  }
  return out;
}

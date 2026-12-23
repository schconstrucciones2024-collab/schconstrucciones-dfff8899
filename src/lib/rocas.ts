import { type Giro, alMundo } from "@/config/escenarios";
import FICHAS from "@/config/rocas.json";
import type { Point } from "@/config/geometry";
import { rng, type Bioma, type LandscapeLevel, type SombraDePie } from "./landscape";
import { marAdentro } from "./costa";
import type { Solido } from "./solidos";

/**
 * Rocas de la costa: dónde va cada una, qué parte se puede trepar y cómo rompe el mar contra ellas. Las formas salen de piedras
 * escaneadas (`tools/paisaje/rocas.py`); acá, solo el reparto y los choques, como funciones puras.
 */

/** Ficha de cada piedra (medidas para radio 1). `escalones`: contornos en planta, de abajo hacia arriba, en centésimos de radio. */
export type FichaRoca = {
  id: string;
  macizo: boolean;
  alto: number;
  niveles: { desde: number; vertices: number; triangulos: number }[];
  escalones: number[][][];
};
export const PIEDRAS = FICHAS.piedras as FichaRoca[];
const SUELTAS = PIEDRAS.flatMap((p, i) => (p.macizo ? [] : [i]));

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

/** Piedras sueltas que se dibujan según la calidad. Los macizos van siempre. */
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
 * Reparte las rocas de un paisaje: primero los macizos y, alrededor, piedras sueltas de muchos tamaños (pocas grandes, muchas
 * chicas). Con menos cantidad se quedan las más grandes, así cada calidad muestra el mismo lugar.
 */
export function repartirRocas(bioma: Bioma, nivel: LandscapeLevel): Roca[] {
  const { rocas } = bioma;
  if (!rocas) return [];
  const azar = rng(bioma.seed + 29),
    macizos = rocas.macizos.map((m): Roca => {
      const pieza = PIEDRAS.findIndex((p) => p.id === m.pieza),
        alto = 0.9 + azar() * 0.35,
        fondo = apoyoDe(bioma, m.x, m.z, m.r),
        // los que están mar adentro siguen hasta el fondo, que no se ve: alcanza con que asome la parte de arriba
        y = bioma.mar
          ? Math.max(
              fondo,
              bioma.mar.nivel - 0.45 * (PIEDRAS[pieza] as FichaRoca).alto * m.r * alto,
            )
          : fondo;
      return { pieza, x: m.x, y, z: m.z, rot: m.rot, r: m.r, alto, tono: azar() * 2 - 1 };
    }),
    sueltas: Roca[] = [],
    total = Math.round(ROCAS_SUELTAS.ultra * rocas.cuantas);
  for (let i = 0; i < total * 160 && sueltas.length < total; i++) {
    const a = azar() * Math.PI * 2,
      d = Math.sqrt(38 ** 2 + azar() * (140 ** 2 - 38 ** 2)),
      x = Math.cos(a) * d,
      z = Math.sin(a) * d,
      suerte = azar();
    if (suerte > rocas.densidad(x, z)) continue;
    const r = 0.28 + 2.1 * azar() ** 3.4,
      pieza = SUELTAS[Math.floor(azar() * SUELTAS.length)] as number,
      rot = azar() * Math.PI * 2,
      alto = 0.8 + azar() * 0.4,
      tono = azar() * 2 - 1;
    // apoyadas contra un macizo sí; adentro, no
    if (macizos.some((m) => Math.hypot(m.x - x, m.z - z) < m.r * 0.72 - r * 0.3)) continue;
    if (sueltas.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * 0.78)) continue;
    const roca: Roca = { pieza, x, y: apoyoDe(bioma, x, z, r), z, rot, r, alto, tono };
    // las que quedarían tapadas por el agua no se ven
    if (bioma.mar && marAdentro(bioma.mar, x, z) > -1 && cimaDe(roca) < bioma.mar.nivel + 0.12)
      continue;
    sueltas.push(roca);
  }
  const quedan = Math.round(ROCAS_SUELTAS[nivel] * rocas.cuantas);
  return [...macizos, ...sueltas.sort((p, q) => q.r - p.r).slice(0, quedan)];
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

/** Altura (m) que piden los macizos en un punto, para que la cámara no los atraviese; −∞ si ahí no hay ninguno. */
export function techoDeMacizos(bioma: Bioma, x: number, z: number): number {
  let y = -Infinity;
  for (const m of bioma.rocas?.macizos ?? []) {
    const q = Math.hypot(x - m.x, z - m.z) / m.r;
    if (q < 1.2) y = Math.max(y, bioma.height(m.x, m.z) + 0.5 * m.r * (1 - q / 1.2));
  }
  return y;
}

/** Dónde rompe el mar contra las rocas: una grilla sobre el agua de la punta, con cuán cerca hay una piedra que asoma. */
export type Rompiente = { x: number; z: number; lado: number; n: number; data: Uint8Array };
/** Hasta dónde llega la espuma alrededor de una roca (m): la que bulle contra la piedra y las hilachas que quedan flotando. */
const ESPUMA = { cerca: 2.6, lejos: 9 } as const;
export function rompienteDe(rocas: readonly Roca[], bioma: Bioma, n = 256): Rompiente | null {
  const { mar } = bioma;
  if (!mar) return null;
  const mojadas = rocas.filter(
    (p) => marAdentro(mar, p.x, p.z) > -p.r - 3 && p.y < mar.nivel + 0.4 && cimaDe(p) > mar.nivel,
  );
  if (!mojadas.length) return null;
  const x0 = Math.min(...mojadas.map((p) => p.x - p.r)) - 12,
    x1 = Math.max(...mojadas.map((p) => p.x + p.r)) + 12,
    z0 = Math.min(...mojadas.map((p) => p.z - p.r)) - 12,
    z1 = Math.max(...mojadas.map((p) => p.z + p.r)) + 12,
    lado = Math.max(x1 - x0, z1 - z0),
    celda = lado / n,
    data = new Uint8Array(n * n * 2);
  for (const p of mojadas) {
    const borde = p.r * 0.8,
      hasta = borde + ESPUMA.lejos * Math.min(1, 0.35 + p.r / 4);
    for (
      let j = Math.max(0, Math.floor((p.z - hasta - z0) / celda));
      j <= Math.min(n - 1, Math.ceil((p.z + hasta - z0) / celda));
      j++
    )
      for (
        let i = Math.max(0, Math.floor((p.x - hasta - x0) / celda));
        i <= Math.min(n - 1, Math.ceil((p.x + hasta - x0) / celda));
        i++
      ) {
        const d = Math.hypot(x0 + (i + 0.5) * celda - p.x, z0 + (j + 0.5) * celda - p.z) - borde,
          k = (j * n + i) * 2,
          cerca = Math.max(0, 1 - Math.max(0, d) / ESPUMA.cerca),
          lejos = Math.max(0, 1 - Math.max(0, d) / (hasta - borde));
        data[k] = Math.max(data[k] as number, Math.round(cerca * 255));
        data[k + 1] = Math.max(data[k + 1] as number, Math.round(lejos * 255));
      }
  }
  return { x: x0, z: z0, lado, n, data };
}

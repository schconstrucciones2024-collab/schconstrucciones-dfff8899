import * as THREE from "three";
import { desdeCosta } from "@/lib/costa";
import { AFLORAMIENTOS, enLaTrama } from "@/lib/granito";
import type { Bioma, LandscapeLevel } from "@/lib/landscape";
import type { Tarea } from "@/lib/tandas";

/**
 * Malla de las lajas y los lomos de granito de la costa: fina, y solo donde asoma la piedra, que se hunde en la arena en los bordes.
 * El relieve sale de `src/lib/granito.ts` (el mismo que pisa quien camina) y las grietas finas las dibuja el material.
 */

/** Zonas de piedra (s0, s1, t0, t1, en las coordenadas de la costa) y paso de la malla en cada calidad (m). */
type Zona = { s: [number, number]; t: [number, number]; paso: Record<LandscapeLevel, number> };
const ZONAS: Zona[] = [
  // la punta: es lo que se ve desde la casa y donde se camina
  { s: [92, 250], t: [70, 170], paso: { economico: 1, alto: 0.5, ultra: 0.42 } },
  // la costa de atrás de la punta, con las casas encima
  { s: [-116, 92], t: [118, 252], paso: { economico: 1.7, alto: 0.85, ultra: 0.7 } },
  // el cerro del otro lado de la ensenada
  { s: [204, 348], t: [-410, -232], paso: { economico: 3.4, alto: 2, ultra: 1.7 } },
  ...AFLORAMIENTOS.map(({ s, t, r }): Zona => ({
    s: [s - r * 1.4, s + r * 1.4],
    t: [t - r * 1.4, t + r * 1.4],
    paso: { economico: 0.75, alto: 0.36, ultra: 0.3 },
  })),
];

/** Promedio en un cuadrado de `r` celdas alrededor de cada punto (dos pasadas, por filas y por columnas). */
function promediar(y: Float32Array, n: number, m: number, r: number): Float32Array {
  const pasada = (de: Float32Array, a: number, b: number, salto: number, fila: number) => {
    const out = new Float32Array(de.length);
    for (let i = 0; i < a; i++) {
      let suma = 0,
        hay = 0;
      for (let j = -r; j < b; j++) {
        if (j + r < b) {
          suma += de[i * fila + (j + r) * salto] as number;
          hay++;
        }
        if (j - r - 1 >= 0) {
          suma -= de[i * fila + (j - r - 1) * salto] as number;
          hay--;
        }
        if (j >= 0) out[i * fila + j * salto] = suma / hay;
      }
    }
    return out;
  };
  return pasada(pasada(y, n, m, 1, m), m, n, m, 1);
}

/** Malla de una zona, en tandas. `null` si ahí no asoma ninguna piedra. */
function* mallaDeZona(
  { s, t, paso }: Zona,
  bioma: Bioma,
  level: LandscapeLevel,
): Tarea<THREE.BufferGeometry | null> {
  const p = paso[level],
    n = Math.ceil((s[1] - s[0]) / p) + 1,
    m = Math.ceil((t[1] - t[0]) / p) + 1,
    total = n * m,
    piedra = bioma.piedra as Bioma["height"],
    tierra = bioma.tierra as Bioma["height"],
    nivel = bioma.mar?.nivel ?? -Infinity,
    y = new Float32Array(total),
    arena = new Float32Array(total),
    xz = new Float32Array(total * 2);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const k = i * m + j,
        { x, z } = desdeCosta(s[0] + i * p, t[0] + j * p);
      xz[k * 2] = x;
      xz[k * 2 + 1] = z;
      y[k] = piedra(x, z);
      arena[k] = y[k] === -Infinity ? 0 : tierra(x, z);
    }
    if (i % 24 === 23) yield;
  }
  // qué celdas se dibujan: donde la piedra asoma de la arena, con un margen que queda enterrado, y no muy hondo bajo el agua
  const usado = new Int32Array(total).fill(-1),
    asoma = (k: number) =>
      (y[k] as number) > (arena[k] as number) - 0.12 && (y[k] as number) > nivel - 2.2,
    celdas: number[] = [];
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j;
      if (asoma(a) || asoma(a + 1) || asoma(a + m) || asoma(a + m + 1)) celdas.push(a);
    }
  if (!celdas.length) return null;
  // donde la piedra termina de golpe (no hay ninguna cerca) el borde se hunde en la arena
  for (let k = 0; k < total; k++)
    if (y[k] === -Infinity) {
      arena[k] = tierra(xz[k * 2] as number, xz[k * 2 + 1] as number);
      y[k] = (arena[k] as number) - 0.9;
    }
  yield;
  // cuánto cielo ve cada punto: cuánto más bajo está que lo que lo rodea, a dos escalas
  const cima = y.map((v, k) => Math.max(v, arena[k] as number, nivel - 0.4)),
    cerca = promediar(cima, n, m, Math.max(1, Math.round(0.9 / p))),
    lejos = promediar(cima, n, m, Math.max(2, Math.round(2.6 / p)));
  let cuantos = 0;
  const idx: number[] = [],
    poner = (k: number) => (usado[k] === -1 ? (usado[k] = cuantos++) : (usado[k] as number));
  for (const a of celdas) {
    const [q, r, u, v] = [poner(a), poner(a + 1), poner(a + m), poner(a + m + 1)] as const,
      cae = Math.abs((y[a] as number) - (y[a + m + 1] as number)),
      cruza = Math.abs((y[a + 1] as number) - (y[a + m] as number));
    if (cae < cruza) idx.push(q, r, v, q, v, u);
    else idx.push(q, r, u, r, v, u);
  }
  const pos = new Float32Array(cuantos * 3),
    nor = new Float32Array(cuantos * 3),
    luz = new Uint8Array(cuantos * 2),
    losa = new Float32Array(cuantos * 3);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const k = i * m + j,
        w = usado[k] as number;
      if (w < 0) continue;
      const v = y[k] as number,
        at = (di: number, dj: number) =>
          y[
            Math.min(n - 1, Math.max(0, i + di)) * m + Math.min(m - 1, Math.max(0, j + dj))
          ] as number,
        // pendiente en `s` y `t`, y de ahí al paisaje
        gs = (at(1, 0) - at(-1, 0)) / (2 * p),
        gt = (at(0, 1) - at(0, -1)) / (2 * p),
        g = desdeCosta(gs, gt),
        l = Math.hypot(g.x, 1, g.z),
        abierto = 1 - 0.62 * ((cerca[k] as number) - v) - 0.34 * ((lejos[k] as number) - v),
        trama = enLaTrama(s[0] + i * p, t[0] + j * p);
      pos.set([xz[k * 2] as number, v, xz[k * 2 + 1] as number], w * 3);
      nor.set([-g.x / l, 1 / l, -g.z / l], w * 3);
      const c = Math.round(255 * Math.min(1, Math.max(0.1, abierto)));
      luz.set([c, Math.min(255, 110 + c * 0.7)], w * 2);
      losa.set([trama.a, trama.b, v - (arena[k] as number)], w * 3);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("abierto", new THREE.BufferAttribute(luz, 2, true));
  g.setAttribute("losa", new THREE.BufferAttribute(losa, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const mallas = new Map<string, THREE.BufferGeometry[]>();
const claveGranito = (bioma: Bioma, level: LandscapeLevel) => `${bioma.id}:${level}`;
/** Las mallas de todas las zonas, en tandas; quedan para cuando se vuelva a elegir el entorno. */
export function* mallasDeGranito(
  bioma: Bioma,
  level: LandscapeLevel,
): Tarea<THREE.BufferGeometry[]> {
  const key = claveGranito(bioma, level),
    hechas = mallas.get(key);
  if (hechas) return hechas;
  const out: THREE.BufferGeometry[] = [];
  for (const z of ZONAS) {
    const g = yield* mallaDeZona(z, bioma, level);
    if (g) out.push(g);
    yield;
  }
  mallas.set(key, out);
  return out;
}

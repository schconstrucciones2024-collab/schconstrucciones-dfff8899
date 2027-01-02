import * as THREE from "three";
import { desdeCosta } from "@/lib/costa";
import { smoothstep, type Bioma, type LandscapeLevel } from "@/lib/landscape";
import { llanoEn, type Apoyo } from "@/lib/apoyo";
import { aLaOrilla } from "@/lib/litoral";
import { OLA, type Oleaje } from "@/lib/olas";
import type { Tarea } from "@/lib/tandas";

/**
 * Mallas de los paisajes con relieve cerca de la casa: una grilla alineada con la costa, de paso fino donde se mira de cerca (el
 * lote, el médano y la playa) y cada vez más abierta hacia el horizonte. El terreno y el mar usan los mismos ejes, así el agua que
 * sube por la arena apoya justo sobre ella.
 */

/**
 * Posiciones a lo largo de un eje: paso `fino` entre `desde` y `hasta`, y de ahí para afuera crece `crece` por celda hasta `lejos`. En cada
 * tramo de `medias` el paso no pasa del suyo.
 */
export function ejes(
  desde: number,
  hasta: number,
  fino: number,
  crece: number,
  lejos: readonly [number, number],
  medias: readonly { paso: number; en: readonly [number, number] }[] = [],
): number[] {
  const n = Math.max(1, Math.round((hasta - desde) / fino)),
    medio = Array.from({ length: n + 1 }, (_, i) => desde + ((hasta - desde) * i) / n),
    hacia = (a: number, b: number) => {
      const out: number[] = [],
        lado = Math.sign(b - a);
      let paso = fino,
        v = a;
      for (;;) {
        paso *= crece;
        // donde el relieve tiene filo, la grilla no se abre más que esto
        for (const m of medias) if (v > m.en[0] && v < m.en[1]) paso = Math.min(paso, m.paso);
        v += paso * lado;
        if ((b - v) * lado < paso * 0.6) break;
        out.push(v);
      }
      out.push(b);
      return out;
    };
  return [...hacia(desde, lejos[0]).reverse(), ...medio, ...hacia(hasta, lejos[1])];
}

/** Paso de la grilla junto a la casa, cuánto se abre y cuál es el mayor en el pueblo y en lo que tiene filo, según la calidad. */
const PASO: Record<LandscapeLevel, { fino: number; crece: number; medio: number; filo: number }> = {
  economico: { fino: 2, crece: 1.085, medio: 7, filo: 7 },
  alto: { fino: 1.15, crece: 1.055, medio: 3.6, filo: 2.5 },
  ultra: { fino: 1, crece: 1.045, medio: 2.9, filo: 2 },
};
/** La parte que se mira de cerca, en las coordenadas de la costa: el lote, el médano y la playa de adelante. */
const CERCA = { s: [-34, 104], t: [-50, 78] } as const;
/** El pueblo, los médanos grandes y las puntas: se ven enteros desde arriba. */
const MEDIA = { s: [-330, 250], t: [-90, 300] } as const;
/** Lo que tiene filo: las crestas del médano grande y las lajas de la punta. */
const FILO = {
  s: [
    [-300, -130],
    [100, 212],
  ],
  t: [
    [78, 150],
    [172, 246],
  ],
} as const;
/** Hasta dónde llegan el mar y la tierra (m): el horizonte (ver `horizonte.ts`). */
const HORIZONTE = 1500;
/** Más lejos que esto, los datos de cada vértice reemplazan a los mapas del suelo (ver `TERRAIN_MAP`). */
const SIN_MAPAS = 150;
const ejesDe = (level: LandscapeLevel) => {
  const { fino, crece, medio, filo } = PASO[level],
    eje = (k: "s" | "t") =>
      ejes(
        CERCA[k][0],
        CERCA[k][1],
        fino,
        crece,
        [-HORIZONTE, HORIZONTE],
        [{ paso: medio, en: MEDIA[k] }, ...FILO[k].map((en) => ({ paso: filo, en }))],
      );
  return { ss: eje("s"), ts: eje("t") };
};
/** Los dos triángulos de una celda: la diagonal va por donde el terreno se quiebra menos, así los filos no quedan en serrucho. */
function partirCelda(idx: number[], a: number, n: number, y: (k: number) => number) {
  const b = a + 1,
    c = a + n,
    d = c + 1;
  if (Math.abs(y(a) - y(d)) < Math.abs(y(b) - y(c))) idx.push(a, b, d, a, d, c);
  else idx.push(a, b, c, b, d, c);
}

/** Terreno en tandas: devuelve el control cada tanto para que el visor siga respondiendo mientras se arma. */
export function* mallaDeCosta(bioma: Bioma, level: LandscapeLevel): Tarea<THREE.BufferGeometry> {
  const altura = bioma.tierra ?? bioma.height,
    afuera = bioma.mar?.afuera ?? (() => -Infinity),
    { ss, ts } = ejesDe(level),
    n = ts.length,
    total = ss.length * n,
    pos = new Float32Array(total * 3),
    uv = new Float32Array(total * 2),
    campo = new Float32Array(total * 2),
    hondo = new Uint8Array(total);
  for (let i = 0; i < ss.length; i++) {
    for (let j = 0; j < n; j++) {
      const k = i * n + j,
        { x, z } = desdeCosta(ss[i] as number, ts[j] as number),
        lejos = Math.hypot(x, z) > HORIZONTE * 1.12,
        mar = afuera(x, z);
      pos[k * 3] = x;
      pos[k * 3 + 1] = lejos || mar > 90 ? -15 : altura(x, z);
      pos[k * 3 + 2] = z;
      uv[k * 2] = x;
      uv[k * 2 + 1] = -z;
      // el fondo del mar no se ve a través de tanta agua: ahí no hace falta terreno
      hondo[k] = lejos || mar > 74 ? 1 : 0;
      if (!hondo[k] && Math.hypot(x, z) > SIN_MAPAS) {
        campo[k * 2] = bioma.far(x, z).canopy;
        campo[k * 2 + 1] = bioma.meadow(x, z);
      }
    }
    if (i % 6 === 5) yield;
  }
  const idx: number[] = [];
  for (let i = 0; i < ss.length - 1; i++)
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j,
        b = a + 1,
        c = a + n,
        d = c + 1;
      if (hondo[a] && hondo[b] && hondo[c] && hondo[d]) continue;
      partirCelda(idx, a, n, (k) => pos[k * 3 + 1] as number);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("campo", new THREE.BufferAttribute(campo, 2));
  g.setIndex(idx);
  yield;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.userData.crudo = {
    y: Float32Array.from({ length: total }, (_, k) => pos[k * 3 + 1] as number),
    normal: (g.getAttribute("normal").array as Float32Array).slice(),
  };
  return g;
}

/** Desde cuántos metros tierra adentro hay lámina de agua: hasta ahí puede subir una ola por la arena. */
const RESACA = -15;
/**
 * Malla del mar abierto con los mismos ejes que el terreno. Sobre la arena la lámina va pegada a ella, para que las olas suban por la
 * playa; en la costa de piedra queda a nivel y se mete entre las rocas. En cada vértice:
 *
 * - `mar`: metros mar adentro, lugar a lo largo de la costa, profundidad y cuánto tiene de roca la orilla cercana;
 * - `onda`: cuándo llega cada ola (s), con cuánta fuerza y cuántas olas entran por metro en cada sentido;
 * - `alza`: cuánto se levanta con la ola (0 donde la malla es demasiado abierta para dibujarla).
 */
export function* mallaDeMarAbierto(
  bioma: Bioma,
  level: LandscapeLevel,
  oleaje: Oleaje,
): Tarea<THREE.BufferGeometry> {
  const mar = bioma.mar as NonNullable<Bioma["mar"]>,
    arena = bioma.tierra ?? bioma.height,
    { ss, ts } = ejesDe(level),
    n = ts.length,
    total = ss.length * n,
    /** Lugar de cada punto de la grilla en la malla; −1 si queda en tierra. */
    puesto = new Int32Array(total).fill(-1),
    suelo = new Float32Array(total),
    pos: number[] = [],
    dato: number[] = [],
    onda: number[] = [],
    alza: number[] = [],
    entre = (v: readonly number[], i: number) =>
      ((v[Math.min(v.length - 1, i + 1)] as number) - (v[Math.max(0, i - 1)] as number)) / 2,
    e = 2.5;
  let cuantos = 0;
  for (let i = 0; i < ss.length; i++) {
    for (let j = 0; j < n; j++) {
      const k = i * n + j,
        s = ss[i] as number,
        t = ts[j] as number,
        { x, z } = desdeCosta(s, t),
        off = mar.afuera(x, z);
      if (off < RESACA) continue;
      const y = off > 480 ? mar.nivel - 14 : arena(x, z),
        // olas por metro: de ahí salen el rumbo, el largo y la pendiente
        porS = (oleaje.llega(s + e, t) - oleaje.llega(s - e, t)) / (2 * e * OLA.periodo),
        porT = (oleaje.llega(s, t + e) - oleaje.llega(s, t - e)) / (2 * e * OLA.periodo),
        g = desdeCosta(porS, porT),
        celda = Math.max(entre(ss, i), entre(ts, j));
      puesto[k] = cuantos++;
      suelo[k] = y;
      pos.push(x, Math.max(mar.nivel, y + 0.02), z);
      const orilla = aLaOrilla(s, t);
      dato.push(off, orilla.largo, mar.nivel - y, orilla.roca);
      onda.push(oleaje.llega(s, t), oleaje.fuerza(s, t), g.x, g.z);
      alza.push(
        smoothstep(0.05, 0.6, mar.nivel - y) *
          (1 - smoothstep(0.1, 0.24, celda * Math.hypot(porS, porT))),
      );
    }
    if (i % 5 === 4) yield;
  }
  const idx: number[] = [],
    celda: number[] = [];
  for (let i = 0; i < ss.length - 1; i++)
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j;
      if ([a, a + 1, a + n, a + n + 1].some((k) => puesto[k] === -1)) continue;
      celda.length = 0;
      partirCelda(celda, a, n, (k) => suelo[k] as number);
      for (const k of celda) idx.push(puesto[k] as number);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("mar", new THREE.Float32BufferAttribute(dato, 4));
  g.setAttribute("onda", new THREE.Float32BufferAttribute(onda, 4));
  g.setAttribute("alza", new THREE.Float32BufferAttribute(alza, 1));
  g.setIndex(idx);
  yield;
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Aplana el terreno debajo de la casa. Parte siempre del relieve original, así la casa puede moverse cuantas veces haga falta. */
export function apoyarCasa(g: THREE.BufferGeometry, a: Apoyo): void {
  const crudo = g.userData.crudo as { y: Float32Array; normal: Float32Array } | undefined;
  if (!crudo) return;
  const pos = g.getAttribute("position") as THREE.BufferAttribute,
    nor = g.getAttribute("normal") as THREE.BufferAttribute,
    alcance = 60,
    e = 0.3;
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k),
      z = pos.getZ(k);
    if (Math.abs(x) > alcance || Math.abs(z) > alcance) continue;
    const y = crudo.y[k] as number,
      nx = crudo.normal[k * 3] as number,
      ny = crudo.normal[k * 3 + 1] as number,
      nz = crudo.normal[k * 3 + 2] as number,
      p = llanoEn(a, x, z);
    pos.setY(k, y * (1 - p));
    if (p === 0) {
      nor.setXYZ(k, nx, ny, nz);
      continue;
    }
    // pendiente de `y · (1 − p)`: la del relieve, aplacada, y la del borde del lugar plano
    const px = (llanoEn(a, x + e, z) - llanoEn(a, x - e, z)) / (2 * e),
      pz = (llanoEn(a, x, z + e) - llanoEn(a, x, z - e)) / (2 * e),
      gx = (-nx / ny) * (1 - p) - y * px,
      gz = (-nz / ny) * (1 - p) - y * pz,
      l = Math.hypot(gx, 1, gz);
    nor.setXYZ(k, -gx / l, 1 / l, -gz / l);
  }
  pos.needsUpdate = nor.needsUpdate = true;
}

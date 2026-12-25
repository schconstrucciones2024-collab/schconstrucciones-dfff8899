import type { Point } from "@/config/geometry";
import { CUERPO, adentro, apartar, frena, sobre, type Solido } from "./solidos";

/**
 * Paseo a pie por el diseño y su entorno: cómo se mueve el cuerpo, contra qué choca, qué pisa y cómo acompaña la mirada.
 * Son funciones puras (sin three.js); el componente `Paseo` las usa en cada cuadro.
 */
export const PASEO = {
  /** Velocidad al caminar y con Mayúsculas (m/s), y giro con el teclado (rad/s). */
  andar: 1.45,
  rapido: 3.3,
  giro: 1.5,
  /** De costado y hacia atrás se camina más despacio; en una escalera, también. */
  costado: 0.82,
  atras: 0.7,
  escalera: 0.62,
  /** Cuánto se puede mirar hacia arriba y hacia abajo (rad). */
  arriba: 1.15,
  abajo: -1.2,
  /** Ángulo vertical de la cámara: el horizontal queda parecido en pantallas anchas y en celulares parados. */
  fov: 56,
  fovVertical: 74,
  /** Hasta dónde se puede mandar a caminar con un toque (m). */
  toque: 60,
  /** Hasta dónde se alcanza una puerta o una ventana (m, desde el cuerpo). */
  alcance: 1.9,
} as const;

export type Circulo = { x: number; z: number; r: number };
/** Lo que rodea a quien camina. */
export type MundoPaseo = {
  /** Paredes, muebles, barandas, pisos y escalones que pueden tocarlo en ese lugar. */
  solidos: (x: number, z: number) => readonly Solido[];
  /** Hojas de puertas y ventanales, en la posición en que están ahora. */
  hojas: readonly Solido[];
  /** Troncos y arbustos cercanos. */
  troncos: (x: number, z: number) => readonly Circulo[];
  /** Altura del terreno. */
  suelo: (x: number, z: number) => number;
  /** Radio máximo (m) desde el centro del lote o desde `centro`. */
  limite: number;
  centro?: Point;
  /** Metros que faltan para el agua (negativo = ya en el agua) y hacia dónde queda tierra adentro; sin mar, `null`. */
  agua: ((x: number, z: number) => { falta: number; tierra: Point }) | null;
  /** Lo más bajo que se pisa: entre las rocas, más abajo el agua ya tapa las rodillas. */
  vado?: number;
};

const SIN_TRONCOS: readonly Circulo[] = [];
/** Reparte los círculos (hay cientos de árboles) en celdas de 4 m: cada consulta mira solo los que pueden tocar a quien está ahí. */
export function indiceDeTroncos(
  troncos: readonly Circulo[],
  celda = 4,
): (x: number, z: number) => readonly Circulo[] {
  const celdas = new Map<string, Circulo[]>(),
    margen = CUERPO.radio + 0.4;
  for (const t of troncos)
    for (
      let i = Math.floor((t.x - t.r - margen) / celda);
      i <= Math.floor((t.x + t.r + margen) / celda);
      i++
    )
      for (
        let j = Math.floor((t.z - t.r - margen) / celda);
        j <= Math.floor((t.z + t.r + margen) / celda);
        j++
      ) {
        const k = `${i}:${j}`,
          lista = celdas.get(k);
        if (lista) lista.push(t);
        else celdas.set(k, [t]);
      }
  return (x, z) => celdas.get(`${Math.floor(x / celda)}:${Math.floor(z / celda)}`) ?? SIN_TRONCOS;
}

/** Teclas que mueven, por su lugar en el teclado (`KeyboardEvent.code`): sirven igual en cualquier idioma. */
const TECLAS: Record<string, { x?: number; z?: number; giro?: number; mira?: number }> = {
  KeyW: { z: 1 },
  ArrowUp: { z: 1 },
  KeyS: { z: -1 },
  ArrowDown: { z: -1 },
  KeyA: { x: -1 },
  KeyD: { x: 1 },
  ArrowLeft: { giro: 1 },
  ArrowRight: { giro: -1 },
  PageUp: { mira: 1 },
  PageDown: { mira: -1 },
};
export const esTeclaDePaseo = (code: string) => code in TECLAS;
/** Teclas que abren y cierran lo que se tiene adelante. */
export const esTeclaDeAbrir = (code: string) =>
  code === "KeyE" || code === "Enter" || code === "Space";

/** Suma de lo que piden las teclas apretadas: `x` al costado, `z` hacia adelante (largo máximo 1), giro e inclinación. */
export function pedidoDeTeclas(teclas: Iterable<string>): {
  x: number;
  z: number;
  giro: number;
  mira: number;
} {
  let x = 0,
    z = 0,
    giro = 0,
    mira = 0;
  for (const t of teclas) {
    const k = TECLAS[t];
    if (!k) continue;
    x += k.x ?? 0;
    z += k.z ?? 0;
    giro += k.giro ?? 0;
    mira += k.mira ?? 0;
  }
  const largo = Math.max(1, Math.hypot(x, z));
  return { x: x / largo, z: z / largo, giro: Math.sign(giro), mira: Math.sign(mira) };
}

/** Pasa un pedido (al costado, adelante) a un vector del mundo. `rumbo` 0 mira hacia −z y crece hacia la izquierda, como en three.js. */
export function haciaElMundo(x: number, z: number, rumbo: number): Point {
  const c = Math.cos(rumbo),
    s = Math.sin(rumbo);
  return { x: x * c - z * s, z: -x * s - z * c };
}
/** Rumbo con el que se mira desde `a` hacia `b`. */
export const rumboHacia = (a: Point, b: Point) => Math.atan2(a.x - b.x, a.z - b.z);
/** El mismo ángulo, llevado a la vuelta más cercana a `cerca` (para girar por el lado corto). */
export const anguloCerca = (angulo: number, cerca: number) =>
  angulo + Math.round((cerca - angulo) / (2 * Math.PI)) * 2 * Math.PI;
export const acotarMirada = (inclinacion: number) =>
  Math.min(PASEO.arriba, Math.max(PASEO.abajo, inclinacion));

/** Velocidad que se busca (m/s, vector del mundo) para un pedido de −1 a 1 al costado y hacia adelante. */
export function velocidadPedida(x: number, z: number, rumbo: number, rapido: boolean): Point {
  const v = rapido && z > 0 ? PASEO.rapido : PASEO.andar;
  return haciaElMundo(
    x * PASEO.andar * PASEO.costado,
    z * (z < 0 ? PASEO.andar * PASEO.atras : v),
    rumbo,
  );
}

// ---------- Choques ----------

const NADA: readonly Solido[] = [];
/** Lo que se pisa en un punto, para alguien que viene pisando a la altura `y`: el terreno o la cara de arriba más alta que alcanza. */
export function apoyo(
  x: number,
  z: number,
  y: number,
  mundo: MundoPaseo,
): { y: number; sobre: Solido | null } {
  let alto = mundo.suelo(x, z),
    que: Solido | null = null;
  for (const s of mundo.solidos(x, z)) {
    if (!s.pisable || s.y1 <= alto) continue;
    if (s.y1 > y + (s.escalon ? CUERPO.subeEscalera : CUERPO.sube) + 1e-4 || !sobre(x, z, s))
      continue;
    alto = s.y1;
    que = s;
  }
  return { y: alto, sobre: que };
}

const chocaCon = (
  x: number,
  z: number,
  y: number,
  mundo: MundoPaseo,
  solidos: readonly Solido[],
  holgura: number,
) => {
  for (const lista of [solidos, mundo.hojas])
    for (const s of lista) if (frena(s, y) && apartar(x, z, s, CUERPO.radio - holgura)) return true;
  for (const t of mundo.troncos(x, z))
    if (Math.hypot(x - t.x, z - t.z) < t.r + CUERPO.radio - holgura) return true;
  return false;
};
/** ¿Entra el cuerpo acá? `holgura`: cuánto se tolera que roce (m). */
export const cabe = (x: number, z: number, y: number, mundo: MundoPaseo, holgura = 0.012) =>
  !chocaCon(x, z, y, mundo, mundo.solidos(x, z), holgura);

/** Saca el cuerpo de adentro (o de demasiado cerca) de paredes, muebles, hojas, troncos, agua y del borde del recorrido. */
export function despegar(p: Point, y: number, mundo: MundoPaseo): Point {
  let { x, z } = p;
  // Unas pocas pasadas: en un rincón, salir de una pared puede dejar pegado a la otra.
  for (let i = 0; i < 6; i++) {
    let movio = false;
    for (const lista of [mundo.solidos(x, z), mundo.hojas ?? NADA])
      for (const s of lista) {
        if (!frena(s, y)) continue;
        const a = apartar(x, z, s, CUERPO.radio);
        if (!a || Math.abs(a.x) + Math.abs(a.z) < 1e-6) continue;
        x += a.x;
        z += a.z;
        movio = true;
      }
    for (const t of mundo.troncos(x, z)) {
      const dx = x - t.x,
        dz = z - t.z,
        d = Math.hypot(dx, dz),
        libre = t.r + CUERPO.radio;
      if (d >= libre - 1e-6) continue;
      const k = d > 1e-6 ? libre / d : 0;
      x = k ? t.x + dx * k : t.x + libre;
      z = k ? t.z + dz * k : t.z;
      movio = true;
    }
    if (mundo.agua) {
      const { falta, tierra } = mundo.agua(x, z);
      if (falta < 0) {
        x += tierra.x * -falta;
        z += tierra.z * -falta;
        movio = true;
      }
    }
    const cx = mundo.centro?.x ?? 0,
      cz = mundo.centro?.z ?? 0,
      r = Math.hypot(x - cx, z - cz);
    if (r > mundo.limite) {
      x = cx + ((x - cx) * mundo.limite) / r;
      z = cz + ((z - cz) * mundo.limite) / r;
    }
    if (!movio) break;
  }
  return { x, z };
}

// ---------- El terreno ----------

/** Cuánto puede subir el terreno en lo que mide un paso (m): con más que eso no se camina, se trepa o se rodea. */
export const CUESTA = { adelante: 0.3, alza: 0.36 } as const;

/** ¿El terreno corta el paso en esa dirección (largo 1)? Porque es demasiado empinado o porque el agua es honda. */
function corta(c: Caminante, ux: number, uz: number, largo: number, mundo: MundoPaseo): boolean {
  if (
    mundo.vado !== undefined &&
    c.y >= mundo.vado &&
    apoyo(c.x + ux * largo, c.z + uz * largo, c.y, mundo).y < mundo.vado
  )
    return true;
  return (
    !c.aire &&
    mundo.suelo(c.x + ux * CUESTA.adelante, c.z + uz * CUESTA.adelante) > c.y + CUESTA.alza
  );
}

/** Contra una piedra empinada o al borde del agua honda se sigue por el costado, a la misma altura; `null` si tampoco se puede. */
function porLaCuesta(c: Caminante, p: Point, mundo: MundoPaseo): Point | null {
  const dx = p.x - c.x,
    dz = p.z - c.z,
    l = Math.hypot(dx, dz);
  if (l < 1e-6 || !corta(c, dx / l, dz / l, l, mundo)) return p;
  const e = CUESTA.adelante,
    gx = mundo.suelo(c.x + e, c.z) - mundo.suelo(c.x - e, c.z),
    gz = mundo.suelo(c.x, c.z + e) - mundo.suelo(c.x, c.z - e),
    g = Math.hypot(gx, gz);
  if (g < 1e-4) return null;
  const k = (dz * gx - dx * gz) / g,
    largo = Math.abs(k),
    ux = (-gz / g) * Math.sign(k),
    uz = (gx / g) * Math.sign(k);
  if (largo < 1e-4 || corta(c, ux, uz, largo, mundo)) return null;
  const q = { x: c.x + ux * largo, z: c.z + uz * largo };
  return cabe(q.x, q.z, c.y, mundo) ? q : null;
}

/** ¿Alcanza el lugar para pararse? En una cara empinada no. */
const seSostiene = (x: number, z: number, mundo: MundoPaseo) => {
  const e = 0.2;
  return (
    Math.hypot(
      mundo.suelo(x + e, z) - mundo.suelo(x - e, z),
      mundo.suelo(x, z + e) - mundo.suelo(x, z - e),
    ) <
    2 * e
  );
};

// ---------- El cuerpo ----------

const G = 9.81;
/** Quien camina: dónde pisa, a qué velocidad va y cómo se le mueve la cabeza. */
export type Caminante = {
  x: number;
  z: number;
  /** Altura de los pies. */
  y: number;
  vx: number;
  vz: number;
  /** Velocidad de caída (m/s, hacia arriba positiva) mientras está en el aire. */
  vy: number;
  aire: boolean;
  /** Altura de los pies que sigue la cabeza (sin el salto seco de cada escalón) y su velocidad. */
  ySuave: number;
  vSuave: number;
  /** Pasos dados (cada unidad es un paso) y cuánto se nota el andar (0 quieto, 1 caminando). */
  pasos: number;
  andar: number;
  /** Cuánto se hunden las rodillas al caer (m) y su velocidad. */
  hundido: number;
  vHundido: number;
  /** Subiéndose a algo alto, sin escalones. */
  trepa: {
    t: number;
    de: { x: number; y: number; z: number };
    a: { x: number; y: number; z: number };
  } | null;
  /** Tiempo empujando contra un borde al que se podría subir (s). */
  empuja: number;
  enEscalera: boolean;
};
export const caminante = (p: Point, y: number): Caminante => ({
  x: p.x,
  z: p.z,
  y,
  vx: 0,
  vz: 0,
  vy: 0,
  aire: false,
  ySuave: y,
  vSuave: 0,
  pasos: 0,
  andar: 0,
  hundido: 0,
  vHundido: 0,
  trepa: null,
  empuja: 0,
  enEscalera: false,
});

/** Subirse a un deck o a un piso sin escalones: hasta qué altura (m) y cuánto tarda (s). */
export const TREPAR = { alto: 1.05, tarda: 1.05, insiste: 0.22 } as const;
/** Largo de un paso según la velocidad (m): al trotar se alarga. */
export const largoDePaso = (v: number) => 0.42 + 0.23 * v;
const suave = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

/** Un borde alto justo adelante, con lugar para pararse arriba: un deck, un piso o una piedra. */
function dondeTrepar(c: Caminante, dir: Point, mundo: MundoPaseo): Caminante["trepa"] {
  for (const d of [0.42, 0.55, 0.7]) {
    const x = c.x + dir.x * d,
      z = c.z + dir.z * d;
    let alto = -Infinity;
    for (const s of mundo.solidos(x, z))
      if (
        s.pisable &&
        !s.escalon &&
        s.y1 > c.y + CUERPO.sube &&
        s.y1 <= c.y + TREPAR.alto &&
        sobre(x, z, s)
      )
        alto = Math.max(alto, s.y1);
    const tierra = mundo.suelo(x, z);
    if (tierra > c.y + CUERPO.sube && tierra <= c.y + TREPAR.alto && seSostiene(x, z, mundo))
      alto = Math.max(alto, tierra);
    if (alto === -Infinity) continue;
    // Entre el borde y ese lugar no puede haber nada: por arriba de una baranda no se pasa.
    let libre = true;
    for (let e = 0; e < d + 0.05 && libre; e += 0.08)
      libre = cabe(c.x + dir.x * Math.min(e, d), c.z + dir.z * Math.min(e, d), alto, mundo);
    if (libre) return { t: 0, de: { x: c.x, y: c.y, z: c.z }, a: { x, y: alto, z } };
  }
  return null;
}

/** Avanza el cuerpo `dt` segundos queriendo ir a la velocidad `quiere` (m/s, vector del mundo). */
export function caminar(c: Caminante, quiere: Point, dt: number, mundo: MundoPaseo): void {
  if (c.trepa) {
    const tr = c.trepa;
    tr.t = Math.min(1, tr.t + dt / TREPAR.tarda);
    // Primero se levanta y después pasa el cuerpo hacia adelante.
    const sube = suave(Math.min(1, tr.t / 0.72)),
      pasa = suave(Math.max(0, (tr.t - 0.34) / 0.66));
    c.x = tr.de.x + (tr.a.x - tr.de.x) * pasa;
    c.z = tr.de.z + (tr.a.z - tr.de.z) * pasa;
    c.y = c.ySuave = tr.de.y + (tr.a.y - tr.de.y) * sube;
    c.vx = c.vz = c.vy = c.vSuave = 0;
    if (tr.t >= 1) c.trepa = null;
    return;
  }
  const lento = c.enEscalera ? PASEO.escalera : 1,
    qx = quiere.x * lento,
    qz = quiere.z * lento,
    pide = Math.hypot(qx, qz),
    // El peso se nota al arrancar y al frenar; en el aire casi no se puede corregir.
    k = 1 - Math.exp(-(c.aire ? 0.6 : pide > 0.05 ? 6.5 : 9) * dt);
  c.vx += (qx - c.vx) * k;
  c.vz += (qz - c.vz) * k;
  const x0 = c.x,
    z0 = c.z,
    largo = Math.hypot(c.vx, c.vz) * dt,
    tramos = Math.max(1, Math.ceil(largo / 0.07));
  for (let i = 0; i < tramos; i++) {
    const nx = c.x + (c.vx * dt) / tramos,
      nz = c.z + (c.vz * dt) / tramos,
      libre = despegar({ x: nx, z: nz }, c.y, mundo);
    // Un lugar más angosto que el cuerpo: no se pasa.
    if (!cabe(libre.x, libre.z, c.y, mundo)) break;
    const p = porLaCuesta(c, libre, mundo);
    if (!p) break;
    c.x = p.x;
    c.z = p.z;
    if (c.aire) continue;
    const a = apoyo(c.x, c.z, c.y, mundo);
    if (a.y >= c.y - CUERPO.sube) {
      c.y = a.y;
      c.enEscalera = a.sobre?.escalon ?? false;
    } else {
      c.aire = true;
      c.vy = 0;
      c.enEscalera = false;
    }
  }
  if (c.aire) {
    c.vy -= G * dt;
    c.y += c.vy * dt;
    const a = apoyo(c.x, c.z, c.y - Math.min(0, c.vy * dt), mundo);
    if (c.y <= a.y) {
      c.y = a.y;
      c.aire = false;
      // Las rodillas toman la caída.
      c.vHundido += Math.min(1.9, -c.vy * 0.42);
      c.vy = 0;
      c.enEscalera = a.sobre?.escalon ?? false;
    }
  }
  // La velocidad queda en lo que de verdad se movió: contra una pared se frena, y a lo largo de ella se sigue.
  const hizo = Math.hypot(c.x - x0, c.z - z0);
  if (dt > 0 && largo > 1e-6) {
    const rx = (c.x - x0) / dt,
      rz = (c.z - z0) / dt,
      v = Math.hypot(c.vx, c.vz),
      r = Math.hypot(rx, rz);
    if (r < v * 0.98) {
      c.vx = rx;
      c.vz = rz;
    }
    // Empujar contra el borde de un deck, de un piso sin escalones o de una piedra: se sube.
    if (!c.aire && pide > 0.4 && r < pide * 0.45) {
      c.empuja += dt;
      if (c.empuja > TREPAR.insiste) {
        c.trepa = dondeTrepar(c, { x: qx / pide, z: qz / pide }, mundo);
        c.empuja = 0;
      }
    } else c.empuja = 0;
  }
  // La cabeza sigue a los pies con un resorte sin rebote, así cada escalón se siente como un paso y no como un salto.
  const w = c.aire ? 60 : c.enEscalera ? 11 : 15;
  resorte(c, "ySuave", "vSuave", c.y, w, dt);
  resorte(c, "hundido", "vHundido", 0, 13, dt);
  // El andar: los pasos salen de la distancia recorrida, y se apagan al frenar.
  const v = hizo / Math.max(dt, 1e-6);
  if (!c.aire) c.pasos += hizo / largoDePaso(v);
  c.andar +=
    (Math.min(1.25, v / PASEO.andar) * (c.aire ? 0 : 1) - c.andar) * (1 - Math.exp(-6 * dt));
}

/** Resorte con amortiguación crítica (solución exacta: estable con cualquier `dt`). */
function resorte<K extends "ySuave" | "hundido", V extends "vSuave" | "vHundido">(
  c: Caminante,
  k: K,
  v: V,
  meta: number,
  w: number,
  dt: number,
) {
  const x = c[k] - meta,
    e = Math.exp(-w * dt),
    t = (c[v] + w * x) * dt;
  c[v] = ((c[v] - w * t) * e) as Caminante[V];
  c[k] = (meta + (x + t) * e) as Caminante[K];
}

/**
 * Cuánto se mueve la cabeza con el andar: sube en el medio de cada paso y se va de lado hacia la pierna que apoya. Son
 * centímetros, los de una persona caminando tranquila.
 */
export function vaiven(c: Caminante): { lado: number; alto: number; rolido: number } {
  const a = Math.min(1, c.andar),
    f = c.pasos * Math.PI;
  return {
    lado: Math.sin(f) * 0.013 * a,
    alto: (Math.abs(Math.sin(f)) - 0.6) * 0.026 * a - c.hundido,
    rolido: Math.sin(f) * 0.0022 * a,
  };
}
/** Todavía se mueve algo: hace falta otro cuadro. */
export const enMovimiento = (c: Caminante) =>
  c.aire ||
  c.trepa !== null ||
  Math.hypot(c.vx, c.vz) > 0.02 ||
  c.andar > 0.01 ||
  Math.abs(c.y - c.ySuave) > 0.0015 ||
  Math.abs(c.hundido) > 0.001;

// ---------- Tocar ----------

/** Lo que encontró una mirada: el piso, algo que frena o una abertura. */
export type Toque = {
  que: "piso" | "solido" | "abertura";
  x: number;
  y: number;
  z: number;
  id?: string;
};

/**
 * Qué toca una mirada que sale de `desde` en la dirección `dir` (largo 1). `aberturas`: a qué distancia corta a cada puerta o
 * ventana. Devuelve `null` si mira al cielo o demasiado lejos.
 */
export function tocar(
  desde: readonly [number, number, number],
  dir: readonly [number, number, number],
  mundo: MundoPaseo,
  aberturas: readonly { id: string; t: number }[] = [],
): Toque | null {
  const puerta = aberturas.reduce<{ id: string; t: number } | null>(
      (a, b) => (!a || b.t < a.t ? b : a),
      null,
    ),
    en = (t: number) => ({
      x: desde[0] + dir[0] * t,
      y: desde[1] + dir[1] * t,
      z: desde[2] + dir[2] * t,
    });
  let paso = 0.04;
  for (let t = paso; t <= PASEO.toque * 1.6; t += paso) {
    // De lejos alcanza con pasos más largos: afuera no hay piezas finas.
    paso = t < 12 ? 0.04 : 0.12;
    if (puerta && t >= puerta.t) return { que: "abertura", id: puerta.id, ...en(puerta.t) };
    const p = en(t);
    if (Math.hypot(p.x - desde[0], p.z - desde[2]) > PASEO.toque) return null;
    for (const s of mundo.solidos(p.x, p.z)) {
      if (p.y > s.y1 || p.y < s.y0 || !sobre(p.x, p.z, s)) continue;
      const antes = en(t - paso);
      return { que: s.pisable && antes.y >= s.y1 - 0.02 ? "piso" : "solido", ...antes };
    }
    if (p.y <= mundo.suelo(p.x, p.z)) return { que: "piso", ...p };
  }
  return null;
}

/** ¿Hay una pared (o un mueble alto) entre los ojos y un punto? */
export function tapado(
  desde: readonly [number, number, number],
  hasta: readonly [number, number, number],
  mundo: Pick<MundoPaseo, "solidos">,
): boolean {
  const l = Math.hypot(hasta[0] - desde[0], hasta[1] - desde[1], hasta[2] - desde[2]),
    n = Math.max(1, Math.ceil(l / 0.05));
  for (let i = 1; i < n; i++) {
    const t = i / n,
      x = desde[0] + (hasta[0] - desde[0]) * t,
      y = desde[1] + (hasta[1] - desde[1]) * t,
      z = desde[2] + (hasta[2] - desde[2]) * t;
    // El propio muro de la abertura no la tapa: los últimos 25 cm no cuentan.
    if (l * (1 - t) < 0.25) return false;
    for (const s of mundo.solidos(x, z))
      if (y < s.y1 && y > s.y0 && adentro(x, z, s.ring) && sobre(x, z, s)) return true;
  }
  return false;
}

/**
 * Dónde se para al empezar: frente a la entrada si se la estaba mirando, o del lado desde el que se miraba la casa; a una
 * distancia desde la que entra entera a la altura de los ojos, y mirando hacia ella.
 */
export function puntoDePartida(
  camara: Point,
  centro: Point,
  radioCasa: number,
  mundo: MundoPaseo,
  entrada: { at: Point; afuera: Point } | null = null,
): { at: Point; rumbo: number } {
  const dx = camara.x - centro.x,
    dz = camara.z - centro.z,
    d = Math.hypot(dx, dz),
    lejos = Math.min(Math.max(d, radioCasa + 5), radioCasa + 11),
    lado = d > 0.01 ? { x: dx / d, z: dz / d } : { x: 0, z: 1 },
    deFrente = entrada && lado.x * entrada.afuera.x + lado.z * entrada.afuera.z > 0.2,
    libre = (p: Point) => despegar(p, mundo.suelo(p.x, p.z), mundo);
  if (deFrente) {
    // Un poco corrido hacia la cámara: se ve la entrada y también un costado de la casa.
    const costado = { x: -entrada.afuera.z, z: entrada.afuera.x },
      hacia = Math.sign(lado.x * costado.x + lado.z * costado.z) || 1,
      a = Math.min(lejos - radioCasa * 0.4, 9.5),
      at = libre({
        x: entrada.at.x + entrada.afuera.x * a + costado.x * hacia * a * 0.32,
        z: entrada.at.z + entrada.afuera.z * a + costado.z * hacia * a * 0.32,
      });
    return { at, rumbo: rumboHacia(at, entrada.at) };
  }
  const at = libre({ x: centro.x + lado.x * lejos, z: centro.z + lado.z * lejos });
  return { at, rumbo: rumboHacia(at, centro) };
}

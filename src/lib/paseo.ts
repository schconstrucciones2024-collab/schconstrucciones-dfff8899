import type { Point } from "@/config/geometry";
import { signedDistance } from "./vegetation";

/**
 * Paseo a pie por el entorno del visor: cómo se mueve quien camina, contra qué se detiene y a qué altura quedan sus ojos.
 * Son funciones puras (sin three.js); el componente `Paseo` las usa en cada cuadro.
 */
export const PASEO = {
  /** Altura de los ojos sobre el suelo (m). */
  ojos: 1.65,
  /** Velocidad al caminar y con Mayúsculas (m/s), y giro con el teclado (rad/s). */
  andar: 2.4,
  rapido: 5.2,
  giro: 1.5,
  /** Espacio que ocupa la persona: no se acerca más que esto a paredes y troncos (m). */
  cuerpo: 0.45,
  /** Cuánto se puede mirar hacia arriba y hacia abajo (rad). */
  arriba: 1.05,
  abajo: -1.1,
  /** Ángulo vertical de la cámara: el horizontal queda parecido en pantallas anchas y en celulares parados. */
  fov: 56,
  fovVertical: 68,
  /** Hasta dónde se puede mandar a caminar con un toque (m). */
  toque: 60,
} as const;

export type Circulo = { x: number; z: number; r: number };
/** Lo que rodea a quien camina. Los `solidos` son plantas cerradas (casa, parrillero); los `troncos`, círculos. */
export type MundoPaseo = {
  solidos: Point[][];
  troncos: Circulo[];
  /** Radio máximo desde el centro del lote (m). */
  limite: number;
  /** Metros que faltan para el agua (negativo = ya en el agua) y hacia dónde queda tierra adentro; sin mar, `null`. */
  agua: ((x: number, z: number) => { falta: number; tierra: Point }) | null;
};

/** Busca los círculos cercanos a un punto sin recorrerlos todos (hay cientos de árboles): los guarda en celdas de 4 m. */
export function indiceDeTroncos(
  troncos: Circulo[],
  celda = 4,
): (x: number, z: number) => Circulo[] {
  const celdas = new Map<string, Circulo[]>(),
    clave = (i: number, j: number) => `${i}:${j}`;
  for (const t of troncos) {
    const k = clave(Math.floor(t.x / celda), Math.floor(t.z / celda)),
      lista = celdas.get(k);
    if (lista) lista.push(t);
    else celdas.set(k, [t]);
  }
  return (x, z) => {
    const i = Math.floor(x / celda),
      j = Math.floor(z / celda),
      cerca: Circulo[] = [];
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++) cerca.push(...(celdas.get(clave(a, b)) ?? []));
    return cerca;
  };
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
  KeyQ: { giro: 1 },
  ArrowRight: { giro: -1 },
  KeyE: { giro: -1 },
  PageUp: { mira: 1 },
  PageDown: { mira: -1 },
};
export const esTeclaDePaseo = (code: string) => code in TECLAS;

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

/** Saca un punto de adentro (o de muy cerca) de paredes, troncos, agua y del borde del recorrido. */
export function despegar(p: Point, mundo: MundoPaseo): Point {
  let { x, z } = p;
  // Unas pocas pasadas: en un rincón, salir de una pared puede dejar pegado a la otra.
  for (let i = 0; i < 4; i++) {
    let movio = false;
    for (const ring of mundo.solidos) {
      if (ring.length < 3) continue;
      const { d, nearest } = signedDistance({ x, z }, ring);
      if (d >= PASEO.cuerpo - 1e-6) continue;
      let dx = x - nearest.x,
        dz = z - nearest.z,
        largo = Math.hypot(dx, dz);
      if (d < 0) {
        dx = -dx;
        dz = -dz;
      }
      if (largo < 1e-6) {
        // justo sobre el borde: hacia afuera del centro de la planta
        const c = ring.reduce(
          (a, q) => ({ x: a.x + q.x / ring.length, z: a.z + q.z / ring.length }),
          { x: 0, z: 0 },
        );
        dx = nearest.x - c.x;
        dz = nearest.z - c.z;
        largo = Math.hypot(dx, dz) || 1;
      }
      x = nearest.x + (dx / largo) * PASEO.cuerpo;
      z = nearest.z + (dz / largo) * PASEO.cuerpo;
      movio = true;
    }
    for (const t of mundo.troncos) {
      const dx = x - t.x,
        dz = z - t.z,
        d = Math.hypot(dx, dz),
        libre = t.r + PASEO.cuerpo;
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
    const r = Math.hypot(x, z);
    if (r > mundo.limite) {
      x *= mundo.limite / r;
      z *= mundo.limite / r;
    }
    if (!movio) break;
  }
  return { x, z };
}

/** Avanza `paso` metros (vector del mundo) resbalando contra lo que haya en el camino. Un paso largo se da de a tramos cortos. */
export function avanzar(p: Point, paso: Point, mundo: MundoPaseo): Point {
  const tramos = Math.max(1, Math.ceil(Math.hypot(paso.x, paso.z) / 0.2));
  let at = p;
  for (let i = 0; i < tramos; i++)
    at = despegar({ x: at.x + paso.x / tramos, z: at.z + paso.z / tramos }, mundo);
  return at;
}

/**
 * Dónde toca el suelo una mirada que sale de `desde` en la dirección `dir`, sin atravesar los sólidos (de hasta `alto` metros):
 * si se toca una pared, devuelve el lugar justo delante. `null` si mira al cielo o demasiado lejos.
 */
export function sueloTocado(
  desde: readonly [number, number, number],
  dir: readonly [number, number, number],
  altura: (x: number, z: number) => number,
  solidos: { ring: Point[]; alto: number }[],
): Point | null {
  const paso = 0.25;
  for (let t = paso; t <= PASEO.toque * 1.6; t += paso) {
    const x = desde[0] + dir[0] * t,
      y = desde[1] + dir[1] * t,
      z = desde[2] + dir[2] * t,
      lejos = Math.hypot(x - desde[0], z - desde[2]);
    if (lejos > PASEO.toque) return null;
    if (
      solidos.some(
        (s) => y < s.alto && s.ring.length >= 3 && signedDistance({ x, z }, s.ring).d < 0,
      )
    ) {
      const atras = t - paso;
      return { x: desde[0] + dir[0] * atras, z: desde[2] + dir[2] * atras };
    }
    if (y <= altura(x, z)) return { x, z };
  }
  return null;
}

/**
 * Dónde se para al empezar: del mismo lado desde el que se miraba la casa, a una distancia desde la que entra entera a la
 * altura de los ojos, y mirando hacia ella.
 */
export function puntoDePartida(
  camara: Point,
  centro: Point,
  radioCasa: number,
  mundo: MundoPaseo,
): { at: Point; rumbo: number } {
  const dx = camara.x - centro.x,
    dz = camara.z - centro.z,
    d = Math.hypot(dx, dz),
    lejos = Math.min(Math.max(d, radioCasa + 5), radioCasa + 11),
    dir = d > 0.01 ? { x: dx / d, z: dz / d } : { x: 0, z: 1 },
    at = despegar({ x: centro.x + dir.x * lejos, z: centro.z + dir.z * lejos }, mundo);
  return { at, rumbo: rumboHacia(at, centro) };
}

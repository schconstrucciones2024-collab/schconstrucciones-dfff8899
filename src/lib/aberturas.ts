import type { Point } from "@/config/geometry";
import { CUERPO, apartar, frena, rectangulo, type Solido } from "./solidos";

/**
 * Cómo se abren y se cierran las puertas y ventanas durante el paseo: hacia dónde gira cada hoja, hasta dónde llega, cómo arranca y
 * cómo se detiene, y qué pasa si hay alguien en el camino. Son funciones puras, sin three.js.
 */

/** Una hoja que gira sobre sus bisagras. Medidas en el marco de la abertura: x a lo largo del muro; z a lo ancho. */
export type HojaQueGira = {
  tipo: "gira";
  /** Bisagra según hacia dónde abre: la x es una sola; la z, la de la cara que queda del lado al que se abre. */
  x: number;
  z: { [lado in 1 | -1]: number };
  largo: number;
  grueso: number;
};
/** Dos hojas en rieles paralelos: se corre una y queda delante (o detrás) de la otra. */
export type HojaQueCorre = {
  tipo: "corre";
  /** Cuánto corre cada hoja hacia la otra (m). */
  recorrido: number;
  /** Tramo que tapa cada hoja, cerrada: [desde, hasta] a lo largo del muro. La segunda es la de adentro, con el tirador. */
  hojas: readonly [readonly [number, number], readonly [number, number]];
  z: number;
  grueso: number;
};
export type Mecanismo = HojaQueGira | HojaQueCorre;

/** Una puerta o ventana puesta en el mundo. */
export type Abertura = {
  id: string;
  tipo: string;
  /** Cómo se la nombra: «la puerta», «el ventanal». */
  nombre: string;
  /** Centro del vano, en planta, y giro: hacia dónde corre el muro (x) y hacia dónde queda su costado (z). */
  x: number;
  z: number;
  giro: number;
  /** Piso de la planta, y alturas del vano. */
  base: number;
  antepecho: number;
  alto: number;
  ancho: number;
  mecanismo: Mecanismo;
  /** Hacia dónde se abre una puerta (lado de z) y cuánto gira (rad). */
  lado: 1 | -1;
  tope: number;
  /** En una corrediza, cuál de las dos hojas se corre. */
  corre: 0 | 1;
};

/** Estado de una abertura que se está usando. */
export type Movimiento = {
  /** Cuánto está abierta: 0 cerrada, 1 abierta del todo. */
  a: number;
  /** Picaporte: 0 en reposo, 1 apretado. */
  manija: number;
  abrir: boolean;
  /** Recorrido en curso: desde dónde arrancó, cuánto lleva y cuánto tarda (s). `dura` 0 = quieta. */
  de: number;
  t: number;
  dura: number;
};
export const cerrada = (): Movimiento => ({ a: 0, manija: 0, abrir: false, de: 0, t: 0, dura: 0 });

/** Lo que tarda un recorrido entero (s): una puerta empujada con la mano, una hoja de ventana y un ventanal, que pesa más. */
export const TARDA = { puerta: 1.15, ventana: 0.95, ventanal: 1.4 } as const;
/** El picaporte baja antes de que la hoja se mueva (s). */
const PICAPORTE = 0.2;
const tarda = (ab: Pick<Abertura, "mecanismo" | "antepecho">) =>
  ab.mecanismo.tipo === "gira" ? TARDA.puerta : ab.antepecho > 0 ? TARDA.ventana : TARDA.ventanal;

/** Movimiento de una mano que lleva algo de un lugar a otro: arranca y termina sin tirones (mínimo cambio de aceleración). */
export const llevar = (t: number) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * u * (u * (6 * u - 15) + 10);
};

/** Pide abrir o cerrar. Si iba para el otro lado, da la vuelta desde donde está. */
export function pedir(
  m: Movimiento,
  ab: Pick<Abertura, "mecanismo" | "antepecho">,
  abrir: boolean,
): void {
  m.abrir = abrir;
  m.de = m.a;
  // El picaporte solo hace falta para destrabarla; un recorrido corto tarda menos, pero no en proporción.
  const falta = Math.abs((abrir ? 1 : 0) - m.a);
  m.t = abrir && m.a < 0.01 && ab.mecanismo.tipo === "gira" ? -PICAPORTE : 0;
  m.dura = falta < 0.002 ? 0 : tarda(ab) * Math.sqrt(falta);
}
export const enCurso = (m: Movimiento) => m.dura > 0 || m.manija > 0.001;

/** Rebote contra el tope al terminar de abrir (fracción del recorrido) y cuánto dura (s). */
const REBOTE = { gira: 0.016, corre: 0.005, dura: 0.42 } as const;

/**
 * Avanza el movimiento `dt` segundos. `libre` dice si la hoja entra en una posición: si hay alguien en el camino, espera ahí y sigue
 * cuando se corre. Devuelve si hace falta otro cuadro.
 */
export function mover(
  m: Movimiento,
  ab: Pick<Abertura, "mecanismo">,
  dt: number,
  libre: (a: number) => boolean = () => true,
): boolean {
  const gira = ab.mecanismo.tipo === "gira";
  if (m.dura > 0) {
    m.t += dt;
    const fin = m.dura + (m.abrir ? REBOTE.dura : 0),
      meta = m.abrir ? 1 : 0;
    let a = m.t <= 0 ? m.de : m.de + (meta - m.de) * llevar(m.t / m.dura);
    if (m.abrir && m.t > m.dura) {
      const u = (m.t - m.dura) / REBOTE.dura;
      a = 1 - (gira ? REBOTE.gira : REBOTE.corre) * Math.sin(Math.PI * u) * (1 - u);
    }
    if (m.t >= fin) {
      a = meta;
      m.dura = 0;
    }
    if (libre(a)) m.a = a;
    else {
      // Alguien en el camino: queda apoyada ahí y vuelve a arrancar, despacio, cuando se libera.
      m.de = m.a;
      m.t = 0;
      m.dura = Math.max(0.35, tarda({ ...ab, antepecho: 0 }) * Math.sqrt(Math.abs(meta - m.a)));
    }
  }
  // El picaporte baja al destrabar y vuelve solo cuando la hoja ya salió del marco.
  const aprieta = gira && m.dura > 0 && m.abrir && m.a < 0.1;
  m.manija += ((aprieta ? 1 : 0) - m.manija) * (1 - Math.exp(-(aprieta ? 16 : 10) * dt));
  if (!aprieta && m.manija < 0.001) m.manija = 0;
  return enCurso(m);
}

/** Pasa un punto del marco de la abertura a la planta del mundo. */
export function enPlanta(ab: Pick<Abertura, "x" | "z" | "giro">, x: number, z: number): Point {
  const c = Math.cos(ab.giro),
    s = Math.sin(ab.giro);
  return { x: ab.x + x * c - z * s, z: ab.z + x * s + z * c };
}

/** Ángulo de la hoja en planta, en el marco de la abertura (0 = cerrada, a lo largo del muro). */
export const anguloDeHoja = (ab: Pick<Abertura, "lado" | "tope">, a: number) =>
  ab.lado * ab.tope * a;

/** Cuánto se corrió, a lo largo del muro, la hoja `i` de una corrediza abierta en la proporción `a`. */
export const corrimiento = (ab: Pick<Abertura, "corre">, m: HojaQueCorre, i: number, a: number) =>
  i === ab.corre ? (i === 0 ? 1 : -1) * m.recorrido * a : 0;

/** Las hojas de una abertura como cuerpos contra los que se choca, abierta en la proporción `a`. */
export function hojas(ab: Abertura, a: number): Solido[] {
  const m = ab.mecanismo,
    y0 = ab.base + ab.antepecho,
    y1 = y0 + ab.alto;
  if (m.tipo === "gira") {
    const giro = anguloDeHoja(ab, a),
      c = Math.cos(giro),
      s = Math.sin(giro),
      // Centro de la hoja: a mitad de su largo desde la bisagra y medio espesor hacia el lado del marco.
      l = m.largo / 2,
      e = (-ab.lado * m.grueso) / 2,
      p = enPlanta(ab, m.x + l * c - e * s, m.z[ab.lado] + l * s + e * c);
    return [{ ring: rectangulo(p.x, p.z, l, m.grueso / 2, ab.giro + giro), y0, y1 }];
  }
  return m.hojas.map(([x0, x1], i) => {
    const p = enPlanta(ab, (x0 + x1) / 2 + corrimiento(ab, m, i, a), m.z);
    return { ring: rectangulo(p.x, p.z, (x1 - x0) / 2, m.grueso / 2, ab.giro), y0, y1 };
  });
}

/** ¿La hoja, abierta en la proporción `a`, deja lugar a quien está parado en (x, z) pisando a la altura `y`? */
export const dejaLugar = (ab: Abertura, a: number, x: number, z: number, y: number) =>
  !hojas(ab, a).some((h) => frena(h, y) && apartar(x, z, h, CUERPO.radio - 0.004));

/** Pasa un punto del mundo al marco de la abertura. */
const enSuMarco = (ab: Pick<Abertura, "x" | "z" | "giro">, x: number, z: number): Point => {
  const c = Math.cos(ab.giro),
    s = Math.sin(ab.giro);
  return { x: (x - ab.x) * c + (z - ab.z) * s, z: -(x - ab.x) * s + (z - ab.z) * c };
};
/** Lugares a los que correrse para que una puerta pueda abrir hacia uno, del más cercano al más lejano. Vacío si no molesta. */
export function correrse(ab: Abertura, x: number, z: number): Point[] {
  const m = ab.mecanismo;
  if (m.tipo !== "gira") return [];
  const p = enSuMarco(ab, x, z),
    dx = p.x - m.x,
    dz = (p.z - m.z[ab.lado]) * ab.lado,
    r = m.largo + CUERPO.radio + 0.06;
  if (dz < -0.05 || Math.hypot(dx, dz) >= r) return [];
  const en = (a: number, b: number) => enPlanta(ab, m.x + a, m.z[ab.lado] + b * ab.lado),
    opciones: [number, number][] = [];
  if (Math.abs(dx) < r) opciones.push([dx, Math.sqrt(r * r - dx * dx)]);
  if (Math.abs(dz) < r) opciones.push([Math.sqrt(r * r - dz * dz), dz]);
  // Detrás de la hoja abierta también hay lugar, si abre poco más de un cuarto de vuelta.
  opciones.push([-(CUERPO.radio + m.grueso + 0.05), dz]);
  return opciones
    .sort((a, b) => Math.hypot(a[0] - dx, a[1] - dz) - Math.hypot(b[0] - dx, b[1] - dz))
    .map(([a, b]) => en(a, b));
}
/** Dónde pararse para usar una abertura viniendo de (x, z): de ese lado del muro, frente a la hoja que se mueve y fuera de su giro. */
export function paradaFrente(ab: Abertura, x: number, z: number): Point {
  const m = ab.mecanismo,
    de = enSuMarco(ab, x, z),
    lado = de.z < 0 ? -1 : 1;
  if (m.tipo === "gira") {
    const lejos = lado === ab.lado ? m.largo + CUERPO.radio + 0.1 : 0.78;
    return enPlanta(ab, m.x + m.largo * 0.55, m.z[ab.lado] + lado * lejos);
  }
  // Una corrediza se cruza por el lado que deja libre la hoja que corre.
  return enPlanta(
    ab,
    (ab.corre === 1 ? 1 : -1) * ab.ancho * 0.25,
    lado * (ab.antepecho > 0 ? 0.62 : 0.8),
  );
}

/**
 * El cuerpo empuja una puerta que ya está destrabada: la hoja se corre lo justo, para el lado que se pueda. Devuelve si se movió.
 * Una puerta cerrada no cede: hay que abrirla.
 */
export function empujar(m: Movimiento, ab: Abertura, x: number, z: number, y: number): boolean {
  if (ab.mecanismo.tipo !== "gira" || m.a < 0.015 || dejaLugar(ab, m.a, x, z, y)) return false;
  for (let d = 0.004; d <= 0.3; d += 0.004)
    for (const a of [m.a + d, m.a - d]) {
      if (a > 1 || a < 0.015 || !dejaLugar(ab, a, x, z, y)) continue;
      m.a = m.de = a;
      m.dura = m.t = 0;
      m.abrir = a > 0.5;
      return true;
    }
  return false;
}

/**
 * Qué puerta o ventana tiene adelante quien mira: la que está al alcance y más cerca del centro de la vista. `ojos` y `mira` (largo 1)
 * son de la cámara; `tapada` descarta las que están detrás de una pared. `vision` es el coseno de cuánto puede quedar al costado: en
 * un celular parado se ve menos hacia los lados y no se ofrece lo que quedó fuera de cuadro.
 */
export function aberturaCerca(
  lista: readonly Abertura[],
  ojos: readonly [number, number, number],
  mira: readonly [number, number, number],
  alcance: number,
  tapada: (punto: [number, number, number]) => boolean,
  vision = 0.62,
): Abertura | null {
  let mejor: Abertura | null = null,
    nota = Infinity;
  for (const ab of lista) {
    if (ab.base > ojos[1] || ab.base + ab.antepecho + ab.alto < ojos[1] - 1.7) continue;
    // Punto del vano más cercano a la persona, a lo largo del muro.
    const c = Math.cos(ab.giro),
      s = Math.sin(ab.giro),
      largo = (ojos[0] - ab.x) * c + (ojos[2] - ab.z) * s,
      x = Math.max(-ab.ancho / 2, Math.min(ab.ancho / 2, largo)),
      p = enPlanta(ab, x * 0.7, 0),
      lejos = Math.hypot(p.x - ojos[0], p.z - ojos[2]);
    if (lejos > alcance) continue;
    const y = Math.max(
        ab.base + ab.antepecho + 0.1,
        Math.min(ab.base + ab.antepecho + ab.alto - 0.1, ojos[1] - 0.35),
      ),
      d = Math.hypot(p.x - ojos[0], y - ojos[1], p.z - ojos[2]) || 1,
      // En planta: mirar al piso cerca de la puerta también cuenta.
      plano = Math.hypot(mira[0], mira[2]) || 1,
      coseno =
        ((p.x - ojos[0]) * mira[0] + (p.z - ojos[2]) * mira[2]) / (plano * Math.max(lejos, 1e-6));
    if (lejos > 0.45 && coseno < vision) continue;
    const n = d * (2 - Math.max(0, coseno));
    if (n >= nota || tapada([p.x, y, p.z])) continue;
    nota = n;
    mejor = ab;
  }
  return mejor;
}

/** A qué distancia corta una mirada a cada abertura: cerrada, todo el vano; abierta, las hojas donde quedaron (por el hueco se pasa). */
export function cortes(
  lista: readonly Abertura[],
  estado: (id: string) => number,
  desde: readonly [number, number, number],
  dir: readonly [number, number, number],
): { id: string; t: number }[] {
  const out: { id: string; t: number }[] = [];
  for (const ab of lista) {
    const a = estado(ab.id),
      y0 = ab.base + ab.antepecho,
      vano: Solido = {
        ring: rectangulo(ab.x, ab.z, ab.ancho / 2, 0.06, ab.giro),
        y0,
        y1: y0 + ab.alto,
      };
    let t = Infinity;
    for (const h of a < 0.1 ? [vano] : hojas(ab, a)) t = Math.min(t, corte(h, desde, dir));
    if (t < Infinity) out.push({ id: ab.id, t });
  }
  return out;
}
/** Distancia a la que una recta entra en un prisma de planta convexa (`Infinity` si no lo toca). */
function corte(
  s: Solido,
  o: readonly [number, number, number],
  d: readonly [number, number, number],
): number {
  let t0 = 0,
    t1 = Infinity;
  const recorta = (num: number, den: number) => {
    // num + den·t <= 0 es adentro
    if (Math.abs(den) < 1e-9) return num <= 0;
    const t = -num / den;
    if (den > 0) t1 = Math.min(t1, t);
    else t0 = Math.max(t0, t);
    return t0 <= t1;
  };
  if (!recorta(o[1] - s.y1, d[1]) || !recorta(s.y0 - o[1], -d[1])) return Infinity;
  const cx = s.ring.reduce((a, p) => a + p.x, 0) / s.ring.length,
    cz = s.ring.reduce((a, p) => a + p.z, 0) / s.ring.length;
  for (let i = 0; i < s.ring.length; i++) {
    const a = s.ring[i]!,
      b = s.ring[(i + 1) % s.ring.length]!;
    let nx = b.z - a.z,
      nz = -(b.x - a.x);
    if (nx * (cx - a.x) + nz * (cz - a.z) > 0) {
      nx = -nx;
      nz = -nz;
    }
    if (!recorta(nx * (o[0] - a.x) + nz * (o[2] - a.z), nx * d[0] + nz * d[2])) return Infinity;
  }
  return t0;
}

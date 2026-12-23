import type { Point } from "@/config/geometry";

/**
 * Choques del paseo a pie: todo lo que tiene cuerpo es un prisma vertical (una planta entre dos alturas) y quien camina, un
 * cilindro. Con eso alcanza para paredes con sus vanos, barandas, muebles, escalones, losas con su hueco y hojas de puerta en
 * cualquier posición. Son funciones puras, sin three.js.
 */
export type Solido = {
  /** Planta: un polígono cualquiera, en metros. */
  ring: Point[];
  /** Agujeros de la planta (el hueco de una escalera en un entrepiso). */
  huecos?: Point[][];
  y0: number;
  y1: number;
  /** La cara de arriba se puede pisar. */
  pisable?: boolean;
  /** Es un escalón: el de más adelante no frena, aunque ya esté cerca. */
  escalon?: boolean;
};

/** Medidas de quien camina (m). */
export const CUERPO = {
  /** Medio ancho de hombros. */
  radio: 0.22,
  alto: 1.76,
  ojos: 1.65,
  /** Altura que se sube sin pensar: un umbral, un cordón, el borde de una platea. */
  sube: 0.3,
  /** Dentro de una escalera, hasta qué altura un escalón no frena (algo más de dos alzadas). */
  subeEscalera: 0.46,
} as const;

/** Punto más cercano de un polígono y a qué distancia queda (negativa adentro). `out` se reutiliza para no crear objetos en cada cuadro. */
export type Cercano = { d: number; x: number; z: number };
export function masCercano(x: number, z: number, ring: readonly Point[], out: Cercano): Cercano {
  let mejor = Infinity,
    dentro = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j]!,
      b = ring[i]!,
      dx = b.x - a.x,
      dz = b.z - a.z,
      l2 = dx * dx + dz * dz,
      t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)),
      qx = a.x + dx * t,
      qz = a.z + dz * t,
      d2 = (x - qx) * (x - qx) + (z - qz) * (z - qz);
    if (d2 < mejor) {
      mejor = d2;
      out.x = qx;
      out.z = qz;
    }
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) dentro = !dentro;
  }
  out.d = dentro ? -Math.sqrt(mejor) : Math.sqrt(mejor);
  return out;
}

export function adentro(x: number, z: number, ring: readonly Point[]): boolean {
  let si = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!,
      b = ring[j]!;
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) si = !si;
  }
  return si;
}
/** ¿El punto cae sobre la planta del sólido (y no en uno de sus huecos)? */
export const sobre = (x: number, z: number, s: Solido) =>
  adentro(x, z, s.ring) && !(s.huecos?.some((h) => adentro(x, z, h)) ?? false);

/** Planta rectangular girada: centro, medias medidas a lo largo de `ux` y al costado. */
export function rectangulo(
  cx: number,
  cz: number,
  medioLargo: number,
  medioAncho: number,
  giro = 0,
): Point[] {
  const c = Math.cos(giro),
    s = Math.sin(giro),
    en = (a: number, b: number): Point => ({ x: cx + a * c - b * s, z: cz + a * s + b * c });
  return [
    en(-medioLargo, -medioAncho),
    en(medioLargo, -medioAncho),
    en(medioLargo, medioAncho),
    en(-medioLargo, medioAncho),
  ];
}

const CELDA = 1,
  /** Hasta dónde puede estar un sólido para que su celda lo cuente (radio del cuerpo más un paso). */
  MARGEN = 0.6,
  clave = (i: number, j: number) => i * 4096 + j;

/** Reparte los sólidos en celdas de un metro: cada consulta mira solo los que están al lado. */
export function indiceDeSolidos(
  solidos: readonly Solido[],
): (x: number, z: number) => readonly Solido[] {
  const celdas = new Map<number, Solido[]>(),
    nada: Solido[] = [];
  for (const s of solidos) {
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    for (const p of s.ring) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
    for (let i = Math.floor((x0 - MARGEN) / CELDA); i <= Math.floor((x1 + MARGEN) / CELDA); i++)
      for (let j = Math.floor((z0 - MARGEN) / CELDA); j <= Math.floor((z1 + MARGEN) / CELDA); j++) {
        const k = clave(i, j),
          lista = celdas.get(k);
        if (lista) lista.push(s);
        else celdas.set(k, [s]);
      }
  }
  return (x, z) => celdas.get(clave(Math.floor(x / CELDA), Math.floor(z / CELDA))) ?? nada;
}

/** ¿Este sólido frena a alguien que pisa a la altura `y`? Lo que se puede subir de un paso y lo que pasa por arriba, no. */
export const frena = (s: Solido, y: number) =>
  s.y1 > y + (s.escalon ? CUERPO.subeEscalera : CUERPO.sube) && s.y0 < y + CUERPO.alto;

const cerca: Cercano = { d: 0, x: 0, z: 0 };
/**
 * Saca un cuerpo de radio `radio` de adentro de un sólido (o de demasiado cerca): devuelve cuánto hay que correrlo, o `null` si
 * no lo toca. En una losa con hueco, estar en el hueco es estar afuera de la losa.
 */
export function apartar(x: number, z: number, s: Solido, radio: number): Point | null {
  masCercano(x, z, s.ring, cerca);
  if (cerca.d >= radio) return null;
  if (cerca.d < 0 && s.huecos)
    for (const h of s.huecos) {
      if (!adentro(x, z, h)) continue;
      masCercano(x, z, h, cerca);
      const d = -cerca.d;
      if (d >= radio) return null;
      const dx = x - cerca.x,
        dz = z - cerca.z,
        l = Math.hypot(dx, dz) || 1;
      return { x: (dx / l) * (radio - d), z: (dz / l) * (radio - d) };
    }
  let dx = x - cerca.x,
    dz = z - cerca.z,
    l = Math.hypot(dx, dz);
  if (l < 1e-7) {
    // justo sobre el borde: hacia afuera del centro de la planta
    let cx = 0,
      cz = 0;
    for (const p of s.ring) {
      cx += p.x / s.ring.length;
      cz += p.z / s.ring.length;
    }
    dx = cerca.x - cx;
    dz = cerca.z - cz;
    l = Math.hypot(dx, dz) || 1;
  } else if (cerca.d < 0) {
    dx = -dx;
    dz = -dz;
  }
  const falta = radio - cerca.d;
  return { x: (dx / l) * falta, z: (dz / l) * falta };
}

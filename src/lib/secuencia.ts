/**
 * Cuentas de la portada: qué cuadro se ve en cada punto del recorrido y en qué orden conviene bajarlos.
 * Todo es puro (sin navegador) para poder probarlo; el dibujo está en components/portada/.
 */

const limita = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Tramos del recorrido de la portada (0 = arriba de todo, 1 = la portada se suelta). */
export const RECORRIDO = {
  /** Hasta acá se queda la primera pantalla, con el titular entero. */
  arranque: 0.05,
  /** Acá la casa ya está terminada y es de noche. */
  final: 0.82,
} as const;

/** Momento de la obra (0 a 1) que corresponde a un punto del recorrido. */
export const obraEn = (recorrido: number) =>
  limita((recorrido - RECORRIDO.arranque) / (RECORRIDO.final - RECORRIDO.arranque));

/** Punto del recorrido que muestra un momento de la obra: es la cuenta inversa, para ir a una etapa con un botón. */
export const recorridoDe = (obra: number) =>
  RECORRIDO.arranque + limita(obra) * (RECORRIDO.final - RECORRIDO.arranque);

/**
 * Orden de descarga: primero los extremos, después el medio, después los medios de los medios…
 * Así, con pocos cuadros ya se puede recorrer toda la obra y cada uno que llega la vuelve más fina.
 */
export function ordenDeCarga(n: number): number[] {
  if (n <= 0) return [];
  const orden: number[] = [];
  const puesto = new Set<number>();
  const pone = (i: number) => {
    if (!puesto.has(i)) {
      puesto.add(i);
      orden.push(i);
    }
  };
  pone(n - 1);
  pone(0);
  for (let partes = 2; puesto.size < n; partes *= 2) {
    for (let k = 1; k < partes; k += 2) pone(Math.round((k * (n - 1)) / partes));
    if (partes > n * 2) for (let i = 0; i < n; i++) pone(i);
  }
  return orden;
}

/**
 * Los dos cuadros que hay que mezclar en un momento de la obra, usando solo los que ya están listos.
 * `cuadros` son los momentos de cada cuadro, en orden. Devuelve null si todavía no hay ninguno.
 */
export function mezclaEn(
  obra: number,
  cuadros: readonly number[],
  listo: (i: number) => boolean,
): { a: number; b: number; t: number } | null {
  let a = -1;
  let b = -1;
  for (let i = 0; i < cuadros.length; i++) {
    if (!listo(i)) continue;
    if (cuadros[i] <= obra) a = i;
    else {
      b = i;
      break;
    }
  }
  if (a < 0 && b < 0) return null;
  if (a < 0) return { a: b, b, t: 0 };
  if (b < 0 || a === b) return { a, b: a, t: 0 };
  return { a, b, t: (obra - cuadros[a]) / (cuadros[b] - cuadros[a]) };
}

/**
 * Cuánto se ve el segundo cuadro de una mezcla. La cámara gira un poco entre cuadro y cuadro: con los dos a medias se verían dos
 * casas corridas, así que el paso se concentra en el medio y el resto del tiempo se ve uno solo, nítido.
 */
export const fundido = (t: number) => {
  const k = limita((t - 0.2) / 0.6);
  return k * k * (3 - 2 * k);
};

/**
 * Dónde conviene que la obra se quede cuando el scroll se detiene: en el cuadro entero más cercano de los que están listos.
 * Antes del primero manda la primera pantalla, que es una imagen aparte (momento 0). Devuelve null si no hay ninguno.
 */
export function reposoEn(
  obra: number,
  cuadros: readonly number[],
  listo: (i: number) => boolean,
): number | null {
  const m = mezclaEn(obra, cuadros, listo);
  if (!m) return null;
  const a = obra < cuadros[m.a] ? 0 : cuadros[m.a];
  const b = cuadros[m.b];
  return obra - a < b - obra ? a : b;
}

/** Rectángulo de la imagen que cubre un lienzo sin deformarse, centrado (como `object-fit: cover`). */
export function cubre(
  anchoImg: number,
  altoImg: number,
  ancho: number,
  alto: number,
): { x: number; y: number; w: number; h: number } {
  const escala = Math.max(ancho / anchoImg, alto / altoImg);
  const w = anchoImg * escala;
  const h = altoImg * escala;
  return { x: (ancho - w) / 2, y: (alto - h) / 2, w, h };
}

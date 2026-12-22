/**
 * Qué parte de la vegetación se desvanece para no tapar la casa. La cuenta la hace el sombreador (`landscape/materials.ts`);
 * esta es la misma, con las mismas constantes, para saber al hacer clic si un árbol está a la vista.
 * Todo va en el espacio de la cámara: el origen es el ojo y la casa es una esfera de centro `centro` y radio `radio`.
 */
export type Punto3 = { x: number; y: number; z: number };

export const DESPEJE = {
  /** Borde del hueco, en radios de la casa vista desde la cámara: hasta el primero no queda nada; desde el segundo, todo. */
  borde: [0.92, 1.3],
  /** Metros que se suman al radio, para que el hueco no quede justo al acercarse. */
  aire: 0.6,
  /**
   * Hasta dónde se despeja, en radios antes del centro de la casa: lo que está al lado o detrás no se toca. El borde es corto: lo que
   * queda ahí se ve a medias, y un velo de hojas entre la cámara y la pared molesta más que un árbol que falta.
   */
  hasta: [1.12, 0.95],
} as const;

const paso = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Cuánto queda a la vista (0–1) de algo que está en `p`. */
export function quedaALaVista(p: Punto3, centro: Punto3, radio: number): number {
  const lejos = Math.hypot(centro.x, centro.y, centro.z);
  if (radio <= 0 || lejos === 0) return 1;
  const hacia = (p.x * centro.x + p.y * centro.y + p.z * centro.z) / lejos,
    costado = Math.sqrt(Math.max(0, p.x * p.x + p.y * p.y + p.z * p.z - hacia * hacia)),
    fuera = paso(
      DESPEJE.borde[0],
      DESPEJE.borde[1],
      costado / ((radio * Math.max(hacia, 0)) / lejos + DESPEJE.aire),
    ),
    delante = 1 - paso(lejos - radio * DESPEJE.hasta[0], lejos - radio * DESPEJE.hasta[1], hacia);
  return 1 + (fuera - 1) * delante;
}

/**
 * Lo mismo para un árbol suelto, que se desvanece entero: cuenta el punto de su tronco que queda más cerca de la línea de la
 * vista. `pie`: base del árbol; `eje`: vector de la base a la punta.
 */
export function quedaDePlanta(pie: Punto3, eje: Punto3, centro: Punto3, radio: number): number {
  const lejos = Math.hypot(centro.x, centro.y, centro.z) || 1,
    d = { x: centro.x / lejos, y: centro.y / lejos, z: centro.z / lejos },
    punto = (p: Punto3, q: Punto3) => p.x * q.x + p.y * q.y + p.z * q.z,
    mas = (p: Punto3, q: Punto3, k: number) => ({
      x: p.x + q.x * k,
      y: p.y + q.y * k,
      z: p.z + q.z * k,
    }),
    a = mas(pie, d, -punto(pie, d)),
    b = mas(eje, d, -punto(eje, d)),
    t = Math.min(1, Math.max(0, -punto(a, b) / Math.max(punto(b, b), 1e-4)));
  return quedaALaVista(mas(pie, eje, t), centro, radio);
}

/** Dónde y a qué tamaño va la malla hecha desde fotos. Son cuentas puras, sin Three, para la escena, la cámara y la vegetación. */

/** Separación entre la casa y la malla cuando van una al lado de la otra (m). */
export const SEPARACION = 3;

/** Lo que la malla suma a la derecha de la casa cuando van juntas (m). */
export const anchoSumado = (anchoDeCasa: number, escala: number) =>
  SEPARACION + anchoDeCasa * escala;

type Punto = { x: number; y: number; z: number };

/** Escala uniforme y corrimiento para que la malla, ya girada, tenga ese ancho, apoye en el suelo y quede centrada. */
export function encajar({ min, max }: { min: Punto; max: Punto }, giro: number, ancho: number) {
  const frente = giro % 2 ? max.z - min.z : max.x - min.x;
  return {
    escala: ancho / Math.max(1e-6, frente),
    corrimiento: [-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2] as [number, number, number],
  };
}

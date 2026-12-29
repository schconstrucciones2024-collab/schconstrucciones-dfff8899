/**
 * Mirar con el mouse durante el paseo: cuánto gira la vista con cada movimiento. Son funciones puras: quién tiene el puntero lo
 * resuelve `capturaDelMouse.ts`, y los eventos los atiende `mouseDelPaseo.ts`.
 */
export const MOUSE = {
  /** Cuánto gira la vista por píxel (rad): cruzar una pantalla de lado a lado es, más o menos, media vuelta. */
  porPixel: 0.0017,
  /** Con el puntero a la vista: a qué velocidad sigue girando pegado a un costado (rad/s)… */
  borde: 1.25,
  /** …y hasta dónde alcanza a mirar cuando llega arriba o abajo de todo (rad). */
  arriba: 0.75,
  abajo: -0.9,
} as const;

/** Lo que gira la vista con un movimiento del mouse (rad): positivo a la izquierda y hacia arriba, como en three.js. */
export const giroDelMouse = (dx: number, dy: number) => ({
  giro: -dx * MOUSE.porPixel,
  sube: -dy * MOUSE.porPixel,
});

/** Lo más rápido que una mano mueve el puntero (px/ms). */
const RAPIDO = 12;
/**
 * Un movimiento que no hizo ninguna mano. Con el puntero capturado, Chrome manda cada tanto uno de media ventana en medio de otros
 * chicos, y la cámara saltaría. Una mano toma velocidad de a poco: a un movimiento enorme se le cree solo si el anterior ya iba para
 * ese lado. `pasaron`: milisegundos entre los dos (si la página va lenta, cada uno trae más camino).
 */
export function esTiron(
  dx: number,
  dy: number,
  antes: { dx: number; dy: number },
  pasaron: number,
): boolean {
  const largo = Math.hypot(dx, dy);
  return (
    largo > RAPIDO * Math.min(120, Math.max(17, pasaron)) &&
    dx * antes.dx + dy * antes.dy < (largo * largo) / 8
  );
}

/**
 * Con el puntero a la vista se termina el lugar para moverlo: cerca de un costado la vista sigue girando, más rápido cuanto más al
 * borde. De −1 (izquierda) a 1 (derecha); 0 en el resto de la vista.
 */
export function enElBorde(x: number, ancho: number): number {
  const franja = Math.min(150, Math.max(40, ancho * 0.14)),
    k = 1 - Math.max(0, Math.min(x, ancho - x)) / franja;
  return k <= 0 ? 0 : (x < ancho / 2 ? -1 : 1) * k * k;
}

/**
 * Con el puntero a la vista, cuánto cambia la inclinación (rad) cuando pasa de la altura `de` a la altura `a` (px desde arriba). Lo
 * que falta para ver arriba o abajo se reparte en el lugar que queda hasta ese borde: siempre se llega, sin levantar el mouse. No va
 * más lento que con el puntero capturado, ni tan rápido que se sienta un salto.
 */
export function inclinar(mira: number, de: number, a: number, alto: number): number {
  const sube = de - a,
    lugar = Math.max(1, sube > 0 ? de : alto - de),
    falta = sube > 0 ? MOUSE.arriba - mira : mira - MOUSE.abajo;
  return sube * Math.min(MOUSE.porPixel * 3, Math.max(MOUSE.porPixel, falta / lugar));
}

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { create } from "zustand";
import { MOUSE_SUELTO, capturaDelMouse, type Captura, type Mouse } from "@/lib/capturaDelMouse";
import { enElBorde, esTiron, giroDelMouse, inclinar } from "@/lib/mirada";
import { useEntorno } from "@/store/useEntorno";

/**
 * El mouse durante el paseo, en una compu: moverlo es mirar, sin apretar ningún botón. Al empezar a caminar el puntero queda capturado
 * y no se ve; un clic actúa en el centro de la vista (camina hasta ahí, o abre y cierra una puerta), el clic derecho lo suelta sin
 * terminar el paseo, para usar los botones, y otro clic en la vista lo retoma. Escape termina. Si el navegador no da la captura, el
 * puntero queda a la vista y la mirada lo sigue. Con el dedo no cambia nada: eso está en `Paseo.tsx`.
 */

/** Donde lo que apunta es un dedo no hay mouse que capturar: se arrastra, se toca y está la palanca. */
export const esTactil = () => window.matchMedia("(pointer: coarse)").matches;

/** Quién tiene el mouse, y si el centro de la vista da en una puerta o una ventana (`apunta`): lo muestra `AyudaDelPaseo.tsx`. */
export const useMouse = create<Mouse & { apunta: boolean }>()(() => ({
  ...MOUSE_SUELTO,
  apunta: false,
}));

// La captura del visor que está a la vista: la crea `capturarAlCaminar` y la usa `mirarConMouse`.
let captura: Captura | null = null;

/** Captura el mouse cuando empieza un paseo y lo devuelve cuando termina, sea como sea. Devuelve cómo dejar de hacerlo. */
export function capturarAlCaminar(canvas: HTMLElement): () => void {
  const salir = () => useEntorno.getState().setPaseo(false),
    mia = capturaDelMouse(canvas, {
      cambia: (m) => useMouse.setState({ ...m, apunta: false }),
      escapa: salir,
    }),
    seguir = (paseo: boolean) => (paseo && !esTactil() ? mia.pedir(true) : mia.soltar());
  captura = mia;
  // Se entera en el momento, adentro del clic que empieza el paseo. Un efecto de React llegaría después, y Safari ya no lo aceptaría.
  const callar = useEntorno.subscribe((s, antes) => {
    if (s.paseo !== antes.paseo) seguir(s.paseo);
  });
  if (useEntorno.getState().paseo) seguir(true);
  return () => {
    callar();
    mia.terminar();
    if (captura === mia) captura = null;
    // El visor se fue (se pasó al plano o a las fotos): el paseo terminó, y no vuelve a empezar solo al volver.
    if (!canvas.isConnected) salir();
  };
}
/** Queda siempre montado en el visor: el pedido sale del clic en «Caminar», antes de que exista el paseo. */
export function MouseDelPaseo() {
  const canvas = useThree((s) => s.gl.domElement);
  useEffect(() => capturarAlCaminar(canvas), [canvas]);
  return null;
}

/** En qué punto de la vista está el puntero: de −1 a 1, con el centro en (0, 0) y hacia arriba, como en three.js. */
export function enLaVista(canvas: HTMLElement, e: MouseEvent): readonly [number, number] {
  const r = canvas.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2];
}

/** Lo que el mouse le hace al paseo. */
export type AlMirar = {
  /** Gira la mirada (rad): positivo a la izquierda y hacia arriba. */
  gira: (giro: number, sube: number) => void;
  /** Cuánto se está mirando hacia arriba (rad). */
  inclinacion: () => number;
  /** El puntero está pegado a un costado: hacia dónde sigue girando, de −1 a 1. */
  borde: (k: number) => void;
  /** Un clic en ese punto de la vista. */
  toca: (x: number, y: number) => void;
  /** ¿Hay una puerta o una ventana en ese punto? */
  hayAbertura: (x: number, y: number) => boolean;
  /** La rueda, cuando no le llega a la vista. */
  avanza: (e: WheelEvent) => void;
};
/** Un clic: hasta cuánto dura (ms) y cuánto se puede mover en el medio (px), con el puntero capturado y a la vista. */
const CLIC = { dura: 450, capturado: 14, libre: 6 } as const;
/** Después de que el mouse cambia de manos, lo que se ignora otro clic: es el segundo de un doble clic (ms). */
const DOBLE = 350;
const CURSOR = { suelto: "pointer", capturado: "default", libre: "default" } as const;

/** Atiende el mouse mientras dura el paseo. `visor` es todo lo que rodea a la vista: los botones están adentro. */
export function mirarConMouse(canvas: HTMLElement, visor: HTMLElement, hace: AlMirar): () => void {
  const doc = canvas.ownerDocument,
    win = doc.defaultView ?? window,
    suCursor = canvas.style.cursor;
  let { modo } = useMouse.getState(),
    // Con el puntero capturado, el movimiento anterior. El primero no cuenta: puede traer el salto de la captura.
    antes: { dx: number; dy: number; t: number } | null = null,
    // Con el puntero a la vista, dónde estaba.
    lugar: { x: number; y: number } | null = null,
    clic: { t: number; camino: number } | null = null,
    cambio = -Infinity,
    derecho = -Infinity;
  canvas.style.cursor = CURSOR[modo];
  const callar = useMouse.subscribe((m) => {
    if (m.modo === modo) return;
    modo = m.modo;
    antes = lugar = clic = null;
    cambio = performance.now();
    hace.borde(0);
    canvas.style.cursor = CURSOR[modo];
  });

  const mueveCapturado = (e: MouseEvent) => {
    if (doc.pointerLockElement !== canvas) return;
    const { movementX: dx, movementY: dy, timeStamp: t } = e,
      previo = antes;
    antes = { dx, dy, t };
    if (!previo || esTiron(dx, dy, previo, t - previo.t)) return;
    if (clic) clic.camino += Math.hypot(dx, dy);
    const { giro, sube } = giroDelMouse(dx, dy);
    hace.gira(giro, sube);
  };
  const seVa = () => {
    lugar = null;
    hace.borde(0);
  };
  const mueveLibre = (e: PointerEvent) => {
    if (modo !== "libre" || e.pointerType !== "mouse") return;
    // Arriba de un botón la vista espera, para poder apretarlo con calma.
    if (e.target instanceof Element && e.target.closest("button, a, input")) return seVa();
    const r = visor.getBoundingClientRect(),
      previo = lugar;
    lugar = { x: e.clientX, y: e.clientY };
    if (previo) {
      const dx = lugar.x - previo.x;
      if (clic) clic.camino += Math.hypot(dx, lugar.y - previo.y);
      hace.gira(
        giroDelMouse(dx, 0).giro,
        inclinar(hace.inclinacion(), previo.y - r.top, lugar.y - r.top, r.height),
      );
    }
    // Mientras se espera la captura alcanza con seguir al puntero.
    hace.borde(useMouse.getState().negado ? enElBorde(e.clientX - r.left, r.width) : 0);
    canvas.style.cursor = hace.hayAbertura(...enLaVista(canvas, e)) ? "pointer" : CURSOR.libre;
  };

  const baja = (e: PointerEvent) => {
    clic = null;
    if (e.pointerType !== "mouse") return;
    // En una Mac, Control y clic es el clic derecho.
    if (e.button === 2 || (e.button === 0 && e.ctrlKey)) {
      if (modo !== "capturado") return;
      derecho = e.timeStamp;
      captura?.soltar();
    } else if (e.button === 0) {
      clic = { t: e.timeStamp, camino: 0 };
      visor.focus({ preventScroll: true });
    }
  };
  const termina = (e: MouseEvent) => {
    const c = clic;
    clic = null;
    if (!c) return;
    if (modo === "suelto") return captura?.pedir();
    if (e.timeStamp - c.t < CLIC.dura && c.camino < CLIC[modo] && c.t - cambio > DOBLE) {
      if (modo === "capturado") hace.toca(0, 0);
      else hace.toca(...enLaVista(canvas, e));
    }
    // El navegador no dio la captura al empezar: capaz que ahora sí.
    if (useMouse.getState().negado) captura?.pedir();
  };
  // La rueda le llega a lo que haya quedado abajo del puntero capturado: igual es para caminar, no para mover la página.
  const rueda = (e: WheelEvent) => {
    if (modo === "capturado" && e.target !== canvas) hace.avanza(e);
  };
  // El menú del clic derecho llega cuando el puntero ya se soltó.
  const menu = (e: Event) => {
    if (modo === "capturado" || e.timeStamp - derecho < 1000) e.preventDefault();
  };
  // Con el foco en un botón (Tab), el mouse hace falta para los botones; si se fue a otra parte de la página, la vista se queda quieta.
  const foco = (e: FocusEvent) => {
    const a = e.relatedTarget;
    if (a instanceof Node && a !== visor && (modo === "capturado" || !visor.contains(a)))
      captura?.soltar();
  };
  canvas.addEventListener("mousemove", mueveCapturado);
  canvas.addEventListener("pointerdown", baja);
  canvas.addEventListener("click", termina);
  visor.addEventListener("pointermove", mueveLibre);
  visor.addEventListener("pointerleave", seVa);
  visor.addEventListener("focusout", foco);
  win.addEventListener("wheel", rueda, { passive: false });
  win.addEventListener("contextmenu", menu);
  return () => {
    callar();
    canvas.style.cursor = suCursor;
    canvas.removeEventListener("mousemove", mueveCapturado);
    canvas.removeEventListener("pointerdown", baja);
    canvas.removeEventListener("click", termina);
    visor.removeEventListener("pointermove", mueveLibre);
    visor.removeEventListener("pointerleave", seVa);
    visor.removeEventListener("focusout", foco);
    win.removeEventListener("wheel", rueda);
    win.removeEventListener("contextmenu", menu);
  };
}

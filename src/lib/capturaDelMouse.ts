/**
 * Captura del puntero (Pointer Lock), para mirar con el mouse sin apretar ningún botón. No sabe nada del 3D: pide el puntero, avisa
 * quién lo tiene y lo devuelve siempre, al salir, al cambiar de ventana o cuando el navegador lo quita.
 *
 * Lo que hace cada navegador, y por qué está escrito así:
 *   - Safari solo acepta el pedido adentro del gesto que lo origina (el clic en «Caminar»), no un rato después.
 *   - Escape lo atiende el navegador: devuelve el puntero, y en Chrome y en Firefox la página ni se entera de la tecla. Se la
 *     reconoce porque el puntero se perdió con la ventana todavía en uso.
 *   - Chrome no deja capturar de nuevo hasta 1,25 s después de un Escape: el pedido rechazado se repite solo, una vez.
 *   - Adentro de un marco sin permiso, o en un navegador que no la trae, no hay captura: queda `libre`, con el puntero a la vista.
 */

/** Quién tiene el mouse. */
export type Mouse = {
  /**
   * `suelto`: es de la persona, para usar los botones, y la vista se queda quieta. `capturado`: no se ve, y todo lo que se mueve es
   * mirada. `libre`: se ve, y la mirada lo sigue mientras pasa por la vista; es lo que hay hasta que llega la captura, o si no llega.
   */
  modo: "suelto" | "capturado" | "libre";
  /** El navegador no dio la captura: hay que contar cómo se mira sin ella. */
  negado: boolean;
};
export const MOUSE_SUELTO: Mouse = { modo: "suelto", negado: false };

export type Captura = {
  /** Pide el puntero, adentro de un gesto de la persona. `nuevo`: empieza un paseo, y lo que falló en el anterior no cuenta. */
  pedir: (nuevo?: boolean) => void;
  /** Devuelve el puntero, esté capturado o por capturarse. */
  soltar: () => void;
  /** Lo devuelve y deja de escuchar. */
  terminar: () => void;
};

/** Cuánto se espera la respuesta de un pedido, y para repetir uno rechazado (ms): más que la pausa de Chrome después de un Escape. */
export const ESPERA = 1350;
/** Lo que se le da a la ventana para avisar que dejó de estar en uso (ms). */
export const AVISO = 120;
/** Rechazos seguidos (el primero, el que se repite solo y el de un clic) con los que se deja de insistir. */
const RECHAZOS = 3;

export function capturaDelMouse(
  el: HTMLElement,
  avisa: {
    cambia: (mouse: Mouse) => void;
    /** La persona apretó Escape con el puntero capturado. */
    escapa: () => void;
  },
): Captura {
  const doc = el.ownerDocument,
    win = doc.defaultView ?? window;
  let mouse = MOUSE_SUELTO,
    // Una respuesta puede llegar por la promesa, por un evento o por los dos: vale la primera.
    pidiendo = false,
    rechazos = 0,
    // Lo último que apretó la pantalla fue un dedo o un lápiz.
    conDedo = false,
    reloj: ReturnType<typeof setTimeout> | undefined;
  const capturado = () => doc.pointerLockElement === el;
  const poner = (modo: Mouse["modo"], negado = mouse.negado) => {
    if (mouse.modo === modo && mouse.negado === negado) return;
    mouse = { modo, negado };
    avisa.cambia(mouse);
  };

  const rechazado = () => {
    if (!pidiendo) return;
    pidiendo = false;
    clearTimeout(reloj);
    if (++rechazos > 1) poner("libre", true);
    else reloj = setTimeout(pedir, ESPERA);
  };
  const sinRespuesta = () => {
    pidiendo = false;
    rechazos = RECHAZOS;
    poner("libre", true);
  };
  const pedir = (nuevo = false) => {
    clearTimeout(reloj);
    if (nuevo) rechazos = 0;
    // En una compu con pantalla táctil también se puede entrar con el dedo: ahí el mouse queda como está.
    if (conDedo) return poner("suelto", false);
    if (capturado()) return poner("capturado", false);
    if (typeof el.requestPointerLock !== "function" || rechazos >= RECHAZOS)
      return poner("libre", true);
    // Hasta que haya respuesta la mirada ya sigue al puntero: no hay un momento en que mover el mouse no haga nada.
    poner("libre", nuevo ? false : mouse.negado);
    pidiendo = true;
    reloj = setTimeout(sinRespuesta, ESPERA);
    try {
      // Los navegadores que no devuelven una promesa contestan solo con los eventos.
      Promise.resolve(el.requestPointerLock()).catch(rechazado);
    } catch {
      rechazado();
    }
  };
  const soltar = () => {
    clearTimeout(reloj);
    pidiendo = false;
    poner("suelto");
    if (capturado()) doc.exitPointerLock();
  };

  const cambio = () => {
    if (capturado()) {
      // Llegó tarde: mientras tanto se salió del paseo o se cambió de ventana.
      if (mouse.modo === "suelto") return doc.exitPointerLock();
      clearTimeout(reloj);
      pidiendo = false;
      rechazos = 0;
      return poner("capturado", false);
    }
    if (mouse.modo !== "capturado") return;
    // Se perdió sin que nadie lo soltara: fue Escape, o la ventana dejó de estar en uso (ese aviso puede llegar un instante después).
    clearTimeout(reloj);
    reloj = setTimeout(() => {
      const enUso = doc.hasFocus() && doc.visibilityState === "visible";
      poner("suelto");
      if (enUso) avisa.escapa();
    }, AVISO);
  };
  const seOculta = () => {
    if (doc.visibilityState === "hidden") soltar();
  };
  const aprieta = (e: PointerEvent) => {
    conDedo = e.pointerType === "touch" || e.pointerType === "pen";
    if (conDedo && mouse.modo === "capturado") soltar();
  };
  doc.addEventListener("pointerlockchange", cambio);
  doc.addEventListener("pointerlockerror", rechazado);
  doc.addEventListener("visibilitychange", seOculta);
  win.addEventListener("blur", soltar);
  win.addEventListener("pointerdown", aprieta, true);
  return {
    pedir,
    soltar,
    terminar: () => {
      doc.removeEventListener("pointerlockchange", cambio);
      doc.removeEventListener("pointerlockerror", rechazado);
      doc.removeEventListener("visibilitychange", seOculta);
      win.removeEventListener("blur", soltar);
      win.removeEventListener("pointerdown", aprieta, true);
      soltar();
    },
  };
}

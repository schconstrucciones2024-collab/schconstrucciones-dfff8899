import { vi } from "vitest";

/**
 * La captura del puntero de un navegador de mentira: jsdom no la trae. Los pedidos quedan esperando hasta que la prueba dice qué
 * contesta el navegador, para poder probar lo que pasa en el medio.
 */
export function punteroDePrueba(el: HTMLElement) {
  const espera: { si: () => void; no: (e: Error) => void }[] = [];
  let dueno: Element | null = null,
    foco = true,
    visible = true;
  Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => dueno });
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => (visible ? "visible" : "hidden"),
  });
  document.hasFocus = () => foco;
  const suelta = () => {
    if (!dueno) return;
    dueno = null;
    document.dispatchEvent(new Event("pointerlockchange"));
  };
  document.exitPointerLock = vi.fn(suelta);
  const pedido = vi.fn(() => new Promise<void>((si, no) => espera.push({ si, no })));
  el.requestPointerLock = pedido as unknown as HTMLElement["requestPointerLock"];
  return {
    pedido,
    /** El navegador da la captura. */
    acepta: () => {
      const p = espera.shift();
      dueno = el;
      document.dispatchEvent(new Event("pointerlockchange"));
      p?.si();
    },
    /** No la da: avisa por la promesa y por el evento, como hacen todos los que devuelven una promesa. */
    rechaza: async () => {
      document.dispatchEvent(new Event("pointerlockerror"));
      espera.shift()?.no(new Error("SecurityError"));
      await Promise.resolve();
      await Promise.resolve();
    },
    /** Escape con el puntero capturado: el navegador lo devuelve y la página no se entera de la tecla. */
    escape: suelta,
    /** La persona pasa a otra ventana. Puede avisar primero la ventana, primero el puntero, o solo el puntero. */
    otraVentana: (avisa: "ventana" | "puntero" | "solo el puntero" = "ventana") => {
      foco = false;
      if (avisa !== "ventana") suelta();
      if (avisa !== "solo el puntero") window.dispatchEvent(new Event("blur"));
      suelta();
    },
    vuelve: () => {
      foco = visible = true;
      window.dispatchEvent(new Event("focus"));
    },
    /** La pestaña queda atrás de otra. */
    otraPestana: () => {
      visible = false;
      document.dispatchEvent(new Event("visibilitychange"));
    },
    /** Deja jsdom como estaba. */
    quitar: () => {
      Reflect.deleteProperty(document, "pointerLockElement");
      Reflect.deleteProperty(document, "visibilityState");
      Reflect.deleteProperty(document, "hasFocus");
      Reflect.deleteProperty(document, "exitPointerLock");
    },
  };
}

/** Un evento del mouse. jsdom no trae `movementX` ni, según la versión, `PointerEvent`. */
export function deMouse(
  tipo: string,
  datos: {
    x?: number;
    y?: number;
    dx?: number;
    dy?: number;
    button?: number;
    ctrlKey?: boolean;
    pointerType?: string;
    t?: number;
  } = {},
): MouseEvent {
  const { x = 0, y = 0, dx = 0, dy = 0, button = 0, ctrlKey = false, t } = datos,
    e = new MouseEvent(tipo, {
      bubbles: !/enter|leave/.test(tipo),
      cancelable: true,
      clientX: x,
      clientY: y,
      button,
      ctrlKey,
    });
  for (const [k, value] of Object.entries({
    movementX: dx,
    movementY: dy,
    pointerType: datos.pointerType ?? "mouse",
    ...(t !== undefined && { timeStamp: t }),
  }))
    Object.defineProperty(e, k, { value });
  return e;
}

/** Lleva la cuenta de los que quedan escuchando en cada lugar, para ver que no se dupliquen ni queden colgados. */
export function oyentes(lugares: Record<string, EventTarget>) {
  const cuenta = new Map<string, number>(),
    originales: (() => void)[] = [];
  for (const [nombre, t] of Object.entries(lugares)) {
    const pone = t.addEventListener,
      saca = t.removeEventListener,
      puestos = new Set<unknown>(),
      clave = (tipo: string, f: unknown, o: unknown) => {
        const captura = typeof o === "boolean" ? o : !!(o as { capture?: boolean })?.capture;
        for (const p of puestos as Set<[string, unknown, boolean]>)
          if (p[0] === tipo && p[1] === f && p[2] === captura) return p;
        return [tipo, f, captura] as [string, unknown, boolean];
      };
    t.addEventListener = function (tipo: string, f: never, o?: never) {
      puestos.add(clave(tipo, f, o));
      cuenta.set(nombre, puestos.size);
      return pone.call(t, tipo, f, o);
    };
    t.removeEventListener = function (tipo: string, f: never, o?: never) {
      puestos.delete(clave(tipo, f, o));
      cuenta.set(nombre, puestos.size);
      return saca.call(t, tipo, f, o);
    };
    originales.push(() => {
      t.addEventListener = pone;
      t.removeEventListener = saca;
    });
  }
  return {
    ahora: () => Object.fromEntries(cuenta),
    quitar: () => originales.forEach((f) => f()),
  };
}

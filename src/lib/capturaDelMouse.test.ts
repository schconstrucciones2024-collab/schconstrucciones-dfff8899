import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deMouse, oyentes, punteroDePrueba } from "@/test/puntero";
import { AVISO, ESPERA, capturaDelMouse, type Captura, type Mouse } from "./capturaDelMouse";

let el: HTMLElement, nav: ReturnType<typeof punteroDePrueba>, c: Captura, mouse: Mouse;
const escapa = vi.fn(),
  cambia = vi.fn((m: Mouse) => {
    mouse = m;
  }),
  crear = () => capturaDelMouse(el, { cambia, escapa });

beforeEach(() => {
  vi.useFakeTimers();
  el = document.body.appendChild(document.createElement("canvas"));
  nav = punteroDePrueba(el);
  mouse = { modo: "suelto", negado: false };
  escapa.mockClear();
  cambia.mockClear();
  c = crear();
});
afterEach(() => {
  c.terminar();
  nav.quitar();
  el.remove();
  vi.useRealTimers();
});

describe("capturar", () => {
  it("lo pide en el momento, adentro del gesto, y mientras llega la mirada ya sigue al puntero", () => {
    c.pedir(true);
    expect(nav.pedido).toHaveBeenCalledTimes(1);
    expect(mouse).toEqual({ modo: "libre", negado: false });
    nav.acepta();
    expect(mouse).toEqual({ modo: "capturado", negado: false });
  });
  it("soltarlo lo devuelve en el momento", () => {
    c.pedir(true);
    nav.acepta();
    c.soltar();
    expect(document.pointerLockElement).toBeNull();
    expect(mouse.modo).toBe("suelto");
    vi.runAllTimers();
    expect(escapa).not.toHaveBeenCalled();
  });
  it("si se sale antes de que llegue la captura, no queda capturado", () => {
    c.pedir(true);
    c.soltar();
    nav.acepta();
    expect(document.pointerLockElement).toBeNull();
    expect(mouse.modo).toBe("suelto");
  });
  it("si algo falla al pedirlo, la mirada sigue con el puntero a la vista", () => {
    nav.pedido.mockImplementation(() => {
      throw new Error("SecurityError");
    });
    c.pedir(true);
    expect(mouse.modo).toBe("libre");
    vi.advanceTimersByTime(ESPERA);
    expect(mouse).toEqual({ modo: "libre", negado: true });
  });
});

describe("perderlo", () => {
  beforeEach(() => {
    c.pedir(true);
    nav.acepta();
  });
  it("con la ventana en uso fue Escape: se sale del todo", () => {
    nav.escape();
    vi.advanceTimersByTime(AVISO - 1);
    expect(escapa).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(escapa).toHaveBeenCalledTimes(1);
    expect(mouse.modo).toBe("suelto");
  });
  it.each(["ventana", "puntero", "solo el puntero"] as const)(
    "al pasar a otra ventana queda suelto, sin salir (avisa primero: %s)",
    (avisa) => {
      nav.otraVentana(avisa);
      vi.runAllTimers();
      expect(mouse.modo).toBe("suelto");
      expect(escapa).not.toHaveBeenCalled();
      nav.vuelve();
      c.pedir();
      nav.acepta();
      expect(mouse.modo).toBe("capturado");
    },
  );
  it("al pasar a otra pestaña también", () => {
    nav.otraPestana();
    vi.runAllTimers();
    expect(document.pointerLockElement).toBeNull();
    expect(mouse.modo).toBe("suelto");
    expect(escapa).not.toHaveBeenCalled();
  });
  it("tocar la pantalla con el dedo lo suelta; un clic del mouse, no", () => {
    window.dispatchEvent(deMouse("pointerdown"));
    expect(mouse.modo).toBe("capturado");
    window.dispatchEvent(deMouse("pointerdown", { pointerType: "touch" }));
    expect(mouse.modo).toBe("suelto");
    vi.runAllTimers();
    expect(escapa).not.toHaveBeenCalled();
  });
});

describe("cuando el navegador no lo da", () => {
  it("después de un Escape, Chrome rechaza por un rato: se repite solo y queda capturado", async () => {
    c.pedir(true);
    await nav.rechaza();
    expect(mouse).toEqual({ modo: "libre", negado: false });
    expect(nav.pedido).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(ESPERA);
    expect(nav.pedido).toHaveBeenCalledTimes(2);
    nav.acepta();
    expect(mouse).toEqual({ modo: "capturado", negado: false });
  });
  it("si tampoco, lo cuenta; prueba con un clic más y no insiste, hasta el próximo paseo", async () => {
    c.pedir(true);
    await nav.rechaza();
    vi.advanceTimersByTime(ESPERA);
    await nav.rechaza();
    expect(mouse).toEqual({ modo: "libre", negado: true });
    vi.runAllTimers();
    expect(nav.pedido).toHaveBeenCalledTimes(2);
    c.pedir();
    await nav.rechaza();
    expect(nav.pedido).toHaveBeenCalledTimes(3);
    c.pedir();
    c.pedir();
    expect(nav.pedido).toHaveBeenCalledTimes(3);
    expect(mouse).toEqual({ modo: "libre", negado: true });
    c.soltar();
    c.pedir(true);
    expect(nav.pedido).toHaveBeenCalledTimes(4);
    expect(mouse).toEqual({ modo: "libre", negado: false });
  });
  it("un navegador que no la trae queda con el puntero a la vista desde el principio", () => {
    Object.defineProperty(el, "requestPointerLock", { value: undefined });
    c.pedir(true);
    expect(mouse).toEqual({ modo: "libre", negado: true });
    c.soltar();
    expect(mouse.modo).toBe("suelto");
  });
  it("si no contesta nada, no se queda esperando; y si contesta tarde, vale", () => {
    c.pedir(true);
    vi.advanceTimersByTime(ESPERA);
    expect(mouse).toEqual({ modo: "libre", negado: true });
    nav.acepta();
    expect(mouse).toEqual({ modo: "capturado", negado: false });
  });
  it("los que no devuelven una promesa contestan solo con los eventos", async () => {
    nav.pedido.mockImplementation(() => undefined as never);
    c.pedir(true);
    document.dispatchEvent(new Event("pointerlockerror"));
    await Promise.resolve();
    expect(mouse).toEqual({ modo: "libre", negado: false });
    vi.advanceTimersByTime(ESPERA);
    nav.acepta();
    expect(mouse.modo).toBe("capturado");
  });
  it("un rechazo que llega después de salir no cambia nada", async () => {
    c.pedir(true);
    c.soltar();
    await nav.rechaza();
    vi.runAllTimers();
    expect(mouse.modo).toBe("suelto");
    expect(nav.pedido).toHaveBeenCalledTimes(1);
  });
});

describe("en una compu con pantalla táctil", () => {
  it("si se entra con el dedo no se captura; con un clic del mouse, sí", () => {
    window.dispatchEvent(deMouse("pointerdown", { pointerType: "touch" }));
    c.pedir(true);
    expect(nav.pedido).not.toHaveBeenCalled();
    expect(mouse.modo).toBe("suelto");
    window.dispatchEvent(deMouse("pointerdown"));
    c.pedir();
    nav.acepta();
    expect(mouse.modo).toBe("capturado");
  });
});

it("al terminar lo devuelve y no queda nadie escuchando", () => {
  c.terminar();
  const cuenta = oyentes({ ventana: window, documento: document });
  c = crear();
  expect(cuenta.ahora()).toEqual({ ventana: 2, documento: 3 });
  c.pedir(true);
  nav.acepta();
  c.terminar();
  expect(cuenta.ahora()).toEqual({ ventana: 0, documento: 0 });
  expect(document.pointerLockElement).toBeNull();
  vi.runAllTimers();
  expect(escapa).not.toHaveBeenCalled();
  cuenta.quitar();
});

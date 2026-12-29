import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AVISO, ESPERA } from "@/lib/capturaDelMouse";
import { MOUSE } from "@/lib/mirada";
import { useEntorno } from "@/store/useEntorno";
import { deMouse, oyentes, punteroDePrueba } from "@/test/puntero";
import { capturarAlCaminar, mirarConMouse, useMouse, type AlMirar } from "./mouseDelPaseo";

let canvas: HTMLCanvasElement,
  visor: HTMLElement,
  boton: HTMLButtonElement,
  afuera: HTMLButtonElement,
  nav: ReturnType<typeof punteroDePrueba>,
  dejarCaptura: () => void;
const paseo = () => useEntorno.getState().paseo,
  caminar = (si: boolean) => useEntorno.getState().setPaseo(si),
  modo = () => useMouse.getState().modo,
  matchMedia = window.matchMedia;

beforeEach(() => {
  vi.useFakeTimers();
  // El visor, de 1000 × 600 px, con la vista y un botón encima; y un botón del panel, afuera.
  document.body.innerHTML = `<div id="visor" tabindex="0"><canvas></canvas><button>Salir</button></div><button id="afuera">Panel</button>`;
  visor = document.getElementById("visor")!;
  canvas = visor.querySelector("canvas")!;
  boton = visor.querySelector("button")!;
  afuera = document.getElementById("afuera") as HTMLButtonElement;
  const lugar = { left: 100, top: 50, width: 1000, height: 600 } as DOMRect;
  visor.getBoundingClientRect = canvas.getBoundingClientRect = () => lugar;
  nav = punteroDePrueba(canvas);
  caminar(false);
  dejarCaptura = capturarAlCaminar(canvas);
});
afterEach(() => {
  dejarCaptura();
  nav.quitar();
  window.matchMedia = matchMedia;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("capturar al caminar", () => {
  it("pide el puntero adentro del mismo clic que empieza el paseo, y lo devuelve al terminar", () => {
    caminar(true);
    // (sin esperar a que React dibuje nada: Safari no lo aceptaría)
    expect(nav.pedido).toHaveBeenCalledTimes(1);
    nav.acepta();
    expect(modo()).toBe("capturado");
    caminar(false);
    expect(document.pointerLockElement).toBeNull();
    expect(modo()).toBe("suelto");
  });
  it("Escape termina el paseo; perder el foco, no", () => {
    caminar(true);
    nav.acepta();
    nav.otraVentana();
    vi.advanceTimersByTime(AVISO * 2);
    expect(paseo()).toBe(true);
    expect(modo()).toBe("suelto");
    nav.vuelve();
    caminar(false);
    caminar(true);
    nav.acepta();
    nav.escape();
    vi.advanceTimersByTime(AVISO);
    expect(paseo()).toBe(false);
  });
  it.each([
    ["pedir una vista de cámara", () => useEntorno.getState().goTo("frontal")],
    ["ponerse a plantar", () => useEntorno.getState().setPlacing("pino")],
  ])("%s termina el paseo y devuelve el puntero", (_, hacer) => {
    caminar(true);
    nav.acepta();
    hacer();
    expect(paseo()).toBe(false);
    expect(document.pointerLockElement).toBeNull();
  });
  it("en una pantalla táctil no se pide nunca", () => {
    window.matchMedia = ((q: string) => ({ matches: q === "(pointer: coarse)" })) as never;
    caminar(true);
    expect(nav.pedido).not.toHaveBeenCalled();
    expect(modo()).toBe("suelto");
  });
  it("un paseo nuevo no empieza con la marca de la puerta que se miraba en el anterior", () => {
    caminar(true);
    nav.acepta();
    useMouse.setState({ apunta: true });
    caminar(false);
    caminar(true);
    nav.acepta();
    expect(useMouse.getState().apunta).toBe(false);
  });
  it("si el visor desaparece, el paseo termina y no vuelve a empezar solo", () => {
    caminar(true);
    nav.acepta();
    canvas.remove();
    dejarCaptura();
    expect(paseo()).toBe(false);
    expect(modo()).toBe("suelto");
  });
  it("volver a montarlo sin que el visor se haya ido (modo estricto de React) no corta el paseo", () => {
    caminar(true);
    dejarCaptura();
    dejarCaptura = capturarAlCaminar(canvas);
    expect(paseo()).toBe(true);
    nav.acepta();
    expect(modo()).toBe("capturado");
  });
});

describe("mirar con el mouse", () => {
  let dejar: () => void, rumbo: number, inclinacion: number;
  const hace = {
    gira: vi.fn((g: number, i: number) => {
      rumbo += g;
      inclinacion += i;
    }),
    inclinacion: () => inclinacion,
    borde: vi.fn(),
    toca: vi.fn(),
    hayAbertura: vi.fn(() => false),
    avanza: vi.fn(),
  } satisfies AlMirar;
  /** Hora de los eventos: el primer clic llega bastante después de que cambió de manos. */
  let t: number;
  const captura = (dx: number, dy = 0, pasa = 16) =>
      canvas.dispatchEvent(deMouse("mousemove", { dx, dy, t: (t += pasa) })),
    libre = (x: number, y: number, donde: Element = canvas) =>
      donde.dispatchEvent(deMouse("pointermove", { x: x + 100, y: y + 50, t: (t += 16) })),
    clic = ({ x = 600, y = 350, dura = 80, button = 0, mueve = 0, ctrlKey = false } = {}) => {
      canvas.dispatchEvent(deMouse("pointerdown", { x, y, button, ctrlKey, t: (t += 16) }));
      if (mueve) captura(mueve);
      canvas.dispatchEvent(deMouse("pointerup", { x, y, button, ctrlKey, t: (t += dura) }));
      if (button === 0 && !ctrlKey) canvas.dispatchEvent(deMouse("click", { x, y, t }));
    };
  beforeEach(() => {
    rumbo = inclinacion = 0;
    vi.clearAllMocks();
    caminar(true);
    dejar = mirarConMouse(canvas, visor, hace);
    t = performance.now() + 1000;
  });
  afterEach(() => dejar());

  describe("con el puntero capturado", () => {
    beforeEach(() => nav.acepta());
    it("mover el mouse gira y se inclina, sin apretar nada", () => {
      captura(1);
      captura(20);
      expect(rumbo).toBeCloseTo(-20 * MOUSE.porPixel);
      captura(0, -10);
      expect(inclinacion).toBeCloseTo(10 * MOUSE.porPixel);
    });
    it("la vista no salta con lo primero que llega, ni con un tirón del navegador", () => {
      captura(700, 300);
      expect(hace.gira).not.toHaveBeenCalled();
      captura(4);
      captura(5);
      const antes = rumbo;
      captura(900);
      captura(-900);
      expect(rumbo).toBe(antes);
      captura(5);
      expect(rumbo).toBeCloseTo(antes - 5 * MOUSE.porPixel);
    });
    it("un clic actúa en el centro de la vista", () => {
      clic({ x: 130, y: 60 });
      expect(hace.toca).toHaveBeenCalledExactlyOnceWith(0, 0);
    });
    it("apretar para mirar, por costumbre, no es un clic", () => {
      captura(1);
      clic({ mueve: 40 });
      clic({ dura: 900 });
      expect(hace.toca).not.toHaveBeenCalled();
      expect(rumbo).toBeCloseTo(-40 * MOUSE.porPixel);
    });
    it("el clic derecho lo suelta sin terminar el paseo ni abrir el menú", () => {
      clic({ button: 2 });
      expect(modo()).toBe("suelto");
      expect(paseo()).toBe(true);
      const menu = () => {
        const e = deMouse("contextmenu", { t });
        window.dispatchEvent(e);
        return e.defaultPrevented;
      };
      expect(menu()).toBe(true);
      // Más tarde, el menú es de la persona.
      t += 5000;
      expect(menu()).toBe(false);
      expect(hace.toca).not.toHaveBeenCalled();
    });
    it("Control y clic, en una Mac, es el clic derecho", () => {
      clic({ ctrlKey: true });
      expect(modo()).toBe("suelto");
    });
    it("con el foco en un botón lo suelta; el foco que vuelve al visor, no", () => {
      boton.focus();
      visor.focus();
      expect(modo()).toBe("capturado");
      boton.focus();
      expect(modo()).toBe("suelto");
      expect(paseo()).toBe(true);
    });
    it("la rueda es para caminar aunque el puntero haya quedado sobre otra cosa", () => {
      const rueda = (donde: Element) =>
        donde.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true }));
      rueda(afuera);
      expect(hace.avanza).toHaveBeenCalledTimes(1);
      // (la de la vista la atiende el paseo)
      rueda(canvas);
      expect(hace.avanza).toHaveBeenCalledTimes(1);
      nav.otraVentana();
      rueda(afuera);
      expect(hace.avanza).toHaveBeenCalledTimes(1);
    });
  });

  describe("suelto", () => {
    beforeEach(() => {
      nav.acepta();
      captura(1);
      nav.otraVentana();
      nav.vuelve();
      t = performance.now() + 1000;
    });
    it("la vista se queda quieta, y un clic retoma el mouse sin caminar", () => {
      libre(500, 300);
      libre(700, 300);
      captura(50);
      captura(50);
      expect(hace.gira).not.toHaveBeenCalled();
      expect(canvas.style.cursor).toBe("pointer");
      clic();
      expect(hace.toca).not.toHaveBeenCalled();
      nav.acepta();
      expect(modo()).toBe("capturado");
    });
    it("la vista tampoco salta al retomarlo", () => {
      clic();
      nav.acepta();
      captura(150);
      expect(hace.gira).not.toHaveBeenCalled();
      captura(8);
      expect(rumbo).toBeCloseTo(-8 * MOUSE.porPixel);
    });
    it("el segundo clic de un doble clic no hace caminar", () => {
      clic();
      nav.acepta();
      t = performance.now() + 100;
      clic();
      expect(hace.toca).not.toHaveBeenCalled();
      t = performance.now() + 1000;
      clic();
      expect(hace.toca).toHaveBeenCalledTimes(1);
    });
  });

  describe("sin captura", () => {
    beforeEach(async () => {
      await nav.rechaza();
      vi.advanceTimersByTime(ESPERA);
      await nav.rechaza();
      expect(useMouse.getState()).toMatchObject({ modo: "libre", negado: true });
      t = performance.now() + 1000;
    });
    it("la mirada sigue al puntero desde donde está, sin saltar al entrar ni al volver", () => {
      libre(500, 300);
      expect(hace.gira).not.toHaveBeenCalled();
      libre(520, 300);
      expect(rumbo).toBeCloseTo(-20 * MOUSE.porPixel);
      visor.dispatchEvent(deMouse("pointerleave"));
      libre(200, 100);
      expect(rumbo).toBeCloseTo(-20 * MOUSE.porPixel);
      libre(200, 90);
      expect(inclinacion).toBeGreaterThan(0);
    });
    it("pegado a un costado sigue girando, y al salir o ir a un botón, espera", () => {
      libre(500, 300);
      expect(hace.borde).toHaveBeenLastCalledWith(0);
      libre(995, 300);
      expect(hace.borde.mock.lastCall![0]).toBeGreaterThan(0.8);
      libre(995, 20, boton);
      expect(hace.borde).toHaveBeenLastCalledWith(0);
      libre(3, 300);
      expect(hace.borde.mock.lastCall![0]).toBeLessThan(-0.8);
      visor.dispatchEvent(deMouse("pointerleave"));
      expect(hace.borde).toHaveBeenLastCalledWith(0);
    });
    it("al cambiar de ventana deja de girar", () => {
      libre(500, 300);
      libre(995, 300);
      nav.otraVentana();
      expect(hace.borde).toHaveBeenLastCalledWith(0);
    });
    it("un clic actúa donde está el puntero, y vuelve a probar la captura", () => {
      libre(750, 450);
      clic({ x: 850, y: 500 });
      expect(hace.toca).toHaveBeenCalledExactlyOnceWith(0.5, -0.5);
      expect(nav.pedido).toHaveBeenCalledTimes(3);
      nav.acepta();
      expect(modo()).toBe("capturado");
    });
    it("el cursor avisa cuándo hay una puerta", () => {
      hace.hayAbertura.mockReturnValueOnce(true);
      libre(500, 300);
      expect(canvas.style.cursor).toBe("pointer");
      libre(501, 300);
      expect(canvas.style.cursor).toBe("default");
    });
    it("usar un botón del visor no la corta; irse a otra parte de la página, sí", () => {
      visor.focus();
      boton.focus();
      expect(modo()).toBe("libre");
      afuera.focus();
      expect(modo()).toBe("suelto");
    });
  });

  it("el dedo no mueve la vista por acá: lo atiende el paseo", async () => {
    await nav.rechaza();
    for (const x of [500, 560])
      canvas.dispatchEvent(deMouse("pointermove", { x, y: 300, pointerType: "touch" }));
    canvas.dispatchEvent(deMouse("pointerdown", { pointerType: "touch" }));
    canvas.dispatchEvent(deMouse("click"));
    expect(hace.gira).not.toHaveBeenCalled();
    expect(hace.toca).not.toHaveBeenCalled();
  });
});

it("después de varios paseos quedan escuchando los mismos que al principio", () => {
  const cuenta = oyentes({ canvas, visor, ventana: window, documento: document }),
    nada = () => {},
    paseos = (n: number) => {
      for (let i = 0; i < n; i++) {
        caminar(true);
        const dejar = mirarConMouse(canvas, visor, {
          gira: nada,
          inclinacion: () => 0,
          borde: nada,
          toca: nada,
          hayAbertura: () => false,
          avanza: nada,
        });
        nav.acepta();
        expect(Object.values(cuenta.ahora()).reduce((a, b) => a + b, 0)).toBe(8);
        caminar(false);
        dejar();
      }
    };
  canvas.style.cursor = "grab";
  paseos(4);
  expect(cuenta.ahora()).toEqual({ canvas: 0, visor: 0, ventana: 0 });
  expect(canvas.style.cursor).toBe("grab");
  cuenta.quitar();
});

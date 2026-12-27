import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalisisCasa } from "@/config/fotosCasa";
import type { FotoLista } from "@/lib/fotos";
import { firmaDeFotos, mallaAlLado, useFotosCasa } from "./useFotosCasa";

const api = vi.hoisted(() => ({
  serviciosDeFotos: vi.fn(),
  analizarCasa: vi.fn(),
  crearMalla: vi.fn(),
  consultarMalla: vi.fn(),
  descargarMalla: vi.fn(),
  eliminarMalla: vi.fn(),
}));
vi.mock("@/lib/casaDesdeFotos.functions", () => api);

const foto = (id: string, vista: FotoLista["vista"]): FotoLista => ({
  id,
  vista,
  nombre: `${id}.jpg`,
  huella: id,
  blob: new Blob(["x"]),
  url: `blob:${id}`,
});
const estado = () => useFotosCasa.getState();
const inicial = useFotosCasa.getInitialState();
const glb = (texto: string) => ({
  ok: true,
  blob: async () => ({
    size: texto.length,
    slice: (desde: number, hasta: number) => ({
      arrayBuffer: async () => new TextEncoder().encode(texto.slice(desde, hasta)).buffer,
    }),
  }),
});
const avance = (fase: string, progreso = 0) => ({
  ok: true,
  estado: { fase, progreso, adelante: 0, esperar: 2 },
});

beforeEach(() => {
  vi.useFakeTimers();
  useFotosCasa.setState({ ...inicial, fotos: [foto("a", "derecha"), foto("b", "frente")] }, true);
});
afterEach(() => {
  estado().cancelarMalla();
  vi.useRealTimers();
  for (const f of Object.values(api)) f.mockReset();
});

describe("análisis", () => {
  const analisis = {
    aberturas: [{ tipo: "ventana" }, { tipo: "puerta" }],
  } as unknown as AnalisisCasa;
  it("guarda el resultado y recuerda con qué fotos se hizo", async () => {
    api.analizarCasa.mockResolvedValue({ ok: true, analisis });
    await estado().analizar();
    expect(estado()).toMatchObject({
      fase: "listo",
      analisis,
      analizadas: firmaDeFotos(estado().fotos),
    });
    estado().ponerVista("a", "fondo");
    expect(estado().analizadas).not.toBe(firmaDeFotos(estado().fotos));
    estado().ponerAbertura(0, null);
    expect(estado().analisis?.aberturas).toHaveLength(1);
  });
  it("un error deja las fotos y permite volver a probar", async () => {
    api.analizarCasa
      .mockResolvedValueOnce({ ok: false, error: "ocupado" })
      .mockRejectedValueOnce(new Error("sin red"));
    await estado().analizar();
    expect(estado()).toMatchObject({ fase: "error", error: "ocupado" });
    await estado().analizar();
    expect(estado()).toMatchObject({ fase: "error", error: "conexion" });
    expect(estado().fotos).toHaveLength(2);
  });
  it("lo que llega después de cancelar no se usa", async () => {
    let responder = (_: unknown) => {};
    api.analizarCasa.mockReturnValue(new Promise((ok) => (responder = ok)));
    const pedido = estado().analizar();
    estado().cancelarAnalisis();
    responder({ ok: true, analisis });
    await pedido;
    expect(estado()).toMatchObject({ fase: "inicio", analisis: null });
    expect(api.analizarCasa.mock.calls[0]![0].signal.aborted).toBe(true);
  });
});

describe("malla", () => {
  beforeEach(() => {
    api.crearMalla.mockResolvedValue({ ok: true, ficha: "t.f" });
    api.eliminarMalla.mockResolvedValue({ ok: true, borrada: true });
  });
  it("manda el frente primero, sigue el avance, baja el modelo y pide borrarlo", async () => {
    api.consultarMalla
      .mockResolvedValueOnce(avance("generando", 40))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(avance("lista", 100));
    api.descargarMalla.mockResolvedValue(glb("glTF---"));
    const fin = estado().generarMalla();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(api.crearMalla.mock.calls[0]![0].data.getAll("vista")).toEqual(["frente", "derecha"]);
    expect(estado().malla).toMatchObject({ fase: "generando", progreso: 40 });
    // Una consulta perdida no tira abajo el trabajo.
    await vi.advanceTimersByTimeAsync(4_000);
    await fin;
    expect(estado().malla.fase).toBe("lista");
    expect(mallaAlLado(estado())).toBe(1);
    expect(api.eliminarMalla).toHaveBeenCalledWith({ data: { ficha: "t.f" } });
  });
  it("no abre algo que no es un GLB", async () => {
    api.consultarMalla.mockResolvedValue(avance("lista", 100));
    api.descargarMalla.mockResolvedValue(glb("<html>"));
    const fin = estado().generarMalla();
    await vi.advanceTimersByTimeAsync(4_000);
    await fin;
    expect(estado().malla).toMatchObject({ fase: "error", error: "archivo", archivo: null });
  });
  it("si se cancela ya empezada, lo dice e insiste en borrarla hasta que se pueda", async () => {
    api.consultarMalla.mockResolvedValue(avance("generando", 10));
    api.eliminarMalla.mockResolvedValueOnce({ ok: true, borrada: false });
    const fin = estado().generarMalla();
    await vi.advanceTimersByTimeAsync(4_000);
    estado().cancelarMalla();
    await fin;
    expect(estado().malla).toMatchObject({
      fase: "inicio",
      aviso: expect.stringContaining("se cobra igual"),
    });
    expect(api.eliminarMalla).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(api.eliminarMalla).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(api.eliminarMalla).toHaveBeenCalledTimes(2);
  });
});

// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITES_FOTOS, type CodigoDeError } from "@/config/fotosCasa";
import {
  FallaDeFotos,
  analizarFotos,
  bajarMalla,
  borrarMalla,
  estadoDeMalla,
  leerPedido,
  limitarUso,
  pedirMalla,
  serviciosActivos,
  type FotoRecibida,
} from "./casaDesdeFotos.server";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1]);
const CLAVE = "clave-de-prueba-que-no-debe-salir";
const foto = (vista: FotoRecibida["vista"] = "frente"): FotoRecibida => ({
  vista,
  tipo: "image/jpeg",
  bytes: JPG,
});
const formulario = (n: number, datos: unknown = {}, bytes: Uint8Array<ArrayBuffer> = JPG) => {
  const f = new FormData();
  for (let i = 0; i < n; i++) {
    f.append("foto", new Blob([bytes]), "x.jpg");
    f.append("vista", i ? "otra" : "frente");
  }
  f.append("datos", typeof datos === "string" ? datos : JSON.stringify(datos));
  return f;
};
const falla = async (p: Promise<unknown>): Promise<CodigoDeError> => {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(FallaDeFotos);
  return (e as FallaDeFotos).codigo;
};
const json = (cuerpo: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

const red = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubGlobal("fetch", red);
  vi.stubEnv("MESHY_API_KEY", CLAVE);
  vi.stubEnv("LOVABLE_API_KEY", CLAVE);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  red.mockReset();
  rpc.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("lo que llega del navegador se vuelve a validar", () => {
  it("acepta fotos y datos correctos", async () => {
    const { fotos, datos } = await leerPedido(formulario(2, { ancho: 8.5, plantas: 1 }));
    expect(fotos.map((f) => [f.vista, f.tipo])).toEqual([
      ["frente", "image/jpeg"],
      ["otra", "image/jpeg"],
    ]);
    expect(datos).toMatchObject({ ancho: 8.5, plantas: 1 });
  });
  it.each([
    ["sin fotos", formulario(0)],
    ["demasiadas", formulario(LIMITES_FOTOS.cantidad + 1)],
    ["otro formato", formulario(1, {}, new TextEncoder().encode("<svg onload=alert(1)>   "))],
    ["una foto muy pesada", formulario(1, {}, new Uint8Array(LIMITES_FOTOS.enviada + 1))],
    ["datos ilegibles", formulario(1, "{")],
    ["una medida imposible", formulario(1, { ancho: 900 })],
  ])("rechaza %s", async (_, f) => expect(await falla(leerPedido(f))).toBe("fotos"));
});

describe("límite de uso", () => {
  const pedido = new Request("https://sitio.test/", {
    headers: { "cf-connecting-ip": "203.0.113.7" },
  });
  beforeEach(() => vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "x"));
  it("cuenta por conexión y por sitio, sin mandar la dirección", async () => {
    rpc.mockResolvedValue({ data: 1, error: null });
    await limitarUso("analisis", pedido);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("203.0.113.7");
  });
  it("corta a quien se pasa, al sitio que llega a su tope y también si no se puede contar", async () => {
    rpc.mockResolvedValueOnce({ data: 9, error: null });
    expect(await falla(limitarUso("analisis", pedido))).toBe("limite");
    vi.stubEnv("FOTOS_MALLAS_POR_HORA", "2");
    rpc
      .mockResolvedValueOnce({ data: 1, error: null })
      .mockResolvedValueOnce({ data: 3, error: null });
    expect(await falla(limitarUso("malla", pedido))).toBe("ocupado");
    rpc.mockResolvedValueOnce({ data: null, error: { message: "sin base" } });
    expect(await falla(limitarUso("malla", pedido))).toBe("servicio");
  });
});

describe("análisis", () => {
  const pedir = () =>
    analizarFotos([foto(), foto("interior")], { ancho: 8 }, new AbortController().signal);
  const responde = (texto: string) =>
    json({
      id: "r",
      output: [{ type: "message", content: [{ type: "output_text", text: texto }] }],
    });
  it("sin clave no llama a nadie", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "");
    expect(serviciosActivos().analisis).toBe(false);
    expect(await falla(pedir())).toBe("sin-configurar");
    expect(red).not.toHaveBeenCalled();
  });
  it("manda cada foto con su vista, los datos y el contrato estricto", async () => {
    red.mockResolvedValueOnce(responde("esto no es json"));
    expect(await falla(pedir())).toBe("servicio");
    const [, init] = red.mock.calls[0]!,
      cuerpo = String(init?.body);
    expect(cuerpo.match(/"input_image"/g)).toHaveLength(2);
    expect(cuerpo).toContain("Vista indicada: Interior");
    expect(cuerpo).toContain("Ancho del frente: 8 m");
    expect(cuerpo).toContain('"strict":true');
  });
  it("no acepta una respuesta fuera del contrato", async () => {
    red.mockResolvedValueOnce(responde('{"esCasa":true}'));
    expect(await falla(pedir())).toBe("servicio");
  });
  it.each([
    [402, "creditos"],
    [400, "rechazada"],
  ] as const)("traduce el error %i", async (status, codigo) => {
    red.mockImplementation(async () => json({ error: { message: "x", type: "x" } }, status));
    expect(await falla(pedir())).toBe(codigo);
  });
});

describe("malla", () => {
  const ID = "018a210d-8ba4-705c-b111-1f1776f7f578";
  const crear = async () => {
    red.mockResolvedValueOnce(json({ id: ID }, 202));
    return pedirMalla([foto(), foto("derecha")]);
  };
  it("pide con el frente primero y devuelve una ficha firmada, sin la clave", async () => {
    const ficha = await crear(),
      [url, init] = red.mock.calls[0]!,
      cuerpo = JSON.parse(String(init?.body));
    expect(url).toBe("https://api.meshy.ai/openapi/v2/multi-image-to-3d");
    expect(cuerpo.image_urls).toHaveLength(2);
    expect(cuerpo.image_urls[0]).toMatch(/^data:image\/jpeg;base64,/);
    expect(ficha.startsWith(`${ID}.`)).toBe(true);
    expect(ficha).not.toContain(CLAVE);
    expect(await falla(pedirMalla([foto("derecha")]))).toBe("fotos");
  });
  it("no deja consultar ni borrar tareas con una ficha inventada", async () => {
    for (const mala of [ID, `${ID}.0000`, "../otra.0000", ""]) {
      expect(await falla(estadoDeMalla(mala))).toBe("vencida");
      expect(await falla(bajarMalla(mala))).toBe("vencida");
    }
    expect(red).not.toHaveBeenCalled();
  });
  it("sigue el avance que informa el servicio", async () => {
    const ficha = await crear();
    red.mockResolvedValueOnce(
      json({ status: "PENDING", preceding_tasks: 2 }, 200, { "retry-after": "9" }),
    );
    expect(await estadoDeMalla(ficha)).toEqual({
      fase: "en-cola",
      progreso: 0,
      adelante: 2,
      esperar: 9,
    });
    red.mockResolvedValueOnce(json({ status: "IN_PROGRESS", progress: 41.6 }));
    expect(await estadoDeMalla(ficha)).toMatchObject({ fase: "generando", progreso: 42 });
    red.mockResolvedValueOnce(json({ status: "FAILED", task_error: { code: "x" } }));
    expect(await falla(estadoDeMalla(ficha))).toBe("servicio");
  });
  it("baja el GLB sin mostrar el enlace del proveedor", async () => {
    const ficha = await crear();
    red
      .mockResolvedValueOnce(
        json({
          status: "SUCCEEDED",
          output: { model_urls: { glb: "https://assets.test/m.glb?firma=1" } },
        }),
      )
      .mockResolvedValueOnce(new Response("glTF...", { headers: { "content-length": "7" } }));
    const res = await bajarMalla(ficha);
    expect(await res.text()).toBe("glTF...");
    expect(JSON.stringify([...res.headers])).not.toContain("assets.test");
    // Al archivo firmado no se le manda la clave de la cuenta.
    expect(JSON.stringify(red.mock.calls.at(-1)?.[1] ?? {})).not.toContain(CLAVE);
  });
  it("distingue borrada de «todavía no se puede»", async () => {
    const ficha = await crear();
    red.mockResolvedValueOnce(json({}, 409));
    expect(await borrarMalla(ficha)).toBe(false);
    red.mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await borrarMalla(ficha)).toBe(true);
    red.mockResolvedValueOnce(json({}, 404));
    expect(await borrarMalla(ficha)).toBe(true);
  });
  it.each([
    [401, "servicio"],
    [402, "creditos"],
    [429, "ocupado"],
    [500, "servicio"],
  ] as const)("traduce el error %i", async (status, codigo) => {
    red.mockResolvedValueOnce(json({ code: "x" }, status));
    expect(await falla(pedirMalla([foto()]))).toBe(codigo);
  });
});

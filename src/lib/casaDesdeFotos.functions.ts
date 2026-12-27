import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import {
  FOTOS_POR_MALLA,
  type AnalisisCasa,
  type EstadoDeMalla,
  type Respuesta,
} from "@/config/fotosCasa";

/**
 * Puntos de entrada de «Desde fotos». Todo lo que toca claves o servicios externos está en `casaDesdeFotos.server.ts`, que se
 * importa adentro de cada función para que no llegue al navegador.
 */
const servidor = () => import("./casaDesdeFotos.server");

async function responder<T extends object>(hacer: () => Promise<T>): Promise<Respuesta<T>> {
  try {
    return { ok: true, ...(await hacer()) };
  } catch (e) {
    const { FallaDeFotos } = await servidor();
    if (e instanceof FallaDeFotos) return { ok: false, error: e.codigo };
    console.error("fotos: error inesperado", e instanceof Error ? e.name : "");
    return { ok: false, error: "servicio" };
  }
}

const formulario = (d: unknown) => {
  if (!(d instanceof FormData)) throw new Error("Se esperaba un formulario");
  return d;
};
const Ficha = z.object({ ficha: z.string().max(160) });

/** Qué servicios tienen su clave puesta. No dice nada de las claves. */
export const serviciosDeFotos = createServerFn({ method: "GET" }).handler(async () =>
  (await servidor()).serviciosActivos(),
);

export const analizarCasa = createServerFn({ method: "POST" })
  .validator(formulario)
  .handler(({ data }): Promise<Respuesta<{ analisis: AnalisisCasa }>> =>
    responder(async () => {
      const s = await servidor();
      if (!s.serviciosActivos().analisis) throw new s.FallaDeFotos("sin-configurar");
      const { fotos, datos } = await s.leerPedido(data),
        request = getRequest();
      await s.limitarUso("analisis", request);
      return { analisis: await s.analizarFotos(fotos, datos, request.signal) };
    }),
  );

export const crearMalla = createServerFn({ method: "POST" })
  .validator(formulario)
  .handler(({ data }): Promise<Respuesta<{ ficha: string }>> =>
    responder(async () => {
      const s = await servidor();
      if (!s.serviciosActivos().malla) throw new s.FallaDeFotos("sin-configurar");
      const { fotos } = await s.leerPedido(data, FOTOS_POR_MALLA);
      await s.limitarUso("malla", getRequest());
      return { ficha: await s.pedirMalla(fotos) };
    }),
  );

export const consultarMalla = createServerFn({ method: "POST" })
  .validator((d: unknown) => Ficha.parse(d))
  .handler(({ data }): Promise<Respuesta<{ estado: EstadoDeMalla }>> =>
    responder(async () => ({ estado: await (await servidor()).estadoDeMalla(data.ficha) })),
  );

/** Devuelve el GLB tal cual o, si algo falla, el mismo JSON de error que las demás. */
export const descargarMalla = createServerFn({ method: "POST" })
  .validator((d: unknown) => Ficha.parse(d))
  .handler(async ({ data }): Promise<Response> => {
    const r = await responder(async () => ({
      res: await (await servidor()).bajarMalla(data.ficha),
    }));
    return r.ok ? r.res : Response.json(r, { status: 502 });
  });

export const eliminarMalla = createServerFn({ method: "POST" })
  .validator((d: unknown) => Ficha.parse(d))
  .handler(({ data }): Promise<Respuesta<{ borrada: boolean }>> =>
    responder(async () => ({ borrada: await (await servidor()).borrarMalla(data.ficha) })),
  );

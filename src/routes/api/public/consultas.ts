import { createFileRoute } from "@tanstack/react-router";
import { notifyOwner } from "@lovable.dev/email-js";
import { z } from "zod/v4";

import { apiError, apiHandlers, apiPost } from "@/lib/api-route";

// Consultas por hora que acepta una misma conexión antes de responder 429.
const MAX_PER_HOUR = 5;

const ORIGENES = ["contacto", "cotizacion", "servicio", "obra", "diseno"] as const;

async function hashIp(request: Request): Promise<string> {
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconocida";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`sch-consultas:${ip}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export const Route = createFileRoute("/api/public/consultas")({
  server: {
    handlers: apiHandlers(
      // Formulario sin cuenta: valida la entrada, limita por conexión y avisa solo al dueño del proyecto.
      apiPost({
        name: "enviarConsulta",
        public: true,
        input: z.object({
          nombre: z.string().trim().min(2).max(100),
          telefono: z
            .string()
            .trim()
            .max(25)
            .regex(/^\+?[\d\s().-]+$/)
            .refine((v) => v.replace(/\D/g, "").length >= 7),
          tipo: z.string().trim().min(2).max(60),
          ubicacion: z.string().trim().min(2).max(150),
          descripcion: z.string().trim().max(1000).optional(),
          origen: z.enum(ORIGENES).optional(),
          detalle: z.string().trim().max(2000).optional(),
          // Campo oculto: una persona lo deja vacío.
          trampa: z.string().max(200).optional(),
        }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, request }) => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: intentos, error: limitError } = await supabaseAdmin.rpc("registrar_intento_consulta", { p_ip_hash: await hashIp(request) });
          if (limitError) throw limitError;
          if ((intentos ?? 0) > MAX_PER_HOUR) throw apiError(429, "Demasiadas consultas. Probá más tarde.");

          const id = crypto.randomUUID();
          const row = {
            id,
            nombre: input.nombre,
            telefono: input.telefono,
            tipo: input.tipo,
            ubicacion: input.ubicacion,
            descripcion: input.descripcion ?? "",
            origen: input.origen ?? "contacto",
            detalle: input.detalle ?? "",
          };
          const { error } = await supabaseAdmin.from("consultas").insert(row);
          if (error) throw error;
          if (input.trampa) return { ok: true };

          const text = [
            `Nombre: ${row.nombre}`,
            `Teléfono: ${row.telefono}`,
            `Tipo de proyecto: ${row.tipo}`,
            `Ubicación de la obra: ${row.ubicacion}`,
            row.descripcion ? `\nDescripción:\n${row.descripcion}` : "",
            row.detalle ? `\nDetalle enviado desde la app:\n${row.detalle}` : "",
          ]
            .filter(Boolean)
            .join("\n");
          const result = await notifyOwner(
            { subject: "Nueva consulta desde la app de SCH Construcciones", text },
            { apiKey: process.env["LOVABLE_API_KEY"], idempotencyKey: `consulta-${id}` },
          );
          console.log("owner notification", JSON.stringify(result));
          return { ok: true };
        },
      }),
    ),
  },
});

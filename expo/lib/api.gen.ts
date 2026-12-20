// lovable-skill: expo-backend-api@14. Generated from src/routes/api/public/ by `bun run gen:api`; do not edit.
import { api, setTokenProvider } from "./lovable-api";
import { getAccessToken } from "./api-auth";

export { ApiError } from "./lovable-api";

setTokenProvider(getAccessToken);

export interface EnviarConsultaInput {
  nombre: string;
  telefono: string;
  tipo: string;
  ubicacion: string;
  descripcion?: string;
  origen?: "contacto" | "cotizacion" | "servicio" | "obra" | "diseno";
  detalle?: string;
  trampa?: string;
}
export interface EnviarConsultaOutput {
  ok: boolean;
}
export function enviarConsulta(input: EnviarConsultaInput): Promise<EnviarConsultaOutput> {
  return api.post<EnviarConsultaOutput>(`/api/public/consultas`, input);
}

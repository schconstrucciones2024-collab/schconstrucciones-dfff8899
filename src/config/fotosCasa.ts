/**
 * «Desde fotos»: qué se puede subir, qué datos se pueden aportar y qué responde la IA. Lo comparten el navegador y el servidor
 * (sin three, sin el estado del diseñador y sin claves). El recorrido completo está explicado en docs/casa-desde-fotos.md.
 */
import { z } from "zod";

/* ─────────────────────────── Fotos ─────────────────────────── */

export const VISTAS = ["frente", "derecha", "fondo", "izquierda", "interior", "otra"] as const;
export type Vista = (typeof VISTAS)[number];
/** Los cuatro lados de la casa. Izquierda y derecha son siempre las de quien mira la casa de frente, desde la calle. */
export const FACHADAS = ["frente", "derecha", "fondo", "izquierda"] as const;
export type Fachada = (typeof FACHADAS)[number];
export const esFachada = (v: string): v is Fachada => (FACHADAS as readonly string[]).includes(v);

export const NOMBRE_VISTA: Record<Vista, string> = {
  frente: "Frente",
  derecha: "Lateral derecho",
  fondo: "Fondo",
  izquierda: "Lateral izquierdo",
  interior: "Interior",
  otra: "Otra vista",
};

export const TIPOS_DE_FOTO = ["image/jpeg", "image/png", "image/webp"] as const;
export type TipoDeFoto = (typeof TIPOS_DE_FOTO)[number];

export const LIMITES_FOTOS = {
  /** Fotos por casa. */
  cantidad: 8,
  /** Peso del archivo original (bytes). */
  original: 20 * 1024 * 1024,
  /** Lado menor de la foto (px): con menos no se distinguen las aberturas. */
  ladoMinimo: 400,
  /** Antes de salir del equipo la foto se achica a este lado mayor (px) y se vuelve a guardar en JPG, sin los datos de la cámara. */
  ladoEnviado: 1600,
  /** Lo que acepta el servidor por foto y por pedido (bytes). */
  enviada: 4 * 1024 * 1024,
  pedido: 16 * 1024 * 1024,
} as const;

/** Fotos que acepta el generador de mallas por pedido. */
export const FOTOS_POR_MALLA = 4;

/** El tipo real de una imagen según sus primeros bytes (el nombre y el tipo declarado se pueden equivocar). */
export function tipoPorBytes(b: Uint8Array): TipoDeFoto | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  const texto = (de: number) => String.fromCharCode(...b.slice(de, de + 4));
  if (texto(0) === "RIFF" && texto(8) === "WEBP") return "image/webp";
  return null;
}

/** La vista que se propone para una foto nueva: la primera fachada que falta y, con las cuatro, interior. */
export const vistaSugerida = (usadas: readonly Vista[]): Vista =>
  FACHADAS.find((v) => !usadas.includes(v)) ?? "interior";

/**
 * Las fotos que sirven para la malla: una por fachada, con el frente primero, como las pide el servicio. Devuelve los índices.
 * Sin una foto del frente no hay malla.
 */
export function fotosParaMalla(vistas: readonly Vista[]): number[] {
  const elegidas = FACHADAS.map((f) => vistas.indexOf(f)).filter((i) => i >= 0);
  return vistas.includes("frente") ? elegidas.slice(0, FOTOS_POR_MALLA) : [];
}

/* ─────────────────────────── Datos que aporta la persona ─────────────────────────── */

export const TIPOS_DE_TECHO = ["una", "dos", "cuatro", "plano"] as const;
export type TipoDeTecho = (typeof TIPOS_DE_TECHO)[number];
export const NOMBRE_TECHO: Record<TipoDeTecho, string> = {
  una: "Una caída",
  dos: "Dos aguas",
  cuatro: "Cuatro aguas",
  plano: "Plano",
};

const opcional = (min: number, max: number) => z.number().finite().min(min).max(max).optional();
export const datosSchema = z.object({
  /** Medidas exteriores (m). */
  ancho: opcional(2, 60),
  fondo: opcional(2, 60),
  /** Superficie total, sumando las plantas (m²). */
  superficie: opcional(10, 500),
  /** Alto de la puerta de entrada (m): da la escala cuando no se sabe otra medida. */
  puerta: opcional(1.6, 3.5),
  plantas: z.number().int().min(1).max(3).optional(),
  techo: z.enum(TIPOS_DE_TECHO).optional(),
  pendiente: opcional(5, 40),
  dormitorios: z.number().int().min(1).max(6).optional(),
  banos: z.number().int().min(1).max(4).optional(),
  notas: z.string().trim().max(500).optional(),
});
export type DatosCasa = z.infer<typeof datosSchema>;

/* ─────────────────────────── Lo que responde el análisis ─────────────────────────── */

export const CONFIANZAS = ["alta", "media", "baja"] as const;
export type Confianza = (typeof CONFIANZAS)[number];
export const TIPOS_DE_ABERTURA = ["puerta", "ventana", "ventanal", "ventana-apaisada"] as const;
export const MATERIALES = ["siding", "madera", "revoque", "ladrillo", "hormigon", "otro"] as const;
export const ESQUINAS = [
  "ninguna",
  "frente-izquierda",
  "frente-derecha",
  "fondo-izquierda",
  "fondo-derecha",
] as const;

const confianza = z.enum(CONFIANZAS);
const texto = z.string().transform((t) => t.trim().slice(0, 400));
const entre = (min: number, max: number) =>
  z
    .number()
    .finite()
    .transform((v) => Math.min(max, Math.max(min, v)));
const medida = z.object({ metros: entre(1, 80), confianza, base: texto });

/** Una abertura detectada. `posicion`: 0 es el extremo izquierdo de la fachada y 1 el derecho, mirándola desde afuera. */
export const aberturaSchema = z.object({
  fachada: z.enum(FACHADAS),
  planta: z
    .number()
    .int()
    .transform((v) => Math.min(2, Math.max(0, v))),
  tipo: z.enum(TIPOS_DE_ABERTURA),
  posicion: entre(0, 1),
  ancho: entre(0.2, 12),
  alto: entre(0.2, 6),
  confianza,
});
export type AberturaVista = z.infer<typeof aberturaSchema>;

/** Se valida todo lo que llega del modelo: nada de lo que responde se usa sin pasar por acá. */
export const analisisSchema = z.object({
  esCasa: z.boolean(),
  resumen: texto,
  fotos: z
    .array(
      z.object({
        numero: z.number().int(),
        vista: z.enum(VISTAS),
        calidad: z.enum(["buena", "regular", "mala"]),
        nota: texto,
      }),
    )
    .max(20),
  huella: z.object({
    forma: z.enum(["rectangular", "L", "otra"]),
    esquinaVacia: z.enum(ESQUINAS),
    vacioAncho: entre(0, 1),
    vacioFondo: entre(0, 1),
    confianza,
  }),
  ancho: medida,
  fondo: medida,
  plantas: z.object({ cantidad: z.number().int(), confianza }),
  techo: z.object({
    tipo: z.enum(TIPOS_DE_TECHO),
    cumbrera: z.enum(["paralela", "perpendicular"]),
    ladoAlto: z.enum(FACHADAS),
    pendiente: entre(0, 75),
    alero: entre(0, 3),
    confianza,
  }),
  exterior: z.object({
    material: z.enum(MATERIALES),
    color: z.string(),
    confianza,
  }),
  base: z.object({
    tipo: z.enum(["pilotes", "platea", "no-se-ve"]),
    altura: entre(0, 4),
    confianza,
  }),
  aberturas: z.array(aberturaSchema).max(80),
  interior: z.object({
    dormitorios: z.number().int().min(0),
    banos: z.number().int().min(0),
    confianza,
  }),
  deck: z.object({ hay: z.boolean(), techado: z.boolean(), profundidad: entre(0, 12) }),
  otros: z.array(texto).max(20),
  noSeVe: z.array(texto).max(20),
  sugerencias: z.array(texto).max(12),
});
export type AnalisisCasa = z.infer<typeof analisisSchema>;

/** El mismo contrato en JSON Schema, para la salida estructurada del modelo (modo estricto: todo obligatorio, nada de más). */
const objeto = (properties: Record<string, unknown>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
const opcion = (valores: readonly string[], description?: string) => ({
  type: "string",
  enum: [...valores],
  ...(description ? { description } : {}),
});
const numero = (description: string) => ({ type: "number", description });
const entero = (description: string) => ({ type: "integer", description });
const cadena = (description: string) => ({ type: "string", description });
const lista = (items: unknown, description: string) => ({ type: "array", items, description });
const jsonMedida = (que: string) =>
  objeto({
    metros: numero(`${que}, en metros`),
    confianza: opcion(CONFIANZAS),
    base: cadena("En qué te apoyaste para la medida (una puerta, un dato de la persona…)"),
  });

export const ANALISIS_JSON_SCHEMA = objeto({
  esCasa: { type: "boolean", description: "false si las fotos no muestran una casa o edificación" },
  resumen: cadena("Qué casa se ve, en una o dos frases"),
  fotos: lista(
    objeto({
      numero: entero("Número de foto, empezando por 1"),
      vista: opcion(VISTAS, "Lo que la foto muestra de verdad, aunque la etiqueta diga otra cosa"),
      calidad: opcion(["buena", "regular", "mala"]),
      nota: cadena("Qué aporta la foto o qué problema tiene"),
    }),
    "Una entrada por foto",
  ),
  huella: objeto({
    forma: opcion(["rectangular", "L", "otra"]),
    esquinaVacia: opcion(ESQUINAS, "Solo en L: qué esquina del rectángulo queda sin construir"),
    vacioAncho: numero("Solo en L: parte del ancho que ocupa el vacío, de 0 a 1"),
    vacioFondo: numero("Solo en L: parte del fondo que ocupa el vacío, de 0 a 1"),
    confianza: opcion(CONFIANZAS),
  }),
  ancho: jsonMedida("Ancho exterior del frente"),
  fondo: jsonMedida("Fondo exterior, de la fachada del frente a la de atrás"),
  plantas: objeto({ cantidad: entero("Plantas habitables"), confianza: opcion(CONFIANZAS) }),
  techo: objeto({
    tipo: opcion(TIPOS_DE_TECHO),
    cumbrera: opcion(
      ["paralela", "perpendicular"],
      "Respecto de la fachada del frente. Si el triángulo del techo se ve de frente, es perpendicular",
    ),
    ladoAlto: opcion(FACHADAS, "En una sola caída, el lado más alto"),
    pendiente: numero("Grados respecto de la horizontal"),
    alero: numero("Cuánto sobresale el alero, en metros"),
    confianza: opcion(CONFIANZAS),
  }),
  exterior: objeto({
    material: opcion(MATERIALES),
    color: cadena("Color principal de las paredes en hexadecimal, corrigiendo la luz de la foto"),
    confianza: opcion(CONFIANZAS),
  }),
  base: objeto({
    tipo: opcion(["pilotes", "platea", "no-se-ve"]),
    altura: numero("Del terreno al piso de la planta baja, en metros"),
    confianza: opcion(CONFIANZAS),
  }),
  aberturas: lista(
    objeto({
      fachada: opcion(FACHADAS),
      planta: entero("0 es la planta baja"),
      tipo: opcion(
        TIPOS_DE_ABERTURA,
        "ventanal: vidrio hasta el piso; ventana-apaisada: baja y ancha",
      ),
      posicion: numero(
        "Centro de la abertura: 0 es el extremo izquierdo de esa fachada y 1 el derecho, mirándola desde afuera",
      ),
      ancho: numero("Metros"),
      alto: numero("Metros"),
      confianza: opcion(CONFIANZAS),
    }),
    "Solo aberturas exteriores que se ven en alguna foto, cada una una sola vez",
  ),
  interior: objeto({
    dormitorios: entero("0 si no se puede saber"),
    banos: entero("0 si no se puede saber"),
    confianza: opcion(CONFIANZAS),
  }),
  deck: objeto({
    hay: { type: "boolean" },
    techado: { type: "boolean" },
    profundidad: numero("Metros hacia afuera; 0 si no hay"),
  }),
  otros: lista(cadena("Elemento"), "Otros elementos visibles: chimenea, balcón, garaje, columnas"),
  noSeVe: lista(
    cadena("Detalle"),
    "Detalles tapados o fuera de cuadro. Sin nombrar fachadas enteras ni el interior: eso ya lo informa el sitio",
  ),
  sugerencias: lista(
    cadena("Foto o medida"),
    "Qué otra foto o medida mejoraría el modelo. Sin pedir fachadas enteras ni el ancho o el fondo: eso ya lo pide el sitio",
  ),
});

/* ─────────────────────────── Respuestas del servidor ─────────────────────────── */

export type CodigoDeError =
  | "sin-configurar"
  | "fotos"
  | "no-es-casa"
  | "limite"
  | "ocupado"
  | "creditos"
  | "rechazada"
  | "tiempo"
  | "servicio"
  | "vencida"
  | "conexion"
  | "archivo";

/** Qué pasó y cómo seguir. `reintentar`: volver a probar igual puede funcionar. */
export const ERRORES: Record<CodigoDeError, { texto: string; reintentar: boolean }> = {
  "sin-configurar": {
    texto:
      "La generación desde fotos todavía no está activada en este sitio. No se envió ninguna foto.",
    reintentar: false,
  },
  fotos: {
    texto: "Alguna de las fotos no se pudo leer. Quitala, subila de nuevo y volvé a probar.",
    reintentar: false,
  },
  "no-es-casa": {
    texto: "En las fotos no encontramos una casa. Probá con fotos donde se vea completa.",
    reintentar: false,
  },
  limite: {
    texto: "Llegaste al máximo de pruebas por hora. Volvé a intentar más tarde.",
    reintentar: false,
  },
  ocupado: {
    texto: "El servicio está ocupado. Esperá un minuto y volvé a probar.",
    reintentar: true,
  },
  creditos: {
    texto: "El servicio se quedó sin crédito por ahora. Tus fotos y datos siguen acá.",
    reintentar: false,
  },
  rechazada: {
    texto: "El servicio no aceptó estas fotos. Probá con otras, sin personas ni marcas a la vista.",
    reintentar: false,
  },
  tiempo: { texto: "Tardó más de lo esperado y lo cortamos. Volvé a probar.", reintentar: true },
  servicio: {
    texto: "El servicio de IA falló. Tus fotos y datos siguen acá: volvé a probar.",
    reintentar: true,
  },
  vencida: {
    texto: "El modelo generado ya no está disponible. Hay que generarlo de nuevo.",
    reintentar: false,
  },
  conexion: { texto: "Se cortó la conexión. Revisala y volvé a probar.", reintentar: true },
  archivo: { texto: "El modelo llegó dañado y no se pudo abrir.", reintentar: true },
};

export type Respuesta<T> = ({ ok: true } & T) | { ok: false; error: CodigoDeError };
export type EstadoDeMalla = {
  fase: "en-cola" | "generando" | "lista";
  /** De 0 a 100, tal como lo informa el servicio. */
  progreso: number;
  /** Cuántos pedidos hay adelante mientras espera. */
  adelante: number;
  /** Segundos que pide esperar antes de volver a preguntar. */
  esperar: number;
};
/** Peso máximo de la malla que se baja (bytes). */
export const MALLA_MAXIMA = 80 * 1024 * 1024;

export const CONTACT = {
  whatsapp: "https://wa.me/59895564068",
  whatsappLabel: "095 564 068",
  email: "sch.construcciones2024@gmail.com",
  instagram: "https://www.instagram.com/sch_construcciones_/",
  facebook: "https://www.facebook.com/share/1EjmoTC5N4/",
  site: "https://schconstrucciones.lovable.app",
  address: "Av. Central, Punta del Diablo, Rocha, Uruguay",
} as const;

export const PROJECT_TYPES = ["Construcción de vivienda", "Wood Frame", "Construcción tradicional", "Ampliación", "Reforma integral", "Drywall y yeso", "Pintura", "Instalación eléctrica", "Instalación sanitaria", "Mobiliario a medida"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const whatsappUrl = (message: string): string => `${CONTACT.whatsapp}?text=${encodeURIComponent(message.trim().slice(0, 1800))}`;

export type Inquiry = { nombre: string; telefono: string; tipo: ProjectType; ubicacion: string; descripcion: string };
export type InquiryErrors = Partial<Record<"nombre" | "telefono" | "ubicacion", string>>;

export function validateInquiry(input: Inquiry): InquiryErrors {
  const errors: InquiryErrors = {};
  if (input.nombre.trim().length < 2) errors.nombre = "Escribí tu nombre.";
  const digits = input.telefono.replace(/\D/g, "");
  if (digits.length < 7 || !/^\+?[\d\s().-]+$/.test(input.telefono.trim())) errors.telefono = "Ingresá un teléfono válido.";
  if (input.ubicacion.trim().length < 2) errors.ubicacion = "Decinos dónde queda la obra.";
  return errors;
}

export function inquiryMessage(input: Inquiry): string {
  const detalle = input.descripcion.trim().slice(0, 1000);
  return `Hola SCH, soy ${input.nombre.trim()}. Teléfono: ${input.telefono.trim()}. Quiero consultar por ${input.tipo.toLowerCase()}. Ubicación de la obra: ${input.ubicacion.trim()}.${detalle ? ` Detalles: ${detalle}` : ""}`;
}

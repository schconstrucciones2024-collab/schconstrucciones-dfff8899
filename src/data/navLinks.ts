/**
 * Navegación del sitio (datos puros, sin React): una sola fuente para el header, el menú móvil y el pie.
 * El orden de MAIN_NAV es el de la estructura pedida: Inicio, Nosotros, Sistemas constructivos, Servicios,
 * Proyectos, Nuestro proceso y Contacto. Las herramientas (3D, cotizador, preguntas) quedan dentro de "Servicios".
 */
export type NavLink = { label: string; id: string };
/** Una herramienta puede tener su propia página; en la home queda además una entrada resumida con ese id. */
export type ToolLink = NavLink & { to?: "/disenar" | "/cotizar"; detail: string };

export const MAIN_NAV: NavLink[] = [
  { label: "Inicio", id: "inicio" },
  { label: "Nosotros", id: "nosotros" },
  { label: "Sistemas constructivos", id: "sistemas" },
  { label: "Servicios", id: "servicios" },
  { label: "Proyectos", id: "proyectos" },
  { label: "Nuestro proceso", id: "proceso" },
  { label: "Contacto", id: "contacto" },
];

/** Herramientas de la web: se ofrecen dentro del menú "Servicios" y en el pie. */
export const TOOL_NAV: ToolLink[] = [
  { label: "Diseñá tu casa en 3D", id: "disenar", to: "/disenar", detail: "Forma, medidas, materiales y precio" },
  { label: "Cotizá tu casa", id: "cotizar", to: "/cotizar", detail: "Precio por metro cuadrado y extras" },
  { label: "Preguntas frecuentes", id: "preguntas-frecuentes", detail: "Plazos, pagos y qué incluye" },
];

/** Ids de las secciones de la home, en el orden en que aparecen en la página (para marcar la sección activa). */
export const HOME_SECTION_ORDER = [
  "inicio", "bienvenida", "nosotros", "sistemas", "servicios", "pilares", "proyectos", "proceso",
  "disenar", "cotizar", "redes", "preguntas-frecuentes", "contacto",
] as const;

/** Enlace del menú que corresponde a la sección visible (las secciones sin enlace propio heredan el anterior). */
export function activeNavId(visibleSection: string | null): string | null {
  if (!visibleSection) return null;
  if (MAIN_NAV.some((l) => l.id === visibleSection)) return visibleSection;
  if (TOOL_NAV.some((l) => l.id === visibleSection)) return "servicios";
  if (visibleSection === "bienvenida") return "inicio";
  if (visibleSection === "pilares") return "servicios";
  if (visibleSection === "redes") return "proyectos";
  return null;
}

/**
 * Tomas aéreas que se ven debajo de la ilustración de la costa: un solo video con cinco tomas.
 * Viene de la portada de emebepropiedades.com; el dueño de SCH confirmó que es suyo y que tiene permiso para usarlo.
 */
export const VIDEO_AEREO = {
  grande: "/videos/punta-del-diablo.mp4",
  chico: "/videos/punta-del-diablo-960.mp4",
  fija: "/videos/punta-del-diablo.webp",
};

/** `desde`: segundo en que empieza cada toma. Hay un fotograma clave en cada corte, así el salto es inmediato. */
export const TOMAS_AEREAS = [
  { titulo: "Las rocas", desde: 0, miniatura: "/videos/toma-1.webp" },
  { titulo: "La playa al atardecer", desde: 2.64, miniatura: "/videos/toma-2.webp" },
  { titulo: "El pueblo y los médanos", desde: 5.25, miniatura: "/videos/toma-3.webp" },
  { titulo: "El palmar", desde: 7.52, miniatura: "/videos/toma-4.webp" },
  { titulo: "La punta y la ensenada", desde: 9.69, miniatura: "/videos/toma-5.webp" },
];

/** Qué toma se ve en un segundo dado. */
export const tomaEn = (segundo: number) =>
  Math.max(0, TOMAS_AEREAS.filter((toma) => segundo >= toma.desde - 0.02).length - 1);

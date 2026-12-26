/**
 * Tomas aéreas que se ven debajo de la ilustración de la costa: un solo video con cuatro tomas.
 * Viene de la portada de emebepropiedades.com; el dueño de SCH confirmó que es suyo y que tiene permiso para usarlo.
 * A pedido suyo va en otro orden que allá, para que no parezca el mismo video.
 */
export const VIDEO_AEREO = {
  grande: "/videos/punta-del-diablo.mp4",
  chico: "/videos/punta-del-diablo-960.mp4",
  fija: "/videos/punta-del-diablo.webp",
};

/** `desde`: segundo en que empieza cada toma. Hay un fotograma clave en cada corte, así el salto es inmediato. */
export const TOMAS_AEREAS = [
  { titulo: "La punta y la ensenada", desde: 0, miniatura: "/videos/toma-punta.webp" },
  { titulo: "La playa al atardecer", desde: 2.58, miniatura: "/videos/toma-atardecer.webp" },
  { titulo: "Las rocas", desde: 5.18, miniatura: "/videos/toma-rocas.webp" },
  { titulo: "El pueblo y los médanos", desde: 7.82, miniatura: "/videos/toma-pueblo.webp" },
];

/** Qué toma se ve en un segundo dado. */
export const tomaEn = (segundo: number) =>
  Math.max(0, TOMAS_AEREAS.filter((toma) => segundo >= toma.desde - 0.02).length - 1);

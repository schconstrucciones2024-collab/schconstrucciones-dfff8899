/** Las tomas del video de bienvenida, en orden, y en qué segundo empieza cada una (a mitad de su fundido: tools/bienvenida/construir.sh). */
export const TOMAS = [
  { nombre: "La punta", desde: 0 },
  { nombre: "El atardecer", desde: 2.42 },
  { nombre: "Las rocas", desde: 5.17 },
  { nombre: "El pueblo", desde: 7.97 },
] as const;

/** Cuánto dura el video, en segundos. */
export const DURA = 10.59;

/**
 * Los colores de la marca en hexadecimal, para lo que se dibuja sin CSS: los lienzos de la pared, las luces de su escena, los
 * planos que se descargan, las fotos y videos del diseñador y la barra del navegador en el celular.
 *
 * Son los mismos de `src/styles.css` (ahí está explicado para qué sirve cada uno). Si cambia uno, cambian los dos: lo cuida
 * `marca.test.ts`.
 */
export const MARCA = {
  negro: "#0f0e0c",
  carbon: "#1a1816",
  carbon2: "#252320",
  grafito: "#363430",
  acero: "#5d5a56",
  hormigon: "#a6a29c",
  piedra: "#e2ded6",
  hueso: "#f1eee8",
  cal: "#fbfaf7",
  laton: "#dcb264",
  latonHondo: "#ac7c2b",
  bronce: "#7f5520",
} as const;

export type ColorDeMarca = keyof typeof MARCA;

/** Un color de la marca con transparencia (de 0 a 1), como lo escriben los lienzos. */
export function conAlfa(color: ColorDeMarca, alfa: number): string {
  const n = parseInt(MARCA[color].slice(1), 16);
  return `rgb(${n >> 16} ${(n >> 8) & 255} ${n & 255} / ${alfa})`;
}

/** Número de lámina con dos cifras: 3 → "03". */
export const sheetNumber = (n: number) => String(n).padStart(2, "0");

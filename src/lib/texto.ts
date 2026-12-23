/** "RÚSTICA" → "Rústica". Los nombres de las terminaciones están en mayúsculas en los datos. */
export const capital = (texto: string): string =>
  texto.charAt(0).toLocaleUpperCase("es") + texto.slice(1).toLocaleLowerCase("es");

/** Un número con coma decimal, como se escribe acá: `num(6, 2)` → "6,00". */
export const num = (n: number, decimales = 2) => n.toFixed(decimales).replace(".", ",");

/** Como `num`, pero sin decimales que no hacen falta: `medida(48)` → "48"; `medida(62.5)` → "62,5". */
export const medida = (n: number) => String(Number(n.toFixed(2))).replace(".", ",");

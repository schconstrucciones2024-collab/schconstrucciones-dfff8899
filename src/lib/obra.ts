import type { Project } from "@/data/projects";
import { capital } from "./texto";

/** Cómo se muestra la ficha de una obra: las superficies que declara, a escala, y el nombre cortado en renglones. */

export type Superficie = {
  rotulo: string;
  m2: number;
  /** Lo que aclara la ficha después de la medida: "vivienda", "unidad". */
  aclara?: string;
  /** Deck, balcón o pérgola: espacios de afuera. */
  afuera: boolean;
};

const MEDIDA = /^(\d+(?:,\d+)?) m²(?: \((.+)\))?$/;
const AFUERA = /deck|balcón|pérgola|isla/i;

/** Separa las filas de la ficha que son una superficie en m² de los demás datos. No agrega ni calcula ninguna cifra. */
export function medidasDe(data: readonly (readonly [string, string])[]): {
  superficies: Superficie[];
  datos: [string, string][];
} {
  const superficies: Superficie[] = [],
    datos: [string, string][] = [];
  for (const [rotulo, valor] of data) {
    const m = MEDIDA.exec(valor);
    if (m)
      superficies.push({
        rotulo,
        m2: Number(m[1].replace(",", ".")),
        ...(m[2] ? { aclara: m[2] } : {}),
        afuera: AFUERA.test(rotulo),
      });
    else datos.push([rotulo, valor]);
  }
  return { superficies, datos };
}

/** Cómo se nombra una superficie: "Vivienda" en vez de "Superficie (vivienda)". */
export function nombreDe({ rotulo, aclara }: Pick<Superficie, "rotulo" | "aclara">): string {
  if (!aclara) return rotulo;
  if (rotulo !== "Superficie") return `${rotulo}, ${aclara}`;
  return aclara === "unidad" ? "Cada unidad" : capital(aclara);
}

/** De cuándo es una obra: su año o, si es anterior a la marca, de quién es. Las que no tienen año en la ficha no dicen nada. */
export const epocaDe = ({ preSCH, year }: Pick<Project, "preSCH" | "year">): string | null =>
  preSCH ? "Antes de SCH, Familia Sánchez" : /^\d/.test(year) ? year : null;

/** Cuadros de alto que lleva cada tabla de superficie. */
export const FILAS = 4;
/** Columnas (de 1 m de ancho) que ocupa una superficie. */
export const columnasDe = (m2: number) => Math.ceil(Math.round((m2 / FILAS) * 1000) / 1000);

const corto = (n: number) => Number(n.toFixed(3));

/**
 * Silueta de una superficie, con un cuadro por metro cuadrado: columnas completas de cuatro, la que sigue llena de abajo hacia
 * arriba y el último cuadro tan ancho como la fracción que quede. El área dibujada es la que dice la ficha.
 */
export function siluetaDe(m2: number): string {
  const llenas = Math.floor(m2 / FILAS + 1e-6),
    resto = m2 - llenas * FILAS,
    enteros = Math.floor(resto + 1e-6),
    fraccion = resto - enteros;
  return [
    llenas > 0 ? `M0 0H${llenas}V${FILAS}H0Z` : "",
    enteros > 0 ? `M${llenas} ${FILAS - enteros}h1V${FILAS}h-1Z` : "",
    fraccion > 0.005
      ? `M${llenas} ${FILAS - enteros - 1}h${corto(fraccion)}v1h-${corto(fraccion)}Z`
      : "",
  ].join("");
}

/** Palabras que no pueden quedar solas al final de un renglón. */
const SUELTAS = /^(a|con|de|del|el|en|la|las|lo|los|para|por|y)$/i;

/** Corta el nombre de una obra en renglones de largo parecido. "Barbacoa · Punta del Diablo" ya viene cortado por el punto. */
export function renglonesDeNombre(nombre: string, entero = 11): string[] {
  const partes = nombre.split(" · ");
  if (partes.length > 1) return partes;
  const palabras = nombre.split(" ");
  if (palabras.length < 2 || nombre.length <= entero) return [nombre];
  let mejor = [nombre],
    diferencia = Infinity;
  for (let i = 1; i < palabras.length; i++) {
    if (SUELTAS.test(palabras[i - 1])) continue;
    const a = palabras.slice(0, i).join(" "),
      b = palabras.slice(i).join(" ");
    if (Math.abs(a.length - b.length) < diferencia) {
      diferencia = Math.abs(a.length - b.length);
      mejor = [a, b];
    }
  }
  return mejor;
}

/** Última obra visitada: al volver a la home, la pared queda abierta en esa. Vive solo mientras la página está abierta. */
let visitada: string | null = null;
export const recordarObra = (slug: string) => {
  visitada = slug;
};
export const ultimaObra = () => visitada;

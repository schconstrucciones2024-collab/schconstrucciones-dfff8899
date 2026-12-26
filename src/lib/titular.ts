import tabla from "@/config/sairaAnchos.json";

/**
 * Titulares "a medida": cada renglón ocupa todo el ancho disponible, como tablas cortadas al mismo largo.
 *
 * Saira tiene un eje de ancho (de 50 % a 125 %). Con la tabla de avances de cada mayúscula se calcula qué ancho de letra
 * hace que el renglón mida justo el 100 % de su contenedor. Es una cuenta, no una medición en el navegador: el HTML del
 * servidor ya sale bien y nada salta al cargar.
 *
 * La tabla se genera con `tools/tipografia/saira.py`.
 */

type Medidas = {
  peso: number;
  anchos: number[];
  mayuscula: number;
  avances: Record<string, number[]>;
  bordes: Record<string, number[][]>;
  pares: Record<string, number[]>;
};

const T = tabla as Medidas;

/** Extremos del eje de ancho de la fuente, en %. */
export const ANCHO_MIN = T.anchos[0];
export const ANCHO_MAX = T.anchos[T.anchos.length - 1];
/** Alto de una mayúscula respecto del cuerpo de letra. */
export const ALTO_MAYUSCULA = T.mayuscula / 1000;

/** Letra sin medida propia: se reemplaza por una parecida para no romper la cuenta. */
const medida = (c: string) => (c in T.avances ? c : "N");

/** Largo del trazo (sin los blancos de los extremos) y blanco inicial, en milésimas de cuerpo, en cada parada del eje. */
function paradas(texto: string): { largo: number[]; inicio: number[] } {
  const letras = [...texto].map(medida);
  const primera = T.bordes[letras[0]];
  const ultima = T.bordes[letras[letras.length - 1]];
  const largo = T.anchos.map((_, k) => {
    let suma = 0;
    letras.forEach((c, i) => {
      suma += T.avances[c][k];
      if (i > 0) suma += T.pares[letras[i - 1] + c]?.[k] ?? 0;
    });
    return suma - (primera?.[k][0] ?? 0) - (ultima?.[k][1] ?? 0);
  });
  return { largo, inicio: T.anchos.map((_, k) => primera?.[k][0] ?? 0) };
}

/** Valor de una serie de paradas en un ancho dado (la fuente interpola en línea recta). */
function en(valores: number[], ancho: number): number {
  const k = Math.max(
    0,
    T.anchos.findIndex(
      (a, i) => ancho >= a && (i === T.anchos.length - 1 || ancho <= T.anchos[i + 1]),
    ),
  );
  if (k >= T.anchos.length - 1) return valores[valores.length - 1];
  const t = (ancho - T.anchos[k]) / (T.anchos[k + 1] - T.anchos[k]);
  return valores[k] + (valores[k + 1] - valores[k]) * t;
}

export type Renglon = {
  texto: string;
  /** Ancho de letra, en % (`font-stretch`). */
  ancho: number;
  /** Cuerpo de letra, en % del ancho del contenedor (`cqi`). */
  cuerpo: number;
  /** Corrimiento a la izquierda, en em, para que el trazo quede al ras del margen. */
  corrimiento: number;
  /** Alto de la mayúscula, en % del ancho del contenedor. */
  alto: number;
  /** Tiene tilde o virgulilla arriba: necesita más aire con el renglón anterior. */
  tilde: boolean;
};

/**
 * Calcula un renglón que ocupa todo el ancho. `alto` es el alto de mayúscula buscado, en % del ancho del contenedor; si la
 * fuente no se puede estirar o angostar tanto, el alto cambia y el largo se respeta.
 */
export function renglon(texto: string, alto: number): Renglon {
  const mayus = texto.toLocaleUpperCase("es");
  const { largo, inicio } = paradas(mayus);
  const cuerpoBuscado = alto / ALTO_MAYUSCULA;
  const objetivo = 100_000 / cuerpoBuscado;
  let ancho: number;
  if (objetivo <= largo[0]) ancho = ANCHO_MIN;
  else if (objetivo >= largo[largo.length - 1]) ancho = ANCHO_MAX;
  else {
    const k = largo.findIndex((v, i) => objetivo >= v && objetivo <= largo[i + 1]);
    ancho =
      T.anchos[k] +
      ((objetivo - largo[k]) / (largo[k + 1] - largo[k])) * (T.anchos[k + 1] - T.anchos[k]);
  }
  ancho = Math.round(ancho * 100) / 100;
  // El cuerpo sale del largo real, y se recorta una pizca para que el redondeo nunca desborde el contenedor.
  const cuerpo = Math.floor((100_000 / en(largo, ancho)) * 0.999 * 1000) / 1000;
  return {
    texto: mayus,
    ancho,
    cuerpo,
    corrimiento: Math.round((-en(inicio, ancho) / 1000) * 10_000) / 10_000,
    alto: Math.round(cuerpo * ALTO_MAYUSCULA * 100) / 100,
    tilde: /[ÁÉÍÓÚÜÑ]/.test(mayus),
  };
}

/** Ancho que ocuparía un renglón en % del contenedor (para los tests). */
export function largoDe(r: Renglon): number {
  return (en(paradas(r.texto).largo, r.ancho) * r.cuerpo) / 1000;
}

/** Varios renglones con el mismo alto de letra buscado. */
export const renglones = (textos: readonly string[], alto: number): Renglon[] =>
  textos.map((t) => renglon(t, alto));

/** Alto de la caja de un renglón, en em: el `line-height` de `.tabla`. */
const CAJA = 0.72;

/** Lo que separa a un renglón del anterior, en em de su propia letra. Los que llevan tilde necesitan más aire. */
type Separacion = { llano: number; tilde: number };

/** Lo que sobresale una tilde por encima de la mayúscula, en em. */
const TILDE = 0.15;

/** Alto de un bloque de renglones, en partes del ancho de su contenedor. */
export function altoDe(filas: readonly Renglon[], separacion: Separacion): number {
  const arriba = (r: Renglon, i: number) =>
    i ? separacion[r.tilde ? "tilde" : "llano"] : r.tilde ? TILDE : 0;
  const total = filas.reduce((suma, r, i) => suma + r.cuerpo * (CAJA + arriba(r, i)), 0);
  return Math.ceil(total * 10) / 1000;
}

type Tramo = {
  /** Cuándo vale: una media query o, con `contenedor`, una container query (nombre y condición). */
  media?: string;
  contenedor?: string;
  /** Alto de la mayúscula: uno para todos los renglones o uno por renglón. */
  alto: number | readonly number[];
};

/**
 * Reglas CSS para que unos renglones cambien de alto según la pantalla (la portada). Se escriben una sola vez, al armar la
 * página: el navegador elige con media o container queries y no hay que medir nada. Con `separacion`, cada tramo deja además
 * en `--alto-lema` cuánto mide el bloque, para poder limitarlo al lugar que haya.
 */
export function reglasDeRenglones(
  selector: string,
  textos: readonly string[],
  tramos: readonly Tramo[],
  separacion?: Separacion,
): string {
  return tramos
    .map(({ media, contenedor, alto }) => {
      const filas = textos.map((t, i) => renglon(t, typeof alto === "number" ? alto : alto[i]));
      const reglas = filas
        .map(
          (r, i) =>
            `${selector}>:nth-child(${i + 1}){--w:${r.ancho}!important;--s:${r.cuerpo}!important;--x:${r.corrimiento}!important}`,
        )
        .join("");
      const medida = separacion ? `${selector}{--alto-lema:${altoDe(filas, separacion)}}` : "";
      return `${contenedor ? `@container ${contenedor}` : `@media ${media}`}{${medida}${reglas}}`;
    })
    .join("\n");
}

/** Largo del trazo en un ancho de letra, y al revés. En milésimas de cuerpo. */
const largoEn = (texto: string, ancho: number) => en(paradas(texto).largo, ancho);
function anchoPara(texto: string, objetivo: number): number {
  const { largo } = paradas(texto);
  if (objetivo <= largo[0]) return ANCHO_MIN;
  if (objetivo >= largo[largo.length - 1]) return ANCHO_MAX;
  const k = largo.findIndex((v, i) => objetivo >= v && objetivo <= largo[i + 1]);
  return (
    T.anchos[k] +
    ((objetivo - largo[k]) / (largo[k + 1] - largo[k])) * (T.anchos[k + 1] - T.anchos[k])
  );
}

export type Pareja = {
  /** Cuerpo de letra de las dos palabras, en % del ancho del contenedor. */
  cuerpo: number;
  /** Separación entre las dos, en em. */
  hueco: number;
  /** Ancho de letra de cada palabra cuando es la elegida. La otra va siempre en el mínimo. */
  elegida: [number, number];
  corrimiento: [number, number];
};

/** Dos palabras en un mismo renglón: la elegida se estira, la otra se angosta y entre las dos siguen midiendo lo mismo. */
export function pareja(a: string, b: string, alto: number, hueco = 0.45): Pareja {
  const [ta, tb] = [a.toLocaleUpperCase("es"), b.toLocaleUpperCase("es")];
  const cuerpo = alto / ALTO_MAYUSCULA;
  const total = (100_000 / cuerpo) * 0.998 - hueco * 1000;
  const corre = (t: string) => Math.round((-paradas(t).inicio[0] / 1000) * 10_000) / 10_000;
  return {
    cuerpo: Math.round(cuerpo * 1000) / 1000,
    hueco,
    elegida: [
      anchoPara(ta, total - largoEn(tb, ANCHO_MIN)),
      anchoPara(tb, total - largoEn(ta, ANCHO_MIN)),
    ].map((v) => Math.floor(v * 100) / 100) as [number, number],
    corrimiento: [corre(ta), corre(tb)],
  };
}

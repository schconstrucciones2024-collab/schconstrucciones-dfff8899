import type { CSSProperties, ElementType } from "react";
import { renglon, type Renglon } from "@/lib/titular";

/** Un renglón: texto y, si hace falta, su propio alto de letra (en % del ancho disponible). */
export type Linea = string | { texto: string; alto?: number; className?: string };

type TablasProps = { lineas: readonly Linea[]; alto: number; junta?: number; className?: string };

export const estiloDe = (r: Renglon, i = 0) =>
  ({ "--w": r.ancho, "--s": r.cuerpo, "--x": r.corrimiento, "--i": i }) as CSSProperties;

/** Renglones a medida: todos llegan de margen a margen. Es solo el dibujo; el texto accesible lo pone quien lo usa. */
export function Tablas({ lineas, alto, junta, className = "" }: TablasProps) {
  return (
    <span
      aria-hidden="true"
      className={`tablas ${className}`}
      style={junta === undefined ? undefined : ({ "--junta": `${junta}em` } as CSSProperties)}
    >
      {lineas.map((linea, i) => {
        const l = typeof linea === "string" ? { texto: linea } : linea;
        const r = renglon(l.texto, l.alto ?? alto);
        return (
          <span
            key={`${r.texto}-${i}`}
            data-tilde={r.tilde}
            className={`tabla ${l.className ?? ""}`}
            style={estiloDe(r, i)}
          >
            {r.texto}
          </span>
        );
      })}
    </span>
  );
}

type TitularProps = {
  as?: ElementType;
  id?: string;
  className?: string;
  /** Cómo se lee: es lo que reciben los buscadores y los lectores de pantalla. */
  texto: string;
  lineas: readonly Linea[];
  /** Alto de la mayúscula, en % del ancho disponible. */
  alto: number;
  /** Cortes propios para el celular. Sin esto se usan los mismos en todos los tamaños. */
  celular?: { lineas?: readonly Linea[]; alto: number };
  junta?: number;
};

/** Titular a medida: el texto normal para quien lo lee con ayuda, y los renglones dibujados a todo el ancho. */
export function Titular({
  as: Tag = "h2",
  id,
  className = "",
  texto,
  lineas,
  alto,
  celular,
  junta,
}: TitularProps) {
  return (
    <Tag id={id} className={className}>
      <span className="sr-only">{texto}</span>
      {celular && (
        <Tablas
          lineas={celular.lineas ?? lineas}
          alto={celular.alto}
          junta={junta}
          className="md:hidden"
        />
      )}
      <Tablas
        lineas={lineas}
        alto={alto}
        junta={junta}
        className={celular ? "hidden md:block" : ""}
      />
    </Tag>
  );
}

import type { CSSProperties, ReactNode } from "react";
import { responsive } from "@/lib/img";
import { Reveal } from "@/lib/motion";

type FotoProps = {
  src: string;
  /** Otros tamaños del archivo. Sin esto se deducen del nombre (ver lib/img.ts). */
  srcSet?: string;
  alt: string;
  ancho: number;
  alto: number;
  sizes: string;
  /** Tablas con las que se arma al aparecer. 0: sin entrada. */
  tablas?: number;
  /** Primera imagen de la página: se pide enseguida. */
  urgente?: boolean;
  /** Punto que se conserva si la caja la recorta, por ejemplo "50% 60%". */
  foco?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
};

/** Imagen que se arma de abajo hacia arriba, tabla por tabla, cuando entra en pantalla. */
export function Foto({
  src,
  srcSet,
  alt,
  ancho,
  alto,
  sizes,
  tablas = 6,
  urgente = false,
  foco,
  className = "",
  style,
  children,
}: FotoProps) {
  const image = responsive(src);
  return (
    <Reveal entrada="interior" className={`foto ${className}`} style={style}>
      <img
        src={image.src}
        srcSet={srcSet ?? image.srcSet}
        sizes={sizes}
        alt={alt}
        width={ancho}
        height={alto}
        loading={urgente ? "eager" : "lazy"}
        fetchPriority={urgente ? "high" : undefined}
        decoding="async"
        style={foco ? { objectPosition: foco } : undefined}
      />
      {tablas > 0 && (
        <span aria-hidden="true" className="foto-tablas">
          {Array.from({ length: tablas }, (_, i) => (
            <i key={i} style={{ "--n": tablas - 1 - i } as CSSProperties} />
          ))}
        </span>
      )}
      {children}
    </Reveal>
  );
}

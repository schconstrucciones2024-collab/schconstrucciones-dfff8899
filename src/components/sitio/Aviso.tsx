import type { ReactNode } from "react";
import { Titular, type Linea } from "./Titular";
import "./aviso.css";

type AvisoProps = {
  titulo: string;
  lineas: readonly Linea[];
  alto: number;
  children: ReactNode;
  /** Ilustración que ocupa el otro lado, con su rótulo. */
  imagen?: { src: string; srcSet?: string; alt: string };
};

/** Página de un solo mensaje: algo no existe o no se pudo cargar. Dice qué pasó y cómo seguir. */
export function Aviso({ titulo, lineas, alto, children, imagen }: AvisoProps) {
  return (
    <main
      id="contenido"
      data-tema="carbon"
      className="aviso"
      data-imagen={imagen ? true : undefined}
    >
      <div className="aviso-texto">
        <Titular as="h1" texto={titulo} lineas={lineas} alto={alto} />
        {children}
      </div>
      {imagen && (
        <figure className="aviso-foto">
          <img
            src={imagen.src}
            srcSet={imagen.srcSet}
            sizes="(min-width: 1024px) 50vw, 100vw"
            alt={imagen.alt}
            width={1600}
            height={900}
            decoding="async"
          />
        </figure>
      )}
    </main>
  );
}

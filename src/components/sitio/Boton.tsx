import type { ComponentProps, ReactNode } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { Barras } from "./Barras";

type Aspecto = {
  aspecto?: "solido" | "linea";
  chico?: boolean;
  /** Hacia dónde apunta la flecha de barras; `null` la saca. */
  hacia?: "derecha" | "abajo" | "arriba" | "izquierda" | null;
  children: ReactNode;
  className?: string;
};

const clase = ({ aspecto = "solido", chico, className = "" }: Omit<Aspecto, "children">) =>
  `boton boton--${aspecto} ${chico ? "boton--chico" : ""} ${className}`;

function Contenido({ children, hacia = "derecha" }: Pick<Aspecto, "children" | "hacia">) {
  return (
    <>
      {children}
      {hacia && <Barras hacia={hacia} />}
    </>
  );
}

/** Enlace externo o a un ancla, con forma de botón. WhatsApp y las redes se abren en otra pestaña. */
export function BotonEnlace({
  aspecto,
  chico,
  hacia,
  className,
  children,
  href,
  ...resto
}: Aspecto & Omit<ComponentProps<"a">, "className" | "children">) {
  const afuera = /^https?:/.test(href ?? "");
  return (
    <a
      href={href}
      className={clase({ aspecto, chico, className })}
      {...(afuera ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      {...resto}
    >
      <Contenido hacia={hacia}>{children}</Contenido>
    </a>
  );
}

/** Enlace a otra página del sitio, con forma de botón. */
export function BotonPagina({
  aspecto,
  chico,
  hacia,
  className,
  children,
  ...link
}: Aspecto & Pick<LinkProps, "to" | "params" | "hash" | "search"> & { onClick?: () => void }) {
  return (
    <Link className={clase({ aspecto, chico, className })} {...(link as LinkProps)}>
      <Contenido hacia={hacia}>{children}</Contenido>
    </Link>
  );
}

/** Botón que hace algo en la página. */
export function BotonAccion({
  aspecto,
  chico,
  hacia,
  className,
  children,
  type = "button",
  ...resto
}: Aspecto & Omit<ComponentProps<"button">, "className" | "children">) {
  return (
    <button type={type} className={clase({ aspecto, chico, className })} {...resto}>
      <Contenido hacia={hacia}>{children}</Contenido>
    </button>
  );
}

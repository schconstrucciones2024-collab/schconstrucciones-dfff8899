import { Link } from "@tanstack/react-router";
import { useEffect, useState, type MouseEventHandler, type ReactNode } from "react";
import { HOME_SECTION_ORDER, activeNavId, type ToolLink } from "@/data/navLinks";

type AnchorLinkProps = {
  /** Id de la sección de la home (sin `#`). */
  id: string;
  /** `true` en la home (ancla en la misma página); `false` en las demás páginas (vuelve a la home en esa sección). */
  home: boolean;
  className?: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  /** Marca el enlace de la sección que se está leyendo. */
  current?: boolean;
  children: ReactNode;
};

/** Enlace a una sección de la home que funciona tanto desde la home como desde las demás páginas. */
export function AnchorLink({ id, home, className, onClick, current, children }: AnchorLinkProps) {
  const aria = current ? ({ "aria-current": "location" } as const) : {};
  if (home) {
    return <a href={`#${id}`} className={className} onClick={onClick} {...aria}>{children}</a>;
  }
  return <Link to="/" hash={id} className={className} onClick={onClick} {...aria}>{children}</Link>;
}

/** Enlace a una herramienta: a su página si la tiene, o a su sección de la home. */
export function ToolAnchor({ tool, home, className, onClick, children }: { tool: ToolLink; home: boolean; className?: string; onClick?: () => void; children: ReactNode }) {
  return tool.to
    ? <Link to={tool.to} className={className} onClick={onClick}>{children}</Link>
    : <AnchorLink id={tool.id} home={home} className={className} onClick={onClick}>{children}</AnchorLink>;
}

/** Id del enlace del menú que corresponde a la sección que se ve en pantalla (solo en la home). */
export function useActiveNav(enabled: boolean): string | null {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        setActive(activeNavId(HOME_SECTION_ORDER.find((id) => visible.has(id)) ?? null));
      },
      // Una franja angosta a un tercio de la pantalla: la sección que la cruza es la que se está leyendo.
      { rootMargin: "-35% 0px -60% 0px", threshold: 0 },
    );
    for (const id of HOME_SECTION_ORDER) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [enabled]);
  return active;
}

export type Tema = "claro" | "papel" | "noche" | "mar" | "sol";

/**
 * La cabecera toma la superficie de la sección que tiene debajo, así parece parte de ella. Una sección con
 * `data-cabecera="sobre"` (la portada, la foto de una obra) la deja transparente.
 */
export function useCabecera(inicial: Tema, sobreInicial: boolean): { tema: Tema; sobre: boolean } {
  const [estado, setEstado] = useState({ tema: inicial, sobre: sobreInicial });
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const secciones = [...document.querySelectorAll<HTMLElement>("main [data-tema], main[data-tema], footer[data-tema]")];
    const debajo = new Set<Element>();
    const lee = () => {
      // Si hay una superficie dentro de otra, manda la de adentro (la última en el documento).
      const el = secciones.filter((s) => debajo.has(s)).at(-1);
      if (!el) return;
      const tema = (el.dataset.tema ?? "noche") as Tema;
      const sobre = el.dataset.cabecera === "sobre";
      setEstado((antes) => (antes.tema === tema && antes.sobre === sobre ? antes : { tema, sobre }));
    };
    let observer: IntersectionObserver | undefined;
    const arma = () => {
      observer?.disconnect();
      debajo.clear();
      const alto = window.innerHeight;
      // Una línea a media altura de la cabecera.
      observer = new IntersectionObserver((entries) => {
        for (const e of entries) if (e.isIntersecting) debajo.add(e.target); else debajo.delete(e.target);
        lee();
      }, { rootMargin: `-34px 0px -${Math.max(0, alto - 35)}px 0px` });
      for (const s of secciones) observer.observe(s);
    };
    arma();
    const cambios = new MutationObserver(lee);
    for (const s of secciones) cambios.observe(s, { attributes: true, attributeFilter: ["data-tema", "data-cabecera"] });
    window.addEventListener("resize", arma);
    return () => { observer?.disconnect(); cambios.disconnect(); window.removeEventListener("resize", arma); };
  }, []);
  return estado;
}

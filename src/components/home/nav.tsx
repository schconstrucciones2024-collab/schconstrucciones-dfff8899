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

export type Tema = "claro" | "papel" | "noche" | "carbon";

/**
 * La cabecera es negra en todas las páginas, como un dintel. Solo se vuelve transparente mientras tiene debajo una escena que
 * llega hasta arriba (`data-cabecera="sobre"`, la portada): ahí toma la superficie de esa escena. En lo demás, `escena` es `null`.
 * `lista` pasa a `true` cuando el código ya decide; hasta entonces vale lo que mandó el servidor.
 */
export function useCabecera(inicial: Tema | null): { escena: Tema | null; lista: boolean } {
  const [escena, setEscena] = useState(inicial);
  const [lista, setLista] = useState(false);
  useEffect(() => {
    setLista(true);
    const debajo = document.querySelector<HTMLElement>('[data-cabecera="sobre"]');
    if (!debajo) return;
    const lee = () => setEscena(debajo.dataset.cabecera === "sobre" ? (debajo.dataset.tema as Tema) : null);
    lee();
    const cambios = new MutationObserver(lee);
    cambios.observe(debajo, { attributes: true, attributeFilter: ["data-tema", "data-cabecera"] });
    return () => cambios.disconnect();
  }, []);
  return { escena, lista };
}

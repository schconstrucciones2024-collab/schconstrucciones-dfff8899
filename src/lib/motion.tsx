import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode, type RefObject } from "react";

/**
 * Sistema de movimiento de SCH.
 * - Las cosas se arman: suben desde abajo, se estiran hasta su medida o se completan tabla por tabla.
 * - Respeta `prefers-reduced-motion`.
 * - Si el JavaScript falla o aún no se ejecutó, el contenido queda visible: nada se oculta desde el HTML inicial.
 */

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type RevealProps = {
  as?: ElementType;
  delay?: number;
  /** "bloque": aparece todo junto. "interior": el bloque queda quieto y se arman sus fotos y renglones. */
  entrada?: "bloque" | "interior";
  className?: string;
  children?: ReactNode;
  [key: string]: unknown;
};

/** Retraso de entrada para las animaciones CSS (`animation-delay: var(--d)`). */
export const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

/** Hace aparecer su contenido cuando entra en pantalla. */
export function Reveal({ as: Tag = "div", delay: wait = 0, entrada = "bloque", className = "", children, style, ...rest }: RevealProps & { style?: CSSProperties }) {
  const ref = useRef<HTMLElement | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || reducedMotion() || typeof IntersectionObserver === "undefined") return;
    // Lo que ya se ve al cargar (o quedó arriba al volver a una ancla) no se oculta: evita parpadeos.
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    setPending(true);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setPending(false);
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <Tag
      ref={ref}
      data-reveal={pending ? "pending" : undefined}
      data-entrada={entrada === "interior" ? "interior" : undefined}
      className={`reveal ${className}`}
      style={wait ? { ...delay(wait), ...style } : style}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** `true` cuando la página bajó más de `threshold` px. */
export function useScrolled(threshold = 24) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setScrolled(window.scrollY > threshold));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      cancelAnimationFrame(frame);
    };
  }, [threshold]);
  return scrolled;
}

/** Avance de una sección (0 a 1) mientras cruza la pantalla, en la variable CSS `--p` del elemento. */
export function useSectionProgress(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reducedMotion()) { el.style.setProperty("--p", "1"); return; }
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        const travel = window.innerHeight * 0.75 + rect.height * 0.35;
        el.style.setProperty("--p", Math.min(1, Math.max(0, (window.innerHeight * 0.85 - rect.top) / travel)).toFixed(3));
      });
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => { window.removeEventListener("scroll", update); window.removeEventListener("resize", update); cancelAnimationFrame(frame); };
  }, [ref]);
}

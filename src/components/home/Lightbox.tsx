import { useCallback, useEffect, useRef, useState, type TouchEvent } from "react";
import { X } from "lucide-react";
import { Barras } from "@/components/sitio/Barras";
import type { Project } from "@/data/projects";
import { responsive, thumbnail } from "@/lib/img";
import { epocaDe } from "@/lib/obra";

/**
 * Visor de galería. Se monta solo mientras está abierto.
 * Teclado: Esc cierra, ← → cambian de imagen, Tab queda dentro del visor y al cerrar el foco vuelve a la obra.
 * Táctil: deslizar a los costados cambia de imagen.
 */
export function Lightbox({ project, inicial = 0, onClose }: { project: Project; inicial?: number; onClose: () => void }) {
  const [index, setIndex] = useState(inicial);
  const dialogRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<number | null>(null);
  const total = project.images.length;
  const go = useCallback((step: number) => setIndex((current) => (current + step + total) % total), [total]);

  // Al abrir: bloquear el scroll de la página y enfocar el botón de cerrar. Al cerrar: devolver el foco a la obra.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      opener?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); return; }
      if (event.key === "ArrowLeft") { go(-1); return; }
      if (event.key === "ArrowRight") { go(1); return; }
      if (event.key !== "Tab") return;
      const focusables = dialogRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])");
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (!dialogRef.current?.contains(active)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && active === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  const onTouchStart = (event: TouchEvent) => { touchStart.current = event.touches[0]?.clientX ?? null; };
  const onTouchEnd = (event: TouchEvent) => {
    if (touchStart.current === null) return;
    const delta = (event.changedTouches[0]?.clientX ?? touchStart.current) - touchStart.current;
    touchStart.current = null;
    if (Math.abs(delta) > 50) go(delta > 0 ? -1 : 1);
  };

  const image = responsive(project.images[index]);
  const cuando = epocaDe(project);
  const arrow = "absolute top-1/2 z-10 inline-flex size-12 -translate-y-1/2 items-center justify-center bg-card text-foreground transition-colors hover:bg-primary hover:text-primary-foreground";

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="galeria-titulo"
      data-tema="noche"
      className="lightbox-in fixed inset-0 z-[100] flex flex-col"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="flex items-center justify-between gap-4 px-[var(--margen)] py-3">
        <div className="min-w-0">
          <p id="galeria-titulo" className="titulo-4 truncate">{project.name}</p>
          {cuando && <p className="rotulo mt-1 text-muted-foreground">{cuando}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <p className="cifras text-muted-foreground" aria-live="polite">{index + 1} de {total}</p>
          <button type="button" data-autofocus onClick={onClose} aria-label="Cerrar galería" className="-mr-3 inline-flex size-12 items-center justify-center transition-colors hover:text-primary">
            <X aria-hidden="true" className="size-7" />
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
        <img
          key={index}
          src={image.src}
          srcSet={image.srcSet}
          sizes="(min-width: 1024px) 70vw, 100vw"
          alt={`${project.name}, imagen ${index + 1} de ${total}`}
          decoding="async"
          className="lightbox-photo absolute inset-y-0 left-1/2 h-full w-full max-w-5xl -translate-x-1/2 object-contain px-2 sm:px-20"
        />
        {total > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Imagen anterior" className={`${arrow} left-2 sm:left-6`}><Barras hacia="izquierda" className="text-lg" /></button>
            <button type="button" onClick={() => go(1)} aria-label="Imagen siguiente" className={`${arrow} right-2 sm:right-6`}><Barras className="text-lg" /></button>
          </>
        )}
      </div>

      {total > 1 && (
        <div className="flex justify-center gap-2 px-4 py-4">
          {project.images.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Ver imagen ${i + 1} de ${total}`}
              aria-current={i === index ? "true" : undefined}
              className={`h-16 w-12 overflow-hidden border-b-4 transition-opacity ${i === index ? "border-primary opacity-100" : "border-transparent opacity-55 hover:opacity-100"}`}
            >
              <img src={thumbnail(url)} alt="" width={48} height={64} loading="lazy" decoding="async" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

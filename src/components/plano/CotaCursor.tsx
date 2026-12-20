import { useEffect, useRef } from "react";

/**
 * Cursor de cota: una cruz de replanteo con coordenadas que sigue al mouse, solo dentro de las zonas
 * marcadas con `data-cota="<nombre de lámina>"` (hero y obras). No reemplaza el cursor del sistema.
 * Se desactiva en pantallas táctiles y con "reducir movimiento".
 */
export function CotaCursor() {
  const ref = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    const tag = tagRef.current;
    if (!el || !tag) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    let last: PointerEvent | null = null;
    const paint = () => {
      frame = 0;
      if (!last) return;
      const target = last.target instanceof Element ? last.target : null;
      const zone = target?.closest<HTMLElement>("[data-cota]");
      // Sobre controles (botones, enlaces, campos) la cruz se aparta para no tapar la interacción.
      const overControl = !!target?.closest(
        "a, button, input, select, textarea, label, canvas, [role='tab']",
      );
      if (!zone || overControl) {
        el.dataset.on = "false";
        return;
      }
      const rect = zone.getBoundingClientRect();
      const x = last.clientX;
      const y = last.clientY;
      el.style.setProperty("--cx", `${x}px`);
      el.style.setProperty("--cy", `${y}px`);
      // Coordenadas relativas a la lámina, en milímetros "de plano" (1 px = 10 mm): una lectura de obra, no una medida real.
      const mx = Math.round((x - rect.left) * 10);
      const my = Math.round((y - rect.top) * 10);
      tag.textContent = `${zone.dataset.cota} · X ${mx.toLocaleString("es-UY")} · Y ${my.toLocaleString("es-UY")}`;
      el.dataset.on = "true";
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      last = event;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const hide = () => {
      el.dataset.on = "false";
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", hide);
    window.addEventListener("blur", hide);
    window.addEventListener("scroll", hide, { passive: true });
    return () => {
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", hide);
      window.removeEventListener("blur", hide);
      window.removeEventListener("scroll", hide);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={ref} aria-hidden="true" className="cota-cursor" data-on="false">
      <span className="cota-cursor-h" />
      <span className="cota-cursor-v" />
      <span ref={tagRef} className="cota-cursor-tag plano-label" />
    </div>
  );
}

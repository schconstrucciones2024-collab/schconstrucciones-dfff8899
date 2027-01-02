import { useEffect, type RefObject } from "react";
import { reducedMotion } from "@/lib/motion";

/**
 * Profundidad de la primera pantalla: el cielo y las letras se corren apenas con el mouse, cada uno según lo lejos que está, como si
 * la cámara se moviera un paso. Deja en la escena `--mx` y `--my` (de -1 a 1); cuánto se corre cada capa lo dice portada.css.
 *
 * Solo con un puntero fino y sin movimiento reducido. Cuando la obra empieza a avanzar las capas vuelven a su lugar, porque ahí
 * tienen que calzar con los cuadros de la secuencia.
 */
export function useProfundidad(escena: RefObject<HTMLElement | null>, activa: boolean) {
  useEffect(() => {
    const el = escena.current;
    if (!el || !activa || reducedMotion()) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let frame = 0;
    const va = { x: 0, y: 0 };
    const esta = { x: 0, y: 0 };
    const pone = () => {
      el.style.setProperty("--mx", esta.x.toFixed(4));
      el.style.setProperty("--my", esta.y.toFixed(4));
    };
    const mueve = () => {
      frame = 0;
      esta.x += (va.x - esta.x) * 0.07;
      esta.y += (va.y - esta.y) * 0.07;
      pone();
      if (Math.abs(va.x - esta.x) + Math.abs(va.y - esta.y) > 0.002)
        frame = requestAnimationFrame(mueve);
    };
    const sigue = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      va.x = (e.clientX / window.innerWidth) * 2 - 1;
      va.y = (e.clientY / window.innerHeight) * 2 - 1;
      if (!frame) frame = requestAnimationFrame(mueve);
    };
    window.addEventListener("pointermove", sigue, { passive: true });
    return () => {
      window.removeEventListener("pointermove", sigue);
      cancelAnimationFrame(frame);
      // Vuelven al centro con la transición de portada.css.
      el.style.removeProperty("--mx");
      el.style.removeProperty("--my");
    };
  }, [escena, activa]);
}

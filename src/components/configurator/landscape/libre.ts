import type { Tarea } from "@/lib/tandas";

/** Lo pesado del paisaje se hace cuando el navegador queda libre, en tandas cortas: el visor nunca deja de responder. */

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};
/** Corre `fn` cuando el navegador queda libre (o enseguida si no hay forma de saberlo). */
export function whenIdle(fn: () => void, timeout = 600): () => void {
  const w = window as IdleWindow;
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(fn, { timeout });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(fn, 60);
  return () => window.clearTimeout(id);
}
export const idle = (timeout?: number) =>
  new Promise<void>((resolve) => void whenIdle(resolve, timeout));

/** Cuánto dura cada tanda (ms): menos que un cuadro. */
const TANDA = 11;
/**
 * En un equipo lento, que tarda mucho en cada cuadro, con tandas tan cortas la tarea no terminaría nunca: ahí se toma esta parte del tiempo, hasta
 * un máximo (ms).
 */
const PARTE = 0.25;
const TANDA_LENTA = 120;
/** Corre una tarea en tandas. Devuelve `null` si en el medio dejó de hacer falta (`sigue`). */
export async function enTandas<T>(tarea: Tarea<T>, sigue: () => boolean): Promise<T | null> {
  let dura = TANDA;
  for (;;) {
    const hasta = performance.now() + dura;
    do {
      const r = tarea.next();
      if (r.done) return r.value;
    } while (performance.now() < hasta);
    const solto = performance.now();
    await idle(50);
    if (!sigue()) return null;
    dura = Math.min(TANDA_LENTA, Math.max(TANDA, (performance.now() - solto) * PARTE));
  }
}

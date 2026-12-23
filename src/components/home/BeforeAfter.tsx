import { useId, useState } from "react";
import type { BeforeAfterPair } from "@/data/beforeAfter";
import { Barras } from "@/components/sitio/Barras";

/**
 * Comparador antes / después. Un control deslizante transparente cubre toda la imagen: así funciona con
 * mouse, dedo y teclado (flechas) sin código de arrastre propio.
 */
export function BeforeAfter({ pair }: { pair: BeforeAfterPair }) {
  const [position, setPosition] = useState(50);
  const id = useId();
  return (
    <figure>
      <div className="relative aspect-[4/3] w-full select-none overflow-hidden bg-card">
        <img src={pair.after} alt={pair.afterAlt} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
        <img src={pair.before} alt={pair.beforeAlt} loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }} />
        <span className="rotulo absolute left-0 top-0 bg-background px-3 py-1.5">Antes</span>
        <span className="rotulo absolute right-0 top-0 bg-background px-3 py-1.5">Después</span>
        <input
          id={id}
          type="range"
          min={0}
          max={100}
          step={1}
          value={position}
          onChange={(event) => setPosition(Number(event.target.value))}
          aria-label="Comparar antes y después: deslizá para ver cada imagen"
          aria-valuetext={`${position} % de la imagen del antes`}
          className="ba-range peer absolute inset-0 size-full cursor-ew-resize touch-pan-y opacity-0"
        />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-primary peer-focus-visible:w-2" style={{ left: `${position}%` }}>
          <span className="absolute left-1/2 top-1/2 flex h-11 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-2 bg-primary text-primary-foreground"><Barras hacia="izquierda" /><Barras /></span>
        </span>
      </div>
      {pair.caption && <figcaption className="mt-3 text-muted-foreground">{pair.caption}</figcaption>}
    </figure>
  );
}

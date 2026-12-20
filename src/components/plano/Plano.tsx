import type { CSSProperties, ReactNode } from "react";

/**
 * Piezas del lenguaje "Plano a obra": cotas, marcas de lámina y rótulos.
 * Son decorativas salvo el texto de la cota, que puede llevar un dato real (por ejemplo "60 m²").
 * Los datos siempre salen de src/data; acá no se escribe ninguna cifra.
 */

/** Cota horizontal: ⟋──── valor ────⟋. Si `label` es decorativo, pasá `decorative`. */
export function Cota({
  label,
  className = "",
  delay = 0,
  decorative = false,
}: {
  label: ReactNode;
  className?: string;
  delay?: number;
  decorative?: boolean;
}) {
  const style = delay ? ({ "--d": `${delay}ms` } as CSSProperties) : undefined;
  return (
    <div className={`cota ${className}`} aria-hidden={decorative || undefined}>
      <span aria-hidden="true" className="cota-line" style={style} />
      <span className="cota-value plano-label">{label}</span>
      <span aria-hidden="true" className="cota-line" style={style} />
    </div>
  );
}

/** Cota vertical, para el borde de una lámina. Siempre decorativa. */
export function CotaVertical({ label, className = "" }: { label: ReactNode; className?: string }) {
  return (
    <div aria-hidden="true" className={`cota-v ${className}`}>
      <span className="cota-line" />
      <span className="cota-value plano-label">{label}</span>
      <span className="cota-line" />
    </div>
  );
}

/** Marcas de corte en las cuatro esquinas. Va dentro de un elemento con clase `sheet`. */
export function SheetMarks() {
  return (
    <>
      <span aria-hidden="true" className="sheet-mark sheet-mark--tl" />
      <span aria-hidden="true" className="sheet-mark sheet-mark--tr" />
      <span aria-hidden="true" className="sheet-mark sheet-mark--bl" />
      <span aria-hidden="true" className="sheet-mark sheet-mark--br" />
    </>
  );
}

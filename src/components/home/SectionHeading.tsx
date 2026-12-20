import type { ReactNode } from "react";
import { Words } from "@/lib/motion";

type SectionHeadingProps = {
  eyebrow: string;
  title: string;
  /** Id del `h2` (para `aria-labelledby` de la sección). */
  id: string;
  /** Número de lámina de la sección ("01", "02"…), en el lenguaje "Plano a obra". */
  sheet?: string;
  className?: string;
  children?: ReactNode;
};

/**
 * Encabezado de sección como cabecera de lámina: número de lámina, rótulo y título.
 * Hereda el color de la superficie donde esté (clara u oscura).
 */
export function SectionHeading({ eyebrow, title, id, sheet, className = "", children }: SectionHeadingProps) {
  return (
    <div className={className}>
      <p className="plano-label flex items-center gap-3 text-primary">
        {sheet && <span className="inline-flex items-center border border-current px-1.5 py-0.5">Lámina {sheet}</span>}
        <span aria-hidden="true" className="h-px w-8 bg-current opacity-60" />
        {eyebrow}
      </p>
      <h2 id={id} className="mt-6 max-w-4xl font-display text-4xl font-semibold leading-[1.02] tracking-[-0.02em] sm:text-5xl lg:text-[3.75rem]"><Words text={title} /></h2>
      {children}
    </div>
  );
}

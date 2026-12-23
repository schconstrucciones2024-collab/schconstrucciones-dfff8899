import { useRef, type CSSProperties } from "react";
import { Reveal, useSectionProgress } from "@/lib/motion";

const STEPS = [
  ["Primer contacto", "Conocemos tu idea, necesidades y objetivos."],
  ["Planificación", "Evaluamos el proyecto, sus características y posibilidades."],
  ["Presupuestación", "Presentamos una propuesta clara y detallada."],
  ["Ejecución", "Desarrollamos los trabajos con organización y seguimiento."],
  ["Entrega", "Finalizamos la obra y verificamos sus terminaciones."],
];

/** El proceso sube: cada etapa es un pilar más alto que el anterior, y se levantan a medida que la sección avanza. */
export function Process() {
  const listRef = useRef<HTMLOListElement>(null);
  useSectionProgress(listRef);
  return (
    <section id="proceso" data-tema="noche" aria-labelledby="proceso-title" className="relative overflow-hidden pt-[var(--aire)]">
      <div className="lienzo relative">
        <Reveal className="proceso-cabeza">
          <h2 id="proceso-title" className="titulo-1">De la primera idea a la entrega.</h2>
          <p className="bajada mt-6 max-w-[40ch] text-muted-foreground">Materiales y pagos organizados según las etapas de ejecución acordadas. Trabajamos por avance de obra: cobramos lo ejecutado.</p>
        </Reveal>
        <ol ref={listRef} className="proceso">
          {STEPS.map(([titulo, texto], i) => (
            <li key={titulo} style={{ "--i": i } as CSSProperties}>
              <div className="proceso-texto">
                <h3 className="titulo-4">{titulo}</h3>
                <p className="mt-1.5 text-muted-foreground">{texto}</p>
              </div>
              <span aria-hidden="true" className="proceso-pilar"><i>{i + 1}</i></span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

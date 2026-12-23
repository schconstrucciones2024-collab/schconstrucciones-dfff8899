import type { CSSProperties } from "react";
import { capital } from "@/lib/texto";
import { estimateFor, formatUSD, type Category, type CategoryId } from "@/lib/cotizador";
import { capasDe, diferencias, type Cotizacion } from "./capas";

/** Las opciones del sistema, una tabla por cada una, cortadas al largo de lo que cuestan con todo lo elegido. */
export function Comparacion({
  categories,
  elegida,
  onElegir,
  ...c
}: Cotizacion & {
  categories: Category[];
  elegida: CategoryId;
  onElegir: (id: CategoryId) => void;
}) {
  const filas = categories.map((category) => ({
    category,
    m2: c.areas[category.id] ?? 0,
    base: estimateFor(category, c.areas[category.id] ?? 0),
    ...capasDe(c, category),
  }));
  // Si alguna tiene algo a cotizar aparte, el largo compara la obra base.
  const largo = (f: (typeof filas)[number]) => f.total ?? f.base;
  const mayor = Math.max(1, ...filas.map(largo));
  const iguales = filas.every((f) => f.m2 === filas[0].m2);
  return (
    <>
      <ul className="comparacion">
        {filas.map((f) => (
          <li key={f.category.id} data-elegida={f.category.id === elegida}>
            <div
              className="comparacion-tabla"
              style={{ "--largo": largo(f) / mayor } as CSSProperties}
            >
              <b className="titulo-4">{capital(f.category.name)}</b>
              <b className="titulo-4 cifras">
                {f.total === null ? "A cotizar" : formatUSD(f.total)}
              </b>
            </div>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <p className="rotulo cifras text-muted-foreground">
                {f.capas
                  .filter((capa) => capa.puesta)
                  .map(
                    (capa) =>
                      `${capa.nombre} ${capa.texto}${capa.id === "obra" ? ` (${capa.detalle}/m²)` : ""}`,
                  )
                  .join(" + ")}
              </p>
              {f.category.id === elegida ? (
                <span className="rotulo">Es la que elegiste</span>
              ) : (
                <button
                  type="button"
                  onClick={() => onElegir(f.category.id)}
                  className="rotulo enlace min-h-8 cursor-pointer"
                >
                  Elegir {capital(f.category.name)}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-6 max-w-[70ch] text-muted-foreground" aria-live="polite">
        {iguales ? (
          <p>
            Con los mismos metros,{" "}
            {diferencias(filas.map((f) => ({ nombre: capital(f.category.name), base: f.base })))}.
          </p>
        ) : (
          <p>
            Cada opción tiene sus propios metros, así que la diferencia no se debe solo a la
            terminación.
          </p>
        )}
      </div>
    </>
  );
}

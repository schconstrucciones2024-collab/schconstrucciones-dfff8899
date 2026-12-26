import type { CSSProperties } from "react";
import { Plus } from "lucide-react";
import { Barras } from "@/components/sitio/Barras";
import { BotonEnlace } from "@/components/sitio/Boton";
import { estiloDe } from "@/components/sitio/Titular";
import type { ExtraId } from "@/config/extras";
import { capital } from "@/lib/texto";
import { renglon } from "@/lib/titular";
import { SYSTEMS, formatUSD, type Category } from "@/lib/cotizador";
import { CopiarResumen } from "./CopiarResumen";
import { capasDe, type Cotizacion } from "./capas";

type Props = Cotizacion & { category: Category };

/**
 * La cuenta, capa por capa: una pila que crece de abajo hacia arriba, como la casa. El alto de cada tabla es proporcional a
 * lo que suma; las que todavía no están se ofrecen para agregar.
 */
export function Cuenta({
  category,
  whatsapp,
  resumen,
  onExtra,
  ...c
}: Props & { whatsapp: string; resumen: () => string; onExtra: (id: ExtraId) => void }) {
  const { capas, total, hayExtras } = capasDe(c, category);
  const m2 = c.areas[category.id] ?? 0;
  const precio = total === null ? "A cotizar" : formatUSD(total);
  return (
    <aside id="cuenta" data-tema="noche" className="cuenta" aria-labelledby="cuenta-title">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="cuenta-title" className="titulo-3">
          {capital(category.name)}
        </h2>
        <p className="rotulo cifras text-muted-foreground">
          {SYSTEMS[c.system].name}, {m2} m²
        </p>
      </div>

      <dl className="cuenta-capas">
        {capas.map((capa) => {
          const fija = capa.id === "obra" || capa.id === "logistica";
          return (
            <div
              key={capa.id}
              data-capa={capa.id}
              data-puesta={capa.puesta}
              className="cuenta-capa"
              style={{ "--peso": capa.puesta ? (capa.valor ?? 0) : 0 } as CSSProperties}
            >
              <dt>
                {capa.puesta || fija ? (
                  capa.nombre
                ) : (
                  <a href="#extras" onClick={() => onExtra(capa.id as ExtraId)}>
                    <Plus size={16} aria-hidden="true" />
                    Sumar {capa.nombre.toLocaleLowerCase("es")}
                  </a>
                )}
                {(capa.puesta || fija) && <span>{capa.detalle}</span>}
              </dt>
              {capa.puesta && <dd className="cifras">{capa.texto}</dd>}
            </div>
          );
        })}
      </dl>

      <div className="cuenta-pie" aria-live="polite" aria-atomic="true">
        <p className="rotulo text-muted-foreground">
          {hayExtras ? "Inversión estimada con extras" : "Inversión estimada"}
        </p>
        <p className="mt-3">
          <span className="sr-only">{precio}</span>
          <span aria-hidden="true" className="tablas">
            <span className="tabla" style={estiloDe(renglon(precio, 13))}>
              {precio}
            </span>
          </span>
        </p>
        {total === null && (
          <p className="rotulo mt-3">Hay algo que se cotiza aparte: SCH te confirma el total.</p>
        )}
      </div>
      <BotonEnlace href={whatsapp} className="w-full">
        Pedir presupuesto
      </BotonEnlace>
      <CopiarResumen texto={resumen} etiqueta="Copiar resumen" />
      <p className="cuenta-legal">
        Estimación según la superficie y la tarifa por metro cuadrado. El presupuesto definitivo lo
        confirma SCH según las características y el alcance de cada proyecto.
      </p>
    </aside>
  );
}

/** En el celular la cuenta completa queda al final: mientras tanto, el total va siempre a la vista. */
export function CuentaBarra({ category, ...c }: Props) {
  const { total } = capasDe(c, category);
  return (
    <a href="#cuenta" data-tema="noche" className="cuenta-barra">
      <span>
        <span className="rotulo block text-muted-foreground">
          {capital(category.name)}, {c.areas[category.id]} m²
        </span>
        <b className="cifras titulo-3 block">{total === null ? "A cotizar" : formatUSD(total)}</b>
      </span>
      <span className="flex items-center gap-3 font-semibold">
        Ver la cuenta <Barras hacia="abajo" />
      </span>
    </a>
  );
}

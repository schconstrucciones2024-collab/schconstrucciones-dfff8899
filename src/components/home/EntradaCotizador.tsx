import { useId, useState, type CSSProperties } from "react";
import {
  DEFAULT_LOGISTICS,
  SYSTEMS,
  buildWhatsAppUrl,
  createAreas,
  estimateFor,
  formatUSD,
  nextBonusHint,
  rateFor,
  volumeBonus,
  type Category,
  type SystemId,
} from "@/lib/cotizador";
import { TRADICIONAL_TEXTOS } from "@/config/tradicional";
import { capital } from "@/lib/texto";
import { Reveal } from "@/lib/motion";
import { renglon } from "@/lib/titular";
import { estiloDe } from "@/components/sitio/Titular";
import { BotonEnlace, BotonPagina } from "@/components/sitio/Boton";
import { Regla } from "@/components/cotizador/Regla";
import "./entradas.css";

/** Hasta dónde llega la regla de la home. El cotizador completo va hasta 500 m². */
const REGLA_MAX = 200;
const MARCAS = [10, 50, 100, 150, 200];

const OPCIONES = (Object.keys(SYSTEMS) as SystemId[]).map((id) => ({
  id,
  nombre: SYSTEMS[id].name,
  categorias: SYSTEMS[id].categories,
}));

/** El precio a la vista: se mueven los metros y el número se estira o se angosta para ocupar siempre el mismo largo. */
export function EntradaCotizador() {
  const id = useId();
  const [m2, setM2] = useState(60);
  const [elegida, setElegida] = useState<{ sistema: SystemId; categoria: Category }>({
    sistema: "woodframe",
    categoria: SYSTEMS.woodframe.categories[1],
  });
  const { sistema, categoria } = elegida;

  const total = estimateFor(categoria, m2);
  const tarifa = rateFor(categoria.id, categoria.price, m2);
  const bono = volumeBonus(categoria, m2);
  const pista = nextBonusHint(categoria, m2);
  const precio = formatUSD(total);

  return (
    <section
      id="cotizar"
      data-tema="sol"
      aria-labelledby="cotizar-title"
      className="entrada-precio"
    >
      <span id="cotiza" aria-hidden="true" />
      <div className="lienzo">
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
          <Reveal as="h2" id="cotizar-title" className="titulo-1">
            Cotizá tu casa
          </Reveal>
          <p className="titulo-4 cifras">
            {SYSTEMS[sistema].name}, {capital(categoria.name)}, {m2} m²
          </p>
        </div>

        <output htmlFor={`${id}-m2`} className="precio">
          <span className="sr-only">Inversión estimada: {precio}</span>
          <span aria-hidden="true" className="tablas">
            <span className="tabla" style={estiloDe(renglon(precio, 12.6))}>
              {precio}
            </span>
          </span>
        </output>

        <div className="mt-[clamp(2rem,3.6vw,3.6rem)]">
          <Regla
            id={`${id}-m2`}
            m2={m2}
            max={REGLA_MAX}
            marcas={MARCAS}
            valor={`${m2} metros cuadrados, ${precio}`}
            onChange={setM2}
          />
        </div>

        <fieldset className="tarifas">
          <legend className="sr-only">Sistema y terminación</legend>
          {OPCIONES.map((opcion) => (
            <div
              key={opcion.id}
              role="group"
              aria-label={opcion.nombre}
              style={{ "--cuantas": opcion.categorias.length } as CSSProperties}
            >
              <p aria-hidden="true" className="rotulo mb-2.5">
                {opcion.nombre}
              </p>
              <div className="tarifas-fila">
                {opcion.categorias.map((c) => (
                  <label key={c.id} className="tarifa">
                    <input
                      type="radio"
                      name={`${id}-terminacion`}
                      checked={categoria.id === c.id}
                      onChange={() => setElegida({ sistema: opcion.id, categoria: c })}
                      className="sr-only"
                    />
                    <b className="titulo-4">{capital(c.name)}</b>
                    <span className="cifras">{formatUSD(rateFor(c.id, c.price, m2))}/m²</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </fieldset>

        <div className="mt-8 grid items-start gap-x-16 gap-y-8 lg:mt-10 lg:grid-cols-12">
          <div className="min-h-[7.5rem] max-w-[62ch] lg:col-span-6" aria-live="polite">
            <p>{categoria.description}</p>
            {bono ? (
              <p className="mt-3 font-semibold">
                {TRADICIONAL_TEXTOS.bonificacion(bono.discount)} Pagás {formatUSD(tarifa)}/m² y
                ahorrás {formatUSD(bono.saving)}.
              </p>
            ) : (
              pista && <p className="mt-3 font-semibold">{pista}</p>
            )}
          </div>
          <div className="lg:col-span-6">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:gap-3 lg:justify-end">
              <BotonPagina to="/cotizar" search={{ sistema, terminacion: categoria.id, m2 }}>
                Ver qué incluye y sumar extras
              </BotonPagina>
              <BotonEnlace
                aspecto="linea"
                hacia={null}
                href={buildWhatsAppUrl(
                  { ...createAreas(), [categoria.id]: m2 },
                  DEFAULT_LOGISTICS,
                  sistema,
                  categoria.id,
                )}
              >
                Consultar esta opción
              </BotonEnlace>
            </div>
            <p className="rotulo mt-5 max-w-[60ch] text-muted-foreground lg:ml-auto lg:text-right">
              Estimación por superficie y tarifa por metro cuadrado, para obras en Punta del Diablo.
              El presupuesto definitivo lo confirma SCH según cada proyecto.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

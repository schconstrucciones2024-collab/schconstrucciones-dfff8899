import { useId, useState, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { Reveal } from "@/lib/motion";
import { capital } from "@/lib/texto";
import { Titular } from "@/components/sitio/Titular";
import { BotonEnlace, BotonPagina } from "@/components/sitio/Boton";
import { EXTRAS_TEXTOS, type ExtraId } from "@/config/extras";
import { DEFAULT_DECK, normalizeDeck, type DeckConfig } from "@/config/deck";
import { DEFAULT_PAINT, PAINT_TEXTOS, estimatePaintSurfaces, normalizePaint, type PaintConfig } from "@/config/paint";
import { DEFAULT_PARRILLERO, normalizeParrillero, type ParrilleroConfig } from "@/config/parrillero";
import { TRADICIONAL_TEXTOS } from "@/config/tradicional";
import {
  AREA_CONSULT_URL, AREA_MAX, AREA_MIN, DEFAULT_LOGISTICS, SYSTEMS, buildSummary, buildWhatsAppUrl, clampArea, createAreas, estimateFor,
  formatUSD, nextBonusHint, rateFor, updateAreas, volumeBonus, type CategoryId, type LogisticsSelection, type SystemId,
} from "@/lib/cotizador";
import type { Busqueda } from "./busqueda";
import { Comparacion } from "./Comparacion";
import { CopiarResumen } from "./CopiarResumen";
import { Cuenta, CuentaBarra } from "./Cuenta";
import { ExtrasSection } from "./ExtrasSection";
import { BonusNote } from "./PrecioTradicional";
import { Regla } from "./Regla";
import { ZonaObra } from "./ZonaObra";
import "./cotizador.css";

const MARCAS = [10, 100, 200, 300, 400, 500];
const SISTEMAS = Object.keys(SYSTEMS) as SystemId[];
/** La opción con la que arranca cada sistema: la del medio de la lista en woodframe y la de mayor terminación en tradicional. */
const ARRANQUE: Record<SystemId, CategoryId> = { woodframe: "moderna", tradicional: "clasica" };
/** Metros de arranque: los mismos que muestra la home. */
const M2_INICIAL = 60;

/** En woodframe las tres opciones son iguales por fuera: se muestra lo que cambia, el interior. */
const imagenDe = (s: SystemId, c: CategoryId) => (s === "woodframe" ? `interior-${c}` : `${c}-720`);

/** `inicio`: lo que se eligió en la home antes de entrar. */
export function Cotizador({ inicio = {} }: { inicio?: Busqueda }) {
  const id = useId();
  const [sistema, setSistema] = useState<SystemId>(inicio.sistema ?? "woodframe");
  const [elegidas, setElegidas] = useState<Record<SystemId, CategoryId>>(() => ({
    ...ARRANQUE,
    ...(inicio.sistema && inicio.terminacion ? { [inicio.sistema]: inicio.terminacion } : {}),
  }));
  const [areas, setAreas] = useState(() => {
    const m2 = inicio.m2 ?? M2_INICIAL;
    return Object.fromEntries(Object.keys(createAreas()).map((c) => [c, m2])) as Record<CategoryId, number>;
  });
  // De entrada los metros valen para todas las opciones, así se comparan entre sí. Se pueden separar.
  const [porOpcion, setPorOpcion] = useState(false);
  const [logistica, setLogistica] = useState<LogisticsSelection>(DEFAULT_LOGISTICS);
  // Los extras arrancan apagados y no cambian ningún precio de la vivienda.
  const [deck, setDeck] = useState<DeckConfig>(DEFAULT_DECK);
  const [pintura, setPintura] = useState<PaintConfig>(DEFAULT_PAINT);
  const [parrillero, setParrillero] = useState<ParrilleroConfig>(DEFAULT_PARRILLERO);
  const [extra, setExtra] = useState<ExtraId>("deck");

  const config = SYSTEMS[sistema];
  const categorias = config.categories;
  const categoria = categorias.find((c) => c.id === elegidas[sistema]) ?? categorias[0];
  const m2 = areas[categoria.id];
  const bono = volumeBonus(categoria, m2);

  const cambiaMetros = (de: CategoryId, valor: number) => setAreas((prev) => updateAreas(prev, sistema, de, valor, !porOpcion));
  const separa = (si: boolean) => {
    setPorOpcion(si);
    // Al volver a juntarlos, mandan los metros de la opción elegida.
    if (!si) setAreas((prev) => updateAreas(prev, sistema, categoria.id, prev[categoria.id], true));
  };
  const elige = (c: CategoryId) => setElegidas((prev) => ({ ...prev, [sistema]: c }));

  const cotizacion = { areas, logistics: logistica, system: sistema, deck, paint: pintura, parrillero };
  const whatsapp = (de?: CategoryId) => buildWhatsAppUrl(areas, logistica, sistema, de, deck, pintura, parrillero);
  const resumen = (de?: CategoryId) => () => buildSummary(areas, logistica, sistema, de, deck, pintura, parrillero);

  return (
    <section id="cotizar" data-tema="claro" className="cotizador" aria-labelledby="cotiza-title">
      <div className="cotizador-pasos">
        <Titular as="h1" id="cotiza-title" texto="Cotizá tu casa" lineas={["Cotizá tu casa"]} alto={9.4} celular={{ lineas: ["Cotizá", "tu casa"], alto: 17 }} />
        <p className="bajada mt-[clamp(1.5rem,2.4vw,2.25rem)] max-w-[56ch]">Elegí el sistema, los metros y la terminación. La cuenta se arma capa por capa y ves qué suma cada cosa.</p>

        <Paso titulo="¿Cómo la construimos?" className="!mt-[clamp(2.25rem,3.6vw,3.5rem)]">
          <div role="group" aria-label="Sistema de construcción" className="cotizador-sistemas">
            {SISTEMAS.map((s) => {
              const desde = SYSTEMS[s].categories.reduce((a, b) => (b.price < a.price ? b : a));
              return (
                <button key={s} type="button" aria-pressed={sistema === s} onClick={() => setSistema(s)}>
                  <b className="titulo-4">{SYSTEMS[s].name}</b>
                  <span className="cifras">Desde <span className="whitespace-nowrap">{formatUSD(rateFor(desde.id, desde.price, areas[desde.id]))}/m²</span></span>
                </button>
              );
            })}
          </div>
        </Paso>

        <Paso
          titulo={porOpcion ? `¿Cuántos metros en ${capital(categoria.name)}?` : "¿Cuántos metros?"}
          al={<Metros id={`${id}-exactos`} etiqueta="Metros exactos" m2={m2} onChange={(v) => cambiaMetros(categoria.id, v)} />}
        >
          <Regla id={`${id}-m2`} m2={m2} max={AREA_MAX} marcas={MARCAS} valor={`${m2} metros cuadrados`} onChange={(v) => cambiaMetros(categoria.id, v)} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-1">
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" checked={porOpcion} onChange={(e) => separa(e.target.checked)} className="size-5" />
              Usar distintos metros en cada opción
            </label>
            <p className="rotulo text-muted-foreground">¿Más de {AREA_MAX} m²? <a href={AREA_CONSULT_URL} target="_blank" rel="noopener noreferrer" className="enlace text-foreground">Consultalo con SCH</a></p>
          </div>
        </Paso>

        <Paso titulo="Elegí la terminación">
          <fieldset className="opciones" data-cuantas={categorias.length}>
            <legend className="sr-only">Terminación</legend>
            {categorias.map((c) => (
              <div key={c.id} className="opcion">
                <label>
                  <input type="radio" name={`${id}-terminacion`} checked={categoria.id === c.id} onChange={() => elige(c.id)} className="sr-only" />
                  <img src={`/images/disenador/${imagenDe(sistema, c.id)}.webp`} width={720} height={600} alt="" loading="lazy" decoding="async" />
                  <span className="opcion-datos">
                    <b className="titulo-4">{capital(c.name)}</b>
                    <span className="cifras">{formatUSD(rateFor(c.id, c.price, areas[c.id]))}/m²</span>
                    <strong className="cifras titulo-4">{formatUSD(estimateFor(c, areas[c.id]))}</strong>
                  </span>
                  <span className="opcion-texto">{c.interior}</span>
                </label>
                {porOpcion && <Metros id={`${id}-${c.id}`} etiqueta={`Metros de ${capital(c.name)}`} m2={areas[c.id]} onChange={(v) => cambiaMetros(c.id, v)} tema={categoria.id === c.id ? "noche" : undefined} />}
              </div>
            ))}
          </fieldset>
          <div className="mt-6 max-w-[70ch]" aria-live="polite">
            <p>{categoria.description}</p>
            <BonusNote bonus={bono} hint={nextBonusHint(categoria, m2)} />
          </div>
          <p className="rotulo mt-4 max-w-[70ch] text-tenue">
            {sistema === "woodframe" && "Las tres llevan siding por fuera, modificable según tu proyecto. "}
            Las imágenes son vistas ilustrativas del diseñador 3D, no obras de SCH.
          </p>
        </Paso>

        <Paso titulo="¿Dónde se construye?">
          <ZonaObra selection={logistica} onChange={setLogistica} />
        </Paso>

        <Paso id="extras" titulo={EXTRAS_TEXTOS.titulo}>
          <ExtrasSection
            variant="page"
            idPrefix="cotiza-extras"
            active={extra}
            onActive={setExtra}
            logistics={logistica}
            deck={deck}
            onDeckChange={(patch) => setDeck((prev) => normalizeDeck({ ...prev, ...patch }))}
            paint={pintura}
            onPaintChange={(patch) => setPintura((prev) => normalizePaint({ ...prev, ...patch }))}
            parrillero={parrillero}
            onParrilleroChange={(patch) => setParrillero((prev) => normalizeParrillero({ ...prev, ...patch }))}
            paintOptions={[{ finish: categoria.id, name: capital(categoria.name), surfaces: estimatePaintSurfaces(m2, sistema) }]}
            paintNota={PAINT_TEXTOS.superficieEstimada}
          />
        </Paso>

        <Paso titulo={`Compará las ${config.count} opciones`}>
          <Comparacion {...cotizacion} categories={categorias} elegida={categoria.id} onElegir={elige} />
          <div className="mt-8 flex flex-wrap items-start gap-x-6 gap-y-3">
            <BotonEnlace aspecto="linea" href={whatsapp()}>Consultar por las {config.count}</BotonEnlace>
            <CopiarResumen texto={resumen()} etiqueta={`Copiar las ${config.count}`} />
          </div>
        </Paso>

        <Paso titulo="Qué incluye el precio y qué no">
          <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[7fr_5fr]">
            <div>
              <h3 className="titulo-4">Incluido en todas las opciones</h3>
              <ul className="mt-4 divide-y divide-border border-y border-border">
                {config.included.map((t) => <li key={t} className="flex gap-3.5 py-3"><Check size={20} className="mt-0.5 shrink-0 text-acento" aria-hidden="true" />{t}</li>)}
              </ul>
            </div>
            <div>
              <h3 className="titulo-4">Se evalúa por separado</h3>
              <ul className="mt-4 divide-y divide-border border-y border-border">
                {config.excluded.map((t) => <li key={t} className="flex gap-3.5 py-3"><X size={20} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />{t}</li>)}
              </ul>
              <p className="mt-4 text-muted-foreground">{EXTRAS_TEXTOS.nota}</p>
              {sistema === "tradicional" && <p className="mt-3 text-muted-foreground">{TRADICIONAL_TEXTOS.exclusiones}</p>}
            </div>
          </div>
        </Paso>

        <div className="cotizador-cierre">
          <div>
            <h2 className="titulo-3">¿Querés verla antes de decidir?</h2>
            <p className="mt-2 max-w-[48ch] text-muted-foreground">En el diseñador armás la casa en 3D, con sus paredes, aberturas y techo, y el precio te acompaña.</p>
          </div>
          <BotonPagina to="/disenar">Diseñar en 3D</BotonPagina>
        </div>

        <CuentaBarra {...cotizacion} category={categoria} />
      </div>

      <Cuenta {...cotizacion} category={categoria} whatsapp={whatsapp(categoria.id)} resumen={resumen(categoria.id)} onExtra={setExtra} />
    </section>
  );
}

/** Un tramo del cotizador: título, algo opcional a la derecha y el control. */
function Paso({ id, titulo, al, className = "", children }: { id?: string; titulo: string; al?: ReactNode; className?: string; children: ReactNode }) {
  const propio = useId();
  return (
    <section id={id} aria-labelledby={propio} className={`cotizador-paso ${className}`}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <Reveal as="h2" id={propio} className="titulo-3">{titulo}</Reveal>
        {al}
      </div>
      {children}
    </section>
  );
}

/**
 * Los metros, escritos. Mientras se escribe se acepta cualquier número válido; al salir vuelve al rango permitido.
 * Dentro de la opción elegida, que es negra, el campo va sobre `noche`: así su borde, su foco y su error se ven.
 */
function Metros({ id, etiqueta, m2, onChange, tema }: { id: string; etiqueta: string; m2: number; onChange: (m2: number) => void; tema?: "noche" | undefined }) {
  const [borrador, setBorrador] = useState<string | null>(null);
  const n = Number(borrador);
  const invalido = borrador !== null && (borrador.trim() === "" || !Number.isFinite(n) || n < AREA_MIN || n > AREA_MAX);
  const cierra = () => {
    if (borrador === null) return;
    if (borrador !== "") onChange(clampArea(borrador));
    setBorrador(null);
  };
  return (
    <div className="metros" data-tema={tema}>
      <label htmlFor={id} className="rotulo text-muted-foreground">{etiqueta}</label>
      <span className="metros-campo">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={AREA_MIN}
          max={AREA_MAX}
          step={1}
          value={borrador ?? m2}
          aria-invalid={invalido}
          aria-describedby={invalido ? `${id}-error` : undefined}
          onChange={(e) => {
            const v = e.target.value;
            setBorrador(v);
            if (v !== "" && Number.isInteger(Number(v)) && Number(v) >= AREA_MIN && Number(v) <= AREA_MAX) onChange(Number(v));
          }}
          onBlur={cierra}
          onKeyDown={(e) => { if (e.key === "Enter") cierra(); }}
        />
        <span aria-hidden="true">m²</span>
      </span>
      {invalido && <p id={`${id}-error`} role="alert" className="metros-error rotulo text-destructive">Entre {AREA_MIN} y {AREA_MAX} m²</p>}
    </div>
  );
}

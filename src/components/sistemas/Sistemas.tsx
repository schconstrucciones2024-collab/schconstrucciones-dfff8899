import { lazy, Suspense, useEffect, useId, useMemo, useReducer, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { ClientOnly } from "@tanstack/react-router";
import { ArrowLeftRight, Eye, EyeOff, Focus, Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { Reveal } from "@/lib/motion";
import { pareja, renglon } from "@/lib/titular";
import { Barras, Cargando } from "@/components/sitio/Barras";
import { Resguardo } from "@/components/sitio/Resguardo";
import { SECTION_COPY, SYSTEMS, type LayerInfo, type OptionDef, type SystemId, type WallMaterialKind } from "@/config/wallSystems";
import { hayWebgl } from "@/lib/webgl";
import { VIEWS, initialWallState, layersInUse, optionsOf, wallReducer, type Side } from "@/lib/wallState";
import "./sistemas.css";

const WallViewer = lazy(() => import("./WallViewer"));
/** La misma pared, dibujada en 2D, para los equipos que no pueden con el 3D. */
const ParedPlana = lazy(() => import("./ParedPlana"));

const SYSTEM_IDS: SystemId[] = ["woodframe", "tradicional"];
/** Cómo se escribe cada sistema en grande. */
const NOMBRES: Record<SystemId, string> = { woodframe: "Wood Frame", tradicional: "Tradicional" };

/** Los dos nombres comparten el renglón: el elegido se estira y el otro se angosta. En el celular va uno debajo del otro. */
const RENGLON = pareja(NOMBRES.woodframe, NOMBRES.tradicional, 6.5);
const estiloNombre = (i: 0 | 1): CSSProperties => {
  const elegido = renglon(NOMBRES[SYSTEM_IDS[i]!], 13);
  const otro = renglon(NOMBRES[SYSTEM_IDS[i]!], 8.9);
  return {
    "--ancho-si": RENGLON.elegida[i], "--cuerpo": RENGLON.cuerpo, "--corre": RENGLON.corrimiento[i],
    "--c-ancho-si": elegido.ancho, "--c-cuerpo-si": elegido.cuerpo, "--c-ancho-no": otro.ancho, "--c-cuerpo-no": otro.cuerpo,
  } as CSSProperties;
};

/** Material que se ve en la muestra de cada capa. */
function muestraDe(capa: string, o: Record<string, string>): WallMaterialKind {
  switch (capa) {
    case "interior": return o.interior === "yeso" || !o.interior ? "drywall" : (o.interior as WallMaterialKind);
    case "aislacion": return "lanaVidrio";
    case "osb": return "osb";
    case "membrana": return "membrana";
    case "exterior": return o.exterior === "tablas" ? "sidingAllwood" : o.exterior === "chapa" ? "chapa" : "sidingModerno";
    case "mamposteria": return o.masonry === "comun" ? "ladrilloComun" : "ladrilloHueco";
    case "revoqueInt": return "revoqueFino";
    case "revoqueExt": case "mortero": return "revoque";
    case "encadenadoH": case "encadenadoV": case "dintel": return "hormigon";
    default: return "maderaEstructural";
  }
}

/** Texto corto con lo elegido en una pared (para la leyenda al comparar). */
function summarize(system: SystemId, options: Record<string, string>): string {
  return SYSTEMS[system].options
    .map((o) => o.values.find((v) => v.value === options[o.key])?.label)
    .filter(Boolean)
    .join(" · ");
}

function OptionGroup({ def, value, onPick }: { def: OptionDef; value: string; onPick: (v: string) => void }) {
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (event: KeyboardEvent, index: number) => {
    const n = def.values.length;
    const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = (index + delta + n) % n;
    onPick(def.values[next]!.value);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-labelledby={id}>
      <p id={id} className="sr-only">{def.label}</p>
      <div className="grid gap-px bg-border">
        {def.values.map((v, i) => {
          const on = v.value === value;
          return (
            <button
              key={v.value}
              ref={(el) => { refs.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onPick(v.value)}
              onKeyDown={(e) => move(e, i)}
              className="capa-opcion"
            >
              <i aria-hidden="true" /> <span>{v.label}{v.hint && <span className="ml-2 text-tenue">({v.hint.toLowerCase()})</span>}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Una capa de la pared: muestra del material, nombre y, al abrirla, qué hace y las opciones que tiene. */
function Capa({ info, material, option, value, present, selected, hidden, onSelect, onToggle, onPick }: {
  info: LayerInfo; material: WallMaterialKind; option?: OptionDef; value: string; present: boolean; selected: boolean; hidden: boolean;
  onSelect: () => void; onToggle: () => void; onPick: (v: string) => void;
}) {
  const id = useId();
  return (
    <li className="capa" data-elegida={selected || undefined} data-falta={!present || undefined}>
      <div className="flex items-stretch">
        <button type="button" onClick={onSelect} aria-expanded={selected} aria-controls={id} className="flex min-h-[4.25rem] min-w-0 flex-1 items-center gap-4 py-2 pr-2 text-left">
          <img src={`/textures/${material}/muestra.webp`} alt="" width={112} height={112} loading="lazy" decoding="async" className="size-12 shrink-0 object-cover" />
          <span className="min-w-0 flex-1">
            <span className={`block leading-tight font-semibold ${hidden ? "text-muted-foreground line-through" : ""}`}>{info.name}</span>
            <span className="rotulo mt-0.5 block text-muted-foreground">{present ? info.short : "No se incluye con esta opción"}</span>
          </span>
          {option && <span className="rotulo shrink-0 text-acento">{option.values.length} opciones</span>}
        </button>
        <button
          type="button"
          onClick={onToggle}
          disabled={!present}
          aria-pressed={hidden}
          aria-label={hidden ? `Mostrar ${info.name}` : `Ocultar ${info.name}`}
          title={hidden ? "Mostrar capa" : "Ocultar capa"}
          className="flex w-12 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-acento disabled:opacity-35"
        >
          {hidden ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
        </button>
      </div>
      <div id={id} role="region" aria-label={info.name} inert={!selected} className="capa-detalle">
        <div className="overflow-hidden">
          <div className="space-y-4 pb-6 pl-16 pr-3">
            <p>{info.description}</p>
            {option && <OptionGroup def={option} value={value} onPick={onPick} />}
            <dl className="space-y-3 text-[1rem]">
              {([["Para qué sirve", info.role], ["Qué te aporta", info.benefit], ["Material", info.material], ["Textura", info.texture]] as const).map(([k, v]) => (
                <div key={k}><dt className="font-semibold">{k}</dt><dd className="text-muted-foreground">{v}</dd></div>
              ))}
            </dl>
            {info.optional && <p className="font-medium text-acento">{info.optional}</p>}
          </div>
        </div>
      </div>
    </li>
  );
}

export function Sistemas() {
  const [state, dispatch] = useReducer(wallReducer, undefined, () => initialWallState());
  const [near, setNear] = useState(false);
  const [presente, setPresente] = useState(false);
  /** La pared ya se dibujó con sus texturas: hasta entonces la tapa un telón. */
  const [estrenada, setEstrenada] = useState(false);
  const [failed, setFailed] = useState(false);
  const [mountKey, setMountKey] = useState(0);
  const [resetKey, setResetKey] = useState(0);
  const [zoom, setZoom] = useState({ n: 0, factor: 1 });
  /** En pantallas táctiles el 3D arranca "bloqueado" para no atrapar el scroll de la página: se activa con un toque. */
  const [locked, setLocked] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  /** Si la persona ya tocó algún control del visor, no se la "ayuda" con la separación inicial. */
  const touched = useRef(false);
  const explodeNow = useRef(0);

  // El visor 3D (y sus texturas) se descarga recién cuando la sección está por aparecer.
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const observer = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { if (!hayWebgl()) setFailed(true); setNear(true); observer.disconnect(); } }, { rootMargin: "500px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const el = holder.current;
    if (!el || !window.matchMedia("(pointer: coarse)").matches) return;
    setLocked(true);
    // al sacar el visor de la pantalla se vuelve a bloquear
    const observer = new IntersectionObserver((entries) => { if (entries.every((e) => !e.isIntersecting)) setLocked(true); });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // La cámara del visor hace su entrada recién cuando la pared está a la vista.
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setPresente(true);
          observer.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  explodeNow.current = state.explode;
  const armada = near && (estrenada || failed);

  // Una sola vez, cuando el visor ya se ve entero, las capas se separan solas hasta la mitad para mostrar que se pueden
  // abrir. No toma el scroll de la página: si la persona toca algo o prefiere menos movimiento, no pasa nada.
  useEffect(() => {
    const el = holder.current;
    if (!armada || !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      timer = setTimeout(() => { if (!touched.current && explodeNow.current === 0) dispatch({ type: "explode", value: 0.55 }); }, 900);
    }, { threshold: 0.6 });
    observer.observe(el);
    return () => { observer.disconnect(); if (timer) clearTimeout(timer); };
  }, [armada]);

  const def = SYSTEMS[state.system];
  const per = state.per[state.system];
  const editingOptions = optionsOf(state, state.compare ? state.editing : "A");
  const infos = useMemo(() => def.layers(editingOptions), [def, editingOptions]);
  const inUse = layersInUse(state);
  const optionsB = state.compare ? per.B : null;

  const onTabKey = (event: KeyboardEvent, index: number) => {
    const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const next = (index + delta + SYSTEM_IDS.length) % SYSTEM_IDS.length;
    dispatch({ type: "system", system: SYSTEM_IDS[next]! });
    tabs.current[next]?.focus();
  };

  const ariaLabel = `${failed ? "Dibujo interactivo" : "Visor 3D interactivo"} de una pared ${def.label}${state.compare ? " (comparando dos alternativas)" : ""}. Cada capa se puede seleccionar, ocultar y separar. Las mismas funciones están disponibles en la lista de capas.`;
  const separacion = Math.round(state.explode * 100);
  const pared = {
    system: state.system, optionsA: per.A, optionsB, hidden: per.hidden, selected: state.selected, explode: state.explode, view: state.view, resetKey, zoom, locked,
    onSelect: (id: string | null) => dispatch({ type: "select", id }),
  };

  return (
    <section id="sistemas" data-tema="noche" aria-labelledby="sistemas-title" className="pt-[var(--aire)]">
      <div className="lienzo">
        <div className="grid items-end gap-x-16 gap-y-6 lg:grid-cols-12">
          <Reveal as="h2" id="sistemas-title" className="titulo-2 lg:col-span-7">{SECTION_COPY.title}</Reveal>
          <Reveal as="p" delay={120} className="text-muted-foreground lg:col-span-5">{SECTION_COPY.subtitle}</Reveal>
        </div>

        <div role="tablist" aria-label="Sistema constructivo" className="nombres" style={{ "--hueco": RENGLON.hueco } as CSSProperties}>
          {SYSTEM_IDS.map((id, i) => {
            const on = state.system === id;
            return (
              <button
                key={id}
                ref={(el) => { tabs.current[i] = el; }}
                type="button"
                role="tab"
                id={`sistema-tab-${id}`}
                aria-selected={on}
                aria-controls="sistema-panel"
                aria-label={SYSTEMS[id].label}
                tabIndex={on ? 0 : -1}
                onClick={() => dispatch({ type: "system", system: id })}
                onKeyDown={(e) => onTabKey(e, i)}
                className="nombre"
                style={estiloNombre(i as 0 | 1)}
              >
                <span aria-hidden="true">{NOMBRES[id].toUpperCase()}</span>
              </button>
            );
          })}
        </div>
        <p aria-live="polite" className="bajada mt-5 flex flex-wrap items-center gap-x-8 gap-y-2">
          <span>{def.tagline}</span>
          <a href={state.system === "woodframe" ? "/woodframe" : "/construccion-tradicional"} className="enlace group inline-flex min-h-11 items-center gap-2.5 font-semibold text-acento">Precio y qué incluye <Barras /></a>
        </p>
      </div>

      <div id="sistema-panel" role="tabpanel" aria-labelledby={`sistema-tab-${state.system}`} className="escena">
        {/* Visor */}
        <div className="escena-visor">
          <div ref={holder} onPointerDownCapture={() => { touched.current = true; }} onKeyDownCapture={() => { touched.current = true; }} className="escena-caja">
            <div className="escena-arriba">
              <div role="group" aria-label="Vista de la cámara" className="escena-vistas">
                {VIEWS.map((v) => (
                  <button key={v.id} type="button" aria-pressed={state.view === v.id} onClick={() => { dispatch({ type: "view", view: v.id }); setResetKey((k) => k + 1); }}>{v.label}</button>
                ))}
              </div>
              <button type="button" role="switch" aria-checked={state.compare} onClick={() => dispatch({ type: "compare", on: !state.compare })} className="escena-comparar">
                <ArrowLeftRight aria-hidden="true" className="size-4" /> {state.compare ? "Dejar de comparar" : "Comparar dos paredes"}
              </button>
              {failed && (
                <div className="rotulo flex basis-full flex-wrap items-center gap-x-5 text-tenue">
                  <p>Este equipo no pudo abrir el modelo 3D, así que la pared está dibujada.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setFailed(false);
                      setEstrenada(false);
                      setMountKey((k) => k + 1);
                    }}
                    className="enlace min-h-11 cursor-pointer text-foreground"
                  >
                    Probar otra vez
                  </button>
                </div>
              )}
            </div>

            <div role="img" aria-label={ariaLabel} className="escena-lienzo">
              <ClientOnly fallback={null}>
                {near ? (
                  <Suspense fallback={null}>
                    {failed ? <ParedPlana {...pared} /> : (
                      <Resguardo key={mountKey} alFallar={() => setFailed(true)}>
                        <WallViewer
                          {...pared}
                          presente={presente && estrenada}
                          onReady={() => setEstrenada(true)}
                          onFail={() => setFailed(true)}
                        />
                      </Resguardo>
                    )}
                  </Suspense>
                ) : null}
              </ClientOnly>
            </div>
            {near && !failed && (
              <div className="escena-telon" data-levantado={estrenada || undefined}>
                {!estrenada && <Cargando texto="Armando la pared" />}
              </div>
            )}
            {locked && near && (
              <button type="button" onClick={() => setLocked(false)} className="absolute inset-0 flex items-end justify-center pb-24">
                <span className="boton boton--linea boton--chico bg-background/80">Tocá para mover el modelo</span>
              </button>
            )}

            <div className="escena-abajo">
              <label className="separador" style={{ "--v": `${separacion}%` } as CSSProperties}>
                <span className="flex justify-between font-semibold"><span>Armada</span><span>Capa por capa</span></span>
                <input type="range" min={0} max={100} step={1} value={separacion} aria-label="Separación de las capas" aria-valuetext={separacion === 0 ? "Pared armada" : `Capas separadas al ${separacion} %`} onChange={(e) => dispatch({ type: "explode", value: Number(e.target.value) / 100 })} />
              </label>
              <div className="flex shrink-0">
                {([["Acercar", ZoomIn, 0.8], ["Alejar", ZoomOut, 1.25]] as const).map(([label, Icon, factor]) => (
                  <button key={label} type="button" aria-label={label} title={label} onClick={() => setZoom((z) => ({ n: z.n + 1, factor }))} className="escena-icono"><Icon aria-hidden="true" className="size-5" /></button>
                ))}
                <button type="button" aria-label="Volver a encuadrar" title="Volver a encuadrar" onClick={() => setResetKey((k) => k + 1)} className="escena-icono"><Focus aria-hidden="true" className="size-5" /></button>
              </div>
            </div>
          </div>
        </div>

        {/* Capas: cada una con sus opciones y su ficha */}
        <div className="escena-capas">
          {state.compare && (
            <div className="fade-up mb-8" aria-live="polite">
              <p className="mb-3">Elegí qué pared querés cambiar:</p>
              <div className="grid gap-px bg-border">
                {(["A", "B"] as Side[]).map((side) => (
                  <button key={side} type="button" aria-pressed={state.editing === side} onClick={() => dispatch({ type: "editing", side })} className="capa-opcion">
                    <i aria-hidden="true" />
                    <span><b className="font-semibold">Pared {side}, {side === "A" ? "a la izquierda" : "a la derecha"}</b><span className="mt-0.5 block text-muted-foreground">{summarize(state.system, per[side])}</span></span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-4">
            <h3 className="titulo-4">De adentro hacia afuera</h3>
            {per.hidden.length > 0 && <button type="button" onClick={() => dispatch({ type: "showAll" })} className="enlace min-h-11 font-semibold text-acento">Mostrar todas</button>}
          </div>
          <p className="mt-1 text-muted-foreground">Tocá una capa, acá o en el modelo, para ver qué hace y cambiarla.</p>
          <ol className="mt-5 border-t border-border">
            {infos.map((info) => {
              const option = def.options.find((o) => o.layer === info.id);
              return (
                <Capa
                  key={info.id}
                  info={info}
                  material={muestraDe(info.id, editingOptions)}
                  option={option}
                  value={option ? editingOptions[option.key] ?? option.initial : ""}
                  // Una capa que esta opción no lleva se puede abrir igual si es la que permite volver a ponerla.
                  present={inUse.includes(info.id)}
                  selected={state.selected === info.id}
                  hidden={per.hidden.includes(info.id)}
                  onSelect={() => dispatch({ type: "select", id: state.selected === info.id ? null : info.id })}
                  onToggle={() => dispatch({ type: "toggleLayer", id: info.id })}
                  onPick={(v) => option && dispatch({ type: "option", key: option.key, value: v })}
                />
              );
            })}
          </ol>
          <button type="button" onClick={() => { dispatch({ type: "restore" }); setResetKey((k) => k + 1); }} className="enlace mt-6 inline-flex min-h-11 items-center gap-2.5 font-semibold">
            <Undo2 aria-hidden="true" className="size-4" /> Volver a la pared original
          </button>
        </div>
      </div>

      <div className="lienzo grid gap-x-16 gap-y-6 py-[var(--aire)] lg:grid-cols-12">
        <Reveal as="blockquote" className="titulo-3 lg:col-span-7">{SECTION_COPY.quote}</Reveal>
        <p className="text-tenue lg:col-span-5">{SECTION_COPY.disclaimer}</p>
      </div>
    </section>
  );
}

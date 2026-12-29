import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  Camera,
  Check,
  Cloud,
  Footprints,
  Layers3,
  Lightbulb,
  Loader2,
  Moon,
  Palette,
  RotateCw,
  Sun,
  TreePine,
  X,
} from "lucide-react";
import { useConfigurator, type ViewId } from "@/store/useConfigurator";
import { useEntorno, modeOf } from "@/store/useEntorno";
import { useRenderFx } from "@/store/useRenderFx";
import { PROFILES, QUALITY_IDS } from "@/lib/renderQuality";
import { useEffectiveFx } from "./useEffectiveFx";
import { PRESET_MAR, PRESET_PARRILLERO, PRESETS, type VistaId } from "@/lib/cameraViews";
import { HOUR_DAY, HOUR_NIGHT, formatHour } from "@/lib/skyModel";
import { TREE_KINDS, toWorld, treeInfo, type TreeKind } from "@/lib/vegetation";
import { CATEGORIES } from "@/lib/cotizador";
import { ESCENARIOS, GIROS, escenarioDe, fotoDeEntorno } from "@/config/escenarios";
import { MaterialsSheet } from "./MaterialsSheet";
import { useHouseVolume } from "./useHouseVolume";
import { useParrilleroSpot, verParrillero } from "./useParrilleroSpot";

/**
 * Barra de herramientas del visor: Cámara, Día/Noche, Materiales, Entorno, Vegetación, Iluminación y Visualización.
 * Cada botón abre su panel debajo de la barra (un panel a la vez; Escape lo cierra). Todo lo que hay en los paneles
 * ejecuta una acción real sobre el visor: no hay botones decorativos.
 */
type GroupId = "camara" | "dia" | "materiales" | "entorno" | "vegetacion" | "iluminacion" | "visualizacion";
const GROUPS: { id: GroupId; name: string; Icon: typeof Sun }[] = [
  { id: "camara", name: "Cámara", Icon: Camera },
  { id: "dia", name: "Día y noche", Icon: Sun },
  { id: "materiales", name: "Materiales", Icon: Palette },
  { id: "entorno", name: "Entorno", Icon: Cloud },
  { id: "vegetacion", name: "Vegetación", Icon: TreePine },
  { id: "iluminacion", name: "Iluminación", Icon: Lightbulb },
  { id: "visualizacion", name: "Visualización", Icon: Layers3 },
];
const VIEWS: { id: ViewId; name: string }[] = [
  { id: "exterior", name: "Exterior" },
  { id: "interior", name: "Interior" },
  { id: "corte", name: "Corte" },
  { id: "planta", name: "Planta" },
  { id: "recorrido", name: "Recorrido" },
];
/** Horas de los accesos directos: sol bajo de la mañana, sol bajo de la tarde y último resplandor, con las luces encendidas. */
const HORA_AMANECER = 6.5,
  HORA_ATARDECER = 17,
  HORA_ANOCHECER = 19.2;
const chip = (on: boolean) =>
  `inline-flex min-h-11 items-center gap-2 border px-3 text-xs font-semibold transition-[background-color,border-color,color] duration-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${on ? "border-elegido bg-elegido text-elegido-texto" : "border-border bg-background text-foreground hover:border-acento hover:text-acento"}`;

function Switch({ label, on, onChange, hint, disabled = false }: { label: string; on: boolean; onChange: (v: boolean) => void; hint?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on && !disabled} disabled={disabled} onClick={() => onChange(!on)} className={`${chip(on && !disabled)} w-full justify-between sm:w-auto ${disabled ? "cursor-not-allowed opacity-50" : ""}`}>
      <span className="text-left">{label}{hint ? <span className="block text-xs font-normal opacity-80">{hint}</span> : null}</span>
      <span aria-hidden="true" className={`relative h-5 w-9 shrink-0 rounded-full border ${on ? "border-elegido-texto/50 bg-elegido-texto/20" : "border-input bg-secondary"}`}>
        <span className={`absolute left-0.5 top-0.5 size-3.5 rounded-full transition-transform duration-200 motion-reduce:transition-none ${on ? "translate-x-[18px] bg-elegido-texto" : "translate-x-0 bg-foreground/60"}`} />
      </span>
    </button>
  );
}

function Slider({ label, value, min, max, step, onChange, shown }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; shown: string }) {
  const id = useId();
  return (
    <div className="min-w-0 sm:min-w-[260px]">
      <label htmlFor={id} className="flex items-center justify-between text-xs font-semibold text-foreground"><span>{label}</span><output htmlFor={id} className="tabular-nums text-acento">{shown}</output></label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-2 h-11 w-full cursor-pointer accent-primary" />
    </div>
  );
}

export function EntornoToolbar({ onStep }: { onStep: (step: number) => void }) {
  const [open, setOpen] = useState<GroupId | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const view = useConfigurator((s) => s.view);
  const setView = useConfigurator((s) => s.setView);
  const underHouse = useConfigurator((s) => s.underHouse);
  const toggleUnder = useConfigurator((s) => s.toggleUnder);
  const finish = useConfigurator((s) => s.config.finish);
  const house = useHouseVolume();
  const parrillero = useParrilleroSpot();
  const e = useEntorno();
  const fx = useRenderFx();
  const eff = useEffectiveFx();
  const mode = modeOf(e.hour);
  const entorno = escenarioDe(e.escenario);
  const selected = e.trees.find((t) => t.id === e.selectedTree) ?? null;
  const [reduced, setReduced] = useState(false);
  useEffect(() => setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches), []);

  useEffect(() => {
    if (!open) return;
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      setOpen(null);
      root.current?.querySelector<HTMLButtonElement>(`[data-group="${open}"]`)?.focus();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);

  const goPreset = (id: VistaId) => {
    if (view !== "exterior") setView("exterior");
    e.goTo(id);
  };
  const caminar = (on: boolean) => {
    if (on && view !== "exterior") setView("exterior");
    if (on && underHouse) toggleUnder();
    e.setPaseo(on);
  };
  // El panel tapa medio visor y se quedaría con el teclado: al salir a caminar, desde acá o desde el visor, se cierra.
  useEffect(() => {
    if (e.paseo) setOpen(null);
  }, [e.paseo]);
  const nudge = (dx: number, dz: number) => {
    if (!selected) return;
    const d = toWorld({ x: dx, z: dz }, { position: { x: 0, z: 0 }, rotation: house.rotation });
    const r = e.move(selected.id, { x: selected.x + d.x, z: selected.z + d.z }, house);
    if (!r.ok) e.setNotice("No se puede mover más en esa dirección.");
    else e.setNotice(null);
  };

  const panel = (id: GroupId): ReactNode => {
    switch (id) {
      case "camara":
        return (
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" title={p.hint} className={chip(e.preset.id === p.id && view === "exterior")} aria-pressed={e.preset.id === p.id && view === "exterior"} onClick={() => goPreset(p.id)}>{p.name}</button>
            ))}
            {entorno.mar && e.landscape && (
              <button
                type="button"
                title={PRESET_MAR.hint}
                className={chip(e.preset.id === "mar" && view === "exterior")}
                aria-pressed={e.preset.id === "mar" && view === "exterior"}
                onClick={() => goPreset("mar")}
              >
                {PRESET_MAR.name}
              </button>
            )}
            {parrillero && (
              <button
                type="button"
                title={PRESET_PARRILLERO.hint}
                className={chip(e.preset.id === "parrillero" && view === "exterior")}
                aria-pressed={e.preset.id === "parrillero" && view === "exterior"}
                onClick={() => verParrillero(parrillero)}
              >
                {PRESET_PARRILLERO.name}
              </button>
            )}
            <button type="button" title="Recorré el interior de la casa" className={chip(view === "interior")} aria-pressed={view === "interior"} onClick={() => setView("interior")}>Interior</button>
            {e.landscape && (
              <button
                type="button"
                title="Recorré el entorno a la altura de los ojos: el mouse mueve la mirada y Esc termina"
                className={chip(e.paseo)}
                aria-pressed={e.paseo}
                onClick={() => caminar(!e.paseo)}
              >
                <Footprints size={14} aria-hidden="true" />
                {e.paseo ? "Dejar de caminar" : "Caminar por el lugar"}
              </button>
            )}
            <p className="basis-full text-xs text-muted-foreground">En las vistas exteriores la cámara no atraviesa el suelo ni las paredes de la casa. En la vista interior se mantiene por encima del piso.</p>
            <p className="basis-full text-xs text-muted-foreground">
              Con el teclado, con el visor seleccionado: flechas para girar e inclinar, + y − para
              acercar y alejar, 0 para volver a la vista inicial. Caminando: el mouse para mirar,
              sin apretar nada; W, A, S y D para moverte, las flechas de los lados para girar y
              Escape para terminar.
            </p>
          </div>
        );
      case "dia":
        return (
          <div className="flex flex-wrap items-end gap-3">
            <button type="button" className={chip(mode === "dia")} aria-pressed={mode === "dia"} onClick={() => e.setDay()}><Sun size={15} aria-hidden="true" />Modo día</button>
            <button type="button" className={chip(mode === "noche")} aria-pressed={mode === "noche"} onClick={() => e.setNight()}><Moon size={15} aria-hidden="true" />Modo noche</button>
            <button type="button" className={chip(false)} onClick={() => e.setHour(HORA_AMANECER)}>
              Amanecer
            </button>
            <button type="button" className={chip(false)} onClick={() => e.setHour(HORA_ATARDECER)}>
              Atardecer
            </button>
            <button type="button" className={chip(false)} onClick={() => e.setHour(HORA_ANOCHECER)}>
              Anochecer
            </button>
            <Slider label="Hora del día" value={e.hour} min={0} max={23.75} step={0.25} shown={formatHour(e.hour)} onChange={(v) => e.setHour(v, false)} />
            <p className="basis-full text-xs text-muted-foreground">{reduced ? "Tu sistema pide menos movimiento: el cambio de hora es directo." : `El cambio entre día y noche es progresivo (modo día ${formatHour(HOUR_DAY)}, modo noche ${formatHour(HOUR_NIGHT)}).`}</p>
          </div>
        );
      case "materiales":
        return (
          <div>
            <p className="text-xs text-muted-foreground">Terminación elegida: <span className="font-semibold text-foreground">{finishName(finish)}</span></p>
            <div className="max-w-md"><MaterialsSheet finish={finish} /></div>
            <button type="button" className={`${chip(false)} mt-4`} onClick={() => { onStep(3); setOpen(null); document.getElementById("config-title")?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" }); }}>Cambiar la terminación</button>
          </div>
        );
      case "entorno":
        return (
          <div className="grid gap-4">
            <div>
              <p
                id={`${panelId}-escenario`}
                className="text-xs font-semibold text-muted-foreground"
              >
                Alrededor de la casa
              </p>
              <div role="group" aria-labelledby={`${panelId}-escenario`} className="entornos mt-2">
                {ESCENARIOS.map((x) => {
                  const on = e.landscape && e.escenario === x.id,
                    loading = on && e.escenarioLoading;
                  return (
                    <button key={x.id} type="button" data-escenario={x.id} title={x.hint} aria-pressed={on} aria-busy={loading || undefined} onClick={() => e.setEscenario(x.id)}>
                      <span className="entornos-foto">
                        <img src={fotoDeEntorno(x.id, 288)} alt="" width={288} height={192} decoding="async" />
                        {loading && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                      </span>
                      {x.name}
                    </button>
                  );
                })}
                <button
                  type="button"
                  title="Solo el lote, sin paisaje alrededor"
                  aria-pressed={!e.landscape}
                  onClick={() => e.setLandscape(false)}
                >
                  <span className="entornos-foto"><img src={fotoDeEntorno("liso", 288)} alt="" width={288} height={192} decoding="async" /></span>
                  Terreno liso
                </button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {e.landscape
                  ? entorno.texto
                  : "Solo el lote, con el suelo que elegiste. Es lo más liviano para celulares y equipos modestos."}
              </p>
              {e.landscape && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Es un ambiente ilustrativo: no representa tu terreno, un lugar real ni una obra de
                  SCH. El tipo de suelo que elegiste sigue valiendo para el presupuesto.
                </p>
              )}
            </div>
            {e.landscape && (
              <div className="flex flex-wrap items-center gap-2">
                {entorno.mar ? (
                  <div
                    role="group"
                    aria-label="De qué lado queda el mar"
                    className="flex flex-wrap items-center gap-2"
                  >
                    <span className="text-xs font-semibold text-foreground">El mar queda</span>
                    {GIROS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        className={chip(e.escenarioGiro === g.id)}
                        aria-pressed={e.escenarioGiro === g.id}
                        onClick={() => e.setEscenarioGiro(g.id)}
                      >
                        {g.mar}
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    title="Cambia qué parte del paisaje queda detrás de la casa"
                    className={chip(false)}
                    onClick={() => e.setEscenarioGiro(e.escenarioGiro + 90)}
                  >
                    <RotateCw size={14} aria-hidden="true" />
                    Girar el entorno
                  </button>
                )}
                <button
                  type="button"
                  title="Recorré el entorno a la altura de los ojos: el mouse mueve la mirada y Esc termina"
                  className={chip(e.paseo)}
                  aria-pressed={e.paseo}
                  onClick={() => caminar(!e.paseo)}
                >
                  <Footprints size={14} aria-hidden="true" />
                  {e.paseo ? "Dejar de caminar" : "Caminar por el lugar"}
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-start gap-3">
              <Switch label="Nubes" on={e.clouds} onChange={e.setClouds} />
              <Switch
                label={entorno.mar && e.landscape ? "Cielo y mar en movimiento" : "Cielo animado"}
                on={e.animateSky && !reduced}
                onChange={e.setAnimateSky}
                hint={
                  reduced
                    ? "Desactivado por tu sistema"
                    : entorno.mar && e.landscape
                      ? "Las nubes y las olas"
                      : "Las nubes se desplazan despacio"
                }
              />
            </div>
            <p className="text-xs text-muted-foreground">
              La hora se elige en Día y noche y vale para todos los entornos. En celulares y equipos
              modestos hay menos árboles y el cielo y el mar quedan quietos, para cuidar la batería.
            </p>
          </div>
        );
      case "vegetacion":
        return (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {TREE_KINDS.map((k) => (
                <button key={k.id} type="button" className={chip(e.placing === k.id)} aria-pressed={e.placing === k.id} onClick={() => e.setPlacing(e.placing === k.id ? null : (k.id as TreeKind))}>
                  <TreePine size={14} aria-hidden="true" />Agregar {k.name.toLowerCase()}
                </button>
              ))}
              {e.placing && <button type="button" className={chip(false)} onClick={() => e.setPlacing(null)}><Check size={14} aria-hidden="true" />Listo</button>}
            </div>
            {selected && (
              <div className="border border-acento-marca/60 p-3">
                <p className="text-sm font-semibold text-foreground">{treeInfo(selected.kind).name} seleccionado</p>
                <p className="mt-1 text-xs text-muted-foreground">Arrastralo en el visor o movelo de a 1 m con estos botones (según el frente de la casa).</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" className={chip(false)} onClick={() => nudge(0, 1)}>Hacia el frente</button>
                  <button type="button" className={chip(false)} onClick={() => nudge(0, -1)}>Hacia el fondo</button>
                  <button type="button" className={chip(false)} onClick={() => nudge(-1, 0)}>A la izquierda</button>
                  <button type="button" className={chip(false)} onClick={() => nudge(1, 0)}>A la derecha</button>
                  <button type="button" className={chip(false)} onClick={() => e.remove(selected.id)}><X size={14} aria-hidden="true" />Quitar este</button>
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Switch label="Mostrar vegetación" on={e.showVegetation} onChange={e.setShowVegetation} />
              <button type="button" className={chip(false)} disabled={!e.trees.length} onClick={() => e.removeAll()}>Quitar toda la vegetación</button>
              <span className="text-xs text-muted-foreground">{e.trees.length} {e.trees.length === 1 ? "ejemplar" : "ejemplares"}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Los árboles que quedan justo entre la cámara y la casa se vuelven transparentes para
              no taparla. Al tocar uno para moverlo se ven enteros.
            </p>
            <p className="text-xs text-muted-foreground">
              Vegetación ilustrativa para ambientar: no forma parte del presupuesto ni de la obra.
              No se guarda en el enlace para compartir.
            </p>
          </div>
        );
      case "iluminacion":
        return (
          <div className="flex flex-wrap items-end gap-4">
            <Switch label="Luces de la casa" on={e.houseLights} onChange={e.setHouseLights} hint="Se ven de noche en las ventanas" />
            <Slider label="Exposición" value={e.exposure} min={0.6} max={1.6} step={0.05} shown={`${Math.round(e.exposure * 100)} %`} onChange={e.setExposure} />
            <button type="button" className={chip(false)} disabled={e.exposure === 1} onClick={() => e.setExposure(1)}>Exposición normal</button>
          </div>
        );
      case "visualizacion": {
        const profile = PROFILES[fx.quality];
        const active = [eff.ao ? "sombras suaves en esquinas" : null, eff.bloom ? "brillo de luces" : null, eff.reflections ? "reflejos del cielo" : null, eff.cine ? "color y viñeta de cine" : null, eff.msaa > 0 ? "suavizado de bordes" : null].filter(Boolean);
        return (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {VIEWS.map((v) => (
                <button key={v.id} type="button" className={chip(view === v.id)} aria-pressed={view === v.id} onClick={() => setView(v.id)}>{v.name}</button>
              ))}
              <button type="button" className={chip(underHouse)} aria-pressed={underHouse} onClick={toggleUnder}>Ver bajo la casa</button>
              <button type="button" className={chip(false)} onClick={() => { e.reset(house); setOpen(null); }}>Restaurar el entorno</button>
            </div>
            <div role="group" aria-label="Calidad de render" className="border-t border-border pt-4">
              <p className="text-xs font-semibold text-muted-foreground">Calidad de render</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {QUALITY_IDS.map((id) => (
                  <button key={id} type="button" data-quality={id} title={PROFILES[id].hint} className={chip(fx.quality === id)} aria-pressed={fx.quality === id} onClick={() => fx.setQuality(id)}>{PROFILES[id].label}</button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{profile.hint}</p>
              <div className="mt-3 flex flex-wrap items-start gap-2">
                <Switch label="Sombras suaves en esquinas" hint="Oclusión ambiental" on={fx.ao} disabled={!profile.ao} onChange={fx.setAo} />
                <Switch label="Brillo de luces" hint="Se nota en el sol y las ventanas" on={fx.bloom} disabled={!profile.bloom} onChange={fx.setBloom} />
                <Switch label="Reflejos del cielo" hint="Siguen la hora del día" on={fx.reflections} disabled={!profile.reflections} onChange={fx.setReflections} />
                <Switch label="Color y viñeta de cine" on={fx.cine} disabled={!profile.post} onChange={fx.setCine} />
                <Switch label="Ajuste automático" hint="Baja la calidad si el visor va lento" on={fx.auto} onChange={fx.setAuto} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground" data-testid="render-status">
                {fx.failed
                  ? `Los efectos están desactivados: ${fx.failed}`
                  : active.length
                    ? `Efectos activos: ${active.join(", ")}.`
                    : "Sin efectos de postproducción: render simple."}
              </p>
              {fx.failed && <button type="button" className={`${chip(false)} mt-2`} onClick={() => fx.retry()}>Reintentar los efectos</button>}
              <p className="mt-2 text-xs text-muted-foreground">La captura 4K y el video usan esta misma calidad. En celulares y equipos modestos arranca en Económico para cuidar la batería.</p>
            </div>
          </div>
        );
      }
    }
  };

  return (
    <div ref={root} className="taller-entorno" data-testid="entorno-toolbar">
      <div role="toolbar" aria-label="Herramientas del visor" className="taller-grupos">
        {GROUPS.map(({ id, name, Icon }) => (
          <button key={id} type="button" data-group={id} aria-expanded={open === id} aria-controls={`${panelId}-${id}`} onClick={() => setOpen(open === id ? null : id)}>
            <Icon size={17} aria-hidden="true" />
            {name}
          </button>
        ))}
      </div>
      {open && (
        <div id={`${panelId}-${open}`} role="region" aria-label={GROUPS.find((g) => g.id === open)?.name} className="taller-ajustes fade-up">
          <button type="button" aria-label="Cerrar" onClick={() => { root.current?.querySelector<HTMLButtonElement>(`[data-group="${open}"]`)?.focus(); setOpen(null); }} className="absolute right-1.5 top-1.5 grid size-11 place-items-center text-muted-foreground hover:text-foreground"><X size={18} aria-hidden="true" /></button>
          <p className="titulo-4 mb-4 pr-10">{GROUPS.find((g) => g.id === open)?.name}</p>
          {panel(open)}
        </div>
      )}
      <div className="taller-avisos">
        <p role="status" aria-live="polite" data-testid="entorno-notice">{e.notice && <span key={e.notice}>{e.notice}</span>}</p>
        <p role="status" aria-live="polite" data-testid="render-notice">{fx.notice && <span key={fx.notice}>{fx.notice}</span>}</p>
      </div>
    </div>
  );
}

const finishName = (id: string): string => CATEGORIES.find((c) => c.id === id)?.name ?? id;

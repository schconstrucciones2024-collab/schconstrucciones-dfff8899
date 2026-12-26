import { lazy, Suspense, useEffect, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Barras, Cargando } from "@/components/sitio/Barras";
import { Resguardo } from "@/components/sitio/Resguardo";
import { hayWebgl } from "@/lib/webgl";
import { EditorToolbar, EditorPanel } from "./EditorTools";
import PlanEditor from './PlanEditor';
import { EntornoToolbar } from "./EntornoToolbar";
import { useConfigurator } from "@/store/useConfigurator";
import { useDesignLibrary } from "@/store/useDesignLibrary";
import { Panels, STEPS } from "./Panels";
import { SystemSelector } from "./SystemSelector";
import { SavedDesigns } from "./SavedDesigns";
import { Summary } from "./Summary";
import { ReferenciaFotos } from "./ReferenciaFotos";
import { VisorAlternativo } from "./VisorAlternativo";
import "./configurator.css";
const Viewer3D = lazy(() => import("./Viewer3D"));
const PlanStudio = lazy(() => import("./PlanStudio"));
const FotosCasa = lazy(() => import("./FotosCasa"));

const MODOS = [
  { id: "3d", name: "Diseñar en 3D", text: "Armá tu casa y recorrela" },
  { id: "plano", name: "Dibujar plano 1:1", text: "Paredes, puertas y ventanas en medidas reales" },
  { id: "fotos", name: "Desde fotos", text: "Subí fotos de una casa y armá un modelo parecido" },
] as const;
/** Nombre corto de un paso, para que los ocho entren a la vista. */
const PASO_CORTO: Record<string, string> = { "Extras y opcionales": "Extras" };

export default function Configurator() {
  const [step, setStep] = useState(0),
    [failed, setFailed] = useState(false),
    [viewerAttempt, setViewerAttempt] = useState(0),
    [mode, setMode] = useState<(typeof MODOS)[number]["id"]>("3d"),
    [handoff, setHandoff] = useState<string | null>(null),
    s = useConfigurator();
  useEffect(() => {
    // Un diseño que llega por link compartido (?design=) se abre tal cual. Si no, se retoma el último diseño de este
    // navegador (autoguardado) y, si no hay ninguno, se abre con la distribución sugerida (Compacta abierta).
    // Después, todo cambio se autoguarda solo (ver store/useDesignLibrary.ts).
    const stopSaving = useDesignLibrary.getState().init();
    if (!hayWebgl()) setFailed(true);
    const key = (e: KeyboardEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        (e.target instanceof HTMLElement &&
          ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName))
      )
        return;
      if (e.key.toLowerCase() === "z") {
        e.preventDefault();
        e.shiftKey ? useConfigurator.getState().redo() : useConfigurator.getState().undo();
      }
      if (e.key.toLowerCase() === "y") {
        e.preventDefault();
        useConfigurator.getState().redo();
      }
    };
    const host = document.getElementById("disenar-3d");
    host?.addEventListener("keydown", key);
    return () => {
      host?.removeEventListener("keydown", key);
      stopSaving();
    };
  }, []);
  const changeStep = (n: number) => {
    setStep(n);
    s.setPlacing(null);
    if (n === 5) s.setView("corte");
    // El deck se ve desde afuera.
    if (n === 6 && s.view !== "exterior") s.setView("exterior");
  };
  /** Vuelve al 3D desde otro modo, con un aviso de lo que se está viendo. El foco queda en la pestaña: el botón que se tocó ya no está. */
  const volverAl3D = (message: string) => {
    setHandoff(message);
    setMode("3d");
    setStep(0);
    const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("config-title")?.scrollIntoView({ block: "center", behavior: suave ? "smooth" : "auto" });
    document.getElementById("modo-3d")?.focus({ preventScroll: true });
  };
  const planta = s.view === "planta" && (s.tool === "contour" || s.tool === "wall");
  return (
    <section id="disenar-3d" className="taller" aria-labelledby="config-title">
      <div className="taller-barra">
        <h1 id="config-title" className="titulo-4">Diseñá tu casa</h1>
        <div role="tablist" aria-label="Modo del diseñador" className="taller-modos">
          {MODOS.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              id={`modo-${m.id}`}
              title={m.text}
              aria-selected={mode === m.id}
              aria-controls="modo-panel"
              onClick={() => { setMode(m.id); if (m.id !== "3d") setHandoff(null); }}
            >
              {m.name}
            </button>
          ))}
        </div>
        <SavedDesigns />
        <a href="#guia" className="enlace inline-flex min-h-11 items-center text-sm max-sm:hidden">Cómo se usa</a>
      </div>
      <div id="modo-panel" role="tabpanel" aria-labelledby={`modo-${mode}`}>
        {mode === "plano" ? (
          <Suspense fallback={<div className="grid min-h-[60svh] place-items-center"><Cargando texto="Preparando el plano" /></div>}>
            <PlanStudio onShow3D={volverAl3D} />
          </Suspense>
        ) : mode === "fotos" ? (
          <Suspense fallback={<div className="grid min-h-[60svh] place-items-center"><Cargando texto="Preparando la carga de fotos" /></div>}>
            <FotosCasa onShow3D={volverAl3D} />
          </Suspense>
        ) : (
          <div className="taller-mesa">
            <EditorToolbar />
            <div className="taller-visor">
              {!failed && <EntornoToolbar onStep={changeStep} />}
              {planta ? (
                <div className="config-viewer">
                  <PlanEditor key={s.tool} resetKey={0} />
                </div>
              ) : failed ? (
                <VisorAlternativo
                  onRetry={() => {
                    setFailed(false);
                    setViewerAttempt((v) => v + 1);
                  }}
                />
              ) : (
                <Resguardo key={viewerAttempt} alFallar={() => setFailed(true)}>
                  <Suspense fallback={<div className="config-viewer grid place-items-center"><Cargando texto="Preparando tu casa" /></div>}>
                    <Viewer3D onFail={() => setFailed(true)} />
                  </Suspense>
                </Resguardo>
              )}
            </div>
            <div className="config-panel">
              {handoff && (
                <div role="status" className="flex items-start justify-between gap-3 bg-card p-3 text-sm leading-6">
                  <p>{handoff}</p>
                  <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Cerrar aviso" onClick={() => setHandoff(null)}><X size={18} /></Button>
                </div>
              )}
              <ReferenciaFotos />
              <SystemSelector />
              <nav aria-label="Pasos de configuración" className="taller-pasos">
                {STEPS.map((name, i) => (
                  <button key={name} type="button" aria-label={`${i + 1}. ${name}`} aria-current={step === i ? "step" : undefined} onClick={() => changeStep(i)}>
                    {PASO_CORTO[name] ?? name}
                  </button>
                ))}
              </nav>
              <EditorPanel />
              <div className="flex items-center justify-between gap-3 pt-6">
                <h2 className="titulo-3">{STEPS[step]}</h2>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11"
                  aria-label="Reiniciar configuración"
                  title="Reiniciar configuración"
                  onClick={() => {
                    s.reset();
                    setStep(0);
                  }}
                >
                  <RotateCcw size={16} />
                </Button>
              </div>
              <Panels step={step} />
              <div className="flex items-center justify-between gap-2 pb-6">
                <Button variant="ghost" className="-ml-3 min-h-11 px-3" disabled={step === 0} onClick={() => changeStep(step - 1)}>
                  <Barras hacia="izquierda" />
                  Anterior
                </Button>
                {step < STEPS.length - 1 && (
                  <Button variant="outline" className="min-h-11" onClick={() => changeStep(step + 1)}>
                    Siguiente: {(PASO_CORTO[STEPS[step + 1]] ?? STEPS[step + 1]).toLocaleLowerCase("es")}
                    <Barras />
                  </Button>
                )}
              </div>
              {step !== STEPS.length - 1 && <Summary />}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

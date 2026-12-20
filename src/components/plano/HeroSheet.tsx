import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { ClientOnly, Link } from "@tanstack/react-router";
import { ArrowUpRight, Box } from "lucide-react";
import { HERO_MAIN_ID, type HeroScene } from "@/data/heroScenes";
import { PROJECT_FACTS } from "@/data/projectFacts";
import { useHeroRotation } from "@/components/home/useHeroRotation";
import { Cota, CotaVertical, SheetMarks } from "./Plano";
import { PlanoSvg } from "./PlanoSvg";

const WoodframeMaqueta = lazy(() => import("./WoodframeMaqueta"));

const HERO_ALT =
  "Casa celeste con piscina, obra Lo de Cata de SCH Construcciones en Punta del Diablo";

type Mode = "plano" | "obra";

/** ¿Vale la pena cargar la maqueta 3D en este equipo? WebGL disponible, sin ahorro de datos y con memoria razonable. */
function canRender3d(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
    deviceMemory?: number;
  };
  if (nav.connection?.saveData) return false;
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory < 4) return false;
  try {
    const canvas = document.createElement("canvas");
    return !!(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Una obra encima de la foto principal: entra con fundido, se mantiene debajo de la siguiente o se va con fundido. */
function HeroLayer({
  scene,
  phase,
  onError,
}: {
  scene: HeroScene;
  phase: "in" | "hold" | "out";
  onError?: () => void;
}) {
  return (
    <div
      className={`hero-scene hero-scene--${phase} absolute inset-0`}
      style={{ "--focus": scene.focus } as CSSProperties}
      aria-hidden={phase === "in" ? undefined : true}
    >
      <picture className="block size-full">
        <source media="(max-width: 767px)" srcSet={scene.small} />
        <img
          src={scene.src}
          alt={phase === "in" ? scene.alt : ""}
          width={1600}
          height={1200}
          decoding="async"
          className="hero-scene-image size-full object-cover [object-position:var(--focus)]"
          onError={onError}
        />
      </picture>
    </div>
  );
}

/** Superficie principal de la obra que se está viendo, tal como figura en su ficha (src/data/projectFacts.ts). */
const sceneArea = (id: string) => PROJECT_FACTS[id]?.area;

/**
 * Lámina del hero. "Plano": esquema SVG y, si el equipo puede, la maqueta 3D woodframe que se arma sola.
 * "Obra": las fotos reales de las obras (abre con Lo de Cata). La lámina pasa sola de plano a obra una vez;
 * la persona puede volver con el conmutador cuando quiera.
 */
export function HeroSheet({ sectionRef }: { sectionRef: RefObject<HTMLElement | null> }) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const { current: scene, leaving, skip } = useHeroRotation(sectionRef);
  const [mode, setMode] = useState<Mode>("plano");
  const [touched, setTouched] = useState(false);
  const [capable, setCapable] = useState(false);
  const [load3d, setLoad3d] = useState(false);
  const [assembled, setAssembled] = useState(false);
  const [failed, setFailed] = useState(false);
  const [still, setStill] = useState(false);
  const [visible, setVisible] = useState(true);

  // Decide en el cliente: en escritorio la maqueta se descarga sola cuando el navegador queda libre; en celular, solo si se pide.
  useEffect(() => {
    const ok = canRender3d();
    setCapable(ok);
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    if (!ok || !window.matchMedia("(min-width: 1024px)").matches) return;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setLoad3d(true), { timeout: 1500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => setLoad3d(true), 600);
    return () => window.clearTimeout(id);
  }, []);

  // El lienzo 3D solo dibuja mientras la lámina se ve.
  useEffect(() => {
    const el = sheetRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => setVisible(entries.some((e) => e.isIntersecting)),
      { threshold: 0.05 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // De plano a obra, una sola vez y solo si la persona no tocó el conmutador.
  useEffect(() => {
    // El reloj corre solo con la lámina a la vista (en celular queda debajo del titular).
    if (touched || mode !== "plano" || !visible) return;
    const waitingFor3d = load3d && !assembled && !failed;
    const ms = waitingFor3d ? 9000 : assembled ? 2600 : 4200;
    const id = window.setTimeout(() => setMode("obra"), ms);
    return () => window.clearTimeout(id);
  }, [touched, mode, visible, load3d, assembled, failed]);

  const choose = useCallback(
    (next: Mode) => {
      setTouched(true);
      setMode(next);
      if (next === "plano" && capable && !failed) setLoad3d(true);
    },
    [capable, failed],
  );

  const show3d = load3d && capable && !failed;
  const area = sceneArea(scene.id);
  const plano = mode === "plano";

  return (
    <div className="hero-sheet relative">
      {/* Cota superior: en Obra lleva la superficie real de la ficha; en Plano aclara que es un esquema. */}
      <Cota
        className="mb-4 text-foreground"
        label={plano ? "Esquema sin escala" : (area ?? scene.name)}
        decorative={plano}
      />
      <div className="flex gap-4">
        <div
          ref={sheetRef}
          data-cota="Lámina 00"
          className="sheet relative flex-1 bg-background/40 text-foreground"
        >
          <SheetMarks />
          <div className="relative aspect-[4/3] overflow-hidden lg:aspect-auto lg:h-[min(62vh,600px)]">
            {/* Plano: retícula + esquema SVG; encima, la maqueta 3D cuando está lista. */}
            <div
              data-layer="plano"
              data-visible={plano}
              className="absolute inset-0 [container-type:inline-size]"
              aria-hidden={!plano}
            >
              <div aria-hidden="true" className="plano-grid absolute inset-0 text-foreground" />
              <PlanoSvg
                className={`absolute inset-[8%] size-[84%] text-primary transition-opacity duration-700 ${show3d && assembled ? "opacity-0" : "opacity-90"}`}
              />
              <ClientOnly>
                {show3d && (
                  <Suspense fallback={null}>
                    <div
                      className={`absolute inset-0 transition-opacity duration-700 ${assembled || !still ? "opacity-100" : "opacity-0"}`}
                    >
                      <WoodframeMaqueta
                        still={still}
                        active={visible && plano}
                        onAssembled={() => setAssembled(true)}
                        onFail={() => setFailed(true)}
                      />
                    </div>
                    {!still && plano && (
                      <span
                        aria-hidden="true"
                        className="plano-scan"
                        style={{ "--scan-w": "100cqw" } as CSSProperties}
                      />
                    )}
                  </Suspense>
                )}
              </ClientOnly>
              <p className="plano-label absolute left-3 top-3 text-foreground/70">
                Sistema woodframe · maqueta ilustrativa
              </p>
              {capable && !show3d && (
                <button
                  type="button"
                  onClick={() => choose("plano")}
                  className="plano-label absolute bottom-3 left-3 inline-flex min-h-11 items-center gap-2 border border-primary/50 bg-background/80 px-3 text-primary transition-colors hover:bg-primary hover:text-primary-foreground lg:hidden"
                >
                  <Box aria-hidden="true" className="size-4" /> Ver maqueta 3D
                </button>
              )}
            </div>

            {/* Obra: fotos reales. Lo de Cata abre y cierra la rotación (src/data/heroScenes.ts). */}
            <div
              data-layer="obra"
              data-visible={!plano}
              className="absolute inset-0 bg-background"
              aria-hidden={plano}
            >
              <picture className="block size-full">
                <source media="(max-width: 767px)" srcSet="/images/hero-obra-movil.webp" />
                <img
                  src="/images/hero-obra-1736.webp"
                  srcSet="/images/hero-obra-1280.webp 1280w, /images/hero-obra-1736.webp 1736w"
                  sizes="(min-width: 1024px) 50vw, 100vw"
                  alt={HERO_ALT}
                  width={1736}
                  height={976}
                  fetchPriority="high"
                  decoding="async"
                  className="size-full object-cover object-[62%_50%]"
                />
              </picture>
              {leaving && leaving.id !== HERO_MAIN_ID && (
                <HeroLayer
                  key={leaving.id}
                  scene={leaving}
                  phase={scene.id === HERO_MAIN_ID ? "out" : "hold"}
                />
              )}
              {scene.id !== HERO_MAIN_ID && (
                <HeroLayer key={scene.id} scene={scene} phase="in" onError={skip} />
              )}
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-background/80 to-transparent"
              />
              <p className="plano-label absolute left-3 top-3 bg-background/70 px-2 py-1 text-foreground/85">
                Fotografía de obra real
              </p>
            </div>
          </div>

          {/* Rótulo de la lámina: conmutador y referencia de lo que se ve. */}
          <div className="rotulo text-foreground [--rotulo-cols:1] sm:[--rotulo-cols:3]">
            <div
              role="group"
              aria-label="Vista de la lámina"
              className="flex items-center gap-1 !p-1.5"
            >
              {(["plano", "obra"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => choose(m)}
                  className={`plano-label inline-flex min-h-10 flex-1 items-center justify-center px-3 transition-colors ${mode === m ? "bg-primary text-primary-foreground" : "text-foreground/75 hover:text-primary"}`}
                >
                  {m === "plano" ? "Plano" : "Obra"}
                </button>
              ))}
            </div>
            <p className="plano-label flex items-center text-foreground/65">
              {plano ? "Etapa: entramado y plataforma" : "Obra SCH · Punta del Diablo"}
            </p>
            <p className="plano-label flex items-center text-foreground/85">
              {plano ? (
                <span>Lámina 00 · SCH</span>
              ) : (
                <Link
                  to="/proyectos/$slug"
                  params={{ slug: scene.id }}
                  className="inline-flex min-h-10 items-center gap-1.5 text-foreground underline-offset-4 hover:text-primary hover:underline"
                >
                  {scene.name} <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </Link>
              )}
            </p>
          </div>
        </div>
        <CotaVertical
          className="hidden text-foreground sm:flex"
          label={plano ? "Alzado" : "Obra"}
        />
      </div>
    </div>
  );
}

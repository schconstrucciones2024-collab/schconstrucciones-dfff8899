import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, OrthographicCamera } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import * as THREE from "three";
import {
  Camera,
  Focus,
  Undo2,
  Redo2,
  Eye,
  Footprints,
  Layers3,
  ScanLine,
  Route,
  ArrowDown,
  ZoomIn,
  ZoomOut,
  Video,
  Square,
  Loader2,
  X,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import logo from "@/assets/logo-sch-construcciones.png.asset.json";
import {
  floorBase,
  FLOOR_BASE,
  FLOOR_STEP,
  houseDimensions,
  useConfigurator,
  type ViewId,
} from "@/store/useConfigurator";
import { Ground, House, type ScenePalette } from "./House";
import { MARCA } from "@/config/marca";
import { FINISH_MATERIALS, MATERIAL_NAMES } from "@/config/materials";
import { FINISH_NAMES } from "@/config/pricing";
import { PLANO_PITCH } from "@/config/roofShape";
import { Atmosphere, SafeBoundary, StaticLights, TreeInteraction, Trees } from "./Entorno";
import {
  Forest,
  prepararEntorno,
  useEscenarioVisto,
  useLandscapeLevel,
} from "./landscape/Landscape";
import { instalarBruma } from "./cielo/bruma";
import { Nubes } from "./cielo/Nubes";
import { instalarTono } from "./cielo/tonoDelVisor";
import { LuzDeLaCasa } from "./luz/LuzDeLaCasa";
import { instalarPenumbra } from "./luz/penumbra";
import { instalarVolumen } from "./luz/sombreado";
import { Granito } from "./landscape/Granito";
import { Pueblo } from "./landscape/Pueblo";
import { SombraLejana } from "./landscape/SombraLejana";
import { Mar } from "./landscape/Mar";
import { Rocas } from "./landscape/Rocas";
import { useSuelo } from "./landscape/useApoyo";
import { useAberturas } from "./aberturasVivas";
import { AyudaDelPaseo, MiraDelPaseo } from "./AyudaDelPaseo";
import { MouseDelPaseo, esTactil } from "./mouseDelPaseo";
import { AberturasEnMarcha, PalancaPaseo, Paseo, type Palanca } from "./Paseo";
import { PostFX, type PostApi } from "./PostFX";
import { FixedReflections, SkyReflections } from "./Reflections";
import { SombrasAlCambiar } from "./SombrasAlCambiar";
import { alMundo, alPaisaje, colorDelRebote, escenarioDe, type EscenarioId } from "@/config/escenarios";
import { useEffectiveFx } from "./useEffectiveFx";
import { useHouseVolume } from "./useHouseVolume";
import { useParrilleroSpot } from "./useParrilleroSpot";
import { MallaReferencia } from "./MallaReferencia";
import { anchoSumado } from "@/lib/mallaReferencia";
import { useEntorno } from "@/store/useEntorno";
import { mallaAlLado, useFotosCasa } from "@/store/useFotosCasa";
import { useRenderFx } from "@/store/useRenderFx";
import { FOV, alCambiarDeForma, arranquePose, constrainCamera, enteraPose, marPose, parrilleroPose, presetPose } from "@/lib/cameraViews";
import { techoDelPueblo } from "@/lib/pueblo";
import { watchViewerContext } from './viewerLifecycle';
import { interiorCamera } from './interiorCamera';
import { TOUR_EXTERIOR_S, TOUR_INTERIOR_S, TOUR_TAIL_MS, exteriorOrbitPose, interiorSweepPose, type CameraPose } from './tour';
import {
  RECORD_LONG_SIDE,
  captureHiRes,
  downloadBlob,
  formatClock,
  loadLogo,
  mediaFileName,
  recordingSupport,
  startRecording,
  type RecorderHandle,
} from "@/lib/mediaCapture";

/** La curva de tono del visor. Si three cambió por dentro y no se pudo instalar, queda la de siempre (ACES). */
const CON_TONO_PROPIO = instalarTono();
/** La luz ambiente calculada para la casa. Sin ella, la da el mapa de reflejos, pareja en toda la escena. */
const CON_LUZ_PROPIA = instalarVolumen();
instalarBruma();
instalarPenumbra();

/** Si la postproducción lanza un error al dibujarse, lo registra en el estado para que la barra lo explique y el visor siga con el render simple. */
function ReportPostFailure() {
  useEffect(() => {
    useRenderFx.getState().fail("la postproducción dejó de responder. Se usa el render simple.");
  }, []);
  return null;
}

/** Si el entorno falla al dibujarse, el visor sigue con el terreno liso y lo avisa. */
function ReportEscenarioFailure({ id }: { id: EscenarioId }) {
  useEffect(() => {
    useEntorno.getState().escenarioFailed(id);
  }, [id]);
  return null;
}

/** Cuánto tarda el velo que tapa el cambio de un entorno a otro (ms). */
const VELO_MS = 240;
/**
 * Prepara el entorno que eligió la persona mientras sigue a la vista el anterior y hace el cambio detrás de un velo corto.
 * Devuelve si el velo está puesto.
 */
function useCambioDeEntorno(): boolean {
  const id = useEntorno((s) => s.escenario),
    loading = useEntorno((s) => s.escenarioLoading),
    lote = useConfigurator((s) => (s.config.ground === "arena" ? "arena" : "pasto")),
    level = useLandscapeLevel(),
    [velo, setVelo] = useState(false);
  useEffect(() => {
    if (!loading) return;
    let sigue = true;
    const espera = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    void (async () => {
      try {
        await prepararEntorno(id, level, lote, () => sigue);
        if (!sigue) return;
        setVelo(true);
        await espera(VELO_MS);
        if (sigue) useEntorno.getState().escenarioReady(id);
      } catch (error) {
        console.warn(`[entorno] No se pudo preparar el entorno ${id}.`, error);
        if (sigue) useEntorno.getState().escenarioFailed(id);
      }
    })();
    return () => {
      sigue = false;
    };
  }, [id, loading, level, lote]);
  // El velo se levanta cuando el entorno nuevo ya se dibujó.
  useEffect(() => {
    if (loading || !velo) return;
    const timer = setTimeout(() => setVelo(false), 160);
    return () => clearTimeout(timer);
  }, [loading, velo]);
  return velo;
}

function resolvePalette(): ScenePalette {
  const style = getComputedStyle(document.documentElement),
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d");
  const color = (token: string) => {
    if (!ctx) return MARCA.hormigon;
    ctx.fillStyle = style.getPropertyValue(token).trim();
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return `rgb(${d[0]},${d[1]},${d[2]})`;
  };
  return {
    sky: color("--scene-sky"),
    trim: color("--scene-trim"),
    glass: color("--scene-glass"),
    light: color("--scene-light"),
    warm: color("--scene-warm"),
    fabric: color("--scene-fabric"),
    accent: color("--laton"),
    invalid: color("--destructive"),
  };
}
/** Movimiento de cámara pedido con el teclado: giro e inclinación (rad) y factor de distancia. */
export type CameraNudge = (turn: number, tilt: number, zoom: number) => void;
/** Distancia máxima de la cámara sobre el terreno liso (cada entorno tiene la suya, ver `Escenario.camara`). */
const MAX_DISTANCE = 120;
/** Altura mínima sobre el terreno fuera del lote (m). */
const TERRAIN_CLEARANCE = 1.4;
/** Dónde estaba la cámara al empezar el cuadro. */
const PASO = new THREE.Vector3();
function CameraRig({ resetKey, dragging, onCamera, onControls, nudge }: { resetKey: number; dragging: boolean; onCamera:(camera:THREE.Camera)=>void; onControls:(controls:OrbitControlsImpl|null)=>void; nudge: { current: CameraNudge | null } }) {
  const landscape = useEntorno((s) => s.landscape);
  const { escenario, bioma, giro } = useEscenarioVisto();
  const suelo = useSuelo();
  const c = useConfigurator((s) => s.config),
    view = useConfigurator((s) => s.view),
    floor = useConfigurator((s) => s.activeFloor),
    under = useConfigurator((s) => s.underHouse);
  const { camera, invalidate, size } = useThree(),
    aspecto = size.width / Math.max(1, size.height),
    controls = useRef<OrbitControlsImpl>(null);
  const paseo = useEntorno((s) => s.paseo),
    antesDelPaseo = useRef<CameraPose | null>(null);
  const house = useHouseVolume(),
    parrillero = useParrilleroSpot(),
    presetN = useEntorno((s) => s.preset.n),
    malla = useFotosCasa(mallaAlLado);
  useEffect(()=>onCamera(camera),[camera,onCamera]);
  useEffect(() => { onControls(controls.current); return () => onControls(null); }, [view, onControls]);
  const goal = useRef({
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
    moving: false,
    tour: false,
    elapsed: 0,
    reduced: false,
    /** Recuperando el ángulo de la cámara después del paseo. */
    volver: false,
    /** Segundos del barrido interior (-1 = inactivo) y vista general de la que parte. */
    sweepT: -1,
    sweepNext: false,
    base: { position: [0, 0, 0], target: [0, 0, 0] } as CameraPose,
  });
  // Al salir a caminar se guarda la vista; al volver, la cámara regresa a ella (o va a la vista que se haya pedido, más abajo).
  useEffect(() => {
    const g = goal.current,
      ctrl = controls.current;
    if (paseo) {
      // (si la cámara venía yendo a una vista, por ejemplo a la vuelta de otro paseo, la que se guarda es esa)
      if (ctrl)
        antesDelPaseo.current = {
          position: (g.moving ? g.position : camera.position).toArray(),
          target: (g.moving ? g.target : ctrl.target).toArray(),
        };
      g.moving = g.tour = g.sweepNext = false;
      g.sweepT = -1;
      return;
    }
    const antes = antesDelPaseo.current;
    antesDelPaseo.current = null;
    if (!antes) return;
    g.volver = true;
    if (!ctrl || view !== "exterior") return;
    ctrl.target
      .copy(camera.position)
      .add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(6));
    // Si en el medio se pidió otra vista (se entró desde el interior o cambió la casa), va a esa.
    if (!g.moving) {
      g.position.fromArray(antes.position);
      g.target.fromArray(antes.target);
    }
    g.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    g.moving = true;
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al empezar y al terminar el paseo
  }, [paseo]);
  /**
   * De dónde sale lo que se ve: el arranque de cada modo, una vista pedida (frontal, con el mar de fondo…) o la mano de la persona, y
   * para qué forma del visor quedó. Con eso, al agrandar el visor, girar el celular o cambiar la casa, la cámara se acomoda sin perder lo elegido.
   */
  const vista = useRef({ de: "arranque" as "arranque" | "pedida" | "propia", aspecto: 1, modo: "" });
  const arranque = (): CameraPose => {
    if (view === "interior" || (view === "recorrido" && goal.current.reduced))
      return interiorCamera(c.contour, floorBase(c) + floor * FLOOR_STEP + 0.1, aspecto);
    const { width, depth } = houseDimensions(c),
      h = FLOOR_BASE + c.floors * FLOOR_STEP,
      modo = under ? "abajo" : view === "corte" ? "corte" : landscape ? "paisaje" : "liso";
    // Con la malla al lado, el encuadre abarca las dos y se centra entre ellas.
    const suma = malla && view === "exterior" ? anchoSumado(width, malla) : 0,
      cx = c.position.x + (Math.cos(c.rotation) * suma) / 2,
      cz = c.position.z + (Math.sin(c.rotation) * suma) / 2;
    const { position: [x, y, z], target: [tx, ty, tz] } = arranquePose(Math.max(width + suma, depth, h), h, aspecto, modo);
    return { position: [x + cx, y, z + cz], target: [tx + cx, ty, tz + cz] };
  };
  const pedida = (): CameraPose | null => {
    const { preset, trees } = useEntorno.getState();
    if (!preset.id) return null;
    if (preset.id === "parrillero") return parrillero && parrilleroPose(parrillero, house, aspecto);
    if (preset.id === "mar")
      return escenario.mar
        ? marPose(alMundo(...escenario.mar.mirada, giro), house, aspecto, escenario.mar.toma)
        : null;
    if (preset.id === "entera") {
      // Con la malla al lado hay que mostrar las dos: eso lo resuelve el arranque.
      if (malla) return arranque();
      const { width, depth } = houseDimensions(c),
        luz = (c.roofDirection === "x" ? width : depth) / (c.roofType === "dos" ? 2 : 1),
        pendiente = c.roofType === "plano" ? PLANO_PITCH : c.roofPitch;
      return enteraPose(house, luz * Math.tan((pendiente * Math.PI) / 180), c.deck.enabled ? c.deck.depth : 0, aspecto);
    }
    return presetPose(preset.id, house, aspecto, trees);
  };
  /** La cámara va hacia esa vista con su transición suave (o directo, si el sistema pide menos movimiento). */
  const ir = (pose: CameraPose, de: "arranque" | "pedida" | "propia") => {
    const g = goal.current;
    g.position.fromArray(pose.position);
    g.target.fromArray(pose.target);
    g.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    g.moving = true;
    vista.current.de = de;
    vista.current.aspecto = aspecto;
    invalidate();
  };
  useEffect(() => {
    const g = goal.current,
      v = vista.current,
      modo = [view, floor, under, resetKey, landscape, malla > 0].join(),
      // si solo cambió la casa, la vista pedida se vuelve a encuadrar
      sigue = v.de === "pedida" && v.modo === modo ? pedida() : null;
    v.modo = modo;
    g.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    g.elapsed = 0;
    g.tour = view === "recorrido" && !g.reduced;
    const pose = sigue ?? arranque();
    g.base = pose;
    g.sweepT = view === "interior" && g.sweepNext && !g.reduced ? 0 : -1;
    g.sweepNext = false;
    ir(pose, sigue ? "pedida" : "arranque");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cuando cambia la casa o el modo; el tamaño del visor va más abajo
  }, [c.m2, c.floors, c.shape, c.position.x, c.position.z,c.rotation,c.pileHeight,c.foundation, view, floor, under, resetKey, invalidate, landscape, malla > 0]);
  // Si la ventana cambió de tamaño mientras se miraba la planta (otra cámara), la de perspectiva vuelve con las medidas de ahora.
  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    camera.aspect = size.width / Math.max(1, size.height);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, invalidate]);
  // Teclado: gira, inclina y acerca con la misma transición suave que las vistas (directo si el sistema pide menos movimiento).
  useEffect(() => {
    nudge.current = (turn, tilt, zoom) => {
      const ctrl = controls.current;
      if (!ctrl || view === "planta") return;
      const g = goal.current;
      const from = g.moving ? g.position : camera.position;
      const target = g.moving ? g.target.clone() : ctrl.target.clone();
      const sph = new THREE.Spherical().setFromVector3(from.clone().sub(target));
      sph.theta += turn;
      sph.phi = Math.min(ctrl.maxPolarAngle, Math.max(0.12, sph.phi + tilt));
      sph.radius = Math.min(ctrl.maxDistance, Math.max(ctrl.minDistance, sph.radius * zoom));
      g.position.copy(target).add(new THREE.Vector3().setFromSpherical(sph));
      g.target.copy(target);
      vista.current.de = "propia";
      g.tour = false;
      g.sweepT = -1;
      g.sweepNext = false;
      g.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      g.moving = true;
      invalidate();
    };
    return () => {
      nudge.current = null;
    };
  }, [nudge, camera, view, invalidate]);
  // Vistas predefinidas (frontal, lateral, aérea, fachada, encuadre automático): se aplican al pedirlas, una vez por pedido.
  useEffect(() => {
    const g = goal.current,
      pose = presetN ? pedida() : null;
    if (!pose) return;
    g.tour = false;
    g.sweepT = -1;
    g.sweepNext = false;
    ir(pose, "pedida");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia el pedido (presetN)
  }, [presetN]);
  // El visor cambió de forma (pantalla completa, celular girado, vuelta del paseo): la misma vista, acomodada.
  useEffect(() => {
    const g = goal.current,
      v = vista.current,
      ctrl = controls.current;
    if (paseo || view === "planta" || g.tour || g.sweepT >= 0 || v.aspecto === aspecto) return;
    if (v.de !== "propia") return ir((v.de === "pedida" && pedida()) || arranque(), v.de);
    const aleja = alCambiarDeForma(v.aspecto, aspecto);
    v.aspecto = aspecto;
    if (!ctrl || view === "interior" || aleja === 1) return;
    const desde = g.moving ? g.position : camera.position,
      hacia = g.moving ? g.target.clone() : ctrl.target.clone(),
      ojo = hacia.clone().add(desde.clone().sub(hacia).multiplyScalar(aleja));
    ir({ position: ojo.toArray(), target: hacia.toArray() }, "propia");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambia la forma del visor o termina el paseo
  }, [aspecto, paseo]);
  useFrame((_, raw) => {
    const g = goal.current,
      ctrl = controls.current;
    // Caminando, la cámara es del paseo.
    if (!ctrl || paseo) return;
    const dt = Math.min(raw, 0.05),
      desde = PASO.copy(camera.position);
    let paso = 0;
    if (g.volver && camera instanceof THREE.PerspectiveCamera) {
      // el paseo usa un ángulo más abierto: se cierra junto con la vuelta de la cámara
      const falta = FOV - camera.fov;
      g.volver = !g.reduced && Math.abs(falta) > 0.05;
      camera.fov = g.volver ? camera.fov + falta * (1 - Math.exp(-8 * dt)) : FOV;
      camera.updateProjectionMatrix();
      invalidate();
    }
    if (g.tour) {
      g.elapsed += raw;
      const { width, depth } = houseDimensions(c),
        h = FLOOR_BASE + c.floors * FLOOR_STEP,
        extent = Math.max(width, depth, h);
      if (g.elapsed < TOUR_EXTERIOR_S) {
        const pose = exteriorOrbitPose(g.elapsed, extent, h, c.position);
        g.position.fromArray(pose.position);
        g.target.fromArray(pose.target);
      } else {
        // Termina la vuelta exterior: pasa al interior y ahí hace un barrido suave.
        g.sweepNext = true;
        useConfigurator.getState().setView("interior");
        g.tour = false;
      }
      g.moving = true;
    }
    if (g.sweepT >= 0 && view === "interior") {
      g.sweepT += raw;
      if (g.sweepT >= TOUR_INTERIOR_S) g.sweepT = -1;
      else g.position.fromArray(interiorSweepPose(g.base, g.sweepT, TOUR_INTERIOR_S).position);
      g.moving = true;
      invalidate();
    }
    if (g.moving && view!=="planta") {
      const alpha = g.reduced ? 1 : 1 - Math.exp(-8 * dt);
      if (ctrl.target.distanceTo(g.target) < 0.015) paso = alpha * camera.position.distanceTo(g.position);
      camera.position.lerp(g.position, alpha);
      ctrl.target.lerp(g.target, alpha);
      ctrl.update();
      g.moving =
        camera.position.distanceTo(g.position) > 0.015 || ctrl.target.distanceTo(g.target) > 0.015;
      invalidate();
    }
    if (g.tour) invalidate();
    // La cámara no atraviesa el suelo ni las paredes (en el interior solo queda por encima del piso activo).
    if (view !== "planta") {
      const fix = constrainCamera(
        camera.position.toArray() as [number, number, number],
        house,
        view === "interior" ? "interior" : under ? "under" : "exterior",
        view === "interior"
          ? floorBase(c) + floor * FLOOR_STEP
          : landscape
            ? Math.min(0, suelo(camera.position.x, camera.position.z))
            : 0,
      );
      if (fix.changed) {
        camera.position.set(fix.position[0], fix.position[1], fix.position[2]);
        invalidate();
      }
      // Con el paisaje, fuera del lote el terreno sube: la cámara queda siempre por encima de las lomas.
      if (landscape && view !== "interior") {
        const at = alPaisaje(camera.position.x, camera.position.z, giro);
        // (en la costa el terreno también baja: sobre el agua, la cámara queda por encima de las olas, y en la punta, de las rocas y los techos)
        const pueblo = bioma.pueblo?.(),
          techo = pueblo ? techoDelPueblo(pueblo, at.x, at.z) : -Infinity;
        const ground = Math.max(suelo(camera.position.x, camera.position.z), bioma.mar?.nivel ?? 0, techo);
        const minY = ground + TERRAIN_CLEARANCE * Math.min(1, Math.abs(ground));
        if (ground !== 0 && camera.position.y < minY) {
          camera.position.y = minY;
          invalidate();
        }
      }
      // Si algo la frena antes de llegar (el suelo, una pared, el límite para alejarse), se queda ahí: no sigue empujando ni dibujando.
      if (paso > 0 && camera.position.distanceTo(desde) < paso * 0.02) g.moving = false;
    }
  });
  const interior = view === "interior";
  if (view === "planta")
    return (
      <>
        <OrthographicCamera
          makeDefault
          position={[c.position.x, 60, c.position.z]}
          zoom={
            Math.min(size.width, size.height) /
            (Math.max(houseDimensions(c).width, houseDimensions(c).depth) + 4)
          }
          near={0.1}
          far={150}
          rotation={[-Math.PI / 2, 0, 0]}
        />
        <OrbitControls
          makeDefault
          enabled={!dragging}
          enableRotate={false}
          touches={{ONE:THREE.TOUCH.PAN,TWO:THREE.TOUCH.DOLLY_PAN}}
          minZoom={5}
          maxZoom={150}
          target={[c.position.x, 0, c.position.z]}
        />
      </>
    );
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enabled={!dragging && !paseo}
      enableDamping
      dampingFactor={0.09}
      minDistance={interior ? 0.3 : 3}
      maxDistance={landscape ? escenario.camara.lejos : MAX_DISTANCE}
      enableZoom
      maxPolarAngle={under ? Math.PI * 0.51 : Math.PI * 0.48}
      enablePan
      touches={{ONE:THREE.TOUCH.ROTATE,TWO:THREE.TOUCH.DOLLY_PAN}}
      onStart={() => {
        vista.current.de = "propia";
        goal.current.moving = false;
        goal.current.tour = false;
        goal.current.sweepT = -1;
        goal.current.sweepNext = false;
      }}
    />
  );
}
/** Qué puerta o ventana se tiene adelante en el paseo, y el botón para usarla (con el dedo, el mouse o la tecla E). */
function AvisoDeAbertura({ tactil, onUsar }: { tactil: boolean; onUsar: () => void }) {
  const adelante = useAberturas((s) => s.adelante);
  return (
    <div
      className={`pointer-events-none absolute flex justify-center ${tactil ? "bottom-20 right-3" : "inset-x-3 bottom-6"}`}
      aria-live="polite"
    >
      {adelante && (
        <button type="button" className="boton boton--solido boton--chico pointer-events-auto" onClick={onUsar}>
          {!tactil && (
            <kbd className="cifras grid size-6 place-items-center border border-current text-xs" aria-hidden="true">
              E
            </kbd>
          )}
          {adelante.abierta ? "Cerrar" : "Abrir"} {adelante.nombre}
        </button>
      )}
    </div>
  );
}
export default function Viewer3D({ onFail }: { onFail: () => void }) {
  const s = useConfigurator(),
    [palette, setPalette] = useState<ScenePalette | null>(null),
    [dragging, setDragging] = useState<string | null>(null),
    [resetKey, setResetKey] = useState(0),
    [busy, setBusy] = useState(false),
    [low, setLow] = useState(false),
    [recording, setRecording] = useState<{ since: number; tour: boolean } | null>(null),
    [clock, setClock] = useState(0),
    [note, setNote] = useState<string | null>(null),
    [canRecord, setCanRecord] = useState(false),
    [visible, setVisible] = useState(true);
  const movingTree = useEntorno((st) => st.movingTree);
  const landscape = useEntorno((st) => st.landscape);
  // La malla hecha desde fotos puede verse sola: ahí la casa editable espera sin dibujarse (caminando siempre se ve).
  const hayMalla = useFotosCasa((st) => st.malla.fase === "lista"),
    soloMalla = useFotosCasa((st) => st.malla.fase === "lista" && st.malla.modo === "sola");
  const nudge = useRef<CameraNudge | null>(null);
  const paseo = useEntorno((st) => st.paseo),
    setPaseo = useEntorno((st) => st.setPaseo),
    palanca = useRef<Palanca>({ x: 0, y: 0 }),
    usarAbertura = useRef<(() => void) | null>(null),
    [tactil, setTactil] = useState(esTactil),
    // Pantalla completa: a pedido y, en el celular, siempre que se camina.
    [amplio, setAmplio] = useState(false),
    pleno = amplio || (paseo && tactil),
    // En pantallas chicas la ayuda del paseo se va con los primeros pasos, para no tapar la vista.
    [ayuda, setAyuda] = useState(true);
  // Al empezar a caminar, el visor queda a la vista y con el foco (las teclas valen enseguida).
  useEffect(() => {
    if (!paseo) return;
    setAyuda(true);
    setTactil(esTactil());
    const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    holder.current?.scrollIntoView({ block: "nearest", behavior: suave ? "smooth" : "auto" });
    holder.current?.focus({ preventScroll: true });
  }, [paseo]);
  /** El foco vuelve al visor cuando el botón que se tocó desaparece: las teclas siguen valiendo. */
  const alVisor = () => holder.current?.focus({ preventScroll: true });
  // El paseo es con la casa entera a la vista: cambiar de vista, mirar bajo la casa o apagar el entorno lo termina.
  useEffect(() => {
    if (paseo && (s.view !== "exterior" || s.underHouse || !landscape)) setPaseo(false);
  }, [paseo, s.view, s.underHouse, landscape, setPaseo]);
  /** Teclado con el foco en el visor: flechas para girar e inclinar, + y − para acercar y alejar, 0 o Inicio para volver. */
  const onKeyDown = (ev: KeyboardEvent<HTMLDivElement>) => {
    // (el Escape que termina el paseo llega acá con el paseo ya terminado, y atendido)
    if (amplio && !paseo && !ev.defaultPrevented && ev.key === "Escape") return setAmplio(false);
    if (paseo || ev.target !== ev.currentTarget || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const step = ev.shiftKey ? 0.4 : 0.18;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => nudge.current?.(-step, 0, 1),
      ArrowRight: () => nudge.current?.(step, 0, 1),
      ArrowUp: () => nudge.current?.(0, -step * 0.5, 1),
      ArrowDown: () => nudge.current?.(0, step * 0.5, 1),
      "+": () => nudge.current?.(0, 0, 0.85),
      "=": () => nudge.current?.(0, 0, 0.85),
      PageUp: () => nudge.current?.(0, 0, 0.85),
      "-": () => nudge.current?.(0, 0, 1.18),
      _: () => nudge.current?.(0, 0, 1.18),
      PageDown: () => nudge.current?.(0, 0, 1.18),
      "0": () => setResetKey((v) => v + 1),
      Home: () => setResetKey((v) => v + 1),
    };
    const action = actions[ev.key];
    if (!action) return;
    ev.preventDefault();
    action();
  };
  // Entorno a la vista (mientras se prepara uno nuevo sigue el anterior) y velo del cambio.
  const { escenario, bioma } = useEscenarioVisto(),
    pedido = useEntorno((st) => (st.escenarioLoading ? st.escenario : null)),
    velo = useCambioDeEntorno();
  const fx = useEffectiveFx();
  const postOk = useRenderFx((st) => st.failed === null);
  const post = useRef<PostApi | null>(null);
  const invalidateRef = useRef<(() => void) | null>(null);
  const houseVol = useHouseVolume();
  // Vegetación inicial (la del entorno a la vista, mientras nadie la cambie) y, si la casa cambia de lugar o de tamaño, la aleja de las paredes.
  useEffect(() => {
    const st = useEntorno.getState();
    st.seed(houseVol);
    st.clear(houseVol);
  }, [houseVol, escenario.id]);
  const holder = useRef<HTMLDivElement>(null);
  const renderer = useRef<THREE.WebGLRenderer | null>(null),
    scene = useRef<THREE.Scene | null>(null),
    camera = useRef<THREE.Camera | null>(null);
  const orbit = useRef<OrbitControlsImpl | null>(null);
  const recorder = useRef<RecorderHandle | null>(null),
    noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    logoRef = useRef<Promise<HTMLImageElement | null> | null>(null),
    tourSeen = useRef(false);
  /** Aviso breve de estado (captura / grabación); lo leen los lectores de pantalla. */
  const flash = useCallback((text: string | null, ms = 8000) => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
    setNote(text);
    noteTimer.current = text ? setTimeout(() => setNote(null), ms) : null;
  }, []);
  // Al cambiar de terminación, un aviso breve dice qué cambió en la casa (los mismos nombres de la planilla de materiales).
  const finishId = s.config.finish,
    lastFinish = useRef(finishId);
  useEffect(() => {
    if (lastFinish.current === finishId) return;
    lastFinish.current = finishId;
    const m = FINISH_MATERIALS[finishId];
    flash(
      `Terminación ${FINISH_NAMES[finishId]} · Paredes: ${MATERIAL_NAMES[m.wall]} · Piso: ${MATERIAL_NAMES[m.floor]} · Exterior: ${MATERIAL_NAMES[m.siding]}`,
      5000,
    );
  }, [finishId, flash]);
  const getLogo = () => {
    if (!logoRef.current) logoRef.current = loadLogo(logo.url).then((img) => { if (!img) logoRef.current = null; return img; });
    return logoRef.current;
  };
  const zoomView = (factor: number) => {
    const ctrl = orbit.current, cam = camera.current;
    if (!ctrl || !cam) return;
    const offset = cam.position.clone().sub(ctrl.target);
    const length = offset.length();
    if (length < 0.001) return;
    offset.multiplyScalar(Math.min(ctrl.maxDistance, Math.max(ctrl.minDistance, length * factor)) / length);
    cam.position.copy(ctrl.target).add(offset);
    ctrl.dispatchEvent({ type: 'start', target: ctrl });
    ctrl.update();
    ctrl.dispatchEvent({ type: 'change', target: ctrl });
  };
  const stopContextWatch = useRef<(() => void) | null>(null);
  useEffect(() => () => {
    stopContextWatch.current?.();
    stopContextWatch.current = null;
  }, []);
  // El cielo animado solo corre mientras el visor está en pantalla.
  useEffect(() => {
    const el = holder.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => setVisible(entries.some((e) => e.isIntersecting)), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    setPalette(resolvePalette());
    // Celular o tableta: pantalla chica, o pantalla táctil sin mouse (también en horizontal).
    const mobile = window.matchMedia("(max-width: 767px)").matches || window.matchMedia("(pointer: coarse) and (hover: none)").matches;
    setLow(mobile || navigator.hardwareConcurrency <= 4);
    // Calidad de render inicial según el equipo (una sola vez por carga de la página; después manda lo que elija la persona).
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    useRenderFx.getState().init({ mobile, cores: navigator.hardwareConcurrency, memoryGB: nav.deviceMemory, saveData: nav.connection?.saveData === true });
    setCanRecord(recordingSupport().supported);
  }, []);
  useEffect(() => () => {
    recorder.current?.cancel();
    recorder.current = null;
    if (noteTimer.current) clearTimeout(noteTimer.current);
  }, []);
  useEffect(() => {
    const stop = () => setDragging(null);
    window.addEventListener("pointerup", stop);
    return () => window.removeEventListener("pointerup", stop);
  }, []);
  /** Imagen PNG en 4K (lado mayor 3840 px) con el logo de SCH como marca de agua. */
  const capture = async () => {
    const gl = renderer.current,
      sc = scene.current,
      cam = camera.current;
    if (!gl || !sc || !cam || recorder.current) return;
    setBusy(true);
    flash("Generando imagen 4K…", 60000);
    try {
      // Un cuadro de respiro para que se vea el aviso antes del trabajo pesado.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      // Con efectos de render activos, la captura pasa por la misma cadena que el visor (si falla, sale sin efectos y se avisa).
      const withFx = post.current;
      let withoutFx = false;
      const shot = await captureHiRes({
        gl, scene: sc, camera: cam, logo: await getLogo(),
        ...(withFx
          ? {
              draw: (size: { width: number; height: number }) => {
                try { withFx.renderOnce(size); } catch (error) { console.warn("[render] La captura con efectos falló; se hace sin efectos.", error); withoutFx = true; gl.render(sc, cam); }
              },
              restored: () => invalidateRef.current?.(),
            }
          : {}),
      });
      downloadBlob(shot.blob, mediaFileName("imagen", shot.size, "png"));
      const px = `${shot.size.width} × ${shot.size.height} px`;
      flash(withoutFx ? `Imagen guardada (${px}) sin efectos de render: tu dispositivo no pudo aplicarlos en esa resolución.` : shot.is4K ? `Imagen 4K guardada (${px}).` : `Tu dispositivo no permite 4K: la imagen se guardó en ${px}.`);
    } catch {
      flash(null);
      s.setError("No pudimos descargar la imagen. Probá nuevamente.");
    } finally {
      setBusy(false);
    }
  };
  /** Termina la grabación y descarga el video. */
  const stopRecord = useCallback(async () => {
    const handle = recorder.current;
    if (!handle) return;
    recorder.current = null;
    setRecording(null);
    try {
      const result = await handle.stop();
      downloadBlob(result.blob, mediaFileName("recorrido", result.size, result.extension));
      flash(`Recorrido guardado: ${formatClock(result.durationMs)}, ${result.size.width} × ${result.size.height} px, ${result.extension.toUpperCase()}.`);
    } catch {
      flash(null);
      useConfigurator.getState().setError("No pudimos guardar el video. Probá nuevamente.");
    }
  }, [flash]);
  /**
   * Graba lo que se ve en el visor (con marca de agua). Si el sistema permite animaciones, arranca el recorrido automático
   * (vuelta exterior + barrido interior) y se detiene solo al terminar; si no, graba tu navegación hasta que toques Detener.
   */
  const startRecord = async () => {
    const gl = renderer.current;
    if (!gl || recorder.current || busy) return;
    try {
      const handle = startRecording({ source: gl.domElement, logo: await getLogo(), longSide: low ? 1280 : RECORD_LONG_SIDE, onLimit: () => void stopRecord() });
      recorder.current = handle;
      const tour = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      tourSeen.current = false;
      setClock(0);
      setRecording({ since: performance.now(), tour });
      flash(tour ? "Grabando el recorrido. Se detiene solo al terminar." : "Grabando. Navegá por el modelo y tocá Detener.", 6000);
      if (tour) {
        if (s.view === "recorrido") setResetKey((v) => v + 1);
        else s.setView("recorrido");
      }
    } catch {
      flash(null);
      s.setError("Tu navegador no permite grabar video. Probá con Chrome, Edge o Safari actualizado.");
    }
  };
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setClock(performance.now() - recording.since), 250);
    return () => clearInterval(timer);
  }, [recording]);
  // Recorrido automático: cuando la vuelta exterior termina (la vista deja de ser "recorrido") sigue el barrido interior y se corta.
  useEffect(() => {
    if (!recording?.tour) return;
    if (s.view === "recorrido") { tourSeen.current = true; return; }
    if (!tourSeen.current) return;
    const timer = setTimeout(() => void stopRecord(), TOUR_TAIL_MS);
    return () => clearTimeout(timer);
  }, [recording, s.view, stopRecord]);
  // Color del suelo que rodea a la casa: el que le devuelve la luz desde abajo.
  const rebote = colorDelRebote(s.config.ground, landscape ? escenario.suelo : "lote");
  const sinTecho = s.view === "interior" || s.view === "corte" || s.view === "planta";
  const views: { id: ViewId; name: string; Icon: typeof Eye }[] = [
    { id: "planta", name: "Planta", Icon: ScanLine },
    { id: "exterior", name: "Exterior", Icon: Eye },
    { id: "interior", name: "Interior", Icon: Layers3 },
    { id: "corte", name: "Corte", Icon: ScanLine },
    { id: "recorrido", name: "Recorrido", Icon: Route },
  ];
  return (
    <div
      ref={holder}
      data-pleno={pleno || undefined}
      className="config-viewer relative min-w-0 overflow-hidden focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      role="region"
      aria-roledescription="visor 3D"
      aria-label="Vista 3D de tu cabaña"
      aria-describedby="visor-3d-teclado"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onDoubleClick={() => !paseo && setResetKey((v) => v + 1)}
    >
      <p id="visor-3d-teclado" className="sr-only">
        Arrastrá para girar, usá dos dedos o la rueda para acercar. Con el teclado, en el visor:
        flechas para girar e inclinar la vista, más y menos para acercar y alejar, cero para volver
        a la vista inicial. Con el botón Caminar recorrés la casa y el entorno a la altura de los ojos:
        W, A, S y D para moverte, flechas izquierda y derecha para girar, E para abrir y cerrar la
        puerta o la ventana que tengas adelante y Escape para terminar. En una computadora, el mouse
        mueve la mirada sin apretar ningún botón; el clic derecho lo suelta para usar los botones.
      </p>
      {palette && (
        <Canvas
          frameloop="demand"
          shadows="percentage"
          dpr={[1, fx.post ? fx.profile.dprMax : low ? 1.5 : 2]}
          camera={{ position: [12, 9, 14], fov: 45, near: 0.08, far: 1400 }}
          gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
          onPointerMissed={() => {
            // Tocar el terreno vacío deselecciona el árbol (si no se está plantando uno nuevo).
            const e = useEntorno.getState();
            if (e.selectedTree && !e.placing && !e.movingTree) e.selectTree(null);
          }}
          onCreated={({ gl, scene: sc, camera: cam, invalidate }) => {
            invalidateRef.current = invalidate;
            renderer.current = gl;
            scene.current = sc;
            camera.current = cam;
            gl.toneMapping = CON_TONO_PROPIO
              ? THREE.CustomToneMapping
              : THREE.ACESFilmicToneMapping;
            stopContextWatch.current?.();
            stopContextWatch.current = watchViewerContext(gl.domElement, onFail);
          }}
          fallback={
            <div className="p-8 text-foreground">
              El visor 3D no está disponible en este dispositivo. El precio y los pasos del panel funcionan igual.
            </div>
          }
        >
          <SafeBoundary
            label="El cielo y las luces"
            fallback={<StaticLights palette={palette} shadows={fx.shadows.enabled} />}
          >
            <Atmosphere
              low={low}
              shadows={fx.shadows.enabled}
              shadowSize={fx.shadows.size}
              post={fx.post}
              ground={rebote}
            />
          </SafeBoundary>
          <SafeBoundary label="Las nubes" fallback={null}>
            <Nubes calidad={fx.nubes} low={low} active={visible} />
          </SafeBoundary>
          <SombrasAlCambiar />
          {CON_LUZ_PROPIA && (
            <SafeBoundary label="La luz de los ambientes" fallback={null}>
              <LuzDeLaCasa
                ground={rebote}
                mirada={!sinTecho ? "caminando" : s.view === "interior" ? "adentro" : "deArriba"}
                low={low}
                active={visible}
              />
            </SafeBoundary>
          )}
          {fx.reflections ? (
            <SafeBoundary
              label="Los reflejos del cielo"
              fallback={<FixedReflections ground={rebote} interior={sinTecho} />}
            >
              <SkyReflections
                resolution={fx.profile.reflectionRes}
                ground={rebote}
                interior={sinTecho}
              />
            </SafeBoundary>
          ) : (
            <FixedReflections ground={rebote} interior={sinTecho} />
          )}
          <Suspense fallback={null}>
            <Ground />
            {(!soloMalla || paseo) && (
              <House palette={palette} dragging={dragging} setDragging={setDragging} />
            )}
          </Suspense>
          {hayMalla && s.view === "exterior" && !paseo && (
            <SafeBoundary label="La malla de referencia" fallback={null}>
              <MallaReferencia sombras={fx.shadows.enabled} />
            </SafeBoundary>
          )}
          <SafeBoundary label="La vegetación" fallback={null}>
            <Trees shadows={fx.shadows.enabled} palette={palette} />
            <TreeInteraction palette={palette} />
          </SafeBoundary>
          {/* Entorno alrededor del lote (árboles, arbustos, pastos y, en la costa, el mar y las rocas): se arma cuando el navegador queda libre. */}
          {landscape && (
            <SafeBoundary
              key={escenario.id}
              label="El entorno"
              fallback={<ReportEscenarioFailure id={escenario.id} />}
            >
              <Forest
                ground={s.config.ground === "arena" ? "arena" : "pasto"}
                shadows={fx.shadows.enabled && fx.post}
              />
              {escenario.mar && <Mar animado={visible && !low} />}
              {bioma.piedra && <Granito />}
              {bioma.pueblo && <Pueblo />}
              {bioma.sombraLejana && fx.shadows.enabled && (
                <SombraLejana />
              )}
              {bioma.rocas && <Rocas />}
            </SafeBoundary>
          )}
          <AberturasEnMarcha />
          <MouseDelPaseo />
          {paseo && (
            <Paseo holder={holder} palanca={palanca} usar={usarAbertura} onAndar={() => setAyuda(false)} />
          )}
          <CameraRig
            nudge={nudge}
            onControls={ctrl => { orbit.current = ctrl; }}
            onCamera={cam=>{camera.current=cam;}}
            resetKey={resetKey}
            dragging={
              !!dragging || !!s.placing || s.editing || s.tool === "wall" || s.tool === "contour" || !!movingTree
            }
          />
          {/* Postproducción: oclusión ambiental, brillo, tono de cine y color. Se apaga sola si falla (ver PostFX). */}
          <SafeBoundary key={postOk ? "post-on" : "post-off"} label="La postproducción" fallback={<ReportPostFailure />}>
            <PostFX api={post} />
          </SafeBoundary>
        </Canvas>
      )}
      {/* Velo del cambio de entorno: tapa el instante en el que se reemplaza el paisaje. */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 bg-secondary transition-opacity duration-200 motion-reduce:transition-none ${velo ? "opacity-100" : "opacity-0"}`}
      />
      {paseo && !tactil && <MiraDelPaseo />}
      <div className="taller-encima absolute inset-x-3 top-3 flex flex-wrap items-start gap-2">
        <div role="group" aria-label="Vistas" className="taller-vistas" data-paseo={paseo || undefined}>
          {views.map(({ id, name, Icon }) => (
            <button key={id} type="button" data-vista aria-pressed={!paseo && s.view === id} onClick={() => s.setView(id)}>
              <Icon size={16} aria-hidden="true" />
              {name}
            </button>
          ))}
          {landscape && (
            <button
              type="button"
              aria-pressed={paseo}
              title="Recorré la casa y el entorno a la altura de los ojos: el mouse mueve la mirada y Esc termina"
              onClick={() => {
                if (!paseo && s.view !== "exterior") s.setView("exterior");
                if (!paseo && s.underHouse) s.toggleUnder();
                setPaseo(!paseo);
              }}
            >
              <Footprints size={16} aria-hidden="true" />
              Caminar
            </button>
          )}
          {paseo && (
            <button
              type="button"
              onClick={() => {
                setPaseo(false);
                alVisor();
              }}
            >
              <X size={16} aria-hidden="true" />
              Salir{tactil ? "" : " (Esc)"}
            </button>
          )}
        </div>
        {paseo && <AyudaDelPaseo tactil={tactil} corta={!ayuda} />}
      </div>
      {paseo && tactil && (
        <PalancaPaseo palanca={palanca} onChange={() => invalidateRef.current?.()} />
      )}
      {paseo && (
        <AvisoDeAbertura
          tactil={tactil}
          onUsar={() => {
            usarAbertura.current?.();
            alVisor();
          }}
        />
      )}
      {(s.view === "interior" || s.view === "corte" || s.view === "planta") && s.config.floors > 1 && (
        <div className="absolute left-3 top-[4.25rem] flex gap-px">
          {Array.from({ length: s.config.floors }, (_, i) => (
            <Button
              key={i}
              variant={i === s.activeFloor ? "elegido" : "secondary"}
              className="min-h-11 text-xs"
              onClick={() => s.setFloor(i)}
              aria-pressed={i === s.activeFloor}
            >
              {i === 0 ? "Planta baja" : `${i}ª planta`}
            </Button>
          ))}
        </div>
      )}
      <div className="absolute bottom-3 left-3 right-3 flex justify-between gap-2">
        <div className={`flex gap-px ${paseo ? "invisible" : ""}`}>
          <Button
            variant="secondary"
            size="icon"
            className="h-11 w-11 bg-background disabled:opacity-100 disabled:text-muted-foreground/60"
            title="Centrar casa"
            aria-label="Centrar casa"
            onClick={() => setResetKey((v) => v + 1)}
          >
            <Focus size={18} />
          </Button>
          <Button
            variant={s.underHouse ? "elegido" : "secondary"}
            size="icon"
            className="h-11 w-11"
            title={s.underHouse ? "Ver bajo la casa (activado): tocá para volver" : "Ver bajo la casa"}
            aria-label="Ver bajo la casa"
            aria-pressed={s.underHouse}
            onClick={s.toggleUnder}
          >
            <ArrowDown size={18} />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            className="h-11 w-11 bg-background disabled:opacity-100 disabled:text-muted-foreground/60"
            disabled={!s.past.length}
            title="Deshacer"
            aria-label="Deshacer"
            onClick={s.undo}
          >
            <Undo2 size={17} />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            className="h-11 w-11 bg-background disabled:opacity-100 disabled:text-muted-foreground/60"
            disabled={!s.future.length}
            title="Rehacer"
            aria-label="Rehacer"
            onClick={s.redo}
          >
            <Redo2 size={17} />
          </Button>
        </div>
        <div className="flex gap-px">
          <Button
            variant={recording ? "destructive" : "secondary"}
            size="icon"
            className="h-11 w-11"
            aria-label={recording ? "Detener grabación" : "Grabar recorrido"}
            title={canRecord ? (recording ? "Detener y descargar el video" : "Grabar recorrido en video (con marca de agua)") : "Tu navegador no permite grabar video"}
            aria-pressed={!!recording}
            disabled={!canRecord || busy}
            onClick={() => (recording ? void stopRecord() : void startRecord())}
          >
            {recording ? <Square size={16} fill="currentColor" /> : <Video size={18} />}
          </Button>
          <Button
            variant="secondary"
            size="icon"
            className="relative h-11 w-11"
            aria-label="Capturar imagen 4K"
            title="Capturar imagen en 4K (con marca de agua)"
            disabled={busy || !!recording}
            onClick={capture}
          >
            {busy ? <Loader2 size={18} className="animate-spin motion-reduce:animate-none" /> : <Camera size={18} />}
            <span aria-hidden="true" className="absolute right-0 top-0 bg-foreground px-1 text-[0.6875rem] font-bold leading-4 text-background">4K</span>
          </Button>
          {!(paseo && tactil) && (
            <Button
              variant="secondary"
              size="icon"
              className="h-11 w-11"
              aria-label="Pantalla completa"
              title={amplio ? "Volver al tamaño normal" : "Pantalla completa"}
              aria-pressed={amplio}
              onClick={() => {
                setAmplio(!amplio);
                holder.current?.focus({ preventScroll: true });
              }}
            >
              {amplio ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </Button>
          )}
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-3 bottom-[4.25rem] flex items-end justify-between gap-2">
        <p role="status" aria-live="polite" className={`max-w-[75%] border border-border bg-background/90 px-3 py-1.5 text-xs text-foreground ${note ? "" : "sr-only"}`}>{note}</p>
        {pedido && (
          <span className="inline-flex items-center gap-2 border border-border bg-background/90 px-3 py-1.5 text-xs text-foreground">
            <Loader2
              size={14}
              className="animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
            Preparando {escenarioDe(pedido).name}…
          </span>
        )}
        {recording && (
          <span className="ml-auto inline-flex items-center gap-2 border border-border bg-background/90 px-3 py-1.5 text-xs font-semibold tabular-nums text-foreground">
            <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-destructive motion-reduce:animate-none" />
            REC {formatClock(clock)}
          </span>
        )}
      </div>
      {s.view === 'interior' && <div className="absolute right-3 top-[4.25rem] flex flex-col gap-px">
        <Button variant="secondary" size="icon" className="h-11 w-11" aria-label="Acercar interior" title="Acercar interior" onClick={() => zoomView(0.8)}><ZoomIn size={18} /></Button>
        <Button variant="secondary" size="icon" className="h-11 w-11" aria-label="Alejar interior" title="Alejar interior" onClick={() => zoomView(1.25)}><ZoomOut size={18} /></Button>
      </div>}
    </div>
  );
}

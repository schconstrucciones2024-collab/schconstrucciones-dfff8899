import {
  useEffect,
  useMemo,
  useRef,
  type PointerEvent as PointerEventReact,
  type RefObject,
} from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OPENINGS_CATALOG } from "@/config/openingsCatalog";
import { DECK_WALL, deckPlacement, resolveDeck } from "@/config/deckGeometry";
import { alMundo, alPaisaje } from "@/config/escenarios";
import type { Point } from "@/config/geometry";
import { MARCA } from "@/config/marca";
import { exteriorThickness } from "@/config/systems";
import { aberturaCerca, correrse, cortes, paradaFrente } from "@/lib/aberturas";
import { marAdentro, tierraAdentro } from "@/lib/costa";
import type { ForestKind } from "@/lib/landscape";
import { solidosDelPueblo } from "@/lib/pueblo";
import { solidosDeRocas } from "@/lib/rocas";
import { camino, derecho } from "@/lib/caminos";
import { MOUSE } from "@/lib/mirada";
import {
  PASEO,
  acotarMirada,
  anguloCerca,
  caminante,
  caminar,
  enMovimiento,
  esTeclaDeAbrir,
  esTeclaDePaseo,
  haciaElMundo,
  indiceDeTroncos,
  pedidoDeTeclas,
  puntoDePartida,
  rumboHacia,
  tapado,
  tocar,
  vaiven,
  velocidadPedida,
  type Circulo,
  type MundoPaseo,
} from "@/lib/paseo";
import { CUERPO, indiceDeSolidos } from "@/lib/solidos";
import { footprintWorld } from "@/lib/vegetation";
import { useConfigurator } from "@/store/useConfigurator";
import { useEntorno } from "@/store/useEntorno";
import {
  aberturaPorId,
  aberturas,
  abrirOCerrar,
  apertura,
  avanzarAberturas,
  cerrarTodo,
  empujarHojas,
  estaAbierta,
  hojasAhora,
  ponerAberturas,
  ponerCuerpo,
  useAberturas,
} from "./aberturasVivas";
import { useEscenarioVisto, useLandscapeData, useLandscapeLevel } from "./landscape/Landscape";
import { useSuelo } from "./landscape/useApoyo";
import { enLaVista, esTactil, mirarConMouse, useMouse } from "./mouseDelPaseo";
import { aberturasDeLaCasa, entradaDe, solidosDeLaCasa, type DeckEnPlanta } from "./mundoDePaseo";
import { useHouseVolume } from "./useHouseVolume";
import { useParrilleroInfo } from "./useParrilleroInfo";

/**
 * Paseo a pie por la casa y su entorno: la cámara queda a la altura de los ojos y se camina con el teclado, tocando el piso, con la
 * rueda o, en pantallas táctiles, con una palanca. Para mirar alrededor se mueve el mouse, sin apretar nada (`mouseDelPaseo.ts`), o
 * se arrastra el dedo. Puertas y ventanas se abren y se cierran. Las reglas del cuerpo (choques, escalones, andar) están en
 * `src/lib/paseo.ts`; las de las hojas, en `src/lib/aberturas.ts`, y qué hay en la casa, en `mundoDePaseo.ts`. El componente existe
 * solo mientras dura el paseo: al terminar, `CameraRig` vuelve a la vista anterior y `AberturasEnMarcha` cierra lo que quedó abierto.
 */

/** Lo que pide la palanca en pantalla: al costado (x) y hacia adelante (y), de −1 a 1. */
export type Palanca = { x: number; y: number };

/** Duración del paso de la vista de la casa a la del paseo (s). */
const ENTRADA = 1.3;
/** Con esta distancia caminada, la persona ya sabe cómo moverse (m). */
const PRIMEROS_PASOS = 2;
/** Con este giro del mouse, la persona ya está mirando hacia donde quiere: menos es el temblor de la mano (rad). */
const MIRA_SOLA = 0.025;
const suave = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const menosMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Radio del tronco de cada especie plantada o del bosque, para una planta de tamaño 1 (m). Las matas cerradas chocan enteras. */
const TRONCO: Record<ForestKind, number> = {
  pino: 0.26,
  eucalipto: 0.28,
  palmera: 0.34,
  nativo: 0.32,
  arbusto: 0.55,
  acacia: 1.6,
  pinoCosta: 0.3,
  eucaliptoCosta: 0.32,
};

/** Hasta dónde se entra al agua desde la orilla (m): en la playa abierta, a mojarse los pies. */
const EN_EL_AGUA = { playa: 2.4, orilla: -0.6 } as const;
/** Lo más hondo que se pisa entre las rocas (m). */
const HASTA_LA_RODILLA = 0.35;

/** Todo lo que hay que saber del diseño y del entorno para caminar. */
function useMundo() {
  const c = useConfigurator((s) => s.config),
    house = useHouseVolume(),
    { status, obstacle } = useParrilleroInfo(c),
    { escenario, bioma, giro } = useEscenarioVisto(),
    data = useLandscapeData(bioma, useLandscapeLevel()),
    suelo = useSuelo(),
    plantados = useEntorno((s) => (s.showVegetation ? s.trees : null)),
    conParrillero = c.parrillero.enabled;
  const casa = useMemo(() => {
    const espesor = exteriorThickness(c.finish),
      d = resolveDeck(c.deck, c.contour, espesor),
      puerta = c.openings.find(
        (o) => o.floor === 0 && o.wall === DECK_WALL && OPENINGS_CATALOG[o.type].door,
      ),
      lugar = d.enabled
        ? deckPlacement(c.contour, espesor, d, puerta ? puerta.offset : null)
        : null,
      deck: DeckEnPlanta | null = lugar ? { deck: d, lugar, obstaculo: obstacle } : null,
      solidos = solidosDeLaCasa(c, deck, conParrillero ? status.corners : []),
      lista = aberturasDeLaCasa(c, solidos);
    return { solidos: indiceDeSolidos(solidos), aberturas: lista, entrada: entradaDe(c, lista) };
  }, [c, obstacle, status.corners, conParrillero]);
  const troncos = useMemo(() => {
    const lista: Circulo[] = (plantados ?? []).map((t) => ({
      x: t.x,
      z: t.z,
      r: TRONCO[t.kind] * t.scale,
    }));
    if (data) {
      for (const t of data.trees)
        lista.push({ ...alMundo(t.x, t.z, giro), r: TRONCO[t.kind] * t.scale });
      for (const t of data.shrubs)
        lista.push({ ...alMundo(t.x, t.z, giro), r: TRONCO.arbusto * t.scale });
      for (const t of data.plants)
        if (t.kind === "cortadera") lista.push({ ...alMundo(t.x, t.z, giro), r: 0.4 * t.scale });
    }
    for (const p of bioma.pueblo?.().postes ?? [])
      lista.push({ ...alMundo(p.x, p.z, giro), r: 0.13 });
    return indiceDeTroncos(lista);
  }, [plantados, data, bioma, giro]);
  // Las rocas y las casas del lugar: lo que hay afuera del lote.
  const alrededor = useMemo(() => {
    const { paseo, centro = [0, 0] } = escenario.camara,
      alcance = paseo + Math.hypot(...centro),
      pueblo = bioma.pueblo?.(),
      solidos = solidosDeRocas(data?.rocas ?? [], giro, alcance);
    if (pueblo)
      for (const s of solidosDelPueblo(pueblo))
        if (s.ring.some((p) => Math.hypot(p.x, p.z) < alcance + 2))
          solidos.push({ ...s, ring: s.ring.map((p) => alMundo(p.x, p.z, giro)) });
    return solidos.length ? indiceDeSolidos(solidos) : null;
  }, [data, bioma, giro, escenario]);
  return useMemo(() => {
    const planta = footprintWorld(house),
      centro = {
        x: planta.reduce((a, p) => a + p.x / planta.length, 0),
        z: planta.reduce((a, p) => a + p.z / planta.length, 0),
      },
      { mar } = bioma,
      moja = mar?.oleaje ? EN_EL_AGUA.playa : EN_EL_AGUA.orilla;
    const mundo: MundoPaseo = {
      solidos: alrededor
        ? (x, z) => {
            const a = casa.solidos(x, z),
              b = alrededor(x, z);
            return !b.length ? a : a.length ? [...a, ...b] : b;
          }
        : casa.solidos,
      // Se pide de nuevo en cada cuadro: las hojas se mueven.
      get hojas() {
        return hojasAhora();
      },
      troncos,
      suelo,
      limite: escenario.camara.paseo,
      ...(escenario.camara.centro && { centro: alMundo(...escenario.camara.centro, giro) }),
      agua: mar
        ? (x, z) => {
            const q = alPaisaje(x, z, giro),
              falta = moja - marAdentro(mar, q.x, q.z);
            if (falta >= 0) return { falta, tierra: q };
            const t = tierraAdentro(mar, q.x, q.z);
            return { falta, tierra: alMundo(t.x, t.z, giro) };
          }
        : null,
      ...(mar?.oleaje && { vado: mar.nivel - HASTA_LA_RODILLA }),
    };
    return {
      mundo,
      centro,
      radioCasa: Math.max(4, ...planta.map((p) => Math.hypot(p.x - centro.x, p.z - centro.z))),
      entrada: casa.entrada,
      aberturas: casa.aberturas,
    };
  }, [house, casa, troncos, alrededor, suelo, escenario, bioma, giro]);
}

/**
 * Puertas y ventanas: avanzan en cada cuadro, antes de que el paseo y el dibujo lean dónde están. Queda siempre montado para poder
 * cerrarlas con calma cuando el paseo termina.
 */
export function AberturasEnMarcha() {
  const invalidate = useThree((s) => s.invalidate),
    paseo = useEntorno((s) => s.paseo);
  useFrame((_, crudo) => {
    if (avanzarAberturas(Math.min(crudo, 0.1))) invalidate();
  }, -1);
  useEffect(() => {
    if (paseo) return;
    cerrarTodo(menosMovimiento());
    invalidate();
  }, [paseo, invalidate]);
  return null;
}

type PaseoProps = {
  holder: RefObject<HTMLElement | null>;
  palanca: RefObject<Palanca>;
  /** Abre o cierra lo que se tiene adelante: lo llama el botón en pantalla. */
  usar: RefObject<(() => void) | null>;
  /** Avisa una vez, cuando la persona ya dio los primeros pasos. */
  onAndar?: () => void;
};

export function Paseo({ holder, palanca, usar, onAndar }: PaseoProps) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera,
    canvas = useThree((s) => s.gl.domElement),
    size = useThree((s) => s.size),
    setEvents = useThree((s) => s.setEvents),
    invalidate = useThree((s) => s.invalidate),
    lugar = useMundo(),
    vivo = useRef(lugar);
  vivo.current = lugar;
  const marca = useRef<THREE.Mesh>(null);
  const st = useRef({
    yo: caminante({ x: 0, z: 0 }, 0),
    rumbo: 0,
    mira: 0,
    // a dónde se está llevando la mirada: la cámara la sigue con un retraso corto
    rumboPedido: 0,
    miraPedida: 0,
    // velocidad de giro con el teclado, y la que queda al soltar un arrastre con el dedo (rad/s)
    vGiro: 0,
    vMira: 0,
    arrastrando: false,
    // cuánto movió la mirada con el mouse en este camino (rad): pasado `MIRA_SOLA`, la vista no se va sola para otro lado
    miro: 0,
    // con el puntero a la vista y pegado a un costado: hacia dónde sigue girando (−1 a 1) y a qué velocidad va (rad/s)
    borde: 0,
    vBorde: 0,
    empuje: 0,
    teclas: new Set<string>(),
    rapido: false,
    // camino en curso y qué se hace al llegar; `atras`: es un paso para dejarle lugar a una puerta
    ruta: [] as Point[],
    llegada: null as { x: number; y: number; z: number } | null,
    abrir: null as string | null,
    mirarA: null as { x: number; y: number; z: number } | null,
    atras: false,
    girando: false,
    trabado: 0,
    andado: 0,
    entrada: 0,
    desde: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 45 },
  });
  // Las puertas de la casa que se recorre, disponibles desde el primer cuadro y cada vez que cambia el diseño.
  useMemo(() => ponerAberturas(lugar.aberturas), [lugar.aberturas]);

  const acciones = useMemo(() => {
    const s = st.current,
      ir = (x: number, z: number, y: number) => {
        s.ruta = camino(s.yo, { x, z }, y, vivo.current.mundo) ?? [];
        s.atras = s.girando = false;
        s.trabado = s.miro = 0;
        s.abrir = s.mirarA = null;
        const fin = s.ruta.at(-1);
        s.llegada = fin
          ? { x: fin.x, z: fin.z, y: Math.hypot(fin.x - x, fin.z - z) < 0.3 ? y : s.yo.y }
          : null;
        invalidate();
        return s.ruta.length > 0;
      },
      mover = (id: string) => {
        const ab = aberturaPorId(id);
        if (!ab) return;
        const abrir = !estaAbierta(id);
        abrirOCerrar(id, abrir, menosMovimiento());
        // Si la puerta viene hacia uno, se le deja lugar con un paso; frente a una puerta ventana, uno se para del lado que se abre.
        const pasos =
            ab.mecanismo.tipo === "gira"
              ? correrse(ab, s.yo.x, s.yo.z)
              : abrir && ab.antepecho === 0
                ? [paradaFrente(ab, s.yo.x, s.yo.z)]
                : [],
          a = pasos.find((p) => derecho(s.yo, p, vivo.current.mundo, 0) !== null);
        s.ruta = a ? [a] : [];
        s.atras = !!a;
        s.llegada = null;
        s.abrir = null;
        invalidate();
      };
    return {
      ir,
      mover,
      /** Tocar una abertura: si está a mano se usa; si no, se camina hasta ella y se usa al llegar. */
      tocarAbertura: (id: string) => {
        const ab = aberturaPorId(id);
        if (!ab) return;
        if (Math.hypot(ab.x - s.yo.x, ab.z - s.yo.z) <= PASEO.alcance) return mover(id);
        const p = paradaFrente(ab, s.yo.x, s.yo.z),
          y = Math.min(ab.base, Math.max(s.yo.y, vivo.current.mundo.suelo(p.x, p.z)));
        if (ir(p.x, p.z, y)) s.abrir = id;
      },
      adelante: () => {
        const { adelante } = useAberturas.getState();
        if (adelante) mover(adelante.id);
      },
    };
  }, [invalidate]);
  useEffect(() => {
    usar.current = acciones.adelante;
    return () => {
      usar.current = null;
    };
  }, [usar, acciones]);

  // Empieza del lado desde el que se miraba la casa, y pasa a la altura de los ojos con una transición corta.
  useEffect(() => {
    const s = st.current,
      m = vivo.current,
      inicio = puntoDePartida(camera.position, m.centro, m.radioCasa, m.mundo, m.entrada);
    s.yo = caminante(inicio.at, m.mundo.suelo(inicio.at.x, inicio.at.z));
    s.rumbo = s.rumboPedido = inicio.rumbo;
    s.mira = s.miraPedida = 0.03;
    s.desde = {
      position: camera.position.clone(),
      quaternion: camera.quaternion.clone(),
      fov: camera.fov,
    };
    s.entrada = menosMovimiento() ? 1 : 0;
    // Mientras se camina, tocar la casa no elige paredes ni aberturas.
    setEvents({ enabled: false });
    invalidate();
    return () => setEvents({ enabled: true });
  }, [camera, setEvents, invalidate]);
  // Si la casa, los árboles o el entorno cambian durante el paseo, un cuadro alcanza para correrse de lo que apareció.
  useEffect(() => invalidate(), [lugar, invalidate]);

  // Teclado: con el foco en el visor. Al perder el foco se sueltan todas las teclas.
  useEffect(() => {
    const el = holder.current,
      s = st.current;
    if (!el) return;
    const baja = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === "Escape") {
        // (atendida: con el visor en pantalla completa, el mismo Escape no lo achica también)
        e.preventDefault();
        useEntorno.getState().setPaseo(false);
        return;
      }
      s.rapido = e.shiftKey;
      if (esTeclaDeAbrir(e.code)) {
        // Con el foco en un botón, Enter y la barra son del botón.
        if (e.repeat || (e.code !== "KeyE" && e.target !== el)) return;
        e.preventDefault();
        acciones.adelante();
        return;
      }
      if (!esTeclaDePaseo(e.code)) return;
      e.preventDefault();
      s.teclas.add(e.code);
      s.ruta = [];
      s.abrir = null;
      invalidate();
    };
    const sube = (e: KeyboardEvent) => {
      s.rapido = e.shiftKey;
      s.teclas.delete(e.code);
    };
    const suelta = () => {
      s.teclas.clear();
      s.rapido = false;
    };
    // Después de un clic en la página el foco no queda en ningún lado: Escape termina igual.
    const escapa = (e: KeyboardEvent) => {
      if (e.code === "Escape" && document.activeElement === document.body)
        useEntorno.getState().setPaseo(false);
    };
    el.addEventListener("keydown", baja);
    window.addEventListener("keydown", escapa);
    window.addEventListener("keyup", sube);
    window.addEventListener("blur", suelta);
    el.addEventListener("focusout", suelta);
    return () => {
      el.removeEventListener("keydown", baja);
      window.removeEventListener("keydown", escapa);
      window.removeEventListener("keyup", sube);
      window.removeEventListener("blur", suelta);
      el.removeEventListener("focusout", suelta);
    };
  }, [holder, invalidate, acciones]);

  // Qué hay en un punto de la vista (de −1 a 1 en cada eje).
  const buscar = useMemo(() => {
    const rayo = new THREE.Raycaster(),
      punto = new THREE.Vector2(),
      hacia = (x: number, y: number) => {
        rayo.setFromCamera(punto.set(x, y), camera);
        const o = rayo.ray.origin.toArray() as [number, number, number],
          d = rayo.ray.direction.toArray() as [number, number, number];
        return [o, d, cortes(aberturas(), apertura, o, d)] as const;
      };
    return {
      que: (x: number, y: number) => {
        const [o, d, cortadas] = hacia(x, y);
        return tocar(o, d, vivo.current.mundo, cortadas);
      },
      /** ¿Una puerta o una ventana? Se pregunta en cada cuadro: si la mirada no cruza ninguna, no hace falta recorrerla. */
      esAbertura: (x: number, y: number) => {
        const [o, d, cortadas] = hacia(x, y);
        return cortadas.length > 0 && tocar(o, d, vivo.current.mundo, cortadas)?.que === "abertura";
      },
    };
  }, [camera]);
  // Mouse y dedo. Con el mouse se mira sin apretar nada (ver `mouseDelPaseo.ts`); con el dedo, arrastrando (el paisaje lo acompaña).
  // Tocar el piso camina hasta ahí, tocar una puerta o una ventana la abre o la cierra, y la rueda avanza.
  useEffect(() => {
    const s = st.current,
      visor = holder.current,
      tactil = esTactil(),
      tocarEn = (x: number, y: number) => {
        if (s.entrada < 1) return;
        const t = buscar.que(x, y);
        if (t?.que === "abertura" && t.id) acciones.tocarAbertura(t.id);
        else if (t?.que === "piso") acciones.ir(t.x, t.z, t.y);
      };
    let arrastre: {
      id: number;
      x: number;
      y: number;
      x0: number;
      y0: number;
      t: number;
      movio: boolean;
      // velocidad del dedo, para que la mirada siga un poco al soltar
      vx: number;
      vy: number;
      ultimo: number;
    } | null = null;
    // En un equipo táctil con mouse, el mouse también arrastra.
    const cursor = (cual: string) => {
      if (tactil) canvas.style.cursor = cual;
    };
    const baja = (e: PointerEvent) => {
      if (arrastre || (e.pointerType === "mouse" && (!tactil || e.button !== 0))) return;
      const t = performance.now();
      arrastre = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        x0: e.clientX,
        y0: e.clientY,
        t,
        movio: false,
        vx: 0,
        vy: 0,
        ultimo: t,
      };
      s.arrastrando = true;
      s.mirarA = null;
      s.vGiro = s.vMira = 0;
      canvas.setPointerCapture(e.pointerId);
      holder.current?.focus({ preventScroll: true });
    };
    const mueve = (e: PointerEvent) => {
      if (!arrastre) {
        if (e.pointerType === "mouse" && tactil)
          cursor(buscar.esAbertura(...enLaVista(canvas, e)) ? "pointer" : "grab");
        return;
      }
      if (e.pointerId !== arrastre.id) return;
      if (Math.hypot(e.clientX - arrastre.x0, e.clientY - arrastre.y0) > 6) arrastre.movio = true;
      const porPixel = (camera.fov * Math.PI) / 180 / Math.max(1, canvas.clientHeight),
        dx = (e.clientX - arrastre.x) * porPixel,
        dy = (e.clientY - arrastre.y) * porPixel,
        ahora = performance.now(),
        dt = Math.max(0.004, (ahora - arrastre.ultimo) / 1000);
      s.rumboPedido += dx;
      s.miraPedida = acotarMirada(s.miraPedida + dy);
      arrastre.vx += (dx / dt - arrastre.vx) * 0.35;
      arrastre.vy += (dy / dt - arrastre.vy) * 0.35;
      arrastre.ultimo = ahora;
      arrastre.x = e.clientX;
      arrastre.y = e.clientY;
      cursor("grabbing");
      invalidate();
    };
    const sube = (e: PointerEvent) => {
      if (!arrastre || e.pointerId !== arrastre.id) return;
      const a = arrastre,
        ahora = performance.now(),
        toque = !a.movio && ahora - a.t < 450 && e.type === "pointerup";
      arrastre = null;
      s.arrastrando = false;
      cursor("grab");
      if (a.movio && e.pointerType !== "mouse" && ahora - a.ultimo < 60 && !menosMovimiento()) {
        s.vGiro = Math.max(-3, Math.min(3, a.vx));
        s.vMira = Math.max(-2, Math.min(2, a.vy));
        invalidate();
      }
      if (toque) tocarEn(...enLaVista(canvas, e));
    };
    const rueda = (e: WheelEvent) => {
      // Con Ctrl (o el gesto de acercar) el navegador agranda la página: no se lo pisa.
      if (e.ctrlKey) return;
      e.preventDefault();
      s.ruta = [];
      s.abrir = null;
      const lineas = e.deltaMode === 1 ? 16 : 1;
      s.empuje = Math.max(-1.6, Math.min(1.6, s.empuje - e.deltaY * lineas * 0.0045));
      invalidate();
    };
    const antes = canvas.style.cursor;
    cursor("grab");
    const dejarMouse =
      tactil || !visor
        ? null
        : mirarConMouse(canvas, visor, {
            gira: (giro, inclina) => {
              // Mientras la cámara baja hasta los ojos, el mouse va tomando la mirada de a poco.
              const k = suave(s.entrada);
              s.rumboPedido += giro * k;
              s.miraPedida = acotarMirada(s.miraPedida + inclina * k);
              s.miro += Math.hypot(giro, inclina);
              if (s.miro > MIRA_SOLA) s.mirarA = null;
              invalidate();
            },
            inclinacion: () => s.miraPedida,
            borde: (k) => {
              s.borde = k;
              if (k) invalidate();
            },
            toca: tocarEn,
            hayAbertura: buscar.esAbertura,
            avanza: rueda,
          });
    canvas.addEventListener("pointerdown", baja);
    canvas.addEventListener("pointermove", mueve);
    canvas.addEventListener("pointerup", sube);
    canvas.addEventListener("pointercancel", sube);
    canvas.addEventListener("wheel", rueda, { passive: false });
    return () => {
      dejarMouse?.();
      canvas.style.cursor = antes;
      canvas.removeEventListener("pointerdown", baja);
      canvas.removeEventListener("pointermove", mueve);
      canvas.removeEventListener("pointerup", sube);
      canvas.removeEventListener("pointercancel", sube);
      canvas.removeEventListener("wheel", rueda);
    };
  }, [camera, canvas, holder, invalidate, acciones, buscar]);

  const tmp = useMemo(
    () => ({
      euler: new THREE.Euler(0, 0, 0, "YXZ"),
      q: new THREE.Quaternion(),
      p: new THREE.Vector3(),
      d: new THREE.Vector3(),
    }),
    [],
  );
  useFrame((_, crudo) => {
    const s = st.current,
      { mundo } = vivo.current,
      { yo } = s,
      quieto = menosMovimiento(),
      dt = Math.min(crudo, 0.1),
      sigue = (rapidez: number) => (quieto ? 1 : 1 - Math.exp(-rapidez * dt)),
      mando = palanca.current,
      pide = pedidoDeTeclas(s.teclas),
      largo = Math.hypot(pide.x + mando.x, pide.z + mando.y),
      k = largo > 1 ? 1 / largo : 1;
    if (mando.x || mando.y) {
      s.ruta = [];
      s.abrir = null;
    }
    // Mirada: con las teclas toma velocidad y frena; después de un arrastre con el dedo, sigue un poco y se detiene.
    const teclea = pide.giro !== 0 || pide.mira !== 0 || s.teclas.size > 0;
    if (!s.arrastrando) {
      const freno = teclea ? 11 : 5.5;
      s.vGiro += (pide.giro * PASEO.giro - s.vGiro) * sigue(freno);
      s.vMira += (pide.mira * PASEO.giro * 0.7 - s.vMira) * sigue(freno);
      if (Math.abs(s.vGiro) + Math.abs(s.vMira) < 0.004) s.vGiro = s.vMira = 0;
      s.rumboPedido += s.vGiro * dt;
      s.miraPedida = acotarMirada(s.miraPedida + s.vMira * dt);
    }
    // Con el puntero a la vista y pegado a un costado, sigue girando hacia ahí.
    s.vBorde += (-s.borde * MOUSE.borde - s.vBorde) * sigue(6);
    if (!s.borde && Math.abs(s.vBorde) < 0.004) s.vBorde = 0;
    s.rumboPedido += s.vBorde * dt;

    // Hacia dónde se quiere ir, y a qué velocidad
    let quiere: Point = velocidadPedida(
      (pide.x + mando.x) * k,
      (pide.z + mando.y) * k,
      s.rumbo,
      s.rapido,
    );
    const aProximo = () => (s.ruta[0] ? Math.hypot(s.ruta[0].x - yo.x, s.ruta[0].z - yo.z) : 0);
    while (s.ruta.length && aProximo() < (s.ruta.length > 1 ? 0.24 : 0.07)) s.ruta.shift();
    if (s.trabado > 0.8) {
      s.ruta = [];
      s.abrir = null;
    }
    const proximo = s.ruta[0];
    if (proximo) {
      const dx = proximo.x - yo.x,
        dz = proximo.z - yo.z,
        d = Math.hypot(dx, dz),
        falta = s.ruta
          .slice(1)
          .reduce((a, p, i) => a + Math.hypot(p.x - s.ruta[i]!.x, p.z - s.ruta[i]!.z), d),
        // un poco más rápido si queda lejos; afloja al llegar
        v = s.atras
          ? Math.min(PASEO.andar * PASEO.atras, 0.25 + falta * 3)
          : Math.min(PASEO.andar * (falta > 7 ? 1.55 : 1), 0.22 + falta * 1.9);
      quiere = { x: (dx / d) * v, z: (dz / d) * v };
      // La mirada acompaña: si el camino dobla, se gira hacia donde se va.
      if (!s.arrastrando && s.miro < MIRA_SOLA && !s.atras && !quieto && d > 0.5) {
        const dif = anguloCerca(rumboHacia(yo, proximo), s.rumboPedido) - s.rumboPedido;
        s.girando = Math.abs(dif) > (s.girando ? 0.12 : 0.62);
        if (s.girando) s.rumboPedido += Math.max(-1.7, Math.min(1.7, dif * 2.4)) * dt;
      }
    } else if (s.empuje) {
      const v = Math.sign(s.empuje) * Math.min(PASEO.andar * 1.4, 0.3 + Math.abs(s.empuje) * 3),
        e = haciaElMundo(0, v, s.rumbo);
      quiere = { x: quiere.x + e.x, z: quiere.z + e.z };
      s.empuje = Math.abs(s.empuje) < 0.03 ? 0 : s.empuje - v * dt;
    }
    if (s.abrir && !s.ruta.length) {
      // Llegó a la puerta o la ventana que tocó: se da vuelta hacia ella y, cuando la tiene adelante, la abre.
      const ab = aberturaPorId(s.abrir);
      if (!ab || Math.hypot(ab.x - yo.x, ab.z - yo.z) > PASEO.alcance + 0.3) s.abrir = null;
      else {
        // (si está mirando hacia otro lado con el mouse, la abre sin llevarle la vista)
        if (s.miro < MIRA_SOLA)
          s.mirarA ??= { x: ab.x, y: ab.base + ab.antepecho + ab.alto * 0.55, z: ab.z };
        const falta = s.mirarA
          ? Math.abs(anguloCerca(rumboHacia(yo, s.mirarA), s.rumbo) - s.rumbo)
          : 0;
        if (quieto || falta < 0.4) {
          const id = s.abrir;
          s.abrir = null;
          acciones.mover(id);
        }
      }
    }
    if (s.mirarA) {
      const m = s.mirarA,
        dif = anguloCerca(rumboHacia(yo, m), s.rumboPedido) - s.rumboPedido,
        sube =
          acotarMirada(
            Math.atan2(
              m.y - (yo.y + CUERPO.ojos),
              Math.max(0.6, Math.hypot(m.x - yo.x, m.z - yo.z)),
            ),
          ) - s.miraPedida;
      s.rumboPedido += quieto ? dif : Math.max(-2.4, Math.min(2.4, dif * 4)) * dt;
      s.miraPedida += quieto ? sube : Math.max(-1, Math.min(1, sube * 2.5)) * dt;
      if (teclea || (Math.abs(dif) < 0.03 && !s.abrir)) s.mirarA = null;
    }

    // El cuerpo
    const x0 = yo.x,
      z0 = yo.z,
      ritmo = Math.hypot(yo.vx, yo.vz);
    if (s.entrada >= 1) {
      // Una puerta entornada cede al paso.
      if (ritmo > 0.05 && empujarHojas(yo.x + yo.vx * dt * 1.5, yo.z + yo.vz * dt * 1.5, yo.y))
        invalidate();
      caminar(yo, quiere, dt, mundo);
    }
    ponerCuerpo(yo);
    const hizo = Math.hypot(yo.x - x0, yo.z - z0);
    if (s.ruta.length)
      s.trabado = hizo < Math.hypot(quiere.x, quiere.z) * dt * 0.25 ? s.trabado + dt : 0;
    else s.trabado = 0;
    if (s.andado < PRIMEROS_PASOS && (s.andado += hizo) >= PRIMEROS_PASOS) onAndar?.();

    // Cámara
    s.rumboPedido = anguloCerca(s.rumboPedido, s.rumbo);
    s.rumbo += (s.rumboPedido - s.rumbo) * sigue(20);
    s.mira += (s.miraPedida - s.mira) * sigue(20);
    const v = quieto ? { lado: 0, alto: 0, rolido: 0 } : vaiven(yo),
      costado = haciaElMundo(v.lado, 0, s.rumbo),
      fov = size.width < size.height ? PASEO.fovVertical : PASEO.fov;
    tmp.q.setFromEuler(tmp.euler.set(s.mira, s.rumbo, v.rolido));
    tmp.p.set(yo.x + costado.x, yo.ySuave + CUERPO.ojos + v.alto, yo.z + costado.z);
    if (s.entrada < 1) s.entrada = Math.min(1, s.entrada + Math.min(crudo, 0.3) / ENTRADA);
    const t = suave(s.entrada);
    camera.position.lerpVectors(s.desde.position, tmp.p, t);
    camera.quaternion.slerpQuaternions(s.desde.quaternion, tmp.q, t);
    const ver = s.desde.fov + (fov - s.desde.fov) * t;
    if (Math.abs(camera.fov - ver) > 0.01) {
      camera.fov = ver;
      camera.updateProjectionMatrix();
    }

    // Qué puerta o ventana se tiene adelante
    if (s.entrada >= 1) {
      const ojos = camera.position.toArray() as [number, number, number],
        mira = camera.getWorldDirection(tmp.d).toArray() as [number, number, number],
        costado = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * (size.width / size.height)),
        vision = Math.cos(Math.min(0.9, costado + 0.22)),
        ab = aberturaCerca(
          aberturas(),
          ojos,
          mira,
          PASEO.alcance,
          (p) => tapado(ojos, p, mundo),
          vision,
        ),
        { adelante } = useAberturas.getState(),
        abierta = ab ? estaAbierta(ab.id) : false;
      if ((ab?.id ?? null) !== (adelante?.id ?? null) || (adelante && adelante.abierta !== abierta))
        useAberturas.setState({ adelante: ab ? { id: ab.id, nombre: ab.nombre, abierta } : null });
      // Con el puntero capturado, el clic es en el centro: se marca cuándo da en una puerta o una ventana.
      const { modo, apunta } = useMouse.getState(),
        enLaMira = modo === "capturado" && buscar.esAbertura(0, 0);
      if (enLaMira !== apunta) useMouse.setState({ apunta: enLaMira });
    }
    if (marca.current) {
      const m = s.ruta.length && !s.atras ? s.llegada : null;
      marca.current.visible = !!m;
      if (m) marca.current.position.set(m.x, m.y + 0.03, m.z);
    }
    if (
      s.entrada < 1 ||
      s.ruta.length > 0 ||
      s.abrir !== null ||
      s.mirarA !== null ||
      s.empuje !== 0 ||
      s.teclas.size > 0 ||
      mando.x !== 0 ||
      mando.y !== 0 ||
      s.vGiro !== 0 ||
      s.vMira !== 0 ||
      s.vBorde !== 0 ||
      enMovimiento(yo) ||
      Math.abs(s.rumboPedido - s.rumbo) + Math.abs(s.miraPedida - s.mira) > 0.0005
    )
      invalidate();
  });
  return (
    <mesh ref={marca} rotation-x={-Math.PI / 2} visible={false} raycast={() => null}>
      <ringGeometry args={[0.2, 0.27, 40]} />
      <meshBasicMaterial
        color={MARCA.cal}
        transparent
        opacity={0.85}
        depthWrite={false}
        fog={false}
        toneMapped={false}
      />
    </mesh>
  );
}

/** Palanca para caminar con el pulgar en pantallas táctiles. Quien no pueda usarla camina tocando el suelo o con un teclado. */
export function PalancaPaseo({
  palanca,
  onChange,
}: {
  palanca: RefObject<Palanca>;
  onChange: () => void;
}) {
  const perilla = useRef<HTMLDivElement>(null);
  const activa = useRef<number | null>(null);
  const poner = (x: number, y: number) => {
    palanca.current.x = x;
    palanca.current.y = y;
    if (perilla.current) perilla.current.style.transform = `translate(${x * 34}px, ${-y * 34}px)`;
    onChange();
  };
  const seguir = (e: PointerEventReact<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(),
      x = (e.clientX - r.left - r.width / 2) / 46,
      y = -(e.clientY - r.top - r.height / 2) / 46,
      largo = Math.max(1, Math.hypot(x, y)),
      // cerca del centro no se mueve: apoyar el pulgar no hace caminar
      quieta = Math.hypot(x, y) < 0.14;
    poner(quieta ? 0 : x / largo, quieta ? 0 : y / largo);
  };
  const soltar = (e: PointerEventReact<HTMLDivElement>) => {
    if (activa.current !== e.pointerId) return;
    activa.current = null;
    poner(0, 0);
  };
  useEffect(() => {
    const p = palanca.current;
    return () => {
      p.x = 0;
      p.y = 0;
    };
  }, [palanca]);
  return (
    <div
      aria-hidden="true"
      className="absolute bottom-4 left-4 grid size-28 touch-none select-none place-items-center rounded-full border border-border bg-background/60"
      onPointerDown={(e) => {
        if (activa.current !== null) return;
        activa.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        seguir(e);
      }}
      onPointerMove={(e) => {
        if (activa.current === e.pointerId) seguir(e);
      }}
      onPointerUp={soltar}
      onPointerCancel={soltar}
    >
      <div ref={perilla} className="size-12 rounded-full border border-acento bg-acento/80" />
    </div>
  );
}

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
import { DECK_WALL, deckPlacement, deckTopY, resolveDeck } from "@/config/deckGeometry";
import { alMundo, alPaisaje } from "@/config/escenarios";
import { exteriorStairPose, stairGeometry, type Point } from "@/config/geometry";
import { exteriorThickness } from "@/config/systems";
import { RUMBO_MAR, marAdentro } from "@/lib/biomas";
import {
  PASEO,
  acotarMirada,
  anguloCerca,
  avanzar,
  despegar,
  esTeclaDePaseo,
  haciaElMundo,
  indiceDeTroncos,
  pedidoDeTeclas,
  puntoDePartida,
  sueloTocado,
  type Circulo,
  type MundoPaseo,
} from "@/lib/paseo";
import { footprintWorld, signedDistance, toWorld } from "@/lib/vegetation";
import { floorBase, useConfigurator } from "@/store/useConfigurator";
import { useEntorno } from "@/store/useEntorno";
import { useEscenarioVisto, useLandscapeData, useLandscapeLevel } from "./landscape/Landscape";
import { useHouseVolume } from "./useHouseVolume";
import { useParrilleroInfo } from "./useParrilleroInfo";

/**
 * Paseo a pie por el entorno: la cámara queda a la altura de los ojos y se camina con el teclado, tocando el suelo, con la rueda
 * o, en pantallas táctiles, con una palanca; arrastrando se mira alrededor. Las reglas (choques, relieve, límites) están en
 * `src/lib/paseo.ts`. El componente existe solo mientras dura el paseo: al terminar, `CameraRig` vuelve a la vista anterior.
 */

/** Lo que pide la palanca en pantalla: al costado (x) y hacia adelante (y), de −1 a 1. */
export type Palanca = { x: number; y: number };

/** Duración del paso de la vista de la casa a la del paseo (s). */
const ENTRADA = 1.1;
/** Con esta distancia caminada, la persona ya sabe cómo moverse (m). */
const PRIMEROS_PASOS = 2;
const suave = (t: number) => t * t * (3 - 2 * t);
const menosMovimiento = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Radio del tronco de cada especie plantada o del bosque, para una planta de tamaño 1 (m). */
const TRONCO = { pino: 0.26, eucalipto: 0.28, palmera: 0.34, nativo: 0.32, arbusto: 0.55 } as const;

/** Todo lo que hay que saber del diseño y del entorno para caminar. */
function useMundo() {
  const c = useConfigurator((s) => s.config),
    house = useHouseVolume(),
    { status } = useParrilleroInfo(c),
    { escenario, bioma, giro } = useEscenarioVisto(),
    data = useLandscapeData(bioma, useLandscapeLevel()),
    plantados = useEntorno((s) => (s.showVegetation ? s.trees : null));
  const casa = useMemo(() => footprintWorld(house), [house]);
  const parrillero = useMemo(
    () =>
      c.parrillero.enabled
        ? status.corners.map((p) => toWorld(p, { position: c.position, rotation: c.rotation }))
        : [],
    [c.parrillero.enabled, status.corners, c.position, c.rotation],
  );
  const deck = useMemo(() => {
    const espesor = exteriorThickness(c.finish),
      d = resolveDeck(c.deck, c.contour, espesor);
    if (!d.enabled) return null;
    const puerta = c.openings.find(
        (o) => o.floor === 0 && o.wall === DECK_WALL && OPENINGS_CATALOG[o.type].door,
      ),
      lugar = deckPlacement(c.contour, espesor, d, puerta ? puerta.offset : null);
    return lugar
      ? {
          ring: lugar.corners.map((p) =>
            toWorld(p, { position: c.position, rotation: c.rotation }),
          ),
          alto: deckTopY(floorBase(c)),
        }
      : null;
  }, [c]);
  // La escalera de entrada se sube: cada una dice cuánto levanta en un punto del mundo.
  const escaleras = useMemo(
    () =>
      c.stairs
        .filter((e) => e.exterior && !deck)
        .map((e) => {
          const alto = floorBase(c),
            pose = exteriorStairPose(e, c.contour, alto),
            g = stairGeometry({ ...e, reverse: false }, alto),
            largo = g.count * g.tread,
            frame = { position: c.position, rotation: c.rotation },
            sen = Math.sin(pose.rotation),
            cos = Math.cos(pose.rotation),
            o = toWorld(pose, frame),
            z1 = toWorld({ x: pose.x + sen, z: pose.z + cos }, frame);
          return (x: number, z: number) => {
            const dx = x - o.x,
              dz = z - o.z,
              avance = dx * (z1.x - o.x) + dz * (z1.z - o.z),
              costado = Math.abs(dx * (z1.z - o.z) - dz * (z1.x - o.x));
            return costado < e.width / 2 && avance > 0 && avance < largo + 0.6
              ? Math.min(1, avance / largo) * alto
              : 0;
          };
        }),
    [c, deck],
  );
  const cercanos = useMemo(() => {
    const troncos: Circulo[] = (plantados ?? []).map((t) => ({
      x: t.x,
      z: t.z,
      r: TRONCO[t.kind] * t.scale,
    }));
    if (data) {
      for (const t of data.trees)
        troncos.push({ ...alMundo(t.x, t.z, giro), r: TRONCO[t.kind] * t.scale });
      for (const t of data.shrubs)
        troncos.push({ ...alMundo(t.x, t.z, giro), r: TRONCO.arbusto * t.scale });
    }
    return indiceDeTroncos(troncos);
  }, [plantados, data, giro]);
  return useMemo(() => {
    const tierra = alMundo(-RUMBO_MAR.x, -RUMBO_MAR.z, giro),
      suelo = (x: number, z: number) => {
        const p = alPaisaje(x, z, giro);
        return bioma.height(p.x, p.z);
      };
    return {
      casa,
      altoCasa: house.height,
      centro: {
        x: casa.reduce((a, p) => a + p.x / casa.length, 0),
        z: casa.reduce((a, p) => a + p.z / casa.length, 0),
      },
      radioCasa: casa.length
        ? Math.max(
            ...casa.map((p) => Math.hypot(p.x - (casa[0] as Point).x, p.z - (casa[0] as Point).z)),
          ) / 2
        : 4,
      solidos: [
        { ring: casa, alto: house.height },
        { ring: parrillero, alto: 3 },
      ],
      suelo,
      /** Altura de lo que se pisa: el terreno, los escalones de la entrada o las tablas del deck. */
      pisa: (x: number, z: number) =>
        Math.max(
          suelo(x, z),
          deck && signedDistance({ x, z }, deck.ring).d < 0 ? deck.alto : -Infinity,
          ...escaleras.map((sube) => sube(x, z) || -Infinity),
        ),
      alrededor: (p: Point): MundoPaseo => ({
        solidos: [casa, parrillero],
        troncos: cercanos(p.x, p.z),
        limite: escenario.camara.paseo,
        agua: escenario.mar
          ? (x, z) => {
              const q = alPaisaje(x, z, giro);
              return { falta: -0.6 - marAdentro(q.x, q.z), tierra };
            }
          : null,
      }),
    };
  }, [casa, house.height, parrillero, deck, escaleras, cercanos, escenario, bioma, giro]);
}

type PaseoProps = {
  holder: RefObject<HTMLElement | null>;
  palanca: RefObject<Palanca>;
  /** Avisa una vez, cuando la persona ya dio los primeros pasos. */
  onAndar?: () => void;
};

export function Paseo({ holder, palanca, onAndar }: PaseoProps) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera,
    canvas = useThree((s) => s.gl.domElement),
    size = useThree((s) => s.size),
    setEvents = useThree((s) => s.setEvents),
    invalidate = useThree((s) => s.invalidate),
    mundo = useMundo(),
    vivo = useRef(mundo);
  vivo.current = mundo;
  const marca = useRef<THREE.Mesh>(null);
  const st = useRef({
    at: { x: 0, z: 0 } as Point,
    y: 0,
    rumbo: 0,
    mira: 0,
    // a dónde se está llevando la mirada: la cámara la sigue con un retraso corto
    rumboPedido: 0,
    miraPedida: 0,
    vx: 0,
    vz: 0,
    empuje: 0,
    teclas: new Set<string>(),
    rapido: false,
    destino: null as Point | null,
    trabado: 0,
    andado: 0,
    entrada: 0,
    desde: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 45 },
  });

  // Empieza del lado desde el que se miraba la casa, y pasa a la altura de los ojos con una transición corta.
  useEffect(() => {
    const s = st.current,
      m = vivo.current,
      inicio = puntoDePartida(camera.position, m.centro, m.radioCasa, m.alrededor(camera.position));
    s.at = despegar(inicio.at, m.alrededor(inicio.at));
    s.y = m.pisa(s.at.x, s.at.z) + PASEO.ojos;
    s.rumbo = s.rumboPedido = inicio.rumbo;
    s.mira = s.miraPedida = 0.04;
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
  useEffect(() => invalidate(), [mundo, invalidate]);

  // Teclado: con el foco en el visor. Al perder el foco se sueltan todas las teclas.
  useEffect(() => {
    const el = holder.current,
      s = st.current;
    if (!el) return;
    const baja = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === "Escape") {
        useEntorno.getState().setPaseo(false);
        return;
      }
      s.rapido = e.shiftKey;
      if (!esTeclaDePaseo(e.code)) return;
      e.preventDefault();
      s.teclas.add(e.code);
      s.destino = null;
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
    el.addEventListener("keydown", baja);
    window.addEventListener("keyup", sube);
    window.addEventListener("blur", suelta);
    el.addEventListener("focusout", suelta);
    return () => {
      el.removeEventListener("keydown", baja);
      window.removeEventListener("keyup", sube);
      window.removeEventListener("blur", suelta);
      el.removeEventListener("focusout", suelta);
    };
  }, [holder, invalidate]);

  // Mouse y dedo: arrastrar mira alrededor (el paisaje acompaña al puntero), tocar el suelo camina hasta ahí y la rueda avanza.
  useEffect(() => {
    const s = st.current;
    let arrastre: {
      id: number;
      x: number;
      y: number;
      x0: number;
      y0: number;
      t: number;
      movio: boolean;
    } | null = null;
    const rayo = new THREE.Raycaster(),
      punto = new THREE.Vector2();
    const baja = (e: PointerEvent) => {
      if (arrastre || (e.pointerType === "mouse" && e.button !== 0)) return;
      arrastre = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        x0: e.clientX,
        y0: e.clientY,
        t: performance.now(),
        movio: false,
      };
      canvas.setPointerCapture(e.pointerId);
      holder.current?.focus({ preventScroll: true });
    };
    const mueve = (e: PointerEvent) => {
      if (!arrastre || e.pointerId !== arrastre.id) return;
      if (Math.hypot(e.clientX - arrastre.x0, e.clientY - arrastre.y0) > 6) arrastre.movio = true;
      const porPixel = (camera.fov * Math.PI) / 180 / Math.max(1, canvas.clientHeight);
      s.rumboPedido += (e.clientX - arrastre.x) * porPixel;
      s.miraPedida = acotarMirada(s.miraPedida + (e.clientY - arrastre.y) * porPixel);
      arrastre.x = e.clientX;
      arrastre.y = e.clientY;
      invalidate();
    };
    const sube = (e: PointerEvent) => {
      if (!arrastre || e.pointerId !== arrastre.id) return;
      const toque =
        !arrastre.movio && performance.now() - arrastre.t < 450 && e.type === "pointerup";
      arrastre = null;
      if (!toque) return;
      const r = canvas.getBoundingClientRect(),
        m = vivo.current;
      punto.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
      rayo.setFromCamera(punto, camera);
      const p = sueloTocado(
        rayo.ray.origin.toArray(),
        rayo.ray.direction.toArray(),
        m.pisa,
        m.solidos,
      );
      if (!p) return;
      s.destino = despegar(p, m.alrededor(p));
      s.trabado = 0;
      if (menosMovimiento()) {
        s.at = s.destino;
        s.destino = null;
      }
      invalidate();
    };
    const rueda = (e: WheelEvent) => {
      e.preventDefault();
      s.empuje = Math.min(2.4, Math.max(-2.4, s.empuje - e.deltaY * 0.006));
      s.destino = null;
      invalidate();
    };
    canvas.addEventListener("pointerdown", baja);
    canvas.addEventListener("pointermove", mueve);
    canvas.addEventListener("pointerup", sube);
    canvas.addEventListener("pointercancel", sube);
    canvas.addEventListener("wheel", rueda, { passive: false });
    return () => {
      canvas.removeEventListener("pointerdown", baja);
      canvas.removeEventListener("pointermove", mueve);
      canvas.removeEventListener("pointerup", sube);
      canvas.removeEventListener("pointercancel", sube);
      canvas.removeEventListener("wheel", rueda);
    };
  }, [camera, canvas, holder, invalidate]);

  const tmp = useMemo(
    () => ({
      euler: new THREE.Euler(0, 0, 0, "YXZ"),
      q: new THREE.Quaternion(),
      p: new THREE.Vector3(),
    }),
    [],
  );
  useFrame((_, crudo) => {
    const s = st.current,
      m = vivo.current,
      quieto = menosMovimiento(),
      dt = Math.min(crudo, 0.12),
      sigue = (rapidez: number) => (quieto ? 1 : 1 - Math.exp(-rapidez * dt)),
      mando = palanca.current,
      pide = pedidoDeTeclas(s.teclas),
      largo = Math.hypot(pide.x + mando.x, pide.z + mando.y),
      k = largo > 1 ? 1 / largo : 1;
    if (mando.x || mando.y) s.destino = null;
    // Mirada
    if (pide.giro || pide.mira) {
      s.rumboPedido += pide.giro * PASEO.giro * dt;
      s.miraPedida = acotarMirada(s.miraPedida + pide.mira * PASEO.giro * 0.7 * dt);
    }
    s.rumboPedido = anguloCerca(s.rumboPedido, s.rumbo);
    s.rumbo += (s.rumboPedido - s.rumbo) * sigue(22);
    s.mira += (s.miraPedida - s.mira) * sigue(22);
    // Paso: arranca y frena en unos cuadros, sin patinar
    const velocidad = s.rapido ? PASEO.rapido : PASEO.andar;
    let quiere = haciaElMundo(
      (pide.x + mando.x) * k * velocidad,
      (pide.z + mando.y) * k * velocidad,
      s.rumbo,
    );
    if (s.destino) {
      const dx = s.destino.x - s.at.x,
        dz = s.destino.z - s.at.z,
        falta = Math.hypot(dx, dz);
      if (falta < 0.12 || s.trabado > 0.7) s.destino = null;
      else {
        // un poco más rápido si queda lejos; afloja al llegar
        const v = Math.min(PASEO.andar * 1.5, 0.6 + falta * 1.6);
        quiere = { x: (dx / falta) * v, z: (dz / falta) * v };
      }
    }
    s.vx += (quiere.x - s.vx) * sigue(12);
    s.vz += (quiere.z - s.vz) * sigue(12);
    const impulso = s.empuje * sigue(7);
    s.empuje = Math.abs(s.empuje) < 0.01 ? 0 : s.empuje - impulso;
    const salto = haciaElMundo(0, impulso, s.rumbo),
      paso = { x: s.vx * dt + salto.x, z: s.vz * dt + salto.z },
      antes = s.at;
    s.at = avanzar(s.at, paso, m.alrededor(s.at));
    const hizo = Math.hypot(s.at.x - antes.x, s.at.z - antes.z);
    if (s.destino) s.trabado = hizo < Math.hypot(paso.x, paso.z) * 0.3 ? s.trabado + dt : 0;
    if (s.andado < PRIMEROS_PASOS && (s.andado += hizo) >= PRIMEROS_PASOS) onAndar?.();
    const y = m.pisa(s.at.x, s.at.z) + PASEO.ojos;
    s.y += (y - s.y) * sigue(9);
    // Cámara
    const fov = size.width < size.height ? PASEO.fovVertical : PASEO.fov;
    tmp.q.setFromEuler(tmp.euler.set(s.mira, s.rumbo, 0));
    tmp.p.set(s.at.x, s.y, s.at.z);
    if (s.entrada < 1) s.entrada = Math.min(1, s.entrada + Math.min(crudo, 0.3) / ENTRADA);
    const t = suave(s.entrada);
    camera.position.lerpVectors(s.desde.position, tmp.p, t);
    camera.quaternion.slerpQuaternions(s.desde.quaternion, tmp.q, t);
    const ver = s.desde.fov + (fov - s.desde.fov) * t;
    if (Math.abs(camera.fov - ver) > 0.01) {
      camera.fov = ver;
      camera.updateProjectionMatrix();
    }
    if (marca.current) {
      marca.current.visible = !!s.destino;
      if (s.destino)
        marca.current.position.set(
          s.destino.x,
          m.pisa(s.destino.x, s.destino.z) + 0.03,
          s.destino.z,
        );
    }
    const activo =
      s.entrada < 1 ||
      s.destino !== null ||
      s.empuje !== 0 ||
      s.teclas.size > 0 ||
      mando.x !== 0 ||
      mando.y !== 0 ||
      Math.hypot(s.vx, s.vz) > 0.02 ||
      Math.abs(s.rumboPedido - s.rumbo) + Math.abs(s.miraPedida - s.mira) > 0.0006 ||
      Math.abs(y - s.y) > 0.004;
    if (activo) invalidate();
    else s.vx = s.vz = 0;
  });
  return (
    <mesh ref={marca} rotation-x={-Math.PI / 2} visible={false} raycast={() => null}>
      <ringGeometry args={[0.2, 0.27, 40]} />
      <meshBasicMaterial
        color="#ffffff"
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
      <div ref={perilla} className="size-12 rounded-full border border-primary bg-primary/80" />
    </div>
  );
}

import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { floorBase, useConfigurator } from "@/store/useConfigurator";
import { sceneGlow, skyClock, useEntorno } from "@/store/useEntorno";
import { transitionHour } from "@/lib/skyModel";
import {
  cieloDeLaHora,
  horizonteHacia,
  linealDe,
  sueloBlanco,
  type CieloDeLaHora,
} from "@/lib/cieloDeLaHora";
import { tono } from "@/lib/tono";
import { canPlaceTree, footprintWorld, houseClearance, signedDistance, toWorld, treeInfo, type Tree, type TreeKind } from "@/lib/vegetation";
import { alMundo, escenarioDe } from "@/config/escenarios";
import { ponerCielo } from "./cieloUniforms";
import { crearDomo } from "./cielo/domo";
import type { ScenePalette } from "./House";
import { ojo } from "./luz/ojo";
import { instalarSombraDeContacto } from "./sombraDeContacto";
import { arribaDeSombras } from "./sombras";
import { alrededorUniforms } from "./vidrio";
import { useHouseVolume, useVolumenDeMalla } from "./useHouseVolume";
import {
  useDespeje,
  useDespejePlantados,
  useLandscapeAssets,
  useLandscapeLevel,
} from "./landscape/Landscape";
import { useEscenarioVisto } from "./landscape/escenarioVisto";
import { useSuelo } from "./landscape/useApoyo";
import type { ForestKind } from "@/lib/landscape";
import { rayoAlSuelo } from "@/lib/apoyo";
import { generateTree, type TreeModel } from "./landscape/treeGeometry";

/**
 * Entorno 3D del visor: cielo (domo con sol, luna y estrellas), luces que siguen la hora del día, ventanas encendidas
 * de noche y vegetación interactiva. Las nubes están en `cielo/`. La lógica (colores, horas, reglas) está en
 * `src/lib/atmosfera.ts`, `cieloDeLaHora.ts`, `skyModel.ts`, `vegetation.ts` y `cameraViews.ts`, que se prueban sin WebGL.
 */

instalarSombraDeContacto();

/** Si algo del entorno falla al dibujarse, el visor sigue mostrando la casa con la versión simple. */
export class SafeBoundary extends Component<{ children: ReactNode; fallback: ReactNode; label: string }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    console.warn(`[entorno] ${this.props.label} no se pudo dibujar; se usa la versión simple.`, error);
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Luces y fondo de antes (fijos). Se usan solo si la atmósfera nueva falla. */
export function StaticLights({ palette, shadows }: { palette: ScenePalette; shadows: boolean }) {
  return (
    <>
      <color attach="background" args={[palette.sky]} />
      <fog attach="fog" args={[palette.sky, 35, 90]} />
      <ambientLight intensity={0.7} />
      <directionalLight
        position={[-12, 18, 10]}
        intensity={2.5}
        castShadow={shadows}
        shadow-mapSize={[2048, 2048]}
        shadow-normalBias={0.02}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-bias={-0.0003}
      />
    </>
  );
}

const DURATION = 2.4;
/** A cuánto queda la luz del sol (m): así también dan sombra los árboles altos que quedan entre el sol y la casa. */
const SUN_REACH = 66;
/**
 * Tramo que abarca la sombra del sol, medido desde la luz (m). La holgura de la sombra es proporcional a este tramo: con el que
 * trae three.js (500 m) eran 15 cm y el sol se colaba por detrás de molduras y cenefas; con este son 2 cm.
 */
const SUN_NEAR = 18;
const SUN_FAR = 118;
/** Cada cuánto, como mucho, cambia el cielo mientras pasa la hora en un equipo limitado (ms): calcularlo lleva su tiempo. */
const PASO_LIMITADO = 90;
/** Cuánto tiene que girar la cámara para que la bruma tome el color de otro lado del horizonte (coseno). */
const GIRO_BRUMA = Math.cos(0.035);

/**
 * Cielo y luces que siguen la hora del día, con transición progresiva. Reemplaza a las luces fijas de antes.
 * `low`: equipo limitado. `shadows`: si el sol proyecta sombras (lo decide la calidad de render). `post`: la imagen pasa por la
 * postproducción, que es la que aplica la curva de tono. `ground`: color sRGB del suelo que rodea a la casa.
 */
export function Atmosphere({
  low,
  shadows,
  ground,
  post,
  shadowSize = 2048,
}: {
  low: boolean;
  shadows: boolean;
  ground: string;
  post: boolean;
  shadowSize?: number;
}) {
  const { scene, gl, invalidate } = useThree();
  const c = useConfigurator((s) => s.config);
  const sun = useRef<THREE.DirectionalLight>(null);
  const dome = useRef<THREE.Mesh>(null);
  const hour0 = useEntorno.getState().hour;
  const run = useRef({
    shown: hour0,
    from: hour0,
    to: hour0,
    t: 0,
    active: false,
    key: "",
    reduced: false,
    at: 0,
    cielo: null as CieloDeLaHora | null,
    horaDelCielo: Number.NaN,
    /** Hacia dónde miraba la cámara cuando se eligió el color de la bruma. */
    mira: new THREE.Vector2(),
  });

  const bg = useMemo(() => new THREE.Color(), []);
  const fog = useMemo(() => new THREE.Fog("#ffffff", 35, 90), []);
  // Con el paisaje, bruma exponencial: la casa queda nítida y el bosque y los cerros se van fundiendo con el cielo.
  const haze = useMemo(() => new THREE.FogExp2("#ffffff", 0.0036), []);
  const domeMaterial = useMemo(crearDomo, []);
  useEffect(() => () => domeMaterial.dispose(), [domeMaterial]);

  const applySky = (hour: number) => {
    const e = useEntorno.getState(),
      r = run.current;
    if (!r.cielo || hour !== r.horaDelCielo) {
      r.cielo = cieloDeLaHora(hour);
      r.horaDelCielo = hour;
      ponerCielo(r.cielo);
    }
    const { cielo } = r,
      { estado, principal } = cielo;
    skyClock.hour = hour;
    r.mira.set(0, 0);
    if (e.landscape) {
      // cada entorno tiene la suya; de noche y al amanecer es algo más densa (como la niebla lineal de siempre)
      haze.density = escenarioDe(e.escenarioVisto).bruma * (90 / estado.fogFar);
      scene.fog = haze;
    } else {
      fog.near = estado.fogNear;
      fog.far = estado.fogFar;
      scene.fog = fog;
    }
    scene.background = bg;
    if (sun.current) {
      const pico = Math.max(...principal.color, 1e-6);
      sun.current.color.setRGB(
        principal.color[0] / pico,
        principal.color[1] / pico,
        principal.color[2] / pico,
      );
      sun.current.intensity = pico;
      sun.current.position.set(...principal.hacia).multiplyScalar(SUN_REACH);
      arribaDeSombras(sun.current.position, c.rotation, sun.current.shadow.camera.up);
    }
    sceneGlow.level = estado.glow * (e.houseLights ? 1 : 0);
    // Lo que reflejan los vidrios además del cielo.
    const lugar = e.landscape ? escenarioDe(e.escenarioVisto) : null,
      mar = lugar?.mar ? alMundo(0, -1, e.escenarioGiro) : { x: 0, z: 0 };
    alrededorUniforms.copas.value = lugar?.copas ?? 0;
    alrededorUniforms.haciaMar.value.set(mar.x, mar.z);
    const blanco = sueloBlanco(cielo);
    alrededorUniforms.sueloColor.value.set(...linealDe(ground));
    alrededorUniforms.sueloCielo.value.set(...blanco.cielo);
    alrededorUniforms.sueloSol.value.set(...blanco.sol);
  };

  /** La bruma toma el color del horizonte que hay detrás: no es el mismo del lado del sol que del otro. */
  const mirada = useMemo(() => new THREE.Vector3(), []);
  const pintarBruma = (camera: THREE.Camera) => {
    const r = run.current;
    if (!r.cielo) return;
    camera.getWorldDirection(mirada);
    const largo = Math.hypot(mirada.x, mirada.z);
    if (largo < 1e-3) mirada.set(1, 0, 0);
    else mirada.set(mirada.x / largo, 0, mirada.z / largo);
    if (r.mira.x * mirada.x + r.mira.y * mirada.z > GIRO_BRUMA) return;
    r.mira.set(mirada.x, mirada.z);
    const color = horizonteHacia(r.cielo, mirada.x, mirada.z),
      // sin postproducción la bruma se mezcla sobre la imagen que ya pasó por la curva de tono
      k = gl.toneMappingExposure,
      visto = post ? color : tono([color[0] * k, color[1] * k, color[2] * k]);
    for (const destino of [haze.color, fog.color, bg]) destino.setRGB(...visto);
  };

  useEffect(() => {
    run.current.key = "";
    invalidate();
  }, [ground, post, invalidate]);
  useEffect(() => {
    run.current.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    run.current.key = "";
    invalidate();
    // Cualquier cambio del entorno (hora, luces, árboles…) pide un cuadro nuevo; el visor dibuja solo cuando hace falta.
    return useEntorno.subscribe(() => invalidate());
  }, [invalidate]);

  // Un mapa de sombras más grande (calidad Ultra) o más chico (Económico) solo se aplica si se descarta el anterior.
  useEffect(() => {
    const light = sun.current;
    if (!light) return;
    light.shadow.mapSize.set(shadowSize, shadowSize);
    light.shadow.map?.dispose();
    light.shadow.map = null;
    invalidate();
  }, [shadowSize, invalidate]);

  useFrame((state, delta) => {
    const e = useEntorno.getState(), r = run.current, dt = Math.min(delta, 0.1);
    if (e.hour !== r.to) {
      r.from = r.shown;
      r.to = e.hour;
      r.t = 0;
      r.active = e.animate && !r.reduced;
      if (!r.active) r.shown = e.hour;
    }
    if (r.active) {
      r.t += dt;
      r.shown = transitionHour(r.from, r.to, r.t, DURATION);
      if (r.t >= DURATION) { r.shown = r.to; r.active = false; }
    }
    const key = `${r.shown.toFixed(4)}|${e.exposure}|${e.houseLights}|${e.landscape}|${e.escenarioVisto}|${e.escenarioGiro}|${ground}|${post}|${c.rotation}`,
      ahora = performance.now();
    if (key !== r.key && !(low && r.active && ahora - r.at < PASO_LIMITADO)) {
      r.key = key;
      r.at = ahora;
      applySky(r.shown);
    }
    // la de la hora, la que eligió la persona y lo que el ojo se acostumbró al lugar
    if (r.cielo) {
      const exposicion = r.cielo.exposicion * e.exposure * ojo.factor;
      if (!post && Math.abs(exposicion / gl.toneMappingExposure - 1) > 0.01) r.mira.set(0, 0);
      gl.toneMappingExposure = exposicion;
    }
    pintarBruma(state.camera);
    if (dome.current) dome.current.position.copy(state.camera.position);
    if (r.active) invalidate();
  });

  return (
    <>
      <directionalLight
        ref={sun}
        position={[-12, 18, 10]}
        intensity={2.5}
        castShadow={shadows}
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-radius={3}
        shadow-normalBias={0.03}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-camera-near={SUN_NEAR}
        shadow-camera-far={SUN_FAR}
        shadow-bias={-0.02 / (SUN_FAR - SUN_NEAR)}
      />
      <mesh ref={dome} material={domeMaterial} renderOrder={-2} frustumCulled={false} raycast={() => null}>
        <sphereGeometry args={[150, 32, 16]} />
      </mesh>
    </>
  );
}

/* ----------------------------------------------------------------- vegetación */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Pinta los vértices de la pieza con un degradado vertical (más oscuro abajo) y la deja sin índices para poder unirla. */
function paint(g: THREE.BufferGeometry, hex: string, y0: number, y1: number): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  const pos = out.getAttribute("position");
  const base = new THREE.Color(hex), arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = 0.74 + 0.26 * clamp01((pos.getY(i) - y0) / Math.max(0.001, y1 - y0));
    arr[i * 3] = base.r * k;
    arr[i * 3 + 1] = base.g * k;
    arr[i * 3 + 2] = base.b * k;
  }
  out.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return out;
}
const move = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(x, y, z);

function buildTree(kind: TreeKind): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === "pino") {
    parts.push(paint(move(new THREE.CylinderGeometry(0.12, 0.2, 2.4, 7), 0, 1.2, 0), "#5b4129", 0, 2.4));
    ([[1.55, 2.6, 3.0], [1.2, 2.3, 4.5], [0.85, 1.9, 5.9]] as const).forEach(([r, h, y]) => parts.push(paint(move(new THREE.ConeGeometry(r, h, 8), 0, y, 0), "#2f5a34", y - h / 2, y + h / 2)));
  } else if (kind === "eucalipto") {
    parts.push(paint(move(new THREE.CylinderGeometry(0.14, 0.26, 5.2, 7), 0, 2.6, 0), "#8a8575", 0, 5.2));
    ([[1.55, 0, 6.4, 0], [1.2, 0.8, 5.5, 0.3], [1.1, -0.7, 7.5, -0.2]] as const).forEach(([r, x, y, z]) => parts.push(paint(move(new THREE.IcosahedronGeometry(r, 1), x, y, z), "#6f8a62", y - r, y + r)));
  } else if (kind === "palmera") {
    parts.push(paint(move(new THREE.CylinderGeometry(0.14, 0.22, 4.3, 7), 0, 2.15, 0), "#7a6a54", 0, 4.3));
    for (let i = 0; i < 8; i++) {
      const f = new THREE.ConeGeometry(0.24, 2.5, 4);
      f.translate(0, 1.25, 0);
      f.rotateZ(-1.15);
      f.rotateY((i * Math.PI) / 4);
      f.translate(0, 4.3, 0);
      parts.push(paint(f, "#4f7a3a", 3.4, 5.4));
    }
  } else {
    ([[0.62, 0, 0.55, 0], [0.5, 0.55, 0.42, 0.2], [0.45, -0.5, 0.4, -0.2]] as const).forEach(([r, x, y, z]) => parts.push(paint(move(new THREE.IcosahedronGeometry(r, 1), x, y, z), "#4d7340", 0, 1.2)));
  }
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged ?? new THREE.BufferGeometry();
}

/** Modelos de los árboles que se plantan: dos por especie (cada árbol usa uno según su identificador). */
const PLANTED_VARIANTS = 2;
const plantedVariant = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  return h % PLANTED_VARIANTS;
};

/**
 * Árboles, arbustos y palmeras que se plantan cerca de la casa: los mismos modelos realistas del bosque (tronco y ramas
 * con corteza escaneada, follaje con hojas reales), con copa de árbol aislado y sombra. Mientras se descargan las
 * texturas (o si no se pueden cargar) se ven los modelos simples de antes. El seleccionado lleva un aro y se puede arrastrar.
 */
/** En los médanos, lo que planta la persona toma la forma que ahí le da el viento: el arbusto es una acacia. */
const EN_LA_COSTA: Partial<Record<TreeKind, ForestKind>> = {
  pino: "pinoCosta",
  eucalipto: "eucaliptoCosta",
  arbusto: "acacia",
};
const especieDe = (k: TreeKind, deCosta: boolean): ForestKind => (deCosta && EN_LA_COSTA[k]) || k;

export function Trees({ shadows, palette }: { shadows: boolean; palette: ScenePalette }) {
  const trees = useEntorno((s) => s.trees);
  const show = useEntorno((s) => s.showVegetation);
  const selected = useEntorno((s) => s.selectedTree);
  const placing = useEntorno((s) => s.placing);
  const { bioma } = useEscenarioVisto(),
    deCosta = !!bioma.acacias,
    assets = useLandscapeAssets(useLandscapeLevel() === "economico", deCosta);
  const editando = !!(selected || placing);
  const suelo = useSuelo();
  const { despejar, transparente } = useDespeje();
  useDespejePlantados(editando);
  // El árbol que quedaría metido en la malla hecha desde fotos espera sin dibujarse mientras ella está al lado de la casa.
  const alLado = useVolumenDeMalla(),
    huella = useMemo(() => alLado && footprintWorld(alLado), [alLado]);
  const geometries = useMemo(() => {
    const m = {} as Record<TreeKind, THREE.BufferGeometry>;
    (["pino", "eucalipto", "palmera", "arbusto"] as const).forEach((k) => { m[k] = buildTree(k); });
    return m;
  }, []);
  // Los modelos realistas se arman solo si hay árboles de esa especie.
  const kinds = useMemo(() => [...new Set(trees.map((t) => t.kind))].sort().join(","), [trees]);
  const models = useMemo(() => {
    const m: Partial<Record<TreeKind, TreeModel[]>> = {};
    for (const k of kinds.split(",").filter(Boolean) as TreeKind[])
      m[k] = Array.from({ length: PLANTED_VARIANTS }, (_, v) => generateTree(especieDe(k, deCosta), 900 + v * 37, { detail: 0, form: "aislado", height: treeInfo(k).height }));
    return m;
  }, [kinds, deCosta]);
  useEffect(() => () => Object.values(models).flat().forEach((md) => { md.wood?.dispose(); md.leaves.dispose(); }), [models]);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 }), []);
  useEffect(() => () => { Object.values(geometries).forEach((g) => g.dispose()); material.dispose(); }, [geometries, material]);
  if (!show) return null;
  return (
    <group>
      {trees.map((t: Tree) => {
        if (huella && !editando && signedDistance(t, huella).d < houseClearance(t.kind)) return null;
        const model = models[t.kind]?.[plantedVariant(t.id)],
          especie = especieDe(t.kind, deCosta),
          tronco = assets?.wood[especie],
          hojas = assets?.leaves[especie],
          recorte = assets?.depth[especie];
        return (
        <group
          key={t.id}
          position={[t.x, suelo(t.x, t.z), t.z]}
          rotation-y={t.rot}
          scale={t.scale}
          onPointerDown={(e) => {
            if (placing) return;
              // El que se volvió transparente para no tapar la casa no recibe el clic: lo recibe lo que se ve detrás.
              if (!editando && transparente(t, e.camera)) return;
            e.stopPropagation();
            const st = useEntorno.getState();
            if (st.selectedTree === t.id) st.setMoving(t.id);
            else st.selectTree(t.id);
          }}
        >
          {hojas && recorte && model ? (
            <>
                {model.wood && tronco && (
                  <mesh
                    geometry={model.wood}
                    material={tronco}
                    onBeforeRender={despejar}
                    castShadow={shadows}
                    receiveShadow
                  />
                )}
                <mesh
                  geometry={model.leaves}
                  material={hojas}
                  customDepthMaterial={recorte}
                  onBeforeRender={despejar}
                  castShadow={shadows}
                  receiveShadow
                />
            </>
          ) : (
            <mesh geometry={geometries[t.kind]} material={material} castShadow={shadows} receiveShadow />
          )}
          {selected === t.id && (
            <mesh rotation-x={-Math.PI / 2} position-y={0.05} raycast={() => null}>
              <ringGeometry args={[treeInfo(t.kind).radius * 0.8, treeInfo(t.kind).radius * 0.8 + 0.16, 40]} />
              <meshBasicMaterial color={palette.accent} transparent opacity={0.95} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          )}
        </group>
        );
      })}
    </group>
  );
}

/**
 * Plantar y mover vegetación sobre el terreno. Usa un rayo desde la cámara hasta el plano del suelo, así que funciona
 * aunque la casa u otros objetos queden en el medio. Un toque corto planta; arrastrar sigue orbitando la cámara.
 */
export function TreeInteraction({ palette }: { palette: ScenePalette }) {
  const gl = useThree((s) => s.gl);
  const get = useThree((s) => s.get);
  const invalidate = useThree((s) => s.invalidate);
  const placing = useEntorno((s) => s.placing);
  const moving = useEntorno((s) => s.movingTree);
  const house = useHouseVolume();
  const [ghost, setGhost] = useState<{ x: number; z: number; ok: boolean } | null>(null);
  const houseRef = useRef(house);
  houseRef.current = house;
  const suelo = useSuelo(), sueloRef = useRef(suelo);
  sueloRef.current = suelo;

  useEffect(() => {
    if (!placing && !moving) { setGhost(null); return; }
    const el = gl.domElement, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let down: { x: number; y: number; t: number } | null = null;
    const ground = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, get().camera);
      return rayoAlSuelo(ray.ray.origin, ray.ray.direction, sueloRef.current);
    };
    const onMove = (ev: PointerEvent) => {
      const p = ground(ev);
      if (!p) return;
      const st = useEntorno.getState();
      if (moving) {
        const kind = st.trees.find((t) => t.id === moving)?.kind;
        if (kind) {
          const ok = canPlaceTree(st.trees, p, kind, houseRef.current, moving).ok;
          setGhost({ ...p, ok });
          if (ok) st.move(moving, p, houseRef.current);
        }
      } else if (placing) {
        setGhost({ ...p, ok: canPlaceTree(st.trees, p, placing, houseRef.current).ok });
      }
      invalidate();
    };
    const onDown = (ev: PointerEvent) => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; };
    const onUp = (ev: PointerEvent) => {
      const st = useEntorno.getState();
      if (moving) { st.setMoving(null); setGhost(null); return; }
      const d = down; down = null;
      if (!placing || !d || ev.button !== 0) return;
      if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 6 || performance.now() - d.t > 600) return;
      const p = ground(ev);
      if (p) st.plant(p, houseRef.current);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointerup", onUp);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
    };
  }, [gl, get, invalidate, placing, moving]);

  if (!ghost || !(placing || moving)) return null;
  const kind = placing ?? useEntorno.getState().trees.find((t) => t.id === moving)?.kind ?? "pino";
  const r = treeInfo(kind).radius;
  return (
    <mesh position={[ghost.x, suelo(ghost.x, ghost.z) + 0.06, ghost.z]} rotation-x={-Math.PI / 2} raycast={() => null}>
      <ringGeometry args={[r * 0.7, r * 0.7 + 0.18, 40]} />
      <meshBasicMaterial color={ghost.ok ? palette.accent : palette.invalid} transparent opacity={0.9} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

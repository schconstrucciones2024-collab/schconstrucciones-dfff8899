import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { floorBase, useConfigurator } from "@/store/useConfigurator";
import { sceneGlow, skyClock, useEntorno } from "@/store/useEntorno";
import { groundBounce, lightBalance, skyAt, transitionHour } from "@/lib/skyModel";
import { canPlaceTree, footprintWorld, houseClearance, signedDistance, toWorld, treeInfo, type Tree, type TreeKind } from "@/lib/vegetation";
import { alMundo, escenarioDe } from "@/config/escenarios";
import { CIELO_GLSL, NUBES_GLSL, cieloUniforms, luzDelCielo, nubesUniforms } from "./cieloUniforms";
import type { ScenePalette } from "./House";
import { LAMPARA_ALTO, LAMPARA_LUZ, centroDeLaPlanta } from "./lampara";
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
 * Entorno 3D del visor: cielo (domo con sol, luna y estrellas), nubes, luces que siguen la hora del día,
 * ventanas encendidas de noche y vegetación interactiva. La lógica (colores, horas, reglas) está en
 * `src/lib/skyModel.ts`, `vegetation.ts` y `cameraViews.ts`, que se prueban sin WebGL.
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
/** La luz del sol se ubica a esta escala de `lightPos`: así también dan sombra los árboles altos que quedan entre el sol y la casa. */
const SUN_REACH = 3;
/**
 * Tramo que abarca la sombra del sol, medido desde la luz (m). La holgura de la sombra es proporcional a este tramo: con el que
 * trae three.js (500 m) eran 15 cm y el sol se colaba por detrás de molduras y cenefas; con este son 2 cm.
 */
const SUN_NEAR = 18;
const SUN_FAR = 118;
/** Los reflejos del cielo (`Reflections.tsx`) usan el mismo domo para calcular lo que se refleja en vidrios y superficies. */
export const DOME_VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
export const DOME_FRAGMENT = /* glsl */ `
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 sunDir;
uniform vec3 moonDir;
uniform float stars;
uniform float day;
varying vec3 vDir;
${CIELO_GLSL}
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
// Estrellas redondas, de brillo distinto: un punto por celda, en unas pocas celdas.
float estrella(vec3 d) {
  vec3 p = d * 190.0, celda = floor(p);
  float h = hash(celda);
  if (h < 0.993) return 0.0;
  float brillo = fract(h * 977.0);
  vec3 o = fract(p) - 0.5 - 0.5 * (vec3(hash(celda + 1.0), hash(celda + 2.0), hash(celda + 3.0)) - 0.5);
  return (1.0 - smoothstep(0.08, 0.2 + 0.12 * brillo, length(o))) * (0.35 + 0.9 * brillo * brillo);
}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = cieloBase(d);
  float s = max(dot(d, normalize(sunDir)), 0.0);
  vec3 sunCol = mix(vec3(1.0, 0.82, 0.55), vec3(1.0, 0.97, 0.9), day);
  col += sunCol * (pow(s, 700.0) * 1.8 + pow(s, 9.0) * 0.22 + pow(s, 3.0) * 0.1) * smoothstep(-0.12, 0.12, sunDir.y);
  float m = max(dot(d, normalize(moonDir)), 0.0);
  col += vec3(0.85, 0.9, 1.0) * (pow(m, 1800.0) * 1.3 + pow(m, 40.0) * 0.1) * (1.0 - day) * smoothstep(-0.05, 0.2, moonDir.y);
  // con el cielo todavía claro no se ven
  col += estrella(d) * stars * smoothstep(0.03, 0.25, d.y) * (1.0 - smoothstep(0.02, 0.16, dot(col, vec3(0.2126, 0.7152, 0.0722))));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const nubesCargadas = new Map<string, Promise<THREE.Texture | null>>();
/** Imagen de las nubes (gris, un solo canal), una vez por tamaño. En equipos limitados, la mitad de grande. */
function cargarNubes(chica: boolean): Promise<THREE.Texture | null> {
  const url = `/paisaje/nubes${chica ? "-2k" : ""}.webp`;
  let p = nubesCargadas.get(url);
  if (!p) {
    p = new THREE.TextureLoader().loadAsync(url).then(
      (t) => {
        t.format = THREE.RedFormat;
        t.colorSpace = THREE.NoColorSpace;
        t.wrapS = THREE.RepeatWrapping;
        t.generateMipmaps = false;
        t.minFilter = THREE.LinearFilter;
        return t;
      },
      (error: unknown) => {
        console.warn("[entorno] No se pudieron cargar las nubes; el cielo queda despejado.", error);
        nubesCargadas.delete(url);
        return null;
      },
    );
    nubesCargadas.set(url, p);
  }
  return p;
}

/** El domo que se ve: el mismo cielo, con las nubes por delante. */
const DOMO_FRAGMENT = DOME_FRAGMENT.replace(
  "void main() {",
  `${NUBES_GLSL}\nvoid main() {`,
).replace("gl_FragColor = vec4(col, 1.0);", "gl_FragColor = vec4(conNubes(col, d), 1.0);");
/** Cuánto giran las nubes por segundo, en vueltas: se nota que se mueven, pero no distrae. */
const DERIVA = 0.0005;

/**
 * Cielo y luces que siguen la hora del día, con transición progresiva. Reemplaza a las luces fijas de antes.
 * `low`: equipo limitado (nubes más livianas y sin deriva). `shadows`: si el sol proyecta sombras (lo decide la calidad de
 * render). `skyLit`: los reflejos se recalculan con el cielo de cada hora (ver `SkyReflections`) y no son siempre los del mediodía.
 * `ground`: color sRGB del suelo que rodea a la casa.
 */
export function Atmosphere({
  low,
  active,
  shadows,
  ground,
  shadowSize = 2048,
  skyLit = false,
}: {
  low: boolean;
  active: boolean;
  shadows: boolean;
  ground: string;
  shadowSize?: number;
  skyLit?: boolean;
}) {
  const { scene, gl, invalidate } = useThree();
  const c = useConfigurator((s) => s.config);
  const clouds = useEntorno((s) => s.clouds);
  const animateSky = useEntorno((s) => s.animateSky);
  const ambient = useRef<THREE.AmbientLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const lamp = useRef<THREE.PointLight>(null);
  const dome = useRef<THREE.Mesh>(null);
  const hour0 = useEntorno.getState().hour;
  const run = useRef({ shown: hour0, from: hour0, to: hour0, t: 0, active: false, key: "", reduced: false, drift: false });

  const bg = useMemo(() => new THREE.Color(), []);
  const fog = useMemo(() => new THREE.Fog("#ffffff", 35, 90), []);
  // Con el paisaje, bruma exponencial: la casa queda nítida y el bosque y los cerros se van fundiendo con el cielo.
  const haze = useMemo(() => new THREE.FogExp2("#ffffff", 0.0036), []);
  const uniforms = cieloUniforms;
  const domeMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { ...cieloUniforms, ...nubesUniforms },
        vertexShader: DOME_VERTEX,
        fragmentShader: DOMO_FRAGMENT,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  useEffect(() => () => domeMaterial.dispose(), [domeMaterial]);
  // Las nubes se descargan cuando el cielo ya está a la vista; si no se pueden cargar, queda despejado.
  useEffect(() => {
    if (!clouds) {
      nubesUniforms.nubesHay.value = 0;
      return;
    }
    let vigente = true;
    void cargarNubes(low).then((t) => {
      if (!vigente || !t) return;
      nubesUniforms.nubes.value = t;
      nubesUniforms.nubesHay.value = 1;
      invalidate();
    });
    return () => {
      vigente = false;
    };
  }, [clouds, low, invalidate]);

  const applySky = (hour: number) => {
    const e = useEntorno.getState(),
      s = skyAt(hour),
      balance = lightBalance(s, skyLit);
    skyClock.hour = hour;
    bg.set(s.horizon);
    scene.background = bg;
    if (e.landscape) {
      haze.color.set(s.fog);
      // cada entorno tiene la suya; de noche y al amanecer es algo más densa (como la niebla lineal de siempre)
      haze.density = escenarioDe(e.escenarioVisto).bruma * (90 / s.fogFar);
      scene.fog = haze;
    } else {
      fog.color.set(s.fog);
      fog.near = s.fogNear;
      fog.far = s.fogFar;
      scene.fog = fog;
    }
    if (ambient.current) {
      ambient.current.color.set(s.ambient);
      ambient.current.intensity = balance.ambient;
    }
    if (sun.current) {
      sun.current.color.set(s.light);
      sun.current.intensity = balance.sun;
      sun.current.position
        .set(s.lightPos[0], s.lightPos[1], s.lightPos[2])
        .multiplyScalar(SUN_REACH);
      arribaDeSombras(sun.current.position, c.rotation, sun.current.shadow.camera.up);
      luzDelCielo.copy(sun.current.position).normalize();
    }
    gl.toneMappingExposure = s.exposure * e.exposure;
    scene.environmentIntensity = balance.env;
    sceneGlow.level = s.glow * (e.houseLights ? 1 : 0);
    if (lamp.current) lamp.current.intensity = sceneGlow.level * LAMPARA_LUZ;
    uniforms.zenith.value.set(s.zenith);
    uniforms.horizon.value.set(s.horizon);
    uniforms.sunDir.value.set(s.sunDir[0], s.sunDir[1], s.sunDir[2]);
    uniforms.moonDir.value.set(s.moonDir[0], s.moonDir[1], s.moonDir[2]);
    uniforms.stars.value = s.stars;
    uniforms.day.value = s.day;
    // Lo que reflejan los vidrios además del cielo.
    const lugar = e.landscape ? escenarioDe(e.escenarioVisto) : null,
      mar = lugar?.mar ? alMundo(0, -1, e.escenarioGiro) : { x: 0, z: 0 };
    alrededorUniforms.copas.value = lugar?.copas ?? 0;
    alrededorUniforms.haciaMar.value.set(mar.x, mar.z);
    alrededorUniforms.suelo.value.set(...groundBounce(s, ground));
  };

  useEffect(() => invalidate(), [skyLit, ground, invalidate]);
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

  const drift = animateSky && clouds && !low && active;
  useEffect(() => {
    run.current.drift = drift && !run.current.reduced;
    if (!run.current.drift) return;
    const id = window.setInterval(() => invalidate(), 1000 / 15);
    return () => window.clearInterval(id);
  }, [drift, invalidate]);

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
    const key = `${r.shown.toFixed(4)}|${e.exposure}|${e.houseLights}|${e.landscape}|${e.escenarioVisto}|${e.escenarioGiro}|${ground}|${skyLit}|${c.rotation}`;
    if (key !== r.key) { r.key = key; applySky(r.shown); }
    if (dome.current) dome.current.position.copy(state.camera.position);
    if (r.drift) nubesUniforms.nubesGiro.value = (nubesUniforms.nubesGiro.value + dt * DERIVA) % 1;
    if (r.active) invalidate();
  });

  const home = useMemo(
    () => toWorld(centroDeLaPlanta(c.contour), c),
    [c.contour, c.position, c.rotation],
  );

  return (
    <>
      <ambientLight ref={ambient} intensity={0.7} />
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
      <pointLight
        ref={lamp}
        position={[home.x, floorBase(c) + LAMPARA_ALTO, home.z]}
        color="#ffcf86"
        intensity={0}
        distance={16}
        decay={2}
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

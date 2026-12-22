import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment } from "@react-three/drei";
import * as THREE from "three";
import { skyClock } from "@/store/useEntorno";
import { HOUR_DAY, groundBounce, skyAt, smoothstep } from "@/lib/skyModel";
import { DOME_FRAGMENT, DOME_VERTEX } from "./Entorno";

/**
 * Reflejos del cielo real. En lugar de un entorno fijo, calcula con PMREM lo que "ve" la casa a su alrededor: el mismo
 * cielo del visor (degradé, sol, luna y estrellas) a la hora que se está mostrando. Vidrios, chapa y siding reflejan
 * ese cielo y la luz ambiente cambia con la hora, también durante la transición día/noche.
 *
 * Si algo falla, lanza el error para que `SafeBoundary` ponga el entorno fijo de antes (ver `Viewer3D`).
 */

/** Brillo del cielo como fuente de luz. Con el reparto de `lightBalance`, a mediodía el sol aporta unas tres veces lo que el cielo. */
export const SKY_ENV_GAIN = 0.95;
/** Cuánto color del cielo llega a la luz de relleno: parte la devuelven las nubes y el entorno, casi blancas. */
export const SKY_ENV_TINT = 0.3;
/** En las vistas sin techo el cielo entra de lleno en los ambientes: con el color de afuera, las sombras sobre un piso blanco quedaban celestes. */
const INTERIOR_ENV_TINT = 0.08;
const tinte = (interior: boolean) => (interior ? INTERIOR_ENV_TINT : SKY_ENV_TINT);
/** Cada cuánto, como máximo, se recalculan los reflejos mientras cambia la hora (milisegundos). */
const REFRESH_MS = 180;
/** Cambio mínimo de hora que justifica recalcularlos. */
const REFRESH_HOURS = 0.08;

/**
 * El mismo cielo del visor visto como fuente de luz y, bajo el horizonte, el suelo: la luz que rebota en la arena o en el pasto.
 * (Sin suelo, las caras que miran hacia abajo recibían la luz celeste del horizonte y todo se veía lavado.)
 */
const ENV_FRAGMENT =
  "uniform float envGain;\nuniform float envTint;\nuniform vec3 ground;\n" +
  DOME_FRAGMENT.replace(
    "gl_FragColor = vec4(col, 1.0);",
    `vec3 lit = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, envTint) * envGain;
  gl_FragColor = vec4(mix(ground, lit, smoothstep(-0.06, 0.03, d.y)), 1.0);`,
  );

/**
 * Lo que reflejan los materiales cuando no se calculan los reflejos de cada hora (calidad Económica, o si fallan): el mismo cielo y
 * el mismo suelo, fijos en la luz del mediodía y pintados en una esfera. Sin focos ni bordes duros, para que los vidrios y los
 * cantos no muestren brillos de estudio. `interior`: la casa se muestra sin techo.
 */
export function FixedReflections({
  ground,
  interior = false,
}: {
  ground: string;
  interior?: boolean;
}) {
  const domo = useMemo(() => {
    const s = skyAt(HOUR_DAY),
      luz = (hex: string) => {
        const c = new THREE.Color(hex),
          gris = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
        return new THREE.Vector3(gris, gris, gris)
          .lerp(new THREE.Vector3(c.r, c.g, c.b), tinte(interior))
          .multiplyScalar(SKY_ENV_GAIN);
      },
      cenit = luz(s.zenith),
      horizonte = luz(s.horizon),
      suelo = new THREE.Vector3(...groundBounce(s, ground)),
      g = new THREE.SphereGeometry(20, 32, 32),
      pos = g.getAttribute("position"),
      color = new THREE.Float32BufferAttribute(new Float32Array(pos.count * 3), 3),
      c = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 20;
      c.lerpVectors(horizonte, cenit, Math.max(0, y) ** 0.55).lerp(
        suelo,
        1 - smoothstep(-0.06, 0.03, y),
      );
      color.setXYZ(i, c.x, c.y, c.z);
    }
    g.setAttribute("color", color);
    return g;
  }, [ground, interior]);
  useEffect(() => () => domo.dispose(), [domo]);
  return (
    <Suspense fallback={null}>
      <Environment key={`${ground}-${interior}`} resolution={256}>
        <mesh geometry={domo}>
          <meshBasicMaterial vertexColors side={THREE.BackSide} toneMapped={false} fog={false} />
        </mesh>
      </Environment>
    </Suspense>
  );
}

type FromScene = (
  scene: THREE.Scene,
  sigma: number,
  near: number,
  far: number,
  options?: { size?: number },
) => THREE.WebGLRenderTarget;

/** `ground`: color sRGB del suelo que rodea a la casa. `interior`: la casa se muestra sin techo. */
export function SkyReflections({
  resolution = 256,
  ground,
  interior = false,
}: {
  resolution?: 256 | 512;
  ground: string;
  interior?: boolean;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const [failed, setFailed] = useState(false);
  if (failed) throw new Error("No se pudieron calcular los reflejos del cielo.");

  const rig = useMemo(() => {
    const uniforms = {
      zenith: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      moonDir: { value: new THREE.Vector3(0, -1, 0) },
      stars: { value: 0 },
      day: { value: 1 },
      envGain: { value: SKY_ENV_GAIN },
      envTint: { value: SKY_ENV_TINT },
      ground: { value: new THREE.Vector3() },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: DOME_VERTEX,
      fragmentShader: ENV_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const geometry = new THREE.SphereGeometry(10, 32, 16);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    const envScene = new THREE.Scene();
    envScene.add(mesh);
    return {
      uniforms,
      material,
      geometry,
      envScene,
      pmrem: new THREE.PMREMGenerator(gl),
      target: null as THREE.WebGLRenderTarget | null,
      hour: Number.NaN,
      at: 0,
    };
    // Al cambiar la resolución se arma todo de nuevo: el generador anterior se libera en la limpieza del efecto de abajo.
  }, [gl, resolution]);

  const refresh = useRef<(hour: number) => void>(() => {});
  refresh.current = (hour: number) => {
    const s = skyAt(hour),
      u = rig.uniforms;
    u.zenith.value.set(s.zenith);
    u.horizon.value.set(s.horizon);
    u.sunDir.value.set(s.sunDir[0], s.sunDir[1], s.sunDir[2]);
    u.moonDir.value.set(s.moonDir[0], s.moonDir[1], s.moonDir[2]);
    u.stars.value = s.stars;
    u.day.value = s.day;
    u.ground.value.set(...groundBounce(s, ground));
    u.envTint.value = tinte(interior);
    const next = (rig.pmrem as unknown as { fromScene: FromScene }).fromScene(
      rig.envScene,
      0,
      0.1,
      100,
      { size: resolution },
    );
    const previous = rig.target;
    rig.target = next;
    scene.environment = next.texture;
    previous?.dispose();
    rig.hour = hour;
    rig.at = performance.now();
    invalidate();
  };

  useEffect(() => {
    try {
      refresh.current(skyClock.hour);
    } catch (error) {
      console.warn("[render] Reflejos del cielo:", error);
      setFailed(true);
    }
    return () => {
      if (rig.target && scene.environment === rig.target.texture) scene.environment = null;
      rig.target?.dispose();
      rig.target = null;
      rig.pmrem.dispose();
      rig.material.dispose();
      rig.geometry.dispose();
    };
  }, [rig, scene]);

  // Otro suelo (arena o pasto) u otra vista (con o sin techo): cambia la luz que llega.
  const caso = `${ground}-${interior}`,
    primerCaso = useRef(caso);
  useEffect(() => {
    if (primerCaso.current === caso) return;
    primerCaso.current = caso;
    rig.hour = Number.NaN;
    rig.at = 0;
    invalidate();
  }, [caso, rig, invalidate]);

  useFrame(() => {
    const hour = skyClock.hour;
    if (Number.isFinite(rig.hour) && Math.abs(hour - rig.hour) < REFRESH_HOURS) return;
    if (performance.now() - rig.at < REFRESH_MS) return;
    try {
      refresh.current(hour);
    } catch (error) {
      console.warn("[render] Reflejos del cielo:", error);
      setFailed(true);
    }
  });

  return null;
}

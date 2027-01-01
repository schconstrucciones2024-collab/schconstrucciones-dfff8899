import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment } from "@react-three/drei";
import * as THREE from "three";
import { skyClock } from "@/store/useEntorno";
import { HOUR_DAY, smoothstep } from "@/lib/skyModel";
import { brillo, cieloDeLaHora, reboteDelSuelo, type CieloDeLaHora } from "@/lib/cieloDeLaHora";
import {
  TINTE_DEL_CIELO,
  cieloUniforms,
  nubesUniforms,
  tinteDelCielo,
  versionDeNubes,
} from "./cieloUniforms";
import { CIELO_COMO_LUZ_FRAGMENT, DOMO_VERTEX } from "./cielo/domo";

/**
 * Reflejos del cielo real. En lugar de un entorno fijo, calcula con PMREM lo que "ve" la casa a su alrededor: el mismo
 * cielo del visor (con su halo de sol y sus nubes) a la hora que se está mostrando. Vidrios, chapa y siding reflejan
 * ese cielo y la luz ambiente cambia con la hora, también durante la transición día/noche.
 *
 * Si algo falla, lanza el error para que `SafeBoundary` ponga el entorno fijo de antes (ver `Viewer3D`).
 */

/** Cada cuánto, como máximo, se recalculan los reflejos mientras cambia la hora (milisegundos). */
const REFRESH_MS = 180;
/** Cambio mínimo de hora que justifica recalcularlos. */
const REFRESH_HOURS = 0.08;

/** Cuánto alumbra el cielo a esa hora comparado con el mediodía. */
const comoDeDia = (c: CieloDeLaHora, mediodia: CieloDeLaHora) => {
  const luz = (x: CieloDeLaHora) => brillo(x.luz) + Math.PI * brillo(x.relleno);
  return Math.min(1, luz(c) / luz(mediodia));
};

/**
 * Lo que reflejan los materiales cuando no se calculan los reflejos de cada hora (calidad Económica, o si fallan): el mismo cielo y
 * el mismo suelo, fijos en la luz del mediodía y pintados en una esfera; con la hora cambia su intensidad. Sin focos ni bordes duros, para
 * que los vidrios y los cantos no muestren brillos de estudio. `interior`: la casa se muestra sin techo.
 */
export function FixedReflections({
  ground,
  interior = false,
}: {
  ground: string;
  interior?: boolean;
}) {
  const scene = useThree((s) => s.scene),
    mediodia = useMemo(() => cieloDeLaHora(HOUR_DAY), []),
    hora = useRef(Number.NaN);
  const domo = useMemo(() => {
    const tinte = tinteDelCielo(interior),
      luz = (c: readonly [number, number, number]) => {
        const gris = brillo(c);
        return new THREE.Vector3(gris, gris, gris).lerp(new THREE.Vector3(...c), tinte);
      },
      cenit = luz(mediodia.cenit),
      horizonte = luz(mediodia.horizonte),
      suelo = new THREE.Vector3(...reboteDelSuelo(mediodia, ground)),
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
  }, [ground, interior, mediodia]);
  useEffect(() => () => domo.dispose(), [domo]);
  useEffect(
    () => () => {
      scene.environmentIntensity = 1;
    },
    [scene],
  );
  useFrame(() => {
    if (Math.abs(skyClock.hour - hora.current) < REFRESH_HOURS / 2) return;
    hora.current = skyClock.hour;
    scene.environmentIntensity = comoDeDia(cieloDeLaHora(hora.current), mediodia);
  });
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
      suelo: { value: new THREE.Vector3() },
      relleno: { value: new THREE.Vector3() },
      tinte: { value: TINTE_DEL_CIELO.afuera as number },
    };
    const material = new THREE.ShaderMaterial({
      uniforms: { ...cieloUniforms, ...nubesUniforms, ...uniforms },
      vertexShader: DOMO_VERTEX,
      fragmentShader: CIELO_COMO_LUZ_FRAGMENT,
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
      nubes: -1,
      at: 0,
    };
    // Al cambiar la resolución se arma todo de nuevo: el generador anterior se libera en la limpieza del efecto de abajo.
  }, [gl, resolution]);

  const refresh = useRef<(hour: number) => void>(() => {});
  refresh.current = (hour: number) => {
    // el cielo y las nubes son los que ya puso `Atmosphere` en los uniforms compartidos
    const cielo = cieloDeLaHora(hour),
      u = rig.uniforms;
    u.suelo.value.set(...reboteDelSuelo(cielo, ground));
    u.relleno.value.set(...cielo.relleno);
    u.tinte.value = tinteDelCielo(interior);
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
    scene.environmentIntensity = 1;
    previous?.dispose();
    rig.hour = hour;
    rig.nubes = versionDeNubes.valor;
    rig.at = performance.now();
    invalidate();
  };

  useEffect(() => {
    // se calculan en el primer cuadro, cuando `Atmosphere` ya puso el cielo de la hora
    invalidate();
    return () => {
      if (rig.target && scene.environment === rig.target.texture) scene.environment = null;
      rig.target?.dispose();
      rig.target = null;
      rig.pmrem.dispose();
      rig.material.dispose();
      rig.geometry.dispose();
    };
  }, [rig, scene, invalidate]);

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
    if (
      Number.isFinite(rig.hour) &&
      Math.abs(hour - rig.hour) < REFRESH_HOURS &&
      rig.nubes === versionDeNubes.valor
    )
      return;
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

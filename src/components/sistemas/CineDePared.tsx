import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  createPipeline,
  frameProblem,
  supportsPostFx,
  type Pipeline,
  type PipelineConfig,
} from "@/components/configurator/renderPipeline";
import { createGovernor, type FxParams } from "@/lib/renderQuality";
import { EXPOSICION } from "./Estudio";

/**
 * Dibuja la pared con la misma cadena que el diseñador de casas: sombra de contacto entre capa y capa, brillo en los reflejos, curva de
 * tono de cine y bordes suaves. Si el equipo no puede, si la imagen sale mal o si va lento, avisa una sola vez y el visor sigue con el
 * dibujo simple, que usa las mismas luces y el mismo tono.
 */

const AJUSTES: FxParams = {
  aoIntensity: 0.92,
  exposure: EXPOSICION,
  bloomStrength: 0.13,
  bloomRadius: 0.5,
  bloomThreshold: 1.25 / EXPOSICION,
  vignette: 0.16,
  saturation: 1.05,
  contrast: 1.05,
};
/** Oclusión: mira hasta 32 cm, que es más o menos lo que se separan dos capas. */
const configDe = (fino: boolean): PipelineConfig => ({
  ao: {
    samples: fino ? 16 : 8,
    denoiseSamples: fino ? 16 : 8,
    radius: 0.32,
    scale: 1,
    thickness: 1,
    distanceExponent: 1,
    intensity: AJUSTES.aoIntensity,
  },
  bloom: true,
  cine: true,
  msaa: fino ? 4 : 0,
  fxaa: !fino,
});
/** Cuadros en los que se mira que la imagen no haya salido vacía o lavada. */
const REVISAR = [2, 4];

export function CineDePared({ fino, alFallar }: { fino: boolean; alFallar: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const get = useThree((s) => s.get);
  const invalidate = useThree((s) => s.invalidate);
  const [cadena, setCadena] = useState<Pipeline | null>(null);

  useEffect(() => {
    let hecha: Pipeline;
    try {
      if (!supportsPostFx(gl)) throw new Error("sin alto rango");
      const { camera, size } = get();
      hecha = createPipeline({
        gl,
        scene,
        camera,
        width: size.width,
        height: size.height,
        pixelRatio: gl.getPixelRatio(),
        config: configDe(fino),
        params: AJUSTES,
      });
    } catch {
      alFallar();
      return;
    }
    setCadena(hecha);
    invalidate();
    return () => {
      setCadena(null);
      hecha.dispose();
      invalidate();
    };
  }, [gl, scene, get, invalidate, fino, alFallar]);

  return cadena ? <Cuadro cadena={cadena} alFallar={alFallar} /> : null;
}

function Cuadro({ cadena, alFallar }: { cadena: Pipeline; alFallar: () => void }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const ritmo = useMemo(() => createGovernor(), []);
  const van = useRef(0);

  useEffect(() => {
    cadena.resize(size.width, size.height, gl.getPixelRatio());
    invalidate();
  }, [cadena, size.width, size.height, dpr, gl, invalidate]);

  // Con prioridad 1, React Three Fiber deja de dibujar por su cuenta: el cuadro lo hace la cadena.
  useFrame((estado, delta) => {
    try {
      cadena.render(delta, estado.camera);
    } catch {
      alFallar();
      return;
    }
    van.current++;
    if (REVISAR.includes(van.current) && frameProblem(gl)) {
      alFallar();
      return;
    }
    if (van.current < REVISAR.at(-1)!) invalidate();
    if (ritmo.push(delta * 1000) === "down") alFallar();
  }, 1);

  return null;
}

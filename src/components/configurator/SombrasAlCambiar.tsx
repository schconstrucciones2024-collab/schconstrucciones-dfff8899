import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { firmaDeSombras } from "./sombras";

/**
 * El mapa de sombras se dibuja solo cuando cambia algo que da sombra (la casa, los árboles, la hora) y no en cada cuadro: al girar
 * la cámara, la sombra es la misma. Así también la pueden mostrar los celulares y, en una compu, orbitar cuesta bastante menos.
 *
 * Se mira en `scene.onBeforeRender`, cuando las matrices ya están al día y todavía no se dibujaron las sombras, y solo en la primera
 * pasada de cada cuadro: las otras (oclusión ambiental) esconden el follaje y harían rehacer el mapa sin él.
 */
export function SombrasAlCambiar() {
  const gl = useThree((s) => s.gl),
    scene = useThree((s) => s.scene),
    cuadroNuevo = useRef(true);
  useFrame(() => {
    cuadroNuevo.current = true;
  });
  useEffect(() => {
    let firma = Number.NaN;
    const antes = scene.onBeforeRender;
    gl.shadowMap.autoUpdate = false;
    scene.onBeforeRender = () => {
      if (!cuadroNuevo.current) return;
      cuadroNuevo.current = false;
      const actual = firmaDeSombras(scene);
      if (actual === firma) return;
      firma = actual;
      gl.shadowMap.needsUpdate = true;
    };
    return () => {
      scene.onBeforeRender = antes;
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, scene]);
  return null;
}

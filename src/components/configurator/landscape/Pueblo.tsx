import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { LANDSCAPE_BUDGET } from "@/lib/landscape";
import { deUna } from "@/lib/tandas";
import { cieloUniforms } from "../cieloUniforms";
import { giroRad, useEscenarioVisto, useLandscapeLevel } from "./escenarioVisto";
import { despejeRocas, useDespeje } from "./Landscape";
import { patchHilos } from "./materials";
import { mallasDePueblo } from "./puebloGeometria";
import { proyectar } from "./sombraLejana";
import { cargarFotosDelPueblo, createPuebloMaterial, type FotosDelPueblo } from "./puebloMaterial";

/**
 * El pueblo de pescadores que rodea al entorno Punta del Diablo: casas, calles con sus postes, cercos y barcas (ver
 * `src/lib/pueblo.ts`). Es ambientación: casas inventadas con el tipo de las del lugar, que no son obras de SCH ni copian ninguna real.
 */

/** Los hilos no reciben luz: se pintan siempre mucho más oscuros que el cielo de la hora, que es contra lo que se ven. */
const oscuroContraElCielo: THREE.Object3D["onBeforeRender"] = (_r, _s, _c, _g, material) =>
  void (material as THREE.LineBasicMaterial).color
    .copy(cieloUniforms.horizon.value)
    .multiplyScalar(0.035);

const anotar = (m: THREE.Mesh | null) => (m ? proyectar(m) : undefined);

export function Pueblo() {
  const level = useLandscapeLevel(),
    { bioma, giro } = useEscenarioVisto(),
    fino = level !== "economico",
    chicas = LANDSCAPE_BUDGET[level].texture === 512,
    invalidate = useThree((s) => s.invalidate),
    { despejar } = useDespeje(),
    [fotos, setFotos] = useState<FotosDelPueblo | null>(null);
  useEffect(() => {
    let vive = true;
    cargarFotosDelPueblo(chicas)
      .then((f) => vive && setFotos(f))
      .catch((error: unknown) => console.warn("[paisaje] No se pudo cargar el pueblo.", error));
    return () => {
      vive = false;
    };
  }, [chicas]);
  const mallas = useMemo(() => deUna(mallasDePueblo(bioma, fino)), [bioma, fino]),
    material = useMemo(() => fotos && createPuebloMaterial(fotos, despejeRocas), [fotos]),
    hilo = useMemo(() => {
      const m = new THREE.LineBasicMaterial({
        transparent: true,
        opacity: 0.55,
        // sin profundidad: si no, el sombreado de contacto dibuja un halo alrededor de cada hilo
        depthWrite: false,
      });
      m.onBeforeCompile = (shader) => patchHilos(shader, despejeRocas);
      return m;
    }, []);
  useEffect(() => () => material?.dispose(), [material]);
  useEffect(() => () => hilo.dispose(), [hilo]);
  useEffect(() => invalidate(), [material, mallas, invalidate]);
  if (!material || !mallas) return null;
  return (
    <group rotation-y={giroRad(giro)}>
      {mallas.mallas.map((g, i) => (
        <mesh
          key={i}
          ref={anotar}
          geometry={g}
          material={material}
          receiveShadow
          raycast={() => null}
          onBeforeRender={despejar}
        />
      ))}
      <lineSegments
        geometry={mallas.hilos}
        material={hilo}
        raycast={() => null}
        onBeforeRender={oscuroContraElCielo}
      />
    </group>
  );
}

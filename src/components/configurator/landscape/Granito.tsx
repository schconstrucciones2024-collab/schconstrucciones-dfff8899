import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { LANDSCAPE_BUDGET } from "@/lib/landscape";
import { deUna } from "@/lib/tandas";
import { giroRad, useEscenarioVisto, useLandscapeLevel } from "./escenarioVisto";
import { mallasDeGranito } from "./granitoMalla";
import { despejeRocas } from "./Landscape";
import { loadPBRSet, type PBRSet } from "./materials";
import { createRocaMaterial } from "./rocaMaterial";
import { proyectar } from "./sombraLejana";

const anotar = (m: THREE.Mesh | null) => (m ? proyectar(m) : undefined);

/** El granito de la costa: lajas, lomos y afloramientos (ver `granitoMalla.ts`). Las bochas sueltas van en `Rocas.tsx`. */
export function Granito() {
  const level = useLandscapeLevel(),
    { bioma, giro } = useEscenarioVisto(),
    small = LANDSCAPE_BUDGET[level].texture === 512,
    simple = level === "economico",
    invalidate = useThree((s) => s.invalidate),
    [set, setSet] = useState<PBRSet | null>(null);
  useEffect(() => {
    let vive = true;
    loadPBRSet("granito", small, 8)
      .then((g) => vive && setSet(g))
      .catch((error: unknown) => console.warn("[paisaje] No se pudo cargar el granito.", error));
    return () => {
      vive = false;
    };
  }, [small]);
  const geometrias = useMemo(() => deUna(mallasDeGranito(bioma, level)), [bioma, level]);
  const material = useMemo(
    () =>
      set &&
      createRocaMaterial(set, despejeRocas, {
        mar: bioma.mar?.nivel ?? null,
        arena: new THREE.Color(0.5, 0.41, 0.29),
        simple,
        losa: true,
        pardo: true,
      }),
    [set, bioma, simple],
  );
  useEffect(() => () => material?.dispose(), [material]);
  useEffect(() => invalidate(), [material, invalidate]);
  if (!material) return null;
  return (
    <group rotation-y={giroRad(giro)}>
      {geometrias.map((g, i) => (
        <mesh
          key={i}
          ref={anotar}
          geometry={g}
          material={material}
          receiveShadow
          raycast={() => null}
        />
      ))}
    </group>
  );
}

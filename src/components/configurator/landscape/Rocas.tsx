import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { alPaisaje } from "@/config/escenarios";
import { LANDSCAPE_BUDGET } from "@/lib/landscape";
import { PIEDRAS, type Roca } from "@/lib/rocas";
import { useEntorno } from "@/store/useEntorno";
import {
  Instances,
  despejeRocas,
  giroRad,
  useDespeje,
  useEscenarioVisto,
  useLandscapeData,
  useLandscapeLevel,
  type Placed,
} from "./Landscape";
import { loadPBRSet, type PBRSet } from "./materials";
import { cargarRocas, type ModeloRoca } from "./rocasModelo";
import { createRocaMaterial } from "./rocaMaterial";
import { MACIZO } from "./sombraLejana";

/**
 * Las rocas de la costa: pocas piedras escaneadas, repetidas en muchos tamaños y giros, con menos detalle de lejos. Se descargan solo
 * con el entorno que las usa. La espuma que las rodea la dibuja `Mar.tsx`; el reparto y los choques están en `src/lib/rocas.ts`.
 */

/** Hasta qué distancia, en radios de la roca, se dibuja con todo el detalle. */
const DETALLE = { vista: 15, paseo: 11 } as const;
/** Cada cuántos metros que se camina se vuelve a decidir el detalle. */
const PASO = 6;

export function Rocas() {
  const level = useLandscapeLevel(),
    { escenario, bioma, giro } = useEscenarioVisto(),
    data = useLandscapeData(bioma, level),
    small = LANDSCAPE_BUDGET[level].texture === 512,
    simple = level === "economico",
    paseo = useEntorno((s) => s.paseo),
    invalidate = useThree((s) => s.invalidate);
  const [listo, setListo] = useState<{
    modelos: ModeloRoca[];
    granito: PBRSet;
    small: boolean;
  } | null>(null);
  useEffect(() => {
    let vive = true;
    Promise.all([cargarRocas(), loadPBRSet("granito", small, 8)])
      .then(([modelos, granito]) => vive && setListo({ modelos, granito, small }))
      .catch((error: unknown) => console.warn("[paisaje] No se pudieron cargar las rocas.", error));
    return () => {
      vive = false;
    };
  }, [small]);
  const material = useMemo(
    () =>
      listo && listo.small === small
        ? createRocaMaterial(listo.granito, despejeRocas, {
            mar: bioma.mar?.nivel ?? null,
            arena: new THREE.Color(0.5, 0.41, 0.29),
            simple,
            pardo: !!bioma.piedra,
          })
        : null,
    [listo, small, bioma, simple],
  );
  useEffect(() => () => material?.dispose(), [material]);

  const [centro, setCentro] = useState({ x: 0, z: 0 });
  useFrame(({ camera }) => {
    const p = paseo ? alPaisaje(camera.position.x, camera.position.z, giro) : { x: 0, z: 0 };
    if (Math.hypot(p.x - centro.x, p.z - centro.z) > (paseo ? PASO : 0)) setCentro(p);
  });
  /** Copias por piedra y nivel de detalle; las claves y el lugar reservado no cambian al caminar. */
  const grupos = useMemo(() => {
    const rocas = data?.rocas ?? [],
      k = (paseo ? DETALLE.paseo : DETALLE.vista) * (simple ? 0.5 : 1),
      out = PIEDRAS.flatMap((_, pieza) => {
        const suyas = rocas.filter((r) => r.pieza === pieza);
        return [0, 1].map((nivel) => ({
          pieza,
          nivel,
          capacidad: suyas.length,
          items: [] as Placed[],
        }));
      });
    for (const r of rocas) {
      const nivel = Math.hypot(r.x - centro.x, r.z - centro.z) < r.r * (k + 1) ? 0 : 1;
      out[r.pieza * 2 + nivel]?.items.push(copiaDe(r));
    }
    return out.filter((g) => g.capacidad > 0);
  }, [data, centro, paseo, simple]);
  useEffect(() => invalidate(), [material, grupos, invalidate]);
  const { despejar } = useDespeje();
  if (!listo || !material || !data) return null;
  return (
    <group rotation-y={giroRad(giro)}>
      {grupos.map((g) => (
        <Instances
          key={`${escenario.id}:${level}:${g.pieza}:${g.nivel}`}
          geometry={(listo.modelos[g.pieza] as ModeloRoca).niveles[g.nivel] as THREE.BufferGeometry}
          material={material}
          items={g.items}
          capacity={g.capacidad}
          tint={0.12}
          sink={0}
          receiveShadow
          lejana={bioma.sombraLejana && MACIZO}
          onBeforeRender={despejar}
        />
      ))}
    </group>
  );
}

const copiaDe = (r: Roca): Placed => ({
  x: r.x,
  y: r.y,
  z: r.z,
  rot: r.rot,
  scale: r.r,
  alto: r.alto,
  tint: r.tono,
});

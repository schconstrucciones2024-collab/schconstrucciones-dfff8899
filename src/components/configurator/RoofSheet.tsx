import { useMemo } from "react";
import * as THREE from "three";
import { CHAPA } from "@/config/roofMeshes";
import { pbrProps } from "./pbr";
import { medirPantalla, ribShading } from "./ribShading";
import { CHAPA_LOOK } from "./trimLooks";

const NO_AO = { noAO: true };
/** La sombra sale de un plano apenas por debajo de la chapa (m), adentro del espesor del techo: así la chapa no se mancha a sí misma. */
const BAJO_CHAPA = 0.09;

/**
 * Chapa de los techos. `sheet` tiene los nervios modelados; `flat`, los mismos faldones lisos, no se ve pero da la sombra y la
 * oclusión: los nervios son más finos que la resolución de esos cálculos y dejaban manchas sobre la chapa.
 */
export function RoofSheet({
  sheet,
  flat,
  map,
  across,
}: {
  sheet: THREE.BufferGeometry;
  flat: THREE.BufferGeometry;
  map: THREE.Texture;
  /** Eje que cruza los nervios. */
  across: "x" | "z";
}) {
  const ribs = useMemo(
    () => ribShading({ perfil: "trapezoidal", paso: CHAPA.paso, alto: CHAPA.alto }, across),
    [across],
  );
  return (
    <>
      <mesh geometry={sheet} receiveShadow userData={NO_AO} onBeforeRender={medirPantalla}>
        <meshStandardMaterial
          key={across}
          {...pbrProps(map)}
          map={map}
          {...CHAPA_LOOK}
          side={THREE.DoubleSide}
          {...ribs}
        />
      </mesh>
      <mesh geometry={flat}>
        <meshBasicMaterial colorWrite={false} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={flat} position-y={-BAJO_CHAPA} castShadow userData={NO_AO}>
        <meshBasicMaterial colorWrite={false} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}

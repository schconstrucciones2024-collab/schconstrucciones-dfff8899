import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { PARRILLERO_DIMS } from "@/config/parrillero";
import { BRASAS, CENIZA, COLOR_BRASAS, lenaAlFuego } from "./brasas";
import {
  geometriaBrasas,
  geometriaBrasero,
  geometriaCeniza,
  geometriaLena,
  geometriaParrilla,
  luzBrasas,
} from "./parrilleroUtileria";
import type { Boca } from "./parrilleroGeometria";
import { pbrKey, pbrProps } from "./pbr";
import { useMaterial } from "./useMaterial";

const LENA = lenaAlFuego(PARRILLERO_DIMS.alturaMesada + PARRILLERO_DIMS.pisoHogar);

/**
 * Parrilla, brasero con brasas y leña, solo para ilustrar el uso del hogar: no están incluidos en lo que se cotiza y no cambian el
 * diseño ni el precio. Se dibujan únicamente si la persona los activa, así que hasta entonces no se descarga su textura.
 */
export function ParrilleroUtileria({ boca }: { boca: Boca }) {
  const g = useMemo(
      () => ({
        parrilla: geometriaParrilla(boca),
        brasero: geometriaBrasero(boca),
        lena: geometriaLena(boca),
        brasas: geometriaBrasas(boca),
        ceniza: geometriaCeniza(boca),
      }),
      [boca],
    ),
    lena = useMaterial("lena"),
    arriba = useMemo(() => new THREE.Object3D(), []),
    [x, y, z] = luzBrasas(boca);
  useEffect(
    () => () => {
      for (const x of Object.values(g)) x.dispose();
    },
    [g],
  );
  return (
    <group name="parrillero-utileria">
      <mesh geometry={g.parrilla} castShadow receiveShadow>
        <meshStandardMaterial color="#2c2a28" metalness={0.75} roughness={0.5} />
      </mesh>
      <mesh geometry={g.brasero} castShadow receiveShadow>
        <meshStandardMaterial color="#2a2624" metalness={0.6} roughness={0.68} />
      </mesh>
      <mesh geometry={g.lena} castShadow receiveShadow>
        <meshStandardMaterial
          key={pbrKey(lena)}
          {...pbrProps(lena)}
          {...LENA}
          map={lena}
          vertexColors
          roughness={1}
          aoMapIntensity={0.5}
        />
      </mesh>
      <mesh geometry={g.ceniza} receiveShadow>
        <meshStandardMaterial
          {...CENIZA}
          color="#a9a49b"
          roughness={1}
          side={THREE.DoubleSide}
          vertexColors
          transparent
          depthWrite={false}
        />
      </mesh>
      <mesh geometry={g.brasas} receiveShadow>
        <meshStandardMaterial {...BRASAS} roughness={1} />
      </mesh>
      {/* El resplandor sale de las brasas hacia arriba: llega al refractario y a la parrilla, y no a la leña de abajo de la losa. No arma
          sombras, para no sumar otro mapa por cuadro. */}
      <primitive object={arriba} position={[x, y + 1, z]} />
      <spotLight
        target={arriba}
        position={[x, y, z]}
        color={COLOR_BRASAS}
        intensity={0.7}
        distance={1.8}
        decay={2}
        angle={1.45}
        penumbra={0.5}
      />
    </group>
  );
}

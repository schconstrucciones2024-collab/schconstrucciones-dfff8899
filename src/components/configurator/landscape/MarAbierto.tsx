import { useEffect, useMemo } from "react";
import { useThree } from "@react-three/fiber";
import type { Escenario } from "@/config/escenarios";
import { deUna } from "@/lib/tandas";
import { giroRad, useEscenarioVisto, useLandscapeLevel } from "./escenarioVisto";
import { createMarAbierto, texturaDeAgua, texturaDePie } from "./marAbiertoMaterial";
import { armarMarAbierto } from "./marArmado";
import { useOleaje } from "./useOleaje";

/** Mar de los entornos con oleaje propio (`bioma.mar.oleaje`): olas que se curvan con la costa, rompen y suben por la arena. */
export function MarAbierto({
  animado,
  colores,
}: {
  animado: boolean;
  colores: NonNullable<Escenario["mar"]>;
}) {
  const { bioma, giro } = useEscenarioVisto(),
    level = useLandscapeLevel(),
    invalidate = useThree((s) => s.invalidate),
    armado = useMemo(() => deUna(armarMarAbierto(bioma, level)), [bioma, level]),
    { material, uniforms, soltar } = useMemo(() => {
      const agua = texturaDeAgua(armado.agua, armado.lado),
        pie = texturaDePie(armado.pie),
        mar = createMarAbierto(colores, agua, pie, armado.pie, level === "economico");
      return {
        ...mar,
        soltar: () => {
          agua.dispose();
          pie.dispose();
          mar.material.dispose();
        },
      };
    }, [armado, colores, level]);
  useEffect(() => soltar, [soltar]);
  // `vector * matriz` en GLSL es la transpuesta: con el giro inverso acá, la normal pasa del paisaje al mundo.
  useEffect(() => {
    uniforms.uMarGiro.value.makeRotationY(-giroRad(giro));
    invalidate();
  }, [uniforms, giro, invalidate]);
  useOleaje(animado, uniforms.uTiempo);
  return (
    <mesh
      geometry={armado.malla}
      material={material}
      rotation-y={giroRad(giro)}
      renderOrder={-0.5}
      raycast={() => null}
    />
  );
}

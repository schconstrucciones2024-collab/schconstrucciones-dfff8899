import { useEffect, useMemo, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { bounds, inside, type Point } from "@/config/geometry";
import { linealDe } from "@/lib/cieloDeLaHora";
import { LIVIANO, type Detalle } from "@/lib/volumenDeLuz";
import { FLOOR_STEP, floorBase, useConfigurator } from "@/store/useConfigurator";
import { sceneGlow, skyClock, useEntorno } from "@/store/useEntorno";
import { cieloPuesto, tinteDelCielo } from "../cieloUniforms";
import { lamparasDeLaCasa } from "../lampara";
import { CuentaDeLuz } from "./cuentaDeLuz";
import { ojo, type Mirada } from "./ojo";

/** Cuánto detalle lleva la cuenta de la luz en una compu y en un equipo limitado, y cuántas casas se recuerdan. */
const EN_COMPU: Detalle & { casas: number } = { paso: 0.25, rayos: 112, puntos: 220_000, casas: 3 };
const EN_CELULAR: Detalle & { casas: number } = { ...LIVIANO, casas: 2 };

/** Puntos repartidos por los ambientes, a la altura `y`: por su luz se regula la exposición de las vistas sin techo. */
function puntosDeAmbiente(contour: Point[], y: number, lado = 6): number[] {
  const b = bounds(contour),
    out: number[] = [];
  for (let i = 0; i < lado; i++)
    for (let k = 0; k < lado; k++) {
      const x = b.minX + ((i + 0.5) / lado) * (b.maxX - b.minX),
        z = b.minZ + ((k + 0.5) / lado) * (b.maxZ - b.minZ);
      if (inside({ x, z }, contour)) out.push(x, y, z);
    }
  return out;
}

/**
 * Luz ambiente de la casa: la que entra por las ventanas, la que rebota en paredes, pisos y suelo, y la penumbra de aleros y galerías. La
 * cuenta está en `lib/volumenDeLuz.ts` y cómo la usan los materiales, en `sombreado.ts`.
 * `ground`: color sRGB del suelo que rodea a la casa. `mirada`: desde dónde se ve la casa (ver `ojo.ts`); adentro y de arriba se la muestra sin
 * techo. `active`: el visor está a la vista.
 */
export function LuzDeLaCasa({
  ground,
  mirada,
  low,
  active,
}: {
  ground: string;
  mirada: Mirada;
  low: boolean;
  active: boolean;
}) {
  const interior = mirada !== "caminando",
    scene = useThree((s) => s.scene),
    invalidate = useThree((s) => s.invalidate),
    c = useConfigurator((s) => s.config),
    planta = useConfigurator((s) => s.activeFloor),
    nubes = useEntorno((s) => s.clouds),
    [error, setError] = useState<unknown>(null);
  if (error) throw error instanceof Error ? error : new Error(String(error));
  const cuenta = useMemo(
    () => new CuentaDeLuz(scene, low ? EN_CELULAR : EN_COMPU, invalidate, setError),
    [scene, low, invalidate],
  );
  useEffect(
    () => () => {
      cuenta.soltar();
      ojo.factor = 1;
    },
    [cuenta],
  );
  useEffect(() => cuenta.activar(active), [cuenta, active]);
  const suelo = useMemo(() => linealDe(ground), [ground]),
    base = floorBase(c),
    // en las vistas sin techo, las plantas de más arriba no se dibujan
    hasta = interior ? planta : c.floors - 1,
    luces = useMemo(() => {
      const lamparas = lamparasDeLaCasa(c, hasta);
      return {
        clave: [
          ground,
          ...lamparas.flatMap((l) => [...l.en, l.color[0]].map((v) => v.toFixed(2))),
        ].join(),
        lamparas,
        suelo,
      };
    }, [c, hasta, ground, suelo]),
    ambientes = useMemo(
      () => (interior ? puntosDeAmbiente(c.contour, base + planta * FLOOR_STEP + 1.3) : null),
      [interior, c.contour, base, planta],
    );
  useFrame((state, delta) => {
    const cielo = cieloPuesto.valor,
      dt = Math.min(delta, 0.1);
    if (!cielo) return;
    cuenta.apoyar(base, c.floors);
    cuenta.alumbrar({
      clave: [skyClock.hour.toFixed(3), nubes, ground, interior, c.rotation].join("|"),
      cielo,
      nubes,
      suelo,
      tinte: tinteDelCielo(interior),
    });
    cuenta.prender(luces, sceneGlow.level);
    const sigue = cuenta.cuadro(dt, interior);
    const luz = ambientes
      ? cuenta.deLosAmbientes(ambientes)
      : cuenta.comparada(state.camera.position);
    if (ojo.mirar(luz, dt, mirada) || sigue) invalidate();
  });
  return <primitive object={cuenta.sonda as unknown as THREE.Object3D} dispose={null} />;
}

import { useEffect, useMemo } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import type * as THREE from "three";
import {
  PARRILLERO_DIMS as DIM,
  type ParrilleroFinish,
  type ParrilleroSide,
} from "@/config/parrillero";
import { parrilleroLayout } from "@/config/parrilleroLayout";
import { boxesGeometry } from "./deckMeshes";
import {
  geometriaBase,
  geometriaCama,
  geometriaCamara,
  geometriaCupertina,
  geometriaDintel,
  geometriaLadrillo,
  geometriaLosa,
  geometriaMortero,
  geometriaRefractario,
  geometriaRespaldo,
  geometriaRevoque,
  geometriaTapa,
} from "./parrilleroGeometria";
import { geometriaBacha, geometriaDesague, geometriaGrifo } from "./parrilleroGriferia";
import { cargarTexturas, crearMateriales } from "./parrilleroMateriales";
import { ParrilleroUtileria } from "./ParrilleroUtileria";

/** Controladores del puntero que el visor le pasa para poder seleccionarlo y arrastrarlo. */
export type ParrilleroPointerHandlers = {
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerMove?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerUp?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerCancel?: () => void;
  onLostPointerCapture?: () => void;
  onContextMenu?: (e: ThreeEvent<MouseEvent>) => void;
};

export type ParrilleroModelProps = {
  side: ParrilleroSide;
  finish: ParrilleroFinish;
  /** Mesada con bacha y grifería. */
  sink: boolean;
  /** El lugar no alcanza: se marca la huella en rojo para que se vea dónde chocaría. */
  invalid?: boolean;
  /** Está seleccionado en el visor: se marca la huella para que se vea que se puede mover y girar. */
  selected?: boolean;
  /** Cuánto sube la base desde el terreno (m) cuando un deck rodea al parrillero; 0 si nace del terreno a la vista. */
  lift?: number;
  /** Muestra la parrilla, el brasero y la leña ilustrativos (no forman parte de lo cotizado). */
  utileria?: boolean;
  /** Seleccionar y arrastrar. */
  handlers?: ParrilleroPointerHandlers;
};

/** Materiales compartidos por todas las piezas: se crean una vez, toman sus texturas al llegar y se liberan al desmontar. */
function useMateriales() {
  const invalidate = useThree((s) => s.invalidate),
    mats = useMemo(() => crearMateriales(), []);
  useEffect(
    () => cargarTexturas(mats, window.matchMedia("(max-width:767px)").matches, () => invalidate()),
    [mats, invalidate],
  );
  useEffect(
    () => () => {
      for (const m of Object.values(mats)) m.dispose();
    },
    [mats],
  );
  return mats;
}

type PiezaProps = {
  name: string;
  material: THREE.Material;
  geometria: () => THREE.BufferGeometry | null;
  deps: readonly unknown[];
  sombra?: boolean;
};
/** Una pieza: su geometría se arma cuando cambia algo de lo que depende y se libera al reemplazarla o desmontar. */
function Pieza({ name, material, geometria, deps, sombra = true }: PiezaProps) {
  // El nombre va entre las dependencias: al cambiar de terminación React reusa el componente para otra pieza.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `deps` nombra exactamente lo que cambia la forma
  const geometry = useMemo(geometria, [name, ...deps]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh name={name} geometry={geometry} material={material} castShadow={sombra} receiveShadow />
  );
}

/**
 * Parrillero de mampostería en 3D, dibujado alrededor del CENTRO de su huella (x a lo largo de la profundidad, z a lo largo de
 * los 3 m): quien lo usa lo ubica, lo mueve y lo gira como un solo objeto (ver `ParrilleroScene` en House.tsx).
 * Nace del terreno (y = 0): el deck se adapta a él, nunca al revés; si el deck lo rodea, la base se alarga hacia arriba (`lift`)
 * para que la mesada quede a 0,90 m sobre el deck. Las medidas y el volumen son los de `parrilleroLayout` y no dependen de la
 * terminación: el ladrillo visto se arma pieza por pieza (`parrilleroAparejo`) y el revoque es el mismo cuerpo, liso.
 */
export function ParrilleroModel({
  side,
  finish,
  sink,
  invalid = false,
  selected = false,
  lift = 0,
  utileria = false,
  handlers,
}: ParrilleroModelProps) {
  const layout = useMemo(() => parrilleroLayout(side, sink, lift), [side, sink, lift]),
    boca = layout.mouth,
    m = useMateriales(),
    visto = finish === "ladrillo";
  return (
    <group name="parrillero" {...handlers}>
      <group position={[0, 0, -DIM.anchoTotal / 2]}>
        <Pieza
          name="parrillero-base"
          material={visto ? m.base : m.revoque}
          geometria={() => geometriaBase(boca, lift)}
          deps={[boca, lift]}
        />
        {/* Con un deck alrededor, el piso de hormigón de los nichos queda a la altura del piso del deck. */}
        <Pieza
          name="parrillero-piso-nichos"
          material={m.piso}
          geometria={() => boxesGeometry(layout.base.floor)}
          deps={[layout]}
        />
        <group position={[0, lift, 0]}>
          <Pieza
            name="parrillero-losa"
            material={m.losa}
            geometria={() => geometriaLosa(boca, sink)}
            deps={[boca, sink]}
          />
          <Pieza
            name="parrillero-mesada"
            material={m.losa}
            geometria={() => geometriaRespaldo(boca)}
            deps={[boca]}
          />
          {visto ? (
            <>
              <Pieza
                name="parrillero-mortero"
                material={m.mortero}
                geometria={() => geometriaMortero(boca)}
                deps={[boca]}
              />
              {/* La sombra la da el mortero, 6 mm más adentro: los ladrillos no la duplican. */}
              <Pieza
                name="parrillero-ladrillos"
                material={m.ladrillo}
                geometria={() => geometriaLadrillo(boca)}
                deps={[boca]}
                sombra={false}
              />
              <Pieza
                name="parrillero-dintel"
                material={m.acero}
                geometria={() => geometriaDintel(boca)}
                deps={[boca]}
                sombra={false}
              />
            </>
          ) : (
            <>
              <Pieza
                name="parrillero-cuerpo"
                material={m.revoque}
                geometria={() => geometriaRevoque(boca)}
                deps={[boca]}
              />
              <Pieza
                name="parrillero-cupertina"
                material={m.losa}
                geometria={() => geometriaCupertina(boca)}
                deps={[boca]}
              />
            </>
          )}
          <Pieza
            name="parrillero-cama"
            material={m.cama}
            geometria={() => geometriaCama(boca)}
            deps={[boca]}
            sombra={false}
          />
          <Pieza
            name="parrillero-refractario"
            material={m.refractario}
            geometria={() => geometriaRefractario(boca)}
            deps={[boca]}
            sombra={false}
          />
          <Pieza
            name="parrillero-camara"
            material={m.camara}
            geometria={() => geometriaCamara(boca)}
            deps={[boca]}
            sombra={false}
          />
          <Pieza
            name="parrillero-tapa"
            material={m.losa}
            geometria={() => geometriaTapa(boca)}
            deps={[boca]}
          />
          {sink && (
            <>
              <Pieza
                name="parrillero-bacha"
                material={m.bacha}
                geometria={() => geometriaBacha(boca)}
                deps={[boca]}
                sombra={false}
              />
              <Pieza
                name="parrillero-desague"
                material={m.desague}
                geometria={() => geometriaDesague(boca)}
                deps={[boca]}
                sombra={false}
              />
              <Pieza
                name="parrillero-griferia"
                material={m.inox}
                geometria={() => geometriaGrifo(boca)}
                deps={[boca]}
              />
            </>
          )}
          {utileria && <ParrilleroUtileria boca={boca} />}
        </group>
      </group>
      {(invalid || selected) && (
        <mesh position={[0, 0.03, 0]} rotation-x={-Math.PI / 2} renderOrder={2}>
          <planeGeometry args={[DIM.profundidad + 0.3, DIM.anchoTotal + 0.3]} />
          <meshBasicMaterial
            color={invalid ? "#d93b2f" : "#e3c27a"}
            transparent
            opacity={invalid ? 0.4 : 0.35}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}

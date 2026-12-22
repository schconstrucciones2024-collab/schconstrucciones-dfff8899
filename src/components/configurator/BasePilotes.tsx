import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { basePilotes, PILOTES, tirantesPiso, type Base } from "@/config/pilotes";
import type { Point } from "@/config/geometry";
import { sceneGlow } from "@/store/useEntorno";
import {
  LAMPARA_ALTO,
  centroDeLaPlanta,
  crearSombraDelPiso,
  pbrSinLampara,
  sombraDelPisoGeometry,
} from "./lampara";
import {
  maderasGeometry,
  mineralGeometry,
  rollizosGeometry,
  unir,
  type Caja,
} from "./maderaMeshes";
import { pbrKey } from "./pbr";
import { useMaterial } from "./useMaterial";

/** Alto de las vigas para una base de esta altura: en una base muy baja dejan a la vista al menos la mitad del pilote. */
export const altoViga = (top: number) => Math.min(PILOTES.viga.alto, top / 2);

const enBase = (along: Base["along"], u: number, y: number, v: number): [number, number, number] =>
  along === "x" ? [u, y, v] : [v, y, u];

/** Las dos tablas de cada viga, a `separa` del eje. Los empalmes caen sobre un pilote y nunca en las dos tablas a la vez. */
export function vigasMadera({ along, vigas }: Base, top: number, separa: number): Caja[] {
  const { ancho } = PILOTES.viga,
    alto = altoViga(top),
    out: Caja[] = [];
  for (const { a, b, apoyos } of vigas) {
    const [u0, v] = along === "x" ? [a.x, a.z] : [a.z, a.x],
      largo = Math.hypot(b.x - a.x, b.z - a.z);
    for (const lado of [0, 1]) {
      const cortes = [
        0,
        ...apoyos.filter((_, i) => i > 0 && i < apoyos.length - 1 && i % 2 !== lado),
        largo,
      ];
      for (let i = 1; i < cortes.length; i++) {
        const from = cortes[i - 1]! + (i > 1 ? 0.0015 : 0),
          to = cortes[i]! - (i < cortes.length - 1 ? 0.0015 : 0);
        out.push({
          size: enBase(along, to - from, alto, ancho),
          pos: enBase(
            along,
            u0 + (from + to) / 2,
            top - alto / 2,
            v + (lado ? 1 : -1) * (separa + ancho / 2),
          ),
          bevel: 0.003,
        });
      }
    }
  }
  return out;
}

const LADO_HORMIGON = 0.22;

/**
 * Base de la casa sobre pilotes: rollizos de madera curada (o pilotes de hormigón) repartidos según la planta, con las vigas que
 * unen los pilotes y sostienen el piso. En madera, la viga son dos tablas que abrazan la cabeza rebajada de cada palo.
 */
export function BasePilotes({
  contour,
  top,
  foundation,
  woodframe,
}: {
  contour: Point[];
  top: number;
  foundation: "madera" | "hormigon";
  woodframe: boolean;
}) {
  const base = useMemo(() => basePilotes(contour), [contour]);
  return (
    <group name="base-pilotes">
      {foundation === "madera" ? (
        <Rollizos base={base} top={top} />
      ) : (
        <Hormigon base={base} top={top} woodframe={woodframe} />
      )}
      {woodframe && <Tirantes base={base} contour={contour} top={top} />}
      <SombraDelPiso contour={contour} top={top} />
    </group>
  );
}

/** De noche, con las luces prendidas, el piso tapa la lámpara: debajo de la casa queda oscuro y la luz cae más allá de los muros. */
function SombraDelPiso({ contour, top }: { contour: Point[]; top: number }) {
  const mesh = useRef<THREE.Mesh>(null),
    geometry = useMemo(() => sombraDelPisoGeometry(contour, top), [contour, top]),
    material = useMemo(crearSombraDelPiso, []),
    pie = useMemo(() => centroDeLaPlanta(contour), [contour]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    if (!mesh.current) return;
    mesh.current.visible = sceneGlow.level > 0.01;
    material.uniforms["nivel"]!.value = sceneGlow.level;
    material.uniforms["alto"]!.value = top + LAMPARA_ALTO;
  });
  return (
    <mesh
      ref={mesh}
      geometry={geometry}
      material={material}
      position={[pie.x, 0.012, pie.z]}
      visible={false}
      raycast={() => null}
      userData={SIN_OCLUSION}
    />
  );
}
const SIN_OCLUSION = { noAO: true };

/** Entramado del piso: tirantes de canto sobre las vigas, con las tablas del piso apoyadas arriba (se ven desde abajo de la casa). */
function Tirantes({ base, contour, top }: { base: Base; contour: Point[]; top: number }) {
  const cajas = useMemo(() => {
    const { alto, ancho } = PILOTES.tirante;
    return tirantesPiso(contour, base).map(({ a, b }): Caja => {
      const largo = Math.hypot(b.x - a.x, b.z - a.z) - 0.003,
        // cruzan las vigas: su largo va en el otro sentido
        size: [number, number, number] =
          base.along === "x" ? [ancho, alto, largo] : [largo, alto, ancho];
      return { size, pos: [(a.x + b.x) / 2, top + alto / 2, (a.z + b.z) / 2] };
    });
  }, [base, contour, top]);
  return <Maderas cajas={cajas} />;
}

function Rollizos({ base, top }: { base: Base; top: number }) {
  const low = useMemo(() => window.matchMedia("(max-width:767px)").matches, []),
    geometry = useMemo(
      () =>
        rollizosGeometry(
          base.pilotes.map((p) => ({
            ...p,
            top,
            bottom: -PILOTES.enterrado,
            radio: PILOTES.radio,
            radioBase: PILOTES.radioBase,
            espiga: { alto: altoViga(top), ancho: PILOTES.espiga, eje: base.along },
          })),
          low ? 14 : 24,
        ),
      [base, top, low],
    ),
    map = useMaterial("rollizo");
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return (
    <group name="pilotes">
      {geometry && (
        <mesh geometry={geometry} castShadow receiveShadow>
          <meshStandardMaterial
            key={pbrKey(map)}
            {...pbrSinLampara(map)}
            map={map}
            vertexColors
            roughness={1}
          />
        </mesh>
      )}
      <Vigas base={base} top={top} separa={PILOTES.espiga / 2} />
    </group>
  );
}

function Vigas({ base, top, separa }: { base: Base; top: number; separa: number }) {
  return <Maderas cajas={useMemo(() => vigasMadera(base, top, separa), [base, top, separa])} />;
}

/** Piezas aserradas de madera curada. */
function Maderas({ cajas }: { cajas: Caja[] }) {
  const geometry = useMemo(() => maderasGeometry(cajas), [cajas]),
    map = useMaterial("tablaPino");
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial
        key={pbrKey(map)}
        {...pbrSinLampara(map)}
        map={map}
        vertexColors
        color={MADERA_CURADA}
        roughness={1}
      />
    </mesh>
  );
}
/** Tinte de la madera curada: el pino de la textura, apenas verdoso y más apagado. */
export const MADERA_CURADA = "#cbd6da";

function Hormigon({ base, top, woodframe }: { base: Base; top: number; woodframe: boolean }) {
  const map = useMaterial("hormigon"),
    alto = altoViga(top),
    geometry = useMemo(() => {
      const cajas: Caja[] = base.pilotes.map((p) => ({
        size: [LADO_HORMIGON, top - alto + PILOTES.enterrado, LADO_HORMIGON],
        pos: [p.x, (top - alto - PILOTES.enterrado) / 2, p.z],
        bevel: 0.012,
      }));
      // Bajo muros de mampostería la viga también es de hormigón.
      if (!woodframe)
        for (const { a, b } of base.vigas) {
          const largo = Math.hypot(b.x - a.x, b.z - a.z);
          cajas.push({
            size: enBase(base.along, largo, alto, 0.2),
            pos: [(a.x + b.x) / 2, top - alto / 2, (a.z + b.z) / 2],
            bevel: 0.01,
          });
        }
      return unir(cajas.map((k) => mineralGeometry(k)));
    }, [base, top, alto, woodframe]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return (
    <group name="pilotes">
      {geometry && (
        <mesh geometry={geometry} castShadow receiveShadow>
          <meshStandardMaterial key={pbrKey(map)} {...pbrSinLampara(map)} map={map} roughness={1} />
        </mesh>
      )}
      {woodframe && <Vigas base={base} top={top} separa={0} />}
    </group>
  );
}

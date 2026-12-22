import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Counter, FixtureKind, Point, Stair, stairGeometry } from "@/config/geometry";
import type { ScenePalette } from "./House";
import { cajasBaranda, cajasEscalera } from "./escaleraGeometria";
import { maderasGeometry, mineralGeometry, unir, type Caja } from "./maderaMeshes";
import {
  cajasCama,
  cajasMesada,
  geometriaCama,
  geometriaDucha,
  geometriaInodoro,
  geometriaLavatorio,
  geometriaPileta,
  piletaDe,
} from "./mueblesGeometria";
import { grifoSuelto } from "./parrilleroGriferia";
import { pbrKey, pbrProps } from "./pbr";
import { useMaterial } from "./useMaterial";

/** Lo que va adentro de la casa: mesadas, artefactos, cama, escaleras y barandas. Las formas están en mueblesGeometria.ts y escaleraGeometria.ts. */

/** Libera las geometrías cuando cambian o al salir. */
function useGeometrias<T extends Record<string, THREE.BufferGeometry | null>>(
  armar: () => T,
  deps: unknown[],
): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- las dependencias las da quien lo usa
  const gs = useMemo(armar, deps);
  useEffect(() => () => Object.values(gs).forEach((g) => g?.dispose()), [gs]);
  return gs;
}

/** Tono del pino cepillado de adentro (la foto de la textura es de una madera más vieja y rojiza). */
const PINO = "#e4dac9";

/** Piezas de pino en una sola malla: cada una con su tabla y su veta. */
export function Tablas({ cajas, color = PINO }: { cajas: Caja[]; color?: string }) {
  const { g } = useGeometrias(() => ({ g: maderasGeometry(cajas) }), [cajas]),
    map = useMaterial("tablaPino");
  if (!g) return null;
  return (
    <mesh geometry={g} castShadow receiveShadow>
      <meshStandardMaterial
        key={pbrKey(map)}
        {...pbrProps(map)}
        map={map}
        vertexColors
        color={color}
        roughness={0.9}
      />
    </mesh>
  );
}

/** Piezas lisas (cerámica, hormigón o yeso) en una sola malla. */
function Lisas({
  cajas,
  map,
  corrido = 1,
}: {
  cajas: Caja[];
  map: THREE.Texture;
  corrido?: number;
}) {
  const { g } = useGeometrias(
    () => ({ g: unir(cajas.map((c) => mineralGeometry(c, corrido))) }),
    [cajas, corrido],
  );
  if (!g) return null;
  return (
    <mesh geometry={g} castShadow receiveShadow>
      <meshStandardMaterial key={pbrKey(map)} {...pbrProps(map)} map={map} roughness={1} />
    </mesh>
  );
}
function DeHormigon({ cajas }: { cajas: Caja[] }) {
  return <Lisas cajas={cajas} map={useMaterial("hormigon")} />;
}
function DeYeso({ cajas }: { cajas: Caja[] }) {
  return <Lisas cajas={cajas} map={useMaterial("drywall")} corrido={0} />;
}
/** Piezas de hierro pintado. */
function Hierro({ cajas, color }: { cajas: Caja[]; color: string }) {
  const { g } = useGeometrias(
    () => ({ g: unir(cajas.map((c) => mineralGeometry(c, 0))) }),
    [cajas],
  );
  if (!g) return null;
  return (
    <mesh geometry={g} castShadow receiveShadow>
      <meshStandardMaterial color={color} metalness={0.55} roughness={0.45} />
    </mesh>
  );
}

const Loza = () => <meshStandardMaterial color="#f4f4f1" roughness={0.16} envMapIntensity={1.1} />;
const Acero = () => (
  <meshStandardMaterial color="#c4c8cb" metalness={1} roughness={0.28} side={THREE.DoubleSide} />
);
const Cromado = () => <meshStandardMaterial color="#d5d8da" metalness={1} roughness={0.14} />;
const Tela = ({ color }: { color: string }) => (
  <meshStandardMaterial color={color} roughness={1} metalness={0} />
);

/** Mesada de cocina (con bacha embutida) o de baño (con lavatorio de apoyo). */
export function MesadaModelo({ counter: v }: { counter: Counter }) {
  const { length, depth, height, kind, material, shape } = v,
    { cuerpo, tapa } = useMemo(
      () => cajasMesada({ length, depth, height, kind, material, shape }),
      [length, depth, height, kind, material, shape],
    ),
    Piezas = material === "pino" ? Tablas : DeYeso;
  const { bacha, grifo } = useGeometrias(() => {
    const p = piletaDe({ length, depth }),
      cocina = kind === "cocina",
      g = grifoSuelto(cocina ? 1 : 1.12);
    if (cocina) g.translate(p.x, height, Math.max(p.z - p.d / 2 - 0.045, -depth / 2 + 0.035));
    else g.translate(0, height, -depth / 2 + 0.05);
    return {
      bacha: cocina
        ? geometriaPileta(p.w, p.d, p.x, height, p.z)
        : geometriaLavatorio(Math.min(0.44, length * 0.8), Math.min(0.34, depth * 0.74), height),
      grifo: g,
    };
  }, [length, depth, height, kind]);
  return (
    <>
      <Piezas cajas={cuerpo} />
      <Piezas cajas={tapa} />
      <mesh
        geometry={bacha}
        castShadow={kind !== "cocina"}
        receiveShadow
        position-z={kind === "cocina" ? 0 : 0.03}
      >
        {kind === "cocina" ? <Acero /> : <Loza />}
      </mesh>
      <mesh geometry={grifo} castShadow>
        <Cromado />
      </mesh>
    </>
  );
}

/** Inodoro, ducha o cama. */
export function ArtefactoModelo({ kind, palette }: { kind: FixtureKind; palette: ScenePalette }) {
  if (kind === "wc") return <Inodoro />;
  if (kind === "ducha") return <Ducha palette={palette} />;
  return <Cama palette={palette} />;
}
function Inodoro() {
  const { loza, metal } = useGeometrias(geometriaInodoro, []);
  return (
    <>
      <mesh geometry={loza} castShadow receiveShadow>
        <Loza />
      </mesh>
      <mesh geometry={metal}>
        <Cromado />
      </mesh>
    </>
  );
}
function Ducha({ palette }: { palette: ScenePalette }) {
  const { plato, metal, perfiles, vidrio } = useGeometrias(geometriaDucha, []);
  return (
    <>
      <mesh geometry={plato} receiveShadow>
        <Loza />
      </mesh>
      <mesh geometry={metal} castShadow>
        <Cromado />
      </mesh>
      <mesh geometry={perfiles} castShadow>
        <meshStandardMaterial color={palette.trim} metalness={0.7} roughness={0.35} />
      </mesh>
      <mesh geometry={vidrio} renderOrder={1}>
        <meshStandardMaterial
          color={palette.glass}
          transparent
          opacity={0.22}
          roughness={0.04}
          metalness={0}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}
function Cama({ palette }: { palette: ScenePalette }) {
  const { blanco, acolchado } = useGeometrias(geometriaCama, []);
  return (
    <>
      <Tablas cajas={cajasCama} />
      <mesh geometry={blanco} castShadow receiveShadow>
        <Tela color="#efece5" />
      </mesh>
      <mesh geometry={acolchado} castShadow receiveShadow>
        <Tela color={palette.fabric} />
      </mesh>
    </>
  );
}

/** Escalera: de madera, o revestida con el piso de la casa (`piso`), con zancas de hormigón y baranda de hierro. */
export function EscaleraModelo({
  stair: s,
  g,
  piso,
  madera,
  palette,
}: {
  stair: Stair;
  g: ReturnType<typeof stairGeometry>;
  piso: THREE.Texture;
  madera: boolean;
  palette: ScenePalette;
}) {
  const { type, width, closed, rail, exterior, reverse } = s,
    p = useMemo(
      () => cajasEscalera({ type, width, closed, rail, exterior, reverse }, g, madera),
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `g` se arma en cada cuadro: cuenta lo que la define, no la posición
      [type, width, closed, rail, exterior, reverse, madera, g.count, g.rise, g.tread, g.first],
    );
  return (
    <>
      {madera ? <Tablas cajas={p.peldanos} /> : <Lisas cajas={p.peldanos} map={piso} />}
      {madera ? <Tablas cajas={p.estructura} /> : <DeHormigon cajas={p.estructura} />}
      {madera ? <Tablas cajas={p.baranda} /> : <Hierro cajas={p.baranda} color={palette.trim} />}
      {p.columna && (
        <mesh position={[p.columna.x, p.columna.alto / 2, p.columna.z]} castShadow receiveShadow>
          <cylinderGeometry args={[0.057, 0.057, p.columna.alto, 24]} />
          <meshStandardMaterial color={palette.trim} metalness={0.55} roughness={0.45} />
        </mesh>
      )}
    </>
  );
}

/** Tramos rectos de baranda (alrededor del hueco de una escalera). */
export function BarandaModelo({
  tramos,
  madera,
  palette,
}: {
  tramos: [Point, Point][];
  madera: boolean;
  palette: ScenePalette;
}) {
  const cajas = useMemo(
    () => tramos.flatMap(([a, b]) => cajasBaranda(a, b, madera)),
    [tramos, madera],
  );
  if (!cajas.length) return null;
  return madera ? <Tablas cajas={cajas} /> : <Hierro cajas={cajas} color={palette.trim} />;
}

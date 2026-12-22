import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ENVELOPE, buildEnvelope, type FloorGap, type PartStyle } from "@/config/envelope";
import { GEOMETRY, distance } from "@/config/geometry";
import { OPENINGS_CATALOG } from "@/config/openingsCatalog";
import { exteriorThickness } from "@/config/systems";
import {
  FLOOR_STEP,
  TOP_WALL_HEIGHT,
  floorBase,
  foundationHeight,
  resolveWall,
  type HouseConfig,
} from "@/store/useConfigurator";
import { SIN_LAMPARA, pbrSinLampara } from "./lampara";
import { pbrKey } from "./pbr";
import { exteriorProps, lookProps, type SurfaceLook } from "./paintLooks3d";
import { RoofSheet } from "./RoofSheet";
import { TRIM_COLOR, ZINGUERIA_LOOK } from "./trimLooks";

export type EnvelopeMaps = { concrete: THREE.Texture; plaster: THREE.Texture; roof: THREE.Texture };

function Surface({
  style,
  maps,
  plasterLook,
}: {
  style: PartStyle;
  maps: EnvelopeMaps;
  plasterLook?: SurfaceLook | null;
}) {
  if (style === "metal")
    // sin el revés, que no se ve nunca: de lejos dejaba rayitas oscuras en los cantos
    return (
      <meshStandardMaterial {...ZINGUERIA_LOOK} shadowSide={THREE.DoubleSide} {...SIN_LAMPARA} />
    );
  if (style === "soffit")
    return <meshStandardMaterial color={TRIM_COLOR} roughness={0.7} {...SIN_LAMPARA} />;
  if (style === "pipe")
    return (
      <meshStandardMaterial color="#c4c7cb" metalness={0.1} roughness={0.55} {...SIN_LAMPARA} />
    );
  // Membrana asfáltica mate de la losa; la chapa de la Esencial va aparte (`RoofSheet`).
  if (style === "roof")
    return (
      <meshStandardMaterial
        key={pbrKey(maps.roof)}
        {...pbrSinLampara(maps.roof)}
        map={maps.roof}
        roughness={1}
        side={THREE.DoubleSide}
      />
    );
  const map = style === "concrete" ? maps.concrete : maps.plaster;
  // El hormigón del zócalo no se pinta: solo el revoque (frontones, losa y antepecho) toma el color elegido para el exterior.
  const look = style === "concrete" ? lookProps(null) : exteriorProps(plasterLook);
  return (
    <meshStandardMaterial
      key={pbrKey(map)}
      {...pbrSinLampara(map)}
      map={map}
      side={THREE.DoubleSide}
      {...look}
    />
  );
}

/** Puertas y ventanales de la planta baja, para que el zócalo no les pase por delante. */
function floorGaps(c: HouseConfig): FloorGap[] {
  return c.openings.flatMap((o) => {
    const spec = OPENINGS_CATALOG[o.type],
      wall = o.floor === 0 && spec.sill < ENVELOPE.plinthHeight ? resolveWall(c, o.wall) : null;
    if (!wall?.id.startsWith("edge-")) return [];
    const middle = distance(wall.a, wall.b) / 2 + o.offset;
    return [
      {
        side: Number(wall.id.slice("edge-".length)),
        from: middle - spec.width / 2,
        to: middle + spec.width / 2,
      },
    ];
  });
}

/**
 * Zócalo y techo de la construcción tradicional (ver `config/envelope.ts`). Reemplaza al techo
 * de woodframe: la casa se ve de mampostería, con losa plana y antepecho (Clásica) o chapa prolija con cenefa y canaleta (Esencial).
 */
export function TraditionalEnvelope({
  c,
  maps,
  plasterLook = null,
}: {
  c: HouseConfig;
  maps: EnvelopeMaps;
  /** Pintura exterior elegida (null = revoque tal cual). */
  plasterLook?: SurfaceLook | null;
}) {
  const base = floorBase(c),
    ground = foundationHeight(c);
  const parts = useMemo(
    () =>
      buildEnvelope({
        contour: c.contour,
        finish: c.finish,
        thickness: exteriorThickness(c.finish),
        floors: c.floors,
        groundTop: ground,
        floorBase: base,
        floorStep: FLOOR_STEP,
        wallHeight: TOP_WALL_HEIGHT,
        slabThickness: GEOMETRY.slabThickness,
        roofType: c.roofType,
        roofPitch: c.roofPitch,
        roofDirection: c.roofDirection,
        overhang: c.overhang,
        gaps: floorGaps(c),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `floorGaps(c)` solo mira la planta y las aberturas
    [
      c.contour,
      c.openings,
      c.finish,
      c.floors,
      c.roofType,
      c.roofPitch,
      c.roofDirection,
      c.overhang,
      ground,
      base,
    ],
  );
  useEffect(
    () => () => {
      for (const p of parts) {
        p.geometry.dispose();
        p.flat?.dispose();
      }
    },
    [parts],
  );
  return (
    <group>
      {parts.map((p) =>
        p.flat ? (
          <RoofSheet
            key={p.id}
            sheet={p.geometry}
            flat={p.flat}
            map={maps.roof}
            across={c.roofDirection === "x" ? "z" : "x"}
          />
        ) : (
          <mesh key={p.id} geometry={p.geometry} castShadow receiveShadow>
            <Surface style={p.style} maps={maps} plasterLook={plasterLook} />
          </mesh>
        ),
      )}
    </group>
  );
}

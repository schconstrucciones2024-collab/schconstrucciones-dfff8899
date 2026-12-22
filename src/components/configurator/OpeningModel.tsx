import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { FinishId } from "@/config/materials";
import { systemOf } from "@/config/systems";
import { sceneGlow } from "@/store/useEntorno";
import { useConfigurator, type Opening } from "@/store/useConfigurator";
import { allParts, openingParts, type PartBox } from "./openingParts";
import { pbrKey, pbrProps } from "./pbr";
import { lookProps, type SurfaceLook } from "./paintLooks3d";
import type { ScenePalette } from "./House";
import { FRAME_WOOD, PAINTED_DOORS, PAINTED_TRIM, TRIM_COLOR } from "./trimLooks";

/** Herrajes de acero inoxidable. */
const HARDWARE = { color: "#c4c4bf", metalness: 0.85, roughness: 0.32 } as const;
/** Tinte (lineal) de la puerta de entrada: el machimbre de pino con un lustre más oscuro. */
const ENTRY_STAIN = new THREE.Color().setRGB(0.56, 0.46, 0.38, THREE.LinearSRGBColorSpace);
/** Puertas interiores de madera: el pino con un protector apenas tostado, para que acompañe al fenólico y al machimbre. */
const DOOR_TONE = new THREE.Color().setRGB(0.84, 0.72, 0.58, THREE.LinearSRGBColorSpace);

/** Une las cajas de una pieza en una sola malla, con las UV en metros como el resto del visor (la veta sigue el largo). */
function partsGeometry(boxes: PartBox[]): THREE.BufferGeometry | null {
  if (!boxes.length) return null;
  const geos = boxes.map((b) => {
    const g = new THREE.BoxGeometry(...b.size);
    g.translate(...b.pos);
    const p = g.getAttribute("position"),
      n = g.getAttribute("normal"),
      uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, p.getX(i), p.getZ(i));
      else if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, p.getZ(i), p.getY(i));
      else uv.setXY(i, p.getX(i), p.getY(i));
    }
    return g;
  });
  const merged = mergeGeometries(geos);
  geos.forEach((g) => g.dispose());
  return merged;
}

export function Part({
  boxes,
  shadow = true,
  children,
}: {
  boxes: PartBox[];
  shadow?: boolean;
  children: React.ReactNode;
}) {
  const geometry = useMemo(() => partsGeometry(boxes), [boxes]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} castShadow={shadow} receiveShadow>
      {children}
    </mesh>
  );
}

/**
 * Puerta o ventana sobre su muro: carpintería de aluminio con dos hojas corredizas y vidrio, revestimiento del vano con el
 * material de la pared interior, contramarco y alféizar del lado de afuera, y puertas macizas con picaporte. En la
 * construcción tradicional la carpintería queda retranqueada y la ventana lleva alféizar de hormigón.
 */
export function OpeningModel({
  opening,
  palette,
  thickness,
  exterior,
  liningMap,
  liningLook,
  doorMap,
  finish,
  ghost = false,
  invalid = false,
  onDrag,
}: {
  opening: Opening;
  palette: ScenePalette;
  /** Espesor del muro y lado de la calle (0 en un tabique interior). */
  thickness: number;
  exterior: 1 | -1 | 0;
  /** Material de la pared interior, para el revestimiento del vano. */
  liningMap: THREE.Texture;
  liningLook: SurfaceLook | null;
  /** Machimbre de las puertas de madera. */
  doorMap: THREE.Texture;
  finish: FinishId;
  ghost?: boolean;
  invalid?: boolean;
  onDrag?: (id: string) => void;
}) {
  const selected = useConfigurator((s) => s.selectedId === opening.id),
    select = useConfigurator((s) => s.select),
    masonry = useConfigurator((st) => systemOf(st.config.finish) === "tradicional");
  const parts = useMemo(
    () => openingParts(opening.type, { thickness, exterior, masonry: masonry && exterior !== 0 }),
    [opening.type, thickness, exterior, masonry],
  );
  const preview = useMemo(() => (ghost ? allParts(parts) : []), [ghost, parts]);
  // Vidrio: uno para las dos hojas. De noche se ilumina con el nivel que calcula el cielo (ver Entorno.tsx).
  const glass = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#3a4a4d",
        roughness: 0.05,
        metalness: 0.15,
        envMapIntensity: 1.5,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        emissive: new THREE.Color("#ffcf86"),
        emissiveIntensity: 0,
      }),
    [],
  );
  useEffect(() => () => glass.dispose(), [glass]);
  useFrame(() => {
    if (ghost || !parts.glass.length) return;
    const v = sceneGlow.level * 0.9;
    if (Math.abs(glass.emissiveIntensity - v) > 0.002) glass.emissiveIntensity = v;
  });
  const state = invalid ? palette.invalid : ghost || selected ? palette.accent : null,
    highlight = selected ? { emissive: palette.accent, emissiveIntensity: 0.2 } : {},
    entry = opening.type === "entrada",
    paintedLeaf = !entry && PAINTED_DOORS.has(finish);
  return (
    <group
      position-x={opening.offset}
      onClick={(e) => {
        e.stopPropagation();
        if (!ghost) select(opening.id);
      }}
      onPointerDown={(e) => {
        if (ghost) return;
        e.stopPropagation();
        const wasSelected = useConfigurator.getState().selectedId === opening.id;
        select(opening.id);
        if (wasSelected) onDrag?.(opening.id);
      }}
    >
      {ghost ? (
        // Vista previa al colocar o mover: la silueta completa en el color de la selección (rojo si no entra).
        <Part boxes={preview} shadow={false}>
          <meshStandardMaterial
            color={state ?? palette.accent}
            transparent
            opacity={0.5}
            depthWrite={false}
            roughness={0.6}
          />
        </Part>
      ) : (
        <>
          <Part boxes={[...parts.frame, ...parts.sash]}>
            <meshStandardMaterial color={state ?? palette.trim} metalness={0.6} roughness={0.38} />
          </Part>
          {parts.glass.length > 0 && (
            <Part boxes={parts.glass} shadow={false}>
              <primitive object={glass} attach="material" />
            </Part>
          )}
          <Part boxes={parts.trim}>
            <meshStandardMaterial color={state ?? TRIM_COLOR} roughness={0.62} />
          </Part>
          <Part boxes={parts.lining}>
            <meshStandardMaterial
              key={pbrKey(liningMap)}
              {...pbrProps(liningMap)}
              map={liningMap}
              {...lookProps(liningLook)}
              {...highlight}
            />
          </Part>
          <Part boxes={parts.leaf}>
            {paintedLeaf ? (
              <meshStandardMaterial color="#efede8" roughness={0.5} {...highlight} />
            ) : (
              <meshStandardMaterial
                {...pbrProps(doorMap)}
                map={doorMap}
                roughness={1}
                color={entry ? ENTRY_STAIN : DOOR_TONE}
                {...highlight}
              />
            )}
          </Part>
          <Part boxes={parts.doorFrame}>
            {paintedLeaf ? (
              <meshStandardMaterial color={PAINTED_TRIM} roughness={0.55} {...highlight} />
            ) : (
              <meshStandardMaterial color={FRAME_WOOD} roughness={0.62} {...highlight} />
            )}
          </Part>
          <Part boxes={parts.hardware}>
            <meshStandardMaterial {...HARDWARE} />
          </Part>
          <Part boxes={parts.stone}>
            <meshStandardMaterial color="#cdc8bf" roughness={0.9} />
          </Part>
        </>
      )}
    </group>
  );
}

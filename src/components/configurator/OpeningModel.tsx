import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { FinishId } from "@/config/materials";
import { systemOf } from "@/config/systems";
import { sceneGlow } from "@/store/useEntorno";
import { useConfigurator, type Opening } from "@/store/useConfigurator";
import { anguloDeHoja, corrimiento } from "@/lib/aberturas";
import { enUso, useAberturas } from "./aberturasVivas";
import {
  allParts,
  ejeDelPicaporte,
  openingParts,
  type OpeningParts,
  type PartBox,
} from "./openingParts";
import { pbrKey, pbrProps } from "./pbr";
import { lookProps, type SurfaceLook } from "./paintLooks3d";
import type { ScenePalette } from "./House";
import { FRAME_WOOD, PAINTED_DOORS, PAINTED_TRIM, TRIM_COLOR } from "./trimLooks";
import { aluminioDeAbertura, crearVidrio } from "./vidrio";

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
  material,
  children,
}: {
  boxes: PartBox[];
  shadow?: boolean;
  /** Material compartido por varias piezas, en lugar de uno propio como hijo. */
  material?: THREE.Material;
  children?: ReactNode;
}) {
  const geometry = useMemo(() => partsGeometry(boxes), [boxes]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} {...(material ? { material } : {})} castShadow={shadow} receiveShadow>
      {children}
    </mesh>
  );
}

/** Cuánto baja el picaporte al apretarlo (rad). */
const GIRO_PICAPORTE = 0.62;
/** Lo que se mueve junto con una hoja. La posición sale de `aberturasVivas` en cada cuadro, sin volver a armar nada. */
function EnHoja({
  id,
  hoja,
  eje,
  children,
}: {
  id: string;
  hoja: 0 | 1;
  eje?: { x: number; y: number };
  children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = ref.current,
      v = enUso(id);
    if (!g) return;
    if (!v) {
      g.position.set(0, 0, 0);
      g.rotation.set(0, 0, 0);
      return;
    }
    const { ab, m } = v,
      mec = ab.mecanismo;
    if (eje) {
      // Dentro de la hoja, la manija gira alrededor de su cuello.
      const giro = m.manija * GIRO_PICAPORTE,
        c = Math.cos(giro),
        s = Math.sin(giro);
      g.rotation.z = giro;
      g.position.set(eje.x - (eje.x * c - eje.y * s), eje.y - (eje.x * s + eje.y * c), 0);
    } else if (mec.tipo === "gira") {
      const giro = anguloDeHoja(ab, m.a),
        c = Math.cos(giro),
        s = Math.sin(giro),
        z = mec.z[ab.lado];
      g.rotation.y = -giro;
      g.position.set(mec.x - (mec.x * c - z * s), 0, z - (mec.x * s + z * c));
    } else g.position.x = corrimiento(ab, mec, hoja, m.a);
  });
  return <group ref={ref}>{children}</group>;
}

type Grupo = "frame" | "glass" | "trim" | "lining" | "doorFrame" | "leaf" | "hardware" | "stone";
type Piezas = Record<Grupo, PartBox[]>;
/** Las piezas que cumplen una condición, agrupadas por material (los perfiles de las hojas van con el marco). */
const separar = (p: OpeningParts, va: (b: PartBox) => boolean): Piezas => ({
  frame: [...p.frame, ...p.sash].filter(va),
  glass: p.glass.filter(va),
  trim: p.trim.filter(va),
  lining: p.lining.filter(va),
  doorFrame: p.doorFrame.filter(va),
  leaf: p.leaf.filter(va),
  hardware: p.hardware.filter(va),
  stone: p.stone.filter(va),
});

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
  const glass = useMemo(() => crearVidrio(exterior), [exterior]),
    aluminio = useMemo(() => aluminioDeAbertura(exterior), [exterior]);
  useEffect(() => () => glass.dispose(), [glass]);
  useFrame(() => {
    if (ghost || !parts.glass.length) return;
    glass.luces.value = sceneGlow.level;
    glass.emissiveIntensity = sceneGlow.level * 0.22;
  });
  const state = invalid ? palette.invalid : ghost || selected ? palette.accent : null,
    highlight = selected ? { emissive: palette.accent, emissiveIntensity: 0.2 } : {},
    entry = opening.type === "entrada",
    paintedLeaf = !entry && PAINTED_DOORS.has(finish);
  // Quieta, cada material es una sola malla. Mientras se usa en el paseo, las hojas y el picaporte van aparte para poder moverse.
  const suelta = useAberturas((s) => !ghost && s.movidas[opening.id] === true),
    piezas = useMemo(
      () =>
        suelta
          ? {
              fijas: separar(parts, (b) => b.hoja === undefined),
              hojas: ([0, 1] as const).map((h) => ({
                h,
                piezas: separar(parts, (b) => b.hoja === h && !b.manija),
                manija: separar(parts, (b) => b.hoja === h && b.manija === true),
              })),
              eje: ejeDelPicaporte(opening.type, {
                thickness,
                exterior,
                masonry: masonry && exterior !== 0,
              }),
            }
          : { fijas: separar(parts, () => true), hojas: [], eje: null },
      [suelta, parts, opening.type, thickness, exterior, masonry],
    );
  const dibujar = (p: Piezas) => (
    <>
      <Part boxes={p.frame}>
        <meshStandardMaterial
          key={exterior}
          {...aluminio}
          color={state ?? palette.trim}
          metalness={0.6}
          roughness={0.38}
        />
      </Part>
      <Part boxes={p.glass} shadow={false} material={glass} />
      <Part boxes={p.trim}>
        <meshStandardMaterial color={state ?? TRIM_COLOR} roughness={0.62} />
      </Part>
      <Part boxes={p.lining}>
        <meshStandardMaterial
          key={pbrKey(liningMap)}
          {...pbrProps(liningMap)}
          map={liningMap}
          {...lookProps(liningLook)}
          {...highlight}
        />
      </Part>
      <Part boxes={p.leaf}>
        {paintedLeaf ? (
          <meshStandardMaterial key="pintada" color="#efede8" roughness={0.5} {...highlight} />
        ) : (
          <meshStandardMaterial
            key={pbrKey(doorMap)}
            {...pbrProps(doorMap)}
            map={doorMap}
            roughness={1}
            color={entry ? ENTRY_STAIN : DOOR_TONE}
            {...highlight}
          />
        )}
      </Part>
      <Part boxes={p.doorFrame}>
        {paintedLeaf ? (
          <meshStandardMaterial color={PAINTED_TRIM} roughness={0.55} {...highlight} />
        ) : (
          <meshStandardMaterial color={FRAME_WOOD} roughness={0.62} {...highlight} />
        )}
      </Part>
      <Part boxes={p.hardware}>
        <meshStandardMaterial {...HARDWARE} />
      </Part>
      <Part boxes={p.stone}>
        <meshStandardMaterial color="#cdc8bf" roughness={0.9} />
      </Part>
    </>
  );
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
          {dibujar(piezas.fijas)}
          {piezas.hojas.map(({ h, piezas: p, manija }) => (
            <EnHoja key={h} id={opening.id} hoja={h}>
              {dibujar(p)}
              {piezas.eje && manija.hardware.length > 0 && (
                <EnHoja id={opening.id} hoja={h} eje={piezas.eje}>
                  {dibujar(manija)}
                </EnHoja>
              )}
            </EnHoja>
          ))}
        </>
      )}
    </group>
  );
}

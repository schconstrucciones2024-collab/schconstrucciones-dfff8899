import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  DECK_3D,
  DECK_3D_COLORES,
  DECK_LOOK,
  type DeckConfig,
  type DeckSheet,
} from "@/config/deck";
import { deckLayout, type DeckBox } from "@/config/deckLayout";
import type { DeckPlacement } from "@/config/deckGeometry";
import type { DeckObstacle } from "@/config/deckCutout";
import { boxesGeometry, sheetGeometry } from "./deckMeshes";
import { colorMedio } from "./luz/piezas";
import { MADERA_CURADA } from "./BasePilotes";
import { azar, maderasGeometry, rollizosGeometry } from "./maderaMeshes";
import { pbrKey, pbrProps, type PanelPatch } from "./pbr";
import { useMaterial } from "./useMaterial";
import { alrededorUniforms } from "./vidrio";

/**
 * Apenas uno se aleja, la cabeza de un tornillo mide menos que un píxel y las hileras titilan como líneas de puntos: se van borrando a medida que
 * dejan de verse. `CABEZA`: cuánto mide (m, ver `deckLayout`).
 */
const CABEZA = 0.012;
const TORNILLOS: PanelPatch = {
  customProgramCacheKey: () => "tornillos",
  onBeforeCompile: (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      diffuseColor.a *= smoothstep( 0.5, 2.2, ${CABEZA.toFixed(4)} / max( length( fwidth( vViewPosition ) ), 1e-6 ) );`,
    );
  },
};

/** Cajas unidas en una sola malla: madera (`map` es `tablaPino`: cada pieza con su tabla y su tono), o liso (tornillos, herrajes). */
function Boxes({
  boxes,
  map,
  color,
  roughness,
  metalness = 0,
  shadows = true,
  chicas = false,
}: {
  boxes: DeckBox[];
  map?: THREE.Texture | undefined;
  color?: string | undefined;
  /** Con veta el material es mate por defecto; la madera con lasur costero tiene algo de brillo. */
  roughness?: number | undefined;
  metalness?: number;
  shadows?: boolean;
  /** Piezas de un centímetro, que de lejos se borran (ver `TORNILLOS`). */
  chicas?: boolean;
}) {
  const wood = !!map,
    geometry = useMemo(() => (wood ? maderasGeometry(boxes) : boxesGeometry(boxes)), [boxes, wood]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} castShadow={shadows} receiveShadow>
      <meshStandardMaterial
        key={pbrKey(map)}
        {...(map ? { ...pbrProps(map), map, vertexColors: true } : {})}
        {...(color ? { color } : {})}
        {...(chicas ? { ...TORNILLOS, transparent: true, depthWrite: false } : {})}
        roughness={roughness ?? (map ? 1 : 0.8)}
        metalness={metalness}
      />
    </mesh>
  );
}

/** Pilotes del deck: rollizos como los de la casa, más finos. En un deck bajo es una solera corrida (una caja). */
function Piles({ boxes, woodMap }: { boxes: DeckBox[]; woodMap: THREE.Texture }) {
  const map = useMaterial("rollizo"),
    soleras = useMemo(() => boxes.filter((b) => b.size[0] !== b.size[2]), [boxes]),
    geometry = useMemo(() => {
      const low = window.matchMedia("(max-width:767px)").matches,
        radio = DECK_3D.pilote / 2;
      return rollizosGeometry(
        boxes
          .filter((b) => b.size[0] === b.size[2])
          .map((b) => ({
            x: b.pos[0],
            z: b.pos[2],
            top: b.pos[1] + b.size[1] / 2,
            bottom: -0.25,
            radio,
            radioBase: radio * 1.1,
            azar: azar(b.pos[0], b.pos[2]),
          })),
        low ? 12 : 20,
      );
    }, [boxes]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return (
    <>
      {geometry && (
        <mesh geometry={geometry} castShadow receiveShadow>
          <meshStandardMaterial
            key={pbrKey(map)}
            {...pbrProps(map)}
            map={map}
            vertexColors
            roughness={1}
          />
        </mesh>
      )}
      {soleras.length > 0 && (
        <Boxes boxes={soleras} map={woodMap} color={MADERA_CURADA} roughness={1} />
      )}
    </>
  );
}

function SheetRoof({
  width,
  z0,
  z1,
  y,
  x = 0,
  chapa,
}: {
  width: number;
  z0: number;
  z1: number;
  y: number;
  /** Centro del tramo en x (la chapa se parte en tramos cuando una chimenea atraviesa el techo). */
  x?: number;
  chapa: DeckSheet;
}) {
  const { perfil, paso, nervio } = chapa;
  const geometry = useMemo(
    () => sheetGeometry(width, z0, z1, { perfil, paso, nervio }),
    [width, z0, z1, perfil, paso, nervio],
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} position-x={x} position-y={y} castShadow receiveShadow>
      <meshStandardMaterial
        color={chapa.color}
        metalness={chapa.metal}
        roughness={chapa.rugosidad}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

/** Les dice a los vidrios dónde está el deck, para que lo reflejen (ver `vidrio.ts`). Va en `ref` al grupo del deck. */
function useDeckEnLosVidrios(
  deck: Pick<DeckConfig, "width" | "depth">,
  topY: number,
  techo: number,
  woodMap: THREE.Texture,
  color: string,
) {
  const grupo = useRef<THREE.Group>(null),
    tinte = useMemo(() => new THREE.Color(color), [color]),
    centro = useMemo(() => new THREE.Vector3(), []);
  useEffect(
    () => () => {
      alrededorUniforms.deckEn.value.set(0, 0, 0);
      alrededorUniforms.deckTecho.value = 0;
    },
    [],
  );
  useFrame(() => {
    const g = grupo.current;
    if (!g) return;
    g.updateWorldMatrix(true, false);
    const m = g.matrixWorld.elements,
      { deckEn, deckMide, deckTecho, deckColor } = alrededorUniforms,
      medio = colorMedio(woodMap) ?? [0.45, 0.33, 0.2];
    centro.set(0, topY, deck.depth / 2).applyMatrix4(g.matrixWorld);
    deckEn.value.copy(centro);
    // la primera columna de la matriz es la derecha del deck en el mundo: (cos, 0, -sen)
    deckMide.value.set(deck.width / 2, deck.depth / 2, m[0]!, -m[2]!);
    deckTecho.value = techo;
    deckColor.value.set(medio[0] * tinte.r, medio[1] * tinte.g, medio[2] * tinte.b);
  });
  return grupo;
}

/**
 * Deck de madera curada sobre pilotes de madera curada, pegado al frente de la casa, con techo de chapa y barandas opcionales.
 * Hay dos líneas con la misma estructura y distinta calidad (`deck.line`, ver `DECK_LOOK`): la Esencial (madera al natural,
 * tornillos a la vista, chapa aluminizada) y la Premium (lasur costero, cantos biselados, zócalo, barandas con listonado,
 * columnas gruesas, chapa acanalada prepintada, canaleta y herrajes).
 * Se dibuja en su propio marco (x a la derecha de la fachada, z hacia afuera, y desde el suelo): el grupo lo lleva a su lugar.
 * `topY` es la cara superior de las tablas, siempre por debajo del umbral de la puerta de entrada.
 */
export function DeckModel({
  deck,
  placement,
  topY,
  woodMap,
  showRoofSheet,
  obstacle = null,
}: {
  deck: DeckConfig;
  placement: DeckPlacement;
  topY: number;
  woodMap: THREE.Texture;
  /** Lo que nace del suelo y el deck rodea (el parrillero), en el marco del deck. Debe venir memorizado. */
  obstacle?: DeckObstacle | null;
  /** En los cortes (interior, corte, planta) la chapa se oculta, como el techo de la casa. */
  showRoofSheet: boolean;
}) {
  const layout = useMemo(
    () => deckLayout(deck, topY, placement.doorX, obstacle),
    [deck, topY, placement.doorX, obstacle],
  );
  const look = DECK_LOOK[deck.line],
    wood = look.madera.color,
    rough = look.madera.rugosidad,
    { roof } = layout,
    // a la mitad del deck: el techo tiene pendiente
    techo =
      roof && showRoofSheet
        ? roof.plane.origin[1] -
          Math.tan(roof.plane.angle) * (deck.depth / 2 - roof.plane.origin[2])
        : 0,
    grupo = useDeckEnLosVidrios(deck, topY, techo, woodMap, wood);
  return (
    <group
      ref={grupo}
      position={[placement.origin.x, 0, placement.origin.z]}
      rotation-y={Math.atan2(-placement.right.z, placement.right.x)}
      name="deck"
    >
      <Boxes boxes={layout.boards} map={woodMap} color={wood} roughness={rough} />
      <Boxes boxes={layout.frame} map={woodMap} color={wood} roughness={rough} />
      <Piles boxes={layout.piles} woodMap={woodMap} />
      <Boxes boxes={layout.steps} map={woodMap} color={wood} roughness={rough} />
      <Boxes boxes={layout.rails} map={woodMap} color={wood} roughness={rough} />
      <Boxes boxes={layout.fascia} map={woodMap} color={wood} roughness={rough} />
      <Boxes
        boxes={layout.screws}
        color={DECK_3D_COLORES.tornillo}
        roughness={0.6}
        shadows={false}
        chicas
      />
      {roof && (
        <>
          <Boxes boxes={roof.posts} map={woodMap} color={wood} roughness={rough} />
          <Boxes
            boxes={roof.hardware}
            color={DECK_3D_COLORES.herraje}
            roughness={0.4}
            metalness={0.8}
          />
          {showRoofSheet && (
            <Boxes
              boxes={roof.trim}
              color={look.chapa.color}
              roughness={look.chapa.rugosidad}
              metalness={look.chapa.metal}
            />
          )}
          <group position={roof.plane.origin} rotation-x={roof.plane.angle}>
            <Boxes boxes={roof.planeBoxes} map={woodMap} color={wood} roughness={rough} />
            {showRoofSheet && (
              <>
                {roof.sheetPieces.map((piece) => (
                  <SheetRoof
                    key={`${piece.x.toFixed(3)}:${piece.z0.toFixed(3)}`}
                    width={piece.width}
                    z0={piece.z0}
                    z1={piece.z1}
                    x={piece.x}
                    y={roof.sheet.y}
                    chapa={look.chapa}
                  />
                ))}
                <Boxes
                  boxes={roof.planeTrim}
                  color={look.chapa.color}
                  roughness={look.chapa.rugosidad}
                  metalness={look.chapa.metal}
                />
              </>
            )}
          </group>
        </>
      )}
    </group>
  );
}

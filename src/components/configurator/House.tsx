import { useEffect, useMemo, useState, useRef, type ReactNode } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BATHROOM_MATERIALS, drawMaterial, FINISH_MATERIALS, type MaterialKind } from "@/config/materials";
import { OPENINGS_CATALOG } from "@/config/openingsCatalog";
import { Html } from "@react-three/drei";
import { pbrProps, pbrKey, disposePBR, repeatPBR } from "./pbr";
import { useMaterial } from "./useMaterial";
import { lookProps, usePaintLooks, type SurfaceLooks } from "./paintLooks3d";
import { SceneEditor, useObjectDrag } from "./SceneEditor";
import { useEntorno } from "@/store/useEntorno";
import { SafeBoundary } from "./Entorno";
import { Terrain } from "./landscape/Landscape";
import { Button } from '@/components/ui/button';
import {
  GEOMETRY,
  bounds,
  inside,
  detectRooms,
  stairGeometry,
  unionHoles,
  offsetContour,
  distance,
  project,
  validateStair,
  exteriorStairPose,
  type Point,
  type Segment,
  type Counter,
  type Fixture,
  FIXTURE_SIZES,
  type Stair,
  wallHeightFor,
} from "@/config/geometry";
import { PLATEA_HEIGHT, exteriorThickness, systemOf } from "@/config/systems";
import { TraditionalEnvelope } from "./TraditionalEnvelope";
import { buildRoofGeometry, buildRoofTrim } from "./roofGeometry";
import { applyInteriorBias, buildWallSolid, exteriorTrim, INTERIOR_DEPTH_BIAS, wallMaterialSide, exteriorSolidHeight, floorsToDraw, innerFaceSpan, interiorSide, JOINT_OVERLAP, wallLocalRing } from "./wallSolid";
import { DeckModel } from "./Deck";
import { OpeningModel, Part } from "./OpeningModel";
import { TRIM_COLOR, woodTrimColor } from "./trimLooks";
import { baseboardGeometry, baseboards } from "./baseboards";
import { ParrilleroModel } from "./ParrilleroModel";
import { useParrilleroInfo } from "./useParrilleroInfo";
import { PARRILLERO_PASO_GIRO } from "@/config/parrillero";
import { parrilleroRects, toFrame, toWorld } from "@/config/parrilleroGeometry";
import { DECK_WALL, deckPlacement, deckTopY, resolveDeck } from "@/config/deckGeometry";
import { bathFloorGeometry, bathSurfaces, bathWallGeometry, TILE_LIFT, type BathSurfaces } from "./bathTiling";
import {
  floorBase,
  foundationHeight,
  designWalls,
  resolveWall,
  FLOOR_BASE,
  FLOOR_STEP,
  WALL_HEIGHT,
  TOP_WALL_HEIGHT,
  houseDimensions,
  snapOffset,
  validateOpening,
  useConfigurator,
  roomName,
  type HouseConfig,
  type Opening,
  type WallId,
} from "@/store/useConfigurator";

export type ScenePalette = {
  sky: string;
  trim: string;
  glass: string;
  light: string;
  warm: string;
  fabric: string;
  accent: string;
  invalid: string;
};
type Vec3 = [number, number, number];
/**
 * Siding sin pintar: un gris claro apenas cálido. Multiplica la textura (en lineal); sin esto, al sol y con el cielo azul
 * se veía casi blanco y azulado.
 */
const SIDING_LOOK = { roughness: 1, color: new THREE.Color().setRGB(0.9, 0.89, 0.87, THREE.LinearSRGBColorSpace) };
/** Chapa galvanizada: metal con un brillo moderado (la rugosidad fina viene del mapa de cada chapa). */
const CHAPA_LOOK = { metalness: 0.5, roughness: 1.3, color: "#d6d4d0" } as const;
/** Cumbrera: chapa lisa del mismo tono que el faldón. */
const RIDGE_LOOK = { metalness: 0.7, roughness: 0.45, color: "#8f9497" } as const;
function Box({
  size,
  position,
  map,
  color,
  rotation = [0, 0, 0],
}: {
  size: Vec3;
  position: Vec3;
  map?: THREE.Texture;
  color?: string;
  rotation?: Vec3;
}) {
  const geometry=useMemo(()=>{const g=new THREE.BoxGeometry(...size),p=g.getAttribute('position'),n=g.getAttribute('normal'),uv=g.getAttribute('uv');for(let i=0;i<uv.count;i++){if(Math.abs(n.getY(i))>0.5)uv.setXY(i,p.getX(i),p.getZ(i));else if(Math.abs(n.getX(i))>0.5)uv.setXY(i,p.getZ(i),p.getY(i));else uv.setXY(i,p.getX(i),p.getY(i));}return g;},[size[0],size[1],size[2]]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return (
    <mesh geometry={geometry} position={position} rotation={rotation} castShadow receiveShadow>
      <meshStandardMaterial
        {...pbrProps(map)}
        {...(map ? { map } : {})}
        {...(color ? { color } : {})}
        roughness={map ? 1 : 0.8}
      />
    </mesh>
  );
}
function MergedBoxes({
  boxes,
  map,
  color,
}: {
  boxes: { size: Vec3; pos: Vec3 }[];
  map?: THREE.Texture;
  color?: string;
}) {
  const geometry = useMemo(() => {
    const geos = boxes.map((b) => {
      const g = new THREE.BoxGeometry(...b.size);
      g.translate(...b.pos);
      const p=g.getAttribute('position'),n=g.getAttribute('normal'),uv=g.getAttribute('uv');
      for(let i=0;i<uv.count;i++)uv.setXY(i,Math.abs(n.getY(i))>0.5?p.getX(i):Math.abs(n.getX(i))>0.5?p.getZ(i):p.getX(i),Math.abs(n.getY(i))>0.5?p.getZ(i):p.getY(i));
      return g;
    });
    const merged = geos.length ? mergeGeometries(geos) : null;
    geos.forEach((g) => g.dispose());
    return merged;
  }, [boxes]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial
        {...pbrProps(map)}
        {...(map ? { map } : {})}
        {...(color ? { color } : {})}
        roughness={map ? 1 : 0.8}
      />
    </mesh>
  );
}
/** Color medio de cada suelo (el de las texturas): sirve de suelo de respaldo hasta el horizonte. */
export const GROUND_BASE_COLOR = { arena: "#c9bd9f", pasto: "#415a22" } as const;
export function Ground() {
  const ground = useConfigurator((s) => s.config.ground);
  const landscape = useEntorno((s) => s.landscape);
  const map = useMaterial(ground === "arena" ? "arena" : "pasto");
  // El plano mide 80 m y su UV va de 0 a 1: la repetición se aplica a TODOS los mapas (color, normal, rugosidad, oclusión).
  const groundMap = useMemo(() => repeatPBR(map, 80), [map]);
  useEffect(() => () => disposePBR(groundMap), [groundMap]);
  // El suelo SIEMPRE es opaco: antes, con "Ver bajo la casa" activado se volvía casi transparente (18 %) y la casa quedaba flotando en
  // el cielo, también desde arriba y en el resto de las vistas.
  return (
    <group>
      {/* Suelo de respaldo, liso y mucho más grande: llega hasta el horizonte (la niebla lo funde con el cielo) y asegura que haya suelo
          aunque la textura tarde en cargar o falle. Queda 2 cm más abajo para no pelear con el suelo texturado. */}
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02} receiveShadow>
        <planeGeometry args={[400, 400]} />
        <meshStandardMaterial color={ground === "arena" ? GROUND_BASE_COLOR.arena : GROUND_BASE_COLOR.pasto} roughness={1} />
      </mesh>
      {/* Con el paisaje, el suelo es el terreno con relieve (plano en todo el lote, lomas y bosque alrededor); si falla o se
          apaga, el suelo texturado de 80 m de siempre. */}
      {landscape ? (
        <SafeBoundary label="El terreno" fallback={<FlatGround map={groundMap} />}>
          <Terrain ground={ground === "arena" ? "arena" : "pasto"} baseMap={map} />
        </SafeBoundary>
      ) : (
        <FlatGround map={groundMap} />
      )}
      <GroundGrass sand={ground === "arena"} />
    </group>
  );
}
/** Suelo texturado de 80 m (sin relieve). */
function FlatGround({ map }: { map: THREE.Texture }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0} receiveShadow>
      <planeGeometry args={[80, 80]} />
      <meshStandardMaterial map={map} {...pbrProps(map)} roughness={1} />
    </mesh>
  );
}
/** Pasto (o pasto de duna) suelto alrededor de la casa. `color`: color medio lineal para igualarlo al suelo de un escenario fotográfico. */
export function GroundGrass({sand,color}:{sand:boolean;color?:readonly [number,number,number]}){
  const c=useConfigurator(s=>s.config);
  const geometry=useMemo(()=>{
    const b=bounds(c.contour),pts:number[]=[],uv:number[]=[],colors:number[]=[];
    let seed=42;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const count=window.matchMedia('(max-width:767px)').matches?800:2800;
    for(let i=0;i<count;i++){
      const x=b.minX-3+rand()*(b.width+6),z=b.minZ-3+rand()*(b.depth+6);
      if(inside({x,z},c.contour)||sand&&rand()>0.06)continue;
      const angle=rand()*Math.PI,w=0.014,h=(sand?0.16:0.045)+rand()*(sand?0.2:0.075),dx=Math.cos(angle)*w,dz=Math.sin(angle)*w;
      pts.push(x-dx,0.005,z-dz,x+dx,0.005,z+dz,x+dx*3,h,z+dz*3);uv.push(0,0,1,0,0.5,1);
      const tone=0.7+rand()*0.6,root=color?color.map(v=>v*0.55):sand?[0.1,0.09,0.03]:[0.018,0.05,0.01],tip=color?color.map(v=>v*1.45):sand?[0.3,0.26,0.09]:[0.09,0.2,0.03];
      colors.push(root[0]*tone,root[1]*tone,root[2]*tone,root[0]*tone,root[1]*tone,root[2]*tone,tip[0]*tone,tip[1]*tone,tip[2]*tone);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g;
  },[c.contour,sand,color]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  return <group position={[c.position.x,0,c.position.z]} rotation-y={-c.rotation}><mesh geometry={geometry}><meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.9}/></mesh></group>;
}
const NO_HOLES: Point[][] = [];
function Foundation({ c }: { c: HouseConfig }) {
  const platea = c.foundation === "platea";
  const map = useMaterial(c.foundation === "madera" ? "maderaPilote" : "hormigon");
  const { width, depth } = houseDimensions(c);
  const height = foundationHeight(c);
  // La platea sobresale de la cara exterior del muro unos centímetros, como el cimiento perimetral.
  const plinth = useMemo(() => offsetContour(c.contour, exteriorThickness(c.finish) / 2 + 0.08), [c.contour, c.finish]);
  const boxes = useMemo(() => {
    if (platea) return [];
    const nx = Math.max(2, Math.ceil(width / 2.4) + 1),
      nz = Math.max(2, Math.ceil(depth / 2.4) + 1);
    return Array.from({ length: nx * nz }, (_, i) => ({
      size: [0.24, height, 0.24] as Vec3,
      pos: [
        bounds(c.contour).minX + 0.3 + ((i % nx) * (width - 0.6)) / (nx - 1),
        height / 2,
        bounds(c.contour).minZ + 0.3 + (Math.floor(i / nx) * (depth - 0.6)) / (nz - 1),
      ] as Vec3,
    }));
  }, [platea, width, depth, height]);
  if (platea)
    return <FloorSlab contour={plinth} holes={NO_HOLES} map={map} y={PLATEA_HEIGHT} thickness={PLATEA_HEIGHT} />;
  return (
    <MergedBoxes
      boxes={boxes.filter((b) => inside({ x: b.pos[0], z: b.pos[2] }, c.contour))}
      map={map}
    />
  );
}
function wallTransform(
  c: HouseConfig,
  wall: WallId,
  floor = 0,
): { pos: Vec3; angle: number; length: number } {
  const w = resolveWall(c, wall, floor);
  if (!w) return { pos: [0, 0, 0], angle: 0, length: 0 };
  return {
    pos: [(w.a.x + w.b.x) / 2, 0, (w.a.z + w.b.z) / 2],
    angle: -Math.atan2(w.b.z - w.a.z, w.b.x - w.a.x),
    length: distance(w.a, w.b),
  };
}
function Wall({
  c,
  wall,
  floor,
  interiorMap,
  sidingMap,
  doorMap,
  looks,
  palette,
  dragging,
  setDragging,
  inert = false,
  isTop = true,
}: {
  c: HouseConfig;
  wall: WallId;
  floor: number;
  /** Planta de abajo que se muestra bajo la planta activa: solo se mira, no se puede tocar ni editar. */
  inert?: boolean;
  /** Es la última planta que se dibuja: solo ahí se ve la cara superior del muro (en las de abajo la tapa el muro de arriba). */
  isTop?: boolean;
  interiorMap: THREE.Texture;
  sidingMap: THREE.Texture;
  /** Machimbre de las puertas de madera. */
  doorMap: THREE.Texture;
  /** Pintura elegida: color de las caras exterior e interior (null = textura sin tocar). */
  looks: SurfaceLooks;
  palette: ScenePalette;
  dragging: string | null;
  setDragging: (v: string | null) => void;
}) {
  const placing = useConfigurator((s) => s.placing),
    add = useConfigurator((s) => s.addOpening),
    edit = useConfigurator((s) => s.editOpening);
  const [ghost, setGhost] = useState<Opening | null>(null);
  const { pos, angle, length } = wallTransform(c, wall, floor);
  const openings = c.openings.filter(
    (o) => resolveWall(c, o.wall, o.floor)?.id === wall && o.floor === floor,
  );
  const wallData = resolveWall(c, wall, floor),
    interior = wall.startsWith("wall-"),
    selected = useConfigurator((s) => s.selectedId === wall);
  const drag = useObjectDrag(
    wall,
    pos[0],
    pos[2],
    floorBase(c) + floor * FLOOR_STEP,
    (p) => {
      if (!wallData) return;
      let dx = p.x - pos[0],
        dz = p.z - pos[2];
      if(!interior && c.orthogonal){if(Math.abs(wallData.a.x-wallData.b.x)<1e-6)dz=0;else dx=0;}
      if (interior)
        useConfigurator
          .getState()
          .editWall(wall, {
            a: { x: wallData.a.x + dx, z: wallData.a.z + dz },
            b: { x: wallData.b.x + dx, z: wallData.b.z + dz },
          });
      else {
        const n = c.contour.map((v) =>
          distance(v, wallData.a) < 1e-6 || distance(v, wallData.b) < 1e-6
            ? { x: v.x + dx, z: v.z + dz }
            : v,
        );
        useConfigurator.getState().setContour(n);
      }
    },
    wallData?.locked,
  );
  const thickness = wallData?.thickness ?? 0.15;
  const wallHeight=wallData?.height??WALL_HEIGHT;
  // En las plantas de abajo el muro exterior sube hasta la losa de la planta siguiente: el revestimiento sigue sin franja entre plantas.
  const faceHeight=interior?wallHeight:exteriorSolidHeight(wallHeight,floor,c.floors,FLOOR_STEP);
  // Con otra planta encima el muro se prolonga unos milímetros dentro del de arriba (mismo revestimiento): no queda rendija en la unión.
  const solidHeight=faceHeight+(!interior&&!isTop?JOINT_OVERLAP:0);
  const ring=useMemo(()=>wallData?wallLocalRing(wallData,designWalls(c,floor)):[],[wallData?.a.x,wallData?.a.z,wallData?.b.x,wallData?.b.z,thickness,c.contour,c.walls]);
  const side=useMemo(()=>wallData&&!interior?interiorSide(wallData,c.contour):1,[wallData?.a.x,wallData?.a.z,wallData?.b.x,wallData?.b.z,c.contour]);
  // Woodframe: el siding baja hasta tapar el borde del piso y lleva esquineros y tabla de remate (la tradicional tiene su zócalo).
  const woodframe = systemOf(c.finish) !== "tradicional";
  const trims = useMemo(
    () => (!interior && woodframe && ring.length ? exteriorTrim(ring, side, length, faceHeight, floor === 0, GEOMETRY.slabThickness) : null),
    [interior, woodframe, ring, side, length, faceHeight, floor],
  );
  const sidingLook = looks.exterior ? lookProps(looks.exterior) : SIDING_LOOK;
  const solidGeometry=useMemo(()=>{
    if(!wallData||!ring.length)return null;
    return buildWallSolid(ring,openings.map(o=>({type:o.type,offset:o.offset})),solidHeight,{top:interior||isTop});
  },[ring,solidHeight,interior,isTop,openings.map(o=>`${o.id}-${o.type}-${o.offset}`).join('|')]);
  useEffect(()=>()=>solidGeometry?.dispose(),[solidGeometry]);
  // Revestimiento interior: cubre exactamente la cara interior del muro (en una esquina entrante la cara sobrepasa el eje del
  // muro; si no se cubre queda una franja del revestimiento exterior a la vista). `side` = lado del muro que mira a la casa.
  const span = useMemo(() => (ring.length ? innerFaceSpan(ring, side) : { lo: -length / 2, hi: length / 2 }), [ring, side, length]);
  const shape = useMemo(() => {
    const s = new THREE.Shape(),
      lo = side * span.lo,
      hi = side * span.hi;
    s.moveTo(lo, 0);
    s.lineTo(hi, 0);
    s.lineTo(hi, faceHeight);
    s.lineTo(lo, faceHeight);
    s.closePath();
    for (const o of openings) {
      const spec = OPENINGS_CATALOG[o.type],
        x = side * o.offset - spec.width / 2,
        y = Math.max(0.001, spec.sill);
      const hole = new THREE.Path();
      hole.moveTo(x, y);
      hole.lineTo(x, y + spec.height);
      hole.lineTo(x + spec.width, y + spec.height);
      hole.lineTo(x + spec.width, y);
      hole.closePath();
      s.holes.push(hole);
    }
    return s;
  }, [span, side, faceHeight, openings.map((o) => `${o.id}-${o.type}-${o.offset}`).join("|")]);
  const candidate = (e: ThreeEvent<PointerEvent | MouseEvent>): Opening | null => {
    const old = c.openings.find((o) => o.id === dragging),
      type = placing ?? old?.type;
    if (!type) return null;
    const parent = e.object.parent;
    if (!parent) return null;
    const local = parent.worldToLocal(e.point.clone());
    return {
      id: dragging ?? "ghost",
      type,
      wall,
      floor,
      offset: snapOffset(local.x),
      manual: true,
    };
  };
  const invalid = ghost ? validateOpening(c, ghost, dragging ?? "ghost") : null;
  // Lo que cada abertura necesita saber del muro: su espesor, de qué lado queda la calle y con qué se revisten el vano y las puertas.
  const openingProps = {
    palette,
    thickness,
    exterior: (interior ? 0 : -side) as 1 | -1 | 0,
    liningMap: interiorMap,
    liningLook: looks.interior,
    doorMap,
    finish: c.finish,
  };
  return (
    <group position={drag.preview ? [drag.preview.x, 0, drag.preview.z] : pos} rotation-y={angle}>
      <mesh {...(inert ? {} : drag.handlers)} {...(solidGeometry?{geometry:solidGeometry}:{})} castShadow receiveShadow>
        <meshStandardMaterial
          key={pbrKey(interior ? interiorMap : sidingMap)}
          {...pbrProps(interior?interiorMap:sidingMap)}
          map={interior ? interiorMap : sidingMap}
          {...(selected ? { emissive: palette.accent, emissiveIntensity: 0.15 } : {})}
          side={wallMaterialSide(solidGeometry)}
          {...(interior ? INTERIOR_DEPTH_BIAS : {})}
          {...(interior ? lookProps(looks.interior) : sidingLook)}
        />
      </mesh>
      {trims && (
        <>
          <Part boxes={trims.skirt}>
            <meshStandardMaterial key={pbrKey(sidingMap)} {...pbrProps(sidingMap)} map={sidingMap} {...sidingLook} />
          </Part>
          <Part boxes={trims.trim}>
            <meshStandardMaterial color={TRIM_COLOR} roughness={0.62} />
          </Part>
        </>
      )}
      {!interior && (
        <mesh position-z={side * (thickness / 2 + 0.002)} rotation-y={side === 1 ? 0 : Math.PI}>
          <shapeGeometry args={[shape]} />
          <meshStandardMaterial key={pbrKey(interiorMap)} {...pbrProps(interiorMap)} map={interiorMap} side={THREE.FrontSide} {...lookProps(looks.interior)} />
        </mesh>
      )}
      {openings.map((o) => (
        <OpeningModel key={o.id} opening={o} {...openingProps} onDrag={setDragging} />
      ))}
      {!inert && (placing || dragging) && (
        <mesh
          position={[0, wallHeight / 2, 0.13]}
          onPointerMove={(e) => {
            e.stopPropagation();
            const o = candidate(e);
            if (o) setGhost(o);
          }}
          onPointerOut={() => setGhost(null)}
          onPointerUp={(e) => {
            e.stopPropagation();
            const o = candidate(e);
            if (!o) return;
            if (dragging) {
              edit(dragging, o);
              setDragging(null);
            } else add(o);
            setGhost(null);
          }}
        >
          <planeGeometry args={[length, wallHeight]} />
          <meshBasicMaterial transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}
      {ghost && <OpeningModel opening={ghost} {...openingProps} ghost invalid={!!invalid} />}
    </group>
  );
}
function FloorSlab({
  contour,
  holes,
  map,
  y,
  thickness,
}: {
  contour: Point[];
  holes: Point[][];
  map: THREE.Texture;
  y: number;
  thickness: number;
}) {
  const shape = useMemo(() => {
    const s = new THREE.Shape(contour.map((p) => new THREE.Vector2(p.x, -p.z)));
    for (const ring of unionHoles(holes)) {
      const h = new THREE.Path(ring.map((p) => new THREE.Vector2(p.x, -p.z)));
      s.holes.push(h);
    }
    return s;
  }, [contour, holes]);
  const geometry = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    // UV en metros: arriba y abajo, la planta (como antes); en los cantos, a lo largo del borde y en altura (sin estirar la textura).
    const uv = g.getAttribute("uv"),
      pos = g.getAttribute("position"),
      nrm = g.getAttribute("normal");
    for (let i = 0; i < uv.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      if (Math.abs(nrm.getY(i)) > 0.5) uv.setXY(i, x, -z);
      else uv.setXY(i, x * -nrm.getZ(i) + z * nrm.getX(i), y);
    }
    return g;
  }, [shape, thickness]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      position-y={y - thickness}
      geometry={geometry}
      castShadow
      receiveShadow
    >
      <meshStandardMaterial key={pbrKey(map)} {...pbrProps(map)} map={map} roughness={1} />
    </mesh>
  );
}
/** Cerámica de los baños de woodframe: piso antideslizante y paredes de cerámica hasta el cielorraso. */
function BathTiling({ c, floor }: { c: HouseConfig; floor: number }) {
  const mats = BATHROOM_MATERIALS[c.finish];
  const surfaces = useMemo(
    () => (mats ? bathSurfaces(c, floor) : null),
    [mats, floor, c.contour, c.walls, c.openings, c.fixtures, c.roomLabels, c.finish],
  );
  if (!mats || !surfaces || !surfaces.floors.length) return null;
  return <BathTileMeshes surfaces={surfaces} floorKind={mats.floor} wallKind={mats.wall} />;
}
function BathTileMeshes({ surfaces, floorKind, wallKind }: { surfaces: BathSurfaces; floorKind: MaterialKind; wallKind: MaterialKind }) {
  const floorMap = useMaterial(floorKind),
    wallMap = useMaterial(wallKind);
  const floorGeometry = useMemo(() => bathFloorGeometry(surfaces), [surfaces]);
  const wallGeometry = useMemo(() => bathWallGeometry(surfaces), [surfaces]);
  useEffect(() => () => floorGeometry?.dispose(), [floorGeometry]);
  useEffect(() => () => wallGeometry?.dispose(), [wallGeometry]);
  return (
    <group>
      {floorGeometry && (
        <mesh geometry={floorGeometry} position-y={TILE_LIFT} receiveShadow>
          <meshStandardMaterial {...pbrProps(floorMap)} map={floorMap} roughness={1} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} />
        </mesh>
      )}
      {wallGeometry && (
        <mesh geometry={wallGeometry} receiveShadow>
          <meshStandardMaterial {...pbrProps(wallMap)} map={wallMap} roughness={1} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
        </mesh>
      )}
    </group>
  );
}
function CounterModel({ counter: v, palette }: { counter: Counter; palette: ScenePalette }) {
  const s = useConfigurator(),
    map = useMaterial(v.material === "pino" ? "pisoPino" : "drywall"),
    drag = useObjectDrag(
      v.id,
      v.x,
      v.z,
      floorBase(s.config) + v.floor * FLOOR_STEP,
      (p) => s.editCounter(v.id, p),
      v.locked,
    ),
    p = drag.preview ?? v,
    selected = s.selectedId === v.id;
  const [rotPreview, setRotPreview] = useState<number | null>(null);
  return (
    <group position={[p.x, 0, p.z]} rotation-y={-(rotPreview ?? v.rotation)} {...drag.handlers}>
      <Box
        size={[v.length, v.height - 0.06, v.depth]}
        position={[0, (v.height - 0.06) / 2, 0]}
        map={map}
      />
      <Box
        size={[v.length + 0.02, 0.06, v.depth + 0.02]}
        position={[0, v.height - 0.03, 0]}
        map={map}
      />
      {v.kind === "bano" && (
        <group position={[0, v.height, 0]}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <cylinderGeometry args={[Math.min(0.2, v.depth * 0.4), Math.min(0.16, v.depth * 0.32), 0.12, 24]} />
            <meshStandardMaterial color={palette.light} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.2, -v.depth / 2 + 0.06]}>
            <cylinderGeometry args={[0.015, 0.015, 0.28, 8]} />
            <meshStandardMaterial color={palette.trim} metalness={0.8} roughness={0.3} />
          </mesh>
        </group>
      )}
      {v.kind === "cocina" && (
        <group position={[Math.min(v.length * 0.25, v.length / 2 - 0.35), v.height, 0]}>
          <mesh position={[0, -0.005, 0.03]}>
            <boxGeometry args={[0.5, 0.012, Math.min(0.4, v.depth * 0.7)]} />
            <meshStandardMaterial color={palette.trim} metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.0, 0.03]}>
            <boxGeometry args={[0.44, 0.014, Math.min(0.34, v.depth * 0.6)]} />
            <meshStandardMaterial color={palette.light} metalness={0.6} roughness={0.35} />
          </mesh>
          <mesh position={[0, 0.15, -v.depth / 2 + 0.07]} castShadow>
            <cylinderGeometry args={[0.018, 0.022, 0.3, 10]} />
            <meshStandardMaterial color={palette.trim} metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.3, -v.depth / 2 + 0.15]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.014, 0.014, 0.17, 10]} />
            <meshStandardMaterial color={palette.trim} metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.27, -v.depth / 2 + 0.23]}>
            <cylinderGeometry args={[0.014, 0.014, 0.07, 10]} />
            <meshStandardMaterial color={palette.trim} metalness={0.9} roughness={0.2} />
          </mesh>
        </group>
      )}
      {v.shape === "L" && (
        <Box
          size={[v.depth, v.height, v.length * 0.65]}
          position={[-v.length / 2 + v.depth / 2, v.height / 2, v.length * 0.325 + v.depth / 2]}
          map={map}
        />
      )}{" "}
      {selected && (
        <group>
        <mesh position={[0, v.height + 0.02, 0]}>
          <boxGeometry args={[v.length + 0.04, 0.025, v.depth + 0.04]} />
          <meshBasicMaterial color={palette.accent} wireframe />
        </mesh>
        {(['length','depth','height'] as const).map(axis=><CounterHandle key={axis} counter={v} axis={axis} accent={palette.accent} />)}
        {!v.locked && <StairRotateHandle rotation={v.rotation} invalid={false} label="Rotar mesada libremente" y={v.height + 0.6} onPreview={setRotPreview} onCommit={r=>{s.editCounter(v.id,{rotation:r});setRotPreview(null);}} />}
        </group>
      )}
    </group>
  );
}
function FixtureModel({ fixture: v, palette }: { fixture: Fixture; palette: ScenePalette }) {
  const s = useConfigurator(),
    map = useMaterial("pisoPino"),
    drag = useObjectDrag(v.id, v.x, v.z, floorBase(s.config) + v.floor * FLOOR_STEP, (p) => s.editFixture(v.id, p), v.locked),
    p = drag.preview ?? v,
    size = FIXTURE_SIZES[v.kind],
    selected = s.selectedId === v.id,
    ceramic = palette.light;
  const [rotPreview, setRotPreview] = useState<number | null>(null);
  return (
    <group position={[p.x, 0, p.z]} rotation-y={-(rotPreview ?? v.rotation)} {...drag.handlers}>
      {v.kind === "wc" && (
        <>
          <Box size={[0.38, 0.32, 0.18]} position={[0, 0.62, -0.26]} color={ceramic} />
          <mesh position={[0, 0.2, 0.06]} castShadow>
            <cylinderGeometry args={[0.18, 0.13, 0.4, 20]} />
            <meshStandardMaterial color={ceramic} roughness={0.25} />
          </mesh>
          <Box size={[0.38, 0.03, 0.44]} position={[0, 0.415, 0.05]} color={ceramic} />
        </>
      )}
      {v.kind === "ducha" && (
        <>
          <Box size={[0.9, 0.06, 0.9]} position={[0, 0.03, 0]} color={ceramic} />
          <mesh position={[0.43, 1.05, 0]}>
            <boxGeometry args={[0.02, 1.95, 0.9]} />
            <meshStandardMaterial color={palette.glass} transparent opacity={0.35} roughness={0.05} />
          </mesh>
          <mesh position={[0, 1.05, 0.44]}>
            <boxGeometry args={[0.5, 1.95, 0.02]} />
            <meshStandardMaterial color={palette.glass} transparent opacity={0.35} roughness={0.05} />
          </mesh>
          <mesh position={[0, 2.05, -0.38]}>
            <cylinderGeometry args={[0.1, 0.1, 0.02, 20]} />
            <meshStandardMaterial color={palette.trim} metalness={0.8} roughness={0.3} />
          </mesh>
        </>
      )}
      {v.kind === "cama" && (
        <>
          <Box size={[1.5, 0.3, 2.0]} position={[0, 0.15, 0]} map={map} />
          <Box size={[1.4, 0.22, 1.9]} position={[0, 0.41, 0.02]} color={palette.light} />
          <Box size={[1.42, 0.06, 1.25]} position={[0, 0.54, 0.35]} color={palette.fabric} />
          <Box size={[0.55, 0.12, 0.35]} position={[-0.35, 0.58, -0.7]} color={palette.light} />
          <Box size={[0.55, 0.12, 0.35]} position={[0.35, 0.58, -0.7]} color={palette.light} />
          <Box size={[1.5, 0.9, 0.06]} position={[0, 0.45, -0.98]} map={map} />
        </>
      )}
      {selected && (
        <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[size.width + 0.1, size.depth + 0.1]} />
          <meshBasicMaterial color={palette.accent} wireframe />
        </mesh>
      )}
      {selected && !v.locked && <StairRotateHandle rotation={v.rotation} invalid={false} label="Rotar objeto libremente" y={1.3} onPreview={setRotPreview} onCommit={r=>{s.editFixture(v.id,{rotation:r});setRotPreview(null);}} />}
    </group>
  );
}
function CounterHandle({counter:v,axis,accent}:{counter:Counter;axis:'length'|'depth'|'height';accent:string}){
  const s=useConfigurator(),[value,setValue]=useState<number|null>(null),start=useRef<{y:number;value:number}|null>(null);
  const commit=()=>{if(value!==null)s.editCounter(v.id,{[axis]:value});setValue(null);start.current=null;s.setEditing(false);};
  return <group position={axis==='length'?[v.length/2,v.height+0.08,0]:axis==='depth'?[0,v.height+0.08,v.depth/2]:[0,v.height+0.22,0]}>
    <Html center><Button variant="secondary" size="icon" className="h-11 w-11 touch-none" aria-label={`Redimensionar ${axis==='length'?'largo':axis==='depth'?'profundidad':'altura'} de mesada`} title={axis==='length'?'Largo':axis==='depth'?'Profundidad':'Altura'} onPointerDown={e=>{e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);start.current={y:axis==='height'?e.clientY:e.clientX,value:v[axis]};s.setEditing(true);}} onPointerMove={e=>{if(!start.current)return;const delta=((axis==='height'?-e.clientY:e.clientX)-(axis==='height'?-start.current.y:start.current.y))/80;setValue(Math.max(0.3,Math.round((start.current.value+delta)*10)/10));}} onPointerUp={commit} onPointerCancel={commit}>{axis==='height'?'↕':'↔'}</Button>{value!==null&&<span className="block bg-background text-center text-xs text-foreground">{value.toFixed(2)} m</span>}</Html>
  </group>;
}
function StairModel({
  stair: s,
  palette,
  map,
  c,
  onPreview,
}: {
  stair: Stair;
  palette: ScenePalette;
  map: THREE.Texture;
  c: HouseConfig;
  onPreview:(id:string,p:Point|null)=>void;
}) {
  const store = useConfigurator(),
    height = s.exterior ? floorBase(c) + s.floor * FLOOR_STEP : FLOOR_STEP;
  let x = s.x,
    z = s.z,
    rotation = s.rotation;
  if (s.exterior) {
    const w = resolveWall(c, s.wall ?? "edge-2", s.floor);
    if (w) {
      const len = distance(w.a, w.b),
        dx = (w.b.x - w.a.x) / len,
        dz = (w.b.z - w.a.z) / len,
        off = Math.max(-len / 2 + s.width / 2, Math.min(len / 2 - s.width / 2, s.offset ?? 0));
      x = (w.a.x + w.b.x) / 2 + dx * off;
      z = (w.a.z + w.b.z) / 2 + dz * off;
      rotation = Math.atan2(dx, -dz);
    }
  }
  const [rotPreview,setRotPreview]=useState<number|null>(null);
  if(!s.exterior&&rotPreview!==null)rotation=rotPreview;
  const stair = { ...s, reverse:s.exterior?false:s.reverse, x, z, rotation },
    g = stairGeometry(stair, height),
    drag = useObjectDrag(
      s.id,
      x,
      z,
      s.exterior ? 0 : floorBase(c) + s.floor * FLOOR_STEP,
      (p) => {
        if(!s.exterior){store.editStair(s.id,p);return;}
        const nearest=designWalls(c,s.floor).filter(w=>w.id.startsWith('edge-')).map(w=>({w,p:project(p,w.a,w.b)})).sort((a,b)=>distance(a.p.point,p)-distance(b.p.point,p))[0];
        if(nearest)store.editStair(s.id,{wall:nearest.w.id,offset:(nearest.p.t-0.5)*distance(nearest.w.a,nearest.w.b)});
      },
      s.locked,
      p=>onPreview(s.id,p),
    ),
    p = drag.preview ?? { x, z };
  const invalid=(drag.preview||rotPreview!==null)&&!s.exterior?validateStair({...s,rotation,...drag.preview},c.contour,c.walls[s.floor+1]??[],FLOOR_STEP):null;
  const pose=s.exterior?exteriorStairPose(s,c.contour,height):null;
  const exteriorStart=pose?{x:pose.x+(p.x-x),z:pose.z+(p.z-z)}:p;
  const boxes = useMemo(
    () =>
      g.steps.map((t) => ({
        size: [s.width, s.closed ? g.rise : 0.05, t.depth] as Vec3,
        pos: [t.x, t.y - (s.closed ? g.rise : 0.05) / 2, t.z] as Vec3,
      })),
    [s.width, s.closed, g.count, g.rise, g.tread],
  );
  return (
    <group position={[exteriorStart.x, 0, exteriorStart.z]} rotation-y={pose?.rotation??-rotation} {...drag.handlers}>
      {drag.preview&&<mesh position={[0,0.035,0]}><boxGeometry args={[s.width*2,0.04,g.first*g.tread+s.width]} /><meshBasicMaterial color={invalid?palette.invalid:palette.accent} transparent opacity={0.3}/></mesh>}
      {g.steps.map((t, i) => (
        <group key={i} position={[t.x, t.y, t.z]} rotation-y={-t.rotation}>
          <Box
            size={[t.width, s.closed ? g.rise : 0.05, t.depth]}
            position={[0, -(s.closed ? g.rise : 0.05) / 2, 0]}
            map={map}
          />
          {s.rail && (
            <>
              {[-1, 1].map((side) => (
                <Box
                  key={side}
                  size={[0.035, 1, 0.035]}
                  position={[(side * t.width) / 2, 0.5, 0]}
                  map={map}
                />
              ))}
            </>
          )}
        </group>
      ))}
      {s.type==='caracol'&&<Box size={[0.12,g.count*g.rise+1,0.12]} position={[0,(g.count*g.rise+1)/2,0]} map={map}/>}
      {g.steps.slice(0,-1).map((t,i)=>{const next=g.steps[i+1];if(!next||Math.abs(t.rotation-next.rotation)>0.1)return null;const run=distance({x:t.x,z:t.z},{x:next.x,z:next.z}),rise=next.y-t.y;return <group key={`stringer-${i}`} position={[(t.x+next.x)/2,(t.y+next.y)/2,(t.z+next.z)/2]} rotation-y={-t.rotation}>{[-1,1].map(side=><group key={side} position-x={side*s.width/2}><Box size={[0.05,0.15,Math.hypot(run,rise)+0.08]} position={[0,-0.12,0]} rotation={[-Math.atan2(rise,run),0,0]} map={map}/>{s.rail&&<Box size={[0.05,0.05,Math.hypot(run,rise)+0.08]} position={[0,1,0]} rotation={[-Math.atan2(rise,run),0,0]} map={map}/>}</group>)}</group>;})}
      {s.type === "caracol" && s.rail && g.steps.slice(0, -1).map((t, i) => {
        const n = g.steps[i + 1];
        if (!n) return null;
        const a = { x: t.x * 2, z: t.z * 2 }, b = { x: n.x * 2, z: n.z * 2 }, run = distance(a, b), rise = n.y - t.y;
        return <group key={`spiral-rail-${i}`} position={[(a.x + b.x) / 2, (t.y + n.y) / 2 + 1, (a.z + b.z) / 2]} rotation-y={Math.atan2(b.x - a.x, b.z - a.z)}><Box size={[0.05, 0.05, Math.hypot(run, rise) + 0.04]} position={[0, 0, 0]} rotation={[-Math.atan2(rise, run), 0, 0]} map={map} /></group>;
      })}
      {s.type !== "recta" && s.type !== "caracol" && (
        <Box
          size={[s.type === "U" ? s.width * 2 : s.width, 0.08, s.width]}
          position={[
            (s.reverse ? -1 : 1) * (s.type === "U" ? s.width / 2 : 0),
            g.first * g.rise,
            (s.reverse ? -1 : 1) * (g.first * g.tread + s.width / 2),
          ]}
          map={map}
        />
      )}

      {store.selectedId === s.id && (
        <mesh position={[0, 0.02, 0]}>
          <sphereGeometry args={[0.12, 12, 8]} />
          <meshBasicMaterial color={invalid?palette.invalid:palette.accent} />
        </mesh>
      )}
      {store.selectedId === s.id && !s.exterior && !s.locked && (
        <StairRotateHandle rotation={s.rotation} invalid={!!invalid} onPreview={setRotPreview} onCommit={r=>{store.editStair(s.id,{rotation:r});setRotPreview(null);}} />
      )}
    </group>
  );
}
/** Free rotation: drag around the icon; the angle follows the pointer (snaps to 5°, hold Shift for 1°). */
function StairRotateHandle({rotation,invalid,onPreview,onCommit,label="Rotar escalera libremente",y=1.5}:{rotation:number;invalid:boolean;label?:string;y?:number;onPreview:(r:number|null)=>void;onCommit:(r:number)=>void}){
  const s=useConfigurator(),start=useRef<{cx:number;cy:number;a:number;r:number}|null>(null),[deg,setDeg]=useState<number|null>(null),last=useRef<number|null>(null);
  const norm=(r:number)=>((r%(2*Math.PI))+2*Math.PI)%(2*Math.PI);
  const end=()=>{const r=last.current;start.current=null;last.current=null;setDeg(null);s.setEditing(false);if(r===null){onPreview(null);return;}onCommit(r);};
  return <group position={[0,y,0]}><Html center zIndexRange={[20,0]}>
    <Button variant="secondary" size="icon" className={`h-12 w-12 touch-none rounded-full text-xl shadow-lg ${invalid?'ring-2 ring-destructive':''}`} aria-label={label} title="Arrastrá en círculo para rotar"
      onPointerDown={e=>{e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);const b=e.currentTarget.getBoundingClientRect(),cx=b.left+b.width/2,cy=b.top+b.height/2;start.current={cx,cy,a:Math.atan2(e.clientY-cy,e.clientX-cx),r:rotation};s.setEditing(true);}}
      onPointerMove={e=>{const st=start.current;if(!st)return;const dx=e.clientX-st.cx,dy=e.clientY-st.cy;if(Math.hypot(dx,dy)<8)return;const step=(e.shiftKey?1:5)*Math.PI/180,r=norm(Math.round((st.r+Math.atan2(dy,dx)-st.a)/step)*step);last.current=r;setDeg(Math.round(r*180/Math.PI)%360);onPreview(r);}}
      onPointerUp={end} onPointerCancel={end}>⟳</Button>
    {deg!==null&&<span className="mt-1 block rounded bg-background px-1 text-center text-xs text-foreground">{deg}°</span>}
  </Html></group>;
}
/**
 * Baranda del hueco de la escalera en la planta de arriba. Rodea todo el hueco menos el carril por donde se llega a la planta
 * (el último escalón): en una escalera en U el otro carril del mismo borde es el arranque, o sea un vacío, y también lleva baranda.
 */
function HoleRail({ ring, map, stair }: { ring: Point[]; map: THREE.Texture; stair?:Stair | undefined }) {
  const g=stair?stairGeometry(stair,FLOOR_STEP):null,last=g?.steps.at(-1);
  const local=last&&stair?{x:stair.x+last.x*Math.cos(stair.rotation)-last.z*Math.sin(stair.rotation),z:stair.z+last.x*Math.sin(stair.rotation)+last.z*Math.cos(stair.rotation)}:null;
  const arrival=local?ring.map((a,i)=>({i,d:distance(project(local,a,ring[(i+1)%ring.length]??a).point,local)})).sort((a,b)=>a.d-b.d)[0]?.i:-1;
  const lane=(stair?.width??0.9)/2;
  return (
    <group>
      {ring.map((a, i) => {
        const b = ring[(i+1)%ring.length];
        if (!b) return null;
        const len = distance(a, b);
        // Tramos de este borde que llevan baranda (desde `a`, en metros).
        let pieces: [number, number][] = [[0, len]];
        if (i === arrival && local) {
          const at = distance(a, project(local, a, b).point),
            lo = Math.max(0, at - lane - 0.02),
            hi = Math.min(len, at + lane + 0.02);
          pieces = [];
          if (lo > 0.1) pieces.push([0, lo]);
          if (len - hi > 0.1) pieces.push([hi, len]);
        }
        const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len;
        return pieces.map(([t0, t1]) => {
          const mid = (t0 + t1) / 2, l = t1 - t0;
          return (
            <group
              key={`${i}-${t0}`}
              position={[a.x + ux * mid, 0, a.z + uz * mid]}
              rotation-y={-Math.atan2(b.z - a.z, b.x - a.x)}
            >
              <Box size={[l, 0.06, 0.06]} position={[0, 1, 0]} map={map} />
              {[-1, 1].map((side) => (
                <Box
                  key={side}
                  size={[0.05, 1, 0.05]}
                  position={[(side * l) / 2, 0.5, 0]}
                  map={map}
                />
              ))}
            </group>
          );
        });
      })}
    </group>
  );
}
function Roof({ c }: { c: HouseConfig }) {
  // Todos los techos livianos son de chapa galvanizada trapezoidal; la Clásica de construcción tradicional lleva losa con membrana.
  const losa = c.finish === "clasica";
  const map = useMaterial(losa ? "membrana" : "chapaTrapezoidal"),
    siding = useMaterial(FINISH_MATERIALS[c.finish].siding),
    looks = usePaintLooks(c.paint, c.finish);
  const geo = useMemo(() => buildRoofGeometry(c), [c.contour, c.roofType, c.roofPitch, c.roofDirection, c.overhang, c.finish]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- solo depende de la forma del techo, como la chapa
  const trim = useMemo(() => buildRoofTrim(c), [c.contour, c.roofType, c.roofPitch, c.roofDirection, c.overhang, c.finish]);
  useEffect(
    () => () => {
      geo.g.dispose();
      geo.ends.dispose();
    },
    [geo],
  );
  useEffect(
    () => () => {
      trim.fascia.dispose();
      trim.soffit.dispose();
      trim.ridge.dispose();
    },
    [trim],
  );
  return (
    <group position-y={floorBase(c) + (c.floors - 1) * FLOOR_STEP + TOP_WALL_HEIGHT}>
      <mesh geometry={geo.g} castShadow receiveShadow>
        <meshStandardMaterial {...pbrProps(map)} map={map} {...(losa ? { metalness: 0, roughness: 1 } : CHAPA_LOOK)} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geo.ends} receiveShadow>
        <meshStandardMaterial {...pbrProps(siding)} map={siding} side={THREE.DoubleSide} {...(looks.exterior ? lookProps(looks.exterior) : SIDING_LOOK)} />
      </mesh>
      {/* Cenefa y cielorraso del alero (madera pintada) y cumbrera de chapa lisa. */}
      <mesh geometry={trim.fascia} castShadow receiveShadow>
        <meshStandardMaterial color={TRIM_COLOR} roughness={0.62} />
      </mesh>
      <mesh geometry={trim.soffit} receiveShadow>
        <meshStandardMaterial color={TRIM_COLOR} roughness={0.7} />
      </mesh>
      <mesh geometry={trim.ridge} castShadow receiveShadow>
        <meshStandardMaterial {...RIDGE_LOOK} />
      </mesh>
    </group>
  );
}
/**
 * Deck opcional pegado al frente, centrado en la puerta de entrada. Su cara superior queda por debajo del umbral de esa
 * puerta (`floorBase`). Solo existe en la escena cuando está activado, así que no carga texturas de más.
 */
function DeckScene({ c, cut }: { c: HouseConfig; cut: boolean }) {
  const woodMap = useMaterial("pisoPino"),
    door = c.openings.find((o) => o.floor === 0 && o.wall === DECK_WALL && OPENINGS_CATALOG[o.type].door),
    doorOffset = door ? door.offset : null,
    thickness = exteriorThickness(c.finish),
    // Por defecto el deck cubre todo el frente de la casa: el ancho sale del contorno actual.
    deck = useMemo(() => resolveDeck(c.deck, c.contour, thickness), [c.deck, c.contour, thickness]),
    placement = useMemo(
      () => deckPlacement(c.contour, thickness, deck, doorOffset),
      [c.contour, thickness, deck, doorOffset],
    );
  // El parrillero nace del suelo: si está, el deck (y su techo) se adaptan a él.
  const { obstacle } = useParrilleroInfo(c);
  if (!placement) return null;
  return (
    <DeckModel
      deck={deck}
      placement={placement}
      topY={deckTopY(floorBase(c))}
      woodMap={woodMap}
      showRoofSheet={!cut}
      obstacle={obstacle}
    />
  );
}
/**
 * Parrillero opcional de mampostería, al costado del frente. Va pegado al terreno, no al deck: existe aunque no haya deck y
 * nunca se levanta sobre él. Solo está en la escena cuando está agregado, así que no crea texturas de más.
 */
function ParrilleroScene({ c }: { c: HouseConfig }) {
  const { frame, pose, status, relation } = useParrilleroInfo(c),
    { side, finish, sink } = c.parrillero,
    setParrillero = useConfigurator((st) => st.setParrillero),
    selected = useConfigurator((st) => st.selectedId === "parrillero"),
    [rotPreview, setRotPreview] = useState<number | null>(null),
    // Dónde está (marco de la fachada) y dónde nace; la diferencia es lo que se guarda en el diseño (dx, dz).
    rects = useMemo(() => (frame ? parrilleroRects(side, frame.length, pose) : null), [frame, side, pose]),
    home = useMemo(() => (frame ? parrilleroRects(side, frame.length) : null), [frame, side]),
    center = useMemo(() => (frame && rects ? toWorld(frame, rects.center.x, rects.center.z) : { x: 0, z: 0 }), [frame, rects]),
    drag = useObjectDrag(
      "parrillero",
      center.x,
      center.z,
      relation.lift + 0.9,
      (p) => {
        if (!frame || !home) return;
        const f = toFrame(frame, p);
        setParrillero({ dx: f.x - home.center.x, dz: f.z - home.center.z });
      },
    );
  if (!frame || !rects) return null;
  const at = drag.preview ?? center,
    frameRot = Math.atan2(-frame.right.z, frame.right.x),
    // El giro de la vista previa usa el sentido de las escaleras (rotation-y = -rotación); el guardado, el de la escena.
    angle = rotPreview !== null ? -rotPreview : rects.angle;
  return (
    <>
      <group position={[at.x, 0, at.z]} rotation-y={frameRot + angle}>
        <ParrilleroModel
          side={side}
          finish={finish}
          sink={sink}
          invalid={!status.ok}
          selected={selected}
          lift={relation.lift}
          handlers={drag.handlers}
        />
      </group>
      {selected && (
        <group position={[at.x, relation.lift + 3.2, at.z]}>
          <StairRotateHandle
            rotation={-rects.angle}
            invalid={!status.ok}
            label="Girar el parrillero"
            y={0}
            onPreview={setRotPreview}
            onCommit={(r) => {
              // r va de 0 a 2π en el sentido de las escaleras: el giro guardado es el opuesto, en grados y de a 5°.
              setParrillero({ rot: Math.round((-r * 180) / Math.PI / PARRILLERO_PASO_GIRO) * PARRILLERO_PASO_GIRO });
              setRotPreview(null);
            }}
          />
        </group>
      )}
    </>
  );
}
/** Zócalo y techo de la construcción tradicional, con sus materiales (hormigón, revoque y membrana o chapa). */
function TradEnvelope({ c }: { c: HouseConfig }) {
  const concrete = useMaterial("hormigon"),
    plaster = useMaterial(FINISH_MATERIALS[c.finish].siding),
    roof = useMaterial(c.finish === "clasica" ? "membrana" : "chapaTrapezoidal"),
    looks = usePaintLooks(c.paint, c.finish);
  return <TraditionalEnvelope c={c} maps={{ concrete, plaster, roof }} plasterLook={looks.exterior} />;
}
/** Zócalos de una planta: de madera en las terminaciones de madera y pintados en las de paredes lisas. */
function Baseboards({ c, floor }: { c: HouseConfig; floor: number }) {
  const geometry = useMemo(
    () => baseboardGeometry(baseboards(c, floor)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo lo que cambia los ambientes, sus nombres (baños) y las puertas
    [c.contour, c.walls, c.openings, c.roomLabels, c.fixtures, floor],
  );
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial color={woodTrimColor(c.finish)} roughness={0.6} />
    </mesh>
  );
}
/**
 * Lo que hay adentro de la casa (piso, cielorraso, escaleras, barandas, mesadas, artefactos) se dibuja con un pequeño desplazamiento
 * de profundidad. Sin él, mirado desde afuera con la cámara alineada con una cara fina o de canto (el escalón, el piso a la altura de
 * la cámara), el suavizado de bordes de algunas placas la deja asomar como una raya fina a través de la pared exterior
 * (ver `applyInteriorBias`). Las paredes exteriores, el techo y la cerámica de los baños no entran acá.
 */
function InteriorBias({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    if (ref.current) applyInteriorBias(ref.current);
  });
  return <group ref={ref}>{children}</group>;
}
/** Contenido que solo se mira (la planta de abajo en las vistas con corte): ningún objeto responde al puntero ni se puede editar. */
function Inert({ on, children }: { on: boolean; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    if (!on) return;
    ref.current?.traverse((o) => {
      o.raycast = () => {};
    });
  });
  return <group ref={ref}>{children}</group>;
}
export function House({
  palette,
  dragging,
  setDragging,
}: {
  palette: ScenePalette;
  dragging: string | null;
  setDragging: (v: string | null) => void;
}) {
  const c = useConfigurator((s) => s.config),
    view = useConfigurator((s) => s.view),
    activeFloor = useConfigurator((s) => s.activeFloor),
    finish = FINISH_MATERIALS[c.finish],
    looks = usePaintLooks(c.paint, c.finish);
  const [stairPreview,setStairPreview]=useState<{id:string;p:Point}|null>(null);
  const previewStair=(id:string,p:Point|null)=>setStairPreview(p?{id,p}:null);
  const sceneStairs=c.stairs.map(s=>stairPreview?.id===s.id?{...s,...stairPreview.p}:s);
  const floorMap = useMaterial(finish.floor),
    interiorMap = useMaterial(finish.wall),
    ceilingMap = useMaterial(finish.ceiling),
    sidingMap = useMaterial(finish.siding),
    doorMap = useMaterial("machimbre"),
    cut = view === "interior" || view === "corte" || view === "planta",
    drawn = floorsToDraw(cut, activeFloor, c.floors),
    topDrawn = drawn[drawn.length - 1]?.floor ?? 0;
  return (
    <group position={[c.position.x, 0, c.position.z]} rotation-y={-c.rotation}>
      <Foundation c={c} />
      {drawn.map(({ floor, inert: below }) => {
        // En Interior, Corte y Planta se ve hasta la planta elegida: las de abajo siguen ahí (con su escalera, sus muros y
        // sus aberturas), solo que no se pueden tocar. Las de arriba se ocultan para poder mirar adentro.
        const incoming = sceneStairs
            .filter((s) => !s.exterior && s.floor === floor - 1)
            .map((s) => stairGeometry(s, FLOOR_STEP).hole),
          outgoing = sceneStairs
            .filter((s) => !s.exterior && s.floor === floor)
            .map((s) => stairGeometry(s, FLOOR_STEP).hole),
          rooms = detectRooms(c.contour, c.walls[floor] ?? []);
        return (
          <group key={floor} position-y={floorBase(c) + floor * FLOOR_STEP}>
            <Inert on={below}>
            <InteriorBias>
              <FloorSlab
                contour={c.contour}
                holes={incoming}
                map={floorMap}
                y={0}
                thickness={GEOMETRY.slabThickness}
              />
            </InteriorBias>
            <BathTiling c={c} floor={floor} />
            {designWalls(c, floor)
              .filter((w) => view !== "corte" || (w.id !== "edge-1" && w.id !== "edge-2"))
              .map((w) => (
                <Wall
                  key={w.id}
                  c={c}
                  wall={w.id as WallId}
                  floor={floor}
                  interiorMap={interiorMap}
                  sidingMap={sidingMap}
                  doorMap={doorMap}
                  looks={looks}
                  palette={palette}
                  dragging={dragging}
                  setDragging={setDragging}
                  inert={below}
                  isTop={floor === topDrawn}
                />
              ))}
            <InteriorBias>
            <Baseboards c={c} floor={floor} />
            {c.counters
              .filter((v) => v.floor === floor)
              .map((v) => (
                <CounterModel key={v.id} counter={v} palette={palette} />
              ))}
            {c.fixtures
              .filter((v) => v.floor === floor)
              .map((v) => (
                <FixtureModel key={v.id} fixture={v} palette={palette} />
              ))}
            {c.stairs
              .filter((v) => !v.exterior && v.floor === floor)
              .map((v) => (
                <StairModel key={v.id} stair={v} c={c} map={floorMap} palette={palette} onPreview={previewStair} />
              ))}
            {incoming.map((r, i) => {
              const lower = sceneStairs.filter(s=>!s.exterior&&s.floor===floor-1)[i];
              const continues = lower?.type==='caracol'&&sceneStairs.some(s=>!s.exterior&&s.floor===floor&&s.type==='caracol'&&Math.abs(s.x-lower.x)<1e-3&&Math.abs(s.z-lower.z)<1e-3);
              return continues ? null : <HoleRail key={i} ring={r} map={floorMap} stair={lower} />;
            })}
            {!cut && (
              <FloorSlab
                contour={c.contour}
                holes={outgoing}
                map={ceilingMap}
                y={wallHeightFor(floor, c.floors)}
                thickness={GEOMETRY.ceilingThickness}
              />
            )}
            </InteriorBias>
            </Inert>
            {view === "planta" &&
              floor === activeFloor &&
              rooms.map((r, i) => (
                <Html
                  key={r.id}
                  position={[r.center.x, 0.05, r.center.z]}
                  center
                  className="pointer-events-none"
                >
                  <span className="block whitespace-nowrap bg-background/85 px-2 py-1 text-center text-[10px] text-foreground">
                    {roomName(c, floor, r, i)}
                    <br />
                    {r.area.toFixed(2)} m²
                  </span>
                </Html>
              ))}
          </group>
        );
      })}
      {c.deck.enabled && <DeckScene c={c} cut={cut} />}
      {c.parrillero.enabled && <ParrilleroScene c={c} />}
      {c.stairs
        // Con el deck activo, la escalinata de la entrada se reemplaza por el deck (que ocupa su lugar).
        .filter((s) => s.exterior && !(c.deck.enabled && (s.wall ?? DECK_WALL) === DECK_WALL))
        .map((s) => (
          <StairModel key={s.id} stair={s} c={c} map={floorMap} palette={palette} onPreview={previewStair} />
        ))}
      {!cut && (systemOf(c.finish) === "tradicional" ? <TradEnvelope c={c} /> : <Roof c={c} />)}
      <SceneEditor accent={palette.accent} trim={palette.trim} invalid={palette.invalid} />
    </group>
  );
}


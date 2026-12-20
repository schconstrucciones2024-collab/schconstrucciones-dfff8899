import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import {
  LANDSCAPE,
  LANDSCAPE_BUDGET,
  bakeGroundMasks,
  scatterForest,
  scatterShrubs,
  scatterUndergrowth,
  terrainHeight,
  type ForestTree,
  type GroundMasks,
  type LandscapeLevel,
  type Plant,
  type Shrub,
} from "@/lib/landscape";
import { footprintWorld, signedDistance, type TreeKind } from "@/lib/vegetation";
import { useRenderFx } from "@/store/useRenderFx";
import { pbrProps } from "../pbr";
import { useHouseVolume } from "../useHouseVolume";
import { TEXTURE_TILE_M } from "./atlas";
import {
  createBarkMaterial,
  createFoliageDepthMaterial,
  createFoliageMaterial,
  createTerrainMaterial,
  loadFoliage,
  loadPBRSet,
  masksTexture,
  type FadeUniform,
  type PBRSet,
} from "./materials";
import { generateTree, plantGeometry, type TreeModel } from "./treeGeometry";

/**
 * Paisaje del visor: terreno con relieve, bosque de pinos y eucaliptos, butiás, arbustos, pastos y helechos.
 *
 * Todo se arma en el navegador a partir de `src/lib/landscape.ts` (relieve y reparto) y `treeGeometry.ts` (árboles),
 * con texturas escaneadas livianas de `public/paisaje/`. Se carga de a poco: primero la casa y el terreno; cuando el
 * navegador queda libre, el bosque. Cada especie usa pocos modelos distintos dibujados "en instancias" (una sola llamada
 * de dibujo para muchos árboles), con menos detalle a lo lejos.
 */

/** Desvanecido de lo que queda muy cerca de la cámara (m), compartido por todos los materiales del paisaje. */
export const landscapeFade: FadeUniform = { value: 4.5 };

/** Calidad del paisaje: la de render, sin Ultra en equipos limitados (celulares, pocos núcleos). */
export function useLandscapeLevel(): LandscapeLevel {
  const quality = useRenderFx((s) => s.quality);
  const limited = useRenderFx((s) => s.limits.limited);
  return limited && quality === "ultra" ? "alto" : quality;
}

/* ------------------------------------------------------------------------------------------------ datos */

export type LandscapeData = {
  level: LandscapeLevel;
  trees: ForestTree[];
  shrubs: Shrub[];
  plants: Plant[];
  masks: GroundMasks;
};
const dataCache = new Map<LandscapeLevel, LandscapeData>();

function buildData(level: LandscapeLevel): LandscapeData {
  const cached = dataCache.get(level);
  if (cached) return cached;
  const b = LANDSCAPE_BUDGET[level];
  const trees = scatterForest(b.trees);
  const shrubs = scatterShrubs(b.shrubs, trees);
  const masks = bakeGroundMasks(trees, shrubs);
  const plants = scatterUndergrowth(b.tufts, b.ferns, masks);
  const data = { level, trees, shrubs, plants, masks };
  dataCache.set(level, data);
  return data;
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};
/** Corre `fn` cuando el navegador queda libre (o enseguida si no hay forma de saberlo). */
function whenIdle(fn: () => void, timeout = 600): () => void {
  const w = window as IdleWindow;
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(fn, { timeout });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(fn, 60);
  return () => window.clearTimeout(id);
}

/** Datos del paisaje (relieve, árboles, matas, mapas del suelo). `null` mientras se calculan, sin trabar la primera vista. */
export function useLandscapeData(level: LandscapeLevel): LandscapeData | null {
  const initialized = useRenderFx((s) => s.initialized);
  const [data, setData] = useState<LandscapeData | null>(() => dataCache.get(level) ?? null);
  useEffect(() => {
    const cached = dataCache.get(level);
    if (cached) {
      setData(cached);
      return;
    }
    // la calidad definitiva se decide al montar el visor: se espera a saberla para no calcular dos veces
    if (!initialized) return;
    return whenIdle(() => setData(buildData(level)));
  }, [level, initialized]);
  return data && data.level === level ? data : (dataCache.get(level) ?? null);
}

/* ------------------------------------------------------------------------------------------------ materiales */

export type LandscapeAssets = {
  leaves: Record<TreeKind, THREE.MeshStandardMaterial>;
  depth: Record<TreeKind, THREE.MeshDepthMaterial>;
  wood: Record<Exclude<TreeKind, "arbusto">, THREE.MeshStandardMaterial>;
  grass: THREE.MeshStandardMaterial;
};
const assetCache = new Map<boolean, Promise<LandscapeAssets>>();

/** Texturas y materiales de árboles y pastos (se descargan una vez y los comparten el bosque y los árboles plantados). */
function loadAssets(small: boolean): Promise<LandscapeAssets> {
  let p = assetCache.get(small);
  if (!p) {
    p = Promise.all([
      loadFoliage("follaje-pino", small),
      loadFoliage("follaje-eucalipto", small),
      loadFoliage("hoja-palmera", small),
      loadFoliage("follaje-arbusto", small),
      loadFoliage("pastos", small),
      loadPBRSet("corteza-pino", small),
      loadPBRSet("corteza-eucalipto", small),
      loadPBRSet("corteza-palmera", small),
    ]).then(([pino, eucalipto, palmera, arbusto, pastos, cPino, cEuc, cPalm]) => {
      const leaf = (t: THREE.Texture, o?: Parameters<typeof createFoliageMaterial>[2]) =>
        createFoliageMaterial(t, landscapeFade, o);
      return {
        // el color de cada follaje se ajusta al de la especie (las fotos de las hojas son de otras plantas parecidas)
        leaves: {
          pino: leaf(pino, { color: "#a8c486" }),
          eucalipto: leaf(eucalipto, { roughness: 0.62, translucency: 0.26, color: "#c9d6b8" }),
          palmera: leaf(palmera, { roughness: 0.6, translucency: 0.28, color: "#dfe3cf" }),
          arbusto: leaf(arbusto, { roughness: 0.7, color: "#d6dccb" }),
        },
        depth: {
          pino: createFoliageDepthMaterial(pino),
          eucalipto: createFoliageDepthMaterial(eucalipto),
          palmera: createFoliageDepthMaterial(palmera),
          arbusto: createFoliageDepthMaterial(arbusto),
        },
        wood: {
          pino: createBarkMaterial(cPino, landscapeFade),
          eucalipto: createBarkMaterial(cEuc, landscapeFade),
          palmera: createBarkMaterial(cPalm, landscapeFade),
        },
        grass: leaf(pastos, { wrap: 0.7, translucency: 0.22, roughness: 0.85 }),
      };
    });
    p.catch(() => assetCache.delete(small));
    assetCache.set(small, p);
  }
  return p;
}

export function useLandscapeAssets(small: boolean): LandscapeAssets | null {
  const [assets, setAssets] = useState<{ small: boolean; a: LandscapeAssets } | null>(null);
  useEffect(() => {
    let alive = true;
    loadAssets(small)
      .then((a) => alive && setAssets({ small, a }))
      .catch((error: unknown) =>
        console.warn("[paisaje] No se pudieron cargar las texturas del paisaje.", error),
      );
    return () => {
      alive = false;
    };
  }, [small]);
  return assets && assets.small === small ? assets.a : null;
}

/* ------------------------------------------------------------------------------------------------ modelos */

/** Semilla de cada modelo: cada especie tiene varios, distintos entre sí. */
const seedOf = (kind: TreeKind, variant: number) =>
  ({ pino: 101, eucalipto: 211, palmera: 307, arbusto: 401 })[kind] + variant * 13;

const modelCache = new Map<string, TreeModel>();
/** Modelo del bosque (se arma una vez y lo usan todas sus instancias). */
export function forestModel(kind: TreeKind, variant: number, detail: 0 | 1 | 2): TreeModel {
  const key = `${kind}:${variant}:${detail}`;
  let m = modelCache.get(key);
  if (!m) {
    m = generateTree(kind, seedOf(kind, variant), { detail, form: "bosque" });
    modelCache.set(key, m);
  }
  return m;
}

/* ------------------------------------------------------------------------------------------------ terreno */

/**
 * Malla del terreno: anillos alrededor del centro, más juntos cerca del claro y cada vez más abiertos hacia el horizonte
 * (hasta `LANDSCAPE.radius`). UV en metros, como el resto de los suelos del visor.
 */
export function terrainGeometry(cell: number, segments: number): THREE.BufferGeometry {
  const radii: number[] = [];
  let r = 26;
  radii.push(r);
  while (r < LANDSCAPE.radius) {
    r = Math.min(LANDSCAPE.radius, r + Math.max(cell, r * 0.045));
    radii.push(r);
  }
  const pos: number[] = [0, 0, 0],
    uv: number[] = [0, 0],
    idx: number[] = [];
  for (const rr of radii)
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * Math.PI * 2,
        x = Math.cos(a) * rr,
        z = Math.sin(a) * rr;
      pos.push(x, terrainHeight(x, z), z);
      uv.push(x, -z);
    }
  for (let j = 0; j < segments; j++) idx.push(0, 1 + ((j + 1) % segments), 1 + j);
  for (let i = 0; i < radii.length - 1; i++)
    for (let j = 0; j < segments; j++) {
      const a = 1 + i * segments + j,
        b = 1 + i * segments + ((j + 1) % segments),
        c = 1 + (i + 1) * segments + j,
        d = 1 + (i + 1) * segments + ((j + 1) % segments);
      idx.push(a, b, d, a, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(
    pos.length / 3 > 65535
      ? new THREE.Uint32BufferAttribute(idx, 1)
      : new THREE.Uint16BufferAttribute(idx, 1),
  );
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

const FAR_COLOR = { pasto: new THREE.Color("#2f3b26"), arena: new THREE.Color("#3a4129") };
const MEADOW_TINT = {
  pasto: new THREE.Color(1.1, 1.04, 0.82),
  arena: new THREE.Color(1.02, 1, 0.94),
};
/** La arena escaneada, a pleno sol y con el cielo abierto, queda casi blanca: con el paisaje se la lleva a un beige natural. */
const BASE_TINT = { pasto: new THREE.Color(1, 1, 1), arena: new THREE.Color(0.78, 0.72, 0.62) };
const SEGMENTS: Record<LandscapeLevel, number> = { economico: 160, alto: 256, ultra: 320 };

/**
 * Terreno con relieve: el claro del lote es plano (y = 0, como siempre) y alrededor el suelo sube en lomas. Usa el mismo
 * pasto o arena del lote (`baseMap`, con sus mapas de relieve y rugosidad) y lo funde con la hojarasca del bosque.
 */
export function Terrain({
  ground,
  baseMap,
}: {
  ground: "pasto" | "arena";
  baseMap: THREE.Texture;
}) {
  const level = useLandscapeLevel();
  const data = useLandscapeData(level);
  const budget = LANDSCAPE_BUDGET[level];
  const small = budget.texture === 512;
  const geometry = useMemo(
    () => terrainGeometry(budget.terrainCell, SEGMENTS[level]),
    [budget.terrainCell, level],
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  const [soil, setSoil] = useState<{ key: string; set: PBRSet } | null>(null);
  const soilKey = `${ground}|${small}`;
  useEffect(() => {
    let alive = true;
    loadPBRSet(ground === "arena" ? "suelo-arena" : "suelo-bosque", small, 8)
      .then((set) => alive && setSoil({ key: soilKey, set }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [ground, small, soilKey]);
  const masks = useMemo(
    () => masksTexture(data?.masks.data ?? null, data?.masks.size ?? 1),
    [data],
  );
  useEffect(() => () => masks.dispose(), [masks]);
  const soilSet = soil && soil.key === soilKey ? soil.set : null;
  const material = useMemo(
    () =>
      createTerrainMaterial({ map: baseMap, ...pbrProps(baseMap) }, soilSet, masks, {
        soilTile: TEXTURE_TILE_M[ground === "arena" ? "suelo-arena" : "suelo-bosque"],
        maskExtent: LANDSCAPE.maskExtent,
        forestOuter: LANDSCAPE.forestOuter,
        farColor: FAR_COLOR[ground],
        meadowTint: MEADOW_TINT[ground],
        baseTint: BASE_TINT[ground],
        grassVariation: ground === "pasto" ? 1 : 0,
      }),
    [baseMap, soilSet, masks, ground],
  );
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} receiveShadow raycast={() => null} />;
}

/* ------------------------------------------------------------------------------------------------ instancias */

type Placed = {
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
  lean?: number;
  leanDir?: number;
  tint: number;
};

/** Muchas copias de un mismo modelo, cada una en su lugar, girada, escalada, inclinada y con su tono. */
function Instances({
  geometry,
  material,
  items,
  tint,
  sink = 0.12,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: Placed[];
  /** Cuánto cambia el tono entre una copia y otra (0 = nada). */
  tint: number;
  sink?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      s = new THREE.Vector3(),
      p = new THREE.Vector3(),
      c = new THREE.Color();
    items.forEach((t, i) => {
      const lean = t.lean ?? 0,
        dir = t.leanDir ?? 0;
      e.set(Math.cos(dir) * lean, t.rot, Math.sin(dir) * lean, "YXZ");
      q.setFromEuler(e);
      m.compose(p.set(t.x, t.y - sink * t.scale, t.z), q, s.setScalar(t.scale));
      mesh.setMatrixAt(i, m);
      if (tint > 0) {
        const k = t.tint * tint;
        c.setRGB(1 + k * 0.6, 1 + k * 0.25, 1 - k * 0.5);
        mesh.setColorAt(i, c);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [items, tint, sink, invalidate]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, items.length]}
      frustumCulled
      raycast={() => null}
    />
  );
}

/* ------------------------------------------------------------------------------------------------ bosque */

type Group = { key: string; kind: TreeKind; model: TreeModel; items: Placed[] };

/** Agrupa árboles por especie, modelo y nivel de detalle (según la distancia al centro del claro). */
function groupTrees(
  trees: (ForestTree | (Shrub & { kind: "arbusto" }))[],
  lod0: number,
  lod1: number,
): Group[] {
  const groups = new Map<string, Group>();
  for (const t of trees) {
    const detail = t.dist < lod0 ? 0 : t.dist < lod1 ? 1 : 2;
    const key = `${t.kind}:${t.variant}:${detail}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, kind: t.kind, model: forestModel(t.kind, t.variant, detail), items: [] };
      groups.set(key, g);
    }
    g.items.push(t);
  }
  return [...groups.values()];
}

/** Matas de pasto (verde o seco) y helechos. */
const PLANT_MODELS = {
  pasto: () => plantGeometry(0, 1.25, 0.62),
  pastoB: () => plantGeometry(1, 1.15, 0.55),
  seco: () => plantGeometry(3, 1.05, 0.66),
  helecho: () => plantGeometry(2, 1.15, 0.95),
};
const plantCache = new Map<keyof typeof PLANT_MODELS, THREE.BufferGeometry>();
const plantModel = (k: keyof typeof PLANT_MODELS) => {
  let g = plantCache.get(k);
  if (!g) {
    g = PLANT_MODELS[k]();
    plantCache.set(k, g);
  }
  return g;
};

/**
 * Bosque, arbustos y sotobosque alrededor del claro. No proyectan sombra (quedan fuera del alcance de la sombra del sol,
 * que se concentra en la casa): el suelo ya lleva la sombra de las copas.
 */
export function Forest({ ground }: { ground: "pasto" | "arena" }) {
  const level = useLandscapeLevel();
  const budget = LANDSCAPE_BUDGET[level];
  const data = useLandscapeData(level);
  const assets = useLandscapeAssets(budget.texture === 512);
  const house = useHouseVolume();
  const [ready, setReady] = useState<LandscapeLevel | null>(null);
  // los modelos se arman cuando el navegador queda libre (no traban la primera vista de la casa)
  useEffect(() => {
    if (!data) return;
    return whenIdle(() => {
      groupTrees(data.trees, budget.lod0, budget.lod1);
      setReady(level);
    });
  }, [data, level, budget.lod0, budget.lod1]);
  const groups = useMemo(() => {
    if (!data || ready !== level) return [];
    const shrubs = data.shrubs.map((s) => ({ ...s, kind: "arbusto" as const }));
    return groupTrees([...data.trees, ...shrubs], budget.lod0, budget.lod1);
  }, [data, ready, level, budget.lod0, budget.lod1]);
  // Las matas nunca quedan dentro de la casa (que puede moverse dentro del lote).
  const plants = useMemo(() => {
    if (!data || ready !== level) return null;
    const ring = house.contour.length >= 3 ? footprintWorld(house) : null;
    const out = {
      pasto: [] as Placed[],
      pastoB: [] as Placed[],
      seco: [] as Placed[],
      helecho: [] as Placed[],
    };
    for (const p of data.plants) {
      if (ring && signedDistance(p, ring).d < 2.5) continue;
      if (p.kind === "helecho") out.helecho.push(p);
      else if (p.kind === "pasto-seco" || (ground === "arena" && p.tint > -0.3)) out.seco.push(p);
      else (p.tint > 0 ? out.pasto : out.pastoB).push(p);
    }
    return out;
  }, [data, ready, level, house, ground]);
  if (!assets || !groups.length) return null;
  return (
    <group>
      {groups.map((g) => (
        <group key={g.key}>
          {g.model.wood && g.kind !== "arbusto" && (
            <Instances
              geometry={g.model.wood}
              material={assets.wood[g.kind]}
              items={g.items}
              tint={0}
              sink={0.15}
            />
          )}
          <Instances
            geometry={g.model.leaves}
            material={assets.leaves[g.kind]}
            items={g.items}
            tint={g.kind === "arbusto" ? 0.12 : 0.09}
            sink={g.kind === "arbusto" ? 0.08 : 0.15}
          />
        </group>
      ))}
      {plants &&
        (Object.keys(plants) as (keyof typeof plants)[]).map((k) =>
          plants[k].length ? (
            <Instances
              key={k}
              geometry={plantModel(k)}
              material={assets.grass}
              items={plants[k]}
              tint={0.16}
              sink={0.02}
            />
          ) : null,
        )}
    </group>
  );
}

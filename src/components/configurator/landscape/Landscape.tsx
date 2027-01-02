import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import {
  CORTADERAS,
  LANDSCAPE,
  LANDSCAPE_BUDGET,
  hornearMapas,
  sampleMask,
  scatterCortaderas,
  scatterForest,
  scatterShrubs,
  scatterUndergrowth,
  type Bioma,
  type BiomaId,
  type EspecieDeCosta,
  type ForestKind,
  type ForestTree,
  type GroundMasks,
  type LandscapeBudget,
  type LandscapeLevel,
  type Plant,
  type Shrub,
} from "@/lib/landscape";
import { BIOMAS } from "@/lib/biomas";
import { repartirRocas, sombrasDeRocas, type Roca } from "@/lib/rocas";
import { quedaDePlanta } from "@/lib/despeje";
import { CROWN_RADIUS } from "@/lib/landscape";
import {
  alPaisaje,
  escenarioDe,
  type Escenario,
  type EscenarioId,
  type Giro,
  type Tinte,
} from "@/config/escenarios";
import { footprintWorld, signedDistance, treeInfo, type Tree } from "@/lib/vegetation";
import type { HouseVolume } from "@/lib/cameraViews";
import type { MaterialSet } from "@/config/materials";
import { deUna, type Tarea } from "@/lib/tandas";
import { llanoEn } from "@/lib/apoyo";
import { useEntorno } from "@/store/useEntorno";
import { useRenderFx } from "@/store/useRenderFx";
import { loadPBR, pbrProps } from "../pbr";
import { useHouseVolume, useVolumenDeMalla } from "../useHouseVolume";
import { useMaterial } from "../useMaterial";
import { CESPED_FILL, TEXTURE_TILE_M, type SoilTexture } from "./atlas";
import { giroRad, useEscenarioVisto, useLandscapeLevel } from "./escenarioVisto";
import { mallasDeGranito } from "./granitoMalla";
import { armarMarAbierto } from "./marArmado";
import { mallasDePueblo } from "./puebloGeometria";
import { cargarFotosDelPueblo } from "./puebloMaterial";
import { MACIZO, cambioLaSombra, proyectar } from "./sombraLejana";
import { enTandas, idle, whenIdle } from "./libre";
import { apoyarCasa, mallaDeCosta } from "./mallaDeCosta";
import { cargarRocas } from "./rocasModelo";
import { useApoyo } from "./useApoyo";
import {
  createBarkMaterial,
  createFoliageDepthMaterial,
  createFoliageMaterial,
  createTerrainMaterial,
  loadFoliage,
  loadPBRSet,
  masksTexture,
  type Despeje,
  type PBRSet,
  type TinteSuelo,
} from "./materials";
import {
  cortaderaGeometry,
  generateTree,
  mataGeometry,
  plantGeometry,
  tuftGeometry,
  type TreeDetail,
  type TreeModel,
} from "./treeGeometry";

/**
 * Entorno 3D del visor: terreno con relieve, árboles, arbustos, pastos y helechos del paisaje elegido (claro, pradera,
 * costa, Punta del Diablo o monte; el mar está en `Mar.tsx` y las rocas, en `Rocas.tsx`).
 *
 * Todo se arma en el navegador a partir de `src/lib/landscape.ts` y `biomas.ts` (relieve y reparto) y `treeGeometry.ts`
 * (árboles), con texturas escaneadas livianas de `public/paisaje/`. Se carga de a poco: primero la casa y el terreno;
 * cuando el navegador queda libre, el bosque. Cada especie usa pocos modelos distintos dibujados "en instancias" (una sola
 * llamada de dibujo para muchos árboles), con menos detalle a lo lejos.
 */

export { giroRad, useEscenarioVisto, useLandscapeLevel };

/** Hasta qué distancia de la cámara se desvanece la vegetación (m): girando alrededor de la casa y caminando entre los árboles. */
const CERCA = { vista: 4.5, paseo: 1.3 } as const;
/** Lo que se aparta para no tapar la vista: lo pegado a la cámara y lo que queda justo delante de la casa. */
const despeje: Despeje = {
  cerca: { value: CERCA.vista },
  casa: { value: new THREE.Vector4(0, 0, 0, 0) },
  malla: { value: new THREE.Vector4(0, 0, 0, 0) },
  plantados: { value: 1 },
};
/** Las rocas también se apartan al girar alrededor de la casa, pero al caminar no: se trepan. */
export const despejeRocas: Despeje = { ...despeje, cerca: { value: CERCA.vista } };
/** Los pastos de médano son bajos y no llegan a tapar la casa: solo se apartan los que quedan contra la cámara. */
const despejePastos: Despeje = {
  ...despeje,
  casa: { value: new THREE.Vector4(0, 0, 0, 0) },
  malla: { value: new THREE.Vector4(0, 0, 0, 0) },
};

/* ------------------------------------------------------------------------------------------------ datos */

/** Presupuesto de vegetación de una calidad, ajustado a lo que lleva cada bioma. */
export function presupuesto(level: LandscapeLevel, bioma: Bioma): LandscapeBudget {
  const b = LANDSCAPE_BUDGET[level],
    { trees, shrubs, tufts, ferns } = bioma.amount;
  return {
    ...b,
    trees: Math.round(b.trees * trees),
    shrubs: Math.round(b.shrubs * shrubs),
    tufts: Math.round(b.tufts * tufts),
    ferns: Math.round(b.ferns * ferns),
    lod0: b.lod0 * bioma.lod,
    lod1: b.lod1 * bioma.lod,
  };
}

export type LandscapeData = {
  bioma: BiomaId;
  level: LandscapeLevel;
  trees: ForestTree[];
  shrubs: Shrub[];
  plants: Plant[];
  rocas: Roca[];
  masks: GroundMasks;
};
const dataCache = new Map<string, LandscapeData>();
const claveDatos = (bioma: BiomaId, level: LandscapeLevel) => `${bioma}:${level}`;

/** Reparte todo lo que lleva un paisaje. En tandas, porque en algunos lleva más de un segundo. */
function* armarDatos(bioma: Bioma, level: LandscapeLevel): Tarea<LandscapeData> {
  const key = claveDatos(bioma.id, level),
    cached = dataCache.get(key);
  if (cached) return cached;
  const b = presupuesto(level, bioma);
  const trees = scatterForest(b.trees, bioma);
  yield;
  const shrubs = scatterShrubs(b.shrubs, trees, bioma);
  yield;
  const rocas = repartirRocas(bioma, level);
  yield;
  const masks = yield* hornearMapas(
    trees,
    shrubs,
    bioma.mapas ? (level === "economico" ? 384 : 640) : 256,
    bioma,
    sombrasDeRocas(rocas),
  );
  const plants = [
    ...scatterUndergrowth(b.tufts, b.ferns, masks, bioma),
    ...scatterCortaderas(CORTADERAS[level], trees, shrubs, bioma),
  ];
  const data = { bioma: bioma.id, level, trees, shrubs, plants, rocas, masks };
  dataCache.set(key, data);
  return data;
}

/** Datos del paisaje (relieve, árboles, matas, mapas del suelo). `null` mientras se calculan, sin trabar la primera vista. */
export function useLandscapeData(bioma: Bioma, level: LandscapeLevel): LandscapeData | null {
  const initialized = useRenderFx((s) => s.initialized);
  const key = claveDatos(bioma.id, level);
  const [data, setData] = useState<LandscapeData | null>(() => dataCache.get(key) ?? null);
  useEffect(() => {
    const cached = dataCache.get(key);
    if (cached) {
      setData(cached);
      return;
    }
    // la calidad definitiva se decide al montar el visor: se espera a saberla para no calcular dos veces
    if (!initialized) return;
    let sigue = true;
    const soltar = whenIdle(() => {
      void enTandas(armarDatos(bioma, level), () => sigue).then((d) => d && setData(d));
    });
    return () => {
      sigue = false;
      soltar();
    };
  }, [key, bioma, level, initialized]);
  return data && claveDatos(data.bioma, data.level) === key ? data : (dataCache.get(key) ?? null);
}

/* ------------------------------------------------------------------------------------------------ materiales */

/** Por especie. Las de la costa están solo en el entorno que las lleva. */
type PorEspecie<T> = Record<Exclude<ForestKind, EspecieDeCosta>, T> &
  Partial<Record<EspecieDeCosta, T>>;
export type LandscapeAssets = {
  leaves: PorEspecie<THREE.MeshStandardMaterial>;
  depth: PorEspecie<THREE.MeshDepthMaterial>;
  /** `null`: no tiene tronco a la vista. */
  wood: PorEspecie<THREE.MeshStandardMaterial | null>;
  /** Helechos y pastos altos de hoja fina; los de la costa, solo donde los hay. */
  ferns: THREE.MeshStandardMaterial;
  tufts: THREE.MeshStandardMaterial;
  deCosta?: THREE.MeshStandardMaterial;
};
const assetCache = new Map<boolean, Promise<LandscapeAssets>>(),
  assetsDeCosta = new Map<boolean, Promise<LandscapeAssets>>();

/** Los de siempre más las acacias, los pinos y los eucaliptos de los médanos y los pastos de la costa. */
function loadAssetsDeCosta(small: boolean): Promise<LandscapeAssets> {
  let p = assetsDeCosta.get(small);
  if (!p) {
    p = Promise.all([
      loadAssets(small),
      loadFoliage("follaje-pino", small),
      loadFoliage("follaje-acacia", small),
      loadFoliage("pastos-costa", small),
    ]).then(([a, pino, acacia, pastos]) => {
      const hojas = {
          acacia: createFoliageMaterial(acacia, despeje, {
            wrap: 0.55,
            roughness: 0.66,
            translucency: 0.24,
            color: new THREE.Color(0.57, 0.43, 0.38),
          }),
          pinoCosta: createFoliageMaterial(pino, despeje, {
            wrap: 0.62,
            translucency: 0.36,
            color: new THREE.Color(1.1, 1.26, 0.7),
            alto: treeInfo("pino").height,
          }),
          eucaliptoCosta: createFoliageMaterial(acacia, despeje, {
            wrap: 0.55,
            roughness: 0.6,
            translucency: 0.3,
            color: new THREE.Color(0.82, 0.88, 0.86),
            alto: treeInfo("eucalipto").height,
          }),
        },
        recorte = createFoliageDepthMaterial(acacia);
      return {
        ...a,
        leaves: { ...a.leaves, ...hojas },
        depth: { ...a.depth, acacia: recorte, eucaliptoCosta: recorte, pinoCosta: a.depth.pino },
        wood: {
          ...a.wood,
          acacia: a.wood.nativo,
          pinoCosta: a.wood.pino,
          eucaliptoCosta: a.wood.eucalipto,
        },
        deCosta: createFoliageMaterial(pastos, despejePastos, {
          wrap: 0.55,
          translucency: 0.34,
          roughness: 0.85,
          lleno: 0.05,
          alPie: true,
        }),
      };
    });
    p.catch(() => assetsDeCosta.delete(small));
    assetsDeCosta.set(small, p);
  }
  return p;
}

/** Texturas y materiales de árboles y pastos (se descargan una vez y los comparten el bosque y los árboles plantados). */
function loadAssets(small: boolean): Promise<LandscapeAssets> {
  let p = assetCache.get(small);
  if (!p) {
    p = Promise.all([
      loadFoliage("follaje-pino", small),
      loadFoliage("follaje-eucalipto", small),
      loadFoliage("hoja-palmera", small),
      loadFoliage("follaje-arbusto", small),
      loadFoliage("follaje-nativo", small),
      loadFoliage("pastos", small),
      loadFoliage("pastos-finos", small),
      loadPBRSet("corteza-pino", small),
      loadPBRSet("corteza-eucalipto", small),
      loadPBRSet("corteza-palmera", small),
    ]).then(([pino, eucalipto, palmera, arbusto, nativo, pastos, finos, cPino, cEuc, cPalm]) => {
      const leaf = (t: THREE.Texture, o?: Parameters<typeof createFoliageMaterial>[2]) =>
        createFoliageMaterial(t, despeje, o);
      return {
        // el color de cada follaje se ajusta al de la especie (las fotos de las hojas son de otras plantas parecidas)
        leaves: {
          pino: leaf(pino, { color: "#a8c486", alto: treeInfo("pino").height }),
          eucalipto: leaf(eucalipto, {
            roughness: 0.62,
            translucency: 0.26,
            color: "#c9d6b8",
            alto: treeInfo("eucalipto").height,
          }),
          palmera: leaf(palmera, {
            roughness: 0.6,
            translucency: 0.28,
            color: "#dfe3cf",
            alto: treeInfo("palmera").height,
          }),
          arbusto: leaf(arbusto, { roughness: 0.7, color: "#d6dccb" }),
          nativo: leaf(nativo, { roughness: 0.72, translucency: 0.24, color: "#cfd8c0" }),
        },
        depth: {
          pino: createFoliageDepthMaterial(pino),
          eucalipto: createFoliageDepthMaterial(eucalipto),
          palmera: createFoliageDepthMaterial(palmera),
          arbusto: createFoliageDepthMaterial(arbusto),
          nativo: createFoliageDepthMaterial(nativo),
        },
        wood: {
          pino: createBarkMaterial(cPino, despeje, { alto: treeInfo("pino").height }),
          eucalipto: createBarkMaterial(cEuc, despeje, { alto: treeInfo("eucalipto").height }),
          palmera: createBarkMaterial(cPalm, despeje, { alto: treeInfo("palmera").height }),
          arbusto: null,
          // corteza gris parda, sin el naranja del pino
          nativo: createBarkMaterial(cPino, despeje, { color: "#b9bdb4" }),
        },
        ferns: leaf(pastos, { wrap: 0.7, translucency: 0.22, roughness: 0.85 }),
        tufts: leaf(finos, {
          wrap: 0.5,
          translucency: 0.3,
          roughness: 0.8,
          lleno: 0.03,
          alPie: true,
        }),
      };
    });
    p.catch(() => assetCache.delete(small));
    assetCache.set(small, p);
  }
  return p;
}

/** `deCosta`: suma las plantas de los médanos. */
export function useLandscapeAssets(small: boolean, deCosta: boolean): LandscapeAssets | null {
  const key = `${small}:${deCosta}`,
    [assets, setAssets] = useState<{ key: string; a: LandscapeAssets } | null>(null);
  useEffect(() => {
    let alive = true;
    (deCosta ? loadAssetsDeCosta : loadAssets)(small)
      .then((a) => alive && setAssets({ key, a }))
      .catch((error: unknown) =>
        console.warn("[paisaje] No se pudieron cargar las texturas del paisaje.", error),
      );
    return () => {
      alive = false;
    };
  }, [small, deCosta, key]);
  return assets && assets.key === key ? assets.a : null;
}

/** Material de las cortaderas: se descarga solo con el entorno que las tiene. */
let cortaderas: { small: boolean; p: Promise<THREE.MeshStandardMaterial> } | null = null;
function loadCortaderas(small: boolean): Promise<THREE.MeshStandardMaterial> {
  if (cortaderas?.small === small) return cortaderas.p;
  const p = loadFoliage("cortadera", small).then((t) =>
    createFoliageMaterial(t, despeje, {
      wrap: 0.6,
      translucency: 0.4,
      roughness: 0.85,
      lleno: 0.06,
      alPie: true,
    }),
  );
  cortaderas = { small, p };
  p.catch(() => (cortaderas = null));
  return p;
}
function useCortaderas(hay: boolean, small: boolean): THREE.MeshStandardMaterial | null {
  const [m, setM] = useState<THREE.MeshStandardMaterial | null>(null);
  useEffect(() => {
    if (!hay) return;
    let vive = true;
    loadCortaderas(small)
      .then((x) => vive && setM(x))
      .catch(() => undefined);
    return () => {
      vive = false;
    };
  }, [hay, small]);
  return hay ? m : null;
}

/* ------------------------------------------------------------------------------------------------ modelos */

/** Semilla de cada modelo: cada especie tiene varios, distintos entre sí. */
const seedOf = (kind: ForestKind, variant: number) =>
  ({
    pino: 101,
    eucalipto: 211,
    palmera: 307,
    arbusto: 401,
    nativo: 503,
    acacia: 601,
    pinoCosta: 701,
    eucaliptoCosta: 811,
  })[kind] +
  variant * 13;

const modelCache = new Map<string, TreeModel>();
/** Modelo del bosque (se arma una vez y lo usan todas sus instancias). */
export function forestModel(kind: ForestKind, variant: number, detail: TreeDetail): TreeModel {
  const key = `${kind}:${variant}:${detail}`;
  let m = modelCache.get(key);
  if (!m) {
    m = generateTree(kind, seedOf(kind, variant), { detail, form: "bosque" });
    modelCache.set(key, m);
  }
  return m;
}

/* ------------------------------------------------------------------------------------------------ preparación */

/** Suelo del visor que usa cada tipo de suelo del lote o del lugar. */
type Suelo = "pasto" | "arena";
const sueloDe = (e: Escenario, lote: Suelo): Suelo =>
  e.suelo === "lote"
    ? lote
    : e.suelo === "mixto"
      ? lote === "arena"
        ? "pasto"
        : "arena"
      : e.suelo;
const hojarascaDe = (e: Escenario, lote: Suelo): SoilTexture =>
  e.hojarasca === "lote" ? (lote === "arena" ? "suelo-arena" : "suelo-bosque") : e.hojarasca;

/**
 * Deja listo un entorno antes de mostrarlo (texturas, reparto de plantas, malla del terreno y modelos de los árboles), en
 * tandas cortas para que el visor siga respondiendo.
 */
export async function prepararEntorno(
  id: EscenarioId,
  level: LandscapeLevel,
  lote: Suelo,
  sigue: () => boolean,
): Promise<void> {
  const bioma = BIOMAS[id],
    escenario = escenarioDe(id),
    small = LANDSCAPE_BUDGET[level].texture === 512,
    suelo = loadPBR(
      sueloDe(escenario, lote) satisfies MaterialSet,
      window.matchMedia("(max-width:767px)").matches,
    );
  try {
    await Promise.all([
      (bioma.acacias ? loadAssetsDeCosta : loadAssets)(small),
      loadPBRSet(hojarascaDe(escenario, lote), small, 8),
      suelo.promise,
      bioma.rocas ? cargarRocas() : null,
      bioma.cortaderas ? loadCortaderas(small) : null,
      bioma.pueblo ? cargarFotosDelPueblo(small) : null,
    ]);
    await idle();
    if (!sigue()) return;
    const data = await enTandas(armarDatos(bioma, level), sigue);
    if (!data) return;
    await idle();
    if (!sigue()) return;
    if (!(await enTandas(mallaTerreno(bioma, level), sigue))) return;
    if (bioma.piedra && !(await enTandas(mallasDeGranito(bioma, level), sigue))) return;
    if (bioma.mar?.oleaje && !(await enTandas(armarMarAbierto(bioma, level), sigue))) return;
    if (bioma.pueblo && !(await enTandas(mallasDePueblo(bioma, level !== "economico"), sigue)))
      return;
    const faltan = new Set(
      [...data.trees, ...data.shrubs.map((s) => ({ ...s, kind: "arbusto" as const }))].flatMap(
        (t) => [0, 1, 2].map((d) => `${t.kind}:${t.variant}:${d}`),
      ),
    );
    for (const key of faltan) {
      if (modelCache.has(key)) continue;
      const [kind, variant, detail] = key.split(":") as [ForestKind, string, string];
      await idle(120);
      if (!sigue()) return;
      forestModel(kind, Number(variant), Number(detail) as TreeDetail);
    }
  } finally {
    // el visor toma el mismo suelo enseguida; se suelta con margen para no descargarlo dos veces
    window.setTimeout(suelo.release, 4000);
  }
}

/* ------------------------------------------------------------------------------------------------ terreno */

/**
 * Malla del terreno: anillos alrededor del centro, más juntos cerca del claro y cada vez más abiertos hacia el horizonte
 * (hasta `LANDSCAPE.radius`). UV en metros, como el resto de los suelos del visor. `campo` lleva, por vértice, cuánto monte
 * y cuánto pastizal hay a lo lejos.
 */
export function terrainGeometry(
  cell: number,
  segments: number,
  bioma: Bioma = BIOMAS.claro,
): THREE.BufferGeometry {
  const radii: number[] = [];
  let r = 26;
  radii.push(r);
  while (r < LANDSCAPE.radius) {
    r = Math.min(LANDSCAPE.radius, r + Math.max(cell, r * (r < 115 ? 0.026 : 0.05)));
    radii.push(r);
  }
  const pos: number[] = [0, 0, 0],
    uv: number[] = [0, 0],
    campo: number[] = [0, 0],
    idx: number[] = [];
  for (const rr of radii)
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * Math.PI * 2,
        x = Math.cos(a) * rr,
        z = Math.sin(a) * rr;
      pos.push(x, bioma.height(x, z), z);
      uv.push(x, -z);
      campo.push(bioma.far(x, z).canopy, bioma.meadow(x, z));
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
  g.setAttribute("campo", new THREE.Float32BufferAttribute(campo, 2));
  g.setIndex(
    pos.length / 3 > 65535
      ? new THREE.Uint32BufferAttribute(idx, 1)
      : new THREE.Uint16BufferAttribute(idx, 1),
  );
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

const SEGMENTS: Record<LandscapeLevel, number> = { economico: 160, alto: 256, ultra: 320 };
const mallas = new Map<string, THREE.BufferGeometry>();
/** Malla del terreno de cada bioma y calidad: se arma una vez y queda para cuando se vuelva a elegir. */
function* mallaTerreno(bioma: Bioma, level: LandscapeLevel): Tarea<THREE.BufferGeometry> {
  const key = claveDatos(bioma.id, level),
    hecha = mallas.get(key);
  if (hecha) return hecha;
  const g = bioma.relieveEnLote
    ? yield* mallaDeCosta(bioma, level)
    : terrainGeometry(LANDSCAPE_BUDGET[level].terrainCell, SEGMENTS[level], bioma);
  mallas.set(key, g);
  return g;
}

/** La arena escaneada, a pleno sol y con el cielo abierto, queda casi blanca: con el paisaje se la lleva a un beige natural. */
const TINTE_LOTE: Record<Suelo, TinteSuelo> = {
  pasto: { color: new THREE.Color(1, 1, 1), verde: 1 },
  arena: { color: new THREE.Color(0.78, 0.72, 0.62), verde: 0 },
};
const tinteDe = (t: Tinte): TinteSuelo => ({ ...t, color: new THREE.Color(...t.rgb) });

/** Centro y radio de la casa vistos desde el paisaje (que puede estar girado). */
function casaEnPaisaje(house: HouseVolume, giro: Giro): { x: number; z: number; r: number } {
  const ring = footprintWorld(house);
  if (!ring.length) return { x: 0, z: 0, r: 6 };
  const xs = ring.map((p) => p.x),
    zs = ring.map((p) => p.z),
    c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 };
  return {
    ...alPaisaje(c.x, c.z, giro),
    r: Math.max(...ring.map((p) => Math.hypot(p.x - c.x, p.z - c.z))),
  };
}

const TMP = new THREE.Vector3();
type Esfera = { center: THREE.Vector3; r: number };
/** Esfera que envuelve lo que no se tiene que tapar. */
function esferaDe(v: HouseVolume): Esfera {
  const c = casaEnPaisaje(v, 0);
  return {
    center: new THREE.Vector3(c.x, v.height * 0.42, c.z),
    r: Math.hypot(c.r, v.height * 0.5),
  };
}
/** La esfera en el espacio de la cámara, como la espera el sombreador (radio 0 = no hay nada que despejar). */
function ponerEsfera(a: THREE.Vector4, e: Esfera | null, camera: THREE.Camera) {
  if (!e) return a.set(0, 0, 0, 0);
  const v = TMP.copy(e.center).applyMatrix4(camera.matrixWorldInverse);
  return a.set(v.x, v.y, v.z, e.r);
}
/**
 * Deja la casa a la vista: lo que se interpone entre ella y la cámara se desvanece (salvo al caminar, que se ve como se vería
 * ahí). Lo mismo con la malla hecha desde fotos, si está al lado. `despejar` va en `onBeforeRender` de cada malla con
 * vegetación; `transparente` dice si un árbol plantado se ve transparente desde esa cámara.
 */
export function useDespeje() {
  const house = useHouseVolume(),
    alLado = useVolumenDeMalla(),
    paseo = useEntorno((s) => s.paseo),
    invalidate = useThree((s) => s.invalidate);
  const casa = useMemo(() => (paseo ? null : esferaDe(house)), [house, paseo]),
    malla = useMemo(() => (paseo || !alLado ? null : esferaDe(alLado)), [alLado, paseo]);
  useEffect(() => {
    despeje.cerca.value = paseo ? CERCA.paseo : CERCA.vista;
    despejeRocas.cerca.value = paseo ? 0 : CERCA.vista;
    invalidate();
  }, [paseo, invalidate]);
  const despejar = useCallback<THREE.Object3D["onBeforeRender"]>(
    (_gl, _scene, camera) => {
      ponerEsfera(despeje.casa.value, casa, camera);
      ponerEsfera(despeje.malla.value, malla, camera);
    },
    [casa, malla],
  );
  const transparente = useCallback(
    (t: Tree, camera: THREE.Camera) => {
      if (t.kind === "arbusto") return false;
      const ver = (x: number, y: number, z: number, w: number) => {
        const v = new THREE.Vector4(x, y, z, w).applyMatrix4(camera.matrixWorldInverse);
        return { x: v.x, y: v.y, z: v.z };
      };
      const pie = ver(t.x, 0, t.z, 1),
        eje = ver(0, treeInfo(t.kind).height * t.scale, 0, 0);
      return [casa, malla].some(
        (e) => e && quedaDePlanta(pie, eje, ver(...e.center.toArray(), 1), e.r) < 0.5,
      );
    },
    [casa, malla],
  );
  return { despejar, transparente };
}

/** Los árboles que plantó la persona se ven enteros mientras los edita y, si no, también se apartan de delante de la casa. */
export function useDespejePlantados(editando: boolean) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    despeje.plantados.value = editando ? 0 : 1;
    invalidate();
  }, [editando, invalidate]);
}

/**
 * Terreno con relieve: el lote es plano (y = 0, como siempre) y alrededor el suelo toma la forma del lugar. Lleva el pasto o
 * la arena del lote (`baseMap`, con sus mapas de relieve y rugosidad) y lo funde con el suelo del entorno y con la hojarasca.
 */
export function Terrain({ ground, baseMap }: { ground: Suelo; baseMap: THREE.Texture }) {
  const level = useLandscapeLevel();
  const { escenario, bioma, giro } = useEscenarioVisto();
  const data = useLandscapeData(bioma, level);
  const invalidate = useThree((s) => s.invalidate);
  const house = useHouseVolume();
  const small = LANDSCAPE_BUDGET[level].texture === 512;
  const geometry = useMemo(() => deUna(mallaTerreno(bioma, level)), [bioma, level]);
  // donde el lote tiene relieve, el terreno se aplana debajo de la casa y la sigue si se mueve o crece
  const apoyo = useApoyo();
  useLayoutEffect(() => {
    if (!bioma.relieveEnLote) return;
    apoyarCasa(geometry, apoyo);
    invalidate();
  }, [geometry, bioma, apoyo, invalidate]);
  const suelo = sueloDe(escenario, ground),
    lugarMap = useMaterial(suelo);
  const soilName = hojarascaDe(escenario, ground),
    soilKey = `${soilName}|${small}`;
  const [soil, setSoil] = useState<{ key: string; set: PBRSet } | null>(null);
  useEffect(() => {
    let alive = true;
    loadPBRSet(soilName, small, 8)
      .then((set) => alive && setSoil({ key: soilKey, set }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [soilName, small, soilKey]);
  const masks = useMemo(
    () => masksTexture(data?.masks.data ?? null, data?.masks.size ?? 1),
    [data],
  );
  useEffect(() => () => masks.dispose(), [masks]);
  const soilSet = soil && soil.key === soilKey ? soil.set : null;
  const casa = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    const c = casaEnPaisaje(house, giro);
    casa.set(c.x, c.z, c.r);
    invalidate();
  }, [casa, house, giro, invalidate]);
  const material = useMemo(
    () =>
      createTerrainMaterial(
        { map: baseMap, ...pbrProps(baseMap) },
        suelo === ground ? null : { map: lugarMap, ...pbrProps(lugarMap) },
        soilSet,
        masks,
        {
          soilTile: TEXTURE_TILE_M[soilName],
          maskExtent: bioma.mapas ?? LANDSCAPE.maskExtent,
          farStart: bioma.far(0, 0).start,
          farColor: new THREE.Color(escenario.monteLejano[ground]),
          meadowTint: new THREE.Color(...escenario.pastizal[ground]),
          baseTint:
            suelo === ground && escenario.suelo !== "lote"
              ? tinteDe(escenario.tinteLugar)
              : TINTE_LOTE[ground],
          lugarTint: tinteDe(
            (escenario.suelo === "mixto" && suelo === "pasto" && escenario.tintePasto) ||
              escenario.tinteLugar,
          ),
          manchas: escenario.suelo === "mixto" ? (suelo === "pasto" ? 1 : 0) : null,
          soilTint: new THREE.Color(...escenario.tinteHojarasca),
          soilGris: escenario.hojarasca === "suelo-balasto" ? 0.1 : 0,
          sombra: escenario.sombraCopas,
          casa,
          mar: bioma.mar?.nivel ?? null,
          simple: level === "economico",
          costero: !!bioma.calle,
        },
      ),
    [baseMap, lugarMap, suelo, soilSet, soilName, masks, ground, bioma, escenario, casa, level],
  );
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh
      geometry={geometry}
      material={material}
      rotation-y={giroRad(giro)}
      receiveShadow
      raycast={() => null}
    />
  );
}

/* ------------------------------------------------------------------------------------------------ instancias */

export type Placed = {
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
  lean?: number;
  leanDir?: number;
  tint: number;
  /** Luz que le llega (0–1): menos a la sombra de las copas. */
  luz?: number;
  /** Cuánto se estira a lo alto respecto de `scale`. */
  alto?: number;
};
const BLANCO = [1, 1, 1] as const;

/** Muchas copias de un mismo modelo, cada una en su lugar, girada, escalada, inclinada y con su tono. */
export function Instances({
  geometry,
  material,
  depthMaterial,
  items,
  capacity = items.length,
  tint,
  color = BLANCO,
  sink = 0.12,
  castShadow = false,
  receiveShadow = false,
  lejana,
  onBeforeRender,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  depthMaterial?: THREE.Material;
  items: Placed[];
  /** Lugar reservado: permite cambiar las copias a la vista sin rehacer la malla. */
  capacity?: number;
  /** Cuánto cambia el tono entre una copia y otra (0 = nada) y color que las tiñe a todas. */
  tint: number;
  color?: readonly [number, number, number];
  sink?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Con qué material se dibuja en el mapa de la sombra lejana (sin esto, no proyecta ahí). */
  lejana?: THREE.Material | null | undefined;
  onBeforeRender?: THREE.Object3D["onBeforeRender"];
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
      m.compose(
        p.set(t.x, t.y - sink * t.scale, t.z),
        q,
        s.set(t.scale, t.scale * (t.alto ?? 1), t.scale),
      );
      mesh.setMatrixAt(i, m);
      if (tint > 0) {
        const k = t.tint * tint,
          luz = t.luz ?? 1;
        c.setRGB(
          (1 + k * 0.6) * luz * color[0],
          (1 + k * 0.25) * luz * color[1],
          (1 - k * 0.5) * luz * color[2],
        );
        mesh.setColorAt(i, c);
      }
    });
    mesh.count = items.length;
    mesh.visible = items.length > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (items.length) mesh.computeBoundingSphere();
    if (lejana) cambioLaSombra();
    invalidate();
  }, [items, capacity, geometry, material, tint, color, sink, lejana, invalidate]);
  useLayoutEffect(
    () => (ref.current && lejana ? proyectar(ref.current, lejana) : undefined),
    [lejana, geometry, material, capacity],
  );
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, Math.max(1, capacity)]}
      frustumCulled
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      {...(depthMaterial ? { customDepthMaterial: depthMaterial } : {})}
      {...(onBeforeRender ? { onBeforeRender } : {})}
      raycast={() => null}
    />
  );
}

/* ------------------------------------------------------------------------------------------------ bosque */

type Suelto = ForestTree | (Shrub & { kind: "arbusto" });
type Group = {
  key: string;
  kind: ForestKind;
  model: TreeModel;
  capacity: number;
  sombra: boolean;
  items: Suelto[];
};

/** Los árboles que están a menos de estos metros del centro del lote dan sombra (es lo que alcanza el mapa de sombras del sol). */
const RADIO_SOMBRA = 36;
/** Cada cuántos metros que se mueve la cámara se vuelve a decidir qué árboles van con más detalle. */
const PASO_DETALLE = 12;

/**
 * Agrupa árboles por especie, modelo y nivel de detalle (según la distancia a `centro`). Las claves no dependen del centro:
 * al caminar cambian las copias de cada grupo, no los grupos.
 */
function groupTrees(
  trees: Suelto[],
  lod0: number,
  lod1: number,
  centro: { x: number; z: number },
  sombras: boolean,
): Group[] {
  const total = new Map<string, number>(),
    groups = new Map<string, Group>();
  for (const t of trees)
    total.set(`${t.kind}:${t.variant}`, (total.get(`${t.kind}:${t.variant}`) ?? 0) + 1);
  for (const t of trees) {
    const base = `${t.kind}:${t.variant}`,
      capacity = total.get(base) as number;
    for (const detail of [0, 1, 2] as const) {
      const key = `${base}:${detail}`;
      if (!groups.has(key))
        groups.set(key, {
          key,
          kind: t.kind,
          model: forestModel(t.kind, t.variant, detail),
          capacity,
          sombra: false,
          items: [],
        });
    }
    const d = Math.hypot(t.x - centro.x, t.z - centro.z),
      detail = d < lod0 ? 0 : d < lod1 ? 1 : 2;
    if (sombras && t.dist < RADIO_SOMBRA) {
      const key = `${base}:sombra`;
      let g = groups.get(key);
      if (!g) {
        g = {
          key,
          kind: t.kind,
          model: forestModel(t.kind, t.variant, 0),
          capacity,
          sombra: true,
          items: [],
        };
        groups.set(key, g);
      }
      g.items.push(t);
    } else (groups.get(`${base}:${detail}`) as Group).items.push(t);
  }
  return [...groups.values()];
}

/** Helechos y pastos altos, de campo y de médano, verdes y secos. */
const PLANT_MODELS = {
  helecho: () => plantGeometry(2, 1.15, 0.95),
  campo: () => tuftGeometry(2, 1.3, 0.52, [0.62, 0.66, 0.5]),
  campoSeco: () => tuftGeometry(3, 1.3, 0.6, [0.66, 0.62, 0.48]),
  medano: () => mataGeometry([0, 1], 0.3, 0.84, 0.88, [0.58, 0.61, 0.53], 71),
  medanoSeco: () => mataGeometry([0, 1], 0.66, 0.88, 0.8, [0.66, 0.64, 0.56], 73),
  dibujante: () => tuftGeometry(0, 0.78, 0.72, [0.82, 0.84, 0.76], 2),
  espartillo: () => mataGeometry([1, 3], 0.22, 1.05, 0.86, [0.8, 0.8, 0.72], 79, 5),
  espartilloSeco: () => mataGeometry([1, 3], 0.72, 1, 0.8, [0.84, 0.82, 0.76], 83, 5),
  cesped: () => tuftGeometry(2, 0.38, 0.13 / CESPED_FILL, [0.72, 0.74, 0.72], 3),
  cortadera: () => cortaderaGeometry(2.7),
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

/** Los que se dibujan con las hojas de `pastos-costa`. */
const DE_COSTA: ReadonlySet<string> = new Set([
  "dibujante",
  "espartillo",
  "espartilloSeco",
  "cesped",
] satisfies (keyof typeof PLANT_MODELS)[]);
/** Cuánto cambia el tono de un ejemplar a otro, en las especies más variadas. */
const TONOS: Partial<Record<ForestKind, number>> = {
  arbusto: 0.12,
  nativo: 0.14,
  acacia: 0.16,
  pinoCosta: 0.12,
  eucaliptoCosta: 0.12,
};

/** Distancia mínima entre las paredes y la vegetación del paisaje (los árboles, además, dejan lugar a su copa). */
const AIRE = { matas: 2.5, arboles: 2.2 } as const;

/**
 * Árboles, arbustos y sotobosque alrededor del lote. Fuera del alcance de la sombra del sol, que se concentra en la casa, no
 * proyectan sombra: el suelo ya lleva la de las copas.
 */
export function Forest({ ground, shadows = false }: { ground: Suelo; shadows?: boolean }) {
  const level = useLandscapeLevel();
  const { escenario, bioma, giro } = useEscenarioVisto();
  const budget = useMemo(() => presupuesto(level, bioma), [level, bioma]);
  const data = useLandscapeData(bioma, level);
  const assets = useLandscapeAssets(budget.texture === 512, !!bioma.acacias);
  const house = useHouseVolume();
  const paseo = useEntorno((s) => s.paseo);
  const invalidate = useThree((s) => s.invalidate);
  const key = claveDatos(bioma.id, level);
  const [ready, setReady] = useState<string | null>(null);
  // los modelos se arman cuando el navegador queda libre (no traban la primera vista de la casa)
  useEffect(() => {
    if (!data) return;
    return whenIdle(() => {
      for (const t of [
        ...data.trees,
        ...data.shrubs.map((s) => ({ ...s, kind: "arbusto" as const })),
      ])
        forestModel(t.kind, t.variant, t.dist < budget.lod0 ? 0 : t.dist < budget.lod1 ? 1 : 2);
      setReady(key);
    });
  }, [data, key, budget.lod0, budget.lod1]);
  const listo = !!data && ready === key;
  const apoyo = useApoyo(),
    relieve = !!bioma.relieveEnLote;
  /** Lo que está cerca de la casa se apoya en el terreno, que ahí se aplana. */
  const enElSuelo = useCallback(
    <T extends { x: number; y: number; z: number; dist: number }>(p: T): T => {
      const k = relieve && p.dist < 70 ? llanoEn(apoyo, p.x, p.z) : 0;
      return k > 0 ? { ...p, y: p.y * (1 - k) } : p;
    },
    [relieve, apoyo],
  );
  /** Huella de la casa en las coordenadas del paisaje. */
  const ring = useMemo(
    () =>
      house.contour.length >= 3
        ? footprintWorld(house).map((p) => alPaisaje(p.x, p.z, giro))
        : null,
    [house, giro],
  );
  // Ningún árbol del entorno queda pegado a la casa, que puede moverse, crecer y girar dentro del lote.
  const trees = useMemo<Suelto[]>(() => {
    if (!data || !listo) return [];
    const all: Suelto[] = [
      ...data.trees,
      ...data.shrubs.map((s) => ({ ...s, kind: "arbusto" as const })),
    ];
    return ring
      ? all
          .filter(
            (t) =>
              t.dist > 60 ||
              signedDistance(t, ring).d > AIRE.arboles + CROWN_RADIUS[t.kind] * t.scale * 0.7,
          )
          .map(enElSuelo)
      : all;
  }, [data, listo, ring, enElSuelo]);
  // El detalle se decide desde el centro del lote y, al caminar, desde donde está la cámara.
  const [centro, setCentro] = useState({ x: 0, z: 0 });
  useFrame(({ camera }) => {
    const p = paseo ? alPaisaje(camera.position.x, camera.position.z, giro) : { x: 0, z: 0 };
    if (Math.hypot(p.x - centro.x, p.z - centro.z) > (paseo ? PASO_DETALLE : 0)) setCentro(p);
  });
  const groups = useMemo(() => {
    // caminando, los árboles se ven de más cerca pero hay menos a la vista: el detalle máximo llega menos lejos
    const k = paseo ? 0.55 : 1;
    return trees.length
      ? groupTrees(
          trees,
          budget.lod0 * k,
          budget.lod1 * k,
          centro,
          shadows && bioma.inner < LANDSCAPE.flat,
        )
      : [];
  }, [trees, budget.lod0, budget.lod1, centro, shadows, bioma, paseo]);
  // Las matas nunca quedan dentro de la casa.
  const plants = useMemo(() => {
    if (!data || !listo) return null;
    const out: Partial<Record<keyof typeof PLANT_MODELS, Placed[]>> = {};
    const delLote = escenario.pastos === "lote",
      pastos =
        escenario.pastos !== "lote" ? escenario.pastos : ground === "arena" ? "medano" : "campo";
    for (const p of data.plants) {
      if (ring && p.dist < 60 && signedDistance(p, ring).d < AIRE.matas) continue;
      // tampoco debajo del deck ni del parrillero
      if (relieve && p.dist < 60 && llanoEn(apoyo, p.x, p.z) > 0.96) continue;
      // sobre arena, buena parte del pasto está seca
      const seca = p.kind === "pasto-seco" || (delLote && ground === "arena" && p.tint > 0.2),
        modelo =
          p.kind !== "pasto" && p.kind !== "pasto-seco"
            ? p.kind
            : seca
              ? (`${pastos}Seco` as const)
              : pastos;
      // en el médano no hay dos matas iguales: unas quedan bajas, otras altas, y el viento las vuelca
      const suelta = (p.rot * 7.3) % 1,
        volcada = DE_COSTA.has(modelo) && modelo !== "cesped";
      (out[modelo] ??= []).push({
        ...enElSuelo(p),
        ...(volcada && {
          alto: 0.58 + 0.5 * suelta,
          lean: 0.05 + 0.26 * suelta * suelta,
          leanDir: p.tint * Math.PI,
        }),
        luz: 1 - escenario.sombraCopas * sampleMask(data.masks, p.x, p.z, 0),
      });
    }
    return Object.entries(out) as [keyof typeof PLANT_MODELS, Placed[]][];
  }, [data, listo, ring, ground, escenario, relieve, apoyo, enElSuelo]);
  const penachos = useCortaderas(!!bioma.cortaderas, budget.texture === 512);
  const { despejar } = useDespeje();
  if (!assets || !groups.length) return null;
  return (
    <group rotation-y={giroRad(giro)}>
      {groups.map((g) => {
        const hojas = assets.leaves[g.kind],
          recorte = assets.depth[g.kind];
        if (!hojas || !recorte) return null;
        return (
          <group key={`${key}:${g.key}`}>
            {g.model.wood && assets.wood[g.kind] && (
              <Instances
                geometry={g.model.wood}
                material={assets.wood[g.kind] as THREE.Material}
                items={g.items}
                capacity={g.capacity}
                tint={0}
                sink={0.15}
                castShadow={g.sombra}
                lejana={bioma.sombraLejana && MACIZO}
                onBeforeRender={despejar}
              />
            )}
            <Instances
              geometry={g.model.leaves}
              material={hojas}
              depthMaterial={recorte}
              items={g.items}
              capacity={g.capacity}
              tint={TONOS[g.kind] ?? 0.09}
              sink={g.kind === "arbusto" ? 0.08 : 0.15}
              castShadow={g.sombra}
              lejana={bioma.sombraLejana && recorte}
              onBeforeRender={despejar}
            />
          </group>
        );
      })}
      {plants?.map(([k, items]) => {
        const material =
          k === "helecho"
            ? assets.ferns
            : k === "cortadera"
              ? penachos
              : DE_COSTA.has(k)
                ? assets.deCosta
                : assets.tufts;
        return material ? (
          <Instances
            key={`${key}:${k}`}
            geometry={plantModel(k)}
            material={material}
            items={items}
            tint={k === "cortadera" ? 0.06 : 0.16}
            color={(k === "cortadera" ? escenario.tintePenachos : escenario.tintePastos) ?? BLANCO}
            sink={0.02}
          />
        ) : null;
      })}
    </group>
  );
}

import * as THREE from "three";
import type { MaterialSet } from "@/config/materials";
import { loadPBR, pbrProps, type PBRHandle } from "./pbr";

/**
 * Materiales del parrillero. Las texturas son escaneos reales CC0 (créditos en tools/texturas/LEEME.md): caras de ladrillo y de
 * refractario en atlas, revoque, cemento alisado y mortero. Mientras se descargan, o si no se pueden bajar, cada material se ve
 * con su color liso: como los ladrillos y las juntas son geometría, el parrillero igual se lee completo.
 */
type Pieza = { set: MaterialSet; color: string; con?: string; normal?: number };
/** La oclusión escaneada marca de más los pliegues en las caras que solo reciben luz del cielo: entra a medias. */
const OCLUSION = 0.35;
const TEXTURADOS = {
  // `color` es el tono provisorio; `con`, el que multiplica a la textura una vez cargada.
  ladrillo: { set: "ladrilloVisto", color: "#ba836b", normal: 0.85 },
  mortero: { set: "revoque", color: "#b3a994", con: "#c9c4ba", normal: 1.2 },
  refractario: { set: "refractario", color: "#d6be9e", normal: 0.9 },
  cama: { set: "revoque", color: "#a59b87", con: "#b9b3a6", normal: 1 },
  revoque: { set: "revoqueFino", color: "#e8e4d6", normal: 0.8 },
  base: { set: "revoqueFino", color: "#cbc6ba", con: "#dcd8ce", normal: 1 },
  losa: { set: "hormigonLiso", color: "#bcb9b2", normal: 0.6 },
  piso: { set: "hormigonLiso", color: "#bcb9b2", normal: 0.6 },
} satisfies Record<string, Pieza>;

type Texturado = keyof typeof TEXTURADOS;
const IDS = Object.keys(TEXTURADOS) as Texturado[];
const CON_TONO_POR_PIEZA = new Set<Texturado>(["ladrillo", "refractario", "cama"]);

export type ParrilleroMateriales = Record<
  Texturado | "camara" | "acero" | "inox" | "bacha" | "desague",
  THREE.MeshStandardMaterial
>;

export function crearMateriales(): ParrilleroMateriales {
  const liso = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p),
    texturados = Object.fromEntries(
      IDS.map((id) => [
        id,
        liso({
          name: `parrillero-${id}`,
          color: TEXTURADOS[id].color,
          roughness: 0.92,
          metalness: 0,
          vertexColors: CON_TONO_POR_PIEZA.has(id),
        }),
      ]),
    ) as Record<Texturado, THREE.MeshStandardMaterial>,
    todos = {
      ...texturados,
      camara: liso({ color: "#b9a88c", roughness: 1, metalness: 0, vertexColors: true }),
      acero: liso({ color: "#3a3836", roughness: 0.62, metalness: 0.75 }),
      inox: liso({ color: "#c4c8cb", roughness: 0.3, metalness: 1 }),
      bacha: liso({ color: "#b4b8bb", roughness: 0.36, metalness: 1, vertexColors: true }),
      desague: liso({ color: "#17181a", roughness: 0.7, metalness: 0.2 }),
    };
  // Al piso de los nichos la mesada le tapa lo alto del cielo: le llega la luz que entra de costado, por el frente. Si tomara la de
  // arriba, como cualquier piso, se vería azul; y visto de canto reflejaría un cielo que la pared del fondo no deja ver.
  todos.piso.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCostado;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvCostado = normalMatrix * vec3( 1.0, 0.0, 0.0 );",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCostado;")
      .replace(
        "#include <lights_fragment_maps>",
        THREE.ShaderChunk.lights_fragment_maps.replace(
          "getIBLIrradiance( geometryNormal )",
          "0.4 * ( getIBLIrradiance( normalize( vCostado ) ) + getIBLIrradiance( - normalize( vCostado ) ) )",
        ),
      )
      .replace(
        "#include <lights_fragment_end>",
        "#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 0.15;",
      );
  };
  todos.piso.customProgramCacheKey = () => "parrillero-piso";
  // La boca deja el cuerpo abierto: con las dos caras en el mapa de sombras, el sol no se cuela por la campana.
  for (const m of Object.values(todos)) m.shadowSide = THREE.DoubleSide;
  return todos;
}

/** Descarga las texturas y se las pone a los materiales a medida que llegan. Devuelve cómo soltarlas. */
export function cargarTexturas(
  mats: ParrilleroMateriales,
  low: boolean,
  listo: () => void,
): () => void {
  let vivo = true;
  const usos: PBRHandle[] = IDS.map((id) => {
    const p: Pieza = TEXTURADOS[id],
      m = mats[id],
      uso = loadPBR(p.set, low);
    uso.promise
      .then((map) => {
        if (!vivo) return;
        const { normalMap, roughnessMap, aoMap } = pbrProps(map) as {
          normalMap?: THREE.Texture;
          roughnessMap?: THREE.Texture;
          aoMap?: THREE.Texture;
        };
        m.map = map;
        m.normalMap = normalMap ?? null;
        m.roughnessMap = roughnessMap ?? null;
        m.aoMap = aoMap ?? null;
        m.normalScale.setScalar(p.normal ?? 1);
        m.aoMapIntensity = OCLUSION;
        m.roughness = 1;
        m.color.set(p.con ?? "#ffffff");
        m.needsUpdate = true;
        listo();
      })
      .catch(() => undefined);
    return uso;
  });
  return () => {
    vivo = false;
    for (const u of usos) u.release();
  };
}

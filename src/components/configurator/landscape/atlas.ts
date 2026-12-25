/**
 * Texturas del paisaje (public/paisaje/, armadas con tools/paisaje/construir.py a partir de fotos y modelos de Poly Haven,
 * CC0; los pastos finos los dibuja tools/paisaje/pastos_finos.py y las plantas de la costa, matas_costa.py) y la forma de usar cada atlas de follaje: 2 × 2 variantes de 512 px, cada una con su punto de enganche.
 *
 * Los enganches repiten los de `construir.py` (PINE_ANCHORS, EUCALYPTUS_ANCHOR, SHRUB_ANCHOR y GRASS_ANCHOR), en
 * coordenadas de la variante: u de izquierda a derecha y v de abajo hacia arriba, de 0 a 1.
 */

export type Pivot = readonly [number, number];

const px = (x: number, y: number): Pivot => [x / 512, 1 - y / 512];

/** Pino: 0 penacho hacia arriba (punta de rama), 1 rama de costado, 2 copa densa (centro), 3 rama baja colgante. */
export const PINE_PIVOTS: readonly Pivot[] = [px(256, 500), px(60, 330), px(256, 280), px(40, 200)];
/** Eucalipto: ramitas colgantes, enganchadas arriba al centro. */
export const EUCALYPTUS_PIVOT: Pivot = px(256, 24);
/** Arbusto: matas de hojas alrededor del centro. */
export const SHRUB_PIVOT: Pivot = px(256, 280);
/** Árbol de monte nativo: ramilletes tupidos de hoja chica, alrededor del centro. */
export const NATIVE_PIVOT: Pivot = px(256, 264);
/** Hojas de la costa (`follaje-acacia`): 0 y 1 brazadas de acacia que suben, 2 mata de frente, 3 rama de eucalipto que cuelga. */
export const ACACIA_PIVOTS = {
  sube: px(256, 499),
  frente: px(256, 262),
  cuelga: px(256, 15),
} as const satisfies Record<string, Pivot>;
/** Pastos y helechos: al pie, abajo al centro. 0 y 1 pasto verde, 2 helecho, 3 pasto seco. */
export const GRASS_PIVOT: Pivot = px(256, 508);
/** En las matas de pasto (variantes 0, 1 y 3) la planta ocupa más o menos la mitad de abajo de la variante. */
export const GRASS_FILL = 0.52;

/** Pastos altos de hoja fina: al pie, abajo al centro. 0 y 1 de médano (verde y seco), 2 y 3 de campo (verde y seco). */
export const TUFT_PIVOT: Pivot = px(256, 504);
/** Hasta qué altura de la variante llegan las puntas. */
export const TUFT_FILL = 0.93;

/**
 * `pastos-costa` se engancha igual: 0 pasto dibujante, 1 espartillo, 2 césped ralo (llega a la mitad de la variante) y 3 espartillo seco.
 */
export const CESPED_FILL = 0.46;

/** La cortadera ocupa toda su textura, al pie abajo al centro. */
export const CORTADERA_PIVOT: Pivot = px(256, 504);

/** Coordenadas de textura de un punto (u, v) de la variante `cell` del atlas de 2 × 2. */
export function cellUV(cell: number, u: number, v: number): [number, number] {
  const cx = cell % 2,
    cy = Math.floor(cell / 2);
  return [(cx + u) / 2, 1 - (cy + 1 - v) / 2];
}

export type FoliageTexture =
  | "follaje-pino"
  | "follaje-eucalipto"
  | "follaje-arbusto"
  | "follaje-nativo"
  | "pastos"
  | "pastos-finos"
  | "follaje-acacia"
  | "pastos-costa"
  | "cortadera"
  | "hoja-palmera";
export type BarkTexture = "corteza-pino" | "corteza-eucalipto" | "corteza-palmera";
export type SoilTexture = "suelo-bosque" | "suelo-arena" | "suelo-balasto" | "granito";

export const foliageUrl = (name: FoliageTexture, small: boolean) =>
  `/paisaje/${name}${small ? "-512" : ""}.webp`;
export const pbrUrl = (
  name: BarkTexture | SoilTexture,
  map: "albedo" | "normal" | "orm",
  small: boolean,
) => `/paisaje/${name}/${map}${small ? "-512" : ""}.webp`;

/** Tamaño real que cubre una repetición de cada textura escaneada (m), según Poly Haven. */
export const TEXTURE_TILE_M: Record<BarkTexture | SoilTexture, number> = {
  "corteza-pino": 2,
  "corteza-eucalipto": 1.82,
  "corteza-palmera": 1.3,
  "suelo-bosque": 2,
  "suelo-arena": 2,
  "suelo-balasto": 1.5,
  granito: 1.5,
};

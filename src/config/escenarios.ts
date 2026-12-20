/**
 * Escenarios del visor "Diseñá tu casa".
 *
 * - "dinamico": el cielo dibujado por el visor, con hora del día, nubes y modo noche (src/lib/skyModel.ts).
 * - Escenarios fotográficos: una foto esférica de 360° en alto rango (HDRI) que ilumina la casa con la luz real del lugar,
 *   se refleja en vidrios y chapas y se proyecta como suelo y horizonte alrededor del terreno. El sol de cada foto se
 *   reemplaza por una luz que proyecta sombras en la misma dirección.
 *
 * Las fotos son de Poly Haven (polyhaven.com), con licencia CC0 (dominio público). Se procesan con
 * `tools/escenarios/procesar.py`, que también calcula los valores de abajo (sol, escalas y color del suelo).
 * No son fotos de Uruguay ni de obras de SCH: son ambientes de referencia, y el visor lo aclara.
 */
export type EscenarioId = "dinamico" | "pradera" | "costa" | "monte";

export type EscenarioFoto = {
  id: Exclude<EscenarioId, "dinamico">;
  name: string;
  hint: string;
  /** Luz del entorno (1024 × 512, sin el sol), en alto rango comprimido. */
  light: string;
  lightScale: number;
  /** Fondo 360° (4096 × 2048 en escritorio, 2048 × 1024 en celulares), en alto rango comprimido. */
  background: string;
  backgroundSmall: string;
  backgroundScale: number;
  /**
   * Exposición del visor para este escenario (la persona la puede ajustar con el control de Exposición). Toda la luz del
   * escenario viene normalizada (`procesar.py`) para que la postproducción solo haga brillar el sol y sus reflejos.
   */
  exposure: number;
  /** Dirección hacia el sol (unitaria), su color lineal y su intensidad (en las mismas unidades que la luz del entorno). */
  sunDir: [number, number, number];
  sunColor: [number, number, number];
  sunIntensity: number;
  /**
   * Suelo que se ve en la foto y su color medio (albedo lineal), medido en el suelo cercano de la foto (entre 3,4° y 7,1°
   * por debajo del horizonte). El terreno texturado del visor se tiñe con ese color para fundirse con el fondo.
   */
  ground: "pasto" | "arena";
  groundAlbedo: [number, number, number];
  credit: { author: string; title: string; url: string };
};

export const ESCENARIOS_FOTO: EscenarioFoto[] = [
  {
    id: "pradera",
    name: "Pradera",
    hint: "Campo abierto con pasto y monte nativo, día de sol",
    light: "/escenarios/pradera/luz.jpg",
    lightScale: 0.140787,
    background: "/escenarios/pradera/fondo-4k.jpg",
    backgroundSmall: "/escenarios/pradera/fondo-2k.jpg",
    backgroundScale: 0.090744,
    exposure: 2.3637,
    sunDir: [-0.0574, 0.4523, 0.89],
    sunColor: [1.0, 0.8851, 0.7465],
    sunIntensity: 3.5485,
    ground: "pasto",
    groundAlbedo: [0.0598, 0.0671, 0.0258],
    credit: {
      author: "Sergej Majboroda",
      title: "Meadow 2",
      url: "https://polyhaven.com/a/meadow_2",
    },
  },
  {
    id: "costa",
    name: "Costa",
    hint: "Playa de arena frente al mar, con pinos y cielo despejado",
    light: "/escenarios/costa/luz.jpg",
    lightScale: 0.374031,
    background: "/escenarios/costa/fondo-4k.jpg",
    backgroundSmall: "/escenarios/costa/fondo-2k.jpg",
    backgroundScale: 0.372679,
    exposure: 0.8589,
    sunDir: [-0.0583, 0.4248, 0.9034],
    sunColor: [0.9605, 1.0, 0.8318],
    sunIntensity: 3.4271,
    ground: "arena",
    groundAlbedo: [0.5725, 0.4031, 0.3028],
    credit: {
      author: "Andreas Mischok",
      title: "Spiaggia di Mondello",
      url: "https://polyhaven.com/a/spiaggia_di_mondello",
    },
  },
  {
    id: "monte",
    name: "Monte",
    hint: "Claro entre árboles altos, con sol filtrado",
    light: "/escenarios/monte/luz.jpg",
    lightScale: 0.185321,
    background: "/escenarios/monte/fondo-4k.jpg",
    backgroundSmall: "/escenarios/monte/fondo-2k.jpg",
    backgroundScale: 0.028429,
    exposure: 2.2209,
    sunDir: [-0.06, 0.3628, 0.93],
    sunColor: [1.0, 0.9055, 0.7214],
    sunIntensity: 3.6793,
    ground: "pasto",
    groundAlbedo: [0.0504, 0.0627, 0.0227],
    credit: {
      author: "Greg Zaal",
      title: "J&E Gray 02",
      url: "https://polyhaven.com/a/je_gray_02",
    },
  },
];

/**
 * Terreno en los escenarios fotográficos: hasta `inner` metros del centro de la casa se ve el suelo texturado (con sombras);
 * entre `inner` y `outer` se funde de a poco con la foto del fondo, y desde `outer` se ve solo la foto.
 */
export const PHOTO_GROUND = { inner: 30, outer: 120 } as const;

/** Giro inicial de los escenarios fotográficos (grados): el sol entra de costado y la sombra de la casa se ve desde la cámara inicial. */
export const ESCENARIO_GIRO_INICIAL = 0;

/** Dirección hacia el sol con el escenario girado `deg` grados alrededor del eje vertical (el mismo giro que el fondo y la luz). */
export function rotateSun(dir: [number, number, number], deg: number): [number, number, number] {
  const a = (deg * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return [c * dir[0] + s * dir[2], dir[1], -s * dir[0] + c * dir[2]];
}

export const ESCENARIO_IDS: EscenarioId[] = ["dinamico", ...ESCENARIOS_FOTO.map((e) => e.id)];

export const escenarioFoto = (id: EscenarioId): EscenarioFoto | null =>
  ESCENARIOS_FOTO.find((e) => e.id === id) ?? null;

/**
 * Decodifica un valor de 8 bits de las imágenes de escenario a radiancia lineal (la inversa de `procesar.py`):
 * t = v^2,2 ; x = t / (1 − t) ; L = x · escala. El tope de t evita dividir por cero en los blancos saturados.
 */
export function decodeRadiance(byte: number, scale: number): number {
  const t = Math.min(Math.pow(Math.max(0, byte) / 255, 2.2), 0.995);
  return (t / (1 - t)) * scale;
}

/** Codificación de `procesar.py` (para las pruebas): radiancia → 8 bits. */
export function encodeRadiance(radiance: number, scale: number): number {
  const x = Math.max(0, radiance / scale);
  return Math.round(Math.pow(Math.min(x / (1 + x), 0.995), 1 / 2.2) * 255);
}

/**
 * Tinte del terreno texturado para que se funda con el suelo de la foto: cociente, canal por canal, entre el color medio
 * (albedo lineal) del suelo de la foto en el anillo de fundido y el de la textura. Acotado para no deformar la textura
 * si alguna de las dos mediciones fallara.
 */
export function groundTint(
  photo: [number, number, number],
  texture: [number, number, number],
): [number, number, number] {
  return photo.map((p, i) => Math.min(4, Math.max(0.25, p / Math.max(1e-4, texture[i]!)))) as [
    number,
    number,
    number,
  ];
}

import type { BiomaId } from "@/lib/landscape";
import { lerpHex } from "@/lib/skyModel";

/**
 * Entornos del visor "Diseñá tu casa": lo que rodea al lote. Los cuatro son paisajes 3D que se pueden recorrer, con el cielo,
 * el sol y la noche del visor (src/lib/skyModel.ts). El relieve y el reparto de la vegetación están en `src/lib/landscape.ts`
 * (el claro) y `src/lib/biomas.ts` (pradera, costa y monte); acá, sus nombres, suelos, colores y límites de cámara.
 *
 * Son ilustrativos: no representan un terreno, una playa ni una obra reales, y el visor lo aclara.
 */
export type EscenarioId = BiomaId;

/** Suelo de un color distinto según lo que eligió la persona para su lote. */
type SegunLote = { pasto: string; arena: string };
/** Tinte (multiplica la textura) y cuánto varía como pasto de campo: 0 = nada, 1 = manchones secos y verdes. */
export type Tinte = { rgb: readonly [number, number, number]; verde: number };

export type Escenario = {
  id: EscenarioId;
  name: string;
  hint: string;
  /** Explicación para el panel del entorno. */
  texto: string;
  /** Suelo del lugar: "lote" repite el que eligió la persona; si no, el suyo rodea al del lote. */
  suelo: "lote" | "pasto" | "arena";
  /** Hojarasca bajo los árboles ("lote": según el suelo del lote). */
  hojarasca: "lote" | "suelo-bosque" | "suelo-arena";
  tinteHojarasca: readonly [number, number, number];
  /** Cuánto oscurecen el suelo las copas de los árboles (0–1): más, cuanto más cerrado el monte. */
  sombraCopas: number;
  /** Tinte del suelo del lugar y del pastizal alto. */
  tinteLugar: Tinte;
  pastizal: { pasto: readonly [number, number, number]; arena: readonly [number, number, number] };
  /** Pasto alto: de campo, con espigas, o de médano ("lote": según el suelo del lote). */
  pastos: "lote" | "campo" | "medano";
  tintePastos: readonly [number, number, number];
  /** Color del monte lejano, visto desde arriba. */
  monteLejano: SegunLote;
  /** Densidad de la bruma de día (FogExp2): la casa se ve nítida y lo lejano se funde con el cielo. */
  bruma: number;
  /** Hasta dónde se aleja la cámara de la casa y hasta dónde se puede caminar desde el centro del lote (m). */
  camara: { lejos: number; paseo: number };
  /** Altura de los árboles sobre el horizonte vistos desde la casa (tangente del ángulo): lo que reflejan los vidrios. */
  copas: number;
  mar: boolean;
};

export const ESCENARIOS: Escenario[] = [
  {
    id: "claro",
    name: "Claro",
    hint: "Un claro entre lomas, con pinos y eucaliptos",
    texto:
      "Un claro con lomas suaves y un bosque de pinos y eucaliptos, con butiás, arbustos y pastos.",
    suelo: "lote",
    hojarasca: "lote",
    tinteHojarasca: [1, 1, 1],
    sombraCopas: 0.42,
    tinteLugar: { rgb: [1, 1, 1], verde: 0 },
    pastizal: { pasto: [1.1, 1.04, 0.82], arena: [1.02, 1, 0.94] },
    pastos: "lote",
    tintePastos: [0.84, 0.9, 0.82],
    monteLejano: { pasto: "#2f3b26", arena: "#3a4129" },
    bruma: 0.0036,
    camara: { lejos: 78, paseo: 90 },
    copas: 0.24,
    mar: false,
  },
  {
    id: "pradera",
    name: "Pradera",
    hint: "Campo abierto, con cuchillas y montes de abrigo a lo lejos",
    texto:
      "Campo abierto con cuchillas largas, pasto alto, butiás sueltos y montes de abrigo a lo lejos.",
    suelo: "pasto",
    hojarasca: "suelo-bosque",
    tinteHojarasca: [0.8, 0.8, 0.7],
    sombraCopas: 0.5,
    tinteLugar: { rgb: [1.2, 1.1, 0.88], verde: 1 },
    pastizal: { pasto: [2.05, 1.6, 0.98], arena: [2.05, 1.6, 0.98] },
    pastos: "campo",
    tintePastos: [1, 1, 1],
    monteLejano: { pasto: "#39452a", arena: "#39452a" },
    bruma: 0.0021,
    camara: { lejos: 96, paseo: 95 },
    copas: 0.045,
    mar: false,
  },
  {
    id: "costa",
    name: "Costa",
    hint: "Médanos, playa y mar, con un pinar detrás",
    texto: "Médanos con pasto, una playa que baja al mar y un pinar tierra adentro.",
    suelo: "arena",
    hojarasca: "suelo-arena",
    tinteHojarasca: [1, 1, 1],
    sombraCopas: 0.42,
    tinteLugar: { rgb: [0.74, 0.67, 0.56], verde: 0 },
    pastizal: { pasto: [1.04, 1.02, 0.92], arena: [1.04, 1.02, 0.92] },
    pastos: "medano",
    tintePastos: [1, 1, 1],
    monteLejano: { pasto: "#3a4129", arena: "#3a4129" },
    bruma: 0.0017,
    camara: { lejos: 90, paseo: 95 },
    copas: 0.2,
    mar: true,
  },
  {
    id: "monte",
    name: "Monte",
    hint: "Un claro chico dentro de un monte cerrado",
    texto:
      "Un claro chico rodeado de árboles nativos de copa redonda, con eucaliptos y pinos más adentro, arbustos y helechos.",
    suelo: "pasto",
    hojarasca: "suelo-bosque",
    tinteHojarasca: [0.7, 0.72, 0.6],
    sombraCopas: 0.62,
    tinteLugar: { rgb: [0.92, 0.94, 0.88], verde: 0.7 },
    pastizal: { pasto: [1, 1, 1], arena: [1, 1, 1] },
    pastos: "campo",
    tintePastos: [0.7, 0.86, 0.74],
    monteLejano: { pasto: "#2a3622", arena: "#2a3622" },
    bruma: 0.0052,
    camara: { lejos: 46, paseo: 70 },
    copas: 0.42,
    mar: false,
  },
];

export const ESCENARIO_INICIAL: EscenarioId = "claro";
export const ESCENARIO_IDS: EscenarioId[] = ESCENARIOS.map((e) => e.id);
export const escenarioDe = (id: EscenarioId): Escenario =>
  ESCENARIOS.find((e) => e.id === id) ?? (ESCENARIOS[0] as Escenario);

const COLOR_SUELO = { arena: "#cabfa5", pasto: "#4c5e2b" } as const;
/** Parte de la luz que rebota en el suelo y viene del lugar, no del lote. */
const REBOTE_LUGAR = 0.25;
/**
 * Color de la luz que el suelo le devuelve a la casa desde abajo (aleros, cielorrasos, parte baja de los muros). Manda el suelo del
 * lote, que es el que está cerca; el del lugar apenas lo entona: un lote de arena en medio de la pradera no tiñe los aleros de verde.
 */
export function colorDelRebote(lote: "arena" | "cesped", suelo: Escenario["suelo"]): string {
  const cerca = COLOR_SUELO[lote === "arena" ? "arena" : "pasto"];
  return suelo === "lote" ? cerca : lerpHex(cerca, COLOR_SUELO[suelo], REBOTE_LUGAR);
}

/**
 * Giro del entorno alrededor de la casa, en cuartos de vuelta (grados): el lote es cuadrado, así que con cualquiera de los
 * cuatro sigue plano donde están la casa y los árboles. El sol no gira: sigue la hora del día.
 */
export type Giro = 0 | 90 | 180 | 270;
export const GIROS: { id: Giro; mar: string }[] = [
  { id: 0, mar: "Al fondo" },
  { id: 270, mar: "A la derecha" },
  { id: 180, mar: "Al frente" },
  { id: 90, mar: "A la izquierda" },
];
/** Lleva cualquier ángulo al cuarto de vuelta más cercano. */
export const normalizarGiro = (deg: number): Giro =>
  Number.isFinite(deg) ? (((((Math.round(deg / 90) * 90) % 360) + 360) % 360) as Giro) : 0;

/** Coseno y seno exactos de un cuarto de vuelta. */
const vuelta = (giro: Giro): readonly [number, number] =>
  giro === 0 ? [1, 0] : giro === 90 ? [0, 1] : giro === 180 ? [-1, 0] : [0, -1];
/** Pasa un punto del mundo (la casa, la cámara) a las coordenadas del paisaje girado, y al revés. */
export function alPaisaje(x: number, z: number, giro: Giro): { x: number; z: number } {
  const [c, s] = vuelta(giro);
  return { x: x * c - z * s, z: x * s + z * c };
}
export function alMundo(x: number, z: number, giro: Giro): { x: number; z: number } {
  const [c, s] = vuelta(giro);
  return { x: x * c + z * s, z: -x * s + z * c };
}

import { WOOD_FRAME } from "@/config/wallSystems";

/**
 * Etapas de la casa de la portada. Los nombres y lo que hace cada capa son los de "Sistemas constructivos"
 * (config/wallSystems.ts): acá no se agrega ningún dato técnico.
 */
const capa = (id: string) => WOOD_FRAME.layers({}).find((c) => c.id === id)!;

export type Etapa = {
  id: string;
  nombre: string;
  texto: string;
  /** Momento de la obra (0 a 1) en el que empieza. */
  desde: number;
  /** Momento que la muestra completa: a dónde lleva su botón. */
  muestra: number;
};

export const ETAPAS: Etapa[] = [
  {
    id: "estructura",
    nombre: "Estructura",
    texto: capa("estructura").role,
    desde: 0,
    muestra: 0.06,
  },
  {
    id: "osb",
    nombre: "Lana y placa",
    texto: `${capa("aislacion").role} ${capa("osb").role}`,
    desde: 0.1,
    muestra: 0.215,
  },
  { id: "membrana", nombre: "Membrana", texto: capa("membrana").role, desde: 0.25, muestra: 0.34 },
  {
    id: "exterior",
    nombre: "Revestimiento",
    texto: capa("clavaderas").role,
    desde: 0.38,
    muestra: 0.56,
  },
  {
    id: "terminaciones",
    nombre: "Terminaciones",
    texto: "Aberturas, cenefas, deck y parrillero: los detalles que terminan de armar la casa.",
    desde: 0.62,
    muestra: 0.74,
  },
];

/** Etapa que corresponde a un momento de la obra. */
export const etapaEn = (obra: number): number => {
  let i = 0;
  while (i + 1 < ETAPAS.length && obra >= ETAPAS[i + 1].desde) i++;
  return i;
};

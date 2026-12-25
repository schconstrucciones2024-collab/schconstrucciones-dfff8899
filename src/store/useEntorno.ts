import { create } from "zustand";
import { HOUR_DAY, HOUR_NIGHT, isDay, wrapHour } from "@/lib/skyModel";
import type { VistaId } from "@/lib/cameraViews";
import {
  ESCENARIO_INICIAL,
  escenarioDe,
  normalizarGiro,
  type EscenarioId,
  type Giro,
} from "@/config/escenarios";
import {
  PLACE_MESSAGES, addTree, defaultTrees, keepClear, moveTree, removeTree, treeInfo,
  type Arranque, type HouseFrame, type PlaceCheck, type Tree, type TreeKind,
} from "@/lib/vegetation";

/**
 * Estado del entorno del visor "Diseñá tu casa": hora del día, luces, cielo y vegetación.
 * Está separado de `useConfigurator` a propósito: el diseño de la casa (medidas, precio, enlace para compartir)
 * no cambia con el entorno.
 */
export type EntornoState = {
  /** Hora objetivo (0–24). El visor llega a ella con una transición. */
  hour: number;
  /** `false` salta directo a la hora (por ejemplo al arrastrar el control de hora). */
  animate: boolean;
  houseLights: boolean;
  /** Multiplica la exposición del cielo (0,6–1,6). */
  exposure: number;
  clouds: boolean;
  animateSky: boolean;
  /** Entorno 3D alrededor del lote (relieve, vegetación, mar). Apagado, queda el terreno liso. */
  landscape: boolean;
  showVegetation: boolean;
  /** Parrilla, brasero y leña ilustrativos en el parrillero: no están en el precio, por eso no son parte del diseño. */
  utileriaParrillero: boolean;
  trees: Tree[];
  seeded: boolean;
  /** De qué lugar es la vegetación inicial que está puesta; `null` cuando la persona ya la cambió y no se toca más. */
  arranque: Arranque | null;
  selectedTree: string | null;
  placing: TreeKind | null;
  movingTree: string | null;
  notice: string | null;
  preset: { n: number; id: VistaId | null };
  /** Entorno elegido (ver src/config/escenarios.ts) y el que está a la vista: mientras se prepara el nuevo sigue el anterior. */
  escenario: EscenarioId;
  escenarioVisto: EscenarioId;
  /** `true` mientras se prepara el entorno elegido. */
  escenarioLoading: boolean;
  /** Giro del entorno alrededor de la casa, en cuartos de vuelta: por ejemplo, de qué lado queda el mar. */
  escenarioGiro: Giro;
  /** Caminando por el entorno, a la altura de los ojos (ver `Paseo.tsx`). */
  paseo: boolean;

  setHour: (hour: number, animate?: boolean) => void;
  setDay: () => void;
  setNight: () => void;
  setHouseLights: (on: boolean) => void;
  setExposure: (v: number) => void;
  setClouds: (on: boolean) => void;
  setAnimateSky: (on: boolean) => void;
  setLandscape: (on: boolean) => void;
  setShowVegetation: (on: boolean) => void;
  setUtileriaParrillero: (on: boolean) => void;
  seed: (frame: HouseFrame) => void;
  clear: (frame: HouseFrame) => void;
  setPlacing: (kind: TreeKind | null) => void;
  plant: (at: { x: number; z: number }, frame: HouseFrame) => PlaceCheck;
  selectTree: (id: string | null) => void;
  setMoving: (id: string | null) => void;
  move: (id: string, at: { x: number; z: number }, frame: HouseFrame) => PlaceCheck;
  remove: (id: string) => void;
  removeAll: () => void;
  setNotice: (text: string | null) => void;
  goTo: (id: VistaId) => void;
  reset: (frame: HouseFrame) => void;
  setEscenario: (id: EscenarioId) => void;
  /** El visor avisa cuando el entorno quedó listo o si no se pudo dibujar (queda el terreno liso). */
  escenarioReady: (id: EscenarioId) => void;
  escenarioFailed: (id: EscenarioId) => void;
  setEscenarioGiro: (deg: number) => void;
  setPaseo: (on: boolean) => void;
};

const EXPOSURE_MIN = 0.6, EXPOSURE_MAX = 1.6;
const initial = {
  hour: HOUR_DAY,
  animate: true,
  houseLights: true,
  exposure: 1,
  clouds: true,
  animateSky: true,
  landscape: true,
  showVegetation: true,
  utileriaParrillero: false,
  trees: [] as Tree[], seeded: false, arranque: null as Arranque | null, selectedTree: null as string | null, placing: null as TreeKind | null, movingTree: null as string | null,
  notice: null as string | null,
  preset: { n: 0, id: null as VistaId | null },
  escenario: ESCENARIO_INICIAL as EscenarioId,
  escenarioVisto: ESCENARIO_INICIAL as EscenarioId,
  escenarioLoading: false,
  escenarioGiro: 0 as Giro,
  paseo: false,
};

/** Al llegar a un entorno con mar, la cámara busca el encuadre que lo muestra; caminando, se queda donde está. */
const haciaElMar = (s: EntornoState, id: EscenarioId): Partial<EntornoState> =>
  escenarioDe(id).mar && !s.paseo ? { preset: { n: s.preset.n + 1, id: "mar" } } : {};

export const useEntorno = create<EntornoState>()((set, get) => ({
  ...initial,
  setHour: (hour, animate = true) => set({ hour: wrapHour(Number.isFinite(hour) ? hour : HOUR_DAY), animate }),
  setDay: () => set({ hour: HOUR_DAY, animate: true }),
  setNight: () => set({ hour: HOUR_NIGHT, animate: true }),
  setHouseLights: (houseLights) => set({ houseLights }),
  setExposure: (v) => set({ exposure: Math.min(EXPOSURE_MAX, Math.max(EXPOSURE_MIN, Number.isFinite(v) ? v : 1)) }),
  setClouds: (clouds) => set({ clouds }),
  setAnimateSky: (animateSky) => set({ animateSky }),
  setLandscape: (landscape) =>
    set((s) => ({
      landscape,
      notice: landscape
        ? `Entorno ${escenarioDe(s.escenario).name}: ${escenarioDe(s.escenario).hint.toLowerCase()}.`
        : "Terreno liso: solo el lote, sin paisaje alrededor.",
    })),
  setShowVegetation: (showVegetation) =>
    set({
      showVegetation,
      ...(showVegetation ? {} : { placing: null, selectedTree: null, movingTree: null }),
    }),
  setUtileriaParrillero: (utileriaParrillero) =>
    set({
      utileriaParrillero,
      notice: utileriaParrillero
        ? "Parrilla, brasero y leña a modo ilustrativo: no están incluidos en el precio."
        : null,
    }),
  // Siembra al abrir el visor y, mientras nadie la toque, acomoda la vegetación inicial al entorno que está a la vista.
  seed: (frame) => {
    const { seeded, arranque, escenarioVisto, selectedTree } = get(),
      nuevo = escenarioDe(escenarioVisto).arranque ?? "campo";
    if (seeded && (arranque === null || arranque === nuevo || selectedTree)) return;
    set({ trees: defaultTrees(frame, nuevo), seeded: true, arranque: nuevo });
  },
  clear: (frame) => { const next = keepClear(get().trees, frame); if (next !== get().trees) set({ trees: next }); },
  setPlacing: (placing) =>
    set({
      placing,
      selectedTree: null,
      movingTree: null,
      notice: placing ? `Tocá el terreno para plantar: ${treeInfo(placing).name}.` : null,
      ...(placing ? { showVegetation: true, paseo: false } : {}),
    }),
  plant: (at, frame) => {
    const { placing, trees } = get();
    if (!placing) return { ok: false, reason: "fuera-del-terreno" };
    const r = addTree(trees, placing, at, frame);
    if (r.check.ok) set({ trees: r.trees, arranque: null, selectedTree: r.id ?? null, notice: `${treeInfo(placing).name} plantado. Seguí tocando para agregar más o tocá "Listo".` });
    else set({ notice: PLACE_MESSAGES[r.check.reason] });
    return r.check;
  },
  selectTree: (selectedTree) => set({ selectedTree, ...(selectedTree ? { placing: null } : { movingTree: null }) }),
  setMoving: (movingTree) => set({ movingTree }),
  move: (id, at, frame) => {
    const r = moveTree(get().trees, id, at, frame);
    if (r.check.ok) set({ trees: r.trees, arranque: null });
    return r.check;
  },
  remove: (id) => set((s) => ({ trees: removeTree(s.trees, id), arranque: null, selectedTree: s.selectedTree === id ? null : s.selectedTree, movingTree: null, notice: "Árbol quitado." })),
  removeAll: () => set({ trees: [], arranque: null, selectedTree: null, movingTree: null, placing: null, notice: "Quitaste toda la vegetación." }),
  setNotice: (notice) => set({ notice }),
  // Pedir una vista de cámara termina el paseo.
  goTo: (id) => set((s) => ({ preset: { n: s.preset.n + 1, id }, paseo: false })),
  reset: (frame) => set({ ...initial, trees: defaultTrees(frame), seeded: true, arranque: "campo", preset: { n: get().preset.n, id: null } }),
  setEscenario: (id) => {
    const st = get(),
      { name, hint } = escenarioDe(id);
    if (id === st.escenario) {
      // Elegir un entorno con el terreno liso a la vista lo vuelve a mostrar.
      if (!st.landscape) st.setLandscape(true);
      return;
    }
    // Volver al que sigue a la vista (se había pedido otro que no terminó de prepararse) es inmediato.
    const listo = id === st.escenarioVisto;
    set({
      ...(listo ? haciaElMar(st, id) : {}),
      escenario: id,
      landscape: true,
      escenarioLoading: !listo,
      notice: listo ? `Entorno ${name}: ${hint.toLowerCase()}.` : `Preparando el entorno ${name}…`,
    });
  },
  escenarioReady: (id) => {
    const { name, hint } = escenarioDe(id);
    if (get().escenario !== id || get().escenarioVisto === id) return;
    set({
      ...haciaElMar(get(), id),
      escenarioVisto: id,
      escenarioLoading: false,
      notice: `Entorno ${name}: ${hint.toLowerCase()}.`,
    });
  },
  escenarioFailed: (id) => {
    if (get().escenario !== id) return;
    set({
      escenarioVisto: id,
      escenarioLoading: false,
      landscape: false,
      paseo: false,
      notice: `No se pudo dibujar el entorno ${escenarioDe(id).name} en este dispositivo. Queda el terreno liso.`,
    });
  },
  setEscenarioGiro: (deg) => set({ escenarioGiro: normalizarGiro(deg) }),
  setPaseo: (paseo) =>
    set({ paseo, ...(paseo ? { placing: null, selectedTree: null, movingTree: null } : {}) }),
}));

/**
 * Nivel de luz de las ventanas (0–1) que calcula el cielo en cada cuadro; las aberturas lo leen sin pasar por React.
 * Es un valor mutable a propósito: cambia 60 veces por segundo durante la transición día/noche.
 */
export const sceneGlow = { level: 0 };

/**
 * Hora que se está mostrando en este cuadro (con la transición día/noche ya aplicada). La leen los reflejos del cielo y la
 * postproducción sin pasar por React, igual que `sceneGlow`.
 */
export const skyClock = { hour: HOUR_DAY };

export const modeOf = (hour: number): "dia" | "noche" => (isDay(hour) ? "dia" : "noche");

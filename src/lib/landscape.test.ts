import { describe, it, expect } from "vitest";
import {
  LANDSCAPE,
  LANDSCAPE_BUDGET,
  MEADOW_START,
  UNDERGROWTH_RADIUS,
  bakeGroundMasks,
  clearingDistance,
  sampleMask,
  scatterForest,
  scatterShrubs,
  scatterUndergrowth,
  terrainHeight,
  terrainNormal,
} from "./landscape";
import { LOT_HALF } from "./vegetation";

const levels = ["economico", "alto", "ultra"] as const;

describe("terreno del paisaje", () => {
  it("es plano en todo el lote, donde se apoyan la casa y los árboles plantados", () => {
    for (let x = -LOT_HALF; x <= LOT_HALF; x += 2)
      for (let z = -LOT_HALF; z <= LOT_HALF; z += 2) expect(terrainHeight(x, z)).toBe(0);
  });

  it("nunca baja del nivel del lote y es finito hasta el horizonte", () => {
    for (let r = 0; r <= LANDSCAPE.radius; r += 15)
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
        const h = terrainHeight(Math.cos(a) * r, Math.sin(a) * r);
        expect(Number.isFinite(h)).toBe(true);
        expect(h).toBeGreaterThanOrEqual(0);
      }
  });

  it("sube en lomas suaves, sin escalones ni paredes", () => {
    let max = 0;
    for (let x = -200; x <= 200; x += 1) {
      const step = Math.abs(terrainHeight(x + 1, 37) - terrainHeight(x, 37));
      max = Math.max(max, step);
    }
    // pendiente máxima menor al 60 % entre metros vecinos
    expect(max).toBeLessThan(0.6);
    // y tiene relieve: a 150 m hay lomas de varios metros
    const far = Array.from({ length: 24 }, (_, i) =>
      terrainHeight(Math.cos(i / 3.8) * 150, Math.sin(i / 3.8) * 150),
    );
    expect(Math.max(...far)).toBeGreaterThan(3);
  });

  it("la normal del terreno apunta hacia arriba y está normalizada", () => {
    for (const [x, z] of [
      [0, 0],
      [60, 10],
      [-80, 120],
      [300, -40],
    ] as const) {
      const n = terrainNormal(x, z);
      expect(Math.hypot(...n)).toBeCloseTo(1, 6);
      expect(n[1]).toBeGreaterThan(0.6);
    }
  });
});

describe("bosque alrededor del claro", () => {
  const full = scatterForest(LANDSCAPE_BUDGET.ultra.trees);

  it("siempre es el mismo bosque para la misma semilla", () => {
    expect(scatterForest(300)).toEqual(scatterForest(300));
  });

  it("respeta la cantidad pedida en cada calidad y menos calidad es un raleo del mismo bosque", () => {
    const key = (t: { x: number; z: number }) => `${t.x.toFixed(4)},${t.z.toFixed(4)}`;
    const all = new Set(full.map(key));
    for (const level of levels) {
      const trees = scatterForest(LANDSCAPE_BUDGET[level].trees);
      expect(trees.length).toBeLessThanOrEqual(LANDSCAPE_BUDGET[level].trees);
      expect(trees.length).toBeGreaterThan(LANDSCAPE_BUDGET[level].trees * 0.8);
      for (const t of trees) expect(all.has(key(t))).toBe(true);
    }
  });

  it("no invade el lote: ningún árbol del paisaje dentro del claro", () => {
    for (const t of full) expect(clearingDistance(t.x, t.z)).toBeGreaterThan(LOT_HALF);
  });

  it("apoya cada árbol en el terreno", () => {
    for (const t of full.slice(0, 200)) expect(t.y).toBeCloseTo(terrainHeight(t.x, t.z), 6);
  });

  it("no apila troncos: ningún par de árboles a menos de 1,2 m", () => {
    const sorted = full.slice().sort((a, b) => a.x - b.x);
    let min = Infinity;
    for (let i = 0; i < sorted.length; i++)
      for (let j = i + 1; j < sorted.length && sorted[j]!.x - sorted[i]!.x < min; j++)
        min = Math.min(min, Math.hypot(sorted[j]!.x - sorted[i]!.x, sorted[j]!.z - sorted[i]!.z));
    expect(min).toBeGreaterThan(1.2);
  });

  it("mezcla especies, modelos, tamaños y orientaciones (no se ve clonado)", () => {
    const kinds = new Set(full.map((t) => t.kind));
    expect(kinds.has("pino")).toBe(true);
    expect(kinds.has("eucalipto")).toBe(true);
    expect(kinds.has("palmera")).toBe(true);
    for (const kind of ["pino", "eucalipto"] as const) {
      const ofKind = full.filter((t) => t.kind === kind);
      expect(new Set(ofKind.map((t) => t.variant)).size).toBeGreaterThanOrEqual(3);
      const scales = ofKind.map((t) => t.scale);
      expect(Math.max(...scales) / Math.min(...scales)).toBeGreaterThan(1.8);
    }
    const rots = new Set(full.map((t) => Math.round(t.rot * 10)));
    expect(rots.size).toBeGreaterThan(40);
  });
});

describe("arbustos, pastos y helechos", () => {
  const trees = scatterForest(LANDSCAPE_BUDGET.alto.trees);
  const shrubs = scatterShrubs(LANDSCAPE_BUDGET.alto.shrubs, trees);
  const masks = bakeGroundMasks(trees, shrubs, 128);

  it("los mapas del suelo cubren el bosque y dejan el lote sin sombra ni hojarasca", () => {
    expect(masks.data.length).toBe(128 * 128 * 4);
    expect(sampleMask(masks, 0, 0, 0)).toBeLessThan(0.05);
    expect(sampleMask(masks, 0, 0, 1)).toBeLessThan(0.05);
    const shaded = trees.filter((t) => t.kind !== "palmera").slice(0, 60);
    const mean = shaded.reduce((s, t) => s + sampleMask(masks, t.x, t.z, 0), 0) / shaded.length;
    expect(mean).toBeGreaterThan(0.2);
  });

  it("los arbustos no caen en el lote", () => {
    expect(shrubs.length).toBeGreaterThan(LANDSCAPE_BUDGET.alto.shrubs * 0.6);
    for (const s of shrubs) expect(clearingDistance(s.x, s.z)).toBeGreaterThan(LOT_HALF);
  });

  it("pastos altos y helechos solo fuera del lote, hasta su radio, y siempre los mismos", () => {
    const plants = scatterUndergrowth(3000, 200, masks);
    expect(plants).toEqual(scatterUndergrowth(3000, 200, masks));
    expect(plants.filter((p) => p.kind !== "helecho").length).toBeLessThanOrEqual(3000);
    expect(plants.filter((p) => p.kind === "helecho").length).toBeLessThanOrEqual(200);
    expect(plants.length).toBeGreaterThan(2000);
    for (const p of plants) {
      expect(clearingDistance(p.x, p.z)).toBeGreaterThanOrEqual(MEADOW_START);
      expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(UNDERGROWTH_RADIUS + 1e-6);
    }
    const kinds = new Set(plants.map((p) => p.kind));
    expect(kinds).toEqual(new Set(["pasto", "pasto-seco", "helecho"]));
  });

  it("cada calidad pide menos vegetación que la siguiente", () => {
    for (const k of ["trees", "shrubs", "tufts", "ferns"] as const) {
      expect(LANDSCAPE_BUDGET.economico[k]).toBeLessThan(LANDSCAPE_BUDGET.alto[k]);
      expect(LANDSCAPE_BUDGET.alto[k]).toBeLessThan(LANDSCAPE_BUDGET.ultra[k]);
    }
  });
});

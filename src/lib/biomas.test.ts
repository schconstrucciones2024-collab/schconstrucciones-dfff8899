import { describe, expect, it } from "vitest";
import { BIOMAS, NIVEL_MAR, desdeCosta, enCosta, marAdentro, orilla } from "./biomas";
import {
  LANDSCAPE,
  LANDSCAPE_BUDGET,
  clearingDistance,
  scatterForest,
  scatterShrubs,
  terrainHeight,
  terrainNormal,
  type BiomaId,
} from "./landscape";
import { LOT_HALF } from "./vegetation";

const IDS = Object.keys(BIOMAS) as BiomaId[];
const alto = LANDSCAPE_BUDGET.alto;

describe.each(IDS)("terreno de %s", (id) => {
  const bioma = BIOMAS[id];

  it("es plano en todo el lote, donde se apoyan la casa y los árboles plantados", () => {
    for (let x = -LOT_HALF; x <= LOT_HALF; x += 3)
      for (let z = -LOT_HALF; z <= LOT_HALF; z += 3)
        expect(Math.abs(terrainHeight(x, z, bioma))).toBe(0);
  });

  it("es finito hasta el horizonte y solo la costa baja del nivel del lote", () => {
    let min = Infinity;
    for (let r = 0; r <= LANDSCAPE.radius; r += 20)
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
        const h = terrainHeight(Math.cos(a) * r, Math.sin(a) * r, bioma);
        expect(Number.isFinite(h)).toBe(true);
        min = Math.min(min, h);
      }
    if (id === "costa") expect(min).toBeLessThan(NIVEL_MAR);
    else expect(min).toBeGreaterThanOrEqual(0);
  });

  it("no tiene escalones: se puede caminar", () => {
    for (let x = -100; x < 100; x += 1) {
      expect(Math.abs(terrainHeight(x + 1, 61, bioma) - terrainHeight(x, 61, bioma))).toBeLessThan(
        0.6,
      );
      const n = terrainNormal(x, -58, 0.75, bioma);
      expect(Math.hypot(...n)).toBeCloseTo(1, 6);
      expect(n[1]).toBeGreaterThan(0.6);
    }
  });
});

describe.each(IDS)("vegetación de %s", (id) => {
  const bioma = BIOMAS[id],
    arboles = scatterForest(alto.trees, bioma),
    arbustos = scatterShrubs(alto.shrubs, arboles, bioma);

  it("tiene árboles y arbustos, siempre en el mismo lugar", () => {
    expect(arboles.length).toBeGreaterThan(40);
    expect(arbustos.length).toBeGreaterThan(20);
    expect(scatterForest(alto.trees, bioma)).toEqual(arboles);
  });

  it("nada crece encima de la casa: el claro queda libre", () => {
    const libre = Math.min(LOT_HALF, ...arboles.map((a) => bioma.edge(a.x, a.z)));
    expect(libre).toBeGreaterThanOrEqual(19);
    for (const a of arboles)
      expect(clearingDistance(a.x, a.z)).toBeGreaterThanOrEqual(libre - 1e-6);
    for (const a of arbustos) expect(clearingDistance(a.x, a.z)).toBeGreaterThan(libre - 4);
  });

  it("cada árbol se apoya en el terreno", () => {
    for (const a of arboles.slice(0, 150))
      expect(a.y).toBeCloseTo(terrainHeight(a.x, a.z, bioma), 6);
  });
});

describe("costa", () => {
  it("la orilla queda a distancia de la casa y el fondo del mar baja desde ahí", () => {
    for (let t = -200; t <= 200; t += 20) {
      const s = orilla(t),
        enLaOrilla = desdeCosta(s, t),
        adentro = desdeCosta(s + 30, t);
      expect(marAdentro(enLaOrilla.x, enLaOrilla.z)).toBeCloseTo(0, 2);
      expect(terrainHeight(enLaOrilla.x, enLaOrilla.z, BIOMAS.costa)).toBeCloseTo(NIVEL_MAR, 1);
      expect(terrainHeight(adentro.x, adentro.z, BIOMAS.costa)).toBeLessThan(NIVEL_MAR - 1);
    }
    expect(marAdentro(0, 0)).toBeLessThan(-LOT_HALF * Math.SQRT2);
  });

  it("las coordenadas de la costa van y vuelven", () => {
    const { s, t } = enCosta(31, -72),
      p = desdeCosta(s, t);
    expect(p.x).toBeCloseTo(31, 2);
    expect(p.z).toBeCloseTo(-72, 2);
  });

  it("no hay árboles ni arbustos en la playa ni en el agua", () => {
    const arboles = scatterForest(alto.trees, BIOMAS.costa);
    for (const a of arboles) expect(marAdentro(a.x, a.z)).toBeLessThan(-36);
    for (const a of scatterShrubs(alto.shrubs, arboles, BIOMAS.costa))
      expect(marAdentro(a.x, a.z)).toBeLessThan(-36);
  });
});

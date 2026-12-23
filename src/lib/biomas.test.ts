import { describe, expect, it } from "vitest";
import { BIOMAS } from "./biomas";
import { desdeCosta, enCosta, marAdentro } from "./costa";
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

  it("es finito hasta el horizonte y solo donde hay mar baja del nivel del lote", () => {
    let min = Infinity;
    for (let r = 0; r <= LANDSCAPE.radius; r += 20)
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
        const h = terrainHeight(Math.cos(a) * r, Math.sin(a) * r, bioma);
        expect(Number.isFinite(h)).toBe(true);
        min = Math.min(min, h);
      }
    if (bioma.mar) expect(min).toBeLessThan(bioma.mar.nivel);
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

const CON_MAR = Object.values(BIOMAS).flatMap((b) =>
  b.mar ? [{ id: b.id, bioma: b, mar: b.mar }] : [],
);

describe.each(CON_MAR)("mar de $id", ({ bioma, mar }) => {
  it("la orilla queda a distancia de la casa y el fondo del mar baja desde ahí", () => {
    for (let t = -200; t <= 200; t += 20) {
      const s = mar.orilla(t),
        enLaOrilla = desdeCosta(s, t),
        adentro = desdeCosta(s + 30, t);
      expect(marAdentro(mar, enLaOrilla.x, enLaOrilla.z)).toBeCloseTo(0, 2);
      expect(terrainHeight(enLaOrilla.x, enLaOrilla.z, bioma)).toBeCloseTo(mar.nivel, 0);
      expect(terrainHeight(adentro.x, adentro.z, bioma)).toBeLessThan(mar.nivel - 1);
    }
    expect(marAdentro(mar, 0, 0)).toBeLessThan(-LOT_HALF * Math.SQRT2);
  });

  it("no hay árboles ni arbustos en la playa ni en el agua", () => {
    const arboles = scatterForest(alto.trees, bioma);
    for (const a of arboles) expect(marAdentro(mar, a.x, a.z)).toBeLessThan(-30);
    for (const a of scatterShrubs(alto.shrubs, arboles, bioma))
      expect(marAdentro(mar, a.x, a.z)).toBeLessThan(-26);
  });
});

describe("coordenadas de la costa", () => {
  it("van y vuelven", () => {
    const { s, t } = enCosta(31, -72),
      p = desdeCosta(s, t);
    expect(p.x).toBeCloseTo(31, 2);
    expect(p.z).toBeCloseTo(-72, 2);
  });
});

describe("viento del mar", () => {
  it("de cara al mar los árboles son más bajos y se inclinan tierra adentro", () => {
    const arboles = scatterForest(alto.trees, BIOMAS.punta).filter((a) => a.kind === "nativo"),
      mar = BIOMAS.punta.mar as NonNullable<typeof BIOMAS.punta.mar>,
      promedio = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length,
      cerca = arboles.filter((a) => marAdentro(mar, a.x, a.z) > -110),
      lejos = arboles.filter((a) => marAdentro(mar, a.x, a.z) < -170);
    expect(cerca.length).toBeGreaterThan(8);
    expect(promedio(cerca.map((a) => a.scale))).toBeLessThan(
      promedio(lejos.map((a) => a.scale)) * 0.8,
    );
    // hacia dónde se va la punta del tronco, con el giro propio del árbol
    for (const a of cerca) {
      const g = a.rot - a.leanDir;
      expect(Math.sin(g) * 0.342 + Math.cos(g) * -0.9397).toBeCloseTo(-1, 3);
    }
  });
});

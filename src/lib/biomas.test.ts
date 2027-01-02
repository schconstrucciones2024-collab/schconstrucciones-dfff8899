import { describe, expect, it } from "vitest";
import { alPaisaje, type Giro } from "@/config/escenarios";
import { apoyoDe, conApoyo } from "./apoyo";
import { BIOMAS } from "./biomas";
import { desdeCosta, enCosta, marAdentro } from "./costa";
import { aLaOrilla } from "./litoral";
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
import { LOT_HALF, toWorld, type HouseFrame } from "./vegetation";

const IDS = Object.keys(BIOMAS) as BiomaId[];
const alto = LANDSCAPE_BUDGET.alto;

describe.each(IDS)("terreno de %s", (id) => {
  const bioma = BIOMAS[id];

  it("es plano debajo de la casa, esté donde esté y mire para donde mire", () => {
    const casa = (x: number, z: number, rotation: number): HouseFrame => ({
      position: { x, z },
      rotation,
      contour: [
        { x: -5, z: -4 },
        { x: 5, z: -4 },
        { x: 5, z: 4 },
        { x: -5, z: 4 },
      ],
    });
    for (const [x, z, rot, giro] of [
      [0, 0, 0, 0],
      [7, -6, 0.6, 90],
      [-9, 8, 2.2, 270],
    ] as [number, number, number, Giro][]) {
      const h = casa(x, z, rot),
        suelo = conApoyo(bioma, apoyoDe(h, giro));
      for (let u = -6; u <= 6; u += 2)
        for (let v = -5; v <= 5; v += 2) {
          const w = toWorld({ x: u, z: v }, h),
            q = alPaisaje(w.x, w.z, giro);
          expect(Math.abs(suelo(q.x, q.z))).toBeLessThan(1e-5);
        }
    }
  });

  it("el lote entero es plano o, si tiene relieve propio, de lomas bajas y suaves", () => {
    for (let x = -LOT_HALF; x <= LOT_HALF; x += 3)
      for (let z = -LOT_HALF; z <= LOT_HALF; z += 3) {
        const h = terrainHeight(x, z, bioma);
        if (!bioma.relieveEnLote) expect(Math.abs(h)).toBe(0);
        else {
          expect(Math.abs(h)).toBeLessThan(Math.hypot(x, z) < 24 ? 2 : 4.6);
          expect(terrainNormal(x, z, 0.75, bioma)[1]).toBeGreaterThan(0.85);
        }
      }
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
    let enLaOrilla = 0,
      adentro = 0;
    for (let s = -40; s <= 260; s += 1.5)
      for (let t = -200; t <= 200; t += 5) {
        const p = desdeCosta(s, t),
          m = marAdentro(mar, p.x, p.z);
        // donde hay piedra, la orilla es un escalón y no una playa
        if (bioma.piedra && bioma.piedra(p.x, p.z) > mar.nivel - 3) continue;
        const h = terrainHeight(p.x, p.z, bioma);
        if (Math.abs(m) < 0.7) {
          enLaOrilla++;
          expect(Math.abs(h - mar.nivel)).toBeLessThan(0.5);
        }
        if (m > 28 && m < 32) {
          adentro++;
          expect(h).toBeLessThan(mar.nivel - 0.9);
        }
      }
    expect(enLaOrilla).toBeGreaterThan(40);
    expect(adentro).toBeGreaterThan(80);
    expect(marAdentro(mar, 0, 0)).toBeLessThan(-LOT_HALF * Math.SQRT2);
  });

  it("no hay árboles ni arbustos en la playa ni en el agua", () => {
    const arboles = scatterForest(alto.trees, bioma),
      // en la costa de piedra no hay arena volada: las plantas arrancan apenas termina la roca
      enPiedra = (x: number, z: number) => {
        const { s, t } = enCosta(x, z);
        return bioma.id === "punta" && aLaOrilla(s, t).roca > 0.35;
      };
    for (const a of arboles)
      expect(marAdentro(mar, a.x, a.z)).toBeLessThan(enPiedra(a.x, a.z) ? -12 : -30);
    for (const a of scatterShrubs(alto.shrubs, arboles, bioma))
      expect(marAdentro(mar, a.x, a.z)).toBeLessThan(enPiedra(a.x, a.z) ? -12 : -26);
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
    const arboles = scatterForest(alto.trees, BIOMAS.punta).filter((a) => a.kind === "pinoCosta"),
      mar = BIOMAS.punta.mar as NonNullable<typeof BIOMAS.punta.mar>,
      promedio = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length,
      // en la primera franja del pueblo casi no quedan árboles: los de cara al mar son los de las primeras cuadras
      cerca = arboles.filter((a) => marAdentro(mar, a.x, a.z) > -160),
      lejos = arboles.filter((a) => marAdentro(mar, a.x, a.z) < -215);
    expect(cerca.length).toBeGreaterThan(8);
    expect(lejos.length).toBeGreaterThan(8);
    expect(promedio(cerca.map((a) => a.scale))).toBeLessThan(
      promedio(lejos.map((a) => a.scale)) * 0.85,
    );
    // hacia dónde se va la punta del tronco, con el giro propio del árbol
    for (const a of cerca) {
      const g = a.rot - a.leanDir;
      expect(Math.sin(g) * 0.342 + Math.cos(g) * -0.9397).toBeCloseTo(-1, 3);
    }
  });
});

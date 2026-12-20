import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODEL, STAGES, buildWoodframe } from "./woodframeModel";

const read = (file: string) => readFileSync(`${process.cwd()}/${file}`, "utf8");

describe("maqueta woodframe del hero", () => {
  const members = buildWoodframe();

  it("cada pieza tiene una etapa de armado válida y medidas positivas", () => {
    expect(members.length).toBeGreaterThan(100);
    for (const m of members) {
      expect(m.stage).toBeGreaterThanOrEqual(0);
      expect(m.stage).toBeLessThan(STAGES.length);
      for (const v of [...m.pos, ...m.size]) expect(Number.isFinite(v)).toBe(true);
      for (const v of m.size) expect(v).toBeGreaterThan(0);
    }
  });

  it("todas las etapas tienen piezas, en orden: de los pilotes a las placas", () => {
    const stages = new Set(members.map((m) => m.stage));
    expect([...stages].sort((a, b) => a - b)).toEqual(STAGES.map((_, i) => i));
  });

  it("la maqueta entra en su terreno: nada queda por debajo del piso ni lejos del plano", () => {
    const reach = MODEL.length / 2 + MODEL.overhang + 0.5;
    for (const m of members) {
      expect(m.pos[1] - m.size[1] / 2).toBeGreaterThanOrEqual(-0.001);
      expect(Math.abs(m.pos[0])).toBeLessThanOrEqual(reach);
      expect(Math.abs(m.pos[2])).toBeLessThanOrEqual(MODEL.width / 2 + MODEL.deck + 0.5);
    }
  });

  it("es un esquema ilustrativo, y la página lo dice", () => {
    const sheet = read("src/components/plano/HeroSheet.tsx");
    expect(sheet).toContain("maqueta ilustrativa");
    expect(sheet).toContain("Esquema sin escala");
    // La vista "Obra" usa la foto real de Lo de Cata y la superficie de su ficha, no un dato inventado.
    expect(sheet).toContain("PROJECT_FACTS");
    expect(sheet).toContain("/images/hero-obra-1736.webp");
  });
});

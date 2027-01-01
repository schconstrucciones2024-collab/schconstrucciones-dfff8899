import { describe, expect, it } from "vitest";
import { brillo, cieloDeLaHora } from "./cieloDeLaHora";
import { cieloHacia, type Rgb } from "./atmosfera";
import { NUBES_MEDIAS_GLSL, sumarNubes } from "./nubesMedias";

describe("las nubes en promedio", () => {
  const mira = (hora: number, altura: number) => {
    const c = cieloDeLaHora(hora),
      y = Math.sin((altura * Math.PI) / 180),
      solo = cieloHacia(c.tabla, [Math.cos((altura * Math.PI) / 180), y, 0], c.sol),
      con = sumarNubes([...solo] as Rgb, y, c.solEnNubes, c.cieloEnNubes);
    return { solo, con };
  };
  it("de día aclaran el cielo y le sacan azul: las sombras quedan menos cargadas", () => {
    for (const altura of [10, 30, 60]) {
      const { solo, con } = mira(13, altura);
      expect(brillo(con) / brillo(solo), `a ${altura}°`).toBeGreaterThan(1.1);
      expect(brillo(con) / brillo(solo), `a ${altura}°`).toBeLessThan(2);
      expect(con[2] / con[0]).toBeLessThan(solo[2] / solo[0]);
    }
  });
  it("cerca del horizonte pesan más que arriba, y bajo el horizonte no cambian nada", () => {
    const suma = (altura: number) => brillo(mira(13, altura).con) - brillo(mira(13, altura).solo);
    expect(suma(15)).toBeGreaterThan(suma(70));
    expect(sumarNubes([1, 2, 3], -0.2, [5, 5, 5], [1, 1, 1])).toEqual([1, 2, 3]);
  });
  it("la versión de la placa usa los mismos uniforms que las nubes", () => {
    for (const u of ["nubesHay", "nubesSol", "nubesCielo"]) expect(NUBES_MEDIAS_GLSL).toContain(u);
    expect(NUBES_MEDIAS_GLSL).not.toContain("NaN");
  });
});

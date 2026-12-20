import { describe, expect, it } from "vitest";
import {
  ESCENARIO_IDS,
  ESCENARIOS_FOTO,
  PHOTO_GROUND,
  decodeRadiance,
  encodeRadiance,
  escenarioFoto,
  groundTint,
  rotateSun,
} from "./escenarios";

describe("escenarios fotográficos del visor", () => {
  // Vite lista los archivos reales de public/escenarios (no los importa): sirve para verificar que no falte ninguno.
  const files = new Set(Object.keys(import.meta.glob("../../public/escenarios/*/*.jpg")));

  it("hay cielo dinámico y tres fotos, con identificadores únicos", () => {
    expect(ESCENARIO_IDS).toEqual(["dinamico", "pradera", "costa", "monte"]);
    expect(escenarioFoto("dinamico")).toBeNull();
    for (const f of ESCENARIOS_FOTO) expect(escenarioFoto(f.id)).toBe(f);
  });

  it("cada escenario tiene su luz y su fondo (escritorio y celular) en public/escenarios", () => {
    for (const f of ESCENARIOS_FOTO) {
      for (const url of [f.light, f.background, f.backgroundSmall]) {
        expect(url.startsWith(`/escenarios/${f.id}/`), url).toBe(true);
        expect(files.has(`../../public${url}`), url).toBe(true);
      }
    }
  });

  it("las fotos son de Poly Haven (dominio público) y llevan su crédito", () => {
    for (const f of ESCENARIOS_FOTO) {
      expect(f.credit.url).toMatch(/^https:\/\/polyhaven\.com\/a\/[a-z0-9_]+$/);
      expect(f.credit.author.length).toBeGreaterThan(2);
      expect(f.credit.title.length).toBeGreaterThan(2);
    }
  });

  it("el sol de cada foto está sobre el horizonte, con color e intensidad válidos", () => {
    for (const f of ESCENARIOS_FOTO) {
      expect(Math.hypot(...f.sunDir)).toBeCloseTo(1, 2);
      expect(f.sunDir[1]).toBeGreaterThan(0.2);
      expect(Math.max(...f.sunColor)).toBeCloseTo(1, 3);
      expect(Math.min(...f.sunColor)).toBeGreaterThan(0.5);
      expect(f.sunIntensity).toBeGreaterThan(0);
      expect(f.exposure).toBeGreaterThan(0);
      expect(f.lightScale).toBeGreaterThan(0);
      expect(f.backgroundScale).toBeGreaterThan(0);
      for (const a of f.groundAlbedo) {
        expect(a).toBeGreaterThan(0);
        expect(a).toBeLessThan(1);
      }
    }
  });

  it("la decodificación del alto rango es la inversa de la de procesar.py", () => {
    expect(decodeRadiance(0, 0.5)).toBe(0);
    for (const scale of [0.03, 0.37, 2]) {
      let previous = -1;
      for (let byte = 0; byte <= 255; byte++) {
        const value = decodeRadiance(byte, scale);
        expect(value).toBeGreaterThanOrEqual(previous);
        previous = value;
      }
      for (const radiance of [0.001, 0.05, 0.4, 1, 3, 12]) {
        const byte = encodeRadiance(radiance * scale, scale);
        // 8 bits: error relativo chico en la zona media y acotado en los extremos
        const back = decodeRadiance(byte, scale) / scale;
        expect(Math.abs(back - radiance) / radiance).toBeLessThan(radiance < 0.01 ? 0.6 : 0.08);
      }
    }
  });

  it("el tinte del terreno iguala el color medio de la foto y se acota", () => {
    expect(groundTint([0.06, 0.06, 0.03], [0.06, 0.12, 0.03])).toEqual([1, 0.5, 1]);
    expect(groundTint([1, 0.001, 0.5], [0.1, 0.5, 0])).toEqual([4, 0.25, 4]);
  });

  it("girar el escenario gira el sol alrededor del eje vertical", () => {
    const [f] = ESCENARIOS_FOTO;
    if (!f) throw new Error("sin escenarios");
    expect(rotateSun(f.sunDir, 0)).toEqual(f.sunDir);
    const turned = rotateSun(f.sunDir, 90);
    expect(turned[1]).toBe(f.sunDir[1]);
    expect(Math.hypot(...turned)).toBeCloseTo(Math.hypot(...f.sunDir), 10);
    rotateSun(f.sunDir, 360).forEach((v, i) => expect(v).toBeCloseTo(f.sunDir[i]!, 10));
    // +90°: lo que estaba hacia +z pasa a +x (misma convención que el giro del fondo y de la luz en three.js)
    rotateSun([0, 0, 1], 90).forEach((v, i) => expect(v).toBeCloseTo([1, 0, 0][i]!, 10));
  });

  it("el terreno texturado se funde con la foto lejos de la casa", () => {
    expect(PHOTO_GROUND.inner).toBeGreaterThan(15);
    expect(PHOTO_GROUND.outer).toBeGreaterThan(PHOTO_GROUND.inner);
  });
});

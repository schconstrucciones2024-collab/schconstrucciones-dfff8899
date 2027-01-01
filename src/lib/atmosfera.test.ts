import { describe, expect, it } from "vitest";
import {
  calcularCielo,
  cieloHacia,
  faseMie,
  faseRayleigh,
  luzDelCieloAbierto,
  transmitancia,
  type Rgb,
} from "./atmosfera";

const G = Math.PI / 180;
/** Dirección con altura y rumbo en grados; el sol está siempre hacia +x. */
const hacia = (alto: number, rumbo: number): Rgb => [
  Math.cos(alto * G) * Math.cos(rumbo * G),
  Math.sin(alto * G),
  Math.cos(alto * G) * Math.sin(rumbo * G),
];
const luma = (c: Rgb) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe("la luz del sol a través del aire", () => {
  it("de frente pasa casi toda; rasante se pierde sobre todo el azul", () => {
    const alto = transmitancia(0, 1),
      bajo = transmitancia(0, 0.02);
    for (const v of alto) expect(v).toBeGreaterThan(0.6);
    expect(alto[0]).toBeGreaterThan(alto[2]);
    expect(bajo[0] / bajo[2]).toBeGreaterThan(5);
    expect(luma(bajo)).toBeLessThan(luma(alto) * 0.6);
  });
  it("desde más arriba se pierde menos", () => {
    expect(luma(transmitancia(5, 0.1))).toBeGreaterThan(luma(transmitancia(0, 0.1)));
  });
});

describe("el color del cielo", () => {
  const mediodia = calcularCielo(Math.sin(65 * G)),
    atardecer = calcularCielo(Math.sin(1 * G)),
    solAlto = hacia(65, 0),
    solBajo = hacia(1, 0);
  it("de día es azul arriba y más claro y blanco cerca del horizonte", () => {
    const cenit = cieloHacia(mediodia, [0, 1, 0], solAlto),
      horizonte = cieloHacia(mediodia, hacia(3, 120), solAlto);
    expect(cenit[2]).toBeGreaterThan(cenit[0] * 2);
    expect(luma(horizonte)).toBeGreaterThan(luma(cenit) * 1.5);
    expect(horizonte[2] / horizonte[0]).toBeLessThan(cenit[2] / cenit[0]);
  });
  it("al atardecer se pone rojizo del lado del sol y no del otro", () => {
    const sol = cieloHacia(atardecer, hacia(3, 0), solBajo),
      contra = cieloHacia(atardecer, hacia(30, 180), solBajo);
    expect(sol[0]).toBeGreaterThan(sol[2]);
    expect(contra[2]).toBeGreaterThan(contra[0]);
  });
  it("no tiene valores inválidos ni saltos al dar la vuelta", () => {
    for (const [cielo, sol] of [
      [mediodia, solAlto],
      [atardecer, solBajo],
    ] as const)
      for (const alto of [0, 1, 5, 20, 60, 89]) {
        let antes = luma(cieloHacia(cielo, hacia(alto, 0), sol));
        for (let r = 5; r <= 360; r += 5) {
          const v = cieloHacia(cielo, hacia(alto, r), sol);
          expect(v.every((x) => Number.isFinite(x) && x >= 0)).toBe(true);
          const ahora = luma(v);
          expect(Math.abs(Math.log2(ahora / antes)), `${alto}° ${r}°`).toBeLessThan(1);
          antes = ahora;
        }
      }
  });
  it("la luz del cielo despejado es una parte creíble de la del sol", () => {
    const cielo = luma(luzDelCieloAbierto(mediodia)),
      directa = luma(transmitancia(0, Math.sin(65 * G))) * Math.sin(65 * G);
    // (mediciones de cielos limpios: entre un 8 y un 25 %)
    expect(cielo / directa).toBeGreaterThan(0.05);
    expect(cielo / directa).toBeLessThan(0.3);
  });
});

describe("hacia dónde se dispersa la luz", () => {
  it("las dos fases suman 1 en toda la esfera", () => {
    for (const fase of [faseRayleigh, (c: number) => faseMie(c)]) {
      const N = 20000;
      let suma = 0;
      for (let i = 0; i < N; i++) suma += (fase(((i + 0.5) / N) * 2 - 1) * 4 * Math.PI) / N;
      expect(suma).toBeCloseTo(1, 2);
    }
  });
});

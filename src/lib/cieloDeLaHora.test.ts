import { describe, expect, it } from "vitest";
import {
  alturaParaElCielo,
  brillo,
  cieloDeLaHora,
  exposicion,
  horizonteHacia,
  reboteDelSuelo,
  solDelCielo,
  sueloBlanco,
} from "./cieloDeLaHora";
import { cieloHacia } from "./atmosfera";
import { sunDirection } from "./skyModel";
import { tono } from "./tono";

const HORAS = Array.from({ length: 48 }, (_, i) => i / 2);
/** Cuánto se ve, con la exposición de la hora, una pared de frente al sol y una a la sombra, que recibe medio cielo y lo que devuelve la arena. */
const visto = (h: number, color: number) => {
  const c = cieloDeLaHora(h),
    sombra =
      (brillo(c.luz) + Math.PI * (brillo(c.relleno) + brillo(reboteDelSuelo(c, "#bab29e")))) / 2,
    alSol = sombra + brillo(c.principal.color);
  return {
    sombra: (sombra * color * c.exposicion) / Math.PI,
    alSol: (alSol * color * c.exposicion) / Math.PI,
  };
};

describe("el cielo de cada hora", () => {
  it("todo lo que sale de la cuenta es un número y ninguna luz es negativa", () => {
    for (const h of HORAS) {
      const c = cieloDeLaHora(h);
      for (const v of [
        ...c.cenit,
        ...c.horizonte,
        ...c.luz,
        ...c.principal.color,
        ...c.relleno,
        ...c.solEnNubes,
        ...c.cieloEnNubes,
        c.exposicion,
      ]) {
        expect(Number.isFinite(v), `${h} h`).toBe(true);
        expect(v, `${h} h`).toBeGreaterThanOrEqual(0);
      }
      expect(c.tabla.aire.every(Number.isFinite) && c.tabla.polvo.every(Number.isFinite)).toBe(
        true,
      );
    }
  });
  it("la luz que da sombra siempre viene de arriba del horizonte y mide uno", () => {
    for (const h of HORAS) {
      const { hacia } = cieloDeLaHora(h).principal;
      expect(hacia[1], `${h} h`).toBeGreaterThanOrEqual(0.12 - 1e-9);
      expect(Math.hypot(...hacia)).toBeCloseTo(1, 6);
    }
  });
  it("de día manda el sol y su luz se apaga con el crepúsculo; a la noche queda la luna, mucho más floja", () => {
    for (const h of [9, 12, 15])
      expect(brillo(cieloDeLaHora(h).principal.color), `${h} h`).toBeGreaterThan(2.5);
    for (const h of [21.5, 23, 1, 3]) {
      const luz = brillo(cieloDeLaHora(h).principal.color);
      expect(luz, `${h} h`).toBeLessThan(0.6);
      expect(luz, `${h} h`).toBeGreaterThan(0.05);
    }
  });
  it("al mediodía el cielo es azul; en el atardecer, el horizonte del lado del sol es cálido y el cenit sigue azul", () => {
    const dia = cieloDeLaHora(13);
    expect(dia.cenit[2]).toBeGreaterThan(dia.cenit[0] * 2);
    const tarde = cieloDeLaHora(18.6),
      [x, , z] = tarde.sol,
      haciaElSol = horizonteHacia(tarde, x, z),
      alOtroLado = horizonteHacia(tarde, -x, -z);
    expect(haciaElSol[0]).toBeGreaterThan(haciaElSol[2] * 1.3);
    expect(brillo(haciaElSol)).toBeGreaterThan(brillo(alOtroLado));
    expect(tarde.cenit[2]).toBeGreaterThan(tarde.cenit[0]);
  });
  it("el cielo es más claro cerca del horizonte que en el cenit", () => {
    for (const h of [10, 13, 16]) {
      const c = cieloDeLaHora(h);
      expect(brillo(c.horizonte), `${h} h`).toBeGreaterThan(brillo(c.cenit));
    }
  });
  it("no hay saltos: entre una hora y cinco minutos después, lo que se ve cambia de a poco", () => {
    let antes = visto(0, 0.5);
    for (let h = 1 / 12; h <= 24; h += 1 / 12) {
      const ahora = visto(h, 0.5);
      for (const k of ["sombra", "alSol"] as const)
        expect(Math.abs(Math.log2(ahora[k] / antes[k])), `${h.toFixed(2)} h, ${k}`).toBeLessThan(
          0.9,
        );
      antes = ahora;
    }
  });
});

describe("la exposición", () => {
  it("una pared blanca al sol no se quema y una de color medio a la sombra no se cierra, a ninguna hora del día", () => {
    for (let h = 7.5; h <= 17.5; h += 0.5) {
      const blanca = visto(h, 0.8).alSol,
        media = visto(h, 0.35).sombra;
      expect(tono([blanca, blanca, blanca])[1], `${h} h, blanca al sol`).toBeLessThan(0.97);
      expect(tono([media, media, media])[1], `${h} h, media a la sombra`).toBeGreaterThan(0.02);
    }
  });
  it("sube a medida que baja el sol, sin pasar de tres diafragmas", () => {
    for (let a = -1; a < 60; a += 1)
      expect(exposicion(a + 1)).toBeLessThanOrEqual(exposicion(a) + 1e-9);
    for (let a = -30; a < 80; a += 2) {
      expect(exposicion(a)).toBeGreaterThan(0.8);
      expect(exposicion(a)).toBeLessThan(3);
    }
  });
});

describe("el sol que pinta el cielo", () => {
  it("arriba coincide con el de las sombras y cerca del horizonte baja más despacio", () => {
    expect(alturaParaElCielo(60)).toBeGreaterThan(58);
    expect(alturaParaElCielo(60)).toBeLessThan(61);
    expect(alturaParaElCielo(3)).toBeCloseTo(3, 6);
    expect(alturaParaElCielo(-20)).toBeGreaterThan(-6);
    for (let a = -30; a < 80; a += 1)
      expect(alturaParaElCielo(a + 1)).toBeGreaterThan(alturaParaElCielo(a));
  });
  it("sale y se pone por el mismo rumbo", () => {
    for (const h of [6.5, 9, 13, 17, 18.5]) {
      const a = solDelCielo(h),
        b = sunDirection(h);
      expect(Math.atan2(a[2], a[0]), `${h} h`).toBeCloseTo(Math.atan2(b[2], b[0]), 6);
    }
  });
});

describe("la luz que devuelve el suelo", () => {
  it("la arena devuelve más que el pasto, cada uno de su color, y de noche casi nada", () => {
    const dia = cieloDeLaHora(13),
      arena = reboteDelSuelo(dia, "#cabfa5"),
      pasto = reboteDelSuelo(dia, "#4c5e2b");
    expect(brillo(arena)).toBeGreaterThan(brillo(pasto) * 2);
    expect(pasto[1]).toBeGreaterThan(pasto[2] * 2);
    expect(brillo(reboteDelSuelo(cieloDeLaHora(23), "#cabfa5"))).toBeLessThan(brillo(arena) / 5);
  });
  it("con más suelo al sol devuelve más", () => {
    const c = cieloDeLaHora(11);
    expect(brillo(reboteDelSuelo(c, "#cabfa5", 1))).toBeGreaterThan(
      brillo(reboteDelSuelo(c, "#cabfa5", 0)) * 2,
    );
  });
});

describe("el suelo que se refleja en los vidrios", () => {
  it("al sol es la suma de las dos partes, y a la sombra queda la del cielo, mucho más azul", () => {
    const c = cieloDeLaHora(12),
      { cielo, sol } = sueloBlanco(c);
    // la misma cuenta que hace el suelo de la escena: un blanco que recibe todo el cielo y el sol
    for (let k = 0; k < 3; k++)
      expect(cielo[k]! + sol[k]!).toBeCloseTo(
        (c.luz[k]! + Math.PI * c.relleno[k]! + c.principal.color[k]! * c.principal.hacia[1]) /
          Math.PI,
        6,
      );
    expect(brillo(sol)).toBeGreaterThan(brillo(cielo) * 2);
    expect(cielo[2] / cielo[0]).toBeGreaterThan((sol[2] / sol[0]) * 1.2);
  });
});

it("el color del horizonte coincide con el del cielo que tiene detrás, para que lo lejano se funda con él", () => {
  const c = cieloDeLaHora(16);
  for (let a = 0; a < 6.2; a += 0.7) {
    const bruma = brillo(horizonteHacia(c, Math.cos(a), Math.sin(a))),
      cielo = brillo(cieloHacia(c.tabla, [Math.cos(a), 0.03, Math.sin(a)], c.sol));
    expect(Math.abs(bruma / cielo - 1), `rumbo ${a.toFixed(1)}`).toBeLessThan(0.35);
  }
});

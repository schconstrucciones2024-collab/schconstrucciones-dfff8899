import { describe, expect, it } from "vitest";
import { PROJECT_STORIES } from "@/data/projectStories";
import { FILAS, columnasDe, medidasDe, nombreDe, renglonesDeNombre, siluetaDe } from "./obra";

/** Área de los rectángulos de la silueta. */
const area = (d: string) =>
  [...d.matchAll(/M([\d.]+) ([\d.]+)([Hh])([\d.]+)([Vv])([\d.]+)/g)].reduce(
    (total, [, x, y, h, a, v, b]) => {
      const ancho = h === "H" ? Number(a) - Number(x) : Number(a),
        alto = v === "V" ? Number(b) - Number(y) : Number(b);
      return total + ancho * alto;
    },
    0,
  );

describe("medidas de una obra", () => {
  it("separa las superficies de los demás datos sin perder ninguna fila", () => {
    const { superficies, datos } = medidasDe([
      ["Superficie", "60 m² (vivienda)"],
      ["Deck techado frontal", "15,5 m²"],
      ["Parrillero", "Independiente"],
      ["Programa", "27 apartamentos de 50 a 100 m²"],
    ]);
    expect(superficies).toEqual([
      { rotulo: "Superficie", m2: 60, aclara: "vivienda", afuera: false },
      { rotulo: "Deck techado frontal", m2: 15.5, afuera: true },
    ]);
    expect(datos.map(([r]) => r)).toEqual(["Parrillero", "Programa"]);
    for (const p of PROJECT_STORIES) {
      const m = medidasDe(p.data);
      expect(m.superficies.length + m.datos.length).toBe(p.data.length);
    }
  });

  it("nombra cada superficie con las palabras de la ficha", () => {
    expect(nombreDe({ rotulo: "Superficie", aclara: "vivienda" })).toBe("Vivienda");
    expect(nombreDe({ rotulo: "Superficie", aclara: "unidad" })).toBe("Cada unidad");
    expect(nombreDe({ rotulo: "Superficie" })).toBe("Superficie");
    expect(nombreDe({ rotulo: "Deck frontal", aclara: "dividido" })).toBe("Deck frontal, dividido");
  });

  it("dibuja un cuadro por metro cuadrado: el área es la de la ficha", () => {
    for (const m2 of [96, 45, 28.05, 13.2, 7.6, 3.65, 3, 0.5, 4]) {
      expect(area(siluetaDe(m2))).toBeCloseTo(m2, 1);
      expect(columnasDe(m2) * FILAS).toBeGreaterThanOrEqual(m2);
      expect((columnasDe(m2) - 1) * FILAS).toBeLessThan(m2);
    }
  });
});

describe("nombre de una obra en renglones", () => {
  it("corta parejo y no deja una preposición colgando", () => {
    expect(renglonesDeNombre("Laslu")).toEqual(["Laslu"]);
    expect(renglonesDeNombre("Lo de Cata")).toEqual(["Lo de Cata"]);
    expect(renglonesDeNombre("Barbacoa · Punta del Diablo")).toEqual([
      "Barbacoa",
      "Punta del Diablo",
    ]);
    expect(renglonesDeNombre("Ampliación en proceso")).toEqual(["Ampliación", "en proceso"]);
    expect(renglonesDeNombre("Cabaña en el bosque")).toEqual(["Cabaña", "en el bosque"]);
    expect(renglonesDeNombre("Transformación de contenedor")).toEqual([
      "Transformación",
      "de contenedor",
    ]);
  });
});

import { describe, expect, it } from "vitest";
import {
  ALTO_MAYUSCULA,
  ANCHO_MAX,
  ANCHO_MIN,
  altoDe,
  largoDe,
  pareja,
  reglasDeRenglones,
  renglon,
  renglones,
  type Renglon,
} from "./titular";
import { PROJECTS } from "@/data/projects";

describe("titulares a medida", () => {
  it("hace que cada renglón mida lo mismo que su contenedor", () => {
    for (const r of renglones(
      ["Construimos", "confianza.", "Construcción tradicional", "Wood frame", "La Diosa"],
      11,
    )) {
      expect(largoDe(r)).toBeGreaterThan(99.7);
      expect(largoDe(r)).toBeLessThanOrEqual(100);
    }
  });

  it("respeta los límites del eje de ancho y, si hace falta, cambia el alto", () => {
    const corto = renglon("SCH", 5);
    expect(corto.ancho).toBe(ANCHO_MAX);
    expect(corto.alto).toBeGreaterThan(5);
    const largo = renglon("Planificación, calidad y compromiso en cada etapa", 20);
    expect(largo.ancho).toBe(ANCHO_MIN);
    expect(largo.alto).toBeLessThan(20);
    expect(largoDe(largo)).toBeLessThanOrEqual(100);
  });

  it("acierta el alto pedido cuando la letra se puede estirar", () => {
    const r = renglon("Construimos", 11);
    expect(r.ancho).toBeGreaterThan(ANCHO_MIN);
    expect(r.ancho).toBeLessThan(ANCHO_MAX);
    expect(r.alto).toBeCloseTo(11, 1);
    expect(r.cuerpo * ALTO_MAYUSCULA).toBeCloseTo(r.alto, 1);
  });

  it("pasa a mayúsculas en español y marca las tildes", () => {
    expect(renglon("Pequeñas Diablitas", 8)).toMatchObject({
      texto: "PEQUEÑAS DIABLITAS",
      tilde: true,
    });
    expect(renglon("Lo de Cata", 8).tilde).toBe(false);
  });

  it("sirve para el nombre de todas las obras, aunque tengan letras sin medida", () => {
    for (const p of PROJECTS) expect(largoDe(renglon(p.name, 9))).toBeLessThanOrEqual(100);
    expect(Number.isFinite(renglon("日本 Œuvre", 9).cuerpo)).toBe(true);
  });
});

describe("dos palabras en un renglón", () => {
  it("la elegida se estira, la otra se angosta y el renglón mide siempre lo mismo", () => {
    const alto = 7;
    const p = pareja("Woodframe", "Tradicional", alto);
    const trazo = (texto: string, ancho: number): number =>
      largoDe({ ...renglon(texto, alto), ancho, cuerpo: p.cuerpo } as Renglon);
    const conPrimera =
      trazo("Woodframe", p.elegida[0]) + trazo("Tradicional", ANCHO_MIN) + p.hueco * p.cuerpo;
    const conSegunda =
      trazo("Woodframe", ANCHO_MIN) + trazo("Tradicional", p.elegida[1]) + p.hueco * p.cuerpo;
    expect(conPrimera).toBeCloseTo(conSegunda, 1);
    expect(conPrimera).toBeGreaterThan(99);
    expect(conPrimera).toBeLessThanOrEqual(100);
    for (const w of p.elegida) {
      expect(w).toBeGreaterThan(ANCHO_MIN);
      expect(w).toBeLessThanOrEqual(ANCHO_MAX);
    }
  });
});

describe("renglones que cambian con la pantalla", () => {
  it("escribe una regla por renglón y por tramo, con las mismas medidas que el titular", () => {
    const css = reglasDeRenglones(
      ".x",
      ["Construimos", "confianza."],
      [
        { media: "(max-width: 10px)", alto: 14 },
        { media: "(min-width: 10px)", alto: 8 },
      ],
    );
    expect(css.match(/@media /g)).toHaveLength(2);
    expect(css.match(/:nth-child/g)).toHaveLength(4);
    const r = renglon("Construimos", 14);
    expect(css).toContain(
      `.x>:nth-child(1){--w:${r.ancho}!important;--s:${r.cuerpo}!important;--x:${r.corrimiento}!important}`,
    );
    expect(css).not.toContain("--alto-lema");
  });

  it("también sigue a un contenedor, con un alto por renglón, y deja escrito cuánto mide el bloque", () => {
    const separacion = { llano: 0.16, tilde: 0.2 };
    const css = reglasDeRenglones(
      ".x",
      ["Más que", "espacios."],
      [{ contenedor: "portada (max-height: 10rem)", alto: [12, 15] }],
      separacion,
    );
    const filas = [renglon("Más que", 12), renglon("espacios.", 15)];
    expect(css.startsWith("@container portada (max-height: 10rem){")).toBe(true);
    expect(css).toContain(`.x{--alto-lema:${altoDe(filas, separacion)}}`);
    filas.forEach((r, i) => expect(css).toContain(`.x>:nth-child(${i + 1}){--w:${r.ancho}!`));
  });

  it("cuenta el alto del bloque con más aire para las tildes y sin quedarse corto", () => {
    const separacion = { llano: 0.1, tilde: 0.3 };
    const [llano, otro, tilde] = renglones(["Construimos", "confianza.", "más que"], 10);
    const medida = (partes: number) => Math.ceil(partes * 10) / 1000;
    expect(altoDe([llano], separacion)).toBe(medida(llano.cuerpo * 0.72));
    expect(altoDe([llano, otro], separacion)).toBe(
      medida(llano.cuerpo * 0.72 + otro.cuerpo * 0.82),
    );
    expect(altoDe([llano, tilde], separacion)).toBe(
      medida(llano.cuerpo * 0.72 + tilde.cuerpo * 1.02),
    );
    // Arriba de todo, la tilde también ocupa lugar.
    expect(altoDe([tilde], separacion)).toBeGreaterThan(medida(tilde.cuerpo * 0.72));
  });
});

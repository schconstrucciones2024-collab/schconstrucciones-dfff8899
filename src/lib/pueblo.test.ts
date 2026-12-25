import { describe, expect, it } from "vitest";
import type { Point } from "@/config/geometry";
import { deUna } from "@/lib/tandas";
import { mallasDelPueblo } from "@/components/configurator/landscape/puebloGeometria";
import { BIOMAS } from "./biomas";
import { calleEn } from "./calles";
import { enCosta, marAdentro } from "./costa";
import {
  ALTURA_MAXIMA,
  GALERIA,
  LEJOS_DEL_LOTE,
  altoDeCasa,
  crearPueblo,
  enLaCasa,
  solidosDelPueblo,
  techoDelPueblo,
  type Casa,
} from "./pueblo";
import { puebloDePunta, piedraDePunta, tierraDePunta } from "./punta";

const pueblo = puebloDePunta(),
  mar = BIOMAS.punta.mar as NonNullable<typeof BIOMAS.punta.mar>,
  calle = (p: Point) => {
    const { s, t } = enCosta(p.x, p.z);
    return calleEn(s, t);
  },
  planta = (c: Casa): Point[] =>
    (
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const
    ).map(([a, b]) =>
      enLaCasa(c, (a * c.ancho) / 2, (b * c.fondo) / 2 + (b > 0 && c.galeria ? GALERIA : 0)),
    );

/** Dos plantas se pisan si no hay ninguna recta, paralela a un lado, que las separe. */
const sePisan = (p: Point[], q: Point[]) => {
  for (const [a, b] of [
    [p, q],
    [q, p],
  ] as const)
    for (let i = 0; i < a.length; i++) {
      const u = a[i] as Point,
        v = a[(i + 1) % a.length] as Point,
        n = { x: v.z - u.z, z: u.x - v.x },
        en = (k: Point) => k.x * n.x + k.z * n.z;
      if (Math.max(...a.map(en)) < Math.min(...b.map(en))) return false;
      if (Math.max(...b.map(en)) < Math.min(...a.map(en))) return false;
    }
  return true;
};

describe("pueblo del entorno Punta del Diablo", () => {
  it("es siempre el mismo, de casas bajas y casi todas a dos aguas", () => {
    expect(pueblo.casas.length).toBeGreaterThan(90);
    const otra = crearPueblo({ tierra: tierraDePunta, piedra: piedraDePunta });
    expect(otra.casas).toEqual(pueblo.casas);
    expect(otra.postes).toEqual(pueblo.postes);
    for (const c of pueblo.casas) {
      const suelo = Math.max(tierraDePunta(c.x, c.z), piedraDePunta(c.x, c.z));
      expect(c.piso + altoDeCasa(c) - suelo).toBeLessThanOrEqual(ALTURA_MAXIMA + 0.02);
      expect(altoDeCasa(c)).toBeGreaterThan(2.4);
    }
    const dosAguas = pueblo.casas.filter((c) => c.techo.tipo !== "losa" && c.techo.aguas === 2);
    expect(dosAguas.length / pueblo.casas.length).toBeGreaterThan(0.7);
    // ninguna se repite: cambian las medidas, el techo o el color
    const claves = pueblo.casas.map((c) =>
      [c.ancho, c.fondo, c.muro, c.techo.sube, ...c.pared.color].map((v) => v.toFixed(2)).join(),
    );
    expect(new Set(claves).size).toBe(claves.length);
  });

  it("deja sola a la casa que se diseña: nada construido alrededor del lote", () => {
    for (const c of pueblo.casas) expect(Math.hypot(c.x, c.z)).toBeGreaterThan(LEJOS_DEL_LOTE);
    for (let a = 0; a < 6.28; a += 0.1)
      for (const r of [0, 12, 24, 36])
        expect(pueblo.ocupado(Math.cos(a) * r, Math.sin(a) * r, 3)).toBe(false);
  });

  it("ninguna casa pisa una calle, la playa ni a otra casa", () => {
    const plantas = pueblo.casas.map(planta);
    plantas.forEach((p, i) => {
      for (const e of p) {
        expect(calle(e)).toBeLessThan(0.05);
        expect(marAdentro(mar, e.x, e.z)).toBeLessThan(-10);
      }
      for (let j = i + 1; j < plantas.length; j++)
        if (sePisan(p, plantas[j] as Point[])) throw new Error(`se pisan ${i} y ${j}`);
    });
    for (const c of pueblo.casas) expect(pueblo.ocupado(c.x, c.z)).toBe(true);
  });

  it("los postes van al costado de la calle y los cables llegan a su cruceta", () => {
    for (const p of pueblo.postes) {
      expect(calle(p)).toBeLessThan(0.3);
      expect(pueblo.casas.some((c) => sePisan(planta(c), [p, p, p]))).toBe(false);
    }
    for (const k of pueblo.cables)
      for (const [x, y, z] of [k.de, k.a]) {
        const cerca = pueblo.postes.map((p) => Math.hypot(p.x - x, p.z - z)),
          i = cerca.indexOf(Math.min(...cerca)),
          poste = pueblo.postes[i] as (typeof pueblo.postes)[number];
        expect(cerca[i]).toBeLessThan(0.6);
        expect(y).toBeLessThan(poste.y + poste.alto + 0.2);
        expect(y).toBeGreaterThan(poste.y + poste.alto - 0.6);
      }
  });

  it("las barcas descansan en la arena seca, fuera del agua", () => {
    expect(pueblo.barcas.length).toBeGreaterThan(3);
    for (const b of pueblo.barcas) {
      expect(marAdentro(mar, b.x, b.z)).toBeLessThan(-5);
      expect(b.y).toBeCloseTo(tierraDePunta(b.x, b.z), 6);
      expect(b.y).toBeGreaterThan(mar.nivel + 0.3);
      expect(piedraDePunta(b.x, b.z)).toBeLessThan(b.y);
    }
  });

  it("la cámara pasa por encima de los techos, y en el lote no hay nada que esquivar", () => {
    for (const c of pueblo.casas)
      expect(techoDelPueblo(pueblo, c.x, c.z)).toBeGreaterThanOrEqual(
        c.piso + altoDeCasa(c) - 1e-6,
      );
    expect(techoDelPueblo(pueblo, 0, 0)).toBe(-Infinity);
  });

  it("todo lo que se ve macizo frena a quien camina", () => {
    const solidos = solidosDelPueblo(pueblo);
    expect(solidos.length).toBeGreaterThanOrEqual(pueblo.casas.length + pueblo.barcas.length);
    for (const s of solidos) {
      expect(s.y1).toBeGreaterThan(s.y0);
      expect(s.ring.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z))).toBe(true);
    }
  });

  it.each([
    ["liviano", false, 90_000],
    ["fino", true, 190_000],
  ] as const)("las mallas del nivel %s son sanas y entran en su presupuesto", (_, fino, tope) => {
    const { mallas, hilos } = deUna(
      mallasDelPueblo(pueblo, (x, z) => Math.max(tierraDePunta(x, z), piedraDePunta(x, z)), fino),
    );
    let triangulos = 0;
    for (const g of [...mallas, hilos]) {
      const p = g.getAttribute("position"),
        idx = g.getIndex();
      let mayor = 0;
      for (let i = 0; i < p.count; i++)
        if (!Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))) throw new Error("punto roto");
      if (idx) {
        for (let i = 0; i < idx.count; i++) mayor = Math.max(mayor, idx.getX(i));
        expect(mayor).toBeLessThan(p.count);
        triangulos += idx.count / 3;
      }
      g.dispose();
    }
    expect(triangulos).toBeGreaterThan(20_000);
    expect(triangulos).toBeLessThan(tope);
    // pocas llamadas de dibujo: las casas van juntas por sector
    expect(mallas.length).toBeLessThan(24);
  });
});

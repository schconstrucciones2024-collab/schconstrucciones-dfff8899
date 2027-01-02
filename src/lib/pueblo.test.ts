import { describe, expect, it } from "vitest";
import type { Point } from "@/config/geometry";
import { deUna } from "@/lib/tandas";
import { mallasDelPueblo } from "@/components/configurator/landscape/puebloGeometria";
import { BIOMAS } from "./biomas";
import { aLaCalle, calleEn } from "./calles";
import { desdeCosta, enCosta, marAdentro } from "./costa";
import {
  ALTURA_MAXIMA,
  GALERIA,
  LEJOS_DEL_LOTE,
  altoDeCasa,
  crearPueblo,
  cuerposDe,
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
  /** Lo que ocupa cada cuerpo de una casa, con su galería. */
  planta = (c: Casa): Point[][] =>
    cuerposDe(c).map((q) =>
      (
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ] as const
      ).map(([a, b]) =>
        enLaCasa(q, (a * q.ancho) / 2, (b * q.fondo) / 2 + (b > 0 && q.galeria ? GALERIA : 0)),
      ),
    ),
  parte = (si: (c: Casa) => boolean) => pueblo.casas.filter(si).length / pueblo.casas.length;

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

/** Un cuadradito de 20 cm alrededor de un punto. */
const junto = (x: number, z: number): Point[] => [
  { x: x - 0.1, z: z - 0.1 },
  { x: x + 0.1, z: z - 0.1 },
  { x: x + 0.1, z: z + 0.1 },
  { x: x - 0.1, z: z + 0.1 },
];

describe("pueblo del entorno Punta del Diablo", () => {
  it("es siempre el mismo, de casas bajas y distintas entre sí", () => {
    expect(pueblo.casas.length).toBeGreaterThan(90);
    const otra = crearPueblo({ tierra: tierraDePunta, piedra: piedraDePunta });
    expect(otra.casas).toEqual(pueblo.casas);
    expect(otra.postes).toEqual(pueblo.postes);
    expect(otra.plantas).toEqual(pueblo.plantas);
    for (const c of pueblo.casas) {
      const suelo = Math.max(tierraDePunta(c.x, c.z), piedraDePunta(c.x, c.z));
      expect(c.piso + altoDeCasa(c) - suelo).toBeLessThanOrEqual(ALTURA_MAXIMA + 0.02);
      expect(altoDeCasa(c)).toBeGreaterThan(2.4);
    }
    // solo se repiten las cabañas de alquiler, que van en fila y mirando para el mismo lado
    const iguales = new Map<string, Casa[]>();
    for (const c of pueblo.casas) {
      const clave = [c.ancho, c.fondo, c.muro, c.techo.sube, ...c.pared.color]
        .map((v) => v.toFixed(2))
        .join();
      iguales.set(clave, [...(iguales.get(clave) ?? []), c]);
    }
    expect(iguales.size).toBeGreaterThan(pueblo.casas.length * 0.88);
    for (const fila of iguales.values())
      fila.slice(1).forEach((c, i) => {
        const vecina = fila[i] as Casa;
        expect(c.giro).toBe(vecina.giro);
        expect(Math.hypot(c.x - vecina.x, c.z - vecina.z)).toBeLessThan(9);
      });
  });

  it("mezcla los techos como se ve en las vistas aéreas de julio de 2025", () => {
    // contados a ojo en unas cien casas: ver tools/paisaje/LEEME.md
    const cerca = (parte: number, visto: number) => {
      expect(parte).toBeGreaterThan(visto - 0.08);
      expect(parte).toBeLessThan(visto + 0.08);
    };
    cerca(
      parte((c) => c.techo.tipo === "quincha"),
      0.2,
    );
    cerca(
      parte((c) => c.techo.tipo === "chapa" && c.techo.aguas === 2),
      0.36,
    );
    cerca(
      parte((c) => c.techo.tipo === "chapa" && c.techo.aguas === 1),
      0.17,
    );
    cerca(
      parte((c) => c.techo.tipo === "losa"),
      0.23,
    );
    cerca(
      parte((c) => c.techo.aguas === 4),
      0.06,
    );
    cerca(
      parte((c) => c.pisos === 2),
      0.35,
    );
  });

  it("deja sola a la casa que se diseña: nada construido alrededor del lote", () => {
    for (const c of pueblo.casas) expect(Math.hypot(c.x, c.z)).toBeGreaterThan(LEJOS_DEL_LOTE);
    for (let a = 0; a < 6.28; a += 0.1)
      for (const r of [0, 9, 18, 27])
        expect(pueblo.ocupado(Math.cos(a) * r, Math.sin(a) * r, 3)).toBe(false);
  });

  it("ninguna casa pisa una calle, la playa ni a otra casa", () => {
    const plantas = pueblo.casas.map(planta);
    plantas.forEach((p, i) => {
      for (const e of p.flat()) {
        expect(calle(e)).toBeLessThan(0.05);
        expect(marAdentro(mar, e.x, e.z)).toBeLessThan(-10);
      }
      for (let j = i + 1; j < plantas.length; j++)
        if (p.some((a) => (plantas[j] as Point[][]).some((b) => sePisan(a, b))))
          throw new Error(`se pisan ${i} y ${j}`);
    });
    for (const c of pueblo.casas) expect(pueblo.ocupado(c.x, c.z)).toBe(true);
  });

  it("los postes van al costado de la calle y los cables llegan a su cruceta", () => {
    for (const p of pueblo.postes) {
      expect(calle(p)).toBeLessThan(0.3);
      expect(pueblo.casas.some((c) => planta(c).some((q) => sePisan(q, [p, p, p])))).toBe(false);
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

  it("el cable de cada casa baja de un poste, llega a su pared y no cruza por encima del lote", () => {
    expect(pueblo.acometidas.length).toBeGreaterThan(pueblo.casas.length * 0.6);
    for (const { de, a, comba } of pueblo.acometidas) {
      const poste = pueblo.postes.find((p) => Math.hypot(p.x - de[0], p.z - de[2]) < 0.01);
      expect(poste && de[1] - poste.y).toBeGreaterThan(6.5);
      const casa = pueblo.casas.find((c) => sePisan(planta(c)[0] as Point[], junto(a[0], a[2])));
      expect(casa).toBeDefined();
      expect(a[1] - (casa?.piso ?? 0)).toBeGreaterThan(1.6);
      expect(a[1]).toBeLessThan((casa?.piso ?? 0) + altoDeCasa(casa as Casa));
      for (let k = 0; k <= 10; k++) {
        const t = k / 10,
          x = de[0] + (a[0] - de[0]) * t,
          z = de[2] + (a[2] - de[2]) * t;
        expect(Math.hypot(x, z)).toBeGreaterThan(18);
        expect(
          de[1] + (a[1] - de[1]) * t - 4 * comba * t * (1 - t) - tierraDePunta(x, z),
        ).toBeGreaterThan(1.6);
      }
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

  it("están una al lado de la otra, con la proa hacia el pueblo, y a cada guinche le toca la suya", () => {
    const tierra = desdeCosta(-1, 0);
    for (const b of pueblo.barcas)
      expect(Math.sin(b.giro) * tierra.x + Math.cos(b.giro) * tierra.z).toBeGreaterThan(0.9);
    expect(pueblo.guinches.length).toBeGreaterThan(2);
    const suyas = pueblo.guinches.map((g) => {
      const [x, y, z] = g.soga,
        i = pueblo.barcas.findIndex((b) => {
          const p = b.eslora / 2 + 0.2;
          return Math.hypot(b.x + Math.sin(b.giro) * p - x, b.z + Math.cos(b.giro) * p - z) < 0.01;
        }),
        largo = Math.hypot(g.x - x, g.z - z);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThan((pueblo.barcas[i] as (typeof pueblo.barcas)[number]).y);
      // queda más arriba en la playa que la barca, a unos metros, y mira hacia ella
      expect(largo).toBeGreaterThan(4);
      expect(largo).toBeLessThan(14);
      expect(enCosta(g.x, g.z).s).toBeLessThan(enCosta(x, z).s);
      expect(Math.sin(g.giro) * (x - g.x) + Math.cos(g.giro) * (z - g.z)).toBeCloseTo(largo, 3);
      return i;
    });
    expect(new Set(suyas).size).toBe(suyas.length);
  });

  it("las yucas, los agaves y las palmeras no pisan calles, casas ni cercos, y dejan libre el lote", () => {
    const jardin = pueblo.plantas.filter((p) => p.que === "yuca" && p.alto > 0),
      medano = pueblo.plantas.filter((p) => p.que === "yuca" && p.alto === 0);
    expect(jardin.length).toBeGreaterThan(20);
    expect(medano.length).toBeGreaterThan(15);
    expect(medano.some((p) => p.flor) && medano.some((p) => !p.flor)).toBe(true);
    expect(pueblo.plantas.some((p) => p.que === "agave")).toBe(true);
    for (const p of [...pueblo.plantas, ...pueblo.palmas]) {
      const { s, t } = enCosta(p.x, p.z);
      expect(aLaCalle(s, t)).toBeGreaterThan(0.5);
      expect(Math.hypot(p.x, p.z)).toBeGreaterThan(30);
      expect(marAdentro(mar, p.x, p.z)).toBeLessThan(-10);
      expect(piedraDePunta(p.x, p.z)).toBeLessThan(tierraDePunta(p.x, p.z));
      expect(pueblo.casas.some((c) => planta(c).some((q) => sePisan(q, junto(p.x, p.z))))).toBe(
        false,
      );
    }
    // en el médano, nunca sobre la playa
    for (const p of medano) expect(marAdentro(mar, p.x, p.z)).toBeLessThan(-28);
    for (const p of pueblo.plantas) expect(p.y).toBeCloseTo(tierraDePunta(p.x, p.z), 6);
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
    expect(solidos.length).toBeGreaterThanOrEqual(
      pueblo.casas.flatMap(cuerposDe).length +
        pueblo.barcas.length +
        pueblo.guinches.length +
        pueblo.plantas.length,
    );
    for (const s of solidos) {
      expect(s.y1).toBeGreaterThan(s.y0);
      expect(s.ring.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z))).toBe(true);
    }
  });

  it.each([
    ["liviano", false, 110_000],
    ["fino", true, 220_000],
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

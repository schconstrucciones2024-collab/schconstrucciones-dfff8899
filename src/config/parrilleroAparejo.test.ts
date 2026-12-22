import { describe, expect, it } from "vitest";
import { PARRILLERO_DIMS as D } from "./parrillero";
import {
  CUERPO as C,
  DINTEL_Y1,
  LADRILLO,
  REMATE,
  altoCuerpo,
  areaDe,
  carasBloque,
  hiladaTrabada,
  hiladas,
  hollin,
  ladrillosVistos,
  pilares,
  refractarioVisto,
  remateLadrillo,
  type Pieza,
  type V3,
} from "./parrilleroAparejo";

const punto = (p: Pieza, [a, b]: [number, number]): V3 =>
  [0, 1, 2].map((i) => p.o[i]! + p.e1[i]! * a + p.e2[i]! * b) as V3;
const caja = (p: Pieza) => {
  const q = p.pts.map((x) => punto(p, x)),
    r = (i: number): [number, number] => [
      Math.min(...q.map((v) => v[i]!)),
      Math.max(...q.map((v) => v[i]!)),
    ];
  return { u: r(0), y: r(1), v: r(2) };
};
const plano = (p: Pieza) =>
  p.n.map((k) => Math.round(k)).join() +
  "|" +
  (p.o[0] * p.n[0] + p.o[1] * p.n[1] + p.o[2] * p.n[2]).toFixed(4);
/** Lo que se pisan dos rectángulos en el plano de la pared (negativo: la luz que queda entre ellos). */
const encima = (a: [number, number], b: [number, number]) =>
  Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
const largoDe = (p: Pieza) => (Math.abs(p.e1[0]) > 0.5 ? "u" : "v") as "u" | "v";

describe("aparejo del parrillero", () => {
  const vistos = ladrillosVistos(),
    H = hiladas();

  it("las hiladas llenan justo del nivel de la mesada a los respiraderos, todas del mismo alto", () => {
    expect(H[0]!.y0).toBeCloseTo(C.LOSA, 9);
    expect(H[H.length - 1]!.y1).toBeCloseTo(C.RESPIRADERO_Y, 9);
    const altos = H.map((h) => h.y1 - h.y0);
    H.slice(1).forEach((h, i) => expect(h.y0).toBeCloseTo(H[i]!.y1, 9));
    // La diferencia entre las de la boca y las de arriba no se ve: menos de medio milímetro.
    expect(Math.max(...altos) - Math.min(...altos)).toBeLessThan(0.0005);
    expect(H.some((h) => Math.abs(h.y0 - C.BOCA_Y) < 1e-9)).toBe(true);
    expect(H.some((h) => Math.abs(h.y1 - DINTEL_Y1) < 1e-9)).toBe(true);
  });

  it("el frente y el costado llevan ladrillos enteros: no hace falta cortar para llegar a la esquina", () => {
    for (const largo of [C.U1 - C.U0, C.V1]) {
      const h = hiladaTrabada(largo, false);
      expect(h[0]!.a).toBe(0);
      expect(h[h.length - 1]!.b).toBeCloseTo(largo, 9);
      h.slice(1).forEach((t, i) => expect(t.a - h[i]!.b).toBeCloseTo(LADRILLO.junta, 6));
    }
  });

  it("las juntas verticales no se alinean de una hilada a la siguiente", () => {
    for (const largo of [C.U1 - C.U0, C.V1]) {
      const juntas = (espejo: boolean) =>
          hiladaTrabada(largo, espejo)
            .slice(1)
            .map((t) => t.a - LADRILLO.junta / 2),
        par = juntas(false),
        impar = juntas(true);
      for (const a of par) for (const b of impar) expect(Math.abs(a - b)).toBeGreaterThan(0.04);
    }
  });

  it("ninguna cara de ladrillo pisa a otra y entre vecinas queda la junta", () => {
    const porPlano = new Map<string, Pieza[]>();
    for (const p of vistos) porPlano.set(plano(p), [...(porPlano.get(plano(p)) ?? []), p]);
    expect(porPlano.size).toBeGreaterThanOrEqual(5);
    for (const piezas of porPlano.values()) {
      const eje = largoDe(piezas[0]!),
        cajas = piezas.map(caja);
      for (let i = 0; i < cajas.length; i++)
        for (let j = i + 1; j < cajas.length; j++) {
          const aLoLargo = encima(cajas[i]![eje], cajas[j]![eje]),
            alto = encima(cajas[i]!.y, cajas[j]!.y);
          // Separadas al menos la junta en una de las dos direcciones.
          expect(Math.min(aLoLargo, alto)).toBeLessThan(-0.005);
        }
    }
  });

  it("todo queda dentro de las medidas del parrillero y debajo de la caída de la campana", () => {
    for (const p of vistos) {
      const b = caja(p);
      expect(b.u[0]).toBeGreaterThanOrEqual(C.U0 - 1e-6);
      expect(b.u[1]).toBeLessThanOrEqual(C.U1 + 1e-6);
      expect(b.v[0]).toBeGreaterThanOrEqual(-1e-6);
      expect(b.v[1]).toBeLessThanOrEqual(C.V1 + 1e-6);
      expect(b.y[0]).toBeGreaterThanOrEqual(C.LOSA - 1e-6);
      for (const q of p.pts) {
        const [u, y] = punto(p, q);
        // Las caras de la chimenea que mira a la mesada empiezan donde termina la caída.
        expect(y).toBeLessThanOrEqual(
          (Math.abs(u - C.UC) < 1e-6 ? C.RESPIRADERO_Y : altoCuerpo(u)) + 1e-6,
        );
      }
      expect(areaDe(p.pts)).toBeGreaterThan(0.001);
    }
  });

  it("la boca queda libre y el dintel apoya en las dos jambas", () => {
    const frente = vistos.filter((p) => p.n[2] === 1);
    for (const p of frente) {
      const b = caja(p);
      if (b.y[1] < C.BOCA_Y)
        expect(b.u[1] <= C.HOGAR_U0 + 1e-6 || b.u[0] >= C.HOGAR_U1 - 1e-6).toBe(true);
    }
    const dintel = frente.filter((p) => p.parado),
      cajas = dintel.map(caja);
    expect(Math.min(...cajas.map((b) => b.u[0]))).toBeCloseTo(C.U0, 6);
    expect(Math.max(...cajas.map((b) => b.u[1]))).toBeCloseTo(C.U1, 6);
    for (const b of cajas) expect(b.y[0]).toBeGreaterThanOrEqual(C.BOCA_Y);
  });

  it("el ladrillo que dobla la esquina es el mismo en las dos caras: comparten tono", () => {
    const enEsquina = (p: Pieza, n: number, u: number, v: number) => {
      const b = caja(p);
      return p.n[n] === 1 && Math.abs((n === 2 ? b.u[1] : b.v[1]) - (n === 2 ? u : v)) < 1e-6;
    };
    const frente = vistos.filter((p) => enEsquina(p, 2, C.U1, C.V1) && !p.parado),
      costado = vistos.filter((p) => enEsquina(p, 0, C.U1, C.V1) && !p.parado);
    expect(frente.length).toBeGreaterThan(20);
    for (const p of frente) {
      const y = caja(p).y[0],
        vecino = costado.find((q) => Math.abs(caja(q).y[0] - y) < 1e-6);
      if (vecino) expect(vecino.semilla).toBe(p.semilla);
    }
  });

  it("la chimenea termina en cuatro pilares que llegan a la tapa", () => {
    const caras = pilares().flatMap(carasBloque).map(caja);
    expect(Math.min(...caras.map((b) => b.y[0]))).toBeCloseTo(C.RESPIRADERO_Y, 1);
    expect(Math.max(...caras.map((b) => b.y[1]))).toBeCloseTo(C.TAPA_Y, 1);
    expect(Math.max(...caras.map((b) => b.y[1]))).toBeLessThanOrEqual(C.TAPA_Y);
    expect(Math.min(...caras.map((b) => b.u[0]))).toBeGreaterThanOrEqual(C.UC - 1e-6);
    expect(Math.max(...caras.map((b) => b.u[1]))).toBeLessThanOrEqual(C.U1 + 1e-6);
    expect(C.TAPA_Y + D.tapaEspesor).toBeCloseTo(C.TOPE, 9);
  });

  it("el remate de la caída apoya en la campana, sin aire debajo, y vuela parejo al frente y atrás", () => {
    for (const b of remateLadrillo()) {
      // La cara de abajo del bloque cae sobre la recta de la caída.
      const abajo = [0, 1].map((i) => b.c[i]! - b.e2[i]! * (REMATE.espesor / 2)) as [
          number,
          number,
        ],
        pend = (D.campanaAltoChimenea - D.campanaAltoBorde) / (C.UC - C.U0);
      expect(abajo[1]).toBeCloseTo(D.campanaAltoBorde + (abajo[0] - C.U0) * pend, 6);
    }
    const v = remateLadrillo().flatMap((b) => [
      b.c[2] - b.medidas[0] / 2,
      b.c[2] + b.medidas[0] / 2,
    ]);
    expect(Math.min(...v)).toBeCloseTo(-REMATE.vuelo, 6);
    expect(Math.max(...v)).toBeCloseTo(C.V1 + REMATE.vuelo, 6);
  });
});

describe("hogar", () => {
  it("el refractario forra el hogar entero y no asoma por la boca", () => {
    const piezas = refractarioVisto();
    for (const p of piezas) {
      const b = caja(p);
      expect(b.u[0]).toBeGreaterThanOrEqual(C.HOGAR_U0 - D.refractario - 1e-6);
      expect(b.u[1]).toBeLessThanOrEqual(C.HOGAR_U1 + D.refractario + 1e-6);
      expect(b.v[1]).toBeLessThan(C.V1);
      expect(b.y[0]).toBeGreaterThanOrEqual(C.LOSA);
    }
    // El piso: la suma de las tejuelas cubre casi toda la superficie (el resto son juntas).
    const piso = piezas.filter((p) => p.n[1] === 1).reduce((s, p) => s + areaDe(p.pts), 0),
      total = D.hogarAncho * (C.V1 - 0.015 - C.FONDO - D.refractario);
    expect(piso / total).toBeGreaterThan(0.9);
    expect(piso / total).toBeLessThanOrEqual(1);
  });

  it("el hollín crece hacia arriba y hacia el fondo, y la boca queda limpia", () => {
    const u = (C.HOGAR_U0 + C.HOGAR_U1) / 2,
      piso = C.LOSA + D.pisoHogar;
    expect(hollin(u, piso + 0.05, C.V1 - 0.02)).toBeLessThan(0.1);
    expect(hollin(u, C.BOCA_Y, 0.15)).toBeGreaterThan(hollin(u, piso + 0.1, 0.15));
    expect(hollin(u, piso + 0.4, 0.15)).toBeGreaterThan(hollin(u, piso + 0.4, C.V1 - 0.05));
    for (let y = piso; y < C.TOPE; y += 0.1)
      for (let v = 0; v <= C.V1; v += 0.1) {
        const h = hollin(u, y, v);
        expect(h).toBeGreaterThanOrEqual(0);
        expect(h).toBeLessThanOrEqual(1);
      }
  });
});

import { describe, expect, it } from "vitest";
import { texturaDeMar } from "@/components/configurator/landscape/marTextura";
import { BIOMAS } from "./biomas";
import { desdeCosta, enCosta, marAdentro } from "./costa";
import { aLaOrilla } from "./litoral";
import { OLA, PIE, oleajeDe, pieDePiedra, rapidezDeOla } from "./olas";
import { cimaDe, repartirRocas } from "./rocas";
import { deUna, type Tarea } from "./tandas";

const bioma = BIOMAS.punta,
  mar = bioma.mar as NonNullable<typeof bioma.mar>,
  oleaje = deUna(oleajeDe(bioma)),
  afuera = (s: number, t: number) => {
    const p = desdeCosta(s, t);
    return marAdentro(mar, p.x, p.z);
  };

describe("olas de la ensenada", () => {
  it("van más lento donde hay menos agua y no pasan de la rapidez de mar abierto", () => {
    const hondos = [0.2, 0.5, 1, 2, 5, 15, 60].map(rapidezDeOla);
    for (let i = 1; i < hondos.length; i++)
      expect(hondos[i]).toBeGreaterThan(hondos[i - 1] as number);
    // en lo playo, la raíz de g·h; en lo hondo, g·T/2π
    expect(rapidezDeOla(0.5)).toBeCloseTo(Math.sqrt(9.81 * 0.5), 1);
    expect(rapidezDeOla(200)).toBeCloseTo((9.81 * OLA.periodo) / (2 * Math.PI), 1);
  });

  it("se curvan hasta llegar paralelas a la playa, vengan de donde vengan", () => {
    const giros: number[] = [];
    for (let s = 0; s < 300; s += 6)
      for (let t = -220; t < 80; t += 6) {
        if (Math.abs(afuera(s, t) - 18) > 3 || aLaOrilla(s, t).roca > 0.1) continue;
        const e = 5,
          gs = oleaje.llega(s + e, t) - oleaje.llega(s - e, t),
          gt = oleaje.llega(s, t + e) - oleaje.llega(s, t - e),
          as = afuera(s + e, t) - afuera(s - e, t),
          at = afuera(s, t + e) - afuera(s, t - e),
          c = -(gs * as + gt * at) / (Math.hypot(gs, gt) * Math.hypot(as, at));
        giros.push((Math.acos(Math.min(1, Math.max(-1, c))) * 180) / Math.PI);
      }
    giros.sort((a, b) => a - b);
    expect(giros.length).toBeGreaterThan(25);
    expect(giros[Math.floor(giros.length * 0.9)]).toBeLessThan(20);
  });

  it("la punta le da reparo a la playa de las barcas", () => {
    expect(oleaje.fuerza(330, -40)).toBeGreaterThan(0.95);
    expect(oleaje.fuerza(250, 150)).toBeGreaterThan(0.95);
    expect(oleaje.fuerza(105, 68)).toBeLessThan(oleaje.fuerza(95, -120) * 0.6);
    // y llegan más tarde que afuera
    expect(oleaje.llega(105, 68)).toBeGreaterThan(oleaje.llega(250, 150) + 10);
  });

  it("toda la bahía tiene hora de llegada, sin saltos entre un lugar y el de al lado", () => {
    for (let s = -40; s < 420; s += 9)
      for (let t = -380; t < 240; t += 9) {
        const v = oleaje.llega(s, t);
        expect(Number.isFinite(v)).toBe(true);
        if (afuera(s, t) < 14) continue;
        for (const [ds, dt] of [
          [1, 0],
          [0, 1],
        ] as const)
          expect(Math.abs(oleaje.llega(s + ds, t + dt) - v)).toBeLessThan(0.9);
      }
  });

  it("la espuma se junta al pie de la piedra que asoma y desaparece lejos de ella", () => {
    const rocas = repartirRocas(bioma, "alto"),
      pie = deUna(pieDePiedra(bioma, rocas, 384)),
      lee = (s: number, t: number) =>
        pie.data[
          Math.floor(((s - pie.s) / pie.largoS) * pie.alto) * pie.ancho +
            Math.floor(((t - pie.t) / pie.largoT) * pie.ancho)
        ] as number;
    expect(pie.data).toHaveLength(pie.ancho * pie.alto);
    let mojadas = 0;
    for (const p of rocas) {
      const { s, t } = enCosta(p.x, p.z);
      if (marAdentro(mar, p.x, p.z) < 2 || cimaDe(p) < mar.nivel + 0.3) continue;
      mojadas++;
      expect(lee(s, t) / 255).toBeLessThan(2.5 / PIE.hasta);
    }
    expect(mojadas).toBeGreaterThan(5);
    // frente a la playa, sin piedras cerca, no hay nada que haga espuma
    expect(lee(120, -20)).toBe(255);
  });

  it("solo la ensenada lleva este cálculo: la costa de médanos sigue con sus olas de siempre", () => {
    expect(BIOMAS.costa.mar?.oleaje).toBeUndefined();
    expect(BIOMAS.costa.mar?.orilla).toBeDefined();
  });
});

describe("textura del agua", () => {
  it("se repite sin costuras y usa todo su rango", () => {
    const n = 128,
      data = deUna(texturaDeMar(n)),
      px = (i: number, j: number, c: number) =>
        data[((((j % n) + n) % n) * n + (((i % n) + n) % n)) * 4 + c] as number;
    expect(data).toHaveLength(n * n * 4);
    for (let c = 0; c < 4; c++) {
      let salto = 0,
        costura = 0,
        min = 255,
        max = 0;
      for (let j = 0; j < n; j++) {
        for (let i = 1; i < n; i++)
          salto = Math.max(salto, Math.abs(px(i, j, c) - px(i - 1, j, c)));
        costura = Math.max(costura, Math.abs(px(0, j, c) - px(-1, j, c)));
        costura = Math.max(costura, Math.abs(px(j, 0, c) - px(j, -1, c)));
        for (let i = 0; i < n; i++) {
          min = Math.min(min, px(i, j, c));
          max = Math.max(max, px(i, j, c));
        }
      }
      expect(costura).toBeLessThanOrEqual(salto + 24);
      expect(max - min).toBeGreaterThan(90);
    }
  });
});

describe("tareas en tandas", () => {
  it("hechas de una vez dan lo mismo que de a poco", () => {
    function* tarea(): Tarea<number> {
      let suma = 0;
      for (let i = 1; i <= 5; i++) {
        suma += i;
        yield;
      }
      return suma;
    }
    expect(deUna(tarea())).toBe(15);
  });
});

import { describe, expect, it } from "vitest";
import { BORDE, CALLES, SENDA, aLaCalle, calleEn, fueraDeCamino, hastaElCamino } from "./calles";
import { rng } from "./landscape";
import { aLaLinea } from "./litoral";

describe("calles del pueblo", () => {
  it("se cruzan formando manzanas: ninguna queda suelta", () => {
    CALLES.forEach(({ puntos, ancho }, i) => {
      const llega = puntos.some(([s, t]) =>
        CALLES.some((o, j) => j !== i && aLaLinea(o.puntos, s, t).d < (o.ancho + ancho) / 2),
      );
      expect(llega).toBe(true);
    });
  });

  it("en el medio de una calle da 1, en el borde de la calzada `BORDE` y afuera nada", () => {
    for (const { ancho, puntos } of CALLES) {
      const [a, b] = puntos as unknown as [[number, number], [number, number]],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        // a un costado del medio del primer tramo
        al = (d: number) =>
          [
            (a[0] + b[0]) / 2 - ((b[1] - a[1]) / l) * d,
            (a[1] + b[1]) / 2 + ((b[0] - a[0]) / l) * d,
          ] as const;
      expect(calleEn(...al(0))).toBeCloseTo(1, 6);
      expect(aLaCalle(...al(0))).toBeCloseTo(-ancho / 2, 6);
      expect(calleEn(...al(ancho / 2))).toBeCloseTo(BORDE, 6);
      expect(aLaCalle(...al(ancho / 2))).toBeCloseTo(0, 6);
    }
    expect(calleEn(0, 0)).toBe(0);
    expect(calleEn(400, 400)).toBe(0);
  });

  it("la cuenta rápida da lo mismo que medir calle por calle, en cualquier orden", () => {
    const azar = rng(77),
      lugares = Array.from(
        { length: 400 },
        () => [-320 + azar() * 460, -330 + azar() * 560] as const,
      ),
      aMano = (s: number, t: number) =>
        Math.min(...CALLES.map((c) => aLaLinea(c.puntos, s, t).d - c.ancho / 2));
    for (const [s, t] of lugares) expect(aLaCalle(s, t)).toBeCloseTo(aMano(s, t), 6);
    const [a, b] = lugares as unknown as [[number, number], [number, number]],
      enA = calleEn(...a);
    calleEn(...b);
    expect(calleEn(...a)).toBe(enA);
    expect(aLaCalle(...a)).toBeCloseTo(aMano(...a), 6);
  });

  it("en la calzada y en la senda no crecen matas; el pasto corto se arrima hasta el balasto", () => {
    for (const { ancho, puntos } of CALLES)
      for (const [s, t] of puntos) {
        expect(fueraDeCamino(s, t)).toBe(0);
        expect(hastaElCamino(s, t)).toBe(0);
        expect(aLaCalle(s, t)).toBeLessThan(-ancho / 2 + 1e-6);
      }
    const [s, t] = SENDA[2] as readonly [number, number];
    expect(fueraDeCamino(s, t)).toBeLessThan(0.4);
    let arrimado = 0;
    for (let d = 0; d < 4; d += 0.1) {
      const { ancho, puntos } = CALLES[0] as (typeof CALLES)[number],
        [a, b] = puntos as unknown as [[number, number], [number, number]],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]),
        p = [
          (a[0] + b[0]) / 2 - ((b[1] - a[1]) / l) * (ancho / 2 + d),
          (a[1] + b[1]) / 2 + ((b[0] - a[0]) / l) * (ancho / 2 + d),
        ] as const;
      arrimado = Math.max(arrimado, hastaElCamino(...p) - fueraDeCamino(...p));
    }
    expect(arrimado).toBeGreaterThan(0.3);
  });
});

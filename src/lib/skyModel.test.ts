import { describe, it, expect } from "vitest";
import {
  HOUR_DAY,
  HOUR_NIGHT,
  SKY_KEYS,
  formatHour,
  groundBounce,
  hexToRgb,
  isDay,
  lerpHex,
  lightBalance,
  moonDirection,
  rakingHour,
  rgbToHex,
  skyAt,
  sunDirection,
  transitionHour,
  wrapHour,
} from "./skyModel";

describe("hora del día", () => {
  it("normaliza horas fuera de rango", () => {
    expect(wrapHour(25)).toBe(1);
    expect(wrapHour(-1)).toBe(23);
    expect(wrapHour(24)).toBe(0);
  });
  it("formatea HH:MM", () => {
    expect(formatHour(13.5)).toBe("13:30");
    expect(formatHour(0)).toBe("00:00");
    expect(formatHour(23.999)).toBe("00:00");
  });
  it("convierte colores y mezcla", () => {
    expect(hexToRgb("#ff8000")).toEqual([255, 128, 0]);
    expect(rgbToHex([255, 128, 0])).toBe("#ff8000");
    expect(lerpHex("#000000", "#ffffff", 0.5)).toBe("#808080");
  });
  it("el sol está arriba a mediodía y abajo a medianoche", () => {
    expect(sunDirection(12)[1]).toBeGreaterThan(0.85);
    expect(sunDirection(0)[1]).toBeLessThan(0);
    expect(isDay(HOUR_DAY)).toBe(true);
    expect(isDay(HOUR_NIGHT)).toBe(false);
  });
  it("la luna está arriba cuando el sol está abajo", () => {
    expect(moonDirection(0)[1]).toBeGreaterThan(0.85);
  });
});

describe("estado del cielo", () => {
  it("modo día: luz fuerte, sin estrellas, ventanas apagadas", () => {
    const d = skyAt(HOUR_DAY);
    expect(d.lightI).toBeGreaterThanOrEqual(2.4);
    expect(d.stars).toBe(0);
    expect(d.glow).toBe(0);
    expect(d.day).toBeGreaterThan(0.95);
    expect(d.sunWeight).toBeGreaterThan(0.95);
  });
  it("modo noche: luz tenue de luna, estrellas, ventanas encendidas", () => {
    const n = skyAt(HOUR_NIGHT);
    expect(n.lightI).toBeLessThan(0.4);
    expect(n.stars).toBeGreaterThan(0.5);
    expect(n.glow).toBe(1);
    expect(n.day).toBeLessThan(0.01);
    expect(n.sunWeight).toBeLessThan(0.01);
  });
  it("la luz principal siempre queda por encima del horizonte (las sombras no se invierten)", () => {
    for (let h = 0; h < 24; h += 0.25) expect(skyAt(h).lightPos[1]).toBeGreaterThan(0);
  });
  it("las transiciones son continuas: no hay saltos de intensidad entre cuartos de hora", () => {
    let prev = skyAt(0);
    for (let h = 0.25; h <= 24; h += 0.25) {
      const s = skyAt(h);
      expect(Math.abs(s.lightI - prev.lightI)).toBeLessThan(0.7);
      expect(Math.abs(s.ambientI - prev.ambientI)).toBeLessThan(0.2);
      prev = s;
    }
  });
  it("el ciclo cierra: 0 h y 24 h son iguales", () => {
    expect(skyAt(24)).toEqual(skyAt(0));
  });
  it("cada cuadro clave es válido y los cuadros están ordenados", () => {
    for (let i = 0; i < SKY_KEYS.length; i++) {
      const k = SKY_KEYS[i]!;
      expect(k.zenith).toMatch(/^#[0-9a-f]{6}$/);
      expect(k.horizon).toMatch(/^#[0-9a-f]{6}$/);
      if (i > 0) expect(k.hour).toBeGreaterThan(SKY_KEYS[i - 1]!.hour);
    }
  });
  it("el atardecer es más cálido que el mediodía (más rojo que azul en el horizonte)", () => {
    const [r, , b] = hexToRgb(skyAt(19.7).horizon);
    expect(r).toBeGreaterThan(b);
  });
});

describe("transición", () => {
  it("arranca en el origen y termina en el destino", () => {
    expect(transitionHour(13, 23, 0, 2.4)).toBe(13);
    expect(transitionHour(13, 23, 2.4, 2.4)).toBe(23);
    expect(transitionHour(13, 23, 9, 2.4)).toBe(23);
  });
  it("es progresiva y monótona", () => {
    let prev = 13;
    for (let t = 0.1; t <= 2.4; t += 0.1) {
      const h = transitionHour(13, 23, t, 2.4);
      expect(h).toBeGreaterThanOrEqual(prev);
      prev = h;
    }
    expect(transitionHour(13, 23, 1.2, 2.4)).toBeCloseTo(18, 5);
  });
  it("con duración 0 es instantánea (movimiento reducido)", () => {
    expect(transitionHour(13, 23, 0, 0)).toBe(23);
  });
});

describe("reparto de la luz", () => {
  it("de día manda el sol; de noche queda la luz de la luna y casi nada de los reflejos", () => {
    const dia = lightBalance(skyAt(13), true),
      noche = lightBalance(skyAt(23), true);
    expect(dia.sun).toBeGreaterThan(dia.ambient * 10);
    expect(noche.sun).toBeLessThan(dia.sun / 5);
    expect(noche.env).toBeLessThan(dia.env / 4);
  });
  it("cuando el sol se pone, su luz se apaga y no vuelve hasta el amanecer", () => {
    for (const h of [19, 20, 21, 23, 1, 3, 5])
      expect(lightBalance(skyAt(h), true).sun, `${h} h`).toBeLessThan(1);
    for (const h of [9, 12, 15])
      expect(lightBalance(skyAt(h), true).sun, `${h} h`).toBeGreaterThan(3);
  });
  it("con reflejos fijos (calidad Económica) el mediodía es igual y de noche bajan tanto como el cielo", () => {
    expect(lightBalance(skyAt(13), false)).toEqual(lightBalance(skyAt(13), true));
    const noche = skyAt(23);
    expect(lightBalance(noche, false).env).toBeLessThan(lightBalance(noche, true).env * 0.1);
    for (let h = 0; h < 24; h += 0.5)
      expect(lightBalance(skyAt(h), false).env).toBeLessThanOrEqual(
        lightBalance(skyAt(h), true).env + 1e-9,
      );
  });
  it("el suelo devuelve luz de su color: la arena, más que el pasto, y casi nada de noche", () => {
    const suma = (v: number[]) => v.reduce((a, b) => a + b, 0),
      arena = groundBounce(skyAt(13), "#cabfa5"),
      pasto = groundBounce(skyAt(13), "#4c5e2b");
    expect(suma(arena)).toBeGreaterThan(suma(pasto) * 2);
    expect(pasto[1]).toBeGreaterThan(pasto[2] * 2);
    expect(suma(groundBounce(skyAt(23), "#cabfa5"))).toBeLessThan(suma(arena) / 10);
  });
  it("la hora del parrillero es de día y el sol le da de costado, mire hacia donde mire", () => {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
      const cara = { x: Math.cos(a), z: Math.sin(a) },
        h = rakingHour(cara),
        sol = sunDirection(h);
      expect(h).toBeGreaterThanOrEqual(8.5);
      expect(h).toBeLessThanOrEqual(17);
      // Hacia el norte (z > 0), el este y el oeste el sol llega a la cara, sin dar de lleno.
      if (cara.z > -0.3) {
        expect(sol[0] * cara.x + sol[2] * cara.z).toBeGreaterThan(0.1);
        expect(sol[0] * cara.x + sol[2] * cara.z).toBeLessThan(0.75);
      }
    }
  });
});

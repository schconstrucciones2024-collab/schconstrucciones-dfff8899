import { describe, expect, it } from "vitest";
import { signedDistance } from "./vegetation";
import {
  PASEO,
  anguloCerca,
  avanzar,
  despegar,
  esTeclaDePaseo,
  haciaElMundo,
  indiceDeTroncos,
  pedidoDeTeclas,
  puntoDePartida,
  rumboHacia,
  sueloTocado,
  type MundoPaseo,
} from "./paseo";

const casa = [
  { x: -4, z: -3 },
  { x: 4, z: -3 },
  { x: 4, z: 3 },
  { x: -4, z: 3 },
];
const enL = [
  { x: 0, z: 0 },
  { x: 8, z: 0 },
  { x: 8, z: 3 },
  { x: 3, z: 3 },
  { x: 3, z: 8 },
  { x: 0, z: 8 },
];
const mundo = (o: Partial<MundoPaseo> = {}): MundoPaseo => ({
  solidos: [casa],
  troncos: [],
  limite: 60,
  agua: null,
  ...o,
});

describe("teclas y rumbos", () => {
  it("W avanza hacia donde se mira y D va a la derecha", () => {
    const w = pedidoDeTeclas(["KeyW"]);
    expect(haciaElMundo(w.x, w.z, 0)).toEqual({ x: 0, z: -1 });
    const izq = haciaElMundo(0, 1, Math.PI / 2);
    expect(izq.x).toBeCloseTo(-1);
    expect(izq.z).toBeCloseTo(0);
    const d = pedidoDeTeclas(["KeyD"]);
    expect(haciaElMundo(d.x, d.z, 0).x).toBeCloseTo(1);
  });
  it("en diagonal no se va más rápido y las teclas opuestas se anulan", () => {
    const p = pedidoDeTeclas(["KeyW", "KeyD"]);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(1);
    expect(pedidoDeTeclas(["KeyW", "KeyS", "ArrowLeft", "ArrowRight"])).toEqual({
      x: 0,
      z: 0,
      giro: 0,
      mira: 0,
    });
  });
  it("ignora las teclas que no son del paseo", () => {
    expect(esTeclaDePaseo("KeyW")).toBe(true);
    expect(esTeclaDePaseo("Tab")).toBe(false);
    expect(pedidoDeTeclas(["Tab", "KeyZ"])).toEqual({ x: 0, z: 0, giro: 0, mira: 0 });
  });
  it("el rumbo hacia un punto coincide con caminar hacia él", () => {
    const a = { x: 2, z: 7 },
      b = { x: -5, z: 1 },
      v = haciaElMundo(0, 1, rumboHacia(a, b)),
      largo = Math.hypot(b.x - a.x, b.z - a.z);
    expect(v.x).toBeCloseTo((b.x - a.x) / largo);
    expect(v.z).toBeCloseTo((b.z - a.z) / largo);
  });
  it("gira por el lado corto", () => {
    expect(anguloCerca(0.1, 2 * Math.PI)).toBeCloseTo(0.1 + 2 * Math.PI);
    expect(Math.abs(anguloCerca(3, -3) - -3)).toBeLessThan(Math.PI);
  });
});

describe("caminar", () => {
  it("nunca entra a la casa, ni de frente ni con un paso enorme", () => {
    for (const paso of [0.1, 1, 30]) {
      const p = avanzar({ x: 0, z: 10 }, { x: 0, z: -paso }, mundo());
      expect(signedDistance(p, casa).d).toBeGreaterThanOrEqual(PASEO.cuerpo - 1e-3);
    }
    expect(avanzar({ x: 0, z: 10 }, { x: 0, z: -30 }, mundo()).z).toBeCloseTo(3 + PASEO.cuerpo, 3);
  });
  it("contra una pared, resbala a lo largo", () => {
    const p = avanzar({ x: 0, z: 3.5 }, { x: 1, z: -1 }, mundo());
    expect(p.x).toBeGreaterThan(0.9);
    expect(p.z).toBeCloseTo(3 + PASEO.cuerpo, 3);
  });
  it("en el rincón de una casa en L queda afuera de las dos paredes", () => {
    const p = avanzar({ x: 7, z: 7 }, { x: -6, z: -6 }, mundo({ solidos: [enL] }));
    expect(signedDistance(p, enL).d).toBeGreaterThanOrEqual(PASEO.cuerpo - 1e-3);
    expect(p.x).toBeCloseTo(3 + PASEO.cuerpo, 2);
    expect(p.z).toBeCloseTo(3 + PASEO.cuerpo, 2);
  });
  it("rodea los troncos y no pasa del límite ni entra al agua", () => {
    const tronco = { x: 10, z: 10, r: 0.3 },
      m = mundo({ troncos: [tronco] }),
      p = avanzar({ x: 10.05, z: 13 }, { x: 0, z: -6 }, m);
    expect(Math.hypot(p.x - 10, p.z - 10)).toBeGreaterThanOrEqual(0.3 + PASEO.cuerpo - 1e-3);
    expect(
      Math.hypot(...Object.values(avanzar({ x: 50, z: 0 }, { x: 40, z: 0 }, mundo()))),
    ).toBeCloseTo(60, 3);
    const costa = mundo({ agua: (_x, z) => ({ falta: z + 40, tierra: { x: 0, z: 1 } }) });
    expect(avanzar({ x: 20, z: -30 }, { x: 0, z: -25 }, costa).z).toBeCloseTo(-40, 3);
  });
  it("el índice de troncos devuelve los que están cerca", () => {
    const troncos = Array.from({ length: 400 }, (_, i) => ({
        x: (i % 20) * 5 - 50,
        z: Math.floor(i / 20) * 5 - 50,
        r: 0.3,
      })),
      cerca = indiceDeTroncos(troncos)(1, -2);
    expect(cerca.length).toBeLessThan(12);
    for (const t of troncos) if (Math.hypot(t.x - 1, t.z + 2) < 4) expect(cerca).toContain(t);
  });
  it("si queda adentro (la casa creció), sale por la pared más cercana", () => {
    const p = despegar({ x: 3.5, z: 0 }, mundo());
    expect(p.x).toBeCloseTo(4 + PASEO.cuerpo, 3);
    expect(p.z).toBeCloseTo(0, 3);
  });
});

describe("tocar el suelo y empezar", () => {
  const ojos = [0, PASEO.ojos, 12] as const;
  it("encuentra el punto del suelo que se tocó", () => {
    const p = sueloTocado([0, 1.65, 12], [0.6, -0.2, -0.2], () => 0, []);
    expect(p).not.toBeNull();
    expect(p?.x).toBeCloseTo((1.65 / 0.2) * 0.6, 0);
  });
  it("tocar la casa lleva hasta la pared y tocar el cielo, a ningún lado", () => {
    const p = sueloTocado(ojos, [0, -0.02, -1], () => 0, [{ ring: casa, alto: 4 }]);
    expect(p?.z).toBeGreaterThanOrEqual(3);
    expect(p?.z).toBeLessThan(3.6);
    expect(sueloTocado(ojos, [0, 0.4, -0.9], () => 0, [])).toBeNull();
  });
  it("sigue el relieve", () => {
    const p = sueloTocado([0, 1.65, 0], [0, 0, -1], (_x, z) => Math.max(0, (-z - 10) * 0.2), []);
    expect(p?.z).toBeCloseTo(-18.25, 0);
  });
  it("arranca del lado de la cámara, mirando a la casa y con ella entera a la vista", () => {
    const { at, rumbo } = puntoDePartida({ x: 30, z: 40 }, { x: 0, z: 0 }, 5, mundo());
    expect(Math.hypot(at.x, at.z)).toBeCloseTo(16, 3);
    expect(at.x / at.z).toBeCloseTo(0.75, 3);
    const v = haciaElMundo(0, 1, rumbo);
    expect(v.x * at.x + v.z * at.z).toBeCloseTo(-16, 3);
    expect(
      signedDistance(puntoDePartida({ x: 0, z: 0 }, { x: 0, z: 0 }, 5, mundo()).at, casa).d,
    ).toBeGreaterThan(1);
  });
});

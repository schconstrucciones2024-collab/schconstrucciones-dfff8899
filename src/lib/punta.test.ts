import { describe, expect, it } from "vitest";
import type { Point } from "@/config/geometry";
import { apoyoDe, conApoyo, llanoEn, rayoAlSuelo } from "./apoyo";
import { BIOMAS } from "./biomas";
import { camino } from "./caminos";
import { desdeCosta, enCosta, marAdentro, tierraAdentro } from "./costa";
import { juntaEn } from "./granito";
import { LANDSCAPE_BUDGET, clearingDistance, scatterForest, scatterShrubs } from "./landscape";
import { aLaOrilla } from "./litoral";
import { caminante, caminar, indiceDeTroncos, type MundoPaseo } from "./paseo";
import { solidosDelPueblo } from "./pueblo";
import { alturaPunta, piedraDePunta, puebloDePunta, tierraDePunta } from "./punta";
import { repartirRocas, solidosDeRocas } from "./rocas";
import { indiceDeSolidos } from "./solidos";
import { defaultTrees } from "./vegetation";

const bioma = BIOMAS.punta,
  mar = bioma.mar as NonNullable<typeof bioma.mar>,
  pueblo = puebloDePunta();

/** Dónde empieza el mar frente a un punto de la costa, yendo derecho desde tierra. */
const orilla = (t: number) => {
  for (let s = -60; s < 320; s += 0.5) {
    const p = desdeCosta(s, t);
    if (marAdentro(mar, p.x, p.z) >= 0) return s;
  }
  return NaN;
};

describe("forma de la costa", () => {
  it("es una ensenada de arena que cierran dos puntas de piedra", () => {
    const enLaBahia = [-160, -120, -80, -40, 0, 40].map(orilla),
      enLaPunta = Math.max(orilla(100), orilla(110), orilla(120));
    // la punta avanza en el mar mucho más que la playa que queda a su lado
    expect(enLaPunta).toBeGreaterThan(Math.max(...enLaBahia) + 90);
    // la playa se curva: el fondo de la bahía queda más adentro que sus dos extremos
    expect(Math.min(...enLaBahia)).toBeLessThan((enLaBahia[0] as number) - 20);
    for (const t of [-160, -80, 0, 40]) expect(aLaOrilla(orilla(t), t).roca).toBeLessThan(0.1);
    expect(aLaOrilla(orilla(110), 110).roca).toBeGreaterThan(0.9);
  });

  it("entre el agua y el médano queda una playa ancha y firme", () => {
    for (const t of [-100, -60, -20, 20])
      for (let d = 2; d < 30; d += 2) {
        const p = desdeCosta(orilla(t) - d, t),
          alto = alturaPunta(p.x, p.z) - mar.nivel;
        expect(alto).toBeGreaterThan(-0.2);
        expect(alto).toBeLessThan(4);
        expect(clearingDistance(p.x, p.z) > 40 && bioma.grass(p.x, p.z, 0, 1).density > 0.3).toBe(
          false,
        );
      }
  });

  it("desde la casa se ve el mar: ni el médano ni las plantas lo tapan", () => {
    const ojo = 0.6 + 1.6;
    for (let t = -14; t <= 22; t += 4) {
      const costa = orilla(t);
      for (let s = 6; s < costa; s += 1) {
        const p = desdeCosta(s, t),
          // la línea de la vista va de los ojos a la rompiente
          vista = ojo + ((mar.nivel - ojo) * s) / (costa + 25);
        expect(alturaPunta(p.x, p.z)).toBeLessThan(vista);
      }
    }
  });
});

describe("granito", () => {
  it("los bloques se encuentran en las juntas al mismo nivel: no quedan paredes finas", () => {
    // un canto puede ser empinado, pero no un salto: en un centímetro la piedra casi no cambia de altura
    let peor = 0;
    for (let s = 90; s < 200; s += 3) {
      let antes: number | null = null;
      for (let t = 70; t < 160; t += 0.01) {
        const { bloque } = juntaEn(s, t);
        if (antes !== null) peor = Math.max(peor, Math.abs(bloque - antes));
        antes = bloque;
      }
    }
    expect(peor).toBeLessThan(0.08);
  });

  it("bordea la punta, deja pasto en el medio y no aparece en la playa ni en el lote", () => {
    /** Qué parte del suelo es piedra a la vista en una franja de la costa, sin contar el mar. */
    const piedra = (s0: number, s1: number, t0: number, t1: number, hastaElAgua = Infinity) => {
      let suelo = 0,
        asoma = 0;
      for (let s = s0; s <= s1; s += 1.5)
        for (let t = t0; t <= t1; t += 1.5) {
          const p = desdeCosta(s, t),
            m = marAdentro(mar, p.x, p.z);
          if (m > 0 || m < -hastaElAgua) continue;
          suelo++;
          if (piedraDePunta(p.x, p.z) > tierraDePunta(p.x, p.z)) asoma++;
        }
      expect(suelo).toBeGreaterThan(60);
      return asoma / suelo;
    };
    expect(piedra(120, 235, 80, 160, 10)).toBeGreaterThan(0.75);
    const medio = piedra(120, 180, 100, 140);
    expect(medio).toBeGreaterThan(0.15);
    expect(medio).toBeLessThan(0.6);
    expect(piedra(60, 90, -60, 50)).toBe(0);
    for (let x = -30; x <= 30; x += 3)
      for (let z = -30; z <= 30; z += 3)
        expect(piedraDePunta(x, z)).toBeLessThan(tierraDePunta(x, z));
  });
});

describe("dónde apoya la casa", () => {
  const casa = {
      position: { x: 5, z: -3 },
      rotation: 0.5,
      contour: [
        { x: -4, z: -3 },
        { x: 4, z: -3 },
        { x: 4, z: 3 },
        { x: -4, z: 3 },
      ],
    },
    apoyo = apoyoDe(casa, 0);

  it("el terreno se aplana debajo y se junta con el del lugar sin escalón", () => {
    const suelo = conApoyo(bioma, apoyo);
    expect(suelo(5, -3)).toBeCloseTo(0, 9);
    expect(llanoEn(apoyo, 40, 40)).toBe(0);
    expect(suelo(40, 40)).toBe(alturaPunta(40, 40));
    for (let a = 0; a < 6.28; a += 0.2)
      for (let r = 0; r < 20; r += 0.5) {
        const en = (q: number) => suelo(5 + Math.cos(a) * q, -3 + Math.sin(a) * q);
        expect(Math.abs(en(r + 0.5) - en(r))).toBeLessThan(0.3);
      }
  });

  it("si crece el deck, el lugar plano lo incluye", () => {
    const conDeck = apoyoDe(casa, 0, [{ x: 16, z: 9 }]);
    expect(llanoEn(apoyo, 16, 9)).toBeLessThan(0.2);
    expect(llanoEn(conDeck, 16, 9)).toBe(1);
  });

  it("al plantar, el punto que se toca es el del terreno y no el de un plano", () => {
    const suelo = conApoyo(bioma, apoyo),
      p = rayoAlSuelo({ x: -20, y: 12, z: 30 }, { x: 0.45, y: -0.4, z: -0.8 }, suelo);
    expect(p).not.toBeNull();
    if (!p) return;
    const k = (p.x + 20) / 0.45;
    expect(12 - 0.4 * k).toBeCloseTo(suelo(p.x, p.z), 1);
    expect(rayoAlSuelo({ x: 0, y: 5, z: 0 }, { x: 0, y: 1, z: 0 }, suelo)).toBeNull();
  });

  it("el lote arranca con lo que crece en el lugar, sin palmeras y con la vista al mar abierta", () => {
    const arboles = defaultTrees(casa, "costa");
    expect(arboles.length).toBeGreaterThan(2);
    expect(arboles.some((a) => a.kind === "palmera")).toBe(false);
    for (const a of arboles) {
      const { s, t } = enCosta(a.x, a.z);
      expect(s > 6 && Math.abs(t) < 8).toBe(false);
    }
  });
});

describe("a pie por el lugar", () => {
  const arboles = scatterForest(
      Math.round(LANDSCAPE_BUDGET.alto.trees * bioma.amount.trees),
      bioma,
    ),
    arbustos = scatterShrubs(
      Math.round(LANDSCAPE_BUDGET.alto.shrubs * bioma.amount.shrubs),
      arboles,
      bioma,
    ),
    casas = solidosDelPueblo(pueblo),
    mundo: MundoPaseo = {
      solidos: indiceDeSolidos([...solidosDeRocas(repartirRocas(bioma, "alto"), 0, 210), ...casas]),
      hojas: [],
      troncos: indiceDeTroncos([
        ...arboles.map((a) => ({
          x: a.x,
          z: a.z,
          r: (a.kind === "acacia" ? 1.6 : 0.32) * a.scale,
        })),
        ...arbustos.map((a) => ({ x: a.x, z: a.z, r: 0.55 * a.scale })),
        ...pueblo.postes.map((p) => ({ x: p.x, z: p.z, r: 0.13 })),
      ]),
      suelo: alturaPunta,
      limite: 158,
      centro: { x: 50, z: -30 },
      agua: (x, z) => {
        const falta = 2.4 - marAdentro(mar, x, z);
        return { falta, tierra: falta < 0 ? tierraAdentro(mar, x, z) : { x: 0, z: 1 } };
      },
      vado: mar.nivel - 0.35,
    },
    dentro = (ring: readonly Point[], p: Point) => {
      let si = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i] as Point,
          b = ring[j] as Point;
        if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x)
          si = !si;
      }
      return si;
    },
    /** Camina hasta un lugar como lo haría una persona que va tocando el suelo cada unos 40 m. */
    ir = (desde: Point, hasta: Point) => {
      const yo = caminante({ ...desde }, alturaPunta(desde.x, desde.z));
      let dentroDeCasa = 0,
        masHondo = Infinity,
        sube = 0;
      for (let tramo = 0; tramo < 14; tramo++) {
        const dx = hasta.x - yo.x,
          dz = hasta.z - yo.z,
          l = Math.hypot(dx, dz);
        if (l < 1.5) break;
        const k = Math.min(1, 40 / l),
          m = { x: yo.x + dx * k, z: yo.z + dz * k },
          ruta = camino(yo, m, alturaPunta(m.x, m.z), mundo);
        if (!ruta) break;
        for (const p of ruta) {
          let quieto = 0;
          while (Math.hypot(p.x - yo.x, p.z - yo.z) > 0.15 && quieto < 1) {
            const d = Math.hypot(p.x - yo.x, p.z - yo.z),
              v = Math.min(1.45, d * 6),
              antes = { x: yo.x, y: yo.y, z: yo.z };
            caminar(yo, { x: ((p.x - yo.x) / d) * v, z: ((p.z - yo.z) / d) * v }, 1 / 20, mundo);
            quieto = Math.hypot(yo.x - antes.x, yo.z - antes.z) < 0.01 ? quieto + 1 / 20 : 0;
            masHondo = Math.min(masHondo, yo.y);
            sube = Math.max(sube, yo.y - antes.y);
            for (const c of casas)
              if (yo.y > c.y0 - 1.7 && yo.y < c.y1 && dentro(c.ring, yo)) dentroDeCasa++;
          }
        }
      }
      return { falta: Math.hypot(hasta.x - yo.x, hasta.z - yo.z), dentroDeCasa, masHondo, sube };
    };

  it.each([
    ["la playa", 62, 0],
    ["las barcas", 76, 49.5],
    ["los guinches", 57.8, 45.2],
    ["las lajas", 100, 92],
    ["la calle del pueblo", 14, 90],
    ["la ladera", -60, 30],
  ] as const)("se llega de la casa a %s sin atravesar nada", (_, s, t) => {
    const r = ir(desdeCosta(10, 8), desdeCosta(s, t));
    expect(r.falta).toBeLessThan(2.5);
    expect(r.dentroDeCasa).toBe(0);
    expect(r.masHondo).toBeGreaterThan(mar.nivel - 0.4);
    expect(r.sube).toBeLessThan(0.3);
  });

  it("el agua frena: no se sigue caminando mar adentro", () => {
    const desde = desdeCosta(60, 0),
      yo = caminante(desde, alturaPunta(desde.x, desde.z)),
      rumbo = desdeCosta(1, 0);
    for (let i = 0; i < 900; i++)
      caminar(yo, { x: rumbo.x * 1.45, z: rumbo.z * 1.45 }, 1 / 20, mundo);
    expect(marAdentro(mar, yo.x, yo.z)).toBeGreaterThan(-3);
    expect(marAdentro(mar, yo.x, yo.z)).toBeLessThan(4);
  });
});

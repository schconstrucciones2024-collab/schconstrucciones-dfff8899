import { describe, expect, it } from "vitest";
import {
  TARDA,
  aberturaCerca,
  anguloDeHoja,
  cerrada,
  correrse,
  cortes,
  dejaLugar,
  empujar,
  enCurso,
  hojas,
  llevar,
  mover,
  paradaFrente,
  pedir,
  type Abertura,
  type Movimiento,
} from "./aberturas";
import { CUERPO, masCercano } from "./solidos";

const CUADRO = 1 / 60;
const puerta = (o: Partial<Abertura> = {}): Abertura => ({
  id: "p",
  tipo: "interior",
  nombre: "la puerta",
  x: 0,
  z: 0,
  giro: 0,
  base: 0,
  antepecho: 0,
  alto: 2.05,
  ancho: 0.8,
  mecanismo: { tipo: "gira", x: -0.38, z: { [1]: 0.02, [-1]: -0.02 }, largo: 0.76, grueso: 0.04 },
  lado: 1,
  tope: Math.PI / 2,
  corre: 1,
  ...o,
});
const ventanal = (o: Partial<Abertura> = {}): Abertura =>
  puerta({
    id: "v",
    tipo: "ventanal",
    nombre: "la puerta ventana",
    ancho: 2.4,
    alto: 2.1,
    mecanismo: {
      tipo: "corre",
      recorrido: 1.1,
      hojas: [
        [-1.14, 0.015],
        [-0.015, 1.14],
      ],
      z: 0,
      grueso: 0.05,
    },
    ...o,
  });
/** Mueve hasta que se queda quieta; devuelve cuánto tardó y cada posición por la que pasó. */
function hasta(m: Movimiento, ab: Abertura, libre?: (a: number) => boolean, max = 6) {
  const pasos: number[] = [m.a];
  let t = 0;
  for (; t < max; t += CUADRO) {
    const sigue = mover(m, ab, CUADRO, libre);
    pasos.push(m.a);
    if (!sigue) break;
  }
  return { t, pasos };
}

describe("abrir y cerrar", () => {
  it("la mano arranca y termina sin tirones", () => {
    expect(llevar(0)).toBe(0);
    expect(llevar(1)).toBe(1);
    expect(llevar(0.5)).toBeCloseTo(0.5);
    expect(llevar(0.02)).toBeLessThan(0.0001);
    expect(1 - llevar(0.98)).toBeLessThan(0.0001);
  });
  it.each([
    ["una puerta", puerta(), TARDA.puerta],
    ["un ventanal", ventanal(), TARDA.ventanal],
  ] as const)("%s se abre en algo más de un segundo, sin saltos", (_, ab, dura) => {
    const m = cerrada();
    pedir(m, ab, true);
    const { t, pasos } = hasta(m, ab);
    expect(m.a).toBe(1);
    expect(t).toBeGreaterThan(dura);
    expect(t).toBeLessThan(dura + 0.9);
    const saltos = pasos.slice(1).map((a, i) => Math.abs(a - pasos[i]!));
    // La velocidad más alta de ese movimiento es 1,875 veces la media.
    expect(Math.max(...saltos)).toBeLessThan((1.9 * CUADRO) / dura);
    // El cambio de velocidad entre dos cuadros es chico: no hay golpes.
    const golpes = saltos.slice(1).map((v, i) => Math.abs(v - saltos[i]!));
    expect(Math.max(...golpes)).toBeLessThan(0.0045);
  });
  it("primero baja el picaporte y después se mueve la hoja", () => {
    const ab = puerta(),
      m = cerrada();
    pedir(m, ab, true);
    for (let t = 0; t < 0.18; t += CUADRO) mover(m, ab, CUADRO);
    expect(m.a).toBe(0);
    expect(m.manija).toBeGreaterThan(0.8);
    hasta(m, ab);
    expect(m.manija).toBe(0);
  });
  it("a mitad de camino se puede cambiar de idea", () => {
    const ab = puerta(),
      m = cerrada();
    pedir(m, ab, true);
    for (let t = 0; t < 0.8; t += CUADRO) mover(m, ab, CUADRO);
    const a = m.a;
    expect(a).toBeGreaterThan(0.3);
    pedir(m, ab, false);
    mover(m, ab, CUADRO);
    expect(Math.abs(m.a - a)).toBeLessThan(0.01);
    const { t } = hasta(m, ab);
    expect(m.a).toBe(0);
    expect(t).toBeLessThan(TARDA.puerta);
    expect(enCurso(m)).toBe(false);
  });
  it("no atraviesa a quien está en el camino: espera, y sigue cuando se corre", () => {
    const ab = puerta(),
      m = cerrada(),
      yo = { x: 0.1, z: 0.45 };
    pedir(m, ab, true);
    const { pasos } = hasta(m, ab, (a) => dejaLugar(ab, a, yo.x, yo.z, 0), 3);
    expect(m.a).toBeLessThan(0.6);
    expect(m.a).toBeGreaterThan(0.02);
    expect(pasos.every((a) => dejaLugar(ab, a, yo.x, yo.z, 0))).toBe(true);
    yo.z = 3;
    hasta(m, ab, (a) => dejaLugar(ab, a, yo.x, yo.z, 0));
    expect(m.a).toBe(1);
  });
  it("una puerta entornada cede al cuerpo; una cerrada, no", () => {
    const ab = puerta(),
      m = { ...cerrada(), a: 0.5 };
    expect(empujar({ ...cerrada() }, ab, 0, 0.1, 0)).toBe(false);
    const yo = { x: 0, z: 0.42 };
    expect(dejaLugar(ab, 0.5, yo.x, yo.z, 0)).toBe(false);
    expect(empujar(m, ab, yo.x, yo.z, 0)).toBe(true);
    expect(dejaLugar(ab, m.a, yo.x, yo.z, 0)).toBe(true);
    expect(Math.abs(m.a - 0.5)).toBeLessThan(0.3);
  });
});

describe("dónde están las hojas", () => {
  it("la puerta gira sobre su bisagra, hacia su lado y hasta su tope", () => {
    for (const lado of [1, -1] as const) {
      const ab = puerta({ lado, tope: 1.4 });
      expect(anguloDeHoja(ab, 1)).toBeCloseTo(lado * 1.4);
      const libre = hojas(ab, 1)[0]!.ring.reduce((a, p) => (Math.abs(p.z) > Math.abs(a.z) ? p : a));
      expect(Math.sign(libre.z)).toBe(lado);
      expect(Math.abs(libre.z)).toBeCloseTo(0.76 * Math.sin(1.4) + 0.02, 1);
      // Cerca de la bisagra, la hoja no se despega del marco.
      expect(
        Math.min(...hojas(ab, 1)[0]!.ring.map((p) => Math.hypot(p.x + 0.38, p.z - lado * 0.02))),
      ).toBeLessThan(1e-6);
    }
  });
  it("el ventanal abierto deja libre la mitad, del lado de la hoja que corre", () => {
    for (const corre of [0, 1] as const) {
      const ab = ventanal({ corre }),
        x = corre === 1 ? 0.6 : -0.6;
      expect(dejaLugar(ab, 0, x, 0, 0)).toBe(false);
      expect(dejaLugar(ab, 1, x, 0, 0)).toBe(true);
      expect(dejaLugar(ab, 1, -x, 0, 0)).toBe(false);
    }
  });
  it("tocar: cerrada cuenta todo el vano; abierta, se mira a través del hueco y se toca la hoja", () => {
    const ab = puerta(),
      en = (a: number, x: number) => cortes([ab], () => a, [x, 1, 3], [0, 0, -1]);
    expect(en(0, 0.1)[0]?.t).toBeCloseTo(2.94, 2);
    expect(en(1, 0.1)).toEqual([]);
    expect(en(1, -0.36)[0]?.t).toBeCloseTo(3 - 0.78, 1);
    expect(cortes([ab], () => 0, [0, 2.4, 3], [0, 0, -1])).toEqual([]);
  });
});

describe("la persona y la puerta", () => {
  it("si la puerta viene hacia uno, se corre lo justo para dejarla pasar", () => {
    const ab = puerta(),
      yo = { x: 0.1, z: 0.6 },
      [a] = correrse(ab, yo.x, yo.z);
    expect(a).toBeDefined();
    expect(Math.hypot(a!.x - yo.x, a!.z - yo.z)).toBeLessThan(0.7);
    for (let t = 0; t <= 1; t += 0.05) expect(dejaLugar(ab, t, a!.x, a!.z, 0)).toBe(true);
    // Del otro lado, o lejos, no hace falta.
    expect(correrse(ab, 0.1, -0.6)).toEqual([]);
    expect(correrse(ab, 0.1, 2)).toEqual([]);
    expect(correrse(ventanal(), 0, 0.5)).toEqual([]);
  });
  it("se para frente a la hoja, del lado en que está y fuera de su giro", () => {
    for (const giro of [0, 0.7, 2.4])
      for (const lado of [1, -1] as const) {
        const ab = puerta({ giro, lado, x: 3, z: -2 });
        for (const de of [
          { x: 6, z: 2 },
          { x: -1, z: -7 },
        ]) {
          const p = paradaFrente(ab, de.x, de.z),
            n = { x: -Math.sin(giro), z: Math.cos(giro) },
            deQueLado = (q: { x: number; z: number }) =>
              Math.sign((q.x - 3) * n.x + (q.z + 2) * n.z);
          expect(deQueLado(p)).toBe(deQueLado(de));
          expect(Math.hypot(p.x - 3, p.z + 2)).toBeLessThan(1.4);
          for (let t = 0; t <= 1; t += 0.05) expect(dejaLugar(ab, t, p.x, p.z, 0)).toBe(true);
        }
      }
  });
  it("frente al ventanal, se para donde va a quedar el hueco", () => {
    for (const corre of [0, 1] as const) {
      const ab = ventanal({ corre }),
        p = paradaFrente(ab, 0.3, 4);
      expect(dejaLugar(ab, 1, p.x, 0, 0)).toBe(true);
      expect(
        masCercano(p.x, p.z, hojas(ab, 0)[corre]!.ring, { d: 0, x: 0, z: 0 }).d,
      ).toBeGreaterThan(CUERPO.radio);
    }
  });
  it("reconoce la que se tiene adelante, no la de atrás, la lejana ni la tapada", () => {
    const a = puerta({ id: "a" }),
      b = puerta({ id: "b", x: 1.4 }),
      ojos = [0.05, 1.65, 1.2] as const,
      ve = (mira: [number, number, number], tapada = () => false) =>
        aberturaCerca([a, b], ojos, mira, 1.9, tapada)?.id ?? null;
    expect(ve([0, 0, -1])).toBe("a");
    expect(ve([0.8, 0, -0.6])).toBe("b");
    expect(ve([0, 0, 1])).toBeNull();
    expect(ve([0, 0, -1], () => true)).toBeNull();
    expect(aberturaCerca([a], [0, 1.65, 4], [0, 0, -1], 1.9, () => false)).toBeNull();
    // La del piso de arriba no.
    expect(aberturaCerca([puerta({ base: 2.85 })], ojos, [0, 0, -1], 1.9, () => false)).toBeNull();
  });
});

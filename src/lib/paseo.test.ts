import { describe, expect, it } from "vitest";
import type { Point } from "@/config/geometry";
import {
  PASEO,
  TREPAR,
  anguloCerca,
  apoyo,
  cabe,
  caminante,
  caminar,
  despegar,
  enMovimiento,
  esTeclaDeAbrir,
  esTeclaDePaseo,
  haciaElMundo,
  indiceDeTroncos,
  pedidoDeTeclas,
  puntoDePartida,
  rumboHacia,
  tapado,
  tocar,
  vaiven,
  velocidadPedida,
  type Caminante,
  type MundoPaseo,
} from "./paseo";
import { CUERPO, indiceDeSolidos, masCercano, rectangulo, type Solido } from "./solidos";
import { signedDistance } from "./vegetation";

const CUADRO = 1 / 60;
const casa: Solido = { ring: rectangulo(0, 0, 4, 3), y0: 0, y1: 3 };
const enL: Solido = {
  ring: [
    { x: 0, z: 0 },
    { x: 8, z: 0 },
    { x: 8, z: 3 },
    { x: 3, z: 3 },
    { x: 3, z: 8 },
    { x: 0, z: 8 },
  ],
  y0: 0,
  y1: 3,
};
const mundo = (solidos: Solido[] = [casa], o: Partial<MundoPaseo> = {}): MundoPaseo => ({
  solidos: indiceDeSolidos(solidos),
  hojas: [],
  troncos: () => [],
  suelo: () => 0,
  limite: 60,
  agua: null,
  ...o,
});
/** Camina con la misma intención durante `seg` segundos; `mira` ve al cuerpo en cada cuadro. */
function andar(
  c: Caminante,
  quiere: Point,
  seg: number,
  m: MundoPaseo,
  mira?: (c: Caminante) => void,
  dt = CUADRO,
) {
  for (let t = 0; t < seg; t += dt) {
    caminar(c, quiere, dt, m);
    mira?.(c);
  }
  return c;
}
const separado = (p: Point, s: Solido) => masCercano(p.x, p.z, s.ring, { d: 0, x: 0, z: 0 }).d;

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
  it("ignora las teclas que no son del paseo, y E abre en vez de girar", () => {
    expect(esTeclaDePaseo("KeyW")).toBe(true);
    expect(esTeclaDePaseo("Tab")).toBe(false);
    expect(esTeclaDePaseo("KeyE")).toBe(false);
    expect(esTeclaDeAbrir("KeyE")).toBe(true);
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
  it("hacia atrás y de costado se camina más despacio, y Mayúsculas solo apura hacia adelante", () => {
    const v = (x: number, z: number, rapido = false) => {
      const q = velocidadPedida(x, z, 0.7, rapido);
      return Math.hypot(q.x, q.z);
    };
    expect(v(0, 1)).toBeCloseTo(PASEO.andar);
    expect(v(0, 1, true)).toBeCloseTo(PASEO.rapido);
    expect(v(0, -1, true)).toBeCloseTo(v(0, -1));
    expect(v(0, -1)).toBeLessThan(v(1, 0));
    expect(v(1, 0)).toBeLessThan(v(0, 1));
  });
});

describe("chocar", () => {
  it("nunca entra a la casa, ni de frente, ni corriendo, ni con cuadros muy largos", () => {
    for (const [v, dt] of [
      [1.45, CUADRO],
      [3.3, CUADRO],
      [3.3, 0.1],
    ] as const) {
      const c = andar(
        caminante({ x: 0, z: 6 }, 0),
        { x: 0, z: -v },
        6,
        mundo(),
        (p) => expect(separado(p, casa)).toBeGreaterThan(CUERPO.radio - 0.013),
        dt,
      );
      expect(c.z).toBeCloseTo(3 + CUERPO.radio, 2);
    }
  });
  it("contra una pared, sigue a lo largo", () => {
    const c = andar(caminante({ x: -3, z: 3.3 }, 0), { x: 1, z: -1 }, 3, mundo());
    expect(c.x).toBeGreaterThan(-0.6);
    expect(c.z).toBeCloseTo(3 + CUERPO.radio, 2);
  });
  it("en el rincón de una casa en L queda afuera de las dos paredes", () => {
    const c = andar(caminante({ x: 6, z: 6 }, 0), { x: -1, z: -1 }, 6, mundo([enL]));
    expect(c.x).toBeCloseTo(3 + CUERPO.radio, 2);
    expect(c.z).toBeCloseTo(3 + CUERPO.radio, 2);
  });
  it("no pasa por donde el cuerpo no entra", () => {
    const pared = (x: number): Solido => ({ ring: rectangulo(x, 0, 2, 0.1), y0: 0, y1: 3 }),
      hueco = (ancho: number) => mundo([pared(-2 - ancho / 2), pared(2 + ancho / 2)]);
    expect(
      andar(caminante({ x: 0.03, z: 2 }, 0), { x: 0, z: -1.4 }, 4, hueco(0.36)).z,
    ).toBeGreaterThan(0.1);
    expect(andar(caminante({ x: 0.03, z: 2 }, 0), { x: 0, z: -1.4 }, 4, hueco(0.6)).z).toBeLessThan(
      -2,
    );
  });
  it("rodea los troncos y no pasa del límite ni entra al agua", () => {
    const m = mundo([], { troncos: () => [{ x: 10, z: 10, r: 0.3 }] }),
      c = andar(caminante({ x: 10.05, z: 13 }, 0), { x: 0, z: -1.4 }, 5, m, (p) =>
        expect(Math.hypot(p.x - 10, p.z - 10)).toBeGreaterThan(0.3 + CUERPO.radio - 0.013),
      );
    expect(c.z).toBeLessThan(9.5);
    const lejos = andar(caminante({ x: 58, z: 0 }, 0), { x: 3, z: 0 }, 3, mundo());
    expect(Math.hypot(lejos.x, lejos.z)).toBeCloseTo(60, 2);
    const costa = mundo([], { agua: (_x, z) => ({ falta: z + 40, tierra: { x: 0, z: 1 } }) });
    expect(andar(caminante({ x: 20, z: -38 }, 0), { x: 0, z: -2 }, 3, costa).z).toBeCloseTo(-40, 2);
  });
  it("una hoja cerrada frena y la misma hoja abierta deja pasar", () => {
    const jamba = (x: number): Solido => ({ ring: rectangulo(x, 0, 1, 0.08), y0: 0, y1: 2.6 }),
      paredes = [jamba(-1.4), jamba(1.4)],
      cerrada: Solido = { ring: rectangulo(0, 0, 0.4, 0.02), y0: 0, y1: 2 },
      abierta: Solido = { ring: rectangulo(-0.38, -0.4, 0.02, 0.4), y0: 0, y1: 2 },
      z = (h: Solido) =>
        andar(
          caminante({ x: 0.08, z: 1.5 }, 0),
          { x: 0, z: -1.4 },
          3,
          mundo(paredes, { hojas: [h] }),
        ).z;
    expect(z(cerrada)).toBeCloseTo(0.02 + CUERPO.radio, 2);
    expect(z(abierta)).toBeLessThan(-1.5);
  });
  it("pasa por debajo de lo que queda más alto que la cabeza, y no de lo que está a la altura de la cara", () => {
    const viga = (y0: number): Solido => ({ ring: rectangulo(0, 0, 3, 0.2), y0, y1: y0 + 0.3 }),
      z = (y0: number) =>
        andar(caminante({ x: 0, z: 2 }, 0), { x: 0, z: -1.4 }, 4, mundo([viga(y0)])).z;
    expect(z(2)).toBeLessThan(-2);
    expect(z(1.5)).toBeGreaterThan(0.4);
  });
  it("si queda adentro (la casa creció), sale por la pared más cercana", () => {
    const p = despegar({ x: 3.5, z: 0 }, 0, mundo());
    expect(p.x).toBeCloseTo(4 + CUERPO.radio, 3);
    expect(p.z).toBeCloseTo(0, 3);
  });
  it("el índice de troncos devuelve todos los que pueden tocarlo", () => {
    const troncos = Array.from({ length: 400 }, (_, i) => ({
        x: (i % 20) * 5 - 50,
        z: Math.floor(i / 20) * 5 - 50,
        r: 0.3,
      })),
      cerca = indiceDeTroncos(troncos);
    expect(cerca(1, -2).length).toBeLessThan(12);
    for (const [x, z] of [
      [1, -2],
      [3.99, 0.01],
      [-50.4, -50],
    ] as const)
      for (const t of troncos)
        if (Math.hypot(t.x - x, t.z - z) < 0.3 + CUERPO.radio) expect(cerca(x, z)).toContain(t);
  });
});

/** Una escalera de `n` escalones hacia −z que termina en un piso. */
const ALZADA = 0.17,
  HUELLA = 0.28;
const escalera = (n: number): Solido[] => [
  ...Array.from({ length: n }, (_, i): Solido => ({
    ring: rectangulo(0, -HUELLA * (i + 0.5), 0.6, HUELLA / 2),
    y0: 0,
    y1: ALZADA * (i + 1),
    pisable: true,
    escalon: true,
  })),
  { ring: rectangulo(0, -HUELLA * n - 2, 2, 2), y0: 0, y1: ALZADA * n, pisable: true },
];

describe("pisar", () => {
  it("sube y baja la escalera, y la cabeza acompaña sin saltos", () => {
    const m = mundo(escalera(10)),
      c = caminante({ x: 0, z: 1 }, 0);
    let antes = c.ySuave,
      salto = 0;
    const mira = (p: Caminante) => {
      salto = Math.max(salto, Math.abs(p.ySuave - antes));
      antes = p.ySuave;
    };
    andar(c, { x: 0, z: -PASEO.andar }, 6, m, mira);
    expect(c.y).toBeCloseTo(ALZADA * 10, 5);
    andar(c, { x: 0, z: PASEO.andar }, 7, m, mira);
    expect(c.y).toBeCloseTo(0, 5);
    expect(c.z).toBeGreaterThan(1);
    // Un escalón seco serían 17 cm en un cuadro; así se reparte.
    expect(salto).toBeLessThan(0.03);
  });
  it("en la escalera se camina más despacio", () => {
    const m = mundo(escalera(12)),
      c = andar(caminante({ x: 0, z: 0.5 }, 0), { x: 0, z: -PASEO.andar }, 2, m),
      z0 = c.z;
    andar(c, { x: 0, z: -PASEO.andar }, 0.5, m);
    expect((z0 - c.z) / 0.5).toBeCloseTo(PASEO.andar * PASEO.escalera, 1);
  });
  it("en un cordón bajo sube de un paso; de un borde alto cae y las rodillas toman el golpe", () => {
    const bajo: Solido = { ring: rectangulo(0, 0, 2, 2), y0: 0, y1: 0.25, pisable: true };
    expect(
      andar(caminante({ x: 0, z: 3 }, 0), { x: 0, z: -1.4 }, 1.5, mundo([bajo])).y,
    ).toBeCloseTo(0.25);
    const alto: Solido = { ring: rectangulo(0, 0, 2, 2), y0: 0, y1: 0.8, pisable: true },
      c = caminante({ x: 0, z: 1.5 }, 0.8);
    let volo = false,
      hundido = 0;
    andar(c, { x: 0, z: 1.4 }, 2, mundo([alto]), (p) => {
      volo ||= p.aire;
      hundido = Math.max(hundido, p.hundido);
    });
    expect(volo).toBe(true);
    expect(c.y).toBe(0);
    expect(hundido).toBeGreaterThan(0.02);
    expect(hundido).toBeLessThan(0.2);
  });
  it("a un deck sin escalones se sube si se insiste; a uno más alto que la cintura, no", () => {
    const deck = (y1: number): Solido => ({
      ring: rectangulo(0, 0, 2, 2),
      y0: 0,
      y1,
      pisable: true,
    });
    const c = andar(
      caminante({ x: 0, z: 3 }, 0),
      { x: 0, z: -PASEO.andar },
      3.2,
      mundo([deck(0.75)]),
    );
    expect(c.y).toBeCloseTo(0.75);
    expect(c.z).toBeLessThan(2);
    const no = andar(
      caminante({ x: 0, z: 3 }, 0),
      { x: 0, z: -PASEO.andar },
      4,
      mundo([deck(TREPAR.alto + 0.1)]),
    );
    expect(no.y).toBe(0);
  });
  it("no se sube donde no hay lugar para pararse", () => {
    const deck: Solido = { ring: rectangulo(0, 0, 2, 2), y0: 0, y1: 0.75, pisable: true },
      baranda: Solido = { ring: rectangulo(0, 1.95, 2, 0.03), y0: 0.75, y1: 1.7 };
    expect(
      andar(caminante({ x: 0, z: 3 }, 0), { x: 0, z: -PASEO.andar }, 4, mundo([deck, baranda])).y,
    ).toBe(0);
  });
  it("sigue el relieve del terreno", () => {
    const m = mundo([], { suelo: (_x, z) => Math.max(0, -z * 0.2) }),
      c = andar(caminante({ x: 0, z: 2 }, 0), { x: 0, z: -1.4 }, 5, m);
    expect(c.y).toBeCloseTo(-c.z * 0.2, 5);
    expect(Math.abs(c.ySuave - c.y)).toBeLessThan(0.06);
  });
  it("lo que se pisa es lo más alto que se alcanza, no lo que está arriba de la cabeza", () => {
    const losa: Solido = { ring: rectangulo(0, 0, 3, 3), y0: 2.6, y1: 2.8, pisable: true };
    expect(apoyo(0, 0, 0, mundo([losa])).y).toBe(0);
    expect(apoyo(0, 0, 2.8, mundo([losa])).y).toBe(2.8);
    expect(cabe(0, 0, 0, mundo([losa]))).toBe(true);
  });
});

describe("el andar", () => {
  it("arranca y frena con el peso del cuerpo, sin patinar", () => {
    const c = caminante({ x: 0, z: 0 }, 0),
      m = mundo([]);
    caminar(c, { x: 0, z: -PASEO.andar }, CUADRO, m);
    expect(Math.hypot(c.vx, c.vz)).toBeLessThan(PASEO.andar * 0.2);
    andar(c, { x: 0, z: -PASEO.andar }, 1, m);
    expect(Math.hypot(c.vx, c.vz)).toBeCloseTo(PASEO.andar, 1);
    const z = c.z;
    andar(c, { x: 0, z: 0 }, 1, m);
    expect(z - c.z).toBeLessThan(0.25);
    expect(Math.hypot(c.vx, c.vz)).toBeLessThan(0.02);
  });
  it("la cabeza se mueve con los pasos, unos centímetros, y se queda quieta al parar", () => {
    const c = caminante({ x: 0, z: 0 }, 0),
      m = mundo([]);
    let min = Infinity,
      max = -Infinity,
      lado = 0;
    andar(c, { x: 0, z: -PASEO.andar }, 4, m, (p) => {
      const v = vaiven(p);
      min = Math.min(min, v.alto);
      max = Math.max(max, v.alto);
      lado = Math.max(lado, Math.abs(v.lado));
    });
    expect(max - min).toBeGreaterThan(0.015);
    expect(max - min).toBeLessThan(0.05);
    expect(lado).toBeLessThan(0.02);
    // Un paso cada 70 u 80 cm, casi dos por segundo.
    expect(c.pasos / 4).toBeGreaterThan(1.5);
    expect(c.pasos / 4).toBeLessThan(2.2);
    andar(c, { x: 0, z: 0 }, 2.5, m);
    expect(enMovimiento(c)).toBe(false);
    expect(Math.abs(vaiven(c).alto)).toBeLessThan(0.001);
  });
  it("va igual de lejos a 60 que a 15 cuadros por segundo", () => {
    const z = (dt: number) =>
      andar(caminante({ x: 0, z: 0 }, 0), { x: 0, z: -PASEO.andar }, 5, mundo([]), undefined, dt).z;
    expect(z(1 / 15)).toBeCloseTo(z(1 / 60), 0);
  });
});

describe("tocar y empezar", () => {
  it("encuentra el punto del piso que se tocó", () => {
    const d = [0.6, -0.2, -0.2].map((v) => v / Math.hypot(0.6, 0.2, 0.2)) as [
        number,
        number,
        number,
      ],
      t = tocar([0, 1.65, 12], d, mundo([]));
    expect(t?.que).toBe("piso");
    expect(t?.x).toBeCloseTo((1.65 / 0.2) * 0.6, 0);
  });
  it("la pared no es piso, un piso alto sí, y el cielo no es nada", () => {
    expect(tocar([0, 1.65, 12], [0, 0, -1], mundo())?.que).toBe("solido");
    const deck: Solido = { ring: rectangulo(0, 0, 2, 2), y0: 0, y1: 0.8, pisable: true },
      l = Math.hypot(0.5, 1),
      t = tocar([0, 1.65, 2.2], [0, -0.5 / l, -1 / l], mundo([deck]));
    expect(t?.que).toBe("piso");
    expect(t?.y).toBeCloseTo(0.8, 1);
    expect(tocar([0, 1.65, 12], [0, 0.5, -0.86], mundo([]))).toBeNull();
  });
  it("una puerta más cerca que la pared gana, y una más lejos no", () => {
    expect(tocar([0, 1.65, 12], [0, 0, -1], mundo(), [{ id: "p", t: 8.9 }])).toMatchObject({
      que: "abertura",
      id: "p",
    });
    expect(tocar([0, 1.65, 12], [0, 0, -1], mundo(), [{ id: "p", t: 9.5 }])?.que).toBe("solido");
  });
  it("sigue el relieve", () => {
    const t = tocar(
      [0, 1.65, 0],
      [0, 0, -1],
      mundo([], { suelo: (_x, z) => Math.max(0, (-z - 10) * 0.2) }),
    );
    expect(t?.z).toBeCloseTo(-18.25, 0);
  });
  it("una pared en el medio tapa; el muro de la propia abertura, no", () => {
    expect(tapado([0, 1.6, 6], [0, 1.2, -6], mundo())).toBe(true);
    expect(tapado([0, 1.6, 6], [0, 1.2, 2.9], mundo())).toBe(false);
  });
  it("arranca del lado de la cámara, mirando a la casa y con ella entera a la vista", () => {
    const { at, rumbo } = puntoDePartida({ x: 30, z: 40 }, { x: 0, z: 0 }, 5, mundo());
    expect(Math.hypot(at.x, at.z)).toBeCloseTo(16, 3);
    expect(at.x / at.z).toBeCloseTo(0.75, 3);
    const v = haciaElMundo(0, 1, rumbo);
    expect(v.x * at.x + v.z * at.z).toBeCloseTo(-16, 3);
    expect(
      signedDistance(puntoDePartida({ x: 0, z: 0 }, { x: 0, z: 0 }, 5, mundo()).at, casa.ring).d,
    ).toBeGreaterThan(1);
  });
  it("si se la miraba de frente, empieza frente a la entrada; si no, del lado en que se estaba", () => {
    const entrada = { at: { x: 1, z: 3 }, afuera: { x: 0, z: 1 } },
      frente = puntoDePartida({ x: 6, z: 20 }, { x: 0, z: 0 }, 5, mundo(), entrada),
      v = haciaElMundo(0, 1, frente.rumbo),
      l = Math.hypot(1 - frente.at.x, 3 - frente.at.z);
    expect(frente.at.z).toBeGreaterThan(8);
    expect((v.x * (1 - frente.at.x) + v.z * (3 - frente.at.z)) / l).toBeCloseTo(1, 5);
    expect(puntoDePartida({ x: 0, z: -20 }, { x: 0, z: 0 }, 5, mundo(), entrada).at.z).toBeLessThan(
      -8,
    );
  });
});

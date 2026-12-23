import { describe, expect, it } from "vitest";
import { detectRooms, type Point } from "@/config/geometry";
import { FLOOR_STEP, floorBase } from "@/store/useConfigurator";
import { CASAS, afuera, casaCaminable, conDeck } from "@/test/casaCaminable";
import { camino, derecho } from "./caminos";
import { PASEO, caminante, caminar, type Caminante, type MundoPaseo } from "./paseo";
import { CUERPO, indiceDeSolidos, masCercano, rectangulo, type Solido } from "./solidos";

const mundo = (solidos: Solido[]): MundoPaseo => ({
  solidos: indiceDeSolidos(solidos),
  hojas: [],
  troncos: () => [],
  suelo: () => 0,
  limite: 60,
  agua: null,
});
const muro = (x: number, z: number, largo: number, ancho: number): Solido => ({
  ring: rectangulo(x, z, largo / 2, ancho / 2),
  y0: 0,
  y1: 2.6,
});

/** Camina de punta a punta, como en el paseo, y devuelve dónde quedó. */
function recorrer(c: Caminante, ruta: Point[], m: MundoPaseo, max = 60): Caminante {
  let k = 0;
  for (let t = 0; k < ruta.length && t < max; t += 1 / 60) {
    const q = ruta[k]!,
      d = Math.hypot(q.x - c.x, q.z - c.z);
    if (d < (k < ruta.length - 1 ? 0.24 : 0.07)) {
      k++;
      continue;
    }
    const v = Math.min(PASEO.andar, 0.22 + d * 1.9);
    caminar(c, { x: ((q.x - c.x) / d) * v, z: ((q.z - c.z) / d) * v }, 1 / 60, m);
  }
  return c;
}

describe("por dónde ir", () => {
  it("si no hay nada en el medio, va derecho", () => {
    expect(camino({ x: 0, z: 5, y: 0 }, { x: 3, z: -5 }, 0, mundo([]))).toEqual([{ x: 3, z: -5 }]);
    expect(camino({ x: 0, z: 5, y: 0 }, { x: 0.02, z: 5 }, 0, mundo([]))).toBeNull();
  });
  it("rodea una pared sin rozarla", () => {
    const pared = muro(0, 0, 4, 0.15),
      m = mundo([pared]),
      ruta = camino({ x: 0, z: 2, y: 0 }, { x: 0, z: -2 }, 0, m)!;
    expect(ruta.length).toBeGreaterThan(1);
    expect(ruta.at(-1)).toEqual({ x: 0, z: -2 });
    let antes = { x: 0, z: 2, y: 0 };
    for (const p of ruta) {
      expect(derecho(antes, p, m, 0.01)).toBe(0);
      expect(masCercano(p.x, p.z, pared.ring, { d: 0, x: 0, z: 0 }).d).toBeGreaterThan(
        CUERPO.radio - 0.01,
      );
      antes = { ...p, y: 0 };
    }
  });
  it("encuentra la puerta", () => {
    const m = mundo([
        muro(-2.4, 0, 4, 0.15),
        muro(2.4, 0, 4, 0.15),
        muro(-4.4, 0, 0.15, 6),
        muro(4.4, 0, 0.15, 6),
        muro(0, -3, 9, 0.15),
      ]),
      ruta = camino({ x: 3, z: 2, y: 0 }, { x: -3, z: -1.5 }, 0, m)!;
    expect(ruta.at(-1)).toEqual({ x: -3, z: -1.5 });
    expect(ruta.some((p) => Math.abs(p.x) < 0.4 && Math.abs(p.z) < 0.6)).toBe(true);
  });
  it("si no se puede llegar, se acerca lo más posible", () => {
    const m = mundo([
        muro(0, 2, 4.15, 0.15),
        muro(0, -2, 4.15, 0.15),
        muro(-2, 0, 0.15, 4),
        muro(2, 0, 0.15, 4),
      ]),
      ruta = camino({ x: 0, z: 6, y: 0 }, { x: 0, z: 0 }, 0, m)!,
      fin = ruta.at(-1)!;
    expect(Math.hypot(fin.x, fin.z)).toBeLessThan(2.6);
    // Queda del lado de afuera de las paredes.
    expect(Math.max(Math.abs(fin.x), Math.abs(fin.z))).toBeGreaterThan(2.075 + CUERPO.radio - 0.01);
  });
  it("no salta de un borde alto para acortar", () => {
    const deck: Solido = { ring: rectangulo(0, 0, 3, 3), y0: 0, y1: 0.8, pisable: true };
    expect(derecho({ x: 0, z: 0, y: 0.8 }, { x: 0, z: 5 }, mundo([deck]))).toBeNull();
  });
});

describe("dentro de una casa", () => {
  // Una de cada tamaño: los choques de todas las distribuciones se prueban en mundoDePaseo.test.ts.
  const elegidas = ["inicial woodframe", "woodframe longitudinal", "tradicional tr-l-dos-plantas"];
  it.each(CASAS.filter(([n]) => elegidas.includes(n)))(
    "%s: desde afuera se camina hasta el ambiente más alejado de cada planta",
    (_, c) => {
      const { mundo: abierta } = casaCaminable(c),
        m = abierta(1),
        desde = afuera(c);
      for (let f = 0; f < c.floors; f++) {
        const y = floorBase(c) + f * FLOOR_STEP,
          lejos = detectRooms(c.contour, c.walls[f] ?? [])
            .filter((r) => r.area > 1.5)
            .sort(
              (a, b) =>
                Math.hypot(b.center.x - desde.x, b.center.z - desde.z) -
                Math.hypot(a.center.x - desde.x, a.center.z - desde.z),
            )[0]!,
          ruta = camino({ ...desde, y: 0 }, lejos.center, y, m, 60000)!,
          fin = recorrer(caminante(desde, 0), ruta, m);
        expect(Math.hypot(fin.x - ruta.at(-1)!.x, fin.z - ruta.at(-1)!.z)).toBeLessThan(0.12);
        expect(fin.y).toBeCloseTo(y, 2);
      }
    },
    30_000,
  );
  it("con deck, se sube por sus escalones", () => {
    const base = CASAS[0]![1],
      casa = casaCaminable(
        conDeck(base, { steps: true, railFront: true, railLeft: true, railRight: true }),
      ),
      m = casa.mundo(0),
      piso = casa.solidos
        .filter((s) => s.pisable && s.y1 > 0.3 && !s.escalon)
        .sort((a, b) => a.y1 - b.y1)[0]!,
      centro = piso.ring.reduce(
        (a, p) => ({ x: a.x + p.x / piso.ring.length, z: a.z + p.z / piso.ring.length }),
        { x: 0, z: 0 },
      ),
      ruta = camino({ ...afuera(base), y: 0 }, centro, piso.y1, m, 60000)!;
    expect(recorrer(caminante(afuera(base), 0), ruta, m).y).toBeCloseTo(piso.y1, 2);
  }, 30_000);
});

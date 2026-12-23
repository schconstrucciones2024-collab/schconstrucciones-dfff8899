import { describe, expect, it } from "vitest";
import { detectRooms, inside, type Point } from "@/config/geometry";
import { OPENINGS_CATALOG } from "@/config/openingsCatalog";
import { hojas } from "@/lib/aberturas";
import { apoyo, cabe, caminante, caminar, type MundoPaseo } from "@/lib/paseo";
import { CUERPO, frena, indiceDeSolidos, masCercano } from "@/lib/solidos";
import {
  FLOOR_STEP,
  designWalls,
  floorBase,
  resolveWall,
  type HouseConfig,
} from "@/store/useConfigurator";
import {
  CASAS,
  afuera,
  casaCaminable,
  conDeck,
  limitesDe,
  type CasaCaminable,
} from "@/test/casaCaminable";
import { entradaDe } from "./mundoDePaseo";
import { openingParts } from "./openingParts";

/** Todos los lugares a los que se llega caminando desde `desde`, en una grilla de 10 cm. */
function alcanzados(
  m: MundoPaseo,
  desde: Point,
  limites: { x0: number; x1: number; z0: number; z1: number },
) {
  const paso = 0.1,
    vistos = new Map<string, number[]>(),
    out: { x: number; z: number; y: number }[] = [],
    cola = [{ i: Math.round(desde.x / paso), j: Math.round(desde.z / paso), y: 0 }];
  // Solo las hojas cercanas a cada punto: si no, cada paso mira todas las puertas.
  const hojasCerca = indiceDeSolidos(m.hojas),
    en = (x: number, z: number): MundoPaseo => ({ ...m, hojas: hojasCerca(x, z) });
  while (cola.length) {
    const { i, j, y } = cola.pop()!,
      k = `${i}:${j}`,
      ys = vistos.get(k) ?? [];
    if (ys.some((v) => Math.abs(v - y) < 0.05)) continue;
    ys.push(y);
    vistos.set(k, ys);
    out.push({ x: i * paso, z: j * paso, y });
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const x = (i + di) * paso,
        z = (j + dj) * paso;
      if (x < limites.x0 || x > limites.x1 || z < limites.z0 || z > limites.z1) continue;
      const w = en(x, z);
      if (!cabe(x, z, y, w, 0.015)) continue;
      const a = apoyo(x, z, y, w).y;
      if (a !== y && !cabe(x, z, a, w, 0.015)) continue;
      cola.push({ i: i + di, j: j + dj, y: a });
    }
  }
  return out;
}
/** Ambientes de más de 1,5 m² que no se pisaron en ninguna planta. */
function sinPisar(a: CasaCaminable, lugares: { x: number; z: number; y: number }[]) {
  const out: string[] = [];
  for (let f = 0; f < a.c.floors; f++) {
    const y = floorBase(a.c) + f * FLOOR_STEP;
    detectRooms(a.c.contour, a.c.walls[f] ?? []).forEach((r, i) => {
      if (r.area > 1.5 && !lugares.some((p) => Math.abs(p.y - y) < 0.05 && inside(p, r.polygon)))
        out.push(`planta ${f}, ambiente ${i} (${r.area.toFixed(1)} m²)`);
    });
  }
  return out;
}
/** Números al azar, siempre los mismos. */
function azar(semilla: number) {
  let s = semilla;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe("la casa, para quien la recorre a pie", () => {
  it("con todo cerrado no se entra, y con todo abierto se llega a todos los ambientes", () => {
    const fallas: string[] = [];
    for (const [nombre, c] of CASAS) {
      const a = casaCaminable(c),
        lim = limitesDe(c),
        desde = afuera(c),
        cerrado = alcanzados(a.mundo(0), desde, lim).filter((p) => inside(p, c.contour, false));
      if (cerrado.length)
        fallas.push(`${nombre}: se entra con todo cerrado (${cerrado.length} lugares)`);
      const faltan = sinPisar(a, alcanzados(a.mundo(1), desde, lim));
      if (faltan.length) fallas.push(`${nombre}: no se llega a ${faltan.join("; ")}`);
    }
    expect(fallas).toEqual([]);
  }, 120_000);

  it("dando vueltas a los golpes no se atraviesa nada", () => {
    const muestra = [
      ...CASAS.filter((_, i) => i % 9 === 0),
      [
        "con deck y barandas",
        conDeck(CASAS[0]![1], { steps: true, railFront: true, railLeft: true, railRight: true }),
      ] as [string, HouseConfig],
    ];
    for (const [nombre, c] of muestra) {
      const a = casaCaminable(c),
        m = a.mundo(1),
        r = azar(nombre.length * 7919),
        base = floorBase(c),
        salas = detectRooms(c.contour, c.walls[0] ?? []).filter((v) => v.area > 3);
      for (const sala of [null, ...salas]) {
        const p = sala ? sala.center : afuera(c);
        if (!cabe(p.x, p.z, sala ? base : 0, m)) continue;
        const yo = caminante(p, sala ? base : 0);
        for (let k = 0; k < 24; k++) {
          const giro = r() * Math.PI * 2,
            v = 0.8 + r() * 2.5;
          for (let t = 0; t < 0.9; t += 1 / 30) {
            const antes = { x: yo.x, z: yo.z };
            caminar(yo, { x: Math.cos(giro) * v, z: Math.sin(giro) * v }, 1 / 30, m);
            // Ni se mete en nada ni aparece en otro lado.
            if (!yo.trepa) {
              const adentro = [...m.solidos(yo.x, yo.z), ...m.hojas].filter(
                (s) =>
                  frena(s, yo.y) &&
                  !s.huecos?.length &&
                  masCercano(yo.x, yo.z, s.ring, { d: 0, x: 0, z: 0 }).d < CUERPO.radio - 0.02,
              );
              expect(adentro, nombre).toEqual([]);
            }
            expect(Math.hypot(yo.x - antes.x, yo.z - antes.z), nombre).toBeLessThan(0.2);
          }
        }
      }
    }
  }, 60_000);

  it("la baranda del deck no se cruza, y por los escalones se sube", () => {
    const c = conDeck(CASAS[0]![1], {
        steps: true,
        railFront: true,
        railLeft: true,
        railRight: true,
      }),
      a = casaCaminable(c),
      m = a.mundo(0),
      deck = a.solidos.filter(
        (s) => s.pisable && !s.escalon && s.y1 > 0.3 && s.y1 < floorBase(c) - 0.01,
      ),
      arriba = deck[0]!.y1,
      frente = Math.max(...deck.flatMap((s) => s.ring.map((p) => p.z))),
      escalones = a.solidos.filter((s) => s.escalon),
      x0 = Math.min(...escalones.flatMap((s) => s.ring.map((p) => p.x))),
      x1 = Math.max(...escalones.flatMap((s) => s.ring.map((p) => p.x)));
    // Desde el borde de adentro, empujando hacia afuera por cada lugar del frente.
    for (
      let x = Math.min(...deck.flatMap((s) => s.ring.map((p) => p.x))) + 0.4;
      x < Math.max(...deck.flatMap((s) => s.ring.map((p) => p.x))) - 0.4;
      x += 0.35
    ) {
      if (x > x0 - 0.3 && x < x1 + 0.3) continue;
      const yo = caminante({ x, z: frente - 0.6 }, arriba);
      for (let t = 0; t < 2; t += 1 / 30) caminar(yo, { x: 0, z: 1.4 }, 1 / 30, m);
      expect(yo.y).toBeCloseTo(arriba, 5);
      expect(yo.z).toBeLessThan(frente);
    }
    const yo = caminante({ x: (x0 + x1) / 2, z: frente + 2.5 }, 0);
    for (let t = 0; t < 4; t += 1 / 30) caminar(yo, { x: 0, z: -1.2 }, 1 / 30, m);
    expect(yo.y).toBeCloseTo(arriba, 5);
  });

  it("a un deck sin baranda ni escalones se sube igual, y se baja", () => {
    const c = conDeck(CASAS[0]![1], {
        steps: false,
        railFront: false,
        railLeft: false,
        railRight: false,
      }),
      a = casaCaminable(c),
      m = a.mundo(0),
      deck = a.solidos.find(
        (s) => s.pisable && !s.escalon && s.y1 > 0.3 && s.y1 < floorBase(c) - 0.01,
      )!,
      frente = Math.max(...deck.ring.map((p) => p.z)),
      yo = caminante({ x: 0, z: frente + 1.5 }, 0);
    for (let t = 0; t < 4; t += 1 / 30) caminar(yo, { x: 0, z: -1.3 }, 1 / 30, m);
    expect(yo.y).toBeCloseTo(deck.y1, 5);
    for (let t = 0; t < 4; t += 1 / 30) caminar(yo, { x: 0, z: 1.3 }, 1 / 30, m);
    expect(yo.y).toBe(0);
  });
});

describe("puertas y ventanas de la casa", () => {
  it("todas las puertas abren lo suficiente para pasar, y las de la calle, hacia adentro", () => {
    for (const [nombre, c] of CASAS)
      for (const ab of casaCaminable(c).aberturas) {
        if (ab.mecanismo.tipo !== "gira") continue;
        expect(ab.tope, `${nombre} ${ab.id}`).toBeGreaterThan(1.15);
        const o = c.openings.find((v) => v.id === ab.id)!;
        if (o.wall.startsWith("wall-")) continue;
        const n = { x: -Math.sin(ab.giro) * ab.lado, z: Math.cos(ab.giro) * ab.lado };
        expect(
          inside({ x: ab.x + n.x * 0.4, z: ab.z + n.z * 0.4 }, c.contour),
          `${nombre} ${ab.id}`,
        ).toBe(true);
      }
  });
  it("cada abertura queda en su muro, y su hoja cerrada tapa el vano", () => {
    for (const [nombre, c] of CASAS.slice(0, 20)) {
      const { aberturas } = casaCaminable(c);
      expect(aberturas.length).toBe(c.openings.length);
      for (const ab of aberturas) {
        const o = c.openings.find((v) => v.id === ab.id)!,
          w = resolveWall(c, o.wall, o.floor)!,
          largo = Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z),
          t = 0.5 + o.offset / largo;
        expect(ab.x, nombre).toBeCloseTo(w.a.x + (w.b.x - w.a.x) * t, 6);
        expect(ab.z, nombre).toBeCloseTo(w.a.z + (w.b.z - w.a.z) * t, 6);
        const ancho = hojas(ab, 0).flatMap((h) =>
          h.ring.map((p) => (p.x - ab.x) * Math.cos(ab.giro) + (p.z - ab.z) * Math.sin(ab.giro)),
        );
        expect(Math.max(...ancho) - Math.min(...ancho)).toBeGreaterThan(
          OPENINGS_CATALOG[o.type].width - 0.14,
        );
      }
    }
  });
  it("se choca con la misma hoja que se dibuja", () => {
    for (const [, c] of [CASAS[0]!, CASAS[1]!]) {
      for (const ab of casaCaminable(c).aberturas) {
        const o = c.openings.find((v) => v.id === ab.id)!,
          w = designWalls(c, o.floor).find((v) => v.id === o.wall)!,
          interior = w.id.startsWith("wall-"),
          n = { x: -Math.sin(ab.giro), z: Math.cos(ab.giro) },
          afueraEs = interior
            ? 0
            : inside({ x: ab.x + n.x * 0.4, z: ab.z + n.z * 0.4 }, c.contour)
              ? -1
              : 1,
          piezas = openingParts(o.type, {
            thickness: w.thickness,
            exterior: afueraEs as 1 | -1 | 0,
            masonry: c.finish === "clasica" || c.finish === "esencial" ? !interior : false,
          }),
          dibujo = [...piezas.leaf, ...piezas.sash].filter((b) => b.hoja !== undefined),
          choque = hojas(ab, 0).flatMap((h) =>
            h.ring.map((p) => ({
              x: (p.x - ab.x) * Math.cos(ab.giro) + (p.z - ab.z) * Math.sin(ab.giro),
              z: -(p.x - ab.x) * Math.sin(ab.giro) + (p.z - ab.z) * Math.cos(ab.giro),
            })),
          );
        const lim = (v: number[]) => [Math.min(...v), Math.max(...v)] as const,
          dx = lim(dibujo.flatMap((b) => [b.pos[0] - b.size[0] / 2, b.pos[0] + b.size[0] / 2])),
          dz = lim(dibujo.flatMap((b) => [b.pos[2] - b.size[2] / 2, b.pos[2] + b.size[2] / 2])),
          cx = lim(choque.map((p) => p.x)),
          cz = lim(choque.map((p) => p.z));
        for (const [a, b] of [
          [dx, cx],
          [dz, cz],
        ] as const) {
          expect(Math.abs(a[0] - b[0])).toBeLessThan(0.02);
          expect(Math.abs(a[1] - b[1])).toBeLessThan(0.02);
        }
      }
    }
  });
  it("la entrada es la puerta del frente, mirando hacia afuera", () => {
    for (const [nombre, c] of CASAS) {
      const e = entradaDe(c, casaCaminable(c).aberturas);
      expect(e, nombre).not.toBeNull();
      expect(
        inside({ x: e!.at.x + e!.afuera.x * 0.5, z: e!.at.z + e!.afuera.z * 0.5 }, c.contour),
        nombre,
      ).toBe(false);
      expect(
        inside({ x: e!.at.x - e!.afuera.x * 0.5, z: e!.at.z - e!.afuera.z * 0.5 }, c.contour),
        nombre,
      ).toBe(true);
    }
  });
});

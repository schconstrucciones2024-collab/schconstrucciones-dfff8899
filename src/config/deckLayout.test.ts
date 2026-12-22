import { describe, expect, it } from "vitest";
import { DECK_3D } from "./deck";
import { deckLayout, roofLayout, sheetProfile, type DeckBox } from "./deckLayout";
import { deckStepCount } from "./deckGeometry";
import { GEOMETRY } from "./geometry";

const base = { roofed: false, railFront: false, railLeft: false, railRight: false, steps: false };
const extent = (b: DeckBox) => ({
  x: [b.pos[0] - b.size[0] / 2, b.pos[0] + b.size[0] / 2] as const,
  y: [b.pos[1] - b.size[1] / 2, b.pos[1] + b.size[1] / 2] as const,
  z: [b.pos[2] - b.size[2] / 2, b.pos[2] + b.size[2] / 2] as const,
});
const EPS = 1e-6;

describe("deck 3D: piezas", () => {
  for (const topY of [0.24, 0.5, 0.79, 0.99]) {
    it(`con la cara superior a ${topY} m, las tablas llegan justo a esa altura y nada queda bajo el suelo`, () => {
      const L = deckLayout(
        { width: 4, depth: 3, ...base, roofed: true, railFront: true, steps: true },
        topY,
      );
      const tops = L.boards.map((b) => extent(b).y[1]);
      expect(Math.max(...tops)).toBeCloseTo(topY, 6);
      expect(Math.min(...tops)).toBeCloseTo(topY, 6);
      for (const b of [...L.boards, ...L.frame, ...L.piles, ...L.steps, ...L.rails])
        expect(extent(b).y[0]).toBeGreaterThanOrEqual(-EPS);
      // Nada de la estructura sobresale por arriba de las tablas.
      for (const b of [...L.frame, ...L.piles])
        expect(extent(b).y[1]).toBeLessThanOrEqual(topY + EPS);
    });
  }

  it("las tablas cubren el frente y la profundidad sin salirse, y no entran en el muro", () => {
    for (const [W, D] of [
      [4, 3],
      [8, 3],
      [1, 1],
      [6.5, 2.4],
    ] as const) {
      const L = deckLayout({ width: W, depth: D, ...base }, 0.79);
      const xs = L.boards.flatMap((b) => [extent(b).x[0], extent(b).x[1]]),
        zs = L.boards.flatMap((b) => [extent(b).z[0], extent(b).z[1]]);
      expect(Math.min(...xs)).toBeCloseTo(-W / 2, 2);
      expect(Math.max(...xs)).toBeCloseTo(W / 2, 2);
      expect(Math.min(...zs)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...zs)).toBeCloseTo(D, 3);
    }
  });

  it("las maderas del comercio no pasan de 3,30 m: se empalman", () => {
    const L = deckLayout({ width: 8, depth: 3, ...base }, 0.79);
    for (const b of [...L.boards, ...L.frame])
      expect(Math.max(...b.size)).toBeLessThanOrEqual(DECK_3D.largoMadera + EPS);
  });

  it("sin barandas, sin escalones y sin techo no hay esas piezas; el techo solo aparece si está activado", () => {
    const L = deckLayout({ width: 4, depth: 3, ...base }, 0.79);
    expect(L.rails).toHaveLength(0);
    expect(L.steps).toHaveLength(0);
    expect(L.roof).toBeNull();
    expect(deckLayout({ width: 4, depth: 3, ...base, roofed: true }, 0.79).roof).not.toBeNull();
  });

  it("las barandas van solo en los lados elegidos y nunca del lado de la casa", () => {
    const only = (k: "railFront" | "railLeft" | "railRight") =>
      deckLayout({ width: 6, depth: 3, ...base, [k]: true }, 0.79).rails;
    for (const b of only("railFront")) expect(extent(b).z[0]).toBeGreaterThan(2.5);
    for (const b of only("railLeft")) expect(extent(b).x[1]).toBeLessThan(-6 / 2 + 0.2);
    for (const b of only("railRight")) expect(extent(b).x[0]).toBeGreaterThan(6 / 2 - 0.2);
    for (const k of ["railFront", "railLeft", "railRight"] as const) {
      for (const b of only(k)) expect(extent(b).z[0]).toBeGreaterThanOrEqual(0.01 - EPS);
    }
    // Altura de baranda: 1 m sobre las tablas.
    const top = Math.max(...only("railFront").map((b) => extent(b).y[1]));
    expect(top).toBeCloseTo(0.79 + DECK_3D.barandaAltura, 6);
  });

  it("la baranda del frente deja libre el paso de los escalones", () => {
    const L = deckLayout({ width: 6, depth: 3, ...base, railFront: true, steps: true }, 0.79);
    const L2 = deckLayout({ width: 6, depth: 3, ...base, railFront: true }, 0.79);
    for (const b of L.rails) {
      const [a, c] = extent(b).x;
      // Queda libre el ancho de los escalones (hasta el eje de los postes que los flanquean).
      expect(a >= DECK_3D.escalonAncho / 2 - 0.05 || c <= -DECK_3D.escalonAncho / 2 + 0.05).toBe(
        true,
      );
    }
    expect(L.rails.length).toBeGreaterThan(0);
    expect(L2.rails.length).toBeGreaterThan(0);
  });

  it("los escalones bajan del deck al suelo con alzada de a lo sumo 18 cm", () => {
    for (const topY of [0.24, 0.79, 0.99]) {
      const L = deckLayout({ width: 4, depth: 3, ...base, steps: true }, topY),
        n = deckStepCount(topY);
      expect(topY / n).toBeLessThanOrEqual(DECK_3D.escalonAlzada + EPS);
      const treads = L.steps.filter((b) => b.size[1] === 0.04);
      expect(treads).toHaveLength(n - 1);
      expect(Math.max(...treads.map((b) => extent(b).y[1]))).toBeCloseTo(topY - topY / n, 6);
      expect(Math.min(...treads.map((b) => extent(b).y[1]))).toBeCloseTo(topY / n, 6);
      for (const b of treads) expect(extent(b).z[0]).toBeGreaterThanOrEqual(3 - EPS);
    }
  });

  it("un deck bajo (sobre platea) no tiene vigas ni pilotes: apoya en soleras", () => {
    const L = deckLayout({ width: 4, depth: 3, ...base }, 0.24);
    expect(L.piles.every((b) => b.size[1] < 0.1)).toBe(true);
    expect(L.frame.every((b) => b.size[1] <= DECK_3D.tiranteAlto + EPS)).toBe(true);
  });

  it("un deck alto lleva pilotes cada 1,65 m como máximo", () => {
    const L = deckLayout({ width: 8, depth: 3, ...base }, 0.99);
    const line = L.piles
      .filter((b) => Math.abs(b.pos[2] - L.piles[0]!.pos[2]) < 1e-6)
      .map((b) => b.pos[0])
      .sort((a, b) => a - b);
    for (let i = 1; i < line.length; i++)
      expect(line[i]! - line[i - 1]!).toBeLessThanOrEqual(DECK_3D.pilotesCada + EPS);
  });
});

describe("deck 3D: medidas libres", () => {
  it("los escalones quedan enfrente de la puerta, sin salirse del deck, y la baranda del frente los deja pasar", () => {
    for (const [W, doorX] of [
      [8, 0],
      [8, 2.5],
      [8, -3],
      [3, 2],
      [1, 0],
    ] as const) {
      const L = deckLayout(
        { width: W, depth: 3, ...base, steps: true, railFront: true },
        0.79,
        doorX,
      );
      expect(L.steps.length).toBeGreaterThan(0);
      for (const b of L.steps) {
        expect(extent(b).x[0], `W=${W}`).toBeGreaterThanOrEqual(-W / 2 - EPS);
        expect(extent(b).x[1], `W=${W}`).toBeLessThanOrEqual(W / 2 + EPS);
      }
      const treads = L.steps.filter((b) => b.size[1] === 0.04),
        xs = treads.map((b) => b.pos[0]);
      // Si el ancho del deck lo permite, los escalones quedan justo frente a la puerta.
      const expected = Math.max(-(W - 1.2) / 2, Math.min((W - 1.2) / 2, doorX));
      if (W >= 1.8) expect(xs[0]).toBeCloseTo(expected, 6);
    }
  });

  it("un deck muy grande (100 × 50 m, techado y con barandas) se calcula sin pasarse de las maderas de 3,30 m", () => {
    const L = deckLayout(
      {
        width: 100,
        depth: 50,
        roofed: true,
        railFront: true,
        railLeft: true,
        railRight: true,
        steps: true,
      },
      0.99,
      0,
    );
    const total =
      L.boards.length +
      L.frame.length +
      L.piles.length +
      L.rails.length +
      L.steps.length +
      (L.roof ? L.roof.posts.length + L.roof.planeBoxes.length : 0);
    expect(total).toBeLessThan(80000);
    for (const b of [...L.boards, ...L.frame, ...(L.roof?.planeBoxes ?? [])])
      expect(
        Math.max(...b.size),
        "ninguna madera pasa de 3,30 m + el pie de la junta",
      ).toBeLessThanOrEqual(DECK_3D.largoMadera + 0.1);
    for (const b of L.rails)
      expect(Math.max(...b.size)).toBeLessThanOrEqual(DECK_3D.barandaCada + 0.2);
  });

  it("un techo muy profundo NO lleva postes a mitad del deck: solo los de la línea del frente", () => {
    const shallow = roofLayout(4, 3, 0.79),
      deep = roofLayout(4, 10, 0.79),
      wide = roofLayout(14, 12, 0.79);
    const rows = (r: typeof shallow) =>
      new Set(r.posts.map((p) => Math.round(p.pos[2] * 100))).size;
    expect(rows(shallow)).toBe(1);
    expect(rows(deep)).toBe(1);
    expect(rows(wide)).toBe(1);
  });
});

describe("deck 3D: techo", () => {
  it("cae hacia afuera: libre 2,65 m en el borde exterior y más alto contra la casa", () => {
    const R = roofLayout(4, 3, 0.79);
    expect(R.plane.origin[1]).toBeCloseTo(0.79 + DECK_3D.techoAlturaExterior, 6);
    expect(R.plane.angle).toBeGreaterThan(0);
    const inner = R.plane.origin[1] + Math.sin(R.plane.angle) * R.plane.length;
    expect(inner - 0.79).toBeLessThanOrEqual(DECK_3D.techoAlturaMax + 0.01);
    // La puerta de entrada (2,10 m, con el umbral 6 cm más arriba que el deck) pasa por debajo de las vigas contra la casa.
    expect(inner - 0.79).toBeGreaterThan(2.1 + 0.06);
  });

  it("apoyado contra el muro, el techo del deck queda por debajo del tope del muro de la casa (y del alero), en las dos líneas", () => {
    // Deck a 0,79 m sobre el suelo con la casa a 0,85 m: es el caso de la planta baja sobre pilotes.
    const floorBase = 0.85,
      wallTop = floorBase + GEOMETRY.topWallHeight;
    for (const D of [1, 2, 3, 4, 6, 10, 20])
      for (const line of ["esencial", "premium"] as const) {
        const R = roofLayout(6, D, 0.79, null, line);
        const underside = R.plane.origin[1] + Math.sin(R.plane.angle) * R.plane.length,
          stack = Math.max(...R.planeBoxes.map((b) => b.pos[1] + b.size[1] / 2)),
          top = underside + stack + 0.03; // + el nervio de la chapa
        expect(top, `D=${D} ${line}`).toBeLessThanOrEqual(wallTop - 0.03);
      }
  });

  it("el techo del deck pasa por encima de la campana del parrillero (2,55 m) en todo el frente", () => {
    expect(DECK_3D.techoAlturaExterior).toBeGreaterThanOrEqual(2.55 + 0.1);
  });

  it("lleva postes dobles en las esquinas exteriores y ninguno enfrente de la puerta", () => {
    for (const [W, doorX] of [
      [4, 0],
      [6, 0],
      [8, 0],
      [8, 1.2],
      [5, -0.6],
    ] as const) {
      const R = roofLayout(W, 3, 0.79, doorX);
      const xs = [...new Set(R.posts.map((p) => Math.round(p.pos[0] * 1000) / 1000))];
      const corner = W / 2 - 0.1;
      expect(R.posts.some((p) => Math.abs(Math.abs(p.pos[0]) - corner) < 0.1)).toBe(true);
      expect(R.posts.length % 2).toBe(0); // son dobles
      for (const p of R.posts) {
        const interior = Math.abs(Math.abs(p.pos[0]) - corner) > 0.1;
        if (interior) expect(Math.abs(p.pos[0] - doorX), `W=${W}`).toBeGreaterThanOrEqual(0.7);
      }
      expect(xs.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("todos los postes están sobre la línea del frente: al agrandar el ancho o la profundidad no aparece ninguno a mitad del deck", () => {
    for (const W of [2, 4, 6, 9, 14, 20])
      for (const D of [2, 3, 4, 6, 10])
        for (const line of ["esencial", "premium"] as const) {
          const R = roofLayout(W, D, 0.79, null, line);
          const zs = new Set(R.posts.map((p) => Math.round(p.pos[2] * 1000)));
          expect(zs.size, `W=${W} D=${D} ${line}`).toBe(1);
          // Esquinas incluidas, y ninguna distancia entre postes pasa de 3,30 m (+ el corrimiento por la puerta).
          const px = [...new Set(R.posts.map((p) => Math.round(p.pos[0] * 1000) / 1000))].sort((a, b) => a - b);
          expect(Math.abs(px[0]! + (W / 2 - 0.1)), `W=${W} D=${D} ${line}`).toBeLessThan(0.1);
          expect(Math.abs(px[px.length - 1]! - (W / 2 - 0.1)), `W=${W} D=${D} ${line}`).toBeLessThan(0.1);
        }
  });

  it("al agrandar la profundidad del deck no cambia la cantidad de postes", () => {
    const count = (D: number) => deckLayout({ width: 6, depth: D, ...base, roofed: true, line: "premium" }, 0.79, 0).roof!.posts.length;
    expect(count(3)).toBe(count(6));
    expect(count(6)).toBe(count(12));
  });

  it("la chapa es trapezoidal: paso de 10 cm y nervio de 3 cm", () => {
    const p = sheetProfile(4);
    expect(Math.max(...p.map(([, h]) => h))).toBeCloseTo(0.03, 6);
    expect(Math.min(...p.map(([, h]) => h))).toBe(0);
    const tops = p.filter(([, h]) => h > 0.02),
      starts = tops.filter((_, i) => i % 2 === 0).map(([x]) => x);
    expect(starts[1]! - starts[0]!).toBeCloseTo(0.1, 6);
  });
});

describe("deck 3D: las dos líneas (misma estructura, distinta calidad)", () => {
  const cfg = { width: 6, depth: 3, ...base, roofed: true, railFront: true, railLeft: true, railRight: true };
  const E = deckLayout({ ...cfg, line: "esencial" }, 0.79, 0);
  const P = deckLayout({ ...cfg, line: "premium" }, 0.79, 0);
  const all = (L: typeof E) => [...L.boards, ...L.frame, ...L.piles, ...L.steps, ...L.rails, ...L.fascia, ...L.screws];

  it("sin indicar la línea se dibuja la Esencial, igual que siempre", () => {
    const D = deckLayout(cfg, 0.79, 0);
    expect(D.line).toBe("esencial");
    expect(D.boards).toEqual(E.boards);
    expect(D.frame).toEqual(E.frame);
    expect(D.roof?.posts).toEqual(E.roof?.posts);
  });

  it("la estructura es la misma: tablas, pilotes y plano del techo coinciden", () => {
    expect(P.boards).toHaveLength(E.boards.length);
    expect(P.boards.map((b) => b.pos)).toEqual(E.boards.map((b) => b.pos));
    expect(P.piles).toEqual(E.piles);
    expect(P.roof!.plane).toEqual(E.roof!.plane);
    expect(P.roof!.sheet.width).toBe(E.roof!.sheet.width);
    // Los mismos ejes de columnas: la Esencial usa postes dobles y la Premium una columna por eje.
    expect(E.roof!.posts.length).toBe(P.roof!.posts.length * 2);
    // La baranda mide 1 m sobre las tablas en las dos.
    for (const L of [E, P]) {
      const top = Math.max(...L.rails.map((b) => extent(b).y[1]));
      expect(top).toBeCloseTo(0.79 + DECK_3D.barandaAltura, 6);
    }
  });

  it("Esencial: madera al natural, tornillos a la vista, canto recto y sin zócalo, canaletas ni herrajes", () => {
    expect(E.screws.length).toBeGreaterThan(100);
    expect(E.boards.every((b) => b.bevel === undefined)).toBe(true);
    expect(E.fascia).toHaveLength(0);
    expect(E.roof!.hardware).toHaveLength(0);
    expect(E.roof!.trim).toHaveLength(0);
    expect(E.roof!.planeTrim).toHaveLength(0);
    // Dos travesaños por tramo y no un listonado.
    expect(E.rails.filter((b) => b.size[1] === DECK_3D.barandaTravesaño[1])).not.toHaveLength(0);
  });

  it("Premium: cantos trabajados, zócalo, tirantes más densos y sobredimensionados, sin tornillos a la vista", () => {
    expect(P.boards.every((b) => (b.bevel ?? 0) > 0)).toBe(true);
    expect(P.screws).toHaveLength(0);
    expect(P.fascia.length).toBeGreaterThan(0);
    const joists = (L: typeof E) => L.frame.filter((b) => b.size[2] > 1 && b.size[0] < 0.1);
    expect(joists(P).length).toBeGreaterThan(joists(E).length);
    expect(Math.min(...joists(P).map((b) => b.size[0]))).toBeGreaterThan(
      Math.min(...joists(E).map((b) => b.size[0])),
    );
    // El zócalo tapa el canto de las tablas y de los tirantes: del nivel de las tablas hacia abajo.
    for (const b of P.fascia) expect(extent(b).y[1]).toBeCloseTo(0.79, 6);
  });

  it("Premium: la baranda lleva un listonado horizontal denso (hueco libre menor a 10 cm) y un pasamanos biselado", () => {
    const slats = P.rails.filter((b) => b.size[1] === 0.04 && b.size[2] === 0.03 && b.pos[2] > 2.5);
    expect(slats.length).toBeGreaterThan(E.rails.length / 3);
    const ys = [...new Set(slats.map((b) => Math.round(b.pos[1] * 1e4) / 1e4))].sort((a, b) => a - b);
    expect(ys.length).toBeGreaterThanOrEqual(8);
    for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]! - 0.04).toBeLessThan(0.1);
    expect(P.rails.some((b) => (b.bevel ?? 0) >= 0.008 && b.size[1] === 0.05)).toBe(true);
    expect(P.rails.length).toBeGreaterThan(E.rails.length);
  });

  it("Premium: columnas únicas de mayor escuadría, babetas, canaleta y UNA sola bajada de agua; sin piezas de metal en los postes", () => {
    const r = P.roof!;
    const ecol = E.roof!.posts[0]!.size,
      pcol = r.posts[0]!.size;
    expect(pcol[0]).toBeGreaterThan(ecol[0] * 1.5);
    expect(pcol[2]).toBeGreaterThanOrEqual(ecol[2]);
    // Sin herrajes de metal: ni placas en la base de los postes ni chapas de unión.
    expect(r.hardware).toHaveLength(0);
    expect(E.roof!.hardware).toHaveLength(0);
    expect(r.planeTrim.length).toBeGreaterThanOrEqual(2);
    // Canaleta al ancho de la chapa y una sola bajada que llega al suelo.
    const gutter = r.trim.find((b) => b.size[0] > 1)!;
    expect(gutter.size[0]).toBeCloseTo(r.sheet.width, 6);
    const downs = r.trim.filter((b) => b.size[0] === 0.07);
    expect(downs).toHaveLength(1);
    for (const d of downs) {
      expect(extent(d).y[0]).toBeCloseTo(0, 6);
      expect(extent(d).y[1]).toBeLessThanOrEqual(extent(gutter).y[1] + EPS);
    }
    // La canaleta queda al frente del techo, más allá del deck.
    expect(gutter.pos[2]).toBeGreaterThan(cfg.depth);
  });

  it("el desagüe baja en la esquina elegida: izquierda o derecha, sea cual sea el ancho", () => {
    for (const W of [3, 4, 9, 14]) {
      const down = (downspout: "izquierda" | "derecha") =>
        deckLayout({ ...cfg, width: W, roofed: true, line: "premium", downspout }, 0.79, 0).roof!.trim.filter((b) => b.size[0] === 0.07);
      const L = down("izquierda"),
        R = down("derecha");
      expect(L, `W=${W}`).toHaveLength(1);
      expect(R, `W=${W}`).toHaveLength(1);
      expect(L[0]!.pos[0], `W=${W}`).toBeCloseTo(-(W / 2 - 0.1), 6);
      expect(R[0]!.pos[0], `W=${W}`).toBeCloseTo(W / 2 - 0.1, 6);
    }
    // Sin elegir, queda a la derecha; la Esencial no lleva canaleta ni bajada.
    const def = deckLayout({ ...cfg, roofed: true, line: "premium" }, 0.79, 0).roof!.trim.filter((b) => b.size[0] === 0.07);
    expect(def[0]!.pos[0]).toBeGreaterThan(0);
    expect(deckLayout({ ...cfg, roofed: true, line: "esencial" }, 0.79, 0).roof!.trim).toHaveLength(0);
  });

  it("la bajada de agua no cae sobre los escalones: pasa al lado más cercano libre del deck", () => {
    for (const [W, doorX] of [[6, 2.5], [6, -2.5], [8, 0], [10, 1], [2.4, 0]] as const)
      for (const downspout of ["izquierda", "derecha"] as const) {
        const L = deckLayout({ ...cfg, width: W, steps: true, line: "premium", downspout }, 0.79, doorX);
        const ancho = Math.min(1.2, Math.max(0.6, W - 0.2)),
          xEsc = Math.max(-(W - ancho) / 2, Math.min((W - ancho) / 2, doorX));
        const downs = L.roof!.trim.filter((b) => b.size[0] === 0.07);
        expect(downs.length, `W=${W} puerta ${doorX}`).toBe(1);
        expect(Math.abs(downs[0]!.pos[0] - xEsc), `W=${W} puerta ${doorX} ${downspout}`).toBeGreaterThanOrEqual(ancho / 2 + 0.1 - 1e-6);
      }
  });

  it("en las dos líneas nada queda bajo el suelo ni pasa de 3,30 m de madera", () => {
    for (const L of [E, P]) {
      for (const b of [...all(L), ...(L.roof?.hardware ?? []), ...(L.roof?.trim ?? [])])
        expect(extent(b).y[0]).toBeGreaterThanOrEqual(-EPS);
      for (const b of [...L.boards, ...L.frame, ...L.fascia, ...(L.roof?.planeBoxes ?? [])])
        expect(Math.max(...b.size)).toBeLessThanOrEqual(DECK_3D.largoMadera + 0.1);
    }
  });

  it("un deck de 100 × 50 m en Premium se calcula liviano: sin bisel en las tablas y menos de 80.000 piezas", () => {
    const L = deckLayout(
      { width: 100, depth: 50, ...base, roofed: true, railFront: true, railLeft: true, railRight: true, steps: true, line: "premium" },
      0.99,
      0,
    );
    const total =
      all(L).length + (L.roof ? L.roof.posts.length + L.roof.planeBoxes.length + L.roof.hardware.length + L.roof.trim.length : 0);
    expect(total).toBeLessThan(80000);
    expect(L.boards.every((b) => b.bevel === undefined)).toBe(true);
  });

  it("un deck de 100 × 50 m en Esencial no dibuja tornillos (serían miles)", () => {
    const L = deckLayout({ width: 100, depth: 50, ...base, line: "esencial" }, 0.99, 0);
    expect(L.screws).toHaveLength(0);
  });

  it("la chapa acanalada tiene onda de 7,6 cm y 1,8 cm de altura", () => {
    const p = sheetProfile(4, 0.076, 0.018, "acanalada");
    expect(Math.max(...p.map(([, h]) => h))).toBeCloseTo(0.018, 6);
    expect(Math.min(...p.map(([, h]) => h))).toBeCloseTo(0, 9);
    const crests = p.filter(([, h]) => h > 0.0179).map(([x]) => x);
    expect(crests[1]! - crests[0]!).toBeCloseTo(0.076, 6);
  });
});

describe("deck 3D: el parrillero le muerde una esquina", () => {
  // Huella pegada al lateral izquierdo, más honda que el deck: se come 90 cm del frente.
  const obstacle = {
      footprint: { x0: -5, x1: -2.1, z0: -0.2, z1: 3.4 },
      chimney: { x0: -4, x1: -3, z0: 0, z1: 1 },
      chimneyTop: 3.6,
      hood: { x0: -4.6, x1: -2.6, z0: 0, z1: 1 },
      hoodTop: 2.5,
    },
    deck = { ...base, width: 6, depth: 3, steps: true, line: "premium" as const },
    /** Tramos (en x) que cubren las tablas finas del frente: el zócalo y las alzadas. */
    frente = (L: ReturnType<typeof deckLayout>) =>
      [...L.fascia, ...L.steps]
        .filter((b) => b.size[2] < 0.03 && Math.abs(b.pos[2] - 3.01) < 1e-3)
        .map((b) => extent(b).x)
        .sort((a, b) => a[0] - b[0]);

  it("el zócalo del frente se corta contra la mampostería y sigue entero hasta la otra punta, sin dejar tirantes a la vista", () => {
    const tramos = frente(deckLayout(deck, 0.79, 1.2, obstacle));
    expect(tramos[0]![0]).toBeCloseTo(-2.1 + 0.03, 6);
    expect(tramos[tramos.length - 1]![1]).toBeCloseTo(3.02, 2);
    for (let i = 1; i < tramos.length; i++)
      expect(tramos[i]![0] - tramos[i - 1]![1]).toBeLessThan(0.01);
  });

  it("detrás de los escalones, la primera alzada cierra el frente en las dos líneas", () => {
    for (const line of ["esencial", "premium"] as const) {
      const L = deckLayout({ ...deck, line }, 0.79, 0),
        arriba = L.steps.find((b) => Math.abs(extent(b).y[1] - 0.79) < 1e-6);
      expect(arriba, line).toBeDefined();
      // apoya justo sobre la cara de arriba del primer escalón
      const pisada = Math.max(...L.steps.filter((b) => b !== arriba).map((b) => extent(b).y[1]));
      expect(extent(arriba!).y[0]).toBeCloseTo(pisada, 6);
    }
  });
});

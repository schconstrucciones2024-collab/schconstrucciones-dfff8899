import {
  FIXTURE_SIZES,
  GEOMETRY,
  detectRooms,
  distance,
  exteriorStairPose,
  inside,
  offsetContour,
  stairGeometry,
  unionHoles,
  type Point,
  type Segment,
  type Stair,
} from "@/config/geometry";
import { cutBoxes, type DeckObstacle } from "@/config/deckCutout";
import { DECK_3D, type DeckConfig } from "@/config/deck";
import { DECK_WALL, deckTopY, type DeckPlacement } from "@/config/deckGeometry";
import { deckLayout, type DeckBox } from "@/config/deckLayout";
import { barandaDelHueco } from "@/config/huecoEscalera";
import { OPENINGS_CATALOG } from "@/config/openingsCatalog";
import { systemOf } from "@/config/systems";
import { hojas, type Abertura } from "@/lib/aberturas";
import { CUERPO, adentro, frena, masCercano, rectangulo, type Solido } from "@/lib/solidos";
import { toWorld } from "@/lib/vegetation";
import {
  FLOOR_STEP,
  designWalls,
  floorBase,
  resolveWall,
  type HouseConfig,
  type Opening,
} from "@/store/useConfigurator";
import { openingMotion } from "./openingParts";
import { exteriorSolidHeight, interiorSide } from "./wallSolid";

/**
 * La casa como la siente quien la recorre a pie: cada pared con sus vanos, los pisos, escaleras, barandas, muebles, el deck y el
 * parrillero, como cuerpos contra los que se choca o sobre los que se pisa. Sale del mismo diseño que dibuja el visor, así que se
 * choca justo con lo que se ve. Primero todo en el marco de la casa; al final, al mundo.
 */

/** Alto de las barandas de escalera y de hueco (m), con el pasamanos. */
const BARANDA = 1.03,
  /** Lo que ocupa una baranda a lo ancho (m). */
  ANCHO_BARANDA = 0.06,
  LOSA = GEOMETRY.slabThickness;

type Marco = { x: number; z: number; giro: number };
/** Pasa un punto de una pieza puesta y girada a la planta de la casa. */
const poner = (m: Marco, x: number, z: number): Point => {
  const c = Math.cos(m.giro),
    s = Math.sin(m.giro);
  return { x: m.x + x * c - z * s, z: m.z + x * s + z * c };
};
/** Un bloque de una pieza: centro y medidas en su marco. */
const bloque = (
  m: Marco,
  x: number,
  z: number,
  largo: number,
  ancho: number,
  y0: number,
  y1: number,
  extra: Partial<Solido> = {},
  giro = 0,
): Solido => {
  const p = poner(m, x, z);
  return { ring: rectangulo(p.x, p.z, largo / 2, ancho / 2, m.giro + giro), y0, y1, ...extra };
};

/** Centro, dirección y largo de un muro; `giro` lleva x a lo largo del muro y z a su costado, como en el dibujo. */
function marcoDeMuro(w: Segment): Marco & { largo: number } {
  return {
    x: (w.a.x + w.b.x) / 2,
    z: (w.a.z + w.b.z) / 2,
    giro: Math.atan2(w.b.z - w.a.z, w.b.x - w.a.x),
    largo: distance(w.a, w.b),
  };
}

function muros(c: HouseConfig, floor: number, base: number): Solido[] {
  return designWalls(c, floor).flatMap((w) => {
    const m = marcoDeMuro(w),
      interior = w.id.startsWith("wall-"),
      alto =
        base + (interior ? w.height : exteriorSolidHeight(w.height, floor, c.floors, FLOOR_STEP)),
      // Los exteriores llegan a la esquina y, abajo, tapan el canto del piso.
      punta = m.largo / 2 + (interior ? 0 : w.thickness / 2),
      pie = interior || floor > 0 ? base : base - LOSA,
      vanos = c.openings
        .filter((o) => o.floor === floor && resolveWall(c, o.wall, o.floor)?.id === w.id)
        .map((o) => ({ ...OPENINGS_CATALOG[o.type], x: o.offset }))
        .sort((a, b) => a.x - b.x),
      out: Solido[] = [];
    let desde = -punta;
    const tramo = (x0: number, x1: number, y0: number, y1: number) => {
      if (x1 - x0 > 1e-3 && y1 - y0 > 1e-3)
        out.push(bloque(m, (x0 + x1) / 2, 0, x1 - x0, w.thickness, y0, y1));
    };
    for (const v of vanos) {
      const x0 = v.x - v.width / 2,
        x1 = v.x + v.width / 2;
      tramo(desde, x0, pie, alto);
      if (v.sill > 0) tramo(x0, x1, pie, base + v.sill);
      tramo(x0, x1, base + v.sill + v.height, alto);
      desde = Math.max(desde, x1);
    }
    tramo(desde, punta, pie, alto);
    return out;
  });
}

/** Escalones, descanso, columna y barandas de una escalera. `m`: dónde está y cuánto gira; `y`: piso desde el que arranca. */
function escalera(s: Stair, m: Marco, y: number, alto: number): Solido[] {
  const g = stairGeometry(s, alto),
    out: Solido[] = [],
    caracol = s.type === "caracol",
    hueco = (arriba: number) => (s.closed ? y : arriba - 0.22);
  for (const t of g.steps) {
    const arriba = y + t.y;
    out.push(
      bloque(
        m,
        t.x,
        t.z,
        t.width,
        t.depth,
        hueco(arriba),
        arriba,
        { pisable: true, escalon: true },
        t.rotation,
      ),
    );
    if (!s.rail) continue;
    const c = Math.cos(t.rotation),
      n = Math.sin(t.rotation),
      // En la caracol va por el borde de afuera; en las derechas, a los dos lados.
      lados = caracol
        ? [t.width / 2 - 0.02]
        : [-(s.width / 2 - ANCHO_BARANDA / 2), s.width / 2 - ANCHO_BARANDA / 2];
    for (const l of lados)
      out.push(
        bloque(
          m,
          t.x + l * c,
          t.z + l * n,
          ANCHO_BARANDA,
          t.depth,
          arriba - g.rise,
          arriba + BARANDA,
          {},
          t.rotation,
        ),
      );
  }
  if (caracol) {
    out.push(bloque(m, 0, 0, 0.12, 0.12, y, y + g.count * g.rise + 1));
    return out;
  }
  if (s.type !== "recta") {
    const lado = s.reverse ? -1 : 1,
      u = s.type === "U",
      w = u ? s.width * 2 : s.width,
      cx = lado * (u ? s.width / 2 : 0),
      cz = lado * (g.first * g.tread + s.width / 2),
      arriba = y + g.first * g.rise;
    out.push(
      bloque(m, cx, cz, w, s.width, hueco(arriba), arriba, { pisable: true, escalon: true }),
    );
    if (s.rail) {
      const e = ANCHO_BARANDA / 2,
        x0 = -s.width / 2 + e,
        z0 = g.first * g.tread,
        z1 = z0 + s.width - e,
        borde: Point[] = u
          ? [
              { x: x0, z: z0 },
              { x: x0, z: z1 },
              { x: 1.5 * s.width - e, z: z1 },
              { x: 1.5 * s.width - e, z: z0 },
            ]
          : [
              { x: x0, z: z0 },
              { x: x0, z: z1 },
              { x: s.width / 2, z: z1 },
            ];
      out.push(
        ...barandas(
          borde.map((p) => ({ x: lado * p.x, z: lado * p.z })),
          m,
          arriba,
        ),
      );
    }
  }
  return out;
}
/** Barandas seguidas entre los puntos de un recorrido. */
function barandas(puntos: Point[], m: Marco, y: number): Solido[] {
  return puntos.slice(1).map((b, i) => {
    const a = puntos[i]!,
      largo = distance(a, b);
    return bloque(
      m,
      (a.x + b.x) / 2,
      (a.z + b.z) / 2,
      largo + ANCHO_BARANDA,
      ANCHO_BARANDA,
      y,
      y + BARANDA,
      {},
      Math.atan2(b.z - a.z, b.x - a.x),
    );
  });
}

function muebles(c: HouseConfig, floor: number, y: number): Solido[] {
  const out: Solido[] = [];
  for (const v of c.counters) {
    if (v.floor !== floor) continue;
    const m = { x: v.x, z: v.z, giro: v.rotation };
    out.push(bloque(m, 0, 0, v.length + 0.03, v.depth + 0.03, y, y + v.height));
    if (v.shape === "L") {
      const largo = v.length * 0.65;
      out.push(
        bloque(
          m,
          -v.length / 2 + v.depth / 2,
          v.depth / 2 + largo / 2,
          v.depth + 0.03,
          largo + 0.03,
          y,
          y + v.height,
        ),
      );
    }
  }
  for (const v of c.fixtures) {
    if (v.floor !== floor) continue;
    const m = { x: v.x, z: v.z, giro: v.rotation },
      { width: w, depth: d } = FIXTURE_SIZES[v.kind];
    if (v.kind === "ducha") {
      // El plato se pisa; frenan los dos vidrios fijos, y se entra por la mitad del frente que queda abierta.
      out.push(
        bloque(m, 0, 0, w, d, y, y + 0.06, { pisable: true }),
        bloque(m, w / 2 - 0.02, 0, 0.03, d, y, y + 2.01),
        bloque(m, w / 2 - 0.22, d / 2 - 0.02, 0.44, 0.03, y, y + 2.01),
      );
    } else if (v.kind === "cama") {
      out.push(
        bloque(m, 0, 0, w + 0.1, d + 0.13, y, y + 0.55),
        bloque(m, 0, -d / 2 - 0.035, w + 0.1, 0.06, y, y + 0.96),
      );
    } else out.push(bloque(m, 0, 0, w, d, y, y + 0.8));
  }
  return out;
}

export type DeckEnPlanta = {
  deck: DeckConfig;
  lugar: DeckPlacement;
  obstaculo: DeckObstacle | null;
};
function deckSolidos(c: HouseConfig, { deck, lugar, obstaculo }: DeckEnPlanta): Solido[] {
  const y = deckTopY(floorBase(c)),
    l = deckLayout(deck, y, lugar.doorX, obstaculo),
    m: Marco = { ...lugar.origin, giro: Math.atan2(lugar.right.z, lugar.right.x) },
    caja = (b: DeckBox, y0: number, y1: number, extra: Partial<Solido> = {}) =>
      bloque(m, b.pos[0], b.pos[2], b.size[0], b.size[2], y0, y1, extra),
    piso: DeckBox = {
      size: [deck.width, 0.1, deck.depth + 0.01],
      pos: [0, y - 0.05, deck.depth / 2 - 0.005],
    },
    out: Solido[] = cutBoxes([piso], l.cutout ? [l.cutout] : []).map((b) =>
      caja(b, Math.max(0, y - 0.32), y, { pisable: true }),
    );
  // Las huellas de los escalones son las piezas de 4 cm; las otras son contrahuellas y costados.
  for (const b of l.steps)
    if (Math.abs(b.size[1] - 0.04) < 1e-6)
      out.push(caja(b, 0, b.pos[1] + 0.02, { pisable: true, escalon: true }));
  for (const b of l.rails) {
    const arriba = b.pos[1] + b.size[1] / 2;
    // Postes y pasamanos: con eso la baranda queda cerrada de punta a punta.
    if (arriba > y + DECK_3D.barandaAltura - 0.12) out.push(caja(b, y, arriba));
  }
  for (const b of l.roof?.posts ?? []) out.push(caja(b, y, b.pos[1] + b.size[1] / 2));
  return out;
}

/** Todo lo fijo de la casa, en el mundo. `parrillero`: las esquinas de su huella (marco de la casa). */
export function solidosDeLaCasa(
  c: HouseConfig,
  deck: DeckEnPlanta | null,
  parrillero: Point[],
): Solido[] {
  const suelo = floorBase(c),
    espesor = designWalls(c, 0)[0]?.thickness ?? GEOMETRY.exteriorThickness,
    out: Solido[] = [];
  for (let f = 0; f < c.floors; f++) {
    const y = suelo + f * FLOOR_STEP,
      llegan = c.stairs.filter((s) => !s.exterior && s.floor === f - 1),
      huecos = llegan.map((s) => stairGeometry(s, FLOOR_STEP).hole);
    out.push(
      f === 0
        ? // El piso llega hasta el haz de afuera: en una puerta se pisa todo el espesor del muro. Abajo no se pasa ni con los
          // pilotes más altos: entre las vigas y el suelo no entra una persona parada.
          { ring: offsetContour(c.contour, espesor / 2 + 0.015), y0: 0, y1: y, pisable: true }
        : { ring: c.contour, huecos: unionHoles(huecos), y0: y - LOSA, y1: y, pisable: true },
      ...muros(c, f, y),
      ...muebles(c, f, y),
    );
    for (const s of c.stairs)
      if (!s.exterior && s.floor === f)
        out.push(...escalera(s, { x: s.x, z: s.z, giro: s.rotation }, y, FLOOR_STEP));
    huecos.forEach((ring, i) => {
      const de = llegan[i],
        sigue =
          de?.type === "caracol" &&
          c.stairs.some(
            (s) =>
              !s.exterior &&
              s.floor === f &&
              s.type === "caracol" &&
              Math.abs(s.x - de.x) < 1e-3 &&
              Math.abs(s.z - de.z) < 1e-3,
          );
      if (sigue) return;
      for (const tramo of barandaDelHueco(ring, de, FLOOR_STEP))
        out.push(...barandas(tramo, { x: 0, z: 0, giro: 0 }, y));
    });
  }
  // Con deck, la escalinata del frente no se dibuja: el deck ocupa su lugar.
  for (const s of c.stairs)
    if (s.exterior && !(deck && (s.wall ?? DECK_WALL) === DECK_WALL)) {
      const alto = suelo + s.floor * FLOOR_STEP,
        p = exteriorStairPose(s, c.contour, alto);
      out.push(
        ...escalera({ ...s, reverse: false }, { x: p.x, z: p.z, giro: -p.rotation }, 0, alto),
      );
    }
  if (deck) out.push(...deckSolidos(c, deck));
  if (parrillero.length >= 3) out.push({ ring: parrillero, y0: 0, y1: 3 });
  const marco = { position: c.position, rotation: c.rotation };
  return out.map((s) => ({
    ...s,
    ring: s.ring.map((p) => toWorld(p, marco)),
    ...(s.huecos ? { huecos: s.huecos.map((h) => h.map((p) => toWorld(p, marco))) } : {}),
  }));
}

const NOMBRES: Record<Opening["type"], string> = {
  entrada: "la puerta de entrada",
  interior: "la puerta",
  ventana: "la ventana",
  ventanaGrande: "la ventana",
  ventanal: "la puerta ventana",
  ventanaCocina: "la ventana",
};
/** Cuánto gira una puerta si nada la frena, y con cuánto alcanza para pasar cómodo (rad). */
const TOPE = Math.PI / 2,
  TOPE_COMODO = 1.2;

/** Puertas y ventanas de la casa, puestas en el mundo, con el lado hacia el que abre cada una y hasta dónde. */
export function aberturasDeLaCasa(c: HouseConfig, solidos: readonly Solido[]): Abertura[] {
  const mamposteria = systemOf(c.finish) === "tradicional",
    marco = { position: c.position, rotation: c.rotation },
    // Ambientes de cada planta con la cantidad de puertas que dan a ellos: un pasillo tiene varias; un dormitorio, una.
    ambientes = Array.from({ length: c.floors }, (_, f) => {
      const puertas = c.openings.flatMap((o) => {
        const w =
          o.floor === f && OPENINGS_CATALOG[o.type].door ? resolveWall(c, o.wall, f) : undefined;
        return w ? [1, -1].map((lado) => poner(marcoDeMuro(w), o.offset, lado * 0.5)) : [];
      });
      return detectRooms(c.contour, c.walls[f] ?? []).map((r) => ({
        ...r,
        puertas: puertas.filter((p) => inside(p, r.polygon)).length,
      }));
    });
  return c.openings.flatMap((o): Abertura[] => {
    const w = resolveWall(c, o.wall, o.floor);
    if (!w || o.floor >= c.floors) return [];
    const interior = w.id.startsWith("wall-"),
      adentroDe = interior ? 1 : interiorSide(w, c.contour),
      spec = OPENINGS_CATALOG[o.type],
      m = marcoDeMuro(w),
      centro = toWorld(poner(m, o.offset, 0), marco),
      ajuste = {
        thickness: w.thickness,
        exterior: (interior ? 0 : -adentroDe) as 1 | -1 | 0,
        masonry: mamposteria && !interior,
      },
      ab: Abertura = {
        id: o.id,
        tipo: o.type,
        nombre: NOMBRES[o.type],
        x: centro.x,
        z: centro.z,
        giro: m.giro + c.rotation,
        base: floorBase(c) + o.floor * FLOOR_STEP,
        antepecho: Math.max(0, spec.sill),
        alto: spec.height,
        ancho: spec.width,
        mecanismo: openingMotion(o.type, ajuste),
        lado: 1,
        tope: TOPE,
        corre: 1,
      };
    if (ab.mecanismo.tipo === "corre")
      return [{ ...ab, corre: ab.antepecho > 0 ? 1 : hojaQueConviene(ab, solidos) }];
    // Una puerta que da afuera abre hacia adentro. Una interior, hacia el ambiente y no hacia el pasillo: el que tiene menos
    // puertas y, si da igual, el más chico. Si ahí no llega a abrirse lo suficiente, para el otro lado.
    const opciones = ([1, -1] as const)
      .map((lado) => {
        const cuarto = ambientes[o.floor]?.find((r) =>
          inside(poner(m, o.offset, lado * 0.5), r.polygon),
        );
        return {
          lado,
          tope: topeDe({ ...ab, lado }, solidos),
          orden: interior
            ? (cuarto?.puertas ?? 99) * 1000 + (cuarto?.area ?? 0)
            : lado === adentroDe
              ? 0
              : 1,
        };
      })
      .sort((a, b) => a.orden - b.orden);
    const mejor =
      opciones.find((v) => v.tope >= TOPE_COMODO) ?? opciones.sort((a, b) => b.tope - a.tope)[0]!;
    return [{ ...ab, lado: mejor.lado, tope: mejor.tope }];
  });
}

/** De las dos hojas de una puerta ventana, la que conviene correr: la que deja libre el lado con más lugar para pasar. */
function hojaQueConviene(ab: Abertura, solidos: readonly Solido[]): 0 | 1 {
  const cerca = { d: 0, x: 0, z: 0 },
    libre = (corre: 0 | 1) => {
      let n = 0;
      for (const lado of [1, -1])
        for (const z of [0.35, 0.6, 0.85, 1.1]) {
          const x = (corre === 0 ? -1 : 1) * ab.ancho * 0.25,
            c = Math.cos(ab.giro),
            s = Math.sin(ab.giro),
            p = { x: ab.x + x * c - lado * z * s, z: ab.z + x * s + lado * z * c };
          if (
            !solidos.some(
              (v) =>
                frena(v, ab.base) && masCercano(p.x, p.z, v.ring, cerca).d < CUERPO.radio + 0.04,
            )
          )
            n++;
        }
      return n;
    };
  return libre(0) > libre(1) ? 0 : 1;
}

/** Hasta qué ángulo abre una puerta sin llevarse por delante un mueble, otra pared o una baranda. */
function topeDe(ab: Abertura, solidos: readonly Solido[]): number {
  const cerca = { d: 0, x: 0, z: 0 },
    y = ab.base + 0.5,
    alrededor = solidos.filter(
      (s) =>
        s.y1 > ab.base + 0.03 &&
        s.y0 < ab.base + ab.alto &&
        !s.pisable &&
        masCercano(ab.x, ab.z, s.ring, cerca).d < ab.ancho * 1.6 &&
        masCercano(ab.x, ab.z, s.ring, cerca).d > 0,
    ),
    // El propio muro no cuenta: sus tramos empiezan justo en el borde del vano.
    propio = (s: Solido) => {
      const c = Math.cos(ab.giro),
        n = Math.sin(ab.giro);
      return s.ring.every((p) => Math.abs(-(p.x - ab.x) * n + (p.z - ab.z) * c) < 0.16);
    },
    otros = alrededor.filter((s) => !propio(s) && s.y0 < y + 1.5);
  let tope = 0;
  for (let g = 10; g <= 90; g += 2.5) {
    const giro = (g * Math.PI) / 180,
      ring = hojas({ ...ab, tope: giro }, 1)[0]!.ring,
      [a, b, d, e] = ring as [Point, Point, Point, Point];
    // Puntos del canto y de las dos caras de la hoja, salvo junto a la bisagra.
    const toca = [0.25, 0.45, 0.65, 0.85, 1].some((t) =>
      [
        { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t },
        { x: e.x + (d.x - e.x) * t, z: e.z + (d.z - e.z) * t },
      ].some((p) =>
        otros.some(
          (s) => adentro(p.x, p.z, s.ring) || masCercano(p.x, p.z, s.ring, cerca).d < 0.012,
        ),
      ),
    );
    if (toca) break;
    tope = giro;
  }
  return Math.max(tope, 0.35);
}

/** Por dónde se entra a la casa: la puerta que da afuera en la planta baja; mejor la de entrada, y si no, una puerta ventana. */
export function entradaDe(
  c: HouseConfig,
  aberturas: readonly Abertura[],
): { at: Point; afuera: Point; id: string } | null {
  const orden = ["entrada", "ventanal"],
    ab = aberturas
      .filter((a) => {
        const o = c.openings.find((v) => v.id === a.id);
        return o?.floor === 0 && !o.wall.startsWith("wall-") && orden.includes(a.tipo);
      })
      .sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo))[0];
  if (!ab) return null;
  const casa = c.contour.map((p) => toWorld(p, { position: c.position, rotation: c.rotation })),
    lado = { x: -Math.sin(ab.giro), z: Math.cos(ab.giro) },
    s = adentro(ab.x + lado.x * 0.4, ab.z + lado.z * 0.4, casa) ? -1 : 1;
  return { at: { x: ab.x, z: ab.z }, afuera: { x: lado.x * s, z: lado.z * s }, id: ab.id };
}

/**
 * Maqueta ilustrativa del sistema woodframe para el hero (datos puros, sin three.js).
 * No representa ninguna obra de SCH: es un esquema genérico de plataforma, entramado y cubierta
 * a dos aguas, con medidas redondas en metros pensadas solo para que el armado se lea bien.
 */
export type MemberKind = "wood" | "osb";

export type Member = {
  kind: MemberKind;
  /** Etapa de armado: 0 pilotes … 8 deck. Las piezas de una misma etapa entran juntas, en cascada. */
  stage: number;
  /** Centro de la pieza (x, y, z). */
  pos: [number, number, number];
  /** Tamaño antes de rotar (x, y, z). */
  size: [number, number, number];
  /** Rotación (Euler XYZ, radianes). */
  rot?: [number, number, number];
};

export const STAGES = [
  "Pilotes",
  "Plataforma",
  "Piso",
  "Soleras",
  "Montantes",
  "Dinteles y soleras superiores",
  "Cabios",
  "Cumbrera",
  "Deck",
  "Placas",
] as const;

/** Dimensiones de la maqueta (m). Ilustrativas. */
export const MODEL = {
  length: 7.2,
  width: 4.8,
  wall: 2.4,
  rise: 1.3,
  overhang: 0.35,
  raised: 0.45,
  spacing: 0.6,
  deck: 2.4,
} as const;

const STUD = 0.045;
const STUD_DEPTH = 0.095;
const JOIST_H = 0.2;
const OSB = 0.018;

type Opening = { from: number; to: number; sill?: number; head: number };

/** Muro recto: soleras, montantes cada 60 cm, dinteles, antepechos y montantes cortos bajo ventana. */
function wall(
  members: Member[],
  axis: "x" | "z",
  fixed: number,
  from: number,
  to: number,
  base: number,
  openings: Opening[],
) {
  const H = MODEL.wall;
  const at = (along: number, y: number): [number, number, number] =>
    axis === "x" ? [along, y, fixed] : [fixed, y, along];
  const size = (len: number, h: number, alongIsLength = true): [number, number, number] =>
    axis === "x"
      ? [alongIsLength ? len : STUD, h, STUD_DEPTH]
      : [STUD_DEPTH, h, alongIsLength ? len : STUD];
  const length = to - from;
  const mid = (from + to) / 2;
  // Solera inferior y doble solera superior.
  members.push({ kind: "wood", stage: 3, pos: at(mid, base + STUD / 2), size: size(length, STUD) });
  members.push({
    kind: "wood",
    stage: 5,
    pos: at(mid, base + H - STUD / 2),
    size: size(length, STUD),
  });
  members.push({
    kind: "wood",
    stage: 5,
    pos: at(mid, base + H - STUD * 1.5),
    size: size(length, STUD),
  });
  const studH = H - STUD * 3;
  const studY = base + STUD + studH / 2;
  const inside = (p: number) => openings.find((o) => p > o.from + 0.01 && p < o.to - 0.01);
  const count = Math.round(length / MODEL.spacing);
  for (let i = 0; i <= count; i++) {
    const p = Math.min(to - STUD / 2, Math.max(from + STUD / 2, from + i * MODEL.spacing));
    const o = inside(p);
    if (!o) {
      members.push({ kind: "wood", stage: 4, pos: at(p, studY), size: size(0, studH, false) });
      continue;
    }
    // Montantes cortos sobre el dintel y bajo el antepecho.
    const topH = base + H - STUD * 2 - (base + o.head + 0.15);
    if (topH > 0.05)
      members.push({
        kind: "wood",
        stage: 5,
        pos: at(p, base + o.head + 0.15 + topH / 2),
        size: size(0, topH, false),
      });
    if (o.sill) {
      const lowH = o.sill - STUD - STUD;
      members.push({
        kind: "wood",
        stage: 5,
        pos: at(p, base + STUD + lowH / 2),
        size: size(0, lowH, false),
      });
    }
  }
  for (const o of openings) {
    // Montantes de borde, dintel y antepecho.
    for (const edge of [o.from, o.to])
      members.push({ kind: "wood", stage: 4, pos: at(edge, studY), size: size(0, studH, false) });
    members.push({
      kind: "wood",
      stage: 5,
      pos: at((o.from + o.to) / 2, base + o.head + 0.075),
      size: size(o.to - o.from + STUD * 2, 0.15),
    });
    if (o.sill)
      members.push({
        kind: "wood",
        stage: 5,
        pos: at((o.from + o.to) / 2, base + o.sill - STUD / 2),
        size: size(o.to - o.from, STUD),
      });
  }
}

export function buildWoodframe(): Member[] {
  const { length: L, width: W, wall: H, rise: R, overhang: O, raised: Y0, spacing: S } = MODEL;
  const members: Member[] = [];
  const hx = L / 2;
  const hz = W / 2;

  // 0 · Pilotes.
  for (const x of [-hx + 0.1, -hx / 3, hx / 3, hx - 0.1])
    for (const z of [-hz + 0.1, 0, hz - 0.1])
      members.push({ kind: "wood", stage: 0, pos: [x, Y0 / 2, z], size: [0.12, Y0, 0.12] });

  // 1 · Plataforma: vigas de borde y tirantes cada 60 cm.
  const jy = Y0 + JOIST_H / 2;
  for (const z of [-hz + STUD / 2, hz - STUD / 2])
    members.push({ kind: "wood", stage: 1, pos: [0, jy, z], size: [L, JOIST_H, STUD] });
  for (let x = -hx; x <= hx + 0.001; x += S)
    members.push({
      kind: "wood",
      stage: 1,
      pos: [Math.min(hx - STUD / 2, Math.max(-hx + STUD / 2, x)), jy, 0],
      size: [STUD, JOIST_H, W - STUD * 2],
    });

  // 2 · Piso de placas (1,2 × 2,4 m).
  const floorY = Y0 + JOIST_H + OSB / 2;
  for (let x = -hx + 0.6; x < hx; x += 1.2)
    for (const z of [-hz + 1.2, hz - 1.2])
      members.push({ kind: "osb", stage: 2, pos: [x, floorY, z], size: [1.19, OSB, 2.39] });

  // 3–5 · Muros (frente hacia +z: puerta y ventanal; contrafrente: ventana; lateral izquierdo: ventana).
  const base = Y0 + JOIST_H + OSB;
  wall(members, "x", hz - STUD_DEPTH / 2, -hx, hx, base, [
    { from: -2.4, to: -1.5, head: 2.05 },
    { from: -0.3, to: 2.1, sill: 0.9, head: 2.05 },
  ]);
  wall(members, "x", -hz + STUD_DEPTH / 2, -hx, hx, base, [
    { from: 0.6, to: 1.8, sill: 1.0, head: 2.05 },
  ]);
  wall(members, "z", -hx + STUD_DEPTH / 2, -hz + STUD_DEPTH, hz - STUD_DEPTH, base, [
    { from: -0.6, to: 0.6, sill: 0.9, head: 2.05 },
  ]);
  wall(members, "z", hx - STUD_DEPTH / 2, -hz + STUD_DEPTH, hz - STUD_DEPTH, base, []);

  // 6 · Cabios a dos aguas cada 60 cm, con alero.
  const top = base + H;
  const run = hz + O;
  const drop = (O * R) / hz;
  const len = Math.hypot(run, R + drop);
  const angle = Math.atan2(R + drop, run);
  for (let x = -hx; x <= hx + 0.001; x += S) {
    const px = Math.min(hx, Math.max(-hx, x));
    for (const side of [1, -1]) {
      const cz = (side * run) / 2;
      const cy = top - drop + (R + drop) / 2 + 0.075;
      members.push({
        kind: "wood",
        stage: 6,
        pos: [px, cy, cz],
        size: [STUD, 0.15, len],
        rot: [side * angle, 0, 0],
      });
    }
  }
  // 7 · Cumbrera.
  members.push({ kind: "wood", stage: 7, pos: [0, top + R + 0.1, 0], size: [L + 0.3, 0.2, STUD] });

  // 8 · Deck frontal de tablas.
  const deckY = Y0 + 0.1;
  for (let z = hz + 0.08; z < hz + MODEL.deck; z += 0.14)
    members.push({ kind: "wood", stage: 8, pos: [0, deckY, z], size: [L, 0.03, 0.12] });
  for (const x of [-hx + 0.1, 0, hx - 0.1])
    members.push({
      kind: "wood",
      stage: 8,
      pos: [x, deckY / 2, hz + MODEL.deck - 0.1],
      size: [0.1, deckY, 0.1],
    });

  // 9 · Placas OSB en el lateral derecho: se ve una capa del sistema sobre el entramado.
  const sx = hx + OSB / 2 + 0.002;
  for (const z of [-hz + 0.6, -hz + 1.8, -hz + 3.0])
    members.push({ kind: "osb", stage: 9, pos: [sx, base + 1.2, z], size: [OSB, 2.39, 1.19] });
  return members;
}

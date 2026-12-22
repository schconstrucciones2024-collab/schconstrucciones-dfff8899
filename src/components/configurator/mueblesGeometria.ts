import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Counter, Segment } from "@/config/geometry";
import { unir, type Caja } from "./maderaMeshes";

/**
 * Formas de lo que va adentro de la casa: artefactos del baño, cama y mesadas. Son formas genéricas, con las medidas en planta de
 * siempre (`FIXTURE_SIZES` y las del diseño); el origen queda en el piso, al centro, y el respaldo mira a −z.
 */

type Vuelta = { pts: [number, number][]; y: number };

/** Contorno ovalado: medio ancho `w`, largo hacia adelante `f` y hacia atrás `b`. Con `n` > 2 las puntas quedan más cuadradas. */
const ovalo = (w: number, f: number, b: number, y: number, n = 2.3, lados = 44): Vuelta => ({
  y,
  pts: Array.from({ length: lados }, (_, i): [number, number] => {
    const a = (i / lados) * Math.PI * 2,
      c = Math.cos(a),
      s = Math.sin(a);
    return [
      w * Math.sign(c) * Math.abs(c) ** (2 / n),
      (s > 0 ? f : b) * Math.sign(s) * Math.abs(s) ** (2 / n),
    ];
  }),
});

/** Rectángulo de esquinas redondeadas. */
function rectangulo(
  w: number,
  d: number,
  r: number,
  y: number,
  cx = 0,
  cz = 0,
  tramos = 5,
): Vuelta {
  const k = Math.max(0.0005, Math.min(r, w / 2 - 1e-4, d / 2 - 1e-4)),
    pts: [number, number][] = [];
  for (const [sx, sz, q] of [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ] as const)
    for (let i = 0; i <= tramos; i++) {
      const a = (q + i / tramos) * (Math.PI / 2);
      pts.push([cx + sx * (w / 2 - k) + Math.cos(a) * k, cz + sz * (d / 2 - k) + Math.sin(a) * k]);
    }
  return { pts, y };
}

/** Cose las vueltas, de abajo hacia arriba por fuera (y después hacia adentro), en una superficie suave; la última se tapa. */
function coser(vueltas: Vuelta[]): THREE.BufferGeometry {
  const n = vueltas[0]!.pts.length,
    pos: number[] = [],
    idx: number[] = [];
  for (const { pts, y } of vueltas) for (const [x, z] of pts) pos.push(x, y, z);
  for (let k = 0; k + 1 < vueltas.length; k++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        [a, b, c, d] = [k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i];
      idx.push(a, c, b, a, d, c);
    }
  const ultima = vueltas[vueltas.length - 1]!,
    centro = pos.length / 3,
    base = (vueltas.length - 1) * n;
  pos.push(
    ultima.pts.reduce((s, p) => s + p[0], 0) / n,
    ultima.y,
    ultima.pts.reduce((s, p) => s + p[1], 0) / n,
  );
  for (let i = 0; i < n; i++) idx.push(centro, base + ((i + 1) % n), base + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Bloque de cantos redondeados, apoyado en `y`. */
function bloque(
  w: number,
  h: number,
  d: number,
  r: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, 3, r);
  g.translate(x, y + h / 2, z);
  return g;
}
const cilindro = (
  r: number,
  h: number,
  x: number,
  y: number,
  z: number,
  eje: "x" | "y" | "z" = "y",
  lados = 20,
) => {
  const g = new THREE.CylinderGeometry(r, r, h, lados);
  if (eje === "x") g.rotateZ(Math.PI / 2);
  if (eje === "z") g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
};

/** Inodoro con mochila: pie y taza de una pieza, asiento con tapa y el pulsador. */
export function geometriaInodoro(): { loza: THREE.BufferGeometry; metal: THREE.BufferGeometry } {
  const taza = coser([
      ovalo(0.118, 0.135, 0.29, 0, 3),
      ovalo(0.118, 0.135, 0.29, 0.015, 3),
      ovalo(0.112, 0.13, 0.288, 0.05, 3),
      ovalo(0.112, 0.135, 0.29, 0.14, 2.9),
      ovalo(0.128, 0.17, 0.3, 0.22, 2.7),
      ovalo(0.155, 0.22, 0.32, 0.3, 2.5),
      ovalo(0.176, 0.256, 0.34, 0.36, 2.4),
      ovalo(0.181, 0.266, 0.345, 0.386, 2.4),
      ovalo(0.179, 0.263, 0.343, 0.397, 2.4),
      ovalo(0.172, 0.255, 0.338, 0.401, 2.4),
    ]),
    // Asiento y tapa: dos piezas apoyadas, con la línea de sombra entre ellas.
    pieza = (y: number, h: number, k: number) =>
      coser([
        ovalo(0.176 * k, 0.262 * k, 0.17, y, 2.35),
        ovalo(0.183 * k, 0.27 * k, 0.175, y + 0.004, 2.35),
        ovalo(0.184 * k, 0.271 * k, 0.176, y + h - 0.006, 2.35),
        ovalo(0.18 * k, 0.266 * k, 0.173, y + h - 0.001, 2.35),
        ovalo(0.15 * k, 0.23 * k, 0.15, y + h + 0.002, 2.35),
      ]),
    asiento = pieza(0.404, 0.018, 1),
    tapa = pieza(0.4245, 0.02, 0.995),
    mochila = bloque(0.37, 0.345, 0.17, 0.024, 0, 0.4, -0.262),
    tapaMochila = bloque(0.382, 0.028, 0.182, 0.01, 0, 0.7465, -0.262);
  return {
    loza: unir([taza, asiento, tapa, mochila, tapaMochila])!,
    metal: unir([
      cilindro(0.028, 0.008, 0, 0.7775, -0.262, "y", 28),
      cilindro(0.0245, 0.004, 0, 0.782, -0.262, "y", 28),
    ])!,
  };
}

/** Ducha: plato con desnivel y desagüe, columna con flor y mezcladora, y perfiles de la mampara. El vidrio va aparte. */
export function geometriaDucha() {
  const L = 0.9,
    h = 0.06,
    plato = coser([
      rectangulo(L, L, 0.02, 0),
      rectangulo(L, L, 0.02, h - 0.006),
      rectangulo(L - 0.006, L - 0.006, 0.018, h - 0.001),
      rectangulo(L - 0.014, L - 0.014, 0.018, h),
      rectangulo(L - 0.07, L - 0.07, 0.03, h),
      rectangulo(L - 0.085, L - 0.085, 0.03, h - 0.004),
      rectangulo(L - 0.12, L - 0.12, 0.03, h - 0.018),
      rectangulo(0.14, 0.14, 0.068, h - 0.026, 0, 0),
    ]),
    z = -L / 2 + 0.05,
    brazo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.95, z),
        new THREE.Vector3(0, 1.6, z),
        new THREE.Vector3(0, 2.06, z),
        new THREE.Vector3(0, 2.13, z + 0.05),
        new THREE.Vector3(0, 2.13, z + 0.16),
        new THREE.Vector3(0, 2.13, z + 0.27),
        new THREE.Vector3(0, 2.1, z + 0.3),
      ]),
      40,
      0.0095,
      12,
      false,
    ),
    metal = unir([
      brazo,
      cilindro(0.11, 0.012, 0, 2.085, z + 0.3, "y", 36),
      cilindro(0.021, 0.27, 0, 0.98, z, "x", 20),
      cilindro(0.026, 0.045, -0.15, 0.98, z, "x", 20),
      cilindro(0.026, 0.045, 0.15, 0.98, z, "x", 20),
      // tomas a la pared
      cilindro(0.012, 0.05, -0.075, 0.98, z - 0.025, "z"),
      cilindro(0.012, 0.05, 0.075, 0.98, z - 0.025, "z"),
      cilindro(0.012, 0.05, 0, 1.95, z - 0.025, "z"),
      cilindro(0.055, 0.003, 0, h - 0.0245, 0, "y", 28),
    ])!,
    alto = 1.95,
    barra = (w: number, y: number, d: number, x: number, z0: number, hh: number) => {
      const g = new THREE.BoxGeometry(w, hh, d);
      g.translate(x, y, z0);
      return g;
    },
    // Dos hojas fijas: el lateral completo y medio frente, con perfil abajo y contra la pared.
    perfiles = unir([
      barra(0.02, h + 0.009, 0.88, L / 2 - 0.02, 0, 0.018),
      barra(0.02, h + alto / 2, 0.018, L / 2 - 0.02, -L / 2 + 0.01, alto),
      barra(0.42, h + 0.009, 0.02, L / 2 - 0.22, L / 2 - 0.02, 0.018),
      barra(0.018, h + alto / 2, 0.018, L / 2 - 0.02, L / 2 - 0.02, alto),
    ])!,
    vidrio = unir([
      barra(0.008, h + alto / 2, 0.86, L / 2 - 0.02, 0, alto),
      barra(0.42, h + alto / 2, 0.008, L / 2 - 0.24, L / 2 - 0.02, alto),
    ])!;
  return { plato, metal, perfiles, vidrio };
}

/** Almohada: un rectángulo inflado, con las puntas marcadas. */
function almohada(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  giro: number,
): THREE.BufferGeometry {
  const caja = new THREE.BoxGeometry(2, 2, 2, 14, 6, 10);
  caja.deleteAttribute("normal");
  caja.deleteAttribute("uv");
  const g = mergeVertices(caja, 1e-4),
    p = g.getAttribute("position");
  caja.dispose();
  for (let i = 0; i < p.count; i++) {
    const [u, v, t] = [p.getX(i), p.getY(i), p.getZ(i)],
      borde = Math.max(Math.abs(u), Math.abs(t)),
      lleno = Math.sqrt(Math.max(0, (1 - Math.abs(u) ** 3.4) * (1 - Math.abs(t) ** 3.4))),
      // los lados se curvan un poco hacia adentro entre punta y punta
      meteX = 1 - 0.05 * (1 - t * t) * u * u,
      meteZ = 1 - 0.07 * (1 - u * u) * t * t;
    p.setXYZ(
      i,
      ((u * w) / 2) * meteX,
      ((v * h) / 2) * (0.06 + 0.94 * lleno) - (borde > 0.98 ? 0 : 0.004 * Math.sin(u * 5 + t * 3)),
      ((t * d) / 2) * meteZ,
    );
  }
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(p.count * 2), 2));
  g.computeVertexNormals();
  g.rotateX(-0.22);
  g.rotateY(giro);
  g.translate(x, y, z);
  return g;
}

/** Cama de dos plazas: el armazón de tablas va por `cajasCama`; acá, el colchón, el acolchado y las almohadas. */
export function geometriaCama(): { blanco: THREE.BufferGeometry; acolchado: THREE.BufferGeometry } {
  const colchon = bloque(1.4, 0.22, 1.9, 0.045, 0, 0.3, 0.02),
    // El acolchado cae por los costados y a los pies, con ondas que se borran al llegar arriba.
    W = 1.45,
    D = 1.3,
    cz = 0.36,
    caida = (w: number, d: number, r: number, y: number, onda: number): Vuelta => {
      const v = rectangulo(w, d, r, y, 0, cz, 10);
      return {
        y,
        pts: v.pts.map(([x, z], i): [number, number] => {
          const k = 1 + onda * (Math.sin(i * 1.7) * 0.5 + Math.sin(x * 21 + z * 17) * 0.5);
          return [x * k, cz + (z - cz) * k];
        }),
      };
    },
    acolchado = coser([
      caida(W + 0.02, D + 0.02, 0.08, 0.33, 0.012),
      caida(W + 0.03, D + 0.03, 0.08, 0.35, 0.011),
      caida(W + 0.022, D + 0.022, 0.08, 0.42, 0.007),
      caida(W, D, 0.08, 0.5, 0.003),
      caida(W - 0.03, D - 0.03, 0.075, 0.535, 0.001),
      caida(W - 0.09, D - 0.09, 0.06, 0.553, 0),
      caida(W - 0.3, D - 0.3, 0.05, 0.558, 0),
    ]),
    // Doblez de la sábana sobre el borde del acolchado.
    doblez = bloque(1.462, 0.05, 0.24, 0.022, 0, 0.518, cz - D / 2 + 0.09);
  return {
    blanco: unir([
      colchon,
      doblez,
      almohada(0.64, 0.17, 0.42, -0.34, 0.595, -0.69, 0.04),
      almohada(0.64, 0.17, 0.42, 0.34, 0.595, -0.69, -0.05),
    ])!,
    acolchado,
  };
}

/** Armazón y cabecera de la cama. */
export const cajasCama: Caja[] = [
  ...([-1, 1] as const).flatMap((s): Caja[] => [
    { size: [0.04, 0.2, 2.0], pos: [s * 0.73, 0.21, 0], bevel: 0.004 },
    { size: [0.07, 0.12, 0.07], pos: [s * 0.69, 0.06, 0.93], bevel: 0.004 },
    { size: [0.07, 0.96, 0.06], pos: [s * 0.715, 0.48, -0.985], bevel: 0.005 },
  ]),
  { size: [1.42, 0.2, 0.04], pos: [0, 0.21, 0.98], bevel: 0.004 },
  { size: [1.42, 0.04, 1.92], pos: [0, 0.285, 0], bevel: 0 },
  // cabecera de tres tablas
  ...[0.52, 0.68, 0.84].map((y): Caja => ({
    size: [1.36, 0.152, 0.03],
    pos: [0, y, -0.985],
    bevel: 0.004,
  })),
];

/** Bacha de cocina embutida: borde, paredes y fondo de acero, con el desagüe. `y` es la cara de arriba de la mesada. */
export function geometriaPileta(
  w: number,
  d: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const fondo = y - 0.17,
    v = (menos: number, r: number, yy: number) => rectangulo(w - menos, d - menos, r, yy, x, z, 6);
  return coser([
    v(-0.03, 0.03, y - 0.001),
    v(-0.028, 0.03, y + 0.0025),
    v(-0.022, 0.028, y + 0.0032),
    v(0.004, 0.04, y + 0.003),
    v(0.012, 0.04, y - 0.004),
    v(0.02, 0.045, y - 0.04),
    v(0.03, 0.05, fondo + 0.03),
    v(0.045, 0.052, fondo + 0.008),
    v(0.09, 0.05, fondo),
    rectangulo(0.1, 0.1, 0.05, fondo - 0.003, x, z, 6),
    rectangulo(0.085, 0.085, 0.0425, fondo - 0.008, x, z, 6),
  ]);
}

/** Lavatorio de apoyo: cuenco ovalado con pared fina. */
export function geometriaLavatorio(w: number, d: number, y: number): THREE.BufferGeometry {
  const v = (k: number, yy: number) => ovalo((w / 2) * k, (d / 2) * k, (d / 2) * k, y + yy, 2.5);
  return coser([
    v(0.62, 0),
    v(0.72, 0.008),
    v(0.86, 0.045),
    v(0.965, 0.1),
    v(1, 0.132),
    v(0.995, 0.138),
    v(0.975, 0.139),
    v(0.955, 0.134),
    v(0.9, 0.095),
    v(0.76, 0.045),
    v(0.5, 0.022),
    v(0.16, 0.017),
  ]);
}

/** Dónde va la bacha de una mesada de cocina, en planta. */
export const piletaDe = (v: Pick<Counter, "length" | "depth">) => ({
  x: Math.min(v.length * 0.25, v.length / 2 - 0.35),
  z: 0.03,
  w: Math.min(0.5, v.length * 0.6),
  d: Math.min(0.38, v.depth * 0.62),
});

/** Hasta esta distancia de una pared se entiende que la mesada está apoyada en ella (m). */
const CONTRA_LA_PARED = 0.2;

/**
 * Si una mesada recta tiene la pared del lado del frente y no del lado de la grifería: hay que darla vuelta para que la canilla quede
 * contra la pared. Pasaba con las de baño de las distribuciones de catálogo. Las que están sueltas (una isla), entre dos paredes o
 * en L quedan como las dejó quien diseña.
 */
export function mesadaAlReves(
  v: Pick<Counter, "x" | "z" | "rotation" | "length" | "depth" | "shape">,
  paredes: Pick<Segment, "a" | "b" | "thickness">[],
): boolean {
  if (v.shape === "L") return false;
  const largo = { x: Math.cos(v.rotation), z: Math.sin(v.rotation) },
    // Hacia dónde mira el frente (el respaldo queda a −z en la pieza suelta).
    frente = { x: -largo.z, z: largo.x };
  let adelante = Infinity,
    atras = Infinity;
  for (const { a, b, thickness } of paredes) {
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    if (l < 1e-6 || Math.abs(((b.x - a.x) * frente.x + (b.z - a.z) * frente.z) / l) > 0.1) continue;
    const [ta, tb] = [a, b].map((p) => (p.x - v.x) * largo.x + (p.z - v.z) * largo.z) as [
        number,
        number,
      ],
      comun = Math.min(Math.max(ta, tb), v.length / 2) - Math.max(Math.min(ta, tb), -v.length / 2);
    if (comun < v.length * 0.4) continue;
    const lejos = (a.x - v.x) * frente.x + (a.z - v.z) * frente.z,
      hueco = Math.abs(lejos) - thickness / 2 - v.depth / 2;
    if (lejos > 0) adelante = Math.min(adelante, hueco);
    else atras = Math.min(atras, hueco);
  }
  return adelante < CONTRA_LA_PARED && atras >= CONTRA_LA_PARED;
}

const VUELO = 0.015,
  TAPA = 0.05,
  /** Cuánto se mete el zócalo bajo el cuerpo. */
  RETIRO = 0.04;

/** Divide `largo` en piezas parejas de alrededor de `ancho`. */
const reparto = (largo: number, ancho: number) => Math.max(1, Math.round(largo / ancho));

/**
 * Piezas de una mesada: `cuerpo` y `tapa`, con el hueco de la bacha si es de cocina. De pino, el cuerpo son hiladas de tablones y la
 * tapa, tablones a lo largo; de drywall, piezas lisas. En L, el segundo tramo apoya contra el primero.
 */
export function cajasMesada(
  v: Pick<Counter, "length" | "depth" | "height" | "kind" | "material" | "shape">,
): { cuerpo: Caja[]; tapa: Caja[] } {
  const pino = v.material === "pino",
    cuerpo: Caja[] = [],
    tapa: Caja[] = [],
    alto = v.height - TAPA,
    zocalo = Math.min(0.08, alto / 4),
    bevel = pino ? 0.0025 : 0.003;
  /**
   * Un tramo recto: rectángulo en planta (centro y medidas) con la tapa a lo largo de `eje`. `pegado`: arranca (en −z) contra el
   * frente de otro tramo, así que su zócalo sigue hasta el del otro y su tapa empieza donde termina el vuelo de la otra.
   */
  const tramo = (
    x: number,
    z: number,
    sx: number,
    sz: number,
    eje: "x" | "z",
    hueco?: { x: number; z: number; w: number; d: number },
    pegado = false,
  ) => {
    // Zócalo retirado: la mesada no nace del piso a plomo. El cuerpo es hueco (la bacha cuelga adentro).
    cuerpo.push({
      size: [sx - 2 * RETIRO, zocalo, pegado ? sz : sz - 2 * RETIRO],
      pos: [x, zocalo / 2, pegado ? z - RETIRO : z],
    });
    const hiladas = pino ? reparto(alto - zocalo, 0.15) : 1,
      h = (alto - zocalo) / hiladas,
      e = 0.03;
    for (let i = 0; i < hiladas; i++) {
      const y = zocalo + h * (i + 0.5),
        hh = h - (pino ? 0.0006 : 0);
      for (const lado of [-1, 1]) {
        cuerpo.push({ size: [sx, hh, e], pos: [x, y, z + lado * (sz / 2 - e / 2)], bevel });
        cuerpo.push({ size: [e, hh, sz - 2 * e], pos: [x + lado * (sx / 2 - e / 2), y, z] });
      }
    }
    // Tapa: franjas a lo largo; las que cruzan la bacha se cortan a sus lados.
    const largo = (eje === "x" ? sx : sz) + 2 * VUELO,
      ancho = (eje === "x" ? sz : sx) + 2 * VUELO,
      y = v.height - TAPA / 2,
      cx = eje === "x" ? x : z,
      cz = eje === "x" ? z : x,
      franja = (de: number, a: number, desde: number, hasta: number) => {
        if (a - de < 0.005 || hasta - desde < 0.01) return;
        const n = pino ? reparto(a - de, 0.16) : 1,
          w = (a - de) / n;
        for (let i = 0; i < n; i++) {
          const across = de + w * (i + 0.5),
            along = (desde + hasta) / 2,
            size = [hasta - desde, TAPA, w - (pino ? 0.0006 : 0)] as const;
          tapa.push({
            size: eje === "x" ? size : [size[2], size[1], size[0]],
            pos: eje === "x" ? [along, y, across] : [across, y, along],
            bevel,
          });
        }
      },
      [a0, a1, l0, l1] = [
        cz - ancho / 2,
        cz + ancho / 2,
        cx - largo / 2 + (pegado ? 2 * VUELO + 0.0005 : 0),
        cx + largo / 2,
      ];
    if (!hueco) return franja(a0, a1, l0, l1);
    franja(a0, hueco.z - hueco.d / 2, l0, l1);
    franja(hueco.z + hueco.d / 2, a1, l0, l1);
    franja(hueco.z - hueco.d / 2, hueco.z + hueco.d / 2, l0, hueco.x - hueco.w / 2);
    franja(hueco.z - hueco.d / 2, hueco.z + hueco.d / 2, hueco.x + hueco.w / 2, l1);
  };
  tramo(0, 0, v.length, v.depth, "x", v.kind === "cocina" ? piletaDe(v) : undefined);
  if (v.shape === "L") {
    const largo = v.length * 0.65 - VUELO;
    tramo(
      -v.length / 2 + v.depth / 2,
      v.depth / 2 + largo / 2,
      v.depth,
      largo,
      "z",
      undefined,
      true,
    );
  }
  return { cuerpo, tapa };
}

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PARRILLERO_DIMS as D } from "@/config/parrillero";
import {
  carasBloque,
  contornoCamara,
  contornoCuerpo,
  CUERPO as C,
  ESPESOR_FRENTE,
  hollin,
  JUNTA_HUNDIDA,
  ladrillosVistos,
  LADRILLO,
  pilares,
  refractarioVisto,
  REMATE,
  remateLadrillo,
  type Familia,
  type Pieza,
  type V3,
} from "@/config/parrilleroAparejo";

/**
 * Mallas del parrillero. Los ladrillos y las tejuelas se arman pieza por pieza (cara, canto biselado y junta hundida) en una
 * sola geometría por material; cada pieza toma una cara distinta del atlas de ladrillos reales (tools/texturas/ladrillos.py) y
 * un tono propio en los colores por vértice. Lo liso (losa, base, revoque, tapa) son extrusiones con los cantos redondeados y
 * UV en metros.
 *
 * Las piezas vienen en (u, y, v); el marco del visor es x = boca·(v − 0,45), y, z = u.
 */
export type Boca = 1 | -1;

/** Grilla de cada familia de caras en el atlas, en px de una imagen de 2048 (igual que FAMILIES en ladrillos.py). */
type Celdas = {
  x: number;
  y: number;
  cw: number;
  ch: number;
  cols: number;
  n: number;
  w: number;
  h: number;
  largo: number;
  alto: number;
};
const PAD = 10;
const ATLAS: Record<Familia, Celdas> = {
  soga: {
    x: 0,
    y: 0,
    cw: 512,
    ch: 160,
    cols: 4,
    n: 36,
    w: 470,
    h: 140,
    largo: 0.194,
    alto: 0.0585,
  },
  punta: {
    x: 0,
    y: 1440,
    cw: 256,
    ch: 160,
    cols: 8,
    n: 16,
    w: 236,
    h: 140,
    largo: 0.104,
    alto: 0.0585,
  },
  tabla: {
    x: 0,
    y: 1760,
    cw: 512,
    ch: 288,
    cols: 4,
    n: 4,
    w: 492,
    h: 268,
    largo: 0.196,
    alto: 0.107,
  },
  tejuela: {
    x: 0,
    y: 0,
    cw: 512,
    ch: 288,
    cols: 4,
    n: 28,
    w: 492,
    h: 268,
    largo: 0.222,
    alto: 0.121,
  },
};
const ATLAS_PX = 2048;

/** Bisel de los cantos y profundidad a la que se pierde la pieza en la junta. */
const BISEL = 0.0032,
  HONDO = 0.012;

/** Azar repetible a partir de la semilla de la pieza. */
export function azar(semilla: number) {
  let t = semilla >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export type Tono = (p: Pieza, r: () => number) => [number, number, number];
/** Tono de cada ladrillo: la mayoría parejos, algunos más cocidos (oscuros) y otros más claros. */
export const tonoLadrillo: Tono = (_, r) => {
  const k = r(),
    luz = k < 0.09 ? 0.66 + r() * 0.12 : k > 0.93 ? 1.08 + r() * 0.08 : 0.86 + r() * 0.2,
    calor = (r() - 0.5) * 0.07;
  return [luz * (1 + calor), luz, luz * (1 - calor)];
};
export const tonoTejuela: Tono = (_, r) => {
  const luz = 0.9 + r() * 0.16,
    calor = (r() - 0.5) * 0.05;
  return [luz * (1 + calor), luz, luz * (1 - calor)];
};

export type Malla = { pos: number[]; nor: number[]; uv: number[]; col: number[] };
export const nuevaMalla = (): Malla => ({ pos: [], nor: [], uv: [], col: [] });
export type Vert = { p: V3; n: V3; uv: [number, number] };

const punto = (o: V3, e1: V3, a: number, e2: V3, b: number, n: V3, d: number): V3 => [
  o[0] + e1[0] * a + e2[0] * b - n[0] * d,
  o[1] + e1[1] * a + e2[1] * b - n[1] * d,
  o[2] + e1[2] * a + e2[2] * b - n[2] * d,
];
const unitario = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Agrega un triángulo llevado al marco del visor; el sentido de giro sale de las normales, no del orden en que llega. */
export function triangulo(
  m: Malla,
  boca: Boca,
  a: Vert,
  b: Vert,
  c: Vert,
  color: (p: V3) => [number, number, number],
) {
  const P = (v: Vert): V3 => [boca * (v.p[2] - D.profundidad / 2), v.p[1], v.p[0]],
    N = (v: Vert): V3 => [boca * v.n[2], v.n[1], v.n[0]],
    [pa, pb, pc] = [P(a), P(b), P(c)],
    ab: V3 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]],
    ac: V3 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]],
    g: V3 = [
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ],
    na = N(a),
    nb = N(b),
    nc = N(c),
    s =
      g[0] * (na[0] + nb[0] + nc[0]) +
      g[1] * (na[1] + nb[1] + nc[1]) +
      g[2] * (na[2] + nb[2] + nc[2]);
  for (const v of s >= 0 ? [a, b, c] : [a, c, b]) {
    m.pos.push(...P(v));
    m.nor.push(...N(v));
    m.uv.push(...v.uv);
    m.col.push(...color(v.p));
  }
}

/** Cruce de las rectas n1·p = d1 y n2·p = d2 (lados vecinos de la pieza, corridos hacia adentro). */
function cruce(
  n1: [number, number],
  d1: number,
  n2: [number, number],
  d2: number,
): [number, number] {
  const det = n1[0] * n2[1] - n1[1] * n2[0];
  return [(d1 * n2[1] - d2 * n1[1]) / det, (n1[0] * d2 - n2[0] * d1) / det];
}

function agregarPieza(m: Malla, boca: Boca, pz: Pieza, tono: Tono, sombra?: (p: V3) => number) {
  const r = azar(pz.semilla),
    tinte = tono(pz, r),
    celda = ATLAS[pz.familia],
    // Cada cara de un mismo ladrillo usa otra foto: la semilla se mezcla con la orientación.
    r2 = azar(
      pz.semilla ^ Math.imul(1 + Math.round(pz.n[0] * 3 + pz.n[1] * 5 + pz.n[2] * 7), 40503),
    ),
    cual = Math.floor(r2() * celda.n) % celda.n,
    espejoU = r2() < 0.5,
    espejoV = r2() < 0.5,
    n = pz.pts.length;
  // Irregularidad mínima del ladrillo real: cada esquina que da a una junta se corre hasta 0,7 mm y la cara sale o entra 0,8 mm.
  const suelto = pz.esquina.every((e) => !e),
    saque = suelto ? (r2() - 0.5) * 0.0016 : 0,
    pts = pz.pts.map((p, i): [number, number] => {
      const viva = pz.esquina[i] || pz.esquina[(i + n - 1) % n];
      return viva ? p : [p[0] + (r2() - 0.5) * 0.0014, p[1] + (r2() - 0.5) * 0.0014];
    }),
    o: V3 = [pz.o[0] + pz.n[0] * saque, pz.o[1] + pz.n[1] * saque, pz.o[2] + pz.n[2] * saque];
  // Lados: normal hacia afuera en el plano y distancia al origen.
  const lados = pts.map((p, i) => {
    const q = pts[(i + 1) % n] ?? p,
      dx = q[0] - p[0],
      dy = q[1] - p[1],
      l = Math.hypot(dx, dy) || 1,
      nn: [number, number] = [dy / l, -dx / l];
    return { nn, d: nn[0] * p[0] + nn[1] * p[1], viva: pz.esquina[i] === true };
  });
  const anillo = (corrida: (viva: boolean) => number) =>
    pts.map((_, i): [number, number] => {
      const a = lados[(i + n - 1) % n]!,
        b = lados[i]!;
      return cruce(a.nn, a.d - corrida(a.viva), b.nn, b.d - corrida(b.viva));
    });
  const a0 = anillo(() => BISEL),
    a1 = anillo((viva) => (viva ? BISEL / 2 : 0)),
    // Donde el canto se pierde en la junta la foto sigue hacia adentro de la cara (reflejada): no se estira en rayas.
    a2 = anillo((viva) => (viva ? BISEL / 2 : HONDO));
  // UV: la pieza ocupa su tamaño real dentro de la celda; si está cortada, un tramo al azar.
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]),
    x0 = Math.min(...xs),
    y0 = Math.min(...ys),
    w = Math.max(...xs) - x0,
    h = Math.max(...ys) - y0,
    [lu, lv] = pz.parado ? [h, w] : [w, h],
    fu = Math.min(1, lu / celda.largo),
    fv = Math.min(1, lv / celda.alto),
    du = r2() * (1 - fu),
    dv = r2() * (1 - fv),
    cx = celda.x + (cual % celda.cols) * celda.cw + PAD,
    cy = celda.y + Math.floor(cual / celda.cols) * celda.ch + PAD;
  const uvDe = (p: [number, number]): [number, number] => {
    const [a, b] = pz.parado
      ? [(p[1] - y0) / h, (p[0] - x0) / w]
      : [(p[0] - x0) / w, (p[1] - y0) / h];
    let u = du + a * fu,
      v = dv + b * fv;
    if (espejoU) u = 1 - u;
    if (espejoV) v = 1 - v;
    return [(cx + u * celda.w) / ATLAS_PX, 1 - (cy + (1 - v) * celda.h) / ATLAS_PX];
  };
  const color = (p: V3): [number, number, number] => {
    const k = sombra ? 1 - sombra(p) : 1;
    // El hollín además enfría el tono: de crema a gris.
    return [tinte[0] * k, tinte[1] * k, tinte[2] * k * (sombra ? 0.9 + 0.1 * k : 1)];
  };
  const v0 = a0.map((p): Vert => ({
    p: punto(o, pz.e1, p[0], pz.e2, p[1], pz.n, 0),
    n: pz.n,
    uv: uvDe(p),
  }));
  for (let i = 1; i + 1 < n; i++) triangulo(m, boca, v0[0]!, v0[i]!, v0[i + 1]!, color);
  lados.forEach((l, i) => {
    const j = (i + 1) % n,
      en: V3 = [
        pz.e1[0] * l.nn[0] + pz.e2[0] * l.nn[1],
        pz.e1[1] * l.nn[0] + pz.e2[1] * l.nn[1],
        pz.e1[2] * l.nn[0] + pz.e2[2] * l.nn[1],
      ],
      medio = unitario([pz.n[0] + en[0], pz.n[1] + en[1], pz.n[2] + en[2]]),
      hondo1 = l.viva ? BISEL / 2 : BISEL,
      vert = (p: [number, number], d: number, nor: V3, foto = p): Vert => ({
        p: punto(o, pz.e1, p[0], pz.e2, p[1], pz.n, d),
        n: nor,
        uv: uvDe(foto),
      }),
      b0 = vert(a1[i]!, hondo1, medio),
      b1 = vert(a1[j]!, hondo1, medio);
    triangulo(m, boca, v0[i]!, v0[j]!, b1, color);
    triangulo(m, boca, v0[i]!, b1, b0, color);
    if (l.viva) return;
    const c0 = vert(a1[i]!, HONDO, en, a2[i]!),
      c1 = vert(a1[j]!, HONDO, en, a2[j]!);
    triangulo(m, boca, b0, b1, c1, color);
    triangulo(m, boca, b0, c1, c0, color);
  });
}

export function aGeometria(m: Malla): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(m.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(m.nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(m.uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(m.col, 3));
  g.computeBoundingSphere();
  return g;
}

/** Ladrillo a la vista: muros, dintel, chimenea y sus pilares; con `remate`, también la caída de la campana. */
export function geometriaLadrillo(boca: Boca): THREE.BufferGeometry {
  const m = nuevaMalla();
  for (const p of ladrillosVistos()) agregarPieza(m, boca, p, tonoLadrillo);
  for (const b of [...remateLadrillo(), ...pilares()])
    for (const p of carasBloque(b)) agregarPieza(m, boca, p, tonoLadrillo);
  return aGeometria(m);
}

/** Tejuelas refractarias del hogar, con el oscurecido del humo. */
export function geometriaRefractario(boca: Boca): THREE.BufferGeometry {
  const m = nuevaMalla(),
    humo = (p: V3) => hollin(p[0], p[1], p[2]) * 0.92;
  for (const p of refractarioVisto()) agregarPieza(m, boca, p, tonoTejuela, humo);
  return aGeometria(m);
}

// --- Piezas lisas -------------------------------------------------------------------------------------------------------

/** Redondea las esquinas de un polígono con un arco de radio `r` (2 tramos). Las cóncavas quedan como están. */
export function redondear(
  pts: [number, number][],
  r: number,
  solo?: (i: number) => boolean,
): [number, number][] {
  const n = pts.length,
    out: [number, number][] = [];
  let area = 0;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % n] ?? p;
    area += p[0] * q[1] - q[0] * p[1];
  });
  pts.forEach((p, i) => {
    const a = pts[(i + n - 1) % n] ?? p,
      b = pts[(i + 1) % n] ?? p,
      la = Math.hypot(a[0] - p[0], a[1] - p[1]),
      lb = Math.hypot(b[0] - p[0], b[1] - p[1]),
      giro = ((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) * Math.sign(area);
    if (giro <= 1e-9 || la < 2.2 * r || lb < 2.2 * r || (solo && !solo(i))) return void out.push(p);
    const da: [number, number] = [(a[0] - p[0]) / la, (a[1] - p[1]) / la],
      db: [number, number] = [(b[0] - p[0]) / lb, (b[1] - p[1]) / lb];
    // Curva cuadrática entre los dos puntos de tangencia: a esta escala no se distingue de un arco.
    for (const t of [0, 1 / 3, 2 / 3, 1]) {
      const k0 = (1 - t) * (1 - t),
        k2 = t * t;
      out.push([p[0] + da[0] * r * k0 + db[0] * r * k2, p[1] + da[1] * r * k0 + db[1] * r * k2]);
    }
  });
  return out;
}

const formaDe = (pts: [number, number][]) =>
  new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));

/** UV en metros según hacia dónde mira cada triángulo: la textura no se estira en ninguna cara ni cambia de escala. */
function uvMetros(g: THREE.BufferGeometry) {
  const p = g.getAttribute("position"),
    n = g.getAttribute("normal"),
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const nx = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2)),
      ny = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2)),
      nz = Math.abs(n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2));
    for (let j = i; j < i + 3; j++) {
      const [a, b] =
        ny >= nx && ny >= nz
          ? [p.getZ(j), p.getX(j)]
          : nx >= nz
            ? [p.getZ(j), p.getY(j)]
            : [p.getX(j), p.getY(j)];
      uv[j * 2] = a;
      uv[j * 2 + 1] = b;
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/** Lleva una extrusión a su lugar y, si el cambio de ejes la da vuelta, invierte los triángulos. */
function ubicar(g: THREE.BufferGeometry, matriz: THREE.Matrix4): THREE.BufferGeometry {
  const s = g.index ? g.toNonIndexed() : g;
  s.applyMatrix4(matriz);
  if (matriz.determinant() < 0) {
    for (const nombre of ["position", "normal"]) {
      const a = s.getAttribute(nombre) as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i += 3) {
        const [x, y, z] = [a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)];
        a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2));
        a.setXYZ(i + 2, x, y, z);
      }
    }
  }
  uvMetros(s);
  if (s !== g) g.dispose();
  return s;
}

/** Extrusión con los cantos redondeados que mide exactamente `largo` y no se sale del contorno. */
function extrusion(forma: THREE.Shape, largo: number, canto: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(forma, {
    depth: largo - 2 * canto,
    steps: 1,
    curveSegments: 6,
    bevelEnabled: canto > 0,
    bevelThickness: canto,
    bevelSize: canto,
    bevelOffset: -canto,
    bevelSegments: 3,
  });
  g.translate(0, 0, canto);
  return g;
}

/** Contorno en planta (u, v) extruido de y0 a y1. */
export function enPlanta(
  boca: Boca,
  forma: THREE.Shape,
  y0: number,
  y1: number,
  canto = 0,
): THREE.BufferGeometry {
  // x = boca·(v − 0,45); y = extrusión; z = u
  const m = new THREE.Matrix4().set(
    0,
    boca,
    0,
    (-boca * D.profundidad) / 2,
    0,
    0,
    1,
    y0,
    1,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
  );
  return ubicar(extrusion(forma, y1 - y0, canto), m);
}
/** Contorno de frente (u, y) extruido en la profundidad, de v0 a v1. */
export function deFrente(
  boca: Boca,
  forma: THREE.Shape,
  v0: number,
  v1: number,
  canto = 0,
): THREE.BufferGeometry {
  const m = new THREE.Matrix4().set(
    0,
    0,
    boca,
    boca * (v0 - D.profundidad / 2),
    0,
    1,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    0,
    0,
    1,
  );
  return ubicar(extrusion(forma, v1 - v0, canto), m);
}
/** Perfil transversal (v, y) extruido a lo largo, de u0 a u1. */
export function deCostado(
  boca: Boca,
  forma: THREE.Shape,
  u0: number,
  u1: number,
  canto = 0,
): THREE.BufferGeometry {
  const m = new THREE.Matrix4().set(
    boca,
    0,
    0,
    (-boca * D.profundidad) / 2,
    0,
    1,
    0,
    0,
    0,
    0,
    1,
    u0,
    0,
    0,
    0,
    1,
  );
  return ubicar(extrusion(forma, u1 - u0, canto), m);
}

/** Cuadrilátero suelto con normal dada (el orden de los vértices no importa). */
export function paneles(
  boca: Boca,
  quads: { p: [V3, V3, V3, V3]; n: V3 }[],
  color?: (p: V3) => [number, number, number],
): THREE.BufferGeometry {
  const m = nuevaMalla(),
    blanco = (): [number, number, number] => [1, 1, 1];
  for (const q of quads) {
    const [a, b, c, d] = q.p.map((p): Vert => ({ p, n: q.n, uv: [0, 0] })) as [
      Vert,
      Vert,
      Vert,
      Vert,
    ];
    triangulo(m, boca, a, b, c, color ?? blanco);
    triangulo(m, boca, a, c, d, color ?? blanco);
  }
  const g = aGeometria(m);
  uvMetros(g);
  if (!color) g.deleteAttribute("color");
  return g;
}

export function unir(partes: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const planas = partes.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(planas, false);
  for (const g of planas) g.dispose();
  for (const g of partes) g.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/** Dimensiones de la bacha en planta: rectángulo de la abertura de la losa. */
export const BACHA = {
  u0: 0.53,
  u1: 0.53 + D.bachaAncho,
  v0: (D.profundidad - D.bachaFondo) / 2,
  v1: (D.profundidad + D.bachaFondo) / 2,
} as const;

const RETIRO_BASE = 0.03; // la losa vuela 3 cm sobre la base al frente: hace la sombra que separa las dos piezas
const RETIRO_COSTADO = 0.012;
/** Radio del canto de la losa. */
const CANTO_LOSA = 0.007;

/** Base de mampostería revocada: muro de atrás y tres pilares en una sola pieza (los nichos son los huecos entre ellos). */
export function geometriaBase(boca: Boca, lift: number): THREE.BufferGeometry {
  const m = D.muro,
    r = RETIRO_COSTADO,
    f = D.profundidad - RETIRO_BASE,
    { U0, HOGAR_U0, U1 } = C,
    planta: [number, number][] = [
      [r, r],
      [U1 - r, r],
      [U1 - r, f],
      [U1 - m, f],
      [U1 - m, m],
      [HOGAR_U0, m],
      [HOGAR_U0, f],
      [U0, f],
      [U0, m],
      [m, m],
      [m, f],
      [r, f],
    ];
  return enPlanta(
    boca,
    formaDe(redondear(planta, 0.012)),
    -D.enterrado,
    D.alturaMesada - D.espesorLosa + lift + 0.004,
  );
}

/** Losa de hormigón: piso del hogar, frente y mesada en una sola pieza, con el hueco de la bacha. */
export function geometriaLosa(boca: Boca, conBacha: boolean): THREE.BufferGeometry {
  const forma = formaDe(
    redondear(
      [
        [0, 0],
        [D.anchoTotal, 0],
        [D.anchoTotal, D.profundidad],
        [0, D.profundidad],
      ],
      0.012,
    ),
  );
  if (conBacha) {
    const b = BACHA,
      e = 0.004;
    forma.holes.push(
      new THREE.Path(
        redondear(
          [
            [b.u0 - e, b.v0 - e],
            [b.u1 + e, b.v0 - e],
            [b.u1 + e, b.v1 + e],
            [b.u0 - e, b.v1 + e],
          ],
          0.02,
        ).map(([x, y]) => new THREE.Vector2(x, y)),
      ),
    );
  }
  return enPlanta(boca, forma, D.alturaMesada - D.espesorLosa, D.alturaMesada, CANTO_LOSA);
}

/** Respaldo de la mesada, contra el fondo: 18 cm de alto, con el canto de arriba redondeado. */
export function geometriaRespaldo(boca: Boca): THREE.BufferGeometry {
  const y0 = D.alturaMesada - 0.006,
    y1 = D.alturaMesada + 0.18;
  return deCostado(
    boca,
    formaDe(
      redondear(
        [
          [0.002, y0],
          [0.05, y0],
          [0.05, y1],
          [0.002, y1],
        ],
        0.007,
        (i) => i >= 2,
      ),
    ),
    0.002,
    C.U0 - 0.001,
    0.005,
  );
}

/** Normal de un cuadrilátero, orientada hacia el lado de `hacia`. */
function normalDe(p: [V3, V3, V3, V3], hacia: V3): V3 {
  const a: V3 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]],
    b: V3 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]],
    n = unitario([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
  return n[0] * hacia[0] + n[1] * hacia[1] + n[2] * hacia[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
}

/** Tapa maciza de la chimenea: losa con vuelo y cuatro aguas mínimas arriba, para que la lluvia no quede. */
export function geometriaTapa(boca: Boca): THREE.BufferGeometry {
  const o = D.tapaVuelo,
    caidaAgua = 0.016,
    y = C.TOPE - caidaAgua,
    [u0, u1, v0, v1] = [C.UC - o, C.U1 + o, -o, C.V1 + o],
    losa = enPlanta(
      boca,
      formaDe(
        redondear(
          [
            [u0, v0],
            [u1, v0],
            [u1, v1],
            [u0, v1],
          ],
          0.012,
        ),
      ),
      C.TAPA_Y,
      y,
      0.007,
    ),
    e = 0.012,
    esq: V3[] = [
      [u0 + e, y - 0.0005, v0 + e],
      [u1 - e, y - 0.0005, v0 + e],
      [u1 - e, y - 0.0005, v1 - e],
      [u0 + e, y - 0.0005, v1 - e],
    ],
    um = (u0 + u1) / 2,
    cumbre: [V3, V3] = [
      [um, C.TOPE, v0 + (u1 - u0) / 2],
      [um, C.TOPE, v1 - (u1 - u0) / 2],
    ],
    aguas: [V3, V3, V3, V3][] = [
      [esq[0]!, esq[1]!, cumbre[0], cumbre[0]],
      [esq[1]!, esq[2]!, cumbre[1], cumbre[0]],
      [esq[2]!, esq[3]!, cumbre[1], cumbre[1]],
      [esq[3]!, esq[0]!, cumbre[0], cumbre[1]],
    ];
  return unir([
    losa,
    paneles(
      boca,
      aguas.map((p) => ({ p, n: normalDe(p, [0, 1, 0]) })),
    ),
  ]);
}

/** Cámara de humo y conducto: superficies que miran hacia adentro, oscuras hacia arriba. */
export function geometriaCamara(boca: Boca): THREE.BufferGeometry {
  const pts = contornoCamara(),
    // Detrás de la cama de mortero: en el mismo plano que las tejuelas, tapaba las hiladas del fondo que siguen dentro de la campana.
    v0 = C.FONDO + D.refractario - 0.006,
    v1 = C.V1 - ESPESOR_FRENTE,
    quads: { p: [V3, V3, V3, V3]; n: V3 }[] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length] ?? p,
      l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
      dentro: V3 = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l, 0];
    if (i === 0) return; // la boca queda abierta
    quads.push({
      p: [
        [p[0], p[1], v0],
        [q[0], q[1], v0],
        [q[0], q[1], v1],
        [p[0], p[1], v1],
      ],
      n: dentro,
    });
  });
  const humo = (p: V3): [number, number, number] => {
    const k = 0.2 * (1 - Math.min(1, Math.max(0, (p[1] - C.BOCA_Y) / 0.4)) * 0.85);
    return [k, k * 0.95, k * 0.9];
  };
  const tapas = [v0, v1].map((v, i) => {
    const m = nuevaMalla(),
      n: V3 = [0, 0, i === 0 ? 1 : -1],
      tri = THREE.ShapeUtils.triangulateShape(
        pts.map(([a, b]) => new THREE.Vector2(a, b)),
        [],
      );
    for (const t of tri) {
      const [a, b, c] = t.map((k): Vert => ({ p: [pts[k]![0], pts[k]![1], v], n, uv: [0, 0] })) as [
        Vert,
        Vert,
        Vert,
      ];
      triangulo(m, boca, a, b, c, humo);
    }
    const g = aGeometria(m);
    uvMetros(g);
    return g;
  });
  // El conducto que se ve entre los pilares, bajo la tapa: un hueco oscuro en el cuerpo de la chimenea.
  const a = 0.13,
    [u0, u1, f0, f1] = [C.UC + a, C.U1 - a, a, C.V1 - a],
    y1 = C.RESPIRADERO_Y + 0.001,
    y0 = y1 - 0.45,
    pared = (p: [V3, V3, V3, V3], n: V3) => ({ p, n });
  const tubo = paneles(
    boca,
    [
      pared(
        [
          [u0, y0, f0],
          [u0, y1, f0],
          [u0, y1, f1],
          [u0, y0, f1],
        ],
        [1, 0, 0],
      ),
      pared(
        [
          [u1, y0, f0],
          [u1, y1, f0],
          [u1, y1, f1],
          [u1, y0, f1],
        ],
        [-1, 0, 0],
      ),
      pared(
        [
          [u0, y0, f0],
          [u1, y0, f0],
          [u1, y1, f0],
          [u0, y1, f0],
        ],
        [0, 0, 1],
      ),
      pared(
        [
          [u0, y0, f1],
          [u1, y0, f1],
          [u1, y1, f1],
          [u0, y1, f1],
        ],
        [0, 0, -1],
      ),
      pared(
        [
          [u0, y0, f0],
          [u1, y0, f0],
          [u1, y0, f1],
          [u0, y0, f1],
        ],
        [0, 1, 0],
      ),
    ],
    (p) => {
      const k = p[1] > y0 + 0.2 ? 0.2 : 0.03;
      return [k, k, k];
    },
  );
  return unir([paneles(boca, quads, humo), ...tapas, tubo]);
}

/** Corona de la chimenea, alrededor del conducto, bajo los pilares. */
function corona(boca: Boca, d: number): THREE.BufferGeometry {
  const a = 0.126, // vuela 4 mm sobre el conducto (0,13)
    forma = formaDe([
      [C.UC + d, d],
      [C.U1 - d, d],
      [C.U1 - d, C.V1 - d],
      [C.UC + d, C.V1 - d],
    ]);
  forma.holes.push(
    new THREE.Path(
      [
        [C.UC + a, a],
        [C.UC + a, C.V1 - a],
        [C.U1 - a, C.V1 - a],
        [C.U1 - a, a],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
    ),
  );
  return enPlanta(boca, forma, C.RESPIRADERO_Y - 0.02, C.RESPIRADERO_Y);
}

/**
 * Cuerpo macizo con la boca abierta. Con `d` > 0 es el mortero que se ve en las juntas (hundido respecto del ladrillo); con
 * `canto` > 0, el cuerpo revocado, de aristas redondeadas.
 */
function cuerpo(boca: Boca, d: number, jamba: number, canto: number): THREE.BufferGeometry {
  const base = contornoCuerpo(d, 0.03, jamba),
    pts = canto > 0 ? redondear(base, canto, (i) => base[i]![1] > C.LOSA) : base,
    g = deFrente(boca, formaDe(pts), d, C.V1 - d, canto),
    p = g.getAttribute("position"),
    n = g.getAttribute("normal"),
    quedan: number[] = [],
    // Las tres caras interiores de la boca: las tapa el refractario; el cielo se abre hacia la cámara de humo.
    enBoca = (i: number) => {
      const z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3,
        y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3,
        x = Math.abs(p.getX(i) - p.getX(i + 1)) + Math.abs(p.getX(i) - p.getX(i + 2));
      return (
        x > 0.4 &&
        y < C.BOCA_Y + 0.02 &&
        z > C.U0 + jamba - 0.02 &&
        z < C.U1 - jamba + 0.02 &&
        Math.abs(n.getX(i)) < 0.5
      );
    };
  // El cuerpo y la losa están a plomo: baja solo hasta donde empieza el frente recto de la losa, así ninguna cara pisa a la otra.
  const pie = C.LOSA - CANTO_LOSA;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < pie) p.setY(i, pie);
  for (let i = 0; i < p.count; i += 3) if (!enBoca(i)) quedan.push(i, i + 1, i + 2);
  g.setIndex(quedan);
  const cuerpoSinBoca = g.toNonIndexed();
  g.dispose();
  const a = C.U0 + jamba - d,
    b = C.U1 - jamba + d,
    y = C.BOCA_Y + d,
    v0 = C.V1 - ESPESOR_FRENTE,
    v1 = C.V1 - d - canto,
    e = canto + 0.002;
  const extra = paneles(boca, [
    // Cielo del dintel, hasta la cámara de humo, y las dos mejillas de la boca, que asoman por delante del refractario.
    {
      p: [
        [a, y, v0],
        [b, y, v0],
        [b, y, v1],
        [a, y, v1],
      ],
      n: [0, -1, 0],
    },
    {
      p: [
        [a, pie, v0],
        [a, pie, v1],
        [a, y, v1],
        [a, y, v0],
      ],
      n: [1, 0, 0],
    },
    {
      p: [
        [b, pie, v0],
        [b, pie, v1],
        [b, y, v1],
        [b, y, v0],
      ],
      n: [-1, 0, 0],
    },
    // Fondo: la extrusión atraviesa el cuerpo; por atrás el muro es entero.
    {
      p: [
        [a - e, pie, d - 0.0004],
        [b + e, pie, d - 0.0004],
        [b + e, y + e, d - 0.0004],
        [a - e, y + e, d - 0.0004],
      ],
      n: [0, 0, -1],
    },
  ]);
  return unir([cuerpoSinBoca, extra, corona(boca, d)]);
}

/** Mortero de las juntas (terminación ladrillo visto): el cuerpo, 6 mm detrás de la cara de los ladrillos. */
export const geometriaMortero = (boca: Boca) =>
  unir([cuerpo(boca, JUNTA_HUNDIDA, LADRILLO.ancho + 0.004, 0), relleno(boca)]);

/** Mortero detrás del refractario y entre los ladrillos del remate y de los pilares. */
function relleno(boca: Boca): THREE.BufferGeometry {
  const du = C.UC - C.U0,
    dy = D.campanaAltoChimenea - D.campanaAltoBorde,
    l = Math.hypot(du, dy),
    [tx, ty] = [du / l, dy / l],
    [nx, ny] = [-ty, tx],
    o = REMATE.goteo - 0.006,
    h = REMATE.espesor - 0.007,
    // La junta queda hundida en las dos caras del remate: arriba y en el vuelo, que se ve desde abajo.
    b = 0.004,
    perfil: [number, number][] = [
      [C.U0 - tx * o + nx * b, D.campanaAltoBorde - ty * o + ny * b],
      [C.UC + 0.02 + nx * b, D.campanaAltoChimenea + 0.02 * (dy / du) + ny * b],
      [C.UC + 0.02 + nx * h, D.campanaAltoChimenea + 0.02 * (dy / du) + ny * h],
      [C.U0 - tx * o + nx * h, D.campanaAltoBorde - ty * o + ny * h],
    ];
  const partes = [
    deFrente(boca, formaDe(perfil), -REMATE.vuelo + 0.006, C.V1 + REMATE.vuelo - 0.006),
  ];
  const p = D.respiraderoPilar,
    e = 0.005;
  for (const u of [C.UC, C.U1 - p])
    for (const v of [0, C.V1 - p])
      partes.push(
        enPlanta(
          boca,
          formaDe([
            [u + e, v + e],
            [u + p - e, v + e],
            [u + p - e, v + p - e],
            [u + e, v + p - e],
          ]),
          C.RESPIRADERO_Y - 0.002,
          C.TAPA_Y + 0.002,
        ),
      );
  return unir(partes);
}

/** Cama de mortero de las tejuelas: fondo, costados y piso, apenas detrás de la cara del refractario. */
export function geometriaCama(boca: Boca): THREE.BufferGeometry {
  const y0 = C.LOSA + D.pisoHogar,
    y1 = C.BOCA_Y,
    v0 = C.FONDO + D.refractario,
    v1 = C.V1 - 0.02,
    r = 0.0035,
    [a, b] = [C.HOGAR_U0, C.HOGAR_U1],
    alto = y1 + 0.24,
    // A los costados sigue un poco detrás de la cámara: si terminaran a la misma altura quedaría una rendija al mirar hacia arriba.
    lado = y1 + 0.02,
    e = D.refractario;
  const g = paneles(
    boca,
    [
      {
        p: [
          [a - r, y0 - r, v0 - r],
          [b + r, y0 - r, v0 - r],
          [b + r, alto, v0 - r],
          [a - r, alto, v0 - r],
        ],
        n: [0, 0, 1],
      },
      {
        p: [
          [a - r, y0 - r, v0 - r],
          [a - r, lado, v0 - r],
          [a - r, lado, v1],
          [a - r, y0 - r, v1],
        ],
        n: [1, 0, 0],
      },
      {
        p: [
          [b + r, y0 - r, v0 - r],
          [b + r, lado, v0 - r],
          [b + r, lado, v1],
          [b + r, y0 - r, v1],
        ],
        n: [-1, 0, 0],
      },
      {
        p: [
          [a - r, y0 - r, v0 - r],
          [b + r, y0 - r, v0 - r],
          [b + r, y0 - r, v1],
          [a - r, y0 - r, v1],
        ],
        n: [0, 1, 0],
      },
      // Cantos en la boca.
      {
        p: [
          [a - e - 0.016, C.LOSA, v1],
          [a, C.LOSA, v1],
          [a, y1, v1],
          [a - e - 0.016, y1, v1],
        ],
        n: [0, 0, 1],
      },
      {
        p: [
          [b, C.LOSA, v1],
          [b + e + 0.016, C.LOSA, v1],
          [b + e + 0.016, y1, v1],
          [b, y1, v1],
        ],
        n: [0, 0, 1],
      },
      {
        p: [
          [a, C.LOSA, v1],
          [b, C.LOSA, v1],
          [b, y0 - r, v1],
          [a, y0 - r, v1],
        ],
        n: [0, 0, 1],
      },
    ],
    (p) => {
      const k = 1 - hollin(p[0], p[1], p[2]) * 0.92;
      return [k, k, k * 0.96];
    },
  );
  return g;
}

/** Cuerpo revocado: una sola pieza de aristas redondeadas, con los pilares de la chimenea. */
export function geometriaRevoque(boca: Boca): THREE.BufferGeometry {
  const p = D.respiraderoPilar,
    r = 0.012,
    partes = [cuerpo(boca, 0, D.muro - D.refractario, r)];
  for (const u of [C.UC, C.U1 - p])
    for (const v of [0, C.V1 - p])
      partes.push(
        enPlanta(
          boca,
          formaDe(
            redondear(
              [
                [u, v],
                [u + p, v],
                [u + p, v + p],
                [u, v + p],
              ],
              0.01,
            ),
          ),
          C.RESPIRADERO_Y - 0.03,
          C.TAPA_Y + 0.004,
        ),
      );
  return unir(partes);
}

/** Remate de la caída en hormigón (terminación revoque): una losa fina que vuela y gotea lejos del muro. */
export function geometriaCupertina(boca: Boca): THREE.BufferGeometry {
  const du = C.UC - C.U0,
    dy = D.campanaAltoChimenea - D.campanaAltoBorde,
    l = Math.hypot(du, dy),
    [tx, ty] = [du / l, dy / l],
    [nx, ny] = [-ty, tx],
    o = REMATE.goteo,
    h = REMATE.espesor,
    hasta = C.UC + 0.02,
    // Por arriba termina a plomo contra la chimenea.
    enPared = (d: number) => D.campanaAltoBorde + ((hasta - C.U0) / du) * dy + d / tx,
    perfil: [number, number][] = [
      [C.U0 - tx * o, D.campanaAltoBorde - ty * o],
      [hasta, enPared(0)],
      [hasta, enPared(h)],
      [C.U0 - tx * o + nx * h, D.campanaAltoBorde - ty * o + ny * h],
    ];
  return deFrente(
    boca,
    formaDe(redondear(perfil, 0.008, (i) => i === 0 || i === 3)),
    -REMATE.vuelo,
    C.V1 + REMATE.vuelo,
    0.007,
  );
}

/** Perfil de acero que sostiene los ladrillos parados del dintel: apoya en las dos jambas y se ve apenas desde abajo. */
export function geometriaDintel(boca: Boca): THREE.BufferGeometry {
  const y = C.BOCA_Y,
    [a, b] = [C.U0 + 0.03, C.U1 - 0.03];
  return unir([
    enPlanta(
      boca,
      formaDe([
        [a, C.V1 - ESPESOR_FRENTE],
        [b, C.V1 - ESPESOR_FRENTE],
        [b, C.V1 - 0.007],
        [a, C.V1 - 0.007],
      ]),
      y - 0.001,
      y + 0.005,
      0.001,
    ),
    enPlanta(
      boca,
      formaDe([
        [a, C.V1 - ESPESOR_FRENTE],
        [b, C.V1 - ESPESOR_FRENTE],
        [b, C.V1 - ESPESOR_FRENTE + 0.006],
        [a, C.V1 - ESPESOR_FRENTE + 0.006],
      ]),
      y,
      y + 0.06,
    ),
  ]);
}

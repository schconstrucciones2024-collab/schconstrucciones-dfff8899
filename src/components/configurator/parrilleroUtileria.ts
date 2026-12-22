import * as THREE from "three";
import { PARRILLERO_DIMS as D } from "@/config/parrillero";
import { MURO_FONDO } from "@/config/parrilleroGeometry";
import type { V3 } from "@/config/parrilleroAparejo";
import {
  aGeometria,
  azar,
  nuevaMalla,
  triangulo,
  unir,
  type Boca,
  type Malla,
  type Vert,
} from "./parrilleroGeometria";

/**
 * Parrilla, brasero, brasas y leña: utilería ilustrativa para entender cómo se usa el hogar. No forma parte del parrillero que se
 * cotiza (ver `noIncluye` en config/parrillero.ts); se muestra solo si la persona la activa.
 *
 * Marco del parrillero: `u` a lo largo de los 3 m, `v` del fondo a la boca, `y` hacia arriba desde la base.
 */
const HOGAR = {
  u0: D.muro + D.mesadaLargo + D.muro,
  u1: D.muro + D.mesadaLargo + D.muro + D.hogarAncho,
  v0: MURO_FONDO + D.refractario,
  piso: D.alturaMesada + D.pisoHogar,
} as const;

/** Brasero a un lado y parrilla en el resto, con aire contra las paredes. */
const BRASERO = {
  u0: HOGAR.u0 + 0.05,
  u1: HOGAR.u0 + 0.37,
  v0: HOGAR.v0 + 0.1,
  v1: HOGAR.v0 + 0.5,
  y0: HOGAR.piso + 0.08,
  y1: HOGAR.piso + 0.31,
} as const;
const PARRILLA = {
  u0: HOGAR.u0 + 0.43,
  u1: HOGAR.u1 - 0.05,
  v0: HOGAR.v0 + 0.06,
  v1: HOGAR.v0 + 0.56,
  atras: HOGAR.piso + 0.25,
  frente: HOGAR.piso + 0.17,
} as const;

const X = (boca: Boca, v: number) => boca * (v - D.profundidad / 2);

/** Varilla entre dos puntos (u, y, v). */
function varilla(boca: Boca, a: V3, b: V3, r: number, lados = 7): THREE.BufferGeometry {
  const pa = new THREE.Vector3(X(boca, a[2]), a[1], a[0]),
    pb = new THREE.Vector3(X(boca, b[2]), b[1], b[0]),
    d = pb.clone().sub(pa),
    g = new THREE.CylinderGeometry(r, r, d.length(), lados, 1);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()),
  );
  g.translate((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, (pa.z + pb.z) / 2);
  return g;
}

/** Perfil rectangular entre dos puntos, con la cara de arriba horizontal a lo ancho. */
function perfil(boca: Boca, a: V3, b: V3, ancho: number, alto: number): THREE.BufferGeometry {
  const pa = new THREE.Vector3(X(boca, a[2]), a[1], a[0]),
    pb = new THREE.Vector3(X(boca, b[2]), b[1], b[0]),
    d = pb.clone().sub(pa),
    z = d.clone().normalize(),
    arriba = Math.abs(z.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0),
    x = new THREE.Vector3().crossVectors(arriba, z).normalize(),
    g = new THREE.BoxGeometry(ancho, alto, d.length());
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
  g.translate((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, (pa.z + pb.z) / 2);
  return g;
}

/** Parrilla de varillas sobre un marco con patas, apenas inclinada hacia la boca, con su canaleta para la grasa. */
export function geometriaParrilla(boca: Boca): THREE.BufferGeometry {
  const { u0, u1, v0, v1, atras, frente } = PARRILLA,
    n = Math.round((u1 - u0 - 0.04) / 0.018),
    partes = [
      perfil(boca, [u0, atras, v0], [u1, atras, v0], 0.022, 0.03),
      perfil(boca, [u0, frente, v1], [u1, frente, v1], 0.022, 0.03),
      perfil(boca, [u0 + 0.011, atras, v0], [u0 + 0.011, frente, v1], 0.022, 0.03),
      perfil(boca, [u1 - 0.011, atras, v0], [u1 - 0.011, frente, v1], 0.022, 0.03),
      // canaleta de la grasa: fondo y labio
      perfil(
        boca,
        [u0, frente - 0.022, v1 + 0.032],
        [u1, frente - 0.022, v1 + 0.032],
        0.042,
        0.004,
      ),
      perfil(
        boca,
        [u0, frente - 0.008, v1 + 0.052],
        [u1, frente - 0.008, v1 + 0.052],
        0.004,
        0.032,
      ),
      ...[u0 + 0.011, u1 - 0.011].flatMap((u) => [
        perfil(boca, [u, HOGAR.piso, v0], [u, atras, v0], 0.022, 0.022),
        perfil(boca, [u, HOGAR.piso, v1], [u, frente, v1], 0.022, 0.022),
      ]),
    ];
  for (let i = 0; i <= n; i++) {
    const u = u0 + 0.02 + ((u1 - u0 - 0.04) * i) / n;
    partes.push(varilla(boca, [u, atras + 0.018, v0], [u, frente + 0.018, v1], 0.0042, 6));
  }
  return unir(partes);
}

/** Brasero: canasto de varillas donde se quema la leña y del que caen las brasas. */
export function geometriaBrasero(boca: Boca): THREE.BufferGeometry {
  const { u0, u1, v0, v1, y0, y1 } = BRASERO,
    partes: THREE.BufferGeometry[] = [],
    esquinas: [number, number][] = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
  esquinas.forEach(([u, v], i) => {
    const [un, vn] = esquinas[(i + 1) % 4]!;
    for (const y of [y0, (y0 + y1) / 2, y1])
      partes.push(varilla(boca, [u, y, v], [un, y, vn], 0.006));
    partes.push(varilla(boca, [u, HOGAR.piso, v], [u, y1, v], 0.008));
    const n = Math.round(Math.hypot(un - u, vn - v) / 0.05);
    for (let k = 1; k < n; k++)
      partes.push(
        varilla(
          boca,
          [u + ((un - u) * k) / n, y0, v + ((vn - v) * k) / n],
          [u + ((un - u) * k) / n, y1, v + ((vn - v) * k) / n],
          0.005,
          6,
        ),
      );
  });
  for (let k = 1; k < 9; k++)
    partes.push(
      varilla(
        boca,
        [u0 + ((u1 - u0) * k) / 9, y0, v0],
        [u0 + ((u1 - u0) * k) / 9, y0, v1],
        0.006,
        6,
      ),
    );
  return unir(partes);
}

/** Contorno real de las dos puntas del atlas (radio en 24 direcciones, en fracción del recuadro). Lo imprime tools/texturas/lena.py. */
const PUNTAS = [
  [
    0.472, 0.461, 0.477, 0.459, 0.456, 0.449, 0.449, 0.462, 0.468, 0.448, 0.434, 0.452, 0.465,
    0.471, 0.464, 0.459, 0.45, 0.431, 0.436, 0.459, 0.443, 0.416, 0.423, 0.442,
  ],
  [
    0.467, 0.476, 0.461, 0.445, 0.43, 0.417, 0.424, 0.431, 0.456, 0.463, 0.447, 0.418, 0.459, 0.466,
    0.456, 0.434, 0.423, 0.411, 0.414, 0.418, 0.409, 0.431, 0.439, 0.442,
  ],
] as const;
const LADOS = 24,
  MEDIO = PUNTAS.map((p) => p.reduce((s, r) => s + r, 0) / LADOS);

type Tronco = {
  /** Eje: de `a` a `b`, en (u, y, v). */
  a: V3;
  b: V3;
  r: number;
  semilla: number;
  /** 1 = madera; menos = quemado (más oscuro). */
  luz: number;
};

/** Tronco con su corteza y las dos puntas cortadas: la sección sigue el contorno de la foto de la punta. */
function agregarTronco(m: Malla, boca: Boca, t: Tronco) {
  const rnd = azar(t.semilla),
    cual = rnd() < 0.72 ? 0 : 1,
    radios = PUNTAS[cual]!,
    giro = rnd() * Math.PI * 2,
    corrido = rnd() * 0.25,
    tono = t.luz * (0.82 + rnd() * 0.3),
    a = new THREE.Vector3(...t.a),
    b = new THREE.Vector3(...t.b),
    eje = b.clone().sub(a),
    largo = eje.length(),
    w = eje.clone().normalize(),
    e1 = new THREE.Vector3()
      .crossVectors(
        Math.abs(w.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0),
        w,
      )
      .normalize(),
    e2 = new THREE.Vector3().crossVectors(w, e1),
    fino = 0.9 + rnd() * 0.08,
    anillos = 3,
    v3 = (v: THREE.Vector3): V3 => [v.x, v.y, v.z],
    en = (k: number, i: number) => {
      const f = k / anillos,
        th = giro + (i / LADOS) * Math.PI * 2,
        R =
          ((t.r * radios[i % LADOS]!) / MEDIO[cual]!) *
          (1 + (fino - 1) * f) *
          (1 + 0.025 * Math.sin(3 * th + f * 5 + giro)),
        n = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th));
      return { p: a.clone().addScaledVector(eje, f).addScaledVector(n, R), n };
    },
    gris = (): [number, number, number] => [tono, tono, tono];
  for (let k = 0; k < anillos; k++)
    for (let i = 0; i < LADOS; i++) {
      const q = [en(k, i), en(k, i + 1), en(k + 1, i + 1), en(k + 1, i)].map(
        ({ p, n }, j): Vert => {
          const f = (k + (j > 1 ? 1 : 0)) / anillos,
            s = (i + (j === 1 || j === 2 ? 1 : 0)) / LADOS;
          return { p: v3(p), n: v3(n), uv: [corrido + (f * largo) / 0.9, 0.004 + s * 0.492] };
        },
      ) as [Vert, Vert, Vert, Vert];
      triangulo(m, boca, q[0], q[1], q[2], gris);
      triangulo(m, boca, q[0], q[2], q[3], gris);
    }
  for (const k of [0, anillos]) {
    const n = v3(w.clone().multiplyScalar(k ? 1 : -1)),
      c: Vert = { p: v3(k ? b : a), n, uv: [0.25 + 0.5 * cual, 0.75] },
      borde = Array.from({ length: LADOS }, (_, i): Vert => {
        const th = (i / LADOS) * Math.PI * 2,
          R = radios[i]! * 0.5;
        return {
          p: v3(en(k, i).p),
          n,
          uv: [0.25 + 0.5 * cual + Math.cos(th) * R, 0.75 + Math.sin(th) * R],
        };
      });
    for (let i = 0; i < LADOS; i++) triangulo(m, boca, c, borde[i]!, borde[(i + 1) % LADOS]!, gris);
  }
}

/** Pila de leña en el nicho de abajo del hogar: cada tronco baja hasta el hueco más bajo que encuentra, como una pila de verdad. */
export function pilaDeLena(): Tronco[] {
  const rnd = azar(7301),
    u0 = HOGAR.u0 + 0.02,
    u1 = HOGAR.u1 - 0.02,
    puestos: { u: number; y: number; r: number }[] = [],
    out: Tronco[] = [];
  for (let k = 0; k < 60; k++) {
    const r = 0.034 + rnd() * 0.03;
    let mejor: { u: number; y: number } | null = null;
    for (let i = 0; i <= 90; i++) {
      const u = u0 + r + ((u1 - u0 - 2 * r) * i) / 90;
      let y = r;
      for (const p of puestos) {
        const d = Math.abs(u - p.u),
          s = r + p.r;
        if (d < s) y = Math.max(y, p.y + Math.sqrt(s * s - d * d));
      }
      if (!mejor || y < mejor.y - 1e-6) mejor = { u, y };
    }
    if (!mejor || mejor.y + r > 0.46) continue;
    puestos.push({ ...mejor, r });
    const v0 = D.muro + 0.05 + rnd() * 0.04,
      largo = 0.58 + rnd() * 0.05;
    out.push({
      a: [mejor.u, mejor.y, v0],
      b: [mejor.u, mejor.y, v0 + largo],
      r: r * 0.985,
      semilla: 900 + k,
      luz: 1,
    });
  }
  return out;
}

export function geometriaLena(boca: Boca): THREE.BufferGeometry {
  const m = nuevaMalla();
  for (const t of pilaDeLena()) agregarTronco(m, boca, t);
  // Leña quemándose en el brasero: ya tomada por el fuego, casi negra.
  const { u0, u1, v0, v1, y0 } = BRASERO,
    c = (u0 + u1) / 2;
  const fuego: [V3, V3, number][] = [
    [[u0 + 0.06, y0 + 0.045, v0 + 0.03], [u0 + 0.08, y0 + 0.045, v1 - 0.03], 0.034],
    [[c + 0.01, y0 + 0.04, v0 + 0.02], [c - 0.01, y0 + 0.04, v1 - 0.04], 0.03],
    [[u1 - 0.055, y0 + 0.045, v0 + 0.04], [u1 - 0.07, y0 + 0.045, v1 - 0.02], 0.036],
    [[u0 + 0.05, y0 + 0.108, v0 + 0.07], [u1 - 0.05, y0 + 0.114, v0 + 0.12], 0.032],
    [[u0 + 0.045, y0 + 0.112, v1 - 0.1], [u1 - 0.04, y0 + 0.106, v1 - 0.15], 0.03],
    [[c - 0.05, y0 + 0.17, v0 + 0.03], [c + 0.05, y0 + 0.166, v1 - 0.06], 0.03],
  ];
  fuego.forEach(([a, b, r], i) => agregarTronco(m, boca, { a, b, r, semilla: 70 + i, luz: 0.16 }));
  return aGeometria(m);
}

/** Camas de brasas: bajo la parrilla y bajo el brasero. */
const CAMAS = [
  {
    u0: PARRILLA.u0 + 0.05,
    u1: PARRILLA.u1 - 0.05,
    v0: PARRILLA.v0 + 0.05,
    v1: PARRILLA.v1 - 0.04,
    n: 210,
  },
  {
    u0: BRASERO.u0 + 0.03,
    u1: BRASERO.u1 - 0.02,
    v0: BRASERO.v0 + 0.03,
    v1: BRASERO.v1 - 0.03,
    n: 150,
  },
] as const;

/** Trozos de carbón, cada uno con su `calor` (0 = apagado, cubierto de ceniza): el material los pone al rojo (ver `brasas.ts`). */
export function geometriaBrasas(boca: Boca): THREE.BufferGeometry {
  const rnd = azar(4177),
    partes: THREE.BufferGeometry[] = [],
    q = new THREE.Quaternion(),
    e = new THREE.Euler();
  for (const c of CAMAS)
    for (let i = 0; i < c.n; i++) {
      const fu = rnd(),
        fv = rnd(),
        // Más altas y más calientes en el medio de la cama.
        centro = 1 - Math.min(1, Math.hypot(fu - 0.5, fv - 0.5) * 1.9),
        r = 0.009 + rnd() * 0.012,
        capa = rnd() * centro * 0.035,
        viva = rnd() < 0.42 + 0.4 * centro,
        forma = [0.75 + rnd() * 0.5, 0.6 + rnd() * 0.35, 0.75 + rnd() * 0.5] as const,
        giro = [rnd() * 6, rnd() * 6, rnd() * 6] as const,
        calor = (0.35 + 0.65 * rnd()) * (viva ? 1 : 0),
        g = new THREE.IcosahedronGeometry(r, 0);
      g.scale(...forma);
      g.applyQuaternion(q.setFromEuler(e.set(...giro)));
      g.translate(
        X(boca, c.v0 + (c.v1 - c.v0) * fv),
        HOGAR.piso + r * 0.55 + capa,
        c.u0 + (c.u1 - c.u0) * fu,
      );
      g.setAttribute(
        "calor",
        new THREE.BufferAttribute(
          new Float32Array(g.getAttribute("position").count).fill(calor),
          1,
        ),
      );
      partes.push(g);
    }
  return unir(partes);
}

/** Capa de ceniza sobre el piso del hogar, con el borde irregular; `color` trae en su cuarto valor cómo se desvanece hacia afuera. */
export function geometriaCeniza(boca: Boca): THREE.BufferGeometry {
  const partes = CAMAS.map((c, j) => {
    const n = 40,
      pos: number[] = [],
      col: number[] = [],
      idx: number[] = [],
      cu = (c.u0 + c.u1) / 2,
      cv = (c.v0 + c.v1) / 2;
    pos.push(X(boca, cv), HOGAR.piso + 0.006, cu);
    col.push(1, 1, 1, 1);
    // Dos anillos: hasta el primero la ceniza cubre el piso; de ahí al segundo se pierde.
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2,
        k = 1.08 + 0.1 * Math.sin(3 * a + j) + 0.06 * Math.sin(7 * a + 2 * j),
        // rectángulo de esquinas muy redondeadas
        s = 1 / Math.pow(Math.abs(Math.cos(a)) ** 3.2 + Math.abs(Math.sin(a)) ** 3.2, 1 / 3.2);
      for (const [e, alto, cubre] of [
        [0.7, 0.004, 1],
        [1, 0.0015, 0],
      ] as const) {
        pos.push(
          X(boca, Math.min(0.88, cv + ((c.v1 - c.v0) / 2) * Math.sin(a) * s * k * e)),
          HOGAR.piso + alto,
          cu + ((c.u1 - c.u0) / 2) * Math.cos(a) * s * Math.min(k, 1.1) * e,
        );
        col.push(1, 1, 1, cubre);
      }
      const p = 2 * i + 1,
        q = 2 * ((i + 1) % n) + 1;
      for (const [x, y, z] of [
        [0, p, q],
        [p, p + 1, q + 1],
        [p, q + 1, q],
      ] as const)
        idx.push(x, ...(boca === 1 ? [y, z] : [z, y]));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
  return unir(partes);
}

/** De dónde sale el resplandor de las brasas. */
export const luzBrasas = (boca: Boca): V3 => [
  X(boca, (PARRILLA.v0 + PARRILLA.v1) / 2),
  HOGAR.piso + 0.05,
  (PARRILLA.u0 + PARRILLA.u1) / 2 - 0.1,
];

import * as THREE from "three";
import type { Color } from "@/lib/pueblo";

/**
 * Con qué se arman las casas, los postes, los cercos y las barcas del pueblo: un acumulador de caras que las junta en pocas mallas.
 * Todo va con el mismo material (`puebloMaterial.ts`), así que lo que cambia de una pieza a otra viaja en cada vértice: la textura
 * (`capa`), el color con el que se tiñe, cuánto cielo ve y el centro de la construcción, para que se aparte entera de la vista.
 *
 * Se trabaja en el espacio de cada pieza: `a` hacia la derecha mirando su frente, `y` hacia arriba y `b` hacia adelante.
 */

/** Las texturas, en el orden de `tools/paisaje/pueblo.py`, y al final las terminaciones que no llevan foto. */
export const CAPA = {
  revoque: 0,
  quincha: 1,
  chapa: 2,
  madera: 3,
  ladrillo: 4,
  liso: 5,
  vidrio: 6,
} as const;
export type Capa = keyof typeof CAPA;
export type P3 = readonly [number, number, number];

/** Los tintes van de 0 a 2: aclaran u oscurecen la foto. Se guardan con la raíz, que cuida los tonos oscuros. */
export const TINTE_MAXIMO = 2;
/** Escala con la que se guardan el centro de cada construcción (en 1/64 m) y la distancia al techo (en 1/256 m). */
export const ESCALA_CENTRO = 64;
export const ESCALA_ALERO = 256;

const MUY_LEJOS = 60;

export class Malla {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly tinte: number[] = [];
  private readonly pieza: number[] = [];
  private readonly centro: number[] = [];
  private readonly alero: number[] = [];
  private readonly indice: number[] = [];
  // el lugar de la pieza: origen y los tres ejes
  private o: P3 = [0, 0, 0];
  private ea: P3 = [1, 0, 0];
  private ey: P3 = [0, 1, 0];
  private eb: P3 = [0, 0, 1];
  private c: P3 = [0, 0, 0];
  private radio = 0;
  private azar = 0;
  // el pincel
  private capa = 0;
  private color: P3 = [1, 1, 1];
  private luz = 0;
  private ao = 1;
  /** Cuántos pasos por delante de lo que tiene detrás se dibuja (0–2), para lo que va casi pegado a una pared. */
  delante = 0;
  private techo: ((u: number, y: number) => number) | null = null;
  private pendiente = 0;

  get vertices() {
    return this.pos.length / 3;
  }

  /** Empieza una pieza apoyada en (x, y, z), con el frente hacia (sen giro, cos giro) y recostada `escora` radianes. */
  en(x: number, y: number, z: number, giro: number, o: { escora?: number } = {}) {
    const c = Math.cos(giro),
      s = Math.sin(giro),
      ce = Math.cos(o.escora ?? 0),
      se = Math.sin(o.escora ?? 0);
    this.o = [x, y, z];
    this.ea = [c * ce, se, -s * ce];
    this.ey = [-c * se, ce, s * se];
    this.eb = [s, 0, c];
    return this;
  }
  /** Lo que se aparta de una vez: el centro y el radio de la construcción a la que pertenece la pieza. */
  parte(x: number, y: number, z: number, radio: number, azar: number) {
    this.c = [x, y, z];
    this.radio = radio;
    this.azar = Math.round(azar * 255);
    return this;
  }
  /** Con qué se pinta de acá en más. `ao`: cuánto cielo ve. `luz`: 1 = vidrio que de noche se enciende, 2 = farol. */
  pinta(capa: Capa, color: Color, ao = 1, luz = 0) {
    this.capa = CAPA[capa];
    this.color = color;
    this.ao = ao;
    this.luz = luz;
    return this;
  }
  /**
   * Las próximas caras son de una pared: a la sombra del alero. `alto` es el del techo a `u` metros del medio. En un piñón es el de la
   * punta, y `sube`, lo que baja por metro hacia los dos lados.
   */
  bajoTecho(alto: (u: number) => number, sube = 0) {
    this.techo = (u, y) => alto(u) - y;
    this.pendiente = sube;
    return this;
  }
  aCieloAbierto() {
    this.techo = null;
    this.pendiente = 0;
    return this;
  }

  /** Un vértice. Devuelve su número. */
  punto(p: P3, n: P3, u: number, v: number, ao = 1): number {
    const { o, ea, ey, eb } = this,
      [a, y, b] = p,
      [na, ny, nb] = n;
    this.pos.push(
      o[0] + a * ea[0] + y * ey[0] + b * eb[0],
      o[1] + a * ea[1] + y * ey[1] + b * eb[1],
      o[2] + a * ea[2] + y * ey[2] + b * eb[2],
    );
    this.nor.push(
      (na * ea[0] + ny * ey[0] + nb * eb[0]) * 127,
      (na * ea[1] + ny * ey[1] + nb * eb[1]) * 127,
      (na * ea[2] + ny * ey[2] + nb * eb[2]) * 127,
      0,
    );
    this.uv.push(u, v);
    for (const k of this.color) this.tinte.push(Math.sqrt(Math.min(k / TINTE_MAXIMO, 1)) * 255);
    this.tinte.push(Math.max(0, Math.min(1, this.ao * ao)) * 255);
    this.pieza.push(this.capa, this.luz, this.azar, this.delante);
    this.centro.push(
      this.c[0] * ESCALA_CENTRO,
      this.c[1] * ESCALA_CENTRO,
      this.c[2] * ESCALA_CENTRO,
      this.radio * ESCALA_CENTRO,
    );
    this.alero.push(
      Math.min(this.techo ? this.techo(u, y) : MUY_LEJOS, MUY_LEJOS) * ESCALA_ALERO,
      this.pendiente * ESCALA_ALERO,
    );
    return this.vertices - 1;
  }
  triangulo(i: number, j: number, k: number) {
    this.indice.push(i, j, k);
  }

  /**
   * Cuatro esquinas en sentido antihorario vistas desde afuera. La textura corre en metros: `u` de la primera a la segunda y `v` de la
   * primera a la cuarta, desde `u0`, `v0`. `ao`: por esquina.
   */
  cara(
    p: readonly [P3, P3, P3, P3],
    u0 = 0,
    v0 = 0,
    ao?: readonly [number, number, number, number],
  ) {
    const [p0, p1, p2, p3] = p,
      e1 = resta(p1, p0),
      e2 = resta(p3, p0),
      l1 = largo(e1),
      l2 = largo(e2),
      n = unitario(cruz(e1, resta(p2, p0).some(Boolean) ? resta(p2, p0) : e2));
    if (!l1 && !l2) return;
    // el resto de las esquinas, en los ejes de la cara (un rombo o un trapecio no se estiran)
    const x = l1 ? escala(e1, 1 / l1) : unitario(resta(p2, p3)),
      y = cruz(n, x),
      uvDe = (q: P3): [number, number] => {
        const d = resta(q, p0);
        return [u0 + punto(d, x), v0 + punto(d, y)];
      },
      i = [p0, p1, p2, p3].map((q, k) => this.punto(q, n, ...uvDe(q), ao?.[k] ?? 1)) as [
        number,
        number,
        number,
        number,
      ];
    this.indice.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }

  /** Caja recta. `caras`: suma de 1 derecha, 2 izquierda, 4 arriba, 8 abajo, 16 adelante y 32 atrás. */
  caja(
    a0: number,
    a1: number,
    y0: number,
    y1: number,
    b0: number,
    b1: number,
    caras: number = TODAS,
  ) {
    if (caras & 1)
      this.cara(
        [
          [a1, y0, b1],
          [a1, y0, b0],
          [a1, y1, b0],
          [a1, y1, b1],
        ],
        -b1,
        y0,
      );
    if (caras & 2)
      this.cara(
        [
          [a0, y0, b0],
          [a0, y0, b1],
          [a0, y1, b1],
          [a0, y1, b0],
        ],
        b0,
        y0,
      );
    if (caras & 4)
      this.cara(
        [
          [a0, y1, b1],
          [a1, y1, b1],
          [a1, y1, b0],
          [a0, y1, b0],
        ],
        a0,
        -b1,
      );
    if (caras & 8)
      this.cara(
        [
          [a0, y0, b0],
          [a1, y0, b0],
          [a1, y0, b1],
          [a0, y0, b1],
        ],
        a0,
        b0,
      );
    if (caras & 16)
      this.cara(
        [
          [a0, y0, b1],
          [a1, y0, b1],
          [a1, y1, b1],
          [a0, y1, b1],
        ],
        a0,
        y0,
      );
    if (caras & 32)
      this.cara(
        [
          [a1, y0, b0],
          [a0, y0, b0],
          [a0, y1, b0],
          [a1, y1, b0],
        ],
        -a1,
        y0,
      );
  }

  /** Tirante de un punto a otro, de `ancho` por `alto`, con la veta a lo largo. `lado`: hacia dónde va el ancho. */
  viga(p: P3, q: P3, ancho: number, alto: number, lado?: P3, puntas = true) {
    const d = unitario(resta(q, p)),
      l = lado ?? unitario(Math.abs(d[1]) > 0.94 ? [1, 0, 0] : cruz([0, 1, 0], d)),
      h = cruz(d, l),
      en = (base: P3, i: number, j: number): P3 => [
        base[0] + (l[0] * i * ancho) / 2 + (h[0] * j * alto) / 2,
        base[1] + (l[1] * i * ancho) / 2 + (h[1] * j * alto) / 2,
        base[2] + (l[2] * i * ancho) / 2 + (h[2] * j * alto) / 2,
      ],
      esquinas = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const;
    for (let k = 0; k < 4; k++) {
      const [i0, j0] = esquinas[k] as readonly [number, number],
        [i1, j1] = esquinas[(k + 1) % 4] as readonly [number, number];
      this.cara([en(p, i0, j0), en(p, i1, j1), en(q, i1, j1), en(q, i0, j0)], k * 0.31, 0);
    }
    if (!puntas) return;
    this.cara([en(q, -1, -1), en(q, 1, -1), en(q, 1, 1), en(q, -1, 1)]);
    this.cara([en(p, 1, -1), en(p, -1, -1), en(p, -1, 1), en(p, 1, 1)]);
  }

  /** Palo redondo de un punto a otro, que se afina de `r0` a `r1`. */
  palo(p: P3, q: P3, r0: number, r1: number, lados = 6, tapa = true) {
    const d = unitario(resta(q, p)),
      x = unitario(Math.abs(d[1]) > 0.94 ? cruz([0, 0, 1], d) : cruz([0, 1, 0], d)),
      z = cruz(d, x),
      l = largo(resta(q, p)),
      base = this.vertices;
    for (let k = 0; k <= lados; k++) {
      const t = (k / lados) * Math.PI * 2,
        n: P3 = [
          x[0] * Math.cos(t) + z[0] * Math.sin(t),
          x[1] * Math.cos(t) + z[1] * Math.sin(t),
          x[2] * Math.cos(t) + z[2] * Math.sin(t),
        ];
      this.punto(suma(p, n, r0), n, t * r0, 0);
      this.punto(suma(q, n, r1), n, t * r0, l);
      if (k > 0) {
        const i = base + k * 2;
        this.indice.push(i - 2, i, i + 1, i - 2, i + 1, i - 1);
      }
    }
    if (!tapa) return;
    const medio = this.punto(q, d, 0, 0),
      borde = this.vertices;
    for (let k = 0; k <= lados; k++) {
      const t = (k / lados) * Math.PI * 2,
        n: P3 = [
          x[0] * Math.cos(t) + z[0] * Math.sin(t),
          x[1] * Math.cos(t) + z[1] * Math.sin(t),
          x[2] * Math.cos(t) + z[2] * Math.sin(t),
        ];
      this.punto(suma(q, n, r1), d, Math.cos(t) * r1, Math.sin(t) * r1);
      if (k > 0) this.indice.push(medio, borde + k - 1, borde + k);
    }
  }

  /**
   * Una superficie curva: `filas` × `columnas` puntos con la textura en metros. Las normales salen de los puntos vecinos, así que
   * queda suave. Vista desde afuera, las columnas van hacia la derecha y las filas hacia arriba.
   */
  manto(
    filas: number,
    columnas: number,
    f: (i: number, j: number) => { p: P3; u: number; v: number; ao?: number },
  ) {
    const q = Array.from({ length: filas * columnas }, (_, k) =>
        f(Math.floor(k / columnas), k % columnas),
      ),
      de = (i: number, j: number) => (q[i * columnas + j] as (typeof q)[number]).p,
      base = this.vertices;
    for (let i = 0; i < filas; i++)
      for (let j = 0; j < columnas; j++) {
        const este = q[i * columnas + j] as (typeof q)[number],
          ancho = (f: number) =>
            resta(de(f, Math.min(j + 1, columnas - 1)), de(f, Math.max(j - 1, 0))),
          // en una punta (toda la fila en un mismo lugar) vale el ancho de la fila de al lado
          propio = ancho(i),
          du = largo(propio) > 1e-4 ? propio : ancho(i > 0 ? i - 1 : i + 1),
          dv = resta(de(Math.min(i + 1, filas - 1), j), de(Math.max(i - 1, 0), j));
        this.punto(este.p, unitario(cruz(du, dv)), este.u, este.v, este.ao ?? 1);
        if (i > 0 && j > 0) {
          const k = base + i * columnas + j;
          this.indice.push(k - columnas - 1, k - columnas, k, k - columnas - 1, k, k - 1);
        }
      }
  }

  /** Una pared con sus huecos: `borde` y `huecos` en metros sobre la pared, que `lugar` lleva al espacio de la pieza. */
  pared(
    borde: readonly THREE.Vector2[],
    huecos: readonly (readonly THREE.Vector2[])[],
    lugar: (u: number, y: number) => P3,
    n: P3,
  ) {
    const caras = THREE.ShapeUtils.triangulateShape(
        [...borde],
        huecos.map((h) => [...h]),
      ),
      base = this.vertices;
    for (const { x, y } of [borde, ...huecos].flat()) this.punto(lugar(x, y), n, x, y);
    const todos = [borde, ...huecos].flat();
    for (const [i, j, k] of caras as [number, number, number][]) {
      const p = todos[i] as THREE.Vector2,
        q = todos[j] as THREE.Vector2,
        r = todos[k] as THREE.Vector2,
        alDerecho = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) > 0;
      this.indice.push(base + i, base + (alDerecho ? j : k), base + (alDerecho ? k : j));
    }
  }

  geometria(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(this.nor), 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute("tinte", new THREE.BufferAttribute(new Uint8Array(this.tinte), 4, true));
    g.setAttribute("pieza", new THREE.BufferAttribute(new Uint8Array(this.pieza), 4));
    g.setAttribute("centro", new THREE.BufferAttribute(new Int16Array(this.centro), 4));
    g.setAttribute("alero", new THREE.BufferAttribute(new Int16Array(this.alero), 2));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.indice), 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Todas las caras de una caja; `SIN_BASE`, sin la que apoya. */
export const TODAS = 63;
export const SIN_BASE = 63 - 8;

/* ------------------------------------------------------------------------------------------------ cuentas */

export const resta = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const suma = (a: P3, b: P3, k = 1): P3 => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
export const escala = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
export const punto = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cruz = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const largo = (a: P3) => Math.hypot(...a);
export const unitario = (a: P3): P3 => escala(a, 1 / (largo(a) || 1));

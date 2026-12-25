import * as THREE from "three";
import { smoothstep } from "@/lib/landscape";
import { cellUV, type Pivot } from "./atlas";

/**
 * Piezas con las que se arman los árboles y las plantas del paisaje: tubos para troncos y ramas y tarjetas con hojas recortadas
 * para el follaje (ver `treeGeometry.ts` y `arbolesDeCosta.ts`).
 */

export const UP = new THREE.Vector3(0, 1, 0);
export const V = () => new THREE.Vector3();

/** Acumula vértices (posición, normal, UV, color) e índices. */
export class GeoBuilder {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  get count() {
    return this.pos.length / 3;
  }
  v(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, r: number, g = r, b = r): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.col.push(r, g, b);
    return this.count - 1;
  }
  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(
      this.count > 65535
        ? new THREE.Uint32BufferAttribute(this.idx, 1)
        : new THREE.Uint16BufferAttribute(this.idx, 1),
    );
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

export type TubeNode = { p: THREE.Vector3; r: number };

/**
 * Tubo a lo largo de `nodes` (tronco, rama o estípite), con el marco transportado de nodo en nodo para que no se retuerza.
 * La corteza se repite cada `tile` metros a lo largo y un número entero de veces alrededor (sin costura).
 */
export function tube(b: GeoBuilder, nodes: TubeNode[], radial: number, tile: number, shade = 1) {
  const n = nodes.length;
  if (n < 2) return;
  const tangents = nodes.map((_, i) => {
    const a = (nodes[Math.max(0, i - 1)] as TubeNode).p,
      c = (nodes[Math.min(n - 1, i + 1)] as TubeNode).p;
    return c.clone().sub(a).normalize();
  });
  const t0 = tangents[0] as THREE.Vector3;
  const normal = Math.abs(t0.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP.clone();
  normal.sub(t0.clone().multiplyScalar(normal.dot(t0))).normalize();
  const cycles = Math.max(1, Math.round((2 * Math.PI * (nodes[0] as TubeNode).r) / tile));
  const rings: number[] = [];
  const dir = V(),
    p = V(),
    binormal = V();
  let len = 0;
  for (let i = 0; i < n; i++) {
    const node = nodes[i] as TubeNode,
      t = tangents[i] as THREE.Vector3;
    if (i > 0) {
      len += node.p.distanceTo((nodes[i - 1] as TubeNode).p);
      normal.sub(t.clone().multiplyScalar(normal.dot(t))).normalize();
    }
    binormal.crossVectors(t, normal);
    rings.push(b.count);
    // un poco más oscuro abajo (el pie del tronco recibe menos luz del cielo)
    const k = shade * (0.78 + 0.22 * smoothstep(0, 2.5, node.p.y));
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      dir.copy(normal).multiplyScalar(Math.cos(a)).addScaledVector(binormal, Math.sin(a));
      p.copy(node.p).addScaledVector(dir, node.r);
      b.v(p, dir, (j / radial) * cycles, len / tile, k);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < radial; j++) {
      const a = (rings[i] as number) + j,
        c = (rings[i + 1] as number) + j;
      b.tri(a, a + 1, c + 1);
      b.tri(a, c + 1, c);
    }
}

/** Volumen aproximado de la copa: centra las normales del follaje y la oclusión. */
export type Crown = { center: THREE.Vector3; radii: THREE.Vector3 };

const tmpA = V(),
  tmpN = V(),
  tmpQ = V();
/**
 * Tarjeta de follaje: la variante `cell` del atlas con su enganche `pivot` apoyado en `at`. `right` y `up` son los ejes
 * de la imagen en el espacio del árbol (la imagen mide `w` × `h` metros). `shade` y `tint` oscurecen o tiñen la mata.
 */
export function card(
  b: GeoBuilder,
  crown: Crown,
  cell: number,
  pivot: Pivot,
  at: THREE.Vector3,
  right: THREE.Vector3,
  up: THREE.Vector3,
  w: number,
  h: number,
  shade: number,
  tint: readonly [number, number, number],
  normalBlend = 0.72,
) {
  const faceN = tmpA.crossVectors(right, up).normalize();
  tmpQ.copy(at).sub(crown.center).divide(crown.radii);
  if (faceN.dot(tmpQ) < 0) faceN.negate();
  const start = b.count;
  for (const [u, v] of [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ] as const) {
    const p = V()
      .copy(at)
      .addScaledVector(right, (u - pivot[0]) * w)
      .addScaledVector(up, (v - pivot[1]) * h);
    const q = tmpQ.copy(p).sub(crown.center).divide(crown.radii);
    const dist = q.length();
    tmpN
      .copy(q)
      .normalize()
      .multiplyScalar(normalBlend)
      .addScaledVector(faceN, 1 - normalBlend)
      .addScaledVector(UP, 0.18)
      .normalize();
    // oclusión: adentro de la copa y abajo, más oscuro
    const ao =
      shade * (0.42 + 0.58 * smoothstep(0.05, 1.05, dist)) * (0.82 + 0.18 * smoothstep(-1, 1, q.y));
    const [cu, cv] = cellUV(cell, u, v);
    b.v(p, tmpN, cu, cv, ao * tint[0], ao * tint[1], ao * tint[2]);
  }
  b.tri(start, start + 1, start + 2);
  b.tri(start, start + 2, start + 3);
}

/** Eje perpendicular horizontal (para orientar tarjetas alrededor de una dirección). */
export const sideOf = (dir: THREE.Vector3) => {
  const s = V().crossVectors(UP, dir);
  return s.lengthSq() < 1e-6 ? new THREE.Vector3(1, 0, 0) : s.normalize();
};
export const rotateAround = (v: THREE.Vector3, axis: THREE.Vector3, angle: number) =>
  v.applyAxisAngle(axis, angle);
/** Gira una tarjeta sobre sí misma (alrededor de su normal): las matas iguales no quedan todas "paradas" igual. */
export const roll = (right: THREE.Vector3, up: THREE.Vector3, angle: number) => {
  const n = V().crossVectors(right, up).normalize();
  return [right.clone().applyAxisAngle(n, angle), up.clone().applyAxisAngle(n, angle)] as const;
};
/** Tono de una mata: un poco más amarilla o más azulada, más clara o más oscura. */
export const tintOf = (rand: () => number, warm = 0.05): [number, number, number] => {
  const h = (rand() - 0.5) * 2 * warm,
    l = 0.92 + rand() * 0.16;
  return [l * (1 + h), l, l * (1 - h * 1.2)];
};

/** Punto de una polilínea a la fracción `t` de su largo. */
export function along(
  nodes: TubeNode[],
  t: number,
): { p: THREE.Vector3; dir: THREE.Vector3; r: number } {
  const lens = [0];
  for (let i = 1; i < nodes.length; i++)
    lens.push(
      (lens[i - 1] as number) + (nodes[i] as TubeNode).p.distanceTo((nodes[i - 1] as TubeNode).p),
    );
  const total = lens[lens.length - 1] as number,
    target = Math.min(1, Math.max(0, t)) * total;
  let i = 1;
  while (i < nodes.length - 1 && (lens[i] as number) < target) i++;
  const a = nodes[i - 1] as TubeNode,
    c = nodes[i] as TubeNode,
    seg = Math.max(1e-6, (lens[i] as number) - (lens[i - 1] as number)),
    k = (target - (lens[i - 1] as number)) / seg;
  return {
    p: a.p.clone().lerp(c.p, k),
    dir: c.p.clone().sub(a.p).normalize(),
    r: a.r + (c.r - a.r) * k,
  };
}

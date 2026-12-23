import * as THREE from "three";
import { rng, smoothstep, type ForestKind } from "@/lib/landscape";
import {
  CORTADERA_PIVOT,
  EUCALYPTUS_PIVOT,
  GRASS_FILL,
  GRASS_PIVOT,
  NATIVE_PIVOT,
  PINE_PIVOTS,
  SHRUB_PIVOT,
  TEXTURE_TILE_M,
  TUFT_FILL,
  TUFT_PIVOT,
  cellUV,
  type Pivot,
} from "./atlas";

/**
 * Árboles del paisaje, armados por código: tronco y ramas como tubos con la corteza escaneada a escala real y el follaje
 * como tarjetas con hojas reales recortadas de fotos (ver `atlas.ts`). Cada semilla da un árbol distinto de la misma
 * especie: alturas, ramas, copa y matas cambian, así el bosque no se ve clonado.
 *
 * - Pino (marítimo): tronco alto y algo sinuoso, verticilos de ramas que suben en la punta y penachos de acículas.
 * - Eucalipto: fuste recto y claro, ramas que suben y se abren en horqueta, ramitas colgantes de hoja larga.
 * - Palmera (butiá): estípite grueso con restos de hojas y una corona de hojas pinnadas muy arqueadas.
 * - Arbusto: mata de hojas redondeada.
 * - Nativo: árbol bajo de monte, abierto desde abajo en varios troncos, con la copa redonda y tupida hecha de lóbulos.
 *
 * El follaje lleva normales "de copa" (apuntan hacia afuera de la copa, no de cada tarjeta) y oclusión en el color de
 * los vértices (más oscuro adentro y abajo): así la copa se ilumina como un volumen y no como un manojo de planos.
 * Tres niveles de detalle (0 = cerca, 1 = medio, 2 = lejos) con cada vez menos ramas y matas más grandes.
 */

export type TreeDetail = 0 | 1 | 2;
/** "bosque": árbol crecido en el monte, de copa alta. "aislado": el que se planta cerca de la casa, de copa más baja. */
export type TreeForm = "bosque" | "aislado";
export type TreeModel = {
  /** Tronco y ramas (corteza). `null` si no tiene (arbustos lejanos). */
  wood: THREE.BufferGeometry | null;
  /** Follaje (tarjetas con el atlas de su especie). */
  leaves: THREE.BufferGeometry;
  height: number;
  crownRadius: number;
};
export type TreeOptions = { detail: TreeDetail; form: TreeForm; height?: number };

/** Altura del modelo base de cada especie en el bosque (las instancias se escalan alrededor de este valor). */
export const FOREST_HEIGHT: Record<ForestKind, number> = {
  pino: 15,
  eucalipto: 22,
  palmera: 5.6,
  arbusto: 1.5,
  nativo: 8.2,
};

const UP = new THREE.Vector3(0, 1, 0);
const V = () => new THREE.Vector3();

/** Acumula vértices (posición, normal, UV, color) e índices. */
class GeoBuilder {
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

type TubeNode = { p: THREE.Vector3; r: number };

/**
 * Tubo a lo largo de `nodes` (tronco, rama o estípite), con el marco transportado de nodo en nodo para que no se retuerza.
 * La corteza se repite cada `tile` metros a lo largo y un número entero de veces alrededor (sin costura).
 */
function tube(b: GeoBuilder, nodes: TubeNode[], radial: number, tile: number, shade = 1) {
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
type Crown = { center: THREE.Vector3; radii: THREE.Vector3 };

const tmpA = V(),
  tmpN = V(),
  tmpQ = V();
/**
 * Tarjeta de follaje: la variante `cell` del atlas con su enganche `pivot` apoyado en `at`. `right` y `up` son los ejes
 * de la imagen en el espacio del árbol (la imagen mide `w` × `h` metros). `shade` y `tint` oscurecen o tiñen la mata.
 */
function card(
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
const sideOf = (dir: THREE.Vector3) => {
  const s = V().crossVectors(UP, dir);
  return s.lengthSq() < 1e-6 ? new THREE.Vector3(1, 0, 0) : s.normalize();
};
const rotateAround = (v: THREE.Vector3, axis: THREE.Vector3, angle: number) =>
  v.applyAxisAngle(axis, angle);
/** Gira una tarjeta sobre sí misma (alrededor de su normal): las matas iguales no quedan todas "paradas" igual. */
const roll = (right: THREE.Vector3, up: THREE.Vector3, angle: number) => {
  const n = V().crossVectors(right, up).normalize();
  return [right.clone().applyAxisAngle(n, angle), up.clone().applyAxisAngle(n, angle)] as const;
};
/** Tono de una mata: un poco más amarilla o más azulada, más clara o más oscura. */
const tintOf = (rand: () => number, warm = 0.05): [number, number, number] => {
  const h = (rand() - 0.5) * 2 * warm,
    l = 0.92 + rand() * 0.16;
  return [l * (1 + h), l, l * (1 - h * 1.2)];
};

/** Punto de una polilínea a la fracción `t` de su largo. */
function along(nodes: TubeNode[], t: number): { p: THREE.Vector3; dir: THREE.Vector3; r: number } {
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

/* ------------------------------------------------------------------------------------------------ pino */

function pine(seed: number, o: TreeOptions): TreeModel {
  const rand = rng(seed * 7919 + 17);
  const forest = o.form === "bosque";
  const H = o.height ?? FOREST_HEIGHT.pino;
  const d = o.detail;
  const wood = new GeoBuilder(),
    leaves = new GeoBuilder();
  const cb = H * (forest ? 0.38 + rand() * 0.14 : 0.2 + rand() * 0.08);
  const Lmax = H * (forest ? 0.23 : 0.3) * (0.9 + rand() * 0.22);
  const r0 = H * (forest ? 0.0135 : 0.019) * (0.9 + rand() * 0.25);
  const bend = H * 0.014,
    phase = rand() * 6.28,
    bendDir = rand() * 6.28;
  const trunkAt = (y: number) => {
    const t = y / H,
      off = Math.sin(t * 2.7 + phase) * bend * t;
    return new THREE.Vector3(Math.cos(bendDir) * off, y, Math.sin(bendDir) * off);
  };
  const radiusAt = (y: number) => {
    const t = y / H;
    return r0 * (1 - 0.86 * t ** 0.9) + r0 * 0.45 * Math.exp(-y / (0.035 * H));
  };
  const segs = [16, 9, 5][d] as number;
  tube(
    wood,
    Array.from({ length: segs + 1 }, (_, i) => {
      const y = (i / segs) * H * 0.985;
      return { p: trunkAt(y), r: Math.max(0.015, radiusAt(y)) };
    }),
    [10, 7, 5][d] as number,
    TEXTURE_TILE_M["corteza-pino"],
  );
  const crown: Crown = {
    center: new THREE.Vector3(0, cb + (H - cb) * 0.48, 0),
    radii: new THREE.Vector3(Lmax * 0.9, (H - cb) * 0.62, Lmax * 0.9),
  };
  const size = (forest ? 1.15 : 0.95) * (H / 15) ** 0.55 * ([1, 1.38, 1.95][d] as number);
  const profile = (rel: number) =>
    forest
      ? (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, rel * 1.1))) * (1 - 0.32 * rel)
      : 1 - 0.78 * rel;
  let y = cb + rand() * 0.4,
    whorl = 0;
  const step = (H / 15) * ([1, 1.45, 2.1][d] as number);
  while (y < H * 0.95) {
    const rel = (y - cb) / (H - cb);
    const k = d === 0 ? 3 + Math.floor(rand() * 3) : d === 1 ? 2 + Math.floor(rand() * 2) : 2;
    const az0 = whorl * 2.4 + rand() * 0.8;
    for (let j = 0; j < k; j++) {
      const az = az0 + (j * Math.PI * 2) / k + (rand() - 0.5) * 0.7;
      const dirH = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      const L = Lmax * profile(rel) * (0.72 + rand() * 0.5);
      const pitch = (forest ? -0.1 + 0.62 * rel : -0.16 + 0.55 * rel) + (rand() - 0.5) * 0.28;
      const m = [4, 3, 2][d] as number;
      const base = trunkAt(y).addScaledVector(dirH, radiusAt(y) * 0.6);
      const rb = Math.max(0.018, radiusAt(y) * 0.42 * Math.sqrt(L / Lmax));
      const nodes: TubeNode[] = [{ p: base.clone(), r: rb }];
      const p = base.clone();
      for (let s = 1; s <= m; s++) {
        const t = s / m,
          elev = pitch + 0.5 * t * t;
        p.addScaledVector(dirH, Math.cos(elev) * (L / m)).addScaledVector(
          UP,
          Math.sin(elev) * (L / m),
        );
        nodes.push({
          p: p.clone().addScaledVector(UP, -Math.sin(Math.PI * t) * L * 0.045),
          r: rb * (1 - 0.82 * t) + 0.006,
        });
      }
      if (d < 2 || L > Lmax * 0.55) tube(wood, nodes, d === 0 && rb > 0.05 ? 4 : 3, 1);
      const side = sideOf(dirH);
      // Matas a lo largo de la rama, de la punta hacia adentro (los pinos del monte solo tienen acículas en la mitad de afuera).
      const nc = Math.max(1, Math.round(L / ([0.78, 1.25, 2.4][d] as number)));
      for (let c = 0; c < nc; c++) {
        const t = nc === 1 ? 1 : 1 - (c / (nc - 1)) * (forest ? 0.6 : 0.7);
        const at = along(nodes, t);
        const s = size * (0.7 + rand() * 0.6) * (c === 0 ? 1.1 : 0.92);
        const tint = tintOf(rand),
          shade = 0.94 + rand() * 0.12;
        if (c === 0) {
          // punta: penacho que sigue a la rama y sube, cruzado con una mata densa
          const up = at.dir.clone().multiplyScalar(0.55).addScaledVector(UP, 0.75).normalize();
          const right = rotateAround(sideOf(at.dir).clone(), up, (rand() - 0.5) * 0.7);
          card(leaves, crown, 0, PINE_PIVOTS[0] as Pivot, at.p, right, up, s, s, shade, tint);
          const right2 = rotateAround(at.dir.clone().setY(0).normalize(), UP, (rand() - 0.5) * 0.5);
          card(
            leaves,
            crown,
            2,
            PINE_PIVOTS[2] as Pivot,
            at.p.clone().addScaledVector(UP, s * 0.08),
            right2,
            UP.clone()
              .addScaledVector(side, (rand() - 0.5) * 0.5)
              .normalize(),
            s * 0.9,
            s * 0.9,
            shade,
            tint,
          );
        } else if (forest && rel < 0.18 && rand() < 0.55) {
          // abajo de la copa: rama que cuelga
          card(
            leaves,
            crown,
            3,
            PINE_PIVOTS[3] as Pivot,
            at.p,
            dirH.clone(),
            UP.clone()
              .addScaledVector(side, (rand() - 0.5) * 0.4)
              .normalize(),
            s * 1.05,
            s * 1.05,
            shade * 0.92,
            tint,
          );
        } else if (rand() < 0.35) {
          // rama de costado
          const right = rotateAround(dirH.clone(), UP, (rand() - 0.5) * 1.1);
          card(
            leaves,
            crown,
            1,
            PINE_PIVOTS[1] as Pivot,
            at.p,
            right,
            UP.clone().addScaledVector(dirH, -0.25).normalize(),
            s,
            s,
            shade,
            tint,
          );
        } else {
          // mata densa: una tarjeta de pie (girada sobre sí misma) y otra casi acostada, que le da volumen desde arriba y abajo
          const [r1, u1] = roll(
            rotateAround(side.clone(), UP, (rand() - 0.5) * 0.9),
            UP.clone().addScaledVector(dirH, 0.3).normalize(),
            (rand() - 0.5) * 2.4,
          );
          card(leaves, crown, 2, PINE_PIVOTS[2] as Pivot, at.p, r1, u1, s, s, shade, tint);
          if (d < 2) {
            const flatUp = dirH
              .clone()
              .addScaledVector(UP, 0.35 + rand() * 0.3)
              .normalize();
            const [r2, u2] = roll(side.clone(), flatUp, rand() * Math.PI * 2);
            card(
              leaves,
              crown,
              2,
              PINE_PIVOTS[2] as Pivot,
              at.p.clone().addScaledVector(UP, s * 0.12),
              r2,
              u2,
              s * 0.95,
              s * 0.95,
              shade * 1.04,
              tint,
            );
          }
        }
      }
      // ramas secundarias de las ramas largas, cada una con su mata
      if (d === 0 && L > Lmax * 0.62) {
        for (const t of [0.48, 0.74]) {
          const at = along(nodes, t);
          const sdir = rotateAround(
            dirH.clone(),
            UP,
            (rand() < 0.5 ? -1 : 1) * (0.6 + rand() * 0.5),
          );
          const sl = L * (0.3 + rand() * 0.18);
          const end = at.p
            .clone()
            .addScaledVector(sdir, sl)
            .addScaledVector(UP, sl * (0.25 + rand() * 0.3));
          tube(
            wood,
            [
              { p: at.p, r: Math.max(0.012, at.r * 0.6) },
              {
                p: at.p
                  .clone()
                  .lerp(end, 0.5)
                  .addScaledVector(UP, -sl * 0.06),
                r: at.r * 0.35,
              },
              { p: end, r: 0.006 },
            ],
            3,
            1,
          );
          const s = size * (0.72 + rand() * 0.3);
          card(
            leaves,
            crown,
            2,
            PINE_PIVOTS[2] as Pivot,
            end,
            sideOf(sdir),
            UP.clone().addScaledVector(sdir, 0.3).normalize(),
            s,
            s,
            0.95,
            tintOf(rand),
          );
        }
      }
    }
    y += step * (0.55 + rand() * 0.42);
    whorl++;
  }
  // brote de la punta
  const top = trunkAt(H * 0.97),
    s = size * 0.85;
  for (const a of [0, Math.PI / 2])
    card(
      leaves,
      crown,
      0,
      PINE_PIVOTS[0] as Pivot,
      top,
      new THREE.Vector3(Math.cos(a), 0, Math.sin(a)),
      UP.clone(),
      s,
      s,
      1,
      tintOf(rand),
    );
  return { wood: wood.build(), leaves: leaves.build(), height: H, crownRadius: Lmax };
}

/* ------------------------------------------------------------------------------------------------ eucalipto */

function eucalyptus(seed: number, o: TreeOptions): TreeModel {
  const rand = rng(seed * 6007 + 3);
  const forest = o.form === "bosque";
  const H = o.height ?? FOREST_HEIGHT.eucalipto;
  const d = o.detail;
  const wood = new GeoBuilder(),
    leaves = new GeoBuilder();
  const cb = H * (forest ? 0.5 + rand() * 0.12 : 0.28 + rand() * 0.08);
  const forkY = H * (0.64 + rand() * 0.08);
  const r0 = H * (forest ? 0.012 : 0.017) * (0.9 + rand() * 0.25);
  const reach = H * (forest ? 0.2 : 0.26) * (0.9 + rand() * 0.2);
  const phase = rand() * 6.28,
    bendDir = rand() * 6.28;
  const trunkAt = (y: number) => {
    const off = Math.sin((y / H) * 2.1 + phase) * H * 0.01 * (y / H);
    return new THREE.Vector3(Math.cos(bendDir) * off, y, Math.sin(bendDir) * off);
  };
  const radiusAt = (y: number) => r0 * (1 - 0.6 * (y / H)) + r0 * 0.35 * Math.exp(-y / (0.03 * H));
  const segs = [12, 7, 4][d] as number;
  const trunk: TubeNode[] = Array.from({ length: segs + 1 }, (_, i) => {
    const y = (i / segs) * forkY;
    return { p: trunkAt(y), r: radiusAt(y) };
  });
  const tile = TEXTURE_TILE_M["corteza-eucalipto"];
  tube(wood, trunk, [10, 7, 5][d] as number, tile);
  const crown: Crown = {
    center: new THREE.Vector3(0, cb + (H - cb) * 0.58, 0),
    radii: new THREE.Vector3(reach * 1.05, (H - cb) * 0.55, reach * 1.05),
  };
  const size = (H / 22) ** 0.45 * (forest ? 2.3 : 1.7) * ([1, 1.3, 1.75][d] as number);
  /** Ramilletes colgantes: varias ramitas alrededor de la punta de una rama. */
  const cluster = (at: THREE.Vector3, outward: THREE.Vector3, n: number) => {
    const az0 = rand() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const az = az0 + (i * Math.PI * 2) / n + (rand() - 0.5) * 0.8;
      const right = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      const up = UP.clone()
        .addScaledVector(outward, -0.28 + (rand() - 0.5) * 0.3)
        .addScaledVector(right.clone().cross(UP), (rand() - 0.5) * 0.35)
        .normalize();
      const s = size * (0.78 + rand() * 0.4);
      const p = at
        .clone()
        .addScaledVector(right, (rand() - 0.5) * 0.4)
        .addScaledVector(UP, s * (0.05 + rand() * 0.15));
      card(
        leaves,
        crown,
        Math.floor(rand() * 4),
        EUCALYPTUS_PIVOT,
        p,
        right,
        up,
        s * 0.62,
        s,
        0.95 + rand() * 0.1,
        tintOf(rand, 0.04),
        0.66,
      );
    }
  };
  const perCluster = [4, 3, 2][d] as number;
  /** Rama que sube y se abre, con ramitas que terminan en ramilletes. */
  const limb = (
    from: THREE.Vector3,
    r: number,
    dirH: THREE.Vector3,
    elev0: number,
    L: number,
    subs: number,
  ) => {
    const m = [4, 3, 2][d] as number;
    const nodes: TubeNode[] = [{ p: from.clone(), r }];
    const p = from.clone();
    for (let s = 1; s <= m; s++) {
      const t = s / m,
        elev = elev0 - 0.55 * t;
      p.addScaledVector(dirH, Math.cos(elev) * (L / m)).addScaledVector(
        UP,
        Math.sin(elev) * (L / m),
      );
      nodes.push({ p: p.clone(), r: r * (1 - 0.8 * t) + 0.008 });
    }
    tube(wood, nodes, [5, 4, 3][d] as number, tile);
    cluster(p, dirH, perCluster + (d === 0 ? 1 : 0));
    // ramilletes también a lo largo de la mitad de afuera de la rama (el eucalipto tiene la copa abierta, pero no pelada)
    const along_n = Math.round(L / ([1.5, 2.6, 6][d] as number));
    for (let i = 0; i < along_n; i++) {
      const at = along(nodes, 0.35 + (i / Math.max(1, along_n)) * 0.55 + rand() * 0.06);
      cluster(at.p, dirH, Math.max(2, perCluster - 1));
    }
    for (let i = 0; i < subs; i++) {
      const t = 0.42 + (i / Math.max(1, subs)) * 0.5 + rand() * 0.08;
      const at = along(nodes, t);
      const sdir = rotateAround(dirH.clone(), UP, (i % 2 ? -1 : 1) * (0.55 + rand() * 0.6));
      const sl = L * (0.3 + rand() * 0.2),
        se = 0.15 + rand() * 0.45;
      const end = at.p
        .clone()
        .addScaledVector(sdir, Math.cos(se) * sl)
        .addScaledVector(UP, Math.sin(se) * sl);
      if (d < 2)
        tube(
          wood,
          [
            { p: at.p, r: Math.max(0.01, at.r * 0.55) },
            { p: end, r: 0.006 },
          ],
          3,
          tile,
        );
      cluster(end, sdir, perCluster);
    }
  };
  // ramas principales entre la base de la copa y la horqueta
  const nLimbs = d === 0 ? 5 + Math.floor(rand() * 3) : d === 1 ? 4 : 3;
  for (let i = 0; i < nLimbs; i++) {
    const y = cb + ((i + rand() * 0.6) / nLimbs) * (forkY - cb);
    const az = i * 2.4 + rand() * 0.6;
    const dirH = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const L = reach * (0.7 + rand() * 0.45) * (1 - 0.25 * ((y - cb) / (forkY - cb)));
    limb(
      trunkAt(y).addScaledVector(dirH, radiusAt(y) * 0.5),
      radiusAt(y) * 0.45,
      dirH,
      0.75 + rand() * 0.35,
      L,
      d === 0 ? 3 + Math.floor(rand() * 2) : d === 1 ? 2 : 1,
    );
  }
  // horqueta: dos o tres guías que siguen hasta la punta
  const leaders = 2 + (rand() < 0.4 ? 1 : 0);
  for (let i = 0; i < leaders; i++) {
    const az = rand() * 6.28;
    const dirH = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const L = (H - forkY) * (0.95 + rand() * 0.25);
    limb(
      trunkAt(forkY),
      radiusAt(forkY) * 0.72,
      dirH,
      1.15 + rand() * 0.2,
      L,
      d === 0 ? 3 : d === 1 ? 2 : 1,
    );
  }
  return { wood: wood.build(), leaves: leaves.build(), height: H, crownRadius: reach };
}

/* ------------------------------------------------------------------------------------------------ palmera */

function palm(seed: number, o: TreeOptions): TreeModel {
  const rand = rng(seed * 4241 + 11);
  const H = o.height ?? FOREST_HEIGHT.palmera;
  const d = o.detail;
  const wood = new GeoBuilder(),
    leaves = new GeoBuilder();
  const Ht = H * (0.66 + rand() * 0.08);
  const r = 0.26 * (H / 5.6) ** 0.5 * (0.9 + rand() * 0.2);
  const lean = rand() * 6.28,
    leanK = 0.04 + rand() * 0.06;
  const at = (y: number) =>
    new THREE.Vector3(
      Math.cos(lean) * leanK * y * (y / Ht),
      y,
      Math.sin(lean) * leanK * y * (y / Ht),
    );
  const segs = [8, 5, 3][d] as number;
  tube(
    wood,
    Array.from({ length: segs + 1 }, (_, i) => {
      const t = i / segs;
      return { p: at(t * Ht), r: r * (1.18 - 0.22 * t + 0.16 * smoothstep(0.75, 1, t)) };
    }),
    [12, 8, 6][d] as number,
    TEXTURE_TILE_M["corteza-palmera"],
  );
  const top = at(Ht);
  const crown: Crown = {
    center: top.clone().addScaledVector(UP, 0.3),
    radii: new THREE.Vector3(2.4, 1.3, 2.4),
  };
  const n = [24, 14, 9][d] as number;
  const m = [9, 6, 4][d] as number;
  for (let f = 0; f < n; f++) {
    const age = f / Math.max(1, n - 1);
    const az = f * 2.39996 + (rand() - 0.5) * 0.3;
    const dirH = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const elev0 = 1.25 - 1.3 * age + (rand() - 0.5) * 0.2;
    const arch = 1.0 + 0.6 * age + rand() * 0.25;
    const length = (2.3 + rand() * 0.5) * (1 - 0.12 * age) * (H / 5.6) ** 0.6;
    const p = top
      .clone()
      .addScaledVector(dirH, r * 0.6)
      .addScaledVector(UP, -0.25 * age);
    const side = sideOf(dirH);
    const shade = (0.78 + rand() * 0.2) * (1 - 0.12 * age),
      tint: [number, number, number] = [1 + 0.1 * age, 1 + 0.02 * age, 1 - 0.12 * age];
    const fold = 0.42;
    const rows: number[] = [];
    for (let s = 0; s <= m; s++) {
      const t = s / m,
        elev = elev0 - arch * t ** 1.25;
      if (s > 0)
        p.addScaledVector(dirH, Math.cos(elev) * (length / m)).addScaledVector(
          UP,
          Math.sin(elev) * (length / m),
        );
      const tan = dirH.clone().multiplyScalar(Math.cos(elev)).addScaledVector(UP, Math.sin(elev));
      const ribbonN = V().crossVectors(side, tan).normalize();
      if (ribbonN.y < 0) ribbonN.negate();
      const w =
        0.44 *
        (H / 5.6) ** 0.5 *
        (0.55 + 0.45 * smoothstep(0, 0.3, t)) *
        (1 - 0.35 * smoothstep(0.7, 1, t));
      const left = p
        .clone()
        .addScaledVector(side, -w * Math.cos(fold))
        .addScaledVector(ribbonN, w * Math.sin(fold));
      const right = p
        .clone()
        .addScaledVector(side, w * Math.cos(fold))
        .addScaledVector(ribbonN, w * Math.sin(fold));
      const q = p.clone().sub(crown.center).divide(crown.radii).normalize();
      const nrm = ribbonN.clone().multiplyScalar(0.45).addScaledVector(q, 0.55).normalize();
      const k = shade * (0.62 + 0.38 * smoothstep(0, 0.6, t));
      rows.push(leaves.v(left, nrm, 0, t, k * tint[0], k * tint[1], k * tint[2]));
      leaves.v(p, nrm, 0.5, t, k * tint[0], k * tint[1], k * tint[2]);
      leaves.v(right, nrm, 1, t, k * tint[0], k * tint[1], k * tint[2]);
    }
    for (let s = 0; s < m; s++) {
      const a = rows[s] as number,
        b = rows[s + 1] as number;
      leaves.tri(a, a + 1, b + 1);
      leaves.tri(a, b + 1, b);
      leaves.tri(a + 1, a + 2, b + 2);
      leaves.tri(a + 1, b + 2, b + 1);
    }
  }
  return { wood: wood.build(), leaves: leaves.build(), height: H, crownRadius: 2.4 };
}

/* ------------------------------------------------------------------------------------------------ arbusto */

function shrub(seed: number, o: TreeOptions): TreeModel {
  const rand = rng(seed * 3109 + 5);
  const H = o.height ?? FOREST_HEIGHT.arbusto;
  const d = o.detail;
  const leaves = new GeoBuilder();
  const R = H * (0.68 + rand() * 0.2);
  const crown: Crown = {
    center: new THREE.Vector3(0, H * 0.42, 0),
    radii: new THREE.Vector3(R, H * 0.56, R * (0.85 + rand() * 0.2)),
  };
  const n = [30, 16, 9][d] as number;
  const size = H * 0.62 * ([1, 1.3, 1.65][d] as number);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const yq = 1 - (i / Math.max(1, n - 1)) * 1.3;
    const rq = Math.sqrt(Math.max(0, 1 - yq * yq));
    const a = i * golden + rand() * 0.5;
    const q = new THREE.Vector3(Math.cos(a) * rq, yq, Math.sin(a) * rq);
    const p = crown.center.clone().add(
      q
        .clone()
        .multiply(crown.radii)
        .multiplyScalar(0.62 + rand() * 0.25),
    );
    p.y = Math.max(p.y, size * 0.18);
    const right = rotateAround(
      sideOf(
        q.clone().setY(0).lengthSq() < 1e-4
          ? new THREE.Vector3(1, 0, 0)
          : q.clone().setY(0).normalize(),
      ),
      q,
      (rand() - 0.5) * 1.4,
    );
    const up = V().crossVectors(q, right).normalize();
    if (up.y < 0) up.negate();
    const s = size * (0.8 + rand() * 0.35);
    card(
      leaves,
      crown,
      Math.floor(rand() * 4),
      SHRUB_PIVOT,
      p,
      right,
      up.lerp(UP, 0.4).normalize(),
      s,
      s,
      0.92 + rand() * 0.14,
      tintOf(rand, 0.06),
      0.8,
    );
  }
  // relleno: dos tarjetas cruzadas por el centro (que no se vea a través)
  if (d < 2)
    for (const a of [0.3, 0.3 + Math.PI / 2]) {
      const right = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      card(
        leaves,
        crown,
        Math.floor(rand() * 4),
        SHRUB_PIVOT,
        crown.center.clone(),
        right,
        UP.clone(),
        R * 1.6,
        R * 1.6,
        0.8,
        tintOf(rand),
        0.85,
      );
    }
  return { wood: null, leaves: leaves.build(), height: H, crownRadius: R };
}

/* ------------------------------------------------------------------------------------------------ nativo */

/**
 * Árbol de monte nativo: el tronco se abre cerca del suelo en dos a cuatro brazos que terminan en lóbulos de follaje. Cada
 * lóbulo se sombrea como un volumen propio (claro arriba, oscuro abajo y hacia adentro) y entre todos arman la copa redonda.
 */
function native(seed: number, o: TreeOptions): TreeModel {
  const rand = rng(seed * 5171 + 29);
  const H = o.height ?? FOREST_HEIGHT.nativo;
  const d = o.detail;
  const wood = new GeoBuilder(),
    leaves = new GeoBuilder();
  const tile = TEXTURE_TILE_M["corteza-pino"];
  const R = H * (0.42 + rand() * 0.1),
    base = H * (0.3 + rand() * 0.08),
    fork = H * (0.13 + rand() * 0.09),
    r0 = H * 0.021 * (0.85 + rand() * 0.35),
    lean = rand() * 6.28;
  const foot = new THREE.Vector3(0, 0, 0),
    top = new THREE.Vector3(Math.cos(lean) * H * 0.02, fork, Math.sin(lean) * H * 0.02);
  tube(
    wood,
    [
      { p: foot, r: r0 * 1.4 },
      { p: foot.clone().lerp(top, 0.35), r: r0 * 1.08 },
      { p: top, r: r0 },
    ],
    [9, 6, 5][d] as number,
    tile,
  );
  // Lóbulos: uno arriba al centro y el resto en dos vueltas, cada uno en la punta de un brazo.
  const center = new THREE.Vector3(0, base + (H - base) * 0.45, 0);
  const lobes: { p: THREE.Vector3; r: number }[] = [
    { p: new THREE.Vector3(0, H - R * 0.52, 0), r: R * 0.56 },
  ];
  const low = [6, 5, 4][d] as number,
    high = [4, 3, 0][d] as number,
    turn = rand() * 6.28;
  for (let i = 0; i < low; i++) {
    const a = turn + (i * Math.PI * 2) / low + (rand() - 0.5) * 0.5,
      k = R * (0.58 + rand() * 0.16);
    lobes.push({
      p: new THREE.Vector3(
        Math.cos(a) * k,
        base + (H - base) * (0.2 + rand() * 0.18),
        Math.sin(a) * k,
      ),
      r: R * (0.4 + rand() * 0.12) * (d === 2 ? 1.18 : 1),
    });
  }
  for (let i = 0; i < high; i++) {
    const a = turn + 0.6 + (i * Math.PI * 2) / high + (rand() - 0.5) * 0.6,
      k = R * (0.36 + rand() * 0.14);
    lobes.push({
      p: new THREE.Vector3(
        Math.cos(a) * k,
        base + (H - base) * (0.55 + rand() * 0.14),
        Math.sin(a) * k,
      ),
      r: R * (0.38 + rand() * 0.1),
    });
  }
  const arms = d === 2 ? 3 : 4;
  lobes.forEach((lobe, i) => {
    // brazo hasta el lóbulo (los de más lejos, solo unos pocos)
    if (i < arms || d === 0) {
      const start = top.clone().addScaledVector(UP, -fork * 0.12 * rand()),
        end = lobe.p.clone().addScaledVector(UP, -lobe.r * 0.25),
        mid = start.clone().lerp(end, 0.5);
      mid.x *= 0.72;
      mid.z *= 0.72;
      mid.y += H * 0.02;
      const ra = r0 * (i < arms ? 0.72 : 0.42);
      tube(
        wood,
        [
          { p: start, r: ra },
          { p: mid, r: ra * 0.66 },
          { p: end, r: ra * 0.26 },
        ],
        [6, 4, 3][d] as number,
        tile,
      );
    }
    const crown: Crown = {
        center: lobe.p,
        radii: new THREE.Vector3(lobe.r, lobe.r * 0.86, lobe.r),
      },
      n = [30, 13, 7][d] as number,
      size = lobe.r * ([0.98, 1.3, 1.75][d] as number),
      golden = Math.PI * (3 - Math.sqrt(5)),
      a0 = rand() * 6.28,
      out = lobe.p.clone().sub(center).setY(0).normalize();
    for (let k = 0; k < n; k++) {
      const yq = 1 - (k / Math.max(1, n - 1)) * 1.62,
        rq = Math.sqrt(Math.max(0, 1 - yq * yq)),
        a = a0 + k * golden + (rand() - 0.5) * 0.4,
        q = new THREE.Vector3(Math.cos(a) * rq, yq, Math.sin(a) * rq);
      // lo que mira hacia adentro de la copa no se ve
      if (i > 0 && q.dot(out) < -0.55 && yq < 0.5) continue;
      const p = lobe.p.clone().add(
        q
          .clone()
          .multiply(crown.radii)
          .multiplyScalar(0.62 + rand() * 0.2),
      );
      const flat = q.clone().setY(0);
      const right = rotateAround(
        sideOf(flat.lengthSq() < 1e-4 ? new THREE.Vector3(1, 0, 0) : flat.normalize()),
        q,
        (rand() - 0.5) * 1.6,
      );
      const up = V().crossVectors(q, right).normalize();
      if (up.y < 0) up.negate();
      const [r1, u1] = roll(right, up.lerp(UP, 0.25).normalize(), (rand() - 0.5) * 2.2),
        s = size * (0.82 + rand() * 0.36);
      card(
        leaves,
        crown,
        Math.floor(rand() * 4),
        NATIVE_PIVOT,
        p,
        r1,
        u1,
        s,
        s,
        (0.9 + rand() * 0.16) * (0.7 + 0.3 * smoothstep(base, H * 0.9, p.y)),
        tintOf(rand, 0.05),
        0.84,
      );
    }
  });
  return { wood: wood.build(), leaves: leaves.build(), height: H, crownRadius: R };
}

/** Árbol de la especie `kind` (cada `seed` da uno distinto). */
export function generateTree(kind: ForestKind, seed: number, o: TreeOptions): TreeModel {
  if (kind === "nativo") return native(seed, o);
  if (kind === "pino") return pine(seed, o);
  if (kind === "eucalipto") return eucalyptus(seed, o);
  if (kind === "palmera") return palm(seed, o);
  return shrub(seed, o);
}

/* ------------------------------------------------------------------------------------------------ sotobosque */

/**
 * Mata de pasto o helecho: tres tarjetas verticales cruzadas, apoyadas en el suelo (el pie queda apenas enterrado).
 * `cell`: variante del atlas de pastos (0 y 1 pasto, 2 helecho, 3 pasto seco). `w` × `h`: tamaño de la planta en metros.
 */
export function plantGeometry(
  cell: number,
  w: number,
  h: number,
  planes = 3,
): THREE.BufferGeometry {
  const b = new GeoBuilder();
  const fill = cell === 2 ? 1 : GRASS_FILL;
  const cardH = h / fill;
  const crown: Crown = {
    center: new THREE.Vector3(0, h * 0.2, 0),
    radii: new THREE.Vector3(w * 0.5, h, w * 0.5),
  };
  for (let k = 0; k < planes; k++) {
    const a = (k * Math.PI) / planes + 0.2;
    const right = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    // los helechos se abren un poco hacia afuera
    const up =
      cell === 2
        ? UP.clone()
            .addScaledVector(right.clone().cross(UP), k % 2 ? 0.18 : -0.18)
            .normalize()
        : UP.clone();
    card(
      b,
      crown,
      cell,
      GRASS_PIVOT,
      new THREE.Vector3(0, -0.04, 0),
      right,
      up,
      w,
      cardH,
      1,
      [1, 1, 1],
      0.35,
    );
  }
  // pie más oscuro (el pasto de abajo recibe menos luz)
  const pos = b.pos,
    col = b.col;
  for (let i = 0; i < pos.length / 3; i++) {
    const k = 0.5 + 0.5 * smoothstep(0, h * 0.8, pos[i * 3 + 1] as number);
    col[i * 3] = (col[i * 3] as number) * k;
    col[i * 3 + 1] = (col[i * 3 + 1] as number) * k;
    col[i * 3 + 2] = (col[i * 3 + 2] as number) * k;
  }
  return b.build();
}

/** Cortadera: la mata entera en cuatro planos cruzados, de `h` m de alto. Las normales, hacia arriba y afuera: el penacho toma el sol. */
export function cortaderaGeometry(h: number): THREE.BufferGeometry {
  const b = new GeoBuilder(),
    n = V();
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 4 + 0.2,
      dx = Math.cos(a),
      dz = Math.sin(a),
      escala = 1 - 0.08 * (k % 2),
      start = b.count;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      const x = (u - CORTADERA_PIVOT[0]) * h * escala,
        luz = 0.5 + 0.5 * v;
      n.set(dx * (u - 0.5) * 1.1, 1, dz * (u - 0.5) * 1.1).normalize();
      b.v(new THREE.Vector3(dx * x, (v - CORTADERA_PIVOT[1]) * h * escala, dz * x), n, u, v, luz);
    }
    b.tri(start, start + 1, start + 2);
    b.tri(start, start + 2, start + 3);
  }
  return b.build();
}

/**
 * Mata de médano: varias champas de distinto tamaño que nacen juntas, cada una con su giro y algo volcada hacia afuera, verdes y secas
 * mezcladas (`celdas` de `pastos-finos`). De cerca se ve como una mata con cuerpo y no como un abanico.
 */
export function mataGeometry(
  celdas: readonly [number, number],
  secas: number,
  w: number,
  h: number,
  tono: readonly [number, number, number],
  semilla: number,
  champas = 7,
): THREE.BufferGeometry {
  const b = new GeoBuilder(),
    azar = rng(semilla),
    n = V();
  for (let k = 0; k < champas; k++) {
    const hacia = k * 2.4 + azar() * 0.9,
      lejos = k === 0 ? 0 : 0.35 + 0.65 * azar(),
      escala = (1 - 0.38 * lejos) * (0.78 + 0.3 * azar()),
      ox = Math.cos(hacia) * lejos * w * 0.34,
      oz = Math.sin(hacia) * lejos * w * 0.34,
      giro = azar() * Math.PI,
      dx = Math.cos(giro),
      dz = Math.sin(giro),
      ancho = w * escala,
      alto = (h * escala) / TUFT_FILL,
      vuelco = 0.3 * lejos * alto,
      celda = azar() < secas ? celdas[1] : celdas[0],
      brillo = 0.82 + 0.3 * azar(),
      start = b.count;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      const x = (u - TUFT_PIVOT[0]) * ancho,
        y = v - TUFT_PIVOT[1],
        luz = (0.42 + 0.66 * v) * brillo,
        [cu, cv] = cellUV(celda, u, v);
      n.set(
        Math.cos(hacia) * lejos * 0.5 + dx * (u - 0.5) * 0.5,
        1,
        Math.sin(hacia) * lejos * 0.5 + dz * (u - 0.5) * 0.5,
      ).normalize();
      b.v(
        new THREE.Vector3(
          ox + dx * x + Math.cos(hacia) * vuelco * v,
          y * alto,
          oz + dz * x + Math.sin(hacia) * vuelco * v,
        ),
        n,
        cu,
        cv,
        luz * tono[0],
        luz * tono[1],
        luz * tono[2],
      );
    }
    b.tri(start, start + 1, start + 2);
    b.tri(start, start + 2, start + 3);
  }
  return b.build();
}

/**
 * Mata de pasto alto de hoja fina (variantes 0 a 3 de `pastos-finos`), de `w` × `h` m. Las normales miran hacia arriba: la
 * mata recibe la misma luz que el suelo donde nace y, de lejos, el pastizal se funde con el campo en vez de verse como
 * arbustos sueltos. `tono` la acerca al color de ese suelo.
 */
export function tuftGeometry(
  cell: number,
  w: number,
  h: number,
  tono: readonly [number, number, number] = [1, 1, 1],
  planes = 3,
): THREE.BufferGeometry {
  const b = new GeoBuilder(),
    alto = h / TUFT_FILL,
    n = V();
  for (let k = 0; k < planes; k++) {
    const a = (k * Math.PI) / planes + 0.35,
      dx = Math.cos(a),
      dz = Math.sin(a),
      start = b.count;
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      const x = (u - TUFT_PIVOT[0]) * w,
        y = (v - TUFT_PIVOT[1]) * alto,
        // el pie queda a la sombra de las hojas
        luz = 0.66 + 0.34 * v,
        [cu, cv] = cellUV(cell, u, v);
      n.set(dx * (u - 0.5) * 0.7, 1, dz * (u - 0.5) * 0.7).normalize();
      b.v(
        new THREE.Vector3(dx * x, y, dz * x),
        n,
        cu,
        cv,
        luz * tono[0],
        luz * tono[1],
        luz * tono[2],
      );
    }
    b.tri(start, start + 1, start + 2);
    b.tri(start, start + 2, start + 3);
  }
  return b.build();
}

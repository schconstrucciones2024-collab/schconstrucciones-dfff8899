import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MATERIAL_TILE_M, TABLA_PINO } from "@/config/materials";
import { sinCarasVacias } from "./carasVacias";

/**
 * Maderas de estructura del visor: tablas y tirantes aserrados, y rollizos (palos redondos). Los UV siguen la veta de cada pieza
 * y cada una lleva su propia tabla, su tramo y su tono, así no se repite el mismo dibujo una al lado de la otra.
 * Todas las mallas traen color por vértice (el material se arma con `vertexColors`).
 */

export type Caja = {
  size: readonly [number, number, number];
  pos: readonly [number, number, number];
  bevel?: number;
  /** Para piezas inclinadas o giradas: dónde va la caja (centrada en el origen). `pos` queda solo como semilla de su veta. */
  matriz?: THREE.Matrix4;
  /** Tabla recortada: su contorno visto de costado, en puntos [z, y] dentro de `size` y en sentido antihorario; el espesor va en x. */
  perfil?: readonly (readonly [number, number])[];
};

/** Lleva una pieza centrada en el origen a su lugar. */
const ubicar = (g: THREE.BufferGeometry, { pos, matriz }: Caja) =>
  matriz ? g.applyMatrix4(matriz) : g.translate(pos[0], pos[1], pos[2]);

/** Número entre 0 y 1 que depende solo de los valores dados: las piezas no cambian al volver a armar la escena. */
export function azar(...vs: number[]): number {
  let h = 2166136261;
  for (const v of vs) {
    h = Math.imul(h ^ Math.round(v * 1000), 16777619);
    h ^= h >>> 13;
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Una caja centrada en el origen; con `bevel`, con los cantos largos y los de sus puntas biselados (45°). Con `perfil`, recortada. */
export function cajaGeometry({
  size: [sx, sy, sz],
  bevel: k = 0,
  perfil,
}: Pick<Caja, "size" | "bevel" | "perfil">): THREE.BufferGeometry {
  if (perfil)
    return sinCarasVacias(
      new THREE.ExtrudeGeometry(new THREE.Shape(perfil.map(([z, y]) => new THREE.Vector2(z, y))), {
        depth: sx,
        bevelEnabled: false,
        steps: 1,
      }),
    )
      .translate(0, 0, -sx / 2)
      .rotateY(-Math.PI / 2);
  if (!(k > 0 && Math.min(sx, sy, sz) > 2 * k + 1e-4)) return new THREE.BoxGeometry(sx, sy, sz);
  // La extrusión bisela los cantos de sus dos tapas: una pieza larga en z se arma acostada en x, para que sean los largos.
  if (sz > sx && sz > sy)
    return cajaGeometry({ size: [sz, sy, sx], bevel: k }).rotateY(Math.PI / 2);
  const w = sx / 2 - k,
    h = sy / 2 - k,
    shape = new THREE.Shape();
  shape.moveTo(-w, -h);
  shape.lineTo(w, -h);
  shape.lineTo(w, h);
  shape.lineTo(-w, h);
  shape.closePath();
  const depth = sz - 2 * k,
    g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: k,
      bevelSize: k,
      bevelOffset: 0,
      bevelSegments: 1,
      steps: 1,
    });
  // La extrusión va de z = -k a z = depth + k: se centra para que mida exactamente `size`.
  g.translate(0, 0, -depth / 2);
  return g;
}

/**
 * Canto matado: a lo ancho del bisel la luz pasa de una cara a la otra, como en un borde redondeado. Con la normal del plano a 45°,
 * todos los cantos de un deck brillan juntos con el sol y parecen líneas blancas pintadas entre las tablas. El canto de abajo sigue
 * a la cara del costado: mirando al piso queda negro y, de un milímetro de ancho en pantalla, se ve como una línea de puntos.
 */
function redondearCantos(g: THREE.BufferGeometry, size: Caja["size"]) {
  const p = g.getAttribute("position"),
    n = g.getAttribute("normal"),
    dir: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    let cara = -1,
      falta = Infinity,
      plana = false;
    for (let k = 0; k < 3; k++) {
      const parte = Math.abs(n.getComponent(i, k)),
        abajo = k === 1 && p.getY(i) < 0,
        d = size[k]! / 2 - Math.abs(p.getComponent(i, k)) + (abajo ? 1 : 0);
      if (parte > 0.99) plana = true;
      else if (parte > 0.3 && d < falta) [cara, falta] = [k, d];
    }
    if (plana || cara < 0) continue;
    dir[0] = dir[1] = dir[2] = 0;
    dir[cara] = Math.sign(p.getComponent(i, cara));
    n.setXYZ(i, ...dir);
  }
}

/** Une mallas con y sin índice en una sola. Libera las que recibe. */
export function unir(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!geos.length) return null;
  const mixed = geos.some((g) => !g.index) && geos.some((g) => g.index),
    parts = mixed ? geos.map((g) => (g.index ? g.toNonIndexed() : g)) : geos,
    merged = mergeGeometries(parts);
  geos.forEach((g) => g.dispose());
  if (mixed) parts.forEach((g) => g.dispose());
  return merged;
}

const AXES = ["x", "y", "z"] as const;
const { filas: FILAS, ancho: ANCHO_TABLA } = TABLA_PINO,
  LADO = MATERIAL_TILE_M.tablaPino ?? 1,
  FILA = LADO / FILAS;

/**
 * Pieza de madera aserrada: la veta corre por su lado más largo, cada cara usa una de las tablas enteras de la textura
 * (`tablaPino`) a escala real y las puntas muestran la madera cortada, más oscura.
 */
export function maderaGeometry(caja: Caja): THREE.BufferGeometry {
  const { size, pos } = caja,
    g = cajaGeometry(caja),
    p = g.getAttribute("position"),
    n = g.getAttribute("normal"),
    uv = g.getAttribute("uv"),
    color = new Float32Array(p.count * 3),
    largo = size.indexOf(Math.max(...size)),
    semilla = azar(...pos, ...size),
    tono = 0.86 + 0.26 * azar(semilla, 1),
    calido = 0.03 * (azar(semilla, 2) - 0.5),
    corrido = azar(semilla, 3) * LADO;
  const at = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number, k: number) =>
    a.getComponent(i, k);
  for (let i = 0; i < p.count; i++) {
    // Cara: el eje dominante de su normal (los biseles siguen a la cara que más se les parece, nunca a la punta).
    let cara = -1;
    for (let k = 0; k < 3; k++)
      if (k !== largo && (cara < 0 || Math.abs(at(n, i, k)) > Math.abs(at(n, i, cara)))) cara = k;
    const punta = Math.abs(at(n, i, largo)) > 0.9,
      across = 3 - largo - cara,
      signo = at(n, i, cara) < 0 ? 1 : 0,
      // Una cara angosta usa solo la parte de la tabla que le corresponde; una más ancha, la tabla entera.
      parte = Math.min(1, size[across]! / ANCHO_TABLA),
      desde = azar(semilla, cara, signo, 5) * (1 - parte),
      fila = Math.floor(azar(semilla, cara, signo, 7) * FILAS),
      t = Math.min(
        0.985,
        Math.max(0.015, desde + parte * (at(p, i, across) / size[across]! + 0.5)),
      );
    uv.setXY(i, (punta ? 0.25 * at(p, i, cara) : at(p, i, largo)) + corrido, (fila + t) * FILA);
    const k = tono * (punta ? 0.72 : 1);
    color.set([k * (1 + calido), k, k * (1 - calido * 2)], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(color, 3));
  if (caja.bevel) redondearCantos(g, size);
  return ubicar(g, caja);
}

/** Pieza de hormigón, cerámica o yeso: UV en metros en cada cara, corridos de una pieza a otra (`corrido` 0: todas continuas). */
export function mineralGeometry(caja: Caja, corrido = 1): THREE.BufferGeometry {
  const g = cajaGeometry(caja),
    p = g.getAttribute("position"),
    n = g.getAttribute("normal"),
    uv = g.getAttribute("uv"),
    du = corrido * azar(...caja.pos, 1),
    dv = corrido * azar(...caja.pos, 2);
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)),
      ny = Math.abs(n.getY(i)),
      nz = Math.abs(n.getZ(i));
    if (ny > nx && ny > nz) uv.setXY(i, p.getX(i) + du, p.getZ(i) + dv);
    else uv.setXY(i, (nx > nz ? p.getZ(i) : p.getX(i)) + du, p.getY(i) + dv);
  }
  if (caja.bevel) redondearCantos(g, caja.size);
  return ubicar(g, caja);
}

/** Tablas y tirantes en una sola malla. */
export const maderasGeometry = (cajas: readonly Caja[]) => unir(cajas.map(maderaGeometry));

export type Rollizo = {
  x: number;
  z: number;
  /** Alturas de la punta de arriba y de abajo (la de abajo queda enterrada). */
  top: number;
  bottom: number;
  radio: number;
  radioBase: number;
  /** 0 a 1: decide el giro, el tono y las irregularidades del palo. */
  azar: number;
  /** Cabeza rebajada a una espiga plana, para que las vigas apoyen a sus lados. `eje`: dirección en la que corre la viga. */
  espiga?: { alto: number; ancho: number; eje: "x" | "z" };
};

/**
 * Palo redondo: se afina hacia arriba, no es un cilindro perfecto y tiene el pie más oscuro, donde junta tierra y humedad. Con
 * `espiga`, la cabeza queda rebajada a los dos lados y deja los hombros donde apoyan las vigas.
 */
export function rollizoGeometry(r: Rollizo, lados = 20): THREE.BufferGeometry {
  const pos: number[] = [],
    uv: number[] = [],
    col: number[] = [],
    index: number[] = [],
    TAU = Math.PI * 2,
    f = [azar(r.azar, 1), azar(r.azar, 2), azar(r.azar, 3)].map((v) => v * TAU) as [
      number,
      number,
      number,
    ],
    giro = azar(r.azar, 4),
    sube = azar(r.azar, 5),
    tono = 0.85 + 0.27 * azar(r.azar, 6),
    vuelta = TAU * ((r.radio + r.radioBase) / 2),
    hombro = r.espiga ? r.top - r.espiga.alto : r.top,
    canto = Math.min(0.006, (hombro - r.bottom) / 4);
  const radio = (th: number, y: number) => {
    const k = THREE.MathUtils.clamp(y / Math.max(hombro, 0.01), 0, 1),
      base = r.radioBase + (r.radio - r.radioBase) * k;
    return (
      base *
      (1 +
        0.016 * Math.sin(2 * th + f[0] + y * 0.7) +
        0.011 * Math.sin(3 * th + f[1] - y) +
        0.005 * Math.sin(7 * th + f[2]))
    );
  };
  // Pie oscuro que se aclara en los primeros 25 cm.
  const sombra = (y: number) => tono * (0.68 + 0.32 * THREE.MathUtils.smoothstep(y, 0.01, 0.26));
  const vert = (x: number, y: number, z: number, u: number, v: number, k: number) => {
    pos.push(r.x + x, y, r.z + z);
    uv.push(u, v);
    col.push(k, k * 0.995, k * 0.985);
    return pos.length / 3 - 1;
  };
  const quad = (a: number, b: number, c: number, d: number) => index.push(a, b, c, a, c, d);

  // Fuste.
  const ys = [r.bottom, 0, 0.09, 0.26, (0.26 + hombro) / 2, hombro - canto].filter(
    (y, i, all) =>
      i === 0 || (y > r.bottom + 0.01 && y < hombro - canto + 1e-6 && y > all[i - 1]! + 1e-4),
  );
  const anillo = (y: number, dentro = 0, k = sombra(y)) =>
    Array.from({ length: lados + 1 }, (_, i) => {
      const th = (i / lados) * TAU,
        R = radio(th, y) - dentro;
      return vert(Math.cos(th) * R, y, Math.sin(th) * R, giro + i / lados, sube + y / vuelta, k);
    });
  const anillos = ys.map((y) => anillo(y));
  anillos.push(anillo(hombro, canto));
  for (let j = 1; j < anillos.length; j++)
    for (let i = 0; i < lados; i++)
      quad(anillos[j - 1]![i]!, anillos[j]![i]!, anillos[j]![i + 1]!, anillos[j - 1]![i + 1]!);

  // Corte de arriba (los hombros): madera cortada, con la veta apretada.
  const corte = (y: number, puntos: [number, number][], k: number) => {
    const centro = vert(0, y, 0, giro, sube, k),
      borde = puntos.map(([x, z]) =>
        vert(x, y, z, giro + x / vuelta, sube + (0.35 * z) / vuelta, k),
      );
    borde.forEach((v, i) => index.push(centro, borde[(i + 1) % borde.length]!, v));
  };
  const contorno = Array.from({ length: lados }, (_, i): [number, number] => {
    const th = (i / lados) * TAU,
      R = radio(th, hombro) - canto;
    return [Math.cos(th) * R, Math.sin(th) * R];
  });
  corte(hombro, contorno, sombra(hombro) * 0.92);

  // Espiga: el corazón del palo, entre las dos caras rebajadas.
  if (r.espiga) {
    const { ancho, eje } = r.espiga,
      a = ancho / 2,
      R = r.radio - canto,
      medio = Math.asin(Math.min(1, a / R)),
      n = 4,
      lado = (th0: number) =>
        Array.from({ length: n + 1 }, (_, i): [number, number] => {
          const th = th0 - medio + (2 * medio * i) / n;
          return [Math.cos(th) * R, Math.sin(th) * R];
        }),
      perfil = [...lado(0), ...lado(Math.PI)].map(([u, w]): [number, number] =>
        eje === "x" ? [u, w] : [-w, u],
      );
    perfil.forEach((p0, i) => {
      const p1 = perfil[(i + 1) % perfil.length]!,
        u0 = giro + i / perfil.length,
        u1 = giro + (i + 1) / perfil.length,
        k = sombra(r.top),
        [v0, v1] = [sube + hombro / vuelta, sube + r.top / vuelta];
      quad(
        vert(p0[0], hombro, p0[1], u0, v0, k),
        vert(p0[0], r.top, p0[1], u0, v1, k),
        vert(p1[0], r.top, p1[1], u1, v1, k),
        vert(p1[0], hombro, p1[1], u1, v0, k),
      );
    });
    corte(r.top, perfil, sombra(r.top) * 0.9);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  // La costura del fuste comparte normal: el palo no muestra una raya de arriba abajo.
  const n = g.getAttribute("normal"),
    v = new THREE.Vector3();
  for (const ring of anillos) {
    const [i, j] = [ring[0]!, ring[lados]!];
    v.set(n.getX(i) + n.getX(j), n.getY(i) + n.getY(j), n.getZ(i) + n.getZ(j)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    n.setXYZ(j, v.x, v.y, v.z);
  }
  return g;
}

export const rollizosGeometry = (rollizos: readonly Rollizo[], lados?: number) =>
  unir(rollizos.map((r) => rollizoGeometry(r, lados)));

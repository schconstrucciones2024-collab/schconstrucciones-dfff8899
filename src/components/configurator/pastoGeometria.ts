import * as THREE from "three";
import { bounds, inside, type Point } from "@/config/geometry";

type RGB = readonly [number, number, number];
/** Un color de base y otro de punta (lineales), y qué parte de las hojas es seca. */
type Tono = { raiz: RGB; punta: RGB; seca: RGB; secas: number };
const ARENA: Tono = {
  raiz: [0.105, 0.095, 0.032],
  punta: [0.27, 0.27, 0.1],
  seca: [0.46, 0.37, 0.18],
  secas: 0.35,
};
const CESPED: Tono = {
  raiz: [0.035, 0.055, 0.012],
  punta: [0.14, 0.19, 0.035],
  seca: [0.26, 0.22, 0.08],
  secas: 0.1,
};

/**
 * Pasto suelto alrededor de la casa: matas de duna sobre la arena, hojas cortas sobre el césped. Cada hoja es una cinta fina que
 * se curva hacia afuera de su mata. Las dos caras llevan la normal hacia arriba, así las hojas no quedan negras de un lado.
 */
export function pastoGeometry(contour: Point[], sand: boolean, low: boolean): THREE.BufferGeometry {
  const b = bounds(contour),
    pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    col: number[] = [],
    index: number[] = [];
  let seed = 42;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const tono = sand ? ARENA : CESPED;

  /** Hoja: nace en (x, z), sube `h` y su punta cae `caida` hacia `dir`. */
  const hoja = (
    x: number,
    z: number,
    dir: number,
    h: number,
    caida: number,
    ancho: number,
    tramos: number,
  ) => {
    const c = Math.cos(dir),
      s = Math.sin(dir),
      brillo = 0.75 + rand() * 0.5,
      seca = rand() < tono.secas,
      punta = seca ? tono.seca : tono.punta,
      first = pos.length / 3;
    for (let i = 0; i <= tramos; i++) {
      const t = i / tramos,
        w = (ancho / 2) * (1 - t * t),
        px = x + c * caida * t * t,
        pz = z + s * caida * t * t,
        y = h * t * (1 - 0.22 * t * Math.min(1, caida / h));
      for (const lado of i === tramos ? [0] : [-1, 1]) {
        pos.push(px - s * w * lado, y, pz + c * w * lado);
        nor.push(c * 0.35, 0.94, s * 0.35);
        uv.push(lado / 2 + 0.5, t);
        for (let k = 0; k < 3; k++)
          col.push((tono.raiz[k]! + (punta[k]! - tono.raiz[k]!) * t) * brillo);
      }
    }
    const tri = (i: number, j: number, k: number) =>
      index.push(first + i, first + j, first + k, first + i, first + k, first + j);
    for (let i = 0; i < tramos - 1; i++) {
      tri(2 * i, 2 * i + 1, 2 * i + 2);
      tri(2 * i + 1, 2 * i + 3, 2 * i + 2);
    }
    tri(2 * tramos - 2, 2 * tramos - 1, 2 * tramos);
  };

  const matas = sand ? (low ? 26 : 60) : low ? 260 : 900;
  for (let i = 0; i < matas; i++) {
    const x = b.minX - 3.5 + rand() * (b.width + 7),
      z = b.minZ - 3.5 + rand() * (b.depth + 7),
      talla = 0.55 + rand() * 0.75,
      hojas = sand ? 7 + Math.floor(rand() * 9) : 4 + Math.floor(rand() * 4);
    // El azar se gasta igual aunque la mata caiga bajo la casa: el resto no cambia de lugar al agrandarla.
    const bajoTecho = inside({ x, z }, contour);
    for (let k = 0; k < hojas; k++) {
      const dir = rand() * Math.PI * 2,
        r = rand() * (sand ? 0.045 : 0.07),
        h = (sand ? 0.16 + rand() * 0.24 : 0.03 + rand() * 0.055) * talla,
        caida = h * (0.25 + rand() * 0.75);
      if (!bajoTecho)
        hoja(
          x + Math.cos(dir) * r,
          z + Math.sin(dir) * r,
          dir + (rand() - 0.5),
          h,
          caida,
          sand ? 0.006 : 0.005,
          sand ? 4 : 2,
        );
      else for (let n = 0; n < 3; n++) rand();
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  return g;
}

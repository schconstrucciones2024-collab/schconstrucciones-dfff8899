import type { Tarea } from "./tandas";

/**
 * La casa en bloquecitos, para saber por dónde pasa la luz. Cada triángulo que se dibuja marca los bloques que toca: cuánto tapan y de qué
 * color es cada una de sus caras. Después, un rayo avanza de bloque en bloque hasta dar con algo. No usa Three ni conoce la casa: recibe las
 * mismas mallas que se dibujan, así que sirve para cualquier diseño.
 */

export type Terna = [number, number, number];
/** Una malla (o un grupo de sus triángulos) con un solo color. */
export type Pieza = {
  /** Vértices: x, y, z de corrido, cada `paso` números a partir de `inicio`. */
  pos: ArrayLike<number>;
  paso: number;
  inicio: number;
  indice: ArrayLike<number> | null;
  /** Tramo del índice (o de los vértices) que se dibuja. */
  desde: number;
  cuantos: number;
  /** De la pieza al marco de la casa (4 × 4, por columnas). */
  matriz: ArrayLike<number>;
  /** Color lineal: cuánta luz devuelve (0–1). */
  color: Terna;
};
export type Caja = { min: Terna; max: Terna };

/** Caras de un bloque: +x, −x, +y, −y, +z, −z. */
export const CARAS = 6;
export const NORMALES: readonly Terna[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** Lo que tapa menos que esto (barandas, rejas, patas) deja pasar parte de la luz. */
const MACIZO = 0.6;
/** Un hueco cerrado más chico que esto (m³) no es un ambiente: es el interior de un mueble o de un muro. */
const HUECO = 1.2;
/** Cuánto se corre cada cara hacia adentro antes de buscar su bloque (m): una pared no ocupa más bloques que los suyos. */
const ADENTRO = 0.02;

/** Resultado del último rayo que dio con algo (ver `trazar`): qué bloque (número de orden), por qué cara y a qué distancia. */
export const golpe = { bloque: 0, cara: 0, t: 0 };

export class Bloques {
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  /** Cuánto tapa cada bloque (0–255). */
  readonly tapa: Uint8Array;
  /** Número de orden de los bloques ocupados, o −1. */
  readonly orden: Int32Array;
  ocupados = 0;
  /** De cada bloque ocupado: su lugar en la grilla. */
  lugar = new Int32Array(4096);
  /** De cada bloque ocupado, por cara: color × área y área. */
  private caras = new Float32Array(4096 * CARAS * 4);

  /** `min`: esquina de la grilla. `cuantos`: bloques a lo largo de cada eje. `lado`: lado de cada bloque (m). */
  constructor(
    readonly min: Terna,
    cuantos: Terna,
    readonly lado: number,
  ) {
    [this.nx, this.ny, this.nz] = cuantos;
    const total = this.nx * this.ny * this.nz;
    this.tapa = new Uint8Array(total);
    this.orden = new Int32Array(total).fill(-1);
  }

  private bloqueEn(x: number, y: number, z: number): number {
    const { lado, min, nx, ny, nz } = this,
      i = Math.floor((x - min[0]) / lado),
      j = Math.floor((y - min[1]) / lado),
      k = Math.floor((z - min[2]) / lado);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return -1;
    return i + nx * (j + ny * k);
  }
  private ocupar(celda: number): number {
    let o = this.orden[celda]!;
    if (o >= 0) return o;
    o = this.ocupados++;
    if (o >= this.lugar.length) {
      const lugar = new Int32Array(this.lugar.length * 2),
        caras = new Float32Array(this.caras.length * 2);
      lugar.set(this.lugar);
      caras.set(this.caras);
      this.lugar = lugar;
      this.caras = caras;
    }
    this.lugar[o] = celda;
    this.orden[celda] = o;
    return o;
  }

  /** Marca los bloques que tocan los triángulos de la pieza: cada uno se reparte en muestras de un tercio de bloque. */
  *agregar(p: Pieza): Tarea<void> {
    const { pos, paso: salto, inicio, indice, matriz: m, color } = p,
      tercio = this.lado / 3,
      v = new Float64Array(9);
    // cada tanto se suelta el hilo: por triángulos leídos y por muestras tomadas (un solo triángulo grande lleva miles)
    let trabajo = 0;
    for (let t = p.desde; t + 2 < p.desde + p.cuantos; t += 3) {
      if (++trabajo > 4000) {
        trabajo = 0;
        yield;
      }
      for (let k = 0; k < 3; k++) {
        const q = inicio + salto * (indice ? indice[t + k]! : t + k),
          x = pos[q]!,
          y = pos[q + 1]!,
          z = pos[q + 2]!;
        v[k * 3] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!;
        v[k * 3 + 1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!;
        v[k * 3 + 2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
      }
      const ux = v[3]! - v[0]!,
        uy = v[4]! - v[1]!,
        uz = v[5]! - v[2]!,
        wx = v[6]! - v[0]!,
        wy = v[7]! - v[1]!,
        wz = v[8]! - v[2]!;
      let nx = uy * wz - uz * wy,
        ny = uz * wx - ux * wz,
        nz = ux * wy - uy * wx;
      const doble = Math.hypot(nx, ny, nz);
      if (!(doble > 1e-9)) continue;
      nx /= doble;
      ny /= doble;
      nz /= doble;
      // el lado más largo de base: un triángulo finito no gasta muestras a lo ancho
      const l0 = Math.hypot(ux, uy, uz),
        l1 = Math.hypot(v[6]! - v[3]!, v[7]! - v[4]!, v[8]! - v[5]!),
        l2 = Math.hypot(wx, wy, wz),
        a = l0 >= l1 && l0 >= l2 ? 0 : l1 >= l2 ? 3 : 6,
        b = (a + 3) % 9,
        c = (a + 6) % 9,
        largo = Math.max(l0, l1, l2),
        filas = Math.max(1, Math.ceil(doble / largo / tercio)),
        columnas = Math.max(1, Math.ceil(largo / tercio));
      for (let f = 0; f < filas; f++) {
        const s = (f + 0.5) / filas,
          n = Math.max(1, Math.ceil(columnas * (1 - s))),
          area = (doble * (1 - s)) / filas / n;
        trabajo += n;
        for (let g = 0; g < n; g++) {
          const r = ((g + 0.5) / n) * (1 - s),
            q = 1 - s - r,
            celda = this.bloqueEn(
              q * v[a]! + r * v[b]! + s * v[c]! - nx * ADENTRO,
              q * v[a + 1]! + r * v[b + 1]! + s * v[c + 1]! - ny * ADENTRO,
              q * v[a + 2]! + r * v[b + 2]! + s * v[c + 2]! - nz * ADENTRO,
            );
          if (celda < 0) continue;
          const o = this.ocupar(celda) * CARAS * 4;
          this.sumar(o + (nx > 0 ? 0 : 4), Math.abs(nx) * area, color);
          this.sumar(o + (ny > 0 ? 8 : 12), Math.abs(ny) * area, color);
          this.sumar(o + (nz > 0 ? 16 : 20), Math.abs(nz) * area, color);
        }
      }
    }
  }
  private sumar(i: number, area: number, color: Terna) {
    const c = this.caras;
    c[i] = c[i]! + area * color[0];
    c[i + 1] = c[i + 1]! + area * color[1];
    c[i + 2] = c[i + 2]! + area * color[2];
    c[i + 3] = c[i + 3]! + area;
  }

  /** Cuando ya están todas las piezas: cuánto tapa cada bloque, y los huecos de muebles y muros, macizos. */
  *cerrar(): Tarea<void> {
    const { caras, lugar, tapa } = this,
      area = this.lado * this.lado;
    for (let o = 0; o < this.ocupados; o++) {
      const i = o * CARAS * 4,
        proyecta =
          Math.max(
            caras[i + 3]! + caras[i + 7]!,
            caras[i + 11]! + caras[i + 15]!,
            caras[i + 19]! + caras[i + 23]!,
          ) / area;
      // un listón tiene dos caras por lado: tapa la mitad de lo que suman
      tapa[lugar[o]!] = proyecta >= MACIZO ? 255 : Math.round(proyecta * 0.55 * 255);
    }
    yield;
    yield* this.rellenarHuecos();
  }
  private *rellenarHuecos(): Tarea<void> {
    const { nx, ny, nz, tapa } = this,
      total = nx * ny * nz,
      visto = new Uint8Array(total),
      cola = new Int32Array(total),
      minimo = HUECO / this.lado ** 3,
      pasa = (c: number) => tapa[c]! < 128;
    let pasos = 0;
    for (let semilla = 0; semilla < total; semilla++) {
      if (visto[semilla] || !pasa(semilla)) continue;
      let desde = 0,
        hasta = 0,
        // lo que llega al borde de la grilla (debajo de un alero, atrás de un pretil) está al aire libre, aunque sea chico
        cerrado = true;
      cola[hasta++] = semilla;
      visto[semilla] = 1;
      while (desde < hasta) {
        const c = cola[desde++]!,
          i = c % nx,
          j = Math.floor(c / nx) % ny,
          k = Math.floor(c / (nx * ny));
        if (i === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) cerrado = false;
        if (i > 0 && !visto[c - 1] && pasa(c - 1)) visto[(cola[hasta++] = c - 1)] = 1;
        if (i < nx - 1 && !visto[c + 1] && pasa(c + 1)) visto[(cola[hasta++] = c + 1)] = 1;
        if (j > 0 && !visto[c - nx] && pasa(c - nx)) visto[(cola[hasta++] = c - nx)] = 1;
        if (j < ny - 1 && !visto[c + nx] && pasa(c + nx)) visto[(cola[hasta++] = c + nx)] = 1;
        const p = nx * ny;
        if (k > 0 && !visto[c - p] && pasa(c - p)) visto[(cola[hasta++] = c - p)] = 1;
        if (k < nz - 1 && !visto[c + p] && pasa(c + p)) visto[(cola[hasta++] = c + p)] = 1;
        if (++pasos % 60000 === 0) yield;
      }
      if (cerrado && hasta < minimo) for (let q = 0; q < hasta; q++) tapa[cola[q]!] = 255;
    }
  }

  /** Color de una cara de un bloque ocupado. Si esa cara no tiene nada dibujado, el del bloque entero. */
  color(bloque: number, cara: number, out: Terna): Terna {
    const { caras } = this,
      i = (bloque * CARAS + cara) * 4,
      area = caras[i + 3]!;
    if (area > 1e-7) {
      out[0] = caras[i]! / area;
      out[1] = caras[i + 1]! / area;
      out[2] = caras[i + 2]! / area;
      return out;
    }
    let r = 0,
      g = 0,
      b = 0,
      suma = 0;
    for (let c = 0; c < CARAS; c++) {
      const q = (bloque * CARAS + c) * 4;
      r += caras[q]!;
      g += caras[q + 1]!;
      b += caras[q + 2]!;
      suma += caras[q + 3]!;
    }
    const k = suma > 0 ? 1 / suma : 0;
    out[0] = r * k;
    out[1] = g * k;
    out[2] = b * k;
    return out;
  }
  /** Centro de un bloque ocupado. */
  centro(bloque: number, out: Terna): Terna {
    const c = this.lugar[bloque]!,
      { nx, ny, lado, min } = this;
    out[0] = min[0] + ((c % nx) + 0.5) * lado;
    out[1] = min[1] + ((Math.floor(c / nx) % ny) + 0.5) * lado;
    out[2] = min[2] + (Math.floor(c / (nx * ny)) + 0.5) * lado;
    return out;
  }
  /** ¿Ese punto está dentro de algo macizo? */
  macizo(x: number, y: number, z: number): boolean {
    const c = this.bloqueEn(x, y, z);
    return c >= 0 && this.tapa[c]! >= 128;
  }

  /**
   * Sigue un rayo de bloque en bloque (Amanatides y Woo, 1987), hasta `lejos` metros. Devuelve cuánto de la luz queda: 0 si dio con algo macizo
   * (y deja en `golpe` qué), menos de 1 si pasó entre barrotes. Con `azar` (0–1) lo que tapa a medias frena a una parte de los rayos en lugar de
   * atenuarlos. El bloque de donde sale no cuenta.
   */
  trazar(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    lejos: number,
    azar = -1,
  ): number {
    const { lado, min, nx, ny, nz, tapa, orden } = this,
      ix = dx !== 0 ? 1 / dx : 1e30,
      iy = dy !== 0 ? 1 / dy : 1e30,
      iz = dz !== 0 ? 1 / dz : 1e30;
    // en unidades de bloque
    const px = (x - min[0]) / lado,
      py = (y - min[1]) / lado,
      pz = (z - min[2]) / lado;
    // entra a la grilla
    let t = 0,
      hasta = lejos / lado;
    const ax = (0 - px) * ix,
      bx = (nx - px) * ix,
      ay = (0 - py) * iy,
      by = (ny - py) * iy,
      az = (0 - pz) * iz,
      bz = (nz - pz) * iz,
      entra = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)),
      sale = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
    if (sale <= Math.max(entra, 0) || entra >= hasta) return 1;
    let cara = 0;
    const afuera = entra > 0;
    if (afuera) {
      t = entra + 1e-5;
      cara =
        entra === Math.min(ax, bx)
          ? dx > 0
            ? 1
            : 0
          : entra === Math.min(ay, by)
            ? dy > 0
              ? 3
              : 2
            : dz > 0
              ? 5
              : 4;
    }
    if (sale < hasta) hasta = sale;
    let i = Math.min(nx - 1, Math.max(0, Math.floor(px + dx * t))),
      j = Math.min(ny - 1, Math.max(0, Math.floor(py + dy * t))),
      k = Math.min(nz - 1, Math.max(0, Math.floor(pz + dz * t)));
    const sx = dx > 0 ? 1 : -1,
      sy = dy > 0 ? 1 : -1,
      sz = dz > 0 ? 1 : -1,
      tx = Math.abs(ix),
      ty = Math.abs(iy),
      tz = Math.abs(iz);
    let mx = ((dx > 0 ? i + 1 : i) - px) * ix,
      my = ((dy > 0 ? j + 1 : j) - py) * iy,
      mz = ((dz > 0 ? k + 1 : k) - pz) * iz;
    if (dx === 0) mx = 1e30;
    if (dy === 0) my = 1e30;
    if (dz === 0) mz = 1e30;
    let c = i + nx * (j + ny * k),
      queda = 1,
      primero = !afuera;
    const corte = azar >= 0 ? azar : 0.04;
    const saltoY = sy * nx,
      saltoZ = sz * nx * ny;
    for (;;) {
      const v = tapa[c]!;
      if (v > 0 && !primero) {
        // el relleno de un mueble no tiene color propio: vale el de la cara por la que se entró
        if (orden[c]! >= 0) {
          golpe.bloque = orden[c]!;
          golpe.cara = cara;
        }
        queda *= 1 - v / 255;
        if (queda < corte) {
          golpe.t = t * lado;
          return 0;
        }
      }
      primero = false;
      if (mx < my) {
        if (mx < mz) {
          t = mx;
          mx += tx;
          i += sx;
          c += sx;
          if (i < 0 || i >= nx) return azar >= 0 ? 1 : queda;
          cara = sx > 0 ? 1 : 0;
        } else {
          t = mz;
          mz += tz;
          k += sz;
          c += saltoZ;
          if (k < 0 || k >= nz) return azar >= 0 ? 1 : queda;
          cara = sz > 0 ? 5 : 4;
        }
      } else if (my < mz) {
        t = my;
        my += ty;
        j += sy;
        c += saltoY;
        if (j < 0 || j >= ny) return azar >= 0 ? 1 : queda;
        cara = sy > 0 ? 3 : 2;
      } else {
        t = mz;
        mz += tz;
        k += sz;
        c += saltoZ;
        if (k < 0 || k >= nz) return azar >= 0 ? 1 : queda;
        cara = sz > 0 ? 5 : 4;
      }
      if (t >= hasta) return azar >= 0 ? 1 : queda;
    }
  }
}

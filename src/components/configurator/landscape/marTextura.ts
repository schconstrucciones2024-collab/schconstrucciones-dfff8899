import { rng } from "@/lib/landscape";
import type { Tarea } from "@/lib/tandas";

/**
 * Textura del agua del mar abierto, dibujada por el visor (no es una foto) y sin costuras al repetirse:
 *
 * - rojo: en qué orden se deshace la espuma en cada punto. Con mucha espuma tapa todo; con poca quedan los hilos del encaje;
 * - verde y azul: pendiente de las olas chicas que levanta el viento;
 * - alfa: manchas suaves, para que nada salga parejo.
 */

/** Ruido suave que se repite cada `n` píxeles, con `celdas` manchas por lado. */
function manchas(n: number, celdas: number, azar: () => number): (x: number, y: number) => number {
  const v = Float32Array.from({ length: celdas * celdas }, azar),
    en = (i: number, j: number) =>
      v[(((j % celdas) + celdas) % celdas) * celdas + (((i % celdas) + celdas) % celdas)] as number;
  return (x, y) => {
    const u = (x / n) * celdas,
      w = (y / n) * celdas,
      i = Math.floor(u),
      j = Math.floor(w),
      a = u - i,
      b = w - j,
      p = a * a * (3 - 2 * a),
      q = b * b * (3 - 2 * b);
    return (
      (en(i, j) * (1 - p) + en(i + 1, j) * p) * (1 - q) +
      (en(i, j + 1) * (1 - p) + en(i + 1, j + 1) * p) * q
    );
  };
}
/** Burbujas: cuán cerca está un punto del borde entre dos (1 en el borde, 0 en el medio). */
function burbujas(n: number, celdas: number, azar: () => number): (x: number, y: number) => number {
  const px = Float32Array.from({ length: celdas * celdas }, azar),
    py = Float32Array.from({ length: celdas * celdas }, azar);
  return (x, y) => {
    const u = (x / n) * celdas,
      w = (y / n) * celdas,
      i = Math.floor(u),
      j = Math.floor(w);
    let a = 9,
      b = 9;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const k =
            ((((j + dj) % celdas) + celdas) % celdas) * celdas +
            ((((i + di) % celdas) + celdas) % celdas),
          ex = i + di + (px[k] as number) - u,
          ey = j + dj + (py[k] as number) - w,
          d = ex * ex + ey * ey;
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
    return 1 - Math.min(1, (Math.sqrt(b) - Math.sqrt(a)) / 0.62);
  };
}

/** Olas chicas que entran enteras en la textura: cuántas a lo ancho y a lo alto, con qué fuerza y corridas. */
const ONDAS = 44;
/** Pendiente (en desvíos) que entra en los 8 bits. */
const TOPE = 3;

export function* texturaDeMar(n: number): Tarea<Uint8Array<ArrayBuffer>> {
  const azar = rng(20261226),
    out = new Uint8Array(n * n * 4),
    espuma = new Float32Array(n * n),
    tuerceX = manchas(n, 5, azar),
    tuerceY = manchas(n, 5, azar),
    tuerceX2 = manchas(n, 19, azar),
    tuerceY2 = manchas(n, 19, azar),
    grandes = burbujas(n, 7, azar),
    medianas = burbujas(n, 17, azar),
    chicas = burbujas(n, 41, azar),
    ralas = manchas(n, 9, azar),
    nubes = [4, 9, 21].map((c) => manchas(n, c, azar)) as [
      (x: number, y: number) => number,
      (x: number, y: number) => number,
      (x: number, y: number) => number,
    ];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = i + n * (0.1 * (tuerceX(i, j) - 0.5) + 0.03 * (tuerceX2(i, j) - 0.5)),
        y = j + n * (0.1 * (tuerceY(i, j) - 0.5) + 0.03 * (tuerceY2(i, j) - 0.5));
      espuma[j * n + i] =
        0.46 * grandes(x, y) + 0.32 * medianas(x, y) + 0.2 * chicas(x, y) + 0.34 * ralas(i, j);
      out[(j * n + i) * 4 + 3] = Math.round(
        255 * (0.55 * nubes[0](i, j) + 0.3 * nubes[1](i, j) + 0.15 * nubes[2](i, j)),
      );
    }
    if (j % 12 === 11) yield;
  }
  // pareja: la misma cantidad de puntos en cada valor, así «cuánta espuma hay» es la parte del agua que tapa
  const orden = new Uint32Array(4096),
    [min, max] = espuma.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [9, -9]),
    caja = (v: number) => Math.min(4095, Math.floor(((v - min) / (max - min)) * 4096));
  for (const v of espuma) orden[caja(v)]!++;
  for (let k = 1; k < 4096; k++) orden[k]! += orden[k - 1] as number;
  for (let k = 0; k < n * n; k++)
    out[k * 4] = Math.round((255 * (orden[caja(espuma[k] as number)] as number)) / (n * n));
  yield;

  const sx = new Float32Array(n * n),
    sy = new Float32Array(n * n);
  for (let k = 0; k < ONDAS; k++) {
    // la mayoría empuja para el mismo lado, con el viento; unas pocas cruzan
    const veces = 2.4 * Math.pow(26 / 2.4, k / (ONDAS - 1)),
      rumbo = (azar() + azar() + azar() - 1.5) * 1.5,
      kx = Math.round(veces * Math.cos(rumbo)),
      ky = Math.round(veces * Math.sin(rumbo)),
      largo = Math.hypot(kx, ky) || 1,
      fuerza = Math.pow(largo, -0.35) * (0.6 + 0.8 * azar()),
      paso = (2 * Math.PI * kx) / n,
      cp = Math.cos(paso),
      sp = Math.sin(paso),
      corrida = azar() * 2 * Math.PI;
    for (let j = 0; j < n; j++) {
      const f = corrida + (2 * Math.PI * ky * j) / n;
      let c = Math.cos(f),
        s = Math.sin(f);
      for (let i = 0; i < n; i++) {
        const q = j * n + i;
        sx[q]! += (fuerza * kx * c) / largo;
        sy[q]! += (fuerza * ky * c) / largo;
        const c1 = c * cp - s * sp;
        s = s * cp + c * sp;
        c = c1;
      }
    }
    if (k % 6 === 5) yield;
  }
  let suma = 0;
  for (let k = 0; k < n * n; k++) suma += (sx[k] as number) ** 2 + (sy[k] as number) ** 2;
  const escala = 127.5 / TOPE / Math.sqrt(suma / (n * n)),
    byte = (v: number) => Math.round(Math.min(255, Math.max(0, 127.5 + v * escala)));
  for (let k = 0; k < n * n; k++) {
    out[k * 4 + 1] = byte(sx[k] as number);
    out[k * 4 + 2] = byte(sy[k] as number);
  }
  return out;
}

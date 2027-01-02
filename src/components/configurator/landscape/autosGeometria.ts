import { rng } from "@/lib/landscape";
import { MEDIDA_AUTO, type Auto, type Color } from "@/lib/pueblo";
import { SIN_BASE, type Malla, type P3 } from "./puebloMalla";
import { VIDRIO, por } from "./puebloTintes";

/**
 * Los autos del pueblo: un sedán o un familiar, una camioneta con caja y una casa rodante. Son siluetas de fondo, sin marca ni matrícula:
 * carrocería con el techo más angosto que la base, vidrios, paragolpes, luces y cuatro ruedas.
 */

const GOMA: Color = [0.026, 0.026, 0.028],
  LLANTA: Color = [0.3, 0.3, 0.31],
  PLASTICO: Color = [0.05, 0.05, 0.055],
  FARO: Color = [0.7, 0.7, 0.68],
  LUZ_ROJA: Color = [0.34, 0.02, 0.02];

/** Un volumen que se angosta hacia arriba: planta de abajo y de arriba como [medio ancho, atrás, adelante]. */
function tronco(
  m: Malla,
  y0: number,
  [a0, b0, b1]: readonly [number, number, number],
  y1: number,
  [a1, c0, c1]: readonly [number, number, number],
  tapa = true,
) {
  const abajo: P3[] = [
      [-a0, y0, b1],
      [a0, y0, b1],
      [a0, y0, b0],
      [-a0, y0, b0],
    ],
    arriba: P3[] = [
      [-a1, y1, c1],
      [a1, y1, c1],
      [a1, y1, c0],
      [-a1, y1, c0],
    ];
  for (let k = 0; k < 4; k++) {
    const i = (k + 1) % 4;
    m.cara([abajo[k] as P3, abajo[i] as P3, arriba[i] as P3, arriba[k] as P3], 0, y0);
  }
  if (tapa) m.cara([arriba[0] as P3, arriba[1] as P3, arriba[2] as P3, arriba[3] as P3]);
}
function ruedas(m: Malla, a: number, ejes: readonly number[], r: number, fino: boolean) {
  for (const b of ejes)
    for (const s of [1, -1]) {
      m.pinta("liso", GOMA, 0.6);
      m.palo([s * (a - 0.2), r, b], [s * (a - 0.01), r, b], r, r, fino ? 10 : 6);
      if (!fino) continue;
      m.pinta("liso", LLANTA, 0.8);
      m.palo([s * (a - 0.03), r, b], [s * (a + 0.005), r, b], r * 0.62, r * 0.58, 8);
    }
}

export function armarAuto(m: Malla, c: Auto, fino: boolean) {
  const [a, l] = MEDIDA_AUTO[c.que],
    azar = rng(c.semilla * 389 + 11),
    suerte = azar();
  m.en(c.x, c.y, c.z, c.giro).parte(c.x, c.y + 2, c.z, l, suerte);
  // la sombra apretada de abajo
  m.pinta("liso", [0.02, 0.02, 0.02], 0.3);
  m.caja(-a + 0.1, a - 0.1, 0.16, 0.34, -l + 0.15, l - 0.15, SIN_BASE);
  if (c.que === "rodante") {
    m.pinta("liso", c.color, 0.95);
    tronco(m, 0.42, [a, -l, l * 0.42], 2.72, [a - 0.04, -l + 0.05, l * 0.34]);
    // la cabina, adelante, y la cucheta que la cubre
    tronco(m, 0.42, [a - 0.08, l * 0.42, l], 1.12, [a - 0.1, l * 0.42, l - 0.1]);
    tronco(m, 1.12, [a - 0.1, l * 0.42, l - 0.14], 1.92, [a - 0.16, l * 0.42, l - 0.72], false);
    tronco(m, 1.92, [a - 0.04, l * 0.3, l - 0.5], 2.66, [a - 0.1, l * 0.3, l - 0.78]);
    m.pinta("liso", [0.16, 0.24, 0.36], 0.95);
    for (const s of [1, -1])
      m.caja(
        s > 0 ? a - 0.005 : -a - 0.012,
        s > 0 ? a + 0.012 : -a + 0.005,
        0.95,
        1.1,
        -l + 0.1,
        l * 0.38,
      );
    m.delante = 1;
    m.pinta("vidrio", VIDRIO);
    for (const s of [1, -1]) {
      m.caja(
        s > 0 ? a - 0.03 : -a - 0.02,
        s > 0 ? a + 0.02 : -a + 0.03,
        1.5,
        2.1,
        -l * 0.62,
        -l * 0.2,
      );
      m.caja(
        s > 0 ? a - 0.16 : -a + 0.06,
        s > 0 ? a - 0.06 : -a + 0.16,
        1.2,
        1.84,
        l * 0.5,
        l * 0.7,
      );
    }
    m.cara([
      [-a + 0.2, 1.16, l - 0.15],
      [a - 0.2, 1.16, l - 0.15],
      [a - 0.26, 1.88, l - 0.66],
      [-a + 0.26, 1.88, l - 0.66],
    ]);
    m.delante = 0;
    ruedas(m, a, [-l * 0.5, l * 0.64], 0.35, fino);
    return;
  }
  const caja = c.que === "camioneta",
    alta = caja ? 0.12 : suerte < 0.35 ? 0.08 : 0,
    cintura = 0.86 + alta,
    techo = 1.44 + alta * 2.2,
    familiar = !caja && azar() < 0.45,
    // dónde empieza y termina la cabina
    atras = caja ? -0.35 : familiar ? -l + 0.22 : -l + 0.72,
    adelante = l - (caja ? 1.5 : 1.15);
  m.pinta("liso", c.color, 0.95);
  // costados: de la panza a la cintura, con el capó más bajo que el baúl
  tronco(m, 0.3, [a - 0.03, -l, l], 0.62, [a, -l + 0.02, l - 0.02], false);
  tronco(m, 0.62, [a, -l + 0.02, adelante], cintura, [a - 0.05, -l + 0.07, adelante - 0.06], !caja);
  tronco(m, 0.62, [a, adelante, l - 0.02], cintura - 0.02, [a - 0.07, adelante - 0.06, l - 0.24]);
  if (caja) {
    // la caja abierta: el piso hundido entre los costados
    m.pinta("liso", PLASTICO, 0.45);
    m.caja(-a + 0.14, a - 0.14, 0.66, 0.7, -l + 0.14, atras, 4);
    m.pinta("liso", por(c.color, 0.85), 0.7);
    for (const s of [1, -1])
      m.caja(
        s > 0 ? a - 0.15 : -a + 0.05,
        s > 0 ? a - 0.05 : -a + 0.15,
        0.66,
        cintura,
        -l + 0.07,
        atras,
      );
    m.caja(-a + 0.05, a - 0.05, 0.66, cintura, -l + 0.07, -l + 0.16);
  }
  // los vidrios, apenas adentro, y el techo
  m.pinta("vidrio", VIDRIO);
  const ancho = a - 0.07,
    arriba = a - 0.22;
  tronco(
    m,
    cintura,
    [ancho, atras, adelante - 0.05],
    techo - 0.05,
    [arriba, atras + (familiar || caja ? 0.16 : 0.5), adelante - 0.78],
    false,
  );
  m.pinta("liso", c.color, 1);
  tronco(
    m,
    techo - 0.06,
    [arriba + 0.015, atras + (familiar || caja ? 0.14 : 0.48), adelante - 0.75],
    techo,
    [arriba - 0.06, atras + (familiar || caja ? 0.24 : 0.58), adelante - 0.86],
  );
  if (fino) {
    // los parantes
    for (const s of [1, -1])
      m.viga(
        [s * (ancho - 0.005), cintura, (atras + adelante) / 2 - 0.12],
        [s * (arriba + 0.01), techo - 0.05, (atras + adelante) / 2 - 0.2],
        0.05,
        0.07,
        [0, 0, 1],
        false,
      );
    m.pinta("liso", PLASTICO, 0.8);
    m.caja(-a + 0.02, a - 0.02, 0.34, 0.52, l - 0.04, l + 0.05);
    m.caja(-a + 0.02, a - 0.02, 0.34, 0.52, -l - 0.05, -l + 0.04);
    for (const s of [1, -1])
      m.caja(
        s > 0 ? a - 0.02 : -a - 0.14,
        s > 0 ? a + 0.14 : -a + 0.02,
        cintura + 0.02,
        cintura + 0.14,
        adelante - 0.35,
        adelante - 0.27,
      );
  }
  m.delante = 1;
  for (const s of [1, -1]) {
    const [u0, u1] = s > 0 ? [a - 0.42, a - 0.08] : [-a + 0.08, -a + 0.42];
    m.pinta("liso", FARO);
    m.caja(u0, u1, 0.64, 0.76, l - 0.1, l + 0.005, 16 + 4);
    m.pinta("liso", LUZ_ROJA);
    m.caja(u0, u1, 0.68, 0.82, -l + 0.01, -l + 0.1, 32);
  }
  m.delante = 0;
  ruedas(m, a, [-l * 0.62, l * 0.64], caja ? 0.37 : 0.31, fino);
}

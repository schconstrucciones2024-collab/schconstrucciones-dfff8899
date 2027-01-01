import {
  CIELO_ALT,
  CIELO_AZ,
  calcularCielo,
  cieloHacia,
  luzDelCieloAbierto,
  transmitancia,
  type Cielo,
  type Rgb,
} from "./atmosfera";
import {
  MOONLIGHT,
  clamp,
  hexToRgb,
  lerp,
  skyAt,
  smoothstep,
  sunDirection,
  type SkyState,
} from "./skyModel";

/**
 * El cielo calculado (`atmosfera.ts`) puesto a la hora del visor y en las unidades de la escena. De acá salen, con la misma cuenta, el domo, el
 * sol, lo que reflejan los materiales, la bruma, la luz ambiente y la que tiñe las nubes. De noche sigue el degradé de `SKY_KEYS`.
 */

/** La luz del sol fuera de la atmósfera, en la escala de las luces del visor: al mediodía llegan unos 4,4 al suelo. */
export const LUZ_DEL_SOL = 5.3;
/** Balance de blancos de la cámara, a mitad de camino entre el sol del mediodía y la sombra: un muro blanco al sol se ve blanco, apenas cálido. */
const BALANCE: Rgb = [0.96, 1, 1.07];
/** La luz principal nunca baja de esta altura (seno): con el sol a ras del suelo, la sombra de la casa no entraría en el mapa de sombras. */
const ALTO_MINIMO = 0.12;
/** Altura de las nubes a la que se mira cuánto sol les llega (km): un rato después de ponerse, todavía las alumbra. */
const ALTO_NUBES = 1.8;

const GRADO = Math.PI / 180;
const aLineal = (v: number) =>
  v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
export const linealDe = (hex: string): Rgb => hexToRgb(hex).map(aLineal) as Rgb;
export const brillo = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

/**
 * Altura del sol con la que se pinta el cielo (grados). En el visor el sol baja parejo y el anochecer entero pasaría en media hora; para que se
 * pueda recorrer con el control, cerca del horizonte y por debajo baja cuatro veces más despacio.
 */
export function alturaParaElCielo(altura: number): number {
  const x = altura - 3,
    s = 1.2;
  return 3 + 0.63 * x + 0.37 * (Math.sqrt(x * x + s * s) - s);
}
/** Hacia dónde está el sol que pinta el cielo: el rumbo de verdad y la altura de `alturaParaElCielo`. */
export function solDelCielo(hour: number): Rgb {
  const s = sunDirection(hour),
    alto = alturaParaElCielo(Math.asin(clamp(s[1], -1, 1)) / GRADO) * GRADO,
    h = Math.hypot(s[0], s[2]) || 1,
    c = Math.cos(alto);
  return [(s[0] / h) * c, Math.sin(alto), (s[2] / h) * c];
}

type Tabla = readonly (readonly [altura: number, valor: number])[];
/** Valor de la tabla a una altura del sol (grados), en escala logarítmica: son diafragmas. */
function enTabla(t: Tabla, altura: number): number {
  const primero = t[0]!,
    ultimo = t[t.length - 1]!;
  if (altura <= primero[0]) return primero[1];
  if (altura >= ultimo[0]) return ultimo[1];
  let i = 0;
  while (altura > t[i + 1]![0]) i++;
  const [a, va] = t[i]!,
    [b, vb] = t[i + 1]!;
  return Math.exp(lerp(Math.log(va), Math.log(vb), (altura - a) / (b - a)));
}
/**
 * Cuánto más que de día se deja entrar la luz del cielo a medida que baja el sol. Entre el mediodía y el fin del crepúsculo hay unas mil veces
 * menos luz; el ojo se va acostumbrando, y acá hace lo mismo para que el cielo se apague de a poco.
 */
const APERTURA: Tabla = [
  [-9, 92],
  [-6.5, 62],
  [-5, 42],
  [-4, 33],
  [-3, 23],
  [-2, 14.5],
  [-1, 7.8],
  [0, 4.5],
  [2, 2.3],
  [4, 1.6],
  [8, 1.15],
  [14, 1],
];
export const apertura = (altura: number) => enTabla(APERTURA, altura);
/** Exposición del visor: al anochecer las paredes reciben mucho menos que lo que brilla el cielo, y una foto se expone para la casa. */
const EXPOSICION: Tabla = [
  [-17, 1.85],
  [-9.8, 1.95],
  [-7, 2.15],
  [-4.5, 2.35],
  [-2, 2.4],
  [0, 2.15],
  [2, 1.74],
  [5, 1.44],
  [10, 1.28],
  [18, 1.17],
  [32, 1.06],
  [50, 0.99],
];
export const exposicion = (altura: number) => enTabla(EXPOSICION, altura);

/** La luz que da sombra: el sol o, cuando ya no alumbra, la luna. Color lineal con la intensidad incluida. */
export type LuzPrincipal = { hacia: Rgb; color: Rgb };

export type CieloDeLaHora = {
  estado: SkyState;
  /** Hacia dónde está el sol que pinta el cielo. */
  sol: Rgb;
  /** Tabla del cielo en unidades de la escena, ya con la noche sumada (ver `Cielo`). */
  tabla: Cielo;
  /** Color en el cenit y el promedio a ras del horizonte. */
  cenit: Rgb;
  horizonte: Rgb;
  /** Luz del cielo despejado sobre una superficie horizontal. */
  luz: Rgb;
  principal: LuzPrincipal;
  exposicion: number;
  /** Lo que se le suma al cielo cuando alumbra (no cuando se mira): de noche el ojo se acostumbra y ve más de lo que hay. */
  relleno: Rgb;
  /** Sol (o luna) y luz del cielo que reciben las nubes. */
  solEnNubes: Rgb;
  cieloEnNubes: Rgb;
};

/** Cuánto hay de noche (0–1): lo que ya no pinta el sol lo ponen los colores de la noche. */
const nocheEn = (altura: number) => smoothstep(-2.5, -7.5, altura);
/**
 * La cuenta trata cada color como una sola longitud de onda. Los conos del ojo y los sensores de una cámara reciben también parte de los colores
 * vecinos: sin esto el cielo del mediodía sale azul añil y el atardecer, más rojo que uno de verdad. Cada fila suma 1: el blanco sigue blanco.
 */
const SENSORES = [
  [0.85, 0.15, 0],
  [0.22, 0.7, 0.08],
  [0.03, 0.22, 0.75],
] as const;
const comoSeVe = (c: Rgb): Rgb =>
  SENSORES.map((f) => f[0] * c[0] + f[1] * c[1] + f[2] * c[2]) as Rgb;
/** El cielo de un día con algo de humedad, como los de la costa, es más claro que el del aire limpio que supone la cuenta. */
const CIELO_CLARO = 1.4;
/** La luna llena del visor alumbra más que la de verdad, para que de noche se entienda la casa. */
const LUNA = 2.3 * MOONLIGHT.intensity;

export function cieloDeLaHora(hour: number): CieloDeLaHora {
  const estado = skyAt(hour),
    sol = solDelCielo(hour),
    altura = Math.asin(sol[1]) / GRADO,
    quedaSol = 1 - smoothstep(-5.5, -9, altura),
    k = LUZ_DEL_SOL * apertura(altura) * quedaSol,
    /** Del cálculo a la escena: cómo se ve cada color, el balance de blancos y el diafragma. */
    aEscena = (c: Rgb, por = 1): Rgb => comoSeVe(c).map((v, i) => v * BALANCE[i]! * k * por) as Rgb,
    tabla = calcularCielo(sol[1]),
    noche = nocheEn(altura),
    // los colores de la noche son los de las 21 a las 5: el atardecer ya lo pinta el sol
    oscuro = skyAt(hour < 12 ? Math.min(hour, 5) : Math.max(hour, 21)),
    zenith = linealDe(oscuro.zenith),
    horizon = linealDe(oscuro.horizon),
    de = (t: Float32Array, p: number): Rgb => [t[p]!, t[p + 1]!, t[p + 2]!];
  for (let j = 0; j < CIELO_ALT; j++) {
    // el degradé de la noche: del horizonte al cenit
    const y = Math.sin(((j / (CIELO_ALT - 1)) ** 2 * Math.PI) / 2) ** 0.5;
    for (let i = 0; i < CIELO_AZ; i++) {
      const p = (j * CIELO_AZ + i) * 3,
        aire = aEscena(de(tabla.aire, p), CIELO_CLARO),
        polvo = aEscena(de(tabla.polvo, p), CIELO_CLARO);
      for (let c = 0; c < 3; c++) {
        tabla.aire[p + c] = aire[c]! + noche * lerp(horizon[c]!, zenith[c]!, y);
        tabla.polvo[p + c] = polvo[c]!;
      }
    }
  }
  const horizonte: Rgb = [0, 0, 0],
    v: Rgb = [0, 0, 0],
    N = 16;
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * 2 * Math.PI;
    cieloHacia(tabla, [Math.cos(a), 0.035, Math.sin(a)], sol, v);
    for (let c = 0; c < 3; c++) horizonte[c]! += v[c]! / N;
  }
  const luz = luzDelCieloAbierto(tabla),
    suelo = aEscena(transmitancia(0.05, sol[1])),
    { moonDir } = estado,
    luna = linealDe(MOONLIGHT.color),
    // la luna empieza a alumbrar cuando el sol ya no da sombra
    conLuna = LUNA * smoothstep(0.2, 0.5, moonDir[1]) * (1 - estado.day),
    manda = brillo(suelo) > conLuna * brillo(luna),
    alto = Math.max(ALTO_MINIMO, manda ? sol[1] : moonDir[1]),
    [x, , z] = manda ? sol : moonDir,
    plano = Math.sqrt(1 - alto * alto) / (Math.hypot(x, z) || 1);
  return {
    estado,
    sol,
    tabla,
    cenit: cieloHacia(tabla, [0, 1, 0], sol),
    horizonte,
    luz,
    principal: {
      hacia: [x * plano, alto, z * plano],
      color: manda ? suelo : (luna.map((v) => v * conLuna) as Rgb),
    },
    exposicion: exposicion(altura),
    relleno: luna.map((v, c) => v * noche * (0.044 + 0.014 * c)) as Rgb,
    solEnNubes: aEscena(transmitancia(ALTO_NUBES, sol[1])).map(
      (v, c) => v + luna[c]! * 0.6 * conLuna,
    ) as Rgb,
    // la del cielo de arriba y la que vuelve del suelo
    cieloEnNubes: luz.map(
      (e, c) => (0.8 * e + 0.2 * Math.max(0, sol[1]) * suelo[c]!) / Math.PI,
    ) as Rgb,
  };
}

/** Luz que recibe el suelo abierto: la del cielo y la del sol o la luna. */
const enElSuelo = ({ luz, relleno, principal }: CieloDeLaHora, alSol: number): Rgb =>
  luz.map(
    (e, c) => e + Math.PI * relleno[c]! + alSol * principal.hacia[1] * principal.color[c]!,
  ) as Rgb;
/**
 * Luz que devuelve el suelo hacia arriba (lineal): su color por lo que recibe del sol y del cielo. Ilumina aleros, cielorrasos y la parte baja de
 * los muros. `alSol`: la parte del suelo cercano que no está en sombra.
 */
export function reboteDelSuelo(cielo: CieloDeLaHora, suelo: string, alSol = 0.55): Rgb {
  const color = linealDe(suelo),
    luz = enElSuelo(cielo, alSol);
  return [0, 1, 2].map((c) => (color[c]! * luz[c]!) / Math.PI) as Rgb;
}

/** La luz que devolvería un suelo blanco, por separado: la que le llega del cielo y la del sol o la luna. */
export function sueloBlanco({ luz, relleno, principal }: CieloDeLaHora): { cielo: Rgb; sol: Rgb } {
  return {
    cielo: luz.map((e, c) => e / Math.PI + relleno[c]!) as Rgb,
    sol: principal.color.map((v) => (v * principal.hacia[1]) / Math.PI) as Rgb,
  };
}

/** Color del horizonte hacia donde mira la cámara (`x`, `z`): el de la bruma, para que lo lejano se funda con el cielo que tiene detrás. */
export function horizonteHacia(
  cielo: Pick<CieloDeLaHora, "tabla" | "sol">,
  x: number,
  z: number,
): Rgb {
  const out: Rgb = [0, 0, 0],
    v: Rgb = [0, 0, 0],
    az = Math.atan2(z, x),
    lados = [-0.5, -0.25, 0, 0.25, 0.5];
  for (const d of lados) {
    cieloHacia(cielo.tabla, [Math.cos(az + d), 0.03, Math.sin(az + d)], cielo.sol, v);
    for (let c = 0; c < 3; c++) out[c]! += v[c]! / lados.length;
  }
  return out;
}

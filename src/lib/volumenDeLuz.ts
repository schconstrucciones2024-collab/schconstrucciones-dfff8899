import { Bloques, CARAS, NORMALES, golpe, type Caja, type Terna } from "./bloquesDeLuz";
import type { Tarea } from "./tandas";

/**
 * La luz ambiente de la casa, calculada una vez y guardada en el espacio: cuánta llega a cada punto y desde dónde. Desde miles de puntos,
 * adentro y alrededor de la casa, salen rayos en todas las direcciones; los que dan con el cielo traen su luz, y los que dan con una pared, un
 * piso o el terreno, la que esa superficie devuelve. Repetida unas pocas veces, la cuenta lleva la luz de una pared a la otra: por eso un
 * ambiente se aclara cerca de la ventana, un piso de pino entibia el cielorraso y debajo de un alero hay penumbra.
 *
 * Seguir los rayos depende solo de la casa; con la hora cambia lo que trae cada uno, que es mucho menos trabajo (`iluminar`). Las lámparas van en
 * una cuenta aparte, que no depende de la hora (`encender`): prenderlas o apagarlas es sumar más o menos de lo mismo.
 * No usa Three: la parte que lo dibuja está en `components/configurator/luz/`.
 */

/** Lo que alumbra, con las direcciones en el marco de la casa. */
export type LuzDeAfuera = {
  /** Luz del cielo desde una dirección sobre el horizonte. */
  cielo: (dir: Terna, out: Terna) => void;
  /** Sol o luna: hacia dónde está y cuánto alumbra de frente. */
  sol: { hacia: Terna; color: Terna };
  /** Cuánta luz devuelve el suelo que rodea a la casa (0–1, lineal). */
  suelo: Terna;
};
/** Una luz de techo, en el marco de la casa: dónde está, cuánto alumbra hacia abajo y hasta dónde llega (m). */
export type Lampara = { en: Terna; color: Terna; alcance: number };
export type Detalle = {
  /** Distancia entre los puntos de la textura (m). Los rayos salen de uno de cada dos. */
  paso: number;
  /** Rayos por punto. */
  rayos: number;
  /** Puntos de la textura, como mucho: una casa muy grande los separa más. */
  puntos: number;
};

/** Menos puntos y menos rayos, para un celular o un equipo modesto. */
export const LIVIANO: Detalle = { paso: 0.34, rayos: 72, puntos: 70_000 };

/** Cuánto espacio alrededor de la casa abarca la cuenta (m): más allá, el suelo y los árboles reciben la luz de un campo abierto. */
const MARGEN = 3;
const ENCIMA = 1;
/** En la orilla de ese espacio se pasa de a poco a la luz de campo abierto (m). */
const ORILLA = 1.3;
/** Cuántos juegos de direcciones distintos usan los puntos vecinos: entre todos se reparten mejor el cielo. */
const JUEGOS = 8;
/**
 * Cuánto color lleva la luz que rebota. En un ambiente de pino la luz da muchas vueltas y cada vez se pone más naranja; el ojo se acostumbra a ese
 * color y no lo ve tan fuerte como lo registraría una cámara sin corregir.
 */
const COLOR_DEL_REBOTE = 0.5;
/** Ningún material devuelve más que esto. */
const MAS_CLARO = 0.85;
/**
 * Lo que recibe menos que esta parte de la luz de afuera se aclara (ver `volcar`), como hace el ojo con la penumbra: `REALCE` 1 emparejaría toda la casa.
 * Cada lado de un punto, según su propia luz: la pared que rodea a una ventana se aclara tanto como el resto de la pared. Solo en los ambientes y bajo
 * techo (`ADENTRO`: desde cuánta luz media empieza y hasta dónde llega del todo); al aire libre, las sombras quedan como son.
 */
const PENUMBRA = 0.8;
const REALCE = 0.58;
const ADENTRO = [0.85, 0.55] as const;
/**
 * Cuánto se acerca la luz de la penumbra a la de una foto de interiores, apenas cálida (`BLANCO`): el ojo, al rato de estar adentro, ve blanca una
 * pared blanca aunque la alumbren a medias el cielo azul y un piso de madera.
 */
const NEUTRA = 0.8;
const BLANCO = [1.04, 1, 0.92] as const;
/**
 * Números por punto: la luz que recibiría ahí una cara que mira hacia cada uno de los seis lados (en el orden de `NORMALES`), de cada color. Las
 * paredes, los pisos y los cielorrasos miran hacia alguno de ellos, así que su luz sale justa: la pared que rodea a una ventana recibe lo que
 * devuelve el ambiente, aunque a esos puntos les llegue casi todo de afuera. Un campo parejo de luz 1 da 1 en todos.
 */
export const DATOS = CARAS * 3;
/** Números por punto en la textura (ver `empacar`). */
export const EN_LA_PLACA = 12;

/** Una rotación al azar pero siempre la misma (Shoemake, 1992), por filas. */
function giroAlAzar(a: number, b: number, c: number): number[] {
  const r1 = Math.sqrt(1 - a),
    r2 = Math.sqrt(a),
    x = r1 * Math.sin(2 * Math.PI * b),
    y = r1 * Math.cos(2 * Math.PI * b),
    z = r2 * Math.sin(2 * Math.PI * c),
    w = r2 * Math.cos(2 * Math.PI * c);
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y - z * w),
    2 * (x * z + y * w),
    2 * (x * y + z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z - x * w),
    2 * (x * z - y * w),
    2 * (y * z + x * w),
    1 - 2 * (x * x + y * y),
  ];
}
/** Direcciones de los rayos: una espiral pareja sobre la esfera, girada distinto en cada juego. */
function direcciones(rayos: number): Float32Array {
  const d = new Float32Array(JUEGOS * rayos * 3),
    aureo = Math.PI * (3 - Math.sqrt(5)),
    parte = (v: number) => v - Math.floor(v);
  for (let j = 0; j < JUEGOS; j++) {
    const m = giroAlAzar(
      (j + 0.5) / JUEGOS,
      parte(0.37 + j * 0.7548776662),
      parte(0.11 + j * 0.5698402909),
    );
    for (let i = 0; i < rayos; i++) {
      const y = 1 - (2 * i + 1) / rayos,
        r = Math.sqrt(1 - y * y),
        x = r * Math.cos(i * aureo),
        z = r * Math.sin(i * aureo),
        p = (j * rayos + i) * 3;
      for (let k = 0; k < 3; k++) d[p + k] = m[k * 3]! * x + m[k * 3 + 1]! * y + m[k * 3 + 2]! * z;
    }
  }
  return d;
}

const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const suave = (v: number) => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};

/** Medidas de la grilla para una casa: cuánto espacio abarca y cada cuánto hay un punto. */
export function medidas(casa: Caja, { paso, puntos }: Pick<Detalle, "paso" | "puntos">) {
  const nodos = (largo: number, f: number) => Math.ceil(largo / (2 * f) + 0.5),
    ancho = casa.max[0] - casa.min[0] + 2 * MARGEN,
    fondo = casa.max[2] - casa.min[2] + 2 * MARGEN,
    alto = Math.max(1, casa.max[1]) + ENCIMA;
  let f = paso;
  for (;;) {
    const gx = nodos(ancho, f),
      gy = nodos(alto, f),
      gz = nodos(fondo, f),
      fx = 2 * gx - 1,
      fy = 2 * gy - 1,
      fz = 2 * gz - 1;
    if (fx * fy * fz <= puntos)
      return {
        f,
        gx,
        gy,
        gz,
        fx,
        fy,
        fz,
        /** Esquina de la grilla en el marco de la casa. El suelo es y = 0. */
        min: [
          (casa.min[0] + casa.max[0]) / 2 - (fx * f) / 2,
          0,
          (casa.min[2] + casa.max[2]) / 2 - (fz * f) / 2,
        ] as Terna,
      };
    f *= 1.04;
  }
}
/** Los bloques de una casa, alineados con los puntos: cada punto de la textura abarca ocho. */
export function bloquesPara(casa: Caja, detalle: Detalle): { bloques: Bloques; grilla: Grilla } {
  const grilla = medidas(casa, detalle),
    { f, min } = grilla,
    lado = f / 2,
    // de dónde a dónde hay casa, en puntos de la textura
    desde = (k: 0 | 2) => Math.floor((casa.min[k] - 0.02 - min[k]) / f),
    hasta = (k: 0 | 2) => Math.ceil((casa.max[k] + 0.02 - min[k]) / f),
    x = desde(0),
    z = desde(2),
    bloques = new Bloques(
      [min[0] + x * f, 0, min[2] + z * f],
      [
        (hasta(0) - x) * 2,
        Math.min(grilla.fy, Math.ceil((casa.max[1] + 0.02) / f)) * 2,
        (hasta(2) - z) * 2,
      ],
      lado,
    );
  return { bloques, grilla };
}
export type Grilla = ReturnType<typeof medidas>;

/** Lo que alumbra la luz `v` que llega desde `d` a cada uno de los tres lados que la ven, por su peso. */
function sumar(
  out: Float32Array,
  en: number,
  dx: number,
  dy: number,
  dz: number,
  v: Terna,
  peso: number,
) {
  for (let eje = 0; eje < 3; eje++) {
    const d = eje === 0 ? dx : eje === 1 ? dy : dz,
      o = en + (2 * eje + (d > 0 ? 0 : 1)) * 3,
      w = Math.abs(d) * peso;
    for (let k = 0; k < 3; k++) out[o + k] = out[o + k]! + v[k]! * w;
  }
}
/** Cuánto suman los cosenos de un grupo de direcciones sobre cada lado: lo que hay que dividir para que un campo parejo dé 1. */
function pesosDe(dirs: Float32Array, desde: number, cuantas: number): Float32Array {
  const w = new Float32Array(CARAS);
  for (let i = desde; i < desde + cuantas; i++)
    for (let eje = 0; eje < 3; eje++) {
      const d = dirs[i * 3 + eje]!,
        c = 2 * eje + (d > 0 ? 0 : 1);
      w[c] = w[c]! + Math.abs(d);
    }
  return w;
}

/** La luz de un campo abierto, sin ninguna casa: `DATOS` números (ver `VolumenDeLuz.puntos`). */
export function campoAbierto(l: LuzDeAfuera): Float32Array {
  const out = new Float32Array(DATOS),
    d = (esfera ??= direcciones(32)),
    n = d.length / 3,
    pesos = pesosDe(d, 0, n),
    c: Terna = [0, 0, 0],
    e: Terna = [0, 0, 0];
  let peso = 0;
  for (let i = 0; i < n; i++) {
    const y = d[i * 3 + 1]!;
    if (y < 0) continue;
    l.cielo([d[i * 3]!, y, d[i * 3 + 2]!], c);
    sumar(out, 0, d[i * 3]!, y, d[i * 3 + 2]!, c, 1);
    peso += y;
    for (let k = 0; k < 3; k++) e[k]! += y * c[k]!;
  }
  const suelo = l.suelo.map(
    (v, k) =>
      (Math.min(MAS_CLARO, v) / Math.PI) *
      ((Math.PI * e[k]!) / peso + Math.max(0, l.sol.hacia[1]) * l.sol.color[k]!),
  ) as Terna;
  for (let i = 0; i < n; i++)
    if (d[i * 3 + 1]! < 0) sumar(out, 0, d[i * 3]!, d[i * 3 + 1]!, d[i * 3 + 2]!, suelo, 1);
  for (let c = 0; c < CARAS; c++)
    for (let k = 0; k < 3; k++) out[c * 3 + k] = out[c * 3 + k]! / pesos[c]!;
  return out;
}
let esfera: Float32Array | null = null;
/** Luz media de un punto, los seis lados y los tres colores juntos. */
export function claridad(p: ArrayLike<number>, en = 0): number {
  let suma = 0;
  for (let o = en; o < en + DATOS; o += 3) suma += luma(p[o]!, p[o + 1]!, p[o + 2]!);
  return suma / CARAS;
}
const IGUAL = [1, 1, 1, 1, 1, 1];
/**
 * Los números de un punto como van a la placa, en tres grupos de cuatro: cuánta luz recibe cada uno de los cuatro costados (+x, −x, +z, −z); la de
 * arriba, con su color, y el rojo medio de los costados; la de abajo, con su color, y el azul medio de los costados. `color` y `lado`: por cuánto
 * se multiplica cada color y cada lado.
 */
export function empacar(
  p: ArrayLike<number>,
  en: number,
  out: Float32Array,
  color: ArrayLike<number> = IGUAL,
  lado: ArrayLike<number> = IGUAL,
) {
  let rojo = 0,
    azul = 0;
  for (let i = 0; i < 4; i++) {
    const cara = i < 2 ? i : i + 2,
      o = en + cara * 3,
      r = p[o]! * color[0]! * lado[cara]!,
      b = p[o + 2]! * color[2]! * lado[cara]!;
    out[i] = luma(r, p[o + 1]! * color[1]! * lado[cara]!, b);
    rojo += r / 4;
    azul += b / 4;
  }
  for (let k = 0; k < 3; k++) {
    out[4 + k] = p[en + 6 + k]! * color[k]! * lado[2]!;
    out[8 + k] = p[en + 9 + k]! * color[k]! * lado[3]!;
  }
  out[7] = rojo;
  out[11] = azul;
}

/** Una cuenta de la luz: la del cielo y el sol, o la de las lámparas. */
type Reparto = {
  /** Luz que trae cada cosa: las direcciones del cielo, el suelo abierto, el suelo cercano y cada cara de la casa. */
  luz: Float32Array;
  /** Lo que recibe de lleno, del sol o de las lámparas, cada cara de la casa y cada pedazo de suelo. */
  directa: Float32Array;
  enSuelo: Float32Array;
  /** Lo que llega a cada nodo, a cada punto de la textura y a un lugar sin nada alrededor: `DATOS` números por cada uno. */
  parejo: Float32Array;
  puntos: Float32Array;
  abierto: Float32Array;
};
/** Una lámpara de verdad es una pantalla, no un punto: de más cerca que esto (m) no alumbra más. */
const PANTALLA = 0.35;
/**
 * Cuánta luz queda a `r` metros de una lámpara: se apaga con la distancia y se borra del todo al llegar a su alcance. `baja` es para dónde sale (1,
 * derecho al piso): alumbra sobre todo hacia abajo y algo a los costados, como un plafón, así no quema la pared que tiene al lado ni el techo.
 */
const quedaDe = (r: number, alcance: number, baja: number) =>
  ((baja > 0 ? 0.2 + 0.8 * baja : 0.2 * (1 + baja)) * Math.max(0, 1 - (r / alcance) ** 4) ** 2) /
  Math.max(r * r, PANTALLA * PANTALLA);

export class VolumenDeLuz {
  readonly nodos: number;
  readonly texeles: number;
  /** Lo que llega a cada punto de la textura: `DATOS` números por punto. */
  readonly puntos: Float32Array;
  /** La luz de un campo abierto: lo que llegaría sin la casa. */
  readonly abierto = new Float32Array(DATOS);
  /** Cuánto alumbran las lámparas en cada punto, los tres colores juntos; vacío mientras no se contó (ver `encender`). */
  deLamparas: Float32Array = new Float32Array(0);
  private readonly dia: Reparto;
  private readonly dirs: Float32Array;
  /** De cada juego de direcciones, cuánto suman sobre cada lado (ver `pesosDe`). */
  private readonly pesos: Float32Array;
  /** De cada rayo de cada nodo, el lugar en `luz` de lo que encontró. */
  private readonly rayo: Int32Array;
  private readonly valido: Uint8Array;
  /** Qué vecinos se ven desde cada nodo (26 bits). */
  private readonly vecinos: Int32Array;
  /** Qué nodos se ven desde cada punto de la textura (un bit por esquina). */
  private readonly esquinas: Uint8Array;
  /** Puntos metidos en una pared o sin nodos a la vista: toman la luz de sus vecinos. */
  private relleno: Int32Array = new Int32Array(0);
  /** Dónde termina cada vuelta de `relleno`. */
  private vueltas: number[] = [];
  private readonly crudo: Float32Array;
  // las caras de la casa que algún rayo encontró
  private caras = 0;
  private cualCara: Int32Array;
  private deCara: {
    lugar: Float32Array;
    color: Float32Array;
    eje: Uint8Array;
    nodo: Int32Array;
  };
  private readonly suelos: number;
  private readonly desdeSuelo: number;
  private readonly desdeCaras: number;
  /** Si la última cuenta se terminó (se abandona cuando cambia la casa). */
  private entera = false;

  constructor(
    private readonly b: Bloques,
    readonly g: Grilla,
    readonly rayos: number,
  ) {
    const { gx, gy, gz, fx, fy, fz } = g;
    this.nodos = gx * gy * gz;
    this.texeles = fx * fy * fz;
    this.puntos = new Float32Array(this.texeles * DATOS);
    this.dirs = direcciones(rayos);
    this.pesos = new Float32Array(JUEGOS * CARAS);
    for (let j = 0; j < JUEGOS; j++)
      this.pesos.set(pesosDe(this.dirs, j * rayos, rayos), j * CARAS);
    this.rayo = new Int32Array(this.nodos * rayos);
    this.valido = new Uint8Array(this.nodos);
    this.vecinos = new Int32Array(this.nodos);
    this.esquinas = new Uint8Array(this.texeles);
    this.crudo = new Float32Array(this.nodos * DATOS);
    this.suelos = gx * gz;
    this.desdeSuelo = JUEGOS * rayos + 1;
    this.desdeCaras = this.desdeSuelo + this.suelos;
    this.dia = this.reparto(this.puntos, this.abierto);
    this.cualCara = new Int32Array(b.ocupados * CARAS).fill(-1);
    const cuantas = 8192;
    this.deCara = {
      lugar: new Float32Array(cuantas * 3),
      color: new Float32Array(cuantas * 3),
      eje: new Uint8Array(cuantas),
      nodo: new Int32Array(cuantas),
    };
  }
  private reparto(
    puntos: Float32Array = new Float32Array(this.texeles * DATOS),
    abierto: Float32Array = new Float32Array(DATOS),
  ): Reparto {
    return {
      luz: new Float32Array((this.desdeCaras + this.caras) * 3),
      directa: new Float32Array(this.caras * 3),
      enSuelo: new Float32Array(this.suelos * 3),
      parejo: new Float32Array(this.nodos * DATOS),
      puntos,
      abierto,
    };
  }

  private lugarDelNodo(n: number, out: Terna): Terna {
    const { gx, gy, f, min } = this.g,
      i = n % gx,
      j = Math.floor(n / gx) % gy,
      k = Math.floor(n / (gx * gy));
    out[0] = min[0] + (2 * i + 0.5) * f;
    out[1] = min[1] + (2 * j + 0.5) * f;
    out[2] = min[2] + (2 * k + 0.5) * f;
    return out;
  }
  private seVen(a: Terna, x: number, y: number, z: number): boolean {
    const dx = x - a[0],
      dy = y - a[1],
      dz = z - a[2],
      l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return l < 1e-6 || this.b.trazar(a[0], a[1], a[2], dx / l, dy / l, dz / l, l) > 0.5;
  }
  /** El número de una cara de la casa; la primera vez que un rayo da con ella, la anota. */
  private caraDe(bloque: number, cara: number): number {
    const k = bloque * CARAS + cara;
    let c = this.cualCara[k]!;
    if (c >= 0) return c;
    c = this.caras++;
    this.cualCara[k] = c;
    let d = this.deCara;
    if (c >= d.eje.length) {
      const doble = <T extends Float32Array | Uint8Array | Int32Array>(v: T): T => {
        const n = new (v.constructor as new (largo: number) => T)(v.length * 2);
        n.set(v);
        return n;
      };
      this.deCara = d = {
        lugar: doble(d.lugar),
        color: doble(d.color),
        eje: doble(d.eje),
        nodo: doble(d.nodo),
      };
    }
    const p: Terna = [0, 0, 0],
      n = NORMALES[cara]!,
      fuera = this.b.lado * 0.5 + 0.005;
    this.b.centro(bloque, p);
    for (let i = 0; i < 3; i++) d.lugar[c * 3 + i] = p[i]! + n[i]! * fuera;
    this.b.color(bloque, cara, p);
    const gris = luma(...p);
    for (let i = 0; i < 3; i++)
      d.color[c * 3 + i] = Math.min(MAS_CLARO, gris + (p[i]! - gris) * COLOR_DEL_REBOTE);
    d.eje[c] = cara;
    return c;
  }

  /**
   * Sigue todos los rayos. Es lo que más tarda, y solo hace falta cuando cambia la casa. `ambientes`: un punto de cada ambiente, para no confundir un
   * cuarto sin ventanas con un hueco que nadie ve.
   */
  *trazar(ambientes: readonly Terna[] = []): Tarea<void> {
    const { b, g, rayos, dirs, rayo, desdeSuelo, desdeCaras } = this,
      { gx, gy, gz, f, min } = g,
      abierto = desdeSuelo - 1,
      p: Terna = [0, 0, 0],
      celda = 2 * f;
    for (let n = 0; n < this.nodos; n++) {
      if (n % 24 === 23) yield;
      this.lugarDelNodo(n, p);
      if (b.macizo(p[0], p[1], p[2])) continue;
      this.valido[n] = 1;
      const i = n % gx,
        j = Math.floor(n / gx) % gy,
        k = Math.floor(n / (gx * gy)),
        juego = (i & 1) + 2 * (j & 1) + 4 * (k & 1);
      for (let r = 0; r < rayos; r++) {
        const q = (juego * rayos + r) * 3,
          dx = dirs[q]!,
          dy = dirs[q + 1]!,
          dz = dirs[q + 2]!,
          // siempre el mismo azar: dos cuentas de la misma casa dan lo mismo
          s = Math.sin(n * 12.9898 + r * 78.233) * 43758.5453;
        let da: number;
        if (b.trazar(p[0], p[1], p[2], dx, dy, dz, 1e6, s - Math.floor(s)) === 0)
          da = desdeCaras + this.caraDe(golpe.bloque, golpe.cara);
        else if (dy >= 0) da = juego * rayos + r;
        else {
          const t = -p[1] / dy,
            cx = Math.floor((p[0] + dx * t - min[0]) / celda),
            cz = Math.floor((p[2] + dz * t - min[2]) / celda);
          da = cx < 0 || cz < 0 || cx >= gx || cz >= gz ? abierto : desdeSuelo + cx + gx * cz;
        }
        rayo[n * rayos + r] = da;
      }
    }
    yield* this.mirarVecinos();
    this.taparHuecos(ambientes);
    yield* this.mirarEsquinas();
    yield* this.nodosDeLasCaras();
    this.dia.luz = new Float32Array((desdeCaras + this.caras) * 3);
    this.dia.directa = new Float32Array(this.caras * 3);
  }

  /** Qué nodos vecinos se ven entre sí: la luz de un ambiente no se mezcla con la del otro lado de la pared. */
  private *mirarVecinos(): Tarea<void> {
    const { gx, gy, gz, f } = this.g,
      p: Terna = [0, 0, 0],
      d = 2 * f;
    for (let n = 0; n < this.nodos; n++) {
      if (n % 256 === 255) yield;
      if (!this.valido[n]) continue;
      this.lugarDelNodo(n, p);
      const i = n % gx,
        j = Math.floor(n / gx) % gy,
        k = Math.floor(n / (gx * gy));
      let bit = 0;
      for (let z = -1; z <= 1; z++)
        for (let y = -1; y <= 1; y++)
          for (let x = -1; x <= 1; x++) {
            if (!x && !y && !z) continue;
            const b = bit++;
            // cada par se mira una sola vez
            if (b < 13) continue;
            const ii = i + x,
              jj = j + y,
              kk = k + z;
            if (ii < 0 || jj < 0 || kk < 0 || ii >= gx || jj >= gy || kk >= gz) continue;
            const o = ii + gx * (jj + gy * kk);
            if (!this.valido[o] || !this.seVen(p, p[0] + x * d, p[1] + y * d, p[2] + z * d))
              continue;
            this.vecinos[n] = this.vecinos[n]! | (1 << b);
            this.vecinos[o] = this.vecinos[o]! | (1 << (25 - b));
          }
    }
  }
  /**
   * Un hueco cerrado donde no hay ningún ambiente (el entretecho, el interior de un alero) cuenta como macizo: nadie lo ve, y su oscuridad se asomaba
   * del otro lado de la chapa o del cielorraso.
   */
  private taparHuecos(ambientes: readonly Terna[]) {
    const { rayos, rayo, desdeCaras, valido, vecinos } = this,
      { gx, gy, gz, f, min } = this.g,
      visto = new Uint8Array(this.nodos),
      cola: number[] = [],
      q: Terna = [0, 0, 0],
      ver = (n: number) => {
        if (visto[n] || !valido[n]) return;
        visto[n] = 1;
        cola.push(n);
      };
    for (let n = 0; n < this.nodos; n++)
      for (let r = 0; valido[n] && !visto[n] && r < rayos; r++)
        if (rayo[n * rayos + r]! < desdeCaras) ver(n);
    // los nodos que rodean a cada punto, si se ven desde ahí
    for (const p of ambientes)
      for (let c = 0; c < 8; c++) {
        const [i, j, k] = p.map(
          (v, e) => Math.floor((v - min[e]!) / (2 * f) - 0.25) + ((c >> e) & 1),
        ) as Terna;
        if (i < 0 || j < 0 || k < 0 || i >= gx || j >= gy || k >= gz) continue;
        const n = i + gx * (j + gy * k);
        if (this.seVen(p, ...this.lugarDelNodo(n, q))) ver(n);
      }
    for (let v = 0; v < cola.length; v++) {
      const n = cola[v]!;
      let bit = 0;
      for (let z = -1; z <= 1; z++)
        for (let y = -1; y <= 1; y++)
          for (let x = -1; x <= 1; x++)
            if ((x || y || z) && vecinos[n]! & (1 << bit++)) ver(n + x + gx * (y + gy * z));
    }
    for (let n = 0; n < this.nodos; n++) if (!visto[n]) valido[n] = 0;
  }
  /** De qué nodos toma la luz cada punto de la textura. */
  private *mirarEsquinas(): Tarea<void> {
    const { g, b } = this,
      { gx, gy, fx, fy, fz, f, min } = g,
      pendientes: number[] = [],
      l = b.lado / 2,
      p: Terna = [0, 0, 0];
    for (let k = 0; k < fz; k++) {
      yield;
      for (let j = 0; j < fy; j++)
        for (let i = 0; i < fx; i++) {
          const t = i + fx * (j + fy * k);
          p[0] = min[0] + (i + 0.5) * f;
          p[1] = min[1] + (j + 0.5) * f;
          p[2] = min[2] + (k + 0.5) * f;
          // adentro de una pared, aunque sea en parte
          let pared = false;
          for (let c = 0; c < 8 && !pared; c++)
            pared = b.macizo(
              p[0] + (c & 1 ? l : -l),
              p[1] + (c & 2 ? l : -l),
              p[2] + (c & 4 ? l : -l),
            );
          let ve = 0;
          if (!pared)
            for (let c = 0; c < 8; c++) {
              // en un eje par, el punto cae justo sobre el nodo: las dos esquinas son la misma
              if ((c & 1 && !(i & 1)) || (c & 2 && !(j & 1)) || (c & 4 && !(k & 1))) continue;
              const ni = (i >> 1) + (c & 1),
                nj = (j >> 1) + (c & 2 ? 1 : 0),
                nk = (k >> 1) + (c & 4 ? 1 : 0),
                n = ni + gx * (nj + gy * nk);
              if (
                this.valido[n] &&
                this.seVen(
                  p,
                  min[0] + (2 * ni + 0.5) * f,
                  min[1] + (2 * nj + 0.5) * f,
                  min[2] + (2 * nk + 0.5) * f,
                )
              )
                ve |= 1 << c;
            }
          this.esquinas[t] = ve;
          if (!ve) pendientes.push(t);
        }
    }
    // los que quedaron sin luz la toman de los de al lado, de afuera hacia adentro de la pared
    const lleno = new Uint8Array(this.texeles);
    for (let t = 0; t < this.texeles; t++) if (this.esquinas[t]) lleno[t] = 1;
    const orden: number[] = [];
    let faltan = pendientes;
    for (let v = 0; v < 4 && faltan.length; v++) {
      yield;
      const quedan: number[] = [],
        desde = orden.length;
      for (const t of faltan) {
        let hay = false;
        this.alrededor(t, (o) => {
          if (lleno[o]) hay = true;
        });
        if (hay) orden.push(t);
        else quedan.push(t);
      }
      for (let q = desde; q < orden.length; q++) lleno[orden[q]!] = 1;
      this.vueltas.push(orden.length);
      faltan = quedan;
    }
    this.relleno = Int32Array.from(orden);
  }
  private alrededor(t: number, ver: (o: number, cerca: number) => void) {
    const { fx, fy, fz } = this.g,
      i = t % fx,
      j = Math.floor(t / fx) % fy,
      k = Math.floor(t / (fx * fy));
    for (let z = Math.max(0, k - 1); z <= Math.min(fz - 1, k + 1); z++)
      for (let y = Math.max(0, j - 1); y <= Math.min(fy - 1, j + 1); y++)
        for (let x = Math.max(0, i - 1); x <= Math.min(fx - 1, i + 1); x++) {
          const lejos = Math.abs(x - i) + Math.abs(y - j) + Math.abs(z - k);
          if (lejos) ver(x + fx * (y + fy * z), 4 - lejos);
        }
  }
  /** De qué nodo toma la luz cada cara de la casa: el más cercano que la ve de frente. */
  private *nodosDeLasCaras(): Tarea<void> {
    const { g, deCara: d } = this,
      { gx, gy, gz, f, min } = g,
      p: Terna = [0, 0, 0],
      q: Terna = [0, 0, 0];
    for (let c = 0; c < this.caras; c++) {
      if (c % 512 === 511) yield;
      const n = NORMALES[d.eje[c]!]!;
      for (let e = 0; e < 3; e++) {
        p[e] = d.lugar[c * 3 + e]!;
        q[e] = (p[e]! + n[e]! * f - min[e]!) / (2 * f) - 0.25;
      }
      let mejor = -1,
        cerca = Infinity;
      for (let z = Math.floor(q[2]); z <= Math.floor(q[2]) + 1; z++)
        for (let y = Math.floor(q[1]); y <= Math.floor(q[1]) + 1; y++)
          for (let x = Math.floor(q[0]); x <= Math.floor(q[0]) + 1; x++) {
            if (x < 0 || y < 0 || z < 0 || x >= gx || y >= gy || z >= gz) continue;
            const o = x + gx * (y + gy * z),
              lejos = (x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2;
            if (lejos >= cerca || !this.valido[o]) continue;
            const a = min[0] + (2 * x + 0.5) * f,
              h = min[1] + (2 * y + 0.5) * f,
              e = min[2] + (2 * z + 0.5) * f,
              frente = (a - p[0]) * n[0] + (h - p[1]) * n[1] + (e - p[2]) * n[2];
            if (frente <= 0 || !this.seVen(p, a, h, e)) continue;
            cerca = lejos;
            mejor = o;
          }
      d.nodo[c] = mejor;
    }
  }

  /** Cuánta luz hay en cada punto con ese cielo y ese sol. Deja el resultado en `puntos` y `abierto`. */
  *iluminar(l: LuzDeAfuera): Tarea<void> {
    const { dia, dirs, rayos, desdeSuelo } = this,
      { luz, abierto, parejo } = dia,
      antes = claridad(abierto),
      c: Terna = [0, 0, 0],
      dir: Terna = [0, 0, 0],
      cielos = JUEGOS * rayos,
      suelo = l.suelo.map((v) => Math.min(MAS_CLARO, v)) as Terna;
    // el cielo en cada dirección, y de paso cuánto alumbra un suelo abierto
    const arriba: Terna = [0, 0, 0];
    let peso = 0;
    for (let i = 0; i < cielos; i++) {
      const y = dirs[i * 3 + 1]!;
      if (y < 0) continue;
      dir[0] = dirs[i * 3]!;
      dir[1] = y;
      dir[2] = dirs[i * 3 + 2]!;
      l.cielo(dir, c);
      peso += y;
      for (let k = 0; k < 3; k++) {
        luz[i * 3 + k] = c[k]!;
        arriba[k]! += y * c[k]!;
      }
      if (i % 256 === 255) yield;
    }
    const solArriba = Math.max(0, l.sol.hacia[1]);
    for (let k = 0; k < 3; k++)
      luz[(desdeSuelo - 1) * 3 + k] =
        (suelo[k]! / Math.PI) * ((Math.PI * arriba[k]!) / peso + solArriba * l.sol.color[k]!);
    this.medirAbierto();
    // si la luz cambió poco, la cuenta sigue desde la anterior, a la escala de la nueva; si es otra (de la noche al día), se empieza de cero
    const cambio = claridad(abierto) / Math.max(antes, 1e-9),
      sigue = this.entera && cambio > 0.6 && cambio < 1.7;
    this.entera = false;
    if (sigue) for (let i = 0; i < parejo.length; i++) parejo[i] = parejo[i]! * cambio;
    else parejo.fill(0);
    yield;
    yield* this.luzDirecta(l);
    yield* this.rebotar(dia, suelo, !sigue);
    this.entera = true;
    yield* this.alosPuntos(dia);
  }
  /**
   * La luz de las lámparas, todas prendidas: a cada punto le llega la de las que ve y la que devuelven las paredes, y por las ventanas sale al
   * terreno. No depende de la hora. El resultado se vuelca a la textura con `volcarLamparas`.
   */
  *encender(lamparas: readonly Lampara[], suelo: Terna): Tarea<void> {
    const r = this.reparto();
    yield;
    for (const l of lamparas) yield* this.alumbrarCaras(l, r);
    yield* this.rebotar(r, suelo.map((v) => Math.min(MAS_CLARO, v)) as Terna, true);
    yield* this.alosPuntos(r, lamparas);
    const claros = new Float32Array(this.texeles);
    for (let t = 0; t < claros.length; t++) claros[t] = claridad(r.puntos, t * DATOS);
    this.deLamparas = claros;
    this.noche = r.puntos;
  }
  /** Lo que dejó `encender`, hasta que se vuelca a la textura. */
  private noche: Float32Array | null = null;

  /** Lleva la luz de una pared a la otra. `deCero`: no hay una cuenta anterior de donde seguir. */
  private *rebotar(r: Reparto, suelo: Terna, deCero: boolean): Tarea<void> {
    // con seis vueltas y el resto estimado, el fondo de un ambiente blanco queda a menos del 5 % de la cuenta completa
    const vueltas = deCero ? 6 : 3,
      pasos: Float32Array[] = [];
    for (let v = 0; v < vueltas; v++) {
      this.devolver(r, suelo);
      yield;
      yield* this.juntar(r);
      yield* this.emparejar(r);
      if (deCero && v >= vueltas - 3) pasos.push(this.claros(r));
    }
    if (deCero) this.completar(r, pasos as [Float32Array, Float32Array, Float32Array]);
  }
  /** Cuánta luz hay en cada nodo, los tres colores juntos. */
  private claros({ parejo }: Reparto): Float32Array {
    const out = new Float32Array(this.nodos);
    for (let n = 0; n < out.length; n++) out[n] = claridad(parejo, n * DATOS);
    return out;
  }
  /**
   * Las vueltas que faltan: cada una agrega una parte casi fija de lo que agregó la anterior (la que devuelven las paredes), así que con las tres
   * últimas se sabe a cuánto llega la suma.
   */
  private completar({ parejo }: Reparto, [a, b, c]: [Float32Array, Float32Array, Float32Array]) {
    for (let n = 0; n < this.nodos; n++) {
      const ultima = c[n]! - b[n]!,
        parte = Math.min(0.8, ultima / Math.max(b[n]! - a[n]!, 1e-9));
      if (!(ultima > 0) || !(parte > 0)) continue;
      const mas = 1 + (ultima * parte) / ((1 - parte) * c[n]!);
      for (let e = 0; e < DATOS; e++) parejo[n * DATOS + e] = parejo[n * DATOS + e]! * mas;
    }
  }
  /** La luz que llega a un punto sin nada alrededor. */
  private medirAbierto() {
    const { dirs, rayos, desdeSuelo } = this,
      { luz, abierto } = this.dia,
      total = JUEGOS * rayos,
      pesos = pesosDe(dirs, 0, total),
      v: Terna = [0, 0, 0];
    abierto.fill(0);
    for (let i = 0; i < total; i++) {
      const y = dirs[i * 3 + 1]!,
        q = (y >= 0 ? i : desdeSuelo - 1) * 3;
      for (let k = 0; k < 3; k++) v[k] = luz[q + k]!;
      sumar(abierto, 0, dirs[i * 3]!, y, dirs[i * 3 + 2]!, v, 1);
    }
    for (let c = 0; c < CARAS; c++)
      for (let k = 0; k < 3; k++) abierto[c * 3 + k] = abierto[c * 3 + k]! / pesos[c]!;
  }
  /** El sol sobre cada cara de la casa y sobre el suelo cercano. */
  private *luzDirecta({ sol }: LuzDeAfuera): Tarea<void> {
    const { b, g, deCara: d, caras } = this,
      { directa, enSuelo } = this.dia,
      { gx, f, min } = g,
      [sx, sy, sz] = sol.hacia,
      haySol = luma(...sol.color) > 1e-4;
    for (let c = 0; c < caras; c++) {
      if (c % 1024 === 1023) yield;
      const n = NORMALES[d.eje[c]!]!,
        frente = n[0] * sx + n[1] * sy + n[2] * sz,
        p = c * 3,
        da =
          haySol && frente > 0.01
            ? frente * b.trazar(d.lugar[p]!, d.lugar[p + 1]!, d.lugar[p + 2]!, sx, sy, sz, 1e6)
            : 0;
      for (let k = 0; k < 3; k++) directa[p + k] = da * sol.color[k]!;
    }
    for (let c = 0; c < this.suelos; c++) {
      if (c % 512 === 511) yield;
      const x = min[0] + (c % gx) * 2 * f,
        z = min[2] + Math.floor(c / gx) * 2 * f;
      let da = 0;
      if (haySol)
        for (let m = 0; m < 4; m++)
          da +=
            b.trazar(
              x + (m & 1 ? 1.5 : 0.5) * f,
              0.01,
              z + (m & 2 ? 1.5 : 0.5) * f,
              sx,
              sy,
              sz,
              1e6,
            ) / 4;
      for (let k = 0; k < 3; k++) enSuelo[c * 3 + k] = da * Math.max(0, sy) * sol.color[k]!;
    }
  }
  /** Una lámpara sobre cada cara de la casa y sobre el suelo cercano: se suma a lo que haya. */
  private *alumbrarCaras({ en, color, alcance }: Lampara, r: Reparto): Tarea<void> {
    const { b, deCara: d, caras, g } = this,
      hasta = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
        const dx = en[0] - x,
          dy = en[1] - y,
          dz = en[2] - z,
          lejos = Math.hypot(dx, dy, dz),
          frente = (dx * nx + dy * ny + dz * nz) / (lejos || 1);
        if (frente <= 0.01 || lejos >= alcance) return 0;
        return (
          frente *
          quedaDe(lejos, alcance, dy / lejos) *
          b.trazar(x, y, z, dx / lejos, dy / lejos, dz / lejos, lejos)
        );
      };
    for (let c = 0; c < caras; c++) {
      if (c % 1024 === 1023) yield;
      const n = NORMALES[d.eje[c]!]!,
        p = c * 3,
        llega = hasta(d.lugar[p]!, d.lugar[p + 1]!, d.lugar[p + 2]!, ...n);
      if (llega)
        for (let k = 0; k < 3; k++) r.directa[p + k] = r.directa[p + k]! + llega * color[k]!;
    }
    for (let c = 0; c < this.suelos; c++) {
      const llega = hasta(
        g.min[0] + ((c % g.gx) * 2 + 1) * g.f,
        0.01,
        g.min[2] + (Math.floor(c / g.gx) * 2 + 1) * g.f,
        0,
        1,
        0,
      );
      if (llega)
        for (let k = 0; k < 3; k++)
          r.enSuelo[c * 3 + k] = r.enSuelo[c * 3 + k]! + llega * color[k]!;
    }
  }
  /** La luz que llega derecho de las lámparas a cada punto de la textura que las ve. */
  private *deLleno(lamparas: readonly Lampara[], puntos: Float32Array): Tarea<void> {
    const { b, esquinas } = this,
      { fx, fy, fz, f, min } = this.g;
    for (let k = 0; k < fz; k++)
      for (let j = 0; j < fy; j++) {
        yield;
        for (let i = 0; i < fx; i++) {
          const t = i + fx * (j + fy * k);
          if (!esquinas[t]) continue;
          const x = min[0] + (i + 0.5) * f,
            y = min[1] + (j + 0.5) * f,
            z = min[2] + (k + 0.5) * f;
          for (const { en, color, alcance } of lamparas) {
            const dx = en[0] - x,
              dy = en[1] - y,
              dz = en[2] - z,
              r = Math.hypot(dx, dy, dz);
            if (r >= alcance || r < 1e-3) continue;
            const a =
              (quedaDe(r, alcance, dy / r) * b.trazar(x, y, z, dx / r, dy / r, dz / r, r)) /
              Math.PI;
            if (a) sumar(puntos, t * DATOS, dx / r, dy / r, dz / r, color, a);
          }
        }
      }
  }
  /** Cada superficie devuelve parte de la luz que le llega, con su color. */
  private devolver({ luz, directa, enSuelo, parejo }: Reparto, suelo: Terna) {
    const { deCara: d, desdeCaras, desdeSuelo, g } = this,
      ARRIBA = 2;
    for (let c = 0; c < this.caras; c++) {
      const n = d.nodo[c]!,
        p = c * 3,
        q = (desdeCaras + c) * 3,
        o = n * DATOS + d.eje[c]! * 3;
      for (let k = 0; k < 3; k++)
        luz[q + k] = d.color[p + k]! * (directa[p + k]! / Math.PI + (n >= 0 ? parejo[o + k]! : 0));
    }
    for (let c = 0; c < this.suelos; c++) {
      const n = (c % g.gx) + g.gx * g.gy * Math.floor(c / g.gx),
        o = n * DATOS + ARRIBA * 3,
        ok = this.valido[n];
      for (let k = 0; k < 3; k++)
        luz[(desdeSuelo + c) * 3 + k] =
          suelo[k]! * (enSuelo[c * 3 + k]! / Math.PI + (ok ? parejo[o + k]! : 0));
    }
  }
  /** Lo que traen los rayos a cada nodo. */
  private *juntar({ luz }: Reparto): Tarea<void> {
    const { rayo, rayos, dirs, crudo, valido, pesos, g } = this,
      { gx, gy } = g,
      v = new Float64Array(DATOS);
    for (let n = 0; n < this.nodos; n++) {
      if (n % 512 === 511) yield;
      if (!valido[n]) continue;
      const juego =
          ((n % gx) & 1) +
          2 * ((Math.floor(n / gx) % gy) & 1) +
          4 * (Math.floor(n / (gx * gy)) & 1),
        q0 = n * rayos,
        d0 = juego * rayos * 3,
        o = n * DATOS;
      v.fill(0);
      for (let r = 0; r < rayos; r++) {
        const i = rayo[q0 + r]! * 3,
          R = luz[i]!,
          G = luz[i + 1]!,
          B = luz[i + 2]!;
        // (de los seis lados, tres ven venir a cada rayo)
        for (let eje = 0; eje < 3; eje++) {
          const d = dirs[d0 + r * 3 + eje]!,
            c = eje * 6 + (d > 0 ? 0 : 3),
            w = d > 0 ? d : -d;
          v[c] = v[c]! + R * w;
          v[c + 1] = v[c + 1]! + G * w;
          v[c + 2] = v[c + 2]! + B * w;
        }
      }
      for (let e = 0; e < DATOS; e++) crudo[o + e] = v[e]! / pesos[juego * CARAS + ((e / 3) | 0)]!;
    }
  }
  /** Promedia cada nodo con los vecinos que ve: entre todos suman los ocho juegos de direcciones. */
  private *emparejar({ parejo }: Reparto): Tarea<void> {
    const { g, valido, vecinos, crudo } = this,
      { gx, gy } = g,
      salto: number[] = [],
      pesos: number[] = [];
    for (let z = -1; z <= 1; z++)
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) {
          if (!x && !y && !z) continue;
          salto.push((x + gx * (y + gy * z)) * DATOS);
          pesos.push((2 - Math.abs(x)) * (2 - Math.abs(y)) * (2 - Math.abs(z)));
        }
    for (let n = 0; n < this.nodos; n++) {
      if (n % 1024 === 1023) yield;
      if (!valido[n]) continue;
      const o = n * DATOS,
        ve = vecinos[n]!;
      let suma = 8;
      for (let e = 0; e < DATOS; e++) parejo[o + e] = crudo[o + e]! * 8;
      for (let v = 0; v < 26; v++) {
        if (!(ve & (1 << v))) continue;
        const w = pesos[v]!,
          q = o + salto[v]!;
        suma += w;
        for (let e = 0; e < DATOS; e++) parejo[o + e] = parejo[o + e]! + crudo[q + e]! * w;
      }
      for (let e = 0; e < DATOS; e++) parejo[o + e] = parejo[o + e]! / suma;
    }
  }
  /** De los nodos a los puntos de la textura, y encima lo que llega derecho de las lámparas. */
  private *alosPuntos(
    { parejo, puntos, abierto }: Reparto,
    lamparas: readonly Lampara[] = [],
  ): Tarea<void> {
    const { g, esquinas, relleno, vueltas } = this,
      { gx, gy, fx, fy, fz, f } = g;
    for (let k = 0; k < fz; k++) {
      yield;
      for (let j = 0; j < fy; j++)
        for (let i = 0; i < fx; i++) {
          const t = i + fx * (j + fy * k),
            ve = esquinas[t]!,
            o = t * DATOS;
          for (let e = 0; e < DATOS; e++) puntos[o + e] = 0;
          if (!ve) continue;
          let cuantas = 0;
          for (let c = 0; c < 8; c++) {
            if (!(ve & (1 << c))) continue;
            cuantas++;
            const q =
              ((i >> 1) +
                (c & 1) +
                gx * ((j >> 1) + (c & 2 ? 1 : 0) + gy * ((k >> 1) + (c & 4 ? 1 : 0)))) *
              DATOS;
            for (let e = 0; e < DATOS; e++) puntos[o + e] = puntos[o + e]! + parejo[q + e]!;
          }
          for (let e = 0; e < DATOS; e++) puntos[o + e] = puntos[o + e]! / cuantas;
        }
    }
    if (lamparas.length) yield* this.deLleno(lamparas, puntos);
    // adentro de las paredes gana el lado más oscuro: la luz de afuera no se asoma en los rincones de un ambiente
    const listo = new Uint8Array(this.texeles);
    for (let t = 0; t < this.texeles; t++) if (esquinas[t]) listo[t] = 1;
    let desde = 0;
    for (const hasta of vueltas) {
      for (let r = desde; r < hasta; r++) {
        if (r % 2048 === 2047) yield;
        const t = relleno[r]!,
          o = t * DATOS;
        let suma = 0;
        this.alrededor(t, (q, cerca) => {
          if (!listo[q]) return;
          const p = q * DATOS,
            claro = claridad(puntos, p),
            w = cerca / (claro + 1e-5) ** 3;
          suma += w;
          for (let e = 0; e < DATOS; e++) puntos[o + e] = puntos[o + e]! + puntos[p + e]! * w;
        });
        for (let e = 0; e < DATOS; e++) puntos[o + e] = puntos[o + e]! / (suma || 1);
      }
      for (let r = desde; r < hasta; r++) listo[relleno[r]!] = 1;
      desde = hasta;
    }
    // en la orilla, la luz de campo abierto
    const lejos = (i: number, n: number) => Math.min(i, n - 1 - i) * f;
    for (let k = 0; k < fz; k++) {
      yield;
      for (let j = 0; j < fy; j++)
        for (let i = 0; i < fx; i++) {
          const w = suave(
            Math.min(lejos(i, fx), lejos(k, fz), ((fy - 1 - j) * f * ORILLA) / ENCIMA) / ORILLA,
          );
          if (w >= 1) continue;
          const o = (i + fx * (j + fy * k)) * DATOS;
          for (let e = 0; e < DATOS; e++)
            puntos[o + e] = abierto[e]! + (puntos[o + e]! - abierto[e]!) * w;
        }
    }
  }

  /**
   * Lo mismo que `puntos`, listo para la placa: en cada punto, tres grupos de cuatro números (ver `empacar`), uno arriba del otro
   * (`fx` × `filas` × 3 · `fy`). `aMedia`: de número a coma flotante de 16 bits. `filas`: las de la textura, que son el doble de `fz` si
   * también lleva las lámparas.
   */
  *volcar(out: Uint16Array, aMedia: (v: number) => number, filas = this.g.fz): Tarea<void> {
    const { g, puntos, abierto } = this,
      { fx, fy, fz } = g,
      afuera = Math.max(1e-6, claridad(abierto)),
      doce = new Float32Array(EN_LA_PLACA),
      color = [1, 1, 1],
      lado = [1, 1, 1, 1, 1, 1];
    let total = 0;
    for (let k = 0; k < fz; k++) {
      yield;
      for (let j = 0; j < fy; j++)
        for (let i = 0; i < fx; i++) {
          const o = (i + fx * (j + fy * k)) * DATOS,
            media = claridad(puntos, o),
            hay = media / afuera,
            blanco = NEUTRA * suave(1 - hay / PENUMBRA),
            realce = REALCE * suave((ADENTRO[0] - hay) / (ADENTRO[0] - ADENTRO[1]));
          total += hay;
          for (let c = 0; c < 3; c++) {
            let suma = 0;
            for (let e = c; e < DATOS; e += 3) suma += puntos[o + e]! / CARAS;
            color[c] = ((BLANCO[c]! * media) / Math.max(suma, 1e-3 * media, 1e-9)) ** blanco;
          }
          for (let c = 0; c < CARAS; c++) {
            const p = o + c * 3,
              recibe = luma(puntos[p]!, puntos[p + 1]!, puntos[p + 2]!) / afuera;
            lado[c] = recibe < PENUMBRA ? (Math.max(recibe, 1e-4) / PENUMBRA) ** -realce : 1;
          }
          empacar(puntos, o, doce, color, lado);
          for (let c = 0; c < 3; c++) {
            const q = (i + fx * (k + filas * (j + fy * c))) * 4;
            for (let e = 0; e < 4; e++) out[q + e] = aMedia(doce[c * 4 + e]!);
          }
        }
    }
    // un solo número roto se contagia a toda la escena y la deja negra: mejor la luz pareja
    if (!Number.isFinite(total))
      throw new Error("La cuenta de la luz de la casa no dio un número.");
  }
  /** Lo que dejó `encender`, en la segunda mitad de la textura (a continuación del día, en el sentido de `fz`). */
  *volcarLamparas(out: Uint16Array, aMedia: (v: number) => number): Tarea<void> {
    const { noche } = this,
      { fx, fy, fz } = this.g,
      doce = new Float32Array(EN_LA_PLACA);
    if (!noche) return;
    let total = 0;
    for (let k = 0; k < fz; k++) {
      yield;
      for (let j = 0; j < fy; j++)
        for (let i = 0; i < fx; i++) {
          const o = (i + fx * (j + fy * k)) * DATOS;
          total += claridad(noche, o);
          empacar(noche, o, doce);
          for (let c = 0; c < 3; c++) {
            const q = (i + fx * (fz + k + 2 * fz * (j + fy * c))) * 4;
            for (let e = 0; e < 4; e++) out[q + e] = aMedia(doce[c * 4 + e]!);
          }
        }
    }
    this.noche = null;
    if (!Number.isFinite(total)) throw new Error("La cuenta de las lámparas no dio un número.");
  }
  /**
   * Cuánta luz hay en un punto comparada con la de afuera (1 = a cielo abierto). Para que el ojo se acostumbre. `lamparas`: cuánto están prendidas
   * (0–1).
   */
  comparada(x: number, y: number, z: number, lamparas = 0): number {
    const { fx, fy, fz, f, min } = this.g,
      i = Math.floor((x - min[0]) / f),
      j = Math.floor((y - min[1]) / f),
      k = Math.floor((z - min[2]) / f);
    if (i < 0 || j < 0 || k < 0 || i >= fx || j >= fy || k >= fz) return 1;
    const t = i + fx * (j + fy * k),
      { puntos, abierto } = this;
    return (
      (claridad(puntos, t * DATOS) + lamparas * (this.deLamparas[t] ?? 0)) /
      Math.max(1e-6, claridad(abierto))
    );
  }
}

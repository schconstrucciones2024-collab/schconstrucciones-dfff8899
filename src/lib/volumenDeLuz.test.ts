import { describe, expect, it } from "vitest";
import { Bloques, golpe, type Caja, type Pieza, type Terna } from "./bloquesDeLuz";
import { deUna } from "./tandas";
import {
  DATOS,
  LIVIANO,
  VolumenDeLuz,
  bloquesPara,
  EN_LA_PLACA,
  campoAbierto,
  claridad,
  empacar,
  medidas,
  type Lampara,
  type LuzDeAfuera,
} from "./volumenDeLuz";

const QUIETA = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** Una caja cerrada, con sus doce triángulos. */
function caja([x0, y0, z0]: Terna, [x1, y1, z1]: Terna, color: Terna): Pieza {
  const v = [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z) => [x, y, z])));
  const caras = [
    [0, 1, 3, 2],
    [4, 6, 7, 5],
    [0, 4, 5, 1],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 5, 7, 3],
  ];
  return {
    pos: v.flat(),
    paso: 3,
    inicio: 0,
    indice: caras.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]),
    desde: 0,
    cuantos: 36,
    matriz: QUIETA,
    color,
  };
}
const BLANCA: Terna = [0.75, 0.75, 0.75],
  E = 0.16,
  ALTO = 2.6;
/** Un ambiente de 5 × 4 m sobre el suelo, con techo. `ventana`: un vano de 2 m de ancho en el frente (+z). `alero`: cuánto sale el techo. */
function cuarto({ color = BLANCA, ventana = true, techo = true, alero = 0 } = {}): Pieza[] {
  const X = 2.5,
    Z = 2,
    muro = (a: Terna, b: Terna) => caja(a, b, color);
  return [
    caja([-X - E, 0, -Z - E], [X + E, 0.12, Z + E], color),
    muro([-X - E, 0, -Z - E], [-X, ALTO, Z + E]),
    muro([X, 0, -Z - E], [X + E, ALTO, Z + E]),
    muro([-X, 0, -Z - E], [X, ALTO, -Z]),
    ...(ventana
      ? [
          muro([-X, 0, Z], [-1, ALTO, Z + E]),
          muro([1, 0, Z], [X, ALTO, Z + E]),
          muro([-1, 0, Z], [1, 0.8, Z + E]),
          muro([-1, 2.2, Z], [1, ALTO, Z + E]),
        ]
      : [muro([-X, 0, Z], [X, ALTO, Z + E])]),
    ...(techo ? [caja([-X - E, ALTO, -Z - E], [X + E, ALTO + 0.15, Z + E + alero], color)] : []),
  ];
}
const DIA: LuzDeAfuera = {
  cielo: (d, o) => {
    o[0] = 0.12 + 0.1 * (1 - d[1]);
    o[1] = 0.18 + 0.1 * (1 - d[1]);
    o[2] = 0.3 + 0.08 * (1 - d[1]);
  },
  sol: { hacia: [0.3, 0.8, -Math.sqrt(1 - 0.09 - 0.64)], color: [4.3, 4.1, 3.8] },
  suelo: [0.45, 0.4, 0.3],
};
const NOCHE: LuzDeAfuera = {
  cielo: (_, o) => void (o[0] = o[1] = o[2] = 0.004),
  sol: { hacia: [0, 1, 0], color: [0.02, 0.02, 0.03] },
  suelo: [0.45, 0.4, 0.3],
};
const LAMPARA: Lampara = { en: [0, 2, 0], color: [3, 2.2, 1.2], alcance: 9 };
function cajaDe(piezas: Pieza[]): Caja {
  const min: Terna = [9, 9, 9],
    max: Terna = [-9, -9, -9];
  for (const p of piezas)
    for (let i = 0; i < p.pos.length; i++) {
      min[i % 3] = Math.min(min[i % 3]!, p.pos[i]!);
      max[i % 3] = Math.max(max[i % 3]!, p.pos[i]!);
    }
  return { min, max };
}
function volumen(
  piezas: Pieza[],
  luz = DIA,
  detalle = LIVIANO,
  ambientes: Terna[] = [[0, 1.3, 0]],
) {
  const { bloques, grilla } = bloquesPara(cajaDe(piezas), detalle);
  for (const p of piezas) deUna(bloques.agregar(p));
  deUna(bloques.cerrar());
  const v = new VolumenDeLuz(bloques, grilla, detalle.rayos);
  deUna(v.trazar(ambientes));
  deUna(v.iluminar(luz));
  return v;
}
const MAL = (v: ArrayLike<number>) => Array.from(v).filter((n) => !Number.isFinite(n)).length;

describe("la casa en bloques", () => {
  it("un rayo da con la pared, por la cara que mira al rayo y a la distancia justa", () => {
    const b = new Bloques([0, 0, 0], [20, 20, 20], 0.1);
    deUna(b.agregar(caja([1, 0, 0], [1.2, 2, 2], BLANCA)));
    deUna(b.cerrar());
    expect(b.trazar(0.2, 1, 1, 1, 0, 0, 5)).toBeLessThan(0.01);
    expect(golpe.cara).toBe(1); // la cara −x
    expect(golpe.t).toBeCloseTo(0.8, 1);
    // para el otro lado no hay nada
    expect(b.trazar(0.2, 1, 1, -1, 0, 0, 5)).toBe(1);
  });
  it("cada cara guarda el color de lo que tiene dibujado", () => {
    const b = new Bloques([0, 0, 0], [20, 20, 20], 0.1),
      c: Terna = [0, 0, 0];
    deUna(b.agregar(caja([1, 0, 0], [1.2, 2, 2], [0.8, 0.2, 0.1])));
    deUna(b.cerrar());
    b.trazar(0.2, 1, 1, 1, 0, 0, 5);
    b.color(golpe.bloque, golpe.cara, c);
    expect(c[0]).toBeCloseTo(0.8, 3);
    expect(c[2]).toBeCloseTo(0.1, 3);
  });
  it("una casa grande separa los puntos para no pasarse del tope", () => {
    const grande: Caja = { min: [-20, 0, -20], max: [20, 9, 20] },
      chica: Caja = { min: [-3, 0, -3], max: [3, 3, 3] },
      g = medidas(grande, LIVIANO);
    expect(g.fx * g.fy * g.fz).toBeLessThanOrEqual(LIVIANO.puntos);
    expect(g.f).toBeGreaterThan(LIVIANO.paso);
    expect(medidas(chica, LIVIANO).f).toBe(LIVIANO.paso);
  });
});

describe("la luz de los ambientes", () => {
  const conVentana = volumen(cuarto()),
    cerrado = volumen(cuarto({ ventana: false }));

  it("lejos de la casa llega la luz de un campo abierto", () => {
    expect(conVentana.comparada(-5, 1.5, 4.5)).toBeGreaterThan(0.85);
    expect(conVentana.comparada(-5, 1.5, 4.5)).toBeLessThan(1.15);
    expect(conVentana.comparada(40, 1, 40)).toBe(1); // fuera de la cuenta
  });
  it("adentro hay mucho menos que afuera; cerca de la ventana, más que en el fondo", () => {
    const cerca = conVentana.comparada(0, 1.5, 1.4),
      fondo = conVentana.comparada(-2, 1.5, -1.5);
    expect(cerca).toBeLessThan(0.75);
    expect(fondo).toBeLessThan(cerca * 0.6);
    expect(fondo).toBeGreaterThan(0.01);
  });
  it("la pared que rodea a la ventana recibe lo que devuelve el ambiente, aunque ahí casi toda la luz venga de afuera", () => {
    const { f, fx, fy, min } = conVentana.g,
      /** Luz que recibe, a la altura de la ventana, una pared que mira hacia adentro o hacia afuera. */
      recibe = (x: number, cara: number) => {
        const [i, j, k] = [x, 1.5, 1.75].map((v, e) => Math.floor((v - min[e]!) / f)) as Terna;
        return conVentana.puntos[(i + fx * (j + fy * k)) * DATOS + cara * 3 + 1]!;
      },
      [AFUERA, ADENTRO] = [4, 5];
    expect(recibe(1.2, AFUERA)).toBeGreaterThan(recibe(2, AFUERA) * 1.5);
    // al lado del vano no queda más oscura que lejos: antes se formaba un halo marrón alrededor
    expect(recibe(1.2, ADENTRO)).toBeGreaterThan(recibe(2, ADENTRO) * 0.85);
  });
  it("un ambiente sin ventanas queda a oscuras: la luz no atraviesa las paredes", () => {
    for (const [x, z] of [
      [0, 0],
      [2, 1.5],
      [-2, -1.5],
    ] as const)
      expect(cerrado.comparada(x, 1.3, z), `${x}, ${z}`).toBeLessThan(0.02);
  });
  it("con paredes claras el ambiente es más luminoso que con paredes oscuras", () => {
    const oscuro = volumen(cuarto({ color: [0.12, 0.08, 0.05] }));
    expect(conVentana.comparada(-1.5, 1.5, -1)).toBeGreaterThan(
      oscuro.comparada(-1.5, 1.5, -1) * 1.5,
    );
  });
  it("sin techo entra la luz del cielo", () => {
    const abierto = volumen(cuarto({ techo: false }));
    expect(abierto.comparada(-1.5, 1.5, -1)).toBeGreaterThan(
      conVentana.comparada(-1.5, 1.5, -1) * 2,
    );
  });
  it("debajo de un alero hay penumbra", () => {
    const alero = volumen(cuarto({ ventana: false, alero: 1.6 }));
    expect(alero.comparada(0, 2.2, 2.7)).toBeLessThan(cerrado.comparada(0, 2.2, 2.7) * 0.9);
  });
  it("la oscuridad del entretecho no se asoma por el alero ni por el cielorraso", () => {
    // arriba del cielorraso, una caja cerrada que sobresale del frente, como el alero de un techo a dos aguas
    const entretecho = (tapado: boolean) => {
        const piezas = cuarto();
        const [x, z] = [2.66, 2.16];
        piezas.push(
          caja([-x, ALTO + 1, -z], [x, ALTO + 1.1, z + 0.5], BLANCA),
          caja([-x, ALTO + 0.15, -z], [-x + E, ALTO + 1, z], BLANCA),
          caja([x - E, ALTO + 0.15, -z], [x, ALTO + 1, z], BLANCA),
          caja([-x, ALTO + 0.15, -z], [x, ALTO + 1, -z + E], BLANCA),
          caja([-x, ALTO + 0.15, z - E], [x, ALTO + 1, z], BLANCA),
        );
        if (tapado)
          piezas.push(caja([-x + E, ALTO + 0.15, -z + E], [x - E, ALTO + 1, z - E], BLANCA));
        return volumen(piezas);
      },
      hueco = entretecho(false),
      macizo = entretecho(true);
    for (const y of [ALTO + 0.5, ALTO + 0.8]) {
      // contra la pared, abajo del alero: igual que si arriba del cielorraso no hubiera nada hueco
      expect(hueco.comparada(0, y, 2.3), `alero ${y}`).toBeGreaterThan(0.2);
      expect(hueco.comparada(0, y, 2.3) / macizo.comparada(0, y, 2.3)).toBeCloseTo(1, 1);
    }
    expect(hueco.comparada(0, ALTO, 0) / macizo.comparada(0, ALTO, 0)).toBeCloseTo(1, 1);
    expect(hueco.comparada(0, ALTO, 0)).toBeGreaterThan(0.02);
  });
  it("un cuarto sin ventanas no se toma por un hueco: sus luces lo alumbran", () => {
    const v = volumen(cuarto({ ventana: false }), NOCHE);
    deUna(v.encender([LAMPARA], NOCHE.suelo));
    expect(v.comparada(1, 1.2, 1, 1)).toBeGreaterThan(20);
    expect(v.comparada(0, 1.2, 2.6, 1) - v.comparada(0, 1.2, 2.6)).toBeLessThan(0.5);
  });
  it("si cambia la hora se vuelve a iluminar sin trazar de nuevo, y da lo mismo que empezar de cero", () => {
    const adentro = (o: VolumenDeLuz) => o.comparada(-1, 1.5, 0) * claridad(o.abierto),
      v = volumen(cuarto(), NOCHE);
    // de la noche al día: no puede quedar nada de la luz de antes
    deUna(v.iluminar(DIA));
    expect(adentro(v) / adentro(conVentana)).toBeCloseTo(1, 5);
    // y de a poco, siguiendo desde la cuenta anterior
    const nublado: LuzDeAfuera = { ...DIA, sol: { ...DIA.sol, color: [3.2, 3.1, 2.9] } };
    deUna(v.iluminar(nublado));
    expect(Math.abs(adentro(v) / adentro(volumen(cuarto(), nublado)) - 1)).toBeLessThan(0.1);
  });
  it("una cuenta abandonada por la mitad no deja la casa a oscuras", () => {
    const v = volumen(cuarto(), NOCHE),
      adentro = (o: VolumenDeLuz) => o.comparada(-1, 1.5, 0),
      t = v.iluminar(DIA);
    for (let i = 0; i < 10; i++) expect(t.next().done).toBe(false);
    deUna(v.iluminar(DIA));
    expect(adentro(v) / adentro(conVentana)).toBeCloseTo(1, 5);
  });
  it("la luz da todas las vueltas: en un ambiente cerrado y claro, la suma llega a donde tiene que llegar", () => {
    const v = volumen(cuarto()),
      antes = v.comparada(-2, 1.2, -1);
    for (let i = 0; i < 6; i++) deUna(v.iluminar(DIA));
    expect(antes / v.comparada(-2, 1.2, -1)).toBeGreaterThan(0.96);
    expect(antes / v.comparada(-2, 1.2, -1)).toBeLessThan(1.04);
  });
  it("todo lo que sale de la cuenta es un número, también con rincones que dan al borde de la grilla", () => {
    // un pretil fino y un alero dejan bolsillos abiertos contra el borde: antes se tomaban por macizos sin color y la escena salía negra
    const pretil = cuarto({ alero: 0.3 });
    pretil.push(caja([-2.66, ALTO, -2.16], [2.66, ALTO + 0.6, -2.06], BLANCA));
    pretil.push(caja([-2.66, ALTO, 2.3], [2.66, ALTO + 0.6, 2.4], BLANCA));
    for (const v of [conVentana, cerrado, volumen(pretil)]) expect(MAL(v.puntos)).toBe(0);
  });
});

describe("las luces de la casa", () => {
  const v = volumen(cuarto(), NOCHE);
  deUna(v.encender([LAMPARA], NOCHE.suelo));
  /** Cuánto alumbran las luces en un punto, comparado con la noche a cielo abierto. */
  const luces = (o: VolumenDeLuz, x: number, y: number, z: number) =>
    o.comparada(x, y, z, 1) - o.comparada(x, y, z);

  it("alumbran adentro, se apagan con la distancia y no atraviesan las paredes", () => {
    expect(luces(v, 0, 1.2, 0.5)).toBeGreaterThan(20);
    expect(luces(v, 0, 1.2, 0.5)).toBeGreaterThan(luces(v, -2, 1.2, 1.5) * 1.3);
    expect(luces(v, -4.3, 1.2, 0)).toBeLessThan(1.5);
  });
  it("por la ventana salen al terreno, y al costado de la casa no llegan", () => {
    const enfrente = luces(v, 0, 0.6, 3.1);
    expect(enfrente).toBeGreaterThan(1);
    expect(enfrente).toBeGreaterThan(luces(v, 0, 0.6, -3.1) * 10);
  });
  it("las paredes devuelven parte: también hay luz donde la lámpara no da de lleno", () => {
    const negro = volumen(cuarto({ color: [0.02, 0.02, 0.02] }), NOCHE);
    deUna(negro.encender([LAMPARA], NOCHE.suelo));
    expect(luces(v, 2, 2.3, 1.6)).toBeGreaterThan(luces(negro, 2, 2.3, 1.6) * 1.2);
  });
  it("a medio prender alumbran la mitad, y la cuenta del cielo queda como estaba", () => {
    const sola = volumen(cuarto(), NOCHE),
      mitad = v.comparada(0, 1.2, 1, 0.5) - v.comparada(0, 1.2, 1);
    expect(mitad / luces(v, 0, 1.2, 1)).toBeCloseTo(0.5, 5);
    expect(v.comparada(0, 1.2, 1)).toBe(sola.comparada(0, 1.2, 1));
  });
  it("van en la segunda mitad de la textura, sin tocar la primera", () => {
    const w = volumen(cuarto(), NOCHE),
      { fx, fy, fz, f, min } = w.g,
      out = new Float32Array(w.texeles * 3 * 4 * 2),
      a = (n: number) => n;
    deUna(w.volcar(out as unknown as Uint16Array, a, 2 * fz));
    deUna(w.encender([LAMPARA], NOCHE.suelo));
    deUna(w.volcarLamparas(out as unknown as Uint16Array, a));
    const i = Math.floor((0 - min[0]) / f),
      j = Math.floor(1.2 / f),
      k = Math.floor((1 - min[2]) / f),
      en = (fila: number) => out[(i + fx * (fila + 2 * fz * j)) * 4]!;
    expect(en(fz + k)).toBeGreaterThan(en(k) * 20);
    expect(MAL(out)).toBe(0);
    // en la orilla del espacio contado no queda nada: más allá, la escena no sabe de estas luces
    for (let c = 0; c < 3; c++)
      for (let y = 0; y < fy; y++)
        expect(out[(0 + fx * (fz + k + 2 * fz * (y + fy * c))) * 4]).toBe(0);
  });
});

describe("lo que se le pasa a la placa", () => {
  const v = volumen(cuarto()),
    largo = v.texeles * 3 * 4,
    { fx, fz } = v.g,
    out = new Float32Array(largo);
  deUna(v.volcar(out as unknown as Uint16Array, (n) => n));
  /** Los tres colores de la luz que recibe cada lado, sacados de lo que va a la placa. Es la misma cuenta que hace el sombreador. */
  const lados = (p: ArrayLike<number>): Terna[] => {
    const medio = (p[0]! + p[1]! + p[2]! + p[3]!) / 4,
      color = [p[7]!, (medio - 0.2126 * p[7]! - 0.0722 * p[11]!) / 0.7152, p[11]!].map(
        (c) => c / medio,
      );
    return [
      ...[0, 1].map((i) => color.map((c) => c * p[i]!) as Terna),
      [p[4]!, p[5]!, p[6]!],
      [p[8]!, p[9]!, p[10]!],
      ...[2, 3].map((i) => color.map((c) => c * p[i]!) as Terna),
    ];
  };
  /** Luz media de un punto ya volcado. */
  const en = (x: number, y: number, z: number) => {
    const { min, f, fy } = v.g,
      i = Math.floor((x - min[0]) / f),
      j = Math.floor((y - min[1]) / f),
      k = Math.floor((z - min[2]) / f),
      p = [0, 1, 2].flatMap((c) => {
        const q = (i + fx * (k + fz * (j + fy * c))) * 4;
        return [...out.subarray(q, q + 4)];
      });
    return [0, 1, 2].map((c) => lados(p).reduce((a, l) => a + l[c]! / 6, 0)) as Terna;
  };
  const brillo = (c: Terna) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

  it("los seis lados de un punto entran en doce números; los costados comparten el color", () => {
    const tinte: Terna = [0.9, 1, 1.3],
      p = new Float32Array(DATOS);
    [0.2, 0.5, 2, 0.1, 0.7, 0.05].forEach((luz, cara) => {
      for (let k = 0; k < 3; k++)
        p[cara * 3 + k] = luz * (cara === 2 || cara === 3 ? 1 + k / 4 : tinte[k]!);
    });
    const doce = new Float32Array(EN_LA_PLACA);
    empacar(p, 0, doce);
    lados(doce).forEach((l, cara) =>
      l.forEach((c, k) => expect(c, `${cara} ${k}`).toBeCloseTo(p[cara * 3 + k]!, 5)),
    );
  });
  it("la penumbra se aclara sin dejar de ser penumbra", () => {
    const fondo = brillo(en(-2, 1.5, -1.5)),
      cerca = brillo(en(0, 1.5, 1.4)),
      real = v.comparada(-2, 1.5, -1.5) * claridad(v.abierto);
    expect(fondo).toBeGreaterThan(real * 1.5);
    expect(fondo).toBeLessThan(cerca);
    expect(cerca).toBeLessThan(claridad(v.abierto));
  });
  it("la pared que rodea a la ventana se aclara tanto como el resto: no queda un halo alrededor", () => {
    const adentro = (x: number) => {
        const { min, f, fy } = v.g,
          [i, j, k] = [x, 1.5, 1.75].map((c, e) => Math.floor((c - min[e]!) / f)) as Terna;
        // el cuarto número del primer grupo: el lado que mira hacia adentro
        return out[(i + fx * (k + fz * j)) * 4 + 3]!;
      },
      junto = adentro(1.2),
      lejos = adentro(2);
    expect(junto / lejos).toBeGreaterThan(0.8);
    expect(junto / lejos).toBeLessThan(1.5);
  });
  it("adentro la luz se acerca al blanco: una pared blanca se ve blanca", () => {
    const [r, , b] = en(-1.5, 1.5, -1);
    expect(r / b).toBeGreaterThan(0.85);
    expect(r / b).toBeLessThan(1.3);
  });
  it("si un solo número sale mal, avisa en lugar de dejar la escena negra", () => {
    const roto = volumen(cuarto());
    roto.puntos[7 * DATOS] = Number.NaN;
    expect(() => deUna(roto.volcar(new Uint16Array(largo), (n) => n))).toThrow(/no dio un número/);
  });
});

describe("el campo abierto", () => {
  it("suma la luz del cielo y la que devuelve el suelo, y se inclina hacia donde hay más", () => {
    const a = campoAbierto(DIA);
    expect(a.length).toBe(DATOS);
    expect(MAL(a)).toBe(0);
    // con este suelo al sol, la luz que sube (la que recibe lo que mira hacia abajo) es más cálida que la que baja
    const [ARRIBA, ABAJO] = [6, 9];
    expect(a[ABAJO]! / a[ABAJO + 2]!).toBeGreaterThan(a[ARRIBA]! / a[ARRIBA + 2]!);
    const sinSuelo = campoAbierto({ ...DIA, suelo: [0, 0, 0] });
    expect(claridad(a)).toBeGreaterThan(claridad(sinSuelo));
    expect(sinSuelo[ARRIBA]).toBeCloseTo(a[ARRIBA]!, 6);
    expect(sinSuelo[ABAJO]).toBe(0);
  });
  it("si de todos lados llega la misma luz, los seis lados reciben lo mismo", () => {
    const pareja: LuzDeAfuera = {
      cielo: (_, o) => void (o[0] = o[1] = o[2] = 0.5),
      sol: { hacia: [0, 1, 0], color: [0, 0, 0] },
      suelo: [1, 1, 1],
    };
    // (el suelo devuelve como mucho el 85 %)
    const a = campoAbierto(pareja);
    for (let k = 0; k < 3; k++) {
      expect(a[6 + k]).toBeCloseTo(0.5, 5);
      expect(a[9 + k]).toBeCloseTo(0.5 * 0.85, 5);
      for (const costado of [0, 3, 12, 15]) expect(a[costado + k]).toBeCloseTo(0.5 * 0.925, 2);
    }
  });
});

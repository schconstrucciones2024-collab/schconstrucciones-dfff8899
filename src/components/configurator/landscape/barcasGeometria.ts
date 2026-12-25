import { rng, smoothstep } from "@/lib/landscape";
import type { Barca, Bulto, Color, Guinche } from "@/lib/pueblo";
import type { Hilos } from "./puebloHilos";
import { SIN_BASE, TODAS, type Malla, type P3 } from "./puebloMalla";
import { BLANCO, HIERRO, MADERA, MADERA_NUEVA, VIDRIO, pintada, por } from "./puebloTintes";

/**
 * Lo que hay en la playa de los pescadores: las barcas en la arena, los guinches con los que se las saca del agua y lo que queda suelto
 * alrededor. La forma sale de mirar fotos de las barcas del lugar: proa alta y tirada hacia adelante, casco rojo o naranja con la
 * franja de la borda blanca, la cabina hacia la popa, el palo delante de ella y la rueda de recoger las redes en la proa. No copia
 * ninguna: van sin nombre ni matrícula.
 */

const GOMA: Color = [0.028, 0.028, 0.03],
  OXIDO: Color = [0.2, 0.098, 0.05],
  SOGA: Color = [0.62, 0.56, 0.44],
  BOYA: Color = [0.72, 0.13, 0.025];

/** Cuánto se puede salir de su radio una red amontonada. */
const DESPAREJA = 0.32;
/** Un bulto torneado sobre `en`: una boya, o una red amontonada, que sale más despareja. */
function bollo(
  m: Malla,
  [a, y0, b]: P3,
  r: number,
  alto: number,
  red: boolean,
  fino: boolean,
  azar: () => number,
) {
  const filas = red ? (fino ? 7 : 5) : fino ? 8 : 6,
    columnas = fino ? 13 : 10,
    f1 = azar() * 6,
    f2 = azar() * 6;
  m.manto(filas, columnas, (i, j) => {
    const h = i / (filas - 1),
      t = -(j / (columnas - 1)) * Math.PI * 2,
      desparejo = red
        ? 1 + 0.2 * Math.sin(t * 2 + f1) + (DESPAREJA - 0.2) * Math.sin(t * 5 + f2 + h * 4)
        : 1,
      ancho = red ? r * Math.sqrt(1 - h * h) * desparejo : r * Math.sin(Math.PI * h),
      y = red
        ? alto * h * (1 + 0.25 * Math.sin(t * 3 + f2) * (1 - h)) - 0.06
        : alto / 2 - (alto / 2) * Math.cos(Math.PI * h) - 0.03;
    return {
      p: [a + Math.cos(t) * ancho, y0 + y, b + Math.sin(t) * ancho],
      u: t * r,
      v: y * 2 + h * r,
      ao: red ? 0.6 + 0.4 * h : 0.7 + 0.3 * h,
    };
  });
}
/** Una rueda de eje horizontal, con sus dos caras. */
function rueda(m: Malla, a: number, y: number, b: number, r: number, ancho: number, lados: number) {
  for (const s of [1, -1]) m.palo([a, y, b], [a + (s * ancho) / 2, y, b], r, r, lados);
}

export function armarBarca(m: Malla, b: Barca, fino: boolean, hilos: Hilos) {
  const L = b.eslora,
    M = L * 0.15,
    azar = rng(b.semilla * 911 + 7),
    /** De popa (0) a proa (1): media manga en la borda, quilla y borda. */
    manga = (t: number) => {
      if (t < 0.42) return M * (0.72 + 0.28 * Math.sin((t / 0.42) * (Math.PI / 2)));
      const haciaProa = Math.min(1, (t - 0.42) / 0.58) ** 1.7;
      return M * Math.max(0.03, Math.max(0, Math.cos(haciaProa * (Math.PI / 2))) ** 0.8);
    },
    quilla = (t: number) =>
      (t > 0.74 ? 0.42 * ((t - 0.74) / 0.26) ** 2 : 0) + 0.3 * Math.max(0, 0.2 - t),
    borda = (t: number) =>
      1.02 + (t > 0.35 ? 0.78 * ((t - 0.35) / 0.65) ** 2 : 0.18 * ((0.35 - t) / 0.35) ** 2),
    /** Cuánto se tira la proa hacia adelante al subir. */
    lanza = (t: number) => (t > 0.55 ? 0.66 * ((t - 0.55) / 0.45) ** 2 : 0),
    // de la quilla (q = 0) a la borda (1): panza llena en el medio y proa abierta
    en = (t: number, q: number, s: number, dentro = 0): P3 => {
      const panza = 0.4 + 0.62 * Math.max(0, (t - 0.55) / 0.45) ** 1.2,
        ancho = Math.max(0.012, manga(t) - dentro);
      return [
        s * ancho * Math.min(1, q ** panza),
        quilla(t) + (borda(t) - quilla(t)) * q ** 1.18 + (dentro > 0 && q < 1 ? 0.03 : 0),
        (t - 0.5) * L + lanza(t) * q - dentro * 0.3 * t,
      ];
    },
    /** Media manga por dentro del casco, a `y` metros del suelo: lo que va adentro no se tiene que asomar. */
    adentro = (t: number, y: number) => {
      const q = (y - 0.03 - quilla(t)) / (borda(t) - quilla(t));
      return Math.abs(en(t, Math.min(1, Math.max(0.001, q)) ** (1 / 1.18), 1, 0.07)[0]);
    },
    /** Dónde termina el color del casco y empieza la franja: más ancha hacia la proa. */
    linea = (t: number) => 0.77 - 0.13 * smoothstep(0.35, 1, t),
    largos = fino ? 19 : 9,
    luz = pintada(b.franja);
  m.en(b.x, b.y - 0.14, b.z, b.giro, { escora: b.escora }).parte(b.x, b.y + 2, b.z, L / 2, azar());
  const fajas: readonly {
    de: (t: number) => number;
    a: (t: number) => number;
    color: Color;
    filas: number;
    sale?: number;
  }[] = [
    { de: () => 0, a: () => 0.16, color: pintada(por(b.casco, 0.42)), filas: 2 },
    { de: () => 0.16, a: linea, color: pintada(b.casco), filas: fino ? 6 : 3 },
    { de: linea, a: () => 1, color: luz, filas: 2 },
    // el cintón oscuro que separa los dos colores
    {
      de: (t) => linea(t) - 0.012,
      a: (t) => linea(t) + 0.042,
      color: [0.07, 0.07, 0.075],
      filas: 2,
      sale: 0.022,
    },
  ];
  for (const s of [1, -1]) {
    for (const { de, a, color, filas, sale } of fajas) {
      m.pinta("madera", color);
      m.manto(filas, largos, (i, j) => {
        const t = s > 0 ? 1 - j / (largos - 1) : j / (largos - 1),
          q = de(t) + ((a(t) - de(t)) * i) / (filas - 1);
        // las tablas del casco van a lo largo
        return {
          p: en(t, q, s, -(sale ?? 0)),
          u: q * 1.5,
          v: t * L,
          ao: 0.55 + 0.45 * Math.min(1, q * 1.7),
        };
      });
    }
    // por dentro
    m.pinta("madera", pintada([0.36, 0.35, 0.32]), 0.62);
    const filas = fino ? 4 : 2;
    m.manto(filas, largos, (i, j) => {
      const t = 0.015 + 0.96 * (s > 0 ? j / (largos - 1) : 1 - j / (largos - 1)),
        q = 0.34 + (0.66 * i) / (filas - 1);
      return { p: en(t, q, s, 0.06), u: q * 1.5, v: t * L, ao: 0.4 + 0.6 * (i / (filas - 1)) };
    });
    // la regala
    m.pinta("madera", por(luz, 0.9));
    m.manto(2, largos, (i, j) => {
      const t = j / (largos - 1),
        [a, y, z] = en(t, 1, s, i === (s > 0 ? 1 : 0) ? -0.04 : 0.08);
      return { p: [a, y + 0.02, z], u: i * 0.1, v: t * L };
    });
  }
  // la popa, con su timón
  m.pinta("madera", pintada(b.casco), 0.9);
  const popa = [0.2, 0.45, linea(0), 1];
  for (let i = 0; i < popa.length; i++) {
    const q0 = i ? (popa[i - 1] as number) : 0.02,
      q1 = popa[i] as number;
    if (i === popa.length - 1) m.pinta("madera", luz);
    m.cara([en(0, q0, 1), en(0, q0, -1), en(0, q1, -1), en(0, q1, 1)], 0, q0);
  }
  // la quilla sube por la proa y termina en la roda, que asoma por encima de la borda
  m.pinta("madera", pintada(b.roda));
  const pieProa = en(1, 0, 1),
    alto = en(1, 1, 1),
    sube = 0.2 / (alto[1] - pieProa[1]);
  m.viga(
    [0, pieProa[1] - 0.03, pieProa[2] + 0.01],
    [0, alto[1] + 0.2, alto[2] + (alto[2] - pieProa[2]) * sube + 0.03],
    0.11,
    0.17,
    [1, 0, 0],
  );
  m.pinta("madera", pintada(por(b.casco, 0.4)));
  for (let k = 0; k < 3; k++) {
    const t0 = 0.74 + k * 0.0867,
      t1 = t0 + 0.0867;
    m.viga(
      [0, quilla(t0) - 0.02, (t0 - 0.5) * L],
      [0, quilla(t1) - 0.02, (t1 - 0.5) * L],
      0.1,
      0.13,
      [1, 0, 0],
      false,
    );
  }
  if (fino) m.caja(-0.025, 0.025, 0.14, 0.92, -L / 2 - 0.36, -L / 2 - 0.05);
  // el piso y la cubierta de proa
  const pisoY = 0.52;
  m.pinta("madera", por(MADERA, 0.62), 0.45);
  const tablas = fino ? 7 : 4;
  for (let i = 0; i < tablas; i++) {
    const t0 = 0.02 + (i * 0.78) / tablas,
      t1 = t0 + 0.78 / tablas,
      a0 = adentro(t0, pisoY),
      a1 = adentro(t1, pisoY),
      z0 = (t0 - 0.5) * L,
      z1 = (t1 - 0.5) * L;
    m.cara([
      [-a0, pisoY, z0],
      [-a1, pisoY, z1],
      [a1, pisoY, z1],
      [a0, pisoY, z0],
    ]);
  }
  m.pinta("madera", por(luz, 0.72));
  const proa = fino ? 6 : 3;
  m.manto(2, proa, (i, j) => {
    const t = 0.7 + (0.295 * (proa - 1 - j)) / (proa - 1),
      [a, y, z] = en(t, 0.97, i ? -1 : 1, 0.05);
    return { p: [a, y, z], u: a, v: z };
  });
  const z = (t: number) => (t - 0.5) * L;
  if (b.cabina) {
    // hacia la popa, con ventanas adelante y a los costados
    const z0 = z(0.14),
      z1 = z(0.37),
      A = M * 0.64,
      y1 = 2.08;
    m.pinta("madera", pintada(b.cabina));
    m.caja(-A, A, pisoY, y1, z0, z1, 1 + 2 + 16 + 32);
    m.pinta("madera", pintada(por(BLANCO, 0.95)));
    m.caja(-A - 0.12, A + 0.12, y1, y1 + 0.07, z0 - 0.2, z1 + 0.2);
    m.pinta("vidrio", VIDRIO);
    const abajo = 1.34,
      arriba = 1.84,
      medio = (z0 + z1) / 2;
    for (const s of [1, -1])
      for (const [c, w] of [
        [medio - (z1 - z0) / 4, (z1 - z0) / 4 - 0.09],
        [medio + (z1 - z0) / 4, (z1 - z0) / 4 - 0.09],
      ] as const) {
        const a = s * (A + 0.012);
        m.cara([
          [a, abajo, c + s * w],
          [a, abajo, c - s * w],
          [a, arriba, c - s * w],
          [a, arriba, c + s * w],
        ]);
      }
    for (const k of [-1, 0, 1]) {
      const c = k * A * 0.64,
        w = A * 0.27;
      m.cara([
        [c - w, abajo, z1 + 0.012],
        [c + w, abajo, z1 + 0.012],
        [c + w, arriba, z1 + 0.012],
        [c - w, arriba, z1 + 0.012],
      ]);
    }
    if (fino) {
      // lo que va atado al techo
      m.pinta("liso", BOYA);
      m.caja(-0.42, 0.18, y1 + 0.07, y1 + 0.25, medio - 0.25, medio + 0.2, SIN_BASE);
      m.pinta("liso", por(BLANCO, 0.95));
      m.palo([A * 0.6, y1 + 0.07, medio + 0.2], [A * 0.6, y1 + 0.38, medio + 0.2], 0.13, 0.13, 9);
      m.pinta("madera", por(MADERA, 0.5), 0.8);
      m.caja(-0.3, 0.3, pisoY, 1.8, z0 - 0.015, z0 - 0.005, 32);
    }
  } else {
    // el motor al medio, tapado con su cajón, y los bancos
    m.pinta("madera", por(luz, 0.7));
    m.caja(-0.32, 0.32, pisoY, 1, z(0.34), z(0.46), SIN_BASE);
    m.pinta("madera", por(MADERA, 0.85), 0.85);
    for (const t of [0.14, 0.58]) {
      // hasta el costado, en la punta del banco donde el casco es más angosto
      const a = Math.min(adentro(t - 0.02, 0.78), adentro(t + 0.02, 0.78));
      m.caja(-a, a, 0.78, 0.83, z(t) - 0.13, z(t) + 0.13);
    }
  }
  // la carga: redes, boyas y cajones
  if (b.cabina) {
    m.pinta("quincha", azar() < 0.5 ? [0.16, 0.36, 0.32] : [0.5, 0.36, 0.16]);
    const hueco = adentro(0.55, pisoY - 0.06) - 0.08;
    bollo(m, [0, pisoY, z(0.55)], hueco / (1 + DESPAREJA), 0.62, true, fino, azar);
    // las boyas, apiladas contra la cubierta de proa y una suelta encima
    m.pinta("liso", BOYA);
    const cubierta = en(0.8, 0.97, 1)[1];
    for (const [a, y, t] of [
      [-0.4, pisoY, 0.65],
      [0.02, pisoY, 0.64],
      [0.42, pisoY, 0.655],
      [-0.18, pisoY + 0.31, 0.65],
      [0.24, pisoY + 0.3, 0.645],
      [0.12, cubierta, 0.8],
    ] as const)
      bollo(m, [a, y + 0.03, z(t)], 0.19, 0.36, false, fino, azar);
    if (fino) {
      m.pinta("liso", [0.62, 0.62, 0.6]);
      m.caja(-0.62, -0.1, pisoY, 1.14, z(0.45), z(0.5), SIN_BASE);
    }
  }
  // en la proa, la rueda con la que se levantan las redes
  if (b.cabina) {
    const zr = z(0.9),
      y0 = borda(0.9) - 0.06;
    m.pinta("liso", HIERRO);
    m.viga([0, y0, zr], [0, y0 + 0.5, zr + 0.06], 0.08, 0.1, [1, 0, 0]);
    m.pinta("liso", GOMA);
    rueda(m, 0, y0 + 0.74, zr + 0.08, 0.27, 0.2, fino ? 16 : 12);
    if (fino) {
      m.pinta("revoque", OXIDO);
      for (const s of [1, -1]) rueda(m, s * 0.115, y0 + 0.74, zr + 0.08, 0.14, 0.05, 10);
    }
  }
  // el palo, su antena y los vientos
  const zp = b.cabina ? z(0.41) : z(0.7),
    tope: P3 = [0, (b.cabina ? 4.5 : 3) + azar() * 0.6, zp - 0.12];
  m.pinta("madera", b.cabina ? pintada(por(BLANCO, 0.92)) : por(MADERA, 0.8));
  m.palo([0, pisoY, zp], tope, 0.06, 0.036, fino ? 8 : 4);
  if (!fino) return;
  if (b.cabina) {
    m.pinta("liso", por(BLANCO, 0.9));
    m.palo(tope, [0, tope[1] + 1.3, tope[2]], 0.013, 0.008, 4, false);
    // el reflector para el radar: dos chapas cruzadas
    m.pinta("liso", [0.46, 0.42, 0.28]);
    const yr = tope[1] - 0.95;
    rueda(m, 0, yr, zp - 0.1, 0.17, 0.02, 10);
    m.caja(-0.17, 0.17, yr - 0.012, yr + 0.012, zp - 0.27, zp + 0.07);
  }
  const giro = (p: P3): P3 => {
    // el mismo lugar que les da `Malla.en`, para los hilos
    const c = Math.cos(b.giro),
      s = Math.sin(b.giro),
      ce = Math.cos(b.escora),
      se = Math.sin(b.escora);
    return [
      b.x + p[0] * c * ce - p[1] * c * se + p[2] * s,
      b.y - 0.14 + p[0] * se + p[1] * ce,
      b.z - p[0] * s * ce + p[1] * s * se + p[2] * c,
    ];
  };
  hilos.de(b.x, b.y + 2, b.z, L / 2);
  for (const [t, s] of [
    [0.99, 0.2],
    [0.3, 1],
    [0.3, -1],
    [0.02, 0.5],
  ] as const)
    hilos.linea(giro([tope[0], tope[1] - 0.1, tope[2]]), giro(en(t, 1, s)));
  hilos.de();
}

/** Una chapa gruesa parada a lo largo: `perfil`, en sentido antihorario mirándola desde la izquierda, en (adelante, arriba). */
function plancha(
  m: Malla,
  a: number,
  grueso: number,
  perfil: readonly [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ],
) {
  const a0 = a - grueso / 2,
    a1 = a + grueso / 2,
    [p, q, r, s] = perfil;
  m.cara([
    [a0, p[1], p[0]],
    [a0, q[1], q[0]],
    [a0, r[1], r[0]],
    [a0, s[1], s[0]],
  ]);
  m.cara([
    [a1, q[1], q[0]],
    [a1, p[1], p[0]],
    [a1, s[1], s[0]],
    [a1, r[1], r[0]],
  ]);
  for (let i = 0; i < 4; i++) {
    const u = perfil[i] as readonly [number, number],
      v = perfil[(i + 1) % 4] as readonly [number, number];
    m.cara([
      [a0, u[1], u[0]],
      [a1, u[1], u[0]],
      [a1, v[1], v[0]],
      [a0, v[1], v[0]],
    ]);
  }
}
/** Un engranaje de rayos, con el eje a lo ancho. */
function engranaje(m: Malla, a: number, y: number, b: number, r: number, fino: boolean) {
  if (!fino) return rueda(m, a, y, b, r, 0.05, 12);
  const N = 18,
    en = (t: number, k: number): P3 => [a, y + Math.sin(t) * k, b + Math.cos(t) * k];
  for (let k = 0; k < N; k++) {
    const t0 = (k / N) * Math.PI * 2,
      t1 = ((k + 1) / N) * Math.PI * 2;
    m.viga(en(t0, r - 0.045), en(t1, r - 0.045), 0.055, 0.09, [1, 0, 0], false);
    for (const t of [t0, (t0 + t1) / 2])
      m.viga(en(t, r - 0.01), en(t, r + 0.03), 0.055, 0.028, [1, 0, 0]);
  }
  for (let k = 0; k < 5; k++) {
    const t = (k / 5) * Math.PI * 2 + 0.3;
    m.viga(en(t, 0.03), en(t, r - 0.06), 0.03, 0.055, [1, 0, 0], false);
  }
}
export function armarGuinche(m: Malla, g: Guinche, fino: boolean) {
  const azar = rng(g.semilla * 617 + 3);
  m.en(g.x, g.y, g.z, g.giro).parte(g.x, g.y + 2, g.z, 1.2, azar());
  // los durmientes, medio enterrados
  m.pinta("madera", por(MADERA, 0.48));
  for (const a of [-0.38, 0.38]) m.viga([a, 0.05, -1.2], [a, 0.05, 1.05], 0.18, 0.2, [1, 0, 0]);
  for (const b of [-0.7, 0.62]) m.viga([-0.66, 0.2, b], [0.66, 0.2, b], 0.16, 0.13, [0, 0, 1]);
  // dos planchas de hierro con el tambor en el medio
  const alto = 1.02 + azar() * 0.16;
  m.pinta("revoque", por(OXIDO, 0.85 + azar() * 0.3));
  for (const a of [-0.27, 0.27])
    plancha(m, a, 0.035, [
      [-0.44, 0.24],
      [0.44, 0.24],
      [0.25, alto],
      [-0.25, alto],
    ]);
  const lados = fino ? 12 : 8;
  m.pinta("revoque", por(OXIDO, 0.7));
  m.palo([-0.25, 0.62, 0], [0.25, 0.62, 0], 0.09, 0.09, lados);
  for (const [y, b] of [
    [0.62, 0],
    [alto - 0.14, 0.1],
    [alto - 0.14, -0.1],
  ] as const)
    for (const s of [1, -1])
      m.palo([s * 0.26, y, b], [s * (y > 0.7 ? 0.36 : 0.5), y, b], 0.055, 0.05, fino ? 8 : 5);
  m.pinta("quincha", SOGA);
  m.palo([-0.19, 0.62, 0], [0.19, 0.62, 0], 0.16, 0.16, lados);
  m.pinta("revoque", por(OXIDO, 0.78));
  engranaje(m, 0.4, 0.62, 0, 0.4, fino);
  engranaje(m, -0.33, alto - 0.14, 0.1, 0.15, false);
  // la palanca, que quedó trabada
  m.palo([-0.36, 0.22, -0.62], [-0.42, 1.36 + azar() * 0.3, -0.86], 0.02, 0.018, 5);
  if (!fino) return;
  // y la soga, floja hasta la proa de su barca
  const de: P3 = [g.x + Math.sin(g.giro) * 0.16, g.y + 0.66, g.z + Math.cos(g.giro) * 0.16],
    N = 9,
    comba = 0.24,
    en = (t: number): P3 => [
      de[0] + (g.soga[0] - de[0]) * t,
      de[1] + (g.soga[1] - de[1]) * t - 4 * comba * t * (1 - t),
      de[2] + (g.soga[2] - de[2]) * t,
    ];
  m.en(0, 0, 0, 0).pinta("quincha", SOGA);
  for (let k = 0; k < N; k++) m.palo(en(k / N), en((k + 1) / N), 0.015, 0.015, 4, false);
}

export function armarBulto(m: Malla, b: Bulto, fino: boolean) {
  const azar = rng(b.semilla * 353 + 11),
    lados = fino ? 10 : 7;
  m.en(b.x, b.y, b.z, b.giro).parte(b.x, b.y, b.z, 0.6, azar());
  if (b.que === "rolo") {
    m.pinta("madera", por(MADERA, 0.55 + azar() * 0.3));
    m.palo([-b.medida / 2, 0.06, 0], [b.medida / 2, 0.075, 0.05], 0.1, 0.09, lados);
    m.palo([-b.medida / 2 + 0.01, 0.06, 0], [-b.medida / 2, 0.06, 0], 0.1, 0.1, lados);
  } else if (b.que === "palenque") {
    // un poste gris de sal, con una vuelta de soga
    m.pinta("madera", [1.12, 1.04, 0.88]);
    m.palo(
      [0, -0.4, 0],
      [(azar() - 0.5) * 0.12, b.medida, (azar() - 0.5) * 0.12],
      0.1,
      0.09,
      lados,
    );
    m.pinta("quincha", [0.4, 0.62, 0.7]);
    for (const y of [0.42, 0.47]) m.palo([0, y, 0], [0, y + 0.04, 0], 0.118, 0.118, lados, false);
  } else if (b.que === "cajon") {
    const a = b.medida / 2;
    m.pinta("madera", por(azar() < 0.4 ? [0.5, 0.75, 1.1] : MADERA_NUEVA, 0.9 + azar() * 0.2));
    m.caja(-a, a, -0.05, 0.31, -a * 0.72, a * 0.72, TODAS - 8 - 4);
    m.pinta("madera", por(MADERA_NUEVA, 0.6), 0.4);
    m.cara([
      [-a, 0.2, a * 0.72],
      [a, 0.2, a * 0.72],
      [a, 0.2, -a * 0.72],
      [-a, 0.2, -a * 0.72],
    ]);
  } else if (b.que === "tacho") {
    m.pinta("liso", azar() < 0.5 ? [0.05, 0.13, 0.32] : [0.5, 0.49, 0.46]);
    m.palo([0, -0.05, 0], [0, 0.88, 0], b.medida, b.medida * 0.98, lados + 5);
  } else if (b.que === "red") {
    // amontonada, con sus corchos encima
    const alto = 0.44 + azar() * 0.16;
    m.pinta("quincha", azar() < 0.5 ? [0.14, 0.3, 0.27] : [0.42, 0.33, 0.18]);
    bollo(m, [0, 0, 0], b.medida, alto, true, fino, azar);
    if (!fino) return;
    m.pinta("quincha", [0.3, 0.29, 0.24]);
    bollo(m, [b.medida * 0.55, 0, -b.medida * 0.3], b.medida * 0.62, alto * 0.7, true, fino, azar);
    m.pinta("liso", BOYA);
    for (let k = 0; k < 6; k++) {
      const t = azar() * Math.PI * 2,
        r = b.medida * (0.15 + 0.5 * azar());
      bollo(
        m,
        [Math.cos(t) * r, alto * (0.92 - 0.75 * (r / b.medida) ** 2), Math.sin(t) * r],
        0.075,
        0.15,
        false,
        false,
        azar,
      );
    }
  } else {
    m.pinta("liso", azar() < 0.7 ? BOYA : [0.6, 0.38, 0.06]);
    bollo(m, [0, 0, 0], b.medida, b.medida * 1.9, false, fino, azar);
  }
}

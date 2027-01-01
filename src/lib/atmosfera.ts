/**
 * Cielo calculado: cómo el aire, el polvo y el ozono dispersan la luz del sol según su altura. Da el color del cielo en cada dirección, el del
 * sol que llega al suelo o a las nubes y la luz que baja del cielo, todo de la misma cuenta: por eso el cielo, la bruma, la sombra y las
 * paredes quedan del mismo momento del día. Son funciones puras, sin Three ni WebGL.
 *
 * Modelo: dispersión de Rayleigh y de Mie con ozono, atmósfera esférica y la dispersión múltiple resumida como en «A Scalable and Production
 * Ready Sky and Atmosphere Rendering Technique» (S. Hillaire, 2020). Distancias en kilómetros; la luz del sol fuera de la atmósfera vale 1.
 */
export type Rgb = [number, number, number];

const SUELO = 6360,
  TOPE = 6460;
/** Dispersión de Rayleigh, de Mie y absorción del ozono, por kilómetro. */
const RAYLEIGH: Rgb = [5.802e-3, 13.558e-3, 33.1e-3],
  MIE = 15e-3,
  MIE_EXTINCION = 16.6e-3,
  OZONO: Rgb = [0.65e-3, 1.881e-3, 0.085e-3],
  ALTO_RAYLEIGH = 8,
  ALTO_MIE = 1.2;
/** Qué tan hacia adelante dispersa el polvo: el halo alrededor del sol. */
export const MIE_G = 0.78;
/** Lo que devuelve el suelo, para la dispersión múltiple. */
const ALBEDO_DEL_SUELO = 0.3;

const PI = Math.PI;
const rayleighEn = (h: number) => Math.exp(-h / ALTO_RAYLEIGH);
const mieEn = (h: number) => Math.exp(-h / ALTO_MIE);
const ozonoEn = (h: number) => Math.max(0, 1 - Math.abs(h - 25) / 15);

/** Distancia hasta la esfera de radio `r` desde un punto a radio `r0` mirando con coseno `mu`; -1 si no la toca. */
function hasta(r0: number, mu: number, r: number): number {
  const b = r0 * mu,
    d = b * b - r0 * r0 + r * r;
  if (d < 0) return -1;
  const raiz = Math.sqrt(d);
  if (r >= r0) return -b + raiz;
  return -b - raiz;
}
const tocaElSuelo = (r0: number, mu: number) =>
  mu < 0 && r0 * r0 * (mu * mu - 1) + SUELO * SUELO >= 0;

/* ------------------------------------------------------------------ luz que llega hasta un punto */

const T_ALTO = 32,
  T_MU = 96;
let tablaT: Float32Array | null = null;
/** Coseno del ángulo del horizonte visto desde la altura `h`. */
const horizonteEn = (h: number) => {
  const s = SUELO / (SUELO + h);
  return -Math.sqrt(Math.max(0, 1 - s * s));
};
function calcularT(h: number, mu: number, out: Float32Array, k: number) {
  const r0 = SUELO + h,
    largo = Math.max(0, hasta(r0, mu, TOPE)),
    N = 48;
  let a = 0,
    b = 0,
    c = 0;
  for (let i = 0; i < N; i++) {
    // pasos cortos al principio, donde el aire es más denso
    const u0 = i / N,
      u1 = (i + 1) / N,
      t0 = largo * u0 * u0,
      t1 = largo * u1 * u1,
      t = (t0 + t1) / 2,
      alto = Math.sqrt(r0 * r0 + t * t + 2 * r0 * t * mu) - SUELO,
      dt = t1 - t0,
      dr = rayleighEn(alto) * dt,
      dm = mieEn(alto) * dt * MIE_EXTINCION,
      doz = ozonoEn(alto) * dt;
    a += dr * RAYLEIGH[0] + dm + doz * OZONO[0];
    b += dr * RAYLEIGH[1] + dm + doz * OZONO[1];
    c += dr * RAYLEIGH[2] + dm + doz * OZONO[2];
  }
  out[k] = Math.exp(-a);
  out[k + 1] = Math.exp(-b);
  out[k + 2] = Math.exp(-c);
}
function tablaDeTransmitancia(): Float32Array {
  if (tablaT) return tablaT;
  const t = new Float32Array(T_ALTO * T_MU * 3);
  for (let j = 0; j < T_ALTO; j++) {
    const h = (j / (T_ALTO - 1)) ** 2 * (TOPE - SUELO),
      mh = horizonteEn(h);
    for (let i = 0; i < T_MU; i++) {
      // desde el horizonte hasta el cenit, con más detalle cerca del horizonte
      const u = i / (T_MU - 1);
      calcularT(h, mh + (1 - mh) * u * u, t, (j * T_MU + i) * 3);
    }
  }
  return (tablaT = t);
}
/**
 * Parte de la luz del sol que llega a la altura `h` (km) cuando está a un coseno `mu` del cenit. Al ponerse se apaga de a poco: el sol no
 * es un punto.
 */
export function transmitancia(h: number, mu: number, out: Rgb = [0, 0, 0]): Rgb {
  const t = tablaDeTransmitancia(),
    alto = Math.min(Math.max(h, 0), TOPE - SUELO),
    mh = horizonteEn(alto),
    // medio grado de disco, ablandado por la refracción
    visible = Math.min(1, Math.max(0, (mu - mh + 0.006) / 0.012)),
    x = Math.sqrt(Math.min(1, Math.max(0, (mu - mh) / (1 - mh)))) * (T_MU - 1),
    y = Math.sqrt(alto / (TOPE - SUELO)) * (T_ALTO - 1),
    i = Math.min(T_MU - 2, Math.floor(x)),
    j = Math.min(T_ALTO - 2, Math.floor(y)),
    fx = x - i,
    fy = y - j,
    p = (j * T_MU + i) * 3,
    q = p + T_MU * 3;
  for (let c = 0; c < 3; c++)
    out[c] =
      visible *
      ((t[p + c]! * (1 - fx) + t[p + 3 + c]! * fx) * (1 - fy) +
        (t[q + c]! * (1 - fx) + t[q + 3 + c]! * fx) * fy);
  return out;
}

/* ------------------------------------------------------------------ dispersión múltiple */

const M_ALTO = 10,
  M_MU = 24;
let tablaM: Float32Array | null = null;
function tablaMultiple(): Float32Array {
  if (tablaM) return tablaM;
  const t = new Float32Array(M_ALTO * M_MU * 3),
    T: Rgb = [0, 0, 0],
    DIRS = 24,
    PASOS = 14;
  for (let j = 0; j < M_ALTO; j++)
    for (let i = 0; i < M_MU; i++) {
      const h = 0.01 + (j / (M_ALTO - 1)) ** 2 * (TOPE - SUELO - 0.02),
        mus = -0.35 + (1.35 * i) / (M_MU - 1),
        r0 = SUELO + h,
        L: Rgb = [0, 0, 0],
        F: Rgb = [0, 0, 0];
      for (let d = 0; d < DIRS; d++) {
        // direcciones repartidas en la esfera (espiral de Fibonacci)
        const mu = 1 - (2 * (d + 0.5)) / DIRS,
          az = d * 2.399963,
          // coseno entre la dirección y el sol sobre la vertical de cada paso
          sen = Math.sqrt(Math.max(0, 1 - mu * mu)),
          senS = Math.sqrt(Math.max(0, 1 - mus * mus)),
          cosVS = mu * mus + sen * senS * Math.cos(az),
          suelo = tocaElSuelo(r0, mu),
          largo = suelo ? hasta(r0, mu, SUELO) : hasta(r0, mu, TOPE),
          tr: Rgb = [1, 1, 1];
        for (let k = 0; k < PASOS; k++) {
          const u0 = k / PASOS,
            u1 = (k + 1) / PASOS,
            t0 = largo * u0 * u0,
            t1 = largo * u1 * u1,
            s = (t0 + t1) / 2,
            dt = t1 - t0,
            r = Math.sqrt(r0 * r0 + s * s + 2 * r0 * s * mu),
            alto = Math.max(0, r - SUELO),
            musL = (r0 * mus + s * cosVS) / r,
            dr = rayleighEn(alto),
            dm = mieEn(alto),
            doz = ozonoEn(alto);
          transmitancia(alto, musL, T);
          for (let c = 0; c < 3; c++) {
            const disp = dr * RAYLEIGH[c]! + dm * MIE,
              ext = dr * RAYLEIGH[c]! + dm * MIE_EXTINCION + doz * OZONO[c]!,
              paso = Math.exp(-ext * dt),
              integral = ext > 1e-9 ? (1 - paso) / ext : dt;
            L[c] = L[c]! + tr[c]! * disp * T[c]! * integral * (1 / (4 * PI));
            F[c] = F[c]! + tr[c]! * disp * integral;
            tr[c] = tr[c]! * paso;
          }
        }
        if (suelo) {
          const r = SUELO,
            musL = (r0 * mus + largo * cosVS) / r;
          transmitancia(0, musL, T);
          for (let c = 0; c < 3; c++)
            L[c] = L[c]! + (tr[c]! * T[c]! * Math.max(0, musL) * ALBEDO_DEL_SUELO) / PI;
        }
      }
      for (let c = 0; c < 3; c++) {
        // promedio sobre la esfera, y la suma de todos los rebotes como una serie geométrica
        const l = L[c]! / DIRS,
          f = Math.min(0.98, F[c]! / DIRS);
        t[(j * M_MU + i) * 3 + c] = l / (1 - f);
      }
    }
  return (tablaM = t);
}
function multiple(h: number, mus: number, out: Rgb): Rgb {
  const t = tablaMultiple(),
    x = Math.min(1, Math.max(0, (mus + 0.35) / 1.35)) * (M_MU - 1),
    y = Math.sqrt(Math.min(1, Math.max(0, h / (TOPE - SUELO)))) * (M_ALTO - 1),
    i = Math.min(M_MU - 2, Math.floor(x)),
    j = Math.min(M_ALTO - 2, Math.floor(y)),
    fx = x - i,
    fy = y - j,
    p = (j * M_MU + i) * 3,
    q = p + M_MU * 3;
  for (let c = 0; c < 3; c++)
    out[c] =
      (t[p + c]! * (1 - fx) + t[p + 3 + c]! * fx) * (1 - fy) +
      (t[q + c]! * (1 - fx) + t[q + 3 + c]! * fx) * fy;
  return out;
}

/* ------------------------------------------------------------------ el cielo visto desde el suelo */

/** Tamaño de la tabla del cielo: azimut respecto del sol (de 0 a 180°) y altura (del horizonte al cenit). */
export const CIELO_AZ = 32,
  CIELO_ALT = 40;
const OJO = 0.05;
/** Fase de Rayleigh y de Mie (Cornette-Shanks): cuánta luz sale en cada ángulo respecto del sol. */
export const faseRayleigh = (c: number) => (3 / (16 * PI)) * (1 + c * c);
export const faseMie = (c: number, g = MIE_G) =>
  ((3 / (8 * PI)) * ((1 - g * g) * (1 + c * c))) / ((2 + g * g) * (1 + g * g - 2 * g * c) ** 1.5);

/**
 * Tabla del cielo para el sol a un coseno `sol` del cenit (su altura sobre el horizonte, como `y` de la dirección). Dos capas de
 * `CIELO_AZ × CIELO_ALT` ternas: primero el aire (Rayleigh, con su fase, y la dispersión múltiple) y después el polvo sin su fase, que es
 * muy angosta alrededor del sol y se aplica al dibujar.
 */
export type Cielo = { sol: number; aire: Float32Array; polvo: Float32Array };
const PASOS_DEL_CIELO = 28;
export function calcularCielo(sol: number): Cielo {
  const aire = new Float32Array(CIELO_AZ * CIELO_ALT * 3),
    polvo = new Float32Array(CIELO_AZ * CIELO_ALT * 3),
    r0 = SUELO + OJO,
    mus = Math.min(1, Math.max(-1, sol)),
    senS = Math.sqrt(Math.max(0, 1 - mus * mus)),
    T: Rgb = [0, 0, 0],
    M: Rgb = [0, 0, 0];
  for (let j = 0; j < CIELO_ALT; j++) {
    // con más detalle hacia el horizonte; nunca por debajo
    const v = j / (CIELO_ALT - 1),
      mu = Math.sin((v * v * PI) / 2 + 0.0004),
      sen = Math.sqrt(Math.max(0, 1 - mu * mu)),
      largo = hasta(r0, mu, TOPE);
    for (let i = 0; i < CIELO_AZ; i++) {
      const cosVS = mu * mus + sen * senS * Math.cos((i / (CIELO_AZ - 1)) * PI),
        fase = faseRayleigh(cosVS),
        k = (j * CIELO_AZ + i) * 3;
      let tr0 = 1,
        tr1 = 1,
        tr2 = 1;
      for (let n = 0; n < PASOS_DEL_CIELO; n++) {
        const u0 = n / PASOS_DEL_CIELO,
          u1 = (n + 1) / PASOS_DEL_CIELO,
          t0 = largo * u0 * u0,
          t1 = largo * u1 * u1,
          s = (t0 + t1) / 2,
          dt = t1 - t0,
          r = Math.sqrt(r0 * r0 + s * s + 2 * r0 * s * mu),
          alto = Math.max(0, r - SUELO),
          musL = (r0 * mus + s * cosVS) / r,
          dr = rayleighEn(alto),
          dm = mieEn(alto),
          doz = ozonoEn(alto);
        transmitancia(alto, musL, T);
        multiple(alto, musL, M);
        for (let c = 0; c < 3; c++) {
          const tr = c === 0 ? tr0 : c === 1 ? tr1 : tr2,
            ray = dr * RAYLEIGH[c]!,
            ext = ray + dm * MIE_EXTINCION + doz * OZONO[c]!,
            paso = Math.exp(-ext * dt),
            integral = ext > 1e-9 ? (tr * (1 - paso)) / ext : tr * dt;
          aire[k + c] = aire[k + c]! + integral * (ray * T[c]! * fase + (ray + dm * MIE) * M[c]!);
          polvo[k + c] = polvo[k + c]! + integral * dm * MIE * T[c]!;
          if (c === 0) tr0 *= paso;
          else if (c === 1) tr1 *= paso;
          else tr2 *= paso;
        }
      }
    }
  }
  return { sol: mus, aire, polvo };
}

/** Luz que llega desde la dirección `d` (unitaria; `y` hacia arriba), con el sol en la dirección `s`. Bajo el horizonte, la del horizonte. */
export function cieloHacia(cielo: Cielo, d: Rgb, s: Rgb, out: Rgb = [0, 0, 0]): Rgb {
  const y = Math.max(d[1], 0),
    hd = Math.hypot(d[0], d[2]) || 1e-6,
    hs = Math.hypot(s[0], s[2]) || 1e-6,
    az = Math.acos(Math.min(1, Math.max(-1, (d[0] * s[0] + d[2] * s[2]) / (hd * hs)))),
    u = (az / PI) * (CIELO_AZ - 1),
    v = Math.sqrt(Math.asin(Math.min(1, y)) / (PI / 2)) * (CIELO_ALT - 1),
    i = Math.min(CIELO_AZ - 2, Math.floor(u)),
    j = Math.min(CIELO_ALT - 2, Math.floor(v)),
    fu = u - i,
    fv = v - j,
    p = (j * CIELO_AZ + i) * 3,
    q = p + CIELO_AZ * 3,
    cosVS = Math.min(1, Math.max(-1, d[0] * s[0] + y * s[1] + d[2] * s[2])),
    fase = faseMie(cosVS),
    lee = (t: Float32Array, c: number) =>
      (t[p + c]! * (1 - fu) + t[p + 3 + c]! * fu) * (1 - fv) +
      (t[q + c]! * (1 - fu) + t[q + 3 + c]! * fu) * fv;
  for (let c = 0; c < 3; c++) out[c] = lee(cielo.aire, c) + lee(cielo.polvo, c) * fase;
  return out;
}

/** Luz del cielo sobre una superficie horizontal (sin el sol). */
export function luzDelCieloAbierto(cielo: Cielo): Rgb {
  const E: Rgb = [0, 0, 0],
    c: Rgb = [0, 0, 0],
    s: Rgb = [Math.sqrt(Math.max(0, 1 - cielo.sol * cielo.sol)), cielo.sol, 0],
    NV = 16,
    NU = 24;
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++) {
      // reparto parejo en coseno: cada dirección pesa lo mismo
      const y = Math.sqrt((j + 0.5) / NV),
        h = Math.sqrt(1 - y * y),
        a = ((i + 0.5) / NU) * 2 * PI;
      cieloHacia(cielo, [h * Math.cos(a), y, h * Math.sin(a)], s, c);
      E[0] += c[0];
      E[1] += c[1];
      E[2] += c[2];
    }
  return E.map((v) => (v * PI) / (NV * NU)) as Rgb;
}

/**
 * Aparejo del parrillero: cómo se arma, ladrillo por ladrillo, el volumen que define `parrilleroLayout`. Es una función pura
 * (sin three.js); el visor solo dibuja las piezas que salen de acá.
 *
 * Coordenadas propias (u, y, v), en metros: `u` corre a lo largo de los 3,00 m desde la punta de la mesada, `y` es la altura
 * sobre el nivel donde se para quien cocina y `v` va del fondo (0) a la boca (0,90).
 *
 * El módulo del ladrillo sale de las medidas del parrillero y no al revés: con ladrillos de 19 × 10 cm y juntas de 1 cm entran
 * 7 y medio en el frente (1,50), 4 y medio en la profundidad (0,90) y 3 en la chimenea (0,60). Así la traba cae siempre a
 * medio ladrillo, las esquinas alternan soga y punta en cada hilada y las hiladas de la chimenea siguen las del cuerpo.
 */
import { PARRILLERO_DIMS as D } from "./parrillero";
import { MURO_FONDO } from "./parrilleroGeometry";

/** Punto o dirección en (u, y, v). */
export type V3 = [number, number, number];
/** Cara de ladrillo que se ve: larga, corta o de apoyo; `tejuela` es la pieza refractaria del hogar. */
export type Familia = "soga" | "punta" | "tabla" | "tejuela";

/** Una cara de ladrillo a la vista: un polígono convexo en un plano. La junta es el espacio que queda entre piezas. */
export type Pieza = {
  /** Origen del plano y sus ejes: `e1` a lo largo, `e2` hacia arriba, `n` hacia afuera (e1 × e2 = n). */
  o: V3;
  e1: V3;
  e2: V3;
  n: V3;
  /** Contorno en (e1, e2), antihorario visto de afuera. */
  pts: [number, number][];
  /** Lado i (de pts[i] a pts[i + 1]): true si es una arista viva del cuerpo (el ladrillo dobla la esquina). */
  esquina: boolean[];
  familia: Familia;
  /** El largo del ladrillo va a lo largo de `e2` (hilada parada del dintel). */
  parado?: boolean;
  /** Identifica al ladrillo: las dos caras de un ladrillo de esquina comparten semilla, así comparten tono. */
  semilla: number;
};

export const LADRILLO = { largo: 0.19, ancho: 0.1, junta: 0.01, modulo: 0.2 } as const;
export const TEJUELA = { largo: 0.212, alto: 0.1117, junta: 0.005 } as const;
/** Hundido de la junta respecto de la cara del ladrillo. */
export const JUNTA_HUNDIDA = 0.004;
/** Espesor del frente sobre la boca: detrás sube la cámara de humo. */
export const ESPESOR_FRENTE = 0.1;
/** El remate de la caída: espesor, vuelo hacia adelante y atrás, y vuelo en la punta de abajo. */
export const REMATE = { espesor: 0.045, vuelo: 0.03, goteo: 0.035 } as const;
/** El revestimiento refractario termina apenas antes del plano de la boca: el borde de la boca queda enmarcado. */
export const RETIRO_REFRACTARIO = 0.015;

const U0 = D.muro + D.mesadaLargo, // cara del cuerpo del lado de la mesada
  U1 = D.anchoTotal,
  UC = D.anchoTotal - D.chimeneaSeccion, // cara de la chimenea del lado de la mesada
  V1 = D.profundidad,
  LOSA = D.alturaMesada,
  BOCA_Y = D.alturaMesada + D.pisoHogar + D.bocaAlto,
  HOGAR_U0 = U0 + D.muro,
  HOGAR_U1 = HOGAR_U0 + D.hogarAncho,
  TOPE = D.alturaMesada + D.chimeneaAltura,
  TAPA_Y = TOPE - D.tapaEspesor,
  RESPIRADERO_Y = TAPA_Y - D.respiraderoAlto;

/** Medidas que comparten el aparejo y las piezas lisas (cuerpo revocado, mortero, cámara de humo). */
export const CUERPO = {
  U0,
  U1,
  UC,
  V1,
  LOSA,
  BOCA_Y,
  HOGAR_U0,
  HOGAR_U1,
  RESPIRADERO_Y,
  TAPA_Y,
  TOPE,
  FONDO: MURO_FONDO,
} as const;

/** Hiladas de abajo de la boca y de arriba: enteras en los dos tramos, con una diferencia de décimas de milímetro. */
const HILADAS_BOCA = 11,
  HILADAS_ARRIBA = 25;
/** El dintel es una hilada de ladrillos parados que ocupa el alto de tres hiladas. */
const HILADAS_DINTEL = 3,
  PIEZAS_DINTEL = 22;

export type Hilada = { y0: number; y1: number; k: number };
export function hiladas(): Hilada[] {
  const out: Hilada[] = [],
    h1 = (BOCA_Y - LOSA) / HILADAS_BOCA,
    h2 = (RESPIRADERO_Y - BOCA_Y) / HILADAS_ARRIBA;
  for (let k = 0; k < HILADAS_BOCA + HILADAS_ARRIBA; k++) {
    const y0 = k < HILADAS_BOCA ? LOSA + k * h1 : BOCA_Y + (k - HILADAS_BOCA) * h2;
    out.push({ y0, y1: y0 + (k < HILADAS_BOCA ? h1 : h2), k });
  }
  return out;
}
export const DINTEL_Y1 = BOCA_Y + ((RESPIRADERO_Y - BOCA_Y) / HILADAS_ARRIBA) * HILADAS_DINTEL;

/** Número entero estable a partir de una clave: mismo ladrillo, mismo tono, en cada carga. */
export function semillaDe(...clave: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of clave.join("|")) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h ^= h >>> 15;
  return Math.imul(h, 2246822519) >>> 0;
}

type Tramo = { a: number; b: number; familia: Familia };
/**
 * Una hilada de largo `largo`: arranca con un ladrillo a lo largo en la esquina y termina con la punta del ladrillo del muro
 * vecino. `espejo` la da vuelta: es la hilada siguiente, trabada a medio ladrillo.
 */
export function hiladaTrabada(largo: number, espejo: boolean): Tramo[] {
  const { largo: L, ancho: W, modulo: M } = LADRILLO,
    n = Math.round((largo - W) / M),
    out: Tramo[] = [];
  for (let i = 0; i < n; i++) out.push({ a: i * M, b: i * M + L, familia: "soga" });
  out.push({ a: largo - W, b: largo, familia: "punta" });
  return espejo
    ? out.map((t) => ({ a: largo - t.b, b: largo - t.a, familia: t.familia })).reverse()
    : out;
}

/** Recorta un polígono convexo con el semiplano a·x + b·y ≤ c. */
export function recortar(
  pts: [number, number][],
  a: number,
  b: number,
  c: number,
): [number, number][] {
  const out: [number, number][] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length] ?? p,
      dp = a * p[0] + b * p[1] - c,
      dq = a * q[0] + b * q[1] - c;
    if (dp <= 1e-9) out.push(p);
    if ((dp < -1e-9 && dq > 1e-9) || (dp > 1e-9 && dq < -1e-9)) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  });
  return out;
}
export function areaDe(pts: [number, number][]): number {
  let s = 0;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length] ?? p;
    s += p[0] * q[1] - q[0] * p[1];
  });
  return s / 2;
}

/** Recta de la caída de la campana en (u, y), corrida `d` hacia adentro del cuerpo: a·u + b·y ≤ c es el lado del cuerpo. */
export function caida(d = 0): { a: number; b: number; c: number } {
  const du = UC - U0,
    dy = D.campanaAltoChimenea - D.campanaAltoBorde,
    l = Math.hypot(du, dy),
    a = -dy / l,
    b = du / l;
  return { a, b, c: a * U0 + b * D.campanaAltoBorde - d };
}
/** Altura del cuerpo sobre `u`: la caída hasta la chimenea y, de ahí, los respiraderos. */
export function altoCuerpo(u: number): number {
  if (u >= UC) return RESPIRADERO_Y;
  return D.campanaAltoBorde + ((u - U0) / (UC - U0)) * (D.campanaAltoChimenea - D.campanaAltoBorde);
}

const J = LADRILLO.junta / 2;
/** Un muro: de la distancia `s` a lo largo (desde su primera esquina) a un punto en el espacio. */
type Muro = {
  id: string;
  largo: number;
  /** Punto de s = 0 y sentido en que crece. */
  o: V3;
  dir: V3;
  n: V3;
  /** Hilada par: arranca con soga en s = 0; la impar es su espejo. Las esquinas 0 y `largo` llevan estos nombres. */
  esquinas: [string, string];
};
const MUROS: Record<"frente" | "derecha" | "fondo" | "izquierda" | "chimenea", Muro> = {
  frente: {
    id: "frente",
    largo: U1 - U0,
    o: [U0, 0, V1],
    dir: [1, 0, 0],
    n: [0, 0, 1],
    esquinas: ["fi", "fd"],
  },
  derecha: {
    id: "derecha",
    largo: V1,
    o: [U1, 0, V1],
    dir: [0, 0, -1],
    n: [1, 0, 0],
    esquinas: ["fd", "bd"],
  },
  fondo: {
    id: "fondo",
    largo: U1 - U0,
    o: [U1, 0, 0],
    dir: [-1, 0, 0],
    n: [0, 0, -1],
    esquinas: ["bd", "bi"],
  },
  izquierda: {
    id: "izquierda",
    largo: V1,
    o: [U0, 0, 0],
    dir: [0, 0, 1],
    n: [-1, 0, 0],
    esquinas: ["bi", "fi"],
  },
  // La cara de la chimenea que mira a la mesada nace de la campana: su aparejo es el del costado derecho.
  chimenea: {
    id: "chimenea",
    largo: V1,
    o: [UC, 0, V1],
    dir: [0, 0, -1],
    n: [-1, 0, 0],
    esquinas: ["cf", "cb"],
  },
};

const suma = (o: V3, d: V3, s: number): V3 => [o[0] + d[0] * s, o[1] + d[1] * s, o[2] + d[2] * s];

/**
 * Pieza sobre un muro. `vivas` son las distancias `s` donde el cuerpo dobla (esquinas): el lado del polígono que cae sobre una
 * de ellas es arista viva.
 */
function piezaMuro(
  m: Muro,
  pts: [number, number][],
  familia: Familia,
  semilla: number,
  vivas: number[],
  parado = false,
): Pieza {
  // e1 × e2 = n con e2 = +y: si el muro corre al revés, se mide desde la otra punta.
  const cruz: V3 = [-m.dir[2], 0, m.dir[0]], // dir × y en el orden (u, y, v)
    derecho = cruz[0] * m.n[0] + cruz[2] * m.n[2] > 0,
    e1: V3 = derecho ? m.dir : [-m.dir[0], 0, -m.dir[2]],
    o = derecho ? m.o : suma(m.o, m.dir, m.largo),
    q = derecho ? pts : pts.map(([s, y]) => [m.largo - s, y] as [number, number]).reverse();
  const viva = vivas.map((s) => (derecho ? s : m.largo - s));
  return {
    o,
    e1,
    e2: [0, 1, 0],
    n: m.n,
    pts: q,
    esquina: q.map((p, i) => {
      const r = q[(i + 1) % q.length] ?? p;
      return viva.some((s) => Math.abs(p[0] - s) < 1e-6 && Math.abs(r[0] - s) < 1e-6);
    }),
    familia,
    semilla,
    ...(parado ? { parado } : {}),
  };
}

const rect = (a: number, b: number, y0: number, y1: number): [number, number][] => [
  [a, y0],
  [b, y0],
  [b, y1],
  [a, y1],
];

/** Ladrillo a la vista del cuerpo, la campana y la chimenea. */
export function ladrillosVistos(): Pieza[] {
  const out: Pieza[] = [],
    talud = caida(J),
    jamba = LADRILLO.ancho; // lo que se ve de la jamba; el resto es el canto del refractario
  for (const { y0, y1, k } of hiladas()) {
    const espejo = k % 2 === 1,
      ya = y0 + J,
      yb = y1 - J,
      enDintel = k >= HILADAS_BOCA && k < HILADAS_BOCA + HILADAS_DINTEL,
      enBoca = k < HILADAS_BOCA;
    const poner = (
      m: Muro,
      limites: [number, number],
      vivas: number[],
      corte?: (p: [number, number][]) => [number, number][],
    ) => {
      const tramos = hiladaTrabada(m.largo, espejo);
      tramos.forEach((t, i) => {
        const a = Math.max(t.a, limites[0]),
          b = Math.min(t.b, limites[1]);
        // Un ladrillo cortado que deja menos de 3 cm no se coloca: el vecino llega hasta ahí.
        if (b - a < 0.03) return;
        let pts = rect(a, b, ya, yb);
        if (corte) pts = corte(pts);
        if (pts.length < 3 || areaDe(pts) < 0.0011) return;
        const enEsquina = vivas.find((s) => Math.abs(a - s) < 1e-6 || Math.abs(b - s) < 1e-6),
          nombre = enEsquina === undefined ? `${m.id}${i}` : nombreEsquina(m, enEsquina);
        out.push(piezaMuro(m, pts, b - a > 0.105 ? "soga" : "punta", semillaDe(k, nombre), vivas));
      });
    };
    // Frente: a los costados de la boca, solo las jambas; en el dintel, ladrillos parados; arriba, hasta la caída.
    const f = MUROS.frente;
    if (enBoca) {
      poner(f, [0, jamba], [0]);
      poner(f, [f.largo - jamba, f.largo], [f.largo]);
    } else if (!enDintel) {
      const uIzq = uCaida(y0),
        chimenea = uIzq >= UC - 1e-6;
      // En la chimenea el lado es vertical: ya no hay caída que recorte.
      poner(f, [uIzq - U0, f.largo], chimenea ? [UC - U0, f.largo] : [0, f.largo], (p) =>
        chimenea ? p : recortar(p, talud.a, talud.b, talud.c - talud.a * U0),
      );
    }
    // Costado del extremo: entero; a la altura del dintel deja lugar al canto del ladrillo parado de la esquina.
    const d = MUROS.derecha,
      libre = LADRILLO.ancho + LADRILLO.junta;
    poner(d, [enDintel ? libre : 0, d.largo], [0, d.largo]);
    // Fondo: s crece desde el extremo hacia la mesada.
    const b = MUROS.fondo;
    {
      const uIzq = uCaida(y0),
        chimenea = uIzq >= UC - 1e-6;
      poner(b, [0, U1 - uIzq], chimenea ? [0, U1 - UC] : [0, b.largo], (p) =>
        chimenea ? p : recortar(p, -talud.a, talud.b, talud.c - talud.a * U1),
      );
    }
    // Costado de la mesada: del nivel de la losa a la punta baja de la caída.
    const i = MUROS.izquierda;
    if (y1 <= D.campanaAltoBorde + 1e-6)
      poner(i, [0, enDintel ? i.largo - libre : i.largo], [0, i.largo]);
    // Chimenea hacia la mesada.
    if (y0 >= D.campanaAltoChimenea - 1e-6) poner(MUROS.chimenea, [0, V1], [0, V1]);
  }
  // Dintel: hilada parada de punta a punta del frente, apoyada en las jambas.
  const paso = MUROS.frente.largo / PIEZAS_DINTEL,
    ya = BOCA_Y + J,
    yb = DINTEL_Y1 - J;
  for (let i = 0; i < PIEZAS_DINTEL; i++) {
    const a = i === 0 ? 0 : i * paso + J,
      b = i === PIEZAS_DINTEL - 1 ? MUROS.frente.largo : (i + 1) * paso - J,
      nombre = i === 0 ? "fi" : i === PIEZAS_DINTEL - 1 ? "fd" : `p${i}`;
    out.push(
      piezaMuro(
        MUROS.frente,
        rect(a, b, ya, yb),
        "soga",
        semillaDe("dintel", nombre),
        [0, MUROS.frente.largo],
        true,
      ),
    );
  }
  // Cantos del dintel en los dos costados.
  out.push(
    piezaMuro(
      MUROS.derecha,
      rect(0, LADRILLO.ancho, ya, yb),
      "tabla",
      semillaDe("dintel", "fd"),
      [0],
      true,
    ),
  );
  out.push(
    piezaMuro(
      MUROS.izquierda,
      rect(V1 - LADRILLO.ancho, V1, ya, yb),
      "tabla",
      semillaDe("dintel", "fi"),
      [V1],
      true,
    ),
  );
  return out;
}

/** u de la caída a la altura `y` (la cara del cuerpo del lado de la mesada). */
export function uCaida(y: number): number {
  const t = (y - D.campanaAltoBorde) / (D.campanaAltoChimenea - D.campanaAltoBorde);
  return U0 + Math.min(1, Math.max(0, t)) * (UC - U0);
}
function nombreEsquina(m: Muro, s: number): string {
  if (Math.abs(s) < 1e-6) return m.esquinas[0];
  if (Math.abs(s - m.largo) < 1e-6) return m.esquinas[1];
  // La arista de la chimenea vista desde el frente o desde el fondo.
  return m.id === "frente" ? "cf" : "cb";
}

/** Un ladrillo entero (se ven varias caras): centro, ejes y medidas a lo largo de cada eje. `e2` es la normal de la cara de apoyo. */
export type Bloque = { c: V3; e1: V3; e2: V3; e3: V3; medidas: V3; semilla: number };

/** Las seis caras de un bloque, como piezas con todas sus aristas vivas. */
export function carasBloque(b: Bloque): Pieza[] {
  const [l, h, w] = b.medidas,
    neg = (v: V3): V3 => [-v[0], -v[1], -v[2]],
    cara = (n: V3, dn: number, e1: V3, l1: number, e2: V3, l2: number, familia: Familia): Pieza => {
      const c = suma(b.c, n, dn),
        o = suma(suma(c, e1, -l1 / 2), e2, -l2 / 2);
      return {
        o,
        e1,
        e2,
        n,
        pts: rect(0, l1, 0, l2),
        esquina: [true, true, true, true],
        familia,
        semilla: b.semilla,
      };
    };
  return [
    cara(b.e2, h / 2, neg(b.e1), l, b.e3, w, "tabla"),
    cara(neg(b.e2), h / 2, b.e1, l, b.e3, w, "tabla"),
    cara(b.e3, w / 2, b.e1, l, b.e2, h, "soga"),
    cara(neg(b.e3), w / 2, neg(b.e1), l, b.e2, h, "soga"),
    cara(b.e1, l / 2, neg(b.e3), w, b.e2, h, "punta"),
    cara(neg(b.e1), l / 2, b.e3, w, b.e2, h, "punta"),
  ];
}

/** Remate de la caída en ladrillo: filas de ladrillos de plano, trabadas, que vuelan sobre el frente, el fondo y la punta. */
export function remateLadrillo(): Bloque[] {
  const out: Bloque[] = [],
    du = UC - U0,
    dy = D.campanaAltoChimenea - D.campanaAltoBorde,
    l = Math.hypot(du, dy),
    t: V3 = [du / l, dy / l, 0], // cuesta arriba
    n: V3 = [-dy / l, du / l, 0],
    ancho = V1 + 2 * REMATE.vuelo,
    largo = l + REMATE.goteo,
    filas = 11,
    paso = largo / filas,
    junta = 0.008,
    modulo = ancho / 5,
    base: V3 = [U0 - t[0] * REMATE.goteo, D.campanaAltoBorde - t[1] * REMATE.goteo, 0];
  for (let i = 0; i < filas; i++) {
    const cortes = i % 2 === 0 ? [0, 1, 2, 3, 4, 5] : [0, 0.5, 1.5, 2.5, 3.5, 4.5, 5];
    for (let j = 0; j + 1 < cortes.length; j++) {
      const a = (cortes[j] ?? 0) * modulo + (j === 0 ? 0 : junta / 2),
        b = (cortes[j + 1] ?? 0) * modulo - (j + 2 === cortes.length ? 0 : junta / 2),
        // La fila de arriba se mete un poco en la chimenea: no queda una cuña abierta contra la pared vertical.
        fin = i === filas - 1 ? 0.03 : -junta / 2,
        s0 = i * paso + (i === 0 ? 0 : junta / 2),
        s1 = (i + 1) * paso + fin,
        c = suma(suma(base, t, (s0 + s1) / 2), n, REMATE.espesor / 2);
      out.push({
        c: [c[0], c[1], -REMATE.vuelo + (a + b) / 2],
        // Largo a lo ancho del parrillero; la cara de apoyo mira hacia arriba de la caída.
        e1: [0, 0, 1],
        e2: n,
        e3: t,
        medidas: [b - a, REMATE.espesor, s1 - s0],
        semilla: semillaDe("remate", i, j),
      });
    }
  }
  return out;
}

/** Los cuatro pilares de la chimenea, bajo la tapa: dos hiladas de dos ladrillos, cruzadas. */
export function pilares(): Bloque[] {
  const out: Bloque[] = [],
    p = D.respiraderoPilar,
    h = D.respiraderoAlto / 2,
    j = 0.008;
  [UC, U1 - p].forEach((u, a) =>
    [0, V1 - p].forEach((v, b) => {
      for (let k = 0; k < 2; k++)
        for (let m = 0; m < 2; m++) {
          const w = (p - j) / 2,
            d = w / 2 + m * (w + j),
            alto = h - j,
            y = RESPIRADERO_Y + k * h + j / 2 + alto / 2;
          out.push(
            k === 0
              ? {
                  c: [u + p / 2, y, v + d],
                  e1: [1, 0, 0],
                  e2: [0, 1, 0],
                  e3: [0, 0, 1],
                  medidas: [p, alto, w],
                  semilla: semillaDe("pilar", a, b, k, m),
                }
              : {
                  c: [u + d, y, v + p / 2],
                  e1: [0, 0, 1],
                  e2: [0, 1, 0],
                  e3: [-1, 0, 0],
                  medidas: [p, alto, w],
                  semilla: semillaDe("pilar", a, b, k, m),
                },
          );
        }
    }),
  );
  return out;
}

/** Un paño de tejuelas refractarias trabadas de `largo` × `alto`, con `filas` hiladas y `modulo` de paso a lo largo. */
function panio(
  o: V3,
  e1: V3,
  e2: V3,
  n: V3,
  largo: number,
  alto: number,
  filas: number,
  modulo: number,
  id: string,
): Pieza[] {
  const out: Pieza[] = [],
    j = TEJUELA.junta / 2,
    paso = alto / filas;
  for (let r = 0; r < filas; r++) {
    const corrida = r % 2 === 0 ? 0 : modulo / 2;
    for (let i = 0, s = -corrida; s < largo - 1e-6; i++, s += modulo) {
      const a = Math.max(0, s) + (s <= 1e-6 ? 0 : j),
        b = Math.min(largo, s + modulo) - (s + modulo >= largo - 1e-6 ? 0 : j);
      if (b - a < 0.02) continue;
      out.push({
        o,
        e1,
        e2,
        n,
        pts: rect(a, b, r * paso + j, (r + 1) * paso - j),
        esquina: [false, false, false, false],
        familia: "tejuela",
        semilla: semillaDe(id, r, i),
      });
    }
  }
  return out;
}

/** Hiladas del refractario del fondo que siguen por encima de la boca, dentro de la campana. */
export const HILADAS_FONDO_CAMPANA = 2;

/** Revestimiento refractario del hogar: piso, fondo (sigue un poco dentro de la campana), costados y sus cantos en la boca. */
export function refractarioVisto(): Pieza[] {
  const y0 = LOSA + D.pisoHogar,
    v0 = MURO_FONDO + D.refractario,
    v1 = V1 - RETIRO_REFRACTARIO,
    prof = v1 - v0,
    alto = D.bocaAlto,
    filas = 6,
    paso = alto / filas,
    j = TEJUELA.junta / 2,
    altoFondo = alto + HILADAS_FONDO_CAMPANA * paso;
  const out = [
    ...panio(
      [HOGAR_U0, y0, v0],
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
      D.hogarAncho,
      altoFondo,
      filas + HILADAS_FONDO_CAMPANA,
      D.hogarAncho / 5.5,
      "fondo",
    ),
    ...panio(
      [HOGAR_U0, y0, v1],
      [0, 0, -1],
      [0, 1, 0],
      [1, 0, 0],
      prof,
      alto,
      filas,
      prof / 3,
      "izq",
    ),
    ...panio(
      [HOGAR_U1, y0, v0],
      [0, 0, 1],
      [0, 1, 0],
      [-1, 0, 0],
      prof,
      alto,
      filas,
      prof / 3,
      "der",
    ),
    // Piso: el largo de la tejuela va hacia el fondo, así la pala corre a favor de la junta.
    ...panio(
      [HOGAR_U0, y0, v0],
      [0, 0, 1],
      [1, 0, 0],
      [0, 1, 0],
      prof,
      D.hogarAncho,
      10,
      prof / 3,
      "piso",
    ),
  ];
  // Cantos del refractario en el plano de la boca (4 cm de espesor a cada lado) y del piso (3 cm).
  for (let r = 0; r < filas; r++) {
    const a = r * paso + j,
      b = (r + 1) * paso - j,
      canto = (u: number, id: string): Pieza => ({
        o: [u, y0, v1],
        e1: [1, 0, 0],
        e2: [0, 1, 0],
        n: [0, 0, 1],
        pts: rect(0, D.refractario - 0.002, a, b),
        esquina: [false, false, false, false],
        familia: "tejuela",
        semilla: semillaDe(id, r),
      });
    out.push(canto(HOGAR_U0 - D.refractario + 0.002, "cantoI"), canto(HOGAR_U1, "cantoD"));
  }
  for (let i = 0; i < 10; i++) {
    const w = D.hogarAncho / 10;
    out.push({
      o: [HOGAR_U0, LOSA, v1],
      e1: [1, 0, 0],
      e2: [0, 1, 0],
      n: [0, 0, 1],
      pts: rect(i * w + j, (i + 1) * w - j, 0.002, D.pisoHogar),
      esquina: [false, false, true, false],
      familia: "tejuela",
      semilla: semillaDe("cantoP", i),
    });
  }
  return out;
}

/**
 * Cuánto se oscurece un punto del hogar (0 = limpio, 1 = negro). Suma el humo, que crece hacia arriba y hacia el centro del
 * fondo y manda en la cámara, y la penumbra: adentro la luz solo llega por la boca.
 */
export function hollin(u: number, y: number, v: number): number {
  const alto = Math.min(1, Math.max(0, (y - (LOSA + D.pisoHogar)) / D.bocaAlto)),
    arriba = Math.min(1, Math.max(0, (y - BOCA_Y) / 0.35)),
    aUnLado = Math.min(1, Math.abs(u - (HOGAR_U0 + HOGAR_U1) / 2) / (D.hogarAncho / 2)),
    fondo = 1 - Math.min(1, Math.max(0, (v - MURO_FONDO - D.refractario) / D.hogarProfundo)),
    humo =
      0.02 +
      (0.12 + 0.2 * (1 - aUnLado * aUnLado)) * alto * alto * (0.4 + 0.6 * fondo) +
      0.66 * arriba,
    // En los rincones del fondo la penumbra es mayor.
    penumbra = fondo * fondo * (0.2 + 0.1 * aUnLado ** 6);
  return Math.min(1, 1 - (1 - Math.min(1, humo)) * (1 - penumbra));
}

/** Contorno del cuerpo en (u, y) con la boca abierta, corrido `d` hacia adentro (mortero) y hundido `bajo` en la losa. */
export function contornoCuerpo(d: number, bajo: number, jamba: number): [number, number][] {
  const { a, b, c } = caida(d),
    // y de la caída corrida sobre u
    yEn = (u: number) => (c - a * u) / b;
  return [
    [U0 + d, LOSA - bajo],
    [U0 + jamba - d, LOSA - bajo],
    [U0 + jamba - d, BOCA_Y + d],
    [U1 - jamba + d, BOCA_Y + d],
    [U1 - jamba + d, LOSA - bajo],
    [U1 - d, LOSA - bajo],
    [U1 - d, RESPIRADERO_Y],
    [UC + d, RESPIRADERO_Y],
    [UC + d, yEn(UC + d)],
    [U0 + d, yEn(U0 + d)],
  ];
}

/** Contorno (u, y) de la cámara de humo: sube desde la boca, se cierra con la caída y termina en el conducto. */
export function contornoCamara(): [number, number][] {
  const { a, b, c } = caida(0.13),
    yEn = (u: number) => (c - a * u) / b,
    conducto = UC + 0.12,
    techo = D.campanaAltoChimenea + 0.2;
  return [
    [HOGAR_U0, BOCA_Y],
    [HOGAR_U1, BOCA_Y],
    [HOGAR_U1, techo],
    [conducto, techo],
    [conducto, yEn(conducto)],
    [HOGAR_U0, yEn(HOGAR_U0)],
  ];
}

import * as THREE from "three";
import { rng, smoothstep, type EspecieDeCosta } from "@/lib/landscape";
import { ACACIA_PIVOTS, PINE_PIVOTS, TEXTURE_TILE_M, type Pivot } from "./atlas";
import type { TreeDetail, TreeModel, TreeOptions } from "./treeGeometry";
import {
  GeoBuilder,
  UP,
  V,
  card,
  roll,
  rotateAround,
  sideOf,
  tintOf,
  tube,
  type Crown,
} from "./treeParts";

/**
 * Árboles del entorno Punta del Diablo, los que se plantaron para sujetar la arena:
 *
 * - Acacia: matorral bajo y cerrado, de varios troncos, con las hojas casi hasta el suelo.
 * - Pino de médano: tronco torcido y copa ancha y tupida, en capas.
 * - Eucalipto: fuste claro y ramas que suben, con el follaje colgando en racimos.
 *
 * A diferencia de los del bosque, acá se ven sueltos contra el cielo: la copa está hecha de lóbulos bien llenos (cada uno sombreado
 * como un volumen propio), así no se ve a través ni se leen las tarjetas.
 */

type Lobulo = { p: THREE.Vector3; r: THREE.Vector3 };
type Mata = { celda: number; pivote: Pivot };
/** Con qué se viste un lóbulo. Los tamaños son en metros y las cantidades, por lóbulo, en cada nivel de detalle. */
type Follaje = {
  /** Brazadas que salen hacia arriba, matas que lo cierran de frente y ramas que cuelgan. */
  sube: readonly Mata[];
  frente: readonly Mata[];
  cuelga?: readonly Mata[];
  cuantas: readonly [number, number, number];
  lado: readonly [number, number, number];
  /** Hasta dónde baja el follaje por los costados (1 = medio lóbulo, 2 = todo). */
  baja: number;
};
const elegir = <T>(de: readonly T[], azar: () => number) => de[Math.floor(azar() * de.length)] as T;

const DORADO = Math.PI * (3 - Math.sqrt(5));
/** Cubre un lóbulo con hojas. `centro`: eje de la copa (lo que mira hacia adentro no se ve). `luz`: cuánta le llega por su altura. */
function vestir(
  hojas: GeoBuilder,
  { p, r }: Lobulo,
  f: Follaje,
  d: TreeDetail,
  centro: THREE.Vector3,
  luz: number,
  azar: () => number,
) {
  const crown: Crown = { center: p, radii: r },
    n = f.cuantas[d],
    a0 = azar() * 6.28,
    afuera = p.clone().sub(centro).setY(0),
    suelto = afuera.lengthSq() > 1e-4;
  afuera.normalize();
  for (let k = 0; k < n; k++) {
    const yq = 1 - (k / Math.max(1, n - 1)) * f.baja,
      rq = Math.sqrt(Math.max(0, 1 - yq * yq)),
      a = a0 + k * DORADO + (azar() - 0.5) * 0.5,
      q = new THREE.Vector3(Math.cos(a) * rq, yq, Math.sin(a) * rq);
    if (suelto && q.dot(afuera) < -0.5 && yq < 0.35) continue;
    const s = f.lado[d] * (0.78 + azar() * 0.44),
      brillo = luz * (0.9 + azar() * 0.18),
      tono = tintOf(azar, 0.07),
      dado = azar();
    if (yq > 0.15 && dado < 0.62) {
      const { celda, pivote } = elegir(f.sube, azar),
        up = UP.clone()
          .addScaledVector(q, 0.75)
          .add(new THREE.Vector3((azar() - 0.5) * 0.4, 0, (azar() - 0.5) * 0.4))
          .normalize(),
        right = rotateAround(sideOf(up.clone().setY(0).add(q).normalize()), up, azar() * Math.PI);
      right.sub(up.clone().multiplyScalar(right.dot(up))).normalize();
      card(
        hojas,
        crown,
        celda,
        pivote,
        p.clone().add(
          q
            .clone()
            .multiply(r)
            .multiplyScalar(0.34 + azar() * 0.2),
        ),
        right,
        up,
        s,
        s,
        brillo,
        tono,
        0.8,
      );
      continue;
    }
    const en = p.clone().add(
      q
        .clone()
        .multiply(r)
        .multiplyScalar(0.66 + azar() * 0.22),
    );
    if (f.cuelga && dado < 0.8) {
      const { celda, pivote } = elegir(f.cuelga, azar),
        g = azar() * Math.PI,
        up = UP.clone().addScaledVector(q, -0.32).normalize(),
        right = new THREE.Vector3(Math.cos(g), 0, Math.sin(g));
      right.sub(up.clone().multiplyScalar(right.dot(up))).normalize();
      card(
        hojas,
        crown,
        celda,
        pivote,
        en.addScaledVector(UP, s * 0.35),
        right,
        up,
        s,
        s * 1.1,
        brillo,
        tono,
        0.8,
      );
      continue;
    }
    const { celda, pivote } = elegir(f.frente, azar),
      plano = q.clone().setY(0),
      right = rotateAround(
        sideOf(plano.lengthSq() < 1e-4 ? new THREE.Vector3(1, 0, 0) : plano.normalize()),
        q,
        (azar() - 0.5) * 1.6,
      ),
      up = V().crossVectors(q, right).normalize();
    if (up.y < 0) up.negate();
    const [r1, u1] = roll(right, up.lerp(UP, 0.2).normalize(), (azar() - 0.5) * 2.4);
    card(hojas, crown, celda, pivote, en, r1, u1, s, s, brillo, tono, 0.84);
  }
}

/** Rama curva entre dos puntos, que se afina. */
function rama(
  madera: GeoBuilder,
  de: THREE.Vector3,
  a: THREE.Vector3,
  r: number,
  lados: number,
  comba: number,
  tile: number,
) {
  const medio = de.clone().lerp(a, 0.55).addScaledVector(UP, comba);
  tube(
    madera,
    [
      { p: de, r },
      { p: medio, r: r * 0.66 },
      { p: a, r: r * 0.22 },
    ],
    lados,
    tile,
  );
}

/* ------------------------------------------------------------------------------------------------ acacia */

const HOJA_DE_ACACIA: Follaje = {
  sube: [
    { celda: 0, pivote: ACACIA_PIVOTS.sube },
    { celda: 1, pivote: ACACIA_PIVOTS.sube },
  ],
  frente: [{ celda: 2, pivote: ACACIA_PIVOTS.frente }],
  cuantas: [17, 8, 5],
  lado: [1.12, 1.55, 2.1],
  baja: 1.55,
};

function acacia(azar: () => number, H: number, d: TreeDetail): TreeModel {
  const madera = new GeoBuilder(),
    hojas = new GeoBuilder(),
    tile = TEXTURE_TILE_M["corteza-pino"],
    // las hay redondas, con las hojas hasta el suelo, y abiertas, con los troncos a la vista
    abierta = azar() < 0.3 ? 1 : 0,
    R = H * (0.66 + azar() * 0.26 + 0.1 * abierta),
    giro = azar() * 6.28,
    // cada mata está más crecida de un lado
    gordo = azar() * 6.28,
    centro = new THREE.Vector3(0, H * 0.4, 0),
    lobulos: Lobulo[] = [
      {
        p: new THREE.Vector3(R * 0.08, H * 0.66, 0),
        r: new THREE.Vector3(R * 0.52, H * 0.34, R * 0.5),
      },
    ];
  const vuelta = (
    n: number,
    lejos: number,
    alto: [number, number],
    ancho: number,
    sube: number,
  ) => {
    for (let i = 0; i < n; i++) {
      const a = giro + lejos * 9 + (i * Math.PI * 2) / n + (azar() - 0.5) * 0.7,
        k = 1 + 0.2 * Math.cos(a - gordo),
        w = R * ancho * (0.82 + azar() * 0.4) * k;
      lobulos.push({
        p: new THREE.Vector3(
          Math.cos(a) * R * lejos * k,
          H * (alto[0] + (alto[1] - alto[0]) * azar()) * (0.8 + 0.2 * k),
          Math.sin(a) * R * lejos * k,
        ),
        r: new THREE.Vector3(w, H * sube * (0.85 + azar() * 0.3), w),
      });
    }
  };
  vuelta([5, 3, 2][d] as number, 0.44, [0.5, 0.64], 0.4, 0.29);
  if (abierta) vuelta([6, 5, 4][d] as number, 0.76, [0.46, 0.58], 0.34, 0.2);
  else vuelta([8, 6, 5][d] as number, 0.72, [0.2, 0.32], 0.38, 0.3);
  for (const l of lobulos)
    vestir(hojas, l, HOJA_DE_ACACIA, d, centro, 0.84 + 0.24 * smoothstep(0, H * 0.75, l.p.y), azar);
  const troncos = [6, 4, 3][d] as number;
  for (let i = 0; i < troncos; i++) {
    const l = lobulos[(i * 2 + 1) % lobulos.length] as Lobulo,
      a = Math.atan2(l.p.z, l.p.x),
      pie = new THREE.Vector3(Math.cos(a) * H * 0.05, -0.05, Math.sin(a) * H * 0.05);
    rama(
      madera,
      pie,
      l.p,
      H * 0.017 * (0.8 + azar() * 0.5),
      [5, 4, 3][d] as number,
      H * 0.06,
      tile,
    );
  }
  // de lejos los troncos no se distinguen
  return {
    wood: d === 2 ? null : madera.build(),
    leaves: hojas.build(),
    height: H,
    crownRadius: R,
  };
}

/* ------------------------------------------------------------------------------------------------ pino */

const ACICULAS: Follaje = {
  sube: [{ celda: 0, pivote: PINE_PIVOTS[0] as Pivot }],
  frente: [
    { celda: 2, pivote: PINE_PIVOTS[2] as Pivot },
    { celda: 2, pivote: PINE_PIVOTS[2] as Pivot },
    { celda: 1, pivote: [0.5, 0.45] },
  ],
  cuantas: [14, 8, 5],
  lado: [1.3, 1.85, 2.5],
  baja: 1.35,
};

function pinoCosta(azar: () => number, H: number, d: TreeDetail): TreeModel {
  const madera = new GeoBuilder(),
    hojas = new GeoBuilder(),
    tile = TEXTURE_TILE_M["corteza-pino"],
    pie = H * (0.4 + azar() * 0.13),
    R = H * (0.235 + azar() * 0.06),
    r0 = H * 0.0165 * (0.9 + azar() * 0.3),
    tuerce = H * (0.02 + azar() * 0.025),
    fase = azar() * 6.28,
    hacia = azar() * 6.28,
    eje = (y: number) => {
      const t = y / H,
        k = (Math.sin(t * 3.1 + fase) - Math.sin(fase)) * tuerce;
      return new THREE.Vector3(Math.cos(hacia) * k, y, Math.sin(hacia) * k);
    },
    grueso = (y: number) => r0 * (1 - 0.8 * (y / H) ** 0.85) + r0 * 0.5 * Math.exp(-y / (0.03 * H));
  const tramos = [14, 8, 5][d] as number;
  tube(
    madera,
    Array.from({ length: tramos + 1 }, (_, i) => {
      const y = (i / tramos) * H * 0.95;
      return { p: eje(y), r: Math.max(0.02, grueso(y)) };
    }),
    [9, 6, 5][d] as number,
    tile,
  );
  // la copa: muchas matas chatas, en capas anchas abajo que se cierran arriba, sin que ninguna quede justo sobre otra
  const capas = [
      { rel: 0.04, n: [6, 4, 3][d] as number, lejos: 0.76, ancho: 0.34 },
      { rel: 0.3, n: [5, 4, 3][d] as number, lejos: 0.66, ancho: 0.36 },
      { rel: 0.56, n: [4, 3, 2][d] as number, lejos: 0.48, ancho: 0.36 },
      { rel: 0.8, n: [3, 2, 1][d] as number, lejos: 0.24, ancho: 0.34 },
    ],
    gordo = [1, 1.14, 1.3][d] as number,
    punta = eje(H * 0.93),
    lobulos: Lobulo[] = [
      {
        p: punta.add(new THREE.Vector3((azar() - 0.5) * R * 0.3, 0, (azar() - 0.5) * R * 0.3)),
        r: new THREE.Vector3(R * 0.3, R * 0.24, R * 0.3),
      },
    ],
    giro = azar() * 6.28;
  capas.forEach(({ rel, n, lejos, ancho }, i) => {
    for (let j = 0; j < n; j++) {
      // a veces falta una rama: la copa no es un trompo
      if (d < 2 && azar() < 0.12) continue;
      const a = giro + i * 1.7 + (j * Math.PI * 2) / n + (azar() - 0.5) * 0.9,
        y = pie + (H * 0.9 - pie) * (rel + (azar() - 0.5) * 0.2),
        k = R * lejos * (0.62 + azar() * 0.7),
        w = R * ancho * (0.74 + azar() * 0.6) * gordo,
        p = eje(y).add(new THREE.Vector3(Math.cos(a) * k, 0, Math.sin(a) * k));
      lobulos.push({ p, r: new THREE.Vector3(w, w * (0.44 + azar() * 0.16), w) });
      const y0 = Math.max(pie * 0.86, y - k * 0.42 - w * 0.3);
      rama(
        madera,
        eje(y0),
        p.clone().addScaledVector(UP, -w * 0.16),
        grueso(y0) * 0.4,
        [5, 4, 3][d] as number,
        -k * 0.08,
        tile,
      );
    }
  });
  for (const l of lobulos)
    vestir(hojas, l, ACICULAS, d, eje(l.p.y), 0.84 + 0.26 * smoothstep(pie, H * 0.85, l.p.y), azar);
  // ramas secas en el tronco, debajo de la copa
  if (d === 0)
    for (let i = 0; i < 5; i++) {
      const y = pie * (0.55 + 0.42 * azar()),
        a = azar() * 6.28,
        k = R * (0.16 + azar() * 0.3),
        de = eje(y);
      rama(
        madera,
        de,
        de
          .clone()
          .add(new THREE.Vector3(Math.cos(a) * k, k * (azar() * 0.5 - 0.1), Math.sin(a) * k)),
        grueso(y) * 0.2,
        3,
        0,
        tile,
      );
    }
  return { wood: madera.build(), leaves: hojas.build(), height: H, crownRadius: R * 1.1 };
}

/* ------------------------------------------------------------------------------------------------ eucalipto */

const HOJA_DE_EUCALIPTO: Follaje = {
  sube: [{ celda: 3, pivote: ACACIA_PIVOTS.frente }],
  frente: [{ celda: 3, pivote: ACACIA_PIVOTS.frente }],
  cuelga: [{ celda: 3, pivote: ACACIA_PIVOTS.cuelga }],
  cuantas: [20, 10, 6],
  lado: [1.75, 2.45, 3.4],
  baja: 1.7,
};

function eucaliptoCosta(azar: () => number, H: number, d: TreeDetail): TreeModel {
  const madera = new GeoBuilder(),
    hojas = new GeoBuilder(),
    tile = TEXTURE_TILE_M["corteza-eucalipto"],
    pie = H * (0.3 + azar() * 0.1),
    R = H * (0.16 + azar() * 0.04),
    r0 = H * 0.0125 * (0.9 + azar() * 0.3),
    hacia = azar() * 6.28,
    eje = (y: number) => {
      const k = Math.sin((y / H) * 2.4) * H * 0.012;
      return new THREE.Vector3(Math.cos(hacia) * k, y, Math.sin(hacia) * k);
    },
    grueso = (y: number) => r0 * (1 - 0.84 * (y / H)) + r0 * 0.4 * Math.exp(-y / (0.025 * H)),
    tramos = [12, 7, 4][d] as number;
  tube(
    madera,
    Array.from({ length: tramos + 1 }, (_, i) => {
      const y = (i / tramos) * H * 0.92;
      return { p: eje(y), r: Math.max(0.02, grueso(y)) };
    }),
    [9, 6, 5][d] as number,
    tile,
  );
  const lobulos: Lobulo[] = [
      { p: eje(H * 0.89), r: new THREE.Vector3(R * 0.5, H * 0.085, R * 0.5) },
    ],
    cuantos = [11, 8, 5][d] as number,
    giro = azar() * 6.28;
  for (let i = 0; i < cuantos; i++) {
    const rel = (i + 0.5) / cuantos,
      a = giro + i * DORADO + (azar() - 0.5) * 0.5,
      y = pie + (H * 0.86 - pie) * rel,
      k = R * (0.95 - 0.45 * rel) * (0.65 + azar() * 0.5),
      w = R * (0.5 - 0.1 * rel) * (0.85 + azar() * 0.4) * (d === 2 ? 1.25 : 1),
      p = eje(y).add(new THREE.Vector3(Math.cos(a) * k, 0, Math.sin(a) * k)),
      y0 = Math.max(pie * 0.75, y - k * 1.15 - w * 0.4);
    lobulos.push({ p, r: new THREE.Vector3(w, w * (1.05 + azar() * 0.3), w) });
    rama(madera, eje(y0), p, grueso(y0) * 0.45, [5, 4, 3][d] as number, k * 0.1, tile);
  }
  for (const l of lobulos)
    vestir(
      hojas,
      l,
      HOJA_DE_EUCALIPTO,
      d,
      eje(l.p.y),
      0.78 + 0.28 * smoothstep(pie, H * 0.85, l.p.y),
      azar,
    );
  return { wood: madera.build(), leaves: hojas.build(), height: H, crownRadius: R * 1.2 };
}

const ARMAR = { acacia, pinoCosta, eucaliptoCosta } satisfies Record<
  EspecieDeCosta,
  (azar: () => number, H: number, d: TreeDetail) => TreeModel
>;
export const esDeCosta = (kind: string): kind is EspecieDeCosta => kind in ARMAR;
/** Árbol de la costa: cada `seed` da uno distinto. */
export const arbolDeCosta = (
  kind: EspecieDeCosta,
  seed: number,
  height: number,
  { detail }: Pick<TreeOptions, "detail">,
): TreeModel => ARMAR[kind](rng(seed * 6151 + 41), height, detail);

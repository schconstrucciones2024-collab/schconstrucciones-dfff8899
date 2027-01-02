import * as THREE from "three";
import { distance, type Point, type Stair, type stairGeometry } from "@/config/geometry";
import type { Caja } from "./maderaMeshes";

/**
 * Piezas de las escaleras y de sus barandas, a partir de los mismos escalones que calcula `stairGeometry`. De madera: tablas,
 * zancas, balaustres y pasamanos enteros por tramo. Las tradicionales llevan los escalones revestidos con el piso de la casa,
 * zancas de hormigón y baranda de hierro.
 */
export type PiezasEscalera = {
  peldanos: Caja[];
  estructura: Caja[];
  baranda: Caja[];
  columna: { x: number; z: number; alto: number } | null;
};

type Escalones = ReturnType<typeof stairGeometry>;
type Paso = Escalones["steps"][number];
type V3 = [number, number, number];

const ALTO_BARANDA = 1,
  PASO_BALAUSTRE = 0.13,
  /** Cuánto queda el canto de abajo de la zanca por debajo de la línea de las huellas (m). */
  ZANCA_BAJO = 0.265;

/**
 * Lo mismo para la losa de las escaleras de hormigón cerradas: los escalones son macizos y su canto de abajo, atrás, tiene que
 * quedar adentro de la losa. Con otra pendiente u otro alto de escalón la losa acompaña.
 */
const losaBajo = (g: Escalones) =>
  Math.max(ZANCA_BAJO, g.rise + ((g.steps[0]?.depth ?? g.tread) / 2) * (g.rise / g.tread) + 0.012);

/**
 * Secciones (m) de la baranda: de madera y de hierro. El pasamanos de madera termina adentro de los postes, que lo pasan un poco
 * (`sobra`); el de hierro va por arriba de los postes y los cubre (`asoma`: cuánto sigue más allá de su eje).
 */
export const BARANDA = {
  madera: { balaustre: 0.032, pasamanos: [0.062, 0.045], poste: 0.07, sobra: 0.07, asoma: 0 },
  hierro: { balaustre: 0.014, pasamanos: [0.045, 0.03], poste: 0.035, sobra: 0, asoma: 0.025 },
} as const;

/** Caja puesta en un marco girado (`giro`, alrededor de y) y, dentro de él, inclinada (`pendiente`, subiendo hacia +z). */
function enMarco(origen: V3, giro: number, local: V3, size: V3, pendiente = 0, bevel = 0): Caja {
  const matriz = new THREE.Matrix4()
    .makeTranslation(...origen)
    .multiply(new THREE.Matrix4().makeRotationY(giro))
    .multiply(new THREE.Matrix4().makeTranslation(...local))
    .multiply(new THREE.Matrix4().makeRotationX(-pendiente));
  return {
    size,
    pos: new THREE.Vector3().setFromMatrixPosition(matriz).toArray() as V3,
    matriz,
    bevel,
  };
}

/**
 * Zancas de un tramo recto: tablas inclinadas con el lomo recortado en escalones, donde apoyan las huellas y se clavan las
 * contrahuellas, y las dos puntas a plomo. La de abajo se corta a nivel si el tramo arranca del piso (`delPiso`); si arranca de
 * un descanso, cuelga de su marco. Todo sale de los escalones: nada asoma por delante del primero ni por encima de las huellas.
 */
function zancas(
  tramo: readonly Paso[],
  g: Escalones,
  grueso: number,
  ancho: number,
  lados: readonly number[],
  delPiso: boolean,
  bajo: number,
): Caja[] {
  const [a, b] = [tramo[0]!, tramo[tramo.length - 1]!],
    run = distance(a, b),
    sube = g.rise / g.tread,
    pendiente = Math.atan(sube),
    medio: V3 = [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2],
    // detrás de la contrahuella, que mide 2 cm y arranca donde termina la huella de abajo
    clavada = (a.depth - g.tread) / 2 + 0.02 - 0.001,
    centro = (i: number) => i * g.tread - run / 2,
    alto = (i: number) => (i - (tramo.length - 1) / 2) * g.rise - grueso,
    corte = (i: number) => centro(i) - g.tread / 2 + clavada,
    fin = centro(tramo.length - 1) + g.tread / 2 - 0.002,
    // lomo de abajo: paralelo a la subida, con unos 10 cm enteros en lo más angosto
    abajo = (z: number) => z * sube - bajo,
    piso = alto(0) + grueso - g.rise;
  // De abajo hacia arriba por el lomo de abajo y de vuelta, escalón por escalón.
  const contorno: [number, number][] = [[corte(0), delPiso ? piso : abajo(corte(0))]],
    apoya = (piso + bajo) / sube;
  // (sin repetir el punto: dos iguales dejan una cara sin superficie)
  if (delPiso && apoya > corte(0) + 1e-4) contorno.push([apoya, piso]);
  contorno.push([fin, abajo(fin)], [fin, alto(tramo.length - 1)]);
  for (let i = tramo.length - 1; i >= 0; i--) {
    contorno.push([corte(i), alto(i)]);
    if (i > 0) contorno.push([corte(i), alto(i - 1)]);
  }
  // A lo largo de la tabla, para que la veta la acompañe.
  const [c, n] = [Math.cos(pendiente), Math.sin(pendiente)],
    enTabla = contorno.map(([z, y]) => [z * c + y * n, y * c - z * n] as const),
    [zs, ys] = [enTabla.map((q) => q[0]), enTabla.map((q) => q[1])],
    [z0, z1, y0, y1] = [Math.min(...zs), Math.max(...zs), Math.min(...ys), Math.max(...ys)],
    [cz, cy] = [(z0 + z1) / 2, (y0 + y1) / 2],
    perfil = enTabla.map(([z, y]) => [z - cz, y - cy] as const);
  return lados.map((x) => ({
    ...enMarco(
      medio,
      -a.rotation,
      [x, cz * n + cy * c, cz * c - cy * n],
      [ancho, y1 - y0, z1 - z0],
      pendiente,
    ),
    perfil,
  }));
}

/** Tramos rectos: escalones seguidos con el mismo giro. */
function tramos(steps: readonly Paso[]): Paso[][] {
  const out: Paso[][] = [];
  for (const s of steps) {
    const t = out[out.length - 1];
    if (t && Math.abs(t[t.length - 1]!.rotation - s.rotation) < 0.01) t.push(s);
    else out.push([s]);
  }
  return out;
}

export function cajasEscalera(
  s: Pick<Stair, "type" | "width" | "closed" | "rail" | "exterior" | "reverse">,
  g: Escalones,
  madera: boolean,
): PiezasEscalera {
  const peldanos: Caja[] = [],
    estructura: Caja[] = [],
    baranda: Caja[] = [],
    B = madera ? BARANDA.madera : BARANDA.hierro,
    bevel = madera ? 0.004 : 0.003,
    grueso = madera ? 0.045 : 0.05,
    caracol = s.type === "caracol",
    // las de hormigón cerradas son una losa maciza de lado a lado
    losa = !madera && s.closed,
    bajo = losa ? losaBajo(g) : ZANCA_BAJO;
  g.steps.forEach((t, i) => {
    const at: V3 = [t.x, t.y, t.z],
      pieza = (local: V3, size: V3) =>
        peldanos.push(enMarco(at, -t.rotation, local, size, 0, bevel));
    if (madera) {
      // Huella de dos tablas (afuera, separadas para que escurra el agua) y, si es cerrada, la contrahuella: queda apenas detrás
      // de la nariz y baja por atrás de la huella anterior, contra su canto, para que no se vea luz entre las dos.
      const junta = s.exterior ? 0.006 : 0.001,
        w = (t.depth - junta) / 2;
      for (const lado of [-1, 1])
        pieza([0, -grueso / 2, (lado * (w + junta)) / 2], [t.width, grueso, w]);
      if (s.closed) {
        const alto = i === 0 ? g.rise - grueso : g.rise,
          nariz = t.depth - g.tread;
        pieza([0, -grueso - alto / 2, -t.depth / 2 + nariz + 0.01], [t.width - 0.01, alto, 0.02]);
      }
    } else {
      const h = s.closed ? g.rise : grueso;
      pieza([0, -h / 2, 0], [t.width, h, t.depth]);
    }
  });
  const inset = B.poste / 2,
    nBalaustres = Math.max(1, Math.round(g.tread / PASO_BALAUSTRE)),
    // de la mitad de la huella al poste de la punta del tramo
    alPoste = (0.5 - 0.5 / nBalaustres) * g.tread;
  let hechos = 0;
  for (const tramo of caracol ? [] : tramos(g.steps)) {
    const [a, b] = [tramo[0]!, tramo[tramo.length - 1]!],
      run = distance(a, b),
      sube = tramo.length > 1 ? (b.y - a.y) / run : 0,
      pendiente = Math.atan(sube),
      medio: V3 = [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2];
    if (tramo.length > 1) {
      // Una zanca en cada costado y, si la escalera es ancha, otras en el medio.
      const ancho = losa ? s.width - 0.01 : madera ? 0.045 : 0.08,
        lado = s.width / 2 - 0.0075 - ancho / 2,
        cuantas = losa ? 1 : Math.max(2, 1 + Math.ceil(s.width / 1.1)),
        lados = Array.from({ length: cuantas }, (_, k) =>
          losa ? 0 : -lado + (2 * lado * k) / (cuantas - 1),
        );
      estructura.push(...zancas(tramo, g, grueso, ancho, lados, hechos === 0, bajo));
    }
    hechos += tramo.length;
    for (const k of s.rail ? [-1, 1] : []) {
      const borde = k * (s.width / 2 - inset);
      tramo.forEach((t, i) => {
        const at: V3 = [t.x, t.y, t.z];
        for (let j = 0; j < nBalaustres; j++) {
          const dz = ((j + 0.5) / nBalaustres - 0.5) * g.tread,
            poste = (i === 0 && j === 0) || (i === tramo.length - 1 && j === nBalaustres - 1),
            sec = poste ? B.poste : B.balaustre,
            alto = ALTO_BARANDA + dz * sube + (poste ? B.sobra : -B.pasamanos[1] / 2);
          baranda.push(
            enMarco(at, -t.rotation, [borde, alto / 2, dz], [sec, alto, sec], 0, poste ? 0.005 : 0),
          );
        }
      });
      baranda.push(
        enMarco(
          medio,
          -a.rotation,
          [borde, ALTO_BARANDA, 0],
          [
            B.pasamanos[0],
            B.pasamanos[1],
            (2 * (run / 2 + alPoste + B.asoma)) / Math.cos(pendiente),
          ],
          pendiente,
          0.006,
        ),
      );
    }
  }
  if (caracol && s.rail) {
    // Baranda por el borde de afuera: un balaustre por escalón y el pasamanos de punta a punta entre ellos.
    const afuera = (t: Paso): Point => ({ x: t.x * 2 * 0.985, z: t.z * 2 * 0.985 });
    g.steps.forEach((t, i) => {
      const p = afuera(t),
        n = g.steps[i + 1];
      baranda.push(
        enMarco(
          [p.x, t.y, p.z],
          -t.rotation,
          [0, ALTO_BARANDA / 2, 0],
          [B.balaustre, ALTO_BARANDA, B.balaustre],
        ),
      );
      if (!n) return;
      const q = afuera(n),
        run = distance(p, q);
      baranda.push(
        enMarco(
          [(p.x + q.x) / 2, (t.y + n.y) / 2 + ALTO_BARANDA, (p.z + q.z) / 2],
          Math.atan2(q.x - p.x, q.z - p.z),
          [0, 0, 0],
          [B.pasamanos[0], B.pasamanos[1], Math.hypot(run, n.y - t.y) + 0.03],
          Math.atan2(n.y - t.y, run),
          0.005,
        ),
      );
    });
  }
  if (s.type === "L" || s.type === "U") {
    // Descanso: tablones a lo ancho, sobre un marco. Arranca donde termina el último escalón, que está al mismo nivel.
    const lado = s.reverse ? -1 : 1,
      w = s.type === "U" ? s.width * 2 : s.width,
      centro: V3 = [
        lado * (s.type === "U" ? s.width / 2 : 0),
        g.first * g.rise,
        lado * (g.first * g.tread + s.width / 2),
      ],
      entra = ((g.steps[0]?.depth ?? g.tread) - g.tread) / 2,
      n = madera ? Math.max(1, Math.round(s.width / 0.145)) : 1,
      d = (s.width - entra) / n;
    for (let i = 0; i < n; i++)
      peldanos.push({
        size: [w, grueso, d - (madera ? 0.002 : 0)],
        pos: [
          centro[0],
          centro[1] - grueso / 2,
          centro[2] + lado * (entra - s.width / 2 + d * (i + 0.5)),
        ],
        bevel,
      });
    if (losa) {
      // Macizo, y por abajo empalma con la losa del primer tramo.
      const alto = bajo - g.rise / 2 - grueso;
      estructura.push({
        size: [w - 0.01, alto, s.width - 0.01],
        pos: [centro[0], centro[1] - grueso - alto / 2, centro[2]],
        bevel: 0.003,
      });
    }
    for (const k of losa ? [] : [-1, 1]) {
      estructura.push({
        size: [w, 0.14, 0.045],
        pos: [centro[0], centro[1] - grueso - 0.07, centro[2] + k * (s.width / 2 - 0.03)],
        bevel: 0.003,
      });
      estructura.push({
        size: [0.045, 0.14, s.width - 0.1],
        pos: [centro[0] + k * (w / 2 - 0.03), centro[1] - grueso - 0.07, centro[2]],
        bevel: 0.003,
      });
    }
    if (s.rail) {
      // La baranda de afuera sigue por el borde del descanso, del último poste de un tramo al primero del otro.
      const [x0, z0, z1] = [
          -s.width / 2 + inset,
          g.first * g.tread,
          g.first * g.tread + s.width - inset,
        ],
        recorrido: Point[] =
          s.type === "U"
            ? [
                { x: x0, z: z0 - g.tread / 2 + alPoste },
                { x: x0, z: z1 },
                { x: 1.5 * s.width - inset, z: z1 },
                { x: 1.5 * s.width - inset, z: z0 - g.tread / 2 + alPoste },
              ]
            : [
                { x: x0, z: z0 - g.tread / 2 + alPoste },
                { x: x0, z: z1 },
                { x: s.width / 2 + g.tread / 2 - alPoste, z: z1 },
              ];
      baranda.push(
        ...barandaDelDescanso(
          recorrido.map((p) => ({ x: lado * p.x, z: lado * p.z })),
          centro[1],
          madera,
        ),
      );
    }
  }
  return {
    peldanos,
    estructura,
    baranda,
    columna: caracol ? { x: 0, z: 0, alto: g.count * g.rise + 1 } : null,
  };
}

/** Baranda por el borde de un descanso (a la altura `piso`): poste en cada esquina; las puntas llegan a los postes de los tramos. */
function barandaDelDescanso(recorrido: readonly Point[], piso: number, madera: boolean): Caja[] {
  const B = madera ? BARANDA.madera : BARANDA.hierro,
    out: Caja[] = [];
  recorrido.slice(1).forEach((b, k) => {
    const a = recorrido[k]!,
      largo = distance(a, b),
      origen: V3 = [(a.x + b.x) / 2, piso, (a.z + b.z) / 2],
      giro = Math.atan2(b.x - a.x, b.z - a.z),
      n = Math.max(1, Math.round(largo / PASO_BALAUSTRE)),
      esquina = k < recorrido.length - 2;
    for (let i = 1; i < n + (esquina ? 1 : 0); i++) {
      const sec = i === n ? B.poste : B.balaustre,
        alto = ALTO_BARANDA + (i === n ? B.sobra : -B.pasamanos[1] / 2);
      out.push(
        enMarco(
          origen,
          giro,
          [0, alto / 2, (i / n - 0.5) * largo],
          [sec, alto, sec],
          0,
          i === n ? 0.005 : 0,
        ),
      );
    }
    out.push(
      enMarco(
        origen,
        giro,
        [0, ALTO_BARANDA, 0],
        [B.pasamanos[0], B.pasamanos[1], largo],
        0,
        0.006,
      ),
    );
  });
  return out;
}

/** Baranda derecha entre dos puntos, sobre el piso (y = 0): postes en las puntas, balaustres parejos, pasamanos y larguero de abajo. */
export function cajasBaranda(a: Point, b: Point, madera: boolean): Caja[] {
  const B = madera ? BARANDA.madera : BARANDA.hierro,
    largo = distance(a, b),
    origen: V3 = [(a.x + b.x) / 2, 0, (a.z + b.z) / 2],
    giro = Math.atan2(b.x - a.x, b.z - a.z),
    n = Math.max(1, Math.round(largo / PASO_BALAUSTRE)),
    out: Caja[] = [];
  for (let i = 0; i <= n; i++) {
    const punta = i === 0 || i === n,
      sec = punta ? B.poste : B.balaustre,
      y0 = punta ? 0 : 0.08,
      y1 = ALTO_BARANDA + (punta ? B.sobra : -B.pasamanos[1] / 2);
    out.push(
      enMarco(
        origen,
        giro,
        [0, (y0 + y1) / 2, (i / n - 0.5) * largo],
        [sec, y1 - y0, sec],
        0,
        punta ? 0.005 : 0,
      ),
    );
  }
  for (const [y, w, h, asoma] of [
    [ALTO_BARANDA, B.pasamanos[0], B.pasamanos[1], B.asoma],
    [0.095, B.pasamanos[0] * 0.7, B.pasamanos[1] * 0.8, 0],
  ] as const)
    out.push(enMarco(origen, giro, [0, y, 0], [w, h, largo + 2 * asoma], 0, 0.004));
  return out;
}

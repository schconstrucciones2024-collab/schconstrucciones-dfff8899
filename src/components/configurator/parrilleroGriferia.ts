import * as THREE from "three";
import { PARRILLERO_DIMS as D } from "@/config/parrillero";
import { BACHA, unir, type Boca } from "./parrilleroGeometria";

/**
 * Bacha de acero inoxidable y grifería del parrillero. La bacha es una sola chapa continua (borde, paredes y fondo con radios),
 * como una pieza estampada; la grifería, un cuerpo torneado con el pico curvo.
 */

type Vuelta = { pts: [number, number][]; y: number };

/** Rectángulo de esquinas redondeadas con siempre la misma cantidad de puntos: dos vueltas se pueden coser entre sí. */
function vuelta(
  cx: number,
  cy: number,
  w: number,
  h: number,
  r: number,
  y: number,
  tramos = 6,
): Vuelta {
  const pts: [number, number][] = [],
    k = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4);
  [
    [1, 1, 0],
    [-1, 1, 1],
    [-1, -1, 2],
    [1, -1, 3],
  ].forEach(([sx, sy, q]) => {
    const ox = cx + (sx ?? 0) * (w / 2 - k),
      oy = cy + (sy ?? 0) * (h / 2 - k);
    for (let i = 0; i <= tramos; i++) {
      const a = ((q ?? 0) + i / tramos) * (Math.PI / 2);
      pts.push([ox + Math.cos(a) * k, oy + Math.sin(a) * k]);
    }
  });
  return { pts, y };
}

/** Cose vueltas sucesivas (u, v) en una superficie continua con normales suaves; `cerrar` tapa la última. */
function coser(boca: Boca, vueltas: Vuelta[], cerrar: boolean): THREE.BufferGeometry {
  const n = vueltas[0]!.pts.length,
    // Dentro de la bacha entra menos cielo: el acero se oscurece con la profundidad (color por vértice).
    luz = (y: number) =>
      1 - 0.55 * Math.min(1, Math.max(0, (D.alturaMesada - y) / D.bachaProfundo)) ** 0.7,
    col: number[] = [],
    pos: number[] = [],
    idx: number[] = [],
    X = (v: number) => boca * (v - D.profundidad / 2);
  for (const t of vueltas) for (const [u, v] of t.pts) pos.push(X(v), t.y, u);
  for (let k = 0; k + 1 < vueltas.length; k++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        [a, b, c, d] = [k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i];
      idx.push(a, d, b, b, d, c);
    }
  if (cerrar) {
    const ult = vueltas[vueltas.length - 1]!,
      c = pos.length / 3,
      cu = ult.pts.reduce((s, p) => s + p[0], 0) / n,
      cv = ult.pts.reduce((s, p) => s + p[1], 0) / n;
    pos.push(X(cv), ult.y, cu);
    for (let i = 0; i < n; i++)
      idx.push((vueltas.length - 1) * n + i, c, (vueltas.length - 1) * n + ((i + 1) % n));
  }
  // El marco del visor es zurdo respecto de (u, v) cuando la boca mira a +x: ahí se invierte el giro.
  if (boca === 1)
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2]!, idx[i + 1]!];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  for (let i = 1; i < pos.length; i += 3) col.push(luz(pos[i]!), luz(pos[i]!), luz(pos[i]!));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const CU = (BACHA.u0 + BACHA.u1) / 2,
  CV = (BACHA.v0 + BACHA.v1) / 2,
  W = BACHA.u1 - BACHA.u0,
  H = BACHA.v1 - BACHA.v0,
  Y = D.alturaMesada,
  FONDO = Y - D.bachaProfundo;

export function geometriaBacha(boca: Boca): THREE.BufferGeometry {
  return coser(
    boca,
    [
      vuelta(CU, CV, W + 0.044, H + 0.044, 0.04, Y - 0.0005),
      vuelta(CU, CV, W + 0.042, H + 0.042, 0.039, Y + 0.0028),
      vuelta(CU, CV, W + 0.036, H + 0.036, 0.037, Y + 0.0036),
      vuelta(CU, CV, W - 0.002, H - 0.002, 0.052, Y + 0.0034),
      vuelta(CU, CV, W - 0.01, H - 0.01, 0.05, Y - 0.001),
      vuelta(CU, CV, W - 0.013, H - 0.013, 0.05, Y - 0.012),
      vuelta(CU, CV, W - 0.024, H - 0.024, 0.052, FONDO + 0.03),
      vuelta(CU, CV, W - 0.034, H - 0.034, 0.055, FONDO + 0.012),
      vuelta(CU, CV, W - 0.058, H - 0.058, 0.055, FONDO + 0.002),
      vuelta(CU, CV, W - 0.1, H - 0.1, 0.06, FONDO),
      vuelta(CU, CV, 0.104, 0.104, 0.052, FONDO - 0.005),
      vuelta(CU, CV, 0.09, 0.09, 0.045, FONDO - 0.0075),
    ],
    true,
  );
}

/** Canastilla del desagüe: aro y ranuras. */
export function geometriaDesague(boca: Boca): THREE.BufferGeometry {
  const x = boca * (CV - D.profundidad / 2),
    partes: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2,
      g = new THREE.CapsuleGeometry(0.0032, 0.014, 2, 6);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, 0.024);
    g.rotateY(a);
    g.scale(1, 0.12, 1);
    g.translate(x, FONDO - 0.007, CU);
    partes.push(g);
  }
  return unir(partes);
}

/** La misma grifería, suelta: con el pie en el origen y el pico hacia +z (para mesadas y lavatorios). */
export function grifoSuelto(escala = 1): THREE.BufferGeometry {
  const g = geometriaGrifo(1);
  g.translate(-(BACHA.v0 - 0.075 - D.profundidad / 2), -Y, -CU);
  g.rotateY(-Math.PI / 2);
  g.scale(escala, escala, escala);
  return g;
}

export function geometriaGrifo(boca: Boca): THREE.BufferGeometry {
  const vf = BACHA.v0 - 0.075,
    x0 = boca * (vf - D.profundidad / 2),
    z0 = CU,
    // Cuerpo torneado: roseta, cuello y anillo.
    perfil = [
      [0, 0],
      [0.027, 0],
      [0.027, 0.004],
      [0.0235, 0.008],
      [0.0175, 0.01],
      [0.0165, 0.058],
      [0.0175, 0.062],
      [0.0175, 0.07],
      [0.0125, 0.074],
      [0.0115, 0.09],
      [0, 0.09],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    cuerpo = new THREE.LatheGeometry(perfil, 28);
  cuerpo.translate(x0, Y, z0);
  // Pico: sube recto, describe medio círculo hacia la bacha y baja unos centímetros.
  const alto = 0.23,
    r = 0.078,
    puntos = [0.08, 0.13, 0.18, 0.215].map((y) => new THREE.Vector3(x0, Y + y, z0));
  for (let k = 0; k <= 10; k++) {
    const a = Math.PI * (1 - k / 10);
    puntos.push(
      new THREE.Vector3(x0 + boca * (r + Math.cos(a) * r), Y + alto + Math.sin(a) * r, z0),
    );
  }
  puntos.push(
    new THREE.Vector3(x0 + boca * 2 * r, Y + alto - 0.02, z0),
    new THREE.Vector3(x0 + boca * 2 * r, Y + alto - 0.045, z0),
  );
  const pico = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(puntos), 48, 0.0105, 14, false),
    punta = new THREE.CylinderGeometry(0.0125, 0.0125, 0.022, 20);
  punta.translate(x0 + boca * 2 * r, Y + alto - 0.052, z0);
  // Palanca lateral, apenas levantada.
  const eje = new THREE.CylinderGeometry(0.0085, 0.0085, 0.022, 16);
  eje.rotateX(Math.PI / 2);
  eje.translate(x0, Y + 0.045, z0 + 0.026);
  const palanca = new THREE.CapsuleGeometry(0.0045, 0.07, 4, 10);
  palanca.rotateZ(-boca * 0.35);
  palanca.translate(x0 + boca * 0.014, Y + 0.082, z0 + 0.034);
  const partes = [cuerpo, pico, punta, eje, palanca];
  for (const g of partes)
    if (!g.getAttribute("uv"))
      g.setAttribute(
        "uv",
        new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2),
      );
  return unir(partes);
}

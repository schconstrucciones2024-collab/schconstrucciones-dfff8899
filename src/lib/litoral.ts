/**
 * La línea de costa del entorno Punta del Diablo. La traza sigue la silueta que se ve en las imágenes satelitales Copernicus
 * Sentinel-2 de esa costa (una ensenada entre dos puntas de roca y otra playa larga del otro lado de la punta principal), pero
 * acortada a menos de la mitad para que se pueda recorrer: no sirve como plano ni ubica un lugar real.
 *
 * Coordenadas de la costa, en metros, con la casa en el origen: `s`, hacia el mar, y `t`, hacia la derecha mirando al mar.
 */

/** Puntos de la orilla, de izquierda a derecha mirando al mar: `s`, `t` y cuánto tiene de roca (0 = playa, 1 = piedra). */
const TRAZA: readonly (readonly [number, number, number])[] = [
  // a lo lejos, otra playa larga y otra punta, baja y cubierta de monte
  [560, -1700, 0],
  [452, -1420, 0],
  [372, -1210, 0],
  [352, -1100, 0.1],
  [392, -1050, 0.3],
  [418, -985, 0.35],
  [398, -915, 0.35],
  [330, -868, 0.2],
  [262, -815, 0],
  // la playa de más allá del cerro
  [226, -720, 0],
  [204, -590, 0],
  [208, -520, 0],
  [222, -474, 0],
  [243, -412, 0],
  [262, -372, 0.4],
  // el cerro que cierra la ensenada
  [280, -386, 1],
  [300, -391, 1],
  [320, -388, 1],
  [331, -364, 1],
  [327, -342, 1],
  [312, -327, 1],
  [296, -313, 1],
  [280, -295, 1],
  [264, -276, 1],
  [254, -262, 1],
  [240, -261, 0.85],
  [224, -249, 0.5],
  [203, -240, 0.08],
  // la ensenada
  [178, -230, 0],
  [157, -211, 0],
  [137, -192, 0],
  [116, -173, 0],
  [98, -153, 0],
  [84, -131, 0],
  [75, -106, 0],
  [69, -80, 0],
  [67, -52, 0],
  [70, -26, 0],
  [75, 0, 0],
  [78, 26, 0],
  [84, 48, 0],
  [94, 66, 0],
  [107, 78, 0.12],
  // la punta principal
  [122, 88, 0.75],
  [137, 91, 1],
  [152, 88, 1],
  [166, 91, 1],
  [178, 97, 1],
  [191, 92, 1],
  [205, 88, 1],
  [218, 91, 1],
  [228, 99, 1],
  [230, 110, 1],
  [221, 119, 1],
  [211, 130, 1],
  [200, 144, 1],
  [184, 147, 1],
  [172, 146, 1],
  [163, 157, 1],
  [149, 162, 1],
  [130, 161, 1],
  [109, 155, 1],
  [92, 148, 1],
  [78, 147, 1],
  [65, 151, 1],
  [56, 164, 1],
  [51, 181, 1],
  [35, 188, 1],
  [18, 194, 1],
  [-3, 199, 1],
  [-18, 193, 1],
  [-30, 203, 1],
  [-50, 212, 1],
  [-72, 227, 0.9],
  [-93, 236, 0.5],
  [-114, 233, 0.2],
  // la playa larga del otro lado, que se aleja tierra adentro
  [-138, 237, 0],
  [-168, 242, 0],
  [-204, 253, 0],
  [-250, 278, 0],
  [-305, 308, 0],
  [-405, 362, 0],
  [-505, 414, 0],
  [-605, 467, 0],
  [-900, 690, 0],
  [-1700, 1290, 0],
];

/** La traza con las curvas suavizadas (Catmull-Rom centrípeta), como tramos: extremos, largo acumulado y roca. */
type Tramos = {
  n: number;
  s: Float64Array;
  t: Float64Array;
  largo: Float64Array;
  roca: Float64Array;
};
function suavizar(): Tramos {
  const s: number[] = [],
    t: number[] = [],
    r: number[] = [],
    P = TRAZA,
    punto = (i: number) => P[Math.max(0, Math.min(P.length - 1, i))] as (typeof P)[number];
  for (let i = 0; i < P.length - 1; i++) {
    const [a, b, c, d] = [punto(i - 1), punto(i), punto(i + 1), punto(i + 2)],
      mide = Math.hypot(c[0] - b[0], c[1] - b[1]),
      pasos = mide > 150 ? 6 : b[2] > 0.5 ? 2 : 4;
    for (let k = 0; k < pasos; k++) {
      const u = k / pasos,
        cubica = (j: 0 | 1) =>
          0.5 *
          (2 * b[j] +
            (c[j] - a[j]) * u +
            (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u +
            (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u);
      s.push(cubica(0));
      t.push(cubica(1));
      r.push(b[2] + (c[2] - b[2]) * u);
    }
  }
  const fin = punto(P.length - 1);
  s.push(fin[0]);
  t.push(fin[1]);
  r.push(fin[2]);
  const largo = [0];
  for (let i = 1; i < s.length; i++)
    largo.push(
      (largo[i - 1] as number) +
        Math.hypot(
          (s[i] as number) - (s[i - 1] as number),
          (t[i] as number) - (t[i - 1] as number),
        ),
    );
  return {
    n: s.length - 1,
    s: Float64Array.from(s),
    t: Float64Array.from(t),
    largo: Float64Array.from(largo),
    roca: Float64Array.from(r),
  };
}
const TRAMOS = suavizar();

/** Largo de la orilla (m, desde el extremo izquierdo) en el punto más cercano a (`s`, `t`): ubica cosas a lo largo de la costa. */
export const largoEn = (s: number, t: number): number => aLaOrilla(s, t).largo;

export type Orilla = {
  /** Metros mar adentro (positivo) o tierra adentro (negativo). */
  afuera: number;
  /** Lugar a lo largo de la orilla (m) del punto más cercano. */
  largo: number;
  /** Cuánto tiene de roca la costa cercana (0–1), promediada para que no salte de un tramo al otro. */
  roca: number;
};
const ultima = { s: Number.NaN, t: Number.NaN, o: { afuera: 0, largo: 0, roca: 0 } as Orilla };
const cerca = new Float64Array(TRAMOS.n);

/** Dónde queda un punto respecto de la orilla. Recuerda el último: el relieve, las plantas y el suelo preguntan por el mismo. */
export function aLaOrilla(ps: number, pt: number): Orilla {
  if (ps === ultima.s && pt === ultima.t) return ultima.o;
  const { n, s, t, largo, roca } = TRAMOS;
  let mejor = Infinity,
    cual = 0,
    en = 0,
    dentro = false;
  for (let i = 0; i < n; i++) {
    const s0 = s[i] as number,
      t0 = t[i] as number,
      s1 = s[i + 1] as number,
      t1 = t[i + 1] as number,
      ds = s1 - s0,
      dt = t1 - t0,
      k = Math.min(1, Math.max(0, ((ps - s0) * ds + (pt - t0) * dt) / (ds * ds + dt * dt))),
      es = ps - s0 - ds * k,
      et = pt - t0 - dt * k,
      q = es * es + et * et;
    cerca[i] = q;
    if (q < mejor) {
      mejor = q;
      cual = i;
      en = k;
    }
    // tierra: de este punto hacia el mar (`s` creciente) se cruza la orilla una cantidad impar de veces
    if (t0 > pt !== t1 > pt && ps < s0 + (ds * (pt - t0)) / dt) dentro = !dentro;
  }
  const d = Math.sqrt(mejor),
    tope = (d + 22) ** 2;
  let suma = 0,
    peso = 0;
  for (let i = 0; i < n; i++) {
    const q = cerca[i] as number;
    if (q > tope) continue;
    const w =
      Math.exp((d - Math.sqrt(q)) / 5) *
      Math.min(30, (largo[i + 1] as number) - (largo[i] as number));
    suma += w * ((roca[i] as number) + (roca[i + 1] as number)) * 0.5;
    peso += w;
  }
  const l0 = largo[cual] as number;
  ultima.s = ps;
  ultima.t = pt;
  ultima.o = {
    afuera: dentro ? -d : d,
    largo: l0 + ((largo[cual + 1] as number) - l0) * en,
    roca: suma / peso,
  };
  return ultima.o;
}

/** Distancia (m) de un punto a una línea quebrada y cuánto se recorrió de ella hasta ahí. */
export function aLaLinea(
  linea: readonly (readonly [number, number])[],
  ps: number,
  pt: number,
): { d: number; largo: number } {
  let mejor = Infinity,
    en = 0,
    largo = 0;
  for (let i = 0; i < linea.length - 1; i++) {
    const [s0, t0] = linea[i] as readonly [number, number],
      [s1, t1] = linea[i + 1] as readonly [number, number],
      ds = s1 - s0,
      dt = t1 - t0,
      mide = Math.hypot(ds, dt),
      k = Math.min(1, Math.max(0, ((ps - s0) * ds + (pt - t0) * dt) / (mide * mide))),
      q = Math.hypot(ps - s0 - ds * k, pt - t0 - dt * k);
    if (q < mejor) {
      mejor = q;
      en = largo + mide * k;
    }
    largo += mide;
  }
  return { d: mejor, largo: en };
}

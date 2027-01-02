/**
 * Curva de tono del visor: cómo se lleva la luz de la escena (que no tiene tope) a lo que muestra una pantalla. El tramo medio es casi
 * fiel, para que un color de pintura se vea como en la carta; las sombras bajan con suavidad sin cerrarse y el hombro es largo, así un
 * muro blanco al sol conserva el relieve en lugar de quemarse. Es la curva de H. Uchimura («HDR Theory and Practice», 2017).
 *
 * La usan por igual la calidad Económica (en cada material) y la postproducción (`OutputPass`): las dos muestran los mismos colores.
 */
export const CURVA = { tope: 1, contraste: 1.06, medio: 0.22, recto: 0.32, sombra: 1.2 } as const;

const { tope: P, contraste: A, medio: M, recto: L, sombra: C } = CURVA,
  L0 = ((P - M) * L) / A,
  S0 = M + L0,
  S1 = M + A * L0,
  C2 = (A * P) / (P - S1);
/** Cuánto se acercan al gris los colores muy brillantes: un atardecer no queda naranja flúo. */
const LAVADO = 0.55;

const suave = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const curva = (x: number) => {
  const v = Math.max(0, x),
    w0 = 1 - suave(0, M, v),
    w2 = v >= S0 ? 1 : 0,
    w1 = 1 - w0 - w2;
  return (
    M * (v / M) ** C * w0 +
    (M + A * (v - M)) * w1 +
    (P - (P - S1) * Math.exp((-C2 * (v - S0)) / P)) * w2
  );
};
/** La curva aplicada a un color lineal ya multiplicado por la exposición. */
export function tono([r, g, b]: readonly [number, number, number]): [number, number, number] {
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b,
    pico = Math.max(r, g, b),
    k = LAVADO * suave(0.8, 6, pico),
    f = (v: number) => Math.min(1, curva(v + (l - v) * k));
  return [f(r), f(g), f(b)];
}

/**
 * La cuenta inversa: cuánta luz hace falta (ya con la exposición) para que la pantalla muestre un gris dado, de 0 a 1 y lineal. Sirve para
 * que un fondo dibujado en la escena salga del color exacto que tiene en la página.
 */
export function luzPara(gris: number): number {
  let a = 0,
    b = 64;
  for (let i = 0; i < 50; i++) {
    const m = (a + b) / 2;
    if (curva(m) < gris) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/** Lo mismo en GLSL, como la `CustomToneMapping` que three deja libre. */
export const TONO_GLSL = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  // (con un tope: un reflejo infinito del sol sale blanco y no como una cuenta imposible)
  color = clamp( color * toneMappingExposure, 0.0, 1000.0 );
  float pico = max( color.r, max( color.g, color.b ) );
  color = mix( color, vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), ${LAVADO.toFixed(3)} * smoothstep( 0.8, 6.0, pico ) );
  vec3 sombra = 1.0 - smoothstep( vec3( 0.0 ), vec3( ${M.toFixed(4)} ), color ), hombro = step( vec3( ${S0.toFixed(5)} ), color );
  vec3 pie = ${M.toFixed(4)} * pow( color / ${M.toFixed(4)}, vec3( ${C.toFixed(3)} ) );
  vec3 recta = ${M.toFixed(4)} + ${A.toFixed(4)} * ( color - ${M.toFixed(4)} );
  vec3 alto = ${P.toFixed(4)} - ${(P - S1).toFixed(5)} * exp( ( ${S0.toFixed(5)} - color ) * ${(C2 / P).toFixed(5)} );
  return min( pie * sombra + recta * ( 1.0 - sombra - hombro ) + alto * hombro, vec3( 1.0 ) );
}`;

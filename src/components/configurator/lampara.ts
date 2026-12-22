import * as THREE from "three";
import { offsetContour, type Point } from "@/config/geometry";
import { pbrKey, pbrProps, type PanelPatch } from "./pbr";

/**
 * La luz de noche de la casa es una sola lámpara, en el medio de la planta y sin mapa de sombras (serían seis dibujos más por
 * cuadro). Acá está lo que hace falta para que no atraviese el piso ni las paredes: los materiales que quedan debajo o afuera no la
 * reciben, y sobre el suelo se dibuja la sombra del piso (`SombraDelPiso` en `BasePilotes.tsx`).
 */

/** Altura de la lámpara sobre el piso (m) e intensidad con las luces prendidas del todo. */
export const LAMPARA_ALTO = 1.9;
export const LAMPARA_LUZ = 14;
/** Ancho del borde difuso de la sombra (m), hacia adentro y hacia afuera. */
const BORDE = { adentro: 0.5, afuera: 0.9 } as const;

/** Centro de la planta, donde está la lámpara. */
export function centroDeLaPlanta(contour: Point[]): Point {
  const xs = contour.map((p) => p.x),
    zs = contour.map((p) => p.z);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 };
}

/**
 * Sombra que da el piso sobre el suelo, a `alto` m por debajo: la planta proyectada desde la lámpara, más grande cuanto más alta
 * está la casa. `borde` va de 1 adentro a 0 en el límite de la sombra; las coordenadas son respecto del pie de la lámpara.
 */
export function sombraDelPisoGeometry(contour: Point[], alto: number): THREE.BufferGeometry {
  const c = centroDeLaPlanta(contour),
    escala = (alto + LAMPARA_ALTO) / LAMPARA_ALTO,
    limite = contour.map((p) => ({ x: (p.x - c.x) * escala, z: (p.z - c.z) * escala })),
    llena = offsetContour(limite, -BORDE.adentro),
    fin = offsetContour(limite, BORDE.afuera),
    n = contour.length,
    pos: number[] = [],
    borde: number[] = [],
    index: number[] = [];
  for (const [ring, a] of [
    [llena, 1],
    [fin, 0],
  ] as const)
    for (const p of ring) {
      pos.push(p.x, 0, p.z);
      borde.push(a);
    }
  const cara = (a: number, b: number, d: number) => {
    const at = (i: number) => [pos[i * 3]!, pos[i * 3 + 2]!] as const,
      [ax, az] = at(a),
      [bx, bz] = at(b),
      [dx, dz] = at(d);
    // siempre hacia arriba
    if ((bx - ax) * (dz - az) - (bz - az) * (dx - ax) > 0) index.push(a, d, b);
    else index.push(a, b, d);
  };
  for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(
    llena.map((p) => new THREE.Vector2(p.x, p.z)),
    [],
  ) as [number, number, number][])
    cara(a, b, d);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    cara(i, j, n + j);
    cara(i, n + j, n + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("borde", new THREE.Float32BufferAttribute(borde, 1));
  g.setIndex(index);
  return g;
}

/** Luz pareja de la noche (luna y cielo) sobre el suelo, en la misma unidad que la de la lámpara: es lo que queda a la sombra del piso. */
const LUZ_DE_NOCHE = 0.15;
/** Material de esa sombra: quita del suelo solo lo que le llegaría de la lámpara. `nivel`: cuánto está prendida (0–1). */
export function crearSombraDelPiso(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { nivel: { value: 0 }, alto: { value: LAMPARA_ALTO } },
    vertexShader: /* glsl */ `
attribute float borde;
varying float vBorde;
varying vec2 vLejos;
void main() {
  vBorde = borde;
  vLejos = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: /* glsl */ `
uniform float nivel;
uniform float alto;
varying float vBorde;
varying vec2 vLejos;
void main() {
  float llega = nivel * ${LAMPARA_LUZ.toFixed(1)} * alto * pow( alto * alto + dot( vLejos, vLejos ), -1.5 );
  gl_FragColor = vec4( 0.0, 0.0, 0.0, smoothstep( 0.0, 1.0, vBorde ) * llega / ( llega + ${LUZ_DE_NOCHE.toFixed(2)} ) );
}`,
    transparent: true,
    depthWrite: false,
  });
}

/** Para un material que ya cambia su sombreado. */
export const quitarLampara = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <lights_fragment_begin>",
    THREE.ShaderChunk.lights_fragment_begin.replace(
      "#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )",
      "#if 0",
    ),
  );
};
/** Para un material liso que queda afuera de la casa (molduras, cenefas): el mismo, sin la luz de la lámpara. */
export const SIN_LAMPARA: PanelPatch = {
  customProgramCacheKey: () => "sin-lampara",
  onBeforeCompile: quitarLampara,
};
/** Lo mismo para un material con mapas (pilotes, vigas y tirantes): va en lugar de `pbrProps`. */
export function pbrSinLampara(map: THREE.Texture) {
  const props = pbrProps(map) as Partial<PanelPatch>,
    key = `${pbrKey(map)}-sin-lampara`;
  return {
    ...props,
    customProgramCacheKey: () => key,
    onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => {
      props.onBeforeCompile?.(shader);
      quitarLampara(shader);
    },
  };
}

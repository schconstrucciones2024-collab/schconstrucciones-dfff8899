import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import type { Escenario } from "@/config/escenarios";
import { RUMBO_MAR, desdeCosta } from "@/lib/costa";
import type { Bioma } from "@/lib/landscape";
import { cieloUniforms } from "../cieloUniforms";
import { giroRad, useEscenarioVisto } from "./escenarioVisto";
import { MarAbierto } from "./MarAbierto";
import { MAR_CIELO_GLSL, MAR_REFLEJO_GLSL, conLuzDeMar } from "./marComun";
import { useOleaje } from "./useOleaje";

/**
 * El mar de la costa de médanos: una lámina que sigue la orilla del terreno, con olas en las normales, el color según la
 * profundidad, el cielo de la hora reflejado y la espuma de las rompientes y de la resaca. Los entornos con rocas y ensenadas usan
 * otro, en el que las olas se curvan con la costa (`MarAbierto.tsx`).
 */

/** Metros mar adentro de cada fila de la malla: más juntas en la orilla, donde están la espuma y la arena mojada. */
const FILAS = [
  -6, -4, -2.6, -1.4, -0.4, 0.6, 1.8, 3.2, 5, 7.5, 11, 15, 20, 27, 36, 48, 64, 86, 116, 160, 225,
  320, 460, 680, 1000, 1500,
];
const LARGO = 1500;

/** Malla del mar en las coordenadas del paisaje. `mar`: metros desde la orilla, posición a lo largo de ella y profundidad. */
export function marGeometry(
  { nivel, orilla }: { nivel: number; orilla: (t: number) => number },
  altura: Bioma["height"],
): THREE.BufferGeometry {
  const cols: number[] = [];
  for (let t = 0; t < LARGO; t += t < 160 ? 5 : 5 + (t - 160) * 0.11) cols.push(t);
  cols.push(LARGO);
  const ts = [
    ...cols
      .slice(1)
      .map((t) => -t)
      .reverse(),
    ...cols,
  ];
  const pos: number[] = [],
    nor: number[] = [],
    mar: number[] = [],
    idx: number[] = [];
  for (const off of FILAS)
    for (const t of ts) {
      const p = desdeCosta(orilla(t) + off, t);
      pos.push(p.x, nivel, p.z);
      nor.push(0, 1, 0);
      mar.push(off, t, off > 60 ? 6 : nivel - altura(p.x, p.z));
    }
  const n = ts.length;
  // El sentido de los triángulos mira hacia arriba: `s` crece mar adentro y `t`, a lo largo de la orilla.
  for (let i = 0; i < FILAS.length - 1; i++)
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j,
        b = a + 1,
        c = a + n,
        d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("mar", new THREE.Float32BufferAttribute(mar, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const CABECERA = /* glsl */ `
varying vec3 vMar;
varying vec3 vMarLocal;
varying vec3 vMarMundo;
uniform float uTiempo;
uniform vec3 uSomera;
uniform vec3 uHonda;
uniform float uOlas;
float marHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * 0.1031 );
  q += dot( q, q.yzx + 33.33 );
  return fract( ( q.x + q.y ) * q.z );
}
float marRuido( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( marHash( i ), marHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( marHash( i + vec2( 0.0, 1.0 ) ), marHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float marFbm( vec2 p ) {
  return marRuido( p ) * 0.55 + marRuido( p * 2.13 + 7.1 ) * 0.3 + marRuido( p * 4.31 - 3.7 ) * 0.15;
}
// Pendiente que aporta un tren de olas; se apaga cuando la ola ya no entra en un píxel, para que a lo lejos no titile.
vec2 marOla( vec2 p, vec2 dir, float largo, float alto, float vel, float corrida ) {
  float x = dot( dir, p );
  float ve = 1.0 - smoothstep( 0.18, 0.55, fwidth( x ) / largo );
  float k = 6.2832 / largo;
  return dir * cos( k * ( x - vel * uTiempo ) + corrida ) * alto * k * ve;
}
${MAR_CIELO_GLSL}`;

const COLOR = /* glsl */ `
float mar_off = vMar.x, mar_t = vMar.y;
// resaca: el borde del agua avanza y retrocede, distinto a lo largo de la playa
float borde = -1.1 + 1.5 * sin( uTiempo * 0.5 + 5.0 * marRuido( vec2( mar_t * 0.021, 3.0 ) ) ) + 1.3 * ( marFbm( vec2( mar_t * 0.16, uTiempo * 0.05 ) ) - 0.5 );
float desde = mar_off - borde;
float hondo = max( vMar.z, 0.0 ) + 0.35 * ( marFbm( vMarLocal.xz * 0.045 ) - 0.5 );
vec3 aguaCol = mix( uSomera, uHonda, 1.0 - exp( - max( hondo, 0.0 ) * 0.42 ) );
aguaCol *= 0.86 + 0.28 * marFbm( vMarLocal.xz * 0.011 + 4.0 );
// rompientes: crestas que vienen hacia la playa y se deshacen en espuma por tramos
float rompe = 0.0;
{
  float viaje = ( mar_off + uTiempo * 1.7 ) / 15.0 + 0.9 * marRuido( vec2( mar_t * 0.016, 1.7 ) );
  float cresta = floor( viaje ), w = viaje - cresta;
  float tramo = smoothstep( 0.5 - 0.06 * uOlas, 0.68 - 0.06 * uOlas, marFbm( vec2( mar_t * 0.035 + cresta * 5.3, cresta * 3.1 ) ) );
  float zona = smoothstep( 3.0, 8.0, mar_off ) * ( 1.0 - smoothstep( 34.0, 58.0, mar_off ) );
  float burbujas = marFbm( vec2( mar_t * 0.7, mar_off * 0.9 + uTiempo * 0.7 ) );
  rompe = zona * tramo * ( smoothstep( 0.0, 0.05, w ) * ( 1.0 - smoothstep( 0.05, 0.55, w ) ) ) * smoothstep( 0.2, 0.62, burbujas + 0.42 * ( 1.0 - w ) );
}
float orla = marFbm( vec2( mar_t * 1.1, mar_off * 1.3 - uTiempo * 0.25 ) );
float resaca = ( 1.0 - smoothstep( 0.0, 1.7, desde ) ) * smoothstep( 0.2, 0.55, orla + 0.35 * ( 1.0 - smoothstep( 0.0, 0.5, desde ) ) );
float encaje = ( 1.0 - smoothstep( 1.5, 9.0, desde ) ) * smoothstep( 0.6, 0.72, orla ) * 0.55;
float espuma = clamp( max( rompe, max( resaca, encaje ) ), 0.0, 1.0 );
diffuseColor.rgb = mix( aguaCol, vec3( 0.86, 0.89, 0.9 ), espuma );
diffuseColor.a = smoothstep( 0.0, 0.35, desde ) * mix( 0.3 + 0.7 * ( 1.0 - exp( - max( vMar.z, 0.0 ) * 1.7 ) ), 0.96, espuma );
if ( diffuseColor.a < 0.004 ) discard;`;

const NORMAL = /* glsl */ `
{
  vec2 p = vMarLocal.xz;
  vec2 q = p + 2.6 * vec2( marRuido( p * 0.06 ), marRuido( p * 0.06 + 19.0 ) );
  vec2 mar = vec2( ${RUMBO_MAR.x.toFixed(4)}, ${RUMBO_MAR.z.toFixed(4)} );
  vec2 lado = vec2( - mar.y, mar.x );
  vec2 pend = marOla( q, - mar, 15.0, 0.16, 1.7, 0.0 )
    + marOla( q, normalize( - mar + 0.35 * lado ), 8.3, 0.075, 2.2, 1.3 )
    + marOla( q, normalize( - mar - 0.55 * lado ), 4.7, 0.04, 1.8, 4.1 )
    + marOla( q, normalize( - mar + 1.2 * lado ), 2.6, 0.02, 1.4, 2.2 )
    + marOla( q, normalize( - mar - 1.7 * lado ), 1.25, 0.009, 1.0, 0.7 )
    + marOla( q, normalize( mar * 0.4 + lado ), 0.62, 0.0036, 0.8, 5.2 );
  // en la orilla el agua queda casi lisa
  pend *= uOlas * smoothstep( -1.0, 14.0, vMar.x ) * ( 1.0 - 0.7 * espuma );
  vec3 olaMundo = normalize( ( vec4( - pend.x, 1.0, - pend.y, 0.0 ) * marGiroInv ).xyz );
  normal = normalize( ( viewMatrix * vec4( olaMundo, 0.0 ) ).xyz );
}`;

const REFLEJO = `
#include <emissivemap_fragment>
{
${MAR_REFLEJO_GLSL}
}`;

function createMar(colores: NonNullable<Escenario["mar"]>): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.2,
    metalness: 0,
    transparent: true,
    depthWrite: false,
  });
  const uniforms = {
    uTiempo: { value: 12 },
    uSomera: { value: new THREE.Color(colores.somera) },
    uHonda: { value: new THREE.Color(colores.honda) },
    uOlas: { value: colores.olas },
    uMarGiro: { value: new THREE.Matrix4() },
    zenith: cieloUniforms.zenith,
    horizon: cieloUniforms.horizon,
    sunDir: cieloUniforms.sunDir,
    day: cieloUniforms.day,
  };
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      `attribute vec3 mar;\nvarying vec3 vMar;\nvarying vec3 vMarLocal;\nvarying vec3 vMarMundo;\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvMar = mar;\nvMarLocal = transformed;\nvMarMundo = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
      );
    shader.fragmentShader = conLuzDeMar(
      `uniform mat4 uMarGiro;\n#define marGiroInv uMarGiro\n${CABECERA}\n${shader.fragmentShader}`
        .replace("#include <map_fragment>", COLOR)
        .replace(
          "#include <roughnessmap_fragment>",
          "float roughnessFactor = mix( mix( roughness, 0.42, smoothstep( 40.0, 500.0, length( vViewPosition ) ) ), 0.9, espuma );",
        )
        .replace("#include <normal_fragment_maps>", NORMAL)
        .replace("#include <emissivemap_fragment>", REFLEJO),
    );
  };
  material.customProgramCacheKey = () => "mar";
  return material;
}

const SIN_OCLUSION = { noAO: true };

export function Mar({ animado }: { animado: boolean }) {
  const { escenario, bioma, giro } = useEscenarioVisto(),
    { mar } = bioma;
  if (!escenario.mar || !mar) return null;
  if (mar.oleaje) return <MarAbierto key={bioma.id} animado={animado} colores={escenario.mar} />;
  return mar.orilla ? (
    <Lamina
      key={bioma.id}
      animado={animado}
      colores={escenario.mar}
      nivel={mar.nivel}
      orilla={mar.orilla}
      bioma={bioma}
      giro={giro}
    />
  ) : null;
}

function Lamina({
  animado,
  colores,
  nivel,
  orilla,
  bioma,
  giro,
}: {
  animado: boolean;
  colores: NonNullable<Escenario["mar"]>;
  nivel: number;
  orilla: (t: number) => number;
  bioma: Bioma;
  giro: ReturnType<typeof useEscenarioVisto>["giro"];
}) {
  const invalidate = useThree((s) => s.invalidate);
  const geometry = useMemo(
    () => marGeometry({ nivel, orilla }, bioma.height),
    [nivel, orilla, bioma],
  );
  const material = useMemo(() => createMar(colores), [colores]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  const uniforms = material.userData.uniforms as {
    uTiempo: { value: number };
    uMarGiro: { value: THREE.Matrix4 };
  };
  // `vector * matriz` en GLSL es la transpuesta: con el giro inverso acá, la normal pasa del paisaje al mundo.
  useEffect(() => {
    uniforms.uMarGiro.value.makeRotationY(-giroRad(giro));
    invalidate();
  }, [uniforms, giro, invalidate]);
  useOleaje(animado, uniforms.uTiempo);
  return (
    <mesh
      geometry={geometry}
      material={material}
      rotation-y={giroRad(giro)}
      renderOrder={-0.5}
      userData={SIN_OCLUSION}
      raycast={() => null}
    />
  );
}

import * as THREE from "three";

/**
 * Sombra lejana: el mapa de sombras del sol se concentra en la casa (±20 m), así que lo que está más allá no proyectaba ninguna. En
 * los entornos con construcciones y piedras alrededor se suma otro mapa, más grande y menos fino, que cubre el lugar entero. Es quieto:
 * se dibuja una vez y se rehace solo si se mueve el sol o cambia lo que hay (ver `SombraLejana.tsx`).
 *
 * Lo leen el terreno, las piedras, el pueblo y los pastos. Cerca de la casa manda el mapa de siempre y de ahí en más, este.
 */

/**
 * Un mapa de un solo punto para cuando no hay sombra lejana. Aunque el sombreado no lo lea, la placa exige que la textura
 * enchufada sea de profundidad: sin ninguna, el navegador saltea el dibujo entero y el suelo desaparece.
 */
export const SIN_SOMBRA = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
SIN_SOMBRA.compareFunction = THREE.LessEqualCompare;
SIN_SOMBRA.minFilter = SIN_SOMBRA.magFilter = THREE.LinearFilter;
SIN_SOMBRA.needsUpdate = true;

export const lejana = {
  uLejana: { value: SIN_SOMBRA },
  /** Del mundo al mapa: (x, y) de 0 a 1 y la profundidad. */
  uLejanaM: { value: new THREE.Matrix4() },
  /** 0 = no hay sombra lejana. */
  uLejanaHay: { value: 0 },
  /** Cuánto se separa de una cara de canto a la luz el punto que se mide (m), para que no se dé sombra a sí misma. */
  uLejanaAire: { value: 0.2 },
  /** Hacia dónde está la luz con la que se dibujó. */
  uLejanaSol: { value: new THREE.Vector3(0, 1, 0) },
};

/* ------------------------------------------------------------------------------------------------ lo que da sombra */

export type Proyecta = { malla: THREE.Mesh; material: THREE.Material };
const proyectan = new Set<Proyecta>();
let version = 0;
/** Lo que hoy da sombra, y un número que cambia cuando cambia. */
export const loQueProyecta = () => ({ lista: proyectan, version });
export const cambioLaSombra = () => void version++;
/** Suma una malla (o muchas copias de una) a la sombra lejana. Devuelve cómo sacarla. */
export function proyectar(malla: THREE.Mesh, material: THREE.Material = MACIZO): () => void {
  const p = { malla, material };
  proyectan.add(p);
  version++;
  return () => {
    proyectan.delete(p);
    version++;
  };
}
/** Para lo macizo: por las dos caras y apenas corrido hacia atrás. */
export const MACIZO = new THREE.MeshDepthMaterial({
  side: THREE.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: 1.5,
  polygonOffsetUnits: 3,
});

/* ------------------------------------------------------------------------------------------------ cómo se lee */

const LEER = /* glsl */ `
uniform highp sampler2DShadow uLejana;
uniform float uLejanaHay;
float solDesde( vec3 p ) {
  vec2 q = abs( p.xy - 0.5 ) * 2.0;
  float cubre = uLejanaHay * ( 1.0 - smoothstep( 0.9, 0.99, max( q.x, q.y ) ) );
  if ( cubre <= 0.0 || p.z >= 1.0 ) return 1.0;
  vec2 k = 1.15 / vec2( textureSize( uLejana, 0 ) );
  float luz = texture( uLejana, p ) * 0.28
    + ( texture( uLejana, p + vec3( k.x, 0.4 * k.y, 0.0 ) ) + texture( uLejana, p + vec3( - 0.4 * k.x, k.y, 0.0 ) )
    + texture( uLejana, p + vec3( - k.x, - 0.4 * k.y, 0.0 ) ) + texture( uLejana, p + vec3( 0.4 * k.x, - k.y, 0.0 ) ) ) * 0.18;
  return mix( 1.0, luz, cubre );
}`;

const VERTICE = /* glsl */ `
uniform mat4 uLejanaM;
uniform float uLejanaAire;
uniform vec3 uLejanaSol;`;
/** El punto en el mapa, separado de la superficie: nada si la luz le da de frente, más cuanto más de canto. */
const DONDE = /* glsl */ `
{
  vec4 enElLugar = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    enElLugar = instanceMatrix * enElLugar;
  #endif
  enElLugar = modelMatrix * enElLugar;
  #ifndef LEJANA_SUELO
    vec3 afueraDeLaCara = normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz );
    float deFrente = dot( afueraDeLaCara, uLejanaSol );
    enElLugar.xyz += afueraDeLaCara * uLejanaAire * sqrt( max( 0.0, 1.0 - deFrente * deFrente ) );
  #endif
  vLejana = ( uLejanaM * enElLugar ).xyz;
}`;
/** Una planta entera, medida un poco por encima del pie: a la sombra o al sol, sin rayas en las hojas. */
const LA_PLANTA = /* glsl */ `
{
  vec4 pie = vec4( 0.0, 0.0, 0.0, 1.0 );
  #ifdef USE_INSTANCING
    pie = instanceMatrix * pie;
  #endif
  vSolPlanta = uLejanaHay > 0.0 ? solDesde( ( uLejanaM * ( modelMatrix * pie + vec4( 0.0, 0.45, 0.0, 0.0 ) ) ).xyz ) : 1.0;
}`;

/** Dentro del mapa de sombras del sol manda ese. */
const CERCA = /* glsl */ `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  vec2 cercaQ = abs( vDirectionalShadowCoord[ 0 ].xy / vDirectionalShadowCoord[ 0 ].w - 0.5 );
  float deLejos = smoothstep( 0.4, 0.495, max( cercaQ.x, cercaQ.y ) );
#else
  float deLejos = 1.0;
#endif`;

const LUZ_DIRECTA = "getDirectionalLightInfo( directionalLight, directLight );";
/**
 * Suma la sombra lejana a un material (se llama desde su `onBeforeCompile`, después de los demás retoques). `planta`: se mide una
 * vez por copia, en el vértice. `suelo`: recibe pero no proyecta, así que no hace falta separarse de él.
 */
export function conSombraLejana(
  shader: THREE.WebGLProgramParametersWithUniforms,
  o: { planta?: boolean; suelo?: boolean } = {},
) {
  Object.assign(shader.uniforms, lejana);
  const varying = o.planta ? "varying float vSolPlanta;" : "varying vec3 vLejana;";
  shader.vertexShader =
    `${o.suelo ? "#define LEJANA_SUELO\n" : ""}precision highp sampler2DShadow;\n${VERTICE}\n${o.planta ? LEER : ""}\n${varying}\n${shader.vertexShader}`.replace(
      "#include <fog_vertex>",
      `#include <fog_vertex>\n${o.planta ? LA_PLANTA : DONDE}`,
    );
  const luces = shader.fragmentShader.includes("#include <lights_fragment_begin>")
    ? THREE.ShaderChunk.lights_fragment_begin
    : "";
  shader.fragmentShader =
    `precision highp sampler2DShadow;\n${o.planta ? "" : LEER}\n${varying}\n${shader.fragmentShader}`
      .replace("#include <lights_fragment_begin>", luces)
      .replace(
        "IncidentLight directLight;",
        `IncidentLight directLight;\n${CERCA}\nfloat solLejano = mix( 1.0, ${o.planta ? "vSolPlanta" : "solDesde( vLejana )"}, deLejos );`,
      )
      .replaceAll(LUZ_DIRECTA, `${LUZ_DIRECTA}\n\t\tdirectLight.color *= solLejano;`);
}

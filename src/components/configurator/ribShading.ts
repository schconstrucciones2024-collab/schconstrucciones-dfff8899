import * as THREE from "three";

/** Perfil de una chapa: paso y alto del nervio (m). Los nervios arrancan en la fase 0 (ver el atributo `fase`). */
export type RibProfile = { perfil: "trapezoidal" | "acanalada"; paso: number; alto: number };

/**
 * Área bajo el perfil (en altos de nervio por paso) desde la fase 0 hasta `x`: el mismo dibujo que arman `roofMeshes` y
 * `sheetProfile`, ya integrado. Con su segunda diferencia sale, sin muestrear, la pendiente promedio alrededor de un punto.
 */
const AREA_GLSL = {
  trapezoidal: `float p = fract( x ), sube = clamp( p - 0.3, 0.0, 0.2 ), baja = clamp( p - 0.8, 0.0, 0.2 );
            return 0.5 * floor( x ) + 2.5 * ( sube * sube - baja * baja ) + max( p - 0.5, 0.0 );`,
  acanalada: "return 0.5 * x - 0.0795775 * sin( 6.2831853 * x );",
} as const;
/**
 * Cuánto de la chapa sube y cuánto baja, desde la fase 0 hasta `x`: la diferencia entre dos puntos dice cuánto de un píxel cae en cada flanco.
 * `ancho`: lo que ocupa cada uno en un paso entero.
 */
const FLANCOS = {
  trapezoidal: {
    ancho: "0.2",
    glsl: `float p = fract( x );
            return 0.2 * floor( x ) + vec2( clamp( p - 0.3, 0.0, 0.2 ), clamp( p - 0.8, 0.0, 0.2 ) );`,
  },
  acanalada: {
    ancho: "0.5",
    glsl: "return 0.5 * floor( x ) + vec2( min( fract( x ), 0.5 ), max( fract( x ) - 0.5, 0.0 ) );",
  },
} as const;

/** Alto en píxeles de la imagen que se está dibujando. Lo actualiza `medirPantalla` justo antes de dibujar cada chapa. */
const altoPantalla = { value: 800 };
const tamano = new THREE.Vector2();
/** Para el `onBeforeRender` de las mallas con `ribShading`. */
export const medirPantalla = (gl: THREE.WebGLRenderer) => {
  altoPantalla.value = gl.getRenderTarget()?.height ?? gl.getDrawingBufferSize(tamano).y;
};
/**
 * Separación en pantalla entre dos nervios (píxeles). `relieve`: por debajo de la primera la chapa se aplana, para que los cantos de
 * los nervios no titilen; por encima de la segunda tiene todo su relieve. `luz`: lo mismo para la inclinación de cada cara; donde se pierde, quedan
 * líneas más claras y más oscuras. `lineas`: y por debajo de estas, un tono parejo.
 */
const DISTINGUE = { relieve: [7, 13], luz: [6, 13], lineas: [2.8, 4.5] } as const;

/**
 * El techo se arma con chapas de alrededor de un metro de ancho, una montada sobre la otra. De lejos, cuando los nervios ya no se distinguen, eso es
 * lo que le da escala: cada chapa tiene apenas otro tono y en el solape queda una línea fina. `nervios`: cuántos entran en una chapa; `linea`: ancho de
 * la línea, en chapas; `tono`: cuánto cambia el brillo de una a otra.
 */
const HOJA = { nervios: 10, linea: 0.014, tono: 0.07, sombra: 0.5 } as const;

/** Parte del ancho que ocupa cada flanco del nervio, para la pendiente de lo que se ve de lejos. */
const FLANCO = { trapezoidal: 0.2, acanalada: 0.4 } as const;
/** GLSL: de 0 a 1 a medida que los nervios se juntan. `pasos`: cuántos abarca un píxel. */
const entre = (cual: "luz" | "lineas", pasos: string) =>
  `smoothstep( ${(1 / DISTINGUE[cual][1]).toFixed(3)}, ${(1 / DISTINGUE[cual][0]).toFixed(3)}, ${pasos} )`;

/**
 * Luz de una chapa nervada. La geometría trae los nervios, pero la normal se calcula en cada píxel promediando la pendiente del
 * perfil en lo que ese píxel abarca: de cerca se ve cada cara del nervio, más lejos quedan como líneas finas y al final se funden
 * en un gris parejo, sin titilar ni formar dibujos (moiré).
 *
 * La geometría lleva `fase` (posición a lo ancho, en pasos), `nervio` (altura sobre el valle, m) y `normalLlana` (normal del
 * faldón sin nervios; achicada en los cierres, que se dibujan con su propia normal). `across` es el eje del objeto que cruza los
 * nervios. La malla necesita `onBeforeRender={medirPantalla}`.
 */
export function ribShading({ perfil, paso, alto }: RibProfile, across: "x" | "z") {
  const key = `chapa-${perfil}-${paso}-${alto}-${across}`,
    flanco = (alto / (paso * FLANCO[perfil])).toFixed(4),
    eje = across === "x" ? "vec3( 1.0, 0.0, 0.0 )" : "vec3( 0.0, 0.0, 1.0 )";
  return {
    customProgramCacheKey: () => key,
    onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.altoPantalla = altoPantalla;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          attribute float fase;
          attribute float nervio;
          attribute vec3 normalLlana;
          uniform float altoPantalla;
          varying float vFase;
          varying float vPlano;
          varying vec3 vNormalLlana;
          varying vec3 vCruce;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vPlano = 0.0;
          if ( isPerspectiveMatrix( projectionMatrix ) ) {
            // separación entre dos nervios en la pantalla, en píxeles
            vec3 aca = ( modelViewMatrix * vec4( transformed, 1.0 ) ).xyz;
            vec3 cruza = normalMatrix * ${eje} * ${paso.toFixed(3)}, corre = normalize( cross( vNormalLlana, cruza ) ) * ${paso.toFixed(3)};
            vec2 o = aca.xy / aca.z, a = ( aca.xy + cruza.xy ) / ( aca.z + cruza.z ) - o, b = ( aca.xy + corre.xy ) / ( aca.z + corre.z ) - o;
            float separa = abs( a.x * b.y - a.y * b.x ) / max( length( b ), 0.00001 ) * projectionMatrix[ 1 ][ 1 ] * 0.5 * altoPantalla;
            vPlano = 1.0 - smoothstep( ${DISTINGUE.relieve[0].toFixed(1)}, ${DISTINGUE.relieve[1].toFixed(1)}, separa );
            transformed.y -= nervio * vPlano;
          }`,
        )
        .replace(
          "#include <defaultnormal_vertex>",
          `#include <defaultnormal_vertex>
          vFase = fase;
          vNormalLlana = normalMatrix * normalLlana;
          // La pendiente del nervio se mide en vertical: sobre un faldón inclinado pesa un poco menos.
          vCruce = normalMatrix * ${eje} * normalLlana.y;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying float vFase;
          varying float vPlano;
          varying vec3 vNormalLlana;
          varying vec3 vCruce;
          float areaNervio( float x ) { ${AREA_GLSL[perfil]} }
          vec2 flancosNervio( float x ) { ${FLANCOS[perfil].glsl} }
          // Pendiente media de lo que se ve: los flancos que miran a la cámara ocupan más lugar que los que le dan la espalda.
          float pendienteVista( float t ) {
            float a = max( 0.0, 1.0 - ${flanco} * t ), b = max( 0.0, 1.0 + ${flanco} * t );
            return ${flanco} * ( a - b ) / ( ${((1 - 2 * FLANCO[perfil]) / FLANCO[perfil]).toFixed(4)} + a + b );
          }`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          {
            float hoja = vFase / ${HOJA.nervios.toFixed(1)}, w = max( fwidth( hoja ), 0.0002 );
            // cuánto de lo que abarca un píxel cae en la línea del solape
            vec2 borde = vec2( hoja - 0.5 * w, hoja + 0.5 * w ), suma = floor( borde ) * ${HOJA.linea} + min( fract( borde ), ${HOJA.linea} );
            float solape = ( suma.y - suma.x ) / w, azar = fract( sin( floor( hoja ) * 12.9898 + 4.1 ) * 43758.5453 );
            diffuseColor.rgb *= ( 1.0 + ${HOJA.tono} * ( azar - 0.5 ) ) * ( 1.0 - ${HOJA.sombra} * solape );
            // Con los nervios muy juntos, inclinar la normal en cada píxel dejaba un punteado. Ahí cada flanco es una línea más clara o más oscura
            // que el valle, según cómo le da el sol: así se promedia bien.
            #if NUM_DIR_LIGHTS > 0
              float abarca = max( 1.5 * fwidth( vFase ), 0.0001 ), juntos = length( vec2( dFdx( vFase ), dFdy( vFase ) ) ), lineas = ${entre("luz", "juntos")};
              if ( lineas > 0.0 && dot( vNormalLlana, vNormalLlana ) > 0.25 ) {
                vec2 parte = ( flancosNervio( vFase + 0.5 * abarca ) - flancosNervio( vFase - 0.5 * abarca ) ) / abarca;
                parte = mix( parte, vec2( ${FLANCOS[perfil].ancho} ), ${entre("lineas", "juntos")} );
                vec3 sol = directionalLights[ 0 ].direction, llana = normalize( vNormalLlana ), lado = vCruce * ${flanco};
                vec2 cara = vec2( dot( normalize( llana - lado ), sol ), dot( normalize( llana + lado ), sol ) );
                diffuseColor.rgb *= 1.0 + lineas * dot( parte, ( 0.5 + max( cara, 0.0 ) ) / ( 0.5 + max( dot( llana, sol ), 0.0 ) ) - 1.0 );
              }
            #endif
          }`,
        )
        .replace(
          "#include <normal_fragment_begin>",
          THREE.ShaderChunk.normal_fragment_begin.replace(
            "vec3 normal = normalize( vNormal );",
            `vec3 normal = normalize( vNormal );
            if ( dot( vNormalLlana, vNormalLlana ) > 0.25 ) {
              vec3 llana = normalize( vNormalLlana ), ojo = normalize( vViewPosition );
              float canto = abs( dot( llana, ojo ) );
              // Lo que abarca un píxel a lo ancho de los nervios, en pasos. El promedio pesa más el centro que los bordes, para que las
              // líneas en diagonal no se vean punteadas; de canto los nervios se tapan entre sí y abarca un poco más.
              vec2 corre = vec2( dFdx( vFase ), dFdy( vFase ) );
              float entre = length( corre );
              float ancho = clamp( ( 0.9 + 0.04 / ( canto + 0.04 ) ) * ( abs( corre.x ) + abs( corre.y ) ), 0.03, 4.0 );
              float x = fract( vFase );
              float pendiente = ( areaNervio( x + ancho ) - 2.0 * areaNervio( x ) + areaNervio( x - ancho ) ) * ${(alto / paso).toFixed(4)} / ( ancho * ancho );
              pendiente *= 1.0 - ${entre("luz", "entre")};
              pendiente += vPlano * pendienteVista( dot( vCruce, ojo ) / max( canto, 0.05 ) );
              normal = normalize( llana - vCruce * pendiente );
              // Los nervios que ya no se distinguen reparten el brillo: de lejos el metal se ve más mate.
              roughnessFactor = mix( roughnessFactor, max( roughnessFactor, 0.75 ), smoothstep( 0.15, 0.6, entre ) );
            }`,
          ),
        );
    },
  };
}

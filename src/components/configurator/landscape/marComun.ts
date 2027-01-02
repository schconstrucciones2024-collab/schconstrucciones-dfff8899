import * as THREE from "three";
import { NUBES_MEDIAS_GLSL } from "@/lib/nubesMedias";
import { CIELO_GLSL, NUBES_GLSL } from "../cieloUniforms";

/**
 * Lo que comparten el mar de la costa de médanos (`Mar.tsx`) y el mar abierto (`MarAbierto.tsx`): el reflejo del cielo de la hora y la
 * bruma. Los dos son `MeshStandardMaterial`: el mismo sol, la misma niebla y la misma postproducción que el resto de la escena.
 */

/**
 * Uniforms del cielo y función `marCielo( dirección, lejos )`: el cielo del domo, con el halo del sol y las nubes. De cerca se refleja cada nube;
 * de lejos (`lejos` = 1), cada píxel junta miles de olas que miran a lugares distintos y queda el promedio.
 */
export const MAR_CIELO_GLSL = /* glsl */ `
uniform vec3 sunDir;
${CIELO_GLSL}
${NUBES_GLSL}
${NUBES_MEDIAS_GLSL}
vec3 marCielo( vec3 d, float lejos ) {
  vec3 col = cieloBase( d ), medias = conNubesMedias( col, d.y );
  return lejos < 1.0 ? mix( conNubes( col, d ), medias, lejos ) : medias;
}`;

/**
 * Reflejo del cielo, en lugar del entorno genérico: el horizonte del mar queda más oscuro que el del cielo, como se ve en la playa.
 * Usa `espuma` (0–1) y `vMarMundo`; deja en `fresnel` cuánto refleja. `cielo`: qué altura del cielo (seno) refleja el mar lejano; cuanto más
 * picado, más alta, y más azul se ve. `tope`: lo más que llega a reflejar. `desde`: qué altura refleja el agua de cerca, y `hasta`, a cuántos
 * metros ya es la del mar lejano.
 */
export const marReflejo = ({
  cielo,
  tope,
  desde = 0.1,
  hasta = 500,
}: {
  cielo: number;
  tope: number;
  desde?: number;
  hasta?: number;
}) => /* glsl */ `
  vec3 haciaMundo = normalize( vMarMundo - cameraPosition );
  vec3 normalMundo = normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
  vec3 rebote = reflect( haciaMundo, normalMundo );
  // a lo lejos cada píxel promedia muchas olas: refleja una franja más alta del cielo
  float hastaAca = length( vViewPosition );
  rebote.y = max( abs( rebote.y ), mix( ${desde.toFixed(2)}, ${cielo.toFixed(2)}, smoothstep( 30.0, ${hasta.toFixed(1)}, hastaAca ) ) );
  float rasante = 1.0 - max( dot( - haciaMundo, normalMundo ), 0.0 );
  float fresnel = min( 0.02 + 0.98 * pow( rasante, 5.0 ), ${tope.toFixed(2)} ) * ( 1.0 - espuma );
  totalEmissiveRadiance += marCielo( normalize( rebote ), smoothstep( 20.0, 90.0, hastaAca ) ) * fresnel;
  diffuseColor.rgb *= 1.0 - fresnel;`;

/** El reflejo del cielo ya está sumado: del entorno solo queda la luz difusa. Y la bruma se come menos el mar que la tierra. */
export const conLuzDeMar = (fragment: string): string =>
  fragment
    .replace(
      "#include <lights_fragment_maps>",
      "#include <lights_fragment_maps>\n#if defined( RE_IndirectSpecular )\n  radiance = vec3( 0.0 );\n#endif",
    )
    // el horizonte se tiene que leer
    .replace(
      "#include <fog_fragment>",
      THREE.ShaderChunk.fog_fragment.replace(
        "gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );",
        "gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor * 0.5 );",
      ),
    );

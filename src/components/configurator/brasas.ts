import * as THREE from "three";
import type { PanelPatch } from "./pbr";

/** Ruido suave en tres dimensiones, de 0 a 1: la ceniza y las grietas siguen al trozo de carbón, sin costuras. */
const RUIDO = /* glsl */ `
float brasaAzar( vec3 p ) {
  p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float brasaRuido( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix(
    mix( mix( brasaAzar( i ), brasaAzar( i + vec3( 1, 0, 0 ) ), f.x ), mix( brasaAzar( i + vec3( 0, 1, 0 ) ), brasaAzar( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
    mix( mix( brasaAzar( i + vec3( 0, 0, 1 ) ), brasaAzar( i + vec3( 1, 0, 1 ) ), f.x ), mix( brasaAzar( i + vec3( 0, 1, 1 ) ), brasaAzar( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}`;

/**
 * Carbón encendido: el rojo asoma por las grietas y por los costados, y la ceniza lo tapa por arriba. La geometría trae `calor`
 * (0 a 1) por trozo; con 0 queda apagado.
 */
export const BRASAS: PanelPatch = {
  customProgramCacheKey: () => "brasas",
  onBeforeCompile: (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float calor;\nvarying vec4 vBrasa;\nvarying float vBrasaArriba;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvBrasa = vec4( position, calor );\nvBrasaArriba = objectNormal.y;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nvarying vec4 vBrasa;\nvarying float vBrasaArriba;${RUIDO}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float brasaTapa = brasaRuido( vBrasa.xyz * 95.0 ) * 0.6 + brasaRuido( vBrasa.xyz * 330.0 ) * 0.4 + 0.22 * vBrasaArriba;
        diffuseColor.rgb = mix( vec3( 0.014, 0.013, 0.012 ), vec3( 0.4, 0.385, 0.36 ), smoothstep( 0.3, 0.72, brasaTapa ) );`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float brasaRojo = vBrasa.w * ( 1.0 - smoothstep( 0.24, 0.66, brasaTapa ) );
        totalEmissiveRadiance += mix( vec3( 0.8, 0.07, 0.004 ), vec3( 3.6, 1.15, 0.17 ), brasaRojo ) * brasaRojo;`,
      );
  },
};

/** Ceniza: polvo gris con zonas más claras y restos de carbón molido; el borde se pierde de a manchas, no como un disco. */
export const CENIZA: PanelPatch = {
  customProgramCacheKey: () => "ceniza",
  onBeforeCompile: (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCeniza;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCeniza = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vCeniza;${RUIDO}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float cenizaGrano = brasaRuido( vCeniza * 60.0 ) * 0.55 + brasaRuido( vCeniza * 260.0 ) * 0.45;
        diffuseColor.rgb *= mix( 0.42, 1.12, smoothstep( 0.2, 0.7, cenizaGrano ) );
        diffuseColor.a = smoothstep( 0.0, 0.5, diffuseColor.a * 1.5 - cenizaGrano * 0.9 );`,
      );
  },
};

/** Color de la luz que dan las brasas. */
export const COLOR_BRASAS = "#ff9c55";

/** Leña: la que está en el brasero recibe desde abajo el resplandor de sus brasas. `piso`: altura del piso del hogar. */
export const lenaAlFuego = (piso: number): PanelPatch => ({
  customProgramCacheKey: () => "lena-al-fuego",
  onBeforeCompile: (shader) => {
    shader.uniforms.fuegoPiso = { value: piso };
    shader.uniforms.fuegoColor = { value: new THREE.Color(COLOR_BRASAS) };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float fuegoPiso;\nvarying vec2 vFuego;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFuego = vec2( position.y - fuegoPiso, - objectNormal.y );",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec3 fuegoColor;\nvarying vec2 vFuego;",
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += step( 0.0, vFuego.x ) * diffuseColor.rgb * fuegoColor * 3.0 * ( 0.3 + 0.7 * max( vFuego.y, 0.0 ) ) * exp( - vFuego.x * 9.0 );`,
      );
  },
});

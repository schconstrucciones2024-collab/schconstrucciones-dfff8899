import * as THREE from "three";

/**
 * El mapa de sombras guarda las caras de cada pieza que no miran al sol. En un muro esa es la de adentro, la misma en la que se apoyan el zócalo
 * y el piso: con el margen que necesita cualquier sombra para no mancharse a sí misma, en ese rincón quedaba una rayita de sol. Para el mapa de
 * sombras, y solo ahí, la cara se dibuja unos centímetros adentro del muro. `metros`: cuántos.
 */
function caraAdentro(metros: number): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial();
  m.customProgramCacheKey = () => `sombra-del-muro-${metros}`;
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>\n\ttransformed -= normal * ${metros.toFixed(3)};`,
    );
  };
  return m;
}
/** Para `customDepthMaterial`: el revestimiento interior de un muro exterior, y un tabique entero (más fino). */
export const SOMBRA_DEL_MURO = caraAdentro(0.07);
export const SOMBRA_DEL_TABIQUE = caraAdentro(0.035);

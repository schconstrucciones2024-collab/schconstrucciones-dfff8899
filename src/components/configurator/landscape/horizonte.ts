/**
 * El mar y la tierra lejanos llegan siempre hasta el horizonte. Sus mallas terminan a un kilómetro y medio: desde la orilla alcanza, pero desde
 * arriba el borde quedaba más bajo que el horizonte y en el medio se veía una franja gris. Lejos, cada punto sube de a poco hacia la altura de la
 * cámara, y el borde de la malla queda justo en el horizonte, mire de donde mire. El agua y el terreno suben igual, así la orilla no se abre.
 */

/** Entre qué distancias de la cámara sube (m). Termina apenas antes del límite de lo que la cámara dibuja. */
const DESDE = 450,
  HASTA = 1350;

export const ALTO_DEL_HORIZONTE_GLSL = /* glsl */ `
float haciaElHorizonte( vec3 mundo ) {
  float lejos = distance( mundo.xz, cameraPosition.xz );
  return max( cameraPosition.y - mundo.y, 0.0 ) * smoothstep( ${DESDE.toFixed(1)}, ${HASTA.toFixed(1)}, lejos ) * min( lejos / ${HASTA.toFixed(1)}, 1.0 );
}`;

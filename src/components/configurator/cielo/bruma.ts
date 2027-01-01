import { ShaderChunk } from "three";

/**
 * La bruma de los entornos está pegada al suelo, como la de verdad: entre los troncos da profundidad y las copas altas quedan con su color. La de
 * three es igual a cualquier altura: contra un cielo azul, los árboles de atrás se veían como fantasmas.
 */

/** A qué altura la bruma es un tercio de la del suelo (m). */
export const ALTO_BRUMA = 8;
/** Entre estas distancias (m) se vuelve pareja: los cerros y el borde del terreno se funden con el horizonte desde cualquier cámara. */
const PAREJA = [170, 420] as const;

const ORIGINAL = "vFogDepth = - mvPosition.z;";
/** Cuánta bruma hay, en promedio, entre la cámara y el punto; con `FogExp2` lo que cuenta es el cuadrado de la distancia. */
const POR_ALTURA = /* glsl */ `#ifdef FOG_EXP2
		float brumaOjo = max( cameraPosition.y, 0.0 ) / ${ALTO_BRUMA.toFixed(1)}, brumaAlla = max( cameraPosition.y + dot( mvPosition.xyz, viewMatrix[ 1 ].xyz ), 0.0 ) / ${ALTO_BRUMA.toFixed(1)}, brumaSube = brumaAlla - brumaOjo;
		float brumaMedia = abs( brumaSube ) < 0.01 ? exp( - brumaOjo ) : ( exp( - brumaOjo ) - exp( - brumaAlla ) ) / brumaSube;
		vFogDepth *= sqrt( mix( brumaMedia, 1.0, smoothstep( ${PAREJA[0].toFixed(1)}, ${PAREJA[1].toFixed(1)}, vFogDepth ) ) );
	#endif`;

/**
 * Cambia esa parte de three. Hay que llamarla antes de que se compile el primer material; repetirla no hace nada. Devuelve `false` si three cambió
 * por dentro: en ese caso la bruma es la pareja de siempre.
 */
export function instalarBruma(): boolean {
  const antes = ShaderChunk.fog_vertex;
  if (antes.includes(POR_ALTURA)) return true;
  if (!antes.includes(ORIGINAL)) return false;
  ShaderChunk.fog_vertex = antes.replace(ORIGINAL, () => `${ORIGINAL}\n	${POR_ALTURA}`);
  return true;
}

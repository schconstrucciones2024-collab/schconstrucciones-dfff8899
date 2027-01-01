import { ShaderChunk } from "three";

/**
 * El borde de una sombra es una franja que va de la luz a la sombra. three la saca de cinco lecturas del mapa de sombras, giradas de otra manera en
 * cada píxel: alcanza para el pasto, pero sobre un piso liso el borde quedaba con un peine de puntos. Acá, solo donde esas cinco no coinciden, se
 * toman ocho más. Fuera de esa franja no cuesta nada.
 */
const CINCO = `vogelDiskSample( 4, 5, phi ) * radius, shadowCoord.z ) )
				) * 0.2;`;
const TRECE = `${CINCO}
				if ( shadow > 0.0 && shadow < 1.0 ) {
					shadow *= 5.0;
					for ( int i = 0; i < 8; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 8, phi + 2.0 ) * radius, shadowCoord.z ) );
					shadow /= 13.0;
				}`;

/**
 * Cambia esa parte de three. Hay que llamarla antes de que se compile el primer material; repetirla no hace nada. Devuelve `false` si three cambió
 * por dentro: en ese caso las sombras son las de siempre.
 */
export function instalarPenumbra(): boolean {
  const antes = ShaderChunk.shadowmap_pars_fragment;
  if (antes.includes(TRECE)) return true;
  if (!antes.includes(CINCO)) return false;
  ShaderChunk.shadowmap_pars_fragment = antes.replace(CINCO, () => TRECE);
  return true;
}

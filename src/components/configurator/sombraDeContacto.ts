import { ShaderChunk } from "three";

/**
 * Borde de la sombra del sol según la distancia al objeto que la da.
 *
 * three difumina todas las sombras lo mismo (unos 5 cm en este visor), también las de lo que está apoyado o pegado. Por eso quedaba
 * una rayita de luz de ese ancho en los rincones en sombra, y las piezas finas (tapajuntas, solapas del siding, patas) casi no daban
 * sombra. En la realidad el borde se ablanda a medida que el objeto se aleja: acá, solo en los píxeles del borde, se mira qué parte
 * de la sombra viene de algo a más de unos 25 cm. Si es toda, queda el borde blando; si viene de algo pegado, el borde es nítido.
 * De paso, el borde blando suma las muestras opuestas a las de three: la trama de puntos del difuminado se nota mucho menos.
 *
 * En Windows esta cuenta se hace en todos los píxeles, también a pleno sol (`shadow` = 1), y después se elige con cuál quedarse. El compilador de
 * Direct3D puede elegir mal: con otro `if` igual puesto antes, sacó la condición `shadow < 1.0` y las piezas al sol quedaron blancas. Por eso
 * ninguna división de acá puede dar infinito (de ahí los `max`), y todo lo que se sume al borde de la sombra va adentro de este mismo `if`.
 */
const MARCA = "sch: sombra de contacto";

/** Distancia que ya cuenta como lejos, en veces el sesgo de la luz (que en este visor son 2 cm). */
const LEJOS = 12;
/** Ancho del borde nítido respecto del blando. */
const NITIDA = 0.3;
/**
 * Separación entre las muestras del borde nítido a lo largo del borde, en casilleros del mapa. Sumarlas en esa dirección borra los
 * escalones de la grilla, que si no cortan en rayitas la sombra fina de una moldura o un alféizar (ver `arribaDeSombras`).
 */
const A_LO_LARGO = 1.2;

const CODIGO = /* glsl */ `
				// ${MARCA}
				if ( shadow > 0.0 && shadow < 1.0 ) {
					float alLejos = shadowCoord.z + ${LEJOS.toFixed(1)} * shadowBias, sinLoCercano = 0.0, opuestas = 0.0, nitida = 0.0;
					vec2 haciaLaLuz = vec2( 0.0 );
					for ( int i = 0; i < 5; i ++ ) {
						vec2 corrido = vogelDiskSample( i, 5, phi ) * radius;
						float ida = texture( shadowMap, vec3( shadowCoord.xy + corrido, shadowCoord.z ) ), vuelta = texture( shadowMap, vec3( shadowCoord.xy - corrido, shadowCoord.z ) );
						sinLoCercano += texture( shadowMap, vec3( shadowCoord.xy + corrido, alLejos ) );
						opuestas += vuelta;
						haciaLaLuz += corrido * ( ida - vuelta );
					}
					float claro = length( haciaLaLuz );
					vec2 borde = vec2( - haciaLaLuz.y, haciaLaLuz.x ) / max( claro, 1e-6 ) * min( 1.0, claro / radius ) * texelSize * ${A_LO_LARGO.toFixed(1)};
					for ( int i = 0; i < 5; i ++ )
						nitida += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 5, phi ) * radius * ${NITIDA.toFixed(1)} + borde * ( float( i ) - 2.0 ), shadowCoord.z ) );
					float deLejos = clamp( ( 1.0 - sinLoCercano * 0.2 ) / max( 1.0 - shadow, 0.1 ), 0.0, 1.0 );
					shadow = mix( nitida * 0.2, 0.5 * shadow + 0.1 * opuestas, deLejos );
				}
`;

/** Fin de las cinco muestras de `getShadow` (la primera de las dos funciones con filtro que trae three; la otra es de luces puntuales). */
const ANCLA = ") * 0.2;";

/** Agrega el cálculo al fragmento de sombras de three. Si three cambia esa parte, lo devuelve igual y las sombras siguen como venían. */
export function conSombraDeContacto(chunk: string): string {
  if (chunk.includes(MARCA)) return chunk;
  const fin = chunk.indexOf(ANCLA),
    funcion = chunk.lastIndexOf("float getShadow(", fin);
  if (
    fin < 0 ||
    funcion < 0 ||
    !/sampler2DShadow shadowMap[\s\S]*float phi =[\s\S]*vogelDiskSample/.test(
      chunk.slice(funcion, fin),
    )
  )
    return chunk;
  const corte = fin + ANCLA.length;
  return chunk.slice(0, corte) + CODIGO + chunk.slice(corte);
}

/** Lo deja puesto para todos los materiales. Hay que llamarla antes de que se compile el primero; repetirla no hace nada. */
export function instalarSombraDeContacto() {
  ShaderChunk.shadowmap_pars_fragment = conSombraDeContacto(ShaderChunk.shadowmap_pars_fragment);
}

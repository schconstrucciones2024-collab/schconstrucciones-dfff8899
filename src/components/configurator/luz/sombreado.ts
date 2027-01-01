import { ShaderChunk } from "three";
import { GEOMETRY } from "@/config/geometry";
import { FLOOR_STEP } from "@/store/useConfigurator";

/**
 * Cómo usan los materiales la luz ambiente guardada en el espacio (`lib/volumenDeLuz.ts`). three ya trae un lugar para eso: si en la escena
 * hay un objeto con `isLightProbeGrid`, le pasa su textura a todos los materiales con luz. Acá se cambia qué hacen con ella:
 *
 * - la luz ambiente sale de ahí y no del mapa de reflejos, que es el mismo para toda la escena y alumbraba igual el fondo de un ambiente que
 *   el patio;
 * - el mapa de reflejos se ve solo donde se ve el cielo. Adentro, el piso lustrado refleja la claridad del propio ambiente.
 *
 * La textura guarda, para cada punto, la luz que recibe una cara que mira hacia cada uno de los seis lados. El primer punto es el de campo abierto:
 * la luz que recibe lo que está lejos de la casa. Si se prendieron las luces, lo que alumbran va en la segunda mitad. Los tres vectores de three
 * se usan así: `probesMin`, la esquina de la textura en el marco de la casa (la altura es siempre 0: en su lugar va la del piso de la planta
 * baja, más 10 por cada planta); `probesMax`, la distancia entre puntos y el coseno y el seno del giro de la casa; `probesResolution`, la
 * ganancia, cuánto se usa (0 = toda la escena como a campo abierto) y cuánto están prendidas las luces (menos de 0 = la textura no las tiene).
 */
const m = (v: number) => v.toFixed(3);
export const VOLUMEN_GLSL = /* glsl */ `
#ifdef USE_LIGHT_PROBES_GRID
uniform highp sampler3D probesSH;
uniform vec3 probesMin;
uniform vec3 probesMax;
uniform vec3 probesResolution;
// (ver "empacar" en lib/volumenDeLuz.ts)
struct LuzDelLugar { vec4 costados; vec4 arriba; vec4 abajo; };
LuzDelLugar luzAca;
LuzDelLugar luzAfuera;
LuzDelLugar luzDeLamparas;
vec3 alMarcoDeLaCasa( vec3 v ) {
  return vec3( probesMax.y * v.x + probesMax.z * v.z, v.y, probesMax.y * v.z - probesMax.z * v.x );
}
// A qué altura buscar la luz de un punto que está a la altura "y". Al pie de una pared, uno de los dos puntos de la textura entre los que cae está
// metido en el piso y trae la oscuridad de abajo de la casa: se sube hasta el primero que queda entero en el ambiente. Lo mismo contra el cielorraso,
// y al revés debajo del piso.
float alturaDeLuz( float y ) {
  float f = probesMax.x, plantas = floor( probesMin.y * 0.1 ), base = probesMin.y - 10.0 * plantas;
  if ( y < base - 0.01 ) return min( y, ( floor( ( base - ${m(GEOMETRY.slabThickness)} ) / f + 0.01 ) - 0.5 ) * f );
  float cual = min( floor( ( y - base + 0.01 ) / ${m(FLOOR_STEP)} ), plantas - 1.0 ), piso = base + cual * ${m(FLOOR_STEP)};
  float techo = piso + ( cual > plantas - 1.5 ? ${m(GEOMETRY.topWallHeight)} : ${m(GEOMETRY.wallHeight)} );
  return y > techo + 0.01 ? y : clamp( y, ( ceil( piso / f - 0.01 ) + 0.5 ) * f, ( floor( techo / f + 0.01 ) - 0.5 ) * f );
}
// Luz ambiente alrededor de un punto de la superficie. Se la busca un poco hacia afuera de la cara, para no tomar la del otro lado de la pared.
void buscarLuz( vec3 lugar, vec3 cara ) {
  ivec3 t = textureSize( probesSH, 0 );
  float capas = float( t.z / 3 ), alto = float( t.z ), fondo = probesResolution.z < 0.0 ? float( t.y ) : 0.5 * float( t.y );
  luzAfuera.costados = texelFetch( probesSH, ivec3( 0 ), 0 );
  luzAfuera.arriba = texelFetch( probesSH, ivec3( 0, 0, t.z / 3 ), 0 );
  luzAfuera.abajo = texelFetch( probesSH, ivec3( 0, 0, 2 * ( t.z / 3 ) ), 0 );
  luzAca = luzAfuera;
  luzDeLamparas = LuzDelLugar( vec4( 0.0 ), vec4( 0.0 ), vec4( 0.0 ) );
  vec3 p = alMarcoDeLaCasa( lugar + cara * probesMax.x ) - vec3( probesMin.x, 0.0, probesMin.z );
  p.y = alturaDeLuz( p.y );
  p /= probesMax.x;
  if ( probesResolution.y > 0.0 && all( greaterThan( p.xz, vec2( 0.0 ) ) ) && all( lessThan( p.xz, vec2( t.x, fondo ) ) ) && p.y < capas ) {
    vec3 q = vec3( p.x / float( t.x ), clamp( p.z, 0.5, fondo - 0.5 ) / float( t.y ), clamp( p.y, 0.5, capas - 0.5 ) / alto ), otro = vec3( 0.0, 0.0, 1.0 / 3.0 );
    luzAca.costados = mix( luzAfuera.costados, textureLod( probesSH, q, 0.0 ), probesResolution.y );
    luzAca.arriba = mix( luzAfuera.arriba, textureLod( probesSH, q + otro, 0.0 ), probesResolution.y );
    luzAca.abajo = mix( luzAfuera.abajo, textureLod( probesSH, q + 2.0 * otro, 0.0 ), probesResolution.y );
    if ( probesResolution.z > 0.0 ) {
      q.y += 0.5;
      luzDeLamparas.costados = probesResolution.z * textureLod( probesSH, q, 0.0 );
      luzDeLamparas.arriba = probesResolution.z * textureLod( probesSH, q + otro, 0.0 );
      luzDeLamparas.abajo = probesResolution.z * textureLod( probesSH, q + 2.0 * otro, 0.0 );
    }
  }
}
// Una cara toma la de los tres lados hacia los que mira (McTaggart, 2004). Los costados comparten el color; arriba y abajo tienen el suyo.
vec3 luzSobre( LuzDelLugar l, vec3 n ) {
  vec3 p = n * n;
  float medio = max( dot( l.costados, vec4( 0.25 ) ), 1e-6 );
  float costado = p.x * ( n.x > 0.0 ? l.costados.x : l.costados.y ) + p.z * ( n.z > 0.0 ? l.costados.z : l.costados.w );
  vec3 color = vec3( l.arriba.w, max( medio - 0.2126 * l.arriba.w - 0.0722 * l.abajo.w, 0.0 ) / 0.7152, l.abajo.w ) / medio;
  return PI * ( costado * color + p.y * ( n.y > 0.0 ? l.arriba.rgb : l.abajo.rgb ) );
}
// Toda la luz ambiente que recibe una cara que mira hacia "n" (en el marco de la casa).
vec3 luzDelLugar( vec3 n ) {
  vec3 l = probesResolution.x * luzSobre( luzAca, n );
  return probesResolution.z > 0.0 ? l + luzSobre( luzDeLamparas, n ) : l;
}
// Lo que refleja una superficie hacia "r": el cielo, tanto como se vea desde ahí, y la claridad de alrededor.
vec3 reflejoDelLugar( vec3 cielo, vec3 r ) {
  const vec3 brillo = vec3( 0.2126, 0.7152, 0.0722 );
  vec3 d = alMarcoDeLaCasa( r ), aca = probesResolution.x * luzSobre( luzAca, d ), afuera = probesResolution.x * luzSobre( luzAfuera, d );
  float cuanto = min( dot( aca, brillo ) / max( dot( afuera, brillo ), 1e-5 ), 1.0 );
  vec3 alrededor = aca * ( 1.0 - cuanto ) + max( aca - afuera, 0.0 ) * cuanto;
  if ( probesResolution.z > 0.0 ) alrededor += luzSobre( luzDeLamparas, d );
  return cielo * cuanto + RECIPROCAL_PI * alrededor;
}
// La suma se hace más adelante, junto con los reflejos (ver lights_fragment_maps).
vec3 getLightProbeGridIrradiance( vec3 lugar, vec3 n ) { return vec3( 0.0 ); }
#endif
`;

const DIFUSA = "iblIrradiance += getIBLIrradiance( geometryNormal );",
  REFLEJO = "radiance += iblRadiance;",
  GANCHO = "irradiance += getLightProbeGridIrradiance( probeWorldPos, probeWorldNormal );";

const LUZ_DEL_LUGAR = /* glsl */ `
#if defined( USE_LIGHT_PROBES_GRID ) && defined( RE_IndirectDiffuse )
  buscarLuz( probeWorldPos, transformNormalByInverseViewMatrix( nonPerturbedNormal, viewMatrix ) );
  iblIrradiance += luzDelLugar( alMarcoDeLaCasa( probeWorldNormal ) );
#endif
`;

/**
 * Cambia esas partes de three. Hay que llamarla antes de que se compile el primer material; repetirla no hace nada. Devuelve `false` si three
 * cambió por dentro: en ese caso la luz ambiente sigue saliendo del mapa de reflejos, como siempre.
 */
export function instalarVolumen(): boolean {
  const {
    lightprobes_pars_fragment: pars,
    lights_fragment_begin: inicio,
    lights_fragment_maps: mapas,
  } = ShaderChunk;
  if (pars === VOLUMEN_GLSL) return true;
  if (
    !pars.includes("vec3 getLightProbeGridIrradiance( vec3 worldPos, vec3 worldNormal )") ||
    !inicio.includes(GANCHO) ||
    !mapas.includes(DIFUSA) ||
    !mapas.includes(REFLEJO)
  )
    return false;
  ShaderChunk.lightprobes_pars_fragment = VOLUMEN_GLSL;
  ShaderChunk.lights_fragment_maps =
    LUZ_DEL_LUGAR +
    mapas
      .replace(DIFUSA, () => `#ifndef USE_LIGHT_PROBES_GRID\n${DIFUSA}\n#endif`)
      .replace(
        REFLEJO,
        () => `#ifdef USE_LIGHT_PROBES_GRID
    iblRadiance = reflejoDelLugar( iblRadiance, transformDirectionByInverseViewMatrix( normalize( mix( reflect( - geometryViewDir, geometryNormal ), geometryNormal, pow4( material.roughness ) ) ), viewMatrix ) );
  #endif
  ${REFLEJO}`,
      );
  return true;
}

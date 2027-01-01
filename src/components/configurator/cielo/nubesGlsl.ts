/**
 * Sombreadores de las nubes. Primero se llenan dos texturas de ruido en tres dimensiones (la forma de las nubes y el detalle de sus
 * bordes) y después, para cada dirección del cielo, un rayo atraviesa la capa de nubes sumando la luz que dispersa cada tramo y la que
 * tapa. El resultado queda guardado en un mapa de medio cielo (ver `mapaDelCielo`) que leen el domo, los reflejos, los vidrios y el mar.
 *
 * El relleno del ruido mezcla Perlin y Worley como en «The Real-time Volumetric Cloudscapes of Horizon Zero Dawn» (A. Schneider, 2015).
 */

/** Azar por celda con enteros: da lo mismo en todas las placas. */
const AZAR = /* glsl */ `
uvec3 revolver( uvec3 v ) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 azar( ivec3 c, int n ) {
  return vec3( revolver( uvec3( ( c % n + n ) % n ) + uvec3( 17u, 59u, 113u ) * uint( n ) ) ) / 4294967295.0;
}`;

/** Una capa de la textura de ruido (con `DETALLE`, la de los bordes; si no, la de la forma). Se repite sin costuras en los tres ejes. */
export const RUIDO_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 salida;
uniform float capa;
${AZAR}
// 1 en el centro de cada burbuja, 0 en el borde
float burbujas( vec3 p, int n ) {
  p *= float( n );
  ivec3 c = ivec3( floor( p ) );
  vec3 f = fract( p );
  float cerca = 9.0;
  for ( int z = -1; z <= 1; z ++ ) for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
    ivec3 o = ivec3( x, y, z );
    vec3 v = vec3( o ) + azar( c + o, n ) - f;
    cerca = min( cerca, dot( v, v ) );
  }
  return 1.0 - clamp( sqrt( cerca ), 0.0, 1.0 );
}
float pendiente( ivec3 c, int n, vec3 v ) { return dot( normalize( azar( c, n ) * 2.0 - 1.0 ), v ); }
float ondas( vec3 p, int n ) {
  p *= float( n );
  ivec3 c = ivec3( floor( p ) );
  vec3 f = fract( p ), u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
  #define P( x, y, z ) pendiente( c + ivec3( x, y, z ), n, f - vec3( x, y, z ) )
  return mix(
    mix( mix( P( 0, 0, 0 ), P( 1, 0, 0 ), u.x ), mix( P( 0, 1, 0 ), P( 1, 1, 0 ), u.x ), u.y ),
    mix( mix( P( 0, 0, 1 ), P( 1, 0, 1 ), u.x ), mix( P( 0, 1, 1 ), P( 1, 1, 1 ), u.x ), u.y ), u.z );
}
float burbujasSumadas( vec3 p, int n ) {
  return burbujas( p, n ) * 0.625 + burbujas( p, n * 2 ) * 0.25 + burbujas( p, n * 4 ) * 0.125;
}
float llevar( float v, float a, float b, float c, float d ) { return c + ( v - a ) / ( b - a ) * ( d - c ); }
void main() {
  vec3 p = vec3( vUv, capa );
  #ifdef DETALLE
    salida = vec4( burbujasSumadas( p, 4 ), burbujasSumadas( p + 0.37, 9 ), 0.0, 1.0 );
  #else
    float onda = 0.0, peso = 0.5, total = 0.0;
    int n = 4;
    for ( int i = 0; i < 5; i ++ ) { onda += ondas( p, n ) * peso; total += peso; peso *= 0.5; n *= 2; }
    onda = clamp( onda / total * 1.15 + 0.5, 0.0, 1.0 );
    float bola = burbujasSumadas( p, 4 );
    // las ondas dan la conexión entre nubes y las burbujas, el contorno de coliflor
    float forma = clamp( llevar( onda, 0.0, 1.0, bola, 1.0 ), 0.0, 1.0 );
    salida = vec4( forma, onda, 0.0, 1.0 );
  #endif
}`;

export const PANTALLA_VERTEX = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`;

/**
 * Medio cielo en un cuadrado: el cenit en el centro y el horizonte en el borde (proyección octaédrica). Con `NUBES_APRETAR` queda más
 * detalle cerca del horizonte, que es adonde mira la cámara.
 */
export const MAPA_GLSL = /* glsl */ `
#define NUBES_APRETAR 0.78
vec2 mapaDelCielo( vec3 d ) {
  float y = max( d.y, 0.0 ), suma = abs( d.x ) + y + abs( d.z );
  float borde = 1.0 - pow( y / suma, NUBES_APRETAR );
  vec2 p = d.xz / max( abs( d.x ) + abs( d.z ), 1e-6 ) * borde;
  return vec2( p.x + p.y, p.x - p.y ) * 0.5 + 0.5;
}
vec3 direccionDelMapa( vec2 uv ) {
  vec2 e = uv * 2.0 - 1.0, p = vec2( e.x + e.y, e.x - e.y ) * 0.5;
  float borde = min( abs( p.x ) + abs( p.y ), 1.0 ), y = pow( 1.0 - borde, 1.0 / NUBES_APRETAR );
  p = p / max( borde, 1e-6 ) * ( 1.0 - y );
  return normalize( vec3( p.x, y, p.y ) );
}`;

/**
 * El rayo que atraviesa las nubes. Distancias en kilómetros; la cámara está en el suelo y la Tierra se curva debajo.
 * Salida: luz del sol dispersada (por unidad de sol), luz del cielo dispersada, cuánto deja pasar y a qué distancia está la nube.
 */
export const NUBES_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler3D;
in vec2 vUv;
out vec4 salida;
uniform sampler3D forma;
uniform sampler3D detalle;
uniform vec3 sol;
uniform vec2 viento;
uniform float cobertura;
uniform float evolucion;
uniform float muestra;
uniform float lado;
${MAPA_GLSL}
${AZAR}
#define PI 3.14159265
const float BASE = 1.2, TOPE = 2.7, DOBLE_RADIO = 12720.0;
float llevar( float v, float a, float b, float c, float d ) { return c + ( v - a ) / ( b - a ) * ( d - c ); }
// Distancia hasta la altura h mirando con seno de elevación y (la Tierra como parábola: exacto y estable a estas distancias).
float hastaAltura( float y, float h ) { return 2.0 * h / ( y + sqrt( y * y + 4.0 * h * ( 1.0 - y * y ) / DOBLE_RADIO ) ); }
float alturaDe( vec3 p ) { return p.y + dot( p.xz, p.xz ) / DOBLE_RADIO; }

// Cuántas nubes hay en cada lugar: grupos grandes con claros, y adentro de cada grupo, nubes sueltas.
float coberturaEn( vec2 p ) {
  vec2 q = p + viento;
  float grupos = texture( forma, vec3( q / 58.0 + 0.13, 0.31 ) ).g;
  float sueltas = texture( forma, vec3( mat2( 0.8, -0.6, 0.6, 0.8 ) * q / 15.0, 0.67 ) ).g;
  float c = 0.45 * grupos + 0.55 * sueltas;
  c = smoothstep( 0.66 - 0.18 * cobertura, 0.88 - 0.1 * cobertura, c );
  return c;
}
float densidad( vec3 p, float h, bool fina ) {
  float a = ( h - BASE ) / ( TOPE - BASE );
  if ( a <= 0.0 || a >= 1.0 ) return 0.0;
  float c = coberturaEn( p.xz );
  if ( c <= 0.02 ) return 0.0;
  vec3 q = vec3( p.x + viento.x, h + evolucion, p.z + viento.y );
  // base plana y copa redonda; donde hay más nube, más alta
  float alto = 0.2 + 0.8 * c, perfil = smoothstep( 0.0, 0.06, a ) * ( 1.0 - smoothstep( alto * 0.3, alto, a ) );
  float f = texture( forma, q / 2.6 ).r;
  float d = llevar( f * ( 0.35 + 0.65 * perfil ), 1.0 - c * perfil, 1.0, 0.0, 1.0 ) * smoothstep( 0.0, 0.1, perfil );
  if ( d <= 0.0 ) return 0.0;
  if ( fina ) {
    vec2 chico = texture( detalle, q / 0.78 ).rg;
    // abajo se deshilacha y arriba hace coliflor
    float borde = mix( 1.0 - chico.r, chico.r, clamp( a * 6.0, 0.0, 1.0 ) ) * 0.7 + 0.3 * chico.g;
    d = llevar( d, borde * 0.5, 1.0, 0.0, 1.0 );
    if ( d <= 0.0 ) return 0.0;
    float menudo = texture( detalle, q / 0.19 ).g;
    d = llevar( d, menudo * 0.2, 1.0, 0.0, 1.0 );
  }
  // el borde de un cúmulo es neto
  return smoothstep( 0.0, 0.22, d ) * ( 0.6 + 0.6 * a );
}
float hg( float c, float g ) { float g2 = g * g; return ( 1.0 - g2 ) / ( 4.0 * PI * pow( 1.0 + g2 - 2.0 * g * c, 1.5 ) ); }

#define TURBIA 34.0
#define CORTO 0.3
#define LIMPIO 4
// Camino óptico hacia el sol, con pasos cada vez más largos.
float haciaElSol( vec3 p, vec3 dir ) {
  float suma = 0.0, t = 0.0, paso = 0.045;
  for ( int i = 0; i < LUZ; i ++ ) {
    vec3 q = p + dir * ( t + paso * 0.5 );
    suma += densidad( q, alturaDe( q ), i < 3 ) * paso;
    t += paso;
    paso *= 1.85;
  }
  return suma * TURBIA;
}
void main() {
  // cada pasada mira por otro lado de cada punto del mapa: al promediarlas, los bordes quedan suaves
  vec3 d = direccionDelMapa( vUv + ( fract( 0.5 + muestra * vec2( 0.7548777, 0.5698403 ) ) - 0.5 ) / lado );
  salida = vec4( 0.0, 0.0, 1.0, 1.0 );
  if ( d.y <= 0.004 ) return;
  float t0 = hastaAltura( d.y, BASE ), t1 = min( hastaAltura( d.y, TOPE ), 110.0 );
  // Cada rayo arranca corrido, para que los pasos no dibujen capas. No al azar: puntos vecinos y pasadas seguidas se reparten el paso (ruido de
  // gradiente entrelazado, J. Jimenez, 2014, y sección áurea), así al leer el mapa se promedian y la nube no queda peluda.
  float azarDelPunto = fract( 52.9829189 * fract( dot( floor( vUv * lado ), vec2( 0.06711056, 0.00583715 ) ) ) + muestra * 0.61803399 );
  // Por el aire limpio se avanza a pasos largos, mirando solo la forma gruesa; al topar con una nube se vuelve uno atrás y se sigue con pasos cortos, así
  // se la encuentra justo en la superficie, que es donde está el relieve. "visto": hasta dónde ya se miró de cerca.
  float largo = ( t1 - t0 ) / float( PASOS ), paso = largo * CORTO, t = t0 + largo * azarDelPunto, visto = t0;
  float c = dot( d, sol );
  float deja = 1.0, luzSol = 0.0, luzCielo = 0.0, lejos = 0.0, peso = 0.0;
  int vacios = LIMPIO;
  for ( int i = 0; i < PASOS * 2; i ++ ) {
    if ( t > t1 ) break;
    vec3 p = d * t;
    float h = alturaDe( p );
    if ( vacios >= LIMPIO ) {
      if ( densidad( p, h, false ) > 0.0 ) { t = max( t - largo, visto ); vacios = 0; }
      else t += largo;
      continue;
    }
    float dens = densidad( p, h, true );
    vacios = dens > 0.0 ? 0 : vacios + 1;
    if ( dens > 0.0 ) {
      float a = ( h - BASE ) / ( TOPE - BASE ), tau = haciaElSol( p, sol );
      // rebotes adentro de la nube: cada uno llega más hondo y pierde dirección
      float brillo = 0.0, fuerza = 1.0, hondo = 1.0, dir = 1.0;
      for ( int k = 0; k < 4; k ++ ) {
        float fase = mix( hg( c, 0.8 * dir ), hg( c, -0.25 * dir ), 0.35 );
        brillo += fuerza * fase * exp( - tau * hondo );
        fuerza *= 0.72; hondo *= 0.3; dir *= 0.5;
      }
      float cuanto = dens * TURBIA * paso, pasa = exp( - cuanto );
      float aporte = deja * ( 1.0 - pasa );
      luzSol += aporte * brillo * 1.35;
      // del cielo llega más luz a lo que tiene menos nube encima; por abajo entra la que devuelve el suelo
      vec3 arriba = p + vec3( 0.0, 0.13, 0.0 ), masArriba = p + vec3( 0.0, 0.42, 0.0 );
      float encima = ( densidad( arriba, h + 0.13, false ) * 0.2 + densidad( masArriba, h + 0.42, false ) * 0.38 ) * TURBIA;
      luzCielo += aporte * ( 0.34 + 0.66 * exp( - encima * 0.22 ) );
      lejos += aporte * t; peso += aporte;
      deja *= pasa;
      if ( deja < 0.006 ) { deja = 0.0; break; }
    }
    t += paso;
    visto = t;
  }
  salida = vec4( luzSol, luzCielo, deja, peso > 0.0 ? lejos / peso : 40.0 );
}`;

/**
 * Respaldo para los equipos que no pueden calcular las nubes: las de una foto (ver `tools/paisaje/nubes.py`), guardadas en el mismo mapa. La
 * imagen es medio cielo en azimut y altura; arriba está la luz de la nube y abajo, lo que tapa. No tiene volumen: es una capa pintada.
 */
export const FOTO_FRAGMENT = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 salida;
uniform sampler2D foto;
${MAPA_GLSL}
void main() {
  vec3 d = direccionDelMapa( vUv );
  vec2 p = vec2( atan( d.z, d.x ) / 6.2831853, clamp( asin( d.y ) / 1.5707963, 0.001, 0.999 ) * 0.5 );
  float tapa = texture( foto, p ).r, clara = texture( foto, vec2( p.x, p.y + 0.5 ) ).r;
  clara = min( clara * clara, tapa );
  tapa *= smoothstep( 0.02, 0.14, d.y );
  clara = min( clara, tapa );
  salida = vec4( clara * 0.2, ( tapa - clara ) * 0.9 + clara * 0.35, 1.0 - tapa, 6.0 / max( d.y, 0.05 ) );
}`;

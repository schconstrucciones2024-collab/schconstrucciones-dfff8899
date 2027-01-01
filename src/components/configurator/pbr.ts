import * as THREE from 'three';
import {
  drawMaterial,
  materialTextureUrl,
  MATERIAL_BOARDS,
  MATERIAL_TABLAS,
  materialTile,
  type MaterialKind,
  type MaterialSet,
} from "@/config/materials";

export type PanelPatch = {
  onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => void;
  customProgramCacheKey: () => string;
};
type Bundle = {
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  aoMap: THREE.Texture;
} & PanelPatch;
const bundles = new WeakMap<THREE.Texture, Bundle>();
const tileRepeat = (kind: MaterialSet) =>
  materialTile(kind).map((lado) => 1 / lado) as [number, number];

/**
 * Reparto de una muestra sobre superficies grandes, para que la repetición no se note. En vez de repetir la imagen tal cual, el
 * visor decide qué parte de la muestra se ve en cada lugar:
 *  - `placas` (fenólico, baldosas): cada placa de la pared o del piso toma una de las `cols` × `rows` de la muestra, espejada o dada
 *    vuelta, cortando justo en las juntas;
 *  - `tablas` (pisos, machimbre, siding): cada una de las `n` tablas toma otra tabla de la muestra, corrida a lo largo;
 *  - `suelto` (revoques, hormigón, membrana, arena, pasto): sin juntas; cada zona lee la muestra desde otro punto y se funde con
 *    la de al lado. Lleva el doble de lecturas de textura, así que los celulares usan la repetición común.
 * `tono`: cuánto cambia el brillo de una pieza (o de una zona) a otra; `calor`, cuánto se va hacia el rosado o el pardo.
 */
type Reparto = (
  | { tipo: "placas"; cols: number; rows: number }
  | { tipo: "tablas"; n: number; vertical?: boolean; junta?: Junta }
  | { tipo: "suelto" }
) & { tono: number; calor?: number };
/**
 * Encuentro entre dos tablas, con medidas en metros. No está en la imagen: se calcula en cada píxel, así el relieve sigue al sol, las líneas son
 * netas de cerca y de lejos se funden en un tono parejo, sin titilar ni formar dibujos (moiré).
 *  - `solapa` (siding): cada tabla apoya sobre la de abajo y su canto sobresale `alto`; le hace sombra y, desde abajo, se le ve el canto.
 *    Cada `largo` metros, a tope con la siguiente;
 *  - `bisel` (machimbre, lambriz, piso): los dos cantos biselados y una luz entre tablas.
 */
type Junta =
  { forma: "solapa"; alto: number; largo: number } | { forma: "bisel"; bisel: number; luz: number };
const tablas = (kind: MaterialKind, tono: number, junta?: Junta, calor?: number): Reparto => {
  const b = MATERIAL_BOARDS[kind];
  return {
    tipo: "tablas",
    n: b?.boards ?? 1,
    ...(b?.vertical ? { vertical: true } : {}),
    ...(junta ? { junta } : {}),
    ...(calor ? { calor } : {}),
    tono,
  };
};
const REPARTO: Partial<Record<MaterialSet, Reparto>> = {
  chapones: { tipo: "placas", cols: 2, rows: 1, tono: 0.045, calor: 1 },
  ceramico: { tipo: "placas", cols: 2, rows: 2, tono: 0.02 },
  porcelanato: { tipo: "placas", cols: 2, rows: 2, tono: 0.008 },
  ceramicoAntideslizante: { tipo: "placas", cols: 2, rows: 2, tono: 0.025 },
  ceramicoBano: { tipo: "placas", cols: 1, rows: 2, tono: 0.006 },
  pisoPino: tablas("pisoPino", 0.09, { forma: "bisel", bisel: 0.0016, luz: 0.0008 }, 1),
  machimbre: tablas("machimbre", 0.11, { forma: "bisel", bisel: 0.005, luz: 0.0016 }, 1),
  lambriz: tablas("lambriz", 0.11, { forma: "bisel", bisel: 0.005, luz: 0.0016 }, 1),
  sidingModerno: tablas("sidingModerno", 0.015, { forma: "solapa", alto: 0.011, largo: 3.66 }),
  sidingRustico: tablas("sidingRustico", 0.05),
  sidingAllwood: tablas("sidingAllwood", 0.05),
  revoque: { tipo: "suelto", tono: 0.035 },
  revoqueFino: { tipo: "suelto", tono: 0.015 },
  hormigon: { tipo: "suelto", tono: 0.045 },
  membrana: { tipo: "suelto", tono: 0.03 },
  arena: { tipo: "suelto", tono: 0.05 },
  pasto: { tipo: "suelto", tono: 0.08 },
};

const HASH_GLSL = /* glsl */ `
vec3 panelHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yxz + 33.33 );
  return fract( ( q.xxy + q.yxx ) * q.zyx );
}`;

/** GLSL de `placas` y `tablas`: UV dentro de la muestra para la pieza en la que cae `uv`, si va espejada (x, y) y su tono (−1 a 1). */
const piezasGLSL = (r: Exclude<Reparto, { tipo: "suelto" }>) => /* glsl */ `${HASH_GLSL}
// Las derivadas se toman de la UV continua: al saltar de una pieza a otra no cambia el nivel de detalle.
vec2 panelUv( vec2 uv, out vec2 flip, out float tone ) {${
  r.tipo === "placas"
    ? `
  vec2 cells = vec2( ${r.cols.toFixed(1)}, ${r.rows.toFixed(1)} );
  vec2 cell = floor( uv * cells );
  vec3 h = panelHash( cell + 17.0 );
  vec3 k = panelHash( cell + 91.0 );
  vec2 local = fract( uv * cells );
  flip = vec2( h.y < 0.5 ? 1.0 : - 1.0, h.z < 0.5 ? 1.0 : - 1.0 );
  if ( flip.x < 0.0 ) local.x = 1.0 - local.x;
  if ( flip.y < 0.0 ) local.y = 1.0 - local.y;
  tone = h.x * 2.0 - 1.0;
  return ( min( floor( k.xy * cells ), cells - 1.0 ) + local ) / cells;`
    : `
  float n = ${r.n.toFixed(1)};
  vec2 q = uv${r.vertical ? ".yx" : ""};
  float fila = floor( q.y * n );
  vec3 h = panelHash( vec2( fila, 17.0 ) );
  vec3 k = panelHash( vec2( fila, 91.0 ) );
  float lado = h.z < 0.5 ? 1.0 : - 1.0;
  q = vec2( q.x * lado + h.y * 7.0, ( min( floor( h.x * n ), n - 1.0 ) + fract( q.y * n ) ) / n );
  flip = vec2( lado, 1.0 )${r.vertical ? ".yx" : ""};
  tone = k.x * 2.0 - 1.0;
  return q${r.vertical ? ".yx" : ""};`
}
}
`;

/** Lo que la junta les deja a la luz del sol y a la del ambiente. */
const JUNTA_GLSL = /* glsl */ `
float juntaSol = 1.0, juntaAire = 1.0;
// Cuánto de lo que abarca un píxel (w, en tablas) cae en una franja de ancho b al final de cada tabla.
float franjaDeJunta( float x, float w, float b ) {
  vec2 e = vec2( x - 0.5 * w, x + 0.5 * w ), c = floor( e ) * b + max( fract( e ) - 1.0 + b, 0.0 );
  return ( c.y - c.x ) / w;
}
`;
const num = (v: number) => v.toFixed(6);
/** GLSL de la junta: inclina `mapN` y calcula `juntaSol` y `juntaAire`. `ancho` y `largo` son los de la tabla y los de la muestra (m). */
function juntaGLSL(
  j: Junta,
  n: number,
  vertical: boolean,
  { ancho, largo }: { ancho: number; largo: number },
): string {
  const cruza = vertical ? "x" : "y",
    sigue = vertical ? "y" : "x",
    medir = `float x = vNormalMapUv.${cruza} * ${num(n)}, w = max( fwidth( x ), 0.0005 );`;
  if (j.forma === "bisel") {
    const b = j.bisel / ancho,
      luz = j.luz / ancho;
    return `{
          ${medir}
          vec2 e = vec2( x - 0.5 * w, x + 0.5 * w ), d = min( fract( e ), 1.0 - fract( e ) );
          vec2 alto = ${num(-b)} * clamp( 1.0 - d / ${num(b)}, 0.0, 1.0 );
          // de lejos los dos cantos entran en el mismo píxel y se compensan: queda solo la línea, sin chispas
          mapN.${cruza} -= ( alto.y - alto.x ) / w * ( 1.0 - smoothstep( 0.8, 2.4, w / ${num(2 * b)} ) );
          float luz = franjaDeJunta( x + ${num(luz / 2)}, w, ${num(luz)} ), bisel = franjaDeJunta( x + ${num(b)}, w, ${num(2 * b)} );
          juntaSol = 1.0 - 0.9 * luz;
          juntaAire = 1.0 - 0.6 * luz - 0.28 * bisel;
        }`;
  }
  const h = num(j.alto / ancho);
  return `{
          ${medir}
          vec3 ojo = normalize( vViewPosition ) * tbn;
          float canto = clamp( ${h} * max( - ojo.${cruza}, 0.0 ) / max( ojo.z, 0.08 ), 0.0, 0.6 ), sombra = 0.0;
          #if NUM_DIR_LIGHTS > 0
            vec3 sol = directionalLights[ 0 ].direction * tbn;
            sombra = ${h} * max( sol.${cruza}, 0.0 ) / max( sol.z, 0.02 );
          #endif
          juntaSol = 1.0 - franjaDeJunta( x, w, clamp( sombra, canto, 1.0 ) );
          juntaAire = 1.0 - 0.45 * franjaDeJunta( x, w, max( canto, 0.01 ) ) - 0.3 * franjaDeJunta( x, w, canto + 2.0 * ${h} );
          // a tope con la tabla siguiente, en un lugar distinto de cada fila
          float a = vNormalMapUv.${sigue} * ${num(largo / j.largo)}, tope = franjaDeJunta( a + panelHash( vec2( floor( x ), 5.0 ) ).x, max( fwidth( a ), 0.00002 ), ${num(0.003 / j.largo)} );
          juntaSol *= 1.0 - 0.7 * tope;
          juntaAire *= 1.0 - 0.55 * tope;
          mapN.${cruza} += ${h};
        }`;
}

/** GLSL de `suelto`: dos lecturas de la muestra, corridas según un ruido suave, que se funden de una zona a la otra. */
const SUELTO_GLSL = /* glsl */ `${HASH_GLSL}
float sueltoRuido( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( panelHash( i ).x, panelHash( i + vec2( 1.0, 0.0 ) ).x, f.x ), mix( panelHash( i + vec2( 0.0, 1.0 ) ).x, panelHash( i + vec2( 1.0, 1.0 ) ).x, f.x ), f.y );
}
vec4 sueltoTex( sampler2D t, vec2 uv ) {
  float zona = sueltoRuido( uv * 0.83 + 5.0 ) * 7.0, i = floor( zona );
  vec2 dx = dFdx( uv ), dy = dFdy( uv );
  return mix( textureGrad( t, uv + panelHash( vec2( i, 3.0 ) ).xy, dx, dy ), textureGrad( t, uv + panelHash( vec2( i + 1.0, 3.0 ) ).xy, dx, dy ), smoothstep( 0.3, 0.7, zona - i ) );
}
`;

/** Cómo lee three.js cada mapa: el fragmento de código (`ShaderChunk`) y la línea que se reemplaza. */
const LECTURAS = {
  map_fragment: "vec4 sampledDiffuseColor = texture2D( map, vMapUv );",
  normal_fragment_maps: "vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;",
  roughnessmap_fragment: "vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );",
  aomap_fragment:
    "float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;",
} as const;
type Fragmento = keyof typeof LECTURAS;
const FRAGMENTOS = Object.keys(LECTURAS) as Fragmento[];

/** Las mismas lecturas, pero con el reparto de la muestra y el relieve de la junta. */
function lecturas(r: Reparto, kind: MaterialSet): Record<Fragmento, string> {
  const tono = r.tono.toFixed(4),
    calor = r.calor ?? 0;
  if (r.tipo === "suelto")
    return {
      map_fragment: `vec4 sampledDiffuseColor = sueltoTex( map, vMapUv );
          // manchones amplios y suaves, como los de una superficie real
          sampledDiffuseColor.rgb *= 1.0 + ${tono} * ( sueltoRuido( vMapUv * 0.43 ) + sueltoRuido( vMapUv * 1.13 + 9.0 ) - 1.0 );`,
      normal_fragment_maps: "vec3 mapN = sueltoTex( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;",
      roughnessmap_fragment: "vec4 texelRoughness = sueltoTex( roughnessMap, vRoughnessMapUv );",
      aomap_fragment:
        "float ambientOcclusion = ( sueltoTex( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;",
    };
  const leer = (mapa: string, uv: string, s: string) =>
      `textureGrad( ${mapa}, panelUv( ${uv}, panelFlip${s}, panelTone${s} ), dFdx( ${uv} ), dFdy( ${uv} ) )`,
    junta = r.tipo === "tablas" ? r.junta : undefined,
    medidas = MATERIAL_TABLAS[kind];
  return {
    map_fragment: `vec2 panelFlip; float panelTone;
          vec4 sampledDiffuseColor = ${leer("map", "vMapUv", "")};
          // cada pieza con su tono: algunas más rosadas y claras, otras más pardas
          sampledDiffuseColor.rgb *= ( 1.0 + ${tono} * panelTone ) * vec3( 1.0 + ${(0.02 * calor).toFixed(4)} * panelTone, 1.0, 1.0 - ${(0.025 * calor).toFixed(4)} * panelTone );`,
    normal_fragment_maps: `vec2 panelFlipN; float panelToneN;
          vec3 mapN = ${leer("normalMap", "vNormalMapUv", "N")}.xyz * 2.0 - 1.0;
          mapN.xy *= panelFlipN;${
            junta && medidas
              ? `
          // en una muestra que no es cuadrada, three acorta uno de los dos ejes
          tbn[ 0 ] /= max( length( tbn[ 0 ] ), 0.00001 );
          tbn[ 1 ] /= max( length( tbn[ 1 ] ), 0.00001 );
          ${juntaGLSL(junta, r.tipo === "tablas" ? r.n : 1, r.tipo === "tablas" && !!r.vertical, medidas)}`
              : ""
          }`,
    roughnessmap_fragment: `vec2 panelFlipR; float panelToneR;
          vec4 texelRoughness = ${leer("roughnessMap", "vRoughnessMapUv", "R")};`,
    aomap_fragment: `vec2 panelFlipA; float panelToneA;
          float ambientOcclusion = ( ( ${leer("aoMap", "vAoMapUv", "A")}.r - 1.0 ) * aoMapIntensity + 1.0 )${junta ? " * juntaAire" : ""};`,
  };
}

/** Sin reparto: las funciones van igual, porque react-three-fiber deja en 0 una propiedad que desaparece y three.js las llama. */
const LISO: PanelPatch = { onBeforeCompile: () => {}, customProgramCacheKey: () => "liso" };

function panelPatch(kind: MaterialSet, low = false): PanelPatch {
  const r = REPARTO[kind];
  if (!r || (low && r.tipo === "suelto")) return LISO;
  const key = `reparto-${JSON.stringify(r)}`,
    junta = r.tipo === "tablas" && !!r.junta;
  return {
    customProgramCacheKey: () => key,
    onBeforeCompile: (shader) => {
      const nuevas = lecturas(r, kind);
      // El código llega con los fragmentos todavía sin expandir (`#include <…>`): cada uno se reemplaza ya modificado.
      shader.fragmentShader = FRAGMENTOS.reduce(
        (codigo, f) =>
          codigo.replace(`#include <${f}>`, () =>
            THREE.ShaderChunk[f].replace(LECTURAS[f], () => nuevas[f]),
          ),
        `${r.tipo === "suelto" ? SUELTO_GLSL : piezasGLSL(r)}${junta ? JUNTA_GLSL : ""}\n${shader.fragmentShader}`,
      );
      if (junta)
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <lights_fragment_begin>",
          () =>
            THREE.ShaderChunk.lights_fragment_begin.replace(
              "getDirectionalLightInfo( directionalLight, directLight );",
              "getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= juntaSol;",
            ),
        );
    },
  };
}

/** Clave para el material de React: cambia con el reparto del mapa, así nunca se reutiliza un material con el sombreado de otro. */
export function pbrKey(map?: THREE.Texture): string {
  return (map && bundles.get(map)?.customProgramCacheKey()) || LISO.customProgramCacheKey();
}

/**
 * Versión provisoria y sincrónica (se dibuja en el navegador). Se usa mientras se descargan los mapas reales
 * y como respaldo si no se pueden cargar. UV en metros; los mapas de datos quedan lineales.
 */
export function createPBR(kind:MaterialKind,size:number){
 const color=drawMaterial(kind,size),ctx=color.getContext('2d');if(!ctx)throw new Error('No se pudo generar el material.');
 const pixels=ctx.getImageData(0,0,size,size).data,normal=new Uint8Array(size*size*4),rough=new Uint8Array(size*size*4),ao=new Uint8Array(size*size*4);
 const height=(x:number,y:number)=>{const i=(((y+size)%size)*size+(x+size)%size)*4;return ((pixels[i]??0)+(pixels[i+1]??0)+(pixels[i+2]??0))/765;};
 const strength=kind==='drywall'?0.3:kind==='arena'?0.65:2;
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=(y*size+x)*4,h=height(x,y),dx=(height(x-1,y)-height(x+1,y))*strength,dz=(height(x,y-1)-height(x,y+1))*strength,l=Math.hypot(dx,dz,1);normal[i]=Math.round((dx/l+1)*127.5);normal[i+1]=Math.round((dz/l+1)*127.5);normal[i+2]=Math.round((1/l+1)*127.5);normal[i+3]=255;const r=kind==='chapa'?130:kind==='drywall'?240:Math.round(190+h*55);rough.fill(r,i,i+3);rough[i+3]=255;const a=Math.round(180+h*75);ao.fill(a,i,i+3);ao[i+3]=255;}
 const map=new THREE.CanvasTexture(color);map.colorSpace=THREE.SRGBColorSpace;
 const normalMap=new THREE.DataTexture(normal,size,size),roughnessMap=new THREE.DataTexture(rough,size,size),aoMap=new THREE.DataTexture(ao,size,size);
 const repeat=tileRepeat(kind);
 for(const t of [map,normalMap,roughnessMap,aoMap]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(...repeat);t.anisotropy=8;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.needsUpdate=true;}
 bundles.set(map,{normalMap,roughnessMap,aoMap,...panelPatch(kind)});
 return map;
}

type Entry = { refs: number; disposed: boolean; timer: ReturnType<typeof setTimeout> | null; textures: THREE.Texture[]; promise: Promise<THREE.Texture> };
const cache = new Map<string, Entry>();
let loader: THREE.TextureLoader | null = null;

function loadTexture(url: string) {
  if (!loader) loader = new THREE.TextureLoader();
  const l = loader;
  return new Promise<THREE.Texture>((resolve, reject) => {
    l.load(url, resolve, undefined, () => reject(new Error(`No se pudo cargar la textura ${url}`)));
  });
}

export type PBRHandle = {
  /** Se resuelve con el mapa de color ya cargado (usar `pbrProps` para el resto) y se rechaza si no se pudo cargar. */
  promise: Promise<THREE.Texture>;
  /** Devuelve la referencia; cuando nadie usa el material se libera de la memoria de video. */
  release: () => void;
};

/**
 * Carga los mapas PBR reales de `public/textures/` (color, normal y ORM). Cada material se descarga una sola vez
 * aunque lo usen varias piezas de la casa, y se comparte entre ellas. El mapa ORM sirve como oclusión (R) y rugosidad (G).
 * `low` usa las versiones de 512 px y menos anisotropía (celulares).
 */
export function loadPBR(kind: MaterialSet, low: boolean): PBRHandle {
  const key = `${kind}:${low ? 'low' : 'high'}`;
  let entry = cache.get(key);
  if (!entry) {
    const fresh = { refs: 0, disposed: false, timer: null, textures: [] } as unknown as Entry;
    fresh.promise = Promise.all([
      loadTexture(materialTextureUrl(kind, 'albedo', low)),
      loadTexture(materialTextureUrl(kind, 'normal', low)),
      loadTexture(materialTextureUrl(kind, 'orm', low)),
    ]).then(([map, normalMap, orm]) => {
      fresh.textures = [map, normalMap, orm];
      if (fresh.disposed) {
        for (const t of fresh.textures) t.dispose();
        throw new Error('Material liberado antes de terminar de cargar.');
      }
      const repeat = tileRepeat(kind);
      const anisotropy = low ? 4 : 16;
      for (const t of fresh.textures) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
          t.repeat.set(...repeat);
        t.anisotropy = anisotropy;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.needsUpdate = true;
      }
      map.colorSpace = THREE.SRGBColorSpace;
      normalMap.colorSpace = THREE.NoColorSpace;
      orm.colorSpace = THREE.NoColorSpace;
        bundles.set(map, { normalMap, roughnessMap: orm, aoMap: orm, ...panelPatch(kind, low) });
      return map;
    }).catch((error: unknown) => {
      if (cache.get(key) === fresh) cache.delete(key);
      throw error;
    });
    cache.set(key, fresh);
    entry = fresh;
  }
  const current = entry;
  current.refs += 1;
  if (current.timer) { clearTimeout(current.timer); current.timer = null; }
  let released = false;
  return {
    promise: current.promise,
    release: () => {
      if (released) return;
      released = true;
      current.refs -= 1;
      if (current.refs > 0) return;
      // Pequeña espera: si el mismo material se vuelve a pedir enseguida (cambio de terminación), se reutiliza.
      current.timer = setTimeout(() => {
        current.timer = null;
        if (current.refs > 0) return;
        current.disposed = true;
        if (cache.get(key) === current) cache.delete(key);
        for (const t of current.textures) t.dispose();
      }, 2000);
    },
  };
}

export function pbrProps(map?:THREE.Texture){return map?bundles.get(map)??{}:{};}
export function disposePBR(map:THREE.Texture){for(const t of Object.values(bundles.get(map)??{}))if(t instanceof THREE.Texture)t.dispose();map.dispose();}

export function linkPBR(source:THREE.Texture,target:THREE.Texture){const bundle=bundles.get(source);if(bundle)bundles.set(target,bundle);}

/**
 * Copia liviana del juego de mapas (comparte las imágenes) con la repetición multiplicada por `factor`.
 * Sirve para el terreno, que estira un plano de 80 m. Hay que repetir TODOS los mapas: cada uno tiene su propia transformación UV.
 * Se libera con `disposePBR` sin afectar al original compartido.
 */
export function repeatPBR(source: THREE.Texture, factor: number): THREE.Texture {
  const scaled = (t: THREE.Texture) => {
    const copy = t.clone();
    copy.repeat.set(t.repeat.x * factor, t.repeat.y * factor);
    copy.needsUpdate = true;
    return copy;
  };
  const map = scaled(source);
  const bundle = bundles.get(source);
  if (bundle) bundles.set(map, { ...bundle, normalMap: scaled(bundle.normalMap), roughnessMap: scaled(bundle.roughnessMap), aoMap: scaled(bundle.aoMap) });
  return map;
}

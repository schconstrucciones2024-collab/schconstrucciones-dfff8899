import * as THREE from 'three';
import { drawMaterial, materialTextureUrl, MATERIAL_TILE_M, type MaterialKind } from '@/config/materials';

type PanelPatch = { onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => void; customProgramCacheKey: () => string };
type Bundle = { normalMap: THREE.Texture; roughnessMap: THREE.Texture; aoMap: THREE.Texture } & Partial<PanelPatch>;
const bundles = new WeakMap<THREE.Texture, Bundle>();
const tileRepeat = (kind: MaterialKind) => 1 / (MATERIAL_TILE_M[kind] ?? 1);

/**
 * Materiales hechos de placas enteras (columnas × filas de placas en cada muestra). El fenólico de la Rústica (`chapones`)
 * trae dos placas de 1,22 × 2,44 m distintas: el visor elige para cada placa de la pared una de las dos, espejada o dada
 * vuelta, con un tono apenas distinto, así la pared no muestra la misma secuencia repetida.
 */
const PANELED: Partial<Record<MaterialKind, { cols: number; rows: number }>> = { chapones: { cols: 2, rows: 1 } };

const PANEL_GLSL = (cols: number, rows: number) => /* glsl */ `
vec3 panelHash( vec2 p ) {
  vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  q += dot( q, q.yxz + 33.33 );
  return fract( ( q.xxy + q.yxx ) * q.zyx );
}
// Placa de la pared en la que cae \`uv\` (en muestras): qué placa de la muestra la representa, si va espejada (x) o dada
// vuelta (y) y su tono (-1 a 1). Devuelve la UV dentro de la muestra; las derivadas se toman de la UV continua.
vec2 panelUv( vec2 uv, out vec2 flip, out float tone ) {
  vec2 cells = vec2( ${cols.toFixed(1)}, ${rows.toFixed(1)} );
  vec2 cell = floor( uv * cells );
  vec3 h = panelHash( cell + 17.0 );
  vec3 k = panelHash( cell + 91.0 );
  vec2 local = fract( uv * cells );
  flip = vec2( h.y < 0.5 ? 1.0 : - 1.0, h.z < 0.5 ? 1.0 : - 1.0 );
  if ( flip.x < 0.0 ) local.x = 1.0 - local.x;
  if ( flip.y < 0.0 ) local.y = 1.0 - local.y;
  tone = h.x * 2.0 - 1.0;
  return ( min( floor( k.xy * cells ), cells - 1.0 ) + local ) / cells;
}
`;

function panelPatch(kind: MaterialKind): Partial<PanelPatch> {
  const grid = PANELED[kind];
  if (!grid) return {};
  const key = `placas-${grid.cols}x${grid.rows}`;
  return {
    customProgramCacheKey: () => key,
    onBeforeCompile: (shader) => {
      shader.fragmentShader = `${PANEL_GLSL(grid.cols, grid.rows)}\n${shader.fragmentShader}`
        .replace(
          "vec4 sampledDiffuseColor = texture2D( map, vMapUv );",
          `vec2 panelFlip; float panelTone;
          vec4 sampledDiffuseColor = textureGrad( map, panelUv( vMapUv, panelFlip, panelTone ), dFdx( vMapUv ), dFdy( vMapUv ) );
          // cada placa con su tono: algunas más rosadas y claras, otras más pardas
          sampledDiffuseColor.rgb *= ( 1.0 + 0.045 * panelTone ) * vec3( 1.0 + 0.02 * panelTone, 1.0, 1.0 - 0.025 * panelTone );`,
        )
        .replace(
          "vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;",
          `vec2 panelFlipN; float panelToneN;
          vec3 mapN = textureGrad( normalMap, panelUv( vNormalMapUv, panelFlipN, panelToneN ), dFdx( vNormalMapUv ), dFdy( vNormalMapUv ) ).xyz * 2.0 - 1.0;
          mapN.xy *= panelFlipN;`,
        )
        .replace(
          "vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );",
          `vec2 panelFlipR; float panelToneR;
          vec4 texelRoughness = textureGrad( roughnessMap, panelUv( vRoughnessMapUv, panelFlipR, panelToneR ), dFdx( vRoughnessMapUv ), dFdy( vRoughnessMapUv ) );`,
        )
        .replace(
          "float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;",
          `vec2 panelFlipA; float panelToneA;
          float ambientOcclusion = ( textureGrad( aoMap, panelUv( vAoMapUv, panelFlipA, panelToneA ), dFdx( vAoMapUv ), dFdy( vAoMapUv ) ).r - 1.0 ) * aoMapIntensity + 1.0;`,
        );
    },
  };
}

/** Clave para el material de React: cambia si el mapa es de placas, así nunca se reutiliza un material con el sombreado de otro. */
export function pbrKey(map?: THREE.Texture): string {
  return map && bundles.get(map)?.customProgramCacheKey ? "placas" : "liso";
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
 for(const t of [map,normalMap,roughnessMap,aoMap]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeat,repeat);t.anisotropy=8;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.needsUpdate=true;}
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
export function loadPBR(kind: MaterialKind, low: boolean): PBRHandle {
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
        t.repeat.set(repeat, repeat);
        t.anisotropy = anisotropy;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.magFilter = THREE.LinearFilter;
        t.needsUpdate = true;
      }
      map.colorSpace = THREE.SRGBColorSpace;
      normalMap.colorSpace = THREE.NoColorSpace;
      orm.colorSpace = THREE.NoColorSpace;
      bundles.set(map, { normalMap, roughnessMap: orm, aoMap: orm, ...panelPatch(kind) });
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

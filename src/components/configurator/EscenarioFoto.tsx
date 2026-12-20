import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  decodeRadiance,
  groundTint,
  PHOTO_GROUND,
  rotateSun,
  type EscenarioFoto,
} from "@/config/escenarios";
import { sceneGlow, skyClock, useEntorno } from "@/store/useEntorno";
import { GroundGrass } from "./House";
import { pbrProps } from "./pbr";
import { useMaterial } from "./useMaterial";

/**
 * Escenario fotográfico del visor: una foto esférica real (HDRI) que
 * 1. ilumina la casa con la luz del lugar (cielo, rebotes del suelo y de la vegetación) y se refleja en vidrios y chapas,
 * 2. se ve de fondo como un paisaje lejano (una esfera que acompaña a la cámara, sin deformaciones al orbitar),
 * 3. trae su sol como luz direccional con sombras, en la misma dirección que el sol de la foto.
 * El suelo es un terreno texturado grande (con las sombras de la casa), teñido con el color del suelo de la foto, que se
 * funde de a poco con la foto hacia el horizonte. Las imágenes vienen en alto rango comprimido en JPEG (ver
 * `decodeRadiance`): el fondo, el suelo y la casa pasan por la misma curva de tono y la misma exposición, también con la
 * postproducción encendida.
 *
 * Mientras se descarga (`active` en falso) no toca la escena: el visor sigue mostrando el escenario anterior.
 */

/** Hora "de mediodía" para la postproducción: los escenarios fotográficos son de día. */
const PHOTO_HOUR = 13;
/** Radio de la esfera del fondo (m): acompaña a la cámara, así que solo tiene que quedar dentro del plano lejano. */
const BACKDROP_RADIUS = 150;
/** Plano lejano de la cámara con el escenario: el terreno llega hasta `PHOTO_GROUND.outer` m de la casa y la cámara se aleja hasta 120 m. */
const PHOTO_FAR = 300;

function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  return img.decode().then(() => img);
}

/** Luz del entorno: JPEG en alto rango comprimido → textura equirectangular de coma flotante (media precisión). */
function decodeLight(img: HTMLImageElement, scale: number): THREE.DataTexture {
  const w = img.naturalWidth,
    h = img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("No se pudo leer la luz del escenario.");
  ctx.drawImage(img, 0, 0);
  const src = ctx.getImageData(0, 0, w, h).data;
  const half = new Uint16Array(256);
  for (let i = 0; i < 256; i++) half[i] = THREE.DataUtils.toHalfFloat(decodeRadiance(i, scale));
  const one = THREE.DataUtils.toHalfFloat(1);
  const out = new Uint16Array(w * h * 4);
  // En una DataTexture la primera fila es la de abajo (v = 0); en la imagen, la de arriba.
  for (let y = 0; y < h; y++) {
    const from = (h - 1 - y) * w * 4,
      to = y * w * 4;
    for (let x = 0; x < w * 4; x += 4) {
      out[to + x] = half[src[from + x]!]!;
      out[to + x + 1] = half[src[from + x + 1]!]!;
      out[to + x + 2] = half[src[from + x + 2]!]!;
      out[to + x + 3] = one;
    }
  }
  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Decodificación del alto rango en GLSL (la misma que `decodeRadiance`, sin la escala). */
const DECODE_GLSL = /* glsl */ `
vec3 schDecodeHdr( vec3 v ) {
  vec3 t = min( pow( v, vec3( 2.2 ) ), vec3( 0.995 ) );
  return t / ( 1.0 - t );
}`;

/** Material del fondo: decodifica el JPEG en alto rango a radiancia lineal en el propio shader. */
function backgroundMaterial(map: THREE.Texture, scale: number): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ map, depthWrite: false, fog: false });
  material.color.setScalar(scale);
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${DECODE_GLSL}`)
      .replace(
        "#include <map_fragment>",
        /* glsl */ `
#ifdef USE_MAP
  diffuseColor.rgb *= schDecodeHdr( texture2D( map, vMapUv ).rgb );
#endif`,
      );
  };
  material.customProgramCacheKey = () => "sch-fondo-hdr";
  return material;
}

/**
 * Material del terreno: el suelo texturado de siempre (con luz, sombras y oclusión), con una variación de tono a gran escala
 * para que no se note que la textura se repite. Entre `PHOTO_GROUND.inner` y `.outer` m de la casa se funde con lo que muestra
 * el fondo detrás de cada punto: en el borde exterior el terreno ya se ve igual que el fondo, así que no hay corte.
 */
function groundMaterial(photo: THREE.Texture, scale: number, center: THREE.Vector3) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1 });
  const uniforms = {
    photoMap: { value: photo },
    photoScale: { value: scale },
    photoCenter: { value: center },
    photoFade: { value: new THREE.Vector2(PHOTO_GROUND.inner, PHOTO_GROUND.outer) },
    /** Coseno y seno del giro del escenario. */
    photoTurn: { value: new THREE.Vector2(1, 0) },
    macroLum: { value: 0.1 },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPhotoWorld;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\n  vPhotoWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
${DECODE_GLSL}
uniform sampler2D photoMap;
uniform float photoScale;
uniform vec3 photoCenter;
uniform vec2 photoFade;
uniform vec2 photoTurn;
uniform float macroLum;
varying vec3 vPhotoWorld;
// Lo que muestra el fondo en la dirección de este punto (la misma proyección y el mismo giro que la esfera del fondo).
vec3 schPhotoBackdrop() {
  vec3 w = normalize( vPhotoWorld - cameraPosition );
  vec3 d = vec3( photoTurn.x * w.x - photoTurn.y * w.z, w.y, photoTurn.y * w.x + photoTurn.x * w.z );
  float u = atan( d.z, d.x ) * RECIPROCAL_PI2 + 0.5;
  float v = asin( clamp( d.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;
  // Sin costura donde el ángulo pasa de 1 a 0 (si no, el filtrado dibuja una línea).
  float u2 = fract( u + 0.5 ) - 0.5;
  float uu = fwidth( u ) <= fwidth( u2 ) ? u : u2;
  return schDecodeHdr( texture2D( photoMap, vec2( uu, v ) ).rgb ) * photoScale;
}`,
      )
      .replace(
        "#include <map_fragment>",
        /* glsl */ `#include <map_fragment>
#ifdef USE_MAP
  {
    // La misma textura a 14 y 58 veces su tamaño da manchas suaves de pasto o arena más claras y más oscuras.
    const vec3 lumW = vec3( 0.2126, 0.7152, 0.0722 );
    float macroA = dot( texture2D( map, vMapUv * 0.071 + vec2( 0.31, 0.17 ) ).rgb, lumW );
    float macroB = dot( texture2D( map, vMapUv * 0.0173 + vec2( 0.61, 0.43 ) ).rgb, lumW );
    diffuseColor.rgb *= mix( 1.0, clamp( 0.5 * ( macroA + macroB ) / macroLum, 0.55, 1.6 ), 0.65 );
  }
#endif`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `#include <opaque_fragment>
  {
    vec3 photoColor = schPhotoBackdrop();
    float photoMix = smoothstep( photoFade.x, photoFade.y, length( vPhotoWorld.xz - photoCenter.xz ) );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, photoColor, photoMix );
  }`,
      );
  };
  material.customProgramCacheKey = () => "sch-suelo-foto";
  return { material, uniforms };
}

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** Color medio (lineal) de una textura de color, para teñir el terreno como el suelo de la foto. */
function meanLinearColor(texture: THREE.Texture): [number, number, number] | null {
  const image = texture.image as CanvasImageSource | undefined;
  if (!image) return null;
  const size = 64,
    canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  try {
    ctx.drawImage(image, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    let r = 0,
      g = 0,
      b = 0;
    for (let i = 0; i < data.length; i += 4) {
      r += srgbToLinear(data[i]! / 255);
      g += srgbToLinear(data[i + 1]! / 255);
      b += srgbToLinear(data[i + 2]! / 255);
    }
    const n = size * size;
    return [r / n, g / n, b / n];
  } catch {
    return null;
  }
}

function PhotoGround({
  def,
  photo,
  center,
  turn,
}: {
  def: EscenarioFoto;
  photo: THREE.Texture;
  center: { x: number; z: number };
  turn: number;
}) {
  const map = useMaterial(def.ground);
  const origin = useMemo(() => new THREE.Vector3(center.x, 0, center.z), [center.x, center.z]);
  const { material, uniforms } = useMemo(
    () => groundMaterial(photo, def.backgroundScale, origin),
    [photo, def.backgroundScale, origin],
  );
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    uniforms.photoTurn.value.set(Math.cos(turn), Math.sin(turn));
  }, [uniforms, turn]);
  // Disco con UV en metros: los mapas ya repiten según el tamaño real de cada material (como en la casa).
  const geometry = useMemo(() => {
    const g = new THREE.CircleGeometry(PHOTO_GROUND.outer + 4, 192);
    const p = g.getAttribute("position"),
      uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getY(i));
    return g;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => {
    const textureColor = meanLinearColor(map);
    const tint = textureColor ? groundTint(def.groundAlbedo, textureColor) : [1, 1, 1];
    uniforms.macroLum.value = textureColor
      ? Math.max(
          1e-3,
          0.2126 * textureColor[0] + 0.7152 * textureColor[1] + 0.0722 * textureColor[2],
        )
      : 0.1;
    material.map = map;
    Object.assign(material, pbrProps(map));
    material.color.setRGB(tint[0]!, tint[1]!, tint[2]!, THREE.LinearSRGBColorSpace);
    material.needsUpdate = true;
  }, [map, material, uniforms, def.groundAlbedo]);
  return (
    <>
      <mesh
        geometry={geometry}
        material={material}
        rotation-x={-Math.PI / 2}
        position={[center.x, 0, center.z]}
        receiveShadow
        raycast={() => null}
      />
      <GroundGrass
        sand={def.ground === "arena"}
        {...(def.ground === "pasto" ? { color: def.groundAlbedo } : {})}
      />
    </>
  );
}

type Loaded = {
  env: THREE.DataTexture;
  map: THREE.Texture;
  material: THREE.MeshBasicMaterial;
  backdrop: THREE.Mesh;
};

export function EscenarioFotoScene({
  def,
  active,
  center,
  low,
  shadows,
  shadowSize = 2048,
}: {
  def: EscenarioFoto;
  active: boolean;
  /** Centro de la casa en el mundo: el terreno y el sol se ubican alrededor de ella. */
  center: { x: number; z: number };
  low: boolean;
  shadows: boolean;
  shadowSize?: number;
}) {
  const { scene, gl, invalidate } = useThree();
  const sun = useRef<THREE.DirectionalLight>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const sunColor = useMemo(
    () =>
      new THREE.Color().setRGB(
        def.sunColor[0],
        def.sunColor[1],
        def.sunColor[2],
        THREE.LinearSRGBColorSpace,
      ),
    [def],
  );
  const sunTarget = useMemo(() => new THREE.Object3D(), []);
  const giro = useEntorno((st) => st.escenarioGiro);
  const turn = (giro * Math.PI) / 180;
  const show = active && !!loaded;

  // Descarga y arma el escenario. Si algo falla, el visor vuelve al cielo dinámico y lo avisa.
  useEffect(() => {
    let alive = true;
    let made: Loaded | null = null;
    const textureLoader = new THREE.TextureLoader();
    Promise.all([
      loadImage(def.light),
      textureLoader.loadAsync(low ? def.backgroundSmall : def.background),
    ])
      .then(([lightImg, map]) => {
        if (!alive) {
          map.dispose();
          return;
        }
        const env = decodeLight(lightImg, def.lightScale);
        map.colorSpace = THREE.NoColorSpace;
        map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
        const material = backgroundMaterial(map, def.backgroundScale);
        // Esfera vista desde adentro; con el eje z invertido sus UV siguen la convención equirectangular de three.js
        // (la misma de la luz del entorno), así el sol del fondo coincide con el de las sombras.
        const geometry = new THREE.SphereGeometry(BACKDROP_RADIUS, 128, 64);
        geometry.scale(1, 1, -1);
        const backdrop = new THREE.Mesh(geometry, material);
        backdrop.renderOrder = -2;
        backdrop.frustumCulled = false;
        backdrop.raycast = () => undefined;
        made = { env, map, material, backdrop };
        setLoaded(made);
        useEntorno.getState().escenarioReady(def.id);
      })
      .catch((error: unknown) => {
        console.warn(`[entorno] No se pudo cargar el escenario ${def.id}.`, error);
        if (alive) useEntorno.getState().escenarioFailed(def.id);
      });
    return () => {
      alive = false;
      if (made) {
        made.env.dispose();
        made.map.dispose();
        made.material.dispose();
        made.backdrop.geometry.dispose();
      }
    };
  }, [def, low, gl]);

  // Luz, fondo y exposición del escenario mientras está a la vista.
  useEffect(() => {
    if (!show || !loaded) return;
    scene.environment = loaded.env;
    scene.environmentIntensity = 1;
    scene.background = null;
    scene.fog = null;
    skyClock.hour = PHOTO_HOUR;
    sceneGlow.level = 0;
    const apply = () => {
      gl.toneMappingExposure = def.exposure * useEntorno.getState().exposure;
      invalidate();
    };
    apply();
    const stop = useEntorno.subscribe(apply);
    return () => {
      stop();
      if (scene.environment === loaded.env) scene.environment = null;
      scene.environmentRotation.set(0, 0, 0);
      invalidate();
    };
  }, [show, loaded, scene, gl, def, invalidate]);

  // Giro del escenario: el fondo, la luz del entorno y el sol giran juntos alrededor del eje vertical.
  useEffect(() => {
    if (!show || !loaded) return;
    loaded.backdrop.rotation.y = turn;
    scene.environmentRotation.set(0, turn, 0);
    invalidate();
  }, [show, loaded, scene, turn, invalidate]);

  // El fondo acompaña a la cámara (paisaje lejano) y el terreno llega lejos: la cámara en perspectiva necesita un plano lejano mayor.
  const widened = useRef(new Map<THREE.PerspectiveCamera, number>());
  useFrame(({ camera }) => {
    if (!show || !loaded) return;
    loaded.backdrop.position.copy(camera.position);
    if (!(camera instanceof THREE.PerspectiveCamera) || camera.far >= PHOTO_FAR) return;
    widened.current.set(camera, camera.far);
    camera.far = PHOTO_FAR;
    camera.updateProjectionMatrix();
  });
  useEffect(() => {
    if (!show) return;
    const cameras = widened.current;
    return () => {
      for (const [camera, far] of cameras) {
        camera.far = far;
        camera.updateProjectionMatrix();
      }
      cameras.clear();
    };
  }, [show]);

  // Mapa de sombras según la calidad de render (igual que el cielo dinámico).
  useEffect(() => {
    const light = sun.current;
    if (!light) return;
    light.shadow.mapSize.set(shadowSize, shadowSize);
    light.shadow.map?.dispose();
    light.shadow.map = null;
    invalidate();
  }, [shadowSize, invalidate, show]);

  if (!show || !loaded) return null;
  const [dx, dy, dz] = rotateSun(def.sunDir, giro);
  return (
    <>
      <primitive object={loaded.backdrop} />
      <PhotoGround def={def} photo={loaded.map} center={center} turn={turn} />
      <primitive object={sunTarget} position={[center.x, 0, center.z]} />
      <directionalLight
        ref={sun}
        target={sunTarget}
        position={[center.x + dx * 45, dy * 45, center.z + dz * 45]}
        color={sunColor}
        intensity={def.sunIntensity}
        castShadow={shadows}
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-normalBias={0.02}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-camera-near={1}
        shadow-camera-far={110}
        shadow-bias={-0.0003}
      />
    </>
  );
}

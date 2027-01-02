import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { FXAAShader } from "three/examples/jsm/shaders/FXAAShader.js";
import { looksBlank, looksWashedOut, samplePoints, type AoConfig, type FxParams } from "@/lib/renderQuality";

/**
 * Cadena de postproducción del visor, armada solo con lo que ya trae Three (sin librerías nuevas):
 *
 *   escena → limpieza y oclusión ambiental → brillo (bloom) → tono de cine + sRGB → suavizado FXAA → color y viñeta
 *
 * La escena se dibuja en alto rango dinámico (HalfFloat) y la curva de tono (`lib/tono.ts`, la misma que en la calidad Económica)
 * se aplica recién en `OutputPass`. Lo que viene después trabaja sobre la imagen ya lista para mostrar.
 */

export type PipelineConfig = { ao: AoConfig | null; bloom: boolean; fxaa: boolean; cine: boolean; msaa: 0 | 4 };

export type Pipeline = {
  /** Dibuja un cuadro en el canvas del renderer. */
  render(delta: number, camera: THREE.Camera): void;
  /** `width` y `height` en píxeles CSS; el factor de densidad va aparte. */
  resize(width: number, height: number, pixelRatio: number): void;
  setParams(params: FxParams): void;
  dispose(): void;
};

/** Ajuste de color y viñeta, más un punto de ruido de 1/255 que evita las bandas en los degradés del cielo. */
const FINISH_SHADER = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, vignette: { value: 0 }, saturation: { value: 1 }, contrast: { value: 1 } },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float vignette;
uniform float saturation;
uniform float contrast;
varying vec2 vUv;
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  c.rgb = mix(vec3(l), c.rgb, saturation);
  c.rgb = (c.rgb - 0.5) * contrast + 0.5;
  float d = length((vUv - 0.5) * vec2(1.0, 0.85));
  c.rgb *= 1.0 - vignette * smoothstep(0.35, 0.95, d);
  c.rgb += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(c.rgb, 0.0, 1.0), 1.0);
}`,
};

/**
 * Lo más que puede brillar un punto de la escena. El disco del sol anda por 30; un reflejo del sol en un metal pulido puede dar miles o infinito, y el
 * brillo lo agrandaría hasta tapar la imagen.
 */
const TOPE_DE_LUZ = 64;

/**
 * Limpia la imagen de la escena y le mezcla la oclusión.
 *
 * Limpieza: si a un píxel le falla la cuenta (queda NaN, «no es un número»), el brillo lo promedia con los de alrededor, los contagia y, al pasar por
 * tamaños cada vez más chicos, termina en negro el cuadro entero. Pasaba en algunos ángulos y el visor parpadeaba. Acá ese píxel toma el color de sus
 * vecinos y nada de lo que sigue lo ve. Se mira bit por bit: los compiladores de las placas dan por hecho que no hay NaN y borran `isnan` o `x != x`.
 *
 * Oclusión: GTAO la calcula con un ruido que se repite cada 5 × 5 píxeles y su propio suavizado deja un
 * tramado muy fino en las superficies lisas: acá se promedia justo ese cuadro (nueve lecturas a mitad de camino entre píxeles
 * alcanzan para los 25), sin mezclar zonas de oclusión muy distinta para no correr los bordes. Un píxel que no se parece a casi
 * nada de su alrededor (el canto de una tabla o de una cenefa, más fino que un píxel) toma la oclusión del entorno, sin contar la
 * suya: es puro ruido y se veía como una línea de puntos negros.
 *
 * La oclusión solo tapa luz ambiente: lo que está al sol (claro en la imagen) casi no se oscurece. La penumbra de los ambientes y de los aleros
 * sale de la cuenta de la luz (`luz/`); acá queda el contacto fino, donde una pieza apoya en otra. Con `intensity` en 0, no hay.
 */
export const MEZCLA_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tAO: { value: null as THREE.Texture | null },
    intensity: { value: 0 },
    exposure: { value: 1 },
  },
  vertexShader: FINISH_SHADER.vertexShader,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tAO;
uniform float intensity;
uniform float exposure;
varying vec2 vUv;
bool esNumero( vec4 v ) { return all( lessThanEqual( floatBitsToUint( v ) & uvec4( 0x7FFFFFFFu ), uvec4( 0x7F800000u ) ) ); }
vec3 escena() {
  vec4 c = texture2D( tDiffuse, vUv );
  if ( ! esNumero( c ) ) {
    ivec2 aca = ivec2( gl_FragCoord.xy ), borde = textureSize( tDiffuse, 0 ) - 1;
    vec4 suma = vec4( 0.0 );
    for ( int i = -1; i <= 1; i ++ )
      for ( int j = -1; j <= 1; j ++ ) {
        vec4 v = texelFetch( tDiffuse, clamp( aca + ivec2( i, j ), ivec2( 0 ), borde ), 0 );
        if ( esNumero( v ) ) suma += vec4( clamp( v.rgb, 0.0, ${TOPE_DE_LUZ.toFixed(1)} ), 1.0 );
      }
    c = vec4( suma.rgb / max( suma.a, 1.0 ), 1.0 );
  }
  return clamp( c.rgb, 0.0, ${TOPE_DE_LUZ.toFixed(1)} );
}
float oclusion( vec2 uv ) {
  vec4 v = texture2D( tAO, uv );
  return esNumero( v ) ? clamp( v.r, 0.0, 1.0 ) : 1.0;
}
void main() {
  vec3 c = escena();
  if ( intensity > 0.0 ) {
    vec2 px = 1.0 / vec2(textureSize(tAO, 0));
    vec3 paso = vec3(-1.5, 0.5, 2.0), peso = vec3(2.0, 2.0, 1.0);
    float centro = oclusion(vUv), suma = 0.0, total = 0.0, entorno = 0.0, ajeno = 0.0;
    for (int i = 0; i < 3; i++)
      for (int j = 0; j < 3; j++) {
        float v = oclusion(vUv + vec2(paso[i], paso[j]) * px), k = peso[i] * peso[j], d = abs(v - centro), w = k * (1.0 - smoothstep(0.08, 0.22, d));
        suma += v * w;
        total += w;
        entorno += v * k * d * d * d;
        ajeno += k * d * d * d;
      }
    float propia = suma / max(total, 0.0001);
    float ao = clamp(mix(entorno / max(ajeno, 0.00001), propia, ajeno > 0.00001 ? smoothstep(5.0, 11.0, total) : 1.0), 0.0, 1.0);
    float alSol = smoothstep(0.35, 1.1, dot(c, vec3(0.2126, 0.7152, 0.0722)) * exposure);
    c *= mix(1.0, ao, intensity * (1.0 - 0.65 * alSol));
  }
  gl_FragColor = vec4(c, 1.0);
}`,
};

type AoParams = Parameters<GTAOPass["updateGtaoMaterial"]>[0];
type PdParams = Parameters<GTAOPass["updatePdMaterial"]>[0];

type AoVisibility = { scene: THREE.Scene; _visibilityCache: THREE.Object3D[]; _overrideVisibility: () => void };

// GTAO dibuja su buffer de normales y profundidad con un único material que no respeta el recorte por alfa (alphaTest):
// cada tarjeta de follaje o de pasto quedaba como un rectángulo macizo y oscurecía el cielo a su alrededor. En ese paso
// se ocultan, además de puntos y líneas, las mallas recortadas y las marcadas con userData.noAO (ellas o su material); la pasada vuelve a
// mostrarlas en _restoreVisibility, que repone todo lo que quedó en la caché.
function hideCutoutsFromAo(gtao: GTAOPass) {
  const pass = gtao as unknown as AoVisibility;
  pass._overrideVisibility = () => {
    const cache = pass._visibilityCache;
    pass.scene.traverse((object) => {
      if (!object.visible) return;
      const o = object as THREE.Object3D & { isPoints?: boolean; isLine?: boolean; isLine2?: boolean; material?: THREE.Material | THREE.Material[] };
      const material = o.material;
      const cutout =
        !!material &&
        !Array.isArray(material) &&
        (material.alphaTest > 0 || material.userData.noAO === true);
      if (o.isPoints || o.isLine || o.isLine2 || cutout || o.userData.noAO === true) {
        object.visible = false;
        cache.push(object);
      }
    });
  };
}

export function createPipeline(options: {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  width: number;
  height: number;
  pixelRatio: number;
  config: PipelineConfig;
  params: FxParams;
}): Pipeline {
  const { gl, scene, config } = options;
  const ratio = Math.max(0.5, options.pixelRatio), w = Math.max(1, Math.round(options.width)), h = Math.max(1, Math.round(options.height));

  // Con suavizado de bordes propio (MSAA) la cadena necesita su propio buffer: el antialias del canvas no alcanza a los buffers internos.
  const target = config.msaa > 0 ? new THREE.WebGLRenderTarget(Math.round(w * ratio), Math.round(h * ratio), { type: THREE.HalfFloatType, samples: config.msaa }) : undefined;
  const composer = new EffectComposer(gl, target);
  composer.setPixelRatio(ratio);
  composer.setSize(w, h);

  const renderPass = new RenderPass(scene, options.camera);
  composer.addPass(renderPass);

  let gtao: GTAOPass | null = null;
  if (config.ao) {
    gtao = new GTAOPass(scene, options.camera, Math.round(w * ratio), Math.round(h * ratio));
    gtao.blendIntensity = options.params.aoIntensity;
    gtao.updateGtaoMaterial({ radius: config.ao.radius, distanceExponent: config.ao.distanceExponent, thickness: config.ao.thickness, scale: config.ao.scale, samples: config.ao.samples, distanceFallOff: 1, screenSpaceRadius: false } as AoParams);
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: config.ao.denoiseSamples } as PdParams);
    // La mezcla propia de GTAOPass (multiplicación por blending de hardware) deja las paredes manchadas y "transparentes" en
    // algunos equipos. GTAO solo calcula la oclusión; la mezcla la hace un shader propio que multiplica color × oclusión.
    gtao.output = GTAOPass.OUTPUT.Off;
    gtao.needsSwap = false;
    hideCutoutsFromAo(gtao);
    composer.addPass(gtao);
  }
  // Va siempre, también sin oclusión: todo lo que sigue cuenta con que no hay ningún píxel inválido.
  const mezcla = new ShaderPass(MEZCLA_SHADER);
  if (gtao)
    mezcla.uniforms["tAO"]!.value = (
      gtao as unknown as { pdRenderTarget: THREE.WebGLRenderTarget }
    ).pdRenderTarget.texture;
  composer.addPass(mezcla);

  let bloom: UnrealBloomPass | null = null;
  if (config.bloom) {
    bloom = new UnrealBloomPass(new THREE.Vector2(Math.round(w * ratio), Math.round(h * ratio)), options.params.bloomStrength, options.params.bloomRadius, options.params.bloomThreshold);
    composer.addPass(bloom);
  }

  const output = new OutputPass();
  composer.addPass(output);

  let fxaa: ShaderPass | null = null;
  if (config.fxaa) {
    fxaa = new ShaderPass(FXAAShader);
    composer.addPass(fxaa);
  }

  // Último paso siempre presente: fija la opacidad en 1. La oclusión ambiental mezcla por multiplicación y en algunos
  // equipos deja el alfa por debajo de 1, y el canvas se veía "transparente" sobre el fondo de la página.
  const finish = new ShaderPass(FINISH_SHADER);
  composer.addPass(finish);

  const setFxaaResolution = (pw: number, ph: number) => {
    const res = fxaa?.uniforms["resolution"]?.value as THREE.Vector2 | undefined;
    res?.set(1 / Math.max(1, pw), 1 / Math.max(1, ph));
  };
  setFxaaResolution(w * ratio, h * ratio);

  let disposed = false,
    ocluye = 0;
  const pipeline: Pipeline = {
    setParams(p) {
      ocluye = gtao ? p.aoIntensity : 0;
      if (gtao) gtao.blendIntensity = ocluye;
      mezcla.uniforms["exposure"]!.value = p.exposure;
      if (bloom) {
        bloom.strength = p.bloomStrength;
        bloom.radius = p.bloomRadius;
        bloom.threshold = p.bloomThreshold;
      }
      finish.uniforms["vignette"]!.value = config.cine ? p.vignette : 0;
      finish.uniforms["saturation"]!.value = config.cine ? p.saturation : 1;
      finish.uniforms["contrast"]!.value = config.cine ? p.contrast : 1;
    },
    resize(width, height, pixelRatio) {
      const r = Math.max(0.5, pixelRatio);
      composer.setPixelRatio(r);
      composer.setSize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
      setFxaaResolution(width * r, height * r);
    },
    render(delta, camera) {
      if (disposed) return;
      renderPass.camera = camera;
      if (gtao) {
        gtao.camera = camera;
        // La oclusión ambiental está calculada para cámara en perspectiva; la planta (cenital, ortogonal) se dibuja sin ella.
        gtao.enabled = (camera as THREE.PerspectiveCamera).isPerspectiveCamera === true;
      }
      mezcla.uniforms["intensity"]!.value = gtao?.enabled ? ocluye : 0;
      composer.render(delta);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const pass of [renderPass, gtao, mezcla, bloom, output, fxaa, finish]) pass?.dispose();
      composer.dispose();
      target?.dispose();
    },
  };
  pipeline.setParams(options.params);
  return pipeline;
}

/**
 * Dibuja un solo cuadro con la cadena completa a `size` px (para la captura 4K). Arma una cadena aparte, la usa y la libera:
 * así el visor en pantalla no mantiene buffers de 4K en memoria. Sin MSAA (en 4K cuesta demasiada memoria de video);
 * en su lugar usa FXAA, que a esa resolución alcanza.
 */
export function renderOnce(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, size: { width: number; height: number }, config: PipelineConfig, params: FxParams): void {
  const pipeline = createPipeline({ gl, scene, camera, width: size.width, height: size.height, pixelRatio: 1, config: { ...config, msaa: 0, fxaa: config.fxaa || config.msaa > 0 }, params });
  try {
    pipeline.render(1 / 60, camera);
  } finally {
    pipeline.dispose();
  }
}

/**
 * La cadena trabaja en alto rango dinámico (HalfFloat): hace falta poder dibujar en texturas de coma flotante. Casi todos los
 * equipos pueden; los que no, mostraban la imagen vacía o "lavada". Mejor saberlo antes de armar la cadena.
 */
export function supportsPostFx(gl: THREE.WebGLRenderer): boolean {
  try {
    const ext = gl.extensions;
    return ext.has("EXT_color_buffer_float") || ext.has("EXT_color_buffer_half_float");
  } catch {
    return true;
  }
}

/** Qué le pasa al cuadro que acaba de dibujarse en el canvas: `"blank"` (negro) o `"washed"` (blanco lavado); `null` si está bien. */
export function frameProblem(gl: THREE.WebGLRenderer): "blank" | "washed" | null {
  try {
    const ctx = gl.getContext();
    gl.setRenderTarget(null);
    const px = new Uint8Array(4), all: number[] = [];
    for (const p of samplePoints(ctx.drawingBufferWidth, ctx.drawingBufferHeight)) {
      ctx.readPixels(p.x, p.y, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px);
      all.push(px[0] ?? 0, px[1] ?? 0, px[2] ?? 0, px[3] ?? 0);
    }
    if (looksBlank(all)) return "blank";
    return looksWashedOut(all) ? "washed" : null;
  } catch {
    return null;
  }
}

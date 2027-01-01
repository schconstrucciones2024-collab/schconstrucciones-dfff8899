import * as THREE from "three";
import { FOTO_FRAGMENT, NUBES_FRAGMENT, PANTALLA_VERTEX, RUIDO_FRAGMENT } from "./nubesGlsl";
import type { CalidadDeNubes } from "@/lib/renderQuality";
import { PEDAZO, Recorrido, proximoPedazo } from "./ritmo";

/**
 * Calcula las nubes en la placa de video, de a pedazos y por fuera de los cuadros del visor: mientras tanto se puede girar la cámara como
 * siempre. Primero llena dos texturas de ruido en tres dimensiones y después recorre el cielo con rayos (ver `nubesGlsl.ts`). Cada mapa es la
 * suma de varias pasadas: la primera ya se puede mostrar y las otras le sacan el grano.
 */

export type PedidoDeNubes = {
  /** Hacia dónde está lo que las alumbra. */
  sol: THREE.Vector3;
  /** Cuánto las corrió el viento (km). */
  viento: THREE.Vector2;
  /** Cuánto cielo tapan: 1 es un día de verano con nubes sueltas. */
  cobertura: number;
  /** Cuánto cambiaron de forma. */
  evolucion: number;
};

/** `nada`: no hay trabajo; `espera`: la placa todavía está ocupada; `sigue`; `primera` y `lista`: se completó la primera pasada o todas. */
export type Avance = "nada" | "espera" | "sigue" | "primera" | "lista";

const LADO_FORMA = 128,
  LADO_DETALLE = 32,
  /** Capas de ruido por vez. */
  CAPAS = 4;

const ruidoVacio = (n: number) => {
  const t = new THREE.WebGL3DRenderTarget(n, n, n, {
    format: THREE.RGFormat,
    type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    depthBuffer: false,
  });
  t.texture.wrapS = t.texture.wrapT = t.texture.wrapR = THREE.RepeatWrapping;
  return t;
};
const mapaVacio = (lado: number) =>
  new THREE.WebGLRenderTarget(lado, lado, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    depthBuffer: false,
  });
const material = (
  fragmentShader: string,
  uniforms: Record<string, THREE.IUniform>,
  defines: Record<string, number> = {},
) =>
  new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: PANTALLA_VERTEX,
    fragmentShader,
    uniforms,
    defines,
    depthTest: false,
    depthWrite: false,
  });

/** El mapa va en coma flotante. Casi todos los equipos dibujan así; en los que no, los pedazos quedarían vacíos sin dar ningún error. */
export const puedeConNubes = (gl: Pick<THREE.WebGLRenderer, "extensions">) =>
  gl.extensions.has("EXT_color_buffer_float") || gl.extensions.has("EXT_color_buffer_half_float");

export class MotorDeNubes {
  private readonly escena = new THREE.Scene();
  private readonly camara = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly pantalla: THREE.Mesh;
  private readonly forma = ruidoVacio(LADO_FORMA);
  private readonly detalle = ruidoVacio(LADO_DETALLE);
  private readonly rayos: THREE.RawShaderMaterial;
  /** Dos mapas: mientras se ve uno se calcula el otro. */
  private mapas: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget | null];
  private enUso: 0 | 1 = 1;
  /** El último en el que se completó una pasada. */
  private hecho: THREE.WebGLRenderTarget | null = null;
  /** Capas de ruido hechas, entre las dos texturas. */
  private capas = 0;
  private recorrido: Recorrido | null = null;
  private tam: number = PEDAZO.inicial;
  private aviso: WebGLSync | null = null;
  private cuadros = 0;
  private avisado = 0;

  constructor(
    private readonly gl: THREE.WebGLRenderer,
    readonly calidad: CalidadDeNubes,
  ) {
    if (!puedeConNubes(gl)) throw new Error("no se puede dibujar en coma flotante");
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );
    this.pantalla = new THREE.Mesh(g);
    this.pantalla.frustumCulled = false;
    this.escena.add(this.pantalla);
    this.rayos = material(
      NUBES_FRAGMENT,
      {
        forma: { value: this.forma.texture },
        detalle: { value: this.detalle.texture },
        sol: { value: new THREE.Vector3(0, 1, 0) },
        viento: { value: new THREE.Vector2() },
        cobertura: { value: 1 },
        evolucion: { value: 0 },
        muestra: { value: 0 },
        lado: { value: calidad.lado },
      },
      { PASOS: calidad.pasos, LUZ: calidad.luz },
    );
    // cada pasada se promedia con las anteriores
    this.rayos.blending = THREE.CustomBlending;
    this.rayos.blendSrc = this.rayos.blendSrcAlpha = THREE.ConstantAlphaFactor;
    this.rayos.blendDst = this.rayos.blendDstAlpha = THREE.OneMinusConstantAlphaFactor;
    this.mapas = [mapaVacio(calidad.lado), null];
  }

  private dibujar(
    m: THREE.Material,
    destino: THREE.WebGLRenderTarget | THREE.WebGL3DRenderTarget,
    capa = 0,
  ) {
    const { gl } = this,
      antes = gl.getRenderTarget(),
      cara = gl.getActiveCubeFace(),
      nivel = gl.getActiveMipmapLevel(),
      limpia = gl.autoClear;
    gl.autoClear = false;
    this.pantalla.material = m;
    gl.setRenderTarget(destino as THREE.WebGLRenderTarget, capa);
    gl.render(this.escena, this.camara);
    gl.setRenderTarget(antes, cara, nivel);
    gl.autoClear = limpia;
  }

  /** ¿Terminó la placa con lo último que se le pidió? */
  private libre(): boolean {
    if (!this.aviso) return true;
    const ctx = this.gl.getContext() as WebGL2RenderingContext,
      estado = ctx.clientWaitSync(this.aviso, 0, 0);
    this.cuadros++;
    if (estado === ctx.TIMEOUT_EXPIRED && this.cuadros < 600) return false;
    ctx.deleteSync(this.aviso);
    this.aviso = null;
    this.tam = proximoPedazo(this.tam, this.cuadros);
    return true;
  }
  private avisar() {
    const ctx = this.gl.getContext() as WebGL2RenderingContext;
    this.aviso = ctx.fenceSync(ctx.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.cuadros = 0;
    ctx.flush();
  }

  /** Las próximas capas de ruido. */
  private hacerRuido() {
    for (let k = 0; k < CAPAS && this.capas < LADO_FORMA + LADO_DETALLE; k++, this.capas++) {
      const fina = this.capas >= LADO_FORMA,
        n = fina ? LADO_DETALLE : LADO_FORMA,
        capa = fina ? this.capas - LADO_FORMA : this.capas,
        m = (this.pincel ??= {
          forma: material(RUIDO_FRAGMENT, { capa: { value: 0 } }),
          detalle: material(RUIDO_FRAGMENT, { capa: { value: 0 } }, { DETALLE: 1 }),
        })[fina ? "detalle" : "forma"];
      m.uniforms.capa!.value = (capa + 0.5) / n;
      this.dibujar(m, fina ? this.detalle : this.forma, capa);
    }
    if (this.capas >= LADO_FORMA + LADO_DETALLE) {
      this.pincel?.forma.dispose();
      this.pincel?.detalle.dispose();
      this.pincel = null;
    }
  }
  private pincel: { forma: THREE.RawShaderMaterial; detalle: THREE.RawShaderMaterial } | null =
    null;

  /** Empieza un mapa nuevo; si había uno a medio hacer, lo deja. */
  empezar(p: PedidoDeNubes) {
    const u = this.rayos.uniforms;
    (u.sol!.value as THREE.Vector3).copy(p.sol).normalize();
    (u.viento!.value as THREE.Vector2).copy(p.viento);
    u.cobertura!.value = p.cobertura;
    u.evolucion!.value = p.evolucion;
    this.recorrido = new Recorrido(this.calidad.lado, this.calidad.muestras);
    this.avisado = 0;
  }
  get trabajando() {
    return this.recorrido !== null;
  }
  /** El mapa que se está calculando (o el último, si ya terminó). */
  get mapa(): THREE.Texture {
    return this.destino.texture;
  }
  private get destino(): THREE.WebGLRenderTarget {
    const i = this.enUso === 0 ? 1 : 0;
    return (this.mapas[i] ??= mapaVacio(this.calidad.lado));
  }
  /** El mapa recién terminado pasa a ser el que se ve, y el otro queda libre para el próximo. */
  entregar() {
    this.enUso = this.enUso === 0 ? 1 : 0;
  }
  /** Hace un pedazo más, si la placa ya terminó el anterior. Hay que llamarlo una vez por cuadro. */
  avanzar(): Avance {
    const r = this.recorrido;
    if (!r) return "nada";
    if (!this.libre()) return "espera";
    // la pasada que se completó recién ahora está dibujada de verdad
    if (r.hechas > this.avisado) {
      const primera = this.avisado === 0;
      this.avisado = r.hechas;
      this.hecho = this.destino;
      if (r.completo) {
        this.recorrido = null;
        return "lista";
      }
      if (primera) return "primera";
    }
    if (this.capas < LADO_FORMA + LADO_DETALLE) this.hacerRuido();
    else {
      const p = r.siguiente(this.tam);
      if (p) {
        const t = this.destino;
        this.rayos.uniforms.muestra!.value = p.muestra;
        this.rayos.blendAlpha = 1 / (p.muestra + 1);
        t.scissorTest = true;
        t.scissor.set(p.x, p.y, p.ancho, p.alto);
        this.dibujar(this.rayos, t);
        t.scissorTest = false;
      }
    }
    this.avisar();
    return "sigue";
  }

  /** Llena el mapa con las nubes de una foto, para los equipos que no pueden calcularlas. */
  conFoto(foto: THREE.Texture) {
    const m = material(FOTO_FRAGMENT, { foto: { value: foto } });
    this.recorrido = null;
    this.dibujar(m, this.destino);
    m.dispose();
  }
  /** ¿El último mapa tiene algo? Un cielo despejado también guarda una distancia: si da cero, la placa no dibujó. */
  async dibujo(): Promise<boolean> {
    const px = new Uint16Array(4);
    if (this.hecho) await this.gl.readRenderTargetPixelsAsync(this.hecho, 0, 0, 1, 1, px);
    return px[3] !== 0;
  }

  dispose() {
    if (this.aviso) (this.gl.getContext() as WebGL2RenderingContext).deleteSync(this.aviso);
    this.aviso = null;
    this.recorrido = null;
    for (const d of [
      this.forma,
      this.detalle,
      this.rayos,
      this.pincel?.forma,
      this.pincel?.detalle,
      ...this.mapas,
    ])
      d?.dispose();
    this.pantalla.geometry.dispose();
  }
}

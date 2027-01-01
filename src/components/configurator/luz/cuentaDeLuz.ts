import * as THREE from "three";
import { cieloHacia } from "@/lib/atmosfera";
import { brillo, type CieloDeLaHora } from "@/lib/cieloDeLaHora";
import { sumarNubes } from "@/lib/nubesMedias";
import type { Terna } from "@/lib/bloquesDeLuz";
import {
  VolumenDeLuz,
  bloquesPara,
  EN_LA_PLACA,
  campoAbierto,
  claridad,
  empacar,
  type Detalle,
  type Lampara,
  type LuzDeAfuera,
} from "@/lib/volumenDeLuz";
import { enTandas, idle } from "../landscape/libre";
import { buscarCasa, firmaDeLaCasa, juntarPiezas, ponerPiezas } from "./piezas";

/** Lo que alumbra la escena en este momento, con las direcciones del mundo. */
export type LuzDeLaEscena = {
  /** Cambia cuando cambia algo de lo que sigue. */
  clave: string;
  cielo: CieloDeLaHora;
  /** Si hay nubes: aclaran las sombras. */
  nubes: boolean;
  /** Cuánta luz devuelve el suelo que rodea a la casa (lineal). */
  suelo: Terna;
  /** Cuánto color del cielo llega a las superficies (ver `TINTE_DEL_CIELO`). */
  tinte: number;
};
/** Las luces de la casa, en su marco. `clave`: cambia cuando cambia alguna. */
export type LucesDeLaCasa = { clave: string; lamparas: readonly Lampara[]; suelo: Terna };

/** En `resolution.z` va cuánto están prendidas las lámparas; este valor avisa que la textura no las tiene. */
const SIN_LAMPARAS = -1;

/** El objeto que three reconoce como luz guardada en el espacio. */
class Sonda extends THREE.Object3D {
  readonly isLightProbeGrid = true;
  texture: THREE.Data3DTexture;
  readonly boundingBox = { min: new THREE.Vector3(), max: new THREE.Vector3(1, 1, 0) };
  readonly resolution = new THREE.Vector3(1, 0, SIN_LAMPARAS);
  constructor(textura: THREE.Data3DTexture) {
    super();
    this.texture = textura;
  }
}
function textura(ancho: number, fondo: number, capas: number): THREE.Data3DTexture {
  const t = new THREE.Data3DTexture(
    new Uint16Array(ancho * fondo * capas * 4) as unknown as BufferSource as never,
    ancho,
    fondo,
    capas,
  );
  t.format = THREE.RGBAFormat;
  t.type = THREE.HalfFloatType;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 8;
  t.needsUpdate = true;
  return t;
}
const aMedia = THREE.DataUtils.toHalfFloat;
const datosDe = (t: THREE.Data3DTexture) => t.image.data as unknown as Uint16Array;
const suave = (t: number) => t * t * (3 - 2 * t);

/** Una casa ya calculada. */
type Hecha = {
  firma: number;
  interior: boolean;
  volumen: VolumenDeLuz;
  textura: THREE.Data3DTexture;
  /** Con qué luz está (`LuzDeLaEscena.clave`); vacío mientras se la vuelve a iluminar. */
  luz: string;
  /** Cuánta luz hay a cielo abierto en la textura que se ve. */
  claridad: number;
  /** Qué luces tiene contadas (`LucesDeLaCasa.clave`); vacío si nunca se prendieron: la textura es la mitad. */
  lamparas: string;
};

/** Cuánto tiene que estar quieta la casa antes de volver a contar (ms): mientras se arrastra una pared, no. */
const QUIETA = 220;
/** Cuánto tarda en aparecer la luz de la casa la primera vez (s). */
const APARECE = 0.55;
/** Si afuera hay tantas veces más o menos luz que en la cuenta que se ve, esa cuenta ya no sirve: es la de otro momento del día. */
const OTRA_LUZ = 3;

/**
 * La luz ambiente de la casa, al día: mira si cambió la casa o la hora y rehace la cuenta en tandas cortas, sin frenar el visor. Mientras
 * tanto se ve la cuenta anterior o, si la casa es otra, la luz pareja de un campo abierto, que es la que había antes.
 */
export class CuentaDeLuz {
  readonly sonda: Sonda;
  private readonly neutra = textura(1, 1, 3);
  /** Las últimas casas calculadas, por firma: volver de la vista interior a la exterior no cuesta nada. */
  private readonly hechas = new Map<number, Hecha>();
  private puesta: Hecha | null = null;
  private escena: LuzDeLaEscena | null = null;
  private claridadDeAhora = 1;
  private firma = Number.NaN;
  private cambio = 0;
  private espera: ReturnType<typeof setTimeout> | null = null;
  private trabajando = false;
  private activa = true;
  private viva = true;
  private interior = false;
  private aparece = 0;
  private luces: LucesDeLaCasa | null = null;
  /** Cuánto están prendidas las luces (0–1), y cuánto falta para que aparezcan las que se acaban de contar. */
  private nivel = 0;
  private prenden = 0;
  /** Hasta qué altura está cada planta: el piso de la planta baja (m) y cuántas son (ver `sombreado.ts`). */
  private plantas = 0;
  /** La última pregunta por la luz de un lugar y su respuesta: mientras se vuelve a iluminar la casa, los puntos están a medio hacer. */
  private pregunta: ((v: VolumenDeLuz) => number) | null = null;
  private respuesta = 1;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly detalle: Detalle & { casas: number },
    private readonly avisar: () => void,
    private readonly fallo: (e: unknown) => void,
  ) {
    this.sonda = new Sonda(this.neutra);
  }

  /** Cambió la hora, el suelo o la vista. */
  alumbrar(l: LuzDeLaEscena) {
    if (this.escena?.clave === l.clave) return;
    this.escena = l;
    // el campo abierto se pone enseguida; la casa, cuando esté la cuenta
    const a = campoAbierto(this.enElMarco(l, 0)),
      doce = new Float32Array(EN_LA_PLACA);
    empacar(a, 0, doce);
    datosDe(this.neutra).set(doce.map((v) => aMedia(v)));
    this.neutra.needsUpdate = true;
    this.claridadDeAhora = claridad(a);
    this.trabajar();
  }
  /**
   * Las luces de la casa y cuánto están prendidas (0–1). Contarlas lleva un rato, una sola vez por casa; prenderlas, apagarlas o que vayan subiendo al
   * anochecer, nada.
   */
  prender(luces: LucesDeLaCasa, nivel: number) {
    const otras = this.luces?.clave !== luces.clave;
    this.luces = luces;
    this.nivel = nivel;
    if (nivel > 0 && (otras || this.puesta?.lamparas !== luces.clave)) this.trabajar();
  }
  /** Altura del piso de la planta baja (m) y cantidad de plantas. */
  apoyar(base: number, plantas: number) {
    this.plantas = plantas * 10 + Math.min(base, 9);
  }
  activar(si: boolean) {
    if (this.activa === si) return;
    this.activa = si;
    if (si) this.trabajar();
  }

  /** En cada cuadro. `interior`: la casa se muestra sin techo. Devuelve si hay que dibujar otro cuadro. */
  cuadro(dt: number, interior: boolean): boolean {
    const casa = buscarCasa(this.scene),
      { sonda } = this;
    if (!casa) {
      this.quitar();
      this.firma = Number.NaN;
      return false;
    }
    const firma = firmaDeLaCasa(casa);
    if (firma !== this.firma) {
      this.firma = firma;
      this.cambio = performance.now();
      // sin techo, los ambientes reciben otra luz: la de antes no sirve ni un momento
      if (interior !== this.interior) this.quitar();
      this.interior = interior;
      const ya = this.hechas.get(firma);
      if (ya && this.alDia(ya)) this.poner(ya, true);
      else this.trabajar();
    }
    const p = this.puesta,
      cambio = p ? this.claridadDeAhora / p.claridad : 1;
    if (p && (cambio > OTRA_LUZ || cambio < 1 / OTRA_LUZ)) this.quitar();
    if (!p || !this.puesta) return false;
    const giro = -casa.rotation.y,
      c = Math.cos(giro),
      s = Math.sin(giro),
      { min, f } = p.volumen.g,
      { x, z } = casa.position;
    sonda.boundingBox.min.set(min[0] + c * x + s * z, this.plantas, min[2] + c * z - s * x);
    sonda.boundingBox.max.set(f, c, s);
    this.aparece = Math.min(1, this.aparece + dt / APARECE);
    if (p.lamparas) this.prenden = Math.min(1, this.prenden + dt / APARECE);
    else this.prenden = 0;
    sonda.resolution.set(
      // mientras pasa la hora, la cuenta anterior sigue el brillo del cielo
      cambio,
      suave(this.aparece),
      p.lamparas ? this.encendidas() : SIN_LAMPARAS,
    );
    return this.aparece < 1 || (p.lamparas !== "" && this.nivel > 0 && this.prenden < 1);
  }
  /** Cuánto alumbran las luces en este momento. */
  private encendidas() {
    return this.nivel * suave(this.prenden);
  }
  /** Si a esa casa no le falta ninguna cuenta. */
  private alDia(h: Hecha) {
    return h.luz === this.escena?.clave && (!this.nivel || h.lamparas === this.luces?.clave);
  }
  /** La luz de los ambientes comparada con la de afuera: el promedio de unos puntos de la casa (en su marco, x-y-z seguidos). */
  deLosAmbientes(puntos: readonly number[]): number {
    const n = puntos.length / 3;
    if (!this.puesta || !n) return 1;
    return this.responder((v) => {
      let suma = 0;
      for (let i = 0; i < puntos.length; i += 3)
        suma += Math.log(
          Math.max(
            1e-3,
            v.comparada(puntos[i]!, puntos[i + 1]!, puntos[i + 2]!, this.encendidas()),
          ),
        );
      return Math.exp(suma / n);
    });
  }
  /** Cuánta luz hay en un punto del mundo comparada con la de afuera (1 = a cielo abierto). */
  comparada(p: THREE.Vector3): number {
    const casa = this.puesta && buscarCasa(this.scene);
    if (!casa) return 1;
    const giro = -casa.rotation.y,
      c = Math.cos(giro),
      s = Math.sin(giro),
      x = p.x - casa.position.x,
      z = p.z - casa.position.z,
      { y } = p;
    return this.responder((v) => v.comparada(c * x + s * z, y, c * z - s * x, this.encendidas()));
  }
  private responder(pregunta: (v: VolumenDeLuz) => number): number {
    this.pregunta = pregunta;
    if (this.puesta?.luz) this.respuesta = pregunta(this.puesta.volumen);
    return 1 + (this.respuesta - 1) * this.aparece;
  }

  private poner(h: Hecha, deUna = false) {
    if (!this.puesta) this.aparece = this.prenden = deUna ? 1 : 0;
    this.puesta = h;
    this.sonda.texture = h.textura;
    this.avisar();
  }
  private quitar() {
    this.puesta = null;
    this.sonda.texture = this.neutra;
    this.sonda.resolution.set(1, 0, SIN_LAMPARAS);
  }

  private enElMarco(l: LuzDeLaEscena, giro: number): LuzDeAfuera {
    const c = Math.cos(giro),
      s = Math.sin(giro),
      { tabla, sol, relleno, principal, solEnNubes, cieloEnNubes } = l.cielo,
      d: Terna = [0, 0, 0],
      h = principal.hacia;
    return {
      cielo: ([x, y, z], out) => {
        d[0] = c * x - s * z;
        d[1] = y;
        d[2] = s * x + c * z;
        cieloHacia(tabla, d, sol, out);
        if (l.nubes) sumarNubes(out, y, solEnNubes, cieloEnNubes);
        for (let k = 0; k < 3; k++) out[k]! += relleno[k]!;
        const gris = brillo(out);
        for (let k = 0; k < 3; k++) out[k] = gris + (out[k]! - gris) * l.tinte;
      },
      sol: { hacia: [c * h[0] + s * h[2], h[1], c * h[2] - s * h[0]], color: principal.color },
      suelo: l.suelo,
    };
  }

  private trabajar() {
    if (!this.trabajando && this.activa && this.viva && this.escena) void this.hacer();
  }
  private async hacer() {
    this.trabajando = true;
    try {
      while (this.viva && this.activa && this.escena) {
        const { firma, escena } = this;
        if (Number.isNaN(firma)) break;
        if (this.puesta?.firma === firma && this.alDia(this.puesta)) break;
        const falta = this.cambio + QUIETA - performance.now();
        if (falta > 0) {
          this.espera ??= setTimeout(() => {
            this.espera = null;
            this.trabajar();
          }, falta);
          break;
        }
        const sigue = () => this.viva && this.activa && this.firma === firma,
          h = this.hechas.get(firma) ?? (await this.construir(firma, sigue));
        // (si quedó por la mitad, nunca se vuelve a empezar sin soltar antes el hilo)
        if (!h || (h.luz !== escena.clave && !(await this.iluminar(h, escena, sigue)))) {
          await idle(50);
          continue;
        }
        if (this.puesta !== h) this.poner(h);
        else this.avisar();
        // las luces, después: mientras se cuentan ya se ve la casa a la luz de la noche
        const { luces } = this;
        if (!this.nivel || !luces || h.lamparas === luces.clave) continue;
        if (await this.encender(h, luces, sigue)) this.avisar();
        else await idle(50);
      }
    } catch (e) {
      this.viva = false;
      this.quitar();
      this.fallo(e);
    } finally {
      this.trabajando = false;
    }
  }
  private async construir(firma: number, sigue: () => boolean): Promise<Hecha | null> {
    const casa = buscarCasa(this.scene),
      hay = casa && juntarPiezas(casa);
    if (!hay) return ((this.firma = Number.NaN), null);
    const { bloques, grilla } = bloquesPara(hay.caja, this.detalle),
      hecho = Symbol();
    const seguir = async (t: Parameters<typeof enTandas<void>>[0]) =>
      (await enTandas(marcar(t, hecho), sigue)) === hecho;
    if (!(await seguir(ponerPiezas(bloques, hay.piezas)))) return null;
    const volumen = new VolumenDeLuz(bloques, grilla, this.detalle.rayos);
    if (!(await seguir(volumen.trazar(this.luces?.lamparas.map((l) => l.en))))) return null;
    const h: Hecha = {
      firma,
      interior: this.interior,
      volumen,
      textura: textura(grilla.fx, grilla.fz, grilla.fy * 3),
      luz: "",
      claridad: 1,
      lamparas: "",
    };
    this.hechas.set(firma, h);
    for (const [k, v] of this.hechas) {
      if (this.hechas.size <= this.detalle.casas) break;
      if (v === this.puesta || v === h) continue;
      v.textura.dispose();
      this.hechas.delete(k);
    }
    return h;
  }
  private async iluminar(h: Hecha, l: LuzDeLaEscena, sigue: () => boolean): Promise<boolean> {
    const casa = buscarCasa(this.scene),
      hecho = Symbol();
    if (!casa) return false;
    h.luz = "";
    function* todo() {
      yield* h.volumen.iluminar(luz);
      yield* h.volumen.volcar(datosDe(h.textura), aMedia, h.textura.image.height);
    }
    const luz = this.enElMarco(l, -casa.rotation.y);
    if ((await enTandas(marcar(todo(), hecho), sigue)) !== hecho) return false;
    h.textura.needsUpdate = true;
    h.luz = l.clave;
    h.claridad = claridad(h.volumen.abierto);
    if (this.puesta === h && this.pregunta) this.respuesta = this.pregunta(h.volumen);
    return true;
  }

  /** Cuenta las luces de la casa. Van en la misma textura, a continuación del día: los sombreadores de la placa no dan para una más. */
  private async encender(h: Hecha, l: LucesDeLaCasa, sigue: () => boolean): Promise<boolean> {
    const { volumen } = h,
      { fx, fy, fz } = volumen.g,
      doble = textura(fx, 2 * fz, fy * 3),
      hecho = Symbol();
    function* todo() {
      yield* volumen.encender(l.lamparas, l.suelo);
      yield* volumen.volcarLamparas(datosDe(doble), aMedia);
    }
    const termino = (await enTandas(marcar(todo(), hecho), sigue)) === hecho;
    if (!termino || !this.viva) {
      doble.dispose();
      return false;
    }
    const antes = datosDe(h.textura),
      filas = h.textura.image.height,
      datos = datosDe(doble);
    for (let capa = 0; capa < fy * 3; capa++) {
      const desde = capa * filas * fx * 4;
      datos.set(antes.subarray(desde, desde + fz * fx * 4), capa * 2 * fz * fx * 4);
    }
    h.textura.dispose();
    h.textura = doble;
    h.lamparas = l.clave;
    this.prenden = 0;
    if (this.puesta === h) this.sonda.texture = doble;
    return true;
  }

  soltar() {
    this.viva = false;
    if (this.espera) clearTimeout(this.espera);
    this.quitar();
    for (const h of this.hechas.values()) h.textura.dispose();
    this.hechas.clear();
    this.neutra.dispose();
  }
}
/** Corre una tarea y al terminar devuelve `valor`: así se distingue una tarea terminada de una abandonada. */
function* marcar<T>(t: Generator<void, void>, valor: T): Generator<void, T> {
  yield* t;
  return valor;
}

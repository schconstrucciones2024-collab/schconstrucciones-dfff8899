import * as THREE from "three";
import type { MotorDeNubes } from "./motorDeNubes";

/**
 * Cuándo se calculan las nubes y cuál de los dos mapas se ve. Hay un mapa a la vista (A) y otro que se prepara (B):
 *
 * - al abrir el visor, el primero aparece apenas está completa su primera pasada;
 * - si cambia la hora, cambia de qué lado les da el sol: cuando el control queda quieto se prepara otro y se pasa de uno al otro;
 * - con el cielo en movimiento, el viento corre el mapa que se ve y, cada tanto, se prepara el de un rato después;
 * - si cambia la calidad, se sigue viendo el mapa de antes hasta que está el nuevo.
 *
 * No sabe de React ni dibuja nada: recibe el motor y los uniforms.
 */

/** Velocidad del viento a la altura de las nubes y hacia dónde las lleva (km/s): unos 30 km/h. */
export const VIENTO = new THREE.Vector2(0.94, 0.34).multiplyScalar(0.0085);
/** Cuánto se corren antes de preparar el mapa siguiente (km) y en cuánto se pasa de uno al otro (s). */
const TRAMO = 0.08,
  PASE_DERIVA = 7;
/** Cuánto cambian de forma mientras se mueven (km de ruido por segundo). */
const EVOLUCION = 0.0011;
/** Aparición de las primeras nubes y paso al mapa de otra hora (s). */
const APARECE = 1.4,
  PASE_HORA = 1;
/** Con cuánto giro de la luz (rad) hay que rehacerlas y cuánto se espera a que quede quieta (ms). */
const GIRO = 0.02,
  QUIETA = 260;

export type Motor = Pick<MotorDeNubes, "empezar" | "avanzar" | "entregar" | "mapa">;
export type UniformsDeNubes = {
  nubesA: { value: THREE.Texture | null };
  nubesB: { value: THREE.Texture | null };
  nubesMezcla: { value: number };
  nubesHay: { value: number };
  nubesCorreA: { value: THREE.Vector2 };
  nubesCorreB: { value: THREE.Vector2 };
};
type Mapa = { viento: THREE.Vector2; luz: THREE.Vector3 };

const suave = (t: number) => t * t * (3 - 2 * t);

export class GuionDeNubes {
  private visto: Mapa | null = null;
  private haciendo: (Mapa & { para: "abrir" | "hora" | "deriva" }) | null = null;
  private pase: { dura: number; t: number } | null = null;
  /** El mapa a la vista es el que el motor todavía está afinando. */
  private afinando = false;
  private readonly viento = new THREE.Vector2();
  private evolucion = 0;
  private readonly luzNueva = new THREE.Vector3();
  private cambio = 0;
  /** El mapa a la vista lo hizo otro motor: hay que hacer el propio y, cuando ya no se vea el otro, avisar para que se libere. */
  private soltar: (() => void) | null = null;
  private heredado = false;

  constructor(
    private readonly motor: Motor,
    private readonly u: UniformsDeNubes,
    /** Avisa que las nubes que se ven son otras (hay que rehacer los reflejos). */
    private readonly otras: () => void,
    /** Movimiento reducido: todo aparece de una vez. */
    private readonly quieto = false,
    /** El guion que se reemplaza y cómo liberar su motor. */
    previo?: { guion: GuionDeNubes; soltar: () => void },
  ) {
    if (!previo?.guion.visto) {
      this.limpiar();
      previo?.soltar();
      return;
    }
    const { guion, soltar } = previo;
    this.visto = guion.visto;
    this.viento.copy(guion.viento);
    this.evolucion = guion.evolucion;
    // (el anterior puede estar mostrando, a su vez, el de otro)
    this.soltar = () => {
      guion.soltarAnterior();
      soltar();
    };
    this.heredado = true;
    u.nubesMezcla.value = 0;
    u.nubesB.value = null;
  }

  /** ¿Ya se ve algún mapa? */
  get hay() {
    return this.visto !== null;
  }

  private pedir(para: "abrir" | "hora" | "deriva", luz: THREE.Vector3) {
    // el que se ve no se toca: el motor sigue en el otro
    if (this.afinando) {
      this.motor.entregar();
      this.afinando = false;
    }
    const viento = this.viento.clone();
    // se calcula para el medio del tramo en el que se va a ver
    if (para === "deriva") viento.addScaledVector(VIENTO, TRAMO / VIENTO.length());
    this.haciendo = { para, viento, luz: luz.clone() };
    this.motor.empezar({ sol: this.haciendo.luz, viento, cobertura: 1, evolucion: this.evolucion });
  }

  /**
   * Un rato de trabajo, una vez por cuadro del navegador. `luz`: hacia dónde está lo que alumbra a las nubes. Devuelve si cambió lo que se ve.
   */
  trabajar(ahora: number, luz: THREE.Vector3, deriva: boolean): boolean {
    if (this.pase) return false;
    if (this.heredado) {
      this.heredado = false;
      this.pedir("hora", luz);
    }
    const { haciendo, visto } = this,
      con = haciendo && haciendo.para !== "deriva" ? haciendo.luz : (visto?.luz ?? haciendo?.luz);
    if (!con) this.pedir("abrir", luz);
    else if (luz.angleTo(con) > GIRO) {
      if (this.cambio === 0 || luz.angleTo(this.luzNueva) > 1e-3) this.cambio = ahora;
      this.luzNueva.copy(luz);
      if (ahora - this.cambio >= QUIETA) {
        this.cambio = 0;
        this.pedir(visto ? "hora" : "abrir", luz);
      }
    } else {
      this.cambio = 0;
      if (!haciendo && deriva && visto && this.viento.distanceTo(visto.viento) > TRAMO)
        this.pedir("deriva", luz);
    }
    const h = this.haciendo;
    if (!h) return false;
    const avance = this.motor.avanzar();
    if (avance !== "primera" && avance !== "lista") return false;
    if (h.para === "abrir") {
      if (!this.afinando) {
        this.u.nubesA.value = this.motor.mapa;
        this.visto = h;
        this.afinando = true;
      }
      if (avance === "lista") {
        this.motor.entregar();
        this.afinando = false;
        this.haciendo = null;
      }
      this.otras();
      return true;
    }
    if (avance !== "lista") return false;
    this.u.nubesB.value = this.motor.mapa;
    this.pase = { dura: h.para === "deriva" ? PASE_DERIVA : PASE_HORA, t: 0 };
    if (h.para === "hora") this.otras();
    return true;
  }

  /** Un cuadro del visor: corre el viento, la aparición y el paso de un mapa al otro. Devuelve si hace falta seguir dibujando. */
  mostrar(dt: number, deriva: boolean): boolean {
    const { u } = this;
    if (deriva) {
      this.viento.addScaledVector(VIENTO, dt);
      this.evolucion += EVOLUCION * dt;
    }
    if (!this.visto) return false;
    if (u.nubesHay.value < 1)
      u.nubesHay.value = this.quieto ? 1 : Math.min(1, u.nubesHay.value + dt / APARECE);
    if (this.pase && this.haciendo) {
      this.pase.t = this.quieto ? 1 : Math.min(1, this.pase.t + dt / this.pase.dura);
      u.nubesMezcla.value = suave(this.pase.t);
      if (this.pase.t >= 1) {
        // B pasa a ser el que se ve
        this.motor.entregar();
        u.nubesA.value = u.nubesB.value;
        this.visto = this.haciendo;
        this.haciendo = null;
        this.pase = null;
        u.nubesMezcla.value = 0;
        u.nubesB.value = null;
        this.soltarAnterior();
      }
    }
    u.nubesCorreA.value.subVectors(this.viento, this.visto.viento);
    if (this.haciendo && this.pase)
      u.nubesCorreB.value.subVectors(this.viento, this.haciendo.viento);
    return u.nubesHay.value < 1 || this.pase !== null;
  }

  /** Muestra un mapa hecho de otra forma (la foto de respaldo). */
  mostrarFijo(mapa: THREE.Texture) {
    this.limpiar();
    this.visto = { viento: this.viento.clone(), luz: new THREE.Vector3(0, 1, 0) };
    this.u.nubesA.value = mapa;
    this.otras();
  }

  private soltarAnterior() {
    this.soltar?.();
    this.soltar = null;
  }

  /** Deja el cielo despejado. */
  limpiar() {
    const { u } = this;
    u.nubesHay.value = 0;
    u.nubesMezcla.value = 0;
    u.nubesA.value = u.nubesB.value = null;
    u.nubesCorreA.value.set(0, 0);
    u.nubesCorreB.value.set(0, 0);
    this.visto = this.haciendo = this.pase = null;
    this.afinando = this.heredado = false;
    this.soltarAnterior();
  }
}

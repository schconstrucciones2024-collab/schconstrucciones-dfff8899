/**
 * Cuánto cielo se calcula por vez. La placa avisa cuándo terminó el pedazo anterior (`fenceSync`): si tardó menos de un cuadro, el próximo es
 * más grande; si tardó varios, más chico. Así una compu con placa termina las nubes en un par de segundos y una modesta, en más tiempo pero sin
 * trabar el visor.
 */
export const PEDAZO = { inicial: 96, minimo: 24, maximo: 384 } as const;

/** Lado del próximo pedazo (píxeles) según en cuántos cuadros terminó el anterior. */
export function proximoPedazo(lado: number, cuadros: number): number {
  const k = cuadros <= 1 ? 1.35 : cuadros <= 2 ? 1 : cuadros <= 4 ? 0.7 : 0.5;
  return Math.round(Math.min(PEDAZO.maximo, Math.max(PEDAZO.minimo, lado * k)));
}

export type Pedazo = { x: number; y: number; ancho: number; alto: number; muestra: number };

/** Recorre el mapa de a pedazos, por franjas, una vez por muestra. El tamaño se puede cambiar entre un pedazo y otro. */
export class Recorrido {
  private x = 0;
  private y = 0;
  private franja = 0;
  private muestra = 0;
  constructor(
    readonly lado: number,
    readonly muestras: number,
  ) {}
  /** El próximo pedazo, de `tam` píxeles de lado, o `null` si ya está todo. */
  siguiente(tam: number): Pedazo | null {
    if (this.muestra >= this.muestras) return null;
    if (this.x === 0) this.franja = Math.min(tam, this.lado - this.y);
    const p = {
      x: this.x,
      y: this.y,
      // un resto más angosto que medio pedazo se hace junto
      ancho: this.lado - this.x < tam * 1.5 ? this.lado - this.x : tam,
      alto: this.franja,
      muestra: this.muestra,
    };
    this.x += p.ancho;
    if (this.x >= this.lado) {
      this.x = 0;
      this.y += this.franja;
      if (this.y >= this.lado) {
        this.y = 0;
        this.muestra++;
      }
    }
    return p;
  }
  /** Cuántas muestras enteras lleva. */
  get hechas() {
    return this.muestra;
  }
  get completo() {
    return this.muestra >= this.muestras;
  }
}

import * as THREE from "three";
import type { P3 } from "./puebloMalla";

type Dueno = readonly [x: number, y: number, z: number, radio: number];
const SUELTO: Dueno = [0, 0, 0, 0];

/** Los cables de la calle, los alambres de los cercos y los vientos de las barcas: van todos juntos en un solo `LineSegments`. */
export class Hilos {
  private readonly puntos: number[] = [];
  private readonly duenos: number[] = [];
  /** Centro y radio de lo que los sostiene, para apartarse de la vista junto con eso (como en `Malla.parte`). */
  private dueno = SUELTO;

  /** De acá en más son de una construcción; sin nada, cada tramo se aparta por su cuenta. */
  de(...dueno: Dueno | []) {
    this.dueno = dueno.length ? dueno : SUELTO;
    return this;
  }
  linea(a: P3, b: P3) {
    this.puntos.push(...a, ...b);
    this.duenos.push(...this.dueno, ...this.dueno);
  }
  /** Un cable que cuelga entre dos puntos, en `tramos` partes. */
  tender(de: P3, a: P3, comba: number, tramos: number) {
    const en = (t: number): P3 => [
      de[0] + (a[0] - de[0]) * t,
      de[1] + (a[1] - de[1]) * t - 4 * comba * t * (1 - t),
      de[2] + (a[2] - de[2]) * t,
    ];
    for (let i = 0; i < tramos; i++) this.linea(en(i / tramos), en((i + 1) / tramos));
  }
  geometria(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.puntos), 3));
    g.setAttribute("dueno", new THREE.BufferAttribute(new Float32Array(this.duenos), 4));
    g.computeBoundingSphere();
    return g;
  }
}

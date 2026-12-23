import * as THREE from "three";
import { PIEDRAS } from "@/lib/rocas";

/**
 * Lee `public/paisaje/rocas.bin` (lo arma `tools/paisaje/rocas.py`): por piedra y nivel de detalle, posiciones, normales, cuánto cielo
 * ve cada vértice, cuán metido está en una grieta y los triángulos. Todo en enteros chicos: 230 KB para siete piedras.
 */

export type ModeloRoca = { niveles: THREE.BufferGeometry[] };

/** Lo que vale 32767 en las posiciones, en radios. */
const ESCALA = 1.5;
const alCuatro = (n: number) => Math.ceil(n / 4) * 4;

export function leerRocas(datos: ArrayBuffer): ModeloRoca[] {
  return PIEDRAS.map(({ niveles }) => ({
    niveles: niveles.map(({ desde, vertices: n, triangulos }) => {
      const pos = new Int16Array(datos, desde, n * 3),
        en = desde + alCuatro(n * 6),
        normales = new Int8Array(datos, en, n * 4),
        luz = new Uint8Array(datos, en, n * 4),
        grieta = new Uint8Array(datos, en + n * 4, n),
        idx = new Uint16Array(datos, en + n * 4 + alCuatro(n), triangulos * 3),
        posicion = new Float32Array(n * 3),
        abierto = new Uint8Array(n * 2);
      for (let i = 0; i < n * 3; i++) posicion[i] = ((pos[i] as number) / 32767) * ESCALA;
      for (let i = 0; i < n; i++) {
        abierto[i * 2] = luz[i * 4 + 3] as number;
        abierto[i * 2 + 1] = grieta[i] as number;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(posicion, 3));
      // el cuarto valor (la luz) no se usa como normal: va por alineación
      g.setAttribute("normal", new THREE.BufferAttribute(normales.slice(), 4, true));
      g.setAttribute("abierto", new THREE.BufferAttribute(abierto, 2, true));
      g.setIndex(new THREE.BufferAttribute(idx.slice(), 1));
      g.computeBoundingSphere();
      return g;
    }),
  }));
}

let pedido: Promise<ModeloRoca[]> | null = null;
/** Descarga las rocas una sola vez; si falla, se puede volver a intentar. */
export function cargarRocas(): Promise<ModeloRoca[]> {
  pedido ??= fetch("/paisaje/rocas.bin")
    .then((r) => {
      if (!r.ok) throw new Error(`rocas.bin: ${r.status}`);
      return r.arrayBuffer();
    })
    .then(leerRocas)
    .catch((error: unknown) => {
      pedido = null;
      throw error;
    });
  return pedido;
}

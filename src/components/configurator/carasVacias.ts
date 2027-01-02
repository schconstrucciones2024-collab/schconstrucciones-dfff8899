import * as THREE from "three";

/** Por debajo de este alto (m), un triángulo no tiene superficie. */
const MINIMO = 1e-6;

/**
 * Saca los triángulos sin superficie, que aparecen al recortar una pieza cuando un hueco toca el borde o dos puntos del contorno se repiten. Una
 * cara así no mira hacia ningún lado (su normal es cero) y no debería verse, pero al redondear sus vértices la placa a veces le pinta un píxel, y ese
 * píxel sale sin un color válido. Cambia la malla que recibe, que no puede tener índice, y la devuelve.
 */
export function sinCarasVacias<G extends THREE.BufferGeometry>(g: G): G {
  const p = g.getAttribute("position"),
    [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    quedan: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    const largo = Math.max(b.length(), c.length(), b.distanceTo(c));
    if (b.cross(c).length() > largo * MINIMO) quedan.push(i, i + 1, i + 2);
  }
  if (quedan.length === p.count) return g;
  for (const [nombre, attr] of Object.entries(g.attributes)) {
    const n = attr.itemSize,
      datos = new Float32Array(quedan.length * n);
    quedan.forEach((de, i) => {
      for (let k = 0; k < n; k++) datos[i * n + k] = attr.getComponent(de, k);
    });
    g.setAttribute(nombre, new THREE.BufferAttribute(datos, n));
  }
  g.clearGroups();
  return g;
}

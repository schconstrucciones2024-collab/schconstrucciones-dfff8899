import * as THREE from "three";

/** Mezcla un número en la firma (enteros de 32 bits; los decimales cuentan hasta la décima de milímetro). */
const mezclar = (h: number, v: number) => {
  const x = Math.imul(h ^ Math.round(v * 1e4), 0x01000193);
  return x ^ (x >>> 15);
};
const mezclarMatriz = (h: number, m: THREE.Matrix4) => {
  for (const v of m.elements) h = mezclar(h, v);
  return h;
};
const versionDe = (
  a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null | undefined,
) => (a ? ("version" in a ? a.version : a.data.version) : 0);

/**
 * Firma de todo lo que interviene en las sombras: qué piezas a la vista dan sombra, dónde están y con qué forma, y dónde está la
 * luz. Mientras no cambie, el mapa de sombras sirve tal como está: girar la cámara no obliga a rehacerlo.
 * Devuelve `NaN` (distinto de todo, incluso de sí mismo) si alguna luz todavía no tiene su mapa.
 */
export function firmaDeSombras(scene: THREE.Object3D): number {
  let h = 0x811c9dc5,
    falta = false;
  scene.traverseVisible((o) => {
    if (!o.castShadow) return;
    if ((o as THREE.Light).isLight) {
      const luz = o as THREE.DirectionalLight;
      if (!luz.shadow?.map) falta = true;
      h = mezclarMatriz(h, luz.matrixWorld);
      if (luz.target) h = mezclarMatriz(h, luz.target.matrixWorld);
      const { x, y, z } = luz.shadow.camera.up;
      h = mezclar(mezclar(mezclar(h, x), y), z);
      return;
    }
    const pieza = o as THREE.Mesh;
    if (!pieza.isMesh) return;
    h = mezclarMatriz(mezclar(mezclar(h, pieza.id), pieza.geometry.id), pieza.matrixWorld);
    h = mezclar(h, versionDe(pieza.geometry.attributes.position));
    // El follaje da sombra según su recorte: si la imagen llega después, hay que rehacerla.
    for (const m of Array.isArray(pieza.material) ? pieza.material : [pieza.material]) {
      const { map, alphaMap, alphaTest } = m as THREE.MeshStandardMaterial;
      h = mezclar(
        mezclar(mezclar(mezclar(h, alphaTest), m.visible ? 1 : 0), map?.id ?? 0),
        (map?.version ?? 0) + (alphaMap?.version ?? 0),
      );
    }
    const varias = pieza as THREE.InstancedMesh;
    if (varias.isInstancedMesh)
      h = mezclar(mezclar(h, varias.count), varias.instanceMatrix.version);
  });
  return falta ? Number.NaN : h;
}

/** Un cuarto de vuelta: la grilla del mapa de sombras se ve igual cada 90°. */
const CUARTO = Math.PI / 2;

/**
 * Hacia dónde queda «arriba» en el mapa de sombras del sol, para que ningún borde de la casa (a lo largo, a lo ancho o vertical)
 * quede casi alineado con la grilla del mapa. Un borde casi alineado pasa de una fila a la otra cada muchos casilleros, y la sombra
 * fina que da (bajo una moldura o un alféizar) se ve cortada en rayitas; con más ángulo, esos escalones miden pocos centímetros y el
 * difuminado los empareja. Siempre se puede quedar a 15° o más de las tres direcciones.
 * `sol`: hacia dónde está la luz. `giro`: rotación de la casa, como en `toWorld`.
 */
export function arribaDeSombras(
  sol: THREE.Vector3,
  giro: number,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  const s = sol.clone().normalize(),
    derecha = new THREE.Vector3(0, 1, 0).cross(s);
  if (derecha.lengthSq() < 1e-6) derecha.set(1, 0, 0);
  derecha.normalize();
  const arriba = s.clone().cross(derecha),
    c = Math.cos(giro),
    n = Math.sin(giro);
  const angulos: number[] = [];
  for (const [x, y, z] of [
    [c, 0, n],
    [-n, 0, c],
    [0, 1, 0],
  ] as const) {
    const a = derecha.x * x + derecha.y * y + derecha.z * z,
      b = arriba.x * x + arriba.y * y + arriba.z * z;
    // un borde que apunta casi al sol no tiene dirección en el mapa
    if (Math.hypot(a, b) > 0.1) angulos.push(((Math.atan2(b, a) % CUARTO) + CUARTO) % CUARTO);
  }
  angulos.sort((p, q) => p - q);
  // el medio del hueco más grande entre las direcciones de los bordes
  let mejor = 0,
    hueco = -1;
  angulos.forEach((a, i) => {
    const sigue = angulos[i + 1] ?? angulos[0]! + CUARTO;
    if (sigue - a > hueco) {
      hueco = sigue - a;
      mejor = a + hueco / 2;
    }
  });
  if (mejor > CUARTO / 2) mejor -= CUARTO;
  return out
    .copy(arriba)
    .multiplyScalar(Math.cos(mejor))
    .addScaledVector(derecha, -Math.sin(mejor));
}

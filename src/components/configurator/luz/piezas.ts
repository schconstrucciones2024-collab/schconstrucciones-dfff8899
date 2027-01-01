import * as THREE from "three";
import { Bloques, type Caja, type Pieza, type Terna } from "@/lib/bloquesDeLuz";
import type { Tarea } from "@/lib/tandas";

/**
 * De la casa que se dibuja a las piezas con las que se cuenta la luz: las mismas mallas, cada una con el color medio de su material. No hay
 * que cargar nada a mano: un mueble o un techo nuevo entra solo en la cuenta.
 */

/** Marca del grupo de la casa (ver `House`). */
export const ES_LA_CASA = { casa: true } as const;
export const buscarCasa = (scene: THREE.Object3D) =>
  scene.children.find((o) => o.userData.casa === true) ?? null;

const mezclar = (h: number, v: number) => {
  const x = Math.imul(h ^ Math.round(v * 1e4), 0x01000193);
  return x ^ (x >>> 15);
};
const mezclarTexto = (h: number, t: string) => {
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return h;
};
type Atributo = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const versionDe = (a: Atributo | undefined) =>
  a ? ("version" in a ? a.version : a.data.version) : 0;
const materiales = (m: THREE.Mesh) => (Array.isArray(m.material) ? m.material : [m.material]);

/**
 * Lo que frena la luz: lo que da o recibe sombra y no es transparente. Deja afuera vidrios, guías, rótulos y marcas de selección. Un vidrio se reconoce
 * porque no tapa lo que tiene atrás (`depthWrite`), aunque sea opaco para lo que refleja (ver `crearVidrio`).
 */
const cuenta = (o: THREE.Object3D): o is THREE.Mesh =>
  (o as THREE.Mesh).isMesh && (o.castShadow || o.receiveShadow);
const tapa = (m: THREE.Material) =>
  m.visible && !(m.transparent && (m.opacity < 1 || !m.depthWrite));

/**
 * Firma de la casa: cambia cuando cambia algo de lo que depende la luz (una pared, un mueble, el color de un piso) y no cuando se abre una
 * puerta al caminar: la cuenta no se rehace con cada puerta. No depende de dónde está la casa ni de hacia dónde mira.
 */
export function firmaDeLaCasa(casa: THREE.Object3D): number {
  let h = 0x811c9dc5;
  const ver = (o: THREE.Object3D) => {
    if (!o.visible) return;
    if (o !== casa) for (const v of o.matrix.elements) h = mezclar(h, v);
    const abertura: unknown = o.userData.abertura;
    if (typeof abertura === "string") {
      h = mezclarTexto(h, abertura);
      return;
    }
    if (cuenta(o)) {
      h = mezclar(
        mezclar(mezclar(h, o.id), o.geometry.id),
        versionDe(o.geometry.attributes.position),
      );
      for (const m of materiales(o)) {
        if (!tapa(m)) continue;
        const { map, color } = m as THREE.MeshStandardMaterial;
        h = mezclar(mezclar(h, map?.id ?? 0), map?.version ?? 0);
        if (color) h = mezclar(mezclar(mezclar(h, color.r), color.g), color.b);
      }
      const varias = o as THREE.InstancedMesh;
      if (varias.isInstancedMesh)
        h = mezclar(mezclar(h, varias.count), varias.instanceMatrix.version);
    }
    for (const c of o.children) ver(c);
  };
  ver(casa);
  return h;
}

/** Lado de la copia reducida con la que se saca el color medio de una imagen. */
const MUESTRA = 16;
const medios = new WeakMap<THREE.Texture, { version: number; color: Terna }>();
const aLineal = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
let lienzo: CanvasRenderingContext2D | null = null;
/** Color medio de una textura de color (lineal), o `null` si todavía no llegó la imagen. */
export function colorMedio(t: THREE.Texture): Terna | null {
  const ya = medios.get(t);
  if (ya && ya.version === t.version) return ya.color;
  const imagen = t.image as (CanvasImageSource & { width?: number }) | { data?: unknown } | null;
  if (!imagen || !(imagen as { width?: number }).width) return null;
  const color: Terna = [0, 0, 0],
    datos = (imagen as { data?: unknown }).data;
  let px: ArrayLike<number>;
  if (datos instanceof Uint8Array || datos instanceof Uint8ClampedArray) px = datos;
  else {
    lienzo ??= Object.assign(document.createElement("canvas"), {
      width: MUESTRA,
      height: MUESTRA,
    }).getContext("2d", { willReadFrequently: true });
    if (!lienzo) return null;
    lienzo.drawImage(imagen as CanvasImageSource, 0, 0, MUESTRA, MUESTRA);
    px = lienzo.getImageData(0, 0, MUESTRA, MUESTRA).data;
  }
  const salto = 4 * Math.max(1, Math.floor(px.length / 4 / 1024));
  let n = 0;
  for (let i = 0; i + 2 < px.length; i += salto, n++)
    for (let c = 0; c < 3; c++) color[c]! += aLineal(px[i + c]! / 255);
  for (let c = 0; c < 3; c++) color[c]! /= Math.max(1, n);
  medios.set(t, { version: t.version, color });
  return color;
}
/** Lo que se supone de una textura que todavía no llegó. */
const SIN_IMAGEN: Terna = [0.4, 0.38, 0.35];

function colorDe(m: THREE.Material, g: THREE.BufferGeometry): Terna {
  const { color, map, vertexColors } = m as THREE.MeshStandardMaterial,
    c: Terna = color ? [color.r, color.g, color.b] : [0.5, 0.5, 0.5];
  if (map) {
    const medio = colorMedio(map) ?? SIN_IMAGEN;
    for (let k = 0; k < 3; k++) c[k]! *= medio[k]!;
  }
  const tonos = vertexColors ? g.attributes.color : undefined;
  if (tonos) {
    const n = Math.min(64, tonos.count),
      suma: Terna = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const j = Math.floor((i * tonos.count) / n);
      suma[0] += tonos.getX(j) / n;
      suma[1] += tonos.getY(j) / n;
      suma[2] += tonos.getZ(j) / n;
    }
    for (let k = 0; k < 3; k++) c[k]! *= suma[k]!;
  }
  return c;
}

/** Las piezas de la casa y la caja que las contiene, en el marco de la casa. */
export function juntarPiezas(casa: THREE.Object3D): { piezas: Pieza[]; caja: Caja } | null {
  casa.updateWorldMatrix(true, true);
  const alMarco = casa.matrixWorld.clone().invert(),
    piezas: Pieza[] = [],
    total = new THREE.Box3(),
    caja = new THREE.Box3(),
    una = new THREE.Matrix4();
  casa.traverseVisible((o) => {
    if (!cuenta(o)) return;
    const g = o.geometry,
      a = g.attributes.position as Atributo | undefined;
    if (!a || !a.count) return;
    const entrelazado = "data" in a,
      pos = entrelazado ? a.data.array : a.array,
      paso = entrelazado ? a.data.stride : a.itemSize,
      inicio = entrelazado ? a.offset : 0,
      indice = g.index?.array ?? null,
      hasta = g.index ? g.index.count : a.count,
      mats = materiales(o),
      tramos = Array.isArray(o.material)
        ? g.groups.map((t) => ({ desde: t.start, cuantos: t.count, m: mats[t.materialIndex ?? 0] }))
        : [{ desde: 0, cuantos: hasta, m: mats[0] }],
      donde = alMarco.clone().multiply(o.matrixWorld);
    if (!g.boundingBox) g.computeBoundingBox();
    const varias = o as THREE.InstancedMesh,
      veces = varias.isInstancedMesh ? varias.count : 1;
    for (const { desde, cuantos, m } of tramos) {
      if (!m || !tapa(m)) continue;
      const color = colorDe(m, g);
      for (let i = 0; i < veces; i++) {
        const matriz = donde.clone();
        if (varias.isInstancedMesh) {
          varias.getMatrixAt(i, una);
          matriz.multiply(una);
        }
        caja.copy(g.boundingBox!).applyMatrix4(matriz);
        if (caja.max.y < 0.01) continue;
        total.union(caja);
        piezas.push({
          pos,
          paso,
          inicio,
          indice,
          desde,
          cuantos: Math.min(cuantos, hasta - desde),
          matriz: matriz.elements,
          color,
        });
      }
    }
  });
  if (!piezas.length || total.isEmpty()) return null;
  return {
    piezas,
    caja: {
      min: total.min.toArray() as Terna,
      max: total.max.toArray() as Terna,
    },
  };
}
/** Pone todas las piezas en los bloques. */
export function* ponerPiezas(bloques: Bloques, piezas: Pieza[]): Tarea<void> {
  for (const p of piezas) {
    yield* bloques.agregar(p);
    yield;
  }
  yield* bloques.cerrar();
}

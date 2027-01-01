import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { crearVidrio } from "../vidrio";
import { ES_LA_CASA, buscarCasa, colorMedio, firmaDeLaCasa, juntarPiezas } from "./piezas";

const pared = (color = "#cccccc") => {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(4, 2.6, 0.2),
    new THREE.MeshStandardMaterial({ color }),
  );
  m.castShadow = m.receiveShadow = true;
  m.position.set(0, 1.3, 2);
  return m;
};
let casa: THREE.Group, muro: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
beforeEach(() => {
  casa = new THREE.Group();
  Object.assign(casa.userData, ES_LA_CASA);
  muro = pared();
  casa.add(muro);
});

describe("de la casa que se dibuja a las piezas de la cuenta de la luz", () => {
  it("encuentra la casa en la escena", () => {
    const s = new THREE.Scene();
    expect(buscarCasa(s)).toBeNull();
    s.add(new THREE.Group(), casa);
    expect(buscarCasa(s)).toBe(casa);
  });
  it("cada malla entra con su material, en el marco de la casa aunque esté corrida y girada", () => {
    casa.position.set(30, 0, -12);
    casa.rotation.y = 0.7;
    const r = juntarPiezas(casa)!;
    expect(r.piezas).toHaveLength(1);
    expect(r.caja.min.map((v) => +v.toFixed(3))).toEqual([-2, 0, 1.9]);
    expect(r.caja.max.map((v) => +v.toFixed(3))).toEqual([2, 2.6, 2.1]);
    expect(r.piezas[0]!.color[0]).toBeCloseTo(muro.material.color.r, 6);
    expect(r.piezas[0]!.cuantos).toBe(36);
  });
  it("los vidrios de las aberturas, lo invisible y las guías no frenan la luz", () => {
    const vidrio = pared(),
      guia = pared(),
      oculto = pared();
    // el de verdad: si dejara de reconocerse como vidrio, todos los ambientes quedarían a oscuras
    vidrio.material = crearVidrio(1);
    guia.castShadow = guia.receiveShadow = false;
    oculto.visible = false;
    casa.add(vidrio, guia, oculto);
    expect(juntarPiezas(casa)!.piezas).toHaveLength(1);
  });
  it("las mallas repetidas entran una vez por copia y las de varios materiales, una por tramo", () => {
    const varias = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), muro.material, 3);
    varias.castShadow = true;
    for (let i = 0; i < 3; i++)
      varias.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 2, 1, 0));
    const caja = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      ["#f00", "#0f0", "#00f", "#ff0", "#0ff", "#f0f"].map(
        (color) => new THREE.MeshStandardMaterial({ color }),
      ),
    );
    caja.castShadow = true;
    casa.add(varias, caja);
    expect(juntarPiezas(casa)!.piezas).toHaveLength(1 + 3 + 6);
  });
  it("una casa vacía no tiene cuenta", () => {
    casa.clear();
    expect(juntarPiezas(casa)).toBeNull();
  });
});

describe("la firma de la casa", () => {
  const cambia = (f: () => void) => {
    const antes = firmaDeLaCasa(casa);
    f();
    casa.updateMatrixWorld(true);
    return firmaDeLaCasa(casa) !== antes;
  };
  beforeEach(() => casa.updateMatrixWorld(true));
  it("cambia si cambia algo de lo que depende la luz", () => {
    expect(cambia(() => muro.position.setX(0.5))).toBe(true);
    expect(cambia(() => muro.material.color.set("#884422"))).toBe(true);
    expect(cambia(() => casa.add(pared()))).toBe(true);
    expect(cambia(() => void (muro.geometry = new THREE.BoxGeometry(5, 2.6, 0.2)))).toBe(true);
    expect(cambia(() => void (muro.visible = false))).toBe(true);
  });
  it("no cambia si la casa se mueve o gira, ni con cada puerta que se abre al caminar", () => {
    expect(
      cambia(() => {
        casa.position.set(4, 0, 2);
        casa.rotation.y = 1;
      }),
    ).toBe(false);
    const puerta = new THREE.Group(),
      hoja = pared();
    puerta.userData.abertura = "puerta-1";
    puerta.add(hoja);
    casa.add(puerta);
    casa.updateMatrixWorld(true);
    expect(cambia(() => void (hoja.rotation.y = 1.2))).toBe(false);
    expect(cambia(() => void (puerta.userData.abertura = "puerta-2"))).toBe(true);
  });
});

describe("el color medio de una textura", () => {
  const de = (px: number[]) => {
    const t = new THREE.DataTexture(new Uint8Array(px), 2, 1);
    t.needsUpdate = true;
    return t;
  };
  it("se promedia en lineal, como lo hace la luz", () => {
    const c = colorMedio(de([0, 0, 0, 255, 255, 255, 255, 255]))!;
    for (const v of c) expect(v).toBeCloseTo(0.5, 5);
  });
  it("se vuelve a sacar si la textura cambia, y no hay color mientras no llegó la imagen", () => {
    const t = de([255, 0, 0, 255, 255, 0, 0, 255]);
    expect(colorMedio(t)![1]).toBe(0);
    t.image.data = new Uint8Array([0, 255, 0, 255, 0, 255, 0, 255]);
    t.needsUpdate = true;
    expect(colorMedio(t)![1]).toBeCloseTo(1, 6);
    expect(colorMedio(new THREE.Texture())).toBeNull();
  });
});

import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { cieloDeLaHora } from "@/lib/cieloDeLaHora";
import { arribaDeSombras, firmaDeSombras } from "./sombras";

const escena = () => {
  const scene = new THREE.Scene(),
    casa = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 6)),
    piso = new THREE.Mesh(new THREE.PlaneGeometry(50, 50)),
    sol = new THREE.DirectionalLight();
  casa.castShadow = true;
  sol.castShadow = true;
  sol.position.set(-12, 18, 10);
  sol.shadow.map = new THREE.WebGLRenderTarget(4, 4);
  scene.add(casa, piso, sol, sol.target);
  const firma = () => {
    scene.updateMatrixWorld();
    return firmaDeSombras(scene);
  };
  return { scene, casa, piso, sol, firma };
};

describe("las sombras se rehacen solo cuando algo cambia", () => {
  it("con la misma escena la firma se repite, aunque se mueva algo que no da sombra", () => {
    const { firma, piso } = escena(),
      antes = firma();
    piso.position.y = -0.2;
    expect(firma()).toBe(antes);
  });

  it("cambia si se mueve, se oculta, se agrega o se rehace una pieza que da sombra", () => {
    const { scene, casa, firma } = escena(),
      vistas = new Set([firma()]);
    casa.position.x = 0.01;
    vistas.add(firma());
    casa.geometry = new THREE.BoxGeometry(4, 3, 6);
    vistas.add(firma());
    casa.geometry.attributes.position!.needsUpdate = true;
    vistas.add(firma());
    const arbol = new THREE.InstancedMesh(
      new THREE.BoxGeometry(),
      new THREE.MeshBasicMaterial(),
      3,
    );
    arbol.castShadow = true;
    scene.add(arbol);
    vistas.add(firma());
    arbol.count = 2;
    vistas.add(firma());
    arbol.instanceMatrix.needsUpdate = true;
    vistas.add(firma());
    casa.visible = false;
    vistas.add(firma());
    expect(vistas.size).toBe(8);
  });

  it("cambia con la hora: el sol se mueve", () => {
    const { sol, firma } = escena(),
      antes = firma();
    sol.position.x += 0.5;
    expect(firma()).not.toBe(antes);
  });

  it("si la luz todavía no tiene mapa de sombras, siempre hay que hacerlo", () => {
    const { sol, firma } = escena();
    sol.shadow.map = null;
    expect(firma()).toBeNaN();
  });
});

describe("grilla del mapa de sombras", () => {
  /** Ángulo (en grados) entre una dirección del mundo y la línea más cercana de la grilla; `null` si apunta casi al sol. */
  const desvio = (borde: THREE.Vector3, sol: THREE.Vector3, arriba: THREE.Vector3) => {
    const camara = new THREE.OrthographicCamera();
    camara.up.copy(arriba);
    camara.position.copy(sol);
    camara.lookAt(0, 0, 0);
    camara.updateMatrixWorld();
    const v = borde.clone().transformDirection(camara.matrixWorldInverse),
      plano = Math.hypot(v.x, v.y);
    if (plano < 0.12) return null;
    const g = ((Math.atan2(v.y, v.x) * 180) / Math.PI + 360) % 90;
    return Math.min(g, 90 - g);
  };

  it("a toda hora y con la casa girada, ningún borde queda casi alineado con la grilla", () => {
    for (let hora = 0; hora < 24; hora += 0.5)
      for (const giro of [0, 0.3, Math.PI / 4, 2.2]) {
        const sol = new THREE.Vector3(...cieloDeLaHora(hora).principal.hacia),
          arriba = arribaDeSombras(sol, giro),
          c = Math.cos(giro),
          s = Math.sin(giro);
        expect(arriba.length()).toBeCloseTo(1, 6);
        expect(arriba.dot(sol.clone().normalize())).toBeCloseTo(0, 6);
        for (const borde of [
          new THREE.Vector3(c, 0, s),
          new THREE.Vector3(-s, 0, c),
          new THREE.Vector3(0, 1, 0),
        ]) {
          const d = desvio(borde, sol, arriba);
          if (d !== null) expect(d, `${hora} h, giro ${giro}`).toBeGreaterThan(14.9);
        }
      }
  });

  it("con la luz justo encima también devuelve una dirección válida", () => {
    const arriba = arribaDeSombras(new THREE.Vector3(0, 30, 0), 0);
    expect(arriba.length()).toBeCloseTo(1, 6);
    expect(arriba.y).toBeCloseTo(0, 6);
  });
});

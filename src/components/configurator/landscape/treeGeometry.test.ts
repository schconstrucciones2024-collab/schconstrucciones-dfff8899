import { describe, it, expect } from "vitest";
import * as THREE from "three";
import { FOREST_HEIGHT, generateTree, plantGeometry, type TreeDetail } from "./treeGeometry";

const kinds = ["pino", "eucalipto", "palmera", "arbusto"] as const;
const details: TreeDetail[] = [0, 1, 2];

const triangles = (g: THREE.BufferGeometry | null) =>
  g ? (g.index ? g.index.count : g.getAttribute("position").count) / 3 : 0;

function expectFinite(g: THREE.BufferGeometry, attribute: string) {
  const a = g.getAttribute(attribute).array as ArrayLike<number>;
  for (let i = 0; i < a.length; i++) expect(Number.isFinite(a[i])).toBe(true);
}

describe("árboles del paisaje", () => {
  it("arma todas las especies y niveles de detalle con geometría válida", () => {
    for (const kind of kinds)
      for (const detail of details) {
        const t = generateTree(kind, 11, { detail, form: "bosque" });
        expect(triangles(t.leaves)).toBeGreaterThan(0);
        expectFinite(t.leaves, "position");
        expectFinite(t.leaves, "normal");
        const uv = t.leaves.getAttribute("uv").array as ArrayLike<number>;
        for (let i = 0; i < uv.length; i++) {
          expect(uv[i]).toBeGreaterThanOrEqual(-1e-6);
          expect(uv[i]).toBeLessThanOrEqual(1 + 1e-6);
        }
        if (kind === "arbusto") expect(t.wood).toBeNull();
        else {
          expect(t.wood).not.toBeNull();
          expectFinite(t.wood!, "position");
          expectFinite(t.wood!, "normal");
        }
      }
  });

  it("cada nivel de detalle cuesta menos que el anterior", () => {
    for (const kind of ["pino", "eucalipto", "palmera"] as const) {
      const [near, mid, far] = details.map((detail) => {
        const t = generateTree(kind, 5, { detail, form: "bosque" });
        return triangles(t.wood) + triangles(t.leaves);
      });
      expect(near).toBeGreaterThan(mid!);
      expect(mid).toBeGreaterThan(far!);
      // presupuesto: un árbol lejano entra en pocas decenas de triángulos, uno cercano en pocos miles
      expect(far).toBeLessThan(400);
      expect(near).toBeLessThan(6000);
    }
  });

  it("tiene la altura de su especie, con el pie en el suelo", () => {
    for (const kind of kinds) {
      const t = generateTree(kind, 3, { detail: 0, form: "bosque" });
      const box = new THREE.Box3().setFromBufferAttribute(
        t.leaves.getAttribute("position") as THREE.BufferAttribute,
      );
      if (t.wood)
        box.union(
          new THREE.Box3().setFromBufferAttribute(
            t.wood.getAttribute("position") as THREE.BufferAttribute,
          ),
        );
      expect(box.max.y).toBeGreaterThan(FOREST_HEIGHT[kind] * 0.75);
      expect(box.max.y).toBeLessThan(FOREST_HEIGHT[kind] * 1.35);
      expect(box.min.y).toBeLessThan(0.3);
      expect(box.min.y).toBeGreaterThan(-0.5);
    }
  });

  it("cada semilla da un árbol distinto y la misma semilla, el mismo", () => {
    const a = generateTree("pino", 21, { detail: 1, form: "bosque" });
    const b = generateTree("pino", 21, { detail: 1, form: "bosque" });
    const c = generateTree("pino", 22, { detail: 1, form: "bosque" });
    expect(Array.from(a.leaves.getAttribute("position").array)).toEqual(
      Array.from(b.leaves.getAttribute("position").array),
    );
    expect(Array.from(a.leaves.getAttribute("position").array)).not.toEqual(
      Array.from(c.leaves.getAttribute("position").array),
    );
  });

  it("los árboles plantados junto a la casa respetan la altura pedida", () => {
    const t = generateTree("eucalipto", 900, { detail: 0, form: "aislado", height: 9 });
    expect(t.height).toBeCloseTo(9, 6);
  });
});

describe("pastos y helechos", () => {
  it("arma matas de tarjetas cruzadas apoyadas en el suelo", () => {
    for (const cell of [0, 1, 2, 3]) {
      const g = plantGeometry(cell, 0.6, 0.5);
      expect(triangles(g)).toBe(3 * 2);
      expectFinite(g, "position");
      const box = new THREE.Box3().setFromBufferAttribute(
        g.getAttribute("position") as THREE.BufferAttribute,
      );
      expect(box.min.y).toBeLessThanOrEqual(0);
      expect(box.min.y).toBeGreaterThan(-0.1);
    }
  });
});

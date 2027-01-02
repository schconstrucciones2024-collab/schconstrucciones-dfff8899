import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { stairGeometry, type Point, type Stair } from "@/config/geometry";
import { sinCarasVacias } from "./carasVacias";
import { cajasEscalera } from "./escaleraGeometria";
import { losaGeometry } from "./losa";
import { maderasGeometry, mineralGeometry, unir } from "./maderaMeshes";
import { MEZCLA_SHADER } from "./renderPipeline";

/** Caras sin superficie y vértices sin normal. Una sola alcanza para que, en algún ángulo, un píxel salga sin color válido. */
const fallas = (g: THREE.BufferGeometry) => {
  const plana = g.index ? g.toNonIndexed() : g,
    p = plana.getAttribute("position"),
    n = plana.getAttribute("normal"),
    [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let vacias = 0,
    sinNormal = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    if (b.cross(c).length() < 1e-10) vacias++;
  }
  for (let i = 0; i < n.count; i++)
    if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5)) sinNormal++;
  return { vacias, sinNormal };
};
const NINGUNA = { vacias: 0, sinNormal: 0 };

describe("caras sin superficie", () => {
  it("se sacan, y el resto de la pieza no cambia", () => {
    const g = new THREE.BoxGeometry(1, 2, 3).toNonIndexed(),
      antes = [...g.getAttribute("position").array];
    expect(sinCarasVacias(g).getAttribute("position").array).toHaveLength(antes.length);
    const p = new Float32Array([...antes, 0, 0, 0, 1, 0, 0, 2, 0, 0]),
      sucia = new THREE.BufferGeometry();
    sucia.setAttribute("position", new THREE.BufferAttribute(p, 3));
    sucia.computeVertexNormals();
    expect(fallas(sucia)).toEqual({ vacias: 1, sinNormal: 3 });
    const limpia = sinCarasVacias(sucia);
    expect(fallas(limpia)).toEqual(NINGUNA);
    expect([...limpia.getAttribute("position").array]).toEqual(antes);
  });

  it.each(["recta", "L", "U", "caracol"] as const)("escalera %s: no hay ninguna", (type) => {
    for (const closed of [false, true])
      for (const exterior of [false, true])
        for (const alto of [0.55, 1, 1.5, 2.85]) {
          const s = {
              id: "e",
              type,
              width: 0.9,
              closed,
              rail: true,
              exterior,
              reverse: false,
            } as Stair,
            g = stairGeometry(s, alto);
          for (const madera of [true, false]) {
            const { peldanos, estructura, baranda } = cajasEscalera(s, g, madera),
              cajas = [...peldanos, ...estructura, ...baranda],
              malla = madera ? maderasGeometry(cajas) : unir(cajas.map((c) => mineralGeometry(c)));
            expect(fallas(malla!), `${closed} ${exterior} ${alto} ${madera}`).toEqual(NINGUNA);
          }
        }
  });

  it("losa con el hueco de la escalera contra la pared: no hay ninguna y el hueco queda", () => {
    const planta: Point[] = [
        { x: -3.5, z: -3.5 },
        { x: 3.5, z: -3.5 },
        { x: 3.5, z: 3.5 },
        { x: -3.5, z: 3.5 },
      ],
      hueco = (x0: number, z0: number, x1: number, z1: number): Point[] => [
        { x: x0, z: z0 },
        { x: x1, z: z0 },
        { x: x1, z: z1 },
        { x: x0, z: z1 },
      ];
    for (const h of [
      hueco(1.7, -3.5, 2.6, 0),
      hueco(2.6, -3.5, 3.5, 0),
      hueco(-3.5, -1, -2.6, 2),
    ]) {
      const g = losaGeometry(planta, [h], 0.15);
      expect(fallas(g)).toEqual(NINGUNA);
      const p = g.getAttribute("position");
      let arriba = 0;
      for (let i = 0; i < p.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) =>
          new THREE.Vector3().fromBufferAttribute(p, i + k),
        ) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
        if (a.y > 0.149 && b.y > 0.149 && c.y > 0.149)
          arriba += b.sub(a).cross(c.sub(a)).length() / 2;
      }
      const [p0, , p2] = h as [Point, Point, Point, Point];
      expect(arriba).toBeCloseTo(49 - Math.abs((p2.x - p0.x) * (p2.z - p0.z)), 4);
    }
  });
});

it("la imagen de la escena se limpia, bit por bit, antes de que el brillo la esparza", () => {
  const { fragmentShader } = MEZCLA_SHADER;
  expect(fragmentShader).toContain("floatBitsToUint");
  // los compiladores de las placas borran estas dos formas de preguntarlo
  expect(fragmentShader).not.toMatch(/isnan|isinf|!=\s*c\b/);
});

import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { inside, presetPolygon } from "@/config/geometry";
import {
  LAMPARA_ALTO,
  SIN_LAMPARA,
  centroDeLaPlanta,
  crearSombraDelPiso,
  sombraDelPisoGeometry,
} from "./lampara";

const FORMAS = ["rectangular", "L", "U", "T", "escalonada"] as const;

describe("sombra del piso bajo la lámpara", () => {
  it("tapa toda la planta y crece con la altura de la casa, en todas las formas", () => {
    for (const forma of FORMAS)
      for (const alto of [0.25, 0.6, 2]) {
        const contour = presetPolygon(forma, 72),
          pie = centroDeLaPlanta(contour),
          g = sombraDelPisoGeometry(contour, alto),
          pos = g.getAttribute("position"),
          borde = g.getAttribute("borde"),
          n = contour.length;
        expect(pos.count, `${forma} ${alto}`).toBe(2 * n);
        // el límite real de la sombra (a mitad del borde difuso) es la planta proyectada desde la lámpara
        const escala = (alto + LAMPARA_ALTO) / LAMPARA_ALTO;
        for (let i = 0; i < n; i++) {
          const esperado = {
              x: (contour[i]!.x - pie.x) * escala,
              z: (contour[i]!.z - pie.z) * escala,
            },
            lejos = (k: number) => Math.hypot(pos.getX(k) - esperado.x, pos.getZ(k) - esperado.z);
          expect(borde.getX(i)).toBe(1);
          expect(borde.getX(n + i)).toBe(0);
          expect(lejos(i)).toBeLessThan(0.8);
          expect(lejos(n + i)).toBeLessThan(1.4);
        }
      }
  });

  it("mira hacia arriba y no deja huecos adentro", () => {
    for (const forma of FORMAS) {
      const contour = presetPolygon(forma, 72),
        g = sombraDelPisoGeometry(contour, 0.6),
        pos = g.getAttribute("position"),
        index = g.getIndex()!,
        a = new THREE.Vector3(),
        b = new THREE.Vector3(),
        c = new THREE.Vector3(),
        p = new THREE.Vector3();
      const caras: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [];
      for (let i = 0; i < index.count; i += 3) {
        a.fromBufferAttribute(pos, index.getX(i));
        b.fromBufferAttribute(pos, index.getX(i + 1));
        c.fromBufferAttribute(pos, index.getX(i + 2));
        expect(b.clone().sub(a).cross(c.clone().sub(a)).y, forma).toBeGreaterThanOrEqual(0);
        caras.push([a.clone(), b.clone(), c.clone()]);
      }
      const pie = centroDeLaPlanta(contour),
        escala = (0.6 + LAMPARA_ALTO) / LAMPARA_ALTO,
        planta = contour.map((q) => ({ x: (q.x - pie.x) * escala, z: (q.z - pie.z) * escala }));
      // grilla corrida, para que ningún punto caiga justo sobre el borde de una cara
      for (let x = -9.0137; x <= 9; x += 0.6113)
        for (let z = -9.0271; z <= 9; z += 0.6091)
          if (inside({ x, z }, planta))
            expect(
              caras.some(([q, r, s]) => THREE.Triangle.containsPoint(p.set(x, 0, z), q, r, s)),
              `${forma} ${x} ${z}`,
            ).toBe(true);
    }
  });

  it("los materiales de afuera dejan de recibir la luz de la lámpara y conservan las demás", () => {
    const shader = {
      fragmentShader: THREE.ShaderLib.physical.fragmentShader,
      vertexShader: "",
      uniforms: {},
    } as unknown as THREE.WebGLProgramParametersWithUniforms;
    SIN_LAMPARA.onBeforeCompile(shader);
    expect(shader.fragmentShader).not.toContain("#include <lights_fragment_begin>");
    expect(shader.fragmentShader).toContain("NUM_DIR_LIGHTS > 0");
    expect(shader.fragmentShader).not.toContain(
      "#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )",
    );
    const m = crearSombraDelPiso();
    expect(m.transparent && !m.depthWrite).toBe(true);
    m.dispose();
  });
});

import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { PARRILLERO_DIMS as D } from "@/config/parrillero";
import { CUERPO as C, HILADAS_FONDO_CAMPANA } from "@/config/parrilleroAparejo";
import {
  geometriaCama,
  geometriaCamara,
  geometriaLosa,
  geometriaRefractario,
  geometriaRevoque,
} from "./parrilleroGeometria";

/** Primer objeto que ve un rayo que sale de la boca, en el marco del parrillero: u (a lo largo), y, v (del fondo a la boca). */
function mirar(
  piezas: Record<string, THREE.BufferGeometry>,
  boca: 1 | -1,
  desde: [number, number, number],
  hacia: [number, number, number],
) {
  const mundo = ([u, y, v]: [number, number, number]) =>
      new THREE.Vector3(boca * (v - D.profundidad / 2), y, u),
    a = mundo(desde),
    ray = new THREE.Raycaster(a, mundo(hacia).sub(a).normalize());
  let gana: string | null = null,
    d = Infinity;
  for (const [nombre, g] of Object.entries(piezas)) {
    const [hit] = ray.intersectObject(new THREE.Mesh(g, new THREE.MeshBasicMaterial()));
    if (hit && hit.distance < d) [gana, d] = [nombre, hit.distance];
  }
  return gana;
}

describe.each([1, -1] as const)("hogar del parrillero (boca %i)", (boca) => {
  const piezas = {
      refractario: geometriaRefractario(boca),
      cama: geometriaCama(boca),
      camara: geometriaCamara(boca),
    },
    centro = (C.HOGAR_U0 + C.HOGAR_U1) / 2,
    ojo: [number, number, number] = [centro, C.BOCA_Y - 0.35, C.V1 - 0.05];

  it("las hiladas del fondo siguen parejas dentro de la campana: la cámara de humo no tapa ninguna", () => {
    const paso = D.bocaAlto / 6;
    let tejuelas = 0,
      total = 0;
    for (let h = 0; h < HILADAS_FONDO_CAMPANA; h++)
      for (let i = 0; i < 23; i++) {
        const u = C.HOGAR_U0 + 0.05 + ((C.HOGAR_U1 - C.HOGAR_U0 - 0.1) * i) / 22,
          ve = mirar(
            piezas,
            boca,
            [u, C.BOCA_Y - 0.2, C.V1 - 0.15],
            [u, C.BOCA_Y + (h + 0.5) * paso, C.FONDO + D.refractario],
          );
        total++;
        expect(["refractario", "cama"]).toContain(ve);
        if (ve === "refractario") tejuelas++;
      }
    // el resto son juntas
    expect(tejuelas / total).toBeGreaterThan(0.85);
  });

  it("al mirar hacia arriba desde la boca no queda ninguna rendija entre el revestimiento y la cámara", () => {
    for (const lado of [C.HOGAR_U0, C.HOGAR_U1])
      for (let dy = -0.03; dy <= 0.03; dy += 0.0011)
        for (const v of [C.FONDO + D.refractario + 0.07, C.V1 - 0.3])
          expect(
            mirar(piezas, boca, ojo, [lado, C.BOCA_Y + dy, v]),
            `lado ${lado}, ${dy.toFixed(4)} m`,
          ).not.toBeNull();
  });
});

describe.each([1, -1] as const)("cuerpo revocado sobre la losa (boca %i)", (boca) => {
  /** Entre qué alturas hay superficie en un plano vertical: el del frente (x) o el del costado (z). */
  const alturas = (g: THREE.BufferGeometry, eje: "x" | "z", en: number) => {
    const p = (g.index ? g.toNonIndexed() : g).getAttribute("position"),
      ys: number[] = [];
    for (let i = 0; i < p.count; i += 3) {
      const t = [i, i + 1, i + 2];
      if (t.every((k) => Math.abs((eje === "x" ? p.getX(k) : p.getZ(k)) - en) < 1e-6))
        ys.push(...t.map((k) => p.getY(k)));
    }
    return [Math.min(...ys), Math.max(...ys)] as const;
  };

  it("los dos están a plomo, y el cuerpo termina justo donde empieza el frente de la losa", () => {
    const cuerpo = geometriaRevoque(boca),
      losa = geometriaLosa(boca, true);
    for (const [eje, en] of [
      ["x", (boca * D.profundidad) / 2],
      ["x", (-boca * D.profundidad) / 2],
      ["z", D.anchoTotal],
    ] as const) {
      const [pie] = alturas(cuerpo, eje, en),
        [, borde] = alturas(losa, eje, en);
      // ni se pisan (los dos planos titilarían) ni dejan una rendija
      expect(pie, `${eje} = ${en}`).toBeCloseTo(borde, 6);
      expect(pie).toBeGreaterThan(D.alturaMesada - 0.01);
    }
  });
});

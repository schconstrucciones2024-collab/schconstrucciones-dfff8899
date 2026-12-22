import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PARRILLERO_DIMS as D } from "@/config/parrillero";
import { CUERPO as C } from "@/config/parrilleroAparejo";
import {
  geometriaBrasas,
  geometriaBrasero,
  geometriaCeniza,
  geometriaLena,
  geometriaParrilla,
  pilaDeLena,
} from "./parrilleroUtileria";

const piso = D.alturaMesada + D.pisoHogar;
/** Recuadro de una geometría en el marco del parrillero: u (a lo largo), y, v (del fondo a la boca). */
const recuadro = (g: THREE.BufferGeometry, boca: 1 | -1) => {
  g.computeBoundingBox();
  const b = g.boundingBox!,
    v = [b.min.x, b.max.x].map((x) => x * boca + D.profundidad / 2).sort((p, q) => p - q);
  return { u: [b.min.z, b.max.z], y: [b.min.y, b.max.y], v } as Record<
    "u" | "y" | "v",
    [number, number]
  >;
};

describe.each([1, -1] as const)("utilería del parrillero (boca %i)", (boca) => {
  it.each([
    ["parrilla", geometriaParrilla],
    ["brasero", geometriaBrasero],
    ["brasas", geometriaBrasas],
    ["ceniza", geometriaCeniza],
  ])("%s entra en el hogar sin tocar las paredes ni salir por la boca", (_nombre, hacer) => {
    const r = recuadro(hacer(boca), boca);
    expect(r.u[0]).toBeGreaterThan(C.HOGAR_U0);
    expect(r.u[1]).toBeLessThan(C.HOGAR_U1);
    expect(r.v[0]).toBeGreaterThan(C.FONDO + D.refractario);
    expect(r.v[1]).toBeLessThan(C.V1);
    // Las brasas se hunden apenas en la ceniza; nada llega más abajo.
    expect(r.y[0]).toBeGreaterThan(piso - 0.012);
    expect(r.y[1]).toBeLessThan(C.BOCA_Y);
  });

  it("la parrilla y el brasero apoyan en el piso del hogar", () => {
    for (const g of [geometriaParrilla(boca), geometriaBrasero(boca)])
      expect(Math.abs(recuadro(g, boca).y[0] - piso)).toBeLessThan(0.012);
  });

  it("la leña entra en el nicho de abajo y en el brasero", () => {
    const r = recuadro(geometriaLena(boca), boca);
    expect(r.u[0]).toBeGreaterThan(C.HOGAR_U0);
    expect(r.u[1]).toBeLessThan(C.HOGAR_U1);
    expect(r.v[0]).toBeGreaterThan(0);
    expect(r.v[1]).toBeLessThan(C.V1);
    expect(r.y[0]).toBeGreaterThanOrEqual(-0.005);
    expect(r.y[1]).toBeLessThan(C.BOCA_Y);
  });
});

describe("pila de leña", () => {
  it("cada tronco apoya en el piso o en los de abajo y ninguno se mete en otro", () => {
    const pila = pilaDeLena();
    expect(pila.length).toBeGreaterThan(15);
    pila.forEach((t, i) => {
      const [u, y] = t.a,
        r = t.r / 0.985,
        luz = pila.slice(0, i).map((o) => Math.hypot(u - o.a[0], y - o.a[1]) - r - o.r / 0.985);
      // Toca algo: el piso o un tronco puesto antes…
      expect(Math.min(y - r, ...luz)).toBeLessThan(1e-6);
      // …y no se clava en ninguno.
      expect(Math.min(...luz, 1)).toBeGreaterThan(-1e-6);
    });
  });
});

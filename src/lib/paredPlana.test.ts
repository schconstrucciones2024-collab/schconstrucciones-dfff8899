import { describe, expect, it } from "vitest";
import { capaEn, dibujaPared, type CaraPlana, type ParedEnDibujo } from "./paredPlana";
import { VIEW_POSES } from "./wallCamera";
import { buildWall, presentLayerIds } from "./wallModel";
import type { SystemId } from "@/config/wallSystems";

const pared = (system: SystemId, options: Record<string, string> = {}): ParedEnDibujo => {
  const modelo = buildWall(system, options);
  return { modelo, origen: [-modelo.center[0], 0, -modelo.center[2]] };
};
const dibuja = (
  system: SystemId,
  vista: keyof typeof VIEW_POSES,
  separacion = 0,
  ocultas: string[] = [],
) => dibujaPared([pared(system)], { ...VIEW_POSES[vista], separacion, ocultas });
/** Un punto cerca del centro de una capa, corrido de la junta que las placas tienen justo en el medio. */
const centroDe = (caras: CaraPlana[], capa: string) => {
  const p = caras.filter((c) => c.capa === capa).flatMap((c) => c.puntos);
  const de = (k: 0 | 1) => (Math.min(...p.map((q) => q[k])) + Math.max(...p.map((q) => q[k]))) / 2;
  return [de(0) + 0.13, de(1)] as const;
};

describe("la pared dibujada en 2D", () => {
  it.each(["woodframe", "tradicional"] as SystemId[])(
    "%s: se ven todas las capas, separadas y sin medidas rotas",
    (system) => {
      const caras = dibuja(system, "iso", 1);
      expect(new Set(caras.map((c) => c.capa))).toEqual(new Set(presentLayerIds(system, {})));
      for (const c of caras)
        expect([...c.puntos.flat(), ...c.uv, c.luz].every(Number.isFinite)).toBe(true);
    },
  );

  it("desde afuera tapa el revestimiento exterior y desde adentro, el interior", () => {
    for (const separacion of [0, 0.5, 1]) {
      const afuera = dibuja("woodframe", "frente", separacion),
        adentro = dibuja("woodframe", "interior", separacion);
      expect(capaEn(afuera, ...centroDe(afuera, "exterior"))).toBe("exterior");
      expect(capaEn(adentro, ...centroDe(adentro, "interior"))).toBe("interior");
    }
  });

  it("al ocultar una capa se ve la que está detrás", () => {
    const caras = dibuja("woodframe", "frente", 0, ["exterior", "clavaderas"]);
    expect(caras.some((c) => c.capa === "exterior")).toBe(false);
    expect(capaEn(caras, ...centroDe(caras, "membrana"))).toBe("membrana");
  });

  it("los montantes y la lana, que comparten el espesor, se pintan de atrás hacia adelante", () => {
    // Vista desde la derecha y de frente: entre dos piezas pegadas, la de la derecha va después.
    const caras = dibuja("woodframe", "iso", 0, ["exterior", "clavaderas", "membrana", "osb"]);
    const orden = caras
      .filter((c) => c.capa === "aislacion" || c.capa === "estructura")
      .map((c) => ({ capa: c.capa, x: Math.max(...c.puntos.map((p) => p[0])) }));
    const ultimaLana = orden.map((o) => o.capa).lastIndexOf("aislacion");
    expect(orden.slice(ultimaLana + 1).some((o) => o.capa === "estructura")).toBe(true);
  });

  it("la textura acompaña a la pieza: cada vértice cae donde dice su cara", () => {
    const { modelo, origen } = pared("woodframe");
    const caras = dibujaPared([{ modelo, origen }], {
      ...VIEW_POSES.frente,
      el: 0.0001,
      separacion: 0,
      ocultas: [],
    });
    // De frente, un metro de textura mide un metro de dibujo, derecho y sin deformarse.
    for (const c of caras.filter((q) => q.capa === "osb" && q.puntos.length === 4)) {
      const [a, b, cc, d] = c.uv;
      if (Math.abs(a * d - b * cc) < 1e-3) continue; // de canto
      expect(Math.hypot(a, b)).toBeCloseTo(1, 2);
      expect(Math.hypot(cc, d)).toBeCloseTo(1, 2);
    }
  });

  it("afuera del dibujo no hay ninguna capa", () => {
    expect(capaEn(dibuja("tradicional", "iso"), 50, 50)).toBeNull();
  });
});

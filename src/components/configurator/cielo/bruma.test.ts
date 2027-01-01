import { describe, expect, it } from "vitest";
import { ShaderChunk, ShaderLib } from "three";
import { ALTO_BRUMA, instalarBruma } from "./bruma";

describe("la bruma", () => {
  it("se engancha en three una sola vez y solo cambia la de los entornos (FogExp2)", () => {
    expect(instalarBruma()).toBe(true);
    const puesta = ShaderChunk.fog_vertex;
    expect(puesta).toContain("#ifdef FOG_EXP2");
    expect(instalarBruma()).toBe(true);
    expect(ShaderChunk.fog_vertex).toBe(puesta);
    // usa lo que tienen a mano todos los materiales con bruma
    for (const m of [ShaderLib.physical, ShaderLib.basic, ShaderLib.points])
      expect(m.vertexShader.indexOf("#include <project_vertex>")).toBeLessThan(
        m.vertexShader.indexOf("#include <fog_vertex>"),
      );
  });
  it("una copa a 20 m de altura tiene menos de la mitad de la bruma que su tronco", () => {
    // la misma cuenta que hace el sombreado, con la cámara a la altura de los ojos
    const media = (alla: number, ojo = 1.6 / ALTO_BRUMA) => {
      const sube = alla / ALTO_BRUMA - ojo;
      return Math.abs(sube) < 0.01
        ? Math.exp(-ojo)
        : (Math.exp(-ojo) - Math.exp(-alla / ALTO_BRUMA)) / sube;
    };
    expect(media(20)).toBeLessThan(0.5 * media(1));
    expect(media(1.6)).toBeCloseTo(Math.exp(-0.2), 5);
    expect(Math.abs(media(1.7) - media(1.6))).toBeLessThan(0.01);
  });
});

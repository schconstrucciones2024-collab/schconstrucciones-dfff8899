import { describe, expect, it } from "vitest";
import { ShaderChunk } from "three";
import { instalarPenumbra } from "./penumbra";

describe("la penumbra de las sombras", () => {
  it("se engancha en three una sola vez y solo suma lecturas donde las cinco primeras no coinciden", () => {
    const antes = ShaderChunk.shadowmap_pars_fragment;
    expect(instalarPenumbra()).toBe(true);
    const puesta = ShaderChunk.shadowmap_pars_fragment;
    expect(puesta).not.toBe(antes);
    expect(puesta.split("if ( shadow > 0.0 && shadow < 1.0 )")).toHaveLength(2);
    // lo demás queda como estaba
    expect(puesta.replace(/\n\t*if \( shadow > 0\.0[^}]*}/, "")).toBe(antes);
    expect(instalarPenumbra()).toBe(true);
    expect(ShaderChunk.shadowmap_pars_fragment).toBe(puesta);
  });
});

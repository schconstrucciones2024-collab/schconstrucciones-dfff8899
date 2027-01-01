import { afterAll, describe, expect, it } from "vitest";
import { ShaderChunk } from "three";
import { VOLUMEN_GLSL, instalarVolumen } from "./sombreado";

const antes = {
  pars: ShaderChunk.lightprobes_pars_fragment,
  mapas: ShaderChunk.lights_fragment_maps,
};
afterAll(() => {
  ShaderChunk.lightprobes_pars_fragment = antes.pars;
  ShaderChunk.lights_fragment_maps = antes.mapas;
});

/** Lo que queda del código cuando se compila con esas marcas (alcanza con `#if defined`, `#ifdef`, `#ifndef` y `#else`). */
function compilar(codigo: string, marcas: string[]): string {
  const pila: boolean[] = [],
    out: string[] = [];
  const vale = (expr: string) =>
    expr.split("&&").every((t) => {
      const m = /(!?)\s*defined\s*\(\s*(\w+)\s*\)/.exec(t);
      return !m || marcas.includes(m[2]!) !== (m[1] === "!");
    });
  for (const l of codigo.split("\n")) {
    const t = l.trim();
    if (t.startsWith("#ifdef")) pila.push(marcas.includes(t.slice(6).trim()));
    else if (t.startsWith("#ifndef")) pila.push(!marcas.includes(t.slice(7).trim()));
    else if (t.startsWith("#if")) pila.push(vale(t.slice(3)));
    else if (t.startsWith("#else")) pila.push(!pila.pop());
    else if (t.startsWith("#endif")) pila.pop();
    else if (pila.every(Boolean)) out.push(l);
  }
  expect(pila).toHaveLength(0);
  return out.join("\n");
}

describe("la luz guardada en el espacio, en los materiales de three.js", () => {
  it("se engancha en esta versión de three: si cambia por dentro, este test lo avisa", () => {
    expect(instalarVolumen()).toBe(true);
    expect(ShaderChunk.lightprobes_pars_fragment).toBe(VOLUMEN_GLSL);
  });
  it("llamarla dos veces no suma la luz dos veces", () => {
    instalarVolumen();
    const una = ShaderChunk.lights_fragment_maps;
    expect(instalarVolumen()).toBe(true);
    expect(ShaderChunk.lights_fragment_maps).toBe(una);
    expect(una.split("buscarLuz( probeWorldPos").length).toBe(2);
  });
  const MARCAS = [
    "RE_IndirectDiffuse",
    "RE_IndirectSpecular",
    "USE_ENVMAP",
    "STANDARD",
    "ENVMAP_TYPE_CUBE_UV",
  ];
  it("con volumen, la luz ambiente sale del lugar y no del mapa de reflejos", () => {
    instalarVolumen();
    const codigo = compilar(ShaderChunk.lights_fragment_maps, [...MARCAS, "USE_LIGHT_PROBES_GRID"]);
    expect(codigo).toContain("iblIrradiance += luzDelLugar(");
    expect(codigo).toContain("iblRadiance = reflejoDelLugar( iblRadiance");
    expect(codigo).not.toContain("getIBLIrradiance( geometryNormal )");
  });
  it("sin volumen, three queda como siempre", () => {
    instalarVolumen();
    const codigo = compilar(ShaderChunk.lights_fragment_maps, MARCAS);
    expect(codigo).toContain("iblIrradiance += getIBLIrradiance( geometryNormal );");
    expect(codigo).not.toContain("luzDelLugar");
    expect(codigo).not.toContain("reflejoDelLugar");
  });
});

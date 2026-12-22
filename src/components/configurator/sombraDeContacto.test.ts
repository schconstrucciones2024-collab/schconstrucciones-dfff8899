import { describe, expect, it } from "vitest";
import { ShaderChunk } from "three";
import { conSombraDeContacto, instalarSombraDeContacto } from "./sombraDeContacto";

const original = ShaderChunk.shadowmap_pars_fragment;
const veces = (texto: string, parte: string) => texto.split(parte).length - 1;

describe("borde de la sombra según la distancia", () => {
  it("se agrega una sola vez, dentro de la función de la luz direccional y después de las muestras", () => {
    const nuevo = conSombraDeContacto(original);
    expect(nuevo).not.toBe(original);
    expect(veces(nuevo, "sch: sombra de contacto")).toBe(1);
    const desde = nuevo.indexOf("float getShadow( sampler2DShadow"),
      hasta = nuevo.indexOf("return mix( 1.0, shadow, shadowIntensity );", desde),
      funcion = nuevo.slice(desde, hasta);
    expect(funcion).toContain("sch: sombra de contacto");
    // usa lo que esa función ya calculó
    for (const v of ["float phi =", "float radius =", "shadowCoord.z += shadowBias;"])
      expect(funcion.indexOf(v)).toBeLessThan(funcion.indexOf("sch: sombra de contacto"));
    // las llaves siguen balanceadas
    expect(veces(nuevo, "{") - veces(nuevo, "}")).toBe(veces(original, "{") - veces(original, "}"));
  });

  it("repetirla no cambia nada, y si three cambia esa parte queda como venía", () => {
    const nuevo = conSombraDeContacto(original);
    expect(conSombraDeContacto(nuevo)).toBe(nuevo);
    expect(conSombraDeContacto("float otraCosa() { return 1.0; }")).toBe(
      "float otraCosa() { return 1.0; }",
    );
    const otroFiltro = original.replaceAll("vogelDiskSample", "otroDisco");
    expect(conSombraDeContacto(otroFiltro)).toBe(otroFiltro);
  });

  it("se instala en el fragmento que usan todos los materiales", () => {
    instalarSombraDeContacto();
    instalarSombraDeContacto();
    expect(veces(ShaderChunk.shadowmap_pars_fragment, "sch: sombra de contacto")).toBe(1);
    ShaderChunk.shadowmap_pars_fragment = original;
  });
});

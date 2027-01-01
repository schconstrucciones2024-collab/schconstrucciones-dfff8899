import { describe, expect, it } from "vitest";
import type * as THREE from "three";
import { PROFILES } from "@/lib/renderQuality";
import { MotorDeNubes, puedeConNubes } from "./motorDeNubes";

const placa = (...tiene: string[]) =>
  ({ extensions: { has: (x: string) => tiene.includes(x) } }) as unknown as THREE.WebGLRenderer;

describe("el motor de las nubes", () => {
  it("alcanza con cualquiera de las dos formas de dibujar en coma flotante", () => {
    expect(puedeConNubes(placa("EXT_color_buffer_float"))).toBe(true);
    expect(puedeConNubes(placa("EXT_color_buffer_half_float"))).toBe(true);
  });
  it("si el equipo no puede, avisa enseguida en lugar de trabajar para nada: el cielo queda despejado", () => {
    expect(puedeConNubes(placa())).toBe(false);
    expect(() => new MotorDeNubes(placa(), PROFILES.economico.nubes)).toThrow(/coma flotante/);
  });
});

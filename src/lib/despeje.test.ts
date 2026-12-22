import { describe, expect, it } from "vitest";
import { quedaALaVista, quedaDePlanta } from "./despeje";

describe("la vegetación se aparta para no tapar la casa", () => {
  const casa = { x: 0, y: 0, z: -30 },
    radio = 6;

  it("lo que está justo delante de la casa se desvanece del todo", () => {
    expect(quedaALaVista({ x: 0, y: 0, z: -12 }, casa, radio)).toBe(0);
    expect(quedaALaVista({ x: 1, y: 0.5, z: -20 }, casa, radio)).toBe(0);
  });

  it("lo que está detrás, al lado de la casa o fuera de la vista queda entero", () => {
    expect(quedaALaVista({ x: 0, y: 0, z: -45 }, casa, radio)).toBe(1);
    expect(quedaALaVista({ x: 0, y: 0, z: -30 }, casa, radio)).toBe(1);
    expect(quedaALaVista({ x: 10, y: 0, z: -15 }, casa, radio)).toBe(1);
  });

  it("el hueco se cierra de a poco hacia los bordes", () => {
    let antes = 0;
    for (let x = 0; x <= 8; x += 0.25) {
      const q = quedaALaVista({ x, y: 0, z: -15 }, casa, radio);
      expect(q).toBeGreaterThanOrEqual(antes);
      antes = q;
    }
    expect(antes).toBe(1);
  });

  it("un árbol suelto se desvanece entero si el tronco cruza la vista, aunque la base quede más abajo", () => {
    const eje = { x: 0, y: 7, z: 0 };
    expect(quedaDePlanta({ x: 0.5, y: -5, z: -15 }, eje, casa, radio)).toBe(0);
    // al costado, o tan bajo que se ve la casa por encima, queda como está
    expect(quedaDePlanta({ x: 7, y: -5, z: -15 }, eje, casa, radio)).toBe(1);
    expect(quedaDePlanta({ x: 0.5, y: -8, z: -15 }, { x: 0, y: 1.3, z: 0 }, casa, radio)).toBe(1);
  });

  it("sin nada que despejar, no toca la vegetación", () => {
    expect(quedaALaVista({ x: 0, y: 0, z: -12 }, casa, 0)).toBe(1);
  });
});

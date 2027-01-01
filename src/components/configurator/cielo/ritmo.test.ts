import { describe, expect, it } from "vitest";
import { PEDAZO, Recorrido, proximoPedazo } from "./ritmo";

describe("el cálculo de las nubes por pedazos", () => {
  it("cubre todo el mapa una vez por muestra, sin huecos ni repetidos, aunque el pedazo cambie de tamaño", () => {
    const lado = 200,
      r = new Recorrido(lado, 3),
      veces = new Uint8Array(lado * lado);
    let tam = 24,
      pasos = 0;
    for (let p = r.siguiente(tam); p; p = r.siguiente(tam)) {
      for (let y = p.y; y < p.y + p.alto; y++)
        for (let x = p.x; x < p.x + p.ancho; x++) veces[y * lado + x]!++;
      expect(p.x + p.ancho).toBeLessThanOrEqual(lado);
      expect(p.y + p.alto).toBeLessThanOrEqual(lado);
      tam = 24 + ((pasos * 37) % 90);
      if (++pasos > 2000) break;
    }
    expect(veces.every((v) => v === 3)).toBe(true);
    expect(r.completo).toBe(true);
    expect(r.hechas).toBe(3);
    expect(r.siguiente(50)).toBeNull();
  });
  it("pide pedazos más grandes a una placa rápida y más chicos a una lenta, con límites", () => {
    expect(proximoPedazo(100, 1)).toBeGreaterThan(100);
    expect(proximoPedazo(100, 2)).toBe(100);
    expect(proximoPedazo(100, 4)).toBeLessThan(100);
    expect(proximoPedazo(100, 30)).toBe(50);
    expect(proximoPedazo(PEDAZO.minimo, 30)).toBe(PEDAZO.minimo);
    expect(proximoPedazo(PEDAZO.maximo, 1)).toBe(PEDAZO.maximo);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Tarea } from "@/lib/tandas";
import { enTandas } from "./libre";

/** Un reloj de mentira: cada paso de la tarea lleva `paso` ms y, cuando se suelta el hilo, el navegador tarda `cuadro` ms en volver. */
let ahora = 0,
  cuadro = 0,
  sueltas: number[] = [];
beforeEach(() => {
  ahora = 1000;
  sueltas = [];
  vi.spyOn(performance, "now").mockImplementation(() => ahora);
  vi.stubGlobal("requestIdleCallback", (fn: () => void) => {
    sueltas.push(ahora);
    ahora += cuadro;
    queueMicrotask(fn);
    return 1;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function* tarea(pasos: number, paso: number): Tarea<number> {
  for (let i = 0; i < pasos; i++) {
    ahora += paso;
    yield;
  }
  return pasos;
}
/** Cuánto duró cada tanda, sin contar la primera. */
const tandas = () => sueltas.slice(1).map((t, i) => t - sueltas[i]! - cuadro);

describe("lo pesado, en tandas", () => {
  it("en un equipo rápido nunca ocupa un cuadro entero", async () => {
    cuadro = 5;
    expect(await enTandas(tarea(200, 1), () => true)).toBe(200);
    expect(sueltas.length).toBeGreaterThan(12);
    for (const t of tandas()) expect(t).toBeLessThanOrEqual(12);
  });
  it("en un equipo que tarda mucho en cada cuadro toma tandas más largas, con un tope: así la tarea termina", async () => {
    cuadro = 300;
    await enTandas(tarea(2000, 1), () => true);
    for (const t of tandas()) expect(t).toBeCloseTo(75, -1);
    sueltas = [];
    cuadro = 4000;
    await enTandas(tarea(2000, 1), () => true);
    for (const t of tandas()) expect(t).toBeLessThanOrEqual(121);
  });
  it("si deja de hacer falta, no sigue", async () => {
    cuadro = 5;
    let quedan = 3;
    expect(await enTandas(tarea(10_000, 1), () => quedan-- > 0)).toBeNull();
    expect(sueltas.length).toBe(4);
  });
});

import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { GuionDeNubes, type Motor, type UniformsDeNubes } from "./guionDeNubes";
import type { Avance, PedidoDeNubes } from "./motorDeNubes";

/** Un motor de mentira: cada mapa lleva `PASOS` llamadas, y a la mitad está la primera pasada. */
const PASOS = 6;
function motorDePrueba() {
  const mapas = [new THREE.Texture(), new THREE.Texture()],
    pedidos: PedidoDeNubes[] = [];
  let va = -1,
    destino = 0;
  const motor: Motor = {
    empezar: (p) => {
      pedidos.push({ ...p, sol: p.sol.clone(), viento: p.viento.clone() });
      va = 0;
    },
    avanzar: (): Avance => {
      if (va < 0) return "nada";
      va++;
      if (va === PASOS / 2) return "primera";
      if (va < PASOS) return "sigue";
      va = -1;
      return "lista";
    },
    entregar: () => void (destino = 1 - destino),
    get mapa() {
      return mapas[destino]!;
    },
  };
  return { motor, pedidos, mapas };
}
const uniforms = (): UniformsDeNubes => ({
  nubesA: { value: null },
  nubesB: { value: null },
  nubesMezcla: { value: 0 },
  nubesHay: { value: 0 },
  nubesCorreA: { value: new THREE.Vector2() },
  nubesCorreB: { value: new THREE.Vector2() },
});
function escena(quieto = false) {
  const m = motorDePrueba(),
    u = uniforms(),
    otras = vi.fn(),
    g = new GuionDeNubes(m.motor, u, otras, quieto),
    sol = new THREE.Vector3(0.3, 0.8, 0.5).normalize();
  let ahora = 0;
  /** Deja pasar `s` segundos, a 60 cuadros por segundo. */
  const pasar = (s: number, deriva = false) => {
    for (let t = 0; t < s; t += 1 / 60) {
      ahora += 1000 / 60;
      g.trabajar(ahora, sol, deriva);
      g.mostrar(1 / 60, deriva);
    }
  };
  return { ...m, u, otras, g, sol, pasar };
}

describe("cuándo se calculan las nubes y qué mapa se ve", () => {
  it("al abrir aparecen de a poco, apenas está la primera pasada, y los reflejos se enteran", () => {
    const e = escena();
    expect(e.g.hay).toBe(false);
    e.pasar(0.1);
    expect(e.g.hay).toBe(true);
    expect(e.u.nubesA.value).toBe(e.mapas[0]);
    expect(e.u.nubesHay.value).toBeGreaterThan(0);
    expect(e.u.nubesHay.value).toBeLessThan(0.2);
    expect(e.otras).toHaveBeenCalled();
    e.pasar(3);
    expect(e.u.nubesHay.value).toBe(1);
    expect(e.pedidos).toHaveLength(1);
  });
  it("si cambia la hora espera a que el control quede quieto, hace otro mapa y pasa de uno al otro", () => {
    const e = escena();
    e.pasar(2);
    for (let i = 0; i < 20; i++) {
      e.sol.applyAxisAngle(new THREE.Vector3(0, 0, 1), 0.03);
      e.pasar(0.05);
    }
    expect(e.pedidos).toHaveLength(1);
    e.pasar(0.5);
    expect(e.pedidos).toHaveLength(2);
    expect(e.pedidos[1]!.sol.angleTo(e.sol)).toBeLessThan(1e-3);
    expect(e.u.nubesA.value).toBe(e.mapas[0]);
    expect(e.u.nubesB.value).toBe(e.mapas[1]);
    expect(e.u.nubesMezcla.value).toBeGreaterThan(0);
    e.pasar(1.5);
    expect(e.u.nubesA.value).toBe(e.mapas[1]);
    expect(e.u.nubesMezcla.value).toBe(0);
  });
  it("quieto no vuelve a calcular nunca; con el cielo en movimiento el viento las corre y cada tanto se hace el mapa siguiente", () => {
    const quieto = escena();
    quieto.pasar(30);
    expect(quieto.pedidos).toHaveLength(1);
    expect(quieto.u.nubesCorreA.value.length()).toBe(0);
    const e = escena();
    e.pasar(5, true);
    expect(e.u.nubesCorreA.value.length()).toBeGreaterThan(0.02);
    e.pasar(40, true);
    expect(e.pedidos.length).toBeGreaterThan(2);
    // el mapa a la vista nunca queda corrido más que un par de tramos: no se deforma
    expect(e.u.nubesCorreA.value.length()).toBeLessThan(0.3);
  });
  it("con movimiento reducido todo aparece de una vez", () => {
    const e = escena(true);
    e.pasar(0.1);
    expect(e.u.nubesHay.value).toBe(1);
  });
  it("si cambia la calidad se siguen viendo las de antes hasta que están las nuevas", () => {
    const e = escena();
    e.pasar(6, true);
    const corre = e.u.nubesCorreA.value.clone(),
      nuevo = motorDePrueba(),
      soltar = vi.fn(),
      g = new GuionDeNubes(nuevo.motor, e.u, e.otras, false, { guion: e.g, soltar });
    const pasar = (s: number) => {
      for (let t = 0; t < s; t += 1 / 60) {
        g.trabajar(t * 1000, e.sol, false);
        g.mostrar(1 / 60, false);
      }
    };
    expect(e.u.nubesA.value).toBe(e.mapas[0]);
    expect(e.u.nubesHay.value).toBe(1);
    pasar(0.3);
    // el viento sigue desde donde estaba
    expect(e.u.nubesCorreA.value.distanceTo(corre)).toBeLessThan(1e-6);
    expect(nuevo.pedidos).toHaveLength(1);
    expect(nuevo.pedidos[0]!.viento.length()).toBeGreaterThan(0);
    expect(soltar).not.toHaveBeenCalled();
    pasar(2);
    expect(e.u.nubesA.value).toBe(nuevo.mapas[0]);
    expect(e.u.nubesHay.value).toBe(1);
    expect(soltar).toHaveBeenCalledTimes(1);
  });
  it("si la calidad cambia dos veces seguidas, al final no queda ningún motor viejo", () => {
    const e = escena(),
      soltar1 = vi.fn(),
      soltar2 = vi.fn();
    e.pasar(3);
    const medio = new GuionDeNubes(motorDePrueba().motor, e.u, e.otras, false, {
        guion: e.g,
        soltar: soltar1,
      }),
      ultimo = new GuionDeNubes(motorDePrueba().motor, e.u, e.otras, false, {
        guion: medio,
        soltar: soltar2,
      });
    expect(soltar1).not.toHaveBeenCalled();
    for (let t = 0; t < 2; t += 1 / 60) {
      ultimo.trabajar(t * 1000, e.sol, false);
      ultimo.mostrar(1 / 60, false);
    }
    expect(soltar1).toHaveBeenCalledTimes(1);
    expect(soltar2).toHaveBeenCalledTimes(1);
  });
  it("si cambia la calidad antes de que aparezcan, el motor viejo se libera enseguida", () => {
    const e = escena(),
      soltar = vi.fn();
    new GuionDeNubes(motorDePrueba().motor, e.u, e.otras, false, { guion: e.g, soltar });
    expect(soltar).toHaveBeenCalledTimes(1);
    expect(e.u.nubesHay.value).toBe(0);
  });
  it("al apagarlas el cielo queda despejado", () => {
    const e = escena();
    e.pasar(3);
    e.g.limpiar();
    expect(e.u.nubesHay.value).toBe(0);
    expect(e.u.nubesA.value).toBeNull();
    expect(e.g.hay).toBe(false);
  });
  it("si la placa no puede, muestra un mapa fijo", () => {
    const e = escena(),
      foto = new THREE.Texture();
    e.g.mostrarFijo(foto);
    e.g.mostrar(2, false);
    expect(e.u.nubesA.value).toBe(foto);
    expect(e.u.nubesHay.value).toBe(1);
  });
});

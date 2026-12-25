import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { leerRocas } from "@/components/configurator/landscape/rocasModelo";
import { BIOMAS } from "./biomas";
import { desdeCosta, marAdentro } from "./costa";
import { clearingDistance, terrainHeight } from "./landscape";
import { caminante, caminar, indiceDeTroncos, type MundoPaseo } from "./paseo";
import { PIEDRAS, cimaDe, escalonesDe, repartirRocas, solidosDeRocas, type Roca } from "./rocas";
import { indiceDeSolidos } from "./solidos";
import { LOT_HALF } from "./vegetation";

const bioma = BIOMAS.punta,
  mar = bioma.mar as NonNullable<typeof bioma.mar>,
  rocas = repartirRocas(bioma, "alto");

const archivo = readFileSync("public/paisaje/rocas.bin"),
  datos = archivo.buffer.slice(
    archivo.byteOffset,
    archivo.byteOffset + archivo.byteLength,
  ) as ArrayBuffer,
  modelos = leerRocas(datos);

describe("modelos de roca", () => {
  it("cada piedra tiene dos niveles de detalle, de radio 1 y con normales sanas", () => {
    expect(modelos).toHaveLength(PIEDRAS.length);
    modelos.forEach((m, k) => {
      expect(m.niveles).toHaveLength(2);
      for (const g of m.niveles) {
        const p = g.getAttribute("position"),
          n = g.getAttribute("normal"),
          idx = g.getIndex() as THREE.BufferAttribute;
        g.computeBoundingBox();
        const { min, max } = g.boundingBox as THREE.Box3;
        expect(Math.max(-min.x, max.x, -min.z, max.z)).toBeGreaterThan(0.7);
        expect(Math.max(-min.x, max.x, -min.z, max.z)).toBeLessThan(1.05);
        expect(max.y).toBeCloseTo((PIEDRAS[k] as (typeof PIEDRAS)[number]).alto, 1);
        let mayor = 0;
        for (let i = 0; i < idx.count; i++) mayor = Math.max(mayor, idx.getX(i));
        expect(mayor).toBe(p.count - 1);
        for (let i = 0; i < p.count; i += 37)
          expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 1);
      }
      expect((m.niveles[1] as THREE.BufferGeometry).getAttribute("position").count).toBeLessThan(
        (m.niveles[0] as THREE.BufferGeometry).getAttribute("position").count / 3,
      );
    });
  });
});

describe("reparto de rocas", () => {
  it("solo la costa de granito tiene, y es siempre el mismo", () => {
    expect(rocas.length).toBeGreaterThan(150);
    expect(repartirRocas(bioma, "alto")).toEqual(rocas);
    expect(repartirRocas(BIOMAS.costa, "ultra")).toEqual([]);
  });

  it("con menos calidad quedan las mismas, sin las más chicas", () => {
    const pocas = repartirRocas(bioma, "economico"),
      claves = new Set(rocas.map((p) => `${p.x}:${p.z}`));
    expect(pocas.length).toBeLessThan(rocas.length);
    for (const p of pocas) expect(claves.has(`${p.x}:${p.z}`)).toBe(true);
  });

  it("ninguna invade el lote ni flota, y todas asoman del agua", () => {
    for (const p of rocas) {
      expect(clearingDistance(p.x, p.z) - p.r).toBeGreaterThan(LOT_HALF);
      const suelo = terrainHeight(p.x, p.z, bioma);
      // las de mar adentro no llegan al fondo, pero el agua tapa bien dónde terminan
      if (p.y > suelo) expect(p.y).toBeLessThan(mar.nivel - 0.4);
      if (marAdentro(mar, p.x, p.z) > 0) expect(cimaDe(p)).toBeGreaterThan(mar.nivel);
    }
  });
});

describe("rocas al caminar", () => {
  const solidos = solidosDeRocas(rocas, 0, 230),
    mundo: MundoPaseo = {
      solidos: indiceDeSolidos(solidos),
      hojas: [],
      troncos: indiceDeTroncos([]),
      suelo: (x, z) => bioma.height(x, z),
      limite: 230,
      agua: null,
    },
    /** Altura de la piedra dibujada en un punto. */
    dibujada = (() => {
      const mallas = rocas.map((p) => {
          const m = new THREE.Mesh(
            (modelos[p.pieza] as (typeof modelos)[number]).niveles[0] as THREE.BufferGeometry,
            new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
          );
          m.position.set(p.x, p.y, p.z);
          m.rotation.y = p.rot;
          m.scale.set(p.r, p.r * p.alto, p.r);
          m.updateMatrixWorld();
          return { p, m };
        }),
        rayo = new THREE.Raycaster();
      return (x: number, z: number) => {
        let y = bioma.height(x, z);
        for (const { p, m } of mallas) {
          if (Math.hypot(p.x - x, p.z - z) > p.r * 1.05) continue;
          rayo.set(new THREE.Vector3(x, 30, z), new THREE.Vector3(0, -1, 0));
          const q = rayo.intersectObject(m)[0];
          if (q) y = Math.max(y, q.point.y);
        }
        return y;
      };
    })();

  it("los escalones de cada roca suben de a uno y siguen la forma de la piedra", () => {
    for (const p of [rocas[0], rocas[3], rocas[40]] as Roca[]) {
      const pasos = escalonesDe(p);
      expect(pasos.at(-1)?.y).toBeCloseTo(cimaDe(p), 6);
      for (let i = 1; i < pasos.length; i++)
        expect((pasos[i] as (typeof pasos)[number]).y).toBeGreaterThan(
          (pasos[i - 1] as (typeof pasos)[number]).y,
        );
      for (const { aros } of pasos)
        for (const q of aros.flat())
          expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(p.r * 1.06);
    }
  });

  it("se camina por la punta sin meterse adentro de ninguna piedra, y se sube a las tendidas", () => {
    let subio = 0,
      peor = 0,
      andado = 0;
    // Recorridos por las lajas de la punta, entre las bochas (en las coordenadas de la costa), y derecho a las bochas bajas.
    const cruces = (
        [
          [92, 104, 150, 118],
          [104, 92, 168, 124],
          [120, 118, 122, 88],
          [84, 84, 118, 112],
          [150, 108, 186, 126],
        ] as const
      ).map(([s0, t0, s1, t1]) => [desdeCosta(s0, t0), desdeCosta(s1, t1)] as const),
      bajas = rocas
        .filter((p) => {
          const alto = cimaDe(p) - bioma.height(p.x, p.z);
          return p.r > 0.9 && alto > 0.35 && alto < 0.95 && marAdentro(mar, p.x, p.z) < -8;
        })
        .slice(0, 8)
        .map(
          (p) =>
            [
              { x: p.x + p.r + 2, z: p.z + 1 },
              { x: p.x, z: p.z },
            ] as const,
        ),
      recorridos = [...cruces, ...bajas];
    expect(bajas.length).toBeGreaterThan(4);
    for (const [desde, hasta] of recorridos) {
      const yo = caminante(desde, bioma.height(desde.x, desde.z));
      let quieto = 0;
      for (let t = 0; t < 45 && quieto < 1.5; t += 0.05) {
        const dx = hasta.x - yo.x,
          dz = hasta.z - yo.z,
          d = Math.hypot(dx, dz);
        if (d < 0.5) break;
        const antes = { x: yo.x, z: yo.z };
        caminar(yo, { x: (dx / d) * 1.45, z: (dz / d) * 1.45 }, 0.05, mundo);
        quieto = Math.hypot(yo.x - antes.x, yo.z - antes.z) < 0.01 && !yo.trepa ? quieto + 0.05 : 0;
        andado += Math.hypot(yo.x - antes.x, yo.z - antes.z);
        if (yo.aire || yo.trepa) continue;
        const piedra = dibujada(yo.x, yo.z);
        peor = Math.max(peor, piedra - yo.y);
        subio = Math.max(subio, yo.y - bioma.height(yo.x, yo.z));
      }
    }
    expect(andado).toBeGreaterThan(90);
    expect(subio).toBeGreaterThan(0.55);
    // los pies no quedan más de un escalón por debajo de la piedra que se ve
    expect(peor).toBeLessThan(0.45);
  });

  it("girar el entorno gira también los choques", () => {
    const [a] = solidosDeRocas(rocas.slice(0, 1), 0, 200),
      [b] = solidosDeRocas(rocas.slice(0, 1), 90, 200);
    expect(b?.ring[0]?.x).toBeCloseTo(a?.ring[0]?.z ?? NaN, 9);
    expect(b?.ring[0]?.z).toBeCloseTo(-(a?.ring[0]?.x ?? NaN), 9);
  });
});

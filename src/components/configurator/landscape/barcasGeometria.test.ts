import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { puebloDePunta } from "@/lib/punta";
import { armarBarca } from "./barcasGeometria";
import { Hilos } from "./puebloHilos";
import { Malla, TINTE_MAXIMO } from "./puebloMalla";
import { pintada, por } from "./puebloTintes";

/** Como guarda `Malla` un color en cada vértice. */
const guardado = (c: readonly number[]) => c.map((k) => Math.sqrt(Math.min(k / TINTE_MAXIMO, 1)));

describe("barcas", () => {
  it.each([
    ["fino", true],
    ["liviano", false],
  ] as const)("nada de lo que va adentro se asoma por el casco (%s)", (_, fino) => {
    for (const barca of puebloDePunta().barcas) {
      const b = { ...barca, x: 0, y: 0.14, z: 0, giro: 0, escora: 0 },
        malla = new Malla();
      armarBarca(malla, b, fino, new Hilos());
      const g = malla.geometria(),
        tinte = g.getAttribute("tinte"),
        casco = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })),
        // la quilla, el fondo, el casco, la franja y el cintón
        afuera = [
          pintada(por(b.casco, 0.4)),
          pintada(por(b.casco, 0.42)),
          pintada(b.casco),
          pintada(b.franja),
          [0.07, 0.07, 0.075],
        ].map(guardado);
      let tocados = 0;
      for (let z = -0.44; z < 0.36; z += 0.02)
        for (let y = -0.1; y < 0.64; y += 0.05)
          for (const lado of [1, -1]) {
            // como lo ve quien pasa caminando: desde el costado y un poco de arriba
            const rayo = new THREE.Raycaster(
                new THREE.Vector3(lado * 4, y + 1.1, z * b.eslora),
                new THREE.Vector3(-lado * 4, -1.1, 0).normalize(),
              ),
              [toque] = rayo.intersectObject(casco);
            if (!toque?.face) continue;
            tocados++;
            const i = toque.face.a,
              color = [tinte.getX(i), tinte.getY(i), tinte.getZ(i)];
            if (!afuera.some((c) => c.every((v, k) => Math.abs(v - (color[k] as number)) < 0.006)))
              throw new Error(
                `asoma algo en y=${y.toFixed(2)}, z=${z.toFixed(2)}, color ${color.map((v) => v.toFixed(2)).join()}`,
              );
          }
      expect(tocados).toBeGreaterThan(700);
      g.dispose();
    }
  });
});

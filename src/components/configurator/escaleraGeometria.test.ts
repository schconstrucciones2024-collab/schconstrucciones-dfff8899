import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { stairGeometry, type Stair } from "@/config/geometry";
import { BARANDA, cajasBaranda, cajasEscalera } from "./escaleraGeometria";
import { cajasMesada, piletaDe } from "./mueblesGeometria";
import type { Caja } from "./maderaMeshes";

const ALTO = 2.85;
const escalera = (type: Stair["type"], extra: Partial<Stair> = {}) =>
  ({
    id: "e",
    type,
    width: 0.9,
    closed: false,
    rail: true,
    exterior: false,
    reverse: false,
    ...extra,
  }) as Stair;
/** Recuadro de una caja, con su giro. */
const recuadro = (c: Caja) => {
  const m = c.matriz ?? new THREE.Matrix4().makeTranslation(...(c.pos as [number, number, number])),
    b = new THREE.Box3();
  for (const x of [-0.5, 0.5])
    for (const y of [-0.5, 0.5])
      for (const z of [-0.5, 0.5])
        b.expandByPoint(
          new THREE.Vector3(x * c.size[0], y * c.size[1], z * c.size[2]).applyMatrix4(m),
        );
  return b;
};
const todas = (cajas: Caja[]) => cajas.reduce((b, c) => b.union(recuadro(c)), new THREE.Box3());

describe.each(["recta", "L", "U", "caracol"] as const)("escalera %s", (tipo) => {
  it.each([true, false])(
    "los escalones suben parejos hasta el piso de arriba (madera: %s)",
    (madera) => {
      const s = escalera(tipo),
        g = stairGeometry(s, ALTO),
        { peldanos } = cajasEscalera(s, g, madera),
        alturas = [...new Set(peldanos.map((c) => +recuadro(c).max.y.toFixed(3)))].sort(
          (a, b) => a - b,
        );
      expect(alturas[alturas.length - 1]).toBeCloseTo(ALTO, 2);
      alturas.slice(1).forEach((y, i) => expect(y - alturas[i]!).toBeCloseTo(g.rise, 2));
      expect(alturas[0]).toBeCloseTo(g.rise, 2);
    },
  );

  it("la baranda acompaña toda la subida y no pasa de un metro y poco sobre el último escalón", () => {
    const s = escalera(tipo),
      g = stairGeometry(s, ALTO),
      { baranda } = cajasEscalera(s, g, true),
      b = todas(baranda);
    expect(baranda.length).toBeGreaterThan(g.count);
    expect(b.min.y).toBeLessThan(g.rise + 0.02);
    expect(b.max.y).toBeGreaterThan(ALTO + 0.95);
    expect(b.max.y).toBeLessThan(ALTO + 1.25);
  });

  it("cerrada, no deja luz entre la contrahuella y la huella de abajo", () => {
    if (tipo === "caracol") return;
    const s = escalera(tipo, { closed: true }),
      g = stairGeometry(s, ALTO),
      cajas = cajasEscalera(s, g, true).peldanos;
    g.steps.slice(1).forEach((t, k) => {
      const abajo = g.steps[k]!;
      if (Math.abs(abajo.rotation - t.rotation) > 0.01) return;
      // En el sentido de la subida: el canto de atrás de la huella de abajo toca la cara de adelante de la contrahuella.
      const sube = new THREE.Vector3(t.x - abajo.x, 0, t.z - abajo.z).normalize(),
        tramoDe = (c: Caja) => {
          const b = recuadro(c),
            [p, q] = [b.min.dot(sube) - b.min.y * sube.y, b.max.dot(sube) - b.max.y * sube.y];
          return [Math.min(p, q), Math.max(p, q)] as const;
        },
        enPaso = (y0: number, y1: number, ancho: (d: number) => boolean) =>
          cajas.filter((c) => {
            const b = recuadro(c),
              [p, q] = tramoDe(c),
              cerca =
                Math.abs((p + q) / 2 - new THREE.Vector3(t.x, 0, t.z).dot(sube)) < g.tread * 1.6;
            return (
              cerca &&
              Math.abs(b.max.y - y1) < 1e-6 &&
              Math.abs(b.min.y - y0) < 1e-6 &&
              ancho(q - p)
            );
          }),
        contrahuella = enPaso(abajo.y - 0.045, t.y - 0.045, (d) => d < 0.03),
        huellas = enPaso(abajo.y - 0.045, abajo.y, (d) => d > 0.05);
      expect(contrahuella).toHaveLength(1);
      expect(Math.max(...huellas.map((c) => tramoDe(c)[1]))).toBeCloseTo(
        tramoDe(contrahuella[0]!)[0],
        6,
      );
    });
  });

  it("el descanso no se pisa con el último escalón del primer tramo", () => {
    if (tipo !== "L" && tipo !== "U") return;
    for (const reverse of [false, true]) {
      const s = escalera(tipo, { reverse }),
        g = stairGeometry(s, ALTO),
        y = g.first * g.rise,
        nivel = cajasEscalera(s, g, true)
          .peldanos.filter((c) => Math.abs(recuadro(c).max.y - y) < 1e-6)
          .map(recuadro);
      for (let i = 0; i < nivel.length; i++)
        for (let j = i + 1; j < nivel.length; j++) {
          const dx =
              Math.min(nivel[i]!.max.x, nivel[j]!.max.x) -
              Math.max(nivel[i]!.min.x, nivel[j]!.min.x),
            dz =
              Math.min(nivel[i]!.max.z, nivel[j]!.max.z) -
              Math.max(nivel[i]!.min.z, nivel[j]!.min.z);
          expect(Math.min(dx, dz)).toBeLessThan(1e-6);
        }
      // y llega hasta el borde de afuera de la escalera
      const b = nivel.reduce((a, c) => a.union(c), new THREE.Box3()),
        fondo = g.first * g.tread + s.width;
      expect(reverse ? -b.min.z : b.max.z).toBeCloseTo(fondo, 2);
    }
  });

  it("las zancas apoyan cada escalón sin asomar por delante ni por encima de las huellas", () => {
    if (tipo === "caracol") return;
    for (const madera of [true, false])
      for (const closed of [true, false])
        for (const reverse of [false, true]) {
          const s = escalera(tipo, { closed, reverse, width: 1.4 }),
            g = stairGeometry(s, ALTO),
            grueso = madera ? 0.045 : 0.05,
            tablas = cajasEscalera(s, g, madera).estructura.filter((c) => c.perfil),
            tramos = [g.steps.slice(0, g.first), g.steps.slice(g.first)].filter((t) => t.length);
          expect(tablas.length).toBeGreaterThanOrEqual(tramos.length);
          for (const tramo of tramos) {
            // Coordenada a lo largo de la subida, desde el eje del primer escalón, y altura sobre su huella.
            const [p, q] = [tramo[0]!, tramo[1]!],
              sube = new THREE.Vector3(q.x - p.x, 0, q.z - p.z).normalize(),
              suyas = tablas.filter((c) => {
                const m = new THREE.Vector3(0, 0, 1)
                  .transformDirection(c.matriz!)
                  .setY(0)
                  .normalize();
                return m.dot(sube) > 0.99;
              });
            expect(suyas.length).toBeGreaterThan(0);
            const apoya = new Set<number>();
            for (const c of suyas)
              for (const [z, y] of c.perfil!) {
                const v = new THREE.Vector3(0, y, z).applyMatrix4(c.matriz!),
                  avance = (v.x - p.x) * sube.x + (v.z - p.z) * sube.z,
                  i = Math.min(
                    tramo.length - 1,
                    Math.floor((avance + g.tread / 2 - 0.0264) / g.tread + 1e-6),
                  ),
                  bajoHuella = tramo[Math.max(0, i)]!.y - grueso;
                expect(avance).toBeGreaterThan(-g.tread / 2 + 0.0075);
                expect(avance).toBeLessThan((tramo.length - 0.5) * g.tread);
                expect(v.y).toBeLessThan(bajoHuella + 1e-6);
                if (Math.abs(v.y - bajoHuella) < 1e-6) apoya.add(i);
                // la que arranca del piso se corta a nivel: no se mete en el suelo
                if (tramo === tramos[0]) expect(v.y).toBeGreaterThan(-1e-6);
              }
            expect(apoya.size).toBe(tramo.length);
          }
        }
  });

  it("los escalones de hormigón no asoman por debajo de la losa", () => {
    if (tipo === "caracol") return;
    for (const alto of [0.45, 0.85, ALTO, 3.4])
      for (const reverse of [false, true]) {
        const s = escalera(tipo, { closed: true, reverse }),
          g = stairGeometry(s, alto),
          losas = cajasEscalera(s, g, false).estructura.filter((c) => c.perfil);
        for (const t of g.steps) {
          // canto de abajo y de atrás del escalón, en el sentido de la subida
          const atras = new THREE.Vector3(0, 0, t.depth / 2)
              .applyAxisAngle(new THREE.Vector3(0, 1, 0), -t.rotation)
              .add(new THREE.Vector3(t.x, t.y - g.rise, t.z)),
            suya = losas.find((c) => {
              const m = new THREE.Vector3(0, 0, 1)
                .transformDirection(c.matriz!)
                .setY(0)
                .normalize();
              return (
                m.dot(new THREE.Vector3(-Math.sin(t.rotation), 0, Math.cos(t.rotation))) > 0.99
              );
            });
          if (!suya) continue; // tramo de un solo escalón: no lleva losa
          const local = atras.applyMatrix4(suya.matriz!.clone().invert()),
            fondo = Math.min(...suya.perfil!.map(([, y]) => y));
          expect(local.y).toBeGreaterThan(fondo + 0.005);
        }
      }
  });

  it("el pasamanos de madera termina adentro de los postes", () => {
    if (tipo === "caracol") return;
    const s = escalera(tipo),
      g = stairGeometry(s, ALTO),
      { baranda } = cajasEscalera(s, g, true),
      postes = baranda.filter((c) => c.size[0] === BARANDA.madera.poste).map(recuadro),
      largos = baranda.filter((c) => c.size[2] > 0.5);
    expect(largos.length).toBeGreaterThanOrEqual(tipo === "recta" ? 2 : 5);
    for (const c of largos)
      for (const x of [-0.5, 0.5])
        for (const y of [-0.5, 0.5])
          for (const z of [-0.5, 0.5]) {
            const v = new THREE.Vector3(x * c.size[0], y * c.size[1], z * c.size[2]).applyMatrix4(
              c.matriz!,
            );
            expect(postes.some((q) => q.clone().expandByScalar(1e-6).containsPoint(v))).toBe(true);
          }
  });

  it("la baranda sigue por el borde de afuera del descanso", () => {
    if (tipo !== "L" && tipo !== "U") return;
    for (const reverse of [false, true])
      for (const madera of [true, false]) {
        const s = escalera(tipo, { reverse }),
          g = stairGeometry(s, ALTO),
          r = reverse ? -1 : 1,
          fondo = g.first * g.tread + s.width,
          piso = g.first * g.rise,
          enElBorde = cajasEscalera(s, g, madera)
            .baranda.map(recuadro)
            .filter(
              (b) =>
                Math.abs((r * (b.min.z + b.max.z)) / 2 - fondo) < 0.05 &&
                b.min.y < piso + 0.01 &&
                b.max.y > piso + 0.9,
            )
            .map((b) => (r * (b.min.x + b.max.x)) / 2)
            .sort((p, q) => p - q),
          hasta = tipo === "U" ? 1.5 * s.width : s.width / 2;
        expect(enElBorde[0]).toBeCloseTo(-s.width / 2, 1);
        expect(enElBorde[enElBorde.length - 1]).toBeGreaterThan(hasta - 0.15);
        enElBorde.slice(1).forEach((x, i) => expect(x - enElBorde[i]!).toBeLessThan(0.16));
      }
  });

  it("sin baranda no se dibuja ninguna pieza de baranda", () => {
    const s = escalera(tipo, { rail: false });
    expect(cajasEscalera(s, stairGeometry(s, ALTO), true).baranda).toHaveLength(0);
  });
});

describe("baranda derecha", () => {
  it("va de punta a punta, con balaustres que no dejan pasar 13 cm", () => {
    const cajas = cajasBaranda({ x: 0, z: 0 }, { x: 3.2, z: 0 }, true),
      b = todas(cajas),
      verticales = cajas
        .map(recuadro)
        .filter((q) => q.max.y - q.min.y > 0.6)
        .sort((p, q) => p.min.x - q.min.x);
    expect(b.min.x).toBeCloseTo(0, 1);
    expect(b.max.x).toBeCloseTo(3.2, 1);
    verticales
      .slice(1)
      .forEach((q, i) => expect(q.min.x - verticales[i]!.max.x).toBeLessThan(0.13));
    expect(b.max.z - b.min.z).toBeLessThanOrEqual(BARANDA.madera.poste + 0.02);
  });
});

describe("mesadas", () => {
  const mesada = {
    length: 2.4,
    depth: 0.6,
    height: 0.9,
    kind: "cocina",
    material: "pino",
    shape: "recta",
  } as unknown as Parameters<typeof cajasMesada>[0];

  it("la tapa queda a la altura pedida y vuela apenas sobre el cuerpo", () => {
    for (const shape of ["recta", "L"] as const) {
      const { cuerpo, tapa } = cajasMesada({ ...mesada, shape } as typeof mesada),
        a = todas(cuerpo),
        b = todas(tapa);
      expect(b.max.y).toBeCloseTo(0.9, 6);
      expect(a.max.y).toBeCloseTo(b.min.y, 2);
      expect(a.min.y).toBeCloseTo(0, 6);
      expect(b.min.x).toBeCloseTo(a.min.x - 0.015, 3);
    }
  });

  it("deja libre el hueco de la bacha", () => {
    const p = piletaDe(mesada);
    for (const c of cajasMesada(mesada).tapa) {
      const b = recuadro(c),
        dx = Math.min(b.max.x, p.x + p.w / 2) - Math.max(b.min.x, p.x - p.w / 2),
        dz = Math.min(b.max.z, p.z + p.d / 2) - Math.max(b.min.z, p.z - p.d / 2);
      expect(Math.min(dx, dz)).toBeLessThan(1e-6);
    }
  });

  it("las tablas de la tapa no se pisan, tampoco en L", () => {
    const tapa = cajasMesada({ ...mesada, shape: "L" } as typeof mesada).tapa.map(recuadro);
    for (let i = 0; i < tapa.length; i++)
      for (let j = i + 1; j < tapa.length; j++) {
        const dx =
            Math.min(tapa[i]!.max.x, tapa[j]!.max.x) - Math.max(tapa[i]!.min.x, tapa[j]!.min.x),
          dz = Math.min(tapa[i]!.max.z, tapa[j]!.max.z) - Math.max(tapa[i]!.min.z, tapa[j]!.min.z);
        expect(Math.min(dx, dz)).toBeLessThan(1e-3);
      }
  });
});

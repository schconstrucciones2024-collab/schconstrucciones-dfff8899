import { describe, it, expect } from "vitest";
import * as THREE from "three";
import {
  FOV,
  MIN_CAMERA_Y,
  PRESETS,
  WALL_MARGIN,
  alCambiarDeForma,
  arranquePose,
  constrainCamera,
  enteraPose,
  fitDistance,
  frameAll,
  marPose,
  parrilleroPose,
  presetPose,
  type HouseVolume,
  type ParrilleroSpot,
  type PresetId,
} from "./cameraViews";
import { footprintWorld, makeTree, signedDistance } from "./vegetation";

const house: HouseVolume = { contour: [{ x: -4, z: -3 }, { x: 4, z: -3 }, { x: 4, z: 3 }, { x: -4, z: 3 }], position: { x: 0, z: 0 }, rotation: 0, height: 3.7 };
const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

describe("encuadre", () => {
  it("la distancia crece con el tamaño y disminuye en pantallas más anchas", () => {
    expect(fitDistance(10, 5, 1.6)).toBeGreaterThan(fitDistance(5, 5, 1.6));
    expect(fitDistance(20, 5, 0.6)).toBeGreaterThan(fitDistance(20, 5, 1.8));
  });
});

describe("vistas predefinidas", () => {
  const ids = PRESETS.map((p) => p.id);
  it("hay cinco vistas y cada una con nombre", () => {
    expect(ids).toEqual(["frontal", "lateral", "aerea", "fachada", "auto"]);
    expect(PRESETS.every((p) => p.name.length > 0 && p.hint.length > 0)).toBe(true);
  });
  for (const rot of [0, Math.PI / 2, 1.1]) {
    for (const aspect of [0.5, 1, 1.8]) {
      it(`ninguna vista queda dentro de la casa ni bajo el suelo (rotación ${rot.toFixed(2)}, aspecto ${aspect})`, () => {
        const h = { ...house, rotation: rot, position: { x: 3, z: -2 } };
        for (const id of ids as PresetId[]) {
          const p = presetPose(id, h, aspect, [makeTree("pino", { x: 15, z: 5 }, "a")]);
          expect(p.position[1]).toBeGreaterThanOrEqual(MIN_CAMERA_Y - 1e-9);
          const d = signedDistance({ x: p.position[0], z: p.position[2] }, footprintWorld(h)).d;
          expect(d).toBeGreaterThanOrEqual(WALL_MARGIN - 1e-6);
          expect(p.position.every(Number.isFinite) && p.target.every(Number.isFinite)).toBe(true);
        }
      });
    }
  }
  it("con el mar de fondo, la cámara queda del lado de tierra, afuera de la casa y mirando hacia la costa", () => {
    for (const toma of ["costado", "alto"] as const) for (const rotation of [0, 0.7, Math.PI / 2])
      for (const aspect of [0.5, 1.8])
        for (const [x, z] of [[0, -1], [1, 0], [-0.6, 0.8]] as const) {
          const h = { ...house, rotation, position: { x: 3, z: -2 } },
            p = marPose({ x, z }, h, aspect, toma),
            mira = [p.target[0] - p.position[0], p.target[2] - p.position[2]] as const,
            largo = Math.hypot(...mira);
          expect((mira[0] * x + mira[1] * z) / largo).toBeCloseTo(1, 6);
          expect(signedDistance({ x: p.position[0], z: p.position[2] }, footprintWorld(h)).d).toBeGreaterThan(5);
          // apenas hacia abajo: el horizonte entra en el cuadro
          expect(p.target[1]).toBeLessThan(p.position[1]);
          expect((p.position[1] - p.target[1]) / largo).toBeLessThan(Math.tan(((FOV / 2) * Math.PI) / 180) * 0.6);
        }
  });
  it("la toma alta mira la bahía por encima del techo, con la casa en el medio; parado, el celular usa la suya", () => {
    const mar = { x: 0, z: -1 }, techo = house.height,
      costado = marPose(mar, house, 1.6), alto = marPose(mar, house, 1.6, "alto");
    expect(alto.position[1]).toBeGreaterThan(techo + 1.5);
    expect(costado.position[1]).toBeLessThan(alto.position[1]);
    // corrida de la casa respecto del centro del cuadro
    expect(Math.abs(alto.position[0])).toBeLessThan(1.5);
    expect(Math.abs(costado.position[0])).toBeGreaterThan(3);
    // la línea que pasa por la cumbrera llega al suelo antes del borde de la playa (unos 70 m): el mar queda a la vista
    const lejos = alto.position[2], llega = (lejos * techo) / (alto.position[1] - techo);
    expect(llega).toBeLessThan(70);
    expect(marPose(mar, house, 0.5, "alto")).toEqual(marPose(mar, house, 0.5));
  });
  it("la vista de arranque muestra la casa entera a lo ancho, también en un celular a pantalla completa", () => {
    for (const [w, d] of [[8, 6], [6, 11], [14, 9]] as const)
      for (const aspect of [0.46, 0.75, 1.05, 1.8])
        for (const modo of ["paisaje", "liso", "corte"] as const) {
          const extent = Math.max(w, d), { position: p, target: t } = arranquePose(extent, 3.7, aspect, modo),
            ojo = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 500);
          ojo.position.set(...p);
          ojo.lookAt(...t);
          ojo.updateMatrixWorld();
          for (const x of [-w / 2, w / 2])
            for (const z of [-d / 2, d / 2])
              for (const y of [0, 3.7]) {
                const v = new THREE.Vector3(x, y, z).project(ojo);
                expect(Math.abs(v.x), `${w}×${d} ${aspect} ${modo}`).toBeLessThan(1);
                expect(Math.abs(v.y), `${w}×${d} ${aspect} ${modo}`).toBeLessThan(1);
              }
        }
  });
  it("la vista entera muestra del suelo a la cumbrera, con el deck, sin alejarse de más: una, dos o tres plantas, y la casa girada", () => {
    for (const [w, d, alto, techo, deck] of [[8, 6, 3.7, 1.1, 3], [10, 7.7, 6.4, 2.8, 0], [6, 6, 9.1, 2.5, 2], [16, 5, 3.7, 0.3, 0]] as const)
      for (const aspect of [0.46, 0.75, 1.1, 1.8])
        for (const [rotation, position] of [[0, { x: 0, z: 0 }], [0.7, { x: 3, z: -5 }]] as const) {
          const casa: HouseVolume = { contour: [{ x: 0, z: 0 }, { x: w, z: 0 }, { x: w, z: d }, { x: 0, z: d }], position, rotation, height: alto },
            { position: p, target: t } = enteraPose(casa, techo, deck, aspect),
            ojo = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 500),
            delante = footprintWorld({ ...casa, contour: casa.contour.map((q) => ({ x: q.x, z: q.z > 0 ? d + deck : 0 })) });
          ojo.position.set(...p);
          ojo.lookAt(...t);
          ojo.updateMatrixWorld();
          const llega = [
            ...footprintWorld(casa).flatMap((q) => [new THREE.Vector3(q.x, 0, q.z), new THREE.Vector3(q.x, alto + techo, q.z)]),
            ...delante.map((q) => new THREE.Vector3(q.x, 0, q.z)),
          ].map((v) => v.project(ojo)).map((v) => Math.max(Math.abs(v.x), Math.abs(v.y)));
          expect(Math.max(...llega), `${w}×${d}×${alto} ${aspect}`).toBeLessThan(0.81);
          expect(Math.max(...llega), `${w}×${d}×${alto} ${aspect}`).toBeGreaterThan(0.68);
        }
  });
  it("al cambiar la forma del visor a lo ancho entra lo mismo, y al volver la cámara queda donde estaba", () => {
    expect(alCambiarDeForma(1.05, 1.8)).toBe(1);
    expect(alCambiarDeForma(1.05, 0.46)).toBeCloseTo(1 / 0.46, 9);
    expect(alCambiarDeForma(1.05, 0.46) * alCambiarDeForma(0.46, 1.05)).toBeCloseTo(1, 12);
    // lo que se ve a lo ancho a la distancia del objetivo no cambia
    const ancho = (d: number, aspect: number) => 2 * d * Math.tan((FOV * Math.PI) / 360) * Math.min(1, aspect);
    expect(ancho(20 * alCambiarDeForma(1.05, 0.46), 0.46)).toBeCloseTo(ancho(20, 1.05), 9);
  });
  it("frontal mira desde +z y lateral desde +x", () => {
    const f = presetPose("frontal", house, 1.6), l = presetPose("lateral", house, 1.6);
    expect(f.position[2]).toBeGreaterThan(f.target[2] + 5);
    expect(Math.abs(f.position[0] - f.target[0])).toBeLessThan(0.01);
    expect(l.position[0]).toBeGreaterThan(l.target[0] + 5);
    expect(Math.abs(l.position[2] - l.target[2])).toBeLessThan(0.01);
  });
  it("al rotar la casa 90° la vista frontal rota con ella", () => {
    const f = presetPose("frontal", { ...house, rotation: Math.PI / 2 }, 1.6);
    expect(Math.abs(f.position[2] - f.target[2])).toBeLessThan(0.01);
    expect(Math.abs(f.position[0] - f.target[0])).toBeGreaterThan(5);
  });
  it("la aérea está más alta que la frontal y la fachada está a la altura de los ojos", () => {
    expect(presetPose("aerea", house, 1.6).position[1]).toBeGreaterThan(presetPose("frontal", house, 1.6).position[1] * 2);
    expect(presetPose("fachada", house, 1.6).position[1]).toBeCloseTo(1.6, 6);
  });
  it("el encuadre automático se aleja cuando hay vegetación lejos", () => {
    const solo = presetPose("auto", house, 1.6), con = presetPose("auto", house, 1.6, [makeTree("eucalipto", { x: 30, z: 25 }, "far")]);
    expect(dist(con.position, con.target)).toBeGreaterThan(dist(solo.position, solo.target));
  });
  it("el encuadre automático incluye a todos los árboles dentro del cono de la cámara", () => {
    const trees = [makeTree("pino", { x: -20, z: -15 }, "a"), makeTree("palmera", { x: 22, z: 18 }, "b")];
    const f = frameAll(house, trees, 1.6);
    const toTarget = f.target.map((v, i) => v - f.position[i]!);
    const n = Math.hypot(...toTarget);
    for (const t of trees) {
      const v = [t.x - f.position[0], 1 - f.position[1], t.z - f.position[2]];
      const cos = (v[0]! * toTarget[0]! + v[1]! * toTarget[1]! + v[2]! * toTarget[2]!) / (Math.hypot(...v) * n);
      expect(Math.acos(cos)).toBeLessThan(Math.atan(Math.tan((45 * Math.PI) / 360) * 1.6)); // dentro de la mitad del campo visual horizontal
    }
  });
});

describe("vista del parrillero", () => {
  /** Contra el frente de la casa (z = 3), de un lado o del otro, y también suelto y girado. */
  const spots: [string, ParrilleroSpot][] = [
    [
      "a la izquierda, sobre pilotes",
      { center: { x: -2.5, z: 5 }, facing: { x: 1, z: 0 }, along: { x: 0, z: 1 }, lift: 0.5 },
    ],
    [
      "a la derecha",
      { center: { x: 2.5, z: 5 }, facing: { x: -1, z: 0 }, along: { x: 0, z: 1 }, lift: 0 },
    ],
    [
      "mirando a la casa",
      { center: { x: 0, z: 7 }, facing: { x: 0, z: -1 }, along: { x: 1, z: 0 }, lift: 0 },
    ],
    [
      "girado 30°",
      {
        center: { x: -7, z: 2 },
        facing: { x: -Math.cos(0.52), z: Math.sin(0.52) },
        along: { x: Math.sin(0.52), z: Math.cos(0.52) },
        lift: 0.2,
      },
    ],
  ];
  it.each(spots)(
    "%s: de frente a la boca, a la altura de los ojos y sin meterse en la casa",
    (_nombre, spot) => {
      for (const aspect of [0.77, 1.3, 1.9]) {
        const { position: p, target: t } = parrilleroPose(spot, house, aspect);
        // La boca mira hacia la cámara.
        expect(
          (p[0] - spot.center.x) * spot.facing.x + (p[2] - spot.center.z) * spot.facing.z,
        ).toBeGreaterThan(2);
        expect(p[1] - spot.lift).toBeGreaterThan(1.5);
        expect(p[1] - spot.lift).toBeLessThan(1.85);
        // Casi a nivel: las aristas verticales salen derechas.
        expect(
          Math.abs(Math.atan2(p[1] - t[1], Math.hypot(p[0] - t[0], p[2] - t[2]))),
        ).toBeLessThan(0.05);
        expect(
          signedDistance({ x: p[0], z: p[2] }, footprintWorld(house)).d,
        ).toBeGreaterThanOrEqual(WALL_MARGIN - 1e-6);
      }
    },
  );
  // Mirando a la casa la cámara queda entre los dos y no puede alejarse más: ahí se recorta apenas la tapa.
  it.each(spots.filter(([nombre]) => nombre !== "mirando a la casa"))(
    "%s: entra entero, a lo alto y a lo largo",
    (_nombre, spot) => {
      for (const aspect of [0.77, 1.3, 1.9]) {
        const { position: p, target: t } = parrilleroPose(spot, house, aspect),
          d = Math.hypot(p[0] - t[0], p[2] - t[2]),
          alto = Math.tan((FOV * Math.PI) / 360),
          dir = { x: (t[0] - p[0]) / d, z: (t[2] - p[2]) / d };
        for (const largo of [-1.5, 1.5])
          for (const y of [0, 3.1]) {
            const q = {
                x: spot.center.x + spot.along.x * largo - p[0],
                z: spot.center.z + spot.along.z * largo - p[2],
              },
              fondo = q.x * dir.x + q.z * dir.z,
              costado = Math.abs(q.x * -dir.z + q.z * dir.x);
            expect(costado / fondo).toBeLessThan(alto * aspect);
            expect(Math.abs(spot.lift + y - p[1]) / fondo).toBeLessThan(alto * 1.02);
          }
      }
    },
  );
});

describe("restricciones de cámara", () => {
  it("no toca una posición válida y devuelve la misma referencia", () => {
    const p: [number, number, number] = [20, 5, 20];
    const r = constrainCamera(p, house, "exterior");
    expect(r.changed).toBe(false);
    expect(r.position).toBe(p);
  });
  it("sube la cámara que quedó bajo el suelo", () => {
    expect(constrainCamera([20, -3, 20], house, "exterior").position[1]).toBe(MIN_CAMERA_Y);
  });
  it("saca hacia afuera la cámara que quedó dentro de la casa", () => {
    const r = constrainCamera([0, 1.5, 0], house, "exterior");
    expect(r.changed).toBe(true);
    expect(signedDistance({ x: r.position[0], z: r.position[2] }, footprintWorld(house)).d).toBeGreaterThanOrEqual(WALL_MARGIN);
  });
  it("mantiene a distancia de la pared si se pega a ella", () => {
    const r = constrainCamera([4.1, 1.5, 0], house, "exterior");
    expect(signedDistance({ x: r.position[0], z: r.position[2] }, footprintWorld(house)).d).toBeGreaterThanOrEqual(WALL_MARGIN);
  });
  it("por encima del techo se puede pasar sobre la casa", () => {
    const p: [number, number, number] = [0, 12, 0];
    expect(constrainCamera(p, house, "exterior").changed).toBe(false);
  });
  it("en el interior se puede estar dentro pero no bajo el piso", () => {
    const r = constrainCamera([0, 0.1, 0], house, "interior", 0.9);
    expect(r.position[1]).toBeCloseTo(1.15, 9);
    expect(r.position[0]).toBe(0);
  });
  it("debajo de la casa se permite estar dentro de la huella", () => {
    expect(constrainCamera([0, 0.45, 0], house, "under").changed).toBe(false);
  });
  it("sigue a la casa rotada y desplazada", () => {
    const h = { ...house, position: { x: 10, z: 0 }, rotation: Math.PI / 2 };
    const r = constrainCamera([10, 1.5, 0], h, "exterior");
    expect(signedDistance({ x: r.position[0], z: r.position[2] }, footprintWorld(h)).d).toBeGreaterThanOrEqual(WALL_MARGIN);
  });
});

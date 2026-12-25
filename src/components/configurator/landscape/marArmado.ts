import type * as THREE from "three";
import type { Bioma, LandscapeLevel } from "@/lib/landscape";
import { oleajeDe, pieDePiedra, type PieDePiedra } from "@/lib/olas";
import { repartirRocas } from "@/lib/rocas";
import type { Tarea } from "@/lib/tandas";
import { mallaDeMarAbierto } from "./mallaDeCosta";
import { texturaDeMar } from "./marTextura";

/** Todo lo que se calcula una sola vez para dibujar el mar de un entorno en una calidad. */
type MarArmado = {
  malla: THREE.BufferGeometry;
  pie: PieDePiedra;
  agua: Uint8Array<ArrayBuffer>;
  lado: number;
};
const armados = new Map<string, MarArmado>();

/** Arma el mar en tandas; queda para cuando se vuelva a elegir el entorno. */
export function* armarMarAbierto(bioma: Bioma, level: LandscapeLevel): Tarea<MarArmado> {
  const key = `${bioma.id}:${level}`,
    hecho = armados.get(key);
  if (hecho) return hecho;
  const oleaje = yield* oleajeDe(bioma),
    malla = yield* mallaDeMarAbierto(bioma, level, oleaje),
    pie = yield* pieDePiedra(bioma, repartirRocas(bioma, level), level === "economico" ? 256 : 512),
    lado = level === "economico" ? 256 : 512,
    armado = { malla, pie, lado, agua: yield* texturaDeMar(lado) };
  armados.set(key, armado);
  return armado;
}

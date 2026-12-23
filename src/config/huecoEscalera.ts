import { distance, project, stairGeometry, type Point, type Stair } from "./geometry";

/**
 * Tramos de baranda alrededor del hueco de una escalera en la planta de arriba. Rodean todo el hueco menos el carril por donde se
 * llega a la planta (el último escalón): en una escalera en U el otro carril del mismo borde es el arranque, o sea un vacío, y
 * también lleva baranda. Los usan el dibujo y los choques del paseo, así que se choca justo con lo que se ve.
 */
export function barandaDelHueco(
  ring: Point[],
  stair: Stair | undefined,
  alto: number,
): [Point, Point][] {
  const ultimo = stair ? stairGeometry(stair, alto).steps.at(-1) : null,
    c = Math.cos(stair?.rotation ?? 0),
    s = Math.sin(stair?.rotation ?? 0),
    llegada =
      ultimo && stair
        ? { x: stair.x + ultimo.x * c - ultimo.z * s, z: stair.z + ultimo.x * s + ultimo.z * c }
        : null,
    borde = llegada
      ? ring
          .map((a, i) => ({
            i,
            d: distance(project(llegada, a, ring[(i + 1) % ring.length] ?? a).point, llegada),
          }))
          .sort((a, b) => a.d - b.d)[0]?.i
      : -1,
    carril = (stair?.width ?? 0.9) / 2;
  return ring.flatMap((a, i): [Point, Point][] => {
    const b = ring[(i + 1) % ring.length];
    if (!b) return [];
    const largo = distance(a, b);
    // Partes de este borde que llevan baranda (desde `a`, en metros).
    let partes: [number, number][] = [[0, largo]];
    if (i === borde && llegada) {
      const en = distance(a, project(llegada, a, b).point),
        lo = Math.max(0, en - carril - 0.02),
        hi = Math.min(largo, en + carril + 0.02);
      partes = [];
      if (lo > 0.1) partes.push([0, lo]);
      if (largo - hi > 0.1) partes.push([hi, largo]);
    }
    const en = (t: number): Point => ({
      x: a.x + ((b.x - a.x) * t) / largo,
      z: a.z + ((b.z - a.z) * t) / largo,
    });
    return partes.map(([t0, t1]) => [en(t0), en(t1)]);
  });
}

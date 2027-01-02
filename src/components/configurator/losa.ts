import * as THREE from "three";
import { unionHoles, type Point } from "@/config/geometry";
import { sinCarasVacias } from "./carasVacias";

/**
 * Losa o piso con la forma de la planta y los huecos de las escaleras, apoyada en y = 0 y de `grueso` de alto. Los UV van en metros: arriba y abajo,
 * los de la planta; en los cantos, a lo largo del borde y en altura, sin estirar la textura.
 */
export function losaGeometry(
  contorno: readonly Point[],
  huecos: Point[][],
  grueso: number,
): THREE.BufferGeometry {
  const aPlano = (p: Point) => new THREE.Vector2(p.x, -p.z),
    shape = new THREE.Shape(contorno.map(aPlano));
  for (const anillo of unionHoles(huecos)) shape.holes.push(new THREE.Path(anillo.map(aPlano)));
  // el hueco de una escalera contra la pared toca el borde: ahí el recorte deja caras sin superficie
  const g = sinCarasVacias(
    new THREE.ExtrudeGeometry(shape, { depth: grueso, bevelEnabled: false }),
  ).rotateX(-Math.PI / 2);
  const uv = g.getAttribute("uv"),
    pos = g.getAttribute("position"),
    nrm = g.getAttribute("normal");
  for (let i = 0; i < uv.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    if (Math.abs(nrm.getY(i)) > 0.5) uv.setXY(i, x, -z);
    else uv.setXY(i, x * -nrm.getZ(i) + z * nrm.getX(i), pos.getY(i));
  }
  return g;
}

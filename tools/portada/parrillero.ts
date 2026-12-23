/**
 * Exporta el parrillero del diseñador 3D, ladrillo por ladrillo, para la escena de la portada.
 * Uso: bun tools/portada/parrillero.ts > /tmp/parrillero.json
 */
import { PARRILLERO_DIMS as D } from "../../src/config/parrillero";
import {
  carasBloque,
  contornoCamara,
  ladrillosVistos,
  pilares,
  refractarioVisto,
  remateLadrillo,
} from "../../src/config/parrilleroAparejo";

const caras = (piezas: ReturnType<typeof ladrillosVistos>) =>
  piezas.map(({ o, e1, e2, n, pts, familia, semilla, parado }) => ({
    o,
    e1,
    e2,
    n,
    pts,
    familia,
    semilla,
    parado: !!parado,
  }));

console.log(
  JSON.stringify({
    medidas: D,
    ladrillos: caras(ladrillosVistos()),
    remate: caras(remateLadrillo().flatMap(carasBloque)),
    pilares: caras(pilares().flatMap(carasBloque)),
    refractario: caras(refractarioVisto()),
    camara: contornoCamara(),
  }),
);

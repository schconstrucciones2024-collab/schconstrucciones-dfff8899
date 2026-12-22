# Recursos del paisaje del visor 3D

Estos scripts arman los recursos de los paisajes que rodean a la casa en el diseñador 3D (`public/paisaje/`): cortezas y suelos
escaneados, los atlas de follaje con hojas recortadas de fotos, los pastos y las nubes. No forman parte del build de la web:
solo hacen falta para cambiar o regenerar esos archivos.

Hay cuatro paisajes, todos en 3D y para recorrer: un claro entre lomas, pradera, costa y monte. Su relieve y su vegetación están
en `src/lib/landscape.ts` y `src/lib/biomas.ts`; sus nombres y colores, en `src/config/escenarios.ts`. Son **ilustrativos**: no
representan el terreno, la ubicación ni una obra de SCH, y el visor lo aclara en el panel del entorno.

Requisitos: Python 3, `numpy` y `pillow` (`nubes.py`, además, `scipy`).

## Origen y licencia

Todas las fotos salen de [Poly Haven](https://polyhaven.com), con licencia [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
(dominio público: se puede usar, modificar y publicar sin pedir permiso ni citar, aunque acá se dejan los créditos). No se
incorporó ningún modelo 3D ni ninguna dependencia de npm: los árboles se arman por código
(`src/components/configurator/landscape/treeGeometry.ts`) y de las fotos solo se usan las texturas.

| Archivo en `public/paisaje/` | Recurso de Poly Haven | Autor | Qué se usa |
| --- | --- | --- | --- |
| `corteza-pino/` | [Pine Bark](https://polyhaven.com/a/pine_bark) | Dimitrios Savva | color, normal y AO/rugosidad |
| `corteza-eucalipto/` | [Bark Blue gum](https://polyhaven.com/a/bark_bluegum) | Dimitrios Savva | color, normal y AO/rugosidad |
| `corteza-palmera/` | [Palm Tree Bark](https://polyhaven.com/a/palm_tree_bark) | Dimitrios Savva, Rico Cilliers | color, normal y AO/rugosidad |
| `suelo-bosque/` | [Forest Ground 03](https://polyhaven.com/a/forrest_ground_03) | Rob Tuytel | color, normal y AO/rugosidad |
| `suelo-arena/` | [Forest Sand 01](https://polyhaven.com/a/forrest_sand_01) | Rob Tuytel | color, normal y AO/rugosidad |
| `follaje-pino` | [Pine Tree 01](https://polyhaven.com/a/pine_tree_01) | Rob Tuytel, Rico Cilliers | ramitas con acículas (twig) |
| `follaje-eucalipto` | [Shrub 04](https://polyhaven.com/a/shrub_04) | Rico Cilliers | hojas, armadas como ramitas colgantes y con el tono gris oliva del eucalipto |
| `follaje-arbusto` | [Island Tree 02](https://polyhaven.com/a/island_tree_02) y [Shrub 03](https://polyhaven.com/a/shrub_03) | Rob Tuytel, Rico Cilliers | hojas |
| `pastos` | [Grass Medium 01](https://polyhaven.com/a/grass_medium_01) y [Fern 02](https://polyhaven.com/a/fern_02) | Rob Tuytel, Rico Cilliers | matas de pasto (verdes y una seca, entonada) y helechos |
| `follaje-nativo` | el mismo `follaje-arbusto` | Rob Tuytel, Rico Cilliers | ramilletes de hoja chica para los árboles de monte (`nativo.py`) |
| `pastos-finos` | (ninguno) | | pastos altos de campo y de médano, dibujados hoja por hoja (`pastos_finos.py`) |
| `nubes`, `nubes-2k` | [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal; retoque del cielo, Jarod Guest | solo las nubes, separadas del azul y sin color (`nubes.py`): el visor las tiñe según la hora |
| `hoja-palmera` | (ninguno) | | hoja pinnada del butiá, dibujada por el script |

El follaje del eucalipto no es una foto de eucalipto: son hojas reales de otro arbusto, alargadas en ramitas colgantes y
entonadas. Es la mejor aproximación con recursos de licencia clara; una foto recortada de hojas de eucalipto la mejoraría.

## Cómo regenerarlos

Bajá a una carpeta los mapas de 2k, con el nombre con el que se descargan:

- De las texturas `pine_bark`, `bark_bluegum`, `palm_tree_bark`, `forrest_ground_03` y `forrest_sand_01`:
  `<id>_diff_2k.jpg`, `<id>_nor_gl_2k.jpg` y `<id>_arm_2k.jpg`, de
  `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/<id>/`.
- De los modelos, solo el color y el recorte de las hojas (`_diff_2k.jpg` y `_alpha_2k.jpg`), de
  `https://dl.polyhaven.org/file/ph-assets/Models/jpg/2k/<modelo>/`: `pine_tree_01_twig_*`, `shrub_04_*`, `shrub_03_*`,
  `island_tree_02_leaves_*`, `grass_medium_01_*` y `fern_02_*`.

```sh
python3 -I tools/paisaje/construir.py /tmp/paisaje_2k public/paisaje
python3 -I tools/paisaje/nativo.py public/paisaje         # usa follaje-arbusto.webp, que arma el anterior
python3 -I tools/paisaje/pastos_finos.py public/paisaje   # no usa fotos
python3 -I tools/paisaje/nubes.py kloofendal_48d_partly_cloudy_puresky_4k.hdr public/paisaje
```

El cielo se baja de `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/`.

Cada atlas tiene 2 × 2 variantes de 512 px, y cada archivo, una copia de 512 px para celulares y equipos modestos
(`-512`). Los puntos donde cada variante se apoya sobre la rama o el suelo están al principio de `construir.py` y se repiten
en `src/components/configurator/landscape/atlas.ts`: si se cambian en uno, hay que cambiarlos en el otro.

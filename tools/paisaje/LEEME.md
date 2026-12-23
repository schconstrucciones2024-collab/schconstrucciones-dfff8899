# Recursos del paisaje del visor 3D

Estos scripts arman los recursos de los paisajes que rodean a la casa en el diseñador 3D (`public/paisaje/`): cortezas, suelos y
piedra escaneados, los atlas de follaje con hojas recortadas de fotos, los pastos, las rocas y las nubes. No forman parte del build de la web:
solo hacen falta para cambiar o regenerar esos archivos.

Hay cinco paisajes, todos en 3D y para recorrer: un claro entre lomas, pradera, costa, punta de rocas y monte. Su relieve y su
vegetación están en `src/lib/landscape.ts`, `src/lib/biomas.ts` y `src/lib/punta.ts`; sus nombres y colores, en
`src/config/escenarios.ts`. Son **ilustrativos**: no representan el terreno, la ubicación ni una obra de SCH, y el visor lo aclara en
el panel del entorno.

El entorno **Punta del Diablo** (`punta`) toma el carácter de esa costa de Rocha: rocas de granito redondeadas, playa oceánica,
médanos con pasto, cortaderas, butiás y monte bajo peinado por el viento. El relieve y el lugar de cada roca son inventados: no es
una réplica, no sigue ningún plano ni ubica la casa en un punto real, y no usa fotos de Punta del Diablo.

Requisitos: Python 3, `numpy` y `pillow` (`nubes.py`, además, `scipy`; `rocas.py`, `bpy` y `opencv-python-headless`).

## Origen y licencia

Todas las fotos salen de [Poly Haven](https://polyhaven.com), con licencia [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
(dominio público: se puede usar, modificar y publicar sin pedir permiso ni citar, aunque acá se dejan los créditos). No se agregó
ninguna dependencia de npm. Los árboles se arman por código (`src/components/configurator/landscape/treeGeometry.ts`) y de las fotos
solo se usan las texturas; de los modelos escaneados, solo la forma de seis piedras.

| Archivo en `public/paisaje/` | Recurso de Poly Haven | Autor | Qué se usa |
| --- | --- | --- | --- |
| `corteza-pino/` | [Pine Bark](https://polyhaven.com/a/pine_bark) | Dimitrios Savva | color, normal y AO/rugosidad |
| `corteza-eucalipto/` | [Bark Blue gum](https://polyhaven.com/a/bark_bluegum) | Dimitrios Savva | color, normal y AO/rugosidad |
| `corteza-palmera/` | [Palm Tree Bark](https://polyhaven.com/a/palm_tree_bark) | Dimitrios Savva, Rico Cilliers | color, normal y AO/rugosidad |
| `suelo-bosque/` | [Forest Ground 03](https://polyhaven.com/a/forrest_ground_03) | Rob Tuytel | color, normal y AO/rugosidad |
| `suelo-arena/` | [Forest Sand 01](https://polyhaven.com/a/forrest_sand_01) | Rob Tuytel | color, normal y AO/rugosidad |
| `granito/` | [Rock 04](https://polyhaven.com/a/rock_04) | Rob Tuytel | color, normal y AO/rugosidad; el visor lo lleva hacia el gris rosado |
| `rocas.bin` y `src/config/rocas.json` | Namaqualand Boulder [03](https://polyhaven.com/a/namaqualand_boulder_03), [04](https://polyhaven.com/a/namaqualand_boulder_04), [05](https://polyhaven.com/a/namaqualand_boulder_05) y [06](https://polyhaven.com/a/namaqualand_boulder_06), y [Rock 07](https://polyhaven.com/a/rock_07) | Jenelle van Heerden, Dario Barresi, Greg Zaal | la forma de cada piedra, con los filos gastados, sola o fundida con otras en macizos (`rocas.py`) |
| `follaje-pino` | [Pine Tree 01](https://polyhaven.com/a/pine_tree_01) | Rob Tuytel, Rico Cilliers | ramitas con acículas (twig) |
| `follaje-eucalipto` | [Shrub 04](https://polyhaven.com/a/shrub_04) | Rico Cilliers | hojas, armadas como ramitas colgantes y con el tono gris oliva del eucalipto |
| `follaje-arbusto` | [Island Tree 02](https://polyhaven.com/a/island_tree_02) y [Shrub 03](https://polyhaven.com/a/shrub_03) | Rob Tuytel, Rico Cilliers | hojas |
| `pastos` | [Grass Medium 01](https://polyhaven.com/a/grass_medium_01) y [Fern 02](https://polyhaven.com/a/fern_02) | Rob Tuytel, Rico Cilliers | matas de pasto (verdes y una seca, entonada) y helechos |
| `follaje-nativo` | el mismo `follaje-arbusto` | Rob Tuytel, Rico Cilliers | ramilletes de hoja chica para los árboles de monte (`nativo.py`) |
| `pastos-finos` | (ninguno) | | pastos altos de campo y de médano, dibujados hoja por hoja (`pastos_finos.py`) |
| `cortadera` | (ninguno) | | mata de cortadera con sus penachos, dibujada por el mismo script |
| `nubes`, `nubes-2k` | [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal; retoque del cielo, Jarod Guest | solo las nubes, separadas del azul y sin color (`nubes.py`): el visor las tiñe según la hora |
| `hoja-palmera` | (ninguno) | | hoja pinnada del butiá, dibujada por el script |

El follaje del eucalipto no es una foto de eucalipto: son hojas reales de otro arbusto, alargadas en ramitas colgantes y
entonadas. Es la mejor aproximación con recursos de licencia clara; una foto recortada de hojas de eucalipto la mejoraría.

Las rocas tampoco son de Rocha: son piedras escaneadas en Sudáfrica, redondeadas y con una textura de roca entonada hacia el granito
rosado. Con fotos propias de las rocas de la zona se podría ajustar el color, las vetas y los líquenes.

## Cómo regenerarlos

Bajá a una carpeta los mapas de 2k, con el nombre con el que se descargan:

- De las texturas `pine_bark`, `bark_bluegum`, `palm_tree_bark`, `forrest_ground_03`, `forrest_sand_01` y `rock_04`:
  `<id>_diff_2k.jpg`, `<id>_nor_gl_2k.jpg` y `<id>_arm_2k.jpg`, de
  `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/<id>/`.
- De los modelos, solo el color y el recorte de las hojas (`_diff_2k.jpg` y `_alpha_2k.jpg`), de
  `https://dl.polyhaven.org/file/ph-assets/Models/jpg/2k/<modelo>/`: `pine_tree_01_twig_*`, `shrub_04_*`, `shrub_03_*`,
  `island_tree_02_leaves_*`, `grass_medium_01_*` y `fern_02_*`.

```sh
python3 -I tools/paisaje/construir.py /tmp/paisaje_2k public/paisaje
python3 -I tools/paisaje/nativo.py public/paisaje         # usa follaje-arbusto.webp, que arma el anterior
python3 -I tools/paisaje/construir.py /tmp/paisaje_2k public/paisaje granito   # solo un suelo o una corteza
python3 -I tools/paisaje/pastos_finos.py public/paisaje   # no usa fotos; arma también la cortadera
python3 tools/paisaje/rocas.py /tmp/rocas_1k /tmp/rocas   # con bpy; deja rocas.bin (a public/paisaje) y rocas.json (a src/config)
python3 -I tools/paisaje/nubes.py kloofendal_48d_partly_cloudy_puresky_4k.hdr public/paisaje
```

El cielo se baja de `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/`. Las piedras, en glTF de 1k, una carpeta por modelo
(`<modelo>/<modelo>.gltf` con su `.bin` y sus texturas), desde la página de cada una.

`rocas.json` guarda además las curvas de nivel de cada piedra: con eso, al caminar, se sube por las tendidas y se choca con las
empinadas (`src/lib/rocas.ts`). Si se cambia una piedra hay que copiar los dos archivos juntos.

Cada atlas tiene 2 × 2 variantes de 512 px, y cada archivo, una copia de 512 px para celulares y equipos modestos
(`-512`). Los puntos donde cada variante se apoya sobre la rama o el suelo están al principio de `construir.py` y se repiten
en `src/components/configurator/landscape/atlas.ts`: si se cambian en uno, hay que cambiarlos en el otro.

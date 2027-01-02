# Recursos del paisaje del visor 3D

Estos scripts arman los recursos de los paisajes que rodean a la casa en el diseñador 3D (`public/paisaje/`): cortezas, suelos y
piedra escaneados, los atlas de follaje con hojas recortadas de fotos, los pastos, las rocas, las texturas del pueblo y las nubes. No
forman parte del build de la web: solo hacen falta para cambiar o regenerar esos archivos.

Hay cinco paisajes, todos en 3D y para recorrer: un claro entre lomas, pradera, costa, una ensenada de granito con su pueblo (Punta
del Diablo) y monte. Su relieve y su vegetación están en `src/lib/landscape.ts`, `src/lib/biomas.ts` y `src/lib/punta.ts`; sus
nombres y colores, en `src/config/escenarios.ts`. Son **ilustrativos**: no representan el terreno, la ubicación ni una obra de SCH, y el visor lo aclara en
el panel del entorno.

Qué se tomó de Punta del Diablo y qué es inventado está más abajo, en «El entorno Punta del Diablo».

Requisitos: Python 3, `numpy` y `pillow` (`nubes.py` y `pueblo.py`, además, `scipy`; `rocas.py`, `bpy` y `opencv-python-headless`).

## Origen y licencia

Todas las fotos salen de [Poly Haven](https://polyhaven.com) (y una, el revoque del pueblo, de [ambientCG](https://ambientcg.com)), con licencia [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)
(dominio público: se puede usar, modificar y publicar sin pedir permiso ni citar, aunque acá se dejan los créditos). No se agregó
ninguna dependencia de npm. Los árboles se arman por código (`treeGeometry.ts` y `arbolesDeCosta.ts`, en `src/components/configurator/landscape/`) y de las fotos
solo se usan las texturas; de los modelos escaneados, solo la forma de tres piedras.

| Archivo en `public/paisaje/` | Recurso de Poly Haven | Autor | Qué se usa |
| --- | --- | --- | --- |
| `corteza-pino/` | [Pine Bark](https://polyhaven.com/a/pine_bark) | Dimitrios Savva | color, normal y AO/rugosidad |
| `corteza-eucalipto/` | [Bark Blue gum](https://polyhaven.com/a/bark_bluegum) | Dimitrios Savva | color, normal y AO/rugosidad |
| `corteza-palmera/` | [Palm Tree Bark](https://polyhaven.com/a/palm_tree_bark) | Dimitrios Savva, Rico Cilliers | color, normal y AO/rugosidad |
| `suelo-bosque/` | [Forest Ground 03](https://polyhaven.com/a/forrest_ground_03) | Rob Tuytel | color, normal y AO/rugosidad |
| `suelo-arena/` | [Forest Sand 01](https://polyhaven.com/a/forrest_sand_01) | Rob Tuytel | color, normal y AO/rugosidad |
| `suelo-balasto/` | [Red Dirt Mud 01](https://polyhaven.com/a/red_dirt_mud_01) | Rob Tuytel | color, normal y AO/rugosidad, para las calles de balasto de Punta del Diablo; el visor lo aclara y le dibuja las huellas |
| `granito/` | [Rock 04](https://polyhaven.com/a/rock_04) | Rob Tuytel | color, normal y AO/rugosidad, para las bochas y las lajas; el visor lo lleva hacia el gris pardo |
| `rocas.bin` y `src/config/rocas.json` | Namaqualand Boulder [03](https://polyhaven.com/a/namaqualand_boulder_03) y [05](https://polyhaven.com/a/namaqualand_boulder_05), y [Rock 07](https://polyhaven.com/a/rock_07) | Jenelle van Heerden, Dario Barresi | la forma de las bochas sueltas, con los filos gastados (`rocas.py`) |
| `follaje-pino` | [Pine Tree 01](https://polyhaven.com/a/pine_tree_01) | Rob Tuytel, Rico Cilliers | ramitas con acículas (twig) |
| `follaje-eucalipto` | [Shrub 04](https://polyhaven.com/a/shrub_04) | Rico Cilliers | hojas, armadas como ramitas colgantes y con el tono gris oliva del eucalipto |
| `follaje-arbusto` | [Island Tree 02](https://polyhaven.com/a/island_tree_02) y [Shrub 03](https://polyhaven.com/a/shrub_03) | Rob Tuytel, Rico Cilliers | hojas |
| `pastos` | [Grass Medium 01](https://polyhaven.com/a/grass_medium_01) y [Fern 02](https://polyhaven.com/a/fern_02) | Rob Tuytel, Rico Cilliers | matas de pasto (verdes y una seca, entonada) y helechos |
| `follaje-nativo` | el mismo `follaje-arbusto` | Rob Tuytel, Rico Cilliers | ramilletes de hoja chica para los árboles de monte (`nativo.py`) |
| `pastos-finos` | (ninguno) | | pastos altos de campo y de médano, dibujados hoja por hoja (`pastos_finos.py`) |
| `cortadera` | (ninguno) | | mata de cortadera con sus penachos, dibujada por el mismo script |
| `pueblo-color`, `pueblo-relieve` | [Reed Roof 04](https://polyhaven.com/a/reed_roof_04) (quincha) | Rob Tuytel | color y normal con rugosidad, sin las manchas grandes, para teñir cada casa por separado (`pueblo.py`) |
| | [Corrugated Iron 02](https://polyhaven.com/a/corrugated_iron_02) (chapa) | Jenelle van Heerden, Sergej Majboroda | lo mismo |
| | [Weathered Planks](https://polyhaven.com/a/weathered_planks) (tablas) | Dario Barresi, Dimitrios Savva | lo mismo |
| | [Red Brick 03](https://polyhaven.com/a/red_brick_03) (ladrillo, el de `public/textures/`) | Rob Tuytel | lo mismo |
| | [Plaster001](https://ambientcg.com/a/Plaster001) (revoque, el de `public/textures/`), de ambientCG | ambientCG | lo mismo |
| `follaje-acacia` | (ninguno) | | ramas de acacia y de eucalipto de los médanos, dibujadas hoja por hoja, con los filos iluminados (`matas_costa.py`) |
| `pastos-costa` | (ninguno) | | pasto dibujante, espartillo y césped ralo, dibujados por el mismo script |
| `nubes`, `nubes-2k` | [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal; retoque del cielo, Jarod Guest | solo las nubes, separadas del azul y sin color (`nubes.py`): el visor las tiñe según la hora |
| `hoja-palmera` | (ninguno) | | hoja pinnada del butiá, dibujada por el script |

El follaje del eucalipto no es una foto de eucalipto: son hojas reales de otro arbusto, alargadas en ramitas colgantes y
entonadas. Es la mejor aproximación con recursos de licencia clara; una foto recortada de hojas de eucalipto la mejoraría.

Las bochas sueltas tampoco son de Rocha: son tres piedras escaneadas en otros lugares (las dos de Namaqualand, en Sudáfrica), gastadas y
con una textura de roca entonada hacia el granito. Las lajas, los lomos y sus grietas, los mejillones, las casas, las barcas, los
guinches, los postes, los cercos, las yucas, los agaves y las olas se arman por código, sin ningún modelo ni foto. Con fotos propias de las rocas y las plantas de la zona se podría ajustar el
color, las vetas y los líquenes.

## El entorno Punta del Diablo

El entorno `punta` se armó mirando referencias del lugar, y es una **interpretación**: no es una réplica, no sigue ningún plano ni
ubica la casa en un punto real, y no usa fotos de Punta del Diablo ni como fondo ni como textura.

La primera versión se había guiado por fotos de 2005 a 2013. En diciembre de 2026 se comparó con fotos de 2024 a 2026 y se corrigió lo
que ya no coincidía: las calles, la mezcla de casas, el verde entre ellas, las barcas y las rocas del borde. En enero de 2027 se comparó
de nuevo, esta vez con las tomas del drone que se ven en la bienvenida de la web: 29 cuadros del video y tres fotos aéreas, puestos al
lado de ocho vistas del entorno. De ahí salieron el color del agua, el médano grande, la avenida, la explanada, el verde de la punta y el
tamaño del pueblo.

**Lo que se ve en las referencias y está en la escena**

- Una ensenada en medialuna, de casi un kilómetro entre dos puntas de roca, con playa ancha y el reparo de la punta de un lado
  (imágenes satelitales Sentinel-2 y mapas).
- Granito gris pardo en lajas anchas y chatas que bajan en escalones, con juntas largas, pasto en las grietas y charcos, y bochas
  sueltas en la rompiente (Goso; fotos; tomas del drone). La piedra queda contra el mar: atrás la punta es verde. En la línea del agua, una franja negra de mejillones y manchones chicos de algas verdes (fotos de enero de 2025).
- Médanos con pastos ralos, yucas al ras del suelo, varias en flor (fotos de febrero de 2026), y manchones de acacias, pinos y
  eucaliptos plantados (Alonso; ficha 12; fotos).
- Una ladera que sube unos 16 m en los primeros 150 m (modelo de elevación); en la escena, unos 14.
- Un médano grande y blanco en forma de U, abierto hacia el mar, con crestas filosas y lomos bajos adentro, pegado al pueblo (tomas del
  drone).
- Una sola avenida asfaltada que llega de tierra adentro, dobla al pie del médano y baja a la playa de las barcas, y una explanada donde se
  deja el auto para mirar el mar (tomas del drone).
- Calles de balasto rojizo, con huellas de autos, que forman manzanas y se hacen de arena al llegar a la playa. Postes de madera gris,
  con cables que bajan a las casas (vistas aéreas de julio de 2025; fotos de la calle de 2025 y 2026).
- Casas bajas, de no más de 7,5 m de alto (ordenanza de edificación), con la mezcla de techos que se contó a ojo en unas cien casas de
  esas vistas aéreas: 20 % de quincha, 34 % a dos aguas de chapa o teja, 17 % a un agua, 23 % planos y 6 % a cuatro aguas. Un tercio
  tiene dos plantas, la mitad es blanca o crema, y hay cabañas iguales en hilera. `src/lib/pueblo.test.ts` cuida que la mezcla no se
  corra más de ocho puntos.
- Matorrales tupidos entre las casas, y yucas, agaves y palmeras en los jardines (las mismas vistas aéreas; fotos de 2025 y 2026).
- Barcas de pesca sobre la arena, con la proa alta, la cabina atrás, una franja blanca en la borda y una rueda para las redes, y
  guinches de hierro oxidado que las suben. Las fotos que las muestran así **no tienen fecha**: el portal las subió en enero de 2026.
  Que las barcas siguen varadas en la arena lo cuenta una nota de noviembre de 2026.
- Agua azul oscura mar adentro y oliva donde las olas levantan arena, con dos o tres líneas de rompientes que se curvan en la bahía y
  espuma ancha contra la piedra (tomas del drone; fotos; satélite).
- El pueblo visto desde arriba: unas 440 casas apretadas, con matorral oscuro entre ellas y monte bajo hasta el horizonte (tomas del
  drone).

**Lo que es interpretación**

- Las distancias, acortadas para poder recorrerlo: la ensenada está a unos 0,42 de su largo y la punta, a la mitad.
- El lugar del lote, y cada casa, calle, barca, árbol y piedra: ninguna copia a una real. El trazado de las calles es inventado.
- El rumbo, el alto y el ritmo de las olas, que se calculan con la profundidad (`src/lib/olas.ts`) y no con datos medidos.
- Las especies: son plantas dibujadas con el porte y el color de las que se ven y nombran las fuentes, no un relevamiento.
- El recorrido de la avenida, y el lugar y el tamaño exactos del médano: están puestos para que la vista se parezca, no medidos.

**Fuentes** (solo para mirar y entender; ninguna imagen está en la web)

| Qué | Fecha | Para qué | Derechos |
| --- | --- | --- | --- |
| Video de portada de [Emebe Propiedades](https://emebepropiedades.com) (`/video/01-costa-desde-el-aire.mp4`) y sus tres fotos aéreas (`/hero/`) | sin fecha; bajados en enero de 2027 | agua, espuma, médano grande, avenida, punta y tamaño del pueblo | del dueño de SCH, según confirmó el 26 de diciembre de 2026; acá solo se miraron |
| Avisos de [Portal del Diablo](https://www.portaldeldiablo.com.uy), que ponen la fecha de cada foto: [Las Chiquituas](https://www.portaldeldiablo.com.uy/en/accomodation/villa/las-chiquituas), con nueve vistas aéreas | 23 y 24 de julio de 2025 | calles, techos, colores, verde | © del portal; solo se miraron |
| [Nao tem fim](https://www.portaldeldiablo.com.uy/en/accomodation/villa/nao-tem-fim) | 11 de diciembre de 2026 | la calle y las casas más nuevas | ídem |
| [Arenas del Mar](https://www.portaldeldiablo.com.uy/en/accomodation/villa/arenas-del-mar) | 31 de enero, 20 y 26 de octubre de 2026 | jardines, piedra en las fachadas | ídem |
| [El Tridente](https://www.portaldeldiablo.com.uy/en/accomodation/villa/el-tridente), [Casablanca](https://www.portaldeldiablo.com.uy/en/accomodation/villa/casablanca), [Arenas del Diablo](https://www.portaldeldiablo.com.uy/en/accomodation/villa/arenas-del-diablo) y [Botacana](https://www.portaldeldiablo.com.uy/en/accomodation/cabin/botacana) | de febrero de 2025 a noviembre de 2026 | casas, bajadas a la playa, noche | ídem |
| [La Vecindad](https://www.portaldeldiablo.com.uy/en/accomodation/villa/la-vecindad), [Finisterra](https://www.portaldeldiablo.com.uy/en/accomodation/villa/finisterra), [Il Porfiato](https://www.portaldeldiablo.com.uy/en/accomodation/house/il-porfiato) y [El Mirador](https://www.portaldeldiablo.com.uy/en/accomodation/villa/el-mirador) (sus vistas aéreas son de 2016 y no se usaron) | de diciembre de 2024 a diciembre de 2025 | casas y calles | ídem |
| Galería de la playa de los Pescadores, en el mismo portal | sin fecha; subida en enero de 2026 | barcas y guinches | ídem |
| [iNaturalist](https://www.inaturalist.org), datos abiertos: 2.099 fotos a menos de 4 km | de enero de 2024 a junio de 2026 | médanos, rocas y plantas | según cada foto |
| Fotos propias de SCH en el pueblo (`public/images/obras/`) | de 2015 a 2026 | terminaciones, pinos, arena y pasto | de SCH |
| [Una nota sobre la pesca artesanal](https://www.portaldeldiablo.com.uy/es/blogs/evento/entre-redes-festival-de-pesca-artesanal-en-punta-del-diablo) y dos sobre las calles: [Búsqueda](https://www.busqueda.com.uy/informacion/rocha-cruces-politicos-una-obra-acceso-punta-del-diablo-que-se-deterioro-menos-un-ano-n5405822) y [C5N](https://www.c5n.com/lifestyle/asi-es-punta-del-diablo-el-destino-uruguay-que-tiene-todo-tipo-recomendaciones-ir-2026-n225238) | de octubre de 2025 a noviembre de 2026 | que las barcas siguen en la arena y las calles son de tierra | texto |
| Imágenes Copernicus Sentinel-2, y elevación de [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) | 2025 y 2026 | la bahía y la ladera | datos abiertos |
| 115 fotos de Flickr y las de Wikimedia Commons, que llegan a 2019 | de 2005 a 2019 | la primera versión | Creative Commons |

De iNaturalist, las que más se miraron (`https://www.inaturalist.org/photos/` y el número): yucas en flor en el médano, 614963496 y
614963508 (leahmv, 10 de febrero de 2026, CC BY); mejillones y charcos, 463956301 y 463956462 (msilvera, enero de 2025, CC BY-NC);
granito, 600353137 (carancho, 18 de octubre de 2025, CC BY), 572139504 (sofia74008, 25 de septiembre de 2025, CC BY-NC) y 451686182
(vanesssa_v, 17 de noviembre de 2024, CC0); playa, 478090433 (melinacuello, 18 de marzo de 2025, CC BY-NC); y cortaderas, 478607635
(blairchr, 22 de marzo de 2025, CC BY-NC).

Textos: [Ordenanza de edificación de Punta del Diablo](https://sig.rocha.gub.uy/opendata/ordenanza/ORDENANZA_DE_EDIFICACION_PtadelDiablo.pdf), Intendencia de Rocha;
[Flora y vegetación de la costa platense y atlántica uruguaya](https://vidasilvestre.org.uy/wp-content/uploads/2012/09/07_Flora-y-vegetacio%CC%81n-de-la-costa-platense-y-atla%CC%81ntica-uruguaya-Alonso.pdf), Alonso; [Geología de la costa uruguaya](https://vidasilvestre.org.uy/wp-content/uploads/2012/09/02_Geologi%CC%81a-de-la-costa-uruguaya-y-sus-recursos-minerales-asociados-Goso.pdf), Goso;
[Vegetación costera, ficha 12](https://www.gub.uy/ministerio-ambiente/sites/ministerio-ambiente/files/documentos/publicaciones/ficha%2012%20-%20VEGETACION%20COSTERA.pdf) y [Punta del Diablo, 2022](https://www.gub.uy/ministerio-ambiente/sites/ministerio-ambiente/files/documentos/publicaciones/2022%2007%2012%20-%20Puntal%20del%20Diablo.pdf), Ministerio de Ambiente.

El relieve está en `src/lib/punta.ts` y `litoral.ts`; las grietas del granito, en `granito.ts`; las calles, las casas y las barcas, en
`calles.ts` y `pueblo.ts`; las olas, en `olas.ts`; y sus mallas y materiales, en `src/components/configurator/landscape/`
(`puebloGeometria.ts`, `autosGeometria.ts`, `horizonte.ts`, `barcasGeometria.ts`, `jardinGeometria.ts` y `puebloHilos.ts`).

## Cómo regenerarlos

Bajá a una carpeta los mapas de 2k, con el nombre con el que se descargan:

- De las texturas `pine_bark`, `bark_bluegum`, `palm_tree_bark`, `forrest_ground_03`, `forrest_sand_01`,
  `red_dirt_mud_01` y `rock_04`:
  `<id>_diff_2k.jpg`, `<id>_nor_gl_2k.jpg` y `<id>_arm_2k.jpg`, de
  `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/<id>/`.
- De los modelos, solo el color y el recorte de las hojas (`_diff_2k.jpg` y `_alpha_2k.jpg`), de
  `https://dl.polyhaven.org/file/ph-assets/Models/jpg/2k/<modelo>/`: `pine_tree_01_twig_*`, `shrub_04_*`, `shrub_03_*`,
  `island_tree_02_leaves_*`, `grass_medium_01_*` y `fern_02_*`.
- Para el pueblo, los mapas de 2k de `reed_roof_04`, `corrugated_iron_02` y `weathered_planks`, igual que las demás texturas.

```sh
python3 -I tools/paisaje/construir.py /tmp/paisaje_2k public/paisaje
python3 -I tools/paisaje/nativo.py public/paisaje         # usa follaje-arbusto.webp, que arma el anterior
python3 -I tools/paisaje/construir.py /tmp/paisaje_2k public/paisaje granito   # solo un suelo o una corteza
python3 -I tools/paisaje/pastos_finos.py public/paisaje   # no usa fotos; arma también la cortadera
python3 -I tools/paisaje/matas_costa.py public/paisaje    # tampoco usa fotos; plantas de los médanos de Punta del Diablo
python3 -I tools/paisaje/pueblo.py /tmp/pueblo_2k public  # usa además el revoque y el ladrillo de public/textures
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

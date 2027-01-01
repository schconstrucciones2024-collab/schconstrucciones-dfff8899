# Generador de texturas del visor 3D

Genera los mapas PBR que usa el visor 3D (`public/textures/<material>/`). No forma parte del build de la web: solo hace falta si querés cambiar o regenerar una textura.

Cada material tiene `albedo` (color sRGB), `normal` (relieve, convención OpenGL) y `orm` (R = oclusión, G = rugosidad, B = metal, sin usar), en WebP de 1024 px y de 512 px (celulares); las de tablas enteras miden el doble de largo (2048 × 1024 px y 1024 × 512 px). Una repetición mide 1 m salvo las que figuran en `MATERIAL_TILE_M` y `MATERIAL_TABLAS` (`src/config/materials.ts`), y todas se repiten sin costuras.

Requisitos: Python 3, `numpy`, `scipy`, `pillow`.

## Texturas escaneadas (fotos reales)

Casi todos los materiales salen de fotos escaneadas de materiales reales de [Poly Haven](https://polyhaven.com) y [ambientCG](https://ambientcg.com), las dos con licencia [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (dominio público: se pueden usar sin pedir permiso ni citar, aunque acá se dejan los créditos). Son materiales genéricos: no son fotos de materiales ni de obras de SCH.

`escaneadas.py` las adapta al visor:

- **Escala real:** la muestra mide lo que dice `MATERIAL_TILE_M` y las maderas tienen la misma cantidad de tablas por muestra que `MATERIAL_BOARDS`. Revoques, hormigón y membrana usan la foto entera, a su tamaño: cuanto más grande la muestra, menos se nota que se repite.
- **Tablas a tamaño real:** machimbre, lambriz, piso y siding usan tiras de las tablas de la foto con el ancho de la terminación y todo su largo (1,89 o 2,08 m), sin estirarlas. La junta no va en la imagen: el visor la calcula en cada píxel con sus medidas (bisel y luz entre tablas, o el solape del siding con la sombra que da a esa hora; `JUNTA_GLSL` en `src/components/configurator/pbr.ts`). Por eso la ficha de materiales usa `ficha.webp`, que sí las trae.
- **Sin costuras:** donde la muestra no coincide con el tamaño de la foto, el borde se funde con la continuación de la foto, conservando el contraste.
- **Color y rugosidad:** el color medio y la rugosidad media son los de la terminación, con las variaciones de la foto.
- **Sin repetición a la vista:** de eso se ocupa el visor. Cada tabla, placa o baldosa toma otra parte de la muestra, girada y con su tono, y los revoques, hormigones y suelos leen la muestra desde puntos distintos que se funden (`REPARTO` en `src/components/configurator/pbr.ts`).

| Material | Foto | Autor |
| --- | --- | --- |
| pasto | [Leafy Grass](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni |
| arena | [Sand 03](https://polyhaven.com/a/sand_03) | Charlotte Baglioni |
| hormigon | [Concrete042A](https://ambientcg.com/a/Concrete042A) | ambientCG |
| hormigonLiso (losa y mesada del parrillero) | [White Plaster 02](https://polyhaven.com/a/white_plaster_02) | Rob Tuytel |
| revoque | [Plaster001](https://ambientcg.com/a/Plaster001) | ambientCG |
| revoqueFino | [White Stucco](https://polyhaven.com/a/white_stucco) | Amal Kumar |
| drywall | [PaintedPlaster017](https://ambientcg.com/a/PaintedPlaster017) | ambientCG |
| membrana | [Concrete034](https://ambientcg.com/a/Concrete034) | ambientCG |
| mesada | [Marble021](https://ambientcg.com/a/Marble021) | ambientCG |
| osb | [Oriented Strand Board](https://polyhaven.com/a/oriented_strand_board) | Dimitrios Savva |
| ladrilloComun | [Red Brick 03](https://polyhaven.com/a/red_brick_03) | Rob Tuytel |
| ladrilloHueco | [Clay Plaster](https://polyhaven.com/a/clay_plaster) | Amal Kumar |
| sidingModerno (fibrocemento: de la foto solo se usa el relieve de la veta, sin los nudos; el color es una pintura pareja) | [Hinoki Planks](https://polyhaven.com/a/hinoki_planks) | Charlotte Baglioni |
| sidingRustico, sidingAllwood | [WoodSiding009](https://ambientcg.com/a/WoodSiding009) | ambientCG |
| pisoPino | [Laminate Floor 03](https://polyhaven.com/a/laminate_floor_03) | Dario Barresi, Charlotte Baglioni |
| machimbre, lambriz | [Hinoki Planks](https://polyhaven.com/a/hinoki_planks) | Charlotte Baglioni |
| tablaPino (deck, vigas, escaleras y muebles), maderaEstructural, chaponPino | [Wood Floor Worn](https://polyhaven.com/a/wood_floor_worn) | Dimitrios Savva |
| rollizo (pilotes redondos), maderaPilote | [Rough Wood](https://polyhaven.com/a/rough_wood) | Rob Tuytel |
| chaponEucalipto | [Okoume Veneer](https://polyhaven.com/a/okoume_veneer) | Jenelle van Heerden |
| chapones (fenólico de eucalipto cepillado, Rústica) | [Okoume Veneer](https://polyhaven.com/a/okoume_veneer) y [Cherry Veneer](https://polyhaven.com/a/cherry_veneer) | Jenelle van Heerden |
| chapa, chapaGalvanizada (techo, canaletas, metales) | [Metal055A](https://ambientcg.com/a/Metal055A) | ambientCG |

Para regenerarlas, bajá de cada foto de Poly Haven los mapas de 2k a una carpeta, con estos nombres: `<foto>_diff.jpg` (Diffuse), `<foto>_nor.png` (Normal, versión GL) y `<foto>_arm.jpg` (AO/Rough/Metal). Por ejemplo, para `leafy_grass`: `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/leafy_grass/leafy_grass_diff_2k.jpg`, `.../png/2k/leafy_grass/leafy_grass_nor_gl_2k.png` y `.../jpg/2k/leafy_grass/leafy_grass_arm_2k.jpg`. De las de ambientCG, el contenido de `<id>_2K-JPG.zip` tal cual.

```sh
cd tools/texturas
python3 -I escaneadas.py /tmp/fotos_2k /tmp/texturas_png            # todas; o: ... /tmp/texturas_png pisoPino osb
python3 -I export_webp.py /tmp/texturas_png ../../public/textures   # exporta solo los materiales de esa carpeta
```

Los parámetros (foto, tamaño real, tablas, color, rugosidad y cuánto se suavizan las manchas grandes) están en `SPECS`, al principio de `escaneadas.py`.

Si cambiás un material que también aparece en «Sistemas constructivos» o en la ficha de materiales, rehacé las muestras chicas (`muestra.webp`) y las fichas de tablas (`ficha.webp`), que salen de las mismas texturas:

```sh
python3 tools/texturas/muestras.py
```

### Cerámicas y porcelanato

`ceramicas.py` arma las baldosas con la medida exacta del catálogo, su junta y su canto redondeado; la superficie de cada una es un recorte distinto de una foto de ambientCG (CC0): `Marble021` (porcelanato), `Concrete034` (cerámico y cerámico antideslizante) y `Plaster001` (cerámica de baño).

```sh
python3 -I tools/texturas/ceramicas.py /tmp/ambientcg_2k /tmp/texturas_png
python3 -I tools/texturas/export_webp.py /tmp/texturas_png public/textures
```

### Parrillero

El parrillero se construye ladrillo por ladrillo (`src/config/parrilleroAparejo.ts`): la junta es geometría y cada ladrillo toma la cara de un ladrillo real distinto.

| Atlas | Foto | Autor | Script |
| --- | --- | --- | --- |
| ladrilloVisto | [Large Red Bricks](https://polyhaven.com/a/large_red_bricks) | Rob Tuytel | `ladrillos.py` |
| refractario | [Concrete Floor](https://polyhaven.com/a/concrete_floor), llevada al color del refractario | eye-candy.xyz | `ladrillos.py` |
| lena (leña ilustrativa) | [TreeEnd003](https://ambientcg.com/a/TreeEnd003), [TreeEnd005](https://ambientcg.com/a/TreeEnd005) y [Bark Blue gum](https://polyhaven.com/a/bark_bluegum) | ambientCG y Dimitrios Savva | `lena.py` |

El uso de cada script está en su encabezado.

### Fenólico de eucalipto cepillado (Rústica)

Las paredes y el cielorraso interiores de la Rústica (`chapones`) salen de `fenolico.py`, no de `escaneadas.py`: la muestra mide
2,44 × 2,44 m y trae dos placas de 1,22 × 2,44 m, verticales, armadas con dos chapas de madera debobinada reales escaneadas (okoumé
y cerezo, de dibujo parecido al del eucalipto) llevadas al color del eucalipto, con la veta en relieve y las rayas del cepillo,
acabado satinado y juntas de 3 mm. El color y la normal van en 2048 px (1024 px en celulares) y el ORM en 1024 px (512 px).
El visor cambia el orden, el giro y el tono de cada placa (`REPARTO` en `src/components/configurator/pbr.ts`).

```sh
python3 -I tools/texturas/fenolico.py /tmp/chapas_2k public/textures/chapones
```

En `/tmp/chapas_2k` van `okoume_veneer_diff_2k.jpg`, `okoume_veneer_disp_2k.jpg`, `cherry_veneer_diff_2k.jpg` y
`cherry_veneer_disp_2k.jpg`, de `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/<chapa>/`.

## Texturas procedurales

Solo la lana de vidrio (`lanaVidrio`, en «Sistemas constructivos») se calcula y no es una foto. `gen_all.py` también conserva la versión calculada de los demás materiales, que ya no se usa.

```sh
cd tools/texturas
export TEX_OUT=/tmp/texturas_png        # carpeta de trabajo (PNG sin pérdida)
python3 gen_all.py                      # los que siguen siendo calculados; o: python3 gen_all.py drywall chapa
export TEX_PREV=/tmp/texturas_vista     # (opcional) vista previa iluminada
mkdir -p $TEX_PREV && python3 preview.py piso.png drywall chapa
python3 export_webp.py $TEX_OUT ../../public/textures
```

- Sin argumentos, `gen_all.py` no genera los materiales que salen de fotos (lista `ESCANEADAS`), para no pisarlos. Si se los nombra, genera su versión calculada.
- Los parámetros (colores base, ancho de tablas, nudos, grietas, rugosidad) están en `wood.py`, `others.py` y `wall.py`. Los colores base coinciden con `MATERIAL_BOARDS` de `src/config/materials.ts`.

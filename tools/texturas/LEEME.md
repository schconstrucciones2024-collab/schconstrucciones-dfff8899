# Generador de texturas del visor 3D

Genera los mapas PBR que usa el visor 3D (`public/textures/<material>/`). No forma parte del build de la web: solo hace falta si querés cambiar o regenerar una textura.

Cada material tiene `albedo` (color sRGB), `normal` (relieve, convención OpenGL) y `orm` (R = oclusión, G = rugosidad, B = metal, sin usar), en WebP de 1024 px y de 512 px (celulares). 1 repetición = 1 m (arena y pasto: 2 m, ver `MATERIAL_TILE_M`), y todas se repiten sin costuras.

Requisitos: Python 3, `numpy`, `scipy`, `pillow`.

## Texturas escaneadas (fotos reales)

Doce materiales salen de fotos escaneadas de materiales reales de [Poly Haven](https://polyhaven.com), con licencia [CC0](https://creativecommons.org/publicdomain/zero/1.0/) (dominio público: se pueden usar sin pedir permiso ni citar, aunque acá se dejan los créditos). `escaneadas.py` las adapta al visor:

- **Escala real:** la muestra mide lo mismo que antes y las maderas tienen la misma cantidad de tablas por muestra que `MATERIAL_BOARDS` (`src/config/materials.ts`), cortadas justo en las juntas.
- **Sin costuras:** donde la muestra no coincide con el tamaño de la foto, el borde se funde con la continuación de la foto, conservando el contraste.
- **Color y rugosidad:** el color medio y la rugosidad media son los de la terminación (los mismos de siempre), con las variaciones de la foto.

| Material | Foto de Poly Haven | Autor |
| --- | --- | --- |
| pasto | [Leafy Grass](https://polyhaven.com/a/leafy_grass) | Charlotte Baglioni |
| arena | [Sand 03](https://polyhaven.com/a/sand_03) | Charlotte Baglioni |
| hormigon | [Plaster Grey 04](https://polyhaven.com/a/plaster_grey_04) | Rob Tuytel |
| revoque | [White Stucco 02](https://polyhaven.com/a/white_stucco_02) | Dimitrios Savva |
| revoqueFino | [White Stucco](https://polyhaven.com/a/white_stucco) | Amal Kumar |
| osb | [Oriented Strand Board](https://polyhaven.com/a/oriented_strand_board) | Dimitrios Savva |
| ladrilloComun | [Red Brick 03](https://polyhaven.com/a/red_brick_03) | Rob Tuytel |
| sidingModerno | [White Planks Clean](https://polyhaven.com/a/white_planks_clean) | Rob Tuytel |
| pisoPino | [Laminate Floor 03](https://polyhaven.com/a/laminate_floor_03) | Dario Barresi, Charlotte Baglioni |
| machimbre, lambriz | [Hinoki Planks](https://polyhaven.com/a/hinoki_planks) | Charlotte Baglioni |
| chapones (fenólico de eucalipto cepillado, Rústica) | [Okoume Veneer](https://polyhaven.com/a/okoume_veneer) y [Cherry Veneer](https://polyhaven.com/a/cherry_veneer) | Jenelle van Heerden |

Para regenerarlas, bajá de cada foto los mapas de 2k a una carpeta, con estos nombres: `<foto>_diff.jpg` (Diffuse), `<foto>_nor.png` (Normal, versión GL) y `<foto>_arm.jpg` (AO/Rough/Metal). Por ejemplo, para `leafy_grass`: `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/leafy_grass/leafy_grass_diff_2k.jpg`, `.../png/2k/leafy_grass/leafy_grass_nor_gl_2k.png` y `.../jpg/2k/leafy_grass/leafy_grass_arm_2k.jpg`.

```sh
cd tools/texturas
python3 -I escaneadas.py /tmp/fotos_2k /tmp/texturas_png            # las 12; o: ... /tmp/texturas_png pisoPino osb
python3 -I export_webp.py /tmp/texturas_png ../../public/textures   # exporta solo los materiales de esa carpeta
```

Los parámetros (foto, tamaño real, tablas, color, rugosidad y cuánto se suavizan las manchas grandes) están en `SPECS`, al principio de `escaneadas.py`.

### Fenólico de eucalipto cepillado (Rústica)

Las paredes y el cielorraso interiores de la Rústica (`chapones`) salen de `fenolico.py`, no de `escaneadas.py`: la muestra mide
2,44 × 2,44 m y trae dos placas de 1,22 × 2,44 m, verticales, armadas con dos chapas de madera debobinada reales escaneadas (okoumé
y cerezo, de dibujo parecido al del eucalipto) llevadas al color del eucalipto, con la veta en relieve y las rayas del cepillo,
acabado satinado y juntas de 3 mm. El color y la normal van en 2048 px (1024 px en celulares) y el ORM en 1024 px (512 px).
El visor cambia el orden, el giro y el tono de cada placa (`PANELED` en `src/components/configurator/pbr.ts`).

```sh
python3 -I tools/texturas/fenolico.py /tmp/chapas_2k public/textures/chapones
```

En `/tmp/chapas_2k` van `okoume_veneer_diff_2k.jpg`, `okoume_veneer_disp_2k.jpg`, `cherry_veneer_diff_2k.jpg` y
`cherry_veneer_disp_2k.jpg`, de `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/<chapa>/`.

## Texturas procedurales

Los demás materiales (cerámicas, drywall, chapa, membrana, mesada, maderas estructurales, ladrillo hueco, lana de vidrio y siding rústico y allwood) se calculan, no son fotos.

```sh
cd tools/texturas
export TEX_OUT=/tmp/texturas_png        # carpeta de trabajo (PNG sin pérdida)
python3 gen_all.py                      # los procedurales; o: python3 gen_all.py drywall chapa
export TEX_PREV=/tmp/texturas_vista     # (opcional) vista previa iluminada
mkdir -p $TEX_PREV && python3 preview.py piso.png drywall chapa
python3 export_webp.py $TEX_OUT ../../public/textures
```

- Sin argumentos, `gen_all.py` no genera los doce materiales escaneados (lista `ESCANEADAS`), para no pisarlos. Si se los nombra, genera su versión procedural.
- Los parámetros (colores base, ancho de tablas, nudos, grietas, rugosidad) están en `wood.py` (maderas y siding), `others.py` (hormigón, drywall, chapa, mesada, arena, pasto) y `wall.py` (OSB, lana de vidrio, membrana, ladrillo común y hueco, revoque y revoque fino, usados por la sección de sistemas constructivos). Los colores base coinciden con `MATERIAL_BOARDS` de `src/config/materials.ts`.

## Escenarios fotográficos

Los fondos 360° del visor (pradera, costa y monte) se preparan con `tools/escenarios/procesar.py` a partir de fotos HDRI de Poly Haven (CC0): [Meadow 2](https://polyhaven.com/a/meadow_2) (Sergej Majboroda), [Spiaggia di Mondello](https://polyhaven.com/a/spiaggia_di_mondello) (Andreas Mischok) y [J&E Gray 02](https://polyhaven.com/a/je_gray_02) (Greg Zaal). Hacen falta las versiones `<foto>_1k.hdr` y `<foto>_4k.hdr`; el uso está al principio de `procesar.py`, y los valores que calcula van a `src/config/escenarios.ts`.

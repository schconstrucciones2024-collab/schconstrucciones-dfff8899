# Portada e ilustraciones de los servicios

Acá se dibujan, con Blender, la casa que se construye al bajar en la portada y las tres ilustraciones de las páginas de servicios.
**Ninguna es una obra de SCH ni un plano**: son modelos para explicar cómo se construye, y el sitio lo aclara al lado de cada imagen.

| Archivo | Qué hace |
| --- | --- |
| `casa.py` | La casa de madera, pieza por pieza, y cuáles están puestas en cada momento de la obra (de 0 a 1). Solo cuentas, sin Blender. |
| `escena.py` | Materiales, terreno, pinos, pastos, mar, luz del día y cámara. |
| `render.py` | Los cuadros de la portada: la obra sobre fondo transparente y, aparte, el cielo. |
| `convertir.py` | Pasa esos cuadros a `public/portada/*.webp` y anota la lista en `src/config/portada.json`. |
| `servicios.py` | Las ilustraciones de `/woodframe`, `/construccion-tradicional` y `/mobiliario`. |
| `parrillero.ts` | Exporta el parrillero del diseñador 3D, ladrillo por ladrillo, para sumarlo a la escena. |
| `recursos.py` | Baja los cielos, texturas y modelos de Poly Haven. |

## Rehacerlas

```sh
python3 -m venv v && v/bin/pip install bpy pillow            # Blender como módulo de Python (se usó la 5.3.1)
python3 tools/portada/recursos.py /ruta/recursos             # unos 760 MB
bun tools/portada/parrillero.ts > /ruta/parrillero.json
export RECURSOS=/ruta/recursos PARRILLERO=/ruta/parrillero.json

# Portada: cuadros acostados (1920 × 1080) y parados (864 × 1728), 16 muestras y menos pasto. Primero el cielo y después la obra.
P="0 0.03 0.06 0.09 0.12 0.15 0.185 0.215 0.25 0.28 0.31 0.34 0.37 0.40 0.435 0.47 0.5 0.53 0.56 0.59 0.62 0.65 0.68 0.71 0.74 0.80 0.87 0.93 1"
AMBIENTE=0 SOLOCIELO=1 v/bin/python tools/portada/render.py cuadros ancho 1920 1080 1 $P
PASTO=0.7 CIELO=0      v/bin/python tools/portada/render.py cuadros ancho 1920 1080 16 $P
#   … lo mismo con: alto 864 1728
python3 tools/portada/convertir.py cuadros

# Servicios
v/bin/python tools/portada/servicios.py woodframe.png   woodframe   1920 1080 96
v/bin/python tools/portada/servicios.py tradicional.png tradicional 1920 1080 96
v/bin/python tools/portada/servicios.py mobiliario.png  mobiliario  1680 1260 110
```

Las de servicios van a `public/images/servicios/<servicio>.webp` (1600 px de ancho) y `<servicio>-800.webp`. La de mobiliario lleva un 18 %
menos de saturación, para que la madera no quede naranja al lado de las fotos.

Si dos piezas quedan con una cara en el mismo plano, Blender las pinta de negro: hay que separarlas unos milímetros.

Si cambia el encuadre, hay que corregir en `src/components/portada/portada.css` dónde apoyan las letras (`--linea`) y dónde terminan los
pilotes (`--piso`), en partes del alto de la imagen, para los cuadros acostados y para los parados.

## Recursos y licencias

La casa, los muebles, el parrillero y el terreno están modelados acá. Las maderas, placas, ladrillos, chapa y revoques son las texturas del
diseñador 3D (`tools/texturas/LEEME.md`). Lo demás es de [Poly Haven](https://polyhaven.com), con licencia
[CC0](https://polyhaven.com/license): se puede usar sin pedir permiso ni citar, igual se anota de quién es.

| Recurso | Qué es | Autor |
| --- | --- | --- |
| `qwantani_sunrise_puresky`, `…_late_afternoon_…`, `…_sunset_…`, `…_dusk_2_…` | Cielos | Greg Zaal y Jarod Guest |
| `qwantani_morning_puresky` | Cielo | Jarod Guest |
| `coast_sand_01` | Arena, de lejos | Rob Tuytel |
| `sand_03` | Arena, de cerca | Charlotte Baglioni |
| `grass_medium_01` | Pastos | Rob Tuytel y Rico Cilliers |
| `pine_tree_01` | Pinos | Rob Tuytel y Rico Cilliers |
| `Sofa_01` | Sillón | Kirill Sannikov |
| `WoodenTable_01` | Mesa ratona | Ethan Place |
| `dining_chair_02`, `outdoor_table_chair_set_01` | Sillas y juego del deck | James Ray Cock |
| `potted_plant_01` | Planta | Rico Cilliers |
| `ceramic_vase_01`, `ceramic_vase_02` | Jarrones | James Ray Cock |
| `wooden_bowl_01` | Bol | Oliver Harries |

Los cielos son fotos hechas en Sudáfrica y los pinos no son una especie identificada de la costa uruguaya: dan el clima, no documentan el lugar.

# Portada e ilustraciones de los servicios

Acá se dibujan, con Blender, la casa que se construye al bajar en la portada y las tres ilustraciones de las páginas de servicios.
**Ninguna es una obra de SCH ni un plano**: son modelos para explicar cómo se construye, y el sitio lo aclara al lado de cada imagen.

| Archivo | Qué hace |
| --- | --- |
| `casa.py` | La casa de madera, pieza por pieza, y cuáles están puestas en cada momento de la obra (de 0 a 1). Solo cuentas, sin Blender. |
| `cielos.cjs` | Saca del diseñador 3D el cielo de cada hora: la misma atmósfera y las mismas nubes con volumen. |
| `cielo.json` | A qué hora va cada momento de la obra, desde dónde da el sol, el viento y cuánto cubren las nubes. |
| `cielo-servicios.json` | Lo mismo para cada ilustración de los servicios: una sola hora, y la parte del cielo que mira esa cámara. |
| `escena.py` | Materiales, médanos, arena, granito, pinos, pastos, mar con rompientes, luz del día y cámara. |
| `render.py` | Los cuadros de la portada: la obra sobre fondo transparente y, aparte, el cielo. Del primero y del último saca también los árboles del fondo por separado, para que las letras vayan entre el monte y la casa. |
| `convertir.py` | Pasa esos cuadros a `public/portada` (AVIF, y WebP de respaldo) y anota la lista en `src/config/portada.json`. |
| `servicios.py` | Las ilustraciones de `/woodframe`, `/construccion-tradicional` y `/mobiliario`. |
| `parrillero.ts` | Exporta el parrillero del diseñador 3D, ladrillo por ladrillo, para sumarlo a la escena. |
| `recursos.py` | Baja las texturas y los modelos de Poly Haven. |

## Rehacerlas

```sh
python3 -m venv v && v/bin/pip install bpy pillow            # Blender como módulo de Python (se usó la 5.3.1)
python3 tools/portada/recursos.py /ruta/recursos             # unos 800 MB
bun tools/portada/parrillero.ts > /ruta/parrillero.json
export RECURSOS=/ruta/recursos PARRILLERO=/ruta/parrillero.json

# El cielo: con el servidor de desarrollo andando, deja las horas en /ruta/recursos/cielo
node tools/portada/cielos.cjs /ruta/recursos/cielo 8080 tools/portada/cielo.json

# Portada: 37 cuadros acostados (1920 × 1080) y 31 parados (864 × 1728), con 10 muestras. Cada uno deja la obra recortada y el cielo.
ANCHO=$(python3 -c "print(*[round(i/36, 5) for i in range(37)])")
ALTO=$(python3 -c "print(*[round(i/30, 5) for i in range(31)])")
export PASTO=0.7                                             # cuánto pasto va; con más, cada cuadro tarda bastante más
v/bin/python tools/portada/render.py cuadros ancho 1920 1080 10 $ANCHO
v/bin/python tools/portada/render.py cuadros alto 864 1728 10 $ALTO
v/bin/python tools/portada/convertir.py cuadros

# Servicios: cada una con su cielo
for s in woodframe tradicional mobiliario; do
  node tools/portada/cielos.cjs /ruta/recursos/cielo/$s 8080 tools/portada/cielo-servicios.json#$s 2000
done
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
| `coast_sand_01` | Arena, de lejos | Rob Tuytel |
| `sand_03` | Arena, de cerca | Charlotte Baglioni |
| `grass_medium_01` | Pastos | Rob Tuytel y Rico Cilliers |
| `pine_tree_01` | Pinos | Rob Tuytel y Rico Cilliers |
| `searsia_lucida` | Matas | James Ray Cock y Jenelle van Heerden |
| `namaqualand_boulder_02` | Piedras | Greg Zaal y Rico Cilliers |
| `namaqualand_boulder_03`, `namaqualand_boulder_05` | Piedras | Jenelle van Heerden y Dario Barresi |
| `Sofa_01` | Sillón | Kirill Sannikov |
| `WoodenTable_01` | Mesa ratona | Ethan Place |
| `dining_chair_02`, `outdoor_table_chair_set_01` | Sillas y juego del deck | James Ray Cock |
| `potted_plant_01` | Planta | Rico Cilliers |
| `ceramic_vase_01`, `ceramic_vase_02` | Jarrones | James Ray Cock |
| `wooden_bowl_01` | Bol | Oliver Harries |

El cielo y las nubes no son una foto: se calculan con el mismo código que el diseñador 3D. Las piedras y las matas son de Sudáfrica y los pinos no
son una especie identificada de la costa uruguaya: dan el clima, no documentan el lugar.

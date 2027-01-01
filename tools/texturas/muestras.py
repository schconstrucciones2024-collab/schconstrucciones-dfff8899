"""
Muestras chicas de los materiales de las paredes, para la lista de capas de "Sistemas constructivos".

  python3 tools/texturas/muestras.py

Lee public/textures/<material>/albedo-512.webp y deja muestra.webp (112 px) al lado. No agrega recursos: salen de las mismas texturas.

Los mapas de tablas (TABLAS) no traen las juntas, que en el visor son relieve. Para la ficha de materiales se arma ficha.webp: 1 m de pared o de
piso con cada tabla en otro lugar de la foto y su junta dibujada. Las medidas son las de MATERIAL_BOARDS y MATERIAL_TABLAS (src/config/materials.ts).
"""
import os
import random

import numpy as np
from PIL import Image

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TEXTURAS = os.path.join(RAIZ, "public", "textures")
# Parte de la textura que se ve en la muestra: con las piezas grandes (ladrillos, tablas) hace falta más para reconocerlas.
PARTE = {"ladrilloHueco": 0.8, "ladrilloComun": 0.8, "sidingModerno": 0.6, "sidingAllwood": 0.6, "chapa": 0.6, "machimbre": 0.7}

# tablas de la imagen, ancho de cada una (m), largo de la imagen (m), si van verticales y sombra de la junta: (ancho en m, cuánto oscurece)
TABLAS = {
    "machimbre": (13, 0.1, 1.89, True, [(0.0016, 0.35), (0.010, 0.82)]),
    "lambriz": (14, 1 / 14, 1.89, False, [(0.0016, 0.35), (0.010, 0.82)]),
    "pisoPino": (11, 0.125, 2.08, False, [(0.0012, 0.45), (0.003, 0.85)]),
    "sidingModerno": (7, 1 / 7, 1.89, False, [(0.006, 0.5), (0.022, 0.86)]),
}


def ficha(material, px=256, fino=4):
    filas, ancho, largo, vertical, sombras = TABLAS[material]
    img = np.asarray(Image.open(os.path.join(TEXTURAS, material, "albedo.webp")).convert("RGB"), dtype=np.float32)
    if vertical:
        img = np.rot90(img, 1)
    azar, n = random.Random(7), px * fino
    out = np.zeros((n, n, 3), np.float32)
    for y in range(n):
        m = (y + 0.5) / n
        tabla = int(m / ancho)
        azar.seed(tabla * 31 + 7)
        fila, corre, tono = azar.randrange(filas), azar.random(), 1 + 0.07 * (azar.random() - 0.5)
        f = m / ancho - tabla
        linea = img[int((fila + f) / filas * img.shape[0])]
        x = ((np.arange(n) + 0.5) / n / largo + corre) % 1 * img.shape[1]
        out[y] = linea[x.astype(int)] * tono
        for a, oscurece in sombras:
            # la solapa del siding da sombra hacia abajo; en las otras la junta es pareja
            cerca = f * ancho if material == "sidingModerno" else min(f, 1 - f) * ancho * 2
            if cerca < a:
                out[y] *= oscurece
    if vertical:
        out = np.rot90(out, -1)
    im = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).resize((px, px), Image.LANCZOS)
    im.save(os.path.join(TEXTURAS, material, "ficha.webp"), "WEBP", quality=82, method=6)


for material in TABLAS:
    ficha(material)

for material in [
    "drywall", "chaponPino", "chaponEucalipto", "machimbre", "maderaEstructural", "lanaVidrio", "osb", "membrana", "sidingModerno",
    "sidingAllwood", "chapa", "ladrilloHueco", "ladrilloComun", "revoque", "revoqueFino", "hormigon",
]:
    img = Image.open(os.path.join(TEXTURAS, material, "ficha.webp" if material in TABLAS else "albedo-512.webp")).convert("RGB")
    lado = round(min(img.size) * PARTE.get(material, 0.45))
    destino = os.path.join(TEXTURAS, material, "muestra.webp")
    img.crop((0, 0, lado, lado)).resize((112, 112), Image.LANCZOS).save(destino, "WEBP", quality=78, method=6)
    print(material, os.path.getsize(destino))

"""
Fotos de las obras sin el texto de los afiches.

Las portadas de las obras (public/images/portada-*.webp) son afiches: la foto real con el título escrito encima. Para mostrar
la foto sola se recorta la parte sin texto y, donde las letras están sobre el cielo, se borran del cielo. La casa y el terreno
no se tocan en ninguna.

  python3 -m venv /tmp/v && /tmp/v/bin/pip install pillow numpy opencv-python-headless
  /tmp/v/bin/python3 tools/obras/recortes.py

Deja public/images/obras/<obra>.webp (1600 px de ancho) y <obra>-800.webp. Los afiches originales quedan como estaban: se ven
en la galería de cada obra.
"""
import os
import sys

import cv2
import numpy as np
from PIL import Image

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
IMAGENES = os.path.join(RAIZ, "public", "images")
SALIDA = os.path.join(IMAGENES, "obras")

# obra: (afiche, desde, hasta) en fracción del alto.
RECORTES = {
    "barbacoa": ("portada-barbacoa", 0.172, 1.0),
    "laslu": ("portada-laslu", 0.0, 0.93),
    "ampliacion-en-proceso": ("portada-ampliacion-2023", 0.0, 0.965),
    "mi-sueno": ("portada-mi-sueno-2023", 0.0, 0.722),
    "lo-de-cata": ("portada-lo-de-cata", 0.0, 0.93),
    "proyecto-2021": ("portada-cabana-bosque", 0.215, 0.98),
    "ampliacion": ("portada-ampliacion-2020", 0.0, 0.88),
    "transformacion-contenedor": ("portada-contenedor", 0.0, 0.785),
    "la-diosa": ("portada-la-diosa", 0.0, 0.88),
    "pequenas-diablitas": ("portada-pequenas-diablitas", 0.272, 0.84),
    "le-sirenuse": ("portada-le-sirenuse", 0.0, 0.77),
    "complejo-alvear": ("portada-complejo-alvear", 0.0, 0.95),
}

# Franjas de cielo con letras finas para borrar, en fracción del alto y del ancho: (arriba, abajo, izquierda, derecha).
CIELOS = {
    "laslu": [(0.035, 0.2, 0.2, 0.8)],
    "ampliacion-en-proceso": [(0.055, 0.095, 0.05, 0.95), (0.095, 0.117, 0.33, 0.68)],
    "lo-de-cata": [(0.06, 0.118, 0.08, 0.92), (0.125, 0.178, 0.22, 0.8), (0.18, 0.222, 0.36, 0.64)],
    "ampliacion": [(0.1, 0.26, 0.05, 0.95)],
    "la-diosa": [(0.1, 0.25, 0.08, 0.92)],
    "le-sirenuse": [(0.035, 0.195, 0.43, 0.98)],
    "complejo-alvear": [(0.155, 0.325, 0.14, 0.86)],
}


def sin_letras(img: Image.Image, franjas) -> Image.Image:
    a = cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR)
    alto, ancho = a.shape[:2]
    tapa = np.zeros((alto, ancho), np.uint8)
    gris = cv2.cvtColor(a, cv2.COLOR_BGR2GRAY)
    # Las letras son trazos claros y finos: lo que sobresale de un fondo más ancho que ellos.
    fondo = cv2.morphologyEx(gris, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (23, 23)))
    trazo = ((gris.astype(int) - fondo) > 9).astype(np.uint8) * 255
    for y0, y1, x0, x1 in franjas:
        f = np.s_[int(y0 * alto):int(y1 * alto), int(x0 * ancho):int(x1 * ancho)]
        tapa[f] = trazo[f]
    tapa = cv2.dilate(tapa, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    limpio = cv2.inpaint(a, tapa, 7, cv2.INPAINT_TELEA)
    return Image.fromarray(cv2.cvtColor(limpio, cv2.COLOR_BGR2RGB))


def main() -> None:
    os.makedirs(SALIDA, exist_ok=True)
    for obra in sys.argv[1:] or RECORTES:
        afiche, desde, hasta = RECORTES[obra]
        img = Image.open(os.path.join(IMAGENES, afiche + ".webp")).convert("RGB")
        if obra in CIELOS:
            img = sin_letras(img, CIELOS[obra])
        img = img.crop((0, round(desde * img.height), img.width, round(hasta * img.height)))
        for ancho, cola, calidad in ((1600, "", 80), (800, "-800", 76)):
            chica = img if ancho == img.width else img.resize((ancho, round(img.height * ancho / img.width)), Image.LANCZOS)
            destino = os.path.join(SALIDA, f"{obra}{cola}.webp")
            chica.save(destino, "WEBP", quality=calidad, method=6)
            print(f"{obra}{cola}: {chica.width}x{chica.height} {os.path.getsize(destino) // 1024} KB")


if __name__ == "__main__":
    main()

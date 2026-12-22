#!/usr/bin/env python3
"""
Follaje del árbol de monte nativo (copa redonda y tupida, de hoja chica): cuatro ramilletes armados con las mismas hojas
del arbusto (`public/paisaje/follaje-arbusto.webp`, de Poly Haven, CC0), copiadas en chico, giradas y superpuestas de atrás
(más oscuras) hacia adelante (más claras). No baja nada ni usa otras fotos.

Uso:  python3 -I tools/paisaje/nativo.py public/paisaje
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image

LADO = 1024
CELDA = LADO // 2


def ramas(carpeta: Path) -> list[Image.Image]:
    """Las cuatro matas del arbusto, recortadas a su contenido."""
    atlas = Image.open(carpeta / "follaje-arbusto.webp").convert("RGBA")
    medio = atlas.width // 2
    out = []
    for j in range(2):
        for i in range(2):
            celda = atlas.crop((i * medio, j * medio, (i + 1) * medio, (j + 1) * medio))
            out.append(celda.crop(celda.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox()))
    return out


def tono(im: Image.Image, brillo: float, calor: float) -> Image.Image:
    a = np.asarray(im).astype(np.float32)
    a[..., 0] *= brillo * (1 + 0.16 * calor)
    a[..., 1] *= brillo * (1 + 0.03 * calor)
    a[..., 2] *= brillo * (1 - 0.2 * calor)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")


def ramillete(matas: list[Image.Image], azar: random.Random) -> Image.Image:
    lienzo = Image.new("RGBA", (CELDA, CELDA), (58, 68, 34, 0))
    n = 150
    # Contorno irregular: tres o cuatro lóbulos en vez de un círculo.
    fase, lobulos = azar.random() * math.tau, azar.choice([3, 4, 5])
    for k in range(n):
        cerca = k / (n - 1)
        ang = azar.random() * math.tau
        borde = 0.40 * (0.84 + 0.16 * math.sin(ang * lobulos + fase))
        # Las de atrás forman el contorno; las de adelante se juntan hacia el centro.
        r = borde * math.sqrt(azar.random()) * (1.0 - 0.28 * cerca)
        lado = CELDA * azar.uniform(0.13, 0.215) * (1.0 - 0.12 * cerca)
        mata = azar.choice(matas)
        esc = lado / max(mata.size)
        chica = mata.resize((max(4, round(mata.width * esc)), max(4, round(mata.height * esc))), Image.LANCZOS)
        chica = chica.rotate(azar.uniform(0, 360), expand=True, resample=Image.BICUBIC)
        chica = tono(chica, 0.54 + 0.56 * cerca**0.8 + azar.uniform(-0.06, 0.06), azar.uniform(-0.7, 0.55))
        x = CELDA / 2 + math.cos(ang) * r * CELDA - chica.width / 2
        y = CELDA / 2 - math.sin(ang) * r * CELDA - chica.height / 2 - 0.02 * CELDA
        x = min(max(x, 3), CELDA - chica.width - 3)
        y = min(max(y, 3), CELDA - chica.height - 3)
        capa = Image.new("RGBA", lienzo.size, (0, 0, 0, 0))
        capa.paste(chica, (round(x), round(y)))
        lienzo = Image.alpha_composite(lienzo, capa)
    return lienzo


def sangrar(im: Image.Image, vueltas: int = 24) -> Image.Image:
    """Lleva el color de las hojas hacia lo transparente, para que a la distancia no aparezca un borde claro u oscuro."""
    a = np.asarray(im).astype(np.float32)
    rgb, peso = a[..., :3].copy(), (a[..., 3] > 24).astype(np.float32)
    rgb *= peso[..., None]
    for _ in range(vueltas):
        suma, cuenta = rgb.copy(), peso.copy()
        for eje, paso in ((0, 1), (0, -1), (1, 1), (1, -1)):
            suma += np.roll(rgb, paso, eje)
            cuenta += np.roll(peso, paso, eje)
        nuevo = (peso == 0) & (cuenta > 0)
        rgb[nuevo] = suma[nuevo] / cuenta[nuevo][:, None]
        peso[nuevo] = 1
    resto = peso == 0
    rgb[resto] = a[..., :3][a[..., 3] > 200].mean(axis=0)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), a[..., 3]]).astype(np.uint8), "RGBA")


def main() -> None:
    carpeta = Path(sys.argv[1])
    matas = ramas(carpeta)
    azar = random.Random(20261222)
    atlas = Image.new("RGBA", (LADO, LADO), (0, 0, 0, 0))
    for k in range(4):
        atlas.paste(ramillete(matas, azar), ((k % 2) * CELDA, (k // 2) * CELDA))
    atlas = sangrar(atlas)
    for lado, nombre in ((LADO, "follaje-nativo.webp"), (LADO // 2, "follaje-nativo-512.webp")):
        im = atlas if lado == LADO else atlas.resize((lado, lado), Image.LANCZOS)
        im.save(carpeta / nombre, "WEBP", quality=80, alpha_quality=88, method=6, exact=True)
        print(nombre, (carpeta / nombre).stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()

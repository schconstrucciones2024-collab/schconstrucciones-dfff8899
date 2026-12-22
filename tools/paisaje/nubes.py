"""Nubes del cielo del visor, a partir de un cielo fotografiado en alto rango dinámico (Poly Haven, CC0).

    python3 -I tools/paisaje/nubes.py <cielo.hdr> <carpeta de salida>

Fuente: https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky (Greg Zaal; retoque del cielo, Jarod Guest), 4k .hdr.

El color del cielo del visor sale de `src/lib/skyModel.ts` según la hora, así que de la foto se usan solo las nubes: se separan
del azul y se guardan sin color, para teñirlas con la luz de cada momento. La imagen de salida (gris, solo el medio cielo de
arriba, en coordenadas de azimut y altura) tiene dos mitades: arriba, la luz de la nube multiplicada por lo que tapa; abajo, lo que tapa.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom


def leer_hdr(ruta):
    """Radiance .hdr (RGBE con RLE) a lineal, filas de arriba (cenit) hacia abajo."""
    datos = Path(ruta).read_bytes()
    fin = datos.index(b"\n\n") + 2
    corte = datos.index(b"\n", fin)
    _, alto, _, ancho = datos[fin:corte].split()
    alto, ancho = int(alto), int(ancho)
    b = np.frombuffer(datos, np.uint8, offset=corte + 1)
    sal = np.empty((alto, ancho, 4), np.uint8)
    p = 0
    for y in range(alto):
        p += 4
        for c in range(4):
            x = 0
            fila = sal[y, :, c]
            while x < ancho:
                n = int(b[p])
                p += 1
                if n > 128:
                    n -= 128
                    fila[x : x + n] = b[p]
                    p += 1
                else:
                    fila[x : x + n] = b[p : p + n]
                    p += n
                x += n
    e = sal[..., 3].astype(np.int32)
    return sal[..., :3].astype(np.float32) * np.where(e > 0, np.ldexp(1.0, e - 136), 0.0).astype(np.float32)[..., None]


def difuminar(img, sigma):
    """Desenfoque gaussiano ancho: se hace a un octavo de tamaño, dando la vuelta en el azimut."""
    chica = img[::8, ::8]
    f = gaussian_filter(chica, (sigma / 8, sigma / 8) + (0,) * (img.ndim - 2), mode=("nearest", "wrap") + ("nearest",) * (img.ndim - 2))
    return np.clip(zoom(f, (img.shape[0] / f.shape[0], img.shape[1] / f.shape[1]) + (1,) * (img.ndim - 2), order=1), 0, None)


def paso(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


cielo = leer_hdr(sys.argv[1])
H = cielo.shape[0] // 2
cielo = gaussian_filter(cielo[:H], (0.8, 0.8, 0), mode=("nearest", "wrap", "nearest"))
r, b = cielo[..., 0], cielo[..., 2]
GRIS = np.array([0.2126, 0.7152, 0.0722], np.float32)
luz = cielo @ GRIS

# 1. Cielo limpio: de lo más azul de cada zona, completado por debajo de las nubes.
azul = b / np.maximum(r, 1e-4)
limpio = np.ones_like(azul)
for vuelta in range(3):
    peso = limpio[..., None] + 1e-5
    fondo = difuminar(cielo * peso, 130) / np.maximum(difuminar(peso, 130), 1e-6)
    limpio = paso(0.86, 1.0, azul / (fondo[..., 2] / np.maximum(fondo[..., 0], 1e-4)))

# 2. La nube es neutra y el cielo no: lo que falta de azul es lo que tapa.
blanco = np.median((b / np.maximum(r, 1e-4))[luz > np.quantile(luz, 0.93)])
color = paso(0.05, 0.72, 1 - (b / blanco - r) / np.maximum(fondo[..., 2] / blanco - fondo[..., 0], 1e-4))
# El fondo de una nube recibe luz azul del cielo, pero igual es más claro que el cielo: ahí cuenta el brillo.
brillo = paso(1.35, 2.6, luz / np.maximum(fondo @ GRIS, 1e-4)) * paso(0.02, 0.2, color)
tapa = np.maximum(color, brillo)
# Alrededor del sol de la foto el cielo es blanco y no se distingue de las nubes: ese tramo queda despejado.
sol = np.unravel_index(np.argmax(difuminar(luz, 24)), luz.shape)[1]
lejos_del_sol = np.abs((np.arange(luz.shape[1]) - sol + luz.shape[1] // 2) % luz.shape[1] - luz.shape[1] // 2) / luz.shape[1]
altura = 1 - np.arange(H) / H
tapa = tapa * (1 - (1 - paso(0.065, 0.15, lejos_del_sol))[None, :] * paso(0.1, 0.22, altura)[:, None])
print("blanco", round(float(blanco), 3), "cubierto", round(float(tapa.mean()), 3), "sol en", sol)

# 3. Luz propia de la nube, sin el resplandor general del sol de la foto (el visor pone el suyo).
propia = np.clip(luz - (1 - tapa) * (fondo @ GRIS), 0, None) / np.maximum(tapa, 0.05)
peso = tapa**2 + 1e-4
propia = propia / np.maximum(difuminar(propia * peso, 260) / difuminar(peso, 260), 1e-3) ** 0.85
# En los bordes finos casi no hay nube que medir: toman la luz de al lado.
vecina = gaussian_filter(propia * peso, 5, mode=("nearest", "wrap")) / gaussian_filter(peso, 5, mode=("nearest", "wrap"))
propia = vecina + (propia - vecina) * paso(0.35, 0.9, tapa)
oscura, clara = np.quantile(propia[tapa > 0.9], (0.02, 0.985))
nube = np.clip((propia - oscura) / (clara - oscura), 0, 1) * tapa

salida = Path(sys.argv[2])
hoja = np.concatenate([np.sqrt(np.clip(nube, 0, 1)), tapa])
img = Image.fromarray((hoja * 255 + 0.5).astype(np.uint8), "L")
img.save(salida / "nubes.webp", quality=80, method=6)
img.resize((img.width // 2, img.height // 2), Image.LANCZOS).save(salida / "nubes-2k.webp", quality=78, method=6)

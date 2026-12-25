"""
Texturas de las casas del pueblo que rodean al entorno Punta del Diablo: revoque, quincha, chapa ondulada, tablas gastadas y
ladrillo a la vista, juntas en dos tiras para que todo el pueblo se dibuje de una sola vez.

Uso:
  python3 -I pueblo.py <carpeta con los mapas de 2k> <public>

En la carpeta de entrada van, tal como se descargan de https://polyhaven.com (CC0), los mapas `<id>_diff_2k.jpg`,
`<id>_nor_gl_2k.jpg` y `<id>_arm_2k.jpg` de reed_roof_04, corrugated_iron_02 y weathered_planks. El revoque y el ladrillo salen de
las texturas que ya usan las casas del diseñador (`public/textures/`).

Salida, en <public>/paisaje: pueblo-color[-512].webp y pueblo-relieve[-512].webp, con las cinco texturas una debajo de la otra (el
orden de CAPAS, que se repite en src/components/configurator/landscape/puebloMaterial.ts). En el color, cada una queda con el tono
parejo y la luz promedio de `luz`: el visor la tiñe casa por casa. En el relieve, rojo y verde son la normal y azul es la rugosidad;
la sombra de los huecos ya va en el color.
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

LADO = 1024
# nombre, de dónde sale, luz promedio (en valores lineales), cuánto color propio conserva y desde qué tamaño se quitan las manchas,
# en fracciones de la imagen
CAPAS = [
    ("revoque", "repo", 0.8, 0.0, 0.14),
    ("quincha", "reed_roof_04", 0.27, 0.72, 0.045),
    ("chapa", "corrugated_iron_02", 0.72, 0.18, 0.14),
    ("madera", "weathered_planks", 0.36, 0.3, 0.1),
    ("ladrilloComun", "repo", 0.23, 0.46, 0.14),
]
LUMA = np.array([0.2126, 0.7152, 0.0722])


def lineal(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def abrir(ruta):
    return np.asarray(Image.open(ruta).convert("RGB"), dtype=np.float32) / 255


def achicar(a, ancho, alto=None):
    """Reduce promediando (en lineal si es un color)."""
    alto = alto or ancho
    return np.stack(
        [
            np.asarray(Image.fromarray(a[..., k]).resize((ancho, alto), Image.LANCZOS, reducing_gap=3))
            for k in range(a.shape[-1])
        ],
        -1,
    )


def empalmar(a, margen):
    """Que la fila de abajo siga en la de arriba: funde las últimas `margen` filas con las que sobran antes de la primera."""
    alto = a.shape[0] - margen
    out = a[margen:].copy()
    w = np.linspace(0, 1, margen, dtype=np.float32)
    w = (w * w * (3 - 2 * w))[:, None, None]
    # al promediar dos fotos distintas se pierde contraste: se le devuelve, para que el empalme no se vea como una franja lisa
    medio = a.reshape(-1, a.shape[-1]).mean(0)
    cruce = (out[alto - margen :] - medio) * (1 - w) + (a[:margen] - medio) * w
    out[alto - margen :] = medio + cruce / np.sqrt((1 - w) ** 2 + w**2)
    return np.maximum(out, 0)


def emparejar(color, luz, propio, manchas):
    """Quita las manchas grandes y los puntos muy claros, que son los que delatan la repetición, y lleva el promedio a `luz`."""
    l = color @ LUMA
    fondo = ndimage.gaussian_filter(l, color.shape[0] * manchas, mode="wrap")
    color = color * (l.mean() / fondo)[..., None] ** 0.85
    l = (color @ LUMA)[..., None]
    techo = 1.55 * l.mean()
    color = color * np.where(l > techo, (techo + (l - techo) * 0.25) / np.maximum(l, 1e-4), 1)
    l = (color @ LUMA)[..., None]
    color = l + (color - l) * propio
    return color * luz / l.mean()


def capa(nombre, fuente, luz, propio, manchas, entrada, publico):
    if fuente == "repo":
        base = os.path.join(publico, "textures", nombre)
        color, normal, arm = (abrir(os.path.join(base, f"{m}.webp")) for m in ("albedo", "normal", "orm"))
    else:
        color, normal, arm = (abrir(os.path.join(entrada, f"{fuente}_{m}_2k.jpg")) for m in ("diff", "nor_gl", "arm"))
    color = lineal(color)
    if nombre == "quincha":
        # la parte de arriba de la foto es la cumbrera: queda solo el paño, que después sigue sin corte de abajo hacia arriba
        desde, margen = 300, 230
        color, normal, arm = (empalmar(a[desde:], margen) for a in (color, normal, arm))
    color, normal, arm = (achicar(a, LADO) for a in (color, normal, arm))
    color = color * (1 - 0.65 * (1 - arm[..., :1]))
    color = emparejar(color, luz, propio, manchas)
    n = normal * 2 - 1
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    relieve = np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, arm[..., 1]], -1)
    print(nombre, "tono", np.round(color.reshape(-1, 3).mean(0), 3), "rugosidad", round(float(arm[..., 1].mean()), 3))
    return srgb(color), relieve


def guardar(filas, ruta, calidad):
    tira = Image.fromarray((np.clip(np.concatenate(filas, 0), 0, 1) * 255 + 0.5).astype(np.uint8))
    tira.save(ruta + ".webp", quality=calidad, method=6)
    tira.resize((tira.width // 2, tira.height // 2), Image.LANCZOS).save(ruta + "-512.webp", quality=calidad - 4, method=6)


def main(entrada, publico):
    capas = [capa(*c, entrada, publico) for c in CAPAS]
    salida = os.path.join(publico, "paisaje")
    guardar([c for c, _ in capas], os.path.join(salida, "pueblo-color"), 74)
    guardar([r for _, r in capas], os.path.join(salida, "pueblo-relieve"), 70)


if __name__ == "__main__":
    main(*sys.argv[1:3])

"""
Atlas de la leña ilustrativa del parrillero (`lena`), a partir de fotos reales CC0.

Uso: python3 -I lena.py <carpeta con las fuentes> <carpeta de trabajo PNG>
     python3 -I export_webp.py <carpeta de trabajo PNG> ../../public/textures

Fuentes: TreeEnd003 y TreeEnd005 de ambientCG (archivos `<id>_1K-JPG_*.jpg` tal cual) y bark_bluegum de Poly Haven
(`bark_bluegum_diff.jpg`, `_nor.jpg` OpenGL y `_arm.jpg`, en 2k).

Imagen de 1024 × 1024: arriba, las dos puntas cortadas (512 × 512 cada una); abajo, una corteza de eucalipto de 0,90 m de largo
(eje u) por 0,45 m de vuelta (eje v). Imprime el contorno de cada punta (radio en 24 direcciones, en fracción del recuadro) para
parrilleroUtileria.ts: así la malla sigue el borde real del tronco y no aparece el fondo de la foto.
"""
import os
import sys

import numpy as np
from PIL import Image

N = 1024
H = N // 2


def load(path, size=None):
    im = Image.open(path).convert("RGB")
    if size:
        im = im.resize(size, Image.LANCZOS)
    return np.asarray(im, dtype=np.float32) / 255


def punta(src, name):
    p = lambda m: os.path.join(src, f"{name}_1K-JPG_{m}.jpg")
    color, normal, rough = (load(p(m), (H, H)) for m in ("Color", "NormalGL", "Roughness"))
    ao = load(p("AmbientOcclusion"), (H, H)) if os.path.exists(p("AmbientOcclusion")) else np.ones_like(color)
    mask = load(p("Opacity"), (H, H))[..., 0]
    ys, xs = np.mgrid[0:H, 0:H]
    r, th = np.hypot(xs - H / 2, ys - H / 2), np.arctan2(H / 2 - ys, xs - H / 2)
    radios = []
    for k in range(24):
        a = 2 * np.pi * k / 24
        near = np.abs((th - a + np.pi) % (2 * np.pi) - np.pi) < 0.035
        fuera = r[near & (mask < 0.5)]
        radios.append(round(float(min(fuera.min() if fuera.size else H / 2, H / 2) / H) - 0.008, 3))
    # El fondo de la foto se rellena con un tono de corteza: no asoma en los bordes al achicar la textura.
    fondo = (mask < 0.5)[..., None]
    color = np.where(fondo, np.array([0.24, 0.18, 0.13], dtype=np.float32), color)
    normal = np.where(fondo, np.array([0.5, 0.5, 1.0], dtype=np.float32), normal)
    orm = np.stack([ao[..., 0], np.clip(rough[..., 0] * 1.05, 0.5, 1), np.zeros((H, H), dtype=np.float32)], axis=-1)
    return color, normal, orm, radios


def corteza(src):
    lado = 1.82  # lado real de la foto (m)
    out = []
    for m in ("diff", "nor", "arm"):
        im = load(os.path.join(src, f"bark_bluegum_{m}.jpg"))
        px = im.shape[0] / lado
        w, h, x0, y0 = int(0.45 * px), int(0.9 * px), int(0.62 * px), int(0.12 * px)
        cut = np.rot90(im[y0 : y0 + h, x0 : x0 + w], 1).copy()  # la fibra pasa a correr a lo largo de u
        if m == "nor":
            nx, ny = cut[..., 0] * 2 - 1, cut[..., 1] * 2 - 1
            cut[..., 0], cut[..., 1] = (-ny + 1) / 2, (nx + 1) / 2
        chans = [np.asarray(Image.fromarray(cut[..., c]).resize((N, H), Image.LANCZOS)) for c in range(3)]
        out.append(np.stack(chans, axis=-1))
    color, normal, arm = out
    color = np.clip(color * 1.25, 0, 1)
    return color, normal, np.stack([arm[..., 0], arm[..., 1], np.zeros((H, N), dtype=np.float32)], axis=-1)


def main(src, dst):
    a, b, c = punta(src, "TreeEnd003"), punta(src, "TreeEnd005"), corteza(src)
    d = os.path.join(dst, "lena")
    os.makedirs(d, exist_ok=True)
    for i, name in enumerate(("albedo", "normal", "orm")):
        img = np.concatenate([np.concatenate([a[i], b[i]], axis=1), c[i]], axis=0)
        Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(d, name + ".png"))
    print("TreeEnd003", a[3])
    print("TreeEnd005", b[3])


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

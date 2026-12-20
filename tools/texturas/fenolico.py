"""
Fenólico de eucalipto cepillado: paredes y cielorraso interiores de la terminación Rústica (material `chapones`).

Uso:
  python3 -I fenolico.py <carpeta con los mapas 2k> ../../public/textures/chapones

Entradas, de Poly Haven (CC0, Jenelle van Heerden), tal como se descargan en 2k:
  okoume_veneer_{diff,disp}_2k.jpg y cherry_veneer_{diff,disp}_2k.jpg

La muestra mide 2,44 × 2,44 m y lleva dos placas de 1,22 × 2,44 m, verticales y una distinta de la otra:
  - chapa de la cara: foto de una chapa de madera real debobinada (okoumé en una placa y cerezo en la otra, de dibujo
    parecido al del eucalipto), girada para que la veta corra a lo largo de la placa y llevada al color del eucalipto;
  - cepillado: la veta queda en relieve (las fibras más blandas se gastan) y el cepillo deja rayas finas a lo largo de la
    veta; el relieve sale de la propia foto (veta y mapa de altura) más esas rayas;
  - acabado satinado (rugosidad media 0,6) y juntas finas de 3 mm con los cantos apenas redondeados.
Las placas vienen enteras dentro de la muestra (las juntas caen en los bordes), así que se repite sin costuras. El visor
cambia el orden, el giro y el tono de cada placa (ver `panelShuffle` en src/components/configurator/pbr.ts) para que no
se note la repetición.

Salida: albedo y normal (OpenGL) en WebP de 2048 px, y orm (R = oclusión, G = rugosidad, B = 0) de 1024 px; para celulares,
la mitad (archivos `-512`, el mismo nombre que usan los demás materiales para la versión liviana).
"""
import os
import sys

import numpy as np
from PIL import Image

TILE_M = 2.44
PANEL_M = 1.22
OUT = 2048
PX_MM = OUT / (TILE_M * 1000)  # píxeles por milímetro (~0,84)
COLOR = (170, 123, 84)  # color medio sRGB del eucalipto cepillado con protector natural (castaño cálido, apenas rosado)
ROUGH = 0.6
JOINT_MM = 3.0
BEVEL_MM = 2.5
SOURCES = [("okoume_veneer", False, 1.0, (1.0, 1.0, 1.0)), ("cherry_veneer", True, 0.94, (1.02, 0.99, 0.96))]

LUM = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


def srgb_to_lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4).astype(np.float32)


def lin_to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055).astype(np.float32)


def blur_axis(a, sigma, axis):
    """Desenfoque gaussiano periódico a lo largo de un eje (FFT)."""
    if sigma <= 0:
        return a
    n = a.shape[axis]
    f = np.fft.rfftfreq(n)
    k = np.exp(-2 * (np.pi * f * sigma) ** 2).astype(np.float32)
    shape = [1] * a.ndim
    shape[axis] = k.size
    return np.fft.irfft(np.fft.rfft(a, axis=axis) * k.reshape(shape), n=n, axis=axis).astype(np.float32)


def blur(a, sx, sy):
    return blur_axis(blur_axis(a, sx, 1), sy, 0)


def grade(lin, color, keep_hue=0.55):
    """Lleva el color medio al del eucalipto conservando parte de las diferencias de tono de la foto."""
    target = srgb_to_lin(np.array(color, dtype=np.float32) / 255)
    lum = np.maximum(lin @ LUM, 1e-5)[..., None]
    mean = lin.reshape(-1, 3).mean(axis=0)
    rel = (lin / lum) / (mean / (mean @ LUM))
    hue = (target / (target @ LUM)) * np.exp(keep_hue * np.log(np.clip(rel, 1e-3, 1e3)))
    out = lum * (target @ LUM) / float(lum.mean()) * hue
    return out * (target / np.maximum(out.reshape(-1, 3).mean(axis=0), 1e-5))


def panel(src_dir, name, flip, gain, tint, rng):
    """Una placa de 1,22 × 2,44 m con la veta vertical. Devuelve color lineal y relieve (mm)."""
    w, h = round(PANEL_M * 1000 * PX_MM), OUT
    ims = []
    for suffix, mode in (("diff", "RGB"), ("disp", "L")):
        im = Image.open(os.path.join(src_dir, f"{name}_{suffix}_2k.jpg")).convert(mode).rotate(90, expand=True)
        if flip:
            im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        # La foto mide 1 × 1 m: a lo ancho se estira 1,22 veces y a lo largo de la veta 2,44 (la chapa de una placa
        # desenrollada tiene dibujos largos; con 2,44 la placa sale de una sola foto, sin uniones a la vista).
        ims.append(im.resize((w, h), Image.Resampling.LANCZOS))
    color = srgb_to_lin(np.asarray(ims[0], dtype=np.float32) / 255)
    disp = np.asarray(ims[1], dtype=np.float32) / 255

    lum = color @ LUM
    # veta: lo que se aparta del tono de alrededor, sobre todo a lo largo de la fibra
    grain = lum - blur(lum, 18, 40)
    grain /= max(float(np.abs(grain).std()), 1e-5)
    # el cepillado marca la veta: más contraste en el tono
    color = color * (1 + 0.16 * np.clip(grain, -3, 3))[..., None]
    color = grade(color, COLOR) * gain * np.array(tint, dtype=np.float32)

    # relieve: la veta oscura (fibra dura) queda arriba, las rayas del cepillo y el relieve de la foto
    fibers = blur(rng.standard_normal((h, w)).astype(np.float32), 0.7, 14)
    fibers /= max(float(fibers.std()), 1e-5)
    rel = disp - blur(disp, 12, 30)
    rel /= max(float(rel.std()), 1e-5)
    height = -0.06 * np.clip(grain, -3, 3) + 0.022 * fibers + 0.02 * rel
    return color, height.astype(np.float32), fibers


def joints(w, h):
    """Distancia (px) al borde de la placa: junta y cantos redondeados en los cuatro bordes."""
    x = np.arange(w, dtype=np.float32)
    y = np.arange(h, dtype=np.float32)
    dx = np.minimum(x + 0.5, w - x - 0.5)[None, :]
    dy = np.minimum(y + 0.5, h - y - 0.5)[:, None]
    return np.minimum(dx, dy)


def normal_from_height(h_mm, gain=1.0):
    mm = 1 / PX_MM
    dx = (np.roll(h_mm, -1, 1) - np.roll(h_mm, 1, 1)) / (2 * mm)
    dy = (np.roll(h_mm, -1, 0) - np.roll(h_mm, 1, 0)) / (2 * mm)
    nx, ny = -dx * gain, dy * gain  # OpenGL (+Y arriba; la fila 0 de la imagen es "arriba")
    l = np.sqrt(nx * nx + ny * ny + 1.0)
    return np.stack([nx / l, ny / l, 1.0 / l], -1)


def build(src_dir):
    rng = np.random.default_rng(244)
    cols, heights, fibs = [], [], []
    for name, flip, gain, tint in SOURCES:
        c, hgt, f = panel(src_dir, name, flip, gain, tint, rng)
        cols.append(c)
        heights.append(hgt)
        fibs.append(f)
    color = np.concatenate(cols, axis=1)
    height = np.concatenate(heights, axis=1)
    fibers = np.concatenate(fibs, axis=1)
    w = cols[0].shape[1]

    # juntas: 1,5 mm de cada lado (3 mm entre placas) y canto redondeado de 2,5 mm
    d = np.concatenate([joints(w, OUT)] * len(cols), axis=1) / PX_MM  # mm al borde
    gap = JOINT_MM / 2
    edge = np.clip((d - gap) / BEVEL_MM, 0, 1)
    bevel = np.sqrt(1 - (1 - edge) ** 2)  # cuarto de círculo
    in_gap = d < gap
    height = np.where(in_gap, -2.5, height - 0.9 * (1 - bevel))

    # oclusión: la junta y lo hundido de la veta
    cav = np.clip((blur(height, 3, 3) - height) / 0.08, 0, 1)
    ao = np.clip(1 - 0.22 * cav, 0, 1)
    ao = np.where(in_gap, 0.3, ao * (0.75 + 0.25 * edge))
    color = color * (1 - 0.1 * cav)[..., None]
    color = np.where(in_gap[..., None], color * 0.22, color * (0.8 + 0.2 * edge)[..., None])

    rough = ROUGH + 0.05 * np.clip(blur(fibers, 1.5, 4), -2, 2) + 0.06 * cav
    rough = np.where(in_gap, 0.92, rough)

    normal = normal_from_height(height, gain=1.0)
    albedo = lin_to_srgb(color)
    orm = np.stack([ao, np.clip(rough, 0.3, 0.95), np.zeros_like(ao)], -1)
    return albedo, normal, orm


def save(arr, path, quality, size):
    im = Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8))
    if size != im.width:
        im = im.resize((size, size), Image.Resampling.LANCZOS)
    im.save(path, "WEBP", quality=quality, method=6)
    return os.path.getsize(path)


def main(src_dir, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    albedo, normal, orm = build(src_dir)
    total = 0
    # La oclusión y la rugosidad no necesitan tanto detalle: van a la mitad de tamaño (pesan bastante menos).
    for name, arr, q, size in (("albedo", albedo, 84, OUT), ("normal", normal * 0.5 + 0.5, 90, OUT), ("orm", orm, 86, OUT // 2)):
        for scale, suffix in ((1, ""), (2, "-512")):
            total += save(arr, os.path.join(out_dir, f"{name}{suffix}.webp"), q, size // scale)
    mean = (albedo.reshape(-1, 3).mean(axis=0) * 255).round()
    print("color medio", mean, "rugosidad media", round(float(orm[..., 1].mean()), 3), "total", round(total / 1e6, 2), "MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

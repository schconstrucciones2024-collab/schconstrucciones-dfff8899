"""
Prepara los escenarios fotográficos del visor 3D a partir de HDRI de Poly Haven (CC0).

Uso:
  python3 -I procesar.py <carpeta con los .hdr descargados> <public/escenarios>

Por cada escenario genera, en public/escenarios/<id>/:
  luz.jpg        iluminación (1024 × 512) en alto rango comprimido, con el sol recortado: el sol lo pone una luz
                 direccional que proyecta sombras
  fondo-4k.jpg   fondo fotográfico (4096 × 2048) en alto rango comprimido: el visor lo decodifica a radiancia lineal,
                 así el tono de cine y la exposición del visor afectan por igual al fondo y a la casa
  fondo-2k.jpg   el mismo fondo para celulares
y escribe escenarios.json con la dirección, el color y la intensidad del sol y el color medio del suelo de la foto.
Todo queda girado para que el sol entre de costado desde la cámara inicial del visor.
"""
import json
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hdrio import aces_three, read_hdr, srgb_oetf  # noqa: E402

# Fuente (Poly Haven), exposición del visor y altura de la cámara de la foto (proyección del suelo).
SCENES = {
    "pradera": {"src": "meadow_2", "exposure": 0.9},
    "costa": {"src": "spiaggia_di_mondello", "exposure": 0.55},
    "monte": {"src": "je_gray_02", "exposure": 1.1},
}
# Banda del suelo de la foto donde se mide su color medio (`groundAlbedo`): lo que ve una cámara a 2 m de altura entre
# 16 y 34 m, o sea entre 3,4° y 7,1° por debajo del horizonte (suelo cercano y parejo, sin el horizonte ni los pies del
# trípode). El visor tiñe su terreno texturado con ese color para que se funda con el fondo.
CAMERA_HEIGHT = 2.0
GROUND_BAND = (16.0, 34.0)
# u (0–1) donde queda el sol en la convención equirectangular de three.js. La cámara inicial del visor mira la casa desde u ≈ 0,64.
SUN_U = 0.76
LUM = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


def solid_angles(h, w):
    lat = (0.5 - (np.arange(h) + 0.5) / h) * np.pi
    return (2 * np.pi / w) * (np.pi / h) * np.cos(lat)  # por fila


def direction(u, v):
    lat = (v - 0.5) * np.pi
    phi = (u - 0.5) * 2 * np.pi
    return [float(np.cos(phi) * np.cos(lat)), float(np.sin(lat)), float(np.sin(phi) * np.cos(lat))]


def encode_background(img_lin, scale):
    """Radiancia → 8 bits: x = L·scale; v = (x / (1 + x))^(1/2,2). El visor hace la inversa: t = v^2,2; L = t / (1 − t) / scale."""
    x = np.maximum(img_lin * scale, 0)
    v = np.power(np.minimum(x / (1 + x), 0.995), 1 / 2.2)
    return v


def save_jpg(img_lin, scale, path, size, quality):
    ldr = encode_background(img_lin, scale)
    im = Image.fromarray((ldr * 255 + 0.5).astype(np.uint8))
    if im.size != size:
        im = im.resize(size, Image.LANCZOS)
    im.save(path, quality=quality, optimize=True, progressive=True, subsampling=0 if quality >= 90 else 2)


def main(src_dir, out_dir):
    meta = {}
    for sid, cfg in SCENES.items():
        light = read_hdr(os.path.join(src_dir, f"{cfg['src']}_1k.hdr"))
        h, w, _ = light.shape
        lum = light @ LUM
        r, c = np.unravel_index(np.argmax(lum), lum.shape)
        u_sun = (c + 0.5) / w
        shift = int(round((SUN_U - u_sun) * w))
        light = np.roll(light, shift, axis=1)
        lum = np.roll(lum, shift, axis=1)

        # Sol: lo que supera 20 veces el brillo típico del cielo, alrededor del máximo (disco y aureola).
        sky = lum[: h // 2]
        thr = max(30.0, 20.0 * float(np.median(sky)))
        rr, cc = np.unravel_index(np.argmax(lum), lum.shape)
        yy, xx = np.mgrid[0:h, 0:w]
        near = ((yy - rr) ** 2 + (np.minimum(np.abs(xx - cc), w - np.abs(xx - cc))) ** 2) < (w * 0.03) ** 2
        mask = near & (lum > thr)
        dw = solid_angles(h, w)[:, None]
        e_sun = (light * mask[..., None] * dw[..., None]).reshape(-1, 3).sum(axis=0)
        # Se reemplaza el disco del sol por el cielo que lo rodea.
        ring = near & ~mask
        fill = light[ring].mean(axis=0) if ring.any() else np.array([thr] * 3, np.float32)
        lit = light.copy()
        lit[mask] = fill
        v_sun = 1 - (rr + 0.5) / h
        sun_dir = direction((cc + 0.5) / w, v_sun)
        sun_i = float(e_sun @ LUM)
        sun_rgb = (e_sun / max(1e-6, e_sun.max())).tolist()

        # Irradiancia total sobre el suelo (cielo + sol) y color medio del suelo de la foto → albedo aproximado del suelo.
        up = (np.sin((0.5 - (np.arange(h) + 0.5) / h) * np.pi))[:, None]
        e_ground = (light * (np.clip(up, 0, None) * dw)[..., None]).reshape(-1, 3).sum(axis=0)
        # Suelo cercano de la foto (GROUND_BAND).
        r0, r1 = (int((0.5 + np.degrees(np.arctan2(CAMERA_HEIGHT, d)) / 180) * h) for d in GROUND_BAND[::-1])
        band = light[r0:r1].reshape(-1, 3)
        rho = (np.pi * band.mean(axis=0) / np.maximum(e_ground, 1e-6)).tolist()

        # Normalización: la postproducción del visor hace brillar (bloom) lo que pasa de 1 antes del tono de cine. Toda la luz
        # del escenario (entorno, fondo y sol) se escala para que una pared blanca (albedo 0,8) de frente al sol quede en 0,95,
        # y la exposición compensa: la imagen final es la misma, pero solo brillan el sol y sus reflejos, como en una foto.
        e_sky = (lit * (np.clip(up, 0, None) * dw)[..., None]).reshape(-1, 3).sum(axis=0) @ LUM
        norm = 0.95 * np.pi / (0.8 * (sun_i + 0.5 * float(e_sky)))

        dst = os.path.join(out_dir, sid)
        os.makedirs(dst, exist_ok=True)
        light_key = float(np.exp(np.mean(np.log(lit @ LUM + 1e-4))))
        # La zona media de los 8 bits para el brillo típico, sin pasarse del tope del formato (x ≈ 80) en el cielo más brillante.
        light_scale = min(0.5 / light_key, 80.0 / float((lit @ LUM).max()))
        save_jpg(lit, light_scale, os.path.join(dst, "luz.jpg"), (w, h), 92)

        big = np.roll(read_hdr(os.path.join(src_dir, f"{cfg['src']}_4k.hdr")), shift * 4, axis=1)
        # Escala del fondo: la luminancia típica de la foto queda en x = 0,5 (zona media de los 8 bits).
        key = float(np.exp(np.mean(np.log(big[::4, ::4] @ LUM + 1e-4))))
        scale = 0.5 / key
        save_jpg(big, scale, os.path.join(dst, "fondo-4k.jpg"), (4096, 2048), 88)
        save_jpg(big, scale, os.path.join(dst, "fondo-2k.jpg"), (2048, 1024), 86)
        # Vista previa con la curva del visor (solo para revisar; no se publica).
        prev = Image.fromarray((srgb_oetf(aces_three(big[::4, ::4], cfg["exposure"])) * 255 + 0.5).astype(np.uint8))
        prev.save(os.path.join(src_dir, f"vista-{sid}.png"))
        meta[sid] = {
            "source": cfg["src"],
            "exposure": round(cfg["exposure"] / norm, 4),
            "sunDir": [round(x, 4) for x in sun_dir],
            "sunColor": [round(x, 4) for x in sun_rgb],
            "sunIntensity": round(sun_i * norm, 4),
            "groundAlbedo": [round(x, 4) for x in rho],
            "sunPixels": int(mask.sum()),
            "backgroundScale": round(norm / scale, 6),
            "lightScale": round(norm / light_scale, 6),
        }
        print(sid, meta[sid])
    with open(os.path.join(out_dir, "escenarios.json"), "w") as f:
        json.dump(meta, f, indent=2)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

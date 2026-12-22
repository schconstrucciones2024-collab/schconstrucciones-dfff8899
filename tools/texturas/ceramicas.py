"""
Pisos y revestimientos cerámicos del visor 3D: baldosas con la medida exacta del catálogo y la cara de una foto real CC0.

Uso:
  python3 -I ceramicas.py <carpeta con los mapas 2k de ambientCG> <carpeta de trabajo PNG> [material ...]
  python3 -I export_webp.py <carpeta de trabajo PNG> ../../public/textures

Las fotos de pisos embaldosados traen baldosas de otra medida, con juntas gastadas o sucias. Acá la medida, la junta y el canto son
exactos (ver MATERIAL_TILE_M en src/config/materials.ts) y lo que sale de la foto es la superficie: dibujo, tono, poros y relieve.
Cada baldosa de la muestra es un recorte distinto; el visor las reparte al azar, giradas y con su tono (ver REPARTO en
src/components/configurator/pbr.ts).

Fuentes (https://ambientcg.com, CC0), archivos `<id>_2K-JPG_*.jpg` tal cual: Marble021, Concrete034 y Plaster001.
"""
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from escaneadas import grade, load, lin_to_srgb, periodic_blur, periodic_crop, srgb_to_lin  # noqa: E402

OUT = 1024
SS = 2  # se arma al doble y se reduce: la junta de 2 mm mide menos de dos píxeles

# src: fuente; foto_m: lado que se le da a la foto (m); muestra: lado de la muestra (m); cols, filas: baldosas por muestra;
# junta: ancho (mm) y color; canto: ancho del borde redondeado (mm); color: color medio sRGB; rough: rugosidad media de la cara;
# contrast: contraste del dibujo; relief: relieve de la foto; vary: diferencia de tono entre baldosas; onda: ondulación del esmalte;
# hue: cuánto del tono propio de la foto se conserva; origen: desde qué punto de la foto se recorta (fracción).
SPECS = {
    "porcelanato": dict(src="Marble021", foto_m=2.4, muestra=1.2, cols=2, filas=2, junta=2.0, junta_color=(172, 169, 163), canto=1.0,
                        color=(212, 209, 203), rough=0.17, contrast=0.7, relief=0.0, vary=0.012, onda=0.0035),
    "ceramico": dict(src="Concrete034", foto_m=1.9, muestra=0.9, cols=2, filas=2, junta=4.0, junta_color=(139, 131, 121), canto=2.0,
                     color=(196, 184, 168), rough=0.4, contrast=1.1, relief=0.35, vary=0.03, onda=0.005),
    "ceramicoAntideslizante": dict(src="Concrete034", foto_m=1.1, muestra=0.6, cols=2, filas=2, junta=3.5, junta_color=(112, 110, 105), canto=1.6,
                                   color=(158, 155, 148), rough=0.8, contrast=1.0, relief=0.7, vary=0.03, onda=0.003, origen=(0.3, 0.55)),
    "ceramicoBano": dict(src="Plaster001", foto_m=3.0, muestra=0.6, cols=1, filas=2, junta=2.0, junta_color=(203, 203, 198), canto=1.6,
                         color=(242, 243, 240), rough=0.14, contrast=0.12, relief=0.0, vary=0.008, onda=0.03, hue=0.05),
}


def scale(img, w, h):
    chans = [np.asarray(Image.fromarray(img[..., c]).resize((w, h), Image.LANCZOS if w >= img.shape[1] else Image.BOX)) for c in range(img.shape[2])]
    return np.stack(chans, axis=-1)


def ruido(rng, w, h, escala):
    """Ondulación suave (−1 a 1): ruido de baja frecuencia."""
    n = rng.normal(size=(max(3, int(h / escala)) + 3, max(3, int(w / escala)) + 3)).astype(np.float32)
    im = np.asarray(Image.fromarray(n).resize((w + int(2 * escala), h + int(2 * escala)), Image.BICUBIC))
    im = im[int(escala) : int(escala) + h, int(escala) : int(escala) + w]
    return im / max(float(np.abs(im).max()), 1e-6)


def pieza(spec, foto, rng, w, h, px_m, i):
    """Una baldosa de w × h px, con su cara, su canto y su inclinación mínima. Devuelve color lineal, normal (xy) y rugosidad."""
    diff, normal, rough = foto
    fw = diff.shape[1]
    por_m = fw / spec["foto_m"]
    cw, ch = int(round(w / px_m * por_m)), int(round(h / px_m * por_m))
    ox, oy = spec.get("origen", (0.0, 0.0))
    x0 = int((ox + 0.5 * (i % 2) + 0.07 * i) * fw) + int(rng.integers(0, fw // 24))
    y0 = int((oy + 0.5 * (i // 2)) * diff.shape[0]) + int(rng.integers(0, diff.shape[0] // 24))
    color = scale(periodic_crop(diff, x0, y0, cw, ch), w, h)
    nxy = scale(periodic_crop(normal, x0, y0, cw, ch), w, h)[..., :2] * spec["relief"]
    r = scale(periodic_crop(rough, x0, y0, cw, ch), w, h)[..., 0]
    color = color * (1 + spec["vary"] * float(rng.uniform(-1, 1)))
    # Ondulación del esmalte e inclinación de la pieza colocada: los reflejos cambian apenas de una baldosa a otra.
    onda = ruido(rng, w, h, 0.05 * px_m) * 0.05 * px_m
    gy, gx = np.gradient(onda)
    nxy = nxy + np.stack([-gx, gy], axis=-1) * spec["onda"] + rng.uniform(-1, 1, size=2).astype(np.float32) * 0.0022
    # Canto redondeado: en el último milímetro la cara cae hacia la junta.
    e = max(spec["canto"] / 1000 * px_m, 1.0)
    xs, ys = np.arange(w) + 0.5, np.arange(h) + 0.5
    cae = lambda d: np.clip(1 - d / e, 0, 1) ** 1.5 * 0.75
    nxy[..., 0] += (cae(w - xs) - cae(xs))[None, :]
    nxy[..., 1] += (cae(ys) - cae(h - ys))[:, None]
    return color, nxy, r


def fuente(src_dir, name, contrast, color, hue):
    p = lambda m: os.path.join(src_dir, f"{name}_2K-JPG_{m}.jpg")
    diff, normal, rough = load(p("Color")), load(p("NormalGL")) * 2 - 1, load(p("Roughness"))
    lin = srgb_to_lin(diff)
    # Las manchas grandes de la foto se atenúan: en una baldosa se leerían como suciedad.
    local = periodic_blur(lin, lin.shape[0] // 5)
    lin = lin * (lin.reshape(-1, 3).mean(axis=0) / np.maximum(local, 1e-4)) ** 0.5
    mean = lin.reshape(-1, 3).mean(axis=0)
    lin = np.clip(mean * np.clip(1 + (lin / mean - 1) * contrast, 0.05, 4), 1e-4, 1.5)
    return grade(lin, color, hue), normal, rough / max(float(rough.mean()), 1e-3)


def componer(spec, src_dir, seed):
    rng = np.random.default_rng(seed)
    foto = fuente(src_dir, spec["src"], spec["contrast"], spec["color"], spec.get("hue", 0.45))
    n = OUT * SS
    px_m = n / spec["muestra"]
    g = spec["junta"] / 1000 * px_m / 2  # media junta: la otra mitad es de la muestra de al lado
    junta = srgb_to_lin(np.array(spec["junta_color"], dtype=np.float32) / 255)
    grano = 1 + 0.12 * ruido(rng, n, n, 3)[..., None]
    color = np.ones((n, n, 3), dtype=np.float32) * junta * grano
    nxy = np.stack([ruido(rng, n, n, 3), ruido(rng, n, n, 3)], axis=-1) * 0.12
    rough = np.full((n, n), 0.92, dtype=np.float32)
    ao = np.full((n, n), 0.72, dtype=np.float32)
    tw, th = n / spec["cols"], n / spec["filas"]
    for i in range(spec["cols"] * spec["filas"]):
        c, f = i % spec["cols"], i // spec["cols"]
        x0, x1 = int(round(c * tw + g)), int(round((c + 1) * tw - g))
        y0, y1 = int(round(f * th + g)), int(round((f + 1) * th - g))
        col, nn, r = pieza(spec, foto, rng, x1 - x0, y1 - y0, px_m, i)
        color[y0:y1, x0:x1], nxy[y0:y1, x0:x1] = col, nn
        rough[y0:y1, x0:x1] = np.clip(spec["rough"] * (1 + (r - 1) * 0.35), 0.06, 1)
        ao[y0:y1, x0:x1] = 1
    # El color medio de las caras es exactamente el de la terminación.
    cara = ao > 0.99
    color[cara] *= srgb_to_lin(np.array(spec["color"], dtype=np.float32) / 255) / color[cara].mean(axis=0)
    small = lambda a: scale(a, OUT, OUT)
    color = small(color)
    nxy = small(nxy)
    z = np.ones((OUT, OUT, 1), dtype=np.float32)
    v = np.concatenate([nxy, z], axis=-1)
    v /= np.linalg.norm(v, axis=-1, keepdims=True)
    orm = small(np.stack([ao, rough, np.zeros_like(ao)], axis=-1))
    return lin_to_srgb(color), (v + 1) / 2, orm


def main(src_dir, out_dir, only):
    for k, (kind, spec) in enumerate(SPECS.items()):
        if only and kind not in only:
            continue
        d = os.path.join(out_dir, kind)
        os.makedirs(d, exist_ok=True)
        for name, img in zip(("albedo", "normal", "orm"), componer(spec, src_dir, 40 + k)):
            Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(d, name + ".png"))
        print(f"{kind}: {spec['src']} · {spec['cols']} × {spec['filas']} baldosas en {spec['muestra']} m, junta de {spec['junta']} mm")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], set(sys.argv[3:]))

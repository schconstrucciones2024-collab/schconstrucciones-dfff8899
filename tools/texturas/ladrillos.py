"""
Atlas de caras de ladrillo (fotos reales, CC0) para el parrillero del visor 3D.

El parrillero se construye ladrillo por ladrillo (src/config/parrilleroAparejo.ts): cada pieza toma de este atlas la cara de un
ladrillo real distinto, recortado de una foto escaneada de Poly Haven. La junta no está en la imagen: es geometría.

Uso:
  python3 -I ladrillos.py <carpeta con los mapas> <carpeta de salida, p. ej. ../../public/textures>

Entrada (https://dl.polyhaven.org/file/ph-assets/Textures/jpg/<res>/<foto>/<foto>_<mapa>_<res>.jpg):
  large_red_bricks_{diff,nor_gl,arm}_4k.jpg   → ladrilloVisto (cada cara, un ladrillo distinto de la foto)
  concrete_floor_{diff,nor_gl,arm}_2k.jpg     → refractario (pasta porosa y pareja, llevada al color del refractario)

Salida por atlas: albedo.webp y normal.webp (`px`, 2048 si no se indica) y orm.webp (la mitad); los `-512` (celulares) miden
la mitad de cada uno. La grilla de celdas tiene que coincidir con ATLAS en src/components/configurator/parrilleroGeometria.ts.
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SIZE = 2048
PAD = 10  # px alrededor de cada cara, repetidos del borde: la celda vecina no se mezcla al achicar la textura

# (nombre, columnas, filas, alto de celda en px de 2048, proporción de la cara largo/alto)
LADRILLO = [
    ("soga", 4, 9, 160, 3.36),   # cara larga (0,19 × 0,0565 m)
    ("punta", 8, 2, 160, 1.77),  # cara corta (0,10 × 0,0565 m)
    ("tabla", 4, 1, 288, 1.90),  # cara de apoyo (0,19 × 0,10 m)
]
TEJUELA = [("tejuela", 4, 7, 288, 1.90)]  # tejuela refractaria (0,212 × 0,1117 m)

SPECS = {
    # color: color medio sRGB buscado; smooth: cuántos ladrillos se usan, los de cara más pareja (None = todos);
    # hue: cuánto del tono propio de cada ladrillo se conserva; contrast: el de la foto = 1;
    # face_px: ancho de cada recorte cuando la foto no tiene ladrillos sueltos; tone: variación de brillo entre piezas.
    "ladrilloVisto": dict(src="large_red_bricks", res="4k", families=LADRILLO, color=(186, 131, 107), hue=0.75, rough=0.90, contrast=0.6, smooth=26),
    "refractario": dict(src="concrete_floor", res="2k", families=TEJUELA, face_px=420, tone=0.07, px=1024, color=(214, 190, 158), hue=0.7, rough=0.93, contrast=0.85),
}


def srgb_to_lin(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def load(path):
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0


def faces(diff):
    """Rectángulos (x0, y0, x1, y1) de los ladrillos enteros de la foto: manchas de color de ladrillo separadas por la junta."""
    h, w = diff.shape[:2]
    k = w // 1024
    small = diff[::k, ::k]
    lin = srgb_to_lin(small)
    mask = np.log((lin[..., 0] + 0.02) / (lin[..., 2] + 0.02)) > 0.98  # ladrillo: mucho más rojo que azul; junta: arena clara
    mask = ndi.binary_opening(ndi.binary_closing(mask, iterations=2), iterations=4)
    lab, _ = ndi.label(mask)
    out = []
    for i, sl in enumerate(ndi.find_objects(lab)):
        y, x = sl
        bh, bw = y.stop - y.start, x.stop - x.start
        if y.start < 2 or x.start < 2 or y.stop > small.shape[0] - 2 or x.stop > small.shape[1] - 2:
            continue
        comp = lab[sl] == i + 1
        if comp.mean() < 0.80 or bh < 28 or bw < 40 or bw / bh > 3.3:  # más largo que eso: dos ladrillos pegados
            continue
        # Rectángulo interior: filas y columnas donde casi todo es ladrillo.
        rows, cols = np.where(comp.mean(axis=1) > 0.86)[0], np.where(comp.mean(axis=0) > 0.86)[0]
        if len(rows) < 20 or len(cols) < 30:
            continue
        out.append(((x.start + cols[0] + 1) * k, (y.start + rows[0] + 1) * k, (x.start + cols[-1]) * k, (y.start + rows[-1]) * k))
    return out


def crop_face(maps, rect, aspect, rng):
    """Recorte con la proporción de la cara, lo más grande que entra en el ladrillo, en una posición al azar."""
    x0, y0, x1, y1 = rect
    w, h = x1 - x0, y1 - y0
    cw, ch = (w, w / aspect) if w / h <= aspect else (h * aspect, h)
    ox = x0 + rng.random() * (w - cw)
    oy = y0 + rng.random() * (h - ch)
    return [m[int(oy):int(oy + ch), int(ox):int(ox + cw)] for m in maps]


def resize(img, w, h):
    return np.stack([np.asarray(Image.fromarray(img[..., c]).resize((w, h), Image.LANCZOS)) for c in range(img.shape[2])], axis=-1)


def build(name, spec, src_dir):
    base = os.path.join(src_dir, spec["src"])
    diff, nor, arm = (load(f"{base}_{m}_{spec['res']}.jpg") for m in ("diff", "nor_gl", "arm"))
    rng = np.random.default_rng(7)
    if "face_px" in spec:
        # Foto pareja, sin juntas: recortes al azar del tamaño de la pieza.
        fw, fh = spec["face_px"], int(spec["face_px"] / 1.9)
        rects = [(x, y, x + fw, y + fh) for x, y in zip(rng.integers(0, diff.shape[1] - fw, 220), rng.integers(0, diff.shape[0] - fh, 220))]
        # Se quedan los 28 más parejos: los que no agarran una mancha del piso de la foto.
        soft = ndi.gaussian_filter(diff.mean(axis=2), 9)
        rects = sorted(rects, key=lambda r: float(np.ptp(soft[r[1]:r[3], r[0]:r[2]])))[:28]
    else:
        rects = faces(diff)
    lum = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    ratio = lambda r: (r[2] - r[0]) / (r[3] - r[1])
    # Los ladrillos con menos pliegues primero: de lejos, una cara muy arrugada se lee como mancha.
    arrugas = lambda r: float((diff[r[1]:r[3], r[0]:r[2]] @ lum).std())
    longs = sorted((r for r in rects if ratio(r) > 1.75), key=arrugas)[: spec.get("smooth")]
    shorts = sorted((r for r in rects if ratio(r) <= 1.75), key=arrugas)[: spec.get("smooth")] or longs
    print(f"{name}: {len(rects)} piezas ({len(longs)} largas, {len(shorts)} cortas)")
    atlas = [np.zeros((SIZE, SIZE, 3), np.float32) for _ in range(3)]
    top = 0
    for family, cols, rows, cell_h, aspect in spec["families"]:
        pool = shorts if family == "punta" else longs
        order = [pool[i % len(pool)] for i in rng.permutation(max(len(pool), cols * rows))]
        cell_w = SIZE // cols
        in_h = cell_h - 2 * PAD
        in_w = min(cell_w - 2 * PAD, int(round(in_h * aspect)))
        for i in range(cols * rows):
            parts = crop_face([diff, nor, arm], order[i % len(order)], in_w / in_h, rng)
            parts[0] = parts[0] * (1 + spec.get("tone", 0) * rng.uniform(-1, 1))
            x, y = (i % cols) * cell_w, top + (i // cols) * cell_h
            for a, p in zip(atlas, parts):
                p = resize(p, in_w, in_h)
                p = np.pad(p, ((PAD, cell_h - in_h - PAD), (PAD, cell_w - in_w - PAD), (0, 0)), mode="edge")
                a[y:y + cell_h, x:x + cell_w] = p
        top += cell_h * rows
        print(f"  {family}: {cols}×{rows}, cara {in_w}×{in_h} px en celda {cell_w}×{cell_h}")
    assert top <= SIZE, top
    for a in atlas:
        a[top:] = a[top - 1:top]
    albedo, normal, orm = atlas
    # Color: el promedio va al buscado; cada ladrillo conserva su diferencia de brillo y una parte de su tono.
    lin = srgb_to_lin(albedo)
    target = srgb_to_lin(np.array(spec["color"], dtype=np.float32) / 255)
    y = np.maximum(lin @ lum, 1e-4)[..., None]
    mean = lin.reshape(-1, 3).mean(axis=0)
    rel = (lin / y) / (mean / (mean @ lum))
    hue = target / (target @ lum) * np.clip(rel, 1e-2, 1e2) ** spec["hue"]
    ym = float(y.mean())
    out = ym * (y / ym) ** spec["contrast"] * hue
    out *= target / out.reshape(-1, 3).mean(axis=0)
    v = normal * 2 - 1
    v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6)
    rough = np.clip(orm[..., 1] * spec["rough"] / float(orm[..., 1].mean()), 0.3, 1)
    return lin_to_srgb(out), (v + 1) / 2, np.stack([np.clip(orm[..., 0], 0, 1), rough, np.zeros_like(rough)], axis=-1)


def save(img, path, size, quality):
    """Guarda en `size` px; devuelve los KB."""
    im = Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8))
    im.resize((size, size), Image.LANCZOS).save(path, "WEBP", quality=quality, method=6)
    return os.path.getsize(path) // 1024


def main(src_dir, out_dir):
    for name, spec in SPECS.items():
        albedo, normal, orm = build(name, spec, src_dir)
        d = os.path.join(out_dir, name)
        os.makedirs(d, exist_ok=True)
        px = spec.get("px", 2048)
        kb = [
            save(albedo, f"{d}/albedo.webp", px, 80), save(albedo, f"{d}/albedo-512.webp", px // 2, 76),
            save(normal, f"{d}/normal.webp", px, 78), save(normal, f"{d}/normal-512.webp", px // 2, 74),
            save(orm, f"{d}/orm.webp", px // 2, 74), save(orm, f"{d}/orm-512.webp", px // 4, 72),
        ]
        print(f"  {kb} KB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

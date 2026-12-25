"""
Recursos del paisaje del visor 3D (bosque, árboles, pastos y suelos), a partir de fotos y modelos de Poly Haven (CC0).

Uso:
  python3 -I construir.py <carpeta con los mapas de 2k> <public/paisaje> [solo estas texturas PBR…]

En la carpeta de entrada van los mapas de 2k tal como se descargan de https://polyhaven.com (ver LEEME.md):
  - texturas: pine_bark, bark_bluegum, palm_tree_bark, forrest_ground_03, forrest_sand_01, rock_04 y red_dirt_mud_01
    (`<id>_diff_2k.jpg`, `<id>_nor_gl_2k.jpg`, `<id>_arm_2k.jpg`);
  - de los modelos, solo las hojas recortadas (`_diff_2k.jpg` y `_alpha_2k.jpg`): las ramitas de pino de pine_tree_01
    (twig), las hojas de shrub_04, shrub_03 e island_tree_02 (leaves), las matas de pasto de grass_medium_01 y los
    helechos de fern_02.

Salida, en <public/paisaje>:
  - <corteza-pino | corteza-eucalipto | corteza-palmera | suelo-bosque | suelo-arena | suelo-balasto | granito>/
    {albedo,normal,orm}[-512].webp
  - follaje-pino.webp, follaje-eucalipto.webp, follaje-arbusto.webp, pastos.webp: atlas de 2 × 2 variantes (RGBA)
    armadas con las hojas recortadas de las fotos; hoja-palmera.webp: la hoja pinnada del butiá (dibujada).
"""
import math
import os
import random
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PBR = {
    "corteza-pino": "pine_bark",
    "corteza-eucalipto": "bark_bluegum",
    "corteza-palmera": "palm_tree_bark",
    "suelo-bosque": "forrest_ground_03",
    "suelo-arena": "forrest_sand_01",
    "suelo-balasto": "red_dirt_mud_01",
    "granito": "rock_04",
}
CELL = 512
PAD = CELL // 2  # margen del lienzo de trabajo: lo que se pasa del cuadro se ajusta después con `fit`

# Punto de enganche de cada variante (píxeles del cuadro de 512): el visor apoya ahí la tarjeta sobre la rama o el suelo
# (src/components/configurator/landscape/atlas.ts repite estos valores).
PINE_ANCHORS = [(256, 500), (60, 330), (256, 280), (40, 200)]
EUCALYPTUS_ANCHOR = (256, 24)
SHRUB_ANCHOR = (256, 280)
GRASS_ANCHOR = (256, 508)


# ----------------------------------------------------------------------------------------------- utilidades


def components(mask, min_area):
    """Componentes conexas (4 vecinos) de una máscara chica: [(área, x0, y0, x1, y1, etiqueta)] y la imagen de etiquetas."""
    h, w = mask.shape
    labels = np.zeros(mask.shape, dtype=np.int32)
    out = []
    n = 0
    for y, x in zip(*[a.tolist() for a in np.nonzero(mask)]):
        if labels[y, x]:
            continue
        n += 1
        q = deque([(y, x)])
        labels[y, x] = n
        area, x0, x1, y0, y1 = 0, x, x, y, y
        while q:
            cy, cx = q.popleft()
            area += 1
            x0, x1, y0, y1 = min(x0, cx), max(x1, cx), min(y0, cy), max(y1, cy)
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not labels[ny, nx]:
                    labels[ny, nx] = n
                    q.append((ny, nx))
        if area >= min_area:
            out.append((area, x0, y0, x1 + 1, y1 + 1, n))
    out.sort(key=lambda t: -t[0])
    return out, labels


def elements(src, name, region=None, min_area=150, skip_full=True):
    """Recortes RGBA de cada hoja, ramita o mata del atlas `name` (se detectan solos por la transparencia)."""
    diff = Image.open(os.path.join(src, f"{name}_diff_2k.jpg")).convert("RGB")
    alpha = Image.open(os.path.join(src, f"{name}_alpha_2k.jpg")).convert("L")
    small = np.asarray(alpha.resize((512, 512), Image.BILINEAR)) > 110
    if region:
        x0, y0, x1, y1 = (v // 4 for v in region)
        m = np.zeros_like(small)
        m[y0:y1, x0:x1] = small[y0:y1, x0:x1]
        small = m
    comps, labels = components(small, min_area)
    out = []
    for area, x0, y0, x1, y1, lab in comps:
        if skip_full and (x1 - x0) * (y1 - y0) > 0.6 * 512 * 512:
            continue  # la zona opaca del atlas (corteza, piñas): no es una hoja
        own = Image.fromarray(((labels == lab) * 255).astype(np.uint8)).resize((2048, 2048), Image.NEAREST)
        own = own.filter(ImageFilter.MaxFilter(9))
        box = (x0 * 4, y0 * 4, x1 * 4, y1 * 4)
        rgba = diff.crop(box).convert("RGBA")
        a = np.minimum(np.asarray(alpha.crop(box)), np.asarray(own.crop(box)))
        rgba.putalpha(Image.fromarray(a))
        out.append(trim(rgba))
    return out


def trim(img):
    bbox = img.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox()
    return img.crop(bbox) if bbox else img


def main_axis(img):
    """Ángulo (grados, desde la vertical) del eje largo del recorte y sus dos extremos, con el método de momentos."""
    a = np.asarray(img.getchannel("A"), dtype=np.float32) / 255
    ys, xs = np.nonzero(a > 0.5)
    cx, cy = xs.mean(), ys.mean()
    cov = np.cov(np.stack([xs - cx, ys - cy]))
    vals, vecs = np.linalg.eigh(cov)
    vx, vy = vecs[:, 1]
    proj = (xs - cx) * vx + (ys - cy) * vy
    lo, hi = proj.argmin(), proj.argmax()
    return (cx, cy), (xs[lo], ys[lo]), (xs[hi], ys[hi])


def upright(img, base_end):
    """Gira el recorte para que su eje largo quede vertical, con `base_end` ("lo" o "hi", o "bottom"/"left") abajo."""
    c, p_lo, p_hi = main_axis(img)
    if base_end == "bottom":
        base, tip = (p_lo, p_hi) if p_lo[1] > p_hi[1] else (p_hi, p_lo)
    elif base_end == "left":
        base, tip = (p_lo, p_hi) if p_lo[0] < p_hi[0] else (p_hi, p_lo)
    else:
        raise ValueError(base_end)
    ang = math.degrees(math.atan2(tip[0] - base[0], -(tip[1] - base[1])))  # 0 = la punta arriba
    out = img.rotate(ang, resample=Image.BICUBIC, expand=True)
    return trim(out)


def place(canvas, elem, anchor, at, length, angle, tint=(1, 1, 1), flip=False):
    """
    Pega `elem` (recorte vertical con la base abajo al centro) en `canvas`: la base en `at`, girado `angle` grados
    (0 = hacia arriba, positivo = horario) y escalado para que mida `length` px. `tint` multiplica el color.
    """
    w, h = elem.size
    s = length / h
    e = elem.resize((max(1, int(w * s)), max(1, int(h * s))), Image.LANCZOS)
    if flip:
        e = e.transpose(Image.FLIP_LEFT_RIGHT)
    if tint != (1, 1, 1):
        r, g, b, a = e.split()
        r = r.point(lambda v: min(255, int(v * tint[0])))
        g = g.point(lambda v: min(255, int(v * tint[1])))
        b = b.point(lambda v: min(255, int(v * tint[2])))
        e = Image.merge("RGBA", (r, g, b, a))
    ew, eh = e.size
    ax, ay = ew * anchor[0], eh * anchor[1]
    rot = e.rotate(-angle, resample=Image.BICUBIC, expand=True)
    rw, rh = rot.size
    t = math.radians(angle)
    dx, dy = ax - ew / 2, ay - eh / 2
    # rotación horaria en coordenadas de imagen (y hacia abajo)
    nx, ny = dx * math.cos(t) - dy * math.sin(t), dx * math.sin(t) + dy * math.cos(t)
    px, py = rw / 2 + nx, rh / 2 + ny
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    layer.paste(rot, (int(round(at[0] - px)), int(round(at[1] - py))), rot)
    canvas.alpha_composite(layer)


def work_canvas():
    """Lienzo de trabajo del doble del cuadro; las coordenadas del cuadro se corren `PAD` (ver `at`)."""
    return Image.new("RGBA", (CELL * 2, CELL * 2), (0, 0, 0, 0))


def at(x, y):
    return (x + PAD, y + PAD)


def fit(big, anchor, margin=6, clip_bottom=False):
    """
    Pasa el lienzo de trabajo al cuadro de 512 sin cortar nada: el enganche `anchor` queda en su lugar y, si algo se sale del
    cuadro, se achica todo alrededor de ese punto hasta que entra. `clip_bottom`: lo que queda debajo de un enganche al pie del
    cuadro (la base de una mata, que va enterrada) se corta en vez de achicar.
    """
    bbox = big.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    ax, ay = anchor[0] + PAD, anchor[1] + PAD
    s = 1.0
    if bbox:
        lo, hi = PAD + margin, PAD + CELL - margin
        x0, y0, x1, y1 = bbox
        for p, a in ((x0, ax), (y0, ay)):
            lim = lo if a - lo > 1 else PAD  # un enganche pegado al borde (el pie de una mata) no deja margen
            if p < lim:
                s = min(s, (a - lim) / max(1e-6, a - p))
        for p, a in ((x1, ax), (y1, ay)) if not clip_bottom else ((x1, ax),):
            lim = hi if hi - a > 1 else PAD + CELL - 1
            if p > lim:
                s = min(s, (lim - a) / max(1e-6, p - a))
    if s >= 1:
        return big.crop((PAD, PAD, PAD + CELL, PAD + CELL))
    small = big.resize((max(1, round(big.width * s)), max(1, round(big.height * s))), Image.LANCZOS)
    out = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    out.paste(small, (round(anchor[0] - ax * s), round(anchor[1] - ay * s)))
    return out


def grade(img, sat=1.0, mul=(1, 1, 1)):
    """Ajuste de color de un recorte: saturación (1 = igual) y un multiplicador por canal."""
    arr = np.asarray(img, dtype=np.float32)
    rgb = arr[..., :3]
    lum = (rgb * np.array([0.3, 0.59, 0.11], dtype=np.float32)).sum(axis=-1, keepdims=True)
    rgb = (lum + (rgb - lum) * sat) * np.array(mul, dtype=np.float32)
    return Image.fromarray(np.concatenate([np.clip(rgb, 0, 255), arr[..., 3:]], axis=-1).astype(np.uint8), "RGBA")


def bleed(img, passes=24):
    """Rellena el color de los píxeles transparentes con el de sus vecinos: sin bordes oscuros al filtrar o achicar."""
    arr = np.asarray(img, dtype=np.float32)
    rgb, a = arr[..., :3], arr[..., 3:] / 255
    known = a > 0.02
    col = rgb * known
    wsum = known.astype(np.float32)
    for _ in range(passes):
        if wsum.min() > 0:
            break
        c2 = col.copy()
        w2 = wsum.copy()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            c2 += np.roll(col, (dy, dx), axis=(0, 1))
            w2 += np.roll(wsum, (dy, dx), axis=(0, 1))
        fill = (wsum == 0) & (w2 > 0)
        col = np.where(fill, c2, col)
        wsum = np.where(fill, w2, wsum)
    filled = np.where(wsum > 0, col / np.maximum(wsum, 1e-6), rgb.mean(axis=(0, 1)))
    rgb = np.where(known, rgb, filled)
    return Image.fromarray(np.concatenate([np.clip(rgb, 0, 255), arr[..., 3:]], axis=-1).astype(np.uint8), "RGBA")


def save_rgba(img, path):
    img = bleed(img)
    # exact: WebP guarda el color debajo de lo transparente (si no, lo "simplifica" y a la distancia aparecen bordes blancos)
    img.save(path, "WEBP", quality=88, alpha_quality=100, method=6, exact=True)
    small = bleed(img.resize((img.width // 2, img.height // 2), Image.LANCZOS))
    small.save(path.replace(".webp", "-512.webp"), "WEBP", quality=86, alpha_quality=100, method=6, exact=True)


def atlas(cells):
    out = Image.new("RGBA", (CELL * 2, CELL * 2), (0, 0, 0, 0))
    for i, c in enumerate(cells):
        out.paste(c, ((i % 2) * CELL, (i // 2) * CELL))
    return out


# ----------------------------------------------------------------------------------------------- follajes


def pine_cells(src, rnd):
    twigs = elements(src, "pine_tree_01_twig")[:2]
    a = upright(twigs[0], "bottom")
    b = upright(twigs[1], "left")
    pool = [a, b, a.transpose(Image.FLIP_LEFT_RIGHT), b.transpose(Image.FLIP_LEFT_RIGHT)]
    cells = []
    # 0: penacho hacia arriba (punta de rama); 1: rama de costado; 2: copa densa (centro); 3: rama baja, colgante
    specs = [
        dict(n=9, spread=(-62, 62), length=(250, 400)),
        dict(n=9, spread=(35, 118), length=(240, 400)),
        dict(n=14, spread=(-170, 170), length=(170, 250)),
        dict(n=8, spread=(70, 140), length=(250, 420)),
    ]
    for sp, base in zip(specs, PINE_ANCHORS):
        cv = work_canvas()
        twig_list = []
        for i in range(sp["n"]):
            ang = sp["spread"][0] + (sp["spread"][1] - sp["spread"][0]) * (i + rnd.random() * 0.8) / sp["n"]
            ln = rnd.uniform(*sp["length"]) * (1 - 0.25 * abs(ang - sum(sp["spread"]) / 2) / 180)
            depth = rnd.random()
            twig_list.append((depth, ang, ln))
        twig_list.sort()
        for depth, ang, ln in twig_list:
            k = 0.68 + 0.36 * depth  # las de atrás, más oscuras
            off = (rnd.uniform(-10, 10), rnd.uniform(-6, 6))
            place(cv, rnd.choice(pool), (0.5, 1.0), at(base[0] + off[0], base[1] + off[1]), ln, ang, (k, k * 1.02, k * 0.98))
        cells.append(fit(cv, base))
    return cells


def leaf_pool(src, name, region=None, green_only=False, min_area=150):
    out = []
    for e in elements(src, name, region, min_area):
        arr = np.asarray(e, dtype=np.float32)
        a = arr[..., 3] > 128
        if a.sum() < 400:
            continue
        r, g, b = (arr[..., i][a].mean() for i in range(3))
        if green_only and r > g * 0.98:
            continue  # hoja seca o rojiza
        h, w = e.size[1], e.size[0]
        if h < w:
            continue  # recorte acostado: tallos, no hojas
        out.append(upright(e, "bottom"))
    return out


def eucalyptus_cells(src, rnd):
    leaves = leaf_pool(src, "shrub_04", (0, 0, 1450, 2048), green_only=True)
    cells = []
    for v in range(4):
        cv = work_canvas()
        dr = ImageDraw.Draw(cv)
        # ramita que cae desde el enganche, de arriba al centro, y se va de costado (a un lado o al otro según la variante)
        side = 1 if v % 2 == 0 else -1
        drift = rnd.uniform(90, 150)
        pts = []
        for i in range(24):
            t = i / 23
            x = EUCALYPTUS_ANCHOR[0] + side * (drift * t ** 1.3 + 22 * math.sin(t * 2.6 + v))
            pts.append(at(x, EUCALYPTUS_ANCHOR[1] + 440 * t ** 1.1))
        drawn = []
        for i, (px, py) in enumerate(pts[2:], start=2):
            t = i / 23
            if i % 2 == 0:
                side = 1 if (i // 2) % 2 else -1
                ang = 180 + side * rnd.uniform(18, 46)  # hojas colgantes (péndulas)
                ln = rnd.uniform(150, 215) * (1 - 0.35 * t)
                drawn.append((rnd.random(), (px, py), ln, ang))
        dr.line(pts, fill=(118, 72, 58, 255), width=5)
        drawn.sort()
        for depth, pos, ln, ang in drawn:
            k = 0.74 + 0.3 * depth
            g = rnd.uniform(0.92, 1.06)
            place(cv, rnd.choice(leaves), (0.5, 1.0), pos, ln, ang, (k * 0.93, k * g, k * 1.04))
        # hoja adulta de eucalipto: verde oliva grisáceo, menos saturado que la del arbusto de la foto
        cells.append(grade(fit(cv, EUCALYPTUS_ANCHOR), sat=0.72, mul=(0.94, 0.98, 0.97)))
    return cells


def shrub_cells(src, rnd):
    leaves = leaf_pool(src, "island_tree_02_leaves", green_only=True) + leaf_pool(src, "shrub_03", green_only=True)
    cells = []
    for v in range(4):
        cv = work_canvas()
        center = SHRUB_ANCHOR
        items = []
        for i in range(46):
            ang = rnd.uniform(-150, 150)
            r = rnd.uniform(0, 120)
            pos = at(center[0] + math.sin(math.radians(ang)) * r * 0.9, center[1] - math.cos(math.radians(ang)) * r * 0.75)
            items.append((rnd.random(), pos, rnd.uniform(70, 125), ang + rnd.uniform(-25, 25)))
        items.sort()
        for depth, pos, ln, ang in items:
            k = 0.5 + 0.48 * depth
            place(cv, rnd.choice(leaves), (0.5, 1.0), pos, ln, ang, (k * 0.95, k, k * 0.92))
        # las hojas de la foto son de un verde amarillento muy vivo: más oscuro y menos saturado, como un arbusto a media sombra
        cells.append(grade(fit(cv, SHRUB_ANCHOR), sat=0.66, mul=(0.86, 0.9, 0.84)))
    return cells


def grass_cells(src, rnd):
    tufts = [e for e in elements(src, "grass_medium_01", (0, 1500, 2048, 2048)) if e.size[0] > 200 and e.size[1] > 150]
    ferns = [upright(e, "bottom") for e in elements(src, "fern_02")]
    cells = []

    def tuft_cell(img, tint, crop_base=0.0):
        if crop_base:
            img = trim(img.crop((0, 0, img.size[0], int(img.size[1] * (1 - crop_base)))))
        cv = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
        s = min(500 / img.size[0], 480 / img.size[1])
        e = img.resize((int(img.size[0] * s), int(img.size[1] * s)), Image.LANCZOS)
        if tint:
            r, g, b, a = e.split()
            r = r.point(lambda v: min(255, int(v * tint[0])))
            g = g.point(lambda v: min(255, int(v * tint[1])))
            b = b.point(lambda v: min(255, int(v * tint[2])))
            e = Image.merge("RGBA", (r, g, b, a))
        cv.alpha_composite(e, (GRASS_ANCHOR[0] - e.size[0] // 2, GRASS_ANCHOR[1] - e.size[1]))
        return cv

    cells.append(tuft_cell(tufts[0], None))
    cells.append(tuft_cell(tufts[min(1, len(tufts) - 1)], None))
    # helecho: tres a cinco frondas que salen del mismo punto
    cv = work_canvas()
    for i, ang in enumerate([-58, -30, 2, 28, 55]):
        place(cv, ferns[i % len(ferns)], (0.5, 1.0), at(GRASS_ANCHOR[0] + rnd.uniform(-8, 8), GRASS_ANCHOR[1]), rnd.uniform(380, 470), ang, (0.9, 0.95, 0.9))
    cells.append(grade(fit(cv, GRASS_ANCHOR, clip_bottom=True), sat=0.85, mul=(0.95, 0.97, 0.93)))
    # pasto seco (dunas y bordes): la misma mata en tono pajizo, sin la base (en la foto toca el borde y deja rayas)
    cells.append(grade(tuft_cell(tufts[min(2, len(tufts) - 1)], (1.55, 1.22, 0.78), crop_base=0.12), sat=0.8))
    print("matas de pasto:", [t.size for t in tufts[:4]])
    return cells


def palm_frond():
    """Hoja pinnada del butiá (Butia odorata): raquis al centro y folíolos finos en V. Textura de 256 × 1024 (dibujada)."""
    W, H, S = 256, 1024, 2
    img = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    rnd = random.Random(7)
    cx = W * S / 2
    for i in range(70):
        t = i / 69
        y = (60 + t * 900) * S
        for side in (-1, 1):
            ln = (118 - 40 * abs(t - 0.45) ** 1.6 * 2.2) * S * rnd.uniform(0.9, 1.04)
            ang = math.radians(rnd.uniform(48, 62))
            droop = rnd.uniform(0.0, 0.16)
            pts = []
            wid = []
            for k in range(9):
                u = k / 8
                x = cx + side * math.sin(ang) * ln * u
                yy = y - math.cos(ang) * ln * u + droop * ln * u * u
                pts.append((x, yy))
                wid.append((7.5 - 6 * u) * S)
            base = np.array([0.36, 0.45, 0.34]) * rnd.uniform(0.85, 1.12)
            for k in range(8):
                c = base * (0.85 + 0.3 * (k / 8))
                col = tuple(int(255 * min(1, v)) for v in c) + (255,)
                dr.line([pts[k], pts[k + 1]], fill=col, width=max(1, int(wid[k])))
    dr.line([(cx, 40 * S), (cx, 1000 * S)], fill=(150, 150, 110, 255), width=7 * S)
    return img.resize((W, H), Image.LANCZOS)


# ----------------------------------------------------------------------------------------------- texturas PBR


def export_pbr(src, ph_id, dst):
    os.makedirs(dst, exist_ok=True)
    diff = Image.open(os.path.join(src, f"{ph_id}_diff_2k.jpg")).convert("RGB")
    nor = Image.open(os.path.join(src, f"{ph_id}_nor_gl_2k.jpg")).convert("RGB")
    arm = np.asarray(Image.open(os.path.join(src, f"{ph_id}_arm_2k.jpg")).convert("RGB"))
    orm = Image.fromarray(np.stack([arm[..., 0], arm[..., 1], np.zeros_like(arm[..., 0])], axis=-1))
    for name, img, q in (("albedo", diff, 86), ("normal", nor, 92), ("orm", orm, 88)):
        for size, suf in ((1024, ""), (512, "-512")):
            img.resize((size, size), Image.LANCZOS).save(os.path.join(dst, f"{name}{suf}.webp"), "WEBP", quality=q, method=6)


def main(src, out, solo=()):
    os.makedirs(out, exist_ok=True)
    for name, ph_id in PBR.items():
        if solo and name not in solo:
            continue
        export_pbr(src, ph_id, os.path.join(out, name))
        print(name, "←", ph_id)
    if solo:
        return
    rnd = random.Random(2026)
    save_rgba(atlas(pine_cells(src, rnd)), os.path.join(out, "follaje-pino.webp"))
    save_rgba(atlas(eucalyptus_cells(src, rnd)), os.path.join(out, "follaje-eucalipto.webp"))
    save_rgba(atlas(shrub_cells(src, rnd)), os.path.join(out, "follaje-arbusto.webp"))
    save_rgba(atlas(grass_cells(src, rnd)), os.path.join(out, "pastos.webp"))
    save_rgba(palm_frond(), os.path.join(out, "hoja-palmera.webp"))
    total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(out) for f in fs)
    print("total", round(total / 1e6, 2), "MB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3:])

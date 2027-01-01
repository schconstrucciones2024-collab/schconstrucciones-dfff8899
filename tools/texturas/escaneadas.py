"""
Texturas escaneadas (fotos reales de materiales, CC0) para el visor 3D, a partir de Poly Haven (polyhaven.com).

Uso:
  python3 -I escaneadas.py <carpeta con los mapas 2k> <carpeta de trabajo PNG> [material ...]
  python3 -I export_webp.py <carpeta de trabajo PNG> ../../public/textures

En la carpeta de entrada van, por cada fuente, `<fuente>_diff.jpg`, `<fuente>_nor.png` (normal OpenGL) y `<fuente>_arm.jpg`
(R = oclusión, G = rugosidad, B = metal), descargados de https://api.polyhaven.com/files/<fuente> en 2k.
Las fuentes con `acg=True` son de ambientCG (https://ambientcg.com, también CC0): van los archivos de `<fuente>_2K-JPG.zip` tal cual.

Cada material se adapta al visor sin perder su identidad:
  - escala real: la muestra mide lo mismo que antes (1 m; pasto y arena 2 m, ver MATERIAL_TILE_M) y las maderas tienen la
    misma cantidad de tablas por muestra que MATERIAL_BOARDS (src/config/materials.ts), cortadas justo en las juntas;
  - sin costuras: donde la muestra no coincide con el tamaño de la foto se funde el borde con la continuación de la foto;
  - color y rugosidad: se igualan al color medio y la rugosidad media de la terminación (los mismos valores de siempre),
    conservando las variaciones de la foto.
Salida por material: albedo.png (sRGB), normal.png (OpenGL) y orm.png (R = oclusión, G = rugosidad, B = 0), de 1024 px.
"""
import os
import sys

import numpy as np
from PIL import Image

OUT = 1024
BLEND = 0.18  # fracción de la muestra que se funde en el borde cuando hay que cortar la foto

# fuente: nombre en Poly Haven; src_m: lado real de la foto (m); tile_m: lado de la muestra en el visor (m);
# boards: tablas por muestra (las maderas); rotate: la foto tiene las tablas verticales (se gira para medirlas);
# vertical: la muestra lleva las tablas verticales (se gira al final); color: color medio sRGB de la terminación;
# rough: rugosidad media; flatten: cuánto se suavizan las manchas grandes (0–1), para que no se note la repetición
# (flatten_px: desde qué tamaño, en px de la muestra de 1024; flatten_rough: lo mismo con la rugosidad, que en los metales se nota más que el color);
# hue: cuánto del tono propio de la foto se conserva (0.6);
# planks: la muestra se arma con esas tablas de la foto, enteras y sin juntas, una por fila;
# tiras: igual, pero de cada tabla de la foto se toma una tira de `ancho` metros a tamaño real, a todo el largo de la foto (`por_tabla`: cuántas
# tiras por tabla; `en_foto`: cuántas tablas tiene la foto). La junta no va en la imagen: la dibuja el visor, con su relieve (`junta` en pbr.ts). Salen de 2048 × 1024 px;
# veta: relieve sacado del dibujo de la veta (pendiente media), para las fotos en las que la madera salió casi plana;
# pintura: fibrocemento pintado. La madera solo presta el relieve de su veta, sin los nudos; el color es una pintura pareja que se oscurece apenas en lo hondo;
# origen: desde qué punto de la foto se recorta (fracción); repeat: veces que entra la muestra en cada lado de la imagen;
# contrast y rough_contrast: contraste del color y de la rugosidad respecto de la foto; relief: intensidad del relieve.
SPECS = {
    "pasto": dict(src="leafy_grass", src_m=2.0, tile_m=2.0, color=(76, 94, 43), rough=0.82),
    "arena": dict(src="sand_03", src_m=2.0, tile_m=2.0, color=(202, 191, 165), rough=0.95),
    # Hormigón visto: las vetas que deja el encofrado, sin roturas que se reconozcan al repetirse.
    "hormigon": dict(src="Concrete042A", acg=True, src_m=2.0, tile_m=2.0, color=(150, 150, 146), rough=0.80, flatten=0.6, hue=0.25),
    # Revoques, hormigón y membrana: la foto entera, a su tamaño. Cuanto más grande la muestra, menos se nota que se repite en una pared.
    # Revoque común fratasado: grano de arena y las vueltas del fratacho.
    "revoque": dict(src="Plaster001", acg=True, src_m=1.6, tile_m=1.6, color=(178, 170, 154), rough=0.94, flatten=0.9, flatten_px=60, hue=0.15, contrast=0.9, relief=1.3),
    "revoqueFino": dict(src="white_stucco", src_m=2.0, tile_m=2.0, color=(232, 228, 214), rough=0.90, flatten=0.5),
    "osb": dict(src="oriented_strand_board", src_m=2.51, tile_m=1.0, color=(194, 153, 87), rough=0.75),
    "ladrilloComun": dict(src="red_brick_03", src_m=1.0, tile_m=1.0, color=(176, 80, 52), rough=0.90),
    # Siding pintado: siete tablas de 14,3 cm a la vista con la veta en relieve. El solape entre tablas lo dibuja el visor.
    "sidingModerno": dict(src="hinoki_planks", src_m=1.89, en_foto=13, tiras=(2, 4, 6, 11, 0, 9, 2), ancho=1 / 7, pintura=0.12, veta=0.055, color=(206, 209, 213), rough=0.62, rough_contrast=0.5),
    # Piso: tablas de 12,5 cm, largas y parejas (la foto es de un piso flotante con veta de madera real).
    "pisoPino": dict(src="laminate_floor_03", src_m=2.08, tiras=range(11), ancho=0.125, rotate=True, color=(189, 152, 112), rough=0.55, hue=0.5, veta=0.02),
    # Machimbre y lambriz: el pino de la foto es más nudoso que el de una tabla elegida; los nudos se ven, pero no mandan.
    "machimbre": dict(src="hinoki_planks", src_m=1.89, en_foto=13, tiras=range(13), ancho=0.1, vertical=True, color=(214, 180, 136), rough=0.55, hue=0.5, contrast=0.8, veta=0.03),
    "lambriz": dict(src="hinoki_planks", src_m=1.89, en_foto=13, tiras=range(7), por_tabla=2, ancho=1 / 14, color=(221, 189, 146), rough=0.53, hue=0.5, contrast=0.8, veta=0.03),
    # Losa y mesada del parrillero: cemento alisado, parejo y apenas nublado.
    "hormigonLiso": dict(src="white_plaster_02", src_m=1.5, tile_m=1.5, color=(188, 185, 178), rough=0.62, flatten=0.55),
    # Chapa galvanizada lisa: los nervios del techo son geometría (roofMeshes.ts). Vetas a favor de la caída del agua.
    "chapaGalvanizada": dict(src="Metal055A", acg=True, src_m=2.0, tile_m=2.0, color=(196, 200, 203), rough=0.6, hue=0.25, contrast=0.45, relief=0.5, rough_contrast=0.3, flatten=0.8, flatten_rough=0.85, flatten_px=90),
    # Rollizos (pilotes redondos): madera curada a la intemperie, con sus grietas de secado. Una vuelta del pilote = una muestra.
    "rollizo": dict(src="rough_wood", src_m=0.5, tile_m=0.5, color=(143, 125, 93), rough=0.9, hue=0.45, flatten=0.35),
    # Tablas y tirantes de pino (deck, vigas): 8 tablas enteras de 2 m, sin juntas; cada pieza del visor usa una (veta.ts).
    "tablaPino": dict(src="wood_floor_worn", src_m=2.0, tile_m=2.0, planks=(1, 3, 4, 6, 7, 8, 10, 11), size=(2048, 1024), color=(182, 155, 121), rough=0.8, hue=0.45, contrast=0.8, flatten=0.45, veta=0.05),
    # Yeso pintado: una placa lisa, con apenas el relieve del rodillo y sin manchas (la foto es un revoque pintado con fisuras: se
    # recorta entre dos de ellas y se le baja mucho el relieve).
    "drywall": dict(src="PaintedPlaster017", acg=True, src_m=2.5, tile_m=0.5, repeat=2, origen=(0.47, 0.25), color=(236, 233, 226), rough=0.93, flatten=0.9, contrast=0.35, hue=0.1, relief=0.15, rough_contrast=0.3),
    # Membrana acrílica clara de la azotea.
    "membrana": dict(src="Concrete034", acg=True, src_m=3.0, tile_m=3.0, color=(225, 228, 224), rough=0.62, flatten=0.6, contrast=0.6, hue=0.1),
    "mesada": dict(src="Marble021", acg=True, src_m=2.4, tile_m=1.0, color=(212, 208, 200), rough=0.24, contrast=0.9, flatten=0.5, relief=0.0),
    # Apartado «Sistemas constructivos» y hoja de materiales.
    "sidingRustico": dict(src="WoodSiding009", acg=True, src_m=2.4, tile_m=1.0, boards=7, color=(128, 92, 62), rough=0.78, hue=0.5),
    "sidingAllwood": dict(src="WoodSiding009", acg=True, src_m=2.4, tile_m=1.0, boards=7, color=(196, 146, 84), rough=0.68, hue=0.5),
    "maderaEstructural": dict(src="wood_floor_worn", src_m=2.0, tile_m=1.0, planks=(1, 4, 6, 7, 8, 10), vertical=True, color=(206, 168, 108), rough=0.7, hue=0.45, flatten=0.4),
    "chaponPino": dict(src="wood_floor_worn", src_m=2.0, tile_m=1.0, boards=4, color=(208, 168, 106), rough=0.65, hue=0.45, flatten=0.4),
    "chaponEucalipto": dict(src="okoume_veneer", src_m=1.0, tile_m=1.0, color=(156, 104, 74), rough=0.71),
    "maderaPilote": dict(src="rough_wood", src_m=0.5, tile_m=0.5, repeat=2, color=(124, 110, 80), rough=0.88, hue=0.45, flatten=0.35),
    "ladrilloHueco": dict(src="clay_plaster", src_m=2.0, tile_m=1.0, color=(200, 112, 78), rough=0.84, contrast=1.4, hue=0.4),
    "chapa": dict(src="Metal055A", acg=True, src_m=2.0, tile_m=1.0, color=(83, 87, 92), rough=0.45, hue=0.2, contrast=0.35, relief=0.4, rough_contrast=0.3),
    # chapones (fenólico de eucalipto cepillado de la Rústica): placas enteras de 1,22 × 2,44 m, ver fenolico.py
}


def srgb_to_lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def load(path):
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0


LUM = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


def grade(lin, color, keep_hue=0.6):
    """
    Lleva el color medio (lineal) al de la terminación. El brillo de cada punto se escala igual; el tono va al de la
    terminación conservando una parte (`keep_hue`) de las diferencias de tono de la foto: así no aparecen tonos raros
    (por ejemplo nudos violetas) cuando la foto y la terminación tienen colores muy distintos.
    """
    target = srgb_to_lin(np.array(color, dtype=np.float32) / 255)
    lum = np.maximum(lin @ LUM, 1e-5)[..., None]
    mean = lin.reshape(-1, 3).mean(axis=0)
    rel = (lin / lum) / (mean / (mean @ LUM))  # tono de cada punto respecto del tono medio de la foto
    hue = (target / (target @ LUM)) * np.exp(keep_hue * np.log(np.clip(rel, 1e-3, 1e3)))
    out = lum * (target @ LUM) / float(lum.mean()) * hue
    return out * (target / np.maximum(out.reshape(-1, 3).mean(axis=0), 1e-5))


def periodic_blur(img, radius):
    """Desenfoque de caja (dos pasadas) que da la vuelta por los bordes: la textura sigue sin costuras."""
    out = img
    for _ in range(2):
        for axis in (0, 1):
            pad = np.concatenate([np.take(out, np.arange(-radius, 0), axis=axis), out, np.take(out, np.arange(0, radius + 1), axis=axis)], axis=axis)
            c = np.cumsum(pad, axis=axis, dtype=np.float64)
            n = out.shape[axis]
            hi = np.take(c, np.arange(2 * radius + 1, 2 * radius + 1 + n), axis=axis)
            lo = np.take(c, np.arange(0, n), axis=axis)
            out = ((hi - lo) / (2 * radius + 1)).astype(np.float32)
    return out


def board_layout(ao, normal, k=None):
    """Tablas horizontales: cantidad en toda la foto (la frecuencia dominante de las juntas, o `k` si se sabe) y fila de la primera junta."""
    h = ao.shape[0]
    # Las juntas son surcos: oclusión baja y normales que miran hacia arriba/abajo.
    profile = ao.mean(axis=1) - np.abs(normal[..., 1] - 0.5).mean(axis=1)
    spec = np.abs(np.fft.rfft(profile - profile.mean()))
    k = k or int(np.argmax(spec[3:41]) + 3)
    period = h / k
    offsets = np.arange(int(period))
    score = [profile[(o + np.arange(k) * period).astype(int) % h].sum() for o in offsets]
    return k, int(offsets[int(np.argmin(score))])


def periodic_crop(img, x0, y0, w, h):
    """Recorte de (w × h) px desde (x0, y0) de una foto que se repite sin costuras (da la vuelta por los bordes)."""
    ys = (y0 + np.arange(h)) % img.shape[0]
    xs = (x0 + np.arange(w)) % img.shape[1]
    return img[ys][:, xs]


def resize(img, w, h):
    chans = [Image.fromarray(img[..., c]).resize((w, h), Image.LANCZOS) for c in range(img.shape[2])]
    return np.stack([np.asarray(c, dtype=np.float32) for c in chans], axis=-1)


def seam_blend(img, size, axis):
    """`img` mide size + b en `axis`: el comienzo se funde con lo que sigue al final, así la muestra se repite sin corte."""
    b = img.shape[axis] - size
    if b <= 0:
        return img
    a = np.linspace(0, 1, b, dtype=np.float32)
    a = a * a * (3 - 2 * a)
    head = np.take(img, np.arange(b), axis=axis)
    tail = np.take(img, np.arange(size, size + b), axis=axis)
    shape = [1, 1, 1]
    shape[axis] = b
    a = a.reshape(shape)
    body = np.take(img, np.arange(size), axis=axis).copy()
    idx = [slice(None)] * 3
    idx[axis] = slice(0, b)
    # Fundido que conserva el contraste: una mezcla común de dos zonas distintas queda más lisa y se nota como una franja.
    mean = img.reshape(-1, img.shape[-1]).mean(axis=0)
    body[tuple(idx)] = mean + ((tail - mean) * (1 - a) + (head - mean) * a) / np.sqrt((1 - a) ** 2 + a**2)
    return body


def load_source(spec, src_dir):
    """Color, normal (OpenGL) y ARM de una fuente de Poly Haven o de ambientCG."""
    name = spec["src"]
    if spec.get("acg"):
        part = lambda m: os.path.join(src_dir, f"{name}_2K-JPG_{m}.jpg")
        diff, normal, rough = load(part("Color")), load(part("NormalGL")), load(part("Roughness"))
        ao = load(part("AmbientOcclusion"))[..., 0] if os.path.exists(part("AmbientOcclusion")) else np.ones_like(rough[..., 0])
        return diff, normal, np.stack([ao, rough[..., 0], np.zeros_like(ao)], axis=-1)
    nor_path = os.path.join(src_dir, f"{name}_nor.png")
    return (
        load(os.path.join(src_dir, f"{name}_diff.jpg")),
        load(nor_path if os.path.exists(nor_path) else os.path.join(src_dir, f"{name}_nor.jpg")),
        load(os.path.join(src_dir, f"{name}_arm.jpg")),
    )


def process(spec, src_dir):
    out = OUT // spec.get("repeat", 1)
    diff, normal, arm = load_source(spec, src_dir)
    if spec.get("rotate"):
        # Giro de 90° (antihorario): las normales giran igual (x, y) → (−y, x).
        diff, normal, arm = (np.rot90(m, 1).copy() for m in (diff, normal, arm))
        nx, ny = normal[..., 0] * 2 - 1, normal[..., 1] * 2 - 1
        normal[..., 0], normal[..., 1] = (-ny + 1) / 2, (nx + 1) / 2
        # Lo que eran tablas verticales quedó horizontal; si la muestra las pide verticales se vuelven a girar al final.
    h, w = diff.shape[:2]
    px_per_m = w / spec["src_m"]
    stack = np.concatenate([diff, normal, arm], axis=-1)

    if "tiras" in spec:
        # De cada tabla de la foto, una o más tiras a tamaño real que no llegan a sus juntas; la foto ya se repite a lo largo.
        k, y0 = board_layout(arm[..., 0], normal, spec.get("en_foto"))
        ancho, alto = spec.get("size", (2048, 1024))
        por, tabla = spec.get("por_tabla", 1), h / k
        # si la tira llega hasta la junta, se toma un poco más angosta
        tira = min(spec["ancho"] * px_per_m, tabla * 0.92 / por)
        filas = [y0 + (i + 0.5) * tabla + (j + 0.5 - por / 2) * tira - tira / 2 for i in spec["tiras"] for j in range(por)]
        cortes = [round(alto * i / len(filas)) for i in range(len(filas) + 1)]
        part = np.concatenate(
            [resize(periodic_crop(stack, 0, int(round(y)), w, int(round(tira))), ancho, cortes[r + 1] - cortes[r]) for r, y in enumerate(filas)], axis=0
        )
        info = f"{len(filas)} tiras de {spec['ancho'] * 100:.1f} cm de {k} tablas de {spec['src_m'] / k * 100:.1f} cm: {len(filas) * spec['ancho']:.3f} × {spec['src_m']} m"
    elif "planks" in spec:
        # Cada fila de la muestra es una tabla entera de la foto, sin su junta: la pieza del visor que la usa no muestra cortes.
        k, y0 = board_layout(arm[..., 0], normal)
        n = len(spec["planks"])
        ancho, alto = spec.get("size", (OUT, OUT))
        board_px = h / k
        trim = board_px * 0.06
        cortes = [round(alto * i / n) for i in range(n + 1)]
        largo = int(round(w * spec["tile_m"] / spec["src_m"]))
        rows = [
            resize(periodic_crop(stack, 0, int(round(y0 + i * board_px + trim)), largo, int(round(board_px - 2 * trim))), ancho, cortes[r + 1] - cortes[r])
            for r, i in enumerate(spec["planks"])
        ]
        part = np.concatenate(rows, axis=0)
        info = f"{n} tablas enteras de {k} ({spec['src_m'] / k * 100:.1f} cm de ancho), una por fila"
    elif "boards" in spec:
        k, y0 = board_layout(arm[..., 0], normal)
        n = spec["boards"]
        board_px = h / k
        crop_h = int(round(n * board_px))
        # Escala pareja: cada tabla de la foto pasa a medir lo que mide en el visor (tile_m / n).
        scale = (OUT / n) / board_px
        crop_w = int(round(OUT / scale))
        extra = int(round(crop_w * BLEND))
        part = periodic_crop(stack, 0, y0, crop_w + extra, crop_h)
        part = resize(part, OUT + int(round(extra * scale)), OUT)
        part = seam_blend(part, OUT, axis=1)
        info = f"{k} tablas en la foto ({spec['src_m'] / k * 100:.1f} cm) → {n} por muestra ({spec['tile_m'] / n * 100:.1f} cm)"
    elif abs(spec["src_m"] - spec["tile_m"]) < 1e-6:
        part = resize(stack, out, out)
        info = "misma escala que la foto"
    else:
        crop = int(round(spec["tile_m"] * px_per_m))
        extra = int(round(crop * BLEND))
        ox, oy = spec.get("origen", (0, 0))
        part = periodic_crop(stack, int(ox * w), int(oy * h), crop + extra, crop + extra)
        size = int(round(out * (crop + extra) / crop))
        part = resize(part, size, size)
        part = seam_blend(seam_blend(part, out, axis=1), out, axis=0)
        info = f"recorte de {spec['tile_m']} m de una foto de {spec['src_m']} m"

    part = np.tile(part, (max(1, OUT // part.shape[0]), max(1, OUT // part.shape[1]), 1))
    diff, normal, arm = part[..., 0:3], part[..., 3:6], part[..., 6:9]
    if spec.get("vertical"):
        # Tablas verticales: se gira la muestra 90° (horario); las normales giran igual (x, y) → (y, −x).
        diff, arm = np.rot90(diff, -1), np.rot90(arm, -1)
        normal = np.rot90(normal, -1).copy()
        nx, ny = normal[..., 0] * 2 - 1, normal[..., 1] * 2 - 1
        normal[..., 0], normal[..., 1] = (ny + 1) / 2, (-nx + 1) / 2
    lin = srgb_to_lin(np.clip(diff, 0, 1))
    if spec.get("flatten"):
        # Manchas grandes (por defecto, más de 1/6 de la muestra): se reducen dividiendo por un promedio local que da la vuelta
        # por los bordes.
        local = periodic_blur(lin, spec.get("flatten_px", OUT // 6))
        lin = lin * (lin.reshape(-1, 3).mean(axis=0) / np.maximum(local, 1e-4)) ** spec["flatten"]
    if spec.get("contrast"):
        mean = lin.reshape(-1, 3).mean(axis=0)
        lin = np.clip(mean + (lin - mean) * spec["contrast"], 1e-4, 1)
    # cuánto más clara u oscura es la madera en cada punto que alrededor: lo oscuro de la veta está más hondo
    veta = (lin @ LUM / np.maximum(periodic_blur(lin, 24) @ LUM, 1e-4))[..., None] if spec.get("veta") else None
    nudo = 0.0
    if "pintura" in spec:
        # El fibrocemento copia la veta de una tabla, no sus nudos: donde la madera tiene uno, la superficie queda lisa.
        mancha = periodic_blur(lin, 5) @ LUM / np.maximum(periodic_blur(lin, 32) @ LUM, 1e-4)
        nudo = np.clip(periodic_blur((mancha < 0.86).astype(np.float32)[..., None], 9) * 6, 0, 1)
        veta = 1 + (veta - 1) * (1 - nudo)
        # la veta se ve por el relieve: en lo hondo la pintura queda apenas más oscura
        lin = np.repeat(1 + spec["pintura"] * np.clip(veta - 1, -1, 0.5), 3, axis=-1)
    albedo = lin_to_srgb(grade(lin, spec["color"], spec.get("hue", 0.6)))
    # Normal: se renormaliza después de escalar y fundir.
    v = normal * 2 - 1
    v[..., :2] *= spec.get("relief", 1) * (1 - nudo)
    if spec.get("veta"):
        alto = periodic_blur(veta, 1)[..., 0]
        dx, dy = (np.roll(alto, -1, 1) - np.roll(alto, 1, 1)), (np.roll(alto, 1, 0) - np.roll(alto, -1, 0))
        fuerza = spec["veta"] / max(float(np.sqrt((dx**2 + dy**2).mean())), 1e-6)
        v[..., 0] -= np.clip(dx * fuerza, -0.5, 0.5)
        v[..., 1] -= np.clip(dy * fuerza, -0.5, 0.5)
    v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6)
    normal = (v + 1) / 2
    if spec.get("flatten_rough"):
        media = periodic_blur(arm[..., 1:2], spec.get("flatten_px", OUT // 6))[..., 0]
        arm = np.stack([arm[..., 0], arm[..., 1] * (arm[..., 1].mean() / np.maximum(media, 1e-3)) ** spec["flatten_rough"], arm[..., 2]], axis=-1)
    rough = arm[..., 1] / max(float(arm[..., 1].mean()), 1e-3)
    rough = np.clip((1 + (rough - 1) * spec.get("rough_contrast", 1)) * spec["rough"], 0.04, 1)
    orm = np.stack([np.clip(arm[..., 0], 0, 1), rough, np.zeros_like(rough)], axis=-1)
    return albedo, normal, orm, info


def save(img, path):
    Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path)


def main(src_dir, out_dir, only):
    for kind, spec in SPECS.items():
        if only and kind not in only:
            continue
        albedo, normal, orm, info = process(spec, src_dir)
        d = os.path.join(out_dir, kind)
        os.makedirs(d, exist_ok=True)
        save(albedo, os.path.join(d, "albedo.png"))
        save(normal, os.path.join(d, "normal.png"))
        save(orm, os.path.join(d, "orm.png"))
        print(f"{kind}: {spec['src']} · {info}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], set(sys.argv[3:]))

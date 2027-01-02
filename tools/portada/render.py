"""Genera las imágenes de la portada. Uso:

  python render.py <salida> <formato ancho|alto> <ancho px> <alto px> <muestras> <p> [<p> …]

Cada `p` (0 a 1) deja `<salida>/<formato>-<p*1000>.png` (la escena sobre fondo transparente) y `…-cielo.png` (solo el cielo).
Del primero y del último, donde las letras van metidas en la escena, deja además `…-obra.png` (la escena sin los árboles del fondo) y, del
primero, `…-monte.png` (solo esos árboles): las letras quedan entre el monte y la casa, y se leen enteras.
Lo que ya está hecho no se repite: si se corta, se vuelve a correr igual y sigue donde quedó (FORZAR=1 rehace todo; SOLOCAPAS=1 hace nada
más que las capas del primero y del último).
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import escena  # noqa: E402

salida, formato, w, h, muestras, *ps = sys.argv[1:]
os.makedirs(salida, exist_ok=True)
t0 = time.time()
E = escena.Escena(pasto=float(os.environ.get("PASTO", "1")), ambiente=os.environ.get("AMBIENTE", "1") == "1")
s = bpy.context.scene
s.render.engine = "CYCLES"
s.cycles.device = "CPU"
s.cycles.samples = int(muestras)
s.cycles.use_adaptive_sampling = True
s.cycles.adaptive_threshold = 0.03
s.cycles.use_denoising = True
s.cycles.denoiser = "OPENIMAGEDENOISE"
s.cycles.max_bounces = 6
s.cycles.diffuse_bounces = 3
s.cycles.glossy_bounces = 3
s.cycles.transparent_max_bounces = 16
s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
s.cycles.sample_clamp_indirect = 4.0
s.render.use_persistent_data = False
s.render.resolution_x, s.render.resolution_y = int(w), int(h)
s.render.film_transparent = True
s.render.image_settings.file_format = "PNG"
s.render.image_settings.color_mode = "RGBA"
s.render.image_settings.color_depth = "8"
s.view_settings.view_transform = "AgX"
s.view_settings.look = "AgX - Medium High Contrast"
if os.environ.get("HILOS"):
    s.render.threads_mode = "FIXED"
    s.render.threads = int(os.environ["HILOS"])
print("escena lista", round(time.time() - t0, 1), "s; pastos", getattr(E, "pastos", 0), flush=True)


def capas(p, base):
    """Las capas del primer y del último cuadro. De la que va sin árboles solo se usa la transparencia: no hace falta que la luz rebote."""
    arboles = [o for o in bpy.data.objects if o.get("monte")]
    resto = [o for o in bpy.data.objects if o.type == "MESH" and not o.get("monte") and o.visible_camera]
    c = s.cycles
    for nombre, tapados, n, rebotes in (("obra", arboles, 24, 0), ("monte", resto, int(muestras), c.max_bounces)):
        ruta = f"{base}-{nombre}.png"
        if (nombre == "monte" and p > 0) or (os.path.exists(ruta) and not os.environ.get("FORZAR")):
            continue
        antes = c.samples, c.max_bounces, c.use_denoising, c.use_adaptive_sampling
        c.samples, c.max_bounces, c.use_denoising, c.use_adaptive_sampling = n, rebotes, rebotes > 0, rebotes > 0
        for o in tapados:
            o.visible_camera = False
        s.render.filepath = ruta
        bpy.ops.render.render(write_still=True)
        for o in tapados:
            o.visible_camera = True
        c.samples, c.max_bounces, c.use_denoising, c.use_adaptive_sampling = antes


solo_cielo = os.environ.get("CIELO", "1") == "1"
solo_capas = bool(os.environ.get("SOLOCAPAS"))
sufijo = "-cielo.png" if os.environ.get("SOLOCIELO") else ".png"
for p in ps:
    p = float(p)
    t1 = time.time()
    base = os.path.join(salida, f"{formato}-{round(p * 1000):04d}")
    hecho = solo_capas or (not os.environ.get("FORZAR") and os.path.exists(base + sufijo))
    if hecho and p not in (0, 1):
        continue
    E.poner(p, formato, float(os.environ["LUZ"]) if os.environ.get("LUZ") else None)
    if p in (0, 1):
        capas(p, base)
    if hecho:
        continue
    s.render.filepath = base + ".png"
    if not os.environ.get("SOLOCIELO"):
        bpy.ops.render.render(write_still=True)
        print(f"p={p} {time.time() - t1:.1f} s", flush=True)
    if solo_cielo:
        ocultos = [o for o in bpy.data.objects if o.type in ("MESH", "LIGHT") and not o.hide_render]
        for o in ocultos:
            o.hide_render = True
        s.render.film_transparent = False
        n = s.cycles.samples
        s.cycles.samples = 4
        s.cycles.use_denoising = False
        s.render.filepath = s.render.filepath.replace(".png", "-cielo.png")
        bpy.ops.render.render(write_still=True)
        s.cycles.samples = n
        s.cycles.use_denoising = True
        s.render.film_transparent = True
        for o in ocultos:
            o.hide_render = False
print("total", round(time.time() - t0, 1), flush=True)

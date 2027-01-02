"""Pasa los cuadros de Blender a las imágenes que usa la portada.

  python3 -I convertir.py <carpeta de cuadros>        (Pillow 11.3 o más nuevo, por el AVIF)

Por cada formato (ancho y alto) deja en public/portada:
  <formato>-<p>.avif         cuadro completo (cielo + obra), para la secuencia
  <formato>-<p>.webp         uno de cada dos, para los navegadores que no abren AVIF
  <formato>-cielo-0.webp     lo que queda detrás de las letras en la primera pantalla: el cielo y los árboles del fondo, y
  <formato>-casa-<p>.webp    lo que queda adelante, recortado con transparencia: la casa y el terreno del primer y del último cuadro
y en src/config/portada.json la lista de cuadros que hay. Solo rehace lo que falta o lo que cambió, y borra lo que ya no se usa.
"""
import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image, ImageChops, ImageOps

ORIGEN = sys.argv[1]
RAIZ = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
DESTINO = os.path.join(RAIZ, "public", "portada")
# Calidad del AVIF y del WebP de la secuencia, y del cielo y la obra que se ven quietos.
AVIF = {"ancho": 58, "alto": 56}
WEBP = {"ancho": 58, "alto": 56}
CIELO, OBRA = 76, {"ancho": 60, "alto": 62}
EXTREMOS = (0, 1000)
# Cuánto más grande es la capa de atrás y desde qué altura crece: la página la corre con el mouse y no tiene que asomar su final.
# Van con el `scale` y el `transform-origin` de .portada-fondo en portada.css, que la dejan justo sobre los cuadros de la secuencia.
AIRE, DESDE = 0.02, 0.84


def png(formato, p, que=""):
    return os.path.join(ORIGEN, f"{formato}-{p:04d}{que}.png")


def con_aire(im):
    """La misma imagen con un borde espejado alrededor, del mismo tamaño en píxeles."""
    w, h = im.size
    mx, my = round(w * AIRE / 2), round(h * AIRE * DESDE)
    lienzo = Image.new("RGB", (w + 2 * mx, h + round(h * AIRE)))
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            parte = ImageOps.mirror(im) if i else im
            lienzo.paste(ImageOps.flip(parte) if j else parte, (mx + i * w, my + j * h))
    return lienzo.resize((w, h), Image.LANCZOS)


def hace(tarea):
    """Una imagen: (archivo, formato, p, qué lleva, ajustes)."""
    nombre, formato, p, que, ajustes = tarea
    ruta = os.path.join(DESTINO, nombre)
    partes = {"cielo": ("-cielo", "-monte"), "obra": ("", "-obra"), "todo": ("-cielo", "")}[que]
    origen = [png(formato, p, x) for x in partes]
    if os.path.exists(ruta) and os.path.getmtime(ruta) >= max(os.path.getmtime(o) for o in origen):
        return nombre, os.path.getsize(ruta)
    im, otra = (Image.open(o).convert("RGBA") for o in origen)
    if que == "obra":
        # Sin los árboles del fondo donde se recortan contra el cielo; los que tapan un médano se quedan en su lugar.
        im.putalpha(ImageChops.darker(im.getchannel("A"), otra.getchannel("A")))
    else:
        im.alpha_composite(otra)
        im = im.convert("RGB")
        if que == "cielo":
            im = con_aire(im)
    im.save(ruta, "AVIF" if nombre.endswith(".avif") else "WEBP", **ajustes)
    return nombre, os.path.getsize(ruta)


if __name__ == "__main__":
    os.makedirs(DESTINO, exist_ok=True)
    medidas, cuadros, respaldo, tareas = {}, {}, {}, []
    for formato in ("ancho", "alto"):
        ps = sorted(int(m.group(1)) for f in os.listdir(ORIGEN) if (m := re.fullmatch(formato + r"-(\d{4})\.png", f)))
        ps = [p for p in ps if os.path.exists(png(formato, p, "-cielo"))]
        medidas[formato] = list(Image.open(png(formato, ps[0])).size)
        cuadros[formato] = [p for p in ps if p]
        # De atrás para adelante, así el último queda siempre.
        respaldo[formato] = cuadros[formato][::-2][::-1]
        tareas.append((f"{formato}-cielo-0.webp", formato, 0, "cielo", {"quality": CIELO, "method": 6}))
        for p in EXTREMOS:
            tareas.append((f"{formato}-casa-{p}.webp", formato, p, "obra", {"quality": OBRA[formato], "alpha_quality": 80, "method": 6}))
        tareas += [(f"{formato}-{p}.avif", formato, p, "todo", {"quality": AVIF[formato], "speed": 4}) for p in cuadros[formato]]
        tareas += [(f"{formato}-{p}.webp", formato, p, "todo", {"quality": WEBP[formato], "method": 6}) for p in respaldo[formato]]

    with ProcessPoolExecutor(int(os.environ.get("PROCESOS", os.cpu_count() or 1))) as grupo:
        peso = dict(grupo.map(hace, tareas))
    for f in os.listdir(DESTINO):
        if re.fullmatch(r"(ancho|alto)-(cielo-|casa-)?\d+\.(webp|avif)", f) and f not in peso:
            os.remove(os.path.join(DESTINO, f))
    with open(os.path.join(RAIZ, "src", "config", "portada.json"), "w", encoding="utf8") as h:
        json.dump({"medidas": medidas, "cuadros": cuadros, "respaldo": respaldo}, h, separators=(", ", ": "))
        h.write("\n")

    for formato in medidas:
        suma = lambda patron: round(sum(v for k, v in peso.items() if re.fullmatch(patron, k)) / 1024)
        print(formato, "secuencia AVIF", suma(formato + r"-\d+\.avif"), "KB; respaldo WebP", suma(formato + r"-\d+\.webp"), "KB;",
              "primera vista", suma(formato + r"-(cielo|casa)-0\.webp"), "KB; final", suma(formato + r"-casa-1000\.webp"), "KB;",
              len(cuadros[formato]), "y", len(respaldo[formato]), "cuadros")

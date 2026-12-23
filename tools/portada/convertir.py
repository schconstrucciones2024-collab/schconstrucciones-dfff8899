"""Pasa los cuadros de Blender a las imágenes que usa la portada.

  python3 -I convertir.py <carpeta de cuadros>

Por cada formato (ancho y alto) deja en public/portada:
  <formato>-<p>.webp         cuadro completo (cielo + obra), para la secuencia
  <formato>-cielo-<p>.webp   solo el cielo, y
  <formato>-casa-<p>.webp    la obra recortada con transparencia: del primer y del último cuadro, para poner las letras en el medio
y en src/config/portada.json la lista de cuadros que hay.
"""
import json
import os
import re
import sys

from PIL import Image

ORIGEN = sys.argv[1]
RAIZ = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
DESTINO = os.path.join(RAIZ, "public", "portada")
CALIDAD = {"ancho": 60, "alto": 58}
EXTREMOS = (0, 1000)
os.makedirs(DESTINO, exist_ok=True)


def guarda(im, nombre, **op):
    ruta = os.path.join(DESTINO, nombre)
    im.save(ruta, "WEBP", method=6, **op)
    return os.path.getsize(ruta)


lista, medidas, peso = {}, {}, {}
for formato in ("ancho", "alto"):
    ps = sorted(int(m.group(1)) for f in os.listdir(ORIGEN) if (m := re.fullmatch(formato + r"-(\d{4})\.png", f)))
    ps = [p for p in ps if os.path.exists(os.path.join(ORIGEN, f"{formato}-{p:04d}-cielo.png"))]
    lista[formato] = ps
    for p in ps:
        obra = Image.open(os.path.join(ORIGEN, f"{formato}-{p:04d}.png")).convert("RGBA")
        cielo = Image.open(os.path.join(ORIGEN, f"{formato}-{p:04d}-cielo.png")).convert("RGBA")
        medidas[formato] = list(obra.size)
        q = CALIDAD[formato]
        if p in EXTREMOS:
            peso[formato, "capas"] = peso.get((formato, "capas"), 0) + guarda(cielo.convert("RGB"), f"{formato}-cielo-{p}.webp", quality=72)
            peso[formato, "capas"] += guarda(obra, f"{formato}-casa-{p}.webp", quality=54, alpha_quality=80)
        if p != 0:
            cielo.alpha_composite(obra)
            peso[formato, "secuencia"] = peso.get((formato, "secuencia"), 0) + guarda(cielo.convert("RGB"), f"{formato}-{p}.webp", quality=q)
with open(os.path.join(RAIZ, "src", "config", "portada.json"), "w", encoding="utf8") as h:
    json.dump({"medidas": medidas, "cuadros": {f: [p for p in ps if p] for f, ps in lista.items()}}, h, separators=(", ", ": "))
    h.write("\n")
for k, v in peso.items():
    print(*k, round(v / 1024), "KB")
print({f: len(v) for f, v in lista.items()})

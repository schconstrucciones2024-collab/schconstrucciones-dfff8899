"""Baja de Poly Haven (CC0) los cielos, texturas y modelos que usan la portada y las ilustraciones de los servicios.

  python recursos.py <carpeta>

Deja `<carpeta>/hdri`, `<carpeta>/tex` y `<carpeta>/mod`. Después hay que pasarle esa carpeta a Blender en la variable RECURSOS.
Son unos 760 MB (solo el pino pesa 570): no van en el repositorio. Autores y licencia: LEEME.md.
"""
import concurrent.futures
import hashlib
import json
import os
import sys
import urllib.request

API = "https://api.polyhaven.com/files/"
AGENTE = {"User-Agent": "asset-download/1.0"}

CIELOS = ["qwantani_sunrise_puresky", "qwantani_morning_puresky", "qwantani_late_afternoon_puresky", "qwantani_sunset_puresky", "qwantani_dusk_2_puresky"]
TEXTURAS = {"coast_sand_01": "4k", "sand_03": "2k"}
MODELOS = [
    "grass_medium_01", "pine_tree_01",
    # la casa habitada
    "Sofa_01", "WoodenTable_01", "dining_chair_02", "potted_plant_01", "outdoor_table_chair_set_01",
    # la cocina de la página de mobiliario
    "wooden_bowl_01", "ceramic_vase_01", "ceramic_vase_02",
]


def pide(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=AGENTE), timeout=300)


def archivos(id_):
    with pide(API + id_) as r:
        return json.load(r)


def baja(ruta, dato):
    if os.path.exists(ruta) and os.path.getsize(ruta) == dato["size"]:
        return
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with pide(dato["url"]) as r:
        contenido = r.read()
    if hashlib.md5(contenido).hexdigest() != dato["md5"]:
        raise RuntimeError(f"{ruta}: el archivo llegó dañado")
    with open(ruta, "wb") as h:
        h.write(contenido)
    print(ruta, round(len(contenido) / 1e6, 1), "MB", flush=True)


def main(carpeta):
    lista = []
    for id_ in CIELOS:
        lista.append((f"{carpeta}/hdri/{id_}_4k.hdr", archivos(id_)["hdri"]["4k"]["hdr"]))
    for id_, res in TEXTURAS.items():
        d = archivos(id_)
        for mapa in ("Diffuse", "Displacement"):
            lista.append((f"{carpeta}/tex/{id_}/{mapa.lower()}.jpg", d[mapa][res]["jpg"]))
    for id_ in MODELOS:
        blend = archivos(id_)["blend"]["1k"]["blend"]
        lista.append((f"{carpeta}/mod/{id_}/{id_}.blend", blend))
        lista += [(f"{carpeta}/mod/{id_}/{nombre}", dato) for nombre, dato in blend.get("include", {}).items()]
    with concurrent.futures.ThreadPoolExecutor(6) as grupo:
        list(grupo.map(lambda x: baja(*x), lista))


if __name__ == "__main__":
    main(sys.argv[1])

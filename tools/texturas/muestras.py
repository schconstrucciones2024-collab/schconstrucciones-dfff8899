"""
Muestras chicas de los materiales de las paredes, para la lista de capas de "Sistemas constructivos".

  python3 tools/texturas/muestras.py

Lee public/textures/<material>/albedo-512.webp y deja muestra.webp (112 px) al lado. No agrega recursos: salen de las mismas texturas.
"""
import os

from PIL import Image

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TEXTURAS = os.path.join(RAIZ, "public", "textures")
# Parte de la textura que se ve en la muestra: con las piezas grandes (ladrillos, tablas) hace falta más para reconocerlas.
PARTE = {"ladrilloHueco": 0.8, "ladrilloComun": 0.8, "sidingModerno": 0.6, "sidingAllwood": 0.6, "chapa": 0.6, "machimbre": 0.7}

for material in [
    "drywall", "chaponPino", "chaponEucalipto", "machimbre", "maderaEstructural", "lanaVidrio", "osb", "membrana", "sidingModerno",
    "sidingAllwood", "chapa", "ladrilloHueco", "ladrilloComun", "revoque", "revoqueFino", "hormigon",
]:
    img = Image.open(os.path.join(TEXTURAS, material, "albedo-512.webp")).convert("RGB")
    lado = round(min(img.size) * PARTE.get(material, 0.45))
    destino = os.path.join(TEXTURAS, material, "muestra.webp")
    img.crop((0, 0, lado, lado)).resize((112, 112), Image.LANCZOS).save(destino, "WEBP", quality=78, method=6)
    print(material, os.path.getsize(destino))

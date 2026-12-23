"""Prepara la tipografía del sitio (Saira, licencia SIL OFL 1.1).

  python3 -I saira.py <Saira[wdth,wght].ttf>

1. Recorta la fuente variable a las letras que usa la web        ->  public/saira-latin.woff2
2. Mide cuánto avanza cada mayúscula en cada ancho de la fuente  ->  src/config/sairaAnchos.json
   Con esa tabla `src/lib/titular.ts` calcula, sin navegador, el ancho que hace que cada renglón de un titular mida lo mismo.

La fuente original está en https://github.com/google/fonts/tree/main/ofl/saira (Omnibus-Type).
Necesita: pip install fonttools brotli uharfbuzz
"""
import json
import os
import sys

import uharfbuzz as hb
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

RAIZ = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
ORIGEN = sys.argv[1]
# Paradas del eje de ancho donde la fuente tiene dibujos maestros: entre una y otra todo cambia en línea recta.
ANCHOS = [50, 75, 100, 125]
PESO = 700
LETRAS = "áéíóúüñÁÉÍÓÚÜÑ¿¡ªº°·«»²³½¼¾×±©®çãõâêôàÇÃÕÂÊÔÀ–—‘’“”•…€→←↑↓−\u00a0\u202f"
MAYUSCULAS = "ABCDEFGHIJKLMNÑOPQRSTUVWXYZÁÉÍÓÚÜ0123456789 .,:;¿?¡!-–·&+=%/²«»()"

# ---------- 1. Fuente recortada ----------
f = TTFont(ORIGEN)
o = Options()
o.layout_features = ["kern", "ccmp", "locl", "tnum", "case", "sups", "rvrn"]
o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17, 25]
o.notdef_outline = True
o.hinting = False
s = Subsetter(o)
s.populate(unicodes=list(range(0x20, 0x7F)) + [ord(c) for c in LETRAS])
s.subset(f)
f.flavor = "woff2"
salida = os.path.join(RAIZ, "public", "saira-latin.woff2")
f.save(salida)
print("fuente", os.path.getsize(salida), "bytes")

# ---------- 2. Tabla de avances ----------
cara = hb.Face(hb.Blob.from_file_path(ORIGEN))


def avance(texto, ancho, kern=True):
    letra = hb.Font(cara)
    letra.set_variations({"wght": PESO, "wdth": ancho})
    b = hb.Buffer()
    b.add_str(texto)
    b.guess_segment_properties()
    hb.shape(letra, b, {"kern": kern})
    return sum(p.x_advance for p in b.glyph_positions)


avances, bordes = {}, {}
for c in MAYUSCULAS:
    avances[c] = [avance(c, w) for w in ANCHOS]
for w in ANCHOS:
    g = instancer.instantiateVariableFont(TTFont(ORIGEN), {"wght": PESO, "wdth": w})
    for c in MAYUSCULAS.replace(" ", ""):
        n = g.getBestCmap()[ord(c)]
        av, izq = g["hmtx"][n]
        # blancos a cada lado del trazo: para que la letra, y no su caja, quede al ras del margen
        bordes.setdefault(c, []).append([izq, av - g["glyf"][n].xMax])
pares = {}
for a in MAYUSCULAS:
    for b in MAYUSCULAS:
        k = [avance(a + b, w) - avance(a + b, w, False) for w in ANCHOS]
        if any(k):
            pares[a + b] = k

datos = {"peso": PESO, "anchos": ANCHOS, "mayuscula": TTFont(ORIGEN)["OS/2"].sCapHeight, "avances": avances, "bordes": bordes, "pares": pares}


def linea(v):
    if not isinstance(v, dict):
        return json.dumps(v)
    return "{" + ",".join(json.dumps(c, ensure_ascii=False) + ":" + json.dumps(x, separators=(",", ":")) for c, x in v.items()) + "}"


destino = os.path.join(RAIZ, "src", "config", "sairaAnchos.json")
with open(destino, "w", encoding="utf8") as h:
    h.write("{\n" + ",\n".join(f"  {json.dumps(k)}: {linea(v)}" for k, v in datos.items()) + "\n}\n")
print("tabla", os.path.getsize(destino), "bytes,", len(pares), "pares")

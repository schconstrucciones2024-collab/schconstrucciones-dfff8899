#!/usr/bin/env python3
"""
Pastos altos del entorno 3D, dibujados hoja por hoja (no usa fotos): un atlas de 2 × 2 matas vistas de costado, con hojas
finas que nacen juntas, se arquean y se afinan hacia la punta.

  0  pasto de médano, verde grisáceo      1  pasto de médano, seco
  2  pasto de campo con espigas, verde    3  pasto de campo con espigas, seco

Aparte, `cortadera.webp`: una mata de cortadera (hojas largas y arqueadas, penachos claros peinados por el viento).

Uso:  python3 -I tools/paisaje/pastos_finos.py public/paisaje
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

LADO = 1024
CELDA = LADO // 2
ESCALA = 4  # se dibuja a cuatro veces el tamaño y se reduce: bordes suaves


def mezcla(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def mata(azar: random.Random, o: dict) -> Image.Image:
    n = CELDA * ESCALA
    im = Image.new("RGBA", (n, n), (*[round(c) for c in mezcla(o["raiz"], o["punta"], 0.5)], 0))
    d = ImageDraw.Draw(im)
    pie = n * 0.985
    for k in range(o["hojas"]):
        cerca = k / (o["hojas"] - 1)  # las de atrás, primero y más oscuras
        x0 = n / 2 + azar.gauss(0, o["ancho"]) * n
        abre = (x0 - n / 2) / (o["ancho"] * n * 2.2) + azar.gauss(0, 0.42)
        alto = n * azar.uniform(*o["alto"]) * (1 - 0.18 * min(1, abs(abre)))
        caida = n * o["arco"] * abre * azar.uniform(0.7, 1.35)
        # ninguna punta llega al borde de la celda: no se cortan ni pasan a la mata de al lado
        caida = max(n * 0.03 - x0, min(n * 0.97 - x0, caida))
        doble = azar.uniform(0.0, o["doblado"])
        grosor = n * azar.uniform(*o["grosor"])
        seca = azar.random() < o["secas"]
        raiz, punta = (o["raiz_seca"], o["seca"]) if seca else (o["raiz"], o["punta"])
        luz = (0.6 + 0.5 * cerca) * azar.uniform(0.86, 1.14)
        tramos = 14
        pts = []
        for i in range(tramos + 1):
            t = i / tramos
            pts.append((x0 + caida * t**1.9, pie - alto * (t - doble * abs(abre) * t**3 * 0.55)))
        espiga = o["espigas"] and azar.random() < o["espigas"]
        for i in range(tramos):
            t = i / tramos
            (xa, ya), (xb, yb) = pts[i], pts[i + 1]
            w0 = grosor * (1 - t**2.2) * (0.35 if espiga else 1) + ESCALA * 0.35
            w1 = grosor * (1 - ((i + 1) / tramos) ** 2.2) * (0.35 if espiga else 1) + ESCALA * 0.3
            dx, dy = xb - xa, yb - ya
            largo = math.hypot(dx, dy) or 1
            nx, ny = -dy / largo, dx / largo
            c = mezcla(raiz, punta, min(1, t * 1.25) ** 0.8)
            # la mitad de la hoja que mira a la luz, más clara: se lee el nervio
            for lado, brillo in ((1, 1.1), (-1, 0.86)):
                col = tuple(min(255, max(0, round(v * luz * brillo))) for v in c)
                d.polygon(
                    [(xa, ya), (xa + nx * w0 * lado, ya + ny * w0 * lado), (xb + nx * w1 * lado, yb + ny * w1 * lado), (xb, yb)],
                    fill=(*col, 255),
                )
        if espiga:
            for i in range(26):
                t = 1 - 0.2 * (i / 25)
                j = min(tramos - 1, int(t * tramos))
                f = t * tramos - j
                x = pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f + azar.gauss(0, 0.006) * n
                y = pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f + azar.gauss(0, 0.004) * n
                r = n * azar.uniform(0.0022, 0.0042)
                tono = luz * azar.uniform(0.85, 1.15)
                col = tuple(min(255, max(0, round(v * tono))) for v in o["grano"])
                d.ellipse((x - r, y - r * 1.9, x + r, y + r * 1.9), fill=(*col, 255))
    return im.resize((CELDA, CELDA), Image.BOX)


def cortadera(azar: random.Random) -> Image.Image:
    """Hojas largas que se abren en arco y, por encima, los penachos: varas finas con miles de pelos claros."""
    n = CELDA * ESCALA
    im = Image.new("RGBA", (n, n), (150, 150, 100, 0))
    d = ImageDraw.Draw(im)
    pie = n * 0.985
    acotar = lambda v: max(n * 0.02, min(n * 0.98, v))

    def hoja(k, total):
        x0 = n / 2 + azar.gauss(0, 0.045) * n
        abre = azar.uniform(-1, 1)
        alto = n * azar.uniform(0.3, 0.56) * (1 - 0.25 * abs(abre))
        lejos = n * 0.46 * abre * azar.uniform(0.6, 1.05)
        cae = azar.uniform(0.25, 0.8) * abs(abre)
        seca = azar.random() < 0.28
        raiz, punta = ((132, 112, 66), (198, 178, 124)) if seca else ((74, 84, 44), (138, 152, 96))
        luz = (0.62 + 0.46 * k / total) * azar.uniform(0.88, 1.12)
        pts = [(acotar(x0 + lejos * (i / 16) ** 1.35), pie - alto * (math.sin(math.pi * min(1, i / 16 * (0.52 + 0.4 * cae))) / math.sin(math.pi * min(0.5, 0.52 + 0.4 * cae)))) for i in range(17)]
        for i in range(16):
            t = i / 16
            w = n * 0.0034 * (1 - t**2) + ESCALA * 0.35
            c = mezcla(raiz, punta, min(1, t * 1.3))
            d.line([pts[i], pts[i + 1]], fill=(*[min(255, round(v * luz)) for v in c], 255), width=max(1, round(w * 2)))

    def penacho(k, total):
        x0 = n / 2 + azar.gauss(0, 0.03) * n
        ladeo = azar.gauss(0.03, 0.12)
        alto = n * azar.uniform(0.66, 0.96)
        largo = n * azar.uniform(0.2, 0.27)
        eje = lambda t: (acotar(x0 + ladeo * n * t**1.6), pie - alto * t)
        for i in range(20):
            d.line([eje(i / 20 * 0.86), eje((i + 1) / 20 * 0.86)], fill=(168, 152, 104, 255), width=round(ESCALA * 1.5))
        t0 = 1 - largo / alto
        luz = azar.uniform(0.9, 1.06)
        for i in range(1500):
            q = azar.random()
            x, y = eje(t0 + (1 - t0) * q)
            # más ancho al medio, en punta arriba, y todo volcado hacia el lado del viento
            ancho = n * 0.03 * math.sin(math.pi * (0.12 + 0.88 * q) ** 0.8) ** 0.8
            a = azar.gauss(0, 0.5)
            px, py = x + a * ancho + n * 0.006, y - n * azar.uniform(0.004, 0.03) + abs(a) * n * 0.006
            tono = luz * (0.86 + 0.16 * (a > 0) + azar.uniform(-0.05, 0.05))
            d.line([(x + a * ancho * 0.25, y), (px, py)], fill=(*[min(255, round(v * tono)) for v in (238, 228, 204)], 255), width=round(ESCALA * 0.75))

    for k in range(90):
        hoja(k, 230)
    for k in range(11):
        penacho(k, 11)
    for k in range(90, 230):
        hoja(k, 230)
    return im.resize((CELDA, CELDA), Image.BOX)


MEDANO = dict(hojas=120, ancho=0.06, alto=(0.26, 0.95), arco=0.36, doblado=0.6, grosor=(0.0024, 0.0044), secas=0.3, espigas=0.04,
              raiz=(108, 96, 58), punta=(156, 166, 112), raiz_seca=(142, 118, 74), seca=(208, 186, 134), grano=(196, 172, 118))
CAMPO = dict(hojas=250, ancho=0.085, alto=(0.3, 0.86), arco=0.2, doblado=0.4, grosor=(0.0026, 0.0052), secas=0.16, espigas=0.16,
             raiz=(78, 84, 34), punta=(138, 156, 66), raiz_seca=(128, 108, 58), seca=(196, 170, 100), grano=(182, 152, 92))
SECO = dict(raiz=(132, 108, 62), punta=(204, 178, 118), secas=0.5)


def sangrar(im: Image.Image, vueltas: int = 20) -> Image.Image:
    """Lleva el color de las hojas hacia lo transparente: a la distancia no aparece un borde claro ni oscuro."""
    a = np.asarray(im).astype(np.float32)
    peso = (a[..., 3] > 60).astype(np.float32)
    rgb = a[..., :3] * peso[..., None]
    for _ in range(vueltas):
        suma, cuenta = rgb.copy(), peso.copy()
        for eje, paso in ((0, 1), (0, -1), (1, 1), (1, -1)):
            suma += np.roll(rgb, paso, eje)
            cuenta += np.roll(peso, paso, eje)
        nuevo = (peso == 0) & (cuenta > 0)
        rgb[nuevo] = suma[nuevo] / cuenta[nuevo][:, None]
        peso[nuevo] = 1
    rgb[peso == 0] = a[..., :3][a[..., 3] > 200].mean(axis=0)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), a[..., 3]]).astype(np.uint8), "RGBA")


def main() -> None:
    carpeta = Path(sys.argv[1])
    azar = random.Random(20261222)
    atlas = Image.new("RGBA", (LADO, LADO), (0, 0, 0, 0))
    for k, o in enumerate([MEDANO, {**MEDANO, **SECO}, CAMPO, {**CAMPO, **SECO}]):
        atlas.paste(sangrar(mata(azar, o)), ((k % 2) * CELDA, (k // 2) * CELDA))
    for lado, nombre in ((LADO, "pastos-finos.webp"), (LADO // 2, "pastos-finos-512.webp")):
        im = atlas if lado == LADO else atlas.resize((lado, lado), Image.LANCZOS)
        im.save(carpeta / nombre, "WEBP", quality=82, alpha_quality=92, method=6, exact=True)
        print(nombre, (carpeta / nombre).stat().st_size // 1024, "KB")
    mata_alta = sangrar(cortadera(random.Random(1888)))
    for lado, nombre in ((CELDA, "cortadera.webp"), (CELDA // 2, "cortadera-512.webp")):
        im = mata_alta if lado == CELDA else mata_alta.resize((lado, lado), Image.LANCZOS)
        im.save(carpeta / nombre, "WEBP", quality=82, alpha_quality=90, method=6, exact=True)
        print(nombre, (carpeta / nombre).stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()

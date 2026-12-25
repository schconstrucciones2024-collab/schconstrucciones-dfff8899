#!/usr/bin/env python3
"""
Plantas del entorno Punta del Diablo, dibujadas hoja por hoja (no usa fotos). Dos atlas de 2 × 2 variantes de 512 px:

`follaje-acacia`: ramas de hoja angosta, para los matorrales de acacia de los médanos y para los eucaliptos.
  0  brazada de acacia que sube, cerrada         1  brazada de acacia más abierta
  2  mata de acacia vista de frente              3  rama de eucalipto que cuelga

`pastos-costa`: pastos de médano y de costa.
  0  pasto dibujante: pocas hojas, tiesas        1  espartillo: mata alta de hojas finas arqueadas
  2  césped ralo, bajo y ancho                   3  espartillo seco, con espigas

Uso:  python3 -I tools/paisaje/matas_costa.py public/paisaje
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pastos_finos import CELDA, ESCALA, LADO, mata, mezcla, sangrar  # noqa: E402

N = CELDA * ESCALA
TAU = 2 * math.pi

VERDES = [(74, 96, 40), (92, 116, 48), (108, 130, 56), (84, 110, 58)]
BROTE = (150, 168, 84)
OLIVA = [(86, 104, 68), (104, 120, 80), (118, 132, 92), (96, 112, 84)]
OLIVA_TIERNA = (150, 142, 100)
MADERA = (92, 74, 52)


def color(c, luz):
    return tuple(min(255, max(0, round(v * luz))) for v in c) + (255,)


def hoja(d, x, y, rumbo, largo, ancho, curva, c, luz):
    """Hoja angosta y curva que nace en (x, y): dos mitades de distinto brillo, separadas por el nervio."""
    tramos = 9
    eje = []
    a = rumbo - curva / 2
    px, py = x, y
    for i in range(tramos + 1):
        eje.append((px, py, a))
        px += math.cos(a) * largo / tramos
        py += math.sin(a) * largo / tramos
        a += curva / tramos
    for lado, brillo in ((1, 1.14), (-1, 0.82)):
        borde = []
        for i, (qx, qy, qa) in enumerate(eje):
            t = i / tramos
            # panza más cerca del pie, punta aguzada
            w = ancho * 0.5 * math.sin(math.pi * t**0.8) ** 0.75 if 0 < t < 1 else 0
            borde.append((qx - math.sin(qa) * w * lado, qy + math.cos(qa) * w * lado))
        d.polygon([(qx, qy) for qx, qy, _ in eje] + borde[::-1], fill=color(c, luz * brillo))
    d.line([(qx, qy) for qx, qy, _ in eje], fill=color(mezcla(c, (190, 196, 130), 0.4), luz), width=max(1, round(ancho * 0.09)))


def tallo(d, x, y, rumbo, largo, dobla, grosor, luz):
    """Ramita que se tuerce de a poco. Devuelve sus puntos, con el rumbo en cada uno."""
    pts = []
    a = rumbo
    n = 18
    for i in range(n + 1):
        pts.append((x, y, a))
        x += math.cos(a) * largo / n
        y += math.sin(a) * largo / n
        a += dobla / n
    for i in range(n):
        w = grosor * (1 - 0.75 * i / n)
        d.line([pts[i][:2], pts[i + 1][:2]], fill=color(MADERA, luz), width=max(2, round(w)))
    return pts


def vestir(d, azar, pts, o, luz, desde=0.12):
    """Hojas alternas a lo largo de una ramita, más chicas y más claras hacia la punta."""
    cuantas = o["hojas"]
    for k in range(cuantas):
        t = desde + (1 - desde) * (k + azar.random() * 0.6) / cuantas
        x, y, a = pts[min(len(pts) - 1, int(t * (len(pts) - 1)))]
        lado = 1 if k % 2 else -1
        abre = lado * azar.uniform(*o["abre"]) * (1 - 0.55 * t)
        largo = N * azar.uniform(*o["largo"]) * (1 - 0.34 * t)
        c = mezcla(azar.choice(o["tonos"]), o["tierna"], max(0, t - 0.55) * 1.5 * azar.random())
        hoja(d, x, y, a + abre, largo, largo * azar.uniform(*o["ancho"]), -lado * azar.uniform(0.05, 0.6), c, luz * azar.uniform(0.8, 1.2))


ACACIA = dict(hojas=17, abre=(0.5, 1.05), largo=(0.1, 0.15), ancho=(0.15, 0.21), tonos=VERDES, tierna=BROTE)
EUCALIPTO = dict(hojas=11, abre=(0.25, 0.8), largo=(0.17, 0.25), ancho=(0.12, 0.17), tonos=OLIVA, tierna=OLIVA_TIERNA)


def lienzo():
    im = Image.new("RGBA", (N, N), (84, 104, 48, 0))
    return im, ImageDraw.Draw(im)


def brazada(azar, ramas, abre, alto):
    """
    Ramas que suben desde el pie y se abren en abanico, en tres planos. El de atrás queda en sombra y más corto: se ve solo por los
    huecos. Las puntas van con luz: si el contorno sale oscuro, de lejos cada mata se lee como una pelota.
    """
    im, d = lienzo()
    for plano, luz, mide in ((0, 0.46, 0.74), (1, 0.9, 1.0), (2, 1.02, 0.84)):
        for k in range(ramas):
            lejos = (k + 0.5) / ramas * 2 - 1 + azar.uniform(-0.12, 0.12)
            a = -math.pi / 2 + lejos * abre * (0.8 if plano == 0 else 1 - 0.1 * plano)
            largo = N * azar.uniform(*alto) * (1 - 0.26 * abs(lejos)) * mide
            pts = tallo(d, N / 2 + lejos * N * 0.05, N * 0.975, a, largo, -lejos * 0.5 + azar.uniform(-0.2, 0.2), N * 0.009, luz)
            # brotes de costado, y encima las hojas de la rama
            for _ in range(3):
                i = azar.randrange(4, 14)
                x, y, r = pts[i]
                lado = azar.choice((-1, 1))
                corta = largo * azar.uniform(0.24, 0.42) * (1 - i / 24)
                vestir(d, azar, tallo(d, x, y, r + lado * azar.uniform(0.35, 0.75), corta, -lado * 0.3, N * 0.005, luz), {**ACACIA, "hojas": 9}, luz)
            vestir(d, azar, pts, ACACIA, luz)
    return im


def de_frente(azar):
    """Mata cerrada: un fondo en sombra que se ve por los huecos, y encima ramitas cortas que miran hacia todos lados, con luz hasta el borde."""
    im, d = lienzo()
    capas = ((0.14, 30, 0.44), (0.31, 26, 0.9), (0.22, 20, 0.97), (0.1, 16, 1.04))
    for radio, cuantas, luz in capas:
        for k in range(cuantas):
            g = k / cuantas * TAU + azar.uniform(-0.2, 0.2)
            r = N * radio * azar.uniform(0.55, 1.0)
            x, y = N / 2 + math.cos(g) * r, N / 2 + math.sin(g) * r * 0.94
            # de costado crecen hacia afuera y todas buscan un poco el cielo; las de arriba de todo, para cualquier lado
            a = azar.uniform(0, TAU) if radio <= 0.1 else math.atan2(math.sin(g) * 0.8 - 0.62, math.cos(g))
            pts = tallo(d, x, y, a + azar.uniform(-0.3, 0.3), N * azar.uniform(0.1, 0.17), azar.uniform(-0.4, 0.4), N * 0.004, luz)
            vestir(d, azar, pts, {**ACACIA, "hojas": 11, "largo": (0.085, 0.13)}, luz * (1.06 - 0.16 * math.sin(g)), desde=0)
    return im


def colgante(azar):
    """Rama de eucalipto: baja desde arriba y las hojas largas cuelgan de canto."""
    im, d = lienzo()
    for plano, luz, mide in ((0, 0.55, 0.78), (1, 0.92, 1.0), (2, 1.03, 0.9)):
        for k in range(5):
            lejos = (k + 0.5) / 5 * 2 - 1 + azar.uniform(-0.15, 0.15)
            largo = N * azar.uniform(0.5, 0.78) * (1 - 0.22 * abs(lejos)) * mide
            a = math.pi / 2 - lejos * 0.95
            pts = tallo(d, N / 2 + lejos * N * 0.03, N * 0.03, a, largo, lejos * 0.85, N * 0.006, luz)
            vestir(d, azar, pts, EUCALIPTO, luz, desde=0.16)
    return im


def reducir(im):
    return im.resize((CELDA, CELDA), Image.BOX)


# Verdes grisáceos y pajas claras, sin naranja: el pasto de los médanos se ve lavado por el sol y la sal.
DIBUJANTE = dict(hojas=46, ancho=0.075, alto=(0.3, 0.95), arco=0.24, doblado=0.35, grosor=(0.0036, 0.0062), secas=0.24, espigas=0.0,
                 raiz=(112, 108, 74), punta=(138, 154, 112), raiz_seca=(150, 134, 96), seca=(206, 194, 154), grano=(196, 180, 136))
ESPARTILLO = dict(hojas=210, ancho=0.058, alto=(0.3, 0.96), arco=0.4, doblado=0.75, grosor=(0.0018, 0.0034), secas=0.34, espigas=0.03,
                  raiz=(98, 92, 58), punta=(146, 154, 104), raiz_seca=(142, 124, 84), seca=(204, 188, 142), grano=(190, 172, 126))
CESPED = dict(hojas=330, ancho=0.17, alto=(0.16, 0.46), arco=0.12, doblado=0.7, grosor=(0.0026, 0.005), secas=0.24, espigas=0.0,
              raiz=(84, 84, 46), punta=(128, 140, 74), raiz_seca=(132, 116, 72), seca=(186, 170, 116), grano=(180, 160, 110))
ESPARTILLO_SECO = {**ESPARTILLO, "hojas": 170, "secas": 0.74, "espigas": 0.12}


def guardar(carpeta: Path, nombre: str, celdas) -> None:
    atlas = Image.new("RGBA", (LADO, LADO), (0, 0, 0, 0))
    for k, im in enumerate(celdas):
        atlas.paste(sangrar(im), ((k % 2) * CELDA, (k // 2) * CELDA))
    for lado, sufijo in ((LADO, ""), (LADO // 2, "-512")):
        im = atlas if lado == LADO else atlas.resize((lado, lado), Image.LANCZOS)
        ruta = carpeta / f"{nombre}{sufijo}.webp"
        im.save(ruta, "WEBP", quality=80, alpha_quality=90, method=6, exact=True)
        cubre = np.asarray(im)[..., 3].reshape(2, lado // 2, 2, lado // 2).mean((1, 3)) / 255
        print(ruta.name, ruta.stat().st_size // 1024, "KB; cubierto", np.round(cubre.ravel(), 2))


def main() -> None:
    carpeta = Path(sys.argv[1])
    azar = random.Random(20261225)
    guardar(carpeta, "follaje-acacia", [
        reducir(brazada(azar, 7, 0.74, (0.66, 0.88))),
        reducir(brazada(azar, 5, 0.9, (0.6, 0.9))),
        reducir(de_frente(azar)),
        reducir(colgante(azar)),
    ])
    guardar(carpeta, "pastos-costa", [mata(azar, o) for o in (DIBUJANTE, ESPARTILLO, CESPED, ESPARTILLO_SECO)])


if __name__ == "__main__":
    main()

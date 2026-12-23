"""Casa ilustrativa de la portada, pieza por pieza (geometría pura, sin Blender).

Devuelve las piezas de una casa wood frame de dibujo, con cada capa por separado, y cuáles ya están colocadas para un
avance `p` entre 0 y 1. No representa una obra de SCH ni es un plano: las medidas son redondas y solo sirven para que el
armado se entienda. Metros; X a lo largo del frente, Y hacia el fondo (el frente mira a -Y), Z hacia arriba.
"""
from math import cos, radians, sin, tan
from zlib import crc32
import random

L, W = 9.76, 4.88  # 8 x 4 módulos de 1,22
MOD = 0.61
PISO = 0.80  # cara de arriba de la placa de piso
PLACA = 0.018
TIRANTE, VIGA = 0.14, 0.19
MURO = 2.60
MONT, PROF = 0.045, 0.09
PEND = radians(27)
VUELO, VUELO_H = 0.55, 0.42
CABIO = 0.14
OSB, MEMB, CLAV, SID = 0.011, 0.004, 0.025, 0.010
CARA = W / 2  # cara de afuera del entramado
DECK_F = 2.6  # fondo del deck
DECK_X0, DECK_X1 = -1.83, L / 2 - 0.9
DECK_Z = PISO - 0.02

# Aberturas del frente: (x0, x1, antepecho, dintel)
FRENTE = [(-3.86, -2.44, 0.95, 2.10), (-1.02, -0.10, 0.0, 2.10), (0.90, 3.50, 0.0, 2.10)]
FONDO = [(-2.9, -2.0, 1.2, 2.10), (2.0, 3.2, 0.95, 2.10)]

# Hasta dónde llega cada capa, de derecha (0) a izquierda (1); el lateral izquierdo sigue hasta 1 + W/L.
# capa: (avance en reposo, empieza a moverse, termina)
RITMO = {
    "osb": (0.60, 0.03, 0.22),
    "techoPlaca": (0.52, 0.06, 0.25),
    "lana": (0.70, 0.08, 0.25),
    "membrana": (0.47, 0.18, 0.36),
    "techoMembrana": (0.42, 0.22, 0.36),
    "clavadera": (0.385, 0.30, 0.45),
    "clavador": (0.35, 0.32, 0.43),
    "interior": (0.34, 0.34, 0.50),
    "abertura": (0.40, 0.40, 0.50),
    "chapa": (0.24, 0.42, 0.58),
    "siding": (0.30, 0.46, 0.66),
    "deck": (0.36, 0.54, 0.66),
    "terminacion": (0.22, 0.60, 0.70),
    "escalera": (0.0, 0.66, 0.71),
}
FIN = 1.0 + W / L + 0.12


def suave(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def frente_de(capa, p):
    a, i, f = RITMO[capa]
    return a + (FIN - a) * suave((p - i) / (f - i)) if p > i else a


def u_de(x):
    return (L / 2 - x) / L


class Obra:
    def __init__(self, p):
        self.p = p
        self.cajas = {}  # material -> [(centro, medidas, rotación (eje, ángulo), veta, azar)]
        self.r = random.Random(7)

    def colocada(self, capa, u):
        """0 = todavía no está; 1 = ya está. Cada pieza aparece en su lugar, como en un time-lapse: no hay piezas volando."""
        if capa is None:
            return 1.0
        d = frente_de(capa, self.p) - u
        if d < 0:
            return 0.0
        if self.p <= RITMO[capa][1]:
            return 1.0
        return 1.0

    def caja(self, mat, c, t, capa=None, u=None, desde=(0, 0, 0), rot=None, veta=None, bisel=0.002, sem=None):
        r = random.Random(crc32(repr((mat, sem) if sem is not None else (mat, *(round(v, 3) for v in c))).encode()))
        q = self.colocada(capa, u if u is not None else u_de(c[0]))
        if q <= 0:
            return
        k = 1 - suave(q)
        c = (c[0] + desde[0] * k, c[1] + desde[1] * k, c[2] + desde[2] * k)
        if veta is None:
            veta = max(range(3), key=lambda i: t[i])
        self.cajas.setdefault(mat, []).append((c, t, rot, veta, r.random(), r.random(), bisel))


# ---------- Paredes ----------


def tramos_libres(a, b, vanos, z0, z1):
    """Parte el rectángulo [a,b] x [z0,z1] en los pedazos que no tapan un vano (x0, x1, z0, z1)."""
    piezas = [(a, b, z0, z1)]
    for vx0, vx1, vz0, vz1 in vanos:
        nuevas = []
        for x0, x1, y0, y1 in piezas:
            if vx1 <= x0 or vx0 >= x1 or vz1 <= y0 or vz0 >= y1:
                nuevas.append((x0, x1, y0, y1))
                continue
            if vx0 > x0:
                nuevas.append((x0, vx0, y0, y1))
            if vx1 < x1:
                nuevas.append((vx1, x1, y0, y1))
            m0, m1 = max(x0, vx0), min(x1, vx1)
            if vz0 > y0:
                nuevas.append((m0, m1, y0, vz0))
            if vz1 < y1:
                nuevas.append((m0, m1, vz1, y1))
        piezas = nuevas
    return [q for q in piezas if q[1] - q[0] > 0.004 and q[3] - q[2] > 0.004]


class Pared:
    """Una pared recta: `s` corre a lo largo, `n` hacia afuera. `u(s)` dice cuándo le toca a cada punto.

    `entre` descuenta el espesor de las paredes vecinas: en los laterales el entramado y el revestimiento de adentro van
    entre el frente y el fondo, así dos maderas nunca ocupan el mismo lugar."""

    def __init__(self, obra, origen, eje, normal, largo, vanos, u, entre=0.0):
        self.o, self.g, self.n, self.largo, self.vanos, self.u, self.obra, self.entre = origen, eje, normal, largo, vanos, u, obra, entre

    def punto(self, s, d, z):
        return (self.o[0] + self.g[0] * s + self.n[0] * d, self.o[1] + self.g[1] * s + self.n[1] * d, z)

    def pieza(self, mat, s0, s1, z0, z1, d0, d1, capa=None, sale=0.0, sube=0.0, bisel=0.002, veta=None, u=None, sem=None, rot=None):
        c = self.punto((s0 + s1) / 2, (d0 + d1) / 2, (z0 + z1) / 2)
        a, e = abs(s1 - s0), abs(d1 - d0)
        t = (a, e, z1 - z0) if self.g[0] else (e, a, z1 - z0)
        if veta == "s":
            veta = 0 if self.g[0] else 1
        if veta == "z":
            veta = 2
        lejos = max(self.u(s0), self.u(s1)) if u is None else u
        self.obra.caja(mat, c, t, capa, lejos, (self.n[0] * sale, self.n[1] * sale, sube), rot, veta, bisel, sem)

    def bahias(self):
        """Posición de cada montante a lo largo de la pared."""
        n = round(self.largo / MOD)
        a, b = self.entre + MONT / 2, self.largo - self.entre - MONT / 2
        return [min(b, max(a, i * MOD)) for i in range(n + 1)]

    def entramado(self):
        z0, z1, e = PISO, PISO + MURO, self.entre
        self.pieza("pino", e, self.largo - e, z0, z0 + MONT, -PROF, 0)
        self.pieza("pino", e, self.largo - e, z1 - 2 * MONT, z1 - MONT, -PROF, 0)
        self.pieza("pino", e, self.largo - e, z1 - MONT, z1, -PROF, 0)
        vz = [(a, b, z0 + h0, z0 + h1) for a, b, h0, h1 in self.vanos]
        # lo que ocupa cada abertura con sus montantes dobles, el dintel y el antepecho: ahí no va nada más
        marco = [(a - 2 * MONT, b + 2 * MONT, (y0 - MONT) if y0 > z0 + 0.1 else y0, y1 + 0.14) for a, b, y0, y1 in vz]
        bajo, alto = z0 + MONT, z1 - 2 * MONT
        montantes = self.bahias()
        for c in montantes:
            choca = [m for m in marco if m[0] - MONT / 2 < c < m[1] + MONT / 2]
            if not choca:
                self.pieza("pino", c - MONT / 2, c + MONT / 2, bajo, alto, -PROF, 0)
                continue
            m = choca[0]
            if m[0] + 2 * MONT + MONT / 2 < c < m[1] - 2 * MONT - MONT / 2:  # montantes cortos, arriba y abajo del vano
                if m[2] > bajo + 0.05 and m[2] > z0 + 0.1:
                    self.pieza("pino", c - MONT / 2, c + MONT / 2, bajo, m[2], -PROF, 0)
                if alto - m[3] > 0.05:
                    self.pieza("pino", c - MONT / 2, c + MONT / 2, m[3], alto, -PROF, 0)
        for a, b, y0, y1 in vz:
            self.pieza("pino", a - 2 * MONT, a - MONT, bajo, alto, -PROF, 0)
            self.pieza("pino", b + MONT, b + 2 * MONT, bajo, alto, -PROF, 0)
            self.pieza("pino", a - MONT, a, bajo, y1, -PROF, 0)
            self.pieza("pino", b, b + MONT, bajo, y1, -PROF, 0)
            self.pieza("pino", a - MONT, b + MONT, y1, y1 + 0.14, -PROF, 0)
            if y0 > z0 + 0.1:
                self.pieza("pino", a, b, y0 - MONT, y0, -PROF, 0)
        # travesaños a media altura, alternados
        for i, (c0, c1) in enumerate(zip(montantes, montantes[1:])):
            a, b = c0 + MONT / 2, c1 - MONT / 2
            z = z0 + 1.28 + (0.03 if i % 2 else -0.03)
            if not any(m[0] < b and m[1] > a and m[2] - 0.06 < z < m[3] + 0.06 for m in [(q[0], q[1], bajo - 1, q[3]) for q in marco]):
                self.pieza("pino", a, b, z - MONT / 2, z + MONT / 2, -PROF, 0)

    def capas(self, afuera=True):
        z0, z1 = PISO - 0.02, PISO + MURO
        vz = [(a, b, PISO + h0, PISO + h1) for a, b, h0, h1 in self.vanos]
        base = PISO - PLACA - TIRANTE  # el revestimiento baja hasta tapar los tirantes
        # lana de vidrio entre montantes
        n = round(self.largo / MOD)
        mt = self.bahias()
        for c0, c1 in zip(mt, mt[1:]):
            for q in tramos_libres(c0 + MONT / 2 + 0.002, c1 - MONT / 2 - 0.002, [(a - 2 * MONT, b + 2 * MONT, PISO if c < PISO + 0.1 else c - MONT, d + 0.14) for a, b, c, d in vz], PISO + MONT, z1 - 2 * MONT):
                self.pieza("lana", q[0], q[1], q[2], q[3], -PROF + 0.012, -0.008, "lana", sale=-0.35, bisel=0.012, veta="z")
        # placas de OSB de 1,22 x 2,44, paradas, con 3 mm de junta y las filas corridas
        s, k = 0.0, 0
        while s < self.largo - 0.01:
            fin = min(self.largo, s + 1.22)
            for a, b in ((base, base + 2.44), (base + 2.44, z1)):
                for q in tramos_libres(s + 0.0015, fin - 0.0015, vz, a + 0.0015, b - 0.0015):
                    self.pieza("osb", q[0], q[1], q[2], q[3], 0, OSB, "osb", sale=0.45, bisel=0.0006, veta="z", sem=k * 7 + 1, u=max(self.u(s), self.u(fin)))
            s, k = fin, k + 1
        d = OSB
        # membrana: rollos horizontales de abajo hacia arriba, el de arriba solapa sobre el de abajo
        for j, (a, b) in enumerate(((base, base + 1.05), (base + 0.93, base + 1.98), (base + 1.86, z1))):
            s = 0.0
            while s < self.largo - 0.01:
                fin = min(self.largo, s + 0.61)
                for q in tramos_libres(s, fin, vz, a, b):
                    self.pieza("membrana", q[0], q[1], q[2], q[3], d + 0.0005 * j, d + 0.0012 + 0.0005 * j, "membrana", sale=0.12, bisel=0.0, veta="s", u=max(self.u(s), self.u(fin)) - 0.012 * j)
                s = fin
        d += MEMB
        # clavaderas verticales, una por montante
        for i in range(n + 1):
            c = min(self.largo - 0.0225, max(0.0225, i * MOD))
            for q in tramos_libres(c - 0.0225, c + 0.0225, vz, base, z1):
                self.pieza("listón", q[0], q[1], q[2], q[3], d, d + CLAV, "clavadera", sale=0.3, veta="z")
        for a, b, y0, y1 in vz:
            for lado in (a - 0.045, b):
                self.pieza("listón", lado, lado + 0.045, y0 - 0.045 if y0 > PISO + 0.1 else base, y1 + 0.045, d, d + CLAV, "clavadera", sale=0.3, veta="z")
            self.pieza("listón", a, b, y1, y1 + 0.045, d, d + CLAV, "clavadera", sale=0.3, veta="s")
            if y0 > PISO + 0.1:
                self.pieza("listón", a, b, y0 - 0.045, y0, d, d + CLAV, "clavadera", sale=0.3, veta="s")
        d += CLAV
        self.siding(base, z1, vz, d)

    def siding(self, base, z1, vz, d, tope=None):
        paso, alto = 0.172, 0.200
        filas = int((z1 - base) / paso) + 1
        largo_tabla = 3.05
        for f in range(filas):
            z = base + f * paso
            arriba = min(z + alto, z1 + 0.012)
            # en los laterales, la tabla que cruza la línea del techo la pone el hastial, entera
            if arriba - z < 0.03 or (self.entre and z + alto > z1 + 0.012):
                continue
            corr = (f * 0.61 * 2) % largo_tabla
            s = -corr
            while s < self.largo - 0.01:
                a, b = max(0.0, s), min(self.largo, s + largo_tabla)
                s += largo_tabla
                if b - a < 0.02:
                    continue
                for q in tramos_libres(a + 0.0008, b - 0.0008, vz, z, arriba):
                    x0, x1 = q[0], q[1]
                    if tope:
                        r0 = tope((q[2] + q[3]) / 2)
                        x0, x1 = max(x0, r0[0]), min(x1, r0[1])
                        if x1 - x0 < 0.02:
                            continue
                    # cada tabla se apoya sobre la de abajo: sale unos milímetros abajo
                    self.pieza("siding", x0, x1, q[2], q[3], d + 0.004, d + 0.004 + SID, "siding", sale=0.28, bisel=0.0012, veta="s", sem=f * 131 + int(a * 10), rot=("solape", 0.010 / alto))


# ---------- Casa completa ----------


def base(o):
    zv = PISO - PLACA - TIRANTE
    pil = []
    for y in (-W / 2 + 0.16, 0.0, W / 2 - 0.16):
        for i in range(6):
            x = -L / 2 + 0.22 + i * (L - 0.44) / 5
            pil.append((x, y, zv - VIGA))
        for s in (-1, 1):
            o.caja("pino", (0, y + s * 0.0235, zv - VIGA / 2), (L, 0.045, VIGA), sem=int(y * 10) + s)
    for i in range(int(L / MOD) + 1):
        x = min(L / 2 - MONT / 2, max(-L / 2 + MONT / 2, -L / 2 + i * MOD))
        o.caja("pino", (x, 0, PISO - PLACA - TIRANTE / 2), (MONT, W - 0.09, TIRANTE))
    for s in (-1, 1):
        o.caja("pino", (0, s * (W / 2 - MONT / 2), PISO - PLACA - TIRANTE / 2), (L, MONT, TIRANTE), sem=90 + s)
    x, k = -L / 2, 0
    while x < L / 2 - 0.01:
        for j, (a, b) in enumerate(((-W / 2, 0), (0, W / 2))):
            o.caja("osb", (x + 0.61, (a + b) / 2, PISO - PLACA / 2), (1.22 - 0.003, b - a - 0.003, PLACA), sem=k * 5 + j, bisel=0.0006)
        x += 1.22
        k += 1
    return pil


def deck(o):
    zt = DECK_Z - 0.03
    pil = []
    y0, y1 = -W / 2 - 0.075 - DECK_F, -W / 2 - 0.075
    for y in (y0 + 0.12, (y0 + y1) / 2 + 0.1):
        for i in range(5):
            pil.append((DECK_X0 + 0.16 + i * (DECK_X1 - DECK_X0 - 0.32) / 4, y, zt - TIRANTE - 0.14))
        o.caja("pinoDeck", ((DECK_X0 + DECK_X1) / 2, y, zt - TIRANTE - 0.07), (DECK_X1 - DECK_X0, 0.07, 0.14))
    n = round((DECK_X1 - DECK_X0) / MOD)
    for i in range(n + 1):
        x = DECK_X0 + MONT / 2 + i * (DECK_X1 - DECK_X0 - MONT) / n
        o.caja("pinoDeck", (x, (y0 + y1) / 2, zt - TIRANTE / 2), (MONT, y1 - y0 - 0.09, TIRANTE))
    for y in (y0 + MONT / 2, y1 - MONT / 2):
        o.caja("pinoDeck", ((DECK_X0 + DECK_X1) / 2, y, zt - TIRANTE / 2), (DECK_X1 - DECK_X0, MONT, TIRANTE), sem=int(y * 100))
    paso, ancho = 0.121, 0.115
    k = 0
    x = DECK_X1
    while x - ancho > DECK_X0 - 0.02:
        r = random.Random(k)
        o.caja("tabla", (x - ancho / 2, (y0 + y1) / 2 - 0.012, zt + 0.015), (ancho, y1 - y0 + 0.05 + r.uniform(-0.002, 0.002), 0.03), "deck", desde=(0, -0.2, 0.35), sem=k, bisel=0.003)
        x -= paso
        k += 1
    # escalera al frente
    ex0, ex1 = -1.70, -0.10
    huellas = 3
    alto = DECK_Z / (huellas + 1)
    for h in range(huellas):
        z = DECK_Z - alto * (h + 1)
        y = y0 - 0.03 - 0.28 * h
        for t in (0, 1):
            o.caja("tabla", ((ex0 + ex1) / 2, y - 0.075 - t * 0.142, z - 0.02), (ex1 - ex0, 0.135, 0.04), "escalera", u=0.3 + 0.2 * h, desde=(0, -0.4, 0.2), sem=700 + h * 2 + t, bisel=0.003)
        o.caja("pinoDeck", ((ex0 + ex1) / 2, y - 0.015, z + alto / 2 - 0.02), (ex1 - ex0 - 0.09, 0.022, alto - 0.045), "escalera", u=0.3 + 0.2 * h, desde=(0, -0.4, 0.2), sem=730 + h)
    for x in (ex0 + 0.0225, ex1 - 0.0225):
        for h in range(huellas):
            z = DECK_Z - alto * (h + 1) - 0.04
            y = y0 - 0.03 - 0.28 * h
            o.caja("pinoDeck", (x, y - 0.14, z / 2), (0.045, 0.27, z), "escalera", u=0.3 + 0.2 * h, desde=(0, -0.4, 0.2), sem=760 + h)
    return pil


def techo(o):
    """Cabios, placa, membrana, clavadores, chapa y cenefas. `s` baja por el faldón desde la cumbrera."""
    zc = PISO + MURO + tan(PEND) * (W / 2)  # línea de abajo de los cabios en la cumbrera
    faldon = (W / 2 + VUELO) / cos(PEND)
    chapas = []
    for lado in (-1, 1):
        # base local del faldón: e = cuesta abajo, n = hacia afuera
        e = (0, lado * cos(PEND), -sin(PEND))
        n = (0, lado * sin(PEND), cos(PEND))
        rot = ("x", -lado * PEND)

        def en(x, s, h, _e=e, _n=n):
            return (x, _e[1] * s + _n[1] * h, zc + _e[2] * s + _n[2] * h)

        def pieza(mat, x0, x1, s0, s1, h0, h1, capa=None, sale=0.0, veta=None, sem=None, bisel=0.002, u=None):
            c = en((x0 + x1) / 2, (s0 + s1) / 2, (h0 + h1) / 2)
            o.caja(mat, c, (x1 - x0, s1 - s0, h1 - h0), capa, u if u is not None else u_de(x0), (0, n[1] * sale, n[2] * sale), rot, veta, bisel, sem)

        xs = [-L / 2 + MONT / 2 + i * MOD for i in range(int(L / MOD) + 1)]
        xs[-1] = L / 2 - MONT / 2
        for i, x in enumerate(xs):
            pieza("pino", x - MONT / 2, x + MONT / 2, 0.02, faldon - 0.02, 0.0, CABIO, veta=1, sem=i * 3 + lado)
        for x in (-L / 2 - VUELO_H + MONT / 2, L / 2 + VUELO_H - MONT / 2):
            pieza("pino", x - MONT / 2, x + MONT / 2, 0.02, faldon - 0.02, 0.0, CABIO, veta=1, sem=int(x * 10) + lado)
            for s in (0.5, 1.4, 2.3, faldon - 0.12):
                # entran en el último cabio sin llegar a su otra cara: a plomo, las dos caras se confunden y salen negras
                a, b = (x, -L / 2 + MONT - 0.004) if x < 0 else (L / 2 - MONT + 0.004, x)
                pieza("pino", a, b, s - MONT / 2, s + MONT / 2, 0.02, CABIO, veta=0, sem=int(s * 10) + lado)
        X0, X1 = -L / 2 - VUELO_H, L / 2 + VUELO_H
        h = CABIO
        # placa del techo, trabada
        filas = [(faldon - 1.22, faldon), (faldon - 2.44, faldon - 1.22), (0.01, faldon - 2.44)]
        for j, (a, b) in enumerate(filas):
            x, k = X1, 0
            primera = 1.22 if j % 2 else 2.44
            while x > X0 + 0.01:
                w = primera if k == 0 else 2.44
                x0 = max(X0, x - w)
                pieza("osb", x0 + 0.0015, x - 0.0015, a + 0.0015, b - 0.0015, h, h + OSB, "techoPlaca", 0.5, 0, sem=j * 40 + k + (200 if lado > 0 else 0), bisel=0.0006)
                x = x0
                k += 1
        h += OSB
        for j, (a, b) in enumerate(((faldon - 1.25, faldon + 0.02), (faldon - 2.4, faldon - 1.13), (0.0, faldon - 2.28))):
            x = X1
            while x > X0 + 0.01:
                x0 = max(X0, x - 0.61)
                pieza("membrana", x0, x, a, b, h + 0.0006 * j, h + 0.0014 + 0.0006 * j, "techoMembrana", 0.12, 0, bisel=0.0, u=u_de(x0) - 0.014 * j)
                x = x0
        h += MEMB
        for j in range(6):
            s = 0.10 + j * (faldon - 0.18) / 5
            x, k = X1, 0
            while x > X0 + 0.01:
                w = 2.44 if (j + k) % 2 or k else 1.22
                x0 = max(X0, x - w)
                pieza("listón", x0 + 0.001, x - 0.001, s - 0.035, s + 0.035, h, h + 0.035, "clavador", 0.3, 0, sem=j * 9 + k)
                x = x0
                k += 1
        h += 0.035
        x, k = X1 + 0.02, 0
        while x > X0 - 0.01:
            x0 = max(X0 - 0.02, x - 1.0)
            q = o.colocada("chapa", u_de(x0))
            if q > 0:
                chapas.append((lado, x0, x, -0.0, faldon + 0.05, h + 0.012 + (0.9 * (1 - suave(q))), k))
            x = x0
            k += 1
        # cenefas del alero y de los hastiales
        x, k = X1, 0
        while x > X0 + 0.01:
            x0 = max(X0, x - 3.05)
            c = en((x0 + x) / 2, faldon + 0.012, 0.075)
            o.caja("cenefa", c, (x - x0 - 0.001, 0.02, 0.21), "terminacion", u_de(x0), (0, lado * 0.3, 0), None, 0, sem=k)
            x = x0
            k += 1
        for x, u in ((X1 + 0.011, -0.05), (X0 - 0.011, FIN - 0.06)):
            pieza("cenefa", x - 0.011, x + 0.011, -0.02, faldon + 0.02, -0.02, CABIO + 0.075, "terminacion", 0.3, 1, sem=int(x), u=u)
    # cumbrera: tabla de cumbrera y caballete de chapa
    o.caja("pino", (0, 0, zc + 0.05), (L + 2 * VUELO_H, MONT, 0.19), sem=55)
    caballetes = []
    x = L / 2 + VUELO_H + 0.02
    k = 0
    while x > -L / 2 - VUELO_H - 0.01:
        x0 = max(-L / 2 - VUELO_H - 0.02, x - 2.44)
        if o.colocada("chapa", u_de(x0) + 0.05) >= 1:
            caballetes.append((x0, x, zc + (CABIO + OSB + MEMB + 0.035 + 0.02) / cos(PEND)))
        x = x0
        k += 1
    return {"chapas": chapas, "caballetes": caballetes, "zc": zc, "faldon": faldon}


def hastial(o, x, signo, zc):
    """Triángulo de pared bajo el techo, en el lateral `x`."""
    z0 = PISO + MURO
    u = (lambda y: -0.02) if signo > 0 else (lambda y: 1.0 + (y + W / 2) / L)
    n = round(W / MOD)
    for i in range(1, n):
        y = -W / 2 + i * MOD
        alto = tan(PEND) * (W / 2 - abs(y))
        if alto > 0.08:
            o.caja("pino", (x - signo * PROF / 2, y, z0 + alto / 2), (PROF, MONT, alto), sem=300 + i)
    paso = 0.172
    base_ = PISO - PLACA - TIRANTE
    d = OSB + MEMB + CLAV
    # placas y membrana del triángulo, por franjas que siguen la pendiente
    franjas = 24
    for f in range(franjas):
        a = z0 + f * (zc - z0) / franjas
        b = z0 + (f + 1) * (zc - z0) / franjas
        m = (W / 2) * (1 - (b - z0) / (zc - z0))
        if m > 0.02:
            o.caja("osb", (x + signo * OSB / 2, 0, (a + b) / 2), (OSB, 2 * m, b - a), "osb", u(0.4), (signo * 0.45, 0, 0), None, 1, 0.0, sem=900)
            o.caja("membrana", (x + signo * (OSB + 0.001), 0, (a + b) / 2), (0.0012, 2 * m, b - a), "membrana", u(0.4), (signo * 0.12, 0, 0), None, 1, 0.0, sem=901)
    for i in range(1, n):
        y = -W / 2 + i * MOD
        alto = tan(PEND) * (W / 2 - abs(y))
        o.caja("listón", (x + signo * (OSB + MEMB + CLAV / 2), y, z0 + alto / 2), (CLAV, 0.045, alto), "clavadera", u(y), (signo * 0.3, 0, 0), sem=950 + i)
    f = next(k for k in range(99) if base_ + k * paso + 0.2 > z0 + 0.012)
    while base_ + f * paso < zc - 0.05:
        z = base_ + f * paso
        m = (W / 2) * (1 - max(0, (z + 0.10 - z0)) / (zc - z0)) + 0.02
        o.caja("siding", (x + signo * (d + 0.004 + SID / 2), 0, z + 0.1), (SID, 2 * m, 0.2), "siding", u(0.2) + 0.002 * f, (signo * 0.28, 0, 0), ("solape", 0.010 / 0.2), 1, 0.0012, sem=f * 17)
        f += 1


def aberturas(o, paredes):
    """Marcos, hojas, vidrios y contramarcos. Devuelve los vidrios aparte (centro, eje del ancho, ancho y alto)."""
    vidrios = []
    m, g, t = 0.045, 0.05, 0.07
    cara = OSB + MEMB + CLAV + 0.004 + SID
    for w in paredes:
        for k, (a, b, h0, h1) in enumerate(w.vanos):
            u = max(w.u(a), w.u(b))
            q = o.colocada("abertura", u)
            if q <= 0:
                continue
            puerta = b - a < 1.0 and h0 == 0
            z0, z1 = PISO + h0 + 0.004, PISO + h1 - 0.004
            a, b = a + 0.004, b - 0.004
            p = lambda mat, s0, s1, y0, y1, d0, d1, **kw: w.pieza(mat, s0, s1, y0, y1, d0, d1, "abertura", sale=0.5, u=u, sem=k * 50 + int(s0 * 9 + y0 * 5), **kw)
            for s0, s1, y0, y1 in ((a, b, z1 - m, z1), (a, b, z0, z0 + m), (a, a + m, z0 + m, z1 - m), (b - m, b, z0 + m, z1 - m)):
                p("aluminio", s0, s1, y0, y1, -0.045, 0.045, bisel=0.0015)
            hojas = 1 if puerta or b - a < 0.8 else 2
            ancho = (b - a - 2 * m) / hojas
            for i in range(hojas):
                s0 = a + m + i * ancho - (0.02 if i else 0)
                s1 = a + m + (i + 1) * ancho + (0.02 if i < hojas - 1 else 0)
                dh = 0.018 if i % 2 else -0.018
                if puerta:
                    p("madera", s0 + 0.002, s1 - 0.002, z0 + m, z1 - m, -0.021, 0.021, veta="z")
                    p("aluminio", s1 - 0.10, s1 - 0.075, z0 + 0.85, z0 + 1.30, 0.045, 0.065)
                    continue
                for c0, c1, y0, y1 in ((s0, s1, z1 - m - g, z1 - m), (s0, s1, z0 + m, z0 + m + g), (s0, s0 + g, z0 + m + g, z1 - m - g), (s1 - g, s1, z0 + m + g, z1 - m - g)):
                    p("aluminio", c0, c1, y0, y1, dh - 0.015, dh + 0.015, bisel=0.0015)
                sale = (1 - suave(q)) * 0.5
                vidrios.append((w.punto((s0 + s1) / 2, dh + sale, (z0 + z1) / 2), w.g, s1 - s0 - 2 * g, z1 - z0 - 2 * m - 2 * g))
            c = lambda s0, s1, y0, y1: w.pieza("cenefa", s0, s1, y0, y1, cara - 0.012, cara + 0.014, "terminacion", sale=0.25, u=u * 0.6, sem=k)
            c(a - t, b + t, z1, z1 + t)
            c(a - t, a, z0, z1)
            c(b, b + t, z0, z1)
            if h0 > 0.1:
                c(a - t - 0.03, b + t + 0.03, z0 - 0.05, z0)
    return vidrios


def interior(o):
    """Lo que se ve por las aberturas y por el entramado abierto."""
    paso = 0.122
    y = -W / 2 + PROF + paso / 2
    k = 0
    while y < W / 2 - PROF:
        x, j = L / 2 - PROF, 0
        while x > -L / 2 + PROF + 0.01:
            w = 2.44 if j else 0.61 * (1 + k % 4)
            x0 = max(-L / 2 + PROF, x - w)
            o.caja("piso", ((x + x0) / 2, y, PISO + 0.008), (x - x0 - 0.001, paso - 0.001, 0.016), "interior", desde=(0, 0, 0.3), sem=k * 31 + j, bisel=0.0008)
            x = x0
            j += 1
        y += paso
        k += 1
    d = 0.012
    vz = [(a, b, PISO + h0, PISO + h1) for a, b, h0, h1 in FONDO]
    vf = [(a, b, PISO + h0, PISO + h1) for a, b, h0, h1 in FRENTE]
    x, k = L / 2 - PROF, 0
    while x > -L / 2 + PROF + 0.01:
        x0 = max(-L / 2 + PROF, x - 1.22)
        for v, y in ((vz, W / 2 - PROF - d / 2), (vf, -W / 2 + PROF + d / 2)):
            for q in tramos_libres(x0 + 0.001, x - 0.001, v, PISO + 0.016, PISO + MURO - 0.02):
                o.caja("chapon", ((q[0] + q[1]) / 2, y, (q[2] + q[3]) / 2), (q[1] - q[0], d, q[3] - q[2]), "interior", u_de(x0), (0, -0.3, 0), veta=2, sem=k, bisel=0.001)
        x = x0
        k += 1
    for y0 in (-1, 0, 1, 2):
        a = -W / 2 + PROF + (y0 + 1) * 1.175
        o.caja("chapon", (L / 2 - PROF - d / 2, a + 0.5875, PISO + MURO / 2), (d, 1.173, MURO - 0.04), "interior", 0.0, sem=500 + y0, veta=2, bisel=0.001)
    for q in tramos_libres(-W / 2 + PROF + d, W / 2 - PROF - d, [(1.72 - W / 2, 3.16 - W / 2, PISO + 0.95, PISO + 2.10)], PISO + 0.016, PISO + MURO - 0.02):
        o.caja("chapon", (-L / 2 + PROF + d / 2, (q[0] + q[1]) / 2, (q[2] + q[3]) / 2), (d, q[1] - q[0], q[3] - q[2]), "interior", 1.0, sem=520, veta=2, bisel=0.001)
    # tabique con dormitorio detrás
    xt = -0.55
    o.caja("chapon", (xt, 0.9, PISO + MURO / 2), (0.1, W - 2 * PROF - 1.8, MURO - 0.03), "interior", u_de(xt), (0, 0, 0), veta=2, sem=610, bisel=0.001)
    # cielorraso a la vista: machimbre sobre los cabios
    zc = PISO + MURO + tan(PEND) * (W / 2)
    for lado in (-1, 1):
        for j in range(22):
            s = 0.10 + j * 0.122
            if s > (W / 2 - 0.05) / cos(PEND):
                break
            x, k = L / 2 - PROF, 0
            while x > -L / 2 + PROF + 0.01:
                x0 = max(-L / 2 + PROF, x - 2.44)
                c = ((x + x0) / 2, lado * cos(PEND) * s - lado * sin(PEND) * 0.008, zc - sin(PEND) * s - cos(PEND) * 0.008)
                o.caja("piso", c, (x - x0 - 0.001, 0.120, 0.012), "interior", u_de(x0) + 0.05, (0, 0, -0.2), ("x", -lado * PEND), 0, 0.0008, sem=lado * 1000 + j * 10 + k)
                x = x0
                k += 1


def terminaciones(o):
    e = OSB + MEMB + CLAV + 0.004 + SID + 0.012
    base_ = PISO - PLACA - TIRANTE
    z1 = PISO + MURO
    t = 0.09
    for sx, u in ((1, 0.0), (-1, 1.0)):
        for sy in (-1, 1):
            x, y = sx * L / 2, sy * W / 2
            alto = z1 - base_ - 0.02
            zc = (z1 + base_) / 2 - 0.02
            o.caja("cenefa", (x + sx * (e - t / 2), y + sy * (e - 0.011), zc), (t, 0.022, alto), "terminacion", u, (0, sy * 0.2, 0), sem=int(x * 3 + y))
            o.caja("cenefa", (x + sx * (e - 0.011), y + sy * (e - t / 2 - 0.011), zc), (0.022, t - 0.022, alto), "terminacion", u, (sx * 0.2, 0, 0), sem=int(x * 5 + y))
    # faja de abajo
    x, k = L / 2, 0
    while x > -L / 2 + 0.01:
        x0 = max(-L / 2, x - 3.05)
        for sy in (-1, 1):
            o.caja("cenefa", ((x + x0) / 2, sy * (W / 2 + e - 0.016), base_ - 0.045), (x - x0 - 0.001, 0.022, 0.11), "terminacion", u_de(x0), (0, sy * 0.2, 0), sem=k)
        x = x0
        k += 1
    for sx, u in ((1, 0.0), (-1, 1.02)):
        o.caja("cenefa", (sx * (L / 2 + e - 0.016), 0, base_ - 0.045), (0.022, W, 0.11), "terminacion", u, (sx * 0.2, 0, 0), sem=77)


def casa(p):
    o = Obra(p)
    pilotes = base(o) + deck(o)
    f = Pared(o, (-L / 2, -W / 2), (1, 0), (0, -1), L, [(a + L / 2, b + L / 2, h0, h1) for a, b, h0, h1 in FRENTE], lambda s: u_de(-L / 2 + s))
    t = Pared(o, (-L / 2, W / 2), (1, 0), (0, 1), L, [(a + L / 2, b + L / 2, h0, h1) for a, b, h0, h1 in FONDO], lambda s: u_de(-L / 2 + s))
    d = Pared(o, (L / 2, -W / 2), (0, 1), (1, 0), W, [], lambda s: -0.02, PROF)
    i = Pared(o, (-L / 2, -W / 2), (0, 1), (-1, 0), W, [(1.72, 3.16, 0.95, 2.10)], lambda s: 1.0 + s / L, PROF)
    for w in (f, t, d, i):
        w.entramado()
        w.capas()
    r = techo(o)
    hastial(o, L / 2, 1, r["zc"])
    hastial(o, -L / 2, -1, r["zc"])
    interior(o)
    v = aberturas(o, (f, t, i))
    terminaciones(o)
    return {"cajas": o.cajas, "pilotes": pilotes, "vidrios": v, **r}


if __name__ == "__main__":
    for p in (0, 0.3, 0.72):
        c = casa(p)
        print(p, {k: len(v) for k, v in c["cajas"].items()}, len(c["pilotes"]), len(c["chapas"]), len(c["vidrios"]))

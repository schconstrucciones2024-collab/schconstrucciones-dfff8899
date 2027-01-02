"""Genera las ilustraciones de las páginas de servicios. Uso:

  python servicios.py <salida.png> <woodframe|tradicional|mobiliario> <ancho px> <alto px> <muestras>

Son dibujos de cómo se construye, no obras de SCH: la página lo aclara. Usan los mismos materiales, luz y vegetación que la portada.
La hora, el lado del sol y la parte del cielo que se ve están en cielo-servicios.json, uno por ilustración.
Variables de entorno para probar: EXPO (exposición), HILOS (núcleos) y RECORTE ("x0 y0 x1 y1", para rehacer solo ese pedazo).
"""
import json
import math
import os
import random
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Vector, noise  # noqa: E402

import casa as C  # noqa: E402
import escena as E  # noqa: E402

salida, cual, ancho, alto, muestras = sys.argv[1:6]

# cada ilustración mira para otro lado que la portada: lleva su propio cielo
E.RECETA = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "cielo-servicios.json")))[cual]
E.CIELOS = f"{E.CIELOS}/{cual}"
LUZ = E.RECETA["horas"][0]["p"]


def camara(desde, hacia, lente, sube=0.0):
    c = bpy.data.objects.new("camara", bpy.data.cameras.new("camara"))
    bpy.context.scene.collection.objects.link(c)
    bpy.context.scene.camera = c
    c.location = desde
    # mira horizontal y corrige con la lente, para que las verticales queden a plomo
    d = Vector((hacia[0] - desde[0], hacia[1] - desde[1], 0))
    c.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    c.data.lens, c.data.sensor_width = lente, 36
    c.data.shift_y = (hacia[2] - desde[2]) / d.length * lente / 36 + sube
    c.data.clip_start, c.data.clip_end = 0.02, 6000


def caja(x0, x1, y0, y1, z0, z1, veta=0, sem=0.5, bisel=0.002, rot=None):
    r = random.Random(sem * 977 + x0 * 13 + y0 * 7 + z0)
    return (((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)), rot, veta, r.random(), r.random(), bisel)


def cajas(M, nombre, mat, lista):
    return E.malla_cajas(nombre, lista, M[mat], E.MUESTRA.get(mat))


# ---------- Woodframe: adentro del entramado ----------


def woodframe():
    e = E.Escena()
    e.poner(0.0, "ancho")
    e.mundo.poner(LUZ)
    bpy.data.objects.remove(bpy.data.objects["camara"])
    camara((2.75, 1.55, C.PISO + 1.5), (-4.4, -1.35, C.PISO + 1.62), 20)


# ---------- Tradicional: la pared se levanta ladrillo por ladrillo ----------

LAD, ANCHO_L, ALTO_L, JUNTA = 0.232, 0.112, 0.0555, 0.013
HILADA = ALTO_L + JUNTA
MEDIO = ANCHO_L + JUNTA  # media soga: lo que se corre una hilada de la otra


def ladrillos(M, nombre, lista):
    """Ladrillos macizos con las aristas gastadas. Cada uno: (esquina, largo, ancho, dirección del largo, de través, semilla). Cada cara usa su foto."""
    V, F, UV, A = [], [], [], []
    g = 0.0035
    for (ox, oy, oz), largo, ancho, (ex, ey), (tx, ty), sem in lista:
        r = random.Random(sem)
        dim = (largo, ancho, ALTO_L)
        azar = r.random()
        # caras: eje normal, sentido, eje horizontal y vertical de su foto, familia
        esquinas = {}
        for n, s, u, v, fam in ((1, 0, 0, 2, "soga"), (1, 1, 0, 2, "soga"), (0, 0, 1, 2, "punta"), (0, 1, 1, 2, "punta"), (2, 0, 0, 1, "tabla"), (2, 1, 0, 1, "tabla")):
            x, y, cw, ch, cols, tot, w, h, fl, fa = E.ATLAS[fam]
            cual = r.randrange(tot)
            cx, cy = x + (cual % cols) * cw + 10, y + (cual // cols) * ch + 10
            f = (min(1, dim[u] / fl), min(1, dim[v] / fa))
            d0 = (r.random() * (1 - f[0]), r.random() * (1 - f[1]))
            base = len(V)
            for a, b in ((0, 0), (1, 0), (1, 1), (0, 1)):
                p = [0.0, 0.0, 0.0]
                p[n] = dim[n] * s
                p[u] = g + (dim[u] - 2 * g) * a
                p[v] = g + (dim[v] - 2 * g) * b
                c = [0, 0, 0]
                c[n], c[u], c[v] = s, a, b
                esquinas.setdefault(tuple(c), {})[n] = len(V)
                V.append((ox + ex * p[0] + tx * p[1], oy + ey * p[0] + ty * p[1], oz + p[2]))
                A.append(azar)
                UV.append(((cx + (d0[0] + a * f[0]) * w) / 2048, 1 - (cy + (1 - d0[1] - b * f[1]) * h) / 2048))
            F.append([base, base + 1, base + 2, base + 3])
        # chaflanes: une cada par de esquinas vecinas y tapa los vértices
        for k, c in enumerate(esquinas):
            F.append([esquinas[c][0], esquinas[c][1], esquinas[c][2]])
            for eje in range(3):
                if c[eje] == 0:
                    d = list(c)
                    d[eje] = 1
                    q = esquinas[tuple(d)]
                    o = [i for i in range(3) if i != eje]
                    F.append([esquinas[c][o[0]], q[o[0]], q[o[1]], esquinas[c][o[1]]])
    import numpy as np

    me = bpy.data.meshes.new(nombre)
    me.from_pydata(V, [], F)
    me.uv_layers.new(name="UV").data.foreach_set("uv", np.array([UV[k] for f in F for k in f], np.float32).ravel())
    me.attributes.new("azar", "FLOAT", "POINT").data.foreach_set("value", np.array(A, np.float32))
    me.materials.append(M["ladrillo"])
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(nombre, me))
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.shade_flat()


def muro(M):
    """Dos paredes de ladrillo común sobre su platea, que terminan en escalera, con el revoque que avanza desde la derecha."""
    LX, LY, Z0 = 3.9, 2.6, 0.22
    # el antepecho y el dintel caen justo en una hilada
    vano = (0.35, 1.95, Z0 + 14 * HILADA, Z0 + 30 * HILADA)
    dintel = vano[3] + 2 * HILADA
    r = random.Random(4)
    filas = round(2.6 / HILADA)
    lista, mezcla = [], []

    def pared(origen, e, t, largo, hay, esquina=0, vanos=()):
        """`e` va a lo largo y `t` hacia adentro. `esquina` dice en qué hiladas (pares o impares) esta pared ocupa la esquina."""
        for f in range(filas):
            z = Z0 + f * HILADA + JUNTA
            s = 0.0 if f % 2 == esquina else MEDIO
            k = 0
            while s < largo - 0.03:
                trozos = [(s, min(largo, s + LAD))]
                for va, vb, z0, z1 in vanos:
                    if z + ALTO_L > z0 + 1e-6 and z < z1:
                        trozos = [q for a, b in trozos for q in ((a, min(b, va)), (max(a, vb), b)) if q[1] - q[0] > 0.03]
                for a, b in trozos:
                    if not hay(s, f):
                        continue
                    hundido = r.gauss(0, 0.0012)
                    px, py = origen[0] + e[0] * a + t[0] * hundido, origen[1] + e[1] * a + t[1] * hundido
                    lista.append(((px, py, z), b - a, ANCHO_L, e, t, f * 1009 + k * 7 + round(origen[0] * 13)))
                    # la mezcla: debajo y al costado de cada ladrillo, 7 mm más adentro que la cara. No sale por las puntas a la
                    # vista: la esquina, la mocheta de la ventana y el escalón. Contra el ladrillo de la otra pared sí va.
                    punta = a < 0.02 or any(abs(a - vb) < 1e-6 for _, vb, _, _ in vanos) or not hay(max(0.0, s - LAD - JUNTA), f)
                    a0 = a + 0.007 if punta else a - JUNTA - 0.007
                    b0 = b - 0.007
                    c = [origen[i] + e[i] * (a0 + b0) / 2 + t[i] * ANCHO_L / 2 for i in (0, 1)]
                    d = [abs(e[i]) * (b0 - a0) + abs(t[i]) * (ANCHO_L - 0.014) for i in (0, 1)]
                    mezcla.append(caja(c[0] - d[0] / 2, c[0] + d[0] / 2, c[1] - d[1] / 2, c[1] + d[1] / 2, z - JUNTA - 0.002, z + ALTO_L - 0.004, sem=k + f, bisel=0.001))
                s += LAD + JUNTA
                k += 1

    escalera = lambda f0, corre: (lambda s, f: s > -0.01 and f - f0 <= (s + 0.06) / corre)
    pared((-LX, -LY), (1, 0), (0, 1), 2 * LX, escalera(12, (LAD + JUNTA) / 2), 0, [(vano[0] + LX, vano[1] + LX, vano[2], dintel)])
    pared((-LX, -LY), (0, 1), (1, 0), 2 * LY, escalera(12, 1.02), 1)
    pared((LX, LY), (-1, 0), (0, -1), 2 * LX, lambda s, f: s < 3.4 + (filas - f) * 0.1225)
    ladrillos(M, "muro", lista)
    cajas(M, "mezcla", "mortero", mezcla)

    hz = [caja(-LX - 0.12, LX + 0.12, -LY - 0.12, LY + 0.12, -0.2, Z0, sem=1, bisel=0.012)]
    hz.append(caja(vano[0] - 0.22, vano[1] + 0.22, -LY - 0.004, -LY + ANCHO_L, vano[3], dintel, sem=2, bisel=0.004))
    hz.append(caja(vano[0] - 0.05, vano[1] + 0.05, -LY - 0.045, -LY + ANCHO_L + 0.02, vano[2] - 0.045, vano[2] + 0.006, sem=3, bisel=0.004))
    # losa: arranca donde el muro ya está terminado y le asoman los hierros
    tl, x0 = Z0 + filas * HILADA, 0.1
    hz.append(caja(x0, LX + 0.55, -LY - 0.55, LY + 0.4, tl, tl + 0.16, sem=4, bisel=0.006))
    cajas(M, "hormigon", "hormigon", hz)
    hierro = E.liso("hierro", (0.30, 0.15, 0.085), 0.8, 0.2, variacion=0.2)
    M["hierro"] = hierro
    fe = []
    for i in range(16):
        y = -LY - 0.36 + i * 0.38
        fe.append(caja(x0 - r.uniform(0.34, 0.42), x0 + 0.05, y - 0.005, y + 0.005, tl + 0.045, tl + 0.055, sem=i, bisel=0.002))
    cajas(M, "hierros", "hierro", fe)
    # puntales de la losa, adentro
    pu = [caja(x - 0.04, x + 0.04, y - 0.04, y + 0.04, Z0, tl, veta=2, sem=x * y) for x in (0.4, 1.6, 2.8) for y in (-1.4, 0.0, 1.4)]
    pu += [caja(0.1, 3.4, y - 0.045, y + 0.045, tl - 0.14, tl, sem=y) for y in (-1.4, 0.0, 1.4)]
    cajas(M, "puntales", "pino", pu)
    # encofrado de la losa: tablas
    cajas(M, "encofrado", "tabla", [caja(x0 + 0.02, LX - 0.1, -LY + ANCHO_L + 0.02 + i * 0.15, -LY + ANCHO_L + 0.165 + i * 0.15, tl - 0.025, tl - 0.001, sem=i) for i in range(33)])

    # revoque grueso y, sobre él, el fino: cada mano llega un poco menos lejos que la anterior
    def mano(nombre, mat, borde, esp, y):
        n = 90
        z0, z1 = Z0 + 0.002, tl - 0.001
        V, F = [], []
        xs = [borde + 0.10 * noise.noise(Vector((i * 0.09, borde, 3.0))) + 0.035 * noise.noise(Vector((i * 0.45, borde, 7.0))) for i in range(n + 1)]
        for i in range(n + 1):
            z = z0 + (z1 - z0) * i / n
            V += [(xs[i], y, z), (xs[i] + 0.012, y - esp, z), (LX + 0.012, y - esp, z)]
        for i in range(n):
            a = i * 3
            F += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
        import numpy as np

        UV = [(V[k][0], V[k][2]) for f in F for k in f]
        E.crear_malla(nombre, V, np.array(F), UV, [0.5] * len(V), mat)
        return y - esp

    y = mano("grueso", M["grueso"], 2.18, 0.014, -LY - 0.002)
    mano("fino", M["fino"], 2.95, 0.006, y)
    return tl


def tradicional():
    e = E.Escena()
    e.limpiar()
    for o in [o for o in bpy.data.objects if o.type == "MESH" and o.name.split("_")[0].split(".")[0] in ("ladrillos", "remate", "pilares", "refractario", "losa", "apoyos", "tapa")]:
        bpy.data.objects.remove(o)
    M = e.M
    M["grueso"] = E.pbr("grueso", "revoque", (0.80, 0.78, 0.74), variacion=0.0, normal=1.6)
    M["fino"] = E.pbr("fino", "revoqueFino", (1.05, 1.04, 1.0), variacion=0.0)
    muro(M)
    # una pila de ladrillos lista para la próxima hilada
    r = random.Random(9)
    pila = []
    for c in range(8):
        for i in range(6):
            for j in range(3):
                if c == 7 and i * 3 + j > 7:
                    continue
                a, b, giro = (i * 0.118, j * 0.238, 0) if c % 2 else (j * 0.238, i * 0.118, 1)
                x, y, z = -2.55 + a + r.gauss(0, 0.004), -4.35 + b + r.gauss(0, 0.004), 0.01 + c * (ALTO_L + 0.001)
                g = r.gauss(0, 0.012)
                e1 = (math.cos(g), math.sin(g)) if giro else (-math.sin(g), math.cos(g))
                t1 = (-e1[1], e1[0]) if giro else (e1[1], -e1[0])
                o = (x, y, z)
                pila.append((o, LAD, ANCHO_L, e1, t1, c * 100 + i * 10 + j))
    ladrillos(M, "pila", pila)
    e.mundo.poner(LUZ)
    camara((-5.6, -6.6, 1.55), (0.2, -2.3, 1.62), 27)


# ---------- Mobiliario: una cocina de madera ----------


def mobiliario():
    e = E.Escena(ambiente=True)
    e.limpiar()
    for o in [o for o in bpy.data.objects if o.type == "MESH" and o.name.split("_")[0].split(".")[0] in ("ladrillos", "remate", "pilares", "refractario", "losa", "apoyos", "tapa")]:
        bpy.data.objects.remove(o)
    M = e.M
    M["yeso"] = E.liso("yeso", (0.83, 0.82, 0.79), 0.75, variacion=0.0)
    M["mesadaPino"] = E.pbr("mesadaPino", "tablaPino", (1.22, 1.02, 0.80), variacion=0.10, brillo=0.5, rugo=0.42)
    X0, X1, Y0, Y1, H, z = -2.9, 2.9, -5.2, 1.9, 2.55, C.PISO
    v = (-1.75, 0.65, 1.12, 2.12)  # ventana del fondo: x0, x1, antepecho, dintel
    w = (-2.6, -0.4, 0.0, 2.15)  # ventanal de la izquierda: y0, y1
    # piso, paredes y cielorraso
    piso, k, x = [], 0, X0
    while x < X1:
        y, j = Y0 - (k % 3) * 0.7, 0
        while y < Y1:
            piso.append(caja(x, x + 0.1205, max(Y0, y), min(Y1, y + 2.44) - 0.001, z - 0.02, z, veta=1, sem=k * 31 + j, bisel=0.0008))
            y += 2.44
            j += 1
        x += 0.122
        k += 1
    cajas(M, "piso_int", "piso", piso)
    # contrapiso y soleras: sin nada abajo, por las juntas y contra las paredes se ve la arena al sol como una raya blanca
    cajas(M, "contrapiso", "piso", [
        caja(X0 - 0.14, X1 + 0.14, Y0, Y1 + 0.14, z - 0.06, z - 0.021, bisel=0),
        caja(X0 - 0.14, X1 + 0.14, Y1, Y1 + 0.14, z - 0.021, z - 0.0005, bisel=0),
        caja(X0 - 0.14, X0, Y0, Y1, z - 0.021, z - 0.0005, veta=1, bisel=0),
        caja(X1, X1 + 0.14, Y0, Y1, z - 0.021, z - 0.0005, veta=1, bisel=0),
    ])
    par = [caja(a, b, Y1, Y1 + 0.14, z + c, z + d, sem=1, bisel=0) for a, b, c, d in C.tramos_libres(X0 - 0.14, X1 + 0.14, [v], 0, H)]
    par += [caja(X0 - 0.14, X0, a, b, z + c, z + d, veta=1, sem=2, bisel=0) for a, b, c, d in C.tramos_libres(Y0, Y1, [w], 0, H)]
    par += [caja(X1, X1 + 0.14, Y0, Y1, z, z + H, veta=1, sem=3, bisel=0)]
    cajas(M, "paredes", "yeso", par)
    cielo, k, y = [], 0, Y0
    while y < Y1 + 0.14:  # apoya sobre las paredes: si solo las toca, por la arista se cuela el sol
        cielo.append(caja(X0 - 0.14, X1 + 0.14, y, y + 0.1205, z + H, z + H + 0.014, sem=k, bisel=0.0015))
        y += 0.122
        k += 1
    cajas(M, "cielorraso", "tabla", cielo)
    cajas(M, "vigas", "pino", [caja(x - 0.035, x + 0.035, Y0, Y1, z + H - 0.16, z + H, veta=1, sem=x) for x in (-2.1, -0.9, 0.3, 1.5, 2.7)])
    # marcos de las aberturas
    ma, t = [], 0.045
    for a, b in ((v[0], v[0] + t), (v[1] - t, v[1]), ((v[0] + v[1]) / 2 - t / 2, (v[0] + v[1]) / 2 + t / 2)):
        ma.append(caja(a, b, Y1 + 0.03, Y1 + 0.09, z + v[2], z + v[3], veta=2))
    for a, b in ((v[2], v[2] + t), (v[3] - t, v[3])):
        ma.append(caja(v[0], v[1], Y1 + 0.03, Y1 + 0.09, z + a, z + b))
    for a, b in ((w[0], w[0] + t), (w[1] - t, w[1]), ((w[0] + w[1]) / 2 - t / 2, (w[0] + w[1]) / 2 + t / 2)):
        ma.append(caja(X0 - 0.09, X0 - 0.03, a, b, z + w[2], z + w[3], veta=2))
    for a, b in ((0.0, t), (w[3] - t, w[3])):
        ma.append(caja(X0 - 0.09, X0 - 0.03, w[0], w[1], z + a, z + b, veta=1))
    cajas(M, "marcos", "aluminio", ma)

    # mesada del fondo: tapa de pino en tres tablas, sobre tabiques de drywall, con estante abajo
    a0, a1, prof, alt = -2.05, 2.75, 0.62, 0.90
    y1 = Y1 - 0.002
    tapa = [caja(a0 + 0.001 * i, a1, y1 - prof + i * prof / 3, y1 - prof + (i + 1) * prof / 3 - 0.0006, z + alt - 0.045, z + alt, sem=70 + i, bisel=0.0025) for i in range(3)]
    tapa += [caja(a0 + 0.09, a1 - 0.02, y1 - prof + 0.05 + i * 0.178, y1 - prof + 0.05 + (i + 1) * 0.178 - 0.0006, z + 0.34, z + 0.372, sem=80 + i) for i in range(3)]
    yeso = [caja(x, x + 0.09, y1 - prof + 0.025, y1, z, z + alt - 0.045, veta=2, sem=x, bisel=0.002) for x in (a0 + 0.02, a0 + 1.60, a1 - 1.65, a1 - 0.11)]
    # isla: cuerpo de drywall con un nicho y tapa de pino que vuela
    ix0, ix1, iy0, iy1 = -0.35, 1.75, -0.95, -0.15
    tapa += [caja(ix0 - 0.10, ix1 + 0.10, iy0 - 0.22 + i * 0.27, iy0 - 0.22 + (i + 1) * 0.27 - 0.0006, z + alt - 0.05, z + alt, sem=90 + i, bisel=0.003) for i in range(4)]
    yeso += [caja(ix0, ix1, iy1 - 0.09, iy1, z, z + alt - 0.05, sem=5), caja(ix0, ix0 + 0.09, iy0, iy1 - 0.09, z, z + alt - 0.05, sem=6), caja(ix1 - 0.09, ix1, iy0, iy1 - 0.09, z, z + alt - 0.05, sem=7),
             caja((ix0 + ix1) / 2 - 0.045, (ix0 + ix1) / 2 + 0.045, iy0, iy1 - 0.09, z, z + alt - 0.05, sem=8)]
    tapa += [caja(ix0 + 0.09, (ix0 + ix1) / 2 - 0.045, iy0 + 0.02, iy1 - 0.09, z + 0.42, z + 0.452, sem=96), caja((ix0 + ix1) / 2 + 0.045, ix1 - 0.09, iy0 + 0.02, iy1 - 0.09, z + 0.42, z + 0.452, sem=97)]
    # estantes de pared
    for i, ze in enumerate((1.42, 1.82)):
        tapa.append(caja(0.95, 2.70, y1 - 0.25, y1, z + ze, z + ze + 0.035, sem=110 + i))
    # banquetas: cuatro patas, dos travesaños y asiento de pino
    for i, (bx, by) in enumerate(((0.12, iy0 - 0.50), (0.88, iy0 - 0.56))):
        a, h = 0.17, 0.64
        tapa += [caja(bx - a, bx + a, by - a, by + a, z + h - 0.035, z + h, sem=130 + i, bisel=0.006)]
        tapa += [caja(bx + sx * 0.135 - 0.019, bx + sx * 0.135 + 0.019, by + sy * 0.135 - 0.019, by + sy * 0.135 + 0.019, z, z + h - 0.035, veta=2, sem=140 + i * 4 + sx + 2 * sy) for sx in (-1, 1) for sy in (-1, 1)]
        tapa += [caja(bx - 0.116, bx + 0.116, by + sy * 0.135 - 0.011, by + sy * 0.135 + 0.011, z + 0.20, z + 0.235, sem=150 + i + sy) for sy in (-1, 1)]
        tapa += [caja(bx + sx * 0.135 - 0.011, bx + sx * 0.135 + 0.011, by - 0.116, by + 0.116, z + 0.27, z + 0.305, veta=1, sem=160 + i + sx) for sx in (-1, 1)]
    cajas(M, "tapas", "mesadaPino", tapa)
    cajas(M, "cuerpos", "yeso", yeso)
    cajas(M, "pileta", "aluminio", [caja(-1.05, -0.35, y1 - prof + 0.12, y1 - 0.14, z + alt - 0.02, z + alt + 0.004, bisel=0.003), caja(-0.71, -0.69, y1 - 0.09, y1 - 0.07, z + alt, z + alt + 0.30, veta=2), caja(-0.71, -0.69, y1 - 0.27, y1 - 0.07, z + alt + 0.28, z + alt + 0.30, veta=1)])

    # vajilla y plantas (Poly Haven, CC0): dan escala
    def pone(id_, x, y, zz, giro=0.0, esc=1.0):
        from mathutils import Matrix

        ruta = f"{E.RECURSOS}/mod/{id_}/{id_}.blend"
        if not os.path.exists(ruta):
            print("falta", id_)
            return
        with bpy.data.libraries.load(ruta) as (a, b):
            b.objects = a.objects
        for o in b.objects:
            if o and o.type == "MESH":
                R = Matrix.Translation((x, y, zz)) @ Matrix.Rotation(math.radians(giro), 4, "Z") @ Matrix.Scale(esc, 4)
                i = bpy.data.objects.new("vajilla_" + o.name, o.data)
                i.matrix_world = R @ o.matrix_basis
                bpy.context.scene.collection.objects.link(i)

    for args in ADORNOS(z, alt, y1, iy0):
        pone(*args)
    e.mundo.poner(LUZ)
    camara((2.35, -4.15, z + 1.42), (-0.35, 1.2, z + 1.02), 27)
    # luz que rebota de atrás de cámara, como si el ambiente siguiera
    l = bpy.data.lights.new("rebote", "AREA")
    l.energy, l.size, l.color = 46, 3.0, (1.0, 0.95, 0.89)
    o = bpy.data.objects.new("rebote", l)
    o.location, o.rotation_euler = (0.6, Y0 + 0.1, z + 1.9), (math.radians(70), 0, 0)
    o.visible_camera = o.visible_glossy = False
    bpy.context.scene.collection.objects.link(o)


def ADORNOS(z, alt, y1, iy0):
    t = z + alt
    return [
        ("potted_plant_01", 2.42, y1 - 0.30, t, 40, 0.62),
        ("wooden_bowl_01", 0.45, iy0 + 0.28, t, 10, 1.0),
        ("ceramic_vase_02", 1.38, iy0 + 0.42, t, 0, 0.72),
        ("ceramic_vase_01", 1.30, y1 - 0.12, z + 1.457, 0, 0.6),
    ]


t0 = time.time()
{"woodframe": woodframe, "tradicional": tradicional, "mobiliario": mobiliario}[cual]()
s = bpy.context.scene
s.render.engine = "CYCLES"
s.cycles.device = "CPU"
s.cycles.samples = int(muestras)
s.cycles.use_adaptive_sampling = True
s.cycles.adaptive_threshold = 0.03 if cual != "mobiliario" else 0.02
s.cycles.use_denoising = True
s.cycles.denoiser = "OPENIMAGEDENOISE"
s.cycles.max_bounces = 8
s.cycles.diffuse_bounces = 5 if cual == "mobiliario" else 4
s.cycles.glossy_bounces = 3
s.cycles.transparent_max_bounces = 16
s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
s.cycles.sample_clamp_indirect = 4.0
s.render.resolution_x, s.render.resolution_y = int(ancho), int(alto)
s.render.film_transparent = False
s.render.image_settings.file_format = "PNG"
s.view_settings.view_transform = "AgX"
s.view_settings.look = "AgX - Medium High Contrast"
s.view_settings.exposure += float(os.environ.get("EXPO", {"mobiliario": "1.35", "tradicional": "0.2", "woodframe": "0.1"}[cual]))
if os.environ.get("HILOS"):
    s.render.threads_mode = "FIXED"
    s.render.threads = int(os.environ["HILOS"])
if os.environ.get("RECORTE"):  # "x0 y0 x1 y1" en píxeles: para rehacer solo un pedazo de una imagen terminada
    x0, y0, x1, y1 = map(float, os.environ["RECORTE"].split())
    s.render.use_border = True
    s.render.border_min_x, s.render.border_max_x = x0 / int(ancho), x1 / int(ancho)
    s.render.border_min_y, s.render.border_max_y = 1 - y1 / int(alto), 1 - y0 / int(alto)
s.render.filepath = os.path.abspath(salida)
print("escena lista", round(time.time() - t0, 1), "s", flush=True)
bpy.ops.render.render(write_still=True)
print("total", round(time.time() - t0, 1), "s", flush=True)

"""
Rocas de la costa del visor 3D: piedras escaneadas de Poly Haven (CC0), redondeadas como el granito gastado por el mar.

Uso (con el Python de Blender: `pip install bpy`, o `blender -b -P rocas.py -- <entrada> <salida>`):
  python3 rocas.py <carpeta con los modelos> <carpeta de salida>

En la carpeta de entrada va una carpeta por modelo, tal como se baja de https://polyhaven.com en glTF 1k:
  namaqualand_boulder_03, _04, _05 y _06, y rock_07.

Cada piedra se pasa a una malla pareja, se le gastan los filos y se simplifica en dos niveles de detalle. Las dos últimas son macizos:
varias de esas piedras apoyadas y fundidas entre sí. Se guardan la forma, las normales de la malla fina y cuánta luz llega a cada punto;
el color y el grano los pone el visor con una textura de granito.

Salida:
  rocas.bin   por piedra y nivel: posiciones (int16 × 3), normales (int8 × 3 + luz uint8), grietas (uint8, a múltiplo de 4) e índices (uint16)
  rocas.json  cantidades, tamaño y curvas de nivel de cada una (para repartirlas y para treparlas, o chocar con ellas, al caminar)

Necesita además `numpy` y `opencv-python-headless` (las curvas de nivel).
"""
import json
import math
import os
import random
import struct
import sys

import bpy
import cv2
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ORIGEN = {
    "laja": "namaqualand_boulder_03",
    "bloque": "namaqualand_boulder_04",
    "canto": "namaqualand_boulder_05",
    "partida": "namaqualand_boulder_06",
    "lomo": "rock_07",
}
# Vueltas de suavizado (más = más gastada) y triángulos de cada nivel.
GASTE = {"laja": 13, "bloque": 16, "canto": 9, "partida": 8, "lomo": 7}
# Cuánto se hunde cada una en el suelo: ninguna queda en puntas de pie.
HUNDIDA = {"laja": 0.1, "bloque": 0.12, "canto": 0.2, "partida": 0.24, "lomo": 0.1}
TRIANGULOS = {"piedra": (1700, 380), "macizo": (4200, 900)}
# Macizos: (piedra, x, y, giro, escala horizontal, alto, hundida), en unidades del radio del conjunto.
MACIZOS = {
    "punta": [
        ("laja", -0.12, 0.05, 0.4, 0.62, 0.55, 0.16),
        ("lomo", 0.48, -0.18, 1.9, 0.44, 0.5, 0.1),
        ("bloque", -0.52, -0.22, 2.6, 0.34, 0.42, 0.12),
        ("canto", 0.2, 0.5, 0.9, 0.38, 0.4, 0.08),
        ("partida", -0.42, 0.5, 4.1, 0.3, 0.36, 0.08),
        ("lomo", 0.1, -0.6, 3.4, 0.34, 0.34, 0.06),
    ],
    "restinga": [
        ("lomo", -0.45, 0.02, 0.2, 0.58, 0.34, 0.08),
        ("laja", 0.34, 0.16, 2.2, 0.52, 0.3, 0.1),
        ("canto", 0.02, -0.42, 0.5, 0.44, 0.3, 0.07),
        ("lomo", 0.68, -0.26, 1.2, 0.3, 0.26, 0.05),
        ("partida", -0.18, 0.52, 5.2, 0.3, 0.28, 0.06),
    ],
}
FONDO = -0.14  # lo que queda bajo tierra: la malla se corta ahí


def limpiar():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def activar(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def aplicar(ob, tipo, **kw):
    m = ob.modifiers.new("m", tipo)
    for k, v in kw.items():
        setattr(m, k, v)
    activar(ob)
    bpy.ops.object.modifier_apply(modifier=m.name)


def normalizar(ob):
    """Centro en planta en el origen, apoyada en z = 0 y con radio horizontal 1."""
    P = [v.co for v in ob.data.vertices]
    cx = (min(p.x for p in P) + max(p.x for p in P)) / 2
    cy = (min(p.y for p in P) + max(p.y for p in P)) / 2
    z0 = min(p.z for p in P)
    r = max(math.hypot(p.x - cx, p.y - cy) for p in P)
    ob.data.transform(Matrix.Scale(1 / r, 4) @ Matrix.Translation((-cx, -cy, -z0)))


def cargar(entrada, nombre):
    antes = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(entrada, nombre, nombre + ".gltf"))
    mallas = [o for o in bpy.data.objects if o not in antes and o.type == "MESH"]
    ob = mallas[0]
    ob.data.transform(ob.matrix_world)
    ob.parent = None
    ob.matrix_world = Matrix.Identity(4)
    normalizar(ob)
    return ob


def gastar(ob, celda, vueltas):
    aplicar(ob, "REMESH", mode="VOXEL", voxel_size=celda, use_smooth_shade=True)
    aplicar(ob, "SMOOTH", factor=0.5, iterations=vueltas)


def cortar(ob, z):
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(ob.data)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z), plane_no=(0, 0, -1), clear_outer=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()


def fibonacci(n):
    for i in range(n):
        z = 1 - (i + 0.5) / n
        a = i * math.pi * (3 - math.sqrt(5))
        r = math.sqrt(1 - z * z)
        yield Vector((math.cos(a) * r, math.sin(a) * r, z))


DIRS = list(fibonacci(72))


def luz(bvh, p, n, alcance):
    """Parte del cielo que ve un punto (0–1), con el suelo en z = 0; `alcance` corto = solo grietas."""
    t = n.orthogonal().normalized()
    b = n.cross(t)
    q = p + n * 0.012
    libre = total = 0.0
    for d in DIRS:
        w = d.z
        r = t * d.x + b * d.y + n * d.z
        total += w
        if r.z < 0 and p.z >= 0 and -p.z / r.z < alcance:
            continue
        if bvh.ray_cast(q, r, alcance)[0] is None:
            libre += w
    return libre / total


def exportar(ob, fina, triangulos):
    """Simplifica a `triangulos` y toma de la malla fina las normales y la luz."""
    copia = ob.copy()
    copia.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(copia)
    aplicar(copia, "TRIANGULATE")
    aplicar(copia, "DECIMATE", ratio=min(1, triangulos / len(copia.data.polygons)))
    cortar(copia, FONDO)
    me = copia.data
    bvh, normales = fina
    P, N, L, G = [], [], [], []
    for v in me.vertices:
        _, n, i, _ = bvh.find_nearest(v.co)
        n = (normales[i] * 2 + v.normal).normalized()
        P.append(v.co.copy())
        N.append(n)
        L.append(luz(bvh, v.co, n, 3.0))
        G.append(luz(bvh, v.co, n, 0.16))
    F = [tuple(p.vertices) for p in me.polygons]
    bpy.data.objects.remove(copia)
    return P, N, L, G, F


def fina_de(ob):
    me = ob.data
    V = [v.co.copy() for v in me.vertices]
    F = [tuple(p.vertices) for p in me.polygons]
    # normal suave de cada cara fina: el promedio de las de sus vértices
    nn = [sum((me.vertices[i].normal for i in f), Vector()).normalized() for f in F]
    return BVHTree.FromPolygons(V, F), nn


# Curvas de nivel: cuántos escalones tiene cada tipo de piedra y con qué grilla se mide.
ESCALONES = {"piedra": 6, "macizo": 14}
GRILLA = 160


def curvas(bvh, alto, n):
    """La piedra como la siente un pie: `n` escalones del mismo alto; de cada uno, sus contornos en planta (x, z del visor, en centésimos de radio)."""
    paso = 2.1 / GRILLA
    H = np.full((GRILLA, GRILLA), -1.0, np.float32)
    for j in range(GRILLA):
        for i in range(GRILLA):
            x, z = -1.05 + (i + 0.5) * paso, -1.05 + (j + 0.5) * paso
            q = bvh.ray_cast(Vector((x, -z, 3)), Vector((0, 0, -1)))[0]
            if q is not None:
                H[j, i] = q.z
    salida = []
    for k in range(1, n + 1):
        corte = ((H >= alto * (k - 0.5) / n) * 255).astype(np.uint8)
        aros = []
        for c in cv2.findContours(corte, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]:
            if cv2.contourArea(c) * paso * paso < 0.004:
                continue
            c = cv2.approxPolyDP(c, 0.022 / paso, True)[:, 0]
            if len(c) >= 3:
                aros.append([round((-1.05 + (float(v) + 0.5) * paso) * 100) for p in c for v in p])
        salida.append(aros)
    return salida


def main():
    entrada, salida = [a for a in sys.argv[1:] if a != "--"][-2:]
    random.seed(7)
    limpiar()
    piezas = {}
    for id_, nombre in ORIGEN.items():
        ob = cargar(entrada, nombre)
        ob.name = id_
        gastar(ob, 0.026, GASTE[id_])
        normalizar(ob)
        ob.data.transform(Matrix.Translation((0, 0, -HUNDIDA[id_])))
        piezas[id_] = ob
    for id_, partes in MACIZOS.items():
        copias = []
        for p, x, y, giro, s, alto, hundida in partes:
            c = piezas[p].copy()
            c.data = piezas[p].data.copy()
            h = max(v.co.z for v in c.data.vertices)
            c.data.transform(Matrix.Translation((x, y, -hundida)) @ Matrix.Rotation(giro, 4, "Z") @ Matrix.Diagonal((s, s, alto / h, 1)))
            bpy.context.scene.collection.objects.link(c)
            copias.append(c)
        activar(copias[0])
        for c in copias:
            c.select_set(True)
        bpy.ops.object.join()
        ob = copias[0]
        ob.name = id_
        gastar(ob, 0.017, 3)
        P = [v.co for v in ob.data.vertices]
        r = max(math.hypot(p.x, p.y) for p in P)
        ob.data.transform(Matrix.Scale(1 / r, 4))
        piezas[id_] = ob

    datos, fichas = bytearray(), []
    for id_, ob in piezas.items():
        tipo = "macizo" if id_ in MACIZOS else "piedra"
        fina = fina_de(ob)
        alto = max(v.co.z for v in ob.data.vertices)
        niveles = []
        for t in TRIANGULOS[tipo]:
            P, N, L, G, F = exportar(ob, fina, t)
            inicio = len(datos)
            # posiciones en unidades de radio, con 1,5 = 32767
            for p in P:
                datos += struct.pack("<3h", *(max(-32767, min(32767, round(c / 1.5 * 32767))) for c in (p.x, p.z, -p.y)))
            if len(datos) % 4:
                datos += bytes(4 - len(datos) % 4)
            for n, l in zip(N, L):
                datos += struct.pack("<3bB", *(round(c * 127) for c in (n.x, n.z, -n.y)), round(min(1, l) * 255))
            datos += bytes(round(min(1, g) * 255) for g in G)
            if len(datos) % 4:
                datos += bytes(4 - len(datos) % 4)
            for f in F:
                datos += struct.pack("<3H", *f)
            if len(datos) % 4:
                datos += bytes(4 - len(datos) % 4)
            niveles.append({"desde": inicio, "vertices": len(P), "triangulos": len(F)})
        escalones = curvas(fina[0], alto, ESCALONES[tipo])
        fichas.append({"id": id_, "macizo": tipo == "macizo", "alto": round(alto, 3), "niveles": niveles, "escalones": escalones})
        print(id_, round(alto, 2), [(n["vertices"], n["triangulos"]) for n in niveles], [len(e) for e in escalones], flush=True)
    os.makedirs(salida, exist_ok=True)
    open(os.path.join(salida, "rocas.bin"), "wb").write(datos)
    json.dump({"piedras": fichas}, open(os.path.join(salida, "rocas.json"), "w"), ensure_ascii=False, separators=(",", ":"))
    print("bytes", len(datos))
    if "BLEND" in os.environ:
        for i, ob in enumerate(piezas.values()):
            ob.location.x = i * 2.4
        bpy.ops.wm.save_as_mainfile(filepath=os.environ["BLEND"])


main()

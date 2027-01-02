"""Escena de la portada en Blender (Cycles): materiales, terreno, vegetación, luz del día y cámara.

Se usa desde `render.py`. Las rutas de los recursos descargados (cielos, arena, pinos y pasto de Poly Haven, CC0) van en
la carpeta que indica la variable RECURSOS; las texturas de la casa son las del diseñador 3D (`public/textures`).
"""
import json
import math
import os
import random

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

import casa as C

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TEX = os.path.join(RAIZ, "public", "textures")
RECURSOS = os.environ.get("RECURSOS", "/tmp/b/ph")
PARRILLERO = os.environ.get("PARRILLERO", "/tmp/b/parrillero.json")

lerp = lambda a, b, t: a + (b - a) * t


def curva(claves, p):
    """Interpola una lista [(p, valor o tupla)] con transición suave."""
    if p <= claves[0][0]:
        return claves[0][1]
    for (a, va), (b, vb) in zip(claves, claves[1:]):
        if p <= b:
            t = C.suave((p - a) / (b - a))
            return tuple(lerp(x, y, t) for x, y in zip(va, vb)) if isinstance(va, tuple) else lerp(va, vb, t)
    return claves[-1][1]


# ---------- Materiales ----------


class Nodos:
    """Atajo para armar nodos: n('ShaderNodeMath', op, entradas…)."""

    def __init__(self, mat):
        mat.use_nodes = True
        self.t = mat.node_tree
        self.t.nodes.clear()

    def __call__(self, tipo, entradas=None, **props):
        n = self.t.nodes.new(tipo)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (entradas or {}).items():
            s = n.inputs[k]
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, s)
            else:
                s.default_value = v
        return n

    def une(self, a, b):
        self.t.links.new(a, b)


_img = {}


def imagen(ruta, datos=False):
    k = (ruta, datos)
    if k not in _img:
        i = bpy.data.images.load(ruta)
        if datos:
            i.colorspace_settings.name = "Non-Color"
        _img[k] = i
    return _img[k]


_velo = {}


def velo():
    """El color del cielo a ras del horizonte en la dirección en que se mira: hacia ahí se va lo lejano. Un solo grupo para todos los materiales."""
    if "grupo" in _velo and _velo["grupo"].name in bpy.data.node_groups:
        return _velo["grupo"]
    g = bpy.data.node_groups.new("velo", "ShaderNodeTree")
    g.interface.new_socket("Color", in_out="OUTPUT", socket_type="NodeSocketColor")
    n = Nodos.__new__(Nodos)
    n.t = g
    m = lambda op, *e: n("ShaderNodeMath", dict(enumerate(e)), operation=op).outputs[0]
    d = n("ShaderNodeSeparateXYZ", {0: n("ShaderNodeNewGeometry").outputs["Incoming"]}).outputs
    az = m("ARCTAN2", m("MULTIPLY", d[0], -1.0), d[1])
    uv = n("ShaderNodeCombineXYZ", {0: m("FRACT", m("ADD", m("DIVIDE", az, 2 * math.pi), 0.5)), 1: 0.5 + math.radians(1.1) / math.pi}).outputs[0]
    _velo["cupulas"] = [n("ShaderNodeTexImage", {"Vector": uv}, extension="EXTEND") for _ in range(2)]
    mz = n("ShaderNodeMix", {6: _velo["cupulas"][0].outputs[0], 7: _velo["cupulas"][1].outputs[0]}, data_type="RGBA")
    _velo["mezcla"] = mz.inputs[0]
    n.une(mz.outputs[2], n("NodeGroupOutput").inputs[0])
    _velo["grupo"] = g
    return g


def bruma(n, sup):
    """Bruma por distancia: lo lejano se va yendo al color que tiene el cielo atrás, a ras del horizonte."""
    cam = n("ShaderNodeCameraData")
    esc = n("ShaderNodeValue", label="bruma_escala").outputs[0]
    lejos = n("ShaderNodeMath", {0: cam.outputs["View Distance"], 1: 24.0}, operation="SUBTRACT")
    lejos = n("ShaderNodeMath", {0: lejos.outputs[0], 1: 0.0}, operation="MAXIMUM")
    d = n("ShaderNodeMath", {0: lejos.outputs[0], 1: esc}, operation="DIVIDE")
    f = n("ShaderNodeMath", {0: 2.718, 1: n("ShaderNodeMath", {0: d.outputs[0], 1: -1.0}, operation="MULTIPLY").outputs[0]}, operation="POWER")
    lp = n("ShaderNodeLightPath")
    fac = n("ShaderNodeMath", {0: n("ShaderNodeMath", {0: 1.0, 1: f.outputs[0]}, operation="SUBTRACT").outputs[0], 1: lp.outputs["Is Camera Ray"]}, operation="MULTIPLY")
    aire = n("ShaderNodeEmission", {0: n("ShaderNodeGroup", node_tree=velo()).outputs[0], 1: 1.0})
    return n("ShaderNodeMixShader", {0: fac.outputs[0], 1: sup, 2: aire.outputs[0]}).outputs[0]


def pbr(nombre, carpeta, tinte=(1, 1, 1), normal=0.8, variacion=0.10, rugo=None, brillo=0.35, lejos=False, rutas=None, extra=None, metal=0.0):
    """Principled con color, relieve y rugosidad del material, y tono propio por pieza (atributo `azar`)."""
    m = bpy.data.materials.new(nombre)
    n = Nodos(m)
    uv = n("ShaderNodeUVMap", uv_map="UV").outputs[0]
    r = rutas or {"a": f"{TEX}/{carpeta}/albedo.webp", "n": f"{TEX}/{carpeta}/normal.webp", "o": f"{TEX}/{carpeta}/orm.webp"}
    a = n("ShaderNodeTexImage", {"Vector": uv}, image=imagen(r["a"]))
    az = n("ShaderNodeAttribute", attribute_name="azar")
    v = n("ShaderNodeMapRange", {"Value": az.outputs["Fac"], "To Min": 1 - variacion, "To Max": 1 + variacion * 0.7})
    hs = n("ShaderNodeHueSaturation", {"Value": v.outputs[0], "Color": a.outputs[0]})
    mul = n("ShaderNodeMix", {0: 1.0, 6: hs.outputs[0], 7: (*tinte, 1)}, data_type="RGBA", blend_type="MULTIPLY")
    nm = n("ShaderNodeNormalMap", {"Strength": normal, "Color": n("ShaderNodeTexImage", {"Vector": uv}, image=imagen(r["n"], True)).outputs[0]}, uv_map="UV")
    b = n("ShaderNodeBsdfPrincipled", {"Base Color": mul.outputs[2], "Normal": nm.outputs[0], "Specular IOR Level": brillo, "Metallic": metal})
    if rugo is None:
        o = n("ShaderNodeSeparateColor", {0: n("ShaderNodeTexImage", {"Vector": uv}, image=imagen(r["o"], True)).outputs[0]})
        n.une(o.outputs[1], b.inputs["Roughness"])
    else:
        b.inputs["Roughness"].default_value = rugo
    if extra:
        extra(n, b)
    s = b.outputs[0]
    out = n("ShaderNodeOutputMaterial")
    n.une(bruma(n, s) if lejos else s, out.inputs[0])
    return m


def liso(nombre, color, rugo=0.5, metal=0.0, variacion=0.05, bump=None, brillo=0.4):
    m = bpy.data.materials.new(nombre)
    n = Nodos(m)
    az = n("ShaderNodeAttribute", attribute_name="azar")
    v = n("ShaderNodeMapRange", {"Value": az.outputs["Fac"], "To Min": 1 - variacion, "To Max": 1 + variacion})
    hs = n("ShaderNodeHueSaturation", {"Value": v.outputs[0], "Color": (*color, 1)})
    b = n("ShaderNodeBsdfPrincipled", {"Base Color": hs.outputs[0], "Roughness": rugo, "Metallic": metal, "Specular IOR Level": brillo})
    if bump:
        bump(n, b)
    n.une(b.outputs[0], n("ShaderNodeOutputMaterial").inputs[0])
    return m


def materiales():
    M = {}
    M["pino"] = pbr("pino", "maderaEstructural", (1.42, 1.44, 1.50), variacion=0.16)
    M["listón"] = pbr("liston", "maderaEstructural", (1.52, 1.54, 1.58), variacion=0.16)
    M["pinoDeck"] = pbr("pinoDeck", "maderaEstructural", (1.10, 1.02, 0.95), variacion=0.16)
    M["tabla"] = pbr("tabla", "tablaPino", (1.35, 1.10, 0.80), variacion=0.18)
    M["osb"] = pbr("osb", "osb", (1.22, 1.22, 1.42), variacion=0.10)
    M["piso"] = pbr("piso", "pisoPino", (1.0, 0.95, 0.9), variacion=0.14, brillo=0.5)
    M["chapon"] = pbr("chapon", "chapones", (1.10, 1.18, 1.32), variacion=0.06)
    M["madera"] = pbr("madera", "chapones", (0.62, 0.55, 0.5), variacion=0.05)
    M["rollizo"] = pbr("rollizo", "rollizo", (1.12, 1.02, 0.86), variacion=0.18, normal=1.0)
    M["hormigon"] = pbr("hormigon", "hormigonLiso", variacion=0.03)
    M["revoque"] = pbr("revoque", "revoqueFino", (0.95, 0.94, 0.9), variacion=0.02)
    M["ladrillo"] = pbr("ladrillo", "ladrilloVisto", variacion=0.22, normal=1.0)
    M["refractario"] = pbr("refractario", "refractario", variacion=0.12, normal=1.0)

    def encima(**bump):
        """Suma un relieve grande por encima del de la foto: arrugas, vellones."""

        def extra(n, b):
            g = n("ShaderNodeMapping", {"Vector": n("ShaderNodeNewGeometry").outputs["Position"], "Scale": bump.get("estira", (1.0, 1.0, 1.0))})
            t = n("ShaderNodeTexNoise", {"Vector": g.outputs[0], "Scale": bump["escala"], "Detail": 6.0, "Roughness": bump.get("grano", 0.6), "Distortion": bump.get("tuerce", 0.0)})
            foto = b.inputs["Normal"].links[0].from_socket
            n.une(n("ShaderNodeBump", {"Strength": bump["fuerza"], "Distance": 0.05, "Height": t.outputs[0], "Normal": foto}).outputs[0], b.inputs["Normal"])

        return extra

    M["lana"] = pbr("lana", "lanaVidrio", (1.05, 0.92, 0.72), variacion=0.10, normal=1.0, brillo=0.1, extra=encima(escala=9.0, grano=0.75, fuerza=1.0))
    M["membrana"] = pbr("membrana", "membrana", (1.0, 1.02, 1.03), variacion=0.0, normal=0.5, extra=encima(escala=3.0, estira=(1.0, 1.0, 0.4), tuerce=1.6, fuerza=0.5))
    M["siding"] = pbr("siding", "sidingModerno", (1.02, 0.99, 0.93), variacion=0.035, normal=0.9)
    M["cenefa"] = liso("cenefa", (0.80, 0.80, 0.77), 0.5, variacion=0.02)
    M["aluminio"] = liso("aluminio", (0.018, 0.019, 0.021), 0.38, 0.6, variacion=0.0)

    M["chapa"] = pbr("chapa", "chapaGalvanizada", (0.94, 0.97, 1.0), variacion=0.05, normal=0.3, metal=0.92)

    m = bpy.data.materials.new("vidrio")
    n = Nodos(m)
    fr = n("ShaderNodeFresnel", {"IOR": 1.45})
    # cada paño refleja en sus cuatro caras; y ningún vidrio es un espejo perfecto: el reflejo apenas ondula
    onda = n("ShaderNodeBump", {"Strength": 0.02, "Distance": 0.1, "Height": n("ShaderNodeTexNoise", {"Vector": n("ShaderNodeNewGeometry").outputs["Position"], "Scale": 1.7, "Detail": 1.0}).outputs[0]})
    k = n("ShaderNodeMath", {0: fr.outputs[0], 1: 3.4}, operation="MULTIPLY", use_clamp=True)
    mix = n("ShaderNodeMixShader", {0: k.outputs[0], 1: n("ShaderNodeBsdfTransparent", {0: (0.86, 0.89, 0.88, 1)}).outputs[0], 2: n("ShaderNodeBsdfAnisotropic", {"Roughness": 0.015, "Normal": onda.outputs[0]}).outputs[0]})
    n.une(mix.outputs[0], n("ShaderNodeOutputMaterial").inputs[0])
    M["vidrio"] = m

    m = bpy.data.materials.new("mortero")
    n = Nodos(m)
    n.une(n("ShaderNodeBsdfPrincipled", {"Base Color": (0.42, 0.39, 0.35, 1), "Roughness": 0.95}).outputs[0], n("ShaderNodeOutputMaterial").inputs[0])
    M["mortero"] = m
    return M


# Cómo toma cada material su textura: metros a lo largo de la veta que mide la foto, tablas que trae (0 = no son tablas), eje de la veta en la
# imagen y, si no es cuadrada, metros de través. Son las medidas del diseñador 3D (`materialTile`, en src/config/materials.ts).
MUESTRA = {
    "pino": (1.0, 8, "v"), "listón": (1.0, 8, "v"), "pinoDeck": (1.0, 8, "v"), "tabla": (2.0, 8, "u", 1.232), "piso": (2.08, 8, "u", 1.0),
    "osb": (1.0, 0, "u"), "chapon": (2.44, 2, "v"), "madera": (2.44, 2, "v"), "hormigon": (1.5, 0, "u"), "revoque": (2.0, 0, "u"),
    "siding": (1.89, 7, "u", 1.0), "lana": (1.0, 0, "u"), "membrana": (3.0, 0, "u"),
}
CHAPA_M = 2.0  # lado de la foto de la chapa


# ---------- Mallas ----------


def crear_malla(nombre, V, caras, UV=None, azar=None, mat=None, suave=False):
    """`caras`: arreglo (n, 3 ó 4) o lista de ellos; UV por esquina de cara, en el mismo orden."""
    caras = caras if isinstance(caras, list) else [caras]
    me = bpy.data.meshes.new(nombre)
    me.vertices.add(len(V))
    me.vertices.foreach_set("co", np.asarray(V, np.float32).ravel())
    idx = np.concatenate([c.ravel() for c in caras]).astype(np.int32)
    tot = np.concatenate([np.full(len(c), c.shape[1], np.int32) for c in caras])
    ini = np.concatenate([[0], np.cumsum(tot)[:-1]]).astype(np.int32)
    me.loops.add(len(idx))
    me.loops.foreach_set("vertex_index", idx)
    me.polygons.add(len(tot))
    me.polygons.foreach_set("loop_start", ini)
    me.polygons.foreach_set("loop_total", tot)
    if UV is not None:
        me.uv_layers.new(name="UV")
        me.uv_layers["UV"].data.foreach_set("uv", np.asarray(UV, np.float32).ravel())
    if azar is not None:
        a = me.attributes.new("azar", "FLOAT", "POINT")
        a.data.foreach_set("value", np.asarray(azar, np.float32))
    me.update(calc_edges=True)
    me.validate()
    if not suave:
        me.shade_flat()  # sin esto Blender suaviza las aristas y las cajas salen con manchas
    ob = bpy.data.objects.new(nombre, me)
    if mat:
        me.materials.append(mat)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# Caja con cantos biselados: 24 vértices (3 por esquina), 6 caras, 12 cantos y 8 esquinas.
_S = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float)


def _plantilla():
    vid = lambda s, a: int((s[0] > 0) * 4 + (s[1] > 0) * 2 + (s[2] > 0)) * 3 + a
    quads, normales = [], []
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        for sg in (-1, 1):
            f = []
            for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                s = [0, 0, 0]
                s[a], s[b], s[c] = sg, u, v
                f.append(vid(s, a))
            quads.append(f if sg > 0 else f[::-1])
            normales.append(a)
    for a in range(3):  # cantos paralelos al eje a
        b, c = (a + 1) % 3, (a + 2) % 3
        for u in (-1, 1):
            for v in (-1, 1):
                f = []
                for w, cual in ((-1, b), (1, b), (1, c), (-1, c)):
                    s = [0, 0, 0]
                    s[a], s[b], s[c] = w, u, v
                    f.append(vid(s, cual))
                quads.append(f if u * v > 0 else f[::-1])
                normales.append(b)
    tris = []
    for s in _S:
        f = [vid(s, 0), vid(s, 1), vid(s, 2)]
        tris.append(f if s[0] * s[1] * s[2] > 0 else f[::-1])
    return np.array(quads), np.array(normales), np.array(tris)


QUADS, NORMAL_Q, TRIS = _plantilla()


def malla_cajas(nombre, cajas, mat, muestra):
    """Todas las cajas de un material en una sola malla, con UV a escala real, veta a lo largo y tono por pieza."""
    N = len(cajas)
    c = np.array([b[0] for b in cajas], float)
    h = np.array([b[1] for b in cajas], float) / 2
    veta = np.array([b[3] for b in cajas])
    az, az2 = np.array([b[4] for b in cajas]), np.array([b[5] for b in cajas])
    bis = np.minimum(np.array([b[6] for b in cajas]), h.min(1) * 0.45)
    P = np.zeros((N, 24, 3))
    for k, s in enumerate(_S):
        for a in range(3):
            m = np.repeat(bis[:, None], 3, 1)
            m[:, a] = 0
            P[:, k * 3 + a, :] = s * (h - m)
    local = P.copy()
    for i, b in enumerate(cajas):
        r = b[2]
        if r is None:
            continue
        if r[0] == "x":
            ca, sa = math.cos(r[1]), math.sin(r[1])
            y, z = P[i, :, 1].copy(), P[i, :, 2].copy()
            P[i, :, 1], P[i, :, 2] = y * ca - z * sa, y * sa + z * ca
        elif r[0] == "solape":
            eje = 0 if h[i, 0] < h[i, 1] else 1
            fuera = 1 if c[i, eje] > 0 else -1
            P[i, :, eje] += fuera * (-P[i, :, 2]) * r[1]
    V = (P + c[:, None, :]).reshape(-1, 3)
    base = (np.arange(N) * 24)[:, None, None]
    q = (QUADS[None] + base).reshape(-1, 4)
    t = (TRIS[None] + base).reshape(-1, 3)
    paso, tablas, eje_veta, *resto = muestra or (1.0, 0, "u")
    traves = resto[0] if resto else paso
    # UV por esquina de cara
    def uvs(caras, normales):
        F, K = caras.shape
        out = np.zeros((N, F, K, 2))
        for f in range(F):
            a = normales[f]
            L_ = local[:, caras[f], :] + h[:, None, :]  # 0..medida
            otros = [(a + 1) % 3, (a + 2) % 3]
            for i0, i1 in ((0, 1), (1, 0)):
                g, x = otros[i0], otros[i1]
                sel = veta == g if i0 == 0 else (veta == g) | (veta == a)
                if not sel.any():
                    continue
                largo = L_[sel][:, :, g] / paso + az[sel][:, None] * 7.31 + f * 0.137
                ancho = L_[sel][:, :, x]
                w = 2 * h[sel][:, x][:, None]
                if tablas:
                    tw = traves / tablas
                    cual = np.floor(az2[sel] * tablas * 0.999)[:, None]
                    libre = np.maximum(0.0, tw * 0.94 - w)
                    esc = np.minimum(1.0, tw * 0.94 / w)
                    cruz = (cual * tw + tw * 0.03 + libre * ((az[sel] * 13.7 + f * 0.31) % 1)[:, None] + ancho * esc) / traves
                else:
                    cruz = ancho / traves + az2[sel][:, None] * 3.7 + f * 0.21
                uv = np.stack([largo, cruz], -1) if eje_veta == "u" else np.stack([cruz, largo], -1)
                out[np.where(sel)[0], f] = uv
        return out.reshape(-1, 2)
    UV = np.concatenate([uvs(QUADS, NORMAL_Q), uvs(TRIS, np.zeros(8, int))])
    return crear_malla(nombre, V, [q, t], UV, np.repeat(az, 24), mat)


def cilindros(nombre, items, r, abajo, mat):
    """Pilotes: troncos con leve irregularidad, UV alrededor y tapa cortada."""
    V, Q, UV, A = [], [], [], []
    seg, alt = 28, 5
    tapas, uvt = [], []
    for k, (x, y, z1) in enumerate(items):
        rr = random.Random(k)
        a0 = rr.random()
        b0 = len(V)
        rad = r * rr.uniform(0.93, 1.07)
        for j in range(alt + 1):
            z = abajo + (z1 - abajo) * j / alt
            for i in range(seg + 1):
                t = 2 * math.pi * i / seg
                q = rad * (1 + 0.025 * math.sin(3 * t + a0 * 9) + 0.015 * math.sin(5 * t + j * 0.4 + a0 * 5))
                V.append((x + q * math.cos(t), y + q * math.sin(t), z))
                A.append(a0)
        for j in range(alt):
            for i in range(seg):
                a, b = b0 + j * (seg + 1) + i, b0 + j * (seg + 1) + i + 1
                Q.append((a, b, b + seg + 1, a + seg + 1))
                for ii, jj in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                    UV.append((ii / seg * 0.7 + a0 * 3, (abajo + (z1 - abajo) * jj / alt) + a0 * 5))
    return crear_malla(nombre, V, np.array(Q), UV, A, mat, suave=True)


def chapas(info, mat):
    """Chapa acanalada: una hoja por módulo, con onda real y otra parte de la foto en cada hoja."""
    V, Q, A, U = [], [], [], []
    paso = 0.076
    zc = info["zc"]
    for lado, x0, x1, s0, s1, alto, k in info["chapas"]:
        n = max(8, int((x1 - x0) / paso * 10))
        xs = np.linspace(x0, x1 + 0.03, n + 1)
        b0 = len(V)
        az = ((k * 37 + lado) % 11) / 10
        for s in (s0, (s0 + s1) / 2, s1):
            for x in xs:
                h = alto + 0.009 * math.sin(2 * math.pi * x / paso) + 0.0004 * k
                V.append((x, lado * (math.cos(C.PEND) * s + math.sin(C.PEND) * h), zc - math.sin(C.PEND) * s + math.cos(C.PEND) * h))
                A.append(az)
        corre = (k * 0.37 + lado * 0.21, az * 3.1)
        for j in range(2):
            for i in range(n):
                a = b0 + j * (n + 1) + i
                Q.append((a, a + 1, a + n + 2, a + n + 1))
                for ii, jj in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                    U.append((xs[ii] / CHAPA_M + corre[0], (s0 + (s1 - s0) * jj / 2) / CHAPA_M + corre[1]))
    if V:
        ob = crear_malla("chapa", V, np.array(Q), U, A, mat, suave=True)
        m = ob.modifiers.new("espesor", "SOLIDIFY")
        m.thickness = 0.0012
    for x0, x1, z in info["caballetes"]:
        d = 0.17
        c, s = math.cos(C.PEND), math.sin(C.PEND)
        V = [(x, y, zz) for x in (x0, x1) for y, zz in ((-d * c, z - d * s), (0, z + 0.004), (d * c, z - d * s))]
        u0, u1 = x0 / CHAPA_M, x1 / CHAPA_M
        U = [(u0, 0.0), (u0, 0.09), (u1, 0.09), (u1, 0.0), (u0, 0.09), (u0, 0.18), (u1, 0.18), (u1, 0.09)]
        ob = crear_malla("caballete", V, np.array([(0, 1, 4, 3), (1, 2, 5, 4)]), U, np.full(6, 0.4), mat)
        ob.modifiers.new("e", "SOLIDIFY").thickness = 0.002


ATLAS = {"soga": (0, 0, 512, 160, 4, 36, 470, 140, 0.194, 0.0585), "punta": (0, 1440, 256, 160, 8, 16, 236, 140, 0.104, 0.0585),
         "tabla": (0, 1760, 512, 288, 4, 4, 492, 268, 0.196, 0.107), "tejuela": (0, 0, 512, 288, 4, 28, 492, 268, 0.222, 0.121)}


def piezas(M, P, nombre, lista, mat, hondo=0.006):
    """Caras de ladrillos sueltos, cada una con su foto del atlas, los cantos gastados y su junta. `P` lleva cada punto al mundo."""
    V, F, UV, A = [], [], [], []
    VM, FM = [], []
    for pz in lista:
        r = random.Random(pz["semilla"])
        e1, e2, n, o = (np.array(pz[k], float) for k in ("e1", "e2", "n", "o"))
        pts = np.array(pz["pts"], float)
        x, y, cw, ch, cols, tot, w, h, largo, alto = ATLAS[pz["familia"]]
        cual = r.randrange(tot)
        cx, cy = x + (cual % cols) * cw + 10, y + (cual // cols) * ch + 10
        mn, mx = pts.min(0), pts.max(0)
        dim = np.maximum(mx - mn, 1e-6)
        f = np.minimum(1, (dim[::-1] if pz["parado"] else dim) / (largo, alto))
        d0 = np.array([r.random(), r.random()]) * (1 - f)
        q = (pts - mn) / dim
        if pz["parado"]:
            q = q[:, ::-1]
        uv = d0 + q * f
        uv = np.stack([(cx + uv[:, 0] * w) / 2048, 1 - (cy + (1 - uv[:, 1]) * h) / 2048], 1)
        m = len(pts)
        b0 = len(V)
        cen = pts.mean(0)
        chico = cen + (pts - cen) * (1 - 0.0045 / np.maximum(np.abs(pts - cen).max(), 0.01))
        a = r.random()
        for pp, prof in ((chico, 0.0), (pts, -0.003), (pts, -hondo - 0.01)):
            for p2 in pp:
                V.append(P(*(o + e1 * p2[0] + e2 * p2[1] + n * prof)))
                A.append(a)
        F.append([b0 + i for i in range(m)])
        UV += list(uv)
        for a0 in (0, m):
            for i in range(m):
                j = (i + 1) % m
                F.append([b0 + a0 + i, b0 + a0 + m + i, b0 + a0 + m + j, b0 + a0 + j])
                UV += [uv[i], uv[i], uv[j], uv[j]]
        g = cen + (pts - cen) * (1 + 0.011 / np.maximum(np.abs(pts - cen).max(0), 0.02))
        bm = len(VM)
        for p2 in g:
            VM.append(P(*(o + e1 * p2[0] + e2 * p2[1] - n * hondo)))
        FM.append([bm + i for i in range(m)])
    me = bpy.data.meshes.new(nombre)
    me.from_pydata(V, [], F)
    me.uv_layers.new(name="UV").data.foreach_set("uv", np.array(UV, np.float32).ravel())
    me.attributes.new("azar", "FLOAT", "POINT").data.foreach_set("value", np.array(A, np.float32))
    me.materials.append(mat)
    me.shade_flat()
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(nombre, me))
    me = bpy.data.meshes.new(nombre + "_junta")
    me.from_pydata(VM, [], FM)
    me.shade_flat()
    me.materials.append(M["mortero"])
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(nombre + "_junta", me))


def parrillero(M):
    """El parrillero del diseñador (ladrillo por ladrillo), en la punta derecha del frente, con la boca hacia el deck."""
    d = json.load(open(PARRILLERO))
    D = d["medidas"]
    ox, oy, oz = C.L / 2, -C.W / 2 - 0.075, C.DECK_Z
    # (u, y, v) -> mundo: u se aleja de la fachada, v va del fondo (x = L/2) a la boca (hacia -X)
    P = lambda u, y, v: (ox - v, oy - u, oz + y)
    piezas(M, P, "ladrillos", d["ladrillos"], M["ladrillo"])
    piezas(M, P, "remate", d["remate"], M["ladrillo"], 0.004)
    piezas(M, P, "pilares", d["pilares"], M["ladrillo"], 0.004)
    piezas(M, P, "refractario", d["refractario"], M["refractario"], 0.004)

    def bloque(mat, u0, u1, y0, y1, v0, v1, bisel=0.006):
        a, b = P(u0, y0, v0), P(u1, y1, v1)
        return (tuple((p + q) / 2 for p, q in zip(a, b)), tuple(abs(p - q) for p, q in zip(a, b)), None, 1, 0.5, 0.3, bisel)

    T, S, m, prof = D["alturaMesada"], D["espesorLosa"], D["muro"], D["profundidad"]
    U0 = m + D["mesadaLargo"]
    malla_cajas("losa", [bloque(M, 0, D["anchoTotal"], T - S, T, 0, prof)], M["hormigon"], MUESTRA["hormigon"])
    suelo = -C.DECK_Z - 0.1
    A = D["anchoTotal"]
    malla_cajas("apoyos", [bloque(M, 0, A, suelo, 0, 0, prof - 0.03), bloque(M, 0, A, 0.0, T - S, 0, 0.12)]
                + [bloque(M, u, u + m, 0.0, T - S, 0.12, prof - 0.03) for u in (0, U0, A - m)], M["revoque"], MUESTRA["revoque"])
    tope = T + D["chimeneaAltura"]
    c0 = D["anchoTotal"] - D["chimeneaSeccion"]
    vuelo = D["tapaVuelo"]
    malla_cajas("tapa", [bloque(M, c0 - vuelo, D["anchoTotal"] + vuelo, tope - D["tapaEspesor"], tope, -vuelo, prof + vuelo)], M["hormigon"], MUESTRA["hormigon"])
    return {"hogar": P(U0 + m + D["hogarAncho"] / 2, T + D["pisoHogar"], D["muro"] + 0.35), "P": P, "D": D, "U0": U0}


# ---------- Terreno, mar y vegetación ----------


# Médanos con cresta: centro, rumbo de la cresta (grados), largo, falda tendida, falda empinada y alto (m)
MEDANOS = [
    (-27.0, 17.0, 62.0, 15.0, 13.0, 5.0, 2.5), (-36.0, 1.0, 74.0, 17.0, 12.0, 5.5, 2.3), (19.5, 11.5, -52.0, 13.0, 11.0, 4.6, 2.1),
    (33.0, 24.0, -40.0, 22.0, 15.0, 6.0, 3.2), (24.0, -3.0, -70.0, 9.0, 8.0, 3.8, 1.2), (52.0, 40.0, -35.0, 30.0, 18.0, 8.0, 4.0),
]
MAR_Z = -2.05


def orilla(x):
    """A qué `y` está la orilla. A la derecha la costa se aleja y queda una punta con monte; a la izquierda, el médano se mete en el mar."""
    return 47.0 + 0.9 * np.maximum(0, x - 12) + 0.35 * np.maximum(0, -28 - x)


def alto_terreno(x, y):
    """El lote, plano; a los costados, médanos con cresta; hacia el fondo baja a la playa."""
    r = max(abs(x) / 11.0, abs(y + 0.5) / 8.5)
    k = C.suave((r - 1.0) / 1.6)
    n1 = noise.noise(Vector((x * 0.035 + 3.1, y * 0.035 - 1.7, 0.0)))
    n2 = noise.noise(Vector((x * 0.11, y * 0.11, 4.2)))
    # entre la casa y el mar no hay nada que tape la vista
    abra = C.suave((x + 19) / 7) * C.suave((15 - x) / 7) * C.suave((y - 4) / 8)
    z = k * (0.35 + 0.85 * n1 + 0.34 * n2) * (1 - 0.8 * abra)
    for cx, cy, g, largo, tendida, empinada, alto in MEDANOS:
        g = math.radians(g)
        u, v = (x - cx) * math.cos(g) + (y - cy) * math.sin(g), -(x - cx) * math.sin(g) + (y - cy) * math.cos(g)
        v += 1.6 * noise.noise(Vector((u * 0.12, cx, 0.3)))
        a = abs(v) / (tendida if v < 0 else empinada)
        z += alto * math.exp(-((u / largo) ** 2)) * (math.exp(-(a**1.25) * 1.5)) * k
    hondo = y - (float(orilla(x)) - 47.0)
    z -= 1.75 * C.suave((hondo - 9) / 27) + 2.6 * C.suave((hondo - 41) / 30)
    z += 0.035 * noise.noise(Vector((x * 0.55, y * 0.55, 1.0)))
    return z


def terreno():
    n = 340
    # malla más densa cerca de la casa
    g = np.sinh(np.linspace(-1, 1, n) * 3.1) / np.sinh(3.1)
    xs, ys = g * 130, g * 130 + 4
    V = np.array([(x, y, alto_terreno(x, y)) for y in ys for x in xs])
    i = np.arange(n * n).reshape(n, n)
    Q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    m = bpy.data.materials.new("arena")
    s = Nodos(m)
    pos = s("ShaderNodeNewGeometry").outputs["Position"]
    T = f"{RECURSOS}/tex"

    def tex(ruta, escala, giro, datos=False):
        mp = s("ShaderNodeMapping", {"Vector": pos, "Scale": (1 / escala,) * 3, "Rotation": (0, 0, giro)})
        return s("ShaderNodeTexImage", {"Vector": mp.outputs[0]}, image=imagen(ruta, datos)).outputs[0]

    grande, chica = f"{T}/coast_sand_01", f"{T}/sand_03"
    c1 = tex(f"{grande}/diffuse.jpg", 15.0, 0.4)
    c2 = tex(f"{chica}/diffuse.jpg", 2.1, 1.1)
    mz = s("ShaderNodeMix", {0: 0.45, 6: c1, 7: c2}, data_type="RGBA", blend_type="MIX")
    # las dos fotos son de arena con piedritas, oscura y anaranjada: acá van hacia la arena clara de la costa, con menos contraste
    lisa = s("ShaderNodeMix", {0: 0.42, 6: mz.outputs[2], 7: (0.191, 0.147, 0.094, 1)}, data_type="RGBA", blend_type="MIX")
    manchas = s("ShaderNodeTexNoise", {"Vector": pos, "Scale": 0.35, "Detail": 5.0})
    hv = s("ShaderNodeMapRange", {"Value": manchas.outputs[0], "From Min": 0.35, "From Max": 0.7, "To Min": 0.88, "To Max": 1.05})
    cl = s("ShaderNodeMix", {0: 1.0, 6: lisa.outputs[2], 7: (2.72, 2.85, 3.02, 1)}, data_type="RGBA", blend_type="MULTIPLY")
    hs = s("ShaderNodeHueSaturation", {"Saturation": 1.0, "Value": hv.outputs[0], "Color": cl.outputs[2]})
    d1 = tex(f"{grande}/displacement.jpg" if os.path.exists(f"{grande}/displacement.jpg") else f"{grande}/displacement.png", 15.0, 0.4, True)
    d2 = tex(f"{chica}/displacement.jpg" if os.path.exists(f"{chica}/displacement.jpg") else f"{chica}/displacement.png", 2.1, 1.1, True)
    b1 = s("ShaderNodeBump", {"Strength": 0.42, "Distance": 0.22, "Height": d1})
    b2 = s("ShaderNodeBump", {"Strength": 0.24, "Distance": 0.03, "Height": d2, "Normal": b1.outputs[0]})
    # ondas que deja el viento, de unos 14 cm de cresta a cresta; van por manchones y no llegan al pie de la casa, que está pisado
    ruta = s("ShaderNodeMapping", {"Vector": pos, "Rotation": (0, 0, math.radians(-28))})
    onda = s("ShaderNodeTexWave", {"Vector": ruta.outputs[0], "Scale": 2.25, "Distortion": 5.5, "Detail": 2.0, "Detail Scale": 0.55, "Detail Roughness": 0.45}, wave_profile="SIN")
    donde = s("ShaderNodeTexNoise", {"Vector": pos, "Scale": 0.22, "Detail": 2.0})
    hay = s("ShaderNodeMapRange", {"Value": donde.outputs[0], "From Min": 0.34, "From Max": 0.56, "To Min": 0.10, "To Max": 0.80})
    lejos = s("ShaderNodeMapRange", {"Value": s("ShaderNodeCameraData").outputs["View Distance"], "From Min": 16.0, "From Max": 42.0, "To Min": 1.0, "To Max": 0.0})
    cuanto = s("ShaderNodeMath", {0: hay.outputs[0], 1: lejos.outputs[0]}, operation="MULTIPLY")
    b2 = s("ShaderNodeBump", {"Strength": cuanto.outputs[0], "Distance": 0.016, "Height": onda.outputs[1], "Normal": b2.outputs[0]})
    # la arena mojada, junto al agua, es más oscura y brilla
    seca = s("ShaderNodeMapRange", {"Value": s("ShaderNodeSeparateXYZ", {0: pos}).outputs[2], "From Min": MAR_Z + 0.05, "From Max": MAR_Z + 0.42}).outputs[0]
    color = s("ShaderNodeMix", {0: seca, 6: s("ShaderNodeMix", {0: 1.0, 6: hs.outputs[0], 7: (0.42, 0.38, 0.34, 1)}, data_type="RGBA", blend_type="MULTIPLY").outputs[2], 7: hs.outputs[0]}, data_type="RGBA")
    rugo = s("ShaderNodeMapRange", {"Value": seca, "To Min": 0.22, "To Max": 0.92})
    b = s("ShaderNodeBsdfPrincipled", {"Base Color": color.outputs[2], "Roughness": rugo.outputs[0], "Specular IOR Level": 0.25, "Normal": b2.outputs[0]})
    s.une(bruma(s, b.outputs[0]), s("ShaderNodeOutputMaterial").inputs[0])
    crear_malla("terreno", V, Q, None, None, m, suave=True)


def material_mar():
    m = bpy.data.materials.new("mar")
    s = Nodos(m)
    pos = s("ShaderNodeNewGeometry").outputs["Position"]
    viento = s("ShaderNodeMapping", {"Vector": pos, "Scale": (0.16, 0.5, 1.0)})
    o1 = s("ShaderNodeTexNoise", {"Vector": viento.outputs[0], "Scale": 1.0, "Detail": 8.0, "Roughness": 0.66})
    # de lejos las olitas no llegan a un píxel: ahí el agua va lisa y más opaca
    lejos = s("ShaderNodeMapRange", {"Value": s("ShaderNodeCameraData").outputs["View Distance"], "From Min": 50.0, "From Max": 260.0}).outputs[0]
    bp = s("ShaderNodeBump", {"Strength": s("ShaderNodeMapRange", {"Value": lejos, "To Min": 0.5, "To Max": 0.03}).outputs[0], "Distance": 0.8, "Height": o1.outputs[0]})
    # la espuma: cuánta hay la trae la malla; la corta una trama de ruido, para que quede en jirones
    hay = s("ShaderNodeAttribute", attribute_name="espuma").outputs["Fac"]
    jirones = s("ShaderNodeTexNoise", {"Vector": s("ShaderNodeMapping", {"Vector": pos, "Scale": (0.30, 1.1, 1.0)}).outputs[0], "Scale": 1.0, "Detail": 7.0, "Roughness": 0.7})
    blanca = s("ShaderNodeMapRange", {"Value": s("ShaderNodeMath", {0: hay, 1: s("ShaderNodeMath", {0: jirones.outputs[0], 1: 0.58}, operation="SUBTRACT").outputs[0]}, operation="ADD").outputs[0], "From Min": 0.40, "From Max": 0.66})
    agua = s("ShaderNodeBsdfPrincipled", {"Base Color": (0.010, 0.040, 0.058, 1), "Roughness": s("ShaderNodeMapRange", {"Value": lejos, "To Min": 0.12, "To Max": 0.42}).outputs[0], "IOR": 1.33, "Normal": bp.outputs[0]})
    espuma = s("ShaderNodeBsdfPrincipled", {"Base Color": (0.80, 0.83, 0.84, 1), "Roughness": 0.8, "Normal": bp.outputs[0]})
    mz = s("ShaderNodeMixShader", {0: blanca.outputs[0], 1: agua.outputs[0], 2: espuma.outputs[0]})
    s.une(bruma(s, mz.outputs[0]), s("ShaderNodeOutputMaterial").inputs[0])
    return m


def mar(mat, t):
    """El mar con sus rompientes: cada ola crece al acercarse, se vuelca y deja espuma. `t` es cuántas olas pasaron."""
    xs = np.concatenate([[-2500, -900, -400], np.linspace(-190, 190, 300), [400, 900, 2500]])
    ys = np.concatenate([np.linspace(40, 150, 420), 150 + np.geomspace(0.6, 4200, 90)])
    X, Y = np.meshgrid(xs, ys)
    # el frente de cada ola ondula a lo ancho
    ancho = np.array([noise.noise(Vector((x * 0.018, 2.0, 0.0))) * 7.0 + noise.noise(Vector((x * 0.06, 5.0, 0.0))) * 1.8 for x in xs])
    lejos = Y - orilla(xs)[None, :] + ancho[None, :]
    largo = 11.5
    f = lejos / largo * (1 + 0.12 * np.clip(lejos / 60, 0, 1)) + t
    fase, cual = f % 1.0, np.floor(f)
    # no rompe toda la ola a la vez: cada una tiene sus tramos
    tramos = np.array([[noise.noise(Vector((x * 0.022, c * 3.7, 1.0))) for x in xs] for c in range(-4, 60)])
    fuerza = np.clip(0.42 + 1.5 * tramos[np.clip(cual.astype(int) + 4, 0, 63), np.arange(len(xs))[None, :]], 0.06, 1.0)
    rompe = np.clip((46 - lejos) / 18, 0, 1) * np.clip((lejos + 1.5) / 6, 0, 1)
    cresta = np.exp(-(((fase - 0.30) / np.where(fase < 0.30, 0.055, 0.17)) ** 2))
    Z = MAR_Z + 0.06 + cresta * fuerza * np.clip(1.15 - lejos / 75, 0.1, 1) * np.clip((lejos + 3) / 14, 0, 1) * 0.95
    # se vuelca hacia la costa y la estela queda atrás
    estela = np.where(fase > 0.27, np.exp(-(fase - 0.27) / 0.22), np.exp(-(0.27 - fase) / 0.035))
    espuma = rompe * fuerza * estela * 1.05 + 0.75 * np.clip((5 - lejos) / 6, 0, 1)
    V = np.stack([X, Y, Z], -1).reshape(-1, 3)
    n, k = len(xs), len(ys)
    i = np.arange(n * k).reshape(k, n)
    Q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    ob = crear_malla("mar", V, Q, None, None, mat, suave=True)
    ob.data.attributes.new("espuma", "FLOAT", "POINT").data.foreach_set("value", np.clip(espuma, 0, 1.2).astype(np.float32).ravel())
    return ob


def con_bruma(mat):
    """Suma la bruma a un material traído de Poly Haven."""
    if mat is None or mat.get("bruma"):
        return
    mat["bruma"] = True
    t = mat.node_tree
    out = next(x for x in t.nodes if x.type == "OUTPUT_MATERIAL" and x.is_active_output)
    if not out.inputs[0].links:
        return
    s = out.inputs[0].links[0].from_socket
    n = Nodos.__new__(Nodos)
    n.t = t
    t.links.new(bruma(n, s), out.inputs[0])


def traer(archivo, coleccion):
    with bpy.data.libraries.load(archivo) as (a, b):
        b.collections = [coleccion]
    obs = [o for o in b.collections[0].all_objects if o.type == "MESH"]
    for o in obs:
        for s in o.data.materials:
            con_bruma(s)
    return obs


def instancia(o, x, y, z, giro, esc, incl=0.0):
    i = bpy.data.objects.new(o.name, o.data)
    i.matrix_world = Matrix.Translation((x, y, z)) @ Matrix.Rotation(giro, 4, "Z") @ Matrix.Rotation(incl, 4, "X") @ Matrix.Diagonal((esc, esc, esc, 1))
    bpy.context.scene.collection.objects.link(i)
    return i


def tenir(mat, hue, sat, val):
    """Vira el verde de un follaje hacia el pasto seco de la costa, sin tocar la foto."""
    t = mat.node_tree
    for b in [x for x in t.nodes if x.type == "BSDF_PRINCIPLED"]:
        e = b.inputs["Base Color"]
        if e.links:
            h = t.nodes.new("ShaderNodeHueSaturation")
            h.inputs["Hue"].default_value, h.inputs["Saturation"].default_value, h.inputs["Value"].default_value = hue, sat, val
            t.links.new(e.links[0].from_socket, h.inputs["Color"])
            t.links.new(h.outputs[0], e)


# Bochas de granito: modelo, lugar, giro, escala y cuánto están enterradas (m)
PIEDRAS = [
    (1, -8.2, 15.5, 20, 1.05, 0.45), (0, -5.4, 17.5, 200, 1.35, 0.25), (2, -10.6, 14.0, 70, 1.9, 0.2), (2, -7.0, 13.2, 310, 1.2, 0.12), (1, -12.8, 19.0, 120, 1.3, 0.6),
    (1, 14.2, 2.4, 75, 0.95, 0.4), (0, 16.6, 4.6, 20, 1.2, 0.2), (2, 12.9, 0.3, 140, 1.4, 0.14), (2, 15.8, 0.8, 250, 1.0, 0.1),
    # contra el agua
    (1, -11.0, 45.0, 10, 2.1, 1.0), (1, -6.0, 47.0, 95, 1.7, 0.9), (0, -15.5, 46.5, 160, 2.6, 0.7), (1, 11.5, 46.0, 40, 2.2, 1.0), (0, 15.5, 49.5, 300, 2.8, 0.8), (1, 20.0, 53.0, 210, 2.6, 1.2),
]
# Matas de la costa, al reparo de las piedras y de los médanos: lugar, radio del manchón y cuántas
MATAS = [(-9.6, 17.0, 2.0, 12), (-13.5, 16.5, 1.8, 8), (13.6, 3.6, 1.7, 12), (17.6, 3.0, 1.9, 12), (19.0, 8.0, 2.6, 16), (24.0, 14.0, 3.5, 22), (-21.0, 12.0, 2.6, 16), (-25.0, 22.0, 3.2, 16), (30.0, 4.0, 3.5, 18)]


def vegetacion(densidad=1.0):
    r = random.Random(11)
    pastos = traer(f"{RECURSOS}/mod/grass_medium_01/grass_medium_01.blend", "grass_medium_01_LOD1")
    for m in {s for o in pastos for s in o.data.materials if s}:
        tenir(m, 0.440, 0.74, 2.1)
    altos = [o for o in pastos if "tall" in o.name or "mid" in o.name]
    matas = [o for o in pastos if "large" in o.name or "small" in o.name or "mid" in o.name]
    puestos = 0
    for _ in range(int(60000 * densidad)):
        d = r.random() ** 1.5
        x, y = r.uniform(-1, 1) * (12 + 60 * d), r.uniform(-24, 60) * (0.35 + 0.65 * d) + r.uniform(-4, 4)
        if abs(x) < C.L / 2 + 0.35 and -C.W / 2 - C.DECK_F - 1.3 < y < C.W / 2 + 0.35:
            continue
        # sendero hasta la escalera
        if abs(x + 0.9 + 0.25 * (y + 6) * 0.3) < 1.25 and y < -C.W / 2 - C.DECK_F:
            continue
        g = noise.noise(Vector((x * 0.16, y * 0.16, 9.0))) + 0.35 * noise.noise(Vector((x * 0.6, y * 0.6, 2.0)))
        lejos = max(abs(x) / 11.0, abs(y + 0.5) / 8.5)
        # Cerca de la cámara el suelo queda despejado, porque ahí van los textos: solo entran matas por el borde derecho.
        hondo, costado = (x + 11.0) * 0.469 + (y + 21.6) * 0.883, (x + 11.0) * 0.883 - (y + 21.6) * 0.469
        if hondo < 13.5 and costado < 0.40 * hondo:
            continue
        z = alto_terreno(x, y)
        # en la playa no crece nada; en la bajada al mar, poco; en los médanos, más
        if z < -1.15 or y > 44:
            continue
        if g < 0.33 - 0.40 * C.suave((lejos - 0.9) / 1.2) - 0.10 * C.suave(z / 1.5) + 0.25 * C.suave((-z - 0.2) / 0.8):
            continue
        o = r.choice(altos if r.random() < 0.55 else matas)
        e = r.uniform(0.9, 1.7) * (1.0 + 0.9 * C.suave((lejos - 1) / 1.5)) * (0.62 if z < -0.15 else 1.0)
        instancia(o, x, y, z - 0.015, r.uniform(0, 6.28), e, r.uniform(-0.15, 0.15))
        puestos += 1

    piedras = []
    for id_ in ("namaqualand_boulder_02", "namaqualand_boulder_03", "namaqualand_boulder_05"):
        piedras.append(traer(f"{RECURSOS}/mod/{id_}/{id_}.blend", f"{id_}_LOD1")[0])
        # las fotos son de una piedra rojiza de Sudáfrica: acá van hacia el granito gris pardo de la costa
        for m in {s for s in piedras[-1].data.materials if s}:
            tenir(m, 0.5, 0.38, 1.12)
    for cual, x, y, g, e, hundida in PIEDRAS:
        instancia(piedras[cual], x, y, alto_terreno(x, y) - hundida, math.radians(g), e)

    arbustos = traer(f"{RECURSOS}/mod/searsia_lucida/searsia_lucida.blend", "searsia_lucida_LOD1")
    for m in {s for o in arbustos for s in o.data.materials if s}:
        tenir(m, 0.49, 0.85, 1.25)
    for cx, cy, radio, n in MATAS:
        for _ in range(n):
            a, q = r.uniform(0, 6.28), radio * math.sqrt(r.random())
            x, y = cx + q * math.cos(a), cy + q * math.sin(a)
            instancia(r.choice(arbustos), x, y, alto_terreno(x, y) - 0.05, r.uniform(0, 6.28), r.uniform(0.9, 1.7) * (1.15 - 0.4 * q / radio), r.uniform(-0.2, 0.2))

    pinos = traer(f"{RECURSOS}/mod/pine_tree_01/pine_tree_01.blend", "pine_tree_01_LOD1")
    lejos = traer(f"{RECURSOS}/mod/pine_tree_01/pine_tree_01.blend", "pine_tree_01_LOD2")
    # a la distancia la copa se ve gris azulada: un poco más de verde
    for m in {s for o in pinos + lejos for s in o.data.materials if s}:
        tenir(m, 0.478, 1.55, 1.7)
    # Monte de pinos sobre la punta, detrás y a la derecha; hacia la izquierda se abre al mar.
    for _ in range(150):
        d, a = r.uniform(34, 100), math.radians(r.uniform(22, 84))
        x, y = 2 + d * math.sin(a), d * math.cos(a)
        if y > orilla(x) - 9:
            continue
        arbol = instancia(r.choice(pinos if d < 48 else lejos), x, y, alto_terreno(x, y) - 0.1, r.uniform(0, 6.28), r.uniform(0.50, 0.72) * (1 + (d - 34) / 200))
        arbol["monte"] = True
    return puestos


def acopio(M, p):
    """Los materiales esperando al costado de la obra: cada pila baja a medida que se usa."""
    r = random.Random(3)
    queda = lambda desde, hasta, n: int(round(n * (1 - C.suave((p - desde) / (hasta - desde)))))
    pilas = {"pino": [], "osb": [], "siding": [], "lana": []}
    suelo = lambda x, y: alto_terreno(x, y)

    def pieza(mat, x, y, z, dx, dy, dz, veta, giro=0.0, bisel=0.003):
        pilas[mat].append(((x, y, z), (dx, dy, dz), None, veta, r.random(), r.random(), bisel))

    def tacos(x, y, dx, dy):
        z = suelo(x, y) + 0.03
        for k in (-0.38, 0.0, 0.38):
            pieza("pino", x, y + k * dy, z, dx, 0.07, 0.09, 0)
        return z + 0.045

    # tirantes de 2 × 6, acostados
    x, y = -9.3, 2.6
    n = queda(0.0, 0.12, 48)
    if n:
        z = tacos(x, y, 1.2, 3.6)
        for i in range(n):
            pieza("pino", x - 0.5 + (i % 8) * 0.143 + r.uniform(-0.004, 0.004), y + r.uniform(-0.05, 0.05), z + 0.02 + (i // 8) * 0.0395, 0.138, 3.6, 0.038, 1)
    # placas de OSB: más atrás que los pilotes de adelante, para que no queden debajo del texto de la portada
    x, y = -8.25, 1.75
    n = queda(0.04, 0.25, 34)
    if n:
        z = tacos(x, y, 1.25, 2.3)
        for i in range(n):
            pieza("osb", x + r.uniform(-0.012, 0.012), y + r.uniform(-0.015, 0.015), z + 0.007 + i * 0.0125, 1.22, 2.44, 0.0115, 1, bisel=0.001)
    # tablas de siding
    x, y = -11.2, 1.0
    n = queda(0.36, 0.60, 60) if p > 0.0 else 60
    if n:
        z = tacos(x, y, 0.95, 3.0)
        for i in range(n):
            pieza("siding", x - 0.38 + (i % 5) * 0.19 + r.uniform(-0.003, 0.003), y + r.uniform(-0.03, 0.03), z + 0.006 + (i // 5) * 0.0125, 0.182, 3.05, 0.0115, 1, bisel=0.001)
    # rollos de lana, en paquetes
    for i in range(queda(0.02, 0.2, 7)):
        pieza("lana", -7.35 + 0.02 * r.random(), 4.1 + (i % 4) * 0.47 + (i // 4) * 0.22, suelo(-7.3, 4.6) + 0.22 + (i // 4) * 0.43, 1.15, 0.45, 0.42, 0, bisel=0.12)
    for mat, lista in pilas.items():
        if lista:
            malla_cajas("acopio_" + mat, lista, M[mat], MUESTRA.get(mat))


# ---------- Luz ----------

# El cielo es el del diseñador 3D, con su atmósfera y sus nubes con volumen (ver cielos.cjs). `cielo.json` dice qué hora le toca a cada avance y
# desde dónde da el sol; acá solo van la exposición, la bruma y las luces de la casa.
RECETA = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "cielo.json")))
CIELOS = os.environ.get("CIELOS", f"{RECURSOS}/cielo")
EXPO = [(0.0, 0.72), (0.12, 0.34), (0.22, 0.02), (0.46, -0.22), (0.66, 0.05), (0.79, 0.08), (1.0, -0.38)]
BRUMA = [(0.0, 210.0), (0.34, 1000.0), (0.6, 900.0), (0.79, 480.0), (0.9, 900.0), (1.0, 1500.0)]
LUCES = [(0.0, 0.0), (0.66, 0.0), (0.82, 1.0), (1.0, 1.0)]
LUNA = 0.22
# Cuánto se ve el interior detrás de los vidrios durante el día, comparado con la casa encendida a la noche.
RELLENO = [(0.0, 0.0), (0.40, 0.0), (0.44, 0.13), (0.66, 0.13), (0.80, 0.0), (1.0, 0.0)]


def panorama(nombre, ruta, w, h):
    """Carga una imagen en coma flotante (RGBA, de abajo hacia arriba) como imagen de Blender."""
    i = bpy.data.images.new(nombre, w, h, alpha=True, float_buffer=True)
    i.colorspace_settings.name = "Linear Rec.709"
    i.alpha_mode = "CHANNEL_PACKED"
    i.pixels.foreach_set(np.fromfile(ruta, np.float32))
    i.pack()
    return i


def recta(claves, p):
    """Como `curva`, pero a velocidad pareja entre clave y clave."""
    for (a, va), (b, vb) in zip(claves, claves[1:]):
        if p <= b:
            t = max(0.0, (p - a) / (b - a))
            return tuple(lerp(x, y, t) for x, y in zip(va, vb)) if isinstance(va, tuple) else lerp(va, vb, t)
    return claves[-1][1]


class Mundo:
    """El cielo entre dos horas: las nubes no se mueven de lugar, así que al pasar de una hora a la otra solo cambia la luz."""

    def __init__(self):
        w = bpy.context.scene.world or bpy.data.worlds.new("mundo")
        bpy.context.scene.world = w
        n = Nodos(w)
        self.fichas = []
        for h in RECETA["horas"]:
            f = json.load(open(f"{CIELOS}/cielo-{h['hora']}.json"))
            an, al = f["medidas"]
            f["p"] = h["p"]
            f["cupula"] = panorama(f"cupula {h['hora']}", f"{CIELOS}/cupula-{h['hora']}.f32", 1024, 512)
            f["vista"] = panorama(f"vista {h['hora']}", f"{CIELOS}/vista-{h['hora']}.f32", an, al)
            self.fichas.append(f)
        m = lambda op, *e: n("ShaderNodeMath", dict(enumerate(e)), operation=op).outputs[0]
        uv = lambda u, v: n("ShaderNodeCombineXYZ", {0: u, 1: v}).outputs[0]
        co = n("ShaderNodeTexCoord").outputs["Generated"]
        d = n("ShaderNodeSeparateXYZ", {0: co}).outputs
        # azimut desde el frente de la casa hacia la derecha, y altura
        self.giro = n("ShaderNodeValue")
        az = m("SUBTRACT", m("ARCTAN2", d[0], m("MULTIPLY", d[1], -1.0)), self.giro.outputs[0])
        alto = m("ARCSINE", d[2])
        a0, a1, e0, e1 = (math.radians(v) for v in RECETA["zona"])
        todo = uv(m("FRACT", m("ADD", m("DIVIDE", az, 2 * math.pi), 0.5)), m("ADD", m("DIVIDE", alto, math.pi), 0.5))
        self.corre = n("ShaderNodeValue")
        corrido = m("FLOORED_MODULO", m("SUBTRACT", m("ADD", az, self.corre.outputs[0]), a0), 2 * math.pi)
        parte = uv(m("DIVIDE", corrido, a1 - a0), m("DIVIDE", m("SUBTRACT", alto, e0), e1 - e0))
        tex = lambda v, **k: n("ShaderNodeTexImage", {"Vector": v}, extension="EXTEND", **k)
        self.cupulas = [tex(todo), tex(todo)]
        self.vistas = [tex(parte, interpolation="Cubic"), tex(parte, interpolation="Cubic")]
        self.mezclas = []

        def mezcla(a, b):
            x = n("ShaderNodeMix", {6: a, 7: b}, data_type="RGBA")
            self.mezclas.append(x.inputs[0])
            return x.outputs[2]

        luz = mezcla(self.cupulas[0].outputs[0], self.cupulas[1].outputs[0])
        vista = mezcla(self.vistas[0].outputs[0], self.vistas[1].outputs[0])
        # estrellas: puntos sueltos, más chicos que un píxel y medio, donde no los tapa una nube
        v = n("ShaderNodeTexVoronoi", {"Vector": co, "Scale": 260.0}, feature="F1")
        brillo = n("ShaderNodeMapRange", {"Value": v.outputs["Distance"], "From Min": 0.085, "From Max": 0.03})
        suerte = n("ShaderNodeSeparateColor", {0: v.outputs["Color"]}).outputs
        cual = m("POWER", m("MULTIPLY", m("GREATER_THAN", suerte[0], 0.55), suerte[1]), 4.0)
        self.estrellas = n("ShaderNodeValue")
        fuerza = m("MULTIPLY", m("MULTIPLY", m("MULTIPLY", brillo.outputs[0], cual), m("POWER", self.vistas[1].outputs[1], 6.0)), m("MULTIPLY", self.estrellas.outputs[0], n("ShaderNodeMapRange", {"Value": alto, "From Min": 0.05, "From Max": 0.3}).outputs[0]))
        conE = n("ShaderNodeMix", {0: 1.0, 6: vista, 7: n("ShaderNodeCombineColor", {0: fuerza, 1: fuerza, 2: fuerza}).outputs[0]}, data_type="RGBA", blend_type="ADD")
        lp = n("ShaderNodeLightPath").outputs["Is Camera Ray"]
        col = n("ShaderNodeMix", {0: lp, 6: luz, 7: conE.outputs[2]}, data_type="RGBA")
        self.fondo = n("ShaderNodeBackground", {0: col.outputs[2]})
        n.une(self.fondo.outputs[0], n("ShaderNodeOutputWorld").inputs[0])
        w.cycles.sampling_method = "MANUAL"
        w.cycles.sample_map_resolution = 1024

        def lampara(nombre, angulo):
            l = bpy.data.lights.new(nombre, "SUN")
            l.angle = math.radians(angulo)
            o = bpy.data.objects.new(nombre, l)
            bpy.context.scene.collection.objects.link(o)
            return o

        self.sol, self.luna = lampara("sol", 0.9), lampara("luna", 2.5)

    def tramo(self, p):
        fs = self.fichas
        k = max((i for i, f in enumerate(fs) if f["p"] <= p + 1e-9), default=0)
        a, b = fs[k], fs[min(k + 1, len(fs) - 1)]
        return a, b, 0.0 if a is b else (p - a["p"]) / (b["p"] - a["p"])

    def exposicion(self, p):
        a, b, t = self.tramo(p)
        return lerp(math.log2(a["exposicion"]), math.log2(b["exposicion"]), t) + curva(EXPO, p)

    def poner(self, p, az_extra=0.0):
        self.giro.outputs[0].default_value = math.radians(az_extra)
        a, b, t = self.tramo(p)
        for nodo, c in ((self.cupulas[0], a["cupula"]), (self.cupulas[1], b["cupula"]), (self.vistas[0], a["vista"]), (self.vistas[1], b["vista"])):
            nodo.image = c
        for x in self.mezclas:
            x.default_value = t
        velo()
        _velo["cupulas"][0].image, _velo["cupulas"][1].image, _velo["mezcla"].default_value = a["cupula"], b["cupula"], t
        # el viento las corre apenas hacia un costado
        self.corre.outputs[0].default_value = math.radians(-3.5 + 7.0 * p)
        self.estrellas.outputs[0].default_value = lerp(a["estrellas"], b["estrellas"], t) * 0.5

        def apunta(o, az, alto, color):
            v = Vector((math.sin(az) * math.cos(alto), -math.cos(az) * math.cos(alto), math.sin(alto)))
            o.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
            fuerza = max(color)
            o.data.energy = fuerza
            o.data.color = tuple(c / fuerza for c in color) if fuerza > 1e-6 else (1, 1, 1)
            o.hide_render = fuerza <= 1e-6

        de = lambda f, noche: tuple(f["color"]) if f["deNoche"] == noche else (0.0, 0.0, 0.0)
        junta = lambda noche, k: tuple(lerp(x, y, t) * k for x, y in zip(de(a, noche), de(b, noche)))
        apunta(self.sol, math.radians(lerp(a["az"], b["az"], t) + az_extra), math.radians(max(0.8, lerp(a["alto"], b["alto"], t))), junta(False, 1.0))
        apunta(self.luna, math.radians(RECETA["luna"] + az_extra), math.radians(34), junta(True, LUNA))
        bpy.context.scene.view_settings.exposure = self.exposicion(p)
        esc = curva(BRUMA, p)
        for m in bpy.data.materials:
            if not m.use_nodes:
                continue
            for x in m.node_tree.nodes:
                if x.label == "bruma_escala":
                    x.outputs[0].default_value = esc


def luces(p, hogar, ojo):
    """Luz interior, aplique del deck y fuego: se encienden cuando cae el sol. De día va un relleno parejo, para que detrás de los vidrios se vea la casa.

    `ojo`: cuánto más clara sale la foto a esta hora que a la noche. Las lámparas se ajustan con eso, porque el sol alumbra miles de veces más.
    """
    k = curva(LUCES, p)
    col = bpy.context.scene.collection

    def punto(nombre, pos, w, color, radio=0.08):
        l = bpy.data.lights.new(nombre, "POINT")
        l.energy, l.color, l.shadow_soft_size = w, color, radio
        o = bpy.data.objects.new(nombre, l)
        o.location = pos
        o.visible_camera = o.visible_glossy = False
        col.objects.link(o)

    de_dia = curva(RELLENO, p)
    if de_dia > 0.001:
        for i, (x, w) in enumerate(((2.6, 1.0), (-3.0, 0.6))):
            punto(f"relleno_{i}", (x, 0.2, C.PISO + 1.9), 120 * w * de_dia / ojo, (1.0, 0.95, 0.88), 0.6)
    if k <= 0.001:
        return

    opal = bpy.data.materials.new("opalina")
    no = Nodos(opal)
    no.une(no("ShaderNodeEmission", {0: (1.0, 0.72, 0.42, 1), 1: 7.0 * k}).outputs[0], no("ShaderNodeOutputMaterial").inputs[0])
    for i, (x, y, zg) in enumerate(((1.75, 0.55, C.PISO + 1.72), (-3.05, 0.9, C.PISO + 1.62))):
        me = bpy.data.meshes.new("globo")
        import bmesh

        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=0.15)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(opal)
        o = bpy.data.objects.new("globo", me)
        o.location = (x, y, zg)
        col.objects.link(o)
        malla_cajas("cable", [((x, y, zg + 0.9), (0.008, 0.008, 1.5), None, 2, 0.5, 0.5, 0.0)], bpy.data.materials["aluminio"], None)

    calida = (1.0, 0.76, 0.52)
    z = C.PISO + 2.2
    punto("int_a", (2.2, 0.1, z), 95 * k, calida, 0.14)
    punto("int_b", (4.0, 0.9, z - 0.7), 42 * k, calida, 0.10)
    punto("int_c", (-3.1, 0.2, z), 60 * k, calida, 0.14)
    punto("int_d", (0.2, -1.4, z), 34 * k, calida, 0.10)
    punto("aplique", (0.42, -C.W / 2 - 0.22, C.PISO + 1.95), 13 * k, calida, 0.04)
    punto("fuego", (hogar[0] - 0.05, hogar[1], hogar[2] + 0.22), 17 * k, (1.0, 0.40, 0.11), 0.13)
    punto("fuego2", (hogar[0] - 0.55, hogar[1], hogar[2] + 0.22), 9 * k, (1.0, 0.45, 0.14), 0.2)
    m = bpy.data.materials.new("brasa")
    n = Nodos(m)
    pos = n("ShaderNodeNewGeometry").outputs["Position"]
    t = n("ShaderNodeTexNoise", {"Vector": pos, "Scale": 22.0, "Detail": 6.0})
    c = n("ShaderNodeValToRGB", {0: t.outputs[0]})
    c.color_ramp.elements[0].color, c.color_ramp.elements[0].position = (0.02, 0.004, 0.001, 1), 0.42
    c.color_ramp.elements[1].color, c.color_ramp.elements[1].position = (1.0, 0.25, 0.03, 1), 0.62
    n.une(n("ShaderNodeEmission", {0: c.outputs[0], 1: 5.0 * k}).outputs[0], n("ShaderNodeOutputMaterial").inputs[0])
    r = random.Random(5)
    lenos = []
    for i in range(9):
        a = r.uniform(-0.5, 0.5)
        lenos.append(((hogar[0] + r.uniform(-0.12, 0.12), hogar[1] + r.uniform(-0.3, 0.3), hogar[2] + 0.05 + 0.05 * (i // 4)), (r.uniform(0.05, 0.08), r.uniform(0.28, 0.5), 0.07), ("x", a * 0.4), 1, r.random(), r.random(), 0.015))
    malla_cajas("brasas", lenos, m, None)
    m = bpy.data.materials.new("llama")
    n = Nodos(m)
    uv = n("ShaderNodeUVMap", uv_map="UV").outputs[0]
    s = n("ShaderNodeSeparateXYZ", {0: uv})
    nz = n("ShaderNodeTexNoise", {"Vector": pos if False else n("ShaderNodeNewGeometry").outputs["Position"], "Scale": 9.0, "Detail": 3.0, "Distortion": 1.2})
    g = n("ShaderNodeMath", {0: 1.0, 1: s.outputs[1]}, operation="SUBTRACT")
    f = n("ShaderNodeMath", {0: g.outputs[0], 1: nz.outputs[0]}, operation="MULTIPLY")
    c = n("ShaderNodeValToRGB", {0: f.outputs[0]})
    c.color_ramp.elements[0].color, c.color_ramp.elements[0].position = (0, 0, 0, 1), 0.22
    c.color_ramp.elements[1].color, c.color_ramp.elements[1].position = (1.0, 0.42, 0.08, 1), 0.52
    ad = n("ShaderNodeAddShader", {0: n("ShaderNodeEmission", {0: c.outputs[0], 1: 3.2 * k}).outputs[0], 1: n("ShaderNodeBsdfTransparent").outputs[0]})
    n.une(ad.outputs[0], n("ShaderNodeOutputMaterial").inputs[0])
    V, Q, U = [], [], []
    for i in range(5):
        x, y = hogar[0] - 0.1 + 0.07 * i, hogar[1] + r.uniform(-0.12, 0.12)
        w, h = r.uniform(0.22, 0.32), r.uniform(0.34, 0.5)
        b = len(V)
        V += [(x, y - w, hogar[2] + 0.05), (x, y + w, hogar[2] + 0.05), (x, y + w * 0.7, hogar[2] + h), (x, y - w * 0.7, hogar[2] + h)]
        Q.append((b, b + 1, b + 2, b + 3))
        U += [(0, 0), (1, 0), (1, 1), (0, 1)]
    crear_malla("llamas", V, np.array(Q), U, None, m)


def muebles(p):
    """Lo que hace que se vea habitada: aparece cuando la casa ya está cerrada."""
    if p < 0.5:
        return

    def pone(id_, x, y, z, giro=0.0, esc=1.0):
        if id_ not in _muebles:
            with bpy.data.libraries.load(f"{RECURSOS}/mod/{id_}/{id_}.blend") as (a, b):
                b.objects = [o for o in a.objects]
            _muebles[id_] = []
            for o in b.objects:
                if o and o.type == "MESH":
                    o.data.use_fake_user = True  # la malla queda aunque se limpie la escena
                    _muebles[id_].append((o.name, o.data, o.matrix_basis.copy()))
        R = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(giro), 4, "Z") @ Matrix.Scale(esc, 4)
        for nombre, malla, m in _muebles[id_]:
            i = bpy.data.objects.new("mueble_" + nombre, malla)
            i.matrix_world = R @ m
            bpy.context.scene.collection.objects.link(i)

    piso = C.PISO + 0.016
    pone("Sofa_01", 2.25, 1.75, piso, 0, 1.15)
    pone("WoodenTable_01", 2.25, 0.75, piso, 0, 0.75)
    pone("potted_plant_01", 3.75, 1.6, piso, 40, 1.25)
    for x, y, g in ((-3.45, 0.9, 90), (-2.5, 0.9, -90)):
        pone("dining_chair_02", x, y, piso, g)
    if p >= 0.7:
        pone("outdoor_table_chair_set_01", 2.35, -C.W / 2 - 1.5, C.DECK_Z, 28)


_muebles = {}


# ---------- Cámara ----------

# La cámara gira despacio alrededor de la obra y sube un poco a mitad de camino, como un drone que la acompaña. Empieza y termina a la altura de
# los ojos. Mira siempre horizontal y corrige el encuadre corriendo la lente: las verticales quedan a plomo y el pie de la casa no se mueve, porque
# ahí apoyan los textos (`--piso` y `--linea`, en portada.css).
FORMATOS = {
    "ancho": {"az": (-34.0, -20.0), "radio": 23.5, "alto": 1.62, "mira": (0.45, -0.6), "lente": 35.0, "sube": 0.098, "foco": 0.8},
    "alto": {"az": (-38.0, -24.0), "radio": 23.5, "alto": 1.62, "mira": (0.35, -0.6), "lente": 60.0, "sube": 0.205, "foco": 1.6},
}
PIE = (-1.0, -C.W / 2 - C.DECK_F, -0.25)


def camara(formato, p=0.0):
    f = FORMATOS[formato]
    mx, my = f["mira"]

    def donde(q):
        """Lugar, rumbo y altura, y a qué altura de la imagen caería el pie de la casa con la lente centrada."""
        vuelo = math.sin(math.pi * C.suave(q)) ** 1.2 if 0 < q < 1 else 0.0
        az, r, h = math.radians(lerp(*f["az"], C.suave(q) * 0.5 + q * 0.5)), f["radio"] - 1.6 * vuelo, f["alto"] + 1.5 * vuelo
        x, y = mx + r * math.sin(az), my - r * math.cos(az)
        hondo = (PIE[0] - x) * -math.sin(az) + (PIE[1] - y) * math.cos(az)
        return x, y, h, r, (PIE[2] - h) / hondo * f["lente"] / 36

    c = bpy.data.objects.get("camara")
    if not c:
        c = bpy.data.objects.new("camara", bpy.data.cameras.new("camara"))
        bpy.context.scene.collection.objects.link(c)
        bpy.context.scene.camera = c
    x, y, h, r, pie = donde(p)
    c.location = (x, y, h)
    c.rotation_euler = Vector((mx - x, my - y, 0)).to_track_quat("-Z", "Y").to_euler()
    c.data.lens = f["lente"]
    c.data.sensor_width = 36
    c.data.sensor_fit = "HORIZONTAL"
    c.data.shift_y = f["sube"] + pie - donde(0.0)[4]
    c.data.clip_end = 6000
    # foco en la casa: el monte y el primer plano quedan apenas blandos
    c.data.dof.use_dof = True
    c.data.dof.focus_distance = r - 2.2
    c.data.dof.aperture_fstop = f["foco"]
    return c


# ---------- Armado ----------


class Escena:
    def __init__(self, ambiente=True, pasto=1.0):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.M = materiales()
        self.fijo = parrillero(self.M)
        self.ambiente = ambiente
        if ambiente:
            terreno()
            self.pastos = vegetacion(pasto)
            self.mar = material_mar()
        self.mundo = Mundo()
        self.fijos = set(bpy.data.objects.keys())

    def limpiar(self):
        for o in [o for o in bpy.data.objects if o.name not in self.fijos and o.type != "CAMERA"]:
            d = o.data
            t = o.type
            bpy.data.objects.remove(o)
            if d and d.users == 0:
                (bpy.data.meshes if t == "MESH" else bpy.data.lights).remove(d)

    def poner(self, p, formato="ancho", luz=None):
        self.limpiar()
        info = C.casa(p)
        for mat, cajas in info["cajas"].items():
            malla_cajas("c_" + mat, cajas, self.M[mat], MUESTRA.get(mat))
        cilindros("pilotes", info["pilotes"], 0.115, -0.25, self.M["rollizo"])
        chapas(info, self.M["chapa"])
        if info["vidrios"]:
            V = [(c[0] + g[0] * sx * w / 2, c[1] + g[1] * sx * w / 2, c[2] + sz * h / 2) for c, g, w, h in info["vidrios"] for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            crear_malla("vidrios", V, np.arange(len(V)).reshape(-1, 4), None, None, self.M["vidrio"])
        muebles(p)
        luz = p if luz is None else luz
        if self.ambiente:
            mar(self.mar, 6.0 * luz)
            acopio(self.M, p)
        luces(luz, self.fijo["hogar"], 2 ** (self.mundo.exposicion(luz) - self.mundo.exposicion(1.0)))
        self.mundo.poner(luz)
        return camara(formato, p)

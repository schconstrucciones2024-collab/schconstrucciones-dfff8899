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


def bruma(n, sup):
    """Bruma por distancia: lo lejano deja pasar el cielo que tiene detrás y suma un poco de luz (valores en la escena)."""
    cam = n("ShaderNodeCameraData")
    esc = n("ShaderNodeValue", label="bruma_escala").outputs[0]
    lejos = n("ShaderNodeMath", {0: cam.outputs["View Distance"], 1: 24.0}, operation="SUBTRACT")
    lejos = n("ShaderNodeMath", {0: lejos.outputs[0], 1: 0.0}, operation="MAXIMUM")
    d = n("ShaderNodeMath", {0: lejos.outputs[0], 1: esc}, operation="DIVIDE")
    f = n("ShaderNodeMath", {0: 2.718, 1: n("ShaderNodeMath", {0: d.outputs[0], 1: -1.0}, operation="MULTIPLY").outputs[0]}, operation="POWER")
    lp = n("ShaderNodeLightPath")
    fac = n("ShaderNodeMath", {0: n("ShaderNodeMath", {0: 1.0, 1: f.outputs[0]}, operation="SUBTRACT").outputs[0], 1: lp.outputs["Is Camera Ray"]}, operation="MULTIPLY")
    em = n("ShaderNodeEmission", {"Color": (0.8, 0.7, 0.6, 1), "Strength": 1.0}, label="bruma_color")
    velo = n("ShaderNodeMixShader", {0: 0.55, 1: em.outputs[0], 2: n("ShaderNodeBsdfTransparent").outputs[0]})
    return n("ShaderNodeMixShader", {0: fac.outputs[0], 1: sup, 2: velo.outputs[0]}).outputs[0]


def pbr(nombre, carpeta, tinte=(1, 1, 1), normal=0.8, variacion=0.10, rugo=None, brillo=0.35, lejos=False, rutas=None, extra=None):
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
    b = n("ShaderNodeBsdfPrincipled", {"Base Color": mul.outputs[2], "Normal": nm.outputs[0], "Specular IOR Level": brillo})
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
    M["pino"] = pbr("pino", "maderaEstructural", (1.55, 1.42, 1.20), variacion=0.16)
    M["listón"] = pbr("liston", "maderaEstructural", (1.65, 1.52, 1.30), variacion=0.16)
    M["pinoDeck"] = pbr("pinoDeck", "maderaEstructural", (1.15, 0.98, 0.76), variacion=0.16)
    M["tabla"] = pbr("tabla", "tablaPino", (1.20, 1.0, 0.76), variacion=0.18)
    M["osb"] = pbr("osb", "osb", (1.45, 1.30, 1.05), variacion=0.10)
    M["piso"] = pbr("piso", "pisoPino", (1.0, 0.95, 0.9), variacion=0.14, brillo=0.5)
    M["chapon"] = pbr("chapon", "chapones", (1.10, 1.18, 1.32), variacion=0.06)
    M["madera"] = pbr("madera", "chapones", (0.62, 0.55, 0.5), variacion=0.05)
    M["rollizo"] = pbr("rollizo", "rollizo", (1.12, 1.02, 0.86), variacion=0.18, normal=1.0)
    M["hormigon"] = pbr("hormigon", "hormigonLiso", variacion=0.03)
    M["revoque"] = pbr("revoque", "revoqueFino", (0.95, 0.94, 0.9), variacion=0.02)
    M["ladrillo"] = pbr("ladrillo", "ladrilloVisto", variacion=0.22, normal=1.0)
    M["refractario"] = pbr("refractario", "refractario", variacion=0.12, normal=1.0)

    def lana(n, b):
        g = n("ShaderNodeNewGeometry").outputs["Position"]
        t = n("ShaderNodeTexNoise", {"Vector": g, "Scale": 26.0, "Detail": 8.0, "Roughness": 0.75})
        n.une(n("ShaderNodeBump", {"Strength": 1.0, "Distance": 0.05, "Height": t.outputs[0]}).outputs[0], b.inputs["Normal"])
        c = n("ShaderNodeValToRGB", {0: t.outputs[0]})
        c.color_ramp.elements[0].color, c.color_ramp.elements[0].position = (0.62, 0.40, 0.07, 1), 0.3
        c.color_ramp.elements[1].color, c.color_ramp.elements[1].position = (0.96, 0.78, 0.30, 1), 0.68
        n.une(c.outputs[0], b.inputs["Base Color"])

    M["lana"] = liso("lana", (0.9, 0.7, 0.25), 0.95, bump=lana)

    def membrana(n, b):
        g = n("ShaderNodeNewGeometry").outputs["Position"]
        mp = n("ShaderNodeMapping", {"Vector": g, "Scale": (1.0, 1.0, 0.45)})
        t = n("ShaderNodeTexNoise", {"Vector": mp.outputs[0], "Scale": 3.4, "Detail": 4.0, "Distortion": 1.6})
        f = n("ShaderNodeTexNoise", {"Vector": g, "Scale": 160.0, "Detail": 2.0})
        h = n("ShaderNodeMath", {0: t.outputs[0], 1: n("ShaderNodeMath", {0: f.outputs[0], 1: 0.03}, operation="MULTIPLY").outputs[0]}, operation="ADD")
        n.une(n("ShaderNodeBump", {"Strength": 0.55, "Distance": 0.05, "Height": h.outputs[0]}).outputs[0], b.inputs["Normal"])

    M["membrana"] = liso("membrana", (0.80, 0.83, 0.84), 0.45, variacion=0.0, bump=membrana)

    def siding(n, b):
        g = n("ShaderNodeNewGeometry")
        # veta estampada: estirada a lo largo de la tabla, en las dos orientaciones de pared
        mp = n("ShaderNodeMapping", {"Vector": g.outputs["Position"], "Scale": (2.0, 2.0, 95.0)})
        t = n("ShaderNodeTexNoise", {"Vector": mp.outputs[0], "Scale": 1.6, "Detail": 5.0, "Distortion": 0.7})
        n.une(n("ShaderNodeBump", {"Strength": 0.16, "Distance": 0.01, "Height": t.outputs[0]}).outputs[0], b.inputs["Normal"])

    M["siding"] = liso("siding", (0.60, 0.62, 0.60), 0.55, variacion=0.035, bump=siding)
    M["cenefa"] = liso("cenefa", (0.80, 0.80, 0.77), 0.5, variacion=0.02)
    M["aluminio"] = liso("aluminio", (0.018, 0.019, 0.021), 0.38, 0.6, variacion=0.0)

    def chapa(n, b):
        g = n("ShaderNodeNewGeometry").outputs["Position"]
        t = n("ShaderNodeTexNoise", {"Vector": g, "Scale": 5.0, "Detail": 6.0})
        r = n("ShaderNodeMapRange", {"Value": t.outputs[0], "To Min": 0.30, "To Max": 0.52})
        n.une(r.outputs[0], b.inputs["Roughness"])

    M["chapa"] = liso("chapa", (0.56, 0.58, 0.60), 0.4, 0.92, variacion=0.05, bump=chapa)

    m = bpy.data.materials.new("vidrio")
    n = Nodos(m)
    fr = n("ShaderNodeFresnel", {"IOR": 1.45})
    k = n("ShaderNodeMath", {0: fr.outputs[0], 1: 1.7}, operation="MULTIPLY", use_clamp=True)
    mix = n("ShaderNodeMixShader", {0: k.outputs[0], 1: n("ShaderNodeBsdfTransparent", {0: (0.86, 0.89, 0.88, 1)}).outputs[0], 2: n("ShaderNodeBsdfAnisotropic", {"Roughness": 0.015}).outputs[0]})
    n.une(mix.outputs[0], n("ShaderNodeOutputMaterial").inputs[0])
    M["vidrio"] = m

    m = bpy.data.materials.new("mortero")
    n = Nodos(m)
    n.une(n("ShaderNodeBsdfPrincipled", {"Base Color": (0.42, 0.39, 0.35, 1), "Roughness": 0.95}).outputs[0], n("ShaderNodeOutputMaterial").inputs[0])
    M["mortero"] = m
    return M


# Cómo toma cada material su textura: (metros por repetición, tablas por repetición, eje de la veta en la imagen)
MUESTRA = {
    "pino": (1.0, 8, "v"), "listón": (1.0, 8, "v"), "pinoDeck": (1.0, 8, "v"), "tabla": (1.0, 8, "u"), "piso": (1.0, 8, "u"),
    "osb": (1.0, 0, "u"), "chapon": (2.44, 2, "v"), "madera": (2.44, 2, "v"), "hormigon": (1.0, 0, "u"), "revoque": (1.0, 0, "u"),
}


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
    paso, tablas, eje_veta = muestra or (1.0, 0, "u")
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
                    tw = paso / tablas
                    cual = np.floor(az2[sel] * tablas * 0.999)[:, None]
                    libre = np.maximum(0.0, tw * 0.94 - w)
                    esc = np.minimum(1.0, tw * 0.94 / w)
                    cruz = (cual * tw + tw * 0.03 + libre * ((az[sel] * 13.7 + f * 0.31) % 1)[:, None] + ancho * esc) / paso
                else:
                    cruz = ancho / paso + az2[sel][:, None] * 3.7 + f * 0.21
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
    """Chapa acanalada: una hoja por módulo, con onda real."""
    V, Q, A = [], [], []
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
        for j in range(2):
            for i in range(n):
                a = b0 + j * (n + 1) + i
                Q.append((a, a + 1, a + n + 2, a + n + 1))
    if V:
        ob = crear_malla("chapa", V, np.array(Q), None, A, mat, suave=True)
        m = ob.modifiers.new("espesor", "SOLIDIFY")
        m.thickness = 0.0012
    for x0, x1, z in info["caballetes"]:
        d = 0.17
        c, s = math.cos(C.PEND), math.sin(C.PEND)
        V = [(x, y, zz) for x in (x0, x1) for y, zz in ((-d * c, z - d * s), (0, z + 0.004), (d * c, z - d * s))]
        ob = crear_malla("caballete", V, np.array([(0, 1, 4, 3), (1, 2, 5, 4)]), None, np.full(6, 0.4), mat)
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


def alto_terreno(x, y):
    """Lote plano con médanos suaves alrededor; hacia el fondo baja a la playa."""
    r = max(abs(x) / 11.0, abs(y + 0.5) / 8.5)
    k = C.suave((r - 1.0) / 1.6)
    n1 = noise.noise(Vector((x * 0.035 + 3.1, y * 0.035 - 1.7, 0.0)))
    n2 = noise.noise(Vector((x * 0.11, y * 0.11, 4.2)))
    z = k * (0.55 + 1.15 * n1 + 0.42 * n2)
    z -= 2.6 * C.suave((y - 34) / 26)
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
    manchas = s("ShaderNodeTexNoise", {"Vector": pos, "Scale": 0.35, "Detail": 5.0})
    hv = s("ShaderNodeMapRange", {"Value": manchas.outputs[0], "From Min": 0.35, "From Max": 0.7, "To Min": 0.80, "To Max": 1.06})
    cl = s("ShaderNodeMix", {0: 1.0, 6: mz.outputs[2], 7: (2.02, 1.88, 1.64, 1)}, data_type="RGBA", blend_type="MULTIPLY")
    hs = s("ShaderNodeHueSaturation", {"Saturation": 0.92, "Value": hv.outputs[0], "Color": cl.outputs[2]})
    d1 = tex(f"{grande}/displacement.jpg" if os.path.exists(f"{grande}/displacement.jpg") else f"{grande}/displacement.png", 15.0, 0.4, True)
    d2 = tex(f"{chica}/displacement.jpg" if os.path.exists(f"{chica}/displacement.jpg") else f"{chica}/displacement.png", 2.1, 1.1, True)
    b1 = s("ShaderNodeBump", {"Strength": 0.75, "Distance": 0.22, "Height": d1})
    b2 = s("ShaderNodeBump", {"Strength": 0.7, "Distance": 0.03, "Height": d2, "Normal": b1.outputs[0]})
    b = s("ShaderNodeBsdfPrincipled", {"Base Color": hs.outputs[0], "Roughness": 0.92, "Specular IOR Level": 0.2, "Normal": b2.outputs[0]})
    s.une(bruma(s, b.outputs[0]), s("ShaderNodeOutputMaterial").inputs[0])
    crear_malla("terreno", V, Q, None, None, m, suave=True)

    m = bpy.data.materials.new("mar")
    s = Nodos(m)
    pos = s("ShaderNodeNewGeometry").outputs["Position"]
    mp = s("ShaderNodeMapping", {"Vector": pos, "Scale": (0.10, 0.34, 1.0)})
    o1 = s("ShaderNodeTexNoise", {"Vector": mp.outputs[0], "Scale": 1.0, "Detail": 7.0, "Roughness": 0.62})
    bp = s("ShaderNodeBump", {"Strength": 0.55, "Distance": 1.0, "Height": o1.outputs[0]})
    b = s("ShaderNodeBsdfPrincipled", {"Base Color": (0.012, 0.055, 0.075, 1), "Roughness": 0.16, "IOR": 1.33, "Normal": bp.outputs[0]})
    s.une(bruma(s, b.outputs[0]), s("ShaderNodeOutputMaterial").inputs[0])
    crear_malla("mar", [(-3000, 38, -1.35), (3000, 38, -1.35), (3000, 4000, -1.35), (-3000, 4000, -1.35)], np.array([(0, 1, 2, 3)]), None, None, m)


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


def vegetacion(densidad=1.0):
    r = random.Random(11)
    pastos = traer(f"{RECURSOS}/mod/grass_medium_01/grass_medium_01.blend", "grass_medium_01_LOD1")
    for m in {s for o in pastos for s in o.data.materials if s}:
        tenir(m, 0.432, 0.66, 1.75)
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
        hondo, costado = (x + 12.7) * 0.559 + (y + 20.1) * 0.829, (x + 12.7) * 0.829 - (y + 20.1) * 0.559
        if hondo < 13.5 and costado < 0.36 * hondo:
            continue
        if g < 0.30 - 0.42 * C.suave((lejos - 0.9) / 1.2) or y > 42:
            continue
        o = r.choice(altos if r.random() < 0.55 else matas)
        e = r.uniform(0.9, 1.7) * (1.0 + 0.9 * C.suave((lejos - 1) / 1.5))
        instancia(o, x, y, alto_terreno(x, y) - 0.015, r.uniform(0, 6.28), e, r.uniform(-0.15, 0.15))
        puestos += 1
    pinos = traer(f"{RECURSOS}/mod/pine_tree_01/pine_tree_01.blend", "pine_tree_01_LOD1")
    lejos = traer(f"{RECURSOS}/mod/pine_tree_01/pine_tree_01.blend", "pine_tree_01_LOD2")
    # Monte de pinos detrás y a la derecha; hacia la izquierda se abre al mar.
    for _ in range(120):
        d, a = r.uniform(34, 95), math.radians(r.uniform(8, 78))
        x, y = 2 + d * math.sin(a), d * math.cos(a)
        if y > 44 or (a < math.radians(20) and d < 50):
            continue
        instancia(r.choice(pinos if d < 48 else lejos), x, y, alto_terreno(x, y) - 0.1, r.uniform(0, 6.28), r.uniform(0.50, 0.72) * (1 + (d - 34) / 200))
    for x, y, e in ((-26, 37, 0.42), (-31, 33, 0.50), (-36, 38, 0.46), (-22.5, 41, 0.36)):
        instancia(r.choice(pinos), x, y, alto_terreno(x, y) - 0.1, r.uniform(0, 6.28), e)
    return puestos


# ---------- Luz ----------

CIELOS = [(0.00, "qwantani_sunrise_puresky"), (0.26, "qwantani_morning_puresky"), (0.55, "qwantani_late_afternoon_puresky"), (0.74, "qwantani_sunset_puresky"), (0.85, "qwantani_dusk_2_puresky"), (1.00, "qwantani_dusk_2_puresky")]
# acimut del sol: 0 = desde el frente (-Y), negativo = desde la izquierda (-X)
SOL_AZ = [(0.0, -64.0), (0.30, -30.0), (0.55, 35.0), (0.76, 78.0), (1.0, 95.0)]
SOL_EL = [(0.0, 11.0), (0.30, 36.0), (0.55, 24.0), (0.76, 4.0), (0.84, -2.0), (1.0, -6.0)]
SOL_FZA = [(0.0, 6.4), (0.30, 5.0), (0.55, 4.6), (0.72, 3.4), (0.80, 0.0), (1.0, 0.0)]
SOL_COLOR = [(0.0, (1.0, 0.68, 0.42)), (0.30, (1.0, 0.92, 0.82)), (0.55, (1.0, 0.80, 0.58)), (0.76, (1.0, 0.48, 0.24)), (1.0, (1.0, 0.45, 0.22))]
CIELO_FZA = [(0.0, 0.66), (0.30, 0.86), (0.55, 0.60), (0.74, 0.7), (0.86, 0.75), (1.0, 0.36)]
CIELO_TONO = [(0.0, (1.0, 1.0, 1.0)), (0.74, (1.0, 1.0, 1.0)), (0.86, (0.84, 0.90, 1.0)), (1.0, (0.34, 0.56, 1.0))]
EXPO = [(0.0, 0.14), (0.30, -0.12), (0.55, -0.10), (0.76, 0.0), (0.88, 0.12), (1.0, -0.10)]
BRUMA = [(0.0, 62.0), (0.30, 240.0), (0.6, 200.0), (0.8, 110.0), (1.0, 120.0)]
BRUMA_C = [(0.0, (0.66, 0.50, 0.40)), (0.30, (0.42, 0.50, 0.58)), (0.55, (0.55, 0.48, 0.42)), (0.76, (0.50, 0.35, 0.30)), (0.88, (0.12, 0.13, 0.20)), (1.0, (0.012, 0.028, 0.065))]
LUCES = [(0.0, 0.0), (0.68, 0.0), (0.82, 1.0), (1.0, 1.0)]


def sol_en_hdri(img):
    """Longitud (radianes) del sol dentro de un cielo equirectangular."""
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    lum = a.reshape(h, w, 4)[h // 2 :, :, :3].sum(-1)
    y, x = np.unravel_index(lum.argmax(), lum.shape)
    return (x / w - 0.5) * 2 * math.pi


class Mundo:
    def __init__(self, res="4k"):
        w = bpy.context.scene.world or bpy.data.worlds.new("mundo")
        bpy.context.scene.world = w
        n = Nodos(w)
        self.n = n
        self.im = {}
        for _, c in CIELOS:
            if c not in self.im:
                i = bpy.data.images.load(f"{RECURSOS}/hdri/{c}_{res}.hdr")
                self.im[c] = (i, sol_en_hdri(i))
        co = n("ShaderNodeTexCoord").outputs["Generated"]
        self.map = [n("ShaderNodeMapping", {"Vector": co}, vector_type="POINT") for _ in range(2)]
        self.tex = [n("ShaderNodeTexEnvironment", {"Vector": m.outputs[0]}) for m in self.map]
        self.mix = n("ShaderNodeMix", {6: self.tex[0].outputs[0], 7: self.tex[1].outputs[0]}, data_type="RGBA")
        tope = n("ShaderNodeMix", {0: 1.0, 6: self.mix.outputs[2], 7: (5.0, 5.0, 5.0, 1)}, data_type="RGBA", blend_type="DARKEN")
        self.tono = n("ShaderNodeMix", {0: 1.0, 6: tope.outputs[2]}, data_type="RGBA", blend_type="MULTIPLY")
        self.fondo = n("ShaderNodeBackground", {0: self.tono.outputs[2]})
        n.une(self.fondo.outputs[0], n("ShaderNodeOutputWorld").inputs[0])
        l = bpy.data.lights.new("sol", "SUN")
        l.angle = math.radians(1.6)
        self.sol = bpy.data.objects.new("sol", l)
        bpy.context.scene.collection.objects.link(self.sol)

    def poner(self, p, az_extra=0.0):
        k = max(i for i, (a, _) in enumerate(CIELOS) if a <= p + 1e-9)
        k2 = min(k + 1, len(CIELOS) - 1)
        a, b = CIELOS[k][0], CIELOS[k2][0]
        t = 0 if b == a else C.suave((p - a) / (b - a))
        az = math.radians(curva(SOL_AZ, p) + az_extra)
        d = Vector((math.sin(az), -math.cos(az), 0))  # hacia dónde está el sol
        for m, tx, c in ((self.map[0], self.tex[0], CIELOS[k][1]), (self.map[1], self.tex[1], CIELOS[k2][1])):
            i, lon = self.im[c]
            tx.image = i
            # En Cycles el centro del panorama (lon = 0) mira a +X y la longitud crece en sentido horario: se gira para que el sol
            # de la foto quede donde está el sol de la escena.
            ang_sol = math.atan2(d.y, d.x)
            ang_img = -lon
            m.inputs["Rotation"].default_value = (0, 0, ang_img - ang_sol)
        self.mix.inputs[0].default_value = t
        self.fondo.inputs[1].default_value = curva(CIELO_FZA, p)
        self.tono.inputs[7].default_value = (*curva(CIELO_TONO, p), 1)
        el = math.radians(curva(SOL_EL, p))
        v = Vector((d.x * math.cos(el), d.y * math.cos(el), math.sin(max(el, 0.01))))
        self.sol.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
        self.sol.data.energy = curva(SOL_FZA, p)
        self.sol.data.color = curva(SOL_COLOR, p)
        bpy.context.scene.view_settings.exposure = curva(EXPO, p)
        esc, col = curva(BRUMA, p), curva(BRUMA_C, p)
        for m in bpy.data.materials:
            if not m.use_nodes:
                continue
            for x in m.node_tree.nodes:
                if x.label == "bruma_escala":
                    x.outputs[0].default_value = esc
                elif x.label == "bruma_color":
                    x.inputs[0].default_value = (*col, 1)


def luces(p, hogar):
    """Luz interior, aplique del deck y fuego: se encienden cuando cae el sol."""
    k = curva(LUCES, p)
    if k <= 0.001:
        return
    col = bpy.context.scene.collection

    def punto(nombre, pos, w, color, radio=0.08):
        l = bpy.data.lights.new(nombre, "POINT")
        l.energy, l.color, l.shadow_soft_size = w * k, color, radio
        o = bpy.data.objects.new(nombre, l)
        o.location = pos
        o.visible_camera = o.visible_glossy = False
        col.objects.link(o)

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
    punto("int_a", (2.2, 0.1, z), 95, calida, 0.14)
    punto("int_b", (4.0, 0.9, z - 0.7), 42, calida, 0.10)
    punto("int_c", (-3.1, 0.2, z), 60, calida, 0.14)
    punto("int_d", (0.2, -1.4, z), 34, calida, 0.10)
    punto("aplique", (0.42, -C.W / 2 - 0.22, C.PISO + 1.95), 13, calida, 0.04)
    punto("fuego", (hogar[0] - 0.05, hogar[1], hogar[2] + 0.22), 17, (1.0, 0.40, 0.11), 0.13)
    punto("fuego2", (hogar[0] - 0.55, hogar[1], hogar[2] + 0.22), 9, (1.0, 0.45, 0.14), 0.2)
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

# Cámara fija, como un time-lapse con trípode: lo único que cambia es la obra y la luz. Mira horizontal y corrige el encuadre
# corriendo la lente, así las verticales quedan a plomo.
FORMATOS = {
    "ancho": {"az": -34.0, "radio": 23.5, "alto": 1.62, "mira": (0.45, -0.6), "lente": 35.0, "sube": 0.098},
    "alto": {"az": -38.0, "radio": 23.5, "alto": 1.62, "mira": (0.35, -0.6), "lente": 60.0, "sube": 0.205},
}


def camara(formato):
    f = FORMATOS[formato]
    az, r = math.radians(float(os.environ.get("AZ", f["az"]))), f["radio"]
    mx, my = f["mira"]
    c = bpy.data.objects.get("camara")
    if not c:
        c = bpy.data.objects.new("camara", bpy.data.cameras.new("camara"))
        bpy.context.scene.collection.objects.link(c)
        bpy.context.scene.camera = c
    c.location = (mx + r * math.sin(az), my - r * math.cos(az), f["alto"])
    c.rotation_euler = Vector((mx - c.location.x, my - c.location.y, 0)).to_track_quat("-Z", "Y").to_euler()
    c.data.lens = f["lente"]
    c.data.sensor_width = 36
    c.data.sensor_fit = "HORIZONTAL"
    c.data.shift_y = f["sube"]
    c.data.clip_end = 6000
    return c


# ---------- Armado ----------


class Escena:
    def __init__(self, ambiente=True, pasto=1.0, cielo="4k"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.M = materiales()
        self.fijo = parrillero(self.M)
        if ambiente:
            terreno()
            self.pastos = vegetacion(pasto)
        self.mundo = Mundo(cielo)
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
        luces(luz, self.fijo["hogar"])
        self.mundo.poner(luz)
        return camara(formato)

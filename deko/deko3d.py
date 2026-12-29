"""Rendert die Deko des Bücherregals. Aufruf: python deko3d.py <Name> <Zielordner> [Samples]
Maße: Bild 72 x 110 Einheiten = 7.2 x 11 in der Szene, Boden bei z = 0, vorne ist -y."""
import bpy, bmesh, sys, math, random
from math import sin, cos, pi, radians
from mathutils import Vector, Matrix, noise

NAME, ZIEL = sys.argv[1], sys.argv[2]
SAMPLES = int(sys.argv[3]) if len(sys.argv) > 3 else 128
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
COL = S.collection

# ---------- Werkzeug ----------
def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c] + [1]

def mat(farbe, rau=.5, metall=0, farbe2=None, skala=4, bump=0, bskala=20, sss=0, glanz=0, leucht=0, durch=0, streck=(1, 1, 1)):
    m = bpy.data.materials.new('m'); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(farbe); b.inputs['Roughness'].default_value = rau; b.inputs['Metallic'].default_value = metall
    b.inputs['Coat Weight'].default_value = glanz; b.inputs['Coat Roughness'].default_value = .12
    if sss: b.inputs['Subsurface Weight'].default_value = sss; b.inputs['Subsurface Radius'].default_value = (.4, .25, .12)
    if leucht: b.inputs['Emission Color'].default_value = srgb(farbe); b.inputs['Emission Strength'].default_value = leucht
    if farbe2 or bump:
        k = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = streck; l.new(k.outputs['Object'], mp.inputs['Vector'])
    if farbe2:
        t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = skala; t.inputs['Detail'].default_value = 6
        r = n.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .35; r.color_ramp.elements[1].position = .68
        r.color_ramp.elements[0].color = srgb(farbe); r.color_ramp.elements[1].color = srgb(farbe2)
        l.new(mp.outputs[0], t.inputs['Vector']); l.new(t.outputs['Fac'], r.inputs[0]); l.new(r.outputs[0], b.inputs['Base Color'])
    if bump:
        t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = bskala; t.inputs['Detail'].default_value = 5
        u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .05
        l.new(mp.outputs[0], t.inputs['Vector']); l.new(t.outputs['Fac'], u.inputs['Height']); l.new(u.outputs[0], b.inputs['Normal'])
    if durch:
        tr = n.new('ShaderNodeBsdfTranslucent'); tr.inputs[0].default_value = srgb(farbe2 or farbe); mx = n.new('ShaderNodeMixShader'); mx.inputs[0].default_value = durch
        l.new(b.outputs[0], mx.inputs[1]); l.new(tr.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n['Material Output'].inputs[0])
    return m

def netz(v, f, m, glatt=True, name='o'):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(x) for x in v], [], f); me.update()
    if glatt: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me); COL.objects.link(o); me.materials.append(m); return o

def drehen(profil, m, n=96, ort=(0, 0, 0), rippen=0, tiefe=0, fein=6):
    """Drehkörper aus (Radius, Höhe), Profil wird weich unterteilt (doppelte Punkte = Kante)."""
    v, f = [], []
    for r, z in profil:
        for i in range(n):
            a = 2 * pi * i / n; q = r * (1 - tiefe * (1 - abs(cos(rippen * a / 2)) ** .7)) if rippen else r
            v.append((ort[0] + q * cos(a), ort[1] + q * sin(a), ort[2] + z))
    for j in range(len(profil) - 1):
        for i in range(n): f.append((j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i))
    return netz(v, f, m)

def weich(p, n=8):
    """Catmull-Rom durch die Punkte."""
    q = [p[0]] + p + [p[-1]]; o = []
    for i in range(1, len(q) - 2):
        a, b, c, d = map(Vector, q[i - 1:i + 3])
        for k in range(n):
            t = k / n; o.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return o + [Vector(p[-1])]

def rohr(p, r, m, n=20, glatt=8, rippen=0, tiefe=0):
    """Schlauch entlang der Punkte, r = Zahl oder Liste je Punkt."""
    w = weich([tuple(x) for x in p], glatt); R = r if isinstance(r, list) else [r] * len(p)
    v, f = [], []; ref = Vector((0, 1, .01))
    for i, x in enumerate(w):
        t = (w[min(i + 1, len(w) - 1)] - w[max(i - 1, 0)]).normalized(); u = t.cross(ref).normalized(); s = t.cross(u)
        k = min(i / glatt, len(R) - 1.0001); a = int(k); rr = R[a] + (R[a + 1] - R[a]) * (k - a)
        for j in range(n):
            w2 = 2 * pi * j / n; q = rr * (1 - tiefe * (1 - abs(cos(rippen * w2 / 2)) ** .7)) if rippen else rr
            v.append(x + u * q * cos(w2) + s * q * sin(w2))
    for i in range(len(w) - 1):
        for j in range(n): f.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    f += [tuple(range(n)), tuple(range(len(v) - n, len(v)))]
    return netz(v, f, m)

def kugel(ort, r, m, dreh=(0, 0, 0), seg=32):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1)
    r = r if hasattr(r, '__len__') else (r, r, r)
    bm.transform(Matrix.LocRotScale(Vector(ort), __import__('mathutils').Euler([radians(x) for x in dreh]), Vector(r)))
    me = bpy.data.meshes.new('k'); bm.to_mesh(me); bm.free(); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new('k', me); COL.objects.link(o); me.materials.append(m); return o

def kasten(ort, mass, m, rund=.05, dreh=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bm.transform(Matrix.Diagonal((*mass, 1)))
    me = bpy.data.meshes.new('q'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('q', me); COL.objects.link(o); me.materials.append(m)
    o.location = ort; o.rotation_euler = [radians(x) for x in dreh]
    if rund: b = o.modifiers.new('b', 'BEVEL'); b.width = rund; b.segments = 3
    return o

def verschmelzen(teile, m, vox=.07, glaetten=6, haut=0, hskala=3):
    """Mehrere Körper zu einer modellierten Figur."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in teile: o.select_set(True)
    bpy.context.view_layer.objects.active = teile[0]; bpy.ops.object.join(); o = teile[0]
    a = o.modifiers.new('r', 'REMESH'); a.mode = 'VOXEL'; a.voxel_size = vox; a.use_smooth_shade = True
    b = o.modifiers.new('s', 'SMOOTH'); b.iterations = glaetten; b.factor = .5
    if haut:
        t = bpy.data.textures.new('t', 'VORONOI'); t.noise_scale = 1 / hskala; d = o.modifiers.new('d', 'DISPLACE'); d.texture = t; d.strength = haut; d.mid_level = .3; d.texture_coords = 'LOCAL'
    o.data.materials.clear(); o.data.materials.append(m); return o

def blatt(fuss, azimut, laenge, breite, start, biegung, m, falte=.25, n=22):
    """Gebogenes Blatt: start = Neigung am Ansatz (Grad ab der Senkrechten), biegung = zusätzlich bis zur Spitze."""
    p = Vector(fuss); a = radians(azimut); raus = Vector((cos(a), sin(a), 0)); quer = Vector((-sin(a), cos(a), 0)); v, f = [], []; k = 5
    for i in range(n + 1):
        t = i / n; w = radians(start + biegung * t ** 1.4); d = raus * sin(w) + Vector((0, 0, cos(w))); nrm = raus * cos(w) - Vector((0, 0, sin(w)))
        b = breite * (sin(pi * min(1, t * .93 + .07)) ** .75) * (1 - .25 * t)
        for j in range(k):
            s = j / (k - 1) * 2 - 1; v.append(p + quer * s * b / 2 - nrm * falte * b * (1 - abs(s)) * .5 + nrm * .03 * b * sin(t * 22 + s * 2))
        p = p + d * laenge / n
    for i in range(n):
        for j in range(k - 1): f.append((i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j))
    o = netz(v, f, m); s = o.modifiers.new('s', 'SUBSURF'); s.render_levels = 1; return o

def topf(m, erde, r1=1.45, r2=2.0, h=3.0, rand=.55):
    drehen([(0, 0), (r1 - .12, 0), (r1, .06), (r1, .1), (r2 - .12, h - rand), (r2 - .12, h - rand), (r2 + .1, h - rand + .02), (r2 + .16, h - rand + .1), (r2 + .2, h - .08), (r2 + .14, h), (r2 - .02, h), (r2 - .08, h - .08), (r2 - .12, h - .35)], m)
    v = drehen([(r2 - .1, h - .32), (r2 * .6, h - .26), (0, h - .2)], erde); return v

ERDE = lambda: mat('#2c2018', .95, farbe2='#4a3626', skala=9, bump=1, bskala=16)

# ---------- Stücke ----------
def Pflanze():
    topf(mat('#b4613c', .75, farbe2='#c9774f', skala=2.5, bump=.25, bskala=30), ERDE())
    ms = [mat(a, .38, farbe2=b, skala=1.6, durch=.22, glanz=.25) for a, b in (('#2f6b3a', '#4c8a48'), ('#3d7c40', '#68a353'), ('#285c36', '#3f7a42'))]
    for i in range(30):
        q = i / 30; az = i * 137.5 + random.uniform(-12, 12)
        blatt((.35 * cos(radians(az)) * q, .35 * sin(radians(az)) * q, 2.6), az, 7.0 - 2.7 * q + random.uniform(-.4, .4), 1.05 + .35 * q, 3 + 26 * q, 30 + 62 * q + random.uniform(-8, 8), ms[i % 3])

def Kaktus():
    creme = mat('#e6dac2', .35, farbe2='#f0e7d4', skala=3, glanz=.5); topf(creme, mat('#9a8468', .95, farbe2='#c7b393', skala=14, bump=1, bskala=22), 1.35, 1.75, 2.7, .4)
    drehen([(1.475, .95), (1.51, 1.0), (1.60, 1.5), (1.56, 1.55)], mat('#b8653f', .6))
    g = mat('#3f7a4c', .5, farbe2='#5b9a62', skala=2, bump=.15, sss=.1)
    def saeule(p, r, n=11): return rohr(p, r, g, n=132, glatt=10, rippen=n, tiefe=.2)
    saeule([(0, 0, 2.2), (0, 0, 3.4), (0, 0, 5.2), (0, 0, 6.9), (0, 0, 7.9), (0, 0, 8.35), (0, 0, 8.5)], [.95, 1.12, 1.2, 1.12, .85, .45, .03])
    saeule([(.9, -.1, 4.3), (1.8, -.15, 4.35), (2.3, -.2, 4.9), (2.35, -.2, 5.9), (2.33, -.2, 6.6), (2.33, -.2, 6.85), (2.33, -.2, 6.95)], [.42, .5, .54, .52, .4, .2, .02], 8)
    saeule([(-.9, 0, 3.7), (-1.75, -.1, 3.75), (-2.15, -.1, 4.2), (-2.2, -.1, 5.0), (-2.2, -.1, 5.6), (-2.2, -.1, 5.8), (-2.2, -.1, 5.9)], [.38, .46, .5, .47, .36, .18, .02], 8)
    st = mat('#efe6c8', .5)
    def stachel(o, d):
        d = Vector(d).normalized()
        for k in range(4):
            e = (d + Vector([random.uniform(-.7, .7) for _ in range(3)])).normalized(); rohr([o, Vector(o) + e * .3], [.018, .003], st, n=5, glatt=1)
    for i in range(11):
        a = 2 * pi * i / 11
        if sin(a) > .35: continue
        for k in range(10):
            z = 3 + k * .5; r = 1.1 + .1 * sin((z - 3) / 4 * pi) - max(0, z - 6.6) * .3; stachel((r * cos(a), r * sin(a), z), (cos(a), sin(a), .2))
    for x, y, z0, z1 in ((2.33, -.2, 4.9, 6.6), (-2.2, -.1, 4.2, 5.6)):
        for i in range(8):
            a = 2 * pi * i / 8
            if sin(a) > .3: continue
            z = z0
            while z < z1: stachel((x + .5 * cos(a), y + .5 * sin(a), z), (cos(a), sin(a), .2)); z += .42
    bl = mat('#d9577a', .5, farbe2='#f08fa6', skala=3, durch=.35)
    for r in range(3):
        for i in range(10): blatt((0, -.1, 8.35), i * 36 + r * 18, 1.05 - r * .2, .42, 58 - r * 22, 25, bl, n=8)
    kugel((0, -.15, 8.62), .2, mat('#f2c14e', .8, bump=1, bskala=40))

def Lampe():
    ms = mat('#b98a45', .25, 1, farbe2='#c99b55', skala=3); hz = mat('#5a3a22', .35, farbe2='#7a5232', skala=2.5, streck=(1, 1, .3), glanz=.6)
    drehen([(0, 0), (1.75, 0), (1.85, .06), (1.85, .3), (1.75, .4), (1.2, .52), (.6, .72), (.38, 1.0), (.3, 1.2)], hz)
    p = [(.3, 1.2), (.42, 1.3), (.42, 1.42), (.2, 1.55), (.17, 1.9), (.45, 2.5), (.62, 3.1), (.45, 3.8), (.2, 4.3), (.15, 4.8), (.28, 4.95), (.15, 5.1), (.12, 6.6), (0, 6.6)]
    w = weich([(a, 0, b) for a, b in p], 6); drehen([(max(0, q.x), q.z) for q in w], ms)
    # Schirm: Stoff, innen beleuchtet
    st = mat('#f0dfba', .9, farbe2='#e4cd9d', skala=30, bump=.35, bskala=90, durch=.7, streck=(1, 1, .15))
    sch = drehen([(3.15, 5.3), (2.95, 5.9), (2.55, 7.2), (2.2, 8.4), (1.95, 9.3)], st); s = sch.modifiers.new('s', 'SOLIDIFY'); s.thickness = .04
    bo = mat('#a9803f', .5, farbe2='#c39a58', skala=20)
    for r, z in ((3.16, 5.3), (1.96, 9.3)):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=.075, major_segments=96, location=(0, 0, z)); o = bpy.context.object; o.data.materials.append(bo); bpy.ops.object.shade_smooth()
    kugel((0, 0, 9.55), .2, ms); rohr([(0, 0, 6.6), (0, 0, 9.5)], .05, ms)
    rohr([(1.1, -.9, 5.6), (1.1, -.9, 4.4)], .03, ms, n=8); kugel((1.1, -.9, 4.3), .12, ms)
    punkt((0, 0, 7.0), 520, '#ffcf8a', .5); punkt((0, -.2, 5.6), 160, '#ffc477', .4)

def Vase():
    m = mat('#d8d1c0', .42, farbe2='#c4bba6', skala=1.4, bump=.12, bskala=9, glanz=.25)
    p = [(1.0, 0), (1.35, .15), (1.95, 1.2), (2.15, 2.3), (1.85, 3.3), (1.15, 4.1), (.72, 4.7), (.66, 5.0), (.85, 5.35)]
    w = weich([(a, 0, b) for a, b in p], 8); drehen([(0, 0)] + [(q.x, q.z) for q in w] + [(.78, 5.36), (.58, 5.0), (.6, 4.5)], m)
    gl = mat('#7f9c97', .2, farbe2='#5f807c', skala=2, glanz=.8); w = [q for q in w if .9 < q.z < 1.55]; drehen([(q.x + .015, q.z) for q in w], gl)
    ha = mat('#a58a5c', .8, farbe2='#8a7046', skala=5); fe = [mat(a, .95, farbe2=b, skala=12, durch=.4) for a, b in (('#e6d3aa', '#cdb485'), ('#efe0c0', '#d8c196'))]
    for i, (x, z, y) in enumerate(((-2.2, 9.3, -.3), (-1.0, 10.2, .4), (.4, 10.6, 0), (1.5, 9.7, -.4), (2.5, 8.6, .2))):
        q = weich([(x * .05, 0, 4), (x * .22, y * .2, 6), (x * .6, y * .6, 7.9), (x, y, z)], 14); rohr([tuple(c) for c in q[::3]], .035, ha, n=6, glatt=2)
        # Pampasgras: viele feine Fasern um den oberen Teil des Halms
        ob = q[-22:]; v, f = [], []
        for _ in range(2600):
            t = random.random(); k = min(int(t * (len(ob) - 1)), len(ob) - 2); c = ob[k].lerp(ob[k + 1], t * (len(ob) - 1) - k); r = (sin(pi * (t * .9 + .07)) ** .8) * .85
            ri = (ob[k + 1] - ob[k]).normalized(); a = random.uniform(0, 2 * pi); s = Vector((cos(a), sin(a), 0)); d = (ri * 1.1 + s * .75).normalized(); e = c + d * r * random.uniform(.7, 1.3) + Vector((0, 0, -.12 * r)); br = d.cross(Vector((random.random(), random.random(), random.random()))).normalized() * .016
            j = len(v); v += [c - br, c + br, e]; f.append((j, j + 1, j + 2))
        netz(v, f, fe[i % 2])

def Booknook():
    hz = mat('#6b4426', .45, farbe2='#8f6036', skala=3, streck=(3, 3, .35), bump=.1, glanz=.3)
    B, T, H = 5.7, 5.6, 10.6; w = .32
    for o, g in (((-B / 2 + w / 2, T / 2, H / 2), (w, T, H - 2 * w)), ((B / 2 - w / 2, T / 2, H / 2), (w, T, H - 2 * w)), ((0, T / 2, H - w / 2), (B, T, w)), ((0, T / 2, w / 2), (B, T, w))): kasten(o, g, hz, .06)
    # Himmel mit Mond und Sternen
    kasten((0, T - .05, H / 2), (B, .05, H), mat('#1a2a55', 1, farbe2='#27407a', skala=.6, leucht=.25), 0); kugel((.1, T - .3, 9.0), .42, mat('#fff3cf', 1, leucht=5))
    for _ in range(26): kugel((random.uniform(-2.3, 2.3), T - .15, random.uniform(6, 10)), random.uniform(.015, .04), mat('#ffffff', 1, leucht=8), seg=8)
    fe = mat('#ffbe5c', .6, leucht=5); ra = mat('#2d2018', .7); da = mat('#4a2f26', .8, farbe2='#6b4436', skala=6, bump=.6, bskala=12)
    def haus(seite, y0, y1, breit, hoch, farbe, f2):
        x = seite * (B / 2 - w); m = mat(farbe, .9, farbe2=f2, skala=5, bump=.6, bskala=14); yy = (y0 + y1) / 2; t = y1 - y0; inn = x - seite * breit
        kasten((x - seite * breit / 2, yy, w + hoch / 2), (breit, t, hoch), m, .03)
        # Fachwerk, Fenster und Tür, vorn und zur Gasse
        for z in (w + .1, w + hoch * .34, w + hoch * .67, w + hoch - .05): kasten((x - seite * breit / 2, y0 - .02, z), (breit + .04, .07, .13), ra, .01); kasten((inn, yy, z), (.07, t, .13), ra, .01)
        for q in (y0, y1): kasten((inn, q, w + hoch / 2), (.1, .1, hoch), ra, .01)
        for z in (w + hoch * .5, w + hoch * .83):
            for q in ((.3, .72) if t > 1.4 else (.5,)):
                y = y0 + t * q; kasten((inn - seite * .02, y, z), (.06, .5, .72), ra, .01); kasten((inn - seite * .05, y, z), (.05, .38, .58), fe, 0); kasten((inn - seite * .085, y, z), (.03, .04, .6), ra, 0); kasten((inn - seite * .085, y, z), (.03, .4, .04), ra, 0)
            if breit > .7: kasten((x - seite * breit / 2, y0 - .05, z), (.42, .06, .66), ra, .01); kasten((x - seite * breit / 2, y0 - .08, z), (.32, .05, .54), fe, 0); kasten((x - seite * breit / 2, y0 - .11, z), (.04, .03, .54), ra, 0)
        kasten((inn - seite * .03, yy, w + .75), (.06, .6, 1.3), mat('#5b2f22', .6), .02)
        # Schräges Dach
        d = breit + .5; kasten((x - seite * d / 2 + seite * .05, yy, w + hoch + d * .36), (d * 1.32, t + .3, .14), da, .02, (0, -seite * 42, 0))
    haus(-1, .55, 2.6, 1.35, 6.0, '#a9573c', '#8c4531'); haus(-1, 2.75, 4.9, 1.75, 5.0, '#c9a878', '#b08f62')
    haus(1, .55, 2.5, 1.2, 5.2, '#5e8276', '#486a60'); haus(1, 2.65, 4.9, 1.65, 6.4, '#b98d54', '#9b7242')
    # Kopfsteinpflaster
    ps = [mat(a, .7, bump=.5) for a in ('#8c8375', '#756d62', '#9c9283')]; y = .15
    while y < T - .4:
        x = -2.3 + random.uniform(0, .2)
        while x < 2.4: b = random.uniform(.26, .4); kugel((x + b / 2, y, w + .02), (b / 2, .15, .09), random.choice(ps), seg=12); x += b + .02
        y += .31
    kasten((0, T / 2, w + .01), (B - .6, T, .02), mat('#3b352e', .9), 0)
    # Laterne
    ei = mat('#16181a', .4, .8); x, y = .28, 1.5; rohr([(x, y, w), (x, y, 3.2)], .055, ei, n=12); drehen([(.2, 0), (.2, .1), (.1, .25), (.06, .5)], ei, 24, (x, y, w))
    drehen([(.14, 3.2), (.24, 3.75)], mat('#ffd98c', .3, leucht=9), 6, (x, y, 0)); drehen([(.32, 3.75), (.05, 4.05), (0, 4.15)], ei, 6, (x, y, 0))
    punkt((x, y - .1, 3.5), 45, '#ffbf66', .15); punkt((0, 3.6, 2.8), 40, '#ffb45c', .3); punkt((0, -1.5, 7), 25, '#ffe6c4', 1)

def auge(ort, r, iris, blick=(0, -1, 0)):
    kugel(ort, r, mat('#f4ecd2', .15, glanz=1)); b = Vector(blick).normalized(); o = Vector(ort)
    kugel(o + b * r * .42, r * .72, mat(iris, .2, glanz=1)); kugel(o + b * r * .86, (r * .16, r * .32, r * .42), mat('#0c0c0c', .1, glanz=1), (0, 0, math.degrees(math.atan2(b.y, b.x))))
    kugel(o + b * r * 1.08 + Vector((-r * .3, 0, r * .35)), r * .1, mat('#ffffff', .1, leucht=1.5))

def Drache():
    h = mat('#2f7a5b', .42, farbe2='#4ea27a', skala=1.8, bump=.8, bskala=15, sss=.08, glanz=.3); bauch = mat('#dcc183', .5, farbe2='#c9a765', skala=3, bump=.2); horn = mat('#e6cf9c', .35, farbe2='#b18f55', skala=4, glanz=.4)
    unk = lambda *a, **k: kugel(*a, h, **k)
    t = [unk((0, .3, 2.5), (1.65, 1.5, 2.1)), unk((0, .25, 4.2), (1.2, 1.1, 1.4)), unk((0, 0, 5.6), (.85, .85, 1.2)),
         unk((0, -.25, 7.0), (1.35, 1.25, 1.15)), unk((0, -1.35, 6.65), (.85, .95, .62)), unk((-.35, -2.1, 6.85), .26), unk((.35, -2.1, 6.85), .26), unk((0, -1.2, 6.25), (.72, .85, .35)),
         unk((-.62, -.9, 7.55), (.5, .5, .4)), unk((.62, -.9, 7.55), (.5, .5, .4))]
    for s in (-1, 1):
        t += [unk((s * 1.45, .1, 1.5), (.85, 1.25, 1.35)), unk((s * 1.55, -1.1, .45), (.6, .95, .42)), rohr([(s * 1.05, -.5, 4.4), (s * 1.45, -1.2, 3.6), (s * .95, -1.75, 3.2)], [.5, .4, .3], h), kugel((s * .85, -1.85, 3.15), .36, h)]
        for k in (-.32, 0, .32): kugel((s * 1.55 + k, -1.95, .3), (.16, .28, .2), horn)
        for k in (-.18, .05, .26): kugel((s * .82 + k, -2.14, 3.02), (.09, .16, .1), horn)
        rohr([(s * .55, .15, 7.8), (s * .95, .55, 8.7), (s * 1.0, .75, 9.6), (s * .75, .7, 10.3)], [.33, .26, .16, .03], horn)
        t.append(rohr([(s * 1.1, 0, 7.2), (s * 1.8, .2, 7.55), (s * 2.25, .3, 8.0)], [.32, .2, .04], h))
    t.append(rohr([(.6, 1.2, 1.0), (2.2, 1.2, .55), (2.95, -.2, .5), (2.2, -1.7, .42), (1.1, -2.6, .34), (.25, -2.78, .34)], [1.0, .68, .5, .36, .22, .1], h))
    verschmelzen(t, h, .06, 5)
    blatt((.35, -2.78, .34), 180, 1.1, .95, 78, 6, mat('#b8472f', .5), falte=.3, n=10)
    for k in range(9): z = 1.1 + k * .42; kugel((0, .28 - .1 * max(0, z - 3.4), z), (1.2 - .055 * k, 1.78 - .13 * max(0, z - 2.7) ** 1.35 - .12 * max(0, 1.8 - z), .27), bauch)
    for k in range(8):
        z = 8.05 - k * .75; kugel((0, .75 + .28 * min(k, 4) + .1 * k, z), (.1, .35, .4), mat('#c4513a', .5), (20, 0, 0))
    # Flügel mit Fingern und Haut
    fl = mat('#a8432f', .55, farbe2='#c9654a', skala=2, durch=.35, bump=.3, bskala=8)
    for s in (-1, 1):
        w = Vector((s * .8, 1.0, 4.7)); sp = [Vector((s * x, y, z)) for x, y, z in ((1.7, 1.5, 8.6), (3.2, 1.2, 8.0), (3.5, 1.0, 6.2), (3.1, .9, 4.7), (1.9, .9, 3.6))]; hand = Vector((s * 1.65, 1.5, 7.2))
        rohr([w, (s * 1.3, 1.4, 6.0), hand, sp[0]], [.24, .2, .16, .04], h)
        for q in sp[1:]: rohr([hand, hand.lerp(q, .5) + Vector((s * .12, -.12, .22)), q], [.12, .09, .03], h, n=12)
        v, f = [], []; N = 12; rand = [sp[0]] + [None] * 0
        for a, b in zip(sp, sp[1:]):
            basis = len(v)
            for i in range(N + 1):
                u = i / N; r = a.lerp(b, u); r = r.lerp(hand, .2 * sin(pi * u))
                for j in range(N + 1): c = hand.lerp(r, j / N); c.y += .16 * sin(pi * u) * (j / N); c.z += .22 * sin(pi * j / N) * (1 if a is not sp[0] else .6) * .8; v.append(c)
            for i in range(N):
                for j in range(N): z = basis + i * (N + 1) + j; f.append((z, z + 1, z + N + 2, z + N + 1))
        basis = len(v); v += [w, hand, sp[-1], w + Vector((s * .3, 0, -1))]; f.append((basis, basis + 1, basis + 2, basis + 3)); netz(v, f, fl)
    for s in (-1, 1): auge((s * .66, -1.16, 7.42), .29, '#e8a312', (s * .3, -1, -.02)); kugel((s * .68, -1.1, 7.56), (.36, .34, .2), h, (28, s * -14, 0)); kugel((s * .33, -2.34, 6.92), (.07, .05, .06), mat('#143a2a', .6))
    rohr([(-.72, -1.75, 6.5), (-.3, -2.18, 6.38), (0, -2.24, 6.42), (.3, -2.18, 6.38), (.72, -1.75, 6.5)], .035, mat('#17402f', .7), n=8)
    for s in (-1, 1): rohr([(s * .42, -2.1, 6.42), (s * .42, -2.16, 6.15)], [.09, .01], mat('#fbf4e2', .25), n=10, glatt=2)

def Ork():
    h = mat('#5f8a3a', .5, farbe2='#7aa650', skala=2, bump=.7, bskala=10, sss=.12, glanz=.12); le = mat('#5b3b22', .6, farbe2='#7a5330', skala=4, bump=.5, bskala=14); ei = mat('#8b9296', .35, .9, farbe2='#6c7377', skala=4, bump=.3, bskala=8); du = mat('#2b1f16', .8, bump=.5); za = mat('#f3e8cc', .3, glanz=.5); go = mat('#c79a3f', .3, 1)
    k = lambda *a, **q: kugel(*a, h, **q)
    # Körper
    verschmelzen([kugel((0, 0, 2.7), (1.75, 1.2, 1.5), le), kugel((0, .05, 3.9), (1.95, 1.15, 1.0), le), kugel((0, 0, 1.6), (1.5, 1.1, .8), le)], le, .08, 4)
    for s in (-1, 1): rohr([(s * .8, 0, 1.7), (s * .9, -.05, .5)], [.68, .6], du); kasten((s * .92, -.3, .3), (1.15, 1.75, .6), du, .2); kugel((s * .92, -.95, .34), (.56, .5, .34), du)
    drehen([(1.6, 1.75), (1.68, 1.8), (1.68, 2.2), (1.6, 2.25)], du).scale = (1.02, .78, 1); kasten((0, -1.32, 2.0), (.75, .15, .62), go, .06); kasten((0, -1.4, 2.0), (.42, .1, .3), du, .02)
    for s in (-1, 1): rohr([(s * 1.4, -.65, 4.4), (s * .4, -1.27, 3.1), (-s * .3, -1.2, 2.3)], .13, du, n=10)
    # Arme, Schulterplatten
    arm = [k((-1.95, 0, 4.0), .72), rohr([(-1.95, 0, 4.0), (-2.6, -.2, 2.9), (-2.3, -.9, 2.0)], [.62, .55, .42], h), k((-2.25, -1.05, 1.85), .5), k((1.95, 0, 4.0), .72), rohr([(1.95, 0, 4.0), (2.65, -.4, 3.2), (2.5, -1.2, 3.3)], [.62, .55, .42], h), k((2.5, -1.3, 3.35), .52)]
    for z in range(4): arm.append(kugel((2.42, -1.68, 3.05 + z * .2), (.42, .2, .13), h)); arm.append(kugel((-2.45 + z * .16, -1.45, 1.6), (.1, .2, .24), h))
    verschmelzen(arm, h, .055, 3)
    for s in (-1, 1):
        kugel((s * 2.0, 0, 4.5), (.98, .95, .6), ei, (0, s * 22, 0)); kugel((s * 2.1, 0, 4.25), (1.02, 1.0, .35), ei, (0, s * 22, 0))
        for a in (-1, 0, 1): rohr([(s * (2.15 + .1 * abs(a)), -.35 + a * .45, 4.95), (s * 2.5, -.5 + a * .6, 5.6)], [.17, .01], za, n=12, glatt=2)
        rohr([(s * 2.5, -.35 - (.55 if s > 0 else .15), 2.72 + (.45 if s > 0 else 0)), (s * 2.42, -.55 - (.5 if s > 0 else .2), 2.35 + (.88 if s > 0 else 0))], .57, du, n=24, glatt=3)
    # Kopf
    kopf = [k((0, -.1, 6.6), (1.55, 1.4, 1.5)), k((0, -.55, 5.75), (1.4, 1.15, .8)), k((0, -1.15, 5.5), (.95, .5, .42)), k((0, -1.35, 7.0), (1.15, .35, .26)), k((-.8, -1.0, 6.2), (.5, .5, .4)), k((.8, -1.0, 6.2), (.5, .5, .4)), k((0, -1.6, 6.4), (.42, .4, .32)), k((-.32, -1.5, 6.3), .24), k((.32, -1.5, 6.3), .24), k((0, -1.35, 6.75), (.22, .3, .4))]
    for s in (-1, 1): kopf.append(rohr([(s * 1.35, 0, 6.6), (s * 2.1, .1, 6.95), (s * 2.85, .2, 7.5)], [.42, .34, .03], h))
    verschmelzen(kopf, h, .05, 3)
    for s in (-1, 1):
        auge((s * .56, -1.28, 6.72), .24, '#d98a1c', (s * .08, -1, 0)); rohr([(s * .52, -1.55, 5.62), (s * .62, -1.78, 5.95), (s * .55, -1.75, 6.35)], [.17, .13, .01], za, n=14); kugel((s * .17, -1.93, 6.32), (.08, .06, .06), mat('#2c4219', .8))
        rohr([(s * .18, -1.63, 6.93), (s * .6, -1.62, 7.03), (s * 1.0, -1.35, 7.22)], [.09, .12, .05], mat('#23301a', .8), n=10)
    rohr([(-.85, -1.4, 5.7), (-.4, -1.68, 5.63), (0, -1.72, 5.66), (.4, -1.68, 5.63), (.85, -1.4, 5.7)], .045, mat('#1f2d14', .8), n=8)
    # Helm mit Hörnern
    v = drehen([(1.72, 7.1), (1.7, 7.35), (1.55, 7.9), (1.15, 8.35), (.6, 8.62), (0, 8.7)], ei); v.scale = (1, .95, 1); v.location = (0, -.05, 0)
    v = drehen([(1.7, 7.05), (1.84, 7.05), (1.84, 7.4), (1.7, 7.42)], du); v.scale = (1, .95, 1); v.location = (0, -.05, 0)
    kasten((0, -1.62, 7.75), (.3, .2, 1.2), ei, .06, (-24, 0, 0))
    for i in range(9): a = pi + pi * i / 8; kugel((1.84 * cos(a), -.05 + 1.76 * sin(a), 7.23), .085, go)
    for s in (-1, 1): rohr([(s * 1.45, 0, 7.7), (s * 2.1, -.1, 8.0), (s * 2.55, -.2, 8.8), (s * 2.35, -.25, 9.7)], [.42, .36, .22, .02], za);
    # Axt
    hz = mat('#5c3c22', .55, farbe2='#7d5533', skala=4, streck=(3, 3, .3)); rohr([(2.55, -1.45, .1), (2.55, -1.45, 6.9)], .14, hz, n=16)
    for s in (-1, 1):
        u = [(0, .32), (.35, .42), (.95, 1.0), (1.1, .5), (1.13, 0), (1.1, -.5), (.95, -1.0), (.35, -.42), (0, -.32)]; bm = bmesh.new(); vs = [bm.verts.new((2.55 + s * a * .92, -1.45, 6.2 + b)) for a, b in u]; bm.faces.new(vs); me = bpy.data.meshes.new('a'); bm.to_mesh(me); o = bpy.data.objects.new('a', me); COL.objects.link(o); me.materials.append(ei)
        q = o.modifiers.new('s', 'SOLIDIFY'); q.thickness = .16; q.offset = 0; q = o.modifiers.new('b', 'BEVEL'); q.width = .06; q.segments = 2

# ---------- Stücke zu bestimmten Buchreihen (eigene Entwürfe) ----------
def Golddrache():
    """Drachenbaby mit goldenen Schuppen und Federschwanz."""
    h = mat('#c98a1e', .3, .55, farbe2='#f3c552', skala=2, bump=.9, bskala=13, glanz=.4); ba = mat('#f6dfa0', .4, .25, farbe2='#e8c574', skala=3, bump=.2); horn = mat('#fff0cf', .3, farbe2='#d9b777', skala=4, glanz=.5)
    unk = lambda *a, **k: kugel(*a, h, **k)
    t = [unk((0, .2, 1.9), (1.45, 1.35, 1.7)), unk((0, .05, 3.3), (.95, .9, 1.0)), unk((0, -.2, 5.3), (1.75, 1.55, 1.5)), unk((0, -1.45, 4.85), (.95, .8, .62)), unk((-.95, -.75, 5.0), (.7, .7, .6)), unk((.95, -.75, 5.0), (.7, .7, .6)), unk((-.36, -2.05, 5.05), .2), unk((.36, -2.05, 5.05), .2)]
    for q in (-1, 1):
        t += [unk((q * 1.25, 0, 1.1), (.75, 1.05, 1.0)), unk((q * 1.25, -1.05, .38), (.55, .8, .36)), rohr([(q * .8, -.5, 3.1), (q * 1.05, -1.1, 2.4), (q * .6, -1.5, 2.1)], [.38, .3, .24], h), unk((q * .55, -1.55, 2.05), .28), rohr([(q * 1.45, 0, 5.6), (q * 2.2, .15, 5.95), (q * 2.7, .25, 6.6)], [.42, .3, .04], h)]
        for k in (-.26, 0, .26): kugel((q * 1.25 + k, -1.78, .24), (.12, .2, .14), horn)
        rohr([(q * .75, .1, 6.45), (q * 1.0, .4, 7.0), (q * 1.0, .5, 7.55)], [.26, .19, .03], horn)
    t.append(rohr([(.5, 1.0, .9), (1.9, 1.0, .5), (2.65, -.2, .45), (2.3, -1.6, .42), (1.6, -2.2, .5)], [.85, .55, .38, .26, .16], h)); verschmelzen(t, h, .055, 5)
    for k in range(6): kugel((0, .12, .95 + k * .42), (1.02 - .055 * k, 1.5 - .1 * max(0, k - 2) ** 1.5 - .06 * max(0, 1 - k), .26), ba)
    for k in range(5): kugel((0, .25 + .35 * k, 6.75 - k * .5), (.09, .28, .32), mat('#fff0c0', .4, .3), (30, 0, 0))
    # Federn am Schwanzende
    fe = [mat('#ffe39a', .5, .2, farbe2='#f2bd45', skala=3, durch=.25), mat('#fff1c9', .5, .1, farbe2='#f7d27a', skala=3, durch=.25)]
    for i in range(13): blatt((1.62, -2.2, .5), 180 + (i - 6) * 17, 1.75 - .09 * abs(i - 6), .5, 35 + (i % 3) * 16, 45, fe[i % 2], n=12)
    fl = mat('#f0b437', .4, .25, farbe2='#ffd97a', skala=2, durch=.4, bump=.3, bskala=8)
    for q in (-1, 1):
        hand = Vector((q * 1.9, 1.1, 5.0)); w = Vector((q * .7, .8, 3.4)); sp = [Vector((q * x, y, z)) for x, y, z in ((2.2, 1.1, 6.0), (3.1, .9, 5.3), (3.2, .8, 4.2), (2.6, .7, 3.3), (1.5, .7, 2.8))]
        rohr([w, (q * 1.3, 1.1, 4.3), hand, sp[0]], [.2, .16, .13, .03], h)
        for a in sp[1:]: rohr([hand, hand.lerp(a, .5) + Vector((q * .08, -.1, .15)), a], [.09, .07, .02], h, n=12)
        v, f = [], []; N = 10
        for a, b in zip(sp, sp[1:]):
            g = len(v)
            for i in range(N + 1):
                u = i / N; r = a.lerp(b, u).lerp(hand, .2 * sin(pi * u))
                for j in range(N + 1): c = hand.lerp(r, j / N); c.y += .12 * sin(pi * u) * j / N; c.z += .13 * sin(pi * j / N); v.append(c)
            for i in range(N):
                for j in range(N): z = g + i * (N + 1) + j; f.append((z, z + 1, z + N + 2, z + N + 1))
        g = len(v); v += [w, hand, sp[-1], w + Vector((q * .2, 0, -.7))]; f.append((g, g + 1, g + 2, g + 3)); netz(v, f, fl)
        # große Kinderaugen
        o = Vector((q * .82, -1.32, 5.62)); kugel(o, .5, mat('#7a4a12', .1, glanz=1)); b = Vector((q * .3, -1, .05)).normalized(); kugel(o + b * .13, .42, mat('#ffb21f', .15, leucht=.25, glanz=1)); kugel(o + b * .4, (.21, .16, .27), mat('#0b0906', .08, glanz=1)); kugel(o + b * .55 + Vector((-.12, 0, .15)), .075, mat('#ffffff', .1, leucht=2))
        kugel((q * .88, -1.2, 5.86), (.56, .5, .27), h, (22, q * 10, 0)); kugel((q * .32, -2.22, 5.1), (.06, .05, .05), mat('#5a3a0c', .6))
    rohr([(-.7, -1.95, 4.75), (-.3, -2.2, 4.62), (0, -2.24, 4.66), (.3, -2.2, 4.62), (.7, -1.95, 4.75)], .035, mat('#6b430e', .7), n=8)

def fell(o, laenge, zahl, m, fall=-.012):
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me; bpy.context.view_layer.update()   # Haare brauchen das fertige Netz
    o.data.materials.clear(); o.data.materials.append(m); p = o.modifiers.new('fell', 'PARTICLE_SYSTEM').particle_system.settings
    p.type = 'HAIR'; p.count = zahl; p.hair_length = laenge; p.child_type = 'INTERPOLATED'; p.rendered_child_count = 14; p.roughness_2 = .05; p.clump_factor = .35; p.root_radius = 1; p.tip_radius = .15; p.radius_scale = .014; p.brownian_factor = .02
    p.normal_factor = laenge * .16; p.object_align_factor = (0, 0, fall); p.child_length = 1; return o

def Katze():
    """Langhaarige Schildpatt-Perserkatze mit runder Brille, Diadem und Anhänger."""
    fe = mat('#2a201f', .5, farbe2='#b5662f', skala=.6); hell = mat('#fff0d6', .55, farbe2='#e3ad6c', skala=.8); rosa = mat('#d98088', .45); si = mat('#e6e8ee', .14, 1)
    # Körper, Schwanz und Hinterkopf dunkel
    t = [kugel((0, .5, 2.5), (2.0, 1.7, 2.0), fe), kugel((0, 0, 3.9), (1.6, 1.3, 1.3), fe), kugel((0, -.2, 6.05), (1.75, 1.3, 1.35), fe)]
    for q in (-1, 1): t += [kugel((q * 1.4, -.1, 1.5), (.95, 1.3, 1.1), fe)]
    for q in (-1, 1): fell(verschmelzen([rohr([(q * 1.05, -.45, 6.7), (q * 1.42, -.5, 7.5), (q * 1.68, -.5, 8.15)], [.72, .5, .1], fe)], fe, .07, 3), .28, 1500, fe, 0)
    fell(verschmelzen(t, fe, .09, 4), .95, 12000, fe, -.13)
    fell(verschmelzen([rohr([(1.3, 1.3, 1.5), (2.6, 1.3, 1.8), (3.1, 1.2, 2.9), (2.75, 1.1, 4.6), (3.15, 1.0, 5.6)], [.45, .6, .75, .75, .3], fe)], fe, .09, 4), 1.25, 6000, fe, -.12)
    # Pfoten, Halskrause und Gesicht hell
    for q in (-1, 1): fell(verschmelzen([rohr([(q * .68, -1.0, 3.3), (q * .7, -1.5, 1.7), (q * .68, -1.6, .5)], [.55, .48, .45], hell), kugel((q * .68, -1.85, .42), (.55, .65, .42), hell)], hell, .08, 3), .32, 3000, hell, -.04)
    fell(verschmelzen([kugel((0, -.75, 4.2), (1.45, .75, .95), hell), kugel((0, -.95, 4.85), (.9, .7, .5), hell), kugel((0, -1.0, 3.3), (.85, .55, .85), hell)], hell, .1, 3), 1.35, 5000, hell, -.24)
    fell(verschmelzen([kugel((q * 1.2, -.7, 5.55), (.75, .7, .8), hell) for q in (-1, 1)], hell, .09, 3), .75, 5000, hell, -.11)
    fell(verschmelzen([kugel((0, -.85, 6.0), (1.2, .85, 1.0), hell)], hell, .09, 3), .2, 4000, hell, -.01)
    fell(verschmelzen([kugel((q * .3, -1.62, 5.5), (.45, .42, .33), hell) for q in (-1, 1)] + [kugel((0, -1.55, 5.25), (.3, .35, .2), hell)], hell, .06, 3), .12, 2500, hell, 0)
    kugel((0, -2.06, 5.8), (.2, .13, .14), rosa); rohr([(-.42, -2.08, 5.38), (-.17, -2.16, 5.3), (0, -2.14, 5.48), (.17, -2.16, 5.3), (.42, -2.08, 5.38)], .035, mat('#4a2420', .8), n=6)
    for q in (-1, 1):
        kugel((q * 1.45, -1.05, 7.4), (.24, .1, .42), rosa, (0, q * 20, 0))
        for k in (-1, 0, 1): rohr([(q * .5, -1.95, 5.5 + k * .07), (q * 1.4, -2.2, 5.55 + k * .2), (q * 2.3, -2.0, 5.4 + k * .32)], [.016, .012, .004], mat('#fffaf0', .4), n=5)
        # runde verspiegelte Brille
        o = Vector((q * .72, -1.86, 6.25)); kugel(o, (.6, .1, .6), mat('#7a4fa0', .06, .85, farbe2='#f0a24e', skala=.9, glanz=1)); bpy.ops.mesh.primitive_torus_add(major_radius=.61, minor_radius=.065, major_segments=64, location=o, rotation=(pi / 2, 0, 0)); bpy.context.object.data.materials.append(si)
        rohr([(q * 1.32, -1.86, 6.3), (q * 1.75, -1.2, 6.35)], .05, si, n=8, glatt=2)
    rohr([(-.14, -1.9, 6.35), (0, -1.96, 6.43), (.14, -1.9, 6.35)], .055, si, n=8)
    # Flügelanhänger; ein Halsband sähe klein wie ein Mund aus
    for q in (-1, 1): kugel((q * .33, -2.5, 4.2), (.36, .05, .2), si, (0, q * -28, 0)); kugel((q * .22, -2.5, 3.96), (.22, .05, .13), si, (0, q * 25, 0))
    kugel((0, -2.54, 4.12), (.11, .09, .2), mat('#d63a8a', .05, glanz=1, leucht=.3))
    # zierliches Diadem zwischen den Ohren
    st = mat('#ffd9ec', .03, glanz=1, leucht=.5); p = []
    for i in range(9):
        a = pi + pi * (i + 1) / 10; g = .3 + .55 * (1 - abs(i - 4) / 4) ** 1.3; x, y = .82 * cos(a), -.55 + .7 * sin(a); p.append((x, y, 7.35)); rohr([(x, y, 7.35), (x, y - .03, 7.35 + g)], [.045, .025], si, n=8); kugel((x, y - .03, 7.4 + g), .085 if i != 4 else .15, st)
        if i: a0 = p[-2]; rohr([a0, ((x + a0[0]) / 2, (y + a0[1]) / 2 - .02, 7.7), p[-1]], .028, si, n=6)
    rohr(p, .06, si, n=10)

def Eule():
    """Schneeeule mit Brief auf zwei alten Büchern."""
    seite = mat('#e7d9b5', .9, farbe2='#cdbb8e', skala=30, streck=(.2, .2, 3)); go = mat('#c79a3f', .3, 1)
    for z, g, w, c in ((.45, (6.0, 4.2, .9), 3, '#5a2130'), (1.3, (5.2, 3.8, .8), -7, '#24405a')):
        kasten((0, 0, z), (g[0] - .25, g[1] - .2, g[2] - .16), seite, .03, (0, 0, w)); m = mat(c, .5, farbe2=c, bump=.4, bskala=25, glanz=.2)
        for q in (-1, 1): kasten((0, 0, z + q * (g[2] / 2 - .06)), (g[0], g[1], .12), m, .05, (0, 0, w))
        r = radians(w); kasten((sin(r) * g[1] / 2, -cos(r) * g[1] / 2, z), (g[0], .14, g[2]), m, .05, (0, 0, w))
        for x in (-.38, .38): kasten((x * g[0] * cos(r) + sin(r) * (g[1] / 2 + .05), x * g[0] * sin(r) - cos(r) * (g[1] / 2 + .05), z), (.1, .08, g[2] + .02), go, .02, (0, 0, w))
    ws = [mat('#f4f1ea', .75, durch=.1), mat('#e6e1d6', .75, durch=.1), mat('#8b8378', .8, farbe2='#c9c2b5', skala=6)]; B = 1.72
    kugel((0, .1, 4.4), (1.75, 1.45, 2.6), ws[0]); kugel((0, -.1, 7.3), (1.55, 1.4, 1.35), ws[0])
    def feder(p, nrm, l, b, m):
        nrm = Vector(nrm).normalized(); ab = Vector((0, 0, -1)); ab = (ab - nrm * ab.dot(nrm)).normalized(); q = nrm.cross(ab); v, f = [], []
        for i in range(6):
            t = i / 5; w = b * (sin(pi * (t * .8 + .15)) ** .6)
            for j in (-1, -.5, 0, .5, 1): v.append(Vector(p) + ab * l * t + q * j * w / 2 + nrm * (.05 + .16 * t - .05 * abs(j)))
        for i in range(5):
            for j in range(4): f.append((i * 5 + j, i * 5 + j + 1, i * 5 + j + 6, i * 5 + j + 5))
        netz(v, f, m)
    for i in range(24):
        z = 2.25 + i * .2; q = (z - 4.4) / 2.6; r = max(0, 1 - q * q) ** .5
        for j in range(22):
            a = 2 * pi * (j + i % 2 / 2) / 22
            if sin(a) > .5: continue
            seitlich = abs(cos(a)) > .72; m = ws[2] if (seitlich and random.random() < .45) or random.random() < .06 else random.choice(ws[:2])
            feder((1.75 * r * cos(a), .1 + 1.45 * r * sin(a), z), (cos(a), sin(a), q * .5), .7 if seitlich else .52, .5, m)
    for i in range(15):
        z = 6.3 + i * .155; q = (z - 7.3) / 1.35; r = max(0, 1 - q * q) ** .5
        for j in range(24):
            a = 2 * pi * (j + i % 2 / 2) / 24
            if sin(a) > .5: continue
            feder((1.55 * r * cos(a), -.1 + 1.4 * r * sin(a), z), (cos(a), sin(a), q), .36, .36, ws[2] if random.random() < .08 and z > 7.8 else random.choice(ws[:2]))
    for q in (-1, 1):
        for k in range(26): a = 2 * pi * k / 26; blatt((q * .62 + .5 * cos(a), -1.44, 7.35 + .5 * sin(a)), 0, .01, .01, 0, 0, ws[0], n=2)
        kugel((q * .6, -1.28, 7.4), (.72, .3, .74), ws[1]); o = Vector((q * .56, -1.42, 7.45)); kugel(o, .4, mat('#2a2320', .3)); kugel(o + Vector((0, -.07, 0)), .37, mat('#f7b718', .1, leucht=.2, glanz=1)); kugel(o + Vector((q * -.02, -.32, 0)), (.19, .13, .19), mat('#070707', .05, glanz=1)); kugel(o + Vector((-.1, -.42, .12)), .055, mat('#ffffff', .1, leucht=2))
        for k in (-.25, 0, .25): rohr([(q * .7 + k, -.9, 1.95), (q * .7 + k * 1.3, -1.45, 1.85), (q * .7 + k * 1.3, -1.65, 1.72)], [.13, .11, .02], mat('#3a332c', .5), n=10)
    rohr([(0, -1.5, 7.25), (0, -1.86, 7.05), (0, -1.82, 6.72)], [.2, .15, .02], mat('#2a2724', .3, glanz=.6), n=14)
    # Brief mit Siegel im Schnabel
    pa = mat('#efe0b8', .85, farbe2='#dcc794', skala=4); kasten((0, -2.0, 6.2), (1.9, .05, 1.2), pa, .015, (6, 5, 0)); li = mat('#a8905c', .9)
    for q in (-1, 1): rohr([(q * .92, -2.05, 6.78 - q * .08), (0, -2.03, 6.16)], .014, li, n=6)
    kugel((0, -2.03, 6.12), (.2, .06, .2), mat('#a01d22', .35, glanz=.6))

def Ring():
    """Goldener Ring auf einem Felsen, mit Glut innen."""
    fels = mat('#3b3a3d', .85, farbe2='#5d5a58', skala=2.5, bump=1, bskala=7); t = [kugel((0, .2, .9), (2.7, 1.8, 1.2), fels), kugel((-1.4, -.2, .7), (1.5, 1.3, 1.0), fels), kugel((1.3, -.3, .6), (1.6, 1.3, .9), fels), kugel((0, 0, 2.0), (1.5, 1.2, .8), fels)]
    verschmelzen(t, fels, .1, 1, haut=.35, hskala=1.1)
    for a in ((-1.2, -1.45, 1.0, .3, -1.6, .8, 1.5, -1.5, 1.05), (-.2, -1.35, 1.9, .2, -1.6, 1.3, -.1, -1.75, .6)): rohr([a[0:3], a[3:6], a[6:9]], .05, mat('#ff6a1a', .5, leucht=6), n=8)
    go = mat('#e9ac35', .12, 1); R, z = 2.55, 5.25
    p = [(R - .22, -.62), (R - .3, -.4), (R - .3, .4), (R - .22, .62), (R + .02, .74), (R + .2, .55), (R + .28, .2), (R + .28, -.2), (R + .2, -.55), (R + .02, -.74), (R - .22, -.62)]; o = drehen(p, go, 160)
    glut = [drehen([(R + .283, y - .05), (R + .3, y), (R + .283, y + .05)], mat('#ffb340', .4, leucht=0), 160) for y in ()]
    # feine glühende Schriftzeichen als kurze Bögen, keine echten Buchstaben
    gl = mat('#ff8a2a', .5, leucht=9)
    zeichen = []
    for i in range(58):
        a = 2 * pi * i / 58; h = random.choice((.14, .2, .26)); d = random.uniform(-.03, .03); q = [((R + .29) * cos(a + b), (R + .29) * sin(a + b), c) for b, c in ((0, -h), (.02 + d, 0), (-.012, h))]; zeichen.append(rohr(q, .021, gl, n=6, glatt=4))
        if i % 3: zeichen.append(rohr([((R + .29) * cos(a + b), (R + .29) * sin(a + b), c + .1) for b, c in ((0, 0), (.035, .07), (.06, 0))], .018, gl, n=6, glatt=4))
    for x in [o] + zeichen: x.rotation_euler = (radians(68), 0, radians(24)); x.location = (0, 0, z)
    punkt((0, -.6, 2.6), 60, '#ff7a2a', .4)

def schwert(fuss, spitze, breite, m, gr, go, dreh=0):
    a, b = Vector(fuss), Vector(spitze); d = (b - a); L = d.length; bm = bmesh.new(); q = breite / 2
    pr = [(-q, 0), (0, .06), (q, 0), (0, -.06)]; ring = [[bm.verts.new((x, y, z)) for x, y in pr] for z in (0, L * .86)]; sp = bm.verts.new((0, 0, L))
    for i in range(4): bm.faces.new((ring[0][i], ring[0][(i + 1) % 4], ring[1][(i + 1) % 4], ring[1][i])); bm.faces.new((ring[1][i], ring[1][(i + 1) % 4], sp))
    me = bpy.data.meshes.new('s'); bm.to_mesh(me); me.materials.append(m); o = bpy.data.objects.new('s', me); COL.objects.link(o); M = d.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Rotation(radians(dreh), 4, 'Z'); M.translation = a; o.matrix_world = M
    if gr:
        for g, z, mm in (((breite * 4, .14, .14), 0, go), ((.13, .13, .8), -.45, gr), ((.24, .24, .2), -.9, go)): k = kasten((0, 0, 0), g, mm, .03); N = M.copy(); N.translation = M @ Vector((0, 0, z)); k.matrix_world = N

def Thron():
    """Thron aus Schwertern."""
    st = [mat(a, .32, .95, farbe2=b, skala=5, bump=.25, bskala=12) for a, b in (('#7d8386', '#4d5255'), ('#5d6366', '#34383a'), ('#9aa0a2', '#6b7072'))]; gr = mat('#2a1e17', .7); go = mat('#8a6d3a', .4, .9); R = random.uniform
    kasten((0, .6, .2), (6.2, 4.6, .4), mat('#4a4744', .85, farbe2='#64605b', skala=3, bump=.7), .06); kasten((0, .5, .6), (5.4, 4.0, .45), mat('#4a4744', .85, farbe2='#64605b', skala=3, bump=.7), .06)
    kasten((0, .6, 1.8), (3.0, 2.6, 2.0), st[1], .1); kasten((0, .4, 2.9), (3.1, 2.9, .25), mat('#3a2320', .7, bump=.4), .1); kasten((0, 1.9, 4.6), (2.9, .5, 4.2), st[1], .1)
    for i in range(34):   # Fächer hinter der Lehne
        w = radians(-52 + 104 * i / 33); l = R(5.0, 6.9) * (1 - .28 * abs(sin(w))); y = 2.2 + R(-.25, .35); schwert((sin(w) * 1.1, y, 3.4 + .4 * cos(w)), (sin(w) * (1.1 + l), y + .1, 3.4 + cos(w) * l), R(.26, .4), st[i % 3], None, None, R(-25, 25))
    for i in range(13): x = -1.3 + 2.6 * i / 12; schwert((x, 1.55, R(6.6, 7.6) - abs(x) * .4), (x + R(-.12, .12), 1.6, 3.0), .27, st[i % 3], gr if i % 2 == 0 else None, go)
    for q in (-1, 1):
        kasten((q * 1.75, .5, 2.6), (.55, 2.8, 3.0), st[1], .08)
        for i in range(9): y = -.85 + 2.7 * i / 8; schwert((q * (1.85 + R(0, .2)), y, .8), (q * (2.05 + R(0, .55)), y - .1, R(4.2, 5.0)), .27, st[i % 3], None, None, R(40, 130))
        for i in range(5): schwert((q * (1.55 + i * .13), .9, 4.15 + R(-.1, .1)), (q * (1.6 + i * .12), -1.6 - R(0, .3), 4.0 + R(-.2, .2)), .22, st[i % 3], gr if i == 2 else None, go, R(0, 90))
    for i in range(12): x = -1.35 + 2.7 * i / 11; schwert((x, -.86, 2.75), (x + R(-.15, .15), -1.15 - R(0, .2), .85), .26, st[i % 3], None, None)

def Bogen():
    """Bogen, Köcher und Pfeile."""
    hz = mat('#5e3a20', .4, farbe2='#8a5a34', skala=3, streck=(3, 3, .4), glanz=.4); le = mat('#6b4226', .55, farbe2='#8a5a36', skala=4, bump=.5, bskala=16); nd = mat('#2b1c12', .7); go = mat('#c79a3f', .3, 1); se = mat('#efe6cf', .6)
    p = [(-1.0, -.6, .15), (-1.25, -.6, .5), (-2.0, -.55, 1.7), (-2.75, -.5, 3.6), (-2.55, -.45, 5.35), (-2.75, -.4, 7.1), (-2.0, -.35, 9.0), (-1.25, -.3, 10.2), (-1.0, -.3, 10.6)]; rohr(p, [.07, .1, .17, .21, .24, .21, .17, .1, .07], hz, n=16)
    rohr([(-1.08, -.62, .3), (-1.08, -.32, 10.45)], .025, se, n=6, glatt=2); rohr([(-2.68, -.5, 4.7), (-2.55, -.46, 5.35), (-2.66, -.43, 6.0)], .3, nd, n=20)
    for z in (4.62, 6.08): kugel((-2.68, -.47, z), (.33, .33, .08), go)
    kw = Matrix.Rotation(radians(9), 4, 'Y'); teile = []
    teile.append(drehen([(0, 0), (.95, 0), (1.05, .1), (1.2, 3.0), (1.35, 6.0), (1.35, 6.0), (1.2, 6.0), (1.15, 5.6), (0, 5.5)], le))
    for z, r in ((.35, 1.09), (3.0, 1.22), (5.6, 1.36)): teile.append(drehen([(r - .02, z - .2), (r + .05, z - .17), (r + .05, z + .17), (r - .02, z + .2)], nd))
    for i in range(24): a = pi + pi * i / 23; teile.append(kugel((1.42 * cos(a), 1.42 * sin(a), 5.6), .055, go, seg=12))
    fe = [mat('#c2402f', .8, durch=.3), mat('#f0e6d0', .8, durch=.3)]
    for i, (x, y) in enumerate(((-.7, -.5), (0, -.75), (.7, -.45), (-.4, .1), (.4, .15), (0, .6))):
        o = (x * .7, y * .7, 5); u = Vector((x * 1.25, y * 1.1, 9.4 + (i * 37 % 10) * .07)); teile.append(rohr([o, u], .05, hz, n=8, glatt=2)); d = (u - Vector(o)).normalized()
        for k in range(3):
            a = radians(20 + 120 * k); q = Vector((cos(a), sin(a), 0)); b = u - d * .1; v = [b, b + q * .3 - d * .25, b + q * .36 - d * 1.2, b - d * 1.55]; teile.append(netz(v, [(0, 1, 2, 3)], fe[k == 0], False))
    for t in teile: t.matrix_world = Matrix.Translation((.95, .6, .05)) @ kw

def Rose():
    """Rose unter einer Glasglocke."""
    hz = mat('#4a2c1a', .35, farbe2='#6e4527', skala=3, streck=(1, 1, .4), glanz=.6); drehen([(0, 0), (2.7, 0), (2.8, .1), (2.8, .35), (2.6, .5), (2.6, .5), (2.5, .75), (2.45, .85), (0, .85)], hz); go = mat('#c79a3f', .25, 1); drehen([(2.42, .84), (2.5, .88), (2.42, .95)], go)
    gr = mat('#2f5a30', .5, farbe2='#4a7a3c', skala=3); rohr([(0, 0, .8), (.12, 0, 2.6), (-.1, 0, 4.6), (0, 0, 6.0)], [.11, .1, .09, .13], gr, n=12)
    for z, a, l in ((2.4, 200, 1.7), (3.2, -20, 1.8), (4.2, 165, 1.4)): blatt((0, 0, z), a, l, .85, 45, 45, gr)
    for z, q in ((1.8, 1), (2.9, -1), (3.8, 1)): rohr([(q * .1, -.02, z), (q * .32, -.05, z + .08)], [.06, .005], gr, n=8, glatt=2)
    ro = [mat('#a50f1e', .5, farbe2='#c8202c', skala=2, durch=.22), mat('#8a0a18', .5, farbe2='#b01624', skala=2, durch=.22)]; c = Vector((0, 0, 5.8))
    for i in range(26):   # Blütenblätter als gewölbte Schalen, innen steil, außen offen
        q = i / 25; a = i * 2.39996; r0 = .12 + 1.0 * q; hoch = 1.45 - .35 * q; oeff = radians(4 + 52 * q ** 1.5); br = .85 + .75 * q; v, f = [], []; N = 10
        for y in range(N + 1):
            t = y / N
            for x in range(N + 1):
                s2 = (x / N * 2 - 1); w = a + s2 * br / (r0 + .55) * .62 * sin(pi * (.18 + .62 * t)); rr = r0 * (.35 + .65 * t ** .6) + hoch * t * sin(oeff) + .22 * q * max(0, t - .72) * 3 + .05 * sin(7 * w) * t
                v.append(c + Vector((rr * cos(w), rr * sin(w), hoch * t * cos(oeff) - .3 * q * max(0, t - .75) * 2 - .16 * s2 * s2 * t)))
        for y in range(N):
            for x in range(N): z = y * (N + 1) + x; f.append((z, z + 1, z + N + 2, z + N + 1))
        netz(v, f, ro[i % 2])
    for i in range(5): blatt((0, 0, 5.85), i * 72 + 20, 1.1, .4, 75, 50, gr)
    for x, y, d in ((1.3, -1.0, 30), (-1.2, -1.2, 110), (.3, -1.7, 250)): blatt((x, y, .9), d, .8, .65, 84, 12, ro[0], n=8)
    gl = bpy.data.materials.new('g'); gl.use_nodes = True; n, l = gl.node_tree.nodes, gl.node_tree.links; g = n.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = .04; tr = n.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (.96, .99, .98, 1); lw = n.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .22; mx = n.new('ShaderNodeMixShader'); l.new(lw.outputs['Facing'], mx.inputs[0]); l.new(tr.outputs[0], mx.inputs[1]); l.new(g.outputs[0], mx.inputs[2]); l.new(mx.outputs[0], n['Material Output'].inputs[0])
    w = weich([(2.38, 0, .86), (2.38, 0, 3), (2.38, 0, 6.6), (2.15, 0, 8.3), (1.4, 0, 9.55), (.5, 0, 10.0), (0.01, 0, 10.05)], 10); drehen([(max(0, q.x), q.z) for q in w], gl); kugel((0, 0, 10.3), .28, go); punkt((0, -.8, 8.6), 40, '#ffd9c0', .4)

def Apfel():
    """Roter Apfel."""
    m = mat('#8e0f16', .22, farbe2='#c4222a', skala=1.6, glanz=1, streck=(2.5, 2.5, .5)); w = weich([(.02, 0, .55), (.6, 0, .25), (1.3, 0, .1), (2.2, 0, 1.1), (2.75, 0, 2.9), (2.55, 0, 4.5), (1.6, 0, 5.35), (.75, 0, 5.2), (.25, 0, 4.7), (.02, 0, 4.5)], 10); o = drehen([(max(0, q.x), q.z) for q in w], m, 128)
    for v in o.data.vertices: a = math.atan2(v.co.y, v.co.x); k = 1 + .035 * cos(5 * a) * (1 - v.co.z / 6); v.co.x *= k; v.co.y *= k
    rohr([(0, 0, 4.5), (.08, 0, 5.4), (.35, 0, 6.3)], [.12, .09, .13], mat('#4a3020', .8, bump=.5), n=12); blatt((.12, 0, 5.6), 15, 2.0, 1.05, 52, 40, mat('#3b7034', .4, farbe2='#5e9445', skala=2, durch=.2, glanz=.3))

# ---------- Weitere Pflanzen ----------
def lappen(p, ab, nrm, g, m, form):
    """Flaches Blatt aus einem Umriss (Länge, halbe Breite), hängt in Richtung ab, leicht gewölbt."""
    nrm = Vector(nrm).normalized(); ab = Vector(ab); ab = (ab - nrm * ab.dot(nrm)).normalized(); q = nrm.cross(ab); v, f = [], []
    for y, b in form:
        for j in (-1, -.5, 0, .5, 1): v.append(Vector(p) + ab * y * g + q * j * b * g + nrm * g * (.16 * (1 - abs(j)) * -1 - .3 * y * y + .1))
        if len(v) > 5: k = len(v) - 10; f += [(k + j, k + j + 1, k + j + 6, k + j + 5) for j in range(4)]
    return netz(v, f, m)
EFEU = ((-.12, .3), (0, .52), (.12, .62), (.24, .36), (.36, .44), (.5, .5), (.62, .26), (.85, .14), (1.1, .01))
HERZ = ((-.12, .28), (0, .46), (.2, .52), (.45, .42), (.7, .24), (.9, .09), (1.05, .01))
def ranken(zahl, start, r, tief, form, gr, m, stiel, dicht=.42, vorn=2.5):
    """Triebe quellen aus dem Topf (Höhe start, Radius r) und hängen vorne bis tief herab."""
    for i in range(zahl):
        a = pi + pi * (i + .5) / zahl + random.uniform(-.1, .1); c, d = cos(a), sin(a); e = tief[i % len(tief)] + random.uniform(-.4, .4); x = c * (r + .75); y = min(-vorn if e < 0 else 9, d * (r + .8)); w = random.uniform(-.25, .25)
        o = rohr([(c * r * .3, d * r * .3, start - .2), (c * r * .8, d * r * .8, start + .55), (x, y, start - .35), (x + w, y - .15, (start + e) / 2), (x - w, y - .1, e)], [.06, .06, .05, .04, .02], stiel, n=6); w2 = weich([tuple(q) for q in [(c * r * .3, d * r * .3, start - .2), (c * r * .8, d * r * .8, start + .55), (x, y, start - .35), (x + w, y - .15, (start + e) / 2), (x - w, y - .1, e)]], 30); weg = 0; seite = 1
        for p0, p1 in zip(w2, w2[1:]):
            weg += (p1 - p0).length
            if weg > dicht:
                weg = 0; seite = -seite; g = gr * random.uniform(.7, 1.1) * (.65 + .35 * min(1, max(0, (p1.z - e) / 2)))
                lappen(p1, (seite * random.uniform(.5, 1.1), 0, -1), (c * .5 + seite * .25, -1, random.uniform(.15, .6)), g, random.choice(m), form)
def busch(z, r, zahl, form, gr, m):
    for i in range(zahl):
        a = random.uniform(0, 2 * pi); q = random.random() ** .6; h = (1 - q * q) ** .5
        lappen((r * q * cos(a), r * q * sin(a), z + 1.1 * h), (cos(a), sin(a) * .5, -.4), (cos(a) * q, sin(a) * q - .5, .35 + h), gr * random.uniform(.8, 1.15), random.choice(m), form)

def Efeu():
    topf(mat('#2f4f6b', .25, farbe2='#3f6a86', skala=2, glanz=.8), ERDE(), 1.3, 1.8, 2.7, .45)
    m = [mat(a, .4, farbe2=b, skala=2.2, durch=.18, glanz=.2) for a, b in (('#245a2c', '#4c8a45'), ('#2f6d35', '#7aa863'), ('#1f4d29', '#3b7a3e'))]; busch(2.7, 1.9, 70, EFEU, .95, m); ranken(8, 2.75, 1.75, (-3.4, 1.0, -4.4, 1.5, -1.6, 1.3, -4.7, -2.4), EFEU, .85, m, mat('#4a5a2c', .7))

def Perlen():
    topf(mat('#ece6da', .4, farbe2='#d8d0c0', skala=3, bump=.15, glanz=.4), ERDE(), 1.4, 1.85, 2.6, .4); m = [mat(a, .3, farbe2=b, skala=2, glanz=.5, sss=.1) for a, b in (('#5f9a4a', '#86bd68'), ('#4c873f', '#74ab58'))]; st = mat('#5f7a3a', .6)
    for i in range(120): a = random.uniform(0, 2 * pi); q = 1.75 * random.random() ** .5; kugel((q * cos(a), q * sin(a), 2.55 + .55 * (1 - (q / 1.8) ** 2) + random.uniform(0, .15)), random.uniform(.15, .22), random.choice(m), seg=14)
    for i in range(17):
        a = pi + pi * (i + .5) / 17 + random.uniform(-.06, .06); c, d = cos(a), sin(a); e = (-4.4, -1.4, .7, -3.2, -.2, -4.9, -2.3)[i % 7] + random.uniform(-.3, .3); x = c * 2.3; y = min(-2.5 if e < 0 else 9, d * 2.3)
        p = [(c * 1.3, d * 1.3, 2.7), (c * 1.95, d * 1.95, 2.9), (x, y, 2.3), (x + random.uniform(-.15, .15), y - .05, (2.3 + e) / 2), (x + random.uniform(-.15, .15), y, e)]; rohr(p, .025, st, n=5); weg = 0; w = weich(p, 40)
        for p0, p1 in zip(w, w[1:]):
            weg += (p1 - p0).length
            if weg > .27: weg = 0; kugel(p1 + Vector((random.uniform(-.13, .13), random.uniform(-.14, .02), 0)), random.uniform(.13, .19), random.choice(m), seg=14)

def Ampel():
    """Hängende Makramee-Ampel, oben am Brett befestigt."""
    sl = mat('#e9dcc0', .9, farbe2='#d2c19c', skala=12); go = mat('#c79a3f', .3, 1); z = 4.3
    drehen([(0, z), (.7, z), (1.35, z + .35), (1.75, z + 1.0), (1.85, z + 1.7), (1.8, z + 2.2), (1.9, z + 2.3), (1.75, z + 2.35), (1.65, z + 2.0)], mat('#c9704a', .6, farbe2='#dc8a62', skala=2.5, bump=.2, bskala=30)); drehen([(1.7, z + 2.05), (0, z + 2.15)], ERDE())
    bpy.ops.mesh.primitive_torus_add(major_radius=.28, minor_radius=.055, location=(0, 0, 11.45), rotation=(pi / 2, 0, 0)); bpy.context.object.data.materials.append(go); rohr([(0, 0, 12.6), (0, 0, 11.7)], .05, go, n=8, glatt=2)
    for i in range(4):
        a = pi / 4 + i * pi / 2 + .25; c, d = cos(a), sin(a); rohr([(0, 0, 11.2), (c * .5, d * .5, 9.8), (c * 1.95, d * 1.95, z + 2.4), (c * 1.9, d * 1.9, z + 1.1), (c * .9, d * .9, z - .05), (0, 0, z - .35)], .075, sl, n=8); kugel((c * .95, d * .95, 8.75), .15, sl)
        b = a + pi / 4; rohr([(c * 1.93, d * 1.93, z + 1.8), (1.75 * cos(b), 1.75 * sin(b), z + .8), (1.93 * cos(a + pi / 2), 1.93 * sin(a + pi / 2), z + 1.8)], .06, sl, n=8)
    kugel((0, 0, 11.1), (.17, .17, .24), sl); kugel((0, 0, z - .4), .24, sl)
    for i in range(34): a = i * 2.4; q = .2 * (i / 34) ** .5; rohr([(0, 0, z - .4), (q * cos(a), q * sin(a), z - 1.0), (q * 1.5 * cos(a), q * 1.5 * sin(a), z - 2.2 - .2 * (i % 3))], .025, sl, n=5)
    m = [mat(a, .4, farbe2=b, skala=2, durch=.25, glanz=.2) for a, b in (('#4f8f3e', '#8cc063'), ('#3a7836', '#6ba552'))]
    for i in range(26): blatt((.6 * cos(i * 2.4), .6 * sin(i * 2.4), z + 2.1), i * 137.5, 2.3 + (i % 4) * .3, .42, 12 + i % 5 * 9, 105, m[i % 2])
    ranken(9, z + 2.2, 1.6, (.3, 2.4, -.9, 3.0, 1.2), HERZ, .72, m, mat('#5a7a34', .7), .5, 0)

def Monstera():
    topf(mat('#d9d3c7', .55, farbe2='#c4bcab', skala=4, bump=.3, bskala=25), ERDE(), 1.35, 1.75, 2.5, .3); m = [mat(a, .3, farbe2=b, skala=1.2, durch=.15, glanz=.4) for a, b in (('#1f5a30', '#3c8246'), ('#2a6b38', '#4f9a50'))]; st = mat('#4f8544', .5)
    for i, (x, y, z, g, nx, dr) in enumerate(((-1.9, -.7, 5.6, 2.5, -.5, -35), (1.95, -.6, 5.2, 2.4, .5, 38), (.1, -.5, 7.9, 2.7, .05, 8), (-1.7, .6, 8.2, 2.2, -.35, -25), (1.8, .5, 8.0, 2.3, .4, 28), (-.3, -1.5, 5.0, 2.0, -.1, -8), (.9, -1.3, 3.9, 1.5, .35, 30), (-1.2, -1.2, 3.8, 1.4, -.35, -40))):
        c = Vector((x, y, z)); rohr([(x * .15, y * .2, 2.2), (x * .35, y * .3, (z + 2.2) / 2 + .4), c], [.1, .08, .06], st, n=10)
        nrm = Vector((nx, -1, .55)).normalized(); w = radians(dr); ab = Vector((sin(w), 0, -cos(w))); ab = (ab - nrm * ab.dot(nrm)).normalized(); q = nrm.cross(ab); v, f = [], []; N = 84; K = 8
        for k in range(N + 1):
            t = k / N; b = .62 * g * (sin(pi * min(1, t * .8 + .2)) ** .7); y0 = -.12 * g + t * 1.1 * g
            for j in range(-K, K + 1): u = j / K; v.append(c + ab * (y0 + .28 * g * abs(u) ** 1.3 * (1 if t > .15 else t / .15) - (.12 * g * abs(u) if t < .12 else 0)) + q * u * b - nrm * (.14 * g * (1 - abs(u)) + .3 * g * max(0, t - .3) ** 2 + .1 * g * u * u))
        for k in range(N):
            t = k / N
            for j in range(2 * K):
                u = abs((j + .5) / K - 1); spalt = (t * 6.2 + (.35 if j < K else 0)) % 1 < .2
                if spalt and u > .42 and .14 < t < .93: continue
                a = k * (2 * K + 1) + j; f.append((a, a + 1, a + 2 * K + 2, a + 2 * K + 1))
        netz(v, f, m[i % 2]); rohr([c + ab * (t * g - .1 * g) - nrm * (.14 * g + .3 * g * max(0, t - .3) ** 2 - .02) for t in (0, .3, .6, .95)], [.045, .035, .025, .01], mat('#7fae62', .5), n=6)

def Orchidee():
    topf(mat('#e9edf0', .2, farbe2='#dfe4e8', skala=2, glanz=1), mat('#5a3d28', .9, farbe2='#7a573a', skala=5, bump=1), 1.2, 1.5, 2.3, .3); gr = mat('#2f6b38', .35, farbe2='#4a8a4a', skala=1.5, glanz=.3); st = mat('#5d7f3c', .5)
    for a, l in ((195, 3.4), (-12, 3.3), (240, 2.6), (-55, 2.5), (120, 2.4)): blatt((0, 0, 2.1), a, l, 1.0, 40, 75, gr, .3)
    ro = [mat('#f7e6f1', .5, farbe2='#e9a9cf', skala=1.1, durch=.3), mat('#fbf1f7', .5, farbe2='#efbfdb', skala=1.1, durch=.3)]; li = mat('#a81f6b', .4, farbe2='#d2478f', skala=4); ge = mat('#f2c23a', .4)
    for q, p in ((1, [(0, 0, 2), (-.5, 0, 5), (-.9, -.2, 7.8), (.1, -.5, 9.7), (1.6, -.8, 9.6), (2.7, -1, 8.4)]), (-1, [(0, .1, 2), (.4, .2, 4.4), (.6, .1, 6.2), (-.4, -.3, 7.5), (-1.7, -.6, 7.2), (-2.5, -.8, 6.3)])):
        rohr(p, [.09, .08, .07, .06, .05, .03], st, n=10); w = weich(p, 20); N = len(w)
        for i, t in enumerate((.56, .68, .8, .91) if q > 0 else (.62, .76, .9)):
            c = w[int(t * (N - 1))] + Vector((0, -.35, -.35)); g = (.78 - .06 * i) * (1 if q > 0 else .9); n0 = Vector((q * (.1 + .12 * i), -1, .05)).normalized(); X = Vector((0, 0, 1)).cross(n0).normalized(); Y = n0.cross(X); rohr([w[int(t * (N - 1))], c], .035, st, n=6, glatt=3)
            for a, l, b, h in ((90, 1.05, .5, 0), (215, 1.0, .48, 0), (325, 1.0, .48, 0), (12, 1.05, .82, .06), (168, 1.05, .82, .06)):
                a = radians(a); d = X * cos(a) + Y * sin(a); o = kugel((0, 0, 0), 1, ro[(i + (h > 0)) % 2], seg=24); o.matrix_world = Matrix.Translation(c + d * g * l * .55 + n0 * h) @ Matrix((d, n0.cross(d), n0)).transposed().to_4x4() @ Matrix.Diagonal((g * l * .6, g * b * .62, .06, 1))
            kugel(c + n0 * .22 - Y * .2 * g, (.2 * g, .2, .26 * g), li); kugel(c + n0 * .3 + Y * .04, .1 * g, ge)
        for i in range(2): kugel(w[-1 - i * 4] + Vector((0, -.1, -.18)), (.15, .15, .2), mat('#a9c078', .5, farbe2='#d9a9c4', skala=3))

def Bogenhanf():
    go = mat('#c79a3f', .3, 1); drehen([(0, .9), (1.2, .9), (1.55, 1.15), (1.75, 2.0), (1.75, 3.0), (1.65, 3.3), (1.55, 3.25), (1.6, 2.9)], mat('#26302f', .5, farbe2='#364341', skala=3, glanz=.2)); drehen([(1.62, 2.95), (0, 3.05)], ERDE())
    for a in (45, 135, 225, 315): a = radians(a + 8); rohr([(1.45 * cos(a), 1.45 * sin(a), 0), (1.8 * cos(a), 1.8 * sin(a), 1.5)], .08, go, n=8, glatt=2)
    bpy.ops.mesh.primitive_torus_add(major_radius=1.72, minor_radius=.07, major_segments=64, location=(0, 0, 1.55)); bpy.context.object.data.materials.append(go)
    gr = [mat(a, .4, farbe2=b, skala=1.3, streck=(.7, .7, 3.2), glanz=.25) for a, b in (('#24502f', '#7fa678'), ('#1d4529', '#6b9a6c'))]; ra = mat('#d8c95e', .45, farbe2='#e8dd88', skala=2)
    for i in range(15):
        q = .95 * (i / 15) ** .5; a = i * 137.5; w = radians(a); p = Vector((q * cos(w), q * sin(w), 2.95)); l = 6.6 - 3.2 * q + (i % 3) * .5; an = a if i > 1 else 270; blatt(p, an, l, .95, 3 + 11 * q, 6 + 8 * q, ra, .35); blatt(p + Vector((0, -.05, 0)), an, l * .985, .72, 3 + 11 * q, 6 + 8 * q, gr[i % 2], .35)

# ---------- Zierrat am Regal: geschnitztes Holz ----------
HOLZ = lambda **k: mat('#8a5a30', .42, farbe2='#bd8850', skala=1.6, streck=(.25, 1, 1.6), glanz=.25, **k)
def Krone():
    """Bekrönung: Palmette mit Voluten und Blättern, 24 breit."""
    m = HOLZ(); t = []
    def schnecke(q, stiel, c, r, dreh, w0, d):
        p = [Vector((x, 0, z)) for x, z in stiel]
        for i in range(27): u = i / 26; a = radians(w0) + dreh * u * 2 * pi * 1.45; rr = r * (1 - u) ** .8 + .1; p.append(Vector((c[0] + rr * cos(a), -.35 * u, c[1] + rr * sin(a))))
        n = len(p); t.append(rohr([(q * x.x, x.y, x.z) for x in p], [d * (.35 + .65 * min(1, i / 3)) * (1 - .45 * i / n) for i in range(n)], m, n=14, glatt=5)); t.append(kugel((q * c[0], -.4, c[1]), (.26, .24, .26), m))
    def feder(q, x, z, w, l, b): a = radians(w); t.append(kugel((q * (x + cos(a) * l / 2), -.05, z + sin(a) * l / 2), (l / 2, .24, b), m, (0, -q * w, 0)))
    for i in range(9): w = radians(18 + 18 * i); l = 2.9 - .16 * abs(i - 4) ** 1.4; t.append(kugel((cos(w) * l * .62, -.12, 1.25 + sin(w) * l * .62), (l * .42, .26, .27), m, (0, -math.degrees(w), 0))); t.append(kugel((cos(w) * l * .98, -.25, 1.25 + sin(w) * l * .98), (.27, .25, .27), m))
    t += [kugel((0, -.35, 1.15), (.85, .42, .7), m), kugel((0, -.62, 1.15), (.5, .35, .4), m), kugel((0, 0, .15), (2.1, .3, .28), m)]
    for q in (-1, 1):
        schnecke(q, [(.8, .35), (1.9, .4), (2.9, .85)], (4.0, 2.05), 1.35, 1, -100, .34); schnecke(q, [(4.2, .5), (5.4, .35), (6.6, .4)], (7.6, 1.45), 1.05, 1, -100, .29); schnecke(q, [(7.8, .3), (8.8, .22), (9.6, .22)], (10.3, .85), .62, 1, -100, .2)
        for x, z, w, l, b in ((5.2, 2.0, 62, 1.5, .24), (5.4, 1.6, 32, 1.7, .25), (5.4, 1.1, 5, 1.5, .22), (8.6, 1.4, 50, 1.1, .18), (8.7, 1.0, 18, 1.25, .18), (10.8, .6, 14, 1.1, .13)): feder(q, x, z, w, l, b)
    verschmelzen(t, m, .045, 3); kasten((0, 0, .02), (22.5, .5, .16), m, .06)
def Knauf():
    w = weich([(max(x, .01), 0, z) for x, z in [(0, 0), (.95, 0), (1.0, .12), (1.0, .4), (.9, .5), (.5, .62), (.38, .8), (.42, .95), (.75, 1.15), (.95, 1.55), (.9, 1.95), (.6, 2.3), (.3, 2.5), (.28, 2.62), (.42, 2.72), (.4, 2.85), (.24, 2.98), (.27, 3.15), (.2, 3.4), (.0, 3.7)]], 8); drehen([(max(0, q.x), q.z) for q in w], HOLZ())
def Leiste():
    """Eierstab, nahtlos alle 1.6; die Maserung hängt deshalb nicht von x ab."""
    m = mat('#8a5a30', .42, farbe2='#b07c46', skala=2.2, streck=(0, 1, 1.5), glanz=.25); kasten((0, .3, .6), (40, .4, 1.2), m, 0); rohr([(-20, 0, 1.08), (20, 0, 1.08)], .16, m, glatt=2); kasten((0, -.05, .1), (40, .5, .2), m, .06); dk = mat('#5a3819', .6); kasten((0, .08, .6), (40, .06, .75), dk, 0)
    for i in range(-10, 11): kugel((i * 1.6, 0, .62), (.5, .3, .42), m); kugel((i * 1.6 + .8, 0, .6), (.12, .2, .38), m)

# ---------- Licht, Kamera, Bild ----------
def punkt(ort, watt, farbe, r):
    d = bpy.data.lights.new('p', 'POINT'); d.energy = watt; d.color = srgb(farbe)[:3]; d.shadow_soft_size = r; o = bpy.data.objects.new('p', d); o.location = ort; COL.objects.link(o)
def flaeche(ort, ziel, g, watt, farbe):
    d = bpy.data.lights.new('f', 'AREA'); d.size = g; d.energy = watt; d.color = srgb(farbe)[:3]; o = bpy.data.objects.new('f', d); o.location = ort; o.rotation_euler = (Vector(ziel) - Vector(ort)).to_track_quat('-Z', 'Y').to_euler(); COL.objects.link(o)

globals()[NAME]()
hell = {'Lampe': .55, 'Booknook': .55, 'Thron': 2.2, 'Katze': 1.9}.get(NAME, 1)
flaeche((-8, -11, 15), (0, 0, 5), 6, 2300 * hell, '#fff1dc'); flaeche((11, -9, 6), (0, 0, 5), 9, 520 * hell, '#cfe2ff'); flaeche((5, 9, 13), (0, 0, 6), 5, 900 * hell, '#ffe9cf')
W = bpy.data.worlds.new('w'); S.world = W; W.use_nodes = True; W.node_tree.nodes['Background'].inputs[0].default_value = srgb('#9fb3ae'); W.node_tree.nodes['Background'].inputs[1].default_value = .35 * hell
# Brett, das nur Schatten und Rückstrahlung liefert
bo = kasten((0, 2, -.1), (30, 14, .2), mat('#b98a55', .6), 0); bo.visible_camera = False
if NAME in ('Efeu', 'Perlen'): bo.location.y = 4.7   # Ranken fallen vor der Brettkante
if NAME == 'Ampel': bo.location.z = 13
if NAME in ('Krone', 'Knauf', 'Leiste'): bo.hide_render = True
c = bpy.data.cameras.new('c'); c.type = 'PERSP'; c.lens = 95; c.sensor_width = 36; k = bpy.data.objects.new('c', c); COL.objects.link(k); S.camera = k
k.location = (0, -36, 9.5); k.rotation_euler = (Vector((0, 0, 5.35)) - k.location).to_track_quat('-Z', 'Y').to_euler()
S.render.engine = 'CYCLES'; S.cycles.samples = SAMPLES; S.cycles.use_denoising = True; S.cycles.denoiser = 'OPENIMAGEDENOISE'; S.cycles.device = 'CPU'; S.cycles.max_bounces = 8
S.render.film_transparent = True; S.render.resolution_x = 480; S.render.resolution_y = 520
if NAME in ('Efeu', 'Perlen', 'Ampel'): S.render.resolution_y = 760; c.sensor_fit = 'VERTICAL'; c.sensor_height = 36 * 760 / 520; c.shift_y = -120 / 760   # gleicher Maßstab, nach unten verlängert
if NAME in ('Krone', 'Knauf', 'Leiste'):   # flach von vorn
    b, h = {'Krone': (24, 4.8), 'Knauf': (2.4, 4), 'Leiste': (1.6, 1.2)}[NAME]; f = 90 if NAME == 'Leiste' else 45; c.type = 'ORTHO'; c.ortho_scale = max(b, h); k.location = (0, -36, h / 2); k.rotation_euler = (pi / 2, 0, 0); S.render.resolution_x = round(b * f); S.render.resolution_y = round(h * f)
S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = .35
S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'; S.render.filepath = f'{ZIEL}/{NAME}.png'; bpy.ops.render.render(write_still=True)

# Blender 4.5: run against the unmodified EQ-17-Tactical.blend only.
import bpy, math, sys
from pathlib import Path
from mathutils import Vector, Euler
from math import sin, cos, pi

D = Path(__file__).parent
sc = bpy.context.scene
base = list(sc.objects)
assert len(base) == 176 and base[111].name == "Foregrip"


def bounds():
    p = [o.matrix_world @ Vector(v) for o in sc.objects if o.type == "MESH" for v in o.bound_box]
    return [tuple(f(a) for a in zip(*p)) for f in (min, max)]


original = bounds()
M = {int(m.name[-2:]): m for m in bpy.data.materials}


def finish(i, name, c, metal, rough, grain=0):
    m = M.setdefault(i, None) or bpy.data.materials.new(name)
    M[i] = m
    m.name = name
    m.diffuse_color = (*c, 1)
    m.metallic = metal
    m.roughness = rough
    m.use_nodes = True
    t = m.node_tree
    p = next(node for node in t.nodes if node.type == "BSDF_PRINCIPLED")
    p.inputs["Base Color"].default_value = (*c, 1)
    p.inputs["Metallic"].default_value = metal
    p.inputs["Roughness"].default_value = rough
    if grain:
        coord = t.nodes.new("ShaderNodeTexCoord")
        noise = t.nodes.new("ShaderNodeTexNoise")
        bump = t.nodes.new("ShaderNodeBump")
        coord.location = (-910, 0)
        noise.location = (-670, 0)
        bump.location = (-360, 0)
        noise.inputs["Scale"].default_value = grain
        noise.inputs["Detail"].default_value = 2
        bump.inputs["Distance"].default_value = 0.00008
        bump.inputs["Strength"].default_value = 0.22 if i in (10, 11) else 0.08
        t.links.new(coord.outputs["Object"], noise.inputs["Vector"])
        t.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        t.links.new(bump.outputs[0], p.inputs["Normal"])


for spec in [
    (0, "Graphite | phosphate", (0.046, 0.055, 0.063), 0.68, 0.44, 1650),
    (1, "Titanium | satin", (0.155, 0.177, 0.19), 0.8, 0.34, 2100),
    (2, "Ceramic | warm ash", (0.51, 0.515, 0.475), 0.18, 0.54, 1900),
    (3, "Joint | recess", (0.008, 0.01, 0.012), 0.25, 0.72),
    (4, "Guide | sea green", (0.028, 0.39, 0.335), 0.3, 0.32),
    (5, "Copper | aged", (0.35, 0.132, 0.052), 0.79, 0.37, 1400),
    (6, "Readout", (0.29, 0.115, 0.023), 0.4, 0.3),
    (10, "Polymer | stipple", (0.031, 0.035, 0.037), 0.07, 0.6, 750),
    (11, "Elastomer", (0.014, 0.017, 0.019), 0.02, 0.81, 1000),
    (12, "Brass | smoked", (0.4, 0.257, 0.088), 0.76, 0.38),
    (13, "Glass edge", (0.027, 0.046, 0.047), 0.36, 0.22),
    (14, "Steel | cut edge", (0.285, 0.303, 0.3), 0.86, 0.29),
    (15, "Marking | bone", (0.61, 0.594, 0.514), 0.1, 0.58),
    (16, "Hard anodized", (0.083, 0.094, 0.098), 0.64, 0.39, 1600),
]:
    finish(*spec)


def group(name):
    global coll
    coll = bpy.data.collections.new(name)
    sc.collection.children.link(coll)


def geom(name, pts, faces, mat, bevel=0):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(q * 0.001 for q in p) for p in pts], [], faces)
    mesh.update()
    mesh.materials.append(M[mat])
    o = bpy.data.objects.new(name, mesh)
    coll.objects.link(o)
    if bevel:
        mod = o.modifiers.new("Edge break", "BEVEL")
        mod.width = bevel * 0.001
        mod.segments = 2
        mod.harden_normals = True
        o.modifiers.new("Machined flats", "WEIGHTED_NORMAL")
    return o


def plate(name, s, depth, outer, xz, mat, b=0.6):
    n = len(xz)
    pts = [(x, s * y, z) for y in (depth, outer) for x, z in xz]
    faces = [list(range(n)), list(reversed(range(n, 2 * n)))] + [
        (j, i, i + n, j + n) for i in range(n) for j in [(i + 1) % n]
    ]
    return geom(name, pts, [f[::s] for f in faces], mat, b)


def slab(name, s, d, y, x, z, w, h, m, b=0.55, c=0):
    a = x - w / 2
    r = x + w / 2
    l = z - h / 2
    u = z + h / 2
    return plate(
        name,
        s,
        d,
        y,
        (
            [(a + c, l), (r - c, l), (r, l + c), (r, u - c), (r - c, u), (a + c, u), (a, u - c), (a, l + c)]
            if c
            else [(a, l), (r, l), (r, u), (a, u)]
        ),
        m,
        b,
    )


def lathe(name, axis, x, y, z, profile, m, n=20):
    pts = []
    faces = []
    for k, (h, r) in enumerate(profile):
        for i in range(n):
            a = 2 * pi * i / n
            u = r * cos(a)
            v = r * sin(a)
            pts.append(
                (x + h, y + u, z + v)
                if axis == "X"
                else (x + u, y + v, z + h) if axis == "Z" else (x + u, y + axis * h, z - axis * v)
            )
            if k:
                j = k * n + i
                t = k * n + (i + 1) % n
                faces.append((j - n, t - n, t, j))
    faces.extend([list(reversed(range(n))), list(range(len(pts) - n, len(pts)))])
    return geom(name, pts, faces, m)


def bolt(s, x, z, y, r=5):
    lathe("Seat", s, x, s * y, z, [(-1.1, r * 1.34), (0.22, r * 1.34), (0.58, r * 1.16)], 3, 16)
    lathe("Fastener", s, x, s * y, z, [(0.3, r), (0.9, r), (1.42, 0.83 * r)], 1, 12)
    lathe("Hex recess", s, x, s * y, z, [(1.39, r * 0.53), (1.55, r * 0.43)], 3, 6)


def label(text, x, y, z, size, m=15):
    f = bpy.data.curves.new("Etching", "FONT")
    f.body = text
    f.size = size * 0.001
    f.space_character = 1.13
    f.materials.append(M[m])
    o = bpy.data.objects.new(text, f)
    coll.objects.link(o)
    o.location = (x * 0.001, y * 0.001, z * 0.001)
    o.rotation_euler.x = pi / 2


# Re-seat floating details and replace opaque shader proxies.
for i in (96, 135, 157):
    base[i].hide_render = True
    base[i].hide_set(True)
for i in (5, 6, 8, 9):
    base[i].location.y = (-1 if i < 8 else 1) * 0.00023
for i in (20, 21, 22, 23, 24, 25, 106, 108):
    base[i].location.y = (-1 if i in (20, 21, 22, 106) else 1) * 0.0035
group("01 | Receiver - fitted panels")
for s in (-1, 1):
    plate(
        "Lower inlay gasket",
        s,
        37,
        39.75,
        [(-87, -67), (72, -67), (120, -27), (120, -10), (-96, -10), (-96, -57)],
        3,
    )
    plate(
        "Lower inlay",
        s,
        38,
        41,
        [(-85, -64), (71, -64), (116, -26), (116, -13), (-93, -13), (-93, -56)],
        0,
        1,
    )
    slab("ID recess", s, 40, 41.6, -11, -38, 116, 37, 3, 0.4, 5)
    slab("ID plate", s, 41, 42, -11, -38, 112, 33, 16, 0.32, 4)
    for x, z, d, r in [
        (-81, -26, 41, 4),
        (90, -27, 41, 4),
        (-127, 29, 48, 4.4),
        (263, 32, 48, 4.4),
        (179, -80, 44, 5),
        (262, -80, 44, 5),
        (-150, -36, 41.5, 3.4),
        (140, -36, 41.5, 3.4),
    ]:
        bolt(s, x, z, d, r)
    slab("Magwell flange", s, 37, 41.7, 220, -41, 138, 66, 0, 1.4, 8)
    for i in range(5):
        x = 182 + i * 19
        plate(
            "Recessed flute", s, 41, 42.2, [(x - 9, -60), (x - 2, -60), (x + 10, -22), (x + 3, -22)], 3, 0.45
        )
    slab("Front ferrule", s, 28, 44, 329, 24, 31, 77, 16, 1.3, 6)
    slab("Ferrule split", s, 43, 44.4, 337, 23, 2, 64, 3, 0.2)
    bolt(s, 324, 9, 44, 4)
    slab("Upper channel liner", s, 40, 48.26, 74, 45, 546, 8, 3, 0.5, 3)
    slab("Rear terminal", s, 37, 49.2, -198, 44, 10, 13, 16, 0.6, 2)
    # The long light strip is set into a supporting side extrusion.
    plate(
        "Channel bed",
        s,
        27,
        48.25,
        [(344, 44), (360, 46), (747, 42), (755, 49), (746, 55), (360, 59), (344, 56)],
        16,
        0.8,
    )
    slab("Channel bridge", s, 39, 48.28, 307, 49, 83, 14, 16, 0.7, 3)
    slab("Spine runner", s, 21, 31, 545, 69, 393, 11, 0, 0.8, 3)
label("EQ–17", -60, -42.14, -39, 18)
label("TACTICAL   /   017", -59, -42.14, -49, 6.1)
for i, w in enumerate((1, 2, 1, 3, 2, 1, 1, 2, 3, 1)):
    slab("Inventory stripe", -1, 41.9, 42.16, 1 + 3.85 * i, -37, w, 15, 15, 0)
group("02 | Forend - vent beds and clamps")
for s in (-1, 1):
    slab("Lower rib support", s, 28, 35, 555, -27, 357, 21, 0, 1.2, 6)
    for j in range(6):
        x = 410 + 58 * j
        slab("Vent liner", s, 29, 36.35, x, 9, 49, 47, 3, 0.7, 5)
        for z in (1, 9, 17):
            slab("Heat exchanger", s, 35, 37.15, x, z, 32, 3, 5, 0.35, 1)
        for z in (-9, 27):
            slab("Window lip", s, 32, 39, x, z, 46, 5, 16, 0.65, 2)
        for k in (31, 34):
            base[k + j * 7].location.z = -0.007
        if j in (0, 3, 5):
            bolt(s, x, -26, 42, 3.45)
    slab("End cap", s, 27, 42, 756, 5, 24, 83, 16, 1.5, 6)
    bolt(s, 756, 11, 42, 4.5)
    slab("Foregrip shoe", s, 17, 26, 540, -53, 87, 15, 0, 1, 4)
    bolt(s, 540, -56, 26, 3.8)
for j in range(9):
    z = -87 - j * 10.5
    r = 21 - (abs(z) - 58) / 64
    lathe(
        "Rubber grip rib",
        "Z",
        540 + (z + 58) * 15 / 128,
        0,
        z,
        [(-2.6, r - 0.6), (-1.6, r + 1), (1.6, r + 1), (2.6, r - 0.6)],
        10,
        20,
    )
group("03 | Sight - cradle and lens rim")
slab("Sight saddle", 1, -34, 34, 40, 114, 69, 16, 0, 1.5, 4)
for s in (-1, 1):
    slab("Clamp jaw", s, 22, 31, 40, 91, 109, 16, 16, 1, 3)
    for x in (1, 79):
        bolt(s, x, 94, 31, 3.7)
    slab("Hood foot", s, 28, 37, 40, 120, 48, 11, 1, 1, 3)
    bolt(s, 40, 121, 37, 3)
lathe("Adjustment cap", -1, 40, -36, 104, [(0, 8), (2, 8), (3, 7)], 16, 24)
slab("Index", -1, 38.9, 39.2, 40, 104, 10, 1.4, 15, 0.1)
group("04 | Buttstock and controls")
for x, w, r, m in [(-282, 16, 24, 16), (-260, 8, 22, 1), (-242, 22, 25, 0)]:
    lathe(
        "Stock sleeve", "X", x, 0, 20, [(-w / 2, r - 2), (-w / 2 + 2, r), (w / 2 - 2, r), (w / 2, r - 2)], m
    )
for s in (-1, 1):
    plate("Buttpad seat", s, 22, 29, [(-538, -105), (-513, -105), (-498, 27), (-520, 27)], 16, 1)
    for x, z in [(-515, -79), (-505, 4), (-324, 10)]:
        bolt(s, x, z, 29 if x < -400 else 28, 4.6)
    for j in range(10):
        z = -123 - 12 * j
        x = -130 - 2.15 * j
        plate(
            "Grip tread",
            s,
            21,
            22.85,
            [(x - 12, z - 4), (x + 13, z + 1), (x + 13, z + 4), (x - 12, z - 1)],
            10,
            0.35,
        )
    for j in range(7):
        slab("Pad tread", s, 24, 27, -542, -88 + j * 17, 12, 4, 10, 0.6, 1)
    for j in range(4):
        slab("Selector ridges", s, 42, 45.5, 149 + j * 4, -56, 1.7, 9, 16, 0.3)
    for j in range(3):
        slab("Floorplate notch", s, 38, 41.5, 224 + j * 21, -363 + j * 6, 12, 4, 3, 0.35, 1)
group("05 | Barrel trim")
for x, w, r, m in [(796, 21, 25, 16), (812, 7, 22, 1), (900, 12, 21, 16), (916, 12, 25, 0)]:
    lathe("Collar", "X", x, 0, 20, [(-w / 2, r - 2), (-w / 2 + 2, r), (w / 2 - 2, r), (w / 2, r - 2)], m, 24)
base[169].location.x = -0.0005
lathe("End face", "X", 1044.57, 0, 20, [(-1, 21), (0.18, 21)], 3, 32)
lathe("Crown", "X", 1044.57, 0, 20, [(0.2, 16), (0.43, 16), (0.43, 12), (0.1, 11)], 16, 32)
for s in (-1, 1):
    for x in (945, 979, 1013):
        slab("Port shadow", s, 27, 28.3, x, 20, 12, 9, 3, 0.3, 2)
# --lights produces a separate look-development file; the unlit study stays intact.
sealed = "--sealed" in sys.argv
lit = sealed or "--lights" in sys.argv
if lit:
    group("06 | Light guides - steady inserts")
    for i, name, color, power in [
        (17, "Jade | optical core", (0.035, 0.91, 0.75), 3.2),
        (18, "Honey | hot core", (1, 0.29, 0.035), 4.5),
        (19, "Honey | diffuser", (0.95, 0.115, 0.008), 1.3),
        (20, "Jade | diffuser", (0.012, 0.41, 0.35), 1.1),
    ]:
        finish(i, name, color, 0.06, 0.36)
        shader = next(n for n in M[i].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Emission Color"].default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = power

    for s in (-1, 1):
        # Tapered core segments follow the existing guide, not the entire side panel.
        for a, b in [(-185, -161), (-155, -91), (-80, 118), (124, 154), (160, 174)]:
            za, zb = (44 + (x + 200) / 220 for x in (a, b))
            plate(
                "Receiver | filament",
                s,
                49,
                49.52,
                [(a, za - 1), (b - 2, zb - 1), (b, zb + 1), (a + 2, za + 1)],
                17,
                0,
            )
        slab("Spine | channel seat", s, 22, 31, 425, 75, 630, 4.5, 3, 0.48)
        for x in (132, 184, 236, 288, 340, 392, 444, 496, 548, 600, 652, 704):
            slab("Spine | edge marker", s, 26.9, 29.1, x, 77.1, 30, 1.3, 17, 0.22)
        for j in range(6):
            x = 410 + 58 * j
            for z in (1, 9, 17):
                width = (25 if j in (0, 2) else 17) - (0 if z == 9 else 5)
                slab("Vent | amber sleeve", s, 37, 37.38, x, z, width + 4, 2.55, 19, 0.14, 0.8)
                if z == 9 or j in (0, 2):
                    slab("Vent | inner slit", s, 37.2, 37.62, x, z, width, 1.55, 18, 0.1, 0.5)
        for j in range(5):
            x = 182 + 19 * j
            plate(
                "Magwell | recessed tick",
                s,
                42,
                42.5,
                [(x - 6, -55), (x - 2.5, -55), (x + 3, -37), (x - 0.5, -37)],
                19,
                0.15,
            )
            plate(
                "Magwell | pilot",
                s,
                42.3,
                42.75,
                [(x - 5, -54), (x - 3, -54), (x + 0.3, -43), (x - 1.7, -43)],
                18,
                0,
            )
        for a, b in [(156, 182), (187, 212), (217, 224), (234, 254), (259, 272), (279, 287)]:
            xa, xb = (190 + (z - 148) * 0.15 if z <= 228 else 202 + (z - 228) * 2 / 9 for z in (a, b))
            plate(
                "Magazine | charge gauge",
                s,
                38.25,
                38.86,
                [(xa - 1.15, -a), (xb - 1.15, -b), (xb + 1.15, -b), (xa + 1.15, -a)],
                17,
                0,
            )
    for i in (6, 9, 140, 162):
        base[i].data.materials[0] = M[20]
    # Studio illumination is independent of the insets. No bloom or moving lights.
    group("07 | Studio")
    sc.world = bpy.data.worlds.new("Soft grey")
    sc.world.color = (0.14, 0.15, 0.16)
    for name, pos, power, size in [
        ("Key", (-0.45, -1.1, 1.45), 52, 1.45),
        ("Rim", (0.6, 0.65, 1.1), 48, 1.1),
        ("Fill", (1.2, -0.9, -0.35), 22, 1.3),
    ]:
        lamp = bpy.data.lights.new(name, "AREA")
        lamp.energy = power
        lamp.size = size
        light = bpy.data.objects.new(name, lamp)
        coll.objects.link(light)
        light.location = pos
        light.rotation_euler = (Vector((0.25, 0, 0)) - light.location).to_track_quat("-Z", "Y").to_euler()

if sealed:
    group("08 | Magazine - closed side panels")
    # Remove both window assemblies, including the cartridges and glass proxies.
    for index in (*range(119, 139), *range(141, 161)):
        obj = base[index]
        assert obj.name.startswith("Reload cell")
        bpy.data.objects.remove(obj, do_unlink=True)
    for s in (-1, 1):

        def cover(name, start, end, width, depth, face, material, edge):
            def point(t, offset):
                return (218 + 0.22 * t + offset, -157 - t + 0.22 * offset)

            profile = [
                point(start + edge, -width),
                point(end - edge, -width),
                point(end, -width + edge),
                point(end, width - edge),
                point(end - edge, width),
                point(start + edge, width),
                point(start, width - edge),
                point(start, -width + edge),
            ]
            plate(name, s, depth, face, profile, material, min(0.65, (face - depth) * 0.32))

        cover("Magazine | seam", 0, 147, 22, 34, 37.6, 3, 5)
        cover("Magazine | textured polymer", 2, 145, 20, 37, 39.4, 10, 4)
        cover("Magazine | smoked slot", 26, 119, 5, 39, 39.9, 3, 2)
        for t in (35, 58, 81):
            cover("Magazine | level mark", t, t + 12, 2.25, 39.65, 40.12, 16, 1)
    sc.use_nodes = True
    tree = sc.node_tree
    glow = tree.nodes.new("CompositorNodeGlare")
    glow.glare_type = "FOG_GLOW"
    glow.inputs["Threshold"].default_value = 1.25
    glow.inputs["Size"].default_value = 0.16
    glow.inputs["Strength"].default_value = 0.48
    source = next(n for n in tree.nodes if n.type == "R_LAYERS")
    target = next(n for n in tree.nodes if n.type == "COMPOSITE")
    tree.links.new(source.outputs["Image"], glow.inputs["Image"])
    tree.links.new(glow.outputs["Image"], target.inputs["Image"])

bpy.context.view_layer.update()
assert bounds() == original
print("BOUNDS", original, bounds())
print("PARTS", len(sc.objects))


def style(sh):
    sh.light = "STUDIO"
    sh.studio_light = "paint.sl"
    sh.color_type = "MATERIAL"
    sh.show_cavity = True
    sh.cavity_type = "BOTH"
    sh.curvature_ridge_factor = 1.25
    sh.curvature_valley_factor = 1.4
    sh.cavity_ridge_factor = 0.55
    sh.cavity_valley_factor = 1.35
    sh.show_specular_highlight = True


for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        sp = area.spaces.active
        style(sp.shading)
        if lit:
            sp.shading.type = "RENDERED"
            sp.shading.use_scene_lights_render = True
            sp.shading.use_scene_world_render = True
        sp.overlay.show_overlays = False
        v = sp.region_3d
        v.view_distance = 1.31
        v.view_location = (0.247, 0, -0.096)
        v.view_rotation = Euler((math.radians(80), 0, math.radians(12))).to_quaternion()
sc.render.engine = "BLENDER_EEVEE_NEXT" if lit else "BLENDER_WORKBENCH"
if lit:
    sc.eevee.taa_render_samples = 12
    sc.eevee.taa_samples = 8
style(sc.display.shading)
if sealed:
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            sh = area.spaces.active.shading
            sh.type = "MATERIAL"
            sh.use_scene_lights = True
            sh.use_scene_world = True
            sh.use_compositor = "ALWAYS"
sc.display.matcap_ssao_distance = 0.012
if "--save" in sys.argv:
    out = D / ("EQ-17-Tactical-Light.blend" if lit else "EQ-17-Tactical-Detail.blend")
    if sealed:
        out = D / "EQ-17-Tactical-Sealed.blend"
    assert not out.exists()
    bpy.ops.wm.save_as_mainfile(filepath=str(out))
else:
    cam = bpy.data.cameras.new("Review")
    o = bpy.data.objects.new("Review", cam)
    sc.collection.objects.link(o)
    sc.camera = o
    cam.type = "ORTHO"
    cam.ortho_scale = 1.72
    o.rotation_euler = Euler((math.radians(80), 0, math.radians(12)))
    o.location = Vector((0.247, 0, -0.096)) + o.rotation_euler.to_matrix() @ Vector((0, 0, 3))
    sc.render.resolution_x = 1800
    sc.render.resolution_y = 820
    sc.render.resolution_percentage = 100
    sc.world = sc.world or bpy.data.worlds.new("Review")
    sc.world.color = (0.14, 0.15, 0.16)
    sc.render.filepath = str(D / ("EQ17-light.png" if lit else "EQ17-review.png"))
    if sealed:
        sc.render.filepath = str(D / "EQ17-sealed.png")
    bpy.ops.render.render(write_still=True)

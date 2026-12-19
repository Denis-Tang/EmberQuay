"""Blender 4.5: blender -b EQ-17-Luminous.blend -P luminous.py [-- --save]"""

from pathlib import Path
import math, sys
import bpy
from mathutils import Euler, Vector

folder = Path(__file__).parent
sc = bpy.context.scene
parts = list(sc.objects)
assert len(parts) == 268 and parts[4].name == "HandguardLower"
sc.render.engine = "BLENDER_EEVEE_NEXT"
sc.eevee.taa_render_samples = 16
sc.eevee.taa_samples = 12
M = {int(m.name[-2:]): m for m in bpy.data.materials}


def shader(m):
    return next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs


def material(i, name, color, metal, rough):
    m = M[i] = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = (*color, 1)
    p = shader(m)
    p["Base Color"].default_value = (*color, 1)
    p["Metallic"].default_value = metal
    p["Roughness"].default_value = rough


material(17, "Vent | black ceramic", (0.018, 0.032, 0.046), 0.42, 0.47)
material(18, "Vent | satin Ti", (0.21, 0.29, 0.36), 0.77, 0.34)
material(19, "Vent | nickel lip", (0.39, 0.48, 0.54), 0.74, 0.31)
material(20, "Vent | arc filament", (0.04, 0.52, 0.95), 0.15, 0.26)
material(21, "Vent | cobalt glass", (0.008, 0.073, 0.14), 0.24, 0.24)
# Separate emission from the broad, opaque ceramic finish.
for i, power in {
    4: 2.3,
    6: 2.1,
    7: 1.6,
    8: 1.6,
    9: 0.16,
    10: 1.2,
    11: 2,
    14: 1.55,
    15: 0.09,
    16: 1.6,
    20: 5.2,
    21: 0.55,
}.items():
    p = shader(M[i])
    color = (0.008, 0.43, 1, 1) if i != 20 else (0.045, 0.69, 1, 1)
    p["Emission Color"].default_value = color
    p["Emission Strength"].default_value = power
    if i not in (9, 10, 15, 20, 21):
        p["Base Color"].default_value = (0.006, 0.16, 0.36, 1)
# Replace the oversized game shader proxy with a small illuminated aiming point.
for v in parts[169].data.vertices:
    v.co.y *= 0.035
    v.co.z = 0.156 + (v.co.z - 0.156) * 0.035
shader(M[10])["Alpha"].default_value = 0.85
for i in [*range(18, 36), *range(57, 75)]:
    assert parts[i].bound_box[0][0] > 0.39
    bpy.data.objects.remove(parts[i], do_unlink=True)

coll = bpy.data.collections.new("EQ-17 | recessed flux vents")
sc.collection.children.link(coll)


def mesh(name, pts, faces, mat, bevel=0):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v / 1000 for v in pt) for pt in pts], [], faces)
    me.update()
    me.materials.append(M[mat])
    obj = bpy.data.objects.new(name, me)
    coll.objects.link(obj)
    if bevel:
        mod = obj.modifiers.new("Edge break", "BEVEL")
        mod.width = bevel / 1000
        mod.segments = 2
        mod.harden_normals = True
        obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
    return obj


def profile(x, z, w, h, c, slope=0.32):
    a, b = w / 2, h / 2
    return [
        (x + u + v * slope, z + v)
        for u, v in [
            (-a + c, -b),
            (a - c, -b),
            (a, -b + c),
            (a, b - c),
            (a - c, b),
            (-a + c, b),
            (-a, b - c),
            (-a, -b + c),
        ]
    ]


def solid(name, shape, d, e, mat, bevel=0):
    points = [(x, s * y, z) for y in (d, e) for x, z in shape]
    n = len(shape)
    faces = [list(range(n)), list(range(n, 2 * n))[::-1]] + [
        (j, i, i + n, j + n) for i in range(n) for j in [(i + 1) % n]
    ]
    return mesh(name, points, [f[::s] for f in faces], mat, bevel)


def rim(x):
    # A continuous section from the outer chamfer down to the back of the cavity.
    rings = [(101, 32, 6, 44.3), (99, 30, 5, 45.45), (94, 25, 4, 45.45), (87, 18, 3, 41.3), (87, 18, 3, 38.1)]
    points = [(u, s * y, v) for w, h, c, y in rings for u, v in profile(x, 14, w, h, c)]
    faces = []
    for k in range(len(rings) - 1):
        for i in range(8):
            a = k * 8 + i
            b = k * 8 + (i + 1) % 8
            faces.append((a, a + 8, b + 8, b)[::s])
    obj = mesh("Stepped titanium throat", points, faces, 18)
    for i in (19, 17):
        obj.data.materials.append(M[i])
    for f in obj.data.polygons:
        f.material_index = [1, 0, 0, 2][f.index // 8]


for s, index in [(1, 6), (-1, 45)]:
    shell = parts[index]
    bpy.context.view_layer.objects.active = shell
    for x in (440, 555, 670):
        tool = solid("Pocket tool", profile(x, 14, 97, 28, 5), 32, 55, 17)
        mod = shell.modifiers.new("Mill pocket", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.solver = "EXACT"
        mod.object = tool
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(tool, do_unlink=True)
        assert len(shell.data.polygons) > 0
        rim(x)
        solid("Recess bed", profile(x, 14, 98, 29, 5), 35.3, 38.4, 17, 0.45)
        solid("Light well", profile(x, 14, 82, 13, 3), 38, 38.95, 21, 0.35)
        for z in (11, 17):
            solid("Plasma filament", profile(x + (z - 14) * 0.32, z, 77, 2.65, 1), 38.7, 39.65, 20, 0.28)
        for u in (-29, -10, 9, 28):
            solid("Angled heat fin", profile(x + u, 14, 4.5, 20, 1, 0.42), 38.2, 43.6, 18, 0.56)
    for x in (497.5, 612.5):
        for r, d, mat in [(4.1, 45.36, 17), (3.1, 45.73, 18), (1.72, 45.94, 3)]:
            solid(
                "Recess fastener",
                [(x + r * math.cos(a * math.pi / 3), 14 + r * math.sin(a * math.pi / 3)) for a in range(6)],
                44.8,
                d,
                mat,
                0.1,
            )
# Keep the original cartridge gauge layout but reveal only a strip of each cell.
for obj in sc.objects:
    if obj.type == "MESH" and obj.active_material == M[14]:
        center = sum((v.co.copy() for v in obj.data.vertices), Vector()) / len(obj.data.vertices)
        for v in obj.data.vertices:
            v.co.z = center.z + (v.co.z - center.z) * 0.48 + (v.co.x - center.x) * 0.15

sc.world = bpy.data.worlds.new("Neutral studio")
sc.world.color = (0.085, 0.095, 0.11)
rig = bpy.data.collections.new("Studio")
sc.collection.children.link(rig)
for pos, power, size in [
    ((-0.45, 1.1, 1.45), 42, 1.45),
    ((0.6, -0.65, 1.1), 47, 1.1),
    ((1.2, 0.9, -0.35), 17, 1.3),
]:
    lamp = bpy.data.lights.new("Softbox", "AREA")
    lamp.energy = power
    lamp.size = size
    light = bpy.data.objects.new("Softbox", lamp)
    rig.objects.link(light)
    light.location = pos
    light.rotation_euler = (Vector((0.25, 0, 0)) - light.location).to_track_quat("-Z", "Y").to_euler()
sc.use_nodes = True
tree = sc.node_tree
glow = tree.nodes.new("CompositorNodeGlare")
glow.glare_type = "FOG_GLOW"
for key, val in [("Threshold", 1.05), ("Size", 0.18), ("Strength", 0.66)]:
    glow.inputs[key].default_value = val
tree.links.new(next(n for n in tree.nodes if n.type == "R_LAYERS").outputs["Image"], glow.inputs["Image"])
tree.links.new(glow.outputs["Image"], next(n for n in tree.nodes if n.type == "COMPOSITE").inputs["Image"])
rot = Euler((math.radians(82), 0, math.radians(173)))
center = Vector((0.254, 0, -0.096))
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        sp = area.spaces.active
        sh = sp.shading
        sh.type = "MATERIAL"
        sh.use_scene_world = True
        sh.use_scene_lights = True
        sh.use_compositor = "ALWAYS"
        sp.region_3d.view_rotation = rot.to_quaternion()
        sp.region_3d.view_location = center
        sp.region_3d.view_distance = 1.37
if "--save" in sys.argv:
    out = folder / "EQ-17-Luminous-Inset.blend"
    assert not out.exists()
    bpy.ops.wm.save_as_mainfile(filepath=str(out))
else:
    cam = bpy.data.cameras.new("Review")
    o = bpy.data.objects.new("Review", cam)
    rig.objects.link(o)
    sc.camera = o
    cam.type = "ORTHO"
    cam.ortho_scale = 1.72
    o.rotation_euler = rot
    o.location = center + rot.to_matrix() @ Vector((0, 0, 3))
    sc.render.resolution_x = 1800
    sc.render.resolution_y = 820
    sc.render.resolution_percentage = 100
    sc.render.filepath = str(folder / "EQ17-inset.png")
    bpy.ops.render.render(write_still=True)

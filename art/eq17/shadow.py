"""Blender 4.5: blender -b EQ-17-Shadow.blend -P shadow.py [-- --save]"""

from pathlib import Path
import math, sys
import bpy
from mathutils import Euler, Vector

folder = Path(__file__).parent
sc = bpy.context.scene
parts = list(sc.objects)
assert len(parts) == 250 and parts[168].name == "MagCoreBody"
M = {int(m.name[-2:]): m for m in bpy.data.materials}
coll = bpy.data.collections.new("Shadow | faceted chassis")
sc.collection.children.link(coll)


def form(name, pts, faces, mat, edge):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v / 1000 for v in p) for p in pts], [], faces)
    me.update()
    me.materials.append(M[mat])
    obj = bpy.data.objects.new(name, me)
    coll.objects.link(obj)
    if edge:
        bevel = obj.modifiers.new("Edge break", "BEVEL")
        bevel.width = edge / 1000
        bevel.segments = 2
        bevel.harden_normals = True
        obj.modifiers.new("Flat facets", "WEIGHTED_NORMAL")
    return obj


def plate(name, s, shape, inner, outer, mat, edge):
    n = len(shape)
    pts = [(x, s * y, z) for y in (inner, outer) for x, z in shape]
    faces = [list(range(n)), list(range(n, 2 * n))[::-1]] + [
        (j, i, i + n, j + n) for i in range(n) for j in [(i + 1) % n]
    ]
    return form(name, pts, [f[::s] for f in faces], mat, edge)


# The new shoulder sits beneath the trim. Leave the top rail, stock and grip anchors alone.
for s, offset in [(1, 0), (-1, 25)]:
    stations = [
        (-385, 37, 38, -42),
        (-307, 50, 64, -65),
        (-212, 51.5, 72, -77),
        (125, 51.5, 76, -78),
        (199, 52, 76, -73),
        (529, 52, 76, -60),
        (594, 49, 67, -52),
        (656, 37, 42, -25),
    ]
    pts = []
    for x, w, top, low in stations:
        section = [
            (30, low),
            (w - 8, low + 4),
            (w, low + 25),
            (w, top - 28),
            (w - 4, top - 16),
            (35, top),
            (30, top),
        ]
        pts.extend((x, s * y, z) for y, z in section)
    n = len(section)
    end = len(pts)
    faces = [list(reversed(range(n))), list(range(end - n, end))]
    for k in range(0, end - n, n):
        for i in range(n):
            a = k + i
            b = k + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    shell = form("Tapered shoulder", pts, [f[::s] for f in faces], 0, 1.05)
    shell.data.materials.append(M[1])
    shell.data.materials.append(M[2])
    for f in list(shell.data.polygons)[2:]:
        f.material_index = [0, 1, 0, 1, 2, 0, 0][(f.index - 2) % n]
    for i in range(20 + offset, 45 + offset):
        parts[i].location.y = s * 0.0095
    # Keep inner end of long trim anchored at the tapered rear.
    for i in (20 + offset, 21 + offset):
        for v in parts[i].data.vertices:
            v.co.y -= s * 0.0095 * max(0, min(1, (-v.co.x - 0.30) / 0.065))
    for i in [*range(120, 129), *range(133, 141)] if s == 1 else [*range(113, 120), *range(129, 133)]:
        parts[i].location.y = s * 0.0095
    # Close off the entire ammunition display. Preserve the horizontal grip ribs.
    for i in range(174 if s == 1 else 198, 198 if s == 1 else 222):
        assert parts[i].name.startswith("Reload cell")
        bpy.data.objects.remove(parts[i], do_unlink=True)

    def cover(name, w, h, c, d, y, mat):
        shape = [
            (-234 + u - 0.095 * v, -237 + v)
            for u, v in [
                (-w + c, -h),
                (w - c, -h),
                (w, -h + c),
                (w, h - c),
                (w - c, h),
                (-w + c, h),
                (-w, h - c),
                (-w, -h + c),
            ]
        ]
        plate(name, s, shape, d, y, mat, 0.48)

    cover("Magazine | gasket", 23, 77, 6, 33, 37.55, 5)
    cover("Magazine | sealed graphite shell", 21, 75, 5, 36.8, 39.4, 4)
    cover("Magazine | recessed spine", 6, 53, 3, 39, 39.95, 5)
    cover("Magazine | wear rib", 3.5, 50, 2, 39.6, 40.7, 1)
    for x in (835, 873, 911):
        shape = [
            (x + u, 18 + v)
            for u, v in [(-9, -2), (-7, -3.2), (7, -3.2), (9, -2), (9, 2), (7, 3.2), (-7, 3.2), (-9, 2)]
        ]
        plate("Muzzle | red slit", s, shape, 25.5, 26.45, 13, 0.22)
# Remove original buried planes. Restrict glow to the short slits, not the entire cap.
for i in (233, 236, 239, 242, 245, 248):
    assert parts[i].active_material == M[13]
    bpy.data.objects.remove(parts[i], do_unlink=True)
M[14] = M[13].copy()
M[14].name = "Muzzle | ruby core"
for o in coll.objects:
    if o.name.startswith("Muzzle"):
        o.active_material = M[14]
for i, strength in [(13, 1.65), (14, 4.5)]:
    p = next(n for n in M[i].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs
    p["Emission Color"].default_value = (1, 0.026, 0.042, 1)
    p["Emission Strength"].default_value = strength
sc.render.engine = "BLENDER_EEVEE_NEXT"
sc.eevee.taa_render_samples = 16
sc.eevee.taa_samples = 12
sc.world = bpy.data.worlds.new("Soft graphite")
sc.world.color = (0.085, 0.093, 0.11)
rig = bpy.data.collections.new("Studio")
sc.collection.children.link(rig)
for pos, power, size in [
    ((-0.7, 1.1, 1.45), 51, 1.45),
    ((0.6, -0.65, 1.1), 52, 1.1),
    ((1.2, 0.9, -0.35), 26, 1.3),
]:
    lamp = bpy.data.lights.new("Softbox", "AREA")
    lamp.energy = power * 0.37
    lamp.size = size
    light = bpy.data.objects.new("Softbox", lamp)
    rig.objects.link(light)
    light.location = pos
    light.rotation_euler = (Vector((0.25, 0, 0)) - light.location).to_track_quat("-Z", "Y").to_euler()
sc.use_nodes = True
tree = sc.node_tree
glow = tree.nodes.new("CompositorNodeGlare")
glow.glare_type = "FOG_GLOW"
for key, val in [("Threshold", 0.85), ("Size", 0.17), ("Strength", 0.55)]:
    glow.inputs[key].default_value = val
tree.links.new(next(n for n in tree.nodes if n.type == "R_LAYERS").outputs["Image"], glow.inputs["Image"])
tree.links.new(glow.outputs["Image"], next(n for n in tree.nodes if n.type == "COMPOSITE").inputs["Image"])
rot = Euler((math.radians(63), 0, math.radians(240)))
center = Vector((0.23, 0, -0.047))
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
        sp.region_3d.view_distance = 1.38
if "--save" in sys.argv:
    out = folder / "EQ-17-Shadow-Facet.blend"
    assert not out.exists()
    bpy.ops.wm.save_as_mainfile(filepath=str(out))
else:
    cam = bpy.data.cameras.new("Review")
    o = bpy.data.objects.new("Review", cam)
    rig.objects.link(o)
    sc.camera = o
    cam.type = "ORTHO"
    cam.ortho_scale = 1.12
    o.rotation_euler = rot
    o.location = center + rot.to_matrix() @ Vector((0, 0, 3))
    sc.render.resolution_x = 1100
    sc.render.resolution_y = 1100
    sc.render.resolution_percentage = 100
    sc.render.filepath = str(folder / "EQ17-shadow.png")
    bpy.ops.render.render(write_still=True)

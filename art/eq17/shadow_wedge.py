"""Blender 4.5: blender -b EQ-17-Shadow-Facet.blend -P shadow_wedge.py [-- --save]"""

from pathlib import Path
from math import radians
import sys
import bpy, bmesh
from mathutils import Euler, Vector

folder = Path(__file__).parent
sc = bpy.context.scene
# Each row: lengthwise location, lower root, lower bevel, ridge bottom,
# ridge top, upper bevel, rail root. The ridge fades out at both ends.
stations = [
    (-385, -42, -35, -4, 14, 28, 38),
    (-307, -65, -57, -6, 14, 51, 64),
    (-212, -77, -68, -6, 14, 59, 72),
    (125, -78, -69, -6, 14, 63, 76),
    (199, -73, -64, -6, 14, 63, 76),
    (529, -60, -52, -6, 14, 63, 76),
    (594, -52, -44, -6, 14, 54, 67),
    (656, -25, -19, -4, 14, 32, 42),
]
widths = [37, 62, 80, 88, 88, 73, 57, 37]


def section(i):
    x, low, bottom, a, b, upper, top = stations[i]
    w = widths[i]
    return [
        (30, low),
        (min(44, w - 2), bottom),
        (w, a),
        (w, b),
        (min(50, w - 1), upper),
        (35, top),
        (30, top),
    ]


def sample(x, func):
    for i in range(1, len(stations)):
        if x <= stations[i][0]:
            t = max(0, (x - stations[i - 1][0]) / (stations[i][0] - stations[i - 1][0]))
            return func(i - 1) * (1 - t) + func(i) * t
    return func(len(stations) - 1)


def seat(i, z):
    points = section(i)
    for (a, b), (c, d) in zip(points, points[1:]):
        if z <= d:
            return a + (c - a) * max(0, (z - b) / (d - b))
    return 35


shells = [o for o in sc.objects if o.name.startswith("Tapered shoulder")]
assert len(shells) == 2
for o in shells:
    side = 1 if o.data.vertices[0].co.y > 0 else -1
    assert len(o.data.vertices) == 56
    for i, row in enumerate(stations):
        for j, (y, z) in enumerate(section(i)):
            o.data.vertices[i * 7 + j].co = (row[0] * 0.001, side * y * 0.001, z * 0.001)
    o.data.update()

# Split only the side trim at the folds. This keeps the long red inlays seated
# on the slope rather than spanning the new contour like a straight chord.
trim = [o for o in sc.objects if o.type == "MESH" and abs(abs(o.location.y) - 0.0095) < 1e-6]
assert len(trim) == 78, len(trim)
for o in trim:
    s = 1 if o.location.y > 0 else -1
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for axis, planes in [(0, [-307, -212, 125, 199, 529, 594]), (2, [-6, 14])]:
        for cut in planes:
            value = cut / 1000
            if min(v.co[axis] for v in bm.verts) < value < max(v.co[axis] for v in bm.verts):
                pt = Vector()
                pt[axis] = value
                normal = Vector()
                normal[axis] = 1
                bmesh.ops.bisect_plane(
                    bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=1e-7, plane_co=pt, plane_no=normal
                )
    for v in bm.verts:
        x, z = v.co.x * 1000, v.co.z * 1000
        old = sample(x, lambda i: [37, 50, 51.5, 51.5, 52, 52, 49, 37][i])
        shift = sample(x, lambda i: seat(i, z)) - old
        v.co.y += s * max(0, shift) * 0.001
    bm.normal_update()
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()

rot = Euler((radians(74), 0, radians(252)))
center = Vector((0.23, 0, -0.053))
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        r = area.spaces.active.region_3d
        r.view_rotation = rot.to_quaternion()
        r.view_location = center
        r.view_distance = 1.25
if "--save" in sys.argv:
    out = folder / "EQ-17-Shadow-Wedge.blend"
    assert not out.exists()
    bpy.ops.wm.save_as_mainfile(filepath=str(out))
else:
    cam = bpy.data.cameras.new("Review")
    o = bpy.data.objects.new("Review", cam)
    sc.collection.objects.link(o)
    sc.camera = o
    cam.type = "ORTHO"
    for name, angle, scale, target, w, h in [
        ("rear", Euler((radians(90), 0, radians(270))), 0.69, Vector((0.23, 0, -0.089)), 620, 720),
        ("wedge", rot, 1.05, center, 970, 950),
    ]:
        cam.ortho_scale = scale
        o.rotation_euler = angle
        o.location = target + angle.to_matrix() @ Vector((0, 0, 3))
        sc.render.resolution_x = w
        sc.render.resolution_y = h
        sc.render.resolution_percentage = 100
        sc.render.filepath = str(folder / f"EQ17-shadow-{name}.png")
        bpy.ops.render.render(write_still=True)

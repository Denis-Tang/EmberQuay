"""Blender 4.5: blender -b --factory-startup -noaudio -P art/eq17/export_game.py
Bake the three approved art studies into synchronous first-person meshes.
"""

import base64
import bpy
from mathutils import Vector
import json
import struct
from pathlib import Path

ROOT = Path(__file__).parent
FILES = {"tactical": "Tactical-Sealed", "luminous": "Luminous-Clear", "shadow": "Shadow-Wedge"}
# Interior ends and backs of fine appliques are buried in the housing. Keep only
# their exposed faces instead of baking the high-poly studio bevel modifiers.
SIDE = {
    "Seat",
    "Fastener",
    "Hex recess",
    "Heat exchanger",
    "Vent | amber sleeve",
    "Vent | inner slit",
    "Window lip",
    "Pad tread",
    "Grip tread",
    "Vent liner",
    "Floorplate notch",
    "Magazine | level mark",
    "Recessed flute",
    "Inventory stripe",
    "Selector ridges",
    "Port shadow",
    "Magazine | charge gauge",
    "Receiver | filament",
    "Magwell | recessed tick",
    "Magwell | pilot",
    "Magazine | smoked slot",
}


def surface(m):
    p = (
        next((n.inputs for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if m.use_nodes
        else None
    )

    def read(key, default):
        return p[key].default_value if p else default

    return dict(
        mat=m.name,
        color=list(read("Base Color", m.diffuse_color))[:3],
        metal=read("Metallic", m.metallic),
        rough=read("Roughness", m.roughness),
        emission=list(read("Emission Color", (0, 0, 0)))[:3],
        strength=read("Emission Strength", 0),
        alpha=read("Alpha", 1),
    )


def pack(values, fmt):
    return base64.b64encode(struct.pack("<" + str(len(values)) + fmt, *values)).decode("ascii")


def export(style, name):
    bpy.ops.wm.open_mainfile(filepath=str(ROOT / f"EQ-17-{name}.blend"))
    batches = {}
    for obj in bpy.context.visible_objects:
        if obj.hide_render or obj.type != "MESH":
            continue
        label = obj.name.split(".")[0]
        mesh = obj.data
        center = obj.matrix_world @ ((Vector(obj.bound_box[0]) + Vector(obj.bound_box[6])) * 0.5)
        part = "body"
        if label == "ChargingHandle":
            part = "chargingHandle"
        elif label in ("MagCoreBody", "PistolGrip", "Trigger"):
            part = label
        elif style == "luminous" and obj.active_material.name == "Static FX 11":
            part = "muzzleRing0" if center.x < 0.995 else "muzzleRing1"
        elif label.startswith(("Reload cell", "Magazine |", "Floorplate notch")):
            part = "cell"
        if (
            style == "tactical"
            and label == "EQ-17 (tactical)"
            and len(mesh.vertices) > 100
            and 0.38 < center.x < 0.74
        ):
            # Six original copper toruses sit behind the sealed vent liners.
            continue
        mesh.calc_loop_triangles()
        for tri in mesh.loop_triangles:
            m = mesh.materials[tri.material_index]
            if m.name in ("Static FX 09", "Static FX 10", "FX preview 07", "FX preview 08"):
                continue
            if style == "tactical":
                if label in SIDE:
                    if tri.normal.y * (1 if center.y > 0 else -1) < 0.99:
                        continue
                    if (
                        label in ("Seat", "Fastener", "Hex recess")
                        and len(mesh.polygons[tri.polygon_index].vertices) <= 4
                    ):
                        continue
                if label == "Rubber grip rib" and (abs(tri.normal.z) > 0.99 or tri.normal.z < -0.1):
                    continue
                if (
                    label in ("Collar", "Stock sleeve", "Crown", "Adjustment cap")
                    and len(mesh.polygons[tri.polygon_index].vertices) > 4
                ):
                    continue
            key = (part, m.name)
            if key not in batches:
                batches[key] = dict(part=part, **surface(m), positions=[], indices=[], lookup={})
            batch = batches[key]
            ids = []
            for idx in tri.vertices:
                x, y, z = obj.matrix_world @ mesh.vertices[idx].co
                position = tuple(round(v * 100000) for v in (-y, z, -x))
                # Preserve flat facets at hard edges, including the Shadow shoulder folds.
                vertex = (position, tuple(round(v, 2) for v in tri.normal))
                if vertex not in batch["lookup"]:
                    batch["lookup"][vertex] = len(batch["positions"]) // 3
                    batch["positions"].extend(position)
                ids.append(batch["lookup"][vertex])
            if len(set(ids)) == 3:
                batch["indices"].extend(ids)
    triangles = sum(len(b["indices"]) // 3 for b in batches.values())
    print(
        style,
        triangles,
        "triangles",
        len(batches),
        "batches",
        sorted(set(b["part"] for b in batches.values())),
    )
    for b in batches.values():
        del b["lookup"]
        b["positions"] = pack(b["positions"], "i")
        b["indices"] = pack(b["indices"], "H")
    return list(batches.values())


models = {style: export(style, file) for style, file in FILES.items()}
output = ROOT.parents[1] / "src/rifle-meshes.js"
output.write_text(
    """// Generated by art/eq17/export_game.py. Positions: signed 10-micrometre units, little-endian.
const meshes = """
    + json.dumps(models, separators=(",", ":")).replace("},{", "},\n{")
    + """;
function bytes(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer; }
for (const batches of Object.values(meshes)) for (const b of batches) {
  b.positions = Float32Array.from(new Int32Array(bytes(b.positions)), x => x / 100000);
  b.indices = new Uint16Array(bytes(b.indices));
}
export default meshes;
""",
    encoding="utf8",
)

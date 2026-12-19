"""Run from art/eq17: blender -b -noaudio -P export_review.py && node build-review.mjs"""
import bpy
from pathlib import Path

root = Path(__file__).parent
out = root.parents[1] / '.cache' / 'eq17-review'
out.mkdir(exist_ok=True, parents=True)
for name in ('Tactical-Sealed', 'Luminous-Clear', 'Shadow-Wedge'):
    bpy.ops.wm.open_mainfile(filepath=str(root / f'EQ-17-{name}.blend'))
    # Bake the visible Blender geometry; use only the page's studio lighting.
    bpy.ops.object.select_all(action='DESELECT')
    objects = [o for o in bpy.context.visible_objects if o.type in ('MESH','FONT') and not o.hide_render]
    assert objects
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    result = bpy.ops.export_scene.gltf(filepath=str(out / f'{name}.glb'), export_format='GLB',
        use_selection=True, export_texcoords=False, export_animations=False, export_cameras=False,
        export_lights=False, export_image_format='NONE', export_yup=True)
    assert 'FINISHED' in result
    print(name, len(objects), 'visible parts')

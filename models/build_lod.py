"""Generate the articulated distance model from the full baked Blender export."""
from pathlib import Path

import bpy

assets = Path(__file__).resolve().parent.parent / "public" / "assets"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(assets / "mochi.glb"), merge_vertices=False)
parts = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
assert {obj.name for obj in parts} == {"Paw", "Coat", "Helmet", "Blaster", "BootL", "BootR", "Eyes"}
bpy.ops.object.select_all(action="DESELECT")

# Keep the pivots and baked occlusion for seamless animation across the switch.
# The visor, ears and eyes matter more than the tiny fasteners on the boots.
for part in parts:
    bpy.context.view_layer.objects.active = part
    part.select_set(True)
    modifier = part.modifiers.new(name="Silhouette", type="DECIMATE")
    modifier.ratio = {"Helmet": .22, "Eyes": .28, "Blaster": .127}.get(part.name, .145)
    modifier.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    assert part.data.color_attributes.active_color
    part.data.calc_loop_triangles()
    print(part.name, len(part.data.loop_triangles), "faces")

bpy.ops.export_scene.gltf(filepath=str(assets / "mochi-distance.glb"), export_format="GLB",
                          use_selection=True, export_yup=True, export_texcoords=False,
                          export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                          export_animations=False, export_cameras=False, export_lights=False)

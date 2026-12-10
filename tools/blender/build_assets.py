#!/usr/bin/env python3
"""
Marina Nights (1987 Madras) — Blender 4.x Procedural glTF 2.0 (.glb) Asset Exporter

Exports 1:1 metric, Y-up, ground-pivoted (+Z forward) GLB meshes into /public/models/
with bevelled hard edges, weighted normals, and PBR ORM material slots matching
src/game/render/modelRegistry.ts and docs/SCALE_CONTRACT.md.

Usage (headless Blender 4.0+):
    blender --background --python tools/blender/build_assets.py

All exported assets are optional overrides: Marina Nights ships with deterministic
built-in Three.js procedural rigs so the game works 100% offline even without GLBs.
"""

import math
import os
import sys

try:
    import bpy
    import bmesh
except ImportError:
    print("Run this script inside Blender: blender --background --python tools/blender/build_assets.py")
    sys.exit(0)


OUTPUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "public", "models"))


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_material(name: str, base_color, roughness: float = 0.5, metallic: float = 0.0, coat: float = 0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def add_bevel_and_weighted_normals(obj, width: float = 0.025, segments: int = 2):
    bpy.context.view_layer.objects.active = obj
    bevel = obj.modifiers.new(name="Bevel", type="BEVEL")
    bevel.width = width
    bevel.segments = segments
    bevel.limit_method = "ANGLE"
    bevel.angle_limit = math.radians(32.0)

    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    wn = obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
    wn.keep_sharp = True


def export_glb(filename: str):
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    filepath = os.path.join(OUTPUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
        export_draco_mesh_compression_enable=False,
    )
    print(f"[Marina Nights] Exported {filepath}")


def export_with_lods(base_name: str, lod1_ratio: float = 0.45, lod2_ratio: float = 0.18):
    """Exports LOD0 plus decimated LOD1 & LOD2 GLB files matching /public/models/manifest.json."""
    export_glb(f"{base_name}.glb")
    for suffix, ratio in (("lod1", lod1_ratio), ("lod2", lod2_ratio)):
        for obj in bpy.context.scene.objects:
            if obj.type == "MESH":
                dec = obj.modifiers.new(name=f"Decimate_{suffix}", type="DECIMATE")
                dec.ratio = ratio
        export_glb(f"{base_name}_{suffix}.glb")


def build_hindustan_ambassador_1987():
    """Hindustan Ambassador Mark 4 (4.32m L x 1.68m W x 1.60m H), Y-up, +Z forward, grounded at Z=0."""
    reset_scene()

    body_mat = make_pbr_material("body_paint", (0.14, 0.24, 0.34), roughness=0.22, metallic=0.18, coat=0.92)
    chrome_mat = make_pbr_material("chrome_trim", (0.86, 0.88, 0.90), roughness=0.14, metallic=0.95)
    glass_mat = make_pbr_material("glass_cabin", (0.05, 0.09, 0.13), roughness=0.06, metallic=0.1, coat=1.0)
    rubber_mat = make_pbr_material("tyre_rubber", (0.06, 0.06, 0.07), roughness=0.86, metallic=0.02)
    headlight_mat = make_pbr_material("headlight_lens", (1.0, 0.95, 0.82), roughness=0.15, metallic=0.1)
    brakelight_mat = make_pbr_material("brakelight_lens", (0.75, 0.08, 0.12), roughness=0.18, metallic=0.1)

    # Lower body shell (Blender Y=length, X=width, Z=up -> glTF converts Z-up to Y-up)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.62))
    hull = bpy.context.active_object
    hull.name = "body_chassis"
    hull.scale = (1.66, 4.24, 0.66)
    bpy.ops.object.transform_apply(scale=True)
    hull.data.materials.append(body_mat)
    add_bevel_and_weighted_normals(hull, width=0.08, segments=3)

    # Rounded cabin greenhouse
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, -0.18, 1.24))
    cabin = bpy.context.active_object
    cabin.name = "body_cabin"
    cabin.scale = (1.42, 2.05, 0.62)
    bpy.ops.object.transform_apply(scale=True)
    cabin.data.materials.append(body_mat)
    add_bevel_and_weighted_normals(cabin, width=0.12, segments=3)

    # Recessed translucent windshield / side glass node ("glass" keyword auto-bound by ModelRegistry)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, -0.18, 1.23))
    glass = bpy.context.active_object
    glass.name = "glass_windshield"
    glass.scale = (1.45, 1.92, 0.44)
    bpy.ops.object.transform_apply(scale=True)
    glass.data.materials.append(glass_mat)

    # Headlights & Brake lights ("headlight" / "brakelight" keywords auto-bound by ModelRegistry)
    for side, sx in (("L", -0.56), ("R", 0.56)):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12, radius=0.11, depth=0.08, location=(sx, 2.13, 0.72), rotation=(math.pi / 2.0, 0.0, 0.0)
        )
        hl = bpy.context.active_object
        hl.name = f"headlight_{side}"
        hl.data.materials.append(headlight_mat)

        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx, -2.13, 0.74))
        bl = bpy.context.active_object
        bl.name = f"brakelight_{side}"
        bl.scale = (0.24, 0.08, 0.14)
        bpy.ops.object.transform_apply(scale=True)
        bl.data.materials.append(brakelight_mat)

    # Front & rear chrome bumpers
    for idx, y_pos in enumerate((2.16, -2.16)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, y_pos, 0.40))
        bumper = bpy.context.active_object
        bumper.name = f"chrome_bumper_{idx}"
        bumper.scale = (1.68, 0.14, 0.14)
        bpy.ops.object.transform_apply(scale=True)
        bumper.data.materials.append(chrome_mat)
        add_bevel_and_weighted_normals(bumper, width=0.025, segments=2)

    # 4 Wheels using canonical wheel_FL / wheel_FR / wheel_RL / wheel_RR names
    wheel_specs = (
        ("wheel_FL", -0.80, 1.23),
        ("wheel_FR", 0.80, 1.23),
        ("wheel_RL", -0.80, -1.23),
        ("wheel_RR", 0.80, -1.23),
    )
    for w_name, wx, wy in wheel_specs:
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=20, radius=0.32, depth=0.20, location=(wx, wy, 0.32), rotation=(0.0, math.pi / 2.0, 0.0)
        )
        wheel = bpy.context.active_object
        wheel.name = w_name
        wheel.data.materials.append(rubber_mat)

    export_with_lods("vehicle_ambassador_1987")


def build_bajaj_auto_1987():
    """Bajaj RE 3-Wheeler Auto-Rickshaw (2.63m L x 1.30m W x 1.71m H), grounded at Z=0."""
    reset_scene()

    yellow_mat = make_pbr_material("body_yellow", (0.92, 0.72, 0.10), roughness=0.32, metallic=0.12, coat=0.75)
    canopy_mat = make_pbr_material("auto_canopy", (0.09, 0.10, 0.11), roughness=0.88, metallic=0.02)
    rubber_mat = make_pbr_material("tyre_rubber", (0.06, 0.06, 0.07), roughness=0.86, metallic=0.02)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, -0.08, 0.56))
    tub = bpy.context.active_object
    tub.name = "body_tub"
    tub.scale = (1.28, 2.38, 0.62)
    bpy.ops.object.transform_apply(scale=True)
    tub.data.materials.append(yellow_mat)
    add_bevel_and_weighted_normals(tub, width=0.07, segments=2)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, -0.18, 1.32))
    canopy = bpy.context.active_object
    canopy.name = "canopy_roof"
    canopy.scale = (1.24, 2.10, 0.76)
    bpy.ops.object.transform_apply(scale=True)
    canopy.data.materials.append(canopy_mat)
    add_bevel_and_weighted_normals(canopy, width=0.10, segments=2)

    wheel_specs = (
        ("wheel_FL", 0.0, 1.00),
        ("wheel_RL", -0.58, -0.96),
        ("wheel_RR", 0.58, -0.96),
    )
    for w_name, wx, wy in wheel_specs:
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=16, radius=0.22, depth=0.14, location=(wx, wy, 0.22), rotation=(0.0, math.pi / 2.0, 0.0)
        )
        wheel = bpy.context.active_object
        wheel.name = w_name
        wheel.data.materials.append(rubber_mat)

    export_with_lods("vehicle_bajaj_auto_1987")


def build_indo_saracenic_dome():
    """Modular Indo-Saracenic ribbed heritage dome crown (radius 3.0m) for Madras civic roofs."""
    reset_scene()

    lime_mat = make_pbr_material("Madras_Chunam_Plaster", (0.85, 0.79, 0.69), roughness=0.72, metallic=0.02)
    brass_mat = make_pbr_material("Dome_Finial_Brass", (0.79, 0.61, 0.27), roughness=0.30, metallic=0.86)

    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=3.0, depth=1.4, location=(0.0, 0.0, 0.7))
    drum = bpy.context.active_object
    drum.name = "Dome_Drum"
    drum.data.materials.append(lime_mat)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=2.85, location=(0.0, 0.0, 2.2))
    dome = bpy.context.active_object
    dome.name = "Dome_Cupola"
    dome.scale = (1.0, 1.0, 1.12)
    bpy.ops.object.transform_apply(scale=True)
    dome.data.materials.append(lime_mat)

    bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=0.28, radius2=0.03, depth=1.6, location=(0.0, 0.0, 5.8))
    finial = bpy.context.active_object
    finial.name = "Dome_Finial"
    finial.data.materials.append(brass_mat)

    export_glb("landmark_indo_saracenic_dome.glb")


def main():
    build_hindustan_ambassador_1987()
    build_bajaj_auto_1987()
    build_indo_saracenic_dome()
    print("[Marina Nights] All 1987 Madras GLB assets exported successfully.")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""
Marina Nights (1987 Madras) — Blender 4.x Procedural glTF 2.0 (.glb) Asset Exporter

Exports all 16 canonical 1:1 metric, Y-up, ground-pivoted (+Z forward) GLB meshes
(LOD0 + decimated LOD1 & LOD2) into /public/models/ with bevelled hard edges,
weighted normals, and PBR ORM material slots matching:
  - /public/models/manifest.json (version 3)
  - src/game/render/assetCatalog.ts
  - src/game/render/modelRegistry.ts
  - docs/SCALE_CONTRACT.md

Usage:
  Verify 1:1 parity with /public/models/manifest.json (plain Python 3, no Blender needed):
      python3 tools/blender/build_assets.py --verify-manifest

  List all 16 canonical asset IDs and target output paths:
      python3 tools/blender/build_assets.py --list

  Export all 16 assets (3 LODs each = 48 GLBs) inside headless Blender 4.0+:
      blender --background --python tools/blender/build_assets.py

  Export a single asset inside headless Blender:
      blender --background --python tools/blender/build_assets.py -- --only vehicle_ambassador

All exported assets are optional overrides: Marina Nights ships with deterministic
built-in Three.js procedural rigs so the game works 100% offline even without GLBs.
"""

import json
import math
import os
import sys

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUTPUT_DIR = os.path.join(ROOT_DIR, "public", "models")
MANIFEST_PATH = os.path.join(OUTPUT_DIR, "manifest.json")

# Canonical 16-asset table mirroring src/game/render/assetCatalog.ts & /public/models/manifest.json
ASSET_REGISTRY = [
    # --- 3 Characters (1.72m - 1.78m Y-up humanoid rigs with Hips / Head / hand_R nodes) ---
    {
        "id": "char_kai",
        "category": "character",
        "builder": "character",
        "dimensions": (0.56, 0.38, 1.78),
        "shirt": (0.14, 0.42, 0.54),
        "pants": (0.16, 0.18, 0.22),
        "skin": (0.48, 0.32, 0.22),
        "hair": (0.06, 0.05, 0.05),
        "has_cap": False,
        "required_nodes": ("hips", "head", "hand_r"),
    },
    {
        "id": "char_madras_citizen",
        "category": "character",
        "builder": "character",
        "dimensions": (0.54, 0.36, 1.72),
        "shirt": (0.86, 0.80, 0.68),
        "pants": (0.24, 0.26, 0.30),
        "skin": (0.44, 0.29, 0.19),
        "hair": (0.05, 0.05, 0.05),
        "has_cap": False,
        "required_nodes": ("hips", "head", "hand_r"),
    },
    {
        "id": "char_tn_police",
        "category": "character",
        "builder": "character",
        "dimensions": (0.56, 0.38, 1.78),
        "shirt": (0.64, 0.56, 0.38),
        "pants": (0.58, 0.50, 0.34),
        "skin": (0.46, 0.31, 0.21),
        "hair": (0.05, 0.05, 0.05),
        "has_cap": True,
        "required_nodes": ("hips", "head", "hand_r"),
    },
    # --- 12 1987 Madras Vehicles (real-world metric W x L x H, Y-up, +Z forward, grounded) ---
    {
        "id": "vehicle_ambassador",
        "category": "vehicle",
        "builder": "car_4w",
        "dimensions": (1.68, 4.32, 1.60),
        "body": (0.88, 0.86, 0.80),
        "cabin_ratio": 0.48,
        "cabin_offset": -0.18,
        "wheel_radius": 0.32,
        "required_nodes": ("body", "glass", "headlight", "brakelight", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"),
    },
    {
        "id": "vehicle_padmini",
        "category": "vehicle",
        "builder": "car_4w",
        "dimensions": (1.48, 3.94, 1.47),
        "body": (0.10, 0.11, 0.12),
        "roof_accent": (0.94, 0.74, 0.12),
        "cabin_ratio": 0.50,
        "cabin_offset": -0.12,
        "wheel_radius": 0.29,
        "required_nodes": ("body", "glass", "headlight", "brakelight", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"),
    },
    {
        "id": "vehicle_maruti800",
        "category": "vehicle",
        "builder": "car_4w",
        "dimensions": (1.41, 3.33, 1.41),
        "body": (0.76, 0.16, 0.16),
        "cabin_ratio": 0.58,
        "cabin_offset": -0.26,
        "wheel_radius": 0.26,
        "required_nodes": ("body", "glass", "headlight", "brakelight", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"),
    },
    {
        "id": "vehicle_bajaj_auto",
        "category": "vehicle",
        "builder": "auto_3w",
        "dimensions": (1.30, 2.63, 1.71),
        "body": (0.92, 0.72, 0.10),
        "wheel_radius": 0.22,
        "required_nodes": ("body", "headlight", "brakelight", "wheel_fl", "wheel_rl", "wheel_rr"),
    },
    {
        "id": "vehicle_chetak_scooter",
        "category": "vehicle",
        "builder": "bike_2w",
        "dimensions": (0.72, 1.82, 1.12),
        "body": (0.36, 0.56, 0.62),
        "wheel_radius": 0.21,
        "is_scooter": True,
        "required_nodes": ("body", "headlight", "brakelight", "wheel_fl", "wheel_rl"),
    },
    {
        "id": "vehicle_enfield_bullet",
        "category": "vehicle",
        "builder": "bike_2w",
        "dimensions": (0.78, 2.12, 1.16),
        "body": (0.09, 0.10, 0.11),
        "wheel_radius": 0.31,
        "is_scooter": False,
        "required_nodes": ("body", "headlight", "brakelight", "wheel_fl", "wheel_rl"),
    },
    {
        "id": "vehicle_contessa",
        "category": "vehicle",
        "builder": "car_4w",
        "dimensions": (1.70, 4.55, 1.42),
        "body": (0.14, 0.24, 0.36),
        "cabin_ratio": 0.44,
        "cabin_offset": -0.22,
        "wheel_radius": 0.31,
        "required_nodes": ("body", "glass", "headlight", "brakelight", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"),
    },
    {
        "id": "vehicle_police_jeep",
        "category": "vehicle",
        "builder": "car_4w",
        "dimensions": (1.66, 3.85, 1.88),
        "body": (0.60, 0.52, 0.34),
        "cabin_ratio": 0.56,
        "cabin_offset": -0.34,
        "wheel_radius": 0.36,
        "has_siren": True,
        "required_nodes": ("body", "glass", "headlight", "brakelight", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"),
    },
    {
        "id": "vehicle_mtc_bus",
        "category": "vehicle",
        "builder": "heavy_4w",
        "dimensions": (2.48, 9.60, 3.12),
        "body": (0.72, 0.14, 0.14),
        "stripe": (0.94, 0.88, 0.72),
        "wheel_radius": 0.48,
        "is_bus": True,
        "required_nodes": ("body", "glass", "headlight", "brakelight", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"),
    },
    {
        "id": "vehicle_tata_lorry",
        "category": "vehicle",
        "builder": "heavy_4w",
        "dimensions": (2.38, 7.40, 2.95),
        "body": (0.78, 0.44, 0.14),
        "stripe": (0.16, 0.42, 0.28),
        "wheel_radius": 0.46,
        "is_bus": False,
        "required_nodes": ("body", "glass", "headlight", "brakelight", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"),
    },
    {
        "id": "vehicle_swat_van",
        "category": "vehicle",
        "builder": "heavy_4w",
        "dimensions": (2.18, 5.80, 2.45),
        "body": (0.12, 0.16, 0.22),
        "stripe": (0.86, 0.76, 0.24),
        "wheel_radius": 0.42,
        "is_bus": True,
        "has_siren": True,
        "required_nodes": ("body", "glass", "headlight", "brakelight", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr"),
    },
    {
        "id": "vehicle_speedboat",
        "category": "vehicle",
        "builder": "boat",
        "dimensions": (2.10, 5.90, 1.25),
        "body": (0.90, 0.91, 0.92),
        "stripe": (0.10, 0.46, 0.64),
        "required_nodes": ("body", "glass"),
    },
    # --- 1 Modular Heritage Landmark ---
    {
        "id": "landmark_indo_saracenic_dome",
        "category": "landmark",
        "builder": "dome",
        "dimensions": (6.00, 6.00, 6.60),
        "required_nodes": ("dome_drum", "dome_cupola", "dome_finial"),
    },
]


def verify_manifest_parity() -> int:
    """Validates 100% 1:1 ID & LOD URL parity between ASSET_REGISTRY and /public/models/manifest.json."""
    if not os.path.exists(MANIFEST_PATH):
        print(f"[ERROR] Manifest not found at {MANIFEST_PATH}", file=sys.stderr)
        return 1

    with open(MANIFEST_PATH, "r", encoding="utf-8") as fh:
        manifest = json.load(fh)

    assets = manifest.get("assets", {})
    errors = []

    registry_ids = {spec["id"] for spec in ASSET_REGISTRY}
    manifest_ids = set(assets.keys())

    missing_in_manifest = sorted(registry_ids - manifest_ids)
    extra_in_manifest = sorted(manifest_ids - registry_ids)
    if missing_in_manifest:
        errors.append(f"Missing in manifest.json: {', '.join(missing_in_manifest)}")
    if extra_in_manifest:
        errors.append(f"Extra unbuilt entries in manifest.json: {', '.join(extra_in_manifest)}")

    orient = str(manifest.get("orientation", "")).lower()
    if "y-up" not in orient or "+z" not in orient or "ground" not in orient:
        errors.append(f"manifest.orientation must declare Y-up, +Z forward, ground-pivoted (got {orient!r})")
    if manifest.get("unitsPerMeter") != 13.5:
        errors.append(f"manifest.unitsPerMeter must be 13.5 (got {manifest.get('unitsPerMeter')!r})")

    for spec in ASSET_REGISTRY:
        aid = spec["id"]
        entry = assets.get(aid)
        if not entry:
            continue
        expected_urls = {
            "url": f"/models/{aid}_lod0.glb",
            "lod1Url": f"/models/{aid}_lod1.glb",
            "lod2Url": f"/models/{aid}_lod2.glb",
        }
        for key, exp_val in expected_urls.items():
            actual = entry.get(key)
            if actual != exp_val:
                errors.append(f"{aid}.{key}: expected {exp_val!r}, found {actual!r}")
        if entry.get("category") != spec["category"]:
            errors.append(f"{aid}.category: expected {spec['category']!r}, found {entry.get('category')!r}")
        if entry.get("scale") != 13.5:
            errors.append(f"{aid}.scale: expected 13.5, found {entry.get('scale')!r}")
        for req_meta in ("license", "author", "sourceUrl"):
            val = entry.get(req_meta)
            if not isinstance(val, str) or len(val.strip()) < 2:
                errors.append(f"{aid}.{req_meta}: missing required attribution/license metadata")
        if entry.get("available") is True:
            sha = entry.get("sha256")
            if not isinstance(sha, str) or len(sha) != 64 or any(c not in "0123456789abcdefABCDEF" for c in sha):
                errors.append(f"{aid}.sha256: available:true requires valid 64-char hex sha256 checksum")

    if errors:
        print("[Marina Nights] Manifest parity check FAILED:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    available_count = sum(1 for entry in assets.values() if entry.get("available") is True)
    print(
        f"[Marina Nights] Manifest parity OK: {len(ASSET_REGISTRY)}/{len(manifest_ids)} canonical assets "
        f"({len(ASSET_REGISTRY) * 3} LOD GLB slots, {available_count} marked available)."
    )
    return 0


def list_assets() -> int:
    for spec in ASSET_REGISTRY:
        aid = spec["id"]
        w, l, h = spec["dimensions"]
        print(
            f"  {aid:30s} [{spec['category']:9s}] {w:.2f}m x {l:.2f}m x {h:.2f}m -> "
            f"{aid}_lod0.glb, {aid}_lod1.glb, {aid}_lod2.glb"
        )
    return 0


# Allow plain Python 3 CLI inspection / CI validation without requiring Blender (`bpy`)
if "--verify-manifest" in sys.argv:
    sys.exit(verify_manifest_parity())
if "--list" in sys.argv:
    sys.exit(list_assets())

try:
    import bpy
except ImportError:
    print(
        "Run exports inside Blender:\n"
        "  blender --background --python tools/blender/build_assets.py\n"
        "Or verify manifest parity with plain Python 3:\n"
        "  python3 tools/blender/build_assets.py --verify-manifest"
    )
    sys.exit(0)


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


def add_box(name: str, location, scale, mat, bevel_width: float = 0.0, segments: int = 2):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    if bevel_width > 0.0:
        add_bevel_and_weighted_normals(obj, width=bevel_width, segments=segments)
    return obj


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
    """Exports canonical _lod0.glb, _lod1.glb, and _lod2.glb matching /public/models/manifest.json."""
    export_glb(f"{base_name}_lod0.glb")
    for suffix, ratio in (("lod1", lod1_ratio), ("lod2", lod2_ratio)):
        for obj in bpy.context.scene.objects:
            if obj.type == "MESH":
                dec = obj.modifiers.new(name=f"Decimate_{suffix}", type="DECIMATE")
                dec.ratio = ratio
        export_glb(f"{base_name}_{suffix}.glb")


def build_character_asset(spec: dict):
    """Articulated 1987 Madras humanoid mesh with canonical Hips / Head / hand_R binding nodes."""
    reset_scene()
    w, _d, h = spec["dimensions"]
    scale_h = h / 1.75

    shirt_mat = make_pbr_material("char_shirt", spec["shirt"], roughness=0.78, metallic=0.02)
    pants_mat = make_pbr_material("char_pants", spec["pants"], roughness=0.82, metallic=0.02)
    skin_mat = make_pbr_material("char_skin", spec["skin"], roughness=0.62, metallic=0.0)
    hair_mat = make_pbr_material("char_hair", spec["hair"], roughness=0.72, metallic=0.04)
    shoe_mat = make_pbr_material("char_shoes", (0.08, 0.07, 0.07), roughness=0.70, metallic=0.05)

    # Canonical root & attachment empties matching ModelRegistry bone lookups
    bpy.ops.object.empty_add(type="PLAIN_AXES", location=(0.0, 0.0, 0.94 * scale_h))
    hips = bpy.context.active_object
    hips.name = "Hips"

    # Torso & pelvis
    torso = add_box("Torso_Shirt", (0.0, 0.0, 1.18 * scale_h), (w * 0.72, 0.24, 0.52 * scale_h), shirt_mat, 0.03)
    pelvis = add_box("Pelvis_Pants", (0.0, 0.0, 0.88 * scale_h), (w * 0.64, 0.22, 0.18 * scale_h), pants_mat, 0.02)
    torso.parent = hips
    pelvis.parent = hips

    # Legs & shoes
    for side, sx in (("L", -0.11), ("R", 0.11)):
        leg = add_box(f"Leg_{side}", (sx, 0.0, 0.44 * scale_h), (0.15, 0.17, 0.76 * scale_h), pants_mat, 0.025)
        shoe = add_box(f"Shoe_{side}", (sx, 0.04, 0.05 * scale_h), (0.12, 0.25, 0.10 * scale_h), shoe_mat, 0.015)
        leg.parent = hips
        shoe.parent = hips

    # Arms + canonical hand_R socket for weapon mounting
    for side, sx in (("L", -w * 0.46), ("R", w * 0.46)):
        arm = add_box(f"Arm_{side}", (sx, 0.0, 1.16 * scale_h), (0.12, 0.13, 0.54 * scale_h), shirt_mat, 0.02)
        arm.parent = hips
        bpy.ops.object.empty_add(type="PLAIN_AXES", location=(sx, 0.02, 0.86 * scale_h))
        hand = bpy.context.active_object
        hand.name = f"hand_{side}"
        hand.parent = hips

    # Head & hair
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.115 * scale_h, location=(0.0, 0.0, 1.60 * scale_h))
    head = bpy.context.active_object
    head.name = "Head"
    head.data.materials.append(skin_mat)
    head.parent = hips

    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.122 * scale_h, location=(0.0, -0.015, 1.64 * scale_h))
    hair = bpy.context.active_object
    hair.name = "Hair"
    hair.scale = (1.0, 1.02, 0.82)
    bpy.ops.object.transform_apply(scale=True)
    hair.data.materials.append(hair_mat)
    hair.parent = head

    if spec.get("has_cap"):
        cap_mat = make_pbr_material("tn_police_cap", (0.58, 0.50, 0.34), roughness=0.72, metallic=0.05)
        cap = add_box("Police_Cap", (0.0, 0.02, 1.71 * scale_h), (0.24, 0.27, 0.08 * scale_h), cap_mat, 0.015)
        cap.parent = head

    export_with_lods(spec["id"])


def add_standard_lights(w: float, l: float, hl_z: float, bl_z: float, hl_mat, bl_mat, ind_mat):
    for side, sx in (("L", -w * 0.34), ("R", w * 0.34)):
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12,
            radius=min(0.11, w * 0.07),
            depth=0.07,
            location=(sx, l * 0.50, hl_z),
            rotation=(math.pi / 2.0, 0.0, 0.0),
        )
        hl = bpy.context.active_object
        hl.name = f"headlight_{side}"
        hl.data.materials.append(hl_mat)

        add_box(f"brakelight_{side}", (sx, -l * 0.50, bl_z), (w * 0.14, 0.07, 0.14), bl_mat)
        add_box(f"indicator_{side}", (sx * 1.18, l * 0.49, hl_z - 0.12), (0.10, 0.06, 0.08), ind_mat)


def add_wheels(wheel_specs, radius: float, width: float, rubber_mat, rim_mat):
    for w_name, wx, wy in wheel_specs:
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=18,
            radius=radius,
            depth=width,
            location=(wx, wy, radius),
            rotation=(0.0, math.pi / 2.0, 0.0),
        )
        wheel = bpy.context.active_object
        wheel.name = w_name
        wheel.data.materials.append(rubber_mat)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=12,
            radius=radius * 0.56,
            depth=width + 0.015,
            location=(wx, wy, radius),
            rotation=(0.0, math.pi / 2.0, 0.0),
        )
        hub = bpy.context.active_object
        hub.name = f"{w_name}_rim"
        hub.data.materials.append(rim_mat)
        hub.parent = wheel


def build_car_4w_asset(spec: dict):
    reset_scene()
    w, l, h = spec["dimensions"]
    wr = spec["wheel_radius"]

    body_mat = make_pbr_material("body_paint", spec["body"], roughness=0.24, metallic=0.18, coat=0.90)
    chrome_mat = make_pbr_material("chrome_trim", (0.86, 0.88, 0.90), roughness=0.14, metallic=0.95)
    glass_mat = make_pbr_material("glass_cabin", (0.06, 0.11, 0.15), roughness=0.06, metallic=0.1, coat=1.0)
    rubber_mat = make_pbr_material("tyre_rubber", (0.06, 0.06, 0.07), roughness=0.86, metallic=0.02)
    hl_mat = make_pbr_material("headlight_lens", (1.0, 0.95, 0.82), roughness=0.15, metallic=0.1)
    bl_mat = make_pbr_material("brakelight_lens", (0.78, 0.08, 0.12), roughness=0.18, metallic=0.1)
    ind_mat = make_pbr_material("indicator_lens", (0.95, 0.62, 0.10), roughness=0.20, metallic=0.1)

    lower_h = h * 0.44
    cabin_h = h * 0.42
    cabin_l = l * spec["cabin_ratio"]
    cabin_y = spec["cabin_offset"]

    add_box("body_chassis", (0.0, 0.0, wr + lower_h * 0.45), (w * 0.98, l * 0.98, lower_h), body_mat, 0.07, 3)

    roof_mat = (
        make_pbr_material("body_roof_accent", spec["roof_accent"], roughness=0.28, metallic=0.12, coat=0.75)
        if "roof_accent" in spec
        else body_mat
    )
    add_box("body_cabin", (0.0, cabin_y, wr + lower_h + cabin_h * 0.40), (w * 0.86, cabin_l, cabin_h), roof_mat, 0.10, 3)
    add_box("glass_windshield", (0.0, cabin_y, wr + lower_h + cabin_h * 0.38), (w * 0.88, cabin_l * 0.94, cabin_h * 0.68), glass_mat)

    for idx, y_pos in enumerate((l * 0.50, -l * 0.50)):
        add_box(f"chrome_bumper_{idx}", (0.0, y_pos, wr + 0.08), (w, 0.13, 0.13), chrome_mat, 0.02)

    add_standard_lights(w, l, wr + lower_h * 0.62, wr + lower_h * 0.62, hl_mat, bl_mat, ind_mat)

    if spec.get("has_siren"):
        red_mat = make_pbr_material("siren_red", (0.92, 0.12, 0.18), roughness=0.18)
        blue_mat = make_pbr_material("siren_blue", (0.12, 0.42, 0.95), roughness=0.18)
        add_box("siren_red", (-0.28, cabin_y + 0.25, h + 0.08), (0.32, 0.22, 0.14), red_mat, 0.02)
        add_box("siren_blue", (0.28, cabin_y + 0.25, h + 0.08), (0.32, 0.22, 0.14), blue_mat, 0.02)

    wx = w * 0.47
    wy = l * 0.30
    add_wheels(
        (("wheel_FL", -wx, wy), ("wheel_FR", wx, wy), ("wheel_RL", -wx, -wy), ("wheel_RR", wx, -wy)),
        wr,
        0.20,
        rubber_mat,
        chrome_mat,
    )

    export_with_lods(spec["id"])


def build_heavy_4w_asset(spec: dict):
    reset_scene()
    w, l, h = spec["dimensions"]
    wr = spec["wheel_radius"]

    body_mat = make_pbr_material("body_paint", spec["body"], roughness=0.34, metallic=0.14, coat=0.55)
    stripe_mat = make_pbr_material("body_stripe", spec["stripe"], roughness=0.40, metallic=0.10)
    chrome_mat = make_pbr_material("chrome_trim", (0.82, 0.84, 0.86), roughness=0.20, metallic=0.90)
    glass_mat = make_pbr_material("glass_windshield", (0.06, 0.11, 0.15), roughness=0.06, metallic=0.1, coat=1.0)
    rubber_mat = make_pbr_material("tyre_rubber", (0.06, 0.06, 0.07), roughness=0.86, metallic=0.02)
    hl_mat = make_pbr_material("headlight_lens", (1.0, 0.95, 0.82), roughness=0.15, metallic=0.1)
    bl_mat = make_pbr_material("brakelight_lens", (0.78, 0.08, 0.12), roughness=0.18, metallic=0.1)
    ind_mat = make_pbr_material("indicator_lens", (0.95, 0.62, 0.10), roughness=0.20, metallic=0.1)

    if spec.get("is_bus"):
        add_box("body_chassis", (0.0, 0.0, wr + (h - wr) * 0.50), (w * 0.96, l * 0.98, h - wr), body_mat, 0.08, 2)
        add_box("body_livery_stripe", (0.0, 0.0, wr + (h - wr) * 0.36), (w * 0.98, l * 0.985, 0.36), stripe_mat)
        add_box("glass_windshield", (0.0, 0.05, h * 0.68), (w * 0.975, l * 0.92, h * 0.28), glass_mat)
    else:
        # 1987 Tata 1210 Lorry: forward bonnet + cab + timber cargo deck
        cab_l = l * 0.30
        bed_l = l * 0.66
        add_box("body_chassis", (0.0, l * 0.32, wr + 1.05), (w * 0.92, cab_l, 2.05), body_mat, 0.07, 2)
        add_box("body_cargo_bed", (0.0, -l * 0.18, wr + 1.10), (w * 0.96, bed_l, 2.10), stripe_mat, 0.05, 2)
        add_box("glass_windshield", (0.0, l * 0.38, wr + 1.55), (w * 0.90, cab_l * 0.65, 0.72), glass_mat)

    add_standard_lights(w, l, wr + 0.45, wr + 0.45, hl_mat, bl_mat, ind_mat)

    if spec.get("has_siren"):
        red_mat = make_pbr_material("siren_red", (0.92, 0.12, 0.18), roughness=0.18)
        blue_mat = make_pbr_material("siren_blue", (0.12, 0.42, 0.95), roughness=0.18)
        add_box("siren_red", (-0.34, l * 0.32, h + 0.10), (0.36, 0.24, 0.16), red_mat, 0.02)
        add_box("siren_blue", (0.34, l * 0.32, h + 0.10), (0.36, 0.24, 0.16), blue_mat, 0.02)

    wx = w * 0.46
    wy = l * 0.30
    add_wheels(
        (("wheel_FL", -wx, wy), ("wheel_FR", wx, wy), ("wheel_RL", -wx, -wy), ("wheel_RR", wx, -wy)),
        wr,
        0.28,
        rubber_mat,
        chrome_mat,
    )

    export_with_lods(spec["id"])


def build_auto_3w_asset(spec: dict):
    """Bajaj RE 3-Wheeler Auto-Rickshaw (2.63m L x 1.30m W x 1.71m H), grounded at Z=0."""
    reset_scene()
    w, l, h = spec["dimensions"]
    wr = spec["wheel_radius"]

    yellow_mat = make_pbr_material("body_yellow", spec["body"], roughness=0.32, metallic=0.12, coat=0.75)
    canopy_mat = make_pbr_material("auto_canopy", (0.09, 0.10, 0.11), roughness=0.88, metallic=0.02)
    chrome_mat = make_pbr_material("chrome_trim", (0.82, 0.84, 0.86), roughness=0.18, metallic=0.90)
    rubber_mat = make_pbr_material("tyre_rubber", (0.06, 0.06, 0.07), roughness=0.86, metallic=0.02)
    hl_mat = make_pbr_material("headlight_lens", (1.0, 0.95, 0.82), roughness=0.15, metallic=0.1)
    bl_mat = make_pbr_material("brakelight_lens", (0.78, 0.08, 0.12), roughness=0.18, metallic=0.1)

    add_box("body_chassis", (0.0, -0.08, 0.56), (w * 0.98, l * 0.90, 0.62), yellow_mat, 0.07, 2)
    add_box("canopy_roof", (0.0, -0.18, h - 0.38), (w * 0.95, l * 0.80, 0.76), canopy_mat, 0.10, 2)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12, radius=0.10, depth=0.08, location=(0.0, l * 0.44, 0.72), rotation=(math.pi / 2.0, 0.0, 0.0)
    )
    hl = bpy.context.active_object
    hl.name = "headlight_C"
    hl.data.materials.append(hl_mat)

    for side, sx in (("L", -w * 0.36), ("R", w * 0.36)):
        add_box(f"brakelight_{side}", (sx, -l * 0.49, 0.66), (0.16, 0.06, 0.12), bl_mat)

    add_wheels(
        (("wheel_FL", 0.0, l * 0.38), ("wheel_RL", -w * 0.44, -l * 0.36), ("wheel_RR", w * 0.44, -l * 0.36)),
        wr,
        0.14,
        rubber_mat,
        chrome_mat,
    )

    export_with_lods(spec["id"])


def build_bike_2w_asset(spec: dict):
    """2-wheeler (Bajaj Chetak Scooter / Royal Enfield Bullet 350), grounded at Z=0."""
    reset_scene()
    w, l, h = spec["dimensions"]
    wr = spec["wheel_radius"]

    body_mat = make_pbr_material("body_paint", spec["body"], roughness=0.26, metallic=0.22, coat=0.80)
    chrome_mat = make_pbr_material("chrome_trim", (0.86, 0.88, 0.90), roughness=0.14, metallic=0.95)
    seat_mat = make_pbr_material("seat_vinyl", (0.10, 0.09, 0.09), roughness=0.78, metallic=0.02)
    rubber_mat = make_pbr_material("tyre_rubber", (0.06, 0.06, 0.07), roughness=0.86, metallic=0.02)
    hl_mat = make_pbr_material("headlight_lens", (1.0, 0.95, 0.82), roughness=0.15, metallic=0.1)
    bl_mat = make_pbr_material("brakelight_lens", (0.78, 0.08, 0.12), roughness=0.18, metallic=0.1)

    if spec.get("is_scooter"):
        add_box("body_chassis", (0.0, -0.18, 0.50), (0.48, l * 0.72, 0.46), body_mat, 0.06, 2)
        add_box("body_legshield", (0.0, l * 0.24, 0.64), (0.56, 0.14, 0.62), body_mat, 0.04, 2)
    else:
        add_box("body_chassis", (0.0, 0.05, 0.68), (0.34, l * 0.42, 0.34), body_mat, 0.06, 2)
        add_box("chrome_exhaust", (0.20, -0.24, 0.34), (0.09, l * 0.56, 0.09), chrome_mat, 0.015)

    add_box("seat_saddle", (0.0, -0.22, 0.80), (0.30, 0.68, 0.14), seat_mat, 0.03)
    add_box("handlebar", (0.0, l * 0.28, h - 0.14), (w * 0.92, 0.07, 0.06), chrome_mat, 0.01)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=12, radius=0.09, depth=0.10, location=(0.0, l * 0.36, h - 0.18), rotation=(math.pi / 2.0, 0.0, 0.0)
    )
    hl = bpy.context.active_object
    hl.name = "headlight_C"
    hl.data.materials.append(hl_mat)
    add_box("brakelight_C", (0.0, -l * 0.46, 0.66), (0.14, 0.07, 0.10), bl_mat)

    add_wheels(
        (("wheel_FL", 0.0, l * 0.34), ("wheel_RL", 0.0, -l * 0.34)),
        wr,
        0.12,
        rubber_mat,
        chrome_mat,
    )

    export_with_lods(spec["id"])


def build_boat_asset(spec: dict):
    """Bay of Bengal Smuggler Speedboat (5.90m L x 2.10m W x 1.25m H)."""
    reset_scene()
    w, l, h = spec["dimensions"]

    hull_mat = make_pbr_material("body_hull", spec["body"], roughness=0.22, metallic=0.10, coat=0.92)
    stripe_mat = make_pbr_material("body_stripe", spec["stripe"], roughness=0.25, metallic=0.12, coat=0.80)
    glass_mat = make_pbr_material("glass_windshield", (0.06, 0.14, 0.20), roughness=0.06, metallic=0.1, coat=1.0)
    deck_mat = make_pbr_material("deck_teak", (0.48, 0.31, 0.17), roughness=0.68, metallic=0.02)

    add_box("body_chassis", (0.0, 0.0, 0.42), (w * 0.94, l * 0.96, 0.72), hull_mat, 0.14, 3)
    add_box("body_stripe", (0.0, 0.0, 0.56), (w * 0.96, l * 0.92, 0.18), stripe_mat)
    add_box("deck_floor", (0.0, -0.35, 0.76), (w * 0.78, l * 0.58, 0.10), deck_mat)
    add_box("glass_windshield", (0.0, 0.85, h - 0.22), (w * 0.76, 0.42, 0.40), glass_mat)

    export_with_lods(spec["id"])


def build_indo_saracenic_dome(spec: dict):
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

    export_with_lods(spec["id"])


BUILDERS = {
    "character": build_character_asset,
    "car_4w": build_car_4w_asset,
    "heavy_4w": build_heavy_4w_asset,
    "auto_3w": build_auto_3w_asset,
    "bike_2w": build_bike_2w_asset,
    "boat": build_boat_asset,
    "dome": build_indo_saracenic_dome,
}


def main():
    if "--polish-custom" in sys.argv:
        custom_dir = os.path.join(OUTPUT_DIR, "custom")
        if os.path.isdir(custom_dir):
            for fname in sorted(os.listdir(custom_dir)):
                if fname.endswith(".glb"):
                    polish_custom_glb_in_blender(os.path.join(custom_dir, fname))
        return

    only_id = None
    if "--only" in sys.argv:
        idx = sys.argv.index("--only")
        if idx + 1 < len(sys.argv):
            only_id = sys.argv[idx + 1]

    selected = [s for s in ASSET_REGISTRY if only_id is None or s["id"] == only_id]
    if not selected:
        print(f"[Marina Nights] Unknown asset ID for --only: {only_id}", file=sys.stderr)
        sys.exit(1)

    for spec in selected:
        BUILDERS[spec["builder"]](spec)

    print(
        f"[Marina Nights] Exported {len(selected)} canonical 1987 Madras assets "
        f"({len(selected) * 3} GLB LOD files) into {OUTPUT_DIR}."
    )


if __name__ == "__main__":
    main()

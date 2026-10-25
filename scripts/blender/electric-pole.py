"""Parametric electric pole (BUILD_PLAN P3.7, GDD §13 "electric poles with sagging wires").

A 1990s Indian hill-town LT line pole: a tapered PCC (pre-stressed concrete) pole, a steel
angle-iron crossarm with two braces, porcelain pin insulators on the arm and one on the tip.
Units are metres; the base sits on the origin (Blender Z-up, exported Y-up). Deterministic: no
randomness, fixed object and material names.

Run: scripts/blender/run.sh scripts/blender/electric-pole.py out.glb [--height 8] [--arm 1.4] [--pins 3]
"""

import argparse
import math
import sys

import bmesh
import bpy


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--height", type=float, default=8.0, help="pole height above ground (m)")
    p.add_argument("--arm", type=float, default=1.4, help="crossarm length (m)")
    p.add_argument("--pins", type=int, default=3, help="pin insulators on the crossarm")
    return p.parse_args(argv)


def material(name, rgb, roughness, metallic=0.0):
    m = bpy.data.materials.new(name)
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return m


def mesh_object(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def box(name, size, center, mat, top_scale=(1.0, 1.0)):
    """An axis-aligned box; `top_scale` tapers the top face (a frustum)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        sx, sy = top_scale if v.co.z > 0 else (1.0, 1.0)
        v.co.x = v.co.x * size[0] * sx + center[0]
        v.co.y = v.co.y * size[1] * sy + center[1]
        v.co.z = v.co.z * size[2] + center[2]
    return mesh_object(name, bm, mat)


def cylinder(name, radius, depth, center, mat, segments=10):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=depth)
    bmesh.ops.translate(bm, verts=bm.verts, vec=center)
    return mesh_object(name, bm, mat)


def insulator(name, x, y, z, steel, porcelain):
    """A pin insulator: steel pin, two porcelain sheds and a crown with the wire groove."""
    parts = [
        cylinder(f"{name}_pin", 0.012, 0.12, (x, y, z + 0.06), steel, 8),
        cylinder(f"{name}_shed_lower", 0.055, 0.025, (x, y, z + 0.11), porcelain),
        cylinder(f"{name}_shed_upper", 0.045, 0.025, (x, y, z + 0.15), porcelain),
        cylinder(f"{name}_crown", 0.03, 0.06, (x, y, z + 0.195), porcelain),
    ]
    return parts


def vertex_color_material(name, roughness, metallic=0.0):
    """One material for many parts: its base colour comes from the `Col` colour attribute."""
    m = material(name, (1.0, 1.0, 1.0), roughness, metallic)
    tree = m.node_tree
    attr = tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    tree.links.new(attr.outputs["Color"], tree.nodes["Principled BSDF"].inputs["Base Color"])
    return m


def bake_colors(parts, shared, keep):
    """Moves each part's material colour into a `Col` attribute and gives it `shared` instead, so
    the joined vehicle is one draw (plus the parts whose materials are in `keep`, e.g. glass)."""
    for obj in parts:
        mat = obj.data.materials[0]
        if mat.name in keep:
            continue
        rgb = mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value
        attr = obj.data.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        for corner in attr.data:
            corner.color = (rgb[0], rgb[1], rgb[2], 1.0)
        obj.data.materials.clear()
        obj.data.materials.append(shared)


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)

    concrete = material("pole_concrete", (0.46, 0.46, 0.44), 0.92)
    steel = material("pole_steel", (0.12, 0.11, 0.10), 0.55, 0.85)
    porcelain = material("pole_porcelain", (0.82, 0.81, 0.77), 0.22)

    h = args.height
    # PCC poles taper from roughly 18 × 14 cm at the base to 10 × 8 cm at the top.
    parts = [box("pole", (0.18, 0.14, h), (0.0, 0.0, h / 2), concrete, top_scale=(0.10 / 0.18, 0.08 / 0.14))]
    arm_z = h - 0.35
    parts.append(box("crossarm", (args.arm, 0.06, 0.06), (0.0, 0.10, arm_z), steel))
    # Two braces from the pole, 0.6 m below the arm, up to the arm 0.45 m out on each side.
    brace_drop, brace_reach = 0.6, 0.45
    brace_len = math.hypot(brace_drop, brace_reach)
    # Rotating +Z about Y by θ points it at (sin θ, 0, cos θ): θ = atan2(reach, drop) per side.
    tilt = math.atan2(brace_reach, brace_drop)
    for side in (-1, 1):
        brace = box(f"brace_{'l' if side < 0 else 'r'}", (0.03, 0.03, brace_len), (0.0, 0.0, 0.0), steel)
        brace.location = (side * (0.05 + brace_reach) / 2, 0.08, arm_z - brace_drop / 2)
        brace.rotation_euler = (0.0, side * tilt, 0.0)
        parts.append(brace)
    if args.pins == 1:
        xs = [0.0]
    else:
        span = args.arm - 0.2
        xs = [-span / 2 + span * i / (args.pins - 1) for i in range(args.pins)]
    for i, x in enumerate(xs):
        parts += insulator(f"pin_{i}", x, 0.10, arm_z + 0.03, steel, porcelain)
    parts += insulator("pin_top", 0.0, 0.0, h, steel, porcelain)

    # One material for every part (colours in a vertex attribute): one draw per pole batch.
    bake_colors(parts, vertex_color_material("pole_paint", 0.8), set())
    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    pole = bpy.context.view_layer.objects.active
    pole.name = "electric_pole"
    pole.data.name = "electric_pole"

    bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        use_selection=False,
    )


main()

"""Low-poly 1990s Indian road vehicles (BUILD_PLAN P5.7, GDD §13 period props; fictional makes).

--kind truck: a short-nosed goods truck (the 1990s hill-road workhorse): a painted cab with a
bonnet, a wooden-sided body in painted bands, a tarpaulin-covered load, six wheels, and
"HORN OK PLEASE" across the tailgate.
--kind sedan: a boxy 1980s saloon: body, a tapered glasshouse, round headlamps, chrome bumpers.

Units are metres; the wheels stand on the origin plane and the vehicle faces −Y in Blender, so
+Z in glTF (three.js). Deterministic: fixed names, no randomness. One mesh per material.

Run: scripts/blender/run.sh scripts/blender/vehicle.py out.glb --kind truck|sedan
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
    p.add_argument("--kind", choices=["truck", "sedan"], required=True)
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


def box(name, size, center, mat, top_scale=(1.0, 1.0), top_shift=(0.0, 0.0)):
    """A box centred on `center`; `top_scale`/`top_shift` reshape the top face (x, y)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        top = v.co.z > 0
        sx, sy = top_scale if top else (1.0, 1.0)
        dx, dy = top_shift if top else (0.0, 0.0)
        v.co.x = v.co.x * size[0] * sx + center[0] + dx
        v.co.y = v.co.y * size[1] * sy + center[1] + dy
        v.co.z = v.co.z * size[2] + center[2]
    return mesh_object(name, bm, mat)


def wheel(name, x, y, radius, width, rubber, segments=12):
    """A wheel with its axle along X, standing on z = 0."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=width
    )
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot_y(math.pi / 2))
    bmesh.ops.translate(bm, verts=bm.verts, vec=(x, y, radius))
    return mesh_object(name, bm, rubber)


def disc(name, radius, depth, center, axis, mat, segments=10):
    """A short cylinder (lamp, hub) with its axis along 'x' or 'y'."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=depth
    )
    turn = rot_y(math.pi / 2) if axis == "x" else rot_x(math.pi / 2)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=turn)
    bmesh.ops.translate(bm, verts=bm.verts, vec=center)
    return mesh_object(name, bm, mat)


def rot_x(a):
    from mathutils import Matrix

    return Matrix.Rotation(a, 3, "X")


def rot_y(a):
    from mathutils import Matrix

    return Matrix.Rotation(a, 3, "Y")


def painted_text(name, text, size, center, mat, facing_y):
    """Flat lettering on a face square to Y: +1 faces +Y (the back), −1 faces −Y."""
    curve = bpy.data.curves.new(name, type="FONT")
    curve.body = text
    curve.size = size
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.extrude = 0.004
    # Few segments per glyph curve: the letters are seen from metres away.
    curve.resolution_u = 2
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    # Text lies in XY facing +Z, reading along +X: stand it up (+Y up becomes +Z) to face −Y,
    # and turn it half round to face +Y (reading along −X, as seen from behind).
    obj.rotation_euler = (math.pi / 2, 0.0, 0.0 if facing_y < 0 else math.pi)
    obj.location = center
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj.select_set(False)
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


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


def truck():
    paint = material("truck_paint", (0.62, 0.44, 0.14), 0.7)
    band_blue = material("truck_blue", (0.10, 0.22, 0.45), 0.65)
    band_red = material("truck_red", (0.55, 0.08, 0.06), 0.65)
    wood = material("truck_wood", (0.36, 0.24, 0.14), 0.85)
    tarp = material("truck_tarp", (0.12, 0.20, 0.17), 0.9)
    rubber = material("truck_rubber", (0.03, 0.03, 0.03), 0.9)
    steel = material("truck_steel", (0.18, 0.18, 0.17), 0.5, 0.7)
    glass = material("truck_glass", (0.04, 0.05, 0.06), 0.15)
    lamp = material("truck_lamp", (0.85, 0.82, 0.70), 0.2)

    parts = []
    # Chassis rails and the fuel tank.
    parts.append(box("chassis", (1.0, 7.6, 0.25), (0.0, -0.3, 0.75), steel))
    parts.append(box("tank", (0.45, 0.9, 0.45), (-0.95, -1.6, 0.75), steel))
    # Bonnet (the short nose) and the cab, its roof sloping back a little.
    parts.append(box("bonnet", (1.7, 1.0, 0.95), (0.0, -4.35, 1.45), paint, top_scale=(0.95, 0.9)))
    parts.append(box("grille", (1.2, 0.04, 0.6), (0.0, -4.86, 1.4), steel))
    parts.append(box("bumper", (2.3, 0.18, 0.22), (0.0, -4.95, 0.85), steel))
    parts.append(box("cab", (2.3, 1.75, 1.75), (0.0, -2.95, 2.0), paint, top_scale=(0.97, 0.85), top_shift=(0.0, 0.12)))
    parts.append(box("windscreen", (2.0, 0.05, 0.75), (0.0, -3.82, 2.35), glass, top_scale=(1.0, 1.0), top_shift=(0.0, 0.1)))
    for side in (-1, 1):
        parts.append(box(f"door_glass_{side}", (0.04, 0.8, 0.55), (side * 1.16, -2.95, 2.35), glass))
        parts.append(disc(f"headlamp_{side}", 0.13, 0.08, (side * 0.62, -4.88, 1.62), "y", lamp))
        parts.append(box(f"mirror_{side}", (0.06, 0.08, 0.32), (side * 1.38, -3.7, 2.3), steel))
    # A red band and a blue band round the cab: the painted look.
    parts.append(box("cab_band", (2.32, 1.77, 0.18), (0.0, -2.95, 1.35), band_red))
    # The body: floor, wooden sides in painted bands, and the tailgate.
    parts.append(box("bed_floor", (2.4, 5.3, 0.12), (0.0, 0.55, 1.3), wood))
    # Cross-members between the chassis rails and the body.
    parts.append(box("subframe", (1.1, 5.2, 0.38), (0.0, 0.55, 1.05), steel))
    for side in (-1, 1):
        parts.append(box(f"side_low_{side}", (0.08, 5.3, 0.55), (side * 1.18, 0.55, 1.65), band_blue))
        parts.append(box(f"side_high_{side}", (0.08, 5.3, 0.55), (side * 1.18, 0.55, 2.2), wood))
    parts.append(box("front_board", (2.4, 0.08, 1.6), (0.0, -2.05, 2.1), band_blue))
    parts.append(box("tailgate_low", (2.4, 0.08, 0.55), (0.0, 3.17, 1.65), band_red))
    parts.append(box("tailgate_high", (2.4, 0.08, 0.55), (0.0, 3.17, 2.2), paint))
    # The load under a tarpaulin, a soft hump above the sides.
    parts.append(box("load", (2.2, 4.8, 1.1), (0.0, 0.5, 2.05), tarp, top_scale=(0.82, 0.92)))
    # Six wheels: steered fronts, doubled rears.
    for side in (-1, 1):
        parts.append(wheel(f"wheel_front_{side}", side * 0.95, -3.55, 0.5, 0.3, rubber))
        parts.append(wheel(f"wheel_rear_a_{side}", side * 0.85, 1.4, 0.5, 0.5, rubber))
        parts.append(wheel(f"wheel_rear_b_{side}", side * 0.85, 2.45, 0.5, 0.5, rubber))
        parts.append(box(f"mudflap_{side}", (0.5, 0.03, 0.5), (side * 0.85, 3.05, 0.55), rubber))
    # Painted on the tailgate, as on every truck on the hill roads.
    parts.append(painted_text("horn_ok_please", "HORN OK PLEASE", 0.26, (0.0, 3.215, 2.2), band_red, 1))
    return parts


def sedan():
    paint = material("sedan_paint", (0.42, 0.12, 0.10), 0.55, 0.1)
    chrome = material("sedan_chrome", (0.55, 0.55, 0.52), 0.35, 0.9)
    glass = material("sedan_glass", (0.05, 0.06, 0.07), 0.12)
    rubber = material("sedan_rubber", (0.03, 0.03, 0.03), 0.9)
    lamp = material("sedan_lamp", (0.85, 0.82, 0.70), 0.2)

    parts = []
    # Lower body: a long box, the bonnet and boot lids a little lower than the waist.
    parts.append(box("body", (1.6, 4.2, 0.6), (0.0, 0.0, 0.68), paint, top_scale=(0.98, 0.99)))
    # The glasshouse: tapered in plan and sloped front and back.
    parts.append(box("cabin", (1.5, 2.0, 0.55), (0.0, 0.15, 1.25), glass, top_scale=(0.86, 0.72), top_shift=(0.0, 0.05)))
    parts.append(box("roof", (1.3, 1.45, 0.05), (0.0, 0.18, 1.53), paint))
    # Pillars between the windows, in body colour.
    for y in (-0.82, 0.15, 1.1):
        for side in (-1, 1):
            parts.append(box(f"pillar_{y}_{side}", (0.05, 0.08, 0.5), (side * 0.7, y, 1.25), paint))
    for end, y in (("front", -2.13), ("rear", 2.13)):
        parts.append(box(f"bumper_{end}", (1.7, 0.1, 0.14), (0.0, y, 0.45), chrome))
    parts.append(box("grille", (1.0, 0.04, 0.22), (0.0, -2.11, 0.75), chrome))
    for side in (-1, 1):
        parts.append(disc(f"headlamp_{side}", 0.1, 0.06, (side * 0.6, -2.11, 0.78), "y", lamp))
        parts.append(box(f"taillamp_{side}", (0.22, 0.04, 0.12), (side * 0.6, 2.11, 0.8), lamp))
        parts.append(wheel(f"wheel_front_{side}", side * 0.7, -1.3, 0.32, 0.2, rubber))
        parts.append(wheel(f"wheel_rear_{side}", side * 0.7, 1.3, 0.32, 0.2, rubber))
    return parts


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = truck() if args.kind == "truck" else sedan()
    # Painted parts share one material (their colours in a vertex attribute); glass stays apart.
    shared = vertex_color_material(f"{args.kind}_paint_all", 0.7)
    bake_colors(parts, shared, {f"{args.kind}_glass"})

    # Bake transforms, then join by material: one mesh (and one draw) per material.
    by_material = {}
    for obj in parts:
        by_material.setdefault(obj.data.materials[0].name, []).append(obj)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    joined = []
    for name, objs in sorted(by_material.items()):
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        merged = bpy.context.view_layer.objects.active
        merged.name = f"{args.kind}_{name.split('_', 1)[1]}"
        merged.data.name = merged.name
        joined.append(merged)
    # Parent every part under one root, so the glb is a single object.
    root = bpy.data.objects.new(args.kind, None)
    bpy.context.collection.objects.link(root)
    for obj in joined:
        obj.parent = root

    bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        use_selection=False,
    )


if __name__ == "__main__":
    main()

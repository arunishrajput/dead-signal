"""Low-poly 1990s Indian road vehicles (BUILD_PLAN P5.7, GDD §13 period props; fictional makes).

--kind truck: a short-nosed goods truck (the 1990s hill-road workhorse): a painted cab with a
bonnet, a wooden-sided body in painted bands, a tarpaulin-covered load, six wheels, and
"HORN OK PLEASE" across the tailgate.
--kind sedan: a boxy 1980s saloon: body, a tapered glasshouse, round headlamps, chrome bumpers.
--kind bus (P16.2): the last bus down from Kalaghat, a boxy 1980s full-front hill-route bus of a
fictional operator: cream and maroon panels, a window band (some panes slid open), the destination
box over the windscreen (the bus stand prefab paints its board), the passenger door open behind
the left front wheel with its steps, 2 + 2 seats inside, luggage lashed on the roof rack and a
ladder up the back. Built with `props.py`'s `Kit`, so its materials are the props' shared surfaces
(`paint`, `metal`, `concrete` for the tyres, `glass`) and it merges into a POI's prop batches
instead of adding draws of its own.

Units are metres; the wheels stand on the origin plane and the vehicle faces −Y in Blender, so
+Z in glTF (three.js). Deterministic: fixed names, no randomness. One mesh per material.

Run: scripts/blender/run.sh scripts/blender/vehicle.py out.glb --kind truck|sedan|bus
"""

import argparse
import math
import os
import sys

import bmesh
import bpy


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--kind", choices=["truck", "sedan", "bus"], required=True)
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


def bus(k, P):
    """The bus (9.6 × 2.44 m, 2.95 m to the top of the luggage): `k` is a `props.Kit`, `P` the
    `props` module (its geometry helpers). The passenger door is on the left (+X, the kerb side
    of a left-hand-traffic road), behind the front wheel; the floor is 0.95 m up, the seats' tops
    0.45 m above it (seat middles at x ±0.48 and ±0.92, rows at y −1.15 + 0.75 i)."""
    box, rod, lathe, at = P.box, P.rod, P.lathe, P.at
    L, HW = 9.6, 1.22
    HL = L / 2
    cream, maroon = (0.34, 0.28, 0.17), (0.2, 0.025, 0.02)
    dark, roof_c = (0.03, 0.028, 0.025), (0.32, 0.32, 0.3)
    seat_c, frame_c = (0.035, 0.085, 0.06), (0.05, 0.05, 0.048)
    chrome, rack_c, tyre = (0.36, 0.36, 0.34), (0.12, 0.12, 0.11), (0.02, 0.02, 0.02)
    floor_z = 0.95
    door = (-2.4, -1.6)
    # The underbody between the wheels, and the floor (a rubber mat).
    k.add(box((2.0, L - 0.8, 0.3), (0.0, 0.0, 0.55)), "paint", dark)
    k.add(box((2 * HW - 0.08, L - 0.1, 0.05), (0.0, 0.0, floor_z - 0.025)), "paint", (0.05, 0.045, 0.04))

    # The skirt below the windows: cream panels with a maroon band, cut round the wheel arches
    # (front axle y −3.0, rear y 2.4) and, on the left, for the door.
    arches = ((-3.6, -2.4), (1.8, 3.0))
    for side in (-1, 1):
        x = side * (HW - 0.02)
        cuts = sorted([*arches, door] if side > 0 else list(arches))
        edges = [-HL]
        for a, b in cuts:
            edges += [a, b]
        edges.append(HL)
        for i in range(0, len(edges), 2):
            y0, y1 = edges[i], edges[i + 1]
            if y1 - y0 > 1e-6:
                k.add(box((0.04, y1 - y0, 0.7), (x, (y0 + y1) / 2, 0.9)), "paint", cream)
                k.add(box((0.012, y1 - y0, 0.2), (x + side * 0.024, (y0 + y1) / 2, 0.95)), "paint", maroon)
        for a, b in arches:
            k.add(box((0.04, b - a, 0.15), (x, (a + b) / 2, 1.175)), "paint", cream)
            # The arch's dark wheel-house behind the tyre.
            k.add(box((0.3, b - a, 0.04), (side * (HW - 0.17), (a + b) / 2, 1.1)), "paint", dark)
        # The upper band (maroon: the operator's name is painted on it by the prefab) and the
        # waist and cant rails.
        k.add(box((0.04, L, 0.35), (x, 0.0, 2.325)), "paint", maroon)
        waist = [(-HL, door[0]), (door[1], HL)] if side > 0 else [(-HL, HL)]
        for y0, y1 in waist:
            k.add(box((0.05, y1 - y0, 0.05), (x, (y0 + y1) / 2, 1.25)), "paint", cream)
        k.add(box((0.05, L, 0.04), (x, 0.0, 2.15)), "paint", cream)
        # A guard rail across the windows at elbow height.
        for y0, y1 in waist:
            k.add(rod((x + side * 0.03, y0 + 0.05, 1.55), (x + side * 0.03, y1 - 0.05, 1.55), 0.012, 4), "metal", chrome)

    # The window band: pillars, panes; some panes slid down (open), so the seats show.
    sides = {
        -1: [-4.75, -3.8, -2.85, -1.9, -0.95, 0.0, 0.95, 1.9, 2.85, 3.8, 4.75],
        1: [-4.75, -3.6, -2.45, -1.55, -0.5, 0.55, 1.6, 2.65, 3.7, 4.75],
    }
    opened = {-1: {2, 5, 6, 8}, 1: {3, 5, 6}}
    for side, ys in sides.items():
        x = side * (HW - 0.02)
        for y in ys:
            z0 = 0.55 if side > 0 and y in (-2.45, -1.55) else 1.25
            k.add(box((0.05, 0.1, 2.15 - z0), (x, y, (z0 + 2.15) / 2)), "paint", cream)
        for i, (y0, y1) in enumerate(zip(ys, ys[1:])):
            if side > 0 and (y0, y1) == (-2.45, -1.55):
                continue  # the doorway
            w = y1 - y0 - 0.1
            xg = side * (HW - 0.035)
            if i in opened[side]:
                k.add(box((0.01, w, 0.34), (xg, (y0 + y1) / 2, 1.97)), "glass")
            else:
                k.add(box((0.01, w, 0.88), (xg, (y0 + y1) / 2, 1.7)), "glass")

    # The front: the windscreen in two panes, the destination box over it (its face at
    # y −4.86), round headlamps, the grille and the bumper, wipers, mirrors on their arms.
    fy = -HL + 0.02
    k.add(box((2 * HW, 0.04, 0.75), (0.0, fy, 0.925)), "paint", cream)
    k.add(box((2 * HW + 0.012, 0.012, 0.2), (0.0, fy - 0.024, 0.95)), "paint", maroon)
    k.add(box((2 * HW, 0.04, 0.38), (0.0, fy, 2.31)), "paint", maroon)
    k.add(box((1.7, 0.06, 0.3), (0.0, -HL - 0.03, 2.31)), "paint", dark)
    for x in (-1.17, 0.0, 1.17):
        k.add(box((0.1 if x else 0.08, 0.06, 0.82), (x, fy, 1.71)), "paint", cream)
    for sx in (-1, 1):
        k.add(box((1.04, 0.012, 0.8), (sx * 0.58, fy + 0.01, 1.71)), "glass")
        k.add(lathe([(0.0, 0.0), (0.11, 0.0), (0.11, 0.05), (0.0, 0.06)], 8), "paint", (0.55, 0.52, 0.42), matrix=at(sx * 0.82, -HL - 0.01, 0.75, rx=math.pi / 2))
        k.add(box((0.14, 0.03, 0.07), (sx * 0.82, -HL - 0.01, 0.58 + 0.02)), "paint", (0.45, 0.2, 0.02))
        k.add(box((0.5, 0.015, 0.02), (sx * 0.5, fy - 0.03, 1.34)), "metal", rack_c, matrix=at(rz=0.0))
        k.add(rod((sx * 1.2, -HL + 0.2, 2.1), (sx * 1.42, -HL + 0.05, 2.12), 0.012, 4), "metal", rack_c)
        k.add(box((0.05, 0.16, 0.3), (sx * 1.44, -HL + 0.05, 1.98)), "paint", dark)
    k.add(box((0.9, 0.03, 0.26), (0.0, -HL - 0.01, 0.92)), "metal", rack_c)
    k.add(box((2.5, 0.16, 0.18), (0.0, -HL - 0.06, 0.55)), "metal", chrome)

    # The back: panel, rear window, tail lamps, bumper, and the ladder up to the roof rack.
    ry = HL - 0.02
    k.add(box((2 * HW, 0.04, 0.95), (0.0, ry, 1.025)), "paint", cream)
    k.add(box((2 * HW + 0.012, 0.012, 0.2), (0.0, ry + 0.024, 0.95)), "paint", maroon)
    k.add(box((2 * HW, 0.04, 0.4), (0.0, ry, 2.3)), "paint", maroon)
    k.add(box((2 * HW - 0.3, 0.012, 0.58), (0.0, ry, 1.8)), "glass")
    for sx in (-1, 1):
        k.add(box((0.15, 0.05, 0.6), (sx * 1.07, ry, 1.8)), "paint", cream)
        k.add(box((0.16, 0.03, 0.1), (sx * 1.0, HL + 0.01, 0.8)), "paint", (0.3, 0.02, 0.015))
    k.add(box((2.44, 0.12, 0.16), (0.0, HL + 0.05, 0.55)), "metal", rack_c)
    for x in (-0.85, -0.55):
        k.add(rod((x, HL + 0.07, 0.75), (x, HL + 0.07, 2.85), 0.016, 5), "metal", rack_c)
    for z in P.linspace(0.95, 2.75, 7):
        k.add(rod((-0.85, HL + 0.07, z), (-0.55, HL + 0.07, z), 0.012, 4), "metal", rack_c)

    # The roof, crowned a little, and its luggage rack: rails on posts, the passengers' things
    # lashed on top (two tin trunks, a bundle, a bedroll, a tarpaulin over a pile).
    k.add(box((2 * HW, L, 0.1), (0.0, 0.0, 2.55), top_scale=(0.94, 0.985)), "paint", roof_c)
    for sx in (-1, 1):
        k.add(rod((sx * 1.05, -3.5, 2.85), (sx * 1.05, 4.2, 2.85), 0.018, 5), "metal", rack_c)
    for i, y in enumerate(P.linspace(-3.5, 4.2, 6)):
        k.add(rod((-1.05, y, 2.85), (1.05, y, 2.85), 0.014, 4), "metal", rack_c)
        if i in (0, 5):
            for sx in (-1, 1):
                k.add(rod((sx * 1.05, y, 2.6), (sx * 1.05, y, 2.85), 0.014, 4), "metal", rack_c)
    k.add(box((0.75, 0.45, 0.4), (0.35, -1.6, 2.8)), "paint", (0.03, 0.08, 0.06))
    k.add(box((0.7, 0.42, 0.36), (-0.4, 2.5, 2.78)), "paint", (0.04, 0.06, 0.12))
    k.add(box((0.85, 0.65, 0.42), (-0.35, 0.1, 2.81), top_scale=(0.8, 0.85)), "paint", (0.3, 0.24, 0.14))
    k.add(rod((-0.05, 1.35, 2.78), (0.85, 1.35, 2.78), 0.17, 8), "paint", (0.26, 0.08, 0.06))
    k.add(box((1.6, 1.3, 0.5), (0.05, 3.55, 2.85), top_scale=(0.85, 0.8)), "paint", (0.06, 0.09, 0.08))

    # The doorway: two steps up to the floor, a grab rail, the folding door folded back.
    k.add(box((0.15, 0.8, 0.06), (HW - 0.08, -2.0, 0.39)), "paint", dark)
    k.add(box((0.02, 0.8, 0.27), (HW - 0.16, -2.0, 0.555)), "paint", dark)
    k.add(box((0.2, 0.8, 0.06), (HW - 0.26, -2.0, 0.66)), "paint", dark)
    k.add(box((0.02, 0.8, 0.26), (HW - 0.36, -2.0, 0.82)), "paint", dark)
    k.add(rod((HW - 0.12, -1.62, 0.8), (HW - 0.12, -1.62, 2.05), 0.016, 5), "metal", chrome)
    k.add(box((0.38, 0.05, 1.5), (HW - 0.24, -2.36, 1.4)), "paint", cream)
    k.add(box((0.3, 0.012, 0.5), (HW - 0.24, -2.33, 1.78)), "glass")

    # Inside: the driver's place (right-hand drive) by the engine's cowl, then 2 + 2 seats in
    # green rexine, and a bench across the back.
    k.add(box((2 * HW - 0.1, 0.35, 0.28), (0.0, -HL + 0.22, floor_z + 0.42)), "paint", dark)
    k.add(box((0.8, 1.0, 0.55), (0.15, -3.95, floor_z + 0.27)), "paint", (0.07, 0.07, 0.065))
    k.add(box((0.5, 0.45, 0.1), (-0.7, -3.55, floor_z + 0.4)), "paint", seat_c)
    k.add(box((0.5, 0.07, 0.55), (-0.7, -3.3, floor_z + 0.72)), "paint", seat_c)
    k.add(rod((-0.7, -4.0, floor_z), (-0.7, -4.25, floor_z + 0.8), 0.03, 5), "metal", rack_c)
    wheel_path = [(0.22 * math.cos(a), 0.22 * math.sin(a), 0.0) for a in P.linspace(0.0, 2 * math.pi, 11)[:-1]]
    k.add(P.sweep(wheel_path, P.circle(0.018, 3), closed=True), "paint", dark, matrix=at(-0.7, -4.25, floor_z + 0.85, rx=math.radians(55)))

    def seat(cx, y, width):
        k.add(box((width, 0.44, 0.1), (cx, y, floor_z + 0.4)), "paint", seat_c)
        k.add(box((width, 0.07, 0.52), (cx, y + 0.24, floor_z + 0.71), top_shift=(0.0, 0.06)), "paint", seat_c)
        k.add(box((0.05, 0.38, 0.35), (cx - math.copysign(width / 2 - 0.03, cx or 1.0), y, floor_z + 0.175)), "paint", frame_c)

    seat(-0.7, -1.9, 0.88)
    for i in range(7):
        y = -1.15 + 0.75 * i
        seat(-0.7, y, 0.88)
        seat(0.7, y, 0.88)
    seat(0.0, 4.2, 2 * HW - 0.12)

    # Wheels: single fronts, doubled rears (one wide tyre), hubs.
    tyre_profile = [(0.0, -0.5), (0.4, -0.5), (0.5, -0.42), (0.5, 0.42), (0.4, 0.5), (0.0, 0.5)]
    for sx in (-1, 1):
        for y, x, w in ((-3.0, 1.0, 0.28), (2.4, 0.88, 0.5)):
            prof = [(r, z * w) for r, z in tyre_profile]
            k.add(lathe(prof, 12), "concrete", tyre, smooth=True, matrix=at(sx * x, y, 0.5, ry=math.pi / 2))
            k.add(lathe([(0.0, 0.0), (0.24, 0.0), (0.2, 0.03), (0.0, 0.04)], 8), "metal", rack_c, matrix=at(sx * (x + w / 2), y, 0.5, ry=sx * math.pi / 2))
        k.add(box((0.5, 0.03, 0.45), (sx * 0.9, 3.1, 0.42)), "concrete", tyre)


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if args.kind == "bus":
        # The bus is built with the props' kit: shared surface names, one mesh per surface.
        sys.dont_write_bytecode = True
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import props

        kit = props.Kit("bus")
        bus(kit, props)
        kit.finish()
        export(args.out)
        return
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
    export(args.out)


def export(out):
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        use_selection=False,
    )


if __name__ == "__main__":
    main()

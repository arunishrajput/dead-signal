"""The Prologue's and Night 1's props (BUILD_PLAN P16.1, P16.3; GDD §4, §13 period props;
fictional makes).

--kind jeep: Vikram's borrowed station jeep, a boxy 1990s hill jeep in government white with a
blue band, a khaki canvas hood, a flat bonnet, round headlamps, a slotted grille and a spare wheel
on the tailgate.
--kind barricade: a roadworks barricade, a striped red-and-white board on two wooden A-frames with
a lower rail (the landslide closure on the old highway).
--kind gate: the relay station's double gate, square-tube frames with vertical bars in faded green
paint gone to rust, chained shut at the middle with a padlock (Night 1).

Units are metres; things stand on the origin plane and face −Y in Blender, so +Z in glTF (three.js).
Deterministic: fixed names, no randomness. Painted parts share one vertex-coloured material, so
each prop is one or two draws. Built on `vehicle.py`'s helpers.

Run: scripts/blender/run.sh scripts/blender/props-prologue.py out.glb --kind jeep|barricade
"""

import argparse
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
from vehicle import (  # noqa: E402
    bake_colors,
    box,
    disc,
    material,
    vertex_color_material,
    wheel,
)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--kind", choices=["jeep", "barricade", "gate"], required=True)
    return p.parse_args(argv)


def jeep():
    paint = material("jeep_paint", (0.74, 0.74, 0.70), 0.6)
    band = material("jeep_band", (0.10, 0.22, 0.45), 0.6)
    canvas = material("jeep_canvas", (0.33, 0.31, 0.21), 0.95)
    steel = material("jeep_steel", (0.16, 0.16, 0.15), 0.5, 0.7)
    rubber = material("jeep_rubber", (0.03, 0.03, 0.03), 0.9)
    glass = material("jeep_glass", (0.04, 0.05, 0.06), 0.15)
    lamp = material("jeep_lamp", (0.80, 0.78, 0.66), 0.25)

    parts = []
    # Ladder chassis under everything.
    parts.append(box("chassis", (1.1, 3.6, 0.22), (0.0, -0.1, 0.52), steel))
    # The tub: the body from the windscreen back, open at the top under the hood.
    parts.append(box("tub", (1.62, 2.35, 0.72), (0.0, 0.55, 0.98), paint))
    parts.append(box("band", (1.64, 2.37, 0.12), (0.0, 0.55, 1.12), band))
    # The bonnet, a flat box a little narrower on top, and the front wings over the wheels.
    parts.append(box("bonnet", (1.4, 1.3, 0.52), (0.0, -1.27, 1.06), paint, top_scale=(0.94, 0.97)))
    for side in (-1, 1):
        parts.append(box(f"wing_{side}", (0.26, 1.0, 0.1), (side * 0.76, -1.25, 0.98), paint))
        parts.append(disc(f"headlamp_{side}", 0.11, 0.08, (side * 0.5, -1.94, 1.08), "y", lamp))
        parts.append(box(f"mirror_{side}", (0.05, 0.07, 0.18), (side * 0.86, -0.66, 1.56), steel))
        parts.append(box(f"step_{side}", (0.18, 0.7, 0.04), (side * 0.9, -0.2, 0.55), steel))
    # The grille: a dark panel with vertical slots (raised bars) between the lamps.
    parts.append(box("grille", (0.66, 0.04, 0.42), (0.0, -1.93, 1.02), steel))
    for i in range(7):
        x = -0.27 + i * 0.09
        parts.append(box(f"slot_{i}", (0.035, 0.03, 0.38), (x, -1.955, 1.02), paint))
    parts.append(box("bumper_front", (1.7, 0.12, 0.14), (0.0, -2.0, 0.66), steel))
    parts.append(box("bumper_rear", (1.7, 0.12, 0.14), (0.0, 1.76, 0.66), steel))
    # The windscreen in its frame, raked back a little.
    parts.append(box("screen_frame", (1.54, 0.06, 0.56), (0.0, -0.64, 1.62), paint, top_shift=(0.0, 0.07)))
    parts.append(box("windscreen", (1.38, 0.07, 0.44), (0.0, -0.645, 1.62), glass, top_shift=(0.0, 0.07)))
    # The canvas hood over the tub, with a small rear window.
    parts.append(box("hood", (1.6, 2.2, 0.62), (0.0, 0.6, 1.66), canvas, top_scale=(0.97, 0.99)))
    parts.append(box("rear_window", (0.7, 0.03, 0.22), (0.0, 1.71, 1.72), glass))
    # The spare wheel on the tailgate (axle along Y) and the four road wheels.
    parts.append(disc("spare", 0.34, 0.2, (0.0, 1.86, 1.02), "y", rubber, segments=12))
    for side in (-1, 1):
        parts.append(wheel(f"wheel_front_{side}", side * 0.72, -1.25, 0.36, 0.22, rubber))
        parts.append(wheel(f"wheel_rear_{side}", side * 0.72, 1.05, 0.36, 0.22, rubber))
    return parts, {"jeep_glass"}


def barricade():
    red = material("barricade_red", (0.58, 0.07, 0.05), 0.7)
    white = material("barricade_white", (0.80, 0.79, 0.74), 0.7)
    wood = material("barricade_wood", (0.30, 0.22, 0.14), 0.9)

    parts = []
    # The board: 2 m of alternating red and white panels, 0.26 m tall, 1 m up.
    panels = 8
    width = 2.0
    for i in range(panels):
        x = -width / 2 + (i + 0.5) * width / panels
        mat = red if i % 2 == 0 else white
        parts.append(box(f"panel_{i}", (width / panels, 0.035, 0.26), (x, 0.0, 0.92), mat, top_shift=(0.05, 0.0)))
    # A lower rail, white.
    parts.append(box("rail", (1.9, 0.03, 0.09), (0.0, 0.0, 0.42), white))
    # Two A-frames: a pair of splayed legs each end, a cross-tie between them.
    for side in (-1, 1):
        x = side * 0.82
        for lean in (-1, 1):
            parts.append(box(f"leg_{side}_{lean}", (0.06, 0.05, 1.1), (x, lean * 0.18, 0.52), wood, top_shift=(0.0, -lean * 0.17)))
        parts.append(box(f"tie_{side}", (0.05, 0.42, 0.05), (x, 0.0, 0.18), wood))
    return parts, set()


def gate():
    paint = material("gate_paint", (0.16, 0.24, 0.17), 0.75, 0.3)
    rust = material("gate_rust", (0.30, 0.14, 0.07), 0.9, 0.2)
    chain = material("gate_chain", (0.22, 0.21, 0.20), 0.5, 0.8)
    brass = material("gate_brass", (0.55, 0.42, 0.18), 0.4, 0.8)

    parts = []
    leaf_w, height, tube, bar = 2.55, 2.1, 0.06, 0.022
    for side in (-1, 1):
        cx = side * (leaf_w / 2 + 0.01)
        # The frame: two stiles, top, mid and bottom rails.
        for x in (cx - leaf_w / 2 + tube / 2, cx + leaf_w / 2 - tube / 2):
            parts.append(box(f"stile_{side}_{x:.2f}", (tube, tube, height), (x, 0.0, height / 2 + 0.06), paint))
        for z, name in ((0.12, "bottom"), (1.0, "mid"), (height + 0.03, "top")):
            mat = rust if name == "bottom" else paint
            parts.append(box(f"rail_{side}_{name}", (leaf_w, tube, tube), (cx, 0.0, z), mat))
        # Vertical bars, a few gone to rust.
        n = int(leaf_w / 0.16)
        for i in range(1, n):
            x = cx - leaf_w / 2 + i * leaf_w / n
            mat = rust if i % 5 == 2 else paint
            parts.append(box(f"bar_{side}_{i}", (bar, bar, height - 0.1), (x, 0.0, height / 2 + 0.08), mat))
    # The chain wound round the two inner stiles at the mid rail, and the padlock hanging off it.
    for i in range(9):
        z = 0.86 + i * 0.035
        x = (i % 2 - 0.5) * 0.09
        parts.append(box(f"link_{i}", (0.16, 0.05, 0.022), (x, -0.03 + (i % 2) * 0.06, z), chain))
    parts.append(box("padlock", (0.07, 0.03, 0.08), (0.0, -0.07, 0.78), brass))
    return parts, set()


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts, keep = {"jeep": jeep, "barricade": barricade, "gate": gate}[args.kind]()
    shared = vertex_color_material(f"{args.kind}_paint_all", 0.75)
    bake_colors(parts, shared, keep)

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

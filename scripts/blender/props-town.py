"""Town props for Kalaghat's P16 POIs (BUILD_PLAN P16.2; GDD §6.2, §10, §13; no brands).

The Rajmahal Talkies' things, from the same conventions and helpers as `props.py` (imported from
it, never edited): metres, standing on the origin plane with the footprint centred on the origin,
front −Y in Blender (+Z in glTF); parts carry their colour in a `Col` attribute and join by
surface, one mesh per material. Every surface here is one the bazaar's and the dhaba's props use
already (`wood`, `paint`, `metal`), so a POI's prop batches gain no draw calls from them.

  projector: a 35 mm projector on its cast-iron pedestal, a carbon-arc lamphouse behind, the last
    show's reel still on the upper spindle, the film threaded down into the head
  film-cans: a stack of 35 mm film cans, labels on their edges
  cinema-seats: a row of four wooden folding seats on cast-iron standards
  screen-curtain: the stage curtain's pelmet across 8.4 m and its two drapes gathered to the
    sides, the right one torn (hangs from the origin, down from z = 0, like `props.py`'s garland)
  rewind-bench: the projectionist's rewinding bench: two geared rewinds, a reel on one, a splicer

Run: scripts/blender/run.sh scripts/blender/props-town.py out.glb --kind projector
"""

import argparse
import math
import os
import sys

import bmesh
import bpy

# Import the helpers from `props.py` beside this file, without leaving a `__pycache__` in the repo.
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props import (  # noqa: E402
    DARK,
    STEEL,
    TEAK,
    TEAK_LIGHT,
    WORN,
    WORN_DARK,
    Kit,
    at,
    beam,
    box,
    lathe,
    rod,
)

# Projector enamel (a dark grey-green), its cast iron, tinplate cans.
ENAMEL = (0.03, 0.042, 0.038)
IRON = (0.03, 0.03, 0.028)
TIN = (0.42, 0.41, 0.38)
FILM = (0.06, 0.04, 0.025)
VELVET = (0.15, 0.018, 0.022)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--kind", choices=sorted(KINDS), required=True)
    return p.parse_args(argv)


def reel(k, center, r, axis="x", full=0.75):
    """A 35 mm film reel: two pressed-steel flanges with five windows' worth of spokes suggested by
    a darker centre, the hub, and the film wound to `full` of the radius (axis along X or Y)."""
    turn = at(*center, ry=math.pi / 2) if axis == "x" else at(*center, rx=math.pi / 2)
    w = 0.045
    for s in (-1, 1):
        flange = [(0.0, s * w / 2 - 0.002), (r, s * w / 2 - 0.002), (r, s * w / 2 + 0.002), (0.0, s * w / 2 + 0.002)]
        k.add(lathe(flange, 16), "metal", STEEL, smooth=True, matrix=turn)
    k.add(lathe([(0.03, -w / 2), (r * full, -w / 2), (r * full, w / 2), (0.03, w / 2)], 16, closed=True), "paint", FILM, smooth=True, matrix=turn)
    k.add(lathe([(0.0, -w / 2 - 0.01), (0.03, -w / 2 - 0.01), (0.03, w / 2 + 0.01), (0.0, w / 2 + 0.01)], 8), "metal", DARK, matrix=turn)


def projector(k):
    """A 35 mm cinema projector (1960s, carbon arc; 0.6 × 1.5 × 2.0 m with its reel): a cast-iron
    pedestal, the mechanism head with the lens barrel forward (the lens's axis 1.25 m up), the
    lamphouse behind with its chimney and a small red viewing glass, the sound head and the lower
    magazine under the head, the motor at the side, and the upper reel on its arm, film threaded
    down into the gate."""
    # The pedestal: a broad foot and a tapering column.
    k.add(box((0.6, 1.05, 0.06), (0.0, 0.18, 0.03)), "paint", IRON)
    k.add(box((0.36, 0.62, 0.85), (0.0, 0.18, 0.06 + 0.425), top_scale=(0.85, 0.8)), "paint", ENAMEL)
    k.add(box((0.5, 0.9, 0.06), (0.0, 0.18, 0.94)), "paint", IRON)
    # The lower magazine (a round drum on edge) at the column's front, the sound head over it.
    k.add(lathe([(0.0, -0.06), (0.24, -0.06), (0.25, 0.0), (0.24, 0.06), (0.0, 0.06)], 16), "paint", ENAMEL, smooth=True, matrix=at(0.0, -0.32, 0.55, ry=math.pi / 2))
    k.add(box((0.26, 0.24, 0.16), (0.0, -0.2, 1.05)), "paint", ENAMEL)
    # The mechanism head: the gate behind the lens, a door on its operating side.
    k.add(box((0.3, 0.42, 0.34), (0.0, -0.17, 1.27)), "paint", ENAMEL)
    k.add(box((0.012, 0.3, 0.24), (0.156, -0.17, 1.27)), "paint", (0.07, 0.085, 0.08))
    k.add(rod((0.165, -0.1, 1.27), (0.19, -0.1, 1.27), 0.018, 6), "metal", STEEL)
    # The lens barrel and its mount.
    k.add(lathe([(0.0, 0.0), (0.065, 0.0), (0.065, 0.06), (0.05, 0.07), (0.05, 0.27), (0.056, 0.28), (0.0, 0.28)], 12), "metal", (0.12, 0.12, 0.12), smooth=True, matrix=at(0.0, -0.38, 1.25, rx=math.pi / 2))
    k.add(lathe([(0.0, 0.0), (0.04, 0.0), (0.04, 0.003), (0.0, 0.004)], 12), "paint", (0.02, 0.03, 0.04), matrix=at(0.0, -0.66, 1.25, rx=math.pi / 2))
    # The carbon-arc lamphouse behind the head, its chimney, the arc's feed handle and a red glass.
    k.add(box((0.44, 0.62, 0.56), (0.0, 0.36, 1.28)), "paint", (0.07, 0.075, 0.07))
    k.add(box((0.46, 0.64, 0.04), (0.0, 0.36, 1.58)), "paint", IRON)
    k.add(rod((0.0, 0.42, 1.6), (0.0, 0.42, 1.98), 0.065, 10), "metal", (0.16, 0.15, 0.14))
    k.add(lathe([(0.0, 1.97), (0.1, 1.97), (0.1, 2.0), (0.0, 2.02)], 10), "metal", (0.16, 0.15, 0.14), matrix=at(0.0, 0.42, 0.0))
    k.add(box((0.012, 0.09, 0.07), (0.226, 0.25, 1.36)), "paint", (0.35, 0.03, 0.02))
    k.add(rod((0.22, 0.55, 1.1), (0.34, 0.55, 1.1), 0.012, 5), "metal", STEEL)
    k.add(lathe([(0.0, 0.0), (0.035, 0.0), (0.035, 0.03), (0.0, 0.03)], 8), "paint", DARK, matrix=at(0.34, 0.55, 1.1, ry=math.pi / 2))
    # The motor on the non-operating side.
    k.add(lathe([(0.0, 0.0), (0.09, 0.0), (0.1, 0.02), (0.1, 0.2), (0.09, 0.22), (0.0, 0.22)], 12), "paint", ENAMEL, smooth=True, matrix=at(-0.14, -0.05, 1.02, ry=-math.pi / 2))
    # The upper reel's arm and the last show's reel on it; the film runs from it into the head.
    k.add(beam((0.0, -0.1, 1.44), (0.0, -0.12, 1.66), 0.05, 0.06), "paint", ENAMEL)
    reel(k, (0.0, -0.12, 1.75), 0.26, full=0.8)
    k.add(box((0.035, 0.004, 0.22), (0.0, -0.33, 1.56)), "paint", FILM)
    k.add(box((0.035, 0.004, 0.38), (0.0, -0.39, 0.86)), "paint", FILM)


def film_cans(k):
    """A stack of five 35 mm film cans (0.34 m across, 0.05 m each), a little out of true, with
    paper labels on their rims; tinplate going to rust."""
    tones = (TIN, (0.36, 0.33, 0.28), (0.4, 0.38, 0.34), (0.3, 0.24, 0.17), (0.38, 0.37, 0.35))
    z = 0.0
    for i in range(5):
        dx, dy = 0.008 * math.sin(i * 2.1), 0.008 * math.cos(i * 1.7)
        body = [(0.0, 0.0), (0.165, 0.0), (0.168, 0.004), (0.168, 0.03), (0.17, 0.034), (0.17, 0.048), (0.165, 0.05), (0.0, 0.05)]
        k.add(lathe(body, 18), "metal", tones[i], smooth=True, matrix=at(dx, dy, z))
        a = 0.7 + i * 1.3
        k.add(box((0.004, 0.08, 0.026), (0.0, 0.0, 0.0)), "paint", (0.62, 0.56, 0.42), matrix=at(dx + 0.17 * math.cos(a), dy + 0.17 * math.sin(a), z + 0.026, rz=a))
        z += 0.05


def cinema_seats(k):
    """A row of four wooden folding seats on five cast-iron standards with wooden armrests: seats
    down, slatted backs leaning a little (2.12 × 0.5 m; the seats' tops 0.45 m up, their middles at
    x = ±0.26 and ±0.78, y ≈ −0.03)."""
    pitch = 0.52
    xs = [(-1.5 + i) * pitch for i in range(4)]
    for i in range(5):
        x = (-2 + i) * pitch
        # A standard: its foot, the side plate rising into the back's upright, the armrest.
        k.add(box((0.045, 0.46, 0.06), (x, 0.0, 0.03)), "paint", IRON)
        k.add(box((0.035, 0.34, 0.6), (x, 0.02, 0.33), top_scale=(1.0, 0.5), top_shift=(0.0, 0.08)), "paint", IRON)
        k.add(box((0.06, 0.34, 0.03), (x, -0.04, 0.635)), "wood", WORN_DARK)
    tones = (WORN, (0.22, 0.155, 0.1), (0.25, 0.18, 0.115), (0.2, 0.14, 0.09))
    for i, x in enumerate(xs):
        # The seat, tipped back a touch, and the back in two slats, leaning back.
        k.add(box((0.46, 0.34, 0.03), (x, -0.04, 0.435), top_shift=(0.0, 0.01)), "wood", tones[i % 4])
        for j, z in enumerate((0.62, 0.82)):
            lean = (z - 0.5) * 0.18
            k.add(box((0.46, 0.022, 0.15), (x, 0.17 + lean, z)), "wood", tones[(i + j + 1) % 4])
    k.add(box(((len(xs)) * pitch + 0.05, 0.03, 0.04), (0.0, 0.25, 0.94)), "wood", WORN_DARK)


def screen_curtain(k):
    """The stage curtain (8.4 m across, hanging from the origin): a wooden pelmet, and two velvet
    drapes gathered to the sides of the screen in deep pleats, the left one whole to 4.6 m, the
    right one torn: its inner edge ripped up to 2.9 m and a strip hanging loose."""
    k.add(box((8.4, 0.24, 0.36), (0.0, 0.0, -0.18)), "wood", TEAK)
    k.add(box((8.46, 0.27, 0.04), (0.0, -0.005, -0.02)), "wood", TEAK_LIGHT)
    k.add(box((8.46, 0.27, 0.04), (0.0, -0.005, -0.34)), "wood", TEAK_LIGHT)

    top = -0.36
    n = 32

    def drape(x0, x1, length):
        """A pleated drape from x0 to x1 hanging from the pelmet, `length(i, t)` long at column i."""
        cols = []
        for i in range(n + 1):
            t = i / n
            y = 0.07 + 0.07 * math.sin(2 * math.pi * t * 8)
            cols.append((x0 + (x1 - x0) * t, y, top - length(i, t)))
        k.add(cloth(cols, top), "wood", VELVET, smooth=True)

    drape(-4.15, -2.6, lambda i, t: 4.6 - 0.04 * math.sin(t * 9))

    def torn(i, t):
        """Ripped up to 2.9 m at the inner edge, a ragged hem rising toward it."""
        jag = (0.0, 0.22, -0.08, 0.3, 0.05)[i % 5] * (1.0 - t)
        return 2.9 + 1.7 * min(1.0, t * 1.6) - jag

    drape(2.6, 4.15, torn)
    # A strip torn loose from the right drape's inner edge, hanging to 3.3 m.
    k.add(cloth([(2.36, 0.2, top - 3.3), (2.47, 0.17, top - 3.15), (2.58, 0.13, top - 2.95)], top - 0.25), "wood", VELVET, smooth=True)


def cloth(cols, top, rows=5, thick=0.012):
    """Hanging cloth seen from both sides: columns (x, y, hem z) from z = `top` down to each
    column's hem, `rows` rows, a front face (−Y) and a back face (+Y) `thick` apart."""
    bm = bmesh.new()
    for side in (-1, 1):
        grid = [
            [bm.verts.new((x, y + side * thick / 2, top + (hem - top) * r / (rows - 1))) for r in range(rows)]
            for x, y, hem in cols
        ]
        for a_col, b_col in zip(grid, grid[1:]):
            for r in range(rows - 1):
                quad = (a_col[r], b_col[r], b_col[r + 1], a_col[r + 1])
                bm.faces.new(quad if side > 0 else tuple(reversed(quad)))
    return bm


def rewind_bench(k):
    """The rewinding bench (1.5 × 0.55 × 0.85 m): a teak top on square legs with a shelf, a geared
    rewind at each end (a stand, a spindle, a crank), a reel on the left one, a splicer between."""
    h, t = 0.85, 0.04
    k.add(box((1.5, 0.55, t), (0.0, 0.0, h - t / 2)), "wood", TEAK)
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(box((0.05, 0.05, h - t), (sx * 0.69, sy * 0.24, (h - t) / 2)), "wood", WORN_DARK)
    k.add(box((1.4, 0.45, 0.025), (0.0, 0.0, 0.2)), "wood", WORN)
    for sx in (-1, 1):
        x = sx * 0.55
        k.add(box((0.08, 0.12, 0.05), (x, 0.0, h + 0.025)), "paint", IRON)
        k.add(box((0.05, 0.06, 0.24), (x, 0.0, h + 0.17)), "paint", ENAMEL)
        k.add(lathe([(0.0, 0.0), (0.05, 0.0), (0.05, 0.06), (0.0, 0.06)], 10), "paint", ENAMEL, matrix=at(x - 0.03, 0.0, h + 0.27, ry=math.pi / 2))
        k.add(rod((x + 0.03, 0.0, h + 0.27), (x + 0.12, 0.0, h + 0.27), 0.008, 5), "metal", STEEL)
        k.add(beam((x - 0.03, 0.0, h + 0.27), (x - 0.06, 0.0, h + 0.15), 0.015, 0.02), "metal", STEEL)
        k.add(rod((x - 0.06, 0.0, h + 0.15), (x - 0.12, 0.0, h + 0.15), 0.01, 5), "wood", DARK)
    reel(k, (-0.45, 0.0, h + 0.27), 0.22, full=0.55)
    # The splicer: a small iron block with a clamp, a strip of film across it.
    k.add(box((0.16, 0.08, 0.04), (0.0, -0.08, h + 0.02)), "paint", IRON)
    k.add(box((0.1, 0.06, 0.02), (0.0, -0.08, h + 0.05)), "metal", STEEL)
    k.add(box((0.7, 0.035, 0.002), (-0.05, -0.08, h + 0.062)), "paint", FILM)


KINDS = {
    "projector": projector,
    "film-cans": film_cans,
    "cinema-seats": cinema_seats,
    "screen-curtain": screen_curtain,
    "rewind-bench": rewind_bench,
}


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit = Kit(args.kind)
    KINDS[args.kind](kit)
    kit.finish()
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

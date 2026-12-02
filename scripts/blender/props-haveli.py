"""Props for the Rawat Haveli and its baoli (BUILD_PLAN P17.1, GDD §2.3, §4 Night 3, §6.2, §8.1, §10,
§14): the house where the Rawats kept their pact for 84 years, and the stepwell where Kamini drowned.
No brands.

One generator, one `--kind` per model, on `props.py`'s helpers and conventions (metres; standing on
the origin plane, the footprint centred on it, the front −Y in Blender so +Z in glTF; parts carry
their colour in `Col` and join by surface, one mesh per material; deterministic):
  prayer room: ledger (the pact ledger open on its lectern), reel-recorder (the Thakur's deck on a
    low table), combination-lock (on a jamb), safe, brass-lamps (unlit: no `flame`)
  baithak: portrait-frame (on a wall), takht, hookah
  zenana: cradle, palang, dressing-table
  kitchen: chulha, thali-place, thalis
  Dinesh's room: chair, two-in-one (also the kitchen's), debris
  baoli: sluice-valve, chunni, baoli-silt
Wall-mounted props (`combination-lock`, `portrait-frame`) have their back on the origin plane
(Blender y = 0, the wall) and face −Y: the portrait's origin is its bottom edge's middle, the lock's
its body's centre.

Only the surfaces the haveli's rooms already draw: `wood`, `rope`, `paint`, `metal`, `plastic`,
`jute`, `concrete` (and none of the plain `flame`/`glass`: a flame in a merged interior layer burns
with that layer's brightest lamp, so the unlit brass lamps carry none). Dressed with dignity (GDD
§14): the portraits' eyes are scratched, nothing worse; the cradle is empty; at the baoli only a
chunni, a lota, silt and leaves.

Run: scripts/blender/run.sh scripts/blender/props-haveli.py out.glb --kind ledger
"""

import argparse
import math
import os
import sys

import bmesh
import bpy

# Importing props.py must not leave a __pycache__ beside it in the repo.
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(__file__))
from props import (  # noqa: E402
    BRASS,
    DARK,
    STEEL,
    TEAK,
    TEAK_LIGHT,
    WORN,
    WORN_DARK,
    Hash,
    Kit,
    at,
    beam,
    box,
    circle,
    disc,
    lathe,
    linspace,
    rect,
    rod,
    sweep,
)

# Shared colours (linear RGB).
ROSEWOOD = (0.085, 0.04, 0.022)  # old carved sheesham, near black
ROSEWOOD_LIGHT = (0.13, 0.065, 0.035)
RED_CLOTH = (0.3, 0.025, 0.02)
RED_CLOTH_DARK = (0.2, 0.018, 0.015)
PAGE = (0.42, 0.37, 0.26)  # foxed ledger paper
INK = (0.04, 0.03, 0.025)
GILT = (0.42, 0.3, 0.1)
GILT_DARK = (0.24, 0.16, 0.05)
OLD_BRASS = (0.36, 0.25, 0.08)
RUST = (0.09, 0.045, 0.025)
IRON = (0.05, 0.045, 0.04)
CLAY = (0.26, 0.15, 0.08)
CLAY_DARK = (0.17, 0.095, 0.05)
SOOT = (0.02, 0.018, 0.016)
SHEET = (0.42, 0.41, 0.37)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--kind", choices=sorted(KINDS), required=True)
    return p.parse_args(argv)


def prism(outline, z0, z1):
    """An outline (counter-clockwise points in XY) extruded from z0 to z1, capped."""
    bm = bmesh.new()
    lo = [bm.verts.new((x, y, z0)) for x, y in outline]
    hi = [bm.verts.new((x, y, z1)) for x, y in outline]
    n = len(outline)
    bm.faces.new(list(reversed(lo)))
    bm.faces.new(hi)
    for j in range(n):
        k = (j + 1) % n
        bm.faces.new((lo[j], lo[k], hi[k], hi[j]))
    return bm


def grid_surface(nu, nv, point):
    """A quad grid of (nu + 1) × (nv + 1) vertices at `point(i, j)`, facing +Z when the grid runs +X
    along i and +Y along j."""
    bm = bmesh.new()
    verts = [[bm.verts.new(point(i, j)) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((verts[i][j], verts[i + 1][j], verts[i + 1][j + 1], verts[i][j + 1]))
    return bm


def quad_xz(x0, x1, z0, z1, y):
    """A vertical quad in the XZ plane at `y`, facing −Y (toward the front)."""
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in ((x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1))]
    bm.faces.new(vs)
    return bm


def turned_leg(height, r, segs=8):
    """A turned leg's profile up to `height`: a foot, a bulb, a waist, a collar."""
    h = height
    return lathe(
        [
            (0.0, 0.0),
            (r * 0.8, 0.0),
            (r * 1.05, h * 0.06),
            (r * 0.75, h * 0.14),
            (r * 1.25, h * 0.3),
            (r * 0.8, h * 0.46),
            (r * 0.7, h * 0.7),
            (r * 1.1, h * 0.86),
            (r * 1.0, h),
            (0.0, h),
        ],
        segs,
    )


def rosette(k, x, y, z, r, rgb, facing="front", surface="wood"):
    """A small carved boss: a squat disc standing proud of a face (−Y front or +Z top)."""
    profile = [(0.0, 0.0), (r, 0.0), (r * 0.8, r * 0.35), (0.0, r * 0.5)]
    m = at(x, y, z, rx=math.pi / 2) if facing == "front" else at(x, y, z)
    k.add(lathe(profile, 8), surface, rgb, smooth=True, matrix=m)


# --- The prayer room --------------------------------------------------------------------------------


def ledger(k):
    """The pact ledger lying open on a carved wooden lectern under a red cloth: a flat-topped stand
    on four turned legs with a carved apron and a shelf, the cloth over its top hanging down the
    front and sides, the thick cloth-bound ledger open on its left two-thirds (foxed pages ruled in
    faded ink, a year to a line), the right third bare for what lies beside it (0.8 × 0.5 m; the
    cloth's top at 0.926 m, clear from x 0.14 to 0.38)."""
    w, d, top = 0.8, 0.5, 0.92
    lx, ly = w / 2 - 0.05, d / 2 - 0.05
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(turned_leg(top - 0.04, 0.026), "wood", ROSEWOOD, smooth=True, matrix=at(sx * lx, sy * ly))
    # Apron (carved: a run of bosses on the front), stretchers, a shelf.
    k.add(box((2 * lx, 0.025, 0.1), (0.0, -ly, top - 0.09)), "wood", ROSEWOOD_LIGHT)
    k.add(box((2 * lx, 0.025, 0.1), (0.0, ly, top - 0.09)), "wood", ROSEWOOD_LIGHT)
    for s in (-1, 1):
        k.add(box((0.025, 2 * ly, 0.1), (s * lx, 0.0, top - 0.09)), "wood", ROSEWOOD_LIGHT)
    for x in linspace(-0.27, 0.27, 7):
        rosette(k, x, -ly - 0.0125, top - 0.09, 0.022, ROSEWOOD)
    k.add(box((2 * lx - 0.02, 2 * ly - 0.02, 0.02), (0.0, 0.0, 0.2)), "wood", ROSEWOOD_LIGHT)
    k.add(box((w, d, 0.04), (0.0, 0.0, top - 0.02)), "wood", ROSEWOOD)
    # The red cloth: over the top, hanging down the front 0.22 m and the sides 0.16 m, its front edge
    # a little ragged.
    k.add(box((w + 0.02, d + 0.02, 0.006), (0.0, 0.0, top + 0.003)), "jute", RED_CLOTH)
    k.add(box((w + 0.02, 0.006, 0.22), (0.0, -d / 2 - 0.013, top - 0.105)), "jute", RED_CLOTH_DARK)
    for s in (-1, 1):
        k.add(box((0.006, d * 0.7, 0.16), (s * (w / 2 + 0.013), -0.05, top - 0.075)), "jute", RED_CLOTH_DARK)
    for i, x in enumerate(linspace(-0.36, 0.36, 9)):
        k.add(box((0.012, 0.004, 0.025), (x, -d / 2 - 0.013, top - 0.228 - 0.01 * (i % 2))), "jute", (0.5, 0.36, 0.08))
    # The ledger, open: covers splayed under two thick page blocks rising a little from the spine.
    z0 = top + 0.006
    cx, cy = -0.12, 0.0
    pw, pd = 0.235, 0.33
    k.add(box((2 * pw + 0.03, pd + 0.02, 0.008), (cx, cy, z0 + 0.004)), "jute", (0.2, 0.05, 0.03))
    for s in (-1, 1):
        x = cx + s * (pw / 2 + 0.005)
        tilt = -s * math.radians(4)
        k.add(box((pw, pd, 0.04), (0.0, 0.0, 0.02)), "jute", PAGE, matrix=at(x, cy, z0 + 0.008, ry=tilt))
        # A year to a line: faint rows of ink across each page.
        for j, yy in enumerate(linspace(-0.13, 0.13, 12)):
            length = pw * (0.55 + 0.35 * ((j * 7 + (s + 1) * 3) % 5) / 4)
            k.add(box((length, 0.004, 0.0015), (-pw / 2 + 0.02 + length / 2, yy, 0.0408)), "jute", INK, matrix=at(x, cy, z0 + 0.008, ry=tilt))
    k.add(rod((cx, cy - pd / 2, z0 + 0.03), (cx, cy + pd / 2, z0 + 0.03), 0.012, 6), "jute", (0.17, 0.04, 0.025), smooth=True)
    # A ribbon marker hanging off the front.
    k.add(box((0.012, 0.003, 0.09), (cx + 0.06, -d / 2 - 0.02, top - 0.03)), "jute", (0.45, 0.32, 0.06))


def reel_recorder(k):
    """The Thakur's reel-to-reel: a 1970s deck lying flat on a low carved table under a red cloth,
    two 7-inch reels (one still threaded), the head block under its cover, counters, two VU meters
    and a row of knobs and piano keys along its front (0.7 × 0.45 m table, 0.42 m high; the deck's
    top at 0.565 m)."""
    tw, td, th = 0.7, 0.45, 0.42
    lx, ly = tw / 2 - 0.04, td / 2 - 0.04
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(turned_leg(th - 0.03, 0.02), "wood", ROSEWOOD, smooth=True, matrix=at(sx * lx, sy * ly))
    k.add(box((2 * lx, 2 * ly, 0.06), (0.0, 0.0, th - 0.06)), "wood", ROSEWOOD_LIGHT)
    k.add(box((tw, td, 0.03), (0.0, 0.0, th - 0.015)), "wood", ROSEWOOD)
    k.add(box((tw + 0.02, td + 0.02, 0.005), (0.0, 0.0, th + 0.0025)), "jute", RED_CLOTH)
    k.add(box((tw + 0.02, 0.005, 0.14), (0.0, -td / 2 - 0.012, th - 0.07)), "jute", RED_CLOTH_DARK)
    z0 = th + 0.005
    dw, dd, dh = 0.44, 0.34, 0.14
    k.add(box((dw, dd, dh), (0.0, 0.0, z0 + dh / 2)), "paint", (0.03, 0.03, 0.032))
    k.add(box((dw - 0.02, dd - 0.02, 0.004), (0.0, 0.0, z0 + dh + 0.002)), "metal", (0.42, 0.42, 0.4))
    top = z0 + dh + 0.004
    for s, full in ((-1, 0.075), (1, 0.05)):
        x = s * 0.105
        y = 0.04
        k.add(lathe([(0.0, 0.0), (0.09, 0.0), (0.09, 0.004), (0.0, 0.004)], 24), "metal", (0.5, 0.5, 0.48), smooth=True, matrix=at(x, y, top + 0.006))
        k.add(lathe([(0.0, 0.0), (0.09, 0.0), (0.09, 0.004), (0.0, 0.004)], 24), "metal", (0.5, 0.5, 0.48), smooth=True, matrix=at(x, y, top + 0.024))
        k.add(lathe([(0.02, 0.0), (full, 0.0), (full, 0.018), (0.02, 0.018)], 24, closed=True), "plastic", (0.08, 0.05, 0.03), smooth=True, matrix=at(x, y, top + 0.006))
        k.add(rod((x, y, top), (x, y, top + 0.04), 0.009, 8), "metal", STEEL, smooth=True)
        for i in range(3):
            a = math.radians(90 + 120 * i)
            k.add(box((0.05, 0.016, 0.0012), (x + 0.045 * math.cos(a), y + 0.045 * math.sin(a), top + 0.0305), top_scale=(1.0, 1.0)), "paint", (0.02, 0.02, 0.02), matrix=None)
    # The tape across the heads, the head cover, the capstan.
    k.add(box((0.21, 0.003, 0.012), (0.0, -0.065, top + 0.012)), "plastic", (0.08, 0.05, 0.03))
    k.add(box((0.12, 0.05, 0.035), (0.0, -0.09, top + 0.0175)), "metal", (0.3, 0.3, 0.29))
    k.add(rod((0.07, -0.08, top), (0.07, -0.08, top + 0.03), 0.004, 6), "metal", STEEL)
    # Front: two meters, counter, knobs and piano keys.
    fy = -dd / 2 - 0.001
    for x in (-0.15, -0.07):
        k.add(quad_xz(x - 0.032, x + 0.032, z0 + 0.075, z0 + 0.12, fy), "paint", (0.55, 0.5, 0.36))
    k.add(quad_xz(0.0, 0.06, z0 + 0.095, z0 + 0.115, fy), "paint", (0.5, 0.5, 0.48))
    for x in (0.1, 0.14, 0.18):
        k.add(rod((x, fy, z0 + 0.1), (x, fy - 0.016, z0 + 0.1), 0.011, 10), "plastic", (0.02, 0.02, 0.02), smooth=True)
    for i in range(6):
        x = -0.17 + i * 0.045
        k.add(box((0.038, 0.03, 0.022), (x, fy + 0.0, z0 + 0.03)), "plastic", (0.35, 0.35, 0.33) if i != 2 else (0.3, 0.05, 0.03))
    # The flex trailing off the back.
    k.add(sweep([(0.18, dd / 2, z0 + 0.03), (0.22, dd / 2 + 0.04, z0 + 0.01), (0.26, td / 2 + 0.02, th + 0.006), (0.3, td / 2 + 0.03, 0.2), (0.3, td / 2 + 0.05, 0.004)], circle(0.004, 4), caps=False), "plastic", (0.02, 0.02, 0.02))


def combination_lock(k):
    """A small brass hasp lock with four number wheels, closed through the staple of a door's hasp:
    the staple plate on the wall (the jamb), the hinged hasp from the door over it, the lock's body
    with its four knurled wheels standing out of the front and its shackle through the staple
    (0.08 × 0.05 × 0.2 m; back on the wall plane, origin the body's centre)."""
    # Staple plate on the jamb and the staple through the hasp's slot.
    k.add(box((0.05, 0.006, 0.09), (0.0, -0.003, 0.03)), "metal", IRON)
    for z in (0.0, 0.065):
        k.add(rod((-0.018, -0.006, z), (0.018, -0.006, z), 0.004, 6), "metal", IRON)
    k.add(box((0.045, 0.006, 0.17), (0.0, -0.009, 0.045)), "metal", (0.12, 0.08, 0.03))
    loop = [(0.012 * math.cos(a), -0.02 - 0.012 * math.sin(a), 0.045) for a in linspace(0.0, math.pi, 7)]
    k.add(sweep(loop, circle(0.0035, 5), caps=False), "metal", IRON)
    # The shackle from the staple down into the body, the body, its four wheels.
    shackle = [(-0.012, -0.032, 0.02), (-0.012, -0.032, 0.045), (0.0, -0.032, 0.057), (0.012, -0.032, 0.045), (0.012, -0.032, 0.02)]
    k.add(sweep(shackle, circle(0.004, 6), caps=False), "metal", STEEL)
    k.add(box((0.07, 0.026, 0.05), (0.0, -0.036, -0.005), top_scale=(0.96, 0.92)), "metal", OLD_BRASS)
    for i in range(4):
        x = -0.0255 + i * 0.017
        k.add(rod((x - 0.006, -0.05, -0.008), (x + 0.006, -0.05, -0.008), 0.011, 10), "metal", BRASS, smooth=True)
        for j in range(5):
            a = math.radians(-60 + 30 * j)
            k.add(box((0.0105, 0.0015, 0.002), (x, -0.05 - 0.011 * math.cos(a), -0.008 + 0.011 * math.sin(a))), "paint", DARK)
    k.add(box((0.072, 0.004, 0.006), (0.0, -0.05, 0.006)), "metal", OLD_BRASS)


def safe(k):
    """An old iron safe on a plinth: dark green paint worn to iron at the edges, a door with a brass
    keyhole plate and a lever handle, a maker's plate left blank, a strapped top (0.55 × 0.5 × 0.7
    m; its top at 0.7 m)."""
    w, d, h = 0.55, 0.5, 0.7
    green, worn = (0.03, 0.06, 0.04), (0.06, 0.07, 0.06)
    k.add(box((w - 0.04, d - 0.04, 0.06), (0.0, 0.0, 0.03)), "paint", DARK)
    k.add(box((w, d, h - 0.06), (0.0, 0.0, 0.06 + (h - 0.06) / 2)), "paint", green)
    front = -d / 2
    k.add(box((w - 0.08, 0.012, h - 0.16), (0.0, front - 0.006, 0.38)), "paint", worn)
    k.add(box((w - 0.12, 0.004, h - 0.22), (0.0, front - 0.014, 0.38)), "paint", green)
    k.add(box((0.06, 0.006, 0.08), (0.12, front - 0.017, 0.42)), "metal", OLD_BRASS)
    k.add(box((0.01, 0.003, 0.025), (0.12, front - 0.021, 0.425)), "paint", DARK)
    k.add(rod((-0.13, front - 0.017, 0.4), (-0.13, front - 0.05, 0.4), 0.012, 8), "metal", OLD_BRASS, smooth=True)
    k.add(beam((-0.13, front - 0.05, 0.4), (-0.13, front - 0.05, 0.3), 0.02, 0.014), "metal", OLD_BRASS)
    k.add(box((0.14, 0.004, 0.05), (0.0, front - 0.016, 0.6)), "metal", OLD_BRASS)
    for s in (-1, 1):
        for z in (0.2, 0.56):
            k.add(rod((s * (w / 2 - 0.05), front - 0.012, z - 0.03), (s * (w / 2 - 0.05), front - 0.012, z + 0.03), 0.009, 6), "metal", IRON)
    k.add(box((w + 0.01, 0.05, 0.012), (0.0, 0.0, h + 0.006)), "metal", IRON)


def brass_lamps(k):
    """The prayer niche's old brass lamps, cold: a standing deep-stambh with its five-mouthed bowl,
    two small oil lamps with blackened spouts and an empty bell-metal bowl (0.36 × 0.16 m)."""
    # The stand: foot, stem with collars, the five-spouted bowl.
    k.add(lathe([(0.0, 0.0), (0.06, 0.0), (0.062, 0.01), (0.04, 0.025), (0.015, 0.04), (0.0, 0.04)], 14), "metal", OLD_BRASS, smooth=True)
    k.add(lathe([(0.012, 0.04), (0.012, 0.25), (0.0, 0.25)], 10), "metal", OLD_BRASS, smooth=True)
    for z in (0.09, 0.16, 0.22):
        k.add(lathe([(0.0, z), (0.022, z), (0.024, z + 0.008), (0.0, z + 0.016)], 10), "metal", OLD_BRASS, smooth=True)
    k.add(lathe([(0.0, 0.25), (0.05, 0.255), (0.07, 0.275), (0.066, 0.28), (0.046, 0.266), (0.0, 0.262)], 14), "metal", OLD_BRASS, smooth=True)
    for i in range(5):
        a = math.radians(90 + 72 * i)
        k.add(beam((0.05 * math.cos(a), 0.05 * math.sin(a), 0.272), (0.085 * math.cos(a), 0.085 * math.sin(a), 0.282), 0.012, 0.018), "metal", OLD_BRASS)
        k.add(box((0.012, 0.012, 0.004), (0.086 * math.cos(a), 0.086 * math.sin(a), 0.285)), "paint", SOOT)
    for x in (-0.13, 0.13):
        k.add(lathe([(0.0, 0.0), (0.03, 0.0), (0.04, 0.015), (0.038, 0.02), (0.026, 0.01), (0.0, 0.01)], 12), "metal", OLD_BRASS, smooth=True, matrix=at(x, -0.01))
        k.add(beam((x, -0.04, 0.012), (x, -0.065, 0.02), 0.012, 0.016), "metal", OLD_BRASS)
        k.add(box((0.01, 0.012, 0.004), (x, -0.066, 0.023)), "paint", SOOT)
    k.add(lathe([(0.0, 0.0), (0.025, 0.0), (0.045, 0.03), (0.042, 0.032), (0.022, 0.005), (0.0, 0.005)], 12), "metal", (0.3, 0.22, 0.1), smooth=True, matrix=at(0.0, 0.06))


# --- The baithak ------------------------------------------------------------------------------------


def portrait_frame(k):
    """A Rawat ancestor in oils in a heavy gilt frame, his eyes scratched out: head and shoulders in a
    dark achkan under a faded red safa, a moustache, the ground near black with age; two ragged gouges
    across the eyes show the pale canvas (0.62 × 0.8 m; back on the wall, origin the bottom edge's
    middle)."""
    W, H, m, dep = 0.62, 0.8, 0.075, 0.055
    # The frame: four mitred-looking rails in two steps, a carved bead inside.
    for (cx, cz, sx, sz) in ((0.0, m / 2, W, m), (0.0, H - m / 2, W, m), (-W / 2 + m / 2, H / 2, m, H - 2 * m), (W / 2 - m / 2, H / 2, m, H - 2 * m)):
        k.add(box((sx, dep, sz), (cx, -dep / 2, cz)), "metal", GILT)
        k.add(box((sx - (0.03 if sx < sz else 0.0), 0.012, sz - (0.03 if sz < sx else 0.0)), (cx, -dep - 0.006, cz)), "metal", GILT_DARK)
    for (cx, cz, sx, sz) in ((0.0, m + 0.006, W - 2 * m, 0.012), (0.0, H - m - 0.006, W - 2 * m, 0.012), (-W / 2 + m + 0.006, H / 2, 0.012, H - 2 * m), (W / 2 - m - 0.006, H / 2, 0.012, H - 2 * m)):
        k.add(box((sx, 0.01, sz), (cx, -dep + 0.012, cz)), "metal", (0.5, 0.37, 0.13))
    for cx, cz in ((-W / 2 + m / 2, m / 2), (W / 2 - m / 2, m / 2), (-W / 2 + m / 2, H - m / 2), (W / 2 - m / 2, H - m / 2)):
        rosette(k, cx, -dep - 0.012, cz, 0.026, GILT, surface="metal")
    # The canvas, recessed: its ground, then the sitter, layer by layer a millimetre forward.
    cy = -0.02
    cw, ch = W - 2 * m, H - 2 * m
    k.add(quad_xz(-cw / 2, cw / 2, m, H - m, cy), "paint", (0.022, 0.016, 0.01))
    base = m

    def shape(points, y, rgb):
        """A flat polygon in the canvas plane (x, z from the canvas's bottom-left), facing −Y
        (counter-clockwise seen from the front: reversed if given the other way)."""
        area = sum(points[i][0] * points[(i + 1) % len(points)][1] - points[(i + 1) % len(points)][0] * points[i][1] for i in range(len(points)))
        if area < 0:
            points = list(reversed(points))
        bm = bmesh.new()
        vs = [bm.verts.new((x - cw / 2, y, base + z)) for x, z in points]
        bm.faces.new(vs)
        k.add(bm, "paint", rgb)

    # Shoulders in a dark achkan with a row of buttons.
    sh = [(0.02, 0.0), (0.45, 0.0), (0.44, 0.17), (0.38, 0.25), (0.3, 0.28), (0.17, 0.28), (0.09, 0.25), (0.03, 0.17)]
    shape(sh, cy - 0.001, (0.05, 0.04, 0.03))
    for z in (0.04, 0.09, 0.14, 0.19):
        shape([(0.228, z), (0.242, z), (0.242, z + 0.012), (0.228, z + 0.012)], cy - 0.002, (0.2, 0.14, 0.05))
    # The face: an oval, the neck.
    shape([(0.205, 0.24), (0.265, 0.24), (0.265, 0.3), (0.205, 0.3)], cy - 0.0015, (0.16, 0.085, 0.045))
    face = [(0.235 + 0.072 * math.sin(a), 0.38 + 0.095 * math.cos(a)) for a in linspace(0.0, 2 * math.pi, 15)[:-1]]
    shape(face, cy - 0.002, (0.2, 0.11, 0.06))
    # The safa: a wound red turban over the brow, its tail at the side.
    safa = [(0.15, 0.42), (0.32, 0.42), (0.335, 0.47), (0.31, 0.52), (0.235, 0.545), (0.16, 0.52), (0.135, 0.47)]
    shape(safa, cy - 0.003, (0.22, 0.04, 0.025))
    shape([(0.31, 0.44), (0.345, 0.43), (0.34, 0.33), (0.325, 0.34)], cy - 0.003, (0.18, 0.03, 0.02))
    # Moustache and nose shadow.
    shape([(0.19, 0.335), (0.235, 0.35), (0.28, 0.335), (0.27, 0.325), (0.235, 0.338), (0.2, 0.325)], cy - 0.003, (0.03, 0.022, 0.016))
    shape([(0.23, 0.36), (0.24, 0.36), (0.238, 0.4), (0.232, 0.4)], cy - 0.0025, (0.13, 0.07, 0.04))
    # The eyes, scratched out: ragged gouges through the paint to the pale ground, several strokes
    # each, crossing.
    h = Hash(1902)
    for ex in (0.205, 0.265):
        for i in range(5):
            a = math.radians(h.range(-35, 35) + (90 if i % 2 else 0))
            length = h.range(0.04, 0.065)
            wdt = h.range(0.004, 0.008)
            c, s = math.cos(a), math.sin(a)
            ox, oz = ex + h.range(-0.006, 0.006), 0.395 + h.range(-0.006, 0.006)
            pts = [(ox - c * length / 2 - s * wdt, oz - s * length / 2 + c * wdt), (ox + c * length / 2 - s * wdt, oz + s * length / 2 + c * wdt), (ox + c * length / 2 + s * wdt, oz + s * length / 2 - c * wdt), (ox - c * length / 2 + s * wdt, oz - s * length / 2 - c * wdt)]
            tone = h.range(0.45, 0.6)
            shape(pts, cy - 0.004 - 0.0002 * i, (tone, tone * 0.92, tone * 0.78))
    # A hook's cord behind the top rail.
    k.add(sweep([(-0.18, -0.01, H - 0.05), (0.0, -0.005, H + 0.12), (0.18, -0.01, H - 0.05)], circle(0.003, 4), caps=False), "rope", (0.2, 0.15, 0.08))


def takht(k):
    """The baithak's takht: a broad, low platform of dark wood on turned legs with a carved apron,
    a thin mattress under a white sheet gone grey, a long round bolster against the back and a short
    one at the end, as the men left it (1.9 × 1.2 m; the sheet's top at 0.47 m)."""
    w, d, h = 1.9, 1.2, 0.4
    lx, ly = w / 2 - 0.06, d / 2 - 0.06
    for sx in (-1, 0, 1):
        for sy in (-1, 1):
            k.add(turned_leg(h - 0.06, 0.035), "wood", ROSEWOOD, smooth=True, matrix=at(sx * lx, sy * ly))
    k.add(box((w - 0.06, 0.03, 0.1), (0.0, -d / 2 + 0.03, h - 0.1)), "wood", ROSEWOOD_LIGHT)
    for x in linspace(-0.8, 0.8, 9):
        rosette(k, x, -d / 2 + 0.015, h - 0.1, 0.025, ROSEWOOD)
    k.add(box((w, d, 0.06), (0.0, 0.0, h - 0.03)), "wood", ROSEWOOD)
    k.add(box((w - 0.06, d - 0.06, 0.05), (0.0, 0.0, h + 0.025), top_scale=(0.99, 0.98)), "jute", (0.3, 0.29, 0.26))
    k.add(box((w - 0.04, d - 0.04, 0.012), (0.0, 0.0, h + 0.056)), "jute", SHEET)
    k.add(box((w - 0.02, 0.008, 0.08), (0.0, -d / 2 + 0.005, h + 0.02)), "jute", SHEET)
    top = h + 0.062
    bolster = [(0.0, -0.75), (0.1, -0.75), (0.12, -0.7), (0.125, 0.7), (0.1, 0.75), (0.0, 0.75)]
    k.add(lathe(bolster, 12), "jute", (0.32, 0.12, 0.05), smooth=True, matrix=at(0.0, d / 2 - 0.16, top + 0.12, ry=math.pi / 2))
    short = [(0.0, -0.3), (0.09, -0.3), (0.105, -0.27), (0.11, 0.27), (0.09, 0.3), (0.0, 0.3)]
    k.add(lathe(short, 12), "jute", (0.28, 0.1, 0.04), smooth=True, matrix=at(-w / 2 + 0.16, 0.05, top + 0.1, rx=math.pi / 2))
    for s in (-1, 1):
        k.add(lathe([(0.0, 0.0), (0.13, 0.0), (0.0, 0.004)], 12), "jute", (0.42, 0.33, 0.12), matrix=at(s * 0.751, d / 2 - 0.16, top + 0.12, ry=s * math.pi / 2))


def hookah(k):
    """A brass hookah standing by the takht: a bulbous base, the carved stem, the clay chillum with
    old ash, the tray under it, and the long cloth-wound pipe coiled on the floor (0.6 × 0.3 m,
    0.62 m tall)."""
    k.add(lathe([(0.0, 0.0), (0.06, 0.0), (0.11, 0.05), (0.12, 0.1), (0.1, 0.16), (0.04, 0.2), (0.03, 0.23), (0.0, 0.23)], 16), "metal", OLD_BRASS, smooth=True)
    k.add(lathe([(0.025, 0.23), (0.03, 0.26), (0.02, 0.3), (0.028, 0.34), (0.018, 0.4), (0.024, 0.46), (0.0, 0.46)], 10), "wood", ROSEWOOD, smooth=True)
    k.add(lathe([(0.0, 0.46), (0.07, 0.47), (0.075, 0.48), (0.0, 0.478)], 14), "metal", OLD_BRASS, smooth=True)
    k.add(lathe([(0.012, 0.48), (0.03, 0.5), (0.048, 0.58), (0.045, 0.585), (0.0, 0.575)], 12), "concrete", CLAY, smooth=True)
    k.add(disc(0.04, 10, 0.578), "concrete", (0.12, 0.11, 0.1))
    # The pipe: out of the base, a sweep to the floor and a loose coil, a wooden mouthpiece.
    path = [(0.1, 0.0, 0.13), (0.2, 0.0, 0.14), (0.28, -0.02, 0.06), (0.3, -0.05, 0.02)]
    for a in linspace(0.0, 1.6 * math.pi, 11)[1:]:
        path.append((0.3 + 0.1 * math.sin(a), -0.05 - 0.1 * (1 - math.cos(a)), 0.02))
    k.add(sweep(path, circle(0.012, 6), caps=False), "rope", (0.25, 0.08, 0.04), smooth=True)
    e = path[-1]
    k.add(rod(e, (e[0] - 0.07, e[1] + 0.02, 0.02), 0.01, 6), "wood", ROSEWOOD, smooth=True)


# --- The zenana -------------------------------------------------------------------------------------


def cradle(k):
    """An empty wooden cradle hung from its stand: two turned posts on splayed feet and a crossbar,
    four cords down to a shallow carved basket of spindles, a small folded quilt left in it (1.1 ×
    0.55 m, 0.95 m tall)."""
    hx = 0.5
    for sx in (-1, 1):
        k.add(beam((sx * hx, -0.25, 0.02), (sx * hx, 0.25, 0.02), 0.04, 0.05), "wood", TEAK)
        k.add(turned_leg(0.9, 0.022), "wood", TEAK, smooth=True, matrix=at(sx * hx, 0.0, 0.04))
        k.add(beam((sx * hx, -0.2, 0.04), (sx * hx, 0.0, 0.35), 0.025, 0.025), "wood", TEAK_LIGHT)
        k.add(beam((sx * hx, 0.2, 0.04), (sx * hx, 0.0, 0.35), 0.025, 0.025), "wood", TEAK_LIGHT)
    k.add(rod((-hx - 0.03, 0.0, 0.93), (hx + 0.03, 0.0, 0.93), 0.022, 10), "wood", TEAK, smooth=True)
    for sx in (-1, 1):
        k.add(lathe([(0.0, 0.0), (0.03, 0.0), (0.0, 0.05)], 8), "wood", TEAK, smooth=True, matrix=at(sx * (hx + 0.03), 0.0, 0.93, ry=sx * math.pi / 2))
    bw, bd, z0, bh = 0.7, 0.36, 0.34, 0.2
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(sweep([(sx * 0.22, 0.0, 0.92), (sx * (bw / 2 - 0.04), sy * (bd / 2 - 0.03), z0 + bh)], circle(0.004, 4), caps=False), "rope", (0.4, 0.32, 0.18))
    k.add(box((bw, bd, 0.02), (0.0, 0.0, z0)), "wood", TEAK_LIGHT)
    for sy in (-1, 1):
        k.add(rod((-bw / 2, sy * bd / 2, z0 + bh), (bw / 2, sy * bd / 2, z0 + bh), 0.014, 8), "wood", TEAK, smooth=True)
        for x in linspace(-bw / 2 + 0.05, bw / 2 - 0.05, 9):
            k.add(rod((x, sy * bd / 2, z0), (x, sy * bd / 2, z0 + bh), 0.007, 5, caps=False), "wood", TEAK_LIGHT)
    for sx in (-1, 1):
        k.add(box((0.02, bd, bh + 0.04), (sx * bw / 2, 0.0, z0 + bh / 2 + 0.02), top_scale=(1.0, 0.85)), "wood", TEAK)
    k.add(box((0.28, 0.22, 0.035), (0.08, 0.02, z0 + 0.028), top_scale=(0.95, 0.9)), "jute", (0.42, 0.2, 0.18))


def palang(k):
    """Kamini's carved bed (palang): dark wood on four tall turned legs, a carved headboard with a
    lotus panel and finials, low foot rail, a cotton mattress under a faded rose quilt and a pillow
    (1.95 × 1.05 m; the quilt's top at 0.62 m; the head at +Y)."""
    w, d = 1.05, 1.95
    lx, ly = w / 2 - 0.04, d / 2 - 0.04
    for sx in (-1, 1):
        k.add(turned_leg(1.05, 0.032), "wood", ROSEWOOD, smooth=True, matrix=at(sx * lx, ly))
        k.add(turned_leg(0.6, 0.032), "wood", ROSEWOOD, smooth=True, matrix=at(sx * lx, -ly))
        k.add(lathe([(0.0, 0.0), (0.03, 0.0), (0.035, 0.03), (0.0, 0.09)], 8), "wood", ROSEWOOD_LIGHT, smooth=True, matrix=at(sx * lx, ly, 1.05))
        k.add(box((0.04, 2 * ly, 0.1), (sx * lx, 0.0, 0.42)), "wood", ROSEWOOD_LIGHT)
    k.add(box((2 * lx, 0.04, 0.1), (0.0, -ly, 0.42)), "wood", ROSEWOOD_LIGHT)
    k.add(box((2 * lx, 0.05, 0.42), (0.0, ly, 0.68)), "wood", ROSEWOOD)
    k.add(box((2 * lx, 0.06, 0.06), (0.0, ly, 0.92), top_scale=(1.0, 0.7)), "wood", ROSEWOOD_LIGHT)
    k.add(lathe([(0.0, 0.0), (0.11, 0.0), (0.09, 0.012), (0.0, 0.02)], 12), "wood", ROSEWOOD_LIGHT, smooth=True, matrix=at(0.0, ly - 0.025, 0.7, rx=math.pi / 2))
    for i in range(8):
        a = math.radians(22.5 + 45 * i)
        rosette(k, 0.16 * math.cos(a), ly - 0.025, 0.7 + 0.13 * math.sin(a), 0.022, ROSEWOOD_LIGHT)
    k.add(box((2 * lx - 0.04, 2 * ly - 0.04, 0.02), (0.0, 0.0, 0.43)), "wood", WORN_DARK)
    k.add(box((w - 0.1, d - 0.12, 0.12), (0.0, -0.02, 0.5), top_scale=(0.97, 0.99)), "jute", (0.36, 0.35, 0.31))
    k.add(box((w - 0.06, d * 0.7, 0.04), (0.0, -0.25, 0.58), top_scale=(0.94, 0.98)), "jute", (0.3, 0.12, 0.11))
    k.add(box((w - 0.04, 0.008, 0.16), (0.0, -0.25 - d * 0.35, 0.5)), "jute", (0.26, 0.1, 0.09))
    k.add(box((0.6, 0.32, 0.1), (0.0, ly - 0.25, 0.6), top_scale=(0.85, 0.7)), "jute", (0.44, 0.42, 0.38))


def dressing_table(k):
    """Kamini's dressing table: a low cabinet of drawers with brass pulls, a tall framed mirror gone
    cloudy and spotted, her kumkum box, a comb and two small bottles left on the top (0.9 × 0.42 m;
    the top at 0.75 m)."""
    w, d, h = 0.9, 0.42, 0.75
    k.add(box((w, d, h - 0.08), (0.0, 0.0, 0.08 + (h - 0.08) / 2)), "wood", TEAK)
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(turned_leg(0.1, 0.022), "wood", TEAK, smooth=True, matrix=at(sx * (w / 2 - 0.04), sy * (d / 2 - 0.04)))
    front = -d / 2
    for row, z in enumerate((0.22, 0.42, 0.6)):
        for col, x in enumerate((-0.22, 0.22)):
            k.add(box((0.4, 0.012, 0.16), (x, front - 0.006, z)), "wood", TEAK_LIGHT)
            k.add(lathe([(0.0, 0.0), (0.014, 0.0), (0.012, 0.012), (0.0, 0.018)], 8), "metal", BRASS, smooth=True, matrix=at(x, front - 0.012, z, rx=math.pi / 2))
    k.add(box((w + 0.03, d + 0.03, 0.03), (0.0, 0.0, h - 0.015)), "wood", TEAK)
    # The mirror: posts, an arched frame, the glass as a dull grey with darker blooms.
    my = d / 2 - 0.08
    for sx in (-1, 1):
        k.add(box((0.05, 0.05, 0.85), (sx * 0.33, my, h + 0.425)), "wood", TEAK)
    k.add(box((0.71, 0.05, 0.08), (0.0, my, h + 0.9), top_scale=(0.9, 1.0)), "wood", TEAK)
    k.add(box((0.61, 0.012, 0.75), (0.0, my - 0.005, h + 0.45)), "paint", (0.26, 0.28, 0.27))
    hsh = Hash(1979)
    for i in range(9):
        r = hsh.range(0.03, 0.09)
        x, z = hsh.range(-0.25, 0.25), hsh.range(0.12, 0.78)
        pts = [(x + r * math.cos(a) * hsh.range(0.6, 1.0), z + r * math.sin(a)) for a in linspace(0.0, 2 * math.pi, 9)[:-1]]
        bm = bmesh.new()
        bm.faces.new([bm.verts.new((px, my - 0.0115 - 0.0003 * i, h + pz)) for px, pz in pts])
        k.add(bm, "paint", (0.12, 0.13, 0.12))
    # What she left on the top: a round kumkum box, two bottles, a comb.
    top = h
    k.add(lathe([(0.0, 0.0), (0.04, 0.0), (0.04, 0.03), (0.0, 0.032)], 12), "metal", (0.3, 0.05, 0.03), smooth=True, matrix=at(-0.3, -0.05, top))
    for x, col in ((0.25, (0.08, 0.15, 0.1)), (0.31, (0.2, 0.08, 0.02))):
        k.add(lathe([(0.0, 0.0), (0.022, 0.0), (0.022, 0.07), (0.01, 0.085), (0.01, 0.1), (0.0, 0.1)], 8), "plastic", col, smooth=True, matrix=at(x, 0.02, top))
    k.add(box((0.12, 0.035, 0.006), (0.05, -0.1, top + 0.003)), "plastic", (0.04, 0.03, 0.02))


# --- The kitchen -----------------------------------------------------------------------------------


def chulha(k):
    """A mud chulha on the kitchen floor: a U of clay walls round the fire mouth, two burners on top,
    soot up its face, ash spilt before it, sticks of firewood, and on the left burner the pot of dal
    burnt black, its crust cracked (0.75 × 0.5 m, 0.26 m to the burners)."""
    w, d, h = 0.75, 0.5, 0.24
    k.add(box((w, d, 0.03), (0.0, 0.0, 0.015), top_scale=(0.97, 0.96)), "concrete", CLAY_DARK)
    k.add(box((0.16, d, h), (-w / 2 + 0.08, 0.0, 0.03 + h / 2), top_scale=(0.85, 0.92)), "concrete", CLAY)
    k.add(box((0.16, d, h), (w / 2 - 0.08, 0.0, 0.03 + h / 2), top_scale=(0.85, 0.92)), "concrete", CLAY)
    k.add(box((0.14, d, h), (0.0, 0.0, 0.03 + h / 2), top_scale=(0.85, 0.92)), "concrete", CLAY)
    k.add(box((w - 0.1, 0.14, h), (0.0, d / 2 - 0.07, 0.03 + h / 2), top_scale=(0.95, 0.8)), "concrete", CLAY)
    top = 0.03 + h
    for x in (-0.18, 0.18):
        k.add(lathe([(0.075, 0.0), (0.1, 0.0), (0.095, 0.025), (0.075, 0.02)], 14, closed=True), "concrete", CLAY_DARK, smooth=True, matrix=at(x, -0.03, top))
        k.add(disc(0.074, 14, 0.004), "concrete", SOOT, matrix=at(x, -0.03, top))
        # The fire mouth under each burner, black.
        k.add(quad_xz(x - 0.08, x + 0.08, 0.03, 0.18, -d / 2 - 0.002), "concrete", SOOT)
    # Soot up the face, ash spilt before it, sticks.
    k.add(quad_xz(-w / 2 + 0.02, w / 2 - 0.02, 0.18, top - 0.01, -d / 2 - 0.001), "concrete", (0.07, 0.05, 0.035))
    k.add(lathe([(0.0, 0.0), (0.2, 0.0), (0.12, 0.012), (0.0, 0.018)], 12), "concrete", (0.3, 0.29, 0.27), smooth=True, matrix=at(0.0, -d / 2 - 0.12))
    for i, (x, a) in enumerate(((-0.1, 0.25), (0.05, -0.15), (0.12, 0.4))):
        k.add(rod((x - 0.15 * math.sin(a), -d / 2 - 0.05 - 0.2 * math.cos(a), 0.02 + 0.006 * i), (x, -d / 2 + 0.06, 0.06), 0.018, 6), "wood", (0.13, 0.08, 0.045), smooth=True)
    # The pot: soot-black outside, its lid off beside it; the dal burnt black in it, cracked.
    pot = [(0.0, 0.0), (0.06, 0.0), (0.1, 0.04), (0.112, 0.09), (0.1, 0.13), (0.09, 0.15), (0.094, 0.16), (0.086, 0.16), (0.078, 0.14), (0.0, 0.135)]
    k.add(lathe(pot, 16), "metal", (0.04, 0.035, 0.03), smooth=True, matrix=at(-0.18, -0.03, top + 0.004))
    k.add(disc(0.08, 14, 0.105), "concrete", (0.025, 0.018, 0.012), matrix=at(-0.18, -0.03, top + 0.004))
    hsh = Hash(1986)
    for i in range(6):
        a = hsh.range(0.0, 2 * math.pi)
        k.add(box((0.06, 0.004, 0.002), (0.0, 0.0, 0.0)), "concrete", (0.11, 0.06, 0.03), matrix=at(-0.18 + 0.03 * math.cos(a), -0.03 + 0.03 * math.sin(a), top + 0.111, rz=a))
    k.add(lathe([(0.0, 0.0), (0.1, 0.0), (0.098, 0.008), (0.0, 0.02)], 14), "metal", (0.06, 0.055, 0.05), smooth=True, matrix=at(0.12, -d / 2 - 0.15, 0.013, rx=0.12))


def thali_place(k):
    """One place at the kitchen's meal: a low wooden patla to sit on, and before it a brass thali
    with two katoris, laid out for someone who never came (0.45 × 0.8 m)."""
    k.add(box((0.42, 0.3, 0.035), (0.0, 0.22, 0.065)), "wood", WORN)
    for sx in (-1, 1):
        k.add(box((0.035, 0.26, 0.05), (sx * 0.17, 0.22, 0.025)), "wood", WORN_DARK)
    thali = [(0.0, 0.0), (0.16, 0.0), (0.18, 0.02), (0.176, 0.023), (0.156, 0.005), (0.0, 0.005)]
    k.add(lathe(thali, 18), "metal", OLD_BRASS, smooth=True, matrix=at(0.0, -0.2))
    katori = [(0.0, 0.005), (0.028, 0.005), (0.042, 0.035), (0.039, 0.036), (0.024, 0.009), (0.0, 0.009)]
    for x, y in ((-0.07, -0.13), (0.06, -0.12)):
        k.add(lathe(katori, 12), "metal", OLD_BRASS, smooth=True, matrix=at(x, y))
    k.add(lathe([(0.0, 0.0), (0.04, 0.0), (0.06, 0.06), (0.057, 0.1), (0.04, 0.12), (0.045, 0.13), (0.0, 0.125)], 12), "metal", OLD_BRASS, smooth=True, matrix=at(0.17, -0.05))


def thalis(k):
    """Brass for the kitchen shelf: a stack of thalis, two standing on edge against the wall, a few
    katoris and a lota (0.6 × 0.3 m)."""
    thali = [(0.0, 0.0), (0.15, 0.0), (0.17, 0.018), (0.166, 0.021), (0.146, 0.005), (0.0, 0.005)]
    for i in range(6):
        k.add(lathe(thali, 18), "metal", OLD_BRASS if i % 2 else (0.42, 0.3, 0.1), smooth=True, matrix=at(-0.12, 0.0, 0.006 * i))
    for x in (0.08, 0.12):
        k.add(lathe(thali, 18), "metal", OLD_BRASS, smooth=True, matrix=at(x, 0.12, 0.17, rx=math.radians(80)))
    katori = [(0.0, 0.0), (0.028, 0.0), (0.042, 0.03), (0.039, 0.031), (0.024, 0.004), (0.0, 0.004)]
    for x, y, z in ((0.12, -0.06, 0.0), (0.12, -0.06, 0.012), (0.2, -0.04, 0.0)):
        k.add(lathe(katori, 12), "metal", OLD_BRASS, smooth=True, matrix=at(x, y, z))
    lota = [(0.0, 0.0), (0.035, 0.0), (0.04, 0.008), (0.06, 0.035), (0.064, 0.058), (0.055, 0.083), (0.035, 0.1), (0.03, 0.114), (0.043, 0.127), (0.041, 0.131), (0.027, 0.12), (0.0, 0.108)]
    k.add(lathe(lota, 14), "metal", OLD_BRASS, smooth=True, matrix=at(0.24, 0.05))


# --- Dinesh's room ------------------------------------------------------------------------------------


def chair(k):
    """A plain wooden chair with a slatted back, its seat worn pale (0.45 × 0.45 m, the seat at
    0.45 m, the back to 0.9 m)."""
    s, h = 0.42, 0.45
    lx = s / 2 - 0.025
    for sx in (-1, 1):
        k.add(box((0.035, 0.035, h), (sx * lx, -lx, h / 2)), "wood", WORN_DARK)
        k.add(box((0.035, 0.035, 0.9), (sx * lx, lx, 0.45), top_scale=(1.0, 1.0)), "wood", WORN_DARK)
        k.add(box((0.025, 2 * lx, 0.025), (sx * lx, 0.0, 0.15)), "wood", WORN_DARK)
    k.add(box((2 * lx, 0.025, 0.025), (0.0, -lx, 0.18)), "wood", WORN_DARK)
    k.add(box((s, s, 0.03), (0.0, 0.0, h + 0.015)), "wood", WORN)
    for z in (0.62, 0.84):
        k.add(box((2 * lx, 0.025, 0.05), (0.0, lx, z)), "wood", WORN)
    for x in (-0.08, 0.0, 0.08):
        k.add(box((0.03, 0.015, 0.2), (x, lx, 0.73)), "wood", WORN)


def two_in_one(k):
    """A cassette two-in-one: a black and silver plastic case, two round speaker grilles, the
    cassette door in the middle under a tuning scale, piano keys along the top, a carry handle and a
    folded antenna (0.42 × 0.12 × 0.2 m)."""
    w, d, h = 0.42, 0.11, 0.18
    k.add(box((w, d, h), (0.0, 0.0, h / 2), top_scale=(0.98, 0.92)), "plastic", (0.02, 0.02, 0.022))
    front = -d / 2
    k.add(box((w - 0.02, 0.004, 0.035), (0.0, front - 0.002, h - 0.03)), "plastic", (0.3, 0.3, 0.3))
    k.add(box((0.15, 0.003, 0.012), (0.0, front - 0.004, h - 0.03)), "plastic", (0.6, 0.55, 0.4))
    for x in (-0.13, 0.13):
        k.add(lathe([(0.0, 0.0), (0.06, 0.0), (0.058, 0.006), (0.0, 0.008)], 14), "metal", (0.12, 0.12, 0.12), smooth=True, matrix=at(x, front, 0.075, rx=math.pi / 2))
        k.add(lathe([(0.0, 0.0), (0.02, 0.0), (0.0, 0.012)], 10), "plastic", (0.25, 0.25, 0.25), smooth=True, matrix=at(x, front - 0.007, 0.075, rx=math.pi / 2))
    k.add(box((0.12, 0.006, 0.08), (0.0, front - 0.003, 0.07)), "plastic", (0.05, 0.045, 0.04))
    k.add(box((0.08, 0.004, 0.035), (0.0, front - 0.006, 0.075)), "plastic", (0.12, 0.09, 0.06))
    for i in range(6):
        k.add(box((0.022, 0.03, 0.012), (-0.06 + i * 0.024, 0.0, h + 0.004)), "plastic", (0.35, 0.35, 0.34))
    for sx in (-1, 1):
        k.add(box((0.015, 0.02, 0.03), (sx * 0.12, 0.0, h + 0.012)), "plastic", (0.02, 0.02, 0.022))
    k.add(box((0.26, 0.02, 0.016), (0.0, 0.0, h + 0.03)), "plastic", (0.02, 0.02, 0.022))
    k.add(rod((-0.18, d / 2 - 0.01, h + 0.005), (0.18, d / 2 - 0.01, h + 0.005), 0.003, 6), "metal", STEEL)


def debris(k):
    """What eleven years of hiding left on the floor by the charpai: empty bottles, some on their
    sides, opened food tins, yellowed newspapers, a filthy quilt in a heap (1.3 × 1.0 m)."""
    hsh = Hash(1997)
    # The quilt heap.
    k.add(box((0.7, 0.5, 0.14), (-0.25, 0.2, 0.07), top_scale=(0.7, 0.6), top_shift=(0.05, -0.02)), "jute", (0.12, 0.09, 0.06))
    k.add(box((0.5, 0.45, 0.08), (-0.1, 0.05, 0.04), top_scale=(0.8, 0.7)), "jute", (0.1, 0.075, 0.05))
    # Newspapers.
    for i in range(7):
        x, y, a = hsh.range(-0.55, 0.55), hsh.range(-0.45, 0.4), hsh.range(0.0, math.pi)
        k.add(box((0.38, 0.28, 0.003), (0.0, 0.0, 0.0015 + 0.003 * i)), "jute", (0.36, 0.33, 0.24) if i % 2 else (0.3, 0.27, 0.19), matrix=at(x, y, 0.0, rz=a))
    # Bottles: dark green and brown glass (glossy, not see-through), standing and lying.
    bottle = [(0.0, 0.0), (0.032, 0.0), (0.034, 0.01), (0.034, 0.17), (0.026, 0.2), (0.012, 0.22), (0.012, 0.26), (0.0, 0.26)]
    for i in range(7):
        x, y = hsh.range(0.0, 0.6), hsh.range(-0.45, 0.45)
        col = (0.02, 0.06, 0.03) if i % 3 else (0.08, 0.035, 0.01)
        if i % 2:
            k.add(lathe(bottle, 8), "plastic", col, smooth=True, matrix=at(x, y, 0.034, ry=math.pi / 2, rz=hsh.range(0.0, math.pi)) @ at(0.0, 0.0, -0.13))
        else:
            k.add(lathe(bottle, 8), "plastic", col, smooth=True, matrix=at(x, y))
    # Tins, opened, a lid bent up.
    tin = [(0.0, 0.0), (0.04, 0.0), (0.042, 0.004), (0.042, 0.1), (0.0, 0.1)]
    for i in range(5):
        x, y = hsh.range(-0.6, 0.2), hsh.range(-0.5, -0.1)
        k.add(lathe(tin, 10), "metal", (0.35, 0.33, 0.3), smooth=True, matrix=at(x, y))
        k.add(disc(0.038, 10, 0.0), "metal", (0.3, 0.28, 0.25), matrix=at(x + 0.03, y, 0.1, rx=math.radians(70)))


# --- The baoli ---------------------------------------------------------------------------------------


def sluice_valve(k):
    """A baoli sluice valve at a landing's wall: a cast-iron pedestal on its foot plate, the threaded
    stem rising out of its head, a spoked hand-wheel to turn it, the pipe down into the step and a
    bracket to the wall behind; rust over old black paint (0.5 × 0.4 m, the wheel at 0.95 m; the wall
    at +Y 0.2)."""
    k.add(box((0.3, 0.24, 0.025), (0.0, 0.0, 0.0125)), "metal", IRON)
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(lathe([(0.0, 0.0), (0.012, 0.0), (0.012, 0.012), (0.0, 0.016)], 6), "metal", RUST, matrix=at(sx * 0.12, sy * 0.09, 0.025))
    k.add(lathe([(0.0, 0.025), (0.09, 0.025), (0.08, 0.06), (0.05, 0.1), (0.045, 0.6), (0.06, 0.64), (0.07, 0.72), (0.0, 0.72)], 12), "metal", IRON, smooth=True)
    k.add(box((0.16, 0.16, 0.08), (0.0, 0.0, 0.74)), "metal", RUST)
    k.add(rod((0.0, 0.0, 0.78), (0.0, 0.0, 1.04), 0.016, 8), "metal", (0.13, 0.08, 0.05), smooth=True)
    for z in linspace(0.8, 1.0, 9):
        k.add(lathe([(0.016, z), (0.019, z + 0.006), (0.016, z + 0.012)], 8, closed=True), "metal", (0.1, 0.06, 0.04), smooth=True)
    zw = 0.95
    ring = [(0.21 * math.cos(a), 0.21 * math.sin(a), zw) for a in linspace(0.0, 2 * math.pi, 21)[:-1]]
    k.add(sweep(ring, circle(0.014, 6), closed=True), "metal", IRON, smooth=True)
    k.add(lathe([(0.0, zw - 0.03), (0.045, zw - 0.03), (0.045, zw + 0.03), (0.0, zw + 0.03)], 10), "metal", RUST, smooth=True)
    for i in range(5):
        a = math.radians(18 + 72 * i)
        k.add(rod((0.04 * math.cos(a), 0.04 * math.sin(a), zw), (0.205 * math.cos(a), 0.205 * math.sin(a), zw), 0.009, 5), "metal", IRON)
    k.add(rod((0.205 * math.cos(math.radians(18)), 0.205 * math.sin(math.radians(18)), zw), (0.205 * math.cos(math.radians(18)), 0.205 * math.sin(math.radians(18)), zw + 0.1), 0.012, 6), "metal", (0.13, 0.08, 0.05), smooth=True)
    # Bracket back to the wall, and the pipe going down behind into the stone.
    k.add(beam((0.0, 0.06, 0.7), (0.0, 0.2, 0.7), 0.04, 0.05), "metal", IRON)
    k.add(box((0.14, 0.012, 0.12), (0.0, 0.194, 0.7)), "metal", IRON)
    k.add(rod((0.0, 0.14, 0.0), (0.0, 0.14, 0.5), 0.05, 10), "metal", RUST, smooth=True)
    k.add(lathe([(0.0, 0.0), (0.075, 0.0), (0.075, 0.03), (0.0, 0.03)], 10), "metal", IRON, smooth=True, matrix=at(0.0, 0.14, 0.48))


def chunni(k):
    """A red chunni snagged on the baoli's lowest step: thin cloth lying across the step's tread,
    over its nose and down its riser, the rest trailing on the floor in loose folds, the dye gone
    dark with water (1.5 × 0.9 m; the step's riser at y = 0, its tread at z 0.18 behind it)."""
    step = 0.18
    nu, nv = 24, 18
    x0, x1 = -0.55, 0.65
    y0, y1 = -0.75, 0.22

    def surface_z(x, y):
        # Lies on the tread behind the riser, over the nose, down the riser, then on the floor.
        if y > 0.012:
            return step + 0.004
        if y > -0.03:
            t = (0.012 - y) / 0.042
            return step + 0.004 - (step - 0.02) * t * t
        return 0.004

    def point(i, j):
        x = x0 + (x1 - x0) * i / nu
        y = y0 + (y1 - y0) * j / nv
        # The cloth's outline narrows toward its trailing end; folds ripple across it.
        fold = 0.012 * math.sin(9.0 * x + 4.0 * y) + 0.008 * math.cos(13.0 * y - 3.0 * x)
        lift = max(0.0, fold) if y < -0.03 else max(0.0, fold) * 0.4
        skew = 0.18 * (y - y1) * (y - y1)
        return (x + skew * math.sin(2.0 * x), y, surface_z(x, y) + lift)

    k.add(grid_surface(nu, nv, point), "jute", (0.24, 0.02, 0.018), smooth=True)
    # A gold-thread border along one edge.
    edge = [point(nu, j) for j in range(nv + 1)]
    k.add(sweep([(p[0], p[1], p[2] + 0.002) for p in edge], rect(0.002, 0.02), caps=False), "jute", (0.32, 0.2, 0.04))


def baoli_silt(k):
    """The baoli's floor where the water left it: patches of silt, drifts of dead leaves and twigs,
    and a dented brass lota lying on its side (3.0 × 3.0 m)."""
    hsh = Hash(1170)
    for i in range(9):
        r = hsh.range(0.25, 0.55)
        cx, cy = hsh.range(-1.2, 1.2), hsh.range(-1.2, 1.2)
        pts = [(cx + r * math.cos(a) * hsh.range(0.6, 1.1), cy + r * math.sin(a) * hsh.range(0.6, 1.1)) for a in linspace(0.0, 2 * math.pi, 11)[:-1]]
        k.add(prism(pts, 0.0, 0.006 + 0.001 * i), "jute", (0.09, 0.07, 0.045) if i % 2 else (0.07, 0.06, 0.04))
    for i in range(60):
        x, y, a = hsh.range(-1.4, 1.4), hsh.range(-1.4, 1.4), hsh.range(0.0, math.pi)
        tone = hsh.range(0.0, 1.0)
        col = (0.16 + 0.1 * tone, 0.09 + 0.05 * tone, 0.03)
        ln = hsh.range(0.05, 0.1)
        leaf = [(-ln / 2, 0.0), (0.0, -ln * 0.22), (ln / 2, 0.0), (0.0, ln * 0.22)]
        k.add(prism(leaf, 0.0, 0.002), "jute", col, matrix=at(x, y, 0.008, rz=a, rx=hsh.range(-0.2, 0.2)))
    for i in range(8):
        x, y, a = hsh.range(-1.3, 1.3), hsh.range(-1.3, 1.3), hsh.range(0.0, math.pi)
        k.add(rod((x, y, 0.012), (x + 0.25 * math.cos(a), y + 0.25 * math.sin(a), 0.012), 0.007, 4), "jute", (0.08, 0.05, 0.03))
    # The lota on its side, dented at the shoulder (squashed in on one side).
    lota = [(0.0, 0.0), (0.035, 0.0), (0.04, 0.008), (0.06, 0.035), (0.064, 0.058), (0.055, 0.083), (0.035, 0.1), (0.03, 0.114), (0.043, 0.127), (0.041, 0.131), (0.027, 0.12), (0.0, 0.108)]
    bm = lathe(lota, 14)
    for v in bm.verts:
        if v.co.x > 0.02 and 0.03 < v.co.z < 0.09:
            v.co.x *= 0.82
    k.add(bm, "metal", (0.3, 0.2, 0.07), smooth=True, matrix=at(0.6, -0.4, 0.06, ry=math.pi / 2, rz=0.7))


KINDS = {
    "ledger": ledger,
    "reel-recorder": reel_recorder,
    "combination-lock": combination_lock,
    "safe": safe,
    "brass-lamps": brass_lamps,
    "portrait-frame": portrait_frame,
    "takht": takht,
    "hookah": hookah,
    "cradle": cradle,
    "palang": palang,
    "dressing-table": dressing_table,
    "chulha": chulha,
    "thali-place": thali_place,
    "thalis": thalis,
    "chair": chair,
    "two-in-one": two_in_one,
    "debris": debris,
    "sluice-valve": sluice_valve,
    "chunni": chunni,
    "baoli-silt": baoli_silt,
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

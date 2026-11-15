"""Props for the Primary Health Centre and the school hostel (BUILD_PLAN P16.5, GDD §2.3, §4 Night 2,
§6.2, §10, §14): the cholera ward of August 1986 and the girls' hostel across the yard. No brands.

One generator, one `--kind` per model, on `props.py`'s helpers and conventions (metres; standing on
the origin plane, the footprint centred on it, the front −Y in Blender so +Z in glTF; parts carry
their colour in `Col` and join by surface, one mesh per material; deterministic):
  ward: hospital-bed, drip-stand, saline-crate, medicine-bottles
  records and morgue: file-rack, morgue-slab
  hostel: school-bell (hangs from the origin, down from z = 0), slippers, slippers-row

Dressed with dignity (GDD §14): the drip stands hang empty, the saline crates are empty, the morgue's
slabs carry only a sheet's folds, and the children are only their slippers.

Run: scripts/blender/run.sh scripts/blender/props-phc.py out.glb --kind hospital-bed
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
    STEEL,
    Hash,
    Kit,
    at,
    beam,
    box,
    circle,
    lathe,
    linspace,
    rect,
    rod,
    sweep,
)

# Shared colours (linear RGB).
ENAMEL = (0.52, 0.53, 0.49)  # an iron bed's white enamel, gone grey
PINE = (0.36, 0.26, 0.14)
PINE_DARK = (0.27, 0.19, 0.1)
CARD = (0.4, 0.34, 0.23)
CEMENT = (0.3, 0.29, 0.27)
CEMENT_DARK = (0.2, 0.195, 0.18)
SHEET = (0.5, 0.5, 0.465)
BRONZE = (0.3, 0.2, 0.085)
TAPE = (0.33, 0.035, 0.025)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--kind", choices=sorted(KINDS), required=True)
    return p.parse_args(argv)


def grid_surface(nu, nv, point):
    """A quad grid of (nu + 1) × (nv + 1) vertices at `point(i, j)`, faces up (+Z) when the grid
    runs +X along i and +Y along j."""
    bm = bmesh.new()
    verts = [[bm.verts.new(point(i, j)) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((verts[i][j], verts[i + 1][j], verts[i + 1][j + 1], verts[i][j + 1]))
    return bm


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


# --- The ward ---------------------------------------------------------------------------------------


def hospital_bed(k):
    """An iron hospital bed of the 1980s: round tubes in grey-white enamel, an arched head panel and a
    lower foot panel with bars, angle-iron side rails, a thin mattress under a sheet, a pillow and a
    folded blanket at the foot (1.95 × 0.92 m; the mattress's top 0.52 m up, so a shade lying on it
    rests where it would on a charpai; the head at +Y, the foot toward the front)."""
    lx, ly, r = 0.44, 0.95, 0.017
    head_h, foot_h = 1.05, 0.8
    for sx in (-1, 1):
        k.add(rod((sx * lx, ly, 0.0), (sx * lx, ly, head_h), r, 6), "paint", ENAMEL, smooth=True)
        k.add(rod((sx * lx, -ly, 0.0), (sx * lx, -ly, foot_h), r, 6), "paint", ENAMEL, smooth=True)
        # Rubber feet, dark.
        for y in (ly, -ly):
            k.add(rod((sx * lx, y, 0.0), (sx * lx, y, 0.03), r + 0.004, 6), "paint", (0.03, 0.03, 0.03))
        # Angle-iron side rail.
        k.add(box((0.035, 2 * ly, 0.035), (sx * lx, 0.0, 0.42)), "paint", ENAMEL)
    # Head panel: an arched top rail, a lower rail, five bars.
    top = [(x, ly, head_h - 0.05 + 0.06 * (1 - (x / lx) ** 2)) for x in linspace(-lx, lx, 9)]
    k.add(sweep(top, circle(r, 6), caps=False), "paint", ENAMEL, smooth=True)
    k.add(rod((-lx, ly, 0.6), (lx, ly, 0.6), r * 0.8, 6, caps=False), "paint", ENAMEL, smooth=True)
    for x in (-0.3, -0.15, 0.0, 0.15, 0.3):
        z1 = head_h - 0.05 + 0.06 * (1 - (x / lx) ** 2)
        k.add(rod((x, ly, 0.6), (x, ly, z1), 0.009, 5, caps=False), "paint", ENAMEL)
    # Foot panel: straight rails and four bars.
    k.add(rod((-lx, -ly, foot_h - 0.02), (lx, -ly, foot_h - 0.02), r, 6, caps=False), "paint", ENAMEL, smooth=True)
    k.add(rod((-lx, -ly, 0.56), (lx, -ly, 0.56), r * 0.8, 6, caps=False), "paint", ENAMEL, smooth=True)
    for x in (-0.22, -0.075, 0.075, 0.22):
        k.add(rod((x, -ly, 0.56), (x, -ly, foot_h - 0.02), 0.009, 5, caps=False), "paint", ENAMEL)
    # The spring base: four straps across under the mattress.
    for y in (-0.65, -0.22, 0.22, 0.65):
        k.add(box((2 * lx, 0.05, 0.008), (0.0, y, 0.415)), "metal", (0.2, 0.19, 0.17))
    # Mattress, sheet, pillow, the folded blanket.
    k.add(box((0.86, 1.86, 0.09), (0.0, 0.0, 0.465), top_scale=(0.97, 0.985)), "jute", (0.3, 0.31, 0.3))
    k.add(box((0.84, 1.8, 0.012), (0.0, 0.0, 0.516)), "jute", SHEET)
    k.add(box((0.6, 0.34, 0.09), (0.0, 0.7, 0.565), top_scale=(0.85, 0.7)), "jute", (0.47, 0.47, 0.44))
    k.add(box((0.8, 0.34, 0.06), (0.0, -0.68, 0.55), top_scale=(0.96, 0.9)), "jute", (0.085, 0.095, 0.085))


def drip_stand(k):
    """A chromed drip stand: four splayed feet on castors, the pole, a collar, and a crossbar with two
    hooks, hanging nothing (0.56 m across, 1.9 m tall)."""
    chrome, dark = (0.5, 0.5, 0.48), (0.04, 0.04, 0.04)
    for i in range(4):
        a = math.radians(45 + 90 * i)
        c, s = math.cos(a), math.sin(a)
        k.add(beam((0.0, 0.0, 0.085), (0.26 * c, 0.26 * s, 0.05), 0.02, 0.025), "metal", chrome)
        k.add(rod((0.26 * c - 0.012 * s, 0.26 * s + 0.012 * c, 0.022), (0.26 * c + 0.012 * s, 0.26 * s - 0.012 * c, 0.022), 0.022, 8), "paint", dark)
    k.add(lathe([(0.0, 0.06), (0.03, 0.06), (0.03, 0.11), (0.0, 0.11)], 8), "metal", chrome, smooth=True)
    k.add(rod((0.0, 0.0, 0.11), (0.0, 0.0, 1.86), 0.011, 8, caps=False), "metal", chrome, smooth=True)
    k.add(lathe([(0.0, 1.0), (0.018, 1.0), (0.018, 1.04), (0.0, 1.04)], 8), "metal", chrome, smooth=True)
    k.add(rod((-0.16, 0.0, 1.86), (0.16, 0.0, 1.86), 0.008, 6), "metal", chrome, smooth=True)
    for sx in (-1, 1):
        hook = [(sx * 0.16, 0.0, 1.86), (sx * 0.18, 0.0, 1.84), (sx * 0.2, 0.0, 1.86), (sx * 0.2, 0.0, 1.89)]
        k.add(sweep(hook, circle(0.004, 4), caps=False), "metal", chrome)
    k.add(lathe([(0.0, 1.86), (0.014, 1.86), (0.0, 1.9)], 8), "metal", chrome, smooth=True)


def saline_crate(k):
    """An empty wooden crate for twelve saline bottles: a slatted pine box with cleated ends, a
    cardboard grid of empty cells inside and a paper label on its front (0.62 × 0.42 × 0.3 m; it
    stacks on its 0.3 m height)."""
    w, d, h, t = 0.62, 0.42, 0.3, 0.015
    k.add(box((w - 0.02, d - 0.02, t), (0.0, 0.0, t / 2)), "wood", PINE_DARK)
    for sy in (-1, 1):
        for z, tone in ((0.075, PINE), (0.225, PINE_DARK)):
            k.add(box((w, t, 0.12), (0.0, sy * (d / 2 - t / 2), z)), "wood", tone)
    for sx in (-1, 1):
        k.add(box((t, d - 2 * t, h - 0.01), (sx * (w / 2 - t / 2), 0.0, (h - 0.01) / 2)), "wood", PINE)
        # Cleats and hand-holds' battens on the ends.
        k.add(box((0.02, d - 2 * t, 0.04), (sx * (w / 2 + 0.01), 0.0, h - 0.06)), "wood", PINE_DARK)
        for sy in (-1, 1):
            k.add(box((0.03, 0.03, h), (sx * (w / 2 - 0.03), sy * (d / 2 - 0.03), h / 2)), "wood", PINE_DARK)
    # The cells: four by three, empty.
    for x in (-0.145, 0.0, 0.145):
        k.add(box((0.004, d - 2 * t - 0.01, 0.2), (x, 0.0, t + 0.1)), "wood", CARD)
    for y in (-0.064, 0.064):
        k.add(box((w - 2 * t - 0.01, 0.004, 0.2), (0.0, y, t + 0.1)), "wood", CARD)
    # A label pasted on the front slat.
    k.add(box((0.24, 0.003, 0.075), (-0.1, -d / 2 - 0.0015, 0.225)), "jute", (0.55, 0.5, 0.36))


def medicine_bottles(k):
    """A dispensary shelf's bottles: amber, cobalt and green glass and a white jar or two, capped, in
    an uneven row (0.9 × 0.2 m; glossy, not transparent: they stand dark on the shelf)."""
    h = Hash(8611)
    amber, cobalt, green, white = (0.11, 0.045, 0.01), (0.02, 0.03, 0.11), (0.14, 0.18, 0.14), (0.5, 0.5, 0.47)
    kinds = [
        # (profile, colour, cap height)
        ([(0.0, 0.0), (0.034, 0.0), (0.036, 0.012), (0.036, 0.13), (0.03, 0.15), (0.013, 0.162), (0.013, 0.18), (0.0, 0.18)], amber, 0.18),
        ([(0.0, 0.0), (0.026, 0.0), (0.027, 0.008), (0.027, 0.085), (0.02, 0.1), (0.011, 0.106), (0.011, 0.12), (0.0, 0.12)], amber, 0.12),
        ([(0.0, 0.0), (0.03, 0.0), (0.031, 0.01), (0.031, 0.11), (0.024, 0.128), (0.012, 0.135), (0.012, 0.15), (0.0, 0.15)], cobalt, 0.15),
        ([(0.0, 0.0), (0.04, 0.0), (0.041, 0.012), (0.041, 0.16), (0.03, 0.19), (0.015, 0.2), (0.015, 0.22), (0.0, 0.22)], green, 0.22),
        ([(0.0, 0.0), (0.045, 0.0), (0.046, 0.01), (0.046, 0.09), (0.04, 0.1), (0.0, 0.1)], white, 0.1),
    ]
    x = -0.42
    while x < 0.42:
        prof, col, top = kinds[int(h.range(0, len(kinds) - 0.001))]
        y = h.range(-0.05, 0.05)
        k.add(lathe(prof, 8), "plastic", col, smooth=True, matrix=at(x, y))
        cap = [(0.0, top), (0.015, top), (0.015, top + 0.016), (0.0, top + 0.016)]
        if col is white:
            cap = [(0.0, top), (0.044, top), (0.044, top + 0.02), (0.0, top + 0.02)]
        k.add(lathe(cap, 8), "plastic", (0.45, 0.44, 0.4) if col is not white else (0.06, 0.12, 0.2), smooth=True, matrix=at(x, y))
        x += h.range(0.07, 0.11)


# --- Records and the morgue ---------------------------------------------------------------------


def file_rack(k):
    """A slotted-angle steel rack of the records room, grey-green, its five shelves loaded with tied
    piles of buff and pink file covers and red cloth bundles (bastas), the government's way of
    keeping a town's patients (1.2 × 0.42 × 2.0 m)."""
    w, d, hgt = 1.2, 0.42, 2.0
    steel = (0.13, 0.16, 0.14)
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * (w / 2 - 0.018), sy * (d / 2 - 0.018)
            k.add(box((0.036, 0.004, hgt), (x, y + sy * 0.016, hgt / 2)), "paint", steel)
            k.add(box((0.004, 0.036, hgt), (x + sx * 0.016, y, hgt / 2)), "paint", steel)
    shelves = (0.08, 0.48, 0.88, 1.28, 1.68, 1.99)
    for z in shelves:
        k.add(box((w, d, 0.012), (0.0, 0.0, z)), "paint", steel)
    h = Hash(4127)
    covers = ((0.42, 0.33, 0.19), (0.5, 0.41, 0.25), (0.46, 0.3, 0.26), (0.38, 0.3, 0.18))
    for z0 in shelves[:5]:
        x = -w / 2 + 0.05
        while x < w / 2 - 0.25:
            base = z0 + 0.006
            if h.next() < 0.22:
                # A red cloth bundle: a soft, squat block, its ends knotted over the top.
                bw = h.range(0.28, 0.36)
                bh = h.range(0.12, 0.17)
                k.add(box((bw, 0.3, bh), (x + bw / 2, h.range(-0.02, 0.02), base + bh / 2), top_scale=(0.92, 0.88)), "jute", (0.3, 0.04, 0.03))
                k.add(box((0.05, 0.31, 0.025), (x + bw / 2, 0.0, base + bh + 0.004)), "jute", (0.26, 0.03, 0.025))
                k.add(box((0.07, 0.05, 0.04), (x + bw / 2, -0.02, base + bh + 0.02)), "jute", (0.26, 0.03, 0.025))
                x += bw + h.range(0.02, 0.05)
            else:
                # A pile of covers, a little askew, tied with red tape.
                count = int(h.range(3, 8))
                pw, pd = 0.34, 0.25
                z = base
                for _ in range(count):
                    th = h.range(0.018, 0.035)
                    col = covers[int(h.range(0, 3.999))]
                    k.add(box((pw, pd, th), (x + pw / 2 + h.range(-0.012, 0.012), h.range(-0.015, 0.015), z + th / 2)), "jute", col, matrix=None)
                    z += th
                k.add(box((0.012, pd + 0.006, z - base + 0.004), (x + pw / 2, 0.0, base + (z - base) / 2)), "jute", TAPE)
                x += pw + h.range(0.02, 0.06)


def morgue_slab(k):
    """A cast-cement post-mortem slab on its plinth: a lipped top draining to the foot, under a white
    sheet thrown over it, crumpled and hanging down its sides; nothing shaped beneath (GDD §14)
    (2.0 × 0.8 m, 0.85 m to the top; the head at +Y)."""
    k.add(box((0.5, 1.4, 0.06), (0.0, 0.0, 0.03)), "concrete", CEMENT_DARK)
    k.add(box((0.42, 1.3, 0.7), (0.0, 0.0, 0.41)), "concrete", CEMENT)
    k.add(box((0.8, 2.0, 0.1), (0.0, 0.0, 0.8)), "concrete", (0.34, 0.33, 0.31))
    for sx in (-1, 1):
        k.add(box((0.035, 2.0, 0.03), (sx * 0.3825, 0.0, 0.865)), "concrete", (0.34, 0.33, 0.31))
    k.add(box((0.73, 0.035, 0.03), (0.0, 0.9825, 0.865)), "concrete", (0.34, 0.33, 0.31))
    # The drain's spout at the foot and the bucket's place under it.
    k.add(box((0.06, 0.12, 0.04), (0.0, -1.04, 0.79)), "concrete", CEMENT_DARK)

    # The sheet: a grid over the top, its outside hanging down the sides in loose folds.
    top = 0.895
    hx, hy = 0.41, 1.01
    ex, ey = 0.68, 1.26
    nu, nv = 14, 26

    def point(i, j):
        gx = -ex + 2 * ex * i / nu
        gy = -ey + 2 * ey * j / nv
        qx = max(-hx, min(hx, gx))
        qy = max(-hy, min(hy, gy))
        dx, dy = gx - qx, gy - qy
        dist = math.hypot(dx, dy)
        crumple = (
            0.012 * math.sin(7.3 * gx + 2.1 * gy) * math.cos(4.1 * gy + 0.7)
            + 0.008 * math.sin(13.0 * gy + 3.0 * gx)
            + 0.006 * math.cos(11.0 * gx - 5.0 * gy)
        )
        if dist < 1e-6:
            # A soft rise along the middle, as cloth lies over cloth: no outline under it.
            rise = 0.03 * (1 - (gx / hx) ** 2) * (1 - (gy / hy) ** 4)
            return (gx, gy, top + 0.012 + rise + crumple)
        fold = 0.025 * max(0.0, math.sin(gy * 11.0 + gx * 9.0)) + 0.012
        nx, ny = dx / dist, dy / dist
        return (qx + nx * fold, qy + ny * fold, top + 0.012 - dist * 0.9 + crumple * 0.5)

    k.add(grid_surface(nu, nv, point), "jute", SHEET, smooth=True)


# --- The hostel -------------------------------------------------------------------------------------


def school_bell(k):
    """The hostel's bell in its belfry, hanging from the origin: an iron-strapped wooden headstock on
    stub axles, a cast bronze bell (0.44 m at the mouth), its clapper, and the rope from the
    headstock's lever hanging a metre down (0.6 × 0.5 × 1.4 m, down from z = 0)."""
    iron = (0.05, 0.045, 0.04)
    k.add(box((0.46, 0.12, 0.1), (0.0, 0.0, -0.05)), "wood", (0.14, 0.09, 0.05))
    for x in (-0.12, 0.12):
        k.add(box((0.03, 0.13, 0.11), (x, 0.0, -0.05)), "metal", iron)
    for sx in (-1, 1):
        k.add(rod((sx * 0.23, 0.0, -0.05), (sx * 0.3, 0.0, -0.05), 0.02, 8), "metal", iron, smooth=True)
    # Lever and rope (the rope ties to the lever's end and hangs to the belfry floor's hatch).
    k.add(beam((0.0, -0.06, -0.06), (0.0, -0.32, -0.02), 0.04, 0.03), "wood", (0.14, 0.09, 0.05))
    k.add(rod((0.0, -0.31, -0.03), (0.0, -0.31, -1.35), 0.011, 6), "rope", (0.36, 0.28, 0.17), smooth=True)
    # The bell: crown, shoulder, waist, sound bow, lip (outside up, then inside down).
    z0, H = -0.5, 0.4
    outside = [(0.0, H + 0.012), (0.09, H + 0.012), (0.12, H - 0.01), (0.13, H - 0.07), (0.15, H - 0.18), (0.18, H - 0.29), (0.215, 0.05), (0.225, 0.012), (0.222, 0.0)]
    inside = [(0.2, 0.0), (0.195, 0.04), (0.165, 0.11), (0.135, 0.2), (0.115, 0.3), (0.09, H - 0.03), (0.0, H - 0.03)]
    profile = [(r, z0 + z) for r, z in reversed(inside)] + [(r, z0 + z) for r, z in reversed(outside)]
    k.add(lathe(profile, 20), "metal", BRONZE, smooth=True)
    k.add(lathe([(0.0, z0 + H), (0.05, z0 + H), (0.05, z0 + H + 0.07), (0.0, z0 + H + 0.08)], 10), "metal", BRONZE, smooth=True)
    for dz, r in ((0.07, 0.212), (0.32, 0.135)):
        band = [(r - 0.002, z0 + dz), (r + 0.006, z0 + dz), (r + 0.006, z0 + dz + 0.012), (r - 0.002, z0 + dz + 0.012)]
        k.add(lathe(band, 20, closed=True), "metal", (0.26, 0.17, 0.07), smooth=True)
    k.add(rod((0.0, 0.0, z0 + H - 0.03), (0.0, 0.0, z0 + 0.04), 0.008, 6), "metal", iron, smooth=True)
    k.add(lathe([(0.0, z0 + 0.0), (0.03, z0 + 0.015), (0.035, z0 + 0.04), (0.02, z0 + 0.07), (0.0, z0 + 0.075)], 10), "metal", iron, smooth=True)


SOLE = [
    (0.0, -0.5), (0.36, -0.46), (0.5, -0.3), (0.52, -0.05), (0.42, 0.2), (0.38, 0.42),
    (0.28, 0.5), (-0.28, 0.5), (-0.38, 0.42), (-0.42, 0.2), (-0.5, -0.05), (-0.5, -0.3), (-0.36, -0.46),
]


def chappal(k, x, y, rz, length, width, mirror, sole_rgb, edge_rgb, strap_rgb):
    """One rubber hawai chappal at (x, y) turned rz: a foot-shaped sole, white on a coloured base, a
    V strap from the toe post to the sides (toe toward −Y, `mirror` for the right foot)."""
    s = -1.0 if mirror else 1.0
    outline = [(s * u * width, -v * length) for u, v in SOLE]
    if mirror:
        outline.reverse()
    m = at(x, y, 0.0, rz=rz)
    k.add(prism(outline, 0.0, 0.007), "plastic", edge_rgb, matrix=m)
    k.add(prism([(px * 0.97, py * 0.97) for px, py in outline], 0.007, 0.011), "plastic", sole_rgb, matrix=m)
    post = (s * 0.1 * width, -0.34 * length, 0.012)
    for side in (-1, 1):
        strap = [post, (s * 0.05 * width + side * 0.28 * width, -0.12 * length, 0.024), (side * 0.47 * width, 0.02 * length, 0.012)]
        k.add(sweep(strap, rect(0.004, 0.011), caps=False), "plastic", strap_rgb, matrix=m)


def slippers(k):
    """A girl's pair of rubber hawai chappals, side by side and a little splayed, as left by a bed
    (0.16 × 0.19 m; blue)."""
    sole, edge, strap = (0.55, 0.56, 0.58), (0.04, 0.1, 0.3), (0.03, 0.07, 0.26)
    chappal(k, -0.042, 0.0, math.radians(-6), 0.2, 0.072, False, sole, edge, strap)
    chappal(k, 0.042, 0.01, math.radians(5), 0.2, 0.072, True, sole, edge, strap)


def slippers_row(k):
    """Seven pairs of small children's chappals in a row along X, the way children leave them at a
    door before they go up: blue, red, green, yellow, pink; one pair askew (1.45 × 0.2 m)."""
    h = Hash(1986)
    sole = (0.55, 0.56, 0.58)
    colours = [
        ((0.04, 0.1, 0.3), (0.03, 0.07, 0.26)),
        ((0.3, 0.03, 0.02), (0.26, 0.025, 0.02)),
        ((0.04, 0.16, 0.05), (0.03, 0.12, 0.04)),
        ((0.45, 0.33, 0.03), (0.4, 0.28, 0.02)),
        ((0.5, 0.15, 0.2), (0.42, 0.11, 0.16)),
        ((0.04, 0.1, 0.3), (0.03, 0.07, 0.26)),
        ((0.3, 0.03, 0.02), (0.26, 0.025, 0.02)),
    ]
    for i, (edge, strap) in enumerate(colours):
        cx = -0.63 + i * 0.21
        length = h.range(0.15, 0.19)
        width = length * 0.37
        askew = i == 4
        rz0 = h.range(-0.08, 0.08)
        chappal(k, cx - width * 0.62, h.range(-0.01, 0.01), rz0 - 0.05, length, width, False, sole, edge, strap)
        if askew:
            chappal(k, cx + width * 0.9, 0.05, rz0 + 0.6, length, width, True, sole, edge, strap)
        else:
            chappal(k, cx + width * 0.62, h.range(-0.01, 0.015), rz0 + 0.05, length, width, True, sole, edge, strap)


KINDS = {
    "hospital-bed": hospital_bed,
    "drip-stand": drip_stand,
    "saline-crate": saline_crate,
    "medicine-bottles": medicine_bottles,
    "file-rack": file_rack,
    "morgue-slab": morgue_slab,
    "school-bell": school_bell,
    "slippers": slippers,
    "slippers-row": slippers_row,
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

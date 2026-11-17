"""The Post Office and Telephone Exchange's props (BUILD_PLAN P16.4, GDD §4 Night 2, §6.2, §13).

One `--kind` per model, built with `props.py`'s helpers and conventions (metres; standing on the
origin plane, footprint centred, front −Y in Blender = +Z in glTF; parts joined by surface into
one mesh per material, colour in `Col`, no textures):
  switchboard   the manual exchange's cord board: jack field, drops, keyshelf, plugs, cords,
                headset on its hook, the green-shaded lamp over it (the labels are decals)
  letter-sacks  a heap of canvas mail bags, one open and spilling letters (the sorting room)
  pigeonholes   the sorting rack: a grid of pigeonholes over a cupboard, letters stuck in them
  post-counter  a run of the public counter: teak counter and screen, a brass grille
  post-box      the red pillar post box outside
  relay-rack    the exchange's steel relay rack over a row of battery cells
  parcel-scale  the counter's parcel scale: a dial on a cast base under a brass platform
  mail-bag      the postman's canvas panniers, draped from its origin over a bicycle's carrier
  phone-desk    the props library's rotary phone, almirah and bicycle, filed under one material
  almirah-post  (see below)
  bicycle-post

Each kind is filed under one material (`FILED`): indoors `wood` (matte and dielectric; paper,
canvas, bakelite, enamel and brass keep their colours), outdoors `paint`; the switchboard's bulb is
the runtime's unlit `flame`, coloured green. A POI draws one mesh per prop material and layer, and
the post office stands where the town's draw budget is tightest (P16.4: the chowk sees it, the
Talkies and the bus stand at once), so it draws two prop meshes inside and one outside. For the
same reason `phone-desk`, `almirah-post` and `bicycle-post` are the library's rotary phone, steel
almirah and bicycle filed that way.

Run: scripts/blender/run.sh scripts/blender/props-post.py out.glb --kind switchboard
"""

import argparse
import math
import os
import sys

import bpy

# Import the library's helpers from beside this file (and leave no __pycache__ in the repo).
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(__file__))

import props  # noqa: E402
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
    box,
    circle,
    disc,
    lathe,
    linspace,
    rect,
    rod,
    sack,
    spline,
    sweep,
)

# Switchboard layout (Blender frame): the jack panel's face is the plane y = PANEL_Y, the jacks
# stand JACK_PROUD in front of it. Columns and rows are where the prefab's jack spots and label
# decals go (content/pois/post-exchange.ts mirrors these numbers).
PANEL_Y = 0.0
JACK_PROUD = 0.015
COLUMNS = (-0.6, -0.3, 0.0, 0.3, 0.6)
ROWS = (1.45, 0.95)  # jack heights: upper row, lower row
DROP_ABOVE = 0.4
SHELF_TOP = 0.78

BAKELITE = (0.018, 0.014, 0.012)
IVORY = (0.62, 0.58, 0.48)
GREEN_ENAMEL = (0.025, 0.12, 0.05)
# The lamp's bulb (`flame`: unlit, lit by the prefab's lamp level): green, the exchange's glow.
BULB_GREEN = (0.3, 0.95, 0.45)
CORD_RED = (0.22, 0.03, 0.02)
CORD_BROWN = (0.12, 0.06, 0.03)
KHAKI = (0.27, 0.24, 0.15)
KHAKI_DARK = (0.21, 0.19, 0.12)
JUTE = ((0.36, 0.26, 0.13), (0.32, 0.235, 0.12))
POST_RED = (0.36, 0.018, 0.012)
RACK_GREY = (0.13, 0.15, 0.135)
# Paper (linear): white and buff envelopes, blue inland letters, buff postcards.
PAPER = ((0.7, 0.68, 0.6), (0.55, 0.46, 0.3), (0.35, 0.45, 0.6), (0.62, 0.55, 0.38), (0.75, 0.73, 0.66))


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--kind", choices=sorted(KINDS), required=True)
    return p.parse_args(argv)


def letter(k, h, x, y, z, tilt=0.0, scale=1.0):
    """A letter lying at (x, y, z) (its underside), turned at random, tilted `tilt` rad about x."""
    tone = PAPER[int(h.range(0, len(PAPER) - 0.001))]
    w, d = h.range(0.13, 0.17) * scale, h.range(0.08, 0.1) * scale
    k.add(box((w, d, 0.004), (0.0, 0.0, 0.002)), "wood", tone, matrix=at(x, y, z, rz=h.range(0.0, math.pi), rx=tilt))


# --- The exchange --------------------------------------------------------------------------------


def switchboard(k):
    """The cord switchboard (1.6 × 0.72 m, 2.3 m to the lamp): a teak cabinet with an upright
    bakelite jack panel (two rows of five brass jacks, a drop indicator over each, room for a
    label between), the keyshelf at desk height with a row of cord plugs and lever keys, two
    loose cords, the operator's headset on a hook at the left and a green enamel lamp on an arm
    over the panel, its bulb (`flame`) glowing green. The operator sits in front (−Y), knees under the shelf."""
    w = 1.6
    # Cabinet: sides full height at the back, low in front under the shelf; back; cornice.
    for s in (-1, 1):
        k.add(box((0.04, 0.36, 2.0), (s * (w / 2 - 0.02), 0.18, 1.0)), "wood", TEAK)
        k.add(box((0.04, 0.36, SHELF_TOP - 0.04), (s * (w / 2 - 0.02), -0.18, (SHELF_TOP - 0.04) / 2)), "wood", TEAK)
    k.add(box((w - 0.08, 0.02, 1.96), (0.0, 0.35, 0.98)), "wood", WORN_DARK)
    k.add(box((w + 0.06, 0.42, 0.06), (0.0, 0.17, 2.03)), "wood", TEAK_LIGHT)
    k.add(box((w + 0.02, 0.4, 0.03), (0.0, 0.17, 1.985)), "wood", TEAK)
    # The panel below the shelf (modesty board) and the jack panel above it.
    k.add(box((w - 0.08, 0.02, SHELF_TOP - 0.04), (0.0, PANEL_Y + 0.01, (SHELF_TOP - 0.04) / 2)), "wood", TEAK)
    k.add(box((w - 0.08, 0.03, 1.18), (0.0, PANEL_Y + 0.015, SHELF_TOP + 0.59)), "paint", BAKELITE)
    # Teak strips framing the field (the labels fill the panel between the rows), and a brass
    # strip under each row of jacks.
    for z in (SHELF_TOP + 0.02, 1.955):
        k.add(box((w - 0.08, 0.02, 0.03), (0.0, PANEL_Y - 0.008, z)), "wood", TEAK_LIGHT)
    for zj in ROWS:
        k.add(box((w - 0.16, 0.006, 0.035), (0.0, PANEL_Y - 0.003, zj - 0.045)), "metal", (0.3, 0.22, 0.09))
    # Jacks: a brass collar round a black hole; a drop indicator over each (black, ivory shutter).
    collar = [(0.007, 0.0), (0.014, 0.0), (0.014, JACK_PROUD), (0.007, JACK_PROUD)]
    for zj in ROWS:
        for x in COLUMNS:
            out = at(x, PANEL_Y, zj, rx=math.pi / 2)
            k.add(lathe(collar, 8, closed=True), "metal", BRASS, smooth=True, matrix=out)
            k.add(disc(0.0075, 6, JACK_PROUD - 0.004), "paint", DARK, matrix=out)
            zd = zj + DROP_ABOVE
            k.add(rod((x, PANEL_Y, zd), (x, PANEL_Y - 0.03, zd), 0.022, 8), "paint", BAKELITE, smooth=True)
            k.add(box((0.026, 0.004, 0.03), (x, PANEL_Y - 0.032, zd)), "paint", IVORY)
    # The keyshelf, its lip; plugs standing in their holes along the back, lever keys before them.
    k.add(box((w, 0.38, 0.04), (0.0, -0.18, SHELF_TOP - 0.02)), "wood", TEAK_LIGHT)
    k.add(box((w, 0.025, 0.06), (0.0, -0.3625, SHELF_TOP - 0.03)), "wood", TEAK)
    plug = [(0.0, 0.0), (0.011, 0.0), (0.011, 0.06), (0.007, 0.07), (0.0, 0.072)]
    for i, x in enumerate(linspace(-0.66, 0.66, 10)):
        base = at(x, -0.07, SHELF_TOP)
        k.add(lathe(plug, 6), "paint", BAKELITE, smooth=True, matrix=base)
        k.add(rod((x, -0.07, SHELF_TOP + 0.072), (x, -0.07, SHELF_TOP + 0.1), 0.004, 4), "metal", BRASS)
        k.add(box((0.012, 0.012, 0.04), (x, -0.2, SHELF_TOP + 0.02), top_scale=(0.6, 0.6)), "paint", BAKELITE)
        k.add(box((0.028, 0.05, 0.006), (x, -0.2, SHELF_TOP + 0.003)), "metal", STEEL)
    # Two cords out of the shelf: one lying along it, one hanging over its front edge.
    for pts, col in (
        ([(-0.48, -0.07, SHELF_TOP + 0.005), (-0.36, -0.28, SHELF_TOP + 0.006), (-0.12, -0.31, SHELF_TOP + 0.006), (0.05, -0.27, SHELF_TOP + 0.006)], CORD_RED),
        ([(0.33, -0.07, SHELF_TOP + 0.005), (0.4, -0.3, SHELF_TOP + 0.006), (0.43, -0.38, SHELF_TOP - 0.06), (0.45, -0.39, SHELF_TOP - 0.3)], CORD_BROWN),
    ):
        k.add(sweep(spline(pts, 3), circle(0.0055, 4), caps=False), "paint", col)
    k.add(lathe(plug, 6), "paint", BAKELITE, smooth=True, matrix=at(0.05, -0.27, SHELF_TOP + 0.012, ry=math.pi / 2, rz=0.3))
    # The headset on a hook on the left side: headband, earpiece, the mouthpiece on its arm.
    hx, hz = -w / 2 - 0.02, 1.55
    k.add(rod((hx + 0.02, -0.05, hz), (hx - 0.05, -0.05, hz + 0.02), 0.006, 6), "metal", STEEL)
    band = [(hx - 0.04, -0.05 + 0.08 * math.cos(a), hz - 0.02 - 0.09 * math.sin(a)) for a in linspace(0.15, math.pi - 0.15, 8)]
    k.add(sweep(band, rect(0.004, 0.016), up=(1.0, 0.0, 0.0)), "metal", (0.1, 0.1, 0.1))
    ear = [(0.0, 0.0), (0.03, 0.0), (0.032, 0.012), (0.026, 0.022), (0.0, 0.024)]
    k.add(lathe(ear, 10), "paint", BAKELITE, smooth=True, matrix=at(hx - 0.04, 0.03, hz - 0.12, ry=-math.pi / 2))
    k.add(lathe(ear, 10), "paint", BAKELITE, smooth=True, matrix=at(hx - 0.04, -0.13, hz - 0.12, ry=-math.pi / 2))
    arm = [(hx - 0.06, 0.03, hz - 0.12), (hx - 0.09, 0.0, hz - 0.2), (hx - 0.1, -0.06, hz - 0.26)]
    k.add(sweep(arm, circle(0.004, 4)), "metal", STEEL)
    horn = [(0.0, 0.0), (0.012, 0.0), (0.02, 0.03), (0.0, 0.032)]
    k.add(lathe(horn, 8), "paint", BAKELITE, smooth=True, matrix=at(hx - 0.1, -0.06, hz - 0.26, rx=math.radians(60)))
    # The lamp: an arm up from the cornice and out over the panel, a green enamel shade (white
    # inside) looking down at the jack field.
    lamp = (0.0, -0.32, 2.17)
    k.add(sweep([(0.0, 0.25, 2.06), (0.0, 0.22, 2.24), (0.0, 0.0, 2.32), (0.0, -0.25, 2.3), (lamp[0], lamp[1], lamp[2] + 0.1)], circle(0.008, 6)), "metal", (0.12, 0.12, 0.11), smooth=True)
    shade_out = [(0.16, 0.0), (0.12, 0.05), (0.04, 0.1), (0.015, 0.11), (0.0, 0.11)]
    shade_in = [(0.0, 0.1), (0.035, 0.092), (0.11, 0.045), (0.152, 0.002)]
    k.add(lathe(shade_out, 14, caps=False), "paint", GREEN_ENAMEL, smooth=True, matrix=at(*lamp))
    k.add(lathe(shade_in, 14, caps=False), "paint", (0.6, 0.6, 0.55), smooth=True, matrix=at(*lamp))
    # The bulb in the shade's mouth, in the runtime's unlit `flame` material (this run's only
    # kind, so the library's flame colour is set green here): the prefab's lamp there is a
    # shadowless light that drives it (a shadowed bulb's map cost ~40 draws on High).
    props.PLAIN["flame"] = (BULB_GREEN, 1.0, 1.0)
    bulb = [(0.0, -0.035), (0.03, -0.02), (0.035, 0.0), (0.025, 0.025), (0.0, 0.03)]
    k.add(lathe(bulb, 8), "flame", matrix=at(lamp[0], lamp[1], lamp[2] + 0.015))


def relay_rack(k):
    """The exchange's relay rack (1.2 × 0.42 m, 2.0 m tall): a grey-green steel frame with four
    shelves of black relays under steel covers, a fuse strip, and a wooden stand of six lead-acid
    cells at its foot."""
    w, d, h = 1.2, 0.42, 2.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(box((0.045, 0.045, h), (sx * (w / 2 - 0.0225), sy * (d / 2 - 0.0225), h / 2)), "paint", RACK_GREY)
    for z in (0.62, 0.98, 1.34, 1.7, h - 0.02):
        k.add(box((w, d, 0.02), (0.0, 0.0, z)), "paint", RACK_GREY)
    k.add(box((w - 0.06, 0.012, h - 0.6), (0.0, d / 2 - 0.02, 0.3 + h / 2)), "paint", (0.1, 0.11, 0.1))
    for z in (0.64, 1.0, 1.36):
        for i, x in enumerate(linspace(-0.48, 0.48, 8)):
            k.add(box((0.08, 0.16, 0.16), (x, -0.06, z + 0.09)), "paint", BAKELITE)
            k.add(box((0.082, 0.12, 0.02), (x, -0.06, z + 0.18)), "metal", STEEL if i % 3 else (0.4, 0.38, 0.3))
    # The fuse strip on the top shelf: a slate panel with a row of fuses.
    k.add(box((w - 0.1, 0.02, 0.24), (0.0, -0.1, 1.84)), "paint", (0.06, 0.065, 0.07))
    for x in linspace(-0.45, 0.45, 10):
        k.add(box((0.03, 0.03, 0.06), (x, -0.125, 1.84)), "paint", IVORY)
    # Battery cells on a wooden stand under the rack.
    k.add(box((w - 0.1, d - 0.08, 0.16), (0.0, 0.0, 0.08)), "wood", WORN_DARK)
    for x in linspace(-0.45, 0.45, 6):
        k.add(box((0.13, 0.2, 0.3), (x, 0.0, 0.31)), "paint", (0.04, 0.05, 0.045))
        for xo in (-0.03, 0.03):
            k.add(rod((x + xo, 0.0, 0.46), (x + xo, 0.0, 0.49), 0.01, 6), "metal", (0.25, 0.24, 0.22))
    k.add(sweep([(x, 0.0, 0.49) for x in linspace(-0.42, 0.42, 6)], circle(0.006, 4), caps=False), "metal", (0.3, 0.12, 0.06))


# --- The post office -----------------------------------------------------------------------------


def letter_sacks(k):
    """The sorting room's heap (1.9 × 1.6 m, 0.65 m tall): five canvas and jute mail bags, three
    side by side and two across them, the front one slit open with its letters spilt over the
    floor before the heap and over the bags (letters are part of the mesh)."""
    h = Hash(8686)
    tones = (KHAKI, JUTE[0], KHAKI_DARK, JUTE[1], KHAKI)
    k.add(sack(0.95, 0.52, 0.34, cuts=4), "wood", tones[0], smooth=True, matrix=at(-0.52, 0.1, 0.0, rz=math.radians(4)))
    k.add(sack(0.9, 0.5, 0.33, cuts=4), "wood", tones[1], smooth=True, matrix=at(0.0, 0.14, 0.0, rz=math.radians(-6)))
    k.add(sack(0.95, 0.52, 0.34, cuts=4), "wood", tones[2], smooth=True, matrix=at(0.53, 0.08, 0.0, rz=math.radians(8)))
    k.add(sack(0.9, 0.48, 0.3, bend=0.06, cuts=4), "wood", tones[3], smooth=True, matrix=at(-0.26, 0.14, 0.24, rz=math.radians(84)))
    k.add(sack(0.85, 0.46, 0.3, bend=0.06, cuts=4), "wood", tones[4], smooth=True, matrix=at(0.3, 0.1, 0.25, rz=math.radians(98)))
    # The slit-open bag lies in front, its mouth to the front; a tied neck at its back end.
    k.add(sack(0.8, 0.46, 0.22, cuts=4), "wood", KHAKI_DARK, smooth=True, matrix=at(0.15, -0.45, 0.0, rz=math.radians(70)))
    k.add(rod((0.47, -0.33, 0.06), (0.52, -0.31, 0.07), 0.035, 6), "wood", (0.18, 0.16, 0.1))
    # Letters: a fan spilling out over the floor before the open bag, a few over the bags.
    for i in range(46):
        r = h.range(0.05, 0.85)
        a = h.range(-1.25, 1.25)
        x = -0.05 + r * math.sin(a) * 1.05
        y = -0.62 - r * math.cos(a) * 0.55
        letter(k, h, x, y, 0.002 + 0.0045 * (i % 3), tilt=h.range(-0.06, 0.06))
    for x, y, z in ((-0.3, 0.05, 0.53), (-0.15, 0.2, 0.55), (0.25, 0.05, 0.54), (0.42, 0.18, 0.52), (-0.6, 0.1, 0.33), (0.7, 0.0, 0.33), (0.05, -0.32, 0.22), (0.2, -0.5, 0.21)):
        letter(k, h, x, y, z, tilt=h.range(-0.25, 0.25))


def pigeonholes(k):
    """The sorting rack (1.5 × 0.55 m, 1.9 m tall): a cupboard with a sorting ledge at 0.8 m and
    over it a grid of 8 × 5 pigeonholes (the beats of the town's postmen), letters stuck in many."""
    h = Hash(1986)
    w, d = 1.5, 0.55
    # The cupboard: carcass, two doors, the ledge.
    k.add(box((w, d - 0.04, 0.76), (0.0, 0.02, 0.38)), "wood", TEAK)
    for s in (-1, 1):
        k.add(box((w / 2 - 0.02, 0.012, 0.66), (s * w / 4, -d / 2 + 0.034, 0.4)), "wood", WORN_DARK)
        k.add(box((0.012, 0.01, 0.08), (s * 0.04, -d / 2 + 0.024, 0.45)), "metal", BRASS)
    k.add(box((w + 0.04, d, 0.03), (0.0, 0.0, 0.775)), "wood", TEAK_LIGHT)
    # The grid: sides, shelves, dividers, back, top.
    gd, z0, gh = 0.3, 0.79, 1.05
    yc = d / 2 - gd / 2
    cols, rows = 8, 5
    for i in range(cols + 1):
        x = -w / 2 + 0.01 + (w - 0.02) * i / cols
        k.add(box((0.014 if 0 < i < cols else 0.022, gd, gh), (x, yc, z0 + gh / 2)), "wood", TEAK)
    for j in range(rows + 1):
        z = z0 + gh * j / rows
        k.add(box((w, gd, 0.014), (0.0, yc, z)), "wood", TEAK_LIGHT if j < rows else TEAK)
    k.add(box((w, 0.01, gh), (0.0, d / 2 - 0.005, z0 + gh / 2)), "wood", WORN_DARK)
    k.add(box((w + 0.04, gd + 0.03, 0.03), (0.0, yc, z0 + gh + 0.015)), "wood", TEAK)
    # Letters standing in the holes, leaning back.
    cw, rh = (w - 0.02) / cols, gh / rows
    for j in range(rows):
        for i in range(cols):
            if h.next() < 0.4:
                continue
            n = 1 + int(h.range(0, 2.999))
            for m in range(n):
                tone = PAPER[int(h.range(0, len(PAPER) - 0.001))]
                x = -w / 2 + 0.01 + cw * (i + 0.5) + h.range(-0.03, 0.03)
                z = z0 + rh * j + 0.007
                lw, lh = h.range(0.12, 0.15), h.range(0.08, 0.1)
                k.add(box((lw, 0.004, lh), (0.0, 0.0, lh / 2)), "wood", tone, matrix=at(x, yc + 0.03 + 0.012 * m, z, rx=h.range(-0.35, -0.15), rz=h.range(-0.06, 0.06)))


def post_box(k):
    """The red pillar post box (0.62 m plinth, 1.41 m tall): a cylinder with a black foot and a
    domed cap, the posting slot under its hood near the top, the collection door below with a
    cream plate and a keyhole, on a concrete plinth."""
    # The plinth is `paint` (grey): outdoors the box shares the bicycle's two materials.
    k.add(box((0.62, 0.62, 0.12), (0.0, 0.0, 0.06)), "paint", (0.16, 0.155, 0.145))
    k.add(lathe([(0.0, 0.12), (0.275, 0.12), (0.275, 0.2), (0.25, 0.24), (0.0, 0.24)], 20), "paint", (0.02, 0.02, 0.02), smooth=True)
    body = [(0.0, 0.239), (0.247, 0.239), (0.247, 1.17), (0.275, 1.2), (0.275, 1.245), (0.23, 1.31), (0.13, 1.385), (0.0, 1.41)]
    k.add(lathe(body, 20), "paint", POST_RED, smooth=True)
    # The slot under its hood, facing front (−Y).
    k.add(box((0.24, 0.06, 0.035), (0.0, -0.245, 1.085), top_scale=(1.0, 0.6), top_shift=(0.0, 0.012)), "paint", POST_RED)
    k.add(box((0.19, 0.03, 0.02), (0.0, -0.236, 1.05)), "paint", (0.008, 0.008, 0.008))
    # The collection door, its plate (times of collection), the keyhole.
    k.add(box((0.23, 0.05, 0.34), (0.0, -0.224, 0.63)), "paint", (0.3, 0.015, 0.01))
    k.add(box((0.13, 0.004, 0.075), (0.0, -0.2505, 0.73)), "paint", IVORY)
    k.add(box((0.012, 0.004, 0.024), (0.07, -0.2505, 0.6)), "metal", BRASS)


def post_counter(k):
    """A run of the public counter (3.5 × 0.6 m, 2.5 m tall): a teak counter at 0.95 m, panelled
    on the public side (front), a shelf on the clerk's; over it a teak screen with a brass grille
    in the middle (1.2 m: bars over a slot to pass letters through at the counter) between solid
    panels, under a fascia for the window's board (a decal). The ledge before the screen is the
    public side's (0.27 m deep)."""
    w, d, top = 3.5, 0.6, 0.95
    face = -0.035  # the screen's front (public) face
    # The counter: its top, the panelled front, the ends, a shelf and a kick on the clerk's side.
    k.add(box((w + 0.04, d, 0.04), (0.0, 0.0, top - 0.02)), "wood", TEAK_LIGHT)
    k.add(box((w, 0.03, top - 0.06), (0.0, -d / 2 + 0.03, (top - 0.04) / 2 + 0.01)), "wood", TEAK)
    for x in linspace(-w / 2 + 0.25, w / 2 - 0.25, 8):
        k.add(box((0.05, 0.012, top - 0.2), (x, -d / 2 + 0.01, top / 2)), "wood", TEAK_LIGHT)
    for s in (-1, 1):
        k.add(box((0.03, d - 0.04, top - 0.04), (s * (w / 2 - 0.015), 0.0, (top - 0.04) / 2)), "wood", TEAK)
    k.add(box((w - 0.06, d - 0.12, 0.02), (0.0, 0.04, 0.45)), "wood", WORN)
    k.add(box((w - 0.06, d - 0.12, 0.06), (0.0, 0.04, 0.03)), "wood", WORN_DARK)
    # The screen: end posts and the grille's posts, solid panels, the grille, the fascia.
    gw = 1.2
    for x in (-w / 2 + 0.03, -gw / 2 - 0.03, gw / 2 + 0.03, w / 2 - 0.03):
        k.add(box((0.06, 0.07, 1.55), (x, face + 0.035, top + 0.775)), "wood", TEAK)
    for s in (-1, 1):
        pw = w / 2 - gw / 2 - 0.12
        k.add(box((pw, 0.025, 1.25), (s * (gw / 2 + 0.06 + pw / 2), face + 0.0125, top + 0.625)), "wood", WORN_DARK)
    k.add(box((w, 0.07, 0.3), (0.0, face + 0.035, top + 1.4)), "wood", TEAK)
    # The grille: a rail over the slot, bars to the fascia, a middle rail.
    slot = 0.17
    k.add(box((gw, 0.03, 0.03), (0.0, face + 0.035, top + slot)), "metal", BRASS)
    k.add(box((gw, 0.03, 0.025), (0.0, face + 0.035, top + 0.8)), "metal", BRASS)
    for x in linspace(-gw / 2 + 0.05, gw / 2 - 0.05, 12):
        k.add(box((0.014, 0.014, 1.25 - slot), (x, face + 0.035, top + slot + (1.25 - slot) / 2)), "metal", BRASS)


def parcel_scale(k):
    """The counter's parcel scale (0.32 × 0.24 m, 0.36 m tall): a cast-iron base and pillar, a
    round dial facing the clerk (front) with its needle, a brass weighing platform on top."""
    green = (0.03, 0.06, 0.045)
    k.add(box((0.32, 0.24, 0.05), (0.0, 0.0, 0.025), top_scale=(0.9, 0.88)), "paint", green)
    k.add(box((0.08, 0.07, 0.22), (0.0, 0.02, 0.16), top_scale=(0.8, 0.8)), "paint", green)
    face = at(0.0, -0.035, 0.2, rx=math.pi / 2)
    k.add(lathe([(0.0, 0.0), (0.085, 0.0), (0.085, 0.03), (0.0, 0.03)], 14), "paint", green, smooth=True, matrix=face)
    k.add(disc(0.074, 14, 0.031), "paint", IVORY, matrix=face)
    k.add(box((0.004, 0.003, 0.06), (0.01, -0.067, 0.215), top_scale=(0.3, 1.0)), "paint", DARK, matrix=None)
    k.add(box((0.05, 0.05, 0.08), (0.0, 0.02, 0.3)), "metal", (0.12, 0.12, 0.11))
    k.add(box((0.28, 0.22, 0.012), (0.0, 0.01, 0.346)), "metal", BRASS)
    k.add(box((0.27, 0.012, 0.025), (0.0, 0.12, 0.36)), "metal", BRASS)


def mail_bag(k):
    """The postman's canvas panniers (0.36 × 0.34 m): a strap across a bicycle's carrier and a
    pouch hanging either side with a buckled flap. The origin is the carrier's top: the strap
    lies on it and the pouches hang down from it (0.28 m). Canvas and leather are `paint`, as the
    bicycle's: outdoors the bag adds no material of its own (no draw)."""
    k.add(box((0.17, 0.34, 0.025), (0.0, 0.0, 0.0125)), "paint", KHAKI_DARK)
    for s in (-1, 1):
        k.add(box((0.07, 0.32, 0.3), (s * 0.12, 0.0, -0.11), top_scale=(0.75, 0.97)), "paint", KHAKI)
        k.add(box((0.075, 0.33, 0.1), (s * 0.122, 0.0, 0.0), top_scale=(0.55, 1.0)), "paint", KHAKI_DARK)
        for y in (-0.09, 0.09):
            k.add(box((0.004, 0.025, 0.12), (s * 0.158, y, -0.04)), "paint", (0.06, 0.035, 0.018))
            k.add(box((0.006, 0.03, 0.022), (s * 0.16, y, -0.1)), "metal", BRASS)


class Filed:
    """A kit that files every part under one material (`flame` stays apart): the same shapes and
    colours, one mesh (one draw per POI layer) instead of several."""

    def __init__(self, kit, surface):
        self.kit = kit
        self.surface = surface

    def add(self, bm, surface, rgb=None, smooth=False, matrix=None):
        filed = surface if surface == "flame" else self.surface
        return self.kit.add(bm, filed, rgb, smooth=smooth, matrix=matrix)


def phone_desk(k):
    """`props.phone`: the black desk telephone (0.25 × 0.28 × 0.14 m)."""
    props.phone(k)


def almirah_post(k):
    """`props.almirah`: the steel wardrobe the postmaster's room hides in (0.9 × 0.5 × 1.8 m)."""
    props.almirah(k)


def bicycle_post(k):
    """`props.bicycle`: the postman's black roadster (1.75 m long)."""
    props.bicycle(k)


KINDS = {
    "post-counter": post_counter,
    "switchboard": switchboard,
    "relay-rack": relay_rack,
    "letter-sacks": letter_sacks,
    "pigeonholes": pigeonholes,
    "post-box": post_box,
    "parcel-scale": parcel_scale,
    "mail-bag": mail_bag,
    "phone-desk": phone_desk,
    "almirah-post": almirah_post,
    "bicycle-post": bicycle_post,
}

# The material each kind is filed under (P16.4's draw budget): indoors everything is `wood`
# (matte, dielectric: paper, canvas, bakelite, enamel and brass alike; the switchboard's bulb
# stays `flame`), outdoors `paint`. The post office then draws one prop mesh per layer (two
# inside, with the bulb).
FILED = {
    "post-counter": "wood",
    "switchboard": "wood",
    "relay-rack": "wood",
    "letter-sacks": "wood",
    "pigeonholes": "wood",
    "parcel-scale": "wood",
    "phone-desk": "wood",
    "almirah-post": "wood",
    "post-box": "paint",
    "mail-bag": "paint",
    "bicycle-post": "paint",
}


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit = Kit(args.kind)
    KINDS[args.kind](Filed(kit, FILED[args.kind]))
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

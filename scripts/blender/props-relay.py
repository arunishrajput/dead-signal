"""The Jan Vani relay station's and its staff quarters' props (BUILD_PLAN P17.4, GDD §2.3, §4
Night 5, §6.2, §13).

One `--kind` per model, built with `props.py`'s helpers and conventions (metres; standing on the
origin plane, footprint centred, front −Y in Blender = +Z in glTF; parts joined by surface, colour in
`Col`, no textures). Wall-hung kinds (`wall-clock`, `photo-frame`, `wall-map`, `lineman-tools`,
`on-air-lamp`) have their back on the plane y = 0 (the wall) and hang from the origin; shelves
(`wall-shelf`, `key-shelf`) have the origin at the back edge of their top board (things rest on
z = 0). The station:
  transmitter     a grey steel transmitter cabinet: meters, valve windows, knobs, a louvred door
  ht-switch       the HT isolator's cubicle: two meters, dead lamps, the big lever (up: on)
  generator-diesel  a single-cylinder diesel on its plinth: two flywheels, the crank boss on the
                  left one's hub, the alternator, the exhaust up to the ceiling through a
                  silencer, the fuel day-tank on its wall bracket with the filler cap on top
  mixing-desk     a 1980s broadcast console: eight channel faders, a meter bridge, a talkback mic
  tape-machine    a reel-to-reel on its console stand
  microphone      a 1980s desk microphone on its heavy round stand
  on-air-lamp     the red lamp box over the studio's door
  diesel-drum     a 200-litre drum, dented and rusting
  mast-fence      the iron railing round the mast's foot (x ±4.5, z −4…+4.5 about it), its south side
                  open (x −1…1) for the ladder
  floodlight-pole the yard's floodlight: a 7.5 m steel pole, its lamp head and junction box
  chair-wood      a wooden office chair, its seat at 0.46 m
  wall-clock      a round office clock stopped at twelve
  cassette-recorder  a portable mono cassette recorder (the night engineer's)
  two-in-one      a radio-cassette two-in-one (the Negis' kitchen)
  ledger-open     an open ledger, loose sheets and a pen (the engineer's log, the studio's register)
  tape-rack       steel shelving full of tape boxes (the control room, the record library)
  workbench       the generator room's bench: a vice, an oil can, a tool board with an empty hook
  exhaust-pipe    the generator's stack above the roof, its rain cap
  studio-glass    the window between the control room and the studio: a steel lining through both
                  walls, two panes (`glass`, the runtime's transparent material)
  wall-map        Jan Vani's coverage map: the valley, the river, the roads, rings round the mast
  trench-cover    one 1 m chequer plate of a cable trench's cover
The quarters:
  height-marks    a doorframe's casing with a child's height marks scratched in it (`७ · १९८४`,
                  `८ · १९८५`, `९ · १९८६` at 1.15, 1.22 and 1.30 m, in Kalam: `--in` holds the font)
  photo-frame     a framed photograph with a marigold garland over it (a man who died)
  lineman-tools   a lineman's belt, climbing irons, pliers and a coil of rope on a hook
  wall-shelf      a plank shelf on brackets with an embroidered cloth runner
  key-shelf       a little key shelf with two empty hooks under it
  clothesline     two posts and a wire, a sari, a shirt and a towel pegged on it
and the library's charpai, transistor radio, tin trunk, hand-pump, water tank and sacks, refiled.

Everything is filed under one material (`FILED`: `wood`, matte and dielectric: steel, enamel,
bakelite, glass and cloth keep their colours), so each POI draws one prop mesh per layer (P16.4's
way); the studio's panes stay `glass`.

Run: scripts/blender/run.sh scripts/blender/props-relay.py out.glb --kind transmitter
     (height-marks: ... --kind height-marks --in <dir with Kalam-Regular.ttf>)
"""

import argparse
import math
import os
import sys

import bmesh
import bpy

# Import the library's helpers from beside this file (and leave no __pycache__ in the repo).
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(__file__))

import props  # noqa: E402
from props import (  # noqa: E402
    BRASS,
    DARK,
    MARIGOLD,
    PLAIN,
    STEEL,
    TEAK,
    TEAK_LIGHT,
    WORN,
    WORN_DARK,
    Hash,
    Kit,
    at,
    bead,
    beam,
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

# The generator's day-tank (Blender x): over the alternator, clear of the exhaust (x −0.3).
TANK_X = 0.45
GREY = (0.13, 0.14, 0.135)  # battleship-grey enamel
GREY_LIGHT = (0.19, 0.2, 0.19)
GREY_DARK = (0.07, 0.075, 0.072)
IVORY = (0.62, 0.58, 0.48)
GLASS_DARK = (0.018, 0.022, 0.025)
VALVE = (0.2, 0.11, 0.045)
RED = (0.32, 0.02, 0.015)
RED_LENS = (0.45, 0.02, 0.012)
GREEN_LAMP = (0.02, 0.18, 0.05)
ENGINE = (0.04, 0.085, 0.055)  # a diesel engine's dark green
CONCRETE = (0.24, 0.23, 0.21)
DRUM = (0.045, 0.07, 0.12)
RUST = (0.16, 0.065, 0.03)
BAKELITE = (0.018, 0.014, 0.012)
TAPE = (0.06, 0.035, 0.02)
GRAPHITE = (0.04, 0.04, 0.045)
JAMB = (0.022, 0.05, 0.03)  # dark green enamel on the doorframe
SCRATCH = (0.62, 0.55, 0.42)  # the pale wood under it, where the marks were scratched
SEPIA = (0.42, 0.32, 0.2)
SEPIA_DARK = (0.16, 0.11, 0.07)
CLOTH_WHITE = (0.68, 0.66, 0.6)
# Tape boxes: buff, grey, blue, maroon, cream spines.
BOXES = ((0.45, 0.36, 0.22), (0.25, 0.25, 0.24), (0.08, 0.13, 0.25), (0.25, 0.04, 0.04), (0.6, 0.56, 0.45))


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--kind", choices=sorted(KINDS), required=True)
    p.add_argument("--in", dest="inputs")
    return p.parse_args(argv)


def louvres(k, x0, x1, z0, z1, y, n, col):
    for z in linspace(z0, z1, n):
        k.add(box((x1 - x0, 0.012, 0.012), ((x0 + x1) / 2, y - 0.006, z)), "wood", col)


def meter(k, x, y, z, r=0.055, matrix=None):
    """A round panel meter facing front (−Y): a black bezel, an ivory face, a needle."""
    face = at(x, y, z, rx=math.pi / 2)
    if matrix is not None:
        face = matrix @ face
    k.add(lathe([(0.0, 0.0), (r, 0.0), (r, 0.012), (r * 0.86, 0.016), (0.0, 0.016)], 14), "wood", BAKELITE, smooth=True, matrix=face)
    k.add(disc(r * 0.82, 14, 0.0165), "wood", IVORY, matrix=face)
    k.add(box((0.003, r * 0.8, 0.002), (r * 0.18, r * 0.25, 0.018)), "wood", DARK, matrix=face @ at(rz=-0.6))


# --- The station -----------------------------------------------------------------------------


def transmitter(k):
    """A transmitter cabinet (1.0 × 0.8 m, 2.1 m tall): grey enamelled steel on a black plinth;
    three meters along the top, two valve windows (the valves' glass dull behind smoked panes), a
    row of knobs and switches, a louvred lower door with its handle, vents on top."""
    w, d, h = 1.0, 0.8, 2.1
    front = -d / 2
    k.add(box((w - 0.02, d - 0.02, 0.08), (0.0, 0.0, 0.04)), "wood", DARK)
    k.add(box((w, d, h - 0.13), (0.0, 0.0, 0.08 + (h - 0.13) / 2)), "wood", GREY)
    k.add(box((w + 0.02, d + 0.02, 0.05), (0.0, 0.0, h - 0.025)), "wood", GREY_LIGHT)
    # The upper panel: a raised frame, three meters, a nameplate.
    k.add(box((w - 0.08, 0.01, 0.36), (0.0, front - 0.005, 1.72)), "wood", GREY_LIGHT)
    for x in (-0.3, 0.0, 0.3):
        meter(k, x, front - 0.01, 1.72)
    k.add(box((0.3, 0.004, 0.05), (0.0, front - 0.012, 1.95)), "wood", IVORY)
    # Valve windows: smoked panes, the valves' bulbs behind, a frame round each.
    for x in (-0.22, 0.22):
        k.add(box((0.34, 0.012, 0.26), (x, front - 0.006, 1.3)), "wood", GREY_DARK)
        k.add(box((0.3, 0.004, 0.22), (x, front - 0.013, 1.3)), "wood", GLASS_DARK)
        for xv in (-0.09, 0.0, 0.09):
            k.add(box((0.045, 0.002, 0.15), (x + xv, front - 0.0155, 1.29), top_scale=(0.7, 1.0)), "wood", VALVE)
    # Knobs and toggles.
    for i, x in enumerate(linspace(-0.36, 0.36, 5)):
        k.add(rod((x, front, 1.02), (x, front - 0.035, 1.02), 0.026, 10), "wood", BAKELITE, smooth=True)
        k.add(box((0.05, 0.003, 0.012), (x, front - 0.002, 0.97)), "wood", IVORY)
        k.add(box((0.012, 0.02, 0.006), (x, front - 0.012, 1.1), top_scale=(0.6, 0.6)), "wood", STEEL if i % 2 else DARK)
    # The lower door: a frame, louvres, a handle.
    k.add(box((w - 0.1, 0.008, 0.72), (0.0, front - 0.004, 0.5)), "wood", GREY_LIGHT)
    louvres(k, -0.35, 0.35, 0.25, 0.75, front - 0.008, 9, GREY_DARK)
    k.add(box((0.02, 0.03, 0.14), (0.38, front - 0.023, 0.5)), "wood", STEEL)
    # Vents on the top.
    for y in linspace(-0.25, 0.25, 5):
        k.add(box((0.6, 0.03, 0.012), (0.0, y, h + 0.006)), "wood", GREY_DARK)


def ht_switch(k):
    """The HT isolator's cubicle (0.7 × 0.3 m, 1.9 m tall) on a wall: two meters and two dead
    lamps up top, a danger plate's place (a decal), and on its right the big lever, up (on), its
    red grip at 1.6 m: (x 0.42, y −0.2) in Blender, the prefab's `transmitter` spot."""
    w, d, h = 0.7, 0.3, 1.9
    front = -d / 2
    k.add(box((w, d, h - 0.25), (0.0, 0.0, 0.25 + (h - 0.25) / 2)), "wood", GREY)
    k.add(box((0.08, 0.08, 0.25), (-w / 2 + 0.06, 0.0, 0.125)), "wood", GREY_DARK)
    k.add(box((0.08, 0.08, 0.25), (w / 2 - 0.06, 0.0, 0.125)), "wood", GREY_DARK)
    k.add(box((w - 0.06, 0.01, h - 0.35), (0.0, front - 0.005, 0.3 + (h - 0.35) / 2)), "wood", GREY_LIGHT)
    meter(k, -0.15, front - 0.01, 1.62, 0.06)
    meter(k, 0.12, front - 0.01, 1.62, 0.06)
    for x, col in ((-0.15, RED_LENS), (0.12, GREEN_LAMP)):
        k.add(lathe([(0.0, 0.0), (0.022, 0.0), (0.02, 0.02), (0.0, 0.026)], 10), "wood", col, smooth=True, matrix=at(x, front - 0.01, 1.42, rx=math.pi / 2))
    # Bolted access cover low down.
    k.add(box((0.5, 0.006, 0.5), (0.0, front - 0.013, 0.7)), "wood", GREY)
    for x in (-0.22, 0.22):
        for z in (0.48, 0.92):
            k.add(disc(0.01, 6, 0.0), "wood", STEEL, matrix=at(x, front - 0.0165, z, rx=math.pi / 2))
    # The lever: a boss on the right side, the arm up, a red grip across its end.
    side = w / 2
    k.add(rod((side, -0.05, 1.22), (side + 0.06, -0.05, 1.22), 0.05, 12), "wood", GREY_DARK, smooth=True)
    arm = [(side + 0.08, -0.05, 1.22), (side + 0.08, -0.12, 1.42), (side + 0.08, -0.2, 1.6)]
    k.add(sweep(arm, rect(0.04, 0.025)), "wood", STEEL)
    k.add(rod((side + 0.0, -0.2, 1.6), (side + 0.17, -0.2, 1.6), 0.022, 10), "wood", RED, smooth=True)
    k.add(box((0.04, 0.02, 0.3), (side + 0.02, -0.02, 1.38)), "wood", GREY_DARK)


def generator_diesel(k):
    """The station's standby diesel (2.1 × 0.9 m plinth; to the ceiling by its exhaust): a
    single-cylinder engine in dark green on a concrete plinth, a flywheel either side of the
    crankcase, the crank boss proud of the left flywheel's hub (x −0.71, z 0.82: the prefab's
    `generator` spot), the alternator coupled on the right, the exhaust up from the head through a
    silencer to 3.55 m, and against the wall behind on a bracket the fuel day-tank, its filler cap
    on top (x 0.45, y 0.62, z 2.135: the `fuel-tank` spot; clear of the exhaust), a fuel line down
    to the pump."""
    pl = 0.35
    k.add(box((2.1, 0.9, pl), (0.0, 0.0, pl / 2)), "wood", CONCRETE)
    # Crankcase and the cylinder with its head and the rocker cover.
    k.add(box((0.5, 0.55, 0.45), (-0.3, 0.0, pl + 0.225), top_scale=(0.92, 0.9)), "wood", ENGINE)
    k.add(lathe([(0.0, 0.0), (0.16, 0.0), (0.16, 0.03), (0.13, 0.04)] + [(0.13 + 0.012 * (i % 2), 0.06 + 0.035 * i) for i in range(10)] + [(0.14, 0.42), (0.0, 0.42)], 14), "wood", ENGINE, smooth=True, matrix=at(-0.3, 0.0, pl + 0.45))
    k.add(box((0.34, 0.34, 0.14), (-0.3, 0.0, pl + 0.94)), "wood", ENGINE)
    k.add(box((0.26, 0.26, 0.08), (-0.3, 0.0, pl + 1.05)), "wood", GREY_DARK)
    # Flywheels: a heavy rim and spokes, each on the crankshaft at z 0.82.
    zc = 0.82
    rim = [(0.38, -0.05), (0.45, -0.05), (0.45, 0.05), (0.38, 0.05)]
    for x in (-0.62, 0.02):
        k.add(lathe(rim, 24, closed=True), "wood", ENGINE, smooth=True, matrix=at(x, 0.0, zc, ry=math.pi / 2))
        k.add(lathe([(0.0, -0.06), (0.09, -0.06), (0.09, 0.06), (0.0, 0.06)], 12), "wood", ENGINE, smooth=True, matrix=at(x, 0.0, zc, ry=math.pi / 2))
        for i in range(6):
            a = math.pi * i / 3
            k.add(beam((x, 0.0, zc), (x, 0.4 * math.cos(a), zc + 0.4 * math.sin(a)), 0.05, 0.035, up=(1.0, 0.0, 0.0)), "wood", ENGINE)
    # The shaft and the crank boss (the starting handle's dog) outboard of the left flywheel.
    k.add(rod((-0.72, 0.0, zc), (0.12, 0.0, zc), 0.035, 10), "wood", STEEL, smooth=True)
    k.add(rod((-0.68, 0.0, zc), (-0.74, 0.0, zc), 0.05, 10), "wood", STEEL, smooth=True)
    k.add(box((0.02, 0.07, 0.016), (-0.745, 0.0, zc)), "wood", DARK)
    # The alternator on its own pedestal, coupled to the right flywheel.
    k.add(box((0.5, 0.42, 0.22), (0.62, 0.0, pl + 0.11)), "wood", ENGINE)
    k.add(lathe([(0.0, 0.0), (0.24, 0.0), (0.26, 0.04), (0.26, 0.5), (0.24, 0.54), (0.0, 0.54)], 18), "wood", (0.05, 0.065, 0.08), smooth=True, matrix=at(0.35, 0.0, zc, ry=math.pi / 2))
    for x in linspace(0.43, 0.83, 6):
        k.add(box((0.012, 0.5, 0.02), (x, 0.0, zc + 0.255)), "wood", GREY_DARK)
    k.add(box((0.22, 0.16, 0.14), (0.62, -0.18, zc + 0.3)), "wood", GREY)
    # Exhaust: up from the head, through a silencer, to the ceiling.
    ex = [(-0.3, 0.17, pl + 0.94), (-0.3, 0.32, pl + 1.0), (-0.3, 0.4, pl + 1.2), (-0.3, 0.4, 3.55)]
    k.add(sweep(ex, circle(0.045, 10), caps=False), "wood", RUST, smooth=True)
    k.add(rod((-0.3, 0.4, 2.0), (-0.3, 0.4, 2.55), 0.1, 14), "wood", RUST, smooth=True)
    # Fuel day-tank on its bracket on the wall behind (y 0.62), the filler cap on top.
    ty, tz = 0.62, 1.95
    k.add(lathe([(0.0, -0.3), (0.14, -0.3), (0.15, -0.28), (0.15, 0.28), (0.14, 0.3), (0.0, 0.3)], 16), "wood", (0.2, 0.045, 0.03), smooth=True, matrix=at(TANK_X, ty, tz, ry=math.pi / 2))
    for x in (TANK_X - 0.22, TANK_X + 0.22):
        k.add(box((0.04, 0.3, 0.04), (x, ty + 0.05, tz - 0.17)), "wood", GREY_DARK)
        k.add(box((0.04, 0.04, 0.5), (x, ty + 0.18, tz - 0.17)), "wood", GREY_DARK)
    k.add(rod((TANK_X, ty, tz + 0.14), (TANK_X, ty, tz + 0.17), 0.04, 10), "wood", BRASS, smooth=True)
    k.add(rod((TANK_X, ty, tz + 0.17), (TANK_X, ty, tz + 0.185), 0.05, 10), "wood", BRASS, smooth=True)
    line = [(TANK_X - 0.2, ty, tz - 0.12), (0.05, ty - 0.05, 1.4), (-0.05, 0.25, 0.95), (-0.12, 0.22, pl + 0.5)]
    k.add(sweep(spline(line, 3), circle(0.008, 5), caps=False), "wood", STEEL)
    # A glass sight gauge on the tank's end.
    k.add(rod((TANK_X + 0.31, ty - 0.12, tz - 0.08), (TANK_X + 0.31, ty - 0.12, tz + 0.08), 0.012, 6), "wood", GLASS_DARK)


def mixing_desk(k):
    """The control room's console (1.3 × 0.7 m): a desk at 0.72 m, the sloped panel of eight
    channel strips (a fader, three knobs and a key each), a meter bridge of four VU meters at the
    back, a talkback microphone on a gooseneck, a script rest."""
    w, d, top = 1.3, 0.7, 0.72
    for x in (-w / 2 + 0.04, w / 2 - 0.04):
        k.add(box((0.05, d - 0.05, top - 0.03), (x, 0.0, (top - 0.03) / 2)), "wood", WORN_DARK)
    k.add(box((w, d, 0.04), (0.0, 0.0, top - 0.02)), "wood", TEAK)
    k.add(box((w - 0.1, 0.02, top - 0.15), (0.0, d / 2 - 0.04, (top - 0.15) / 2 + 0.1)), "wood", WORN_DARK)
    # The sloped panel from the front third to the back, rising 0.16 m.
    slope = math.atan2(0.16, 0.42)
    pan = at(0.0, 0.05, top + 0.08, rx=slope)
    k.add(box((w - 0.08, 0.46, 0.05), (0.0, 0.0, 0.0)), "wood", GREY, matrix=pan)
    for i, x in enumerate(linspace(-0.5, 0.5, 8)):
        k.add(box((0.012, 0.16, 0.004), (x, -0.13, 0.027)), "wood", DARK, matrix=pan)
        k.add(box((0.03, 0.02, 0.025), (x, -0.13 + 0.03 * (i % 3), 0.04)), "wood", IVORY, matrix=pan)
        for j, y in enumerate((0.0, 0.07, 0.14)):
            k.add(rod((x, y, 0.025), (x, y, 0.045), 0.012, 8), "wood", (BAKELITE, (0.25, 0.04, 0.03), (0.04, 0.08, 0.2))[j], smooth=True, matrix=pan)
        k.add(box((0.022, 0.014, 0.012), (x, 0.2, 0.031)), "wood", STEEL, matrix=pan)
    # Meter bridge at the back.
    k.add(box((w - 0.1, 0.12, 0.16), (0.0, d / 2 - 0.08, top + 0.3)), "wood", GREY_DARK)
    for x in linspace(-0.42, 0.42, 4):
        k.add(box((0.15, 0.004, 0.09), (x, d / 2 - 0.142, top + 0.31)), "wood", IVORY)
        k.add(box((0.002, 0.002, 0.07), (x - 0.02, d / 2 - 0.146, top + 0.3)), "wood", DARK, matrix=None)
    # Talkback mic on a gooseneck from the bridge.
    neck = [(0.5, d / 2 - 0.12, top + 0.38), (0.48, d / 2 - 0.2, top + 0.47), (0.42, d / 2 - 0.32, top + 0.46)]
    k.add(sweep(spline(neck, 3), circle(0.007, 6), caps=False), "wood", DARK)
    k.add(rod((0.42, d / 2 - 0.32, top + 0.46), (0.41, d / 2 - 0.4, top + 0.44), 0.018, 8), "wood", BAKELITE, smooth=True)
    # Script rest on the desk's front edge.
    k.add(box((0.4, 0.2, 0.01), (-0.35, -0.24, top + 0.006)), "wood", TEAK_LIGHT)


def tape_machine(k):
    """A reel-to-reel tape machine on its console (0.62 × 0.55 m, 1.1 m tall): a grey stand, the
    deck tilted toward the operator, two reels of brown tape, the head block, transport keys and
    two VU meters along the front."""
    w, d = 0.62, 0.55
    k.add(box((w, d, 0.78), (0.0, 0.0, 0.39)), "wood", GREY)
    k.add(box((w - 0.04, 0.01, 0.6), (0.0, -d / 2 - 0.005, 0.38)), "wood", GREY_LIGHT)
    louvres(k, -0.25, 0.25, 0.15, 0.5, -d / 2 - 0.01, 6, GREY_DARK)
    tilt = at(0.0, 0.0, 0.84, rx=math.radians(22))
    k.add(box((w, d, 0.1), (0.0, 0.0, 0.0)), "wood", GREY_DARK, matrix=tilt)
    for x in (-0.16, 0.16):
        k.add(lathe([(0.0, 0.0), (0.135, 0.0), (0.135, 0.012), (0.0, 0.012)], 18), "wood", (0.3, 0.3, 0.29), smooth=True, matrix=tilt @ at(x, 0.06, 0.05))
        k.add(lathe([(0.0, 0.0), (0.105, 0.0), (0.105, 0.014), (0.0, 0.014)], 16), "wood", TAPE, smooth=True, matrix=tilt @ at(x, 0.06, 0.062))
        k.add(rod((x, 0.06, 0.062), (x, 0.06, 0.09), 0.02, 8), "wood", STEEL, smooth=True, matrix=tilt)
    k.add(box((0.14, 0.06, 0.04), (0.0, -0.13, 0.07)), "wood", STEEL, matrix=tilt)
    for x in linspace(-0.2, 0.2, 6):
        k.add(box((0.045, 0.03, 0.02), (x, -0.22, 0.06)), "wood", IVORY if x < 0.1 else RED, matrix=tilt)
    for x in (-0.12, 0.12):
        k.add(box((0.12, 0.004, 0.07), (x, -d / 2 - 0.012, 0.7)), "wood", IVORY)


def microphone(k):
    """A 1980s broadcast desk microphone (0.36 m tall): a heavy round cast base, a stem, a yoke and
    the capsule's oval grille facing front (the `mic` spot at about (0, 0, 0.3))."""
    k.add(lathe([(0.0, 0.0), (0.085, 0.0), (0.09, 0.01), (0.08, 0.03), (0.03, 0.04), (0.0, 0.042)], 18), "wood", (0.1, 0.1, 0.1), smooth=True)
    k.add(rod((0.0, 0.0, 0.04), (0.0, 0.0, 0.22), 0.009, 8), "wood", STEEL, smooth=True)
    k.add(box((0.09, 0.012, 0.012), (0.0, 0.0, 0.225)), "wood", STEEL)
    for s in (-1, 1):
        k.add(box((0.008, 0.012, 0.07), (s * 0.045, 0.0, 0.255)), "wood", STEEL)
    body = at(0.0, 0.0, 0.3, rx=math.pi / 2)
    k.add(lathe([(0.0, -0.025), (0.034, -0.022), (0.04, 0.0), (0.034, 0.022), (0.0, 0.025)], 14), "wood", (0.32, 0.32, 0.3), smooth=True, matrix=body @ Matrix_scale(1.0, 1.35, 1.0))
    k.add(box((0.05, 0.004, 0.07), (0.0, -0.026, 0.3)), "wood", (0.12, 0.12, 0.12))
    k.add(rod((0.0, 0.0, 0.26), (0.0, 0.04, 0.23), 0.004, 4), "wood", DARK)


def Matrix_scale(sx, sy, sz):
    from mathutils import Matrix

    m = Matrix.Identity(4)
    m[0][0], m[1][1], m[2][2] = sx, sy, sz
    return m


def on_air_lamp(k):
    """The ON AIR lamp over the studio's door (0.32 × 0.12 m): a black box on the wall, its red
    glass front (dark: the station is dead; the prefab's red bulb lights it)."""
    k.add(box((0.32, 0.1, 0.12), (0.0, -0.05, 0.0)), "wood", BAKELITE)
    k.add(box((0.28, 0.006, 0.09), (0.0, -0.103, 0.0)), "wood", RED_LENS)
    k.add(box((0.04, 0.03, 0.02), (0.0, -0.02, 0.07)), "wood", DARK)


def diesel_drum(k):
    """A 200-litre drum (0.58 m across, 0.88 m tall): two rolling hoops, the top's bung caps, dull
    blue paint rusting through at the chime."""
    r, h = 0.29, 0.88
    prof = [(0.0, 0.0), (r - 0.01, 0.0), (r, 0.015), (r, 0.04), (r + 0.006, 0.045), (r, 0.05)]
    for z in (0.29, 0.59):
        prof += [(r, z - 0.012), (r + 0.012, z), (r, z + 0.012)]
    prof += [(r, h - 0.05), (r + 0.006, h - 0.045), (r, h - 0.04), (r, h - 0.015), (r - 0.01, h), (0.0, h)]
    k.add(lathe(prof, 18), "wood", DRUM, smooth=True)
    for z in (0.02, h - 0.02):
        k.add(lathe([(r - 0.004, z - 0.02), (r + 0.004, z - 0.02), (r + 0.004, z + 0.02), (r - 0.004, z + 0.02)], 18, closed=True), "wood", RUST, smooth=True)
    for x, rr in ((0.17, 0.035), (-0.18, 0.022)):
        k.add(rod((x, 0.0, h), (x, 0.0, h + 0.012), rr, 8), "wood", RUST, smooth=True)


def mast_fence(k):
    """The iron railing round the mast's foot, in the mast's frame (the origin at its middle): a
    rectangle x −4.5…4.5, z −4…+4.5 in the POI's frame (Blender y = −z), 1.2 m tall, posts every
    ~1.5 m, two rails, bars every 0.18 m, and on the south side (POI z −4) an opening x −1…1
    between two gate posts (no gate: the ladder's way)."""
    x0, x1, z0, z1 = -4.5, 4.5, -4.0, 4.5
    h = 1.2
    col, post_col = (0.055, 0.06, 0.06), (0.045, 0.048, 0.05)

    def P(x, z, y=0.0):
        return (x, -z, y)

    sides = [
        ((x0, z0), (-1.0, z0)),
        ((1.0, z0), (x1, z0)),
        ((x1, z0), (x1, z1)),
        ((x1, z1), (x0, z1)),
        ((x0, z1), (x0, z0)),
    ]
    for (ax, az), (bx, bz) in sides:
        length = math.hypot(bx - ax, bz - az)
        posts = max(1, round(length / 1.5))
        for i in range(posts + 1):
            t = i / posts
            x, z = ax + (bx - ax) * t, az + (bz - az) * t
            k.add(box((0.06, 0.06, h + 0.08), (*P(x, z)[:2], (h + 0.08) / 2)), "wood", post_col)
            k.add(box((0.09, 0.09, 0.03), (*P(x, z)[:2], h + 0.095)), "wood", post_col)
        for y in (0.15, h - 0.05):
            k.add(beam(P(ax, az, y), P(bx, bz, y), 0.03, 0.02), "wood", col)
        bars = int(length / 0.18)
        for i in range(1, bars):
            t = i / bars
            x, z = ax + (bx - ax) * t, az + (bz - az) * t
            k.add(box((0.016, 0.016, h - 0.15), (*P(x, z)[:2], 0.12 + (h - 0.15) / 2)), "wood", col)


def floodlight_pole(k):
    """The yard's floodlight (7.5 m): a tapering steel tube on a concrete footing, a junction box
    at 1.5 m with its conduit, a short arm at the top and the lamp head looking down at the yard
    (the prefab's `yard-1` light at (0, 7.25, 0.55) in glTF)."""
    col = (0.18, 0.19, 0.18)
    k.add(box((0.4, 0.4, 0.2), (0.0, 0.0, 0.1), top_scale=(0.85, 0.85)), "wood", CONCRETE)
    k.add(lathe([(0.0, 0.2), (0.085, 0.2), (0.07, 4.0), (0.055, 7.4), (0.0, 7.45)], 10), "wood", col, smooth=True)
    k.add(box((0.18, 0.12, 0.26), (0.0, -0.12, 1.5)), "wood", GREY)
    k.add(rod((0.0, -0.1, 1.37), (0.0, -0.1, 0.2), 0.015, 6), "wood", GREY_DARK)
    k.add(beam((0.0, 0.0, 7.3), (0.0, -0.5, 7.38), 0.06, 0.06), "wood", col)
    head = at(0.0, -0.55, 7.25, rx=math.radians(-35))
    k.add(box((0.42, 0.3, 0.16), (0.0, 0.0, 0.0), top_scale=(0.9, 0.9)), "wood", GREY_DARK, matrix=head)
    k.add(box((0.36, 0.24, 0.006), (0.0, 0.0, -0.083)), "wood", (0.3, 0.3, 0.27), matrix=head)


def chair_wood(k):
    """A wooden office chair (0.44 × 0.44 m seat at 0.46 m, 0.9 m to the backrest's top): turned
    front legs, back legs rising into the backrest posts, a curved back rail, stretchers."""
    s, h = 0.44, 0.46
    k.add(box((s, s, 0.03), (0.0, 0.0, h - 0.015)), "wood", WORN)
    for x in (-0.19, 0.19):
        k.add(box((0.04, 0.04, h - 0.03), (x, -0.19, (h - 0.03) / 2)), "wood", WORN_DARK)
        k.add(beam((x, 0.19, 0.0), (x, 0.22, 0.9), 0.04, 0.035), "wood", WORN_DARK)
    for z in (0.62, 0.8):
        k.add(box((0.4, 0.025, 0.07 if z > 0.7 else 0.04), (0.0, 0.205 + 0.04 * (z - 0.46) / 0.44, z)), "wood", WORN)
    for y in (-0.19, 0.19):
        k.add(box((0.38, 0.02, 0.025), (0.0, y, 0.15)), "wood", WORN_DARK)
    k.add(box((0.02, 0.38, 0.025), (-0.19, 0.0, 0.2)), "wood", WORN_DARK)
    k.add(box((0.02, 0.38, 0.025), (0.19, 0.0, 0.2)), "wood", WORN_DARK)


def wall_clock(k):
    """A round office clock (0.32 m across) on the wall, stopped at twelve: both hands up."""
    face = at(0.0, 0.0, 0.0, rx=math.pi / 2)
    k.add(lathe([(0.0, 0.0), (0.16, 0.0), (0.16, 0.04), (0.145, 0.05), (0.0, 0.05)], 24), "wood", BAKELITE, smooth=True, matrix=face @ Matrix_scale(1.0, 1.0, -1.0))
    k.add(disc(0.142, 24, -0.051), "wood", IVORY, matrix=face @ Matrix_scale(1.0, 1.0, -1.0))
    for i in range(12):
        a = 2 * math.pi * i / 12
        L = 0.022 if i % 3 == 0 else 0.012
        k.add(box((0.006, 0.002, L), (0.125 * math.sin(a), -0.0525, 0.125 * math.cos(a))), "wood", DARK, matrix=at(rz=0) @ at(0, 0, 0) @ _rot_y_about(a, 0.125 * math.sin(a), 0.125 * math.cos(a)))
    k.add(box((0.012, 0.003, 0.08), (0.0, -0.054, 0.04)), "wood", DARK)
    k.add(box((0.008, 0.003, 0.115), (0.0, -0.057, 0.055)), "wood", DARK)
    k.add(rod((0.0, -0.05, 0.0), (0.0, -0.06, 0.0), 0.008, 6), "wood", DARK)


def _rot_y_about(a, x, z):
    """Turns a tick mark about the clock's axis (Blender −Y) to stand radially at (x, z)."""
    from mathutils import Matrix

    return Matrix.Translation((x, 0.0, z)) @ Matrix.Rotation(-a, 4, "Y") @ Matrix.Translation((-x, 0.0, -z))


def cassette_recorder(k):
    """A portable mono cassette recorder (0.24 × 0.13 × 0.065 m): a black case, the cassette door
    on top with a tape in it, piano keys at the front, a speaker grille, a carry handle."""
    w, d, h = 0.24, 0.13, 0.065
    k.add(box((w, d, h), (0.0, 0.0, h / 2), top_scale=(0.98, 0.97)), "wood", (0.03, 0.03, 0.032))
    k.add(box((0.11, 0.075, 0.004), (-0.05, 0.005, h + 0.002)), "wood", GLASS_DARK)
    k.add(box((0.09, 0.05, 0.003), (-0.05, 0.005, h + 0.0045)), "wood", (0.5, 0.45, 0.32))
    for x in linspace(0.02, 0.1, 5):
        k.add(box((0.014, 0.02, 0.01), (x, -d / 2 + 0.012, h + 0.004)), "wood", STEEL if x < 0.09 else RED)
    for z in linspace(0.012, 0.05, 6):
        k.add(box((0.07, 0.002, 0.003), (0.06, -d / 2 - 0.001, z)), "wood", STEEL)
    k.add(sweep([(-0.08, 0.04, h), (-0.06, 0.04, h + 0.025), (0.06, 0.04, h + 0.025), (0.08, 0.04, h)], rect(0.008, 0.012), up=(0.0, 1.0, 0.0)), "wood", DARK)


def two_in_one(k):
    """A two-in-one radio-cassette (0.42 × 0.12 × 0.22 m): silver and black, a round speaker each
    side, the cassette deck between under the tuning scale, piano keys on top, a telescopic aerial
    folded along the top and a carry handle."""
    w, d, h = 0.42, 0.12, 0.22
    front = -d / 2
    k.add(box((w, d, h), (0.0, 0.0, h / 2), top_scale=(0.99, 0.96)), "wood", (0.32, 0.32, 0.31))
    k.add(box((w - 0.01, 0.004, h - 0.02), (0.0, front - 0.002, h / 2)), "wood", (0.05, 0.05, 0.055))
    for x in (-0.135, 0.135):
        k.add(disc(0.065, 16, 0.0), "wood", (0.12, 0.12, 0.12), matrix=at(x, front - 0.005, 0.1, rx=math.pi / 2))
        k.add(disc(0.022, 10, 0.0), "wood", STEEL, matrix=at(x, front - 0.006, 0.1, rx=math.pi / 2))
    k.add(box((0.12, 0.004, 0.075), (0.0, front - 0.006, 0.08)), "wood", GLASS_DARK)
    k.add(box((0.09, 0.002, 0.04), (0.0, front - 0.0085, 0.08)), "wood", (0.5, 0.45, 0.32))
    k.add(box((0.14, 0.003, 0.025), (0.0, front - 0.006, 0.17)), "wood", PLAIN["dial"][0])
    for x in linspace(-0.05, 0.05, 6):
        k.add(box((0.014, 0.025, 0.008), (x, -0.02, h + 0.004)), "wood", STEEL)
    k.add(rod((-0.19, 0.035, h + 0.006), (0.12, 0.035, h + 0.006), 0.004, 6), "wood", STEEL, smooth=True)
    k.add(sweep([(-0.12, 0.0, h), (-0.1, 0.0, h + 0.04), (0.1, 0.0, h + 0.04), (0.12, 0.0, h)], rect(0.01, 0.016), up=(0.0, 1.0, 0.0)), "wood", DARK)


def ledger_open(k):
    """An open ledger (0.44 × 0.31 m open), ruled pages, a red cloth spine; two loose sheets fanned
    beside it and a pen across (the engineer's log, the studio's register, the manager's papers)."""
    for s in (-1, 1):
        k.add(box((0.215, 0.31, 0.012), (s * 0.11, 0.0, 0.006), top_scale=(1.0, 1.0), top_shift=(0.0, 0.0)), "wood", (0.62, 0.6, 0.53))
        k.add(box((0.22, 0.315, 0.004), (s * 0.11, 0.0, 0.002)), "wood", (0.25, 0.04, 0.03))
        for y in linspace(-0.12, 0.12, 9):
            k.add(box((0.17, 0.002, 0.0005), (s * 0.11, y, 0.0125)), "wood", (0.32, 0.36, 0.46))
    k.add(box((0.012, 0.32, 0.016), (0.0, 0.0, 0.006)), "wood", (0.25, 0.04, 0.03))
    for i, (x, y, a) in enumerate(((0.33, 0.04, 0.3), (0.36, -0.02, -0.15))):
        k.add(box((0.21, 0.297, 0.002), (0.0, 0.0, 0.001 + 0.002 * i)), "wood", (0.66, 0.64, 0.58) if i else (0.6, 0.57, 0.46), matrix=at(x, y, 0.0, rz=a))
    k.add(rod((-0.05, -0.12, 0.016), (0.1, -0.06, 0.016), 0.005, 6), "wood", (0.04, 0.06, 0.15), smooth=True)


def tape_rack(k):
    """Steel shelving of tape boxes (1.0 × 0.35 m, 2.0 m tall): angle posts, five shelves, square
    10-inch tape boxes standing on edge, spines out, a few leaning or lying flat."""
    h = Hash(1008)
    w, d, H = 1.0, 0.35, 2.0
    for x in (-w / 2 + 0.015, w / 2 - 0.015):
        for y in (-d / 2 + 0.015, d / 2 - 0.015):
            k.add(box((0.03, 0.03, H), (x, y, H / 2)), "wood", GREY)
    shelves = (0.06, 0.48, 0.9, 1.32, 1.74)
    for z in shelves:
        k.add(box((w, d, 0.02), (0.0, 0.0, z)), "wood", GREY_LIGHT)
    k.add(box((w, d, 0.02), (0.0, 0.0, H - 0.01)), "wood", GREY_LIGHT)
    for z in shelves:
        x = -w / 2 + 0.04
        while x < w / 2 - 0.05:
            t = 0.028 + 0.004 * h.next()
            if h.next() < 0.08:
                x += 0.05
                continue
            col = BOXES[int(h.range(0, len(BOXES) - 0.001))]
            lean = h.range(-0.04, 0.04)
            k.add(box((t, 0.27, 0.27), (0.0, 0.0, 0.135)), "wood", col, matrix=at(x + t / 2, 0.02, z + 0.01, ry=lean))
            x += t + 0.002
        if h.next() < 0.5:
            k.add(box((0.27, 0.27, 0.03), (0.0, 0.0, 0.015)), "wood", BOXES[1], matrix=at(0.3, 0.02, z + 0.29))


def workbench(k):
    """The generator room's bench (1.6 × 0.7 m, 0.86 m) against the wall: a thick top, a vice,
    an oil can, rags, and on the wall over it a tool board with spanners, a hammer, pliers and an
    empty hook where the starting handle hangs (on its hook: the prefab's crank lies on the bench
    under it)."""
    w, d, top = 1.6, 0.7, 0.86
    for x in (-w / 2 + 0.06, w / 2 - 0.06):
        for y in (-d / 2 + 0.06, d / 2 - 0.06):
            k.add(box((0.07, 0.07, top - 0.06), (x, y, (top - 0.06) / 2)), "wood", WORN_DARK)
    k.add(box((w, d, 0.06), (0.0, 0.0, top - 0.03)), "wood", (0.13, 0.09, 0.06))
    k.add(box((w - 0.12, d - 0.12, 0.025), (0.0, 0.0, 0.2)), "wood", WORN_DARK)
    # Vice at the left front.
    k.add(box((0.14, 0.2, 0.09), (-0.6, -0.27, top + 0.045)), "wood", (0.08, 0.1, 0.13))
    k.add(box((0.14, 0.03, 0.1), (-0.6, -0.39, top + 0.05)), "wood", (0.08, 0.1, 0.13))
    k.add(rod((-0.6, -0.4, top + 0.04), (-0.6, -0.5, top + 0.04), 0.01, 6), "wood", STEEL)
    k.add(rod((-0.66, -0.5, top + 0.04), (-0.54, -0.5, top + 0.04), 0.006, 6), "wood", STEEL)
    # Oil can and a rag.
    k.add(lathe([(0.0, 0.0), (0.06, 0.0), (0.06, 0.08), (0.02, 0.11), (0.0, 0.11)], 12), "wood", (0.3, 0.05, 0.03), smooth=True, matrix=at(0.55, 0.1, top))
    k.add(rod((0.55, 0.1, top + 0.1), (0.48, 0.02, top + 0.2), 0.005, 5), "wood", (0.3, 0.05, 0.03))
    k.add(box((0.25, 0.18, 0.015), (0.2, 0.15, top + 0.0075), top_scale=(0.8, 0.7)), "wood", (0.3, 0.27, 0.2))
    # The tool board on the wall (y = d/2), 1.1–1.9 m.
    by = d / 2 + 0.01
    k.add(box((1.3, 0.02, 0.8), (0.0, by, 1.5)), "wood", (0.24, 0.2, 0.13))
    for i, x in enumerate(linspace(-0.55, -0.15, 5)):
        L = 0.15 + 0.04 * i
        k.add(box((0.022, 0.008, L), (x, by - 0.015, 1.7 - L / 2)), "wood", STEEL)
        k.add(rod((x, by - 0.01, 1.72), (x, by - 0.04, 1.72), 0.004, 4), "wood", STEEL)
    k.add(box((0.03, 0.02, 0.3), (0.05, by - 0.02, 1.5)), "wood", WORN)
    k.add(box((0.12, 0.03, 0.04), (0.05, by - 0.025, 1.66)), "wood", (0.1, 0.1, 0.1))
    k.add(box((0.02, 0.012, 0.2), (0.22, by - 0.015, 1.45)), "wood", (0.4, 0.05, 0.03))
    k.add(box((0.02, 0.012, 0.2), (0.25, by - 0.015, 1.45)), "wood", (0.4, 0.05, 0.03))
    # The empty hook for the starting handle (and its painted outline on the board).
    k.add(sweep([(0.45, by - 0.01, 1.62), (0.45, by - 0.07, 1.62), (0.45, by - 0.08, 1.66)], circle(0.006, 5)), "wood", STEEL)
    k.add(box((0.05, 0.004, 0.42), (0.45, by - 0.011, 1.4)), "wood", (0.6, 0.58, 0.5))


def exhaust_pipe(k):
    """The generator's stack above its room's roof (1.6 m): a sooted pipe through a flashing
    collar, a rain cap on three legs."""
    k.add(lathe([(0.0, 0.0), (0.16, 0.0), (0.16, 0.05), (0.07, 0.12), (0.0, 0.12)], 12), "wood", CONCRETE, smooth=True)
    k.add(rod((0.0, 0.0, 0.0), (0.0, 0.0, 1.5), 0.05, 10, caps=False), "wood", RUST, smooth=True)
    k.add(lathe([(0.0, 1.66), (0.12, 1.56), (0.13, 1.55), (0.0, 1.62)], 12), "wood", RUST, smooth=True)
    for i in range(3):
        a = 2 * math.pi * i / 3
        k.add(rod((0.05 * math.cos(a), 0.05 * math.sin(a), 1.45), (0.09 * math.cos(a), 0.09 * math.sin(a), 1.57), 0.006, 4), "wood", RUST)


def studio_glass(k):
    """The window between the control room and the studio (2.0 × 1.1 m clear, through both walls'
    0.46 m): a steel lining round the opening, a pane near each face (sound-proofing's double
    glazing; the runtime's transparent `glass`). The origin is the opening's bottom middle on the
    plane between the two walls; its width along x."""
    w, h, depth = 2.0, 1.1, 0.46
    col = (0.06, 0.065, 0.065)
    t = 0.03
    k.add(box((w + 2 * t, depth, t), (0.0, 0.0, -t / 2)), "wood", col)
    k.add(box((w + 2 * t, depth, t), (0.0, 0.0, h + t / 2)), "wood", col)
    for s in (-1, 1):
        k.add(box((t, depth, h), (s * (w / 2 + t / 2), 0.0, h / 2)), "wood", col)
    for y in (-depth / 2 + 0.04, depth / 2 - 0.04):
        for z in (0.0, h - 0.03):
            k.add(box((w, 0.03, 0.03), (0.0, y, z + 0.015)), "wood", col)
        for s in (-1, 1):
            k.add(box((0.03, 0.03, h), (s * (w / 2 - 0.015), y, h / 2)), "wood", col)
        # One face a pane, not a box: `glass` is double-sided, so a box showed two layers of it
        # a pane, four across the window (0.7^4: hazy, P18.7); a face shows one.
        k.add(pane(w - 0.06, h - 0.06, y, h / 2), "glass")


def pane(w, h, y, zc):
    """A single face `w` along x by `h` along z, at `y`, centred on height `zc`."""
    bm = bmesh.new()
    corners = ((-w / 2, zc - h / 2), (w / 2, zc - h / 2), (w / 2, zc + h / 2), (-w / 2, zc + h / 2))
    bm.faces.new([bm.verts.new((x, y, z)) for x, z in corners])
    return bm


def wall_map(k):
    """Jan Vani's coverage map (1.0 × 0.75 m) on the office wall: a teak frame round a pale
    board; the valley's river in blue, the roads in brown, the town a dark patch, the relay's mast
    marked in red at the middle of three red coverage rings."""
    w, h = 1.0, 0.75
    k.add(box((w + 0.06, 0.025, h + 0.06), (0.0, -0.0125, 0.0)), "wood", TEAK)
    k.add(box((w, 0.004, h), (0.0, -0.027, 0.0)), "wood", (0.58, 0.55, 0.45))
    y = -0.0295
    river = [(-0.48, 0.3), (-0.2, 0.18), (0.05, 0.05), (0.2, -0.12), (0.3, -0.36)]
    k.add(sweep([(x, y, z) for x, z in spline(river, 3)], rect(0.003, 0.012), caps=False, up=(0.0, -1.0, 0.0)), "wood", (0.08, 0.16, 0.32))
    for road in (
        [(-0.48, -0.3), (-0.25, -0.15), (-0.05, 0.0), (0.05, 0.25), (0.1, 0.35)],
        [(-0.05, 0.0), (0.2, 0.1), (0.46, 0.05)],
    ):
        k.add(sweep([(x, y, z) for x, z in spline(road, 3)], rect(0.003, 0.006), caps=False, up=(0.0, -1.0, 0.0)), "wood", (0.3, 0.16, 0.07))
    k.add(box((0.07, 0.003, 0.05), (-0.04, y, 0.0)), "wood", (0.12, 0.1, 0.08))
    cx, cz = 0.02, 0.2
    for r in (0.09, 0.18, 0.28):
        ring = [(cx + r * math.cos(a), y - 0.0005, cz + r * math.sin(a)) for a in linspace(0, 2 * math.pi, 33)[:-1]]
        pts = [p for p in ring if abs(p[0]) < w / 2 - 0.01 and abs(p[2]) < h / 2 - 0.01]
        if len(pts) == len(ring):
            k.add(sweep(ring, rect(0.002, 0.005), closed=True, up=(0.0, -1.0, 0.0)), "wood", (0.4, 0.04, 0.03))
        else:
            k.add(sweep(pts, rect(0.002, 0.005), caps=False, up=(0.0, -1.0, 0.0)), "wood", (0.4, 0.04, 0.03))
    k.add(box((0.012, 0.004, 0.05), (cx, y - 0.001, cz)), "wood", (0.5, 0.03, 0.02))


def trench_cover(k):
    """One chequer plate of a cable trench's cover (1.0 × 0.6 m, 12 mm): its rim and a lifting
    slot, the steel worn bright along the middle."""
    k.add(box((1.0, 0.6, 0.012), (0.0, 0.0, 0.006)), "wood", (0.11, 0.115, 0.115))
    k.add(box((0.7, 0.3, 0.002), (0.0, 0.0, 0.013)), "wood", (0.17, 0.17, 0.165))
    k.add(box((0.08, 0.02, 0.002), (0.4, 0.0, 0.013)), "wood", DARK)


# --- The quarters ----------------------------------------------------------------------------


def height_marks(k, inputs):
    """A doorframe's casing (for a 0.9 m opening: jambs 0.17 m wide, the head over 2.1 m, 25 mm
    proud of the wall on y = 0) in dark green enamel, and on its right jamb (seen from the front,
    +X) a child's height scratched through the paint to the pale wood: a line across the jamb from
    its inner edge at 1.15, 1.22 and 1.30 m, his age and the year scratched over each, `७ · १९८४`,
    `८ · १९८५`, `९ · १९८६`, in Kalam (OFL, the font `--in` holds), 45 mm letters. Pale on dark:
    the torch at a metre blows a lime-washed wall out to white, not the enamel."""
    half, jw, t, top = 0.45, 0.17, 0.025, 2.1
    for s in (-1, 1):
        k.add(box((jw, t, top), (s * (half + jw / 2), -t / 2, top / 2)), "wood", JAMB)
    k.add(box((2 * (half + jw), t, 0.12), (0.0, -t / 2, top + 0.06)), "wood", JAMB)
    font = bpy.data.fonts.load(os.path.join(inputs, "Kalam-Regular.ttf"))
    face = -t - 0.0008
    for z, label in ((1.15, "७ · १९८४"), (1.22, "८ · १९८५"), (1.30, "९ · १९८६")):
        k.add(box((jw - 0.01, 0.0012, 0.0025), (half + 0.004 + (jw - 0.01) / 2, face, z)), "wood", SCRATCH)
        k.add(text_mesh(label, font, 0.045), "wood", SCRATCH, matrix=at(half + 0.014, face - 0.0002, z + 0.007, rx=math.pi / 2))


def text_mesh(body, font, size):
    """A flat text mesh (the font's outlines, filled) on the XY plane, its baseline on y = 0."""
    curve = bpy.data.curves.new("label", type="FONT")
    curve.body = body
    curve.font = font
    curve.size = size
    curve.resolution_u = 3
    curve.fill_mode = "BOTH"
    obj = bpy.data.objects.new("label", curve)
    bpy.context.collection.objects.link(obj)
    dg = bpy.context.evaluated_depsgraph_get()
    me = obj.evaluated_get(dg).to_mesh()
    bm = bmesh.new()
    bm.from_mesh(me)
    obj.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(obj)
    bpy.data.curves.remove(curve)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    return bm


def photo_frame(k):
    """A framed photograph (0.3 × 0.38 m) of a man in a lineman's cap, sepia, under glass, with a
    marigold garland hung over the frame: the dead are garlanded."""
    w, h = 0.3, 0.38
    k.add(box((w, 0.02, h), (0.0, -0.01, 0.0)), "wood", (0.08, 0.05, 0.03))
    k.add(box((w - 0.06, 0.003, h - 0.06), (0.0, -0.0215, 0.0)), "wood", SEPIA)
    # A head and shoulders in darker sepia.
    k.add(disc(0.045, 12, 0.0), "wood", SEPIA_DARK, matrix=at(0.0, -0.0235, 0.055, rx=math.pi / 2))
    k.add(box((0.17, 0.001, 0.09), (0.0, -0.0235, -0.08), top_scale=(0.6, 1.0)), "wood", SEPIA_DARK)
    k.add(box((0.1, 0.001, 0.02), (0.0, -0.024, 0.1)), "wood", (0.1, 0.07, 0.045))
    # The garland: marigold beads on a sagging string from the top corners.
    n = 30
    for i in range(n):
        t = i / (n - 1)
        x = -w / 2 + 0.02 + (w - 0.04) * t
        z = h / 2 - 0.02 - 0.23 * math.sin(math.pi * t) ** 1.4
        k.add(bead(0.014, 6), "wood", MARIGOLD[i % 3], matrix=at(x, -0.04, z))


def lineman_tools(k):
    """Mohan Negi's lineman's kit on a hook (0.45 m wide, hanging 0.7 m): a leather belt with a
    tool pouch, a pair of pole-climbing irons, pliers and a coil of rope."""
    k.add(sweep([(0.0, 0.0, 0.0), (0.0, -0.06, 0.0), (0.0, -0.07, 0.04)], circle(0.007, 5)), "wood", STEEL)
    belt = [(-0.12, -0.05, -0.02), (-0.16, -0.06, -0.25), (-0.1, -0.07, -0.42), (0.08, -0.07, -0.42), (0.15, -0.06, -0.25), (0.11, -0.05, -0.02)]
    k.add(sweep(spline(belt, 3), rect(0.008, 0.05), up=(0.0, -1.0, 0.0), caps=False), "wood", (0.13, 0.07, 0.035))
    k.add(box((0.12, 0.05, 0.14), (0.0, -0.09, -0.46)), "wood", (0.11, 0.06, 0.03))
    k.add(box((0.02, 0.03, 0.06), (-0.03, -0.1, -0.37)), "wood", (0.3, 0.05, 0.03))
    for s in (-1, 1):
        iron = [(s * 0.2, -0.04, -0.05), (s * 0.24, -0.05, -0.3), (s * 0.22, -0.06, -0.62), (s * 0.18, -0.12, -0.66)]
        k.add(sweep(spline(iron, 3), rect(0.012, 0.025), up=(0.0, -1.0, 0.0)), "wood", (0.2, 0.2, 0.19))
        k.add(box((0.012, 0.03, 0.04), (s * 0.23, -0.07, -0.5), top_scale=(0.3, 0.3)), "wood", (0.3, 0.3, 0.28))
    coil = [(0.07 * math.cos(a), -0.06 - 0.01 * math.sin(a * 3), -0.2 + 0.09 * math.sin(a)) for a in linspace(0, 2 * math.pi * 3, 40)]
    k.add(sweep(coil, circle(0.007, 4), caps=False), "wood", (0.4, 0.33, 0.2))


def wall_shelf(k):
    """A plank shelf (0.7 × 0.2 m) on two iron brackets, an embroidered white runner along it
    (where a radio stood). The origin is the top board's back edge, its middle."""
    w, d = 0.7, 0.2
    k.add(box((w, d, 0.025), (0.0, -d / 2, -0.0125)), "wood", TEAK)
    for x in (-0.25, 0.25):
        k.add(box((0.02, 0.012, 0.16), (x, -0.006, -0.105)), "wood", (0.06, 0.06, 0.06))
        k.add(beam((x, -0.01, -0.18), (x, -0.17, -0.03), 0.014, 0.012), "wood", (0.06, 0.06, 0.06))
    k.add(box((0.36, 0.13, 0.003), (0.0, -d / 2, 0.0015)), "wood", CLOTH_WHITE)
    for i in range(9):
        x = -0.16 + 0.04 * i
        k.add(disc(0.012, 6, 0.0), "wood", CLOTH_WHITE, matrix=at(x, -d / 2 - 0.068, -0.004, rx=math.pi / 2))


def key_shelf(k):
    """A small key shelf (0.3 × 0.1 m) by a door, two empty hooks under it. The origin is the top
    board's back edge, its middle."""
    k.add(box((0.3, 0.1, 0.02), (0.0, -0.05, -0.01)), "wood", WORN)
    k.add(box((0.3, 0.015, 0.12), (0.0, -0.0075, -0.08)), "wood", WORN_DARK)
    for x in (-0.07, 0.07):
        k.add(sweep([(x, -0.015, -0.11), (x, -0.045, -0.11), (x, -0.05, -0.085)], circle(0.003, 4)), "wood", STEEL)


def clothesline(k):
    """A clothesline between two T-posts (4 m apart, 1.9 m): the wire, and pegged on it a cotton
    sari folded over (faded red), a man's shirt and a towel."""
    for x in (-2.0, 2.0):
        k.add(box((0.06, 0.06, 1.9), (x, 0.0, 0.95)), "wood", WORN_DARK)
        k.add(box((0.06, 0.4, 0.05), (x, 0.0, 1.88)), "wood", WORN_DARK)
    for y in (-0.15, 0.15):
        wire = [(-2.0, y, 1.86), (0.0, y, 1.8), (2.0, y, 1.86)]
        k.add(sweep(spline(wire, 6), circle(0.003, 3), caps=False), "wood", (0.3, 0.3, 0.29))
    # The sari folded over the front wire: two hanging panels and the fold.
    y = -0.15
    for x0, x1, drop, col in ((-1.6, 0.2, 0.75, (0.3, 0.07, 0.05)), (0.5, 0.95, 0.6, (0.4, 0.38, 0.3)), (1.15, 1.6, 0.42, (0.2, 0.3, 0.38))):
        top = 1.8 + 0.015
        k.add(box((x1 - x0, 0.006, drop), ((x0 + x1) / 2, y - 0.006, top - drop / 2)), "wood", col)
        k.add(box((x1 - x0, 0.006, drop * 0.9), ((x0 + x1) / 2, y + 0.006, top - drop * 0.45)), "wood", tuple(c * 0.8 for c in col))
        for xp in (x0 + 0.05, x1 - 0.05):
            k.add(box((0.012, 0.025, 0.06), (xp, y, top - 0.01)), "wood", WORN)
    k.add(box((1.8, 0.004, 0.03), (-0.7, y - 0.01, 1.8 - 0.75 + 0.03)), "wood", (0.42, 0.28, 0.05))


# --- The library's props, refiled -----------------------------------------------------------


def charpai_relay(k):
    props.charpai(k)


def radio_relay(k):
    props.radio(k)


def tin_trunk_relay(k):
    props.tin_trunk(k)


def hand_pump_relay(k):
    props.hand_pump(k)


def water_tank_relay(k):
    props.water_tank(k)


def sacks_relay(k):
    props.sacks(k)


class Filed:
    """Files every part under one material (P16.4): plain surfaces take their colour; `glass`
    stays apart (the studio's panes)."""

    def __init__(self, kit, surface):
        self.kit = kit
        self.surface = surface

    def add(self, bm, surface, rgb=None, smooth=False, matrix=None):
        if surface == "glass":
            return self.kit.add(bm, "glass", smooth=smooth, matrix=matrix)
        if rgb is None:
            rgb = PLAIN[surface][0]
        return self.kit.add(bm, self.surface, rgb, smooth=smooth, matrix=matrix)


KINDS = {
    "transmitter": transmitter,
    "ht-switch": ht_switch,
    "generator-diesel": generator_diesel,
    "mixing-desk": mixing_desk,
    "tape-machine": tape_machine,
    "microphone": microphone,
    "on-air-lamp": on_air_lamp,
    "diesel-drum": diesel_drum,
    "mast-fence": mast_fence,
    "floodlight-pole": floodlight_pole,
    "chair-wood": chair_wood,
    "wall-clock": wall_clock,
    "cassette-recorder": cassette_recorder,
    "two-in-one": two_in_one,
    "ledger-open": ledger_open,
    "tape-rack": tape_rack,
    "workbench": workbench,
    "exhaust-pipe": exhaust_pipe,
    "studio-glass": studio_glass,
    "wall-map": wall_map,
    "trench-cover": trench_cover,
    "height-marks": height_marks,
    "photo-frame": photo_frame,
    "lineman-tools": lineman_tools,
    "wall-shelf": wall_shelf,
    "key-shelf": key_shelf,
    "clothesline": clothesline,
    "charpai-relay": charpai_relay,
    "radio-relay": radio_relay,
    "tin-trunk-relay": tin_trunk_relay,
    "hand-pump-relay": hand_pump_relay,
    "water-tank-relay": water_tank_relay,
    "sacks-relay": sacks_relay,
}


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit = Kit(args.kind)
    filed = Filed(kit, "wood")
    if args.kind == "height-marks":
        if not args.inputs:
            raise SystemExit("height-marks needs --in <dir with Kalam-Regular.ttf>")
        height_marks(filed, args.inputs)
    else:
        KINDS[args.kind](filed)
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

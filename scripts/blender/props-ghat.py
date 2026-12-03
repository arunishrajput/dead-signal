"""Props for Kaal Ghat and the iron bridge (BUILD_PLAN P17.2, GDD §2.3, §4 Night 4, §6.2, §14): the
cremation ground where the cholera dead of August 1986 were burned without rites, and the ghat
road's old riveted truss over the Syahi Gad. No brands.

One generator, one `--kind` per model, on `props.py`'s helpers and conventions (metres; standing on
the origin plane, the footprint centred on it, the front −Y in Blender so +Z in glTF; parts carry
their colour in `Col` and join by surface, one mesh per material; deterministic):
  ghat: pyre, pyre-embers, clay-pots-broken, ghat-bell (the post's foot at the origin; the bell
        hangs 0.36 m out to the front)
  bridge: truss-bridge (origin: the deck's top at mid-span; the span along Blender Y = glTF Z,
          bearings at ±17.5 m, the deck running on to ±21.5 m over the abutments; the trusses at
          x = ±3 m), bridge-abutment (origin: the deck's top level at the middle of the abutment's
          face; the span to its front, −Y; the bank behind, +Y)

Death rites shown with dignity (GDD §14): the pyres carry charred logs and grey ash, nothing else;
the broken pot is the one broken at a cremation.

Run: scripts/blender/run.sh scripts/blender/props-ghat.py out.glb --kind pyre
"""

import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

# Importing props.py must not leave a __pycache__ beside it in the repo.
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(__file__))
from props import Hash, Kit, at, beam, box, circle, lathe, rod, sweep  # noqa: E402

STONE = (0.085, 0.082, 0.077)
STONE_DARK = (0.055, 0.053, 0.05)
SOOT = (0.035, 0.032, 0.03)
ASH = (0.15, 0.148, 0.14)
ASH_DARK = (0.085, 0.083, 0.078)
CHAR = (0.018, 0.016, 0.014)
CHAR_GREY = (0.035, 0.032, 0.03)
WOOD_RAW = (0.16, 0.11, 0.07)
CLAY = (0.3, 0.11, 0.05)
CLAY_SOOT = (0.12, 0.05, 0.03)
IRON = (0.04, 0.036, 0.032)
RUST = (0.1, 0.045, 0.022)
RUST_LIGHT = (0.16, 0.075, 0.035)
OLD_PAINT = (0.1, 0.11, 0.095)  # what's left of the PWD's grey-green
TIMBER = (0.085, 0.07, 0.055)
TIMBER_DARK = (0.045, 0.037, 0.03)
TIMBER_LIGHT = (0.13, 0.11, 0.085)
STREAK = (0.15, 0.07, 0.03)

Z = (0.0, 0.0, 1.0)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--kind", choices=sorted(KINDS), required=True)
    return p.parse_args(argv)


def lerp3(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


# --- The pyres ---------------------------------------------------------------------------------


def platform(k, h):
    """A raised pyre platform of three stone courses (2.5 × 2.0 m, 0.45 m), its top sooted."""
    for i, (w, d, col) in enumerate(((2.56, 2.06, STONE_DARK), (2.5, 2.0, STONE), (2.46, 1.96, STONE))):
        k.add(box((w, d, 0.15), (0.0, 0.0, 0.075 + 0.15 * i)), "concrete", lerp3(col, STONE_DARK, 0.3 * h.next()))
    # The burnt top: a soot-black skin just above the stone.
    k.add(box((2.3, 1.8, 0.012), (0.0, 0.0, 0.456)), "concrete", SOOT)


def ash_heap(k, h, rx, ry, height, col, cx=0.0, cy=0.0, z0=0.45):
    """A low mound of ash, flattened and uneven."""
    bm = lathe([(0.0, 0.0), (1.0, 0.0), (0.82, 0.25), (0.5, 0.7), (0.0, 1.0)], 12)
    for v in bm.verts:
        j = 0.85 + 0.3 * h.next() if v.co.z > 0.01 and v.co.length > 0.01 else 1.0
        v.co = Vector((cx + v.co.x * rx * j, cy + v.co.y * ry * j, z0 + v.co.z * height * j))
    k.add(bm, "concrete", col, smooth=True)


def charred_logs(k, h, layers, per, length, burnt):
    """Logs laid crosswise in layers, burnt through: charcoal black, shortened, sagging."""
    z = 0.5
    for layer in range(layers):
        along_x = layer % 2 == 0
        n = per - (layer // 2)
        for i in range(n):
            off = (i - (n - 1) / 2) * (1.55 / max(1, per - 1))
            r = h.range(0.07, 0.1)
            ln = length * h.range(0.6, 1.0) * (1 - 0.35 * burnt * layer / max(1, layers - 1))
            sag = h.range(-0.04, 0.02) * (1 + burnt)
            tilt = h.range(-0.12, 0.12)
            if along_x:
                p0 = Vector((-ln / 2, off, z + sag))
                p1 = Vector((ln / 2, off + tilt, z + sag + h.range(-0.05, 0.05)))
            else:
                p0 = Vector((off, -ln / 2, z + sag))
                p1 = Vector((off + tilt, ln / 2, z + sag + h.range(-0.05, 0.05)))
            col = CHAR if h.next() < 0.7 else CHAR_GREY
            k.add(rod(p0, p1, r, 6), "wood", col)
        z += 0.16 * (1 - 0.3 * burnt)


def pyre(k):
    """A cold pyre: the stone platform, the last of the logs burnt to charcoal, grey ash heaped
    and spilling over the edge."""
    h = Hash(860801)
    platform(k, h)
    ash_heap(k, h, 1.0, 0.8, 0.22, ASH)
    charred_logs(k, h, 4, 5, 1.9, 0.6)
    ash_heap(k, h, 0.55, 0.45, 0.1, ASH_DARK, 0.15, -0.1, 0.58)
    # Ash spilled over the platform's edge and on the ground.
    for i in range(4):
        a = h.range(0, 2 * math.pi)
        ash_heap(k, h, h.range(0.25, 0.45), h.range(0.2, 0.35), 0.05, ASH, 1.35 * math.cos(a), 1.1 * math.sin(a), 0.0)


def ember(r):
    """A glowing coal: an octahedron, a little irregular."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=0, radius=r)
    return bm


def pyre_embers(k):
    """The pyre that never quite went out: the platform, logs fallen in and burnt down, deep ash,
    and coals still glowing in the heart of it (`flame`: the runtime lights them with the ghat's
    ember lamp, flickering)."""
    h = Hash(860814)
    platform(k, h)
    ash_heap(k, h, 1.05, 0.85, 0.28, ASH_DARK)
    charred_logs(k, h, 3, 5, 1.7, 1.0)
    # Glowing coals: in the ash's hollow, under and between the fallen logs.
    # Small coals, mostly sunk in the ash: only their tops glow through it.
    for i in range(30):
        a = h.range(0, 2 * math.pi)
        rr = h.range(0.0, 0.7) ** 0.8
        size = h.range(0.02, 0.045)
        z = 0.45 + 0.28 * (1 - rr * rr) - 0.5 * size
        p = Vector((rr * math.cos(a) * 1.0, rr * math.sin(a) * 0.8, z))
        k.add(ember(size), "flame", matrix=at(p.x, p.y, p.z, rz=h.range(0, 3), rx=h.range(0, 3)))
    # Two logs still burning through: a thin glowing crack along each one's underside.
    for i in range(2):
        a = h.range(0, math.pi)
        c = Vector((h.range(-0.35, 0.35), h.range(-0.25, 0.25), 0.66 + 0.06 * i))
        d = Vector((math.cos(a), math.sin(a), 0.0)) * h.range(0.14, 0.24)
        k.add(rod(c - d, c + d, 0.028, 5), "flame")
    # A grey skin of ash over half the coals.
    ash_heap(k, h, 0.6, 0.5, 0.08, ASH, -0.25, 0.2, 0.62)
    for i in range(3):
        a = h.range(0, 2 * math.pi)
        ash_heap(k, h, h.range(0.25, 0.45), h.range(0.2, 0.35), 0.05, ASH, 1.35 * math.cos(a), 1.1 * math.sin(a), 0.0)


def clay_pots_broken(k):
    """The pot broken at a cremation: a round clay matka lying cracked open on its side, its
    shards round it, and a small pot left upright (0.9 × 0.6 m)."""
    h = Hash(5150)
    profile = [(0.0, 0.0), (0.09, 0.01), (0.17, 0.06), (0.2, 0.15), (0.18, 0.24), (0.11, 0.3), (0.08, 0.33), (0.1, 0.36)]
    inner = [(r * 0.92, z + 0.012) for r, z in reversed(profile[1:])] + [(0.0, 0.012)]

    def pot(span):
        out = lathe(profile, 14, span=span)
        bm2 = lathe(inner, 14, span=span)
        for f in bm2.faces:
            f.normal_flip()
        tmp = bpy.data.meshes.new("tmp")
        bm2.to_mesh(tmp)
        bm2.free()
        out.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
        return out

    # The big pot on its side, broken open over a third of it.
    big = pot((0.0, math.radians(230)))
    k.add(big, "concrete", CLAY, smooth=True, matrix=at(-0.12, 0.05, 0.19, rx=math.pi / 2, rz=0.4))
    # Shards: small curved pieces of the wall, lying where they fell.
    for i in range(7):
        w, ln = h.range(0.07, 0.13), h.range(0.08, 0.16)
        bow = h.range(0.012, 0.025)
        pts = [Vector((u * w, v * ln, bow * (1 - u * u))) for v in (-0.5, 0.5) for u in (-1.0, 0.0, 1.0)]
        shard = bmesh.new()
        vs = [shard.verts.new(p) for p in pts]
        for a, b, c, d in ((0, 1, 4, 3), (1, 2, 5, 4)):
            shard.faces.new((vs[a], vs[b], vs[c], vs[d]))
            shard.faces.new([shard.verts.new(vs[j].co - Vector((0, 0, 0.004))) for j in (d, c, b, a)])
        a = h.range(0, 2 * math.pi)
        d = h.range(0.3, 0.5)
        col = CLAY if i % 2 else CLAY_SOOT
        k.add(shard, "concrete", col, matrix=at(d * math.cos(a), d * math.sin(a), 0.006, rz=h.range(0, 6), rx=h.range(-0.15, 0.15)))
    # A small pot still upright.
    small = lathe([(0.0, 0.0), (0.06, 0.0), (0.1, 0.06), (0.09, 0.12), (0.05, 0.16), (0.065, 0.18), (0.0, 0.18)], 12)
    k.add(small, "concrete", CLAY_SOOT, smooth=True, matrix=at(0.32, -0.12, 0.0))


def ghat_bell(k):
    """The small iron bell mourners rang at the ghat's entrance: a square wooden post with a
    bracket arm, the bell hanging from its end on a short chain, its clapper's rope hanging below
    (the post's foot at the origin; 2.3 m tall; the bell's body ~1.95 m up, 0.36 m out front)."""
    k.add(box((0.13, 0.13, 2.3), (0.0, 0.0, 1.15)), "wood", (0.09, 0.07, 0.05))
    k.add(box((0.1, 0.5, 0.1), (0.0, -0.2, 2.2)), "wood", (0.08, 0.062, 0.045))
    k.add(beam((0.0, -0.05, 1.95), (0.0, -0.33, 2.15), 0.06, 0.06), "wood", (0.08, 0.062, 0.045))
    k.add(box((0.05, 0.05, 0.012), (0.0, -0.36, 2.144)), "metal", IRON)
    k.add(rod((0.0, -0.36, 2.14), (0.0, -0.36, 2.08), 0.008, 4), "metal", IRON)
    bell = [(0.0, 0.0), (0.075, 0.0), (0.08, 0.012), (0.07, 0.04), (0.058, 0.09), (0.05, 0.13), (0.03, 0.15), (0.0, 0.152)]
    k.add(lathe(bell, 16), "metal", RUST, smooth=True, matrix=at(0.0, -0.36, 1.928))
    k.add(rod((0.0, -0.36, 1.95), (0.0, -0.36, 1.9), 0.006, 4), "metal", IRON)
    k.add(lathe([(0.0, -0.015), (0.016, 0.0), (0.0, 0.015)], 8), "metal", IRON, matrix=at(0.0, -0.36, 1.895))
    k.add(rod((0.0, -0.36, 1.89), (0.01, -0.355, 1.45), 0.008, 4, caps=False), "wood", (0.3, 0.24, 0.15))


# --- The iron bridge ------------------------------------------------------------------------------

SPAN = 17.5  # bearings at ±SPAN along the axis
PANELS = 10
TRUSS_X = 3.0
DECK_END = 21.5
TOP_Z = 2.45  # the top chord's centre (its top 2.6 m over the deck)
BOTTOM_Z = -0.55


def iron(h):
    t = h.next()
    return lerp3(RUST, OLD_PAINT, 0.7) if t < 0.25 else lerp3(RUST, RUST_LIGHT, h.next() * 0.6)


def truss_bridge(k):
    """A riveted Pratt pony truss of 1934, 35 m between its bearings: two trusses of ten panels
    (inclined end posts, a top chord 2.6 m over the deck, verticals, diagonals sloping down toward
    the middle, gusset plates at every panel point), knee braces from the floor beams' ends, iron
    handrails inside the trusses at 1.05 m; floor beams, four stringers and a timber deck (cross
    planking with two wheel runners), the deck running on past the bearings to rest on the
    abutments. Rusted through what's left of the paint (`paint`, dielectric), weathered timber."""
    h = Hash(1934)
    pitch = 2 * SPAN / PANELS
    ys = [-SPAN + pitch * i for i in range(PANELS + 1)]
    for sx in (-1, 1):
        x = sx * TRUSS_X
        # Chords and end posts.
        k.add(beam((x, ys[0], BOTTOM_Z), (x, ys[-1], BOTTOM_Z), 0.34, 0.3), "paint", iron(h))
        k.add(beam((x, ys[1], TOP_Z), (x, ys[-2], TOP_Z), 0.3, 0.34), "paint", iron(h))
        for a, b in ((0, 1), (-1, -2)):
            k.add(beam((x, ys[a], BOTTOM_Z), (x, ys[b], TOP_Z), 0.32, 0.3, up=(1.0, 0.0, 0.0)), "paint", iron(h))
        # Verticals; Pratt diagonals sloping down toward the middle.
        for i in range(1, PANELS):
            k.add(beam((x, ys[i], BOTTOM_Z + 0.17), (x, ys[i], TOP_Z - 0.15), 0.22, 0.16, up=(0.0, 1.0, 0.0)), "paint", iron(h))
        for i in range(1, PANELS - 1):
            if i < PANELS // 2:
                p0, p1 = (x, ys[i], TOP_Z - 0.12), (x, ys[i + 1], BOTTOM_Z + 0.14)
            else:
                p0, p1 = (x, ys[i + 1], TOP_Z - 0.12), (x, ys[i], BOTTOM_Z + 0.14)
            k.add(beam(p0, p1, 0.06, 0.2, up=(1.0, 0.0, 0.0)), "paint", iron(h))
        # Gusset plates at the panel points, outside and inside each truss.
        for i in range(PANELS + 1):
            for z in (BOTTOM_Z, TOP_Z) if 0 < i < PANELS else (BOTTOM_Z,):
                for face in (-1, 1):
                    k.add(box((0.02, 0.62, 0.62), (x + face * 0.17, ys[i], z)), "paint", iron(h))
        # Bearing shoes under the chord's ends.
        for y in (ys[0], ys[-1]):
            k.add(box((0.5, 0.6, 0.2), (x, y, BOTTOM_Z - 0.27)), "paint", lerp3(IRON, RUST, 0.5))
        # The handrail inside the truss.
        k.add(beam((x - sx * 0.22, ys[0] + 0.3, 1.05), (x - sx * 0.22, ys[-1] - 0.3, 1.05), 0.06, 0.06), "paint", iron(h))
        for y in (ys[0] + 0.3, ys[-1] - 0.3):
            k.add(box((0.06, 0.06, 1.05), (x - sx * 0.22, y, 0.525)), "paint", iron(h))
        # Knee braces from the floor beams' ends up to the verticals.
        for i in range(1, PANELS):
            k.add(beam((x + sx * 0.75, ys[i], -0.55), (x + sx * 0.1, ys[i], 1.5), 0.14, 0.1, up=(0.0, 1.0, 0.0)), "paint", iron(h))
    # Floor beams at the panel points, stringers on them.
    for i in range(PANELS + 1):
        k.add(box((2 * TRUSS_X + 1.6, 0.22, 0.36), (0.0, ys[i], -0.53)), "paint", iron(h))
    for x in (-2.2, -0.75, 0.75, 2.2):
        k.add(box((0.18, 2 * SPAN, 0.24), (x, 0.0, -0.22)), "paint", iron(h))
    # The deck: cross planks 0.43 m wide, each its own weathered shade (a few rotten dark), with a
    # dark 1.5 cm gap between them; the wheel runners over them. It runs on past the bearings over
    # the abutments to the road.
    under = box((2 * TRUSS_X - 0.5, 2 * DECK_END, 0.065), (0.0, 0.0, -0.0675))
    k.add(under, "wood", TIMBER_DARK)
    n = int(round(2 * DECK_END / 0.43))
    pitch = 2 * DECK_END / n
    half = TRUSS_X - 0.25
    quads, cols = [], []
    for i in range(n):
        y0 = -DECK_END + i * pitch + 0.008
        y1 = y0 + pitch - 0.016
        ragged = (h.range(-0.06, 0.06), h.range(-0.06, 0.06))
        quads.append([Vector((-half + ragged[0], y0, -0.02)), Vector((half + ragged[1], y0, -0.02)), Vector((half + ragged[1], y1, -0.02)), Vector((-half + ragged[0], y1, -0.02))])
        t = h.next()
        cols.append(lerp3(TIMBER, TIMBER_DARK, 0.85) if t < 0.12 else lerp3(TIMBER, TIMBER_LIGHT, h.next() * 0.8))
    k.add_colored(colored_quads(quads, cols), "wood")
    for x in (-0.95, 0.95):
        k.add(box((0.32, 2 * DECK_END, 0.03), (x, 0.0, -0.005)), "wood", TIMBER_DARK)


def colored_quads(quads, cols):
    """A bmesh of quads (each a list of 4 points, facing +Z when counter-clockwise from above),
    each with its own colour in `Col`."""
    bm = bmesh.new()
    for q in quads:
        bm.faces.new([bm.verts.new(v) for v in q])
    tmp = bpy.data.meshes.new("tmp")
    bm.to_mesh(tmp)
    bm.free()
    attr = tmp.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
    for poly, col in zip(tmp.polygons, cols):
        for li in poly.loop_indices:
            attr.data[li].color = (*col, 1.0)
    out = bmesh.new()
    out.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)
    return out


def bridge_abutment(k):
    """A coursed-stone abutment: the seat under the bearings, the backwall the deck rests on, low
    parapets with end pillars beside the road, all down to the river's bed (9.6 m), its face
    streaked with rust bled from the bearings (`concrete`, the courses in vertex colour)."""
    h = Hash(2511)
    half = 3.9
    top_seat = -0.82
    bottom = -9.6
    course = 0.45

    def faced_block(x0, x1, y0, y1, z0, z1, streaks=()):
        """A box whose faces are a grid of stone blocks, a colour each; rust streaks below
        `streaks` (x positions on the front face, −Y)."""
        bm = bmesh.new()
        rows = max(1, int(round((z1 - z0) / course)))
        cols_x = max(1, int(round((x1 - x0) / 0.9)))
        cols_y = max(1, int(round((y1 - y0) / 0.9)))
        cols = []

        def face(corner, ux, uz, nu, nv, front):
            for i in range(nu):
                for j in range(nv):
                    p = [corner + ux * (i / nu) + uz * (j / nv), corner + ux * ((i + 1) / nu) + uz * (j / nv),
                         corner + ux * ((i + 1) / nu) + uz * ((j + 1) / nv), corner + ux * (i / nu) + uz * ((j + 1) / nv)]
                    bm.faces.new([bm.verts.new(q) for q in p])
                    shade = 0.75 + 0.5 * h.next()
                    col = lerp3(STONE_DARK, STONE, min(1.0, shade - 0.5))
                    if front:
                        cx = (p[0].x + p[1].x) / 2
                        cz = (p[0].z + p[2].z) / 2
                        for sx in streaks:
                            d = abs(cx - sx)
                            if d < 0.7 and cz < z1:
                                t = (1 - d / 0.7) * max(0.0, 1 - (z1 - cz) / 4.5)
                                col = lerp3(col, STREAK, 0.85 * t)
                    cols.append(col)

        v = Vector
        # Front (−Y), back (+Y), sides, top.
        face(v((x0, y0, z0)), v((x1 - x0, 0, 0)), v((0, 0, z1 - z0)), cols_x, rows, True)
        face(v((x1, y1, z0)), v((x0 - x1, 0, 0)), v((0, 0, z1 - z0)), cols_x, rows, False)
        face(v((x0, y1, z0)), v((0, y0 - y1, 0)), v((0, 0, z1 - z0)), cols_y, rows, False)
        face(v((x1, y0, z0)), v((0, y1 - y0, 0)), v((0, 0, z1 - z0)), cols_y, rows, False)
        face(v((x0, y0, z1)), v((x1 - x0, 0, 0)), v((0, y1 - y0, 0)), 1, 1, False)
        tmp = bpy.data.meshes.new("tmp")
        bm.to_mesh(tmp)
        bm.free()
        obj = bpy.data.objects.new("tmp", tmp)
        bpy.context.collection.objects.link(obj)
        attr = tmp.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        for poly, col in zip(tmp.polygons, cols):
            for li in poly.loop_indices:
                attr.data[li].color = (*col, 1.0)
        bm2 = bmesh.new()
        bm2.from_mesh(tmp)
        bpy.data.objects.remove(obj)
        bpy.data.meshes.remove(tmp)
        return bm2

    # The seat under the bearings, rust bled down from both.
    k.add_colored(faced_block(-half, half, 0.0, 1.0, bottom, top_seat, streaks=(-TRUSS_X, TRUSS_X)), "concrete")
    # The backwall up to the deck's underside, and the body behind it into the bank.
    k.add_colored(faced_block(-half, half, 1.0, 4.2, bottom, -0.1), "concrete")
    # Parapets beside the road with an end pillar each at the front.
    for sx in (-1, 1):
        x = sx * (half - 0.2)
        k.add_colored(faced_block(x - 0.2, x + 0.2, 1.2, 4.2, -0.1, 0.75), "concrete")
        k.add_colored(faced_block(x - 0.3, x + 0.3, 0.6, 1.2, -0.1, 1.15), "concrete")
        k.add(box((0.68, 0.68, 0.08), (x, 0.9, 1.19)), "concrete", STONE)


class GhatKit(Kit):
    """`Kit` with parts already coloured per corner (the abutment's courses)."""

    def add_colored(self, bm, surface):
        name = f"{self.kind}_{len(self.parts):03d}"
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(obj)
        self.parts.append((obj, surface))
        return obj


KINDS = {
    "pyre": pyre,
    "pyre-embers": pyre_embers,
    "clay-pots-broken": clay_pots_broken,
    "ghat-bell": ghat_bell,
    "truss-bridge": truss_bridge,
    "bridge-abutment": bridge_abutment,
}


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit = GhatKit(args.kind)
    KINDS[args.kind](kit)
    kit.finish()
    tris = sum(
        sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH"
    )
    print(f"ghat {args.kind}: {tris} triangles")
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

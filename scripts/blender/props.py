"""Period props for Kalaghat, 1997 (BUILD_PLAN P10.7, GDD §13 "Period props"; no brands).

One generator for the props library, one `--kind` per model:
  furniture: charpai, bench, table, stool, shelf, tea-counter, almirah, tin-trunk
  household: phone, radio, lantern, kettle, glass-tray, stove, gas-cylinder
  street: bicycle, sacks, hand-pump
  bazaar (P10.6): transformer, radio-parts, radio-valve
  mandir (P10.6): temple-bell, diya, donation-box, brass-vessels, sindoor-stone, garland,
    temple-doorway, temple-finial, peepal

Units are metres. Each prop stands on the origin plane with its footprint centred on the origin and
faces −Y in Blender, so +Z in glTF (three.js), like the vehicles; hanging props (the temple bell,
the garland) hang from the origin instead, down from z = 0. Deterministic: fixed names, no
randomness (the peepal's scatter of leaves comes from a fixed integer hash). Parts carry their colour in a `Col` attribute and are joined by surface, so a prop is
one mesh (one draw) per material: `wood`, `rope`, `paint`, `metal`, `plastic`, `jute`, `concrete`,
`leaf` (base colour from `Col`), plus the plain `glass`, `flame` and `dial` the runtime finds by name
(P10.5 lights them). No textures: the game's TSL materials add wear.

Run: scripts/blender/run.sh scripts/blender/props.py out.glb --kind charpai
"""

import argparse
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

# Vertex-coloured surfaces: (roughness, metallic). Painted tin and steel are `paint` (dielectric).
SURFACES = {
    "wood": (0.82, 0.0),
    "rope": (0.95, 0.0),
    "paint": (0.5, 0.0),
    "metal": (0.42, 1.0),
    "plastic": (0.38, 0.0),
    "jute": (0.95, 0.0),
    "concrete": (0.93, 0.0),
    # Leaves, double-sided by geometry (a front and a back face each): glossy, like peepal and
    # mango leaves.
    "leaf": (0.62, 0.0),
}
# Plain surfaces the runtime looks up by name: (linear base colour, roughness, alpha).
PLAIN = {
    "glass": ((0.78, 0.84, 0.80), 0.06, 0.3),
    "flame": ((1.0, 0.56, 0.16), 1.0, 1.0),
    "dial": ((0.80, 0.72, 0.52), 0.35, 1.0),
}
# Open surfaces (a lantern globe, thin glasses) are seen from both sides.
DOUBLE_SIDED = {"glass"}

# Shared colours (linear RGB).
TEAK = (0.15, 0.08, 0.042)
TEAK_LIGHT = (0.2, 0.115, 0.062)
WORN = (0.24, 0.17, 0.11)
WORN_DARK = (0.19, 0.135, 0.088)
BRASS = (0.52, 0.37, 0.14)
STEEL = (0.56, 0.56, 0.54)
DARK = (0.025, 0.022, 0.02)

Z = (0.0, 0.0, 1.0)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--kind", choices=sorted(KINDS), required=True)
    return p.parse_args(argv)


# --- Geometry: each builder returns a bmesh in prop coordinates -----------------------------------


def at(x=0.0, y=0.0, z=0.0, rz=0.0, rx=0.0, ry=0.0):
    """Translation after rotations (radians) about X, then Y, then Z."""
    return (
        Matrix.Translation((x, y, z))
        @ Matrix.Rotation(rz, 4, "Z")
        @ Matrix.Rotation(ry, 4, "Y")
        @ Matrix.Rotation(rx, 4, "X")
    )


def box(size, center=(0.0, 0.0, 0.0), top_scale=(1.0, 1.0), top_shift=(0.0, 0.0)):
    """An axis-aligned box; `top_scale`/`top_shift` reshape its top face (x, y)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        top = v.co.z > 0
        sx, sy = top_scale if top else (1.0, 1.0)
        dx, dy = top_shift if top else (0.0, 0.0)
        v.co.x = v.co.x * size[0] * sx + center[0] + dx
        v.co.y = v.co.y * size[1] * sy + center[1] + dy
        v.co.z = v.co.z * size[2] + center[2]
    return bm


def circle(r, segs, phase=0.0):
    """A cross-section: `segs` points round a circle, counter-clockwise."""
    return [
        (r * math.cos(phase + 2 * math.pi * j / segs), r * math.sin(phase + 2 * math.pi * j / segs))
        for j in range(segs)
    ]


def rect(a, b):
    """A cross-section `a` along the sweep's normal (its `up` hint) by `b` across, counter-clockwise."""
    return [(a / 2, -b / 2), (a / 2, b / 2), (-a / 2, b / 2), (-a / 2, -b / 2)]


def ellipse(a, b, segs):
    """A cross-section: an ellipse, `a` along the sweep's normal and `b` across."""
    return [(a * u, b * v) for u, v in circle(1.0, segs)]


def frames(path, closed=False, up=Z):
    """(tangent, normal, binormal) per point of a polyline, the normal parallel-transported from
    `up` made perpendicular to the first tangent (B = T × N)."""
    pts = [Vector(p) for p in path]
    n = len(pts)
    tangents = []
    for i in range(n):
        if closed:
            a, b = pts[i - 1], pts[(i + 1) % n]
        else:
            a, b = pts[max(i - 1, 0)], pts[min(i + 1, n - 1)]
        tangents.append((b - a).normalized())
    t0 = tangents[0]
    normal = Vector(up) - t0 * Vector(up).dot(t0)
    if normal.length < 1e-6:
        # `up` runs along the path: fall back to the front (−Y), then +X.
        hint = Vector((0.0, -1.0, 0.0)) if abs(t0.y) < 0.9 else Vector((1.0, 0.0, 0.0))
        normal = hint - t0 * hint.dot(t0)
    normal.normalize()
    out = []
    for i, t in enumerate(tangents):
        if i > 0:
            normal = tangents[i - 1].rotation_difference(t) @ normal
            normal = (normal - t * normal.dot(t)).normalized()
        out.append((t, normal, t.cross(normal)))
    return out


def sweep(path, section, closed=False, caps=True, scales=None, up=Z):
    """Sweeps a 2D `section` along a polyline (see `frames`).

    Section point (u, v) lands at p + N·u + B·v; a counter-clockwise section gives outward
    normals. `scales` scales (u, v) per path point (tapers); `closed` joins the last ring to the
    first (a torus).
    """
    pts = [Vector(p) for p in path]
    bm = bmesh.new()
    rings = []
    for i, (_, normal, binormal) in enumerate(frames(pts, closed, up)):
        su, sv = scales[i] if scales else (1.0, 1.0)
        rings.append([bm.verts.new(pts[i] + normal * (u * su) + binormal * (v * sv)) for u, v in section])
    m = len(section)
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for j in range(m):
            k = (j + 1) % m
            bm.faces.new((a[j], a[k], b[k], b[j]))
    if caps and not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    return bm


def spline(points, per):
    """A Catmull-Rom curve through `points`, `per` samples per span."""
    pts = [Vector(p) for p in points]
    ext = [pts[0] * 2 - pts[1], *pts, pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(per):
            t = s / per
            out.append(
                0.5
                * (
                    2 * p1
                    + (p2 - p0) * t
                    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                    + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t
                )
            )
    out.append(pts[-1])
    return out


def coil(points, per, turns, radius):
    """A helix wound `turns` times round a Catmull-Rom curve (a coiled telephone cord)."""
    centre = spline(points, per)
    last = len(centre) - 1
    out = []
    for i, (p, (_, normal, binormal)) in enumerate(zip(centre, frames(centre))):
        a = 2 * math.pi * turns * i / last
        out.append(p + normal * (radius * math.cos(a)) + binormal * (radius * math.sin(a)))
    return out


def arc(center, radius, a0, a1, n, plane="xz"):
    """`n` points on a circular arc from angle a0 to a1 (radians) in the `xz` or `yz` plane."""
    cx, cy, cz = center
    pts = []
    for a in linspace(a0, a1, n):
        c, s = radius * math.cos(a), radius * math.sin(a)
        pts.append((cx + c, cy, cz + s) if plane == "xz" else (cx, cy + c, cz + s))
    return pts


def disc(r, segs, z=0.0):
    """A flat polygon facing +Z (a decal-like detail: a finger hole, a label)."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new((x, y, z)) for x, y in circle(r, segs)])
    return bm


def rod(p0, p1, r, segs=6, caps=True):
    """A round bar between two points."""
    return sweep([p0, p1], circle(r, segs), caps=caps)


def beam(p0, p1, a, b, up=Z):
    """A rectangular bar between two points: `a` along `up` (made perpendicular), `b` across."""
    return sweep([p0, p1], rect(a, b), up=up)


def lathe(profile, segs, closed=False, caps=True, span=None):
    """A surface of revolution about Z from (r, z) points.

    Order the profile bottom → out → up → in (counter-clockwise in the r–z plane) for outward
    normals. A point with r = 0 becomes a single pole; `closed` joins the last point to the first
    (a ring's section, e.g. a collar); otherwise open ends get flat caps when `caps`. `span` =
    (a0, a1) in radians sweeps only part of the turn, capping a closed section at both ends.
    """
    bm = bmesh.new()
    wrap = span is None
    a0, a1 = span if span else (0.0, 2 * math.pi)
    steps = segs if wrap else segs + 1
    angles = [a0 + (a1 - a0) * j / segs for j in range(steps)]
    rings = []
    for r, z in profile:
        if r <= 1e-9:
            rings.append([bm.verts.new((0.0, 0.0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for a in angles])
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for j in range(segs):
            k = (j + 1) % steps
            if len(a) == 1:
                bm.faces.new((a[0], b[k], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[j], a[k], b[0]))
            else:
                bm.faces.new((a[j], a[k], b[k], b[j]))
    if not wrap and closed:
        bm.faces.new([ring[0] for ring in rings])
        bm.faces.new([ring[-1] for ring in reversed(rings)])
    elif wrap and not closed and caps:
        if len(rings[0]) > 1:
            bm.faces.new(list(reversed(rings[0])))
        if len(rings[-1]) > 1:
            bm.faces.new(rings[-1])
    return bm


def clamp_z(bm, lo, hi):
    """Cuts a slanted part flat at `lo` and `hi` (a splayed leg standing on the floor)."""
    for v in bm.verts:
        v.co.z = min(max(v.co.z, lo), hi)
    return bm


def linspace(a, b, n):
    return [a + (b - a) * i / (n - 1) for i in range(n)]


# --- Assembly --------------------------------------------------------------------------------------


class Kit:
    """A prop's parts; `finish` joins them by surface under one root object."""

    def __init__(self, kind):
        self.kind = kind.replace("-", "_")
        self.parts = []

    def add(self, bm, surface, rgb=None, smooth=False, matrix=None):
        """Adds a part. Vertex-coloured surfaces need `rgb`; plain ones take the surface's colour.
        `smooth` shades it smooth, keeping edges sharper than 40° hard."""
        if matrix is not None:
            bmesh.ops.transform(bm, matrix=matrix, verts=bm.verts)
        for f in bm.faces:
            f.smooth = smooth
        name = f"{self.kind}_{len(self.parts):03d}"
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        if smooth:
            me.set_sharp_from_angle(angle=math.radians(40))
        if surface in SURFACES:
            attr = me.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
            attr.data.foreach_set("color", [*rgb, 1.0] * len(attr.data))
        elif surface not in PLAIN:
            raise ValueError(f"unknown surface {surface}")
        obj = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(obj)
        self.parts.append((obj, surface))
        return obj

    def finish(self):
        by_surface = {}
        for obj, surface in self.parts:
            by_surface.setdefault(surface, []).append(obj)
        root = bpy.data.objects.new(self.kind, None)
        bpy.context.collection.objects.link(root)
        for surface, objs in sorted(by_surface.items()):
            mat = material(surface)
            for obj in objs:
                obj.data.materials.append(mat)
            bpy.ops.object.select_all(action="DESELECT")
            for obj in objs:
                obj.select_set(True)
            bpy.context.view_layer.objects.active = objs[0]
            if len(objs) > 1:
                bpy.ops.object.join()
            merged = bpy.context.view_layer.objects.active
            merged.name = f"{self.kind}_{surface}"
            merged.data.name = merged.name
            merged.parent = root


def material(surface):
    m = bpy.data.materials.new(surface)
    m.use_backface_culling = surface not in DOUBLE_SIDED
    bsdf = m.node_tree.nodes["Principled BSDF"]
    if surface in SURFACES:
        roughness, metallic = SURFACES[surface]
        attr = m.node_tree.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        m.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        rgb, roughness, alpha = PLAIN[surface]
        metallic = 0.0
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Alpha"].default_value = alpha
        if alpha < 1.0:
            m.surface_render_method = "BLENDED"
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return m


# --- Furniture -------------------------------------------------------------------------------------


def charpai(k):
    """The woven rope bed: turned legs, round side poles, a sagging grid of rope (1.9 × 0.9 m)."""
    lx, ly = 1.9 / 2 - 0.045, 0.9 / 2 - 0.045
    leg = [(0.03, 0.0), (0.038, 0.04), (0.027, 0.1), (0.044, 0.19), (0.044, 0.32), (0.034, 0.43), (0.0, 0.45)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(lathe(leg, 8), "wood", TEAK, smooth=True, matrix=at(sx * lx, sy * ly))
    rail_z = 0.385
    for s in (-1, 1):
        k.add(rod((-lx, s * ly, rail_z), (lx, s * ly, rail_z), 0.026, 8, caps=False), "wood", TEAK_LIGHT, smooth=True)
        k.add(rod((s * lx, -ly, rail_z), (s * lx, ly, rail_z), 0.024, 8, caps=False), "wood", TEAK_LIGHT, smooth=True)

    def sag(x, y):
        return 0.405 - 0.03 * (1 - (x / lx) ** 2) * (1 - (y / ly) ** 2)

    tones = ((0.4, 0.31, 0.19), (0.35, 0.27, 0.165))
    nx, ny = 33, 15
    for i in range(1, nx):  # strands running head to foot (along Y), laid under
        x = -lx + 2 * lx * i / nx
        path = [(x, y, sag(x, y) - 0.004) for y in linspace(-ly, ly, 4)]
        k.add(sweep(path, rect(0.008, 0.02), caps=False), "rope", tones[i % 2])
    for j in range(1, ny):  # strands running side to side (along X), laid over
        y = -ly + 2 * ly * j / ny
        path = [(x, y, sag(x, y) + 0.004) for x in linspace(-lx, lx, 7)]
        k.add(sweep(path, rect(0.008, 0.02), caps=False), "rope", tones[(j + 1) % 2])


def bench(k):
    """The dhaba's long bench: a thick plank seat on splayed legs (1.5 × 0.32 × 0.45 m)."""
    h, t = 0.45, 0.045
    k.add(box((1.5, 0.32, t), (0.0, 0.0, h - t / 2)), "wood", WORN)
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg = beam((sx * 0.66, sy * 0.12, 0.0), (sx * 0.62, sy * 0.09, h - t), 0.05, 0.05)
            k.add(clamp_z(leg, 0.0, h - t), "wood", WORN_DARK)
        k.add(beam((sx * 0.645, -0.105, 0.14), (sx * 0.645, 0.105, 0.14), 0.035, 0.03), "wood", WORN_DARK)
    k.add(beam((-0.645, 0.0, 0.16), (0.645, 0.0, 0.16), 0.04, 0.03), "wood", WORN_DARK)
    for sy in (-1, 1):
        k.add(box((1.2, 0.02, 0.06), (0.0, sy * 0.1, h - t - 0.03)), "wood", WORN_DARK)


def table(k):
    """The dhaba table: a four-plank top on an apron and square legs (1.2 × 0.7 × 0.75 m)."""
    h, t, gap = 0.75, 0.03, 0.006
    pw = (0.7 - 3 * gap) / 4
    planks = (WORN, (0.22, 0.155, 0.1), (0.25, 0.18, 0.115), WORN_DARK)
    for i in range(4):
        y = -0.35 + pw / 2 + i * (pw + gap)
        k.add(box((1.2, pw, t), (0.0, y, h - t / 2)), "wood", planks[i])
    lx, ly = 0.53, 0.28
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(box((0.055, 0.055, h - t), (sx * lx, sy * ly, (h - t) / 2)), "wood", WORN_DARK)
    for s in (-1, 1):
        k.add(box((2 * lx, 0.022, 0.09), (0.0, s * ly, h - t - 0.045)), "wood", WORN_DARK)
        k.add(box((0.022, 2 * ly, 0.09), (s * lx, 0.0, h - t - 0.045)), "wood", WORN_DARK)
        k.add(box((0.03, 2 * ly, 0.035), (s * lx, 0.0, 0.12)), "wood", WORN_DARK)
    k.add(box((2 * lx, 0.03, 0.035), (0.0, 0.0, 0.12)), "wood", WORN_DARK)


def stool(k):
    """A square wooden stool with splayed legs and stretchers (0.32 × 0.32 × 0.45 m)."""
    h, t = 0.45, 0.035
    k.add(box((0.32, 0.32, t), (0.0, 0.0, h - t / 2)), "wood", WORN)
    for sx in (-1, 1):
        for sy in (-1, 1):
            leg = beam((sx * 0.145, sy * 0.145, 0.0), (sx * 0.115, sy * 0.115, h - t), 0.04, 0.04)
            k.add(clamp_z(leg, 0.0, h - t), "wood", WORN_DARK)
    z = 0.15
    c = 0.145 - 0.03 * z / (h - t)
    for s in (-1, 1):
        k.add(box((2 * c, 0.025, 0.025), (0.0, s * c, z)), "wood", WORN_DARK)
        k.add(box((0.025, 2 * c, 0.025), (s * c, 0.0, z + 0.03)), "wood", WORN_DARK)


def shelf(k):
    """An open shop rack for a wall: side boards, a planked back, five shelves (1.2 × 0.35 × 1.8 m)."""
    w, d, h = 1.2, 0.35, 1.8
    side, top = 0.025, 0.025
    inner = w - 2 * side
    for s in (-1, 1):
        k.add(box((side, d, h - top), (s * (w - side) / 2, 0.0, (h - top) / 2)), "wood", TEAK)
    k.add(box((w + 0.03, d + 0.02, top), (0.0, -0.01, h - top / 2)), "wood", TEAK)
    gap = 0.005
    pw = (inner - 4 * gap) / 5
    backs = (TEAK_LIGHT, (0.17, 0.1, 0.055))
    for i in range(5):
        x = -inner / 2 + pw / 2 + i * (pw + gap)
        k.add(box((pw, 0.012, h - top), (x, d / 2 - 0.006, (h - top) / 2)), "wood", backs[i % 2])
    for z in (0.09, 0.5, 0.91, 1.32, 1.72):
        k.add(box((inner, d - 0.012, 0.022), (0.0, -0.006, z)), "wood", TEAK_LIGHT)
    k.add(box((inner, 0.02, 0.08), (0.0, -d / 2 + 0.012, 0.04)), "wood", TEAK)


def tea_counter(k):
    """The tea stall's counter: blue-painted plank front, tin-sheet top, an open back with a shelf
    for the vendor (1.4 × 0.6 × 0.9 m; the customer's side faces front)."""
    w, d, h = 1.4, 0.6, 0.9
    blue = ((0.06, 0.12, 0.17), (0.075, 0.135, 0.18))
    k.add(box((w + 0.06, d + 0.06, 0.035), (0.0, 0.0, h - 0.004 - 0.0175)), "wood", TEAK)
    k.add(box((w + 0.02, d + 0.02, 0.004), (0.0, 0.0, h - 0.002)), "metal", (0.4, 0.4, 0.38))
    k.add(box((w - 0.06, d - 0.08, 0.08), (0.0, 0.01, 0.04)), "wood", DARK)
    gap = 0.006
    pw = (w - 6 * gap) / 7
    for i in range(7):
        x = -w / 2 + pw / 2 + i * (pw + gap)
        k.add(box((pw, 0.02, 0.84), (x, -d / 2 + 0.01, 0.44)), "wood", blue[i % 2])
    for s in (-1, 1):
        k.add(box((0.02, d - 0.02, h - 0.04), (s * (w / 2 - 0.01), 0.0, (h - 0.04) / 2)), "wood", blue[0])
        k.add(box((0.04, 0.04, h - 0.04), (s * (w / 2 - 0.04), d / 2 - 0.03, (h - 0.04) / 2)), "wood", TEAK)
    k.add(box((w - 0.04, d - 0.04, 0.02), (0.0, 0.0, 0.09)), "wood", TEAK)
    k.add(box((w - 0.04, d - 0.1, 0.02), (0.0, 0.03, 0.47)), "wood", TEAK_LIGHT)
    k.add(box((w - 0.04, 0.03, 0.06), (0.0, d / 2 - 0.03, h - 0.07)), "wood", TEAK)


def almirah(k):
    """The steel wardrobe (a hide spot, GDD §7): two doors, a bar handle with a lock plate, hinges,
    on a dark plinth (0.9 × 0.5 × 1.8 m)."""
    w, d, h = 0.9, 0.5, 1.8
    body, panel = (0.19, 0.23, 0.21), (0.215, 0.255, 0.235)
    front = -d / 2
    k.add(box((w - 0.04, d - 0.04, 0.06), (0.0, 0.0, 0.03)), "paint", DARK)
    k.add(box((w, d, h - 0.085), (0.0, 0.0, 0.06 + (h - 0.085) / 2)), "paint", body)
    k.add(box((w + 0.02, d + 0.02, 0.025), (0.0, 0.0, h - 0.0125)), "paint", body)
    door_w, door_h, door_z = 0.443, 1.6, 0.9
    for s in (-1, 1):
        x = s * (0.0025 + door_w / 2)
        k.add(box((door_w, 0.008, door_h), (x, front - 0.004, door_z)), "paint", body)
        # Pressed panels, upper and lower.
        k.add(box((0.33, 0.006, 0.72), (x, front - 0.011, 1.27)), "paint", panel)
        k.add(box((0.33, 0.006, 0.56), (x, front - 0.011, 0.5)), "paint", panel)
        for z in (0.25, 0.9, 1.55):
            k.add(rod((s * (w / 2 - 0.002), front - 0.008, z - 0.03), (s * (w / 2 - 0.002), front - 0.008, z + 0.03), 0.008), "metal", STEEL, smooth=True)
    k.add(box((0.005, 0.004, door_h), (0.0, front - 0.002, door_z)), "paint", DARK)
    hx, hy = 0.05, front - 0.008
    for z in (0.93, 1.13):
        k.add(box((0.012, 0.026, 0.012), (hx, hy - 0.013, z)), "metal", STEEL)
    k.add(rod((hx, hy - 0.026, 0.91), (hx, hy - 0.026, 1.15), 0.009, 8), "metal", STEEL, smooth=True)
    k.add(box((0.045, 0.004, 0.08), (hx, hy - 0.002, 0.82)), "metal", STEEL)
    k.add(box((0.006, 0.002, 0.018), (hx, hy - 0.0045, 0.82)), "paint", DARK)


def tin_trunk(k):
    """A painted tin trunk (peti): a lidded box with straps, brass corners, a hasp and padlock, and
    fold-down end handles (0.75 × 0.45 × 0.4 m)."""
    w, d, h, hb = 0.75, 0.45, 0.4, 0.29
    green, strap = (0.03, 0.08, 0.06), (0.018, 0.045, 0.034)
    k.add(box((w, d, hb), (0.0, 0.0, hb / 2)), "paint", green)
    k.add(box((w + 0.01, d + 0.01, h - hb), (0.0, 0.0, hb + (h - hb) / 2), top_scale=(0.99, 0.97)), "paint", green)
    for x in (-0.2, 0.2):
        k.add(box((0.035, d + 0.02, h + 0.003), (x, 0.0, (h + 0.003) / 2)), "paint", strap)
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(box((0.048, 0.048, 0.05), (sx * (w / 2 - 0.02), sy * (d / 2 - 0.02), 0.025)), "metal", BRASS)
            k.add(box((0.05, 0.05, 0.052), (sx * (w / 2 - 0.018), sy * (d / 2 - 0.018), h - 0.024)), "metal", BRASS)
    front = -d / 2
    k.add(box((0.05, 0.008, 0.11), (0.0, front - 0.009, hb + 0.01)), "metal", BRASS)
    k.add(box((0.04, 0.016, 0.045), (0.0, front - 0.021, hb - 0.035)), "metal", BRASS)
    shackle = [(0.013 * math.cos(a), front - 0.021, hb - 0.0125 + 0.013 * math.sin(a)) for a in linspace(0.0, math.pi, 6)]
    k.add(sweep(shackle, circle(0.003, 4), caps=False), "metal", STEEL)
    for s in (-1, 1):
        xf = s * w / 2
        staple = [(xf, -0.07, 0.25), (xf + s * 0.025, -0.06, 0.25), (xf + s * 0.025, 0.06, 0.25), (xf, 0.07, 0.25)]
        k.add(sweep(staple, circle(0.006, 6)), "metal", BRASS, smooth=True)
        for y in (-0.07, 0.07):
            k.add(box((0.006, 0.03, 0.03), (xf + s * 0.003, y, 0.25)), "metal", BRASS)


# --- Household -------------------------------------------------------------------------------------


def phone(k):
    """A black desk telephone: a sloped front with the dial (cream finger wheel, ten holes, a label
    and the finger stop), the handset on its cradle, a coiled cord (0.25 × 0.28 × 0.14 m)."""
    black, cream, label = (0.012, 0.012, 0.013), (0.6, 0.56, 0.46), (0.75, 0.74, 0.7)
    k.add(box((0.215, 0.235, 0.01), (0.0, 0.0, 0.005)), "plastic", black)
    k.add(box((0.21, 0.23, 0.07), (0.0, 0.0, 0.045), top_scale=(0.82, 0.55), top_shift=(0.0, 0.045)), "plastic", black)
    # The front face runs from (y −0.115, z 0.01) up to (y −0.018, z 0.08): the dial sits on it.
    dial = at(0.0, -0.0665, 0.045, rx=math.atan2(0.07, 0.097))
    k.add(lathe([(0.014, 0.0), (0.042, 0.0), (0.042, 0.006), (0.014, 0.006)], 14, closed=True), "plastic", cream, smooth=True, matrix=dial)
    k.add(lathe([(0.0, 0.0), (0.0135, 0.0), (0.0135, 0.008), (0.0, 0.008)], 12), "plastic", label, smooth=True, matrix=dial)
    for i in range(10):  # finger holes from 1 (by the stop) round to 0
        a = math.radians(20 + 30 * i)
        k.add(disc(0.0068, 6, 0.0062), "plastic", black, matrix=dial @ at(0.03 * math.cos(a), 0.03 * math.sin(a)))
    stop = math.radians(-45)
    k.add(box((0.012, 0.004, 0.006), (0.0, 0.0, 0.0)), "metal", STEEL, matrix=dial @ at(0.045 * math.cos(stop), 0.045 * math.sin(stop), 0.006, rz=stop))
    # Cradle prongs, the handset's ear and mouth cups on them, and its handle.
    y0 = 0.045
    for s in (-1, 1):
        k.add(box((0.03, 0.035, 0.022), (s * 0.065, y0, 0.091), top_scale=(0.7, 0.8)), "plastic", black)
        cup = [(0.0, 0.1), (0.027, 0.1), (0.031, 0.109), (0.024, 0.122), (0.0, 0.124)]
        k.add(lathe(cup, 8), "plastic", black, smooth=True, matrix=at(s * 0.078, y0))
    handle = [(-0.085, y0, 0.115), (-0.04, y0, 0.13), (0.04, y0, 0.13), (0.085, y0, 0.115)]
    k.add(sweep(handle, rect(0.02, 0.03)), "plastic", black)
    cord = coil([(0.1, 0.06, 0.106), (0.13, 0.085, 0.07), (0.135, 0.12, 0.025), (0.1, 0.15, 0.008), (0.05, 0.145, 0.008), (0.03, 0.118, 0.03)], 8, 8, 0.0045)
    k.add(sweep(cord, circle(0.0016, 3), caps=False), "plastic", black)


def radio(k):
    """A two-band transistor in a leather case: speaker grille, the tuning scale (`dial`) with its
    needle, two knobs, a carry strap and a folded telescopic antenna (0.26 × 0.1 × 0.22 m)."""
    w, d, h = 0.26, 0.08, 0.16
    leather, knob = (0.1, 0.05, 0.022), (0.02, 0.02, 0.02)
    front = -d / 2
    k.add(box((w, d, h), (0.0, 0.0, h / 2)), "plastic", leather)
    k.add(box((0.15, 0.004, 0.1), (-0.045, front - 0.002, 0.065)), "metal", (0.22, 0.21, 0.19))
    for z in linspace(0.025, 0.105, 7):
        k.add(box((0.14, 0.004, 0.005), (-0.045, front - 0.005, z)), "metal", STEEL)
    k.add(box((0.228, 0.003, 0.038), (0.0, front - 0.0015, 0.135)), "metal", STEEL)
    k.add(box((0.22, 0.004, 0.03), (0.0, front - 0.003, 0.135)), "dial")
    k.add(box((0.002, 0.002, 0.026), (0.02, front - 0.006, 0.135)), "plastic", (0.5, 0.03, 0.02))
    for z in (0.085, 0.04):
        k.add(rod((0.085, front, z), (0.085, front - 0.016, z), 0.016, 12), "plastic", knob, smooth=True)
        k.add(rod((0.085, front - 0.016, z), (0.085, front - 0.018, z), 0.011, 8), "metal", STEEL, smooth=True)
    k.add(box((0.02, 0.012, 0.006), (0.08, -0.01, h + 0.003)), "metal", STEEL)
    strap = [(0.115 * math.cos(a), 0.0, h - 0.01 + 0.07 * math.sin(a)) for a in linspace(0.0, math.pi, 9)]
    k.add(sweep(strap, rect(0.022, 0.004), up=(0.0, -1.0, 0.0)), "plastic", leather)
    k.add(rod((-0.11, 0.025, h + 0.005), (0.11, 0.025, h + 0.005), 0.0035, 6), "metal", STEEL, smooth=True)
    k.add(rod((-0.118, 0.025, h + 0.005), (-0.104, 0.025, h + 0.005), 0.007, 6), "metal", STEEL, smooth=True)


def lantern(k):
    """A hurricane lantern: painted fount, glass globe (`glass`) round a flame (`flame`), wire
    guard, the two side air tubes, chimney cap and bail (0.19 × 0.15 × 0.3 m)."""
    red, tin, wire = (0.3, 0.045, 0.028), (0.4, 0.39, 0.36), (0.3, 0.29, 0.27)
    k.add(lathe([(0.0, 0.0), (0.068, 0.0), (0.077, 0.012), (0.077, 0.035), (0.055, 0.056), (0.0, 0.062)], 10), "paint", red, smooth=True)
    k.add(lathe([(0.03, 0.062), (0.047, 0.066), (0.042, 0.08)], 10, caps=False), "metal", tin, smooth=True)
    k.add(box((0.03, 0.012, 0.012), (0.0, 0.0, 0.085)), "metal", DARK)
    k.add(lathe([(0.0, 0.09), (0.006, 0.096), (0.0085, 0.106), (0.0055, 0.119), (0.0, 0.132)], 6), "flame", smooth=True)
    globe = [(0.04, 0.078), (0.054, 0.094), (0.064, 0.122), (0.062, 0.152), (0.05, 0.182), (0.036, 0.2)]
    k.add(lathe(globe, 10, caps=False), "glass", smooth=True)
    k.add(lathe([(0.032, 0.198), (0.06, 0.205), (0.058, 0.222), (0.036, 0.236), (0.03, 0.252), (0.0, 0.254)], 10), "paint", red, smooth=True)
    for s in (-1, 1):
        tube = [(s * 0.07, 0.0, 0.035), (s * 0.086, 0.0, 0.05), (s * 0.09, 0.0, 0.09), (s * 0.09, 0.0, 0.185), (s * 0.08, 0.0, 0.215), (s * 0.058, 0.0, 0.222)]
        k.add(sweep(tube, circle(0.0065, 5), caps=False), "paint", red, smooth=True)
    for i in range(4):
        a = math.radians(45 + 90 * i)
        c, sn = math.cos(a), math.sin(a)
        k.add(sweep([(0.05 * c, 0.05 * sn, 0.08), (0.072 * c, 0.072 * sn, 0.14), (0.05 * c, 0.05 * sn, 0.198)], circle(0.0022, 3), caps=False), "metal", wire)
    for z, r in ((0.115, 0.068), (0.165, 0.066)):
        ring = [(r * math.cos(a), r * math.sin(a), z) for a in linspace(0.0, 2 * math.pi, 11)[:-1]]
        k.add(sweep(ring, circle(0.0022, 3), closed=True), "metal", wire)
    k.add(sweep(arc((0.0, 0.0, 0.205), 0.09, 0.0, math.pi, 9), circle(0.0025, 4), caps=False), "metal", wire, smooth=True)
    k.add(rod((0.0, -0.045, 0.07), (0.0, -0.065, 0.07), 0.008, 8), "metal", tin, smooth=True)


def kettle(k):
    """The tea stall's aluminium kettle: sooted base, spout, lid with a knob, a top handle with a
    grip (0.2 × 0.31 × 0.25 m)."""
    alu, soot, grip = (0.6, 0.6, 0.58), (0.12, 0.11, 0.1), (0.03, 0.022, 0.016)
    k.add(lathe([(0.0, 0.0), (0.084, 0.0), (0.094, 0.01), (0.099, 0.04)], 12, caps=False), "metal", soot, smooth=True)
    k.add(lathe([(0.099, 0.04), (0.097, 0.08), (0.085, 0.115), (0.062, 0.135), (0.05, 0.14)], 12, caps=False), "metal", alu, smooth=True)
    k.add(lathe([(0.05, 0.14), (0.053, 0.146), (0.04, 0.156), (0.014, 0.16), (0.0, 0.16)], 12, caps=False), "metal", alu, smooth=True)
    k.add(lathe([(0.0, 0.159), (0.012, 0.159), (0.016, 0.172), (0.01, 0.18), (0.0, 0.181)], 8), "plastic", grip, smooth=True)
    spout = [(0.0, -0.09, 0.035), (0.0, -0.135, 0.06), (0.0, -0.17, 0.1), (0.0, -0.195, 0.14), (0.0, -0.205, 0.155)]
    taper = [(1.0, 1.0), (0.8, 0.8), (0.6, 0.6), (0.48, 0.48), (0.42, 0.42)]
    k.add(sweep(spout, circle(0.017, 8), caps=False, scales=taper), "metal", alu, smooth=True)
    bow = [(0.0, 0.065 * math.cos(a), 0.128 + 0.11 * math.sin(a)) for a in linspace(0.0, math.pi, 9)]
    k.add(sweep(bow, circle(0.005, 6), caps=False), "metal", alu, smooth=True)
    top = [(0.0, 0.065 * math.cos(a), 0.128 + 0.11 * math.sin(a)) for a in linspace(math.radians(60), math.radians(120), 4)]
    k.add(sweep(top, circle(0.009, 8)), "plastic", grip, smooth=True)
    for s in (-1, 1):
        k.add(box((0.012, 0.012, 0.018), (0.0, s * 0.063, 0.128)), "metal", alu)


def glass_tray(k):
    """A wire carrier of six small faceted tea glasses round a loop handle (0.22 × 0.15 × 0.23 m)."""
    wire = (0.38, 0.37, 0.35)
    glass = [(0.0, 0.006), (0.025, 0.006), (0.031, 0.09), (0.0285, 0.09), (0.0235, 0.012), (0.0, 0.012)]
    for x in (-0.07, 0.0, 0.07):
        for y in (-0.037, 0.037):
            k.add(lathe(glass, 8), "glass", matrix=at(x, y))
    # Triangular wire: its lowest edge is r/2 below the path, so the floor wires sit at r/2.
    w, floor = circle(0.0028, 3), 0.0014
    for z in (floor, 0.05):
        frame = [(-0.108, -0.072, z), (0.108, -0.072, z), (0.108, 0.072, z), (-0.108, 0.072, z)]
        k.add(sweep(frame, w, closed=True), "metal", wire)
    for y in (-0.037, 0.037):
        k.add(sweep([(-0.108, y, floor), (0.108, y, floor)], w, caps=False), "metal", wire)
    for x in (-0.07, 0.0, 0.07):
        k.add(sweep([(x, -0.072, floor), (x, 0.072, floor)], w, caps=False), "metal", wire)
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(sweep([(sx * 0.108, sy * 0.072, floor), (sx * 0.108, sy * 0.072, 0.05)], w, caps=False), "metal", wire)
    k.add(sweep([(-0.108, 0.0, 0.05), (0.108, 0.0, 0.05)], w, caps=False), "metal", wire)
    k.add(sweep([(0.0, 0.0, floor), (0.0, 0.0, 0.17)], circle(0.0035, 4), caps=False), "metal", wire)
    loop = arc((0.0, 0.0, 0.198), 0.028, -math.pi / 2, 1.5 * math.pi, 11)[:-1]
    k.add(sweep(loop, circle(0.0035, 4), closed=True), "metal", wire, smooth=True)


def stove(k):
    """A brass kerosene pressure stove: the tank on three bent legs that carry the pot rests, the
    burner on its riser, the pump knob and filler cap (0.2 × 0.2 × 0.22 m)."""
    black = (0.04, 0.035, 0.03)
    tank = [(0.0, 0.03), (0.06, 0.03), (0.088, 0.042), (0.097, 0.065), (0.09, 0.088), (0.062, 0.103), (0.018, 0.108), (0.0, 0.108)]
    k.add(lathe(tank, 12), "metal", BRASS, smooth=True)
    leg = [(0.104, 0.0, 0.0), (0.1, 0.0, 0.05), (0.099, 0.0, 0.075), (0.092, 0.0, 0.12), (0.088, 0.0, 0.2), (0.088, 0.0, 0.215), (0.05, 0.0, 0.215)]
    for i in range(3):
        strip = clamp_z(sweep(leg, rect(0.016, 0.003), up=(0.0, 1.0, 0.0)), 0.0, 1.0)
        k.add(strip, "metal", black, matrix=at(rz=math.radians(90 + 120 * i)))
    k.add(rod((0.0, 0.0, 0.105), (0.0, 0.0, 0.165), 0.008, 6, caps=False), "metal", BRASS, smooth=True)
    k.add(lathe([(0.008, 0.16), (0.03, 0.168), (0.037, 0.182), (0.034, 0.195), (0.0, 0.195)], 10, caps=False), "metal", black, smooth=True)
    k.add(lathe([(0.0, 0.198), (0.038, 0.198), (0.038, 0.203), (0.0, 0.203)], 10), "metal", black, smooth=True)
    k.add(rod((0.055, 0.025, 0.1), (0.055, 0.025, 0.13), 0.007, 6, caps=False), "metal", BRASS, smooth=True)
    k.add(lathe([(0.0, 0.128), (0.013, 0.128), (0.013, 0.136), (0.0, 0.138)], 8), "plastic", black, smooth=True, matrix=at(0.055, 0.025))
    k.add(lathe([(0.0, 0.1), (0.013, 0.1), (0.013, 0.114), (0.009, 0.118), (0.0, 0.118)], 8), "metal", BRASS, smooth=True, matrix=at(-0.05, 0.03))


def gas_cylinder(k):
    """A red 14.2 kg domestic LPG cylinder: foot ring, domed body, the guard collar with three
    handle holes, and the valve (0.32 dia × 0.67 m)."""
    red, dirty, brass = (0.42, 0.03, 0.022), (0.24, 0.03, 0.02), (0.5, 0.38, 0.16)
    k.add(lathe([(0.125, 0.0), (0.135, 0.0), (0.135, 0.06), (0.125, 0.06)], 16, closed=True), "paint", dirty, smooth=True)
    body = [(0.0, 0.035), (0.085, 0.04), (0.13, 0.062), (0.152, 0.095), (0.157, 0.125), (0.157, 0.47), (0.152, 0.5), (0.13, 0.535), (0.085, 0.557), (0.04, 0.566), (0.0, 0.568)]
    k.add(lathe(body, 16), "paint", red, smooth=True)

    def band(z0, z1):
        return [(0.092, z0), (0.1, z0), (0.1, z1), (0.092, z1)]

    k.add(lathe(band(0.54, 0.59), 16, closed=True), "paint", red, smooth=True)
    for i in range(3):
        a = math.radians(120 * i)
        k.add(lathe(band(0.59, 0.635), 4, closed=True, span=(a - math.radians(40), a + math.radians(40))), "paint", red, smooth=True)
    k.add(lathe(band(0.635, 0.665), 16, closed=True), "paint", red, smooth=True)
    k.add(rod((0.0, 0.0, 0.56), (0.0, 0.0, 0.61), 0.016, 8), "metal", brass, smooth=True)
    k.add(lathe([(0.0, 0.61), (0.021, 0.61), (0.021, 0.628), (0.012, 0.632), (0.0, 0.632)], 8), "metal", STEEL, smooth=True)


# --- Street ----------------------------------------------------------------------------------------


def bicycle(k):
    """A black roadster: diamond frame, swept-back bar with a bell, sprung saddle, rod brakes,
    mudguards, a chain guard, the rear carrier and the rear stand it stands on; 28-inch wheels
    (1.75 m long, 0.6 m wide at the bar)."""
    black, rubber, leather = (0.012, 0.012, 0.013), (0.025, 0.025, 0.025), (0.06, 0.03, 0.015)
    chrome, chain = STEEL, (0.08, 0.075, 0.07)
    zc, yf, yr = 0.355, -0.515, 0.515
    for y in (yf, yr):
        tyre = [(0.0, y + 0.337 * math.cos(a), zc + 0.337 * math.sin(a)) for a in linspace(0.0, 2 * math.pi, 19)[:-1]]
        k.add(sweep(tyre, circle(0.018, 6), closed=True), "paint", rubber, smooth=True)
        rim = [(0.0, y + 0.318 * math.cos(a), zc + 0.318 * math.sin(a)) for a in linspace(0.0, 2 * math.pi, 19)[:-1]]
        k.add(sweep(rim, circle(0.008, 4), closed=True), "metal", chrome, smooth=True)
        for i in range(16):
            a = 2 * math.pi * i / 16
            hub = (0.03 if i % 2 else -0.03, y + 0.025 * math.cos(a), zc + 0.025 * math.sin(a))
            k.add(rod(hub, (0.0, y + 0.31 * math.cos(a + 0.2), zc + 0.31 * math.sin(a + 0.2)), 0.0012, 3, caps=False), "metal", chrome)
        k.add(rod((-0.05, y, zc), (0.05, y, zc), 0.02, 8), "metal", chrome, smooth=True)
    # The diamond frame and the fork.
    bb, ht_bot, ht_top = (0.0, 0.04, 0.285), (0.0, -0.345, 0.72), (0.0, -0.295, 0.86)
    tube = circle(0.016, 6)
    k.add(rod(ht_bot, ht_top, 0.018, 8), "paint", black, smooth=True)
    k.add(sweep([(0.0, 0.27, 0.83), (0.0, -0.3, 0.835)], tube, caps=False), "paint", black, smooth=True)
    k.add(sweep([(0.0, -0.335, 0.75), bb], tube, caps=False), "paint", black, smooth=True)
    k.add(sweep([bb, (0.0, 0.275, 0.855)], tube, caps=False), "paint", black, smooth=True)
    k.add(rod((-0.04, 0.04, 0.285), (0.04, 0.04, 0.285), 0.02, 8), "paint", black, smooth=True)
    k.add(box((0.09, 0.03, 0.025), (0.0, -0.345, 0.715)), "paint", black)
    for s in (-1, 1):
        k.add(rod((s * 0.02, 0.27, 0.82), (s * 0.05, yr, zc), 0.009, 6, caps=False), "paint", black, smooth=True)
        k.add(rod((s * 0.025, 0.04, 0.285), (s * 0.05, yr, zc), 0.01, 6, caps=False), "paint", black, smooth=True)
        blade = [(s * 0.03, -0.345, 0.72), (s * 0.045, -0.42, 0.53), (s * 0.05, -0.48, 0.42), (s * 0.05, yf, zc)]
        k.add(sweep(blade, circle(0.011, 6), caps=False), "paint", black, smooth=True)
    # Stem, swept-back bar with grips and a bell; seat post and the sprung saddle.
    k.add(rod(ht_top, (0.0, -0.285, 0.975), 0.012, 6), "metal", chrome, smooth=True)
    k.add(rod((0.0, -0.285, 0.975), (0.0, -0.31, 0.975), 0.012, 6), "metal", chrome, smooth=True)
    bar = [(-0.29, -0.17, 0.98), (-0.25, -0.24, 0.985), (-0.14, -0.3, 0.98), (0.0, -0.31, 0.975), (0.14, -0.3, 0.98), (0.25, -0.24, 0.985), (0.29, -0.17, 0.98)]
    k.add(sweep(bar, circle(0.011, 6)), "metal", chrome, smooth=True)
    for s in (-1, 1):
        k.add(rod((s * 0.25, -0.24, 0.985), (s * 0.295, -0.165, 0.98), 0.015, 8), "paint", rubber, smooth=True)
    k.add(lathe([(0.0, 0.0), (0.026, 0.0), (0.024, 0.012), (0.012, 0.02), (0.0, 0.022)], 8), "metal", chrome, smooth=True, matrix=at(-0.18, -0.3, 0.99))
    k.add(rod((0.0, 0.275, 0.84), (0.0, 0.305, 0.93), 0.012, 6), "metal", chrome, smooth=True)
    saddle = [(0.0, 0.4, 0.955), (0.0, 0.33, 0.962), (0.0, 0.24, 0.957), (0.0, 0.17, 0.95)]
    k.add(sweep(saddle, ellipse(0.025, 0.1, 8), scales=[(1.0, 1.0), (1.0, 0.85), (0.8, 0.35), (0.6, 0.22)]), "paint", leather, smooth=True)
    for s in (-1, 1):
        k.add(rod((s * 0.06, 0.37, 0.895), (s * 0.06, 0.37, 0.94), 0.011, 6), "metal", chrome, smooth=True)
    k.add(rod((-0.06, 0.37, 0.9), (0.06, 0.37, 0.9), 0.004, 4), "metal", chrome)
    k.add(rod((0.0, 0.305, 0.93), (0.0, 0.37, 0.9), 0.006, 4), "metal", chrome)
    # Rod brakes: down beside the head tube to the front, under the top tube to the rear.
    k.add(rod((0.03, -0.3, 0.96), (0.03, -0.37, 0.7), 0.003, 3, caps=False), "metal", chrome)
    k.add(sweep([(-0.03, -0.3, 0.96), (-0.025, -0.27, 0.8), (-0.02, 0.25, 0.79), (-0.03, 0.47, 0.72)], circle(0.003, 3), caps=False), "metal", chrome)
    # Rear carrier on its struts.
    rack = 0.79
    k.add(sweep([(-0.075, 0.3, rack), (0.075, 0.3, rack), (0.075, 0.74, rack), (-0.075, 0.74, rack)], circle(0.005, 4), closed=True), "paint", black)
    for s in (-1, 1):
        k.add(rod((s * 0.025, 0.3, rack), (s * 0.025, 0.74, rack), 0.004, 4, caps=False), "paint", black)
        k.add(rod((s * 0.055, yr, zc), (s * 0.075, 0.72, rack), 0.005, 4, caps=False), "paint", black)
        k.add(rod((s * 0.075, 0.3, rack), (s * 0.022, 0.2865, rack), 0.005, 4, caps=False), "paint", black)
    # Mudguards: flat strips round the tyres.
    strip = rect(0.05, 0.003)
    k.add(sweep(arc((0.0, yr, zc), 0.375, math.radians(15), math.radians(115), 9, "yz"), strip, up=(1.0, 0.0, 0.0)), "paint", black)
    k.add(sweep(arc((0.0, yf, zc), 0.375, math.radians(55), math.radians(160), 9, "yz"), strip, up=(1.0, 0.0, 0.0)), "paint", black)
    # Drive: chainring, sprocket, chain runs under a chain guard; cranks and pedals.
    k.add(lathe([(0.0, 0.0), (0.1, 0.0), (0.1, 0.004), (0.0, 0.004)], 16), "metal", chrome, smooth=True, matrix=at(0.061, 0.04, 0.285, ry=math.pi / 2))
    k.add(lathe([(0.0, 0.0), (0.035, 0.0), (0.035, 0.004), (0.0, 0.004)], 10), "metal", chain, smooth=True, matrix=at(0.058, yr, zc, ry=math.pi / 2))
    k.add(rod((0.063, 0.04, 0.385), (0.06, yr, 0.39), 0.004, 3, caps=False), "metal", chain)
    k.add(rod((0.063, 0.04, 0.185), (0.06, yr, 0.32), 0.004, 3, caps=False), "metal", chain)
    k.add(sweep([(0.085, -0.03, 0.37), (0.085, 0.47, 0.385)], rect(0.003, 0.09), scales=[(1.0, 1.0), (1.0, 0.55)], up=(1.0, 0.0, 0.0)), "paint", black)
    for s, end in ((1, (0.075, -0.107, 0.2)), (-1, (-0.075, 0.187, 0.37))):
        k.add(rod((s * 0.075, 0.04, 0.285), end, 0.009, 6), "metal", chrome, smooth=True)
        k.add(box((0.09, 0.035, 0.022), (s * 0.125, end[1], end[2])), "paint", rubber)
    # The rear stand, down on the ground.
    for s in (-1, 1):
        k.add(clamp_z(rod((s * 0.06, yr, zc), (s * 0.085, 0.64, 0.007), 0.007, 6), 0.0, 1.0), "metal", chrome, smooth=True)
    k.add(rod((-0.085, 0.64, 0.007), (0.085, 0.64, 0.007), 0.007, 6), "metal", chrome, smooth=True)


def sack(length, width, thick, bend=0.0, cuts=5):
    """A filled jute sack lying down: a pillow with sewn, flattened ends, rounded sides and a
    flat bottom on z = 0; `bend` sags its middle (a sack lying across two others)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    for v in bm.verts:
        s, u, w = v.co.x, v.co.y, v.co.z
        # The square cross-section rounded to a disc, then squashed: settled on the ground.
        sr = s * math.sqrt(max(0.0, 1 - w * w / 2))
        wr = w * math.sqrt(max(0.0, 1 - s * s / 2))
        end = abs(u) ** 3
        g = max(0.15, (1 - end) ** 0.6)
        half = thick / 2 * g
        z = wr * half * (0.7 if wr < 0 else 1.0) + 0.7 * half - bend * (1 - u * u)
        v.co = Vector((sr * width / 2 * (1 + 0.12 * end), u * length / 2, z))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def sacks(k):
    """Three filled jute sacks: two side by side, one across them (1.1 × 0.9 × 0.4 m)."""
    tones = ((0.36, 0.26, 0.13), (0.32, 0.235, 0.12), (0.39, 0.29, 0.155))
    k.add(sack(0.85, 0.5, 0.32), "jute", tones[0], smooth=True, matrix=at(-0.255, 0.0, 0.0, rz=math.radians(3)))
    k.add(sack(0.85, 0.5, 0.32), "jute", tones[1], smooth=True, matrix=at(0.255, 0.02, 0.0, rz=math.radians(-4)))
    k.add(sack(0.85, 0.48, 0.3, bend=0.05), "jute", tones[2], smooth=True, matrix=at(0.0, 0.0, 0.2, rz=math.radians(95)))


def hand_pump(k):
    """A village hand-pump on its concrete apron: pedestal and water chamber, the head with the
    lever handle pointing back and the spout to the front (0.9 × 0.9 apron, 1.2 m tall)."""
    blue, dark, concrete = (0.06, 0.11, 0.17), (0.03, 0.04, 0.05), (0.3, 0.29, 0.27)
    k.add(box((0.9, 0.9, 0.08), (0.0, 0.0, 0.04), top_scale=(0.97, 0.97)), "concrete", concrete)
    column = [(0.0, 0.08), (0.105, 0.08), (0.105, 0.096), (0.056, 0.1), (0.056, 0.6), (0.09, 0.605), (0.09, 0.625), (0.075, 0.63), (0.075, 0.9), (0.09, 0.905), (0.09, 0.925), (0.0, 0.925)]
    k.add(lathe(column, 12), "paint", blue, smooth=True)
    k.add(box((0.17, 0.26, 0.13), (0.0, 0.02, 0.99), top_scale=(0.9, 0.92)), "paint", blue)
    k.add(box((0.19, 0.28, 0.012), (0.0, 0.02, 1.061)), "paint", blue)
    k.add(rod((-0.1, 0.07, 1.0), (0.1, 0.07, 1.0), 0.02, 8), "paint", dark, smooth=True)
    lever = [(0.0, 0.0, 1.0), (0.0, 0.15, 1.02), (0.0, 0.5, 1.08), (0.0, 0.85, 1.14), (0.0, 0.95, 1.155)]
    k.add(sweep(lever, rect(0.05, 0.035)), "paint", blue)
    k.add(rod((-0.07, 0.93, 1.155), (0.07, 0.93, 1.155), 0.018, 8), "paint", dark, smooth=True)
    spout = [(0.0, -0.06, 0.72), (0.0, -0.16, 0.72), (0.0, -0.23, 0.69), (0.0, -0.25, 0.64)]
    k.add(sweep(spout, circle(0.024, 10), caps=False), "paint", blue, smooth=True)


def transformer(k):
    """The bazaar's distribution transformer on a double-pole (H-frame) structure, as hill towns
    had them (P10.6, GDD §4 Night 1): two tapered concrete poles on concrete muffs, channel-iron
    platform at 3.3 m carrying a finned, painted tank with a conservator, three brown porcelain HT
    bushings fed from the line insulators through drop-out fuses, LT bushings on its side, a cable
    down the right pole into the LT fuse box at chest height (its door to the front), and coils of
    barbed wire round both poles against climbers (3.4 × 0.9 × 8.4 m; poles at x = ±1.3)."""
    concrete, muff = (0.3, 0.295, 0.28), (0.24, 0.235, 0.22)
    iron, rust = (0.1, 0.07, 0.05), (0.16, 0.085, 0.045)
    tank, box_grey = (0.11, 0.15, 0.13), (0.2, 0.22, 0.215)
    porcelain, white = (0.2, 0.075, 0.03), (0.55, 0.55, 0.52)
    cable, wire = (0.018, 0.018, 0.018), (0.33, 0.32, 0.3)
    px, h = 1.3, 8.4
    # Poles and their muffs.
    for s in (-1, 1):
        k.add(box((0.2, 0.17, h), (s * px, 0.0, h / 2), top_scale=(0.55, 0.6)), "concrete", concrete)
        k.add(box((0.42, 0.38, 0.3), (s * px, 0.0, 0.15), top_scale=(0.85, 0.85)), "concrete", muff)

    def pole_y(z):
        """The poles' half-depth at height z (they taper)."""
        return 0.085 * (1 - 0.4 * z / h)

    # The platform: channels either side of the poles, cross members under the tank.
    zp = 3.3
    for sy in (-1, 1):
        y = sy * (pole_y(zp) + 0.04)
        k.add(box((3.0, 0.07, 0.1), (0.0, y, zp)), "metal", iron)
    for x in (-0.42, 0.42):
        k.add(box((0.08, 0.5, 0.06), (x, 0.0, zp + 0.08)), "metal", rust)
    # The tank, its cover, radiator fins front and back, the conservator.
    z0, z1 = zp + 0.11, zp + 1.15
    k.add(box((0.92, 0.56, z1 - z0), (0.0, 0.0, (z0 + z1) / 2)), "paint", tank)
    k.add(box((0.98, 0.62, 0.05), (0.0, 0.0, z1 + 0.025)), "paint", tank)
    for sy in (-1, 1):
        for x in linspace(-0.38, 0.38, 9):
            k.add(box((0.014, 0.15, 0.78), (x, sy * 0.355, (z0 + z1) / 2 - 0.02)), "paint", tank)
    zc = z1 + 0.26
    k.add(rod((-0.4, 0.17, zc), (0.4, 0.17, zc), 0.12, 10), "paint", tank, smooth=True)
    for x in (-0.3, 0.3):
        k.add(box((0.04, 0.05, 0.16), (x, 0.17, z1 + 0.11)), "metal", iron)
    k.add(rod((0.4, 0.17, zc), (0.47, 0.17, zc), 0.03, 6), "metal", rust)
    # HT bushings on the cover, LT bushings on the right side.
    shed = [(0.0, 0.0), (0.045, 0.0), (0.045, 0.04), (0.07, 0.07), (0.042, 0.1), (0.07, 0.16), (0.04, 0.19), (0.065, 0.25), (0.035, 0.28), (0.03, 0.36), (0.0, 0.37)]
    bush_x = (-0.3, 0.0, 0.3)
    for x in bush_x:
        k.add(lathe(shed, 7), "plastic", porcelain, smooth=True, matrix=at(x, -0.13, z1 + 0.05))
    small = [(0.0, 0.0), (0.03, 0.0), (0.045, 0.04), (0.028, 0.07), (0.04, 0.1), (0.018, 0.13), (0.0, 0.135)]
    lt_z = (z0 + 0.62, z0 + 0.82)
    for z in lt_z:
        for y in (-0.12, 0.12):
            k.add(lathe(small, 6), "plastic", porcelain, smooth=True, matrix=at(0.46, y, z, ry=math.pi / 2))
    # The HT line on its crossarm, the drop-out fuses on a lower one, jumpers to the bushings.
    for z in (8.05, 6.5):
        k.add(box((3.3, 0.08, 0.09), (0.0, -pole_y(z) - 0.04, z)), "metal", iron)
    pin = [(0.0, 0.0), (0.03, 0.0), (0.065, 0.05), (0.04, 0.08), (0.075, 0.12), (0.035, 0.17), (0.0, 0.18)]
    line_x = (-0.75, 0.0, 0.75)
    yl = -pole_y(8.05) - 0.04
    for x in line_x:
        k.add(lathe(pin, 7), "plastic", white, smooth=True, matrix=at(x, yl, 8.095))
    yd = -pole_y(6.5) - 0.14
    for x, xb in zip(line_x, bush_x):
        k.add(lathe(small, 6), "plastic", white, smooth=True, matrix=at(x, yd + 0.06, 6.545))
        k.add(rod((x, yd, 6.9), (x + 0.06, yd - 0.04, 6.62), 0.024, 6), "plastic", (0.06, 0.05, 0.045))
        k.add(sweep(spline([(x, yl, 8.27), (x + 0.02, yd + 0.02, 7.6), (x, yd, 6.92)], 3), circle(0.006, 3), caps=False), "metal", wire)
        k.add(sweep(spline([(x + 0.06, yd - 0.04, 6.6), (x * 0.7 + xb * 0.3, -0.2, 5.6), (xb, -0.13, z1 + 0.42)], 4), circle(0.006, 3), caps=False), "metal", wire)
    # The LT cable down the right pole into the fuse box; cables out of its foot into the ground.
    fy = -pole_y(1.6) - 0.13
    k.add(sweep(spline([(0.52, 0.0, lt_z[0]), (0.85, -0.05, lt_z[0] - 0.2), (px - 0.13, -pole_y(3) - 0.03, 2.9), (px - 0.13, -pole_y(2.2) - 0.03, 2.2), (px - 0.1, fy, 1.98)], 4), circle(0.02, 6), caps=False), "plastic", cable, smooth=True)
    for dx in (-0.12, 0.0, 0.12):
        k.add(sweep(spline([(px + dx, fy, 1.24), (px + dx * 1.3, fy - 0.03, 0.7), (px + dx * 1.6, fy - 0.12, 0.08), (px + dx * 1.8, fy - 0.3, -0.02)], 3), circle(0.016, 5), caps=False), "plastic", cable, smooth=True)
    # The LT fuse box: a steel box on two bands, a rain hood, its door with a handle and hasp.
    k.add(box((0.56, 0.22, 0.7), (px, fy, 1.6)), "paint", box_grey)
    k.add(box((0.62, 0.3, 0.05), (px, fy - 0.02, 1.975), top_scale=(0.96, 0.75), top_shift=(0.0, 0.03)), "paint", box_grey)
    k.add(box((0.5, 0.012, 0.62), (px, fy - 0.116, 1.6)), "paint", (0.23, 0.25, 0.245))
    k.add(box((0.025, 0.03, 0.12), (px + 0.2, fy - 0.135, 1.6)), "metal", iron)
    k.add(box((0.05, 0.02, 0.03), (px - 0.21, fy - 0.13, 1.72)), "metal", rust)
    for z in (1.35, 1.85):
        k.add(box((0.24, 0.3, 0.04), (px, (fy + 0.11) / 2, z)), "metal", iron)
    # Barbed wire wound round the poles above reach.
    for s in (-1, 1):
        helix = coil([(s * px, 0.0, 2.45), (s * px, 0.0, 2.95)], 30, 7, 0.17)
        k.add(sweep(helix, circle(0.004, 3), caps=False), "metal", rust)


def radio_parts(k):
    """A radio repairer's bench clutter (P10.6, the bazaar's radio shop): a valve set's chassis out
    of its cabinet (valves, IF cans, the tuning gang, its speaker beside it), a soldering iron in its
    coil stand with a spool of solder, a multimeter with its leads, loose valves, two screwdrivers
    and a tin of screws (0.9 × 0.5 m, on a tabletop at z = 0)."""
    steel, alu = (0.3, 0.3, 0.29), (0.5, 0.5, 0.48)
    black, red = (0.015, 0.015, 0.015), (0.35, 0.02, 0.015)
    brown, paper = (0.12, 0.06, 0.025), (0.45, 0.38, 0.25)
    # The chassis: a steel tray on its side flanges, valves in a row, two IF cans, the gang.
    cx, cy = -0.12, 0.05
    k.add(box((0.4, 0.22, 0.05), (cx, cy, 0.025)), "metal", steel)
    valve = [(0.0, 0.0), (0.016, 0.0), (0.017, 0.02), (0.015, 0.075), (0.008, 0.088), (0.0, 0.092)]
    base = [(0.0, 0.0), (0.019, 0.0), (0.019, 0.016), (0.0, 0.016)]
    for i, x in enumerate((-0.15, -0.09, -0.03, 0.03)):
        k.add(lathe(base, 8), "plastic", black, smooth=True, matrix=at(cx + x, cy + 0.06, 0.05))
        k.add(lathe(valve, 8), "glass", smooth=True, matrix=at(cx + x, cy + 0.06, 0.066))
        k.add(disc(0.012, 6, 0.074), "metal", (0.25, 0.22, 0.18), matrix=at(cx + x, cy + 0.06, 0.066))
    for x in (0.1, 0.15):
        k.add(box((0.032, 0.032, 0.06), (cx + x, cy + 0.06, 0.08)), "metal", alu)
    k.add(box((0.08, 0.055, 0.05), (cx + 0.06, cy - 0.05, 0.075)), "metal", alu)
    for x in linspace(-0.15, -0.03, 5):
        k.add(box((0.02, 0.06, 0.02), (cx + x, cy - 0.05, 0.06)), "plastic", (0.06, 0.12, 0.25))
    # Its speaker, lying face up beside it.
    cone = [(0.0, 0.012), (0.02, 0.014), (0.075, 0.04), (0.085, 0.045), (0.085, 0.05), (0.0, 0.05)]
    k.add(lathe([(0.0, 0.0), (0.03, 0.0), (0.03, 0.014), (0.0, 0.014)], 8), "metal", steel, smooth=True, matrix=at(0.2, 0.12, 0.0))
    k.add(lathe(cone, 10), "paint", paper, smooth=True, matrix=at(0.2, 0.12, 0.0))
    # The soldering iron in its coil stand, the solder.
    sx, sy = 0.25, -0.12
    k.add(box((0.12, 0.09, 0.012), (sx, sy, 0.006)), "metal", steel)
    k.add(sweep(coil([(sx - 0.03, sy, 0.03), (sx + 0.05, sy, 0.075)], 10, 4, 0.016), circle(0.0025, 3), caps=False), "metal", steel)
    k.add(rod((sx - 0.035, sy, 0.012), (sx - 0.03, sy, 0.03), 0.004, 4), "metal", steel)
    k.add(rod((sx + 0.06, sy, 0.077), (sx + 0.17, sy - 0.01, 0.1), 0.011, 6), "plastic", brown, smooth=True)
    k.add(rod((sx - 0.07, sy, 0.025), (sx + 0.06, sy, 0.077), 0.0035, 4), "metal", (0.35, 0.28, 0.2))
    k.add(sweep(spline([(sx + 0.17, sy - 0.01, 0.1), (sx + 0.22, sy - 0.03, 0.07), (sx + 0.2, sy - 0.12, 0.005), (sx + 0.05, sy - 0.15, 0.005)], 3), circle(0.0035, 3), caps=False), "plastic", black)
    k.add(lathe([(0.008, 0.0), (0.03, 0.0), (0.03, 0.004), (0.022, 0.006), (0.022, 0.02), (0.03, 0.022), (0.03, 0.026), (0.008, 0.026)], 10, closed=True), "metal", (0.45, 0.45, 0.43), smooth=True, matrix=at(0.09, -0.17, 0.0))
    # The multimeter and its leads.
    mx, my = -0.36, -0.12
    k.add(box((0.1, 0.15, 0.035), (mx, my, 0.0175)), "plastic", black)
    k.add(box((0.075, 0.05, 0.004), (mx, my + 0.035, 0.036)), "dial")
    k.add(lathe([(0.0, 0.0), (0.016, 0.0), (0.016, 0.008), (0.0, 0.01)], 8), "plastic", (0.08, 0.08, 0.08), smooth=True, matrix=at(mx, my - 0.03, 0.035))
    for col, dx, end in ((red, 0.025, (-0.18, -0.2, 0.004)), (black, -0.025, (-0.3, -0.22, 0.004))):
        k.add(sweep(spline([(mx + dx, my - 0.07, 0.02), (mx + dx, my - 0.11, 0.004), (end[0] - 0.04, end[1] + 0.02, 0.004), end], 3), circle(0.0025, 3), caps=False), "plastic", col)
        k.add(rod(end, (end[0] + 0.07, end[1] - 0.005, 0.006), 0.006, 5), "plastic", col)
    # Loose valves standing, two screwdrivers, a tin of screws.
    for x, y in ((-0.38, 0.12), (-0.34, 0.16), (-0.42, 0.17)):
        k.add(lathe(base, 8), "plastic", black, smooth=True, matrix=at(x, y, 0.0))
        k.add(lathe(valve, 8), "glass", smooth=True, matrix=at(x, y, 0.016))
    for (x, y, a), col in (((0.02, -0.16, 0.3), red), ((0.05, -0.2, -0.2), (0.15, 0.12, 0.02))):
        c, s = math.cos(a), math.sin(a)
        k.add(rod((x, y, 0.012), (x + 0.08 * c, y + 0.08 * s, 0.012), 0.012, 6), "plastic", col, smooth=True)
        k.add(rod((x + 0.08 * c, y + 0.08 * s, 0.012), (x + 0.17 * c, y + 0.17 * s, 0.012), 0.003, 4), "metal", steel)
    k.add(lathe([(0.0, 0.0), (0.04, 0.0), (0.04, 0.035), (0.0, 0.035)], 10), "metal", (0.28, 0.25, 0.2), smooth=True, matrix=at(0.33, 0.15, 0.0))


def radio_valve(k):
    """A 1960s tabletop valve radio: a polished wooden cabinet, the speaker cloth behind wooden
    slats on the left, the glass tuning scale (`dial`) with its pointer on the right, three knobs
    on the front of the plinth (0.5 × 0.24 × 0.31 m)."""
    w, d, h = 0.5, 0.24, 0.31
    cabinet, cloth = (0.11, 0.055, 0.025), (0.3, 0.22, 0.12)
    k.add(box((w, d, h - 0.03), (0.0, 0.0, 0.03 + (h - 0.03) / 2), top_scale=(0.96, 0.92)), "wood", cabinet)
    k.add(box((w + 0.01, d + 0.01, 0.03), (0.0, 0.0, 0.015)), "wood", (0.07, 0.035, 0.016))
    front = -d / 2
    k.add(box((0.22, 0.006, 0.17), (-0.11, front - 0.001, 0.17)), "paint", cloth)
    for z in (0.11, 0.17, 0.23):
        k.add(box((0.23, 0.012, 0.012), (-0.11, front - 0.005, z)), "wood", TEAK_LIGHT)
    k.add(box((0.2, 0.006, 0.11), (0.12, front - 0.001, 0.19)), "dial")
    k.add(box((0.21, 0.01, 0.12), (0.12, front + 0.002, 0.19)), "metal", BRASS)
    k.add(box((0.003, 0.004, 0.08), (0.09, front - 0.006, 0.19)), "plastic", (0.5, 0.03, 0.02))
    knob = [(0.0, 0.0), (0.017, 0.0), (0.016, 0.014), (0.012, 0.02), (0.0, 0.021)]
    for x in (-0.12, 0.05, 0.17):
        k.add(lathe(knob, 8), "plastic", (0.05, 0.03, 0.02), smooth=True, matrix=at(x, front - 0.005, 0.06, rx=math.pi / 2))


# --- Mandir (P10.6) --------------------------------------------------------------------------------
# The Bhairav Mandir's furnishings (GDD §6.2, §7.6, §14): everything aniconic and cared for; no
# deity's image or likeness anywhere.

MARIGOLD = ((0.8, 0.21, 0.005), (0.85, 0.42, 0.01), (0.7, 0.13, 0.004))
SINDOOR = (0.58, 0.095, 0.012)
STONE = (0.1, 0.095, 0.085)


class Hash:
    """A fixed integer hash as a stream of numbers in [0, 1): the same leaves on every run."""

    def __init__(self, seed):
        self.state = seed & 0xFFFFFFFF

    def next(self):
        self.state = (self.state * 1664525 + 1013904223) & 0xFFFFFFFF
        x = self.state
        x = ((x ^ (x >> 15)) * 0x2C1B3C6D) & 0xFFFFFFFF
        x = ((x ^ (x >> 12)) * 0x297A2D39) & 0xFFFFFFFF
        return ((x ^ (x >> 15)) & 0xFFFFFF) / 0x1000000

    def range(self, a, b):
        return a + (b - a) * self.next()


def bead(r, segs=6):
    """A small faceted ball (a marigold head): 4 rings, poles top and bottom."""
    c = math.cos(math.radians(30))
    return lathe([(0.0, -r), (r * c, -r * 0.5), (r * c, r * 0.5), (0.0, r)], segs)


def warp_xy(bm, fn):
    """Moves each vertex in plan: (x, y) ← fn(x, y, z)."""
    for v in bm.verts:
        v.co.x, v.co.y = fn(v.co.x, v.co.y, v.co.z)
    return bm


def leaf_card(base, up, normal, length, width, bm=None):
    """A leaf as a kite (stem, two lobes, a drawn-out tip) seen from both sides: a front and a
    back face on their own vertices, added to `bm` (or a new bmesh). `up` runs stem → tip."""
    up = Vector(up).normalized()
    side = Vector(normal).cross(up).normalized()
    p0 = Vector(base)
    pts = [p0, p0 + up * (length * 0.38) + side * (width / 2), p0 + up * length, p0 + up * (length * 0.38) - side * (width / 2)]
    bm = bm if bm is not None else bmesh.new()
    bm.faces.new([bm.verts.new(p) for p in pts])
    bm.faces.new([bm.verts.new(p) for p in reversed(pts)])
    return bm


def temple_bell(k):
    """A brass temple bell (ghanta) hanging from the origin: an iron plate and eye under the beam,
    three chain links, the crown loop, the flared bell with a bead at its lip and two cast bands,
    and the clapper hanging 3 cm below the lip, to be pulled (0.24 dia × 0.45 m, down from z = 0)."""
    iron = (0.05, 0.045, 0.04)
    k.add(box((0.07, 0.07, 0.012), (0.0, 0.0, -0.006)), "metal", iron)
    z = -0.012
    for i in range(3):
        cz = z - 0.018
        ring = [(0.011 * math.cos(a), 0.0, cz + 0.02 * math.sin(a)) for a in linspace(0.0, 2 * math.pi, 11)[:-1]]
        k.add(sweep(ring, circle(0.0035, 4), closed=True), "metal", iron, matrix=at(rz=(math.pi / 2) * (i % 2)))
        z -= 0.031
    # The bell's crown loop, then the bell: inner pole → down the inside → lip → up the outside.
    zl, H = -0.385, 0.24
    loop = [(0.0, 0.013 * math.cos(a), zl + H + 0.016 + 0.018 * math.sin(a)) for a in linspace(0.0, 2 * math.pi, 11)[:-1]]
    k.add(sweep(loop, circle(0.0055, 5), closed=True), "metal", BRASS, smooth=True)
    profile = [
        (0.0, H - 0.02), (0.034, H - 0.025), (0.05, H - 0.045), (0.058, H - 0.085), (0.068, H - 0.145),
        (0.084, H - 0.195), (0.098, 0.03), (0.105, 0.0),
        (0.118, 0.0), (0.121, 0.011), (0.115, 0.024),
        (0.104, 0.045), (0.09, 0.09), (0.077, 0.14), (0.069, 0.18), (0.063, 0.205), (0.05, 0.226), (0.03, 0.237), (0.0, H),
    ]
    k.add(lathe([(r, zl + dz) for r, dz in profile], 18), "metal", BRASS, smooth=True)
    for dz, r in ((0.068, 0.096), (0.158, 0.074)):
        band = [(r - 0.002, zl + dz), (r + 0.0045, zl + dz), (r + 0.0045, zl + dz + 0.009), (r - 0.002, zl + dz + 0.009)]
        k.add(lathe(band, 18, closed=True), "metal", (0.44, 0.3, 0.1), smooth=True)
    # The clapper on its rod, its bulb just below the lip.
    k.add(rod((0.0, 0.0, zl + H - 0.03), (0.0, 0.0, zl - 0.01), 0.005, 6), "metal", iron, smooth=True)
    bulb = [(0.0, zl - 0.052), (0.013, zl - 0.046), (0.019, zl - 0.032), (0.015, zl - 0.017), (0.006, zl - 0.005), (0.0, zl - 0.002)]
    k.add(lathe(bulb, 10), "metal", (0.4, 0.29, 0.11), smooth=True)


def diya(k):
    """A clay oil lamp (diya): a terracotta bowl drawn out to a spout at the front, oil, a cotton
    wick lying in the spout and its flame (`flame`; P10.5 lights it) (0.1 × 0.14 × 0.075 m; the
    flame's centre at (0, 0.05, 0.068) in three.js)."""
    clay, soot = (0.34, 0.085, 0.028), (0.05, 0.03, 0.02)

    def spout(x, y, z):
        a = math.atan2(y, x)
        w = max(0.0, math.cos(a + math.pi / 2)) ** 6
        return x * (1 + 0.5 * w), y * (1 + 0.62 * w)

    bowl = [(0.0, 0.0), (0.024, 0.0), (0.029, 0.006), (0.041, 0.018), (0.046, 0.029), (0.044, 0.033), (0.039, 0.028), (0.027, 0.017), (0.0, 0.013)]
    k.add(warp_xy(lathe(bowl, 16), spout), "concrete", clay, smooth=True)
    k.add(warp_xy(disc(0.033, 16, 0.021), spout), "paint", (0.16, 0.08, 0.012))
    wick = [(0.0, -0.012, 0.02), (0.0, -0.045, 0.023), (0.0, -0.062, 0.029), (0.0, -0.068, 0.035)]
    k.add(sweep(wick, circle(0.003, 4)), "concrete", (0.55, 0.5, 0.4))
    k.add(rod((0.0, -0.066, 0.033), (0.0, -0.069, 0.038), 0.0032, 4), "concrete", soot)
    flame = [(0.0, 0.035), (0.0055, 0.041), (0.0075, 0.05), (0.0052, 0.062), (0.0, 0.078)]
    k.add(lathe(flame, 8), "flame", smooth=True, matrix=at(0.0, -0.068))


def donation_box(k):
    """The temple's tin donation box (daan patra): a red-painted steel box on stub feet, a coin
    slot in its lid, a door panel with a hasp and brass padlock on the front (0.36 × 0.28 × 0.42 m;
    the painted plate on its front is a decal)."""
    red, panel = (0.28, 0.022, 0.016), (0.24, 0.018, 0.013)
    w, d = 0.34, 0.26
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add(box((0.035, 0.035, 0.03), (sx * (w / 2 - 0.03), sy * (d / 2 - 0.03), 0.015)), "metal", DARK)
    k.add(box((w, d, 0.36), (0.0, 0.0, 0.21)), "paint", red)
    k.add(box((w + 0.02, d + 0.02, 0.03), (0.0, 0.0, 0.405), top_scale=(0.9, 0.86)), "paint", red)
    k.add(box((0.12, 0.012, 0.004), (0.0, 0.0, 0.4215)), "metal", DARK)
    front = -d / 2
    k.add(box((0.27, 0.006, 0.27), (0.0, front - 0.003, 0.2)), "paint", panel)
    for z in (0.08, 0.3):
        k.add(rod((0.142, front - 0.004, z - 0.02), (0.142, front - 0.004, z + 0.02), 0.006, 6), "metal", STEEL, smooth=True)
    k.add(box((0.026, 0.008, 0.08), (-0.1, front - 0.01, 0.275)), "metal", STEEL)
    k.add(box((0.045, 0.02, 0.04), (-0.1, front - 0.022, 0.22)), "metal", BRASS)
    shackle = [(-0.1 + 0.014 * math.cos(a), front - 0.022, 0.24 + 0.016 * math.sin(a)) for a in linspace(0.0, math.pi, 6)]
    k.add(sweep(shackle, circle(0.003, 4), caps=False), "metal", STEEL)


def brass_vessels(k):
    """The puja things before the stone: a brass thali with rice, kumkum and marigolds, a small
    katori, a lota, a kalash with five mango leaves and a coconut tied with red thread, a hand bell
    and an incense stand with three sticks (0.65 × 0.4 m, on the floor)."""
    bright = (0.6, 0.43, 0.16)
    thali = [(0.0, 0.0), (0.15, 0.0), (0.17, 0.018), (0.166, 0.021), (0.146, 0.005), (0.0, 0.005)]
    k.add(lathe(thali, 18), "metal", bright, smooth=True)
    k.add(lathe([(0.0, 0.005), (0.05, 0.005), (0.0, 0.04)], 10), "jute", (0.62, 0.6, 0.52), matrix=at(0.065, 0.035))
    k.add(lathe([(0.0, 0.005), (0.032, 0.005), (0.0, 0.025)], 8), "jute", (0.55, 0.02, 0.015), matrix=at(-0.07, 0.06))
    katori = [(0.0, 0.005), (0.025, 0.005), (0.038, 0.03), (0.035, 0.031), (0.022, 0.009), (0.0, 0.009)]
    k.add(lathe(katori, 12), "metal", BRASS, smooth=True, matrix=at(0.0, -0.085))
    for i, (x, y) in enumerate(((-0.02, 0.03), (0.1, -0.03), (-0.1, -0.02), (0.05, 0.1), (-0.06, 0.12))):
        k.add(bead(0.017), "jute", MARIGOLD[i % 3], matrix=at(x, y, 0.02))
    lota = [(0.0, 0.0), (0.035, 0.0), (0.04, 0.008), (0.06, 0.035), (0.064, 0.058), (0.055, 0.083), (0.035, 0.1), (0.03, 0.114), (0.043, 0.127), (0.041, 0.131), (0.027, 0.12), (0.0, 0.108)]
    k.add(lathe(lota, 16), "metal", BRASS, smooth=True, matrix=at(0.26, 0.06))
    kx, ky = -0.26, 0.05
    kalash = [(0.0, 0.0), (0.05, 0.0), (0.056, 0.01), (0.086, 0.055), (0.09, 0.09), (0.077, 0.128), (0.046, 0.153), (0.04, 0.168), (0.056, 0.183), (0.052, 0.189), (0.035, 0.178), (0.0, 0.172)]
    k.add(lathe(kalash, 16), "metal", (0.45, 0.2, 0.08), smooth=True, matrix=at(kx, ky))
    for i in range(5):
        a = math.radians(90 + 72 * i)
        out = Vector((math.cos(a), math.sin(a), 0.0))
        base = Vector((kx, ky, 0.18)) + out * 0.03
        up = out * math.cos(math.radians(35)) + Vector((0.0, 0.0, math.sin(math.radians(35))))
        normal = Vector((0.0, 0.0, 1.0)) - up * up.z
        k.add(leaf_card(base, up, normal, 0.14, 0.04), "jute", (0.03, 0.1 + 0.015 * (i % 2), 0.018))
    k.add(lathe([(0.0, 0.0), (0.035, 0.008), (0.048, 0.04), (0.042, 0.075), (0.02, 0.095), (0.0, 0.1)], 12), "jute", (0.17, 0.09, 0.04), smooth=True, matrix=at(kx, ky, 0.172))
    ring = [(kx + 0.047 * math.cos(a), ky + 0.047 * math.sin(a), 0.21) for a in linspace(0.0, 2 * math.pi, 13)[:-1]]
    k.add(sweep(ring, circle(0.004, 4), closed=True), "jute", (0.5, 0.02, 0.012))
    bx, by = 0.17, -0.14
    bell = [(0.0, 0.0), (0.034, 0.0), (0.036, 0.006), (0.028, 0.03), (0.02, 0.052), (0.0, 0.058)]
    k.add(lathe(bell, 12), "metal", BRASS, smooth=True, matrix=at(bx, by))
    k.add(rod((bx, by, 0.056), (bx, by, 0.12), 0.006, 6), "metal", BRASS, smooth=True)
    k.add(lathe([(0.0, 0.118), (0.012, 0.122), (0.014, 0.132), (0.0, 0.142)], 8), "metal", BRASS, smooth=True, matrix=at(bx, by))
    ix, iy = -0.08, -0.15
    k.add(lathe([(0.0, 0.0), (0.04, 0.0), (0.04, 0.008), (0.012, 0.016), (0.008, 0.035), (0.0, 0.037)], 10), "metal", BRASS, smooth=True, matrix=at(ix, iy))
    for a in (60, 90, 120):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        top = (ix + 0.06 * c, iy + 0.06 * s, 0.22)
        k.add(rod((ix, iy, 0.03), top, 0.0018, 3), "concrete", (0.06, 0.03, 0.02))
        k.add(rod(top, (ix + 0.066 * c, iy + 0.066 * s, 0.24), 0.0022, 3), "concrete", (0.32, 0.3, 0.28))


def sindoor_stone(k):
    """The shrine's aniconic stones: a rough, broad field stone smeared with sindoor (an oily
    vermilion sheen) between two small ones on a plain two-step stone pedestal, a marigold garland
    round it sagging at the front, loose marigolds and hibiscus at its foot, a sindoor smear on the
    step. No face, no eyes, no likeness (GDD §14) (0.8 × 0.62 × 0.67 m)."""
    k.add(box((0.8, 0.62, 0.14), (0.0, 0.0, 0.07), top_scale=(0.98, 0.97)), "concrete", STONE)
    k.add(box((0.62, 0.46, 0.14), (0.0, 0.03, 0.21), top_scale=(0.97, 0.96)), "concrete", (0.12, 0.112, 0.1))

    def rough(x, y, z):
        a = math.atan2(y, x)
        f = 1 + 0.1 * math.sin(2 * a + 4 * z) + 0.07 * math.cos(3 * a - 7 * z + 1) + 0.035 * math.sin(7 * a)
        return x * f + 0.03 * (z - 0.28), y * f * 0.72 + 0.03

    stone = [(0.0, 0.28), (0.16, 0.28), (0.198, 0.33), (0.21, 0.41), (0.192, 0.5), (0.152, 0.58), (0.09, 0.64), (0.03, 0.664), (0.0, 0.666)]
    k.add(warp_xy(lathe(stone, 16), rough), "paint", SINDOOR, smooth=True)
    for sx in (-1, 1):
        small = [(0.0, 0.28), (0.05, 0.28), (0.058, 0.31), (0.048, 0.36), (0.02, 0.385), (0.0, 0.388)]
        pebble = warp_xy(lathe(small, 8), lambda x, y, z: (x * (1 + 0.15 * math.sin(3 * math.atan2(y, x))), y * 0.8))
        k.add(pebble, "paint", (0.5, 0.08, 0.01), smooth=True, matrix=at(sx * 0.27, -0.09))
    smear = warp_xy(disc(0.09, 10, 0.2805), lambda x, y, z: (x * 1.6 + 0.01 * math.sin(9 * y), y * 0.5 - 0.15))
    k.add(smear, "paint", (0.45, 0.04, 0.015))
    # The garland: round the stone at 0.53 m, sagging to 0.42 m at the front (−Y). Its marigolds
    # and the hibiscus are filed under `paint` with the stone (P16.8: a `jute` batch of their own
    # was a draw at every Deep Sthaan, five on High).
    n = 26
    for i in range(n):
        a = 2 * math.pi * i / n
        front = max(0.0, -math.sin(a)) ** 2
        z = 0.53 - 0.11 * front
        r = 0.225 + 0.02 * front
        k.add(bead(0.021), "paint", MARIGOLD[i % 3], matrix=at(r * math.cos(a), 0.03 + 0.75 * r * math.sin(a), z))
    for i, (x, y, z) in enumerate(((-0.22, -0.16, 0.29), (-0.17, -0.19, 0.29), (0.2, -0.15, 0.29), (0.25, -0.2, 0.15), (-0.3, -0.27, 0.15), (0.05, -0.27, 0.15))):
        k.add(bead(0.02), "paint", MARIGOLD[(i + 1) % 3], matrix=at(x, y, z))
    for x, y, z in ((0.12, -0.19, 0.282), (-0.06, -0.2, 0.282), (0.3, -0.26, 0.142)):
        petals = [(0.035 * math.cos(a) * (1 if j % 2 == 0 else 0.45), 0.035 * math.sin(a) * (1 if j % 2 == 0 else 0.45)) for j, a in enumerate(linspace(0.0, 2 * math.pi, 11)[:-1])]
        bm = bmesh.new()
        bm.faces.new([bm.verts.new((px, py, 0.0)) for px, py in petals])
        k.add(bm, "paint", (0.55, 0.012, 0.02), matrix=at(x, y, z))


def garland(k):
    """A marigold garland swag hung from two points 1.2 m apart (its ends at x = ±0.6, z = 0),
    sagging 0.22 m, with a tassel at each end and one at the middle (1.2 × 0.05 × 0.42 m, down
    from z = 0)."""
    half, sag, r, step = 0.6, 0.22, 0.021, 0.036

    def z_at(x):
        return -sag * (1 - (x / half) ** 2)

    pts = []
    x = -half
    while x <= half + 1e-6:
        pts.append((x, z_at(x)))
        slope = 2 * sag * x / half**2
        x += step / math.sqrt(1 + slope * slope)
    for i, (x, z) in enumerate(pts):
        k.add(bead(r), "jute", MARIGOLD[(i // 3) % 2], matrix=at(x, 0.0, z))
    for x0, n in ((-half, 5), (half, 5), (0.0, 4)):
        z0 = z_at(x0) - step
        for j in range(n):
            k.add(bead(r * (0.95 - 0.05 * j)), "jute", MARIGOLD[2 if j == n - 1 else j % 2], matrix=at(x0, 0.0, z0 - j * step * 0.92))
    k.add(sweep([(-half, 0.0, 0.0), (-half, 0.0, -0.02)], circle(0.0025, 3), caps=False), "jute", (0.6, 0.55, 0.45))
    k.add(sweep([(half, 0.0, 0.0), (half, 0.0, -0.02)], circle(0.0025, 3), caps=False), "jute", (0.6, 0.55, 0.45))


def temple_doorway(k):
    """The shrine's carved wooden doorway (P10.6): three carved bands stepping back round a 1 × 2 m
    opening (its x ∈ ±0.5, z ∈ [0, 2]), dentils and rosettes on the middle band, a cornice over a
    lotus medallion, a worn stone threshold before it. Mounted on the wall's outside face (y = 0,
    standing out toward −Y) (1.64 × 0.3 × 2.32 m). Lotus and floral work only: no figures (GDD §14)."""
    teak, light, deep = (0.12, 0.06, 0.026), (0.22, 0.12, 0.055), (0.06, 0.03, 0.013)
    ow, oh = 0.5, 2.0
    # Three bands stepping back from the opening, each wider, taller and less proud than the last:
    # (width, proud, the lintel's bottom and top above the opening).
    bands = ((0.1, 0.09, 0.0, 0.1, teak), (0.09, 0.065, 0.06, 0.17, light), (0.08, 0.04, 0.12, 0.24, teak))
    x = ow
    for width, proud, lo, hi, col in bands:
        for s in (-1, 1):
            k.add(box((width, proud, oh + lo), (s * (x + width / 2), -proud / 2, (oh + lo) / 2)), "wood", col)
        k.add(box((2 * (x + width), proud, hi - lo), (0.0, -proud / 2, oh + (lo + hi) / 2)), "wood", col)
        x += width
    # Carving on the middle band: dentil blocks and small rosettes up both jambs.
    mx = ow + 0.1 + 0.045
    for s in (-1, 1):
        for i, z in enumerate(linspace(0.2, 1.9, 14)):
            if i % 3 == 1:
                k.add(lathe([(0.0, 0.0), (0.03, 0.0), (0.025, 0.014), (0.0, 0.02)], 8), "wood", deep, smooth=True, matrix=at(s * mx, -0.065, z, rx=math.pi / 2))
            else:
                k.add(box((0.05, 0.014, 0.05), (s * mx, -0.072, z)), "wood", deep)
    # The cornice over the bands, dentils under it, the lotus medallion over the opening.
    zt = oh + 0.24
    W = 2 * x + 0.08
    k.add(box((W, 0.16, 0.08), (0.0, -0.08, zt + 0.04), top_scale=(1.0, 0.7), top_shift=(0.0, 0.024)), "wood", teak)
    for xi in linspace(-W / 2 + 0.05, W / 2 - 0.05, 15):
        k.add(box((0.035, 0.03, 0.03), (xi, -0.135, zt - 0.015)), "wood", deep)
    cz = oh + 0.12
    for i in range(8):
        a = 2 * math.pi * i / 8
        k.add(leaf_card((0.0, -0.095, cz), (math.cos(a), 0.0, math.sin(a)), (0.0, -1.0, 0.0), 0.09, 0.05), "wood", light)
    k.add(lathe([(0.0, 0.0), (0.035, 0.0), (0.03, 0.014), (0.0, 0.02)], 10), "wood", deep, smooth=True, matrix=at(0.0, -0.095, cz, rx=math.pi / 2))
    # A worn stone threshold (udumbara) before the opening.
    k.add(box((1.64, 0.3, 0.07), (0.0, -0.15, 0.035), top_scale=(0.99, 0.94)), "concrete", (0.13, 0.12, 0.105))


def temple_finial(k):
    """The shrine roof's crown: a stone neck, the ribbed amalaka, and a brass kalash with a red
    thread at its neck and a pointed top (0.76 dia × 0.8 m)."""
    k.add(lathe([(0.0, 0.0), (0.22, 0.0), (0.22, 0.05), (0.17, 0.075), (0.17, 0.13), (0.0, 0.13)], 16), "concrete", STONE)

    def ribs(x, y, z):
        r = math.hypot(x, y)
        if r < 0.05:
            return x, y
        f = 1 + 0.06 * math.cos(16 * math.atan2(y, x))
        return x * f, y * f

    amalaka = [(0.0, 0.13), (0.21, 0.135), (0.31, 0.16), (0.36, 0.2), (0.375, 0.25), (0.36, 0.3), (0.31, 0.34), (0.21, 0.365), (0.0, 0.37)]
    k.add(warp_xy(lathe(amalaka, 64), ribs), "concrete", (0.24, 0.225, 0.2), smooth=True)
    k.add(lathe([(0.0, 0.37), (0.11, 0.37), (0.085, 0.41), (0.0, 0.41)], 16), "concrete", STONE)
    kalash = [(0.0, 0.41), (0.06, 0.41), (0.11, 0.46), (0.122, 0.5), (0.1, 0.55), (0.052, 0.58), (0.042, 0.605), (0.068, 0.625), (0.0, 0.635)]
    k.add(lathe(kalash, 16), "metal", BRASS, smooth=True)
    k.add(lathe([(0.0, 0.625), (0.036, 0.635), (0.03, 0.69), (0.012, 0.75), (0.0, 0.8)], 12), "metal", BRASS, smooth=True)
    ring = [(0.046 * math.cos(a), 0.046 * math.sin(a), 0.596) for a in linspace(0.0, 2 * math.pi, 13)[:-1]]
    k.add(sweep(ring, circle(0.006, 4), closed=True), "jute", (0.5, 0.02, 0.012))


def peepal(k):
    """A sacred peepal (Ficus religiosa) beside the shrine: a grey, fluted trunk on buttress roots,
    red and yellow kalava threads wound round it, four great limbs from 2.3 m splitting twice into
    a broad, low crown of drooping heart-shaped leaves, some in coppery new leaf (≈ 11 × 11 m
    crown, ≈ 9 m tall; leaves drawn ~2.5× life so 1,500 cards fill it; ≤ 8k triangles)."""
    bark, bark_dark = (0.085, 0.08, 0.07), (0.062, 0.057, 0.05)
    h = Hash(1986)

    def fluted_section(r, n=10):
        out = []
        for j in range(n):
            a = 2 * math.pi * j / n
            f = r * (1 + 0.11 * math.cos(5 * a))
            out.append((f * math.cos(a), f * math.sin(a)))
        return out

    trunk = [(0.0, 0.0, -0.2), (0.0, 0.0, 0.0), (0.03, 0.0, 0.5), (0.05, 0.02, 1.2), (0.04, 0.03, 1.8), (0.0, 0.02, 2.3), (-0.02, 0.0, 2.6)]
    k.add(sweep(trunk, fluted_section(0.4), scales=[(1.45, 1.45), (1.35, 1.35), (1.08, 1.08), (1.0, 1.0), (0.98, 0.98), (1.02, 1.02), (1.1, 1.1)]), "wood", bark, smooth=True)
    # Buttress roots running out over the platform.
    for i in range(5):
        a = math.radians(20 + 72 * i)
        c, s = math.cos(a), math.sin(a)
        root = [(0.28 * c, 0.28 * s, 0.6), (0.6 * c, 0.6 * s, 0.12), (0.9 * c, 0.9 * s, 0.0), (1.1 * c, 1.1 * s, -0.08)]
        k.add(sweep(root, ellipse(0.17, 0.08, 5), scales=[(1.0, 1.0), (0.8, 0.9), (0.5, 0.7), (0.3, 0.4)]), "wood", bark_dark, smooth=True)
    # Kalava: red and yellow threads wound round the trunk at chest height.
    for z, col in ((1.02, (0.5, 0.02, 0.012)), (1.07, (0.62, 0.38, 0.02)), (1.12, (0.5, 0.02, 0.012)), (1.22, (0.5, 0.02, 0.012)), (1.27, (0.62, 0.38, 0.02))):
        r = 0.4 * 1.12 + 0.012
        ring = [(0.05 + r * math.cos(a), 0.02 + r * math.sin(a), z + 0.015 * math.sin(3 * a)) for a in linspace(0.0, 2 * math.pi, 15)[:-1]]
        k.add(sweep(ring, circle(0.006, 3), closed=True), "jute", col)

    tips = []

    def branch(p0, d, length, r, depth, segs):
        d = Vector(d).normalized()
        lift = Vector((0.0, 0.0, 1.0 if depth == 0 else (0.3 if depth == 1 else -0.5)))
        p1 = Vector(p0) + d * (length * 0.5) + lift * (length * 0.06)
        p2 = Vector(p0) + d * length + lift * (length * 0.1)
        k.add(sweep([Vector(p0), p1, p2], circle(r, segs), scales=[(1.0, 1.0), (0.8, 0.8), (0.58, 0.58)]), "wood", bark if depth == 0 else bark_dark, smooth=True)
        if depth == 2:
            tips.append((p2, (p2 - p1).normalized(), 1.0))
            return
        if depth == 1:
            tips.append((p1, d, 0.75))
        side = d.cross(Vector((0.0, 0.0, 1.0)))
        if side.length < 1e-3:
            side = Vector((1.0, 0.0, 0.0))
        side.normalize()
        up = side.cross(d).normalized()
        for j in range(3):
            spin = 2 * math.pi * (j / 3 + h.range(-0.08, 0.08))
            tilt = math.radians(h.range(30, 45))
            nd = d * math.cos(tilt) + (side * math.cos(spin) + up * math.sin(spin)) * math.sin(tilt)
            if depth == 0:
                nd.z = max(nd.z, 0.05)
            start = p2 if j == 0 else Vector(p0) + (p2 - Vector(p0)) * h.range(0.6, 0.85)
            branch(start, nd, length * h.range(0.58, 0.7), r * 0.55, depth + 1, max(segs - 2, 4))

    for i in range(4):
        a = math.radians(45 + 90 * i + h.range(-15, 15))
        elev = math.radians(h.range(30, 42))
        d = (math.cos(a) * math.cos(elev), math.sin(a) * math.cos(elev), math.sin(elev))
        branch((0.0, 0.02, 2.3), d, h.range(3.3, 3.8), 0.24, 0, 6)

    # Leaf clusters round the branch ends: drooping heart-shaped cards, darker deep inside.
    greens = ((0.035, 0.085, 0.016), (0.045, 0.1, 0.02), (0.028, 0.072, 0.014), (0.05, 0.11, 0.024))
    weight = sum(w for _, _, w in tips)
    for t, (tip, d, w) in enumerate(tips):
        centre = tip + d * 0.3
        rc = 1.15 * w
        col = (0.13, 0.055, 0.025) if t % 13 == 6 else greens[t % 4]
        bm = bmesh.new()
        for _ in range(int(round(1500 * w / weight))):
            # On the cluster's outer shell, where leaves are seen; few deep inside.
            while True:
                q = Vector((h.range(-1, 1), h.range(-1, 1), h.range(-0.8, 0.9)))
                if 0.5 <= q.length <= 1.0:
                    break
            p = centre + q * rc
            out = q.normalized() if q.length > 0.05 else Vector((0.0, 0.0, -1.0))
            up = (out * 0.6 + Vector((h.range(-0.4, 0.4), h.range(-0.4, 0.4), -0.7))).normalized()
            n = Vector((h.range(-1, 1), h.range(-1, 1), h.range(0.3, 1.0)))
            n = (n - up * n.dot(up)).normalized()
            leaf_card(p, up, n, h.range(0.38, 0.48), h.range(0.3, 0.37), bm)
        k.add(bm, "leaf", col)

def water_tank(k):
    """A black plastic water tank (a hide spot, GDD §7.5): ribbed walls, a domed shoulder and a
    screw lid, on a low concrete plinth (1.1 m across, 1.3 m tall). Its plastic is the "paint"
    material (near enough at night): a slot of its own cost the dhaba's shell 4 draws on High."""
    k.add(box((1.25, 1.25, 0.12), (0.0, 0.0, 0.06)), "concrete", (0.15, 0.145, 0.135))
    r, base, top = 0.55, 0.12, 1.1
    profile = [(0.0, base), (r - 0.04, base), (r, base + 0.04)]
    # Ribs: the wall bulges a little between grooves.
    ribs = 7
    for i in range(ribs):
        z0 = base + 0.06 + (top - base - 0.1) * i / ribs
        z1 = base + 0.06 + (top - base - 0.1) * (i + 0.5) / ribs
        profile += [(r - 0.012, z0), (r, z1)]
    profile += [(r, top - 0.04), (r * 0.82, top + 0.06), (0.2, top + 0.11), (0.0, top + 0.11)]
    k.add(lathe(profile, 40), "paint", (0.028, 0.028, 0.032), smooth=True)
    k.add(lathe([(0.0, top + 0.1), (0.19, top + 0.1), (0.19, top + 0.16), (0.0, top + 0.17)], 24), "paint", (0.035, 0.035, 0.04), smooth=True)


def woodpile(k):
    """A stack of split pyre wood (a hide spot, GDD §7.5): rows of logs on two bearers, each row
    a log fewer, ends uneven (1.8 × 0.9 m, 1 m tall)."""
    h = Hash(2311)
    bark = ((0.13, 0.09, 0.06), (0.17, 0.12, 0.075), (0.11, 0.08, 0.055))
    for y in (-0.3, 0.3):
        k.add(box((1.9, 0.12, 0.08), (0.0, y, 0.04)), "wood", (0.09, 0.065, 0.045))
    z = 0.08
    for row in range(5):
        count = 7 - row
        rr = 0.075
        span = count * 2 * rr
        for i in range(count):
            x = -span / 2 + rr + i * 2 * rr + h.range(-0.01, 0.01)
            r = rr * h.range(0.82, 1.0)
            length = 1.75 + h.range(-0.12, 0.08)
            shift = h.range(-0.08, 0.08)
            col = bark[int(h.range(0, 2.999))]
            # Logs run along y (the pile's depth is their length).
            k.add(rod((x, -length / 2 + shift, z + r), (x, length / 2 + shift, z + r), r, 7), "wood", col)
        z += 2 * rr * 0.86


KINDS = {
    "charpai": charpai,
    "bench": bench,
    "table": table,
    "stool": stool,
    "shelf": shelf,
    "tea-counter": tea_counter,
    "almirah": almirah,
    "tin-trunk": tin_trunk,
    "phone": phone,
    "radio": radio,
    "lantern": lantern,
    "kettle": kettle,
    "glass-tray": glass_tray,
    "stove": stove,
    "gas-cylinder": gas_cylinder,
    "bicycle": bicycle,
    "sacks": sacks,
    "hand-pump": hand_pump,
    "transformer": transformer,
    "radio-parts": radio_parts,
    "radio-valve": radio_valve,
    "temple-bell": temple_bell,
    "diya": diya,
    "donation-box": donation_box,
    "brass-vessels": brass_vessels,
    "sindoor-stone": sindoor_stone,
    "garland": garland,
    "temple-doorway": temple_doorway,
    "temple-finial": temple_finial,
    "peepal": peepal,
    "water-tank": water_tank,
    "woodpile": woodpile,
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

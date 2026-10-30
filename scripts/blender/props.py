"""Period props for Kalaghat, 1997 (BUILD_PLAN P10.7, GDD §13 "Period props"; no brands).

One generator for the props library, one `--kind` per model:
  furniture: charpai, bench, table, stool, shelf, tea-counter, almirah, tin-trunk

Units are metres. Each prop stands on the origin plane with its footprint centred on the origin and
faces −Y in Blender, so +Z in glTF (three.js), like the vehicles. Deterministic: fixed names, no
randomness. Parts carry their colour in a `Col` attribute and are joined by surface, so a prop is
one mesh (one draw) per material: `wood`, `rope`, `paint`, `metal`, `plastic`, `jute`, `concrete`
(base colour from `Col`), plus the plain `glass`, `flame` and `dial` the runtime finds by name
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


def sweep(path, section, closed=False, caps=True, scales=None, up=Z):
    """Sweeps a 2D `section` along a polyline with parallel-transported frames.

    Section point (u, v) lands at p + N·u + B·v, where N starts as `up` made perpendicular to the
    first tangent and B = T × N; a counter-clockwise section gives outward normals. `scales` scales
    (u, v) per path point (tapers); `closed` joins the last ring to the first (a torus).
    """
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
    bm = bmesh.new()
    rings = []
    for i in range(n):
        t = tangents[i]
        if i > 0:
            normal = tangents[i - 1].rotation_difference(t) @ normal
            normal = (normal - t * normal.dot(t)).normalized()
        binormal = t.cross(normal)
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


def rod(p0, p1, r, segs=6, caps=True):
    """A round bar between two points."""
    return sweep([p0, p1], circle(r, segs), caps=caps)


def beam(p0, p1, a, b, up=Z):
    """A rectangular bar between two points: `a` along `up` (made perpendicular), `b` across."""
    return sweep([p0, p1], rect(a, b), up=up)


def lathe(profile, segs, closed=False, caps=True, arc=None):
    """A surface of revolution about Z from (r, z) points.

    Order the profile bottom → out → up → in (counter-clockwise in the r–z plane) for outward
    normals. A point with r = 0 becomes a single pole; `closed` joins the last point to the first
    (a ring's section, e.g. a collar); otherwise open ends get flat caps when `caps`. `arc` =
    (a0, a1) in radians sweeps only part of the turn, capping a closed section at both ends.
    """
    bm = bmesh.new()
    wrap = arc is None
    a0, a1 = arc if arc else (0.0, 2 * math.pi)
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


def lerp3(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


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


KINDS = {
    "charpai": charpai,
    "bench": bench,
    "table": table,
    "stool": stool,
    "shelf": shelf,
    "tea-counter": tea_counter,
    "almirah": almirah,
    "tin-trunk": tin_trunk,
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

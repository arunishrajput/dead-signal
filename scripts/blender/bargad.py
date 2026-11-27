"""The bargad at Kaal Ghat (BUILD_PLAN P17.2, GDD §2.3, §3, §6.2, §8.5, §14): the great banyan in
which a tantrik bound the Vetala three centuries ago.

A huge old Ficus benghalensis on the cremation ground's terrace: a trunk of fused stems ~4.5 m
across on flared buttresses, seven massive limbs reaching out near-level at 4–6 m, side branches
climbing to a low, broad crown (~25 m across, ~13 m tall); pillar roots dropping from the limbs to
the ground, and everywhere aerial roots hanging from the limbs like ropes, some in bundles, ending
in the air at every height (GDD §6.2: "aerial roots like hanging bodies": ropes, never bodies);
red and yellow kalava threads wound round a stem and three pillar roots, faded cloth strips tied to
them. Two models from one skeleton (the same fixed hash, so they fit together), both standing on
the origin plane at the trunk's centre:
  --kind bargad:        the wood: trunk, limbs, branches, pillar roots, aerial roots, threads and
                        strips (`wood`, vertex-coloured; ≤ 8k triangles, ASSETS §5's tree budget).
  --kind bargad-leaves: the crown: leaf cards in flattened clusters round the branch ends and over
                        the limbs (`leaf`; ≤ 8k triangles).
**The hanging limb** runs out along +X (Blender, = glTF +X) at the trunk's right; the point under it
where the Vetala hangs (its feet hooked over it, facing +Z in glTF) is `HANG` below: the limb's
underside 5.5 m up, the limb running across the Vetala's facing there; no aerial root hangs within
0.6 m of the line below it. The pillar roots' feet (`PILLARS`, printed at build) are for the
prefab's colliders. Units metres; front −Y in Blender (glTF +Z). Deterministic (fixed hash).

Run: scripts/blender/run.sh scripts/blender/bargad.py out.glb --kind bargad
"""

import argparse
import math
import os
import sys

import bmesh
from mathutils import Vector

# Importing props.py must not leave a __pycache__ beside it in the repo.
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(__file__))
from props import Hash, Kit, circle, leaf_card, sweep  # noqa: E402

import bpy  # noqa: E402

BARK = (0.042, 0.038, 0.032)
BARK_DARK = (0.028, 0.025, 0.021)
ROOT = (0.06, 0.054, 0.045)
ROOT_PALE = (0.08, 0.073, 0.062)
KALAVA = ((0.5, 0.02, 0.012), (0.62, 0.38, 0.02))
STRIPS = ((0.38, 0.05, 0.03), (0.52, 0.24, 0.03), (0.42, 0.4, 0.35), (0.3, 0.04, 0.03))
GREENS = ((0.014, 0.034, 0.009), (0.019, 0.042, 0.011), (0.011, 0.029, 0.008), (0.023, 0.046, 0.013))
YELLOWED = (0.06, 0.05, 0.014)

# Where the Vetala hangs (Blender coords): under the hanging limb, 4.8 m out to +X, its underside
# 5.5 m up. The limb runs along X there.
HANG = Vector((4.8, -0.8, 5.5))
HANG_CLEAR_M = 0.6


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--kind", choices=("bargad", "bargad-leaves"), required=True)
    return p.parse_args(argv)


def catmull(points, per):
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


def at_fraction(path, f):
    """The point `f` of the way along a polyline (by length)."""
    lengths = [0.0]
    for a, b in zip(path, path[1:]):
        lengths.append(lengths[-1] + (b - a).length)
    target = f * lengths[-1]
    for i in range(1, len(path)):
        if lengths[i] >= target:
            t = (target - lengths[i - 1]) / max(1e-6, lengths[i] - lengths[i - 1])
            return path[i - 1].lerp(path[i], t), i
    return path[-1].copy(), len(path) - 1


def tapered(path, r0, r1, segs):
    """A swept tube along `path`, radius r0 → r1 (linear by index)."""
    n = len(path)
    scales = [((r0 + (r1 - r0) * i / (n - 1)) / r0,) * 2 for i in range(n)]
    return sweep(path, circle(r0, segs), scales=scales)


# --- The skeleton (shared by both kinds) -------------------------------------------------------


def skeleton():
    """Limbs (paths and radii), side branches, pillar roots, hanging-root anchors and leaf
    clusters, all from one fixed hash."""
    h = Hash(1700)
    limbs = []
    # The hanging limb, drawn by hand so its underside is 5.5 m up at HANG, level there.
    hang_path = [
        Vector((0.9, -0.25, 4.0)),
        Vector((2.2, -0.55, 5.0)),
        Vector((3.6, -0.75, 5.62)),
        Vector((4.8, -0.8, 5.5 + 0.27)),
        Vector((6.3, -0.72, 5.72)),
        Vector((8.1, -0.45, 5.35)),
        Vector((10.2, 0.0, 4.7)),
        Vector((11.8, 0.45, 4.1)),
    ]
    limbs.append({"path": catmull(hang_path, 2), "r0": 0.56, "r1": 0.12, "hang": True})
    for i, az in enumerate((52, 104, 150, 198, 246, 296)):
        a = math.radians(az + h.range(-8, 8))
        d = Vector((math.cos(a), math.sin(a), 0.0))
        length = h.range(9.5, 12.5)
        h0 = h.range(3.6, 4.6)
        lift = h.range(1.0, 1.8)
        pts = []
        for k in range(7):
            t = k / 6
            radial = 0.85 + t * length
            z = h0 + lift * math.sin(min(1.0, t * 1.8) * math.pi / 2) - 1.6 * max(0.0, t - 0.55) ** 1.5
            side = Vector((-d.y, d.x, 0.0)) * (0.6 * math.sin(t * math.pi * 1.3 + i))
            pts.append(d * radial + side + Vector((0, 0, z)))
        limbs.append({"path": catmull(pts, 2), "r0": h.range(0.5, 0.62), "r1": 0.11, "hang": False})
    # Two limbs climbing into the crown.
    for az in (20, 200):
        a = math.radians(az)
        d = Vector((math.cos(a), math.sin(a), 0.0))
        pts = [d * (0.5 + 1.2 * t) + Vector((0, 0, 4.2 + 7.5 * t)) for t in (0.0, 0.25, 0.5, 0.75, 1.0)]
        limbs.append({"path": catmull(pts, 2), "r0": 0.45, "r1": 0.1, "hang": False})

    branches = []
    clusters = []
    anchors = []  # (point, radius of the wood there): where aerial roots hang from
    for li, limb in enumerate(limbs):
        path = limb["path"]
        crown = li >= 7
        for f in (0.38, 0.62, 0.86) if not crown else (0.55, 0.9):
            p, idx = at_fraction(path, f)
            tangent = (path[min(idx, len(path) - 1)] - path[max(idx - 1, 0)]).normalized()
            side = Vector((-tangent.y, tangent.x, 0.0)).normalized() * (1 if h.next() > 0.5 else -1)
            up = h.range(0.5, 1.2) if not crown else h.range(0.2, 0.5)
            d = (side * h.range(0.6, 1.0) + tangent * h.range(0.2, 0.6) + Vector((0, 0, up))).normalized()
            length = h.range(3.0, 4.8)
            r = limb["r0"] + (limb["r1"] - limb["r0"]) * f
            q1 = p + d * length * 0.5 + Vector((0, 0, 0.3))
            q2 = p + d * length + Vector((0, 0, 0.5))
            bp = catmull([p, q1, q2], 2)
            branches.append({"path": bp, "r0": r * 0.55, "r1": 0.05})
            clusters.append((q2 + Vector((0, 0, 0.4)), h.range(1.9, 2.5)))
            anchors.append(at_fraction(bp, 0.6)[0])
        # Leaves along the limb's top and at its end.
        for f in (0.5, 0.78, 1.0):
            p, _ = at_fraction(path, f)
            clusters.append((p + Vector((0, 0, 1.0 + h.range(0.0, 0.8))), h.range(2.0, 2.7)))
        for k in range(9):
            f = 0.22 + 0.76 * k / 8
            anchors.append(at_fraction(path, f + h.range(-0.03, 0.03))[0])
    # Pillar roots: from the big limbs to the ground (two each, one on the hanging limb, far
    # from where it hangs).
    pillars = []
    for li, limb in enumerate(limbs[:7]):
        fs = (0.86,) if limb["hang"] else (0.5 + h.range(-0.05, 0.05), 0.8 + h.range(-0.05, 0.05))
        for f in fs:
            p, _ = at_fraction(limb["path"], f)
            r = h.range(0.22, 0.34)
            pillars.append((p, r))
    return limbs, branches, clusters, anchors, pillars


# --- The wood -----------------------------------------------------------------------------


def trunk(k, h):
    """Fused stems on a flared foot: a ring of eight round a core, merging into the limbs."""
    stems = [(0.0, 0.0, 0.95)]
    for i in range(8):
        a = math.radians(22.5 + 45 * i + h.range(-10, 10))
        rr = h.range(1.25, 1.6)
        stems.append((rr * math.cos(a), rr * math.sin(a), h.range(0.5, 0.75)))
    for si, (x, y, r) in enumerate(stems):
        # Each stem winds a little round the others as it climbs, wobbling: fused, not a bundle.
        twist = math.radians(h.range(12, 26)) * (1 if si % 2 == 0 else -1)
        path = []
        for z, spread in ((-0.25, 1.25), (0.2, 1.12), (0.9, 1.02), (1.7, 1.0), (2.6, 0.96), (3.5, 0.82), (4.6, 0.55)):
            t = (z + 0.25) / 4.85
            a = twist * t
            px = (x * math.cos(a) - y * math.sin(a)) * spread
            py = (x * math.sin(a) + y * math.cos(a)) * spread
            wob = 0.08 * math.sin(t * 7 + si)
            path.append(Vector((px + wob, py - wob, z)))
        scales = [(1.6, 1.6), (1.3, 1.3), (1.08, 1.08), (1.0, 1.0), (0.96, 0.96), (0.9, 0.9), (0.78, 0.78)]
        k.add(sweep(path, circle(r, 8), scales=scales), "wood", BARK if si % 3 else BARK_DARK, smooth=True)
    return stems


def hanging_root(k, h, p, length, r, colour):
    """A thin aerial root hanging from `p`, a little wavy, tapering."""
    pts = []
    sway = Vector((h.range(-1, 1), h.range(-1, 1), 0.0)).normalized() * h.range(0.04, 0.14)
    for i in range(4):
        t = i / 3
        pts.append(p + Vector((0, 0, -length * t)) + sway * math.sin(t * math.pi * 1.4))
    k.add(sweep(pts, circle(r, 3), caps=False, scales=[(1 - 0.55 * i / 3,) * 2 for i in range(4)]), "wood", colour)


def wound_threads(k, centre, r, z0, colours, h, strips=3):
    """Kalava threads wound round a stem of radius `r` at `centre`, cloth strips tied to them."""
    for j, col in enumerate(colours):
        z = z0 + 0.05 * j
        ring = [
            Vector((centre.x + (r + 0.012) * math.cos(a), centre.y + (r + 0.012) * math.sin(a), z + 0.02 * math.sin(3 * a)))
            for a in [2 * math.pi * s / 10 for s in range(10)]
        ]
        k.add(sweep(ring, circle(0.007, 3), closed=True), "wood", col)
    for s in range(strips):
        a = h.range(0, 2 * math.pi)
        n = Vector((math.cos(a), math.sin(a), 0.0))
        top = Vector((centre.x, centre.y, z0)) + n * (r + 0.02)
        side = Vector((-n.y, n.x, 0.0)) * h.range(0.035, 0.05)
        length = h.range(0.25, 0.5)
        bot = top + n * 0.04 + Vector((0, 0, -length))
        bm = bmesh.new()
        q = [top - side, top + side, bot + side, bot - side]
        bm.faces.new([bm.verts.new(v) for v in q])
        bm.faces.new([bm.verts.new(v) for v in reversed(q)])
        k.add(bm, "wood", STRIPS[int(h.range(0, 3.999))])


def build_wood(k):
    limbs, branches, clusters, anchors, pillars = skeleton()
    h = Hash(4111)
    stems = trunk(k, h)
    for limb in limbs:
        k.add(tapered(limb["path"], limb["r0"], limb["r1"], 7), "wood", BARK, smooth=True)
    for b in branches:
        k.add(tapered(b["path"], b["r0"], b["r1"], 5), "wood", BARK_DARK, smooth=True)
    for p, r in pillars:
        foot = Vector((p.x + h.range(-0.3, 0.3), p.y + h.range(-0.3, 0.3), -0.2))
        mid = p.lerp(foot, 0.5) + Vector((h.range(-0.15, 0.15), h.range(-0.15, 0.15), 0.0))
        path = [p + Vector((0, 0, 0.1)), mid, Vector((foot.x, foot.y, 0.35)), foot]
        k.add(sweep(path, circle(r, 6), scales=[(0.7, 0.7), (0.9, 0.9), (1.15, 1.15), (1.5, 1.5)]), "wood", ROOT, smooth=True)
        print(f"PILLAR {foot.x:.2f} {foot.y:.2f} r {r * 1.15:.2f} top {p.z:.2f}")
    # Hanging roots: one or a bundle of two or three from each anchor, never within HANG_CLEAR_M
    # of the line under the hanging point.
    made = 0
    for a in anchors:
        if math.hypot(a.x - HANG.x, a.y - HANG.y) < HANG_CLEAR_M and a.z > 3:
            continue
        strands = 1 if h.next() < 0.7 else 2
        reach = a.z - h.range(0.4, 3.2)
        if h.next() < 0.25:
            reach = a.z - h.range(0.15, 0.5)  # nearly to the ground
        for s in range(strands):
            off = Vector((h.range(-0.06, 0.06), h.range(-0.06, 0.06), 0.0))
            p = a + off
            if math.hypot(p.x - HANG.x, p.y - HANG.y) < HANG_CLEAR_M:
                continue
            hanging_root(k, h, p, max(0.8, reach - 0.15 * s), h.range(0.018, 0.045), ROOT if s % 2 == 0 else ROOT_PALE)
            made += 1
    # Thread and strips: round the trunk's front stem (toward −Y) and three pillar roots.
    fx, fy, fr = min(stems[1:], key=lambda s: s[1])
    wound_threads(k, Vector((fx, fy, 0.0)), fr * 1.06, 1.15, (KALAVA[0], KALAVA[1], KALAVA[0]), h, strips=4)
    for p, r in pillars[1:7:2]:
        wound_threads(k, Vector((p.x, p.y, 0.0)), r * 1.1, 1.0 + h.range(0.0, 0.3), (KALAVA[0], KALAVA[1]), h, strips=2)
    print(f"ROOTS {made}")


def build_leaves(k):
    _, _, clusters, _, _ = skeleton()
    h = Hash(9001)
    cards = 1700
    per = cards / len(clusters)
    for ci, (c, rc) in enumerate(clusters):
        col = YELLOWED if ci % 17 == 9 else GREENS[ci % 4]
        # A dark clump inside each cluster, so the crown reads as a mass from below and at night.
        blob = bmesh.new()
        bmesh.ops.create_icosphere(blob, subdivisions=0, radius=1.0)
        for v in blob.verts:
            j = 0.8 + 0.4 * h.next()
            v.co = c + Vector((v.co.x * rc * 0.62 * j, v.co.y * rc * 0.62 * j, v.co.z * rc * 0.3 * j))
        k.add(blob, "leaf", tuple(g * 0.55 for g in col))
        bm = bmesh.new()
        n = int(round(per * (0.85 + 0.3 * h.next())))
        for _ in range(n):
            while True:
                q = Vector((h.range(-1, 1), h.range(-1, 1), h.range(-1, 1)))
                if 0.6 <= q.length <= 1.0:
                    break
            p = c + Vector((q.x * rc, q.y * rc, q.z * rc * 0.45))
            out = Vector((q.x, q.y, q.z * 2.2)).normalized()
            up = (out * 0.5 + Vector((h.range(-0.5, 0.5), h.range(-0.5, 0.5), -0.5))).normalized()
            nrm = Vector((h.range(-0.4, 0.4), h.range(-0.4, 0.4), 1.0))
            nrm = (nrm - up * nrm.dot(up)).normalized()
            leaf_card(p, up, nrm, h.range(0.85, 1.05), h.range(0.52, 0.66), bm)
        k.add(bm, "leaf", col)


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit = Kit(args.kind)
    if args.kind == "bargad":
        build_wood(kit)
    else:
        build_leaves(kit)
    kit.finish()
    tris = sum(
        sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH"
    )
    print(f"bargad {args.kind}: {tris} triangles; hang point (glTF) {HANG.x:.2f} {HANG.z:.2f} {-HANG.y:.2f}")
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

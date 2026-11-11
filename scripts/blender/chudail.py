"""The Chudail's body (BUILD_PLAN P13.5, GDD §8.1): Quaternius's CC0 base woman made wrong.

Composes `mdl/chudail-01` from Quaternius's Universal Base Characters `Superhero_Female_FullBody`
(CC0; fetched by `pnpm assets:fetch` into `--in`): the rig and the body, then
  - the rig pruned to 23 bones: fingers and leaf bones folded into the hands and the balls;
  - the body made wrong in its rest pose: arms longer and thinner, a thinner torso, a longer
    neck, taller overall;
  - the skin baked into vertex colours from the source's albedo, drained to a dead pallor;
  - a dirty off-white sari: the blouse painted on the body, a long pleated skirt with a torn,
    mud-stained hem and a faded red border, a pallu over the left shoulder down the back;
  - long black hair as ribbon strands that hang over her face and down her back.
Two meshes, one material each (two draws): `Body` (skin, blouse, eyes; front faces) and `Drape`
(skirt, pallu and hair; seen from both sides). No textures: colour rides in `Col`, whose alpha
is the cloth share (0 skin, 0.35 hair, 1 cloth), exported as the vertex attribute `_SHARE`
(glTF drops COLOR_0's alpha) that the runtime wets by (`game/ai/body/`). Rest pose
as Quaternius's T-pose; feet at z = 0, facing −Y in Blender (+Z in glTF).

Deterministic: fixed names, no randomness (variation from a fixed integer hash).

Run: scripts/blender/run.sh scripts/blender/chudail.py out.glb --in <dir with the downloads>
"""

import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

SOURCE = "Superhero_Female_FullBody.gltf"
ALBEDO = "T_Superhero_Female_Dark_BaseColor.png"

# --- Shape (metres, Blender's Z-up rest pose, before SCALE) ---------------------------------
SCALE = 1.05  # 1.77 m → 1.86 m: too tall
ARM_FROM_X = 0.15  # the arms start here (T-pose, along ±X)
ARM_AXIS = (0.055, 1.418)  # (y, z) of the arms' line
ARM_LENGTH = 1.13  # too long…
ARM_THIN = 0.8  # …and thin
TORSO_THIN = 0.88
NECK_EXTRA = 0.04
FINGERS = ("thumb_", "index_", "middle_", "ring_", "pinky_")

# --- Colours (linear RGB) -------------------------------------------------------------------
SKIN_DARK = (0.17, 0.17, 0.165)  # a dead pallor, a little grey-green in the shadows
SKIN_LIGHT = (0.56, 0.56, 0.52)
EYES = (0.62, 0.64, 0.6)  # milky
CLOTH = (0.5, 0.48, 0.41)  # off-white, yellowed
BLOUSE = (0.42, 0.41, 0.36)
BORDER = (0.2, 0.045, 0.03)  # a faded red border
MUD = (0.075, 0.055, 0.035)
HAIR = (0.012, 0.011, 0.01)
# Cloth share in Col's alpha (the runtime's wetness and roughness follow it).
SHARE_SKIN, SHARE_HAIR, SHARE_CLOTH = 0.0, 0.35, 1.0

# --- Skirt ----------------------------------------------------------------------------------
SKIRT_AROUND = 40
SKIRT_RINGS = 15
SKIRT_TOP_Z = 1.0  # the waist (before SCALE)
SKIRT_HEM_Z = 0.15
SKIRT_MARGIN = 0.035
SKIRT_FLARE = 0.08
SKIRT_HIP_SHARE = 0.3

# --- Hair -----------------------------------------------------------------------------------
HAIR_STRANDS = 150
HAIR_SEGMENTS = 12


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--in", dest="inputs", required=True)
    return p.parse_args(argv)


def hash01(*ints):
    """A fixed integer hash to [0, 1): deterministic variation without random."""
    h = 2166136261
    for i in ints:
        h = ((h ^ (i & 0xFFFFFFFF)) * 16777619) & 0xFFFFFFFF
        h ^= h >> 13
        h = (h * 1274126177) & 0xFFFFFFFF
    return (h & 0xFFFFFF) / float(0x1000000)


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def lerp3(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


# --- Import and prune -----------------------------------------------------------------------


def import_source(folder):
    bpy.ops.import_scene.gltf(
        filepath=os.path.join(folder, SOURCE), bone_heuristic="BLENDER", disable_bone_shape=True
    )
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.name not in ("Superhero_Female", "Eyes"):
            bpy.data.objects.remove(o)
    body = bpy.data.objects["Superhero_Female"]
    eyes = bpy.data.objects["Eyes"]
    return arm, body, eyes


def folded_into(name):
    """The bone a pruned bone's weights go to, or None to keep it."""
    side = name[-2:]
    if name.startswith(FINGERS):
        return "hand" + side
    if name.startswith("ball_leaf"):
        return "ball" + side
    return None


def prune_bones(arm, meshes):
    for obj in meshes:
        groups = {g.index: g.name for g in obj.vertex_groups}
        targets = {}
        for v in obj.data.vertices:
            moved = {}
            for g in v.groups:
                to = folded_into(groups[g.group])
                if to is not None and g.weight > 0:
                    moved[to] = moved.get(to, 0.0) + g.weight
            for to, w in moved.items():
                if to not in targets:
                    targets[to] = obj.vertex_groups.get(to) or obj.vertex_groups.new(name=to)
                targets[to].add([v.index], w, "ADD")
        for g in list(obj.vertex_groups):
            if folded_into(g.name) is not None:
                obj.vertex_groups.remove(g)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for b in list(arm.data.edit_bones):
        if folded_into(b.name) is not None:
            arm.data.edit_bones.remove(b)
    bpy.ops.object.mode_set(mode="OBJECT")


# --- Made wrong: the rest pose reshaped -----------------------------------------------------


def wrong(p):
    """Maps a rest-pose point (mesh vertex or bone end) to her shape."""
    x, y, z = p
    ax = abs(x)
    sign = 1.0 if x >= 0 else -1.0
    if z > 1.25:
        # Arms: longer from the shoulder out, thinner about their line.
        k = smoothstep(ARM_FROM_X - 0.01, ARM_FROM_X + 0.09, ax)
        if ax > ARM_FROM_X:
            x = sign * (ARM_FROM_X + (ax - ARM_FROM_X) * (1 + (ARM_LENGTH - 1) * k))
        thin = 1 + (ARM_THIN - 1) * k
        y = ARM_AXIS[0] + (y - ARM_AXIS[0]) * thin
        z = ARM_AXIS[1] + (z - ARM_AXIS[1]) * thin
    # Torso: narrower, fading in above the hips and out at the shoulders.
    band = smoothstep(0.92, 1.06, z) * (1 - smoothstep(1.42, 1.5, z))
    if ax < 0.22:
        x *= 1 + (TORSO_THIN - 1) * band * (1 - smoothstep(0.17, 0.22, ax))
    # Neck: longer (the head and everything above lifted).
    if ax < 0.2:
        z += NECK_EXTRA * smoothstep(1.47, 1.57, z)
    return Vector((x * SCALE, y * SCALE, z * SCALE))


def reshape(arm, meshes):
    for obj in meshes:
        for v in obj.data.vertices:
            v.co = wrong(v.co)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for b in arm.data.edit_bones:
        head, tail = wrong(b.head), wrong(b.tail)
        b.head, b.tail = head, tail
    bpy.ops.object.mode_set(mode="OBJECT")


# --- Colour ---------------------------------------------------------------------------------


def color_layer(obj):
    me = obj.data
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    return me.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")


def weight_of(obj, v, name):
    g = obj.vertex_groups.get(name)
    if g is None:
        return 0.0
    for e in v.groups:
        if e.group == g.index:
            return e.weight
    return 0.0


def bake_body_colors(body, eyes, albedo_path):
    """Skin from the albedo's luminance, drained pale; the blouse painted over the chest."""
    img = bpy.data.images.load(albedo_path)
    w, h = img.size
    px = [0.0] * (w * h * 4)
    img.pixels.foreach_get(px)
    me = body.data
    uv = me.uv_layers[0].data
    lums = []
    for loop in me.loops:
        u, v = uv[loop.index].uv
        ix = min(w - 1, max(0, int((u % 1.0) * w)))
        iy = min(h - 1, max(0, int((v % 1.0) * h)))
        o = (iy * w + ix) * 4
        lums.append(0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2])
    ordered = sorted(lums)
    lo = ordered[int(len(ordered) * 0.05)]
    hi = ordered[int(len(ordered) * 0.97)]
    col = color_layer(body)
    verts = me.vertices
    for loop, lum in zip(me.loops, lums):
        v = verts[loop.vertex_index]
        t = min(1.0, max(0.0, (lum - lo) / max(1e-4, hi - lo)))
        rgb = lerp3(SKIN_DARK, SKIN_LIGHT, t)
        share = SHARE_SKIN
        if is_blouse(body, v):
            # Keep a little of the folds' shading from the albedo.
            rgb = lerp3(tuple(c * 0.75 for c in BLOUSE), BLOUSE, 0.5 + 0.5 * t)
            share = SHARE_CLOTH
        col.data[loop.index].color = (*rgb, share)
    bpy.data.images.remove(img)
    ecol = color_layer(eyes)
    for loop in eyes.data.loops:
        ecol.data[loop.index].color = (*EYES, SHARE_SKIN)


def is_blouse(body, v):
    """In the source's rest pose (colours are baked before the reshape)."""
    x, _, z = v.co
    if z < 1.07 or z > 1.5:
        return False
    if weight_of(body, v, "neck_01") + weight_of(body, v, "Head") > 0.35:
        return False
    # Short sleeves, then bare arms.
    return abs(x) < 0.25


# --- Cloth and hair -------------------------------------------------------------------------


def body_bvh(objs):
    bm = bmesh.new()
    for o in objs:
        tmp = bmesh.new()
        tmp.from_mesh(o.data)
        tmp.transform(o.matrix_world)
        me = bpy.data.meshes.new("tmp")
        tmp.to_mesh(me)
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        tmp.free()
    bm.normal_update()
    tree = BVHTree.FromBMesh(bm)
    return tree, bm


def radius_profile(body):
    """Body's max horizontal radius per (ring, sector) about the pelvis axis."""
    top, hem = SKIRT_TOP_Z * SCALE, SKIRT_HEM_Z * SCALE
    rings = [top + (hem - top) * i / (SKIRT_RINGS - 1) for i in range(SKIRT_RINGS)]
    prof = [[0.0] * SKIRT_AROUND for _ in rings]
    cy = 0.03 * SCALE
    for v in body.data.vertices:
        x, y, z = v.co
        if z > top + 0.04 or z < hem - 0.04 or (z > 1.2 * SCALE):
            continue
        # The arms hang beside the skirt only once posed: in the rest pose they're up.
        th = math.atan2(x, -(y - cy)) % (2 * math.pi)
        r = math.hypot(x, y - cy)
        for i, rz in enumerate(rings):
            if abs(z - rz) < 0.06:
                for d in (-1, 0, 1):
                    j = (int(th / (2 * math.pi) * SKIRT_AROUND) + d) % SKIRT_AROUND
                    prof[i][j] = max(prof[i][j], r)
    # Hang from the hips: never narrower than the ring above; flare toward the hem.
    for i in range(1, len(rings)):
        for j in range(SKIRT_AROUND):
            prof[i][j] = max(prof[i][j], prof[i - 1][j])
    for i in range(len(rings)):
        smoothed = [
            (prof[i][(j - 1) % SKIRT_AROUND] + 2 * prof[i][j] + prof[i][(j + 1) % SKIRT_AROUND]) / 4
            for j in range(SKIRT_AROUND)
        ]
        prof[i] = smoothed
    return rings, prof, cy


def skirt_mesh(body):
    rings, prof, cy = radius_profile(body)
    top, hem = rings[0], rings[-1]
    bm = bmesh.new()
    grid = []
    colors = []
    for i, rz in enumerate(rings):
        row = []
        down = (top - rz) / (top - hem)
        for j in range(SKIRT_AROUND):
            th = 2 * math.pi * j / SKIRT_AROUND
            r = prof[i][j] + SKIRT_MARGIN * (0.4 + 0.6 * down) + SKIRT_FLARE * down * down
            # Front pleats (the sari's tuck at the navel falls in folds).
            front = max(0.0, math.cos(th))
            r += 0.012 * math.sin(th * 22) * front * front * smoothstep(0.1, 0.4, down)
            z = rz
            if i == len(rings) - 1:
                z += 0.05 * hash01(j, 7) * SCALE  # torn, uneven hem
            elif i == len(rings) - 2:
                z += 0.015 * hash01(j, 7) * SCALE
            row.append(bm.verts.new((r * math.sin(th), cy - r * math.cos(th), z)))
            # Mud up from the hem, the red border just above it.
            mud = smoothstep(0.75, 1.0, down) * (0.55 + 0.45 * hash01(j, i, 3))
            rgb = lerp3(CLOTH, MUD, mud)
            if i == len(rings) - 2:
                rgb = lerp3(BORDER, MUD, mud * 0.6)
            colors.append(rgb)
        grid.append(row)
    for i in range(len(rings) - 1):
        for j in range(SKIRT_AROUND):
            a, b = grid[i][j], grid[i][(j + 1) % SKIRT_AROUND]
            c, d = grid[i + 1][(j + 1) % SKIRT_AROUND], grid[i + 1][j]
            bm.faces.new((a, d, c, b))
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new("Skirt")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Skirt", me)
    bpy.context.scene.collection.objects.link(obj)
    col = color_layer(obj)
    for loop in me.loops:
        col.data[loop.index].color = (*colors[loop.vertex_index], SHARE_CLOTH)
    skirt_weights(obj)
    return obj


def skirt_weights(obj):
    s = SCALE
    groups = {n: obj.vertex_groups.new(name=n) for n in ("pelvis", "thigh_l", "thigh_r", "calf_l", "calf_r")}
    for v in obj.data.vertices:
        x, _, z = v.co
        # The hips carry a share of the whole skirt, so it doesn't split round the legs like trousers.
        wp = max(SKIRT_HIP_SHARE, smoothstep(0.8 * s, 0.98 * s, z))
        legs = 1 - wp
        side = smoothstep(-0.1 * s, 0.1 * s, x)  # +X is her left
        calf = 0.25 * smoothstep(0.55 * s, 0.2 * s, z)
        for name, w in (
            ("pelvis", wp),
            ("thigh_l", legs * side * (1 - calf)),
            ("thigh_r", legs * (1 - side) * (1 - calf)),
            ("calf_l", legs * side * calf),
            ("calf_r", legs * (1 - side) * calf),
        ):
            if w > 1e-3:
                groups[name].add([v.index], w, "REPLACE")


def catmull(points, n):
    out = []
    for i in range(n):
        t = i / (n - 1) * (len(points) - 1)
        k = min(int(t), len(points) - 2)
        f = t - k
        p0 = points[max(k - 1, 0)]
        p1, p2 = points[k], points[k + 1]
        p3 = points[min(k + 2, len(points) - 1)]
        f2, f3 = f * f, f * f * f
        out.append(
            0.5
            * (
                2 * p1
                + (p2 - p0) * f
                + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2
                + (3 * p1 - p0 - 3 * p2 + p3) * f3
            )
        )
    return out


def onto(tree, p, off):
    """The nearest surface point pushed `off` out along its normal (or p if nothing is near)."""
    hit = tree.find_nearest(p)
    if hit[0] is None:
        return p
    loc, n = hit[0], hit[1]
    if (p - loc).dot(n) < 0:
        n = -n if (p - loc).length > 0.05 else n
    return loc + n.normalized() * off


def pallu_mesh(tree):
    """From the right of the waist across the chest, over the left shoulder, down the back."""
    s = SCALE
    path = [
        Vector(p) * s
        for p in (
            (-0.14, -0.1, 0.99),
            (-0.07, -0.15, 1.15),
            (0.03, -0.15, 1.3),
            (0.11, -0.1, 1.44),
            (0.14, 0.0, 1.5),
            (0.13, 0.11, 1.42),
            (0.11, 0.15, 1.22),
            (0.1, 0.17, 1.0),
            (0.09, 0.22, 0.7),
            (0.08, 0.25, 0.5),
        )
    ]
    n = 44
    across = 4
    centre = catmull(path, n)
    bm = bmesh.new()
    rows = []
    colors = []
    for i, c in enumerate(centre):
        t = i / (n - 1)
        tangent = (centre[min(i + 1, n - 1)] - centre[max(i - 1, 0)]).normalized()
        hit = tree.find_nearest(c)
        normal = hit[1].normalized() if hit[0] is not None else Vector((0, 0, 1))
        side = tangent.cross(normal).normalized()
        # Gathered at the shoulder, wider over the chest and down the back.
        half = (0.05 + 0.1 * abs(t - 0.42) * 2.2) * s
        row = []
        for k in range(across):
            u = k / (across - 1) * 2 - 1
            p = onto(tree, c + side * u * half, 0.03 * s)
            if t > 0.75:  # hanging behind, off the body a little
                p = p + Vector((0, 0.02 * (t - 0.75) * 4, 0)) * s
            row.append(bm.verts.new(p))
            edge = abs(u) > 0.99
            colors.append(BORDER if edge else lerp3(CLOTH, MUD, 0.25 * t * hash01(i, k, 5)))
        rows.append(row)
    for i in range(n - 1):
        for k in range(across - 1):
            bm.faces.new((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]))
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new("Pallu")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Pallu", me)
    bpy.context.scene.collection.objects.link(obj)
    col = color_layer(obj)
    for loop in me.loops:
        col.data[loop.index].color = (*colors[loop.vertex_index], SHARE_CLOTH)
    return obj


def copy_weights(dst, sources):
    """Each vertex of dst takes the weights of the nearest vertex among the sources."""
    entries = []
    for o in sources:
        names = {g.index: g.name for g in o.vertex_groups}
        for v in o.data.vertices:
            entries.append((o.matrix_world @ v.co, {names[g.group]: g.weight for g in v.groups}))
    kd = KDTree(len(entries))
    for i, (p, _) in enumerate(entries):
        kd.insert(p, i)
    kd.balance()
    groups = {}
    for v in dst.data.vertices:
        _, idx, _ = kd.find(dst.matrix_world @ v.co)
        for name, w in entries[idx][1].items():
            if w <= 1e-3:
                continue
            g = groups.get(name) or dst.vertex_groups.new(name=name)
            groups[name] = g
            g.add([v.index], w, "REPLACE")


def head_frame(body):
    pts = [v.co for v in body.data.vertices if weight_of(body, v, "Head") > 0.95]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return (lo + hi) / 2, (hi - lo) / 2


def hair_mesh(tree, centre, radii):
    """Ribbon strands from the scalp: over the face to the chest, down the back to the waist."""
    s = SCALE
    bm = bmesh.new()
    colors = []
    weights = []  # per vertex: Head share
    golden = math.pi * (3 - math.sqrt(5))
    made = 0
    i = 0
    while made < HAIR_STRANDS and i < HAIR_STRANDS * 4:
        i += 1
        zc = 1 - (i + 0.5) / (HAIR_STRANDS * 2.2)
        rho = math.sqrt(max(0.0, 1 - zc * zc))
        d = Vector((math.cos(golden * i) * rho, math.sin(golden * i) * rho, zc))
        if d.z < -0.15:
            continue
        front = -d.y  # +1 straight ahead (−Y)
        if front > 0.55 and d.z < 0.3:
            continue  # the face: no roots on it
        made += 1
        root = centre + Vector((d.x * radii.x, d.y * radii.y, d.z * radii.z)) * 1.03
        length = (0.42 if front > 0.35 else 0.62 + 0.22 * hash01(i, 1)) * s
        width = (0.022 + 0.018 * hash01(i, 2)) * s
        pts = []
        p = root.copy()
        step = length / HAIR_SEGMENTS
        out = Vector((d.x, d.y, max(d.z, 0.0))).normalized()
        for k in range(HAIR_SEGMENTS + 1):
            pts.append(p.copy())
            fall = smoothstep(0.0, 0.35, k / HAIR_SEGMENTS)
            dirn = (out * (1 - fall) * 0.6 + Vector((0, 0, -1)) * (0.4 + 0.6 * fall)).normalized()
            p = p + dirn * step
            # Keep off the face and body (wet hair lies on them).
            hit = tree.find_nearest(p)
            if hit[0] is not None:
                n = hit[1].normalized()
                gap = (p - hit[0]).dot(n)
                if gap < 0.012 * s:
                    p = hit[0] + n * 0.012 * s
            # Strands in front stay in front of the face.
            if front > 0.35 and p.z > centre.z - radii.z * 1.6:
                p.y = min(p.y, centre.y - radii.y - 0.012 * s)
        row = []
        for k, c in enumerate(pts):
            t = k / HAIR_SEGMENTS
            tangent = (pts[min(k + 1, HAIR_SEGMENTS)] - pts[max(k - 1, 0)]).normalized()
            radial = Vector((c.x - centre.x, c.y - centre.y, 0))
            if radial.length < 1e-4:
                radial = Vector((d.x, d.y, 0)) if Vector((d.x, d.y)).length > 1e-3 else Vector((1, 0, 0))
            side = tangent.cross(radial.normalized()).normalized()
            half = width * (1 - 0.7 * t)
            row.append((bm.verts.new(c + side * half), bm.verts.new(c - side * half)))
            shade = 0.7 + 0.6 * hash01(i, k, 9)
            colors.extend([tuple(h * shade for h in HAIR)] * 2)
            # Hair on the head and over the face turns with the head; the long back hair hangs
            # from the shoulders.
            below = centre.z - radii.z * (2.2 if front > 0.35 else 0.9)
            share = 1 - smoothstep(below, below - 0.3 * s, c.z)
            weights.extend([share] * 2)
        for k in range(HAIR_SEGMENTS):
            a, b = row[k]
            c2, d2 = row[k + 1]
            bm.faces.new((a, b, d2, c2))
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new("Hair")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Hair", me)
    bpy.context.scene.collection.objects.link(obj)
    col = color_layer(obj)
    for loop in me.loops:
        col.data[loop.index].color = (*colors[loop.vertex_index], SHARE_HAIR)
    head = obj.vertex_groups.new(name="Head")
    spine = obj.vertex_groups.new(name="spine_03")
    for v in obj.data.vertices:
        w = weights[v.index]
        if w > 1e-3:
            head.add([v.index], w, "REPLACE")
        if w < 1 - 1e-3:
            spine.add([v.index], 1 - w, "REPLACE")
    return obj


# --- Assemble and export --------------------------------------------------------------------


def material(name, double_sided):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    attr = m.node_tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    m.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.8
    bsdf.inputs["Metallic"].default_value = 0.0
    m.use_backface_culling = not double_sided
    return m


def join(objs, name, arm, mat):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    me = obj.data
    # glTF's COLOR_0 drops the alpha (Blender exports it as VEC3), so the cloth share goes out as
    # its own vertex attribute (`_SHARE`, three's `_share`).
    col = me.color_attributes["Col"]
    share = me.attributes.new(name="_share", type="FLOAT", domain="POINT")
    for loop in me.loops:
        share.data[loop.vertex_index].value = col.data[loop.index].color[3]
    for uvl in list(me.uv_layers):
        me.uv_layers.remove(uvl)
    me.materials.clear()
    me.materials.append(mat)
    for poly in me.polygons:
        poly.material_index = 0
    obj.parent = arm
    for mod in list(obj.modifiers):
        obj.modifiers.remove(mod)
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    return obj


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm, body, eyes = import_source(args.inputs)
    prune_bones(arm, [body, eyes])
    bake_body_colors(body, eyes, os.path.join(args.inputs, ALBEDO))
    reshape(arm, [body, eyes])
    tree, bm = body_bvh([body])
    skirt = skirt_mesh(body)
    tree2, bm2 = body_bvh([body, skirt])
    pallu = pallu_mesh(tree2)
    copy_weights(pallu, [body, skirt])
    centre, radii = head_frame(body)
    hair = hair_mesh(tree, centre, radii)
    bm.free()
    bm2.free()
    join([body, eyes], "Body", arm, material("skin", False))
    join([skirt, pallu, hair], "Drape", arm, material("drape", True))
    for img in list(bpy.data.images):
        bpy.data.images.remove(img)
    bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_animations=False,
        export_morph=False,
        export_texcoords=False,
        export_materials="EXPORT",
        export_vertex_color="MATERIAL",
        export_attributes=True,
        use_selection=False,
    )


if __name__ == "__main__":
    main()

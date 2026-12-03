"""The Vetala's body in two still poses (BUILD_PLAN P17.2, GDD §3, §4 Nights 4–5, §8.5).

Composes `mdl/vetala-hang-01` and `mdl/vetala-cling-01` from Quaternius's Universal Base Characters
`Superhero_Male_FullBody` (CC0; fetched by `pnpm assets:fetch` into `--in`, the same pinned mirror
as the Chudail's base): "an upside-down, bat-still shape among the banyan's aerial roots, too many
joints, a radio-static face". It is never seen moving, so each pose is posed on the source's rig
and applied: a static mesh, no skin.
  - made wrong in the rest pose: about 2.3 m long, the forearms and shins far too long with an extra
    joint in each (a bone of its own halfway down, bent where no joint should be), long hooked
    fingers and toes, a long neck;
  - emaciated: a narrow torso, ribs standing out, a spine of knuckles down the back, the belly
    sunk under the ribs, stick limbs;
  - ash-grey-blue skin in vertex colours, darker in the grooves and at the extremities (the damp
    sheen is the material's low roughness); a scrap of grey cloth at the hips; no hair;
  - the face a smooth featureless oval, its own mesh with its own material (`vetala-face`, planar
    UVs over the oval) for the runtime's static; the source's features pushed in behind it.
Poses (`--pose`):
  hang:  upside down, hanging by its feet hooked over a branch; the origin at the hooked feet (the
         top), the body hanging down −Y (glTF), arms folded across the chest like a bat's wings,
         the head at the bottom lifted a little and turned to its front (+Z).
  cling: splayed like a spider on a vertical lattice face (glTF +Z out from the face), fingers and
         toes hooked round its members, the head turned ~120° to look back over its shoulder along
         +Z; the origin at the chest's contact with the face.
Two meshes, materials `vetala-skin` and `vetala-face`; ≤ 9k triangles (decimated). Deterministic:
fixed names, no randomness (variation from a fixed integer hash).

Run: scripts/blender/run.sh scripts/blender/vetala.py out.glb --in <downloads> --pose hang
"""

import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

SOURCE = "Superhero_Male_FullBody.gltf"
BODY = "SuperHero_Male"
FINGERS = ("index_", "middle_", "ring_", "pinky_", "thumb_")

# --- Shape (metres, Blender's Z-up rest pose: front −Y, its left +X) --------------------------
# Source landmarks (the rig's rest heads): shoulder, elbow, wrist along ±X at z ≈ 1.456; hip,
# knee, ankle down ±0.114 x.
SHOULDER_X, ELBOW_X, WRIST_X = 0.212, 0.463, 0.706
ARM_Z, ARM_Y = 1.456, 0.068
HIP_Z, KNEE_Z, ANKLE_Z = 0.971, 0.542, 0.086
LEG_X, LEG_Y = 0.114, 0.05
UPPERARM_LONG = 1.18
FOREARM_LONG = 1.6  # the extra joint halves it
HAND_LONG = 1.5  # long fingers
THIGH_LONG = 1.1
SHIN_LONG = 1.45
TOES_LONG = 1.7
ARM_THIN = 0.62
LEG_THIN = 0.66
TORSO_THIN = 0.8
NECK_EXTRA = 0.06
SCALE = 1.1  # ≈ 2.3 m from crown to sole once lengthened
RIB0, RIB_M = 1.15, 0.055  # the ribs' rings: the first one's height, their spacing
MAX_TRIS = 8600

# --- Colours (linear RGB) -----------------------------------------------------------------------
SKIN = (0.105, 0.12, 0.135)  # ash-grey-blue
SKIN_RIDGE = (0.175, 0.19, 0.205)
SKIN_GROOVE = (0.04, 0.045, 0.055)
SKIN_TIPS = (0.03, 0.032, 0.04)  # fingers and toes gone dark
CLOTH = (0.1, 0.095, 0.088)
CLOTH_DARK = (0.05, 0.045, 0.04)
FACE = (0.62, 0.62, 0.6)  # the oval (the runtime paints static over it)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--in", dest="inputs", required=True)
    p.add_argument("--pose", choices=("hang", "cling"), required=True)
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


# --- Import -------------------------------------------------------------------------------------


def import_source(folder):
    bpy.ops.import_scene.gltf(
        filepath=os.path.join(folder, SOURCE), bone_heuristic="BLENDER", disable_bone_shape=True
    )
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.name != BODY:
            bpy.data.objects.remove(o)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    for img in list(bpy.data.images):
        bpy.data.images.remove(img)
    return arm, bpy.data.objects[BODY]


def weight_of(obj, v, name):
    g = obj.vertex_groups.get(name)
    if g is None:
        return 0.0
    for e in v.groups:
        if e.group == g.index:
            return e.weight
    return 0.0


# --- Made wrong: the rest pose reshaped ------------------------------------------------------


def along_arm(ax):
    """Distance from the centreline along a T-posed arm, lengthened piece by piece."""
    if ax <= SHOULDER_X:
        return ax
    upper = SHOULDER_X + (min(ax, ELBOW_X) - SHOULDER_X) * UPPERARM_LONG
    if ax <= ELBOW_X:
        return upper
    fore = upper + (min(ax, WRIST_X) - ELBOW_X) * FOREARM_LONG
    if ax <= WRIST_X:
        return fore
    return fore + (ax - WRIST_X) * HAND_LONG


def below_hip(d):
    """Distance below the hip down a leg, lengthened piece by piece."""
    thigh = HIP_Z - KNEE_Z
    shin = KNEE_Z - ANKLE_Z
    if d <= thigh:
        return d * THIGH_LONG
    if d <= thigh + shin:
        return thigh * THIGH_LONG + (d - thigh) * SHIN_LONG
    return thigh * THIGH_LONG + shin * SHIN_LONG + (d - thigh - shin)


def wrong(p, skin=True):
    """Maps a rest-pose point (a vertex, or a bone end with `skin` False) to its shape."""
    x, y, z = p
    ax = abs(x)
    sign = 1.0 if x >= 0 else -1.0
    arm = smoothstep(SHOULDER_X - 0.02, SHOULDER_X + 0.06, ax) * smoothstep(1.25, 1.33, z)
    if arm > 0:
        # Arms: longer from the shoulder out, thin about their line (the hands less so).
        nx = along_arm(ax)
        x = sign * (ax + (nx - ax) * arm)
        if skin:
            k = arm * (1 - 0.45 * smoothstep(WRIST_X - 0.02, WRIST_X + 0.04, ax))
            thin = 1 + (ARM_THIN - 1) * k
            y = ARM_Y + (y - ARM_Y) * thin
            z = ARM_Z + (z - ARM_Z) * thin
    elif z < HIP_Z:
        # Legs: longer below the hip, stick-thin about their line; long toes.
        leg = smoothstep(0.02, 0.07, ax)
        d = HIP_Z - z
        z = HIP_Z - (d + (below_hip(d) - d) * leg)
        if skin:
            k = leg * smoothstep(0.0, 0.18, d)
            thin = 1 + (LEG_THIN - 1) * k
            x = sign * (LEG_X + (ax - LEG_X) * thin)
            y = LEG_Y + (y - LEG_Y) * thin
        if p[2] < 0.1 and y < -0.05:
            y = -0.05 + (y + 0.05) * TOES_LONG
    if skin and arm < 1 and HIP_Z - 0.06 < p[2] < 1.52:
        # The torso: narrow, a belly sunk under the ribs, ribs standing out, a spine of knuckles.
        z0 = p[2]
        band = smoothstep(HIP_Z - 0.06, HIP_Z + 0.05, z0) * (1 - smoothstep(1.44, 1.52, z0))
        x *= 1 + (TORSO_THIN - 1) * band * (1 - arm)
        if y < 0.02:
            belly = smoothstep(0.93, 1.08, z0) * (1 - smoothstep(1.12, 1.22, z0))
            y *= 1 - 0.5 * belly
            # A flat, starved chest.
            y *= 1 - 0.2 * smoothstep(1.28, 1.34, z0) * (1 - smoothstep(1.44, 1.5, z0))
            ribs = smoothstep(1.15, 1.19, z0) * (1 - smoothstep(1.41, 1.45, z0))
            # Rib rings slope down toward the front; the sternum stays flat.
            slope = z0 + 0.06 * smoothstep(0.02, -0.12, y)
            wave = math.sin(2 * math.pi * (slope - RIB0) / RIB_M)
            side = smoothstep(0.012, 0.05, abs(x))
            r = 1 - 0.08 * ribs + 0.06 * ribs * side * wave
            x *= r
            y *= r
        elif abs(x) < 0.035 and y > 0.04:
            knuckle = max(0.0, math.cos(2 * math.pi * (z0 - 0.98) / 0.05))
            y += 0.01 * knuckle * (1 - smoothstep(0.0, 0.035, abs(x)))
    if ax < 0.2 and p[2] > 1.48:
        z += NECK_EXTRA * smoothstep(1.48, 1.6, p[2])
    return Vector((x, y, z))


def reshape(arm, body):
    for v in body.data.vertices:
        v.co = wrong(v.co)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for b in arm.data.edit_bones:
        head, tail = wrong(b.head, False), wrong(b.tail, False)
        b.head, b.tail = head, tail
    bpy.ops.object.mode_set(mode="OBJECT")


def extra_joints(arm, body):
    """A bone halfway down each forearm and shin, taking the weights below it: a joint where none
    should be. The hand (or the foot) hangs from it."""
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    splits = []
    for side in ("l", "r"):
        for upper, lower in ((f"lowerarm_{side}", f"hand_{side}"), (f"calf_{side}", f"foot_{side}")):
            a = eb[upper]
            mid = (a.head + a.tail) / 2
            extra = eb.new(f"{upper}_x")
            extra.head, extra.tail = mid, a.tail.copy()
            extra.roll = a.roll
            extra.parent = a
            a.tail = mid
            eb[lower].parent = extra
            eb[lower].use_connect = False
            splits.append((upper, f"{upper}_x", a.head.copy(), mid.copy(), extra.tail.copy()))
    bpy.ops.object.mode_set(mode="OBJECT")
    groups = {g.index: g.name for g in body.vertex_groups}
    for upper, extra, head, mid, tail in splits:
        g_up = body.vertex_groups[upper]
        g_x = body.vertex_groups.new(name=extra)
        axis = (tail - head).normalized()
        at = (mid - head).dot(axis)
        for v in body.data.vertices:
            w = 0.0
            for e in v.groups:
                if groups.get(e.group) == upper:
                    w = e.weight
            if w <= 0:
                continue
            t = smoothstep(at - 0.035, at + 0.035, (v.co - head).dot(axis))
            if t <= 0:
                continue
            g_x.add([v.index], w * t, "REPLACE")
            if t >= 1:
                g_up.remove([v.index])
            else:
                g_up.add([v.index], w * (1 - t), "REPLACE")


# --- Colour -------------------------------------------------------------------------------------


def color_layer(obj):
    me = obj.data
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    return me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")


def paint_skin(body, source):
    """Ash-grey-blue, lighter on the ribs' and spine's ridges, darker in their grooves, the
    fingers and toes darker still, mottled. Ridges come from the source (rest-pose) positions."""
    col = color_layer(body)
    for v, p in zip(body.data.vertices, source):
        x, y, z = p
        rgb = SKIN
        mottle = hash01(int(x * 60) + 97, int(y * 60) + 31, int(z * 60) + 7)
        rgb = lerp3(rgb, SKIN_GROOVE, 0.25 * mottle)
        if y < 0.02 and 1.16 < z < 1.44 and abs(x) > 0.02:
            slope = z + 0.06 * smoothstep(0.02, -0.12, y)
            wave = math.sin(2 * math.pi * (slope - RIB0) / RIB_M)
            rgb = lerp3(rgb, SKIN_RIDGE, max(0.0, wave) * 0.7) if wave > 0 else lerp3(rgb, SKIN_GROOVE, -wave * 0.7)
        if 0.98 < z < 1.16 and y < 0:
            rgb = lerp3(rgb, SKIN_GROOVE, 0.35)  # the sunk belly in shadow
        tips = max(
            smoothstep(WRIST_X + 0.05, WRIST_X + 0.15, abs(x)) * smoothstep(1.3, 1.36, z),
            smoothstep(0.1, 0.03, z),
        )
        rgb = lerp3(rgb, SKIN_TIPS, 0.8 * tips)
        col.data[v.index].color = (*rgb, 1.0)


# --- The face ----------------------------------------------------------------------------------


def smooth_torso(body):
    """Melts the source's sculpted chest and belly muscles before the ribs are cut into it."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    verts = [
        v
        for v in bm.verts
        if HIP_Z + 0.02 < v.co.z < 1.46 and v.co.y < 0.04 and abs(v.co.x) < 0.17
    ]
    for _ in range(8):
        bmesh.ops.smooth_vert(bm, verts=verts, factor=0.6, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(body.data)
    bm.free()


# The face oval in the source's coordinates (chin z ≈ 1.565, nose tip y −0.115 at z 1.64, brow
# 1.76, ears ±0.09): the front of an ellipsoid round the face.
FACE_C = Vector((0.0, -0.004, 1.668))
FACE_R = Vector((0.08, 0.122, 0.108))


def face_oval(body):
    """A smooth, featureless oval over the face (the front cap of an ellipsoid), the head's own
    features (nose, brows, lips) pushed in behind it and the ears flattened. Built in the source's
    rest coordinates, before the reshape. Returns the oval's object (planar UVs over it)."""
    c, r = FACE_C, FACE_R
    for v in body.data.vertices:
        p = v.co
        if p.z < 1.545 or p.z > 1.8:
            continue
        # Ears pressed flat to the skull.
        if 1.6 < p.z < 1.74 and abs(p.x) > 0.068 and p.y > -0.03:
            p.x = math.copysign(0.068 + (abs(p.x) - 0.068) * 0.25, p.x)
        if p.y > c.y - 0.01 or abs(p.x) > 0.095:
            continue
        q = Vector(((p.x - c.x) / r.x, (p.y - c.y) / r.y, (p.z - c.z) / r.z))
        if q.length > 0.975 and abs(q.x) < 1.0 and abs(q.z) < 1.0:
            v.co = c + Vector((q.x * r.x, q.y * r.y, q.z * r.z)) * (0.975 / q.length)
    # The cap: the ellipsoid's front half (to 80° each side in plan, ±84° in elevation).
    bm = bmesh.new()
    rows, cols = 10, 14
    grid = []
    for i in range(rows + 1):
        el = math.radians(-84 + 168 * i / rows)  # bottom to top
        row = []
        for j in range(cols + 1):
            az = math.radians(-80 + 160 * j / cols)  # its right to its left, through the front
            d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
            row.append(bm.verts.new(c + Vector((d.x * r.x, d.y * r.y, d.z * r.z)) * 1.004))
        grid.append(row)
    for i in range(rows):
        for j in range(cols):
            bm.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
    for f in bm.faces:
        f.smooth = True
    me = bpy.data.meshes.new("VetalaFace")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("VetalaFace", me)
    bpy.context.scene.collection.objects.link(obj)
    uv = me.uv_layers.new(name="UVMap")
    for loop in me.loops:
        p = me.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = (0.5 + (p.x - c.x) / (2 * r.x), 0.5 + (p.z - c.z) / (2 * r.z))
    col = color_layer(obj)
    for v in me.vertices:
        col.data[v.index].color = (*FACE, 1.0)
    head = obj.vertex_groups.new(name="Head")
    head.add([v.index for v in me.vertices], 1.0, "REPLACE")
    return obj


# --- The cloth --------------------------------------------------------------------------------


def loincloth(body):
    """A scrap of grey cloth wrapped round the hips, close to the body, its hem torn."""
    from mathutils.bvhtree import BVHTree

    bm_body = bmesh.new()
    bm_body.from_mesh(body.data)
    tree = BVHTree.FromBMesh(bm_body)
    bm = bmesh.new()
    around, rings = 40, 4
    top, hem = HIP_Z + 0.03, HIP_Z - 0.09
    grid = []
    colors = []
    for i in range(rings):
        z = top + (hem - top) * i / (rings - 1)
        row = []
        for j in range(around):
            th = 2 * math.pi * j / around
            d = Vector((math.sin(th), -math.cos(th), 0.0))
            zz = z
            if i == rings - 1:
                zz += 0.035 * hash01(j, 11)  # torn
            # The body's surface along the ray from the axis, a little off it.
            origin = Vector((0.0, 0.02, zz))
            hit = tree.ray_cast(origin + d * 0.5, -d, 0.6)
            if hit[0] is not None:
                p = hit[0] + d * 0.007
            else:
                p = origin + d * 0.13
            row.append(bm.verts.new(p))
            colors.append(lerp3(CLOTH, CLOTH_DARK, 0.25 * hash01(j // 3, i, 5) + 0.5 * i / (rings - 1)))
        grid.append(row)
    for i in range(rings - 1):
        for j in range(around):
            a, b = grid[i][j], grid[i][(j + 1) % around]
            c, d2 = grid[i + 1][(j + 1) % around], grid[i + 1][j]
            bm.faces.new((a, d2, c, b))
    for f in bm.faces:
        f.smooth = True
    bm_body.free()
    me = bpy.data.meshes.new("Cloth")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("Cloth", me)
    bpy.context.scene.collection.objects.link(obj)
    col = color_layer(obj)
    for v in me.vertices:
        col.data[v.index].color = (*colors[v.index], 1.0)
    copy_weights(obj, body)
    return obj


def copy_weights(dst, src):
    """Each vertex of dst takes the weights of src's nearest vertex."""
    names = {g.index: g.name for g in src.vertex_groups}
    kd = KDTree(len(src.data.vertices))
    for v in src.data.vertices:
        kd.insert(v.co, v.index)
    kd.balance()
    groups = {}
    for v in dst.data.vertices:
        _, idx, _ = kd.find(v.co)
        for e in src.data.vertices[idx].groups:
            if e.weight <= 1e-3:
                continue
            name = names[e.group]
            g = groups.get(name) or dst.vertex_groups.new(name=name)
            groups[name] = g
            g.add([v.index], e.weight, "REPLACE")


# --- Posing ------------------------------------------------------------------------------------


def turn(arm, name, axis, deg):
    """Turns a bone (and so everything below it) about its head, about an armature-space axis."""
    pb = arm.pose.bones[name]
    head = pb.head.copy()
    m = Matrix.Translation(head) @ Matrix.Rotation(math.radians(deg), 4, Vector(axis)) @ Matrix.Translation(-head)
    pb.matrix = m @ pb.matrix
    bpy.context.view_layer.update()


X, Y, Z = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)


def curl_hands(arm, deg, thumb):
    """Curls every finger toward the palm (down, in the T-pose) by `deg` a joint: a hook."""
    for side, s in (("l", 1), ("r", -1)):
        for f in FINGERS:
            for k in (1, 2, 3):
                name = f"{f}0{k}_{side}"
                if name not in arm.pose.bones:
                    continue
                if f == "thumb_":
                    turn(arm, name, X, -s * thumb * (0.6 if k == 1 else 1.0))
                else:
                    turn(arm, name, Y, s * deg * (0.8 if k == 1 else 1.1))


def pose_hang(arm):
    """Upright terms (front −Y, its left +X); flipped upside down afterwards."""
    curl_hands(arm, 34, 30)
    for side, s in (("l", 1), ("r", -1)):
        # Toes curled under, the ankle bent up: feet hooked over the branch once flipped.
        turn(arm, f"ball_{side}", X, -70)
        turn(arm, f"foot_{side}", X, 25)
        # The shins' extra joint kinks backward: wrong even at rest.
        turn(arm, f"calf_{side}_x", X, -26)
        turn(arm, f"calf_{side}", X, 14)
        turn(arm, f"thigh_{side}", Y, s * 1.5)
    # Arms folded across the chest like a bat's wings: upper arms down the sides and a little
    # forward, forearms folded up across the chest, the extra joint bent on toward the far shoulder.
    for side, s, fwd in (("l", 1, -24), ("r", -1, -14)):
        turn(arm, f"upperarm_{side}", Y, s * 84)
        turn(arm, f"upperarm_{side}", X, fwd)
        turn(arm, f"lowerarm_{side}", X, -118)
        turn(arm, f"lowerarm_{side}", Z, -s * 52)
        turn(arm, f"lowerarm_{side}_x", X, -38)
        turn(arm, f"lowerarm_{side}_x", Z, -s * 30)
        turn(arm, f"hand_{side}", X, -30)
    # The neck curls forward (the head lifts toward its front once flipped), the face held level.
    turn(arm, "spine_03", X, 6)
    turn(arm, "neck_01", X, 24)
    turn(arm, "Head", X, -12)


def pose_cling(arm):
    """Upright terms (front −Y toward the face it clings to); turned to face it afterwards."""
    curl_hands(arm, 50, 40)
    for side, s in (("l", 1), ("r", -1)):
        # Arms splayed up and out across the face, the elbows bent up within it, the extra joint
        # kinked toward the face so the hooked hands reach its members.
        turn(arm, f"upperarm_{side}", Y, -s * 32)
        turn(arm, f"upperarm_{side}", Z, -s * 8)
        turn(arm, f"lowerarm_{side}", Y, -s * 38)
        turn(arm, f"lowerarm_{side}_x", Z, -s * 30)
        turn(arm, f"lowerarm_{side}_x", Y, s * 22)
        turn(arm, f"hand_{side}", Z, -s * 28)
        # Legs splayed like a frog's on a wall: thighs out to the sides, the shins bent down
        # within the face, their extra joint kinked toward it, the toes hooked.
        turn(arm, f"thigh_{side}", Y, -s * 64)
        turn(arm, f"thigh_{side}", X, 10)
        turn(arm, f"calf_{side}", Y, s * 78)
        turn(arm, f"calf_{side}_x", X, -30)
        turn(arm, f"calf_{side}_x", Y, -s * 18)
        turn(arm, f"foot_{side}", X, 20)
        turn(arm, f"ball_{side}", X, -60)
    # The back arched off the face a little, the head wrung round ~120° to look over its left
    # shoulder, behind it.
    turn(arm, "spine_02", X, -6)
    turn(arm, "neck_01", Z, 55)
    turn(arm, "Head", Z, 65)
    turn(arm, "Head", X, -8)


def apply_pose(arm, meshes):
    for obj in meshes:
        for mod in list(obj.modifiers):
            obj.modifiers.remove(mod)
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier=mod.name)
        mw = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = mw
        obj.vertex_groups.clear()


def decimate(obj, target):
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if tris <= target:
        return
    mod = obj.modifiers.new("Decimate", "DECIMATE")
    mod.ratio = target / tris
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def transform(objs, m):
    for o in objs:
        o.data.transform(m)
        o.data.update()


# --- Assemble and export ------------------------------------------------------------------------


def material(name, roughness, double_sided=False):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    attr = m.node_tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    m.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    m.use_backface_culling = not double_sided
    return m


def join(objs, name, mat):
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
    me.materials.clear()
    me.materials.append(mat)
    for poly in me.polygons:
        poly.material_index = 0
    return obj


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm, body = import_source(args.inputs)
    source = [v.co.copy() for v in body.data.vertices]
    paint_skin(body, source)
    smooth_torso(body)
    face = face_oval(body)
    reshape(arm, body)
    for v in face.data.vertices:
        v.co = wrong(v.co)
    extra_joints(arm, body)
    cloth = loincloth(body)
    for mod in list(body.modifiers):
        body.modifiers.remove(mod)
    for uvl in list(body.data.uv_layers):
        body.data.uv_layers.remove(uvl)
    decimate(body, MAX_TRIS - 400)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    (pose_hang if args.pose == "hang" else pose_cling)(arm)
    bpy.ops.object.mode_set(mode="OBJECT")
    parts = [body, cloth, face]
    apply_pose(arm, parts)
    bpy.data.objects.remove(arm)
    transform(parts, Matrix.Scale(SCALE, 4))
    if args.pose == "hang":
        # Upside down (about Y, so the front stays −Y: glTF +Z); the origin at the hooked feet:
        # between them, at their highest point less a branch's half-thickness of hooked toes.
        transform(parts, Matrix.Rotation(math.pi, 4, "Y"))
        feet = [v.co for v in body.data.vertices if v.co.z > max(p.co.z for p in body.data.vertices) - 0.35]
        top = max(p.z for p in feet)
        cy = sum(p.y for p in feet) / len(feet)
        transform(parts, Matrix.Translation((0.0, -cy, -(top - 0.06))))
    else:
        # Facing the lattice (Blender +Y, glTF −Z): its back out along glTF +Z; the origin where its
        # chest touches the face (the sternum's front), the face the plane y = 0.
        transform(parts, Matrix.Rotation(math.pi, 4, "Z"))
        chest = [v.co for v in body.data.vertices if abs(v.co.x) < 0.06 and 1.2 * SCALE < v.co.z < 1.45 * SCALE]
        front = max(chest, key=lambda p: p.y)
        transform(parts, Matrix.Translation((-front.x, -front.y, -front.z)))
        # Not quite upright on the face: a wrong tilt about its normal through the chest.
        transform(parts, Matrix.Rotation(math.radians(14), 4, "Y"))
    skin = join([body, cloth], "Vetala", material("vetala-skin", 0.32))
    join([face], "VetalaFace", material("vetala-face", 0.5))
    tris = sum(len(p.vertices) - 2 for o in (skin, bpy.data.objects["VetalaFace"]) for p in o.data.polygons)
    print(f"vetala {args.pose}: {tris} triangles")
    bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_skins=False,
        export_animations=False,
        export_morph=False,
        export_texcoords=True,
        export_materials="EXPORT",
        export_vertex_color="MATERIAL",
        use_selection=False,
    )


if __name__ == "__main__":
    main()

"""Sharda behind the studio glass (BUILD_PLAN P17.4, GDD §3, §4 Night 4's memory): two still poses.

Composes `mdl/sharda-mic-01` and `mdl/sharda-hush-01` from Quaternius's Universal Base Characters
`Regular_Female_FullBody` (CC0; fetched by `pnpm assets:fetch` into `--in`; the Chudail is the
pack's `Superhero_Female`): a woman of about 35, 1.6 m, posed and applied (no rig), seated at the
studio's table on a 0.46 m seat:
  --pose mic   head bowed over her papers, the right hand flat on them, the left by the microphone
  --pose hush  sitting up, looking straight ahead through the glass, the right index finger raised
               to her lips, the left hand on the table
Her warm brown skin is baked from the source's albedo into vertex colours; her hair is painted on
the scalp and gathered in a low bun; a small bindi; a steel wristwatch on the left wrist; a cotton
sari of 1986 in indigo with a thin ochre border (the blouse maroon, painted on the body; the skirt
lofted round the seated legs, pleats over the lap and falling from the knees to the floor; the
pallu from the right of the waist across the chest and over the left shoulder down the back),
draped like the Chudail's but clean and whole. The legs under the sari are cut away.

One mesh, one material (`wood`, as the relay station's props are filed: matte, dielectric; colour
rides in `Col`), so placed as a POI prop she joins its one interior prop batch. The cloth is made
double-sided by geometry (a flipped copy). No textures, no UVs. The origin is the floor point under
the middle of her seat (no chair in the model), facing −Y in Blender (+Z in glTF: toward the
glass). Seen only through the glass at night by the studio's lamp: built to read at 3–5 m.

Deterministic: fixed names, no randomness.

Run: scripts/blender/run.sh scripts/blender/sharda.py out.glb --in <dir with the downloads> --pose mic
"""

import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

SOURCE = "Regular_Female_FullBody.gltf"
ALBEDO = "T_Regular_Female_Dark_BaseColor_png.png"
BODY, EYES, BROWS = "Female_Regular", "Eyes", "Eyebrows"

# --- Size and seat (metres; the source is 1.766 m in its T-pose) ----------------------------
SCALE = 1.6 / 1.766
SEAT_M = 0.46
# Where the hip joints sit: above the seat (the flesh under them), a little ahead of its middle.
HIP = Vector((0.0, -0.03, SEAT_M + 0.07))
# The studio table (relative to the origin): its top and its near edge before her.
TABLE_TOP = 0.75
TABLE_EDGE_Y = -0.45
TRIANGLES_MAX = 11800

# --- Colours (linear RGB) -------------------------------------------------------------------
SKIN_DARK = (0.105, 0.05, 0.028)
SKIN_LIGHT = (0.36, 0.19, 0.11)
LIPS = (0.16, 0.05, 0.04)
BROW = (0.02, 0.014, 0.011)
HAIR = (0.016, 0.013, 0.011)
EYE_WHITE = (0.55, 0.52, 0.48)
IRIS = (0.03, 0.018, 0.012)
BINDI = (0.42, 0.015, 0.02)
SARI = (0.028, 0.04, 0.11)  # indigo cotton, washed many times
SARI_FOLD = (0.018, 0.026, 0.075)
BORDER = (0.42, 0.25, 0.04)  # a thin ochre border
BLOUSE = (0.17, 0.028, 0.03)  # maroon
STEEL = (0.5, 0.5, 0.48)
DIAL = (0.72, 0.7, 0.62)

FINGERS = ("thumb_", "index_", "middle_", "ring_", "pinky_")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--in", dest="inputs", required=True)
    p.add_argument("--pose", choices=("mic", "hush"), required=True)
    return p.parse_args(argv)


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def lerp3(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def update():
    bpy.context.view_layer.update()


# --- Import, scale, colour --------------------------------------------------------------------


def import_source(folder):
    bpy.ops.import_scene.gltf(
        filepath=os.path.join(folder, SOURCE), bone_heuristic="BLENDER", disable_bone_shape=True
    )
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = {o.name: o for o in bpy.data.objects if o.type == "MESH"}
    return arm, meshes[BODY], meshes[EYES], meshes[BROWS]


def rescale(arm, meshes):
    for obj in meshes:
        for v in obj.data.vertices:
            v.co = v.co * SCALE
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    for b in arm.data.edit_bones:
        b.head, b.tail = b.head * SCALE, b.tail * SCALE
    bpy.ops.object.mode_set(mode="OBJECT")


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


def bake_body_colors(body, brows, albedo_path):
    """Skin from the albedo's luminance in warm browns; lips, brows, hair and the blouse painted."""
    img = bpy.data.images.load(albedo_path)
    w, h = img.size
    px = [0.0] * (w * h * 4)
    img.pixels.foreach_get(px)
    me = body.data
    uv = me.uv_layers[0].data
    lums = []
    reds = []
    for loop in me.loops:
        u, v = uv[loop.index].uv
        ix = min(w - 1, max(0, int((u % 1.0) * w)))
        iy = min(h - 1, max(0, int((v % 1.0) * h)))
        o = (iy * w + ix) * 4
        lums.append(0.2126 * px[o] + 0.7152 * px[o + 1] + 0.0722 * px[o + 2])
        reds.append(px[o] - px[o + 2])
    bpy.data.images.remove(img)
    ordered = sorted(lums)
    lo = ordered[int(len(ordered) * 0.05)]
    hi = ordered[int(len(ordered) * 0.97)]
    brow_pts = KDTree(len(brows.data.vertices))
    for i, v in enumerate(brows.data.vertices):
        brow_pts.insert(v.co, i)
    brow_pts.balance()
    col = color_layer(body)
    verts = me.vertices
    head = head_frame(body)
    for loop, lum in zip(me.loops, lums):
        v = verts[loop.vertex_index]
        t = min(1.0, max(0.0, (lum - lo) / max(1e-4, hi - lo)))
        rgb = lerp3(SKIN_DARK, SKIN_LIGHT, 0.25 + 0.75 * t)
        if is_hair(body, v, head):
            rgb = lerp3(HAIR, (0.04, 0.032, 0.026), 0.4 * t)
        elif brow_pts.find(v.co)[2] < 0.0028 * SCALE:
            rgb = lerp3(BROW, rgb, 0.35)
        elif is_lips(v, head):
            rgb = lerp3(LIPS, rgb, 0.3)
        elif is_blouse(body, v):
            rgb = lerp3(tuple(c * 0.7 for c in BLOUSE), BLOUSE, 0.4 + 0.6 * t)
        col.data[loop.index].color = (*rgb, 1.0)


def head_frame(body):
    pts = [v.co for v in body.data.vertices if weight_of(body, v, "Head") > 0.95]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return (lo + hi) / 2, (hi - lo) / 2, lo, hi


def is_hair(body, v, head):
    """Above a hairline: the forehead's top in front, over the ears, down to the nape behind."""
    centre, _, lo, hi = head
    if weight_of(body, v, "Head") + weight_of(body, v, "neck_01") < 0.5:
        return False
    x, y, z = v.co
    around = math.atan2(abs(x), -(y - centre.y))  # 0 in front, π behind
    top, bottom = hi.z, lo.z
    span = top - bottom
    line = bottom + span * (0.715 - 0.19 * (1 - math.cos(around)))  # forehead → nape
    # The ears and the sides of the face stay skin.
    if abs(x) > 0.062 * SCALE and around < 1.75:
        line = max(line, bottom + span * 0.565)
    return z > line


def is_lips(v, head):
    centre, _, lo, hi = head
    x, y, z = v.co
    span = hi.z - lo.z
    mouth = lo.z + span * 0.2
    return abs(x) < 0.022 * SCALE and abs(z - mouth) < 0.009 * SCALE and y < centre.y - 0.07 * SCALE


def is_blouse(body, v):
    x, _, z = v.co
    s = SCALE
    if z < 1.08 * s or z > 1.49 * s:
        return False
    if weight_of(body, v, "neck_01") + weight_of(body, v, "Head") > 0.35:
        return False
    return abs(x) < 0.27 * s  # short sleeves, then bare arms


def color_eyes(eyes):
    """Dark irises looking ahead (−Y), off-white round them."""
    col = color_layer(eyes)
    me = eyes.data
    sides = {}
    for v in me.vertices:
        sides.setdefault(v.co.x > 0, []).append(v.co)
    centres = {k: sum(p, Vector()) / len(p) for k, p in sides.items()}
    for loop in me.loops:
        p = me.vertices[loop.vertex_index].co
        c = centres[p.x > 0]
        d = (p - c).normalized()
        col.data[loop.index].color = (*(IRIS if d.y < -0.82 else EYE_WHITE), 1.0)


# --- Additions in the rest pose (posed with the body) -----------------------------------------


def new_object(name, bm, rgb_of_vertex):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    col = color_layer(obj)
    for loop in me.loops:
        col.data[loop.index].color = (*rgb_of_vertex(loop.vertex_index), 1.0)
    return obj


def paint_faces(obj, face_rgb):
    """Colours every corner of each face with its face's colour (sharp borders between faces)."""
    col = obj.data.color_attributes["Col"]
    for poly in obj.data.polygons:
        rgb = face_rgb(poly.index)
        for li in poly.loop_indices:
            col.data[li].color = (*rgb, 1.0)


def bind(obj, arm, weights):
    """Rigid or blended weights: `weights` is a list per vertex of (bone, weight)."""
    groups = {}
    for v in obj.data.vertices:
        for bone, w in weights(v):
            g = groups.get(bone) or obj.vertex_groups.new(name=bone)
            groups[bone] = g
            g.add([v.index], w, "REPLACE")
    obj.parent = arm
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm


def ellipsoid(center, radii, rings=6, segs=10):
    bm = bmesh.new()
    top = bm.verts.new((center.x, center.y, center.z + radii.z))
    bottom = bm.verts.new((center.x, center.y, center.z - radii.z))
    grid = []
    for i in range(1, rings):
        a = math.pi * i / rings
        row = []
        for j in range(segs):
            b = 2 * math.pi * j / segs
            row.append(bm.verts.new((
                center.x + radii.x * math.sin(a) * math.cos(b),
                center.y + radii.y * math.sin(a) * math.sin(b),
                center.z + radii.z * math.cos(a),
            )))
        grid.append(row)
    for j in range(segs):
        k = (j + 1) % segs
        bm.faces.new((top, grid[0][j], grid[0][k]))
        bm.faces.new((bottom, grid[-1][k], grid[-1][j]))
        for i in range(len(grid) - 1):
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][k], grid[i][k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def hair_shell(arm, body, head):
    """Volume over the painted hair: its faces copied 9–16 mm out (fuller at the crown), so the
    head's outline reads as hair combed back into the bun, not a shaved scalp."""
    centre, _, lo, hi = head
    me = body.data
    col = me.color_attributes["Col"]
    hairy = set()
    for poly in me.polygons:
        if all(is_hair(body, me.vertices[i], head) for i in poly.vertices):
            hairy.add(poly.index)
    bm = bmesh.new()
    made = {}
    for pi in sorted(hairy):
        poly = me.polygons[pi]
        vs = []
        for vi in poly.vertices:
            if vi not in made:
                v = me.vertices[vi]
                up = smoothstep(lo.z + (hi.z - lo.z) * 0.55, hi.z, v.co.z)
                side = smoothstep(0.03, 0.07, abs(v.co.x)) * (1 - up)
                made[vi] = bm.verts.new(v.co + v.normal * (0.009 + 0.008 * up + 0.006 * side) * SCALE)
            vs.append(made[vi])
        if len(set(vs)) == len(vs):
            bm.faces.new(vs)
    obj = new_object("HairShell", bm, lambda i: HAIR)
    shade = obj.data.color_attributes["Col"]
    for loop in obj.data.loops:
        p = obj.data.vertices[loop.vertex_index].co
        # A centre parting, a little lighter where the comb ran.
        k = 0.6 if abs(p.x) < 0.004 and p.y < centre.y + 0.02 else 1.0
        shade.data[loop.index].color = (*(c * (2.2 - 1.2 * k) for c in HAIR), 1.0)
    copy_weights(obj, [body])
    obj.parent = arm
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    del col
    return obj


def bun(arm, head):
    """The low bun at the nape, gathered and pinned."""
    centre, radii, lo, hi = head
    c = Vector((0.0, hi.y - 0.012 * SCALE, lo.z + (hi.z - lo.z) * 0.3))
    bm = ellipsoid(c, Vector((0.05, 0.036, 0.042)) * SCALE, 6, 12)
    obj = new_object("Bun", bm, lambda i: HAIR)
    bind(obj, arm, lambda v: [("Head", 1.0)])
    return obj


def bindi(arm, body, head):
    centre, radii, lo, hi = head
    tree = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    probe = Vector((0.0, lo.y - 0.05, lo.z + (hi.z - lo.z) * 0.53))
    hit = tree.ray_cast(probe, Vector((0.0, 1.0, 0.0)))
    loc, n = (hit[0], hit[1]) if hit[0] is not None else (Vector((0.0, lo.y, probe.z)), Vector((0, -1, 0)))
    bm = bmesh.new()
    u = n.cross(Vector((0.0, 0.0, 1.0))).normalized()
    w = u.cross(n).normalized()
    ring = [bm.verts.new(loc + n * 0.0012 + (u * math.cos(a) + w * math.sin(a)) * 0.0042) for a in (2 * math.pi * k / 8 for k in range(8))]
    bm.faces.new(list(reversed(ring)) if n.dot(u.cross(w)) < 0 else ring)
    obj = new_object("Bindi", bm, lambda i: BINDI)
    bind(obj, arm, lambda v: [("Head", 1.0)])
    return obj


def wristwatch(arm, body):
    """A steel watch on the left wrist: a band round it and a round face on its back (up)."""
    s = SCALE
    x = 0.618 * s
    pts = [v.co for v in body.data.vertices if abs(v.co.x - x) < 0.006 * s]
    cy = sum(p.y for p in pts) / len(pts)
    cz = sum(p.z for p in pts) / len(pts)
    r = max(math.hypot(p.y - cy, p.z - cz) for p in pts) + 0.002
    bm = bmesh.new()
    segs = 12
    rings = []
    for dx, rr in ((-0.009, r), (0.009, r)):
        rings.append([bm.verts.new((x + dx * s, cy + rr * math.cos(2 * math.pi * j / segs), cz + rr * math.sin(2 * math.pi * j / segs))) for j in range(segs)])
    for j in range(segs):
        k = (j + 1) % segs
        bm.faces.new((rings[0][j], rings[0][k], rings[1][k], rings[1][j]))
    # The face on top of the wrist, a little proud of the band.
    top = cz + r + 0.004
    face = [bm.verts.new((x + 0.011 * math.cos(a), cy + 0.011 * math.sin(a), top)) for a in (2 * math.pi * k / 10 for k in range(10))]
    bm.faces.new(face)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    nb = len(bm.verts) - 10
    obj = new_object("Watch", bm, lambda i: DIAL if i >= nb else STEEL)
    bind(obj, arm, lambda v: [("lowerarm_l", 0.6), ("hand_l", 0.4)])
    return obj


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
        out.append(0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (3 * p1 - p0 - 3 * p2 + p3) * f3))
    return out


def pallu(arm, body):
    """From the right of the waist across the chest, over the left shoulder, down the back to the
    seat (built on the T-posed body, its weights copied from the nearest skin)."""
    s = SCALE
    tree = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    path = [Vector(p) * s for p in (
        (-0.15, -0.11, 1.0), (-0.08, -0.15, 1.15), (0.02, -0.15, 1.29), (0.1, -0.11, 1.41),
        (0.14, -0.01, 1.47), (0.13, 0.1, 1.41), (0.1, 0.15, 1.24), (0.08, 0.16, 1.07),
    )]
    n = 36
    # Across the cloth: narrow outer columns are its borders.
    us = (-1.0, -0.88, -0.45, 0.0, 0.45, 0.88, 1.0)
    centre = catmull(path, n)
    bm = bmesh.new()
    rows, face_colors = [], []
    for i, c in enumerate(centre):
        t = i / (n - 1)
        tangent = (centre[min(i + 1, n - 1)] - centre[max(i - 1, 0)]).normalized()
        hit = tree.find_nearest(c)
        normal = hit[1].normalized() if hit[0] is not None else Vector((0, 0, 1))
        side = tangent.cross(normal).normalized()
        half = (0.055 + 0.11 * abs(t - 0.5) * 2.0) * s  # gathered at the shoulder
        row = []
        for u in us:
            p = c + side * u * half
            near = tree.find_nearest(p)
            if near[0] is not None:
                nn = near[1].normalized()
                if (p - near[0]).dot(nn) < 0.012 * s:
                    p = near[0] + nn * 0.012 * s
            p = p + normal * (0.004 * math.sin(u * 3.0 + t * 9.0)) * s  # soft folds
            row.append(bm.verts.new(p))
        rows.append(row)
    for i in range(n - 1):
        t = (i + 0.5) / (n - 1)
        for k in range(len(us) - 1):
            bm.faces.new((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]))
            edge = k == 0 or k == len(us) - 2
            fold = 0.5 + 0.5 * math.sin((us[k] + us[k + 1]) * 1.5 + t * 9.0)
            face_colors.append(BORDER if edge else lerp3(SARI, SARI_FOLD, 0.45 * fold))
    obj = new_object("Pallu", bm, lambda i: SARI)
    paint_faces(obj, lambda f: face_colors[f])
    copy_weights(obj, [body])
    obj.parent = arm
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    return obj


def copy_weights(dst, sources):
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


# --- Posing -------------------------------------------------------------------------------------


class Poser:
    """Sets pose bones by world (armature-space) directions; the armature object is the identity."""

    def __init__(self, arm):
        self.arm = arm
        self.pb = arm.pose.bones
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode="POSE")

    def head(self, name):
        update()
        return self.pb[name].head.copy()

    def tail(self, name):
        update()
        return self.pb[name].tail.copy()

    def axis(self, name, k):
        update()
        return self.pb[name].matrix.to_3x3().normalized().col[k].copy()

    def _set(self, name, rot):
        update()
        pb = self.pb[name]
        pb.matrix = Matrix.Translation(pb.head.copy()) @ rot.to_4x4()
        update()

    def move_root(self, offset):
        pb = self.pb["root"]
        pb.matrix = Matrix.Translation(offset) @ pb.bone.matrix_local
        update()

    def aim(self, name, direction):
        """Turns the bone (least rotation) so it points along `direction`."""
        update()
        m = self.pb[name].matrix.to_3x3().normalized()
        q = m.col[1].rotation_difference(direction.normalized())
        self._set(name, q.to_matrix() @ m)

    def aim_at(self, name, point):
        self.aim(name, point - self.head(name))

    def turn(self, name, axis, angle):
        """Turns the bone about a world axis through its head."""
        update()
        m = self.pb[name].matrix.to_3x3().normalized()
        self._set(name, Matrix.Rotation(angle, 3, Vector(axis)) @ m)

    def roll_to(self, name, local_axis, want):
        """Rolls the bone about its own length so `local_axis` (bone space) faces `want`."""
        update()
        m = self.pb[name].matrix.to_3x3().normalized()
        y = m.col[1]
        cur = m @ Vector(local_axis)
        a = (cur - y * cur.dot(y)).normalized()
        b = (want - y * want.dot(y)).normalized()
        angle = math.atan2(a.cross(b).dot(y), a.dot(b))
        self._set(name, Matrix.Rotation(angle, 3, y) @ m)

    def curl(self, name, toward, angle):
        """Bends the bone's length toward a world direction (a finger toward the palm)."""
        y = self.axis(name, 1)
        axis = y.cross(toward)
        if axis.length < 1e-6:
            return
        self.turn(name, axis.normalized(), angle)

    def arm_to(self, side, wrist, pole):
        """Two-bone IK: the upper arm and forearm reach `wrist`, the elbow toward `pole`."""
        a = self.head(f"upperarm_{side}")
        l1 = (self.tail(f"upperarm_{side}") - a).length
        l2 = (self.tail(f"lowerarm_{side}") - self.head(f"lowerarm_{side}")).length
        elbow = two_bone(a, l1, l2, wrist, pole)
        self.aim_at(f"upperarm_{side}", elbow)
        self.aim_at(f"lowerarm_{side}", wrist)

    def leg_to(self, side, knee, ankle):
        self.aim_at(f"thigh_{side}", knee)
        self.aim_at(f"calf_{side}", ankle)


def two_bone(a, l1, l2, target, pole):
    d = target - a
    dist = min(d.length, l1 + l2 - 1e-4)
    dn = d.normalized()
    cos_a = max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)))
    sin_a = math.sqrt(1 - cos_a * cos_a)
    p = (pole - dn * pole.dot(dn)).normalized()
    return a + dn * (l1 * cos_a) + p * (l1 * sin_a)


def palm_axis(poser, side):
    """The hand's palm normal in bone space (the T-pose's palms face down)."""
    pb = poser.pb[f"hand_{side}"]
    return pb.bone.matrix_local.to_3x3().normalized().inverted() @ Vector((0.0, 0.0, -1.0))


def fingers(poser, side, curls):
    """Curls each finger's three bones toward the palm by its angle (radians)."""
    for finger, angle in curls.items():
        for i in (1, 2, 3):
            name = f"{finger}_0{i}_{side}"
            palm = poser.pb[f"hand_{side}"].matrix.to_3x3().normalized() @ palm_axis(poser, side)
            poser.curl(name, palm, angle * (0.8 if i == 1 else 1.0))


def flat_hand(poser, side, direction):
    poser.aim(f"hand_{side}", direction)
    poser.roll_to(f"hand_{side}", palm_axis(poser, side), Vector((0.0, 0.0, -1.0)))
    fingers(poser, side, {"index": 0.08, "middle": 0.1, "ring": 0.12, "pinky": 0.14, "thumb": 0.1})


def lips_point(poser, body, head):
    """Where her lips are after the head is posed."""
    centre, _, lo, hi = head
    rest = Vector((0.0, lo.y + 0.004, lo.z + (hi.z - lo.z) * 0.2))
    pb = poser.pb["Head"]
    update()
    return pb.matrix @ pb.bone.matrix_local.inverted() @ rest


def pose(poser, which, body, head):
    s = SCALE
    hip_rest = (poser.head("thigh_l") + poser.head("thigh_r")) / 2
    poser.move_root(HIP - hip_rest)
    floor = 0.0
    # Seated legs: thighs forward to the knees, shins down, feet flat.
    for side, sx in (("l", 1.0), ("r", -1.0)):
        hip = poser.head(f"thigh_{side}")
        l1 = (poser.tail(f"thigh_{side}") - hip).length
        l2 = (poser.tail(f"calf_{side}") - poser.head(f"calf_{side}")).length
        knee = hip + Vector((sx * 0.035, -math.sqrt(l1 * l1 - 0.05**2 - 0.035**2), -0.05))
        ankle_z = floor + 0.071 * s
        dz = knee.z - ankle_z
        dy = math.sqrt(max(0.0, l2 * l2 - dz * dz))
        ankle = knee + Vector((sx * 0.01, dy * 0.6, -dz))
        poser.leg_to(side, knee, ankle)
        poser.aim(f"foot_{side}", Vector((sx * 0.08, -0.93, -0.37)))
        poser.aim(f"ball_{side}", Vector((sx * 0.08, -1.0, 0.0)))
    X = (1.0, 0.0, 0.0)
    if which == "mic":
        for name, deg in (("spine_01", 5), ("spine_02", 5), ("spine_03", 4), ("neck_01", 14), ("Head", 24)):
            poser.turn(name, X, math.radians(deg))
        poser.turn("Head", (0.0, 0.0, 1.0), math.radians(-6))  # toward her right hand's page
        # The right hand flat on the papers before her, the left by the microphone.
        poser.arm_to("r", Vector((-0.12, TABLE_EDGE_Y - 0.08, TABLE_TOP + 0.022)), Vector((-1.0, 0.6, -0.5)))
        flat_hand(poser, "r", Vector((0.18, -1.0, -0.05)))
        poser.arm_to("l", Vector((0.15, TABLE_EDGE_Y - 0.12, TABLE_TOP + 0.03)), Vector((1.0, 0.6, -0.5)))
        flat_hand(poser, "l", Vector((-0.4, -1.0, -0.02)))
        fingers(poser, "l", {"index": 0.25, "middle": 0.35, "ring": 0.4, "pinky": 0.45, "thumb": 0.2})
    else:
        for name, deg in (("spine_01", 2), ("spine_02", 1), ("spine_03", 0), ("neck_01", -2), ("Head", -7)):
            poser.turn(name, X, math.radians(deg))
        # The right index finger to her lips: the hand upright before her mouth, palm to her left.
        lips = lips_point(poser, body, head)
        reach = 0.081 * 1.0 + 0.096 * 0.92
        wrist = lips + Vector((-0.006, -0.032, 0.012 - reach))
        poser.arm_to("r", wrist, Vector((-0.6, 0.4, -1.0)))
        poser.aim("hand_r", Vector((0.04, -0.12, 1.0)))
        poser.roll_to("hand_r", palm_axis(poser, "r"), Vector((1.0, 0.25, 0.0)))
        palm = poser.pb["hand_r"].matrix.to_3x3().normalized() @ palm_axis(poser, "r")
        for finger, angle in (("middle", 1.35), ("ring", 1.4), ("pinky", 1.35), ("thumb", 0.7)):
            for i in (1, 2, 3):
                poser.curl(f"{finger}_0{i}_r", palm, angle * (0.9 if i == 1 else 1.0))
        # The left hand on the table.
        poser.arm_to("l", Vector((0.15, TABLE_EDGE_Y - 0.1, TABLE_TOP + 0.022)), Vector((1.0, 0.6, -0.5)))
        flat_hand(poser, "l", Vector((-0.3, -1.0, -0.03)))
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(objs):
    """Applies each object's armature modifier: the pose becomes the mesh."""
    for obj in objs:
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        for mod in list(obj.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        obj.parent = None
        obj.vertex_groups.clear()


# --- The skirt, lofted round the posed legs ---------------------------------------------------


def skirt(body, poser_points):
    """The lower sari over the seated legs: a loft along her lap and shins (waist → knees → the
    floor), each section an ellipse round both legs, the pleats fanning over the lap and falling
    from the knees, pushed clear of the body; the hem on the floor with the border above it."""
    s = SCALE
    hips, knees, ankles, waist = poser_points
    tree = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    knee_front = knees + Vector((0.0, -0.05, 0.0))
    path = [
        waist + Vector((0.0, 0.03, 0.0)),
        waist + Vector((0.0, -0.02, -0.06)),
        hips + Vector((0.0, -0.17, 0.035)),
        knee_front + Vector((0.0, 0.0, 0.02)),
        knee_front + Vector((0.0, -0.035, -0.08)),
        Vector((0.0, knee_front.y - 0.04, knees.z * 0.45)),
        Vector((0.0, knee_front.y - 0.05, 0.004)),
    ]
    n = 30
    around = 36
    centre = catmull(path, n)
    # Section half-widths (across, x) and depths (along the section's other axis) per point.
    widths = [0.14, 0.19, 0.23, 0.245, 0.25, 0.265, 0.28]
    depths = [0.11, 0.14, 0.12, 0.11, 0.13, 0.15, 0.17]
    bm = bmesh.new()
    grid = []
    X = Vector((1.0, 0.0, 0.0))
    for i, c in enumerate(centre):
        t = i / (n - 1)
        f = t * (len(widths) - 1)
        k = min(int(f), len(widths) - 2)
        fr = f - k
        wx = (widths[k] + (widths[k + 1] - widths[k]) * fr) * s / SCALE
        dd = (depths[k] + (depths[k + 1] - depths[k]) * fr) * s / SCALE
        tangent = (centre[min(i + 1, n - 1)] - centre[max(i - 1, 0)]).normalized()
        up = tangent.cross(X).normalized()  # the section's "out" axis (up over the lap, forward below)
        if up.z < 0 and abs(tangent.z) < 0.7:
            up = -up
        if abs(tangent.z) >= 0.7 and up.y > 0:
            up = -up
        row = []
        for j in range(around):
            a = 2 * math.pi * j / around
            ca, sa = math.cos(a), math.sin(a)
            # The out side (sa > 0) carries the pleats; the in side lies on the seat or hangs behind.
            pleat = 0.012 * math.sin(a * 9.0) * max(0.0, sa) * smoothstep(0.05, 0.3, t)
            r_out = 1.0 + pleat / max(dd, 1e-3)
            p = c + X * (ca * wx) + up * (sa * dd * (r_out if sa > 0 else 0.85))
            if t < 0.62:
                p.z = max(p.z, SEAT_M + 0.005)  # on the seat under her
            near = tree.find_nearest(p)
            if near[0] is not None:
                nn = near[1].normalized()
                gap = (p - near[0]).dot(nn)
                if gap < 0.014 * s:
                    p = near[0] + nn * 0.014 * s
            if i == n - 1:
                p.z = 0.004
            row.append(bm.verts.new(p))
        grid.append(row)
    face_colors = []
    for i in range(n - 1):
        for j in range(around):
            a, b = grid[i][j], grid[i][(j + 1) % around]
            c2, d = grid[i + 1][(j + 1) % around], grid[i + 1][j]
            bm.faces.new((a, b, c2, d))
            mid = 2 * math.pi * (j + 0.5) / around
            fold = 0.5 + 0.5 * math.sin(mid * 9.0)
            face_colors.append(BORDER if i == n - 2 else lerp3(SARI, SARI_FOLD, 0.4 * fold))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = new_object("Skirt", bm, lambda vi: SARI)
    paint_faces(obj, lambda f: face_colors[f])
    return obj


def double_sided(obj):
    """Adds a flipped copy of every face (cloth seen from inside at its edges)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    col = bm.loops.layers.color.get("Col")
    faces = list(bm.faces)
    for f in faces:
        verts = [bm.verts.new(v.co) for v in reversed(f.verts)]
        colors = [l[col] for l in reversed(f.loops)] if col else None
        nf = bm.faces.new(verts)
        if col:
            for l, cc in zip(nf.loops, colors):
                l[col] = cc
    bm.to_mesh(obj.data)
    bm.free()


def triangles(objs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)


def decimate(obj, ratio):
    if ratio >= 0.999:
        return
    mod = obj.modifiers.new("Decimate", "DECIMATE")
    mod.ratio = ratio
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def material():
    m = bpy.data.materials.new("wood")
    if m.node_tree is None:
        m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    attr = m.node_tree.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    m.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.82
    bsdf.inputs["Metallic"].default_value = 0.0
    m.use_backface_culling = True
    return m


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm, body, eyes, brows = import_source(args.inputs)
    rescale(arm, [body, eyes, brows])
    head = head_frame(body)
    bake_body_colors(body, brows, os.path.join(args.inputs, ALBEDO))
    color_eyes(eyes)
    bpy.data.objects.remove(brows)
    extras = [hair_shell(arm, body, head), bun(arm, head), bindi(arm, body, head), wristwatch(arm, body)]
    drape = pallu(arm, body)
    poser = Poser(arm)
    pose(poser, args.pose, body, head)
    update()
    pb = arm.pose.bones
    hips = (pb["thigh_l"].head + pb["thigh_r"].head) / 2
    knees = (pb["calf_l"].head + pb["calf_r"].head) / 2
    ankles = (pb["foot_l"].head + pb["foot_r"].head) / 2
    waist = (pb["spine_01"].head + pb["pelvis"].head) / 2
    points = (hips.copy(), knees.copy(), ankles.copy(), waist.copy())
    bake([body, eyes, drape, *extras])
    cut_hidden(body, points)
    lower = skirt(body, points)
    double_sided(drape)
    double_sided(lower)
    bpy.data.objects.remove(arm)
    parts = [body, eyes, drape, lower, *extras]
    total = triangles(parts)
    over = total - TRIANGLES_MAX
    if over > 0:
        b = triangles([body])
        decimate(body, max(0.2, (b - over) / b))
    mat = material()
    for o in parts:
        o.data.materials.clear()
        o.data.materials.append(mat)
        for uvl in list(o.data.uv_layers):
            o.data.uv_layers.remove(uvl)
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    name = f"sharda_{args.pose}"
    obj.name = name
    obj.data.name = name
    print(f"[sharda] {args.pose}: {triangles([obj])} triangles")
    for img in list(bpy.data.images):
        bpy.data.images.remove(img)
    bpy.ops.export_scene.gltf(
        filepath=args.out,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_skins=False,
        export_animations=False,
        export_morph=False,
        export_texcoords=False,
        export_materials="EXPORT",
        export_vertex_color="MATERIAL",
        use_selection=False,
    )


def cut_hidden(body, points):
    """Deletes the skin the sari hides: below the waist, the hips, thighs, shins and feet."""
    hips, knees, ankles, waist = points
    bm = bmesh.new()
    bm.from_mesh(body.data)
    drop = []
    for v in bm.verts:
        p = v.co
        if p.z < waist.z - 0.07 and p.y > knees.y - 0.12 and abs(p.x) < 0.3:
            # Not the hands and arms resting near the lap: only below the table's height.
            if p.z < TABLE_TOP - 0.06:
                drop.append(v)
    bmesh.ops.delete(bm, geom=drop, context="VERTS")
    bm.to_mesh(body.data)
    bm.free()


if __name__ == "__main__":
    main()

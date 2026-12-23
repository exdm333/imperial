"""Small studio stills for the shortcuts on the course homepage."""

import sys
from contextlib import contextmanager
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
from mathutils import Euler, Vector

sys.path.insert(0, str(Path(__file__).parent))
import store as s


@contextmanager
def assembly(pos, angles):
    """Build parts around the local origin, then position the whole assembly."""
    existing = set(s.scene.objects)
    transform = Euler(tuple(map(radians, angles))).to_matrix()
    yield
    for part in set(s.scene.objects) - existing:
        part.location = transform @ part.location + Vector(pos)
        part.rotation_euler.rotate(transform)


def panel(x, y, z, width, height, depth, corner, material, edge=0.01):
    """A rounded profile with a smaller, separately bevelled rim."""
    outline = []
    for i, (sx, sz) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for j in range(9):
            a = (i + j / 8) * pi / 2
            outline.append(
                (
                    sx * (width / 2 - corner) + corner * cos(a),
                    sz * (height / 2 - corner) + corner * sin(a),
                )
            )
    vertices = [(u, v, d) for d in (-depth / 2, depth / 2) for u, v in outline]
    n = len(outline)
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, j + n, i + n))
    mesh = bpy.data.meshes.new("Shell")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Shell", mesh)
    s.scene.collection.objects.link(obj)
    obj.location, obj.rotation_euler = (x, y, z), s.front
    return s.finish(obj, material, edge)


def imprint(x, y, z, width, primary, accent):
    s.label("IMPERIAL", (x - 0.156 * width, y, z), width * 0.688, width * 0.121, primary)
    s.label("PVZ", (x + 0.36 * width, y, z), width * 0.28, width * 0.121, accent)


def barcode(x, y, z, width, height):
    # The bars are decorative. No user or shipment information is encoded.
    panel(x, y, z, width, height, 0.022, height * 0.09, s.white, 0.006)
    pos = x - width * 0.4
    for w in [2, 1, 3, 5, 1, 2, 4, 3, 1, 5, 2, 1, 3]:
        bar = width * w / 70
        s.box((pos + bar / 2, y - 0.013, z), (bar, 0.006, height * 0.65), s.rubber, 0)
        pos += bar + width * 0.026


def pen():
    # Nib, grip, lacquer barrel and push button.
    s.cylinder((0, 0, 0.07), 0.048, 0.14, s.rubber, bottom=0.012, bevel=0.008)
    s.cylinder((0, 0, 0.33), 0.191, 0.43, s.chrome, bottom=0.056)
    s.cylinder((0, 0, 1.055), 0.211, 1.06, s.ink, bevel=0.044)
    for i in range(6):
        s.cylinder((0, 0, 0.67 + i * 0.101), 0.216, 0.046, s.iron)
    s.cylinder((0, 0, 2.92), 0.207, 2.69, s.gold, bevel=0.045)
    for z in [1.574, 4.141]:
        s.cylinder((0, 0, z), 0.215, 0.103, s.chrome)
    s.cylinder((0, 0, 4.317), 0.192, 0.237, s.ink, bevel=0.055)
    s.cylinder((0, 0, 4.486), 0.13, 0.148, s.sun, bevel=0.031)
    s.box((0, -0.164, 4.285), (0.117, 0.265, 0.196), s.ink, 0.054)
    s.box((0, -0.266, 3.692), (0.138, 0.099, 1.32), s.ink, 0.047)
    s.orb((0, -0.238, 3.086), (0.073, 0.076, 0.08), s.ink)


def checklist():
    with assembly((0, 0, 2.6), (-16, 5, 0)):
        panel(0, 0, 0, 4.03, 5.19, 0.41, 0.42, s.ink, 0.14)
        panel(0, -0.146, 0, 4.077, 5.237, 0.226, 0.438, s.gold, 0.088)
        panel(0, -0.236, 0, 3.88, 5.055, 0.121, 0.334, s.trim, 0.052)
        for i in range(3):
            panel(
                0,
                -0.321 - 0.057 * i,
                -0.089 + 0.041 * i,
                3.55,
                4.56,
                0.061,
                0.192,
                [s.walk_light, s.ivory, s.white][i],
                0.019,
            )
        # Spring clip with a pair of steel rivets.
        panel(0, -0.26, 2.419, 1.183, 0.954, 0.262, 0.214, s.chrome, 0.092)
        panel(0, -0.401, 2.677, 0.545, 0.176, 0.045, 0.086, s.ink, 0.014)
        panel(0, -0.466, 2.161, 2.194, 0.612, 0.334, 0.173, s.rubber, 0.112)
        panel(0, -0.571, 2.157, 2.089, 0.495, 0.209, 0.142, s.gold, 0.072)
        for x in [-0.767, 0.767]:
            s.cylinder((x, -0.681, 2.157), 0.084, 0.044, s.chrome, s.front)
        panel(0, -0.67, 2.157, 0.922, 0.139, 0.038, 0.061, s.ink)
        imprint(-0.141, -0.475, 1.421, 2.655, s.ink, s.gold)
        for i, length in enumerate([1.98, 1.46, 1.874, 1.17]):
            z = 0.716 - i * 0.789
            x = -1.174
            panel(x, -0.51, z, 0.56, 0.56, 0.101, 0.138, s.gold if i < 3 else s.iron, 0.042)
            if i < 3:
                s.tube(
                    [
                        (x - 0.129, -0.578, z),
                        (x - 0.02, -0.578, z - 0.108),
                        (x + 0.166, -0.578, z + 0.125),
                    ],
                    0.055,
                    s.ink,
                    True,
                )
            else:
                panel(x, -0.558, z, 0.421, 0.421, 0.028, 0.087, s.white)
            for offset, size, material in [
                (0.081, length, s.trim),
                (-0.129, length * 0.72, s.walk),
            ]:
                panel(-0.617 + size / 2, -0.489, z + offset, size, 0.122, 0.052, 0.058, material)
        with assembly((0.736, -0.737, -2.043), (0, 23, 18)):
            pen()
    return (8.5, -17, 7.3)


def shipping_box():
    s.box((0, 0, 1.46), (3.22, 2.76, 2.92), s.kraft2, 0.095)
    # Packing tape, lid seam, adhesive address label and orientation arrows.
    s.box((0, 0, 2.641), (0.636, 2.787, 0.586), s.tape, 0.109)
    s.box((0, 0, 2.929), (0.023, 2.644, 0.007), s.ply, 0.003)
    for sign in (-1, 1):
        panel(0, sign * 1.378, 2.64, 0.636, 0.46, 0.033, 0.022, s.tape)
    for x in (-1.218, -0.873):
        s.tube([(x, -1.392, 0.413), (x, -1.392, 0.904)], 0.044, s.ink)
        s.tube(
            [(x - 0.104, -1.392, 0.763), (x, -1.392, 0.904), (x + 0.104, -1.392, 0.763)],
            0.041,
            s.ink,
            True,
        )
    s.box((-1.039, -1.392, 0.305), (0.725, 0.037, 0.085), s.ink, 0.015)
    panel(-0.351, -1.378, 1.926, 2.073, 0.543, 0.037, 0.084, s.ink)
    imprint(-0.351, -1.404, 1.926, 1.826, s.lit, s.lit_gold)
    barcode(0.347, -1.38, 0.987, 1.766, 0.938)
    with assembly((-0.946, -0.298, 2.929), (-90, 0, -6)):
        barcode(0, 0, 0, 0.901, 1.027)


def scanner():
    with assembly((-1.187, 0.625, 0), (0, 0, 4)):
        shipping_box()
    with assembly((1.626, -0.996, 0), (0, -2, -24)):
        # Handle, rubber overmould and recessed trigger.
        s.box((0, 0, 0.226), (1.085, 1.24, 0.42), s.ink, 0.174)
        s.box((0, 0, 0.421), (1.033, 1.162, 0.167), s.gold, 0.077)
        with assembly((0, 0, 0.265), (10, 0, 0)):
            s.box((0, 0, 1.317), (0.91, 1.113, 2.714), s.trim, 0.33)
            panel(0, 0, 1.601, 0.748, 2.589, 1.214, 0.218, s.ink, 0.203)
            for i in range(5):
                s.box(
                    (0, -0.017, 0.496 + i * 0.178),
                    (0.935, 0.61, 0.066),
                    s.rubber,
                    0.031,
                    (0.264, 0, 0),
                )
            s.box((0, -0.511, 1.939), (0.619, 0.62, 0.834), s.gold, 0.157, (-0.279, 0, 0))
            s.cylinder((0.461, 0, 1.823), 0.158, 0.035, s.rubber, s.side)
            s.cylinder((0.479, 0, 1.823), 0.093, 0.032, s.chrome, s.side)
        # Optical window and rubber bumper on a two-part gold housing.
        with assembly((0, -0.283, 3.004), (-9, 0, 0)):
            panel(0, 0.506, -0.111, 1.575, 1.474, 1.493, 0.53, s.ink, 0.357)
            panel(0, 0.129, 0.065, 1.887, 1.302, 2.165, 0.453, s.gold, 0.338)
            panel(0, -0.808, 0.065, 1.993, 1.376, 0.383, 0.404, s.rubber, 0.114)
            panel(0, -0.984, 0.065, 1.831, 1.213, 0.117, 0.33, s.iron, 0.054)
            panel(0, -1.044, 0.065, 1.637, 1.031, 0.04, 0.264, s.rubber)
            panel(0, -1.063, 0.065, 1.434, 0.801, 0.024, 0.184, s.mat("431725", 0.22, 0.25))
            for x in [-0.458, 0.458]:
                s.cylinder((x, -1.085, 0.065), 0.084, 0.023, s.mat("d21316", glow=0.45), s.front)
            s.cylinder((0, -1.079, 0.117), 0.228, 0.019, s.ink, s.front)
            s.cylinder((0, -1.098, 0.117), 0.159, 0.026, s.glass, s.front)
            panel(0, -1.111, 0.081, 1.285, 0.077, 0.011, 0.026, s.mat("ff2612", glow=6), 0.004)
            for i in range(4):
                s.box(
                    (0.936, -0.345 + i * 0.181, 0.066),
                    (0.033, 0.083, 0.392),
                    s.ink,
                    0.015,
                    (-0.29, 0, 0),
                )
            s.box((0, 0.388, 0.718), (0.729, 0.451, 0.076), s.ink, 0.036)
            s.box((0, 0.393, 0.759), (0.503, 0.159, 0.035), s.lamp, 0.017)
    return (8.7, -18.5, 10.77)


def shipment(x, y, z, width, depth, height, material, yaw):
    with assembly((x, y, z), (0, 0, yaw)):
        s.box((0, 0, height / 2), (width, depth, height), material, 0.06)
        tape = s.gold if material in (s.trim, s.white) else s.tape
        s.box(
            (-width * 0.148, 0, height / 2),
            (width * 0.187, depth + 0.018, height + 0.014),
            tape,
            0.047,
        )
        barcode(width * 0.211, -depth / 2, height * 0.58, width * 0.38, min(0.427, height * 0.57))


def shelf():
    # Two bays with a common rear wall and a separate, projecting plinth.
    for x in (-1.909, 1.909):
        for y in (-0.686, 0.686):
            s.box((x, y, 0.133), (0.56, 0.56, 0.266), s.rubber, 0.088)
    s.box((0, 0, 0.331), (4.758, 2.263, 0.344), s.ink, 0.119)
    s.box((0, 0.965, 2.147), (4.533, 0.163, 3.633), s.iron, 0.061)
    for x in (-2.127, 2.127):
        s.box((x, 0, 2.179), (0.274, 2.148, 3.595), s.trim, 0.076)
        s.box((x, -1.004, 2.174), (0.242, 0.23, 3.597), s.gold, 0.054)
        for z in (0.891, 1.181, 2.651, 2.941, 3.231):
            s.cylinder((x, -1.121, z), 0.045, 0.012, s.rubber, s.front, 0.005)
        # Recessed end panel, ribs, and bumper along the back edge.
        sign = x / abs(x)
        s.box((sign * 2.26, 0.019, 2.177), (0.076, 1.783, 3.038), s.ink, 0.034)
        for y in (-0.597, 0.007, 0.611):
            s.box((sign * 2.3, y, 2.177), (0.063, 0.169, 2.75), s.iron, 0.031)
        s.box((x, 0.962, 2.174), (0.302, 0.211, 3.53), s.gold, 0.049)
    s.box((0, 0, 2.179), (0.153, 2.131, 3.523), s.trim, 0.045)
    s.box((0, -1.03, 2.179), (0.146, 0.15, 3.52), s.gold, 0.042)
    for row, z in enumerate([2.112, 0.44]):
        s.box((0, 0, z + 0.047), (4.278, 2.062, 0.207), s.iron, 0.048)
        s.box((0, -1.063, z), (4.061, 0.219, 0.346), s.trim, 0.045)
        for col, x in enumerate([-1.031, 1.031]):
            panel(x, -1.179, z, 0.939, 0.447, 0.115, 0.104, s.sun, 0.044)
            s.label(f"0{row * 2 + col + 1}", (x, -1.242, z), 0.458, 0.304, s.rubber)
    s.box((0, 0, 4.123), (4.683, 2.224, 0.578), s.ink, 0.143)
    s.box((0, 0, 4.386), (4.593, 2.15, 0.16), s.mat("f9a200", 0.63), 0.073)
    for x in (-1.936, 1.936):
        s.cylinder((x, -1.112, 4.09), 0.061, 0.026, s.chrome, s.front)
    imprint(0, -1.122, 4.132, 2.457, s.lit, s.lit_gold)
    shipment(-1.047, -0.317, 2.26, 1.58, 1.346, 1.25, s.kraft2, -4)
    shipment(1.043, -0.311, 2.26, 1.666, 1.398, 0.676, s.kraft, 3)
    shipment(0.915, -0.349, 2.936, 1.25, 1.21, 0.518, s.white, -6)
    shipment(-1.524, -0.319, 0.586, 0.746, 1.22, 1.147, s.white, 1)
    shipment(-0.664, -0.383, 0.586, 0.801, 1.345, 0.987, s.ply, 3)
    shipment(1.019, -0.319, 0.586, 1.564, 1.328, 1.185, s.kraft2, -3)
    return (-8.86, -19.5, 7.64)


def render(name, build):
    camera = s.camera((0, 0, 0), build(), 6)
    bpy.context.view_layer.update()
    # Frame the actual geometry, including the lettering and protruding trim.
    view = camera.matrix_world.inverted()
    pts = []
    for obj in s.scene.objects:
        if obj.type in {"MESH", "CURVE", "FONT"}:
            local = view @ obj.matrix_world
            pts.extend(local @ Vector(point) for point in obj.bound_box)
    left, right = min(p.x for p in pts), max(p.x for p in pts)
    bottom, top = min(p.y for p in pts), max(p.y for p in pts)
    middle = Vector(((left + right) / 2, (bottom + top) / 2, 0))
    camera.location += camera.matrix_world.to_3x3() @ middle
    camera.data.ortho_scale = max(right - left, top - bottom) * 1.03
    s.scene.render.resolution_x = s.scene.render.resolution_y = 640
    s.scene.cycles.samples = 8 if s.preview else 72
    s.render(name)


models = {"checklist": checklist, "scanner": scanner, "shelf": shelf}
render(s.args[1], models[s.args[1]])

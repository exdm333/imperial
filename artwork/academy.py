"""IMPERIAL ACADEMY illustrations. Export paired layers at identical scale and position.

out="$(mktemp -d)"
for model in books cap diploma trophy; do
  blender -b --python-exit-code 1 -P artwork/academy.py -- "$out" "$model" &&
    magick "$out/$model.png" -resize 680x680 -quality 92 "assets/store/$model.webp"
done
"""

import sys
from contextlib import contextmanager
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
from mathutils import Euler, Vector

sys.path.insert(0, str(Path(__file__).parent))
import store as s

brass = s.mat("ffb221", 0.26, 0.56)
foil = s.mat("ffd262", 0.32, 0.36)
enamel = s.mat("263147", 0.34, 0.19)
paper = s.mat("ede1cc")
ochre = s.mat("d28b11")


@contextmanager
def pose(position, angles):
    original = set(s.scene.objects)
    matrix = Euler(tuple(map(radians, angles))).to_matrix()
    yield
    for part in set(s.scene.objects) - original:
        part.location = matrix @ part.location + Vector(position)
        part.rotation_euler.rotate(matrix)


def surface(vertices, faces, material, bevel=0):
    mesh = bpy.data.meshes.new("Detail")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Detail", mesh)
    s.scene.collection.objects.link(obj)
    return s.finish(obj, material, bevel)


def cutout(x, y, z, outline, thickness, material, bevel=0.012):
    verts = [(x + u, y + depth, z + v) for depth in (0, thickness) for u, v in outline]
    n = len(outline)
    faces = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, i + n, j + n, j))
    return surface(verts, faces, material, bevel)


def star(x, y, z, radius, material, points=5, depth=0.5):
    outline = []
    for i in range(points * 2):
        a = i * pi / points
        r = radius * (depth if i % 2 else 1)
        outline.append((-r * sin(a), r * cos(a)))
    cutout(x, y, z, outline, 0.05, material, 0.014)


def lathe(profile, material):
    """Turn a radial profile including the inner wall of hollow objects."""
    steps = 80
    angles = [i * 2 * pi / steps for i in range(steps)]
    vertices = [(r * cos(a), r * sin(a), z) for r, z in profile for a in angles]
    faces = []
    for ring in range(len(profile) - 1):
        for i in range(steps):
            a = ring * steps + i
            b = ring * steps + (i + 1) % steps
            faces.append((a, b, b + steps, a + steps))
    obj = surface(vertices, faces, material)
    for face in obj.data.polygons:
        face.use_smooth = True


def cord(points, radius, material):
    data = bpy.data.curves.new("Cord", "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = radius
    data.bevel_resolution = 4
    line = data.splines.new("BEZIER")
    line.bezier_points.add(len(points) - 1)
    for v, point in zip(line.bezier_points, points):
        v.co = point
        v.handle_left_type = v.handle_right_type = "AUTO"
    obj = bpy.data.objects.new("Cord", data)
    s.scene.collection.objects.link(obj)
    data.materials.append(material)


def book(width, depth, h, cover, title=False):
    front = -depth / 2
    for z in [0.062, h - 0.062]:
        s.box((0, 0, z), (width, depth, 0.124), cover, 0.055)
    # A recessed fore-edge, gathering seams and a rounded binding.
    s.box((0, -0.02, h / 2), (width - 0.19, depth - 0.19, h - 0.215), s.ivory, 0.058)
    for i in range(1, 6):
        z = 0.126 + (h - 0.252) * i / 6
        s.box((0, -0.02, z), (width - 0.184, depth - 0.18, 0.017), paper, 0.007)
    s.box((0, front + 0.135, h / 2), (width - 0.008, 0.4, h - 0.008), cover, 0.135)
    if cover == s.gold:
        return
    # Wrap the two foil bands around the curve of the spine.
    arc = [
        (0.15 * cos(i * pi / 16) - 0.07, 0.14 - 0.15 * sin(i * pi / 16))
        for i in range(9)
    ]
    band = [
        (-0.25, -0.01),
        *reversed(arc),
        *((x, h - z) for x, z in arc),
        (-0.25, h + 0.01),
    ]
    for sign in (-1, 1):
        for distance, thickness in [(0.36, 0.096), (0.53, 0.044)]:
            with pose((sign * (width / 2 - distance), front, 0), (0, 0, -90)):
                cutout(0, -thickness / 2, 0, band, thickness, brass)
    if title:
        s.label("IMPERIAL", (0, front - 0.076, h / 2), 2.45, 0.39, foil)
    else:
        star(0, front - 0.115, h / 2, 0.235, s.sun)
        for x in (-0.91, 0.91):
            s.box((x, front - 0.075, h / 2), (1.09, 0.028, 0.047), foil, 0.013)


def cap():
    lathe(
        [
            (1.1, -0.39),
            (1.14, -0.36),
            (1.15, -0.30),
            (1.14, 0.09),
            (1.115, 0.41),
            (1.12, 0.56),
            (1.23, 0.89),
            (1.235, 0.98),
        ],
        enamel,
    )
    s.cylinder((0, 0, -0.185), 1.16, 0.095, brass, bevel=0.024)
    s.cylinder((0, 0, -0.091), 1.151, 0.027, foil, bevel=0.011)
    s.box((0, 0, 1), (3.74, 3.74, 0.2), s.ink, 0.092)
    s.box((0, 0, 1.042), (3.75, 3.75, 0.063), brass, 0.03)
    s.box((0, 0, 1.103), (3.78, 3.78, 0.127), enamel, 0.06)
    s.cylinder((0, 0, 1.19), 0.19, 0.102, brass, bevel=0.04)
    s.orb((0, 0, 1.235), (0.139, 0.139, 0.042), s.sun)
    # The tassel cord changes direction as it folds over the corner.
    cord(
        [
            (0, 0, 1.192),
            (0.78, -0.16, 1.21),
            (1.78, -0.5, 1.21),
            (1.964, -0.65, 1.153),
            (1.99, -0.71, 0.95),
            (1.99, -0.75, 0.65),
        ],
        0.052,
        s.sun,
    )
    with pose((1.99, -0.75, 0.65), (0, -3, 0)):
        s.orb((0, 0, -0.047), (0.119, 0.119, 0.14), brass)
        s.cylinder((0, 0, -0.185), 0.117, 0.125, foil, bevel=0.03)
        s.cylinder((0, 0, -0.578), 0.072, 0.743, brass, bottom=0.155)
        for i in range(12):
            a = 2 * pi * i / 12
            cord(
                [
                    (r * cos(a), r * sin(a), z)
                    for r, z in [
                        (0.046, -0.21),
                        (0.104, -0.465),
                        (0.15, -0.93 - 0.043 * sin(7 * a)),
                    ]
                ],
                0.039,
                s.sun if i % 3 else foil,
            )


def books():
    with pose((0, 0, 0), (0, 0, 3)):
        book(4.95, 3.64, 0.823, enamel)
    with pose((0.07, 0, 0.83), (0, 0, 171)):
        book(4.6, 3.43, 0.766, s.gold)
        # Bookmark draped over the fore-edge.
        with pose((0.94, 1.656, 0.42), (0, 0, 180)):
            s.box((0, -0.068, 0), (0.419, 0.92, 0.049), s.sun, 0.022)
            cutout(
                0,
                -0.54,
                0,
                [(-0.21, 0), (-0.21, -0.695), (0, -0.529), (0.21, -0.695), (0.21, 0)],
                0.058,
                s.gold,
            )
    with pose((-0.059, 0, 1.615), (0, 0, 7)):
        book(4.49, 3.3, 0.857, s.ink, True)


def render(name, direction, foreground):
    # Frame the full composition before hiding either half. A single projection
    # keeps the layers aligned during browser animation and at reduced motion.
    camera = s.camera((0, 0, 0), direction, 6)
    bpy.context.view_layer.update()
    view = camera.matrix_world.inverted()
    pts = []
    for obj in s.scene.objects:
        if obj.type in {"MESH", "CURVE", "FONT"}:
            local = view @ obj.matrix_world
            pts.extend(local @ Vector(point) for point in obj.bound_box)
            obj.hide_render = (obj in foreground) != (name in {"cap", "trophy"})
    left, right = min(p.x for p in pts), max(p.x for p in pts)
    bottom, top = min(p.y for p in pts), max(p.y for p in pts)
    middle = Vector(((left + right) / 2, (bottom + top) / 2, 0))
    camera.location += camera.matrix_world.to_3x3() @ middle
    camera.data.ortho_scale = max(right - left, top - bottom) * 1.035
    s.scene.render.resolution_x = s.scene.render.resolution_y = 800
    s.scene.cycles.samples = 6 if s.preview else 36
    s.render(name)


def certificate():
    s.box((0, 0, 0), (4.38, 0.477, 5.34), s.ink, 0.207)
    s.box((0, -0.164, 0), (4.4, 0.188, 5.36), brass, 0.091)
    s.box((0, -0.232, 0), (4.31, 0.194, 5.27), enamel, 0.089)
    s.box((0, -0.32, 0), (4.04, 0.09, 4.98), foil, 0.044)
    s.box((0, -0.355, 0), (3.932, 0.089, 4.872), s.ivory, 0.043)
    # Gilt corner ornaments and a ruled border.
    for sign in (-1, 1):
        s.box((1.76 * sign, -0.402, 0), (0.024, 0.012, 4.49), ochre, 0.005)
        s.box((0, -0.402, sign * 2.24), (3.533, 0.012, 0.024), ochre, 0.005)
        for z in (-2.24, 2.24):
            s.box(
                (1.76 * sign, -0.411, z),
                (0.147, 0.025, 0.147),
                brass,
                0.009,
                (0, pi / 4, 0),
            )
    s.label("IMPERIAL", (0, -0.409, 1.762), 1.84, 0.288, s.ink)
    s.label("A C A D E M Y", (0, -0.408, 1.442), 1.51, 0.153, ochre)
    for x in (-0.985, 0.985):
        s.box((x, -0.414, 1.122), (1.025, 0.023, 0.026), brass, 0.01)
    star(0, -0.437, 1.122, 0.137, brass)
    s.label("СЕРТИФИКАТ", (0, -0.409, 0.674), 3.03, 0.333, enamel)
    for i, width in enumerate([2.57, 2.91, 2.09]):
        s.box((0, -0.409, 0.211 - i * 0.218), (width, 0.04, 0.087), s.walk, 0.019)
    # A small illustrative flourish in place of a personal signature.
    cord(
        [
            (-1.43, -0.439, -1.532),
            (-1.049, -0.439, -1.368),
            (-0.718, -0.439, -1.155),
            (-0.809, -0.439, -1.596),
            (-0.558, -0.439, -1.298),
            (-0.492, -0.439, -1.474),
            (-0.151, -0.439, -1.255),
        ],
        0.027,
        s.trim,
    )
    s.box((-0.836, -0.412, -1.731), (1.345, 0.019, 0.027), s.trim, 0.009)
    with pose((0.861, -0.437, -1.05), (0, 0, 0)):
        for sign in (-1, 1):
            with pose((0, 0, 0), (0, sign * 19, 0)):
                cutout(
                    0,
                    -0.04,
                    0,
                    [
                        (-0.187, 0),
                        (-0.187, -1.128),
                        (0, -0.957),
                        (0.187, -1.128),
                        (0.187, 0),
                    ],
                    0.051,
                    enamel,
                )
                s.box((0, -0.047, -0.54), (0.048, 0.023, 0.73), brass, 0.011)
        star(0, -0.09, 0, 0.624, brass, 18, 0.866)
        s.cylinder((0, -0.127, 0), 0.526, 0.112, foil, s.front, 0.034)
        s.cylinder((0, -0.178, 0), 0.452, 0.082, ochre, s.front)
        s.cylinder((0, -0.218, 0), 0.39, 0.079, brass, s.front)
        star(0, -0.291, 0, 0.297, foil)


def trophy():
    # Tiered plinth with a recessed presentation plate.
    s.box((0, 0, 0.127), (1.87, 1.43, 0.254), s.ink, 0.104)
    s.box((0, 0, 0.237), (1.74, 1.29, 0.11), brass, 0.049)
    s.box((0, 0, 0.526), (1.694, 1.261, 0.565), enamel, 0.102)
    s.box((0, -0.637, 0.515), (1.328, 0.09, 0.352), brass, 0.041)
    s.label("IMPERIAL", (0, -0.688, 0.515), 1.013, 0.18, s.ink)
    s.cylinder((0, 0, 0.821), 0.606, 0.107, foil, bevel=0.041)
    lathe(
        [
            (0.562, 0.859),
            (0.545, 0.917),
            (0.467, 0.957),
            (0.323, 1.012),
            (0.239, 1.077),
            (0.169, 1.192),
            (0.151, 1.312),
            (0.176, 1.474),
            (0.238, 1.587),
            (0.333, 1.654),
            (0.51, 1.719),
            (0.646, 1.822),
            (0.75, 1.958),
            (0.833, 2.12),
            (0.903, 2.32),
            (0.954, 2.64),
            (0.977, 3.054),
            (0.998, 3.179),
            (0.913, 3.179),
            (0.885, 2.623),
            (0.812, 2.283),
            (0.692, 2.01),
            (0.448, 1.86),
            (0.137, 1.792),
            (0, 1.792),
        ],
        brass,
    )
    # Rolled lip and collars on the stem.
    lathe(
        [
            (0.961 + 0.092 * cos(a * pi / 12), 3.151 + 0.091 * sin(a * pi / 12))
            for a in range(25)
        ],
        foil,
    )
    s.cylinder((0, 0, 1.273), 0.236, 0.141, enamel, bevel=0.047)
    s.cylinder((0, 0, 1.559), 0.32, 0.109, foil, bevel=0.036)
    for sign in (-1, 1):
        cord(
            [
                (sign * x, 0, z)
                for x, z in [
                    (0.926, 3.035),
                    (1.477, 2.986),
                    (1.449, 2.502),
                    (1.132, 2.072),
                    (0.875, 1.962),
                    (0.649, 1.885),
                ]
            ],
            0.103,
            brass,
        )
        s.orb((sign * 0.964, 0, 3.034), (0.12, 0.16, 0.16), foil)
    with pose((0, -0.94, 2.557), (7.5, 0, 0)):
        s.cylinder((0, 0, 0), 0.458, 0.146, foil, s.front, 0.038)
        s.cylinder((0, -0.059, 0), 0.386, 0.108, enamel, s.front, 0.033)
        star(0, -0.157, 0, 0.313, s.sun)


name = s.args[1]
if name in {"books", "cap"}:
    books()
    before = set(s.scene.objects)
    with pose((-0.16, 0.06, 2.857), (0, 0, -9)):
        cap()
    render(name, (9, -17, 9.5), set(s.scene.objects) - before)
elif name in {"diploma", "trophy"}:
    with pose((0.684, 0.716, 2.627), (-11, 0, -6)):
        certificate()
    before = set(s.scene.objects)
    with pose((-1.207, -1.122, 0.01), (0, 0, 5)):
        trophy()
    render(name, (5, -17, 5.95), set(s.scene.objects) - before)
else:
    raise SystemExit("Specify one of books, cap, diploma, trophy")

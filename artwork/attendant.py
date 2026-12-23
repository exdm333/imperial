"""Imperial pickup attendant. Build in an existing Blender scene, then sample pose(t)."""

from itertools import pairwise
from math import copysign, cos, pi, radians, sin, sqrt
from pathlib import Path

import bpy
from mathutils import Vector

_materials = {}
_eyes = []


def _color(rgb):
    def linear(channel):
        c = channel / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (*[linear(x) for x in bytes.fromhex(rgb)], 1)


def _material(key, rgb, roughness=0.49, metal=0, emission=0):
    m = bpy.data.materials.new("Attendant / " + key)
    m.diffuse_color = _color(rgb)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = m.diffuse_color
    b.inputs["Roughness"].default_value = roughness
    b.inputs["Metallic"].default_value = metal
    if emission:
        b.inputs["Emission Color"].default_value = m.diffuse_color
        b.inputs["Emission Strength"].default_value = emission
    _materials[key] = m


def _obj(parent, name, data=None, pos=(0, 0, 0), mat=None):
    ob = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(ob)
    ob.parent = parent
    ob.location = pos
    if mat:
        data.materials.append(_materials[mat])
    return ob


def _mesh(parent, name, verts, faces, mat, pos=(0, 0, 0)):
    m = bpy.data.meshes.new(name)
    m.from_pydata(verts, [], faces)
    m.update()
    m.polygons.foreach_set("use_smooth", [True] * len(m.polygons))
    return _obj(parent, name, m, pos, mat)


def _power(x, power):
    return copysign(abs(x) ** power, x)


def _surface(parent, name, rings, mat, pos=(0, 0, 0)):
    n = len(rings[0])
    last = (len(rings) - 1) * n
    faces = [tuple(reversed(range(n))), tuple(range(last, last + n))]
    for j in range(0, last, n):
        for i in range(n):
            a, b = j + i, j + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    return _mesh(parent, name, [v for ring in rings for v in ring], faces, mat, pos)


def _loft(parent, name, profile, mat, pos=(0, 0, 0), power=1, n=36):
    """Horizontal sections from bottom to top, described by z, x/y radii and y shift."""
    rings = []
    for z, rx, ry, *offset in profile:
        cy = offset[0] if offset else 0
        rings.append(
            [
                (
                    rx * _power(cos(i * 2 * pi / n), power),
                    cy + ry * _power(sin(i * 2 * pi / n), power),
                    z,
                )
                for i in range(n)
            ]
        )
    return _surface(parent, name, rings, mat, pos)


def _oval(parent, name, pos, size, mat, angle=0, n=24):
    rx, ry, rz = size
    angles = [(i / (n // 2) - 0.5) * (pi - 0.03) for i in range(n // 2 + 1)]
    ob = _loft(
        parent, name, [(rz * sin(t), rx * cos(t), ry * cos(t)) for t in angles], mat, pos, n=n
    )
    ob.rotation_euler.y = angle
    return ob


def _box(parent, name, pos, size, mat, edge=0.01):
    x, y, z = (s / 2 for s in size)
    points = [(-x, -y), (x, -y), (x, y), (-x, y)]
    ob = _surface(parent, name, [[(a, b, h) for a, b in points] for h in (-z, z)], mat, pos)
    if edge:
        bevel = ob.modifiers.new("Soft edge", "BEVEL")
        bevel.width = edge
        bevel.segments = 4
        bevel.harden_normals = True
        ob.modifiers.new("Planar faces", "WEIGHTED_NORMAL")
    return ob


def _tube(parent, name, points, radii, mat, n=16):
    """A tapered sweep with a parallel-transported cross section."""
    pts = [Vector(p) for p in points]
    rings = []
    for i, p in enumerate(pts):
        tangent = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if not i:
            u = tangent.orthogonal()
        v = tangent.cross(u).normalized()
        u = v.cross(tangent)
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rings.append(
            [p + r * (cos(j * 2 * pi / n) * u + sin(j * 2 * pi / n) * v) for j in range(n)]
        )
    return _surface(parent, name, rings, mat)


def _segment(parent, name, a, b, radius, mat, sides=18):
    p, q = Vector(a), Vector(b)
    axis = (q - p).normalized()
    angles = (0.01, 0.38, 0.78, 1.18, pi / 2)
    offsets = [axis * radius * cos(t) for t in angles]
    rs = [radius * sin(t) for t in angles]
    return _tube(
        parent,
        name,
        [p - d for d in offsets] + [q + d for d in reversed(offsets)],
        rs + rs[::-1],
        mat,
        sides,
    )


# Crown dimensions are also used to bend the lettering around the front panel.
_CROWN = [
    (0.190, 0.534, 0.474),
    (0.194, 0.548, 0.489),
    (0.205, 0.555, 0.497),
    (0.229, 0.556, 0.498),
    (0.267, 0.553, 0.495),
    (0.312, 0.544, 0.487),
    (0.36, 0.524, 0.470),
    (0.405, 0.491, 0.443),
    (0.448, 0.444, 0.402),
    (0.485, 0.387, 0.351),
    (0.518, 0.316, 0.291),
    (0.544, 0.230, 0.212),
    (0.559, 0.133, 0.122),
    (0.564, 0.052, 0.048),
    (0.565, 0.006, 0.006),
]


def _wordmark(parent):
    data = bpy.data.curves.new("Cap lettering", "FONT")
    data.body = "IMPERIAL"
    for font in ["open-sans/OpenSans-ExtraBold.ttf", "dejavu/DejaVuSans-Bold.ttf"]:
        path = Path("/usr/share/fonts/truetype") / font
        if path.exists():
            data.font = bpy.data.fonts.load(str(path), check_existing=True)
            break
    data.extrude = 0.016
    data.bevel_depth = 0.003
    data.bevel_resolution = 2
    source = _obj(None, "Flat artwork", data)
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(graph))
    bpy.data.objects.remove(source, do_unlink=True)
    bpy.data.curves.remove(data)
    xs = [v.co.x for v in mesh.vertices]
    ys = [v.co.y for v in mesh.vertices]
    x0, y0 = min(xs), min(ys)
    w, h = max(xs) - x0, max(ys) - y0
    for v in mesh.vertices:
        x, y, relief = v.co
        x = ((x - x0) / w - 0.5) * 0.636
        z = 0.258 + 0.117 * (y - y0) / h
        for a, b in pairwise(_CROWN):
            if a[0] <= z <= b[0]:
                t = (z - a[0]) / (b[0] - a[0])
                rx, ry = (a[k] * (1 - t) + b[k] * t for k in (1, 2))
                v.co = x, -ry * sqrt(1 - (x / rx) ** 2) - 0.005 - relief * 0.19, z
                break
    mesh.update()
    _obj(parent, "IMPERIAL • embroidery", mesh, mat="ink")


def _cap(head):
    _loft(head, "Crown", _CROWN, "gold", n=64)
    _oval(head, "Covered button", (0, 0, 0.566), (0.055, 0.055, 0.024), "marigold")
    for phi in [-0.73, 0.73, 1.71, -1.71, 2.55, -2.55]:
        _tube(
            head,
            "Panel piping",
            [(rx * sin(phi), -ry * cos(phi), z) for z, rx, ry in _CROWN[2:-1]],
            0.005,
            "gold",
            8,
        )
    for s in (-1, 1):
        for a in (1.14, 2.06):
            _oval(
                head,
                "Eyelet",
                (s * 0.498 * sin(a), -0.449 * cos(a), 0.395),
                (0.018, 0.018, 0.018),
                "marigold",
                n=14,
            )
    # Curved peak with a rolled edge.
    rings = []
    for h, f in (
        (-0.026, 0.04),
        (-0.026, 0.55),
        (-0.026, 0.82),
        (-0.026, 0.94),
        (-0.022, 0.98),
        (-0.013, 0.998),
        (0.002, 1),
        (0.012, 0.99),
        (0.017, 0.965),
        (0.018, 0.83),
        (0.018, 0.5),
        (0.018, 0.1),
    ):
        ring = []
        for j in range(64):
            t = j * 2 * pi / 64
            x = 0.534 * f * cos(t)
            y = -0.354 + 0.314 * f * sin(t)
            ring.append((x, y, 0.213 + h - 0.066 * (x / 0.534) ** 2))
        rings.append(ring)
    _surface(head, "Curved visor", rings, "gold")
    _wordmark(head)


def _face(head):
    profile = [
        (-0.471, 0.065, 0.09),
        (-0.458, 0.177, 0.196),
        (-0.429, 0.278, 0.27),
        (-0.381, 0.37, 0.352),
        (-0.319, 0.442, 0.404),
        (-0.247, 0.482, 0.435),
        (-0.161, 0.501, 0.45),
        (-0.069, 0.509, 0.456),
        (0.019, 0.507, 0.456),
        (0.118, 0.50, 0.448),
        (0.22, 0.48, 0.42),
        (0.324, 0.389, 0.362),
        (0.41, 0.21, 0.206),
        (0.43, 0.02, 0.02),
    ]
    _loft(head, "Cheeks & chin", profile, "skin", power=0.86, n=64)
    _oval(head, "Hair", (0, 0.135, 0.031), (0.526, 0.404, 0.448), "hair", n=40)
    for s in (-1, 1):
        _oval(head, "Ear", (s * 0.504, -0.015, -0.086), (0.099, 0.082, 0.124), "skin")
        _oval(head, "Ear inner", (s * 0.54, -0.078, -0.084), (0.04, 0.019, 0.066), "ear")
        _oval(
            head,
            "Temple curl",
            (s * 0.469, -0.165, 0.073),
            (0.067, 0.125, 0.129),
            "hair",
            -0.09 * s,
        )
        _oval(
            head, "Side lock", (s * 0.437, -0.238, 0.115), (0.067, 0.079, 0.084), "hair", -0.27 * s
        )
        eye = _obj(head, "Eye pivot", pos=(s * 0.205, -0.434, -0.051))
        eye.rotation_euler.z = s * 0.309
        _eyes.append(eye)
        _oval(eye, "Espresso", (0, 0, 0), (0.062, 0.034, 0.087), "eye", n=32)
        _oval(eye, "Spark", (-0.017, -0.032, 0.035), (0.016, 0.008, 0.016), "glint", n=16)
        _oval(eye, "Reflection", (0.02, -0.029, -0.039), (0.007, 0.006, 0.007), "ivory", n=12)
        cheek = _oval(head, "Blush", (s * 0.303, -0.382, -0.162), (0.068, 0.016, 0.029), "blush")
        cheek.rotation_euler.z = s * 0.57
        brow = []
        for k in range(12):
            u = k / 11
            x = 0.129 + 0.159 * u
            brow.append(
                (
                    s * x,
                    -0.45 * (1 - (x / 0.5) ** 2.326) ** 0.43 - 0.005,
                    0.081 + 0.028 * sin(u * pi) - 0.004 * u,
                )
            )
        _tube(
            head,
            "Brow",
            brow,
            [0.008, 0.015, 0.019, 0.02, 0.02, 0.02, 0.02, 0.019, 0.018, 0.016, 0.013, 0.006],
            "hair",
        )
    for x, y, z, w, a in [
        (-0.332, -0.337, 0.154, 0.082, 0.57),
        (-0.246, -0.381, 0.172, 0.074, 0.50),
        (0.364, -0.296, 0.151, 0.078, -0.54),
    ]:
        _oval(head, "Fringe", (x, y, z), (w, 0.037, 0.04), "hair", a)
    _oval(head, "Button nose", (0, -0.452, -0.123), (0.053, 0.047, 0.041), "nose")
    smile = []
    for i in range(21):
        u = i / 10 - 1
        smile.append((0.106 * u, -0.443 + 0.004 * u * u, -0.242 + 0.045 * u * u))
    _tube(head, "Smile", smile, 0.013, "smile")
    for p in (smile[0], smile[-1]):
        _oval(head, "Smile end", p, (0.013, 0.013, 0.013), "smile", n=12)
    _cap(head)


def _clothes(root):
    for s in (-1, 1):
        shoe = _obj(root, "Trainer", pos=(s * 0.205, 0, 0))
        shoe.rotation_euler.z = s * 0.148
        _loft(
            shoe,
            "Rubber sole",
            [
                (0, 0.128, 0.22, -0.052),
                (0.009, 0.151, 0.244, -0.053),
                (0.026, 0.158, 0.25, -0.053),
                (0.077, 0.158, 0.25, -0.053),
                (0.09, 0.15, 0.247, -0.053),
            ],
            "ivory",
            power=0.72,
        )
        _loft(
            shoe,
            "Upper",
            [
                (0.073, 0.151, 0.242, -0.053),
                (0.103, 0.154, 0.242, -0.054),
                (0.144, 0.15, 0.231, -0.053),
                (0.171, 0.146, 0.203, -0.03),
                (0.194, 0.14, 0.173, -0.002),
                (0.245, 0.134, 0.15, 0.014),
                (0.255, 0.12, 0.124, 0.02),
            ],
            "graphite",
            power=0.73,
        )
        _loft(
            shoe,
            "Ankle band",
            [
                (0.205, 0.139, 0.161, 0.01),
                (0.22, 0.141, 0.161, 0.01),
                (0.247, 0.141, 0.156, 0.013),
                (0.257, 0.133, 0.15, 0.013),
            ],
            "gold",
            power=0.79,
        )
        for k in range(3):
            _segment(
                shoe,
                "Lace",
                (-0.068, -0.226 + k * 0.034, 0.175 + k * 0.017),
                (0.068, -0.226 + k * 0.034, 0.175 + k * 0.017),
                0.012,
                "ivory",
                12,
            )
        _loft(
            root,
            "Trouser leg",
            [
                (0.234, 0.119, 0.13),
                (0.256, 0.133, 0.143),
                (0.306, 0.13, 0.142),
                (0.352, 0.145, 0.16),
                (0.38, 0.151, 0.163),
                (0.413, 0.149, 0.158),
                (0.55, 0.168, 0.184),
                (0.702, 0.17, 0.182),
            ],
            "trousers",
            (s * 0.196, 0.013, 0),
            0.82,
        )
        _loft(
            root,
            "Trouser cuff",
            [
                (0.243, 0.133, 0.146),
                (0.25, 0.142, 0.154),
                (0.308, 0.142, 0.154),
                (0.315, 0.136, 0.152),
            ],
            "rib",
            (s * 0.196, 0.013, 0),
            0.8,
        )
    _oval(root, "Hips", (0, 0.013, 0.672), (0.367, 0.206, 0.168), "trousers", n=32)
    _loft(
        root,
        "Bomber",
        [
            (0.634, 0.297, 0.175),
            (0.647, 0.337, 0.211),
            (0.706, 0.358, 0.226),
            (0.758, 0.382, 0.249),
            (0.87, 0.39, 0.255),
            (1.095, 0.378, 0.236),
            (1.221, 0.39, 0.218),
            (1.273, 0.379, 0.201),
            (1.33, 0.313, 0.18),
            (1.355, 0.246, 0.16),
            (1.36, 0.16, 0.148),
        ],
        "jacket",
        power=0.8,
    )
    _loft(
        root,
        "Waistband",
        [(0.626, 0.318, 0.195), (0.634, 0.351, 0.22), (0.695, 0.357, 0.227), (0.71, 0.347, 0.217)],
        "rib",
        power=0.82,
    )
    _loft(root, "Neck", [(1.26, 0.152, 0.147), (1.54, 0.157, 0.142)], "skin")
    _loft(
        root,
        "Collar",
        [(1.299, 0.212, 0.186), (1.34, 0.213, 0.198), (1.418, 0.197, 0.173), (1.431, 0.187, 0.158)],
        "rib",
    )
    _loft(
        root,
        "Collar trim",
        [(1.397, 0.203, 0.182), (1.42, 0.199, 0.176), (1.424, 0.198, 0.174)],
        "gold",
    )
    _tube(
        root,
        "Zip",
        [
            (0, -0.22, 0.64),
            (0, -0.228, 0.693),
            (0, -0.253, 0.765),
            (0, -0.259, 0.87),
            (0, -0.24, 1.095),
            (0, -0.219, 1.228),
            (0, -0.19, 1.317),
            (0, -0.194, 1.36),
        ],
        0.011,
        "marigold",
    )
    _box(root, "Zipper pull", (0, -0.227, 1.243), (0.043, 0.03, 0.096), "gold", 0.009)
    _box(root, "Pull cutout", (0, -0.243, 1.22), (0.021, 0.006, 0.02), "ink", 0.003)
    tag = _obj(root, "ID", pos=(-0.19, -0.224, 1.127))
    tag.rotation_euler.z = -0.22
    _box(tag, "Yellow badge", (0, 0, 0), (0.19, 0.026, 0.097), "gold", 0.012)
    _oval(tag, "Profile", (-0.054, -0.014, 0.009), (0.015, 0.006, 0.016), "ink", n=12)
    _oval(tag, "Profile", (-0.054, -0.014, -0.014), (0.024, 0.006, 0.011), "ink", n=12)
    for k in range(2):
        _box(
            tag,
            "Name strip",
            (0.022 - k * 0.01, -0.015, 0.013 - k * 0.026),
            (0.093 - k * 0.02, 0.008, 0.01),
            "ink",
            0.003,
        )
    _segment(
        root, "Pocket edge", (-0.30, -0.202, 0.932), (-0.169, -0.248, 0.787), 0.015, "graphite"
    )


def _sleeve(root, shoulder, elbow):
    p, q = Vector(shoulder), Vector(elbow)
    d = q - p

    axis = d.normalized()
    cap = [p - r * axis for r in (0.153, 0.145, 0.122, 0.089, 0.048)]
    _tube(
        root,
        "Short sleeve",
        cap + [p + t * d for t in (0, 0.28, 0.66, 0.78, 0.825, 0.85)],
        [0.01, 0.049, 0.093, 0.126, 0.145, 0.153, 0.151, 0.145, 0.142, 0.135, 0.076],
        "jacket",
        n=32,
    )
    _tube(
        root,
        "Cuff stripe",
        [p + t * d for t in (0.6, 0.61, 0.722, 0.731)],
        [0.146, 0.149, 0.147, 0.142],
        "gold",
        n=32,
    )
    _oval(root, "Elbow", elbow, (0.115, 0.115, 0.115), "skin")


def _greeting(root):
    global _elbow, _wrist
    pivot = (-0.691, -0.089, 1.143)
    _sleeve(root, (-0.35, 0.007, 1.224), pivot)
    _elbow = _obj(root, "Waving arm", pos=pivot)
    _loft(
        _elbow,
        "Forearm",
        [
            (-0.044, 0.101, 0.101),
            (0.009, 0.115, 0.114),
            (0.103, 0.108, 0.107),
            (0.206, 0.09, 0.094),
            (0.315, 0.081, 0.082),
            (0.367, 0.082, 0.077),
        ],
        "skin",
    )
    _loft(
        _elbow,
        "Watch strap",
        [
            (0.228, 0.091, 0.094),
            (0.235, 0.098, 0.097),
            (0.302, 0.097, 0.094),
            (0.309, 0.087, 0.089),
        ],
        "rib",
    )
    _box(_elbow, "Watch", (0, -0.087, 0.269), (0.105, 0.04, 0.087), "graphite", 0.018)
    _box(_elbow, "Dial", (0, -0.109, 0.269), (0.082, 0.011, 0.062), "ink", 0.005)
    _segment(
        _elbow, "Dial mark", (-0.017, -0.115, 0.264), (0.013, -0.115, 0.277), 0.005, "gold", 10
    )
    _wrist = _obj(_elbow, "Wrist", pos=(0, 0, 0.345))
    _oval(_wrist, "Heel of hand", (0, 0, 0.01), (0.085, 0.075, 0.078), "skin")
    _oval(_wrist, "Palm", (0, 0, 0.102), (0.128, 0.076, 0.143), "skin", n=28)
    for j, (x, dx, h) in enumerate(
        [
            (-0.086, -0.041, 0.281),
            (-0.030, -0.019, 0.342),
            (0.031, 0.013, 0.368),
            (0.086, 0.042, 0.334),
        ]
    ):
        _segment(
            _wrist,
            "Finger",
            (x, 0, 0.155),
            (x + dx, -0.007, h),
            0.035 if j == 0 else 0.0375,
            "skin",
        )
    _segment(_wrist, "Thumb", (0.066, -0.019, 0.064), (0.174, -0.042, 0.175), 0.045, "skin")


def _package(root):
    # The customer's order sits in the crook of the opposite arm.
    elbow = (0.636, -0.13, 0.913)
    _sleeve(root, (0.347, 0.027, 1.217), elbow)
    _tube(
        root,
        "Supporting forearm",
        [
            elbow,
            (0.679, -0.213, 0.851),
            (0.691, -0.339, 0.814),
            (0.673, -0.463, 0.807),
            (0.61, -0.568, 0.831),
        ],
        [0.106, 0.113, 0.113, 0.103, 0.085],
        "skin",
        n=24,
    )
    box = _obj(root, "Order", pos=(0.393, -0.358, 1.029))
    box.rotation_euler.y = -0.062
    _box(box, "Kraft carton", (0, 0, 0), (0.521, 0.44, 0.43), "kraft", 0.021)
    _box(box, "Parcel tape", (-0.063, 0, 0.215), (0.10, 0.421, 0.005), "tape", 0.002)
    _box(box, "Parcel tape return", (-0.063, -0.220, 0.112), (0.10, 0.005, 0.187), "tape", 0.002)
    _segment(
        box, "Flap seam", (-0.064, -0.208, 0.217), (-0.064, 0.207, 0.217), 0.0027, "crease", 10
    )
    _box(box, "Shipping label", (0.109, -0.221, 0.062), (0.22, 0.006, 0.148), "paper", 0.003)
    for i, width in enumerate((0.145, 0.101)):
        _box(
            box,
            "Print",
            (0.019 + width / 2, -0.225, 0.114 - i * 0.021),
            (width, 0.003, 0.009),
            "ink",
            0.001,
        )
    for i, w in enumerate([6, 3, 6, 4, 7, 3, 3, 6, 4, 3, 5, 4, 3, 5, 6, 3, 7, 3, 4, 5]):
        _box(
            box,
            "Barcode",
            (0.018 + i * 0.0094, -0.225, 0.034),
            (w * 0.001, 0.003, 0.059),
            "ink",
            0.001,
        )
    for x in (-0.201, -0.15):
        _box(box, "This way up", (x, -0.221, -0.085), (0.011, 0.004, 0.065), "crease", 0.001)
        for side in (-1, 1):
            _segment(
                box,
                "Arrow",
                (x, -0.221, -0.05),
                (x + 0.015 * side, -0.221, -0.068),
                0.006,
                "crease",
                10,
            )
    _box(box, "Arrow line", (-0.175, -0.221, -0.133), (0.098, 0.004, 0.012), "crease", 0.001)
    _oval(root, "Supporting palm", (0.562, -0.525, 0.842), (0.127, 0.088, 0.092), "skin", -0.21)
    for j in range(4):
        x = 0.445 + 0.059 * j
        _segment(
            root,
            "Curled finger",
            (x, -0.579, 0.837),
            (x - 0.012, -0.595, 0.958 - abs(j - 1) * 0.017),
            0.031,
            "skin",
            14,
        )
    _segment(
        root, "Supporting thumb", (0.657, -0.497, 0.865), (0.666, -0.508, 1.022), 0.041, "skin"
    )


def build(portrait=False):
    """Create one hierarchy in the active collection. Return its root."""
    global _head
    _eyes.clear()
    _material("skin", "F0AB7B", 0.51)
    _material("ear", "DA7959")
    _material("nose", "F09D6D")
    _material("blush", "EB886D")
    _material("hair", "32201D", 0.39)
    _material("eye", "23171A", 0.22)
    _material("glint", "FFFFFC", 0.2, emission=0.8)
    _material("smile", "482122")
    _material("ink", "1C1716")
    _material("jacket", "2B303B", 0.59)
    _material("rib", "191E26", 0.62)
    _material("trousers", "222631", 0.63)
    _material("graphite", "363942", 0.46)
    _material("gold", "FFBE22", 0.42)
    _material("marigold", "E89411")
    _material("ivory", "F9F4DF")
    _material("kraft", "CD8952", 0.69)
    _material("tape", "E6AF6B", 0.39)
    _material("crease", "814B30")
    _material("paper", "FFF6E5", 0.7)
    root = _obj(None, "Imperial attendant")
    _head = _obj(root, "Head pivot", pos=(0, -0.021, 1.897))
    _face(_head)
    if portrait:
        _head.location = (0, 0, 0)
        return _head
    _clothes(root)
    _package(root)
    _greeting(root)
    pose(0)
    return root


def pose(t):
    """Sample the two extremes of the greeting. Apply timing externally."""
    _head.rotation_euler = (radians(-12), radians(-3 + 4 * t), radians(-6 + 2 * t))
    _elbow.rotation_euler = (radians(15), radians(-20 - 15 * t), radians(9))
    _wrist.rotation_euler = (radians(-3), radians(-4 - 12 * t), radians(-14))
    blink(0)


def blink(amount):
    for eye in _eyes:
        eye.scale.z = max(0.085, 1 - amount)

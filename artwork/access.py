"""Login illustration. Uses the same studio and employee as the storefront."""

import sys
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
import attendant
import store as s


def plate(pos, width, height, depth, radius, material, edge=0.018, horizontal=False):
    """Rounded rectangle with corner radius independent of panel thickness."""
    pts = []
    for i, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for j in range(13):
            a = (i + j / 12) * pi / 2
            pts.append(
                (
                    sx * (width / 2 - radius) + radius * cos(a),
                    sy * (height / 2 - radius) + radius * sin(a),
                )
            )
    count = len(pts)
    verts = [(x, y, z) for z in (-depth / 2, depth / 2) for x, y in pts]
    faces = [tuple(reversed(range(count))), tuple(range(count, count * 2))]
    for i in range(count):
        j = (i + 1) % count
        faces.append((i, j, j + count, i + count))
    mesh = bpy.data.meshes.new("Panel")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    o = bpy.data.objects.new("Panel", mesh)
    s.scene.collection.objects.link(o)
    o.location = pos
    if not horizontal:
        o.rotation_euler = s.front
    return s.finish(o, material, edge)


def reader():
    # A two-piece graphite enclosure with a continuous amber optical band.
    for z, w, d, h, r, finish, bevel in [
        (0.080, 5.48, 2.52, 0.16, 0.51, s.rubber, 0.067),
        (0.254, 5.86, 2.88, 0.34, 0.62, s.ink, 0.094),
        (0.432, 5.86, 2.88, 0.070, 0.62, s.lit_gold, 0.021),
        (0.596, 5.87, 2.89, 0.28, 0.62, s.trim, 0.115),
        (0.734, 5.58, 2.6, 0.062, 0.5, s.ink, 0.028),
    ]:
        plate((0, 0, z), w, d, h, r, finish, bevel, True)
    # Card guide and illuminated scanner window.
    plate((-1.02, 0.16, 0.794), 3.37, 0.78, 0.15, 0.235, s.iron, 0.058, True)
    plate((-1.02, 0.16, 0.868), 3.22, 0.55, 0.062, 0.163, s.rubber, 0.021, True)
    plate((-1.02, -0.15, 0.88), 2.8, 0.044, 0.03, 0.021, s.lamp, 0.012, True)
    for i in range(6):
        plate((2.38, 0.644 + i * 0.093, 0.762), 0.32, 0.052, 0.025, 0.02, s.rubber, 0.01, True)
    for i in range(3):
        plate(
            (1.79 + i * 0.168, -1.427, 0.253),
            0.104,
            0.056,
            0.046,
            0.026,
            s.lamp if i == 0 else s.iron,
        )
    for x in [-2.27, -1.98, -1.69]:
        plate((x, -1.427, 0.25), 0.15, 0.055, 0.05, 0.024, s.iron)
    # Contactless reader icon, drawn on the lid with raised traces.
    x, y = -1.12, -0.97
    s.cylinder((x, y, 0.785), 0.059, 0.025, s.lit_gold)
    for r in (0.19, 0.345, 0.5):
        arc = [(x + r * sin(a * 0.049), y + r * cos(a * 0.049), 0.786) for a in range(-16, 17)]
        s.tube(arc, 0.027, s.lit_gold, True)
    for x in (-2.36, 0.018):
        s.cylinder((x, -0.853, 0.77), 0.068, 0.022, s.iron)
        s.box((x, -0.853, 0.781), (0.085, 0.021, 0.008), s.ink, 0.002, (0, 0, 0.4))


def badge():
    # A rigid staff badge. The character is a shallow relief in the round bezel.
    fixed = set(s.scene.objects)
    plate((0, 0, 1.796), 2.94, 3.98, 0.275, 0.27, s.trim, 0.072)
    plate((0, -0.116, 1.8), 2.86, 3.87, 0.115, 0.237, s.gold, 0.045)
    plate((0, -0.172, 1.8), 2.74, 3.75, 0.066, 0.213, s.ink, 0.03)
    plate((0, -0.204, 1.88), 2.48, 2.37, 0.052, 0.205, s.ivory, 0.02)
    s.label("IMPERIAL", (-0.319, -0.23, 3.371), 1.566, 0.268, s.lit, depth=0.021)
    s.label("PVZ", (0.875, -0.23, 3.371), 0.683, 0.268, s.lit_gold, depth=0.021)
    s.cylinder((0, -0.234, 1.875), 1.044, 0.045, s.gold, s.front, 0.019)
    s.cylinder((0, -0.264, 1.875), 0.975, 0.047, s.iron, s.front, 0.018)
    portrait = attendant.build(portrait=True)
    portrait.location = (0, -0.341, 1.813)
    portrait.scale = (1.43, 0.46, 1.43)
    portrait.rotation_euler = (radians(-6), radians(-4), radians(4))
    # A decorative bar pattern with no encoded user data.
    x = -1.157
    while x < 0.60:
        w = s.rng.choice([0.017, 0.024, 0.044, 0.022, 0.062])
        s.box((x + w / 2, -0.223, 0.411), (w, 0.029, 0.314), s.ivory, 0.004)
        x += w + s.rng.choice([0.02, 0.022, 0.028, 0.045])
    for y, length in [(0.48, 0.47), (0.346, 0.32)]:
        plate((0.78 + length / 2, -0.216, y), length, 0.071, 0.053, 0.035, s.gold)
    # Brushed steel clip with rubber strap and brass rivet.
    plate((0, 0, 3.842), 0.863, 0.43, 0.464, 0.14, s.chrome, 0.067)
    plate((0, 0.037, 4.099), 0.553, 0.64, 0.20, 0.129, s.rubber, 0.063)
    plate((0, -0.072, 4.213), 0.364, 0.152, 0.036, 0.059, s.gold, 0.012)
    plate((0, -0.236, 3.842), 0.721, 0.292, 0.041, 0.086, s.iron, 0.017)
    s.cylinder((0, -0.269, 3.842), 0.09, 0.042, s.sun, s.front, 0.016)
    for obj in set(s.scene.objects) - fixed:
        if not obj.parent:
            obj.location += Vector((-1.02, 0.16, 0.865))


def lock():
    # Enamel lock body, steel shoulders and recessed escutcheon.
    x, y, z = 1.412, -0.432, 0.768
    plate((x, y, z + 0.856), 2.298, 1.71, 1.023, 0.318, s.gold, 0.15)
    plate((x, y - 0.5, z + 0.858), 2.093, 1.515, 0.109, 0.257, s.gold, 0.052)
    for a in [-1, 1]:
        s.cylinder((x + 0.653 * a, y, z + 1.723), 0.261, 0.059, s.trim, bevel=0.02)
        s.cylinder((x + 0.653 * a, y, z + 1.756), 0.218, 0.023, s.rubber, bevel=0.008)
    # Escutcheon
    for radius, material, off in [(0.55, s.gold, 0.564), (0.495, s.sun, 0.595)]:
        s.cylinder((x, y - off, z + 0.852), radius, 0.074, material, s.front, 0.032)
    s.cylinder((x, y - 0.642, z + 0.951), 0.183, 0.051, s.rubber, s.front, 0.023)
    plate((x, y - 0.645, z + 0.724), 0.166, 0.405, 0.04, 0.067, s.rubber, 0.018)
    # The long leg pivots in the right-hand bushing.
    pts = [(-1.306, 0, -0.09), (-1.306, 0, 0.564)]
    for j in range(1, 65):
        a = pi * (1 - j / 64)
        pts.append((-0.653 + 0.653 * cos(a), 0, 0.564 + 0.653 * sin(a)))
    pts.append((0, 0, -0.72))
    arc = s.tube(pts, 0.173, s.chrome)
    arc.location = (x + 0.653, y, z + 1.76)
    return arc


def pose(t):
    # Slide the short leg fully out of the bushing before rotating the bow.
    lift = min(1, t * 2)
    swivel = max(0, t * 2 - 1)
    arc.location.z = 2.528 + 0.175 * (1 - cos(pi * lift))
    arc.rotation_euler.z = radians(-14.5 * (1 - cos(pi * swivel)))


s.scene.render.resolution_x = 1080
s.scene.render.resolution_y = 900
s.scene.cycles.samples = 8 if s.preview else 84
s.camera((0, 0, 2.42), (6.9, -19.5, 6.6), 7.52)
reader()
badge()
arc = lock()
pose(0)
s.render("access")
if s.preview:
    pose(1)
    s.render("unlock")
else:
    # Render two non-overlapping areas at identical scale and pack them into
    # a single sheet. The original lighting and clear backdrop are preserved.
    r = s.scene.render
    r.use_border = r.use_crop_to_border = True
    s.scene.cycles.samples = 40
    for i in range(1, 29):
        if i <= 24:
            x, y = 552, 180
            pose(i / 24)
        else:
            x, y = 240, 192
            pose(0)
            attendant.blink((i - 24) / 4)
        r.border_min_x, r.border_max_x = x / 1080, (x + 312) / 1080
        r.border_min_y, r.border_max_y = (900 - y - 348) / 900, (900 - y) / 900
        s.render(f"frame-{i:02d}")

"""Model and render the Imperial pickup point in Blender 4.3 (Cycles).

Run with blender -b -t 4 -P artwork/store.py -- <output directory> [preview].
See artwork/README.md for the web export.
"""

import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :]
out = Path(args[0]).resolve()
out.mkdir(parents=True, exist_ok=True)
preview = "preview" in args
sys.path.insert(0, str(Path(__file__).parent))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 9 if preview else 96
scene.cycles.max_bounces = 5
scene.cycles.use_denoising = False
scene.cycles.use_adaptive_sampling = False
scene.render.film_transparent = True
scene.render.use_persistent_data = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.world = bpy.data.worlds.new("Sky")
scene.world.color = (0.51, 0.58, 0.77)
scene.render.resolution_percentage = 60 if preview else 100
scene.render.resolution_x = 1440
scene.render.resolution_y = 1040
rng = random.Random(127)
pi = math.pi
rad = math.radians
front = (pi / 2, 0, 0)
side = (pi / 2, 0, pi / 2)
font = bpy.data.fonts.load("/usr/share/fonts/truetype/open-sans/OpenSans-ExtraBold.ttf")


def mat(code, rough=0.42, metal=0, glow=0):
    m = bpy.data.materials.new(code)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    color = tuple((n / 255) ** 2.2 for n in bytes.fromhex(code)) + (1,)
    b.inputs["Base Color"].default_value = color
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if glow:
        b.inputs["Emission Color"].default_value = color
        b.inputs["Emission Strength"].default_value = glow
    return m


ink = mat("1b202b", 0.3, 0.25)
trim = mat("303741", 0.31, 0.33)
iron = mat("454955", 0.3, 0.38)
rubber = mat("10141c")
gold = mat("ffae08", 0.32, 0.14)
sun = mat("ffc019", 0.32, 0.12)
ivory = mat("fff2d6")
white = mat("faf7f0")
lamp = mat("ffce66", glow=4)
lit = mat("fff3dc", 0.27, glow=1.6)
lit_gold = mat("ffb100", 0.27, glow=0.65)
walk = mat("a6a6a2")
walk_light = mat("bebbb2")
wood = mat("b66b31")
ply = mat("d9944a")
kraft = mat("bf7a39")
kraft2 = mat("e0a461")
tape = mat("ffe5a0", 0.33)
sage = mat("84aa45")
fern = mat("528540")
pine = mat("24624e")
green = mat("39794c")
glass = mat("2c3944", 0.24, 0.65)
sheen = mat("384754", 0.22, 0.62)
chrome = mat("c4d2da", 0.2, 0.75)


def finish(o, material, bevel=0):
    o.data.materials.append(material)
    if bevel:
        mod = o.modifiers.new("Soft edge", "BEVEL")
        mod.width = bevel
        mod.segments = 4
        mod.harden_normals = True
        o.modifiers.new("Normals", "WEIGHTED_NORMAL")
    return o


def primitive(p, rot, material, bevel, create, smooth=False, **kwargs):
    bm = bmesh.new()
    create(bm, **kwargs)
    if smooth:
        for face in bm.faces:
            face.smooth = len(face.verts) <= 4
    mesh = bpy.data.meshes.new(material.name)
    bm.to_mesh(mesh)
    bm.free()
    o = bpy.data.objects.new(material.name, mesh)
    scene.collection.objects.link(o)
    o.location, o.rotation_euler = p, rot
    return finish(o, material, bevel)


def box(p, size, material, bevel=0.025, rot=(0, 0, 0)):
    o = primitive(p, rot, material, bevel, bmesh.ops.create_cube, size=1)
    for v in o.data.vertices:
        v.co = [x * y for x, y in zip(v.co, size)]
    return o


def cylinder(p, radius, height, material, rot=(0, 0, 0), bevel=0.015, bottom=None):
    return primitive(
        p,
        rot,
        material,
        bevel,
        bmesh.ops.create_cone,
        True,
        segments=48,
        radius1=bottom or radius,
        radius2=radius,
        depth=height,
        cap_ends=True,
    )


def orb(p, size, material, rot=(0, 0, 0)):
    o = primitive(
        p, rot, material, 0, bmesh.ops.create_uvsphere, True, u_segments=24, v_segments=14, radius=1
    )
    o.scale = size
    return o


def tube(points, width, material, rounded=False):
    data = bpy.data.curves.new("Line", "CURVE")
    data.dimensions = "3D"
    data.bevel_depth = width
    data.bevel_resolution = 4
    data.use_fill_caps = True
    line = data.splines.new("POLY")
    line.points.add(len(points) - 1)
    for v, p in zip(line.points, points):
        v.co = (*p, 1)
    ob = bpy.data.objects.new("Line", data)
    scene.collection.objects.link(ob)
    data.materials.append(material)
    if rounded:
        for p in points:
            orb(p, (width,) * 3, material)
    return ob


def label(text, p, w, h, material, rot=front, depth=0.01):
    data = bpy.data.curves.new(text, "FONT")
    data.body = text
    data.font = font
    data.align_x = "CENTER"
    data.align_y = "CENTER"
    data.extrude = depth
    data.bevel_depth = 0.007
    data.space_character = 1.03
    o = bpy.data.objects.new(text, data)
    scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    o.scale = (w / o.dimensions.x, h / o.dimensions.y, 1)
    o.location = p
    o.rotation_euler = rot
    data.materials.append(material)


def light(pos, target, power, size, color=(1, 1, 1)):
    data = bpy.data.lights.new("Softbox", "AREA")
    data.energy = power
    data.shape = "DISK"
    data.size = size
    data.color = color
    o = bpy.data.objects.new("Softbox", data)
    scene.collection.objects.link(o)
    o.location = pos
    o.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()


def camera(target, vector, width):
    data = bpy.data.cameras.new("Product")
    data.type = "ORTHO"
    data.ortho_scale = width
    cam = bpy.data.objects.new("Product", data)
    scene.collection.objects.link(cam)
    cam.location = Vector(target) + Vector(vector)
    cam.rotation_euler = (-Vector(vector)).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    return cam


def parcel(x, y, z, w, d, h, decorate=True):
    box((x, y, z + h / 2), (w, d, h), rng.choice([ply, kraft, kraft2]), 0.024)
    box((x, y, z + h / 2), (w * 0.18, d + 0.01, h + 0.012), tape, 0.009)
    if decorate:
        box(
            (x + w * 0.27, y - d / 2 - 0.003, z + h * 0.60),
            (w * 0.27, 0.012, h * 0.37),
            white,
            0.004,
        )
        for i in range(6):
            box(
                (x + w * (0.18 + i * 0.033), y - d / 2 - 0.012, z + h * 0.6),
                (w * rng.choice([0.013, 0.023]), 0.005, 0.19 * h),
                rubber,
                0,
            )
        box((x - w * 0.29, y, z + h + 0.004), (0.22 * w, 0.46 * d, 0.01), ivory, 0.004)


def plant(x, y, size):
    cylinder((x, y, 0.27 * size), 0.32 * size, 0.54 * size, ivory, bottom=0.245 * size, bevel=0.04)
    cylinder((x, y, 0.55 * size), 0.335 * size, 0.10 * size, white, bevel=0.022)
    cylinder((x, y, 0.601 * size), 0.286 * size, 0.015 * size, rubber, bevel=0)
    for i in range(18):
        a = i * 2.4
        lean = 0.22 + i * 0.059
        r = math.sin(lean) * 0.29 * size
        orb(
            (x - r * math.sin(a), y + r * math.cos(a), size * (0.6 + 0.305 * math.cos(lean))),
            (0.11 * size, 0.062 * size, rng.uniform(0.31, 0.44) * size),
            [sage, fern, green, pine][i // 5],
            (-lean, 0, a),
        )


def foundation():
    # A stone forecourt with a dark bevel and a thin band of brass.
    box((0, 0, -0.32), (7.54, 5.82, 0.42), ink, 0.19)
    box((0, 0, -0.225), (7.55, 5.83, 0.07), gold, 0.033)
    box((0, 0, -0.13), (7.59, 5.87, 0.22), walk, 0.10)
    for i in range(9):
        for j in range(7):
            box(((i - 4) * 0.84, (j - 3) * 0.835, -0.043), (0.836, 0.831, 0.086), walk_light, 0.013)


def building():
    box((0, 2.38, 1.58), (5.87, 0.22, 3.16), wood, 0.035)
    box((-2.87, 0.89, 1.54), (0.22, 3.04, 3.08), trim, 0.05)
    box((2.72, 0.89, 1.54), (0.44, 3.04, 3.08), ink, 0.05)
    for i in range(23):
        box((2.954, -0.54 + 0.13 * i, 1.54), (0.074, 0.064, 3.08), trim, 0.021)
    box((0, 0.9, 0.055), (5.8, 3.10, 0.11), ply)
    box((0, 0.88, 2.96), (5.91, 3.24, 0.19), wood, 0.06)
    # Display shelves, warm timber slats, pendant lamps and the till.
    for i in range(32):
        box((-2.68 + i * 0.165, 2.225, 1.48), (0.155, 0.1, 2.8), ply, 0.014)
    for x in [-2.29, -0.88, 0.53, 1.94]:
        box((x, 1.84, 1.34), (0.07, 0.6, 2.61), ink)
    for i in range(4):
        z = 0.24 + i * 0.58
        box((-0.18, 1.83, z), (4.34, 0.66, 0.08), trim, 0.018)
        for a in range(3):
            x = -1.585 + 1.41 * a
            parcel(x - 0.31, 1.77, z + 0.04, 0.59, 0.45, rng.uniform(0.30, 0.48))
            parcel(x + 0.34, 1.78, z + 0.04, 0.55, 0.42, rng.uniform(0.30, 0.48))
    for x in [-1.9, -0.35, 1.38]:
        cylinder((x, 0.36, 2.66), 0.017, 0.44, rubber)
        cylinder((x, 0.36, 2.37), 0.075, 0.20, ink, bottom=0.19)
        cylinder((x, 0.36, 2.27), 0.166, 0.021, lit)
    light((-0.4, 0.44, 2.74), (-0.2, 0.65, 0.3), 148, 2.4, (1, 0.57, 0.23))
    box((-1.16, 0.13, 0.61), (2.92, 0.59, 1.09), ply, 0.05)
    box((-1.16, 0.13, 1.17), (3.04, 0.74, 0.12), ivory, 0.035)
    parcel(-1.81, 0.06, 1.23, 0.59, 0.48, 0.42)
    box((-0.64, 0.1, 1.44), (0.1, 0.16, 0.41), trim)
    box((-0.64, 0.1, 1.61), (0.59, 0.09, 0.39), ink, 0.035, (rad(-12), 0, 0))
    box((-0.64, 0.04, 1.61), (0.13, 0.01, 0.045), gold, 0.005)
    # Street frontage, open window, door and handles.
    for x in [-2.81, 0.40, 2.66]:
        box((x, -0.625, 1.51), (0.3, 0.27, 2.99), ink, 0.035)
    box((-1.2, -0.63, 0.40), (3.13, 0.23, 0.8), trim)
    box((-1.2, -0.72, 0.85), (3.14, 0.33, 0.13), gold)
    for x in [-2.605, -1.13, 0.19]:
        box((x, -0.68, 1.81), (0.086, 0.114, 1.82), trim, 0.018)
    box((0.39, -0.77, 1.4), (0.125, 0.055, 2.68), gold)
    fixed = set(scene.objects)
    box((1.53, -0.675, 1.41), (1.96, 0.14, 2.75), gold, 0.058)
    box((1.53, -0.751, 1.52), (1.74, 0.07, 2.37), ink, 0.035)
    box((1.53, -0.795, 1.52), (1.60, 0.04, 2.23), glass, 0.02)
    for x, w in [(1.37, 0.11), (1.64, 0.24)]:
        box((x, -0.818, 1.52), (w, 0.009, 2.05), sheen, 0.003, (0, 0.47, 0))
    box((1.54, -0.84, 2.09), (1.58, 0.075, 0.075), trim)
    box((1.53, -0.84, 0.93), (1.61, 0.045, 0.086), gold, 0.011)
    box((1.53, -0.832, 0.55), (1.61, 0.055, 0.34), trim)
    for z in [1.01, 1.52]:
        cylinder((0.965, -0.90, z), 0.035, 0.13, chrome, front)
    cylinder((0.965, -0.962, 1.265), 0.038, 0.58, chrome)
    tube([(1.29, -0.835, 1.53), (1.625, -0.835, 1.92), (1.96, -0.835, 1.53)], 0.009, ivory)
    box((1.625, -0.854, 1.51), (0.88, 0.07, 0.29), sun, 0.032)
    label("ОТКРЫТО", (1.625, -0.9, 1.51), 0.71, 0.108, ink, depth=0.006)
    hinge = bpy.data.objects.new("Right jamb", None)
    hinge.location = (2.51, -0.675, 0)
    for part in set(scene.objects) - fixed:
        part.parent = hinge
        part.location -= hinge.location
    scene.collection.objects.link(hinge)
    box((1.51, -1.135, 0.038), (1.82, 0.67, 0.074), rubber, 0.036)
    for i in range(7):
        box((1.51, -0.9 - 0.077 * i, 0.077), (1.74, 0.024, 0.016), iron, 0.007)
    # Lightbox crown and raised illuminated lettering.
    box((0, 0.735, 3.50), (6.22, 3.66, 1.05), ink, 0.14)
    box((0, 0.735, 3.032), (6.22, 3.66, 0.125), gold, 0.06)
    box((0, 0.735, 4.013), (6.16, 3.58, 0.15), trim, 0.07)
    box((0, 0.735, 4.08), (5.79, 3.28, 0.045), ink, 0.022)
    for y in [-0.93, 2.4]:
        box((0, y, 4.1), (5.94, 0.085, 0.079), iron, 0.035)
    for x in [-2.928, 2.928]:
        box((x, 0.735, 4.1), (0.085, 3.36, 0.079), iron, 0.035)
    # HVAC plinth, top fan grilles and a conduit.
    box((1.22, 1.41, 4.22), (1.65, 0.88, 0.25), iron, 0.06)
    for i in range(11):
        box((0.61 + 0.122 * i, 0.965, 4.22), (0.072, 0.03, 0.107), ink, 0.014)
    for x in [0.853, 1.58]:
        cylinder((x, 1.41, 4.36), 0.337, 0.054, trim)
        cylinder((x, 1.41, 4.39), 0.299, 0.02, rubber)
        for i in range(-4, 5):
            box(
                (x, 1.41 + i * 0.06, 4.405),
                (0.60 * (1 - (i / 5) ** 2) ** 0.5, 0.024, 0.021),
                iron,
                0.009,
            )
        cylinder((x, 1.41, 4.417), 0.086, 0.034, iron)
    for i in range(2):
        tube(
            [
                (0.42, 1.28 + i * 0.14, 4.19),
                (-0.39 - i * 0.14, 1.28 + i * 0.14, 4.19),
                (-0.39 - i * 0.14, 0.5, 4.19),
                (-0.39 - i * 0.14, 0.5, 4.1),
            ],
            0.038,
            iron,
            True,
        )
    box((-0.46, 0.46, 4.133), (0.37, 0.23, 0.087), iron)
    label("IMPERIAL", (-0.9, -1.112, 3.561), 3.4, 0.53, lit, depth=0.054)
    label("PVZ", (1.91, -1.112, 3.561), 1.47, 0.53, lit_gold, depth=0.054)
    # Striped canvas awning with rounded valance.
    for i in range(11):
        x = -2.834 + i * 0.309
        c = gold if i % 2 == 0 else ivory
        box((x, -1.095, 2.786), (0.315, 0.89, 0.105), c, 0.035, (rad(24), 0, 0))
        box((x, -1.485, 2.53), (0.315, 0.115, 0.25), c, 0.055)
    # Projecting enamel sign with a parcel outline on a circular disc.
    x, y, z = 3.38, -0.565, 2.70
    box((3.22, y, z), (0.68, 0.114, 0.13), rubber)
    cylinder((x, y, z), 0.56, 0.23, ink, front, 0.055)
    cylinder((x, y - 0.119, z), 0.48, 0.06, sun, front, 0.027)
    a = 0.292
    points = [
        (x + a * math.sin(i * pi / 3), y - 0.156, z + a * math.cos(i * pi / 3)) for i in range(6)
    ]
    tube(points + [points[0]], 0.026, ink, True)
    tube([points[5], (x, y - 0.156, z), points[1]], 0.025, ink, True)
    tube([(x, y - 0.156, z), points[3]], 0.026, ink)
    tube(
        [(x - 0.127, y - 0.156, z + a * 0.75), (x + 0.127, y - 0.156, z + a * 0.25)],
        0.025,
        ink,
        True,
    )

    return hinge


def street():
    plant(0.15, -1.26, 0.98)
    parcel(2.63, -1.89, 0, 0.99, 0.82, 0.83)
    parcel(2.66, -1.86, 0.83, 0.78, 0.70, 0.58)
    parcel(3.42, -1.35, 0, 0.55, 0.69, 0.56)
    plant(3.26, -0.53, 1.05)
    for x, y, s in [(3.30, 1.72, 0.79), (3.26, 1.12, 0.52), (3.29, 0.48, 0.49)]:
        cylinder((x, y, 0.41), 0.11, 0.82, wood)
        for i in range(8):
            a = i * 2.4
            r = 0.34 * s if i else 0.01
            orb(
                (x + math.sin(a) * r, y + math.cos(a) * r, 0.45 + 1.18 * s - i * 0.089 * s),
                (s * 0.52, s * 0.52, s * 0.66),
                [fern, green, sage, green, fern, pine, fern, pine][i],
            )
    plant(-3.26, 1.56, 1.18)
    for x, y in [(3.35, -2.57), (-3.50, -2.50)]:
        cylinder((x, y, 0.06), 0.145, 0.12, ink)
        cylinder((x, y, 0.32), 0.089, 0.59, gold, bevel=0.04)
        for z in [0.26, 0.47]:
            cylinder((x, y, z), 0.092, 0.093, ink)


def render(name):
    scene.render.filepath = str(out / f"{name}.png")
    bpy.ops.render.render(write_still=True)


light((-4.8, -5, 8), (0, 0, 1), 890, 5.2, (1, 0.84, 0.69))
light((5, -3, 6), (0, 0, 1.5), 385, 4.8, (0.8, 0.88, 1))
light((2, 5, 6.6), (0, 0, 1), 950, 3.4, (1, 0.75, 0.39))


def map_pin():
    # A separate, solid enamel location marker with a through-hole.
    data = bpy.data.curves.new("Locator", "CURVE")
    data.dimensions = "2D"
    data.fill_mode = "BOTH"
    data.resolution_u = 32
    data.extrude = 0.105
    data.bevel_depth = 0.061
    data.bevel_resolution = 8
    outline = data.splines.new("BEZIER")
    outline.bezier_points.add(3)
    outline.use_cyclic_u = True
    handles = [
        ((0, 0.5), (-0.28, 0.5), (0.28, 0.5)),
        ((0.5, 0), (0.5, 0.28), (0.5, -0.31)),
        ((0, -0.8), (0.06, -0.8), (-0.06, -0.8)),
        ((-0.5, 0), (-0.5, -0.31), (-0.5, 0.28)),
    ]
    for v, (pos, l, r) in zip(outline.bezier_points, handles):
        v.co = (*pos, 0)
        v.handle_left = (*l, 0)
        v.handle_right = (*r, 0)
    hole = data.splines.new("POLY")
    hole.points.add(95)
    hole.use_cyclic_u = True
    for i, point in enumerate(hole.points):
        a = i * pi / 48
        point.co = (0.27 * math.cos(a), 0.27 * math.sin(a), 0, 1)
    o = bpy.data.objects.new("Locator", data)
    scene.collection.objects.link(o)
    data.materials.append(mat("ffad03", 0.25, 0.32))
    o.rotation_euler = (pi / 2, 0, rad(-9))
    scene.render.resolution_x = 192
    scene.render.resolution_y = 224
    scene.cycles.samples = 64
    camera((0, 0, -0.15), (7, -17, 4.35), 1.66)
    render("pin")


def storefront():
    camera((0, 0, 1.65), (9, -19.5, 7.99), 10.28)
    foundation()
    hinge = building()
    street()
    import attendant

    person = attendant.build()
    person.rotation_euler.z = 0.46
    person.location = (-2.48, -2.12, 0.006)
    person.scale = (1.18,) * 3
    attendant.pose(0)
    if "door" in args:
        if preview:
            hinge.rotation_euler.z = rad(-47)
            render("open")
        else:
            r = scene.render
            r.use_border = r.use_crop_to_border = True
            r.border_min_x, r.border_max_x = 704 / 1440, 1056 / 1440
            r.border_min_y, r.border_max_y = 176 / 1040, 704 / 1040
            scene.cycles.samples = 44
            for i in range(1, 17):
                hinge.rotation_euler.z = rad(-47 * i / 16)
                render(f"door-{i:02d}")
        return
    render("store")

    # Keep the same lens, lighting, and sampling
    # seed between shots and use a camera border to render just those pixels.
    if not preview:
        r = scene.render
        r.use_border = r.use_crop_to_border = True
        r.border_min_x, r.border_max_x = 48 / 1440, 416 / 1440
        r.border_min_y, r.border_max_y = 376 / 1040, 680 / 1040
        scene.cycles.samples = 56
        for i in range(1, 21):
            if i <= 16:
                attendant.pose(i / 16)
            else:
                attendant.pose(0)
                attendant.blink((i - 16) / 4)
            render(f"pose-{i:02d}")


if __name__ == "__main__":
    if "pin" in args:
        map_pin()
    else:
        storefront()

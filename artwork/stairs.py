"""One continuous two-step cycle of the IMPERIAL employee. Export as described in README."""

import sys
from math import cos, pi, radians, sin, sqrt
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).parent))
import attendant as a
import store as s

# Camera follows a point moving at constant speed along the slope. The projected
# tread centre is (128,304) in every frame. The SVG draws the steps and shadows.
RUN, RISE = 0.70, 0.32
SCALE, FRAMES = 110, 16
AZ, EL = radians(24), radians(16)
s.scene.render.resolution_x = 256
s.scene.render.resolution_y = 384
s.scene.render.resolution_percentage = 100
s.scene.cycles.samples = 5 if s.preview else 48
s.scene.cycles.max_bounces = 3
s.camera(
    (0, 0, (304 - 192) / (SCALE * cos(EL))),
    Vector((-cos(AZ) * cos(EL), -sin(AZ) * cos(EL), sin(EL))) * 12,
    384 / SCALE,
)
s.light((1.5, 2.4, 3.8), (0, 0, 1.3), 250, 1.6, (1, 0.68, 0.28))

# Reuse the shopkeeper's face, jacket, ID card and trainers. Give the trouser
# legs articulated knees and position the jacket from its waistband.
head = a.build(portrait=True)
body = head.parent
head.location = (0, -0.021, 1.897)
a._clothes(body)
shoes = {}
for part in list(body.children):
    if part.name.startswith("Trainer"):
        shoes[1 if part.location.x > 0 else -1] = part
        part.parent = None
    if part.name.startswith(("Trouser leg", "Trouser cuff")):
        part.hide_render = True


def backpack():
    pack = a._obj(body, "Daypack", pos=(0, 0.36, 1.012))
    a._box(pack, "Body", (0, 0, 0), (0.66, 0.36, 0.73), "graphite", 0.109)
    a._box(pack, "Zip", (0, 0.04, 0), (0.668, 0.025, 0.74), "gold", 0.01)
    a._box(pack, "Front pocket", (0, 0.2, -0.115), (0.53, 0.136, 0.39), "rib", 0.066)
    a._box(pack, "Pocket flap", (0, 0.255, -0.004), (0.48, 0.035, 0.114), "gold", 0.016)
    for side in (-1, 1):
        a._box(pack, "Pull", (side * 0.34, 0.036, 0.192), (0.027, 0.05, 0.128), "gold")
        a._box(
            pack,
            "Side pocket",
            (side * 0.327, 0, -0.14),
            (0.056, 0.24, 0.26),
            "rib",
            0.027,
        )
        a._box(
            pack,
            "Trim",
            (side * 0.327, 0, -0.031),
            (0.065, 0.245, 0.035),
            "gold",
            0.015,
        )
        a._tube(
            body,
            "Strap",
            [
                (side * 0.285, y, z)
                for y, z in [
                    (0.235, 1.29),
                    (0.14, 1.36),
                    (0, 1.38),
                    (-0.134, 1.324),
                    (-0.21, 1.155),
                    (-0.231, 0.984),
                    (-0.09, 0.84),
                ]
            ],
            0.05,
            "graphite",
        )


def arm(side):
    shoulder = a._obj(body, "Shoulder", pos=(side * 0.38, 0, 1.21))
    joint = (side * 0.092, 0, -0.371)
    a._sleeve(shoulder, (0, 0, 0), joint)
    elbow = a._obj(shoulder, "Elbow pivot", pos=joint)
    a._segment(elbow, "Forearm", (0, 0, 0), (0, 0, -0.29), 0.098, "skin")
    a._oval(elbow, "Palm", (0, 0, -0.39), (0.113, 0.117, 0.146), "skin")
    for j in range(4):
        a._oval(
            elbow,
            "Finger",
            (-side * 0.037, -0.042, -0.473 + 0.057 * j),
            (0.084, 0.087, 0.043),
            "skin",
            n=14,
        )
    a._oval(
        elbow, "Thumb", (-side * 0.052, -0.09, -0.351), (0.065, 0.054, 0.084), "skin"
    )
    if side == -1:
        a._loft(
            elbow,
            "Watch strap",
            [(-0.287, 0.106, 0.106), (-0.208, 0.106, 0.106)],
            "rib",
        )
        a._box(
            elbow, "Watch", (-0.105, 0, -0.246), (0.037, 0.126, 0.106), "gold", 0.016
        )
        a._box(elbow, "Dial", (-0.124, 0, -0.246), (0.014, 0.103, 0.084), "ink", 0.006)
    return shoulder, elbow


def trouser():
    thigh = a._obj(None, "Thigh")
    shin = a._obj(None, "Shin")
    a._segment(thigh, "Thigh", (0, 0, -0.035), (0, 0, -0.423), 0.163, "trousers", 28)
    a._loft(
        shin,
        "Leg",
        [
            (-0.389, 0.131, 0.131),
            (-0.26, 0.148, 0.15),
            (-0.128, 0.161, 0.162),
            (0, 0.155, 0.155),
        ],
        "trousers",
    )
    a._loft(
        shin,
        "Hem",
        [
            (-0.39, 0.13, 0.13),
            (-0.383, 0.138, 0.138),
            (-0.327, 0.145, 0.145),
            (-0.315, 0.14, 0.14),
        ],
        "rib",
    )
    a._oval(shin, "Knee", (0, 0, 0), (0.155, 0.155, 0.155), "trousers")
    return thigh, shin


backpack()
arms = {side: arm(side) for side in shoes}
legs = {side: trouser() for side in shoes}


def ease(t, start, end):
    u = min(1, max(0, (t - start) / (end - start)))
    return u * u * (3 - 2 * u)


def position_leg(side, t, swing, hip):
    # The supporting foot stays on its step. The other clears both risers
    # before the heel of that shoe makes contact on the next step.
    shoe = shoes[side]
    stride = lift = pitch = 0
    if swing:
        stride = 2 * ease(t, 0.2, 1) - 1
        lift = -RISE + 0.785 * ease(t, 0.025, 0.61) - 0.145 * ease(t, 0.65, 1)
        pitch = radians(
            22 * sin(pi * t / 0.645) ** 2
            if t < 0.645
            else -9 * sin(pi * (t - 0.645) / 0.355) ** 2
        )
    shoe.rotation_euler = (pitch, 0, side * 0.065)
    rotation = shoe.rotation_euler.to_matrix()
    centre = Vector((0.20 * side, RUN * (t - stride), lift - RISE * t))
    shoe.location = centre + rotation @ Vector((0, 0.053, 0))
    ankle = shoe.location + rotation @ Vector((0, 0, 0.164))

    # Solve the two equal leg segments with a forward-pointing knee.
    delta = ankle - hip
    pole = Vector((0, -1, 0))
    outward = (pole - pole.project(delta)).normalized()
    knee = (hip + ankle) * 0.5 + outward * sqrt(
        max(0, 0.46**2 - delta.length_squared / 4)
    )
    for segment, top, bottom in zip(legs[side], (hip, knee), (knee, ankle)):
        segment.location = top
        segment.rotation_euler = (bottom - top).to_track_quat("-Z", "Y").to_euler()


def pose(frame):
    step, phase = divmod(frame, FRAMES)
    t = phase / FRAMES
    roll = sin(pi * (step + t))
    swing = cos(pi * (step + t - 0.045))
    effort = cos(2 * pi * t)
    hip = Vector(
        (-0.049 * roll, 0.312 - 0.026 * sin(2 * pi * t), 0.655 - 0.043 * effort)
    )
    body.rotation_euler = (radians(7 + 1.5 * effort), -0.041 * roll, 0.12 * swing)
    body.location = hip - body.rotation_euler.to_matrix() @ Vector((0, 0, 0.672))
    head.rotation_euler = (
        radians(-19 - effort),
        0.043 * roll,
        radians(-27) - 0.1 * swing,
    )
    for side in shoes:
        shoulder, elbow = arms[side]
        shoulder.rotation_euler.x = radians(12 - 36 * side * swing)
        elbow.rotation_euler.x = radians(-47 - 13 * side * swing)
        position_leg(
            side, t, (side > 0) != bool(step), hip + Vector((side * 0.188, 0, 0))
        )


for frame in range(0, 32, 4) if s.preview else range(32):
    pose(frame)
    s.render(f"walk-{frame:02d}")

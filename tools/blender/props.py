"""Build the stage props as compressed GLBs in public/props/.

blender -b --factory-startup -P tools/blender/props.py [-- amp-stack drum-kit ...]

Everything is modelled here (no suitable CC0 models exist, see CREDITS.md) except the
floor texture, which is Poly Haven's CC0 black_painted_planks, kept in tools/blender/src/.
Origins sit on the floor, fronts face +Z in three.js.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import Part, add_texture, aim, image_from_array, material, normal_from_height  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, '..', '..', 'public', 'props'))
FRONT = (0, -1, 0)


def blur(a, n):
    for _ in range(n):
        a = (a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 5
    return a


def vinyl():
    """Black amp covering with a pebbled grain."""
    m = material('vinyl', '151517', 0.55)
    h = blur(np.random.default_rng(1).random((256, 256)), 4)
    h = (h - h.min()) / (h.max() - h.min())
    add_texture(m, normal_from_height('vinyl_normal', h, 3), 'Normal', 9)
    return m


def grille_cloth():
    """Woven speaker cloth."""
    m = material('grille', '2a2a2e', 0.9)
    y, x = np.mgrid[0:256, 0:256] / 256
    over = (np.floor(x * 32) + np.floor(y * 32)) % 2
    thread = np.where(over > 0, np.abs(np.sin(x * 32 * np.pi)), np.abs(np.sin(y * 32 * np.pi)))
    col = 0.1 + 0.22 * thread[..., None] * np.where(over[..., None] > 0, [1.0, 0.95, 0.85], [0.55, 0.55, 0.6])
    add_texture(m, image_from_array('grille_color', col), 'Base Color', 8)
    add_texture(m, normal_from_height('grille_normal', thread, 1.5), 'Normal', 8)
    return m


def speaker(p, pos, r, cone, rubber, frame):
    """Open driver: frame ring, rubber surround, cone, dust cap. Faces the audience."""
    m = aim(pos, FRONT)
    p.lathe([(r * 1.0, 0), (r * 1.0, 0.012), (r * 0.88, 0.012), (r * 0.88, 0.0)], frame, m)
    p.lathe([(r * 0.88, 0.002), (r * 0.84, 0.011), (r * 0.79, 0.011), (r * 0.75, 0.0)], rubber, m)
    p.lathe([(r * 0.75, 0.0), (r * 0.28, -r * 0.32)], cone, m)
    p.lathe([(r * 0.28, -r * 0.32), (r * 0.2, -r * 0.24), (r * 0.1, -r * 0.2), (0, -r * 0.19)], rubber, m, 24)
    for i in range(8):
        a = 2 * math.pi * i / 8
        p.cyl(0.005, 0.015, rubber, aim(Vector(pos) + Vector((math.cos(a) * r * 0.94, 0, math.sin(a) * r * 0.94)), FRONT), 8)


def amp_stack():
    vin, cloth = vinyl(), grille_cloth()
    piping = material('piping', 'c9c3b2', 0.6)
    metal = material('hardware', '8d8f96', 0.3, 1)
    panel = material('panel', 'b08a3c', 0.35, 1)
    knob, led = material('knob', '0c0c0d', 0.35), material('led', 'ff1a0a', 0.4, 0, 2)
    p = Part()
    W, D = 0.76, 0.36

    def cabinet(z, h):
        p.box((W, D, h), (0, 0, z + h / 2), vin, 0.014)
        gz, gh, gw, y = z + h / 2, h - 0.09, W - 0.08, -D / 2 - 0.004
        p.box((gw, 0.016, gh), (0, y, gz), cloth, 0.004)
        for s in (-1, 1):
            p.box((gw + 0.016, 0.02, 0.008), (0, y, gz + s * gh / 2), piping, 0.003)
            p.box((0.008, 0.02, gh + 0.016), (s * gw / 2, y, gz), piping, 0.003)
            for t in (-1, 1):  # corner protectors
                for u in (-1, 1):
                    p.box((0.05, 0.05, 0.05), (s * (W / 2 - 0.022), t * (D / 2 - 0.022), gz + u * (h / 2 - 0.022)), metal, 0.012)
            p.box((0.012, 0.13, 0.07), (s * W / 2, 0.02, gz), knob, 0.004)  # side handles

    p_feet = [(x, y) for x in (-0.3, 0.3) for y in (-0.13, 0.13)]
    for x, y in p_feet:
        p.cyl(0.022, 0.03, knob, Matrix.Translation((x, y, 0)), 16)
    cabinet(0.03, 0.74)
    cabinet(0.78, 0.74)
    # head
    z, h = 1.53, 0.27
    p.box((0.74, 0.27, h), (0, 0.01, z + h / 2), vin, 0.014)
    p.box((0.68, 0.014, 0.1), (0, -0.128, z + 0.185), cloth, 0.003)
    p.box((0.68, 0.016, 0.085), (0, -0.129, z + 0.075), panel, 0.003)
    for i in range(8):
        x = -0.2 + i * 0.058
        m = aim((x, -0.136, z + 0.075), FRONT)
        p.lathe([(0.017, 0), (0.017, 0.006), (0.012, 0.008), (0.011, 0.024), (0, 0.024)], knob, m, 20)
        p.box((0.002, 0.002, 0.009), (x, -0.161, z + 0.08), piping)
    for x in (-0.3, -0.26):
        p.cyl(0.006, 0.01, metal, aim((x, -0.136, z + 0.075), FRONT), 12)
    p.box((0.022, 0.012, 0.034), (0.3, -0.138, z + 0.075), led, 0.003)
    p.box((0.24, 0.035, 0.014), (0, 0.01, z + h + 0.022), knob, 0.006)
    for x in (-0.115, 0.115):
        p.box((0.03, 0.04, 0.026), (x, 0.01, z + h + 0.01), metal, 0.005)
    p.finish('amp_stack')


def speaker_cabinet():
    """PA tower: double 15 inch sub with a mid/horn top."""
    body = vinyl()
    body.name = 'cabinet'
    cone, rubber = material('cone', '3a3a3f', 0.75), material('rubber', '0b0b0c', 0.5)
    frame, horn = material('frame', '6d7078', 0.35, 1), material('horn', '17171a', 0.35)
    glow = material('status_light', '0a8cff', 0.4, 0, 2)
    p = Part()
    W, D, y = 0.6, 0.55, -0.275
    for x in (-0.24, 0.24):
        for yy in (-0.2, 0.2):
            p.cyl(0.025, 0.03, rubber, Matrix.Translation((x, yy, 0)), 16)
    for z, h in ((0.03, 1.1), (1.15, 0.85)):
        p.box((W, D, h), (0, 0, z + h / 2), body, 0.018)
        for s in (-1, 1):
            p.box((0.014, 0.16, 0.06), (s * W / 2, 0, z + h * 0.6), rubber, 0.005)
            for u in (-1, 1):
                p.box((0.05, 0.03, 0.05), (s * (W / 2 - 0.02), y + 0.01, z + h / 2 + u * (h / 2 - 0.02)), frame, 0.008)
    # recessed baffles so the cones have depth behind them
    for z in (0.31, 0.83):
        speaker(p, (0, y - 0.072, z), 0.225, cone, rubber, frame)
        p.lathe([(0.225, -0.072), (0.225, 0.0)], rubber, aim((0, y - 0.072, z), FRONT), 32)
    speaker(p, (0, y - 0.052, 1.38), 0.17, cone, rubber, frame)
    p.lathe([(0.17, -0.052), (0.17, 0.0)], rubber, aim((0, y - 0.052, 1.38), FRONT), 32)
    # horn: four flared walls round a dark throat
    cz, hw, hh = 1.78, 0.23, 0.13
    p.box((hw * 2 + 0.03, 0.01, hh * 2 + 0.03), (0, y - 0.002, cz), rubber, 0.003)
    from mathutils import Euler
    for s in (-1, 1):
        p.box((0.012, 0.11, hh * 2), (s * (hw - 0.045), y - 0.045, cz), horn, 0.003, Euler((0, 0, s * 0.9)).to_matrix())
        p.box((hw * 2, 0.07, 0.012), (0, y - 0.03, cz + s * (hh - 0.02)), horn, 0.003, Euler((-s * 0.5, 0, 0)).to_matrix())
    p.box((0.05, 0.02, 0.012), (0.22, y - 0.004, 1.19), glow, 0.003)
    p.finish('speaker_cabinet')


def drum_kit():
    shell = material('shell', 'b3122b', 0.22, 0.15)
    head, kick_head = material('drum_head', 'ece9e2', 0.6), material('kick_head', '121214', 0.45)
    chrome = material('chrome', 'cfd2d8', 0.18, 1)
    brass = material('brass', 'c99a3a', 0.28, 1)
    black = material('black', '101012', 0.5)
    p = Part()

    def drum(m, r, h, batter=head, lugs=8, rim=chrome):
        """Axis along local Z, batter head at z=h."""
        p.lathe([(r, 0.012), (r, h - 0.012)], shell, m, 48)
        for z, up in ((0, -1), (h, 1)):
            face = [(0, z + up * 0.002), (r * 0.985, z + up * 0.002)]
            p.lathe(face if up < 0 else face[::-1], batter if up > 0 else head, m, 48)
            p.lathe([(r + 0.001, z - 0.014), (r + 0.011, z - 0.014), (r + 0.011, z + 0.012), (r - 0.004, z + 0.012), (r - 0.004, z - 0.002)], rim, m, 48)
        for i in range(lugs):
            a = 2 * math.pi * (i + 0.5) / lugs
            c, s = math.cos(a), math.sin(a)
            p.rod(m @ Vector((c * (r + 0.013), s * (r + 0.013), 0)), m @ Vector((c * (r + 0.013), s * (r + 0.013), h)), 0.004, chrome, 6)
            for z in ((h * 0.5,) if h < 0.2 else (h * 0.22, h * 0.78)):
                p.cyl(0.011, 0.045, chrome, m @ Matrix.Translation((c * (r + 0.008), s * (r + 0.008), z - 0.022)), 10)

    def cymbal(pos, r, tilt):
        m = Matrix.Translation(pos) @ tilt
        p.lathe([(0, -0.001), (0.03, -0.003), (r, -r * 0.1), (r, -r * 0.1 + 0.002), (r * 0.6, -r * 0.052 + 0.003), (r * 0.24, -r * 0.018 + 0.003), (r * 0.18, 0.016), (r * 0.08, 0.028), (0, 0.03)], brass, m, 48)
        p.cyl(0.011, 0.035, black, m @ Matrix.Translation((0, 0, 0.026)), 12)

    def tripod(x, y, top, spread=0.27, tilt_to=None):
        p.rod((x, y, 0.1), (x, y, top * 0.55), 0.013, chrome)
        p.rod((x, y, top * 0.5), (x, y, top), 0.008, chrome)
        p.cyl(0.02, 0.04, black, Matrix.Translation((x, y, top * 0.55 - 0.02)), 12)
        for i in range(3):
            a = 2 * math.pi * i / 3 + 0.5
            ex, ey = x + math.cos(a) * spread, y + math.sin(a) * spread
            p.rod((x, y, 0.28), (ex, ey, 0.012), 0.007, chrome, 8)
            p.cyl(0.013, 0.025, black, Matrix.Translation((ex, ey, 0)), 10)

    rx = lambda a: Matrix.Rotation(math.radians(a), 4, 'X')  # noqa: E731
    ry = lambda a: Matrix.Rotation(math.radians(a), 4, 'Y')  # noqa: E731
    # kick drum: front head to the audience
    drum(aim((0, 0.14, 0.295), FRONT), 0.28, 0.42, kick_head, 10, shell)
    p.lathe([(0.075, 0.001), (0.075, 0.006), (0.066, 0.006)], chrome, aim((0.13, -0.281, 0.18), FRONT), 24)
    for s in (-1, 1):
        p.rod((s * 0.24, -0.16, 0.2), (s * 0.38, -0.26, 0.01), 0.009, chrome)
    # rack toms on a mount above the kick, tilted to the drummer (+Y)
    for s, r, h in ((-1, 0.14, 0.2), (1, 0.152, 0.22)):
        drum(Matrix.Translation((s * 0.19, -0.02, 0.66)) @ rx(-18) @ ry(s * -4), r, h, head, 6)
        p.rod((s * 0.02, 0.0, 0.56), (s * 0.07, 0.0, 0.76), 0.012, chrome)
    # floor tom, snare
    drum(Matrix.Translation((0.52, 0.36, 0.24)), 0.2, 0.38, head, 8)
    for i in range(3):
        a = 2 * math.pi * i / 3 + 0.3
        c, s = math.cos(a) * 0.222, math.sin(a) * 0.222
        p.rod((0.52 + c, 0.36 + s, 0.0), (0.52 + c, 0.36 + s, 0.45), 0.007, chrome)
    drum(Matrix.Translation((-0.32, 0.46, 0.54)) @ rx(-5), 0.178, 0.14, head, 8)
    tripod(-0.32, 0.46, 0.54, 0.22)
    # cymbals
    flat = Matrix()
    tripod(-0.68, 0.34, 0.95)
    cymbal((-0.68, 0.34, 0.92), 0.178, flat)
    cymbal((-0.68, 0.34, 0.885), 0.178, Matrix.Rotation(math.pi, 4, 'X'))
    tripod(-0.5, -0.1, 1.3)
    cymbal((-0.5, -0.1, 1.28), 0.215, rx(-14) @ ry(12))
    tripod(0.62, -0.04, 1.2)
    cymbal((0.62, -0.04, 1.18), 0.255, rx(-16) @ ry(-12))
    # throne
    tripod(0.05, 0.86, 0.46, 0.22)
    p.lathe([(0, 0.44), (0.15, 0.44), (0.165, 0.46), (0.165, 0.51), (0.14, 0.53), (0, 0.532)], black, Matrix.Translation((0.05, 0.86, 0)), 32)
    p.finish('drum_kit')


def mic_stand():
    black, chrome = material('stand', '111113', 0.4, 0.6), material('chrome', 'cfd2d8', 0.2, 1)
    grip, mesh = material('mic_body', '1a1a1d', 0.45), material('mic_grille', 'a5a8ae', 0.4, 1)
    y, x = np.mgrid[0:128, 0:128] / 128
    h = np.maximum(np.abs(np.sin(x * 16 * np.pi)), np.abs(np.sin(y * 16 * np.pi)))
    add_texture(mesh, normal_from_height('mic_grille_normal', h, 2.5), 'Normal', 25)
    p = Part()
    p.lathe([(0, 0), (0.14, 0), (0.145, 0.008), (0.13, 0.022), (0.03, 0.034), (0.02, 0.05), (0, 0.05)], black, None, 48)
    p.rod((0, 0, 0.04), (0, 0, 0.85), 0.0125, black, 16)
    p.lathe([(0.0125, 0.83), (0.019, 0.835), (0.019, 0.9), (0.0125, 0.91)], chrome, None, 20)
    p.rod((0, 0, 0.85), (0, 0, 1.31), 0.008, chrome, 14)
    p.box((0.03, 0.03, 0.04), (0, 0, 1.32), black, 0.006)
    stand = p.finish('mic_stand')
    # the mic is its own node, so the singer can take it: its +Y (three.js) runs up the mic
    m = Part()
    m.lathe([(0, -0.06), (0.011, -0.06), (0.013, -0.05), (0.019, 0.11), (0.0, 0.11)], grip, None, 24)
    m.lathe([(0.02, 0.108), (0.027, 0.114), (0.027, 0.122), (0.02, 0.128)], chrome, None, 24)
    m.lathe([(0.019, 0.124), (0.026, 0.135), (0.027, 0.155), (0.021, 0.172), (0.01, 0.18), (0, 0.182)], mesh, None, 24)
    mic = m.finish('mic', stand)
    mic.matrix_world = aim((0, -0.045, 1.315), (0, 0.8, 0.6))


def lamp_materials():
    return (material('lamp_body', '141416', 0.45, 0.4), material('lamp_metal', '7d8088', 0.35, 1))


def par_can(p, lens, pos, direction, body, metal):
    """Fixed spotlight. Returns nothing: the lens goes in its own Part."""
    m = aim(pos, direction)
    p.lathe([(0, -0.2), (0.06, -0.2), (0.085, -0.16), (0.1, 0.06), (0.115, 0.09), (0.115, 0.11), (0.1, 0.11), (0.095, 0.02)], body, m, 24)
    for i in range(4):  # barn doors
        a = i * math.pi / 2
        q = m @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((0.135, 0, 0.145)) @ Matrix.Rotation(math.radians(35), 4, 'Y')
        p.box((0.005, 0.15, 0.1), q.translation, body, 0, q.to_3x3())
    lens.lathe([(0.097, 0.04), (0.06, 0.055), (0, 0.06)], lens.glow, m, 24)


def light_truss():
    """8 m goal-post truss, 4.5 m tall, six par cans. Lenses are nodes lens_1..lens_6
    with their own material each, so they can change colour on the beat."""
    body, metal = lamp_materials()
    alu = material('truss', 'a9acb3', 0.38, 1)
    p = Part()
    S, r = 0.29, 0.022

    def truss(a, b, side, up):
        a, b, side, up = Vector(a), Vector(b), Vector(side) * S / 2, Vector(up) * S / 2
        n = round((b - a).length / 0.5)
        corners = [side + up, up - side, -side - up, side - up]
        for c in corners:
            p.rod(a + c, b + c, r, alu, 8)
        for i in range(n):
            q0, q1 = a.lerp(b, i / n), a.lerp(b, (i + 1) / n)
            for k in range(4):
                c0, c1 = corners[k], corners[(k + 1) % 4]
                if (i + k) % 2:
                    c0, c1 = c1, c0
                p.rod(q0 + c0, q1 + c1, 0.009, alu, 5)

    for s in (-1, 1):
        truss((s * 4, 0, 0.03), (s * 4, 0, 4.5), (1, 0, 0), (0, 1, 0))
        p.box((0.8, 0.8, 0.03), (s * 4, 0, 0.015), metal, 0.005)
    truss((-4.15, 0, 4.35), (4.15, 0, 4.35), (0, 1, 0), (0, 0, 1))
    root_lenses = []
    for i, x in enumerate((-3, -1.8, -0.6, 0.6, 1.8, 3)):
        lens = Part()
        lens.glow = material(f'lens_{i + 1}', 'ff1f8f' if i % 2 == 0 else '1a7dff', 0.3, 0, 3)
        pos = Vector((x, -0.12, 3.88))
        par_can(p, lens, pos, Vector((-x * 0.25, -0.75, -1)), body, metal)
        for s in (-1, 1):
            p.rod(pos + Vector((s * 0.12, 0, 0)), pos + Vector((s * 0.12, 0, 0.2)), 0.007, metal, 6)
        p.rod(pos + Vector((-0.12, 0, 0.2)), pos + Vector((0.12, 0, 0.2)), 0.008, metal, 6)
        p.rod(pos + Vector((0, 0, 0.2)), pos + Vector((0, 0, 0.34)), 0.012, metal, 8)
        root_lenses.append((lens, pos))
    root = p.finish('light_truss')
    for i, (lens, pos) in enumerate(root_lenses):
        lens.finish(f'lens_{i + 1}', root, pos)


def spotlight():
    """Floor moving head. Nodes: yoke (pan, turn round Y) > head (tilt, turn round X) > lens."""
    body, metal = lamp_materials()
    lens_mat = material('lens', 'ffffff', 0.3, 0, 3)
    p = Part()
    p.box((0.34, 0.3, 0.1), (0, 0, 0.06), body, 0.015)
    for x in (-0.12, 0.12):
        for y in (-0.1, 0.1):
            p.cyl(0.016, 0.02, metal, Matrix.Translation((x, y, 0)), 12)
    p.cyl(0.09, 0.02, metal, Matrix.Translation((0, 0, 0.11)), 32)
    p.box((0.08, 0.006, 0.03), (0, -0.152, 0.06), material('display', '1a9cff', 0.4, 0, 1.5), 0.001)
    base = p.finish('spotlight')
    y = Part()
    y.box((0.34, 0.1, 0.045), (0, 0, 0.152), body, 0.012)
    for s in (-1, 1):
        y.box((0.045, 0.1, 0.27), (s * 0.155, 0, 0.285), body, 0.014)
        y.cyl(0.035, 0.012, metal, aim((s * 0.176, 0, 0.36), (s, 0, 0)), 20)
    yoke = y.finish('yoke', base, (0, 0, 0.13))
    h = Part()
    m = aim((0, 0, 0.36), (0, 0, 1))
    h.lathe([(0, -0.15), (0.07, -0.15), (0.11, -0.11), (0.12, 0.0), (0.112, 0.15), (0.12, 0.16), (0.12, 0.185), (0.1, 0.185), (0.098, 0.15)], body, m, 32)
    for z in (-0.09, -0.06, -0.03):
        h.lathe([(0.117, z), (0.126, z), (0.126, z + 0.012), (0.118, z + 0.012)], metal, m, 32)
    head = h.finish('head', yoke, (0, 0, 0.36))
    ln = Part()
    ln.lathe([(0.1, 0.155), (0.07, 0.172), (0, 0.18)], lens_mat, m, 32)
    ln.finish('lens', head, (0, 0, 0.36))


def stage_floor():
    """10 x 6 m deck, top at y=0 so everything else stands on y=0. The plank material
    tiles every 1.6 m; take it from node 'deck' to use it on other geometry."""
    planks = material('planks', 'ffffff', 0.6)
    for f, socket in (('diff', 'Base Color'), ('nor_gl', 'Normal'), ('arm', 'ORM')):
        img = bpy.data.images.load(os.path.join(HERE, 'src', f'black_painted_planks_{f}_1k.jpg'))
        add_texture(planks, img, socket, 1 / 1.6)
    skirt, trim = material('skirt', '0d0d10', 0.9), material('edge_trim', '70737a', 0.4, 1)
    p = Part()
    p.box((10, 6, 0.04), (0, 0, -0.02), planks)
    deck = p.finish('deck')
    q = Part()
    q.box((9.96, 5.96, 0.56), (0, 0, -0.32), skirt)
    for s in (-1, 1):
        q.box((10.04, 0.02, 0.05), (0, s * 3.01, -0.025), trim, 0.004)
        q.box((0.02, 6.04, 0.05), (s * 5.01, 0, -0.025), trim, 0.004)
    q.finish('deck_sides', deck)


PROPS = {
    'amp-stack': amp_stack, 'speaker-cabinet': speaker_cabinet, 'drum-kit': drum_kit,
    'mic-stand': mic_stand, 'light-truss': light_truss, 'spotlight': spotlight, 'stage-floor': stage_floor,
}

if __name__ == '__main__':
    wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(PROPS)
    os.makedirs(OUT, exist_ok=True)
    for name in wanted:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        PROPS[name]()
        out = os.path.join(OUT, f'{name}.glb')
        bpy.ops.export_scene.gltf(
            filepath=out, export_format='GLB', export_yup=True, export_animations=False,
            export_image_format='WEBP', export_image_quality=85,
            export_meshopt_compression_enable=True, export_meshopt_extension='EXT_meshopt_compression')
        tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)
        size = os.path.getsize(out)
        print(f'SIZE {name}: {size / 1e3:.0f} kB, {tris} triangles')
        if size > 2e6:
            raise RuntimeError(f'{name} is over the 2 MB limit')

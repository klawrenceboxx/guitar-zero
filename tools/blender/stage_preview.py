"""Render the whole stage from the exported GLBs to design/stage-preview.png.

blender -b --factory-startup -P tools/blender/stage_preview.py
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parts import Part, material  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
PINK, BLUE = (1, 0.06, 0.42), (0.05, 0.28, 1)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def load(path, loc=(0, 0, 0), turn=0.0):
    """Import a GLB under an empty, so it can be placed without touching its own nodes."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'public', path))
    new = [o for o in bpy.data.objects if o not in before]
    holder = bpy.data.objects.new(os.path.basename(path), None)
    scene.collection.objects.link(holder)
    for o in new:
        if o.parent is None:
            o.parent = holder
    holder.location = loc
    holder.rotation_euler.z = math.radians(turn)
    return new


def pose(objects, clip, frame):
    arm = next(o for o in objects if o.type == 'ARMATURE')
    ad = arm.animation_data
    for t in ad.nla_tracks:
        t.mute = True
    # a second import renames clashing clips ("idle.001"), so look in this rig's own tracks
    strip = next(t.strips[0] for t in ad.nla_tracks if t.name.split('.')[0] == clip)
    ad.action = strip.action
    ad.action_slot = strip.action.slots[0]
    scene.frame_set(frame)
    bpy.context.view_layer.update()
    return arm


def bone(arm, name):
    return arm.matrix_world @ arm.pose.bones[f'mixamorig:{name}'].matrix.translation


def smooth(pts, steps=6):
    """Closed Catmull-Rom curve through the points."""
    out, n = [], len(pts)
    for i in range(n):
        a, b, c, d = (Vector(pts[(i + k) % n]) for k in (-1, 0, 1, 2))
        for s in range(steps):
            t = s / steps
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return out


def front_frame(objects, clip, frames):
    """Frame where the head looks most towards the audience."""
    def score(f):
        arm = pose(objects, clip, f)
        z = (arm.matrix_world @ arm.pose.bones['mixamorig:Head'].matrix).to_3x3() @ Vector((0, 0, 1))
        return -z.normalized().y
    best = max(frames, key=score)
    print('singer frame', best, round(score(best), 2))
    return best


def mic_to_hand(arm, mic):
    """Put the mic node in whichever hand is nearest the face, pointing at the mouth."""
    mouth = bone(arm, 'Head') + (arm.matrix_world @ arm.pose.bones['mixamorig:Head'].matrix).to_3x3().normalized() @ Vector((0, 0.02, 0.2))
    hand = min((bone(arm, h) for h in ('RightHandMiddle1', 'LeftHandMiddle1')), key=lambda v: (v - mouth).length)
    axis = (mouth - hand).normalized()
    print('mic hand to mouth', round((mouth - hand).length, 2))
    mic.parent = None
    mic.matrix_world = Matrix.Translation(hand - axis * 0.04) @ axis.to_track_quat('Z', 'Y').to_matrix().to_4x4()


def guitar(arm):
    """Simple original electric guitar laid through both hands. Preview only."""
    red, black = material('g_body', 'c4101f', 0.2), material('g_black', '0c0c0e', 0.35)
    wood, steel = material('g_neck', '3a2012', 0.45), material('g_steel', 'd5d8de', 0.2, 1)
    p = Part()
    body = [(-0.27, -0.06), (-0.2, -0.16), (-0.06, -0.17), (0.02, -0.13), (0.1, -0.17), (0.17, -0.15), (0.13, -0.06),
            (0.1, 0.0), (0.14, 0.07), (0.22, 0.16), (0.16, 0.18), (0.05, 0.12), (-0.04, 0.13), (-0.17, 0.17), (-0.26, 0.1), (-0.28, 0.02)]
    p.poly(smooth(body), 0.042, (0, 0, 0), red, None, 0.008)
    p.box((0.2, 0.004, 0.13), (-0.02, -0.023, -0.03), black, 0.001)
    for x in (-0.08, -0.01, 0.06):
        p.box((0.02, 0.012, 0.075), (x, -0.027, 0), steel, 0.003)
    p.box((0.03, 0.014, 0.08), (-0.15, -0.027, 0), steel, 0.003)
    for x, z in ((-0.13, -0.09), (-0.08, -0.11)):
        p.box((0.02, 0.014, 0.02), (x, -0.03, z), black, 0.004)
    p.box((0.62, 0.022, 0.05), (0.4, -0.022, 0), wood, 0.005)
    p.box((0.17, 0.018, 0.075), (0.78, -0.012, 0.012), black, 0.008)
    for i in range(6):
        z = -0.018 + i * 0.0072
        p.rod((-0.15, -0.037, z), (0.72, -0.036, z), 0.0008, steel, 4)
        p.cyl(0.007, 0.02, steel, Matrix.Translation((0.725 + i * 0.022, -0.012, 0.045)), 8)
    g = p.finish('preview_guitar')
    right, left = bone(arm, 'RightHandMiddle1'), bone(arm, 'LeftHandMiddle1')
    forward = (arm.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()
    if forward.dot(Vector((0, -1, 0))) < 0:
        forward = -forward
    x = (left - right).normalized()
    y = -(forward - x * forward.dot(x)).normalized()
    m = Matrix((x, y, x.cross(y))).transposed().to_4x4()
    # strings just behind the picking hand, neck under the fretting hand
    g.matrix_world = Matrix.Translation(right - y * -0.055 + x * 0.04) @ m
    return g


def spot(loc, target, color, power, angle=35, size=0.1, blend=0.4, fog=1.0):
    d = bpy.data.lights.new('spot', 'SPOT')
    d.color, d.energy, d.spot_size, d.spot_blend, d.shadow_soft_size = color, power, math.radians(angle), blend, size
    d.volume_factor = fog
    o = bpy.data.objects.new('spot', d)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(o)


# ---- layout (Blender axes: -Y is the audience) ----
load('props/stage-floor.glb')
load('props/light-truss.glb', (0, 1.6, 0))
load('props/drum-kit.glb', (0, 1.5, 0))
for x, turn in ((-2.75, -8), (-1.85, -4), (1.85, 4), (2.75, 8)):
    load('props/amp-stack.glb', (x, 2.1, 0), -turn)
for s in (-1, 1):
    load('props/speaker-cabinet.glb', (s * 3.75, -0.1, 0), s * -14)
heads = []
for x in (-3.4, -1.2, 1.2, 3.4):
    parts = load('props/spotlight.glb', (x, 2.65 if abs(x) < 2 else 1.2, 0))
    heads.append(x)

rocker = load('models/glb/guitarist.glb', (-1.25, -1.0, 0), 12)
singer = load('models/glb/singer.glb', (1.05, -1.0, 0), -8)
sing_frame = front_frame(singer, 'sing', range(5, 185, 3))
arm_s = pose(singer, 'sing', sing_frame)
arm_g = pose(rocker, 'play', sing_frame)
guitar(arm_g)
stand = load('props/mic-stand.glb', (0.25, -1.5, 0), -8)
mic_to_hand(arm_s, next(o for o in stand if o.name == 'mic'))

# ---- light ----
for i, x in enumerate((-3, -1.8, -0.6, 0.6, 1.8, 3)):
    spot((x, 1.35, 3.75), (x * 0.55, -1.3, 0), PINK if i % 2 == 0 else BLUE, 900, 30, fog=1.2)
for x in heads:  # floor beams crossing behind the band
    spot((x, 2.6 if abs(x) < 2 else 1.2, 0.6), (x * 0.35, 1.9, 5), BLUE if x < 0 else PINK, 350, 16, fog=2.5)
spot((-3.8, 1.2, 2.8), (-1.1, -1.0, 1.2), PINK, 2600, 34, fog=0)   # rims
spot((3.8, 1.2, 2.8), (1.0, -1.0, 1.1), BLUE, 2600, 34, fog=0)
spot((0.2, 1.0, 3.2), (-1.2, -1.0, 1.4), BLUE, 1200, 34, fog=0)
spot((-0.2, 1.0, 3.2), (1.0, -1.0, 1.3), PINK, 1200, 34, fog=0)
spot((-1.2, -6.5, 3.2), (-1.2, -1.0, 1.1), (1, 0.82, 0.72), 320, 22, 0.4, fog=0)  # soft key
spot((1.6, -6.5, 3.2), (1.0, -1.0, 1.0), (1, 0.82, 0.72), 230, 22, 0.4, fog=0)
spot((0, -7, 5), (0, 1.8, 0.9), (0.55, 0.45, 1), 1100, 50, 1.0, fog=0)  # backline fill
for s in (-1, 1):
    spot((s * 1.2, -5.5, 2.6), (s * 3.75, -0.1, 1.1), BLUE if s < 0 else PINK, 700, 26, 0.3, fog=0)  # PA towers

w = scene.world = bpy.data.worlds.new('venue')
w.use_nodes = True
nt = w.node_tree
nt.nodes.clear()
out = nt.nodes.new('ShaderNodeOutputWorld')
bg = nt.nodes.new('ShaderNodeBackground')
bg.inputs[0].default_value = (0.006, 0.004, 0.014, 1)
nt.links.new(bg.outputs[0], out.inputs['Surface'])
# haze in a box, not the world: world volume would swallow the background
me = bpy.data.meshes.new('haze')
me.from_pydata([(x, y, z) for x in (-8, 8) for y in (-4, 5) for z in (-0.5, 6)], [],
               [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
haze = bpy.data.objects.new('haze', me)
scene.collection.objects.link(haze)
hm = bpy.data.materials.new('haze')
hm.use_nodes = True
hm.node_tree.nodes.clear()
ho = hm.node_tree.nodes.new('ShaderNodeOutputMaterial')
hv = hm.node_tree.nodes.new('ShaderNodeVolumePrincipled')
hv.inputs['Density'].default_value = 0.035
hv.inputs['Anisotropy'].default_value = 0.3
hm.node_tree.links.new(hv.outputs[0], ho.inputs['Volume'])
me.materials.append(hm)

# ---- camera and render ----
cam = bpy.data.cameras.new('cam')
cam.lens = 37
co = bpy.data.objects.new('cam', cam)
co.location = (0, -8.6, 1.5)
co.rotation_euler = (Vector((0, 0, 1.75)) - co.location).to_track_quat('-Z', 'Y').to_euler()
scene.collection.objects.link(co)
scene.camera = co
r = scene.render
r.engine = 'BLENDER_EEVEE'
r.resolution_x, r.resolution_y = 1920, 1080
r.image_settings.file_format = 'PNG'
r.filepath = os.path.join(ROOT, 'design', 'stage-preview.png')
e = scene.eevee
e.taa_render_samples = 128
e.use_raytracing = True
e.volumetric_tile_size = '4'
e.volumetric_samples = 128
e.use_volumetric_shadows = True
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
bpy.ops.render.render(write_still=True)
print('RENDERED', r.filepath)

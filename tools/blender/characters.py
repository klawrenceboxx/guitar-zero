"""Mixamo FBX files -> one web-ready GLB per character.

blender -b --factory-startup -P tools/blender/characters.py [-- guitarist singer]

The idle FBX supplies the mesh and rig, the other FBX files only their animation.
Output: public/models/glb/<character>.glb in metres, feet at y=0, facing +Z (three.js),
clips named after the FBX files, 1024 px WebP textures, meshopt compression.
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'public', 'models')
OUT = os.path.join(SRC, 'glb')
MAX_TEXTURE = 1024

CHARACTERS = {
    'guitarist': {'clips': ['idle', 'play', 'headbang'], 'height': 1.80},
    'singer': {'clips': ['idle', 'sing', 'headbang'], 'height': 1.75},
}


def import_fbx(path):
    """Import one FBX, return the new objects and its action."""
    objects, actions = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=path)
    new_actions = [a for a in bpy.data.actions if a not in actions]
    if len(new_actions) != 1:
        raise RuntimeError(f'{path}: expected 1 action, found {len(new_actions)}')
    return [o for o in bpy.data.objects if o not in objects], new_actions[0]


def curves(action):
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                yield bag, bag.fcurves


def rest_pose(arm):
    return {b.name: np.array(b.matrix_local) for b in arm.data.bones}


def check_same_rig(a, b, label):
    if a.keys() != b.keys():
        raise RuntimeError(f'{label}: bones differ: {sorted(a.keys() ^ b.keys())}')
    worst = max(float(np.abs(a[n] - b[n]).max()) for n in a)
    print(f'  rig check {label}: {len(a)} bones, largest rest difference {worst:.5f}')
    if worst > 0.05:  # rig units are centimetres
        raise RuntimeError(f'{label}: rest pose differs, the clip would look wrong')


def world_bounds(meshes):
    deps = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in meshes:
        ev = o.evaluated_get(deps)
        m = ev.to_mesh()
        co = np.empty(len(m.vertices) * 3)
        m.vertices.foreach_get('co', co)
        mw = np.array(ev.matrix_world)
        pts.append(co.reshape(-1, 3) @ mw[:3, :3].T + mw[:3, 3])
        ev.to_mesh_clear()
    pts = np.concatenate(pts)
    return pts.min(0), pts.max(0)


# ---- textures ----

def pixels(img, size):
    """Image as a size x size x 4 float array, stored (not linearised) values."""
    copy = img.copy()
    copy.scale(size, size)
    px = np.empty(size * size * 4, dtype=np.float32)
    copy.pixels.foreach_get(px)
    bpy.data.images.remove(copy)
    return px.reshape(size, size, 4)


def new_image(name, px, data):
    size = px.shape[0]
    img = bpy.data.images.new(name, size, size, alpha=True, is_data=data)
    img.alpha_mode = 'CHANNEL_PACKED'
    img.pixels.foreach_set(px.astype(np.float32).ravel())
    img.update()
    img.pack()
    return img


def source(bsdf, socket):
    """Image feeding a Principled input, also through a normal map node."""
    links = bsdf.inputs[socket].links
    if not links:
        return None
    node = links[0].from_node
    if node.type == 'NORMAL_MAP':
        links = node.inputs['Color'].links
        node = links[0].from_node if links else None
    return node.image if node and node.type == 'TEX_IMAGE' else None


def rebuild_material(mat, cache):
    """Plain metal-rough material: the FBX importer plugs gloss into roughness
    un-inverted, and keeps opacity in a separate file that glTF can't use."""
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    base, normal = source(bsdf, 'Base Color'), source(bsdf, 'Normal')
    gloss, opacity = source(bsdf, 'Roughness'), source(bsdf, 'Alpha')

    def make(kind, img, build, data):
        key = (kind, hash(img.packed_file.data), bool(opacity) and kind == 'color')
        if key not in cache:
            size = min(MAX_TEXTURE, max(img.size))
            cache[key] = new_image(f'{mat.name}_{kind}', build(pixels(img, size), size), data)
        return cache[key]

    def color(px, size):
        px[..., 3] = 1
        if opacity:
            o = pixels(opacity, size)
            # opacity comes as a grey map or, for the singer's face, in the alpha channel
            px[..., 3] = o[..., 3] if o[..., 3].min() < 0.99 else o[..., 0]
        return px

    def rough(px, size):
        out = np.ones_like(px)
        out[..., 1] = np.clip(1 - px[..., 0], 0.3, 1)
        out[..., 2] = 0
        return out

    color_img = make('color', base, color, False)
    normal_img = make('normal', normal, lambda px, s: px, True) if normal else None
    rough_img = make('rough', gloss, rough, True) if gloss else None

    tree.nodes.clear()
    out = tree.nodes.new('ShaderNodeOutputMaterial')
    bsdf = tree.nodes.new('ShaderNodeBsdfPrincipled')
    link = tree.links.new
    link(bsdf.outputs[0], out.inputs[0])
    bsdf.inputs['Metallic'].default_value = 0
    bsdf.inputs['Roughness'].default_value = 0.6

    def tex(img):
        n = tree.nodes.new('ShaderNodeTexImage')
        n.image = img
        return n

    t = tex(color_img)
    link(t.outputs['Color'], bsdf.inputs['Base Color'])
    if opacity:
        # rounding the alpha exports as alphaMode MASK: no sorting trouble in three.js
        cut = tree.nodes.new('ShaderNodeMath')
        cut.operation = 'ROUND'
        link(t.outputs['Alpha'], cut.inputs[0])
        link(cut.outputs[0], bsdf.inputs['Alpha'])
    if normal_img:
        n = tree.nodes.new('ShaderNodeNormalMap')
        link(tex(normal_img).outputs['Color'], n.inputs['Color'])
        link(n.outputs[0], bsdf.inputs['Normal'])
    if rough_img:
        sep = tree.nodes.new('ShaderNodeSeparateColor')
        link(tex(rough_img).outputs['Color'], sep.inputs[0])
        link(sep.outputs['Green'], bsdf.inputs['Roughness'])


# ---- build ----

def build(name, spec):
    print(f'\n=== {name}')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    files = {c: os.path.join(SRC, f'{name}-{c}.fbx') for c in spec['clips']}

    objects, idle = import_fbx(files['idle'])
    arm = next(o for o in objects if o.type == 'ARMATURE')
    meshes = [o for o in objects if o.type == 'MESH']
    rest = rest_pose(arm)
    actions = {'idle': idle}
    for clip in spec['clips'][1:]:
        extra, action = import_fbx(files[clip])
        check_same_rig(rest, rest_pose(next(o for o in extra if o.type == 'ARMATURE')), clip)
        actions[clip] = action
        for o in extra:
            bpy.data.objects.remove(o, do_unlink=True)

    # Metres, feet at 0: measure the rest pose, bake the transform into rig and mesh
    arm.animation_data_clear()
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix()
    bpy.context.view_layer.update()
    lo, hi = world_bounds(meshes)
    factor = spec['height'] / (hi[2] - lo[2])
    old_scale = arm.scale[0]
    arm.matrix_world = Matrix.Translation(Vector((0, 0, -lo[2] * factor))) @ Matrix.Scale(factor, 4) @ arm.matrix_world
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for o in [arm, *meshes]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bone_scale = old_scale * factor
    print(f'  height {hi[2] - lo[2]:.2f} -> {spec["height"]} m, bone scale {bone_scale:.5f}')

    # Animations: drop object-level curves, scale bone locations to metres
    arm.animation_data_create()
    for clip, action in actions.items():
        action.name = clip
        for bag, fcurves in curves(action):
            for fc in list(fcurves):
                if not fc.data_path.startswith('pose.bones'):
                    fcurves.remove(fc)
                elif fc.data_path.endswith('.location'):
                    co = np.empty(len(fc.keyframe_points) * 2)
                    for attr in ('co', 'handle_left', 'handle_right'):
                        fc.keyframe_points.foreach_get(attr, co)
                        co[1::2] *= bone_scale
                        fc.keyframe_points.foreach_set(attr, co)
                    fc.update()
        track = arm.animation_data.nla_tracks.new()
        track.name = clip
        strip = track.strips.new(clip, 1, action)
        strip.action_slot = action.slots[0]
        track.mute = clip != 'idle'
        start, end = action.frame_range
        print(f'  clip {clip}: {(end - start) / scene.render.fps:.2f} s')
    scene.frame_end = int(max(a.frame_range[1] for a in actions.values()))

    cache = {}
    for mat in {m for o in meshes for m in o.data.materials if m}:
        rebuild_material(mat, cache)

    arm.name = name
    os.makedirs(OUT, exist_ok=True)
    out = os.path.join(OUT, f'{name}.glb')
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', export_yup=True,
        export_animations=True, export_animation_mode='NLA_TRACKS',
        export_anim_slide_to_zero=True, export_optimize_animation_size=True,
        export_morph=False, export_image_format='WEBP', export_image_quality=85,
        export_meshopt_compression_enable=True, export_meshopt_extension='EXT_meshopt_compression',
    )
    before = sum(os.path.getsize(f) for f in files.values())
    after = os.path.getsize(out)
    print(f'SIZE {name}: {before / 1e6:.1f} MB in {len(files)} FBX -> {after / 1e6:.2f} MB GLB')


wanted = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(CHARACTERS)
for n in wanted:
    build(n, CHARACTERS[n])

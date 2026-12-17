"""Get a Meshy model ready for Mixamo's auto-rigger.

blender -b --factory-startup -P tools/blender/meshy_prep.py -- model.glb [out.fbx] [--triangles 40000] [--height 1.8] [--force]

Joins the meshes, welds seams, decimates to the triangle target, stands the model on the
floor at the given height, checks the pose and writes an FBX with its textures inside.
Arms that aren't out to the side (T-pose or A-pose) stop the export: Mixamo would rig them
badly. --force exports anyway. Default output: <model>-mixamo.fbx beside the input.
"""
import argparse
import math
import os
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix


def arguments():
    ap = argparse.ArgumentParser(prog='meshy_prep.py')
    ap.add_argument('model')
    ap.add_argument('out', nargs='?')
    ap.add_argument('--triangles', type=int, default=40000)
    ap.add_argument('--height', type=float, default=1.8)
    ap.add_argument('--force', action='store_true')
    return ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ext = os.path.splitext(path)[1].lower()
    if ext in ('.glb', '.gltf'):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == '.fbx':
        bpy.ops.import_scene.fbx(filepath=path)
    else:
        sys.exit(f'Unsupported file type {ext}: use .fbx or .glb')
    for o in bpy.data.objects:  # a rigged download: use its bind pose, not the animation
        if o.type == 'ARMATURE':
            o.data.pose_position = 'REST'
    bpy.context.view_layer.update()


def join_meshes():
    """One plain mesh object in world space, without rig, modifiers or shape keys."""
    deps = bpy.context.evaluated_depsgraph_get()
    parts = []
    # Blender's glTF importer adds a sphere mesh to draw bones with: not part of the model
    shapes = {b.custom_shape for o in bpy.data.objects if o.type == 'ARMATURE' for b in o.pose.bones}
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH' and o not in shapes and o.visible_get()]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
        me.transform(o.matrix_world)
        if o.matrix_world.determinant() < 0:
            me.flip_normals()
        if me.uv_layers:
            me.uv_layers[0].name = 'UVMap'  # same name, or joining would drop the others
        parts.append(bpy.data.objects.new('character', me))
    if not parts:
        sys.exit('No mesh in this file')
    for o in list(bpy.data.objects):
        if o not in parts:
            bpy.data.objects.remove(o, do_unlink=True)
    for o in parts:
        bpy.context.scene.collection.objects.link(o)
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.vertex_groups.clear()
    return obj


def points(obj):
    co = np.empty(len(obj.data.vertices) * 3)
    obj.data.vertices.foreach_get('co', co)
    return co.reshape(-1, 3)


def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def stand_up(obj, height):
    """Arms along X, feet on the floor, centred, real-world height."""
    size = np.ptp(points(obj), axis=0)
    if size[1] > size[0] * 1.2:
        print('POSE  arms ran front to back, turned the model 90 degrees')
        obj.data.transform(Matrix.Rotation(math.radians(90), 4, 'Z'))
    co = points(obj)
    lo, hi = co.min(0), co.max(0)
    mid = np.median(co, axis=0)
    obj.data.transform(Matrix.Scale(height / (hi[2] - lo[2]), 4) @ Matrix.Translation((-mid[0], -mid[1], -lo[2])))


def reduce(obj, target):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)  # GLB splits vertices at UV seams
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)
    bm.to_mesh(obj.data)
    bm.free()
    before = triangles(obj)
    if before > target:
        mod = obj.modifiers.new('decimate', 'DECIMATE')
        mod.ratio = target / before
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    print(f'MESH  {before} -> {triangles(obj)} triangles')


def check_pose(obj, height):
    """Angle of each arm from shoulder to fingertips, judged from the silhouette."""
    co = points(obj) / height
    problems = []
    angles = []
    for side, name in ((1, 'left'), (-1, 'right')):  # the model faces -Y, so its left is +X
        x = co[:, 0] * side
        tip = co[x > x.max() - 0.02].mean(0)
        reach = abs(tip[0])
        drop = math.degrees(math.atan2(0.81 - tip[2], max(reach - 0.11, 1e-3)))  # shoulder: 81% up, 11% out
        angles.append(drop)
        kind = 'T-pose' if abs(drop) <= 20 else 'A-pose' if 20 < drop <= 60 else 'not a T- or A-pose'
        print(f'POSE  {name} arm {abs(drop):.0f} degrees {"below" if drop >= 0 else "above"} horizontal, reach {reach:.2f} x height: {kind}')
        if not -20 <= drop <= 60 or reach < 0.28:
            problems.append(f'{name} arm is not out to the side')
    if abs(angles[0] - angles[1]) > 15:
        problems.append('the arms are at different angles')
    feet, ankles = co[co[:, 2] < 0.03], co[(co[:, 2] > 0.06) & (co[:, 2] < 0.1) & (np.abs(co[:, 0]) < 0.25)]
    if len(feet) and len(ankles) and feet[:, 1].mean() > ankles[:, 1].mean() + 0.01:
        print('WARN  toes seem to point backwards: check the front faces you in the Mixamo preview')
    return problems


def unpack_textures(folder):
    """The FBX exporter only embeds textures that exist as files."""
    used = {n.image for m in bpy.data.materials if m.users and m.node_tree
            for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image}
    for i, img in enumerate(used):
        img.file_format = 'PNG'
        img.filepath_raw = os.path.join(folder, f'texture_{i}.png')
        img.save()
    print(f'TEX   {len(used)} textures embedded')


args = arguments()
source = os.path.abspath(args.model)
target = os.path.abspath(args.out or os.path.splitext(source)[0] + '-mixamo.fbx')
if not os.path.isfile(source):
    sys.exit(f'File not found: {source}')
if source == target:
    sys.exit('Output would overwrite the input')

load(source)
character = join_meshes()
stand_up(character, args.height)
reduce(character, args.triangles)
found = check_pose(character, args.height)
if found:
    print('FAIL  ' + '; '.join(found))
    if not args.force:
        sys.exit('Not exported. Regenerate the model in T-pose or A-pose in Meshy, or pass --force.')
with tempfile.TemporaryDirectory() as tmp:
    unpack_textures(tmp)
    bpy.ops.export_scene.fbx(
        filepath=target, use_selection=False, object_types={'MESH'}, axis_forward='-Z', axis_up='Y',
        apply_scale_options='FBX_SCALE_ALL', mesh_smooth_type='FACE', path_mode='COPY', embed_textures=True, bake_anim=False)
print(f'DONE  {target} ({os.path.getsize(target) / 1e6:.1f} MB)')

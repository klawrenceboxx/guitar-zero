"""Small modelling kit shared by props.py and stage_preview.py. Units are metres.

Blender axes while modelling: X right, -Y towards the audience, Z up.
The glTF export turns that into three.js axes: X right, +Z towards the audience, Y up.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector


def material(name, color, rough=0.6, metal=0.0, emit=0.0):
    """color is an sRGB hex string."""
    rgb = [int(color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*lin, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*lin, 1)
        b.inputs['Emission Strength'].default_value = emit
    m['uv_scale'] = 1.0
    return m


def add_texture(mat, image, socket, uv_scale=1.0):
    """Plug an image into 'Base Color', 'Normal' or 'ORM' (green rough, blue metal)."""
    t = mat.node_tree
    b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    n = t.nodes.new('ShaderNodeTexImage')
    n.image = image
    if socket != 'Base Color':
        image.colorspace_settings.name = 'Non-Color'
    if socket == 'Normal':
        nm = t.nodes.new('ShaderNodeNormalMap')
        t.links.new(n.outputs[0], nm.inputs['Color'])
        t.links.new(nm.outputs[0], b.inputs['Normal'])
    elif socket == 'ORM':
        s = t.nodes.new('ShaderNodeSeparateColor')
        t.links.new(n.outputs[0], s.inputs[0])
        t.links.new(s.outputs['Green'], b.inputs['Roughness'])
        t.links.new(s.outputs['Blue'], b.inputs['Metallic'])
    else:
        t.links.new(n.outputs[0], b.inputs[socket])
    mat['uv_scale'] = uv_scale


def image_from_array(name, px):
    h, w = px.shape[:2]
    img = bpy.data.images.new(name, w, h)
    full = np.ones((h, w, 4), np.float32)
    full[..., :3] = px if px.ndim == 3 else px[..., None]
    img.pixels.foreach_set(full.ravel())
    img.update()
    img.pack()
    return img


def normal_from_height(name, h, strength):
    """Tiling normal map (OpenGL style) from a height array."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return image_from_array(name, n * 0.5 + 0.5)


class Part:
    """Collects shapes into one mesh; one material slot per material."""

    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def _slot(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def box(self, size, pos, mat, bevel=0.0, rot=None, segments=2):
        tmp = bmesh.new()
        bmesh.ops.create_cube(tmp, size=1)
        bmesh.ops.scale(tmp, vec=size, verts=tmp.verts)
        if bevel:
            bmesh.ops.bevel(tmp, geom=tmp.edges[:], offset=bevel, segments=segments, profile=0.5, affect='EDGES')
        self._merge(tmp, mat, Matrix.Translation(pos) @ (rot.to_4x4() if rot else Matrix()))

    def lathe(self, profile, mat, matrix=None, seg=32):
        """Spin (radius, height) points round Z. Order them so the outside is on the
        right hand when walking along the profile from bottom to top."""
        tmp = bmesh.new()
        rings = []
        for r, z in profile:
            if r < 1e-6:
                rings.append([tmp.verts.new((0, 0, z))])
            else:
                rings.append([tmp.verts.new((r * math.cos(a), r * math.sin(a), z))
                              for a in (2 * math.pi * i / seg for i in range(seg))])
        for a, b in zip(rings, rings[1:]):
            for i in range(seg):
                j = (i + 1) % seg
                if len(a) == 1 and len(b) == 1:
                    break
                if len(a) == 1:
                    tmp.faces.new((a[0], b[j], b[i]))
                elif len(b) == 1:
                    tmp.faces.new((a[i], a[j], b[0]))
                else:
                    tmp.faces.new((a[i], a[j], b[j], b[i]))
        self._merge(tmp, mat, matrix or Matrix())

    def cyl(self, r, h, mat, matrix=None, seg=32, bevel=0.0):
        """Capped cylinder from z=0 to z=h."""
        b = bevel
        pts = [(0, 0), (r - b, 0), (r, b), (r, h - b), (r - b, h), (0, h)] if b else [(0, 0), (r, 0), (r, h), (0, h)]
        self.lathe(pts, mat, matrix, seg)

    def rod(self, a, b, r, mat, seg=10):
        a, b = Vector(a), Vector(b)
        self.cyl(r, (b - a).length, mat, aim(a, b - a), seg)

    def poly(self, outline, depth, pos, mat, rot=None, bevel=0.0):
        """Extrude a 2D outline (counter-clockwise x, z points) along Y."""
        tmp = bmesh.new()
        f = tmp.faces.new([tmp.verts.new((x, -depth / 2, z)) for x, z in outline])
        ext = bmesh.ops.extrude_face_region(tmp, geom=[f])
        bmesh.ops.translate(tmp, vec=(0, depth, 0), verts=[v for v in ext['geom'] if isinstance(v, bmesh.types.BMVert)])
        bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
        if bevel:
            edges = [e for e in tmp.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-6]
            bmesh.ops.bevel(tmp, geom=edges, offset=bevel, segments=2, profile=0.5, affect='EDGES')
        self._merge(tmp, mat, Matrix.Translation(pos) @ (rot.to_4x4() if rot else Matrix()))

    def _merge(self, tmp, mat, matrix):
        slot = self._slot(mat)
        tmp.transform(matrix)
        for f in tmp.faces:
            f.material_index = slot
        me = bpy.data.meshes.new('tmp')
        tmp.to_mesh(me)
        tmp.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)

    def finish(self, name, parent=None, origin=(0, 0, 0)):
        """Shapes are modelled in world space; origin sets the object's pivot."""
        self.bm.transform(Matrix.Translation(-Vector(origin)))
        uv = self.bm.loops.layers.uv.new('UVMap')
        for f in self.bm.faces:  # box projection, 1 UV unit = 1 m * uv_scale
            s = self.mats[f.material_index]['uv_scale']
            n = [abs(c) for c in f.normal]
            ax = n.index(max(n))
            for lp in f.loops:
                c = lp.vert.co
                lp[uv].uv = [(c.y, c.z), (c.x, c.z), (c.x, c.y)][ax][0] * s, [(c.y, c.z), (c.x, c.z), (c.x, c.y)][ax][1] * s
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(35))
        o = bpy.data.objects.new(name, me)
        o.location = origin
        bpy.context.scene.collection.objects.link(o)
        if parent:
            bpy.context.view_layer.update()
            o.parent = parent
            o.matrix_parent_inverse = parent.matrix_world.inverted()
        return o


def aim(pos, direction):
    """Matrix that puts local +Z along direction at pos."""
    return Matrix.Translation(Vector(pos)) @ Vector(direction).to_track_quat('Z', 'Y').to_matrix().to_4x4()

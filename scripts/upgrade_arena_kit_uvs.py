"""
Ferroclash Pillar 3 — World-Scale Triplanar UV Upgrade for Modular Arena Kit.

Imports public/models/arena_kit.glb, applies seamless world-scale (0.25 UV/m)
triplanar box UVs to every mesh under all 12 arena_* modular kit roots,
preserves all node hierarchies, origins, and material assignments, and exports
back to public/models/arena_kit.glb.
"""

from __future__ import annotations

import os
import bpy
import bmesh

REPO_ROOT = r"c:\Users\vmace_9wjh0oz\OneDrive\Antigravity Projects\Ferroclash"
GLB_PATH = os.path.join(REPO_ROOT, "public", "models", "arena_kit.glb")
UV_SCALE = 0.25  # 1 repeat per 4 meters, matching aoMesh.ts


def clear_scene_cleanly():
    if bpy.context.active_object and bpy.context.active_object.mode != "OBJECT":
        try:
            bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for col in (
        bpy.data.meshes,
        bpy.data.armatures,
        bpy.data.materials,
        bpy.data.actions,
        bpy.data.cameras,
        bpy.data.lights,
        bpy.data.images,
    ):
        for item in list(col):
            col.remove(item)


def apply_triplanar_uvs(obj: bpy.types.Object):
    mesh = obj.data
    if not mesh or not mesh.polygons:
        return
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    world_mat = obj.matrix_world

    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            p = world_mat @ loop.vert.co
            if az >= ax and az >= ay:
                u, v = p.x * UV_SCALE, p.y * UV_SCALE
            elif ax >= ay and ax >= az:
                u, v = p.y * UV_SCALE, p.z * UV_SCALE
            else:
                u, v = p.x * UV_SCALE, p.z * UV_SCALE
            loop[uv_layer].uv = (u, v)

    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def main():
    clear_scene_cleanly()
    bpy.ops.import_scene.gltf(filepath=GLB_PATH)

    roots = [o for o in bpy.data.objects if o.name.startswith("arena_") and o.parent is None]
    mesh_count = 0
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            apply_triplanar_uvs(obj)
            mesh_count += 1

    print(f"[ArenaKit] Upgraded triplanar UVs on {mesh_count} meshes across {len(roots)} arena_* roots.")
    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        use_selection=False,
    )
    print(f"[ArenaKit] Exported {GLB_PATH} ({os.path.getsize(GLB_PATH)} bytes)")


if __name__ == "__main__":
    main()

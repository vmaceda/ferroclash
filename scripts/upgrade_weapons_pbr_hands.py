"""
Ferroclash Pillar 2 — Weapons 6-Zone Triplanar UV + Armored Operator Hands Upgrade.

Imports public/models/weapons.glb, preserves all 7 weapon_* roots and all 17
animated sub-nodes, adds contoured first-person Armored Operator Forearms,
Gauntlets, Wrist HUD & Tactical Gloves (Op_RightArm, Op_LeftArm), maps all
non-emissive/non-glass surfaces onto the 6-Zone 1024x1024 Weapons Trim Atlas,
renders a 3-weapon preview, and exports compact public/models/weapons.glb.
"""

from __future__ import annotations

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

REPO_ROOT = r"c:\Users\vmace_9wjh0oz\OneDrive\Antigravity Projects\Ferroclash"
GLB_PATH = os.path.join(REPO_ROOT, "public", "models", "weapons.glb")
TEX_DIR = os.path.join(REPO_ROOT, "public", "textures", "weapons")
PREVIEW_PNG = (
    r"C:\Users\vmace_9wjh0oz\.gemini\antigravity\brain\0d01c3d0-4559-4aba-a104-9abbbec4dfbd"
    r"\scratch\blender_weapons_hands.png"
)

WEAPON_UV_ZONES = {
    "A_STEEL": (0.015, 0.515, 0.485, 0.985),
    "B_HAZARD": (0.515, 0.765, 0.985, 0.985),
    "C_KNURL": (0.515, 0.515, 0.985, 0.735),
    "D_BRASS": (0.015, 0.265, 0.235, 0.485),
    "D_HUD": (0.268, 0.265, 0.485, 0.485),
    "E_ARMOR": (0.515, 0.265, 0.985, 0.485),
    "F_GLOVE": (0.015, 0.015, 0.685, 0.235),
    "F_RED": (0.720, 0.015, 0.985, 0.235),
}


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


def zone_for_material_name(mat_name: str) -> str | None:
    low = mat_name.lower()
    if any(k in low for k in ("emissive", "glass", "blackhole")):
        return None  # preserve native glow / glass / black-hole shaders
    if "hazard" in low:
        return "B_HAZARD"
    if "darkiron" in low:
        return "C_KNURL"
    if "brass" in low or "copper" in low:
        return "D_BRASS"
    if "gauge" in low or "hud" in low:
        return "D_HUD"
    if "oparmor" in low:
        return "E_ARMOR"
    if "opglove" in low or "redvalve" in low:
        return "F_RED" if "red" in low else "F_GLOVE"
    return "A_STEEL"


def project_triplanar_uv_zone(obj: bpy.types.Object, zone_key: str):
    mesh = obj.data
    if not mesh or not mesh.polygons:
        return
    u0, v0, u1, v1 = WEAPON_UV_ZONES[zone_key]
    uw = u1 - u0
    vh = v1 - v0

    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()

    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)
    dx = max(0.06, max_x - min_x)
    dy = max(0.06, max_y - min_y)
    dz = max(0.06, max_z - min_z)

    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                tu = (co.x - min_x) / dx
                tv = (co.y - min_y) / dy
            elif ax >= ay and ax >= az:
                tu = (co.y - min_y) / dy
                tv = (co.z - min_z) / dz
            else:
                tu = (co.x - min_x) / dx
                tv = (co.z - min_z) / dz
            tu = max(0.0, min(1.0, tu))
            tv = max(0.0, min(1.0, tv))
            loop[uv_layer].uv = (u0 + tu * uw, v0 + tv * vh)

    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def add_loft_mesh(
    name: str,
    rings: list[list[tuple[float, float, float]]],
    mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    bm = bmesh.new()
    n = len(rings[0])
    bm_rings = [[bm.verts.new(Vector(p)) for p in r] for r in rings]
    for ri in range(len(bm_rings) - 1):
        ra, rb = bm_rings[ri], bm_rings[ri + 1]
        for i in range(n):
            i2 = (i + 1) % n
            bm.faces.new((ra[i], ra[i2], rb[i2], rb[i]))
    bm.faces.new(bm_rings[0][::-1])
    bm.faces.new(bm_rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def add_box_part(
    name: str,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    rot: tuple[float, float, float],
    bevel: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size
    for v in bm.verts:
        v.co.x *= sx
        v.co.y *= sy
        v.co.z *= sz
    bmesh.ops.bevel(
        bm,
        geom=bm.edges[:],
        offset=min(bevel, min(sx, sy, sz) * 0.25),
        segments=2,
        affect="EDGES",
        clamp_overlap=True,
    )
    mat_xf = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=mat_xf, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def sweep_arm_rings(pts: list[tuple[float, float, float]], radii: list[tuple[float, float]], segs: int = 12):
    v_pts = [Vector(p) for p in pts]
    rings = []
    for i, p in enumerate(v_pts):
        if i == 0:
            t = (v_pts[1] - v_pts[0]).normalized()
        elif i == len(v_pts) - 1:
            t = (v_pts[-1] - v_pts[-2]).normalized()
        else:
            t = (v_pts[i + 1] - v_pts[i - 1]).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        side = t.cross(up).normalized()
        perp = side.cross(t).normalized()
        rx, rz = radii[i]
        ring = []
        for s in range(segs):
            a = (2.0 * math.pi * s) / segs
            ring.append(tuple(p + side * (math.cos(a) * rx) + perp * (math.sin(a) * rz)))
        rings.append(ring)
    return rings


def compute_weapon_local_bounds(root: bpy.types.Object) -> tuple[Vector, Vector]:
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    inv_root = root.matrix_world.inverted()

    def visit(obj: bpy.types.Object):
        nonlocal mn, mx
        if obj.type == "MESH" and not obj.name.startswith("Op_"):
            rel_mat = inv_root @ obj.matrix_world
            for v in obj.data.vertices:
                p = rel_mat @ v.co
                mn.x = min(mn.x, p.x)
                mn.y = min(mn.y, p.y)
                mn.z = min(mn.z, p.z)
                mx.x = max(mx.x, p.x)
                mx.y = max(mx.y, p.y)
                mx.z = max(mx.z, p.z)
        for c in obj.children:
            visit(c)

    bpy.context.view_layer.update()
    visit(root)
    return mn, mx


def get_or_create_hand_materials():
    def mk(name, col, rough=0.45, metal=0.6):
        m = bpy.data.materials.get(name)
        if not m:
            m = bpy.data.materials.new(name)
            m.use_nodes = True
            bsdf = m.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Base Color"].default_value = col
                bsdf.inputs["Roughness"].default_value = rough
                bsdf.inputs["Metallic"].default_value = metal
        return m

    return {
        "armor": mk("OpArmor", (0.22, 0.26, 0.28, 1.0), 0.42, 0.78),
        "glove": mk("OpGlove", (0.13, 0.14, 0.16, 1.0), 0.74, 0.08),
        "hud": mk("OpWristHUD", (0.08, 0.92, 1.0, 1.0), 0.25, 0.15),
    }


def attach_operator_hands(root: bpy.types.Object, wid: str, mats: dict[str, bpy.types.Material]):
    # Remove old operator hands recursively if re-running on already-upgraded weapons.glb
    def remove_tree(obj: bpy.types.Object):
        for c in list(obj.children):
            remove_tree(c)
        bpy.data.objects.remove(obj, do_unlink=True)

    for child in list(root.children):
        if child.name.startswith("Op_"):
            remove_tree(child)

    mn, mx = compute_weapon_local_bounds(root)
    # In Blender space: -Y = muzzle, +Y = stock/rear, +Z = up, -X = screen right, +X = screen left
    grip_z = mn.z + 0.035
    rear_y = mx.y * 0.52
    fore_y = mn.y * 0.18
    width_x = max(0.055, (mx.x - mn.x) * 0.42)

    # 1. RIGHT ARM & PISTOL-GRIP GAUNTLET (Screen Right = -X in Blender, extends +Y back-right-down)
    right_arm = bpy.data.objects.new(f"Op_RightArm_{wid}", None)
    bpy.context.collection.objects.link(right_arm)
    right_arm.parent = root

    r_pts = [
        (-0.18, rear_y + 0.36, grip_z - 0.15),
        (-0.11, rear_y + 0.22, grip_z - 0.09),
        (-0.055, rear_y + 0.09, grip_z - 0.03),
        (-0.025, rear_y + 0.0, grip_z + 0.012),
    ]
    add_loft_mesh(
        f"Op_RF_Forearm_{wid}",
        sweep_arm_rings(r_pts, [(0.056, 0.052), (0.048, 0.046), (0.042, 0.040), (0.036, 0.036)], 12),
        mats["armor"],
        right_arm,
    )
    # Armored cuff plates on Right forearm
    add_box_part(
        f"Op_RF_Bracer_{wid}",
        (-0.085, rear_y + 0.16, grip_z - 0.03),
        (0.085, 0.15, 0.045),
        (0.28, 0.15, -0.35),
        0.008,
        mats["armor"],
        right_arm,
    )
    # Gloved Right Hand & Fingers gripping rear pistol grip
    add_box_part(
        f"Op_RH_Palm_{wid}",
        (-0.025, rear_y, grip_z + 0.015),
        (0.068, 0.085, 0.072),
        (0.18, 0.0, -0.2),
        0.012,
        mats["glove"],
        right_arm,
    )
    add_box_part(
        f"Op_RH_Knuckle_{wid}",
        (-0.045, rear_y - 0.015, grip_z + 0.032),
        (0.035, 0.075, 0.042),
        (0.18, 0.0, -0.2),
        0.008,
        mats["armor"],
        right_arm,
    )
    for fi in range(3):
        fy = rear_y - 0.028 + fi * 0.018
        add_box_part(
            f"Op_RH_Finger_{wid}_{fi}",
            (0.012, fy, grip_z - 0.008),
            (0.042, 0.015, 0.035),
            (0.0, 0.35, 0.0),
            0.005,
            mats["glove"],
            right_arm,
        )

    # 2. LEFT ARM & SUPPORTING FOREGRIP GAUNTLET (Screen Left = +X in Blender)
    left_arm = bpy.data.objects.new(f"Op_LeftArm_{wid}", None)
    bpy.context.collection.objects.link(left_arm)
    left_arm.parent = root

    arm_out = min(0.14, width_x + 0.04)
    l_pts = [
        (arm_out + 0.16, rear_y + 0.32, grip_z - 0.15),
        (arm_out + 0.09, fore_y + 0.22, grip_z - 0.09),
        (0.065, fore_y + 0.09, grip_z - 0.03),
        (0.028, fore_y + 0.0, grip_z + 0.006),
    ]
    add_loft_mesh(
        f"Op_LF_Forearm_{wid}",
        sweep_arm_rings(l_pts, [(0.056, 0.052), (0.048, 0.046), (0.042, 0.040), (0.036, 0.035)], 12),
        mats["armor"],
        left_arm,
    )
    # Armored Bracer + Glowing Wrist HUD Strip visible in 1st-person view!
    add_box_part(
        f"Op_LF_Bracer_{wid}",
        (0.085, fore_y + 0.14, grip_z - 0.03),
        (0.088, 0.15, 0.042),
        (0.24, -0.22, 0.42),
        0.008,
        mats["armor"],
        left_arm,
    )
    add_box_part(
        f"Op_LF_WristHUD_{wid}",
        (0.078, fore_y + 0.13, grip_z - 0.005),
        (0.046, 0.075, 0.012),
        (0.24, -0.22, 0.42),
        0.003,
        mats["hud"],
        left_arm,
    )
    # Left Gloved Support Hand & Thumb cradling lower shroud
    add_box_part(
        f"Op_LH_Palm_{wid}",
        (0.025, fore_y, grip_z + 0.005),
        (0.074, 0.092, 0.055),
        (0.10, -0.15, 0.28),
        0.012,
        mats["glove"],
        left_arm,
    )
    add_box_part(
        f"Op_LH_Knuckle_{wid}",
        (0.052, fore_y - 0.01, grip_z + 0.018),
        (0.034, 0.082, 0.044),
        (0.10, -0.15, 0.28),
        0.008,
        mats["armor"],
        left_arm,
    )
    add_box_part(
        f"Op_LH_Thumb_{wid}",
        (0.058, fore_y - 0.03, grip_z + 0.045),
        (0.026, 0.062, 0.026),
        (0.25, 0.0, -0.25),
        0.006,
        mats["glove"],
        left_arm,
    )


def create_preview_material() -> bpy.types.Material:
    mat = bpy.data.materials.new("PreviewWeaponsPOM")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        albedo_p = os.path.join(TEX_DIR, "albedo.png")
        normal_p = os.path.join(TEX_DIR, "normal.png")
        emissive_p = os.path.join(TEX_DIR, "emissive.png")
        if os.path.exists(albedo_p):
            img = bpy.data.images.load(albedo_p, check_existing=True)
            img.colorspace_settings.name = "sRGB"
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = img
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if os.path.exists(normal_p):
            img = bpy.data.images.load(normal_p, check_existing=True)
            img.colorspace_settings.name = "Non-Color"
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = img
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nt.links.new(tex.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        if os.path.exists(emissive_p):
            img = bpy.data.images.load(emissive_p, check_existing=True)
            img.colorspace_settings.name = "sRGB"
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = img
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = 1.4
        bsdf.inputs["Roughness"].default_value = 0.42
        bsdf.inputs["Metallic"].default_value = 0.72
    return mat


def render_preview(roots: list[bpy.types.Object]):
    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    # Save original materials on non-emissive meshes while rendering textured preview
    prev_mat = create_preview_material()
    saved_mats = []
    sample_names = {"weapon_hydra", "weapon_prism", "weapon_railgun"}
    hidden = []
    idx = 0
    for r in roots:
        if r.name in sample_names:
            r.location = ((idx - 1) * 0.72, 0.0, 0.0)
            r.rotation_euler = (0.0, 0.0, 0.65)
            idx += 1
        else:
            r.hide_render = True
            hidden.append(r)

        def swap_preview(o):
            if o.type == "MESH" and o.data.materials:
                m0 = o.data.materials[0]
                if m0 and zone_for_material_name(m0.name) is not None:
                    saved_mats.append((o, m0))
                    o.data.materials[0] = prev_mat
            for c in o.children:
                swap_preview(c)

        if r.name in sample_names:
            swap_preview(r)

    cam_d = bpy.data.cameras.new("WeaponCam")
    cam_d.lens = 38
    cam_o = bpy.data.objects.new("WeaponCam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    cam_o.location = (0.0, 1.55, 0.72)
    cam_o.rotation_euler = (Vector((0, 0, -0.02)) - cam_o.location).to_track_quat("-Z", "Y").to_euler()

    sun_d = bpy.data.lights.new("WeaponSun", type="SUN")
    sun_d.energy = 3.2
    sun_o = bpy.data.objects.new("WeaponSun", sun_d)
    bpy.context.collection.objects.link(sun_o)
    sun_o.rotation_euler = Euler((0.65, 0.35, -0.6), "XYZ")

    sc = bpy.context.scene
    sc.camera = cam_o
    if not sc.world:
        sc.world = bpy.data.worlds.new("WWorld")
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.04, 0.05, 0.075, 1.0)
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "BLENDER_WORKBENCH"):
        try:
            sc.render.engine = eng
            break
        except Exception:
            pass
    sc.render.resolution_x = 1440
    sc.render.resolution_y = 640
    sc.render.filepath = PREVIEW_PNG
    bpy.ops.render.render(write_still=True)

    # Restore everything cleanly before GLB export!
    for o, orig_m in saved_mats:
        o.data.materials[0] = orig_m
    for r in roots:
        r.location = (0.0, 0.0, 0.0)
        r.rotation_euler = (0.0, 0.0, 0.0)
        r.hide_render = False
    for tmp in (cam_o, sun_o):
        bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.materials.remove(prev_mat)
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)


def main():
    clear_scene_cleanly()
    bpy.ops.import_scene.gltf(filepath=GLB_PATH)

    for obj in list(bpy.data.objects):
        if obj.name.startswith("Op_"):
            bpy.data.objects.remove(obj, do_unlink=True)
    for m in list(bpy.data.meshes):
        if m.name.startswith("Op_") or m.users == 0:
            bpy.data.meshes.remove(m)

    hand_mats = get_or_create_hand_materials()
    roots = sorted(
        [o for o in bpy.data.objects if o.name.startswith("weapon_") and o.parent is None],
        key=lambda o: o.name,
    )

    uv_mapped = 0
    for root in roots:
        wid = root.name.replace("weapon_", "")
        attach_operator_hands(root, wid, hand_mats)

        def apply_zone_uvs(o: bpy.types.Object):
            nonlocal uv_mapped
            if o.type == "MESH" and o.data.materials:
                m = o.data.materials[0]
                if m:
                    zk = zone_for_material_name(m.name)
                    if zk is not None:
                        project_triplanar_uv_zone(o, zk)
                        uv_mapped += 1
            for c in o.children:
                apply_zone_uvs(c)

        apply_zone_uvs(root)

    print(f"[Weapons] Attached Operator Hands & projected 6-zone UVs on {uv_mapped} meshes across {len(roots)} weapons.")
    render_preview(roots)

    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        use_selection=False,
    )
    print(f"[Weapons] Exported {GLB_PATH} ({os.path.getsize(GLB_PATH)} bytes)")


if __name__ == "__main__":
    main()

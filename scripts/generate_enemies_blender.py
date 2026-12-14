"""
Ferroclash Gate 2 — Repeatable Blender 5.3 Enemy Character & NLA Animation Generator.

Builds all 7 contoured, UV-mapped, smooth-skinned enemy archetypes matching docs/enemies/*.md:
  - trooper, shredder, bastion, wraith, gladiator_red, gladiator_blue, gladiator_gold

Outputs:
  1. Preview render with Gate 1 PBR textures:
     C:/Users/vmace_9wjh0oz/.gemini/antigravity/brain/0d01c3d0-4559-4aba-a104-9abbbec4dfbd/scratch/blender_enemies_lineup.png
  2. Compact skinned & animated glTF binary:
     public/models/enemies.glb
"""

from __future__ import annotations

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

REPO_ROOT = r"c:\Users\vmace_9wjh0oz\OneDrive\Antigravity Projects\Ferroclash"
TEXTURE_ROOT = os.path.join(REPO_ROOT, "public", "textures", "enemies")
OUT_GLB = os.path.join(REPO_ROOT, "public", "models", "enemies.glb")
PREVIEW_PNG = (
    r"C:\Users\vmace_9wjh0oz\.gemini\antigravity\brain\0d01c3d0-4559-4aba-a104-9abbbec4dfbd"
    r"\scratch\blender_enemies_lineup.png"
)

UV_ZONES = {
    "A": (0.015, 0.515, 0.485, 0.985),
    "B": (0.515, 0.765, 0.985, 0.985),
    "B_PRIMARY": (0.515, 0.765, 0.735, 0.985),
    "B_CONTRAST": (0.765, 0.765, 0.985, 0.985),
    "C": (0.515, 0.515, 0.985, 0.735),
    "D_VISOR": (0.025, 0.275, 0.225, 0.475),
    "D_COIL": (0.275, 0.275, 0.475, 0.475),
    "E_STEEL": (0.515, 0.265, 0.650, 0.485),
    "E_BRASS": (0.680, 0.265, 0.818, 0.485),
    "E_KNURL": (0.845, 0.265, 0.985, 0.485),
    "F_LEATHER": (0.015, 0.015, 0.315, 0.235),
    "F_FLANGE": (0.350, 0.015, 0.650, 0.235),
    "F_TREAD": (0.685, 0.015, 0.985, 0.235),
}

MAT_FALLBACK_COLORS = {
    "trooper": (0.36, 0.39, 0.42, 1.0),
    "shredder": (0.26, 0.24, 0.26, 1.0),
    "bastion": (0.30, 0.32, 0.34, 1.0),
    "wraith": (0.22, 0.24, 0.30, 1.0),
    "gladiator_red": (0.68, 0.14, 0.14, 1.0),
    "gladiator_blue": (0.14, 0.32, 0.78, 1.0),
    "gladiator_gold": (0.82, 0.58, 0.12, 1.0),
}


def smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge1 <= edge0:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


class PartBuilder:
    """Collects tagged BMesh geometry chunks for per-part UV zone mapping and multi-bone weighting."""

    def __init__(self):
        self.parts: list[dict] = []

    def add_chunk(
        self,
        bm_tmp: bmesh.types.BMesh,
        uv_zone: str,
        weight_spec: tuple,
        smooth: bool = True,
    ):
        bmesh.ops.recalc_face_normals(bm_tmp, faces=bm_tmp.faces)
        verts = [v.co.copy() for v in bm_tmp.verts]
        idx_map = {v: i for i, v in enumerate(bm_tmp.verts)}
        faces = [[idx_map[v] for v in f.verts] for f in bm_tmp.faces]
        bm_tmp.free()
        if not verts or not faces:
            return
        self.parts.append(
            {
                "verts": verts,
                "faces": faces,
                "uv_zone": uv_zone,
                "weight_spec": weight_spec,
                "smooth": smooth,
            }
        )

    def add_plate(
        self,
        center: tuple[float, float, float],
        size: tuple[float, float, float],
        uv_zone: str,
        weight_spec: tuple,
        rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
        bevel: float = 0.012,
        segs: int = 2,
        taper_top: float = 1.0,
        taper_front: float = 1.0,
        arch_z: float = 0.0,
        arch_y: float = 0.0,
    ):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        sx, sy, sz = size
        for v in bm.verts:
            v.co.x *= sx
            v.co.y *= sy
            v.co.z *= sz
            if v.co.z > 0.0:
                v.co.x *= taper_top
            if v.co.y < 0.0:
                v.co.x *= taper_front
        if arch_z != 0.0 or arch_y != 0.0:
            bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
            for v in bm.verts:
                nx = v.co.x / max(1e-4, sx * 0.5)
                ny = v.co.y / max(1e-4, sy * 0.5)
                v.co.z += arch_z * (1.0 - nx * nx)
                v.co.y += arch_y * (1.0 - nx * nx) - arch_y * 0.35 * (ny * ny)
        if bevel > 0.0:
            b = min(bevel, min(sx, sy, sz) * 0.28)
            bmesh.ops.bevel(
                bm,
                geom=bm.edges[:],
                offset=b,
                segments=segs,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
        mat = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=mat, verts=bm.verts)
        self.add_chunk(bm, uv_zone, weight_spec)

    def add_cylinder(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        r0: float,
        r1: float | None,
        uv_zone: str,
        weight_spec: tuple,
        segs: int = 12,
        bevel: float = 0.005,
        squash_xy: tuple[float, float] = (1.0, 1.0),
    ):
        v0 = Vector(p0)
        v1 = Vector(p1)
        axis = v1 - v0
        length = axis.length
        if length < 1e-5:
            return
        r1_val = r0 if r1 is None else r1
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=segs,
            radius1=r0,
            radius2=r1_val,
            depth=length,
        )
        for v in bm.verts:
            v.co.x *= squash_xy[0]
            v.co.y *= squash_xy[1]
        if bevel > 0.0:
            end_edges = [
                e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-4
            ]
            if end_edges:
                bmesh.ops.bevel(
                    bm,
                    geom=end_edges,
                    offset=min(bevel, min(r0, r1_val, length * 0.35)),
                    segments=1,
                    affect="EDGES",
                    clamp_overlap=True,
                )
        q = Vector((0, 0, 1)).rotation_difference(axis.normalized())
        mid = (v0 + v1) * 0.5
        mat = Matrix.Translation(mid) @ q.to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=mat, verts=bm.verts)
        self.add_chunk(bm, uv_zone, weight_spec)

    def add_dome(
        self,
        center: tuple[float, float, float],
        radii: tuple[float, float, float],
        uv_zone: str,
        weight_spec: tuple,
        u_segs: int = 16,
        v_rings: int = 10,
        rot: tuple[float, float, float] = (0.0, 0.0, 0.0),
        flatten_bottom: bool = False,
    ):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_rings, radius=1.0)
        for v in bm.verts:
            if flatten_bottom and v.co.z < -0.25:
                v.co.z = -0.25
            v.co.x *= radii[0]
            v.co.y *= radii[1]
            v.co.z *= radii[2]
        mat = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=mat, verts=bm.verts)
        self.add_chunk(bm, uv_zone, weight_spec)

    def add_loft(
        self,
        rings: list[list[tuple[float, float, float]]],
        uv_zone: str,
        weight_spec: tuple,
        cap_start: bool = True,
        cap_end: bool = True,
    ):
        if len(rings) < 2:
            return
        n = len(rings[0])
        bm = bmesh.new()
        bm_rings = []
        for ring in rings:
            bm_rings.append([bm.verts.new(Vector(pt)) for pt in ring])
        for r_idx in range(len(bm_rings) - 1):
            rA = bm_rings[r_idx]
            rB = bm_rings[r_idx + 1]
            for i in range(n):
                i2 = (i + 1) % n
                bm.faces.new((rA[i], rA[i2], rB[i2], rB[i]))
        if cap_start:
            bm.faces.new(bm_rings[0][::-1])
        if cap_end:
            bm.faces.new(bm_rings[-1])
        self.add_chunk(bm, uv_zone, weight_spec)

    def add_tube(
        self,
        pts: list[tuple[float, float, float]],
        radius: float,
        uv_zone: str,
        weight_spec: tuple,
        segs: int = 8,
        end_radius: float | None = None,
    ):
        if len(pts) < 2:
            return
        r_end = radius if end_radius is None else end_radius
        rings = []
        v_pts = [Vector(p) for p in pts]
        for idx, p in enumerate(v_pts):
            t = idx / max(1, len(v_pts) - 1)
            rad = radius * (1.0 - t) + r_end * t
            if idx == 0:
                tangent = (v_pts[1] - v_pts[0]).normalized()
            elif idx == len(v_pts) - 1:
                tangent = (v_pts[-1] - v_pts[-2]).normalized()
            else:
                tangent = (v_pts[idx + 1] - v_pts[idx - 1]).normalized()
            if tangent.length < 1e-5:
                tangent = Vector((0, 0, 1))
            up = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((1, 0, 0))
            side = tangent.cross(up).normalized()
            perp = side.cross(tangent).normalized()
            ring = []
            for s in range(segs):
                a = (2.0 * math.pi * s) / segs
                offset = side * (math.cos(a) * rad) + perp * (math.sin(a) * rad)
                ring.append(tuple(p + offset))
            rings.append(ring)
        self.add_loft(rings, uv_zone, weight_spec, cap_start=True, cap_end=True)

    def add_spike(
        self,
        base: tuple[float, float, float],
        tip: tuple[float, float, float],
        r_base: float,
        uv_zone: str,
        weight_spec: tuple,
        segs: int = 6,
    ):
        self.add_cylinder(base, tip, r_base, 0.002, uv_zone, weight_spec, segs=segs, bevel=0.0)


def make_ellipse_ring(
    cx: float,
    cy: float,
    cz: float,
    rx: float,
    ry: float,
    n: int = 12,
    flatten_front: float = 1.0,
) -> list[tuple[float, float, float]]:
    pts = []
    for i in range(n):
        a = (2.0 * math.pi * i) / n
        px = cx + math.cos(a) * rx
        py_local = math.sin(a) * ry
        if py_local < 0.0:
            py_local *= flatten_front
        pts.append((px, cy + py_local, cz))
    return pts


def project_chunk_uvs(bm: bmesh.types.BMesh, faces: list[bmesh.types.BMFace], uv_layer, rect):
    u0, v0, u1, v1 = rect
    uw = u1 - u0
    vh = v1 - v0
    if not faces:
        return
    # Compute local bounds for normalized triplanar projection
    xs, ys, zs = [], [], []
    for f in faces:
        for v in f.verts:
            xs.append(v.co.x)
            ys.append(v.co.y)
            zs.append(v.co.z)
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)
    dx = max(0.08, max_x - min_x)
    dy = max(0.08, max_y - min_y)
    dz = max(0.08, max_z - min_z)

    for f in faces:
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


def eval_weight_spec(co: Vector, spec: tuple) -> dict[str, float]:
    mode = spec[0]
    if mode == "rigid":
        return {spec[1]: 1.0}
    if mode == "spine":
        _, z_waist, z_neck = spec
        z = co.z
        if z <= z_waist - 0.10:
            return {"Pelvis": 1.0}
        if z < z_waist + 0.10:
            t = smoothstep(z_waist - 0.10, z_waist + 0.10, z)
            return {"Pelvis": 1.0 - t, "Torso": t}
        if z <= z_neck - 0.06:
            return {"Torso": 1.0}
        if z < z_neck + 0.06:
            t = smoothstep(z_neck - 0.06, z_neck + 0.06, z)
            return {"Torso": 1.0 - t, "Head": t}
        return {"Head": 1.0}
    if mode == "arm":
        _, side, sx_shoulder, z_elbow, sx_elbow = spec
        arm_b = f"Arm_{side}"
        fore_b = f"Forearm_{side}"
        # Distance outward along X from shoulder socket blends Torso -> Arm
        if side == "L":
            t_sh = smoothstep(sx_shoulder - 0.05, sx_shoulder + 0.07, co.x)
        else:
            t_sh = smoothstep(-sx_shoulder + 0.05, -sx_shoulder - 0.07, co.x)
        # Blend Arm -> Forearm across elbow
        t_el = 1.0 - smoothstep(z_elbow - 0.07, z_elbow + 0.07, co.z)
        w_torso = 1.0 - t_sh
        w_arm = t_sh * (1.0 - t_el)
        w_fore = t_sh * t_el
        out = {}
        if w_torso > 0.001:
            out["Torso"] = w_torso
        if w_arm > 0.001:
            out[arm_b] = w_arm
        if w_fore > 0.001:
            out[fore_b] = w_fore
        return out or {arm_b: 1.0}
    if mode == "leg":
        _, side, z_hip, z_knee = spec
        leg_b = f"Leg_{side}"
        shin_b = f"Shin_{side}"
        t_hip = 1.0 - smoothstep(z_hip - 0.08, z_hip + 0.08, co.z)
        t_knee = 1.0 - smoothstep(z_knee - 0.07, z_knee + 0.07, co.z)
        w_pelvis = 1.0 - t_hip
        w_leg = t_hip * (1.0 - t_knee)
        w_shin = t_hip * t_knee
        out = {}
        if w_pelvis > 0.001:
            out["Pelvis"] = w_pelvis
        if w_leg > 0.001:
            out[leg_b] = w_leg
        if w_shin > 0.001:
            out[shin_b] = w_shin
        return out or {leg_b: 1.0}
    if mode == "tendril":
        _, z_top, z_low = spec
        t = 1.0 - smoothstep(z_low, z_top, co.z)
        w_t = max(0.05, min(0.95, t))
        return {"Core": 1.0 - w_t, "Tendrils": w_t}
    return {"Pelvis": 1.0}


def build_unified_mesh_and_weights(
    arch_id: str,
    pb: PartBuilder,
    bone_names: list[str],
    mat: bpy.types.Material,
) -> bpy.types.Object:
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    vert_weights: list[dict[str, float]] = []

    for part in pb.parts:
        new_verts = []
        for co in part["verts"]:
            v = bm.verts.new(co)
            new_verts.append(v)
            vert_weights.append(eval_weight_spec(co, part["weight_spec"]))
        new_faces = []
        for f_idxs in part["faces"]:
            f_verts = [new_verts[i] for i in f_idxs]
            if len(set(f_verts)) < 3:
                continue
            try:
                f = bm.faces.new(f_verts)
                f.smooth = part["smooth"]
                new_faces.append(f)
            except ValueError:
                pass
        bm.normal_update()
        project_chunk_uvs(bm, new_faces, uv_layer, UV_ZONES[part["uv_zone"]])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"Mesh_{arch_id}")
    bm.to_mesh(mesh)
    bm.free()

    mesh.materials.append(mat)
    obj = bpy.data.objects.new(f"Mesh_{arch_id}", mesh)
    bpy.context.collection.objects.link(obj)

    for bname in bone_names:
        obj.vertex_groups.new(name=bname)
    for v_idx, wdict in enumerate(vert_weights):
        total = sum(wdict.values()) or 1.0
        for bname, w in wdict.items():
            if bname in obj.vertex_groups and w > 0.001:
                obj.vertex_groups[bname].add([v_idx], w / total, "REPLACE")
    return obj


# ==============================================================================
# ARCHETYPE BUILDERS (Forward = -Y, Up = +Z, Left = +X, Right = -X, Feet = Z 0)
# ==============================================================================


def build_humanoid_rig_data(
    h_pelvis: float,
    h_torso: float,
    h_neck: float,
    h_head: float,
    sh_x: float,
    el_z: float,
    wr_z: float,
    hip_x: float,
    kn_z: float,
    arm_y: float = 0.0,
    torso_fwd_y: float = 0.0,
    head_fwd_y: float = 0.0,
    kn_fwd_y: float = 0.0,
) -> list[tuple[str, tuple[float, float, float], tuple[float, float, float], str | None]]:
    return [
        ("Pelvis", (0.0, 0.0, h_pelvis), (0.0, torso_fwd_y * 0.4, h_torso), None),
        ("Torso", (0.0, torso_fwd_y * 0.4, h_torso), (0.0, torso_fwd_y, h_neck), "Pelvis"),
        ("Head", (0.0, head_fwd_y, h_neck), (0.0, head_fwd_y, h_head), "Torso"),
        ("Arm_L", (sh_x, arm_y, h_neck - 0.06), (sh_x + 0.05, arm_y, el_z), "Torso"),
        ("Forearm_L", (sh_x + 0.05, arm_y, el_z), (sh_x + 0.04, arm_y - 0.16, wr_z), "Arm_L"),
        ("Arm_R", (-sh_x, arm_y, h_neck - 0.06), (-sh_x - 0.05, arm_y, el_z), "Torso"),
        ("Forearm_R", (-sh_x - 0.05, arm_y, el_z), (-sh_x - 0.04, arm_y - 0.16, wr_z), "Arm_R"),
        ("Leg_L", (hip_x, 0.0, h_pelvis - 0.04), (hip_x, kn_fwd_y, kn_z), "Pelvis"),
        ("Shin_L", (hip_x, kn_fwd_y, kn_z), (hip_x, 0.0, 0.05), "Leg_L"),
        ("Leg_R", (-hip_x, 0.0, h_pelvis - 0.04), (-hip_x, kn_fwd_y, kn_z), "Pelvis"),
        ("Shin_R", (-hip_x, kn_fwd_y, kn_z), (-hip_x, 0.0, 0.05), "Leg_R"),
    ]


def build_trooper_parts() -> tuple[PartBuilder, list]:
    pb = PartBuilder()
    z_waist, z_neck = 0.96, 1.50
    spine_w = ("spine", z_waist, z_neck)

    # Legs & Tactical Boots (Pelvis -> Leg -> Shin)
    for side, sx in (("L", 0.145), ("R", -0.145)):
        leg_w = ("leg", side, 0.90, 0.48)
        # Undersuit thigh + knee joint
        pb.add_cylinder((sx, 0.0, 0.92), (sx, 0.0, 0.48), 0.088, 0.072, "C", leg_w, segs=10)
        pb.add_cylinder((sx, 0.0, 0.48), (sx, 0.0, 0.10), 0.072, 0.060, "C", leg_w, segs=10)
        # Contoured Thigh Cuisse + Hip Tasset + Side Pouches
        pb.add_plate((sx, -0.025, 0.72), (0.135, 0.13, 0.28), "A", leg_w, bevel=0.014, taper_top=1.12, arch_y=-0.015)
        pb.add_plate((sx * 1.38, -0.02, 0.88), (0.04, 0.15, 0.14), "A", ("rigid", "Pelvis"), rot=(0.0, sx * -0.25, 0.0), bevel=0.008)
        pb.add_plate((sx * 1.32, 0.0, 0.72), (0.045, 0.11, 0.20), "F_LEATHER", leg_w, bevel=0.008)
        # Knee piston + Kneecap (Hazard on Left per concept sheet!)
        pb.add_cylinder((sx * 1.15, 0.05, 0.62), (sx * 1.15, 0.05, 0.36), 0.016, 0.014, "E_STEEL", leg_w, segs=8)
        pb.add_plate((sx, -0.075, 0.48), (0.105, 0.065, 0.115), "B" if side == "L" else "A", leg_w, bevel=0.014, arch_y=-0.012)
        pb.add_cylinder((sx - 0.05, 0.0, 0.48), (sx + 0.05, 0.0, 0.48), 0.036, 0.036, "F_FLANGE", leg_w, segs=10)
        # Tapered Shin Greave
        rings = [
            make_ellipse_ring(sx, 0.0, 0.12, 0.068, 0.075, 10, flatten_front=0.9),
            make_ellipse_ring(sx, -0.012, 0.28, 0.084, 0.092, 10, flatten_front=0.85),
            make_ellipse_ring(sx, -0.015, 0.43, 0.082, 0.088, 10, flatten_front=0.82),
        ]
        pb.add_loft(rings, "A", leg_w)
        # Heavy Combat Boot & Tread Sole
        pb.add_plate((sx, -0.035, 0.085), (0.12, 0.23, 0.09), "F_LEATHER", leg_w, bevel=0.014, taper_top=0.88)
        pb.add_plate((sx, -0.042, 0.024), (0.13, 0.26, 0.048), "F_TREAD", leg_w, bevel=0.008)

    # Abdomen + Leather Utility Belt & Pouches
    pb.add_loft(
        [
            make_ellipse_ring(0.0, 0.0, 0.88, 0.165, 0.12, 12),
            make_ellipse_ring(0.0, 0.0, 1.04, 0.155, 0.115, 12),
            make_ellipse_ring(0.0, -0.01, 1.24, 0.185, 0.13, 12),
        ],
        "C",
        spine_w,
    )
    pb.add_plate((0.0, -0.01, 0.93), (0.28, 0.23, 0.12), "A", ("rigid", "Pelvis"), bevel=0.018, taper_top=0.82)
    pb.add_plate((0.0, 0.0, 1.00), (0.35, 0.26, 0.065), "F_LEATHER", ("rigid", "Pelvis"), bevel=0.01)
    for px in (-0.14, -0.055, 0.055, 0.14):
        pb.add_plate((px, -0.145, 0.995), (0.068, 0.055, 0.095), "F_LEATHER", ("rigid", "Pelvis"), bevel=0.008)
    for px in (-0.11, 0.11):
        pb.add_plate((px, 0.135, 1.00), (0.08, 0.055, 0.09), "F_LEATHER", ("rigid", "Pelvis"), bevel=0.008)

    # Layered Pectoral Blast Plating + Hazard Accent (Left)
    chest_rings = [
        make_ellipse_ring(0.0, -0.01, 1.13, 0.195, 0.145, 14, flatten_front=0.75),
        make_ellipse_ring(0.0, -0.02, 1.32, 0.225, 0.165, 14, flatten_front=0.75),
        make_ellipse_ring(0.0, -0.01, 1.48, 0.200, 0.140, 14, flatten_front=0.78),
    ]
    pb.add_loft(chest_rings, "A", spine_w)
    pb.add_plate((0.085, -0.135, 1.33), (0.14, 0.075, 0.22), "B", spine_w, rot=(0.08, 0.0, -0.14), bevel=0.014)
    pb.add_plate((-0.085, -0.135, 1.33), (0.14, 0.075, 0.22), "A", spine_w, rot=(0.08, 0.0, 0.14), bevel=0.014)
    pb.add_plate((0.0, -0.15, 1.45), (0.16, 0.08, 0.065), "A", spine_w, bevel=0.012)
    pb.add_cylinder((0.0, -0.175, 1.35), (0.0, -0.195, 1.35), 0.032, 0.026, "F_FLANGE", spine_w, segs=10)

    # Rear Cylindrical Power Pack + Turbine Vent + Feed Hoses
    pb.add_plate((0.0, 0.195, 1.33), (0.24, 0.15, 0.30), "A", ("rigid", "Torso"), bevel=0.018, arch_y=0.02)
    pb.add_cylinder((0.0, 0.255, 1.36), (0.0, 0.285, 1.36), 0.078, 0.072, "F_FLANGE", ("rigid", "Torso"), segs=14)
    pb.add_plate((0.0, 0.275, 1.20), (0.14, 0.05, 0.065), "D_COIL", ("rigid", "Torso"), bevel=0.006)
    for sx in (-1.0, 1.0):
        pb.add_tube(
            [(sx * 0.10, 0.22, 1.22), (sx * 0.15, 0.17, 1.08), (sx * 0.16, 0.06, 1.01)],
            0.022,
            "C",
            spine_w,
        )

    # Domed Helmet + Brow Ridge + Hex Amber Visor + Twin Cheek Respirators
    head_w = ("rigid", "Head")
    pb.add_cylinder((0.0, 0.0, 1.46), (0.0, 0.0, 1.59), 0.085, 0.078, "C", spine_w, segs=12)
    pb.add_plate((0.0, 0.0, 1.50), (0.20, 0.19, 0.06), "A", spine_w, bevel=0.014)
    pb.add_dome((0.0, 0.01, 1.66), (0.132, 0.148, 0.152), "A", head_w, u_segs=16, v_rings=10, flatten_bottom=True)
    pb.add_plate((0.0, -0.02, 1.76), (0.068, 0.22, 0.06), "A", head_w, bevel=0.01)
    pb.add_plate((0.0, -0.118, 1.665), (0.165, 0.065, 0.065), "D_VISOR", head_w, bevel=0.008, arch_y=-0.02)
    pb.add_plate((0.0, -0.138, 1.585), (0.11, 0.06, 0.075), "A", head_w, bevel=0.01)
    for sx in (-1.0, 1.0):
        pb.add_cylinder((sx * 0.065, -0.11, 1.585), (sx * 0.105, -0.15, 1.57), 0.036, 0.032, "F_FLANGE", head_w, segs=10)
        # Helmet Ear Comm Pods
        pb.add_cylinder((sx * 0.115, 0.01, 1.66), (sx * 0.148, 0.01, 1.66), 0.034, 0.028, "F_FLANGE", head_w, segs=10)

    # Arms & Braced Hazard Pauldrons + Weapon Rig
    # Left arm (bracing carbine), Right arm (firing carbine)
    for side, sx in (("L", 0.275), ("R", -0.275)):
        arm_w = ("arm", side, 0.24, 1.24, sx)
        # Pauldron with yellow/black hazard chevrons
        pb.add_plate((sx * 1.04, 0.0, 1.47), (0.16, 0.22, 0.16), "B", arm_w, rot=(0.0, sx * -0.38, 0.0), bevel=0.018, arch_z=0.025)
        pb.add_cylinder((sx * 0.92, 0.0, 1.44), (sx * 1.04, -0.04, 1.24), 0.068, 0.058, "C", arm_w, segs=10)
        pb.add_cylinder((sx * 0.92, 0.0, 1.44), (sx * 1.02, -0.02, 1.32), 0.074, 0.066, "A", arm_w, segs=10)
        # Forearm bent forward holding carbine + Wrist Tactical HUD + Articulated Grip Fingers
        hand_pt = (-0.06, -0.44, 1.21) if side == "L" else (-0.18, -0.28, 1.19)
        elbow_pt = (sx * 1.04, -0.04, 1.24)
        pb.add_cylinder(elbow_pt, hand_pt, 0.064, 0.054, "A", arm_w, segs=10, bevel=0.008)
        if side == "L":
            pb.add_plate((0.12, -0.26, 1.255), (0.045, 0.08, 0.022), "D_COIL", ("rigid", "Forearm_L"), bevel=0.004)
        pb.add_dome(hand_pt, (0.048, 0.055, 0.045), "F_LEATHER", ("rigid", f"Forearm_{side}"), u_segs=10, v_rings=6)
        pb.add_plate((hand_pt[0], hand_pt[1] - 0.02, hand_pt[2] - 0.02), (0.04, 0.04, 0.03), "F_LEATHER", ("rigid", f"Forearm_{side}"), bevel=0.005)

    # Plasma Carbine aimed forward -Y on right hip/chest (rigid to Forearm_R)
    gun_w = ("rigid", "Forearm_R")
    pb.add_plate((-0.14, -0.42, 1.23), (0.095, 0.56, 0.155), "E_STEEL", gun_w, rot=(0.0, 0.0, 0.14), bevel=0.012)
    pb.add_plate((-0.16, -0.54, 1.255), (0.105, 0.26, 0.088), "D_COIL", gun_w, rot=(0.0, 0.0, 0.14), bevel=0.006)
    pb.add_plate((-0.18, -0.70, 1.23), (0.078, 0.14, 0.11), "E_KNURL", gun_w, rot=(0.0, 0.0, 0.14), bevel=0.008)
    pb.add_plate((-0.11, -0.34, 1.10), (0.06, 0.10, 0.16), "E_KNURL", gun_w, rot=(-0.22, 0.0, 0.14), bevel=0.006)

    rig = build_humanoid_rig_data(0.95, 1.16, 1.50, 1.85, 0.27, 1.24, 1.20, 0.145, 0.48, arm_y=-0.04)
    return pb, rig


def build_shredder_parts() -> tuple[PartBuilder, list]:
    pb = PartBuilder()
    # Aggressive forward crouch: Pelvis=(0,0.06,0.78), Torso hunched to (0,-0.22,1.24), Head at (0,-0.34,1.34)
    spine_w = ("spine", 0.80, 1.24)

    # Digitigrade Reverse-Jointed Hydraulic Legs & 3-Clawed Raptor Feet
    for side, sx in (("L", 0.175), ("R", -0.175)):
        leg_w = ("leg", side, 0.78, 0.50)
        # Upper thigh sweeping forward to digitigrade knee at (sx, -0.12, 0.52)
        pb.add_cylinder((sx, 0.05, 0.78), (sx, -0.12, 0.52), 0.088, 0.072, "C", leg_w, segs=10)
        pb.add_plate((sx, -0.04, 0.66), (0.13, 0.16, 0.22), "A", leg_w, rot=(0.45, 0.0, 0.0), bevel=0.014)
        # Reverse calf sweeping back to ankle at (sx, 0.08, 0.24) then forward to foot
        pb.add_cylinder((sx, -0.12, 0.52), (sx, 0.08, 0.24), 0.065, 0.052, "A", leg_w, segs=10)
        pb.add_cylinder((sx, 0.08, 0.24), (sx, -0.02, 0.06), 0.050, 0.048, "E_STEEL", leg_w, segs=8)
        # Knee piston strut + Flanged pivot
        pb.add_cylinder((sx * 1.2, -0.04, 0.65), (sx * 1.2, -0.06, 0.36), 0.018, 0.014, "E_STEEL", leg_w, segs=8)
        pb.add_cylinder((sx - 0.055, -0.12, 0.52), (sx + 0.055, -0.12, 0.52), 0.042, 0.042, "F_FLANGE", leg_w, segs=10)
        # 3-Clawed Raptor Foot
        pb.add_plate((sx, -0.04, 0.05), (0.14, 0.16, 0.065), "F_TREAD", leg_w, bevel=0.008)
        for tx in (-0.05, 0.0, 0.05):
            pb.add_spike((sx + tx, -0.10, 0.05), (sx + tx * 1.15, -0.22, 0.015), 0.026, "E_STEEL", leg_w, segs=6)

    # Striated Crimson Synthetic Muscle Torso Cage & Hunched Ribcage
    pb.add_loft(
        [
            make_ellipse_ring(0.0, 0.06, 0.76, 0.16, 0.12, 12),
            make_ellipse_ring(0.0, -0.06, 0.98, 0.175, 0.14, 12),
            make_ellipse_ring(0.0, -0.20, 1.22, 0.23, 0.17, 12),
        ],
        "C",
        spine_w,
    )
    # Cast-Iron Ribcage Straps wrapping torso
    for rz, ry in ((0.96, -0.05), (1.06, -0.12), (1.16, -0.18)):
        pb.add_tube(
            [
                (-0.18, ry - 0.10, rz),
                (-0.21, ry + 0.04, rz + 0.03),
                (0.0, ry + 0.17, rz + 0.06),
                (0.21, ry + 0.04, rz + 0.03),
                (0.18, ry - 0.10, rz),
            ],
            0.028,
            "A",
            spine_w,
        )
    # Dorsal Spine Ridge Fins + 4 Angled Booster Exhaust Chimneys
    pb.add_dome((0.0, -0.12, 1.28), (0.28, 0.24, 0.18), "A", ("rigid", "Torso"), u_segs=14, v_rings=8)
    for fi, (fy, fz) in enumerate(((0.08, 1.38), (0.14, 1.25), (0.16, 1.10))):
        pb.add_spike((0.0, fy - 0.04, fz), (0.0, fy + 0.12, fz + 0.14 - fi * 0.02), 0.028, "E_STEEL", spine_w, segs=5)
    for sx in (-1.0, 1.0):
        for idx, (bz, bx) in enumerate(((1.38, 0.11), (1.28, 0.17))):
            base = (sx * bx, -0.02 + idx * 0.04, bz - 0.05)
            top = (sx * (bx + 0.09), 0.15 + idx * 0.04, bz + 0.19)
            pb.add_cylinder(base, top, 0.038, 0.048, "E_BRASS", ("rigid", "Torso"), segs=10)
            pb.add_cylinder((top[0] * 0.96, top[1] - 0.02, top[2] - 0.02), top, 0.032, 0.034, "D_COIL", ("rigid", "Torso"), segs=8)
        pb.add_spike((sx * 0.06, -0.02, 1.42), (sx * 0.09, 0.14, 1.57), 0.032, "B", ("rigid", "Torso"))

    # Armored Cyber-Skull + Hinged Jaw + Mandible Fangs + 4 Glowing Red/Orange Optics
    head_w = ("rigid", "Head")
    pb.add_dome((0.0, -0.35, 1.26), (0.12, 0.145, 0.125), "A", head_w, u_segs=14, v_rings=8)
    pb.add_plate((0.0, -0.43, 1.18), (0.11, 0.09, 0.065), "E_STEEL", head_w, rot=(0.25, 0.0, 0.0), bevel=0.008)
    for fx in (-0.042, 0.0, 0.042):
        pb.add_spike((fx, -0.46, 1.205), (fx * 1.1, -0.48, 1.16), 0.010, "E_STEEL", head_w, segs=4)
        pb.add_spike((fx, -0.46, 1.175), (fx * 1.1, -0.48, 1.22), 0.010, "E_STEEL", head_w, segs=4)
    for ex, ez, er in ((-0.05, 1.27, 0.022), (-0.028, 1.23, 0.016), (0.05, 1.27, 0.022), (0.028, 1.23, 0.016)):
        pb.add_dome((ex, -0.475, ez), (er, er, er), "D_VISOR", head_w, u_segs=8, v_rings=6)
    for sx in (-1.0, 1.0):
        pb.add_tube([(sx * 0.08, -0.28, 1.22), (sx * 0.13, -0.20, 1.25)], 0.018, "C", spine_w)

    # Arms & Twin Hydraulic Forearm Chain-Blades
    for side, sx in (("L", 0.30), ("R", -0.30)):
        arm_w = ("arm", side, 0.25, 1.00, sx)
        # Spiked Pauldron
        pb.add_dome((sx, -0.18, 1.25), (0.13, 0.15, 0.12), "A", arm_w, u_segs=12, v_rings=7)
        pb.add_spike((sx * 1.15, -0.18, 1.33), (sx * 1.38, -0.16, 1.44), 0.028, "B", arm_w)
        # Striated upper arm -> forearm housing
        pb.add_cylinder((sx, -0.18, 1.22), (sx * 1.06, -0.22, 0.96), 0.072, 0.058, "C", arm_w, segs=10)
        fore_w = ("rigid", f"Forearm_{side}")
        pb.add_plate((sx * 1.06, -0.34, 0.85), (0.11, 0.30, 0.11), "E_STEEL", fore_w, rot=(0.38, 0.0, 0.0), bevel=0.01)
        pb.add_plate((sx * 1.12, -0.34, 0.88), (0.04, 0.20, 0.055), "D_COIL", fore_w, rot=(0.38, 0.0, 0.0), bevel=0.005)
        # Long Glowing Molten Chain-Blade Extending Forward & Down + Mechanical 3-Finger Hand
        pb.add_plate((sx * 1.06, -0.58, 0.71), (0.035, 0.56, 0.095), "E_STEEL", fore_w, rot=(0.45, 0.0, 0.0), bevel=0.004)
        pb.add_dome((sx * 0.96, -0.44, 0.78), (0.045, 0.052, 0.042), "A", fore_w, u_segs=8, v_rings=6)
        for cf in (-0.02, 0.0, 0.02):
            pb.add_spike((sx * 0.96, -0.47 + cf, 0.75), (sx * 0.96, -0.53 + cf, 0.67), 0.010, "E_STEEL", fore_w, segs=4)
        for ti in range(6):
            ft = (ti + 0.5) / 6.0
            ty = -0.38 - ft * 0.44
            tz = 0.78 - ft * 0.22
            pb.add_spike((sx * 1.06, ty, tz - 0.04), (sx * 1.06, ty - 0.04, tz - 0.11), 0.024, "D_COIL", fore_w, segs=4)
            pb.add_spike((sx * 1.06, ty, tz + 0.04), (sx * 1.06, ty - 0.04, tz + 0.10), 0.020, "D_COIL", fore_w, segs=4)

    rig = build_humanoid_rig_data(
        0.78, 0.98, 1.24, 1.42, 0.29, 0.96, 0.82, 0.175, 0.52,
        arm_y=-0.18, torso_fwd_y=-0.20, head_fwd_y=-0.34, kn_fwd_y=-0.12,
    )
    return pb, rig


def build_bastion_parts() -> tuple[PartBuilder, list]:
    pb = PartBuilder()
    spine_w = ("spine", 1.18, 1.98)

    # Massive Hydraulic Stomper Legs & 3-Toed Feet
    for side, sx in (("L", 0.255), ("R", -0.255)):
        leg_w = ("leg", side, 1.12, 0.60)
        pb.add_cylinder((sx, 0.0, 1.14), (sx, 0.0, 0.60), 0.145, 0.125, "C", leg_w, segs=12)
        # Heavy Hip Tasset + Contoured Thigh Armor + Ankle Hydraulic Piston
        pb.add_plate((sx * 1.22, -0.02, 1.06), (0.06, 0.24, 0.22), "A", ("rigid", "Pelvis"), rot=(0.0, sx * -0.22, 0.0), bevel=0.012)
        pb.add_plate((sx, -0.02, 0.90), (0.24, 0.25, 0.34), "A", leg_w, bevel=0.022, taper_top=1.12)
        pb.add_cylinder((sx * 1.18, 0.10, 0.52), (sx * 1.18, 0.10, 0.16), 0.030, 0.026, "E_STEEL", leg_w, segs=8)
        # Hazard kneecap on Left leg
        pb.add_plate((sx, -0.14, 0.62), (0.20, 0.12, 0.18), "B" if side == "L" else "A", leg_w, bevel=0.018)
        pb.add_cylinder((sx - 0.10, 0.0, 0.62), (sx + 0.10, 0.0, 0.62), 0.068, 0.068, "F_FLANGE", leg_w, segs=12)
        # Pillar Shin Armor
        pb.add_loft(
            [
                make_ellipse_ring(sx, 0.0, 0.14, 0.14, 0.15, 12, flatten_front=0.8),
                make_ellipse_ring(sx, -0.02, 0.38, 0.155, 0.165, 12, flatten_front=0.8),
                make_ellipse_ring(sx, -0.02, 0.56, 0.15, 0.155, 12, flatten_front=0.8),
            ],
            "A",
            leg_w,
        )
        # 3-Toed Stomper Foot
        pb.add_plate((sx, -0.05, 0.08), (0.25, 0.34, 0.14), "A", leg_w, bevel=0.018, taper_top=0.86)
        pb.add_plate((sx, -0.05, 0.025), (0.27, 0.36, 0.05), "F_TREAD", leg_w, bevel=0.008)
        for tx in (-0.08, 0.0, 0.08):
            pb.add_plate((sx + tx, -0.23, 0.055), (0.065, 0.10, 0.075), "E_STEEL", leg_w, bevel=0.008)

    # Massive Cast-Iron Sloped Hull Torso + Waist Bellows
    pb.add_cylinder((0.0, 0.0, 1.08), (0.0, 0.0, 1.38), 0.25, 0.24, "C", spine_w, segs=14, squash_xy=(1.15, 0.82))
    pb.add_plate((0.0, -0.02, 1.12), (0.42, 0.36, 0.18), "A", ("rigid", "Pelvis"), bevel=0.022, taper_top=0.84)
    pb.add_loft(
        [
            make_ellipse_ring(0.0, 0.0, 1.32, 0.30, 0.23, 14, flatten_front=0.72),
            make_ellipse_ring(0.0, -0.02, 1.66, 0.38, 0.28, 14, flatten_front=0.70),
            make_ellipse_ring(0.0, -0.01, 1.98, 0.34, 0.25, 14, flatten_front=0.75),
        ],
        "A",
        spine_w,
    )
    pb.add_plate((0.0, -0.23, 1.72), (0.44, 0.14, 0.32), "A", ("rigid", "Torso"), rot=(0.14, 0.0, 0.0), bevel=0.024, taper_top=0.88)

    # Recessed Dome Helmet + Amber Visor Inside Arched Tubular Steel Roll-Cage
    pb.add_dome((0.0, -0.04, 1.98), (0.14, 0.15, 0.15), "A", ("rigid", "Head"), u_segs=14, v_rings=8)
    pb.add_plate((0.0, -0.175, 1.96), (0.14, 0.055, 0.052), "D_VISOR", ("rigid", "Head"), bevel=0.006)
    pb.add_plate((0.0, 0.03, 2.08), (0.44, 0.38, 0.26), "A", ("rigid", "Torso"), bevel=0.022, arch_z=0.04)
    # Shoulder Collar Headlamps
    for hlx in (-0.28, 0.28):
        pb.add_cylinder((hlx, -0.14, 1.98), (hlx, -0.22, 1.98), 0.042, 0.038, "D_VISOR", ("rigid", "Torso"), segs=10)
    for rx in (-0.13, 0.0, 0.13):
        pb.add_tube(
            [(rx, -0.18, 1.84), (rx, -0.25, 1.96), (rx, -0.20, 2.12), (rx, -0.04, 2.18)],
            0.018,
            "C",
            ("rigid", "Torso"),
        )
    pb.add_tube([(-0.18, -0.22, 1.96), (0.0, -0.27, 1.96), (0.18, -0.22, 1.96)], 0.016, "C", ("rigid", "Torso"))

    # Twin Tall Brass/Iron Reactor Chimneys + Glowing Green Back Reactor Core
    pb.add_plate((0.0, 0.28, 1.66), (0.44, 0.22, 0.44), "A", ("rigid", "Torso"), bevel=0.022)
    pb.add_cylinder((0.0, 0.37, 1.68), (0.0, 0.41, 1.68), 0.11, 0.095, "D_COIL", ("rigid", "Torso"), segs=14)
    pb.add_cylinder((0.0, 0.34, 1.68), (0.0, 0.39, 1.68), 0.145, 0.14, "F_FLANGE", ("rigid", "Torso"), segs=14)
    for sx in (-1.0, 1.0):
        pb.add_cylinder((sx * 0.20, 0.25, 1.92), (sx * 0.22, 0.28, 2.38), 0.072, 0.082, "E_BRASS", ("rigid", "Torso"), segs=12)
        pb.add_cylinder((sx * 0.22, 0.28, 2.34), (sx * 0.22, 0.28, 2.41), 0.064, 0.068, "D_COIL", ("rigid", "Torso"), segs=10)
        pb.add_tube([(sx * 0.18, 0.34, 1.68), (sx * 0.28, 0.26, 1.48), (sx * 0.24, 0.12, 1.38)], 0.032, "C", spine_w)

    # Oversized Hazard Pauldrons + Asymmetric Heavy Weapons
    for side, sx in (("L", 0.48), ("R", -0.48)):
        arm_w = ("arm", side, 0.38, 1.46, sx)
        pb.add_dome((sx, 0.0, 1.88), (0.23, 0.27, 0.22), "B", arm_w, u_segs=14, v_rings=9)
        pb.add_plate((sx * 1.06, 0.0, 1.96), (0.28, 0.36, 0.14), "B", arm_w, rot=(0.0, sx * -0.42, 0.0), bevel=0.022)
        pb.add_cylinder((sx, 0.0, 1.78), (sx * 1.04, -0.05, 1.46), 0.115, 0.105, "A", arm_w, segs=12)

    # RIGHT ARM (-X): 6-Barrel Rotary Flak Cannon + Brass Ammo Belt
    gun_r = ("rigid", "Forearm_R")
    pb.add_plate((-0.52, -0.22, 1.40), (0.22, 0.42, 0.22), "E_STEEL", gun_r, bevel=0.016)
    pb.add_cylinder((-0.52, -0.42, 1.38), (-0.52, -0.86, 1.38), 0.105, 0.105, "F_FLANGE", gun_r, segs=12)
    for bi in range(6):
        ang = (2.0 * math.pi * bi) / 6.0
        bx = -0.52 + math.cos(ang) * 0.068
        bz = 1.38 + math.sin(ang) * 0.068
        pb.add_cylinder((bx, -0.42, bz), (bx, -0.94, bz), 0.022, 0.022, "E_STEEL", gun_r, segs=8)
    pb.add_tube([(-0.42, -0.18, 1.34), (-0.34, -0.08, 1.24), (-0.28, 0.12, 1.28)], 0.045, "E_BRASS", ("arm", "R", 0.38, 1.46, -0.48))

    # LEFT ARM (+X): Plasma Mortar Siege Cannon with Reactor-Green Coils
    gun_l = ("rigid", "Forearm_L")
    pb.add_plate((0.52, -0.24, 1.40), (0.22, 0.46, 0.22), "E_STEEL", gun_l, bevel=0.016)
    pb.add_plate((0.52, -0.56, 1.42), (0.18, 0.34, 0.16), "D_COIL", gun_l, bevel=0.012)
    pb.add_cylinder((0.52, -0.46, 1.40), (0.52, -0.82, 1.40), 0.088, 0.078, "E_BRASS", gun_l, segs=12)

    rig = build_humanoid_rig_data(
        1.14, 1.46, 1.94, 2.24, 0.44, 1.46, 1.40, 0.255, 0.60, arm_y=-0.04
    )
    return pb, rig


def build_wraith_parts() -> tuple[PartBuilder, list]:
    pb = PartBuilder()
    core_w = ("rigid", "Core")

    # Layered Curved Gunmetal Carapace & Carbon-Violet Dorsal Trim (Core centered around Z=1.42)
    for i, (cz, cy, rx, ry, rz, zone) in enumerate(
        [
            (1.66, 0.02, 0.34, 0.44, 0.18, "A"),
            (1.56, 0.06, 0.38, 0.40, 0.16, "B"),
            (1.44, 0.02, 0.28, 0.32, 0.18, "A"),
        ]
    ):
        pb.add_dome((0.0, cy, cz), (rx, ry, rz), zone, core_w, u_segs=16, v_rings=9, rot=(-0.18 + i * 0.08, 0.0, 0.0))

    # Beaked Faceplate + Void-Violet Cyclops Eye + Optical Sub-Sensors + Cyan Side Gill Vents + Rear Core
    pb.add_plate((0.0, -0.34, 1.50), (0.24, 0.18, 0.28), "A", core_w, rot=(0.24, 0.0, 0.0), bevel=0.016, taper_top=1.35)
    pb.add_cylinder((0.0, -0.40, 1.54), (0.0, -0.43, 1.54), 0.072, 0.065, "F_FLANGE", core_w, segs=14)
    pb.add_dome((0.0, -0.435, 1.54), (0.046, 0.032, 0.046), "D_VISOR", core_w, u_segs=12, v_rings=8)
    for ox in (-0.075, 0.075):
        pb.add_dome((ox, -0.40, 1.46), (0.018, 0.018, 0.018), "D_VISOR", core_w, u_segs=8, v_rings=6)
    pb.add_plate((0.0, 0.08, 1.80), (0.12, 0.42, 0.075), "E_STEEL", core_w, rot=(-0.15, 0.0, 0.0), bevel=0.01)
    pb.add_cylinder((0.0, 0.36, 1.54), (0.0, 0.42, 1.54), 0.085, 0.085, "D_COIL", core_w, segs=14)
    for sx in (-1.0, 1.0):
        for gz in (1.42, 1.48, 1.54):
            pb.add_plate((sx * 0.24, -0.18, gz), (0.06, 0.14, 0.028), "D_COIL", core_w, rot=(0.0, 0.0, sx * 0.4), bevel=0.004)
        # Swept Dorsal Antennae Fins
        pb.add_spike((sx * 0.18, 0.08, 1.78), (sx * 0.32, 0.34, 2.15), 0.032, "E_STEEL", core_w, segs=6)

    # 3 Circular Antigravity Repulsor Disc Pods (Left +X, Right -X, Rear-Under +Y)
    for bname, pos in (("Disc_L", (0.56, -0.02, 1.32)), ("Disc_R", (-0.56, -0.02, 1.32)), ("Core", (0.0, 0.22, 1.18))):
        dw = ("rigid", bname)
        px, py, pz = pos
        pb.add_cylinder((px, py, pz - 0.05), (px, py, pz + 0.07), 0.22, 0.19, "A", dw, segs=16, bevel=0.01)
        pb.add_cylinder((px, py, pz - 0.075), (px, py, pz - 0.02), 0.16, 0.16, "D_COIL", dw, segs=14)
        pb.add_tube([(px * 0.55, py, 1.42), (px * 0.90, py, pz + 0.04)], 0.045, "E_STEEL", core_w if bname == "Core" else dw)

    # Underslung Split-Barrel Void Rail Beam Accelerator + Prongs + Dorsal Targeting Scope
    can_w = ("rigid", "Cannon")
    pb.add_plate((0.0, -0.44, 1.04), (0.14, 0.88, 0.16), "E_STEEL", can_w, bevel=0.014)
    for pz in (-0.045, 0.045):
        pb.add_plate((0.0, -0.96, 1.04 + pz), (0.08, 0.24, 0.042), "E_STEEL", can_w, bevel=0.006)
    pb.add_plate((0.0, -0.54, 1.04), (0.085, 0.64, 0.075), "D_COIL", can_w, bevel=0.006)
    pb.add_plate((0.0, -0.34, 1.18), (0.07, 0.26, 0.075), "E_KNURL", can_w, bevel=0.008)
    pb.add_cylinder((0.0, 0.0, 1.24), (0.0, -0.04, 1.10), 0.075, 0.068, "F_FLANGE", core_w, segs=12)

    # 4 Articulated Dangling Cable Tendrils + 3-Prong Pincer Claws
    tend_w = ("tendril", 1.18, 0.45)
    for tx, ty, flare_y, end_z in (
        (-0.14, 0.14, 0.26, 0.42),
        (0.14, 0.14, 0.26, 0.44),
        (-0.08, 0.24, 0.36, 0.36),
        (0.08, 0.24, 0.36, 0.38),
    ):
        pts = [
            (tx, ty, 1.20),
            (tx * 1.25, ty + 0.08, 0.95),
            (tx * 1.15, flare_y, 0.68),
            (tx * 0.95, ty + 0.04, end_z),
        ]
        pb.add_tube(pts, 0.028, "C", tend_w, segs=8, end_radius=0.020)
        ex, ey, ez = pts[-1]
        pb.add_cylinder((ex, ey, ez + 0.02), (ex, ey, ez - 0.02), 0.032, 0.028, "F_FLANGE", tend_w, segs=8)
        for ci in range(3):
            ca = (2.0 * math.pi * ci) / 3.0
            pb.add_spike(
                (ex + math.cos(ca) * 0.02, ey + math.sin(ca) * 0.02, ez - 0.02),
                (ex + math.cos(ca) * 0.042, ey + math.sin(ca) * 0.042, ez - 0.10),
                0.012,
                "E_STEEL",
                tend_w,
                segs=4,
            )

    rig = [
        ("Core", (0.0, 0.0, 1.38), (0.0, 0.0, 1.85), None),
        ("Disc_L", (0.52, -0.02, 1.32), (0.76, -0.02, 1.32), "Core"),
        ("Disc_R", (-0.52, -0.02, 1.32), (-0.76, -0.02, 1.32), "Core"),
        ("Cannon", (0.0, -0.08, 1.06), (0.0, -0.82, 1.04), "Core"),
        ("Tendrils", (0.0, 0.20, 1.16), (0.0, 0.22, 0.42), "Core"),
    ]
    return pb, rig


def build_gladiator_parts() -> tuple[PartBuilder, list]:
    pb = PartBuilder()
    z_waist, z_neck = 1.00, 1.56
    spine_w = ("spine", z_waist, z_neck)

    # Athletic Armored Legs + Spiked Kneepads + Heavy Boots
    for side, sx in (("L", 0.155), ("R", -0.155)):
        leg_w = ("leg", side, 0.94, 0.50)
        pb.add_cylinder((sx, 0.0, 0.95), (sx, 0.0, 0.50), 0.095, 0.075, "C", leg_w, segs=10)
        pb.add_cylinder((sx, 0.0, 0.50), (sx, 0.0, 0.10), 0.076, 0.062, "C", leg_w, segs=10)
        # Sculpted Thigh Plates (Zone A front + B_PRIMARY accent)
        pb.add_plate((sx, -0.025, 0.74), (0.145, 0.14, 0.30), "A", leg_w, bevel=0.016, taper_top=1.12, arch_y=-0.015)
        pb.add_plate((sx * 1.28, -0.02, 0.74), (0.06, 0.11, 0.20), "B_PRIMARY", leg_w, bevel=0.01)
        # Spiked Kneepads
        pb.add_plate((sx, -0.085, 0.50), (0.115, 0.08, 0.13), "B_PRIMARY", leg_w, bevel=0.014)
        pb.add_spike((sx, -0.125, 0.50), (sx, -0.19, 0.49), 0.025, "A", leg_w)
        # Team Livery Shin Greaves & Combat Boots
        pb.add_loft(
            [
                make_ellipse_ring(sx, 0.0, 0.13, 0.072, 0.082, 12, flatten_front=0.85),
                make_ellipse_ring(sx, -0.015, 0.30, 0.092, 0.10, 12, flatten_front=0.82),
                make_ellipse_ring(sx, -0.02, 0.45, 0.090, 0.095, 12, flatten_front=0.80),
            ],
            "B_PRIMARY",
            leg_w,
        )
        pb.add_plate((sx, -0.04, 0.085), (0.13, 0.24, 0.095), "F_LEATHER", leg_w, bevel=0.014, taper_top=0.86)
        pb.add_plate((sx, -0.045, 0.024), (0.14, 0.26, 0.048), "F_TREAD", leg_w, bevel=0.008)

    # Leather Utility Belt + Sculpted Team-Livery Chestplate + Twin Circular Chest Intakes
    pb.add_loft(
        [
            make_ellipse_ring(0.0, 0.0, 0.92, 0.17, 0.125, 12),
            make_ellipse_ring(0.0, 0.0, 1.08, 0.16, 0.12, 12),
            make_ellipse_ring(0.0, -0.01, 1.28, 0.20, 0.14, 12),
        ],
        "C",
        spine_w,
    )
    pb.add_plate((0.0, -0.01, 0.97), (0.33, 0.25, 0.14), "B_PRIMARY", ("rigid", "Pelvis"), bevel=0.018, taper_top=0.84)
    for tx in (-0.19, 0.19):
        pb.add_plate((tx, -0.02, 0.90), (0.045, 0.18, 0.16), "B_PRIMARY", ("rigid", "Pelvis"), rot=(0.0, tx * -0.9, 0.0), bevel=0.01)
    pb.add_plate((0.0, 0.0, 1.03), (0.37, 0.27, 0.065), "F_LEATHER", ("rigid", "Pelvis"), bevel=0.01)
    for px in (-0.13, 0.13):
        pb.add_plate((px, -0.15, 1.02), (0.075, 0.06, 0.10), "F_LEATHER", ("rigid", "Pelvis"), bevel=0.008)

    pb.add_loft(
        [
            make_ellipse_ring(0.0, -0.01, 1.16, 0.21, 0.15, 14, flatten_front=0.72),
            make_ellipse_ring(0.0, -0.02, 1.38, 0.245, 0.175, 14, flatten_front=0.72),
            make_ellipse_ring(0.0, -0.01, 1.54, 0.215, 0.15, 14, flatten_front=0.76),
        ],
        "B_PRIMARY",
        spine_w,
    )
    for ix in (-0.095, 0.095):
        pb.add_cylinder((ix, -0.16, 1.38), (ix, -0.195, 1.38), 0.042, 0.036, "F_FLANGE", spine_w, segs=12)

    # Quad-Nozzle Jump-Dash Booster Pack
    pb.add_plate((0.0, 0.21, 1.38), (0.28, 0.14, 0.30), "A", ("rigid", "Torso"), bevel=0.018)
    pb.add_cylinder((0.0, 0.26, 1.38), (0.0, 0.30, 1.38), 0.065, 0.058, "D_COIL", ("rigid", "Torso"), segs=12)
    for nx, nz in ((-0.12, 1.48), (0.12, 1.48), (-0.12, 1.28), (0.12, 1.28)):
        pb.add_cylinder((nx, 0.24, nz), (nx * 1.15, 0.34, nz + 0.05), 0.036, 0.045, "E_BRASS", ("rigid", "Torso"), segs=10)

    # Spiked Corinthian Helmet + Sculpted Neck/Gorget + Bold Mohawk Crest + Glowing T-Visor
    head_w = ("rigid", "Head")
    pb.add_cylinder((0.0, 0.0, 1.51), (0.0, 0.0, 1.66), 0.088, 0.080, "C", spine_w, segs=12)
    pb.add_plate((0.0, 0.0, 1.55), (0.24, 0.22, 0.075), "A", spine_w, bevel=0.016)
    pb.add_dome((0.0, 0.01, 1.71), (0.135, 0.150, 0.155), "A", head_w, u_segs=16, v_rings=10, flatten_bottom=True)
    # Corinthian Cheek Guards & Mohawk Crest
    for cgx in (-0.105, 0.105):
        pb.add_plate((cgx, -0.095, 1.66), (0.045, 0.095, 0.095), "A", head_w, rot=(0.0, cgx * 0.8, 0.0), bevel=0.006)
    pb.add_plate((0.0, 0.02, 1.87), (0.042, 0.25, 0.11), "B_PRIMARY", head_w, bevel=0.008)
    for sz, sy in ((1.92, -0.05), (1.93, 0.02), (1.90, 0.09)):
        pb.add_spike((0.0, sy, sz - 0.02), (0.0, sy + 0.01, sz + 0.07), 0.018, "A", head_w)
    # T-Visor (horizontal + vertical stem)
    pb.add_plate((0.0, -0.124, 1.715), (0.16, 0.055, 0.045), "D_VISOR", head_w, bevel=0.006)
    pb.add_plate((0.0, -0.130, 1.675), (0.042, 0.055, 0.095), "D_VISOR", head_w, bevel=0.005)

    # Asymmetric Spiked Pauldrons (Right = B_PRIMARY, Left = B_CONTRAST w/ stencil 07)
    for side, sx in (("L", 0.285), ("R", -0.285)):
        arm_w = ("arm", side, 0.25, 1.28, sx)
        zone = "B_CONTRAST" if side == "L" else "B_PRIMARY"
        pb.add_plate((sx * 1.04, 0.0, 1.52), (0.175, 0.23, 0.16), zone, arm_w, rot=(0.0, sx * -0.40, 0.0), bevel=0.018, arch_z=0.025)
        pb.add_spike((sx * 1.15, 0.0, 1.59), (sx * 1.38, 0.0, 1.69), 0.028, "A", arm_w)
        pb.add_cylinder((sx * 0.94, 0.0, 1.48), (sx * 1.04, -0.04, 1.28), 0.068, 0.058, "C", arm_w, segs=10)
        hand_pt = (sx * 1.02, -0.24, 1.22)
        pb.add_cylinder((sx * 1.04, -0.04, 1.28), hand_pt, 0.066, 0.056, zone, arm_w, segs=10, bevel=0.008)
        pb.add_dome(hand_pt, (0.048, 0.055, 0.045), "F_LEATHER", ("rigid", f"Forearm_{side}"), u_segs=10, v_rings=6)

    # RIGHT ARM (-X): Drum-Fed Arena Shrapnel Shotgun
    gun_r = ("rigid", "Forearm_R")
    pb.add_plate((-0.29, -0.34, 1.22), (0.088, 0.52, 0.125), "E_STEEL", gun_r, bevel=0.01)
    pb.add_cylinder((-0.29, -0.30, 1.14), (-0.29, -0.40, 1.14), 0.072, 0.072, "E_BRASS", gun_r, segs=12)
    pb.add_cylinder((-0.29, -0.56, 1.24), (-0.29, -0.76, 1.24), 0.030, 0.030, "E_KNURL", gun_r, segs=10)

    # LEFT FOREARM (+X): Bracer + Oversized Honed Wrist Combat Blade
    arm_l_w = ("rigid", "Forearm_L")
    pb.add_plate((0.29, -0.18, 1.24), (0.10, 0.22, 0.10), "B_PRIMARY", arm_l_w, rot=(0.24, 0.0, 0.0), bevel=0.01)
    pb.add_plate((0.33, -0.42, 1.18), (0.028, 0.42, 0.085), "E_STEEL", arm_l_w, rot=(0.22, 0.0, 0.0), bevel=0.004)
    pb.add_spike((0.33, -0.60, 1.14), (0.33, -0.78, 1.10), 0.032, "E_STEEL", arm_l_w, segs=4)

    rig = build_humanoid_rig_data(0.98, 1.20, 1.55, 1.95, 0.275, 1.28, 1.22, 0.155, 0.50, arm_y=-0.04)
    return pb, rig


# ==============================================================================
# ARMATURE + 5 NLA ANIMATIONS PER ARCHETYPE
# ==============================================================================


def create_armature(
    arch_id: str,
    bone_defs: list[tuple[str, tuple[float, float, float], tuple[float, float, float], str | None]],
) -> bpy.types.Object:
    arm_data = bpy.data.armatures.new(f"Armature_{arch_id}")
    arm_obj = bpy.data.objects.new(f"Armature_{arch_id}", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    edit_bones = {}
    for bname, head, tail, parent_name in bone_defs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if bname == "Cannon":
            eb.align_roll(Vector((0.0, 0.0, 1.0)))
        else:
            eb.align_roll(Vector((0.0, -1.0, 0.0)))
        if parent_name and parent_name in edit_bones:
            eb.parent = edit_bones[parent_name]
        edit_bones[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def add_pose_animations(arm_obj: bpy.types.Object, arch_id: str, is_wraith: bool = False):
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()

    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    def record_clip(clip_suffix: str, keys_by_frame: dict[int, dict[str, dict]]):
        act = bpy.data.actions.new(name=f"{arch_id}_{clip_suffix}")
        arm_obj.animation_data.action = act
        # Reset pose
        for pb in arm_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)

        for frame, bone_map in sorted(keys_by_frame.items()):
            for pb in arm_obj.pose.bones:
                cfg = bone_map.get(pb.name, {})
                pb.location = cfg.get("loc", (0.0, 0.0, 0.0))
                pb.rotation_euler = cfg.get("rot", (0.0, 0.0, 0.0))
                pb.keyframe_insert(data_path="location", frame=frame)
                pb.keyframe_insert(data_path="rotation_euler", frame=frame)

        track = arm_obj.animation_data.nla_tracks.new()
        track.name = act.name
        track.strips.new(act.name, 1, act)
        arm_obj.animation_data.action = None

    if is_wraith:
        record_clip(
            "idle",
            {
                1: {"Core": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)}, "Tendrils": {"rot": (0.06, 0.0, 0.0)}},
                18: {"Core": {"loc": (0.0, 0.0, 0.08), "rot": (0.04, 0.0, 0.04)}, "Disc_L": {"rot": (0.06, 0.0, 0.0)}, "Disc_R": {"rot": (-0.06, 0.0, 0.0)}, "Tendrils": {"rot": (-0.08, 0.04, 0.0)}},
                36: {"Core": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)}, "Tendrils": {"rot": (0.06, 0.0, 0.0)}},
            },
        )
        record_clip(
            "run",
            {
                1: {"Core": {"loc": (0.0, 0.0, 0.04), "rot": (0.22, 0.0, 0.0)}, "Disc_L": {"rot": (0.20, 0.0, 0.0)}, "Disc_R": {"rot": (0.20, 0.0, 0.0)}, "Tendrils": {"rot": (-0.38, 0.0, 0.0)}},
                12: {"Core": {"loc": (0.0, 0.0, 0.11), "rot": (0.26, 0.0, -0.05)}, "Tendrils": {"rot": (-0.46, 0.05, 0.0)}},
                24: {"Core": {"loc": (0.0, 0.0, 0.04), "rot": (0.22, 0.0, 0.0)}, "Disc_L": {"rot": (0.20, 0.0, 0.0)}, "Disc_R": {"rot": (0.20, 0.0, 0.0)}, "Tendrils": {"rot": (-0.38, 0.0, 0.0)}},
            },
        )
        record_clip(
            "attack",
            {
                1: {"Core": {"rot": (0.0, 0.0, 0.0)}, "Cannon": {"loc": (0.0, 0.0, 0.0)}},
                5: {"Core": {"rot": (-0.18, 0.0, 0.0)}, "Cannon": {"loc": (0.0, -0.14, 0.0), "rot": (-0.12, 0.0, 0.0)}, "Tendrils": {"rot": (0.28, 0.0, 0.0)}},
                16: {"Core": {"rot": (0.0, 0.0, 0.0)}, "Cannon": {"loc": (0.0, 0.0, 0.0)}},
            },
        )
        record_clip(
            "hit",
            {
                1: {"Core": {"rot": (0.0, 0.0, 0.0)}},
                4: {"Core": {"rot": (-0.28, 0.25, 0.15)}, "Tendrils": {"rot": (0.35, -0.2, 0.0)}},
                12: {"Core": {"rot": (0.0, 0.0, 0.0)}},
            },
        )
        record_clip(
            "death",
            {
                1: {"Core": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)}},
                10: {"Core": {"loc": (0.0, 0.0, -0.35), "rot": (0.45, 0.65, 1.8)}},
                24: {"Core": {"loc": (0.0, 0.0, -1.05), "rot": (1.25, 0.35, 3.6)}},
            },
        )
    else:
        melee_shredder = arch_id == "shredder"
        # Idle: alert breathing + shoulder shift
        record_clip(
            "idle",
            {
                1: {"Pelvis": {"loc": (0.0, 0.0, 0.0)}, "Torso": {"rot": (0.03, 0.0, 0.0)}, "Head": {"rot": (-0.02, 0.0, 0.0)}},
                18: {"Pelvis": {"loc": (0.0, 0.0, -0.02)}, "Torso": {"rot": (0.07, 0.0, 0.04)}, "Arm_L": {"rot": (0.05, 0.0, 0.0)}, "Arm_R": {"rot": (-0.04, 0.0, 0.0)}},
                36: {"Pelvis": {"loc": (0.0, 0.0, 0.0)}, "Torso": {"rot": (0.03, 0.0, 0.0)}, "Head": {"rot": (-0.02, 0.0, 0.0)}},
            },
        )
        # Smooth 5-keyframe Run Cycle with hip/torso counter-twist & foot clearance
        stride = 0.74 if melee_shredder else 0.58
        knee = 0.68 if melee_shredder else 0.48
        record_clip(
            "run",
            {
                1: {
                    "Pelvis": {"loc": (0.0, 0.0, 0.03), "rot": (0.04, 0.0, -0.05)},
                    "Torso": {"rot": (0.18, 0.0, -0.10)},
                    "Head": {"rot": (-0.08, 0.0, 0.10)},
                    "Leg_L": {"rot": (stride, 0.0, 0.0)},
                    "Shin_L": {"rot": (-knee * 0.25, 0.0, 0.0)},
                    "Leg_R": {"rot": (-stride, 0.0, 0.0)},
                    "Shin_R": {"rot": (-knee, 0.0, 0.0)},
                    "Arm_L": {"rot": (-0.36, 0.0, 0.0)},
                    "Arm_R": {"rot": (0.38, 0.0, 0.0)},
                },
                6: {
                    "Pelvis": {"loc": (0.0, 0.0, -0.05), "rot": (0.02, 0.0, 0.0)},
                    "Torso": {"rot": (0.20, 0.0, 0.0)},
                    "Leg_L": {"rot": (0.10, 0.0, 0.0)},
                    "Shin_L": {"rot": (-knee * 0.35, 0.0, 0.0)},
                    "Leg_R": {"rot": (0.20, 0.0, 0.0)},
                    "Shin_R": {"rot": (-knee * 1.15, 0.0, 0.0)},
                },
                11: {
                    "Pelvis": {"loc": (0.0, 0.0, 0.03), "rot": (0.04, 0.0, 0.05)},
                    "Torso": {"rot": (0.18, 0.0, 0.10)},
                    "Head": {"rot": (-0.08, 0.0, -0.10)},
                    "Leg_L": {"rot": (-stride, 0.0, 0.0)},
                    "Shin_L": {"rot": (-knee, 0.0, 0.0)},
                    "Leg_R": {"rot": (stride, 0.0, 0.0)},
                    "Shin_R": {"rot": (-knee * 0.25, 0.0, 0.0)},
                    "Arm_L": {"rot": (0.38, 0.0, 0.0)},
                    "Arm_R": {"rot": (-0.36, 0.0, 0.0)},
                },
                16: {
                    "Pelvis": {"loc": (0.0, 0.0, -0.05), "rot": (0.02, 0.0, 0.0)},
                    "Torso": {"rot": (0.20, 0.0, 0.0)},
                    "Leg_L": {"rot": (0.20, 0.0, 0.0)},
                    "Shin_L": {"rot": (-knee * 1.15, 0.0, 0.0)},
                    "Leg_R": {"rot": (0.10, 0.0, 0.0)},
                    "Shin_R": {"rot": (-knee * 0.35, 0.0, 0.0)},
                },
                21: {
                    "Pelvis": {"loc": (0.0, 0.0, 0.03), "rot": (0.04, 0.0, -0.05)},
                    "Torso": {"rot": (0.18, 0.0, -0.10)},
                    "Head": {"rot": (-0.08, 0.0, 0.10)},
                    "Leg_L": {"rot": (stride, 0.0, 0.0)},
                    "Shin_L": {"rot": (-knee * 0.25, 0.0, 0.0)},
                    "Leg_R": {"rot": (-stride, 0.0, 0.0)},
                    "Shin_R": {"rot": (-knee, 0.0, 0.0)},
                    "Arm_L": {"rot": (-0.36, 0.0, 0.0)},
                    "Arm_R": {"rot": (0.38, 0.0, 0.0)},
                },
            },
        )
        # Attack
        if melee_shredder:
            record_clip(
                "attack",
                {
                    1: {"Torso": {"rot": (0.0, 0.0, 0.0)}},
                    5: {"Torso": {"rot": (0.28, 0.0, 0.22)}, "Arm_L": {"rot": (1.05, 0.0, -0.22)}, "Arm_R": {"rot": (1.15, 0.0, 0.22)}},
                    14: {"Torso": {"rot": (0.0, 0.0, 0.0)}, "Arm_L": {"rot": (0.0, 0.0, 0.0)}, "Arm_R": {"rot": (0.0, 0.0, 0.0)}},
                },
            )
        else:
            record_clip(
                "attack",
                {
                    1: {"Torso": {"rot": (0.0, 0.0, 0.0)}, "Arm_R": {"rot": (0.0, 0.0, 0.0)}},
                    4: {"Torso": {"rot": (-0.12, 0.0, 0.06)}, "Arm_R": {"rot": (0.32, 0.0, 0.0)}, "Arm_L": {"rot": (0.18, 0.0, 0.0)}},
                    14: {"Torso": {"rot": (0.0, 0.0, 0.0)}, "Arm_R": {"rot": (0.0, 0.0, 0.0)}, "Arm_L": {"rot": (0.0, 0.0, 0.0)}},
                },
            )
        # Hit stagger
        record_clip(
            "hit",
            {
                1: {"Torso": {"rot": (0.0, 0.0, 0.0)}, "Head": {"rot": (0.0, 0.0, 0.0)}},
                4: {"Torso": {"rot": (-0.28, 0.14, 0.12)}, "Head": {"rot": (-0.25, 0.0, 0.15)}, "Arm_L": {"rot": (0.2, 0.25, 0.0)}},
                12: {"Torso": {"rot": (0.0, 0.0, 0.0)}, "Head": {"rot": (0.0, 0.0, 0.0)}, "Arm_L": {"rot": (0.0, 0.0, 0.0)}},
            },
        )
        # Death collapse
        record_clip(
            "death",
            {
                1: {"Pelvis": {"loc": (0.0, 0.0, 0.0), "rot": (0.0, 0.0, 0.0)}, "Torso": {"rot": (0.0, 0.0, 0.0)}},
                8: {"Pelvis": {"loc": (0.0, 0.05, -0.28), "rot": (-0.55, 0.08, 0.0)}, "Leg_L": {"rot": (0.35, 0.0, 0.0)}, "Shin_L": {"rot": (-0.45, 0.0, 0.0)}},
                20: {"Pelvis": {"loc": (0.0, 0.12, -0.82), "rot": (-1.45, 0.15, 0.12)}, "Torso": {"rot": (-0.25, 0.0, 0.10)}, "Arm_L": {"rot": (0.5, 0.4, 0.0)}, "Arm_R": {"rot": (0.4, -0.4, 0.0)}},
            },
        )

    bpy.ops.object.mode_set(mode="OBJECT")


def create_textured_material(arch_id: str, attach_textures: bool) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=f"Mat_{arch_id}")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = MAT_FALLBACK_COLORS[arch_id]
        bsdf.inputs["Roughness"].default_value = 0.48
        bsdf.inputs["Metallic"].default_value = 0.55

    if not attach_textures or not bsdf:
        return mat

    tex_dir = os.path.join(TEXTURE_ROOT, arch_id)
    albedo_path = os.path.join(tex_dir, "albedo.png")
    normal_path = os.path.join(tex_dir, "normal.png")
    emissive_path = os.path.join(tex_dir, "emissive.png")

    if os.path.exists(albedo_path):
        img = bpy.data.images.load(albedo_path, check_existing=True)
        img.colorspace_settings.name = "sRGB"
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])

    if os.path.exists(normal_path):
        img = bpy.data.images.load(normal_path, check_existing=True)
        img.colorspace_settings.name = "Non-Color"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(tex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if os.path.exists(emissive_path):
        img = bpy.data.images.load(emissive_path, check_existing=True)
        img.colorspace_settings.name = "sRGB"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.6

    return mat


def strip_image_nodes_for_compact_glb(mat: bpy.types.Material, arch_id: str):
    if not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    for n in list(nt.nodes):
        if n != bsdf and n.type != "OUTPUT_MATERIAL":
            nt.nodes.remove(n)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = MAT_FALLBACK_COLORS[arch_id]
        bsdf.inputs["Emission Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 0.0
        bsdf.inputs["Roughness"].default_value = 0.45
        bsdf.inputs["Metallic"].default_value = 0.6


def render_preview_lineup(roots: list[tuple[str, bpy.types.Object]]):
    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    spacing = 1.45
    start_x = -spacing * (len(roots) - 1) * 0.5
    for idx, (_aid, root) in enumerate(roots):
        root.location = (start_x + idx * spacing, 0.0, 0.0)

    # Studio lights + front-3/4 camera looking toward +Y (since characters face -Y)
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 35
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = (0.0, -11.6, 1.85)
    direction = Vector((0.0, 0.0, 1.15)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    key_data = bpy.data.lights.new("PreviewKey", type="SUN")
    key_data.energy = 3.2
    key_obj = bpy.data.objects.new("PreviewKey", key_data)
    bpy.context.collection.objects.link(key_obj)
    key_obj.rotation_euler = Euler((0.75, 0.25, 0.55), "XYZ")

    fill_data = bpy.data.lights.new("PreviewFill", type="AREA")
    fill_data.energy = 120.0
    fill_data.size = 6.0
    fill_obj = bpy.data.objects.new("PreviewFill", fill_data)
    bpy.context.collection.objects.link(fill_obj)
    fill_obj.location = (-2.0, -5.0, 2.2)
    fill_obj.rotation_euler = (Vector((0, 0, 1)) - fill_obj.location).to_track_quat("-Z", "Y").to_euler()

    scene = bpy.context.scene
    scene.camera = cam_obj
    if not scene.world:
        scene.world = bpy.data.worlds.new("PreviewWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.035, 0.045, 0.065, 1.0)
        bg.inputs[1].default_value = 1.0

    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "BLENDER_WORKBENCH"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            pass
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 680
    scene.render.filepath = PREVIEW_PNG
    bpy.ops.render.render(write_still=True)

    # Clean temporary preview lights/camera and reset character origins to (0,0,0)
    for tmp in (cam_obj, key_obj, fill_obj):
        bpy.data.objects.remove(tmp, do_unlink=True)
    for _aid, root in roots:
        root.location = (0.0, 0.0, 0.0)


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


def main():
    clear_scene_cleanly()

    specs = [
        ("trooper", build_trooper_parts),
        ("shredder", build_shredder_parts),
        ("bastion", build_bastion_parts),
        ("wraith", build_wraith_parts),
        ("gladiator_red", build_gladiator_parts),
        ("gladiator_blue", build_gladiator_parts),
        ("gladiator_gold", build_gladiator_parts),
    ]

    roots: list[tuple[str, bpy.types.Object]] = []
    mats: list[tuple[str, bpy.types.Material]] = []

    for arch_id, builder_fn in specs:
        pb, bone_defs = builder_fn()
        bone_names = [b[0] for b in bone_defs]

        root = bpy.data.objects.new(f"enemy_{arch_id}", None)
        bpy.context.collection.objects.link(root)

        arm_obj = create_armature(arch_id, bone_defs)
        arm_obj.parent = root

        mat = create_textured_material(arch_id, attach_textures=True)
        mats.append((arch_id, mat))

        mesh_obj = build_unified_mesh_and_weights(arch_id, pb, bone_names, mat)
        mesh_obj.parent = arm_obj
        mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj
        mod.use_vertex_groups = True

        add_pose_animations(arm_obj, arch_id, is_wraith=(arch_id == "wraith"))

        tri_count = sum(max(1, len(p.vertices) - 2) for p in mesh_obj.data.polygons)
        print(f"[Ferroclash] Built {arch_id}: {len(mesh_obj.data.vertices)} verts, {tri_count} tris, {len(arm_obj.animation_data.nla_tracks)} NLA tracks")
        roots.append((arch_id, root))

    render_preview_lineup(roots)

    for arch_id, mat in mats:
        strip_image_nodes_for_compact_glb(mat, arch_id)

    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)

    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        export_yup=True,
        export_skins=True,
        export_animations=True,
        export_nla_strips=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        use_selection=False,
    )
    print(f"[Ferroclash] Exported {OUT_GLB} ({os.path.getsize(OUT_GLB)} bytes)")


if __name__ == "__main__":
    main()

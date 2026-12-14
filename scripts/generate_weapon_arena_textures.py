"""
Ferroclash — Repeatable 1024x1024 PBR + Depth/POM Texture Generator for:
  1. Weapons & Operator Hands 6-Zone Trim Atlas:
       public/textures/weapons/{albedo,normal,orm,depth,emissive}.png
  2. Seamless Tileable Arena Environment PBR Suite:
       public/textures/arena/{steel,floor,trim,grate,hazard,conduit,red,blue}/*.png
"""

from __future__ import annotations

import os
import numpy as np
from PIL import Image, ImageDraw

SIZE = 1024
REPO_ROOT = r"c:\Users\vmace_9wjh0oz\OneDrive\Antigravity Projects\Ferroclash"


def tileable_noise(seed: int, base_grid: int = 8, octaves: int = 5) -> np.ndarray:
    """Periodic value noise that wraps seamlessly at 0..SIZE borders."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((SIZE, SIZE), dtype=np.float32)
    amp = 0.55
    total = 0.0
    for o in range(octaves):
        g = base_grid * (2 ** o)
        grid = rng.random((g, g), dtype=np.float32)
        ys = (np.arange(SIZE, dtype=np.float32) / SIZE) * g
        xs = (np.arange(SIZE, dtype=np.float32) / SIZE) * g
        yi = np.floor(ys).astype(np.int32) % g
        xi = np.floor(xs).astype(np.int32) % g
        yf = (ys - np.floor(ys)).astype(np.float32)
        xf = (xs - np.floor(xs)).astype(np.float32)
        yf = yf * yf * (3.0 - 2.0 * yf)
        xf = xf * xf * (3.0 - 2.0 * xf)
        y1 = (yi + 1) % g
        x1 = (xi + 1) % g
        c00 = grid[np.ix_(yi, xi)]
        c10 = grid[np.ix_(yi, x1)]
        c01 = grid[np.ix_(y1, xi)]
        c11 = grid[np.ix_(y1, x1)]
        v = (
            c00 * (1.0 - xf[None, :]) * (1.0 - yf[:, None])
            + c10 * xf[None, :] * (1.0 - yf[:, None])
            + c01 * (1.0 - xf[None, :]) * yf[:, None]
            + c11 * xf[None, :] * yf[:, None]
        )
        acc += v * amp
        total += amp
        amp *= 0.5
    return np.clip(acc / total, 0.0, 1.0)


def height_to_normal(height: np.ndarray, strength: float = 5.5, periodic: bool = True) -> np.ndarray:
    """OpenGL (+Y up) tangent-space normal map via Scharr gradient."""
    h = height.astype(np.float32)
    if periodic:
        xm = np.roll(h, 1, axis=1)
        xp = np.roll(h, -1, axis=1)
        ym = np.roll(h, 1, axis=0)
        yp = np.roll(h, -1, axis=0)
        xmy = np.roll(xm, 1, axis=0)
        xpy = np.roll(xp, 1, axis=0)
        xmy2 = np.roll(xm, -1, axis=0)
        xpy2 = np.roll(xp, -1, axis=0)
    else:
        hp = np.pad(h, 1, mode="edge")
        xm, xp = hp[1:-1, :-2], hp[1:-1, 2:]
        ym, yp = hp[:-2, 1:-1], hp[2:, 1:-1]
        xmy, xpy = hp[:-2, :-2], hp[:-2, 2:]
        xmy2, xpy2 = hp[2:, :-2], hp[2:, 2:]

    gx = ((xpy + 2.0 * xp + xpy2) - (xmy + 2.0 * xm + xmy2)) * (strength / 8.0)
    gy = ((xmy2 + 2.0 * yp + xpy2) - (xmy + 2.0 * ym + xpy)) * (strength / 8.0)

    # OpenGL +Y points up (row index decreases) -> invert gy sign
    nx = -gx
    ny = gy
    nz = np.ones_like(nx)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    rgb = np.stack(
        [(nx * inv_len) * 0.5 + 0.5, (ny * inv_len) * 0.5 + 0.5, (nz * inv_len) * 0.5 + 0.5],
        axis=-1,
    )
    return np.clip(rgb * 255.0 + 0.5, 0, 255).astype(np.uint8)


def save_pack(
    out_dir: str,
    albedo: np.ndarray,
    height: np.ndarray,
    ao: np.ndarray,
    rough: np.ndarray,
    metal: np.ndarray,
    emissive: np.ndarray | None = None,
    normal_strength: float = 5.5,
    periodic: bool = True,
):
    os.makedirs(out_dir, exist_ok=True)
    Image.fromarray(np.clip(albedo * 255.0 + 0.5, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(out_dir, "albedo.png"), optimize=True
    )
    Image.fromarray(height_to_normal(height, normal_strength, periodic=periodic), "RGB").save(
        os.path.join(out_dir, "normal.png"), optimize=True
    )
    orm = np.stack([ao, rough, metal], axis=-1)
    Image.fromarray(np.clip(orm * 255.0 + 0.5, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(out_dir, "orm.png"), optimize=True
    )
    depth_u8 = np.clip(height * 255.0 + 0.5, 0, 255).astype(np.uint8)
    Image.fromarray(depth_u8, "L").save(os.path.join(out_dir, "depth.png"), optimize=True)
    if emissive is not None:
        Image.fromarray(np.clip(emissive * 255.0 + 0.5, 0, 255).astype(np.uint8), "RGB").save(
            os.path.join(out_dir, "emissive.png"), optimize=True
        )


# ==============================================================================
# 1. WEAPONS & OPERATOR HANDS 6-ZONE 1024x1024 TRIM ATLAS
# ==============================================================================


def generate_weapons_atlas():
    out_dir = os.path.join(REPO_ROOT, "public", "textures", "weapons")
    n_fine = tileable_noise(701, base_grid=16, octaves=5)
    n_grime = tileable_noise(702, base_grid=8, octaves=4)
    n_streak = np.roll(tileable_noise(703, base_grid=32, octaves=3), 0, axis=0)
    brushed = 0.65 * tileable_noise(704, base_grid=16, octaves=3) + 0.35 * n_streak

    y_idx, x_idx = np.mgrid[0:SIZE, 0:SIZE]

    albedo = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    height = np.full((SIZE, SIZE), 0.50, dtype=np.float32)
    ao = np.ones((SIZE, SIZE), dtype=np.float32)
    rough = np.full((SIZE, SIZE), 0.45, dtype=np.float32)
    metal = np.full((SIZE, SIZE), 0.78, dtype=np.float32)
    emissive = np.zeros((SIZE, SIZE, 3), dtype=np.float32)

    # Zone A (x: 0..512, y: 0..512): Brushed Gunmetal Steel & Riveted Receiver Plates
    za = (x_idx < 512) & (y_idx < 512)
    base_steel = np.array([0.33, 0.36, 0.41], dtype=np.float32)
    col_a = base_steel[None, None, :] * (0.85 + 0.25 * brushed[:, :, None])
    seam_a = ((x_idx % 128 < 4) | (y_idx % 128 < 4)) & za
    # Rivets at corners of 128px panels
    rx = np.minimum(np.abs((x_idx % 128) - 14), np.abs((x_idx % 128) - 114))
    ry = np.minimum(np.abs((y_idx % 128) - 14), np.abs((y_idx % 128) - 114))
    rivet_d = np.sqrt(rx * rx + ry * ry)
    rivet_a = (rivet_d < 5.5) & za
    edge_wear_a = (((x_idx % 128 >= 4) & (x_idx % 128 <= 9)) | ((y_idx % 128 >= 4) & (y_idx % 128 <= 9))) & (n_fine > 0.52) & za

    albedo[za] = col_a[za] * (1.0 - 0.18 * n_grime[za, None])
    height[za] = 0.54 + 0.05 * brushed[za]
    rough[za] = 0.34 + 0.22 * n_grime[za]
    metal[za] = 0.88
    height[seam_a] = 0.14
    ao[seam_a] = 0.32
    albedo[seam_a] *= 0.42
    height[rivet_a] = 0.86
    albedo[rivet_a] = np.array([0.62, 0.66, 0.72])
    rough[rivet_a] = 0.24
    albedo[edge_wear_a] = np.array([0.64, 0.68, 0.74])
    rough[edge_wear_a] = 0.22

    # Zone B (x: 512..1024, y: 0..256): Battle-Worn Yellow/Black Hazard Striping
    zb = (x_idx >= 512) & (y_idx < 256)
    diag = ((x_idx + y_idx) // 32) % 2 == 0
    chip_b = n_fine > 0.74
    col_b = np.where(
        diag[:, :, None],
        np.array([0.90, 0.64, 0.08], dtype=np.float32)[None, None, :],
        np.array([0.09, 0.10, 0.12], dtype=np.float32)[None, None, :],
    )
    col_b = np.where((chip_b & zb)[:, :, None], np.array([0.55, 0.58, 0.63], dtype=np.float32)[None, None, :], col_b)
    seam_b = ((x_idx % 256 < 4) | (y_idx % 128 < 4)) & zb
    albedo[zb] = col_b[zb] * (0.86 + 0.18 * (1.0 - n_grime[zb, None]))
    height[zb] = np.where(chip_b[zb], 0.40, 0.56)
    rough[zb] = np.where(chip_b[zb], 0.26, 0.54 + 0.2 * n_grime[zb])
    metal[zb] = np.where(chip_b[zb], 0.88, 0.15)
    height[seam_b] = 0.14
    ao[seam_b] = 0.34
    albedo[seam_b] *= 0.38

    # Zone C (x: 512..1024, y: 256..512): Knurled Dark Cast-Iron & Vented Barrel Shroud
    zc = (x_idx >= 512) & (y_idx >= 256) & (y_idx < 512)
    knurl = (np.abs(((x_idx + y_idx) % 16) - 8) < 3) | (np.abs(((x_idx - y_idx) % 16) - 8) < 3)
    slot_c = ((x_idx % 64 > 14) & (x_idx % 64 < 50)) & ((y_idx % 32 > 9) & (y_idx % 32 < 23)) & (x_idx > 768)
    albedo[zc] = np.array([0.14, 0.15, 0.18])[None, None, :] * (0.88 + 0.22 * n_fine[zc, None])
    height[zc] = np.where(knurl[zc], 0.64, 0.36)
    rough[zc] = 0.50 + 0.18 * n_grime[zc]
    metal[zc] = 0.85
    height[slot_c] = 0.08
    ao[slot_c] = 0.25
    albedo[slot_c] *= 0.28

    # Zone D (x: 0..512, y: 512..768): Left = Brass/Copper Coils, Right = Wrist HUD / Gauge
    zd_left = (x_idx < 256) & (y_idx >= 512) & (y_idx < 768)
    coil_rib = 0.5 + 0.5 * np.sin(x_idx * 0.28)
    brass = np.array([0.68, 0.48, 0.22], dtype=np.float32) * (0.78 + 0.28 * coil_rib[:, :, None])
    albedo[zd_left] = brass[zd_left] * (0.88 + 0.18 * (1.0 - n_grime[zd_left, None]))
    height[zd_left] = 0.36 + 0.34 * coil_rib[zd_left]
    rough[zd_left] = 0.28 + 0.18 * n_grime[zd_left]
    metal[zd_left] = 0.92

    zd_right = (x_idx >= 256) & (x_idx < 512) & (y_idx >= 512) & (y_idx < 768)
    albedo[zd_right] = np.array([0.06, 0.09, 0.13])
    height[zd_right] = 0.42
    rough[zd_right] = 0.20
    metal[zd_right] = 0.25
    # Illuminated wrist HUD bars + circular pressure dial
    cx, cy = 384.0, 640.0
    dist_c = np.sqrt((x_idx - cx) ** 2 + (y_idx - cy) ** 2)
    hud_ring = (dist_c > 56) & (dist_c < 72) & zd_right
    hud_bars = zd_right & (x_idx % 24 < 12) & (y_idx > 540) & (y_idx < 570)
    hud_bar_bot = zd_right & (y_idx > 708) & (y_idx < 732) & (x_idx > 286) & (x_idx < 482)
    em_cyan = np.array([0.08, 0.92, 1.0], dtype=np.float32)
    em_amb = np.array([1.0, 0.62, 0.10], dtype=np.float32)
    for msk, col in ((hud_ring, em_cyan), (hud_bars, em_cyan), (hud_bar_bot, em_amb)):
        albedo[msk] = col * 0.95
        emissive[msk] = col
        height[msk] = 0.65
        metal[msk] = 0.10

    # Zone E (x: 512..1024, y: 512..768): Operator Armored Gauntlet Plates (Slate/Olive Hex Carbon + Rivets)
    ze = (x_idx >= 512) & (y_idx >= 512) & (y_idx < 768)
    hex_pat = np.sin(x_idx * 0.42) * np.cos(y_idx * 0.42)
    col_e = np.array([0.22, 0.26, 0.28], dtype=np.float32)[None, None, :] * (0.90 + 0.16 * hex_pat[:, :, None])
    seam_e = ((x_idx % 128 < 5) | (y_idx % 128 < 5)) & ze
    albedo[ze] = col_e[ze] * (1.0 - 0.15 * n_grime[ze, None])
    height[ze] = 0.56 + 0.08 * hex_pat[ze]
    rough[ze] = 0.36 + 0.18 * n_grime[ze]
    metal[ze] = 0.80
    height[seam_e] = 0.16
    ao[seam_e] = 0.34
    albedo[seam_e] *= 0.42

    # Zone F (x: 0..1024, y: 768..1024): Ribbed Ballistic Tactical Glove + Red Valve Metal
    zf_glove = (x_idx < 720) & (y_idx >= 768)
    rib_f = 0.5 + 0.5 * np.sin(y_idx * 0.36)
    weave_f = np.sin(x_idx * 0.55) * np.sin(y_idx * 0.55)
    albedo[zf_glove] = np.array([0.13, 0.14, 0.16])[None, None, :] * (0.82 + 0.24 * rib_f[:, :, None] + 0.08 * weave_f[:, :, None])[zf_glove]
    height[zf_glove] = 0.32 + 0.28 * rib_f[zf_glove] + 0.05 * weave_f[zf_glove]
    rough[zf_glove] = 0.72 + 0.12 * n_grime[zf_glove]
    metal[zf_glove] = 0.08

    zf_red = (x_idx >= 720) & (y_idx >= 768)
    albedo[zf_red] = np.array([0.70, 0.14, 0.12])[None, None, :] * (0.85 + 0.2 * n_fine[zf_red, None])
    height[zf_red] = 0.58 + 0.06 * n_fine[zf_red]
    rough[zf_red] = 0.34 + 0.2 * n_grime[zf_red]
    metal[zf_red] = 0.65

    # Clean 8px safety gutters separating all 6 zones & sub-zones
    gutters_h = [256, 512, 768]
    g_mask = np.zeros((SIZE, SIZE), dtype=bool)
    for gy in gutters_h:
        if gy == 256:
            g_mask[gy - 4 : gy + 4, 512:] = True
        else:
            g_mask[gy - 4 : gy + 4, :] = True
    g_mask[:768, 508:516] = True
    g_mask[512:768, 252:260] = True
    g_mask[768:, 716:724] = True
    albedo[g_mask] = np.array([0.08, 0.09, 0.10])
    height[g_mask] = 0.12
    ao[g_mask] = 0.35

    save_pack(out_dir, albedo, height, ao, rough, metal, emissive, normal_strength=6.0, periodic=False)
    print(f"[Textures] Generated 6-zone Weapons & Operator Hands PBR+POM pack in {out_dir}")


# ==============================================================================
# 2. SEAMLESS TILEABLE 1024x1024 ARENA ENVIRONMENT PBR SUITE
# ==============================================================================


def generate_arena_textures():
    y_idx, x_idx = np.mgrid[0:SIZE, 0:SIZE]
    n_coarse = tileable_noise(801, base_grid=6, octaves=4)
    n_med = tileable_noise(802, base_grid=16, octaves=4)
    n_fine = tileable_noise(803, base_grid=48, octaves=3)

    # 1. STEEL (Riveted Rusted Industrial Steel Wall Plates)
    def build_steel(tint_rgb=(0.30, 0.34, 0.40), stripe_col=None):
        h = np.full((SIZE, SIZE), 0.56, dtype=np.float32) + 0.06 * (n_fine - 0.5)
        albedo = np.ones((SIZE, SIZE, 3), dtype=np.float32) * np.array(tint_rgb, dtype=np.float32)[None, None, :]
        albedo *= 0.85 + 0.28 * n_med[:, :, None] + 0.10 * n_fine[:, :, None]
        ao = np.full((SIZE, SIZE), 0.94, dtype=np.float32)
        rough = np.full((SIZE, SIZE), 0.46, dtype=np.float32) + 0.24 * n_coarse
        metal = np.full((SIZE, SIZE), 0.84, dtype=np.float32) - 0.35 * (n_coarse > 0.68)

        # Panel grid seams (4x2 panels per 1024 tile -> wraps cleanly!)
        px = x_idx % 256
        py = y_idx % 512
        seam = (px < 6) | (px > 250) | (py < 6) | (py > 506)
        bevel_hi = ((px >= 6) & (px < 12)) | ((px <= 250) & (px > 244)) | ((py >= 6) & (py < 12)) | ((py <= 506) & (py > 500))
        h[bevel_hi] += 0.08
        albedo[bevel_hi] *= 1.18
        h[seam] = 0.10
        ao[seam] = 0.28
        albedo[seam] *= 0.32
        rough[seam] = 0.85
        metal[seam] = 0.35

        # Rust blotches
        rust = n_coarse > 0.64
        albedo[rust] = albedo[rust] * 0.45 + np.array([0.42, 0.21, 0.10]) * 0.55
        rough[rust] = 0.82

        # Corner rivets
        rx = np.minimum(np.abs(px - 22), np.abs(px - 234))
        ry = np.minimum(np.abs(py - 22), np.abs(py - 490))
        rivet = np.sqrt(rx * rx + ry * ry) < 7.0
        h[rivet] = 0.88
        albedo[rivet] = np.array([0.62, 0.66, 0.72])
        rough[rivet] = 0.25
        metal[rivet] = 0.94

        if stripe_col is not None:
            band = (y_idx >= 360) & (y_idx <= 664)
            chip = n_med > 0.70
            sc = np.array(stripe_col, dtype=np.float32)
            albedo[band & (~chip)] = albedo[band & (~chip)] * 0.3 + sc * 0.7
            rough[band & (~chip)] = 0.54
            metal[band & (~chip)] = 0.18
            h[band & (~chip)] += 0.03

        return albedo, h, ao, rough, metal

    al, h, ao, r, m = build_steel()
    save_pack(os.path.join(REPO_ROOT, "public", "textures", "arena", "steel"), al, h, ao, r, m, normal_strength=6.5, periodic=True)

    # RED & BLUE TEAM WALLS (share steel normal/orm/depth in runtime, only need albedo.png!)
    for name, col in (("red", (0.82, 0.16, 0.14)), ("blue", (0.14, 0.38, 0.88))):
        al_t, _, _, _, _ = build_steel(stripe_col=col)
        d = os.path.join(REPO_ROOT, "public", "textures", "arena", name)
        os.makedirs(d, exist_ok=True)
        Image.fromarray(np.clip(al_t * 255.0 + 0.5, 0, 255).astype(np.uint8), "RGB").save(
            os.path.join(d, "albedo.png"), optimize=True
        )

    # 2. FLOOR (Chipped Reinforced Brutalist Concrete Slabs + Expansion Joints)
    px_f = x_idx % 512
    py_f = y_idx % 512
    h_fl = np.full((SIZE, SIZE), 0.55, dtype=np.float32) + 0.10 * (n_med - 0.5) + 0.06 * (n_fine - 0.5)
    al_fl = np.array([0.40, 0.43, 0.48], dtype=np.float32)[None, None, :] * (0.84 + 0.26 * n_med[:, :, None] + 0.10 * n_fine[:, :, None])
    ao_fl = np.full((SIZE, SIZE), 0.92, dtype=np.float32) - 0.18 * (n_coarse > 0.65)
    r_fl = np.full((SIZE, SIZE), 0.72, dtype=np.float32) + 0.18 * n_coarse
    m_fl = np.full((SIZE, SIZE), 0.16, dtype=np.float32)
    seam_f = (px_f < 7) | (px_f > 505) | (py_f < 7) | (py_f > 505)
    inset_f = ((np.abs(px_f - 256) > 205) | (np.abs(py_f - 256) > 205)) & (~seam_f)
    h_fl[inset_f] += 0.07
    al_fl[inset_f] *= 1.10
    h_fl[seam_f] = 0.08
    ao_fl[seam_f] = 0.25
    al_fl[seam_f] *= 0.30
    save_pack(os.path.join(REPO_ROOT, "public", "textures", "arena", "floor"), al_fl, h_fl, ao_fl, r_fl, m_fl, normal_strength=6.0, periodic=True)

    # 3. TRIM (Industrial Gothic Buttress Arches + Bronze Banding)
    px_t = x_idx % 256
    h_tr = np.full((SIZE, SIZE), 0.68, dtype=np.float32) + 0.05 * (n_fine - 0.5)
    al_tr = np.array([0.30, 0.34, 0.40], dtype=np.float32)[None, None, :] * (0.88 + 0.22 * n_med[:, :, None])
    ao_tr = np.full((SIZE, SIZE), 0.94, dtype=np.float32)
    r_tr = np.full((SIZE, SIZE), 0.48, dtype=np.float32) + 0.18 * n_coarse
    m_tr = np.full((SIZE, SIZE), 0.62, dtype=np.float32)

    # Recessed gothic arched windows
    ax = px_t - 128.0
    in_arch = ((y_idx > 260) & (y_idx < 860) & (np.abs(ax) < 86)) | (
        (y_idx <= 260) & ((ax * ax + (y_idx - 260) ** 2) < 86 * 86)
    )
    h_tr[in_arch] = 0.14 + 0.04 * n_fine[in_arch]
    ao_tr[in_arch] = 0.36
    al_tr[in_arch] *= 0.38
    # Top/bottom bronze cornice trim
    cornice = (y_idx < 72) | (y_idx > 952)
    h_tr[cornice] = 0.86
    al_tr[cornice] = np.array([0.74, 0.46, 0.14])
    r_tr[cornice] = 0.32
    m_tr[cornice] = 0.88
    save_pack(os.path.join(REPO_ROOT, "public", "textures", "arena", "trim"), al_tr, h_tr, ao_tr, r_tr, m_tr, normal_strength=7.0, periodic=True)

    # 4. GRATE (Deep Oxidized Iron Catwalk Grating)
    gx_mod = x_idx % 64
    gy_mod = y_idx % 64
    bar = (gx_mod < 16) | (gy_mod < 16)
    sub_bar = (x_idx % 32 < 6) | (y_idx % 32 < 6)
    h_gr = np.where(bar, 0.82, np.where(sub_bar, 0.42, 0.05)).astype(np.float32) + 0.04 * (n_fine - 0.5)
    h_gr = np.clip(h_gr, 0.0, 1.0)
    al_gr = np.where(
        bar[:, :, None],
        np.array([0.46, 0.36, 0.29])[None, None, :],
        np.where(sub_bar[:, :, None], np.array([0.24, 0.20, 0.18])[None, None, :], np.array([0.05, 0.05, 0.06])[None, None, :]),
    ) * (0.86 + 0.26 * n_med[:, :, None])
    ao_gr = np.where(bar, 0.95, np.where(sub_bar, 0.55, 0.18)).astype(np.float32)
    r_gr = np.where(bar, 0.42, 0.78).astype(np.float32)
    m_gr = np.where(bar | sub_bar, 0.82, 0.20).astype(np.float32)
    save_pack(os.path.join(REPO_ROOT, "public", "textures", "arena", "grate"), al_gr, h_gr, ao_gr, r_gr, m_gr, normal_strength=7.5, periodic=True)

    # 5. HAZARD (Diagonal Yellow/Black Warning Stripe Decking)
    diag = ((x_idx + y_idx) // 128) % 2 == 0
    chip_h = n_med > 0.74
    al_hz = np.where(
        diag[:, :, None],
        np.array([0.92, 0.68, 0.08])[None, None, :],
        np.array([0.09, 0.10, 0.13])[None, None, :],
    )
    al_hz = np.where(chip_h[:, :, None], np.array([0.52, 0.56, 0.62])[None, None, :], al_hz) * (0.88 + 0.18 * (1.0 - n_coarse[:, :, None]))
    h_hz = np.where(chip_h, 0.38, 0.56).astype(np.float32) + 0.04 * (n_fine - 0.5)
    seam_hz = (x_idx % 512 < 6) | (y_idx % 512 < 6)
    h_hz[seam_hz] = 0.12
    ao_hz = np.where(seam_hz, 0.30, 0.92).astype(np.float32)
    r_hz = np.where(chip_h, 0.26, 0.56 + 0.2 * n_coarse).astype(np.float32)
    m_hz = np.where(chip_h, 0.88, 0.16).astype(np.float32)
    save_pack(os.path.join(REPO_ROOT, "public", "textures", "arena", "hazard"), al_hz, h_hz, ao_hz, r_hz, m_hz, normal_strength=5.5, periodic=True)

    # 6. CONDUIT (Armored Housing + Recessed Glowing Plasma Channels & Emissive)
    h_cn = np.full((SIZE, SIZE), 0.62, dtype=np.float32) + 0.05 * (n_fine - 0.5)
    al_cn = np.array([0.20, 0.24, 0.30], dtype=np.float32)[None, None, :] * (0.88 + 0.22 * n_med[:, :, None])
    ao_cn = np.full((SIZE, SIZE), 0.92, dtype=np.float32)
    r_cn = np.full((SIZE, SIZE), 0.44, dtype=np.float32)
    m_cn = np.full((SIZE, SIZE), 0.82, dtype=np.float32)
    em_cn = np.zeros((SIZE, SIZE, 3), dtype=np.float32)

    center_pipe = np.abs(x_idx - 512) < 92
    side_pipes = (np.abs(x_idx - 210) < 42) | (np.abs(x_idx - 814) < 42)
    clamp = ((y_idx % 256) < 28) | ((y_idx % 256) > 228)

    h_cn[center_pipe & (~clamp)] = 0.34 + 0.18 * np.cos((x_idx[center_pipe & (~clamp)] - 512) / 92.0 * 1.57)
    al_cn[center_pipe & (~clamp)] = np.array([0.75, 0.96, 1.0])
    em_cn[center_pipe & (~clamp)] = np.array([0.85, 0.98, 1.0])
    r_cn[center_pipe & (~clamp)] = 0.18
    m_cn[center_pipe & (~clamp)] = 0.10

    h_cn[side_pipes & (~clamp)] = 0.38
    al_cn[side_pipes & (~clamp)] = np.array([0.96, 0.60, 0.12])
    em_cn[side_pipes & (~clamp)] = np.array([0.85, 0.45, 0.08])
    r_cn[side_pipes & (~clamp)] = 0.24
    m_cn[side_pipes & (~clamp)] = 0.15

    h_cn[clamp] = 0.84
    al_cn[clamp] = np.array([0.34, 0.38, 0.44])
    m_cn[clamp] = 0.90
    save_pack(os.path.join(REPO_ROOT, "public", "textures", "arena", "conduit"), al_cn, h_cn, ao_cn, r_cn, m_cn, em_cn, normal_strength=6.5, periodic=True)

    print("[Textures] Generated complete seamless 1024x1024 Arena PBR+POM texture suite.")


if __name__ == "__main__":
    generate_weapons_atlas()
    generate_arena_textures()

"""
Ferroclash Gate 1 — Repeatable 1024x1024 PBR + Depth/Parallax Enemy Texture Generator.

Generates 5 pixel-aligned 1024x1024 maps per enemy variant into:
  public/textures/enemies/<archetype>/{albedo,normal,orm,depth,emissive}.png

Atlas Layout (matching docs/enemies/README.md):
  Zone A (x:   0..512,  y:   0..512) -> Primary Weathered Armor Plating
  Zone B (x: 512..1024, y:   0..256) -> Hazard Chevrons / Team Livery & Stencils
  Zone C (x: 512..1024, y: 256..512) -> Under-Suit / Synthetic Muscle / Hydraulic Grilles
  Zone D (x:   0..512,  y: 512..768) -> Emissive Visors, Coils, Gill Vents & Molten Edges
  Zone E (x: 512..1024, y: 512..768) -> Weapon Gunmetal, Fluted Barrels, Brass & Heat Exhaust
  Zone F (x:   0..1024, y: 768..1024)-> Leather Pouches, Joint Flanges, Pressure Gauge & Treads
"""

from __future__ import annotations

import os
import zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont

SIZE = 1024

ARCHETYPES = {
    "trooper": {
        "seed": 101,
        "armor": (0.36, 0.39, 0.42),
        "armor_dark": (0.14, 0.16, 0.19),
        "livery_a": (0.86, 0.62, 0.08),
        "livery_b": (0.10, 0.11, 0.12),
        "livery_mode": "hazard",
        "undersuit": "weave",
        "undersuit_col": (0.14, 0.15, 0.17),
        "visor_col": (1.00, 0.62, 0.08),
        "coil_col": (0.04, 0.90, 1.00),
        "rust_amt": 0.45,
        "stencil": "01",
    },
    "shredder": {
        "seed": 202,
        "armor": (0.26, 0.25, 0.27),
        "armor_dark": (0.10, 0.09, 0.10),
        "livery_a": (0.34, 0.14, 0.10),
        "livery_b": (0.12, 0.09, 0.09),
        "livery_mode": "scorch",
        "undersuit": "muscle",
        "undersuit_col": (0.36, 0.11, 0.10),
        "visor_col": (1.00, 0.28, 0.05),
        "coil_col": (1.00, 0.42, 0.06),
        "rust_amt": 0.72,
        "stencil": "SF",
    },
    "bastion": {
        "seed": 303,
        "armor": (0.28, 0.30, 0.32),
        "armor_dark": (0.11, 0.12, 0.13),
        "livery_a": (0.88, 0.64, 0.06),
        "livery_b": (0.09, 0.09, 0.10),
        "livery_mode": "hazard",
        "undersuit": "bellows",
        "undersuit_col": (0.12, 0.13, 0.14),
        "visor_col": (1.00, 0.68, 0.10),
        "coil_col": (0.16, 0.96, 0.30),
        "rust_amt": 0.58,
        "stencil": "HB",
    },
    "wraith": {
        "seed": 404,
        "armor": (0.21, 0.23, 0.28),
        "armor_dark": (0.08, 0.09, 0.12),
        "livery_a": (0.26, 0.18, 0.46),
        "livery_b": (0.09, 0.10, 0.14),
        "livery_mode": "carbon",
        "undersuit": "louvers",
        "undersuit_col": (0.10, 0.12, 0.16),
        "visor_col": (0.68, 0.24, 1.00),
        "coil_col": (0.04, 0.92, 1.00),
        "rust_amt": 0.25,
        "stencil": "HW",
    },
    "gladiator_red": {
        "seed": 505,
        "armor": (0.33, 0.35, 0.38),
        "armor_dark": (0.12, 0.13, 0.15),
        "livery_a": (0.68, 0.11, 0.10),
        "livery_b": (0.78, 0.58, 0.14),
        "livery_mode": "team_plate",
        "undersuit": "weave",
        "undersuit_col": (0.15, 0.12, 0.12),
        "visor_col": (1.00, 0.14, 0.10),
        "coil_col": (1.00, 0.62, 0.12),
        "rust_amt": 0.40,
        "stencil": "07",
    },
    "gladiator_blue": {
        "seed": 606,
        "armor": (0.35, 0.38, 0.42),
        "armor_dark": (0.12, 0.14, 0.18),
        "livery_a": (0.12, 0.34, 0.78),
        "livery_b": (0.72, 0.76, 0.82),
        "livery_mode": "team_plate",
        "undersuit": "weave",
        "undersuit_col": (0.11, 0.13, 0.18),
        "visor_col": (0.12, 0.88, 1.00),
        "coil_col": (1.00, 0.65, 0.12),
        "rust_amt": 0.34,
        "stencil": "07",
    },
    "gladiator_gold": {
        "seed": 707,
        "armor": (0.34, 0.35, 0.38),
        "armor_dark": (0.13, 0.12, 0.11),
        "livery_a": (0.84, 0.62, 0.12),
        "livery_b": (0.62, 0.12, 0.10),
        "livery_mode": "team_plate",
        "undersuit": "weave",
        "undersuit_col": (0.16, 0.13, 0.10),
        "visor_col": (1.00, 0.82, 0.16),
        "coil_col": (0.14, 0.90, 1.00),
        "rust_amt": 0.36,
        "stencil": "07",
    },
}


def box_blur_2d(arr: np.ndarray, radius: int) -> np.ndarray:
    if radius <= 0:
        return arr
    k = 2 * radius + 1
    p = np.pad(arr, ((radius, radius), (radius, radius)), mode="edge")
    cs = np.cumsum(p, axis=0)
    v = (cs[k - 1 :] - np.vstack([np.zeros((1, p.shape[1]), dtype=arr.dtype), cs[:-k]])) / k
    # Easier and exact slice:
    p0 = np.pad(arr, ((radius + 1, radius), (radius + 1, radius)), mode="edge")
    p0[0, :] = 0
    p0[:, 0] = 0
    sat = p0.cumsum(axis=0).cumsum(axis=1)
    h, w = arr.shape
    return (sat[k : k + h, k : k + w] - sat[:h, k : k + w] - sat[k : k + h, :w] + sat[:h, :w]) / (k * k)


def value_noise_2d(rng: np.random.Generator, h: int, w: int, grid: int) -> np.ndarray:
    coarse = rng.random((grid, grid), dtype=np.float32)
    img = Image.fromarray((coarse * 255.0).astype(np.uint8), mode="L").resize((w, h), Image.Resampling.BICUBIC)
    return np.asarray(img, dtype=np.float32) / 255.0


def fbm_2d(rng: np.random.Generator, h: int, w: int, octaves=(8, 24, 64, 192)) -> np.ndarray:
    acc = np.zeros((h, w), dtype=np.float32)
    weight = 1.0
    w_sum = 0.0
    for g in octaves:
        acc += value_noise_2d(rng, h, w, g) * weight
        w_sum += weight
        weight *= 0.55
    return acc / w_sum


def brushed_noise_2d(rng: np.random.Generator, h: int, w: int) -> np.ndarray:
    row = rng.random((h, max(8, w // 16)), dtype=np.float32)
    img = Image.fromarray((row * 255.0).astype(np.uint8), mode="L").resize((w, h), Image.Resampling.BILINEAR)
    streak = np.asarray(img, dtype=np.float32) / 255.0
    micro = rng.random((h, w), dtype=np.float32)
    return 0.7 * streak + 0.3 * micro


def apply_bevel_groove(h_slice: np.ndarray, pos_list, axis: int, half_w=5, depth=0.45):
    coords = np.arange(h_slice.shape[axis], dtype=np.float32)
    for p in pos_list:
        d = np.abs(coords - p)
        g = np.clip(1.0 - d / half_w, 0.0, 1.0)
        shape = (1, -1) if axis == 1 else (-1, 1)
        h_slice -= (g ** 1.4).reshape(shape) * depth


def stamp_rivet(h_slice: np.ndarray, cx: int, cy: int, rad: float = 5.5, boost: float = 0.36):
    y0, y1 = max(0, int(cy - rad - 2)), min(h_slice.shape[0], int(cy + rad + 3))
    x0, x1 = max(0, int(cx - rad - 2)), min(h_slice.shape[1], int(cx + rad + 3))
    yy, xx = np.mgrid[y0:y1, x0:x1]
    dist = np.hypot(xx - cx, yy - cy)
    dome = np.clip(1.0 - (dist / rad) ** 2, 0.0, 1.0)
    ring = np.clip(1.0 - np.abs(dist - rad) / 1.5, 0.0, 1.0) * 0.14
    h_slice[y0:y1, x0:x1] = np.clip(h_slice[y0:y1, x0:x1] + dome * boost - ring, 0.0, 1.0)


def compute_normal_from_height(height: np.ndarray, strength: float = 6.5) -> np.ndarray:
    p = np.pad(height, ((1, 1), (1, 1)), mode="edge")
    # Scharr 3x3 gradient (clean, isotropic derivatives)
    dx = (
        3.0 * p[0:-2, 2:] + 10.0 * p[1:-1, 2:] + 3.0 * p[2:, 2:]
        - 3.0 * p[0:-2, 0:-2] - 10.0 * p[1:-1, 0:-2] - 3.0 * p[2:, 0:-2]
    ) / 32.0
    dy = (
        3.0 * p[2:, 0:-2] + 10.0 * p[2:, 1:-1] + 3.0 * p[2:, 2:]
        - 3.0 * p[0:-2, 0:-2] - 10.0 * p[0:-2, 1:-1] - 3.0 * p[0:-2, 2:]
    ) / 32.0

    # OpenGL Tangent-space (+X right, +Y up in image UV space -> image y points down so invert dy)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height, dtype=np.float32)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    n = np.stack([(nx * inv_len) * 0.5 + 0.5, (ny * inv_len) * 0.5 + 0.5, (nz * inv_len) * 0.5 + 0.5], axis=-1)
    return np.clip(n, 0.0, 1.0)


def draw_stencil_mask(w: int, h: int, text: str) -> np.ndarray:
    img = Image.new("L", (w, h), 0)
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arialbd.ttf", 74)
    except OSError:
        font = ImageFont.load_default()
    draw.text((w - 135, 36), text, fill=230, font=font)
    # Industrial warning diamond & bars
    draw.rectangle((42, 34, 150, 48), fill=210)
    draw.rectangle((42, 58, 112, 68), fill=190)
    return np.asarray(img, dtype=np.float32) / 255.0


def generate_pack(arch_id: str, cfg: dict, out_root: str) -> None:
    rng = np.random.default_rng(cfg["seed"])

    height = np.full((SIZE, SIZE), 0.52, dtype=np.float32)
    albedo = np.zeros((SIZE, SIZE, 3), dtype=np.float32)
    rough = np.full((SIZE, SIZE), 0.42, dtype=np.float32)
    metal = np.full((SIZE, SIZE), 0.80, dtype=np.float32)
    emissive = np.zeros((SIZE, SIZE, 3), dtype=np.float32)

    fbm = fbm_2d(rng, SIZE, SIZE)
    micro_brush = brushed_noise_2d(rng, SIZE, SIZE)
    pit_noise = value_noise_2d(rng, SIZE, SIZE, 160)

    c_armor = np.array(cfg["armor"], dtype=np.float32)
    c_dark = np.array(cfg["armor_dark"], dtype=np.float32)
    c_steel_hi = np.array([0.74, 0.77, 0.81], dtype=np.float32)
    c_rust = np.array([0.36, 0.17, 0.08], dtype=np.float32)
    c_brass = np.array([0.62, 0.44, 0.20], dtype=np.float32)
    c_visor = np.array(cfg["visor_col"], dtype=np.float32)
    c_coil = np.array(cfg["coil_col"], dtype=np.float32)

    # ------------------------------------------------------------------
    # ZONE A: (0..512, 0..512) Primary Weathered Armor Plating
    # ------------------------------------------------------------------
    za_h = np.full((512, 512), 0.56, dtype=np.float32)
    za_h += (micro_brush[:512, :512] - 0.5) * 0.06
    za_h += (fbm[:512, :512] - 0.5) * 0.07
    # Recessed bevel panel seams
    apply_bevel_groove(za_h, [128, 256, 384], axis=1, half_w=6, depth=0.40)
    apply_bevel_groove(za_h, [128, 256, 384], axis=0, half_w=6, depth=0.40)
    # Battle scratch gouges
    for _ in range(18):
        x0, y0 = rng.integers(24, 488), rng.integers(24, 488)
        ang = rng.uniform(0, np.pi)
        length = rng.integers(26, 84)
        for s in range(length):
            sx = int(x0 + np.cos(ang) * s)
            sy = int(y0 + np.sin(ang) * s)
            if 4 <= sx < 508 and 4 <= sy < 508:
                za_h[sy - 1 : sy + 2, sx - 1 : sx + 2] -= 0.18
    # Perimeter hex rivets in each 128x128 sub-plate
    for gx in range(0, 512, 128):
        for gy in range(0, 512, 128):
            for rx in (gx + 18, gx + 64, gx + 110):
                for ry in (gy + 18, gy + 110):
                    stamp_rivet(za_h, rx, ry, rad=5.2, boost=0.34)
                stamp_rivet(za_h, gx + 18, gy + 64, rad=5.2, boost=0.34)
                stamp_rivet(za_h, gx + 110, gy + 64, rad=5.2, boost=0.34)
    za_h = np.clip(za_h, 0.04, 0.96)
    height[:512, :512] = za_h

    # Curvature/edge wear + crevice rust/grime for Zone A
    za_blur = box_blur_2d(za_h, 4)
    edge_wear = np.clip((za_h - za_blur) * 4.2 + (micro_brush[:512, :512] - 0.55) * 0.35, 0.0, 1.0)
    rust_mask = np.clip((0.52 - za_h) * 2.2 + (fbm[:512, :512] - 0.52) * 1.4, 0.0, 1.0) * cfg["rust_amt"]
    za_col = c_armor[None, None, :] * (0.84 + 0.32 * micro_brush[:512, :512, None])
    za_col = za_col * (1.0 - rust_mask[:, :, None]) + c_rust[None, None, :] * rust_mask[:, :, None]
    za_col = za_col * (1.0 - edge_wear[:, :, None] * 0.65) + c_steel_hi[None, None, :] * (edge_wear[:, :, None] * 0.65)
    albedo[:512, :512] = za_col
    rough[:512, :512] = np.clip(0.36 + rust_mask * 0.45 - edge_wear * 0.20, 0.16, 0.88)
    metal[:512, :512] = np.clip(0.84 - rust_mask * 0.55 + edge_wear * 0.12, 0.25, 0.96)

    # ------------------------------------------------------------------
    # ZONE B: (512..1024, 0..256) Hazard Chevrons / Team Livery & Stencils
    # ------------------------------------------------------------------
    zb_h = np.full((256, 512), 0.55, dtype=np.float32)
    zb_h += (micro_brush[:256, 512:] - 0.5) * 0.05
    apply_bevel_groove(zb_h, [128, 256, 384], axis=1, half_w=5, depth=0.35)
    apply_bevel_groove(zb_h, [128], axis=0, half_w=5, depth=0.35)
    for gx in range(0, 512, 128):
        for gy in (0, 128):
            stamp_rivet(zb_h, gx + 16, gy + 16, rad=4.5, boost=0.30)
            stamp_rivet(zb_h, gx + 112, gy + 16, rad=4.5, boost=0.30)
            stamp_rivet(zb_h, gx + 16, gy + 112, rad=4.5, boost=0.30)
            stamp_rivet(zb_h, gx + 112, gy + 112, rad=4.5, boost=0.30)

    yy_b, xx_b = np.mgrid[0:256, 0:512]
    ca = np.array(cfg["livery_a"], dtype=np.float32)
    cb = np.array(cfg["livery_b"], dtype=np.float32)
    if cfg["livery_mode"] == "hazard":
        stripe = (((xx_b + yy_b) // 32) % 2 == 0).astype(np.float32)
        zb_col = cb[None, None, :] * (1.0 - stripe[:, :, None]) + ca[None, None, :] * stripe[:, :, None]
        paint_m = np.full((256, 512), 0.25, dtype=np.float32)
    elif cfg["livery_mode"] == "team_plate":
        split = (xx_b > 256).astype(np.float32)
        band = (np.abs(yy_b - 128) < 28).astype(np.float32)
        zb_col = ca[None, None, :] * (1.0 - split[:, :, None]) + cb[None, None, :] * split[:, :, None]
        zb_col = zb_col * (1.0 - band[:, :, None] * 0.35) + c_dark[None, None, :] * (band[:, :, None] * 0.35)
        paint_m = np.full((256, 512), 0.35, dtype=np.float32)
    elif cfg["livery_mode"] == "scorch":
        slit = ((xx_b % 32) < 8).astype(np.float32)
        zb_h -= slit * 0.24
        zb_col = cb[None, None, :] * 0.8 + ca[None, None, :] * fbm[:256, 512:, None] * 0.7
        paint_m = np.full((256, 512), 0.75, dtype=np.float32)
    else:  # carbon
        weave_c = (((xx_b // 6) + (yy_b // 6)) % 2 == 0).astype(np.float32)
        stripe = (np.abs(yy_b - 64) < 12).astype(np.float32)
        zb_col = cb[None, None, :] * (0.85 + 0.25 * weave_c[:, :, None])
        zb_col = zb_col * (1.0 - stripe[:, :, None]) + ca[None, None, :] * stripe[:, :, None]
        paint_m = np.full((256, 512), 0.55, dtype=np.float32)

    stencil = draw_stencil_mask(512, 256, cfg["stencil"])
    zb_col = zb_col * (1.0 - stencil[:, :, None] * 0.75) + c_steel_hi[None, None, :] * (stencil[:, :, None] * 0.75)
    chip_b = np.clip((fbm[:256, 512:] - 0.62) * 3.0 + (zb_h - box_blur_2d(zb_h, 3)) * 3.5, 0.0, 1.0)
    zb_col = zb_col * (1.0 - chip_b[:, :, None] * 0.75) + c_steel_hi[None, None, :] * (chip_b[:, :, None] * 0.75)
    height[:256, 512:] = np.clip(zb_h, 0.05, 0.95)
    albedo[:256, 512:] = zb_col
    rough[:256, 512:] = np.clip(0.48 - chip_b * 0.28 + (fbm[:256, 512:] - 0.5) * 0.14, 0.18, 0.82)
    metal[:256, 512:] = np.clip(paint_m + chip_b * 0.65, 0.12, 0.94)

    # ------------------------------------------------------------------
    # ZONE C: (512..1024, 256..512) Under-Suit / Muscle / Hydraulics
    # ------------------------------------------------------------------
    yy_c, xx_c = np.mgrid[0:256, 0:512]
    cu = np.array(cfg["undersuit_col"], dtype=np.float32)
    if cfg["undersuit"] == "muscle":
        bundle = np.sin(xx_c * 0.16 + np.sin(yy_c * 0.04) * 2.2) * 0.5 + 0.5
        striation = np.sin(xx_c * 0.75 + yy_c * 0.08) * 0.5 + 0.5
        zc_h = 0.22 + bundle * 0.42 + striation * 0.18
        zc_col = cu[None, None, :] * (0.45 + 0.75 * bundle[:, :, None]) + np.array([0.16, 0.12, 0.12]) * (1.0 - bundle[:, :, None])
        zc_r = 0.42 - bundle * 0.14
        zc_m = 0.12
    elif cfg["undersuit"] == "bellows":
        rib = np.abs(np.sin(yy_c * 0.24)) ** 0.75
        panel_v = ((xx_c % 128) < 10).astype(np.float32)
        zc_h = np.clip(0.18 + rib * 0.62 - panel_v * 0.22, 0.06, 0.90)
        zc_col = cu[None, None, :] * (0.55 + 0.65 * rib[:, :, None])
        zc_r = 0.52 - rib * 0.16
        zc_m = 0.48
    elif cfg["undersuit"] == "louvers":
        louver = ((yy_c % 28) < 16).astype(np.float32)
        braid = np.sin((xx_c + yy_c) * 0.45) * np.sin((xx_c - yy_c) * 0.45) * 0.5 + 0.5
        zc_h = np.clip(0.14 + louver * 0.52 + braid * 0.16, 0.06, 0.90)
        zc_col = cu[None, None, :] * (0.50 + 0.60 * louver[:, :, None] + 0.25 * braid[:, :, None])
        zc_r = 0.34 + (1.0 - louver) * 0.32
        zc_m = 0.65
    else:  # weave
        twill = (((xx_c // 4) + (yy_c // 4)) % 2 == 0).astype(np.float32)
        rib = np.sin(yy_c * 0.18) * 0.5 + 0.5
        zc_h = np.clip(0.28 + twill * 0.18 + rib * 0.32, 0.08, 0.88)
        zc_col = cu[None, None, :] * (0.65 + 0.35 * rib[:, :, None] + 0.22 * twill[:, :, None])
        zc_r = 0.62 - rib * 0.12
        zc_m = 0.20

    height[256:512, 512:] = zc_h
    albedo[256:512, 512:] = zc_col
    rough[256:512, 512:] = zc_r
    metal[256:512, 512:] = zc_m

    # ------------------------------------------------------------------
    # ZONE D: (0..512, 512..768) Emissive Visors, Coils & Molten Edges
    # ------------------------------------------------------------------
    yy_d, xx_d = np.mgrid[0:256, 0:512]
    zd_h = np.full((256, 512), 0.72, dtype=np.float32)
    zd_col = c_dark[None, None, :] * np.ones((256, 512, 3), dtype=np.float32)
    zd_em = np.zeros((256, 512, 3), dtype=np.float32)

    # Left half (0..256): Armored recessed visor window with fine hex mesh
    in_visor = (xx_d >= 24) & (xx_d < 232) & (yy_d >= 28) & (yy_d < 228)
    hex_g = (np.sin(xx_d * 0.55) * np.sin(yy_d * 0.55) > -0.25).astype(np.float32)
    visor_glow = in_visor.astype(np.float32) * (0.68 + 0.32 * hex_g)
    zd_h = np.where(in_visor, 0.20 + hex_g * 0.08, zd_h)
    zd_col = np.where(in_visor[:, :, None], c_visor[None, None, :] * 0.55, zd_col)
    zd_em = np.where(in_visor[:, :, None], c_visor[None, None, :] * visor_glow[:, :, None], zd_em)

    # Right half (256..512): Segmented glowing coils / louvers
    in_coil_box = (xx_d >= 276) & (xx_d < 488) & (yy_d >= 24) & (yy_d < 232)
    coil_rib = ((xx_d % 24) < 16).astype(np.float32)
    coil_mask = (in_coil_box & (coil_rib > 0.5)).astype(np.float32)
    zd_h = np.where(in_coil_box, np.where(coil_rib > 0.5, 0.16, 0.78), zd_h)
    zd_col = np.where(coil_mask[:, :, None] > 0.5, c_coil[None, None, :] * 0.55, zd_col)
    zd_em = np.where(coil_mask[:, :, None] > 0.5, c_coil[None, None, :] * 0.98, zd_em)

    height[512:768, :512] = zd_h
    albedo[512:768, :512] = zd_col
    emissive[512:768, :512] = zd_em
    rough[512:768, :512] = np.where(in_visor | (coil_mask > 0.5), 0.16, 0.38)
    metal[512:768, :512] = np.where(in_visor | (coil_mask > 0.5), 0.08, 0.86)

    # ------------------------------------------------------------------
    # ZONE E: (512..1024, 512..768) Weapon Gunmetal, Brass & Exhaust Burn
    # ------------------------------------------------------------------
    yy_e, xx_e = np.mgrid[0:256, 0:512]
    ze_h = np.full((256, 512), 0.56, dtype=np.float32)
    ze_col = np.zeros((256, 512, 3), dtype=np.float32)
    ze_r = np.full((256, 512), 0.32, dtype=np.float32)
    ze_m = np.full((256, 512), 0.90, dtype=np.float32)

    # Sub-region 1 (0..180): Fluted gunmetal barrel grooves
    flute = (np.sin(yy_e * 0.28) * 0.5 + 0.5)
    m1 = xx_e < 180
    ze_h = np.where(m1, 0.32 + flute * 0.44, ze_h)
    ze_col = np.where(m1[:, :, None], np.array([0.16, 0.18, 0.21])[None, None, :] * (0.75 + 0.45 * flute[:, :, None]), ze_col)

    # Sub-region 2 (180..350): Oxidized Brass rings + Heat-blued exhaust soot
    m2 = (xx_e >= 180) & (xx_e < 350)
    heat = np.clip((xx_e - 180.0) / 170.0, 0.0, 1.0)
    brass_tone = c_brass[None, None, :] * (1.0 - heat[:, :, None] * 0.45) + np.array([0.14, 0.16, 0.26])[None, None, :] * (heat[:, :, None] * 0.45)
    ring_rib = ((xx_e % 28) < 20).astype(np.float32)
    ze_h = np.where(m2, 0.38 + ring_rib * 0.34, ze_h)
    ze_col = np.where(m2[:, :, None], brass_tone * (0.8 + 0.25 * micro_brush[512:768, 512:, None]), ze_col)
    ze_r = np.where(m2, 0.30 + heat * 0.32, ze_r)

    # Sub-region 3 (350..512): Diamond-knurled tactical grip pattern
    m3 = xx_e >= 350
    knurl = (np.sin((xx_e + yy_e) * 0.65) * np.sin((xx_e - yy_e) * 0.65)) * 0.5 + 0.5
    ze_h = np.where(m3, 0.24 + knurl * 0.48, ze_h)
    ze_col = np.where(m3[:, :, None], np.array([0.12, 0.13, 0.14])[None, None, :] * (0.65 + 0.55 * knurl[:, :, None]), ze_col)
    ze_r = np.where(m3, 0.64, ze_r)
    ze_m = np.where(m3, 0.22, ze_m)

    height[512:768, 512:] = np.clip(ze_h, 0.06, 0.94)
    albedo[512:768, 512:] = ze_col
    rough[512:768, 512:] = ze_r
    metal[512:768, 512:] = ze_m

    # ------------------------------------------------------------------
    # ZONE F: (0..1024, 768..1024) Leather Pouches, Joint Flanges, Gauge, Treads
    # ------------------------------------------------------------------
    yy_f, xx_f = np.mgrid[0:256, 0:1024]
    zf_h = np.full((256, 1024), 0.50, dtype=np.float32)
    zf_col = np.zeros((256, 1024, 3), dtype=np.float32)
    zf_r = np.full((256, 1024), 0.65, dtype=np.float32)
    zf_m = np.full((256, 1024), 0.15, dtype=np.float32)

    # Left third (0..340): Worn stitched tactical leather pouches & brass buckle
    mf1 = xx_f < 340
    seam_l = ((np.abs(xx_f - 170) < 6) | (np.abs(yy_f - 90) < 6)).astype(np.float32)
    buckle = ((np.abs(xx_f - 170) < 28) & (np.abs(yy_f - 90) < 18)).astype(np.float32)
    stitch = ((((xx_f % 14) < 5) & ((np.abs(yy_f - 22) < 3) | (np.abs(yy_f - 234) < 3)))).astype(np.float32)
    leather_base = np.array([0.28, 0.17, 0.10], dtype=np.float32)[None, None, :] * (0.78 + 0.40 * fbm[768:, :, None])
    zf_h = np.where(mf1, 0.46 - seam_l * 0.24 + buckle * 0.36 + stitch * 0.16, zf_h)
    zf_col = np.where(mf1[:, :, None], np.where(buckle[:, :, None] > 0.5, c_brass[None, None, :], leather_base), zf_col)
    zf_r = np.where(mf1, np.where(buckle > 0.5, 0.28, 0.72), zf_r)
    zf_m = np.where(mf1, np.where(buckle > 0.5, 0.88, 0.06), zf_m)

    # Middle third (340..684): Circular bolted joint flange + pressure dial gauge
    mf2 = (xx_f >= 340) & (xx_f < 684)
    dist_j = np.hypot(xx_f - 512.0, yy_f - 128.0)
    ring_j = np.clip(1.0 - np.abs(dist_j - 86.0) / 14.0, 0.0, 1.0)
    dial_face = dist_j < 62.0
    ticks = dial_face & (dist_j > 46.0) & (((np.arctan2(yy_f - 128.0, xx_f - 512.0) * 18.0 / np.pi).astype(np.int32) % 2) == 0)
    zf_h = np.where(mf2, 0.42 + ring_j * 0.42 - np.where(dial_face, 0.18, 0.0), zf_h)
    dial_col = np.where(ticks[:, :, None], np.array([0.12, 0.12, 0.12])[None, None, :], np.array([0.85, 0.82, 0.72])[None, None, :])
    zf_col = np.where(mf2[:, :, None], np.where(dial_face[:, :, None], dial_col, c_armor[None, None, :] * 0.82), zf_col)
    zf_r = np.where(mf2, np.where(dial_face, 0.22, 0.34), zf_r)
    zf_m = np.where(mf2, np.where(dial_face, 0.08, 0.88), zf_m)
    for k in range(8):
        a = k * np.pi / 4.0
        stamp_rivet(zf_h, int(512 + np.cos(a) * 86), int(128 + np.sin(a) * 86), rad=6.0, boost=0.35)

    # Right third (684..1024): Heavy industrial diamond-tread boot sole / grate
    mf3 = xx_f >= 684
    tread = (np.maximum(np.sin((xx_f + yy_f) * 0.22), np.sin((xx_f - yy_f) * 0.22)) > 0.45).astype(np.float32)
    zf_h = np.where(mf3, 0.18 + tread * 0.64, zf_h)
    zf_col = np.where(mf3[:, :, None], c_dark[None, None, :] * (0.75 + 0.65 * tread[:, :, None]), zf_col)
    zf_r = np.where(mf3, 0.58 - tread * 0.22, zf_r)
    zf_m = np.where(mf3, 0.35 + tread * 0.50, zf_m)

    height[768:, :] = np.clip(zf_h, 0.05, 0.95)
    albedo[768:, :] = zf_col
    rough[768:, :] = zf_r
    metal[768:, :] = zf_m

    # ------------------------------------------------------------------
    # Clean 8px Zone Safety Gutters (prevents mipmap bleeding across zones)
    # ------------------------------------------------------------------
    gutters_y = [0, 256, 512, 768, 1024]
    gutters_x = [0, 512, 1024]
    g_mask = np.zeros((SIZE, SIZE), dtype=bool)
    for gy in gutters_y:
        y0, y1 = max(0, gy - 4), min(SIZE, gy + 4)
        if gy in (256,):
            g_mask[y0:y1, 512:] = True
        else:
            g_mask[y0:y1, :] = True
    for gx in gutters_x:
        x0, x1 = max(0, gx - 4), min(SIZE, gx + 4)
        if gx == 512:
            g_mask[:768, x0:x1] = True
        else:
            g_mask[:, x0:x1] = True

    height = np.where(g_mask, 0.08, height)
    albedo = np.where(g_mask[:, :, None], c_dark[None, None, :] * 0.5, albedo)
    emissive = np.where(g_mask[:, :, None], 0.0, emissive)

    # Derive OpenGL Normal & Local Cavity AO
    normal = compute_normal_from_height(height, strength=6.5)
    local_mean = box_blur_2d(height, 10)
    ao = np.clip(1.0 - np.clip((local_mean - height) * 2.2, 0.0, 0.72), 0.22, 1.0)
    # Darken albedo gently in deep crevices for crisp grounded contact
    albedo = np.clip(albedo * (0.45 + 0.55 * ao[:, :, None]) + (pit_noise[:, :, None] - 0.5) * 0.02, 0.0, 1.0)
    orm = np.stack([ao, np.clip(rough, 0.08, 0.95), np.clip(metal, 0.0, 1.0)], axis=-1)

    out_dir = os.path.join(out_root, arch_id)
    os.makedirs(out_dir, exist_ok=True)
    Image.fromarray((albedo * 255.0).astype(np.uint8), mode="RGB").save(os.path.join(out_dir, "albedo.png"), optimize=True)
    Image.fromarray((normal * 255.0).astype(np.uint8), mode="RGB").save(os.path.join(out_dir, "normal.png"), optimize=True)
    Image.fromarray((orm * 255.0).astype(np.uint8), mode="RGB").save(os.path.join(out_dir, "orm.png"), optimize=True)
    Image.fromarray((np.clip(height, 0.0, 1.0) * 255.0).astype(np.uint8), mode="L").save(os.path.join(out_dir, "depth.png"), optimize=True)
    Image.fromarray((np.clip(emissive, 0.0, 1.0) * 255.0).astype(np.uint8), mode="RGB").save(os.path.join(out_dir, "emissive.png"), optimize=True)
    print(f"Generated 5 maps for {arch_id} -> {out_dir}")


def main() -> None:
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_root = os.path.join(repo_root, "public", "textures", "enemies")
    for arch_id, cfg in ARCHETYPES.items():
        generate_pack(arch_id, cfg, out_root)


if __name__ == "__main__":
    main()

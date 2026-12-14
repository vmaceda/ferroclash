# Ferroclash Enemy Production Specification (Gate 1)

This directory defines the canonical anatomy, proportions, material breakdown, skeletal rig contract, and **6-Zone 1024×1024 UV Trim Atlas** used to texture and sculpt all 7 enemy variants in `Ferroclash`.

## Roster Matrix

| `ArchetypeId` | Base Archetype Sheet | Role | Height / Radius | HP | Weapon / Attack | Concept Reference |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `trooper` | [trooper.md](./trooper.md) | Armored Cyber-Soldier | `1.85m` / `0.55m` | `110` | Plasma Carbine (`Cyan Coil`) | Sheet 01 |
| `shredder` | [shredder.md](./shredder.md) | Bio-Mechanical Rusher | `1.45m`–`1.95m` / `0.55m` | `85` | Twin Hydraulic Chain-Blades | Sheet 02 |
| `bastion` | [bastion.md](./bastion.md) | Heavy Siege Exo-Suit | `2.25m`–`2.80m` / `0.70m` | `190` | 6-Barrel Flak + Green Plasma Mortar | Sheet 03 |
| `wraith` | [wraith.md](./wraith.md) | Floating Aerial Drone | `2.20m` hover / `0.55m` | `95` | Void Rail Beam Accelerator | Sheet 04 |
| `gladiator_red` | [gladiator.md](./gladiator.md) | Crimson Heavy Champion | `1.95m` / `0.55m` | `110` | Shrapnel Shotgun + Wrist Blade | Sheet 05 |
| `gladiator_blue` | [gladiator.md](./gladiator.md) | Cobalt Agile Champion | `1.95m` / `0.55m` | `110` | Shrapnel Shotgun + Wrist Blade | Sheet 05 |
| `gladiator_gold` | [gladiator.md](./gladiator.md) | Gold Apex Champion | `1.95m` / `0.55m` | `110` | Shrapnel Shotgun + Wrist Blade | Sheet 05 |

---

## Canonical 6-Zone 1024×1024 UV Trim Atlas

Every enemy texture pack (`public/textures/enemies/<archetype>/`) shares the identical 6-zone layout aligned to `256px` boundaries with an **8px inner safety gutter** so mipmaps never bleed between materials.

| Zone | Pixel Rect `(x0..x1, y0..y1)` | Normalized UV `(u, v)` (`v=1` Top) | Surface Assignment | Depth / Parallax Range |
| :--- | :--- | :--- | :--- | :--- |
| **Zone A** | `(0..512, 0..512)` | `u: 0.00–0.50`, `v: 0.50–1.00` | Primary Weathered Armor Plating (beveled plates, V-seams, raised rivets, chipped edges, AO grime) | `0.08` seam – `0.94` rivet |
| **Zone B** | `(512..1024, 0..256)` | `u: 0.50–1.00`, `v: 0.75–1.00` | Hazard Chevrons / Team Livery Painted Panels & Stencils | `0.10` seam – `0.86` chip/bolt |
| **Zone C** | `(512..1024, 256..512)` | `u: 0.50–1.00`, `v: 0.50–0.75` | Under-Suit Weave / Synthetic Striated Muscle / Hydraulic Bellows | `0.12` trough – `0.78` rib |
| **Zone D** | `(0..512, 512..768)` | `u: 0.00–0.50`, `v: 0.25–0.50` | Emissive Visors (hex mesh), Plasma/Void Coils, Gill Vents & Molten Edges | `0.06` grille – `0.85` bezel |
| **Zone E** | `(512..1024, 512..768)` | `u: 0.50–1.00`, `v: 0.25–0.50` | Weapon Gunmetal, Fluted Barrels, Knurling, Oxidized Brass & Heat-Blued Exhausts | `0.08` flute – `0.88` collar |
| **Zone F** | `(0..1024, 768..1024)` | `u: 0.00–1.00`, `v: 0.00–0.25` | Tactical Leather Pouches, Straps, Bolted Joint Flanges, Pressure Gauges & Boot Treads | `0.10` stitch – `0.92` stud |

---

## 5-Map PBR + Depth/Parallax Channel Spec

1. **`albedo.png`** (`sRGB`, 24-bit RGB): Base metal/paint/leather color with AO crevice darkening and bright chipped-steel edge highlights. Zero baked directional shadows.
2. **`normal.png`** (`Linear`, 24-bit RGB): Tangent-space OpenGL (`+Y` up, `#8080FF` flat) derived via Scharr gradient filter from the continuous float32 master heightfield.
3. **`orm.png`** (`Linear`, 24-bit RGB):
   - `R`: **Ambient Occlusion** (`1.0` open surface → `0.25` deep crevice)
   - `G`: **Roughness** (`0.18` polished lens/chipped steel → `0.90` soot/rust/leather)
   - `B`: **Metallic** (`0.88–0.95` bare steel/brass → `0.05–0.18` paint/leather/muscle/emissive)
4. **`depth.png`** (`Linear`, 8-bit Grayscale): Master heightfield for **Steep Parallax Occlusion Mapping (POM)** and Blender micro-displacement (`0` = deepest vent/seam, `128` = nominal plate surface, `255` = proudest rivet/flange/lug).
5. **`emissive.png`** (`sRGB`, 24-bit RGB): High-contrast self-illumination mask for visors, optics, plasma coils, molten blade edges, and booster jets.

## Gate 2 Blender & Runtime Contract

- **Mesh Targets**: Contoured hard-surface geometry (`~4,000–6,000` triangles per archetype), explicit 6-zone UV mapping, smooth multi-bone vertex weights.
- **Required Animations (`enemies.glb`)**: 5 NLA strips per archetype: `<id>_idle`, `<id>_run`, `<id>_attack`, `<id>_hit`, `<id>_death` (`35` total clips).
- **Three.js POM (`bot.ts`, Gate 2)**: Steep POM (`onBeforeCompile`) reading `depth.png` on `medium` and `high` quality tiers, gracefully falling back to `normal.png` on `low`.

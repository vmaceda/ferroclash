# Hover Wraith — Aerial Combat Drone

- **Archetype ID**: `wraith`
- **Role**: Floating Aerial Sniper / Harassment Drone (`2.20m` hovering elevation, Radius `0.55m`, `95 HP`)
- **Weapon Loadout**: Underslung **Void Rail Beam Accelerator** with segmented glowing void-violet coils & dorsal scope

## Silhouette & Proportions

- Top-heavy predatory biomechanical drone floating continuously above ground (`Core` at `Y=1.35m`).
- **Armored Carapace & Faceplate**: Layered curved gunmetal dorsal shell tapering into an angular beaked faceplate housing a recessed **glowing void-violet cyclops lens** inside a polished steel iris ring, flanked by **glowing energy-cyan gill vents**.
- **Antigravity Repulsor Discs**: **3 circular thruster pods** (Left, Right, and Underside/Rear) ringed in bright steel housing concentric **cyan and violet antigravity plasma rings**.
- **Void Rail Beam & Tendrils**: Suspended beneath the spine is a long split-barrel **Void Rail Beam Accelerator** glowing violet down the coil spine, surrounded by **4 dangling articulated stabilizing cable tendrils** tipped with 3-prong pincer claws.

## Material Breakdown & 6-Zone UV Assignment

| Component | UV Zone | Surface / Detail Treatment |
| :--- | :--- | :--- |
| Layered dorsal carapace, beaked faceplate, repulsor cowls | **Zone A** | Sleek weathered gunmetal + polished carbon-iron plates with razor panel seams |
| Dorsal trim panels, sensor cowlings | **Zone B** | Dark slate carbon-iron armor with subtle violet/cyan tactical striping |
| Inner chassis ribs, dangling tendrils, flexible cable joints | **Zone C** | Dark braided cable weave, fluted tendril segments & carbon radiator louvers |
| Cyclops eye, rear core, side gill vents, repulsor & rail coils | **Zone D** | Vivid void-violet (`#a855f7`) & electric cyan (`#22d3ee`) emissive lenses/rings |
| Rail accelerator shroud, thruster nozzles, targeting scope | **Zone E** | Brushed titanium rail cheeks, heat-blued thrusters & optical lens barrel |
| Spine gimbal rings, pincer claw joints, sensor bezels | **Zone F** | Bolted titanium gimbal collars & precision optical bezel rings |

## Rig & Animation Notes (Gate 2)

- **Bones**: `Core`, `Core → Disc_{L,R}`, `Core → Cannon`, `Core → Tendrils`.
- **Animations**: `wraith_idle` (smooth antigravity bob + gentle tendril sway), `wraith_run` (aggressive forward pitch tilt + tendrils trailing), `wraith_attack` (chassis kickback + railgun snap), `wraith_hit` (gyroscopic roll stagger), `wraith_death` (spinning core blowout plunge).

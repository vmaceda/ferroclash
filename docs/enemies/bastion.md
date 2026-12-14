# Heavy Bastion — Heavy Siege Exo-Suit

- **Archetype ID**: `bastion`
- **Role**: Heavy Armor / Siege Tank (`2.25m–2.80m` scale, Radius `0.70m`, `190 HP`)
- **Weapon Loadout**:
  - **Right Arm**: 6-Barrel **Rotary Flak Cannon** with external brass ammo belt
  - **Left Arm**: **Plasma Mortar Siege Cannon** with glowing reactor-green plasma coil shroud

## Silhouette & Proportions

- Massive, intimidating broad-shouldered mech silhouette (`~1.15m` wide across pauldrons).
- **Head & Roll-Cage**: Domed gunmetal helmet deeply recessed inside a thick arched **tubular steel roll-cage collar** protecting a narrow **glowing amber T-visor**.
- **Chest & Reactor Back**: Thick sloped multi-plate cast-iron breastplate; **twin tall brass/iron reactor exhaust chimneys** rising above the shoulders; **glowing reactor-green circular core node** centered on the back plate with braided power hoses.
- **Pauldrons & Stomper Legs**: Huge arched shoulder pauldrons emblazoned with **bold hazard chevrons**; thick hydraulic pillar legs with hazard-striped left kneecap guard and wide **3-toed stabilized stomper feet**.

## Material Breakdown & 6-Zone UV Assignment

| Component | UV Zone | Surface / Detail Treatment |
| :--- | :--- | :--- |
| Sloped chest slab, hull backplate, forearm cuffs, leg pillars | **Zone A** | Heavy cast-iron & riveted steel slab armor with deep weld seams & battle pitting |
| Oversized pauldrons & left knee guard | **Zone B** | Bold weathered yellow-black hazard chevrons & scratched steel edge wear |
| Roll-cage tubes, waist bellows, piston boots | **Zone C** | Heavy dark iron hydraulic bellows & armored flexible conduit tubing |
| Helmet visor, chimney vents, back core & Plasma Mortar coils | **Zone D** | Amber visor glow (`#ffa814`) + vivid reactor green mortar/core glow (`#2ee64d`) |
| 6-barrel Flak cluster, brass ammo belt, Mortar barrel & chimneys | **Zone E** | Dark gunmetal rotary barrels, gleaming oxidized brass shells & soot-stained chimneys |
| Joint actuators, pressure dial, foot stabilizer pads | **Zone F** | Massive bolted knee/ankle flanges, tread sole plates & dial gauge |

## Rig & Animation Notes (Gate 2)

- **Bones**: `Pelvis → Torso → Head`, `Torso → Arm_{L,R} → Forearm_{L,R}`, `Pelvis → Leg_{L,R} → Shin_{L,R}`.
- **Animations**: `bastion_idle` (heavy hydraulic idle), `bastion_run` (earth-shaking heavy march), `bastion_attack` (dual weapon brace + flak/mortar recoil), `bastion_hit` (slight heavy armor flinch), `bastion_death` (reactor overload slow topple).

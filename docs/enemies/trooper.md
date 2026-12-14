# Trooper / Grunt — Armored Cyber-Soldier

- **Archetype ID**: `trooper`
- **Role**: Frontline Assault Infantry (`1.85m` Human Scale, Radius `0.55m`, `110 HP`)
- **Weapon Loadout**: **Plasma Carbine** (gunmetal shroud, ribbed cyan plasma core coil, curved box magazine)

## Silhouette & Proportions

- Balanced humanoid combat stance (`1.85m` tall, shoulder width `0.54m`).
- **Helmet**: Domed weathered-steel shell with central brow crest ridge, recessed **glowing amber hexagonal visor**, and **twin protruding cheek respirator canisters** framing the jaw guard.
- **Torso & Back**: Layered pectoral blast plating with **oxidized yellow/black hazard chevrons** on the left shoulder/chest trim; cylindrical **rear power pack** with circular turbine exhaust vent and ribbed feed hoses wrapping the waist.
- **Belts & Legs**: Multi-pouch **tactical brown leather utility belt**, articulated thigh armor plates over dark ribbed under-suit, hazard-striped left kneecap guard, heavy reinforced shin greaves, and industrial diamond-tread combat boots.

## Material Breakdown & 6-Zone UV Assignment

| Component | UV Zone | Surface / Detail Treatment |
| :--- | :--- | :--- |
| Helmet dome, chest/back plates, thigh/shin greaves | **Zone A** | Chipped weathered steel + cast-iron bevels, hex rivets, vertical panel seams |
| Left/right pauldrons, left chest & left knee guard | **Zone B** | Worn black-and-amber diagonal hazard chevrons with skull insignia decal stencil |
| Inner elbows, behind knees, neck seal & abdomen | **Zone C** | Dark ribbed ballistic under-suit weave & flexible hydraulic joint bellows |
| Helmet visor, power-pack slit, Plasma Carbine coil | **Zone D** | Glowing amber optic visor (`#ff991a`) & bright cyan plasma coil ribs (`#00e5ff`) |
| Carbine receiver, fluted muzzle shroud, rear turbine | **Zone E** | Matte gunmetal steel, fluted cooling slots, heat-blued vent ring |
| Utility belt pouches, thigh holsters, knee hinges, treads | **Zone F** | Stitched brown leather flaps with brass buckles, bolted joint caps & boot treads |

## Rig & Animation Notes (Gate 2)

- **Bones**: `Pelvis → Torso → Head`, `Torso → Arm_{L,R} → Forearm_{L,R}`, `Pelvis → Leg_{L,R} → Shin_{L,R}`.
- **Animations**: `trooper_idle` (alert breathing + two-handed carbine brace), `trooper_run` (aggressive forward lean sprint), `trooper_attack` (carbine shoulder-fire recoil kick), `trooper_hit` (upper-body stagger), `trooper_death` (back-stumble collapse).

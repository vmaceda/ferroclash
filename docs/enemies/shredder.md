# Shredder Fiend — Biomechanical Rusher

- **Archetype ID**: `shredder`
- **Role**: Fast Crouched Melee/Rusher (`1.45m` crouched / `1.95m` extended, Radius `0.55m`, `85 HP`)
- **Weapon Loadout**: **Twin Forearm Hydraulic Chain-Blades** with glowing molten-orange serrated teeth

## Silhouette & Proportions

- Aggressive predatory forward-hunched posture (`~35°` torso pitch).
- **Skull & Sensory Cluster**: Steel-armored cyber-skull recessed inside a spiked hunchback collar; hinged fanged jaw; **4 glowing orange-red optical sensor eyes** fed by neck cables.
- **Torso & Jump Boosters**: Exposed cast-iron **ribcage armor cage** strapping tightly over **striated crimson synthetic muscle**; dorsal spine ridge lined with spikes and **4 angled brass booster exhaust chimneys** belching molten orange fire.
- **Legs & Claws**: **Digitigrade reverse-jointed hydraulic legs** with exposed knee actuators and **3-clawed steel raptor feet**.
- **Forearm Chain-Blades**: Oversized forearm hydraulic housings driving dual underslung chainsaws with orange plasma manifold conduits and glowing white-hot/orange serrated blade edges.

## Material Breakdown & 6-Zone UV Assignment

| Component | UV Zone | Surface / Detail Treatment |
| :--- | :--- | :--- |
| Hunchback collar, ribcage, forearm housings, shin armor | **Zone A** | Pitted dark gunmetal & rust-streaked cast iron with deep battle gouges |
| Dorsal spine spikes, shoulder warning trims | **Zone B** | Scorched dark iron panels with heat-stressed orange-red ember cracks |
| Upper arms, abdomen, neck cables, exposed thighs | **Zone C** | Striated dark-crimson synthetic muscle fiber bundles + braided hydraulic lines |
| Quad optical eyes, blade manifolds, booster throats, blade teeth | **Zone D** | Intense molten orange-red (`#ff4d0d`) emissive glow against dark steel teeth |
| Chain-blade housings, booster pipes, hydraulic pistons | **Zone E** | Heat-blued exhaust chimneys, fluted blade rails, oxidized brass manifolds |
| Claw hinges, ankle actuators, ribcage clamps | **Zone F** | Bolted circular joint flanges, scarred tread claws & industrial clamps |

## Rig & Animation Notes (Gate 2)

- **Bones**: `Pelvis → Torso → Head`, `Torso → Arm_{L,R} → Forearm_{L,R}`, `Pelvis → Leg_{L,R} → Shin_{L,R}` (digitigrade rest angles).
- **Animations**: `shredder_idle` (predatory twitch & crouch heave), `shredder_run` (low bounding leap stride), `shredder_attack` (twin cross-slash chain-blade lunge), `shredder_hit` (recoil snarl), `shredder_death` (hydraulic failure fold-collapse).

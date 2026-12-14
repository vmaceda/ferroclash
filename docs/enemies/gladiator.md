# Bot Gladiator — Arena Champion (Red / Blue / Gold)

- **Archetype IDs**: `gladiator_red` (Crimson Heavy), `gladiator_blue` (Cobalt Agile), `gladiator_gold` (Gold Champion)
- **Height / Hitbox**: `1.95m` Arena Champion scale, Radius `0.55m`, `110 HP`
- **Weapon Loadout**:
  - **Right Arm**: Drum-fed **Arena Shrapnel Shotgun** (timber/iron stock + brass rotary drum)
  - **Left Forearm**: Oversized **Wrist-Mounted Combat Blade** with bracer sheath

## Silhouette & Proportions

- Athletic armored arena champion (`1.95m`) blending gladiatorial menace with jet-assisted speed.
- **Spiked Corinthian Helm**: Reinforced battle-worn iron helmet topped with a bold **spiked Mohawk crest**, sculpted cheek respirators, and an ominous **glowing T-visor** (team-colored).
- **Asymmetric Pauldrons & Boosters**: Heavy spiked right pauldron (carrying stencil `#07`) paired with contrasting brass/hazard-accented left spiked pauldron; **quad-nozzle jump-dash booster pack** strapped across the upper back with a glowing amber center vent.
- **Torso, Shotgun & Blade**: Sculpted team-colored breastplate with dual circular chest intakes, leather utility belt, thigh/shin greaves with spiked kneepads, and mismatched combat boots.

## Team Liveries (`3` PBR Texture Packs)

| Variant | Primary Armor (`Zone A/B`) | Contrast Pauldron / Trim | Visor Glow (`Zone D`) |
| :--- | :--- | :--- | :--- |
| `gladiator_red` | Battle-worn Crimson + Gunmetal (`#b91c1c`) | Oxidized Gold Left Pauldron + `"07"` Stencil | Scorching Red (`#ff241a`) |
| `gladiator_blue` | Anodized Cobalt Blue + Steel (`#1d4ed8`) | Brushed Silver Left Pauldron + `"07"` Stencil | Electric Cyan (`#38bdf8`) |
| `gladiator_gold` | Forged Champion Gold + Cast Iron (`#d97706`) | Crimson Contrast Pauldron + `"07"` Stencil | Radiant Amber-Cyan (`#fde047`) |

## 6-Zone UV Assignment

| Component | UV Zone | Surface / Detail Treatment |
| :--- | :--- | :--- |
| Helm shell, thigh armor, booster frame, knee spikes | **Zone A** | Battle-worn brushed iron with deep sword/shrapnel scratches & rivets |
| Chestplate, crested helm ridge, pauldrons & shin greaves | **Zone B** | Chipped team-livery paint (Crimson/Cobalt/Gold), stencil `"07"`, hazard accents |
| Biceps, waist mid-section, under-suit joints | **Zone C** | Dark ribbed ballistic fabric & heavy leather forearm/thigh strapping |
| Corinthian T-visor & rear jump-dash core vent | **Zone D** | High-contrast team visor emissive slit & glowing amber booster throat |
| Arena Shrapnel Shotgun, brass drum & wrist combat blade | **Zone E** | Gunmetal barrel, wood/iron stock, brass drum shells & honed steel blade edge |
| Tactical belt pouches, buckles, kneecap bolts & boots | **Zone F** | Worn brown leather utility pouches, spiked flange joints & heavy boot treads |

## Rig & Animation Notes (Gate 2)

- **Bones**: `Pelvis → Torso → Head`, `Torso → Arm_{L,R} → Forearm_{L,R}`, `Pelvis → Leg_{L,R} → Shin_{L,R}`.
- **Animations**: `<id>_idle`, `<id>_run`, `<id>_attack`, `<id>_hit`, `<id>_death` for each team ID.

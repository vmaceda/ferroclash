# Ferroclash Arena Domain

Core concepts governing procedural arena generation, structural layout, and playability across **Gauntlet**, **Deathmatch**, and **Capture The Flag**.

## Language

**Arena**:
A playable combat space generated for a single match or **Gauntlet** stage from a deterministic seed.
_Avoid_: Map, level, stage geometry

**Arena Archetype**:
A named spatial template (such as *Sunken Foundry* or *Sky-Spire Crossing*) selected per seed to define the macro topology, verticality, and flow of an **Arena**.
_Avoid_: Layout preset, map template

**Forge Hub**:
An individual combat chamber in **Gauntlet** connected to neighboring chambers by corridors, elevation transitions, or jump-pad shafts.
_Avoid_: Room, arena segment

**Mirrored Fortress**:
A point-symmetric **Capture The Flag** base and mid-field layout ensuring identical travel distances, cover, and high-ground access for Red and Blue teams.
_Avoid_: Balanced base, symmetric spawn

**Jump Arc Corridor**:
The 3D flight volume swept by a player along a jump pad's ballistic trajectory, kept free of solid obstructions.
_Avoid_: Launch path, pad clearance

**Playability Invariant**:
A mandatory structural or navigation rule (clear **Jump Arc Corridors**, unobstructed spawns/pickups/flags, and full waypoint-graph reachability) that every generated **Arena** must satisfy before play.
_Avoid_: Sanity check, level validation

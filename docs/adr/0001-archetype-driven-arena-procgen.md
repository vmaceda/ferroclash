# Archetype-Driven Procedural Arena Generation

Ferroclash needs every seed to produce varied, UT99-inspired vertical arenas across Gauntlet, Deathmatch, and Capture The Flag without generating unplayable jump pads, blocked spawns, or unfair CTF bases. Instead of pure freeform BSP/grid carving, `generateLevel` selects from mode-specific **Arena Archetypes** (point-mirrored for CTF, 4 distinct layouts for Deathmatch, and non-backtracking L-turn/elevation **Forge Hubs** for Gauntlet), scatters cover outside **Jump Arc Corridors** and exclusion zones, and validates every generated **Arena** with a BFS **Playability Invariant** check (retrying deterministically on failure).

## Considered Options

- **Pure freeform voxel/BSP room carving**: Rejected because arbitrary geometry routinely clips ballistic jump-pad arcs, breaks sightlines, and cannot guarantee mirrored fairness in Capture The Flag.
- **Single fixed layout per mode with minor prop jitter**: Rejected because Deathmatch and Capture The Flag felt identical across seeds.

# FERROCLASH: HYPER-ARENA

A fast-paced, procedural 2.5D retro-brutalist arena & corridor FPS built with **TypeScript**, **Three.js**, and **Vite** — inspired by classic 1999 arena shooters and 2.5D pixel-gore shooters.

## Features
- **100% Procedural Pipeline**: Procedural retro-industrial 3D textures, 2.5D multi-angle pixel-art enemy/bot sprite sheets (zero blocky/voxel characters), and Web Audio API synth SFX, combat music, and arena announcer.
- **3 Game Modes**:
  - **Gauntlet**: Connected procedural corridors, vertical towers, jump pads, extraction portals, and between-stage Augments.
  - **Deathmatch**: Loopable multi-tier arenas with AI Gladiator bots.
  - **Capture the Flag (CTF)**: Mirrored dual-tower arenas with Red vs. Blue bot teams.
- **7 Dual-Fire Weapons**:
  1. **Hydra-6 Barrage** (Rocket Launcher + hold-to-load 6-rocket spiral salvo + rocket-jumping)
  2. **Shrapnel Shredder** (Ricocheting hot shards + explosive shrapnel canister)
  3. **Prism Resonance Lance** (Energy beam + unstable orb for massive Resonance Implosions)
  4. **Ricochet Cleaver** (Wall-bouncing serrated discs + explosive heavy blade)
  5. **Caustic Sludge Lobber** (Sticking acid hazard pools + splitting mega-glob)
  6. **Void-Piercer Railgun** (Piercing hitscan rail + 2.5x thermal zoom)
  7. **Singularity Collapse Cannon** (Black hole vortex + gravity repulsor wave)
- **Cross-Platform Controls**:
  - **PC**: Pointer Lock Mouse + WASD + Double-Tap/Shift Dodge + 1–7/Wheel Weapons
  - **Xbox / Gamepad**: Full HTML5 Gamepad API with exponential stick curves, aim assist, and dual-rumble
  - **Mobile Touch**: Virtual twin-stick HUD with **Look Assist**, **Aim Assist**, and **Auto-Fire** toggle

## Running & Building

```bash
npm install
npm run dev          # Local browser dev server
npm run build        # Production web / PWA build
npm run build:desktop # Electron PC / Steam wrapper build
npm run build:mobile  # Capacitor iOS / Android sync
```

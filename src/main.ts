import './style.css';
import { soundEngine } from './engine/audio';
import { GameModeType, GameSettings } from './engine/types';
import { AUGMENTS_POOL, GameWorld } from './modes/gameWorld';
import { randomSeedString } from './procgen/rng';
import { HUD } from './ui/hud';

const app = document.getElementById('app')!;

const settings: GameSettings = {
  fov: 95,
  mouseSensitivity: 1.0,
  gamepadSensitivity: 1.2,
  touchSensitivity: 1.1,
  quality: 'medium',
  mobileControls: 'auto',
  mobileAutoFire: true,
  aimAssistStrength: 0.85,
  lookAssistStrength: 0.75,
  sfxVolume: 0.7,
  musicVolume: 0.35,
};

const world = new GameWorld(app, settings);

let selectedMode: GameModeType = 'gauntlet';
let inGame = false;

// Main Menu + Pause + Augment + End Screen UI
const menuOverlay = document.createElement('div');
menuOverlay.className = 'overlay-screen';
menuOverlay.innerHTML = `
  <h1 class="title-logo">FERROCLASH</h1>
  <div class="subtitle">HYPER-ARENA // PROCEDURAL 2.5D RUN & GUN</div>
  <div class="panel">
    <div class="mode-grid">
      <button class="btn active" data-mode="gauntlet">GAUNTLET<br/><small>Procedural Stages</small></button>
      <button class="btn" data-mode="deathmatch">DEATHMATCH<br/><small>Arena Bot Match</small></button>
      <button class="btn" data-mode="ctf">CAPTURE FLAG<br/><small>Dual-Tower CTF</small></button>
    </div>
    <div class="row">
      <span>ARENA SEED</span>
      <div>
        <input type="text" id="seed-input" value="${randomSeedString()}" />
        <button class="btn" id="btn-rand-seed" style="padding:6px 10px;">🎲</button>
      </div>
    </div>
    <div class="row">
      <span>GRAPHICS QUALITY</span>
      <select id="sel-quality" class="btn" style="padding:6px 10px;">
        <option value="low">LOW (NO BLOOM / MAX FPS)</option>
        <option value="medium" selected>MEDIUM (BLOOM + ACES)</option>
        <option value="high">HIGH (ULTRA BLOOM)</option>
      </select>
    </div>
    <div class="row">
      <span>MOBILE TOUCH HUD</span>
      <select id="sel-touch" class="btn" style="padding:6px 10px;">
        <option value="auto" selected>AUTO-DETECT</option>
        <option value="on">ALWAYS ON (TEST)</option>
        <option value="off">OFF</option>
      </select>
    </div>
    <div class="row">
      <span>MOBILE AUTO-FIRE & ASSIST</span>
      <label><input type="checkbox" id="chk-autofire" checked /> Auto-Fire + Aim/Look Assist</label>
    </div>
    <div style="font-size:0.75rem;color:#94a3b8;margin-top:8px;line-height:1.4;">
      <b>PC:</b> WASD + Double-Tap/Shift Dodge • Mouse L/R Fire & Alt-Fire • 1-7 / Wheel Weapons<br/>
      <b>XBOX:</b> Left/Right Stick • RT/LT Fire/Alt • A Jump • B/LB Dodge • Y/RB Cycle<br/>
      <b>MOBILE:</b> Virtual Twin-Stick + Look Assist + Aim Assist + Auto-Fire
    </div>
    <button class="btn btn-primary" id="btn-launch">ENTER ARENA</button>
  </div>
`;
app.appendChild(menuOverlay);

const pauseOverlay = document.createElement('div');
pauseOverlay.className = 'overlay-screen hidden';
pauseOverlay.innerHTML = `
  <h2 class="title-logo" style="font-size:2.4rem;">PAUSED</h2>
  <div class="panel" style="max-width:420px;">
    <button class="btn btn-primary" id="btn-resume">RESUME COMBAT</button>
    <button class="btn" id="btn-new-seed" style="width:100%;margin-top:10px;">NEW RANDOM STAGE</button>
    <button class="btn" id="btn-quit" style="width:100%;margin-top:10px;">MAIN MENU</button>
  </div>
`;
app.appendChild(pauseOverlay);

const augmentOverlay = document.createElement('div');
augmentOverlay.className = 'overlay-screen hidden';
augmentOverlay.innerHTML = `
  <h2 class="title-logo" style="font-size:2.2rem;">STAGE CLEARED!</h2>
  <div class="subtitle">SELECT AN ARENA AUGMENT FOR THE NEXT STAGE</div>
  <div class="panel" id="augment-choices" style="display:grid;gap:10px;"></div>
`;
app.appendChild(augmentOverlay);

const endOverlay = document.createElement('div');
endOverlay.className = 'overlay-screen hidden';
endOverlay.innerHTML = `
  <h2 class="title-logo" id="end-title" style="font-size:2.3rem;">MATCH OVER</h2>
  <div class="panel" style="max-width:460px;">
    <div id="end-scores" style="margin-bottom:14px;font-size:0.9rem;"></div>
    <button class="btn btn-primary" id="btn-rematch">PLAY AGAIN</button>
    <button class="btn" id="btn-end-menu" style="width:100%;margin-top:10px;">MAIN MENU</button>
  </div>
`;
app.appendChild(endOverlay);

const hud = new HUD(app, world.input, () => {
  if (inGame && !world.matchOver && !world.stageCleared) {
    world.paused = true;
    world.input.exitPointerLock();
  }
});

// Wire Menu Events
menuOverlay.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    menuOverlay.querySelectorAll('[data-mode]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedMode = btn.getAttribute('data-mode') as GameModeType;
  });
});

menuOverlay.querySelector('#btn-rand-seed')!.addEventListener('click', () => {
  (menuOverlay.querySelector('#seed-input') as HTMLInputElement).value = randomSeedString();
});

menuOverlay.querySelector('#btn-launch')!.addEventListener('click', () => {
  settings.quality = (menuOverlay.querySelector('#sel-quality') as HTMLSelectElement).value as GameSettings['quality'];
  settings.mobileControls = (menuOverlay.querySelector('#sel-touch') as HTMLSelectElement).value as GameSettings['mobileControls'];
  settings.mobileAutoFire = (menuOverlay.querySelector('#chk-autofire') as HTMLInputElement).checked;
  world.applyQuality();
  soundEngine.init();
  soundEngine.setVolumes(settings.sfxVolume, settings.musicVolume);

  const seed = (menuOverlay.querySelector('#seed-input') as HTMLInputElement).value || randomSeedString();
  world.startMatch(selectedMode, seed, 1);
  inGame = true;
  world.paused = false;
  menuOverlay.classList.add('hidden');
  hud.setVisible(true);
  world.input.requestPointerLock();
});

pauseOverlay.querySelector('#btn-resume')!.addEventListener('click', () => {
  world.paused = false;
  pauseOverlay.classList.add('hidden');
  soundEngine.startMusic();
  world.input.requestPointerLock();
});

pauseOverlay.querySelector('#btn-new-seed')!.addEventListener('click', () => {
  world.paused = false;
  pauseOverlay.classList.add('hidden');
  world.startMatch(selectedMode, randomSeedString(), 1);
  world.input.requestPointerLock();
});

pauseOverlay.querySelector('#btn-quit')!.addEventListener('click', () => {
  inGame = false;
  world.paused = false;
  pauseOverlay.classList.add('hidden');
  hud.setVisible(false);
  menuOverlay.classList.remove('hidden');
  soundEngine.stopMusic();
});

endOverlay.querySelector('#btn-rematch')!.addEventListener('click', () => {
  endOverlay.classList.add('hidden');
  world.startMatch(selectedMode, randomSeedString(), 1);
  world.input.requestPointerLock();
});

endOverlay.querySelector('#btn-end-menu')!.addEventListener('click', () => {
  inGame = false;
  endOverlay.classList.add('hidden');
  hud.setVisible(false);
  menuOverlay.classList.remove('hidden');
  soundEngine.stopMusic();
});

// Click canvas to re-acquire pointer lock during combat
world.renderer.domElement.addEventListener('click', () => {
  if (inGame && !world.paused && !world.matchOver && !world.stageCleared) {
    world.input.requestPointerLock();
  }
});

let augmentChoicesShown = false;

function showAugmentChoices() {
  augmentChoicesShown = true;
  const container = augmentOverlay.querySelector('#augment-choices')!;
  const shuffled = [...AUGMENTS_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
  container.innerHTML = '';
  for (const aug of shuffled) {
    const btn = document.createElement('button');
    btn.className = 'btn';
    btn.style.textAlign = 'left';
    btn.innerHTML = `<div style="color:#ff5a1f;font-size:1.05rem;">${aug.name}</div><div style="font-size:0.8rem;color:#cbd5e1;margin-top:4px;">${aug.description}</div>`;
    btn.addEventListener('click', () => {
      aug.apply(world.player.augments);
      augmentOverlay.classList.add('hidden');
      augmentChoicesShown = false;
      world.startMatch('gauntlet', world.seed, world.stage + 1);
      world.input.requestPointerLock();
    });
    container.appendChild(btn);
  }
  augmentOverlay.classList.remove('hidden');
}

// Pause & release offscreen GPU buffers when app enters background (Play Console Memory Optimization)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    world.setForegroundActive(false);
    if (inGame) world.input.exitPointerLock();
  } else {
    world.setForegroundActive(true);
    lastTime = performance.now();
  }
});

// Main Loop
let lastTime = performance.now();
function loop(now: number) {
  requestAnimationFrame(loop);
  if (document.hidden) return;
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (!inGame) {
    world.renderer.render(world.scene, world.camera);
    return;
  }

  const state = world.update(dt);
  hud.update(state);

  pauseOverlay.classList.toggle('hidden', !world.paused || world.matchOver || world.stageCleared);

  if (state.stageCleared && !augmentChoicesShown) {
    showAugmentChoices();
  }

  if (state.matchOver) {
    endOverlay.classList.remove('hidden');
    endOverlay.querySelector('#end-title')!.textContent = state.winnerText;
    endOverlay.querySelector('#end-scores')!.innerHTML = state.scores
      .map((s) => `<div class="row"><span>${s.name}</span><span>${s.kills} K / ${s.deaths} D</span></div>`)
      .join('');
    world.input.exitPointerLock();
  }
}

requestAnimationFrame(loop);

import './style.css';
import { soundEngine } from './engine/audio';
import { GameModeType, GameSettings } from './engine/types';
import { AUGMENTS_POOL, GameWorld } from './modes/gameWorld';
import { ROTATING_MUTATORS } from './procgen/mutators';
import { randomSeedString } from './procgen/rng';
import { HUD } from './ui/hud';

const app = document.getElementById('app')!;

const SETTINGS_STORAGE_KEY = 'ferroclash_settings_v1';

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
  sfxVolume: 0.42,
  musicVolume: 0.75,
  mutatorPreference: 'auto',
  invertY: false,
  gamepadVibration: true,
  ctfLimit: 3,
};

try {
  const savedRaw = localStorage.getItem(SETTINGS_STORAGE_KEY);
  if (savedRaw) {
    Object.assign(settings, JSON.parse(savedRaw));
  }
} catch {
  // Ignore storage restrictions in embedded iframes
}

function saveSettings(): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage restrictions
  }
}

const buildLabel = `BUILD #${__BUILD_NUMBER__} • ${__BUILD_SHA__}`;
const buildFullLabel = `v${__APP_VERSION__} // ${buildLabel} (${__BUILD_DATE__})`;

const world = new GameWorld(app, settings);

let selectedMode: GameModeType = 'deathmatch';
let currentSeed = randomSeedString();
let inGame = false;

// Main Menu + Pause + Augment + End Screen UI
const menuOverlay = document.createElement('div');
menuOverlay.className = 'overlay-screen';
menuOverlay.innerHTML = `
  <div class="title-wrap">
    <h1 class="title-logo">FERROCLASH</h1>
    <div class="subtitle">HYPER-ARENA // PROCEDURAL 2.5D RUN & GUN</div>
  </div>
  <div class="panel">
    <div class="hazard-bar"></div>
    <div class="mode-grid">
      <button class="btn active" data-mode="deathmatch">DEATHMATCH<br/><small>3-Tier Arena Bots</small></button>
      <button class="btn" data-mode="ctf">CAPTURE FLAG<br/><small>Dual-Keep CTF</small></button>
      <button class="btn" data-mode="gauntlet">GAUNTLET<br/><small>Procedural Stages</small></button>
    </div>

    <div class="settings-grid">
      <div class="row">
        <span>ARENA SEED</span>
        <div class="slider-wrap">
          <input type="text" id="seed-input" value="${currentSeed}" />
          <button class="btn" id="btn-rand-seed" style="padding:6px 10px;" title="Randomize Seed">🎲</button>
        </div>
      </div>
      <div class="row">
        <span>GRAPHICS</span>
        <select id="sel-quality" class="btn" style="padding:6px 10px;font-size:0.78rem;">
          <option value="low">LOW (MAX FPS)</option>
          <option value="medium" selected>MEDIUM (BLOOM)</option>
          <option value="high">HIGH (ULTRA)</option>
        </select>
      </div>
      <div class="row">
        <span>FIELD OF VIEW</span>
        <div class="slider-wrap">
          <input type="range" id="rng-fov" min="75" max="120" step="1" value="${settings.fov}" />
          <span class="slider-val" id="val-fov">${settings.fov}°</span>
        </div>
      </div>
      <div class="row">
        <span>SENSITIVITY</span>
        <div class="slider-wrap">
          <input type="range" id="rng-sens" min="0.3" max="2.5" step="0.1" value="${settings.mouseSensitivity.toFixed(1)}" />
          <span class="slider-val" id="val-sens">${settings.mouseSensitivity.toFixed(1)}x</span>
        </div>
      </div>
      <div class="row">
        <span>SFX VOLUME</span>
        <div class="slider-wrap">
          <input type="range" id="rng-sfx" min="0" max="100" step="5" value="${Math.round(settings.sfxVolume * 100)}" />
          <span class="slider-val" id="val-sfx">${Math.round(settings.sfxVolume * 100)}%</span>
        </div>
      </div>
      <div class="row">
        <span>MUSIC VOLUME</span>
        <div class="slider-wrap">
          <input type="range" id="rng-music" min="0" max="100" step="5" value="${Math.round(settings.musicVolume * 100)}" />
          <span class="slider-val" id="val-music">${Math.round(settings.musicVolume * 100)}%</span>
        </div>
      </div>
      <div class="row">
        <span>TOUCH HUD</span>
        <select id="sel-touch" class="btn" style="padding:6px 10px;font-size:0.78rem;">
          <option value="auto" selected>AUTO</option>
          <option value="on">ALWAYS ON</option>
          <option value="off">OFF</option>
        </select>
      </div>
      <div class="row">
        <span>STAGE MUTATOR</span>
        <select id="sel-mutator" class="btn" style="padding:6px 10px;font-size:0.78rem;">
          <option value="auto" selected>AUTO (STAGE 2+)</option>
          <option value="none">STANDARD (NONE)</option>
          ${ROTATING_MUTATORS.map((m) => `<option value="${m.id}">${m.name}</option>`).join('')}
        </select>
      </div>
      <div class="row">
        <span>AUTO-FIRE + ASSIST</span>
        <label style="cursor:pointer;"><input type="checkbox" id="chk-autofire" ${settings.mobileAutoFire ? 'checked' : ''} /> Enabled</label>
      </div>
      <div class="row">
        <span>INVERT Y AXIS</span>
        <label style="cursor:pointer;"><input type="checkbox" id="chk-inverty" ${settings.invertY ? 'checked' : ''} /> Inverted</label>
      </div>
      <div class="row">
        <span>GAMEPAD VIBRATION</span>
        <label style="cursor:pointer;"><input type="checkbox" id="chk-vib" ${settings.gamepadVibration ? 'checked' : ''} /> Enabled</label>
      </div>
      <div class="row">
        <span>CTF CAPTURES</span>
        <select id="sel-ctf-limit" class="btn" style="padding:6px 10px;font-size:0.78rem;">
          <option value="3" selected>3 CAPTURES</option>
          <option value="5">5 CAPTURES</option>
          <option value="7">7 CAPTURES</option>
          <option value="10">10 CAPTURES</option>
        </select>
      </div>
      <div class="row">
        <span>DISPLAY MODE</span>
        <button class="btn" id="btn-fullscreen" style="padding:6px 12px;font-size:0.78rem;">FULLSCREEN: OFF</button>
      </div>
    </div>

    <div class="controls-strip">
      <b>PC:</b> WASD + Double-Tap/Shift Dodge • Mouse L/R Fire & Alt-Fire • 1-7 / Wheel Weapons<br/>
      <b>GAMEPAD / MOBILE:</b> Twin-Stick • RT/LT Fire/Alt • A Jump • Look & Aim Assist
    </div>

    <div style="display:flex;gap:10px;width:100%;">
      <button class="btn btn-primary" id="btn-launch" style="flex:1;">ENTER ARENA</button>
      <button class="btn" id="btn-mp-open" style="flex:1;border-color:#38bdf8;color:#38bdf8;">MULTIPLAYER (P2P)</button>
    </div>
    <div class="menu-footer">
      <span id="menu-gp-status">LIVE 3D ARENA PREVIEW</span>
      <span class="build-badge" id="menu-build-badge">${buildFullLabel}</span>
    </div>
  </div>
`;
app.appendChild(menuOverlay);

const mpOverlay = document.createElement('div');
mpOverlay.className = 'overlay-screen hidden';
mpOverlay.innerHTML = `
  <h2 class="title-logo" style="font-size:2.2rem;">SERVERLESS P2P MULTIPLAYER</h2>
  <div class="panel" style="max-width:680px;max-height:82vh;overflow-y:auto;">
    <div class="hazard-bar"></div>
    <div class="row">
      <span>CALLSIGN</span>
      <input type="text" id="mp-name" maxlength="14" value="${(localStorage.getItem('fc_callsign') || 'OPERATOR').replace(/"/g, '')}" style="background:#0f172a;color:#f8fafc;border:1px solid #334155;padding:6px 10px;border-radius:4px;width:180px;" />
    </div>
    <div class="row" style="justify-content:center;gap:10px;margin:8px 0;">
      <button class="btn btn-primary" id="mp-tab-host" style="flex:1;">HOST MATCH</button>
      <button class="btn" id="mp-tab-join" style="flex:1;">JOIN MATCH</button>
    </div>

    <div id="mp-host-pane">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;">
        <button class="btn btn-primary" id="mp-open-room" style="flex:1;">OPEN 4-DIGIT ROOM</button>
        <div id="mp-room-out" style="background:#0a0f1a;border:1px solid #38bdf8;color:#38bdf8;padding:6px 14px;border-radius:4px;font-weight:800;letter-spacing:0.15em;min-width:110px;text-align:center;">----</div>
        <button class="btn" id="mp-copy-room-link">COPY LINK</button>
      </div>
      <details style="margin:6px 0;font-size:0.75rem;color:#94a3b8;">
        <summary style="cursor:pointer;color:#cbd5e1;">Manual Offer/Answer (Offline / No Signaling Broker)</summary>
        <div style="margin-top:6px;">
          <div style="display:flex;gap:8px;margin-bottom:6px;">
            <button class="btn" id="mp-create-invite">CREATE INVITE</button>
            <button class="btn" id="mp-copy-offer">COPY CODE</button>
            <button class="btn" id="mp-copy-link">COPY LINK</button>
          </div>
          <textarea id="mp-offer-out" readonly rows="2" placeholder="Host invite code will appear here..." style="width:100%;background:#0a0f1a;color:#38bdf8;border:1px solid #334155;border-radius:4px;padding:6px;font-size:0.72rem;resize:none;margin-bottom:8px;"></textarea>
          <div style="display:flex;gap:8px;margin-bottom:4px;">
            <input type="text" id="mp-answer-in" placeholder="Paste Guest Answer code (FC1:...) here" style="flex:1;background:#0a0f1a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:6px;font-size:0.75rem;" />
            <button class="btn" id="mp-accept-answer">CONNECT GUEST</button>
          </div>
        </div>
      </details>
      <div id="mp-roster" style="background:#0a0f1a;border:1px solid #1e293b;border-radius:4px;padding:8px;margin:8px 0 10px;font-size:0.8rem;">No guests connected yet.</div>
      <button class="btn btn-primary" id="mp-launch" style="width:100%;">LAUNCH P2P MATCH (${selectedMode.toUpperCase()})</button>
    </div>

    <div id="mp-join-pane" class="hidden">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;">
        <input type="text" id="mp-room-in" maxlength="16" placeholder="Room code (e.g. 4821)" style="flex:1;background:#0a0f1a;color:#f8fafc;border:1px solid #38bdf8;border-radius:4px;padding:8px 10px;font-size:0.9rem;letter-spacing:0.12em;text-transform:uppercase;" />
        <button class="btn btn-primary" id="mp-join-room">JOIN ROOM</button>
      </div>
      <details style="margin:6px 0;font-size:0.75rem;color:#94a3b8;">
        <summary style="cursor:pointer;color:#cbd5e1;">Manual Offer/Answer (Offline / No Signaling Broker)</summary>
        <div style="margin-top:6px;">
          <textarea id="mp-offer-in" rows="2" placeholder="Paste Host Offer code (FC1:...) here" style="width:100%;background:#0a0f1a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:6px;font-size:0.72rem;resize:none;margin-bottom:8px;"></textarea>
          <div style="display:flex;gap:8px;margin-bottom:8px;">
            <button class="btn btn-primary" id="mp-gen-answer" style="flex:1;">GENERATE ANSWER</button>
            <button class="btn" id="mp-copy-answer">COPY ANSWER</button>
          </div>
          <textarea id="mp-answer-out" readonly rows="2" placeholder="Your Answer code will appear here..." style="width:100%;background:#0a0f1a;color:#facc15;border:1px solid #334155;border-radius:4px;padding:6px;font-size:0.72rem;resize:none;margin-bottom:8px;"></textarea>
        </div>
      </details>
    </div>

    <details style="margin:6px 0;font-size:0.75rem;color:#94a3b8;">
      <summary style="cursor:pointer;color:#cbd5e1;">Optional TURN Relay (for strict NAT / mobile data)</summary>
      <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
        <input type="text" id="mp-turn-url" placeholder="turn:relay.example.com:3478" value="${(localStorage.getItem('fc_turn_url') || '').replace(/"/g, '')}" style="flex:2;min-width:160px;background:#0a0f1a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:4px 6px;font-size:0.72rem;" />
        <input type="text" id="mp-turn-user" placeholder="username" value="${(localStorage.getItem('fc_turn_user') || '').replace(/"/g, '')}" style="flex:1;min-width:80px;background:#0a0f1a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:4px 6px;font-size:0.72rem;" />
        <input type="password" id="mp-turn-pass" placeholder="credential" value="${(localStorage.getItem('fc_turn_pass') || '').replace(/"/g, '')}" style="flex:1;min-width:80px;background:#0a0f1a;color:#f8fafc;border:1px solid #334155;border-radius:4px;padding:4px 6px;font-size:0.72rem;" />
      </div>
    </details>

    <div id="mp-status" style="font-size:0.8rem;color:#facc15;margin:6px 0;min-height:1.2em;"></div>
    <button class="btn" id="mp-back" style="width:100%;margin-top:4px;">BACK TO MENU</button>
  </div>
`;
app.appendChild(mpOverlay);

const pauseOverlay = document.createElement('div');
pauseOverlay.className = 'overlay-screen hidden';
pauseOverlay.innerHTML = `
  <h2 class="title-logo" style="font-size:2.6rem;">PAUSED</h2>
  <div class="panel" style="max-width:460px;">
    <div class="hazard-bar"></div>
    <div class="row">
      <span>FIELD OF VIEW</span>
      <div class="slider-wrap">
        <input type="range" id="pause-fov" min="75" max="120" step="1" value="${settings.fov}" />
        <span class="slider-val" id="pause-val-fov">${settings.fov}°</span>
      </div>
    </div>
    <div class="row">
      <span>SENSITIVITY</span>
      <div class="slider-wrap">
        <input type="range" id="pause-sens" min="0.3" max="2.5" step="0.1" value="${settings.mouseSensitivity.toFixed(1)}" />
        <span class="slider-val" id="pause-val-sens">${settings.mouseSensitivity.toFixed(1)}x</span>
      </div>
    </div>
    <div class="row">
      <span>SFX VOLUME</span>
      <div class="slider-wrap">
        <input type="range" id="pause-sfx" min="0" max="100" step="5" value="${Math.round(settings.sfxVolume * 100)}" />
        <span class="slider-val" id="pause-val-sfx">${Math.round(settings.sfxVolume * 100)}%</span>
      </div>
    </div>
    <div class="row">
      <span>MUSIC VOLUME</span>
      <div class="slider-wrap">
        <input type="range" id="pause-music" min="0" max="100" step="5" value="${Math.round(settings.musicVolume * 100)}" />
        <span class="slider-val" id="pause-val-music">${Math.round(settings.musicVolume * 100)}%</span>
      </div>
    </div>
    <div class="row" style="margin-top:6px;">
      <span>INVERT Y AXIS</span>
      <label style="cursor:pointer;"><input type="checkbox" id="pause-inverty" ${settings.invertY ? 'checked' : ''} /> Inverted</label>
    </div>
    <div class="row" style="margin-top:6px;">
      <span>GAMEPAD VIBRATION</span>
      <label style="cursor:pointer;"><input type="checkbox" id="pause-vib" ${settings.gamepadVibration ? 'checked' : ''} /> Enabled</label>
    </div>
    <div class="row" style="margin-top:6px;">
      <span>DISPLAY MODE</span>
      <button class="btn" id="pause-fullscreen" style="padding:6px 12px;font-size:0.78rem;">FULLSCREEN: OFF</button>
    </div>
    <button class="btn btn-primary" id="btn-resume">RESUME COMBAT</button>
    <button class="btn" id="btn-new-seed" style="width:100%;margin-top:10px;">NEW RANDOM STAGE</button>
    <button class="btn" id="btn-quit" style="width:100%;margin-top:10px;">MAIN MENU</button>
    <div class="menu-footer">
      <span>SYSTEM DIAGNOSTIC</span>
      <span class="build-badge" id="pause-build-badge">${buildLabel}</span>
    </div>
  </div>
`;
app.appendChild(pauseOverlay);

const augmentOverlay = document.createElement('div');
augmentOverlay.className = 'overlay-screen hidden';
augmentOverlay.innerHTML = `
  <h2 class="title-logo" style="font-size:2.4rem;">STAGE CLEARED!</h2>
  <div class="subtitle">SELECT AN ARENA AUGMENT FOR THE NEXT STAGE</div>
  <div class="panel" id="augment-choices" style="display:grid;gap:10px;"></div>
`;
app.appendChild(augmentOverlay);

const endOverlay = document.createElement('div');
endOverlay.className = 'overlay-screen hidden';
endOverlay.innerHTML = `
  <h2 class="title-logo" id="end-title" style="font-size:2.4rem;">MATCH OVER</h2>
  <div class="panel" style="max-width:480px;">
    <div class="hazard-bar"></div>
    <div id="end-scores" style="margin-bottom:14px;font-size:0.9rem;"></div>
    <button class="btn btn-primary hidden" id="btn-next-stage" style="width:100%;margin-bottom:10px;background:#16a34a;">NEXT STAGE</button>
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

function syncSettingsUI(): void {
  (menuOverlay.querySelector('#rng-fov') as HTMLInputElement).value = String(settings.fov);
  menuOverlay.querySelector('#val-fov')!.textContent = `${settings.fov}°`;
  (pauseOverlay.querySelector('#pause-fov') as HTMLInputElement).value = String(settings.fov);
  pauseOverlay.querySelector('#pause-val-fov')!.textContent = `${settings.fov}°`;

  (menuOverlay.querySelector('#rng-sens') as HTMLInputElement).value = settings.mouseSensitivity.toFixed(1);
  menuOverlay.querySelector('#val-sens')!.textContent = `${settings.mouseSensitivity.toFixed(1)}x`;
  (pauseOverlay.querySelector('#pause-sens') as HTMLInputElement).value = settings.mouseSensitivity.toFixed(1);
  pauseOverlay.querySelector('#pause-val-sens')!.textContent = `${settings.mouseSensitivity.toFixed(1)}x`;

  const sfxPct = Math.round(settings.sfxVolume * 100);
  (menuOverlay.querySelector('#rng-sfx') as HTMLInputElement).value = String(sfxPct);
  menuOverlay.querySelector('#val-sfx')!.textContent = `${sfxPct}%`;
  (pauseOverlay.querySelector('#pause-sfx') as HTMLInputElement).value = String(sfxPct);
  pauseOverlay.querySelector('#pause-val-sfx')!.textContent = `${sfxPct}%`;

  const musPct = Math.round(settings.musicVolume * 100);
  (menuOverlay.querySelector('#rng-music') as HTMLInputElement).value = String(musPct);
  menuOverlay.querySelector('#val-music')!.textContent = `${musPct}%`;
  (pauseOverlay.querySelector('#pause-music') as HTMLInputElement).value = String(musPct);
  pauseOverlay.querySelector('#pause-val-music')!.textContent = `${musPct}%`;

  (menuOverlay.querySelector('#chk-inverty') as HTMLInputElement).checked = settings.invertY;
  (pauseOverlay.querySelector('#pause-inverty') as HTMLInputElement).checked = settings.invertY;
  (menuOverlay.querySelector('#chk-vib') as HTMLInputElement).checked = settings.gamepadVibration;
  (pauseOverlay.querySelector('#pause-vib') as HTMLInputElement).checked = settings.gamepadVibration;
  const ctfSel = menuOverlay.querySelector('#sel-ctf-limit') as HTMLSelectElement | null;
  if (ctfSel) ctfSel.value = String(settings.ctfLimit || 3);
  saveSettings();
}

function syncFullscreenUI(): void {
  const isFs = Boolean(document.fullscreenElement);
  const label = `FULLSCREEN: ${isFs ? 'ON' : 'OFF'}`;
  menuOverlay.querySelector('#btn-fullscreen')!.textContent = label;
  pauseOverlay.querySelector('#pause-fullscreen')!.textContent = label;
}

function toggleFullscreen(): void {
  try {
    if (!document.fullscreenElement) {
      Promise.resolve(document.documentElement.requestFullscreen?.()).catch(() => {});
    } else {
      Promise.resolve(document.exitFullscreen?.()).catch(() => {});
    }
  } catch {
    // Ignore fullscreen rejections in restricted embeds
  }
}

document.addEventListener('fullscreenchange', syncFullscreenUI);
syncFullscreenUI();

for (const fsBtn of [menuOverlay.querySelector('#btn-fullscreen'), pauseOverlay.querySelector('#pause-fullscreen')]) {
  fsBtn?.addEventListener('click', () => {
    soundEngine.playUiClick();
    toggleFullscreen();
  });
}

for (const invChk of [menuOverlay.querySelector('#chk-inverty'), pauseOverlay.querySelector('#pause-inverty')]) {
  invChk?.addEventListener('change', (e) => {
    soundEngine.playUiClick();
    settings.invertY = (e.target as HTMLInputElement).checked;
    syncSettingsUI();
  });
}

for (const vibChk of [menuOverlay.querySelector('#chk-vib'), pauseOverlay.querySelector('#pause-vib')]) {
  vibChk?.addEventListener('change', (e) => {
    soundEngine.playUiClick();
    settings.gamepadVibration = (e.target as HTMLInputElement).checked;
    syncSettingsUI();
  });
}

menuOverlay.querySelector('#sel-ctf-limit')?.addEventListener('change', (e) => {
  soundEngine.playUiClick();
  settings.ctfLimit = parseInt((e.target as HTMLSelectElement).value, 10) || 3;
  syncSettingsUI();
});

function wireSlider(selector: string, onChange: (val: number) => void): void {
  for (const el of [menuOverlay.querySelector(selector), pauseOverlay.querySelector(selector)]) {
    if (!el) continue;
    el.addEventListener('input', () => {
      onChange(parseFloat((el as HTMLInputElement).value));
      syncSettingsUI();
    });
  }
}

wireSlider('#rng-fov', (v) => { settings.fov = v; });
wireSlider('#pause-fov', (v) => { settings.fov = v; });
wireSlider('#rng-sens', (v) => { settings.mouseSensitivity = v; });
wireSlider('#pause-sens', (v) => { settings.mouseSensitivity = v; });
wireSlider('#rng-sfx', (v) => {
  settings.sfxVolume = v / 100;
  soundEngine.setVolumes(settings.sfxVolume, settings.musicVolume);
});
wireSlider('#pause-sfx', (v) => {
  settings.sfxVolume = v / 100;
  soundEngine.setVolumes(settings.sfxVolume, settings.musicVolume);
});
wireSlider('#rng-music', (v) => {
  settings.musicVolume = v / 100;
  soundEngine.setVolumes(settings.sfxVolume, settings.musicVolume);
});
wireSlider('#pause-music', (v) => {
  settings.musicVolume = v / 100;
  soundEngine.setVolumes(settings.sfxVolume, settings.musicVolume);
});

// UI Button Hover SFX
for (const container of [menuOverlay, pauseOverlay, endOverlay]) {
  container.querySelectorAll('.btn').forEach((b) => {
    b.addEventListener('mouseenter', () => soundEngine.playUiHover());
  });
}

// Wire Menu Events
menuOverlay.querySelectorAll('[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    soundEngine.playUiClick();
    menuOverlay.querySelectorAll('[data-mode]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedMode = btn.getAttribute('data-mode') as GameModeType;
    currentSeed = (menuOverlay.querySelector('#seed-input') as HTMLInputElement).value || currentSeed;
    world.initMenuShowcase(selectedMode, currentSeed);
  });
});

menuOverlay.querySelector('#btn-rand-seed')!.addEventListener('click', () => {
  soundEngine.playUiClick();
  currentSeed = randomSeedString();
  (menuOverlay.querySelector('#seed-input') as HTMLInputElement).value = currentSeed;
  world.initMenuShowcase(selectedMode, currentSeed);
});

menuOverlay.querySelector('#sel-quality')!.addEventListener('change', (e) => {
  soundEngine.playUiClick();
  settings.quality = (e.target as HTMLSelectElement).value as GameSettings['quality'];
  world.applyQuality();
});

menuOverlay.querySelector('#sel-mutator')!.addEventListener('change', (e) => {
  soundEngine.playUiClick();
  settings.mutatorPreference = (e.target as HTMLSelectElement).value as GameSettings['mutatorPreference'];
});

menuOverlay.querySelector('#btn-launch')!.addEventListener('click', () => {
  settings.quality = (menuOverlay.querySelector('#sel-quality') as HTMLSelectElement).value as GameSettings['quality'];
  settings.mobileControls = (menuOverlay.querySelector('#sel-touch') as HTMLSelectElement).value as GameSettings['mobileControls'];
  settings.mutatorPreference = (menuOverlay.querySelector('#sel-mutator') as HTMLSelectElement).value as GameSettings['mutatorPreference'];
  settings.mobileAutoFire = (menuOverlay.querySelector('#chk-autofire') as HTMLInputElement).checked;
  world.applyQuality();
  soundEngine.init();
  soundEngine.setVolumes(settings.sfxVolume, settings.musicVolume);
  soundEngine.playUiLaunch();

  const seed = (menuOverlay.querySelector('#seed-input') as HTMLInputElement).value || randomSeedString();
  currentSeed = seed;
  world.net.disconnect();
  world.startMatch(selectedMode, seed, 1);
  inGame = true;
  world.paused = false;
  menuOverlay.classList.add('hidden');
  hud.setVisible(true);
  world.input.requestPointerLock();
});

// P2P Multiplayer Lobby Wiring
const mpStatus = mpOverlay.querySelector('#mp-status') as HTMLElement;
const mpHostPane = mpOverlay.querySelector('#mp-host-pane') as HTMLElement;
const mpJoinPane = mpOverlay.querySelector('#mp-join-pane') as HTMLElement;
const mpTabHost = mpOverlay.querySelector('#mp-tab-host') as HTMLButtonElement;
const mpTabJoin = mpOverlay.querySelector('#mp-tab-join') as HTMLButtonElement;
const mpNameInput = mpOverlay.querySelector('#mp-name') as HTMLInputElement;
const mpRoster = mpOverlay.querySelector('#mp-roster') as HTMLElement;
const mpLaunchBtn = mpOverlay.querySelector('#mp-launch') as HTMLButtonElement;

function renderMpRoster(): void {
  const peers = world.net.getPeers();
  if (peers.length === 0) {
    mpRoster.textContent = 'No guests connected yet.';
    return;
  }
  mpRoster.innerHTML = peers
    .map(
      (p) =>
        `<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 0;">
          <span>${p.connected ? '🟢' : '🟡'} <b>${p.name}</b> (${p.id})</span>
          <button class="btn mp-team-toggle" data-peer="${p.id}" style="padding:2px 8px;font-size:0.72rem;">TEAM: ${p.team.toUpperCase()}</button>
        </div>`
    )
    .join('');
  mpRoster.querySelectorAll('.mp-team-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = (btn as HTMLElement).dataset.peer!;
      const cur = world.net.getPeers().find((x) => x.id === pid)?.team ?? 'blue';
      world.net.setPeerTeam(pid, cur === 'blue' ? 'red' : 'blue');
    });
  });
}

world.net.onPeersChanged = () => renderMpRoster();
world.net.onConnected = () => {
  mpStatus.textContent = 'CONNECTED TO HOST! Waiting for Host to launch match...';
};
world.net.onDisconnected = (reason) => {
  mpStatus.textContent = `Disconnected: ${reason}`;
};
world.onNetMatchStart = () => {
  soundEngine.init();
  soundEngine.setVolumes(settings.sfxVolume, settings.musicVolume);
  soundEngine.playUiLaunch();
  inGame = true;
  world.paused = false;
  menuOverlay.classList.add('hidden');
  mpOverlay.classList.add('hidden');
  hud.setVisible(true);
  world.input.requestPointerLock();
};

menuOverlay.querySelector('#btn-mp-open')!.addEventListener('click', () => {
  soundEngine.playUiClick();
  mpLaunchBtn.textContent = `LAUNCH P2P MATCH (${selectedMode.toUpperCase()})`;
  menuOverlay.classList.add('hidden');
  mpOverlay.classList.remove('hidden');
  renderMpRoster();
});

mpOverlay.querySelector('#mp-back')!.addEventListener('click', () => {
  soundEngine.playUiClick();
  mpOverlay.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
});

mpTabHost.addEventListener('click', () => {
  mpHostPane.classList.remove('hidden');
  mpJoinPane.classList.add('hidden');
  mpTabHost.classList.add('btn-primary');
  mpTabJoin.classList.remove('btn-primary');
});

mpTabJoin.addEventListener('click', () => {
  mpJoinPane.classList.remove('hidden');
  mpHostPane.classList.add('hidden');
  mpTabJoin.classList.add('btn-primary');
  mpTabHost.classList.remove('btn-primary');
});

mpNameInput.addEventListener('change', () => {
  localStorage.setItem('fc_callsign', mpNameInput.value.trim() || 'OPERATOR');
});

function readTurnConfig() {
  const urls = (mpOverlay.querySelector('#mp-turn-url') as HTMLInputElement).value.trim();
  const username = (mpOverlay.querySelector('#mp-turn-user') as HTMLInputElement).value.trim();
  const credential = (mpOverlay.querySelector('#mp-turn-pass') as HTMLInputElement).value.trim();
  localStorage.setItem('fc_turn_url', urls);
  localStorage.setItem('fc_turn_user', username);
  localStorage.setItem('fc_turn_pass', credential);
  return urls ? { urls, username, credential } : null;
}

mpOverlay.querySelector('#mp-create-invite')!.addEventListener('click', async () => {
  soundEngine.playUiClick();
  mpStatus.textContent = 'Gathering WebRTC ICE candidates...';
  try {
    const code = await world.net.createHostInvite(mpNameInput.value, readTurnConfig());
    (mpOverlay.querySelector('#mp-offer-out') as HTMLTextAreaElement).value = code;
    const st = world.net.lastIceStats;
    mpStatus.textContent = `Invite ready! (${st.host} local, ${st.srflx} public, ${st.relay} relay ICE)`;
  } catch (err) {
    mpStatus.textContent = `Error: ${(err as Error).message}`;
  }
});

mpOverlay.querySelector('#mp-copy-offer')!.addEventListener('click', () => {
  const val = (mpOverlay.querySelector('#mp-offer-out') as HTMLTextAreaElement).value;
  if (val) {
    navigator.clipboard?.writeText(val).catch(() => {});
    mpStatus.textContent = 'Invite code copied to clipboard!';
  }
});

mpOverlay.querySelector('#mp-copy-link')!.addEventListener('click', () => {
  const val = (mpOverlay.querySelector('#mp-offer-out') as HTMLTextAreaElement).value;
  if (val) {
    const url = new URL(window.location.href);
    url.searchParams.set('join', val);
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    mpStatus.textContent = 'Shareable invite link copied!';
  }
});

mpOverlay.querySelector('#mp-accept-answer')!.addEventListener('click', async () => {
  soundEngine.playUiClick();
  const ans = (mpOverlay.querySelector('#mp-answer-in') as HTMLInputElement).value;
  try {
    await world.net.acceptGuestAnswer(ans);
    (mpOverlay.querySelector('#mp-answer-in') as HTMLInputElement).value = '';
    mpStatus.textContent = 'Answer accepted — establishing P2P DataChannel...';
  } catch (err) {
    mpStatus.textContent = `Error: ${(err as Error).message}`;
  }
});

mpOverlay.querySelector('#mp-gen-answer')!.addEventListener('click', async () => {
  soundEngine.playUiClick();
  const offer = (mpOverlay.querySelector('#mp-offer-in') as HTMLTextAreaElement).value;
  mpStatus.textContent = 'Generating WebRTC Answer...';
  try {
    const ans = await world.net.joinWithOffer(offer, mpNameInput.value, readTurnConfig());
    (mpOverlay.querySelector('#mp-answer-out') as HTMLTextAreaElement).value = ans;
    const st = world.net.lastIceStats;
    mpStatus.textContent = `Answer ready! (${st.host} local, ${st.srflx} public, ${st.relay} relay ICE) — send to Host.`;
  } catch (err) {
    mpStatus.textContent = `Error: ${(err as Error).message}`;
  }
});

mpOverlay.querySelector('#mp-copy-answer')!.addEventListener('click', () => {
  const val = (mpOverlay.querySelector('#mp-answer-out') as HTMLTextAreaElement).value;
  if (val) {
    navigator.clipboard?.writeText(val).catch(() => {});
    mpStatus.textContent = 'Answer code copied! Send it to the Host.';
  }
});

mpLaunchBtn.addEventListener('click', () => {
  if (world.net.role !== 'host') {
    world.net.role = 'host';
    world.net.localId = 'host';
    world.net.localName = mpNameInput.value.trim() || 'HOST';
    world.net.localTeam = selectedMode === 'ctf' ? 'blue' : selectedMode === 'gauntlet' ? 'blue' : 'none';
  }
  settings.quality = (menuOverlay.querySelector('#sel-quality') as HTMLSelectElement).value as GameSettings['quality'];
  settings.mobileControls = (menuOverlay.querySelector('#sel-touch') as HTMLSelectElement).value as GameSettings['mobileControls'];
  settings.mutatorPreference = (menuOverlay.querySelector('#sel-mutator') as HTMLSelectElement).value as GameSettings['mutatorPreference'];
  settings.mobileAutoFire = (menuOverlay.querySelector('#chk-autofire') as HTMLInputElement).checked;
  world.applyQuality();
  soundEngine.init();
  soundEngine.setVolumes(settings.sfxVolume, settings.musicVolume);
  soundEngine.playUiLaunch();

  const seed = (menuOverlay.querySelector('#seed-input') as HTMLInputElement).value || randomSeedString();
  currentSeed = seed;
  world.launchMultiplayerMatch(selectedMode, seed, 1);
  inGame = true;
  world.paused = false;
  menuOverlay.classList.add('hidden');
  mpOverlay.classList.add('hidden');
  hud.setVisible(true);
  world.input.requestPointerLock();
});

mpOverlay.querySelector('#mp-open-room')!.addEventListener('click', async () => {
  soundEngine.playUiClick();
  mpStatus.textContent = 'Opening browser room on PeerJS cloud...';
  try {
    const code = await world.net.hostRoom(mpNameInput.value, readTurnConfig());
    (mpOverlay.querySelector('#mp-room-out') as HTMLElement).textContent = code;
    mpStatus.textContent = `Room ${code} open! Friends can join with code ${code}.`;
  } catch (err) {
    mpStatus.textContent = `Error: ${(err as Error).message}`;
  }
});

mpOverlay.querySelector('#mp-copy-room-link')!.addEventListener('click', () => {
  if (world.net.roomCode) {
    const url = new URL(window.location.href);
    url.searchParams.set('room', world.net.roomCode);
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    mpStatus.textContent = `Room ${world.net.roomCode} invite link copied!`;
  }
});

mpOverlay.querySelector('#mp-join-room')!.addEventListener('click', async () => {
  soundEngine.playUiClick();
  const code = (mpOverlay.querySelector('#mp-room-in') as HTMLInputElement).value;
  mpStatus.textContent = `Connecting to Room ${code.trim()}...`;
  try {
    await world.net.joinRoom(code, mpNameInput.value, readTurnConfig());
    mpStatus.textContent = 'CONNECTED TO HOST! Waiting for Host to launch match...';
  } catch (err) {
    mpStatus.textContent = `Error: ${(err as Error).message}`;
  }
});

const urlRoomParam = new URLSearchParams(window.location.search).get('room');
if (urlRoomParam) {
  (mpOverlay.querySelector('#mp-room-in') as HTMLInputElement).value = urlRoomParam;
  mpTabJoin.click();
  menuOverlay.classList.add('hidden');
  mpOverlay.classList.remove('hidden');
}

const urlJoinParam = new URLSearchParams(window.location.search).get('join');
if (urlJoinParam) {
  (mpOverlay.querySelector('#mp-offer-in') as HTMLTextAreaElement).value = urlJoinParam;
  mpTabJoin.click();
  menuOverlay.classList.add('hidden');
  mpOverlay.classList.remove('hidden');
}

pauseOverlay.querySelector('#btn-resume')!.addEventListener('click', () => {
  soundEngine.playUiClick();
  world.paused = false;
  pauseOverlay.classList.add('hidden');
  soundEngine.resumeMusic();
  world.input.requestPointerLock();
});

pauseOverlay.querySelector('#btn-new-seed')!.addEventListener('click', () => {
  soundEngine.playUiClick();
  world.paused = false;
  pauseOverlay.classList.add('hidden');
  currentSeed = randomSeedString();
  (menuOverlay.querySelector('#seed-input') as HTMLInputElement).value = currentSeed;
  world.startMatch(selectedMode, currentSeed, 1);
  world.input.requestPointerLock();
});

pauseOverlay.querySelector('#btn-quit')!.addEventListener('click', () => {
  soundEngine.playUiClick();
  inGame = false;
  world.paused = false;
  pauseOverlay.classList.add('hidden');
  hud.setVisible(false);
  menuOverlay.classList.remove('hidden');
  soundEngine.stopMusic();
  soundEngine.startMenuMusic(true);
  world.initMenuShowcase(selectedMode, currentSeed);
});

endOverlay.querySelector('#btn-next-stage')!.addEventListener('click', () => {
  soundEngine.playUiLaunch();
  endOverlay.classList.add('hidden');
  world.startMatch(selectedMode, world.seed, world.stage + 1);
  world.input.requestPointerLock();
});

endOverlay.querySelector('#btn-rematch')!.addEventListener('click', () => {
  soundEngine.playUiLaunch();
  endOverlay.classList.add('hidden');
  currentSeed = randomSeedString();
  (menuOverlay.querySelector('#seed-input') as HTMLInputElement).value = currentSeed;
  world.startMatch(selectedMode, currentSeed, 1);
  world.input.requestPointerLock();
});

endOverlay.querySelector('#btn-end-menu')!.addEventListener('click', () => {
  soundEngine.playUiClick();
  inGame = false;
  endOverlay.classList.add('hidden');
  hud.setVisible(false);
  menuOverlay.classList.remove('hidden');
  soundEngine.stopMusic();
  soundEngine.startMenuMusic(true);
  world.initMenuShowcase(selectedMode, currentSeed);
});

// Click canvas to re-acquire pointer lock during combat; press T for random character taunt; F11 toggles fullscreen
window.addEventListener('keydown', (e) => {
  if (e.code === 'F11') {
    e.preventDefault();
    toggleFullscreen();
    return;
  }
  if (e.code === 'KeyT' && !e.repeat && inGame && !world.paused && !world.matchOver && !world.stageCleared) {
    world.triggerPlayerTaunt();
  }
});

world.renderer.domElement.addEventListener('click', () => {
  if (inGame && !world.paused && !world.matchOver && !world.stageCleared) {
    world.input.requestPointerLock();
  }
});

let augmentChoicesShown = false;

function showAugmentChoices() {
  augmentChoicesShown = true;
  let remaining = Math.max(1, world.pendingAugmentPicks);
  const pool = [...AUGMENTS_POOL].sort(() => Math.random() - 0.5);
  const sub = augmentOverlay.querySelector('.subtitle')!;
  const container = augmentOverlay.querySelector('#augment-choices')!;

  const renderChoices = () => {
    sub.textContent =
      remaining > 1
        ? `BOSS REWARD — SELECT ${remaining} AUGMENTS (${remaining} LEFT)`
        : 'SELECT AN ARENA AUGMENT FOR THE NEXT STAGE';
    const picks = pool.slice(0, 3);
    container.innerHTML = '';
    for (const aug of picks) {
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.style.textAlign = 'left';
      btn.innerHTML = `<div style="color:#ff5a1f;font-size:1.05rem;">${aug.name}</div><div style="font-size:0.8rem;color:#cbd5e1;margin-top:4px;">${aug.description}</div>`;
      btn.addEventListener('mouseenter', () => soundEngine.playUiHover());
      btn.addEventListener('click', () => {
        soundEngine.playUiLaunch();
        aug.apply(world.player.augments);
        const idx = pool.indexOf(aug);
        if (idx >= 0) pool.splice(idx, 1);
        remaining--;
        if (remaining > 0 && pool.length > 0) {
          renderChoices();
          return;
        }
        augmentOverlay.classList.add('hidden');
        augmentChoicesShown = false;
        world.startMatch('gauntlet', world.seed, world.stage + 1);
        world.input.requestPointerLock();
      });
      container.appendChild(btn);
    }
  };

  renderChoices();
  augmentOverlay.classList.remove('hidden');
}

// Pause & release offscreen GPU buffers when app enters background (Play Console Memory Optimization)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    world.setForegroundActive(false);
    soundEngine.pauseMenuMusic();
    soundEngine.pauseMusic();
    if (inGame) world.input.exitPointerLock();
  } else {
    world.setForegroundActive(true);
    if (!inGame) {
      soundEngine.startMenuMusic(false);
    } else if (!world.paused && !world.matchOver && !world.stageCleared) {
      soundEngine.resumeMusic();
    }
    lastTime = performance.now();
  }
});

// Boot live 3D arena showcase + opening/menu theme immediately behind Main Menu
world.initMenuShowcase(selectedMode, currentSeed);
soundEngine.startMenuMusic(true);
soundEngine.prefetchRawAudio();

// Gamepad Menu Navigation Controller
let activeGpOverlay: HTMLElement | null = null;
let gpFocusIdx = 0;
let gpOverlayGrace = 0;

function handleGamepadMenus(dt: number): void {
  const overlay = !inGame
    ? menuOverlay
    : world.matchOver
      ? endOverlay
      : world.stageCleared
        ? augmentOverlay
        : world.paused
          ? pauseOverlay
          : null;

  if (!overlay || overlay.classList.contains('hidden')) {
    if (activeGpOverlay) {
      activeGpOverlay.querySelectorAll('.gp-focus').forEach((el) => el.classList.remove('gp-focus'));
      activeGpOverlay = null;
    }
    return;
  }

  const nav = world.input.pollMenu(dt);
  const items = Array.from(
    overlay.querySelectorAll<HTMLElement>('button:not(.hidden):not([disabled]), select, input[type="range"], input[type="checkbox"]')
  ).filter((el) => el.offsetParent !== null);

  if (items.length === 0) return;

  if (activeGpOverlay !== overlay) {
    activeGpOverlay?.querySelectorAll('.gp-focus').forEach((el) => el.classList.remove('gp-focus'));
    activeGpOverlay = overlay;
    gpFocusIdx = 0;
    gpOverlayGrace = 0.16;
  }
  if (gpOverlayGrace > 0) {
    gpOverlayGrace -= dt;
    items.forEach((el, idx) => el.classList.toggle('gp-focus', idx === gpFocusIdx));
    return;
  }
  gpFocusIdx = Math.max(0, Math.min(items.length - 1, gpFocusIdx));

  if (nav.up) {
    gpFocusIdx = (gpFocusIdx - 1 + items.length) % items.length;
    soundEngine.playUiHover();
  } else if (nav.down) {
    gpFocusIdx = (gpFocusIdx + 1) % items.length;
    soundEngine.playUiHover();
  }

  items.forEach((el, idx) => el.classList.toggle('gp-focus', idx === gpFocusIdx));
  const cur = items[gpFocusIdx];
  if (nav.up || nav.down) {
    cur.scrollIntoView({ block: 'nearest' });
  }

  if (nav.left || nav.right) {
    const dir = nav.right ? 1 : -1;
    if (cur instanceof HTMLInputElement && cur.type === 'range') {
      const step = parseFloat(cur.step || '1');
      const min = parseFloat(cur.min || '0');
      const max = parseFloat(cur.max || '100');
      const next = Math.max(min, Math.min(max, parseFloat(cur.value) + dir * step));
      cur.value = String(next);
      cur.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (cur instanceof HTMLSelectElement) {
      cur.selectedIndex = (cur.selectedIndex + dir + cur.options.length) % cur.options.length;
      cur.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (cur.hasAttribute('data-mode')) {
      gpFocusIdx = (gpFocusIdx + dir + items.length) % items.length;
      soundEngine.playUiHover();
      items.forEach((el, idx) => el.classList.toggle('gp-focus', idx === gpFocusIdx));
    }
  }

  if (nav.confirm) {
    soundEngine.unlockAudio();
    if (cur instanceof HTMLSelectElement) {
      cur.selectedIndex = (cur.selectedIndex + 1) % cur.options.length;
      cur.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (cur instanceof HTMLInputElement && cur.type === 'checkbox') {
      cur.checked = !cur.checked;
      cur.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      cur.click();
    }
  }

  if ((nav.back || nav.pause) && overlay === pauseOverlay) {
    (pauseOverlay.querySelector('#btn-resume') as HTMLButtonElement | null)?.click();
  }
}

// Main Loop
let lastTime = performance.now();
let stageMusicPausedByOverlay = false;
function loop(now: number) {
  requestAnimationFrame(loop);
  if (document.hidden) return;
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (!inGame) {
    stageMusicPausedByOverlay = false;
    world.updateMenuShowcase(dt);
    const gpStatusEl = menuOverlay.querySelector('#menu-gp-status');
    if (gpStatusEl) {
      const gpReady = world.input.isGamepadConnected();
      const targetText = gpReady ? '🎮 GAMEPAD READY (D-PAD / A TO SELECT)' : 'LIVE 3D ARENA PREVIEW';
      if (gpStatusEl.textContent !== targetText) {
        gpStatusEl.textContent = targetText;
        (gpStatusEl as HTMLElement).style.color = gpReady ? '#facc15' : '';
      }
    }
    handleGamepadMenus(dt);
    return;
  }

  const state = world.update(dt);
  hud.update(state);

  const shouldPauseStageMusic = world.paused || world.matchOver || world.stageCleared;
  if (shouldPauseStageMusic && !stageMusicPausedByOverlay) {
    stageMusicPausedByOverlay = true;
    soundEngine.pauseMusic();
  } else if (!shouldPauseStageMusic && stageMusicPausedByOverlay) {
    stageMusicPausedByOverlay = false;
    soundEngine.resumeMusic();
  }

  pauseOverlay.classList.toggle('hidden', !world.paused || world.matchOver || world.stageCleared);

  if (state.stageCleared && !augmentChoicesShown) {
    showAugmentChoices();
  }

  if (state.matchOver) {
    endOverlay.classList.remove('hidden');
    endOverlay.querySelector('#end-title')!.textContent = state.winnerText;
    const nextBtn = endOverlay.querySelector('#btn-next-stage') as HTMLButtonElement;
    if (state.stageWon && state.mode !== 'gauntlet') {
      nextBtn.textContent = `NEXT STAGE (STAGE ${state.stage + 1})`;
      nextBtn.classList.remove('hidden');
    } else {
      nextBtn.classList.add('hidden');
    }
    endOverlay.querySelector('#end-scores')!.innerHTML = state.scores
      .map((s) => `<div class="row"><span>${s.name}</span><span>${s.kills} K / ${s.deaths} D</span></div>`)
      .join('');
    world.input.exitPointerLock();
  }

  handleGamepadMenus(dt);
}

requestAnimationFrame(loop);

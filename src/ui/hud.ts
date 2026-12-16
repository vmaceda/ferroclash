import { InputManager } from '../engine/input';
import { HUDState } from '../modes/gameWorld';
import { WEAPON_ORDER, WEAPONS } from '../weapons/weapons';

export class HUD {
  private root: HTMLElement;
  private damageVig: HTMLElement;
  private damageDir: HTMLElement;
  private xhair: HTMLElement;
  private hydraPips: HTMLElement;
  private scopeOverlay: HTMLElement;
  private scopeRange: HTMLElement;
  private targetBar: HTMLElement;
  private targetName: HTMLElement;
  private targetFill: HTMLElement;
  private popupsLayer: HTMLElement;
  private furyBox: HTMLElement;
  private furyRankEl: HTMLElement;
  private furyFill: HTMLElement;
  private furyBadgeEl: HTMLElement;
  private radarEl: HTMLElement;
  private hitmarker: HTMLElement;
  private topBar: HTMLElement;
  private metaBar: HTMLElement;
  private bossBar: HTMLElement;
  private bossName: HTMLElement;
  private bossHpText: HTMLElement;
  private bossFill: HTMLElement;
  private announcement: HTMLElement;
  private killFeed: HTMLElement;
  private hpVal: HTMLElement;
  private armorVal: HTMLElement;
  private weaponVal: HTMLElement;
  private ammoVal: HTMLElement;
  private weaponStrip: HTMLElement;
  private mobileOverlay: HTMLElement;
  private joyKnob: HTMLElement;
  private lastHydraLoaded = -1;
  private lastPopupsHtml = '';
  private lastRadarHtml = '';
  private lastKillFeedHtml = '';
  private lastAnnouncement = '';

  constructor(parent: HTMLElement, private input: InputManager, onPause: () => void) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this.root.classList.add('hidden');
    this.root.innerHTML = `
      <div class="damage-vignette" id="hud-dmg"></div>
      <div class="hud-dmg-dir" id="hud-dmg-dir"></div>
      <div class="hud-scope hidden" id="hud-scope">
        <div class="scope-ring"></div>
        <div class="scope-lines"></div>
        <div class="scope-range" id="hud-scope-range">RANGE: --m</div>
      </div>
      <div class="crosshair" id="hud-xhair"></div>
      <div class="hydra-pips hidden" id="hud-hydra-pips"></div>
      <div class="hitmarker" id="hud-hit"></div>
      <div class="hud-target-bar hidden" id="hud-target-bar">
        <div class="hud-target-name" id="hud-target-name">TARGET</div>
        <div class="hud-target-track"><div class="hud-target-fill" id="hud-target-fill"></div></div>
      </div>
      <div class="hud-popups" id="hud-popups"></div>
      <div class="hud-radar" id="hud-radar"><div class="radar-player"></div><div id="hud-radar-blips"></div></div>
      <div class="hud-fury hidden" id="hud-fury">
        <div class="fury-rank" id="hud-fury-rank">D</div>
        <div class="fury-meta">
          <div class="fury-badge" id="hud-fury-badge">FURY</div>
          <div class="fury-track"><div class="fury-fill" id="hud-fury-fill"></div></div>
        </div>
      </div>
      <div class="hud-top-bar" id="hud-top"></div>
      <div class="hud-meta" id="hud-meta"></div>
      <div class="hud-boss-bar hidden" id="hud-boss-bar">
        <div class="hud-boss-label"><span id="hud-boss-name">OVERLORD</span><span id="hud-boss-hp">500/500</span></div>
        <div class="hud-boss-track"><div class="hud-boss-fill" id="hud-boss-fill"></div></div>
      </div>
      <div class="hud-announcement" id="hud-ann"></div>
      <div class="hud-killfeed" id="hud-kf"></div>
      <div class="hud-bottom-left">
        <div class="stat-box"><span class="stat-label">HEALTH</span><span class="stat-val" id="hud-hp" style="color:#4ade80">100</span></div>
        <div class="stat-box"><span class="stat-label">ARMOR</span><span class="stat-val" id="hud-ar" style="color:#38bdf8">50</span></div>
      </div>
      <div class="weapon-strip" id="hud-wstrip"></div>
      <div class="hud-bottom-right">
        <div class="stat-label" id="hud-wname">HYDRA-6 BARRAGE</div>
        <div class="stat-val" id="hud-ammo" style="color:#fbbf24">16</div>
      </div>
      <div id="mobile-controls" class="hidden">
        <div class="touch-zone-left" id="tz-left"></div>
        <div class="touch-zone-right" id="tz-right"></div>
        <div class="joystick-base"><div class="joystick-knob" id="joy-knob"></div></div>
        <div class="touch-btn btn-fire" id="tb-fire">FIRE</div>
        <div class="touch-btn btn-alt" id="tb-alt">ALT</div>
        <div class="touch-btn btn-jump" id="tb-jump">JUMP</div>
        <div class="touch-btn btn-dodge" id="tb-dodge">DODGE</div>
        <div class="touch-btn btn-wep" id="tb-wep">WEP ↻</div>
        <div class="touch-btn btn-pause-touch" id="tb-pause">MENU</div>
      </div>
    `;
    parent.appendChild(this.root);

    this.damageVig = this.root.querySelector('#hud-dmg')!;
    this.damageDir = this.root.querySelector('#hud-dmg-dir')!;
    this.xhair = this.root.querySelector('#hud-xhair')!;
    this.hydraPips = this.root.querySelector('#hud-hydra-pips')!;
    this.scopeOverlay = this.root.querySelector('#hud-scope')!;
    this.scopeRange = this.root.querySelector('#hud-scope-range')!;
    this.targetBar = this.root.querySelector('#hud-target-bar')!;
    this.targetName = this.root.querySelector('#hud-target-name')!;
    this.targetFill = this.root.querySelector('#hud-target-fill')!;
    this.popupsLayer = this.root.querySelector('#hud-popups')!;
    this.furyBox = this.root.querySelector('#hud-fury')!;
    this.furyRankEl = this.root.querySelector('#hud-fury-rank')!;
    this.furyFill = this.root.querySelector('#hud-fury-fill')!;
    this.furyBadgeEl = this.root.querySelector('#hud-fury-badge')!;
    this.radarEl = this.root.querySelector('#hud-radar-blips')!;
    this.hitmarker = this.root.querySelector('#hud-hit')!;
    this.topBar = this.root.querySelector('#hud-top')!;
    this.metaBar = this.root.querySelector('#hud-meta')!;
    this.bossBar = this.root.querySelector('#hud-boss-bar')!;
    this.bossName = this.root.querySelector('#hud-boss-name')!;
    this.bossHpText = this.root.querySelector('#hud-boss-hp')!;
    this.bossFill = this.root.querySelector('#hud-boss-fill')!;
    this.announcement = this.root.querySelector('#hud-ann')!;
    this.killFeed = this.root.querySelector('#hud-kf')!;
    this.hpVal = this.root.querySelector('#hud-hp')!;
    this.armorVal = this.root.querySelector('#hud-ar')!;
    this.weaponVal = this.root.querySelector('#hud-wname')!;
    this.ammoVal = this.root.querySelector('#hud-ammo')!;
    this.weaponStrip = this.root.querySelector('#hud-wstrip')!;
    this.mobileOverlay = this.root.querySelector('#mobile-controls')!;
    this.joyKnob = this.root.querySelector('#joy-knob')!;

    this.weaponStrip.innerHTML = WEAPON_ORDER.map(
      (id) => `<div class="w-slot" data-slot="${WEAPONS[id].slot}">[${WEAPONS[id].slot}] ${WEAPONS[id].shortName}</div>`
    ).join('');

    this.setupTouchEvents(onPause);
  }

  private setupTouchEvents(onPause: () => void): void {
    const tzLeft = this.root.querySelector('#tz-left') as HTMLElement;
    const tzRight = this.root.querySelector('#tz-right') as HTMLElement;
    let leftId: number | null = null;
    let leftStartX = 0;
    let leftStartY = 0;
    let rightId: number | null = null;
    let rightLastX = 0;
    let rightLastY = 0;

    tzLeft.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      leftId = t.identifier;
      leftStartX = t.clientX;
      leftStartY = t.clientY;
    }, { passive: false });

    tzLeft.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === leftId) {
          const dx = t.clientX - leftStartX;
          const dy = t.clientY - leftStartY;
          const maxR = 48;
          const dist = Math.hypot(dx, dy);
          const clamped = Math.min(maxR, dist);
          const ang = Math.atan2(dy, dx);
          const nx = dist > 4 ? (Math.cos(ang) * clamped) / maxR : 0;
          const nz = dist > 4 ? (-Math.sin(ang) * clamped) / maxR : 0;
          this.input.touchMoveX = nx;
          this.input.touchMoveZ = nz;
          this.joyKnob.style.transform = `translate(calc(-50% + ${nx * 34}px), calc(-50% + ${-nz * 34}px))`;
        }
      }
    }, { passive: false });

    const resetLeft = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === leftId) {
          leftId = null;
          this.input.touchMoveX = 0;
          this.input.touchMoveZ = 0;
          this.joyKnob.style.transform = 'translate(-50%, -50%)';
        }
      }
    };
    tzLeft.addEventListener('touchend', resetLeft);
    tzLeft.addEventListener('touchcancel', resetLeft);

    tzRight.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const t = e.changedTouches[0];
      rightId = t.identifier;
      rightLastX = t.clientX;
      rightLastY = t.clientY;
    }, { passive: false });

    tzRight.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === rightId) {
          this.input.touchLookX += t.clientX - rightLastX;
          this.input.touchLookY += t.clientY - rightLastY;
          rightLastX = t.clientX;
          rightLastY = t.clientY;
        }
      }
    }, { passive: false });

    const resetRight = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === rightId) rightId = null;
      }
    };
    tzRight.addEventListener('touchend', resetRight);
    tzRight.addEventListener('touchcancel', resetRight);

    const bindHold = (id: string, onChange: (v: boolean) => void) => {
      const el = this.root.querySelector(id)!;
      el.addEventListener('touchstart', (e) => { e.preventDefault(); onChange(true); }, { passive: false });
      el.addEventListener('touchend', (e) => { e.preventDefault(); onChange(false); }, { passive: false });
      el.addEventListener('touchcancel', () => onChange(false));
    };

    bindHold('#tb-fire', (v) => (this.input.touchFire = v));
    bindHold('#tb-alt', (v) => (this.input.touchAltFire = v));

    this.root.querySelector('#tb-jump')!.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.input.touchJump = true;
    }, { passive: false });

    this.root.querySelector('#tb-dodge')!.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.input.triggerTouchDodge();
    }, { passive: false });

    this.root.querySelector('#tb-wep')!.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.input.triggerTouchWeaponCycle(1);
    }, { passive: false });

    this.root.querySelector('#tb-pause')!.addEventListener('click', onPause);
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('hidden', !visible);
  }

  update(state: HUDState): void {
    this.hpVal.textContent = String(state.health);
    this.hpVal.style.color = state.health <= 30 ? '#ef4444' : '#4ade80';
    this.armorVal.textContent = String(state.armor);
    this.weaponVal.textContent =
      state.hydraChambered > 0
        ? `${state.weaponName} [${state.hydraChambered}/6 LOADED]`
        : state.weaponName;
    this.ammoVal.textContent = `${state.ammo} / ${state.maxAmmo}`;

    this.damageVig.style.opacity = String(Math.min(1, state.damageFlash * 2));
    this.damageDir.style.opacity = String(state.damageDirAlpha);
    this.damageDir.style.transform = `rotate(${state.damageDirAngle}rad)`;

    // Dynamic crosshair bloom, Hydra chamber pips, & Railgun scope
    this.xhair.classList.toggle('hidden', state.zoomed);
    const xScale = 1 + state.fireBloom * 0.65;
    this.xhair.style.transform = `translate(-50%, -50%) scale(${xScale.toFixed(2)})`;
    this.scopeOverlay.classList.toggle('hidden', !state.zoomed);
    if (state.zoomed) {
      this.scopeRange.textContent = state.crosshairTarget
        ? `LOCK: ${state.crosshairTarget.name} // ${state.crosshairTarget.dist}m`
        : 'VOID-PIERCER 2.5x // READY';
    }
    if (state.hydraChambered > 0) {
      this.hydraPips.classList.remove('hidden');
      if (this.lastHydraLoaded !== state.hydraChambered) {
        this.lastHydraLoaded = state.hydraChambered;
        this.hydraPips.innerHTML = Array.from({ length: 6 }, (_, i) =>
          `<span class="h-pip ${i < state.hydraChambered ? 'loaded' : ''}"></span>`
        ).join('');
      }
    } else {
      this.lastHydraLoaded = 0;
      this.hydraPips.classList.add('hidden');
    }

    // Target nameplate + HP bar under crosshair (or Hydra-6 Alt-Fire Lock-On indicator)
    if (state.hydraLockName && state.hydraLockProgress > 0) {
      const locked = state.hydraLockProgress >= 1.0;
      this.targetBar.classList.remove('hidden');
      this.targetName.textContent = locked
        ? `🎯 LOCKED: ${state.hydraLockName}`
        : `🎯 LOCKING: ${state.hydraLockName}`;
      this.targetName.style.color = locked ? '#ff4d4d' : '#facc15';
      this.targetFill.style.width = `${Math.round(Math.min(1, state.hydraLockProgress) * 100)}%`;
      this.targetFill.style.background = locked ? '#ff4d4d' : '#facc15';
    } else if (state.crosshairTarget) {
      this.targetBar.classList.remove('hidden');
      this.targetName.textContent = `${state.crosshairTarget.name} (${state.crosshairTarget.dist}m)`;
      this.targetName.style.color = '';
      const tPct = Math.max(0, Math.min(100, (state.crosshairTarget.health / Math.max(1, state.crosshairTarget.maxHealth)) * 100));
      this.targetFill.style.width = `${tPct}%`;
      this.targetFill.style.background = '';
    } else {
      this.targetBar.classList.add('hidden');
    }

    // Floating damage numbers (skip DOM write when unchanged)
    const popHtml = state.damagePopups
      .map(
        (p) =>
          `<div class="dmg-popup ${p.crit ? 'crit' : ''}" style="left:${p.x.toFixed(1)}%;top:${p.y.toFixed(1)}%;color:${p.color}">${p.text}</div>`
      )
      .join('');
    if (popHtml !== this.lastPopupsHtml) {
      this.lastPopupsHtml = popHtml;
      this.popupsLayer.innerHTML = popHtml;
    }

    // FURY / STYLE Rank meter
    if (state.furyPoints >= 8 || state.furyRank) {
      this.furyBox.classList.remove('hidden');
      this.furyRankEl.textContent = state.furyRank || 'E';
      this.furyRankEl.className = 'fury-rank ' + (state.furyRank === 'FERRO-GOD' ? 'god' : state.furyRank === 'S' ? 'rank-s' : '');
      this.furyBadgeEl.textContent = state.furyBadge || `FURY ${state.furyPoints}%`;
      this.furyFill.style.width = `${state.furyPoints}%`;
    } else {
      this.furyBox.classList.add('hidden');
    }

    // Compact Tactical Radar (skip DOM write when unchanged)
    const radarHtml = state.radarBlips
      .map((b) => {
        const px = 50 + b.dx * 44;
        const py = 50 + b.dz * 44;
        return `<span class="r-blip ${b.kind}" style="left:${px.toFixed(1)}%;top:${py.toFixed(1)}%"></span>`;
      })
      .join('');
    if (radarHtml !== this.lastRadarHtml) {
      this.lastRadarHtml = radarHtml;
      this.radarEl.innerHTML = radarHtml;
    }
    this.hitmarker.className =
      'hitmarker' +
      (state.hitMarker === 3
        ? ' crit'
        : state.hitMarker === 2
        ? ' kill'
        : state.hitMarker === 1
        ? ' hit'
        : '');

    if (state.mode === 'gauntlet') {
      this.topBar.textContent = state.extractionReady
        ? `STAGE ${state.stage} — PORTAL UNLOCKED! REACH EXIT`
        : `STAGE ${state.stage} — HOSTILES REMAINING: ${state.enemiesRemaining}`;
    } else if (state.mode === 'deathmatch') {
      const top = state.scores[0];
      this.topBar.textContent = `DEATHMATCH STG ${state.stage} // LEADER: ${top?.name ?? 'YOU'} (${top?.kills ?? 0}/${state.fragLimit})`;
    } else {
      this.topBar.textContent = `CTF STG ${state.stage} // BLUE ${state.blueScore} — ${state.redScore} RED${
        state.carryingFlag !== 'none' ? ' [CARRYING FLAG!]' : ''
      }`;
    }

    const parts = [state.themeName, state.mutatorName];
    if (state.hubProgress) parts.push(state.hubProgress);
    if (state.invulnActive) parts.push('SPAWN SHIELD');
    this.metaBar.textContent = parts.join(' // ');

    if (state.boss) {
      this.bossBar.classList.remove('hidden');
      this.bossBar.classList.toggle('phase2', state.boss.phase2);
      this.bossName.textContent = state.boss.phase2 ? `${state.boss.name} [ENRAGED]` : state.boss.name;
      this.bossHpText.textContent = `${state.boss.health}/${state.boss.maxHealth}`;
      const pct = Math.max(0, Math.min(100, (state.boss.health / Math.max(1, state.boss.maxHealth)) * 100));
      this.bossFill.style.width = `${pct}%`;
    } else {
      this.bossBar.classList.add('hidden');
    }

    if (state.announcement !== this.lastAnnouncement) {
      this.lastAnnouncement = state.announcement;
      this.announcement.textContent = state.announcement;
    }
    const kfHtml = state.killFeed
      .map((k) => `<div class="kill-item"><b>${k.killer}</b> [${k.weapon}] <b>${k.victim}</b></div>`)
      .join('');
    if (kfHtml !== this.lastKillFeedHtml) {
      this.lastKillFeedHtml = kfHtml;
      this.killFeed.innerHTML = kfHtml;
    }

    const slots = this.weaponStrip.querySelectorAll('.w-slot');
    slots.forEach((el) => {
      el.classList.toggle('active', Number(el.getAttribute('data-slot')) === state.weaponSlot);
    });

    this.mobileOverlay.classList.toggle('hidden', !state.usingTouch);
  }
}

import { GameSettings } from './types';

export interface InputState {
  moveX: number; // -1..1 (strafe)
  moveZ: number; // -1..1 (forward = +1)
  lookDeltaX: number;
  lookDeltaY: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  dodgePressed: boolean;
  dodgeDirX: number;
  dodgeDirZ: number;
  fireHeld: boolean;
  fireJustPressed: boolean;
  altFireHeld: boolean;
  altFireJustPressed: boolean;
  altFireJustReleased: boolean;
  weaponSelect: number; // -1 if none, 0..6
  weaponDelta: number;
  quickSwitch: boolean;
  scoreboardHeld: boolean;
  pausePressed: boolean;
  usingGamepad: boolean;
  usingTouch: boolean;
}

export interface GamepadMenuInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  confirm: boolean;
  back: boolean;
  pause: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private mouseButtons = new Set<number>();
  private prevMouseButtons = new Set<number>();
  private rawLookX = 0;
  private rawLookY = 0;
  private wheelDelta = 0;
  private pendingWeaponSelect = -1;
  private pendingQuickSwitch = false;
  private pendingPause = false;

  // Double-tap dodge tracking
  private lastTapTime: Record<string, number> = {};
  private pendingDodge = false;
  private pendingDodgeX = 0;
  private pendingDodgeZ = 0;

  // Gamepad tracking
  private prevGamepadButtons: boolean[] = [];
  private prevMenuButtons: boolean[] = [];
  private menuNavCooldown = 0;

  // Mobile Touch state
  public touchMoveX = 0;
  public touchMoveZ = 0;
  public touchLookX = 0;
  public touchLookY = 0;
  public touchJump = false;
  public touchDodge = false;
  public touchFire = false;
  public touchAltFire = false;
  private prevTouchFire = false;
  private prevTouchAltFire = false;
  public isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

  private canvas: HTMLElement | null = null;

  attach(canvas: HTMLElement): void {
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const code = e.code;
      this.keys.add(code);

      if (code === 'Escape') this.pendingPause = true;
      if (code === 'KeyQ') this.pendingQuickSwitch = true;

      if (code.startsWith('Digit')) {
        const idx = parseInt(code.replace('Digit', ''), 10) - 1;
        if (idx >= 0 && idx < 7) this.pendingWeaponSelect = idx;
      }

      // Double-tap WASD for UT99-style dodge
      const now = performance.now();
      if (code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD') {
        const last = this.lastTapTime[code] || 0;
        if (now - last < 240) {
          this.pendingDodge = true;
          this.pendingDodgeX = code === 'KeyD' ? 1 : code === 'KeyA' ? -1 : 0;
          this.pendingDodgeZ = code === 'KeyW' ? 1 : code === 'KeyS' ? -1 : 0;
          this.lastTapTime[code] = 0;
        } else {
          this.lastTapTime[code] = now;
        }
      }

      if (code === 'ShiftLeft' || code === 'ShiftRight') {
        this.pendingDodge = true;
        this.pendingDodgeX = 0;
        this.pendingDodgeZ = 0;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === this.canvas) {
        this.rawLookX += e.movementX;
        this.rawLookY += e.movementY;
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (document.pointerLockElement === this.canvas || e.target === this.canvas) {
        this.mouseButtons.add(e.button);
      }
    });

    window.addEventListener('mouseup', (e) => {
      this.mouseButtons.delete(e.button);
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (document.pointerLockElement === this.canvas || e.target === this.canvas) {
          this.wheelDelta += Math.sign(e.deltaY);
        }
      },
      { passive: true }
    );
  }

  requestPointerLock(): void {
    if (this.canvas && !this.isTouchDevice) {
      try {
        Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => {});
      } catch {
        // Ignore pointer lock rejections in embedded/restricted contexts
      }
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  triggerTouchDodge(): void {
    this.touchDodge = true;
  }

  triggerTouchWeaponCycle(dir: number): void {
    this.wheelDelta += dir;
  }

  rumble(durationMs = 80, weak = 0.4, strong = 0.6, enabled = true): void {
    if (!enabled) return;
    const pads = navigator.getGamepads?.();
    if (!pads) return;
    for (const pad of pads) {
      if (pad && pad.vibrationActuator) {
        pad.vibrationActuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: durationMs,
            weakMagnitude: weak,
            strongMagnitude: strong,
          })
          .catch(() => {});
      }
    }
  }

  public isGamepadConnected(): boolean {
    return this.getActiveGamepad() !== null;
  }

  private getActiveGamepad(): Gamepad | null {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    let fallback: Gamepad | null = null;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      if (!fallback) fallback = pad;
      const hasPressed = pad.buttons.some((b) => b && b.pressed);
      const hasPrimaryAxis =
        Math.abs(pad.axes[0] || 0) > 0.35 ||
        Math.abs(pad.axes[1] || 0) > 0.35 ||
        Math.abs(pad.axes[2] || 0) > 0.35 ||
        Math.abs(pad.axes[3] || 0) > 0.35;
      if (hasPressed || hasPrimaryAxis) return pad;
      if (pad.mapping === 'standard' && fallback.mapping !== 'standard') {
        fallback = pad;
      }
    }
    return fallback;
  }

  pollMenu(dt: number): GamepadMenuInput {
    const out: GamepadMenuInput = {
      up: false,
      down: false,
      left: false,
      right: false,
      confirm: false,
      back: false,
      pause: false,
    };
    if (this.menuNavCooldown > 0) this.menuNavCooldown -= dt;
    const pad = this.getActiveGamepad();
    if (!pad) return out;

    const btn = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
    const justBtn = (idx: number) => btn(idx) && !this.prevMenuButtons[idx];

    const lx = pad.axes[0] || 0;
    const ly = pad.axes[1] || 0;
    let hatY = 0;
    let hatX = 0;
    if (pad.axes.length > 9) {
      const hat = pad.axes[9];
      if (hat >= -1.05 && hat <= 1.05) {
        if (hat < -0.65 || hat > 0.85) hatY = -1;
        else if (hat > -0.15 && hat < 0.4) hatY = 1;
        if (hat > -0.65 && hat < -0.15) hatX = 1;
        else if (hat >= 0.4 && hat <= 0.85) hatX = -1;
      }
    }
    const navY = (btn(12) ? -1 : 0) + (btn(13) ? 1 : 0) + hatY + (Math.abs(ly) > 0.45 ? Math.sign(ly) : 0);
    const navX = (btn(14) ? -1 : 0) + (btn(15) ? 1 : 0) + hatX + (Math.abs(lx) > 0.45 ? Math.sign(lx) : 0);

    if ((navY !== 0 || navX !== 0) && this.menuNavCooldown <= 0) {
      if (navY < 0) out.up = true;
      if (navY > 0) out.down = true;
      if (navX < 0) out.left = true;
      if (navX > 0) out.right = true;
      this.menuNavCooldown = 0.2;
    } else if (navY === 0 && navX === 0) {
      this.menuNavCooldown = 0;
    }

    if (justBtn(0)) out.confirm = true; // A
    if (justBtn(1)) out.back = true;    // B
    if (justBtn(9)) out.pause = true;   // Start / Menu

    this.prevMenuButtons = pad.buttons.map((b) => Boolean(b?.pressed));
    return out;
  }

  poll(dt: number, settings: GameSettings): InputState {
    let moveX = 0;
    let moveZ = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ -= 1;

    let lookDeltaX = this.rawLookX * settings.mouseSensitivity * 0.0022;
    let lookDeltaY = this.rawLookY * settings.mouseSensitivity * 0.0022;
    this.rawLookX = 0;
    this.rawLookY = 0;

    let jumpHeld = this.keys.has('Space');
    let jumpPressed = this.keys.has('Space');
    let dodgePressed = this.pendingDodge;
    let dodgeDirX = this.pendingDodgeX;
    let dodgeDirZ = this.pendingDodgeZ;
    this.pendingDodge = false;

    const mouseFire = this.mouseButtons.has(0);
    const prevMouseFire = this.prevMouseButtons.has(0);
    const mouseAlt = this.mouseButtons.has(2);
    const prevMouseAlt = this.prevMouseButtons.has(2);

    let fireHeld = mouseFire;
    let fireJustPressed = mouseFire && !prevMouseFire;
    let altFireHeld = mouseAlt;
    let altFireJustPressed = mouseAlt && !prevMouseAlt;
    let altFireJustReleased = !mouseAlt && prevMouseAlt;

    this.prevMouseButtons = new Set(this.mouseButtons);

    let weaponDelta = this.wheelDelta;
    this.wheelDelta = 0;

    const weaponSelect = this.pendingWeaponSelect;
    this.pendingWeaponSelect = -1;

    const quickSwitch = this.pendingQuickSwitch;
    this.pendingQuickSwitch = false;

    let pausePressed = this.pendingPause;
    this.pendingPause = false;

    let usingGamepad = false;
    const pad = this.getActiveGamepad();
    if (pad) {
      usingGamepad = true;
      const deadzone = 0.16;
      const lx = Math.abs(pad.axes[0] || 0) > deadzone ? pad.axes[0] : 0;
      const ly = Math.abs(pad.axes[1] || 0) > deadzone ? pad.axes[1] : 0;
      const rx = Math.abs(pad.axes[2] || 0) > deadzone ? pad.axes[2] : 0;
      const ry = Math.abs(pad.axes[3] || 0) > deadzone ? pad.axes[3] : 0;

      if (Math.abs(lx) > 0.01) moveX = lx;
      if (Math.abs(ly) > 0.01) moveZ = -ly;

      // Exponential look curve for crisp Xbox stick feel
      const rxSigned = Math.sign(rx) * Math.pow(Math.abs(rx), 1.6);
      const rySigned = Math.sign(ry) * Math.pow(Math.abs(ry), 1.6);
      lookDeltaX += rxSigned * settings.gamepadSensitivity * dt * 2.8;
      lookDeltaY += rySigned * settings.gamepadSensitivity * dt * 2.1;

      const btn = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
      const justBtn = (idx: number) => btn(idx) && !this.prevGamepadButtons[idx];

      if (btn(0)) jumpHeld = true; // A
      if (justBtn(0)) jumpPressed = true;
      if (justBtn(1) || justBtn(4)) dodgePressed = true; // B or LB
      if (justBtn(3) || justBtn(5)) weaponDelta += 1; // Y or RB
      if (justBtn(14)) weaponDelta -= 1; // D-Pad Left
      if (justBtn(15)) weaponDelta += 1; // D-Pad Right
      if (justBtn(9)) pausePressed = true; // Start / Menu button pauses game

      const rt = (pad.buttons[7]?.value ?? 0) > 0.35;
      const prevRt = this.prevGamepadButtons[7] ?? false;
      const lt = (pad.buttons[6]?.value ?? 0) > 0.35;
      const prevLt = this.prevGamepadButtons[6] ?? false;

      if (rt) fireHeld = true;
      if (rt && !prevRt) fireJustPressed = true;
      if (lt) altFireHeld = true;
      if (lt && !prevLt) altFireJustPressed = true;
      if (!lt && prevLt) altFireJustReleased = true;

      this.prevGamepadButtons = pad.buttons.map((b, idx) =>
        idx === 6 || idx === 7 ? b.value > 0.35 : b.pressed
      );
    }

    // Mobile Touch merge (automatically hidden when playing with a gamepad in AUTO mode)
    const showTouch =
      settings.mobileControls === 'on' ||
      (settings.mobileControls === 'auto' && this.isTouchDevice && !usingGamepad);
    if (showTouch) {
      if (Math.abs(this.touchMoveX) > 0.05) moveX = this.touchMoveX;
      if (Math.abs(this.touchMoveZ) > 0.05) moveZ = this.touchMoveZ;
      lookDeltaX += this.touchLookX * settings.touchSensitivity * 0.0055;
      lookDeltaY += this.touchLookY * settings.touchSensitivity * 0.0045;
      this.touchLookX = 0;
      this.touchLookY = 0;

      if (this.touchJump) {
        jumpHeld = true;
        jumpPressed = true;
        this.touchJump = false;
      }
      if (this.touchDodge) {
        dodgePressed = true;
        this.touchDodge = false;
      }
      if (this.touchFire) fireHeld = true;
      if (this.touchFire && !this.prevTouchFire) fireJustPressed = true;
      if (this.touchAltFire) altFireHeld = true;
      if (this.touchAltFire && !this.prevTouchAltFire) altFireJustPressed = true;
      if (!this.touchAltFire && this.prevTouchAltFire) altFireJustReleased = true;
      this.prevTouchFire = this.touchFire;
      this.prevTouchAltFire = this.touchAltFire;
    }

    if (settings.invertY) {
      lookDeltaY = -lookDeltaY;
    }

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    return {
      moveX,
      moveZ,
      lookDeltaX,
      lookDeltaY,
      jumpPressed,
      jumpHeld,
      dodgePressed,
      dodgeDirX,
      dodgeDirZ,
      fireHeld,
      fireJustPressed,
      altFireHeld,
      altFireJustPressed,
      altFireJustReleased,
      weaponSelect,
      weaponDelta,
      quickSwitch,
      scoreboardHeld: this.keys.has('Tab'),
      pausePressed,
      usingGamepad,
      usingTouch: showTouch,
    };
  }
}

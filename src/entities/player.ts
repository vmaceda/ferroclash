import * as THREE from 'three';
import { InputState } from '../engine/input';
import { moveAndSlide } from '../engine/physics';
import { soundEngine } from '../engine/audio';
import { AABB, JumpPad, PlayerAugmentStats, Team, Teleporter, WeaponId } from '../engine/types';
import { WEAPON_ORDER, WEAPONS } from '../weapons/weapons';

export class Player {
  public pos = new THREE.Vector3(0, 1.5, 0);
  public vel = new THREE.Vector3();
  public yaw = 0;
  public pitch = 0;

  public radius = 0.55;
  public height = 1.85;
  public eyeHeight = 1.62;
  public grounded = false;
  public wallNormal: THREE.Vector3 | null = null;

  public health = 100;
  public maxHealth = 100;
  public armor = 50;
  public maxArmor = 150;
  public alive = true;
  public respawnTimer = 0;
  public team: Team = 'none';

  public overchargeTimer = 0; // 2x damage
  public velocityTimer = 0;   // 1.35x speed

  public currentWeapon: WeaponId = 'hydra';
  public prevWeapon: WeaponId = 'shredder';
  public ammo: Record<WeaponId, number> = {
    hydra: WEAPONS.hydra.startAmmo,
    shredder: WEAPONS.shredder.startAmmo,
    prism: WEAPONS.prism.startAmmo,
    cleaver: WEAPONS.cleaver.startAmmo,
    sludge: WEAPONS.sludge.startAmmo,
    railgun: WEAPONS.railgun.startAmmo,
    singularity: WEAPONS.singularity.startAmmo,
  };
  public fireCooldown = 0;
  public hydraChambered = 0;
  public hydraChargeTimer = 0;
  public zoomed = false;

  public dodgeCooldown = 0;
  public airDodgesLeft = 0;
  public invulnTimer = 0;
  public lastDamageAngle = 0;
  public lastDamageTimer = 0;
  public fovKick = 0;
  public screenShake = 0;
  public damageFlash = 0;

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private momentumGraceTimer = 0;
  private wasGrounded = false;

  public kills = 0;
  public deaths = 0;
  public killStreak = 0;
  public lastKillTime = 0;
  public multiKillCount = 0;

  public carryingFlag: Team = 'none';

  public augments: PlayerAugmentStats = {
    damageMult: 1.0,
    fireRateMult: 1.0,
    splashRadiusMult: 1.0,
    moveSpeedMult: 1.0,
    maxHealthBonus: 0,
    vampiricHeal: 0,
    airDodgeCharges: 0,
  };

  private jumpPadCooldown = 0;
  private jumpPadLaunchHorizSpeed = 0;
  private jumpPadAirLockTimer = 0;
  private teleCooldown = 0;

  resetForSpawn(pos: THREE.Vector3, yaw: number, team: Team = 'none', invulnSeconds = 0): void {
    this.pos.copy(pos);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = 0;
    this.team = team;
    this.maxHealth = 100 + this.augments.maxHealthBonus;
    this.health = this.maxHealth;
    this.armor = 50;
    this.alive = true;
    this.zoomed = false;
    this.hydraChambered = 0;
    this.carryingFlag = 'none';
    this.invulnTimer = invulnSeconds;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.momentumGraceTimer = 0;
    this.wasGrounded = false;
    for (const id of WEAPON_ORDER) {
      this.ammo[id] = Math.max(this.ammo[id], WEAPONS[id].startAmmo);
    }
  }

  switchWeapon(id: WeaponId): void {
    if (id === this.currentWeapon) return;
    this.prevWeapon = this.currentWeapon;
    this.currentWeapon = id;
    this.zoomed = false;
    this.hydraChambered = 0;
  }

  takeDamage(amount: number, knockback?: THREE.Vector3, attackerPos?: THREE.Vector3): boolean {
    if (!this.alive) return false;
    if (this.invulnTimer > 0 && amount < 900) return false;
    this.damageFlash = 0.35;
    this.screenShake = Math.min(0.6, this.screenShake + amount * 0.008);

    if (attackerPos) {
      const dx = attackerPos.x - this.pos.x;
      const dz = attackerPos.z - this.pos.z;
      const worldAngle = Math.atan2(-dx, -dz);
      this.lastDamageAngle = worldAngle - this.yaw;
      this.lastDamageTimer = 0.85;
    }

    if (knockback) {
      this.vel.add(knockback);
    }

    const armorAbsorb = Math.min(this.armor, amount * 0.6);
    this.armor -= armorAbsorb;
    const hpLoss = amount - armorAbsorb;
    this.health -= hpLoss;

    if (this.health <= 0) {
      this.health = 0;
      this.alive = false;
      this.respawnTimer = 2.6;
      this.deaths++;
      this.killStreak = 0;
      this.zoomed = false;
      return true;
    }
    return false;
  }

  update(
    dt: number,
    input: InputState,
    blocks: AABB[],
    jumpPads: JumpPad[],
    teleporters: Teleporter[],
    gravity = 26,
    mutatorSpeedMult = 1.0
  ): void {
    if (!this.alive) {
      this.respawnTimer -= dt;
      return;
    }

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.dodgeCooldown > 0) this.dodgeCooldown -= dt;
    if (this.jumpPadCooldown > 0) this.jumpPadCooldown -= dt;
    if (this.jumpPadAirLockTimer > 0) this.jumpPadAirLockTimer -= dt;
    if (this.teleCooldown > 0) this.teleCooldown -= dt;
    if (this.overchargeTimer > 0) this.overchargeTimer -= dt;
    if (this.velocityTimer > 0) this.velocityTimer -= dt;
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.lastDamageTimer > 0) this.lastDamageTimer = Math.max(0, this.lastDamageTimer - dt);
    if (this.coyoteTimer > 0) this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.momentumGraceTimer > 0) this.momentumGraceTimer = Math.max(0, this.momentumGraceTimer - dt);
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 1.4);
    this.fovKick = THREE.MathUtils.lerp(this.fovKick, 0, Math.min(1, dt * 8));
    this.screenShake = Math.max(0, this.screenShake - dt * 2.2);

    // Look
    const zoomMult = this.zoomed ? 0.45 : 1.0;
    this.yaw -= input.lookDeltaX * zoomMult;
    this.pitch = Math.max(-1.48, Math.min(1.48, this.pitch - input.lookDeltaY * zoomMult));

    // Weapon switching
    if (input.weaponSelect >= 0 && input.weaponSelect < WEAPON_ORDER.length) {
      this.switchWeapon(WEAPON_ORDER[input.weaponSelect]);
    } else if (input.weaponDelta !== 0) {
      const idx = WEAPON_ORDER.indexOf(this.currentWeapon);
      const next = (idx + Math.sign(input.weaponDelta) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
      this.switchWeapon(WEAPON_ORDER[next]);
    } else if (input.quickSwitch) {
      this.switchWeapon(this.prevWeapon);
    }

    // Forward/Right vectors on XZ plane
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    const wishDir = new THREE.Vector3()
      .addScaledVector(forward, input.moveZ)
      .addScaledVector(right, input.moveX);
    if (wishDir.lengthSq() > 1e-4) wishDir.normalize();

    const speedMult = this.augments.moveSpeedMult * mutatorSpeedMult * (this.velocityTimer > 0 ? 1.35 : 1.0);
    const maxRunSpeed = 13.8 * speedMult;

    if (input.jumpPressed) {
      this.jumpBufferTimer = 0.12;
    }

    if (this.grounded) {
      if (!this.wasGrounded && Math.hypot(this.vel.x, this.vel.z) > maxRunSpeed * 1.08) {
        this.momentumGraceTimer = 0.18;
      }
      this.coyoteTimer = 0.11;
      this.airDodgesLeft = this.augments.airDodgeCharges;
      this.jumpPadLaunchHorizSpeed = 0;
      this.jumpPadAirLockTimer = 0;

      const targetVx = wishDir.x * maxRunSpeed;
      const targetVz = wishDir.z * maxRunSpeed;
      // Preserve burst dodge/rocket-jump/pad speed during brief landing grace window
      const accel =
        this.momentumGraceTimer > 0
          ? 3.2
          : wishDir.lengthSq() > 0
            ? 19
            : 14.5;
      this.vel.x = THREE.MathUtils.lerp(this.vel.x, targetVx, Math.min(1, dt * accel));
      this.vel.z = THREE.MathUtils.lerp(this.vel.z, targetVz, Math.min(1, dt * accel));
    } else {
      const airControlScale = this.jumpPadAirLockTimer > 0 ? 0.25 : 1.0;
      const airAccel = 30 * airControlScale * dt;
      this.vel.x += wishDir.x * airAccel;
      this.vel.z += wishDir.z * airAccel;
      const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
      const airCap = Math.max(maxRunSpeed * 1.55, this.jumpPadLaunchHorizSpeed);
      if (horizSpeed > airCap) {
        const scale = airCap / horizSpeed;
        this.vel.x *= scale;
        this.vel.z *= scale;
      }
    }
    this.wasGrounded = this.grounded;

    // Coyote + Buffered Jump execution
    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.vel.y = 10.9;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
    }

    // UT99 Dodge / Wall-Kick Dodge
    if (input.dodgePressed && this.dodgeCooldown <= 0) {
      const canGroundDodge = this.grounded || this.coyoteTimer > 0;
      const canWallDodge = !this.grounded && this.wallNormal !== null;
      const canAirDodge = !this.grounded && this.airDodgesLeft > 0;

      if (canGroundDodge || canWallDodge || canAirDodge) {
        const dDir = new THREE.Vector3();
        if (Math.abs(input.dodgeDirX) > 0 || Math.abs(input.dodgeDirZ) > 0) {
          dDir.addScaledVector(forward, input.dodgeDirZ).addScaledVector(right, input.dodgeDirX);
        } else if (wishDir.lengthSq() > 0.01) {
          dDir.copy(wishDir);
        } else if (canWallDodge && this.wallNormal) {
          dDir.copy(this.wallNormal);
        } else {
          dDir.copy(forward);
        }
        dDir.normalize();

        const dodgeImpulse = 21.8 * speedMult;
        this.vel.x = dDir.x * dodgeImpulse;
        this.vel.z = dDir.z * dodgeImpulse;
        this.vel.y = Math.max(this.vel.y, canWallDodge ? 7.6 : 6.4);
        this.grounded = false;
        this.coyoteTimer = 0;
        this.dodgeCooldown = 0.55;
        this.fovKick = 7.5;
        if (canAirDodge && !canWallDodge) this.airDodgesLeft--;
        soundEngine.playDodge();
      }
    }

    // Dynamic Gravity
    this.vel.y -= gravity * dt;

    // Move & Slide
    const res = moveAndSlide(this.pos, this.vel, this.radius, this.height, dt, blocks);
    this.grounded = res.grounded;
    this.wallNormal = res.wallNormal;

    // Jump Pads
    if (this.jumpPadCooldown <= 0) {
      for (const jp of jumpPads) {
        const dist = Math.hypot(this.pos.x - jp.position.x, this.pos.z - jp.position.z);
        if (dist < jp.radius && Math.abs(this.pos.y - jp.position.y) < 1.8) {
          this.vel.copy(jp.velocity);
          this.jumpPadLaunchHorizSpeed = Math.hypot(jp.velocity.x, jp.velocity.z);
          this.jumpPadAirLockTimer = 0.28;
          this.grounded = false;
          this.jumpPadCooldown = 0.4;
          this.fovKick = 11;
          soundEngine.playJumpPad();
          break;
        }
      }
    }

    // Teleporters
    if (this.teleCooldown <= 0) {
      for (const tp of teleporters) {
        if (this.pos.distanceTo(tp.position) < tp.radius) {
          this.pos.copy(tp.destination);
          this.teleCooldown = 1.0;
          this.fovKick = 12;
          soundEngine.playTeleporter();
          break;
        }
      }
    }
  }

  getEyePosition(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.pos.y + this.eyeHeight, this.pos.z);
  }

  getLookDirection(): THREE.Vector3 {
    const dir = new THREE.Vector3(0, 0, -1);
    dir.applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    return dir.normalize();
  }
}

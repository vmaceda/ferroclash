import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WeaponId } from '../engine/types';
import { WEAPON_ORDER, WEAPONS } from './weapons';

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cyl = (r: number, len: number, x: number, y: number, z: number) =>
  new THREE.CylinderGeometry(r, r, len, 10).rotateX(Math.PI / 2).translate(x, y, z);

function weaponParts(id: WeaponId): [THREE.BufferGeometry[], THREE.BufferGeometry[]] {
  switch (id) {
    case 'hydra':
      // Honeycomb 6-tube rocket pod
      return [
        [box(0.18, 0.14, 0.36, 0, 0.02, -0.08), box(0.06, 0.12, 0.07, 0, -0.09, 0.06)],
        [
          cyl(0.022, 0.05, -0.05, 0.05, -0.27),
          cyl(0.022, 0.05, 0.05, 0.05, -0.27),
          cyl(0.022, 0.05, 0, 0.02, -0.27),
          cyl(0.022, 0.05, -0.05, -0.01, -0.27),
          cyl(0.022, 0.05, 0.05, -0.01, -0.27),
          box(0.19, 0.02, 0.22, 0, 0.09, -0.08),
        ],
      ];
    case 'shredder':
      // Heavy twin-barrel flak shredder
      return [
        [
          cyl(0.042, 0.44, -0.04, 0.02, -0.15),
          cyl(0.042, 0.44, 0.04, 0.02, -0.15),
          box(0.14, 0.12, 0.24, 0, -0.03, 0.06),
          box(0.06, 0.12, 0.06, 0, -0.12, 0.1),
        ],
        [box(0.15, 0.025, 0.08, 0, 0.065, -0.06), box(0.15, 0.025, 0.08, 0, 0.065, -0.22)],
      ];
    case 'prism':
      // Energy lance with glowing accelerator rings
      return [
        [
          box(0.08, 0.09, 0.42, 0, 0, -0.08),
          box(0.05, 0.11, 0.06, 0, -0.08, 0.07),
          cyl(0.025, 0.14, 0, 0, -0.32),
        ],
        [
          new THREE.TorusGeometry(0.05, 0.012, 6, 16).translate(0, 0, -0.22),
          new THREE.TorusGeometry(0.05, 0.012, 6, 16).translate(0, 0, -0.30),
          box(0.02, 0.02, 0.34, 0, 0.055, -0.06),
        ],
      ];
    case 'cleaver':
      // Sawblade disc launcher with mounted serrated disc
      return [
        [
          box(0.12, 0.08, 0.36, 0, 0, -0.06),
          cyl(0.05, 0.12, 0, 0.06, 0.04),
          box(0.05, 0.11, 0.06, 0, -0.08, 0.06),
        ],
        [
          new THREE.CylinderGeometry(0.115, 0.115, 0.016, 14).translate(0, 0.055, -0.19),
          box(0.13, 0.02, 0.02, 0, 0.05, 0.08),
        ],
      ];
    case 'sludge':
      // Pressurized bio-canister lobber
      return [
        [
          cyl(0.062, 0.32, 0, 0.01, -0.1),
          box(0.05, 0.11, 0.06, 0, -0.08, 0.06),
          box(0.1, 0.08, 0.16, 0, 0.01, 0.04),
        ],
        [
          new THREE.CylinderGeometry(0.048, 0.048, 0.16, 10).rotateX(Math.PI / 2).translate(0, 0.06, -0.05),
          new THREE.TorusGeometry(0.068, 0.01, 6, 18).translate(0, 0.01, -0.24),
        ],
      ];
    case 'railgun':
      // Long dual-rail sniper with floating crystal
      return [
        [
          box(0.075, 0.08, 0.58, 0, 0, -0.15),
          box(0.05, 0.12, 0.07, 0, -0.09, 0.08),
          box(0.03, 0.05, 0.18, 0, 0.065, 0.02),
        ],
        [
          box(0.014, 0.014, 0.52, 0.042, 0.02, -0.17),
          box(0.014, 0.014, 0.52, -0.042, 0.02, -0.17),
          new THREE.OctahedronGeometry(0.032).translate(0, 0.1, 0.02),
        ],
      ];
    case 'singularity':
      // Caged torus-knot black hole cannon
      return [
        [
          box(0.11, 0.11, 0.28, 0, 0, -0.02),
          cyl(0.05, 0.12, 0, 0.01, -0.2),
          box(0.05, 0.11, 0.06, 0, -0.08, 0.06),
        ],
        [
          new THREE.TorusKnotGeometry(0.038, 0.013, 24, 5).translate(0, 0.01, -0.29),
          new THREE.TorusGeometry(0.065, 0.01, 6, 18).translate(0, 0.01, -0.27),
        ],
      ];
  }
}

export class WeaponViewmodel {
  public group = new THREE.Group();
  private models = new Map<WeaponId, THREE.Group>();
  private glowMats = new Map<WeaponId, THREE.MeshBasicMaterial>();
  private currentId: WeaponId = 'hydra';
  private muzzleLight: THREE.PointLight;

  private recoil = 0;
  private raise = 0;
  private flashTimer = 0;
  private bobPhase = 0;
  private swayX = 0;
  private swayY = 0;

  constructor(camera: THREE.Camera) {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.42,
      metalness: 0.6,
    });

    for (const id of WEAPON_ORDER) {
      const def = WEAPONS[id];
      const [bodyParts, glowParts] = weaponParts(id);
      const bodyGeo = mergeGeometries(bodyParts.map((g) => g.toNonIndexed()));
      const glowGeo = mergeGeometries(glowParts.map((g) => g.toNonIndexed()));
      const glowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(def.color).multiplyScalar(1.6),
        toneMapped: false,
      });

      const g = new THREE.Group();
      if (bodyGeo) g.add(new THREE.Mesh(bodyGeo, bodyMat));
      if (glowGeo) g.add(new THREE.Mesh(glowGeo, glowMat));
      g.visible = id === this.currentId;
      this.group.add(g);
      this.models.set(id, g);
      this.glowMats.set(id, glowMat);
    }

    this.muzzleLight = new THREE.PointLight(0xffaa44, 0, 10);
    this.muzzleLight.position.set(0, 0.1, -0.7);
    this.group.add(this.muzzleLight);

    this.group.position.set(0.26, -0.24, -0.45);
    camera.add(this.group);
  }

  setWeapon(id: WeaponId): void {
    this.models.get(this.currentId)!.visible = false;
    this.currentId = id;
    this.models.get(id)!.visible = true;
    this.muzzleLight.color.setHex(WEAPONS[id].color);
    this.raise = 1.0;
    this.recoil = 0.08;
  }

  triggerFire(heavy = false): void {
    this.recoil = heavy ? 0.24 : 0.13;
    this.flashTimer = 0.07;
    this.muzzleLight.intensity = heavy ? 7.5 : 4.2;
  }

  update(
    dt: number,
    moveSpeed: number,
    grounded: boolean,
    zoomed: boolean,
    lookDeltaX = 0,
    lookDeltaY = 0
  ): void {
    this.group.visible = !zoomed;
    if (moveSpeed > 0.5 && grounded) {
      this.bobPhase += dt * Math.min(18, moveSpeed * 1.15);
    } else {
      this.bobPhase += dt * 1.5;
    }

    this.recoil = Math.max(0, this.recoil - dt * 1.15);
    this.raise = Math.max(0, this.raise - dt * 4.8);
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.muzzleLight.intensity = 0;
    }

    this.swayX = THREE.MathUtils.lerp(this.swayX, Math.max(-0.04, Math.min(0.04, -lookDeltaX * 0.25)), Math.min(1, dt * 12));
    this.swayY = THREE.MathUtils.lerp(this.swayY, Math.max(-0.04, Math.min(0.04, -lookDeltaY * 0.25)), Math.min(1, dt * 12));

    const bobX = Math.cos(this.bobPhase * 0.5) * (grounded && moveSpeed > 1 ? 0.016 : 0.003);
    const bobY = Math.sin(this.bobPhase) * (grounded && moveSpeed > 1 ? 0.014 : 0.003);

    this.group.position.set(
      0.26 + bobX + this.swayX,
      -0.24 + bobY + this.swayY - this.raise * 0.18 - this.recoil * 0.1,
      -0.45 + this.recoil * 0.65
    );
    this.group.rotation.x = this.recoil * 0.85 - this.raise * 0.4;
    this.group.rotation.y = this.swayX * 1.4;
  }
}

import * as THREE from 'three';
import { WeaponId } from '../engine/types';
import { WEAPONS } from './weapons';
import { getWeaponSpriteTexture } from './weaponSprites';

export class WeaponViewmodel {
  public group = new THREE.Group();
  private spriteMesh: THREE.Mesh;
  private spriteMat: THREE.MeshBasicMaterial;
  private flashMesh: THREE.Mesh;
  private flashMat: THREE.MeshBasicMaterial;
  private muzzleLight: THREE.PointLight;

  private recoil = 0;
  private raise = 0;
  private flashTimer = 0;
  private bobPhase = 0;
  private swayX = 0;
  private swayY = 0;

  constructor(camera: THREE.Camera) {
    this.spriteMat = new THREE.MeshBasicMaterial({
      map: getWeaponSpriteTexture('hydra'),
      transparent: true,
      alphaTest: 0.08,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.spriteMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.68), this.spriteMat);
    this.spriteMesh.renderOrder = 999;
    this.group.add(this.spriteMesh);

    // Muzzle flash star sprite
    const fc = document.createElement('canvas');
    fc.width = 128;
    fc.height = 128;
    const fctx = fc.getContext('2d')!;
    const fg = fctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    fg.addColorStop(0, '#ffffff');
    fg.addColorStop(0.35, '#fde047');
    fg.addColorStop(0.7, '#ff5a1f');
    fg.addColorStop(1, 'rgba(255,90,31,0)');
    fctx.fillStyle = fg;
    fctx.beginPath();
    fctx.arc(64, 64, 60, 0, Math.PI * 2);
    fctx.fill();

    const fTex = new THREE.CanvasTexture(fc);
    fTex.colorSpace = THREE.SRGBColorSpace;
    this.flashMat = new THREE.MeshBasicMaterial({
      map: fTex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    });
    this.flashMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), this.flashMat);
    this.flashMesh.position.set(-0.02, 0.14, -0.02);
    this.flashMesh.renderOrder = 998;
    this.flashMesh.visible = false;
    this.group.add(this.flashMesh);

    this.muzzleLight = new THREE.PointLight(0xffaa44, 0, 10);
    this.muzzleLight.position.set(0, 0.1, -0.7);
    this.group.add(this.muzzleLight);

    this.group.position.set(0.14, -0.22, -0.58);
    camera.add(this.group);
  }

  setWeapon(id: WeaponId): void {
    this.spriteMat.map = getWeaponSpriteTexture(id);
    this.spriteMat.needsUpdate = true;
    this.muzzleLight.color.setHex(WEAPONS[id].color);
    this.flashMat.color.setHex(WEAPONS[id].color);
    this.raise = 1.0;
    this.recoil = 0.08;
  }

  triggerFire(heavy = false): void {
    this.recoil = heavy ? 0.24 : 0.14;
    this.flashTimer = 0.075;
    this.muzzleLight.intensity = heavy ? 7.5 : 4.2;
    this.flashMesh.visible = true;
    this.flashMesh.rotation.z = Math.random() * Math.PI * 2;
    this.flashMesh.scale.setScalar(heavy ? 1.35 : 0.95);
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

    this.recoil = Math.max(0, this.recoil - dt * 1.25);
    this.raise = Math.max(0, this.raise - dt * 5.0);
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.muzzleLight.intensity = 0;
        this.flashMesh.visible = false;
      }
    }

    this.swayX = THREE.MathUtils.lerp(this.swayX, Math.max(-0.04, Math.min(0.04, -lookDeltaX * 0.22)), Math.min(1, dt * 12));
    this.swayY = THREE.MathUtils.lerp(this.swayY, Math.max(-0.04, Math.min(0.04, -lookDeltaY * 0.22)), Math.min(1, dt * 12));

    const bobX = Math.cos(this.bobPhase * 0.5) * (grounded && moveSpeed > 1 ? 0.022 : 0.004);
    const bobY = Math.sin(this.bobPhase) * (grounded && moveSpeed > 1 ? 0.018 : 0.004);

    this.group.position.set(
      0.14 + bobX + this.swayX,
      -0.22 + bobY + this.swayY - this.raise * 0.24 - this.recoil * 0.18,
      -0.58 + this.recoil * 0.22
    );
  }
}

import * as THREE from 'three';
import { WeaponId } from '../engine/types';
import { WEAPONS } from './weapons';

export class WeaponViewmodel {
  public group = new THREE.Group();
  private gunMesh: THREE.Group;
  private barrelMesh: THREE.Mesh;
  private coreMesh: THREE.Mesh;
  private muzzleLight: THREE.PointLight;
  private recoil = 0;
  private flashTimer = 0;
  private bobPhase = 0;

  constructor(camera: THREE.Camera) {
    this.gunMesh = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x262b36,
      roughness: 0.45,
      metalness: 0.75,
    });
    const barrelMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.35,
      metalness: 0.85,
    });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.55), bodyMat);
    this.gunMesh.add(body);

    this.barrelMesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.42), barrelMat);
    this.barrelMesh.position.set(0, 0.04, -0.35);
    this.gunMesh.add(this.barrelMesh);

    this.coreMesh = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.06, 0.28), coreMat);
    this.coreMesh.position.set(0, 0.06, -0.1);
    this.gunMesh.add(this.coreMesh);

    this.muzzleLight = new THREE.PointLight(0xffaa44, 0, 8);
    this.muzzleLight.position.set(0, 0.1, -0.65);
    this.gunMesh.add(this.muzzleLight);

    this.gunMesh.position.set(0.28, -0.26, -0.5);
    this.group.add(this.gunMesh);
    camera.add(this.group);
  }

  setWeapon(id: WeaponId): void {
    const def = WEAPONS[id];
    (this.coreMesh.material as THREE.MeshBasicMaterial).color.setHex(def.color);
    this.muzzleLight.color.setHex(def.color);
    this.recoil = 0.14;
  }

  triggerFire(heavy = false): void {
    this.recoil = heavy ? 0.22 : 0.12;
    this.flashTimer = 0.06;
    this.muzzleLight.intensity = heavy ? 6.0 : 3.5;
  }

  update(dt: number, moveSpeed: number, grounded: boolean, zoomed: boolean): void {
    this.group.visible = !zoomed;
    if (moveSpeed > 0.5 && grounded) {
      this.bobPhase += dt * Math.min(18, moveSpeed * 1.15);
    } else {
      this.bobPhase += dt * 1.5;
    }

    this.recoil = Math.max(0, this.recoil - dt * 1.1);
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.muzzleLight.intensity = 0;
    }

    const bobX = Math.cos(this.bobPhase * 0.5) * (grounded && moveSpeed > 1 ? 0.018 : 0.003);
    const bobY = Math.sin(this.bobPhase) * (grounded && moveSpeed > 1 ? 0.016 : 0.003);

    this.gunMesh.position.set(0.28 + bobX, -0.26 + bobY - this.recoil * 0.15, -0.5 + this.recoil);
    this.gunMesh.rotation.x = this.recoil * 0.9;
  }
}

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WeaponId } from '../engine/types';
import { WEAPONS } from './weapons';
import { getWeaponSpriteTexture } from './weaponSprites';

export class WeaponViewmodel {
  public group = new THREE.Group();
  private spriteMesh: THREE.Mesh;
  private spriteMat: THREE.MeshBasicMaterial;
  private modelGroup = new THREE.Group();
  private weaponModels = new Map<WeaponId, THREE.Object3D>();
  private sawbladeNode?: THREE.Object3D;
  private singularityHalo?: THREE.Object3D;
  private singularityCore?: THREE.Object3D;
  private prismCrystal?: THREE.Object3D;
  private currentWeapon: WeaponId = 'hydra';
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

    this.modelGroup.visible = false;
    this.group.add(this.modelGroup);
    this.loadWeaponsModel();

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

    const viewmodelFillLight = new THREE.PointLight(0xe2e8f0, 1.35, 3.0);
    viewmodelFillLight.position.set(-0.25, 0.35, 0.35);
    this.group.add(viewmodelFillLight);

    this.group.position.set(0.14, -0.22, -0.58);
    camera.add(this.group);
  }

  private loadWeaponsModel(): void {
    const loader = new GLTFLoader();
    loader.load(
      './models/weapons.glb?v=20261210_3',
      (gltf) => {
        const root = gltf.scene;
        const ids: WeaponId[] = ['hydra', 'shredder', 'prism', 'cleaver', 'sludge', 'railgun', 'singularity'];
        for (const id of ids) {
          const node = root.getObjectByName(`weapon_${id}`);
          if (node) {
            node.position.set(0.11, 0.03, 0.05);
            node.rotation.set(0.02, 0.1, 0);
            node.scale.setScalar(0.84);
            node.visible = false;
            node.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                child.frustumCulled = false;
              }
            });
            if (id === 'cleaver') this.sawbladeNode = node.getObjectByName('C_Sawblade');
            if (id === 'singularity') {
              this.singularityHalo = node.getObjectByName('X_Halo');
              this.singularityCore = node.getObjectByName('X_BlackHole');
            }
            if (id === 'prism') this.prismCrystal = node.getObjectByName('P_Crystal');
            this.modelGroup.add(node);
            this.weaponModels.set(id, node);
          }
        }
        this.syncWeaponVisual();
      },
      undefined,
      (err) => {
        console.warn('Failed to load weapons.glb, using sprite fallback:', err);
      }
    );
  }

  private syncWeaponVisual(): void {
    const activeModel = this.weaponModels.get(this.currentWeapon);
    const use3D = Boolean(activeModel);
    this.modelGroup.visible = use3D;
    this.spriteMesh.visible = !use3D;

    for (const [id, node] of this.weaponModels.entries()) {
      node.visible = id === this.currentWeapon;
    }

    if (use3D) {
      const muzzleZ = this.currentWeapon === 'railgun' ? -0.54 : -0.45;
      this.flashMesh.position.set(0.01, 0.02, muzzleZ);
    } else {
      this.flashMesh.position.set(-0.02, 0.14, -0.02);
    }
  }

  setWeapon(id: WeaponId): void {
    this.currentWeapon = id;
    this.spriteMat.map = getWeaponSpriteTexture(id);
    this.spriteMat.needsUpdate = true;
    this.muzzleLight.color.setHex(WEAPONS[id].color);
    this.flashMat.color.setHex(WEAPONS[id].color);
    this.raise = 1.0;
    this.recoil = 0.08;
    this.syncWeaponVisual();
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

    if (this.sawbladeNode && this.currentWeapon === 'cleaver') {
      this.sawbladeNode.rotation.x += dt * (8 + this.recoil * 40);
    }
    if (this.singularityHalo && this.currentWeapon === 'singularity') {
      this.singularityHalo.rotation.z += dt * 4.5;
      this.singularityHalo.rotation.y += dt * 2.2;
      if (this.singularityCore) {
        const pulse = 1.0 + Math.sin(this.bobPhase * 2) * 0.08;
        this.singularityCore.scale.setScalar(pulse);
      }
    }
    if (this.prismCrystal && this.currentWeapon === 'prism') {
      this.prismCrystal.rotation.y += dt * 2.5;
    }

    this.group.position.set(
      0.14 + bobX + this.swayX,
      -0.22 + bobY + this.swayY - this.raise * 0.24 - this.recoil * 0.18,
      -0.58 + this.recoil * 0.22
    );
  }
}

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createPomMaterial } from '../engine/pomMaterial';
import { WeaponId } from '../engine/types';
import { WEAPONS } from './weapons';
import { getWeaponSpriteTexture } from './weaponSprites';

let cachedWeaponPomMat: THREE.MeshStandardMaterial | null = null;
function getWeaponPomMaterial(): THREE.MeshStandardMaterial {
  if (cachedWeaponPomMat) return cachedWeaponPomMat;
  const v = '?v=20261214_1';
  cachedWeaponPomMat = createPomMaterial({
    albedoUrl: `./textures/weapons/albedo.png${v}`,
    normalUrl: `./textures/weapons/normal.png${v}`,
    ormUrl: `./textures/weapons/orm.png${v}`,
    depthUrl: `./textures/weapons/depth.png${v}`,
    emissiveUrl: `./textures/weapons/emissive.png${v}`,
    flipY: false,
    pomScale: 0.009,
    pomClamp: 0.0065,
    aoMapIntensity: 0.72,
    emissiveIntensity: 1.5,
  });
  return cachedWeaponPomMat;
}

export class WeaponViewmodel {
  public group = new THREE.Group();
  private spriteMesh: THREE.Mesh;
  private spriteMat: THREE.MeshBasicMaterial;
  private modelGroup = new THREE.Group();
  private weaponModels = new Map<WeaponId, THREE.Object3D>();
  private sawbladeNode?: THREE.Object3D;
  private cleaverHopper?: THREE.Object3D;
  private cleaverRailSlide?: THREE.Object3D;
  private hydraRotor?: THREE.Object3D;
  private hydraBarrelSlide?: THREE.Object3D;
  private shredderSlide?: THREE.Object3D;
  private shredderDrum?: THREE.Object3D;
  private prismClaws: THREE.Object3D[] = [];
  private prismCrystal?: THREE.Object3D;
  private sludgeTank?: THREE.Object3D;
  private sludgeNozzle?: THREE.Object3D;
  private railSlide?: THREE.Object3D;
  private railCore?: THREE.Object3D;
  private singularityHalo?: THREE.Object3D;
  private singularityCore?: THREE.Object3D;
  private singularityForkTop?: THREE.Object3D;
  private singularityForkBot?: THREE.Object3D;
  private currentWeapon: WeaponId = 'hydra';
  private flashMesh: THREE.Mesh;
  private flashMat: THREE.MeshBasicMaterial;
  private muzzleLight: THREE.PointLight;

  // Damped spring physics state
  private recoil = 0;
  private recoilZ = 0;
  private recoilZVel = 0;
  private pitchKick = 0;
  private pitchKickVel = 0;
  private rollTilt = 0;
  private landDip = 0;
  private landDipVel = 0;
  private wasGrounded = true;
  private equipAnim = 0;
  private hydraRotorAngle = 0;
  private hydraRotorTarget = 0;
  private shredderDrumAngle = 0;
  private mechPulse = 0;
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
      './models/weapons.glb?v=20261214_5',
      (gltf) => {
        const root = gltf.scene;
        const pomMat = getWeaponPomMaterial();
        const ids: WeaponId[] = ['hydra', 'shredder', 'prism', 'cleaver', 'sludge', 'railgun', 'singularity'];
        for (const id of ids) {
          const node = root.getObjectByName(`weapon_${id}`);
          if (node) {
            node.position.set(0.11, 0.03, 0.05);
            node.rotation.set(0.02, Math.PI + 0.1, 0);
            node.scale.setScalar(0.84);
            node.visible = false;
            node.traverse((child) => {
              if (child instanceof THREE.Mesh) {
                child.frustumCulled = false;
                const origMat = Array.isArray(child.material) ? child.material[0] : child.material;
                const matName = (origMat?.name || '').toLowerCase();
                if (!/(emissive|glass|blackhole)/.test(matName)) {
                  child.material = pomMat;
                }
              }
            });
            if (id === 'hydra') {
              this.hydraRotor = node.getObjectByName('H_RotorGroup');
              this.hydraBarrelSlide = node.getObjectByName('H_BarrelSlide');
            }
            if (id === 'shredder') {
              this.shredderSlide = node.getObjectByName('S_BarrelSlide');
              this.shredderDrum = node.getObjectByName('S_DrumGroup');
            }
            if (id === 'prism') {
              this.prismCrystal = node.getObjectByName('P_Crystal');
              this.prismClaws = [0, 1, 2]
                .map((i) => node.getObjectByName(`P_Claw_${i}`))
                .filter((c): c is THREE.Object3D => Boolean(c));
            }
            if (id === 'cleaver') {
              this.sawbladeNode = node.getObjectByName('C_Sawblade');
              this.cleaverHopper = node.getObjectByName('C_HopperTop');
              this.cleaverRailSlide = node.getObjectByName('C_RailSlide');
            }
            if (id === 'sludge') {
              this.sludgeTank = node.getObjectByName('L_BioTank');
              this.sludgeNozzle = node.getObjectByName('L_NozzleSlide');
            }
            if (id === 'railgun') {
              this.railSlide = node.getObjectByName('R_RailSlide');
              this.railCore = node.getObjectByName('R_CoreGlow');
            }
            if (id === 'singularity') {
              this.singularityHalo = node.getObjectByName('X_Halo');
              this.singularityCore = node.getObjectByName('X_BlackHole');
              this.singularityForkTop = node.getObjectByName('X_ForkTop');
              this.singularityForkBot = node.getObjectByName('X_ForkBot');
            }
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
    this.equipAnim = 1.0;
    this.recoilZ = 0.03;
    this.pitchKick = -0.14;
    this.syncWeaponVisual();
  }

  triggerChamberClick(count: number): void {
    this.hydraRotorTarget = count * (Math.PI / 3);
    this.recoilZVel += 0.45;
    this.pitchKickVel += 0.7;
  }

  getMuzzleWorldPos(): THREE.Vector3 {
    this.group.updateWorldMatrix(true, true);
    const out = new THREE.Vector3();
    this.flashMesh.getWorldPosition(out);
    return out;
  }

  triggerFire(heavy = false): void {
    this.recoil = heavy ? 1.0 : 0.65;
    this.mechPulse = 1.0;
    this.recoilZVel += heavy ? 2.6 : 1.75;
    this.pitchKickVel += heavy ? 3.8 : 2.3;
    if (this.currentWeapon === 'hydra') {
      this.hydraRotorTarget += Math.PI / 3;
    } else if (this.currentWeapon === 'shredder') {
      this.shredderDrumAngle += Math.PI / 4;
    }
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
    lookDeltaY = 0,
    strafeInput = 0,
    velY = 0,
    hydraChambered = 0
  ): void {
    this.group.visible = !zoomed;
    if (moveSpeed > 0.5 && grounded) {
      this.bobPhase += dt * Math.min(18, moveSpeed * 1.15);
    } else {
      this.bobPhase += dt * 1.5;
    }

    // Landing dip impulse
    if (grounded && !this.wasGrounded) {
      this.landDipVel -= Math.min(2.2, Math.abs(velY) * 0.14);
    }
    this.wasGrounded = grounded;

    // Damped harmonic springs for snappy weapon feel
    const stepSpring = (pos: number, vel: number, k: number, damp: number): [number, number] => {
      const accel = -k * pos - damp * vel;
      const nv = vel + accel * dt;
      return [pos + nv * dt, nv];
    };
    [this.recoilZ, this.recoilZVel] = stepSpring(this.recoilZ, this.recoilZVel, 220, 22);
    [this.pitchKick, this.pitchKickVel] = stepSpring(this.pitchKick, this.pitchKickVel, 200, 20);
    [this.landDip, this.landDipVel] = stepSpring(this.landDip, this.landDipVel, 160, 18);

    this.recoil = Math.max(0, this.recoil - dt * 3.5);
    this.mechPulse = Math.max(0, this.mechPulse - dt * 3.2);
    this.equipAnim = Math.max(0, this.equipAnim - dt * 4.5);
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.muzzleLight.intensity = 0;
        this.flashMesh.visible = false;
      }
    }

    this.swayX = THREE.MathUtils.lerp(this.swayX, Math.max(-0.045, Math.min(0.045, -lookDeltaX * 0.25)), Math.min(1, dt * 12));
    this.swayY = THREE.MathUtils.lerp(this.swayY, Math.max(-0.045, Math.min(0.045, -lookDeltaY * 0.25)), Math.min(1, dt * 12));
    this.rollTilt = THREE.MathUtils.lerp(this.rollTilt, -strafeInput * 0.065, Math.min(1, dt * 10));

    const bobX = Math.cos(this.bobPhase * 0.5) * (grounded && moveSpeed > 1 ? 0.022 : 0.004);
    const bobY = Math.sin(this.bobPhase) * (grounded && moveSpeed > 1 ? 0.018 : 0.004);

    // Per-weapon mechanical animations
    if (this.currentWeapon === 'hydra') {
      if (this.hydraRotor) {
        this.hydraRotorAngle = THREE.MathUtils.lerp(this.hydraRotorAngle, this.hydraRotorTarget, Math.min(1, dt * 16));
        this.hydraRotor.rotation.z = this.hydraRotorAngle;
      }
      if (this.hydraBarrelSlide) {
        const shudder = hydraChambered > 0 ? Math.sin(this.bobPhase * 12) * 0.004 : 0;
        this.hydraBarrelSlide.position.z = -this.mechPulse * 0.055 + shudder;
      }
    } else if (this.currentWeapon === 'shredder') {
      if (this.shredderSlide) {
        this.shredderSlide.position.z = -this.mechPulse * 0.06;
      }
      if (this.shredderDrum) {
        this.shredderDrum.rotation.x = THREE.MathUtils.lerp(this.shredderDrum.rotation.x, this.shredderDrumAngle, Math.min(1, dt * 14));
      }
    } else if (this.currentWeapon === 'prism') {
      if (this.prismCrystal) {
        this.prismCrystal.rotation.z += dt * (2.5 + this.mechPulse * 14);
        this.prismCrystal.scale.setScalar(1 + this.mechPulse * 0.25);
      }
      this.prismClaws.forEach((claw, idx) => {
        const ang = (idx / 3) * Math.PI * 2 + Math.PI / 2;
        const flare = this.mechPulse * 0.28;
        claw.rotation.x = Math.sin(ang) * flare;
        claw.rotation.y = -Math.cos(ang) * flare;
      });
    } else if (this.currentWeapon === 'cleaver') {
      if (this.sawbladeNode) {
        this.sawbladeNode.rotation.x += dt * (10 + this.mechPulse * 45);
      }
      if (this.cleaverHopper) {
        this.cleaverHopper.rotation.y += dt * (1.2 + this.mechPulse * 10);
      }
      if (this.cleaverRailSlide) {
        this.cleaverRailSlide.position.z = -this.mechPulse * 0.045;
      }
    } else if (this.currentWeapon === 'sludge') {
      if (this.sludgeTank) {
        const sw = 1.0 + Math.sin(this.bobPhase * 2) * 0.04 + this.mechPulse * 0.14;
        this.sludgeTank.scale.set(sw, sw, 1);
      }
      if (this.sludgeNozzle) {
        this.sludgeNozzle.position.z = -this.mechPulse * 0.055;
      }
    } else if (this.currentWeapon === 'railgun') {
      if (this.railSlide) {
        this.railSlide.position.z = -this.mechPulse * 0.07;
      }
      if (this.railCore) {
        this.railCore.scale.setScalar(1 + this.mechPulse * 0.35);
      }
    } else if (this.currentWeapon === 'singularity') {
      if (this.singularityHalo) {
        this.singularityHalo.rotation.z += dt * (4.5 + this.mechPulse * 16);
        this.singularityHalo.rotation.y += dt * 2.2;
      }
      if (this.singularityCore) {
        const pulse = 1.0 + Math.sin(this.bobPhase * 2.5) * 0.10 + this.mechPulse * 0.3;
        this.singularityCore.scale.setScalar(pulse);
      }
      if (this.singularityForkTop && this.singularityForkBot) {
        const spread = this.mechPulse * 0.032;
        this.singularityForkTop.position.y = 0.108 + spread;
        this.singularityForkBot.position.y = -0.088 - spread;
      }
    }

    const equipDrop = this.equipAnim * 0.22;
    this.group.position.set(
      0.14 + bobX + this.swayX,
      -0.22 + bobY + this.swayY + this.landDip - equipDrop,
      -0.58 + this.recoilZ
    );
    this.group.rotation.set(
      this.pitchKick - this.equipAnim * 0.45,
      0,
      this.rollTilt
    );
  }
}

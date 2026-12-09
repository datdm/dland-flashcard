import * as THREE from "three";
import { BattleSkillType } from "@/types/battle";

export type FighterAnimState =
  | "idle"
  | "jab_punch"
  | "power_hook"
  | "front_kick"
  | "roundhouse_kick"
  | "dragon_kick"
  | "hit"
  | "miss"
  | "ko"
  | "victory";

export interface FighterPalette {
  giPrimary: number;
  giTrim: number;
  sash: number;
  accentGlow: number;
  hair: number;
  skin: number;
  boot: number;
  emblemChar: string;
}

export const PLAYER1_PALETTE: FighterPalette = {
  giPrimary: 0xf6efe7, // crisp ivory martial gi
  giTrim: 0xc81e45, // LearnD crimson trim
  sash: 0xb91c1c, // crimson obi sash
  accentGlow: 0xff3b5c, // kinetic punch/kick aura
  hair: 0x1a1d24,
  skin: 0xf0c29e,
  boot: 0x1f2430,
  emblemChar: "炎",
};

export const PLAYER2_PALETTE: FighterPalette = {
  giPrimary: 0x1b2434, // deep indigo-slate gi
  giTrim: 0x2563eb, // cobalt blue trim
  sash: 0x1d4ed8, // cobalt sash
  accentGlow: 0x38bdf8, // cyan-blue strike aura
  hair: 0x2a1f1b,
  skin: 0xedc09a,
  boot: 0x111827,
  emblemChar: "雷",
};

function createGiCanvasTexture(
  baseHex: number,
  trimHex: number,
  emblemChar: string
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  const baseColor = `#${baseHex.toString(16).padStart(6, "0")}`;
  const trimColor = `#${trimHex.toString(16).padStart(6, "0")}`;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle woven sashiko cotton texture
  ctx.strokeStyle = "rgba(128, 128, 128, 0.08)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 256; i += 6) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }

  // Diagonal martial collar wrap
  ctx.strokeStyle = trimColor;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(76, 0);
  ctx.lineTo(148, 140);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(180, 0);
  ctx.lineTo(128, 108);
  ctx.stroke();

  // Emblem seal on back/chest
  ctx.save();
  ctx.beginPath();
  ctx.arc(128, 178, 34, 0, Math.PI * 2);
  ctx.fillStyle = trimColor;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#f5d08a";
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 36px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(emblemChar, 128, 180);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, "rgba(10, 12, 18, 0.52)");
  grad.addColorStop(0.55, "rgba(10, 12, 18, 0.24)");
  grad.addColorStop(1, "rgba(10, 12, 18, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export class ArticulatedFighter {
  public readonly root: THREE.Group;
  public readonly slot: 1 | 2;
  public readonly homeX: number;
  public readonly facingSign: number; // +1 faces +X (P1), -1 faces -X (P2)

  // Articulated rig pivots
  private readonly bodyPivot: THREE.Group;
  private readonly torsoPivot: THREE.Group;
  private readonly headPivot: THREE.Group;
  private readonly tailLeft: THREE.Mesh;
  private readonly tailRight: THREE.Mesh;

  private readonly shoulderL: THREE.Group;
  private readonly elbowL: THREE.Group;
  private readonly shoulderR: THREE.Group;
  private readonly elbowR: THREE.Group;

  private readonly hipL: THREE.Group;
  private readonly kneeL: THREE.Group;
  private readonly hipR: THREE.Group;
  private readonly kneeR: THREE.Group;

  private readonly gloveMatL: THREE.MeshStandardMaterial;
  private readonly gloveMatR: THREE.MeshStandardMaterial;
  private readonly bootGlowMatL: THREE.MeshStandardMaterial;
  private readonly bootGlowMatR: THREE.MeshStandardMaterial;
  private readonly giMat: THREE.MeshStandardMaterial;
  private readonly contactShadow: THREE.Mesh;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  // Animation state
  private anim: FighterAnimState = "idle";
  private animTime = 0;
  private animDuration = 0.65;
  private phaseOffset: number;
  private hitFlashTimer = 0;
  private baseEmissiveIntensity = 0.15;

  constructor(slot: 1 | 2, homeX: number, palette: FighterPalette, castShadow: boolean) {
    this.slot = slot;
    this.homeX = homeX;
    this.facingSign = slot === 1 ? 1 : -1;
    this.phaseOffset = slot === 1 ? 0 : 1.7;

    this.root = new THREE.Group();
    this.root.position.set(homeX, 0, 0);
    // Face opponent along X axis (local +Z points toward opponent)
    this.root.rotation.y = slot === 1 ? Math.PI / 2 : -Math.PI / 2;

    const giTexture = createGiCanvasTexture(
      palette.giPrimary,
      palette.giTrim,
      palette.emblemChar
    );
    const shadowTex = createContactShadowTexture();
    this.disposables.push(giTexture, shadowTex);

    this.giMat = new THREE.MeshStandardMaterial({
      map: giTexture,
      roughness: 0.78,
      metalness: 0.04,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: palette.giPrimary,
      roughness: 0.82,
      metalness: 0.03,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: palette.giTrim,
      roughness: 0.48,
      metalness: 0.15,
    });
    const sashMat = new THREE.MeshStandardMaterial({
      color: palette.sash,
      roughness: 0.55,
      metalness: 0.12,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: palette.skin,
      roughness: 0.62,
      metalness: 0.02,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: palette.hair,
      roughness: 0.52,
      metalness: 0.12,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: 0x111318,
      roughness: 0.2,
      metalness: 0.3,
    });
    const bootMat = new THREE.MeshStandardMaterial({
      color: palette.boot,
      roughness: 0.42,
      metalness: 0.25,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xe8b959,
      roughness: 0.28,
      metalness: 0.78,
    });

    this.gloveMatL = new THREE.MeshStandardMaterial({
      color: palette.giTrim,
      emissive: palette.accentGlow,
      emissiveIntensity: this.baseEmissiveIntensity,
      roughness: 0.36,
      metalness: 0.22,
    });
    this.gloveMatR = this.gloveMatL.clone();

    this.bootGlowMatL = new THREE.MeshStandardMaterial({
      color: palette.giTrim,
      emissive: palette.accentGlow,
      emissiveIntensity: this.baseEmissiveIntensity,
      roughness: 0.35,
      metalness: 0.35,
    });
    this.bootGlowMatR = this.bootGlowMatL.clone();

    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });

    this.disposables.push(
      this.giMat,
      pantsMat,
      trimMat,
      sashMat,
      skinMat,
      hairMat,
      eyeMat,
      bootMat,
      goldMat,
      this.gloveMatL,
      this.gloveMatR,
      this.bootGlowMatL,
      this.bootGlowMatR,
      shadowMat
    );

    const addShadowFlag = (m: THREE.Mesh) => {
      m.castShadow = castShadow;
      m.receiveShadow = castShadow;
      return m;
    };

    // Soft grounded contact shadow
    const shadowGeo = new THREE.PlaneGeometry(1.75, 1.75);
    this.disposables.push(shadowGeo);
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.012;
    this.root.add(this.contactShadow);

    // Body pivot at pelvis height (y = 0.96 so feet rest cleanly at y = 0)
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.set(0, 0.96, 0);
    this.root.add(this.bodyPivot);

    // Pelvis & Obi sash
    const pelvisGeo = new THREE.BoxGeometry(0.48, 0.22, 0.3);
    const sashGeo = new THREE.BoxGeometry(0.52, 0.11, 0.34);
    const knotGeo = new THREE.BoxGeometry(0.14, 0.12, 0.08);
    const skirtGeo = new THREE.BoxGeometry(0.52, 0.24, 0.32);
    this.disposables.push(pelvisGeo, sashGeo, knotGeo, skirtGeo);

    const pelvis = addShadowFlag(new THREE.Mesh(pelvisGeo, pantsMat));
    this.bodyPivot.add(pelvis);

    const obi = addShadowFlag(new THREE.Mesh(sashGeo, sashMat));
    obi.position.set(0, 0.11, 0);
    this.bodyPivot.add(obi);

    const knot = addShadowFlag(new THREE.Mesh(knotGeo, goldMat));
    knot.position.set(0, 0.1, 0.18);
    this.bodyPivot.add(knot);

    const giSkirt = addShadowFlag(new THREE.Mesh(skirtGeo, this.giMat));
    giSkirt.position.set(0, -0.05, 0);
    this.bodyPivot.add(giSkirt);

    // Torso pivot
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.14, 0);
    this.bodyPivot.add(this.torsoPivot);

    const chestGeo = new THREE.BoxGeometry(0.56, 0.58, 0.34);
    const shoulderPadGeo = new THREE.BoxGeometry(0.68, 0.16, 0.34);
    const lapelGeo = new THREE.BoxGeometry(0.14, 0.32, 0.06);
    this.disposables.push(chestGeo, shoulderPadGeo, lapelGeo);

    const chest = addShadowFlag(new THREE.Mesh(chestGeo, this.giMat));
    chest.position.set(0, 0.3, 0);
    this.torsoPivot.add(chest);

    const shoulderBar = addShadowFlag(new THREE.Mesh(shoulderPadGeo, trimMat));
    shoulderBar.position.set(0, 0.54, 0);
    this.torsoPivot.add(shoulderBar);

    const chestV = addShadowFlag(new THREE.Mesh(lapelGeo, skinMat));
    chestV.position.set(0, 0.44, 0.16);
    this.torsoPivot.add(chestV);

    // Head pivot
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.64, 0);
    this.torsoPivot.add(this.headPivot);

    const neckGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.12, 10);
    const headGeo = new THREE.SphereGeometry(0.21, 18, 16);
    const hairCapGeo = new THREE.SphereGeometry(0.222, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
    const spikeGeo = new THREE.ConeGeometry(0.065, 0.18, 6);
    const headbandGeo = new THREE.TorusGeometry(0.215, 0.028, 8, 24);
    const tailGeo = new THREE.BoxGeometry(0.045, 0.28, 0.016);
    const eyeGeo = new THREE.BoxGeometry(0.055, 0.026, 0.02);
    const browGeo = new THREE.BoxGeometry(0.07, 0.02, 0.024);

    this.disposables.push(
      neckGeo,
      headGeo,
      hairCapGeo,
      spikeGeo,
      headbandGeo,
      tailGeo,
      eyeGeo,
      browGeo
    );

    const neck = addShadowFlag(new THREE.Mesh(neckGeo, skinMat));
    neck.position.y = 0.03;
    this.headPivot.add(neck);

    const head = addShadowFlag(new THREE.Mesh(headGeo, skinMat));
    head.position.y = 0.22;
    this.headPivot.add(head);

    const hairCap = addShadowFlag(new THREE.Mesh(hairCapGeo, hairMat));
    hairCap.position.y = 0.24;
    this.headPivot.add(hairCap);

    // Stylized martial hair spikes
    const spikeOffsets: Array<[number, number, number, number, number]> = [
      [0, 0.44, -0.06, -0.35, 0],
      [-0.1, 0.42, -0.08, -0.45, 0.3],
      [0.1, 0.42, -0.08, -0.45, -0.3],
      [0, 0.41, 0.08, 0.35, 0],
    ];
    spikeOffsets.forEach(([x, y, z, rx, rz]) => {
      const sp = addShadowFlag(new THREE.Mesh(spikeGeo, hairMat));
      sp.position.set(x, y, z);
      sp.rotation.set(rx, 0, rz);
      this.headPivot.add(sp);
    });

    // Headband (Hachimaki) + gold emblem + fluttering tails
    const headband = addShadowFlag(new THREE.Mesh(headbandGeo, trimMat));
    headband.position.y = 0.28;
    headband.rotation.x = Math.PI / 2;
    this.headPivot.add(headband);

    const foreheadPlate = addShadowFlag(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.025), goldMat));
    this.disposables.push(foreheadPlate.geometry);
    foreheadPlate.position.set(0, 0.28, 0.215);
    this.headPivot.add(foreheadPlate);

    this.tailLeft = addShadowFlag(new THREE.Mesh(tailGeo, trimMat));
    this.tailLeft.position.set(-0.04, 0.2, -0.25);
    this.tailLeft.rotation.set(0.35, 0, 0.16);
    this.headPivot.add(this.tailLeft);

    this.tailRight = addShadowFlag(new THREE.Mesh(tailGeo, trimMat));
    this.tailRight.position.set(0.04, 0.2, -0.25);
    this.tailRight.rotation.set(0.45, 0, -0.18);
    this.headPivot.add(this.tailRight);

    // Determined eyes & angled brows
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.072, 0.22, 0.195);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.072, 0.22, 0.195);
    const browL = new THREE.Mesh(browGeo, hairMat);
    browL.position.set(-0.072, 0.252, 0.198);
    browL.rotation.z = -0.18;
    const browR = new THREE.Mesh(browGeo, hairMat);
    browR.position.set(0.072, 0.252, 0.198);
    browR.rotation.z = 0.18;
    this.headPivot.add(eyeL, eyeR, browL, browR);

    // Helper to build articulated arm
    const upperArmGeo = new THREE.CapsuleGeometry(0.085, 0.22, 6, 10);
    const sleeveGeo = new THREE.CylinderGeometry(0.105, 0.115, 0.22, 10);
    const forearmGeo = new THREE.CapsuleGeometry(0.075, 0.22, 6, 10);
    const wristWrapGeo = new THREE.CylinderGeometry(0.085, 0.082, 0.11, 10);
    const fistGeo = new THREE.BoxGeometry(0.16, 0.15, 0.17);
    this.disposables.push(upperArmGeo, sleeveGeo, forearmGeo, wristWrapGeo, fistGeo);

    const buildArm = (side: -1 | 1, gloveMat: THREE.MeshStandardMaterial) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.36, 0.52, 0);
      this.torsoPivot.add(shoulder);

      const sleeve = addShadowFlag(new THREE.Mesh(sleeveGeo, this.giMat));
      sleeve.position.y = -0.09;
      shoulder.add(sleeve);

      const upper = addShadowFlag(new THREE.Mesh(upperArmGeo, skinMat));
      upper.position.y = -0.16;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.32, 0);
      shoulder.add(elbow);

      const forearm = addShadowFlag(new THREE.Mesh(forearmGeo, skinMat));
      forearm.position.y = -0.13;
      elbow.add(forearm);

      const wrap = addShadowFlag(new THREE.Mesh(wristWrapGeo, gloveMat));
      wrap.position.y = -0.22;
      elbow.add(wrap);

      const fist = addShadowFlag(new THREE.Mesh(fistGeo, gloveMat));
      fist.position.set(0, -0.32, 0.02);
      elbow.add(fist);

      return { shoulder, elbow };
    };

    const leftArm = buildArm(-1, this.gloveMatL);
    const rightArm = buildArm(1, this.gloveMatR);
    this.shoulderL = leftArm.shoulder;
    this.elbowL = leftArm.elbow;
    this.shoulderR = rightArm.shoulder;
    this.elbowR = rightArm.elbow;

    // Helper to build articulated leg
    const thighGeo = new THREE.CapsuleGeometry(0.115, 0.28, 6, 10);
    const shinGeo = new THREE.CapsuleGeometry(0.095, 0.28, 6, 10);
    const shinGuardGeo = new THREE.BoxGeometry(0.12, 0.24, 0.08);
    const footGeo = new THREE.BoxGeometry(0.17, 0.11, 0.3);
    this.disposables.push(thighGeo, shinGeo, shinGuardGeo, footGeo);

    const buildLeg = (side: -1 | 1, glowMat: THREE.MeshStandardMaterial) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.16, -0.06, 0);
      this.bodyPivot.add(hip);

      const thigh = addShadowFlag(new THREE.Mesh(thighGeo, pantsMat));
      thigh.position.y = -0.21;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.44, 0);
      hip.add(knee);

      const shin = addShadowFlag(new THREE.Mesh(shinGeo, pantsMat));
      shin.position.y = -0.2;
      knee.add(shin);

      const guard = addShadowFlag(new THREE.Mesh(shinGuardGeo, glowMat));
      guard.position.set(0, -0.22, 0.08);
      knee.add(guard);

      const foot = addShadowFlag(new THREE.Mesh(footGeo, bootMat));
      foot.position.set(0, -0.4, 0.07);
      knee.add(foot);

      return { hip, knee };
    };

    const leftLeg = buildLeg(-1, this.bootGlowMatL);
    const rightLeg = buildLeg(1, this.bootGlowMatR);
    this.hipL = leftLeg.hip;
    this.kneeL = leftLeg.knee;
    this.hipR = rightLeg.hip;
    this.kneeR = rightLeg.knee;
  }

  public triggerSkill(skill: BattleSkillType): void {
    this.anim = skill;
    this.animTime = 0;
    this.animDuration =
      skill === "dragon_kick"
        ? 0.82
        : skill === "roundhouse_kick"
        ? 0.72
        : skill === "power_hook"
        ? 0.68
        : 0.62;
  }

  public triggerHit(): void {
    if (this.anim === "ko") return;
    this.anim = "hit";
    this.animTime = 0;
    this.animDuration = 0.52;
    this.hitFlashTimer = 0.24;
  }

  public triggerMiss(): void {
    if (this.anim === "ko" || this.anim === "victory") return;
    this.anim = "miss";
    this.animTime = 0;
    this.animDuration = 0.42;
  }

  public triggerKO(): void {
    this.anim = "ko";
    this.animTime = 0;
    this.animDuration = 1.1;
    this.hitFlashTimer = 0.35;
  }

  public triggerVictory(): void {
    this.anim = "victory";
    this.animTime = 0;
    this.animDuration = 10;
  }

  public resetToIdle(): void {
    this.anim = "idle";
    this.animTime = 0;
    this.hitFlashTimer = 0;
    this.root.position.set(this.homeX, 0, 0);
  }

  public update(dt: number, elapsed: number): void {
    this.animTime += dt;
    const t = elapsed + this.phaseOffset;

    // Return transient animations cleanly back to idle
    if (
      this.anim !== "idle" &&
      this.anim !== "ko" &&
      this.anim !== "victory" &&
      this.animTime >= this.animDuration
    ) {
      this.anim = "idle";
      this.animTime = 0;
    }

    // Target pose variables (damped cleanly each frame)
    let rootX = this.homeX;
    let bodyY = 0.96 + Math.sin(t * 3.4) * 0.032;
    let bodyRotX = 0.06;
    let bodyRotY = this.slot === 1 ? -0.18 : 0.18; // classic martial stance angle
    let bodyRotZ = 0;

    let torsoRotX = 0.08;
    let torsoRotY = 0.12;
    let headRotX = -0.05;
    let headRotY = -0.1;

    // Default martial arts boxing/karate guard
    let shLX = -1.05 + Math.sin(t * 3.4) * 0.06;
    let shLY = 0.22;
    let shLZ = 0.18;
    let elLX = -1.35;

    let shRX = -0.88 - Math.sin(t * 3.4) * 0.06;
    let shRY = -0.22;
    let shRZ = -0.18;
    let elRX = -1.48;

    let hipLX = -0.24;
    let hipLZ = 0.06;
    let kneeLX = 0.42;

    let hipRX = 0.22;
    let hipRZ = -0.06;
    let kneeRX = 0.35;

    let gloveGlowL = this.baseEmissiveIntensity;
    let gloveGlowR = this.baseEmissiveIntensity;
    let bootGlowL = this.baseEmissiveIntensity;
    let bootGlowR = this.baseEmissiveIntensity;

    const p = Math.min(1, this.animTime / Math.max(0.01, this.animDuration));

    if (this.anim === "jab_punch") {
      // Fast forward dash + crisp right cross punch
      const lunge = Math.sin(Math.min(1, p * 1.25) * Math.PI);
      const strike = p > 0.16 && p < 0.65 ? Math.sin(((p - 0.16) / 0.49) * Math.PI) : 0;
      rootX = this.homeX + this.facingSign * lunge * 1.55;
      bodyY = 0.92 + lunge * 0.06;
      torsoRotY = -0.75 * strike;
      torsoRotX = 0.26 * strike;
      shRX = -1.58 * strike - 0.88 * (1 - strike);
      elRX = -0.08 * strike - 1.48 * (1 - strike);
      shLX = -0.6;
      elLX = -1.7;
      hipLX = -0.45 * lunge;
      kneeLX = 0.55 * lunge + 0.25;
      hipRX = 0.52 * lunge;
      gloveGlowR = 0.2 + strike * 2.2;
    } else if (this.anim === "power_hook") {
      // Heavy wind-up + wide crimson/cobalt power hook
      const lunge = Math.sin(Math.min(1, p * 1.15) * Math.PI);
      const windup = p < 0.25 ? p / 0.25 : 0;
      const swing = p >= 0.22 && p <= 0.72 ? Math.sin(((p - 0.22) / 0.5) * Math.PI) : 0;
      rootX = this.homeX + this.facingSign * lunge * 1.65;
      bodyY = 0.89 + swing * 0.1;
      torsoRotY = windup * 0.75 - swing * 1.15;
      torsoRotX = 0.3 * swing;
      shLX = -1.45 * swing - 0.9 * (1 - swing);
      shLZ = 0.85 * swing + 0.18;
      elLX = -0.55 * swing - 1.3 * (1 - swing);
      shRX = -0.7;
      elRX = -1.6;
      gloveGlowL = 0.25 + swing * 2.8;
    } else if (this.anim === "front_kick") {
      // Dash + chambered snapping front kick (Mae Geri)
      const lunge = Math.sin(Math.min(1, p * 1.15) * Math.PI);
      const kick = p > 0.18 && p < 0.7 ? Math.sin(((p - 0.18) / 0.52) * Math.PI) : 0;
      rootX = this.homeX + this.facingSign * lunge * 1.45;
      bodyY = 0.98 + kick * 0.08;
      bodyRotX = -0.28 * kick;
      torsoRotY = 0.25 * kick;
      hipRX = -1.65 * kick + 0.15 * (1 - kick);
      kneeRX = 0.08 * kick + 0.35 * (1 - kick);
      hipLX = 0.12;
      kneeLX = 0.18;
      shLX = -0.55;
      elLX = -1.55;
      shRX = -0.45;
      elRX = -1.45;
      bootGlowR = 0.2 + kick * 2.5;
    } else if (this.anim === "roundhouse_kick") {
      // Dynamic spinning roundhouse kick (Mawashi Geri)
      const lunge = Math.sin(Math.min(1, p * 1.1) * Math.PI);
      const kick = p > 0.2 && p < 0.75 ? Math.sin(((p - 0.2) / 0.55) * Math.PI) : 0;
      rootX = this.homeX + this.facingSign * lunge * 1.55;
      bodyY = 1.02 + kick * 0.18;
      bodyRotY = (this.slot === 1 ? -0.18 : 0.18) + p * Math.PI * 2;
      bodyRotZ = -0.45 * kick;
      hipRX = -1.45 * kick;
      hipRZ = -0.65 * kick;
      kneeRX = 0.12 * kick + 0.3 * (1 - kick);
      shLX = -1.1;
      shLZ = 0.65 * kick + 0.2;
      shRX = -1.1;
      shRZ = -0.65 * kick - 0.2;
      bootGlowR = 0.25 + kick * 3.0;
    } else if (this.anim === "dragon_kick") {
      // Signature leaping flying dragon kick!
      const arc = Math.sin(Math.min(1, p * 1.05) * Math.PI);
      const strike = p > 0.22 && p < 0.76 ? Math.sin(((p - 0.22) / 0.54) * Math.PI) : 0;
      rootX = this.homeX + this.facingSign * arc * 1.72;
      bodyY = 0.98 + arc * 0.82;
      bodyRotX = -0.35 * strike;
      bodyRotY = (this.slot === 1 ? -0.18 : 0.18) + strike * 0.55;
      hipRX = -1.72 * strike;
      kneeRX = 0.05;
      hipLX = -0.85 * arc;
      kneeLX = 1.35 * arc;
      shLX = -2.1 * strike;
      shRX = 0.65 * strike;
      elLX = -0.35;
      elRX = -0.45;
      bootGlowR = 0.3 + strike * 3.6;
      gloveGlowL = 0.2 + strike * 1.8;
    } else if (this.anim === "hit") {
      // Recoil knockback + stagger
      const recoil = Math.sin(p * Math.PI);
      rootX = this.homeX - this.facingSign * recoil * 0.55;
      bodyY = 0.94 - recoil * 0.06;
      bodyRotX = -0.32 * recoil;
      torsoRotX = -0.38 * recoil;
      headRotX = -0.35 * recoil;
      shLX = -0.25;
      shLZ = 0.7 * recoil + 0.2;
      elLX = -0.6;
      shRX = -0.25;
      shRZ = -0.7 * recoil - 0.2;
      elRX = -0.6;
    } else if (this.anim === "miss") {
      // Quick off-balance flinch
      const wobble = Math.sin(p * Math.PI * 2);
      bodyRotZ = wobble * 0.18;
      headRotY = wobble * 0.32;
      bodyY = 0.93;
    } else if (this.anim === "ko") {
      // Dramatic collapse back onto the dojo mat
      const fall = Math.min(1, p * 1.45);
      const easeOut = 1 - Math.pow(1 - fall, 3);
      rootX = this.homeX - this.facingSign * easeOut * 0.85;
      bodyY = 0.96 - easeOut * 0.76;
      bodyRotX = -easeOut * (Math.PI / 2 - 0.08);
      torsoRotX = -0.1 * easeOut;
      shLX = -0.3;
      shLZ = 0.85 * easeOut;
      elLX = -0.25;
      shRX = -0.3;
      shRZ = -0.85 * easeOut;
      elRX = -0.25;
      hipLX = 0.18 * easeOut;
      kneeLX = 0.25 * easeOut;
      hipRX = -0.12 * easeOut;
      kneeRX = 0.2 * easeOut;
    } else if (this.anim === "victory") {
      // Triumphant fist raise
      const pulse = Math.sin(t * 4.2) * 0.06;
      bodyY = 0.98 + Math.abs(Math.sin(t * 3.0)) * 0.08;
      torsoRotY = 0;
      shRX = -2.85 + pulse;
      shRZ = -0.22;
      elRX = -0.2;
      shLX = -0.45;
      shLZ = 0.35;
      elLX = -1.2;
      gloveGlowR = 1.6 + Math.sin(t * 6) * 0.4;
    }

    // Smooth exponential damping for responsive yet fluid motion
    const speed = this.anim === "idle" ? 10 : 18;
    this.root.position.x = THREE.MathUtils.damp(this.root.position.x, rootX, speed, dt);
    this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, bodyY, speed, dt);
    this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, bodyRotX, speed, dt);
    // For roundhouse spin, assign directly when spinning
    if (this.anim === "roundhouse_kick") {
      this.bodyPivot.rotation.y = bodyRotY;
    } else {
      this.bodyPivot.rotation.y = THREE.MathUtils.damp(this.bodyPivot.rotation.y, bodyRotY, speed, dt);
    }
    this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, bodyRotZ, speed, dt);

    this.torsoPivot.rotation.x = THREE.MathUtils.damp(this.torsoPivot.rotation.x, torsoRotX, speed, dt);
    this.torsoPivot.rotation.y = THREE.MathUtils.damp(this.torsoPivot.rotation.y, torsoRotY, speed, dt);
    this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, headRotX, speed, dt);
    this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, headRotY, speed, dt);

    this.shoulderL.rotation.x = THREE.MathUtils.damp(this.shoulderL.rotation.x, shLX, speed, dt);
    this.shoulderL.rotation.y = THREE.MathUtils.damp(this.shoulderL.rotation.y, shLY, speed, dt);
    this.shoulderL.rotation.z = THREE.MathUtils.damp(this.shoulderL.rotation.z, shLZ, speed, dt);
    this.elbowL.rotation.x = THREE.MathUtils.damp(this.elbowL.rotation.x, elLX, speed, dt);

    this.shoulderR.rotation.x = THREE.MathUtils.damp(this.shoulderR.rotation.x, shRX, speed, dt);
    this.shoulderR.rotation.y = THREE.MathUtils.damp(this.shoulderR.rotation.y, shRY, speed, dt);
    this.shoulderR.rotation.z = THREE.MathUtils.damp(this.shoulderR.rotation.z, shRZ, speed, dt);
    this.elbowR.rotation.x = THREE.MathUtils.damp(this.elbowR.rotation.x, elRX, speed, dt);

    this.hipL.rotation.x = THREE.MathUtils.damp(this.hipL.rotation.x, hipLX, speed, dt);
    this.hipL.rotation.z = THREE.MathUtils.damp(this.hipL.rotation.z, hipLZ, speed, dt);
    this.kneeL.rotation.x = THREE.MathUtils.damp(this.kneeL.rotation.x, kneeLX, speed, dt);

    this.hipR.rotation.x = THREE.MathUtils.damp(this.hipR.rotation.x, hipRX, speed, dt);
    this.hipR.rotation.z = THREE.MathUtils.damp(this.hipR.rotation.z, hipRZ, speed, dt);
    this.kneeR.rotation.x = THREE.MathUtils.damp(this.kneeR.rotation.x, kneeRX, speed, dt);

    // Headband tails flutter dynamically
    const wind = Math.sin(t * 5.2) * 0.18 + (this.anim !== "idle" ? 0.35 : 0);
    this.tailLeft.rotation.x = 0.38 + wind;
    this.tailRight.rotation.x = 0.44 + Math.cos(t * 4.8) * 0.16 + (this.anim !== "idle" ? 0.3 : 0);

    // Glow on striking fists & boots
    this.gloveMatL.emissiveIntensity = THREE.MathUtils.damp(
      this.gloveMatL.emissiveIntensity,
      gloveGlowL,
      14,
      dt
    );
    this.gloveMatR.emissiveIntensity = THREE.MathUtils.damp(
      this.gloveMatR.emissiveIntensity,
      gloveGlowR,
      14,
      dt
    );
    this.bootGlowMatL.emissiveIntensity = THREE.MathUtils.damp(
      this.bootGlowMatL.emissiveIntensity,
      bootGlowL,
      14,
      dt
    );
    this.bootGlowMatR.emissiveIntensity = THREE.MathUtils.damp(
      this.bootGlowMatR.emissiveIntensity,
      bootGlowR,
      14,
      dt
    );

    // Hit flash on gi material
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      this.giMat.emissive.setHex(0xff5252);
      this.giMat.emissiveIntensity = (this.hitFlashTimer / 0.24) * 0.9;
    } else if (this.giMat.emissiveIntensity > 0.001) {
      this.giMat.emissiveIntensity = 0;
    }

    // Scale contact shadow gently based on jump height
    const airFactor = Math.max(0.45, 1 - Math.max(0, this.bodyPivot.position.y - 0.96) * 0.5);
    this.contactShadow.scale.set(airFactor, airFactor, 1);
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

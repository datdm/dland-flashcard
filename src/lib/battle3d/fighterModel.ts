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

export type FighterStyle = "flame" | "thunder";

export interface FighterPalette {
  giPrimary: number;
  giTrim: number;
  sash: number;
  accentGlow: number;
  hair: number;
  skin: number;
  boot: number;
  emblemChar: string;
  style: FighterStyle;
}

export const PLAYER1_PALETTE: FighterPalette = {
  giPrimary: 0xf3ece2, // ivory martial gi
  giTrim: 0xc81e45, // LearnD crimson trim
  sash: 0xa31224, // deep crimson obi
  accentGlow: 0xff3b5c, // kinetic aura
  hair: 0x16181f,
  skin: 0xf0c29e,
  boot: 0x1f2430,
  emblemChar: "炎",
  style: "flame",
};

export const PLAYER2_PALETTE: FighterPalette = {
  giPrimary: 0x1c2740, // deep indigo gi
  giTrim: 0x2563eb, // cobalt trim
  sash: 0x0f172a, // night obi
  accentGlow: 0x38bdf8, // cyan strike aura
  hair: 0x2b3a67,
  skin: 0xe9b995,
  boot: 0x111827,
  emblemChar: "雷",
  style: "thunder",
};

const ATTACK_ANIMS: FighterAnimState[] = [
  "jab_punch",
  "power_hook",
  "front_kick",
  "roundhouse_kick",
  "dragon_kick",
];

function isAttackAnim(a: FighterAnimState): boolean {
  return ATTACK_ANIMS.includes(a);
}

const smooth01 = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** Dash envelope: run in (0 → 0.3), hold at striking range (0.3 → 0.62), retreat (0.62 → 1) */
function dashEnvelope(p: number): number {
  if (p < 0.3) return smooth01(p / 0.3);
  if (p < 0.62) return 1;
  return 1 - smooth01((p - 0.62) / 0.38);
}

/** Strike pulse peaks at p = 0.45 while the fighter is at striking range */
function strikeEnvelope(p: number): number {
  if (p < 0.3 || p > 0.6) return 0;
  return Math.sin(((p - 0.3) / 0.3) * Math.PI);
}

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, "0")}`;
}

function createGiFabricTexture(baseHex: number, trimHex: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, hex(baseHex));
  grad.addColorStop(1, hex(baseHex));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Woven sashiko cotton
  ctx.strokeStyle = "rgba(120, 120, 130, 0.10)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 256; i += 5) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
  }

  // Cloth fold shading
  for (let i = 0; i < 7; i++) {
    const x = 20 + i * 36 + (i % 2) * 8;
    const fold = ctx.createLinearGradient(x - 10, 0, x + 10, 0);
    fold.addColorStop(0, "rgba(0,0,0,0)");
    fold.addColorStop(0.5, "rgba(0,0,0,0.13)");
    fold.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = fold;
    ctx.fillRect(x - 10, 0, 20, 256);
  }

  // Trim stitching near hem
  ctx.strokeStyle = hex(trimHex);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 246);
  ctx.lineTo(256, 246);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createEmblemTexture(trimHex: number, emblemChar: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.beginPath();
  ctx.arc(64, 64, 58, 0, Math.PI * 2);
  ctx.fillStyle = hex(trimHex);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#f5d08a";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(64, 64, 46, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 62px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(emblemChar, 64, 68);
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
  public opponent: ArticulatedFighter | null = null;

  // Articulated rig pivots
  private readonly bodyPivot: THREE.Group;
  private readonly torsoPivot: THREE.Group;
  private readonly headPivot: THREE.Group;
  private readonly tailLeft: THREE.Group;
  private readonly tailRight: THREE.Group;
  private readonly scarfTail: THREE.Group | null;
  private readonly ponyPivot: THREE.Group | null;
  private readonly ponyTip: THREE.Group | null;
  private readonly beltTailL: THREE.Group;
  private readonly beltTailR: THREE.Group;
  private readonly mouth: THREE.Mesh;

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

  private readonly auraMesh: THREE.Mesh;
  private readonly auraMat: THREE.MeshBasicMaterial;
  private readonly auraRing: THREE.Mesh;
  private readonly auraRingMat: THREE.MeshBasicMaterial;
  private readonly trailMesh: THREE.Mesh;
  private readonly trailMat: THREE.MeshBasicMaterial;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  // Animation state
  private anim: FighterAnimState = "idle";
  private animTime = 0;
  private animDuration = 0.65;
  private phaseOffset: number;
  private hitFlashTimer = 0;
  private baseEmissiveIntensity = 0.15;

  // Dash / locomotion state
  private attackStartX: number;
  private prevRootX: number;
  private stride = 0;
  private runPhase = 0;

  constructor(slot: 1 | 2, homeX: number, palette: FighterPalette, castShadow: boolean) {
    this.slot = slot;
    this.homeX = homeX;
    this.facingSign = slot === 1 ? 1 : -1;
    this.phaseOffset = slot === 1 ? 0 : 1.7;
    this.attackStartX = homeX;
    this.prevRootX = homeX;

    const isFlame = palette.style === "flame";

    this.root = new THREE.Group();
    this.root.position.set(homeX, 0, 0);
    // Face opponent along X axis (local +Z points toward opponent)
    this.root.rotation.y = slot === 1 ? Math.PI / 2 : -Math.PI / 2;

    // ---------- Helpers ----------
    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };
    const std = (opts: THREE.MeshStandardMaterialParameters) =>
      track(new THREE.MeshStandardMaterial(opts));
    const mk = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      parent: THREE.Object3D,
      x = 0,
      y = 0,
      z = 0,
      sx = 1,
      sy = 1,
      sz = 1
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.castShadow = castShadow;
      m.receiveShadow = castShadow;
      parent.add(m);
      return m;
    };
    const cyl = (rt: number, rb: number, h: number, seg = 16) =>
      track(new THREE.CylinderGeometry(rt, rb, h, seg));
    const sph = (r: number, ws = 18, hs = 14) => track(new THREE.SphereGeometry(r, ws, hs));
    const box = (w: number, h: number, d: number) => track(new THREE.BoxGeometry(w, h, d));
    const cone = (r: number, h: number, seg = 8) => track(new THREE.ConeGeometry(r, h, seg));
    const torus = (r: number, tube: number, rs = 8, ts = 24) =>
      track(new THREE.TorusGeometry(r, tube, rs, ts));
    const caps = (r: number, len: number) => track(new THREE.CapsuleGeometry(r, len, 6, 12));

    // ---------- Textures & Materials ----------
    const fabricTex = track(createGiFabricTexture(palette.giPrimary, palette.giTrim));
    const emblemTex = track(createEmblemTexture(palette.giTrim, palette.emblemChar));
    const shadowTex = track(createContactShadowTexture());

    this.giMat = std({ map: fabricTex, roughness: 0.8, metalness: 0.03 });
    const pantsMat = std({ color: palette.giPrimary, roughness: 0.84, metalness: 0.03 });
    const trimMat = std({ color: palette.giTrim, roughness: 0.46, metalness: 0.18 });
    const sashMat = std({ color: palette.sash, roughness: 0.55, metalness: 0.1 });
    const skinMat = std({ color: palette.skin, roughness: 0.58, metalness: 0.02 });
    const skinShadeMat = std({ color: 0xc88f6e, roughness: 0.7, metalness: 0.0 });
    const hairMat = std({ color: palette.hair, roughness: 0.4, metalness: 0.2 });
    const darkMat = std({ color: 0x0f1117, roughness: 0.35, metalness: 0.3 });
    const eyeWhiteMat = std({ color: 0xffffff, roughness: 0.25, metalness: 0.0 });
    const irisMat = std({
      color: isFlame ? 0x5a1a14 : 0x16508f,
      roughness: 0.2,
      metalness: 0.2,
      emissive: isFlame ? 0x330a0a : 0x0a2a55,
      emissiveIntensity: 0.6,
    });
    const mouthMat = std({ color: 0x6b2630, roughness: 0.5 });
    const bootMat = std({ color: palette.boot, roughness: 0.42, metalness: 0.25 });
    const soleMat = std({ color: 0x0b0d12, roughness: 0.8, metalness: 0.05 });
    const goldMat = std({ color: 0xe8b959, roughness: 0.26, metalness: 0.82 });
    const armorMat = std({
      color: isFlame ? 0x9d1830 : 0x1b2a52,
      roughness: 0.32,
      metalness: 0.55,
    });
    const armorGlowMat = std({
      color: palette.accentGlow,
      emissive: palette.accentGlow,
      emissiveIntensity: 1.4,
      roughness: 0.3,
    });
    const scarfMat = std({ color: 0xd1203f, roughness: 0.7, metalness: 0.02 });
    const sleeveMat = isFlame ? this.giMat : skinMat;

    this.gloveMatL = track(
      new THREE.MeshStandardMaterial({
        color: palette.giTrim,
        emissive: palette.accentGlow,
        emissiveIntensity: this.baseEmissiveIntensity,
        roughness: 0.36,
        metalness: 0.25,
      })
    );
    this.gloveMatR = track(this.gloveMatL.clone());

    this.bootGlowMatL = track(
      new THREE.MeshStandardMaterial({
        color: palette.giTrim,
        emissive: palette.accentGlow,
        emissiveIntensity: this.baseEmissiveIntensity,
        roughness: 0.35,
        metalness: 0.4,
      })
    );
    this.bootGlowMatR = track(this.bootGlowMatL.clone());

    const shadowMat = track(
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );

    // ---------- Contact shadow, aura ring, aura, speed trail ----------
    this.contactShadow = mk(
      track(new THREE.PlaneGeometry(1.9, 1.9)),
      shadowMat,
      this.root,
      0,
      0.012,
      0
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.castShadow = false;
    this.contactShadow.receiveShadow = false;

    this.auraRingMat = track(
      new THREE.MeshBasicMaterial({
        color: palette.accentGlow,
        transparent: true,
        opacity: 0.15,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.auraRing = mk(track(new THREE.RingGeometry(0.46, 0.7, 40)), this.auraRingMat, this.root, 0, 0.03, 0);
    this.auraRing.rotation.x = -Math.PI / 2;
    this.auraRing.castShadow = false;
    this.auraRing.receiveShadow = false;

    this.auraMat = track(
      new THREE.MeshBasicMaterial({
        color: palette.accentGlow,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.auraMesh = mk(
      track(new THREE.CylinderGeometry(0.34, 0.62, 2.1, 24, 1, true)),
      this.auraMat,
      this.root,
      0,
      1.05,
      0
    );
    this.auraMesh.castShadow = false;
    this.auraMesh.receiveShadow = false;

    this.trailMat = track(
      new THREE.MeshBasicMaterial({
        color: palette.accentGlow,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.trailMesh = mk(track(new THREE.ConeGeometry(0.42, 1.8, 16, 1, true)), this.trailMat, this.root, 0, 1.0, -1.1);
    this.trailMesh.rotation.x = -Math.PI / 2;
    this.trailMesh.castShadow = false;
    this.trailMesh.receiveShadow = false;

    // ---------- Body pivot (pelvis, feet rest at y = 0) ----------
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.set(0, 0.96, 0);
    this.root.add(this.bodyPivot);

    // Pelvis + hakama-style apron skirt
    mk(cyl(0.255, 0.285, 0.26, 20), pantsMat, this.bodyPivot, 0, -0.02, 0, 1, 1, 0.7);
    mk(cyl(0.27, 0.33, 0.3, 20, ), this.giMat, this.bodyPivot, 0, -0.1, 0, 1, 1, 0.74);
    // front apron flap + side flaps
    mk(box(0.22, 0.34, 0.025), this.giMat, this.bodyPivot, 0, -0.16, 0.235);
    mk(box(0.02, 0.1, 0.02), goldMat, this.bodyPivot, 0, -0.34, 0.24);

    // Obi belt (rounded) + knot + hanging tails
    mk(cyl(0.262, 0.262, 0.1, 22), sashMat, this.bodyPivot, 0, 0.1, 0, 1, 1, 0.7);
    mk(box(0.14, 0.12, 0.07), goldMat, this.bodyPivot, 0, 0.1, 0.19);
    if (!isFlame) {
      mk(box(0.07, 0.07, 0.02), armorGlowMat, this.bodyPivot, 0, 0.1, 0.228);
    }
    const buildBeltTail = (side: -1 | 1, rotZ: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.05, 0.08, 0.2);
      g.rotation.set(0.12, 0, rotZ);
      mk(box(0.065, 0.36, 0.016), sashMat, g, 0, -0.18, 0);
      mk(box(0.065, 0.035, 0.018), goldMat, g, 0, -0.35, 0.002);
      this.bodyPivot.add(g);
      return g;
    };
    this.beltTailL = buildBeltTail(-1, 0.1);
    this.beltTailR = buildBeltTail(1, -0.14);

    // ---------- Torso pivot ----------
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.14, 0);
    this.bodyPivot.add(this.torsoPivot);

    // Chest (tapered V-shape), abdomen, shoulder yoke
    mk(cyl(0.31, 0.225, 0.6, 24), this.giMat, this.torsoPivot, 0, 0.3, 0, 1, 1, 0.62);
    mk(cyl(0.235, 0.255, 0.16, 20), this.giMat, this.torsoPivot, 0, 0.02, 0, 1, 1, 0.66);
    mk(sph(0.33, 22, 12), this.giMat, this.torsoPivot, 0, 0.54, 0, 1, 0.32, 0.58);

    // Overlapping kimono lapels forming a crossed V with trim edge
    const lapelL = mk(box(0.12, 0.5, 0.03), this.giMat, this.torsoPivot, -0.075, 0.34, 0.185);
    lapelL.rotation.z = 0.3;
    const lapelR = mk(box(0.12, 0.5, 0.03), this.giMat, this.torsoPivot, 0.075, 0.34, 0.198);
    lapelR.rotation.z = -0.3;
    const edgeL = mk(box(0.022, 0.5, 0.034), trimMat, this.torsoPivot, -0.118, 0.34, 0.187);
    edgeL.rotation.z = 0.3;
    const edgeR = mk(box(0.022, 0.5, 0.034), trimMat, this.torsoPivot, 0.118, 0.34, 0.2);
    edgeR.rotation.z = -0.3;
    // exposed chest in the V-neck
    mk(box(0.1, 0.26, 0.02), skinMat, this.torsoPivot, 0, 0.42, 0.172);
    mk(box(0.1, 0.02, 0.022), skinShadeMat, this.torsoPivot, 0, 0.3, 0.176);

    // Back emblem + tiny chest crest
    const emblemMat = track(
      new THREE.MeshBasicMaterial({ map: emblemTex, transparent: true, side: THREE.DoubleSide })
    );
    const backEmblem = mk(track(new THREE.CircleGeometry(0.135, 28)), emblemMat, this.torsoPivot, 0, 0.3, -0.19);
    backEmblem.rotation.y = Math.PI;
    backEmblem.castShadow = false;
    const crest = mk(track(new THREE.CircleGeometry(0.036, 20)), emblemMat, this.torsoPivot, 0.14, 0.46, 0.196);
    crest.castShadow = false;

    // Neck + collar
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.64, 0);
    this.torsoPivot.add(this.headPivot);

    mk(cyl(0.075, 0.095, 0.16, 14), skinMat, this.headPivot, 0, 0.02, 0);
    mk(torus(0.135, 0.04, 10, 28), isFlame ? scarfMat : trimMat, this.headPivot, 0, -0.04, 0).rotation.x = Math.PI / 2;

    // Flame fighter wears a flowing crimson scarf with a long tail
    if (isFlame) {
      this.scarfTail = new THREE.Group();
      this.scarfTail.position.set(-0.05, -0.04, -0.14);
      this.scarfTail.rotation.x = 0.35;
      mk(box(0.1, 0.46, 0.018), scarfMat, this.scarfTail, 0, -0.23, 0);
      mk(box(0.1, 0.04, 0.02), goldMat, this.scarfTail, 0, -0.45, 0.002);
      this.headPivot.add(this.scarfTail);
    } else {
      this.scarfTail = null;
    }

    // ---------- Head ----------
    const headBase = new THREE.Group();
    headBase.position.set(0, 0.22, 0);
    this.headPivot.add(headBase);

    mk(sph(0.2, 28, 22), skinMat, headBase, 0, 0.0, 0, 0.94, 1.08, 0.98);
    mk(sph(0.14, 20, 14), skinMat, headBase, 0, -0.085, 0.03, 0.98, 0.82, 0.96); // jaw / chin
    mk(sph(0.04, 12, 10), skinMat, headBase, -0.19, -0.01, 0, 0.6, 1, 1); // ears
    mk(sph(0.04, 12, 10), skinMat, headBase, 0.19, -0.01, 0, 0.6, 1, 1);
    const nose = mk(cone(0.026, 0.06, 8), skinMat, headBase, 0, -0.025, 0.2);
    nose.rotation.x = Math.PI / 2;

    // Eyes: sclera + iris + pupil + highlight
    ([-1, 1] as const).forEach((side) => {
      const ex = side * 0.075;
      mk(sph(0.036, 14, 10), eyeWhiteMat, headBase, ex, 0.03, 0.172, 1, 0.72, 0.55);
      mk(sph(0.024, 12, 10), irisMat, headBase, ex + side * 0.002, 0.03, 0.188, 1, 1, 0.5);
      mk(sph(0.012, 10, 8), darkMat, headBase, ex + side * 0.002, 0.03, 0.196, 1, 1, 0.5);
      mk(sph(0.006, 8, 6), eyeWhiteMat, headBase, ex - side * 0.008, 0.04, 0.2, 1, 1, 0.5);
      // fierce angled brow
      const brow = mk(box(0.085, 0.02, 0.026), hairMat, headBase, ex, 0.082, 0.18);
      brow.rotation.z = side * -0.28;
      // upper lid shadow
      mk(box(0.075, 0.012, 0.02), skinShadeMat, headBase, ex, 0.058, 0.18);
    });

    // Determined mouth (scale animated on hits)
    this.mouth = mk(box(0.07, 0.012, 0.012), mouthMat, headBase, 0, -0.085, 0.188);

    // ---------- Hair & headgear ----------
    mk(
      track(new THREE.SphereGeometry(0.218, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.6)),
      hairMat,
      headBase,
      0,
      0.02,
      -0.008,
      0.97,
      1.1,
      1.0
    );

    const upVec = new THREE.Vector3(0, 1, 0);
    const addSpike = (dir: [number, number, number], len: number, thick: number) => {
      const d = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize();
      const sp = mk(cone(thick, len, 7), hairMat, headBase);
      sp.position.copy(d.clone().multiplyScalar(0.2 + len * 0.35));
      sp.position.y += 0.02;
      sp.quaternion.setFromUnitVectors(upVec, d);
    };

    this.ponyPivot = null;
    this.ponyTip = null;

    if (isFlame) {
      // Wild swept-back flame spikes
      addSpike([0, 1, -0.15], 0.3, 0.075);
      addSpike([-0.55, 0.85, -0.3], 0.27, 0.07);
      addSpike([0.55, 0.85, -0.3], 0.27, 0.07);
      addSpike([-0.85, 0.5, -0.45], 0.24, 0.065);
      addSpike([0.85, 0.5, -0.45], 0.24, 0.065);
      addSpike([0, 0.62, -0.85], 0.32, 0.075);
      addSpike([-0.5, 0.52, -0.75], 0.28, 0.07);
      addSpike([0.5, 0.52, -0.75], 0.28, 0.07);
      addSpike([-0.3, 0.95, 0.3], 0.2, 0.055);
      addSpike([0.3, 0.95, 0.3], 0.2, 0.055);
      addSpike([0, 0.9, 0.4], 0.18, 0.05);
    } else {
      // Sleek side-swept bangs
      addSpike([-0.5, 0.45, 0.9], 0.2, 0.05);
      addSpike([0.1, 0.5, 0.95], 0.2, 0.05);
      addSpike([0.6, 0.4, 0.85], 0.18, 0.045);
      mk(box(0.045, 0.2, 0.06), hairMat, headBase, -0.19, -0.06, -0.02);
      mk(box(0.045, 0.2, 0.06), hairMat, headBase, 0.19, -0.06, -0.02);
      // High ponytail with lightning tips
      this.ponyPivot = new THREE.Group();
      this.ponyPivot.position.set(0, 0.2, -0.16);
      this.ponyPivot.rotation.x = 0.6;
      headBase.add(this.ponyPivot);
      mk(sph(0.07, 14, 10), hairMat, this.ponyPivot, 0, 0.02, 0);
      mk(torus(0.06, 0.014, 6, 16), armorGlowMat, this.ponyPivot, 0, 0.0, 0).rotation.x = Math.PI / 2;
      mk(caps(0.05, 0.22), hairMat, this.ponyPivot, 0, -0.17, 0);
      this.ponyTip = new THREE.Group();
      this.ponyTip.position.set(0, -0.32, 0);
      this.ponyTip.rotation.x = 0.25;
      mk(caps(0.038, 0.2), hairMat, this.ponyTip, 0, -0.14, 0);
      mk(cone(0.04, 0.16, 6), armorGlowMat, this.ponyTip, 0, -0.34, 0).rotation.x = Math.PI;
      this.ponyPivot.add(this.ponyTip);
    }

    // Headband (hachimaki) / forehead protector + fluttering tails
    const band = mk(torus(0.208, 0.026, 8, 30), isFlame ? trimMat : darkMat, headBase, 0, 0.065, 0);
    band.rotation.x = Math.PI / 2;
    band.scale.set(0.97, 1, 1.04);
    if (isFlame) {
      mk(box(0.12, 0.052, 0.022), goldMat, headBase, 0, 0.065, 0.213);
      mk(sph(0.014, 8, 6), trimMat, headBase, 0, 0.065, 0.226);
    } else {
      mk(box(0.18, 0.06, 0.024), armorMat, headBase, 0, 0.065, 0.212);
      mk(box(0.12, 0.014, 0.026), armorGlowMat, headBase, 0, 0.065, 0.214);
    }

    const buildBandTail = (offsetX: number, rotZ: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(offsetX, 0.05, -0.2);
      g.rotation.set(0.4, 0, rotZ);
      mk(box(0.05, 0.32, 0.014), isFlame ? trimMat : darkMat, g, 0, -0.16, 0);
      mk(box(0.05, 0.03, 0.016), goldMat, g, 0, -0.31, 0.002);
      headBase.add(g);
      return g;
    };
    this.tailLeft = buildBandTail(-0.04, 0.16);
    this.tailRight = buildBandTail(0.04, -0.18);

    // ---------- Arms ----------
    const buildArm = (side: -1 | 1, gloveMat: THREE.MeshStandardMaterial) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.37, 0.52, 0);
      this.torsoPivot.add(shoulder);

      // Deltoid + sleeve / pauldron
      mk(sph(0.105, 16, 12), sleeveMat, shoulder, 0, 0, 0);
      if (isFlame) {
        mk(cyl(0.108, 0.118, 0.2, 16), this.giMat, shoulder, 0, -0.1, 0);
        mk(torus(0.116, 0.014, 6, 20), trimMat, shoulder, 0, -0.2, 0).rotation.x = Math.PI / 2;
      }
      const pauldron = mk(
        track(new THREE.SphereGeometry(0.14, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)),
        armorMat,
        shoulder,
        side * 0.02,
        0.03,
        0,
        1,
        0.75,
        1
      );
      pauldron.rotation.z = side * -0.35;
      const rim = mk(torus(0.135, 0.012, 6, 24), goldMat, shoulder, side * 0.04, -0.03, 0);
      rim.rotation.set(Math.PI / 2, 0, side * -0.35);

      // Upper arm (tapered) with bicep bulge
      mk(cyl(0.082, 0.066, 0.3, 14), skinMat, shoulder, 0, -0.17, 0);
      mk(sph(0.07, 12, 10), skinMat, shoulder, 0, -0.14, 0.025, 1, 1.2, 0.9);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.32, 0);
      shoulder.add(elbow);
      mk(sph(0.066, 12, 10), skinMat, elbow, 0, 0, 0);

      // Forearm + armored bracer
      mk(cyl(0.066, 0.052, 0.3, 14), skinMat, elbow, 0, -0.16, 0);
      mk(cyl(0.08, 0.072, 0.18, 14), gloveMat, elbow, 0, -0.2, 0);
      mk(torus(0.078, 0.012, 6, 18), goldMat, elbow, 0, -0.11, 0).rotation.x = Math.PI / 2;

      // Detailed fist: palm, curled knuckles, thumb, glowing knuckle guard
      const hand = new THREE.Group();
      hand.position.set(0, -0.35, 0.015);
      elbow.add(hand);
      mk(box(0.115, 0.085, 0.095), skinMat, hand, 0, 0, 0);
      mk(box(0.125, 0.06, 0.05), skinShadeMat, hand, 0, -0.03, 0.06);
      [-0.042, -0.014, 0.014, 0.042].forEach((fx) => {
        mk(sph(0.0235, 10, 8), skinMat, hand, fx, 0.012, 0.062);
        mk(caps(0.02, 0.03), skinMat, hand, fx, -0.028, 0.075);
      });
      mk(caps(0.021, 0.05), skinMat, hand, side * -0.06, -0.01, 0.04).rotation.z = side * 0.9;
      mk(box(0.135, 0.04, 0.048), gloveMat, hand, 0, 0.022, 0.058);

      return { shoulder, elbow };
    };

    const leftArm = buildArm(-1, this.gloveMatL);
    const rightArm = buildArm(1, this.gloveMatR);
    this.shoulderL = leftArm.shoulder;
    this.elbowL = leftArm.elbow;
    this.shoulderR = rightArm.shoulder;
    this.elbowR = rightArm.elbow;

    // ---------- Legs ----------
    const buildLeg = (side: -1 | 1, glowMat: THREE.MeshStandardMaterial) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.16, -0.06, 0);
      this.bodyPivot.add(hip);

      mk(sph(0.125, 14, 10), pantsMat, hip, 0, -0.01, 0);
      mk(cyl(0.125, 0.092, 0.46, 16), pantsMat, hip, 0, -0.22, 0);
      // pants fold bands
      mk(torus(0.11, 0.008, 6, 18), trimMat, hip, 0, -0.1, 0).rotation.x = Math.PI / 2;

      const knee = new THREE.Group();
      knee.position.set(0, -0.44, 0);
      hip.add(knee);

      mk(sph(0.094, 14, 10), pantsMat, knee, 0, 0, 0);
      // knee guard plate
      mk(box(0.13, 0.12, 0.045), armorMat, knee, 0, 0.0, 0.085);
      mk(box(0.09, 0.012, 0.048), armorGlowMat, knee, 0, 0.0, 0.088);

      mk(cyl(0.09, 0.066, 0.4, 14), pantsMat, knee, 0, -0.2, 0);
      mk(box(0.115, 0.24, 0.05), glowMat, knee, 0, -0.2, 0.078);
      mk(cyl(0.078, 0.078, 0.07, 14), trimMat, knee, 0, -0.34, 0);

      // Martial boot: sole, upper, toe cap, ankle strap
      const foot = new THREE.Group();
      foot.position.set(0, -0.4, 0.06);
      knee.add(foot);
      mk(box(0.16, 0.035, 0.31), soleMat, foot, 0, -0.035, 0.03);
      mk(box(0.145, 0.075, 0.23), bootMat, foot, 0, 0.01, 0.0);
      mk(sph(0.072, 12, 10), bootMat, foot, 0, 0.0, 0.13, 1, 0.8, 1.15);
      mk(box(0.15, 0.03, 0.05), glowMat, foot, 0, 0.055, 0.04);
      mk(box(0.12, 0.09, 0.07), bootMat, foot, 0, 0.07, -0.08);

      return { hip, knee };
    };

    const leftLeg = buildLeg(-1, this.bootGlowMatL);
    const rightLeg = buildLeg(1, this.bootGlowMatR);
    this.hipL = leftLeg.hip;
    this.kneeL = leftLeg.knee;
    this.hipR = rightLeg.hip;
    this.kneeR = rightLeg.knee;
  }

  public setOpponent(opponent: ArticulatedFighter): void {
    this.opponent = opponent;
  }

  public triggerSkill(skill: BattleSkillType): void {
    this.anim = skill;
    this.animTime = 0;
    this.attackStartX = this.root.position.x;
    this.animDuration =
      skill === "dragon_kick"
        ? 1.0
        : skill === "roundhouse_kick"
        ? 0.95
        : skill === "power_hook"
        ? 0.9
        : skill === "front_kick"
        ? 0.85
        : 0.8;
  }

  /** Milliseconds from attack start until the strike connects with the opponent */
  public getContactDelayMs(): number {
    return this.animDuration * 0.45 * 1000;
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
    if (isAttackAnim(this.anim)) return;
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
    this.stride = 0;
    this.root.position.set(this.homeX, 0, 0);
    this.prevRootX = this.homeX;
    this.attackStartX = this.homeX;
  }

  public update(dt: number, elapsed: number): void {
    this.animTime += dt;
    const t = elapsed + this.phaseOffset;
    const baseRotY = this.slot === 1 ? -0.18 : 0.18; // classic martial stance angle

    // Return transient animations cleanly back to idle
    if (
      this.anim !== "idle" &&
      this.anim !== "ko" &&
      this.anim !== "victory" &&
      this.animTime >= this.animDuration
    ) {
      if (this.anim === "roundhouse_kick") {
        this.bodyPivot.rotation.y = baseRotY; // un-wind the full spin cleanly
      }
      this.anim = "idle";
      this.animTime = 0;
    }

    const attacking = isAttackAnim(this.anim);
    const p = Math.min(1, this.animTime / Math.max(0.01, this.animDuration));
    const dash = attacking ? dashEnvelope(p) : 0;
    const s = attacking ? strikeEnvelope(p) : 0;

    // Target pose variables (damped cleanly each frame)
    let bodyY = 0.96 + Math.sin(t * 3.4) * 0.032;
    let bodyRotX = 0.06;
    let bodyRotY = baseRotY;
    let bodyRotZ = 0;

    let torsoRotX = 0.08;
    let torsoRotY = 0.12;
    let headRotX = -0.05;
    let headRotY = -0.1;

    // Default martial arts guard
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
    let mouthOpen = 1;
    let auraTarget = 0.05;

    if (this.anim === "jab_punch") {
      // Sprint in, crisp cross punch, sprint back
      torsoRotY = -0.75 * s;
      torsoRotX = 0.26 * s;
      bodyY = 0.94 + s * 0.04;
      shRX = -1.58 * s - 0.88 * (1 - s);
      elRX = -0.08 * s - 1.48 * (1 - s);
      shLX = -0.6;
      elLX = -1.7;
      hipLX = -0.4 * dash;
      kneeLX = 0.3 + 0.35 * dash;
      hipRX = 0.45 * dash;
      gloveGlowR = 0.2 + s * 2.4;
      auraTarget = 0.1 + s * 0.4;
    } else if (this.anim === "power_hook") {
      const windup = p > 0.12 && p < 0.34 ? smooth01((p - 0.12) / 0.22) : p >= 0.34 && p < 0.42 ? 1 : 0;
      torsoRotY = windup * 0.7 - s * 1.2;
      torsoRotX = 0.3 * s;
      bodyY = 0.92 + s * 0.08;
      shLX = -1.45 * s - 0.9 * (1 - s);
      shLZ = 0.85 * s + 0.18;
      elLX = -0.55 * s - 1.3 * (1 - s);
      shRX = -0.7;
      elRX = -1.6;
      hipLX = -0.3 * dash;
      kneeLX = 0.3 + 0.4 * dash;
      hipRX = 0.4 * dash;
      gloveGlowL = 0.25 + s * 3.0;
      auraTarget = 0.1 + s * 0.45;
    } else if (this.anim === "front_kick") {
      bodyY = 0.98 + s * 0.08;
      bodyRotX = -0.28 * s + 0.06 * (1 - s);
      torsoRotY = 0.25 * s;
      hipRX = -1.65 * s + 0.2 * (1 - s);
      kneeRX = 0.08 * s + 0.35 * (1 - s);
      hipLX = 0.12 * s - 0.24 * (1 - s);
      kneeLX = 0.18 * s + 0.42 * (1 - s);
      shLX = -0.55;
      elLX = -1.55;
      shRX = -0.45;
      elRX = -1.45;
      bootGlowR = 0.2 + s * 2.8;
      auraTarget = 0.1 + s * 0.4;
    } else if (this.anim === "roundhouse_kick") {
      const spinP = smooth01((p - 0.22) / 0.38);
      bodyY = 1.0 + s * 0.2;
      bodyRotY = baseRotY + spinP * Math.PI * 2;
      bodyRotZ = -0.45 * s;
      hipRX = -1.45 * s;
      hipRZ = -0.65 * s;
      kneeRX = 0.12 * s + 0.3 * (1 - s);
      shLX = -1.1;
      shLZ = 0.65 * s + 0.2;
      shRX = -1.1;
      shRZ = -0.65 * s - 0.2;
      bootGlowR = 0.25 + s * 3.2;
      auraTarget = 0.12 + s * 0.5;
    } else if (this.anim === "dragon_kick") {
      // Leaping flying dragon kick
      const arc = Math.sin(Math.min(1, p) * Math.PI);
      bodyY = 0.98 + arc * 0.78;
      bodyRotX = -0.35 * s;
      bodyRotY = baseRotY + s * 0.55;
      hipRX = -1.72 * s;
      kneeRX = 0.05;
      hipLX = -0.85 * arc;
      kneeLX = 1.35 * arc;
      shLX = -2.1 * s;
      shRX = 0.65 * s;
      elLX = -0.35;
      elRX = -0.45;
      bootGlowR = 0.3 + s * 3.8;
      gloveGlowL = 0.2 + s * 1.8;
      auraTarget = 0.15 + s * 0.6;
    } else if (this.anim === "hit") {
      const recoil = Math.sin(p * Math.PI);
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
      mouthOpen = 1 + recoil * 5;
    } else if (this.anim === "miss") {
      const wobble = Math.sin(p * Math.PI * 2);
      bodyRotZ = wobble * 0.18;
      headRotY = wobble * 0.32;
      bodyY = 0.93;
    } else if (this.anim === "ko") {
      const fall = Math.min(1, p * 1.45);
      const easeOut = 1 - Math.pow(1 - fall, 3);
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
      mouthOpen = 5;
    } else if (this.anim === "victory") {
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
      auraTarget = 0.35 + Math.sin(t * 5) * 0.08;
    }

    // ---- Horizontal motion: real dash to striking range of the opponent's wall, then retreat ----
    const speed = this.anim === "idle" ? 10 : 18;
    if (attacking) {
      const opp = this.opponent;
      const oppX = opp ? opp.root.position.x : this.homeX + this.facingSign * 3.5;
      const closeX = oppX - this.facingSign * 0.98;
      const reach = Math.max(0, (closeX - this.homeX) * this.facingSign);
      const targetX = this.homeX + this.facingSign * reach;
      this.root.position.x = this.attackStartX + (targetX - this.attackStartX) * dash;
    } else {
      let rootX = this.homeX;
      if (this.anim === "hit") {
        rootX = this.homeX - this.facingSign * Math.sin(p * Math.PI) * 0.55;
      } else if (this.anim === "ko") {
        const fall = Math.min(1, p * 1.45);
        rootX = this.homeX - this.facingSign * (1 - Math.pow(1 - fall, 3)) * 0.85;
      }
      this.root.position.x = THREE.MathUtils.damp(this.root.position.x, rootX, speed, dt);
    }

    // ---- Locomotion: running legs & lean derived from actual horizontal velocity ----
    const dx = this.root.position.x - this.prevRootX;
    this.prevRootX = this.root.position.x;
    const vx = Math.abs(dx) / Math.max(dt, 0.001);
    const movingForward = dx * this.facingSign >= 0;
    const strideTarget = Math.min(1, Math.max(0, (vx - 0.5) / 3.4));
    this.stride = THREE.MathUtils.damp(this.stride, strideTarget, 14, dt);
    this.runPhase += dt * (8 + vx * 2.4);

    const runnable = this.anim === "idle" || attacking || this.anim === "miss";
    if (runnable && this.stride > 0.03) {
      const swing = Math.sin(this.runPhase) * 0.9 * this.stride * (1 - s);
      hipLX += swing;
      hipRX -= swing;
      kneeLX += Math.max(0, -Math.sin(this.runPhase)) * 1.0 * this.stride * (1 - s);
      kneeRX += Math.max(0, Math.sin(this.runPhase)) * 1.0 * this.stride * (1 - s);
      bodyRotX += (movingForward ? 0.26 : -0.1) * this.stride * (1 - s);
      bodyY -= 0.03 * this.stride;
      if (!attacking) {
        shLX += swing * 0.45;
        shRX -= swing * 0.45;
      }
    }

    // Smooth exponential damping for responsive yet fluid motion
    this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, bodyY, speed, dt);
    this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, bodyRotX, speed, dt);
    if (this.anim === "roundhouse_kick") {
      this.bodyPivot.rotation.y = bodyRotY;
    } else {
      this.bodyPivot.rotation.y = THREE.MathUtils.damp(this.bodyPivot.rotation.y, bodyRotY, speed, dt);
    }
    this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, bodyRotZ, speed, dt);

    this.torsoPivot.rotation.x = THREE.MathUtils.damp(this.torsoPivot.rotation.x, torsoRotX, speed, dt);
    this.torsoPivot.rotation.y = THREE.MathUtils.damp(this.torsoPivot.rotation.y, torsoRotY, speed, dt);
    this.torsoPivot.scale.y = 1 + Math.sin(t * 3.4) * 0.012; // breathing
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

    // Cloth, hair & scarf secondary motion
    const moving = Math.min(1, this.stride + (this.anim !== "idle" ? 0.4 : 0));
    const wind = Math.sin(t * 5.2) * 0.18 + moving * 0.55;
    this.tailLeft.rotation.x = 0.38 + wind;
    this.tailRight.rotation.x = 0.44 + Math.cos(t * 4.8) * 0.16 + moving * 0.5;
    this.beltTailL.rotation.x = 0.12 + Math.sin(t * 4.1) * 0.08 + moving * 0.5;
    this.beltTailR.rotation.x = 0.12 + Math.cos(t * 3.7) * 0.08 + moving * 0.55;
    if (this.scarfTail) {
      this.scarfTail.rotation.x = 0.35 + Math.sin(t * 4.6) * 0.14 + moving * 0.85;
      this.scarfTail.rotation.z = Math.sin(t * 3.3) * 0.12;
    }
    if (this.ponyPivot && this.ponyTip) {
      this.ponyPivot.rotation.x = 0.6 + Math.sin(t * 3.6) * 0.1 + moving * 0.7;
      this.ponyTip.rotation.x = 0.25 + Math.sin(t * 4.4 + 1) * 0.16 + moving * 0.35;
    }
    this.mouth.scale.y = THREE.MathUtils.damp(this.mouth.scale.y, mouthOpen, 20, dt);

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

    // Aura column + ground ring pulse
    this.auraMat.opacity = THREE.MathUtils.damp(this.auraMat.opacity, auraTarget * 0.55, 10, dt);
    this.auraMesh.visible = this.auraMat.opacity > 0.01;
    const pulse = 1 + Math.sin(t * 6) * 0.06 + s * 0.25;
    this.auraMesh.scale.set(pulse, 1 + s * 0.12, pulse);
    this.auraRingMat.opacity = THREE.MathUtils.damp(this.auraRingMat.opacity, 0.12 + auraTarget * 1.2, 10, dt);
    const ringScale = 1 + Math.sin(t * 3) * 0.05 + s * 0.35;
    this.auraRing.scale.set(ringScale, ringScale, 1);

    // Speed trail streaks behind the sprinting fighter
    const trailTarget = movingForward ? this.stride * 0.5 : this.stride * 0.18;
    this.trailMat.opacity = THREE.MathUtils.damp(this.trailMat.opacity, trailTarget, 16, dt);
    this.trailMesh.visible = this.trailMat.opacity > 0.01;
    this.trailMesh.scale.set(1, 0.5 + this.stride * 0.9, 1);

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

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
  giSecondary: number;
  giTrim: number;
  sash: number;
  accentGlow: number;
  hair: number;
  hairHighlight: number;
  skin: number;
  boot: number;
  eyeColor: string;
  emblemChar: string;
  style: FighterStyle;
}

export const PLAYER1_PALETTE: FighterPalette = {
  giPrimary: 0xf7f1e8, // crisp ivory karate/budo gi
  giSecondary: 0x222633, // dark hakama trousers
  giTrim: 0xc81e45, // LearnD crimson trim
  sash: 0x9f1239, // crimson obi
  accentGlow: 0xff3b5c, // flame crimson aura
  hair: 0x161822,
  hairHighlight: 0x2d3247,
  skin: 0xf2c8a7,
  boot: 0x1b1f2a,
  eyeColor: "#b91c1c",
  emblemChar: "炎",
  style: "flame",
};

export const PLAYER2_PALETTE: FighterPalette = {
  giPrimary: 0x19233a, // deep midnight indigo gi
  giSecondary: 0x121828, // obsidian shinobi trousers
  giTrim: 0x2563eb, // cobalt armor trim
  sash: 0x0ea5e9, // electric cyan obi
  accentGlow: 0x38bdf8, // thunder cyan aura
  hair: 0x1d2d50,
  hairHighlight: 0x3b82f6,
  skin: 0xedc19e,
  boot: 0x0f172a,
  eyeColor: "#0284c7",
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

/**
 * Clear 3-stage close-quarters movement envelope:
 * - 0.00 -> 0.34: Sprint rapidly across the dojo right up to opponent's guard
 * - 0.34 -> 0.64: Hold at point-blank range while executing full-extension strike
 * - 0.64 -> 1.00: Agile martial back-hop retreat to home stance
 */
function dashEnvelope(p: number): number {
  if (p < 0.34) return smooth01(p / 0.34);
  if (p < 0.64) return 1;
  return 1 - smooth01((p - 0.64) / 0.36);
}

/** Strike extension peaks at p = 0.48 while fighter is point-blank */
function strikeEnvelope(p: number): number {
  if (p < 0.32 || p > 0.64) return 0;
  return Math.sin(((p - 0.32) / 0.32) * Math.PI);
}

/** Small agile hop during the retreat phase (0.64 -> 0.96) */
function retreatHopEnvelope(p: number): number {
  if (p < 0.64 || p > 0.96) return 0;
  return Math.sin(((p - 0.64) / 0.32) * Math.PI);
}

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, "0")}`;
}

/** High-resolution anime-inspired martial artist face texture mapped onto sculpted head */
function createAnimeFaceTexture(skinHex: number, eyeColor: string, isFlame: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  const skin = hex(skinHex);
  ctx.fillStyle = skin;
  ctx.fillRect(0, 0, 512, 512);

  // Soft facial contour shading (warmer cheeks + subtle chin/jaw ambient occlusion)
  const faceGrad = ctx.createRadialGradient(256, 255, 25, 256, 270, 210);
  faceGrad.addColorStop(0, "rgba(255, 240, 226, 0.25)");
  faceGrad.addColorStop(0.65, "rgba(210, 145, 110, 0.04)");
  faceGrad.addColorStop(1, "rgba(145, 86, 62, 0.22)");
  ctx.fillStyle = faceGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle cheek blush
  const drawCheek = (cx: number, cy: number) => {
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 28);
    g.addColorStop(0, "rgba(235, 118, 118, 0.24)");
    g.addColorStop(1, "rgba(235, 118, 118, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 28, 0, Math.PI * 2);
    ctx.fill();
  };
  drawCheek(212, 294);
  drawCheek(300, 294);

  // Helper to draw crisp, expressive anime martial artist eyes (centered around u=0.5 -> x=256)
  const drawEye = (side: -1 | 1) => {
    const cx = 256 + side * 34;
    const cy = 262;

    ctx.save();
    // Sclera (almond shape)
    ctx.beginPath();
    ctx.moveTo(cx - side * 18, cy + 2);
    ctx.quadraticCurveTo(cx, cy - 16, cx + side * 20, cy - 2);
    ctx.quadraticCurveTo(cx, cy + 13, cx - side * 18, cy + 2);
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    // Clip iris inside sclera
    ctx.save();
    ctx.clip();

    // Iris gradient
    const irisGrad = ctx.createLinearGradient(cx, cy - 12, cx, cy + 11);
    irisGrad.addColorStop(0, "#111827");
    irisGrad.addColorStop(0.45, eyeColor);
    irisGrad.addColorStop(1, isFlame ? "#fb923c" : "#7dd3fc");
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.ellipse(cx + side * 1, cy + 1, 10.5, 11.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pupil
    ctx.fillStyle = "#090b10";
    ctx.beginPath();
    ctx.ellipse(cx + side * 1, cy + 1, 4.6, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp catchlight highlights
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(cx - 3.5, cy - 4, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 4.5, cy + 3.5, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Bold upper eyelash stroke
    ctx.strokeStyle = "#11131a";
    ctx.lineWidth = 4.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx - side * 19, cy + 1);
    ctx.quadraticCurveTo(cx, cy - 17, cx + side * 22, cy - 3);
    ctx.stroke();

    // Subtle lower lash line
    ctx.strokeStyle = "rgba(40, 28, 28, 0.55)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - side * 12, cy + 8);
    ctx.quadraticCurveTo(cx, cy + 12, cx + side * 14, cy + 6);
    ctx.stroke();

    // Fierce angled martial eyebrow
    ctx.strokeStyle = isFlame ? "#151720" : "#162447";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cx - side * 18, cy - 17);
    ctx.quadraticCurveTo(cx + side * 2, cy - 26, cx + side * 24, cy - 23);
    ctx.stroke();

    ctx.restore();
  };

  drawEye(-1);
  drawEye(1);

  // Subtle nose bridge shadow
  ctx.fillStyle = "rgba(150, 92, 65, 0.35)";
  ctx.beginPath();
  ctx.moveTo(256, 276);
  ctx.lineTo(252, 294);
  ctx.lineTo(259, 296);
  ctx.closePath();
  ctx.fill();

  // Confident determined mouth
  ctx.strokeStyle = "#7c3238";
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(240, 319);
  ctx.quadraticCurveTo(256, 315, 273, 318);
  ctx.stroke();

  // Subtle lower lip shadow
  ctx.strokeStyle = "rgba(150, 82, 68, 0.35)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(249, 326);
  ctx.quadraticCurveTo(256, 328, 263, 326);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGiFabricTexture(baseHex: number, trimHex: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = hex(baseHex);
  ctx.fillRect(0, 0, 256, 256);

  // Subtle sashiko diamond weave
  ctx.strokeStyle = "rgba(128, 134, 150, 0.09)";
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

  // Soft vertical cloth drapery folds
  for (let i = 0; i < 6; i++) {
    const x = 22 + i * 42;
    const fold = ctx.createLinearGradient(x - 14, 0, x + 14, 0);
    fold.addColorStop(0, "rgba(0,0,0,0)");
    fold.addColorStop(0.5, "rgba(0,0,0,0.11)");
    fold.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = fold;
    ctx.fillRect(x - 14, 0, 28, 256);
  }

  // Lower hem accent border
  ctx.fillStyle = hex(trimHex);
  ctx.fillRect(0, 240, 256, 10);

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
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fillStyle = hex(trimHex);
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#f5d08a";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(64, 64, 44, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 58px sans-serif";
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
  grad.addColorStop(0, "rgba(10, 12, 18, 0.56)");
  grad.addColorStop(0.55, "rgba(10, 12, 18, 0.25)");
  grad.addColorStop(1, "rgba(10, 12, 18, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** Build a smooth curved LatheGeometry from [radius, y] profile points */
function createLathe(points: Array<[number, number]>, segments = 24): THREE.LatheGeometry {
  const vecs = points.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

/** Build a tapered organic curved hair lock / ribbon along a 3D CatmullRomCurve3 */
function createTaperedStrand(
  pts: Array<[number, number, number]>,
  baseRadius: number,
  tipRadius: number,
  tubularSegments = 14,
  radialSegments = 8
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
  const pos = geo.attributes.position;
  const ringVerts = radialSegments + 1;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, center);
    // Smooth organic taper: fuller near root/mid, sharp sleek tip
    const radius =
      baseRadius * (1 - t) + tipRadius * t + Math.sin(t * Math.PI) * (baseRadius * 0.22);
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      v.fromBufferAttribute(pos, idx);
      v.sub(center).multiplyScalar(radius).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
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
  private readonly beltTailL: THREE.Group;
  private readonly beltTailR: THREE.Group;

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

  private readonly auraRing: THREE.Mesh;
  private readonly auraRingMat: THREE.MeshBasicMaterial;
  private readonly trailMesh: THREE.Mesh;
  private readonly trailMat: THREE.MeshBasicMaterial;
  private readonly slashArc: THREE.Mesh;
  private readonly slashArcMat: THREE.MeshBasicMaterial;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  // Animation state
  private anim: FighterAnimState = "idle";
  private animTime = 0;
  private animDuration = 1.05;
  private phaseOffset: number;
  private hitFlashTimer = 0;
  private baseEmissiveIntensity = 0.18;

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

    // ---------- Textures & Materials ----------
    const fabricTex = track(createGiFabricTexture(palette.giPrimary, palette.giTrim));
    const emblemTex = track(createEmblemTexture(palette.giTrim, palette.emblemChar));
    const faceTex = track(createAnimeFaceTexture(palette.skin, palette.eyeColor, isFlame));
    const shadowTex = track(createContactShadowTexture());

    this.giMat = std({ map: fabricTex, roughness: 0.72, metalness: 0.04 });
    const pantsMat = std({ color: palette.giSecondary, roughness: 0.78, metalness: 0.06 });
    const trimMat = std({ color: palette.giTrim, roughness: 0.42, metalness: 0.22 });
    const sashMat = std({ color: palette.sash, roughness: 0.5, metalness: 0.14 });
    const skinMat = std({ color: palette.skin, roughness: 0.54, metalness: 0.02 });
    const faceMat = std({ map: faceTex, roughness: 0.52, metalness: 0.02 });
    const hairMat = std({ color: palette.hair, roughness: 0.36, metalness: 0.24 });
    const hairTipMat = std({
      color: palette.hairHighlight,
      emissive: isFlame ? 0x4c0519 : 0x0ea5e9,
      emissiveIntensity: isFlame ? 0.18 : 0.45,
      roughness: 0.32,
      metalness: 0.3,
    });
    const bootMat = std({ color: palette.boot, roughness: 0.38, metalness: 0.28 });
    const soleMat = std({ color: 0x090b10, roughness: 0.85, metalness: 0.05 });
    const goldMat = std({ color: 0xefc262, roughness: 0.24, metalness: 0.85 });
    const armorMat = std({
      color: isFlame ? 0x8f152e : 0x162547,
      roughness: 0.28,
      metalness: 0.62,
    });
    const armorGlowMat = std({
      color: palette.accentGlow,
      emissive: palette.accentGlow,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    const scarfMat = std({ color: isFlame ? 0xc81e45 : 0x1d4ed8, roughness: 0.65, metalness: 0.05 });

    this.gloveMatL = track(
      new THREE.MeshStandardMaterial({
        color: palette.giTrim,
        emissive: palette.accentGlow,
        emissiveIntensity: this.baseEmissiveIntensity,
        roughness: 0.34,
        metalness: 0.28,
      })
    );
    this.gloveMatR = track(this.gloveMatL.clone());

    this.bootGlowMatL = track(
      new THREE.MeshStandardMaterial({
        color: palette.giTrim,
        emissive: palette.accentGlow,
        emissiveIntensity: this.baseEmissiveIntensity,
        roughness: 0.34,
        metalness: 0.38,
      })
    );
    this.bootGlowMatR = track(this.bootGlowMatL.clone());

    const shadowMat = track(
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );

    // ---------- Contact Shadow, Ground Aura Ring, Speed Trail & Energy Slash Arc ----------
    this.contactShadow = mk(
      track(new THREE.PlaneGeometry(1.95, 1.95)),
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
        opacity: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.auraRing = mk(
      track(new THREE.RingGeometry(0.46, 0.72, 40)),
      this.auraRingMat,
      this.root,
      0,
      0.025,
      0
    );
    this.auraRing.rotation.x = -Math.PI / 2;
    this.auraRing.castShadow = false;
    this.auraRing.receiveShadow = false;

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
    this.trailMesh = mk(
      track(new THREE.ConeGeometry(0.46, 2.1, 18, 1, true)),
      this.trailMat,
      this.root,
      0,
      1.05,
      -1.25
    );
    this.trailMesh.rotation.x = -Math.PI / 2;
    this.trailMesh.castShadow = false;
    this.trailMesh.receiveShadow = false;

    // Crescent energy slash arc shown right on strike contact!
    this.slashArcMat = track(
      new THREE.MeshBasicMaterial({
        color: palette.accentGlow,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.slashArc = mk(
      track(new THREE.RingGeometry(0.45, 0.78, 28, 1, -Math.PI * 0.42, Math.PI * 0.84)),
      this.slashArcMat,
      this.root,
      0,
      1.28,
      0.55
    );
    this.slashArc.castShadow = false;
    this.slashArc.receiveShadow = false;

    // ---------- Body Pivot (pelvis height y = 0.96) ----------
    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.set(0, 0.96, 0);
    this.root.add(this.bodyPivot);

    // Sculpted pelvis + flared martial gi/hakama skirt (LatheGeometry — zero boxy blocks)
    const pelvisGeo = track(
      createLathe(
        [
          [0.08, -0.14],
          [0.23, -0.1],
          [0.25, 0.0],
          [0.22, 0.1],
          [0.2, 0.14],
        ],
        24
      )
    );
    mk(pelvisGeo, pantsMat, this.bodyPivot, 0, 0, 0, 1.0, 1.0, 0.74);

    const skirtGeo = track(
      createLathe(
        [
          [0.33, -0.32],
          [0.3, -0.18],
          [0.26, -0.02],
          [0.23, 0.12],
        ],
        28
      )
    );
    mk(skirtGeo, this.giMat, this.bodyPivot, 0, 0.02, 0, 1.02, 1.0, 0.76);

    // Sculpted layered Obi sash + knot + curved hanging ribbons
    const obiGeo = track(
      createLathe(
        [
          [0.258, -0.055],
          [0.272, 0.0],
          [0.264, 0.055],
        ],
        28
      )
    );
    mk(obiGeo, sashMat, this.bodyPivot, 0, 0.11, 0, 1.0, 1.0, 0.75);

    const knotGeo = track(new THREE.SphereGeometry(0.068, 16, 12));
    mk(knotGeo, goldMat, this.bodyPivot, 0, 0.11, 0.195, 1.15, 0.9, 0.65);
    if (!isFlame) {
      mk(track(new THREE.SphereGeometry(0.032, 12, 10)), armorGlowMat, this.bodyPivot, 0, 0.11, 0.232, 1, 1, 0.5);
    }

    const buildBeltTail = (side: -1 | 1): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.055, 0.09, 0.2);
      const ribbonGeo = track(
        createTaperedStrand(
          [
            [0, 0, 0],
            [side * 0.04, -0.12, 0.04],
            [side * 0.07, -0.25, 0.02],
            [side * 0.09, -0.38, 0.06],
          ],
          0.034,
          0.018,
          12,
          8
        )
      );
      mk(ribbonGeo, sashMat, g, 0, 0, 0, 1, 1, 0.45);
      this.bodyPivot.add(g);
      return g;
    };
    this.beltTailL = buildBeltTail(-1);
    this.beltTailR = buildBeltTail(1);

    // ---------- Torso Pivot (Sculpted athletic V-taper via LatheGeometry) ----------
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.set(0, 0.14, 0);
    this.bodyPivot.add(this.torsoPivot);

    const torsoGeo = track(
      createLathe(
        [
          [0.205, 0.0],
          [0.215, 0.12],
          [0.265, 0.28],
          [0.315, 0.44],
          [0.32, 0.54],
          [0.22, 0.61],
          [0.12, 0.63],
        ],
        28
      )
    );
    mk(torsoGeo, this.giMat, this.torsoPivot, 0, 0, 0, 1.0, 1.0, 0.66);

    // Sculpted crossed kimono lapels (curved TubeGeometry wrapping naturally over the chest)
    const lapelLeftGeo = track(
      createTaperedStrand(
        [
          [-0.1, 0.61, 0.06],
          [-0.11, 0.47, 0.19],
          [-0.02, 0.26, 0.2],
          [0.08, 0.06, 0.155],
        ],
        0.042,
        0.036,
        14,
        10
      )
    );
    const lapelRightGeo = track(
      createTaperedStrand(
        [
          [0.1, 0.61, 0.06],
          [0.11, 0.47, 0.2],
          [0.01, 0.28, 0.21],
          [-0.08, 0.08, 0.16],
        ],
        0.042,
        0.036,
        14,
        10
      )
    );
    mk(lapelLeftGeo, trimMat, this.torsoPivot, 0, 0, 0, 1, 1, 0.72);
    mk(lapelRightGeo, trimMat, this.torsoPivot, 0, 0, 0, 1, 1, 0.72);

    // Subtle chest V-neck skin contour
    const chestSkinGeo = track(new THREE.SphereGeometry(0.11, 16, 12));
    mk(chestSkinGeo, skinMat, this.torsoPivot, 0, 0.46, 0.135, 0.85, 1.35, 0.55);

    // Back martial emblem seal + chest crest
    const emblemMat = track(
      new THREE.MeshBasicMaterial({ map: emblemTex, transparent: true, side: THREE.DoubleSide })
    );
    const backEmblem = mk(
      track(new THREE.CircleGeometry(0.14, 28)),
      emblemMat,
      this.torsoPivot,
      0,
      0.34,
      -0.215
    );
    backEmblem.rotation.y = Math.PI;
    backEmblem.castShadow = false;
    const chestCrest = mk(
      track(new THREE.CircleGeometry(0.038, 20)),
      emblemMat,
      this.torsoPivot,
      0.14,
      0.44,
      0.205
    );
    chestCrest.castShadow = false;

    // ---------- Head Pivot (Sculpted head + Painted Anime Face + Flowing Curved Hair) ----------
    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.63, 0);
    this.torsoPivot.add(this.headPivot);

    // Organic neck
    const neckGeo = track(
      createLathe(
        [
          [0.095, -0.04],
          [0.076, 0.03],
          [0.072, 0.1],
        ],
        16
      )
    );
    mk(neckGeo, skinMat, this.headPivot, 0, 0, 0);

    // Sculpted collar scarf ring
    const collarGeo = track(new THREE.TorusGeometry(0.132, 0.038, 12, 28));
    mk(collarGeo, scarfMat, this.headPivot, 0, -0.02, 0).rotation.x = Math.PI / 2;

    // Flame fighter wears a dynamic curved scarf tail
    if (isFlame) {
      this.scarfTail = new THREE.Group();
      this.scarfTail.position.set(-0.04, -0.02, -0.14);
      const scarfGeo = track(
        createTaperedStrand(
          [
            [0, 0, 0],
            [-0.03, -0.14, -0.12],
            [0.02, -0.32, -0.22],
            [-0.04, -0.48, -0.34],
          ],
          0.055,
          0.024,
          16,
          10
        )
      );
      mk(scarfGeo, scarfMat, this.scarfTail, 0, 0, 0, 1.25, 1, 0.4);
      this.headPivot.add(this.scarfTail);
    } else {
      this.scarfTail = null;
    }

    // Head base group
    const headBase = new THREE.Group();
    headBase.position.set(0, 0.23, 0.01);
    this.headPivot.add(headBase);

    // Smooth sculpted anime head sphere with subtle chin taper; rotated so UV u=0.5 faces +Z!
    const headGeo = track(new THREE.SphereGeometry(0.205, 32, 24));
    const hPos = headGeo.attributes.position;
    for (let i = 0; i < hPos.count; i++) {
      let x = hPos.getX(i);
      let y = hPos.getY(i);
      let z = hPos.getZ(i);
      // Taper jaw/chin cleanly below eye line
      if (y < -0.02) {
        const chinFactor = Math.min(1, (-y - 0.02) / 0.19);
        x *= 1 - chinFactor * 0.24;
        z *= 1 - chinFactor * 0.1;
        y -= chinFactor * 0.028;
      } else {
        x *= 0.96;
        y *= 1.04;
      }
      hPos.setXYZ(i, x, y, z);
    }
    headGeo.computeVertexNormals();
    const headMesh = mk(headGeo, faceMat, headBase, 0, 0, 0);
    // SphereGeometry u=0.5 is at -X, so rotating Y by -PI/2 puts u=0.5 directly on +Z (facing opponent!)
    headMesh.rotation.y = -Math.PI / 2;

    // Sculpted ears
    const earGeo = track(new THREE.SphereGeometry(0.038, 12, 10));
    mk(earGeo, skinMat, headBase, -0.195, -0.01, -0.01, 0.52, 1.15, 0.78);
    mk(earGeo, skinMat, headBase, 0.195, -0.01, -0.01, 0.52, 1.15, 0.78);

    // Smooth hair cap covering crown & back
    const hairCapGeo = track(
      new THREE.SphereGeometry(0.217, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.62)
    );
    const hairCap = mk(hairCapGeo, hairMat, headBase, 0, 0.015, -0.012, 0.98, 1.07, 1.02);
    hairCap.rotation.x = -0.14;

    // Helper to add sculpted curved hair strands
    const addHairLock = (
      pts: Array<[number, number, number]>,
      rBase: number,
      rTip: number,
      mat: THREE.Material = hairMat
    ) => {
      const geo = track(createTaperedStrand(pts, rBase, rTip, 12, 8));
      mk(geo, mat, headBase);
    };

    this.ponyPivot = null;

    if (isFlame) {
      // Dynamic anime swept-back flame hair locks (curved, organic — zero rigid cones!)
      addHairLock([[0, 0.2, 0.03], [0, 0.29, -0.08], [0, 0.34, -0.24]], 0.068, 0.012);
      addHairLock([[-0.07, 0.18, 0.03], [-0.14, 0.26, -0.09], [-0.19, 0.29, -0.24]], 0.06, 0.01);
      addHairLock([[0.07, 0.18, 0.03], [0.14, 0.26, -0.09], [0.19, 0.29, -0.24]], 0.06, 0.01);
      addHairLock([[-0.14, 0.12, -0.02], [-0.24, 0.15, -0.14], [-0.28, 0.12, -0.27]], 0.055, 0.01);
      addHairLock([[0.14, 0.12, -0.02], [0.24, 0.15, -0.14], [0.28, 0.12, -0.27]], 0.055, 0.01);
      addHairLock([[0, 0.12, -0.16], [0, 0.1, -0.28], [0, 0.03, -0.37]], 0.065, 0.012, hairTipMat);
      addHairLock([[-0.09, 0.1, -0.15], [-0.14, 0.05, -0.27], [-0.16, -0.04, -0.34]], 0.055, 0.01);
      addHairLock([[0.09, 0.1, -0.15], [0.14, 0.05, -0.27], [0.16, -0.04, -0.34]], 0.055, 0.01);
      // Stylish front bangs framing forehead
      addHairLock([[-0.04, 0.2, 0.1], [-0.08, 0.15, 0.2], [-0.1, 0.06, 0.22]], 0.038, 0.008);
      addHairLock([[0.03, 0.2, 0.11], [0.06, 0.15, 0.21], [0.07, 0.07, 0.22]], 0.036, 0.008);
      addHairLock([[-0.15, 0.1, 0.09], [-0.19, 0.0, 0.13], [-0.18, -0.09, 0.12]], 0.035, 0.008);
      addHairLock([[0.15, 0.1, 0.09], [0.19, 0.0, 0.13], [0.18, -0.09, 0.12]], 0.035, 0.008);
    } else {
      // Sleek shinobi side-swept bangs + high flowing curved ponytail
      addHairLock([[-0.06, 0.2, 0.09], [-0.12, 0.14, 0.2], [-0.15, 0.04, 0.2]], 0.042, 0.008);
      addHairLock([[0.01, 0.21, 0.1], [0.04, 0.15, 0.21], [0.06, 0.05, 0.21]], 0.04, 0.008);
      addHairLock([[0.09, 0.19, 0.08], [0.15, 0.12, 0.18], [0.18, 0.02, 0.17]], 0.038, 0.008);
      addHairLock([[-0.16, 0.09, 0.07], [-0.2, -0.02, 0.1], [-0.19, -0.12, 0.08]], 0.038, 0.008);
      addHairLock([[0.16, 0.09, 0.07], [0.2, -0.02, 0.1], [0.19, -0.12, 0.08]], 0.038, 0.008);

      // Flowing multi-strand high ponytail
      this.ponyPivot = new THREE.Group();
      this.ponyPivot.position.set(0, 0.18, -0.17);
      headBase.add(this.ponyPivot);

      const tieGeo = track(new THREE.TorusGeometry(0.052, 0.015, 8, 20));
      mk(tieGeo, armorGlowMat, this.ponyPivot, 0, 0, 0).rotation.x = Math.PI / 2;

      const pStrandMain = track(
        createTaperedStrand(
          [
            [0, 0, 0],
            [0, 0.03, -0.12],
            [0, -0.12, -0.24],
            [0, -0.34, -0.3],
            [0, -0.52, -0.35],
          ],
          0.058,
          0.012,
          18,
          10
        )
      );
      const pStrandL = track(
        createTaperedStrand(
          [
            [-0.02, 0, 0],
            [-0.07, -0.04, -0.13],
            [-0.1, -0.22, -0.22],
            [-0.12, -0.4, -0.28],
          ],
          0.038,
          0.009,
          14,
          8
        )
      );
      const pStrandR = track(
        createTaperedStrand(
          [
            [0.02, 0, 0],
            [0.07, -0.04, -0.13],
            [0.1, -0.22, -0.22],
            [0.12, -0.4, -0.28],
          ],
          0.038,
          0.009,
          14,
          8
        )
      );
      mk(pStrandMain, hairMat, this.ponyPivot);
      mk(pStrandL, hairTipMat, this.ponyPivot);
      mk(pStrandR, hairTipMat, this.ponyPivot);
    }

    // Sculpted Hachimaki headband + forehead crest + curved flowing tails
    const bandGeo = track(new THREE.TorusGeometry(0.207, 0.024, 10, 32));
    const band = mk(bandGeo, isFlame ? trimMat : armorMat, headBase, 0, 0.082, -0.005);
    band.rotation.x = Math.PI / 2;
    band.scale.set(0.98, 1.02, 1.0);

    // Curved forehead plate
    const plateGeo = track(
      new THREE.CylinderGeometry(0.214, 0.214, 0.052, 16, 1, true, -0.35, 0.7)
    );
    mk(plateGeo, isFlame ? goldMat : armorMat, headBase, 0, 0.082, 0);
    if (!isFlame) {
      const visorStrip = track(
        new THREE.CylinderGeometry(0.217, 0.217, 0.014, 16, 1, true, -0.26, 0.52)
      );
      mk(visorStrip, armorGlowMat, headBase, 0, 0.082, 0);
    }

    const buildBandTail = (side: -1 | 1): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.035, 0.075, -0.21);
      const ribbon = track(
        createTaperedStrand(
          [
            [0, 0, 0],
            [side * 0.04, -0.08, -0.1],
            [side * 0.07, -0.2, -0.18],
            [side * 0.1, -0.34, -0.24],
          ],
          0.026,
          0.012,
          12,
          8
        )
      );
      mk(ribbon, isFlame ? trimMat : sashMat, g, 0, 0, 0, 1.2, 1, 0.35);
      headBase.add(g);
      return g;
    };
    this.tailLeft = buildBandTail(-1);
    this.tailRight = buildBandTail(1);

    // ---------- Sculpted Arms (Organic Lathe biceps/forearms + curved pauldrons + detailed fists) ----------
    const upperArmGeo = track(
      createLathe(
        [
          [0.064, -0.31],
          [0.076, -0.22],
          [0.086, -0.12],
          [0.088, -0.04],
          [0.068, 0.02],
        ],
        18
      )
    );
    const forearmGeo = track(
      createLathe(
        [
          [0.052, -0.31],
          [0.062, -0.2],
          [0.074, -0.08],
          [0.066, 0.0],
        ],
        18
      )
    );
    const bracerGeo = track(
      createLathe(
        [
          [0.066, -0.29],
          [0.074, -0.2],
          [0.082, -0.1],
        ],
        18
      )
    );
    const sleeveGeo = track(
      createLathe(
        [
          [0.122, -0.2],
          [0.114, -0.09],
          [0.102, 0.0],
        ],
        18
      )
    );
    const pauldronGeo = track(
      new THREE.SphereGeometry(0.145, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)
    );

    const buildArm = (side: -1 | 1, gloveMat: THREE.MeshStandardMaterial) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.355, 0.52, 0);
      this.torsoPivot.add(shoulder);

      // Deltoid cap & gi sleeve / curved armor pauldron
      mk(track(new THREE.SphereGeometry(0.102, 16, 12)), isFlame ? this.giMat : armorMat, shoulder);
      if (isFlame) {
        mk(sleeveGeo, this.giMat, shoulder, 0, -0.01, 0);
        mk(track(new THREE.TorusGeometry(0.12, 0.013, 8, 22)), trimMat, shoulder, 0, -0.21, 0).rotation.x =
          Math.PI / 2;
      }

      const pauldron = mk(pauldronGeo, armorMat, shoulder, side * 0.02, 0.035, 0, 1.0, 0.78, 1.02);
      pauldron.rotation.z = side * -0.36;
      const pRim = mk(
        track(new THREE.TorusGeometry(0.138, 0.012, 8, 24)),
        goldMat,
        shoulder,
        side * 0.042,
        -0.025,
        0
      );
      pRim.rotation.set(Math.PI / 2, 0, side * -0.36);

      // Sculpted upper arm
      mk(upperArmGeo, skinMat, shoulder, 0, 0, 0);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.31, 0);
      shoulder.add(elbow);
      mk(track(new THREE.SphereGeometry(0.064, 14, 10)), skinMat, elbow);

      // Sculpted forearm + armored bracer + gold cuff
      mk(forearmGeo, skinMat, elbow, 0, 0, 0);
      mk(bracerGeo, gloveMat, elbow, 0, 0, 0);
      mk(track(new THREE.TorusGeometry(0.082, 0.011, 8, 20)), goldMat, elbow, 0, -0.1, 0).rotation.x =
        Math.PI / 2;

      // Sculpted rounded martial fist
      const hand = new THREE.Group();
      hand.position.set(0, -0.34, 0.015);
      elbow.add(hand);
      mk(track(new THREE.SphereGeometry(0.072, 16, 12)), gloveMat, hand, 0, 0, 0.01, 1.02, 0.92, 1.15);
      // Knuckle ridge & thumb
      mk(track(new THREE.CapsuleGeometry(0.024, 0.068, 6, 10)), goldMat, hand, 0, 0.018, 0.062).rotation.z =
        Math.PI / 2;
      const thumb = mk(
        track(new THREE.CapsuleGeometry(0.022, 0.048, 6, 10)),
        gloveMat,
        hand,
        side * -0.056,
        -0.01,
        0.04
      );
      thumb.rotation.z = side * 0.85;

      return { shoulder, elbow };
    };

    const leftArm = buildArm(-1, this.gloveMatL);
    const rightArm = buildArm(1, this.gloveMatR);
    this.shoulderL = leftArm.shoulder;
    this.elbowL = leftArm.elbow;
    this.shoulderR = rightArm.shoulder;
    this.elbowR = rightArm.elbow;

    // ---------- Sculpted Legs (Organic Lathe thighs/calves + curved knee/shin armor + rounded boots) ----------
    const thighGeo = track(
      createLathe(
        [
          [0.092, -0.44],
          [0.112, -0.32],
          [0.132, -0.16],
          [0.134, -0.04],
          [0.11, 0.02],
        ],
        20
      )
    );
    const calfGeo = track(
      createLathe(
        [
          [0.064, -0.39],
          [0.078, -0.26],
          [0.096, -0.12],
          [0.088, 0.0],
        ],
        20
      )
    );
    const shinGreaveGeo = track(
      new THREE.CylinderGeometry(0.096, 0.076, 0.25, 14, 1, false, -Math.PI * 0.45, Math.PI * 0.9)
    );
    const kneePadGeo = track(new THREE.SphereGeometry(0.088, 16, 12, -Math.PI * 0.45, Math.PI * 0.9, 0.3, Math.PI * 0.55));

    const buildLeg = (side: -1 | 1, glowMat: THREE.MeshStandardMaterial) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.155, -0.06, 0);
      this.bodyPivot.add(hip);

      mk(thighGeo, pantsMat, hip, 0, 0, 0);

      const knee = new THREE.Group();
      knee.position.set(0, -0.44, 0);
      hip.add(knee);

      mk(track(new THREE.SphereGeometry(0.088, 14, 10)), pantsMat, knee);
      mk(kneePadGeo, armorMat, knee, 0, 0.01, 0.02);
      mk(calfGeo, pantsMat, knee, 0, 0, 0);
      mk(shinGreaveGeo, glowMat, knee, 0, -0.2, 0.012);
      mk(track(new THREE.TorusGeometry(0.074, 0.012, 8, 18)), goldMat, knee, 0, -0.33, 0).rotation.x =
        Math.PI / 2;

      // Sculpted rounded martial boot (no flat boxy brick!)
      const foot = new THREE.Group();
      foot.position.set(0, -0.4, 0.05);
      knee.add(foot);
      mk(track(new THREE.CapsuleGeometry(0.068, 0.13, 8, 14)), bootMat, foot, 0, 0.005, 0.04, 1.05, 0.72, 1.0).rotation.x =
        Math.PI / 2;
      mk(track(new THREE.CapsuleGeometry(0.072, 0.14, 8, 14)), soleMat, foot, 0, -0.032, 0.04, 1.08, 0.35, 1.0).rotation.x =
        Math.PI / 2;
      mk(track(new THREE.TorusGeometry(0.072, 0.012, 8, 18)), glowMat, foot, 0, 0.035, 0.02).rotation.x =
        Math.PI * 0.35;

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
        ? 1.2
        : skill === "roundhouse_kick"
        ? 1.15
        : skill === "power_hook"
        ? 1.08
        : skill === "front_kick"
        ? 1.04
        : 0.98;
  }

  /** Milliseconds from attack start until the strike lands at point-blank range */
  public getContactDelayMs(): number {
    return this.animDuration * 0.46 * 1000;
  }

  public triggerHit(): void {
    if (this.anim === "ko") return;
    this.anim = "hit";
    this.animTime = 0;
    this.animDuration = 0.56;
    this.hitFlashTimer = 0.26;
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
    this.animDuration = 1.15;
    this.hitFlashTimer = 0.38;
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
    const baseRotY = this.slot === 1 ? -0.18 : 0.18;

    // Return transient animations cleanly back to idle
    if (
      this.anim !== "idle" &&
      this.anim !== "ko" &&
      this.anim !== "victory" &&
      this.animTime >= this.animDuration
    ) {
      if (this.anim === "roundhouse_kick") {
        this.bodyPivot.rotation.y = baseRotY;
      }
      this.anim = "idle";
      this.animTime = 0;
    }

    const attacking = isAttackAnim(this.anim);
    const p = Math.min(1, this.animTime / Math.max(0.01, this.animDuration));
    const dash = attacking ? dashEnvelope(p) : 0;
    const s = attacking ? strikeEnvelope(p) : 0;
    const hop = attacking ? retreatHopEnvelope(p) : 0;

    // Target pose variables
    let bodyY = 0.96 + Math.sin(t * 3.4) * 0.03;
    let bodyRotX = 0.06;
    let bodyRotY = baseRotY;
    let bodyRotZ = 0;

    let torsoRotX = 0.08;
    let torsoRotY = 0.12;
    let headRotX = -0.04;
    let headRotY = -0.1;

    // Martial guard stance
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
    let auraTarget = 0.08;
    let slashOpacity = 0;
    let slashTiltZ = 0;

    if (this.anim === "jab_punch") {
      torsoRotY = -0.82 * s;
      torsoRotX = 0.28 * s;
      bodyY = 0.94 + s * 0.04 + hop * 0.22;
      shRX = -1.62 * s - 0.88 * (1 - s);
      elRX = -0.06 * s - 1.48 * (1 - s);
      shLX = -0.6;
      elLX = -1.7;
      hipLX = -0.42 * dash;
      kneeLX = 0.3 + 0.35 * dash;
      hipRX = 0.46 * dash;
      gloveGlowR = 0.25 + s * 2.8;
      auraTarget = 0.15 + s * 0.5;
      slashOpacity = s * 0.85;
      slashTiltZ = 0.1;
    } else if (this.anim === "power_hook") {
      const windup =
        p > 0.16 && p < 0.34
          ? smooth01((p - 0.16) / 0.18)
          : p >= 0.34 && p < 0.42
          ? 1
          : 0;
      torsoRotY = windup * 0.72 - s * 1.25;
      torsoRotX = 0.32 * s;
      bodyY = 0.92 + s * 0.08 + hop * 0.22;
      shLX = -1.48 * s - 0.9 * (1 - s);
      shLZ = 0.9 * s + 0.18;
      elLX = -0.52 * s - 1.3 * (1 - s);
      shRX = -0.7;
      elRX = -1.6;
      hipLX = -0.35 * dash;
      kneeLX = 0.3 + 0.4 * dash;
      hipRX = 0.42 * dash;
      gloveGlowL = 0.25 + s * 3.2;
      auraTarget = 0.18 + s * 0.55;
      slashOpacity = s * 0.92;
      slashTiltZ = -0.35;
    } else if (this.anim === "front_kick") {
      bodyY = 0.98 + s * 0.08 + hop * 0.22;
      bodyRotX = -0.3 * s + 0.06 * (1 - s);
      torsoRotY = 0.26 * s;
      hipRX = -1.7 * s + 0.2 * (1 - s);
      kneeRX = 0.06 * s + 0.35 * (1 - s);
      hipLX = 0.12 * s - 0.24 * (1 - s);
      kneeLX = 0.18 * s + 0.42 * (1 - s);
      shLX = -0.55;
      elLX = -1.55;
      shRX = -0.45;
      elRX = -1.45;
      bootGlowR = 0.25 + s * 3.0;
      auraTarget = 0.15 + s * 0.5;
      slashOpacity = s * 0.85;
      slashTiltZ = 1.4;
    } else if (this.anim === "roundhouse_kick") {
      const spinP = smooth01((p - 0.24) / 0.4);
      bodyY = 1.0 + s * 0.22 + hop * 0.22;
      bodyRotY = baseRotY + spinP * Math.PI * 2;
      bodyRotZ = -0.46 * s;
      hipRX = -1.5 * s;
      hipRZ = -0.68 * s;
      kneeRX = 0.1 * s + 0.3 * (1 - s);
      shLX = -1.1;
      shLZ = 0.65 * s + 0.2;
      shRX = -1.1;
      shRZ = -0.65 * s - 0.2;
      bootGlowR = 0.3 + s * 3.4;
      auraTarget = 0.2 + s * 0.6;
      slashOpacity = s * 0.95;
      slashTiltZ = 0.4;
    } else if (this.anim === "dragon_kick") {
      const arc = Math.sin(Math.min(1, p) * Math.PI);
      bodyY = 0.98 + arc * 0.82;
      bodyRotX = -0.36 * s;
      bodyRotY = baseRotY + s * 0.55;
      hipRX = -1.76 * s;
      kneeRX = 0.04;
      hipLX = -0.88 * arc;
      kneeLX = 1.38 * arc;
      shLX = -2.15 * s;
      shRX = 0.65 * s;
      elLX = -0.35;
      elRX = -0.45;
      bootGlowR = 0.35 + s * 3.8;
      gloveGlowL = 0.25 + s * 2.0;
      auraTarget = 0.25 + s * 0.7;
      slashOpacity = s * 1.0;
      slashTiltZ = -0.5;
    } else if (this.anim === "hit") {
      const recoil = Math.sin(p * Math.PI);
      bodyY = 0.94 - recoil * 0.06;
      bodyRotX = -0.34 * recoil;
      torsoRotX = -0.4 * recoil;
      headRotX = -0.36 * recoil;
      shLX = -0.22;
      shLZ = 0.72 * recoil + 0.2;
      elLX = -0.55;
      shRX = -0.22;
      shRZ = -0.72 * recoil - 0.2;
      elRX = -0.55;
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
      auraTarget = 0.4 + Math.sin(t * 5) * 0.08;
    }

    // ---- Horizontal Motion: unmistakable sprint right up to opponent's guard, then agile retreat ----
    const speed = this.anim === "idle" ? 10 : 18;
    if (attacking) {
      const opp = this.opponent;
      const oppX = opp ? opp.root.position.x : this.homeX + this.facingSign * 4.4;
      const closeX = oppX - this.facingSign * 0.85;
      const reach = Math.max(0, (closeX - this.homeX) * this.facingSign);
      const targetX = this.homeX + this.facingSign * reach;
      this.root.position.x = this.attackStartX + (targetX - this.attackStartX) * dash;
    } else {
      let rootX = this.homeX;
      if (this.anim === "hit") {
        rootX = this.homeX - this.facingSign * Math.sin(p * Math.PI) * 0.62;
      } else if (this.anim === "ko") {
        const fall = Math.min(1, p * 1.45);
        rootX = this.homeX - this.facingSign * (1 - Math.pow(1 - fall, 3)) * 0.92;
      }
      this.root.position.x = THREE.MathUtils.damp(this.root.position.x, rootX, speed, dt);
    }

    // ---- Locomotion: high-cadence sprint stride derived from live horizontal speed ----
    const dx = this.root.position.x - this.prevRootX;
    this.prevRootX = this.root.position.x;
    const vx = Math.abs(dx) / Math.max(dt, 0.001);
    const movingForward = dx * this.facingSign >= 0;
    const strideTarget = Math.min(1, Math.max(0, (vx - 0.35) / 2.8));
    this.stride = THREE.MathUtils.damp(this.stride, strideTarget, 16, dt);
    this.runPhase += dt * (10 + vx * 2.8);

    const runnable = this.anim === "idle" || attacking || this.anim === "miss";
    if (runnable && this.stride > 0.03) {
      const runWeight = this.stride * (1 - s);
      const swing = Math.sin(this.runPhase) * 1.05 * runWeight;
      hipLX += swing;
      hipRX -= swing;
      kneeLX += Math.max(0, -Math.sin(this.runPhase)) * 1.15 * runWeight;
      kneeRX += Math.max(0, Math.sin(this.runPhase)) * 1.15 * runWeight;
      bodyRotX += (movingForward ? 0.36 : -0.14) * runWeight;
      bodyY -= 0.04 * runWeight;
      if (movingForward) {
        shLX += swing * 0.5;
        shRX -= swing * 0.5;
      }
    }

    // Smooth exponential damping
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
    this.torsoPivot.scale.y = 1 + Math.sin(t * 3.4) * 0.012;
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

    // Secondary cloth, ribbon, scarf & ponytail flow
    const moving = Math.min(1, this.stride + (this.anim !== "idle" ? 0.45 : 0));
    const wind = Math.sin(t * 5.2) * 0.16 + moving * 0.55;
    this.tailLeft.rotation.x = 0.15 + wind;
    this.tailRight.rotation.x = 0.2 + Math.cos(t * 4.8) * 0.14 + moving * 0.5;
    this.beltTailL.rotation.x = Math.sin(t * 4.1) * 0.08 + moving * 0.45;
    this.beltTailR.rotation.x = Math.cos(t * 3.7) * 0.08 + moving * 0.5;
    if (this.scarfTail) {
      this.scarfTail.rotation.x = 0.12 + Math.sin(t * 4.6) * 0.14 + moving * 0.72;
      this.scarfTail.rotation.z = Math.sin(t * 3.3) * 0.12;
    }
    if (this.ponyPivot) {
      this.ponyPivot.rotation.x = 0.18 + Math.sin(t * 3.8) * 0.1 + moving * 0.62;
    }

    // Strike energy glow on fists & boots
    this.gloveMatL.emissiveIntensity = THREE.MathUtils.damp(this.gloveMatL.emissiveIntensity, gloveGlowL, 14, dt);
    this.gloveMatR.emissiveIntensity = THREE.MathUtils.damp(this.gloveMatR.emissiveIntensity, gloveGlowR, 14, dt);
    this.bootGlowMatL.emissiveIntensity = THREE.MathUtils.damp(this.bootGlowMatL.emissiveIntensity, bootGlowL, 14, dt);
    this.bootGlowMatR.emissiveIntensity = THREE.MathUtils.damp(this.bootGlowMatR.emissiveIntensity, bootGlowR, 14, dt);

    // Hit flash on gi
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      this.giMat.emissive.setHex(0xff5252);
      this.giMat.emissiveIntensity = (this.hitFlashTimer / 0.26) * 0.85;
    } else if (this.giMat.emissiveIntensity > 0.001) {
      this.giMat.emissiveIntensity = 0;
    }

    // Ground aura ring pulse
    this.auraRingMat.opacity = THREE.MathUtils.damp(this.auraRingMat.opacity, 0.14 + auraTarget * 1.1, 10, dt);
    const ringScale = 1 + Math.sin(t * 3) * 0.05 + s * 0.4;
    this.auraRing.scale.set(ringScale, ringScale, 1);

    // Speed dash trail cone behind sprinting fighter
    const trailTarget = movingForward ? this.stride * 0.65 : this.stride * 0.22;
    this.trailMat.opacity = THREE.MathUtils.damp(this.trailMat.opacity, trailTarget, 18, dt);
    this.trailMesh.visible = this.trailMat.opacity > 0.01;
    this.trailMesh.scale.set(1, 0.6 + this.stride * 1.0, 1);

    // Point-blank crescent energy slash arc
    this.slashArcMat.opacity = THREE.MathUtils.damp(this.slashArcMat.opacity, slashOpacity, 22, dt);
    this.slashArc.visible = this.slashArcMat.opacity > 0.02;
    this.slashArc.rotation.set(0.15, 0, slashTiltZ + s * 0.5);
    const slashScale = 0.75 + s * 0.65;
    this.slashArc.scale.set(slashScale, slashScale, 1);

    // Grounded contact shadow scaling
    const airFactor = Math.max(0.45, 1 - Math.max(0, this.bodyPivot.position.y - 0.96) * 0.45);
    this.contactShadow.scale.set(airFactor, airFactor, 1);
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

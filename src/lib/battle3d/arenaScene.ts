import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { BattleSkillType } from "@/types/battle";
import {
  ArticulatedFighter,
  PLAYER1_PALETTE,
  PLAYER2_PALETTE,
} from "./fighterModel";

export type CameraPreset = "cinematic" | "arcade" | "closeup";

interface SparkParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

interface PetalParticle {
  pos: THREE.Vector3;
  rot: THREE.Euler;
  velY: number;
  driftPhase: number;
  scale: number;
}

// Module-level reusable math helpers (zero allocation inside frame loop)
const _dummy = new THREE.Object3D();
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _currentLookAt = new THREE.Vector3(0, 1.35, 0);

function detectSoftwareWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") || probe.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return false;
    const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
    const isSoft = /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(rendererStr);
    const lose = gl.getExtension("WEBGL_lose_context");
    lose?.loseContext();
    return isSoft;
  } catch {
    return false;
  }
}

function createDojoRingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  // Warm polished cypress wood base
  ctx.fillStyle = "#c99b66";
  ctx.fillRect(0, 0, 512, 512);

  // Wood plank seams & subtle grain variation
  const plankCount = 16;
  const plankH = 512 / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const shade = (i % 3) * 6 - 6;
    ctx.fillStyle = `rgb(${202 + shade}, ${156 + shade}, ${104 + shade})`;
    ctx.fillRect(0, i * plankH, 512, plankH - 1);
    ctx.fillStyle = "rgba(85, 52, 24, 0.25)";
    ctx.fillRect(0, (i + 1) * plankH - 1.5, 512, 1.5);
  }

  // Subtle wood grain strokes
  ctx.strokeStyle = "rgba(110, 68, 30, 0.12)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 90; i++) {
    const y = (i * 5.7) % 512;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + ((i % 2 ? 1 : -1) * 4), 340, y - 3, 512, y);
    ctx.stroke();
  }

  // Outer dojo boundary ring
  ctx.strokeStyle = "#8c1d35";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(256, 256, 224, 0, Math.PI * 2);
  ctx.stroke();

  // Inner gold combat line
  ctx.strokeStyle = "#e3b768";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 256, 206, 0, Math.PI * 2);
  ctx.stroke();

  // Center confrontation emblem
  ctx.strokeStyle = "rgba(140, 29, 53, 0.42)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(256, 256, 62, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(256, 178);
  ctx.lineTo(256, 334);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createCourtyardGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#353945";
  ctx.fillRect(0, 0, 512, 512);

  // Courtyard stone tile grid
  const step = 64;
  for (let y = 0; y < 512; y += step) {
    for (let x = 0; x < 512; x += step) {
      const offset = ((y / step) % 2) * (step / 2);
      const tone = 48 + (((x * 7 + y * 13) % 19) - 9);
      ctx.fillStyle = `rgb(${tone}, ${tone + 4}, ${tone + 12})`;
      ctx.fillRect((x + offset) % 512, y, step - 3, step - 3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export class BattleDojoScene {
  private readonly container: HTMLElement;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pmremGenerator: THREE.PMREMGenerator | null = null;
  private readonly envRT: THREE.WebGLRenderTarget | null = null;

  private readonly fighter1: ArticulatedFighter;
  private readonly fighter2: ArticulatedFighter;

  private readonly shockwaveMesh: THREE.Mesh;
  private readonly shockwaveMat: THREE.MeshBasicMaterial;
  private shockwaveLife = 0;

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparkMat: THREE.MeshBasicMaterial;
  private readonly sparks: SparkParticle[] = [];
  private readonly SPARK_COUNT = 36;

  private readonly petalMesh: THREE.InstancedMesh;
  private readonly petals: PetalParticle[] = [];
  private readonly PETAL_COUNT = 55;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  private rafId: number | null = null;
  private softTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private lastFrameMs = 0;
  private elapsed = 0;

  // Interactive camera & combat feel state
  private cameraPreset: CameraPreset = "cinematic";
  private pointerX = 0;
  private pointerY = 0;
  private cameraShake = 0;
  private impactFocusX = 0;
  private impactFocusTimer = 0;
  private resizeObserver: ResizeObserver;

  private readonly onContextLost: (e: Event) => void;
  private readonly onContextRestored: () => void;
  private readonly onPointerMove: (e: PointerEvent) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();

    const rect = container.getBoundingClientRect();
    const width = Math.max(1, Math.round(container.clientWidth || rect.width || 360));
    const height = Math.max(1, Math.round(container.clientHeight || rect.height || 260));

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    container.appendChild(this.renderer.domElement);

    // Scene with warm twilight courtyard backdrop & horizon-matched fog
    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x1b2030);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0x1b2030, 0.028);

    // Environment lighting via RoomEnvironment PMREM (graceful fallback on restricted mobile WebGL GPUs)
    try {
      this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRT = this.pmremGenerator.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRT.texture;
      roomEnv.dispose();
    } catch {
      this.pmremGenerator?.dispose();
      this.pmremGenerator = null;
      this.envRT = null;
    }

    // Camera positioned to frame both fighters + Torii gate clearly across desktop & mobile aspect ratios
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 140);
    const initialMinZ = this.computeMinZForFighters(3.55);
    const initialZ = Math.max(7.55, initialMinZ);
    const initialY = 2.68 + Math.max(0, initialZ - 7.55) * 0.14;
    this.camera.position.set(0, initialY, initialZ);
    this.camera.lookAt(_currentLookAt);

    // Lighting rig: warm twilight key + sky/ground hemisphere + subtle rim lights
    const hemi = new THREE.HemisphereLight(0xcbd8ff, 0x3b2c25, this.envRT ? 0.85 : 1.35);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffdfb8, 2.2);
    keyLight.position.set(5.5, 9.5, 6.2);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 26;
      const d = 6.8;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
    }
    this.scene.add(keyLight);

    const rimLeft = new THREE.DirectionalLight(0xff5277, 0.85);
    rimLeft.position.set(-6, 4.5, -5.5);
    this.scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight(0x4ea8ff, 0.85);
    rimRight.position.set(6, 4.5, -5.5);
    this.scene.add(rimRight);

    // Build Dojo Courtyard Environment
    this.buildDojoEnvironment();

    // Build Articulated Fighters grounded at y = 0 with clear separation for dramatic dash-in attacks
    this.fighter1 = new ArticulatedFighter(1, -2.4, PLAYER1_PALETTE, !this.isSoftwareGl);
    this.fighter2 = new ArticulatedFighter(2, 2.4, PLAYER2_PALETTE, !this.isSoftwareGl);
    this.fighter1.setOpponent(this.fighter2);
    this.fighter2.setOpponent(this.fighter1);
    this.scene.add(this.fighter1.root);
    this.scene.add(this.fighter2.root);

    // Kinetic Shockwave Impact Ring
    const ringGeo = new THREE.RingGeometry(0.18, 0.34, 28);
    this.shockwaveMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.disposables.push(ringGeo, this.shockwaveMat);
    this.shockwaveMesh = new THREE.Mesh(ringGeo, this.shockwaveMat);
    this.shockwaveMesh.visible = false;
    this.scene.add(this.shockwaveMesh);

    // InstancedMesh Combat Hit Sparks
    const sparkGeo = new THREE.OctahedronGeometry(0.08, 0);
    this.sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.95,
    });
    this.disposables.push(sparkGeo, this.sparkMat);
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, this.sparkMat, this.SPARK_COUNT);
    this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkMesh.frustumCulled = false;
    for (let i = 0; i < this.SPARK_COUNT; i++) {
      this.sparks.push({
        pos: new THREE.Vector3(0, -10, 0),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.4,
        scale: 0,
      });
      _dummy.position.set(0, -10, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.sparkMesh);

    // InstancedMesh Falling Sakura Petals
    const petalGeo = new THREE.PlaneGeometry(0.11, 0.065);
    const petalMat = new THREE.MeshBasicMaterial({
      color: 0xf9b4c4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.disposables.push(petalGeo, petalMat);
    this.petalMesh = new THREE.InstancedMesh(petalGeo, petalMat, this.PETAL_COUNT);
    this.petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.petalMesh.frustumCulled = false;
    for (let i = 0; i < this.PETAL_COUNT; i++) {
      this.petals.push({
        pos: new THREE.Vector3(
          (Math.random() - 0.5) * 16,
          Math.random() * 8 + 0.5,
          (Math.random() - 0.5) * 12 - 1
        ),
        rot: new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI),
        velY: 0.35 + Math.random() * 0.45,
        driftPhase: Math.random() * Math.PI * 2,
        scale: 0.65 + Math.random() * 0.75,
      });
    }
    this.scene.add(this.petalMesh);

    // Context loss resilience
    this.onContextLost = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.onContextRestored = () => {
      if (!this.disposed) this.startLoop();
    };
    this.renderer.domElement.addEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.addEventListener("webglcontextrestored", this.onContextRestored);

    // Subtle interactive pointer parallax
    this.onPointerMove = (e: PointerEvent) => {
      const rect = this.container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this.pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      this.pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    this.container.addEventListener("pointermove", this.onPointerMove);

    // Responsive ResizeObserver
    this.resizeObserver = new ResizeObserver(() => {
      this.handleResize();
    });
    this.resizeObserver.observe(container);
    requestAnimationFrame(() => this.handleResize());

    this.lastFrameMs = performance.now();
    this.startLoop();
  }

  private buildDojoEnvironment(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const ringTex = createDojoRingTexture(maxAniso);
    const groundTex = createCourtyardGroundTexture(maxAniso);
    this.disposables.push(ringTex, groundTex);

    // Expansive outdoor stone courtyard floor
    const groundGeo = new THREE.PlaneGeometry(72, 72);
    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.88,
      metalness: 0.05,
    });
    this.disposables.push(groundGeo, groundMat);
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.28;
    ground.receiveShadow = !this.isSoftwareGl;
    this.scene.add(ground);

    // Elevated octagonal dojo combat stage (top surface flush at y = 0)
    const stageTopGeo = new THREE.CylinderGeometry(4.6, 4.95, 0.28, 8);
    const stageTopMat = new THREE.MeshStandardMaterial({
      map: ringTex,
      roughness: 0.58,
      metalness: 0.08,
    });
    const stageRimGeo = new THREE.CylinderGeometry(5.15, 5.4, 0.14, 8);
    const stageRimMat = new THREE.MeshStandardMaterial({
      color: 0x262934,
      roughness: 0.72,
      metalness: 0.18,
    });
    this.disposables.push(stageTopGeo, stageTopMat, stageRimGeo, stageRimMat);

    const stage = new THREE.Mesh(stageTopGeo, stageTopMat);
    stage.position.y = -0.14;
    stage.receiveShadow = !this.isSoftwareGl;
    this.scene.add(stage);

    const stageBase = new THREE.Mesh(stageRimGeo, stageRimMat);
    stageBase.position.y = -0.22;
    stageBase.receiveShadow = !this.isSoftwareGl;
    this.scene.add(stageBase);

    // Iconic Crimson Torii Gate behind the arena
    const toriiGroup = new THREE.Group();
    toriiGroup.position.set(0, -0.28, -6.2);

    const toriiRedMat = new THREE.MeshStandardMaterial({
      color: 0xb81d38,
      roughness: 0.54,
      metalness: 0.08,
    });
    const toriiDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1e2028,
      roughness: 0.65,
      metalness: 0.2,
    });
    const pillarGeo = new THREE.CylinderGeometry(0.24, 0.29, 5.2, 14);
    const pillarFootGeo = new THREE.CylinderGeometry(0.36, 0.42, 0.72, 12);
    const topBeamGeo = new THREE.BoxGeometry(7.6, 0.36, 0.52);
    const topCapGeo = new THREE.BoxGeometry(8.1, 0.18, 0.64);
    const lowerBeamGeo = new THREE.BoxGeometry(6.2, 0.24, 0.32);
    const plaqueGeo = new THREE.BoxGeometry(0.68, 0.92, 0.18);
    this.disposables.push(
      toriiRedMat,
      toriiDarkMat,
      pillarGeo,
      pillarFootGeo,
      topBeamGeo,
      topCapGeo,
      lowerBeamGeo,
      plaqueGeo
    );

    [-2.25, 2.25].forEach((x) => {
      const pillar = new THREE.Mesh(pillarGeo, toriiRedMat);
      pillar.position.set(x, 2.6, 0);
      pillar.castShadow = !this.isSoftwareGl;
      toriiGroup.add(pillar);

      const foot = new THREE.Mesh(pillarFootGeo, toriiDarkMat);
      foot.position.set(x, 0.36, 0);
      toriiGroup.add(foot);
    });

    const kasagi = new THREE.Mesh(topBeamGeo, toriiRedMat);
    kasagi.position.set(0, 5.15, 0);
    toriiGroup.add(kasagi);

    const kasagiCap = new THREE.Mesh(topCapGeo, toriiDarkMat);
    kasagiCap.position.set(0, 5.4, 0);
    toriiGroup.add(kasagiCap);

    const nuki = new THREE.Mesh(lowerBeamGeo, toriiRedMat);
    nuki.position.set(0, 4.15, 0);
    toriiGroup.add(nuki);

    const plaque = new THREE.Mesh(plaqueGeo, toriiDarkMat);
    plaque.position.set(0, 4.65, 0.08);
    toriiGroup.add(plaque);

    this.scene.add(toriiGroup);

    // 4 Corner Stone Dojo Lanterns (Tōrō) with warm amber glow
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x4b5161,
      roughness: 0.85,
      metalness: 0.06,
    });
    const lanternGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: 0xff9f38,
      emissiveIntensity: 2.2,
      roughness: 0.3,
    });
    const postGeo = new THREE.CylinderGeometry(0.14, 0.19, 1.35, 8);
    const fireboxGeo = new THREE.BoxGeometry(0.36, 0.38, 0.36);
    const roofGeo = new THREE.ConeGeometry(0.48, 0.32, 4);
    this.disposables.push(stoneMat, lanternGlowMat, postGeo, fireboxGeo, roofGeo);

    const lanternCoords: Array<[number, number]> = [
      [-4.9, -3.5],
      [4.9, -3.5],
      [-5.2, 2.2],
      [5.2, 2.2],
    ];

    lanternCoords.forEach(([lx, lz], idx) => {
      const grp = new THREE.Group();
      grp.position.set(lx, -0.28, lz);

      const post = new THREE.Mesh(postGeo, stoneMat);
      post.position.y = 0.68;
      grp.add(post);

      const box = new THREE.Mesh(fireboxGeo, lanternGlowMat);
      box.position.y = 1.54;
      grp.add(box);

      const roof = new THREE.Mesh(roofGeo, stoneMat);
      roof.position.y = 1.88;
      roof.rotation.y = Math.PI / 4;
      grp.add(roof);

      // Add warm point lights on the two back lanterns for atmosphere
      if (idx < 2) {
        const pt = new THREE.PointLight(0xff9f45, 2.4, 9, 1.8);
        pt.position.set(0, 1.6, 0);
        grp.add(pt);
      }

      this.scene.add(grp);
    });

    // Moon disc high in the night-dusk sky behind Torii
    const moonGeo = new THREE.CircleGeometry(2.1, 32);
    const moonMat = new THREE.MeshBasicMaterial({
      color: 0xfff3d6,
      fog: false,
    });
    this.disposables.push(moonGeo, moonMat);
    const moon = new THREE.Mesh(moonGeo, moonMat);
    moon.position.set(0, 7.6, -24);
    this.scene.add(moon);

    // Distant silhouette mountain ridge & pines for outdoor horizon continuity
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0x161a27,
      roughness: 0.95,
      metalness: 0.0,
    });
    const peakGeo = new THREE.ConeGeometry(9, 7.5, 5);
    this.disposables.push(ridgeMat, peakGeo);

    const peaks: Array<[number, number, number, number]> = [
      [-14, 2.8, -19, 1.2],
      [15, 2.6, -20, 1.35],
      [-5, 2.2, -23, 0.95],
      [6, 2.4, -22, 1.05],
    ];
    peaks.forEach(([x, y, z, s]) => {
      const m = new THREE.Mesh(peakGeo, ridgeMat);
      m.position.set(x, y, z);
      m.scale.set(s, s * 0.8, s);
      this.scene.add(m);
    });
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
  }

  public playAttack(
    attackerSlot: 1 | 2,
    skill: BattleSkillType,
    isCrit: boolean,
    isKO: boolean
  ): void {
    const attacker = attackerSlot === 1 ? this.fighter1 : this.fighter2;
    const defender = attackerSlot === 1 ? this.fighter2 : this.fighter1;

    attacker.triggerSkill(skill);

    // Defender reacts exactly when the dashing attacker connects (contact frame of the attack animation)
    const contactDelay = attacker.getContactDelayMs();
    window.setTimeout(() => {
      if (this.disposed) return;
      if (isKO) {
        defender.triggerKO();
        window.setTimeout(() => {
          if (!this.disposed) attacker.triggerVictory();
        }, 550);
      } else {
        defender.triggerHit();
      }

      const impactX = (attacker.root.position.x + defender.root.position.x) / 2;
      const impactY =
        skill === "dragon_kick" || skill === "roundhouse_kick" ? 1.55 : 1.28;
      const accentColor = attackerSlot === 1 ? 0xff4769 : 0x38bdf8;

      this.spawnImpactEffect(impactX, impactY, accentColor, isCrit || isKO);
      this.cameraShake = isKO ? 0.42 : isCrit ? 0.28 : 0.16;
      this.impactFocusX = impactX * 0.45;
      this.impactFocusTimer = 0.55;
    }, contactDelay);
  }

  public playMiss(slot: 1 | 2): void {
    const fighter = slot === 1 ? this.fighter1 : this.fighter2;
    fighter.triggerMiss();
  }

  public setMatchWinner(winnerSlot: 1 | 2 | 0 | null): void {
    if (winnerSlot === 1) {
      this.fighter1.triggerVictory();
    } else if (winnerSlot === 2) {
      this.fighter2.triggerVictory();
    } else if (winnerSlot === null) {
      this.fighter1.resetToIdle();
      this.fighter2.resetToIdle();
    }
  }

  private spawnImpactEffect(
    x: number,
    y: number,
    colorHex: number,
    heavy: boolean
  ): void {
    this.shockwaveMesh.position.set(x, y, 0.2);
    this.shockwaveMesh.scale.set(0.35, 0.35, 0.35);
    this.shockwaveMesh.visible = true;
    this.shockwaveMat.color.setHex(heavy ? 0xffd166 : colorHex);
    this.shockwaveMat.opacity = 0.95;
    this.shockwaveLife = 0.38;

    this.sparkMat.color.setHex(heavy ? 0xffe07d : colorHex);
    const count = heavy ? this.SPARK_COUNT : Math.floor(this.SPARK_COUNT * 0.65);
    for (let i = 0; i < count; i++) {
      const sp = this.sparks[i];
      sp.pos.set(x, y, (Math.random() - 0.5) * 0.3);
      const angle = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.3) * 2.2;
      const speed = (heavy ? 5.2 : 3.4) + Math.random() * 3.8;
      sp.vel.set(Math.cos(angle) * speed, Math.sin(angle) * speed + elev, (Math.random() - 0.5) * 4);
      sp.maxLife = 0.28 + Math.random() * 0.24;
      sp.life = sp.maxLife;
      sp.scale = (heavy ? 1.25 : 0.85) + Math.random() * 0.6;
    }
  }

  private updateEffects(dt: number): void {
    // Shockwave expansion
    if (this.shockwaveLife > 0) {
      this.shockwaveLife = Math.max(0, this.shockwaveLife - dt);
      const progress = 1 - this.shockwaveLife / 0.38;
      const s = 0.35 + progress * 4.2;
      this.shockwaveMesh.scale.set(s, s, s);
      this.shockwaveMat.opacity = (1 - progress) * 0.85;
      if (this.shockwaveLife <= 0) {
        this.shockwaveMesh.visible = false;
      }
    }

    // Sparks instanced update
    let anySparkActive = false;
    for (let i = 0; i < this.SPARK_COUNT; i++) {
      const sp = this.sparks[i];
      if (sp.life > 0) {
        anySparkActive = true;
        sp.life = Math.max(0, sp.life - dt);
        sp.vel.y -= 9.5 * dt;
        sp.pos.addScaledVector(sp.vel, dt);
        const ratio = sp.life / sp.maxLife;
        _dummy.position.copy(sp.pos);
        _dummy.rotation.set(this.elapsed * 8 + i, this.elapsed * 6, 0);
        const s = sp.scale * ratio;
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _dummy.matrix);
      } else if (sp.scale > 0) {
        sp.scale = 0;
        _dummy.position.set(0, -10, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _dummy.matrix);
        anySparkActive = true;
      }
    }
    if (anySparkActive) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
    }

    // Sakura petals gentle ambient fall
    for (let i = 0; i < this.PETAL_COUNT; i++) {
      const p = this.petals[i];
      p.pos.y -= p.velY * dt;
      p.pos.x += Math.sin(this.elapsed * 1.1 + p.driftPhase) * 0.35 * dt;
      p.pos.z += Math.cos(this.elapsed * 0.8 + p.driftPhase) * 0.18 * dt;
      p.rot.x += 0.9 * dt;
      p.rot.y += 0.65 * dt;
      if (p.pos.y < -0.2) {
        p.pos.y = 7.8 + Math.random() * 2;
        p.pos.x = (Math.random() - 0.5) * 16;
      }
      _dummy.position.copy(p.pos);
      _dummy.rotation.copy(p.rot);
      _dummy.scale.set(p.scale, p.scale, p.scale);
      _dummy.updateMatrix();
      this.petalMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.petalMesh.instanceMatrix.needsUpdate = true;
  }

  private computeMinZForFighters(requiredHalfWidth: number): number {
    const aspect = Math.max(0.45, this.camera.aspect || 1);
    const halfVRad = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
    return requiredHalfWidth / (Math.tan(halfVRad) * aspect);
  }

  private updateCamera(dt: number): void {
    if (this.impactFocusTimer > 0) {
      this.impactFocusTimer = Math.max(0, this.impactFocusTimer - dt);
    }
    const focusWeight = this.impactFocusTimer > 0 ? this.impactFocusTimer / 0.55 : 0;

    if (this.cameraPreset === "arcade") {
      const z = Math.max(7.2, this.computeMinZForFighters(3.5));
      const yLift = Math.max(0, z - 7.2) * 0.14;
      _targetCamPos.set(0, 2.05 + yLift, z);
      _targetLookAt.set(0, 1.32, 0);
    } else if (this.cameraPreset === "closeup") {
      const baseZ = 5.85 - focusWeight * 0.45;
      const z = Math.max(baseZ, this.computeMinZForFighters(3.15));
      const yLift = Math.max(0, z - baseZ) * 0.12;
      _targetCamPos.set(
        this.pointerX * 0.45 + this.impactFocusX * focusWeight,
        2.15 + yLift - this.pointerY * 0.2,
        z
      );
      _targetLookAt.set(this.impactFocusX * focusWeight * 0.5, 1.38, 0);
    } else {
      // Cinematic slightly angled dojo view
      const baseZ = 7.55 - focusWeight * 0.65;
      const z = Math.max(baseZ, this.computeMinZForFighters(3.55));
      const yLift = Math.max(0, z - baseZ) * 0.14;
      _targetCamPos.set(
        Math.sin(this.elapsed * 0.25) * 0.42 + this.pointerX * 0.55 + this.impactFocusX * focusWeight * 0.7,
        2.68 + yLift - this.pointerY * 0.22,
        z
      );
      _targetLookAt.set(this.impactFocusX * focusWeight * 0.4, 1.34, 0);
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _targetCamPos.x, 5.5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _targetCamPos.y, 5.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _targetCamPos.z, 5.5, dt);

    _currentLookAt.x = THREE.MathUtils.damp(_currentLookAt.x, _targetLookAt.x, 6.5, dt);
    _currentLookAt.y = THREE.MathUtils.damp(_currentLookAt.y, _targetLookAt.y, 6.5, dt);
    _currentLookAt.z = THREE.MathUtils.damp(_currentLookAt.z, _targetLookAt.z, 6.5, dt);

    // Impact trauma shake
    if (this.cameraShake > 0.002) {
      const shakeAmt = this.cameraShake;
      this.camera.position.x += (Math.random() - 0.5) * shakeAmt;
      this.camera.position.y += (Math.random() - 0.5) * shakeAmt;
      this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 12, dt);
    }

    this.camera.lookAt(_currentLookAt);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(1, Math.round(this.container.clientWidth || rect.width));
    const height = Math.max(1, Math.round(this.container.clientHeight || rect.height));
    if (width < 2 || height < 2) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private afterDraw(next: () => void): void {
    if (!this.isSoftwareGl) {
      this.rafId = requestAnimationFrame(next);
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = typeof gl.fenceSync === "function" ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      this.softTimer = setTimeout(next, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      if (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED) {
        gl.deleteSync(sync);
        this.softTimer = setTimeout(next, 80);
      } else {
        this.softTimer = setTimeout(poll, 16);
      }
    };
    this.softTimer = setTimeout(poll, 16);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;
    this.elapsed += dt;

    this.fighter1.update(dt, this.elapsed);
    this.fighter2.update(dt, this.elapsed);
    this.updateEffects(dt);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);
    this.afterDraw(this.tick);
  };

  private startLoop(): void {
    this.stopLoop();
    this.lastFrameMs = performance.now();
    this.tick();
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.softTimer !== null) {
      clearTimeout(this.softTimer);
      this.softTimer = null;
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver.disconnect();
    this.container.removeEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.onContextLost);
    this.renderer.domElement.removeEventListener("webglcontextrestored", this.onContextRestored);

    this.fighter1.dispose();
    this.fighter2.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.envRT?.dispose();
    this.pmremGenerator?.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

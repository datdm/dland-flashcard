"use client";

import React, { useEffect, useRef } from "react";
import { ActiveMonster, ShooterLane, ShooterStageConfig } from "@/types/monsterShooter";

export interface ShooterActionEvent {
  seq: number;
  type: "shoot_hit" | "shoot_miss" | "monster_breach" | "skip";
  targetUid?: string;
  lane?: ShooterLane;
  isCrit?: boolean;
  damageText?: string;
}

interface MonsterShooterCanvasProps {
  stageConfig: ShooterStageConfig;
  monsters: ActiveMonster[];
  lockedMonsterUid: string | null;
  isPlaying: boolean;
  isPaused: boolean;
  playerHpPercent: number;
  actionEvent: ShooterActionEvent | null;
  topInset?: number;
  bottomInset?: number;
  onMonsterBreach: (monsterUid: string) => void;
  onSelectMonster: (monsterUid: string) => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

interface Projectile {
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  progress: number;
  speed: number;
  color: string;
  isCrit: boolean;
  fromMonster?: boolean;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  alpha: number;
  scale: number;
}

interface Star {
  x: number;
  y: number;
  r: number;
  speed: number;
  twinkle: number;
}

function getLaneGeometry(
  width: number,
  height: number,
  topInset?: number,
  bottomInset?: number
) {
  const isCompact = width < 560;
  const topSafe =
    topInset && topInset > 0 ? topInset + (isCompact ? 6 : 10) : isCompact ? 86 : 74;
  // Reserve space for embedded JapaneseSlotInput at bottom
  const bottomSafe =
    bottomInset && bottomInset > 0
      ? bottomInset + (isCompact ? 8 : 12)
      : height < 620
      ? 185
      : 220;
  const playableH = Math.max(isCompact ? 150 : 180, height - topSafe - bottomSafe);
  const laneSpacing = playableH / 3;
  const laneYs: [number, number, number] = [
    topSafe + laneSpacing * 0.5,
    topSafe + laneSpacing * 1.5,
    topSafe + laneSpacing * 2.5,
  ];
  const laneMarginX = isCompact ? 6 : 12;
  const laneBadgeX = isCompact ? 10 : 18;
  const laneBadgeW = isCompact ? 22 : 28;
  const laneBadgeH = isCompact ? 18 : 22;
  const playerScale = isCompact ? 0.54 : 0.86;
  const playerX = isCompact ? 48 : Math.max(66, Math.min(115, width * 0.1));
  const defenseX = isCompact ? playerX + 34 : playerX + 68;
  const spawnX = width - (isCompact ? 30 : Math.max(58, width * 0.08));
  return {
    isCompact,
    laneYs,
    laneSpacing,
    laneMarginX,
    laneBadgeX,
    laneBadgeW,
    laneBadgeH,
    playerScale,
    playerX,
    defenseX,
    spawnX,
    topSafe,
    bottomSafe,
  };
}

function drawMonsterSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  time: number,
  phaseOffset: number,
  stage: ShooterStageConfig,
  isLocked: boolean,
  hitFlash: number
) {
  ctx.save();
  ctx.translate(x, y);
  const bob = Math.sin(time * 4.4 + phaseOffset) * 4.5;
  ctx.translate(0, bob);
  ctx.scale(scale, scale);

  // Ambient aura glow
  const auraRadius = isLocked ? 54 : 44;
  const auraGrad = ctx.createRadialGradient(0, 0, 8, 0, 0, auraRadius);
  auraGrad.addColorStop(
    0,
    hitFlash > 0
      ? "rgba(255,255,255,0.9)"
      : isLocked
      ? stage.glowColor
      : stage.glowColor.replace(/[\d.]+\)$/, "0.24)")
  );
  auraGrad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(0, 0, auraRadius, 0, Math.PI * 2);
  ctx.fill();

  const bodyFill = hitFlash > 0 ? "#FFFFFF" : stage.primaryColor;
  const darkFill = hitFlash > 0 ? "#FFE4E6" : stage.accentColor;

  // Wings for flying species
  if (
    stage.monsterType === "bat" ||
    stage.monsterType === "wyrm" ||
    stage.monsterType === "tengu" ||
    stage.monsterType === "dragon" ||
    stage.monsterType === "overlord"
  ) {
    const flap = Math.sin(time * 10 + phaseOffset) * 12;
    ctx.fillStyle = darkFill;
    ctx.beginPath();
    ctx.moveTo(-18, -4);
    ctx.quadraticCurveTo(-48, -28 + flap, -54, -2 + flap * 0.5);
    ctx.quadraticCurveTo(-36, 9, -20, 10);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(18, -4);
    ctx.quadraticCurveTo(48, -28 + flap, 54, -2 + flap * 0.5);
    ctx.quadraticCurveTo(36, 9, 20, 10);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = bodyFill;
  ctx.strokeStyle = darkFill;
  ctx.lineWidth = 2.6;

  if (stage.monsterType === "slime") {
    const squish = 1 + Math.sin(time * 5 + phaseOffset) * 0.06;
    ctx.save();
    ctx.scale(squish, 1 / squish);
    ctx.beginPath();
    ctx.moveTo(-28, 20);
    ctx.bezierCurveTo(-32, -24, 32, -24, 28, 20);
    ctx.quadraticCurveTo(0, 27, -28, 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (stage.monsterType === "golem" || stage.monsterType === "knight") {
    ctx.beginPath();
    ctx.moveTo(-24, -24);
    ctx.lineTo(24, -24);
    ctx.lineTo(32, 0);
    ctx.lineTo(20, 25);
    ctx.lineTo(-20, 25);
    ctx.lineTo(-32, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = darkFill;
    ctx.fillRect(-38, -18, 12, 16);
    ctx.fillRect(26, -18, 12, 16);
  } else {
    ctx.beginPath();
    ctx.arc(0, 2, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Horns
    ctx.fillStyle = darkFill;
    ctx.beginPath();
    ctx.moveTo(-18, -15);
    ctx.lineTo(-29, -36);
    ctx.lineTo(-7, -22);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(18, -15);
    ctx.lineTo(29, -36);
    ctx.lineTo(7, -22);
    ctx.closePath();
    ctx.fill();
  }

  // Boss crown
  if (stage.isBossStage) {
    ctx.fillStyle = "#FACC15";
    ctx.strokeStyle = "#B45309";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-15, -26);
    ctx.lineTo(-18, -42);
    ctx.lineTo(-6, -33);
    ctx.lineTo(0, -45);
    ctx.lineTo(6, -33);
    ctx.lineTo(18, -42);
    ctx.lineTo(15, -26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Eyes facing left
  ctx.fillStyle = "#0F172A";
  ctx.beginPath();
  ctx.ellipse(-11, -3, 6.5, 5, -0.2, 0, Math.PI * 2);
  ctx.ellipse(7, -3, 6.5, 5, 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = hitFlash > 0 ? "#EF4444" : "#FEF08A";
  ctx.beginPath();
  ctx.arc(-13, -3, 2.7, 0, Math.PI * 2);
  ctx.arc(5, -3, 2.7, 0, Math.PI * 2);
  ctx.fill();

  // Fanged mouth
  ctx.fillStyle = "#0F172A";
  ctx.beginPath();
  ctx.roundRect(-12, 8, 20, 7.5, 3.5);
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(-8, 8);
  ctx.lineTo(-5.5, 13);
  ctx.lineTo(-3, 8);
  ctx.moveTo(1, 8);
  ctx.lineTo(3.5, 13);
  ctx.lineTo(6, 8);
  ctx.fill();

  ctx.restore();
}

function drawPlayerTurret(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  time: number,
  recoil: number,
  hpPercent: number,
  playerHitFlash: number
) {
  ctx.save();
  const hover = Math.sin(time * 3.8) * 3.5;
  ctx.translate(x - recoil * 11 * scale, y + hover);
  ctx.scale(scale, scale);

  // Energy shield arc
  const shieldColor =
    playerHitFlash > 0
      ? "rgba(239, 68, 68, 0.9)"
      : hpPercent > 40
      ? "rgba(56, 189, 248, 0.45)"
      : "rgba(248, 113, 113, 0.6)";
  ctx.strokeStyle = shieldColor;
  ctx.lineWidth = playerHitFlash > 0 ? 5 : 3;
  ctx.beginPath();
  ctx.arc(10, 0, 48, -Math.PI * 0.42, Math.PI * 0.42);
  ctx.stroke();

  // Thruster flame
  const flameLen = 20 + Math.sin(time * 28) * 6;
  const flameGrad = ctx.createLinearGradient(-30, 0, -30 - flameLen, 0);
  flameGrad.addColorStop(0, "#38BDF8");
  flameGrad.addColorStop(0.5, "#F43F5E");
  flameGrad.addColorStop(1, "rgba(244,63,94,0)");
  ctx.fillStyle = flameGrad;
  ctx.beginPath();
  ctx.moveTo(-24, -9);
  ctx.lineTo(-26 - flameLen, 0);
  ctx.lineTo(-24, 9);
  ctx.closePath();
  ctx.fill();

  // Hull
  ctx.fillStyle = playerHitFlash > 0 ? "#FCA5A5" : "#F8FAFC";
  ctx.strokeStyle = "#C81E45";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(40, 0);
  ctx.lineTo(-10, -22);
  ctx.lineTo(-26, -14);
  ctx.lineTo(-20, 0);
  ctx.lineTo(-26, 14);
  ctx.lineTo(-10, 22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crimson wings
  ctx.fillStyle = "#C81E45";
  ctx.beginPath();
  ctx.moveTo(7, -13);
  ctx.lineTo(-13, -24);
  ctx.lineTo(-17, -13);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(7, 13);
  ctx.lineTo(-13, 24);
  ctx.lineTo(-17, 13);
  ctx.closePath();
  ctx.fill();

  // Cockpit
  ctx.fillStyle = "#38BDF8";
  ctx.beginPath();
  ctx.ellipse(7, 0, 11, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (recoil > 0.15) {
    ctx.fillStyle = "rgba(255, 107, 129, 0.9)";
    ctx.beginPath();
    ctx.arc(44, 0, 11 * recoil, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export default function MonsterShooterCanvas({
  stageConfig,
  monsters,
  lockedMonsterUid,
  isPlaying,
  isPaused,
  playerHpPercent,
  actionEvent,
  topInset,
  bottomInset,
  onMonsterBreach,
  onSelectMonster,
}: MonsterShooterCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef({
    progressMap: new Map<string, number>(),
    hitFlashMap: new Map<string, number>(),
    breachedSet: new Set<string>(),
    lastPositions: new Map<string, { x: number; y: number; lane: ShooterLane }>(),
    playerY: 0,
    recoil: 0,
    playerHitFlash: 0,
    shake: 0,
    lastSeq: 0,
    particles: [] as Particle[],
    projectiles: [] as Projectile[],
    floatingTexts: [] as FloatingText[],
    stars: [] as Star[],
  });

  const propsRef = useRef({
    stageConfig,
    monsters,
    lockedMonsterUid,
    isPlaying,
    isPaused,
    playerHpPercent,
    topInset,
    bottomInset,
    onMonsterBreach,
    onSelectMonster,
  });

  propsRef.current = {
    stageConfig,
    monsters,
    lockedMonsterUid,
    isPlaying,
    isPaused,
    playerHpPercent,
    topInset,
    bottomInset,
    onMonsterBreach,
    onSelectMonster,
  };

  // Clear maps when stage changes or game restarts
  useEffect(() => {
    stateRef.current.progressMap.clear();
    stateRef.current.hitFlashMap.clear();
    stateRef.current.breachedSet.clear();
    stateRef.current.lastPositions.clear();
  }, [stageConfig.stage]);

  // Clean up progress entries for removed monsters
  useEffect(() => {
    const activeSet = new Set(monsters.map((m) => m.uid));
    for (const uid of stateRef.current.progressMap.keys()) {
      if (!activeSet.has(uid)) {
        stateRef.current.progressMap.delete(uid);
        stateRef.current.hitFlashMap.delete(uid);
      }
    }
    for (const m of monsters) {
      if (!stateRef.current.progressMap.has(m.uid)) {
        stateRef.current.progressMap.set(m.uid, m.progress || 0);
      }
    }
  }, [monsters]);

  // React to combat action events
  useEffect(() => {
    if (!actionEvent || actionEvent.seq === stateRef.current.lastSeq) return;
    stateRef.current.lastSeq = actionEvent.seq;

    const canvas = canvasRef.current;
    const width = canvas ? canvas.clientWidth : 900;
    const height = canvas ? canvas.clientHeight : 520;
    const geo = getLaneGeometry(width, height, propsRef.current.topInset, propsRef.current.bottomInset);

    const lastPos = actionEvent.targetUid
      ? stateRef.current.lastPositions.get(actionEvent.targetUid)
      : undefined;

    const targetLane: ShooterLane = actionEvent.lane ?? lastPos?.lane ?? 1;
    const targetY = lastPos?.y ?? geo.laneYs[targetLane];
    const targetX = lastPos?.x ?? width * 0.55;
    const playerStartY = stateRef.current.playerY || targetY;

    if (actionEvent.type === "shoot_hit") {
      stateRef.current.recoil = 1;
      stateRef.current.shake = actionEvent.isCrit ? 11 : 6;

      stateRef.current.projectiles.push({
        x: geo.playerX + 38 * geo.playerScale,
        y: playerStartY,
        targetX,
        targetY,
        progress: 0,
        speed: 8.2,
        color: actionEvent.isCrit ? "#FACC15" : "#FF5A79",
        isCrit: Boolean(actionEvent.isCrit),
      });

      const burstCount = actionEvent.isCrit ? 34 : 22;
      for (let i = 0; i < burstCount; i++) {
        const angle = (Math.PI * 2 * i) / burstCount + Math.random() * 0.3;
        const speed = 65 + Math.random() * (actionEvent.isCrit ? 210 : 140);
        stateRef.current.particles.push({
          x: targetX,
          y: targetY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 2.2 + Math.random() * (actionEvent.isCrit ? 4.5 : 3.2),
          color:
            i % 3 === 0
              ? "#FFFFFF"
              : i % 2 === 0
              ? stageConfig.primaryColor
              : actionEvent.isCrit
              ? "#FACC15"
              : "#FF5A79",
          alpha: 1,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.32,
        });
      }

      if (actionEvent.damageText) {
        stateRef.current.floatingTexts.push({
          x: targetX,
          y: targetY - 30,
          vy: -52,
          text: actionEvent.damageText,
          color: actionEvent.isCrit ? "#FDE047" : "#4ADE80",
          alpha: 1,
          scale: actionEvent.isCrit ? 1.2 : 0.98,
        });
      }
    } else if (actionEvent.type === "shoot_miss") {
      stateRef.current.playerHitFlash = 0.85;
      stateRef.current.shake = 5;
      if (actionEvent.targetUid) {
        const cur = stateRef.current.progressMap.get(actionEvent.targetUid) ?? 0;
        stateRef.current.progressMap.set(actionEvent.targetUid, Math.min(0.94, cur + 0.06));
        stateRef.current.hitFlashMap.set(actionEvent.targetUid, 0.6);
      }
      stateRef.current.projectiles.push({
        x: targetX - 20,
        y: targetY,
        targetX: geo.playerX + 18,
        targetY: playerStartY,
        progress: 0,
        speed: 5.8,
        color: "#EF4444",
        isCrit: false,
        fromMonster: true,
      });
      stateRef.current.floatingTexts.push({
        x: geo.playerX + 16,
        y: playerStartY - 34,
        vy: -42,
        text: actionEvent.damageText || "-10 HP",
        color: "#FCA5A5",
        alpha: 1,
        scale: 0.95,
      });
    } else if (actionEvent.type === "monster_breach" || actionEvent.type === "skip") {
      stateRef.current.playerHitFlash = 1;
      stateRef.current.shake = 9;
      stateRef.current.floatingTexts.push({
        x: geo.defenseX,
        y: targetY - 26,
        vy: -40,
        text: actionEvent.damageText || "-15 HP",
        color: "#F87171",
        alpha: 1,
        scale: 1.1,
      });
    }
  }, [actionEvent, stageConfig.primaryColor]);

  // Click-to-target any monster across the 3 lanes
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !propsRef.current.isPlaying || propsRef.current.isPaused) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    let closestUid: string | null = null;
    let closestDist = 56;

    for (const m of propsRef.current.monsters) {
      const pos = stateRef.current.lastPositions.get(m.uid);
      if (!pos) continue;
      const dist = Math.hypot(clickX - pos.x, clickY - pos.y);
      if (dist < closestDist) {
        closestDist = dist;
        closestUid = m.uid;
      }
    }

    if (closestUid) {
      propsRef.current.onSelectMonster(closestUid);
    }
  };

  // Main 60fps render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (stateRef.current.stars.length === 0) {
      for (let i = 0; i < 65; i++) {
        stateRef.current.stars.push({
          x: Math.random(),
          y: Math.random() * 0.78,
          r: 0.7 + Math.random() * 1.5,
          speed: 0.008 + Math.random() * 0.024,
          twinkle: Math.random() * Math.PI * 2,
        });
      }
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = container.getBoundingClientRect();
      const w = Math.max(260, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let lastTs = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const timeSec = now / 1000;

      const width = canvas.clientWidth || 900;
      const height = canvas.clientHeight || 520;
      const p = propsRef.current;
      const st = stateRef.current;
      const geo = getLaneGeometry(width, height, p.topInset, p.bottomInset);

      // Advance all active monsters simultaneously across the 3 lanes
      if (p.isPlaying && !p.isPaused) {
        const step = dt / Math.max(8, p.stageConfig.approachDurationSec);
        for (const m of p.monsters) {
          const cur = st.progressMap.get(m.uid) ?? m.progress ?? 0;
          const next = Math.min(1, cur + step);
          st.progressMap.set(m.uid, next);
          if (next >= 1 && !st.breachedSet.has(m.uid)) {
            st.breachedSet.add(m.uid);
            p.onMonsterBreach(m.uid);
          }
        }
      }

      // Smoothly move starfighter vertically to match locked target's lane
      const lockedMonster = p.monsters.find((m) => m.uid === p.lockedMonsterUid) || p.monsters[0];
      const desiredPlayerY = lockedMonster ? geo.laneYs[lockedMonster.lane] : geo.laneYs[1];
      if (!st.playerY) {
        st.playerY = desiredPlayerY;
      } else {
        st.playerY += (desiredPlayerY - st.playerY) * Math.min(1, dt * 11);
      }

      st.recoil = Math.max(0, st.recoil - dt * 5.2);
      st.playerHitFlash = Math.max(0, st.playerHitFlash - dt * 3.8);
      st.shake = Math.max(0, st.shake - dt * 28);

      for (const [uid, flash] of st.hitFlashMap.entries()) {
        const nextF = Math.max(0, flash - dt * 5.5);
        if (nextF <= 0) st.hitFlashMap.delete(uid);
        else st.hitFlashMap.set(uid, nextF);
      }

      for (const star of st.stars) {
        star.x -= star.speed * dt;
        if (star.x < 0) {
          star.x = 1;
          star.y = Math.random() * 0.78;
        }
      }

      st.projectiles = st.projectiles.filter((proj) => {
        proj.progress += proj.speed * dt;
        return proj.progress < 1.05;
      });

      st.particles = st.particles.filter((pt) => {
        pt.life += dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        pt.alpha = Math.max(0, 1 - pt.life / pt.maxLife);
        return pt.life < pt.maxLife;
      });

      st.floatingTexts = st.floatingTexts.filter((ft) => {
        ft.y += ft.vy * dt;
        ft.alpha -= dt * 1.15;
        return ft.alpha > 0;
      });

      // Draw scene
      ctx.save();
      if (st.shake > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * st.shake,
          (Math.random() - 0.5) * st.shake
        );
      }

      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, "#090D18");
      bgGrad.addColorStop(0.55, "#11172A");
      bgGrad.addColorStop(1, "#181224");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Stars
      for (const star of st.stars) {
        const a = 0.3 + 0.5 * Math.abs(Math.sin(timeSec * 2 + star.twinkle));
        ctx.fillStyle = `rgba(226, 232, 240, ${a.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(star.x * width, star.y * height, star.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3 Horizontal Combat Lanes (Hàng 1, Hàng 2, Hàng 3)
      const activeLane = lockedMonster ? lockedMonster.lane : -1;
      for (let laneIdx = 0; laneIdx < 3; laneIdx++) {
        const ly = geo.laneYs[laneIdx];
        const laneTop = ly - geo.laneSpacing * 0.44;
        const laneHeight = geo.laneSpacing * 0.88;
        const isLockedLane = laneIdx === activeLane;

        // Subtle lane track fill
        ctx.fillStyle = isLockedLane
          ? "rgba(200, 30, 69, 0.085)"
          : "rgba(30, 41, 59, 0.22)";
        ctx.beginPath();
        ctx.roundRect(
          geo.laneMarginX,
          laneTop,
          width - geo.laneMarginX * 2,
          laneHeight,
          geo.isCompact ? 9 : 12
        );
        ctx.fill();

        // Lane border & center guide line
        ctx.strokeStyle = isLockedLane
          ? "rgba(255, 90, 121, 0.35)"
          : "rgba(148, 163, 184, 0.12)";
        ctx.lineWidth = isLockedLane ? 1.5 : 1;
        ctx.stroke();

        ctx.save();
        ctx.setLineDash([8, 10]);
        ctx.strokeStyle = isLockedLane
          ? "rgba(255, 90, 121, 0.2)"
          : "rgba(148, 163, 184, 0.08)";
        ctx.beginPath();
        ctx.moveTo(geo.defenseX, ly);
        ctx.lineTo(width - geo.laneMarginX - 8, ly);
        ctx.stroke();
        ctx.restore();

        // Lane number pill (H1, H2, H3) on far left
        ctx.save();
        ctx.fillStyle = isLockedLane ? "rgba(200, 30, 69, 0.9)" : "rgba(15, 23, 42, 0.78)";
        ctx.strokeStyle = isLockedLane ? "#FF8FA3" : "rgba(71, 85, 105, 0.6)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(
          geo.laneBadgeX,
          ly - geo.laneBadgeH / 2,
          geo.laneBadgeW,
          geo.laneBadgeH,
          5
        );
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isLockedLane ? "#FFFFFF" : "#94A3B8";
        ctx.font = geo.isCompact
          ? "800 9px system-ui, -apple-system, sans-serif"
          : "800 10px system-ui, -apple-system, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`H${laneIdx + 1}`, geo.laneBadgeX + geo.laneBadgeW / 2, ly);
        ctx.restore();
      }

      // Vertical Defense Laser Barrier spanning all 3 lanes
      const maxProgress = p.monsters.reduce(
        (max, m) => Math.max(max, st.progressMap.get(m.uid) ?? 0),
        0
      );
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle =
        maxProgress > 0.72
          ? "rgba(248, 113, 113, 0.8)"
          : "rgba(56, 189, 248, 0.38)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(geo.defenseX - (geo.isCompact ? 6 : 10), geo.laneYs[0] - geo.laneSpacing * 0.42);
      ctx.lineTo(geo.defenseX - (geo.isCompact ? 6 : 10), geo.laneYs[2] + geo.laneSpacing * 0.42);
      ctx.stroke();
      ctx.restore();

      // Draw all active monsters across the 3 lanes
      const spriteScale = Math.max(
        geo.isCompact ? 0.42 : 0.68,
        Math.min(geo.isCompact ? 0.68 : 0.95, geo.laneSpacing / (geo.isCompact ? 116 : 105))
      );
      for (const m of p.monsters) {
        const prog = st.progressMap.get(m.uid) ?? m.progress ?? 0;
        const mx = geo.spawnX - (geo.spawnX - geo.defenseX) * prog;
        const my = geo.laneYs[m.lane];
        const laneTop = my - geo.laneSpacing * 0.44;
        const laneBottom = my + geo.laneSpacing * 0.44;
        const isLocked = m.uid === p.lockedMonsterUid;
        const mScale = spriteScale * (p.stageConfig.isBossStage ? 1.08 : 1.0) * (isLocked ? 1.06 : 0.94);

        st.lastPositions.set(m.uid, { x: mx, y: my, lane: m.lane });

        // Shadow
        ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
        ctx.beginPath();
        ctx.ellipse(mx, my + 30 * mScale, 26 * mScale, geo.isCompact ? 5 : 7, 0, 0, Math.PI * 2);
        ctx.fill();

        // Targeting reticle for locked target
        if (isLocked) {
          ctx.save();
          ctx.translate(mx, my);
          ctx.rotate(timeSec * 1.4);
          ctx.strokeStyle =
            prog > 0.75 ? "rgba(248, 113, 113, 0.95)" : "rgba(255, 90, 121, 0.85)";
          ctx.lineWidth = geo.isCompact ? 1.6 : 2;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.arc(0, 0, 40 * mScale, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Monster sprite
        drawMonsterSprite(
          ctx,
          mx,
          my,
          mScale,
          timeSec,
          m.wordNumber * 1.3,
          p.stageConfig,
          isLocked,
          st.hitFlashMap.get(m.uid) ?? 0
        );

        // Approach progress bar beneath monster (clamped inside lane)
        const barW = geo.isCompact ? (isLocked ? 46 : 36) : isLocked ? 68 : 54;
        const barH = geo.isCompact ? 3.5 : 4.5;
        const barX = Math.max(
          geo.laneMarginX + 4,
          Math.min(width - geo.laneMarginX - barW - 4, mx - barW / 2)
        );
        const barY = Math.min(laneBottom - barH - 2, my + 32 * mScale);
        const remainRatio = Math.max(0, 1 - prog);
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, barH, 2.5);
        ctx.fill();

        ctx.fillStyle =
          remainRatio > 0.45
            ? p.stageConfig.primaryColor
            : remainRatio > 0.22
            ? "#FBBF24"
            : "#EF4444";
        ctx.beginPath();
        ctx.roundRect(barX, barY, Math.max(0, barW * remainRatio), barH, 2.5);
        ctx.fill();

        // Compact meaning badge above monster (clamped within screen & lane bounds)
        ctx.save();
        const maxChars = geo.isCompact ? 13 : 18;
        const shortMeaning =
          m.word.meaning.length > maxChars
            ? `${m.word.meaning.slice(0, maxChars - 1)}…`
            : m.word.meaning;
        const labelText = isLocked
          ? `🎯 ${shortMeaning}`
          : shortMeaning;
        ctx.font = geo.isCompact
          ? isLocked
            ? "800 10px system-ui, -apple-system, sans-serif"
            : "600 9.5px system-ui, -apple-system, sans-serif"
          : isLocked
          ? "800 11px system-ui, -apple-system, sans-serif"
          : "600 10px system-ui, -apple-system, sans-serif";
        const maxTagW = geo.isCompact ? Math.min(118, width * 0.36) : 156;
        const tagH = geo.isCompact ? 17 : 20;
        const tw = Math.min(maxTagW, ctx.measureText(labelText).width + (geo.isCompact ? 12 : 16));
        const tagX = Math.max(
          geo.laneMarginX + 4,
          Math.min(width - geo.laneMarginX - tw - 4, mx - tw / 2)
        );
        const rawTagY = my - (geo.isCompact ? 34 : 46) * mScale;
        const tagY = Math.max(laneTop + 2, rawTagY);
        ctx.fillStyle = isLocked ? "rgba(200, 30, 69, 0.92)" : "rgba(13, 17, 28, 0.84)";
        ctx.strokeStyle = isLocked ? "#FFE4E6" : "rgba(148, 163, 184, 0.35)";
        ctx.lineWidth = isLocked ? 1.3 : 1;
        ctx.beginPath();
        ctx.roundRect(tagX, tagY, tw, tagH, tagH / 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#FFFFFF";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(labelText, tagX + tw / 2, tagY + tagH / 2, tw - 8);
        ctx.restore();
      }

      // Player Starfighter Turret
      drawPlayerTurret(
        ctx,
        geo.playerX,
        st.playerY,
        geo.playerScale,
        timeSec,
        st.recoil,
        p.playerHpPercent,
        st.playerHitFlash
      );

      // Projectiles
      for (const proj of st.projectiles) {
        const t = Math.min(1, proj.progress);
        const curX = proj.x + (proj.targetX - proj.x) * t;
        const curY = proj.y + (proj.targetY - proj.y) * t;
        const tailT = Math.max(0, t - 0.3);
        const tailX = proj.x + (proj.targetX - proj.x) * tailT;
        const tailY = proj.y + (proj.targetY - proj.y) * tailT;

        ctx.save();
        ctx.strokeStyle = proj.color;
        ctx.lineWidth = proj.isCrit ? 8.5 : proj.fromMonster ? 5.5 : 4.5;
        ctx.lineCap = "round";
        ctx.shadowColor = proj.color;
        ctx.shadowBlur = proj.isCrit ? 16 : 9;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(curX, curY);
        ctx.stroke();

        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = proj.isCrit ? 3 : 1.8;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(curX, curY);
        ctx.stroke();
        ctx.restore();
      }

      // Particles
      for (const pt of st.particles) {
        ctx.save();
        ctx.globalAlpha = pt.alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Floating Texts
      const baseFloatFont = geo.isCompact ? 13 : 17;
      for (const ft of st.floatingTexts) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, ft.alpha);
        ctx.font = `900 ${Math.round(baseFloatFont * ft.scale)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillStyle = "#0F172A";
        ctx.fillText(ft.text, ft.x + 1.5, ft.y + 1.5);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full overflow-hidden">
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        className="block w-full h-full cursor-crosshair touch-manipulation"
        title="Nhấn vào quái vật bất kỳ trên Hàng 1, 2, 3 để khóa mục tiêu"
      />
    </div>
  );
}

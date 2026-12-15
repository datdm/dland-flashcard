"use client";

import React, { useEffect, useRef } from "react";
import { ShooterStageConfig } from "@/types/monsterShooter";

export interface ShooterActionEvent {
  seq: number;
  type: "shoot_hit" | "shoot_miss" | "monster_breach" | "skip";
  isCrit?: boolean;
  damageText?: string;
  wordReveal?: string;
}

interface MonsterShooterCanvasProps {
  stageConfig: ShooterStageConfig;
  monsterIndex: number;
  totalMonsters: number;
  monsterLabel: string;
  isPlaying: boolean;
  isPaused: boolean;
  playerHpPercent: number;
  actionEvent: ShooterActionEvent | null;
  onMonsterBreach: () => void;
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

function drawMonsterSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  time: number,
  stage: ShooterStageConfig,
  hitFlash: number
) {
  ctx.save();
  ctx.translate(x, y);
  const bob = Math.sin(time * 4.2) * 6;
  ctx.translate(0, bob);
  ctx.scale(scale, scale);

  // Ambient aura glow
  const auraGrad = ctx.createRadialGradient(0, 0, 12, 0, 0, 68);
  auraGrad.addColorStop(0, hitFlash > 0 ? "rgba(255,255,255,0.85)" : stage.glowColor);
  auraGrad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 68, 0, Math.PI * 2);
  ctx.fill();

  const bodyFill = hitFlash > 0 ? "#FFFFFF" : stage.primaryColor;
  const darkFill = hitFlash > 0 ? "#FFE4E6" : stage.accentColor;

  // Wings for flying types (bat, wyrm, tengu, dragon, overlord)
  if (
    stage.monsterType === "bat" ||
    stage.monsterType === "wyrm" ||
    stage.monsterType === "tengu" ||
    stage.monsterType === "dragon" ||
    stage.monsterType === "overlord"
  ) {
    const flap = Math.sin(time * 9.5) * 14;
    ctx.fillStyle = darkFill;
    // Left wing
    ctx.beginPath();
    ctx.moveTo(-22, -4);
    ctx.quadraticCurveTo(-56, -34 + flap, -64, -2 + flap * 0.5);
    ctx.quadraticCurveTo(-44, 10, -24, 12);
    ctx.closePath();
    ctx.fill();
    // Right wing
    ctx.beginPath();
    ctx.moveTo(22, -4);
    ctx.quadraticCurveTo(56, -34 + flap, 64, -2 + flap * 0.5);
    ctx.quadraticCurveTo(44, 10, 24, 12);
    ctx.closePath();
    ctx.fill();
  }

  // Body silhouette per species
  ctx.fillStyle = bodyFill;
  ctx.strokeStyle = darkFill;
  ctx.lineWidth = 3;

  if (stage.monsterType === "slime") {
    const squish = 1 + Math.sin(time * 5) * 0.06;
    ctx.save();
    ctx.scale(squish, 1 / squish);
    ctx.beginPath();
    ctx.moveTo(-34, 24);
    ctx.bezierCurveTo(-38, -28, 38, -28, 34, 24);
    ctx.quadraticCurveTo(0, 32, -34, 24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else if (stage.monsterType === "golem" || stage.monsterType === "knight") {
    // Armored hexagonal torso + shoulder pauldrons
    ctx.beginPath();
    ctx.moveTo(-28, -28);
    ctx.lineTo(28, -28);
    ctx.lineTo(38, 0);
    ctx.lineTo(24, 30);
    ctx.lineTo(-24, 30);
    ctx.lineTo(-38, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Shoulder spikes
    ctx.fillStyle = darkFill;
    ctx.fillRect(-44, -22, 14, 20);
    ctx.fillRect(30, -22, 14, 20);
  } else {
    // Fierce horned monster torso
    ctx.beginPath();
    ctx.arc(0, 2, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Horns
    ctx.fillStyle = darkFill;
    ctx.beginPath();
    ctx.moveTo(-22, -18);
    ctx.lineTo(-34, -44);
    ctx.lineTo(-8, -26);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(22, -18);
    ctx.lineTo(34, -44);
    ctx.lineTo(8, -26);
    ctx.closePath();
    ctx.fill();
  }

  // Boss crown for Stage 5 & Stage 10
  if (stage.isBossStage) {
    ctx.fillStyle = "#FACC15";
    ctx.strokeStyle = "#B45309";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-18, -32);
    ctx.lineTo(-22, -52);
    ctx.lineTo(-7, -40);
    ctx.lineTo(0, -56);
    ctx.lineTo(7, -40);
    ctx.lineTo(22, -52);
    ctx.lineTo(18, -32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Glowing fierce eyes (facing left toward player)
  ctx.fillStyle = "#0F172A";
  ctx.beginPath();
  ctx.ellipse(-13, -4, 8, 6, -0.2, 0, Math.PI * 2);
  ctx.ellipse(9, -4, 8, 6, 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = hitFlash > 0 ? "#EF4444" : "#FEF08A";
  ctx.beginPath();
  ctx.arc(-15, -4, 3.2, 0, Math.PI * 2);
  ctx.arc(7, -4, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Fanged mouth
  ctx.fillStyle = "#0F172A";
  ctx.beginPath();
  ctx.roundRect(-14, 10, 24, 9, 4);
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(-10, 10);
  ctx.lineTo(-7, 16);
  ctx.lineTo(-4, 10);
  ctx.moveTo(2, 10);
  ctx.lineTo(5, 16);
  ctx.lineTo(8, 10);
  ctx.fill();

  ctx.restore();
}

function drawPlayerTurret(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  recoil: number,
  hpPercent: number,
  playerHitFlash: number
) {
  ctx.save();
  const hover = Math.sin(time * 3.4) * 4;
  ctx.translate(x - recoil * 12, y + hover);

  // Energy shield arc in front of ship
  const shieldColor =
    playerHitFlash > 0
      ? "rgba(239, 68, 68, 0.85)"
      : hpPercent > 40
      ? "rgba(56, 189, 248, 0.45)"
      : "rgba(248, 113, 113, 0.55)";
  ctx.strokeStyle = shieldColor;
  ctx.lineWidth = playerHitFlash > 0 ? 5 : 3;
  ctx.beginPath();
  ctx.arc(10, 0, 52, -Math.PI * 0.42, Math.PI * 0.42);
  ctx.stroke();

  // Thruster flame
  const flameLen = 22 + Math.sin(time * 28) * 7;
  const flameGrad = ctx.createLinearGradient(-32, 0, -32 - flameLen, 0);
  flameGrad.addColorStop(0, "#38BDF8");
  flameGrad.addColorStop(0.5, "#F43F5E");
  flameGrad.addColorStop(1, "rgba(244,63,94,0)");
  ctx.fillStyle = flameGrad;
  ctx.beginPath();
  ctx.moveTo(-26, -10);
  ctx.lineTo(-28 - flameLen, 0);
  ctx.lineTo(-26, 10);
  ctx.closePath();
  ctx.fill();

  // Main starfighter hull
  ctx.fillStyle = playerHitFlash > 0 ? "#FCA5A5" : "#F8FAFC";
  ctx.strokeStyle = "#C81E45";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(42, 0);
  ctx.lineTo(-10, -24);
  ctx.lineTo(-28, -16);
  ctx.lineTo(-22, 0);
  ctx.lineTo(-28, 16);
  ctx.lineTo(-10, 24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Crimson wing accents
  ctx.fillStyle = "#C81E45";
  ctx.beginPath();
  ctx.moveTo(8, -14);
  ctx.lineTo(-14, -26);
  ctx.lineTo(-18, -14);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(8, 14);
  ctx.lineTo(-14, 26);
  ctx.lineTo(-18, 14);
  ctx.closePath();
  ctx.fill();

  // Glowing cockpit canopy
  ctx.fillStyle = "#38BDF8";
  ctx.beginPath();
  ctx.ellipse(8, 0, 12, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cannon muzzle glow when firing
  if (recoil > 0.15) {
    ctx.fillStyle = "rgba(255, 107, 129, 0.85)";
    ctx.beginPath();
    ctx.arc(46, 0, 12 * recoil, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export default function MonsterShooterCanvas({
  stageConfig,
  monsterIndex,
  totalMonsters,
  monsterLabel,
  isPlaying,
  isPaused,
  playerHpPercent,
  actionEvent,
  onMonsterBreach,
}: MonsterShooterCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef({
    monsterProgress: 0, // 0 = spawn right, 1 = reached player defense line
    breachedForIndex: -1,
    recoil: 0,
    monsterHitFlash: 0,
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
    monsterIndex,
    totalMonsters,
    monsterLabel,
    isPlaying,
    isPaused,
    playerHpPercent,
    onMonsterBreach,
  });

  propsRef.current = {
    stageConfig,
    monsterIndex,
    totalMonsters,
    monsterLabel,
    isPlaying,
    isPaused,
    playerHpPercent,
    onMonsterBreach,
  };

  // Reset monster position whenever monsterIndex or stage changes
  useEffect(() => {
    stateRef.current.monsterProgress = 0;
    stateRef.current.breachedForIndex = -1;
  }, [monsterIndex, stageConfig.stage]);

  // React to combat action events (shoot hit, miss, breach, skip)
  useEffect(() => {
    if (!actionEvent || actionEvent.seq === stateRef.current.lastSeq) return;
    stateRef.current.lastSeq = actionEvent.seq;

    const canvas = canvasRef.current;
    const width = canvas ? canvas.clientWidth : 900;
    const height = canvas ? canvas.clientHeight : 420;

    const laneY = Math.max(115, height * 0.42);
    const playerX = Math.max(76, width * 0.12);
    const spawnX = width - Math.max(76, width * 0.11);
    const defenseX = playerX + 86;
    const monsterX = spawnX - (spawnX - defenseX) * stateRef.current.monsterProgress;

    if (actionEvent.type === "shoot_hit") {
      stateRef.current.recoil = 1;
      stateRef.current.monsterHitFlash = 1;
      stateRef.current.shake = actionEvent.isCrit ? 11 : 6;

      stateRef.current.projectiles.push({
        x: playerX + 44,
        y: laneY,
        targetX: monsterX,
        targetY: laneY,
        progress: 0,
        speed: 7.5,
        color: actionEvent.isCrit ? "#FACC15" : "#FF5A79",
        isCrit: Boolean(actionEvent.isCrit),
      });

      // Spawn explosion particles at monster
      const burstCount = actionEvent.isCrit ? 34 : 22;
      for (let i = 0; i < burstCount; i++) {
        const angle = (Math.PI * 2 * i) / burstCount + Math.random() * 0.3;
        const speed = 70 + Math.random() * (actionEvent.isCrit ? 220 : 150);
        stateRef.current.particles.push({
          x: monsterX,
          y: laneY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 2.5 + Math.random() * (actionEvent.isCrit ? 5 : 3.5),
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
          maxLife: 0.45 + Math.random() * 0.35,
        });
      }

      if (actionEvent.damageText) {
        stateRef.current.floatingTexts.push({
          x: monsterX,
          y: laneY - 38,
          vy: -54,
          text: actionEvent.damageText,
          color: actionEvent.isCrit ? "#FDE047" : "#4ADE80",
          alpha: 1,
          scale: actionEvent.isCrit ? 1.25 : 1,
        });
      }
    } else if (actionEvent.type === "shoot_miss") {
      stateRef.current.playerHitFlash = 0.85;
      stateRef.current.shake = 5;
      // Monster surges forward slightly and shoots a dark orb back
      stateRef.current.monsterProgress = Math.min(0.92, stateRef.current.monsterProgress + 0.08);
      stateRef.current.projectiles.push({
        x: monsterX - 24,
        y: laneY,
        targetX: playerX + 20,
        targetY: laneY,
        progress: 0,
        speed: 5.5,
        color: "#EF4444",
        isCrit: false,
        fromMonster: true,
      });
      stateRef.current.floatingTexts.push({
        x: playerX + 10,
        y: laneY - 40,
        vy: -42,
        text: actionEvent.damageText || "-10 HP",
        color: "#FCA5A5",
        alpha: 1,
        scale: 1,
      });
    } else if (actionEvent.type === "monster_breach" || actionEvent.type === "skip") {
      stateRef.current.playerHitFlash = 1;
      stateRef.current.shake = 9;
      stateRef.current.floatingTexts.push({
        x: playerX + 20,
        y: laneY - 46,
        vy: -40,
        text: actionEvent.damageText || "-20 HP",
        color: "#F87171",
        alpha: 1,
        scale: 1.15,
      });
    }
  }, [actionEvent, stageConfig.primaryColor]);

  // Main 60fps render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Seed stars once
    if (stateRef.current.stars.length === 0) {
      for (let i = 0; i < 65; i++) {
        stateRef.current.stars.push({
          x: Math.random(),
          y: Math.random() * 0.72,
          r: 0.7 + Math.random() * 1.6,
          speed: 0.008 + Math.random() * 0.024,
          twinkle: Math.random() * Math.PI * 2,
        });
      }
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = container.getBoundingClientRect();
      const w = Math.max(300, Math.floor(rect.width));
      const h = Math.max(260, Math.floor(rect.height));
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
      const height = canvas.clientHeight || 420;
      const p = propsRef.current;
      const st = stateRef.current;

      // Update timers & monster advance
      if (p.isPlaying && !p.isPaused) {
        const step = dt / Math.max(6, p.stageConfig.approachDurationSec);
        st.monsterProgress = Math.min(1, st.monsterProgress + step);
        if (st.monsterProgress >= 1 && st.breachedForIndex !== p.monsterIndex) {
          st.breachedForIndex = p.monsterIndex;
          p.onMonsterBreach();
        }
      }

      st.recoil = Math.max(0, st.recoil - dt * 5.2);
      st.monsterHitFlash = Math.max(0, st.monsterHitFlash - dt * 6);
      st.playerHitFlash = Math.max(0, st.playerHitFlash - dt * 3.8);
      st.shake = Math.max(0, st.shake - dt * 28);

      // Update stars
      for (const star of st.stars) {
        star.x -= star.speed * dt;
        if (star.x < 0) {
          star.x = 1;
          star.y = Math.random() * 0.72;
        }
      }

      // Update projectiles
      st.projectiles = st.projectiles.filter((proj) => {
        proj.progress += proj.speed * dt;
        return proj.progress < 1.05;
      });

      // Update particles
      st.particles = st.particles.filter((pt) => {
        pt.life += dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        pt.alpha = Math.max(0, 1 - pt.life / pt.maxLife);
        return pt.life < pt.maxLife;
      });

      // Update floating texts
      st.floatingTexts = st.floatingTexts.filter((ft) => {
        ft.y += ft.vy * dt;
        ft.alpha -= dt * 1.15;
        return ft.alpha > 0;
      });

      // Draw frame
      ctx.save();
      if (st.shake > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * st.shake,
          (Math.random() - 0.5) * st.shake
        );
      }

      // Deep space / dojo twilight gradient background
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, "#090D18");
      bgGrad.addColorStop(0.55, "#11172A");
      bgGrad.addColorStop(1, "#181224");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Twinkling parallax stars
      for (const star of st.stars) {
        const a = 0.35 + 0.55 * Math.abs(Math.sin(timeSec * 2 + star.twinkle));
        ctx.fillStyle = `rgba(226, 232, 240, ${a.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(star.x * width, star.y * height, star.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Perspective synth grid floor
      const horizonY = height * 0.62;
      ctx.strokeStyle = "rgba(200, 30, 69, 0.14)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 6; i++) {
        const yLine = horizonY + (height - horizonY) * Math.pow(i / 6, 1.5);
        ctx.beginPath();
        ctx.moveTo(0, yLine);
        ctx.lineTo(width, yLine);
        ctx.stroke();
      }
      const gridScroll = (timeSec * 45) % 80;
      for (let gx = -80; gx < width + 160; gx += 80) {
        const topX = width * 0.5 + (gx - gridScroll - width * 0.5) * 0.45;
        ctx.beginPath();
        ctx.moveTo(topX, horizonY);
        ctx.lineTo(gx - gridScroll, height);
        ctx.stroke();
      }

      // Combat lane geometry (positioned in upper-middle half so bottom HUD never covers fighters)
      const laneY = Math.max(122, Math.min(height * 0.42, height - 210));
      const playerX = Math.max(76, width * 0.12);
      const defenseX = playerX + 86;
      const spawnX = width - Math.max(82, width * 0.12);
      const monsterX = spawnX - (spawnX - defenseX) * st.monsterProgress;

      // Defense laser line
      const dangerRatio = st.monsterProgress;
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle =
        dangerRatio > 0.72
          ? "rgba(248, 113, 113, 0.75)"
          : "rgba(56, 189, 248, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(defenseX - 18, laneY - 68);
      ctx.lineTo(defenseX - 18, laneY + 68);
      ctx.stroke();
      ctx.restore();

      // Ground shadow ovals
      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.beginPath();
      ctx.ellipse(playerX, laneY + 52, 42, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      if (p.isPlaying) {
        const mScale = p.stageConfig.isBossStage ? 1.18 : 1.0;
        ctx.beginPath();
        ctx.ellipse(monsterX, laneY + 52, 40 * mScale, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        // Targeting reticle around active monster
        ctx.save();
        ctx.translate(monsterX, laneY);
        ctx.rotate(timeSec * 1.1);
        ctx.strokeStyle =
          dangerRatio > 0.75
            ? "rgba(248, 113, 113, 0.85)"
            : "rgba(255, 90, 121, 0.55)";
        ctx.lineWidth = 1.8;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, 52 * mScale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Draw Monster
        drawMonsterSprite(
          ctx,
          monsterX,
          laneY,
          mScale,
          timeSec,
          p.stageConfig,
          st.monsterHitFlash
        );

        // Monster approach timer bar directly beneath monster
        const barW = 86;
        const barH = 6;
        const barX = monsterX - barW / 2;
        const barY = laneY + 62;
        const remainRatio = Math.max(0, 1 - st.monsterProgress);
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, barH, 3);
        ctx.fill();

        ctx.fillStyle =
          remainRatio > 0.45
            ? p.stageConfig.primaryColor
            : remainRatio > 0.22
            ? "#FBBF24"
            : "#EF4444";
        ctx.beginPath();
        ctx.roundRect(barX, barY, Math.max(0, barW * remainRatio), barH, 3);
        ctx.fill();

        // Monster tag above head
        if (p.monsterLabel) {
          ctx.save();
          ctx.font = "700 11px system-ui, -apple-system, sans-serif";
          const tagText = `${p.stageConfig.monsterName} #${p.monsterIndex + 1}`;
          const tw = ctx.measureText(tagText).width + 18;
          ctx.fillStyle = "rgba(13, 17, 28, 0.82)";
          ctx.strokeStyle = p.stageConfig.primaryColor;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.roundRect(monsterX - tw / 2, laneY - 76 * mScale, tw, 22, 11);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#F8FAFC";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(tagText, monsterX, laneY - 76 * mScale + 11);
          ctx.restore();
        }
      }

      // Draw Player Starfighter Turret
      drawPlayerTurret(
        ctx,
        playerX,
        laneY,
        timeSec,
        st.recoil,
        p.playerHpPercent,
        st.playerHitFlash
      );

      // Draw Projectiles / Laser Beams
      for (const proj of st.projectiles) {
        const t = Math.min(1, proj.progress);
        const curX = proj.x + (proj.targetX - proj.x) * t;
        const curY = proj.y + (proj.targetY - proj.y) * t;
        const tailT = Math.max(0, t - 0.28);
        const tailX = proj.x + (proj.targetX - proj.x) * tailT;
        const tailY = proj.y + (proj.targetY - proj.y) * tailT;

        ctx.save();
        ctx.strokeStyle = proj.color;
        ctx.lineWidth = proj.isCrit ? 9 : proj.fromMonster ? 6 : 5;
        ctx.lineCap = "round";
        ctx.shadowColor = proj.color;
        ctx.shadowBlur = proj.isCrit ? 18 : 10;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(curX, curY);
        ctx.stroke();

        // Bright core
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = proj.isCrit ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(curX, curY);
        ctx.stroke();
        ctx.restore();
      }

      // Draw Particles
      for (const pt of st.particles) {
        ctx.save();
        ctx.globalAlpha = pt.alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw Floating Combat Texts
      for (const ft of st.floatingTexts) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, ft.alpha);
        ctx.font = `900 ${Math.round(18 * ft.scale)}px system-ui, -apple-system, sans-serif`;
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
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
}

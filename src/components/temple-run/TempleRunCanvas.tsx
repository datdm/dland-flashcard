"use client";

import React, { useEffect, useRef } from "react";
import { templeRunAudio } from "@/lib/templeRunAudio";

export type TempleRunQuizMode = "meaning_to_word" | "word_to_meaning";

export interface TempleRunWord {
  id: string;
  word: string;
  reading?: string;
  meaning: string;
}

export interface TempleRunMissedItem {
  word: TempleRunWord;
  chosenLabel: string;
  correctLabel: string;
}

export interface TempleRunStats {
  score: number;
  distance: number;
  coins: number;
  combo: number;
  maxCombo: number;
  correctCount: number;
  wrongCount: number;
  hearts: number;
  maxHearts: number;
  speedLevel: number;
  missedWords: TempleRunMissedItem[];
}

export interface ActivePromptBanner {
  promptMain: string;
  promptSub?: string;
  hintText: string;
}

interface TempleRunCanvasProps {
  words: TempleRunWord[];
  quizMode: TempleRunQuizMode;
  isPaused: boolean;
  ttsLang: string;
  ttsEnabled: boolean;
  onStatsChange: (stats: TempleRunStats) => void;
  onPromptChange: (prompt: ActivePromptBanner | null) => void;
  onGameOver: (finalStats: TempleRunStats) => void;
}

type Lane = -1 | 0 | 1; // -1 = left, 0 = center, 1 = right

interface CoinEntity {
  id: number;
  lane: Lane;
  z: number; // 0 = player plane, 1 = horizon
  collected: boolean;
}

interface ObstacleEntity {
  id: number;
  lane: Lane;
  z: number;
  kind: "jump" | "slide"; // jump = low stone barrier, slide = high Torii beam
  resolved: boolean;
}

interface VocabGateWave {
  id: number;
  z: number;
  targetWord: TempleRunWord;
  correctLane: Lane;
  options: Record<Lane, { main: string; sub?: string }>;
  prompt: ActivePromptBanner;
  resolved: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface SakuraPetal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
}

const LANES: Lane[] = [-1, 0, 1];
const MAX_HEARTS = 3;

function speakWordSafe(text: string, lang: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 1.0;
    window.speechSynthesis.speak(u);
  } catch {
    // Ignore speech errors
  }
}

function truncateText(text: string, maxLen: number): string {
  const cleaned = text.trim();
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen - 1).trimEnd() + "…";
}

export default function TempleRunCanvas({
  words,
  quizMode,
  isPaused,
  ttsLang,
  ttsEnabled,
  onStatsChange,
  onPromptChange,
  onGameOver,
}: TempleRunCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(isPaused);
  const ttsEnabledRef = useRef(ttsEnabled);
  const ttsLangRef = useRef(ttsLang);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    ttsEnabledRef.current = ttsEnabled;
  }, [ttsEnabled]);

  useEffect(() => {
    ttsLangRef.current = ttsLang;
  }, [ttsLang]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || words.length < 3) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Resize canvas cleanly to container
    let width = 960;
    let height = 560;
    const syncCanvasSize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(320, Math.floor(rect.width));
      height = Math.max(360, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncCanvasSize();
    window.addEventListener("resize", syncCanvasSize);

    // Game runtime state (kept in closure for 60fps zero-re-render loop)
    let nextEntityId = 1;
    let ended = false;
    let targetLane: Lane = 0;
    let visualLane = 0; // smoothly interpolates toward targetLane
    let jumpTimer = 0; // > 0 means jumping
    const JUMP_DURATION = 0.62;
    let slideTimer = 0; // > 0 means sliding
    const SLIDE_DURATION = 0.65;
    let runCycle = 0;
    let roadOffset = 0;
    let shakeTimer = 0;
    let flashColor: string | null = null;
    let flashAlpha = 0;
    let invulnTimer = 0;

    // Speed & progression (z goes from 1.0 horizon -> 0.0 player plane)
    let baseSpeed = 0.25; // z units per second
    let distance = 0;
    let score = 0;
    let coins = 0;
    let combo = 0;
    let maxCombo = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let hearts = MAX_HEARTS;
    const missedWords: TempleRunMissedItem[] = [];

    const coinEntities: CoinEntity[] = [];
    const obstacles: ObstacleEntity[] = [];
    const gates: VocabGateWave[] = [];
    const particles: Particle[] = [];
    const floatingTexts: FloatingText[] = [];

    // Decorative ambient sakura petals
    const petals: SakuraPetal[] = Array.from({ length: 24 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: -18 - Math.random() * 28,
      vy: 22 + Math.random() * 34,
      size: 3 + Math.random() * 4,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 4,
    }));

    // Word bag shuffle so words don't repeat immediately
    let wordBag: TempleRunWord[] = [];
    const drawWord = (): TempleRunWord => {
      if (wordBag.length === 0) {
        wordBag = [...words].sort(() => Math.random() - 0.5);
      }
      return wordBag.pop()!;
    };

    const emitStats = () => {
      const speedLevel = Math.min(10, 1 + Math.floor(distance / 150));
      onStatsChange({
        score: Math.floor(score),
        distance: Math.floor(distance),
        coins,
        combo,
        maxCombo,
        correctCount,
        wrongCount,
        hearts,
        maxHearts: MAX_HEARTS,
        speedLevel,
        missedWords: [...missedWords],
      });
    };

    const spawnParticles = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 210;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * spd,
          vy: Math.sin(angle) * spd - 60,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.35,
          color,
          size: 3 + Math.random() * 4.5,
        });
      }
    };

    const spawnFloatingText = (x: number, y: number, text: string, color: string) => {
      floatingTexts.push({
        x,
        y,
        text,
        color,
        life: 0,
        maxLife: 0.9,
      });
    };

    // Projection helper: maps (lane in [-1.5..1.5], z in [0..1]) -> screen {x, y, scale, laneWidth}
    const project = (lanePos: number, z: number) => {
      const clampedZ = Math.max(-0.15, Math.min(1.05, z));
      // Perspective curve: near camera expands dramatically
      const persp = 1 / (1 + clampedZ * 4.4);
      const horizonY = height * 0.34;
      const groundBottomY = height * 0.91;
      const y = horizonY + (groundBottomY - horizonY) * persp;
      const roadHalfWidth = width * 0.37 * persp;
      const laneSpacing = roadHalfWidth * 0.66;
      const x = width * 0.5 + lanePos * laneSpacing;
      return { x, y, scale: persp, laneWidth: laneSpacing, roadHalfWidth };
    };

    const spawnVocabGate = () => {
      const target = drawWord();
      // Pick 2 distinct distractors
      const distractors: TempleRunWord[] = [];
      let safety = 0;
      while (distractors.length < 2 && safety < 40) {
        safety++;
        const cand = words[Math.floor(Math.random() * words.length)];
        if (
          cand.id !== target.id &&
          cand.word !== target.word &&
          cand.meaning !== target.meaning &&
          !distractors.some((d) => d.id === cand.id || d.meaning === cand.meaning)
        ) {
          distractors.push(cand);
        }
      }
      while (distractors.length < 2) {
        distractors.push(words[Math.floor(Math.random() * words.length)]);
      }

      const correctLane = LANES[Math.floor(Math.random() * LANES.length)];
      const otherLanes = LANES.filter((l) => l !== correctLane);

      const makeOptionLabel = (w: TempleRunWord): { main: string; sub?: string } => {
        if (quizMode === "meaning_to_word") {
          return {
            main: truncateText(w.word, 16),
            sub: w.reading && w.reading !== w.word ? truncateText(w.reading, 16) : undefined,
          };
        }
        return {
          main: truncateText(w.meaning, 22),
        };
      };

      const options = {} as Record<Lane, { main: string; sub?: string }>;
      options[correctLane] = makeOptionLabel(target);
      options[otherLanes[0]] = makeOptionLabel(distractors[0]);
      options[otherLanes[1]] = makeOptionLabel(distractors[1]);

      const prompt: ActivePromptBanner =
        quizMode === "meaning_to_word"
          ? {
              promptMain: target.meaning,
              hintText: "Chạy vào cổng có TỪ tương ứng!",
            }
          : {
              promptMain: target.word,
              promptSub: target.reading && target.reading !== target.word ? target.reading : undefined,
              hintText: "Chạy vào cổng có NGHĨA đúng!",
            };

      gates.push({
        id: nextEntityId++,
        z: 1.0,
        targetWord: target,
        correctLane,
        options,
        prompt,
        resolved: false,
      });
    };

    const spawnCoinsAndObstacle = () => {
      // Spawn a trail of 4 coins in a random lane
      const coinLane = LANES[Math.floor(Math.random() * LANES.length)];
      for (let i = 0; i < 4; i++) {
        coinEntities.push({
          id: nextEntityId++,
          lane: coinLane,
          z: 0.96 + i * 0.055,
          collected: false,
        });
      }

      // 65% chance to also spawn a jump or slide obstacle on a lane
      if (Math.random() < 0.68) {
        const obsLane = LANES[Math.floor(Math.random() * LANES.length)];
        obstacles.push({
          id: nextEntityId++,
          lane: obsLane,
          z: 1.0,
          kind: Math.random() < 0.55 ? "jump" : "slide",
          resolved: false,
        });
      }
    };

    let timeSinceGate = 1.4; // Spawn first vocab gate quickly (~1.2s after start)
    let timeSinceProp = 0.6;
    let lastShownGateId = -1;

    const triggerDamage = (reasonText: string) => {
      if (invulnTimer > 0 || ended) return;
      hearts = Math.max(0, hearts - 1);
      combo = 0;
      shakeTimer = 0.35;
      flashColor = "rgba(225, 29, 72, 0.42)";
      flashAlpha = 1;
      invulnTimer = 0.65;

      const p = project(visualLane, 0.06);
      spawnParticles(p.x, p.y - 36, "#F43F5E", 22);
      spawnFloatingText(p.x, p.y - 85, reasonText, "#FDA4AF");

      if (hearts <= 0) {
        ended = true;
        templeRunAudio.playGameOver();
        emitStats();
        onPromptChange(null);
        onGameOver({
          score: Math.floor(score),
          distance: Math.floor(distance),
          coins,
          combo,
          maxCombo,
          correctCount,
          wrongCount,
          hearts: 0,
          maxHearts: MAX_HEARTS,
          speedLevel: Math.min(10, 1 + Math.floor(distance / 150)),
          missedWords: [...missedWords],
        });
      } else {
        templeRunAudio.playWrong();
        emitStats();
      }
    };

    // Controls: keyboard + touch swipe + custom button events
    const moveLeft = () => {
      if (pausedRef.current || ended) return;
      if (targetLane > -1) {
        targetLane = (targetLane - 1) as Lane;
        templeRunAudio.playSwitch();
      }
    };
    const moveRight = () => {
      if (pausedRef.current || ended) return;
      if (targetLane < 1) {
        targetLane = (targetLane + 1) as Lane;
        templeRunAudio.playSwitch();
      }
    };
    const doJump = () => {
      if (pausedRef.current || ended) return;
      if (jumpTimer <= 0) {
        jumpTimer = JUMP_DURATION;
        slideTimer = 0;
        templeRunAudio.playJump();
      }
    };
    const doSlide = () => {
      if (pausedRef.current || ended) return;
      if (slideTimer <= 0) {
        slideTimer = SLIDE_DURATION;
        jumpTimer = 0;
        templeRunAudio.playSlide();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (pausedRef.current || ended) return;
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        moveLeft();
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        moveRight();
      } else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W" || e.key === " ") {
        e.preventDefault();
        doJump();
      } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        doSlide();
      }
    };

    // Touch swipe support on canvas
    let touchStartX = 0;
    let touchStartY = 0;
    const onTouchStart = (e: TouchEvent) => {
      if (!e.touches[0]) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!e.changedTouches[0]) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) < 22 && Math.abs(dy) < 22) {
        // Tap left/center/right third to snap lane directly
        const rect = canvas.getBoundingClientRect();
        const relX = (e.changedTouches[0].clientX - rect.left) / rect.width;
        if (relX < 0.34) moveLeft();
        else if (relX > 0.66) moveRight();
        return;
      }
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) moveLeft();
        else moveRight();
      } else {
        if (dy < 0) doJump();
        else doSlide();
      }
    };

    // Custom events for on-screen mobile control buttons
    const onControlEvent = (ev: Event) => {
      const action = (ev as CustomEvent<string>).detail;
      if (action === "left") moveLeft();
      else if (action === "right") moveRight();
      else if (action === "jump") doJump();
      else if (action === "slide") doSlide();
    };

    window.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("touchstart", onTouchStart, { passive: true });
    canvas.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("temple-run-control", onControlEvent);

    // Initial stats push
    emitStats();

    // Drawing helpers
    const drawBackground = () => {
      const horizonY = height * 0.34;

      // Twilight Kyoto gradient sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, "#0F172A");
      skyGrad.addColorStop(0.55, "#2A1B3D");
      skyGrad.addColorStop(1, "#7A2048");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, horizonY + 2);

      // Glowing twilight moon
      const moonX = width * 0.74;
      const moonY = horizonY * 0.42;
      const moonGlow = ctx.createRadialGradient(moonX, moonY, 6, moonX, moonY, 72);
      moonGlow.addColorStop(0, "rgba(254, 243, 199, 0.95)");
      moonGlow.addColorStop(0.35, "rgba(251, 191, 36, 0.35)");
      moonGlow.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = moonGlow;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 72, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#FEF3C7";
      ctx.beginPath();
      ctx.arc(moonX, moonY, 22, 0, Math.PI * 2);
      ctx.fill();

      // Distant Mt. Fuji & temple silhouettes
      ctx.fillStyle = "#1E1630";
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(width * 0.14, horizonY - 48);
      ctx.lineTo(width * 0.28, horizonY - 12);
      ctx.lineTo(width * 0.5, horizonY - 76);
      ctx.lineTo(width * 0.72, horizonY - 15);
      ctx.lineTo(width * 0.88, horizonY - 52);
      ctx.lineTo(width, horizonY);
      ctx.closePath();
      ctx.fill();

      // Ground backdrop below horizon
      const groundGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      groundGrad.addColorStop(0, "#1A1228");
      groundGrad.addColorStop(0.45, "#141022");
      groundGrad.addColorStop(1, "#0B0A14");
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      // Ancient stone temple bridge trapezoid
      const near = project(0, 0);
      const far = project(0, 1);

      const roadGrad = ctx.createLinearGradient(0, far.y, 0, near.y);
      roadGrad.addColorStop(0, "#332944");
      roadGrad.addColorStop(0.5, "#3F3552");
      roadGrad.addColorStop(1, "#2A2438");

      ctx.fillStyle = roadGrad;
      ctx.beginPath();
      ctx.moveTo(far.x - far.roadHalfWidth, far.y);
      ctx.lineTo(far.x + far.roadHalfWidth, far.y);
      ctx.lineTo(near.x + near.roadHalfWidth * 1.15, height);
      ctx.lineTo(near.x - near.roadHalfWidth * 1.15, height);
      ctx.closePath();
      ctx.fill();

      // Crimson temple edge borders
      ctx.strokeStyle = "#C81E45";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(far.x - far.roadHalfWidth, far.y);
      ctx.lineTo(near.x - near.roadHalfWidth * 1.15, height);
      ctx.moveTo(far.x + far.roadHalfWidth, far.y);
      ctx.lineTo(near.x + near.roadHalfWidth * 1.15, height);
      ctx.stroke();

      // Scrolling stone tile horizontal seams
      const numStripes = 14;
      for (let i = 0; i < numStripes; i++) {
        const z = ((i / numStripes) - (roadOffset % (1 / numStripes)) + 1) % 1;
        const p = project(0, z);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.06 + (1 - z) * 0.1})`;
        ctx.lineWidth = Math.max(1, 2.5 * p.scale);
        ctx.beginPath();
        ctx.moveTo(p.x - p.roadHalfWidth, p.y);
        ctx.lineTo(p.x + p.roadHalfWidth, p.y);
        ctx.stroke();
      }

      // 2 lane divider lines (separating left/center/right)
      for (const divider of [-0.5, 0.5]) {
        const pFar = project(divider, 1);
        const pNear = project(divider, -0.05);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.28)";
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 12]);
        ctx.beginPath();
        ctx.moveTo(pFar.x, pFar.y);
        ctx.lineTo(pNear.x, pNear.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Parallax roadside vermilion Torii pillars & glowing lanterns
      const numPillars = 6;
      for (let i = numPillars - 1; i >= 0; i--) {
        const z = ((i / numPillars) - (roadOffset % (1 / numPillars)) + 1) % 1;
        const p = project(0, z);
        const pillarH = 135 * p.scale;
        const pillarW = Math.max(4, 14 * p.scale);
        const leftX = p.x - p.roadHalfWidth - pillarW * 1.1;
        const rightX = p.x + p.roadHalfWidth + pillarW * 0.1;

        // Pillars
        ctx.fillStyle = "#B91C3C";
        ctx.fillRect(leftX, p.y - pillarH, pillarW, pillarH);
        ctx.fillRect(rightX, p.y - pillarH, pillarW, pillarH);

        // Top Torii crossbar connecting pillars
        const topY = p.y - pillarH;
        ctx.fillStyle = "#991B32";
        ctx.fillRect(leftX - pillarW * 0.8, topY, rightX - leftX + pillarW * 2.6, Math.max(3, 10 * p.scale));
        ctx.fillStyle = "#1F2937";
        ctx.fillRect(leftX - pillarW * 1.1, topY - Math.max(2, 4 * p.scale), rightX - leftX + pillarW * 3.2, Math.max(2, 5 * p.scale));

        // Glowing warm paper lanterns
        const lanternR = Math.max(2.5, 8 * p.scale);
        for (const lx of [leftX + pillarW * 1.4, rightX - pillarW * 0.4]) {
          const ly = topY + pillarH * 0.28;
          ctx.fillStyle = "rgba(251, 191, 36, 0.28)";
          ctx.beginPath();
          ctx.arc(lx, ly, lanternR * 2.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#FDE68A";
          ctx.beginPath();
          ctx.arc(lx, ly, lanternR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const drawCoin = (c: CoinEntity) => {
      if (c.collected || c.z < -0.05 || c.z > 1) return;
      const p = project(c.lane, c.z);
      const r = Math.max(5, 18 * p.scale);
      const bob = Math.sin(runCycle * 6 + c.id) * 6 * p.scale;
      const cy = p.y - 26 * p.scale + bob;

      // Shadow
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r * 0.85, r * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Golden Koban coin
      ctx.fillStyle = "#F59E0B";
      ctx.beginPath();
      ctx.arc(p.x, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#FEF3C7";
      ctx.lineWidth = Math.max(1.2, 2.5 * p.scale);
      ctx.stroke();

      // Inner square hole (traditional Japanese coin)
      ctx.fillStyle = "#92400E";
      const hole = r * 0.42;
      ctx.fillRect(p.x - hole / 2, cy - hole / 2, hole, hole);
    };

    const drawObstacle = (obs: ObstacleEntity) => {
      if (obs.z < -0.05 || obs.z > 1) return;
      const p = project(obs.lane, obs.z);
      const w = p.laneWidth * 0.82;

      if (obs.kind === "jump") {
        // Low stone & wood barrier -> Jump over!
        const h = 42 * p.scale;
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.fillRect(p.x - w / 2, p.y - 4 * p.scale, w, 10 * p.scale);

        ctx.fillStyle = "#78350F";
        ctx.fillRect(p.x - w / 2, p.y - h, w, h);
        ctx.fillStyle = "#F59E0B";
        ctx.fillRect(p.x - w / 2, p.y - h, w, Math.max(3, 8 * p.scale));

        if (p.scale > 0.38) {
          ctx.fillStyle = "#FEF3C7";
          ctx.font = `bold ${Math.max(10, Math.round(13 * p.scale))}px sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("▲ NHẢY", p.x, p.y - h * 0.35);
        }
      } else {
        // High crimson Torii beam -> Slide under!
        const postH = 105 * p.scale;
        const beamH = 42 * p.scale;
        const postW = Math.max(4, 10 * p.scale);

        ctx.fillStyle = "#991B32";
        ctx.fillRect(p.x - w / 2, p.y - postH, postW, postH);
        ctx.fillRect(p.x + w / 2 - postW, p.y - postH, postW, postH);

        ctx.fillStyle = "#BE123C";
        ctx.fillRect(p.x - w / 2 - 4 * p.scale, p.y - postH, w + 8 * p.scale, beamH);
        ctx.strokeStyle = "#FDE68A";
        ctx.lineWidth = Math.max(1, 2 * p.scale);
        ctx.strokeRect(p.x - w / 2 - 4 * p.scale, p.y - postH, w + 8 * p.scale, beamH);

        if (p.scale > 0.38) {
          ctx.fillStyle = "#FFF1F2";
          ctx.font = `bold ${Math.max(10, Math.round(13 * p.scale))}px sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("▼ TRƯỢT", p.x, p.y - postH + beamH * 0.62);
        }
      }
    };

    const drawVocabGate = (gate: VocabGateWave) => {
      if (gate.z < -0.08 || gate.z > 1) return;

      for (const lane of LANES) {
        const p = project(lane, gate.z);
        const cardW = p.laneWidth * 0.9;
        const cardH = Math.max(26, 98 * p.scale);
        const cardX = p.x - cardW / 2;
        const cardY = p.y - cardH - 12 * p.scale;
        const opt = gate.options[lane];

        // Glowing spirit arch behind card
        const isSelectedLane = Math.round(visualLane) === lane && gate.z < 0.65;
        ctx.save();
        ctx.fillStyle = isSelectedLane
          ? "rgba(251, 191, 36, 0.25)"
          : "rgba(200, 30, 69, 0.16)";
        ctx.beginPath();
        ctx.roundRect(cardX - 4 * p.scale, cardY - 4 * p.scale, cardW + 8 * p.scale, cardH + 8 * p.scale, 12 * p.scale);
        ctx.fill();

        // Main card panel
        ctx.fillStyle = isSelectedLane ? "rgba(30, 27, 75, 0.96)" : "rgba(17, 24, 39, 0.92)";
        ctx.strokeStyle = isSelectedLane ? "#FBBF24" : "#F43F5E";
        ctx.lineWidth = Math.max(1.5, (isSelectedLane ? 3.5 : 2.2) * p.scale);
        ctx.beginPath();
        ctx.roundRect(cardX, cardY, cardW, cardH, 10 * p.scale);
        ctx.fill();
        ctx.stroke();

        // Gate pillars to ground
        ctx.fillStyle = isSelectedLane ? "#F59E0B" : "#C81E45";
        const legW = Math.max(2, 6 * p.scale);
        ctx.fillRect(cardX + 4 * p.scale, cardY + cardH, legW, 12 * p.scale);
        ctx.fillRect(cardX + cardW - legW - 4 * p.scale, cardY + cardH, legW, 12 * p.scale);

        // Text inside gate
        if (p.scale > 0.2) {
          const mainFontSize = Math.max(10, Math.min(22, Math.round(21 * p.scale)));
          ctx.fillStyle = "#FFFFFF";
          ctx.font = `800 ${mainFontSize}px "Noto Sans JP", system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";

          if (opt.sub) {
            ctx.fillText(opt.main, p.x, cardY + cardH * 0.42, cardW - 10 * p.scale);
            const subFontSize = Math.max(8, Math.min(13, Math.round(12.5 * p.scale)));
            ctx.fillStyle = "#FDE68A";
            ctx.font = `600 ${subFontSize}px "Noto Sans JP", system-ui, sans-serif`;
            ctx.fillText(opt.sub, p.x, cardY + cardH * 0.74, cardW - 10 * p.scale);
          } else {
            ctx.fillText(opt.main, p.x, cardY + cardH * 0.52, cardW - 10 * p.scale);
          }
        }
        ctx.restore();
      }
    };

    const drawRunner = () => {
      const p = project(visualLane, 0.05);
      const jumpProgress = jumpTimer > 0 ? 1 - jumpTimer / JUMP_DURATION : 0;
      const jumpArc = jumpTimer > 0 ? Math.sin(jumpProgress * Math.PI) * 86 : 0;
      const isSliding = slideTimer > 0;
      const tilt = (targetLane - visualLane) * 0.22;

      // Ground shadow
      const shadowScale = Math.max(0.45, 1 - jumpArc / 130);
      ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 4, 24 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Blink if invulnerable
      if (invulnTimer > 0 && Math.floor(invulnTimer * 18) % 2 === 0) {
        return;
      }

      ctx.save();
      ctx.translate(p.x, p.y - jumpArc);
      ctx.rotate(tilt);

      const stride = Math.sin(runCycle * 14);
      const bodyHeight = isSliding ? 26 : 56;
      const bodyY = isSliding ? -22 : -48;

      // Flowing crimson headband scarf trailing behind!
      ctx.strokeStyle = "#F43F5E";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, bodyY - 8);
      ctx.quadraticCurveTo(
        -12 + Math.sin(runCycle * 16) * 8,
        bodyY + 8,
        -22 + Math.cos(runCycle * 14) * 10,
        bodyY + 18
      );
      ctx.stroke();

      // Legs
      if (!isSliding) {
        ctx.strokeStyle = "#1E293B";
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(-7, -22);
        ctx.lineTo(-9, -4 + stride * 10);
        ctx.moveTo(7, -22);
        ctx.lineTo(9, -4 - stride * 10);
        ctx.stroke();
      } else {
        // Sliding legs forward
        ctx.strokeStyle = "#1E293B";
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(-10, -8);
        ctx.lineTo(18, -5);
        ctx.stroke();
      }

      // Runner torso (Kyoto dojo tunic)
      ctx.fillStyle = "#C81E45";
      ctx.beginPath();
      ctx.roundRect(-16, bodyY, 32, bodyHeight * 0.56, 8);
      ctx.fill();

      // Gold belt sash
      ctx.fillStyle = "#FBBF24";
      ctx.fillRect(-16, bodyY + bodyHeight * 0.36, 32, 6);

      // Head + dark hair
      const headY = bodyY - 14;
      ctx.fillStyle = "#111827";
      ctx.beginPath();
      ctx.arc(0, headY, 13, 0, Math.PI * 2);
      ctx.fill();

      // White headband
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-13, headY - 4, 26, 4);

      ctx.restore();

      // Chasing Oni Shadow Spirit appears at bottom edge when hearts <= 1!
      if (hearts === 1) {
        const oniBob = Math.sin(runCycle * 12) * 5;
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = "#4C0519";
        ctx.beginPath();
        ctx.arc(p.x, height - 10 + oniBob, 38, Math.PI, 0);
        ctx.fill();
        // Glowing Oni eyes
        ctx.fillStyle = "#FB7185";
        ctx.beginPath();
        ctx.arc(p.x - 12, height - 26 + oniBob, 4.5, 0, Math.PI * 2);
        ctx.arc(p.x + 12, height - 26 + oniBob, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    // Main 60fps loop
    let animId = 0;
    let lastTs = performance.now();

    const loop = (now: number) => {
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      if (!pausedRef.current && !ended) {
        // Progressive speed ramp
        baseSpeed = Math.min(0.48, 0.23 + distance * 0.00018 + combo * 0.005);
        distance += baseSpeed * dt * 42;
        score += baseSpeed * dt * 15;
        runCycle += dt * (1 + baseSpeed * 2.2);
        roadOffset += baseSpeed * dt * 1.85;

        // Smooth lane spring
        visualLane += (targetLane - visualLane) * Math.min(1, dt * 15);
        if (Math.abs(targetLane - visualLane) < 0.005) visualLane = targetLane;

        if (jumpTimer > 0) jumpTimer = Math.max(0, jumpTimer - dt);
        if (slideTimer > 0) slideTimer = Math.max(0, slideTimer - dt);
        if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
        if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
        if (flashAlpha > 0) flashAlpha = Math.max(0, flashAlpha - dt * 2.6);

        // Spawn vocab gates periodically (only when no gate is too close to horizon)
        timeSinceGate += dt;
        const gateInterval = Math.max(3.4, 5.2 - distance * 0.0012);
        const hasFarGate = gates.some((g) => !g.resolved && g.z > 0.45);
        if (timeSinceGate >= gateInterval && !hasFarGate) {
          spawnVocabGate();
          timeSinceGate = 0;
        }

        // Spawn coins & obstacles between gates (avoid overlapping a gate)
        timeSinceProp += dt;
        const nearHorizonGate = gates.some((g) => g.z > 0.72);
        if (timeSinceProp >= 2.2 && !nearHorizonGate) {
          spawnCoinsAndObstacle();
          timeSinceProp = 0;
        }

        // Update coins
        for (const c of coinEntities) {
          c.z -= baseSpeed * dt;
          if (!c.collected && c.z <= 0.1 && c.z >= -0.02 && Math.abs(visualLane - c.lane) < 0.42) {
            c.collected = true;
            coins += 1;
            score += 10;
            templeRunAudio.playCoin();
            const cp = project(c.lane, 0.06);
            spawnParticles(cp.x, cp.y - 28, "#FBBF24", 7);
          }
        }

        // Update obstacles
        for (const obs of obstacles) {
          obs.z -= baseSpeed * dt;
          if (!obs.resolved && obs.z <= 0.09 && obs.z >= -0.02) {
            if (Math.abs(visualLane - obs.lane) < 0.42) {
              const dodged =
                (obs.kind === "jump" && jumpTimer > 0.06) ||
                (obs.kind === "slide" && slideTimer > 0.06);
              obs.resolved = true;
              if (dodged) {
                score += 25;
                const op = project(obs.lane, 0.06);
                spawnFloatingText(op.x, op.y - 75, "NÉ ĐẸP! +25", "#34D399");
              } else {
                triggerDamage(obs.kind === "jump" ? "VA RÀO! -1 ❤️" : "ĐỤNG XÀ! -1 ❤️");
              }
            }
          }
        }

        // Update vocab gates
        let nextActiveGate: VocabGateWave | null = null;
        for (const gate of gates) {
          gate.z -= baseSpeed * dt;
          if (!gate.resolved && gate.z > 0.04) {
            if (!nextActiveGate || gate.z < nextActiveGate.z) {
              nextActiveGate = gate;
            }
          }
          if (!gate.resolved && gate.z <= 0.065) {
            gate.resolved = true;
            const playerLane = Math.round(visualLane) as Lane;
            if (playerLane === gate.correctLane) {
              combo += 1;
              if (combo > maxCombo) maxCombo = combo;
              correctCount += 1;
              const pts = 100 * Math.min(5, 1 + Math.floor(combo / 3));
              score += pts;
              flashColor = "rgba(16, 185, 129, 0.28)";
              flashAlpha = 1;
              templeRunAudio.playCorrect();
              if (ttsEnabledRef.current) {
                speakWordSafe(gate.targetWord.word, ttsLangRef.current);
              }
              const gp = project(playerLane, 0.06);
              spawnParticles(gp.x, gp.y - 50, "#34D399", 24);
              spawnFloatingText(
                gp.x,
                gp.y - 95,
                combo >= 3 ? `CHÍNH XÁC! +${pts} 🔥x${combo}` : `CHÍNH XÁC! +${pts}`,
                "#6EE7B7"
              );
              emitStats();
            } else {
              wrongCount += 1;
              missedWords.push({
                word: gate.targetWord,
                chosenLabel: gate.options[playerLane]?.main || "",
                correctLabel: gate.options[gate.correctLane]?.main || "",
              });
              triggerDamage(`SAI! Đúng: ${gate.options[gate.correctLane]?.main}`);
            }
          }
        }

        if (nextActiveGate && nextActiveGate.id !== lastShownGateId) {
          lastShownGateId = nextActiveGate.id;
          onPromptChange(nextActiveGate.prompt);
        } else if (!nextActiveGate && lastShownGateId !== -1) {
          lastShownGateId = -1;
          onPromptChange(null);
        }

        // Prune off-screen entities
        while (coinEntities.length > 0 && coinEntities[0].z < -0.15) coinEntities.shift();
        while (obstacles.length > 0 && obstacles[0].z < -0.15) obstacles.shift();
        while (gates.length > 0 && gates[0].z < -0.15) gates.shift();

        // Update particles & floating texts
        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.life += dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 380 * dt;
          if (pt.life >= pt.maxLife) particles.splice(i, 1);
        }
        for (let i = floatingTexts.length - 1; i >= 0; i--) {
          const ft = floatingTexts[i];
          ft.life += dt;
          ft.y -= 48 * dt;
          if (ft.life >= ft.maxLife) floatingTexts.splice(i, 1);
        }

        // Update ambient sakura petals
        for (const petal of petals) {
          petal.x += petal.vx * dt;
          petal.y += petal.vy * dt;
          petal.rot += petal.vrot * dt;
          if (petal.y > height + 10 || petal.x < -10) {
            petal.x = Math.random() * (width + 120);
            petal.y = -10;
          }
        }

        // Throttled HUD sync (~6 times/sec)
        if (Math.floor(now / 160) !== Math.floor((now - rawDt * 1000) / 160)) {
          emitStats();
        }
      }

      // Render frame
      ctx.save();
      if (shakeTimer > 0) {
        const mag = shakeTimer * 18;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      drawBackground();

      // Draw far-to-near depth sorted entities (coins, obstacles, gates)
      const renderables: Array<{ z: number; draw: () => void }> = [];
      for (const c of coinEntities) renderables.push({ z: c.z, draw: () => drawCoin(c) });
      for (const o of obstacles) renderables.push({ z: o.z, draw: () => drawObstacle(o) });
      for (const g of gates) renderables.push({ z: g.z, draw: () => drawVocabGate(g) });
      renderables.sort((a, b) => b.z - a.z);
      for (const item of renderables) item.draw();

      drawRunner();

      // Draw sakura petals
      ctx.fillStyle = "rgba(251, 207, 232, 0.72)";
      for (const petal of petals) {
        ctx.save();
        ctx.translate(petal.x, petal.y);
        ctx.rotate(petal.rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, petal.size, petal.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw particles
      for (const pt of particles) {
        const alpha = Math.max(0, 1 - pt.life / pt.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Draw floating feedback text
      for (const ft of floatingTexts) {
        const alpha = Math.max(0, 1 - ft.life / ft.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = "800 17px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
        ctx.lineWidth = 4;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      // Screen feedback flash
      if (flashColor && flashAlpha > 0) {
        ctx.fillStyle = flashColor;
        ctx.globalAlpha = flashAlpha;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 1;
      }

      ctx.restore();

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", syncCanvasSize);
      window.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("temple-run-control", onControlEvent);
    };
  }, [words, quizMode, onStatsChange, onPromptChange, onGameOver]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block touch-none select-none"
    />
  );
}

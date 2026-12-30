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
  options: {
    left: { main: string; sub?: string };
    center: { main: string; sub?: string };
    right: { main: string; sub?: string };
  };
}

interface TempleRunCanvasProps {
  words: TempleRunWord[];
  quizMode: TempleRunQuizMode;
  isPaused: boolean;
  ttsLang: string;
  ttsEnabled: boolean;
  onStatsChange: (stats: TempleRunStats) => void;
  onPromptChange: (prompt: ActivePromptBanner | null) => void;
  onLaneChange?: (lane: -1 | 0 | 1) => void;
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
  onLaneChange,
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
    const resizeObserver =
      typeof ResizeObserver !== "undefined" && canvas.parentElement
        ? new ResizeObserver(() => syncCanvasSize())
        : null;
    if (resizeObserver && canvas.parentElement) {
      resizeObserver.observe(canvas.parentElement);
    }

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

    // Decorative ambient sakura petals + twinkling stars
    const petals: SakuraPetal[] = Array.from({ length: 28 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: -22 - Math.random() * 32,
      vy: 20 + Math.random() * 34,
      size: 3 + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 4.5,
    }));

    const stars = Array.from({ length: 42 }, () => ({
      rx: Math.random(),
      ry: Math.random() * 0.85,
      size: 0.8 + Math.random() * 1.7,
      phase: Math.random() * Math.PI * 2,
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
            main: truncateText(w.word, 24),
            sub: w.reading && w.reading !== w.word ? truncateText(w.reading, 24) : undefined,
          };
        }
        return {
          main: truncateText(w.meaning, 36),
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
              hintText: "Chạy vào làn có TỪ tương ứng!",
              options: {
                left: options[-1],
                center: options[0],
                right: options[1],
              },
            }
          : {
              promptMain: target.word,
              promptSub: target.reading && target.reading !== target.word ? target.reading : undefined,
              hintText: "Chạy vào làn có NGHĨA đúng!",
              options: {
                left: options[-1],
                center: options[0],
                right: options[1],
              },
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
    const setLaneDirect = (nextLane: Lane) => {
      if (pausedRef.current || ended) return;
      if (targetLane !== nextLane) {
        targetLane = nextLane;
        onLaneChange?.(targetLane);
        templeRunAudio.playSwitch();
      }
    };
    const moveLeft = () => {
      if (pausedRef.current || ended) return;
      if (targetLane > -1) {
        targetLane = (targetLane - 1) as Lane;
        onLaneChange?.(targetLane);
        templeRunAudio.playSwitch();
      }
    };
    const moveRight = () => {
      if (pausedRef.current || ended) return;
      if (targetLane < 1) {
        targetLane = (targetLane + 1) as Lane;
        onLaneChange?.(targetLane);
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

    // Custom events for on-screen mobile control buttons & fixed lane answer cards
    const onControlEvent = (ev: Event) => {
      const action = (ev as CustomEvent<string>).detail;
      if (action === "left") moveLeft();
      else if (action === "right") moveRight();
      else if (action === "jump") doJump();
      else if (action === "slide") doSlide();
      else if (action === "lane:-1") setLaneDirect(-1);
      else if (action === "lane:0") setLaneDirect(0);
      else if (action === "lane:1") setLaneDirect(1);
    };

    window.addEventListener("keydown", onKeyDown);
    canvas.addEventListener("touchstart", onTouchStart, { passive: true });
    canvas.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("temple-run-control", onControlEvent);

    // Initial stats & lane push
    onLaneChange?.(0);
    emitStats();

    // Drawing helpers
    const drawBackground = () => {
      const horizonY = height * 0.34;

      // 1. Rich Cinematic Kyoto Twilight Sky
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, "#090D1F");
      skyGrad.addColorStop(0.38, "#1E163D");
      skyGrad.addColorStop(0.72, "#5B1A49");
      skyGrad.addColorStop(0.92, "#B83254");
      skyGrad.addColorStop(1, "#F59E6C");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, horizonY + 4);

      // 2. Twinkling stars in upper sky
      for (const st of stars) {
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(runCycle * 1.6 + st.phase));
        ctx.fillStyle = `rgba(255, 251, 235, ${twinkle * 0.85})`;
        ctx.beginPath();
        ctx.arc(st.rx * width, st.ry * horizonY * 0.72, st.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Large glowing twilight moon + atmospheric halo
      const moonX = width * 0.76;
      const moonY = horizonY * 0.38;
      const moonGlow = ctx.createRadialGradient(moonX, moonY, 10, moonX, moonY, 115);
      moonGlow.addColorStop(0, "rgba(255, 247, 214, 0.95)");
      moonGlow.addColorStop(0.28, "rgba(251, 191, 36, 0.38)");
      moonGlow.addColorStop(0.65, "rgba(244, 63, 94, 0.14)");
      moonGlow.addColorStop(1, "rgba(244, 63, 94, 0)");
      ctx.fillStyle = moonGlow;
      ctx.beginPath();
      ctx.arc(moonX, moonY, 115, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#FFFBEB";
      ctx.beginPath();
      ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
      ctx.fill();

      // Subtle drifting twilight clouds
      const drawCloud = (cx: number, cy: number, scale: number, alpha: number) => {
        ctx.save();
        ctx.fillStyle = `rgba(251, 207, 232, ${alpha})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 62 * scale, 12 * scale, 0, 0, Math.PI * 2);
        ctx.ellipse(cx - 26 * scale, cy + 3 * scale, 38 * scale, 9 * scale, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + 28 * scale, cy + 2 * scale, 42 * scale, 10 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      const cloudShift = (runCycle * 4) % (width + 260);
      drawCloud(((width * 0.22 + cloudShift) % (width + 240)) - 120, horizonY * 0.36, 1.1, 0.13);
      drawCloud(((width * 0.68 + cloudShift * 0.65) % (width + 240)) - 120, horizonY * 0.56, 0.9, 0.16);

      // 4. Distant Mt. Fuji with snow cap + layered purple ridges
      ctx.fillStyle = "#2A183D";
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(width * 0.16, horizonY - 46);
      ctx.lineTo(width * 0.34, horizonY - 16);
      ctx.lineTo(width * 0.5, horizonY - 94);
      ctx.lineTo(width * 0.66, horizonY - 18);
      ctx.lineTo(width * 0.85, horizonY - 54);
      ctx.lineTo(width, horizonY - 12);
      ctx.lineTo(width, horizonY);
      ctx.closePath();
      ctx.fill();

      // Mt. Fuji snow cap
      ctx.fillStyle = "rgba(255, 241, 242, 0.82)";
      ctx.beginPath();
      ctx.moveTo(width * 0.5, horizonY - 94);
      ctx.lineTo(width * 0.458, horizonY - 64);
      ctx.lineTo(width * 0.478, horizonY - 70);
      ctx.lineTo(width * 0.495, horizonY - 60);
      ctx.lineTo(width * 0.514, horizonY - 69);
      ctx.lineTo(width * 0.542, horizonY - 64);
      ctx.closePath();
      ctx.fill();

      // Distant 5-story Kyoto Pagoda silhouette on right hill
      const pagX = width * 0.84;
      const pagBaseY = horizonY - 44;
      ctx.fillStyle = "#160E29";
      for (let tier = 0; tier < 5; tier++) {
        const ty = pagBaseY - tier * 10;
        const tw = 24 - tier * 2.4;
        ctx.fillRect(pagX - tw * 0.35, ty - 7, tw * 0.7, 7);
        ctx.beginPath();
        ctx.moveTo(pagX - tw * 0.7, ty - 6);
        ctx.lineTo(pagX + tw * 0.7, ty - 6);
        ctx.lineTo(pagX + tw * 0.45, ty - 10);
        ctx.lineTo(pagX - tw * 0.45, ty - 10);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillRect(pagX - 1.2, pagBaseY - 62, 2.4, 14);

      // Foreground pine treeline ridge
      ctx.fillStyle = "#140D24";
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(width * 0.08, horizonY - 22);
      ctx.lineTo(width * 0.22, horizonY - 10);
      ctx.lineTo(width * 0.38, horizonY - 20);
      ctx.lineTo(width * 0.62, horizonY - 18);
      ctx.lineTo(width * 0.78, horizonY - 8);
      ctx.lineTo(width * 0.92, horizonY - 24);
      ctx.lineTo(width, horizonY - 6);
      ctx.lineTo(width, horizonY);
      ctx.closePath();
      ctx.fill();

      // 5. Twilight valley floor with glowing crimson mist at horizon
      const groundGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      groundGrad.addColorStop(0, "#241332");
      groundGrad.addColorStop(0.25, "#150F24");
      groundGrad.addColorStop(1, "#080710");
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, horizonY, width, height - horizonY);

      const mistGrad = ctx.createRadialGradient(width * 0.5, horizonY, 10, width * 0.5, horizonY, width * 0.55);
      mistGrad.addColorStop(0, "rgba(244, 114, 182, 0.26)");
      mistGrad.addColorStop(0.5, "rgba(190, 24, 93, 0.1)");
      mistGrad.addColorStop(1, "rgba(190, 24, 93, 0)");
      ctx.fillStyle = mistGrad;
      ctx.fillRect(0, horizonY - 20, width, 110);

      // 6. Ancient stone temple bridge trapezoid
      const near = project(0, 0);
      const far = project(0, 1);

      const roadGrad = ctx.createLinearGradient(0, far.y, 0, height);
      roadGrad.addColorStop(0, "#3D2B4E");
      roadGrad.addColorStop(0.32, "#39304E");
      roadGrad.addColorStop(0.7, "#2B253B");
      roadGrad.addColorStop(1, "#1D1929");

      ctx.fillStyle = roadGrad;
      ctx.beginPath();
      ctx.moveTo(far.x - far.roadHalfWidth, far.y);
      ctx.lineTo(far.x + far.roadHalfWidth, far.y);
      ctx.lineTo(near.x + near.roadHalfWidth * 1.15, height);
      ctx.lineTo(near.x - near.roadHalfWidth * 1.15, height);
      ctx.closePath();
      ctx.fill();

      // Subtle warm golden center runner glow reflection on stone road
      const centerReflect = ctx.createLinearGradient(0, far.y, 0, height);
      centerReflect.addColorStop(0, "rgba(251, 191, 36, 0.16)");
      centerReflect.addColorStop(0.5, "rgba(244, 63, 94, 0.06)");
      centerReflect.addColorStop(1, "rgba(244, 63, 94, 0)");
      ctx.fillStyle = centerReflect;
      ctx.beginPath();
      ctx.moveTo(far.x - far.roadHalfWidth * 0.42, far.y);
      ctx.lineTo(far.x + far.roadHalfWidth * 0.42, far.y);
      ctx.lineTo(near.x + near.roadHalfWidth * 0.45, height);
      ctx.lineTo(near.x - near.roadHalfWidth * 0.45, height);
      ctx.closePath();
      ctx.fill();

      // Scrolling recessed stone blocks & warm lantern light pools
      const numStripes = 16;
      for (let i = 0; i < numStripes; i++) {
        const z = ((i / numStripes) - (roadOffset % (1 / numStripes)) + 1) % 1;
        const p = project(0, z);
        const alpha = 0.05 + (1 - z) * 0.14;
        ctx.strokeStyle = `rgba(255, 241, 242, ${alpha})`;
        ctx.lineWidth = Math.max(1, 2.2 * p.scale);
        ctx.beginPath();
        ctx.moveTo(p.x - p.roadHalfWidth, p.y);
        ctx.lineTo(p.x + p.roadHalfWidth, p.y);
        ctx.stroke();
      }

      // Crimson bridge curbs + gold trim lines
      ctx.strokeStyle = "#E11D48";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(far.x - far.roadHalfWidth, far.y);
      ctx.lineTo(near.x - near.roadHalfWidth * 1.15, height);
      ctx.moveTo(far.x + far.roadHalfWidth, far.y);
      ctx.lineTo(near.x + near.roadHalfWidth * 1.15, height);
      ctx.stroke();

      ctx.strokeStyle = "rgba(253, 224, 71, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(far.x - far.roadHalfWidth + 3, far.y);
      ctx.lineTo(near.x - near.roadHalfWidth * 1.15 + 6, height);
      ctx.moveTo(far.x + far.roadHalfWidth - 3, far.y);
      ctx.lineTo(near.x + near.roadHalfWidth * 1.15 - 6, height);
      ctx.stroke();

      // Lane divider glowing dashed lines
      for (const divider of [-0.5, 0.5]) {
        const pFar = project(divider, 1);
        const pNear = project(divider, -0.05);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.34)";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([14, 14]);
        ctx.beginPath();
        ctx.moveTo(pFar.x, pFar.y);
        ctx.lineTo(pNear.x, pNear.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 7. Authentic Curved-Roof Kyoto Torii Gates + Glowing Paper Lanterns
      const numPillars = 6;
      for (let i = numPillars - 1; i >= 0; i--) {
        const z = ((i / numPillars) - (roadOffset % (1 / numPillars)) + 1) % 1;
        const p = project(0, z);
        const pillarH = 152 * p.scale;
        const pillarW = Math.max(4, 16 * p.scale);
        const leftX = p.x - p.roadHalfWidth - pillarW * 1.15;
        const rightX = p.x + p.roadHalfWidth + pillarW * 0.15;
        const topY = p.y - pillarH;

        // Stone base pedestals (Kamebara)
        ctx.fillStyle = "#1F2937";
        const baseH = Math.max(3, 14 * p.scale);
        ctx.fillRect(leftX - pillarW * 0.25, p.y - baseH, pillarW * 1.5, baseH);
        ctx.fillRect(rightX - pillarW * 0.25, p.y - baseH, pillarW * 1.5, baseH);

        // Vermilion pillars with highlight stripe
        const pGrad = ctx.createLinearGradient(leftX, 0, leftX + pillarW, 0);
        pGrad.addColorStop(0, "#881337");
        pGrad.addColorStop(0.45, "#E11D48");
        pGrad.addColorStop(1, "#9F1239");
        ctx.fillStyle = pGrad;
        ctx.fillRect(leftX, topY, pillarW, pillarH - baseH);

        const pGradR = ctx.createLinearGradient(rightX, 0, rightX + pillarW, 0);
        pGradR.addColorStop(0, "#881337");
        pGradR.addColorStop(0.45, "#E11D48");
        pGradR.addColorStop(1, "#9F1239");
        ctx.fillStyle = pGradR;
        ctx.fillRect(rightX, topY, pillarW, pillarH - baseH);

        // Secondary horizontal tie-beam (Nuki)
        const nukiY = topY + pillarH * 0.16;
        ctx.fillStyle = "#BE123C";
        ctx.fillRect(leftX - pillarW * 0.5, nukiY, rightX - leftX + pillarW * 2.0, Math.max(2.5, 8 * p.scale));

        // Curved Top Kasagi Roof Beam
        const spanLeft = leftX - pillarW * 1.4;
        const spanRight = rightX + pillarW * 2.4;
        const beamH = Math.max(3.5, 11 * p.scale);
        const curveLift = 10 * p.scale;

        ctx.fillStyle = "#C81E45";
        ctx.beginPath();
        ctx.moveTo(spanLeft, topY - curveLift);
        ctx.quadraticCurveTo(p.x, topY + 6 * p.scale, spanRight, topY - curveLift);
        ctx.lineTo(spanRight - 4 * p.scale, topY - curveLift + beamH);
        ctx.quadraticCurveTo(p.x, topY + 6 * p.scale + beamH, spanLeft + 4 * p.scale, topY - curveLift + beamH);
        ctx.closePath();
        ctx.fill();

        // Dark charcoal cap on Kasagi
        ctx.fillStyle = "#0F172A";
        ctx.beginPath();
        ctx.moveTo(spanLeft - 3 * p.scale, topY - curveLift - 4 * p.scale);
        ctx.quadraticCurveTo(p.x, topY + 2 * p.scale, spanRight + 3 * p.scale, topY - curveLift - 4 * p.scale);
        ctx.lineTo(spanRight, topY - curveLift + 1 * p.scale);
        ctx.quadraticCurveTo(p.x, topY + 6 * p.scale, spanLeft, topY - curveLift + 1 * p.scale);
        ctx.closePath();
        ctx.fill();

        // Center gold shrine plaque (Gakuzuka)
        const plaqueW = Math.max(4, 14 * p.scale);
        const plaqueH = Math.max(5, 18 * p.scale);
        ctx.fillStyle = "#111827";
        ctx.fillRect(p.x - plaqueW / 2, topY + 3 * p.scale, plaqueW, plaqueH);
        ctx.strokeStyle = "#FBBF24";
        ctx.lineWidth = Math.max(1, 1.5 * p.scale);
        ctx.strokeRect(p.x - plaqueW / 2, topY + 3 * p.scale, plaqueW, plaqueH);

        // Warm hanging Chochin paper lanterns + road light pools
        const lanternR = Math.max(3, 9.5 * p.scale);
        for (const lx of [leftX + pillarW * 1.45, rightX - pillarW * 0.45]) {
          const ly = nukiY + pillarH * 0.14;
          const halo = ctx.createRadialGradient(lx, ly, 1, lx, ly, lanternR * 3.2);
          halo.addColorStop(0, "rgba(254, 240, 138, 0.7)");
          halo.addColorStop(0.45, "rgba(251, 146, 60, 0.25)");
          halo.addColorStop(1, "rgba(251, 146, 60, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(lx, ly, lanternR * 3.2, 0, Math.PI * 2);
          ctx.fill();

          // Lantern body
          ctx.fillStyle = "#FEF08A";
          ctx.beginPath();
          ctx.ellipse(lx, ly, lanternR * 0.82, lanternR * 1.05, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#991B1B";
          ctx.fillRect(lx - lanternR * 0.55, ly - lanternR * 1.15, lanternR * 1.1, Math.max(1.5, 2.5 * p.scale));
          ctx.fillRect(lx - lanternR * 0.55, ly + lanternR * 0.9, lanternR * 1.1, Math.max(1.5, 2.5 * p.scale));
        }
      }
    };

    const drawCoin = (c: CoinEntity) => {
      if (c.collected || c.z < -0.05 || c.z > 1) return;
      const p = project(c.lane, c.z);
      const r = Math.max(5, 19 * p.scale);
      const bob = Math.sin(runCycle * 6.5 + c.id) * 6 * p.scale;
      const spin = Math.max(0.28, Math.abs(Math.cos(runCycle * 5 + c.id * 0.7)));
      const cy = p.y - 28 * p.scale + bob;

      // Ground shadow
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r * 0.9, r * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Soft golden aura
      const aura = ctx.createRadialGradient(p.x, cy, 2, p.x, cy, r * 1.9);
      aura.addColorStop(0, "rgba(253, 224, 71, 0.45)");
      aura.addColorStop(1, "rgba(253, 224, 71, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(p.x, cy, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // 3D spinning metallic Koban coin
      const coinGrad = ctx.createLinearGradient(p.x - r, cy - r, p.x + r, cy + r);
      coinGrad.addColorStop(0, "#FEF08A");
      coinGrad.addColorStop(0.5, "#F59E0B");
      coinGrad.addColorStop(1, "#B45309");

      ctx.fillStyle = coinGrad;
      ctx.beginPath();
      ctx.ellipse(p.x, cy, r * spin, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#FFFBEB";
      ctx.lineWidth = Math.max(1.2, 2.4 * p.scale);
      ctx.stroke();

      // Inner square hole
      ctx.fillStyle = "#78350F";
      const holeW = r * 0.4 * spin;
      const holeH = r * 0.4;
      ctx.fillRect(p.x - holeW / 2, cy - holeH / 2, holeW, holeH);
    };

    const drawObstacle = (obs: ObstacleEntity) => {
      if (obs.z < -0.05 || obs.z > 1) return;
      const p = project(obs.lane, obs.z);
      const w = p.laneWidth * 0.86;

      if (obs.kind === "jump") {
        // Low Kyoto shrine wooden barrier with Shimenawa rope -> Jump over!
        const h = 44 * p.scale;
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 2 * p.scale, w * 0.55, 7 * p.scale, 0, 0, Math.PI * 2);
        ctx.fill();

        const woodGrad = ctx.createLinearGradient(0, p.y - h, 0, p.y);
        woodGrad.addColorStop(0, "#B45309");
        woodGrad.addColorStop(0.5, "#78350F");
        woodGrad.addColorStop(1, "#451A03");

        ctx.fillStyle = woodGrad;
        ctx.beginPath();
        ctx.roundRect(p.x - w / 2, p.y - h, w, h, 6 * p.scale);
        ctx.fill();

        // Bright amber hazard top bar
        ctx.fillStyle = "#FBBF24";
        ctx.fillRect(p.x - w / 2, p.y - h, w, Math.max(3, 8 * p.scale));

        // White Shimenawa zigzag charms
        ctx.fillStyle = "#FFFBEB";
        for (const offset of [-0.28, 0, 0.28]) {
          const cx = p.x + w * offset;
          ctx.beginPath();
          ctx.moveTo(cx, p.y - h + 7 * p.scale);
          ctx.lineTo(cx - 5 * p.scale, p.y - h + 16 * p.scale);
          ctx.lineTo(cx + 5 * p.scale, p.y - h + 16 * p.scale);
          ctx.closePath();
          ctx.fill();
        }

        if (p.scale > 0.34) {
          ctx.fillStyle = "#FEF08A";
          ctx.font = `900 ${Math.max(10, Math.round(13.5 * p.scale))}px system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("▲ NHẢY", p.x, p.y - h * 0.28);
        }
      } else {
        // High crimson Torii beam with swaying Noren curtain -> Slide under!
        const postH = 112 * p.scale;
        const beamH = 46 * p.scale;
        const postW = Math.max(4, 11 * p.scale);
        const sway = Math.sin(runCycle * 5 + obs.id) * 4 * p.scale;

        ctx.fillStyle = "#881337";
        ctx.fillRect(p.x - w / 2, p.y - postH, postW, postH);
        ctx.fillRect(p.x + w / 2 - postW, p.y - postH, postW, postH);

        // Noren banner gradient
        const beamGrad = ctx.createLinearGradient(0, p.y - postH, 0, p.y - postH + beamH);
        beamGrad.addColorStop(0, "#E11D48");
        beamGrad.addColorStop(1, "#881337");
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(p.x - w / 2 - 4 * p.scale, p.y - postH);
        ctx.lineTo(p.x + w / 2 + 4 * p.scale, p.y - postH);
        ctx.lineTo(p.x + w / 2 + 4 * p.scale + sway, p.y - postH + beamH);
        ctx.lineTo(p.x - w / 2 - 4 * p.scale + sway, p.y - postH + beamH);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "#FDE68A";
        ctx.lineWidth = Math.max(1.2, 2.2 * p.scale);
        ctx.stroke();

        // Top dark wooden eaves
        ctx.fillStyle = "#0F172A";
        ctx.fillRect(p.x - w / 2 - 7 * p.scale, p.y - postH - 5 * p.scale, w + 14 * p.scale, Math.max(3, 6 * p.scale));

        if (p.scale > 0.34) {
          ctx.fillStyle = "#FFF1F2";
          ctx.font = `900 ${Math.max(10, Math.round(13.5 * p.scale))}px system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.fillText("▼ TRƯỢT", p.x + sway * 0.5, p.y - postH + beamH * 0.62);
        }
      }
    };

    const drawVocabGate = (gate: VocabGateWave) => {
      if (gate.z < -0.08 || gate.z > 1) return;

      for (const lane of LANES) {
        const p = project(lane, gate.z);
        const cardW = p.laneWidth * 0.92;
        const cardH = Math.max(28, 102 * p.scale);
        const cardX = p.x - cardW / 2;
        const cardY = p.y - cardH - 14 * p.scale;
        const opt = gate.options[lane];
        const isSelectedLane = Math.round(visualLane) === lane && gate.z < 0.72;

        ctx.save();

        // Soft glowing shrine spirit aura behind selected gate
        if (isSelectedLane) {
          const glow = ctx.createRadialGradient(p.x, cardY + cardH * 0.5, 4, p.x, cardY + cardH * 0.5, cardW * 0.78);
          glow.addColorStop(0, "rgba(251, 191, 36, 0.42)");
          glow.addColorStop(1, "rgba(251, 191, 36, 0)");
          ctx.fillStyle = glow;
          ctx.fillRect(cardX - cardW * 0.25, cardY - cardH * 0.25, cardW * 1.5, cardH * 1.5);
        }

        // Gate pillars to stone ground
        ctx.fillStyle = isSelectedLane ? "#F59E0B" : "#BE123C";
        const legW = Math.max(2.5, 7 * p.scale);
        ctx.fillRect(cardX + 5 * p.scale, cardY + cardH, legW, 14 * p.scale);
        ctx.fillRect(cardX + cardW - legW - 5 * p.scale, cardY + cardH, legW, 14 * p.scale);

        // Lacquer card body with vertical gradient
        const bodyGrad = ctx.createLinearGradient(0, cardY, 0, cardY + cardH);
        if (isSelectedLane) {
          bodyGrad.addColorStop(0, "rgba(49, 46, 129, 0.97)");
          bodyGrad.addColorStop(1, "rgba(17, 24, 39, 0.98)");
        } else {
          bodyGrad.addColorStop(0, "rgba(30, 27, 46, 0.94)");
          bodyGrad.addColorStop(1, "rgba(15, 13, 26, 0.95)");
        }

        ctx.fillStyle = bodyGrad;
        ctx.strokeStyle = isSelectedLane ? "#FBBF24" : "#F43F5E";
        ctx.lineWidth = Math.max(1.5, (isSelectedLane ? 3.8 : 2.2) * p.scale);
        ctx.beginPath();
        ctx.roundRect(cardX, cardY, cardW, cardH, 10 * p.scale);
        ctx.fill();
        ctx.stroke();

        // Decorative mini Torii curved roof cap on top of each vocab gate
        const roofOverhang = 8 * p.scale;
        ctx.fillStyle = isSelectedLane ? "#F59E0B" : "#C81E45";
        ctx.beginPath();
        ctx.moveTo(cardX - roofOverhang, cardY - 4 * p.scale);
        ctx.quadraticCurveTo(p.x, cardY + 3 * p.scale, cardX + cardW + roofOverhang, cardY - 4 * p.scale);
        ctx.lineTo(cardX + cardW + roofOverhang - 3 * p.scale, cardY + 4 * p.scale);
        ctx.quadraticCurveTo(p.x, cardY + 8 * p.scale, cardX - roofOverhang + 3 * p.scale, cardY + 4 * p.scale);
        ctx.closePath();
        ctx.fill();

        // Clean lane badge inside 3D gate (full answer text is pinned stably at the top HUD)
        if (p.scale > 0.19) {
          const badgeLabel = lane === -1 ? "1 · TRÁI" : lane === 0 ? "2 · GIỮA" : "3 · PHẢI";
          const mainFontSize = Math.max(10, Math.min(20, Math.round(18 * p.scale)));
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.shadowColor = "rgba(0,0,0,0.75)";
          ctx.shadowBlur = 4;
          ctx.fillStyle = isSelectedLane ? "#FEF08A" : "#F8FAFC";
          ctx.font = `900 ${mainFontSize}px system-ui, sans-serif`;
          ctx.fillText(badgeLabel, p.x, cardY + cardH * 0.54, cardW - 10 * p.scale);
        }
        ctx.restore();
      }
    };

    const drawRunner = () => {
      const p = project(visualLane, 0.05);
      const jumpProgress = jumpTimer > 0 ? 1 - jumpTimer / JUMP_DURATION : 0;
      const jumpArc = jumpTimer > 0 ? Math.sin(jumpProgress * Math.PI) * 90 : 0;
      const isSliding = slideTimer > 0;
      const tilt = (targetLane - visualLane) * 0.24;

      // Ground shadow
      const shadowScale = Math.max(0.4, 1 - jumpArc / 135);
      ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 5, 27 * shadowScale, 9 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle glowing ring under feet while jumping or high combo
      if (jumpTimer > 0 || combo >= 3) {
        ctx.strokeStyle = combo >= 3 ? "rgba(251, 191, 36, 0.65)" : "rgba(56, 189, 248, 0.55)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 5, 32 * shadowScale, 11 * shadowScale, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Blink if invulnerable
      if (invulnTimer > 0 && Math.floor(invulnTimer * 18) % 2 === 0) {
        return;
      }

      ctx.save();
      ctx.translate(p.x, p.y - jumpArc);
      ctx.rotate(tilt);

      const stride = Math.sin(runCycle * 15);
      const bob = isSliding ? 0 : Math.abs(Math.cos(runCycle * 15)) * 4;
      const bodyHeight = isSliding ? 26 : 58;
      const bodyY = (isSliding ? -22 : -50) - bob;

      // Flowing dual-tail crimson scarf fluttering behind!
      ctx.strokeStyle = "#F43F5E";
      ctx.lineWidth = 6.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, bodyY - 6);
      ctx.bezierCurveTo(
        -16 + Math.sin(runCycle * 16) * 8,
        bodyY + 6,
        -26 + Math.cos(runCycle * 14) * 10,
        bodyY + 14,
        -34 + Math.sin(runCycle * 18) * 12,
        bodyY + 24
      );
      ctx.stroke();

      ctx.strokeStyle = "#FDA4AF";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(2, bodyY - 4);
      ctx.quadraticCurveTo(
        -14 + Math.cos(runCycle * 15) * 6,
        bodyY + 10,
        -24 + Math.sin(runCycle * 16) * 9,
        bodyY + 20
      );
      ctx.stroke();

      // Animated Legs + Tabi boots
      if (!isSliding) {
        ctx.strokeStyle = "#0F172A";
        ctx.lineWidth = 9.5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-7, -20 - bob);
        ctx.lineTo(-10, -2 + stride * 11);
        ctx.moveTo(7, -20 - bob);
        ctx.lineTo(10, -2 - stride * 11);
        ctx.stroke();

        // White ankle wraps
        ctx.strokeStyle = "#F8FAFC";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-10, -6 + stride * 11);
        ctx.lineTo(-10, -1 + stride * 11);
        ctx.moveTo(10, -6 - stride * 11);
        ctx.lineTo(10, -1 - stride * 11);
        ctx.stroke();
      } else {
        // Low sliding pose + dust sparks
        ctx.strokeStyle = "#0F172A";
        ctx.lineWidth = 9.5;
        ctx.beginPath();
        ctx.moveTo(-12, -8);
        ctx.lineTo(22, -5);
        ctx.stroke();
      }

      // Pumping arms
      if (!isSliding) {
        ctx.strokeStyle = "#E11D48";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(-15, bodyY + 8);
        ctx.lineTo(-22, bodyY + 22 - stride * 7);
        ctx.moveTo(15, bodyY + 8);
        ctx.lineTo(22, bodyY + 22 + stride * 7);
        ctx.stroke();
      }

      // Runner Kyoto Haori Tunic with gradient
      const tunicGrad = ctx.createLinearGradient(-16, bodyY, 16, bodyY + bodyHeight * 0.6);
      tunicGrad.addColorStop(0, "#E11D48");
      tunicGrad.addColorStop(1, "#9F1239");
      ctx.fillStyle = tunicGrad;
      ctx.beginPath();
      ctx.roundRect(-17, bodyY, 34, bodyHeight * 0.58, 9);
      ctx.fill();

      // White haori trim V-collar & back crest
      ctx.fillStyle = "#F8FAFC";
      ctx.fillRect(-17, bodyY + bodyHeight * 0.44, 34, 3);
      ctx.fillStyle = "#FBBF24";
      ctx.fillRect(-17, bodyY + bodyHeight * 0.34, 34, 6.5);

      // Golden circle crest on back
      ctx.strokeStyle = "rgba(254, 240, 138, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, bodyY + bodyHeight * 0.19, 5.5, 0, Math.PI * 2);
      ctx.stroke();

      // Head + stylized spiky hair
      const headY = bodyY - 14;
      ctx.fillStyle = "#0F172A";
      ctx.beginPath();
      ctx.arc(0, headY, 13.5, 0, Math.PI * 2);
      ctx.fill();

      // White Hachimaki headband
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(-13.5, headY - 4.5, 27, 4.5);

      ctx.restore();

      // Dynamic Anime Speed Lines at screen edges when moving fast or on a combo!
      if (combo >= 2 || baseSpeed > 0.3) {
        const intensity = Math.min(0.45, (combo * 0.08) + (baseSpeed - 0.25) * 1.1);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 241, 242, ${intensity})`;
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const isLeft = i % 2 === 0;
          const phase = ((runCycle * 3.5 + i * 0.37) % 1);
          const xEdge = isLeft ? width * (0.02 + (i % 3) * 0.04) : width * (0.98 - (i % 3) * 0.04);
          const yStart = height * (0.15 + phase * 0.7);
          ctx.beginPath();
          ctx.moveTo(xEdge, yStart);
          ctx.lineTo(xEdge + (isLeft ? -16 : 16), yStart + 54);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Dramatic Horned Oni Shadow Spirit chasing closely when hearts === 1!
      if (hearts === 1) {
        const oniBob = Math.sin(runCycle * 13) * 5;
        const oniY = height - 8 + oniBob;
        ctx.save();

        // Dark crimson aura
        const oniAura = ctx.createRadialGradient(p.x, oniY - 20, 8, p.x, oniY - 20, 72);
        oniAura.addColorStop(0, "rgba(225, 29, 72, 0.55)");
        oniAura.addColorStop(1, "rgba(76, 5, 25, 0)");
        ctx.fillStyle = oniAura;
        ctx.beginPath();
        ctx.arc(p.x, oniY - 20, 72, 0, Math.PI * 2);
        ctx.fill();

        // Oni head dome
        ctx.fillStyle = "rgba(46, 5, 20, 0.9)";
        ctx.beginPath();
        ctx.arc(p.x, oniY, 42, Math.PI, 0);
        ctx.fill();

        // Oni curved horns
        ctx.fillStyle = "#FDE68A";
        ctx.beginPath();
        ctx.moveTo(p.x - 24, oniY - 28);
        ctx.lineTo(p.x - 36, oniY - 56);
        ctx.lineTo(p.x - 14, oniY - 36);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(p.x + 24, oniY - 28);
        ctx.lineTo(p.x + 36, oniY - 56);
        ctx.lineTo(p.x + 14, oniY - 36);
        ctx.closePath();
        ctx.fill();

        // Fierce glowing eyes
        ctx.fillStyle = "#FB7185";
        ctx.shadowColor = "#F43F5E";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.ellipse(p.x - 14, oniY - 22, 6, 3.5, 0.25, 0, Math.PI * 2);
        ctx.ellipse(p.x + 14, oniY - 22, 6, 3.5, -0.25, 0, Math.PI * 2);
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
      resizeObserver?.disconnect();
      window.removeEventListener("resize", syncCanvasSize);
      window.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("temple-run-control", onControlEvent);
    };
  }, [words, quizMode, onStatsChange, onPromptChange, onLaneChange, onGameOver]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block touch-none select-none"
    />
  );
}

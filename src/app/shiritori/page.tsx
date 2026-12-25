"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import AddToNotebookModal from "@/components/AddToNotebookModal";
import JapaneseVirtualKeyboard from "@/components/JapaneseVirtualKeyboard";
import {
  BookmarkIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LinkChainIcon,
  RefreshIcon,
  VolumeIcon,
} from "@/components/NavIcons";
import { convertRomajiLive, finalizeRomaji } from "@/lib/japaneseRomaji";
import {
  endsWithN,
  extractPureKana,
  getNextKanaInfo,
  matchesRequiredKana,
  pickStarterWord,
  ShiritoriChainItem,
  ShiritoriHintItem,
  ShiritoriLevel,
  ShiritoriWordEntry,
} from "@/lib/shiritori";

import arenaBgImg from "@/assets/images/shiritori_arena_bg_1797672380040.jpg";
import aiKitsuneImg from "@/assets/images/shiritori_ai_kitsune_1797672380713.jpg";
import playerAvatarImg from "@/assets/images/shiritori_player_avatar_1797672383399.jpg";

type GamePhase = "TITLE_MENU" | "PLAYING" | "GAME_OVER";
type MatchMode = "endless" | "target15";
type TimerOption = 0 | 30 | 20 | 12;
type GameEndOutcome = "victory" | "defeat" | "ended";
type MobileSheet = "none" | "hints" | "chain" | "rules";

interface ShiritoriRecentMatch {
  id: string;
  date: string;
  level: ShiritoriLevel;
  mode: MatchMode;
  outcome: GameEndOutcome;
  turns: number;
  score: number;
  wordCount: number;
}

interface ShiritoriStats {
  bestStreak: number;
  bestScore: number;
  totalGames: number;
  totalWordsPlayed: number;
  recentMatches: ShiritoriRecentMatch[];
}

const STORAGE_KEY = "learnd-shiritori-stats-v1";
const TARGET_TURNS = 15;
const MAX_HINTS = 3;

const DEFAULT_STATS: ShiritoriStats = {
  bestStreak: 0,
  bestScore: 0,
  totalGames: 0,
  totalWordsPlayed: 0,
  recentMatches: [],
};

const LEVEL_OPTIONS: Array<{ value: ShiritoriLevel; short: string; label: string; desc: string }> = [
  { value: "N5", short: "N5", label: "N5 · Dễ", desc: "Từ cơ bản" },
  { value: "N4", short: "N4", label: "N4 · Vừa", desc: "Đời sống" },
  { value: "N3", short: "N3", label: "N3 · Khó", desc: "Từ ghép Kanji" },
  { value: "N2", short: "N2", label: "N2 · Cao thủ", desc: "Học thuật" },
];

const TIMER_OPTIONS: Array<{ value: TimerOption; label: string }> = [
  { value: 0, label: "Tự do" },
  { value: 30, label: "30s" },
  { value: 20, label: "20s" },
  { value: 12, label: "12s" },
];

function loadStats(): ShiritoriStats {
  if (typeof window === "undefined") return DEFAULT_STATS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATS;
    const parsed = JSON.parse(raw) as Partial<ShiritoriStats>;
    return {
      bestStreak: typeof parsed.bestStreak === "number" ? parsed.bestStreak : 0,
      bestScore: typeof parsed.bestScore === "number" ? parsed.bestScore : 0,
      totalGames: typeof parsed.totalGames === "number" ? parsed.totalGames : 0,
      totalWordsPlayed: typeof parsed.totalWordsPlayed === "number" ? parsed.totalWordsPlayed : 0,
      recentMatches: Array.isArray(parsed.recentMatches) ? parsed.recentMatches.slice(0, 8) : [],
    };
  } catch {
    return DEFAULT_STATS;
  }
}

function saveStats(stats: ShiritoriStats) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

/** Synthesize crisp wooden Karuta & chime Web Audio API sound effects */
function playSfx(type: "valid" | "ai" | "invalid" | "tick" | "victory" | "defeat", muted: boolean) {
  if (muted || typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const tone = (
      freq: number,
      startOffset: number,
      duration: number,
      oscType: OscillatorType = "sine",
      gainPeak = 0.08
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = oscType;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (type === "valid") {
      tone(587.33, 0, 0.11, "triangle", 0.09);
      tone(880, 0.07, 0.16, "triangle", 0.08);
    } else if (type === "ai") {
      tone(440, 0, 0.09, "sine", 0.06);
      tone(523.25, 0.06, 0.12, "sine", 0.06);
    } else if (type === "invalid") {
      tone(220, 0, 0.14, "sawtooth", 0.05);
      tone(185, 0.1, 0.16, "sawtooth", 0.05);
    } else if (type === "tick") {
      tone(740, 0, 0.05, "sine", 0.04);
    } else if (type === "victory") {
      tone(523.25, 0, 0.14, "triangle", 0.09);
      tone(659.25, 0.1, 0.14, "triangle", 0.09);
      tone(783.99, 0.2, 0.16, "triangle", 0.09);
      tone(1046.5, 0.32, 0.28, "triangle", 0.1);
    } else if (type === "defeat") {
      tone(392, 0, 0.16, "triangle", 0.08);
      tone(349.23, 0.14, 0.16, "triangle", 0.08);
      tone(293.66, 0.28, 0.28, "triangle", 0.08);
    }

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Ignore audio context restriction
  }
}

/** Render hiragana with first & last kana visually emphasized for Shiritori linking */
function HighlightedHiragana({
  hiragana,
  highlightFirst = false,
  highlightLast = false,
  className = "",
}: {
  hiragana: string;
  highlightFirst?: boolean;
  highlightLast?: boolean;
  className?: string;
}) {
  const chars = Array.from(hiragana);
  if (chars.length === 0) return null;

  let lastIdx = chars.length - 1;
  while (lastIdx > 0 && chars[lastIdx] === "ー") {
    lastIdx--;
  }

  return (
    <span className={`font-medium tracking-wide ${className}`}>
      {chars.map((ch, idx) => {
        const isFirst = highlightFirst && idx === 0;
        const isLast = highlightLast && idx === lastIdx;
        if (isLast) {
          return (
            <span
              key={idx}
              className="text-[#C81E45] font-extrabold underline decoration-[#F59E0B] decoration-2 underline-offset-4"
            >
              {ch}
            </span>
          );
        }
        if (isFirst) {
          return (
            <span key={idx} className="text-[#1F2937] font-extrabold">
              {ch}
            </span>
          );
        }
        return <span key={idx}>{ch}</span>;
      })}
    </span>
  );
}

/** Circular SVG Timer Gauge for Desktop Dojo HUD */
function TimerGauge({ timeLeft, total }: { timeLeft: number; total: number }) {
  const pct = total > 0 ? Math.max(0, Math.min(1, timeLeft / total)) : 1;
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct);
  const urgent = total > 0 && timeLeft <= 5;

  return (
    <div className="relative w-16 h-16 flex items-center justify-center shrink-0">
      <svg viewBox="0 0 64 64" className="w-16 h-16 -rotate-90">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="5"
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={urgent ? "#EF4444" : "#F59E0B"}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-300"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`font-mono text-base font-extrabold tabular-nums leading-none ${
            urgent ? "text-red-400" : "text-[#FFFBF2]"
          }`}
        >
          {total > 0 ? `${timeLeft}s` : "∞"}
        </span>
      </div>
    </div>
  );
}

export default function ShiritoriGamePage() {
  // Game Phase & Setup State
  const [phase, setPhase] = useState<GamePhase>("TITLE_MENU");
  const [level, setLevel] = useState<ShiritoriLevel>("N5");
  const [timerSeconds, setTimerSeconds] = useState<TimerOption>(30);
  const [matchMode, setMatchMode] = useState<MatchMode>("endless");
  const [autoRomaji, setAutoRomaji] = useState(true);
  const [muted, setMuted] = useState(false);

  // Active Match State
  const [chain, setChain] = useState<ShiritoriChainItem[]>([]);
  const [score, setScore] = useState(0);
  const [playerTurns, setPlayerTurns] = useState(0);
  const [inputValue, setInputValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(30);
  const [activeSheet, setActiveSheet] = useState<MobileSheet>("none");
  const [showVirtualKeyboard, setShowVirtualKeyboard] = useState(false);

  // Hint State
  const [hintsRemaining, setHintsRemaining] = useState(MAX_HINTS);
  const [loadingHints, setLoadingHints] = useState(false);
  const [activeHints, setActiveHints] = useState<ShiritoriHintItem[]>([]);
  const [revealedHintIndexes, setRevealedHintIndexes] = useState<Record<number, boolean>>({});
  const [hintError, setHintError] = useState<string | null>(null);

  // Game Over State
  const [endOutcome, setEndOutcome] = useState<GameEndOutcome>("ended");
  const [endReason, setEndReason] = useState("");
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<"all" | "ai" | "player">("all");
  const [stuckKanaLabel, setStuckKanaLabel] = useState<string>("");
  const [lossSuggestions, setLossSuggestions] = useState<ShiritoriHintItem[]>([]);
  const [loadingLossSuggestions, setLoadingLossSuggestions] = useState(false);

  // TTS, Notebook Modal & Image Fallbacks
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [selectedWordForNotebook, setSelectedWordForNotebook] = useState<ShiritoriWordEntry | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [bgFailed, setBgFailed] = useState(false);
  const [aiImgFailed, setAiImgFailed] = useState(false);
  const [playerImgFailed, setPlayerImgFailed] = useState(false);

  // Persistent Stats
  const [stats, setStats] = useState<ShiritoriStats>(DEFAULT_STATS);

  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const arenaContainerRef = useRef<HTMLDivElement | null>(null);
  const chainEndRef = useRef<HTMLDivElement | null>(null);
  const ribbonEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const matchSavedRef = useRef(false);
  const startingGameRef = useRef(false);

  useEffect(() => {
    setStats(loadStats());
  }, []);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Track native browser fullscreen state
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onFsChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleBrowserFullscreen = useCallback(async () => {
    if (typeof document === "undefined") return;
    try {
      if (!document.fullscreenElement) {
        await arenaContainerRef.current?.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if fullscreen API is blocked by browser/iframe policy
    }
  }, []);

  // Lock background body scroll on both mobile & desktop during active full-screen play
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (phase === "PLAYING") {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, [phase]);

  const latestWord = chain.length > 0 ? chain[chain.length - 1] : null;

  const requiredKanaInfo = useMemo(() => {
    if (!latestWord) return null;
    return getNextKanaInfo(latestWord.hiragana);
  }, [latestWord]);

  const usedReadings = useMemo(() => {
    const set = new Set<string>();
    for (const item of chain) {
      const clean = extractPureKana(item.hiragana);
      if (clean) set.add(clean);
    }
    return set;
  }, [chain]);

  const liveKanaPreview = useMemo(() => {
    if (!inputValue.trim()) return "";
    if (!autoRomaji) return inputValue.trim();
    return finalizeRomaji(inputValue.trim());
  }, [inputValue, autoRomaji]);

  const liveInputStatus = useMemo(() => {
    if (!inputValue.trim() || !requiredKanaInfo) return null;
    const candidate = autoRomaji ? finalizeRomaji(inputValue.trim()) : inputValue.trim();
    const pureKana = extractPureKana(candidate);
    const hasKanji = /[\u4e00-\u9faf\u3400-\u4dbf]/.test(candidate);

    if (hasKanji) {
      return { kind: "neutral" as const, text: "Hỗ trợ Kanji · AI sẽ tự kiểm tra cách đọc" };
    }
    if (!pureKana) {
      return { kind: "neutral" as const, text: "Tiếp tục gõ tiếng Nhật hoặc Romaji..." };
    }
    if (usedReadings.has(pureKana)) {
      return { kind: "warn" as const, text: `Từ 「${pureKana}」 đã dùng trong ván này` };
    }
    if (endsWithN(pureKana)) {
      return { kind: "danger" as const, text: "Cảnh báo: kết thúc bằng 「ん」 sẽ thua ngay!" };
    }
    if (!matchesRequiredKana(pureKana, requiredKanaInfo)) {
      const first = Array.from(pureKana)[0];
      if (pureKana.length >= 1 && !requiredKanaInfo.alternatives.some((alt) => alt.startsWith(first))) {
        return { kind: "warn" as const, text: `Phải bắt đầu bằng 「${requiredKanaInfo.displayLabel}」` };
      }
    }
    if (pureKana.length >= 2 && matchesRequiredKana(pureKana, requiredKanaInfo)) {
      return { kind: "ok" as const, text: `Khớp âm 「${requiredKanaInfo.primary}」 · Nhấn Gửi` };
    }
    return null;
  }, [inputValue, autoRomaji, requiredKanaInfo, usedReadings]);

  // Auto-scroll desktop chain & mobile horizontal ribbon to latest tile
  useEffect(() => {
    if (phase === "PLAYING" && chain.length > 0) {
      chainEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      ribbonEndRef.current?.scrollIntoView({ behavior: "smooth", inline: "end", block: "nearest" });
    }
  }, [chain.length, phase]);

  const fetchLossSuggestions = useCallback(
    async (prevHiragana: string, usedList: string[], reuseHints?: ShiritoriHintItem[]) => {
      const nextInfo = getNextKanaInfo(prevHiragana);
      if (nextInfo.endedWithN) return;

      setStuckKanaLabel(nextInfo.displayLabel);

      if (reuseHints && reuseHints.length > 0) {
        setLossSuggestions(reuseHints.slice(0, 3));
        setLoadingLossSuggestions(false);
        return;
      }

      setLoadingLossSuggestions(true);
      setLossSuggestions([]);
      try {
        const res = await fetch("/api/shiritori/turn", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Silent-Loading": "1",
          },
          body: JSON.stringify({
            action: "hint",
            prevHiragana,
            usedReadings: usedList,
            level,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success && Array.isArray(data.hints)) {
          setLossSuggestions((data.hints as ShiritoriHintItem[]).slice(0, 3));
        }
      } catch {
        // Silent fallback: keep Game Over summary clean
      } finally {
        setLoadingLossSuggestions(false);
      }
    },
    [level]
  );

  const finishGame = useCallback(
    (
      outcome: GameEndOutcome,
      reason: string,
      finalTurns: number,
      finalScore: number,
      totalWords: number,
      stuckContext?: { prevHiragana: string; usedList: string[]; reuseHints?: ShiritoriHintItem[] }
    ) => {
      setActiveSheet("none");
      setShowVirtualKeyboard(false);
      setEndOutcome(outcome);
      setEndReason(reason);
      setPhase("GAME_OVER");
      setReviewFilter("all");
      playSfx(outcome === "victory" ? "victory" : "defeat", muted);

      if (outcome !== "victory" && stuckContext?.prevHiragana) {
        void fetchLossSuggestions(
          stuckContext.prevHiragana,
          stuckContext.usedList,
          stuckContext.reuseHints
        );
      } else {
        setStuckKanaLabel("");
        setLossSuggestions([]);
        setLoadingLossSuggestions(false);
      }

      if (matchSavedRef.current) return;
      matchSavedRef.current = true;

      setStats((prev) => {
        const brokeRecord = finalTurns > prev.bestStreak || finalScore > prev.bestScore;
        setIsNewRecord(brokeRecord && finalTurns > 0);

        const nextStats: ShiritoriStats = {
          bestStreak: Math.max(prev.bestStreak, finalTurns),
          bestScore: Math.max(prev.bestScore, finalScore),
          totalGames: prev.totalGames + 1,
          totalWordsPlayed: prev.totalWordsPlayed + totalWords,
          recentMatches: [
            {
              id: `match-${Date.now()}`,
              date: new Date().toLocaleDateString("vi-VN"),
              level,
              mode: matchMode,
              outcome,
              turns: finalTurns,
              score: finalScore,
              wordCount: totalWords,
            },
            ...prev.recentMatches,
          ].slice(0, 8),
        };
        saveStats(nextStats);
        return nextStats;
      });
    },
    [level, matchMode, muted, fetchLossSuggestions]
  );

  // Countdown timer
  useEffect(() => {
    if (phase !== "PLAYING" || timerSeconds === 0 || submitting) return;

    const interval = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          return 0;
        }
        if (prev <= 6) {
          playSfx("tick", muted);
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [phase, timerSeconds, submitting, muted]);

  useEffect(() => {
    if (phase === "PLAYING" && timerSeconds > 0 && timeLeft === 0 && !submitting) {
      finishGame(
        "defeat",
        `Đã hết ${timerSeconds} giây cho lượt nối âm 「${requiredKanaInfo?.displayLabel || ""}」.`,
        playerTurns,
        score,
        chain.length,
        latestWord
          ? {
              prevHiragana: latestWord.hiragana,
              usedList: Array.from(usedReadings),
              reuseHints: activeHints.length > 0 ? activeHints : undefined,
            }
          : undefined
      );
    }
  }, [
    phase,
    timerSeconds,
    timeLeft,
    submitting,
    finishGame,
    requiredKanaInfo,
    playerTurns,
    score,
    chain.length,
    latestWord,
    usedReadings,
    activeHints,
  ]);

  const startNewGame = useCallback(async () => {
    if (startingGameRef.current) return;
    startingGameRef.current = true;

    let starter: ShiritoriWordEntry = pickStarterWord(level);
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 2500);
      const res = await fetch("/api/shiritori/turn", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Silent-Loading": "1" },
        body: JSON.stringify({ action: "starter", level }),
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data?.starterWord?.hiragana) {
          starter = data.starterWord as ShiritoriWordEntry;
        }
      }
    } catch {
      // Fallback to local curated starter word
    } finally {
      startingGameRef.current = false;
    }

    const starterNext = getNextKanaInfo(starter.hiragana);
    matchSavedRef.current = false;

    setChain([
      {
        ...starter,
        id: `starter-${Date.now()}`,
        speaker: "starter",
        turnNumber: 0,
        nextRequiredKana: starterNext.primary,
        timestamp: Date.now(),
      },
    ]);
    setScore(0);
    setPlayerTurns(0);
    setInputValue("");
    setFeedbackError(null);
    setNetworkError(null);
    setHintsRemaining(MAX_HINTS);
    setActiveHints([]);
    setRevealedHintIndexes({});
    setHintError(null);
    setActiveSheet("none");
    setTimeLeft(timerSeconds || 30);
    setIsNewRecord(false);
    setStuckKanaLabel("");
    setLossSuggestions([]);
    setLoadingLossSuggestions(false);
    setPhase("PLAYING");

    setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
  }, [level, timerSeconds]);

  const speakJapanese = useCallback(async (text: string, id: string) => {
    if (typeof window === "undefined") return;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    setSpeakingId(id);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Silent-Loading": "1" },
        body: JSON.stringify({ text, lang: "ja" }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          setSpeakingId((curr) => (curr === id ? null : curr));
          URL.revokeObjectURL(url);
        };
        audio.onerror = () => {
          setSpeakingId((curr) => (curr === id ? null : curr));
          URL.revokeObjectURL(url);
        };
        await audio.play();
        return;
      }
    } catch {
      // Fallback below
    }

    if ("speechSynthesis" in window) {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = "ja-JP";
      utter.rate = 0.95;
      utter.onend = () => setSpeakingId((curr) => (curr === id ? null : curr));
      utter.onerror = () => setSpeakingId((curr) => (curr === id ? null : curr));
      window.speechSynthesis.speak(utter);
    } else {
      setSpeakingId(null);
    }
  }, []);

  const handleInputChange = (raw: string) => {
    setFeedbackError(null);
    setNetworkError(null);
    if (autoRomaji) {
      setInputValue(convertRomajiLive(raw, false));
    } else {
      setInputValue(raw);
    }
  };

  const handleToggleVirtualKeyboard = () => {
    setShowVirtualKeyboard((prev) => {
      const next = !prev;
      if (next) {
        inputRef.current?.blur();
      } else {
        setTimeout(() => inputRef.current?.focus(), 60);
      }
      return next;
    });
  };

  const handleVirtualInsert = (char: string) => {
    if (submitting) return;
    setFeedbackError(null);
    setNetworkError(null);
    setInputValue((prev) => prev + char);
  };

  const handleVirtualBackspace = () => {
    if (submitting) return;
    setFeedbackError(null);
    setNetworkError(null);
    setInputValue((prev) => Array.from(prev).slice(0, -1).join(""));
  };

  const handleVirtualClear = () => {
    if (submitting) return;
    setFeedbackError(null);
    setNetworkError(null);
    setInputValue("");
  };

  const handleVirtualTransformLast = (transformer: (lastChar: string) => string) => {
    if (submitting) return;
    setFeedbackError(null);
    setNetworkError(null);
    setInputValue((prev) => {
      const chars = Array.from(prev);
      if (chars.length === 0) return prev;
      chars[chars.length - 1] = transformer(chars[chars.length - 1]);
      return chars.join("");
    });
  };

  const handleVirtualReplaceTrailingKana = (oldKana: string, replacement: string) => {
    if (submitting) return;
    setFeedbackError(null);
    setNetworkError(null);
    setInputValue((prev) => {
      if (oldKana && prev.endsWith(oldKana)) {
        return prev.slice(0, prev.length - oldKana.length) + replacement;
      }
      return prev + replacement;
    });
  };

  const handleSubmitWord = async (overrideWord?: string) => {
    if (phase !== "PLAYING" || submitting || !latestWord || !requiredKanaInfo) return;

    const raw = (overrideWord ?? inputValue).trim();
    if (!raw) {
      setFeedbackError(`Hãy nhập từ bắt đầu bằng âm 「${requiredKanaInfo.displayLabel}」.`);
      return;
    }

    const preparedWord = autoRomaji ? finalizeRomaji(raw, false) : raw;

    setSubmitting(true);
    setFeedbackError(null);
    setNetworkError(null);

    try {
      const res = await fetch("/api/shiritori/turn", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Silent-Loading": "1",
        },
        body: JSON.stringify({
          action: "turn",
          word: preparedWord,
          prevHiragana: latestWord.hiragana,
          usedReadings: Array.from(usedReadings),
          level,
          turnCount: playerTurns + 1,
        }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Không thể kết nối máy chủ AI. Vui lòng thử lại.");
      }

      if (!data.valid) {
        playSfx("invalid", muted);
        setFeedbackError(data.reason || "Từ này chưa hợp lệ theo luật Shiritori.");
        setSubmitting(false);
        return;
      }

      const playerWord = data.playerWord as ShiritoriWordEntry;
      const nextTurnNumber = playerTurns + 1;
      const gainedPoints = typeof data.playerPoints === "number" ? data.playerPoints : 15;
      const playerNextInfo = getNextKanaInfo(playerWord.hiragana);

      const playerItem: ShiritoriChainItem = {
        ...playerWord,
        id: `p-${Date.now()}`,
        speaker: "player",
        turnNumber: nextTurnNumber,
        points: data.playerLostByN ? 0 : gainedPoints,
        nextRequiredKana: playerNextInfo.primary,
        timestamp: Date.now(),
      };

      setActiveHints([]);
      setRevealedHintIndexes({});
      setHintError(null);
      setInputValue("");

      if (data.playerLostByN) {
        const nextChain = [...chain, playerItem];
        setChain(nextChain);
        setSubmitting(false);
        finishGame(
          "defeat",
          `Từ 「${playerWord.kanji}」 (${playerWord.hiragana}) kết thúc bằng 「ん」! Trong Shiritori không có từ bắt đầu bằng 「ん」.`,
          playerTurns,
          score,
          nextChain.length,
          {
            prevHiragana: latestWord.hiragana,
            usedList: [...Array.from(usedReadings), playerWord.hiragana],
          }
        );
        return;
      }

      playSfx("valid", muted);
      const updatedScore = score + gainedPoints;
      setPlayerTurns(nextTurnNumber);
      setScore(updatedScore);

      if (matchMode === "target15" && nextTurnNumber >= TARGET_TURNS) {
        const nextChain = [...chain, playerItem];
        setChain(nextChain);
        setSubmitting(false);
        finishGame(
          "victory",
          `Xuất sắc! Bạn đã hoàn thành đủ ${TARGET_TURNS} lượt nối chữ liên tiếp và thắng Kitsune AI (${level}).`,
          nextTurnNumber,
          updatedScore,
          nextChain.length
        );
        return;
      }

      if (data.aiConceded || !data.aiWord) {
        const nextChain = [...chain, playerItem];
        setChain(nextChain);
        setSubmitting(false);
        finishGame(
          "victory",
          `Kitsune AI không tìm được từ nối tiếp cho âm 「${playerNextInfo.displayLabel}」 — Bạn đã chiến thắng!`,
          nextTurnNumber,
          updatedScore + 30,
          nextChain.length
        );
        return;
      }

      const aiWord = data.aiWord as ShiritoriWordEntry;
      const aiNextInfo = getNextKanaInfo(aiWord.hiragana);
      const aiItem: ShiritoriChainItem = {
        ...aiWord,
        id: `ai-${Date.now() + 1}`,
        speaker: "ai",
        turnNumber: nextTurnNumber,
        nextRequiredKana: aiNextInfo.primary,
        timestamp: Date.now() + 1,
      };

      setChain((prev) => [...prev, playerItem]);

      await new Promise((r) => setTimeout(r, 380));

      setChain((prev) => [...prev, aiItem]);
      playSfx("ai", muted);
      if (timerSeconds > 0) {
        setTimeLeft(timerSeconds);
      }
      setSubmitting(false);
      if (!showVirtualKeyboard) {
        setTimeout(() => {
          inputRef.current?.focus();
        }, 60);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi kết nối mạng. Vui lòng thử gửi lại.";
      setNetworkError(msg);
      setSubmitting(false);
    }
  };

  const handleRequestHints = async () => {
    if (phase !== "PLAYING" || !latestWord || loadingHints || hintsRemaining <= 0) return;
    if (activeHints.length > 0) return;

    setLoadingHints(true);
    setHintError(null);

    try {
      const res = await fetch("/api/shiritori/turn", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Silent-Loading": "1",
        },
        body: JSON.stringify({
          action: "hint",
          prevHiragana: latestWord.hiragana,
          usedReadings: Array.from(usedReadings),
          level,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !Array.isArray(data.hints) || data.hints.length === 0) {
        throw new Error(data?.error || "Không thể lấy gợi ý cho âm này.");
      }

      setActiveHints(data.hints as ShiritoriHintItem[]);
      setRevealedHintIndexes({});
      setHintsRemaining((prev) => Math.max(0, prev - 1));
    } catch (err: unknown) {
      setHintError(err instanceof Error ? err.message : "Lỗi tải gợi ý.");
    } finally {
      setLoadingHints(false);
    }
  };

  const openMobileHints = () => {
    setActiveSheet("hints");
    if (activeHints.length === 0 && hintsRemaining > 0 && !loadingHints) {
      handleRequestHints();
    }
  };

  const reviewItems = useMemo(() => {
    if (reviewFilter === "ai") {
      return chain.filter((item) => item.speaker === "ai" || item.speaker === "starter");
    }
    if (reviewFilter === "player") {
      return chain.filter((item) => item.speaker === "player");
    }
    return chain;
  }, [chain, reviewFilter]);

  const showSavedToast = (word: string) => {
    setSavedToast(`Đã lưu 「${word}」 vào Sổ tay`);
    setTimeout(() => {
      setSavedToast((curr) => (curr === `Đã lưu 「${word}」 vào Sổ tay` ? null : curr));
    }, 2600);
  };

  const kitsuneLine = submitting
    ? "Kitsune đang kiểm tra & đối đáp..."
    : feedbackError
    ? "Hmm, từ đó chưa hợp lệ rồi!"
    : requiredKanaInfo
    ? `Nối tiếp bằng âm 「${requiredKanaInfo.primary}」 nào!`
    : "Sẵn sàng chưa?";

  const renderHintCards = (closeSheetOnFill = false) => (
    <div className="space-y-2.5">
      {hintError && <p className="text-xs text-red-400 font-medium">{hintError}</p>}

      {loadingHints ? (
        <div className="py-6 flex flex-col items-center justify-center gap-2 text-xs text-[#CBD5E1]">
          <span className="w-5 h-5 border-2 border-[#F59E0B]/40 border-t-[#F59E0B] rounded-full animate-spin" />
          <span>Đang tìm gợi ý cho âm 「{requiredKanaInfo?.primary}」...</span>
        </div>
      ) : activeHints.length > 0 ? (
        activeHints.map((hint, idx) => {
          const revealed = !!revealedHintIndexes[idx];
          return (
            <div
              key={`${hint.hiragana}-${idx}`}
              className="p-3 rounded-xl bg-[#FFFBF2] border border-[#D8C7A0] text-[#111827] space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#111827]">{hint.meaning}</div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5 tabular-nums">
                    Bắt đầu: <strong className="text-[#C81E45]">{hint.firstKana}</strong> · {hint.kanaLength} âm · {hint.level}
                  </div>
                </div>
                {!revealed && (
                  <button
                    type="button"
                    onClick={() => setRevealedHintIndexes((prev) => ({ ...prev, [idx]: true }))}
                    className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold bg-[#1B243B] hover:bg-[#273352] text-[#FFFBF2] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Xem từ
                  </button>
                )}
              </div>

              {revealed && (
                <div className="pt-2 border-t border-[#E5D8B8] flex items-center justify-between gap-2">
                  <div className="text-xs truncate">
                    <strong className="text-sm text-[#111827]">{hint.kanji}</strong>{" "}
                    <span className="text-[#6B7280]">({hint.hiragana})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setInputValue(hint.hiragana);
                      if (closeSheetOnFill) setActiveSheet("none");
                      setTimeout(() => inputRef.current?.focus(), 60);
                    }}
                    className="min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold bg-[#C81E45] hover:bg-[#A61738] text-white cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Điền từ
                  </button>
                </div>
              )}
            </div>
          );
        })
      ) : (
        <p className="text-xs text-[#CBD5E1] leading-relaxed">
          Bí từ bắt đầu bằng <strong className="text-[#FDE68A]">「{requiredKanaInfo?.primary}」</strong>? Mở gợi ý để xem nghĩa tiếng Việt và số âm tiết trước khi xem đáp án.
        </p>
      )}
    </div>
  );

  return (
    <div
      className={
        phase === "PLAYING"
          ? "fixed inset-0 z-40 h-[100dvh] w-full flex flex-col overflow-hidden bg-[#101626]"
          : "min-h-[calc(100dvh-112px)] md:min-h-screen bg-[#F4F2EC] text-[#111827] px-3 py-3 sm:px-6 sm:py-6 lg:px-8"
      }
    >
      {/* Saved-to-notebook toast */}
      {savedToast && (
        <div className="fixed top-14 md:top-auto md:bottom-6 right-4 z-[60] bg-[#111827] text-[#FFFBF2] border border-[#D4A65A]/40 text-xs font-bold px-4 py-2.5 rounded-xl shadow-xl">
          {savedToast}
        </div>
      )}

      {/* =================================================================== */}
      {/* PHASE 1: GRAPHICAL KYOTO DOJO TITLE MENU (COMPACT ON MOBILE)        */}
      {/* =================================================================== */}
      {phase === "TITLE_MENU" && (
        <div className="w-full space-y-3 sm:space-y-5">
          {/* Illustrated Kyoto Karuta Stage Banner */}
          <section className="relative rounded-2xl sm:rounded-3xl overflow-hidden border-2 border-[#7C5A2B]/60 bg-[#12192B] text-[#FFFBF2] shadow-xl">
            {!bgFailed && (
              <img
                src={arenaBgImg.src}
                alt="Bàn chơi Karuta Shiritori phong cách Nhật Bản"
                referrerPolicy="no-referrer"
                onError={() => setBgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0F1525]/92 via-[#0F1525]/75 to-[#0F1525]/90" />

            <div className="relative p-4 sm:p-6 lg:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5 sm:space-y-2.5 max-w-xl">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <Link
                    href="/entertainment"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-[#FFFBF2] transition-colors whitespace-nowrap shrink-0"
                  >
                    <ChevronLeftIcon className="w-3.5 h-3.5" />
                    <span>Quay lại Giải trí</span>
                  </Link>
                  <div className="flex items-center gap-2 text-[11px] sm:text-xs font-semibold text-[#FDE68A]">
                    <LinkChainIcon className="w-4 h-4" />
                    <span>Võ đài nối chữ</span>
                    <span aria-hidden="true">·</span>
                    <span>JLPT N5–N2</span>
                  </div>
                </div>

                <h1 className="text-xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
                  Shiritori <span className="text-[#FDE68A]">しりとり</span> Đấu AI
                </h1>

                <p className="text-xs sm:text-sm text-[#E2E8F0] leading-relaxed hidden sm:block">
                  So tài nối từ vựng tiếng Nhật cùng Kitsune Sensei trên bàn Karuta. Gọi từ nhanh, tránh chữ 「ん」, nghe phát âm chuẩn và lưu từ mới vào Sổ tay.
                </p>

                {/* Unboxed tabular stats strip */}
                <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] sm:text-xs text-[#CBD5E1] tabular-nums">
                  <span>
                    Kỷ lục: <strong className="text-[#FDE68A] font-extrabold">{stats.bestStreak} lượt</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Điểm cao: <strong className="text-white font-extrabold">{stats.bestScore}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Đã gặp: <strong className="text-white font-extrabold">{stats.totalWordsPlayed} từ</strong>
                  </span>
                </div>
              </div>

              {/* Duel Portraits Face-Off */}
              <div className="flex items-center justify-center md:justify-end gap-3 sm:gap-4 shrink-0">
                <div className="flex items-center gap-2 sm:flex-col sm:gap-1.5">
                  <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-[#D4A65A] bg-[#1B243B] shadow-lg shrink-0">
                    {!aiImgFailed ? (
                      <img
                        src={aiKitsuneImg.src}
                        alt="Kitsune Sensei AI"
                        referrerPolicy="no-referrer"
                        onError={() => setAiImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-sm font-bold text-[#FDE68A]">AI</div>
                    )}
                  </div>
                  <div className="text-left sm:text-center">
                    <div className="text-xs font-extrabold text-[#FDE68A]">Kitsune AI</div>
                    <div className="text-[10px] text-[#CBD5E1]">Cấp {level}</div>
                  </div>
                </div>

                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#C81E45] border-2 border-[#FDE68A] flex items-center justify-center font-extrabold text-xs sm:text-sm text-white shadow-md shrink-0">
                  VS
                </div>

                <div className="flex items-center gap-2 sm:flex-col sm:gap-1.5">
                  <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-[#E11D48] bg-[#2D1420] shadow-lg shrink-0">
                    {!playerImgFailed ? (
                      <img
                        src={playerAvatarImg.src}
                        alt="Người chơi"
                        referrerPolicy="no-referrer"
                        onError={() => setPlayerImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-sm font-bold text-white">Bạn</div>
                    )}
                  </div>
                  <div className="text-left sm:text-center">
                    <div className="text-xs font-extrabold text-white">Bạn</div>
                    <div className="text-[10px] text-[#CBD5E1]">Thách đấu</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Setup Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
            {/* Compact Interactive Setup Card */}
            <section className="lg:col-span-8 bg-[#FFFBF2] rounded-2xl border-2 border-[#DFD2B5] p-4 sm:p-6 space-y-4 shadow-sm">
              {/* Level Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#1F2937]">Trình độ Kitsune AI</span>
                  <button
                    type="button"
                    onClick={() => setActiveSheet("rules")}
                    className="lg:hidden text-xs font-bold text-[#C81E45] underline underline-offset-4 cursor-pointer"
                  >
                    Xem luật chơi
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {LEVEL_OPTIONS.map((opt) => {
                    const active = level === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setLevel(opt.value)}
                        className={`min-h-[44px] px-2 py-2 rounded-xl border-2 text-center transition-all cursor-pointer ${
                          active
                            ? "bg-[#C81E45] border-[#9F1239] text-white shadow-[0_3px_0_#7F102B]"
                            : "bg-white border-[#E5D8B8] text-[#1F2937] hover:border-[#C9A86A]"
                        }`}
                      >
                        <div className="text-xs sm:text-sm font-extrabold whitespace-nowrap">{opt.short}</div>
                        <div className={`text-[10px] truncate ${active ? "text-[#FFE4E8]" : "text-[#6B7280]"}`}>
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mode + Timer Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <span className="block text-xs font-extrabold text-[#1F2937]">Chế độ chơi</span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EFE7D6] rounded-xl">
                    <button
                      type="button"
                      onClick={() => setMatchMode("endless")}
                      className={`min-h-[40px] px-2.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                        matchMode === "endless"
                          ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                          : "text-[#4B5563] hover:text-[#111827]"
                      }`}
                    >
                      Vô tận
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatchMode("target15")}
                      className={`min-h-[40px] px-2.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                        matchMode === "target15"
                          ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                          : "text-[#4B5563] hover:text-[#111827]"
                      }`}
                    >
                      Đấu 15 lượt
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-extrabold text-[#1F2937]">Thời gian mỗi lượt</span>
                  <div className="grid grid-cols-4 gap-1 p-1 bg-[#EFE7D6] rounded-xl">
                    {TIMER_OPTIONS.map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        onClick={() => setTimerSeconds(t.value)}
                        className={`min-h-[40px] px-1 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                          timerSeconds === t.value
                            ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                            : "text-[#4B5563] hover:text-[#111827]"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Romaji Helper + Start CTA */}
              <div className="pt-2 border-t border-[#E5D8B8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setAutoRomaji((v) => !v)}
                  className="inline-flex items-center justify-between sm:justify-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-white border border-[#E5D8B8] text-xs font-bold text-[#1F2937] hover:border-[#C9A86A] cursor-pointer"
                >
                  <span>Gõ Romaji tự đổi Hiragana</span>
                  <span
                    className={`font-extrabold ${
                      autoRomaji ? "text-emerald-700" : "text-[#6B7280]"
                    }`}
                  >
                    {autoRomaji ? "Bật" : "Tắt"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={startNewGame}
                  className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-extrabold shadow-[0_4px_0_#7F102B] active:translate-y-[2px] active:shadow-[0_2px_0_#7F102B] transition-all cursor-pointer whitespace-nowrap"
                >
                  <span>Vào bàn đấu ngay</span>
                  <ChevronRightIcon className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* Desktop Rules & Recent History Panel */}
            <aside className="hidden lg:block lg:col-span-4 space-y-4">
              <div className="bg-[#FFFBF2] rounded-2xl border-2 border-[#DFD2B5] p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-[#1F2937]">Luật chơi Shiritori chuẩn Nhật</h2>
                <ol className="space-y-2.5 text-xs text-[#4B5563] leading-relaxed">
                  <li className="flex gap-2">
                    <span className="font-mono font-extrabold text-[#C81E45]">01.</span>
                    <span>
                      Kitsune AI dùng từ trong trình độ <strong className="text-[#111827]">{level}</strong>, còn <strong className="text-[#111827]">bạn có thể dùng mọi từ tiếng Nhật bạn nhớ</strong> (N5–N1, từ đời sống, Katakana...) bắt đầu bằng âm cuối của từ trước.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono font-extrabold text-[#C81E45]">02.</span>
                    <span>
                      <strong className="text-[#111827]">Cấm kết thúc bằng 「ん」</strong> và không lặp lại từ đã dùng trong cùng ván.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono font-extrabold text-[#C81E45]">03.</span>
                    <span>
                      Dấu kéo dài 「ー」 ở cuối được bỏ qua (コーヒー → <strong className="text-[#C81E45]">ひ</strong>); âm nhỏ ゃ/ゅ/ょ nối theo âm lớn hoặc ghép (いしゃ → <strong className="text-[#C81E45]">や / しゃ</strong>).
                    </span>
                  </li>
                </ol>
              </div>

              {stats.recentMatches.length > 0 && (
                <div className="bg-[#FFFBF2] rounded-2xl border-2 border-[#DFD2B5] p-5 space-y-2.5">
                  <h2 className="text-sm font-extrabold text-[#1F2937]">Ván đấu gần đây</h2>
                  <div className="divide-y divide-[#E5D8B8]">
                    {stats.recentMatches.slice(0, 4).map((m) => (
                      <div key={m.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-bold text-[#111827]">
                            {m.outcome === "victory" ? "Chiến thắng" : m.outcome === "defeat" ? "Thua cuộc" : "Hoàn thành"}{" "}
                            <span className="text-[#6B7280] font-normal">· {m.level}</span>
                          </div>
                          <div className="text-[11px] text-[#6B7280] tabular-nums">
                            {m.turns} lượt · {m.wordCount} từ · {m.date}
                          </div>
                        </div>
                        <span className="font-extrabold text-[#C81E45] tabular-nums">{m.score}đ</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </aside>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* PHASE 2: ZERO-SCROLL GRAPHICAL KYOTO KARUTA DUEL ARENA              */}
      {/* =================================================================== */}
      {phase === "PLAYING" && latestWord && requiredKanaInfo && (
        <div
          ref={arenaContainerRef}
          className="relative flex-1 min-h-0 flex flex-col w-full h-full overflow-hidden bg-[#101626] text-[#FFFBF2]"
        >
          {/* Kyoto Karuta Tabletop Illustrated Background */}
          {!bgFailed && (
            <img
              src={arenaBgImg.src}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setBgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none select-none"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-[#0E1424]/85 via-[#131C32]/75 to-[#0C1220]/95 pointer-events-none" />

          {/* TOP GAME HUD BAR (Ultra-compact 48px on Mobile, Spacious on Desktop) */}
          <header className="relative z-10 h-12 sm:h-14 shrink-0 px-2.5 sm:px-5 border-b border-[#D4A65A]/25 bg-[#0C1220]/85 backdrop-blur-md flex items-center justify-between gap-2">
            {/* Left: Back + Level */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setPhase("TITLE_MENU")}
                title="Quay lại cài đặt"
                aria-label="Quay lại cài đặt"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 hover:bg-white/15 text-[#FFFBF2] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                <ChevronLeftIcon className="w-4 h-4" />
              </button>
              <div className="leading-tight min-w-0">
                <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                  Shiritori <span className="text-[#FDE68A]">{level}</span>
                </div>
                <div className="text-[10px] text-[#CBD5E1] hidden sm:block">
                  {matchMode === "target15" ? `Mục tiêu ${TARGET_TURNS} lượt` : "Chế độ vô tận"}
                </div>
              </div>
            </div>

            {/* Center: Live Compact Score / Streak / Timer (Mobile + Desktop) */}
            <div className="flex items-center gap-2.5 sm:gap-4 text-xs sm:text-sm font-extrabold tabular-nums">
              <div className="flex items-center gap-1">
                <span className="text-[10px] sm:text-xs font-medium text-[#CBD5E1]">Điểm</span>
                <span className="text-[#FDE68A]">{score}</span>
              </div>
              <span aria-hidden="true" className="text-white/20">·</span>
              <div className="flex items-center gap-1">
                <span className="text-[10px] sm:text-xs font-medium text-[#CBD5E1]">Lượt</span>
                <span className="text-white">
                  {matchMode === "target15" ? `${playerTurns}/${TARGET_TURNS}` : playerTurns}
                </span>
              </div>
              {timerSeconds > 0 && (
                <>
                  <span aria-hidden="true" className="text-white/20 md:hidden">·</span>
                  <span
                    className={`md:hidden font-mono text-xs font-extrabold px-2 py-0.5 rounded-lg ${
                      timeLeft <= 5
                        ? "bg-red-600 text-white"
                        : "bg-white/10 text-[#FDE68A]"
                    }`}
                  >
                    {timeLeft}s
                  </span>
                </>
              )}
            </div>

            {/* Right: Mobile Quick Sheet Triggers + Mute + End */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {/* Mobile Hints Trigger */}
              <button
                type="button"
                onClick={openMobileHints}
                className="lg:hidden min-h-[36px] px-2.5 rounded-xl bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 border border-[#F59E0B]/40 text-[#FDE68A] text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
              >
                Gợi ý ({hintsRemaining})
              </button>

              {/* Mobile Chain Drawer Trigger */}
              <button
                type="button"
                onClick={() => setActiveSheet("chain")}
                className="lg:hidden min-h-[36px] px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap tabular-nums"
              >
                Chuỗi {chain.length}
              </button>

              {/* Mute Button */}
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                title={muted ? "Bật âm thanh" : "Tắt âm thanh"}
                aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 text-[#FFFBF2] flex items-center justify-center cursor-pointer transition-colors"
              >
                <VolumeIcon className={`w-4 h-4 ${muted ? "opacity-40" : "text-[#FDE68A]"}`} />
              </button>

              {/* Desktop Native Fullscreen Toggle */}
              <button
                type="button"
                onClick={toggleBrowserFullscreen}
                title={isBrowserFullscreen ? "Thoát toàn màn hình" : "Phóng toàn màn hình"}
                aria-label={isBrowserFullscreen ? "Thoát toàn màn hình" : "Phóng toàn màn hình"}
                className="hidden md:flex w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 text-[#FFFBF2] items-center justify-center cursor-pointer transition-colors"
              >
                {isBrowserFullscreen ? (
                  <svg className="w-4 h-4 text-[#FDE68A]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                    <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                    <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                    <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4 text-[#FDE68A]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                    <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                    <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                    <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
                  </svg>
                )}
              </button>

              {/* Mobile End Match Button */}
              <button
                type="button"
                onClick={() =>
                  finishGame(
                    "ended",
                    `Bạn đã dừng trận đấu sau ${playerTurns} lượt nối chữ hợp lệ.`,
                    playerTurns,
                    score,
                    chain.length,
                    latestWord
                      ? {
                          prevHiragana: latestWord.hiragana,
                          usedList: Array.from(usedReadings),
                          reuseHints: activeHints.length > 0 ? activeHints : undefined,
                        }
                      : undefined
                  )
                }
                disabled={submitting}
                className="lg:hidden min-h-[36px] px-2.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-400/35 text-red-200 text-[11px] font-bold cursor-pointer whitespace-nowrap"
              >
                Dừng
              </button>
            </div>
          </header>

          {/* Timer thin progress bar on Mobile right under HUD */}
          {timerSeconds > 0 && (
            <div className="relative z-10 h-1 w-full bg-white/10 md:hidden shrink-0">
              <div
                className={`h-full transition-all duration-300 ${
                  timeLeft <= 5 ? "bg-red-500" : "bg-[#F59E0B]"
                }`}
                style={{ width: `${Math.max(0, Math.min(100, (timeLeft / timerSeconds) * 100))}%` }}
              />
            </div>
          )}

          {/* MAIN CONTENT GRID: Mobile = Zero-Scroll Single Column | Desktop = 12-Col Graphical Dojo */}
          <div className="relative z-10 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* LEFT / MAIN DUEL TABLETOP (8 cols on Desktop, full height flex-col on Mobile) */}
            <div className="lg:col-span-8 flex flex-col min-h-0 h-full justify-between">
              {/* 1. Duelist Face-Off Strip (Kitsune AI vs Player) */}
              <div
                className={`shrink-0 px-3 sm:px-5 pt-2.5 sm:pt-4 pb-1 items-center justify-between gap-2 ${
                  showVirtualKeyboard ? "hidden sm:flex" : "flex"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl overflow-hidden border-2 shrink-0 transition-transform ${
                      submitting
                        ? "border-[#FDE68A] scale-105"
                        : "border-[#D4A65A]"
                    }`}
                  >
                    {!aiImgFailed ? (
                      <img
                        src={aiKitsuneImg.src}
                        alt="Kitsune AI"
                        referrerPolicy="no-referrer"
                        onError={() => setAiImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#1B243B] flex items-center justify-center text-xs font-bold text-[#FDE68A]">
                        AI
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 bg-[#1B243B]/90 border border-[#D4A65A]/35 rounded-xl rounded-tl-sm px-3 py-1.5">
                    <div className="text-[10px] font-bold text-[#FDE68A] leading-none">
                      Kitsune Sensei
                    </div>
                    <div className="text-xs font-semibold text-white truncate mt-0.5">
                      {kitsuneLine}
                    </div>
                  </div>
                </div>

                {/* Player Avatar Chip */}
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right hidden sm:block">
                    <div className="text-xs font-extrabold text-white">Bạn</div>
                    <div className="text-[10px] text-[#CBD5E1] tabular-nums">
                      Kỷ lục {stats.bestStreak} lượt
                    </div>
                  </div>
                  <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl overflow-hidden border-2 border-[#E11D48] shrink-0">
                    {!playerImgFailed ? (
                      <img
                        src={playerAvatarImg.src}
                        alt="Người chơi"
                        referrerPolicy="no-referrer"
                        onError={() => setPlayerImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#2D1420] flex items-center justify-center text-xs font-bold text-white">
                        Bạn
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. CENTERPIECE: Tactile Washi Karuta Card + Crimson Hanko Seal */}
              <div className="flex-1 min-h-0 flex flex-col justify-center px-3 sm:px-5 py-1.5 sm:py-3 gap-2 sm:gap-3 overflow-hidden">
                <div
                  className={`w-full bg-[#FFFBF2] text-[#111827] rounded-2xl border-2 border-[#C9A86A] shadow-[0_5px_0_#7C5A2B] relative ${
                    showVirtualKeyboard ? "p-2.5 sm:p-5" : "p-3.5 sm:p-5"
                  }`}
                >
                  {/* Card Top Meta + Quick Audio/Bookmark Actions */}
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[#E8DEC5]">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#6B7280] truncate">
                      <span className="text-[#C81E45]">
                        {latestWord.speaker === "starter"
                          ? "Thẻ mở màn"
                          : latestWord.speaker === "ai"
                          ? "Kitsune vừa đánh"
                          : "Bạn vừa đánh"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{latestWord.level}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">#{chain.length}</span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => speakJapanese(latestWord.kanji || latestWord.hiragana, `active-${latestWord.id}`)}
                        title="Nghe phát âm"
                        aria-label="Nghe phát âm"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#F5EFE0] hover:bg-[#EAE0C8] text-[#1F2937] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <VolumeIcon
                          className={`w-3.5 h-3.5 ${
                            speakingId === `active-${latestWord.id}` ? "text-[#C81E45]" : ""
                          }`}
                        />
                        <span className="hidden sm:inline">Nghe</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedWordForNotebook(latestWord)}
                        title="Lưu vào Sổ tay"
                        aria-label="Lưu vào Sổ tay"
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <BookmarkIcon className="w-3.5 h-3.5" />
                        <span>Lưu</span>
                      </button>
                    </div>
                  </div>

                  {/* Card Main Content: Word Left + Hanko Next-Kana Seal Right */}
                  <div className="flex items-center justify-between gap-3 sm:gap-5">
                    <div className="min-w-0 space-y-0.5 sm:space-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <span className="text-2xl sm:text-4xl font-extrabold text-[#111827] tracking-tight leading-tight">
                          {latestWord.kanji}
                        </span>
                        <HighlightedHiragana
                          hiragana={latestWord.hiragana}
                          highlightLast
                          className="text-base sm:text-xl text-[#4B5563]"
                        />
                      </div>

                      <div className="text-xs sm:text-base font-bold text-[#1F2937] truncate sm:whitespace-normal">
                        {latestWord.meaning}
                      </div>

                      {latestWord.exampleJa && (
                        <p className="text-[11px] sm:text-xs text-[#6B7280] leading-snug line-clamp-1 sm:line-clamp-2 max-[620px]:hidden">
                          {latestWord.exampleJa}
                          {latestWord.exampleVi ? ` — ${latestWord.exampleVi}` : ""}
                        </p>
                      )}
                    </div>

                    {/* Connecting Arrow + Crimson Hanko Seal */}
                    <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="#C9A86A"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="w-4 h-4 sm:w-5 sm:h-5 shrink-0"
                        aria-hidden="true"
                      >
                        <path d="M5 12h14" />
                        <path d="m13 6 6 6-6 6" />
                      </svg>

                      <div className="flex flex-col items-center">
                        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#C81E45] border-2 border-[#FDE68A] shadow-[0_4px_0_#7F102B] flex flex-col items-center justify-center px-1">
                          <span className="text-[9px] sm:text-[10px] font-bold text-[#FFE4E8] leading-none">
                            Nối âm
                          </span>
                          <span className="text-3xl sm:text-4xl font-extrabold text-white leading-tight">
                            {requiredKanaInfo.primary}
                          </span>
                        </div>
                        {requiredKanaInfo.alternatives.length > 1 && (
                          <span className="text-[10px] font-bold text-[#6B7280] mt-1">
                            hoặc {requiredKanaInfo.alternatives[1]}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Horizontal Karuta Chain Strip (Mobile: Single-Row Scrollable Strip, Zero Vertical Scroll!) */}
                <div className={`shrink-0 ${showVirtualKeyboard ? "hidden sm:block" : ""}`}>
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {chain.map((item, idx) => {
                      const isPlayer = item.speaker === "player";
                      const isLast = idx === chain.length - 1;
                      return (
                        <div key={item.id} className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => speakJapanese(item.kanji || item.hiragana, `strip-${item.id}`)}
                            title={`${item.kanji} (${item.hiragana}) — ${item.meaning}. Bấm để nghe phát âm`}
                            className={`px-2.5 py-1.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              isLast
                                ? "bg-[#FDE68A] border-[#D4A65A] text-[#111827]"
                                : isPlayer
                                ? "bg-[#C81E45]/25 border-[#E11D48]/50 text-[#FFE4E8]"
                                : "bg-white/10 border-white/15 text-[#E2E8F0]"
                            }`}
                          >
                            <div className="text-xs font-extrabold leading-none whitespace-nowrap">
                              {item.kanji}
                            </div>
                            <div
                              className={`text-[10px] mt-0.5 leading-none whitespace-nowrap ${
                                isLast ? "text-[#4B5563]" : "text-[#CBD5E1]"
                              }`}
                            >
                              {item.hiragana}
                            </div>
                          </button>
                          {!isLast && (
                            <span className="text-[11px] font-bold text-[#D4A65A]" aria-hidden="true">
                              →
                            </span>
                          )}
                        </div>
                      );
                    })}
                    <div ref={ribbonEndRef} />
                  </div>
                </div>

                {/* Desktop Only: Expanded Scrollable Karuta Duel Log */}
                <div className="hidden lg:flex flex-col flex-1 min-h-0 bg-[#0D1322]/70 rounded-2xl border border-[#D4A65A]/20 overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between text-xs">
                    <span className="font-bold text-[#FDE68A]">
                      Lịch sử chuỗi từ ({chain.length})
                    </span>
                    <span className="text-[#94A3B8]">
                      Bấm loa để nghe · Lưu từ vào Sổ tay
                    </span>
                  </div>
                  <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5">
                    {chain.map((item, idx) => {
                      const isPlayer = item.speaker === "player";
                      return (
                        <div
                          key={item.id}
                          className={`flex ${isPlayer ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-xl px-3.5 py-2.5 border ${
                              isPlayer
                                ? "bg-[#C81E45]/20 border-[#E11D48]/45 text-white"
                                : "bg-[#1A243C]/90 border-white/10 text-[#F8FAFC]"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-3 text-[10px] text-[#CBD5E1] mb-0.5">
                              <span className="font-bold">
                                {item.speaker === "starter"
                                  ? "Mở màn"
                                  : isPlayer
                                  ? `Bạn · +${item.points || 0}đ`
                                  : `Kitsune (${item.level})`}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => speakJapanese(item.kanji || item.hiragana, item.id)}
                                  aria-label={`Nghe ${item.kanji}`}
                                  className="p-1 rounded hover:bg-white/10 text-[#FDE68A] cursor-pointer"
                                >
                                  <VolumeIcon className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelectedWordForNotebook(item)}
                                  aria-label={`Lưu ${item.kanji}`}
                                  className="p-1 rounded hover:bg-white/10 text-[#FDA4AF] cursor-pointer"
                                >
                                  <BookmarkIcon className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-baseline gap-2">
                              <span className="text-base font-extrabold">{item.kanji}</span>
                              <span className="text-xs text-[#FDE68A]">{item.hiragana}</span>
                              <span className="text-xs text-[#CBD5E1]">— {item.meaning}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <div ref={chainEndRef} />
                  </div>
                </div>
              </div>

              {/* 3. BOTTOM THUMB-ZONE INPUT DOCK (Pinned inside 100dvh, zero scroll!) */}
              <div className="shrink-0 px-3 sm:px-5 pt-2 pb-[max(10px,env(safe-area-inset-bottom))] sm:pb-4 bg-[#0C1220]/95 border-t border-[#D4A65A]/25 space-y-1.5">
                {/* Compact Live Feedback + Romaji Toggle Row */}
                <div className="flex items-center justify-between gap-2 min-h-[20px] text-[11px] sm:text-xs">
                  <div className="truncate min-w-0">
                    {feedbackError ? (
                      <span className="font-bold text-red-400">{feedbackError}</span>
                    ) : networkError ? (
                      <span className="inline-flex items-center gap-2 font-bold text-red-400">
                        <span className="truncate">{networkError}</span>
                        <button
                          type="button"
                          onClick={() => handleSubmitWord()}
                          className="text-[#FDE68A] underline cursor-pointer shrink-0"
                        >
                          Thử lại
                        </button>
                      </span>
                    ) : liveInputStatus ? (
                      <span
                        className={
                          liveInputStatus.kind === "danger"
                            ? "font-extrabold text-red-400"
                            : liveInputStatus.kind === "warn"
                            ? "font-bold text-[#FDE68A]"
                            : liveInputStatus.kind === "ok"
                            ? "font-bold text-emerald-400"
                            : "text-[#CBD5E1]"
                        }
                      >
                        {liveInputStatus.text}
                      </span>
                    ) : autoRomaji && inputValue.trim() && liveKanaPreview !== inputValue.trim() ? (
                      <span className="text-[#CBD5E1]">
                        Đổi thành: <strong className="text-[#FDE68A]">{liveKanaPreview}</strong>
                      </span>
                    ) : (
                      <span className="text-[#94A3B8]">
                        Gõ từ bắt đầu bằng <strong className="text-[#FDE68A]">「{requiredKanaInfo.primary}」</strong>
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setAutoRomaji((v) => !v)}
                    className="text-[11px] font-bold text-[#FDE68A] hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {autoRomaji ? "Romaji: Bật" : "IME: Nhật"}
                  </button>
                </div>

                {/* Input (with left virtual keyboard toggle icon) + Chunky Tactile Submit Button */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSubmitWord();
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="relative flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={handleToggleVirtualKeyboard}
                      title={showVirtualKeyboard ? "Ẩn bàn phím tiếng Nhật ảo" : "Mở bàn phím tiếng Nhật ảo"}
                      aria-label={showVirtualKeyboard ? "Ẩn bàn phím tiếng Nhật ảo" : "Mở bàn phím tiếng Nhật ảo"}
                      aria-pressed={showVirtualKeyboard}
                      className={`absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                        showVirtualKeyboard
                          ? "bg-[#C81E45] text-white shadow-xs"
                          : "text-[#6B7280] hover:text-[#111827] hover:bg-[#EFE7D6]"
                      }`}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className="w-4 h-4 sm:w-[18px] sm:h-[18px]"
                        aria-hidden="true"
                      >
                        <rect x="2" y="5" width="20" height="14" rx="2.5" />
                        <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12.5h.01M10 12.5h.01M14 12.5h.01M18 12.5h.01" />
                        <path d="M7.5 16h9" />
                      </svg>
                    </button>

                    <input
                      ref={inputRef}
                      type="text"
                      inputMode={showVirtualKeyboard ? "none" : "text"}
                      value={inputValue}
                      onChange={(e) => handleInputChange(e.target.value)}
                      disabled={submitting}
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={
                        autoRomaji
                          ? `Gõ Romaji/Kana bắt đầu bằng 「${requiredKanaInfo.primary}」...`
                          : `Nhập Kanji/Kana bắt đầu bằng 「${requiredKanaInfo.primary}」...`
                      }
                      className="w-full h-11 sm:h-12 rounded-xl bg-[#FFFBF2] border-2 border-[#C9A86A] pl-11 sm:pl-12 pr-3.5 text-sm sm:text-base font-bold text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#F59E0B] focus:ring-2 focus:ring-[#F59E0B]/25 disabled:opacity-70"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !inputValue.trim()}
                    className="h-11 sm:h-12 px-4 sm:px-6 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-extrabold shadow-[0_3px_0_#7F102B] active:translate-y-[2px] active:shadow-[0_1px_0_#7F102B] transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5"
                  >
                    {submitting ? (
                      <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    ) : (
                      <span>Gửi</span>
                    )}
                  </button>
                </form>

                {/* Collapsible Virtual Japanese Keyboard */}
                {showVirtualKeyboard && (
                  <JapaneseVirtualKeyboard
                    currentValue={inputValue}
                    onInsert={handleVirtualInsert}
                    onReplaceTrailingKana={handleVirtualReplaceTrailingKana}
                    onBackspace={handleVirtualBackspace}
                    onClear={handleVirtualClear}
                    onTransformLast={handleVirtualTransformLast}
                    onClose={handleToggleVirtualKeyboard}
                    disabled={submitting}
                    highlightKana={!inputValue.trim() ? requiredKanaInfo.primary : null}
                  />
                )}
              </div>
            </div>

            {/* RIGHT SIDEBAR (Desktop Only — Mobile uses zero-scroll HUD + Bottom Sheets) */}
            <aside className="hidden lg:flex lg:col-span-4 flex-col justify-between gap-4 p-5 border-l border-[#D4A65A]/20 bg-[#0D1322]/75 overflow-y-auto">
              <div className="space-y-4">
                {/* Circular Timer + Score Card */}
                <div className="p-4 rounded-2xl bg-[#161F36]/90 border border-[#D4A65A]/30 flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[11px] font-semibold text-[#CBD5E1]">Thời gian lượt</div>
                    <div className="text-sm font-extrabold text-white">
                      {timerSeconds === 0
                        ? "Không giới hạn"
                        : timeLeft <= 5
                        ? "Sắp hết giờ!"
                        : `Còn ${timeLeft} giây`}
                    </div>
                    <div className="text-[11px] text-[#FDE68A] tabular-nums">
                      Kỷ lục: {stats.bestStreak} lượt · {stats.bestScore}đ
                    </div>
                  </div>
                  <TimerGauge timeLeft={timeLeft} total={timerSeconds} />
                </div>

                {/* Inline Progressive Hints Panel */}
                <div className="p-4 rounded-2xl bg-[#161F36]/90 border border-[#D4A65A]/30 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#FDE68A]">Gợi ý học từ</h3>
                      <p className="text-[11px] text-[#CBD5E1] tabular-nums">
                        Còn {hintsRemaining}/{MAX_HINTS} lượt
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRequestHints}
                      disabled={loadingHints || hintsRemaining <= 0 || activeHints.length > 0 || submitting}
                      className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#F59E0B] hover:bg-[#D97706] text-[#111827] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      {loadingHints ? "Đang tìm..." : activeHints.length > 0 ? "Đã mở" : "Mở gợi ý"}
                    </button>
                  </div>
                  {renderHintCards(false)}
                </div>
              </div>

              {/* Desktop Bottom Controls */}
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={startNewGame}
                  disabled={submitting}
                  className="min-h-[42px] px-3 rounded-xl text-xs font-extrabold bg-white/10 hover:bg-white/15 text-white border border-white/15 cursor-pointer transition-colors whitespace-nowrap"
                >
                  Đổi từ mở màn
                </button>
                <button
                  type="button"
                  onClick={() =>
                    finishGame(
                      "ended",
                      `Bạn đã dừng trận đấu sau ${playerTurns} lượt nối chữ hợp lệ.`,
                      playerTurns,
                      score,
                      chain.length,
                      latestWord
                        ? {
                            prevHiragana: latestWord.hiragana,
                            usedList: Array.from(usedReadings),
                            reuseHints: activeHints.length > 0 ? activeHints : undefined,
                          }
                        : undefined
                    )
                  }
                  disabled={submitting}
                  className="min-h-[42px] px-3 rounded-xl text-xs font-extrabold bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-400/35 cursor-pointer transition-colors whitespace-nowrap"
                >
                  Kết thúc &amp; Ôn từ
                </button>
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* PHASE 3: GAME OVER & VOCABULARY REVIEW                              */}
      {/* =================================================================== */}
      {phase === "GAME_OVER" && (
        <div className="w-full max-w-6xl mx-auto space-y-5">
          {/* Illustrated Result Banner */}
          <section className="relative rounded-2xl sm:rounded-3xl overflow-hidden border-2 border-[#7C5A2B]/60 bg-[#12192B] text-[#FFFBF2] shadow-xl">
            {!bgFailed && (
              <img
                src={arenaBgImg.src}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                onError={() => setBgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover opacity-40"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0F1525]/92 via-[#0F1525]/82 to-[#0F1525]/92" />

            <div className="relative p-5 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="flex items-start gap-4 max-w-2xl">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-[#D4A65A] shrink-0">
                  <img
                    src={endOutcome === "victory" ? playerAvatarImg.src : aiKitsuneImg.src}
                    alt={endOutcome === "victory" ? "Người chơi chiến thắng" : "Kitsune Sensei"}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span
                      className={
                        endOutcome === "victory"
                          ? "text-emerald-400"
                          : endOutcome === "defeat"
                          ? "text-red-400"
                          : "text-[#FDE68A]"
                      }
                    >
                      {endOutcome === "victory"
                        ? "Chiến thắng Kitsune AI"
                        : endOutcome === "defeat"
                        ? "Kết thúc ván đấu"
                        : "Hoàn thành phiên luyện"}
                    </span>
                    <span aria-hidden="true" className="text-white/30">·</span>
                    <span className="text-[#CBD5E1]">Cấp {level}</span>
                    {isNewRecord && (
                      <>
                        <span aria-hidden="true" className="text-white/30">·</span>
                        <span className="text-[#FDE68A]">Kỷ lục mới!</span>
                      </>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                    {endOutcome === "victory"
                      ? "Xuất sắc! Bạn đã thắng trận!"
                      : endOutcome === "defeat"
                      ? "Hẹn phục thù ván sau nhé!"
                      : "Tổng kết chuỗi từ của bạn"}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#E2E8F0] leading-relaxed">{endReason}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={startNewGame}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-extrabold shadow-[0_3px_0_#7F102B] active:translate-y-[2px] transition-all cursor-pointer whitespace-nowrap"
                >
                  <RefreshIcon className="w-4 h-4" />
                  <span>Chơi lại ngay</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPhase("TITLE_MENU")}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white border border-white/20 text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Đổi cài đặt
                </button>
                <Link
                  href="/entertainment"
                  className="min-h-[46px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/15 text-[#E2E8F0] border border-white/15 text-sm font-bold transition-colors whitespace-nowrap"
                >
                  <ChevronLeftIcon className="w-4 h-4" />
                  <span>Về Giải trí</span>
                </Link>
              </div>
            </div>

            <div className="relative grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 border-t border-white/10 bg-[#0B101E]/75">
              <div className="px-5 py-3.5">
                <div className="text-[11px] text-[#CBD5E1]">Điểm đạt được</div>
                <div className="text-xl font-extrabold text-[#FDE68A] tabular-nums">{score}</div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-[11px] text-[#CBD5E1]">Lượt nối đúng</div>
                <div className="text-xl font-extrabold text-white tabular-nums">{playerTurns}</div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-[11px] text-[#CBD5E1]">Tổng từ ván này</div>
                <div className="text-xl font-extrabold text-white tabular-nums">{chain.length}</div>
              </div>
              <div className="px-5 py-3.5">
                <div className="text-[11px] text-[#CBD5E1]">Kỷ lục chuỗi</div>
                <div className="text-xl font-extrabold text-white tabular-nums">{stats.bestStreak} lượt</div>
              </div>
            </div>
          </section>

          {/* Suggested 3 Words When Player Couldn't Answer / Lost */}
          {endOutcome !== "victory" && stuckKanaLabel && (loadingLossSuggestions || lossSuggestions.length > 0) && (
            <section className="bg-[#FFFBF2] rounded-2xl border-2 border-[#C9A86A] overflow-hidden shadow-sm">
              <div className="px-4 sm:px-6 py-4 border-b border-[#E5D8B8] bg-[#F7EFE0] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-[#111827]">
                    Gợi ý 3 từ nối cho âm <span className="text-[#C81E45]">「{stuckKanaLabel}」</span>
                  </h3>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Những từ hợp lệ bạn có thể dùng ở lượt vừa rồi để ghi nhớ cho lần sau.
                  </p>
                </div>
                <span className="text-xs font-extrabold text-[#C81E45]">
                  Học thêm từ mới
                </span>
              </div>

              {loadingLossSuggestions ? (
                <div className="p-6 flex items-center justify-center gap-2.5 text-xs font-semibold text-[#6B7280]">
                  <span className="w-4 h-4 border-2 border-[#C81E45]/30 border-t-[#C81E45] rounded-full animate-spin" />
                  <span>Đang tìm 3 từ gợi ý cho âm 「{stuckKanaLabel}」...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#E8DEC5]">
                  {lossSuggestions.map((sug, idx) => (
                    <div
                      key={`${sug.hiragana}-${idx}`}
                      className="p-4 sm:p-5 flex flex-col justify-between gap-3 bg-[#FFFBF2] hover:bg-white/70 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                          <span className="font-mono font-bold text-[#C81E45]">Gợi ý 0{idx + 1}</span>
                          <span className="font-semibold">{sug.level} · {sug.kanaLength} âm</span>
                        </div>
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-xl font-extrabold text-[#111827]">{sug.kanji}</span>
                          <HighlightedHiragana
                            hiragana={sug.hiragana}
                            highlightFirst
                            highlightLast
                            className="text-sm text-[#4B5563]"
                          />
                        </div>
                        <div className="text-sm font-semibold text-[#1F2937]">{sug.meaning}</div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => speakJapanese(sug.kanji || sug.hiragana, `sug-${idx}-${sug.hiragana}`)}
                          className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl text-xs font-bold bg-white hover:bg-[#F5EFE0] text-[#1F2937] border border-[#E5D8B8] cursor-pointer whitespace-nowrap"
                        >
                          <VolumeIcon
                            className={`w-3.5 h-3.5 ${
                              speakingId === `sug-${idx}-${sug.hiragana}` ? "text-[#C81E45]" : ""
                            }`}
                          />
                          <span>Nghe</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedWordForNotebook({
                              kanji: sug.kanji,
                              hiragana: sug.hiragana,
                              meaning: sug.meaning,
                              level: sug.level,
                            })
                          }
                          className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl text-xs font-bold bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] cursor-pointer whitespace-nowrap"
                        >
                          <BookmarkIcon className="w-3.5 h-3.5" />
                          <span>Lưu sổ tay</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Vocabulary Review Card */}
          <section className="bg-[#FFFBF2] rounded-2xl border-2 border-[#DFD2B5] overflow-hidden">
            <div className="p-4 sm:p-6 border-b border-[#E5D8B8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-[#111827]">
                  Ôn tập từ vựng trong ván ({reviewItems.length} từ)
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Nghe lại phát âm và lưu các từ mới vào Sổ tay để ôn Flashcard.
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#EFE7D6] rounded-xl shrink-0 self-start">
                {(
                  [
                    { key: "all", label: "Tất cả" },
                    { key: "ai", label: "Từ của AI" },
                    { key: "player", label: "Từ của bạn" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setReviewFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                      reviewFilter === tab.key
                        ? "bg-[#161F36] text-[#FDE68A]"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[#E8DEC5]">
              {reviewItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-white/60 transition-colors"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <span className="text-xs font-mono text-[#9CA3AF] tabular-nums">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="text-base font-extrabold text-[#111827]">{item.kanji}</span>
                      <HighlightedHiragana
                        hiragana={item.hiragana}
                        highlightLast
                        className="text-sm text-[#4B5563]"
                      />
                      <span className="text-xs text-[#6B7280]">
                        · {item.speaker === "player" ? "Bạn" : "Kitsune"} · {item.level}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#1F2937]">{item.meaning}</div>
                    {item.exampleJa && (
                      <p className="text-xs text-[#6B7280]">
                        {item.exampleJa}
                        {item.exampleVi ? ` — ${item.exampleVi}` : ""}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => speakJapanese(item.kanji || item.hiragana, `rev-${item.id}`)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-bold bg-white hover:bg-[#F5EFE0] text-[#1F2937] border border-[#E5D8B8] cursor-pointer whitespace-nowrap"
                    >
                      <VolumeIcon
                        className={`w-3.5 h-3.5 ${speakingId === `rev-${item.id}` ? "text-[#C81E45]" : ""}`}
                      />
                      <span>Nghe</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedWordForNotebook(item)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-bold bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] cursor-pointer whitespace-nowrap"
                    >
                      <BookmarkIcon className="w-3.5 h-3.5" />
                      <span>Lưu sổ tay</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* =================================================================== */}
      {/* MOBILE BOTTOM SHEETS (HINTS / CHAIN HISTORY / RULES)                */}
      {/* =================================================================== */}
      {activeSheet !== "none" && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end justify-center"
          onClick={() => setActiveSheet("none")}
        >
          <div
            className="w-full max-w-lg bg-[#141C30] text-[#FFFBF2] rounded-t-3xl border-t-2 border-[#D4A65A]/50 max-h-[78dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-white/25 rounded-full mx-auto mt-3 mb-2 shrink-0" />

            <div className="px-5 pb-3 border-b border-white/10 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#FDE68A]">
                {activeSheet === "hints"
                  ? `Gợi ý cho âm 「${requiredKanaInfo?.primary || ""}」 (còn ${hintsRemaining}/${MAX_HINTS})`
                  : activeSheet === "chain"
                  ? `Chuỗi nối chữ hiện tại (${chain.length} từ)`
                  : "Luật chơi Shiritori chuẩn Nhật"}
              </h3>
              <button
                type="button"
                onClick={() => setActiveSheet("none")}
                className="min-h-[36px] px-3 rounded-lg bg-white/10 text-xs font-bold text-white cursor-pointer"
              >
                Đóng
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 pb-[max(20px,env(safe-area-inset-bottom))]">
              {activeSheet === "hints" && renderHintCards(true)}

              {activeSheet === "chain" && (
                <div className="space-y-2">
                  {[...chain].reverse().map((item, revIdx) => {
                    const realIdx = chain.length - revIdx;
                    const isPlayer = item.speaker === "player";
                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                          isPlayer
                            ? "bg-[#C81E45]/20 border-[#E11D48]/45"
                            : "bg-white/5 border-white/10"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] text-[#CBD5E1]">
                            #{realIdx} · {isPlayer ? "Bạn" : "Kitsune"} · {item.level}
                          </div>
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-base font-extrabold text-white">{item.kanji}</span>
                            <span className="text-xs text-[#FDE68A]">{item.hiragana}</span>
                          </div>
                          <div className="text-xs text-[#E2E8F0]">{item.meaning}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => speakJapanese(item.kanji || item.hiragana, `sh-${item.id}`)}
                            aria-label="Nghe"
                            className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center text-[#FDE68A] cursor-pointer"
                          >
                            <VolumeIcon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSheet("none");
                              setSelectedWordForNotebook(item);
                            }}
                            aria-label="Lưu sổ tay"
                            className="w-9 h-9 rounded-lg bg-[#C81E45]/30 flex items-center justify-center text-[#FFE4E8] cursor-pointer"
                          >
                            <BookmarkIcon className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {activeSheet === "rules" && (
                <ol className="space-y-3 text-xs text-[#E2E8F0] leading-relaxed">
                  <li className="flex gap-2">
                    <span className="font-mono font-extrabold text-[#FDE68A]">01.</span>
                    <span>
                      Kitsune AI chơi trong khuôn khổ trình độ <strong className="text-white">{level}</strong>, còn <strong className="text-white">bạn có thể dùng mọi từ tiếng Nhật bạn nhớ</strong> (N5–N1, từ đời sống, Katakana...) bắt đầu bằng âm Kana cuối của từ trước.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono font-extrabold text-[#FDE68A]">02.</span>
                    <span>
                      <strong className="text-white">Cấm kết thúc bằng 「ん」</strong>: nếu từ kết thúc bằng 「ん」 (như みかん, ラーメン), bạn sẽ thua ngay lập tức.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono font-extrabold text-[#FDE68A]">03.</span>
                    <span>
                      <strong className="text-white">Không lặp lại từ đã dùng</strong> trong cùng ván đấu.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-mono font-extrabold text-[#FDE68A]">04.</span>
                    <span>
                      <strong className="text-white">Âm kéo dài &amp; âm nhỏ</strong>: bỏ dấu 「ー」 ở cuối (コーヒー → <strong className="text-[#FDE68A]">ひ</strong>); âm nhỏ ゃ/ゅ/ょ nối theo âm lớn hoặc ghép (いしゃ → <strong className="text-[#FDE68A]">や / しゃ</strong>).
                    </span>
                  </li>
                </ol>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add to Notebook Modal */}
      {selectedWordForNotebook && (
        <AddToNotebookModal
          selectedWord={{
            kanji: selectedWordForNotebook.kanji,
            hiragana: selectedWordForNotebook.hiragana,
            meaning: selectedWordForNotebook.meaning,
            wordType: "Danh từ",
          }}
          onClose={() => setSelectedWordForNotebook(null)}
          onSuccess={() => {
            const savedWord = selectedWordForNotebook.kanji || selectedWordForNotebook.hiragana;
            setSelectedWordForNotebook(null);
            showSavedToast(savedWord);
          }}
        />
      )}
    </div>
  );
}

"use client";

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import BreadcrumbNav from "@/components/BreadcrumbNav";
import AddToNotebookModal from "@/components/AddToNotebookModal";
import {
  BookmarkIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LinkChainIcon,
  RefreshIcon,
  VolumeIcon,
} from "@/components/NavIcons";
import {
  convertRomajiLive,
  finalizeRomaji,
} from "@/lib/japaneseRomaji";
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

type GamePhase = "TITLE_MENU" | "PLAYING" | "GAME_OVER";
type MatchMode = "endless" | "target15";
type TimerOption = 0 | 30 | 20 | 12;
type GameEndOutcome = "victory" | "defeat" | "ended";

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

const LEVEL_OPTIONS: Array<{ value: ShiritoriLevel; label: string; desc: string }> = [
  { value: "N5", label: "N5 · Dễ", desc: "Từ vựng cơ bản hằng ngày" },
  { value: "N4", label: "N4 · Trung bình", desc: "Từ thông dụng đời sống" },
  { value: "N3", label: "N3 · Khó", desc: "Mở rộng từ ghép Kanji" },
  { value: "N2", label: "N2 · Cao thủ", desc: "Từ vựng học thuật & báo chí" },
];

const TIMER_OPTIONS: Array<{ value: TimerOption; label: string }> = [
  { value: 0, label: "Không giới hạn" },
  { value: 30, label: "30 giây" },
  { value: 20, label: "20 giây" },
  { value: 12, label: "12 giây" },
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

/** Synthesize crisp Web Audio API sound effects (zero external audio dependencies) */
function playSfx(type: "valid" | "ai" | "invalid" | "tick" | "victory" | "defeat", muted: boolean) {
  if (muted || typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const tone = (freq: number, startOffset: number, duration: number, oscType: OscillatorType = "sine", gainPeak = 0.08) => {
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
      tone(440, 0, 0.1, "sine", 0.06);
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
    // Ignore audio context block
  }
}

/** Render hiragana with first & last kana highlighted for instant Shiritori scanning */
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

  // Determine effective last kana index (skip trailing ー)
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
              className="text-[#C81E45] font-extrabold underline decoration-[#FBD5DC] decoration-2 underline-offset-4"
            >
              {ch}
            </span>
          );
        }
        if (isFirst) {
          return (
            <span key={idx} className="text-[#111827] font-extrabold">
              {ch}
            </span>
          );
        }
        return <span key={idx}>{ch}</span>;
      })}
    </span>
  );
}

export default function ShiritoriGamePage() {
  // Settings & Menu State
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

  // Audio TTS & Notebook Modal State
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [selectedWordForNotebook, setSelectedWordForNotebook] = useState<ShiritoriWordEntry | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  // Persistent Stats
  const [stats, setStats] = useState<ShiritoriStats>(DEFAULT_STATS);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const chainEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const matchSavedRef = useRef(false);

  useEffect(() => {
    setStats(loadStats());
  }, []);

  // Cleanup audio on unmount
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

  // Live preview of user input converted from Romaji -> Hiragana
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
      return { kind: "neutral" as const, text: "Hỗ trợ Kanji — AI sẽ tự kiểm tra cách đọc Hiragana" };
    }
    if (!pureKana) {
      return { kind: "neutral" as const, text: "Tiếp tục gõ tiếng Nhật hoặc Romaji..." };
    }
    if (usedReadings.has(pureKana)) {
      return { kind: "warn" as const, text: `Từ 「${pureKana}」 đã được dùng trong ván này` };
    }
    if (endsWithN(pureKana)) {
      return { kind: "danger" as const, text: "Cảnh báo: Từ đang kết thúc bằng 「ん」 — gửi sẽ thua ngay!" };
    }
    if (!matchesRequiredKana(pureKana, requiredKanaInfo)) {
      const first = Array.from(pureKana)[0];
      if (pureKana.length >= 1 && !requiredKanaInfo.alternatives.some((alt) => alt.startsWith(first))) {
        return { kind: "warn" as const, text: `Cần bắt đầu bằng 「${requiredKanaInfo.displayLabel}」` };
      }
    }
    if (pureKana.length >= 2 && matchesRequiredKana(pureKana, requiredKanaInfo)) {
      return { kind: "ok" as const, text: `Khớp âm đầu 「${requiredKanaInfo.primary}」 · Nhấn Enter để gửi` };
    }
    return null;
  }, [inputValue, autoRomaji, requiredKanaInfo, usedReadings]);

  // Smooth scroll chain to newest word
  useEffect(() => {
    if (phase === "PLAYING" && chain.length > 0) {
      chainEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [chain.length, phase]);

  // Finish match & persist local stats cleanly once
  const finishGame = useCallback(
    (outcome: GameEndOutcome, reason: string, finalTurns: number, finalScore: number, totalWords: number) => {
      setEndOutcome(outcome);
      setEndReason(reason);
      setPhase("GAME_OVER");
      setReviewFilter("all");
      playSfx(outcome === "victory" ? "victory" : "defeat", muted);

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
    [level, matchMode, muted]
  );

  // Turn countdown timer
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

  // Handle timer reaching 0
  useEffect(() => {
    if (phase === "PLAYING" && timerSeconds > 0 && timeLeft === 0 && !submitting) {
      finishGame(
        "defeat",
        `Đã hết ${timerSeconds} giây cho lượt nối âm 「${requiredKanaInfo?.displayLabel || ""}」.`,
        playerTurns,
        score,
        chain.length
      );
    }
  }, [phase, timerSeconds, timeLeft, submitting, finishGame, requiredKanaInfo, playerTurns, score, chain.length]);

  // Start or Restart Match
  const startNewGame = useCallback(() => {
    const starter = pickStarterWord(level);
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
    setTimeLeft(timerSeconds || 30);
    setIsNewRecord(false);
    setPhase("PLAYING");

    setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
  }, [level, timerSeconds]);

  // TTS Pronunciation (calls /api/tts with Web Speech fallback)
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
      // Fallback to browser SpeechSynthesis below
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

  // Handle user typing with optional live Romaji -> Hiragana conversion
  const handleInputChange = (raw: string) => {
    setFeedbackError(null);
    setNetworkError(null);
    if (autoRomaji) {
      setInputValue(convertRomajiLive(raw, false));
    } else {
      setInputValue(raw);
    }
  };

  // Submit Player Word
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

      // Clear active hints for next turn
      setActiveHints([]);
      setRevealedHintIndexes({});
      setHintError(null);
      setInputValue("");

      // Case 1: Player ended in 「ん」 -> Lose immediately
      if (data.playerLostByN) {
        const nextChain = [...chain, playerItem];
        setChain(nextChain);
        setSubmitting(false);
        finishGame(
          "defeat",
          `Từ 「${playerWord.kanji}」 (${playerWord.hiragana}) kết thúc bằng 「ん」! Trong Shiritori không có từ bắt đầu bằng 「ん」.`,
          playerTurns,
          score,
          nextChain.length
        );
        return;
      }

      playSfx("valid", muted);
      const updatedScore = score + gainedPoints;
      setPlayerTurns(nextTurnNumber);
      setScore(updatedScore);

      // Case 2: Reached Target 15 Turns -> Victory!
      if (matchMode === "target15" && nextTurnNumber >= TARGET_TURNS) {
        const nextChain = [...chain, playerItem];
        setChain(nextChain);
        setSubmitting(false);
        finishGame(
          "victory",
          `Xuất sắc! Bạn đã hoàn thành đủ ${TARGET_TURNS} lượt nối chữ liên tiếp và đánh bại AI cấp độ ${level}.`,
          nextTurnNumber,
          updatedScore,
          nextChain.length
        );
        return;
      }

      // Case 3: AI conceded (ran out of words) -> Victory!
      if (data.aiConceded || !data.aiWord) {
        const nextChain = [...chain, playerItem];
        setChain(nextChain);
        setSubmitting(false);
        finishGame(
          "victory",
          `AI không tìm được từ nối tiếp cho âm 「${playerNextInfo.displayLabel}」 — Bạn đã chiến thắng!`,
          nextTurnNumber,
          updatedScore + 30,
          nextChain.length
        );
        return;
      }

      // Case 4: Normal flow — show player's word, then AI plays its counter-word smoothly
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

      // Short natural pacing pause before AI places its tile (420ms)
      await new Promise((r) => setTimeout(r, 420));

      setChain((prev) => [...prev, aiItem]);
      playSfx("ai", muted);
      if (timerSeconds > 0) {
        setTimeLeft(timerSeconds);
      }
      setSubmitting(false);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Lỗi kết nối mạng. Vui lòng thử gửi lại.";
      setNetworkError(msg);
      setSubmitting(false);
    }
  };

  // Request AI Hints
  const handleRequestHints = async () => {
    if (phase !== "PLAYING" || !latestWord || loadingHints || hintsRemaining <= 0) return;
    if (activeHints.length > 0) return; // Already loaded hints for this turn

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

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] pb-20">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Breadcrumb & Header */}
        <div className="space-y-2">
          <BreadcrumbNav
            items={[
              { label: "Giải trí", href: "/entertainment" },
              { label: "Nối chữ Shiritori" },
            ]}
          />

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] flex items-center justify-center shrink-0">
                  <LinkChainIcon className="w-5 h-5" />
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
                  Nối chữ Shiritori <span className="text-[#C81E45] font-bold">(しりとり)</span>
                </h1>
              </div>
              <p className="text-sm text-[#4B5563] max-w-2xl leading-relaxed">
                Đấu trí nối từ tiếng Nhật cùng AI. Dùng âm cuối của từ trước để gọi từ mới, học ngay nghĩa tiếng Việt, câu ví dụ và lưu nhanh vào Sổ tay.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {phase === "PLAYING" && (
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-[#EAECEF] text-[#374151] hover:border-[#D1D5DB] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {muted ? "Âm thanh: Tắt" : "Âm thanh: Bật"}
                </button>
              )}
              <Link
                href="/entertainment"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-[#EAECEF] text-[#374151] hover:text-[#111827] hover:border-[#D1D5DB] transition-colors whitespace-nowrap"
              >
                <ChevronLeftIcon className="w-3.5 h-3.5" />
                <span>Giải trí</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Saved-to-notebook toast */}
        {savedToast && (
          <div className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 bg-[#111827] text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg">
            {savedToast}
          </div>
        )}

        {/* ================================================================= */}
        {/* PHASE 1: TITLE MENU & SETUP                                       */}
        {/* ================================================================= */}
        {phase === "TITLE_MENU" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Match Setup Card */}
            <section className="lg:col-span-8 bg-white rounded-2xl border border-[#EAECEF] overflow-hidden">
              <div className="p-6 sm:p-8 space-y-6">
                <div className="space-y-1">
                  <h2 className="text-lg sm:text-xl font-bold text-[#111827]">
                    Thiết lập trận đấu
                  </h2>
                  <p className="text-xs text-[#6B7280]">
                    Chọn trình độ AI, thời gian suy nghĩ và chế độ chơi phù hợp với mục tiêu ôn từ của bạn.
                  </p>
                </div>

                {/* Difficulty Level */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-[#374151]">
                    Trình độ từ vựng AI
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {LEVEL_OPTIONS.map((opt) => {
                      const active = level === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setLevel(opt.value)}
                          className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                            active
                              ? "bg-[#FFF1F3] border-[#C81E45] text-[#C81E45]"
                              : "bg-white border-[#EAECEF] text-[#374151] hover:border-[#D1D5DB]"
                          }`}
                        >
                          <div className="text-xs font-bold whitespace-nowrap">{opt.label}</div>
                          <div className={`text-[11px] mt-0.5 leading-snug ${active ? "text-[#9F1239]" : "text-[#6B7280]"}`}>
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mode & Timer */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2.5">
                    <label className="block text-xs font-bold text-[#374151]">
                      Chế độ chơi
                    </label>
                    <div className="grid grid-cols-2 gap-2 p-1 bg-[#F3F4F6] rounded-xl">
                      <button
                        type="button"
                        onClick={() => setMatchMode("endless")}
                        className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          matchMode === "endless"
                            ? "bg-white text-[#111827] shadow-2xs"
                            : "text-[#6B7280] hover:text-[#111827]"
                        }`}
                      >
                        Vô tận (Kỷ lục)
                      </button>
                      <button
                        type="button"
                        onClick={() => setMatchMode("target15")}
                        className={`px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          matchMode === "target15"
                            ? "bg-white text-[#111827] shadow-2xs"
                            : "text-[#6B7280] hover:text-[#111827]"
                        }`}
                      >
                        Thử thách 15 lượt
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <label className="block text-xs font-bold text-[#374151]">
                      Thời gian mỗi lượt
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#F3F4F6] rounded-xl">
                      {TIMER_OPTIONS.map((t) => (
                        <button
                          key={t.value}
                          type="button"
                          onClick={() => setTimerSeconds(t.value)}
                          className={`px-2 py-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            timerSeconds === t.value
                              ? "bg-white text-[#111827] shadow-2xs"
                              : "text-[#6B7280] hover:text-[#111827]"
                          }`}
                        >
                          {t.value === 0 ? "Tự do" : `${t.value}s`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Input Helper Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAECEF]">
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-[#111827]">
                      Tự động đổi Romaji → Hiragana khi gõ
                    </div>
                    <p className="text-xs text-[#6B7280]">
                      Gõ trực tiếp kiểu <span className="font-mono text-[#111827]">ringo → りんご</span> mà không cần bật bàn phím tiếng Nhật. Tắt nếu muốn gõ Kanji bằng bộ gõ IME.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAutoRomaji((v) => !v)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      autoRomaji
                        ? "bg-[#FFF1F3] border-[#FBD5DC] text-[#C81E45]"
                        : "bg-white border-[#EAECEF] text-[#4B5563]"
                    }`}
                  >
                    {autoRomaji ? "Romaji → Kana: Bật" : "Romaji → Kana: Tắt"}
                  </button>
                </div>

                {/* Start CTA */}
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={startNewGame}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Bắt đầu nối chữ</span>
                    <ChevronRightIcon className="w-4 h-4" />
                  </button>
                  <span className="text-xs text-[#6B7280]">
                    Mỗi ván có {MAX_HINTS} lượt gợi ý thông minh · Lưu từ trực tiếp vào Sổ tay
                  </span>
                </div>
              </div>

              {/* Personal Records Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECEF] border-t border-[#EAECEF] bg-[#FAFAFB]">
                <div className="px-5 py-4">
                  <div className="text-[11px] font-medium text-[#6B7280]">Chuỗi dài nhất</div>
                  <div className="text-lg font-extrabold text-[#111827] tabular-nums mt-0.5">
                    {stats.bestStreak} <span className="text-xs font-semibold text-[#6B7280]">lượt</span>
                  </div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-[11px] font-medium text-[#6B7280]">Điểm cao nhất</div>
                  <div className="text-lg font-extrabold text-[#C81E45] tabular-nums mt-0.5">
                    {stats.bestScore}
                  </div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-[11px] font-medium text-[#6B7280]">Tổng từ đã gặp</div>
                  <div className="text-lg font-extrabold text-[#111827] tabular-nums mt-0.5">
                    {stats.totalWordsPlayed}
                  </div>
                </div>
                <div className="px-5 py-4">
                  <div className="text-[11px] font-medium text-[#6B7280]">Số ván đã chơi</div>
                  <div className="text-lg font-extrabold text-[#111827] tabular-nums mt-0.5">
                    {stats.totalGames}
                  </div>
                </div>
              </div>
            </section>

            {/* Right: Authentic Shiritori Rules & Recent History */}
            <aside className="lg:col-span-4 space-y-5">
              <div className="bg-white rounded-2xl border border-[#EAECEF] p-6 space-y-4">
                <h2 className="text-base font-bold text-[#111827]">Luật chơi Shiritori chuẩn Nhật</h2>
                <ol className="space-y-3 text-xs text-[#4B5563] leading-relaxed">
                  <li className="flex gap-2.5">
                    <span className="font-mono font-bold text-[#C81E45] shrink-0">01.</span>
                    <span>
                      Từ của bạn phải là <strong className="text-[#111827]">danh từ tiếng Nhật có thật</strong> (ít nhất 2 ký tự Kana), bắt đầu bằng đúng âm Kana cuối của từ trước. Ví dụ: <strong className="text-[#111827]">さく<span className="text-[#C81E45]">ら</span> → <span className="text-[#C81E45]">ら</span>いしゅう</strong>.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-mono font-bold text-[#C81E45] shrink-0">02.</span>
                    <span>
                      <strong className="text-[#111827]">Cấm kết thúc bằng 「ん」</strong>: nếu bạn nối một từ kết thúc bằng 「ん」 (như みかん, ラーメン), bạn sẽ thua ngay lập tức.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-mono font-bold text-[#C81E45] shrink-0">03.</span>
                    <span>
                      <strong className="text-[#111827]">Không lặp lại từ cũ</strong> đã xuất hiện trong cùng ván đấu.
                    </span>
                  </li>
                  <li className="flex gap-2.5">
                    <span className="font-mono font-bold text-[#C81E45] shrink-0">04.</span>
                    <span>
                      <strong className="text-[#111827]">Quy tắc âm kéo dài &amp; âm nhỏ</strong>: bỏ dấu 「ー」 ở cuối (コーヒー → <strong className="text-[#C81E45]">ひ</strong>); âm nhỏ ゃ/ゅ/ょ nối theo âm lớn hoặc ghép (医者 いしゃ → <strong className="text-[#C81E45]">や</strong> hoặc <strong className="text-[#C81E45]">しゃ</strong>).
                    </span>
                  </li>
                </ol>
              </div>

              {stats.recentMatches.length > 0 && (
                <div className="bg-white rounded-2xl border border-[#EAECEF] p-6 space-y-3">
                  <h2 className="text-sm font-bold text-[#111827]">Ván đấu gần đây</h2>
                  <div className="divide-y divide-[#EAECEF]">
                    {stats.recentMatches.slice(0, 5).map((m) => (
                      <div key={m.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#111827] truncate">
                            {m.outcome === "victory"
                              ? "Chiến thắng"
                              : m.outcome === "defeat"
                              ? "Thua cuộc"
                              : "Kết thúc"}
                            <span className="text-[#9CA3AF] font-normal"> · {m.level}</span>
                          </div>
                          <div className="text-[11px] text-[#6B7280] tabular-nums">
                            {m.turns} lượt · {m.wordCount} từ · {m.date}
                          </div>
                        </div>
                        <div className="font-bold text-[#C81E45] tabular-nums shrink-0">
                          {m.score} đ
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}

        {/* ================================================================= */}
        {/* PHASE 2: ACTIVE PLAY ARENA                                        */}
        {/* ================================================================= */}
        {phase === "PLAYING" && latestWord && requiredKanaInfo && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Main Arena Column */}
            <section className="lg:col-span-8 flex flex-col gap-4">
              {/* Dominant Anchor: Current Active Word & Required Next Kana */}
              <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-[#6B7280]">
                      <span className="font-semibold text-[#111827]">
                        {latestWord.speaker === "starter"
                          ? "Từ mở màn"
                          : latestWord.speaker === "ai"
                          ? "AI vừa nối"
                          : "Bạn vừa nối"}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{latestWord.level}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Từ thứ {chain.length}</span>
                    </div>

                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="text-3xl sm:text-4xl font-extrabold text-[#111827] tracking-tight">
                        {latestWord.kanji}
                      </span>
                      <HighlightedHiragana
                        hiragana={latestWord.hiragana}
                        highlightLast
                        className="text-lg sm:text-xl text-[#4B5563]"
                      />
                    </div>

                    <p className="text-sm font-medium text-[#374151]">
                      Nghĩa: <strong className="text-[#111827]">{latestWord.meaning}</strong>
                    </p>

                    {latestWord.exampleJa && (
                      <p className="text-xs text-[#6B7280] leading-relaxed pt-0.5">
                        {latestWord.exampleJa}
                        {latestWord.exampleVi ? ` — ${latestWord.exampleVi}` : ""}
                      </p>
                    )}

                    <div className="pt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => speakJapanese(latestWord.kanji || latestWord.hiragana, `active-${latestWord.id}`)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#F8F9FA] hover:bg-[#F3F4F6] text-[#374151] border border-[#EAECEF] transition-colors cursor-pointer"
                      >
                        <VolumeIcon className={`w-3.5 h-3.5 ${speakingId === `active-${latestWord.id}` ? "text-[#C81E45]" : ""}`} />
                        <span>{speakingId === `active-${latestWord.id}` ? "Đang đọc..." : "Nghe phát âm"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedWordForNotebook(latestWord)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] transition-colors cursor-pointer"
                      >
                        <BookmarkIcon className="w-3.5 h-3.5" />
                        <span>Lưu sổ tay</span>
                      </button>
                    </div>
                  </div>

                  {/* Next Required Kana Target Tile */}
                  <div className="shrink-0 sm:text-right flex sm:flex-col items-center sm:items-end justify-between gap-2 pt-3 sm:pt-0 border-t sm:border-t-0 border-[#EAECEF]">
                    <span className="text-xs font-semibold text-[#6B7280]">
                      Nối bắt đầu bằng âm
                    </span>
                    <div className="flex items-center justify-center min-w-[76px] h-[76px] px-4 rounded-2xl bg-[#FFF1F3] border border-[#FBD5DC]">
                      <span className="text-4xl font-extrabold text-[#C81E45]">
                        {requiredKanaInfo.primary}
                      </span>
                    </div>
                    {requiredKanaInfo.alternatives.length > 1 && (
                      <span className="text-[11px] font-medium text-[#6B7280]">
                        Hoặc: <strong className="text-[#111827]">{requiredKanaInfo.alternatives[1]}</strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Input Dock (Always immediately reachable without scrolling) */}
              <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5 space-y-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSubmitWord();
                  }}
                  className="flex flex-col sm:flex-row gap-2.5"
                >
                  <div className="relative flex-1">
                    <input
                      ref={inputRef}
                      type="text"
                      value={inputValue}
                      onChange={(e) => handleInputChange(e.target.value)}
                      disabled={submitting}
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={
                        autoRomaji
                          ? `Nhập từ bắt đầu bằng 「${requiredKanaInfo.primary}」 (gõ Romaji hoặc Kana)...`
                          : `Nhập Kanji hoặc Kana bắt đầu bằng 「${requiredKanaInfo.primary}」...`
                      }
                      className="w-full h-12 rounded-xl border border-[#D1D5DB] bg-white px-4 text-base font-medium text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/15 disabled:bg-[#F9FAFB]"
                    />
                    {autoRomaji && inputValue.trim() && liveKanaPreview !== inputValue.trim() && (
                      <div className="mt-1.5 text-xs text-[#6B7280]">
                        Chuyển đổi: <strong className="text-[#111827]">{liveKanaPreview}</strong>
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !inputValue.trim()}
                    className="h-12 px-6 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                        <span>AI đang kiểm tra...</span>
                      </>
                    ) : (
                      <span>Gửi từ</span>
                    )}
                  </button>
                </form>

                {/* Live Kana Helper + Romaji Toggle Row */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-h-[18px]">
                    {feedbackError ? (
                      <span className="font-semibold text-red-600">{feedbackError}</span>
                    ) : networkError ? (
                      <div className="flex flex-wrap items-center gap-2 text-red-600 font-semibold">
                        <span>{networkError}</span>
                        <button
                          type="button"
                          onClick={() => handleSubmitWord()}
                          className="inline-flex items-center gap-1 text-[#C81E45] underline hover:no-underline cursor-pointer"
                        >
                          <RefreshIcon className="w-3.5 h-3.5" />
                          <span>Thử gửi lại</span>
                        </button>
                      </div>
                    ) : liveInputStatus ? (
                      <span
                        className={
                          liveInputStatus.kind === "danger"
                            ? "font-bold text-red-600"
                            : liveInputStatus.kind === "warn"
                            ? "font-semibold text-amber-700"
                            : liveInputStatus.kind === "ok"
                            ? "font-semibold text-emerald-700"
                            : "text-[#6B7280]"
                        }
                      >
                        {liveInputStatus.text}
                      </span>
                    ) : (
                      <span className="text-[#6B7280]">
                        Gõ từ rồi nhấn <strong className="text-[#374151]">Enter</strong> để đối đáp với AI.
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setAutoRomaji((v) => !v)}
                    className="text-xs font-semibold text-[#4B5563] hover:text-[#111827] underline decoration-[#D1D5DB] underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    {autoRomaji ? "Đang bật Romaji → Kana" : "Đang dùng bộ gõ IME"}
                  </button>
                </div>
              </div>

              {/* Word Chain Timeline */}
              <div className="bg-white rounded-2xl border border-[#EAECEF] overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#EAECEF] flex items-center justify-between">
                  <h2 className="text-sm font-bold text-[#111827]">
                    Chuỗi nối chữ <span className="text-[#6B7280] font-normal tabular-nums">({chain.length} từ)</span>
                  </h2>
                  <span className="text-xs text-[#6B7280]">
                    Bấm loa để nghe · Lưu từ hay vào Sổ tay
                  </span>
                </div>

                <div className="max-h-[420px] overflow-y-auto p-4 sm:p-5 space-y-3">
                  {chain.map((item, idx) => {
                    const isPlayer = item.speaker === "player";
                    const isLatest = idx === chain.length - 1;
                    return (
                      <div
                        key={item.id}
                        className={`flex ${isPlayer ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`w-full sm:max-w-[82%] rounded-xl p-3.5 border transition-colors ${
                            isPlayer
                              ? "bg-[#FFF1F3]/60 border-[#FBD5DC]"
                              : isLatest
                              ? "bg-[#FAFAFB] border-[#D1D5DB]"
                              : "bg-[#FAFAFB] border-[#EAECEF]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280] mb-1">
                            <div className="flex items-center gap-1.5">
                              <span className={`font-bold ${isPlayer ? "text-[#C81E45]" : "text-[#111827]"}`}>
                                {item.speaker === "starter"
                                  ? "Mở màn"
                                  : isPlayer
                                  ? "Bạn"
                                  : `AI (${item.level})`}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">#{idx + 1}</span>
                              {item.points ? (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold text-emerald-700 tabular-nums">
                                    +{item.points} đ
                                  </span>
                                </>
                              ) : null}
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => speakJapanese(item.kanji || item.hiragana, item.id)}
                                title="Nghe phát âm"
                                aria-label={`Nghe phát âm ${item.kanji}`}
                                className="p-1.5 rounded-lg text-[#4B5563] hover:text-[#C81E45] hover:bg-white transition-colors cursor-pointer"
                              >
                                <VolumeIcon className={`w-3.5 h-3.5 ${speakingId === item.id ? "text-[#C81E45]" : ""}`} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedWordForNotebook(item)}
                                title="Lưu vào Sổ tay"
                                aria-label={`Lưu ${item.kanji} vào Sổ tay`}
                                className="p-1.5 rounded-lg text-[#4B5563] hover:text-[#C81E45] hover:bg-white transition-colors cursor-pointer"
                              >
                                <BookmarkIcon className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                            <span className="text-lg font-extrabold text-[#111827]">
                              {item.kanji}
                            </span>
                            <HighlightedHiragana
                              hiragana={item.hiragana}
                              highlightFirst={idx > 0}
                              highlightLast
                              className="text-sm text-[#4B5563]"
                            />
                            <span className="text-xs text-[#374151]">
                              — {item.meaning}
                            </span>
                          </div>

                          {item.exampleJa && (
                            <p className="text-[11px] text-[#6B7280] mt-1.5 leading-relaxed">
                              {item.exampleJa}
                              {item.exampleVi ? ` (${item.exampleVi})` : ""}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={chainEndRef} />
                </div>
              </div>
            </section>

            {/* Right Sidebar: Match HUD & Progressive Hint System */}
            <aside className="lg:col-span-4 space-y-4">
              {/* Match Metrics Card */}
              <div className="bg-white rounded-2xl border border-[#EAECEF] overflow-hidden">
                <div className="p-5 grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-[11px] font-medium text-[#6B7280]">Điểm trận này</div>
                    <div className="text-2xl font-extrabold text-[#C81E45] tabular-nums mt-0.5">
                      {score}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-[#6B7280]">
                      {matchMode === "target15" ? "Tiến độ mục tiêu" : "Chuỗi nối đúng"}
                    </div>
                    <div className="text-2xl font-extrabold text-[#111827] tabular-nums mt-0.5">
                      {matchMode === "target15" ? `${playerTurns}/${TARGET_TURNS}` : playerTurns}
                    </div>
                  </div>
                </div>

                {timerSeconds > 0 && (
                  <div className="px-5 py-4 border-t border-[#EAECEF] space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#374151]">Thời gian còn lại</span>
                      <span
                        className={`font-mono font-extrabold tabular-nums ${
                          timeLeft <= 5 ? "text-red-600" : "text-[#111827]"
                        }`}
                      >
                        {timeLeft}s {timeLeft <= 5 ? "· Sắp hết giờ" : ""}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#F3F4F6] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          timeLeft <= 5 ? "bg-red-600" : "bg-[#C81E45]"
                        }`}
                        style={{ width: `${Math.max(0, Math.min(100, (timeLeft / timerSeconds) * 100))}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="px-5 py-3.5 border-t border-[#EAECEF] bg-[#FAFAFB] flex items-center justify-between text-xs text-[#6B7280]">
                  <span>
                    Cấp độ: <strong className="text-[#111827]">{level}</strong>
                  </span>
                  <span>
                    Kỷ lục: <strong className="text-[#111827] tabular-nums">{stats.bestStreak} lượt</strong>
                  </span>
                </div>
              </div>

              {/* Progressive Hint Card */}
              <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#111827]">Gợi ý học từ</h3>
                    <p className="text-[11px] text-[#6B7280] tabular-nums">
                      Còn {hintsRemaining}/{MAX_HINTS} lượt gợi ý trong ván này
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleRequestHints}
                    disabled={loadingHints || hintsRemaining <= 0 || activeHints.length > 0 || submitting}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] transition-colors cursor-pointer disabled:opacity-45 whitespace-nowrap"
                  >
                    {loadingHints
                      ? "Đang tìm..."
                      : activeHints.length > 0
                      ? "Đã mở gợi ý"
                      : "Mở gợi ý"}
                  </button>
                </div>

                {hintError && (
                  <p className="text-xs text-red-600 font-medium">{hintError}</p>
                )}

                {activeHints.length > 0 ? (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-[#6B7280]">
                      Gợi ý nghĩa trước để bạn tự nhớ. Nếu vẫn bí, bấm <strong className="text-[#111827]">Xem từ</strong> để học và điền nhanh:
                    </p>
                    {activeHints.map((hint, idx) => {
                      const revealed = !!revealedHintIndexes[idx];
                      return (
                        <div
                          key={`${hint.hiragana}-${idx}`}
                          className="p-3 rounded-xl bg-[#FAFAFB] border border-[#EAECEF] space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs">
                              <span className="font-bold text-[#111827]">{hint.meaning}</span>
                              <div className="text-[11px] text-[#6B7280] mt-0.5 tabular-nums">
                                Bắt đầu: <strong className="text-[#C81E45]">{hint.firstKana}</strong> · {hint.kanaLength} âm Kana · {hint.level}
                              </div>
                            </div>

                            {!revealed && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedHintIndexes((prev) => ({ ...prev, [idx]: true }))
                                }
                                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white hover:bg-[#F3F4F6] text-[#374151] border border-[#EAECEF] cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Xem từ
                              </button>
                            )}
                          </div>

                          {revealed && (
                            <div className="pt-2 border-t border-[#EAECEF] flex items-center justify-between gap-2">
                              <div className="text-xs">
                                <strong className="text-sm text-[#111827]">{hint.kanji}</strong>{" "}
                                <span className="text-[#6B7280]">({hint.hiragana})</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setInputValue(hint.hiragana);
                                  inputRef.current?.focus();
                                }}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#C81E45] hover:bg-[#A61738] text-white cursor-pointer whitespace-nowrap shrink-0"
                              >
                                Điền từ này
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[#6B7280] leading-relaxed">
                    Bí từ bắt đầu bằng <strong className="text-[#C81E45]">「{requiredKanaInfo.primary}」</strong>? Dùng gợi ý để xem nghĩa tiếng Việt và số âm tiết trước khi xem đáp án.
                  </p>
                )}
              </div>

              {/* Match Control Actions */}
              <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={startNewGame}
                  disabled={submitting}
                  className="flex-1 px-3 py-2.5 rounded-xl text-xs font-bold bg-[#F8F9FA] hover:bg-[#F3F4F6] text-[#374151] border border-[#EAECEF] transition-colors cursor-pointer whitespace-nowrap"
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
                      chain.length
                    )
                  }
                  disabled={submitting}
                  className="flex-1 px-3 py-2.5 rounded-xl text-xs font-bold bg-white hover:bg-red-50 text-red-700 border border-red-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Kết thúc &amp; Ôn từ
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* ================================================================= */}
        {/* PHASE 3: GAME OVER & VOCABULARY REVIEW                            */}
        {/* ================================================================= */}
        {phase === "GAME_OVER" && (
          <div className="space-y-6">
            {/* Summary Banner */}
            <section className="bg-white rounded-2xl border border-[#EAECEF] overflow-hidden">
              <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span
                      className={
                        endOutcome === "victory"
                          ? "text-emerald-700"
                          : endOutcome === "defeat"
                          ? "text-red-700"
                          : "text-[#C81E45]"
                      }
                    >
                      {endOutcome === "victory"
                        ? "Chiến thắng AI"
                        : endOutcome === "defeat"
                        ? "Kết thúc lượt đấu"
                        : "Tổng kết ván chơi"}
                    </span>
                    <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
                    <span className="text-[#6B7280]">Cấp độ {level}</span>
                    {isNewRecord && (
                      <>
                        <span aria-hidden="true" className="text-[#9CA3AF]">·</span>
                        <span className="text-[#C81E45] font-bold">Kỷ lục mới</span>
                      </>
                    )}
                  </div>

                  <h2 className="text-2xl font-extrabold text-[#111827]">
                    {endOutcome === "victory"
                      ? "Chúc mừng bạn đã thắng AI!"
                      : endOutcome === "defeat"
                      ? "Trận đấu kết thúc!"
                      : "Hoàn thành phiên luyện nối chữ"}
                  </h2>
                  <p className="text-sm text-[#4B5563] leading-relaxed">{endReason}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={startNewGame}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <RefreshIcon className="w-4 h-4" />
                    <span>Chơi lại ngay</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhase("TITLE_MENU")}
                    className="px-4 py-3 rounded-xl bg-white hover:bg-[#F8F9FA] text-[#374151] border border-[#EAECEF] text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Đổi cài đặt
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECEF] border-t border-[#EAECEF] bg-[#FAFAFB]">
                <div className="px-6 py-4">
                  <div className="text-[11px] font-medium text-[#6B7280]">Điểm đạt được</div>
                  <div className="text-xl font-extrabold text-[#C81E45] tabular-nums mt-0.5">{score}</div>
                </div>
                <div className="px-6 py-4">
                  <div className="text-[11px] font-medium text-[#6B7280]">Số lượt nối đúng</div>
                  <div className="text-xl font-extrabold text-[#111827] tabular-nums mt-0.5">{playerTurns}</div>
                </div>
                <div className="px-6 py-4">
                  <div className="text-[11px] font-medium text-[#6B7280]">Tổng từ trong ván</div>
                  <div className="text-xl font-extrabold text-[#111827] tabular-nums mt-0.5">{chain.length}</div>
                </div>
                <div className="px-6 py-4">
                  <div className="text-[11px] font-medium text-[#6B7280]">Kỷ lục chuỗi</div>
                  <div className="text-xl font-extrabold text-[#111827] tabular-nums mt-0.5">
                    {stats.bestStreak} lượt
                  </div>
                </div>
              </div>
            </section>

            {/* Full Vocabulary Review Table from the Match */}
            <section className="bg-white rounded-2xl border border-[#EAECEF] overflow-hidden">
              <div className="p-5 sm:p-6 border-b border-[#EAECEF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    Ôn tập từ vựng trong ván đấu ({reviewItems.length} từ)
                  </h3>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Nghe lại phát âm và lưu các từ mới AI vừa đưa ra vào Sổ tay cá nhân để ôn bằng Flashcard.
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-xl shrink-0 self-start">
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
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        reviewFilter === tab.key
                          ? "bg-white text-[#111827] shadow-2xs"
                          : "text-[#6B7280] hover:text-[#111827]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[#EAECEF]">
                {reviewItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAFAFB] transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <span className="text-xs font-mono text-[#9CA3AF] tabular-nums">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span className="text-base font-extrabold text-[#111827]">
                          {item.kanji}
                        </span>
                        <HighlightedHiragana
                          hiragana={item.hiragana}
                          highlightLast
                          className="text-sm text-[#4B5563]"
                        />
                        <span className="text-xs text-[#6B7280]">
                          · {item.speaker === "player" ? "Bạn" : "AI"} · {item.level}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-[#374151]">{item.meaning}</div>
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
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-[#F3F4F6] text-[#374151] border border-[#EAECEF] transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <VolumeIcon className={`w-3.5 h-3.5 ${speakingId === `rev-${item.id}` ? "text-[#C81E45]" : ""}`} />
                        <span>Nghe</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedWordForNotebook(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] transition-colors cursor-pointer whitespace-nowrap"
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
      </div>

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

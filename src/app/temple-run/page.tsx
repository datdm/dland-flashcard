"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { useNotebooks } from "@/hooks/useNotebooks";
import { getCurriculumRepository } from "@/lib/repositories";
import { useHiddenCurriculums } from "@/hooks/useHiddenCurriculums";
import { CurriculumBook } from "@/lib/repositories/types";
import { templeRunAudio } from "@/lib/templeRunAudio";
import TempleRunCanvas, {
  ActivePromptBanner,
  TempleRunQuizMode,
  TempleRunStats,
  TempleRunWord,
} from "@/components/temple-run/TempleRunCanvas";
import { ChevronLeftIcon, RefreshIcon, VolumeIcon } from "@/components/NavIcons";

type GamePhase = "lobby" | "playing" | "gameover";
type VocabSourceType = "curriculum" | "notebook";

interface BestRecord {
  bestScore: number;
  bestDistance: number;
  bestCombo: number;
  totalRuns: number;
}

const EMPTY_BEST: BestRecord = {
  bestScore: 0,
  bestDistance: 0,
  bestCombo: 0,
  totalRuns: 0,
};

const INITIAL_STATS: TempleRunStats = {
  score: 0,
  distance: 0,
  coins: 0,
  combo: 0,
  maxCombo: 0,
  correctCount: 0,
  wrongCount: 0,
  hearts: 3,
  maxHearts: 3,
  speedLevel: 1,
  missedWords: [],
};

const FALLBACK_WORDS_BY_LANG: Record<string, TempleRunWord[]> = {
  ja: [
    { id: "fb-ja-1", word: "学校", reading: "がっこう", meaning: "Trường học" },
    { id: "fb-ja-2", word: "先生", reading: "せんせい", meaning: "Giáo viên" },
    { id: "fb-ja-3", word: "友達", reading: "ともだち", meaning: "Bạn bè" },
    { id: "fb-ja-4", word: "食べる", reading: "たべる", meaning: "Ăn" },
    { id: "fb-ja-5", word: "飲む", reading: "のむ", meaning: "Uống" },
    { id: "fb-ja-6", word: "走る", reading: "はしる", meaning: "Chạy" },
    { id: "fb-ja-7", word: "時間", reading: "じかん", meaning: "Thời gian" },
    { id: "fb-ja-8", word: "天気", reading: "てんき", meaning: "Thời tiết" },
    { id: "fb-ja-9", word: "桜", reading: "さくら", meaning: "Hoa anh đào" },
    { id: "fb-ja-10", word: "神社", reading: "じんじゃ", meaning: "Đền Thần đạo" },
  ],
  en: [
    { id: "fb-en-1", word: "Journey", reading: "/ˈdʒɜːrni/", meaning: "Hành trình" },
    { id: "fb-en-2", word: "Challenge", reading: "/ˈtʃælɪndʒ/", meaning: "Thử thách" },
    { id: "fb-en-3", word: "Victory", reading: "/ˈvɪktəri/", meaning: "Chiến thắng" },
    { id: "fb-en-4", word: "Ancient", reading: "/ˈeɪnʃənt/", meaning: "Cổ đại" },
    { id: "fb-en-5", word: "Bridge", reading: "/brɪdʒ/", meaning: "Cây cầu" },
    { id: "fb-en-6", word: "Treasure", reading: "/ˈtreʒər/", meaning: "Kho báu" },
    { id: "fb-en-7", word: "Escape", reading: "/ɪˈskeɪp/", meaning: "Trốn thoát" },
    { id: "fb-en-8", word: "Speed", reading: "/spiːd/", meaning: "Tốc độ" },
  ],
  de: [
    { id: "fb-de-1", word: "Schule", meaning: "Trường học" },
    { id: "fb-de-2", word: "Freund", meaning: "Bạn bè" },
    { id: "fb-de-3", word: "Wasser", meaning: "Nước" },
    { id: "fb-de-4", word: "Zeit", meaning: "Thời gian" },
    { id: "fb-de-5", word: "Laufen", meaning: "Chạy" },
    { id: "fb-de-6", word: "Haus", meaning: "Ngôi nhà" },
  ],
};

function resolveTtsLang(code: string): string {
  if (code === "en") return "en-US";
  if (code === "de") return "de-DE";
  if (code === "ko") return "ko-KR";
  if (code === "zh") return "zh-CN";
  return "ja-JP";
}

function getBestStorageKey(langCode: string) {
  return `dland_temple_run_best_${langCode}`;
}

function loadBestRecord(langCode: string): BestRecord {
  if (typeof window === "undefined") return EMPTY_BEST;
  try {
    const raw = localStorage.getItem(getBestStorageKey(langCode));
    if (!raw) return EMPTY_BEST;
    const parsed = JSON.parse(raw) as Partial<BestRecord>;
    return {
      bestScore: Number(parsed.bestScore) || 0,
      bestDistance: Number(parsed.bestDistance) || 0,
      bestCombo: Number(parsed.bestCombo) || 0,
      totalRuns: Number(parsed.totalRuns) || 0,
    };
  } catch {
    return EMPTY_BEST;
  }
}

function saveBestRecord(langCode: string, stats: TempleRunStats): { record: BestRecord; isNewRecord: boolean } {
  const prev = loadBestRecord(langCode);
  const isNewRecord = stats.score > prev.bestScore && stats.score > 0;
  const next: BestRecord = {
    bestScore: Math.max(prev.bestScore, stats.score),
    bestDistance: Math.max(prev.bestDistance, stats.distance),
    bestCombo: Math.max(prev.bestCombo, stats.maxCombo),
    totalRuns: prev.totalRuns + 1,
  };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(getBestStorageKey(langCode), JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return { record: next, isNewRecord };
}

function speakPreview(text: string, lang: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}

export default function TempleRunPage() {
  const { activeLanguage } = useLanguageSetting();
  const { notebooks } = useNotebooks();
  const { isCurriculumHidden } = useHiddenCurriculums();

  const [phase, setPhase] = useState<GamePhase>("lobby");
  const [sourceType, setSourceType] = useState<VocabSourceType>("curriculum");
  const [selectedBookId, setSelectedBookId] = useState<string>("all");
  const [selectedNotebookId, setSelectedNotebookId] = useState<string>("all");
  const [quizMode, setQuizMode] = useState<TempleRunQuizMode>("meaning_to_word");
  const [muted, setMuted] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [books, setBooks] = useState<CurriculumBook[]>([]);
  const [loadingVocab, setLoadingVocab] = useState(true);
  const [bestRecord, setBestRecord] = useState<BestRecord>(EMPTY_BEST);
  const [isNewRecord, setIsNewRecord] = useState(false);

  const [runKey, setRunKey] = useState(0);
  const [stats, setStats] = useState<TempleRunStats>(INITIAL_STATS);
  const [activePrompt, setActivePrompt] = useState<ActivePromptBanner | null>(null);
  const [currentLane, setCurrentLane] = useState<-1 | 0 | 1>(0);

  const arenaRef = useRef<HTMLDivElement | null>(null);
  const ttsLang = resolveTtsLang(activeLanguage.code);

  // Sync mute state
  useEffect(() => {
    templeRunAudio.muted = muted;
  }, [muted]);

  // Load best record per active language
  useEffect(() => {
    setBestRecord(loadBestRecord(activeLanguage.code));
    setSelectedBookId("all");
    setSelectedNotebookId("all");
  }, [activeLanguage.code]);

  // Load curriculum books for active language
  useEffect(() => {
    let mounted = true;
    setLoadingVocab(true);
    async function loadBooks() {
      try {
        const repo = getCurriculumRepository();
        const groups = await repo.getCurriculums(activeLanguage.code);
        const allBooks: CurriculumBook[] = [];
        for (const g of groups || []) {
          for (const b of g.books || []) {
            if (!isCurriculumHidden(b.id)) {
              const hasVocab = (b.lessons || []).some((l) => (l.vocabulary?.length || 0) > 0);
              if (hasVocab) allBooks.push(b);
            }
          }
        }
        if (mounted) {
          setBooks(allBooks);
        }
      } catch {
        if (mounted) setBooks([]);
      } finally {
        if (mounted) setLoadingVocab(false);
      }
    }
    loadBooks();
    return () => {
      mounted = false;
    };
  }, [activeLanguage.code, isCurriculumHidden]);

  // Build deduplicated word pool for the selected source
  const wordPool = useMemo<TempleRunWord[]>(() => {
    const seen = new Set<string>();
    const list: TempleRunWord[] = [];

    const pushVocab = (id: string, kanji?: string, hiragana?: string, phonetic?: string, meaning?: string) => {
      const m = (meaning || "").trim();
      const main = (kanji || hiragana || "").trim();
      if (!m || !main) return;
      const key = `${main.toLowerCase()}__${m.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      const reading =
        kanji && hiragana && kanji.trim() !== hiragana.trim()
          ? hiragana.trim()
          : phonetic?.trim() || undefined;
      list.push({ id, word: main, reading, meaning: m });
    };

    if (sourceType === "curriculum") {
      const targetBooks =
        selectedBookId === "all" ? books : books.filter((b) => b.id === selectedBookId);
      for (const b of targetBooks) {
        for (const lesson of b.lessons || []) {
          for (const v of lesson.vocabulary || []) {
            pushVocab(v.id, v.kanji, v.hiragana, v.phonetic, v.meaning);
          }
        }
      }
    } else {
      const targetNotebooks =
        selectedNotebookId === "all" ? notebooks : notebooks.filter((n) => n.id === selectedNotebookId);
      for (const nb of targetNotebooks) {
        for (const v of nb.vocabulary || []) {
          pushVocab(v.id, v.kanji, v.hiragana, v.phonetic, v.meaning);
        }
      }
    }

    if (list.length < 3) {
      return FALLBACK_WORDS_BY_LANG[activeLanguage.code] || FALLBACK_WORDS_BY_LANG.ja;
    }
    return list;
  }, [sourceType, selectedBookId, selectedNotebookId, books, notebooks, activeLanguage.code]);

  // Pause shortcut (P / Escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase !== "playing") return;
      if (e.key === "p" || e.key === "P" || e.key === "Escape") {
        setIsPaused((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && arenaRef.current) {
        await arenaRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen restrictions
    }
  };

  const handleStartGame = () => {
    setStats(INITIAL_STATS);
    setActivePrompt(null);
    setCurrentLane(0);
    setIsNewRecord(false);
    setIsPaused(false);
    setRunKey((k) => k + 1);
    setPhase("playing");
  };

  const handleGameOver = useCallback(
    (finalStats: TempleRunStats) => {
      setStats(finalStats);
      const { record, isNewRecord: achieved } = saveBestRecord(activeLanguage.code, finalStats);
      setBestRecord(record);
      setIsNewRecord(achieved);
      setPhase("gameover");
    },
    [activeLanguage.code]
  );

  const sendControl = (action: "left" | "right" | "jump" | "slide" | "lane:-1" | "lane:0" | "lane:1") => {
    window.dispatchEvent(new CustomEvent("temple-run-control", { detail: action }));
  };

  const accuracyPct = useMemo(() => {
    const total = stats.correctCount + stats.wrongCount;
    if (total === 0) return 100;
    return Math.round((stats.correctCount / total) * 100);
  }, [stats.correctCount, stats.wrongCount]);

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] pb-20">
      <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/entertainment"
              className="w-9 h-9 rounded-xl bg-white border border-[#EAECEF] hover:bg-[#FFF1F3] hover:border-[#FBD5DC] text-[#374151] hover:text-[#C81E45] flex items-center justify-center transition-colors shrink-0"
              title="Quay lại Giải trí"
            >
              <ChevronLeftIcon className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold text-[#111827] tracking-tight truncate">
                Temple Run Từ Vựng
              </h1>
              <p className="text-xs text-[#6B7280] truncate">
                Chạy vô tận vượt cổng Torii · Luyện phản xạ từ vựng {activeLanguage.name}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                muted
                  ? "bg-gray-100 border-gray-200 text-gray-500"
                  : "bg-white border-[#EAECEF] text-[#374151] hover:bg-[#F8F9FA]"
              }`}
            >
              {muted ? "🔇 Tắt âm" : "🔊 Âm thanh"}
            </button>
            <button
              type="button"
              onClick={() => setTtsEnabled((t) => !t)}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                !ttsEnabled
                  ? "bg-gray-100 border-gray-200 text-gray-500"
                  : "bg-white border-[#EAECEF] text-[#374151] hover:bg-[#F8F9FA]"
              }`}
            >
              {ttsEnabled ? "🗣️ Đọc từ: Bật" : "🗣️ Đọc từ: Tắt"}
            </button>
          </div>
        </div>

        {/* LOBBY PHASE */}
        {phase === "lobby" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Hero & Config */}
            <div className="lg:col-span-8 bg-white rounded-2xl border border-[#EAECEF] overflow-hidden shadow-xs">
              <div className="relative h-44 sm:h-52 bg-gradient-to-br from-[#0F172A] via-[#2D1B4E] to-[#881337] overflow-hidden">
                <img
                  src="/images/game_cover_temple_run.svg"
                  alt="Temple Run Từ Vựng"
                  className="w-full h-full object-cover opacity-90"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/90 via-[#0F172A]/25 to-transparent" />
                <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-4">
                  <div>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#C81E45] text-white text-[10px] font-bold uppercase tracking-wider">
                      Endless Runner · {activeLanguage.name}
                    </span>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-white mt-1">
                      Đền Thần Torii — Chạy Vượt Cổng Từ Vựng
                    </h2>
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-5">
                {/* Vocab Source Picker */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-[#374151] uppercase tracking-wide">
                    1. Nguồn từ vựng ({activeLanguage.name})
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSourceType("curriculum")}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        sourceType === "curriculum"
                          ? "bg-[#FFF1F3] border-[#C81E45] text-[#C81E45]"
                          : "bg-white border-[#EAECEF] text-[#374151] hover:bg-[#F8F9FA]"
                      }`}
                    >
                      <div className="text-xs font-extrabold">📚 Giáo trình</div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        {loadingVocab ? "Đang tải..." : `${books.length} giáo trình có sẵn`}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceType("notebook")}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        sourceType === "notebook"
                          ? "bg-[#FFF1F3] border-[#C81E45] text-[#C81E45]"
                          : "bg-white border-[#EAECEF] text-[#374151] hover:bg-[#F8F9FA]"
                      }`}
                    >
                      <div className="text-xs font-extrabold">📓 Sổ tay cá nhân</div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        {notebooks.length} sổ tay {activeLanguage.name}
                      </div>
                    </button>
                  </div>

                  {sourceType === "curriculum" && books.length > 0 && (
                    <select
                      value={selectedBookId}
                      onChange={(e) => setSelectedBookId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F9FA] border border-[#EAECEF] text-xs sm:text-sm font-medium text-[#111827] focus:outline-none focus:border-[#C81E45]"
                    >
                      <option value="all">Tất cả giáo trình {activeLanguage.name}</option>
                      {books.map((b) => (
                        <option key={b.id} value={b.id}>
                          [{b.level}] {b.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {sourceType === "notebook" && notebooks.length > 0 && (
                    <select
                      value={selectedNotebookId}
                      onChange={(e) => setSelectedNotebookId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F8F9FA] border border-[#EAECEF] text-xs sm:text-sm font-medium text-[#111827] focus:outline-none focus:border-[#C81E45]"
                    >
                      <option value="all">Tất cả sổ tay {activeLanguage.name}</option>
                      {notebooks.map((nb) => (
                        <option key={nb.id} value={nb.id}>
                          {nb.name} ({nb.vocabulary.length} từ)
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Quiz Direction Picker */}
                <div className="space-y-2.5">
                  <label className="block text-xs font-bold text-[#374151] uppercase tracking-wide">
                    2. Chế độ thử thách
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setQuizMode("meaning_to_word")}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        quizMode === "meaning_to_word"
                          ? "bg-[#FFF1F3] border-[#C81E45] text-[#C81E45]"
                          : "bg-white border-[#EAECEF] text-[#374151] hover:bg-[#F8F9FA]"
                      }`}
                    >
                      <div className="text-xs font-extrabold">Nghĩa Việt ➔ Chọn Từ</div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        Xem nghĩa tiếng Việt rồi chạy vào cổng có từ đúng
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuizMode("word_to_meaning")}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        quizMode === "word_to_meaning"
                          ? "bg-[#FFF1F3] border-[#C81E45] text-[#C81E45]"
                          : "bg-white border-[#EAECEF] text-[#374151] hover:bg-[#F8F9FA]"
                      }`}
                    >
                      <div className="text-xs font-extrabold">Từ vựng ➔ Chọn Nghĩa</div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        Đọc từ vựng rồi chạy vào cổng có nghĩa tiếng Việt đúng
                      </div>
                    </button>
                  </div>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-gray-100">
                  <div className="text-xs text-[#6B7280]">
                    Kho từ sẵn sàng:{" "}
                    <strong className="text-[#111827]">{wordPool.length.toLocaleString()} từ</strong>
                  </div>
                  <button
                    type="button"
                    onClick={handleStartGame}
                    className="px-7 py-3 bg-[#C81E45] hover:bg-[#A61738] text-white font-extrabold text-sm rounded-xl shadow-md shadow-[#C81E45]/20 transition-all cursor-pointer"
                  >
                    🏃 Bắt đầu chạy ngay!
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Best Stats & Controls Guide */}
            <div className="lg:col-span-4 space-y-4">
              <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 shadow-xs space-y-3.5">
                <h3 className="text-sm font-extrabold text-[#111827]">
                  🏆 Kỷ lục cá nhân ({activeLanguage.name})
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-3 rounded-xl bg-[#FFF6F8] border border-[#FBD5DC]">
                    <div className="text-[11px] text-[#6B7280] font-medium">Điểm cao nhất</div>
                    <div className="text-lg font-black text-[#C81E45] tabular-nums">
                      {bestRecord.bestScore.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8F9FA] border border-[#EAECEF]">
                    <div className="text-[11px] text-[#6B7280] font-medium">Quãng đường</div>
                    <div className="text-lg font-black text-[#111827] tabular-nums">
                      {bestRecord.bestDistance.toLocaleString()} m
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FEF3C7]/60 border border-[#FDE68A]">
                    <div className="text-[11px] text-[#92400E] font-medium">Combo tối đa</div>
                    <div className="text-lg font-black text-[#B45309] tabular-nums">
                      x{bestRecord.bestCombo}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8F9FA] border border-[#EAECEF]">
                    <div className="text-[11px] text-[#6B7280] font-medium">Lượt chạy</div>
                    <div className="text-lg font-black text-[#111827] tabular-nums">
                      {bestRecord.totalRuns}
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 shadow-xs space-y-3">
                <h3 className="text-sm font-extrabold text-[#111827]">🎮 Cách điều khiển</h3>
                <ul className="space-y-2 text-xs text-[#4B5563]">
                  <li className="flex items-center justify-between gap-2">
                    <span>Chuyển làn trái / phải</span>
                    <kbd className="px-2 py-0.5 rounded bg-gray-100 border border-gray-200 font-mono text-[11px] font-bold text-[#111827]">
                      ← → / A D
                    </kbd>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span>Nhảy qua rào gỗ thấp</span>
                    <kbd className="px-2 py-0.5 rounded bg-gray-100 border border-gray-200 font-mono text-[11px] font-bold text-[#111827]">
                      ↑ / W / Space
                    </kbd>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span>Trượt dưới xà Torii cao</span>
                    <kbd className="px-2 py-0.5 rounded bg-gray-100 border border-gray-200 font-mono text-[11px] font-bold text-[#111827]">
                      ↓ / S
                    </kbd>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span>Tạm dừng</span>
                    <kbd className="px-2 py-0.5 rounded bg-gray-100 border border-gray-200 font-mono text-[11px] font-bold text-[#111827]">
                      P / Esc
                    </kbd>
                  </li>
                </ul>
                <p className="text-[11px] text-[#9CA3AF] pt-1 border-t border-gray-100">
                  Trên điện thoại: vuốt trái/phải/lên/xuống trực tiếp trên màn hình hoặc bấm cụm nút bên dưới.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* PLAYING PHASE */}
        {phase === "playing" && (
          <div
            ref={arenaRef}
            className={`relative bg-[#0B0A14] rounded-2xl overflow-hidden border border-[#2D1B4E] shadow-xl flex flex-col ${
              isFullscreen ? "w-screen h-screen rounded-none" : "h-[74vh] min-h-[520px] max-h-[780px]"
            }`}
          >
            {/* Top HUD Overlay */}
            <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
              {/* Hearts + Combo */}
              <div className="flex items-center gap-2 pointer-events-auto">
                <div className="px-3 py-1.5 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 flex items-center gap-1 text-sm">
                  {Array.from({ length: stats.maxHearts }).map((_, idx) => (
                    <span
                      key={idx}
                      className={idx < stats.hearts ? "opacity-100 scale-100" : "opacity-25 grayscale"}
                    >
                      ❤️
                    </span>
                  ))}
                </div>
                {stats.combo >= 2 && (
                  <div className="px-3 py-1.5 rounded-xl bg-amber-500/90 text-slate-950 font-black text-xs shadow-md animate-pulse">
                    🔥 COMBO x{stats.combo}
                  </div>
                )}
              </div>

              {/* Score / Distance / Coins */}
              <div className="flex items-center gap-2 pointer-events-auto">
                <div className="px-3 py-1.5 rounded-xl bg-slate-950/75 backdrop-blur-md border border-white/15 text-white text-xs font-extrabold tabular-nums flex items-center gap-3">
                  <span>⭐ {stats.score.toLocaleString()}</span>
                  <span className="text-amber-300">🪙 {stats.coins}</span>
                  <span className="text-sky-300">{stats.distance}m</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPaused((p) => !p)}
                  className="h-8 px-2.5 rounded-xl bg-slate-950/75 hover:bg-slate-800 border border-white/15 text-white text-xs font-bold cursor-pointer"
                  title="Tạm dừng (P)"
                >
                  {isPaused ? "▶ Tiếp" : "⏸ Dừng"}
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="h-8 px-2.5 rounded-xl bg-slate-950/75 hover:bg-slate-800 border border-white/15 text-white text-xs font-bold cursor-pointer hidden sm:inline-flex items-center"
                  title="Toàn màn hình"
                >
                  {isFullscreen ? "⤢ Thoát" : "⛶ Toàn màn hình"}
                </button>
                <button
                  type="button"
                  onClick={() => setPhase("lobby")}
                  className="h-8 px-2.5 rounded-xl bg-rose-600/85 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  Thoát
                </button>
              </div>
            </div>

            {/* Fixed Top Prompt + Static 3-Lane Answer Cards (Easy to Read!) */}
            {activePrompt && !isPaused && (
              <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 w-[94%] max-w-2xl space-y-2">
                <div className="bg-slate-950/90 backdrop-blur-md border border-amber-400/80 rounded-2xl px-4 py-2 text-center shadow-xl pointer-events-none">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    {activePrompt.hintText}
                  </div>
                  <div className="text-base sm:text-xl font-black text-white mt-0.5 leading-snug">
                    {activePrompt.promptMain}
                  </div>
                  {activePrompt.promptSub && (
                    <div className="text-xs font-semibold text-amber-200 mt-0.5">
                      {activePrompt.promptSub}
                    </div>
                  )}
                </div>

                {/* 3 Fixed Lane Answer Cards matching Left / Center / Right */}
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { lane: -1 as const, tag: "1 · TRÁI", opt: activePrompt.options.left },
                      { lane: 0 as const, tag: "2 · GIỮA", opt: activePrompt.options.center },
                      { lane: 1 as const, tag: "3 · PHẢI", opt: activePrompt.options.right },
                    ] as const
                  ).map(({ lane, tag, opt }) => {
                    const isSelected = currentLane === lane;
                    return (
                      <button
                        key={lane}
                        type="button"
                        onClick={() => sendControl(`lane:${lane}`)}
                        className={`rounded-xl px-2.5 py-2 text-center transition-all cursor-pointer backdrop-blur-md border-2 ${
                          isSelected
                            ? "bg-indigo-950/95 border-amber-400 shadow-lg shadow-amber-500/20 scale-[1.02]"
                            : "bg-slate-950/85 border-white/15 hover:border-rose-400/60"
                        }`}
                      >
                        <div
                          className={`text-[10px] font-extrabold uppercase tracking-wider ${
                            isSelected ? "text-amber-300" : "text-slate-400"
                          }`}
                        >
                          {tag}
                        </div>
                        <div
                          className={`text-xs sm:text-sm font-extrabold mt-0.5 leading-snug break-words ${
                            isSelected ? "text-amber-50" : "text-white"
                          }`}
                        >
                          {opt.main}
                        </div>
                        {opt.sub && (
                          <div className="text-[10px] sm:text-[11px] font-semibold text-amber-200/90 mt-0.5 truncate">
                            {opt.sub}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2.5D Canvas */}
            <div className="flex-1 w-full h-full relative">
              <TempleRunCanvas
                key={runKey}
                words={wordPool}
                quizMode={quizMode}
                isPaused={isPaused}
                ttsLang={ttsLang}
                ttsEnabled={ttsEnabled}
                onStatsChange={setStats}
                onPromptChange={setActivePrompt}
                onLaneChange={setCurrentLane}
                onGameOver={handleGameOver}
              />

              {/* Pause Overlay */}
              {isPaused && (
                <div className="absolute inset-0 z-30 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
                  <div className="bg-white rounded-2xl p-6 max-w-xs w-full text-center space-y-4 shadow-2xl">
                    <h3 className="text-lg font-extrabold text-[#111827]">Đang tạm dừng</h3>
                    <p className="text-xs text-[#6B7280]">
                      Điểm hiện tại: <strong className="text-[#C81E45]">{stats.score.toLocaleString()}</strong> · {stats.distance}m
                    </p>
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => setIsPaused(false)}
                        className="w-full py-2.5 bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs rounded-xl cursor-pointer"
                      >
                        ▶ Tiếp tục chạy
                      </button>
                      <button
                        type="button"
                        onClick={handleStartGame}
                        className="w-full py-2.5 bg-gray-100 hover:bg-gray-200 text-[#111827] font-bold text-xs rounded-xl cursor-pointer"
                      >
                        Chơi lại từ đầu
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhase("lobby")}
                        className="w-full py-2 text-xs font-semibold text-[#6B7280] hover:text-[#111827] cursor-pointer"
                      >
                        Về sảnh chọn từ
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile / Touch On-Screen Controls */}
            <div className="sm:hidden bg-slate-950/95 border-t border-white/10 px-3 py-2.5 grid grid-cols-4 gap-2 shrink-0 z-20">
              <button
                type="button"
                onClick={() => sendControl("left")}
                className="py-3 rounded-xl bg-white/10 active:bg-[#C81E45] text-white font-extrabold text-sm cursor-pointer"
              >
                ← Trái
              </button>
              <button
                type="button"
                onClick={() => sendControl("jump")}
                className="py-3 rounded-xl bg-amber-500/20 border border-amber-400/40 active:bg-amber-500 text-amber-200 font-extrabold text-xs cursor-pointer"
              >
                ▲ Nhảy
              </button>
              <button
                type="button"
                onClick={() => sendControl("slide")}
                className="py-3 rounded-xl bg-rose-500/20 border border-rose-400/40 active:bg-rose-600 text-rose-200 font-extrabold text-xs cursor-pointer"
              >
                ▼ Trượt
              </button>
              <button
                type="button"
                onClick={() => sendControl("right")}
                className="py-3 rounded-xl bg-white/10 active:bg-[#C81E45] text-white font-extrabold text-sm cursor-pointer"
              >
                Phải →
              </button>
            </div>
          </div>
        )}

        {/* GAME OVER PHASE */}
        {phase === "gameover" && (
          <div className="max-w-3xl mx-auto space-y-5">
            <div className="bg-white rounded-2xl border border-[#EAECEF] p-6 shadow-xs text-center space-y-4">
              {isNewRecord && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-800 text-xs font-extrabold">
                  🏆 KỶ LỤC MỚI!
                </div>
              )}
              <h2 className="text-2xl font-black text-[#111827]">Kết thúc chặng chạy!</h2>
              <p className="text-xs text-[#6B7280]">
                Bạn đã chạy được <strong>{stats.distance.toLocaleString()}m</strong> và vượt qua{" "}
                <strong className="text-emerald-600">{stats.correctCount} cổng từ vựng</strong> chính xác.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className="p-3.5 rounded-xl bg-[#FFF6F8] border border-[#FBD5DC]">
                  <div className="text-[11px] text-[#6B7280]">Tổng điểm</div>
                  <div className="text-xl font-black text-[#C81E45] tabular-nums">
                    {stats.score.toLocaleString()}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-[#EAECEF]">
                  <div className="text-[11px] text-[#6B7280]">Độ chính xác</div>
                  <div className="text-xl font-black text-emerald-600 tabular-nums">
                    {accuracyPct}%
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#FEF3C7]/60 border border-[#FDE68A]">
                  <div className="text-[11px] text-[#92400E]">Combo tối đa</div>
                  <div className="text-xl font-black text-[#B45309] tabular-nums">
                    x{stats.maxCombo}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F8F9FA] border border-[#EAECEF]">
                  <div className="text-[11px] text-[#6B7280]">Xu thu thập</div>
                  <div className="text-xl font-black text-amber-600 tabular-nums">
                    🪙 {stats.coins}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleStartGame}
                  className="px-6 py-2.5 bg-[#C81E45] hover:bg-[#A61738] text-white font-extrabold text-xs sm:text-sm rounded-xl inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <RefreshIcon className="w-4 h-4" />
                  <span>Chơi lại ngay</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPhase("lobby")}
                  className="px-5 py-2.5 bg-gray-100 hover:bg-gray-200 text-[#111827] font-bold text-xs sm:text-sm rounded-xl transition-colors cursor-pointer"
                >
                  Đổi bộ từ / Chế độ
                </button>
              </div>
            </div>

            {/* Missed Words Review */}
            {stats.missedWords.length > 0 && (
              <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 shadow-xs space-y-3">
                <h3 className="text-sm font-extrabold text-[#111827]">
                  📝 Ôn lại các từ bạn đã chọn nhầm ({stats.missedWords.length})
                </h3>
                <div className="divide-y divide-gray-100">
                  {stats.missedWords.map((item, idx) => (
                    <div
                      key={`${item.word.id}-${idx}`}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-sm text-[#111827]">
                            {item.word.word}
                          </span>
                          {item.word.reading && (
                            <span className="text-xs text-[#6B7280]">{item.word.reading}</span>
                          )}
                        </div>
                        <div className="text-xs text-[#374151] mt-0.5">
                          Nghĩa đúng: <strong className="text-emerald-700">{item.word.meaning}</strong>
                          {item.chosenLabel && (
                            <span className="text-rose-500 ml-2">
                              (Đã chọn: {item.chosenLabel})
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakPreview(item.word.word, ttsLang)}
                        className="w-8 h-8 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] flex items-center justify-center shrink-0 cursor-pointer"
                        title="Nghe phát âm"
                      >
                        <VolumeIcon className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

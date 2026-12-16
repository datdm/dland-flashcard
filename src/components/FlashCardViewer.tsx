"use client";

import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { Vocabulary, getSpeechLangCode } from "@/types";
import { useProgress } from "@/hooks/useProgress";
import { useFlashCardSettings } from "@/hooks/useFlashCardSettings";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { shuffle, seededShuffle } from "@/lib/shuffle";
import FlashCard from "./FlashCard";
import FlashCardSettingsPanel from "./FlashCardSettingsPanel";

interface FlashCardViewerProps {
  vocabulary: Vocabulary[];
  title?: string;
  dailyLimit?: number;
  langCode?: string;
  defaultShuffled?: boolean;
  sessionLabel?: string;
  hideUnlearnedFilter?: boolean;
  distractorPool?: Vocabulary[];
}

type FacetKey = "kanji" | "hiragana" | "katakana" | "meaning" | "word" | "phonetic";

interface WordFacet {
  key: FacetKey;
  label: string;
  value: string;
}

interface QuizQuestion {
  vocab: Vocabulary;
  questionFacet: WordFacet;
  answerFacet: WordFacet;
  correctAnswer: string;
  options: string[];
}

const QUIZ_AUTO_ADVANCE_MS = 3000;
const KANJI_RE = /[\u4E00-\u9FFF\u3400-\u4DBF]/;
const HIRAGANA_RE = /[\u3040-\u309F]/;
const KATAKANA_RE = /[\u30A0-\u30FF]/;

function hasKanji(text?: string): boolean {
  return Boolean(text && KANJI_RE.test(text));
}

function hasHiragana(text?: string): boolean {
  return Boolean(text && HIRAGANA_RE.test(text));
}

function hasKatakana(text?: string): boolean {
  return Boolean(text && KATAKANA_RE.test(text));
}

function extractWordFacets(v: Vocabulary, isJa: boolean): WordFacet[] {
  const facets: WordFacet[] = [];
  const meaning = (v.meaning || "").trim();
  const kanjiRaw = (v.kanji || "").trim();
  const hiraRaw = (v.hiragana || "").trim();
  const phonetic = (v.phonetic || "").trim();

  if (isJa) {
    if (kanjiRaw && hasKanji(kanjiRaw)) {
      facets.push({ key: "kanji", label: "Kanji", value: kanjiRaw });
    }
    if (hiraRaw && hasHiragana(hiraRaw)) {
      facets.push({ key: "hiragana", label: "Hiragana", value: hiraRaw });
    }
    const kataSource =
      kanjiRaw && hasKatakana(kanjiRaw) && !hasKanji(kanjiRaw)
        ? kanjiRaw
        : hiraRaw && hasKatakana(hiraRaw) && !hasHiragana(hiraRaw)
        ? hiraRaw
        : "";
    if (kataSource) {
      facets.push({ key: "katakana", label: "Katakana", value: kataSource });
    }
    if (facets.length === 0) {
      const primary = kanjiRaw || hiraRaw;
      if (primary) {
        facets.push({ key: "hiragana", label: "Hiragana", value: primary });
      }
    }
    if (meaning) {
      facets.push({ key: "meaning", label: "Nghĩa", value: meaning });
    }
  } else {
    const primary = kanjiRaw || hiraRaw;
    if (primary) facets.push({ key: "word", label: "Từ vựng", value: primary });
    if (phonetic && phonetic !== primary) {
      facets.push({ key: "phonetic", label: "Phiên âm", value: phonetic });
    }
    if (meaning) facets.push({ key: "meaning", label: "Nghĩa", value: meaning });
  }

  return facets;
}

function getFacetValueForWord(v: Vocabulary, key: FacetKey, isJa: boolean): string | null {
  const facets = extractWordFacets(v, isJa);
  const exact = facets.find((f) => f.key === key);
  if (exact) return exact.value;
  if (key === "hiragana" || key === "katakana") {
    return (v.hiragana || v.kanji || "").trim() || null;
  }
  if (key === "kanji") {
    return (v.kanji || v.hiragana || "").trim() || null;
  }
  if (key === "meaning") {
    return (v.meaning || "").trim() || null;
  }
  return (v.kanji || v.hiragana || v.meaning || "").trim() || null;
}

export default function FlashCardViewer({
  vocabulary,
  title,
  dailyLimit,
  langCode,
  defaultShuffled = true,
  sessionLabel,
  hideUnlearnedFilter = false,
  distractorPool,
}: FlashCardViewerProps) {
  const { progress, getVocabProgress, toggleLearned, toggleFavorite } = useProgress();
  const { settings, saveSettings } = useFlashCardSettings();
  const { activeLangCode } = useLanguageSetting();
  const effectiveLang = (langCode || activeLangCode || "ja").toLowerCase();
  const isJa = effectiveLang === "ja";

  const [viewMode, setViewMode] = useState<"flashcard" | "quiz">("flashcard");
  const [deck, setDeck] = useState<Vocabulary[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [shuffled, setShuffled] = useState(defaultShuffled);
  const [showSettings, setShowSettings] = useState(false);
  const [filterUnlearned, setFilterUnlearned] = useState(false);
  const [sessionOffset, setSessionOffset] = useState(0);
  const [originalSessionWords, setOriginalSessionWords] = useState<Vocabulary[]>([]);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // ====================== QUIZ STATE ======================
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [isAnswerChecked, setIsAnswerChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [newlyPassedIds, setNewlyPassedIds] = useState<string[]>([]);
  const [incorrectItems, setIncorrectItems] = useState<Vocabulary[]>([]);
  const [autoAdvanceTick, setAutoAdvanceTick] = useState(0);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearAutoAdvance();
  }, [clearAutoAdvance]);

  const speakText = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = getSpeechLangCode(effectiveLang);
    utterance.rate = 0.85;
    window.speechSynthesis.speak(utterance);
  };

  const buildDeck = useCallback(
    (isShuffled: boolean, unlearnedOnly: boolean) => {
      let list = vocabulary;

      // If dailyLimit is active, we always default to unlearned words only
      if (unlearnedOnly || dailyLimit) {
        list = list.filter((v) => !getVocabProgress(v.id).learned);
      }

      if (dailyLimit) {
        const todayDateStr = new Date().toDateString();
        const learnedTodayCount = Object.values(progress).filter(
          (p) => p.learned && p.learnedAt && new Date(p.learnedAt).toDateString() === todayDateStr
        ).length;

        const remainingLimit = sessionOffset === 0
          ? Math.max(0, dailyLimit - learnedTodayCount)
          : dailyLimit;

        const todayStr = new Date().toISOString().split("T")[0];
        const seedStr = todayStr + (title || "daily") + (sessionOffset > 0 ? `-session-${sessionOffset}` : "");
        list = seededShuffle(list, seedStr).slice(0, remainingLimit);
      }

      return isShuffled ? shuffle(list) : list;
    },
    [vocabulary, getVocabProgress, dailyLimit, title, sessionOffset, progress]
  );

  const vocabSignature = useMemo(
    () => vocabulary.map((v) => v.id).join("|"),
    [vocabulary]
  );

  const handleToggleLearned = useCallback((id: string) => {
    const currentProgress = getVocabProgress(id);
    const willBeLearned = !currentProgress.learned;

    toggleLearned(id);

    // Only remove from current session deck when filtering unlearned words or in daily limit mode
    if (willBeLearned && (filterUnlearned || Boolean(dailyLimit))) {
      setDeck((prevDeck) => {
        const newDeck = prevDeck.filter((v) => v.id !== id);
        // Adjust index if it's now out of bounds
        setIndex((prevIndex) => {
          if (prevIndex >= newDeck.length) {
            return Math.max(0, newDeck.length - 1);
          }
          return prevIndex;
        });
        setFlipped(false);
        return newDeck;
      });
    }
  }, [toggleLearned, getVocabProgress, filterUnlearned, dailyLimit]);

  // Generate 4-choice multiple choice questions from session words (same facet style as Học từ)
  const generateQuiz = useCallback(
    (overrideList?: Vocabulary[]) => {
      clearAutoAdvance();
      const baseList =
        Array.isArray(overrideList) && overrideList.length > 0
          ? overrideList
          : originalSessionWords.length > 0
          ? originalSessionWords
          : deck.length > 0
          ? deck
          : vocabulary;

      if (!baseList || baseList.length === 0) {
        setQuizQuestions([]);
        setQuizIndex(0);
        setSelectedAnswer(null);
        setIsAnswerChecked(false);
        setCorrectCount(0);
        setQuizFinished(false);
        setNewlyPassedIds([]);
        setIncorrectItems([]);
        return;
      }

    const pool = distractorPool && distractorPool.length > 0 ? distractorPool : vocabulary;
    const questions: QuizQuestion[] = [];

    for (const item of shuffle(baseList)) {
      const facets = extractWordFacets(item, isJa);
      if (facets.length < 2) continue;

      const qFacet = facets[Math.floor(Math.random() * facets.length)];
      const remaining = facets.filter((f) => f.key !== qFacet.key && f.value !== qFacet.value);
      if (remaining.length === 0) continue;

      const aFacet = remaining[Math.floor(Math.random() * remaining.length)];
      const correctAnswer = aFacet.value;
      const distractorSet = new Set<string>();

      // 1st pass: exact same facet from other words in pool
      for (const other of shuffle(pool)) {
        if (other.id === item.id) continue;
        const otherFacets = extractWordFacets(other, isJa);
        const matched = otherFacets.find((f) => f.key === aFacet.key);
        if (matched && matched.value && matched.value !== correctAnswer) {
          distractorSet.add(matched.value);
          if (distractorSet.size >= 3) break;
        }
      }

      // 2nd pass: compatible fallback facet from other words in pool
      if (distractorSet.size < 3) {
        for (const other of shuffle(pool)) {
          if (other.id === item.id) continue;
          const val = getFacetValueForWord(other, aFacet.key, isJa);
          if (val && val !== correctAnswer && val !== qFacet.value) {
            distractorSet.add(val);
            if (distractorSet.size >= 3) break;
          }
        }
      }

      // 3rd pass: static fallbacks if pool has < 4 words
      const fallbackPool =
        aFacet.key === "meaning"
          ? ["Học sinh", "Giáo viên", "Trường học", "Thời gian", "Công ty"]
          : aFacet.key === "kanji"
          ? ["学生", "先生", "学校", "会社", "時間"]
          : aFacet.key === "katakana"
          ? ["コーヒー", "テレビ", "パソコン", "カメラ", "ホテル"]
          : isJa
          ? ["がくせい", "せんせい", "がっこう", "かいしゃ", "じかん"]
          : ["Hello", "Goodbye", "Thank you", "Student", "Teacher"];

      for (const fb of fallbackPool) {
        if (distractorSet.size >= 3) break;
        if (fb !== correctAnswer && fb !== qFacet.value) {
          distractorSet.add(fb);
        }
      }

      const options = shuffle([correctAnswer, ...Array.from(distractorSet).slice(0, 3)]);
      questions.push({
        vocab: item,
        questionFacet: qFacet,
        answerFacet: aFacet,
        correctAnswer,
        options,
      });
    }

      setQuizQuestions(questions);
      setQuizIndex(0);
      setSelectedAnswer(null);
      setIsAnswerChecked(false);
      setCorrectCount(0);
      setQuizFinished(false);
      setNewlyPassedIds([]);
      setIncorrectItems([]);
    },
    [originalSessionWords, deck, vocabulary, distractorPool, isJa, clearAutoAdvance]
  );

  useEffect(() => {
    clearAutoAdvance();
    const initialDeck = buildDeck(shuffled, filterUnlearned);
    setDeck(initialDeck);
    setOriginalSessionWords(initialDeck);
    setIndex(0);
    setFlipped(false);

    if (viewMode === "quiz") {
      generateQuiz(initialDeck);
    } else {
      setQuizQuestions([]);
      setQuizIndex(0);
      setSelectedAnswer(null);
      setIsAnswerChecked(false);
      setCorrectCount(0);
      setQuizFinished(false);
      setNewlyPassedIds([]);
      setIncorrectItems([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vocabSignature, title, sessionOffset, dailyLimit]);

  const handleStartQuizMode = () => {
    generateQuiz();
    setViewMode("quiz");
  };

  const handleBackToFlashcard = () => {
    clearAutoAdvance();
    setViewMode("flashcard");
  };

  const handleSelectQuizAnswer = (ans: string) => {
    if (isAnswerChecked || quizFinished) return;
    setSelectedAnswer(ans);
    setIsAnswerChecked(true);

    const currentQ = quizQuestions[quizIndex];
    if (!currentQ) return;

    const isCorrect = ans === currentQ.correctAnswer;
    if (isCorrect) {
      setCorrectCount((prev) => prev + 1);
      const jpText = currentQ.vocab.kanji || currentQ.vocab.hiragana;
      if (jpText) speakText(jpText);

      // Auto-mark learned and update streak
      const currentProg = getVocabProgress(currentQ.vocab.id);
      if (!currentProg.learned) {
        toggleLearned(currentQ.vocab.id);
        setNewlyPassedIds((prev) => [...prev, currentQ.vocab.id]);
      }
    } else {
      setIncorrectItems((prev) => [...prev, currentQ.vocab]);
    }

    const nextIdx = quizIndex + 1;
    const totalLen = quizQuestions.length;
    clearAutoAdvance();
    setAutoAdvanceTick((t) => t + 1);
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      autoAdvanceTimerRef.current = null;
      if (nextIdx < totalLen) {
        setQuizIndex(nextIdx);
        setSelectedAnswer(null);
        setIsAnswerChecked(false);
      } else {
        setQuizFinished(true);
      }
    }, QUIZ_AUTO_ADVANCE_MS);
  };

  const current = deck[index];

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dy) > Math.abs(dx)) return;
    if (dx > 80) go(1);
    else if (dx < -80) go(-1);
  };

  const go = (dir: -1 | 1) => {
    setIndex((i) => Math.min(Math.max(0, i + dir), deck.length - 1));
    setFlipped(false);
  };

  const toggleShuffle = () => {
    const next = !shuffled;
    setShuffled(next);
    const newDeck = buildDeck(next, filterUnlearned);
    setDeck(newDeck);
    setOriginalSessionWords(newDeck);
    setIndex(0);
    setFlipped(false);
  };

  const handleReshuffle = () => {
    setShuffled(true);
    const newDeck = buildDeck(true, filterUnlearned);
    setDeck(newDeck);
    setOriginalSessionWords(newDeck);
    setIndex(0);
    setFlipped(false);
  };

  const toggleFilter = () => {
    const next = !filterUnlearned;
    setFilterUnlearned(next);
    const newDeck = buildDeck(shuffled, next);
    setDeck(newDeck);
    setIndex(0);
    setFlipped(false);
  };

  if (vocabulary.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[300px] bg-white rounded-3xl border border-gray-100 shadow-2xs p-8 text-center max-w-xl mx-auto">
        <div className="text-4xl mb-4">📭</div>
        <h3 className="font-bold text-gray-900 text-lg mb-1">Không có từ vựng nào</h3>
        <p className="text-sm text-gray-500">Danh sách hiện tại đang trống.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full max-w-2xl mx-auto pb-8 space-y-4">
      {/* Sub-Mode Switcher Bar (Flashcard vs Quiz) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-gray-100 shadow-2xs">
        <div className="flex bg-slate-100/80 p-1 rounded-xl text-xs font-bold gap-1 w-full sm:w-auto">
          <button
            onClick={handleBackToFlashcard}
            className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              viewMode === "flashcard"
                ? "bg-white text-[#C81E45] shadow-xs font-extrabold"
                : "text-gray-500 hover:text-gray-900"
            }`}
          >
            <span>🎴 Thẻ Flashcard</span>
            {deck.length > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700">
                {deck.length}
              </span>
            )}
          </button>

          <button
            onClick={handleStartQuizMode}
            className={`flex-1 sm:flex-initial px-4 py-2 rounded-lg transition-all flex items-center justify-center gap-1.5 ${
              viewMode === "quiz"
                ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-xs font-extrabold"
                : "text-emerald-700 bg-emerald-50/70 hover:bg-emerald-100/70"
            }`}
          >
            <span>🎯 Làm Trắc Nghiệm</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-200/80 text-emerald-900 font-black">
              {dailyLimit ? `${originalSessionWords.length || deck.length} từ` : "Quiz"}
            </span>
          </button>
        </div>

        {dailyLimit ? (
          <div className="flex items-center gap-2 self-end sm:self-auto text-xs">
            <span className="text-[10px] font-extrabold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
              ⚡ Mục tiêu 50 từ mỗi ngày
            </span>
          </div>
        ) : (
          title && (
            <div className="text-xs text-gray-400 font-medium truncate max-w-[200px] hidden sm:block">
              {title}
            </div>
          )
        )}
      </div>

      {/* ============================================================ */}
      {/* 1. FLASHCARD MODE */}
      {/* ============================================================ */}
      {viewMode === "flashcard" && (
        <>
          {deck.length === 0 ? (
            <div className="flex flex-col items-center justify-center min-h-[300px] bg-white rounded-3xl border border-gray-100 shadow-2xs p-8 text-center max-w-xl mx-auto">
              <div className="text-5xl mb-4">🎉</div>
              <h3 className="font-extrabold text-gray-900 text-xl mb-2">Hoàn thành mục tiêu!</h3>
              <p className="text-sm text-gray-500 mb-6">
                {dailyLimit
                  ? "Bạn đã hoàn thành việc ôn tập 50 từ vựng của phiên học này."
                  : "Tất cả từ vựng đã được học thuộc."}
              </p>

              <div className="flex flex-col sm:flex-row gap-3 w-full justify-center">
                {dailyLimit ? (
                  <>
                    <button
                      onClick={() => {
                        setDeck(originalSessionWords);
                        setIndex(0);
                        setFlipped(false);
                      }}
                      className="px-5 py-3 bg-white border border-gray-200 text-gray-700 rounded-2xl font-bold text-sm shadow-xs hover:bg-gray-50 transition-colors"
                    >
                      🔄 Ôn lại 50 từ vừa học
                    </button>

                    <button
                      onClick={handleStartQuizMode}
                      className="px-5 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 text-white rounded-2xl font-bold text-sm shadow-md hover:opacity-95 transition-opacity"
                    >
                      🎯 Làm trắc nghiệm 50 từ này
                    </button>

                    <button
                      onClick={() => {
                        setSessionOffset((prev) => prev + 1);
                      }}
                      className="px-5 py-3 bg-[#C81E45] text-white rounded-2xl font-bold text-sm shadow-md hover:bg-[#A61738] transition-colors"
                    >
                      ⏭️ Luyện tiếp 50 từ mới
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      onClick={handleStartQuizMode}
                      className="px-6 py-3 bg-emerald-600 text-white rounded-2xl font-bold text-sm shadow-md hover:bg-emerald-700 transition-colors"
                    >
                      🎯 Làm trắc nghiệm ôn tập
                    </button>
                    <button
                      onClick={toggleFilter}
                      className="px-6 py-3 bg-[#C81E45] text-white rounded-2xl font-bold text-sm shadow-md hover:bg-[#A61738] transition-colors"
                    >
                      Ôn tập lại tất cả
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Header Banner */}
              <div className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-100 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="px-2.5 py-0.5 bg-[#FFF1F3] text-[#C81E45] rounded-full text-[10px] font-bold uppercase tracking-wider">
                      {dailyLimit ? "Mục tiêu 50 từ mỗi ngày" : sessionLabel || "Phiên ôn tập"}
                    </span>
                  </div>
                  {title && <h1 className="text-xl font-bold text-gray-900 truncate" title={title}>{title}</h1>}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {!hideUnlearnedFilter && (
                    <button
                      onClick={toggleFilter}
                      title="Lọc chưa học"
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                        filterUnlearned
                          ? "bg-amber-100 text-amber-800 border border-amber-200"
                          : "bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100 hover:text-gray-900"
                      }`}
                    >
                      <span>{filterUnlearned ? "🎯 Chưa học" : "⭕ Tất cả"}</span>
                    </button>
                  )}
                  <button
                    onClick={toggleShuffle}
                    title={shuffled ? "Đang bật trộn ngẫu nhiên (Nhấn để chuyển sang thứ tự gốc)" : "Bật trộn ngẫu nhiên"}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                      shuffled
                        ? "bg-[#C81E45] text-white shadow-xs hover:bg-[#A61738] font-extrabold"
                        : "bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100 hover:text-gray-900"
                    }`}
                  >
                    <span>🔀 {shuffled ? "Đã trộn" : "Trộn"}</span>
                  </button>
                  {shuffled && (
                    <button
                      onClick={handleReshuffle}
                      title="Xáo trộn lại một lượt ngẫu nhiên mới hoàn toàn"
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold bg-[#FFF1F3] text-[#C81E45] hover:bg-[#FFE4E8] border border-[#FBD5DC] transition-all cursor-pointer shadow-3xs"
                    >
                      <span>🔄 Trộn lại</span>
                    </button>
                  )}
                  <button
                    onClick={() => setShowSettings(true)}
                    title="Cài đặt"
                    className="flex items-center justify-center w-8 h-8 rounded-xl bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100 transition-colors"
                  >
                    ⚙️
                  </button>
                </div>
              </div>

              {/* Progress Section */}
              <div className="px-2">
                <div className="flex justify-between items-end mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">
                      {dailyLimit ? "Mục tiêu 50 từ" : "Tiến độ"}
                    </span>
                    {dailyLimit && deck.length > 0 && (
                      <span className="text-[10px] font-extrabold text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-md">
                        Thẻ {index + 1} / {deck.length}
                      </span>
                    )}
                  </div>
                  <span className="text-sm font-bold text-[#C81E45]">
                    {dailyLimit
                      ? `${originalSessionWords.length > 0 ? Math.max(0, originalSessionWords.length - deck.length) : 0} / ${originalSessionWords.length || dailyLimit} từ (còn ${deck.length} từ)`
                      : `${index + 1} / ${deck.length}`}
                  </span>
                </div>
                <div className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-gradient-to-r from-[#C81E45] to-[#A61738] h-2.5 rounded-full transition-all duration-300 ease-out"
                    style={{
                      width: `${
                        dailyLimit
                          ? (originalSessionWords.length > 0
                              ? ((originalSessionWords.length - deck.length) / originalSessionWords.length) * 100
                              : 0)
                          : deck.length > 0
                          ? ((index + 1) / deck.length) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {/* Card — with swipe support */}
              <div className="relative z-10 px-2 sm:px-0">
                {current && (
                  <div
                    onTouchStart={handleTouchStart}
                    onTouchEnd={handleTouchEnd}
                    className="touch-pan-y select-none"
                  >
                    <FlashCard
                      vocab={current}
                      frontSettings={settings.front}
                      backSettings={settings.back}
                      flipped={flipped}
                      onClick={() => setFlipped((f) => !f)}
                      langCode={effectiveLang}
                    />
                    <div className="text-center mt-3 hidden sm:block">
                      <span className="text-xs font-semibold text-gray-400">Nhấp vào thẻ hoặc vuốt để lật</span>
                    </div>
                    <div className="text-center mt-3 sm:hidden">
                      <span className="text-xs font-semibold text-gray-400">Vuốt trái/phải để chuyển • Chạm để lật</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons & Navigation */}
              <div className="flex flex-col gap-4 px-2 sm:px-0">
                {/* State Toggles */}
                {current && (
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() => toggleFavorite(current.id)}
                      className={`flex flex-col items-center justify-center gap-1 py-3 rounded-2xl border-2 transition-all ${
                        getVocabProgress(current.id).favorite
                          ? "bg-yellow-50 border-yellow-400 text-yellow-700"
                          : "bg-white border-gray-100 text-gray-500 hover:border-yellow-200 hover:bg-yellow-50/50"
                      }`}
                    >
                      <span className="text-xl leading-none">{getVocabProgress(current.id).favorite ? "⭐" : "☆"}</span>
                      <span className="text-[11px] font-bold uppercase tracking-wider">
                        {getVocabProgress(current.id).favorite ? "Yêu thích" : "Đánh dấu"}
                      </span>
                    </button>
                    <button
                      onClick={() => handleToggleLearned(current.id)}
                      className={`flex flex-col items-center justify-center gap-1 py-3 rounded-2xl border-2 transition-all ${
                        getVocabProgress(current.id).learned
                          ? "bg-emerald-50 border-emerald-400 text-emerald-700"
                          : "bg-white border-gray-100 text-gray-500 hover:border-emerald-200 hover:bg-emerald-50/50"
                      }`}
                    >
                      <span className="text-xl leading-none">{getVocabProgress(current.id).learned ? "✅" : "⭕"}</span>
                      <span className="text-[11px] font-bold uppercase tracking-wider">
                        {getVocabProgress(current.id).learned ? "Đã học" : "Chưa học"}
                      </span>
                    </button>
                  </div>
                )}

                {/* Navigation */}
                <div className="flex items-center justify-between gap-3 mt-2">
                  <button
                    onClick={() => go(-1)}
                    disabled={index === 0}
                    className="flex-1 flex items-center justify-center gap-2 py-3.5 sm:py-3 rounded-2xl bg-white border border-gray-200 text-gray-700 disabled:opacity-40 disabled:bg-gray-50 hover:bg-gray-50 hover:border-gray-300 transition-all font-bold text-sm shadow-xs"
                  >
                    <span>←</span>
                    <span>Quay lại</span>
                  </button>

                  <button
                    onClick={() => {
                      setIndex(0);
                      setFlipped(false);
                    }}
                    className="p-3.5 sm:p-3 rounded-2xl bg-white border border-gray-200 text-gray-500 hover:text-[#C81E45] hover:border-[#FBD5DC] hover:bg-[#FFF1F3] transition-all shadow-xs"
                    title="Bắt đầu lại"
                  >
                    🔄
                  </button>

                  <button
                    onClick={() => go(1)}
                    disabled={index === deck.length - 1}
                    className="flex-1 flex items-center justify-center gap-2 py-3.5 sm:py-3 rounded-2xl bg-[#C81E45] border border-transparent text-white disabled:opacity-40 disabled:bg-gray-300 disabled:border-transparent hover:bg-[#A61738] transition-all font-bold text-sm shadow-sm"
                  >
                    <span>Tiếp theo</span>
                    <span>→</span>
                  </button>
                </div>

                {/* Quick Switch to Quiz banner */}
                <div className="bg-emerald-50/70 p-4 rounded-2xl border border-emerald-100 flex items-center justify-between gap-3 mt-2">
                  <div className="text-xs text-emerald-950 font-medium">
                    <span>💡 Muốn kiểm tra trí nhớ nhanh?</span>
                    <span className="block text-[11px] text-emerald-700">Làm bài trắc nghiệm 4 đáp án cho các từ vựng này.</span>
                  </div>
                  <button
                    onClick={handleStartQuizMode}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all shrink-0"
                  >
                    🎯 Làm Trắc Nghiệm
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* ============================================================ */}
      {/* 2. QUIZ PASS MODE */}
      {/* ============================================================ */}
      {viewMode === "quiz" && (
        <div className="w-full space-y-4">
          {!quizFinished ? (
            quizQuestions[quizIndex] && (() => {
              const currentQ = quizQuestions[quizIndex];
              const isRight = selectedAnswer === currentQ.correctAnswer;
              const progressPct =
                quizQuestions.length > 0
                  ? Math.min(100, Math.round(((quizIndex + (isAnswerChecked ? 1 : 0)) / quizQuestions.length) * 100))
                  : 0;

              return (
                <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 sm:p-6 md:p-8 space-y-5 md:space-y-6 shadow-xs">
                  {/* Quiz Header & Progress */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-3 py-1 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-xs md:text-sm font-extrabold">
                          Câu {quizIndex + 1} / {quizQuestions.length}
                        </span>
                        <span className="text-xs md:text-sm text-emerald-600 font-bold tabular-nums">
                          Đúng: {correctCount}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={handleBackToFlashcard}
                        className="px-3 py-1.5 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-600 text-xs font-bold cursor-pointer transition-colors"
                      >
                        Quay lại Thẻ
                      </button>
                    </div>

                    <div className="w-full h-2.5 rounded-full bg-[#F3F4F6] overflow-hidden">
                      <div
                        className="h-full bg-[#C81E45] rounded-full transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Question Box (Same style as Học từ) */}
                  <div className="rounded-2xl bg-[#FAFAFB] border border-[#EAECEF] px-5 py-8 md:py-10 text-center">
                    <div className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-[#111827] font-jp tracking-tight leading-snug">
                      {currentQ.questionFacet.value}
                    </div>
                  </div>

                  {/* 4 Choices (Same 2-col grid style as Học từ) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-3.5">
                    {currentQ.options.map((opt, optIdx) => {
                      const isSelected = selectedAnswer === opt;
                      const isCorrectOpt = opt === currentQ.correctAnswer;

                      let cls =
                        "border-[#EAECEF] bg-white text-[#111827] hover:border-[#C81E45] hover:bg-[#FFF7F9] cursor-pointer";
                      if (isAnswerChecked) {
                        if (isCorrectOpt) {
                          cls =
                            "border-emerald-500 bg-emerald-50 text-emerald-900 font-bold ring-2 ring-emerald-200";
                        } else if (isSelected) {
                          cls =
                            "border-rose-500 bg-rose-50 text-rose-900 font-bold ring-2 ring-rose-200";
                        } else {
                          cls = "border-[#F3F4F6] bg-[#F9FAFB] text-[#9CA3AF] opacity-60";
                        }
                      }

                      return (
                        <button
                          key={`${opt}-${optIdx}`}
                          type="button"
                          disabled={isAnswerChecked}
                          onClick={() => handleSelectQuizAnswer(opt)}
                          className={`p-3.5 md:p-4.5 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${cls}`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-7 h-7 md:w-8 md:h-8 rounded-lg bg-black/5 flex items-center justify-center text-xs md:text-sm font-extrabold shrink-0">
                              {["A", "B", "C", "D"][optIdx] || optIdx + 1}
                            </span>
                            <span className="text-base md:text-lg font-bold font-jp break-words">
                              {opt}
                            </span>
                          </div>
                          {isAnswerChecked && isCorrectOpt && (
                            <span className="text-emerald-600 font-extrabold text-base md:text-lg shrink-0">✓</span>
                          )}
                          {isAnswerChecked && isSelected && !isCorrectOpt && (
                            <span className="text-rose-600 font-extrabold text-base md:text-lg shrink-0">✕</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Auto-Advance 3s Feedback + Timing Bar (Same style as Học từ) */}
                  {isAnswerChecked && (
                    <div
                      className={`rounded-xl border overflow-hidden ${
                        isRight
                          ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                          : "bg-rose-50 border-rose-200 text-rose-900"
                      }`}
                    >
                      <div className="p-4 text-xs md:text-sm flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-1">
                          <div className="font-extrabold">
                            {isRight ? "Chính xác!" : "Chưa đúng!"}
                          </div>
                          <div className="text-xs md:text-sm opacity-90 font-jp">
                            <strong>{currentQ.vocab.kanji || currentQ.vocab.hiragana}</strong>
                            {currentQ.vocab.kanji &&
                              currentQ.vocab.hiragana &&
                              currentQ.vocab.kanji !== currentQ.vocab.hiragana && (
                                <span> ({currentQ.vocab.hiragana})</span>
                              )}{" "}
                            · {currentQ.vocab.meaning}
                          </div>
                        </div>

                        <span className="text-xs md:text-sm font-bold opacity-75 shrink-0">
                          {quizIndex + 1 < quizQuestions.length
                            ? "Tự động chuyển sau 3s..."
                            : "Đang tổng kết..."}
                        </span>
                      </div>

                      <div className="w-full h-1.5 bg-black/5 overflow-hidden">
                        <div
                          key={`review-quiz-timer-${autoAdvanceTick}`}
                          className={`h-full w-full ${
                            isRight
                              ? "bg-emerald-500 animate-vocab-advance-slow"
                              : "bg-rose-500 animate-vocab-advance-slow"
                          }`}
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          ) : (
            /* Quiz Completed Summary Screen */
            <div className="bg-white rounded-3xl p-8 border border-gray-100 shadow-md text-center space-y-6">
              <div className="w-20 h-20 mx-auto rounded-full bg-gradient-to-tr from-amber-400 to-yellow-300 flex items-center justify-center text-4xl shadow-md">
                🏆
              </div>

              <div className="space-y-2">
                <h3 className="text-2xl font-black text-gray-900">
                  Hoàn Thành Bài Trắc Nghiệm!
                </h3>
                <p className="text-sm text-gray-600">
                  Bạn đã trả lời đúng{" "}
                  <span className="font-black text-emerald-600 text-base">
                    {correctCount} / {quizQuestions.length}
                  </span>{" "}
                  câu hỏi.
                </p>
              </div>

              {/* Passed notice */}
              <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-900 font-medium">
                {newlyPassedIds.length > 0 ? (
                  <span>
                    🌟 Chúc mừng! Bạn vừa <strong>học thuộc thêm {newlyPassedIds.length} từ vựng mới</strong> trong bài trắc nghiệm này!
                  </span>
                ) : (
                  <span>
                    Tiến độ ôn tập hàng ngày đã được đồng bộ thành công vào hệ thống.
                  </span>
                )}
              </div>

              {/* Incorrect Review */}
              {incorrectItems.length > 0 && (
                <div className="text-left space-y-2 pt-2">
                  <h4 className="text-xs font-bold text-rose-700">
                    ⚠️ Các từ cần ôn lại ({incorrectItems.length}):
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {incorrectItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-rose-50/50 border border-rose-100 flex items-center justify-between"
                      >
                        <span className="font-bold text-gray-900">
                          {item.kanji || item.hiragana}
                        </span>
                        <span className="text-gray-500 truncate max-w-[50%]">
                          {item.meaning}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-3 pt-4">
                <button
                  onClick={handleStartQuizMode}
                  className="flex-1 py-3 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold rounded-2xl shadow-xs text-xs hover:opacity-95 transition-all"
                >
                  🔄 Làm lại trắc nghiệm
                </button>

                <button
                  onClick={() => setViewMode("flashcard")}
                  className="flex-1 py-3 px-4 bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] font-bold rounded-2xl text-xs hover:bg-[#FFE4E8] transition-all"
                >
                  🎴 Xem Thẻ Flashcard
                </button>

                {dailyLimit && (
                  <button
                    onClick={() => {
                      setSessionOffset((prev) => prev + 1);
                      setViewMode("flashcard");
                    }}
                    className="flex-1 py-3 px-4 bg-[#C81E45] text-white font-bold rounded-2xl text-xs hover:bg-[#A61738] transition-all shadow-xs"
                  >
                    ⏭️ Luyện tiếp 50 từ mới
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <FlashCardSettingsPanel
          settings={settings}
          onSave={saveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

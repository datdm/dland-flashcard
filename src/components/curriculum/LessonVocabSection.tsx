"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { Vocabulary, VocabProgress, WORD_TYPE_STYLES, WordType, ALL_FIELDS, VocabField, CardSideSettings, DEFAULT_SETTINGS, getFieldLabels, getSpeechLangCode, getLanguageMetadata } from "@/types";
import { useFlashCardSettings } from "@/hooks/useFlashCardSettings";
import FieldSelector from "@/components/FieldSelector";
import { DialogueLine, generateVocabDialogue } from "./LessonExerciseSection";
import LessonVocabLearnFlow from "./LessonVocabLearnFlow";
import { hiraganaToRomaji } from "@/lib/japaneseConjugation";
import { SearchIcon, VolumeIcon, StarIcon } from "@/components/NavIcons";

interface Props {
  vocabulary: Vocabulary[];
  extendedVocabulary?: Vocabulary[];
  getVocabProgress: (id: string) => VocabProgress;
  toggleLearned: (id: string, options?: { waitForServer?: boolean }) => void | Promise<boolean | void>;
  toggleFavorite: (id: string) => void;
  updateProgress: (id: string, patch: Partial<VocabProgress>) => void;
  langCode?: string;
}

interface QuizQuestion {
  vocab: Vocabulary;
  type: "jp_to_vi" | "vi_to_jp";
  questionText: string;
  hintText?: string;
  correctAnswer: string;
  options: string[];
  dialogue?: DialogueLine[];
}

export default function LessonVocabSection({
  vocabulary,
  extendedVocabulary,
  getVocabProgress,
  toggleLearned,
  toggleFavorite,
  updateProgress,
  langCode = "ja",
}: Props) {
  const [mode, setMode] = useState<"list" | "learn" | "study" | "quiz">("list");
  const [searchQuery, setSearchQuery] = useState("");
  const [learnedFilter, setLearnedFilter] = useState<"all" | "unlearned" | "learned">("all");
  const [pendingLearnedIds, setPendingLearnedIds] = useState<Record<string, boolean>>({});

  const handleToggleLearned = useCallback(
    async (id: string) => {
      if (pendingLearnedIds[id]) return;
      setPendingLearnedIds((prev) => ({ ...prev, [id]: true }));
      try {
        await toggleLearned(id, { waitForServer: true });
      } finally {
        setPendingLearnedIds((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    },
    [pendingLearnedIds, toggleLearned]
  );

  const labels = useMemo(() => getFieldLabels(langCode), [langCode]);
  const langMeta = useMemo(() => getLanguageMetadata(langCode), [langCode]);
  const isJa = (langCode || "").toLowerCase() === "ja";

  // ====================== STUDY MODE STATES ======================
  const { settings: cardSettings, saveSettings: saveCardSettings } = useFlashCardSettings();
  const [showCardSettings, setShowCardSettings] = useState(false);
  const [studyIndex, setStudyIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [studyList, setStudyList] = useState<Vocabulary[]>(vocabulary);

  const handleSwapCardSides = () => {
    saveCardSettings({
      ...cardSettings,
      front: { ...cardSettings.back },
      back: { ...cardSettings.front },
    });
  };

  const handleResetCardSettings = () => {
    saveCardSettings({
      ...cardSettings,
      front: { ...DEFAULT_SETTINGS.front },
      back: { ...DEFAULT_SETTINGS.back },
    });
  };

  const getVisibleCardFields = (vocab: Vocabulary, side: CardSideSettings): VocabField[] => {
    const fields = ALL_FIELDS.filter((f) => side[f] && Boolean(vocab[f]));
    // Graceful fallback: if Kanji is selected on a kana-only word with no kanji field, show hiragana so card isn't blank
    if (fields.length === 0 && side.kanji && !vocab.kanji && vocab.hiragana) {
      return ["hiragana"];
    }
    return fields;
  };

  useEffect(() => {
    setStudyList(vocabulary);
    setStudyIndex(0);
    setIsFlipped(false);
  }, [vocabulary]);

  const handleShuffleStudy = () => {
    const shuffled = [...studyList].sort(() => Math.random() - 0.5);
    setStudyList(shuffled);
    setStudyIndex(0);
    setIsFlipped(false);
  };

  const currentStudyItem = studyList[studyIndex] || null;

  const speakText = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = getSpeechLangCode(langCode);
    utterance.rate = 0.85;
    window.speechSynthesis.speak(utterance);
  };

  // ====================== QUIZ MODE STATES ======================
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [isAnswerChecked, setIsAnswerChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [newlyPassedIds, setNewlyPassedIds] = useState<string[]>([]);
  const [incorrectItems, setIncorrectItems] = useState<Vocabulary[]>([]);
  const [showQuizTranslation, setShowQuizTranslation] = useState<Record<number, boolean>>({});

  const toggleQuizTranslation = (index: number) => {
    setShowQuizTranslation((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  };

  // Function to generate 4-choice questions
  const generateQuiz = useCallback(() => {
    if (!vocabulary || vocabulary.length === 0) return;

    const questions: QuizQuestion[] = vocabulary.map((item, index) => {
      // Alternate question styles
      const isJpToVi = index % 2 === 0;
      const primaryJp = item.kanji || item.hiragana || "";
      const primaryVi = item.meaning || "";

      if (isJpToVi) {
        // Japanese -> Vietnamese meaning
        const correctAnswer = primaryVi;
        // Distractors
        const distractors = vocabulary
          .filter((v) => v.id !== item.id && v.meaning && v.meaning !== correctAnswer)
          .map((v) => v.meaning!);

        // Shuffle and pick 3
        const shuffledDistractors = distractors.sort(() => Math.random() - 0.5).slice(0, 3);
        
        // Fallback distractors if less than 4 words
        const defaultFallbacks = [
          "Chào buổi sáng",
          "Cảm ơn rất nhiều",
          "Học sinh, sinh viên",
          "Công ty, văn phòng",
          "Thời gian, giờ giấc",
        ];
        while (shuffledDistractors.length < 3) {
          const fallback = defaultFallbacks[shuffledDistractors.length % defaultFallbacks.length];
          if (!shuffledDistractors.includes(fallback) && fallback !== correctAnswer) {
            shuffledDistractors.push(fallback);
          } else {
            shuffledDistractors.push(`Lựa chọn ${shuffledDistractors.length + 2}`);
          }
        }

        const options = [correctAnswer, ...shuffledDistractors].sort(() => Math.random() - 0.5);

        return {
          vocab: item,
          type: "jp_to_vi",
          questionText: primaryJp,
          hintText: item.hiragana && item.kanji ? item.hiragana : undefined,
          correctAnswer,
          options,
          dialogue: generateVocabDialogue(item, langCode),
        };
      } else {
        // Vietnamese meaning -> Japanese
        const correctAnswer = primaryJp;
        const distractors = vocabulary
          .filter((v) => v.id !== item.id)
          .map((v) => v.kanji || v.hiragana || "")
          .filter((t) => t && t !== correctAnswer);

        const shuffledDistractors = distractors.sort(() => Math.random() - 0.5).slice(0, 3);
        const defaultFallbacks = langCode === "de"
          ? ["Guten Tag", "Auf Wiedersehen", "Danke", "Bitte", "Name"]
          : langCode === "en"
          ? ["Hello", "Goodbye", "Thank you", "Please", "Friend"]
          : ["ほん", "がくせい", "せんせい", "くるま", "ともだち"];
        while (shuffledDistractors.length < 3) {
          const fallback = defaultFallbacks[shuffledDistractors.length % defaultFallbacks.length];
          if (!shuffledDistractors.includes(fallback) && fallback !== correctAnswer) {
            shuffledDistractors.push(fallback);
          } else {
            shuffledDistractors.push(`Từ vựng ${shuffledDistractors.length + 2}`);
          }
        }

        const options = [correctAnswer, ...shuffledDistractors].sort(() => Math.random() - 0.5);

        return {
          vocab: item,
          type: "vi_to_jp",
          questionText: primaryVi,
          hintText: `Chọn từ ${langMeta.name} tương ứng`,
          correctAnswer,
          options,
          dialogue: generateVocabDialogue(item, langCode),
        };
      }
    });

    // Shuffle questions order
    const shuffledQuestions = questions.sort(() => Math.random() - 0.5);
    setQuizQuestions(shuffledQuestions);
    setQuizIndex(0);
    setSelectedAnswer(null);
    setIsAnswerChecked(false);
    setCorrectCount(0);
    setQuizFinished(false);
    setNewlyPassedIds([]);
    setIncorrectItems([]);
    setShowQuizTranslation({});
  }, [vocabulary, langCode]);

  const handleStartQuiz = () => {
    generateQuiz();
    setMode("quiz");
  };

  const handleSelectAnswer = (ans: string) => {
    if (isAnswerChecked || quizFinished) return;

    setSelectedAnswer(ans);
    setIsAnswerChecked(true);

    const currentQ = quizQuestions[quizIndex];
    if (!currentQ) return;

    const isCorrect = ans === currentQ.correctAnswer;

    if (isCorrect) {
      setCorrectCount((prev) => prev + 1);
      // Speak the Japanese word on correct
      const jpText = currentQ.vocab.kanji || currentQ.vocab.hiragana;
      if (jpText) speakText(jpText);

      // AUTOMATIC PASS LOGIC: If not already marked learned, pass it immediately!
      const currentProg = getVocabProgress(currentQ.vocab.id);
      if (!currentProg.learned) {
        updateProgress(currentQ.vocab.id, {
          learned: true,
          learnedAt: new Date().toISOString(),
        });
        setNewlyPassedIds((prev) => [...prev, currentQ.vocab.id]);
      }
    } else {
      setIncorrectItems((prev) => [...prev, currentQ.vocab]);
    }
  };

  const handleNextQuizQuestion = () => {
    if (quizIndex + 1 < quizQuestions.length) {
      setQuizIndex((prev) => prev + 1);
      setSelectedAnswer(null);
      setIsAnswerChecked(false);
    } else {
      setQuizFinished(true);
    }
  };

  // Filtered vocabulary for list view
  const searchedVocab = useMemo(() => {
    if (!searchQuery.trim()) return vocabulary;
    const q = searchQuery.toLowerCase().trim();
    return vocabulary.filter(
      (v) =>
        v.kanji?.toLowerCase().includes(q) ||
        v.hiragana?.toLowerCase().includes(q) ||
        v.meaning?.toLowerCase().includes(q)
    );
  }, [vocabulary, searchQuery]);

  const totalCount = vocabulary.length;
  const learnedCount = vocabulary.filter((v) => getVocabProgress(v.id).learned).length;
  const percentLearned = totalCount > 0 ? Math.round((learnedCount / totalCount) * 100) : 0;

  const filterCounts = {
    all: searchedVocab.length,
    unlearned: searchedVocab.filter((v) => !getVocabProgress(v.id).learned).length,
    learned: searchedVocab.filter((v) => getVocabProgress(v.id).learned).length,
  };

  const filteredVocab = searchedVocab.filter((v) => {
    const isLearned = getVocabProgress(v.id).learned;
    if (learnedFilter === "learned") return isLearned;
    if (learnedFilter === "unlearned") return !isLearned;
    return true;
  });

  if (totalCount === 0) {
    return (
      <div className="text-center py-12 text-gray-400">
        Không có từ vựng nào trong bài học này
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Editorial Toolbar (Search + Mode Pills) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        {mode === "list" ? (
          <div className="relative w-full sm:w-72">
            <SearchIcon className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isJa ? "Tìm từ vựng, cách đọc, nghĩa..." : `Tìm từ vựng (${labels.kanji}, nghĩa)...`}
              className="w-full h-9 pl-8 pr-7 bg-white border border-[#EAECEF] rounded-xl text-xs text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#4B5563] text-xs cursor-pointer"
                aria-label="Xóa tìm kiếm"
              >
                ✕
              </button>
            )}
          </div>
        ) : (
          <div className="text-xs font-medium text-[#6B7280]">
            Đã thuộc: <strong className="text-[#C81E45]">{learnedCount}/{totalCount}</strong> ({percentLearned}%)
          </div>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => setMode("list")}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              mode === "list"
                ? "bg-[#C81E45] text-white border-[#C81E45]"
                : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
            }`}
          >
            Danh sách ({totalCount})
          </button>

          <button
            type="button"
            onClick={() => setMode("learn")}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
              mode === "learn"
                ? "bg-[#C81E45] text-white border-[#C81E45]"
                : "bg-[#FFF1F3] text-[#C81E45] border-[#FBD5DC] hover:bg-[#FFE4E8]"
            }`}
          >
            Học từ
          </button>

          <button
            type="button"
            onClick={() => {
              setStudyIndex(0);
              setIsFlipped(false);
              setMode("study");
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              mode === "study"
                ? "bg-[#C81E45] text-white border-[#C81E45]"
                : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
            }`}
          >
            Học thẻ
          </button>

          <button
            type="button"
            onClick={handleStartQuiz}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              mode === "quiz"
                ? "bg-[#C81E45] text-white border-[#C81E45]"
                : "bg-[#FFF1F3] text-[#C81E45] border-[#FBD5DC] hover:bg-[#FFE4E8]"
            }`}
          >
            Trắc nghiệm ({learnedCount}/{totalCount})
          </button>
        </div>
      </div>

      {/* ============================================================ */}
      {/* 1. LIST MODE (Clean Editorial Cards Matching Mockup)         */}
      {/* ============================================================ */}
      {mode === "list" && (
        <div className="space-y-3">
          {/* Status Filter Tabs (Tất cả / Chưa học / Đã học) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "all", label: "Tất cả", count: filterCounts.all },
                { key: "unlearned", label: "Chưa học", count: filterCounts.unlearned },
                { key: "learned", label: "Đã học", count: filterCounts.learned },
              ] as const
            ).map((item) => {
              const active = learnedFilter === item.key;
              const activeCls =
                item.key === "learned"
                  ? "bg-emerald-600 text-white border-emerald-600"
                  : item.key === "unlearned"
                  ? "bg-amber-500 text-white border-amber-500"
                  : "bg-[#111827] text-white border-[#111827]";
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setLearnedFilter(item.key)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                    active
                      ? activeCls
                      : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#D1D5DB] hover:text-[#111827]"
                  }`}
                >
                  <span>{item.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                      active ? "bg-white/20 text-white" : "bg-[#F3F4F6] text-[#6B7280]"
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          {filteredVocab.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#EAECEF] py-10 px-4 text-center text-xs text-[#6B7280] space-y-2">
              <p>
                {searchQuery.trim()
                  ? `Không tìm thấy từ vựng phù hợp với "${searchQuery}".`
                  : learnedFilter === "learned"
                  ? "Chưa có từ vựng nào được đánh dấu đã học."
                  : learnedFilter === "unlearned"
                  ? "Tuyệt vời! Bạn đã học xong tất cả từ vựng trong bài này."
                  : "Không có từ vựng nào."}
              </p>
              {learnedFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setLearnedFilter("all")}
                  className="text-[#C81E45] font-semibold hover:underline cursor-pointer"
                >
                  Xem tất cả từ vựng
                </button>
              )}
            </div>
          ) : (
            filteredVocab.map((v) => {
              const prog = getVocabProgress(v.id);
              const mainText = v.kanji || v.hiragana || "";
              const furigana = isJa && v.kanji && v.hiragana && v.kanji !== v.hiragana ? v.hiragana : undefined;
              const inlineRomaji = isJa
                ? (v as any).romaji || (v.hiragana ? hiraganaToRomaji(v.hiragana) : "")
                : v.phonetic || (v.kanji && v.hiragana && v.kanji !== v.hiragana ? v.hiragana : "");
              const exampleText = (v as any).example as string | undefined;
              const exampleMeaning = (v as any).exampleMeaning as string | undefined;
              const displayExample = exampleText
                ? exampleMeaning
                  ? `${exampleText} (${exampleMeaning})`
                  : exampleText
                : v.onyomi
                ? `Hán Việt: ${v.onyomi}`
                : undefined;

              return (
                <div
                  key={v.id}
                  className={`bg-white rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 border transition-all flex items-start justify-between gap-4 ${
                    prog.learned
                      ? "border-emerald-200/80 hover:border-emerald-300"
                      : "border-[#EAECEF] hover:border-[#FBD5DC]"
                  }`}
                >
                  {/* Left Editorial Word Stack */}
                  <div className="min-w-0 flex-1">
                    {furigana && (
                      <div className="text-[11px] font-medium text-[#6B7280] font-jp leading-tight">
                        {furigana}
                      </div>
                    )}

                    <div className="flex items-baseline gap-2 flex-wrap mt-0.5">
                      <span className="text-lg sm:text-xl font-bold text-[#111827] font-jp leading-snug select-text">
                        {mainText}
                      </span>
                      {inlineRomaji && (
                        <span className="text-xs text-[#6B7280] font-normal">
                          {inlineRomaji}
                        </span>
                      )}
                    </div>

                    <div className="text-[13px] sm:text-sm font-bold text-[#C81E45] mt-1 leading-snug select-text">
                      {v.meaning}
                    </div>

                    {displayExample && (
                      <p className="text-xs text-[#6B7280] mt-1 font-jp leading-relaxed">
                        {exampleText ? `VD: ${displayExample}` : displayExample}
                      </p>
                    )}
                  </div>

                  {/* Right Compact Actions */}
                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    {mainText && (
                      <button
                        type="button"
                        onClick={() => speakText(mainText)}
                        className="w-8 h-8 rounded-xl border border-[#EAECEF] bg-white hover:bg-[#FFF1F3] hover:border-[#FBD5DC] text-[#6B7280] hover:text-[#C81E45] flex items-center justify-center transition-colors cursor-pointer"
                        title="Nghe phát âm"
                      >
                        <VolumeIcon className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleFavorite(v.id)}
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                        prog.favorite
                          ? "bg-amber-50 border-amber-200 text-amber-500"
                          : "bg-white border-[#EAECEF] text-[#9CA3AF] hover:text-amber-500 hover:border-amber-200"
                      }`}
                      title={prog.favorite ? "Bỏ yêu thích" : "Đánh dấu yêu thích"}
                    >
                      <StarIcon className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(pendingLearnedIds[v.id])}
                      onClick={() => handleToggleLearned(v.id)}
                      className={`h-8 min-w-[74px] px-3 rounded-xl text-[11px] font-semibold border transition-colors inline-flex items-center justify-center ${
                        pendingLearnedIds[v.id]
                          ? "bg-[#F9FAFB] text-[#6B7280] border-[#EAECEF] cursor-wait"
                          : prog.learned
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/70 cursor-pointer"
                          : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45] cursor-pointer"
                      }`}
                      title={
                        pendingLearnedIds[v.id]
                          ? "Đang cập nhật..."
                          : prog.learned
                          ? "Đã thuộc"
                          : "Đánh dấu đã thuộc"
                      }
                    >
                      {pendingLearnedIds[v.id] ? (
                        <span
                          className="w-3.5 h-3.5 rounded-full border-2 border-[#C81E45]/25 border-t-[#C81E45] animate-spin"
                          aria-label="Đang cập nhật..."
                        />
                      ) : prog.learned ? (
                        "Đã thuộc"
                      ) : (
                        "Đánh dấu"
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* 2. STUDY FLASHCARD MODE */}
      {/* ============================================================ */}
      {mode === "study" && currentStudyItem && (
        <div className="space-y-4 max-w-2xl mx-auto py-2">
          {/* Study Header Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 font-medium">
            <button
              type="button"
              onClick={() => setMode("list")}
              className="text-[#C81E45] hover:underline flex items-center gap-1 font-bold cursor-pointer"
            >
              ← Trở về danh sách
            </button>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowCardSettings((prev) => !prev)}
                className={`px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1 cursor-pointer font-semibold ${
                  showCardSettings
                    ? "bg-[#FFF1F3] border-[#C81E45] text-[#C81E45]"
                    : "bg-white border-[#EAECEF] text-gray-700 hover:border-[#FBD5DC] hover:text-[#C81E45]"
                }`}
                title="Cài đặt hiển thị mặt trước và mặt sau"
              >
                ⚙️ Hiển thị thẻ
              </button>
              <button
                type="button"
                onClick={handleShuffleStudy}
                className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 transition-all flex items-center gap-1 cursor-pointer"
                title="Xáo trộn ngẫu nhiên"
              >
                🔀 Xáo thẻ
              </button>
              <span className="font-extrabold text-gray-800 tabular-nums">
                Thẻ {studyIndex + 1} / {studyList.length}
              </span>
            </div>
          </div>

          {/* Front / Back Display Settings Panel */}
          {showCardSettings && (
            <div className="bg-white rounded-2xl border border-[#FBD5DC] p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#F1F3F5]">
                <div>
                  <h3 className="text-xs font-extrabold text-[#111827]">
                    Cài đặt hiển thị mặt trước & mặt sau
                  </h3>
                  <p className="text-[11px] text-[#6B7280] mt-0.5">
                    Chọn các trường thông tin muốn hiển thị trên từng mặt thẻ (tự động lưu).
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSwapCardSides}
                    className="px-2.5 py-1 rounded-lg bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    ⇄ Đảo 2 mặt
                  </button>
                  <button
                    type="button"
                    onClick={handleResetCardSettings}
                    className="px-2.5 py-1 rounded-lg bg-[#FAFAFB] hover:bg-gray-100 text-[#4B5563] border border-[#EAECEF] text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    Mặc định
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FieldSelector
                  label="Mặt trước"
                  settings={cardSettings.front}
                  onChange={(front) => saveCardSettings({ ...cardSettings, front })}
                  langCode={langCode}
                />
                <FieldSelector
                  label="Mặt sau"
                  settings={cardSettings.back}
                  onChange={(back) => saveCardSettings({ ...cardSettings, back })}
                  langCode={langCode}
                />
              </div>
            </div>
          )}

          {/* Flashcard Box with Flip */}
          <div
            onClick={() => setIsFlipped(!isFlipped)}
            className="w-full min-h-[320px] bg-white rounded-3xl border-2 border-[#FBD5DC] shadow-md p-6 sm:p-8 flex flex-col justify-between cursor-pointer select-none transition-all hover:border-[#FBD5DC] relative overflow-hidden group"
          >
            {/* Top row: Word type & Audio */}
            <div className="flex items-center justify-between relative z-10">
              <div className="flex items-center gap-2">
                {currentStudyItem.wordType && (
                  <span
                    className={`text-[10px] font-bold px-2.5 py-0.5 rounded-lg border ${
                      (WORD_TYPE_STYLES[currentStudyItem.wordType as WordType] || WORD_TYPE_STYLES["Danh từ"]).bg
                    } ${
                      (WORD_TYPE_STYLES[currentStudyItem.wordType as WordType] || WORD_TYPE_STYLES["Danh từ"]).text
                    } ${
                      (WORD_TYPE_STYLES[currentStudyItem.wordType as WordType] || WORD_TYPE_STYLES["Danh từ"]).border
                    }`}
                  >
                    {currentStudyItem.wordType}
                  </span>
                )}
                {getVocabProgress(currentStudyItem.id).learned && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
                    ✓ Đã Pass
                  </span>
                )}
              </div>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  const t = currentStudyItem.kanji || currentStudyItem.hiragana || "";
                  if (t) speakText(t);
                }}
                className="w-10 h-10 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] flex items-center justify-center transition-colors text-lg"
                title="Nghe phát âm"
              >
                🔊
              </button>
            </div>

            {/* Card Content (Flip toggle driven by cardSettings.front / cardSettings.back) */}
            {(() => {
              const activeSideSettings = isFlipped ? cardSettings.back : cardSettings.front;
              const visibleFields = getVisibleCardFields(currentStudyItem, activeSideSettings);

              return (
                <div className="my-6 text-center space-y-3 relative z-10">
                  {visibleFields.length === 0 ? (
                    <div className="space-y-2 py-4">
                      <p className="text-sm font-semibold text-gray-400">
                        Chưa chọn trường hiển thị cho {isFlipped ? "mặt sau" : "mặt trước"}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowCardSettings(true);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] text-xs font-bold hover:bg-[#FFE4E8] transition-colors cursor-pointer"
                      >
                        ⚙️ Mở cài đặt hiển thị
                      </button>
                    </div>
                  ) : (
                    <>
                      {visibleFields.map((field) => (
                        <div key={field} className="flex flex-col items-center">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-0.5">
                            {labels[field]}
                          </span>
                          <div
                            className={
                              field === "kanji"
                                ? "text-4xl sm:text-5xl font-extrabold text-gray-900 tracking-tight font-jp"
                                : field === "hiragana"
                                ? "text-xl sm:text-2xl font-bold text-[#C81E45] font-mono"
                                : field === "onyomi"
                                ? "text-base sm:text-lg font-semibold text-[#C81E45]"
                                : field === "meaning"
                                ? "text-2xl sm:text-3xl font-extrabold text-emerald-800"
                                : "text-sm sm:text-base text-gray-600 italic"
                            }
                          >
                            {currentStudyItem[field]}
                          </div>
                        </div>
                      ))}

                      {activeSideSettings.hiragana && currentStudyItem.phonetic && (
                        <div className="text-xs text-gray-400 font-mono">
                          [{currentStudyItem.phonetic}]
                        </div>
                      )}

                      <p className="text-xs text-gray-400 pt-3">
                        👆 Nhấp vào thẻ để lật sang {isFlipped ? "mặt trước" : "mặt sau"}
                      </p>
                    </>
                  )}
                </div>
              );
            })()}

            {/* Bottom Card Footer */}
            <div className="border-t border-gray-100 pt-3 flex items-center justify-between text-xs text-gray-400">
              <span className="flex items-center gap-1 font-semibold text-[#C81E45]">
                ↻ {isFlipped ? "Mặt sau" : "Mặt trước"}
              </span>
              <span className="text-[11px]">Nhấn thẻ hoặc nút bên dưới</span>
            </div>
          </div>

          {/* Navigation Controls */}
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => {
                if (studyIndex > 0) {
                  setStudyIndex((prev) => prev - 1);
                  setIsFlipped(false);
                }
              }}
              disabled={studyIndex === 0}
              className="flex-1 py-3 px-4 bg-white border border-gray-200 text-gray-700 font-bold rounded-2xl hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all text-xs flex items-center justify-center gap-1"
            >
              ← Thẻ trước
            </button>

            <button
              onClick={() => setIsFlipped(!isFlipped)}
              className="py-3 px-4 bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] font-bold rounded-2xl hover:bg-[#FFE4E8] transition-all text-xs"
            >
              ↻ Lật thẻ
            </button>

            <button
              onClick={() => {
                if (studyIndex < studyList.length - 1) {
                  setStudyIndex((prev) => prev + 1);
                  setIsFlipped(false);
                }
              }}
              disabled={studyIndex === studyList.length - 1}
              className="flex-1 py-3 px-4 bg-[#C81E45] text-white font-bold rounded-2xl hover:bg-[#A61738] disabled:opacity-30 disabled:cursor-not-allowed transition-all text-xs flex items-center justify-center gap-1 shadow-xs"
            >
              Thẻ tiếp theo →
            </button>
          </div>

          {/* Quick Mark Actions */}
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={Boolean(pendingLearnedIds[currentStudyItem.id])}
              onClick={() => handleToggleLearned(currentStudyItem.id)}
              className={`min-w-[156px] px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center justify-center gap-1.5 ${
                pendingLearnedIds[currentStudyItem.id]
                  ? "bg-gray-50 border-gray-200 text-gray-500 cursor-wait"
                  : getVocabProgress(currentStudyItem.id).learned
                  ? "bg-emerald-50 border-emerald-300 text-emerald-700 cursor-pointer"
                  : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50 cursor-pointer"
              }`}
            >
              {pendingLearnedIds[currentStudyItem.id] ? (
                <span
                  className="w-3.5 h-3.5 rounded-full border-2 border-[#C81E45]/25 border-t-[#C81E45] animate-spin"
                  aria-label="Đang cập nhật..."
                />
              ) : getVocabProgress(currentStudyItem.id).learned ? (
                "✓ Đã thuộc (Đã Pass)"
              ) : (
                "⭕ Đánh dấu đã thuộc"
              )}
            </button>

            <button
              onClick={() => toggleFavorite(currentStudyItem.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
                getVocabProgress(currentStudyItem.id).favorite
                  ? "bg-amber-50 border-amber-300 text-amber-600"
                  : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50"
              }`}
            >
              ★ {getVocabProgress(currentStudyItem.id).favorite ? "Đã thích" : "Yêu thích"}
            </button>
          </div>

          {/* CTA to Quiz */}
          <div className="bg-emerald-50/60 p-4 rounded-2xl border border-emerald-100 text-center space-y-2 mt-4">
            <p className="text-xs text-emerald-900 font-medium">
              Bạn đã tự tin với các từ vựng này chưa? Hãy làm trắc nghiệm để tự động <strong>Pass</strong> toàn bộ bài học nhé!
            </p>
            <button
              onClick={handleStartQuiz}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all"
            >
              🎯 Bắt đầu Làm trắc nghiệm Pass ngay →
            </button>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 3. QUIZ PASS MODE */}
      {/* ============================================================ */}
      {mode === "quiz" && (
        <div className="max-w-2xl mx-auto py-2 space-y-4">
          {!quizFinished ? (
            quizQuestions[quizIndex] && (
              <div className="bg-white rounded-3xl p-6 sm:p-8 border border-gray-100 shadow-sm space-y-6">
                {/* Quiz Header */}
                <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#C81E45] bg-[#FFF1F3] px-2.5 py-1 rounded-full border border-[#FBD5DC]">
                      Câu {quizIndex + 1} / {quizQuestions.length}
                    </span>
                    <span className="ml-2 text-xs text-emerald-600 font-bold">
                      Đúng: {correctCount}
                    </span>
                  </div>

                  <button
                    onClick={() => setMode("list")}
                    className="text-xs text-gray-400 hover:text-gray-600 font-medium"
                  >
                    Thoát
                  </button>
                </div>

                {/* Question Box */}
                <div className="text-center py-4 space-y-2">
                  <p className="text-xs text-gray-400 font-medium">
                    {quizQuestions[quizIndex].type === "jp_to_vi"
                      ? "Chọn NGHĨA TIẾNG VIỆT chính xác của từ sau:"
                      : `Chọn TỪ ${langMeta.name.toUpperCase()} mang ý nghĩa sau:`}
                  </p>
                  <div className="text-3xl sm:text-4xl font-black text-gray-900 tracking-tight">
                    {quizQuestions[quizIndex].questionText}
                  </div>
                  {quizQuestions[quizIndex].hintText && (
                    <p className="text-sm font-bold text-[#C81E45] font-mono">
                      {quizQuestions[quizIndex].hintText}
                    </p>
                  )}
                </div>

                {/* Dialogue Box (A & B with translation toggle button) */}
                {quizQuestions[quizIndex].dialogue && quizQuestions[quizIndex].dialogue!.length > 0 && (
                  <div className="bg-slate-50/90 border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-2.5 shadow-3xs text-left mb-3">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-200/60 pb-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs">💬</span>
                        <span className="text-[11px] font-black text-slate-700 uppercase tracking-wider">
                          Đoạn hội thoại mẫu (A & B)
                        </span>
                      </div>

                      {/* Switch Target Language / Vietnamese button */}
                      <button
                        type="button"
                        onClick={() => toggleQuizTranslation(quizIndex)}
                        className={`px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-3xs border ${
                          showQuizTranslation[quizIndex]
                            ? "bg-[#C81E45] text-white border-[#C81E45] hover:bg-[#A61738]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-[#FFF1F3] hover:text-[#C81E45] hover:border-[#FBD5DC]"
                        }`}
                        title={`Bấm để chuyển đổi giữa ${langMeta.name} và Tiếng Việt`}
                      >
                        <span>{showQuizTranslation[quizIndex] ? langMeta.flag : "🌐"}</span>
                        <span>{showQuizTranslation[quizIndex] ? langMeta.name : "Dịch"}</span>
                      </button>
                    </div>

                    {/* Lines A and B */}
                    <div className="space-y-2 pt-0.5">
                      {quizQuestions[quizIndex].dialogue!.map((line, lIdx) => (
                        <div key={lIdx} className="flex items-start gap-2.5">
                          <span
                            className={`w-6 h-6 rounded-full flex items-center justify-center font-black text-[11px] shrink-0 shadow-2xs mt-0.5 ${
                              line.speaker === "A"
                                ? "bg-blue-600 text-white"
                                : "bg-emerald-600 text-white"
                            }`}
                          >
                            {line.speaker}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">
                              {showQuizTranslation[quizIndex] ? line.textVi : line.textJa}
                            </p>
                          </div>
                          {/* Audio speech button */}
                          {!showQuizTranslation[quizIndex] && (
                            <button
                              type="button"
                              onClick={() => speakText(line.textJa)}
                              className="text-xs text-slate-400 hover:text-[#C81E45] p-1 rounded-lg hover:bg-white transition-colors cursor-pointer shrink-0"
                              title="Nghe phát âm câu này"
                            >
                              🔊
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 4 Choices */}
                <div className="grid grid-cols-1 gap-2.5">
                  {quizQuestions[quizIndex].options.map((opt, optIdx) => {
                    const isSelected = selectedAnswer === opt;
                    const isCorrect = opt === quizQuestions[quizIndex].correctAnswer;

                    let btnStyle = "border-gray-200 bg-white text-gray-800 hover:bg-[#FFF1F3]/50 hover:border-[#FBD5DC]";

                    if (isAnswerChecked) {
                      if (isCorrect) {
                        btnStyle = "border-emerald-500 bg-emerald-50 text-emerald-900 font-bold ring-2 ring-emerald-300";
                      } else if (isSelected) {
                        btnStyle = "border-rose-500 bg-rose-50 text-rose-900 font-bold ring-2 ring-rose-300";
                      } else {
                        btnStyle = "border-gray-100 bg-gray-50 text-gray-400 opacity-60";
                      }
                    }

                    return (
                      <button
                        key={optIdx}
                        disabled={isAnswerChecked}
                        onClick={() => handleSelectAnswer(opt)}
                        className={`p-4 rounded-2xl border text-left text-sm transition-all flex items-center justify-between gap-3 ${btnStyle}`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-7 h-7 rounded-xl bg-black/5 flex items-center justify-center font-bold text-xs shrink-0">
                            {["A", "B", "C", "D"][optIdx] || optIdx + 1}
                          </span>
                          <span className="font-semibold text-sm sm:text-base">{opt}</span>
                        </div>
                        {isAnswerChecked && isCorrect && (
                          <span className="text-emerald-600 font-bold text-sm shrink-0">✓ Đúng</span>
                        )}
                        {isAnswerChecked && isSelected && !isCorrect && (
                          <span className="text-rose-600 font-bold text-sm shrink-0">✕ Sai</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Feedback & Next Button */}
                {isAnswerChecked && (
                  <div className="pt-2 space-y-3 animate-fadeIn">
                    {selectedAnswer === quizQuestions[quizIndex].correctAnswer ? (
                      <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-center justify-between text-xs text-emerald-900">
                        <span className="font-extrabold flex items-center gap-1.5">
                          🎉 Chính xác! Bạn đã PASS từ vựng này.
                        </span>
                        <span className="text-[10px] bg-emerald-200 text-emerald-800 px-2 py-0.5 rounded-md font-bold">
                          ✓ Đã ghi nhận
                        </span>
                      </div>
                    ) : (
                      <div className="p-3.5 bg-rose-50 rounded-2xl border border-rose-200 text-xs text-rose-900 space-y-1">
                        <div className="font-extrabold">Chưa chính xác!</div>
                        <div>
                          Đáp án đúng là:{" "}
                          <strong className="text-emerald-700 underline font-bold">
                            {quizQuestions[quizIndex].correctAnswer}
                          </strong>
                        </div>
                      </div>
                    )}

                    <button
                      onClick={handleNextQuizQuestion}
                      className="w-full py-3.5 bg-gradient-to-r from-[#C81E45] to-[#A61738] text-white font-extrabold text-sm rounded-2xl shadow-md hover:opacity-95 transition-all flex items-center justify-center gap-2"
                    >
                      {quizIndex + 1 < quizQuestions.length ? (
                        <span>Câu tiếp theo →</span>
                      ) : (
                        <span>Xem kết quả bài trắc nghiệm 🏆</span>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )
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
                  <span className="font-black text-[#C81E45] text-base">
                    {correctCount} / {quizQuestions.length}
                  </span>{" "}
                  câu hỏi.
                </p>
              </div>

              {/* Passed notice */}
              <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs text-emerald-900 font-medium">
                {newlyPassedIds.length > 0 ? (
                  <span>
                    🌟 Chúc mừng! Bạn vừa <strong>Pass thành công {newlyPassedIds.length} từ vựng mới</strong> trong bài kiểm tra này!
                  </span>
                ) : (
                  <span>
                    Tiến độ bài học đã được cập nhật thành công vào hệ thống.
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
                  onClick={handleStartQuiz}
                  className="flex-1 py-3 px-4 bg-gradient-to-r from-[#C81E45] to-[#A61738] text-white font-bold rounded-2xl shadow-xs text-xs hover:opacity-95 transition-all"
                >
                  🔄 Làm lại trắc nghiệm
                </button>

                <button
                  onClick={() => {
                    setStudyIndex(0);
                    setIsFlipped(false);
                    setMode("study");
                  }}
                  className="flex-1 py-3 px-4 bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] font-bold rounded-2xl text-xs hover:bg-[#FFE4E8] transition-all"
                >
                  🎴 Ôn lại ở Chế độ học
                </button>

                <button
                  onClick={() => setMode("list")}
                  className="flex-1 py-3 px-4 bg-gray-100 text-gray-700 font-bold rounded-2xl text-xs hover:bg-gray-200 transition-all"
                >
                  📋 Xem danh sách
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* 4. GUIDED 3-WORD LEARN FLOW (30 TARGET + 8 NEW + 10 OLD)     */}
      {/* ============================================================ */}
      {mode === "learn" && (
        <LessonVocabLearnFlow
          vocabulary={vocabulary}
          extendedVocabulary={extendedVocabulary}
          getVocabProgress={getVocabProgress}
          updateProgress={updateProgress}
          langCode={langCode}
          onExit={() => setMode("list")}
        />
      )}
    </div>
  );
}

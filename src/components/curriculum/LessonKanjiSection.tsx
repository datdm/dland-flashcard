"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { KanjiItem } from "@/lib/repositories/types";
import { KanjiProgress } from "@/hooks/useKanjiProgress";
import KanjiStrokeViewer from "@/components/KanjiStrokeViewer";
import { SearchIcon } from "@/components/NavIcons";

interface Props {
  kanjiItems: KanjiItem[];
  getKanjiProgress: (id: string) => KanjiProgress;
  toggleKanjiLearned: (id: string, options?: { waitForServer?: boolean }) => void | Promise<boolean | void>;
  toggleKanjiFavorite: (id: string) => void;
  updateKanjiProgress: (id: string, patch: Partial<KanjiProgress>) => void;
}

interface KanjiQuizQuestion {
  kanji: KanjiItem;
  type: "kanji_to_hanviet" | "hanviet_to_kanji";
  questionText: string;
  subText?: string;
  correctAnswer: string;
  options: string[];
}

export default function LessonKanjiSection({
  kanjiItems,
  getKanjiProgress,
  toggleKanjiLearned,
  toggleKanjiFavorite,
  updateKanjiProgress,
}: Props) {
  const [mode, setMode] = useState<"list" | "study" | "quiz">("list");
  const [searchQuery, setSearchQuery] = useState("");
  const [pendingLearnedIds, setPendingLearnedIds] = useState<Record<string, boolean>>({});

  const handleToggleKanjiLearned = useCallback(
    async (id: string) => {
      if (pendingLearnedIds[id]) return;
      setPendingLearnedIds((prev) => ({ ...prev, [id]: true }));
      try {
        await toggleKanjiLearned(id, { waitForServer: true });
      } finally {
        setPendingLearnedIds((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    },
    [pendingLearnedIds, toggleKanjiLearned]
  );

  // ====================== STUDY MODE STATES ======================
  const [studyIndex, setStudyIndex] = useState(0);
  const [studyList, setStudyList] = useState<KanjiItem[]>(kanjiItems);

  useEffect(() => {
    setStudyList(kanjiItems);
    setStudyIndex(0);
  }, [kanjiItems]);

  const handleShuffleStudy = () => {
    const shuffled = [...studyList].sort(() => Math.random() - 0.5);
    setStudyList(shuffled);
    setStudyIndex(0);
  };

  const currentStudyItem = studyList[studyIndex] || null;

  // ====================== QUIZ MODE STATES ======================
  const [quizQuestions, setQuizQuestions] = useState<KanjiQuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [isAnswerChecked, setIsAnswerChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [newlyPassedIds, setNewlyPassedIds] = useState<string[]>([]);
  const [incorrectItems, setIncorrectItems] = useState<KanjiItem[]>([]);

  const generateQuiz = useCallback(() => {
    if (!kanjiItems || kanjiItems.length === 0) return;

    const questions: KanjiQuizQuestion[] = kanjiItems.map((item, index) => {
      const isKanjiToMeaning = index % 2 === 0;

      if (isKanjiToMeaning) {
        const correctAnswer = `${item.hanViet} (${item.meaning})`;
        const distractors = kanjiItems
          .filter((k) => k.id !== item.id)
          .map((k) => `${k.hanViet} (${k.meaning})`);

        const shuffledDistractors = distractors.sort(() => Math.random() - 0.5).slice(0, 3);
        const fallbackOptions = ["NHẬT (Mặt trời)", "NGUYỆT (Mặt trăng)", "HOẢ (Lửa)", "THUỶ (Nước)"];
        while (shuffledDistractors.length < 3) {
          const fb = fallbackOptions[shuffledDistractors.length % fallbackOptions.length];
          if (!shuffledDistractors.includes(fb) && fb !== correctAnswer) {
            shuffledDistractors.push(fb);
          } else {
            shuffledDistractors.push(`Hán tự ${shuffledDistractors.length + 2}`);
          }
        }

        const options = [correctAnswer, ...shuffledDistractors].sort(() => Math.random() - 0.5);

        return {
          kanji: item,
          type: "kanji_to_hanviet",
          questionText: item.kanji,
          subText: "Chọn Âm Hán Việt và Ý Nghĩa tương ứng của chữ Hán trên:",
          correctAnswer,
          options,
        };
      } else {
        const correctAnswer = item.kanji;
        const distractors = kanjiItems
          .filter((k) => k.id !== item.id)
          .map((k) => k.kanji);

        const shuffledDistractors = distractors.sort(() => Math.random() - 0.5).slice(0, 3);
        const fallbackOptions = ["日", "月", "火", "水", "木", "金", "土"];
        while (shuffledDistractors.length < 3) {
          const fb = fallbackOptions[shuffledDistractors.length % fallbackOptions.length];
          if (!shuffledDistractors.includes(fb) && fb !== correctAnswer) {
            shuffledDistractors.push(fb);
          } else {
            shuffledDistractors.push(`字${shuffledDistractors.length + 2}`);
          }
        }

        const options = [correctAnswer, ...shuffledDistractors].sort(() => Math.random() - 0.5);

        return {
          kanji: item,
          type: "hanviet_to_kanji",
          questionText: `${item.hanViet}`,
          subText: `Chọn chữ Hán mang nghĩa "${item.meaning}":`,
          correctAnswer,
          options,
        };
      }
    });

    const shuffledQuestions = questions.sort(() => Math.random() - 0.5);
    setQuizQuestions(shuffledQuestions);
    setQuizIndex(0);
    setSelectedAnswer(null);
    setIsAnswerChecked(false);
    setCorrectCount(0);
    setQuizFinished(false);
    setNewlyPassedIds([]);
    setIncorrectItems([]);
  }, [kanjiItems]);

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

      // AUTOMATIC PASS LOGIC:
      const currentProg = getKanjiProgress(currentQ.kanji.id);
      if (!currentProg.learned) {
        updateKanjiProgress(currentQ.kanji.id, {
          learned: true,
          learnedAt: new Date().toISOString(),
        });
        setNewlyPassedIds((prev) => [...prev, currentQ.kanji.id]);
      }
    } else {
      setIncorrectItems((prev) => [...prev, currentQ.kanji]);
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

  // Filtered Kanji for list view
  const filteredKanji = useMemo(() => {
    if (!searchQuery.trim()) return kanjiItems;
    const q = searchQuery.toLowerCase().trim();
    return kanjiItems.filter(
      (k) =>
        k.kanji?.toLowerCase().includes(q) ||
        k.hanViet?.toLowerCase().includes(q) ||
        k.meaning?.toLowerCase().includes(q) ||
        k.radical?.toLowerCase().includes(q)
    );
  }, [kanjiItems, searchQuery]);

  const totalCount = kanjiItems.length;
  const learnedCount = kanjiItems.filter((k) => getKanjiProgress(k.id).learned).length;
  const percentLearned = totalCount > 0 ? Math.round((learnedCount / totalCount) * 100) : 0;

  if (totalCount === 0) {
    return (
      <div className="text-center py-12 text-gray-400">
        Không có chữ Hán nào trong bài học này
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Editorial Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        {mode === "list" ? (
          <div className="relative w-full sm:w-72">
            <SearchIcon className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm chữ Hán, âm Hán Việt, nghĩa..."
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
            onClick={() => {
              setStudyIndex(0);
              setMode("study");
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              mode === "study"
                ? "bg-[#C81E45] text-white border-[#C81E45]"
                : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
            }`}
          >
            Học chữ Hán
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
      {/* 1. LIST MODE */}
      {/* ============================================================ */}
      {mode === "list" && (
        <div className="space-y-3">
          {filteredKanji.map((kanji) => (
            <KanjiStrokeViewer
              key={kanji.id}
              kanji={kanji}
              progress={getKanjiProgress(kanji.id)}
              onToggleLearned={handleToggleKanjiLearned}
              onToggleFavorite={toggleKanjiFavorite}
              isTogglingLearned={Boolean(pendingLearnedIds[kanji.id])}
            />
          ))}
        </div>
      )}

      {/* ============================================================ */}
      {/* 2. STUDY MODE */}
      {/* ============================================================ */}
      {mode === "study" && currentStudyItem && (
        <div className="space-y-4 max-w-2xl mx-auto py-2">
          {/* Header */}
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <button
              onClick={() => setMode("list")}
              className="text-[#C81E45] hover:underline flex items-center gap-1 font-bold"
            >
              ← Trở về danh sách
            </button>
            <div className="flex items-center gap-3">
              <button
                onClick={handleShuffleStudy}
                className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 transition-all flex items-center gap-1"
                title="Xáo trộn ngẫu nhiên"
              >
                🔀 Xáo thẻ
              </button>
              <span className="font-extrabold text-gray-800">
                Chữ Hán {studyIndex + 1} / {studyList.length}
              </span>
            </div>
          </div>

          {/* Kanji Card Viewer Reuse */}
          <div className="space-y-4">
            <KanjiStrokeViewer
              kanji={currentStudyItem}
              progress={getKanjiProgress(currentStudyItem.id)}
              onToggleLearned={handleToggleKanjiLearned}
              onToggleFavorite={toggleKanjiFavorite}
              isTogglingLearned={Boolean(pendingLearnedIds[currentStudyItem.id])}
            />
          </div>

          {/* Navigation Controls */}
          <div className="flex items-center justify-between gap-3">
            <button
              onClick={() => {
                if (studyIndex > 0) setStudyIndex((prev) => prev - 1);
              }}
              disabled={studyIndex === 0}
              className="flex-1 py-3 px-4 bg-white border border-gray-200 text-gray-700 font-bold rounded-2xl hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all text-xs flex items-center justify-center gap-1"
            >
              ← Chữ trước
            </button>

            <button
              onClick={() => {
                if (studyIndex < studyList.length - 1) setStudyIndex((prev) => prev + 1);
              }}
              disabled={studyIndex === studyList.length - 1}
              className="flex-1 py-3 px-4 bg-[#C81E45] text-white font-bold rounded-2xl hover:bg-[#A61738] disabled:opacity-30 disabled:cursor-not-allowed transition-all text-xs flex items-center justify-center gap-1 shadow-xs"
            >
              Chữ tiếp theo →
            </button>
          </div>

          {/* CTA to Quiz */}
          <div className="bg-emerald-50/60 p-4 rounded-2xl border border-emerald-100 text-center space-y-2 mt-4">
            <p className="text-xs text-emerald-900 font-medium">
              Kiểm tra khả năng nhận diện Hán tự và âm Hán Việt để tự động <strong>Pass</strong> bài học!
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
                  {quizQuestions[quizIndex].subText && (
                    <p className="text-xs text-[#C81E45] font-bold">
                      {quizQuestions[quizIndex].subText}
                    </p>
                  )}
                  <div className="text-4xl sm:text-5xl font-black text-gray-900 tracking-tight">
                    {quizQuestions[quizIndex].questionText}
                  </div>
                </div>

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
                          🎉 Chính xác! Bạn đã PASS chữ Hán này.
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
              <div className="w-20 h-20 mx-auto rounded-full bg-gradient-to-tr from-[#C81E45] to-pink-500 flex items-center justify-center text-4xl text-white shadow-md">
                🏆
              </div>

              <div className="space-y-2">
                <h3 className="text-2xl font-black text-gray-900">
                  Hoàn Thành Trắc Nghiệm Kanji!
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
                    🌟 Tuyệt vời! Bạn vừa <strong>Pass thành công {newlyPassedIds.length} chữ Hán mới</strong> trong bài này!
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
                    ⚠️ Các chữ Hán cần xem lại ({incorrectItems.length}):
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {incorrectItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-rose-50/50 border border-rose-100 flex items-center justify-between"
                      >
                        <span className="text-lg font-bold text-gray-900">
                          {item.kanji}
                        </span>
                        <span className="text-gray-500 truncate max-w-[60%]">
                          {item.hanViet} ({item.meaning})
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
    </div>
  );
}

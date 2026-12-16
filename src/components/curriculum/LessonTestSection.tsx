"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { DetailedLesson } from "@/lib/repositories/types";
import { fetchStaticJson } from "@/lib/repositories";
import { getSpeechLangCode } from "@/types";

export interface LessonTestQuestion {
  id: string;
  section: "vocab" | "kanji" | "grammar" | "dialogue" | "reading";
  sectionLabel: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LessonTestData {
  lesson: number;
  lessonId: string;
  level: string;
  title: string;
  timeLimitMinutes: number;
  passScore: number;
  passage?: string;
  questions: LessonTestQuestion[];
}

interface Props {
  lesson: DetailedLesson;
  langCode?: string;
  onPassTest?: (scorePct: number) => void;
  onResult?: (correct: number, total: number) => void;
}

const SECTION_META: Record<
  LessonTestQuestion["section"],
  { label: string; color: string }
> = {
  vocab: { label: "Từ vựng", color: "bg-blue-50 text-blue-700 border-blue-200" },
  kanji: { label: "Chữ Hán", color: "bg-purple-50 text-purple-700 border-purple-200" },
  grammar: { label: "Ngữ pháp", color: "bg-rose-50 text-[#C81E45] border-[#FBD5DC]" },
  dialogue: { label: "Giao tiếp", color: "bg-amber-50 text-amber-800 border-amber-200" },
  reading: { label: "Đọc hiểu", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

const testCache: Record<string, Record<string, LessonTestData>> = {};

function buildFallbackTest(lesson: DetailedLesson): LessonTestData | null {
  const qs: LessonTestQuestion[] = [];
  const vocabs = lesson.vocabulary || [];
  const grammars = lesson.grammarPoints || [];

  vocabs.slice(0, 8).forEach((v, idx) => {
    const jp = v.kanji || v.hiragana || "";
    const meaning = v.meaning || "";
    if (!jp || !meaning) return;
    const distractors = vocabs
      .filter((x) => x.id !== v.id && x.meaning && x.meaning !== meaning)
      .map((x) => x.meaning!)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
    if (distractors.length < 3) return;
    const opts = [meaning, ...distractors].sort(() => Math.random() - 0.5);
    qs.push({
      id: `fb-v-${idx + 1}`,
      section: "vocab",
      sectionLabel: "Từ vựng — Chọn nghĩa đúng",
      prompt: v.hiragana && v.hiragana !== jp ? `${jp}（${v.hiragana}）` : jp,
      options: opts,
      correctIndex: opts.indexOf(meaning),
      explanation: `「${jp}」 có nghĩa là: ${meaning}.`,
    });
  });

  grammars.slice(0, 6).forEach((g, idx) => {
    if (!g.structure || !g.meaning) return;
    const distractors = grammars
      .filter((x) => x.id !== g.id && x.meaning && x.meaning !== g.meaning)
      .map((x) => x.meaning)
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
    const fallbacks = [
      "Diễn tả hành động đang diễn ra",
      "Diễn tả sự cho phép hoặc cấm đoán",
      "Diễn tả nguyên nhân, lý do",
      "Diễn tả kinh nghiệm trong quá khứ",
    ];
    while (distractors.length < 3) {
      const fb = fallbacks[distractors.length];
      if (!distractors.includes(fb) && fb !== g.meaning) distractors.push(fb);
      else break;
    }
    if (distractors.length < 3) return;
    const opts = [g.meaning, ...distractors].sort(() => Math.random() - 0.5);
    qs.push({
      id: `fb-g-${idx + 1}`,
      section: "grammar",
      sectionLabel: "Ngữ pháp — Ý nghĩa mẫu câu",
      prompt: g.structure,
      options: opts,
      correctIndex: opts.indexOf(g.meaning),
      explanation: `「${g.structure}」: ${g.meaning}.`,
    });
  });

  if (qs.length === 0) return null;
  return {
    lesson: 0,
    lessonId: lesson.id,
    level: lesson.level || "N5",
    title: `Kiểm tra tổng hợp: ${lesson.name}`,
    timeLimitMinutes: 10,
    passScore: 100,
    questions: qs,
  };
}

export default function LessonTestSection({ lesson, langCode = "ja", onPassTest, onResult }: Props) {
  const [testData, setTestData] = useState<LessonTestData | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"practice" | "exam">("practice");
  const [started, setStarted] = useState(false);
  const [sectionFilter, setSectionFilter] = useState<string>("all");
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(900);
  const [bestScore, setBestScore] = useState<number | null>(null);

  // Load best score from localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = localStorage.getItem(`flashcash-lesson-test-best-${lesson.id}`);
    if (saved) setBestScore(Number(saved));
    else setBestScore(null);
  }, [lesson.id]);

  // Load official Minna N5/N4 test JSON on demand, else fallback
  useEffect(() => {
    let active = true;
    async function loadTest() {
      setLoading(true);
      setStarted(false);
      setSubmitted(false);
      setAnswers({});
      setFlagged({});
      setSectionFilter("all");

      let fileUrl = "";
      if (lesson.id.startsWith("minna-n5-")) fileUrl = "/data/n5-tests-minna.json";
      else if (lesson.id.startsWith("minna-n4-")) fileUrl = "/data/n4-tests-minna.json";

      if (fileUrl) {
        try {
          if (!testCache[fileUrl]) {
            const loaded = await fetchStaticJson<Record<string, LessonTestData>>(fileUrl);
            if (loaded) {
              testCache[fileUrl] = loaded;
            }
          }
          const found = testCache[fileUrl]?.[lesson.id];
          if (active && found) {
            setTestData(found);
            setSecondsLeft((found.timeLimitMinutes || 15) * 60);
            setLoading(false);
            return;
          }
        } catch (err) {
          console.error("Failed to load lesson test data:", err);
        }
      }

      if (active) {
        const fb = buildFallbackTest(lesson);
        setTestData(fb);
        setSecondsLeft((fb?.timeLimitMinutes || 10) * 60);
        setLoading(false);
      }
    }
    loadTest();
    return () => {
      active = false;
    };
  }, [lesson]);

  const handleSubmit = useCallback(() => {
    if (!testData) return;
    setSubmitted(true);
    let correct = 0;
    testData.questions.forEach((q) => {
      if (answers[q.id] === q.correctIndex) correct++;
    });
    const pct = Math.round((correct / testData.questions.length) * 100);
    const passed = correct === testData.questions.length;
    if (onResult) {
      onResult(correct, testData.questions.length);
    }
    if (typeof window !== "undefined") {
      const prev = Number(localStorage.getItem(`flashcash-lesson-test-best-${lesson.id}`) || -1);
      if (pct > prev) {
        localStorage.setItem(`flashcash-lesson-test-best-${lesson.id}`, String(pct));
        setBestScore(pct);
      }
    }
    if (passed && onPassTest) {
      onPassTest(100);
    }
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [testData, answers, lesson.id, onPassTest, onResult]);

  // Countdown timer in exam mode
  useEffect(() => {
    if (!started || mode !== "exam" || submitted) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [started, mode, submitted, handleSubmit]);

  const playSpeech = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/（\s*___\s*）|___|★|【|】/g, " ");
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = getSpeechLangCode(langCode);
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  };

  const startTest = (selectedMode: "practice" | "exam") => {
    setMode(selectedMode);
    setAnswers({});
    setFlagged({});
    setSubmitted(false);
    setSectionFilter("all");
    setSecondsLeft((testData?.timeLimitMinutes || 15) * 60);
    setStarted(true);
  };

  const sectionCounts = useMemo(() => {
    const map: Record<string, number> = {};
    (testData?.questions || []).forEach((q) => {
      map[q.section] = (map[q.section] || 0) + 1;
    });
    return map;
  }, [testData]);

  const visibleQuestions = useMemo(() => {
    if (!testData) return [];
    if (sectionFilter === "all") return testData.questions;
    if (sectionFilter === "flagged") return testData.questions.filter((q) => flagged[q.id]);
    if (sectionFilter === "wrong") {
      return testData.questions.filter(
        (q) => answers[q.id] !== undefined && answers[q.id] !== q.correctIndex
      );
    }
    return testData.questions.filter((q) => q.section === sectionFilter);
  }, [testData, sectionFilter, flagged, answers]);

  if (loading) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-gray-100 text-center text-gray-500 text-xs font-medium">
        Đang tải đề kiểm tra bài học...
      </div>
    );
  }

  if (!testData || testData.questions.length === 0) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-gray-100 text-center text-gray-400 text-xs">
        Bài học này chưa có đề kiểm tra.
      </div>
    );
  }

  const totalQs = testData.questions.length;
  const answeredCount = Object.keys(answers).length;
  const correctCount = testData.questions.reduce(
    (acc, q) => acc + (answers[q.id] === q.correctIndex ? 1 : 0),
    0
  );
  const scorePct = Math.round((correctCount / totalQs) * 100);
  const isPassed = correctCount === totalQs;

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  // Start screen
  if (!started) {
    return (
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#EAECEF] shadow-2xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[11px] font-bold">
                  Đề kiểm tra {testData.level} • {totalQs} câu
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[11px] font-semibold">
                  ⏱ {testData.timeLimitMinutes} phút • Đạt: 100% câu đúng
                </span>
                {bestScore !== null && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      bestScore >= 100
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    }`}
                  >
                    Điểm cao nhất: {bestScore}%
                  </span>
                )}
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#111827]">{testData.title}</h2>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                Kiểm tra toàn diện kiến thức bài học qua các kỹ năng: Từ vựng, Chữ Hán, Ngữ pháp (điền câu & sắp xếp ★), Giao tiếp và Đọc hiểu.
              </p>
            </div>
          </div>

          {/* Section Breakdown Pills */}
          <div className="flex flex-wrap gap-2">
            {(Object.keys(SECTION_META) as LessonTestQuestion["section"][]).map((sec) => {
              const cnt = sectionCounts[sec] || 0;
              if (cnt === 0) return null;
              return (
                <span
                  key={sec}
                  className={`px-3 py-1 rounded-xl border text-xs font-bold ${SECTION_META[sec].color}`}
                >
                  {SECTION_META[sec].label}: {cnt} câu
                </span>
              );
            })}
          </div>

          {/* Mode Selection Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
            <button
              type="button"
              onClick={() => startTest("practice")}
              className="text-left p-5 rounded-2xl border-2 border-[#FBD5DC] bg-[#FFF8FA] hover:bg-[#FFF1F3] transition-all cursor-pointer space-y-1.5 group"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-extrabold text-[#C81E45]">📖 Chế độ Luyện tập</span>
                <span className="text-xs font-bold text-[#C81E45] group-hover:translate-x-0.5 transition-transform">
                  Bắt đầu →
                </span>
              </div>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                Biết đáp án đúng/sai và xem giải thích tiếng Việt ngay sau mỗi câu chọn. Không giới hạn thời gian.
              </p>
            </button>

            <button
              type="button"
              onClick={() => startTest("exam")}
              className="text-left p-5 rounded-2xl border-2 border-[#EAECEF] bg-white hover:border-[#C81E45] hover:bg-[#FFF8FA] transition-all cursor-pointer space-y-1.5 group"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-extrabold text-[#111827]">⏱ Chế độ Thi thử ({testData.timeLimitMinutes} phút)</span>
                <span className="text-xs font-bold text-[#C81E45] group-hover:translate-x-0.5 transition-transform">
                  Vào thi →
                </span>
              </div>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                Bấm giờ đếm ngược, tự do chuyển câu và đánh dấu xem lại. Nộp bài để chấm điểm tổng kết.
              </p>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Sticky Top Control Bar */}
      <div className="sticky top-2 z-20 bg-white/95 backdrop-blur rounded-2xl p-3.5 sm:p-4 border border-[#EAECEF] shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="px-2.5 py-1 rounded-lg bg-[#FFF1F3] text-[#C81E45] text-xs font-extrabold">
            {mode === "exam" ? "⏱ Thi thử" : "📖 Luyện tập"}
          </span>
          <span className="text-xs font-bold text-[#374151] tabular-nums">
            Đã làm: {answeredCount}/{totalQs}
          </span>
          {mode === "exam" && !submitted && (
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-black tabular-nums ${
                secondsLeft <= 120
                  ? "bg-rose-100 text-rose-700 animate-pulse"
                  : "bg-gray-100 text-gray-800"
              }`}
            >
              {formatTime(secondsLeft)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!submitted && (
            <button
              type="button"
              onClick={handleSubmit}
              className="px-4 py-1.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
            >
              Nộp bài & Chấm điểm
            </button>
          )}
          <button
            type="button"
            onClick={() => setStarted(false)}
            className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            Đổi chế độ
          </button>
        </div>
      </div>

      {/* Result Banner */}
      {submitted && (
        <div
          className={`p-6 rounded-3xl border text-center space-y-3 ${
            isPassed
              ? "bg-emerald-50 border-emerald-200 text-emerald-950"
              : "bg-rose-50 border-rose-200 text-rose-950"
          }`}
        >
          <div className="text-3xl">{isPassed ? "🏆" : "📝"}</div>
          <h3 className="text-lg font-black">
            {isPassed
              ? `Xuất sắc! Bạn đã đạt 100% bài kiểm tra (${correctCount}/${totalQs} câu đúng)`
              : `Kết quả: ${correctCount}/${totalQs} câu (${scorePct}%) — Cần đúng 100% (${totalQs}/${totalQs} câu) để đạt`}
          </h3>
          <p className="text-xs opacity-85">
            Bạn trả lời đúng <strong>{correctCount} / {totalQs}</strong> câu. Xem lại giải thích chi tiết bên dưới để nắm chắc bài nhé!
          </p>
          <div className="flex justify-center gap-2.5 pt-1 flex-wrap">
            <button
              type="button"
              onClick={() => startTest(mode)}
              className="px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold cursor-pointer"
            >
              🔄 Làm lại bài kiểm tra
            </button>
            {correctCount < totalQs && (
              <button
                type="button"
                onClick={() => setSectionFilter(sectionFilter === "wrong" ? "all" : "wrong")}
                className="px-4 py-2 rounded-xl bg-white border border-rose-300 text-rose-700 text-xs font-bold cursor-pointer"
              >
                {sectionFilter === "wrong" ? "Hiện tất cả câu" : `Chỉ xem câu sai (${totalQs - correctCount})`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Section Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSectionFilter("all")}
          className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
            sectionFilter === "all"
              ? "bg-[#C81E45] text-white border-[#C81E45]"
              : "bg-white text-gray-600 border-[#EAECEF] hover:border-[#FBD5DC]"
          }`}
        >
          Tất cả ({totalQs})
        </button>
        {(Object.keys(SECTION_META) as LessonTestQuestion["section"][]).map((sec) => {
          const cnt = sectionCounts[sec] || 0;
          if (cnt === 0) return null;
          return (
            <button
              key={sec}
              type="button"
              onClick={() => setSectionFilter(sec)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
                sectionFilter === sec
                  ? "bg-[#C81E45] text-white border-[#C81E45]"
                  : "bg-white text-gray-600 border-[#EAECEF] hover:border-[#FBD5DC]"
              }`}
            >
              {SECTION_META[sec].label} ({cnt})
            </button>
          );
        })}
        {Object.values(flagged).some(Boolean) && (
          <button
            type="button"
            onClick={() => setSectionFilter("flagged")}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer shrink-0 ${
              sectionFilter === "flagged"
                ? "bg-amber-500 text-white border-amber-500"
                : "bg-amber-50 text-amber-700 border-amber-200"
            }`}
          >
            🚩 Đã đánh dấu ({Object.values(flagged).filter(Boolean).length})
          </button>
        )}
      </div>

      {/* Question Cards */}
      <div className="space-y-4">
        {visibleQuestions.map((q) => {
          const globalIdx = testData.questions.findIndex((item) => item.id === q.id);
          const firstReadingId = testData.questions.find((item) => item.section === "reading")?.id;
          const showPassageBefore =
            q.section === "reading" &&
            testData.passage &&
            (q.id === firstReadingId || visibleQuestions[0]?.id === q.id);

          const selectedOpt = answers[q.id];
          const isAnswered = selectedOpt !== undefined;
          const revealAnswer = submitted || (mode === "practice" && isAnswered);
          const isCorrect = selectedOpt === q.correctIndex;
          const meta = SECTION_META[q.section];

          return (
            <div key={q.id} className="space-y-4">
              {showPassageBefore && testData.passage && (
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-3xl p-5 sm:p-6 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                      📄 Đoạn văn Đọc hiểu
                    </span>
                    <button
                      type="button"
                      onClick={() => playSpeech(testData.passage!)}
                      className="px-3 py-1 rounded-xl bg-white hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold cursor-pointer"
                    >
                      🔊 Nghe đoạn văn
                    </button>
                  </div>
                  <p className="text-sm font-medium text-gray-900 leading-7 whitespace-pre-line font-jp">
                    {testData.passage}
                  </p>
                </div>
              )}

              <div className="bg-white rounded-3xl p-5 sm:p-6 border border-[#EAECEF] shadow-2xs space-y-4">
                <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${meta.color}`}>
                      Câu {globalIdx + 1} • {q.sectionLabel}
                    </span>
                    {revealAnswer && isAnswered && (
                      <span
                        className={`text-xs font-black ${
                          isCorrect ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {isCorrect ? "✓ Đúng" : "✕ Sai"}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => playSpeech(q.prompt)}
                      className="w-7 h-7 rounded-lg bg-gray-50 hover:bg-[#FFF1F3] text-gray-500 hover:text-[#C81E45] flex items-center justify-center text-xs border border-gray-200 cursor-pointer"
                      title="Nghe câu hỏi"
                    >
                      🔊
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFlagged((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                      }
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs border cursor-pointer ${
                        flagged[q.id]
                          ? "bg-amber-50 border-amber-300 text-amber-600"
                          : "bg-gray-50 border-gray-200 text-gray-400 hover:text-amber-600"
                      }`}
                      title="Đánh dấu xem lại"
                    >
                      🚩
                    </button>
                  </div>
                </div>

                <h4 className="text-sm sm:text-[15px] font-extrabold text-gray-900 leading-relaxed whitespace-pre-line">
                  {q.prompt}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = selectedOpt === optIdx;
                    const isThisCorrect = optIdx === q.correctIndex;
                    let cls =
                      "border-[#EAECEF] bg-white hover:border-[#C81E45]/50 hover:bg-[#FFF8FA] text-gray-800";

                    if (revealAnswer) {
                      if (isThisCorrect) {
                        cls = "border-emerald-500 bg-emerald-50 text-emerald-900 font-bold";
                      } else if (isSelected && !isThisCorrect) {
                        cls = "border-rose-400 bg-rose-50 text-rose-800 line-through";
                      } else {
                        cls = "border-gray-100 bg-gray-50/50 text-gray-400";
                      }
                    } else if (isSelected) {
                      cls = "border-[#C81E45] bg-[#FFF1F3] text-[#C81E45] font-bold";
                    }

                    const letter = String.fromCharCode(65 + optIdx);
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={submitted || (mode === "practice" && isAnswered)}
                        onClick={() =>
                          setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))
                        }
                        className={`text-left px-4 py-3 rounded-2xl border text-xs sm:text-sm transition-all flex items-center gap-3 cursor-pointer disabled:cursor-default ${cls}`}
                      >
                        <span className="w-6 h-6 rounded-lg bg-black/5 flex items-center justify-center text-xs font-black shrink-0">
                          {letter}
                        </span>
                        <span className="flex-1 leading-snug">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {revealAnswer && q.explanation && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 leading-relaxed">
                    <span className="font-bold text-slate-900">💡 Giải thích: </span>
                    {q.explanation}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Submit Button */}
      {!submitted && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={handleSubmit}
            className="px-7 py-3 rounded-2xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-extrabold shadow-md transition-all cursor-pointer"
          >
            Nộp bài & Xem kết quả ({answeredCount}/{totalQs})
          </button>
        </div>
      )}
    </div>
  );
}

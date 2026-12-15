"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { getCurriculumRepository, getKanjiRepository } from "@/lib/repositories";
import { DetailedLesson } from "@/lib/repositories/types";
import { useProgress } from "@/hooks/useProgress";
import LessonVocabSection from "@/components/curriculum/LessonVocabSection";
import LessonGrammarSection from "@/components/curriculum/LessonGrammarSection";
import LessonKanjiSection from "@/components/curriculum/LessonKanjiSection";
import LessonExerciseSection from "@/components/curriculum/LessonExerciseSection";
import LessonTestSection from "@/components/curriculum/LessonTestSection";

import { useGrammarProgress } from "@/hooks/useGrammarProgress";
import { useKanjiProgress } from "@/hooks/useKanjiProgress";
import { useExerciseProgress } from "@/hooks/useExerciseProgress";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import MaziiQuickLookupModal from "@/components/MaziiQuickLookupModal";
import SelectionLookupTooltip from "@/components/SelectionLookupTooltip";
import AuthGuard from "@/components/AuthGuard";
import { autoSync, checkAuthStatus } from "@/lib/syncService";
import { computeLessonProgress } from "@/lib/curriculumProgress";

interface Props {
  params: Promise<{ id: string }>;
}

export default function CurriculumLessonDetailPage({ params }: Props) {
  const { id } = use(params);
  const { activeLanguage } = useLanguageSetting();
  const langCode = activeLanguage.code;
  const [lesson, setLesson] = useState<DetailedLesson | null>(null);
  const [backTarget, setBackTarget] = useState<{ level?: string; bookId?: string }>({});
  const [loading, setLoading] = useState(true);

  // Main Tabs & AI Sub-tabs
  const [activeTab, setActiveTab] = useState<"vocab" | "grammar" | "kanji" | "reading" | "exercise" | "test" | "ai_practice">("vocab");
  const [aiSubTab, setAiSubTab] = useState<"shadowing" | "translation" | "reading">("shadowing");

  const { progress: vocabProgress, getVocabProgress, toggleLearned, toggleFavorite, updateProgress } = useProgress();
  const { progress: grammarProgress, getGrammarProgress, toggleLearned: toggleGrammarLearned, toggleFavorite: toggleGrammarFavorite, updateProgress: updateGrammarProgress } = useGrammarProgress();
  const { progress: kanjiProgress, getKanjiProgress, toggleLearned: toggleKanjiLearned, toggleFavorite: toggleKanjiFavorite, updateProgress: updateKanjiProgress } = useKanjiProgress();
  const {
    progress: exerciseProgress,
    markExercisePassed,
    recordExerciseResult,
    recordReadingResult,
    markTestPassed,
    recordTestResult,
  } = useExerciseProgress();

  // AI-generated activities states
  const [activities, setActivities] = useState<{
    shadowing?: any[];
    translation?: any[];
    reading?: any[];
  } | null>(null);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [activitiesError, setActivitiesError] = useState<string | null>(null);

  const [maziiLookupState, setMaziiLookupState] = useState<{
    isOpen: boolean;
    queryWord: string;
    initialFurigana?: string;
    initialMeaning?: string;
  }>({
    isOpen: false,
    queryWord: "",
  });

  // Interaction states for activities
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [recognizingIndex, setRecognizingIndex] = useState<number | null>(null);
  const [recognitionTranscript, setRecognitionTranscript] = useState<string>("");
  const [translationInputs, setTranslationInputs] = useState<Record<string, string>>({});
  const [showAnswers, setShowAnswers] = useState<Record<string, boolean>>({});
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});

  // Counts & Progress calculations (shared single source of truth with Curriculum List)
  const lessonProgress = computeLessonProgress(
    lesson,
    vocabProgress,
    grammarProgress,
    kanjiProgress,
    exerciseProgress
  );
  const {
    vocabCount,
    grammarCount,
    kanjiCount,
    learnedVocabCount,
    learnedGrammarCount,
    learnedKanjiCount,
    hasExerciseSection,
    isExercisePassed,
    exerciseQuestionCount: exerciseTotalQuestions,
    exerciseCorrectCount: exerciseDisplayCorrect,
    hasReadingSection,
    isReadingPassed,
    readingQuestionCount: readingTotalQuestions,
    readingCorrectCount: readingDisplayCorrect,
    hasTestSection,
    isTestPassed,
    testQuestionCount: testTotalQuestions,
    testCorrectCount: testDisplayCorrect,
    totalItems,
    totalLearned,
    percentage: overallPercentage,
    status: lessonStatus,
    isAllComplete,
  } = lessonProgress;

  // Auto-update Lesson Completion in Curriculum History
  useEffect(() => {
    if (typeof window !== "undefined" && lesson && checkAuthStatus()) {
      const stored = localStorage.getItem("flashcash-curriculum-history");
      let list = stored ? JSON.parse(stored) : [];
      const exists = list.some((item: any) => item.lessonId === lesson.id);

      if (isAllComplete && !exists) {
        list.push({
          lessonId: lesson.id,
          lessonName: lesson.name,
          curriculumName: lesson.curriculum || "Giáo trình",
          completedAt: new Date().toISOString()
        });
        localStorage.setItem("flashcash-curriculum-history", JSON.stringify(list));
        window.dispatchEvent(new CustomEvent("curriculum-history-updated"));
        autoSync("flashcash-curriculum-history");
      } else if (!isAllComplete && exists) {
        list = list.filter((item: any) => item.lessonId !== lesson.id);
        localStorage.setItem("flashcash-curriculum-history", JSON.stringify(list));
        window.dispatchEvent(new CustomEvent("curriculum-history-updated"));
        autoSync("flashcash-curriculum-history");
      }
    }
  }, [isAllComplete, lesson]);

  const handlePassExercise = () => {
    if (!lesson) return;
    markExercisePassed(lesson.id);
  };

  useEffect(() => {
    async function loadLesson() {
      setLoading(true);
      const repo = getCurriculumRepository();
      const [data, allGroups] = await Promise.all([
        repo.getLessonById(id),
        repo.getAllCurriculums().catch(() => []),
      ]);

      // Resolve exact parent level & book so "← Giáo trình" returns to the right curriculum book
      let resolvedLevel: string | undefined = data?.level;
      let resolvedBookId: string | undefined;
      for (const group of allGroups) {
        for (const book of group.books || []) {
          if (book.lessons?.some((l) => l.id === id)) {
            resolvedLevel = group.level || data?.level;
            resolvedBookId = book.id;
            break;
          }
        }
        if (resolvedBookId) break;
      }
      setBackTarget({ level: resolvedLevel, bookId: resolvedBookId });

      // Enrich kanjiItems with svgStrokes from KanjiRepository when missing
      if (data && data.kanjiItems && data.kanjiItems.length > 0) {
        const kanjiRepo = getKanjiRepository();
        const enrichedKanjiItems = await Promise.all(
          data.kanjiItems.map(async (item) => {
            if (item.svgStrokes && item.svgStrokes.length > 0) return item;
            const fullKanji = await kanjiRepo.getKanjiByChar(item.kanji);
            if (fullKanji && fullKanji.svgStrokes) {
              return {
                ...item,
                svgStrokes: fullKanji.svgStrokes
              };
            }
            return item;
          })
        );
        data.kanjiItems = enrichedKanjiItems;
      }

      if (data) {
        const hasV = (data.vocabulary?.length || 0) > 0;
        const hasG = (data.grammarPoints?.length || 0) > 0;
        const hasK = (data.kanjiItems?.length || 0) > 0;
        const hasR = (data.exercises || []).some((ex) => ex.type === "reading");
        const hasE = (data.exercises || []).some((ex) => ex.type !== "reading");
        if (hasV) setActiveTab("vocab");
        else if (hasG) setActiveTab("grammar");
        else if (hasK) setActiveTab("kanji");
        else if (hasE) setActiveTab("exercise");
        else if (hasR) setActiveTab("reading");
      }

      setLesson(data);
      setLoading(false);
    }
    loadLesson();
  }, [id]);

  // Load AI activities when switching to AI practice tab
  useEffect(() => {
    if (activeTab !== "ai_practice") return;
    if (activities || !lesson) return;

    const cacheKey = `activities-lesson-${lesson.id}`;
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      try {
        setActivities(JSON.parse(cached));
        return;
      } catch (e) {
        console.error("Failed to parse cached activities", e);
      }
    }

    async function fetchActivities() {
      setLoadingActivities(true);
      setActivitiesError(null);
      try {
        const res = await fetch("/api/curriculum/activities", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Silent-Loading": "1"
          },
          body: JSON.stringify({
            level: lesson?.level || "N5",
            lessonName: lesson?.name,
            vocabulary: lesson?.vocabulary,
            grammarPoints: lesson?.grammarPoints
          })
        });

        if (!res.ok) {
          throw new Error("Không thể kết nối đến máy chủ AI");
        }

        const resData = await res.json();
        if (resData.success && resData.data) {
          setActivities(resData.data);
          localStorage.setItem(cacheKey, JSON.stringify(resData.data));
        } else {
          throw new Error(resData.error || "Không thể tạo bài tập AI");
        }
      } catch (err: any) {
        console.error("Error fetching AI activities:", err);
        setActivitiesError(err.message || "Đã xảy ra lỗi khi tải bài tập AI");
      } finally {
        setLoadingActivities(false);
      }
    }

    fetchActivities();
  }, [activeTab, lesson, activities]);

  // Web Speech API TTS
  const playSentence = (text: string) => {
    if (typeof window === "undefined") return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = langCode === "de" ? "de-DE" : langCode === "en" ? "en-US" : "ja-JP";
    utterance.rate = playbackRate;
    window.speechSynthesis.speak(utterance);
  };

  // Web Speech API Voice Recognition
  const handleShadowingSpeech = (targetText: string, index: number) => {
    if (typeof window === "undefined") return;
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Trình duyệt của bạn không hỗ trợ nhận diện giọng nói (Khuyên dùng Chrome/Edge).");
      return;
    }

    if (recognizingIndex === index) {
      setRecognizingIndex(null);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = langCode === "de" ? "de-DE" : langCode === "en" ? "en-US" : "ja-JP";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setRecognizingIndex(index);
    setRecognitionTranscript("Đang lắng nghe...");

    recognition.onresult = (event: any) => {
      const resultText = event.results[0][0].transcript;
      setRecognitionTranscript(resultText);
    };

    recognition.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      setRecognitionTranscript("Không nhận diện được. Vui lòng nói to rõ hơn!");
      setRecognizingIndex(null);
    };

    recognition.onend = () => {
      setRecognizingIndex(null);
    };

    recognition.start();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-[#6B7280] text-sm font-medium">
        Đang tải bài học...
      </div>
    );
  }

  if (!lesson) {
    return (
      <div className="p-8 text-center max-w-lg mx-auto">
        <h2 className="text-lg font-bold text-[#111827] mb-2">Không tìm thấy bài học</h2>
        <p className="text-[#6B7280] text-xs mb-4">Bài học bạn yêu cầu không tồn tại hoặc đã bị xóa.</p>
        <Link href="/curriculum" className="text-[#C81E45] font-semibold hover:underline text-xs">
          ← Quay lại danh sách giáo trình
        </Link>
      </div>
    );
  }

  // Extract compact lesson tag like "Bài 01" from lesson.name if present
  const lessonNumMatch = lesson.name.match(/(?:Bài|Lesson|Tuần|Week|Kapitel)\s*(\d+)/i);
  const lessonBadgeText = lessonNumMatch
    ? `${lesson.level ? `${lesson.level} · ` : ""}Bài ${String(lessonNumMatch[1]).padStart(2, "0")}`
    : lesson.level || lesson.curriculum || "Bài học";

  const statusPill =
    lessonStatus === "completed"
      ? {
          label: "Hoàn thành",
          cls: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
        }
      : lessonStatus === "in_progress"
      ? {
          label: `Đang học (${overallPercentage}%)`,
          cls: "bg-amber-50 text-amber-700 border-amber-200/80",
        }
      : {
          label: "Chưa học",
          cls: "bg-white text-[#6B7280] border-[#EAECEF]",
        };

  return (
    <AuthGuard featureName="Bài Học Giáo Trình Chi Tiết" description="Đăng nhập để theo dõi bài học, làm bài tập tổng hợp và mở rộng thực hành AI.">
      <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 min-h-screen pb-24 space-y-5">
        {/* Top Hero Card (Clean Soft Blush Editorial Style) */}
        <div className="rounded-2xl bg-gradient-to-r from-[#FFF7F9] via-[#FFF4F6] to-[#FFF8FA] border border-[#FBD5DC]/80 px-5 py-5 sm:px-6 sm:py-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[11px] font-bold">
                  {lessonBadgeText}
                </span>
                <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${statusPill.cls}`}>
                  {statusPill.label}
                </span>
              </div>

              <h1 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight mt-2.5 leading-snug">
                {lesson.name}
              </h1>

              {lesson.description && (
                <p className="text-xs sm:text-[13px] text-[#6B7280] mt-1 font-jp leading-relaxed">
                  {lesson.description}
                </p>
              )}

              {/* Slim Lesson Progress Bar */}
              <div className="mt-4 max-w-sm">
                <div className="flex items-center justify-between text-[11px] mb-1.5 gap-2">
                  <span className="font-medium text-[#6B7280]">
                    Tiến độ bài học · Hoàn thành <strong className="text-[#111827] tabular-nums">{totalLearned}/{totalItems}</strong>
                  </span>
                  <span className="font-bold text-[#C81E45] tabular-nums">{overallPercentage}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/90 border border-[#FBD5DC]/50 overflow-hidden">
                  <div
                    className="h-full bg-[#C81E45] rounded-full transition-all duration-500"
                    style={{ width: `${overallPercentage}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Subtle Right Navigation Actions */}
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href={
                  backTarget.level && backTarget.bookId
                    ? `/curriculum?level=${encodeURIComponent(backTarget.level)}&book=${encodeURIComponent(backTarget.bookId)}`
                    : backTarget.level || lesson.level
                    ? `/curriculum?level=${encodeURIComponent(backTarget.level || lesson.level || "N5")}`
                    : "/curriculum"
                }
                className="px-3 py-1.5 rounded-xl bg-white/90 hover:bg-white text-[#4B5563] hover:text-[#111827] border border-[#EAECEF] text-xs font-semibold transition-colors"
              >
                ← Giáo trình
              </Link>
              {vocabCount > 0 && (
                <Link
                  href={`/flashcard/lesson/${lesson.id}`}
                  className="px-3.5 py-1.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-semibold transition-colors"
                >
                  Ôn Flashcard
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Clean Minimalist Underline Tab Bar */}
        <div className="flex items-center gap-6 border-b border-[#EAECEF] px-1 overflow-x-auto no-scrollbar">
          {vocabCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab("vocab")}
              className={`pb-2.5 text-xs sm:text-[13px] transition-colors border-b-2 -mb-[1px] whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "vocab"
                  ? "border-[#C81E45] text-[#C81E45] font-bold"
                  : "border-transparent text-[#6B7280] hover:text-[#111827] font-semibold"
              }`}
            >
              <span>Từ vựng</span>
              <span className="text-[11px] tabular-nums opacity-75">({learnedVocabCount}/{vocabCount})</span>
            </button>
          )}

          {grammarCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab("grammar")}
              className={`pb-2.5 text-xs sm:text-[13px] transition-colors border-b-2 -mb-[1px] whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "grammar"
                  ? "border-[#C81E45] text-[#C81E45] font-bold"
                  : "border-transparent text-[#6B7280] hover:text-[#111827] font-semibold"
              }`}
            >
              <span>Ngữ pháp</span>
              <span className="text-[11px] tabular-nums opacity-75">({learnedGrammarCount}/{grammarCount})</span>
            </button>
          )}

          {kanjiCount > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab("kanji")}
              className={`pb-2.5 text-xs sm:text-[13px] transition-colors border-b-2 -mb-[1px] whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "kanji"
                  ? "border-[#C81E45] text-[#C81E45] font-bold"
                  : "border-transparent text-[#6B7280] hover:text-[#111827] font-semibold"
              }`}
            >
              <span>Kanji</span>
              <span className="text-[11px] tabular-nums opacity-75">({learnedKanjiCount}/{kanjiCount})</span>
            </button>
          )}

          {hasReadingSection && (
            <button
              type="button"
              onClick={() => setActiveTab("reading")}
              className={`pb-2.5 text-xs sm:text-[13px] transition-colors border-b-2 -mb-[1px] whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "reading"
                  ? "border-[#C81E45] text-[#C81E45] font-bold"
                  : "border-transparent text-[#6B7280] hover:text-[#111827] font-semibold"
              }`}
            >
              <span>Đọc hiểu</span>
              <span className="text-[11px] tabular-nums opacity-75">
                ({readingDisplayCorrect}/{readingTotalQuestions})
              </span>
              {isReadingPassed && (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                  Đạt
                </span>
              )}
            </button>
          )}

          {hasExerciseSection && (
            <button
              type="button"
              onClick={() => setActiveTab("exercise")}
              className={`pb-2.5 text-xs sm:text-[13px] transition-colors border-b-2 -mb-[1px] whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "exercise"
                  ? "border-[#C81E45] text-[#C81E45] font-bold"
                  : "border-transparent text-[#6B7280] hover:text-[#111827] font-semibold"
              }`}
            >
              <span>Bài tập nhanh</span>
              <span className="text-[11px] tabular-nums opacity-75">
                ({exerciseDisplayCorrect}/{exerciseTotalQuestions})
              </span>
              {isExercisePassed && (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                  Đạt
                </span>
              )}
            </button>
          )}

          {hasTestSection && (
            <button
              type="button"
              onClick={() => setActiveTab("test")}
              className={`pb-2.5 text-xs sm:text-[13px] transition-colors border-b-2 -mb-[1px] whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "test"
                  ? "border-[#C81E45] text-[#C81E45] font-bold"
                  : "border-transparent text-[#6B7280] hover:text-[#111827] font-semibold"
              }`}
            >
              <span>Kiểm tra</span>
              <span className="text-[11px] tabular-nums opacity-75">
                ({testDisplayCorrect}/{testTotalQuestions})
              </span>
              {isTestPassed && (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                  Đạt
                </span>
              )}
            </button>
          )}

          {hasReadingSection && (
            <button
              type="button"
              onClick={() => setActiveTab("reading")}
              className={`pb-2.5 text-xs sm:text-[13px] transition-colors border-b-2 -mb-[1px] whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === "reading"
                  ? "border-[#C81E45] text-[#C81E45] font-bold"
                  : "border-transparent text-[#6B7280] hover:text-[#111827] font-semibold"
              }`}
            >
              <span>Đọc hiểu</span>
              <span className="text-[11px] tabular-nums opacity-75">
                ({readingDisplayCorrect}/{readingTotalQuestions})
              </span>
              {isReadingPassed && (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                  Đạt
                </span>
              )}
            </button>
          )}

          {hasExerciseSection && (
            <button
              type="button"
              onClick={() => setActiveTab("ai_practice")}
              className={`pb-2.5 text-xs sm:text-[13px] transition-colors border-b-2 -mb-[1px] whitespace-nowrap cursor-pointer ${
                activeTab === "ai_practice"
                  ? "border-[#C81E45] text-[#C81E45] font-bold"
                  : "border-transparent text-[#6B7280] hover:text-[#111827] font-semibold"
              }`}
            >
              Luyện tập AI
            </button>
          )}
        </div>

        {/* Tab Content */}
        {activeTab === "vocab" && (
          <LessonVocabSection
            vocabulary={lesson.vocabulary || []}
            getVocabProgress={getVocabProgress}
            toggleLearned={toggleLearned}
            toggleFavorite={toggleFavorite}
            updateProgress={updateProgress}
            langCode={langCode}
          />
        )}

        {activeTab === "grammar" && (
          <LessonGrammarSection
            grammarPoints={lesson.grammarPoints || []}
            getGrammarProgress={getGrammarProgress}
            toggleGrammarLearned={toggleGrammarLearned}
            toggleGrammarFavorite={toggleGrammarFavorite}
            updateGrammarProgress={updateGrammarProgress}
            langCode={langCode}
          />
        )}

        {activeTab === "kanji" && (
          <LessonKanjiSection
            kanjiItems={lesson.kanjiItems || []}
            getKanjiProgress={getKanjiProgress}
            toggleKanjiLearned={toggleKanjiLearned}
            toggleKanjiFavorite={toggleKanjiFavorite}
            updateKanjiProgress={updateKanjiProgress}
          />
        )}

        {/* Reading Comprehension (Dokkai) Tab */}
        {activeTab === "reading" && (
          <LessonExerciseSection
            key={`${lesson.id}-reading`}
            lesson={lesson}
            exerciseFilter="reading"
            isPassed={isReadingPassed}
            onPass={() => recordReadingResult(lesson.id, readingTotalQuestions, readingTotalQuestions)}
            onResult={(correct, total) => recordReadingResult(lesson.id, correct, total)}
            langCode={langCode}
          />
        )}

        {/* Required Exercise Tab */}
        {activeTab === "exercise" && (
          <LessonExerciseSection
            key={`${lesson.id}-exercise`}
            lesson={lesson}
            exerciseFilter="non-reading"
            isPassed={isExercisePassed}
            onPass={handlePassExercise}
            onResult={(correct, total, passed) => recordExerciseResult(lesson.id, correct, total, passed)}
            langCode={langCode}
          />
        )}

        {/* Lesson Test Tab */}
        {activeTab === "test" && (
          <LessonTestSection
            lesson={lesson}
            langCode={langCode}
            onPassTest={(scorePct) => markTestPassed(lesson.id, scorePct)}
            onResult={(correct, total) => recordTestResult(lesson.id, correct, total)}
          />
        )}

        {/* Grouped AI Practice Tab (Shadowing, Luyện dịch, Đọc hiểu) */}
        {activeTab === "ai_practice" && (
          <div className="space-y-6">
            {/* AI Practice Sub-pills Nav */}
            <div className="flex items-center gap-2 bg-gray-100/80 p-1.5 rounded-2xl w-fit">
              <button
                onClick={() => setAiSubTab("shadowing")}
                className={`px-4 py-2 rounded-xl font-extrabold text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
                  aiSubTab === "shadowing"
                    ? "bg-white text-[#C81E45] shadow-2xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <span>🗣️ Shadowing</span>
              </button>

              <button
                onClick={() => setAiSubTab("translation")}
                className={`px-4 py-2 rounded-xl font-extrabold text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
                  aiSubTab === "translation"
                    ? "bg-white text-[#C81E45] shadow-2xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <span>✍️ Luyện dịch</span>
              </button>

              <button
                onClick={() => setAiSubTab("reading")}
                className={`px-4 py-2 rounded-xl font-extrabold text-xs transition-all cursor-pointer flex items-center gap-1.5 ${
                  aiSubTab === "reading"
                    ? "bg-white text-[#C81E45] shadow-2xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                <span>📖 Đọc hiểu</span>
              </button>
            </div>

            {/* Sub-tab 1: Shadowing */}
            {aiSubTab === "shadowing" && (
              <div className="space-y-4">
                {loadingActivities ? (
                  <div className="text-center py-20 text-[#C81E45] animate-pulse font-medium">
                    🤖 AI đang biên soạn các mẫu câu Shadowing cho bài học...
                  </div>
                ) : activitiesError ? (
                  <div className="bg-red-50 text-red-700 p-6 rounded-2xl text-center border border-red-100">
                    <p className="font-bold">Không thể tải bài tập AI</p>
                    <p className="text-xs mt-1">{activitiesError}</p>
                  </div>
                ) : !activities?.shadowing || activities.shadowing.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">Không có câu mẫu Shadowing nào.</div>
                ) : (
                  <div>
                    {/* Playback Controls */}
                    <div className="bg-[#FFF1F3]/50 rounded-2xl p-4 mb-4 flex items-center justify-between border border-[#FBD5DC] text-xs">
                      <span className="font-bold text-[#881337]">Tốc độ phát âm:</span>
                      <div className="flex gap-2">
                        {([0.6, 0.8, 1.0, 1.2] as const).map((rate) => (
                          <button
                            key={rate}
                            onClick={() => setPlaybackRate(rate)}
                            className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                              playbackRate === rate
                                ? "bg-[#C81E45] text-white shadow-xs"
                                : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-50"
                            }`}
                          >
                            {rate === 1.0 ? "Chuẩn" : `${rate}x`}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Sentences List */}
                    <div className="space-y-4">
                      {activities.shadowing.map((item, idx) => (
                        <div key={item.id || idx} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs">
                          <div className="flex items-start justify-between gap-4">
                            <div className="space-y-2 flex-1">
                              <div className="text-lg font-extrabold text-gray-900 leading-relaxed">
                                {item.japanese}
                              </div>
                              {langCode === "ja" && item.hiragana && (
                                <div className="text-xs text-gray-500 font-mono">
                                  {item.hiragana}
                                </div>
                              )}
                              {langCode === "ja" && item.romaji && (
                                <div className="text-[11px] text-gray-400 font-mono">
                                  {item.romaji}
                                </div>
                              )}
                              <div className="text-xs font-semibold text-gray-700 bg-gray-50 p-2 rounded-xl border border-gray-100">
                                💡 Nghĩa: {item.meaning}
                              </div>
                            </div>

                            {/* Play & Record Actions */}
                            <div className="flex flex-col gap-2 shrink-0">
                              <button
                                onClick={() => playSentence(item.japanese)}
                                className="w-10 h-10 rounded-full bg-[#FFF1F3] hover:bg-[#FFE4E8] flex items-center justify-center text-lg text-[#C81E45] transition-colors cursor-pointer"
                                title="Nghe phát âm"
                              >
                                🔊
                              </button>
                              <button
                                onClick={() => handleShadowingSpeech(item.japanese, idx)}
                                className={`w-10 h-10 rounded-full flex items-center justify-center text-lg transition-colors cursor-pointer ${
                                  recognizingIndex === idx
                                    ? "bg-red-500 text-white animate-pulse"
                                    : "bg-emerald-50 hover:bg-emerald-100 text-emerald-600"
                                }`}
                                title="Luyện đọc theo câu mẫu"
                              >
                                🎙️
                              </button>
                            </div>
                          </div>

                          {/* Microphone output */}
                          {recognizingIndex === idx && (
                            <div className="mt-3 pt-3 border-t border-gray-100 text-xs bg-red-50/50 rounded-xl p-3 text-red-900 flex items-center justify-between">
                              <div>
                                <span className="font-bold">Đang thu âm:</span> {recognitionTranscript}
                              </div>
                              <button
                                onClick={() => setRecognizingIndex(null)}
                                className="text-[10px] bg-red-200 text-red-800 px-2 py-0.5 rounded-lg"
                              >
                                Dừng
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Sub-tab 2: Luyện dịch */}
            {aiSubTab === "translation" && (
              <div className="space-y-4">
                {loadingActivities ? (
                  <div className="text-center py-20 text-[#C81E45] animate-pulse font-medium">
                    🤖 AI đang chuẩn bị câu bài tập Luyện dịch cho bài học này...
                  </div>
                ) : activitiesError ? (
                  <div className="bg-red-50 text-red-700 p-6 rounded-2xl text-center border border-red-100">
                    <p className="font-bold">Không thể tải bài tập AI</p>
                    <p className="text-xs mt-1">{activitiesError}</p>
                  </div>
                ) : !activities?.translation || activities.translation.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">Không có bài tập luyện dịch nào.</div>
                ) : (
                  <div className="space-y-4">
                    {activities.translation.map((item, idx) => {
                      const isShown = showAnswers[item.id || idx];
                      return (
                        <div key={item.id || idx} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="px-2 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-bold rounded-md">
                              Câu {idx + 1}
                            </span>
                            <button
                              onClick={() => playSentence(item.japanese)}
                              className="text-xs text-[#C81E45] hover:text-[#881337] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              🔊 Nghe phát âm
                            </button>
                          </div>

                          <div className="text-base font-extrabold text-gray-900 leading-relaxed bg-gray-50/50 p-4 rounded-xl border border-gray-100">
                            {item.japanese}
                          </div>

                          <div className="space-y-2">
                            <label className="text-[10px] text-gray-400 font-bold uppercase tracking-wider block">Bản dịch của bạn:</label>
                            <textarea
                              rows={2}
                              value={translationInputs[item.id || idx] || ""}
                              onChange={(e) =>
                                setTranslationInputs((prev) => ({ ...prev, [item.id || idx]: e.target.value }))
                              }
                              placeholder="Nhập nghĩa tiếng Việt cho câu này..."
                              className="w-full rounded-xl border border-gray-200 p-3 text-xs focus:outline-none focus:border-[#C81E45] shadow-3xs"
                            />
                          </div>

                          {item.hint && (
                            <p className="text-[11px] text-[#C81E45] bg-[#FFF1F3]/40 p-2.5 rounded-lg border border-[#FBD5DC]">
                              ℹ️ Gợi ý: {item.hint}
                            </p>
                          )}

                          <div className="pt-2 flex justify-between items-center">
                            <button
                              onClick={() =>
                                setShowAnswers((prev) => ({ ...prev, [item.id || idx]: !prev[item.id || idx] }))
                              }
                              className="px-4 py-2 bg-[#C81E45] text-white rounded-xl text-xs font-bold hover:bg-[#A61738] shadow-2xs transition-colors cursor-pointer"
                            >
                              {isShown ? "Ẩn đáp án" : "Xem đáp án chuẩn"}
                            </button>
                          </div>

                          {isShown && (
                            <div className="mt-3 p-4 bg-emerald-50/50 rounded-xl border border-emerald-100 space-y-2 text-xs">
                              <div>
                                <span className="font-bold text-emerald-800">Đáp án chuẩn:</span>{" "}
                                <span className="text-gray-900 font-medium">{item.meaning}</span>
                              </div>
                              {langCode === "ja" && item.hiragana && (
                                <div className="text-gray-500 text-[10px] font-mono">
                                  Phát âm: {item.hiragana}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Sub-tab 3: Đọc hiểu */}
            {aiSubTab === "reading" && (
              <div className="space-y-4">
                {loadingActivities ? (
                  <div className="text-center py-20 text-[#C81E45] animate-pulse font-medium">
                    🤖 AI đang soạn thảo 2 đoạn văn đọc hiểu & câu hỏi tương tác...
                  </div>
                ) : activitiesError ? (
                  <div className="bg-red-50 text-red-700 p-6 rounded-2xl text-center border border-red-100">
                    <p className="font-bold">Không thể tải bài tập AI</p>
                    <p className="text-xs mt-1">{activitiesError}</p>
                  </div>
                ) : !activities?.reading || activities.reading.length === 0 ? (
                  <div className="text-center py-12 text-gray-400">Không có bài tập đọc hiểu nào.</div>
                ) : (
                  <div className="space-y-6">
                    {activities.reading.map((item, idx) => {
                      const selectedOptId = selectedOptions[item.id || idx];
                      const isAnswered = !!selectedOptId;

                      return (
                        <div key={item.id || idx} className="bg-white rounded-2xl p-5 border border-gray-100 shadow-xs space-y-4">
                          <span className="px-2 py-0.5 bg-[#FFE4E8] text-[#881337] text-[10px] font-bold rounded-md">
                            Đọc hiểu Bài {idx + 1}
                          </span>

                          {/* Reading passage box */}
                          <div className="bg-[#FFF1F3]/40 p-5 rounded-2xl border border-[#FBD5DC] leading-relaxed text-sm font-semibold text-gray-800 space-y-2">
                            <div className="flex justify-between items-center flex-wrap gap-2 mb-1">
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] text-[#C81E45] uppercase tracking-widest font-bold">Đoạn văn (Passage):</span>
                                <span className="text-[10px] text-[#C81E45] bg-[#FFE4E8]/80 px-2 py-0.5 rounded-full font-bold">
                                  💡 Chọn từ bất kỳ để tra Mazii
                                </span>
                              </div>
                              <button
                                onClick={() => playSentence(item.passage)}
                                className="text-xs text-[#C81E45] hover:text-[#881337] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                🔊 Đọc to
                              </button>
                            </div>
                            <p className="whitespace-pre-line text-gray-900 leading-loose select-text hover:text-[#881337] transition-colors">
                              {item.passage}
                            </p>
                          </div>

                          {/* Question */}
                          <div className="text-xs font-extrabold text-gray-900">
                            ❓ Câu hỏi: {item.question}
                          </div>

                          {/* Options list */}
                          <div className="grid grid-cols-1 gap-2.5">
                            {item.options.map((opt: any) => {
                              const isThisSelected = selectedOptId === opt.id;
                              let btnStyle = "border-gray-200 bg-white hover:bg-gray-50 text-gray-700 cursor-pointer";

                              if (isAnswered) {
                                if (opt.isCorrect) {
                                  btnStyle = "border-emerald-500 bg-emerald-50 text-emerald-800 font-bold ring-2 ring-emerald-300";
                                } else if (isThisSelected) {
                                  btnStyle = "border-red-500 bg-red-50 text-red-800 font-bold ring-2 ring-red-300";
                                } else {
                                  btnStyle = "border-gray-100 bg-gray-50/50 text-gray-400 opacity-60";
                                }
                              }

                              return (
                                <button
                                  key={opt.id}
                                  disabled={isAnswered}
                                  onClick={() => setSelectedOptions((prev) => ({ ...prev, [item.id || idx]: opt.id }))}
                                  className={`w-full p-3.5 rounded-xl border text-left text-xs transition-all flex items-center justify-between ${btnStyle}`}
                                >
                                  <span>{opt.text}</span>
                                  {isAnswered && opt.isCorrect && <span className="text-emerald-600 font-extrabold text-sm">✓</span>}
                                  {isAnswered && isThisSelected && !opt.isCorrect && <span className="text-red-600 font-extrabold text-sm">✕</span>}
                                </button>
                              );
                            })}
                          </div>

                          {/* Answer Explanation */}
                          {isAnswered && (
                            <div className="mt-3 p-4 bg-gray-50 rounded-xl border border-gray-100 text-xs leading-relaxed space-y-1">
                              <div className="font-extrabold text-[#C81E45]">💡 Giải thích đáp án:</div>
                              <p className="text-gray-700">{item.explanation}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Floating Selection Tooltip for Mazii Lookup */}
        <SelectionLookupTooltip
          disabled={maziiLookupState.isOpen}
          onLookup={(word) => {
            setMaziiLookupState({
              isOpen: true,
              queryWord: word,
            });
          }}
        />

        {/* Mazii Quick Lookup Modal */}
        <MaziiQuickLookupModal
          isOpen={maziiLookupState.isOpen}
          queryWord={maziiLookupState.queryWord}
          initialFurigana={maziiLookupState.initialFurigana}
          initialMeaning={maziiLookupState.initialMeaning}
          onClose={() => setMaziiLookupState((prev) => ({ ...prev, isOpen: false }))}
        />
      </div>
    </AuthGuard>
  );
}

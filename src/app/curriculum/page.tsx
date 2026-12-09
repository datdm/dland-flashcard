"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { getCurriculumRepository } from "@/lib/repositories";
import { CurriculumLevelGroup, DetailedLesson, JLPTLevel } from "@/lib/repositories/types";
import { useProgress } from "@/hooks/useProgress";
import { useGrammarProgress } from "@/hooks/useGrammarProgress";
import { useKanjiProgress } from "@/hooks/useKanjiProgress";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import IeltsRoadmapDashboard from "@/components/IeltsRoadmapDashboard";
import { SearchIcon } from "@/components/NavIcons";

type LessonStatusFilter = "all" | "in_progress" | "completed" | "not_started";

interface LevelMetaInfo {
  title: string;
  subtitle: string;
  description: string;
}

const JLPT_LEVEL_ORDER: JLPTLevel[] = ["N5", "N4", "N3", "N2"];

const JLPT_LEVEL_META: Record<JLPTLevel, LevelMetaInfo> = {
  N5: {
    title: "Sơ cấp nền tảng",
    subtitle: "Minna no Nihongo I (Bài 1–25)",
    description:
      "Xây dựng nền tảng vững chắc: bảng chữ cái, từ vựng thiết yếu, chữ Kanji cơ bản và các mẫu câu giao tiếp hàng ngày.",
  },
  N4: {
    title: "Sơ trung cấp",
    subtitle: "Minna no Nihongo II (Bài 26–50)",
    description:
      "Mở rộng vốn từ và cấu trúc câu giao tiếp tự nhiên: thể khả năng, thể điều kiện, bị động, sai khiến và kính ngữ căn bản.",
  },
  N3: {
    title: "Trung cấp thực chiến",
    subtitle: "Soumatome & Mimikara Oboeru N3",
    description:
      "Chinh phục năng lực đọc hiểu, nghe hiểu và ngữ pháp trung cấp thực tế dùng trong học tập, công việc và đời sống tại Nhật.",
  },
  N2: {
    title: "Trung cao cấp",
    subtitle: "Shinkanzen Master N2",
    description:
      "Làm chủ ngữ pháp học thuật, kính ngữ công sở, đọc hiểu báo chí và từ vựng chuyên sâu để sẵn sàng cho môi trường làm việc chuyên nghiệp.",
  },
  N1: {
    title: "Cao cấp toàn diện",
    subtitle: "Shinkanzen Master N1",
    description: "Hệ thống kiến thức chuyên sâu trình độ JLPT N1.",
  },
};

function getChapterRangeTitle(items: ComputedLesson[]): string {
  if (items.length === 0) return "";
  const firstNum = items[0].index + 1;
  const lastNum = items[items.length - 1].index + 1;
  return firstNum === lastNum ? `Bài ${firstNum}` : `Bài ${firstNum} – Bài ${lastNum}`;
}

interface ComputedLesson {
  lesson: DetailedLesson;
  index: number;
  vocabCount: number;
  grammarCount: number;
  kanjiCount: number;
  totalItems: number;
  totalLearned: number;
  percentage: number;
  status: "completed" | "in_progress" | "not_started";
}

function CurriculumContent() {
  const searchParams = useSearchParams();
  const urlLevel = searchParams.get("level") as JLPTLevel | null;
  const urlBook = searchParams.get("book");

  const [groups, setGroups] = useState<CurriculumLevelGroup[]>([]);
  const [activeLevel, setActiveLevel] = useState<JLPTLevel>(
    urlLevel && JLPT_LEVEL_ORDER.includes(urlLevel) ? urlLevel : "N5"
  );
  const [activeBookId, setActiveBookId] = useState<string>(urlBook || "");
  const [loading, setLoading] = useState(true);
  const [enData, setEnData] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<LessonStatusFilter>("all");

  const { activeLanguage } = useLanguageSetting();
  const { progress } = useProgress();
  const { progress: grammarProgress } = useGrammarProgress();
  const { progress: kanjiProgress } = useKanjiProgress();

  useEffect(() => {
    if (urlLevel && JLPT_LEVEL_ORDER.includes(urlLevel)) {
      setActiveLevel(urlLevel);
    }
    if (urlBook) {
      setActiveBookId(urlBook);
    } else if (urlLevel) {
      setActiveBookId("");
    }
    setSearchQuery("");
    setStatusFilter("all");
  }, [urlLevel, urlBook]);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      if (activeLanguage.code === "en") {
        try {
          const res = await fetch("/data/en-curriculum.json");
          if (res.ok) {
            const data = await res.json();
            setEnData(data);
          }
        } catch (e) {
          console.error("Failed to load English curriculum JSON", e);
        }
      }

      const repo = getCurriculumRepository();
      const data = await repo.getCurriculums(activeLanguage.code);
      setGroups(data);
      if (activeLanguage.code !== "ja") {
        setActiveLevel("N5");
      }
      setLoading(false);
    }
    loadData();
  }, [activeLanguage.code]);

  const activeGroup = groups.find((g) => g.level === activeLevel);
  const availableBooks = activeGroup?.books || [];
  const currentBook =
    availableBooks.find((b) => b.id === activeBookId) || availableBooks[0] || null;

  const isMultilingual = activeLanguage.code !== "ja";

  const headerTitle =
    activeLanguage.code === "de"
      ? "Giáo trình Tiếng Đức (A1–B2)"
      : activeLanguage.code === "en"
      ? "Lộ trình IELTS 7.0 (52 Tuần)"
      : activeLanguage.code === "ko"
      ? "Giáo trình Tiếng Hàn (TOPIK)"
      : activeLanguage.code === "zh"
      ? "Giáo trình Tiếng Trung (HSK)"
      : "Giáo trình Tiếng Nhật (N5–N2)";

  const headerSubtitle =
    activeLanguage.code === "de"
      ? "Lộ trình học bài bản theo chuẩn CEFR gồm Từ vựng, Ngữ pháp và Bài tập thực hành."
      : activeLanguage.code === "en"
      ? "Luyện thi IELTS 7.0 bài bản: Foundation → Format → Advanced → Mock Test."
      : activeLanguage.code === "ko"
      ? "Lộ trình luyện thi TOPIK và giao tiếp tiếng Hàn bài bản theo từng cấp độ."
      : activeLanguage.code === "zh"
      ? "Lộ trình học HSK chuẩn gồm Từ vựng, Hán tự, Ngữ pháp và Luyện tập."
      : "Lộ trình học bài bản theo chuẩn JLPT gồm Từ vựng, Ngữ pháp, Kanji và Bài tập thực hành.";

  const computeLessonsStats = (lessons: DetailedLesson[]) => {
    let totalVocab = 0;
    let learnedVocab = 0;
    let totalGrammar = 0;
    let learnedGrammar = 0;
    let totalKanji = 0;
    let learnedKanji = 0;
    let completedLessons = 0;

    for (const l of lessons) {
      const vList = l.vocabulary || [];
      const gList = l.grammarPoints || [];
      const kList = l.kanjiItems || [];

      totalVocab += vList.length;
      totalGrammar += gList.length;
      totalKanji += kList.length;

      const lV = vList.filter((v: any) => progress[v.id]?.learned).length;
      const lG = gList.filter((g: any) => grammarProgress[g.id]?.learned).length;
      const lK = kList.filter((k: any) => kanjiProgress[k.id]?.learned).length;

      learnedVocab += lV;
      learnedGrammar += lG;
      learnedKanji += lK;

      const totalLessonItems = vList.length + gList.length + kList.length;
      const learnedLessonItems = lV + lG + lK;
      if (totalLessonItems > 0 && learnedLessonItems >= totalLessonItems) {
        completedLessons++;
      }
    }

    const totalItems = totalVocab + totalGrammar + totalKanji;
    const learnedItems = learnedVocab + learnedGrammar + learnedKanji;
    const percentage =
      totalItems > 0 ? Math.round((learnedItems / totalItems) * 100) : 0;

    return {
      totalItems,
      learnedItems,
      percentage,
      totalLessons: lessons.length,
      completedLessons,
      totalVocab,
      learnedVocab,
      totalGrammar,
      learnedGrammar,
      totalKanji,
      learnedKanji,
    };
  };

  const levelStatsMap = useMemo(() => {
    const map: Record<string, ReturnType<typeof computeLessonsStats>> = {};
    for (const lvl of JLPT_LEVEL_ORDER) {
      const group = groups.find((g) => g.level === lvl);
      const primaryBook = group?.books?.[0];
      const lessons = primaryBook?.lessons?.length
        ? primaryBook.lessons
        : group?.lessons || [];
      map[lvl] = computeLessonsStats(lessons);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, progress, grammarProgress, kanjiProgress]);

  const overallPercent = useMemo(() => {
    if (isMultilingual) {
      const allLessons = groups.flatMap((g) => g.lessons || []);
      return computeLessonsStats(allLessons).percentage;
    }
    let total = 0;
    let learned = 0;
    for (const lvl of JLPT_LEVEL_ORDER) {
      const st = levelStatsMap[lvl];
      if (st) {
        total += st.totalItems;
        learned += st.learnedItems;
      }
    }
    return total > 0 ? Math.round((learned / total) * 100) : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMultilingual, groups, levelStatsMap, progress, grammarProgress, kanjiProgress]);

  const activeLessonsRaw = useMemo(() => {
    if (currentBook && currentBook.lessons) return currentBook.lessons;
    return activeGroup?.lessons || [];
  }, [currentBook, activeGroup]);

  const currentBookStats = useMemo(() => {
    return computeLessonsStats(activeLessonsRaw);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLessonsRaw, progress, grammarProgress, kanjiProgress]);

  const computedLessons = useMemo<ComputedLesson[]>(() => {
    return activeLessonsRaw.map((lesson, idx) => {
      const vocabList = lesson.vocabulary || [];
      const grammarList = lesson.grammarPoints || [];
      const kanjiList = lesson.kanjiItems || [];

      const lV = vocabList.filter((v: any) => progress[v.id]?.learned).length;
      const lG = grammarList.filter((g: any) => grammarProgress[g.id]?.learned).length;
      const lK = kanjiList.filter((k: any) => kanjiProgress[k.id]?.learned).length;

      const totalItems = vocabList.length + grammarList.length + kanjiList.length;
      const totalLearned = lV + lG + lK;
      const percentage =
        totalItems > 0 ? Math.round((totalLearned / totalItems) * 100) : 0;

      const status: ComputedLesson["status"] =
        totalItems > 0 && percentage >= 100
          ? "completed"
          : totalLearned > 0
          ? "in_progress"
          : "not_started";

      return {
        lesson,
        index: idx,
        vocabCount: vocabList.length,
        grammarCount: grammarList.length,
        kanjiCount: kanjiList.length,
        totalItems,
        totalLearned,
        percentage,
        status,
      };
    });
  }, [activeLessonsRaw, progress, grammarProgress, kanjiProgress]);

  // Next recommended lesson for the Hero CTA button
  const nextLessonItem = useMemo(() => {
    const inProg = computedLessons.find((c) => c.status === "in_progress");
    if (inProg) return inProg;
    const notStarted = computedLessons.find((c) => c.status === "not_started");
    if (notStarted) return notStarted;
    return computedLessons[0] || null;
  }, [computedLessons]);

  // Apply search & status filters
  const filteredLessons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return computedLessons.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      const inName = item.lesson.name?.toLowerCase().includes(q);
      const inDesc = item.lesson.description?.toLowerCase().includes(q);
      const inGrammar = (item.lesson.grammarPoints || []).some(
        (g: any) =>
          g.pattern?.toLowerCase().includes(q) ||
          g.meaning?.toLowerCase().includes(q)
      );
      const inVocab = (item.lesson.vocabulary || []).some(
        (v: any) =>
          v.kanji?.toLowerCase().includes(q) ||
          v.hiragana?.toLowerCase().includes(q) ||
          v.meaning?.toLowerCase().includes(q)
      );
      return Boolean(inName || inDesc || inGrammar || inVocab);
    });
  }, [computedLessons, searchQuery, statusFilter]);

  // Group filtered lessons into clean chapters (4 lessons per chapter for balanced 2x2 visual cadence)
  const lessonChapters = useMemo(() => {
    const CHUNK_SIZE = 4;
    const chapters: Array<{
      chapterNumber: number;
      title: string;
      items: ComputedLesson[];
    }> = [];

    for (let i = 0; i < filteredLessons.length; i += CHUNK_SIZE) {
      const chapterIdx = Math.floor(i / CHUNK_SIZE);
      const slice = filteredLessons.slice(i, i + CHUNK_SIZE);
      chapters.push({
        chapterNumber: chapterIdx + 1,
        title: getChapterRangeTitle(slice),
        items: slice,
      });
    }
    return chapters;
  }, [filteredLessons]);

  const activeLevelMeta = JLPT_LEVEL_META[activeLevel] || JLPT_LEVEL_META.N5;

  const statusFilterTabs: Array<{ id: LessonStatusFilter; label: string }> = [
    { id: "all", label: "Tất cả bài" },
    { id: "in_progress", label: "Đang học" },
    { id: "completed", label: "Đã hoàn thành" },
    { id: "not_started", label: "Chưa học" },
  ];

  const isBookUpdating =
    currentBook?.status === "updating" || activeLessonsRaw.length === 0;

  return (
    <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
      {/* Page Title Row + Overall Progress Pill */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight">
            {headerTitle}
          </h1>
          <p className="text-xs sm:text-[13px] text-[#6B7280] mt-0.5 leading-relaxed">
            {headerSubtitle}
          </p>
        </div>

        <div className="inline-flex items-center self-start sm:self-auto px-3.5 py-1.5 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-xs font-bold shrink-0">
          Tổng tiến độ: {overallPercent}%
        </div>
      </div>

      {/* Row 1: 4 Level Selection Cards (N5 – N2 for Japanese) */}
      {!isMultilingual && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
          {JLPT_LEVEL_ORDER.map((level) => {
            const meta = JLPT_LEVEL_META[level];
            const stats = levelStatsMap[level] || { percentage: 0, totalLessons: 0 };
            const group = groups.find((g) => g.level === level);
            const hasContent =
              loading ||
              (stats.totalLessons || 0) > 0 ||
              Boolean(group?.books?.some((b) => (b.lessons?.length || 0) > 0));
            const firstBookName = hasContent
              ? group?.books?.[0]?.name || group?.title || meta.subtitle
              : "Sắp ra mắt";
            const isActive = activeLevel === level;

            return (
              <button
                key={level}
                type="button"
                onClick={() => {
                  setActiveLevel(level);
                  setSearchQuery("");
                  setStatusFilter("all");
                  if (group?.books && group.books.length > 0) {
                    setActiveBookId(group.books[0].id);
                  } else {
                    setActiveBookId("");
                  }
                }}
                className={`text-left rounded-2xl p-3.5 sm:p-4 border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                  isActive
                    ? "bg-[#FFF5F7] border-[#C81E45] shadow-2xs"
                    : "bg-white border-[#EAECEF] hover:border-[#FBD5DC]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                        isActive
                          ? "bg-[#C81E45] text-white"
                          : "bg-[#F3F4F6] text-[#374151]"
                      }`}
                    >
                      {level}
                    </span>
                    {!hasContent ? (
                      <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[10px] font-bold">
                        Sắp ra mắt
                      </span>
                    ) : (
                      <span
                        className={`text-xs font-bold tabular-nums ${
                          isActive ? "text-[#C81E45]" : "text-[#6B7280]"
                        }`}
                      >
                        {stats.percentage}%
                      </span>
                    )}
                  </div>

                  <div className="text-[13px] font-bold text-[#111827] mt-2.5 truncate">
                    {meta.title}
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5 truncate">
                    {firstBookName}
                  </div>
                </div>

                {/* Slim Crimson Progress Bar */}
                <div
                  className={`w-full h-1.5 rounded-full overflow-hidden ${
                    isActive ? "bg-[#F9D7DF]" : "bg-[#F1F3F5]"
                  }`}
                >
                  <div
                    className="h-full bg-[#C81E45] rounded-full transition-all duration-500"
                    style={{
                      width: `${hasContent ? Math.max(stats.percentage, stats.percentage > 0 ? 4 : 0) : 0}%`,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-[#EAECEF] py-16 text-center text-sm text-[#6B7280] font-medium">
          Đang tải kho giáo trình...
        </div>
      ) : activeLanguage.code === "en" ? (
        <IeltsRoadmapDashboard
          lessons={enData?.lessons || activeGroup?.lessons || []}
          materials={enData?.materials || []}
          timetable={enData?.weeklyTimetable || []}
          mockTests={enData?.mockTests || []}
        />
      ) : !activeGroup ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-[#EAECEF] space-y-2.5">
          <span className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[11px] font-bold">
            Sắp ra mắt
          </span>
          <h3 className="text-base font-bold text-[#111827]">
            Giáo trình {isMultilingual ? activeLanguage.name : `JLPT ${activeLevel}`} sắp ra mắt
          </h3>
          <p className="text-xs text-[#6B7280] max-w-md mx-auto">
            Nội dung bài học, từ vựng và ngữ pháp của giáo trình này đang được biên soạn và sẽ sớm ra mắt.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Row 2: Active Level Blush Hero Card + 2x2 White Stat Cards */}
          <div className="rounded-2xl bg-gradient-to-r from-[#FFF6F8] via-[#FFF1F4] to-[#FFE9EE] border border-[#FBD5DC] p-4 sm:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              {/* Left Column: Level Info + CTA + Progress */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-md bg-white border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold uppercase tracking-wider">
                    {isMultilingual ? activeLanguage.name : `JLPT ${activeLevel}`}
                  </span>
                  {isBookUpdating && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[10px] font-bold">
                      Sắp ra mắt
                    </span>
                  )}
                  <span className="text-xs font-medium text-[#6B7280]">
                    {currentBook?.name || activeLevelMeta.subtitle}
                  </span>
                </div>

                <h2 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight leading-snug">
                  {isMultilingual
                    ? currentBook?.name || activeGroup.title
                    : `${activeLevel} — ${activeLevelMeta.title}`}
                </h2>

                <p className="text-xs sm:text-[13px] text-[#4B5563] leading-relaxed max-w-xl">
                  {currentBook?.description || activeLevelMeta.description}
                </p>

                {/* Textbook Switcher Pills (only if multiple books exist in this level) */}
                {availableBooks.length > 1 && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    {availableBooks.map((book) => {
                      const selected = currentBook?.id === book.id;
                      const bookComingSoon =
                        book.status === "updating" || !book.lessons || book.lessons.length === 0;
                      return (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() => {
                            setActiveBookId(book.id);
                            setSearchQuery("");
                            setStatusFilter("all");
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border inline-flex items-center gap-1.5 ${
                            selected
                              ? "bg-[#C81E45] text-white border-[#C81E45]"
                              : "bg-white/85 text-[#4B5563] border-[#FBD5DC]/80 hover:bg-white hover:text-[#C81E45]"
                          }`}
                        >
                          <span>{book.name}</span>
                          {bookComingSoon && (
                            <span
                              className={`px-1.5 py-0.2 rounded-full text-[9px] font-bold ${
                                selected
                                  ? "bg-white/20 text-white"
                                  : "bg-[#FEF3C7] text-[#92400E]"
                              }`}
                            >
                              Sắp ra mắt
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* CTA + Level Completion Bar */}
                {!isBookUpdating && nextLessonItem && (
                  <div className="pt-1.5 flex flex-wrap items-center gap-4">
                    <Link
                      href={`/curriculum/${nextLessonItem.lesson.id}`}
                      className="px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold transition-colors shrink-0"
                    >
                      {currentBookStats.percentage === 100
                        ? `Ôn lại: Bài ${nextLessonItem.index + 1}`
                        : `Học tiếp: Bài ${nextLessonItem.index + 1}`}
                    </Link>

                    <div className="flex-1 min-w-[160px] max-w-[230px]">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-medium text-[#6B7280]">Hoàn thành cấp độ</span>
                        <span className="font-bold text-[#C81E45] tabular-nums">
                          {currentBookStats.percentage}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/90 overflow-hidden">
                        <div
                          className="h-full bg-[#C81E45] rounded-full transition-all duration-500"
                          style={{ width: `${currentBookStats.percentage}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: 2x2 White Stat Cards (or Coming Soon notice) */}
              {isBookUpdating ? (
                <div className="lg:col-span-5 bg-white/95 rounded-xl p-5 border border-white shadow-2xs text-center space-y-1.5">
                  <span className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[11px] font-bold">
                    Sắp ra mắt
                  </span>
                  <div className="text-sm font-bold text-[#111827] pt-1">
                    {currentBook?.name || `Giáo trình ${activeLevel}`}
                  </div>
                  <p className="text-xs text-[#6B7280] leading-relaxed">
                    Dữ liệu bài học đang được biên soạn và sẽ sớm ra mắt trên LearnD.
                  </p>
                </div>
              ) : (
              <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 sm:gap-3">
                <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                  <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                    {currentBookStats.completedLessons} / {currentBookStats.totalLessons} bài
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">Tiến độ bài học</div>
                </div>

                <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                  <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                    {currentBookStats.totalVocab} từ
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">Từ vựng trọng tâm</div>
                </div>

                <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                  <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                    {!isMultilingual
                      ? `${currentBookStats.totalKanji} chữ`
                      : `${currentBookStats.learnedVocab} từ`}
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">
                    {!isMultilingual ? "Chữ Hán (Kanji)" : "Từ vựng đã thuộc"}
                  </div>
                </div>

                <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                  <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                    {currentBookStats.totalGrammar} mẫu
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">Cấu trúc ngữ pháp</div>
                </div>
              </div>
              )}
            </div>
          </div>

          {/* Row 3: Search Input + Status Filter Pills */}
          {!isBookUpdating && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <SearchIcon className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm bài học, chủ đề ngữ pháp..."
                  className="w-full h-9 pl-9 pr-8 rounded-xl bg-white border border-[#EAECEF] text-xs text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10 transition-all"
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

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                {statusFilterTabs.map((tab) => {
                  const active = statusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer border ${
                        active
                          ? "bg-[#C81E45] text-white border-[#C81E45]"
                          : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Row 4: Chapter-Grouped 2-Column Lesson Cards */}
          {isBookUpdating ? (
            <div className="bg-white rounded-2xl p-8 sm:p-10 text-center border border-dashed border-[#E5E7EB] space-y-3">
              <span className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[11px] font-bold">
                Sắp ra mắt
              </span>
              <h3 className="text-base font-bold text-[#111827]">
                Giáo trình {currentBook?.name || activeLevel} sắp ra mắt
              </h3>
              <p className="text-xs text-[#6B7280] max-w-lg mx-auto leading-relaxed">
                Nội dung bài học, từ vựng và ngữ pháp của giáo trình này đang được biên soạn chuẩn theo sách gốc và sẽ sớm ra mắt.
              </p>
              {availableBooks.some(
                (b) => b.id !== currentBook?.id && (b.status === "completed" || b.lessons.length > 0)
              ) && (
                <div className="pt-1">
                  {(() => {
                    const completedBook = availableBooks.find(
                      (b) => b.id !== currentBook?.id && (b.status === "completed" || b.lessons.length > 0)
                    );
                    if (!completedBook) return null;
                    return (
                      <button
                        type="button"
                        onClick={() => setActiveBookId(completedBook.id)}
                        className="px-4 py-2 bg-[#C81E45] hover:bg-[#A61738] text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Chuyển sang {completedBook.name} →
                      </button>
                    );
                  })()}
                </div>
              )}
            </div>
          ) : lessonChapters.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#EAECEF] py-12 px-4 text-center space-y-2">
              <p className="text-sm font-semibold text-[#111827]">
                Không có bài học nào phù hợp
              </p>
              <p className="text-xs text-[#6B7280]">
                Thử đổi từ khóa tìm kiếm hoặc chọn bộ lọc &ldquo;Tất cả bài&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("all");
                }}
                className="mt-1 px-3.5 py-1.5 rounded-xl bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] text-xs font-semibold cursor-pointer"
              >
                Đặt lại bộ lọc
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {lessonChapters.map((chapter) => (
                <section key={chapter.chapterNumber} className="space-y-3">
                  {/* Chapter Divider Header */}
                  <div className="flex items-center justify-between gap-3 pb-2 border-b border-[#EAECEF]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="px-2.5 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold uppercase tracking-wider shrink-0">
                        CHƯƠNG {chapter.chapterNumber}
                      </span>
                      <h3 className="text-xs sm:text-[13px] font-bold text-[#111827] truncate">
                        {chapter.title}
                      </h3>
                    </div>
                    <span className="text-[11px] font-medium text-[#9CA3AF] shrink-0">
                      {chapter.items.length} bài học
                    </span>
                  </div>

                  {/* 2-Column Lesson Card Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                    {chapter.items.map((item) => {
                      const lessonNum = String(item.index + 1).padStart(2, "0");
                      const statusBadge =
                        item.status === "completed"
                          ? {
                              label: "Hoàn thành",
                              cls: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
                            }
                          : item.status === "in_progress"
                          ? {
                              label: "Đang học",
                              cls: "bg-amber-50 text-amber-700 border-amber-200/80",
                            }
                          : {
                              label: "Chưa học",
                              cls: "bg-[#F3F4F6] text-[#6B7280] border-[#EAECEF]",
                            };

                      return (
                        <div
                          key={item.lesson.id}
                          className="group bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF] hover:border-[#FBD5DC] hover:shadow-xs transition-all flex flex-col justify-between gap-3.5"
                        >
                          {/* Top Row: Eyebrow + Title + Status Pill */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="text-[10px] font-bold uppercase tracking-wider text-[#C81E45]">
                                {isMultilingual
                                  ? `BÀI ${lessonNum}`
                                  : `${activeLevel} · BÀI ${lessonNum}`}
                              </div>
                              <Link
                                href={`/curriculum/${item.lesson.id}`}
                                className="block text-sm sm:text-[15px] font-bold text-[#111827] group-hover:text-[#C81E45] transition-colors mt-0.5 leading-snug"
                              >
                                {item.lesson.name}
                              </Link>
                              {item.lesson.description && (
                                <p className="text-xs text-[#6B7280] mt-0.5 line-clamp-1 font-jp">
                                  {item.lesson.description}
                                </p>
                              )}
                            </div>

                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${statusBadge.cls}`}
                            >
                              {statusBadge.label}
                            </span>
                          </div>

                          {/* Middle Row: Metadata Chips */}
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563]">
                              Từ vựng: <strong className="text-[#111827]">{item.vocabCount}</strong>
                            </span>
                            {item.grammarCount > 0 && (
                              <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563]">
                                Ngữ pháp: <strong className="text-[#111827]">{item.grammarCount}</strong>
                              </span>
                            )}
                            {!isMultilingual && item.kanjiCount > 0 && (
                              <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563]">
                                Kanji: <strong className="text-[#111827]">{item.kanjiCount}</strong>
                              </span>
                            )}
                            <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563]">
                              Đã thuộc: <strong className="text-[#111827]">{item.totalLearned}/{item.totalItems}</strong>
                            </span>
                          </div>

                          {/* Bottom Row: Progress Bar + Action Button */}
                          <div className="flex items-end justify-between gap-4 pt-1">
                            <div className="flex-1 max-w-[220px]">
                              <div className="flex items-center justify-between text-[11px] mb-1">
                                <span className="text-[#9CA3AF] font-medium">Tiến độ</span>
                                <span className="font-bold text-[#111827] tabular-nums">
                                  {item.percentage}%
                                </span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-[#F1F3F5] overflow-hidden">
                                <div
                                  className="h-full bg-[#C81E45] rounded-full transition-all duration-300"
                                  style={{ width: `${item.percentage}%` }}
                                />
                              </div>
                            </div>

                            <Link
                              href={`/curriculum/${item.lesson.id}`}
                              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
                                item.status === "completed"
                                  ? "bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC]"
                                  : item.status === "in_progress"
                                  ? "bg-[#C81E45] hover:bg-[#A61738] text-white"
                                  : "bg-white hover:bg-[#FFF1F3] text-[#374151] hover:text-[#C81E45] border border-[#E5E7EB] hover:border-[#FBD5DC]"
                              }`}
                            >
                              {item.status === "completed"
                                ? "Ôn lại bài"
                                : item.status === "in_progress"
                                ? "Học tiếp"
                                : "Bắt đầu học"}
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function CurriculumPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full px-4 sm:px-6 lg:px-8 py-16 text-center text-sm text-[#6B7280] font-medium">
          Đang tải giáo trình...
        </div>
      }
    >
      <CurriculumContent />
    </Suspense>
  );
}

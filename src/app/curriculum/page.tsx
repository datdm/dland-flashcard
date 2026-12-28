"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { getCurriculumRepository } from "@/lib/repositories";
import {
  CurriculumBook,
  CurriculumLevelGroup,
  DetailedLesson,
  JLPTLevel,
} from "@/lib/repositories/types";
import { useProgress } from "@/hooks/useProgress";
import { useGrammarProgress } from "@/hooks/useGrammarProgress";
import { useKanjiProgress } from "@/hooks/useKanjiProgress";
import { useExerciseProgress } from "@/hooks/useExerciseProgress";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { useHiddenCurriculums } from "@/hooks/useHiddenCurriculums";
import { SearchIcon } from "@/components/NavIcons";
import { computeLessonProgress, computeLessonsCollectionStats } from "@/lib/curriculumProgress";
import CurriculumFinalTestCard from "@/components/curriculum/CurriculumFinalTestCard";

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
    subtitle: "Minna no Nihongo I, Hán tự & Speed Master N5",
    description:
      "Xây dựng nền tảng vững chắc: bảng chữ cái, từ vựng thiết yếu, chữ Kanji cơ bản và các mẫu câu giao tiếp hàng ngày.",
  },
  N4: {
    title: "Sơ trung cấp",
    subtitle: "Minna no Nihongo II & Luyện chữ Hán N4",
    description:
      "Mở rộng vốn từ và cấu trúc câu giao tiếp tự nhiên: thể khả năng, thể điều kiện, bị động, sai khiến và kính ngữ căn bản.",
  },
  N3: {
    title: "Trung cấp thực chiến",
    subtitle: "Mimi Kara Oboeru & Nihongo Soumatome N3",
    description:
      "Chinh phục năng lực đọc hiểu, từ vựng và ngữ pháp trung cấp thực tế dùng trong học tập, công việc và đời sống tại Nhật.",
  },
  N2: {
    title: "Trung cao cấp",
    subtitle: "Mimi Kara Oboeru & Shin Kanzen Master N2",
    description:
      "Làm chủ ngữ pháp học thuật, kính ngữ công sở, đọc hiểu báo chí và từ vựng chuyên sâu để sẵn sàng cho môi trường làm việc chuyên nghiệp.",
  },
  N1: {
    title: "Cao cấp toàn diện",
    subtitle: "Shinkanzen Master N1",
    description: "Hệ thống kiến thức chuyên sâu trình độ JLPT N1.",
  },
};

function isBookComingSoon(book: CurriculumBook): boolean {
  return (
    book.status === "updating" ||
    book.status === "coming_soon" ||
    !book.lessons ||
    book.lessons.length === 0
  );
}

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
  learnedVocabCount: number;
  grammarCount: number;
  learnedGrammarCount: number;
  kanjiCount: number;
  learnedKanjiCount: number;
  hasExerciseSection: boolean;
  isExercisePassed: boolean;
  hasTestSection: boolean;
  isTestPassed: boolean;
  totalItems: number;
  totalLearned: number;
  percentage: number;
  status: "completed" | "in_progress" | "not_started";
}

interface CurriculumSeriesGroup {
  seriesId: string;
  name: string;
  icon: string;
  publisher?: string;
  description: string;
  books: CurriculumBook[];
  readyBooks: CurriculumBook[];
  comingSoon: boolean;
}

type LevelDisplayItem =
  | { kind: "series"; series: CurriculumSeriesGroup }
  | { kind: "book"; book: CurriculumBook };

function CurriculumContent() {
  const searchParams = useSearchParams();
  const urlLevel = searchParams.get("level") as JLPTLevel | null;
  const urlSeries = searchParams.get("series");
  const urlBook = searchParams.get("book");

  const [rawGroups, setRawGroups] = useState<CurriculumLevelGroup[]>([]);
  const [activeLevel, setActiveLevel] = useState<JLPTLevel>(
    urlLevel && JLPT_LEVEL_ORDER.includes(urlLevel) ? urlLevel : "N5"
  );
  const [activeSeriesId, setActiveSeriesId] = useState<string>(urlSeries || "");
  const [activeBookId, setActiveBookId] = useState<string>(urlBook || "");
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<LessonStatusFilter>("all");

  const { activeLanguage } = useLanguageSetting();
  const { isCurriculumHidden } = useHiddenCurriculums();
  const { progress } = useProgress();
  const { progress: grammarProgress } = useGrammarProgress();
  const { progress: kanjiProgress } = useKanjiProgress();
  const { progress: exerciseProgress } = useExerciseProgress();

  useEffect(() => {
    if (urlLevel && JLPT_LEVEL_ORDER.includes(urlLevel)) {
      setActiveLevel(urlLevel);
    } else if (!urlLevel && !urlBook && !urlSeries) {
      setActiveLevel("N5");
    }
    setActiveSeriesId(urlSeries || "");
    setActiveBookId(urlBook || "");
    setSearchQuery("");
    setStatusFilter("all");
  }, [urlLevel, urlSeries, urlBook]);

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      const repo = getCurriculumRepository();
      const data = await repo.getCurriculums(activeLanguage.code);
      setRawGroups(data);
      if (activeLanguage.code !== "ja") {
        setActiveLevel("N5");
      }
      setLoading(false);
    }
    loadData();
  }, [activeLanguage.code]);

  const groups = useMemo(() => {
    return rawGroups.map((g) => {
      if (!g.books || g.books.length === 0) return g;
      const visibleBooks = g.books.filter((b) => !isCurriculumHidden(b.id));
      if (visibleBooks.length === g.books.length) return g;
      return {
        ...g,
        books: visibleBooks,
        lessons: visibleBooks.flatMap((b) => b.lessons || []),
      };
    });
  }, [rawGroups, isCurriculumHidden]);

  const activeGroup = groups.find((g) => g.level === activeLevel);
  const availableBooks = useMemo(() => activeGroup?.books || [], [activeGroup]);

  // Sort books so ready curriculums appear first, followed by coming-soon curriculums
  const sortedBooks = useMemo(() => {
    const ready: CurriculumBook[] = [];
    const upcoming: CurriculumBook[] = [];
    for (const book of availableBooks) {
      if (isBookComingSoon(book)) {
        upcoming.push(book);
      } else {
        ready.push(book);
      }
    }
    return [...ready, ...upcoming];
  }, [availableBooks]);

  const readyBooks = useMemo(
    () => sortedBooks.filter((b) => !isBookComingSoon(b)),
    [sortedBooks]
  );
  const upcomingBooks = useMemo(
    () => sortedBooks.filter((b) => isBookComingSoon(b)),
    [sortedBooks]
  );

  // Group books that share a seriesId (>= 2 books) into a Series Group
  const { levelDisplayItems, seriesMap } = useMemo(() => {
    const countsBySeries = new Map<string, CurriculumBook[]>();
    for (const book of sortedBooks) {
      if (book.seriesId) {
        const list = countsBySeries.get(book.seriesId) || [];
        list.push(book);
        countsBySeries.set(book.seriesId, list);
      }
    }

    const items: LevelDisplayItem[] = [];
    const sMap = new Map<string, CurriculumSeriesGroup>();
    const emittedSeries = new Set<string>();

    for (const book of sortedBooks) {
      const sid = book.seriesId;
      const groupBooks = sid ? countsBySeries.get(sid) : undefined;
      if (sid && groupBooks && groupBooks.length >= 2) {
        if (!emittedSeries.has(sid)) {
          emittedSeries.add(sid);
          const readyInSeries = groupBooks.filter((b) => !isBookComingSoon(b));
          const first = groupBooks[0];
          const seriesObj: CurriculumSeriesGroup = {
            seriesId: sid,
            name: first.seriesName || first.name,
            icon: first.seriesIcon || first.icon || "📚",
            publisher: first.publisher,
            description: first.seriesDescription || first.description,
            books: groupBooks,
            readyBooks: readyInSeries,
            comingSoon: readyInSeries.length === 0,
          };
          sMap.set(sid, seriesObj);
          items.push({ kind: "series", series: seriesObj });
        }
      } else {
        items.push({ kind: "book", book });
      }
    }

    return { levelDisplayItems: items, seriesMap: sMap };
  }, [sortedBooks]);

  // Selected curriculum book (null when in Level view or Series view)
  const selectedBook = useMemo(() => {
    if (!activeBookId) return null;
    return availableBooks.find((b) => b.id === activeBookId) || null;
  }, [availableBooks, activeBookId]);

  // Selected curriculum series (when viewing the volumes inside a series)
  const selectedSeries = useMemo(() => {
    if (selectedBook) return null;
    if (!activeSeriesId) return null;
    return seriesMap.get(activeSeriesId) || null;
  }, [selectedBook, activeSeriesId, seriesMap]);

  // Parent series of the currently opened book (for 3-level breadcrumb & back button)
  const parentSeriesOfSelectedBook = useMemo(() => {
    if (!selectedBook) return null;
    const sid = activeSeriesId || selectedBook.seriesId;
    if (!sid) return null;
    return seriesMap.get(sid) || null;
  }, [selectedBook, activeSeriesId, seriesMap]);

  const isMultilingual = activeLanguage.code !== "ja";

  const getLevelHref = (lvl: JLPTLevel) =>
    isMultilingual ? "/curriculum" : `/curriculum?level=${encodeURIComponent(lvl)}`;

  const getSeriesHref = (seriesId: string) =>
    isMultilingual
      ? `/curriculum?series=${encodeURIComponent(seriesId)}`
      : `/curriculum?level=${encodeURIComponent(activeLevel)}&series=${encodeURIComponent(seriesId)}`;

  const getBookHref = (bookId: string, seriesId?: string) => {
    const params = new URLSearchParams();
    if (!isMultilingual) params.set("level", activeLevel);
    if (seriesId) params.set("series", seriesId);
    params.set("book", bookId);
    return `/curriculum?${params.toString()}`;
  };

  const headerTitle =
    activeLanguage.code === "de"
      ? "Giáo trình Tiếng Đức (A1–B2)"
      : activeLanguage.code === "en"
      ? "Giáo trình Tiếng Anh (A1–IELTS)"
      : activeLanguage.code === "ko"
      ? "Giáo trình Tiếng Hàn (TOPIK)"
      : activeLanguage.code === "zh"
      ? "Giáo trình Tiếng Trung (HSK)"
      : "Giáo trình Tiếng Nhật (N5–N2)";

  const headerSubtitle =
    activeLanguage.code === "de"
      ? "Lộ trình học bài bản theo chuẩn CEFR gồm Từ vựng, Ngữ pháp và Bài tập thực hành."
      : activeLanguage.code === "en"
      ? "Lộ trình học từ vựng và kỹ năng tiếng Anh chuẩn Cambridge từ Sơ cấp (A1–A2) đến IELTS."
      : activeLanguage.code === "ko"
      ? "Lộ trình luyện thi TOPIK và giao tiếp tiếng Hàn bài bản theo từng cấp độ."
      : activeLanguage.code === "zh"
      ? "Lộ trình học HSK chuẩn gồm Từ vựng, Hán tự, Ngữ pháp và Luyện tập."
      : "Lộ trình học bài bản theo chuẩn JLPT gồm Từ vựng, Ngữ pháp, Kanji và Bài tập thực hành.";

  const computeLessonsStats = (lessons: DetailedLesson[]) =>
    computeLessonsCollectionStats(lessons, progress, grammarProgress, kanjiProgress, exerciseProgress);

  const levelStatsMap = useMemo(() => {
    const map: Record<
      string,
      ReturnType<typeof computeLessonsStats> & {
        readyBookCount: number;
        totalBookCount: number;
      }
    > = {};

    for (const lvl of JLPT_LEVEL_ORDER) {
      const group = groups.find((g) => g.level === lvl);
      const groupBooks = group?.books || [];
      const readyGroupBooks = groupBooks.filter((b) => !isBookComingSoon(b));
      const allLessons =
        readyGroupBooks.length > 0
          ? readyGroupBooks.flatMap((b) => b.lessons || [])
          : group?.lessons || [];
      const stats = computeLessonsStats(allLessons);
      map[lvl] = {
        ...stats,
        readyBookCount: readyGroupBooks.length,
        totalBookCount: groupBooks.length,
      };
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, progress, grammarProgress, kanjiProgress, exerciseProgress]);

  const activeLevelStats = useMemo(() => {
    if (isMultilingual) {
      const readyGroupBooks = availableBooks.filter((b) => !isBookComingSoon(b));
      const allLessons =
        readyGroupBooks.length > 0
          ? readyGroupBooks.flatMap((b) => b.lessons || [])
          : activeGroup?.lessons || [];
      return {
        ...computeLessonsStats(allLessons),
        readyBookCount: readyGroupBooks.length,
        totalBookCount: availableBooks.length,
      };
    }
    return (
      levelStatsMap[activeLevel] || {
        ...computeLessonsStats([]),
        readyBookCount: 0,
        totalBookCount: 0,
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMultilingual, availableBooks, activeGroup, levelStatsMap, activeLevel, progress, grammarProgress, kanjiProgress, exerciseProgress]);

  const bookStatsMap = useMemo(() => {
    const map: Record<
      string,
      ReturnType<typeof computeLessonsStats> & {
        exerciseLessonCount: number;
        readingLessonCount: number;
      }
    > = {};
    for (const book of availableBooks) {
      const lessons = book.lessons || [];
      const stats = computeLessonsStats(lessons);
      let exerciseLessonCount = 0;
      let readingLessonCount = 0;
      for (const l of lessons) {
        const exList = l.exercises || [];
        if (exList.some((e) => e.type === "reading")) readingLessonCount += 1;
        if (exList.some((e) => e.type !== "reading")) exerciseLessonCount += 1;
      }
      map[book.id] = {
        ...stats,
        exerciseLessonCount,
        readingLessonCount,
      };
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableBooks, progress, grammarProgress, kanjiProgress, exerciseProgress]);

  const seriesStatsMap = useMemo(() => {
    const map: Record<
      string,
      ReturnType<typeof computeLessonsStats> & {
        readingLessonCount: number;
      }
    > = {};
    for (const [sid, series] of seriesMap.entries()) {
      const allLessons = series.readyBooks.flatMap((b) => b.lessons || []);
      const stats = computeLessonsStats(allLessons);
      let readingLessonCount = 0;
      for (const l of allLessons) {
        if ((l.exercises || []).some((e) => e.type === "reading")) readingLessonCount += 1;
      }
      map[sid] = { ...stats, readingLessonCount };
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesMap, progress, grammarProgress, kanjiProgress, exerciseProgress]);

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
    if (total === 0) return 0;
    if (learned >= total) return 100;
    return learned > 0 ? Math.max(1, Math.min(99, Math.round((learned / total) * 100))) : 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMultilingual, groups, levelStatsMap, progress, grammarProgress, kanjiProgress, exerciseProgress]);

  // Show lessons only when inside a selected book (or fallback if a level has lessons with no books)
  const isShowingLessonList = Boolean(
    selectedBook || (availableBooks.length === 0 && (activeGroup?.lessons?.length || 0) > 0)
  );

  const activeLessonsRaw = useMemo(() => {
    if (selectedBook && selectedBook.lessons) return selectedBook.lessons;
    if (availableBooks.length === 0) return activeGroup?.lessons || [];
    return [];
  }, [selectedBook, availableBooks.length, activeGroup]);

  const currentBookStats = useMemo(() => {
    return computeLessonsStats(activeLessonsRaw);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLessonsRaw, progress, grammarProgress, kanjiProgress, exerciseProgress]);

  const computedLessons = useMemo<ComputedLesson[]>(() => {
    return activeLessonsRaw.map((lesson, idx) => {
      const summary = computeLessonProgress(
        lesson,
        progress,
        grammarProgress,
        kanjiProgress,
        exerciseProgress
      );
      return {
        lesson,
        index: idx,
        vocabCount: summary.vocabCount,
        learnedVocabCount: summary.learnedVocabCount,
        grammarCount: summary.grammarCount,
        learnedGrammarCount: summary.learnedGrammarCount,
        kanjiCount: summary.kanjiCount,
        learnedKanjiCount: summary.learnedKanjiCount,
        hasExerciseSection: summary.hasExerciseSection,
        isExercisePassed: summary.isExercisePassed,
        hasTestSection: summary.hasTestSection,
        isTestPassed: summary.isTestPassed,
        totalItems: summary.totalItems,
        totalLearned: summary.totalLearned,
        percentage: summary.percentage,
        status: summary.status,
      };
    });
  }, [activeLessonsRaw, progress, grammarProgress, kanjiProgress, exerciseProgress]);

  // Next recommended lesson for the Book Hero CTA button
  const nextLessonItem = useMemo(() => {
    const inProg = computedLessons.find((c) => c.status === "in_progress");
    if (inProg) return inProg;
    const notStarted = computedLessons.find((c) => c.status === "not_started");
    if (notStarted) return notStarted;
    return computedLessons[0] || null;
  }, [computedLessons]);

  // Apply search & status filters in Book Detail View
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

  const isSelectedBookUpdating = Boolean(
    selectedBook && isBookComingSoon(selectedBook)
  );

  // Reusable card renderer for an individual CurriculumBook (used in Level View & Series View)
  const renderBookCard = (book: CurriculumBook, parentSeriesId?: string) => {
    const comingSoon = isBookComingSoon(book);
    const stats = bookStatsMap[book.id];

    if (comingSoon) {
      return (
        <div
          key={book.id}
          className="bg-[#FAFAFB] rounded-2xl p-5 border border-dashed border-[#E5E7EB] flex flex-col justify-between gap-3.5 opacity-85"
        >
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="w-11 h-11 rounded-xl bg-white border border-[#EAECEF] flex items-center justify-center text-xl shrink-0">
                  {book.icon || "📘"}
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm sm:text-[15px] font-bold text-[#374151] leading-snug">
                    {book.name}
                  </h4>
                  <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11px] text-[#9CA3AF]">
                    {book.publisher && <span>{book.publisher}</span>}
                    {book.publisher && book.tag && <span>•</span>}
                    {book.tag && <span>{book.tag}</span>}
                  </div>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold border bg-[#FEF3C7] text-[#92400E] border-[#FDE68A] shrink-0">
                Sắp ra mắt
              </span>
            </div>

            <p className="text-xs text-[#6B7280] leading-relaxed line-clamp-2">
              {book.description}
            </p>
          </div>

          <div className="pt-2 border-t border-[#EAECEF]/70 flex items-center justify-between text-[11px] text-[#9CA3AF]">
            <span>Nội dung đang được biên soạn chuẩn sách gốc</span>
            <span className="font-semibold">Đang cập nhật</span>
          </div>
        </div>
      );
    }

    const bookStatus =
      stats.percentage === 100
        ? {
            label: "Hoàn thành",
            cls: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
          }
        : stats.percentage > 0 || stats.completedLessons > 0
        ? {
            label: "Đang học",
            cls: "bg-amber-50 text-amber-700 border-amber-200/80",
          }
        : {
            label: "Sẵn sàng",
            cls: "bg-[#FFF1F3] text-[#C81E45] border-[#FBD5DC]",
          };

    return (
      <Link
        key={book.id}
        href={getBookHref(book.id, parentSeriesId)}
        className="group bg-white rounded-2xl p-5 border border-[#EAECEF] hover:border-[#FBD5DC] hover:shadow-sm transition-all flex flex-col justify-between gap-4"
      >
        <div className="space-y-3">
          {/* Top Row: Icon + Title + Status */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-11 h-11 rounded-xl bg-[#FFF1F3] border border-[#FBD5DC]/80 flex items-center justify-center text-xl shrink-0 group-hover:scale-105 transition-transform">
                {book.icon || "📘"}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {parentSeriesId && book.skillLabel && (
                    <span className="px-2 py-0.5 rounded-md bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] text-[10px] font-bold">
                      {book.skillLabel}
                    </span>
                  )}
                </div>
                <h4 className={`text-sm sm:text-[15px] font-bold text-[#111827] group-hover:text-[#C81E45] transition-colors leading-snug ${parentSeriesId && book.skillLabel ? "mt-1" : ""}`}>
                  {book.name}
                </h4>
                <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11px] text-[#6B7280]">
                  {book.publisher && <span>{book.publisher}</span>}
                  {book.publisher && book.tag && <span className="text-[#D1D5DB]">•</span>}
                  {book.tag && (
                    <span className="text-[#C81E45] font-medium">{book.tag}</span>
                  )}
                </div>
              </div>
            </div>

            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${bookStatus.cls}`}
            >
              {bookStatus.label}
            </span>
          </div>

          {/* Description */}
          <p className="text-xs text-[#4B5563] leading-relaxed line-clamp-2">
            {book.description}
          </p>

          {/* Metadata Chips */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563] tabular-nums">
              <strong className="text-[#111827]">{stats.totalLessons}</strong> bài học
            </span>
            {stats.totalVocab > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563] tabular-nums">
                <strong className="text-[#111827]">{stats.totalVocab}</strong> từ vựng
              </span>
            )}
            {stats.totalGrammar > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563] tabular-nums">
                <strong className="text-[#111827]">{stats.totalGrammar}</strong> ngữ pháp
              </span>
            )}
            {!isMultilingual && stats.totalKanji > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563] tabular-nums">
                <strong className="text-[#111827]">{stats.totalKanji}</strong> Kanji
              </span>
            )}
            {stats.readingLessonCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563] tabular-nums">
                <strong className="text-[#111827]">{stats.readingLessonCount}</strong> bài đọc hiểu
              </span>
            )}
            {stats.totalVocab === 0 &&
              stats.totalGrammar === 0 &&
              stats.totalKanji === 0 &&
              stats.readingLessonCount === 0 &&
              stats.exerciseLessonCount > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563] tabular-nums">
                  <strong className="text-[#111827]">{stats.exerciseLessonCount}</strong> bài tập
                </span>
              )}
          </div>
        </div>

        {/* Bottom Row: Progress Bar + Enter CTA */}
        <div className="flex items-end justify-between gap-4 pt-2 border-t border-[#F3F4F6]">
          <div className="flex-1 max-w-[240px]">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-[#6B7280] font-medium tabular-nums">
                {stats.completedLessons}/{stats.totalLessons} bài hoàn thành
              </span>
              <span className="font-bold text-[#111827] tabular-nums">
                {stats.percentage}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#F1F3F5] overflow-hidden">
              <div
                className="h-full bg-[#C81E45] rounded-full transition-all duration-300"
                style={{ width: `${stats.percentage}%` }}
              />
            </div>
          </div>

          <span
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
              stats.percentage === 100
                ? "bg-[#FFF1F3] group-hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC]"
                : stats.percentage > 0
                ? "bg-[#C81E45] group-hover:bg-[#A61738] text-white"
                : "bg-white group-hover:bg-[#C81E45] text-[#374151] group-hover:text-white border border-[#E5E7EB] group-hover:border-[#C81E45]"
            }`}
          >
            {stats.percentage === 100
              ? "Ôn lại →"
              : stats.percentage > 0
              ? "Học tiếp →"
              : "Vào giáo trình →"}
          </span>
        </div>
      </Link>
    );
  };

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

      {/* Main Content */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-[#EAECEF] py-16 text-center text-sm text-[#6B7280] font-medium">
          Đang tải kho giáo trình...
        </div>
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
      ) : selectedSeries ? (
        /* ===================================================================== */
        /* SERIES VIEW: DANH SÁCH GIÁO TRÌNH TRONG BỘ (TỪ VỰNG, KANJI, NGỮ PHÁP) */
        /* ===================================================================== */
        (() => {
          const sStats = seriesStatsMap[selectedSeries.seriesId] || {
            ...computeLessonsStats([]),
            readingLessonCount: 0,
          };
          return (
            <div className="space-y-5">
              {/* Back to Level View + Breadcrumb */}
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <Link
                  href={getLevelHref(activeLevel)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#FFF1F3] text-[#4B5563] hover:text-[#C81E45] border border-[#EAECEF] hover:border-[#FBD5DC] text-xs font-semibold transition-colors"
                >
                  <span>←</span>
                  <span>
                    Danh sách giáo trình {isMultilingual ? activeLanguage.name : `JLPT ${activeLevel}`}
                  </span>
                </Link>

                <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#9CA3AF] min-w-0">
                  <Link
                    href={getLevelHref(activeLevel)}
                    className="hover:text-[#C81E45] transition-colors shrink-0"
                  >
                    {isMultilingual ? activeLanguage.name : `JLPT ${activeLevel}`}
                  </Link>
                  <span>/</span>
                  <span className="font-semibold text-[#4B5563] truncate max-w-[320px]">
                    {selectedSeries.name}
                  </span>
                </div>
              </div>

              {/* Series Hero Card */}
              <div className="rounded-2xl bg-gradient-to-r from-[#FFF6F8] via-[#FFF1F4] to-[#FFE9EE] border border-[#FBD5DC] p-4 sm:p-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                  <div className="lg:col-span-7 space-y-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-md bg-white border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold uppercase tracking-wider">
                        {isMultilingual ? activeLanguage.name : `JLPT ${activeLevel}`}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md bg-[#C81E45] text-white text-[10px] font-bold">
                        Bộ giáo trình • {selectedSeries.books.length} quyển
                      </span>
                      {selectedSeries.publisher && (
                        <span className="text-xs font-medium text-[#6B7280]">
                          {selectedSeries.publisher}
                        </span>
                      )}
                    </div>

                    <h2 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight leading-snug flex items-center gap-2">
                      <span>{selectedSeries.icon}</span>
                      <span>{selectedSeries.name}</span>
                    </h2>

                    <p className="text-xs sm:text-[13px] text-[#4B5563] leading-relaxed max-w-xl">
                      {selectedSeries.description}
                    </p>

                    <div className="pt-1 max-w-[280px]">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="font-medium text-[#6B7280]">Tiến độ toàn bộ giáo trình</span>
                        <span className="font-bold text-[#C81E45] tabular-nums">
                          {sStats.percentage}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-white/90 overflow-hidden">
                        <div
                          className="h-full bg-[#C81E45] rounded-full transition-all duration-500"
                          style={{ width: `${sStats.percentage}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Right Column: 2x2 Stat Cards */}
                  <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 sm:gap-3">
                    <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                      <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                        {selectedSeries.readyBooks.length} quyển
                      </div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">Kỹ năng trong bộ</div>
                    </div>

                    <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                      <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                        {sStats.completedLessons} / {sStats.totalLessons} bài
                      </div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">Tổng bài học</div>
                    </div>

                    <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                      <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                        {sStats.totalVocab > 0
                          ? `${sStats.totalVocab} từ`
                          : `${sStats.totalKanji} chữ`}
                      </div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">
                        {sStats.totalVocab > 0 ? "Từ vựng trọng tâm" : "Chữ Hán (Kanji)"}
                      </div>
                    </div>

                    <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                      <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                        {sStats.totalGrammar > 0 && sStats.totalKanji > 0
                          ? `${sStats.totalGrammar} NP · ${sStats.totalKanji} Kanji`
                          : sStats.totalGrammar > 0
                          ? `${sStats.totalGrammar} mẫu`
                          : `${sStats.totalKanji} chữ`}
                      </div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">
                        {sStats.totalGrammar > 0 && sStats.totalKanji > 0
                          ? "Ngữ pháp & Hán tự"
                          : sStats.totalGrammar > 0
                          ? "Cấu trúc ngữ pháp"
                          : "Chữ Hán (Kanji)"}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Books inside Series */}
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-3 pb-2 border-b border-[#EAECEF]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-2.5 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold uppercase tracking-wider shrink-0">
                      DANH SÁCH GIÁO TRÌNH TRONG BỘ
                    </span>
                    <h3 className="text-xs sm:text-[13px] font-bold text-[#111827] truncate">
                      Chọn kỹ năng để xem danh sách bài học
                    </h3>
                  </div>
                  <span className="text-[11px] font-medium text-[#9CA3AF] shrink-0">
                    {selectedSeries.readyBooks.length} quyển sẵn sàng
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {selectedSeries.books.map((book) =>
                    renderBookCard(book, selectedSeries.seriesId)
                  )}
                </div>
              </section>
            </div>
          );
        })()
      ) : !isShowingLessonList ? (
        /* ===================================================================== */
        /* LEVEL VIEW: DANH SÁCH GIÁO TRÌNH THEO CẤP ĐỘ                          */
        /* ===================================================================== */
        <div className="space-y-5">
          {/* Level Tabs (N5 / N4 / N3 / N2) for quick switching on mobile & desktop */}
          {!isMultilingual && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {JLPT_LEVEL_ORDER.map((lvl) => {
                const isActive = activeLevel === lvl;
                const st = levelStatsMap[lvl];
                const readyCount = st?.readyBookCount ?? 0;
                return (
                  <Link
                    key={lvl}
                    href={getLevelHref(lvl)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap border inline-flex items-center gap-2 shrink-0 ${
                      isActive
                        ? "bg-[#C81E45] text-white border-[#C81E45] shadow-2xs"
                        : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                    }`}
                  >
                    <span>JLPT {lvl}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                        isActive
                          ? "bg-white/20 text-white"
                          : "bg-[#F3F4F6] text-[#6B7280]"
                      }`}
                    >
                      {readyCount} sách
                    </span>
                  </Link>
                );
              })}
            </div>
          )}

          {/* Level Summary Hero Card */}
          <div className="rounded-2xl bg-gradient-to-r from-[#FFF6F8] via-[#FFF1F4] to-[#FFE9EE] border border-[#FBD5DC] p-4 sm:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-md bg-white border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold uppercase tracking-wider">
                    {isMultilingual ? activeLanguage.name : `JLPT ${activeLevel}`}
                  </span>
                  <span className="text-xs font-medium text-[#6B7280]">
                    {readyBooks.length > 0
                      ? `${readyBooks.length} giáo trình sẵn sàng`
                      : "Đang cập nhật giáo trình"}
                  </span>
                </div>

                <h2 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight leading-snug">
                  {isMultilingual
                    ? activeGroup.title
                    : `${activeLevel} — ${activeLevelMeta.title}`}
                </h2>

                <p className="text-xs sm:text-[13px] text-[#4B5563] leading-relaxed max-w-xl">
                  {isMultilingual ? activeGroup.description : activeLevelMeta.description}
                </p>

                {readyBooks.length > 0 && (
                  <div className="pt-1 max-w-[260px]">
                    <div className="flex items-center justify-between text-[11px] mb-1">
                      <span className="font-medium text-[#6B7280]">Tiến độ cấp độ {activeLevel}</span>
                      <span className="font-bold text-[#C81E45] tabular-nums">
                        {activeLevelStats.percentage}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-white/90 overflow-hidden">
                      <div
                        className="h-full bg-[#C81E45] rounded-full transition-all duration-500"
                        style={{ width: `${activeLevelStats.percentage}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Level Summary 2x2 Stat Cards */}
              {readyBooks.length > 0 ? (
                <div className="lg:col-span-5 grid grid-cols-2 gap-2.5 sm:gap-3">
                  <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                    <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                      {readyBooks.length} giáo trình
                    </div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5">Sẵn sàng học ngay</div>
                  </div>

                  <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                    <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                      {activeLevelStats.completedLessons} / {activeLevelStats.totalLessons} bài
                    </div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5">Tiến độ bài học</div>
                  </div>

                  <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                    <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                      {activeLevelStats.totalVocab} từ
                    </div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5">Từ vựng trọng tâm</div>
                  </div>

                  <div className="bg-white/95 rounded-xl px-4 py-3 border border-white shadow-2xs">
                    <div className="text-sm sm:text-base font-bold text-[#111827] tabular-nums">
                      {activeLevelStats.totalGrammar > 0
                        ? `${activeLevelStats.totalGrammar} mẫu`
                        : !isMultilingual && activeLevelStats.totalKanji > 0
                        ? `${activeLevelStats.totalKanji} chữ`
                        : `${activeLevelStats.totalLessons} bài`}
                    </div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5">
                      {activeLevelStats.totalGrammar > 0
                        ? "Cấu trúc ngữ pháp"
                        : !isMultilingual && activeLevelStats.totalKanji > 0
                        ? "Chữ Hán (Kanji)"
                        : "Tổng bài thực hành"}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="lg:col-span-5 bg-white/95 rounded-xl p-5 border border-white shadow-2xs text-center space-y-1.5">
                  <span className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[11px] font-bold">
                    Sắp ra mắt
                  </span>
                  <div className="text-sm font-bold text-[#111827] pt-1">
                    {isMultilingual ? activeGroup.title : `Giáo trình JLPT ${activeLevel}`}
                  </div>
                  <p className="text-xs text-[#6B7280] leading-relaxed">
                    Dữ liệu giáo trình đang được biên soạn và sẽ sớm ra mắt.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Curriculum List Section */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-3 pb-2 border-b border-[#EAECEF]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-2.5 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold uppercase tracking-wider shrink-0">
                  DANH SÁCH GIÁO TRÌNH
                </span>
                <h3 className="text-xs sm:text-[13px] font-bold text-[#111827] truncate">
                  Chọn giáo trình để xem danh sách bài học
                </h3>
              </div>
              <span className="text-[11px] font-medium text-[#9CA3AF] shrink-0">
                {readyBooks.length} sẵn sàng
                {upcomingBooks.length > 0 ? ` · ${upcomingBooks.length} sắp ra mắt` : ""}
              </span>
            </div>

            {sortedBooks.length === 0 ? (
              <div className="bg-white rounded-2xl p-10 text-center border border-[#EAECEF] space-y-2">
                <p className="text-sm font-semibold text-[#111827]">
                  Chưa có giáo trình nào ở cấp độ này
                </p>
                <p className="text-xs text-[#6B7280]">
                  Nội dung đang được chuẩn hóa và sẽ sớm ra mắt.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {levelDisplayItems.map((item) => {
                  if (item.kind === "book") {
                    return renderBookCard(item.book);
                  }

                  const { series } = item;
                  const sStats = seriesStatsMap[series.seriesId] || {
                    ...computeLessonsStats([]),
                    readingLessonCount: 0,
                  };
                  const seriesStatus =
                    sStats.percentage === 100
                      ? {
                          label: "Hoàn thành",
                          cls: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
                        }
                      : sStats.percentage > 0 || sStats.completedLessons > 0
                      ? {
                          label: "Đang học",
                          cls: "bg-amber-50 text-amber-700 border-amber-200/80",
                        }
                      : {
                          label: `${series.books.length} quyển`,
                          cls: "bg-[#FFF1F3] text-[#C81E45] border-[#FBD5DC]",
                        };

                  return (
                    <Link
                      key={series.seriesId}
                      href={getSeriesHref(series.seriesId)}
                      className="group bg-gradient-to-br from-white via-white to-[#FFF7F9] rounded-2xl p-5 border border-[#FBD5DC]/80 hover:border-[#C81E45] hover:shadow-md transition-all flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        {/* Top Row: Icon + Series Badge + Title + Status */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <div className="w-11 h-11 rounded-xl bg-[#C81E45] text-white flex items-center justify-center text-xl shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                              {series.icon}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="px-2 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold uppercase tracking-wider">
                                  Bộ giáo trình
                                </span>
                                {series.publisher && (
                                  <span className="text-[11px] text-[#6B7280]">{series.publisher}</span>
                                )}
                              </div>
                              <h4 className="text-sm sm:text-[15px] font-bold text-[#111827] group-hover:text-[#C81E45] transition-colors leading-snug mt-1">
                                {series.name}
                              </h4>
                            </div>
                          </div>

                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${seriesStatus.cls}`}
                          >
                            {seriesStatus.label}
                          </span>
                        </div>

                        {/* Description */}
                        <p className="text-xs text-[#4B5563] leading-relaxed line-clamp-2">
                          {series.description}
                        </p>

                        {/* Skill Pills for each volume inside the Series */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {series.books.map((vol) => (
                            <span
                              key={vol.id}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#FBD5DC]/90 text-[11px] font-semibold text-[#374151]"
                            >
                              <span>{vol.icon || "📘"}</span>
                              <span>{vol.skillLabel || vol.tag || vol.name}</span>
                            </span>
                          ))}
                        </div>

                        {/* Combined Metadata Chips */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563] tabular-nums">
                            <strong className="text-[#111827]">{sStats.totalLessons}</strong> bài học
                          </span>
                          {sStats.totalVocab > 0 && (
                            <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563] tabular-nums">
                              <strong className="text-[#111827]">{sStats.totalVocab}</strong> từ vựng
                            </span>
                          )}
                          {sStats.totalGrammar > 0 && (
                            <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563] tabular-nums">
                              <strong className="text-[#111827]">{sStats.totalGrammar}</strong> ngữ pháp
                            </span>
                          )}
                          {!isMultilingual && sStats.totalKanji > 0 && (
                            <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563] tabular-nums">
                              <strong className="text-[#111827]">{sStats.totalKanji}</strong> Kanji
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Bottom Row: Combined Progress Bar + Enter Series CTA */}
                      <div className="flex items-end justify-between gap-4 pt-2 border-t border-[#FBD5DC]/50">
                        <div className="flex-1 max-w-[240px]">
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className="text-[#6B7280] font-medium tabular-nums">
                              {sStats.completedLessons}/{sStats.totalLessons} bài hoàn thành
                            </span>
                            <span className="font-bold text-[#111827] tabular-nums">
                              {sStats.percentage}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-[#F1F3F5] overflow-hidden">
                            <div
                              className="h-full bg-[#C81E45] rounded-full transition-all duration-300"
                              style={{ width: `${sStats.percentage}%` }}
                            />
                          </div>
                        </div>

                        <span className="px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 bg-[#C81E45] group-hover:bg-[#A61738] text-white">
                          Xem {series.books.length} giáo trình →
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* ===================================================================== */
        /* BOOK DETAIL VIEW: DANH SÁCH BÀI HỌC TRONG GIÁO TRÌNH                  */
        /* ===================================================================== */
        <div className="space-y-5">
          {/* Back to Series (or Level) + 3-level Breadcrumb */}
          {availableBooks.length > 0 && (
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <Link
                href={
                  parentSeriesOfSelectedBook
                    ? getSeriesHref(parentSeriesOfSelectedBook.seriesId)
                    : getLevelHref(activeLevel)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#FFF1F3] text-[#4B5563] hover:text-[#C81E45] border border-[#EAECEF] hover:border-[#FBD5DC] text-xs font-semibold transition-colors"
              >
                <span>←</span>
                <span>
                  {parentSeriesOfSelectedBook
                    ? parentSeriesOfSelectedBook.name
                    : `Danh sách giáo trình ${isMultilingual ? activeLanguage.name : `JLPT ${activeLevel}`}`}
                </span>
              </Link>

              <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#9CA3AF] min-w-0">
                <Link
                  href={getLevelHref(activeLevel)}
                  className="hover:text-[#C81E45] transition-colors shrink-0"
                >
                  {isMultilingual ? activeLanguage.name : `JLPT ${activeLevel}`}
                </Link>
                {parentSeriesOfSelectedBook && (
                  <>
                    <span>/</span>
                    <Link
                      href={getSeriesHref(parentSeriesOfSelectedBook.seriesId)}
                      className="hover:text-[#C81E45] transition-colors truncate max-w-[220px]"
                    >
                      {parentSeriesOfSelectedBook.name}
                    </Link>
                  </>
                )}
                <span>/</span>
                <span className="font-semibold text-[#4B5563] truncate max-w-[280px]">
                  {selectedBook?.name}
                </span>
              </div>
            </div>
          )}

          {/* Active Book Blush Hero Card + 2x2 White Stat Cards */}
          <div className="rounded-2xl bg-gradient-to-r from-[#FFF6F8] via-[#FFF1F4] to-[#FFE9EE] border border-[#FBD5DC] p-4 sm:p-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              {/* Left Column: Book Info + CTA + Progress */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-md bg-white border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold uppercase tracking-wider">
                    {isMultilingual ? activeLanguage.name : `JLPT ${activeLevel}`}
                  </span>
                  {selectedBook?.tag && (
                    <span className="px-2.5 py-0.5 rounded-md bg-white/80 border border-[#FBD5DC]/70 text-[#4B5563] text-[10px] font-semibold">
                      {selectedBook.tag}
                    </span>
                  )}
                  {isSelectedBookUpdating && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[10px] font-bold">
                      Sắp ra mắt
                    </span>
                  )}
                  {selectedBook?.publisher && (
                    <span className="text-xs font-medium text-[#6B7280]">
                      {selectedBook.publisher}
                    </span>
                  )}
                </div>

                <h2 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight leading-snug flex items-center gap-2">
                  {selectedBook?.icon && <span>{selectedBook.icon}</span>}
                  <span>{selectedBook?.name || activeGroup.title}</span>
                </h2>

                <p className="text-xs sm:text-[13px] text-[#4B5563] leading-relaxed max-w-xl">
                  {selectedBook?.description || activeLevelMeta.description}
                </p>

                {/* CTA + Book Completion Bar */}
                {!isSelectedBookUpdating && nextLessonItem && (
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
                        <span className="font-medium text-[#6B7280]">Hoàn thành giáo trình</span>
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
              {isSelectedBookUpdating ? (
                <div className="lg:col-span-5 bg-white/95 rounded-xl p-5 border border-white shadow-2xs text-center space-y-1.5">
                  <span className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[11px] font-bold">
                    Sắp ra mắt
                  </span>
                  <div className="text-sm font-bold text-[#111827] pt-1">
                    {selectedBook?.name || `Giáo trình ${activeLevel}`}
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

          {/* Search Input + Status Filter Pills */}
          {!isSelectedBookUpdating && (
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

          {/* Chapter-Grouped 2-Column Lesson Cards */}
          {isSelectedBookUpdating ? (
            <div className="bg-white rounded-2xl p-8 sm:p-10 text-center border border-dashed border-[#E5E7EB] space-y-3">
              <span className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-[11px] font-bold">
                Sắp ra mắt
              </span>
              <h3 className="text-base font-bold text-[#111827]">
                Giáo trình {selectedBook?.name || activeLevel} sắp ra mắt
              </h3>
              <p className="text-xs text-[#6B7280] max-w-lg mx-auto leading-relaxed">
                Nội dung bài học, từ vựng và ngữ pháp của giáo trình này đang được biên soạn chuẩn theo sách gốc và sẽ sớm ra mắt.
              </p>
              <div className="pt-1">
                <Link
                  href={getLevelHref(activeLevel)}
                  className="inline-block px-4 py-2 bg-[#C81E45] hover:bg-[#A61738] text-white rounded-xl text-xs font-semibold transition-colors"
                >
                  ← Quay lại danh sách giáo trình {activeLevel}
                </Link>
              </div>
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
                            {item.vocabCount > 0 && (
                              <span
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium tabular-nums ${
                                  item.learnedVocabCount >= item.vocabCount
                                    ? "bg-emerald-50 border-emerald-200/80 text-emerald-700"
                                    : "bg-[#F8F9FA] border-[#F1F3F5] text-[#4B5563]"
                                }`}
                              >
                                Từ vựng:{" "}
                                <strong className={item.learnedVocabCount >= item.vocabCount ? "text-emerald-700" : "text-[#111827]"}>
                                  {item.learnedVocabCount}/{item.vocabCount}
                                </strong>
                              </span>
                            )}
                            {item.grammarCount > 0 && (
                              <span
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium tabular-nums ${
                                  item.learnedGrammarCount >= item.grammarCount
                                    ? "bg-emerald-50 border-emerald-200/80 text-emerald-700"
                                    : "bg-[#F8F9FA] border-[#F1F3F5] text-[#4B5563]"
                                }`}
                              >
                                Ngữ pháp:{" "}
                                <strong className={item.learnedGrammarCount >= item.grammarCount ? "text-emerald-700" : "text-[#111827]"}>
                                  {item.learnedGrammarCount}/{item.grammarCount}
                                </strong>
                              </span>
                            )}
                            {!isMultilingual && item.kanjiCount > 0 && (
                              <span
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium tabular-nums ${
                                  item.learnedKanjiCount >= item.kanjiCount
                                    ? "bg-emerald-50 border-emerald-200/80 text-emerald-700"
                                    : "bg-[#F8F9FA] border-[#F1F3F5] text-[#4B5563]"
                                }`}
                              >
                                Kanji:{" "}
                                <strong className={item.learnedKanjiCount >= item.kanjiCount ? "text-emerald-700" : "text-[#111827]"}>
                                  {item.learnedKanjiCount}/{item.kanjiCount}
                                </strong>
                              </span>
                            )}
                            {item.hasExerciseSection && (
                              <span
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                                  item.isExercisePassed
                                    ? "bg-emerald-50 border-emerald-200/80 text-emerald-700"
                                    : "bg-[#F8F9FA] border-[#F1F3F5] text-[#4B5563]"
                                }`}
                              >
                                Bài tập:{" "}
                                <strong className={item.isExercisePassed ? "text-emerald-700" : "text-[#111827]"}>
                                  {item.isExercisePassed ? "Đạt" : "Chưa đạt"}
                                </strong>
                              </span>
                            )}
                            {item.hasTestSection && (
                              <span
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                                  item.isTestPassed
                                    ? "bg-emerald-50 border-emerald-200/80 text-emerald-700"
                                    : "bg-[#F8F9FA] border-[#F1F3F5] text-[#4B5563]"
                                }`}
                              >
                                Kiểm tra:{" "}
                                <strong className={item.isTestPassed ? "text-emerald-700" : "text-[#111827]"}>
                                  {item.isTestPassed ? "Đạt" : "Chưa đạt"}
                                </strong>
                              </span>
                            )}
                            <span className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] border border-[#F1F3F5] text-[11px] font-medium text-[#4B5563]">
                              Hoàn thành: <strong className="text-[#111827]">{item.totalLearned}/{item.totalItems}</strong>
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

          {/* End-of-Curriculum JLPT Final Test (Locked until 100% completion) */}
          {!isMultilingual && selectedBook && activeLessonsRaw.length > 0 && (
            <CurriculumFinalTestCard
              book={selectedBook}
              bookPercentage={currentBookStats.percentage}
              completedLessonsCount={currentBookStats.completedLessons}
              totalLessonsCount={activeLessonsRaw.length}
              nextLessonHref={
                nextLessonItem ? `/curriculum/${nextLessonItem.lesson.id}` : undefined
              }
              nextLessonName={nextLessonItem?.lesson.name}
            />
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

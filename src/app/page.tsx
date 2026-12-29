"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useNotebooks } from "@/hooks/useNotebooks";
import { useProgress } from "@/hooks/useProgress";
import { useGrammarProgress } from "@/hooks/useGrammarProgress";
import { useKanjiProgress } from "@/hooks/useKanjiProgress";
import { useExerciseProgress } from "@/hooks/useExerciseProgress";
import { useAuth } from "@/context/AuthContext";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { getCurriculumRepository } from "@/lib/repositories";
import { useHiddenCurriculums } from "@/hooks/useHiddenCurriculums";
import { CurriculumLevelGroup } from "@/lib/repositories/types";
import { computeLessonProgress, computeLessonsCollectionStats } from "@/lib/curriculumProgress";
import LanguageLandingPage from "@/components/LanguageLandingPage";
import {
  SearchIcon,
  ShuffleIcon,
  FileTextIcon,
  GlobeIcon,
  VolumeIcon,
  BookOpenIcon,
  StarIcon,
  BookmarkIcon,
  RefreshIcon,
} from "@/components/NavIcons";

interface DailyWordItem {
  word: string;
  reading?: string;
  romaji?: string;
  meta: string;
  meaning: string;
  ttsLang: string;
  notebookId: string;
  notebookName: string;
}

interface ActiveLessonSummary {
  title: string;
  href: string;
  percent: number;
  learned: number;
  total: number;
}

export default function HomePage() {
  const { notebooks, allNotebooks } = useNotebooks();
  const { progress } = useProgress();
  const { progress: grammarProgress } = useGrammarProgress();
  const { progress: kanjiProgress } = useKanjiProgress();
  const { progress: exerciseProgress } = useExerciseProgress();
  const { user, isAuthenticated, openAuthModal } = useAuth();
  const { activeLanguage, isLanguageChosen } = useLanguageSetting();
  const { isCurriculumHidden } = useHiddenCurriculums();
  const [rawCurriculumGroups, setRawCurriculumGroups] = useState<CurriculumLevelGroup[]>([]);
  const [dailyWordIndex, setDailyWordIndex] = useState<number>(0);

  // Load real curriculum repository data for the active language
  useEffect(() => {
    if (!isLanguageChosen) return;
    let mounted = true;
    async function loadGroups() {
      try {
        const repo = getCurriculumRepository();
        const groups = await repo.getCurriculums(activeLanguage.code);
        if (mounted) {
          setRawCurriculumGroups(Array.isArray(groups) ? groups : []);
        }
      } catch {
        if (mounted) setRawCurriculumGroups([]);
      }
    }
    loadGroups();
    return () => {
      mounted = false;
    };
  }, [activeLanguage.code, isLanguageChosen]);

  const curriculumGroups = useMemo(() => {
    return rawCurriculumGroups.map((g) => {
      if (!g.books || g.books.length === 0) return g;
      const visibleBooks = g.books.filter((b) => !isCurriculumHidden(b.id));
      if (visibleBooks.length === g.books.length) return g;
      return {
        ...g,
        books: visibleBooks,
        lessons: visibleBooks.flatMap((b) => b.lessons || []),
      };
    });
  }, [rawCurriculumGroups, isCurriculumHidden]);

  // Compute daily learned progress strictly for the active language using local calendar date
  const DAILY_TARGET = 20;
  const { learnedToday, dailyPercent } = useMemo(() => {
    if (!isAuthenticated) {
      return { learnedToday: 0, dailyPercent: 0 };
    }
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

    const activeVocabIds = new Set<string>();
    for (const nb of notebooks) {
      for (const v of nb.vocabulary || []) {
        if (v?.id) activeVocabIds.add(v.id);
      }
    }
    for (const group of curriculumGroups) {
      for (const book of group.books || []) {
        for (const lesson of book.lessons || []) {
          for (const v of lesson.vocabulary || []) {
            if (v?.id) activeVocabIds.add(v.id);
          }
        }
      }
      for (const lesson of group.lessons || []) {
        for (const v of lesson.vocabulary || []) {
          if (v?.id) activeVocabIds.add(v.id);
        }
      }
    }

    let count = 0;
    for (const [id, item] of Object.entries(progress)) {
      if (!item?.learned || !item.learnedAt) continue;
      if (!activeVocabIds.has(id)) continue;
      const d = new Date(item.learnedAt);
      if (Number.isNaN(d.getTime())) continue;
      const itemKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (itemKey === todayKey) {
        count++;
      }
    }
    const pct = Math.min(100, Math.round((count / DAILY_TARGET) * 100));
    return { learnedToday: count, dailyPercent: pct };
  }, [progress, isAuthenticated, notebooks, curriculumGroups]);

  // Resolve current in-progress lesson directly from loaded curriculumGroups (no duplicate JSON fetch)
  const inProgressLesson = useMemo<ActiveLessonSummary | null>(() => {
    if (!isLanguageChosen || !isAuthenticated || !user || curriculumGroups.length === 0) {
      return null;
    }

    let bestMatch: (ActiveLessonSummary & { latestLearnedAt: number }) | null = null;

    for (const group of curriculumGroups) {
      for (const book of group.books || []) {
        for (const lesson of book.lessons || []) {
          const summary = computeLessonProgress(
            lesson,
            progress,
            grammarProgress,
            kanjiProgress,
            exerciseProgress
          );
          if (summary.status !== "in_progress") continue;

          let latestLearnedAt = 0;
          for (const v of lesson.vocabulary || []) {
            const p = progress[v.id];
            if (p?.learned && p.learnedAt) {
              const ts = Date.parse(p.learnedAt);
              if (!Number.isNaN(ts) && ts > latestLearnedAt) latestLearnedAt = ts;
            }
          }
          for (const g of lesson.grammarPoints || []) {
            const p = grammarProgress[g.id];
            if (p?.learned && p.learnedAt) {
              const ts = Date.parse(p.learnedAt);
              if (!Number.isNaN(ts) && ts > latestLearnedAt) latestLearnedAt = ts;
            }
          }
          for (const k of lesson.kanjiItems || []) {
            const p = kanjiProgress[k.id];
            if (p?.learned && p.learnedAt) {
              const ts = Date.parse(p.learnedAt);
              if (!Number.isNaN(ts) && ts > latestLearnedAt) latestLearnedAt = ts;
            }
          }
          const exProg = exerciseProgress[lesson.id];
          if (exProg?.passed && exProg.passedAt) {
            const ts = Date.parse(exProg.passedAt);
            if (!Number.isNaN(ts) && ts > latestLearnedAt) latestLearnedAt = ts;
          }

          if (!bestMatch || latestLearnedAt > bestMatch.latestLearnedAt) {
            bestMatch = {
              title: `${lesson.name} · ${book.name}`,
              href: `/curriculum/${lesson.id}`,
              percent: summary.percentage,
              learned: summary.totalLearned,
              total: summary.totalItems,
              latestLearnedAt,
            };
          }
        }
      }
    }

    if (!bestMatch) return null;
    return {
      title: bestMatch.title,
      href: bestMatch.href,
      percent: bestMatch.percent,
      learned: bestMatch.learned,
      total: bestMatch.total,
    };
  }, [curriculumGroups, isLanguageChosen, isAuthenticated, user, progress, grammarProgress, kanjiProgress, exerciseProgress]);

  const resolveTtsLang = (langCode?: string) => {
    if (langCode === "en") return "en-US";
    if (langCode === "de") return "de-DE";
    if (langCode === "ko") return "ko-KR";
    if (langCode === "zh") return "zh-CN";
    return "ja-JP";
  };

  // Build Word of the Day pool from the active language's notebooks
  const dailyWordPool = useMemo<DailyWordItem[]>(() => {
    if (!isAuthenticated) return [];
    const activeNotebookWords: DailyWordItem[] = [];

    for (const nb of notebooks) {
      const nbTtsLang = resolveTtsLang(nb.lang || activeLanguage.code);
      for (const v of nb.vocabulary || []) {
        const mainWord = (v.kanji || v.hiragana || "").trim();
        if (!mainWord) continue;

        const reading =
          v.kanji && v.hiragana && v.kanji.trim() !== v.hiragana.trim()
            ? v.hiragana.trim()
            : undefined;

        const metaParts: string[] = [];
        if (v.wordType) metaParts.push(v.wordType);
        if (v.onyomi) metaParts.push(`Hán Việt: ${v.onyomi}`);
        if (v.phonetic && v.phonetic !== reading) metaParts.push(v.phonetic);

        activeNotebookWords.push({
          word: mainWord,
          reading,
          meta: metaParts.join(" · ") || `Sổ tay: ${nb.name}`,
          meaning: v.meaning || "Chưa có nghĩa",
          ttsLang: nbTtsLang,
          notebookId: nb.id,
          notebookName: nb.name,
        });
      }
    }

    return activeNotebookWords;
  }, [isAuthenticated, notebooks, activeLanguage.code]);

  // Pick a random word whenever the notebook pool loads or changes
  useEffect(() => {
    if (dailyWordPool.length === 0) {
      setDailyWordIndex(0);
      return;
    }
    setDailyWordIndex(Math.floor(Math.random() * dailyWordPool.length));
  }, [dailyWordPool.length]);

  const pickRandomDailyWord = () => {
    if (dailyWordPool.length <= 1) return;
    setDailyWordIndex((prev) => {
      let next = Math.floor(Math.random() * dailyWordPool.length);
      if (next === prev) {
        next = (prev + 1) % dailyWordPool.length;
      }
      return next;
    });
  };

  // Real roadmap level cards built directly from curriculum repository data
  const realLevelCards = useMemo(() => {
    return curriculumGroups
      .filter((g) => (g.lessons?.length || 0) > 0 || (g.books?.some((b) => (b.lessons?.length || 0) > 0)))
      .map((group) => {
        const primaryBook = group.books?.[0];
        const lessons = primaryBook?.lessons?.length ? primaryBook.lessons : group.lessons || [];
        const stats = computeLessonsCollectionStats(
          lessons,
          isAuthenticated ? progress : {},
          isAuthenticated ? grammarProgress : {},
          isAuthenticated ? kanjiProgress : {},
          isAuthenticated ? exerciseProgress : {}
        );

        const descParts = [`${lessons.length} bài học`];
        if (stats.totalVocab > 0) descParts.push(`${stats.totalVocab} từ vựng`);
        if (stats.totalGrammar > 0) descParts.push(`${stats.totalGrammar} ngữ pháp`);
        if (stats.totalKanji > 0) descParts.push(`${stats.totalKanji} Kanji`);

        return {
          level: group.level,
          title: primaryBook?.name || group.title,
          desc: descParts.join(" · "),
          percent: stats.percentage,
        };
      });
  }, [curriculumGroups, isAuthenticated, progress, grammarProgress, kanjiProgress, exerciseProgress]);

  // Show the language-agnostic landing page for first-time / no-language-set users
  if (!isLanguageChosen) {
    return <LanguageLandingPage />;
  }

  // Random word from all user notebooks (null if notebooks empty / logged out)
  const dailyWord =
    dailyWordPool.length > 0
      ? dailyWordPool[dailyWordIndex % dailyWordPool.length]
      : null;

  const speakWord = (text: string, lang: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  };

  const levelBadgeText =
    activeLanguage.code === "en"
      ? "IELTS 7.0 · Lộ trình Tiếng Anh"
      : activeLanguage.code === "de"
      ? "Goethe A1–B2 · Lộ trình Tiếng Đức"
      : activeLanguage.code === "ko"
      ? "TOPIK I–II · Lộ trình Tiếng Hàn"
      : activeLanguage.code === "zh"
      ? "HSK 1–6 · Lộ trình Tiếng Trung"
      : "JLPT N5–N2 · Lộ trình Tiếng Nhật";

  // Progress Ring geometry
  const ringRadius = 32;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (dailyPercent / 100) * ringCircumference;
  const remainingToday = Math.max(0, DAILY_TARGET - learnedToday);

  return (
    <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
      {/* Row 1: Top Bento Grid (Hero Welcome + Word of the Day) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Left: Hero Welcome Card (Unified LearnD Blush Editorial Style) */}
        <div className="lg:col-span-7 rounded-2xl bg-gradient-to-r from-[#FFF6F8] via-[#FFF1F4] to-[#FFE9EE] border border-[#FBD5DC] p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5">
          <div className="flex items-start justify-between gap-3 sm:gap-4">
            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-white border border-[#FBD5DC] text-[#C81E45] text-[10px] sm:text-[11px] font-bold">
                {levelBadgeText}
              </span>
              <h1 className="text-lg sm:text-2xl font-bold text-[#111827] tracking-tight mt-2.5 sm:mt-3">
                Xin chào, {user ? (user.displayName || user.username) : "Học viên"}!
              </h1>
              <p className="text-xs sm:text-[13px] text-[#4B5563] mt-1.5 leading-relaxed max-w-md">
                {!isAuthenticated
                  ? "Đăng nhập tài khoản LearnD để theo dõi tiến độ học hằng ngày, lưu sổ tay từ vựng và đồng bộ trên mọi thiết bị."
                  : remainingToday > 0
                  ? `Hôm nay bạn đã ôn ${learnedToday} từ. Hoàn thành thêm ${remainingToday} từ nữa để đạt mục tiêu ngày và giữ vững chuỗi streak.`
                  : `Xuất sắc! Bạn đã hoàn thành mục tiêu ${DAILY_TARGET} từ hôm nay và duy trì chuỗi streak học tập.`}
              </p>
            </div>

            {/* Circular Daily Goal Ring */}
            {isAuthenticated && (
              <div className="relative w-[84px] h-[84px] shrink-0 hidden xs:flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 80 80">
                  <circle
                    cx="40"
                    cy="40"
                    r={ringRadius}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="6.5"
                  />
                  <circle
                    cx="40"
                    cy="40"
                    r={ringRadius}
                    fill="none"
                    stroke="#C81E45"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-sm font-bold text-[#111827] leading-none">{dailyPercent}%</span>
                  <span className="text-[10px] font-medium text-[#6B7280] mt-1 leading-none">
                    {learnedToday}/{DAILY_TARGET} từ
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isAuthenticated ? (
              <>
                <Link
                  href="/flashcard/all"
                  className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs sm:text-[13px] font-semibold transition-colors"
                >
                  Ôn Flashcard ngay
                </Link>
                <Link
                  href="/curriculum"
                  className="px-5 py-2.5 rounded-xl bg-white hover:bg-gray-50 text-[#374151] border border-[#FBD5DC] text-xs sm:text-[13px] font-semibold transition-colors"
                >
                  Tiếp tục giáo trình
                </Link>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => openAuthModal("Đăng nhập để lưu từ vựng, ôn Flashcard và theo dõi tiến độ cá nhân")}
                  className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs sm:text-[13px] font-semibold transition-colors cursor-pointer"
                >
                  Đăng nhập / Đăng ký
                </button>
                <Link
                  href="/curriculum"
                  className="px-5 py-2.5 rounded-xl bg-white hover:bg-gray-50 text-[#374151] border border-[#FBD5DC] text-xs sm:text-[13px] font-semibold transition-colors"
                >
                  Xem giáo trình
                </Link>
              </>
            )}
          </div>
        </div>

        {/* Right: Word of the Day Card (100% Real Data from User's Notebooks) */}
        <div className="lg:col-span-5 rounded-2xl bg-white border border-[#EAECEF] p-4 sm:p-6 flex flex-col justify-between gap-3">
          {dailyWord ? (
            <>
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="inline-flex items-center px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10px] sm:text-[11px] font-semibold shrink-0">
                      Từ vựng hôm nay
                    </span>
                    <span className="text-[10px] font-semibold text-[#6B7280] truncate">
                      · Sổ tay
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {dailyWordPool.length > 1 && (
                      <button
                        type="button"
                        onClick={pickRandomDailyWord}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[#E5E7EB] bg-white hover:bg-gray-50 text-[#6B7280] hover:text-[#111827] text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer"
                        title="Chọn ngẫu nhiên từ khác từ tất cả sổ tay"
                      >
                        <RefreshIcon className="w-3 h-3" />
                        <span className="hidden sm:inline">Đổi</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => speakWord(dailyWord.word, dailyWord.ttsLang)}
                      className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl border border-[#E5E7EB] bg-white hover:bg-gray-50 text-[#374151] text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <VolumeIcon className="w-3.5 h-3.5 text-[#6B7280]" />
                      <span>Nghe</span>
                    </button>
                  </div>
                </div>

                {dailyWord.reading && (
                  <div className="text-[11px] font-semibold text-[#C81E45] tracking-wider font-jp">
                    {dailyWord.reading}
                  </div>
                )}
                <div className="text-xl sm:text-[26px] font-bold text-[#111827] font-jp leading-tight mt-0.5">
                  {dailyWord.word}
                </div>
                <div className="text-[11px] text-[#6B7280] mt-1">
                  {dailyWord.meta}
                </div>
                <p className="text-[13px] sm:text-sm font-semibold text-[#C81E45] mt-2">
                  {dailyWord.meaning}
                </p>
              </div>

              <Link
                href={`/notebooks/${dailyWord.notebookId}`}
                className="rounded-xl bg-[#F8F9FA] hover:bg-[#FFF1F3]/60 border border-[#F1F3F5] hover:border-[#FBD5DC] px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Nguồn từ vựng
                  </div>
                  <div className="text-xs font-semibold text-[#111827] truncate mt-0.5">
                    Sổ tay: {dailyWord.notebookName}
                  </div>
                </div>
                <span className="text-xs font-semibold text-[#C81E45] shrink-0">Mở sổ →</span>
              </Link>
            </>
          ) : (
            <div className="flex flex-col justify-between h-full gap-4">
              <div>
                <span className="inline-flex items-center px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10px] sm:text-[11px] font-semibold">
                  Từ vựng hôm nay
                </span>
                <h2 className="text-sm sm:text-base font-bold text-[#111827] mt-3">
                  {!isAuthenticated
                    ? "Từ vựng lấy từ sổ tay cá nhân của bạn"
                    : "Chưa có từ vựng nào trong sổ tay của bạn"}
                </h2>
                <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                  {!isAuthenticated
                    ? "Đăng nhập để lưu từ vựng vào sổ tay và hệ thống sẽ tự động gợi ý ôn tập mỗi ngày."
                    : "Tra cứu từ điển hoặc thêm từ vào sổ tay để hệ thống hiển thị từ cần ôn mỗi ngày tại đây."}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {!isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => openAuthModal("Đăng nhập để xem từ vựng hôm nay từ sổ tay của bạn")}
                    className="px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Đăng nhập ngay
                  </button>
                ) : (
                  <>
                    <Link
                      href="/search"
                      className="px-3.5 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-semibold transition-colors"
                    >
                      Tra từ điển
                    </Link>
                    <Link
                      href="/notebooks"
                      className="px-3.5 py-2 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] text-xs font-semibold transition-colors"
                    >
                      Mở sổ tay →
                    </Link>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: 4 Quick Action Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          href="/search"
          className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#FBD5DC] hover:shadow-xs transition-all flex items-center gap-3.5"
        >
          <div className="w-10 h-10 rounded-xl bg-[#FFF1F3] text-[#C81E45] flex items-center justify-center shrink-0">
            <SearchIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#C81E45] transition-colors truncate">
              Tra từ điển
            </h3>
            <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Tra cứu & lưu từ</p>
          </div>
        </Link>

        {activeLanguage.code === "ja" ? (
          <Link
            href="/conjugation"
            className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#FDE68A] hover:shadow-xs transition-all flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
              <ShuffleIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#B45309] transition-colors truncate">
                Chia 13 thể
              </h3>
              <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Bảng & đố vui</p>
            </div>
          </Link>
        ) : (
          <Link
            href="/practice"
            className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#FDE68A] hover:shadow-xs transition-all flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
              <StarIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#B45309] transition-colors truncate">
                Luyện chuyên sâu
              </h3>
              <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Phản xạ & bài tập</p>
            </div>
          </Link>
        )}

        {activeLanguage.code === "ja" ? (
          <Link
            href="/exam"
            className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#C7D2FE] hover:shadow-xs transition-all flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] text-[#4338CA] flex items-center justify-center shrink-0">
              <FileTextIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#4338CA] transition-colors truncate">
                Luyện thi JLPT
              </h3>
              <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Trắc nghiệm nhanh</p>
            </div>
          </Link>
        ) : (
          <Link
            href="/curriculum"
            className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#C7D2FE] hover:shadow-xs transition-all flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] text-[#4338CA] flex items-center justify-center shrink-0">
              <BookOpenIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#4338CA] transition-colors truncate">
                Giáo trình
              </h3>
              <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Học theo lộ trình</p>
            </div>
          </Link>
        )}

        <Link
          href="/translate"
          className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#A7F3D0] hover:shadow-xs transition-all flex items-center gap-3.5"
        >
          <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] text-[#047857] flex items-center justify-center shrink-0">
            <GlobeIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#047857] transition-colors truncate">
              Dịch văn bản
            </h3>
            <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Song ngữ tức thì</p>
          </div>
        </Link>
      </div>

      {/* Row 3: Continue In-Progress Lesson Card */}
      {inProgressLesson && (
        <div className="bg-white rounded-2xl p-5 border border-[#EAECEF] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#9CA3AF]">
              BÀI HỌC DANG DỞ
            </div>
            <h3 className="text-sm sm:text-[15px] font-bold text-[#111827] mt-1 truncate">
              {inProgressLesson.title}
            </h3>
            <div className="mt-2.5 w-full max-w-sm h-1.5 bg-[#F1F3F5] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#C81E45] rounded-full transition-all duration-500"
                style={{ width: `${inProgressLesson.percent}%` }}
              />
            </div>
          </div>

          <Link
            href={inProgressLesson.href}
            className="px-4 py-2 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] text-xs font-bold transition-colors shrink-0 text-center"
          >
            Học tiếp ({inProgressLesson.percent}%)
          </Link>
        </div>
      )}

      {/* Row 4: Roadmap Levels + Personal Notebooks */}
      <div className={`grid grid-cols-1 ${notebooks.length > 0 ? "lg:grid-cols-12" : ""} gap-5 items-start pt-1`}>
        {/* Left: Roadmap Level Cards */}
        <div className={`${notebooks.length > 0 ? "lg:col-span-8" : "w-full"} space-y-3`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#111827]">
              Lộ trình theo cấp độ · {activeLanguage.name}
            </h2>
            <Link href="/curriculum" className="text-xs font-semibold text-[#C81E45] hover:underline">
              Xem giáo trình →
            </Link>
          </div>

          {realLevelCards.length === 0 ? (
            <div className="bg-white rounded-2xl p-6 border border-[#EAECEF] text-xs text-[#6B7280]">
              Giáo trình {activeLanguage.name} đang được cập nhật dữ liệu.
            </div>
          ) : (
            <div className={`grid grid-cols-1 sm:grid-cols-2 ${notebooks.length > 0 ? "" : "lg:grid-cols-4"} gap-3.5`}>
              {realLevelCards.map((card) => (
                <Link
                  key={card.level}
                  href={`/curriculum?level=${card.level}`}
                  className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#FBD5DC] hover:shadow-xs transition-all flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] text-xs font-bold">
                        {card.level}
                      </span>
                      {isAuthenticated ? (
                        <span className="text-xs text-[#C81E45] font-bold tabular-nums">
                          {card.percent}%
                        </span>
                      ) : (
                        <span className="text-xs text-[#9CA3AF] group-hover:text-[#C81E45] transition-colors font-semibold">
                          Xem →
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-[#111827] text-sm group-hover:text-[#C81E45] transition-colors truncate">
                      {card.title}
                    </h3>
                    <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">{card.desc}</p>
                  </div>

                  {isAuthenticated && (
                    <div className="w-full h-1.5 rounded-full bg-[#F1F3F5] overflow-hidden">
                      <div
                        className="h-full bg-[#C81E45] rounded-full transition-all duration-300"
                        style={{ width: `${card.percent}%` }}
                      />
                    </div>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Right: Personal Notebooks */}
        {notebooks.length > 0 && (
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF]">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-[#111827] text-sm flex items-center gap-2">
                  <BookmarkIcon className="w-4 h-4 text-[#C81E45]" />
                  <span>Sổ tay {activeLanguage.name} ({notebooks.length})</span>
                </h3>
                <Link href="/notebooks" className="text-xs text-[#C81E45] font-semibold hover:underline">
                  Tất cả →
                </Link>
              </div>
              <div className="space-y-2">
                {notebooks.slice(0, 4).map((n) => (
                  <Link
                    key={n.id}
                    href={`/notebooks/${n.id}`}
                    className="p-3 rounded-xl bg-[#F8F9FA] hover:bg-[#FFF1F3]/60 border border-transparent hover:border-[#FBD5DC] transition-all flex items-center justify-between"
                  >
                    <div className="min-w-0">
                      <h4 className="font-semibold text-xs text-[#111827] truncate">{n.name}</h4>
                      <p className="text-[11px] text-[#6B7280] mt-0.5">{n.vocabulary.length} từ vựng</p>
                    </div>
                    <span className="text-xs text-[#C81E45] font-semibold shrink-0 ml-2">Mở →</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

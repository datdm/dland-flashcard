"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { getCurriculumRepository } from "@/lib/repositories";
import { CurriculumLevelGroup, JLPTLevel } from "@/lib/repositories/types";
import { useProgress } from "@/hooks/useProgress";
import { useGrammarProgress } from "@/hooks/useGrammarProgress";
import { useKanjiProgress } from "@/hooks/useKanjiProgress";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import IeltsRoadmapDashboard from "@/components/IeltsRoadmapDashboard";
import BreadcrumbNav from "@/components/BreadcrumbNav";

function CurriculumContent() {
  const searchParams = useSearchParams();
  const urlLevel = searchParams.get("level") as JLPTLevel | null;

  const [groups, setGroups] = useState<CurriculumLevelGroup[]>([]);
  const [activeLevel, setActiveLevel] = useState<JLPTLevel>(urlLevel || "N5");

  useEffect(() => {
    if (urlLevel && (["N5", "N4", "N3", "N2", "N1"] as JLPTLevel[]).includes(urlLevel)) {
      setActiveLevel(urlLevel);
    }
  }, [urlLevel]);
  const [activeBookId, setActiveBookId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [enData, setEnData] = useState<any>(null);
  const { activeLanguage } = useLanguageSetting();
  const { progress } = useProgress();
  const { progress: grammarProgress } = useGrammarProgress();
  const { progress: kanjiProgress } = useKanjiProgress();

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
      if (activeLanguage.code === "de" || activeLanguage.code === "en") {
        setActiveLevel("N5");
      }
      setLoading(false);
    }
    loadData();
  }, [activeLanguage.code]);

  const activeGroup = groups.find((g) => g.level === activeLevel);
  const availableBooks = activeGroup?.books || [];

  // Automatically select first book if activeBookId is not valid for activeGroup
  const currentBook = availableBooks.find((b) => b.id === activeBookId) || availableBooks[0] || null;

  const isMultilingual = activeLanguage.code !== "ja";
  const headerTitle = activeLanguage.code === "de" 
    ? "Kho Giáo Trình Tiếng Đức" 
    : activeLanguage.code === "en" 
    ? "Lộ Trình IELTS 7.0 (12 Tháng / 52 Tuần)" 
    : activeLanguage.code === "ko"
    ? "Kho Giáo Trình Tiếng Hàn"
    : activeLanguage.code === "zh"
    ? "Kho Giáo Trình Tiếng Trung"
    : "Kho Giáo Trình Tiếng Nhật Theo Cấp Độ";
  const headerSubtitle = activeLanguage.code === "de"
    ? "Chọn giáo trình chuẩn CEFR (Netzwerk Neu A1, Schritte International, Aspekte Neu)"
    : activeLanguage.code === "en"
    ? "Luyện thi IELTS 7.0 bài bản: Foundation ➔ Format ➔ Advanced ➔ Mock Test"
    : activeLanguage.code === "ko"
    ? "Lộ trình luyện thi TOPIK & Giao tiếp tiếng Hàn từ sơ cấp đến cao cấp"
    : activeLanguage.code === "zh"
    ? "Lộ trình luyện thi HSK & Giao tiếp tiếng Trung chuẩn"
    : "Học bài bản theo Minna no Nihongo, Genki, Soumatome, Shinkanzen Master, Marugoto & Try!";

  const getLevelStats = (level: JLPTLevel) => {
    const group = groups.find((g) => g.level === level);
    if (!group) return { totalItems: 0, learnedItems: 0, percentage: 0, totalLessons: 0, completedLessons: 0, totalVocab: 0, learnedVocab: 0, totalGrammar: 0, learnedGrammar: 0, totalKanji: 0, learnedKanji: 0 };

    let totalVocab = 0, learnedVocab = 0;
    let totalGrammar = 0, learnedGrammar = 0;
    let totalKanji = 0, learnedKanji = 0;
    let completedLessonsCount = 0;

    group.lessons.forEach((l) => {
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
      if (totalLessonItems > 0 && learnedLessonItems === totalLessonItems) {
        completedLessonsCount++;
      }
    });

    const totalItems = totalVocab + totalGrammar + totalKanji;
    const learnedItems = learnedVocab + learnedGrammar + learnedKanji;
    const percentage = totalItems > 0 ? Math.round((learnedItems / totalItems) * 100) : 0;

    return {
      totalItems,
      learnedItems,
      percentage,
      totalLessons: group.lessons.length,
      completedLessons: completedLessonsCount,
      totalVocab,
      learnedVocab,
      totalGrammar,
      learnedGrammar,
      totalKanji,
      learnedKanji
    };
  };

  const activeLevelStats = useMemo(() => {
    return getLevelStats(activeLevel);
  }, [groups, activeLevel, progress, grammarProgress, kanjiProgress]);

  const currentBookStats = useMemo(() => {
    if (!currentBook) return activeLevelStats;

    let totalVocab = 0, learnedVocab = 0;
    let totalGrammar = 0, learnedGrammar = 0;
    let totalKanji = 0, learnedKanji = 0;
    let completedLessonsCount = 0;

    currentBook.lessons.forEach((l) => {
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
      if (totalLessonItems > 0 && learnedLessonItems === totalLessonItems) {
        completedLessonsCount++;
      }
    });

    const totalItems = totalVocab + totalGrammar + totalKanji;
    const learnedItems = learnedVocab + learnedGrammar + learnedKanji;
    const percentage = totalItems > 0 ? Math.round((learnedItems / totalItems) * 100) : 0;

    return {
      totalItems,
      learnedItems,
      percentage,
      totalLessons: currentBook.lessons.length,
      completedLessons: completedLessonsCount,
      totalVocab,
      learnedVocab,
      totalGrammar,
      learnedGrammar,
      totalKanji,
      learnedKanji
    };
  }, [currentBook, activeLevelStats, progress, grammarProgress, kanjiProgress]);

  return (
    <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
      <BreadcrumbNav items={[{ label: "Giáo trình học" }]} />

      {/* Compact Top Bar: Title + Level Pills + Textbook Tabs */}
      <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-bold text-[#111827] tracking-tight">
                {headerTitle}
              </h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC]">
                {activeLanguage.name}
              </span>
            </div>
            <p className="text-xs text-[#6B7280] mt-0.5 truncate">
              {headerSubtitle}
            </p>
          </div>

          {/* Level Selector Pills (Japanese JLPT) */}
          {!isMultilingual && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              {(["N5", "N4", "N3", "N2", "N1"] as JLPTLevel[]).map((level) => {
                const stats = getLevelStats(level);
                const isActive = activeLevel === level;

                return (
                  <button
                    key={level}
                    type="button"
                    onClick={() => {
                      setActiveLevel(level);
                      const targetGroup = groups.find((g) => g.level === level);
                      if (targetGroup?.books && targetGroup.books.length > 0) {
                        setActiveBookId(targetGroup.books[0].id);
                      }
                    }}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer border ${
                      isActive
                        ? "bg-[#C81E45] text-white border-[#C81E45]"
                        : "bg-white text-[#4B5563] border-[#E5E7EB] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                    }`}
                  >
                    <span>{level}</span>
                    {stats.percentage > 0 && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full ${
                          isActive
                            ? "bg-white/20 text-white"
                            : "bg-[#FFF1F3] text-[#C81E45]"
                        }`}
                      >
                        {stats.percentage}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Compact Textbook Tabs (shown when multiple books exist in level) */}
        {!loading && activeLanguage.code !== "en" && availableBooks.length > 1 && (
          <div className="pt-3 border-t border-[#F1F3F5] flex items-center gap-2 overflow-x-auto no-scrollbar">
            {availableBooks.map((book) => {
              const isSelected = currentBook?.id === book.id;
              const isUpdating = book.status === "updating" || !book.lessons || book.lessons.length === 0;

              return (
                <button
                  key={book.id}
                  type="button"
                  onClick={() => setActiveBookId(book.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap inline-flex items-center gap-2 cursor-pointer border shrink-0 ${
                    isSelected
                      ? "bg-[#FFF1F3] text-[#C81E45] border-[#FBD5DC]"
                      : "bg-[#F8F9FA] text-[#4B5563] border-transparent hover:bg-[#F3F4F6] hover:text-[#111827]"
                  }`}
                >
                  <span className="truncate max-w-[200px]">{book.name}</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                      isUpdating
                        ? "bg-amber-50 text-amber-700"
                        : isSelected
                        ? "bg-white text-[#C81E45]"
                        : "bg-white text-[#6B7280]"
                    }`}
                  >
                    {isUpdating ? "Sắp ra mắt" : `${book.totalLessons} bài`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-[#EAECEF] py-16 text-center text-sm text-[#6B7280] font-medium">
          Đang tải kho bài học...
        </div>
      ) : activeLanguage.code === "en" ? (
        <IeltsRoadmapDashboard
          lessons={enData?.lessons || activeGroup?.lessons || []}
          materials={enData?.materials || []}
          timetable={enData?.weeklyTimetable || []}
          mockTests={enData?.mockTests || []}
        />
      ) : !activeGroup || activeGroup.lessons.length === 0 ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-[#EAECEF] space-y-3">
          <h3 className="text-base font-bold text-[#111827]">
            Giáo trình {activeLanguage.name} đang được biên soạn
          </h3>
          <p className="text-xs text-[#6B7280] max-w-md mx-auto leading-relaxed">
            Dữ liệu bài học, từ vựng và ngữ pháp cho cấp độ này đang được chuẩn hóa.
          </p>
          {activeLanguage.code === "ja" && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setActiveLevel("N2");
                  const n2Group = groups.find((g) => g.level === "N2");
                  if (n2Group?.books && n2Group.books.length > 0) {
                    setActiveBookId(n2Group.books[0].id);
                  }
                }}
                className="px-4 py-2 bg-[#C81E45] hover:bg-[#A61738] text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Chuyển sang cấp độ N2 →
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Single Consolidated Textbook Summary Bar */}
          {currentBook && (
            <div className="bg-white rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 border border-[#EAECEF] flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-[#111827] truncate">
                    {currentBook.name}
                  </h2>
                  {currentBook.tag && currentBook.status !== "updating" && (
                    <span className="px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#6B7280] text-[10px] font-semibold">
                      {currentBook.tag}
                    </span>
                  )}
                </div>
                {currentBook.description && (
                  <p className="text-xs text-[#6B7280] mt-0.5 line-clamp-1">
                    {currentBook.description}
                  </p>
                )}
              </div>

              {currentBook.status !== "updating" && (currentBook.lessons?.length || 0) > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                  <div className="flex items-center gap-3 text-xs text-[#4B5563] font-medium flex-wrap">
                    <span>
                      <strong className="text-[#111827]">{currentBookStats.completedLessons}</strong>/{currentBookStats.totalLessons} bài
                    </span>
                    <span className="text-[#D1D5DB]">·</span>
                    <span>
                      <strong className="text-[#111827]">{currentBookStats.learnedVocab}</strong>/{currentBookStats.totalVocab} từ
                    </span>
                    {currentBookStats.totalGrammar > 0 && (
                      <>
                        <span className="text-[#D1D5DB]">·</span>
                        <span>
                          <strong className="text-[#111827]">{currentBookStats.learnedGrammar}</strong>/{currentBookStats.totalGrammar} ngữ pháp
                        </span>
                      </>
                    )}
                    {!isMultilingual && currentBookStats.totalKanji > 0 && (
                      <>
                        <span className="text-[#D1D5DB]">·</span>
                        <span>
                          <strong className="text-[#111827]">{currentBookStats.learnedKanji}</strong>/{currentBookStats.totalKanji} kanji
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 min-w-[140px]">
                    <div className="flex-1 h-2 bg-[#E5ECF6] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#2563EB] rounded-full transition-all duration-500"
                        style={{ width: `${currentBookStats.percentage}%` }}
                      />
                    </div>
                    <span className="text-xs font-bold text-[#2563EB] tabular-nums w-9 text-right">
                      {currentBookStats.percentage}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Lessons Grid */}
          {currentBook?.status === "updating" || (currentBook?.lessons || []).length === 0 ? (
            <div className="bg-white rounded-2xl p-8 sm:p-10 text-center border border-dashed border-[#E5E7EB] space-y-3">
              <span className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-[11px] font-bold">
                Đang biên soạn nội dung
              </span>
              <h3 className="text-base font-bold text-[#111827]">
                Giáo trình {currentBook?.name} đang được cập nhật
              </h3>
              <p className="text-xs text-[#6B7280] max-w-lg mx-auto leading-relaxed">
                Nội dung bài học, từ vựng và ngữ pháp của {currentBook?.name} đang được chuẩn hóa theo sách gốc và sẽ sớm ra mắt.
              </p>
              {availableBooks.some((b) => b.id !== currentBook?.id && (b.status === "completed" || b.lessons.length > 0)) && (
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
                        Học {completedBook.name} →
                      </button>
                    );
                  })()}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {(currentBook?.lessons || activeGroup.lessons).map((lesson) => {
                const vocabList = lesson.vocabulary || [];
                const grammarList = lesson.grammarPoints || [];
                const kanjiList = lesson.kanjiItems || [];

                const learnedVocab = vocabList.filter((v: any) => progress[v.id]?.learned).length;
                const learnedGrammar = grammarList.filter((g: any) => grammarProgress[g.id]?.learned).length;
                const learnedKanji = kanjiList.filter((k: any) => kanjiProgress[k.id]?.learned).length;

                const totalItems = vocabList.length + grammarList.length + kanjiList.length;
                const totalLearned = learnedVocab + learnedGrammar + learnedKanji;
                const percentage = totalItems > 0 ? Math.round((totalLearned / totalItems) * 100) : 0;
                const isDone = totalItems > 0 && percentage === 100;

                return (
                  <Link
                    key={lesson.id}
                    href={`/curriculum/${lesson.id}`}
                    className={`group bg-white rounded-2xl p-4 border transition-all flex flex-col justify-between gap-3 ${
                      isDone
                        ? "border-emerald-200 bg-emerald-50/20 hover:border-emerald-300"
                        : "border-[#EAECEF] hover:border-[#FBD5DC] hover:shadow-xs"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-[#111827] text-sm group-hover:text-[#C81E45] transition-colors leading-snug">
                          {lesson.name}
                        </h3>
                        {isDone ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0">
                            Hoàn thành
                          </span>
                        ) : percentage > 0 ? (
                          <span className="text-[11px] font-bold text-[#2563EB] shrink-0 tabular-nums">
                            {percentage}%
                          </span>
                        ) : (
                          <span className="text-xs text-[#9CA3AF] group-hover:text-[#C81E45] transition-colors font-semibold shrink-0">
                            Học →
                          </span>
                        )}
                      </div>

                      {lesson.description && (
                        <p className="text-xs text-[#6B7280] mt-1 line-clamp-1">
                          {lesson.description}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center gap-2.5 text-[11px] text-[#6B7280] font-medium flex-wrap">
                        <span>{learnedVocab}/{vocabList.length} từ</span>
                        {grammarList.length > 0 && (
                          <>
                            <span className="text-[#D1D5DB]">·</span>
                            <span>{learnedGrammar}/{grammarList.length} ngữ pháp</span>
                          </>
                        )}
                        {!isMultilingual && kanjiList.length > 0 && (
                          <>
                            <span className="text-[#D1D5DB]">·</span>
                            <span>{learnedKanji}/{kanjiList.length} kanji</span>
                          </>
                        )}
                      </div>

                      {percentage > 0 && (
                        <div className="w-full h-1.5 bg-[#E5ECF6] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isDone ? "bg-emerald-500" : "bg-[#2563EB]"
                            }`}
                            style={{ width: `${percentage}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


export default function CurriculumPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-20 text-[#6B7280] text-sm font-medium">Đang tải giáo trình...</div>}>
      <CurriculumContent />
    </Suspense>
  );
}

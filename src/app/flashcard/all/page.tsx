"use client";

import { useState, useMemo, useEffect } from "react";
import { useCurriculums } from "@/hooks/useCurriculums";
import { useNotebooks } from "@/hooks/useNotebooks";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { useProgress } from "@/hooks/useProgress";
import FlashCardViewer from "@/components/FlashCardViewer";
import Link from "next/link";
import AuthGuard from "@/components/AuthGuard";
import BreadcrumbNav from "@/components/BreadcrumbNav";
import type { Vocabulary } from "@/types";

type SourceFilter = "all" | "all_curriculums" | "all_notebooks" | string;

type TaggedVocabulary = Vocabulary & {
  sourceType: "curriculum" | "notebook";
  sourceName: string;
};

function dedupeVocabulary(items: TaggedVocabulary[]): TaggedVocabulary[] {
  const seen = new Set<string>();
  return items.filter((v) => {
    const key = `${v.kanji || ""}_${v.hiragana || ""}_${v.meaning || ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export default function FlashCardAllPage() {
  const { activeLanguage } = useLanguageSetting();
  const { activeCurriculums: curriculums } = useCurriculums();
  const { notebooks } = useNotebooks();
  const { progress } = useProgress();
  const [source, setSource] = useState<SourceFilter>("all");

  const liveLearnedIds = useMemo(() => {
    const ids = new Set<string>();
    Object.entries(progress).forEach(([id, p]) => {
      if (p?.learned) ids.add(id);
    });
    return ids;
  }, [progress]);

  // Keep current session deck stable if user unmarks a card while reviewing,
  // while automatically including newly synced/learned IDs and resetting on source/language switch.
  const [sessionLearnedIds, setSessionLearnedIds] = useState<Set<string>>(
    () => new Set(liveLearnedIds)
  );

  useEffect(() => {
    setSessionLearnedIds(new Set(liveLearnedIds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, activeLanguage.code]);

  useEffect(() => {
    setSessionLearnedIds((prev) => {
      if (liveLearnedIds.size === 0) {
        return prev.size === 0 ? prev : new Set();
      }
      let hasNew = false;
      liveLearnedIds.forEach((id) => {
        if (!prev.has(id)) hasNew = true;
      });
      if (!hasNew) return prev;
      const next = new Set(prev);
      liveLearnedIds.forEach((id) => next.add(id));
      return next;
    });
  }, [liveLearnedIds]);

  const langNotebooks = useMemo(() => {
    return notebooks.filter((nb) => (nb.lang || "ja") === activeLanguage.code);
  }, [notebooks, activeLanguage.code]);

  // Full pool for realistic quiz distractors even when learned count is small
  const fullDistractorPool = useMemo(() => {
    const curriculumVocab: Vocabulary[] = curriculums.flatMap((c) =>
      c.lessons.flatMap((l) => l.vocabulary || [])
    );
    const notebookVocab: Vocabulary[] = langNotebooks.flatMap(
      (nb) => nb.vocabulary || []
    );
    return [...curriculumVocab, ...notebookVocab];
  }, [curriculums, langNotebooks]);

  const learnedCurriculumEntries = useMemo(() => {
    return curriculums
      .map((c) => {
        const items: TaggedVocabulary[] = c.lessons.flatMap((l) =>
          (l.vocabulary || [])
            .filter((v) => liveLearnedIds.has(v.id))
            .map((v) => ({
              ...v,
              sourceType: "curriculum" as const,
              sourceName: `${c.name} • ${l.name}`,
            }))
        );
        return { curriculum: c, count: items.length };
      })
      .filter((entry) => entry.count > 0);
  }, [curriculums, liveLearnedIds]);

  const learnedNotebookEntries = useMemo(() => {
    return langNotebooks
      .map((nb) => {
        const count = (nb.vocabulary || []).filter((v) =>
          liveLearnedIds.has(v.id)
        ).length;
        return { notebook: nb, count };
      })
      .filter((entry) => entry.count > 0);
  }, [langNotebooks, liveLearnedIds]);

  const totalCurriculumLearnedCount = useMemo(() => {
    const list: TaggedVocabulary[] = curriculums.flatMap((c) =>
      c.lessons.flatMap((l) =>
        (l.vocabulary || [])
          .filter((v) => liveLearnedIds.has(v.id))
          .map((v) => ({
            ...v,
            sourceType: "curriculum" as const,
            sourceName: `${c.name} • ${l.name}`,
          }))
      )
    );
    return dedupeVocabulary(list).length;
  }, [curriculums, liveLearnedIds]);

  const totalNotebookLearnedCount = useMemo(() => {
    const list: TaggedVocabulary[] = langNotebooks.flatMap((nb) =>
      (nb.vocabulary || [])
        .filter((v) => liveLearnedIds.has(v.id))
        .map((v) => ({
          ...v,
          sourceType: "notebook" as const,
          sourceName: `Sổ tay: ${nb.name}`,
        }))
    );
    return dedupeVocabulary(list).length;
  }, [langNotebooks, liveLearnedIds]);

  const totalAllLearnedCount = useMemo(() => {
    const curriculumVocab: TaggedVocabulary[] = curriculums.flatMap((c) =>
      c.lessons.flatMap((l) =>
        (l.vocabulary || [])
          .filter((v) => liveLearnedIds.has(v.id))
          .map((v) => ({
            ...v,
            sourceType: "curriculum" as const,
            sourceName: `${c.name} • ${l.name}`,
          }))
      )
    );
    const notebookVocab: TaggedVocabulary[] = langNotebooks.flatMap((nb) =>
      (nb.vocabulary || [])
        .filter((v) => liveLearnedIds.has(v.id))
        .map((v) => ({
          ...v,
          sourceType: "notebook" as const,
          sourceName: `Sổ tay: ${nb.name}`,
        }))
    );
    return dedupeVocabulary([...curriculumVocab, ...notebookVocab]).length;
  }, [curriculums, langNotebooks, liveLearnedIds]);

  // Reset source to "all" if selected source no longer exists for active language
  useEffect(() => {
    if (
      source === "all" ||
      source === "all_curriculums" ||
      source === "all_notebooks"
    ) {
      return;
    }
    const existsInCurr = curriculums.some((c) => c.id === source);
    const existsInNb = langNotebooks.some((nb) => nb.id === source);
    if (!existsInCurr && !existsInNb) {
      setSource("all");
    }
  }, [source, curriculums, langNotebooks]);

  // Build unlimited list of learned vocabulary for the selected source
  const learnedVocab = useMemo(() => {
    const curriculumVocab: TaggedVocabulary[] = curriculums.flatMap((c) =>
      c.lessons.flatMap((l) =>
        (l.vocabulary || [])
          .filter((v) => sessionLearnedIds.has(v.id))
          .map((v) => ({
            ...v,
            sourceType: "curriculum" as const,
            sourceName: `${c.name} • ${l.name}`,
          }))
      )
    );
    const notebookVocab: TaggedVocabulary[] = langNotebooks.flatMap((nb) =>
      (nb.vocabulary || [])
        .filter((v) => sessionLearnedIds.has(v.id))
        .map((v) => ({
          ...v,
          sourceType: "notebook" as const,
          sourceName: `Sổ tay: ${nb.name}`,
        }))
    );

    if (source === "all") {
      return dedupeVocabulary([...curriculumVocab, ...notebookVocab]);
    }

    if (source === "all_curriculums") {
      return dedupeVocabulary(curriculumVocab);
    }

    if (source === "all_notebooks") {
      return dedupeVocabulary(notebookVocab);
    }

    const curriculum = curriculums.find((c) => c.id === source);
    if (curriculum) {
      return curriculum.lessons.flatMap((l) =>
        (l.vocabulary || [])
          .filter((v) => sessionLearnedIds.has(v.id))
          .map((v) => ({
            ...v,
            sourceType: "curriculum" as const,
            sourceName: `${curriculum.name} • ${l.name}`,
          }))
      );
    }

    const notebook = langNotebooks.find((nb) => nb.id === source);
    if (notebook) {
      return (notebook.vocabulary || [])
        .filter((v) => sessionLearnedIds.has(v.id))
        .map((v) => ({
          ...v,
          sourceType: "notebook" as const,
          sourceName: `Sổ tay: ${notebook.name}`,
        }));
    }

    return [];
  }, [source, curriculums, langNotebooks, sessionLearnedIds]);

  const currentTitle = useMemo(() => {
    if (source === "all") return "Ôn lại từ đã học";
    if (source === "all_curriculums") return "Từ đã học — Tất cả Giáo trình";
    if (source === "all_notebooks") return "Từ đã học — Tất cả Sổ tay";
    return (
      curriculums.find((c) => c.id === source)?.name ||
      langNotebooks.find((nb) => nb.id === source)?.name ||
      "Ôn lại từ đã học"
    );
  }, [source, curriculums, langNotebooks]);

  return (
    <AuthGuard
      featureName="Ôn Tập Flashcard Tổng Hợp"
      description="Đăng nhập để ôn lại toàn bộ từ vựng đã học không giới hạn bằng thẻ lật Flashcard và trắc nghiệm."
    >
      <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 min-h-screen pb-24 space-y-5">
        <BreadcrumbNav items={[{ label: "Ôn Flashcard" }]} />

        {/* Page Title Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight">
                Ôn tập Flashcard tổng hợp
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[11px] font-bold">
                {source === "all"
                  ? `Từ đã học • Không giới hạn (${totalAllLearnedCount} từ)`
                  : `Đang lọc: ${learnedVocab.length} / ${totalAllLearnedCount} từ`}
              </span>
            </div>
            <p className="text-xs sm:text-[13px] text-[#6B7280] mt-0.5">
              Ôn lại toàn bộ từ vựng đã học theo giáo trình hoặc sổ tay cá nhân, không giới hạn số lượng từ mỗi phiên.
            </p>
          </div>
          <Link
            href="/"
            className="self-start sm:self-auto px-3.5 py-1.5 rounded-full bg-white hover:bg-gray-50 text-[#4B5563] hover:text-[#111827] font-semibold text-xs border border-[#EAECEF] transition-colors shrink-0"
          >
            ← Trang chủ
          </Link>
        </div>

        {/* Filter Section */}
        <div className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-100 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2 shrink-0">
            <span>🎯</span> Chọn nguồn từ đã học
          </h2>

          <div className="relative w-full sm:max-w-md">
            <select
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="w-full px-4 py-2.5 bg-gray-50 border border-gray-200 text-gray-700 text-xs font-bold rounded-2xl appearance-none pr-10 focus:outline-hidden focus:border-[#C81E45] focus:ring-2 focus:ring-[#FBD5DC] transition-all cursor-pointer shadow-xs"
            >
              <option value="all">
                🌟 Tất cả từ đã học ({totalAllLearnedCount} từ)
              </option>
              <option value="all_curriculums">
                📚 Từ đã học trong Giáo trình ({totalCurriculumLearnedCount} từ)
              </option>
              <option value="all_notebooks">
                📓 Từ đã học trong Sổ tay ({totalNotebookLearnedCount} từ)
              </option>

              {learnedCurriculumEntries.length > 0 && (
                <optgroup
                  label="📚 Giáo trình từng sách"
                  className="font-bold text-gray-400"
                >
                  {learnedCurriculumEntries.map(({ curriculum, count }) => (
                    <option
                      key={curriculum.id}
                      value={curriculum.id}
                      className="text-gray-700 font-semibold"
                    >
                      📖 {curriculum.name} ({count} từ đã học)
                    </option>
                  ))}
                </optgroup>
              )}

              {learnedNotebookEntries.length > 0 && (
                <optgroup
                  label="📓 Sổ tay cá nhân từng sổ"
                  className="font-bold text-gray-400"
                >
                  {learnedNotebookEntries.map(({ notebook, count }) => (
                    <option
                      key={notebook.id}
                      value={notebook.id}
                      className="text-gray-700 font-semibold"
                    >
                      📓 {notebook.name} ({count} từ đã học)
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <div className="absolute inset-y-0 right-0 flex items-center pr-4 pointer-events-none text-gray-400 text-[10px]">
              ▼
            </div>
          </div>
        </div>

        {/* Flashcard Viewer Section */}
        <div className="mt-6">
          {learnedVocab.length === 0 ? (
            <div className="flex flex-col items-center justify-center min-h-[300px] bg-white rounded-3xl border border-gray-100 shadow-2xs p-8 text-center max-w-xl mx-auto gap-3">
              <div className="text-4xl">📭</div>
              <h3 className="font-bold text-gray-900 text-lg">
                Chưa có từ vựng đã học nào
              </h3>
              <p className="text-sm text-gray-500">
                {source === "all"
                  ? "Hãy vào Giáo trình hoặc Sổ tay để học và đánh dấu các từ đã thuộc trước khi ôn tập tại đây."
                  : "Nguồn bạn chọn chưa có từ nào được đánh dấu là đã học. Hãy thử chọn nguồn khác hoặc học thêm từ mới."}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                {source !== "all" && totalAllLearnedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setSource("all")}
                    className="px-4 py-2.5 bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] rounded-2xl font-bold text-xs hover:bg-[#FFE4E8] transition-colors cursor-pointer"
                  >
                    Xem tất cả từ đã học ({totalAllLearnedCount})
                  </button>
                )}
                <Link
                  href="/curriculum"
                  className="px-5 py-2.5 bg-[#C81E45] text-white rounded-2xl font-bold text-xs shadow-sm hover:bg-[#A61738] transition-colors"
                >
                  Đến trang Giáo trình
                </Link>
                <Link
                  href="/notebooks"
                  className="px-5 py-2.5 bg-white text-gray-700 border border-gray-200 rounded-2xl font-bold text-xs hover:bg-gray-50 transition-colors"
                >
                  Đến Sổ tay từ vựng
                </Link>
              </div>
            </div>
          ) : (
            <FlashCardViewer
              vocabulary={learnedVocab}
              distractorPool={fullDistractorPool}
              title={currentTitle}
              sessionLabel="Ôn lại từ đã học • Không giới hạn"
              hideUnlearnedFilter={true}
              defaultShuffled={true}
            />
          )}
        </div>
      </div>
    </AuthGuard>
  );
}


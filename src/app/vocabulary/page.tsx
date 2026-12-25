"use client";

import { useState, useMemo, useEffect } from "react";
import { useCurriculums } from "@/hooks/useCurriculums";
import { useNotebooks } from "@/hooks/useNotebooks";
import { useProgress } from "@/hooks/useProgress";
import VocabularyListItem from "@/components/VocabularyListItem";
import FilterBar, { FilterTab } from "@/components/FilterBar";
import Link from "next/link";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { Vocabulary } from "@/types";
import AddToNotebookModal from "@/components/AddToNotebookModal";
import BreadcrumbNav from "@/components/BreadcrumbNav";

import { getCurriculumRepository } from "@/lib/repositories";
import { useHiddenCurriculums } from "@/hooks/useHiddenCurriculums";

export default function VocabularyPage() {
  const { curriculums } = useCurriculums();
  const { notebooks, addVocab } = useNotebooks();
  const { getVocabProgress, toggleLearned, toggleFavorite, progress } = useProgress();
  const { activeLanguage } = useLanguageSetting();
  const langCode = activeLanguage.code;

  const [tab, setTab] = useState<FilterTab>("all");
  const [selectedCurriculum, setSelectedCurriculum] = useState<string>("all");
  const [selectedNotebook, setSelectedNotebook] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [viewMode, setViewMode] = useState<"card" | "list">("card");

  // State for Add to Notebook modal
  const [selectedWordForNotebook, setSelectedWordForNotebook] = useState<Vocabulary | null>(null);
  const [targetNotebookId, setTargetNotebookId] = useState<string>("");
  const { isCurriculumHidden } = useHiddenCurriculums();
  const [repoBooks, setRepoBooks] = useState<Array<{ id: string; name: string; lessons: any[] }>>([]);

  const ITEMS_PER_PAGE = 30;

  useEffect(() => {
    async function loadCurriculumBooks() {
      try {
        const repo = getCurriculumRepository();
        const groups = await repo.getCurriculums(langCode);
        const allBooks = groups.flatMap((g) => g.books || []);
        setRepoBooks(allBooks);
      } catch (err) {
        console.error("Failed to load curriculum books for vocabulary page:", err);
      }
    }
    loadCurriculumBooks();
  }, [langCode]);

  // Combine repoBooks and local curriculums to form full curriculum list
  const activeCurriculumsList = useMemo(() => {
    const map = new Map<string, { id: string; name: string; lessons: any[] }>();
    const seenNormNames = new Set<string>();

    repoBooks.forEach((b) => {
      if (isCurriculumHidden(b.id)) return;
      const norm = b.name.toLowerCase().replace("super master", "speed master").trim();
      map.set(b.id, b);
      seenNormNames.add(norm);
    });

    curriculums.forEach((c) => {
      if (isCurriculumHidden(c.id)) return;
      const norm = c.name.toLowerCase().replace("super master", "speed master").trim();
      if (map.has(c.id) || seenNormNames.has(norm)) return;

      const cleanName = c.name.replace(/Super Master/gi, "Speed Master");
      map.set(c.id, { id: c.id, name: cleanName, lessons: c.lessons });
      seenNormNames.add(norm);
    });

    return Array.from(map.values());
  }, [repoBooks, curriculums, isCurriculumHidden]);

  // Curriculum dropdown list
  const curriculumList = useMemo(() => {
    return activeCurriculumsList.map((c) => ({ id: c.id, name: c.name }));
  }, [activeCurriculumsList]);

  // Notebooks matching active language
  const langNotebooks = useMemo(() => {
    return notebooks.filter((nb) => (nb.lang || "ja") === langCode);
  }, [notebooks, langCode]);

  // Get all vocabulary with source info
  const allVocabWithSource = useMemo(() => {
    const curriculumVocab = activeCurriculumsList.flatMap((curr) =>
      curr.lessons.flatMap((lesson) =>
        (lesson.vocabulary || []).map((v: Vocabulary) => ({
          ...v,
          source: "curriculum" as const,
          curriculumId: curr.id,
          curriculumName: curr.name,
        }))
      )
    );
    const notebookVocab = langNotebooks.flatMap((nb) =>
      (nb.vocabulary || []).map((v) => ({
        ...v,
        source: "notebook" as const,
        notebookId: nb.id,
        notebookName: nb.name,
      }))
    );

    const seenId = new Set<string>();
    const seenText = new Set<string>();

    return [...curriculumVocab, ...notebookVocab].filter((v) => {
      if (!v) return false;
      if (v.id && seenId.has(v.id)) return false;
      
      // De-duplicate by word text content (kanji/hiragana/meaning)
      const textKey = `${(v.kanji || "").trim()}_${(v.hiragana || "").trim()}_${(v.meaning || "").trim()}`.toLowerCase();
      if (textKey && textKey !== "__" && seenText.has(textKey)) return false;

      if (v.id) seenId.add(v.id);
      if (textKey && textKey !== "__") seenText.add(textKey);
      return true;
    });
  }, [activeCurriculumsList, langNotebooks]);

  // Filter by curriculum and notebook
  const filteredBySource = allVocabWithSource.filter((v) => {
    if (selectedCurriculum !== "all" && v.source === "curriculum") {
      if (v.curriculumId !== selectedCurriculum) return false;
    }
    if (selectedNotebook !== "all" && v.source === "notebook") {
      if (v.notebookId !== selectedNotebook) return false;
    }
    if (selectedCurriculum !== "all" && v.source !== "curriculum") return false;
    if (selectedNotebook !== "all" && v.source !== "notebook") return false;
    return true;
  });

  // Filter by search query
  const searchFiltered = filteredBySource.filter((v) => {
    if (!searchQuery.trim()) return true;
    const query = searchQuery.toLowerCase();
    return (
      v.kanji?.toLowerCase().includes(query) ||
      v.hiragana?.toLowerCase().includes(query) ||
      v.onyomi?.toLowerCase().includes(query) ||
      v.meaning?.toLowerCase().includes(query) ||
      v.phonetic?.toLowerCase().includes(query)
    );
  });

  const counts = {
    all: searchFiltered.length,
    learned: searchFiltered.filter((v) => progress[v.id]?.learned).length,
    unlearned: searchFiltered.filter((v) => !progress[v.id]?.learned).length,
    favorite: searchFiltered.filter((v) => progress[v.id]?.favorite).length,
  };

  const filtered = searchFiltered.filter((v) => {
    if (tab === "learned") return progress[v.id]?.learned;
    if (tab === "unlearned") return !progress[v.id]?.learned;
    if (tab === "favorite") return progress[v.id]?.favorite;
    return true;
  });

  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE);
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const endIndex = startIndex + ITEMS_PER_PAGE;
  const paginatedVocab = filtered.slice(startIndex, endIndex);

  useEffect(() => {
    setCurrentPage(1);
  }, [tab, searchQuery, selectedCurriculum, selectedNotebook]);

  const handleSaveToNotebook = async () => {
    if (!selectedWordForNotebook || !targetNotebookId) return;

    const vocab = await addVocab(targetNotebookId, {
      kanji: selectedWordForNotebook.kanji,
      hiragana: selectedWordForNotebook.hiragana,
      onyomi: selectedWordForNotebook.onyomi,
      meaning: selectedWordForNotebook.meaning,
      phonetic: selectedWordForNotebook.phonetic,
    });

    if (vocab) {
      setSelectedWordForNotebook(null);
      setTargetNotebookId("");
    }
  };

  return (
    <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
      <BreadcrumbNav items={[{ label: "Kho Từ Vựng" }]} />

      {/* Page Title Row (Curriculum Editorial Style) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight">
            Kho từ vựng {activeLanguage.name}
          </h1>
          <p className="text-xs sm:text-[13px] text-[#6B7280] mt-0.5">
            {langCode === "en"
              ? "Quản lý từ vựng bài học IELTS 7.0 và các sổ tay cá nhân của bạn."
              : langCode === "de"
              ? "Quản lý từ vựng bài học Goethe A1 và các sổ tay cá nhân của bạn."
              : "Quản lý từ vựng bài học Minna no Nihongo, Soumatome và các sổ tay cá nhân."}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/notebooks"
            className="px-3.5 py-1.5 bg-[#C81E45] hover:bg-[#A61738] text-white font-semibold rounded-full text-xs transition-colors"
          >
            Sổ tay cá nhân
          </Link>
          <Link
            href="/search"
            className="px-3.5 py-1.5 bg-white hover:bg-gray-50 text-[#374151] font-semibold rounded-full border border-[#EAECEF] text-xs transition-colors"
          >
            Tra từ mới
          </Link>
        </div>
      </div>

      {allVocabWithSource.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 text-center text-gray-400 border border-gray-100 shadow-xs">
          <div className="text-3xl mb-2">📝</div>
          <p className="font-semibold text-gray-700">Chưa có từ vựng nào trong kho</p>
          <p className="text-xs text-gray-400 mt-1 mb-3">Bạn có thể tạo sổ tay hoặc upload bài học JSON</p>
          <div className="flex justify-center gap-2.5">
            <Link
              href="/notebooks"
              className="px-3.5 py-1.5 bg-[#C81E45] text-white rounded-xl text-xs font-bold hover:bg-[#A61738]"
            >
              + Tạo Sổ tay mới
            </Link>
            <Link
              href="/upload"
              className="px-3.5 py-1.5 border border-gray-300 text-gray-700 rounded-xl text-xs font-semibold hover:bg-gray-50"
            >
              Upload file JSON
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Source Dropdown Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Theo Giáo trình:</label>
              <select
                value={selectedCurriculum}
                onChange={(e) => {
                  setSelectedCurriculum(e.target.value);
                  if (e.target.value !== "all") setSelectedNotebook("all");
                }}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 focus:outline-none focus:border-[#C81E45] shadow-3xs"
              >
                <option value="all">
                  {langCode === "en"
                    ? "Tất cả giáo trình (IELTS 52 Tuần)"
                    : langCode === "de"
                    ? "Tất cả giáo trình (Netzwerk neu A1)"
                    : "Tất cả giáo trình (N5 ➔ N2)"}
                </option>
                {curriculumList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">Theo Sổ tay cá nhân:</label>
              <select
                value={selectedNotebook}
                onChange={(e) => {
                  setSelectedNotebook(e.target.value);
                  if (e.target.value !== "all") setSelectedCurriculum("all");
                }}
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-800 focus:outline-none focus:border-[#C81E45] shadow-3xs"
              >
                <option value="all">Tất cả sổ tay ({langNotebooks.length})</option>
                {langNotebooks.map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.name} ({nb.vocabulary?.length || 0} từ)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Search Bar & View Mode Toggle */}
          <div className="flex gap-2 items-center">
            <div className="flex-1 relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  langCode === "en"
                    ? "Tìm kiếm từ vựng (vd: Routine, Schedule, Thói quen...)..."
                    : langCode === "de"
                    ? "Tìm kiếm từ vựng (vd: Hallo, Danke, Xin chào...)..."
                    : "Tìm kiếm từ vựng (vd: 日本語, にほん, tieng nhat...)..."
                }
                className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 pr-9 text-xs focus:outline-none focus:border-[#C81E45] shadow-3xs"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-sm"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="flex bg-white p-0.5 border border-gray-200 rounded-xl">
              <button
                onClick={() => setViewMode("card")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  viewMode === "card" ? "bg-[#C81E45] text-white shadow-3xs" : "text-gray-500 hover:text-gray-700"
                }`}
                title="Dạng Thẻ (Grid Card)"
              >
                🎴 Thẻ
              </button>
              <button
                onClick={() => setViewMode("list")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  viewMode === "list" ? "bg-[#C81E45] text-white shadow-3xs" : "text-gray-500 hover:text-gray-700"
                }`}
                title="Dạng Danh Sách (List)"
              >
                📄 Dòng
              </button>
            </div>
          </div>

          {/* Status Tabs */}
          <div className="mb-5">
            <FilterBar active={tab} onChange={setTab} counts={counts} />
          </div>

          {filtered.length === 0 ? (
            <div className="bg-white rounded-3xl p-10 text-center text-gray-400 border border-gray-100">
              Không tìm thấy từ vựng nào phù hợp
            </div>
          ) : (
            <>
              {/* Vocab Items Grid / List */}
              {viewMode === "card" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
                  {paginatedVocab.map((vocab) => {
                    const nbInfo = vocab.source === "notebook"
                      ? { id: vocab.notebookId, name: vocab.notebookName }
                      : undefined;

                    return (
                      <VocabularyListItem
                        key={vocab.id}
                        vocab={vocab}
                        progress={getVocabProgress(vocab.id)}
                        onToggleLearned={toggleLearned}
                        onToggleFavorite={toggleFavorite}
                        onAddToNotebook={(v) => setSelectedWordForNotebook(v)}
                        notebookInfo={nbInfo}
                        variant="card"
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  {paginatedVocab.map((vocab) => {
                    const nbInfo = vocab.source === "notebook"
                      ? { id: vocab.notebookId, name: vocab.notebookName }
                      : undefined;

                    return (
                      <VocabularyListItem
                        key={vocab.id}
                        vocab={vocab}
                        progress={getVocabProgress(vocab.id)}
                        onToggleLearned={toggleLearned}
                        onToggleFavorite={toggleFavorite}
                        onAddToNotebook={(v) => setSelectedWordForNotebook(v)}
                        notebookInfo={nbInfo}
                        variant="list"
                      />
                    );
                  })}
                </div>
              )}

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between mt-8 pt-4 border-t border-gray-200">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-xl hover:bg-gray-50 disabled:opacity-50 text-xs font-semibold shadow-2xs"
                  >
                    ← Trang trước
                  </button>

                  <div className="flex items-center gap-1 overflow-x-auto py-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                      <button
                        key={page}
                        onClick={() => setCurrentPage(page)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                          currentPage === page
                            ? "bg-[#C81E45] text-white shadow-xs"
                            : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
                        }`}
                      >
                        {page}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="px-4 py-2 bg-[#C81E45] text-white rounded-xl hover:bg-[#A61738] disabled:opacity-50 text-xs font-bold shadow-xs"
                  >
                    Trang sau →
                  </button>
                </div>
              )}

              <div className="text-xs text-gray-400 text-center mt-4 font-medium">
                Trang {currentPage} / {totalPages} • Hiển thị {paginatedVocab.length} trong tổng số {filtered.length} từ
              </div>
            </>
          )}
        </>
      )}

      {/* Add to Notebook Modal */}
      {selectedWordForNotebook && (
        <AddToNotebookModal
          selectedWord={selectedWordForNotebook}
          onClose={() => setSelectedWordForNotebook(null)}
          onSuccess={() => setSelectedWordForNotebook(null)}
        />
      )}
    </div>
  );
}

"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { getKanjiRepository } from "@/lib/repositories";
import { JLPTLevel, KanjiItem } from "@/lib/repositories/types";
import KanjiStrokeViewer from "@/components/KanjiStrokeViewer";
import KanjiDrawModal from "@/components/KanjiDrawModal";
import BreadcrumbNav from "@/components/BreadcrumbNav";

const INITIAL_VISIBLE_COUNT = 40;
const LOAD_MORE_BATCH = 40;

export default function KanjiHubPage() {
  const [allKanji, setAllKanji] = useState<KanjiItem[]>([]);
  const [activeLevel, setActiveLevel] = useState<JLPTLevel | "ALL">("N5");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [showDrawModal, setShowDrawModal] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  // Load full Kanji dataset once so switching JLPT levels is instant
  useEffect(() => {
    let active = true;
    async function loadKanji() {
      setLoading(true);
      const repo = getKanjiRepository();
      const data = await repo.getAllKanji();
      if (!active) return;
      setAllKanji(data);
      setLoading(false);
    }
    loadKanji();
    return () => {
      active = false;
    };
  }, []);

  const filteredKanji = useMemo(() => {
    const byLevel =
      activeLevel === "ALL"
        ? allKanji
        : allKanji.filter((k) => k.level === activeLevel);

    const q = searchQuery.toLowerCase().trim();
    if (!q) return byLevel;

    return byLevel.filter(
      (k) =>
        k.kanji.includes(q) ||
        k.hanViet.toLowerCase().includes(q) ||
        k.meaning.toLowerCase().includes(q) ||
        k.onyomi.some((o) => o.toLowerCase().includes(q)) ||
        k.kunyomi.some((ku) => ku.toLowerCase().includes(q))
    );
  }, [allKanji, activeLevel, searchQuery]);

  // Reset rendered batch size when filter/search changes
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_COUNT);
  }, [activeLevel, searchQuery]);

  const hasMore = visibleCount < filteredKanji.length;

  // Preload next batch 1200px ahead of viewport so fast mobile scrolling never waits
  useEffect(() => {
    if (!hasMore) return;
    const sentinel = loadMoreRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + LOAD_MORE_BATCH, filteredKanji.length));
        }
      },
      { rootMargin: "1200px 0px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, filteredKanji.length, visibleCount]);

  const visibleKanji = useMemo(
    () => filteredKanji.slice(0, visibleCount),
    [filteredKanji, visibleCount]
  );

  return (
    <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
      <BreadcrumbNav items={[{ label: "Kho Kanji" }]} />

      {/* Page Title Row (Curriculum Editorial Style) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight">
            Thư viện Kanji & Nét vẽ (N5–N2)
          </h1>
          <p className="text-xs sm:text-[13px] text-[#6B7280] mt-0.5">
            Học âm Hán Việt, âm On/Kun, nét vẽ SVG động và từ ghép theo cấp độ JLPT.
          </p>
        </div>

        <span className="inline-flex items-center self-start sm:self-auto px-3.5 py-1.5 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-xs font-bold shrink-0">
          {filteredKanji.length} chữ Hán
        </span>
      </div>

      {/* Filter & Search Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm Kanji (vd: 日, NHẬT, Mặt trời)..."
              className="w-full h-9 rounded-xl border border-[#EAECEF] bg-white px-3.5 pr-8 text-xs text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#4B5563] text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowDrawModal((prev) => !prev)}
            className={`h-9 px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
              showDrawModal
                ? "bg-[#C81E45] text-white border-[#C81E45]"
                : "bg-white text-[#374151] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
            }`}
          >
            {showDrawModal ? "Đóng bảng vẽ" : "Vẽ Kanji"}
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {(["ALL", "N5", "N4", "N3", "N2", "N1"] as const).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setActiveLevel(lvl)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer border shrink-0 ${
                activeLevel === lvl
                  ? "bg-[#C81E45] text-white border-[#C81E45]"
                  : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
              }`}
            >
              {lvl === "ALL" ? "Tất cả" : lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Inline Kanji Handwriting Pad */}
      {showDrawModal && (
        <KanjiDrawModal
          isOpen={showDrawModal}
          onClose={() => setShowDrawModal(false)}
          variant="inline"
          onSelectKanji={(kanji) => {
            setSearchQuery((prev) => (prev ? `${prev}${kanji}` : kanji));
          }}
        />
      )}

      {/* Kanji Cards Grid */}
      {loading ? (
        <div className="text-center py-20 text-[#C81E45] font-medium">Đang tải kho Kanji...</div>
      ) : filteredKanji.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center text-gray-400 border border-gray-100">
          Không tìm thấy chữ Kanji nào phù hợp
        </div>
      ) : (
        <div className="space-y-4">
          {visibleKanji.map((kanji) => (
            <KanjiStrokeViewer key={kanji.id} kanji={kanji} />
          ))}

          {hasMore && (
            <div ref={loadMoreRef} className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={() =>
                  setVisibleCount((prev) => Math.min(prev + LOAD_MORE_BATCH, filteredKanji.length))
                }
                className="px-5 py-2.5 rounded-xl bg-white border border-[#EAECEF] hover:border-[#C81E45] text-xs font-bold text-[#374151] hover:text-[#C81E45] transition-colors cursor-pointer"
              >
                Tải thêm ({filteredKanji.length - visibleCount} chữ còn lại)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

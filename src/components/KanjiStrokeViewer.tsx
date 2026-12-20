"use client";

import { memo, useState, useEffect } from "react";
import { KanjiItem } from "@/lib/repositories/types";

interface Props {
  kanji: KanjiItem;
  progress?: { learned: boolean; favorite: boolean };
  onToggleLearned?: (id: string) => void | Promise<unknown>;
  onToggleFavorite?: (id: string) => void;
  isTogglingLearned?: boolean;
}

// Module-level cache so each Kanji SVG is fetched at most once across renders
const KANJI_STROKE_CACHE = new Map<string, string[]>();

function KanjiStrokeViewerComponent({
  kanji,
  progress,
  onToggleLearned,
  onToggleFavorite,
  isTogglingLearned = false,
}: Props) {
  const [activeTab, setActiveTab] = useState<"info" | "strokes">("info");
  const [svgStrokes, setSvgStrokes] = useState<string[]>(() => {
    if (kanji.svgStrokes && kanji.svgStrokes.length > 0) return kanji.svgStrokes;
    return kanji.kanji ? KANJI_STROKE_CACHE.get(kanji.kanji) || [] : [];
  });
  const [fetchingStrokes, setFetchingStrokes] = useState(false);
  const [strokeError, setStrokeError] = useState(false);

  // Sync if kanji prop changes (e.g., in Study Mode)
  useEffect(() => {
    setActiveTab("info");
    setStrokeError(false);
    if (kanji.svgStrokes && kanji.svgStrokes.length > 0) {
      setSvgStrokes(kanji.svgStrokes);
    } else if (kanji.kanji && KANJI_STROKE_CACHE.has(kanji.kanji)) {
      setSvgStrokes(KANJI_STROKE_CACHE.get(kanji.kanji) || []);
    } else {
      setSvgStrokes([]);
    }
  }, [kanji.id, kanji.kanji, kanji.svgStrokes]);

  // Lazy-load KanjiVG SVG strokes ONLY when the user opens the "Nét vẽ SVG" tab
  useEffect(() => {
    if (activeTab !== "strokes") return;
    if (svgStrokes.length > 0) return;

    const char = kanji.kanji?.trim();
    if (!char) return;

    const cached = KANJI_STROKE_CACHE.get(char);
    if (cached) {
      setSvgStrokes(cached);
      return;
    }

    let active = true;
    const controller = new AbortController();

    async function fetchStrokes() {
      setFetchingStrokes(true);
      setStrokeError(false);
      try {
        const codePoint = char.charCodeAt(0).toString(16).padStart(5, "0");
        const url = `https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/${codePoint}.svg`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error("Not found");
        const svgText = await res.text();

        const parser = new DOMParser();
        const doc = parser.parseFromString(svgText, "image/svg+xml");
        const paths = Array.from(doc.getElementsByTagName("path"))
          .filter((p) => p.id && p.id.includes("-s"))
          .map((p) => p.getAttribute("d") || "")
          .filter(Boolean);

        if (active) {
          if (paths.length > 0) {
            KANJI_STROKE_CACHE.set(char, paths);
            setSvgStrokes(paths);
          } else {
            setStrokeError(true);
          }
        }
      } catch (err) {
        if (!controller.signal.aborted && active) {
          setStrokeError(true);
          console.error("Failed to load SVG strokes for:", char, err);
        }
      } finally {
        if (active) setFetchingStrokes(false);
      }
    }

    fetchStrokes();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeTab, kanji.kanji, svgStrokes.length]);

  return (
    <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm hover:shadow-md transition-shadow">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#C81E45] to-[#A61738] flex items-center justify-center text-white text-3xl font-extrabold shadow-md shrink-0">
            {kanji.kanji}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold text-gray-900">{kanji.hanViet}</span>
              <span className="px-2 py-0.5 text-xs font-semibold rounded-md bg-[#FFE4E8] text-[#C81E45]">
                {kanji.level}
              </span>
            </div>
            <p className="text-sm text-gray-600 mt-0.5">{kanji.meaning}</p>
            <p className="text-xs text-gray-400 mt-1">
              Bộ thủ: <span className="font-medium text-gray-700">{kanji.radical}</span> • {kanji.strokeCount} nét
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-start">
          {onToggleFavorite && (
            <button
              type="button"
              onClick={() => onToggleFavorite(kanji.id)}
              className={`w-7 h-7 flex items-center justify-center rounded-lg border text-sm transition-all cursor-pointer ${
                progress?.favorite
                  ? "bg-yellow-50 border-yellow-300 text-yellow-500 shadow-3xs"
                  : "bg-white border-gray-100 text-gray-300 hover:border-yellow-200 hover:text-yellow-400"
              }`}
              title="Yêu thích"
            >
              ★
            </button>
          )}

          {onToggleLearned && (
            <button
              type="button"
              disabled={isTogglingLearned}
              onClick={() => onToggleLearned(kanji.id)}
              className={`w-7 h-7 flex items-center justify-center rounded-lg border text-xs font-bold transition-all ${
                isTogglingLearned
                  ? "bg-gray-50 border-gray-200 cursor-wait"
                  : progress?.learned
                  ? "bg-emerald-50 border-emerald-300 text-emerald-600 shadow-3xs cursor-pointer"
                  : "bg-white border-gray-100 text-gray-300 hover:border-emerald-200 hover:text-emerald-500 cursor-pointer"
              }`}
              title={
                isTogglingLearned
                  ? "Đang cập nhật..."
                  : progress?.learned
                  ? "Đánh dấu chưa học"
                  : "Đã học"
              }
            >
              {isTogglingLearned ? (
                <span
                  className="w-3.5 h-3.5 rounded-full border-2 border-[#C81E45]/25 border-t-[#C81E45] animate-spin"
                  aria-label="Đang cập nhật..."
                />
              ) : (
                "✓"
              )}
            </button>
          )}

          <div className="flex bg-gray-100 p-1 rounded-xl text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab("info")}
              className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                activeTab === "info"
                  ? "bg-white text-[#C81E45] shadow-xs font-semibold"
                  : "text-gray-500 hover:text-gray-700"
              }`}
            >
              Đọc & Từ ghép
            </button>
            {kanji.kanji && (
              <button
                type="button"
                onClick={() => setActiveTab("strokes")}
                className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                  activeTab === "strokes"
                    ? "bg-white text-[#C81E45] shadow-xs font-semibold"
                    : "text-gray-500 hover:text-gray-700"
                }`}
              >
                Nét vẽ SVG
              </button>
            )}
          </div>
        </div>
      </div>

      {activeTab === "info" ? (
        <div className="mt-4 pt-4 border-t border-gray-100 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <h4 className="font-semibold text-gray-500 mb-1">Âm Đọc (Readings)</h4>
            <div className="space-y-1">
              <p>
                <span className="text-[#C81E45] font-medium">Âm On (音読み):</span>{" "}
                {kanji.onyomi.length > 0 ? kanji.onyomi.join(", ") : "-"}
              </p>
              <p>
                <span className="text-emerald-600 font-medium">Âm Kun (訓読み):</span>{" "}
                {kanji.kunyomi.length > 0 ? kanji.kunyomi.join(", ") : "-"}
              </p>
            </div>
          </div>

          <div>
            <h4 className="font-semibold text-gray-500 mb-1">Từ ghép (Compounds)</h4>
            {kanji.compounds.length > 0 ? (
              <div className="space-y-1">
                {kanji.compounds.map((c, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="font-bold text-gray-800">{c.kanji}</span>
                    <span className="text-[#C81E45] font-mono">({c.hiragana})</span>
                    <span className="text-gray-600">: {c.meaning}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-gray-400">Đang cập nhật từ ghép</p>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 pt-4 border-t border-gray-100">
          <h4 className="font-semibold text-gray-500 text-xs mb-2">Thứ tự các nét vẽ (Stroke Order)</h4>
          {fetchingStrokes ? (
            <div className="text-xs text-[#C81E45] animate-pulse py-2">
              Đang tải nét vẽ động từ KanjiVG...
            </div>
          ) : strokeError || svgStrokes.length === 0 ? (
            <div className="text-xs text-gray-400 py-2">
              Chưa có dữ liệu nét vẽ SVG cho chữ Hán này.
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              {svgStrokes.map((strokeD, idx) => (
                <div key={idx} className="flex flex-col items-center">
                  <svg
                    viewBox="0 0 100 100"
                    className="w-14 h-14 border border-[#FBD5DC] bg-[#FFF1F3]/50 rounded-xl p-1 shadow-2xs"
                  >
                    {/* Grid background */}
                    <line x1="50" y1="0" x2="50" y2="100" stroke="#e5e7eb" strokeDasharray="3 3" />
                    <line x1="0" y1="50" x2="100" y2="50" stroke="#e5e7eb" strokeDasharray="3 3" />
                    {/* Previous strokes */}
                    {svgStrokes.slice(0, idx).map((prev, pIdx) => (
                      <path key={pIdx} d={prev} fill="none" stroke="#9ca3af" strokeWidth="4" strokeLinecap="round" />
                    ))}
                    {/* Active stroke */}
                    <path d={strokeD} fill="none" stroke="#4f46e5" strokeWidth="6" strokeLinecap="round" />
                  </svg>
                  <span className="text-[10px] text-gray-400 mt-1">Nét {idx + 1}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const KanjiStrokeViewer = memo(KanjiStrokeViewerComponent);
export default KanjiStrokeViewer;

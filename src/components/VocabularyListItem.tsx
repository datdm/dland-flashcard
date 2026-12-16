"use client";

import Link from "next/link";
import { Vocabulary, VocabProgress, getFieldLabels, getSpeechLangCode, WORD_TYPE_STYLES, WordType } from "@/types";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";

interface VocabularyListItemProps {
  vocab: Vocabulary;
  progress: VocabProgress;
  onToggleLearned: (id: string) => void | Promise<unknown>;
  onToggleFavorite: (id: string) => void;
  onEdit?: (vocab: Vocabulary) => void;
  onDelete?: (id: string) => void;
  onAddToNotebook?: (vocab: Vocabulary) => void;
  notebookInfo?: { id: string; name: string };
  variant?: "list" | "card";
  langCode?: string;
  isTogglingLearned?: boolean;
}

export default function VocabularyListItem({
  vocab,
  progress,
  onToggleLearned,
  onToggleFavorite,
  onEdit,
  onDelete,
  onAddToNotebook,
  notebookInfo,
  variant = "list",
  langCode,
  isTogglingLearned = false,
}: VocabularyListItemProps) {
  const { activeLangCode } = useLanguageSetting();
  const effectiveLang = (langCode || activeLangCode || "ja").toLowerCase();
  const labels = getFieldLabels(effectiveLang);

  const speakText = (text: string) => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = getSpeechLangCode(effectiveLang);
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    }
  };

  const mainWord = vocab.kanji || vocab.hiragana || "";

  if (variant === "card") {
    return (
      <div
        className={`flex flex-col justify-between rounded-3xl border bg-white shadow-2xs hover:shadow-md transition-all p-4 h-full ${
          progress.learned ? "border-emerald-200 bg-emerald-50/20" : "border-gray-100"
        }`}
      >
        {/* Top: word + audio + icons */}
        <div>
          <div className="flex items-start justify-between gap-1 mb-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xl font-extrabold text-gray-900 leading-snug break-words">
                  {vocab.kanji || vocab.hiragana}
                </span>
                {vocab.kanji && vocab.hiragana && (
                  <span className="text-xs font-bold text-[#C81E45] bg-[#FFF1F3] border border-[#FBD5DC] px-2 py-0.5 rounded-md font-mono">
                    🗣️ {vocab.hiragana}
                  </span>
                )}
                {/* Word Type Badge */}
                {(() => {
                  const currentWordType = vocab.wordType || (vocab.sourceType === "notebook" || !vocab.sourceType ? "Danh từ" : undefined);
                  if (!currentWordType) return null;
                  const s = WORD_TYPE_STYLES[currentWordType as WordType] || WORD_TYPE_STYLES["Danh từ"];
                  return (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${s.bg} ${s.text} ${s.border}`}>
                      {currentWordType}
                    </span>
                  );
                })()}
              </div>
              {vocab.onyomi && (
                <p className="text-[11px] text-[#C81E45] font-medium mt-0.5">
                  {labels.onyomi}: {vocab.onyomi}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {mainWord && (
                <button
                  onClick={() => speakText(mainWord)}
                  className="w-7 h-7 rounded-lg bg-gray-50 hover:bg-[#FFF1F3] text-gray-400 hover:text-[#C81E45] flex items-center justify-center transition-colors text-xs"
                  title="Nghe phát âm"
                >
                  🔊
                </button>
              )}
              <button
                onClick={() => onToggleFavorite(vocab.id)}
                title="Yêu thích"
                className={`w-7 h-7 flex items-center justify-center text-sm transition-colors ${
                  progress.favorite ? "text-yellow-400" : "text-gray-300 hover:text-yellow-300"
                }`}
              >
                ★
              </button>
              <button
                type="button"
                disabled={isTogglingLearned}
                onClick={() => onToggleLearned(vocab.id)}
                title={isTogglingLearned ? "Đang cập nhật..." : progress.learned ? "Đã học" : "Chưa học"}
                className={`w-7 h-7 flex items-center justify-center text-xs font-bold rounded-lg transition-colors ${
                  isTogglingLearned
                    ? "bg-gray-100 cursor-wait"
                    : progress.learned
                    ? "bg-emerald-600 text-white cursor-pointer"
                    : "bg-gray-100 text-gray-400 hover:text-emerald-500 cursor-pointer"
                }`}
              >
                {isTogglingLearned ? (
                  <span
                    className="w-3.5 h-3.5 rounded-full border-2 border-[#C81E45]/25 border-t-[#C81E45] animate-spin"
                    aria-label="Đang cập nhật..."
                  />
                ) : progress.learned ? (
                  "✓"
                ) : (
                  "○"
                )}
              </button>
            </div>
          </div>

          {/* Meaning */}
          {vocab.meaning && (
            <p className="text-xs font-semibold text-emerald-700 leading-snug break-words mt-1">
              {vocab.meaning}
            </p>
          )}

          {/* Phonetic */}
          {vocab.phonetic && (
            <p className="text-[11px] text-gray-400 italic leading-snug mt-0.5">{vocab.phonetic}</p>
          )}
        </div>

        {/* Bottom status & notebook link */}
        <div className="mt-3 pt-2.5 border-t border-gray-50 flex items-center justify-between text-[11px]">
          {notebookInfo ? (
            <Link
              href={`/notebooks/${notebookInfo.id}`}
              className="text-[#C81E45] font-semibold hover:underline flex items-center gap-1 truncate"
            >
              <span>📓</span>
              <span className="truncate">{notebookInfo.name}</span>
            </Link>
          ) : (
            <span className={progress.learned ? "text-emerald-600 font-semibold" : "text-gray-400"}>
              {progress.learned ? "✓ Đã thuộc" : "○ Chưa thuộc"}
            </span>
          )}

          {onAddToNotebook && (
            <button
              onClick={() => onAddToNotebook(vocab)}
              className="text-[#C81E45] font-semibold hover:text-[#881337] transition-colors ml-auto"
            >
              + Sổ tay
            </button>
          )}
        </div>
      </div>
    );
  }

  // Default List View
  return (
    <div
      className={`flex items-center gap-3 p-4 rounded-2xl border transition-all shadow-2xs ${
        progress.learned ? "border-emerald-200 bg-emerald-50/20" : "border-gray-100 bg-white"
      }`}
    >
      {/* Main content */}
      <div className="flex-1 min-w-0 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1 items-center">
        <div>
          <span className="text-[10px] text-gray-400 uppercase font-semibold">{labels.kanji}</span>
          <p className="text-lg font-bold text-gray-900 leading-none mt-0.5">
            {vocab.kanji || vocab.hiragana}
          </p>
        </div>
        {vocab.hiragana && vocab.kanji && (
          <div>
            <span className="text-[10px] text-gray-400 uppercase font-semibold">{labels.hiragana}</span>
            <p className="text-sm font-semibold text-[#C81E45] leading-none mt-0.5">{vocab.hiragana}</p>
          </div>
        )}
        {vocab.onyomi && (
          <div>
            <span className="text-[10px] text-gray-400 uppercase font-semibold">{labels.onyomi}</span>
            <p className="text-xs font-semibold text-[#C81E45] leading-none mt-0.5">{vocab.onyomi}</p>
          </div>
        )}
        {vocab.meaning && (
          <div>
            <span className="text-[10px] text-gray-400 uppercase font-semibold">{labels.meaning}</span>
            <p className="text-xs font-bold text-emerald-700 leading-none mt-0.5 truncate">{vocab.meaning}</p>
          </div>
        )}
        {/* Word Type Badge in list view */}
        {(() => {
          const currentWordType = vocab.wordType || (vocab.sourceType === "notebook" || !vocab.sourceType ? "Danh từ" : undefined);
          if (!currentWordType) return null;
          const s = WORD_TYPE_STYLES[currentWordType as WordType] || WORD_TYPE_STYLES["Danh từ"];
          return (
            <div className="hidden sm:block">
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${s.bg} ${s.text} ${s.border}`}>
                {currentWordType}
              </span>
            </div>
          );
        })()}
      </div>

      {/* Notebook Link if available */}
      {notebookInfo && (
        <Link
          href={`/notebooks/${notebookInfo.id}`}
          className="hidden lg:flex items-center gap-1 text-xs text-[#C81E45] bg-[#FFF1F3] px-2.5 py-1 rounded-xl font-semibold hover:bg-[#FFE4E8] transition-colors"
        >
          <span>📓</span>
          <span className="max-w-[100px] truncate">{notebookInfo.name}</span>
        </Link>
      )}

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {mainWord && (
          <button
            onClick={() => speakText(mainWord)}
            className="w-9 h-9 rounded-xl bg-gray-50 hover:bg-[#FFF1F3] text-gray-400 hover:text-[#C81E45] flex items-center justify-center transition-colors text-base"
            title="Nghe đọc"
          >
            🔊
          </button>
        )}
        <button
          onClick={() => onToggleFavorite(vocab.id)}
          title="Yêu thích"
          className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg transition-colors ${
            progress.favorite ? "text-yellow-400 bg-yellow-50" : "text-gray-300 hover:text-yellow-300"
          }`}
        >
          ★
        </button>
        <button
          type="button"
          disabled={isTogglingLearned}
          onClick={() => onToggleLearned(vocab.id)}
          title={isTogglingLearned ? "Đang cập nhật..." : "Đã học"}
          className={`w-9 h-9 rounded-xl font-bold flex items-center justify-center text-xs transition-colors ${
            isTogglingLearned
              ? "bg-gray-100 cursor-wait"
              : progress.learned
              ? "bg-emerald-600 text-white cursor-pointer"
              : "bg-gray-100 text-gray-400 hover:text-emerald-500 cursor-pointer"
          }`}
        >
          {isTogglingLearned ? (
            <span
              className="w-4 h-4 rounded-full border-2 border-[#C81E45]/25 border-t-[#C81E45] animate-spin"
              aria-label="Đang cập nhật..."
            />
          ) : progress.learned ? (
            "✓"
          ) : (
            "○"
          )}
        </button>

        {onAddToNotebook && (
          <button
            onClick={() => onAddToNotebook(vocab)}
            className="px-2.5 py-1.5 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] text-xs font-semibold transition-colors"
            title="Thêm vào sổ tay"
          >
            + Sổ tay
          </button>
        )}

        {onEdit && (
          <button
            onClick={() => onEdit(vocab)}
            className="w-9 h-9 rounded-xl text-[#E11D48] hover:text-[#C81E45] hover:bg-[#FFF1F3] flex items-center justify-center transition-colors"
            title="Sửa"
          >
            ✎
          </button>
        )}
        {onDelete && (
          <button
            onClick={() => {
              if (confirm("Xóa từ này?")) onDelete(vocab.id);
            }}
            className="w-9 h-9 rounded-xl text-red-300 hover:text-red-500 hover:bg-red-50 flex items-center justify-center transition-colors"
            title="Xóa"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}

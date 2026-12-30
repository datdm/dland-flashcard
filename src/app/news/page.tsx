"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import AddToNotebookModal from "@/components/AddToNotebookModal";
import MaziiQuickLookupModal from "@/components/MaziiQuickLookupModal";
import {
  BookmarkIcon,
  RefreshIcon,
  SearchIcon,
  VolumeIcon,
} from "@/components/NavIcons";
import type { NewsArticleItem } from "@/app/api/news/route";
import type {
  AnalyzedNewsResult,
  AnalyzedNewsVocab,
} from "@/app/api/news/analyze/route";
import { WORD_TYPE_STYLES } from "@/types";

interface NewsCategoryOption {
  id: string;
  label: string;
  source: string;
}

type ReaderTab = "feed" | "paste";

function formatRelativeDate(raw: string): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return "Vừa xong";
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  return d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Renders `{Kanji|furigana}` markup as interactive clickable <ruby> elements */
function RubyText({
  text,
  showFurigana,
  onClickWord,
}: {
  text: string;
  showFurigana: boolean;
  onClickWord?: (word: string, reading?: string) => void;
}) {
  const parts: Array<
    | { type: "plain"; value: string }
    | { type: "ruby"; base: string; reading: string }
  > = [];

  const regex = /\{([^|{}]+)\|([^|{}]+)\}/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: "plain", value: text.slice(lastIndex, match.index) });
    }
    parts.push({ type: "ruby", base: match[1], reading: match[2] });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push({ type: "plain", value: text.slice(lastIndex) });
  }

  return (
    <>
      {parts.map((part, idx) => {
        if (part.type === "plain") {
          return <React.Fragment key={idx}>{part.value}</React.Fragment>;
        }
        return (
          <ruby
            key={idx}
            onClick={() => onClickWord?.(part.base, part.reading)}
            title={
              onClickWord
                ? `Nhấn để tra từ "${part.base}" (${part.reading})`
                : undefined
            }
            className={
              onClickWord
                ? "cursor-pointer rounded px-0.5 hover:bg-[#FFF1F3] hover:text-[#C81E45] transition-colors"
                : ""
            }
          >
            {part.base}
            {showFurigana && (
              <rt className="text-[0.58em] font-medium text-[#C81E45]/90 select-none">
                {part.reading}
              </rt>
            )}
          </ruby>
        );
      })}
    </>
  );
}

export default function NewsReaderPage() {
  const { activeLanguage } = useLanguageSetting();
  const [newsLang, setNewsLang] = useState<"ja" | "en">("ja");
  const [readerTab, setReaderTab] = useState<ReaderTab>("feed");

  // Feed states
  const [categories, setCategories] = useState<NewsCategoryOption[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>("top");
  const [articles, setArticles] = useState<NewsArticleItem[]>([]);
  const [loadingFeed, setLoadingFeed] = useState<boolean>(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Selected article & AI analysis cache
  const [selectedArticle, setSelectedArticle] = useState<NewsArticleItem | null>(
    null
  );
  const [analysisCache, setAnalysisCache] = useState<
    Record<string, AnalyzedNewsResult>
  >({});
  const [analyzingMode, setAnalyzingMode] = useState<
    "easy" | "original" | null
  >(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [activeAnalysisKey, setActiveAnalysisKey] = useState<string | null>(
    null
  );

  // Custom paste mode states
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteContent, setPasteContent] = useState("");
  const [pasteMode, setPasteMode] = useState<"original" | "easy">("original");
  const [pasteResult, setPasteResult] = useState<AnalyzedNewsResult | null>(
    null
  );
  const [analyzingPaste, setAnalyzingPaste] = useState(false);
  const [pasteError, setPasteError] = useState<string | null>(null);

  // Reading preferences
  const [showFurigana, setShowFurigana] = useState(true);
  const [showTranslation, setShowTranslation] = useState(true);
  const [fontSize, setFontSize] = useState<"sm" | "md" | "lg">("md");
  const [speechRate, setSpeechRate] = useState<number>(0.9);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);

  // Modals (Add to Notebook + Mazii Quick Lookup)
  const [notebookWord, setNotebookWord] = useState<AnalyzedNewsVocab | null>(
    null
  );
  const [maziiWord, setMaziiWord] = useState<{
    query: string;
    furigana?: string;
    meaning?: string;
  } | null>(null);

  // Sync newsLang with app's activeLanguage on mount / language switch
  useEffect(() => {
    const nextLang: "ja" | "en" = activeLanguage.code === "en" ? "en" : "ja";
    setNewsLang(nextLang);
    setActiveCategory("top");
  }, [activeLanguage.code]);

  // Cleanup speech synthesis on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const fetchFeed = useCallback(
    async (lang: "ja" | "en", category: string) => {
      setLoadingFeed(true);
      setFeedError(null);
      try {
        const res = await fetch(
          `/api/news?lang=${encodeURIComponent(lang)}&category=${encodeURIComponent(category)}`
        );
        const data = await res.json();
        if (Array.isArray(data.categories)) setCategories(data.categories);
        if (Array.isArray(data.items)) {
          setArticles(data.items);
          setSelectedArticle((prev) => {
            if (prev && data.items.some((i: NewsArticleItem) => i.id === prev.id)) {
              return prev;
            }
            return data.items[0] || null;
          });
        }
        if (!res.ok && data.error) {
          setFeedError(data.error);
        }
      } catch {
        setFeedError("Không thể tải danh sách tin tức. Vui lòng thử lại.");
      } finally {
        setLoadingFeed(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchFeed(newsLang, activeCategory);
  }, [newsLang, activeCategory, fetchFeed]);

  // Reset analysis view when switching article
  useEffect(() => {
    if (!selectedArticle) {
      setActiveAnalysisKey(null);
      setAnalyzeError(null);
      return;
    }
    const easyKey = `${selectedArticle.id}:easy`;
    const origKey = `${selectedArticle.id}:original`;
    if (analysisCache[easyKey]) {
      setActiveAnalysisKey(easyKey);
    } else if (analysisCache[origKey]) {
      setActiveAnalysisKey(origKey);
    } else {
      setActiveAnalysisKey(null);
    }
    setAnalyzeError(null);
  }, [selectedArticle, analysisCache]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return articles;
    return articles.filter(
      (a) =>
        a.title.toLowerCase().includes(q) || a.summary.toLowerCase().includes(q)
    );
  }, [articles, searchQuery]);

  const handleAnalyzeArticle = async (mode: "easy" | "original") => {
    if (!selectedArticle) return;
    const cacheKey = `${selectedArticle.id}:${mode}`;
    if (analysisCache[cacheKey]) {
      setActiveAnalysisKey(cacheKey);
      return;
    }

    setAnalyzingMode(mode);
    setAnalyzeError(null);
    try {
      const res = await fetch("/api/news/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Silent-Loading": "1",
        },
        body: JSON.stringify({
          lang: selectedArticle.lang,
          mode,
          title: selectedArticle.title,
          content: selectedArticle.summary,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setAnalyzeError(data.error || "Không thể phân tích bài báo.");
        return;
      }
      setAnalysisCache((prev) => ({ ...prev, [cacheKey]: data }));
      setActiveAnalysisKey(cacheKey);
    } catch {
      setAnalyzeError("Lỗi kết nối khi phân tích bài báo.");
    } finally {
      setAnalyzingMode(null);
    }
  };

  const handleAnalyzePaste = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteContent.trim() && !pasteTitle.trim()) return;
    setAnalyzingPaste(true);
    setPasteError(null);
    try {
      const res = await fetch("/api/news/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Silent-Loading": "1",
        },
        body: JSON.stringify({
          lang: newsLang,
          mode: pasteMode,
          title: pasteTitle.trim(),
          content: pasteContent.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setPasteError(data.error || "Không thể phân tích đoạn văn bản.");
        return;
      }
      setPasteResult(data);
    } catch {
      setPasteError("Lỗi kết nối khi phân tích văn bản.");
    } finally {
      setAnalyzingPaste(false);
    }
  };

  const speakText = (text: string, key: string, lang: "ja" | "en") => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingKey === key) {
      window.speechSynthesis.cancel();
      setSpeakingKey(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "ja" ? "ja-JP" : "en-US";
    utterance.rate = speechRate;
    utterance.onend = () => setSpeakingKey(null);
    utterance.onerror = () => setSpeakingKey(null);
    setSpeakingKey(key);
    window.speechSynthesis.speak(utterance);
  };

  const activeAnalysis = activeAnalysisKey
    ? analysisCache[activeAnalysisKey] || null
    : null;

  const readingTextSizeClass =
    fontSize === "sm"
      ? "text-sm leading-8"
      : fontSize === "lg"
      ? "text-lg sm:text-xl leading-10"
      : "text-base sm:text-[17px] leading-9";

  const renderAnalysisContent = (
    result: AnalyzedNewsResult,
    lang: "ja" | "en",
    keyPrefix: string
  ) => {
    const fullPlainText = [
      result.plainTitle,
      ...result.paragraphs.map((p) => p.plainText),
    ]
      .filter(Boolean)
      .join("。 ");

    return (
      <div className="space-y-5">
        {/* Reading Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#F8F9FA] border border-[#EAECEF]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => speakText(fullPlainText, `${keyPrefix}-full`, lang)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                speakingKey === `${keyPrefix}-full`
                  ? "bg-[#C81E45] text-white"
                  : "bg-white border border-[#EAECEF] text-[#111827] hover:border-[#C81E45] hover:text-[#C81E45]"
              }`}
            >
              <VolumeIcon className="w-3.5 h-3.5" />
              <span>
                {speakingKey === `${keyPrefix}-full`
                  ? "Dừng đọc"
                  : "Nghe toàn bài"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSpeechRate((r) => (r === 0.9 ? 0.7 : r === 0.7 ? 1.05 : 0.9))}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#EAECEF] text-[11px] font-bold text-[#4B5563] hover:text-[#111827] cursor-pointer tabular-nums"
              title="Đổi tốc độ đọc"
            >
              Tốc độ: {speechRate}x
            </button>

            {lang === "ja" && (
              <button
                type="button"
                onClick={() => setShowFurigana((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  showFurigana
                    ? "bg-[#FFF1F3] border-[#FBD5DC] text-[#C81E45]"
                    : "bg-white border-[#EAECEF] text-[#4B5563]"
                }`}
              >
                Furigana: {showFurigana ? "Bật" : "Tắt"}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowTranslation((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                showTranslation
                  ? "bg-[#FFF1F3] border-[#FBD5DC] text-[#C81E45]"
                  : "bg-white border-[#EAECEF] text-[#4B5563]"
              }`}
            >
              Dịch Việt: {showTranslation ? "Hiện" : "Ẩn"}
            </button>
          </div>

          <div className="flex items-center gap-1">
            {(["sm", "md", "lg"] as const).map((sz, i) => (
              <button
                key={sz}
                type="button"
                onClick={() => setFontSize(sz)}
                className={`px-2 py-1 rounded-md text-xs font-bold cursor-pointer border ${
                  fontSize === sz
                    ? "bg-[#111827] text-white border-[#111827]"
                    : "bg-white text-[#6B7280] border-[#EAECEF] hover:text-[#111827]"
                }`}
              >
                {i === 0 ? "A-" : i === 1 ? "A" : "A+"}
              </button>
            ))}
          </div>
        </div>

        {/* Title */}
        <div className="space-y-1.5">
          <h3
            className={`text-lg sm:text-xl font-extrabold text-[#111827] leading-relaxed ${
              lang === "ja" ? "font-jp" : ""
            }`}
          >
            {lang === "ja" ? (
              <RubyText
                text={result.easyTitle}
                showFurigana={showFurigana}
                onClickWord={(word, reading) =>
                  setMaziiWord({ query: word, furigana: reading })
                }
              />
            ) : (
              result.easyTitle
            )}
          </h3>
          {showTranslation && result.titleVi && (
            <p className="text-sm font-semibold text-[#C81E45]">
              {result.titleVi}
            </p>
          )}
          {lang === "ja" && (
            <p className="text-[11px] text-[#6B7280]">
              Mẹo: Nhấn trực tiếp vào bất kỳ từ Kanji nào trong bài để tra từ điển Mazii & lưu vào Sổ tay.
            </p>
          )}
        </div>

        {/* Paragraphs */}
        <div className="space-y-4">
          {result.paragraphs.map((para, idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl bg-white border border-[#EAECEF] space-y-2"
            >
              <div className="flex items-start justify-between gap-3">
                <p
                  className={`text-[#111827] font-medium flex-1 ${readingTextSizeClass} ${
                    lang === "ja" ? "font-jp" : ""
                  }`}
                >
                  {lang === "ja" ? (
                    <RubyText
                      text={para.text}
                      showFurigana={showFurigana}
                      onClickWord={(word, reading) =>
                        setMaziiWord({ query: word, furigana: reading })
                      }
                    />
                  ) : (
                    para.text
                  )}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    speakText(para.plainText, `${keyPrefix}-p-${idx}`, lang)
                  }
                  className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                    speakingKey === `${keyPrefix}-p-${idx}`
                      ? "bg-[#C81E45] text-white border-[#C81E45]"
                      : "bg-[#F8F9FA] text-[#4B5563] border-[#EAECEF] hover:text-[#C81E45] hover:border-[#FBD5DC]"
                  }`}
                  title="Nghe đoạn này"
                >
                  <VolumeIcon className="w-4 h-4" />
                </button>
              </div>
              {showTranslation && para.vi && (
                <p className="text-xs sm:text-sm text-[#4B5563] pt-2 border-t border-[#F1F3F5] leading-relaxed">
                  {para.vi}
                </p>
              )}
            </div>
          ))}
        </div>

        {/* Extracted Vocabulary */}
        {result.vocabulary.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-extrabold text-[#111827]">
                Từ vựng trọng tâm trong bài ({result.vocabulary.length})
              </h4>
              <span className="text-[11px] text-[#6B7280]">
                Nhấn "+ Sổ tay" để lưu ôn tập Flashcard
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {result.vocabulary.map((v, idx) => {
                const wtStyle =
                  WORD_TYPE_STYLES[v.wordType] || WORD_TYPE_STYLES["Khác"];
                return (
                  <div
                    key={`${v.kanji}-${idx}`}
                    className="p-3 rounded-xl bg-white border border-[#EAECEF] hover:border-[#FBD5DC] transition-colors flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span
                            className={`text-sm font-extrabold text-[#111827] ${
                              lang === "ja" ? "font-jp" : ""
                            }`}
                          >
                            {v.kanji}
                          </span>
                          {v.hiragana && (
                            <span className="ml-2 text-xs text-[#6B7280] font-mono">
                              {v.hiragana}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {v.level && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC]">
                              {v.level}
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${wtStyle.bg} ${wtStyle.text} ${wtStyle.border}`}
                          >
                            {v.wordType}
                          </span>
                        </div>
                      </div>

                      {v.onyomi && (
                        <div className="text-[11px] font-semibold text-[#9CA3AF]">
                          {v.onyomi}
                        </div>
                      )}
                      <div className="text-xs font-semibold text-[#374151]">
                        {v.meaning}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 pt-1.5 border-t border-[#F3F4F6]">
                      <button
                        type="button"
                        onClick={() =>
                          speakText(
                            lang === "ja" ? v.hiragana || v.kanji : v.kanji,
                            `${keyPrefix}-v-${idx}`,
                            lang
                          )
                        }
                        className="px-2 py-1 rounded-lg bg-[#F8F9FA] hover:bg-[#F3F4F6] text-[#4B5563] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        title="Nghe phát âm"
                      >
                        <VolumeIcon className="w-3 h-3" />
                        <span>Nghe</span>
                      </button>
                      {lang === "ja" && (
                        <button
                          type="button"
                          onClick={() =>
                            setMaziiWord({
                              query: v.kanji,
                              furigana: v.hiragana,
                              meaning: v.meaning,
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-[#F8F9FA] hover:bg-[#FFF1F3] hover:text-[#C81E45] text-[#4B5563] text-[11px] font-bold cursor-pointer"
                        >
                          Tra Mazii
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotebookWord(v)}
                        className="px-2.5 py-1 rounded-lg bg-[#FFF1F3] hover:bg-[#C81E45] text-[#C81E45] hover:text-white border border-[#FBD5DC] text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <BookmarkIcon className="w-3 h-3" />
                        <span>+ Sổ tay</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Grammar / Collocation Notes */}
        {result.grammarNotes.length > 0 && (
          <div className="space-y-2.5 pt-2">
            <h4 className="text-sm font-extrabold text-[#111827]">
              {lang === "ja"
                ? "Điểm ngữ pháp nổi bật"
                : "Cấu trúc & Collocations đáng chú ý"}
            </h4>
            <div className="space-y-2">
              {result.grammarNotes.map((g, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-[#FFFBF2] border border-[#EFE3C8] space-y-1"
                >
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-sm font-extrabold text-[#C81E45]">
                      {g.pattern}
                    </span>
                    <span className="text-xs font-bold text-[#111827]">
                      — {g.meaning}
                    </span>
                  </div>
                  <p className="text-xs text-[#4B5563] leading-relaxed">
                    {g.explanation}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] pb-16">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5">
        {/* Page Header */}
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-[#C81E45] bg-[#FFF1F3] border border-[#FBD5DC] px-2.5 py-0.5 rounded-full">
                {newsLang === "ja"
                  ? "NHK News & Yahoo JP"
                  : "BBC News World"}
              </span>
              <span className="text-xs text-[#6B7280] font-medium">
                Cập nhật tin tức thực tế mỗi ngày · Hỗ trợ Furigana, TTS & Lưu Sổ tay
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827]">
              Đọc báo luyện ngôn ngữ
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Language Quick Switcher */}
            <div className="inline-flex p-1 rounded-xl bg-[#F3F4F6] border border-[#EAECEF]">
              <button
                type="button"
                onClick={() => {
                  setNewsLang("ja");
                  setActiveCategory("top");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  newsLang === "ja"
                    ? "bg-white text-[#C81E45] shadow-2xs"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                🇯🇵 Báo Tiếng Nhật
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewsLang("en");
                  setActiveCategory("top");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  newsLang === "en"
                    ? "bg-white text-[#C81E45] shadow-2xs"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                🇬🇧 Báo Tiếng Anh
              </button>
            </div>

            {newsLang === "ja" && (
              <a
                href="https://news.web.nhk/news/easy/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-xl bg-[#FFF1F3] hover:bg-[#FBD5DC]/60 border border-[#FBD5DC] text-[#C81E45] text-xs font-bold transition-colors whitespace-nowrap"
              >
                Mở NHK News Web Easy ↗
              </a>
            )}
          </div>
        </header>

        {/* Top Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECEF]">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setReaderTab("feed")}
              className={`pb-3 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                readerTab === "feed"
                  ? "border-[#C81E45] text-[#C81E45]"
                  : "border-transparent text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              Tin tức hôm nay ({articles.length})
            </button>
            <button
              type="button"
              onClick={() => setReaderTab("paste")}
              className={`pb-3 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                readerTab === "paste"
                  ? "border-[#C81E45] text-[#C81E45]"
                  : "border-transparent text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              Dán bài báo tự do (NHK Easy / Báo bất kỳ)
            </button>
          </div>

          {readerTab === "feed" && (
            <button
              type="button"
              onClick={() => fetchFeed(newsLang, activeCategory)}
              disabled={loadingFeed}
              className="mb-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#EAECEF] hover:border-[#C81E45] text-xs font-bold text-[#374151] hover:text-[#C81E45] cursor-pointer disabled:opacity-50"
            >
              <RefreshIcon
                className={`w-3.5 h-3.5 ${loadingFeed ? "animate-spin" : ""}`}
              />
              <span>Làm mới tin</span>
            </button>
          )}
        </div>

        {/* TAB 1: LIVE RSS FEED + INTERACTIVE READER */}
        {readerTab === "feed" && (
          <div className="space-y-4">
            {/* Category Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => {
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                      active
                        ? "bg-[#C81E45] text-white border-[#C81E45]"
                        : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {feedError && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                {feedError}
              </div>
            )}

            {/* 12-Col Full-Width Split: Article List (5) + Reader (7) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT: Article List */}
              <aside className="lg:col-span-5 bg-white rounded-2xl border border-[#EAECEF] overflow-hidden">
                <div className="p-3 border-b border-[#EAECEF]">
                  <div className="relative">
                    <SearchIcon className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm tiêu đề bản tin..."
                      className="w-full h-9 pl-9 pr-3 rounded-xl bg-[#F8F9FA] border border-[#EAECEF] text-xs text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:bg-white focus:border-[#C81E45]"
                    />
                  </div>
                </div>

                {loadingFeed ? (
                  <div className="p-10 text-center space-y-2">
                    <div className="w-6 h-6 border-2 border-[#C81E45] border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-xs font-semibold text-[#6B7280]">
                      Đang tải tin tức mới nhất...
                    </p>
                  </div>
                ) : filteredArticles.length === 0 ? (
                  <div className="p-10 text-center text-xs text-[#6B7280]">
                    Không tìm thấy bản tin phù hợp.
                  </div>
                ) : (
                  <div className="divide-y divide-[#F1F3F5] max-h-[720px] overflow-y-auto">
                    {filteredArticles.map((item) => {
                      const isSelected = selectedArticle?.id === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedArticle(item)}
                          className={`w-full text-left p-4 transition-colors cursor-pointer block ${
                            isSelected
                              ? "bg-[#FFF1F3]/75 border-l-4 border-l-[#C81E45]"
                              : "hover:bg-[#FAFAFB] border-l-4 border-l-transparent"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280] mb-1">
                            <span className="font-bold text-[#C81E45]">
                              {item.source} · {item.category}
                            </span>
                            <span className="shrink-0 tabular-nums">
                              {formatRelativeDate(item.pubDate)}
                            </span>
                          </div>
                          <h3
                            className={`text-sm font-extrabold text-[#111827] leading-snug line-clamp-2 ${
                              item.lang === "ja" ? "font-jp" : ""
                            }`}
                          >
                            {item.title}
                          </h3>
                          <p
                            className={`text-xs text-[#6B7280] mt-1 line-clamp-2 leading-relaxed ${
                              item.lang === "ja" ? "font-jp" : ""
                            }`}
                          >
                            {item.summary}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </aside>

              {/* RIGHT: Interactive Article Reader */}
              <section className="lg:col-span-7 bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-6 space-y-5">
                {!selectedArticle ? (
                  <div className="py-16 text-center text-sm text-[#6B7280]">
                    Chọn một bản tin ở danh sách bên trái để bắt đầu đọc và học từ vựng.
                  </div>
                ) : (
                  <>
                    {/* Article Header */}
                    <div className="space-y-2.5 pb-4 border-b border-[#EAECEF]">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-[#C81E45] bg-[#FFF1F3] border border-[#FBD5DC] px-2.5 py-0.5 rounded-full">
                            {selectedArticle.source}
                          </span>
                          <span className="text-[#6B7280] font-medium">
                            {selectedArticle.category}
                          </span>
                          <span className="text-[#9CA3AF]">·</span>
                          <span className="text-[#6B7280] tabular-nums">
                            {formatRelativeDate(selectedArticle.pubDate)}
                          </span>
                        </div>
                        <a
                          href={selectedArticle.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-bold text-[#374151] hover:text-[#C81E45] underline underline-offset-4"
                        >
                          Đọc bài gốc ↗
                        </a>
                      </div>

                      <h2
                        className={`text-lg sm:text-2xl font-extrabold text-[#111827] leading-snug ${
                          selectedArticle.lang === "ja" ? "font-jp" : ""
                        }`}
                      >
                        {selectedArticle.title}
                      </h2>

                      <p
                        className={`text-sm text-[#374151] leading-relaxed bg-[#F8F9FA] p-3.5 rounded-xl border border-[#EAECEF] ${
                          selectedArticle.lang === "ja" ? "font-jp" : ""
                        }`}
                      >
                        {selectedArticle.summary}
                      </p>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={analyzingMode !== null}
                          onClick={() => handleAnalyzeArticle("easy")}
                          className="px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-60 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer inline-flex items-center gap-2"
                        >
                          {analyzingMode === "easy" && (
                            <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          )}
                          <span>
                            {selectedArticle.lang === "ja"
                              ? "✨ Đọc bản Easy (N4–N3) + Furigana"
                              : "✨ Đọc bản Easy (B1) + Từ vựng"}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={analyzingMode !== null}
                          onClick={() => handleAnalyzeArticle("original")}
                          className="px-4 py-2 rounded-xl bg-white hover:bg-[#F8F9FA] disabled:opacity-60 border border-[#EAECEF] hover:border-[#C81E45] text-[#111827] text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-2"
                        >
                          {analyzingMode === "original" && (
                            <span className="w-3.5 h-3.5 border-2 border-[#C81E45] border-t-transparent rounded-full animate-spin" />
                          )}
                          <span>
                            {selectedArticle.lang === "ja"
                              ? "Gắn Furigana & Dịch tin gốc"
                              : "Dịch & Trích từ vựng tin gốc"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            speakText(
                              `${selectedArticle.title}。 ${selectedArticle.summary}`,
                              `raw-${selectedArticle.id}`,
                              selectedArticle.lang
                            )
                          }
                          className="px-3.5 py-2 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <VolumeIcon className="w-3.5 h-3.5" />
                          <span>
                            {speakingKey === `raw-${selectedArticle.id}`
                              ? "Dừng đọc"
                              : "Nghe nhanh"}
                          </span>
                        </button>
                      </div>
                    </div>

                    {analyzeError && (
                      <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                        {analyzeError}
                      </div>
                    )}

                    {analyzingMode && (
                      <div className="p-8 rounded-xl bg-[#FFF1F3]/50 border border-[#FBD5DC] text-center space-y-2">
                        <div className="w-7 h-7 border-2 border-[#C81E45] border-t-transparent rounded-full animate-spin mx-auto" />
                        <p className="text-xs font-bold text-[#9F1239]">
                          {selectedArticle.lang === "ja"
                            ? "AI đang biên soạn bản đọc có Furigana, dịch tiếng Việt và trích xuất từ vựng..."
                            : "AI đang phân tích bài báo, dịch tiếng Việt và trích xuất từ vựng IPA..."}
                        </p>
                      </div>
                    )}

                    {!analyzingMode && activeAnalysis &&
                      renderAnalysisContent(
                        activeAnalysis,
                        selectedArticle.lang,
                        selectedArticle.id
                      )}
                  </>
                )}
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: CUSTOM ARTICLE PASTE READER */}
        {readerTab === "paste" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <form
              onSubmit={handleAnalyzePaste}
              className="lg:col-span-5 bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5 space-y-4"
            >
              <div>
                <h2 className="text-base font-extrabold text-[#111827]">
                  Dán bài báo để đọc & học
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Copy bất kỳ đoạn tin nào từ NHK News Web Easy, Asahi, BBC... để tự động gắn Furigana, dịch từng đoạn và trích xuất từ vựng lưu vào Sổ tay.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#374151]">
                  Tiêu đề bài báo (không bắt buộc)
                </label>
                <input
                  type="text"
                  value={pasteTitle}
                  onChange={(e) => setPasteTitle(e.target.value)}
                  maxLength={250}
                  placeholder={
                    newsLang === "ja"
                      ? "VD: 日本の新しい新幹線..."
                      : "e.g. Global climate summit reaches deal..."
                  }
                  className="w-full px-3.5 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-xs sm:text-sm focus:outline-none focus:bg-white focus:border-[#C81E45]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#374151]">
                  Nội dung bài báo ({pasteContent.length}/4000)
                </label>
                <textarea
                  value={pasteContent}
                  onChange={(e) => setPasteContent(e.target.value)}
                  maxLength={4000}
                  rows={8}
                  required
                  placeholder={
                    newsLang === "ja"
                      ? "Dán đoạn văn bản tiếng Nhật vào đây..."
                      : "Paste your English news article text here..."
                  }
                  className="w-full p-3.5 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-xs sm:text-sm leading-relaxed focus:outline-none focus:bg-white focus:border-[#C81E45]"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F3F4F6] rounded-xl">
                <button
                  type="button"
                  onClick={() => setPasteMode("original")}
                  className={`py-2 px-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    pasteMode === "original"
                      ? "bg-white text-[#C81E45] shadow-2xs"
                      : "text-[#4B5563]"
                  }`}
                >
                  Giữ nguyên + Dịch
                </button>
                <button
                  type="button"
                  onClick={() => setPasteMode("easy")}
                  className={`py-2 px-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    pasteMode === "easy"
                      ? "bg-white text-[#C81E45] shadow-2xs"
                      : "text-[#4B5563]"
                  }`}
                >
                  Viết lại bản Easy
                </button>
              </div>

              {pasteError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  {pasteError}
                </div>
              )}

              <button
                type="submit"
                disabled={analyzingPaste || !pasteContent.trim()}
                className="w-full py-2.5 px-4 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-60 text-white text-sm font-bold shadow-xs transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {analyzingPaste && (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                )}
                <span>
                  {analyzingPaste
                    ? "Đang phân tích bài báo..."
                    : "Phân tích & Đọc ngay"}
                </span>
              </button>
            </form>

            <section className="lg:col-span-7 bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-6">
              {analyzingPaste ? (
                <div className="py-16 text-center space-y-2">
                  <div className="w-7 h-7 border-2 border-[#C81E45] border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-xs font-bold text-[#9F1239]">
                    Đang gắn Furigana, dịch từng đoạn và trích xuất từ vựng...
                  </p>
                </div>
              ) : pasteResult ? (
                renderAnalysisContent(pasteResult, newsLang, "paste")
              ) : (
                <div className="py-16 text-center space-y-2 text-[#6B7280]">
                  <p className="text-sm font-bold text-[#111827]">
                    Chưa có bài báo nào được phân tích
                  </p>
                  <p className="text-xs max-w-md mx-auto">
                    Dán nội dung bài báo ở khung bên trái rồi nhấn &quot;Phân tích &amp; Đọc ngay&quot; để đọc song ngữ, nghe phát âm và lưu từ vựng vào Sổ tay.
                  </p>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Add to Notebook Modal */}
      {notebookWord && (
        <AddToNotebookModal
          selectedWord={{
            kanji: notebookWord.kanji,
            hiragana: notebookWord.hiragana,
            onyomi: notebookWord.onyomi,
            meaning: notebookWord.meaning,
            phonetic: notebookWord.hiragana,
            wordType: notebookWord.wordType,
          }}
          onClose={() => setNotebookWord(null)}
        />
      )}

      {/* Mazii Quick Lookup Modal (Japanese) */}
      {maziiWord && (
        <MaziiQuickLookupModal
          isOpen={true}
          onClose={() => setMaziiWord(null)}
          queryWord={maziiWord.query}
          initialFurigana={maziiWord.furigana}
          initialMeaning={maziiWord.meaning}
        />
      )}
    </div>
  );
}

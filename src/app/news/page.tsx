"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  const newsLang: "ja" | "en" = activeLanguage.code === "en" ? "en" : "ja";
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
  const activeArticleIdRef = useRef<string | null>(null);
  const [analysisCache, setAnalysisCache] = useState<
    Record<string, AnalyzedNewsResult>
  >({});
  const analysisCacheRef = useRef<Record<string, AnalyzedNewsResult>>({});
  const [analyzingKeys, setAnalyzingKeys] = useState<Record<string, boolean>>(
    {}
  );
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [activeAnalysisKey, setActiveAnalysisKey] = useState<string | null>(
    null
  );

  useEffect(() => {
    analysisCacheRef.current = analysisCache;
  }, [analysisCache]);

  useEffect(() => {
    activeArticleIdRef.current = selectedArticle?.id || null;
  }, [selectedArticle]);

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

  // Reset feed category & custom analysis when app's active language changes
  useEffect(() => {
    setActiveCategory("top");
    setSelectedArticle(null);
    activeArticleIdRef.current = null;
    setActiveAnalysisKey(null);
    setAnalyzeError(null);
    setPasteResult(null);
    setPasteError(null);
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
            return null;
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

  const stopSpeech = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingKey(null);
  }, []);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return articles;
    return articles.filter(
      (a) =>
        a.title.toLowerCase().includes(q) || a.summary.toLowerCase().includes(q)
    );
  }, [articles, searchQuery]);

  const handleAnalyzeArticle = useCallback(
    async (mode: "easy" | "original", targetArticle?: NewsArticleItem) => {
      const article = targetArticle || selectedArticle;
      if (!article) return;
      const cacheKey = `${article.id}:${mode}`;
      if (analysisCacheRef.current[cacheKey]) {
        if (activeArticleIdRef.current === article.id) {
          setActiveAnalysisKey(cacheKey);
          setAnalyzeError(null);
        }
        return;
      }
      if (analyzingKeys[cacheKey]) return;

      setAnalyzingKeys((prev) => ({ ...prev, [cacheKey]: true }));
      if (activeArticleIdRef.current === article.id) {
        setAnalyzeError(null);
      }
      try {
        const res = await fetch("/api/news/analyze", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Silent-Loading": "1",
          },
          body: JSON.stringify({
            lang: article.lang,
            mode,
            title: article.title,
            content: article.summary,
          }),
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          if (activeArticleIdRef.current === article.id) {
            setAnalyzeError(data.error || "Không thể phân tích bài báo.");
          }
          return;
        }
        setAnalysisCache((prev) => {
          const next = { ...prev, [cacheKey]: data };
          analysisCacheRef.current = next;
          return next;
        });
        if (activeArticleIdRef.current === article.id) {
          setActiveAnalysisKey(cacheKey);
        }
      } catch {
        if (activeArticleIdRef.current === article.id) {
          setAnalyzeError("Lỗi kết nối khi phân tích bài báo.");
        }
      } finally {
        setAnalyzingKeys((prev) => {
          const next = { ...prev };
          delete next[cacheKey];
          return next;
        });
      }
    },
    [selectedArticle, analyzingKeys]
  );

  const handleSelectArticle = useCallback(
    (article: NewsArticleItem) => {
      stopSpeech();
      setSelectedArticle(article);
      activeArticleIdRef.current = article.id;
      setAnalyzeError(null);

      const origKey = `${article.id}:original`;
      const easyKey = `${article.id}:easy`;
      if (analysisCacheRef.current[origKey]) {
        setActiveAnalysisKey(origKey);
      } else if (analysisCacheRef.current[easyKey]) {
        setActiveAnalysisKey(easyKey);
      } else {
        setActiveAnalysisKey(null);
        // Japanese articles immediately show Furigana on entering detail view
        if (article.lang === "ja") {
          setShowFurigana(true);
          void handleAnalyzeArticle("original", article);
        }
      }

      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [stopSpeech, handleAnalyzeArticle]
  );

  const handleBackToList = useCallback(() => {
    stopSpeech();
    setSelectedArticle(null);
    activeArticleIdRef.current = null;
    setActiveAnalysisKey(null);
    setAnalyzeError(null);
  }, [stopSpeech]);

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

  const activeAnalysis =
    selectedArticle &&
    activeAnalysisKey &&
    activeAnalysisKey.startsWith(`${selectedArticle.id}:`)
      ? analysisCache[activeAnalysisKey] || null
      : null;

  const isAnalyzingOriginal = selectedArticle
    ? Boolean(analyzingKeys[`${selectedArticle.id}:original`])
    : false;
  const isAnalyzingEasy = selectedArticle
    ? Boolean(analyzingKeys[`${selectedArticle.id}:easy`])
    : false;
  const isAnalyzingCurrent = isAnalyzingOriginal || isAnalyzingEasy;
  const activeMode: "easy" | "original" | null =
    activeAnalysisKey && selectedArticle
      ? activeAnalysisKey === `${selectedArticle.id}:easy`
        ? "easy"
        : activeAnalysisKey === `${selectedArticle.id}:original`
        ? "original"
        : null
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

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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
              {newsLang === "ja" ? "Đọc báo Tiếng Nhật" : "Đọc báo Tiếng Anh"}
            </h1>
          </div>

          {newsLang === "ja" && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href="https://news.web.nhk/news/easy/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-xl bg-[#FFF1F3] hover:bg-[#FBD5DC]/60 border border-[#FBD5DC] text-[#C81E45] text-xs font-bold transition-colors whitespace-nowrap"
              >
                Mở NHK News Web Easy ↗
              </a>
            </div>
          )}
        </header>

        {/* Top Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECEF]">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => {
                setReaderTab("feed");
                if (selectedArticle) handleBackToList();
              }}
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

        {/* TAB 1: LIVE RSS FEED — LIST FIRST, CLICK TO OPEN FULL DETAIL */}
        {readerTab === "feed" && !selectedArticle && (
          <div className="space-y-4">
            {/* Category Pills + Search Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {categories.map((cat) => {
                  const active = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setActiveCategory(cat.id);
                        handleBackToList();
                      }}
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

              <div className="relative w-full lg:w-80 shrink-0">
                <SearchIcon className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tiêu đề bản tin..."
                  className="w-full h-9 pl-9 pr-3 rounded-xl bg-white border border-[#EAECEF] text-xs text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45]"
                />
              </div>
            </div>

            {feedError && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                {feedError}
              </div>
            )}

            {loadingFeed ? (
              <div className="bg-white rounded-2xl border border-[#EAECEF] py-16 text-center space-y-2">
                <div className="w-7 h-7 border-2 border-[#C81E45] border-t-transparent rounded-full animate-spin mx-auto" />
                <p className="text-xs font-semibold text-[#6B7280]">
                  Đang tải tin tức mới nhất...
                </p>
              </div>
            ) : filteredArticles.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#EAECEF] py-16 text-center text-sm text-[#6B7280]">
                Không tìm thấy bản tin phù hợp.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredArticles.map((item) => {
                  const hasCachedAnalysis = Boolean(
                    analysisCache[`${item.id}:original`] ||
                      analysisCache[`${item.id}:easy`]
                  );
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectArticle(item)}
                      className="group text-left bg-white rounded-2xl border border-[#EAECEF] hover:border-[#C81E45]/60 hover:shadow-md transition-all overflow-hidden flex flex-col cursor-pointer"
                    >
                      {item.image && (
                        <div className="w-full aspect-[16/9] bg-[#F3F4F6] overflow-hidden">
                          <img
                            src={item.image}
                            alt={item.title}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        </div>
                      )}

                      <div className="p-4 flex flex-col flex-1 gap-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-[#C81E45] bg-[#FFF1F3] border border-[#FBD5DC] px-2 py-0.5 rounded-full truncate">
                            {item.source} · {item.category}
                          </span>
                          <span className="shrink-0 text-[#6B7280] tabular-nums">
                            {formatRelativeDate(item.pubDate)}
                          </span>
                        </div>

                        <h3
                          className={`text-[15px] font-extrabold text-[#111827] group-hover:text-[#C81E45] transition-colors leading-snug line-clamp-2 ${
                            item.lang === "ja" ? "font-jp" : ""
                          }`}
                        >
                          {item.title}
                        </h3>

                        <p
                          className={`text-xs text-[#6B7280] line-clamp-3 leading-relaxed flex-1 ${
                            item.lang === "ja" ? "font-jp" : ""
                          }`}
                        >
                          {item.summary}
                        </p>

                        <div className="flex items-center justify-between pt-2.5 mt-auto border-t border-[#F3F4F6] text-[11px]">
                          <span className="font-semibold text-[#6B7280]">
                            {item.lang === "ja"
                              ? hasCachedAnalysis
                                ? "Đã có Furigana & Dịch"
                                : "Tự động hiện Furigana khi mở"
                              : hasCachedAnalysis
                              ? "Đã có bản dịch & từ vựng"
                              : "Nhấn để đọc & học từ vựng"}
                          </span>
                          <span className="font-extrabold text-[#C81E45] group-hover:translate-x-0.5 transition-transform">
                            Đọc chi tiết →
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 1 DETAIL VIEW: FULL-WIDTH ARTICLE READER */}
        {readerTab === "feed" && selectedArticle && (
          <section className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-6 lg:p-8 space-y-5">
            {/* Top Navigation Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EAECEF]">
              <button
                type="button"
                onClick={handleBackToList}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F8F9FA] hover:bg-[#FFF1F3] border border-[#EAECEF] hover:border-[#FBD5DC] text-xs font-bold text-[#111827] hover:text-[#C81E45] transition-colors cursor-pointer"
              >
                <span aria-hidden="true">←</span>
                <span>Quay lại danh sách bài báo</span>
              </button>

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-extrabold text-[#C81E45] bg-[#FFF1F3] border border-[#FBD5DC] px-2.5 py-1 rounded-full">
                  {selectedArticle.source}
                </span>
                <span className="text-[#6B7280] font-medium">
                  {selectedArticle.category}
                </span>
                <span className="text-[#9CA3AF]">·</span>
                <span className="text-[#6B7280] tabular-nums">
                  {formatRelativeDate(selectedArticle.pubDate)}
                </span>
                <a
                  href={selectedArticle.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-[#374151] hover:text-[#C81E45] underline underline-offset-4"
                >
                  Đọc bài gốc ↗
                </a>
              </div>
            </div>

            {/* Mode Switcher Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isAnalyzingCurrent}
                  onClick={() => handleAnalyzeArticle("original")}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-2 border disabled:opacity-60 ${
                    activeMode === "original"
                      ? "bg-[#C81E45] text-white border-[#C81E45] shadow-xs"
                      : "bg-white hover:bg-[#F8F9FA] border-[#EAECEF] hover:border-[#C81E45] text-[#111827]"
                  }`}
                >
                  {isAnalyzingOriginal && (
                    <span
                      className={`w-3.5 h-3.5 border-2 border-t-transparent rounded-full animate-spin ${
                        activeMode === "original"
                          ? "border-white"
                          : "border-[#C81E45]"
                      }`}
                    />
                  )}
                  <span>
                    {selectedArticle.lang === "ja"
                      ? "Bản gốc + Furigana"
                      : "Dịch & Trích từ vựng tin gốc"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isAnalyzingCurrent}
                  onClick={() => handleAnalyzeArticle("easy")}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-2 border disabled:opacity-60 ${
                    activeMode === "easy"
                      ? "bg-[#C81E45] text-white border-[#C81E45] shadow-xs"
                      : "bg-white hover:bg-[#F8F9FA] border-[#EAECEF] hover:border-[#C81E45] text-[#111827]"
                  }`}
                >
                  {isAnalyzingEasy && (
                    <span
                      className={`w-3.5 h-3.5 border-2 border-t-transparent rounded-full animate-spin ${
                        activeMode === "easy"
                          ? "border-white"
                          : "border-[#C81E45]"
                      }`}
                    />
                  )}
                  <span>
                    {selectedArticle.lang === "ja"
                      ? "✨ Bản Easy (N4–N3) + Furigana"
                      : "✨ Bản Easy (B1) + Từ vựng"}
                  </span>
                </button>
              </div>

              {!activeAnalysis && (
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
              )}
            </div>

            {analyzeError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex flex-wrap items-center justify-between gap-2">
                <span>{analyzeError}</span>
                <button
                  type="button"
                  onClick={() =>
                    handleAnalyzeArticle(activeMode || "original")
                  }
                  className="px-3 py-1 rounded-lg bg-white border border-red-200 hover:border-red-400 text-red-700 font-bold cursor-pointer"
                >
                  Thử lại
                </button>
              </div>
            )}

            {isAnalyzingCurrent && (
              <div className="p-4 rounded-xl bg-[#FFF1F3]/70 border border-[#FBD5DC] flex items-center gap-3">
                <div className="w-5 h-5 border-2 border-[#C81E45] border-t-transparent rounded-full animate-spin shrink-0" />
                <p className="text-xs sm:text-sm font-bold text-[#9F1239]">
                  {selectedArticle.lang === "ja"
                    ? isAnalyzingEasy
                      ? "AI đang viết lại bản Easy (N4–N3) kèm Furigana, dịch tiếng Việt và trích xuất từ vựng..."
                      : "AI đang tự động gắn Furigana, dịch tiếng Việt và trích xuất từ vựng..."
                    : "AI đang phân tích bài báo, dịch tiếng Việt và trích xuất từ vựng IPA..."}
                </p>
              </div>
            )}

            {activeAnalysis ? (
              <div className="space-y-5">
                {selectedArticle.image && (
                  <div className="w-full max-w-3xl aspect-[16/9] rounded-2xl overflow-hidden bg-[#F3F4F6] border border-[#EAECEF]">
                    <img
                      src={selectedArticle.image}
                      alt={selectedArticle.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                {renderAnalysisContent(
                  activeAnalysis,
                  selectedArticle.lang,
                  selectedArticle.id
                )}
              </div>
            ) : (
              <div className="space-y-4">
                {selectedArticle.image && (
                  <div className="w-full max-w-3xl aspect-[16/9] rounded-2xl overflow-hidden bg-[#F3F4F6] border border-[#EAECEF]">
                    <img
                      src={selectedArticle.image}
                      alt={selectedArticle.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <h2
                  className={`text-xl sm:text-2xl font-extrabold text-[#111827] leading-snug ${
                    selectedArticle.lang === "ja" ? "font-jp" : ""
                  }`}
                >
                  {selectedArticle.title}
                </h2>
                <p
                  className={`text-sm sm:text-base text-[#374151] leading-relaxed bg-[#F8F9FA] p-4 rounded-xl border border-[#EAECEF] ${
                    selectedArticle.lang === "ja" ? "font-jp" : ""
                  }`}
                >
                  {selectedArticle.summary}
                </p>
              </div>
            )}
          </section>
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

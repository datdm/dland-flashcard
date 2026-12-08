"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { searchMultilingualDictionary, DictionaryItem } from "@/lib/services/dictionaryService";
import { useProgress } from "@/hooks/useProgress";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import AddToNotebookModal from "@/components/AddToNotebookModal";
import KanjiDrawModal from "@/components/KanjiDrawModal";
import MaziiQuickLookupModal from "@/components/MaziiQuickLookupModal";
import { PenIcon, VolumeIcon } from "@/components/NavIcons";

interface StarterDictionaryItem extends DictionaryItem {
  posTag: "noun" | "verb" | "adj";
  romaji?: string;
  example?: string;
}

const STARTER_WORDS_BY_LANG: Record<string, StarterDictionaryItem[]> = {
  ja: [
    {
      id: "starter-ja-1",
      kanji: "勉強",
      hiragana: "べんきょう",
      romaji: "benkyou",
      meaning: "Học tập",
      level: "N5",
      posTag: "noun",
      example: "毎日日本語を勉強します。",
    },
    {
      id: "starter-ja-2",
      kanji: "図書館",
      hiragana: "としょかん",
      romaji: "toshokan",
      meaning: "Thư viện",
      level: "N5",
      posTag: "noun",
      example: "図書館で本を読みます。",
    },
    {
      id: "starter-ja-3",
      kanji: "食べる",
      hiragana: "たべる",
      romaji: "taberu",
      meaning: "Ăn",
      level: "N5",
      posTag: "verb",
      example: "朝ごはんを食べました。",
    },
    {
      id: "starter-ja-4",
      kanji: "静か",
      hiragana: "しずか",
      romaji: "shizuka",
      meaning: "Yên tĩnh",
      level: "N5",
      posTag: "adj",
      example: "ここはとても静かです。",
    },
    {
      id: "starter-ja-5",
      kanji: "継続",
      hiragana: "けいぞく",
      romaji: "keizoku",
      meaning: "Sự duy trì, liên tục",
      level: "N3",
      posTag: "noun",
      example: "継続は力なり。",
    },
  ],
  en: [
    {
      id: "starter-en-1",
      kanji: "Routine",
      hiragana: "/ruːˈtiːn/",
      romaji: "/ruːˈtiːn/",
      meaning: "Thói quen, lịch trình thường ngày",
      level: "Band 5.0-5.5",
      posTag: "noun",
      example: "Having a study routine helps you stay focused.",
    },
    {
      id: "starter-en-2",
      kanji: "Achieve",
      hiragana: "/əˈtʃiːv/",
      romaji: "/əˈtʃiːv/",
      meaning: "Đạt được, hoàn thành",
      level: "Band 5.0-5.5",
      posTag: "verb",
      example: "She worked hard to achieve IELTS 7.5.",
    },
    {
      id: "starter-en-3",
      kanji: "Essential",
      hiragana: "/ɪˈsen.ʃəl/",
      romaji: "/ɪˈsen.ʃəl/",
      meaning: "Thiết yếu, cực kỳ quan trọng",
      level: "Band 6.0-6.5",
      posTag: "adj",
      example: "Vocabulary is essential for reading comprehension.",
    },
  ],
  de: [
    {
      id: "starter-de-1",
      kanji: "die Bibliothek",
      hiragana: "/biblioˈteːk/",
      romaji: "/biblioˈteːk/",
      meaning: "Thư viện",
      level: "A1",
      posTag: "noun",
      example: "Ich lerne oft in der Bibliothek.",
    },
    {
      id: "starter-de-2",
      kanji: "lernen",
      hiragana: "/ˈlɛʁnən/",
      romaji: "/ˈlɛʁnən/",
      meaning: "Học tập",
      level: "A1",
      posTag: "verb",
      example: "Wir lernen jeden Tag Deutsch.",
    },
    {
      id: "starter-de-3",
      kanji: "ruhig",
      hiragana: "/ˈʁuːɪç/",
      romaji: "/ˈʁuːɪç/",
      meaning: "Yên tĩnh, bình tĩnh",
      level: "A1",
      posTag: "adj",
      example: "Das Zimmer ist sehr ruhig.",
    },
  ],
};

function inferPosTag(item: DictionaryItem): "noun" | "verb" | "adj" {
  const starter = item as Partial<StarterDictionaryItem>;
  if (starter.posTag) return starter.posTag;
  const text = `${item.meaning || ""} ${item.phonetic || ""} ${item.hiragana || ""}`.toLowerCase();
  if (
    text.includes("động từ") ||
    text.includes("verb") ||
    (item.hiragana && (item.hiragana.endsWith("る") || item.hiragana.endsWith("う") || item.hiragana.endsWith("く") || item.hiragana.endsWith("す") || item.hiragana.endsWith("む") || item.hiragana.endsWith("ぶ") || item.hiragana.endsWith("ぬ") || item.hiragana.endsWith("つ")))
  ) {
    return "verb";
  }
  if (
    text.includes("tính từ") ||
    text.includes("adj") ||
    (item.hiragana && item.hiragana.endsWith("い") && item.hiragana.length >= 2)
  ) {
    return "adj";
  }
  return "noun";
}

function DictionarySearchContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") || "";

  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<DictionaryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [activePos, setActivePos] = useState<"ALL" | "noun" | "verb" | "adj">("ALL");
  const [activeLevel, setActiveLevel] = useState<string>("ALL");
  const [selectedWordForNotebook, setSelectedWordForNotebook] = useState<DictionaryItem | null>(null);
  const [showDrawModal, setShowDrawModal] = useState<boolean>(false);
  const [quickLookupWord, setQuickLookupWord] = useState<DictionaryItem | null>(null);

  const { activeLanguage } = useLanguageSetting();
  const langCode = activeLanguage.code;
  const { getVocabProgress } = useProgress();

  // Sync URL ?q= parameter when navigating from TopHeaderBar quick search
  useEffect(() => {
    const qParam = searchParams.get("q");
    if (qParam !== null && qParam !== query) {
      setQuery(qParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    setActiveLevel("ALL");
    setActivePos("ALL");
  }, [langCode]);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const data = await searchMultilingualDictionary(query, langCode, controller.signal);
        if (!controller.signal.aborted) {
          setResults(data);
        }
      } catch (err: any) {
        if (err.name !== "AbortError") {
          console.error("Search error:", err);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, langCode]);

  const speakText = (text: string) => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang =
        langCode === "de"
          ? "de-DE"
          : langCode === "en"
          ? "en-US"
          : langCode === "ko"
          ? "ko-KR"
          : langCode === "zh"
          ? "zh-CN"
          : "ja-JP";
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    }
  };

  const starterList = STARTER_WORDS_BY_LANG[langCode] || STARTER_WORDS_BY_LANG.ja;
  const baseList: DictionaryItem[] = query.trim() ? results : starterList;

  const filteredResults = useMemo(() => {
    return baseList.filter((item) => {
      if (activePos !== "ALL" && inferPosTag(item) !== activePos) return false;
      if (activeLevel !== "ALL" && item.level !== activeLevel) return false;
      return true;
    });
  }, [baseList, activePos, activeLevel]);

  const levelOptions =
    langCode === "en"
      ? ["ALL", "Band 4.0-4.5", "Band 5.0-5.5", "Band 6.0-6.5", "Band 7.0+"]
      : langCode === "de"
      ? ["ALL", "A1", "A2", "B1", "B2"]
      : ["ALL", "N5", "N4", "N3", "N2", "N1"];

  const posFilters: Array<{ id: "ALL" | "noun" | "verb" | "adj"; label: string }> = [
    { id: "ALL", label: "Tất cả" },
    { id: "noun", label: "Danh từ" },
    { id: "verb", label: "Động từ" },
    { id: "adj", label: "Tính từ" },
  ];

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5">
      {/* Page Heading */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-[#111827] tracking-tight">
          Tra cứu từ điển
        </h1>
        <p className="text-xs sm:text-[13px] text-[#6B7280] mt-1">
          Tìm kiếm tức thì, nghe phát âm chuẩn và lưu trực tiếp vào sổ tay cá nhân.
        </p>
      </div>

      {/* Search & Filter Card (Exact Mockup Design) */}
      <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  (e.target as HTMLInputElement).blur();
                }
              }}
              placeholder="Nhập từ vựng, cách đọc hoặc nghĩa tiếng Việt..."
              className="w-full rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10 transition-all"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#4B5563] text-sm p-1 cursor-pointer"
                aria-label="Xóa từ khóa"
              >
                ✕
              </button>
            )}
          </div>

          {langCode === "ja" && (
            <button
              type="button"
              onClick={() => setShowDrawModal((prev) => !prev)}
              className={`h-[42px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                showDrawModal
                  ? "bg-[#C81E45] text-white border-[#C81E45]"
                  : "bg-white hover:bg-[#FFF1F3] text-[#374151] hover:text-[#C81E45] border-[#E5E7EB] hover:border-[#FBD5DC]"
              }`}
              title={showDrawModal ? "Đóng bảng vẽ Kanji" : "Vẽ nét chữ Hán Kanji để tra từ"}
            >
              <PenIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{showDrawModal ? "Đóng bảng vẽ" : "Vẽ Kanji"}</span>
            </button>
          )}
        </div>

        {/* Inline Kanji Handwriting Pad */}
        {langCode === "ja" && showDrawModal && (
          <div className="pt-1">
            <KanjiDrawModal
              isOpen={showDrawModal}
              onClose={() => setShowDrawModal(false)}
              variant="inline"
              onSelectKanji={(kanji) => {
                setQuery((prev) => (prev ? `${prev}${kanji}` : kanji));
              }}
            />
          </div>
        )}

        {/* POS Pills + Level Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            {posFilters.map((f) => {
              const active = activePos === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActivePos(f.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer border ${
                    active
                      ? "bg-[#C81E45] text-white border-[#C81E45]"
                      : "bg-white text-[#4B5563] border-[#E5E7EB] hover:border-[#D1D5DB] hover:text-[#111827]"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {query.trim() && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {levelOptions.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setActiveLevel(lvl)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer shrink-0 border ${
                    activeLevel === lvl
                      ? "bg-[#FFF1F3] text-[#C81E45] border-[#FBD5DC]"
                      : "bg-[#F8F9FA] text-[#6B7280] border-transparent hover:bg-[#F3F4F6]"
                  }`}
                >
                  {lvl === "ALL" ? "Mọi cấp độ" : lvl}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Results List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-[#EAECEF] py-14 text-center text-sm text-[#6B7280] font-medium">
          Đang tra cứu từ điển...
        </div>
      ) : filteredResults.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#EAECEF] py-14 text-center text-sm text-[#6B7280]">
          Không tìm thấy từ vựng phù hợp với &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="space-y-3">
          {query.trim() && (
            <div className="text-xs font-medium text-[#6B7280] px-0.5">
              Tìm thấy <strong className="text-[#111827]">{filteredResults.length}</strong> kết quả
            </div>
          )}

          {filteredResults.map((item) => {
            const prog = getVocabProgress(item.id);
            const textToSpeak = item.kanji || item.hiragana || "";
            const posTag = inferPosTag(item);
            const starterExtra = item as Partial<StarterDictionaryItem>;
            const subReading =
              starterExtra.romaji ||
              (langCode === "en" && item.hiragana) ||
              (item.onyomi ? `Âm Hán: ${item.onyomi}` : "");

            return (
              <div
                key={item.id}
                className={`bg-white rounded-2xl p-4 sm:p-5 border transition-all flex flex-col sm:flex-row sm:items-start justify-between gap-4 ${
                  prog.learned
                    ? "border-emerald-200 bg-emerald-50/20"
                    : "border-[#EAECEF] hover:border-[#FBD5DC]"
                }`}
              >
                {/* Left Word Block */}
                <div className="min-w-0 flex-1">
                  {/* Furigana stacked above Kanji */}
                  {langCode === "ja" && item.kanji && item.hiragana && (
                    <div className="text-[11px] font-medium text-[#6B7280] font-jp leading-tight">
                      {item.hiragana}
                    </div>
                  )}

                  <div className="flex items-center gap-2 flex-wrap mt-0.5">
                    <button
                      type="button"
                      onClick={() => setQuickLookupWord(item)}
                      className="text-xl font-bold text-[#111827] hover:text-[#C81E45] transition-colors font-jp text-left cursor-pointer"
                      title="Xem chi tiết từ điển & câu ví dụ"
                    >
                      {item.kanji || item.hiragana}
                    </button>

                    <span className="px-2 py-0.5 rounded-full bg-[#F3F4F6] text-[#6B7280] text-[10px] font-semibold">
                      {posTag}
                    </span>

                    {item.level && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FFF1F3] text-[#C81E45] text-[10px] font-semibold">
                        {item.level}
                      </span>
                    )}
                  </div>

                  {subReading && (
                    <div className="text-xs text-[#6B7280] mt-0.5">{subReading}</div>
                  )}

                  <p className="text-sm font-semibold text-[#111827] mt-1.5 leading-snug select-text">
                    {item.meaning}
                  </p>

                  {(starterExtra.example || item.phonetic) && (
                    <p className="text-xs text-[#6B7280] mt-1 font-jp">
                      {starterExtra.example ? `VD: ${starterExtra.example}` : item.phonetic}
                    </p>
                  )}
                </div>

                {/* Right Action Buttons (Exact Mockup: Nghe + Lưu) */}
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-start">
                  {textToSpeak && (
                    <button
                      type="button"
                      onClick={() => speakText(textToSpeak)}
                      className="px-3.5 py-1.5 rounded-xl border border-[#E5E7EB] bg-white hover:bg-gray-50 text-[#374151] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Nghe phát âm"
                    >
                      <VolumeIcon className="w-3.5 h-3.5 text-[#6B7280]" />
                      <span>Nghe</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedWordForNotebook(item)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] text-xs font-semibold transition-colors cursor-pointer"
                    title="Lưu vào sổ tay cá nhân"
                  >
                    Lưu
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add to Notebook Modal */}
      {selectedWordForNotebook && (
        <AddToNotebookModal
          selectedWord={selectedWordForNotebook}
          onClose={() => setSelectedWordForNotebook(null)}
          onSuccess={() => setSelectedWordForNotebook(null)}
        />
      )}

      {/* Mazii Quick Lookup Detail Modal */}
      {quickLookupWord && (
        <MaziiQuickLookupModal
          isOpen={true}
          onClose={() => setQuickLookupWord(null)}
          queryWord={quickLookupWord.kanji || quickLookupWord.hiragana || ""}
          initialFurigana={quickLookupWord.hiragana}
          initialMeaning={quickLookupWord.meaning}
          onAddToNotebook={(word) => {
            setSelectedWordForNotebook({
              id: `lookup-${Date.now()}`,
              kanji: word.kanji,
              hiragana: word.hiragana,
              meaning: word.meaning,
            });
            setQuickLookupWord(null);
          }}
        />
      )}
    </div>
  );
}

export default function DictionarySearchPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 text-sm text-[#6B7280]">
          Đang tải từ điển...
        </div>
      }
    >
      <DictionarySearchContent />
    </Suspense>
  );
}

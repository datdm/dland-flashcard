"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BattleAnswerMode,
  BattleLevel,
  BattleTopicOption,
  BattleWord,
} from "@/types/battle";
import { Vocabulary } from "@/types";
import {
  BATTLE_API_BASE,
  generateBattleWordsForRoom,
  getBattleAuthHeaders,
} from "@/lib/battleApi";
import { getCurriculumRepository } from "@/lib/repositories";
import { fetchHiddenCurriculumsFromServer } from "@/hooks/useHiddenCurriculums";
import { CurriculumBook } from "@/lib/repositories/types";
import { useNotebooks } from "@/hooks/useNotebooks";
import { ChevronRightIcon } from "@/components/NavIcons";

interface CreateRoomFormProps {
  topics?: BattleTopicOption[];
  playerId: string;
  playerName: string;
  onCreated: (roomId: string) => void;
  active?: boolean;
  onCancel?: () => void;
  submitLabel?: string;
}

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  topics?: BattleTopicOption[];
  playerId: string;
  playerName: string;
  onCreated: (roomId: string) => void;
}

type TopicSourceMode = "ai" | "curriculum" | "notebook";

const LEVEL_OPTIONS: Array<{ value: BattleLevel; short: string; desc: string }> = [
  { value: "N5", short: "N5", desc: "Cơ bản" },
  { value: "N4", short: "N4", desc: "Đời sống" },
  { value: "N3", short: "N3", desc: "Trung cấp" },
  { value: "N2", short: "N2", desc: "Cao thủ" },
  { value: "ALL", short: "Tổng hợp", desc: "N5–N2" },
];

const BASIC_TOPIC_OPTIONS = [
  {
    id: "daily-life",
    name: "Giao tiếp & Đời sống",
    desc: "Gia đình, chào hỏi, sinh hoạt",
  },
  {
    id: "work-office",
    name: "Công việc & Công sở",
    desc: "Văn phòng, họp hành, nghề nghiệp",
  },
  {
    id: "travel-food",
    name: "Du lịch & Ẩm thực",
    desc: "Đi lại, nhà hàng, món ăn",
  },
] as const;

const WORD_PRESETS = [10, 20, 30, 50] as const;
const HP_PRESETS = [100, 150, 200, 300] as const;

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeToBattleWords(
  vocabList: Vocabulary[],
  meta: { level: string; topicId: string; topicName: string }
): BattleWord[] {
  const seen = new Set<string>();
  const result: BattleWord[] = [];

  for (const v of vocabList) {
    const meaning = (v.meaning || "").trim();
    const rawKanji = (v.kanji || "").trim();
    const rawHira = (v.hiragana || "").trim();
    if (!meaning || (!rawKanji && !rawHira)) continue;

    const kanji = rawKanji || rawHira;
    const hiragana = rawHira || rawKanji;
    const dedupKey = `${kanji}::${hiragana}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    result.push({
      id: v.id || `custom-${result.length}-${Date.now()}`,
      kanji,
      hiragana,
      meaning,
      level: meta.level,
      topicId: meta.topicId,
      topicName: meta.topicName,
      phonetic: v.phonetic,
    });
  }

  return result;
}

function toBattleLevel(raw?: string): BattleLevel {
  const up = (raw || "").toUpperCase();
  if (up === "N5" || up === "N4" || up === "N3" || up === "N2") return up;
  return "ALL";
}

export function CreateRoomPanel({
  playerId,
  playerName,
  onCreated,
  active = true,
  onCancel,
  submitLabel = "Tạo phòng đấu ngay",
}: CreateRoomFormProps) {
  const { notebooks } = useNotebooks();

  const [roomName, setRoomName] = useState("");
  const [sourceMode, setSourceMode] = useState<TopicSourceMode>("ai");
  const [level, setLevel] = useState<BattleLevel>("N5");
  const [selectedPresetId, setSelectedPresetId] = useState<string>(BASIC_TOPIC_OPTIONS[0].id);
  const [customTopic, setCustomTopic] = useState<string>("");

  // Curriculum source states
  const [curriculumBooks, setCurriculumBooks] = useState<CurriculumBook[]>([]);
  const [loadingCurriculums, setLoadingCurriculums] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState<string>("");
  const [selectedLessonId, setSelectedLessonId] = useState<string>("all");
  const loadedCurriculumsRef = useRef(false);

  // Notebook source states
  const [selectedNotebookId, setSelectedNotebookId] = useState<string>("all");

  const [wordCount, setWordCount] = useState<number>(20);
  const [maxHp, setMaxHp] = useState<number>(100);
  const [answerMode, setAnswerMode] = useState<BattleAnswerMode>("quiz");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load Japanese curriculum books when user selects curriculum source
  useEffect(() => {
    if (!active || sourceMode !== "curriculum" || loadedCurriculumsRef.current) return;
    let mounted = true;
    setLoadingCurriculums(true);
    const repo = getCurriculumRepository();
    Promise.all([
      repo.getCurriculums("ja"),
      fetchHiddenCurriculumsFromServer(),
    ])
      .then(([groups, hiddenIds]) => {
        if (!mounted) return;
        const hiddenSet = new Set(hiddenIds);
        const books = groups
          .flatMap((g) => g.books || [])
          .filter(
            (b) =>
              !hiddenSet.has(b.id) &&
              b.status !== "updating" &&
              (b.lessons || []).some((l) => (l.vocabulary?.length || 0) > 0)
          );
        loadedCurriculumsRef.current = true;
        setCurriculumBooks(books);
        if (books.length > 0) {
          setSelectedBookId((prev) => prev || books[0].id);
        }
        setLoadingCurriculums(false);
      })
      .catch(() => {
        if (mounted) setLoadingCurriculums(false);
      });
    return () => {
      mounted = false;
    };
  }, [active, sourceMode]);

  const jaNotebooks = useMemo(() => {
    return notebooks.filter(
      (nb) => (!nb.lang || nb.lang === "ja") && (nb.vocabulary?.length || 0) > 0
    );
  }, [notebooks]);

  useEffect(() => {
    if (
      selectedNotebookId !== "all" &&
      !jaNotebooks.some((nb) => nb.id === selectedNotebookId)
    ) {
      setSelectedNotebookId(jaNotebooks.length === 1 ? jaNotebooks[0].id : "all");
    }
  }, [jaNotebooks, selectedNotebookId]);

  const selectedBook = useMemo(
    () => curriculumBooks.find((b) => b.id === selectedBookId) || curriculumBooks[0] || null,
    [curriculumBooks, selectedBookId]
  );

  const selectedBookLessons = useMemo(
    () => (selectedBook?.lessons || []).filter((l) => (l.vocabulary?.length || 0) > 0),
    [selectedBook]
  );

  const curriculumVocabPool = useMemo(() => {
    if (!selectedBook) return [];
    if (selectedLessonId === "all") {
      return selectedBookLessons.flatMap((l) => l.vocabulary || []);
    }
    const lesson = selectedBookLessons.find((l) => l.id === selectedLessonId);
    return lesson?.vocabulary || [];
  }, [selectedBook, selectedBookLessons, selectedLessonId]);

  const notebookVocabPool = useMemo(() => {
    if (selectedNotebookId === "all") {
      return jaNotebooks.flatMap((nb) => nb.vocabulary || []);
    }
    const nb = jaNotebooks.find((n) => n.id === selectedNotebookId);
    return nb?.vocabulary || [];
  }, [jaNotebooks, selectedNotebookId]);

  const trimmedCustom = customTopic.trim();
  const activePreset =
    BASIC_TOPIC_OPTIONS.find((t) => t.id === selectedPresetId) || BASIC_TOPIC_OPTIONS[0];

  let resolvedLevel: BattleLevel = level;
  let resolvedTopicId = trimmedCustom ? "custom" : activePreset.id;
  let resolvedTopicName = trimmedCustom || activePreset.name;

  if (sourceMode === "curriculum" && selectedBook) {
    resolvedLevel = toBattleLevel(selectedBook.level);
    const chosenLesson =
      selectedLessonId !== "all"
        ? selectedBookLessons.find((l) => l.id === selectedLessonId)
        : null;
    resolvedTopicId = chosenLesson
      ? `curriculum:${selectedBook.id}:${chosenLesson.id}`
      : `curriculum:${selectedBook.id}`;
    resolvedTopicName = chosenLesson
      ? `${selectedBook.name} · ${chosenLesson.name}`
      : selectedBook.name;
  } else if (sourceMode === "notebook") {
    resolvedLevel = "ALL";
    const chosenNb =
      selectedNotebookId !== "all"
        ? jaNotebooks.find((n) => n.id === selectedNotebookId)
        : null;
    resolvedTopicId = chosenNb ? `notebook:${chosenNb.id}` : "notebook:all";
    resolvedTopicName = chosenNb
      ? `Sổ tay: ${chosenNb.name}`
      : "Tất cả sổ tay Tiếng Nhật";
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const clampedWords = Math.max(5, Math.min(100, Number(wordCount) || 20));
      const clampedHp = Math.max(20, Math.min(1000, Number(maxHp) || 100));

      let finalWords: BattleWord[] = [];
      let finalTopicName = resolvedTopicName;

      if (sourceMode === "ai") {
        const generated = await generateBattleWordsForRoom({
          level: resolvedLevel,
          topicId: resolvedTopicId,
          topicName: resolvedTopicName,
          wordCount: clampedWords,
          scriptMode: "auto",
        });
        finalWords = generated.words;
        finalTopicName = generated.topicName;
      } else if (sourceMode === "curriculum") {
        const normalized = normalizeToBattleWords(curriculumVocabPool, {
          level: resolvedLevel,
          topicId: resolvedTopicId,
          topicName: resolvedTopicName,
        });
        if (normalized.length < 4) {
          setError("Giáo trình hoặc bài học đã chọn cần ít nhất 4 từ vựng hợp lệ để tạo phòng.");
          setSubmitting(false);
          return;
        }
        finalWords = shuffleArray(normalized).slice(0, clampedWords);
      } else {
        const normalized = normalizeToBattleWords(notebookVocabPool, {
          level: "ALL",
          topicId: resolvedTopicId,
          topicName: resolvedTopicName,
        });
        if (normalized.length < 4) {
          setError("Sổ tay đã chọn cần ít nhất 4 từ vựng hợp lệ để tạo phòng đấu.");
          setSubmitting(false);
          return;
        }
        finalWords = shuffleArray(normalized).slice(0, clampedWords);
      }

      const effectiveWordCount =
        sourceMode === "ai" ? clampedWords : Math.min(clampedWords, finalWords.length);

      const res = await fetch(`${BATTLE_API_BASE}/rooms`, {
        method: "POST",
        headers: getBattleAuthHeaders({ "X-Silent-Loading": "1" }),
        body: JSON.stringify({
          roomName: roomName.trim() || undefined,
          level: resolvedLevel,
          topicId: resolvedTopicId,
          topicName: finalTopicName,
          customWords: finalWords,
          wordCount: effectiveWordCount,
          maxHp: clampedHp,
          scriptMode: "auto",
          answerMode,
          playerId,
          playerName,
        }),
      });
      const data = await res.json();
      if (!res.ok || data.error) {
        setError(data.error || "Không thể tạo phòng đấu.");
        setSubmitting(false);
        return;
      }
      onCreated(data.room.id);
    } catch {
      setError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Vocabulary Source Tabs (Kyoto Dark-Indigo / Gold Segmented Control) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-[#1F2937]">
            Nguồn từ vựng phòng đấu
          </span>
          <span className="text-[11px] font-semibold text-[#6B7280] tabular-nums">
            {sourceMode === "ai"
              ? "AI sinh ngẫu nhiên theo chủ đề"
              : sourceMode === "curriculum"
              ? `${curriculumVocabPool.length} từ khả dụng`
              : `${notebookVocabPool.length} từ khả dụng`}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#EFE7D6] rounded-xl">
          {(
            [
              { id: "ai", label: "Chủ đề AI" },
              { id: "curriculum", label: "Giáo trình" },
              { id: "notebook", label: "Sổ tay" },
            ] as Array<{ id: TopicSourceMode; label: string }>
          ).map((tab) => {
            const isTabActive = sourceMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSourceMode(tab.id);
                  setError(null);
                }}
                className={`min-h-[40px] px-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                  isTabActive
                    ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* SOURCE 1: AI TOPICS */}
      {sourceMode === "ai" && (
        <div className="space-y-3">
          {/* Tactile 3D Level Grid matching Shiritori & Monster Shooter */}
          <div className="space-y-1.5">
            <span className="block text-xs font-extrabold text-[#1F2937]">
              Trình độ JLPT
            </span>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {LEVEL_OPTIONS.map((opt) => {
                const isSelected = level === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setLevel(opt.value)}
                    className={`min-h-[44px] px-1.5 py-1.5 rounded-xl border-2 text-center transition-all cursor-pointer ${
                      isSelected
                        ? "bg-[#C81E45] border-[#9F1239] text-white shadow-[0_3px_0_#7F102B]"
                        : "bg-white border-[#E5D8B8] text-[#1F2937] hover:border-[#C9A86A]"
                    }`}
                  >
                    <div className="text-xs sm:text-sm font-extrabold whitespace-nowrap">
                      {opt.short}
                    </div>
                    <div
                      className={`text-[10px] truncate ${
                        isSelected ? "text-[#FFE4E8]" : "text-[#6B7280]"
                      }`}
                    >
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Topic Preset Cards + Custom Input */}
          <div className="space-y-2">
            <span className="block text-xs font-extrabold text-[#1F2937]">
              Chủ đề từ vựng
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {BASIC_TOPIC_OPTIONS.map((topic) => {
                const isSelected = !trimmedCustom && selectedPresetId === topic.id;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => {
                      setSelectedPresetId(topic.id);
                      setCustomTopic("");
                    }}
                    className={`p-2.5 rounded-xl border-2 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#FFF1F3] border-[#C81E45]"
                        : "bg-white border-[#E5D8B8] hover:border-[#C9A86A]"
                    }`}
                  >
                    <div
                      className={`text-xs font-extrabold ${
                        isSelected ? "text-[#C81E45]" : "text-[#111827]"
                      }`}
                    >
                      {topic.name}
                    </div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5 leading-snug">
                      {topic.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                maxLength={80}
                placeholder="Hoặc tự nhập chủ đề bất kỳ (VD: Bóng đá, IT, Bệnh viện, Anime...)"
                className={`w-full px-3.5 py-2.5 pr-9 rounded-xl border-2 text-xs sm:text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none transition-colors ${
                  trimmedCustom
                    ? "bg-white border-[#C81E45]"
                    : "bg-white border-[#E5D8B8] focus:border-[#C81E45]"
                }`}
              />
              {customTopic && (
                <button
                  type="button"
                  onClick={() => setCustomTopic("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md text-[#6B7280] hover:text-[#111827] text-xs font-bold cursor-pointer"
                  title="Xóa chủ đề tự nhập"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SOURCE 2: CURRICULUM */}
      {sourceMode === "curriculum" && (
        <div className="p-3.5 rounded-xl bg-white border-2 border-[#E5D8B8] space-y-3">
          {loadingCurriculums ? (
            <div className="py-4 text-center text-xs font-semibold text-[#6B7280]">
              Đang tải danh sách giáo trình...
            </div>
          ) : curriculumBooks.length === 0 ? (
            <div className="py-4 text-center text-xs font-semibold text-[#6B7280]">
              Không tìm thấy giáo trình có từ vựng.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-extrabold text-[#4B5563]">
                  Chọn giáo trình
                </label>
                <select
                  value={selectedBook?.id || ""}
                  onChange={(e) => {
                    setSelectedBookId(e.target.value);
                    setSelectedLessonId("all");
                  }}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DFD2B5] bg-[#FFFBF2] text-xs font-bold text-[#111827] focus:outline-none focus:border-[#C81E45]"
                >
                  {curriculumBooks.map((book) => {
                    const totalV = (book.lessons || []).reduce(
                      (sum, l) => sum + (l.vocabulary?.length || 0),
                      0
                    );
                    return (
                      <option key={book.id} value={book.id}>
                        [{book.level}] {book.name} ({totalV} từ)
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-extrabold text-[#4B5563]">
                  Chọn bài học
                </label>
                <select
                  value={selectedLessonId}
                  onChange={(e) => setSelectedLessonId(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DFD2B5] bg-[#FFFBF2] text-xs font-bold text-[#111827] focus:outline-none focus:border-[#C81E45]"
                >
                  <option value="all">
                    Toàn bộ giáo trình (
                    {selectedBookLessons.reduce((s, l) => s + (l.vocabulary?.length || 0), 0)} từ)
                  </option>
                  {selectedBookLessons.map((lesson) => (
                    <option key={lesson.id} value={lesson.id}>
                      {lesson.name} ({lesson.vocabulary?.length || 0} từ)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SOURCE 3: NOTEBOOK */}
      {sourceMode === "notebook" && (
        <div className="p-3.5 rounded-xl bg-white border-2 border-[#E5D8B8]">
          {jaNotebooks.length === 0 ? (
            <div className="py-3 text-center text-xs font-semibold text-[#6B7280]">
              Bạn chưa có sổ tay Tiếng Nhật nào có từ vựng. Hãy thêm từ vào Sổ tay trước nhé!
            </div>
          ) : (
            <div className="space-y-1">
              <label className="block text-[11px] font-extrabold text-[#4B5563]">
                Chọn sổ tay cá nhân
              </label>
              <select
                value={selectedNotebookId}
                onChange={(e) => setSelectedNotebookId(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DFD2B5] bg-[#FFFBF2] text-xs font-bold text-[#111827] focus:outline-none focus:border-[#C81E45]"
              >
                {jaNotebooks.length > 1 && (
                  <option value="all">
                    Tất cả sổ tay (
                    {jaNotebooks.reduce((s, n) => s + (n.vocabulary?.length || 0), 0)} từ)
                  </option>
                )}
                {jaNotebooks.map((nb) => (
                  <option key={nb.id} value={nb.id}>
                    {nb.name} ({nb.vocabulary?.length || 0} từ)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Mode + Word Count + HP Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Answer Mode */}
        <div className="space-y-1.5">
          <span className="block text-xs font-extrabold text-[#1F2937]">
            Chế độ đấu
          </span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#EFE7D6] rounded-xl">
            <button
              type="button"
              onClick={() => setAnswerMode("quiz")}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                answerMode === "quiz"
                  ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                  : "text-[#4B5563] hover:text-[#111827]"
              }`}
            >
              Trắc nghiệm
            </button>
            <button
              type="button"
              onClick={() => setAnswerMode("input")}
              className={`min-h-[38px] px-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                answerMode === "input"
                  ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                  : "text-[#4B5563] hover:text-[#111827]"
              }`}
            >
              Nhập ô chữ
            </button>
          </div>
        </div>

        {/* Word Count */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#1F2937]">Số lượng từ</span>
            <span className="text-[11px] font-bold text-[#6B7280] tabular-nums">
              {wordCount} từ
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 p-1 bg-[#EFE7D6] rounded-xl">
            {WORD_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setWordCount(preset)}
                className={`min-h-[38px] px-1 rounded-lg text-xs font-extrabold tabular-nums transition-colors cursor-pointer ${
                  wordCount === preset
                    ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {/* Max HP */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#1F2937]">Thanh máu</span>
            <span className="text-[11px] font-bold text-[#6B7280] tabular-nums">
              {maxHp} HP
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1 p-1 bg-[#EFE7D6] rounded-xl">
            {HP_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setMaxHp(preset)}
                className={`min-h-[38px] px-1 rounded-lg text-xs font-extrabold tabular-nums transition-colors cursor-pointer ${
                  maxHp === preset
                    ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
          {error}
        </div>
      )}

      {/* Room Name + Tactile 3D CTA */}
      <div className="pt-2 border-t border-[#E5D8B8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <input
          type="text"
          value={roomName}
          onChange={(e) => setRoomName(e.target.value)}
          maxLength={60}
          placeholder={`Tên phòng (mặc định: Võ đài ${resolvedLevel} · ${resolvedTopicName})`}
          className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#E5D8B8] text-xs font-semibold text-[#1F2937] placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45]"
        />

        <div className="flex items-center gap-2 shrink-0">
          {onCancel && (
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[#DFD2B5] bg-white hover:bg-[#F5EFE2] text-xs font-bold text-[#4B5563] cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-60 text-white text-sm font-extrabold shadow-[0_4px_0_#7F102B] active:translate-y-[2px] active:shadow-[0_2px_0_#7F102B] transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            {submitting && (
              <span className="w-4 h-4 border-2 border-white/80 border-t-transparent rounded-full animate-spin" />
            )}
            <span>
              {submitting
                ? sourceMode === "ai"
                  ? "AI đang sinh từ vựng..."
                  : "Đang tạo phòng..."
                : submitLabel}
            </span>
            {!submitting && <ChevronRightIcon className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </form>
  );
}

export default function CreateRoomModal({
  isOpen,
  onClose,
  topics,
  playerId,
  playerName,
  onCreated,
}: CreateRoomModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#0F1525]/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-3xl bg-[#FFFBF2] border-2 border-[#7C5A2B]/60 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 bg-[#12192B] text-[#FFFBF2] border-b border-[#7C5A2B]/50 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
              Tạo phòng Đấu trường online <span className="text-[#FDE68A]">単語決闘</span>
            </h2>
            <p className="text-[11px] sm:text-xs text-[#CBD5E1] mt-0.5 truncate">
              Chọn nguồn từ vựng AI, Giáo trình hoặc Sổ tay để lập võ đài 1v1
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-[#FFFBF2] flex items-center justify-center text-sm font-bold cursor-pointer shrink-0"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 sm:py-5">
          <CreateRoomPanel
            topics={topics}
            playerId={playerId}
            playerName={playerName}
            onCreated={onCreated}
            active={isOpen}
            onCancel={onClose}
          />
        </div>
      </div>
    </div>
  );
}

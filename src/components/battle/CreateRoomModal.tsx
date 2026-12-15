"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BattleAnswerMode,
  BattleLevel,
  BattleTopicOption,
  BattleWord,
} from "@/types/battle";
import { Vocabulary } from "@/types";
import { BATTLE_API_BASE, generateBattleWordsForRoom } from "@/lib/battleApi";
import { getCurriculumRepository } from "@/lib/repositories";
import { CurriculumBook } from "@/lib/repositories/types";
import { useNotebooks } from "@/hooks/useNotebooks";

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  topics?: BattleTopicOption[];
  playerId: string;
  playerName: string;
  onCreated: (roomId: string) => void;
}

type TopicSourceMode = "ai" | "curriculum" | "notebook";

const LEVEL_OPTIONS: Array<{ value: BattleLevel; label: string }> = [
  { value: "N5", label: "N5" },
  { value: "N4", label: "N4" },
  { value: "N3", label: "N3" },
  { value: "N2", label: "N2" },
  { value: "ALL", label: "Tất cả" },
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

const WORD_PRESETS = [10, 20, 30, 50];
const HP_PRESETS = [100, 150, 200, 300];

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

export default function CreateRoomModal({
  isOpen,
  onClose,
  playerId,
  playerName,
  onCreated,
}: CreateRoomModalProps) {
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
  const [answerMode, setAnswerMode] = useState<BattleAnswerMode>("input");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load Japanese curriculum books when modal opens
  useEffect(() => {
    if (!isOpen || loadedCurriculumsRef.current) return;
    let active = true;
    setLoadingCurriculums(true);
    const repo = getCurriculumRepository();
    repo
      .getCurriculums("ja")
      .then((groups) => {
        if (!active) return;
        const books = groups
          .flatMap((g) => g.books || [])
          .filter(
            (b) =>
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
        if (active) setLoadingCurriculums(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const jaNotebooks = useMemo(() => {
    return notebooks.filter(
      (nb) => (!nb.lang || nb.lang === "ja") && (nb.vocabulary?.length || 0) > 0
    );
  }, [notebooks]);

  // Keep selectedNotebookId valid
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

  if (!isOpen) return null;

  const trimmedCustom = customTopic.trim();
  const activePreset =
    BASIC_TOPIC_OPTIONS.find((t) => t.id === selectedPresetId) || BASIC_TOPIC_OPTIONS[0];

  // Resolve display topic name & effective level based on sourceMode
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
        headers: {
          "Content-Type": "application/json",
          "X-Silent-Loading": "1",
        },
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
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/50 backdrop-blur-[1px]"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full max-w-lg max-h-[92dvh] sm:max-h-[90dvh] rounded-t-2xl sm:rounded-2xl bg-white border border-[#EAECEF] shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 bg-[#FFF5F6] border-b border-[#FBD5DC] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-[#111827] tracking-tight truncate">
              Tạo phòng Đấu trường online
            </h2>
            <p className="text-[11px] sm:text-xs text-[#6B7280] mt-0.5 truncate">
              Chọn từ vựng từ AI, Giáo trình hoặc Sổ tay cá nhân
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-white text-[#6B7280] hover:text-[#C81E45] flex items-center justify-center text-sm font-bold cursor-pointer disabled:opacity-40 shrink-0"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-4">
            {/* Room Name */}
            <div>
              <label className="block text-xs font-bold text-[#374151] mb-1.5">
                Tên phòng (không bắt buộc)
              </label>
              <input
                type="text"
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                maxLength={60}
                placeholder={`Võ đài ${resolvedLevel} · ${resolvedTopicName}`}
                className="w-full px-3.5 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-xs sm:text-sm text-[#111827] focus:outline-none focus:bg-white focus:border-[#C81E45]"
              />
            </div>

            {/* Vocabulary Source Tabs: AI / Giáo trình / Sổ tay */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-[#374151]">
                  Chủ đề từ vựng
                </label>
                <span className="text-[11px] font-semibold text-[#6B7280]">
                  {sourceMode === "ai"
                    ? "✨ AI sinh ngẫu nhiên"
                    : sourceMode === "curriculum"
                    ? `${curriculumVocabPool.length} từ khả dụng`
                    : `${notebookVocabPool.length} từ khả dụng`}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 bg-[#F3F4F6] p-1 rounded-xl">
                {(
                  [
                    { id: "ai", label: "✨ Chủ đề AI" },
                    { id: "curriculum", label: "📚 Giáo trình" },
                    { id: "notebook", label: "📓 Sổ tay" },
                  ] as Array<{ id: TopicSourceMode; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setSourceMode(tab.id);
                      setError(null);
                    }}
                    className={`py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      sourceMode === tab.id
                        ? "bg-white text-[#C81E45] shadow-3xs"
                        : "text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* SOURCE 1: AI TOPICS (Original 3 presets + custom input + JLPT level) */}
              {sourceMode === "ai" && (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-[#6B7280] mb-1">
                      Trình độ JLPT
                    </label>
                    <div className="grid grid-cols-5 gap-1.5">
                      {LEVEL_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setLevel(opt.value)}
                          className={`py-1.5 px-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                            level === opt.value
                              ? "bg-[#C81E45] text-white border-[#C81E45]"
                              : "bg-white text-[#4B5563] border-[#EAECEF] hover:bg-[#F8F9FA]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 3 Basic Options */}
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
                          className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            isSelected
                              ? "bg-[#FFF1F3] border-[#C81E45] ring-1 ring-[#C81E45]"
                              : "bg-white border-[#EAECEF] hover:bg-[#F8F9FA] hover:border-[#FBD5DC]"
                          }`}
                        >
                          <div
                            className={`text-xs font-bold ${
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

                  {/* Custom Topic Input */}
                  <div className="relative">
                    <input
                      type="text"
                      value={customTopic}
                      onChange={(e) => setCustomTopic(e.target.value)}
                      maxLength={80}
                      placeholder="Hoặc nhập chủ đề bất kỳ (VD: Bóng đá, IT, Bệnh viện, Anime...)"
                      className={`w-full px-3.5 py-2 pr-8 rounded-xl border text-xs sm:text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none transition-colors ${
                        trimmedCustom
                          ? "bg-[#FFF5F6]/50 border-[#C81E45] ring-1 ring-[#C81E45]/20"
                          : "bg-[#F8F9FA] border-[#EAECEF] focus:bg-white focus:border-[#C81E45]"
                      }`}
                    />
                    {customTopic && (
                      <button
                        type="button"
                        onClick={() => setCustomTopic("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#374151] text-xs cursor-pointer"
                        title="Xóa chủ đề tự nhập"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* SOURCE 2: CURRICULUM */}
              {sourceMode === "curriculum" && (
                <div className="space-y-2.5 pt-1 bg-[#FAFAFB] border border-[#EAECEF] rounded-xl p-3">
                  {loadingCurriculums ? (
                    <div className="text-xs text-[#6B7280] py-2 text-center">
                      Đang tải danh sách giáo trình...
                    </div>
                  ) : curriculumBooks.length === 0 ? (
                    <div className="text-xs text-[#6B7280] py-2 text-center">
                      Không tìm thấy giáo trình có từ vựng.
                    </div>
                  ) : (
                    <>
                      <div>
                        <label className="block text-[11px] font-bold text-[#6B7280] mb-1">
                          Chọn giáo trình
                        </label>
                        <select
                          value={selectedBook?.id || ""}
                          onChange={(e) => {
                            setSelectedBookId(e.target.value);
                            setSelectedLessonId("all");
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-[#EAECEF] bg-white text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#C81E45]"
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

                      <div>
                        <label className="block text-[11px] font-bold text-[#6B7280] mb-1">
                          Chọn bài học
                        </label>
                        <select
                          value={selectedLessonId}
                          onChange={(e) => setSelectedLessonId(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-[#EAECEF] bg-white text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#C81E45]"
                        >
                          <option value="all">
                            Toàn bộ giáo trình ({selectedBookLessons.reduce((s, l) => s + (l.vocabulary?.length || 0), 0)} từ)
                          </option>
                          {selectedBookLessons.map((lesson) => (
                            <option key={lesson.id} value={lesson.id}>
                              {lesson.name} ({lesson.vocabulary?.length || 0} từ)
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* SOURCE 3: NOTEBOOK */}
              {sourceMode === "notebook" && (
                <div className="space-y-2 pt-1 bg-[#FAFAFB] border border-[#EAECEF] rounded-xl p-3">
                  {jaNotebooks.length === 0 ? (
                    <div className="text-xs text-[#6B7280] py-2 text-center">
                      Bạn chưa có sổ tay Tiếng Nhật nào có từ vựng. Hãy thêm từ vào Sổ tay trước nhé!
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-bold text-[#6B7280] mb-1">
                        Chọn sổ tay cá nhân
                      </label>
                      <select
                        value={selectedNotebookId}
                        onChange={(e) => setSelectedNotebookId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#EAECEF] bg-white text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#C81E45]"
                      >
                        {jaNotebooks.length > 1 && (
                          <option value="all">
                            Tất cả sổ tay ({jaNotebooks.reduce((s, n) => s + (n.vocabulary?.length || 0), 0)} từ)
                          </option>
                        )}
                        {jaNotebooks.map((nb) => (
                          <option key={nb.id} value={nb.id}>
                            📓 {nb.name} ({nb.vocabulary?.length || 0} từ)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Word Count + Custom HP side by side */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Word Count */}
              <div>
                <label className="block text-xs font-bold text-[#374151] mb-1.5">
                  Số lượng từ vựng (5–100)
                </label>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={wordCount}
                  onChange={(e) => setWordCount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-sm font-bold text-[#111827] tabular-nums focus:outline-none focus:bg-white focus:border-[#C81E45]"
                />
                <div className="flex items-center gap-1.5 mt-1.5">
                  {WORD_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setWordCount(n)}
                      className={`flex-1 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                        wordCount === n
                          ? "bg-[#FFF1F3] border-[#FBD5DC] text-[#C81E45]"
                          : "bg-white border-[#EAECEF] text-[#6B7280] hover:text-[#111827]"
                      }`}
                    >
                      {n} từ
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom HP Bar */}
              <div>
                <label className="block text-xs font-bold text-[#374151] mb-1.5">
                  Thanh máu mỗi võ sĩ (20–1000 HP)
                </label>
                <input
                  type="number"
                  min={20}
                  max={1000}
                  step={10}
                  value={maxHp}
                  onChange={(e) => setMaxHp(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-sm font-bold text-[#111827] tabular-nums focus:outline-none focus:bg-white focus:border-[#C81E45]"
                />
                <div className="flex items-center gap-1.5 mt-1.5">
                  {HP_PRESETS.map((hp) => (
                    <button
                      key={hp}
                      type="button"
                      onClick={() => setMaxHp(hp)}
                      className={`flex-1 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                        maxHp === hp
                          ? "bg-[#FFF1F3] border-[#FBD5DC] text-[#C81E45]"
                          : "bg-white border-[#EAECEF] text-[#6B7280] hover:text-[#111827]"
                      }`}
                    >
                      {hp}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Answer Mode Selector: Slot Input vs 4-Choice Quiz */}
            <div>
              <label className="block text-xs font-bold text-[#374151] mb-1.5">
                Chế độ thi đấu
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: "input",
                      label: "Nhập ô ký tự",
                      desc: "Gõ trực tiếp vào từng ô Kanji / Kana",
                    },
                    {
                      id: "quiz",
                      label: "Trắc nghiệm (4 đáp án)",
                      desc: "Chọn nhanh 1 trong 4 đáp án (phím 1–4)",
                    },
                  ] as Array<{ id: BattleAnswerMode; label: string; desc: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setAnswerMode(mode.id)}
                    className={`p-2.5 sm:p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      answerMode === mode.id
                        ? "bg-[#FFF1F3] border-[#C81E45] text-[#C81E45] shadow-2xs"
                        : "bg-white border-[#EAECEF] text-[#374151] hover:bg-[#F8F9FA]"
                    }`}
                  >
                    <div className="text-xs font-extrabold">{mode.label}</div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5 leading-snug">
                      {mode.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                {error}
              </div>
            )}
          </div>

          {/* Sticky Footer CTA (always visible on mobile & desktop) */}
          <div className="shrink-0 px-4 sm:px-6 py-3 sm:py-3.5 bg-[#FAFAFB] border-t border-[#EAECEF] flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#EAECEF] bg-white hover:bg-[#F8F9FA] text-xs font-bold text-[#4B5563] cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors inline-flex items-center gap-2"
            >
              {submitting && (
                <span className="w-3.5 h-3.5 border-2 border-white/80 border-t-transparent rounded-full animate-spin" />
              )}
              <span>
                {submitting
                  ? sourceMode === "ai"
                    ? "AI đang sinh từ vựng..."
                    : "Đang tạo phòng..."
                  : "Tạo phòng & Vào võ đài"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

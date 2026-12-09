"use client";

import React, { useState } from "react";
import {
  BattleAnswerMode,
  BattleLevel,
  BattleScriptMode,
  BattleTopicOption,
} from "@/types/battle";
import { BATTLE_API_BASE, generateBattleWordsForRoom } from "@/lib/battleApi";

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  topics?: BattleTopicOption[];
  playerId: string;
  playerName: string;
  onCreated: (roomId: string) => void;
}

const LEVEL_OPTIONS: Array<{ value: BattleLevel; label: string }> = [
  { value: "N5", label: "JLPT N5" },
  { value: "N4", label: "JLPT N4" },
  { value: "N3", label: "JLPT N3" },
  { value: "N2", label: "JLPT N2" },
  { value: "ALL", label: "Tổng hợp (N5–N2)" },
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

export default function CreateRoomModal({
  isOpen,
  onClose,
  playerId,
  playerName,
  onCreated,
}: CreateRoomModalProps) {
  const [roomName, setRoomName] = useState("");
  const [level, setLevel] = useState<BattleLevel>("N5");
  const [selectedPresetId, setSelectedPresetId] = useState<string>(BASIC_TOPIC_OPTIONS[0].id);
  const [customTopic, setCustomTopic] = useState<string>("");
  const [wordCount, setWordCount] = useState<number>(20);
  const [maxHp, setMaxHp] = useState<number>(100);
  const [answerMode, setAnswerMode] = useState<BattleAnswerMode>("input");
  const [scriptMode, setScriptMode] = useState<BattleScriptMode>("auto");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const trimmedCustom = customTopic.trim();
  const activePreset = BASIC_TOPIC_OPTIONS.find((t) => t.id === selectedPresetId) || BASIC_TOPIC_OPTIONS[0];
  const resolvedTopicId = trimmedCustom ? "custom" : activePreset.id;
  const resolvedTopicName = trimmedCustom || activePreset.name;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const clampedWords = Math.max(5, Math.min(100, Number(wordCount) || 20));
      const clampedHp = Math.max(20, Math.min(1000, Number(maxHp) || 100));

      const generated = await generateBattleWordsForRoom({
        level,
        topicId: resolvedTopicId,
        topicName: resolvedTopicName,
        wordCount: clampedWords,
        scriptMode,
      });

      const res = await fetch(`${BATTLE_API_BASE}/rooms`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Silent-Loading": "1",
        },
        body: JSON.stringify({
          roomName: roomName.trim() || undefined,
          level,
          topicId: resolvedTopicId,
          topicName: generated.topicName,
          customWords: generated.words,
          wordCount: clampedWords,
          maxHp: clampedHp,
          scriptMode,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-[#EAECEF] shadow-xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#FFF5F6] border-b border-[#FBD5DC] flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-[#111827] tracking-tight">
              Tạo phòng Đấu trường online
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              AI sẽ tự động sinh bộ từ vựng tiếng Nhật theo chủ đề & trình độ bạn chọn
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-white text-[#6B7280] hover:text-[#C81E45] flex items-center justify-center text-sm font-bold cursor-pointer disabled:opacity-40"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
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
              placeholder={`Võ đài ${level} · ${resolvedTopicName}`}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-sm text-[#111827] focus:outline-none focus:bg-white focus:border-[#C81E45]"
            />
          </div>

          {/* JLPT Level */}
          <div>
            <label className="block text-xs font-bold text-[#374151] mb-1.5">
              Trình độ JLPT
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {LEVEL_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setLevel(opt.value)}
                  className={`py-2 px-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    level === opt.value
                      ? "bg-[#C81E45] text-white border-[#C81E45]"
                      : "bg-white text-[#4B5563] border-[#EAECEF] hover:bg-[#F8F9FA]"
                  }`}
                >
                  {opt.value === "ALL" ? "Tất cả" : opt.value}
                </button>
              ))}
            </div>
          </div>

          {/* Topic Selection: 3 Basic Options + 1 Custom Topic Input (AI Generated) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-[#374151]">
                Chủ đề từ vựng
              </label>
              <span className="text-[11px] font-bold text-[#C81E45] bg-[#FFF1F3] border border-[#FBD5DC] px-2 py-0.5 rounded-md">
                ✨ AI sinh từ theo chủ đề
              </span>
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

            {/* 1 Custom Topic Input */}
            <div className="relative">
              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                maxLength={80}
                placeholder="Hoặc nhập chủ đề bất kỳ (VD: Bóng đá, Lập trình IT, Bệnh viện, Anime...)"
                className={`w-full px-3.5 py-2.5 pr-8 rounded-xl border text-xs sm:text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none transition-colors ${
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

          {/* Word Count + Custom HP side by side */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                className="w-full px-3.5 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-sm font-bold text-[#111827] tabular-nums focus:outline-none focus:bg-white focus:border-[#C81E45]"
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
                className="w-full px-3.5 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-sm font-bold text-[#111827] tabular-nums focus:outline-none focus:bg-white focus:border-[#C81E45]"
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
            <div className="grid grid-cols-2 gap-2.5">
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
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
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

          {/* Script Preference */}
          <div>
            <label className="block text-xs font-bold text-[#374151] mb-1.5">
              {answerMode === "quiz" ? "Kiểu chữ hiển thị đáp án" : "Kiểu ô nhập ký tự mặc định"}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "auto", label: "Tự động", desc: "Kanji hoặc Kana" },
                  { id: "kanji", label: "Ưu tiên Kanji", desc: "Lọc từ có Hán tự" },
                  { id: "kana", label: "Hiragana / Katakana", desc: "1 ô = 1 ký tự Kana" },
                ] as Array<{ id: BattleScriptMode; label: string; desc: string }>
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setScriptMode(m.id)}
                  className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    scriptMode === m.id
                      ? "bg-[#FFF1F3] border-[#C81E45] text-[#C81E45]"
                      : "bg-white border-[#EAECEF] text-[#374151] hover:bg-[#F8F9FA]"
                  }`}
                >
                  <div className="text-xs font-bold">{m.label}</div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {/* Footer CTA */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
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
                  ? "AI đang sinh từ vựng & tạo phòng..."
                  : "Tạo phòng & Vào võ đài"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

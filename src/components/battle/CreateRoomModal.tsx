"use client";

import React, { useMemo, useState } from "react";
import {
  BattleLevel,
  BattleScriptMode,
  BattleTopicOption,
} from "@/types/battle";

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  topics: BattleTopicOption[];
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

const WORD_PRESETS = [10, 20, 30, 50];
const HP_PRESETS = [100, 150, 200, 300];

export default function CreateRoomModal({
  isOpen,
  onClose,
  topics,
  playerId,
  playerName,
  onCreated,
}: CreateRoomModalProps) {
  const [roomName, setRoomName] = useState("");
  const [level, setLevel] = useState<BattleLevel>("N5");
  const [topicId, setTopicId] = useState("ALL");
  const [wordCount, setWordCount] = useState<number>(20);
  const [maxHp, setMaxHp] = useState<number>(100);
  const [scriptMode, setScriptMode] = useState<BattleScriptMode>("auto");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredTopics = useMemo(() => {
    const levelTopics = topics.filter((t) =>
      level === "ALL" ? t.id !== "ALL" : t.level === level && t.id !== "ALL"
    );
    const allForLevel = topics.find((t) => t.id === "ALL" && t.level === level);
    return {
      allCount: allForLevel?.wordCount ?? 0,
      items: levelTopics,
    };
  }, [topics, level]);

  if (!isOpen) return null;

  const handleLevelChange = (nextLevel: BattleLevel) => {
    setLevel(nextLevel);
    setTopicId("ALL");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/battle/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomName: roomName.trim() || undefined,
          level,
          topicId,
          wordCount: Math.max(5, Math.min(100, Number(wordCount) || 20)),
          maxHp: Math.max(20, Math.min(1000, Number(maxHp) || 100)),
          scriptMode,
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
        <div className="px-6 py-4 border-b border-[#EAECEF] flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-[#111827] tracking-tight">
              Tạo phòng Đấu trường online
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Chọn trình độ, chủ đề, số lượng từ và lượng máu cho trận đấu
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[#F3F4F6] text-[#6B7280] hover:text-[#111827] flex items-center justify-center text-sm font-bold cursor-pointer"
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
              placeholder={`Võ đài ${level} · ${playerName}`}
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
                  onClick={() => handleLevelChange(opt.value)}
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

          {/* Topic Selection */}
          <div>
            <label className="block text-xs font-bold text-[#374151] mb-1.5">
              Chủ đề từ vựng
            </label>
            <select
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-sm text-[#111827] focus:outline-none focus:bg-white focus:border-[#C81E45]"
            >
              <option value="ALL">
                Tất cả chủ đề {level === "ALL" ? "(N5–N2)" : level} ({filteredTopics.allCount} từ)
              </option>
              {filteredTopics.items.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.level}] {t.name} ({t.wordCount} từ)
                </option>
              ))}
            </select>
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

          {/* Script Preference */}
          <div>
            <label className="block text-xs font-bold text-[#374151] mb-1.5">
              Kiểu ô nhập ký tự mặc định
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
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#EAECEF] bg-white hover:bg-[#F8F9FA] text-xs font-bold text-[#4B5563] cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
            >
              {submitting ? "Đang mở võ đài..." : "Tạo phòng & Vào võ đài"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

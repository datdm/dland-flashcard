"use client";

import React, { useEffect, useRef, useState } from "react";
import { BattleScriptMode, BattleWordPrompt } from "@/types/battle";
import {
  convertRomajiLive,
  finalizeRomaji,
  splitChars,
} from "@/lib/japaneseRomaji";

interface JapaneseSlotInputProps {
  word: BattleWordPrompt;
  defaultScriptMode: BattleScriptMode;
  skipVoted: boolean;
  disabled?: boolean;
  onSubmitAnswer: (answer: string) => Promise<boolean>;
  onSkipWord: () => void;
}

export default function JapaneseSlotInput({
  word,
  defaultScriptMode,
  skipVoted,
  disabled = false,
  onSubmitAnswer,
  onSkipWord,
}: JapaneseSlotInputProps) {
  const resolveInitialScript = (): "kanji" | "kana" => {
    if (defaultScriptMode === "kana") return "kana";
    if (defaultScriptMode === "kanji" && word.hasKanji) return "kanji";
    return word.hasKanji ? "kanji" : "kana";
  };

  const [slotScript, setSlotScript] = useState<"kanji" | "kana">(resolveInitialScript);
  const [romajiAuto, setRomajiAuto] = useState<boolean>(
    () => resolveInitialScript() === "kana"
  );
  const [value, setValue] = useState("");
  const [isComposing, setIsComposing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [wrongFlash, setWrongFlash] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  // Reset input & script slots whenever a new word arrives
  useEffect(() => {
    const nextScript: "kanji" | "kana" =
      defaultScriptMode === "kana"
        ? "kana"
        : defaultScriptMode === "kanji" && word.hasKanji
        ? "kanji"
        : word.hasKanji
        ? "kanji"
        : "kana";

    setSlotScript(nextScript);
    setRomajiAuto(nextScript === "kana");
    setValue("");
    setWrongFlash(false);
    setSubmitting(false);
    window.setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true });
    }, 30);
  }, [word.index, word.startedAt, word.hasKanji, defaultScriptMode]);

  const targetSlotCount = Math.max(
    1,
    slotScript === "kanji" && word.hasKanji ? word.kanjiLength : word.kanaLength
  );
  const chars = splitChars(value);
  const slotTotal = Math.max(targetSlotCount, chars.length);

  const handleToggleScript = (next: "kanji" | "kana") => {
    setSlotScript(next);
    setRomajiAuto(next === "kana");
    setValue("");
    setWrongFlash(false);
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setWrongFlash(false);

    if (isComposing || !romajiAuto) {
      setValue(raw);
      return;
    }

    const converted = convertRomajiLive(raw, word.isKatakana);
    setValue(converted);
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    setIsComposing(false);
    const raw = e.currentTarget.value;
    if (romajiAuto) {
      setValue(convertRomajiLive(raw, word.isKatakana));
    } else {
      setValue(raw);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (disabled || submitting || !value.trim()) return;

    const finalText = romajiAuto
      ? finalizeRomaji(value, word.isKatakana)
      : value.trim();

    setSubmitting(true);
    const isCorrect = await onSubmitAnswer(finalText);
    setSubmitting(false);

    if (!isCorrect) {
      setWrongFlash(true);
      setValue("");
      inputRef.current?.focus({ preventScroll: true });
      window.setTimeout(() => setWrongFlash(false), 650);
    } else {
      setValue("");
    }
  };

  const scriptHintLabel =
    slotScript === "kanji" && word.hasKanji
      ? `Kanji (${word.kanjiLength} ô)`
      : word.isKatakana
      ? `Katakana (${word.kanaLength} ô)`
      : `Hiragana (${word.kanaLength} ô)`;

  return (
    <div className="rounded-2xl bg-white border border-[#EAECEF] p-4 sm:p-5 space-y-4">
      {/* Top prompt metadata + meaning */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#6B7280] uppercase tracking-wider">
            <span className="text-[#C81E45]">
              Từ {word.index + 1} / {word.total}
            </span>
            <span>·</span>
            <span>{word.level}</span>
            <span>·</span>
            <span className="normal-case font-semibold truncate max-w-[200px]">
              {word.topicName}
            </span>
          </div>
          <h2 className="text-lg sm:text-2xl font-extrabold text-[#111827] tracking-tight leading-snug">
            {word.meaning}
          </h2>
        </div>

        {/* Script switcher (Kanji vs Hiragana/Katakana) + Romaji helper toggle */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {word.hasKanji && (
            <div className="flex items-center rounded-lg border border-[#EAECEF] bg-[#F8F9FA] p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => handleToggleScript("kanji")}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  slotScript === "kanji"
                    ? "bg-[#C81E45] text-white"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                Kanji ({word.kanjiLength})
              </button>
              <button
                type="button"
                onClick={() => handleToggleScript("kana")}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  slotScript === "kana"
                    ? "bg-[#C81E45] text-white"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                {word.isKatakana ? "Katakana" : "Hiragana"} ({word.kanaLength})
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setRomajiAuto((v) => !v);
              inputRef.current?.focus({ preventScroll: true });
            }}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
              romajiAuto
                ? "bg-[#FFF1F3] border-[#FBD5DC] text-[#C81E45]"
                : "bg-white border-[#EAECEF] text-[#6B7280] hover:text-[#111827]"
            }`}
            title="Tự động chuyển Romaji sang Hiragana/Katakana khi gõ"
          >
            Romaji → Kana: {romajiAuto ? "Bật" : "Tắt"}
          </button>
        </div>
      </div>

      {/* 1-Box-Per-Character Interactive Slot Input */}
      <form onSubmit={handleSubmit} className="space-y-3">
        <div
          onClick={() => inputRef.current?.focus({ preventScroll: true })}
          className={`relative rounded-xl border-2 p-3.5 sm:p-4 cursor-text transition-colors ${
            wrongFlash
              ? "border-red-500 bg-red-50/60"
              : "border-[#EAECEF] bg-[#F8F9FA] focus-within:border-[#C81E45] focus-within:bg-white"
          }`}
        >
          {/* Visual 1-box-per-character tiles */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
            {Array.from({ length: slotTotal }).map((_, idx) => {
              const ch = chars[idx] || "";
              const isActive = idx === chars.length;
              const isOverflow = idx >= targetSlotCount;
              return (
                <div
                  key={idx}
                  className={`w-11 h-12 sm:w-13 sm:h-14 rounded-xl border-2 flex items-center justify-center text-xl sm:text-2xl font-extrabold transition-all select-none ${
                    wrongFlash
                      ? "border-red-400 bg-white text-red-600"
                      : ch
                      ? isOverflow
                        ? "border-amber-400 bg-amber-50 text-amber-900"
                        : "border-[#C81E45] bg-[#FFF1F3] text-[#111827]"
                      : isActive
                      ? "border-[#111827] bg-white text-[#111827] shadow-xs"
                      : "border-[#D1D5DB] bg-white text-[#9CA3AF]"
                  }`}
                >
                  {ch ? (
                    <span>{ch}</span>
                  ) : isActive ? (
                    <span className="w-0.5 h-6 bg-[#C81E45]" />
                  ) : (
                    <span className="text-xs font-mono text-[#D1D5DB]">{idx + 1}</span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Unified IME-safe input field right beneath/linked to the boxes */}
          <div className="mt-3 flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={handleChange}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={handleCompositionEnd}
              disabled={disabled || submitting}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              placeholder={
                romajiAuto
                  ? `Gõ Romaji (vd: gakusei) hoặc ${scriptHintLabel} rồi nhấn Enter...`
                  : `Nhập trực tiếp bằng bộ gõ tiếng Nhật (${scriptHintLabel}) rồi nhấn Enter...`
              }
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[#EAECEF] bg-white text-sm font-medium text-[#111827] focus:outline-none focus:border-[#C81E45]"
            />

            <button
              type="submit"
              disabled={disabled || submitting || !value.trim()}
              className="px-4 sm:px-5 py-2 rounded-lg bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-50 text-white text-xs sm:text-sm font-bold shrink-0 cursor-pointer transition-colors"
            >
              {submitting ? "Đang ra đòn..." : "Tung đòn ↵"}
            </button>
          </div>
        </div>

        {/* Helper row + Skip vote */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280]">
          <div className="flex items-center gap-2">
            {wrongFlash ? (
              <span className="font-bold text-red-600">
                Chưa chính xác! Hãy thử lại nhanh bằng Kanji hoặc Hiragana/Katakana.
              </span>
            ) : (
              <span>
                Đang chọn: <strong className="text-[#374151]">{scriptHintLabel}</strong> · Hệ thống chấp nhận cả Kanji và Kana đúng của từ.
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onSkipWord}
            disabled={disabled || skipVoted}
            className="text-xs font-semibold text-[#6B7280] hover:text-[#111827] disabled:opacity-50 cursor-pointer underline underline-offset-2"
          >
            {skipVoted ? "Đã đề nghị bỏ qua (chờ đối thủ)" : "Bỏ qua từ này"}
          </button>
        </div>
      </form>
    </div>
  );
}

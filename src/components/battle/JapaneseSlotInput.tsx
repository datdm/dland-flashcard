"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BattleAnswerMode,
  BattleQuizChoice,
  BattleScriptMode,
  BattleWordPrompt,
} from "@/types/battle";
import {
  convertRomajiLive,
  finalizeRomaji,
  splitChars,
} from "@/lib/japaneseRomaji";

interface JapaneseSlotInputProps {
  word: BattleWordPrompt;
  answerMode?: BattleAnswerMode;
  defaultScriptMode: BattleScriptMode;
  skipVoted: boolean;
  disabled?: boolean;
  embedded?: boolean;
  onSubmitAnswer: (answer: string) => Promise<boolean>;
  onSkipWord: () => Promise<void> | void;
}

const CHOICE_LABELS = ["A", "B", "C", "D"];

export default function JapaneseSlotInput({
  word,
  answerMode = "input",
  defaultScriptMode,
  skipVoted,
  disabled = false,
  embedded = true,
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
  const [isFocused, setIsFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [wrongFlash, setWrongFlash] = useState(false);
  const [wrongChoiceId, setWrongChoiceId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const isQuizMode = answerMode === "quiz" && Array.isArray(word.choices) && word.choices.length > 0;

  // Reset state whenever a new word arrives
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
    setWrongChoiceId(null);
    setSubmitting(false);
    setSkipping(false);

    if (answerMode !== "quiz") {
      window.setTimeout(() => {
        inputRef.current?.focus({ preventScroll: true });
      }, 30);
    }
  }, [word.index, word.startedAt, word.hasKanji, defaultScriptMode, answerMode]);

  const handleQuizSelect = useCallback(
    async (choice: BattleQuizChoice) => {
      if (disabled || submitting) return;
      setSubmitting(true);
      setWrongChoiceId(null);
      setWrongFlash(false);
      const isCorrect = await onSubmitAnswer(choice.answer);
      setSubmitting(false);
      if (!isCorrect) {
        setWrongChoiceId(choice.id);
        setWrongFlash(true);
        window.setTimeout(() => {
          setWrongChoiceId((cur) => (cur === choice.id ? null : cur));
          setWrongFlash(false);
        }, 600);
      }
    },
    [disabled, submitting, onSubmitAnswer]
  );

  // Keyboard shortcuts 1-4 for Quiz mode (ignored while typing in chat or other inputs)
  useEffect(() => {
    if (!isQuizMode || disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      const idx = ["1", "2", "3", "4"].indexOf(e.key);
      if (idx >= 0 && word.choices && word.choices[idx]) {
        e.preventDefault();
        handleQuizSelect(word.choices[idx]);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isQuizMode, disabled, word.choices, handleQuizSelect]);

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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !isComposing && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSubmit();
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
      ? `Kanji · ${word.kanjiLength} ô`
      : word.isKatakana
      ? `Katakana · ${word.kanaLength} ô`
      : `Hiragana · ${word.kanaLength} ô`;

  const containerCls = embedded
    ? "rounded-xl sm:rounded-2xl bg-[#0D111C]/90 backdrop-blur-md border border-[#343E57]/90 px-2.5 py-2 sm:px-4 sm:py-3.5 text-white shadow-2xl space-y-1.5 sm:space-y-2.5"
    : "rounded-2xl bg-white border border-[#EAECEF] p-4 sm:p-5 text-[#111827] space-y-3.5";

  return (
    <div className={containerCls}>
      {/* Compact Header Row: Word Meaning + Mode Controls + Skip */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 text-[10px] font-bold uppercase tracking-wider">
            <span className={embedded ? "text-[#FF6B81]" : "text-[#C81E45]"}>
              Từ {word.index + 1}/{word.total}
            </span>
            <span className={embedded ? "text-slate-500" : "text-[#9CA3AF]"}>·</span>
            <span className={embedded ? "text-slate-300" : "text-[#6B7280]"}>
              {isQuizMode ? "Trắc nghiệm" : scriptHintLabel}
            </span>
            {wrongFlash && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-red-500/20 border border-red-400/50 text-red-300 normal-case font-bold">
                Sai! Thử lại
              </span>
            )}
          </div>
          <h2
            className={`text-sm sm:text-xl font-extrabold tracking-tight leading-snug line-clamp-2 sm:truncate ${
              embedded ? "text-white" : "text-[#111827]"
            }`}
            title={word.meaning}
          >
            {word.meaning}
          </h2>
        </div>

        {/* Right Compact Controls */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {!isQuizMode && word.hasKanji && (
            <div
              className={`flex items-center rounded-lg border p-0.5 text-[10px] font-bold ${
                embedded
                  ? "border-[#343E57] bg-[#141926]"
                  : "border-[#EAECEF] bg-[#F8F9FA]"
              }`}
            >
              <button
                type="button"
                onClick={() => handleToggleScript("kanji")}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  slotScript === "kanji"
                    ? "bg-[#C81E45] text-white"
                    : embedded
                    ? "text-slate-300 hover:text-white"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                Kanji ({word.kanjiLength})
              </button>
              <button
                type="button"
                onClick={() => handleToggleScript("kana")}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  slotScript === "kana"
                    ? "bg-[#C81E45] text-white"
                    : embedded
                    ? "text-slate-300 hover:text-white"
                    : "text-[#4B5563] hover:text-[#111827]"
                }`}
              >
                {word.isKatakana ? "Kata" : "Hira"} ({word.kanaLength})
              </button>
            </div>
          )}

          {!isQuizMode && (
            <button
              type="button"
              onClick={() => {
                setRomajiAuto((v) => !v);
                inputRef.current?.focus({ preventScroll: true });
              }}
              className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition-colors cursor-pointer ${
                romajiAuto
                  ? embedded
                    ? "bg-[#C81E45]/25 border-[#FF5A79]/60 text-[#FF8FA3]"
                    : "bg-[#FFF1F3] border-[#FBD5DC] text-[#C81E45]"
                  : embedded
                  ? "bg-[#141926] border-[#343E57] text-slate-300 hover:text-white"
                  : "bg-white border-[#EAECEF] text-[#6B7280]"
              }`}
              title="Tự động chuyển Romaji sang Hiragana/Katakana khi gõ"
            >
              Romaji: {romajiAuto ? "Bật" : "Tắt"}
            </button>
          )}

          <button
            type="button"
            onClick={async () => {
              if (disabled || skipping || submitting) return;
              setSkipping(true);
              try {
                await onSkipWord();
              } finally {
                setSkipping(false);
              }
            }}
            disabled={disabled || skipVoted || skipping || submitting}
            className={`px-2 py-1 rounded-lg border text-[10px] font-bold transition-colors cursor-pointer disabled:opacity-45 ${
              embedded
                ? "bg-[#141926] border-[#343E57] text-slate-300 hover:text-white hover:border-slate-400"
                : "bg-white border-[#EAECEF] text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            {skipping ? "Đang bỏ qua..." : "Bỏ qua"}
          </button>
        </div>
      </div>

      {/* BODY: Quiz 4-Choice Grid OR Tile-Only Character Slots */}
      {isQuizMode ? (
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
          {(word.choices || []).map((choice, idx) => {
            const isWrong = wrongChoiceId === choice.id;
            return (
              <button
                key={choice.id}
                type="button"
                disabled={disabled || submitting}
                onClick={() => handleQuizSelect(choice)}
                className={`group relative flex items-center gap-2 sm:gap-2.5 min-h-[44px] px-2.5 py-2 sm:px-3.5 sm:py-3 rounded-xl border text-left transition-all cursor-pointer touch-manipulation active:scale-[0.98] disabled:opacity-60 ${
                  isWrong
                    ? "bg-red-500/25 border-red-400 text-white"
                    : embedded
                    ? "bg-[#161C2C]/90 hover:bg-[#1E273D] border-[#343E57] hover:border-[#FF5A79] text-white"
                    : "bg-[#F8F9FA] hover:bg-[#FFF1F3] border-[#EAECEF] hover:border-[#C81E45] text-[#111827]"
                }`}
              >
                <span
                  className={`w-5 h-5 sm:w-6 sm:h-6 rounded-md sm:rounded-lg flex items-center justify-center text-[10px] sm:text-[11px] font-black shrink-0 ${
                    isWrong
                      ? "bg-red-500 text-white"
                      : embedded
                      ? "bg-[#232C43] group-hover:bg-[#C81E45] text-slate-200 group-hover:text-white"
                      : "bg-white border border-[#EAECEF] group-hover:bg-[#C81E45] group-hover:text-white text-[#374151]"
                  }`}
                >
                  {CHOICE_LABELS[idx] || idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs sm:text-base font-extrabold leading-tight truncate">
                    {choice.displayMain}
                  </div>
                  {choice.displaySub && (
                    <div
                      className={`text-[10px] sm:text-[11px] truncate mt-0.5 ${
                        embedded ? "text-slate-300" : "text-[#6B7280]"
                      }`}
                    >
                      {choice.displaySub}
                    </div>
                  )}
                </div>
                <span
                  className={`hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                    embedded ? "bg-white/10 text-slate-300" : "bg-white text-[#9CA3AF]"
                  }`}
                >
                  {idx + 1}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        /* Tile-Only Interactive Input — NO visible text box below */
        <form onSubmit={handleSubmit} className="flex flex-row items-center gap-1.5 sm:gap-2.5">
          <div
            onClick={() => inputRef.current?.focus({ preventScroll: true })}
            className={`relative flex-1 min-w-0 rounded-xl border px-2 py-1.5 sm:px-3 sm:py-2.5 cursor-text transition-colors ${
              wrongFlash
                ? "border-red-400 bg-red-500/15"
                : isFocused
                ? embedded
                  ? "border-[#FF5A79]/85 bg-[#141926]/95"
                  : "border-[#C81E45] bg-white"
                : embedded
                ? "border-[#343E57] bg-[#141926]/80 hover:border-[#4A5778]"
                : "border-[#EAECEF] bg-[#F8F9FA]"
            }`}
          >
            {/* Visually hidden native input covering the tile row for seamless IME + Romaji + mobile keyboard */}
            <input
              ref={inputRef}
              type="text"
              enterKeyHint="send"
              value={value}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={handleCompositionEnd}
              disabled={disabled || submitting}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label={`Nhập đáp án tiếng Nhật (${scriptHintLabel})`}
              className="absolute inset-0 w-full h-full opacity-0 text-base cursor-text"
            />

            {/* Pure 1-box-per-character tiles */}
            <div className="pointer-events-none flex flex-wrap items-center justify-center gap-1 sm:gap-2">
              {Array.from({ length: slotTotal }).map((_, idx) => {
                const ch = chars[idx] || "";
                const isActive = idx === chars.length;
                const isOverflow = idx >= targetSlotCount;
                return (
                  <div
                    key={idx}
                    className={`w-8 h-9 sm:w-12 sm:h-13 rounded-lg sm:rounded-xl border-2 flex items-center justify-center text-sm sm:text-2xl font-extrabold transition-all select-none ${
                      wrongFlash
                        ? "border-red-400 bg-red-500/20 text-red-200"
                        : ch
                        ? isOverflow
                          ? "border-amber-400 bg-amber-500/20 text-amber-200"
                          : embedded
                          ? "border-[#FF5A79] bg-[#C81E45]/25 text-white"
                          : "border-[#C81E45] bg-[#FFF1F3] text-[#111827]"
                        : isActive && isFocused
                        ? embedded
                          ? "border-white bg-[#1F2940] text-white shadow-sm"
                          : "border-[#111827] bg-white text-[#111827]"
                        : embedded
                        ? "border-[#3A4562] bg-[#1A2133] text-slate-400"
                        : "border-[#D1D5DB] bg-white text-[#9CA3AF]"
                    }`}
                  >
                    {ch ? (
                      <span>{ch}</span>
                    ) : isActive && isFocused ? (
                      <span className="w-0.5 h-4 sm:h-5 bg-[#FF5A79] animate-pulse" />
                    ) : (
                      <span className="text-[10px] sm:text-[11px] font-mono opacity-45">{idx + 1}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={disabled || submitting || !value.trim()}
            className="px-3 sm:px-5 py-2.5 sm:py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-45 text-white text-xs sm:text-sm font-extrabold shrink-0 whitespace-nowrap cursor-pointer touch-manipulation transition-colors shadow-md"
          >
            {submitting ? "..." : (
              <>
                <span className="sm:hidden">Bắn ↵</span>
                <span className="hidden sm:inline">Tung đòn ↵</span>
              </>
            )}
          </button>
        </form>
      )}
    </div>
  );
}

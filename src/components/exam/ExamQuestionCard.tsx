"use client";

import React from "react";
import { ExamQuestion, ExamSubQuestion } from "@/types/exam";
import AudioSeekPlayer from "@/components/AudioSeekPlayer";

interface Props {
  question: ExamQuestion | ExamSubQuestion;
  index: number;
  selected: number[];
  onChange: (qid: number, selected: number[]) => void;
  showResult?: boolean;
  showMondaiBadge?: boolean;
  onOpenMazii?: (word: string) => void;
  isFocused?: boolean;
}

const OPTION_PREFIXES = ["1", "2", "3", "4", "5"];

export default function ExamQuestionCard({
  question,
  index,
  selected,
  onChange,
  showResult = false,
  showMondaiBadge = false,
  isFocused = false,
}: Props) {
  const [showScript, setShowScript] = React.useState(false);

  const handleSelect = (idx: number) => {
    if (showResult) return;
    if (question.type === "multiple") {
      const next = selected.includes(idx)
        ? selected.filter((i) => i !== idx)
        : [...selected, idx];
      onChange(question.id, next);
    } else {
      onChange(question.id, [idx]);
    }
  };

  const hasAnswered = selected.length > 0;
  const isCorrect =
    showResult &&
    selected.length === question.answers.length &&
    selected.every((a) => question.answers.includes(a));

  const audioScript = (question as { audioScript?: string }).audioScript;
  const majorSection = (question as { majorSection?: string }).majorSection;
  const mondaiLabel = (question as { mondai?: string }).mondai;
  const vietnameseTranslation = (question as { vietnameseTranslation?: string })
    .vietnameseTranslation;

  return (
    <div
      id={`question-${question.id}`}
      className={`p-4 sm:p-5 rounded-2xl border transition-all duration-200 scroll-mt-32 ${
        isFocused
          ? "border-[#C81E45] ring-2 ring-[#C81E45]/15 bg-[#FFFDFD]"
          : showResult
          ? isCorrect
            ? "bg-emerald-50/40 border-emerald-200"
            : hasAnswered
            ? "bg-rose-50/40 border-rose-200"
            : "bg-[#FAFAFB] border-[#EAECEF]"
          : hasAnswered
          ? "bg-white border-[#FBD5DC]"
          : "bg-white border-[#EAECEF] hover:border-[#D1D5DB]"
      }`}
    >
      {/* Optional standalone Mondai header */}
      {showMondaiBadge && mondaiLabel && (
        <div className="text-[11px] font-bold text-[#C81E45] bg-[#FFF1F3] border border-[#FBD5DC] px-2.5 py-0.5 rounded-md mb-3 inline-block">
          {mondaiLabel}
        </div>
      )}

      {/* Question Header & Prompt */}
      <div className="flex items-start gap-3 mb-4">
        <span
          className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 tabular-nums ${
            showResult
              ? isCorrect
                ? "bg-emerald-600 text-white"
                : "bg-rose-600 text-white"
              : hasAnswered
              ? "bg-[#C81E45] text-white"
              : "bg-[#FAFAFB] text-[#4B5563] border border-[#EAECEF]"
          }`}
        >
          Câu {index}
        </span>

        <div className="flex-1 min-w-0">
          <p
            className="text-[15px] sm:text-base font-semibold text-[#111827] leading-[1.8] tracking-wide select-text"
            dangerouslySetInnerHTML={{
              __html: question.question
                .replace(/^[0-9０-９]+[\.\s、\s]+/g, "")
                .replace(
                  /\[([^\]]+)\]|【([^】]+)】/g,
                  (_match, p1, p2) =>
                    `<span class="font-extrabold text-[#C81E45] underline decoration-2 decoration-[#C81E45] underline-offset-4 px-0.5">${p1 || p2}</span>`
                )
                .replace(
                  /★/g,
                  '<span class="text-[#C81E45] font-extrabold text-base px-0.5">★</span>'
                ),
            }}
          />
        </div>
      </div>

      {/* Audio Playback for Listening questions */}
      {(audioScript || majorSection === "listening") && (
        <div className="mb-4 space-y-2">
          <AudioSeekPlayer
            textToSpeak={audioScript || question.question}
            title={mondaiLabel ? `${mondaiLabel} - Câu ${index}` : `Câu hỏi ${index}`}
          />
          {showResult && audioScript && (
            <button
              type="button"
              onClick={() => setShowScript((prev) => !prev)}
              className="px-3 py-1.5 bg-[#FAFAFB] hover:bg-[#FFF5F6] border border-[#EAECEF] hover:border-[#FBD5DC] text-[#374151] hover:text-[#C81E45] rounded-lg text-xs font-semibold transition-colors cursor-pointer"
            >
              {showScript ? "Ẩn kịch bản (Script)" : "Xem kịch bản (Script) & Dịch nghĩa"}
            </button>
          )}
        </div>
      )}

      {/* Collapsible Listening Script */}
      {showScript && audioScript && (
        <div className="mb-4 p-4 rounded-xl bg-[#FAFAFB] border border-[#EAECEF] text-xs text-[#374151] space-y-2 select-text">
          <div className="font-bold text-[#111827]">Kịch bản bài nghe (Script)</div>
          <div className="whitespace-pre-wrap leading-loose font-medium text-[#111827]">
            {audioScript}
          </div>
          {vietnameseTranslation && (
            <div className="pt-2 border-t border-[#EAECEF] text-[#4B5563]">
              <span className="font-bold text-[#111827]">Dịch nghĩa: </span>
              {vietnameseTranslation}
            </div>
          )}
        </div>
      )}

      {/* Options Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {question.options.map((opt, idx) => {
          const isSelected = selected.includes(idx);
          const isRightAnswer = showResult && question.answers.includes(idx);
          const isWrongSelection = showResult && isSelected && !isRightAnswer;

          let optionStyle =
            "bg-[#FAFAFB] border-[#EAECEF] text-[#1F2937] hover:bg-[#FFF5F6] hover:border-[#FBD5DC]";

          if (showResult) {
            if (isRightAnswer) {
              optionStyle =
                "bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold ring-1 ring-emerald-300";
            } else if (isWrongSelection) {
              optionStyle =
                "bg-rose-50 border-rose-300 text-rose-900 line-through opacity-85";
            } else {
              optionStyle = "bg-[#FAFAFB] border-[#EAECEF] text-[#9CA3AF] opacity-70";
            }
          } else if (isSelected) {
            optionStyle =
              "bg-[#FFF5F6] border-[#C81E45] text-[#111827] font-semibold ring-1 ring-[#C81E45]";
          }

          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleSelect(idx)}
              disabled={showResult}
              className={`w-full text-left px-3.5 py-2.5 sm:py-3 rounded-xl border transition-all flex items-start gap-3 cursor-pointer leading-relaxed ${optionStyle}`}
            >
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-xs shrink-0 mt-0.5 transition-colors ${
                  isSelected && !showResult
                    ? "bg-[#C81E45] text-white"
                    : isRightAnswer
                    ? "bg-emerald-600 text-white"
                    : isWrongSelection
                    ? "bg-rose-600 text-white"
                    : "bg-white border border-[#D1D5DB] text-[#4B5563]"
                }`}
              >
                {OPTION_PREFIXES[idx] || idx + 1}
              </span>
              <span className="flex-1 select-text text-sm sm:text-[15px] leading-relaxed">
                {opt}
              </span>
              {showResult && isRightAnswer && (
                <span className="text-xs font-extrabold text-emerald-700 shrink-0 mt-1">
                  ✓
                </span>
              )}
              {showResult && isWrongSelection && (
                <span className="text-xs font-extrabold text-rose-700 shrink-0 mt-1">
                  ✕
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Explanation in Review mode */}
      {showResult && question.explanation && (
        <div className="mt-3.5 p-3.5 sm:p-4 bg-[#FFF5F6] border border-[#FBD5DC] rounded-xl text-xs sm:text-sm text-[#374151] leading-relaxed">
          <div className="font-bold text-[#881337] mb-1">
            Giải thích chi tiết (解説)
          </div>
          <p className="select-text whitespace-pre-wrap leading-relaxed">
            {question.explanation}
          </p>
        </div>
      )}
    </div>
  );
}

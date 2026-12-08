"use client";

import React from "react";
import { ExamPassageGroup } from "@/types/exam";
import ExamQuestionCard from "./ExamQuestionCard";

interface Props {
  passage: ExamPassageGroup;
  startIndex?: number;
  questionIndexMap?: Map<number, number> | Record<number, number>;
  answers: Record<number, number[]>;
  onChange: (qid: number, selected: number[]) => void;
  showResult?: boolean;
  onOpenMazii?: (word: string) => void;
}

export default function ExamPassageCard({
  passage,
  startIndex = 1,
  questionIndexMap,
  answers,
  onChange,
  showResult = false,
  onOpenMazii,
}: Props) {
  return (
    <div id={`passage-${passage.id}`} className="mb-6 scroll-mt-32">
      {/* Passage Header */}
      <div className="flex items-center justify-between gap-2 mb-3 px-0.5 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[11px] font-bold shrink-0">
            読解本文
          </span>
          <span className="font-bold text-sm text-[#111827] truncate">
            {passage.mondai ? `${passage.mondai} — ` : ""}
            {passage.passageTitle && !passage.passageTitle.startsWith("passage-")
              ? passage.passageTitle
              : `Đoạn văn (Câu ${passage.questions.map((q) => q.id).join(", ")})`}
          </span>
        </div>
        <span className="text-xs font-semibold text-[#6B7280] shrink-0">
          {passage.questions.length} câu hỏi
        </span>
      </div>

      {/* Split layout: Passage left (sticky), Sub-questions right */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        <div className="w-full lg:w-1/2 shrink-0">
          <div className="lg:sticky lg:top-28 bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF]">
            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-[#F3F4F6]">
              <span className="text-[11px] font-bold text-[#C81E45] uppercase tracking-wider">
                Văn bản đọc hiểu
              </span>
              <span className="text-[11px] text-[#9CA3AF] font-medium">
                Bôi đen chữ để tra Mazii
              </span>
            </div>

            <div className="max-h-[48vh] lg:max-h-[64vh] overflow-y-auto pr-2 custom-scrollbar">
              <p className="whitespace-pre-wrap text-[14.5px] sm:text-[15.5px] leading-[1.95] text-[#111827] font-normal tracking-wide select-text">
                {passage.passageText}
              </p>
            </div>
          </div>
        </div>

        {/* Passage Questions */}
        <div className="w-full lg:w-1/2 flex-1 space-y-3">
          {passage.questions.map((q, idx) => {
            const displayIndex =
              questionIndexMap instanceof Map
                ? questionIndexMap.get(q.id) ?? q.id
                : (questionIndexMap as Record<number, number>)?.[q.id] ??
                  (typeof q.id === "number" ? q.id : startIndex + idx);

            return (
              <ExamQuestionCard
                key={q.id}
                question={q}
                index={displayIndex}
                selected={answers[q.id] || []}
                onChange={onChange}
                showResult={showResult}
                onOpenMazii={onOpenMazii}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

"use client";

import React from "react";
import { ExamData, ExamMajorSection, ExamPassageGroup } from "@/types/exam";
import { getStructuredMajorSections } from "@/lib/examUtils";

interface Props {
  examData?: ExamData;
  answers: Record<number, number[]>;
  currentQuestionId: number | null;
  onNavigate: (qid: number) => void;
  onNavigatePassage?: (pid: string) => void;
  onNavigateMondai?: (mondaiId: string) => void;
  resultsMap?: Record<number, boolean>;
  selectedSectionIds?: string[];
}

export default function ExamSectionNav({
  examData,
  answers,
  currentQuestionId,
  onNavigate,
  onNavigatePassage,
  onNavigateMondai,
  resultsMap,
  selectedSectionIds,
}: Props) {
  if (!examData) return null;

  const majorSections: ExamMajorSection[] = getStructuredMajorSections(examData);
  const passages: ExamPassageGroup[] = examData.passages || [];
  const isReviewMode = resultsMap !== undefined;

  const displayedMajors =
    selectedSectionIds && selectedSectionIds.length > 0
      ? majorSections.filter((m) => selectedSectionIds.includes(m.id))
      : majorSections;

  const getBtnStyle = (qid: number) => {
    const isAnswered = answers[qid]?.length > 0;
    const isCurrent = currentQuestionId === qid;
    const isCorrect = resultsMap?.[qid];

    if (isReviewMode) {
      if (isCorrect) {
        return "bg-emerald-600 border-emerald-600 text-white font-bold";
      }
      if (isAnswered) {
        return "bg-rose-600 border-rose-600 text-white font-bold";
      }
      return "bg-[#F3F4F6] border-[#E5E7EB] text-[#9CA3AF]";
    }

    if (isCurrent) {
      return "bg-[#111827] border-[#111827] text-white font-bold ring-2 ring-[#C81E45]/30";
    }
    if (isAnswered) {
      return "bg-[#C81E45] border-[#C81E45] text-white font-bold";
    }
    return "bg-white border-[#EAECEF] text-[#4B5563] hover:border-[#C81E45] hover:text-[#C81E45]";
  };

  return (
    <div className="space-y-3.5">
      {/* Compact Legend */}
      <div className="flex items-center flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#6B7280] pb-2 border-b border-[#F3F4F6]">
        {isReviewMode ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" /> Đúng
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-rose-600" /> Sai
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#E5E7EB]" /> Bỏ trống
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#C81E45]" /> Đã làm
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#111827]" /> Đang xem
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-white border border-[#D1D5DB]" /> Chưa làm
            </span>
          </>
        )}
      </div>

      {displayedMajors.map((major) => {
        let totalMajorQ = 0;
        let answeredMajorQ = 0;
        let correctMajorQ = 0;

        major.mondais.forEach((m) => {
          (m.questionIds || []).forEach((qid) => {
            totalMajorQ++;
            if (answers[qid]?.length > 0) answeredMajorQ++;
            if (resultsMap?.[qid]) correctMajorQ++;
          });
          (m.passageIds || []).forEach((pid) => {
            const pg = passages.find((p) => p.id === pid);
            if (pg) {
              pg.questions.forEach((q) => {
                totalMajorQ++;
                if (answers[q.id]?.length > 0) answeredMajorQ++;
                if (resultsMap?.[q.id]) correctMajorQ++;
              });
            }
          });
        });

        return (
          <div key={major.id} className="space-y-2.5">
            {/* Major Section Header */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#111827] flex items-center gap-1.5 truncate">
                <span>{major.icon}</span>
                <span className="truncate">{major.name}</span>
              </span>
              <span className="text-[11px] font-bold text-[#C81E45] bg-[#FFF1F3] px-2 py-0.5 rounded-md border border-[#FBD5DC] shrink-0 tabular-nums">
                {isReviewMode
                  ? `${correctMajorQ}/${totalMajorQ}`
                  : `${answeredMajorQ}/${totalMajorQ}`}
              </span>
            </div>

            {/* Mondai Sub-sections */}
            <div className="space-y-2">
              {major.mondais.map((mondai, mIdx) => (
                <div
                  key={mIdx}
                  className="bg-[#FAFAFB] rounded-xl p-2.5 border border-[#EAECEF] space-y-2"
                >
                  <button
                    type="button"
                    onClick={() => onNavigateMondai?.(mondai.id)}
                    className="w-full flex items-center justify-between text-left cursor-pointer group"
                  >
                    <span className="text-[11px] font-bold text-[#4B5563] group-hover:text-[#C81E45] transition-colors truncate">
                      {mondai.title}
                    </span>
                  </button>

                  {(mondai.questionIds || []).length > 0 && (
                    <div className="grid grid-cols-6 gap-1.5">
                      {mondai.questionIds.map((qid) => (
                        <button
                          key={qid}
                          type="button"
                          onClick={() => onNavigate(qid)}
                          className={`h-7 rounded-lg border text-[11px] flex items-center justify-center transition-all cursor-pointer tabular-nums ${getBtnStyle(
                            qid
                          )}`}
                        >
                          {qid}
                        </button>
                      ))}
                    </div>
                  )}

                  {(mondai.passageIds || []).map((pid) => {
                    const pg = passages.find((p) => p.id === pid);
                    if (!pg) return null;

                    return (
                      <div
                        key={pid}
                        className="space-y-1.5 pt-1.5 border-t border-[#EAECEF]"
                      >
                        <button
                          type="button"
                          onClick={() => onNavigatePassage?.(pid)}
                          className="text-[11px] font-semibold text-[#C81E45] hover:underline flex items-center gap-1 cursor-pointer text-left truncate max-w-full"
                        >
                          <span className="truncate">
                            {pg.passageTitle && !pg.passageTitle.startsWith("passage-")
                              ? pg.passageTitle
                              : `Đoạn văn (${pg.questions.map((q) => q.id).join(", ")})`}
                          </span>
                        </button>

                        <div className="grid grid-cols-6 gap-1.5">
                          {pg.questions.map((q) => (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => onNavigate(q.id)}
                              className={`h-7 rounded-lg border text-[11px] flex items-center justify-center transition-all cursor-pointer tabular-nums ${getBtnStyle(
                                q.id
                              )}`}
                            >
                              {q.id}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

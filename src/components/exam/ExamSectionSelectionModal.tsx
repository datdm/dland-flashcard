"use client";

import React, { useState, useEffect } from "react";
import { StoredExam, ExamMajorSection } from "@/types/exam";
import { getStructuredMajorSections, isExamSectionDisabled } from "@/lib/examUtils";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  exam: StoredExam | null;
  initialSelectedIds?: string[];
  hasDraft?: boolean;
  onConfirm: (selectedSectionIds: string[]) => void;
}

export default function ExamSectionSelectionModal({
  isOpen,
  onClose,
  exam,
  initialSelectedIds,
  hasDraft = false,
  onConfirm,
}: Props) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (exam && isOpen) {
      const enabledSections = getStructuredMajorSections(exam.data);
      const enabledIds = new Set(enabledSections.map((s) => s.id));
      if (initialSelectedIds && initialSelectedIds.length > 0) {
        const filtered = initialSelectedIds.filter((id) => enabledIds.has(id));
        setSelectedIds(filtered.length > 0 ? filtered : enabledSections.map((s) => s.id));
      } else {
        setSelectedIds(enabledSections.map((s) => s.id));
      }
    }
  }, [exam, isOpen, initialSelectedIds]);

  if (!isOpen || !exam) return null;

  const allMajorSections = getStructuredMajorSections(exam.data, { includeDisabled: true });
  const selectableSections = allMajorSections.filter((s) => !isExamSectionDisabled(s.id));

  const getSectionQCount = (sec: ExamMajorSection) => {
    const passageMap = new Map<string, { questions?: unknown[] }>();
    (exam.data.passages || []).forEach((p) => passageMap.set(p.id, p));

    let count = 0;
    sec.mondais.forEach((m) => {
      count += m.questionIds?.length || 0;
      (m.passageIds || []).forEach((pid) => {
        const pg = passageMap.get(pid);
        if (pg) count += pg.questions?.length || 0;
      });
    });
    return count;
  };

  const sectionCounts = allMajorSections.map((sec) => ({
    sec,
    qCount: getSectionQCount(sec),
    disabled: isExamSectionDisabled(sec.id),
  }));

  const totalQuestionsAll = sectionCounts
    .filter((s) => !s.disabled)
    .reduce((acc, s) => acc + s.qCount, 0);
  const selectedQCount = sectionCounts
    .filter((s) => !s.disabled && selectedIds.includes(s.sec.id))
    .reduce((acc, s) => acc + s.qCount, 0);

  const estimatedTimeMins =
    totalQuestionsAll > 0
      ? Math.round(
          (selectedQCount / totalQuestionsAll) * Math.round(exam.data.meta.timeLimit / 60)
        )
      : 0;

  const toggleSection = (id: string) => {
    if (isExamSectionDisabled(id)) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectAll = () => setSelectedIds(selectableSections.map((s) => s.id));
  const deselectAll = () => setSelectedIds([]);

  const handleConfirm = () => {
    if (selectedIds.length === 0) {
      alert("Vui lòng chọn ít nhất 1 phần thi để làm bài.");
      return;
    }
    onConfirm(selectedIds);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-xl border border-[#EAECEF] max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* LearnD Blush Editorial Header */}
        <div className="p-5 bg-[#FFF5F6] border-b border-[#FBD5DC] relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 text-[#6B7280] hover:text-[#C81E45] bg-white hover:bg-[#FFF1F3] border border-[#FBD5DC] w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
            title="Đóng"
          >
            ✕
          </button>

          <div className="flex items-center gap-2 mb-1.5 flex-wrap pr-10">
            <span className="px-2.5 py-0.5 rounded-md text-[11px] font-extrabold bg-[#C81E45] text-white">
              JLPT {exam.data.meta.level}
            </span>
            {exam.data.meta.year && (
              <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-white text-[#4B5563] border border-[#FBD5DC]">
                {exam.data.meta.year}
              </span>
            )}
          </div>

          <h2 className="text-base sm:text-lg font-bold tracking-tight leading-snug text-[#111827] pr-8">
            {exam.data.meta.title}
          </h2>
          <p className="text-xs text-[#6B7280] mt-1">
            Chọn các phần thi bạn muốn luyện trong lượt thi này.
          </p>
        </div>

        {/* Section List Body */}
        <div className="p-5 space-y-3.5 overflow-y-auto flex-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-[#6B7280] uppercase tracking-wider text-[11px]">
              Danh sách phần thi ({selectableSections.length} phần khả dụng)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={selectAll}
                className="text-xs text-[#C81E45] hover:underline font-bold cursor-pointer"
              >
                Chọn tất cả
              </button>
              <span className="text-[#D1D5DB]">•</span>
              <button
                type="button"
                onClick={deselectAll}
                className="text-xs text-[#6B7280] hover:text-[#111827] font-medium cursor-pointer"
              >
                Bỏ chọn
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {sectionCounts.map(({ sec, qCount, disabled }) => {
              const isChecked = !disabled && selectedIds.includes(sec.id);
              return (
                <div
                  key={sec.id}
                  onClick={() => !disabled && toggleSection(sec.id)}
                  aria-disabled={disabled}
                  className={`p-3.5 rounded-xl border transition-all flex items-center justify-between select-none ${
                    disabled
                      ? "bg-[#F9FAFB] border-[#EAECEF] opacity-60 cursor-not-allowed"
                      : isChecked
                      ? "bg-[#FFF5F6] border-[#C81E45] ring-1 ring-[#C81E45] cursor-pointer"
                      : "bg-white border-[#EAECEF] hover:border-[#FBD5DC] hover:bg-[#FAFAFB] cursor-pointer"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={disabled}
                      onChange={() => {}}
                      className="w-4 h-4 rounded accent-[#C81E45] cursor-pointer disabled:cursor-not-allowed shrink-0"
                    />
                    <span className="w-8 h-8 rounded-lg bg-white border border-[#EAECEF] flex items-center justify-center text-base shrink-0">
                      {sec.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#111827] truncate flex items-center gap-2">
                        <span className="truncate">{sec.name}</span>
                        {disabled && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-gray-200 text-gray-600 shrink-0">
                            Tạm khóa
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#6B7280] font-medium">
                        {disabled ? "Phần nghe tạm thời chưa mở" : sec.japaneseName}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0 ml-3">
                    <div className={`text-xs font-extrabold tabular-nums ${disabled ? "text-[#9CA3AF]" : "text-[#C81E45]"}`}>
                      {qCount} câu
                    </div>
                    <div className="text-[11px] text-[#6B7280]">
                      {sec.mondais.length} Mondai
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Summary Strip */}
          <div className="bg-[#FAFAFB] border border-[#EAECEF] rounded-xl p-3.5 flex items-center justify-between gap-3 text-xs">
            <div>
              <div className="text-[11px] font-semibold text-[#6B7280]">
                Phần thi đã chọn
              </div>
              <div className="font-extrabold text-sm text-[#111827] mt-0.5 tabular-nums">
                {selectedIds.length}/{selectableSections.length} phần ·{" "}
                <span className="text-[#C81E45]">{selectedQCount} câu hỏi</span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-semibold text-[#6B7280]">
                Thời gian dự kiến
              </div>
              <div className="font-extrabold text-sm text-[#111827] mt-0.5 tabular-nums">
                ~{estimatedTimeMins} phút
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-[#FAFAFB] border-t border-[#EAECEF] flex items-center gap-2.5 justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white border border-[#EAECEF] text-[#4B5563] font-semibold text-xs hover:bg-gray-50 transition-colors cursor-pointer"
          >
            Hủy
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={selectedIds.length === 0}
            className={`px-5 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer ${
              selectedIds.length > 0
                ? "bg-[#C81E45] hover:bg-[#A61738] text-white"
                : "bg-gray-200 text-gray-400 cursor-not-allowed"
            }`}
          >
            {hasDraft ? "Tiếp tục làm bài →" : "Bắt đầu làm bài →"}
          </button>
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { useState, useEffect } from "react";
import { getJLPTLevelStructure } from "@/data/jlptStructure";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialLevel?: string;
}

export default function ExamStructureModal({
  isOpen,
  onClose,
  initialLevel = "N2",
}: Props) {
  const [activeLevel, setActiveLevel] = useState<string>(
    initialLevel.toUpperCase()
  );

  useEffect(() => {
    if (isOpen && initialLevel) {
      setActiveLevel(initialLevel.toUpperCase());
    }
  }, [isOpen, initialLevel]);

  if (!isOpen) return null;

  const structure = getJLPTLevelStructure(activeLevel);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl w-full max-w-5xl max-h-[90vh] shadow-xl border border-[#EAECEF] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header - LearnD Blush Editorial */}
        <div className="px-5 sm:px-6 py-4 bg-[#FFF5F6] border-b border-[#FBD5DC] flex items-center justify-between gap-3 shrink-0">
          <div>
            <span className="inline-block px-2 py-0.5 rounded-md bg-white border border-[#FBD5DC] text-[#C81E45] text-[10px] font-extrabold uppercase tracking-wide mb-1">
              JLPT Blueprint
            </span>
            <h2 className="text-base sm:text-lg font-bold text-[#111827]">
              Cấu trúc đề thi JLPT chuẩn quốc tế
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Phân bổ thời gian, số lượng câu hỏi và mục tiêu đánh giá chi tiết từng Mondai.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white hover:bg-[#FFF1F3] border border-[#FBD5DC] flex items-center justify-center text-[#6B7280] hover:text-[#C81E45] transition-colors font-bold text-xs cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Level Switcher Tabs */}
        <div className="px-5 sm:px-6 py-3 bg-[#FAFAFB] border-b border-[#EAECEF] flex items-center justify-between gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {["N5", "N4", "N3", "N2", "N1"].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setActiveLevel(lvl)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  activeLevel === lvl
                    ? "bg-[#C81E45] text-white"
                    : "bg-white text-[#4B5563] border border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                }`}
              >
                JLPT {lvl}
              </button>
            ))}
          </div>

          <div className="text-xs font-bold text-[#C81E45] bg-[#FFF1F3] px-3 py-1.5 rounded-xl border border-[#FBD5DC]">
            Tổng thời gian thi: {structure.totalExamTimeMinutes} phút
          </div>
        </div>

        {/* Table Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 custom-scrollbar">
          {structure.sections.map((sec, sIdx) => (
            <div
              key={sIdx}
              className="border border-[#EAECEF] rounded-2xl overflow-hidden bg-white"
            >
              {/* Exam Section Title Header */}
              <div className="bg-[#FFF5F6] border-b border-[#FBD5DC] px-4 py-3 flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold text-sm text-[#111827]">
                  {sec.name}
                </span>
                <span className="text-xs font-bold bg-white text-[#C81E45] border border-[#FBD5DC] px-2.5 py-0.5 rounded-full">
                  Thời gian thi: {sec.timeMinutes} phút
                </span>
              </div>

              {/* Major Sections Table */}
              <div className="overflow-x-auto custom-scrollbar">
                <table className="w-full min-w-[660px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#FAFAFB] text-[#6B7280] font-bold uppercase tracking-wider text-[11px] border-b border-[#EAECEF]">
                      <th className="p-3 w-36 border-r border-[#EAECEF] text-center">
                        Mục lớn
                      </th>
                      <th className="p-3 w-48 border-r border-[#EAECEF]">
                        Mondai
                      </th>
                      <th className="p-3 w-20 border-r border-[#EAECEF] text-center">
                        Số câu
                      </th>
                      <th className="p-3 border-r border-[#EAECEF]">
                        Mục tiêu & kỹ năng đánh giá
                      </th>
                      <th className="p-3 w-28 text-center">
                        Gợi ý thời gian
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECEF] text-[#374151]">
                    {sec.majorSections.map((major) =>
                      major.mondais.map((m, mIdx) => (
                        <tr
                          key={m.mondaiNumber}
                          className="hover:bg-[#FFF5F6]/40 transition-colors"
                        >
                          {mIdx === 0 && (
                            <td
                              rowSpan={major.mondais.length}
                              className="p-3 text-center align-middle bg-[#FAFAFB] border-r border-[#EAECEF]"
                            >
                              <div className="flex flex-col items-center gap-1">
                                <span className="text-xl">{major.icon}</span>
                                <span className="text-xs leading-tight font-bold text-[#111827]">
                                  {major.name}
                                </span>
                                {major.totalTimeMinutes && (
                                  <span className="text-[11px] text-[#C81E45] bg-[#FFF1F3] px-2 py-0.5 rounded-md border border-[#FBD5DC] font-bold mt-0.5">
                                    ~{major.totalTimeMinutes} phút
                                  </span>
                                )}
                              </div>
                            </td>
                          )}

                          <td className="p-3 border-r border-[#EAECEF]">
                            <div className="font-bold text-[#111827]">
                              {m.title}
                            </div>
                            <div className="text-[11px] text-[#6B7280] mt-0.5">
                              {m.subTitle}
                            </div>
                          </td>

                          <td className="p-3 border-r border-[#EAECEF] text-center font-extrabold text-[#C81E45] tabular-nums">
                            {m.questionCount}
                          </td>

                          <td className="p-3 border-r border-[#EAECEF] leading-relaxed text-[#4B5563]">
                            {m.targetDescription}
                          </td>

                          <td className="p-3 text-center text-[#4B5563] font-semibold">
                            {m.suggestedTimeMinutes
                              ? `${m.suggestedTimeMinutes} phút`
                              : major.totalTimeMinutes
                              ? `~${major.totalTimeMinutes}p`
                              : "—"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {/* Tips Footer */}
          <div className="bg-[#FFF5F6] border border-[#FBD5DC] rounded-2xl p-4 text-xs text-[#4B5563] space-y-2">
            <div className="font-bold text-[#881337]">
              Chiến thuật phân bổ thời gian thi JLPT {activeLevel}
            </div>
            <ul className="list-disc list-inside space-y-1 leading-relaxed">
              <li>
                <strong className="text-[#111827]">文字・語彙 (Kanji & Từ vựng)</strong>: Làm dứt khoát trong khoảng 15 phút, mỗi câu không nên dừng quá 30 giây.
              </li>
              <li>
                <strong className="text-[#111827]">文法 (Ngữ pháp)</strong>: Hoàn thành trong 15 phút để dành trọn thời gian cho phần Đọc hiểu.
              </li>
              <li>
                <strong className="text-[#111827]">読解 (Đọc hiểu)</strong>: Đọc lướt câu hỏi và từ khóa trước khi đọc văn bản; dành 2 phút cuối rà soát toàn bộ đáp án.
              </li>
              <li>
                <strong className="text-[#111827]">聴解 (Nghe hiểu)</strong>: Tận dụng khoảng nghỉ trước khi phát băng để gạch chân từ khóa trong 4 phương án.
              </li>
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-[#FAFAFB] border-t border-[#EAECEF] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}

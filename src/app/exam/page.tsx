"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AuthGuard from "@/components/AuthGuard";
import { getAllExams, getAllResults, deleteCustomExam, getExamProgress, clearExamProgress } from "@/lib/examStorage";
import { getExamCategory } from "@/lib/examUtils";
import { StoredExam, ExamResult, ExamProgress } from "@/types/exam";
import ExamUploadModal from "@/components/exam/ExamUploadModal";
import ExamStructureModal from "@/components/exam/ExamStructureModal";
import ExamSectionSelectionModal from "@/components/exam/ExamSectionSelectionModal";
import ExamHistoryModal from "@/components/exam/ExamHistoryModal";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { useAuth } from "@/context/AuthContext";
import BreadcrumbNav from "@/components/BreadcrumbNav";

const LEVEL_COLORS: Record<string, { badge: string; border: string }> = {
  N1: { badge: "bg-[#FFE4E8] text-[#881337] border-[#FBD5DC]", border: "hover:border-[#FBD5DC]" },
  N2: { badge: "bg-rose-100 text-rose-800 border-rose-200", border: "hover:border-rose-300" },
  N3: { badge: "bg-amber-100 text-amber-800 border-amber-200", border: "hover:border-amber-300" },
  N4: { badge: "bg-emerald-100 text-emerald-800 border-emerald-200", border: "hover:border-emerald-300" },
  N5: { badge: "bg-blue-100 text-blue-800 border-blue-200", border: "hover:border-blue-300" },
};

export default function ExamHubPage() {
  const router = useRouter();
  const { activeLanguage } = useLanguageSetting();
  const { user } = useAuth();
  const [exams, setExams] = useState<StoredExam[]>([]);
  const [results, setResults] = useState<ExamResult[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ExamProgress | null>>({});
  const [selectedLevel, setSelectedLevel] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showUploadModal, setShowUploadModal] = useState<boolean>(false);
  const [showStructureModal, setShowStructureModal] = useState<boolean>(false);
  const [selectedExamForModal, setSelectedExamForModal] = useState<StoredExam | null>(null);
  const [historyModalConfig, setHistoryModalConfig] = useState<{
    isOpen: boolean;
    exam?: StoredExam | null;
  }>({ isOpen: false, exam: null });

  const loadData = () => {
    const allExams = getAllExams();
    setExams(allExams);
    setResults(getAllResults());

    const pMap: Record<string, ExamProgress | null> = {};
    allExams.forEach((e) => {
      pMap[e.id] = getExamProgress(e.id);
    });
    setProgressMap(pMap);
  };

  useEffect(() => {
    loadData();
    window.addEventListener("exams-updated", loadData);
    window.addEventListener("exam-results-updated", loadData);
    window.addEventListener("exam-progress-updated", loadData);
    return () => {
      window.removeEventListener("exams-updated", loadData);
      window.removeEventListener("exam-results-updated", loadData);
      window.removeEventListener("exam-progress-updated", loadData);
    };
  }, []);

  const filteredExams = exams.filter((e) => {
    const matchLevel =
      selectedLevel === "all" || e.data.meta.level.toUpperCase() === selectedLevel.toUpperCase();
    const matchQuery =
      !searchQuery.trim() ||
      e.data.meta.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (e.data.meta.year && e.data.meta.year.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchLevel && matchQuery;
  });

  const realExams = filteredExams.filter((e) => getExamCategory(e) === "real");
  const mockExams = filteredExams.filter((e) => getExamCategory(e) === "mock");

  const totalAttempts = results.length;
  const passedAttempts = results.filter((r) => r.passed).length;
  const passRate = totalAttempts > 0 ? Math.round((passedAttempts / totalAttempts) * 100) : 0;

  return (
    <AuthGuard
      featureName="Luyện Thi & Thi Thử JLPT"
      description="Đăng nhập để làm các đề thi thử JLPT chuẩn cấu trúc N5 - N1, bấm giờ làm bài, chấm điểm và lưu lịch sử kết quả."
    >
      <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
        <BreadcrumbNav items={[{ label: "Luyện Thi JLPT" }]} />

        {/* Page Title Row (Curriculum Editorial Style) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight">
              Luyện thi & Thi thử JLPT (N5–N1)
            </h1>
            <p className="text-xs sm:text-[13px] text-[#6B7280] mt-0.5">
              Thi thử thời gian thực, đề chuẩn các năm, chấm điểm tự động và giải thích chi tiết.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => setHistoryModalConfig({ isOpen: true, exam: null })}
              className="px-3.5 py-1.5 rounded-full bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] font-bold text-xs border border-[#FBD5DC] transition-colors cursor-pointer"
            >
              Lịch sử ({results.length})
            </button>

            <button
              type="button"
              onClick={() => setShowStructureModal(true)}
              className="px-3.5 py-1.5 rounded-full bg-white hover:bg-gray-50 text-[#374151] font-semibold text-xs border border-[#EAECEF] transition-colors cursor-pointer"
            >
              Cấu trúc đề
            </button>

            {user?.isAdmin && (
              <button
                type="button"
                onClick={() => setShowUploadModal(true)}
                className="px-3.5 py-1.5 rounded-full bg-[#C81E45] hover:bg-[#A61738] text-white font-semibold text-xs transition-colors cursor-pointer"
              >
                + Nhập đề
              </button>
            )}
          </div>
        </div>

        {/* Blush Summary Hero with 3 White Stat Cards */}
        <div className="rounded-2xl bg-gradient-to-r from-[#FFF6F8] via-[#FFF1F4] to-[#FFE9EE] border border-[#FBD5DC] p-4 sm:p-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white/95 rounded-xl px-4 py-3.5 border border-white shadow-2xs">
              <div className="text-[11px] font-medium text-[#6B7280]">Tổng số đề thi</div>
              <div className="text-lg sm:text-xl font-bold text-[#111827] mt-0.5 tabular-nums">
                {exams.length} <span className="text-xs font-medium text-[#6B7280]">bộ đề</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setHistoryModalConfig({ isOpen: true, exam: null })}
              className="text-left bg-white/95 hover:bg-white rounded-xl px-4 py-3.5 border border-white hover:border-[#FBD5DC] shadow-2xs flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <div>
                <div className="text-[11px] font-medium text-[#6B7280]">Lượt làm bài thi</div>
                <div className="text-lg sm:text-xl font-bold text-[#C81E45] mt-0.5 tabular-nums">
                  {totalAttempts} <span className="text-xs font-medium text-[#6B7280]">lần thi</span>
                </div>
              </div>
              <span className="text-xs font-bold text-[#C81E45]">Xem →</span>
            </button>

            <div className="bg-white/95 rounded-xl px-4 py-3.5 border border-white shadow-2xs">
              <div className="text-[11px] font-medium text-[#6B7280]">Tỷ lệ đạt chuẩn</div>
              <div className="text-lg sm:text-xl font-bold text-[#111827] mt-0.5 tabular-nums">
                {passRate}%{" "}
                <span className="text-xs font-medium text-[#6B7280]">
                  ({passedAttempts}/{totalAttempts})
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Search & Level Filter Pills (Curriculum Editorial Style) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm đề thi theo tên hoặc năm..."
              className="w-full h-9 px-3.5 pr-8 bg-white border border-[#EAECEF] rounded-xl text-xs text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#4B5563] text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {["all", "N5", "N4", "N3", "N2", "N1"].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setSelectedLevel(lvl)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors shrink-0 cursor-pointer ${
                  selectedLevel === lvl
                    ? "bg-[#C81E45] text-white border-[#C81E45]"
                    : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                }`}
              >
                {lvl === "all" ? "Tất cả" : lvl}
              </button>
            ))}
          </div>
        </div>

        {/* Exam Sections Renderer */}
        {(() => {
          const renderExamCard = (exam: StoredExam) => {
            const meta = exam.data.meta;
            const isReal = getExamCategory(exam) === "real";
            const levelStyle =
              LEVEL_COLORS[meta.level] || {
                badge: "bg-[#FFE4E8] text-[#881337] border-[#FBD5DC]",
                border: "hover:border-[#FBD5DC]",
              };
            const timeMins = Math.round(meta.timeLimit / 60);

            // Find best score & all past attempts for this exam
            const pastResults = results.filter((r) => r.examId === exam.id);
            const bestResult = [...pastResults].sort((a, b) => b.scorePercentage - a.scorePercentage)[0];

            // Check draft progress
            const currentProgress = progressMap[exam.id];
            const hasDraft =
              currentProgress &&
              (Object.keys(currentProgress.answers || {}).length > 0 ||
                (currentProgress.timeRemaining > 0 && currentProgress.timeRemaining < meta.timeLimit));
            const answeredCount = hasDraft ? Object.keys(currentProgress.answers || {}).length : 0;
            const minsLeft = hasDraft ? Math.floor(currentProgress.timeRemaining / 60) : 0;
            const secsLeft = hasDraft ? currentProgress.timeRemaining % 60 : 0;

            return (
              <div
                key={exam.id}
                className={`bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-xs transition-all duration-200 hover:shadow-sm flex flex-col justify-between ${levelStyle.border}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-black border ${levelStyle.badge}`}
                      >
                        JLPT {meta.level}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                          isReal
                            ? "bg-amber-50 text-amber-900 border-amber-200"
                            : "bg-[#FFF1F3] text-[#881337] border-[#FBD5DC]"
                        }`}
                      >
                        {isReal ? "🏛️ Đề thi thật" : "📝 Đề thi thử"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {meta.year && (
                        <span className="text-[11px] font-bold text-gray-500 bg-gray-100 px-2.5 py-0.5 rounded-md">
                          📅 {meta.year}
                        </span>
                      )}
                      {!exam.isBuiltin && (
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Bạn có chắc muốn xóa đề thi "${meta.title}" không?`)) {
                              deleteCustomExam(exam.id);
                            }
                          }}
                          className="text-gray-400 hover:text-rose-600 transition-colors p-1 text-xs cursor-pointer"
                          title="Xóa đề tùy chỉnh"
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </div>

                  <h3 className="text-base font-extrabold text-gray-900 leading-snug mb-2">
                    {meta.title}
                  </h3>

                  <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed mb-4">
                    {meta.description || `Đề thi ${isReal ? "chính thức" : "thi thử"} ${meta.level} với đầy đủ các phần thi và giải thích đáp án.`}
                  </p>

                  <div className="flex items-center gap-4 text-xs font-semibold text-gray-600 py-3 border-y border-gray-100 mb-4 flex-wrap">
                    <span className="flex items-center gap-1.5">
                      <span>❓</span> {meta.totalQuestions} câu hỏi
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span>⏱️</span> {timeMins} phút
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span>🎯</span> Điểm đỗ: {meta.passMark || 90}đ
                    </span>
                  </div>
                </div>

                <div>
                  {/* Draft in-progress badge */}
                  {hasDraft && (
                    <div className="mb-3 px-3.5 py-2.5 bg-amber-50 border border-amber-200/90 rounded-2xl flex items-center justify-between text-xs gap-2">
                      <span className="text-amber-900 font-extrabold flex items-center gap-1.5 shrink-0">
                        <span className="text-sm">⏳</span> Đang làm dở:
                      </span>
                      <div className="flex items-center gap-2 overflow-hidden">
                        <span className="text-amber-800 font-bold truncate">
                          {answeredCount}/{meta.totalQuestions} câu • Còn {minsLeft}:{secsLeft < 10 ? `0${secsLeft}` : secsLeft}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm(`Bạn có chắc muốn xóa bản làm dở của bài thi "${meta.title}" không?`)) {
                              clearExamProgress(exam.id);
                            }
                          }}
                          className="px-2 py-0.5 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-lg text-[11px] font-bold transition-all cursor-pointer shrink-0"
                          title="Xóa bản lưu tạm này"
                        >
                          🗑️ Xóa nháp
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Past score badge & attempt history link */}
                  {bestResult && !hasDraft && (
                    <div className="mb-3 px-3 py-2 bg-emerald-50/80 border border-emerald-200/80 rounded-2xl flex items-center justify-between text-xs">
                      <div>
                        <span className="text-emerald-900 font-bold flex items-center gap-1 text-[11px]">
                          <span>🎖️</span> Cao nhất: {bestResult.correctCount}/{bestResult.totalQuestions} ({bestResult.scorePercentage}%) — {bestResult.passed ? "Đạt" : "Chưa đạt"}
                        </span>
                        <span className="text-emerald-700 text-[10px] font-semibold">
                          Đã thi {pastResults.length} lần
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setHistoryModalConfig({ isOpen: true, exam })}
                        className="px-2.5 py-1 bg-white hover:bg-emerald-100 text-emerald-800 rounded-xl text-[11px] font-extrabold border border-emerald-200 shadow-3xs transition-all cursor-pointer shrink-0"
                        title="Xem tất cả các lần thi của đề này"
                      >
                        📜 Lịch sử ({pastResults.length})
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-center gap-2">
                    {hasDraft ? (
                      <>
                        <button
                          type="button"
                          onClick={() => router.push(`/exam/${exam.id}`)}
                          className="w-full sm:flex-1 py-3 px-4 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-black text-xs shadow-md shadow-amber-200 transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-98"
                        >
                          <span>▶️</span>
                          <span>Tiếp Tục Làm Bài</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              confirm(
                                `Bạn có chắc muốn xóa bản lưu tạm và bắt đầu lại bài thi "${meta.title}" từ đầu?`
                              )
                            ) {
                              clearExamProgress(exam.id);
                              setSelectedExamForModal(exam);
                            }
                          }}
                          className="w-full sm:w-auto py-3 px-3.5 rounded-2xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs transition-colors flex items-center justify-center gap-1 cursor-pointer shrink-0"
                          title="Làm lại đề thi từ đầu"
                        >
                          <span>🔄</span>
                          <span className="sm:hidden">Làm mới</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          clearExamProgress(exam.id);
                          setSelectedExamForModal(exam);
                        }}
                        className={`flex-1 w-full py-3 px-4 rounded-2xl text-white font-extrabold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98 ${
                          isReal
                            ? "bg-amber-600 hover:bg-amber-700 shadow-amber-200"
                            : "bg-[#C81E45] hover:bg-[#A61738] shadow-[#FBD5DC]/50"
                        }`}
                      >
                        <span>✍️</span>
                        <span>{pastResults.length > 0 ? "Thi Lại Bài Này →" : "Vào Làm Bài Thi →"}</span>
                      </button>
                    )}

                    {pastResults.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setHistoryModalConfig({ isOpen: true, exam })}
                        className="py-3 px-3.5 rounded-2xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs transition-colors shrink-0 flex items-center justify-center cursor-pointer"
                        title="Xem lịch sử tất cả các lượt thi"
                      >
                        📜 <span className="hidden sm:inline ml-1">Lịch sử ({pastResults.length})</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          };

          if (filteredExams.length === 0) {
            return (
              <div className="text-center py-16 bg-white rounded-3xl border border-gray-100">
                <div className="text-4xl mb-2">🔍</div>
                <p className="text-sm font-bold text-gray-700">Không tìm thấy đề thi nào phù hợp</p>
                <p className="text-xs text-gray-400 mt-1">Hãy thử chọn cấp độ khác hoặc tìm từ khóa khác.</p>
              </div>
            );
          }

          return (
            <div className="space-y-8">
              {/* Section 1: Đề thi thật JLPT */}
              {realExams.length > 0 && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-amber-500/10 via-amber-50/50 to-transparent p-3.5 sm:p-4 rounded-2xl border border-amber-200/80">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center text-lg shadow-xs font-black shrink-0">
                        🏛️
                      </div>
                      <div>
                        <h2 className="text-base sm:text-lg font-black text-gray-900 flex items-center gap-2">
                          Mục Đề Thi Thật JLPT (Official Real Exams)
                          <span className="px-2.5 py-0.5 bg-amber-100 text-amber-900 text-xs font-extrabold rounded-full border border-amber-200">
                            {realExams.length} bộ đề
                          </span>
                        </h2>
                        <p className="text-xs text-gray-600">
                          Bộ đề thi JLPT chính thức qua các đợt thi thật (Tháng 07 & Tháng 12) chuẩn cấu trúc
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
                    {realExams.map(renderExamCard)}
                  </div>
                </div>
              )}

              {/* Section 2: Mock Test (Thi thử) */}
              {mockExams.length > 0 && (
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#C81E45]/10 via-[#FFF1F4] to-transparent p-3.5 sm:p-4 rounded-2xl border border-[#FBD5DC]">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-[#C81E45] text-white flex items-center justify-center text-lg shadow-xs font-black shrink-0">
                        📝
                      </div>
                      <div>
                        <h2 className="text-base sm:text-lg font-black text-gray-900 flex items-center gap-2">
                          Mục Mock Test (Đề Thi Thử)
                          <span className="px-2.5 py-0.5 bg-[#FFE4E8] text-[#881337] text-xs font-extrabold rounded-full border border-[#FBD5DC]">
                            {mockExams.length} bộ đề
                          </span>
                        </h2>
                        <p className="text-xs text-gray-600">
                          Bộ đề thi thử thiết kế theo ma trận kiến thức JLPT giúp rèn luyện phản xạ và canh thời gian làm bài
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
                    {mockExams.map(renderExamCard)}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Modal upload */}
        <ExamUploadModal
          isOpen={showUploadModal}
          onClose={() => setShowUploadModal(false)}
          onSuccess={(examId) => {
            loadData();
            router.push(`/exam/${examId}`);
          }}
        />

        {/* Modal Structure Blueprint */}
        <ExamStructureModal
          isOpen={showStructureModal}
          onClose={() => setShowStructureModal(false)}
          initialLevel={selectedLevel === "all" ? "N2" : selectedLevel}
        />

        {/* Modal Section Selection */}
        <ExamSectionSelectionModal
          isOpen={!!selectedExamForModal}
          onClose={() => setSelectedExamForModal(null)}
          exam={selectedExamForModal}
          initialSelectedIds={
            selectedExamForModal && progressMap[selectedExamForModal.id]?.selectedSectionIds
              ? progressMap[selectedExamForModal.id]!.selectedSectionIds
              : undefined
          }
          hasDraft={selectedExamForModal ? !!progressMap[selectedExamForModal.id] : false}
          onConfirm={(selectedSectionIds) => {
            if (!selectedExamForModal) return;
            const examId = selectedExamForModal.id;
            setSelectedExamForModal(null);
            router.push(`/exam/${examId}?sections=${selectedSectionIds.join(",")}`);
          }}
        />

        {/* Modal History */}
        <ExamHistoryModal
          isOpen={historyModalConfig.isOpen}
          onClose={() => setHistoryModalConfig({ isOpen: false, exam: null })}
          exam={historyModalConfig.exam}
          results={results}
          onRetakeExam={(examId) => {
            clearExamProgress(examId);
            const targetExam = exams.find((e) => e.id === examId);
            if (targetExam) {
              setSelectedExamForModal(targetExam);
            }
          }}
        />
      </div>
    </AuthGuard>
  );
}

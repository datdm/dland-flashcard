"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AuthGuard from "@/components/AuthGuard";
import {
  getAllExams,
  getAllResults,
  deleteCustomExam,
  getExamProgress,
  clearExamProgress,
} from "@/lib/examStorage";
import { getExamCategory, calculateExamTimeLimitSeconds } from "@/lib/examUtils";
import { StoredExam, ExamResult, ExamProgress } from "@/types/exam";
import ExamUploadModal from "@/components/exam/ExamUploadModal";
import ExamStructureModal from "@/components/exam/ExamStructureModal";
import ExamSectionSelectionModal from "@/components/exam/ExamSectionSelectionModal";
import ExamHistoryModal from "@/components/exam/ExamHistoryModal";
import { useAuth } from "@/context/AuthContext";

const JLPT_LEVEL_META: Array<{ code: string; label: string; desc: string }> = [
  { code: "N5", label: "Sơ cấp", desc: "Nền tảng cơ bản" },
  { code: "N4", label: "Sơ trung cấp", desc: "Giao tiếp hàng ngày" },
  { code: "N3", label: "Trung cấp", desc: "Đọc hiểu thực chiến" },
  { code: "N2", label: "Trung cao cấp", desc: "Học thuật & công việc" },
  { code: "N1", label: "Cao cấp", desc: "Chuyên sâu bản xứ" },
];

type CategoryFilter = "all" | "real" | "mock";
type StatusFilter = "all" | "draft" | "completed" | "untaken";

const VALID_EXAM_LEVELS = new Set(["N5", "N4", "N3", "N2", "N1"]);

function ExamHubContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlLevelRaw = (searchParams.get("level") || "").toUpperCase();
  const urlLevel = VALID_EXAM_LEVELS.has(urlLevelRaw) ? urlLevelRaw : "all";

  const { user } = useAuth();
  const [exams, setExams] = useState<StoredExam[]>([]);
  const [results, setResults] = useState<ExamResult[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, ExamProgress | null>>({});

  const [selectedLevel, setSelectedLevel] = useState<string>(urlLevel);

  useEffect(() => {
    setSelectedLevel(urlLevel);
  }, [urlLevel]);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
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

  // Helper: check if an exam has active draft progress
  const isExamDraft = (exam: StoredExam) => {
    const p = progressMap[exam.id];
    if (!p) return false;
    const allocatedLimit = calculateExamTimeLimitSeconds(exam.data, p.selectedSectionIds);
    return (
      Object.keys(p.answers || {}).length > 0 ||
      (p.timeRemaining > 0 && p.timeRemaining < allocatedLimit)
    );
  };

  // Precompute results grouped by examId
  const resultsByExamId = useMemo(() => {
    const map = new Map<string, ExamResult[]>();
    results.forEach((r) => {
      const list = map.get(r.examId) || [];
      list.push(r);
      map.set(r.examId, list);
    });
    return map;
  }, [results]);

  // All draft exams (for quick resume banner)
  const draftExams = useMemo(() => {
    return exams
      .filter((e) => isExamDraft(e))
      .sort((a, b) => (progressMap[b.id]?.startedAt || 0) - (progressMap[a.id]?.startedAt || 0));
  }, [exams, progressMap]);

  // Stats per JLPT level
  const levelStats = useMemo(() => {
    return JLPT_LEVEL_META.map((lvl) => {
      const levelExams = exams.filter(
        (e) => e.data.meta.level.toUpperCase() === lvl.code
      );
      const completedCount = levelExams.filter(
        (e) => (resultsByExamId.get(e.id)?.length || 0) > 0
      ).length;
      const pct =
        levelExams.length > 0 ? Math.round((completedCount / levelExams.length) * 100) : 0;
      return {
        ...lvl,
        total: levelExams.length,
        completed: completedCount,
        pct,
      };
    });
  }, [exams, resultsByExamId]);

  // Filtered exams
  const filteredExams = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return exams.filter((e) => {
      const matchLevel =
        selectedLevel === "all" ||
        e.data.meta.level.toUpperCase() === selectedLevel.toUpperCase();
      if (!matchLevel) return false;

      if (categoryFilter !== "all" && getExamCategory(e) !== categoryFilter) {
        return false;
      }

      const hasDraft = isExamDraft(e);
      const hasResults = (resultsByExamId.get(e.id)?.length || 0) > 0;
      if (statusFilter === "draft" && !hasDraft) return false;
      if (statusFilter === "completed" && !hasResults) return false;
      if (statusFilter === "untaken" && (hasDraft || hasResults)) return false;

      if (q) {
        const matchTitle = e.data.meta.title.toLowerCase().includes(q);
        const matchYear = (e.data.meta.year || "").toLowerCase().includes(q);
        const matchLvl = e.data.meta.level.toLowerCase().includes(q);
        if (!matchTitle && !matchYear && !matchLvl) return false;
      }

      return true;
    });
  }, [exams, selectedLevel, categoryFilter, statusFilter, searchQuery, progressMap, resultsByExamId]);

  const realExams = useMemo(
    () => filteredExams.filter((e) => getExamCategory(e) === "real"),
    [filteredExams]
  );
  const mockExams = useMemo(
    () => filteredExams.filter((e) => getExamCategory(e) === "mock"),
    [filteredExams]
  );

  // Scoped metrics for selected level (or all)
  const scopedExams = useMemo(
    () =>
      selectedLevel === "all"
        ? exams
        : exams.filter((e) => e.data.meta.level.toUpperCase() === selectedLevel),
    [exams, selectedLevel]
  );
  const scopedResults = useMemo(
    () =>
      selectedLevel === "all"
        ? results
        : results.filter((r) => (r.level || "").toUpperCase() === selectedLevel),
    [results, selectedLevel]
  );

  const totalAttempts = scopedResults.length;
  const passedAttempts = scopedResults.filter((r) => r.passed).length;
  const passRate = totalAttempts > 0 ? Math.round((passedAttempts / totalAttempts) * 100) : 0;
  const uniqueCompletedExams = useMemo(() => {
    const ids = new Set(scopedResults.map((r) => r.examId));
    return scopedExams.filter((e) => ids.has(e.id)).length;
  }, [scopedExams, scopedResults]);
  const overallProgressPct =
    scopedExams.length > 0 ? Math.round((uniqueCompletedExams / scopedExams.length) * 100) : 0;

  const activeLevelInfo = JLPT_LEVEL_META.find((l) => l.code === selectedLevel);
  const latestDraft = draftExams[0] || null;

  const renderExamCard = (exam: StoredExam) => {
    const meta = exam.data.meta;
    const isReal = getExamCategory(exam) === "real";
    const timeMins = Math.round(calculateExamTimeLimitSeconds(exam.data) / 60);

    const pastResults = resultsByExamId.get(exam.id) || [];
    const bestResult =
      pastResults.length > 0
        ? [...pastResults].sort((a, b) => b.scorePercentage - a.scorePercentage)[0]
        : null;

    const currentProgress = progressMap[exam.id];
    const hasDraft = isExamDraft(exam) && currentProgress;
    const answeredCount = hasDraft ? Object.keys(currentProgress.answers || {}).length : 0;
    const draftPct =
      hasDraft && meta.totalQuestions > 0
        ? Math.min(100, Math.round((answeredCount / meta.totalQuestions) * 100))
        : 0;
    const minsLeft = hasDraft ? Math.floor(currentProgress.timeRemaining / 60) : 0;
    const secsLeft = hasDraft ? currentProgress.timeRemaining % 60 : 0;

    return (
      <div
        key={exam.id}
        className="group bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF] hover:border-[#FBD5DC] transition-all flex flex-col justify-between gap-4"
      >
        <div>
          {/* Top badges row */}
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC]">
                JLPT {meta.level}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                  isReal
                    ? "bg-amber-50 text-amber-800 border-amber-200/80"
                    : "bg-[#FAFAFB] text-[#4B5563] border-[#EAECEF]"
                }`}
              >
                {isReal
                  ? "Đề thi thật"
                  : meta.sourceType === "curriculum_final"
                  ? "Đề cuối khóa"
                  : "Đề thi thử"}
              </span>
              {meta.year && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-[#FAFAFB] text-[#6B7280] border border-[#EAECEF]">
                  {meta.year}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {hasDraft ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                  Đang làm
                </span>
              ) : bestResult ? (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                    bestResult.passed
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-rose-50 text-rose-700 border-rose-200"
                  }`}
                >
                  {bestResult.passed ? "Đạt" : "Chưa đạt"} · {bestResult.scorePercentage}%
                </span>
              ) : null}

              {!exam.isBuiltin && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Bạn có chắc muốn xóa đề thi "${meta.title}" không?`)) {
                      deleteCustomExam(exam.id);
                    }
                  }}
                  className="p-1 rounded-lg text-[#9CA3AF] hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                  title="Xóa đề tùy chỉnh"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          {/* Title & Description */}
          <h3 className="text-[15px] font-bold text-[#111827] group-hover:text-[#C81E45] transition-colors leading-snug">
            {meta.title}
          </h3>
          <p className="text-xs text-[#6B7280] line-clamp-2 leading-relaxed mt-1">
            {meta.description ||
              `Đề thi ${isReal ? "chính thức" : "thi thử"} JLPT ${meta.level} đầy đủ các phần thi chuẩn cấu trúc và giải thích đáp án.`}
          </p>

          {/* Compact Metadata Chips */}
          <div className="flex items-center flex-wrap gap-1.5 mt-3.5">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAFAFB] border border-[#EAECEF] text-xs font-medium text-[#4B5563]">
              <strong className="text-[#111827]">{meta.totalQuestions}</strong> câu hỏi
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAFAFB] border border-[#EAECEF] text-xs font-medium text-[#4B5563]">
              <strong className="text-[#111827]">{timeMins}</strong> phút
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAFAFB] border border-[#EAECEF] text-xs font-medium text-[#4B5563]">
              Đỗ ≥ <strong className="text-[#111827]">{meta.passMark || 90}đ</strong>
            </span>
          </div>
        </div>

        {/* Bottom Progress & Actions */}
        <div className="space-y-3 pt-3 border-t border-[#F3F4F6]">
          {hasDraft ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-amber-800">
                  Đã làm {answeredCount}/{meta.totalQuestions} câu ({draftPct}%)
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono font-bold text-amber-700">
                    Còn {minsLeft}:{secsLeft < 10 ? `0${secsLeft}` : secsLeft}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        confirm(
                          `Bạn có chắc muốn xóa bản làm dở của bài thi "${meta.title}" không?`
                        )
                      ) {
                        clearExamProgress(exam.id);
                      }
                    }}
                    className="text-[11px] font-semibold text-[#9CA3AF] hover:text-rose-600 transition-colors cursor-pointer"
                    title="Xóa bản làm dở"
                  >
                    Xóa nháp
                  </button>
                </div>
              </div>
              <div className="w-full h-1.5 bg-amber-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full transition-all"
                  style={{ width: `${Math.max(4, draftPct)}%` }}
                />
              </div>
            </div>
          ) : bestResult ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#6B7280] font-medium">
                  Điểm cao nhất ({pastResults.length} lần thi)
                </span>
                <span className="font-bold text-[#111827] tabular-nums">
                  {bestResult.correctCount}/{bestResult.totalQuestions} câu ({bestResult.scorePercentage}%)
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#F3F4F6] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    bestResult.passed ? "bg-emerald-500" : "bg-[#C81E45]"
                  }`}
                  style={{ width: `${bestResult.scorePercentage}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
              <span>Trạng thái</span>
              <span className="font-medium text-[#6B7280]">Chưa làm bài</span>
            </div>
          )}

          {/* Action Row */}
          <div className="flex items-center gap-2">
            {hasDraft ? (
              <>
                <button
                  type="button"
                  onClick={() => router.push(`/exam/${exam.id}`)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  Tiếp tục làm bài →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      confirm(
                        `Xóa bản lưu tạm và bắt đầu lại bài thi "${meta.title}" từ đầu?`
                      )
                    ) {
                      clearExamProgress(exam.id);
                      setSelectedExamForModal(exam);
                    }
                  }}
                  className="py-2.5 px-3 rounded-xl bg-[#FAFAFB] hover:bg-[#F3F4F6] text-[#4B5563] border border-[#EAECEF] font-semibold text-xs transition-colors cursor-pointer shrink-0"
                  title="Làm lại từ đầu"
                >
                  Làm lại
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  clearExamProgress(exam.id);
                  setSelectedExamForModal(exam);
                }}
                className={`flex-1 py-2.5 px-4 rounded-xl font-bold text-xs transition-colors cursor-pointer ${
                  pastResults.length > 0
                    ? "bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC]"
                    : "bg-[#C81E45] hover:bg-[#A61738] text-white"
                }`}
              >
                {pastResults.length > 0 ? "Thi lại đề này" : "Vào làm bài thi →"}
              </button>
            )}

            {pastResults.length > 0 && (
              <button
                type="button"
                onClick={() => setHistoryModalConfig({ isOpen: true, exam })}
                className="py-2.5 px-3 rounded-xl bg-white hover:bg-[#FAFAFB] text-[#4B5563] hover:text-[#111827] border border-[#EAECEF] font-semibold text-xs transition-colors cursor-pointer shrink-0"
                title="Xem lịch sử các lượt thi đề này"
              >
                Lịch sử ({pastResults.length})
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <AuthGuard
      featureName="Luyện Thi & Thi Thử JLPT"
      description="Đăng nhập để làm các đề thi thử JLPT chuẩn cấu trúc N5 - N1, bấm giờ làm bài, chấm điểm và lưu lịch sử kết quả."
    >
      <div className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6 pb-20 space-y-5">
        {/* Top Page Title Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#111827] tracking-tight">
              Luyện thi & Thi thử JLPT (N5–N1)
            </h1>
            <p className="text-xs sm:text-sm text-[#6B7280] mt-0.5">
              Bộ đề thi thật và đề thi thử chuẩn cấu trúc JLPT, bấm giờ tự động, chấm điểm và giải thích chi tiết.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => setShowStructureModal(true)}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAFAFB] text-[#374151] font-semibold text-xs border border-[#EAECEF] transition-colors cursor-pointer"
            >
              Cấu trúc đề JLPT
            </button>
            <button
              type="button"
              onClick={() => setHistoryModalConfig({ isOpen: true, exam: null })}
              className="px-3.5 py-2 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] font-bold text-xs border border-[#FBD5DC] transition-colors cursor-pointer"
            >
              Lịch sử thi ({results.length})
            </button>
            {user?.isAdmin && (
              <button
                type="button"
                onClick={() => setShowUploadModal(true)}
                className="px-3.5 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs transition-colors cursor-pointer"
              >
                + Nhập đề JSON
              </button>
            )}
          </div>
        </div>

        {/* Level Tabs (Tất cả / JLPT N5–N1) matching Curriculum page */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => {
              setSelectedLevel("all");
              router.replace("/exam", { scroll: false });
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap border inline-flex items-center gap-2 shrink-0 cursor-pointer ${
              selectedLevel === "all"
                ? "bg-[#C81E45] text-white border-[#C81E45] shadow-2xs"
                : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
            }`}
          >
            <span>Tất cả</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                selectedLevel === "all"
                  ? "bg-white/20 text-white"
                  : "bg-[#F3F4F6] text-[#6B7280]"
              }`}
            >
              {exams.length} đề
            </span>
          </button>

          {levelStats.map((lvl) => {
            const isActive = selectedLevel === lvl.code;
            return (
              <button
                key={lvl.code}
                type="button"
                onClick={() => {
                  setSelectedLevel(lvl.code);
                  router.replace(`/exam?level=${encodeURIComponent(lvl.code)}`, { scroll: false });
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap border inline-flex items-center gap-2 shrink-0 cursor-pointer ${
                  isActive
                    ? "bg-[#C81E45] text-white border-[#C81E45] shadow-2xs"
                    : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                }`}
              >
                <span>JLPT {lvl.code}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-[#F3F4F6] text-[#6B7280]"
                  }`}
                >
                  {lvl.total} đề
                </span>
              </button>
            );
          })}
        </div>

        {/* Blush Editorial Hero Banner + 2x2 Stat Cards */}
        <div className="rounded-2xl bg-[#FFF5F6] border border-[#FBD5DC] p-5 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            {/* Left Info + Quick Action */}
            <div className="lg:col-span-6 space-y-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-md bg-white border border-[#FBD5DC] text-[#C81E45] text-[11px] font-extrabold uppercase tracking-wide">
                  {activeLevelInfo ? `JLPT ${activeLevelInfo.code}` : "Toàn bộ N5–N1"}
                </span>
                {selectedLevel !== "all" && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLevel("all");
                      router.push("/exam");
                    }}
                    className="text-xs font-semibold text-[#6B7280] hover:text-[#C81E45] underline cursor-pointer"
                  >
                    Xem tất cả cấp độ
                  </button>
                )}
              </div>

              <div>
                <h2 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight">
                  {activeLevelInfo
                    ? `JLPT ${activeLevelInfo.code} — ${activeLevelInfo.label}`
                    : "Thư viện đề thi JLPT tổng hợp"}
                </h2>
                <p className="text-xs sm:text-sm text-[#4B5563] mt-1 leading-relaxed">
                  Luyện chọn từng phần thi (Từ vựng, Ngữ pháp, Đọc hiểu, Nghe hiểu) hoặc làm trọn bộ đề bấm giờ theo đúng chuẩn kỳ thi JLPT.
                </p>
              </div>

              <div className="flex items-center flex-wrap gap-3 pt-1">
                {latestDraft ? (
                  <button
                    type="button"
                    onClick={() => router.push(`/exam/${latestDraft.id}`)}
                    className="px-4 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs transition-colors cursor-pointer"
                  >
                    Tiếp tục: {latestDraft.data.meta.title} →
                  </button>
                ) : scopedExams.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      clearExamProgress(scopedExams[0].id);
                      setSelectedExamForModal(scopedExams[0]);
                    }}
                    className="px-4 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs transition-colors cursor-pointer"
                  >
                    Bắt đầu thi thử ngay →
                  </button>
                ) : null}

                <div className="flex items-center gap-2.5 text-xs">
                  <span className="text-[#6B7280] font-medium">Độ phủ đề thi</span>
                  <div className="w-24 h-1.5 bg-white rounded-full overflow-hidden border border-[#FBD5DC]">
                    <div
                      className="h-full bg-[#C81E45] rounded-full transition-all"
                      style={{ width: `${overallProgressPct}%` }}
                    />
                  </div>
                  <span className="font-bold text-[#C81E45] tabular-nums">
                    {overallProgressPct}%
                  </span>
                </div>
              </div>
            </div>

            {/* Right 2x2 White Metric Cards */}
            <div className="lg:col-span-6 grid grid-cols-2 gap-3">
              <div className="bg-white rounded-xl px-4 py-3.5 border border-[#FBD5DC]/60">
                <div className="text-lg sm:text-xl font-extrabold text-[#111827] tabular-nums">
                  {uniqueCompletedExams} / {scopedExams.length} đề
                </div>
                <div className="text-xs text-[#6B7280] mt-0.5">Tiến độ hoàn thành</div>
              </div>

              <button
                type="button"
                onClick={() => setHistoryModalConfig({ isOpen: true, exam: null })}
                className="text-left bg-white hover:bg-[#FFFDFD] rounded-xl px-4 py-3.5 border border-[#FBD5DC]/60 hover:border-[#C81E45]/40 transition-colors cursor-pointer"
              >
                <div className="text-lg sm:text-xl font-extrabold text-[#C81E45] tabular-nums">
                  {totalAttempts} lượt
                </div>
                <div className="text-xs text-[#6B7280] mt-0.5 flex items-center justify-between">
                  <span>Tổng lượt làm bài</span>
                  <span className="text-[#C81E45] font-bold">Xem →</span>
                </div>
              </button>

              <div className="bg-white rounded-xl px-4 py-3.5 border border-[#FBD5DC]/60">
                <div className="text-lg sm:text-xl font-extrabold text-emerald-700 tabular-nums">
                  {passRate}%
                </div>
                <div className="text-xs text-[#6B7280] mt-0.5">
                  Tỷ lệ đạt ({passedAttempts}/{totalAttempts})
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === "draft" ? "all" : "draft"))
                }
                className="text-left bg-white hover:bg-[#FFFDFD] rounded-xl px-4 py-3.5 border border-[#FBD5DC]/60 hover:border-amber-300 transition-colors cursor-pointer"
              >
                <div className="text-lg sm:text-xl font-extrabold text-amber-600 tabular-nums">
                  {draftExams.length} bài
                </div>
                <div className="text-xs text-[#6B7280] mt-0.5">Đang làm dang dở</div>
              </button>
            </div>
          </div>
        </div>

        {/* Search + Category + Status Filter Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative w-full lg:w-80">
            <svg
              className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 1010.5 18a7.5 7.5 0 006.15-3.35z" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm đề thi theo tên, năm hoặc cấp độ..."
              className="w-full h-10 pl-9 pr-8 bg-white border border-[#EAECEF] rounded-xl text-xs sm:text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#374151] text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center flex-wrap gap-2">
            {/* Category Filter Pills */}
            <div className="inline-flex items-center p-1 bg-white border border-[#EAECEF] rounded-xl gap-0.5">
              {(
                [
                  { id: "all", label: "Tất cả loại" },
                  { id: "real", label: "Đề thi thật" },
                  { id: "mock", label: "Đề thi thử" },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    categoryFilter === cat.id
                      ? "bg-[#C81E45] text-white"
                      : "text-[#4B5563] hover:text-[#111827] hover:bg-[#FAFAFB]"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Status Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: "all", label: "Mọi trạng thái" },
                  { id: "draft", label: "Đang làm" },
                  { id: "completed", label: "Đã thi" },
                  { id: "untaken", label: "Chưa thi" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setStatusFilter(st.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors shrink-0 cursor-pointer ${
                    statusFilter === st.id
                      ? "bg-[#111827] text-white border-[#111827]"
                      : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Exam Groups */}
        {filteredExams.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-[#EAECEF]">
            <p className="text-sm font-bold text-[#111827]">
              Không tìm thấy đề thi nào phù hợp
            </p>
            <p className="text-xs text-[#6B7280] mt-1">
              Thử đổi cấp độ JLPT, bỏ bộ lọc trạng thái hoặc nhập từ khóa khác.
            </p>
            {(selectedLevel !== "all" ||
              categoryFilter !== "all" ||
              statusFilter !== "all" ||
              searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedLevel("all");
                  setCategoryFilter("all");
                  setStatusFilter("all");
                  setSearchQuery("");
                }}
                className="mt-4 px-4 py-2 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] font-bold text-xs border border-[#FBD5DC] transition-colors cursor-pointer"
              >
                Đặt lại bộ lọc
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-7">
            {/* Section 1: Official Real Exams */}
            {realExams.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-extrabold uppercase tracking-wide shrink-0">
                      Đề thi thật
                    </span>
                    <h2 className="text-base font-bold text-[#111827] truncate">
                      Đề thi JLPT chính thức qua các năm
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-[#6B7280] shrink-0">
                    {realExams.length} bộ đề
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {realExams.map(renderExamCard)}
                </div>
              </section>
            )}

            {/* Section 2: Mock Tests */}
            {mockExams.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-2.5 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[11px] font-extrabold uppercase tracking-wide shrink-0">
                      Mock Test
                    </span>
                    <h2 className="text-base font-bold text-[#111827] truncate">
                      Bộ đề thi thử chuẩn cấu trúc JLPT
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-[#6B7280] shrink-0">
                    {mockExams.length} bộ đề
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {mockExams.map(renderExamCard)}
                </div>
              </section>
            )}
          </div>
        )}

        {/* Modals */}
        <ExamUploadModal
          isOpen={showUploadModal}
          onClose={() => setShowUploadModal(false)}
          onSuccess={(examId) => {
            loadData();
            router.push(`/exam/${examId}`);
          }}
        />

        <ExamStructureModal
          isOpen={showStructureModal}
          onClose={() => setShowStructureModal(false)}
          initialLevel={selectedLevel === "all" ? "N2" : selectedLevel}
        />

        <ExamSectionSelectionModal
          isOpen={!!selectedExamForModal}
          onClose={() => setSelectedExamForModal(null)}
          exam={selectedExamForModal}
          initialSelectedIds={
            selectedExamForModal && progressMap[selectedExamForModal.id]?.selectedSectionIds
              ? progressMap[selectedExamForModal.id]!.selectedSectionIds
              : undefined
          }
          hasDraft={selectedExamForModal ? isExamDraft(selectedExamForModal) : false}
          onConfirm={(selectedSectionIds) => {
            if (!selectedExamForModal) return;
            const examId = selectedExamForModal.id;
            setSelectedExamForModal(null);
            router.push(`/exam/${examId}?sections=${selectedSectionIds.join(",")}`);
          }}
        />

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

export default function ExamHubPage() {
  return (
    <Suspense
      fallback={
        <div className="w-full px-4 sm:px-6 lg:px-8 py-12 text-center text-sm text-[#6B7280]">
          Đang tải thư viện đề thi JLPT...
        </div>
      }
    >
      <ExamHubContent />
    </Suspense>
  );
}

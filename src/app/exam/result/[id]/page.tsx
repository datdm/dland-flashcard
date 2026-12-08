"use client";

import React, { useEffect, useState, use, useMemo } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import AuthGuard from "@/components/AuthGuard";
import { getResultById, getExamById, getAllResults, clearExamProgress } from "@/lib/examStorage";
import { ExamResult, StoredExam, ExamMajorSection } from "@/types/exam";
import ExamQuestionCard from "@/components/exam/ExamQuestionCard";
import ExamPassageCard from "@/components/exam/ExamPassageCard";
import ExamSectionNav from "@/components/exam/ExamSectionNav";
import MaziiQuickLookupModal from "@/components/MaziiQuickLookupModal";
import SelectionLookupTooltip from "@/components/SelectionLookupTooltip";
import AddToNotebookModal from "@/components/AddToNotebookModal";
import ExamHistoryModal from "@/components/exam/ExamHistoryModal";
import { getStructuredMajorSections } from "@/lib/examUtils";

interface Props {
  params: Promise<{ id: string }>;
}

type ReviewStatusFilter = "all" | "wrong" | "correct";

export default function ExamResultPage({ params }: Props) {
  const routeParams = useParams<{ id: string }>();
  let id = routeParams?.id;
  if (!id) {
    try {
      id = use(params)?.id;
    } catch {
      id = "";
    }
  }
  const router = useRouter();

  const [result, setResult] = useState<ExamResult | null>(null);
  const [exam, setExam] = useState<StoredExam | null>(null);
  const [allResults, setAllResults] = useState<ExamResult[]>([]);
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [showFullReview, setShowFullReview] = useState<boolean>(true);
  const [selectedReviewTab, setSelectedReviewTab] = useState<string>("all");
  const [reviewStatusFilter, setReviewStatusFilter] = useState<ReviewStatusFilter>("all");
  const [selectedWordForNotebook, setSelectedWordForNotebook] = useState<any | null>(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  const [maziiState, setMaziiState] = useState<{
    isOpen: boolean;
    queryWord: string;
  }>({
    isOpen: false,
    queryWord: "",
  });

  const loadData = () => {
    const loadedResult = getResultById(id);
    if (!loadedResult) {
      router.push("/exam");
      return;
    }
    setResult(loadedResult);

    const loadedExam = getExamById(loadedResult.examId);
    if (loadedExam) {
      setExam(loadedExam);
    }
    setAllResults(getAllResults());
  };

  useEffect(() => {
    loadData();
    window.addEventListener("exam-results-updated", loadData);
    return () => {
      window.removeEventListener("exam-results-updated", loadData);
    };
  }, [id, router]);

  const allMajorSections = useMemo<ExamMajorSection[]>(() => {
    if (!exam) return [];
    return getStructuredMajorSections(exam.data);
  }, [exam]);

  const availableMajorSections = useMemo<ExamMajorSection[]>(() => {
    if (result?.selectedSectionIds && result.selectedSectionIds.length > 0) {
      return allMajorSections.filter((sec) => result.selectedSectionIds!.includes(sec.id));
    }
    return allMajorSections;
  }, [allMajorSections, result]);

  const questionDisplayIndexMap = useMemo(() => {
    const map = new Map<number, number>();
    let counter = 1;
    allMajorSections.forEach((major) => {
      major.mondais.forEach((m) => {
        (m.questionIds || []).forEach((qid) => {
          if (!map.has(qid)) {
            map.set(qid, counter++);
          }
        });
        (m.passageIds || []).forEach((pid) => {
          const pg = (exam?.data.passages || []).find((p) => p.id === pid);
          (pg?.questions || []).forEach((q) => {
            if (!map.has(q.id)) {
              map.set(q.id, counter++);
            }
          });
        });
      });
    });
    return map;
  }, [allMajorSections, exam]);

  if (!result || !exam) {
    return (
      <div className="flex items-center justify-center min-h-[500px]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-[#C81E45] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-[#6B7280]">Đang tải kết quả bài thi...</p>
        </div>
      </div>
    );
  }

  const formatTime = (totalSeconds: number) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
    return `${mins} phút ${secs} giây`;
  };

  const allQList = [
    ...exam.data.questions,
    ...(exam.data.passages || []).flatMap((p) => p.questions),
  ];

  const resultsMap: Record<number, boolean> = {};
  allQList.forEach((q) => {
    const userAns = result.answers[q.id] || [];
    const isCorrect =
      userAns.length === q.answers.length &&
      userAns.every((a) => q.answers.includes(a));
    resultsMap[q.id] = isCorrect;
  });

  const questionMap = new Map<number, any>();
  exam.data.questions.forEach((q) => questionMap.set(q.id, q));
  const passageMap = new Map<string, any>();
  (exam.data.passages || []).forEach((p) => passageMap.set(p.id, p));

  const filteredMajorSections = availableMajorSections.filter(
    (major) => selectedReviewTab === "all" || major.id === selectedReviewTab
  );

  const maxScore = result.maxScore || 180;
  const scaledScore =
    result.scaledScore ??
    Math.round((result.correctCount / (result.totalQuestions || 1)) * maxScore);
  const wrongCount = Math.max(0, result.totalQuestions - result.correctCount);

  const isCustomSectionExam = Boolean(
    result.selectedSectionIds &&
      result.selectedSectionIds.length > 0 &&
      allMajorSections.length > 0 &&
      result.selectedSectionIds.length < allMajorSections.length
  );

  const examAttemptCount = allResults.filter((r) => r.examId === result.examId).length;

  // SVG ring geometry
  const ringRadius = 48;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset =
    ringCircumference - (result.scorePercentage / 100) * ringCircumference;

  const matchesStatusFilter = (qid: number) => {
    if (reviewStatusFilter === "all") return true;
    if (reviewStatusFilter === "correct") return !!resultsMap[qid];
    return !resultsMap[qid];
  };

  return (
    <AuthGuard featureName="Kết Quả Thi JLPT">
      <div className="min-h-screen bg-[#FAFAFB] pb-16">
        <SelectionLookupTooltip
          onLookup={(text) => setMaziiState({ isOpen: true, queryWord: text })}
        />

        {/* Top Sticky Header */}
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#EAECEF] px-4 sm:px-6 lg:px-8 py-2.5">
          <div className="w-full flex items-center justify-between gap-3">
            <Link
              href="/exam"
              className="px-3 py-1.5 rounded-xl bg-[#FAFAFB] hover:bg-[#FFF5F6] border border-[#EAECEF] hover:border-[#FBD5DC] text-[#374151] hover:text-[#C81E45] text-xs font-bold transition-colors inline-flex items-center gap-1.5"
            >
              <span>←</span>
              <span>Danh sách đề thi</span>
            </Link>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHistoryModal(true)}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAFAFB] text-[#374151] border border-[#EAECEF] text-xs font-semibold transition-colors cursor-pointer"
              >
                Lịch sử ({examAttemptCount})
              </button>

              <button
                type="button"
                onClick={() => {
                  clearExamProgress(result.examId);
                  router.push(`/exam/${result.examId}`);
                }}
                className="px-4 py-1.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Thi lại đề này →
              </button>
            </div>
          </div>
        </header>

        <div className="w-full px-4 sm:px-6 lg:px-8 py-5 space-y-5">
          {/* Horizontal Blush Score Hero Card */}
          <div className="bg-[#FFF5F6] rounded-2xl p-5 sm:p-6 border border-[#FBD5DC]">
            <div className="flex flex-col md:flex-row md:items-center gap-6">
              {/* Left SVG Circular Ring */}
              <div className="flex items-center justify-center shrink-0">
                <div className="relative w-32 h-32 bg-white rounded-full border border-[#FBD5DC] flex items-center justify-center">
                  <svg className="w-28 h-28 -rotate-90" viewBox="0 0 112 112">
                    <circle
                      cx="56"
                      cy="56"
                      r={ringRadius}
                      fill="none"
                      stroke="#F3F4F6"
                      strokeWidth="8"
                    />
                    <circle
                      cx="56"
                      cy="56"
                      r={ringRadius}
                      fill="none"
                      stroke={result.passed ? "#059669" : "#C81E45"}
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringDashOffset}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span
                      className={`text-2xl font-black tabular-nums ${
                        result.passed ? "text-emerald-700" : "text-[#C81E45]"
                      }`}
                    >
                      {result.scorePercentage}%
                    </span>
                    <span className="text-[11px] font-semibold text-[#6B7280] tabular-nums">
                      {result.correctCount}/{result.totalQuestions} câu
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Title + Metrics */}
              <div className="flex-1 min-w-0 space-y-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-md bg-white border border-[#FBD5DC] text-[#C81E45] text-[11px] font-extrabold">
                    JLPT {result.level}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-extrabold ${
                      result.passed
                        ? "bg-emerald-600 text-white"
                        : "bg-[#C81E45] text-white"
                    }`}
                  >
                    {result.passed ? "ĐẠT CHUẨN (PASS)" : "CHƯA ĐẠT (FAIL)"}
                  </span>
                  {isCustomSectionExam && (
                    <span className="px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                      Thi tùy chọn ({result.selectedSectionIds?.length} phần)
                    </span>
                  )}
                  <span className="text-xs text-[#6B7280]">
                    {new Date(result.finishedAt).toLocaleDateString("vi-VN")}{" "}
                    {new Date(result.finishedAt).toLocaleTimeString("vi-VN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                <h1 className="text-xl sm:text-2xl font-bold text-[#111827] tracking-tight">
                  {result.examTitle}
                </h1>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div className="bg-white rounded-xl px-4 py-3 border border-[#FBD5DC]/60">
                    <div className="text-[11px] font-medium text-[#6B7280]">
                      Điểm quy đổi
                    </div>
                    <div className="text-lg font-extrabold text-[#C81E45] tabular-nums mt-0.5">
                      {scaledScore} / {maxScore}đ
                    </div>
                  </div>
                  <div className="bg-white rounded-xl px-4 py-3 border border-[#FBD5DC]/60">
                    <div className="text-[11px] font-medium text-[#6B7280]">
                      Đúng / Sai
                    </div>
                    <div className="text-lg font-extrabold text-[#111827] tabular-nums mt-0.5">
                      <span className="text-emerald-700">{result.correctCount}</span>
                      {" / "}
                      <span className="text-rose-600">{wrongCount}</span>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl px-4 py-3 border border-[#FBD5DC]/60">
                    <div className="text-[11px] font-medium text-[#6B7280]">
                      Thời gian làm bài
                    </div>
                    <div className="text-lg font-extrabold text-[#111827] mt-0.5">
                      {formatTime(result.timeTaken)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Section & Mondai Results Breakdown */}
          <div className="bg-white rounded-2xl p-5 border border-[#EAECEF] space-y-4">
            <h2 className="text-sm sm:text-base font-bold text-[#111827]">
              Chi tiết điểm số theo phần thi & Mondai
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {result.sectionResults.map((sec, idx) => {
                const secPct =
                  sec.total > 0 ? Math.round((sec.correct / sec.total) * 100) : 0;
                const isSecPassed = secPct >= 32;

                return (
                  <div
                    key={idx}
                    className="bg-[#FAFAFB] rounded-xl p-4 border border-[#EAECEF] space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#111827] font-bold truncate">
                          {sec.name}
                        </span>
                        <span className="font-extrabold text-[#C81E45] shrink-0 tabular-nums">
                          {sec.correct}/{sec.total} ({secPct}%)
                        </span>
                      </div>

                      <div className="w-full h-1.5 bg-[#EAECEF] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            secPct >= 60
                              ? "bg-emerald-500"
                              : secPct >= 35
                              ? "bg-amber-500"
                              : "bg-[#C81E45]"
                          }`}
                          style={{ width: `${secPct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                        <span className="font-semibold">
                          Điểm phần: {sec.score || 0}/60đ
                        </span>
                        <span
                          className={`font-bold ${
                            isSecPassed ? "text-emerald-700" : "text-rose-600"
                          }`}
                        >
                          {isSecPassed ? "Đạt chuẩn" : "Cần cải thiện"}
                        </span>
                      </div>
                    </div>

                    {sec.mondaiResults && sec.mondaiResults.length > 0 && (
                      <div className="pt-2.5 border-t border-[#EAECEF] space-y-1.5">
                        {sec.mondaiResults.map((m, mIdx) => (
                          <div
                            key={mIdx}
                            className="flex items-center justify-between gap-2 text-xs bg-white px-2.5 py-1.5 rounded-lg border border-[#EAECEF]"
                          >
                            <span className="truncate text-[#4B5563] font-medium">
                              {m.mondaiTitle}
                            </span>
                            <span className="font-bold text-[#111827] shrink-0 tabular-nums">
                              {m.correct}/{m.total}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Review Controls: Section Tabs + Correct/Wrong Filter */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedReviewTab("all")}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-colors shrink-0 cursor-pointer ${
                  selectedReviewTab === "all"
                    ? "bg-[#C81E45] text-white border-[#C81E45]"
                    : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                }`}
              >
                Tất cả phần ({result.totalQuestions})
              </button>

              {availableMajorSections.map((major) => {
                const isSelected = selectedReviewTab === major.id;
                return (
                  <button
                    key={major.id}
                    type="button"
                    onClick={() => setSelectedReviewTab(major.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors shrink-0 cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? "bg-[#C81E45] text-white border-[#C81E45]"
                        : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                    }`}
                  >
                    <span>{major.icon}</span>
                    <span>{major.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center p-1 bg-white border border-[#EAECEF] rounded-xl gap-0.5">
                <button
                  type="button"
                  onClick={() => setReviewStatusFilter("all")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    reviewStatusFilter === "all"
                      ? "bg-[#111827] text-white"
                      : "text-[#4B5563] hover:bg-[#FAFAFB]"
                  }`}
                >
                  Tất cả
                </button>
                <button
                  type="button"
                  onClick={() => setReviewStatusFilter("wrong")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    reviewStatusFilter === "wrong"
                      ? "bg-rose-600 text-white"
                      : "text-rose-700 hover:bg-rose-50"
                  }`}
                >
                  Chỉ câu sai ({wrongCount})
                </button>
                <button
                  type="button"
                  onClick={() => setReviewStatusFilter("correct")}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    reviewStatusFilter === "correct"
                      ? "bg-emerald-600 text-white"
                      : "text-emerald-700 hover:bg-emerald-50"
                  }`}
                >
                  Câu đúng ({result.correctCount})
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowFullReview((prev) => !prev)}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAFAFB] border border-[#EAECEF] text-[#4B5563] font-semibold text-xs transition-colors cursor-pointer"
              >
                {showFullReview ? "Thu gọn" : "Mở xem bài"}
              </button>
            </div>
          </div>

          {/* Full Exam Review Layout */}
          {showFullReview && (
            <div className="flex flex-col lg:flex-row gap-5 items-start">
              <div className="flex-1 min-w-0 space-y-5">
                {filteredMajorSections.map((major) => {
                  const visibleMondais = major.mondais
                    .map((mondai) => {
                      const visibleQIds = (mondai.questionIds || []).filter((qid) =>
                        matchesStatusFilter(qid)
                      );
                      const visiblePassageIds = (mondai.passageIds || []).filter((pid) => {
                        const pg = passageMap.get(pid);
                        if (!pg) return false;
                        return (pg.questions || []).some((q: { id: number }) =>
                          matchesStatusFilter(q.id)
                        );
                      });
                      return { mondai, visibleQIds, visiblePassageIds };
                    })
                    .filter(
                      (entry) =>
                        entry.visibleQIds.length > 0 || entry.visiblePassageIds.length > 0
                    );

                  if (visibleMondais.length === 0) return null;

                  return (
                    <section
                      key={major.id}
                      id={`major-review-${major.id}`}
                      className="space-y-4 scroll-mt-24"
                    >
                      <div className="bg-white rounded-2xl px-4 py-3.5 border border-[#EAECEF] flex items-center gap-3">
                        <span className="w-9 h-9 rounded-xl bg-[#FFF1F3] border border-[#FBD5DC] flex items-center justify-center text-lg shrink-0">
                          {major.icon}
                        </span>
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#C81E45]">
                            {major.japaneseName}
                          </span>
                          <h2 className="text-base font-bold text-[#111827]">
                            {major.name}
                          </h2>
                        </div>
                      </div>

                      {visibleMondais.map(({ mondai, visibleQIds, visiblePassageIds }) => (
                        <div
                          key={mondai.id}
                          id={`mondai-review-${mondai.id}`}
                          className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF] space-y-4 scroll-mt-24"
                        >
                          <div className="bg-[#FFF5F6] border border-[#FBD5DC] rounded-xl p-3.5">
                            <span className="text-xs sm:text-sm font-bold text-[#881337] flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#C81E45]" />
                              <span>{mondai.title}</span>
                            </span>
                            {mondai.instruction && (
                              <p className="text-xs text-[#374151] leading-relaxed pt-2 mt-2 border-t border-[#FBD5DC] select-text">
                                {mondai.instruction}
                              </p>
                            )}
                          </div>

                          <div className="space-y-3.5">
                            {visiblePassageIds.map((pid) => {
                              const pg = passageMap.get(pid);
                              if (!pg) return null;
                              const filteredPg =
                                reviewStatusFilter === "all"
                                  ? pg
                                  : {
                                      ...pg,
                                      questions: (pg.questions || []).filter((q: { id: number }) =>
                                        matchesStatusFilter(q.id)
                                      ),
                                    };
                              return (
                                <ExamPassageCard
                                  key={pg.id}
                                  passage={filteredPg}
                                  questionIndexMap={questionDisplayIndexMap}
                                  answers={result.answers}
                                  onChange={() => {}}
                                  showResult={true}
                                  onOpenMazii={(word) =>
                                    setMaziiState({ isOpen: true, queryWord: word })
                                  }
                                />
                              );
                            })}

                            {visibleQIds.map((qid) => {
                              const q = questionMap.get(qid);
                              if (!q) return null;
                              const qIndex = questionDisplayIndexMap.get(qid) ?? qid;
                              return (
                                <ExamQuestionCard
                                  key={q.id}
                                  question={q}
                                  index={qIndex}
                                  selected={result.answers[q.id] || []}
                                  onChange={() => {}}
                                  showResult={true}
                                  onOpenMazii={(word) =>
                                    setMaziiState({ isOpen: true, queryWord: word })
                                  }
                                />
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </section>
                  );
                })}
              </div>

              {/* Sticky Review Navigator Sidebar */}
              <div className="hidden lg:block w-80 shrink-0 sticky top-20 bg-white rounded-2xl p-4 border border-[#EAECEF] max-h-[calc(100vh-6rem)] overflow-y-auto custom-scrollbar z-30">
                <div className="text-xs font-bold text-[#111827] pb-2.5 mb-2.5 border-b border-[#F3F4F6] flex items-center justify-between">
                  <span>Bảng đáp án</span>
                  <span className="text-emerald-700 font-extrabold tabular-nums">
                    {result.correctCount}/{result.totalQuestions} đúng
                  </span>
                </div>

                <ExamSectionNav
                  examData={exam.data}
                  answers={result.answers}
                  selectedSectionIds={result.selectedSectionIds}
                  currentQuestionId={null}
                  onNavigate={(qid) => {
                    setSelectedReviewTab("all");
                    setReviewStatusFilter("all");
                    setTimeout(() => {
                      document.getElementById(`question-${qid}`)?.scrollIntoView({
                        behavior: "smooth",
                        block: "center",
                      });
                    }, 60);
                  }}
                  onNavigatePassage={(pid) => {
                    setSelectedReviewTab("all");
                    setReviewStatusFilter("all");
                    setTimeout(() => {
                      document.getElementById(`passage-${pid}`)?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      });
                    }, 60);
                  }}
                  onNavigateMondai={(mondaiId) => {
                    setSelectedReviewTab("all");
                    setReviewStatusFilter("all");
                    setTimeout(() => {
                      document.getElementById(`mondai-review-${mondaiId}`)?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      });
                    }, 60);
                  }}
                  resultsMap={resultsMap}
                />
              </div>
            </div>
          )}
        </div>

        {/* Mazii Quick Lookup Modal */}
        <MaziiQuickLookupModal
          isOpen={maziiState.isOpen}
          queryWord={maziiState.queryWord}
          onClose={() => setMaziiState({ isOpen: false, queryWord: "" })}
          onAddToNotebook={(word) => setSelectedWordForNotebook(word)}
        />

        {/* Add to Notebook Modal */}
        {selectedWordForNotebook && (
          <AddToNotebookModal
            selectedWord={{
              id: `exam-${Date.now()}`,
              kanji: selectedWordForNotebook.kanji || selectedWordForNotebook.word || "",
              hiragana:
                selectedWordForNotebook.hiragana ||
                selectedWordForNotebook.phonetic ||
                selectedWordForNotebook.reading ||
                "",
              meaning:
                selectedWordForNotebook.meaning ||
                selectedWordForNotebook.vietnamese ||
                "",
            }}
            onClose={() => setSelectedWordForNotebook(null)}
            onSuccess={() => {
              setSelectedWordForNotebook(null);
              setSaveSuccessMsg("Đã thêm từ vào sổ tay thành công!");
              setTimeout(() => setSaveSuccessMsg(null), 3000);
            }}
          />
        )}

        {saveSuccessMsg && (
          <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 text-xs font-bold">
            <span>✓</span>
            <span>{saveSuccessMsg}</span>
          </div>
        )}

        <ExamHistoryModal
          isOpen={showHistoryModal}
          onClose={() => setShowHistoryModal(false)}
          exam={exam}
          results={allResults}
          onRetakeExam={(examId) => {
            clearExamProgress(examId);
            router.push(`/exam/${examId}`);
          }}
        />
      </div>
    </AuthGuard>
  );
}

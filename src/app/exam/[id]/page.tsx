"use client";

import React, { useEffect, useState, useRef, useCallback, use, useMemo, Suspense } from "react";
import { useRouter, useSearchParams, useParams } from "next/navigation";
import Link from "next/link";
import AuthGuard from "@/components/AuthGuard";
import {
  getExamById,
  getExamProgress,
  saveExamProgress,
  clearExamProgress,
  saveExamResult,
  generateExamId,
} from "@/lib/examStorage";
import { StoredExam, ExamResult, SectionResult, ExamMajorSection, MondaiResult } from "@/types/exam";
import ExamTimer from "@/components/exam/ExamTimer";
import ExamQuestionCard from "@/components/exam/ExamQuestionCard";
import ExamPassageCard from "@/components/exam/ExamPassageCard";
import ExamSectionNav from "@/components/exam/ExamSectionNav";
import MaziiQuickLookupModal from "@/components/MaziiQuickLookupModal";
import SelectionLookupTooltip from "@/components/SelectionLookupTooltip";
import ExamStructureModal from "@/components/exam/ExamStructureModal";
import ExamSectionSelectionModal from "@/components/exam/ExamSectionSelectionModal";
import AddToNotebookModal from "@/components/AddToNotebookModal";
import { getStructuredMajorSections, calculateExamTimeLimitSeconds } from "@/lib/examUtils";

interface Props {
  params: Promise<{ id: string }>;
}

function ExamTakingPageContent({ params }: Props) {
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
  const searchParams = useSearchParams();
  const urlSections = searchParams.get("sections");

  const [exam, setExam] = useState<StoredExam | null>(null);
  const [answers, setAnswers] = useState<Record<number, number[]>>({});
  const [timeRemaining, setTimeRemaining] = useState<number>(0);
  const [timerSeedSeconds, setTimerSeedSeconds] = useState<number>(0);
  const [timerResetKey, setTimerResetKey] = useState<number>(0);
  const [currentQId, setCurrentQId] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState<boolean>(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [showExitModal, setShowExitModal] = useState<boolean>(false);
  const [showStructureModal, setShowStructureModal] = useState<boolean>(false);
  const [showSelectionModal, setShowSelectionModal] = useState<boolean>(false);
  const [selectedMajorTab, setSelectedMajorTab] = useState<string>("all");
  const [isRestoredDraft, setIsRestoredDraft] = useState<boolean>(false);
  const [selectedSectionIds, setSelectedSectionIds] = useState<string[]>([]);
  const [selectedWordForNotebook, setSelectedWordForNotebook] = useState<any | null>(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  // Mazii Quick Lookup Modal state
  const [maziiState, setMaziiState] = useState<{
    isOpen: boolean;
    queryWord: string;
  }>({
    isOpen: false,
    queryWord: "",
  });

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const timeRef = useRef(timeRemaining);
  timeRef.current = timeRemaining;
  const isLeavingRef = useRef<boolean>(false);
  const selectedSectionIdsRef = useRef(selectedSectionIds);
  selectedSectionIdsRef.current = selectedSectionIds;

  // Load exam and progress
  useEffect(() => {
    const loaded = getExamById(id);
    if (!loaded) {
      router.push("/exam");
      return;
    }
    setExam(loaded);

    const sections = getStructuredMajorSections(loaded.data);
    const validSectionIdSet = new Set(sections.map((s) => s.id));
    const filterValidSections = (list?: string[] | null) =>
      (list || []).filter((secId) => validSectionIdSet.has(secId));

    const savedProgress = getExamProgress(id);
    const urlSectionList = urlSections ? filterValidSections(urlSections.split(",").filter(Boolean)) : [];
    const savedValid = filterValidSections(savedProgress?.selectedSectionIds);

    const resolvedSectionIds =
      urlSectionList.length > 0
        ? urlSectionList
        : savedValid.length > 0
        ? savedValid
        : sections.map((s) => s.id);

    const allocatedSeconds = calculateExamTimeLimitSeconds(loaded.data, resolvedSectionIds);
    const sameSectionsAsDraft =
      savedValid.length > 0 &&
      savedValid.length === resolvedSectionIds.length &&
      savedValid.every((secId) => resolvedSectionIds.includes(secId));

    const hasRestorableDraft =
      Boolean(savedProgress) &&
      (Object.keys(savedProgress?.answers || {}).length > 0 ||
        (sameSectionsAsDraft &&
          (savedProgress?.timeRemaining || 0) > 0 &&
          (savedProgress?.timeRemaining || 0) < allocatedSeconds));

    setSelectedSectionIds(resolvedSectionIds);
    selectedSectionIdsRef.current = resolvedSectionIds;

    if (hasRestorableDraft && savedProgress) {
      setAnswers(savedProgress.answers || {});
      answersRef.current = savedProgress.answers || {};
      const nextTime =
        sameSectionsAsDraft &&
        savedProgress.timeRemaining > 0 &&
        savedProgress.timeRemaining <= allocatedSeconds
          ? savedProgress.timeRemaining
          : allocatedSeconds;
      setTimeRemaining(nextTime);
      timeRef.current = nextTime;
      setTimerSeedSeconds(nextTime);
      setTimerResetKey((k) => k + 1);
      setIsRestoredDraft(true);
    } else {
      setTimeRemaining(allocatedSeconds);
      timeRef.current = allocatedSeconds;
      setTimerSeedSeconds(allocatedSeconds);
      setTimerResetKey((k) => k + 1);
    }
  }, [id, router, urlSections]);

  // Periodic auto-save progress every 10 seconds
  useEffect(() => {
    if (!exam || submitted) return;
    const interval = setInterval(() => {
      saveExamProgress({
        examId: id,
        answers: answersRef.current,
        startedAt: Date.now(),
        timeRemaining: timeRef.current,
        selectedSectionIds: selectedSectionIdsRef.current,
      });
    }, 10000);
    return () => clearInterval(interval);
  }, [exam, id, submitted]);

  // Warn before leaving page if unsubmitted
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!submitted && !isLeavingRef.current) {
        saveExamProgress({
          examId: id,
          answers: answersRef.current,
          startedAt: Date.now(),
          timeRemaining: timeRef.current,
          selectedSectionIds: selectedSectionIdsRef.current,
        });
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [submitted, id]);

  const handleSaveAndExit = useCallback(() => {
    isLeavingRef.current = true;
    saveExamProgress({
      examId: id,
      answers: answersRef.current,
      startedAt: Date.now(),
      timeRemaining: timeRef.current,
      selectedSectionIds: selectedSectionIdsRef.current,
    });
    alert("✅ Đã lưu tạm bài làm thành công! Bạn có thể quay lại làm bài tiếp bất kỳ lúc nào.");
    router.push("/exam");
  }, [id, router]);

  const handleExitWithoutSave = useCallback(() => {
    isLeavingRef.current = true;
    clearExamProgress(id);
    router.push("/exam");
  }, [id, router]);

  const handleResetProgress = useCallback(() => {
    if (!exam) return;
    if (confirm("Bạn có chắc chắn muốn xóa bản lưu tạm và làm lại bài thi từ đầu?")) {
      clearExamProgress(id);
      setAnswers({});
      answersRef.current = {};
      const resetSeconds = calculateExamTimeLimitSeconds(exam.data, selectedSectionIdsRef.current);
      setTimeRemaining(resetSeconds);
      timeRef.current = resetSeconds;
      setTimerSeedSeconds(resetSeconds);
      setTimerResetKey((k) => k + 1);
      setIsRestoredDraft(false);
      setShowExitModal(false);
    }
  }, [exam, id]);

  // Track currently visible question on scroll
  useEffect(() => {
    if (!exam) return;
    const observers: IntersectionObserver[] = [];
    const trackQ = (qid: number) => {
      const el = document.getElementById(`question-${qid}`);
      if (!el) return;
      const obs = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) setCurrentQId(qid);
        },
        { threshold: 0.3 }
      );
      obs.observe(el);
      observers.push(obs);
    };

    exam.data.questions.forEach((q) => trackQ(q.id));
    (exam.data.passages || []).forEach((p) =>
      p.questions.forEach((q) => trackQ(q.id))
    );

    return () => observers.forEach((o) => o.disconnect());
  }, [exam]);

  const handleAnswerChange = useCallback((qid: number, selected: number[]) => {
    setAnswers((prev) => {
      const next = { ...prev, [qid]: selected };
      answersRef.current = next;
      // Auto-save immediately on answer change
      saveExamProgress({
        examId: id,
        answers: next,
        startedAt: Date.now(),
        timeRemaining: timeRef.current,
      });
      return next;
    });
  }, [id]);

  const navigateToQuestion = (qid: number) => {
    setIsDrawerOpen(false);
    setSelectedMajorTab("all");
    setCurrentQId(qid);
    setTimeout(() => {
      document.getElementById(`question-${qid}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 80);
  };

  const navigateToPassage = (pid: string) => {
    setIsDrawerOpen(false);
    setSelectedMajorTab("all");
    setTimeout(() => {
      document.getElementById(`passage-${pid}`)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 80);
  };

  const navigateToMondai = (mondaiId: string) => {
    setIsDrawerOpen(false);
    setSelectedMajorTab("all");
    setTimeout(() => {
      document.getElementById(`mondai-block-${mondaiId}`)?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 80);
  };

  const toggleSection = (secId: string) => {
    setSelectedSectionIds((prev) => {
      if (prev.includes(secId)) {
        if (prev.length <= 1) {
          alert("Bạn cần chọn ít nhất 1 phần thi để làm bài.");
          return prev;
        }
        return prev.filter((id) => id !== secId);
      } else {
        return [...prev, secId];
      }
    });
  };

  const applySectionSelection = useCallback(
    (newSelectedIds: string[]) => {
      if (!exam) return;
      const prevAllocated = calculateExamTimeLimitSeconds(exam.data, selectedSectionIdsRef.current);
      const nextAllocated = calculateExamTimeLimitSeconds(exam.data, newSelectedIds);
      const elapsed = Math.max(0, prevAllocated - timeRef.current);
      const nextRemaining = Math.max(60, nextAllocated - elapsed);

      setSelectedSectionIds(newSelectedIds);
      selectedSectionIdsRef.current = newSelectedIds;
      setTimeRemaining(nextRemaining);
      timeRef.current = nextRemaining;
      setTimerSeedSeconds(nextRemaining);
      setTimerResetKey((k) => k + 1);

      saveExamProgress({
        examId: id,
        answers: answersRef.current,
        startedAt: Date.now(),
        timeRemaining: nextRemaining,
        selectedSectionIds: newSelectedIds,
      });
    },
    [exam, id]
  );

  const selectAllSections = () => {
    applySectionSelection(majorSections.map((m) => m.id));
  };

  const majorSections = useMemo<ExamMajorSection[]>(() => {
    if (!exam) return [];
    return getStructuredMajorSections(exam.data);
  }, [exam]);

  const handleSubmit = useCallback(
    (force = false) => {
      if (!exam) return;

      const currentAnswers = answersRef.current;
      const currentSelectedIds = selectedSectionIdsRef.current;
      const activeMajorSections = majorSections.filter((m) =>
        currentSelectedIds.length > 0 ? currentSelectedIds.includes(m.id) : true
      );

      let totalCorrect = 0;
      let totalQuestionsCount = 0;

      const sectionResults: SectionResult[] = activeMajorSections.map((major) => {
        let correct = 0;
        let total = 0;
        const mondaiResults: MondaiResult[] = [];

        major.mondais.forEach((m) => {
          let mCorrect = 0;
          let mTotal = 0;

          (m.questionIds || []).forEach((qid) => {
            const q = exam.data.questions.find((x) => x.id === qid);
            if (!q) return;
            total++;
            mTotal++;
            const userAns = currentAnswers[qid] || [];
            if (
              userAns.length === q.answers.length &&
              userAns.every((a) => q.answers.includes(a))
            ) {
              correct++;
              mCorrect++;
            }
          });

          (m.passageIds || []).forEach((pid) => {
            const pg = (exam.data.passages || []).find((p) => p.id === pid);
            if (!pg) return;
            pg.questions.forEach((q) => {
              total++;
              mTotal++;
              const userAns = currentAnswers[q.id] || [];
              if (
                userAns.length === q.answers.length &&
                userAns.every((a) => q.answers.includes(a))
              ) {
                correct++;
                mCorrect++;
              }
            });
          });

          if (mTotal > 0) {
            mondaiResults.push({
              mondaiTitle: m.title,
              correct: mCorrect,
              total: mTotal,
            });
          }
        });

        totalCorrect += correct;
        totalQuestionsCount += total;
        return {
          name: major.name,
          majorSectionId: major.id,
          correct,
          total,
          score: total > 0 ? Math.round((correct / total) * 60) : 0,
          maxScore: 60,
          mondaiResults,
        };
      });

      const totalQ = totalQuestionsCount;
      const scorePct = totalQ > 0 ? Math.round((totalCorrect / (totalQ || 1)) * 100) : 0;
      const maxPossibleScore = activeMajorSections.length * 60;
      const scaledScore = Math.round((totalCorrect / (totalQ || 1)) * maxPossibleScore);
      const passThreshold = Math.round((maxPossibleScore / 180) * (exam.data.meta.passMark || 90));
      const passed = scaledScore >= passThreshold;

      setSubmitted(true);
      clearExamProgress(id);

      const allocatedSeconds = calculateExamTimeLimitSeconds(exam.data, currentSelectedIds);

      const result: ExamResult = {
        id: generateExamId(),
        examId: id,
        examTitle: exam.data.meta.title,
        subject: exam.data.meta.subject,
        level: exam.data.meta.level,
        finishedAt: new Date().toISOString(),
        totalQuestions: totalQ,
        correctCount: totalCorrect,
        sectionResults,
        answers: currentAnswers,
        timeTaken: Math.max(0, allocatedSeconds - timeRef.current),
        passed,
        scorePercentage: scorePct,
        selectedSectionIds: currentSelectedIds,
        maxScore: maxPossibleScore,
        scaledScore,
      };

      saveExamResult(result);
      router.push(`/exam/result/${result.id}`);
    },
    [exam, id, router, majorSections]
  );

  const filteredMajorSections = useMemo(() => {
    return majorSections.filter((major) => {
      const isSelected = selectedSectionIds.length === 0 || selectedSectionIds.includes(major.id);
      if (!isSelected) return false;
      if (selectedMajorTab !== "all" && major.id !== selectedMajorTab) return false;
      return true;
    });
  }, [majorSections, selectedSectionIds, selectedMajorTab]);

  const activeQIds = useMemo(() => {
    const set = new Set<number>();
    const activeMajors = majorSections.filter(
      (m) => selectedSectionIds.length === 0 || selectedSectionIds.includes(m.id)
    );
    activeMajors.forEach((major) => {
      major.mondais.forEach((m) => {
        (m.questionIds || []).forEach((qid) => set.add(qid));
        (m.passageIds || []).forEach((pid) => {
          const pg = (exam?.data.passages || []).find((p) => p.id === pid);
          (pg?.questions || []).forEach((q) => set.add(q.id));
        });
      });
    });
    return set;
  }, [selectedSectionIds, majorSections, exam]);

  // Question display index map (Đảm bảo số thứ tự câu hỏi khớp 100% với tiến độ bài thi)
  // Phải đặt trước early return để tuân thủ React Rules of Hooks
  const questionDisplayIndexMap = useMemo(() => {
    const map = new Map<number, number>();
    let counter = 1;
    majorSections.forEach((major) => {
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
  }, [majorSections, exam]);

  const activeSelectedMajors = useMemo(() => {
    return selectedSectionIds.length === 0
      ? majorSections
      : majorSections.filter((m) => selectedSectionIds.includes(m.id));
  }, [majorSections, selectedSectionIds]);

  const jumpToNextUnanswered = () => {
    const orderedIds = Array.from(activeQIds);
    const nextUnanswered = orderedIds.find(
      (qid) => !answers[qid] || answers[qid].length === 0
    );
    if (nextUnanswered !== undefined) {
      navigateToQuestion(nextUnanswered);
    }
  };

  if (!exam) {
    return (
      <div className="flex items-center justify-center min-h-[500px]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-[#C81E45] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-[#6B7280]">Đang chuẩn bị đề thi...</p>
        </div>
      </div>
    );
  }

  const totalCount = activeQIds.size;
  const answeredCount = Array.from(activeQIds).filter(
    (qid) => answers[qid] && answers[qid].length > 0
  ).length;
  const unansweredCount = Math.max(0, totalCount - answeredCount);
  const progressPercent =
    totalCount > 0 ? Math.round((answeredCount / totalCount) * 100) : 0;

  const questionMap = new Map<number, any>();
  exam.data.questions.forEach((q) => questionMap.set(q.id, q));
  const passageMap = new Map<string, any>();
  (exam.data.passages || []).forEach((p) => passageMap.set(p.id, p));

  const getMajorCounts = (major: ExamMajorSection) => {
    let total = 0;
    let answered = 0;
    major.mondais.forEach((m) => {
      (m.questionIds || []).forEach((qid) => {
        total++;
        if (answers[qid]?.length > 0) answered++;
      });
      (m.passageIds || []).forEach((pid) => {
        const pg = passageMap.get(pid);
        (pg?.questions || []).forEach((q: { id: number }) => {
          total++;
          if (answers[q.id]?.length > 0) answered++;
        });
      });
    });
    return { total, answered };
  };

  return (
    <AuthGuard featureName="Luyện Thi JLPT">
      <div className="min-h-screen flex flex-col bg-[#FAFAFB]">
        <SelectionLookupTooltip
          onLookup={(text) => setMaziiState({ isOpen: true, queryWord: text })}
        />

        {/* Slim Sticky Exam Toolbar */}
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#EAECEF]">
          <div className="w-full px-3 sm:px-5 lg:px-6 py-2.5 flex items-center justify-between gap-2.5">
            {/* Left: Back + Exam Title */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setShowExitModal(true)}
                className="w-8 h-8 rounded-lg border border-[#EAECEF] bg-[#FAFAFB] hover:bg-[#FFF5F6] hover:border-[#FBD5DC] text-[#4B5563] hover:text-[#C81E45] flex items-center justify-center transition-colors shrink-0 cursor-pointer text-sm font-bold"
                title="Lưu / Thoát bài thi"
              >
                ←
              </button>
              <div className="min-w-0 flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] shrink-0">
                  JLPT {exam.data.meta.level}
                </span>
                <h1 className="text-xs sm:text-sm font-bold text-[#111827] truncate">
                  {exam.data.meta.title}
                </h1>
              </div>
            </div>

            {/* Right: Controls + Timer + Submit */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowSelectionModal(true)}
                className="hidden sm:inline-flex px-3 py-1.5 rounded-xl bg-white hover:bg-[#FFF5F6] border border-[#EAECEF] hover:border-[#FBD5DC] text-[#374151] hover:text-[#C81E45] font-semibold text-xs transition-colors items-center gap-1 cursor-pointer"
                title="Thay đổi các phần thi muốn làm"
              >
                <span>Phần thi ({selectedSectionIds.length}/{majorSections.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setShowStructureModal(true)}
                className="hidden lg:inline-flex px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAFAFB] border border-[#EAECEF] text-[#4B5563] font-semibold text-xs transition-colors cursor-pointer"
                title="Xem phân bổ thời gian và mục tiêu từng Mondai"
              >
                Cấu trúc đề
              </button>

              <ExamTimer
                key={timerResetKey}
                initialSeconds={timerSeedSeconds}
                onTimeUp={() => handleSubmit(true)}
                onTick={(sec) => {
                  timeRef.current = sec;
                  setTimeRemaining(sec);
                }}
              />

              <button
                type="button"
                onClick={() => setShowExitModal(true)}
                className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#FAFAFB] hover:bg-amber-50 border border-[#EAECEF] hover:border-amber-200 text-[#374151] hover:text-amber-800 font-bold text-xs transition-colors cursor-pointer"
                title="Lưu nháp hoặc thoát"
              >
                <span className="hidden sm:inline">Lưu / Thoát</span>
                <span className="sm:hidden">Lưu</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (exam?.data?.meta?.sourceType === "curriculum_final") {
                    handleSubmit(true);
                  } else {
                    setShowConfirmModal(true);
                  }
                }}
                className="px-3 sm:px-4 py-1.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs transition-colors cursor-pointer"
              >
                Nộp bài
              </button>

              {/* Mobile Question Palette Toggle */}
              <button
                type="button"
                onClick={() => setIsDrawerOpen(true)}
                className="md:hidden px-2.5 py-1.5 bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] rounded-xl text-xs font-bold cursor-pointer tabular-nums"
                title="Mở bảng câu hỏi"
              >
                {answeredCount}/{totalCount}
              </button>
            </div>
          </div>

          {/* Interactive Major Section Filter Tabs */}
          <div className="w-full px-3 sm:px-5 lg:px-6 pb-2 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedMajorTab("all")}
                className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors shrink-0 cursor-pointer ${
                  selectedMajorTab === "all"
                    ? "bg-[#111827] text-white border-[#111827]"
                    : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                }`}
              >
                Tất cả ({answeredCount}/{totalCount})
              </button>

              {activeSelectedMajors.map((major) => {
                const counts = getMajorCounts(major);
                const isActive = selectedMajorTab === major.id;
                const isComplete = counts.total > 0 && counts.answered === counts.total;
                return (
                  <button
                    key={major.id}
                    type="button"
                    onClick={() => setSelectedMajorTab(major.id)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors shrink-0 cursor-pointer flex items-center gap-1.5 ${
                      isActive
                        ? "bg-[#C81E45] text-white border-[#C81E45]"
                        : isComplete
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-white text-[#4B5563] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                    }`}
                  >
                    <span>{major.icon}</span>
                    <span>{major.name}</span>
                    <span className="opacity-80 tabular-nums">
                      ({counts.answered}/{counts.total})
                    </span>
                  </button>
                );
              })}

              {selectedSectionIds.length < majorSections.length && (
                <button
                  type="button"
                  onClick={selectAllSections}
                  className="px-2.5 py-1 rounded-full text-xs font-semibold text-[#C81E45] hover:bg-[#FFF1F3] transition-colors shrink-0 cursor-pointer"
                >
                  + Mở tất cả phần thi
                </button>
              )}
            </div>

            <span className="hidden xl:inline-block text-xs font-semibold text-[#6B7280] shrink-0 tabular-nums">
              Hoàn thành: <strong className="text-[#C81E45]">{progressPercent}%</strong>
            </span>
          </div>

          {/* Live 2px Flush Progress Bar */}
          <div className="w-full h-0.5 bg-[#F3F4F6] overflow-hidden">
            <div
              className="h-full bg-[#C81E45] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </header>

        {/* Restored Draft Banner */}
        {isRestoredDraft && (
          <div className="w-full px-3 sm:px-5 lg:px-6 pt-3">
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="text-amber-900">
                <strong className="font-bold">Đã khôi phục bài làm dang dở</strong> · Đã chọn{" "}
                <strong>
                  {answeredCount}/{totalCount}
                </strong>{" "}
                câu · Còn lại{" "}
                <strong>
                  {Math.floor(timeRemaining / 60)}p {timeRemaining % 60}s
                </strong>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleResetProgress}
                  className="px-2.5 py-1 bg-white hover:bg-amber-100/70 text-amber-900 border border-amber-300 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                >
                  Làm lại từ đầu
                </button>
                <button
                  type="button"
                  onClick={() => setIsRestoredDraft(false)}
                  className="text-amber-700 hover:text-amber-900 px-1.5 text-xs font-bold cursor-pointer"
                  title="Đóng thông báo"
                >
                  ✕
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Content Layout */}
        <div className="flex-1 w-full px-3 sm:px-5 lg:px-6 py-4 flex gap-5 items-start">
          {/* Questions Stream grouped by Major Section & Mondai */}
          <main className="flex-1 min-w-0 space-y-5">
            {filteredMajorSections.map((major) => (
              <section
                key={major.id}
                id={`major-section-${major.id}`}
                className="space-y-4 scroll-mt-32"
              >
                {/* Major Section Header */}
                <div className="bg-white rounded-2xl px-4 py-3.5 border border-[#EAECEF] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-[#FFF1F3] border border-[#FBD5DC] flex items-center justify-center text-lg shrink-0">
                      {major.icon}
                    </span>
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#C81E45] block">
                        {major.japaneseName}
                      </span>
                      <h2 className="text-base font-bold text-[#111827] truncate">
                        {major.name}
                      </h2>
                    </div>
                  </div>
                  <span className="text-xs font-bold bg-[#FAFAFB] text-[#4B5563] px-2.5 py-1 rounded-lg border border-[#EAECEF] shrink-0">
                    {major.mondais.length} Mondai
                  </span>
                </div>

                {/* Mondai Blocks */}
                {major.mondais.map((mondai) => (
                  <div
                    key={mondai.id}
                    id={`mondai-block-${mondai.id}`}
                    className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF] space-y-4 scroll-mt-32"
                  >
                    {/* Mondai Header Card */}
                    <div className="bg-[#FFF5F6] border border-[#FBD5DC] rounded-xl p-3.5 sm:p-4">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-bold text-[#881337] flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C81E45]" />
                          <span>{mondai.title}</span>
                        </span>
                        <span className="text-[11px] font-bold text-[#C81E45] bg-white px-2.5 py-0.5 rounded-md border border-[#FBD5DC]">
                          {(mondai.questionIds?.length || 0) +
                            (mondai.passageIds?.reduce(
                              (acc, pid) => acc + (passageMap.get(pid)?.questions?.length || 0),
                              0
                            ) || 0)}{" "}
                          câu hỏi
                        </span>
                      </div>

                      {mondai.instruction && (
                        <p className="text-xs sm:text-[13px] font-medium text-[#374151] leading-relaxed pt-2 mt-2 border-t border-[#FBD5DC] select-text">
                          {mondai.instruction}
                        </p>
                      )}
                    </div>

                    {/* Questions/Passages in this Mondai */}
                    <div className="space-y-3.5">
                      {(mondai.passageIds || []).map((pid) => {
                        const pg = passageMap.get(pid);
                        if (!pg) return null;
                        return (
                          <ExamPassageCard
                            key={pg.id}
                            passage={pg}
                            questionIndexMap={questionDisplayIndexMap}
                            answers={answers}
                            onChange={handleAnswerChange}
                            onOpenMazii={(word) =>
                              setMaziiState({ isOpen: true, queryWord: word })
                            }
                          />
                        );
                      })}

                      {(mondai.questionIds || []).map((qid) => {
                        const q = questionMap.get(qid);
                        if (!q) return null;
                        const qIndex = questionDisplayIndexMap.get(qid) ?? qid;
                        return (
                          <ExamQuestionCard
                            key={q.id}
                            question={q}
                            index={qIndex}
                            isFocused={currentQId === q.id}
                            selected={answers[q.id] || []}
                            onChange={handleAnswerChange}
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
            ))}

            {/* Bottom Submit Card */}
            <div className="bg-[#FFF5F6] rounded-2xl p-6 border border-[#FBD5DC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-[#111827]">
                  Đã hoàn thành {answeredCount}/{totalCount} câu hỏi ({progressPercent}%)
                </h3>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  {unansweredCount > 0
                    ? `Còn ${unansweredCount} câu chưa chọn đáp án. Bạn có thể rà soát nhanh ở bảng câu hỏi bên phải.`
                    : "Tuyệt vời! Bạn đã chọn đáp án cho tất cả các câu hỏi và sẵn sàng nộp bài."}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {unansweredCount > 0 && (
                  <button
                    type="button"
                    onClick={jumpToNextUnanswered}
                    className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] font-bold text-xs transition-colors cursor-pointer"
                  >
                    Tới câu chưa làm →
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (exam?.data?.meta?.sourceType === "curriculum_final") {
                      handleSubmit(true);
                    } else {
                      setShowConfirmModal(true);
                    }
                  }}
                  className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  Nộp bài & Xem kết quả →
                </button>
              </div>
            </div>
          </main>

          {/* Desktop Right Sidebar (Sticky Question Navigator) */}
          <aside className="hidden md:flex w-72 lg:w-80 shrink-0 flex-col sticky top-28 bg-white rounded-2xl p-4 border border-[#EAECEF] max-h-[calc(100vh-8rem)] overflow-hidden z-30">
            <div className="pb-3 border-b border-[#F3F4F6] shrink-0 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[#4B5563]">Tiến độ làm bài</span>
                <span className="text-[#C81E45] tabular-nums">
                  {answeredCount}/{totalCount} ({progressPercent}%)
                </span>
              </div>
              <div className="w-full h-2 bg-[#F3F4F6] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#C81E45] rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              {unansweredCount > 0 && (
                <button
                  type="button"
                  onClick={jumpToNextUnanswered}
                  className="w-full py-1.5 px-3 rounded-lg bg-[#FFF5F6] hover:bg-[#FFE4E8] border border-[#FBD5DC] text-[#C81E45] font-bold text-xs transition-colors cursor-pointer"
                >
                  Câu chưa làm tiếp theo ({unansweredCount}) →
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto pt-3 pr-1 custom-scrollbar">
              <ExamSectionNav
                examData={exam.data}
                answers={answers}
                currentQuestionId={currentQId}
                onNavigate={navigateToQuestion}
                onNavigatePassage={navigateToPassage}
                onNavigateMondai={navigateToMondai}
                selectedSectionIds={selectedSectionIds}
              />
            </div>
          </aside>
        </div>

        {/* Mobile Question Palette Drawer */}
        {isDrawerOpen && (
          <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/60 backdrop-blur-xs md:hidden animate-in fade-in">
            <div className="bg-white rounded-t-3xl max-h-[80vh] flex flex-col p-5 shadow-2xl animate-in slide-in-from-bottom">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <span className="font-extrabold text-sm text-gray-900">
                  Danh sách câu hỏi ({answeredCount}/{totalCount})
                </span>
                <button
                  type="button"
                  onClick={() => setIsDrawerOpen(false)}
                  className="p-1 text-gray-400 font-bold"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-4">
                <ExamSectionNav
                  examData={exam.data}
                  answers={answers}
                  currentQuestionId={currentQId}
                  onNavigate={navigateToQuestion}
                  onNavigatePassage={navigateToPassage}
                  onNavigateMondai={navigateToMondai}
                  selectedSectionIds={selectedSectionIds}
                />
              </div>
            </div>
          </div>
        )}

        {/* Confirmation Modal */}
        {showConfirmModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 text-center animate-in zoom-in-95">
              <div className="w-14 h-14 bg-[#FFF1F3] text-[#C81E45] rounded-2xl flex items-center justify-center mx-auto text-2xl mb-4 shadow-sm">
                📤
              </div>
              <h3 className="text-lg font-black text-gray-900">
                Xác nhận nộp bài thi?
              </h3>
              <p className="text-xs text-gray-500 mt-2 leading-relaxed">
                Bạn đã hoàn thành{" "}
                <strong className="text-[#C81E45]">
                  {answeredCount}/{totalCount}
                </strong>{" "}
                câu hỏi.
                {totalCount - answeredCount > 0 && (
                  <span className="block text-rose-600 font-bold mt-1">
                    ⚠️ Còn {totalCount - answeredCount} câu chưa chọn đáp án!
                  </span>
                )}
              </p>

              <div className="mt-6 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowConfirmModal(false)}
                  className="flex-1 py-3 px-4 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-2xl transition-colors cursor-pointer"
                >
                  Tiếp tục làm bài
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowConfirmModal(false);
                    handleSubmit(true);
                  }}
                  className="flex-1 py-3 px-4 bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs rounded-2xl shadow-md shadow-[#FBD5DC]/50 transition-all cursor-pointer"
                >
                  Nộp bài ngay →
                </button>
              </div>
            </div>
          </div>
        )}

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
              hiragana: selectedWordForNotebook.hiragana || selectedWordForNotebook.phonetic || selectedWordForNotebook.reading || "",
              meaning: selectedWordForNotebook.meaning || selectedWordForNotebook.vietnamese || "",
            }}
            onClose={() => setSelectedWordForNotebook(null)}
            onSuccess={() => {
              setSelectedWordForNotebook(null);
              setSaveSuccessMsg("Đã thêm từ vựng vào sổ tay thành công!");
              setTimeout(() => setSaveSuccessMsg(null), 3000);
            }}
          />
        )}

        {/* Success Toast */}
        {saveSuccessMsg && (
          <div className="fixed bottom-5 right-5 bg-emerald-600 text-white text-xs font-bold px-4 py-2.5 rounded-2xl shadow-xl z-50 animate-bounce flex items-center gap-1.5">
            <span>✓</span>
            <span>{saveSuccessMsg}</span>
          </div>
        )}

        {/* Structure Modal */}
        <ExamStructureModal
          isOpen={showStructureModal}
          onClose={() => setShowStructureModal(false)}
          initialLevel={exam.data.meta.level}
        />

        {/* Section Selection Modal */}
        <ExamSectionSelectionModal
          isOpen={showSelectionModal}
          onClose={() => setShowSelectionModal(false)}
          exam={exam}
          initialSelectedIds={selectedSectionIds}
          hasDraft={isRestoredDraft}
          onConfirm={(newSelectedIds) => {
            applySectionSelection(newSelectedIds);
            setShowSelectionModal(false);
          }}
        />

        {/* Exit Confirmation Modal */}
        {showExitModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150 border border-gray-100">
              <div className="flex items-center gap-3 text-amber-600">
                <span className="text-3xl">🚪</span>
                <div>
                  <h3 className="text-lg font-black text-gray-900">Thoát bài thi thi thử</h3>
                  <p className="text-xs text-gray-500">Bạn muốn xử lý tiến độ bài làm dở dang này như thế nào?</p>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleSaveAndExit}
                  className="w-full p-3.5 rounded-2xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs shadow-md shadow-amber-200 transition-all text-left flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-lg">💾</span>
                    <div>
                      <div className="font-extrabold">Lưu nháp & Thoát</div>
                      <div className="text-[11px] font-normal text-amber-100">Lưu lại tiến độ để quay lại làm tiếp bất kỳ lúc nào</div>
                    </div>
                  </div>
                  <span>➔</span>
                </button>

                <button
                  type="button"
                  onClick={handleExitWithoutSave}
                  className="w-full p-3.5 rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 font-extrabold text-xs transition-all text-left flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-lg">🗑️</span>
                    <div>
                      <div className="font-extrabold">Xóa nháp & Thoát (Không lưu)</div>
                      <div className="text-[11px] font-normal text-rose-600">Xóa tiến độ dở dang và quay ra danh sách đề thi</div>
                    </div>
                  </div>
                  <span>➔</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetProgress}
                  className="w-full p-3.5 rounded-2xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-700 font-extrabold text-xs transition-all text-left flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-lg">🔄</span>
                    <div>
                      <div className="font-extrabold">Xóa nháp & Thi lại từ đầu</div>
                      <div className="text-[11px] font-normal text-gray-500">Reset toàn bộ câu chọn và bắt đầu làm lại ngay</div>
                    </div>
                  </div>
                  <span>➔</span>
                </button>
              </div>

              <div className="pt-2 border-t border-gray-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowExitModal(false)}
                  className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs transition-colors cursor-pointer"
                >
                  ✕ Hủy (Ở lại làm bài)
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AuthGuard>
  );
}

export default function ExamTakingPage(props: Props) {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[500px]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-4 border-[#C81E45] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-bold text-gray-500">Đang chuẩn bị đề thi...</p>
          </div>
        </div>
      }
    >
      <ExamTakingPageContent {...props} />
    </Suspense>
  );
}

"use client";

import { useEffect, useMemo, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CurriculumBook } from "@/lib/repositories/types";
import {
  generateCurriculumFinalExam,
  getCurriculumExamPreview,
} from "@/lib/curriculumExamGenerator";
import {
  getCurriculumFinalExams,
  getCurriculumFinalResults,
  getSavedCurriculumFinalExam,
  hasExamProgress,
  saveCurriculumFinalExam,
} from "@/lib/examStorage";
import { ExamResult, StoredExam } from "@/types/exam";
import { useAuth } from "@/context/AuthContext";
import { useFinalExamOverrides } from "@/hooks/useFinalExamOverrides";

interface CurriculumFinalTestCardProps {
  book: CurriculumBook;
  bookPercentage: number;
  completedLessonsCount: number;
  totalLessonsCount: number;
  nextLessonHref?: string;
  nextLessonName?: string;
}

export default function CurriculumFinalTestCard({
  book,
  bookPercentage,
  completedLessonsCount,
  totalLessonsCount,
  nextLessonHref,
  nextLessonName,
}: CurriculumFinalTestCardProps) {
  const router = useRouter();
  const { user, isAuthenticated, openAuthModal } = useAuth();
  const { savingBookId, getBookFinalExamMode, setBookFinalExamMode } = useFinalExamOverrides();
  const isAdmin = Boolean(user?.isAdmin);

  const [savedExams, setSavedExams] = useState<StoredExam[]>([]);
  const [anySavedFinalExam, setAnySavedFinalExam] = useState<StoredExam | null>(null);
  const [results, setResults] = useState<ExamResult[]>([]);
  const [draftExists, setDraftExists] = useState(false);
  const [createdBanner, setCreatedBanner] = useState<{
    examId: string;
    title: string;
    questionCount: number;
    overwrotePrevious: boolean;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const preview = useMemo(() => getCurriculumExamPreview(book), [book]);
  const isCompleted100 = bookPercentage >= 100 && totalLessonsCount > 0;
  const adminAccessMode = getBookFinalExamMode(book.id);
  const isAdminOpened = adminAccessMode === "open";
  const isSavingMode = savingBookId === book.id;
  // Rule: 100% completion MUST always be unlocked; otherwise Admin can open early via "open" mode
  const isUnlocked = isCompleted100 || isAdminOpened;
  const remainingLessons = Math.max(0, totalLessonsCount - completedLessonsCount);

  const loadBookExams = useCallback(() => {
    const exams = getCurriculumFinalExams(book.id);
    const res = getCurriculumFinalResults(book.id);
    setSavedExams(exams);
    setAnySavedFinalExam(getSavedCurriculumFinalExam());
    setResults(res);
    setDraftExists(exams.length > 0 ? hasExamProgress(exams[0].id) : false);
  }, [book.id]);

  useEffect(() => {
    loadBookExams();
    setCreatedBanner(null);
    setErrorMessage(null);

    window.addEventListener("exams-updated", loadBookExams);
    window.addEventListener("exam-results-updated", loadBookExams);
    window.addEventListener("exam-progress-updated", loadBookExams);
    window.addEventListener("auth-state-changed", loadBookExams);
    window.addEventListener("storage", loadBookExams);
    return () => {
      window.removeEventListener("exams-updated", loadBookExams);
      window.removeEventListener("exam-results-updated", loadBookExams);
      window.removeEventListener("exam-progress-updated", loadBookExams);
      window.removeEventListener("auth-state-changed", loadBookExams);
      window.removeEventListener("storage", loadBookExams);
    };
  }, [loadBookExams]);

  if (!preview.canGenerate) {
    return null;
  }

  const latestExam = savedExams[0] || null;
  const bestResult = results.reduce<ExamResult | null>((best, cur) => {
    if (!best) return cur;
    if (cur.scorePercentage > best.scorePercentage) return cur;
    return best;
  }, null);
  const latestResult = results[0] || null;

  const createExamFromBook = (): { stored: StoredExam; overwrotePrevious: boolean } | null => {
    if (!isAuthenticated) {
      openAuthModal();
      return null;
    }
    if (!isUnlocked) return null;

    setErrorMessage(null);
    const overwrotePrevious = Boolean(getSavedCurriculumFinalExam());
    const examData = generateCurriculumFinalExam(book, {
      examNumber: 1,
    });
    if (!examData.questions || examData.questions.length === 0) {
      setErrorMessage("Giáo trình này chưa đủ dữ liệu để tạo đề kiểm tra cuối khóa.");
      return null;
    }
    const stored = saveCurriculumFinalExam(examData, book.id);
    loadBookExams();
    return { stored, overwrotePrevious };
  };

  const handleCreateAndTakeNow = () => {
    const created = createExamFromBook();
    if (created) {
      router.push(`/exam/${created.stored.id}`);
    }
  };

  const handleCreateAndSaveOnly = () => {
    const created = createExamFromBook();
    if (created) {
      setCreatedBanner({
        examId: created.stored.id,
        title: created.stored.data.meta.title,
        questionCount: created.stored.data.meta.totalQuestions,
        overwrotePrevious: created.overwrotePrevious,
      });
    }
  };

  const handleAdminModeChange = async (nextMode: "open" | "close") => {
    setErrorMessage(null);
    const res = await setBookFinalExamMode(book.id, nextMode);
    if (!res.success && res.error) {
      setErrorMessage(res.error);
    }
  };

  const sectionSummaryText = preview.sections
    .map((s) => `${s.japaneseName} (${s.questionCount} câu)`)
    .join(" · ");

  return (
    <section className="mt-8 pt-6 border-t border-[#EAECEF]">
      <div
        className={`rounded-2xl border p-5 sm:p-6 transition-colors ${
          isUnlocked
            ? "bg-gradient-to-br from-white via-[#FFFDFD] to-[#FFF4F6] border-[#FBD5DC]"
            : "bg-white border-[#EAECEF]"
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          {/* Left: Info & Structure */}
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
                <span className={isUnlocked ? "text-[#C81E45]" : "text-[#6B7280]"}>
                  Kiểm tra cuối khóa · Chuẩn JLPT {preview.level}
                </span>
                <span aria-hidden="true" className="text-[#D1D5DB]">
                  /
                </span>
                <span className={isUnlocked ? "text-emerald-700" : "text-[#6B7280]"}>
                  {isCompleted100
                    ? "Đã mở khóa"
                    : isAdminOpened
                      ? "Đang mở (Admin)"
                      : "Đang khóa"}
                </span>
              </div>

              {isAdmin && (
                <div className="inline-flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-[#6B7280] whitespace-nowrap">
                    Admin:
                  </span>
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F1F3F5] border border-[#E5E7EB]">
                    <button
                      type="button"
                      disabled={isSavingMode}
                      onClick={() => handleAdminModeChange("open")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                        adminAccessMode === "open"
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "text-[#4B5563] hover:text-[#111827]"
                      }`}
                      title="Mở cho học viên thi ngay cả khi chưa hoàn thành 100%"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      disabled={isSavingMode}
                      onClick={() => handleAdminModeChange("close")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                        adminAccessMode === "close"
                          ? "bg-[#111827] text-white shadow-xs"
                          : "text-[#4B5563] hover:text-[#111827]"
                      }`}
                      title="Khóa với học viên chưa hoàn thành 100% (học đủ 100% vẫn tự động mở)"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                  isUnlocked
                    ? "bg-[#C81E45] text-white"
                    : "bg-[#F3F4F6] text-[#6B7280]"
                }`}
                aria-hidden="true"
              >
                {isUnlocked ? (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M9 12.75L11.25 15 15 9.75M21 12c0 1.268-.63 2.39-1.593 3.068a3.745 3.745 0 01-1.043 3.296 3.745 3.745 0 01-3.296 1.043A3.745 3.745 0 0112 21c-1.268 0-2.39-.63-3.068-1.593a3.746 3.746 0 01-3.296-1.043 3.745 3.745 0 01-1.043-3.296A3.745 3.745 0 013 12c0-1.268.63-2.39 1.593-3.068a3.745 3.745 0 011.043-3.296 3.746 3.746 0 013.296-1.043A3.746 3.746 0 0112 3c1.268 0 2.39.63 3.068 1.593a3.746 3.746 0 013.296 1.043 3.746 3.746 0 011.043 3.296A3.745 3.745 0 0121 12z"
                    />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
                    />
                  </svg>
                )}
              </div>

              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-[#111827] leading-snug">
                  Tổng kiểm tra cuối giáo trình: {book.name}
                </h3>
                <p className="text-xs sm:text-[13px] text-[#4B5563] mt-1 leading-relaxed">
                  {isCompleted100
                    ? "Bạn đã hoàn thành 100% giáo trình. Tạo đề kiểm tra tổng hợp từ dữ liệu sách theo đúng cấu trúc Mondai JLPT để đánh giá năng lực và lưu vào Kho đề thi."
                    : isAdminOpened
                      ? "Quản trị viên đã mở quyền thi sớm cho giáo trình này — bạn có thể tạo đề và thi cuối khóa ngay cả khi chưa học xong 100% bài học."
                      : "Hoàn thành 100% toàn bộ bài học trong giáo trình này để mở khóa bài kiểm tra cuối khóa và chức năng tạo đề thi chuẩn JLPT."}
                </p>
              </div>
            </div>

            {/* Clean unboxed metadata row */}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6B7280] pt-1">
              <span className="font-semibold text-[#111827] tabular-nums">
                ~{preview.estimatedQuestions} câu hỏi
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{preview.estimatedMinutes} phút</span>
              <span aria-hidden="true">·</span>
              <span className="font-jp">{sectionSummaryText}</span>
            </div>

            {/* Progress bar when student has not reached 100% yet */}
            {!isCompleted100 && (
              <div className="pt-2 max-w-md space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#4B5563] font-medium">
                    {isAdminOpened
                      ? `Tiến độ giáo trình (${completedLessonsCount}/${totalLessonsCount} bài hoàn thành)`
                      : `Tiến độ mở khóa (${completedLessonsCount}/${totalLessonsCount} bài hoàn thành)`}
                  </span>
                  <span className="font-bold text-[#111827] tabular-nums">
                    {bookPercentage}% / 100%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#F1F3F5] overflow-hidden">
                  <div
                    className="h-full bg-[#C81E45] rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, bookPercentage)}%` }}
                  />
                </div>
                {!isAdminOpened && remainingLessons > 0 && (
                  <p className="text-[11px] text-[#6B7280]">
                    Còn {remainingLessons} bài cần hoàn thành (từ vựng, ngữ pháp, Kanji, bài tập) để mở khóa bài thi.
                  </p>
                )}
                {isAdmin && (
                  <p className="text-[11px] text-[#6B7280]">
                    {adminAccessMode === "open"
                      ? "Đang ở chế độ Open: mọi học viên đều thi được ngay. Học viên đạt 100% luôn tự động mở."
                      : "Đang ở chế độ Close: chỉ học viên hoàn thành 100% mới mở khóa được bài thi."}
                  </p>
                )}
              </div>
            )}

            {/* Unlocked history stats */}
            {isUnlocked && (bestResult || savedExams.length > 0) && (
              <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4B5563]">
                {bestResult && (
                  <>
                    <span>
                      Điểm cao nhất:{" "}
                      <strong
                        className={
                          bestResult.passed ? "text-emerald-700" : "text-[#C81E45]"
                        }
                      >
                        {bestResult.correctCount}/{bestResult.totalQuestions} ({bestResult.scorePercentage}% ·{" "}
                        {bestResult.passed ? "Đạt" : "Chưa đạt"})
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{results.length} lượt thi</span>
                  </>
                )}
                {savedExams.length > 0 && (
                  <>
                    {bestResult && <span aria-hidden="true">·</span>}
                    <span>
                      Đang lưu <strong className="text-[#111827]">1</strong> đề trong Kho đề thi
                    </span>
                  </>
                )}
                {latestResult && (
                  <>
                    <span aria-hidden="true">·</span>
                    <Link
                      href={`/exam/result/${latestResult.id}`}
                      className="font-semibold text-[#C81E45] hover:underline"
                    >
                      Xem kết quả gần nhất →
                    </Link>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Right: Action Controls */}
          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-stretch gap-2.5 shrink-0 lg:min-w-[240px]">
            {!isUnlocked ? (
              <>
                <button
                  type="button"
                  disabled
                  className="px-4 py-2.5 rounded-xl bg-[#F3F4F6] text-[#9CA3AF] border border-[#E5E7EB] text-xs sm:text-sm font-bold cursor-not-allowed text-center"
                >
                  🔒 Đạt 100% để mở khóa
                </button>
                {nextLessonHref && (
                  <Link
                    href={nextLessonHref}
                    className="px-4 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs sm:text-sm font-bold text-center transition-colors"
                  >
                    Học tiếp{nextLessonName ? `: ${nextLessonName.split(":")[0]}` : ""} →
                  </Link>
                )}
              </>
            ) : (
              <>
                {latestExam ? (
                  <>
                    <button
                      type="button"
                      onClick={() => router.push(`/exam/${latestExam.id}`)}
                      className="px-4 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer text-center"
                    >
                      {draftExists ? "Tiếp tục bài thi đang làm →" : "Thi lại đề đã tạo →"}
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateAndTakeNow}
                      className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] text-xs sm:text-sm font-bold transition-colors cursor-pointer text-center"
                      title="Tạo đề mới sẽ ghi đè đề đã lưu trước đó"
                    >
                      Tạo đề mới & Thi ngay
                    </button>
                    <div className="flex items-center justify-between gap-3 pt-0.5 text-xs">
                      <button
                        type="button"
                        onClick={handleCreateAndSaveOnly}
                        className="font-semibold text-[#4B5563] hover:text-[#C81E45] transition-colors cursor-pointer"
                        title="Mỗi tài khoản chỉ lưu tối đa 1 đề — tạo mới sẽ ghi đè đề cũ"
                      >
                        + Tạo mới (ghi đè đề cũ)
                      </button>
                      <Link
                        href={`/exam?level=${preview.level}`}
                        className="font-semibold text-[#C81E45] hover:underline"
                      >
                        Kho đề thi →
                      </Link>
                    </div>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleCreateAndTakeNow}
                      className="px-4 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer text-center"
                    >
                      Tạo đề & Thi cuối khóa →
                    </button>
                    <button
                      type="button"
                      onClick={handleCreateAndSaveOnly}
                      className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#FFF1F3] text-[#374151] hover:text-[#C81E45] border border-[#E5E7EB] hover:border-[#FBD5DC] text-xs sm:text-sm font-semibold transition-colors cursor-pointer text-center"
                      title="Mỗi tài khoản chỉ lưu tối đa 1 đề — lưu tiếp sẽ ghi đè đề trước đó"
                    >
                      {anySavedFinalExam
                        ? "Tạo đề & Lưu (ghi đè đề cũ)"
                        : "Tạo đề & Lưu vào Kho đề thi"}
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* Inline confirmation when user chooses "Tạo đề & Lưu vào Kho đề thi" */}
        {createdBanner && (
          <div className="mt-4 pt-3.5 border-t border-[#FBD5DC]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <p className="text-emerald-800 font-medium">
              Đã tạo đề <strong>{createdBanner.title}</strong> ({createdBanner.questionCount} câu chuẩn JLPT {preview.level}) và lưu vào Kho đề thi
              {createdBanner.overwrotePrevious ? " (đã ghi đè đề lưu trước đó)." : " (tối đa 1 đề)."}
            </p>
            <div className="flex items-center gap-3 shrink-0">
              <Link
                href={`/exam/${createdBanner.examId}`}
                className="font-bold text-[#C81E45] hover:underline"
              >
                Vào thi ngay →
              </Link>
              <Link
                href={`/exam?level=${preview.level}`}
                className="font-semibold text-[#4B5563] hover:text-[#111827] hover:underline"
              >
                Mở Kho đề thi
              </Link>
            </div>
          </div>
        )}

        {errorMessage && (
          <p className="mt-3 text-xs font-medium text-rose-600">{errorMessage}</p>
        )}
      </div>
    </section>
  );
}

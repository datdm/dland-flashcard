import { StoredExam, ExamData, ExamProgress, ExamResult, SectionResult } from "@/types/exam";
import { autoSync, checkAuthStatus } from "./syncService";

// Built-in exams
import n2Exam2025 from "@/data/exams/jlpt-n2-2025-07.json";
import n2Exam2022 from "@/data/exams/jlpt-n2-2022-07.json";
import n2Exam2022_12 from "@/data/exams/jlpt-n2-2022-12.json";

const STORAGE_KEYS = {
  CUSTOM_EXAMS: "dland_custom_exams",
  RESULTS: "dland_exam_results",
  PROGRESS_PREFIX: "dland_exam_progress_",
  PRACTICE_HISTORY: "flashcash-practice-history",
};

export const BUILTIN_EXAMS: StoredExam[] = [
  {
    id: "jlpt-n2-2025-07",
    uploadedAt: "2025-07-01T00:00:00Z",
    data: n2Exam2025 as unknown as ExamData,
    isBuiltin: true,
  },
  {
    id: "jlpt-n2-2022-12",
    uploadedAt: "2022-12-01T00:00:00Z",
    data: n2Exam2022_12 as unknown as ExamData,
    isBuiltin: true,
  },
  {
    id: "jlpt-n2-2022-07",
    uploadedAt: "2022-07-01T00:00:00Z",
    data: n2Exam2022 as unknown as ExamData,
    isBuiltin: true,
  },
];

function isUserSavedFinalExam(exam: StoredExam): boolean {
  return (
    exam?.data?.meta?.sourceType === "curriculum_final" ||
    Boolean(exam?.id && exam.id.startsWith("curriculum-final-"))
  );
}

function getSafeBookId(bookId: string): string {
  return bookId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "book";
}

function enforceSingleSavedFinalExam(customExams: StoredExam[]): StoredExam[] {
  let keptFinal: StoredExam | null = null;
  const nonFinal: StoredExam[] = [];

  for (const exam of customExams) {
    if (isUserSavedFinalExam(exam)) {
      if (
        !keptFinal ||
        Date.parse(exam.uploadedAt || "0") > Date.parse(keptFinal.uploadedAt || "0")
      ) {
        keptFinal = exam;
      }
    } else {
      nonFinal.push(exam);
    }
  }

  return keptFinal ? [keptFinal, ...nonFinal] : nonFinal;
}

// Get all available exams (builtin + custom uploaded for logged-in user)
export function getAllExams(): StoredExam[] {
  if (typeof window === "undefined" || !checkAuthStatus()) return BUILTIN_EXAMS;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CUSTOM_EXAMS);
    const customExams: StoredExam[] = raw ? JSON.parse(raw) : [];
    return [...BUILTIN_EXAMS, ...enforceSingleSavedFinalExam(customExams)];
  } catch {
    return BUILTIN_EXAMS;
  }
}

// Get specific exam by ID
export function getExamById(id: string): StoredExam | null {
  const all = getAllExams();
  return all.find((e) => e.id === id) || null;
}

// Get the user's single currently saved curriculum final exam (across all books)
export function getSavedCurriculumFinalExam(): StoredExam | null {
  const all = getAllExams();
  return all.find((e) => isUserSavedFinalExam(e)) || null;
}

// Save custom exam (uploaded via JSON by Admin)
export function saveCustomExam(examData: ExamData): StoredExam {
  const id = `custom-exam-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const normalizedData: ExamData = {
    ...examData,
    meta: {
      ...examData.meta,
      sourceType: examData.meta?.sourceType || "upload",
    },
  };
  const stored: StoredExam = {
    id,
    uploadedAt: new Date().toISOString(),
    data: normalizedData,
    isBuiltin: false,
  };

  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CUSTOM_EXAMS);
      const custom: StoredExam[] = raw ? JSON.parse(raw) : [];
      custom.unshift(stored);
      localStorage.setItem(STORAGE_KEYS.CUSTOM_EXAMS, JSON.stringify(custom));
      window.dispatchEvent(new CustomEvent("exams-updated"));
      autoSync(STORAGE_KEYS.CUSTOM_EXAMS);
    } catch (e) {
      console.error("Save custom exam error:", e);
    }
  }

  return stored;
}

// Save a generated end-of-curriculum final exam (max 1 saved exam per user; overwrites previous saved exam)
export function saveCurriculumFinalExam(examData: ExamData, bookId: string): StoredExam {
  const safeBookId = getSafeBookId(bookId);
  const id = `curriculum-final-${safeBookId}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const stored: StoredExam = {
    id,
    uploadedAt: new Date().toISOString(),
    data: examData,
    isBuiltin: false,
  };

  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CUSTOM_EXAMS);
      const custom: StoredExam[] = raw ? JSON.parse(raw) : [];
      const previousFinalExams = custom.filter((e) => isUserSavedFinalExam(e));
      const nonFinalExams = custom.filter((e) => !isUserSavedFinalExam(e));

      // Clear draft progress of any overwritten saved final exams
      previousFinalExams.forEach((oldExam) => clearExamProgress(oldExam.id));

      const nextCustom = [stored, ...nonFinalExams];
      localStorage.setItem(STORAGE_KEYS.CUSTOM_EXAMS, JSON.stringify(nextCustom));
      window.dispatchEvent(new CustomEvent("exams-updated"));
      autoSync(STORAGE_KEYS.CUSTOM_EXAMS);
    } catch (e) {
      console.error("Save curriculum final exam error:", e);
    }
  }

  return stored;
}

// Get all generated final exams belonging to a specific curriculum book (newest first)
export function getCurriculumFinalExams(bookId: string): StoredExam[] {
  const all = getAllExams();
  return all
    .filter(
      (e) =>
        isUserSavedFinalExam(e) &&
        e.data?.meta?.sourceBookId === bookId
    )
    .sort((a, b) => Date.parse(b.uploadedAt || "0") - Date.parse(a.uploadedAt || "0"));
}

// Get all exam results across all final exams generated for a specific curriculum book
export function getCurriculumFinalResults(bookId: string): ExamResult[] {
  const finalExams = getCurriculumFinalExams(bookId);
  const examIdSet = new Set(finalExams.map((e) => e.id));
  const idPrefix = `curriculum-final-${getSafeBookId(bookId)}-`;
  return getAllResults()
    .filter((r) => examIdSet.has(r.examId) || r.examId.startsWith(idPrefix))
    .sort((a, b) => Date.parse(b.finishedAt || "0") - Date.parse(a.finishedAt || "0"));
}

// Delete custom exam
export function deleteCustomExam(id: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CUSTOM_EXAMS);
    const custom: StoredExam[] = raw ? JSON.parse(raw) : [];
    const filtered = custom.filter((e) => e.id !== id);
    localStorage.setItem(STORAGE_KEYS.CUSTOM_EXAMS, JSON.stringify(filtered));
    window.dispatchEvent(new CustomEvent("exams-updated"));
    autoSync(STORAGE_KEYS.CUSTOM_EXAMS);
    return true;
  } catch {
    return false;
  }
}

// Progress during exam taking (scoped to logged-in user)
export function getExamProgress(examId: string): ExamProgress | null {
  if (typeof window === "undefined" || !checkAuthStatus()) return null;
  try {
    const raw = localStorage.getItem(`${STORAGE_KEYS.PROGRESS_PREFIX}${examId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function hasExamProgress(examId: string): boolean {
  const progress = getExamProgress(examId);
  if (!progress) return false;
  const hasAnswers = Object.keys(progress.answers || {}).length > 0;
  return hasAnswers && progress.timeRemaining > 0;
}

export function saveExamProgress(progress: ExamProgress): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      `${STORAGE_KEYS.PROGRESS_PREFIX}${progress.examId}`,
      JSON.stringify(progress)
    );
    window.dispatchEvent(new CustomEvent("exam-progress-updated", { detail: { examId: progress.examId } }));
  } catch {}
}

export function clearExamProgress(examId: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(`${STORAGE_KEYS.PROGRESS_PREFIX}${examId}`);
    window.dispatchEvent(new CustomEvent("exam-progress-updated", { detail: { examId } }));
  } catch {}
}

// Exam Results (scoped to logged-in user)
export function getAllResults(): ExamResult[] {
  if (typeof window === "undefined" || !checkAuthStatus()) return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.RESULTS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function getResultById(id: string): ExamResult | null {
  const list = getAllResults();
  return list.find((r) => r.id === id) || null;
}

export function saveExamResult(result: ExamResult): void {
  if (typeof window === "undefined") return;
  try {
    const list = getAllResults();
    list.unshift(result);
    localStorage.setItem(STORAGE_KEYS.RESULTS, JSON.stringify(list.slice(0, 100)));

    // Also record into global practice-history for timeline & streak
    const pracRaw = localStorage.getItem(STORAGE_KEYS.PRACTICE_HISTORY);
    const pracList = pracRaw ? JSON.parse(pracRaw) : [];
    const pracEntry = {
      id: `exam-${result.id}`,
      type: "jlpt_exam",
      typeName: `Thi thử JLPT ${result.level}`,
      topic: result.examTitle,
      lang: "ja",
      score: result.scorePercentage,
      correctCount: result.correctCount,
      totalQuestions: result.totalQuestions,
      completedAt: result.finishedAt,
      timeTaken: result.timeTaken,
      passed: result.passed,
    };
    pracList.unshift(pracEntry);
    localStorage.setItem(STORAGE_KEYS.PRACTICE_HISTORY, JSON.stringify(pracList.slice(0, 150)));

    window.dispatchEvent(new CustomEvent("practice-history-updated"));
    window.dispatchEvent(new CustomEvent("exam-results-updated"));
    autoSync([STORAGE_KEYS.RESULTS, STORAGE_KEYS.PRACTICE_HISTORY]);
  } catch (e) {
    console.error("Failed to save exam result:", e);
  }
}

export function getResultsByExamId(examId: string): ExamResult[] {
  const list = getAllResults();
  return list.filter((r) => r.examId === examId);
}

export function deleteExamResult(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const list = getAllResults();
    const updated = list.filter((r) => r.id !== id);
    localStorage.setItem(STORAGE_KEYS.RESULTS, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent("exam-results-updated"));
    autoSync(STORAGE_KEYS.RESULTS);
  } catch (e) {
    console.error("Failed to delete exam result:", e);
  }
}

export function generateExamId(): string {
  return `res-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
}

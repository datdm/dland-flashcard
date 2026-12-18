import type { DetailedLesson } from "@/lib/repositories/types";
import type { GrammarProgressMap, ProgressMap } from "@/types";
import type { KanjiProgressMap } from "@/hooks/useKanjiProgress";
import type { ExerciseProgressMap } from "@/hooks/useExerciseProgress";

export type LessonProgressStatus = "completed" | "in_progress" | "not_started";

export interface LessonProgressSummary {
  vocabCount: number;
  grammarCount: number;
  kanjiCount: number;
  learnedVocabCount: number;
  learnedGrammarCount: number;
  learnedKanjiCount: number;
  hasExerciseSection: boolean;
  isExercisePassed: boolean;
  exerciseQuestionCount: number;
  exerciseCorrectCount: number;
  hasReadingSection: boolean;
  isReadingPassed: boolean;
  readingQuestionCount: number;
  readingCorrectCount: number;
  hasTestSection: boolean;
  isTestPassed: boolean;
  testQuestionCount: number;
  testCorrectCount: number;
  totalItems: number;
  totalLearned: number;
  percentage: number;
  status: LessonProgressStatus;
  isAllComplete: boolean;
  isVocabComplete: boolean;
  isGrammarComplete: boolean;
  isKanjiComplete: boolean;
}

export interface LessonsCollectionStats {
  totalItems: number;
  learnedItems: number;
  percentage: number;
  totalLessons: number;
  completedLessons: number;
  totalVocab: number;
  learnedVocab: number;
  totalGrammar: number;
  learnedGrammar: number;
  totalKanji: number;
  learnedKanji: number;
  totalExercises: number;
  passedExercises: number;
  totalTests: number;
  passedTests: number;
}

/**
 * Single source of truth for computing progress of a single curriculum lesson,
 * including Vocabulary, Grammar, Kanji, and the Quick Exercise ("Bài tập nhanh").
 * Used consistently across Curriculum List (/curriculum), Lesson Detail (/curriculum/[id]),
 * and Home Dashboard (/).
 */
export function computeLessonProgress(
  lesson:
    | Pick<DetailedLesson, "id" | "vocabulary" | "grammarPoints" | "kanjiItems" | "exercises">
    | null
    | undefined,
  vocabProgress: ProgressMap,
  grammarProgress: GrammarProgressMap,
  kanjiProgress: KanjiProgressMap,
  exerciseProgress: ExerciseProgressMap = {}
): LessonProgressSummary {
  const vocabList = lesson?.vocabulary || [];
  const grammarList = lesson?.grammarPoints || [];
  const kanjiList = lesson?.kanjiItems || [];

  const vocabCount = vocabList.length;
  const grammarCount = grammarList.length;
  const kanjiCount = kanjiList.length;

  const learnedVocabCount = vocabList.filter((v) => Boolean(vocabProgress[v.id]?.learned)).length;
  const learnedGrammarCount = grammarList.filter((g) => Boolean(grammarProgress[g.id]?.learned)).length;
  const learnedKanjiCount = kanjiList.filter((k) => Boolean(kanjiProgress[k.id]?.learned)).length;

  const exProg = lesson?.id ? exerciseProgress[lesson.id] : undefined;

  const allExplicitExercises = lesson?.exercises || [];
  const readingExercises = allExplicitExercises.filter((e) => e.type === "reading");
  const nonReadingExercises = allExplicitExercises.filter((e) => e.type !== "reading");

  const hasExplicitNonReading = nonReadingExercises.length > 0;
  const hasExerciseSection = vocabCount > 0 || grammarCount > 0 || hasExplicitNonReading;
  const exerciseQuestionCount = hasExerciseSection
    ? hasExplicitNonReading
      ? nonReadingExercises.length
      : exProg?.totalCount || Math.min(5, vocabCount) + Math.min(4, grammarCount)
    : 0;
  // Require 100% accuracy to count exercise as passed
  const isExercisePassed = hasExerciseSection
    ? exProg?.correctCount !== undefined && exProg?.totalCount !== undefined && exProg.totalCount > 0
      ? exProg.correctCount >= exProg.totalCount
      : Boolean(exProg?.passed)
    : false;
  const exerciseCorrectCount = hasExerciseSection
    ? exProg?.correctCount !== undefined
      ? Math.min(exProg.correctCount, exerciseQuestionCount)
      : isExercisePassed
      ? exerciseQuestionCount
      : 0
    : 0;

  const hasReadingSection = readingExercises.length > 0;
  const readingQuestionCount = readingExercises.length;
  const passedReadingIdSet = new Set(exProg?.readingPassedIds || []);
  const passedReadingByIdCount = hasReadingSection
    ? readingExercises.filter((e) => passedReadingIdSet.has(e.id)).length
    : 0;
  const isReadingPassed = hasReadingSection
    ? passedReadingByIdCount >= readingQuestionCount ||
      (exProg?.readingCorrectCount !== undefined &&
      exProg?.readingTotalCount !== undefined &&
      exProg.readingTotalCount > 0
        ? exProg.readingCorrectCount >= exProg.readingTotalCount
        : Boolean(exProg?.readingPassed))
    : false;
  const readingCorrectCount = hasReadingSection
    ? isReadingPassed
      ? readingQuestionCount
      : Math.min(
          readingQuestionCount,
          Math.max(passedReadingByIdCount, exProg?.readingCorrectCount || 0)
        )
    : 0;

  const hasTestSection = vocabCount > 0 || grammarCount > 0;
  const isTestPassed = Boolean(exProg?.testPassed);
  const isMinnaN5N4 = Boolean(
    lesson?.id && (lesson.id.startsWith("minna-n5-") || lesson.id.startsWith("minna-n4-"))
  );
  const testQuestionCount = hasTestSection
    ? exProg?.testTotalCount ||
      (isMinnaN5N4 ? 20 : Math.min(8, vocabCount) + Math.min(6, grammarCount))
    : 0;
  const testCorrectCount = hasTestSection
    ? exProg?.testCorrectCount !== undefined
      ? Math.min(exProg.testCorrectCount, testQuestionCount)
      : isTestPassed
      ? testQuestionCount
      : 0
    : 0;

  const totalItems =
    vocabCount +
    grammarCount +
    kanjiCount +
    readingQuestionCount +
    exerciseQuestionCount +
    testQuestionCount;
  const totalLearned =
    learnedVocabCount +
    learnedGrammarCount +
    learnedKanjiCount +
    readingCorrectCount +
    exerciseCorrectCount +
    testCorrectCount;

  const isVocabComplete = vocabCount === 0 || learnedVocabCount >= vocabCount;
  const isGrammarComplete = grammarCount === 0 || learnedGrammarCount >= grammarCount;
  const isKanjiComplete = kanjiCount === 0 || learnedKanjiCount >= kanjiCount;
  const isAllComplete =
    totalItems > 0 &&
    isVocabComplete &&
    isGrammarComplete &&
    isKanjiComplete &&
    (!hasReadingSection || isReadingPassed) &&
    (!hasExerciseSection || isExercisePassed) &&
    (!hasTestSection || isTestPassed);

  let percentage = 0;
  if (totalItems > 0) {
    if (isAllComplete) {
      percentage = 100;
    } else if (totalLearned > 0) {
      percentage = Math.max(1, Math.min(99, Math.round((totalLearned / totalItems) * 100)));
    }
  }

  const status: LessonProgressStatus = isAllComplete
    ? "completed"
    : totalLearned > 0
    ? "in_progress"
    : "not_started";

  return {
    vocabCount,
    grammarCount,
    kanjiCount,
    learnedVocabCount,
    learnedGrammarCount,
    learnedKanjiCount,
    hasExerciseSection,
    isExercisePassed,
    exerciseQuestionCount,
    exerciseCorrectCount,
    hasReadingSection,
    isReadingPassed,
    readingQuestionCount,
    readingCorrectCount,
    hasTestSection,
    isTestPassed,
    testQuestionCount,
    testCorrectCount,
    totalItems,
    totalLearned,
    percentage,
    status,
    isAllComplete,
    isVocabComplete,
    isGrammarComplete,
    isKanjiComplete,
  };
}

/**
 * Computes aggregated progress statistics across a list of curriculum lessons.
 */
export function computeLessonsCollectionStats(
  lessons: DetailedLesson[],
  vocabProgress: ProgressMap,
  grammarProgress: GrammarProgressMap,
  kanjiProgress: KanjiProgressMap,
  exerciseProgress: ExerciseProgressMap = {}
): LessonsCollectionStats {
  let totalVocab = 0;
  let learnedVocab = 0;
  let totalGrammar = 0;
  let learnedGrammar = 0;
  let totalKanji = 0;
  let learnedKanji = 0;
  let totalExercises = 0;
  let passedExercises = 0;
  let totalTests = 0;
  let passedTests = 0;
  let totalItems = 0;
  let learnedItems = 0;
  let completedLessons = 0;

  for (const lesson of lessons) {
    const summary = computeLessonProgress(
      lesson,
      vocabProgress,
      grammarProgress,
      kanjiProgress,
      exerciseProgress
    );
    totalVocab += summary.vocabCount;
    learnedVocab += summary.learnedVocabCount;
    totalGrammar += summary.grammarCount;
    learnedGrammar += summary.learnedGrammarCount;
    totalKanji += summary.kanjiCount;
    learnedKanji += summary.learnedKanjiCount;
    totalItems += summary.totalItems;
    learnedItems += summary.totalLearned;
    if (summary.hasExerciseSection) {
      totalExercises++;
      if (summary.isExercisePassed) passedExercises++;
    }
    if (summary.hasTestSection) {
      totalTests++;
      if (summary.isTestPassed) passedTests++;
    }
    if (summary.isAllComplete) {
      completedLessons++;
    }
  }

  let percentage = 0;
  if (totalItems > 0) {
    if (learnedItems >= totalItems) {
      percentage = 100;
    } else if (learnedItems > 0) {
      percentage = Math.max(1, Math.min(99, Math.round((learnedItems / totalItems) * 100)));
    }
  }

  return {
    totalItems,
    learnedItems,
    percentage,
    totalLessons: lessons.length,
    completedLessons,
    totalVocab,
    learnedVocab,
    totalGrammar,
    learnedGrammar,
    totalKanji,
    learnedKanji,
    totalExercises,
    passedExercises,
    totalTests,
    passedTests,
  };
}

import type { DetailedLesson } from "@/lib/repositories/types";
import type { GrammarProgressMap, ProgressMap } from "@/types";
import type { KanjiProgressMap } from "@/hooks/useKanjiProgress";

export type LessonProgressStatus = "completed" | "in_progress" | "not_started";

export interface LessonProgressSummary {
  vocabCount: number;
  grammarCount: number;
  kanjiCount: number;
  learnedVocabCount: number;
  learnedGrammarCount: number;
  learnedKanjiCount: number;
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
}

/**
 * Single source of truth for computing progress of a single curriculum lesson.
 * Used consistently across Curriculum List (/curriculum), Lesson Detail (/curriculum/[id]),
 * and Home Dashboard (/).
 */
export function computeLessonProgress(
  lesson: Pick<DetailedLesson, "vocabulary" | "grammarPoints" | "kanjiItems"> | null | undefined,
  vocabProgress: ProgressMap,
  grammarProgress: GrammarProgressMap,
  kanjiProgress: KanjiProgressMap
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

  const totalItems = vocabCount + grammarCount + kanjiCount;
  const totalLearned = learnedVocabCount + learnedGrammarCount + learnedKanjiCount;

  const isVocabComplete = vocabCount === 0 || learnedVocabCount >= vocabCount;
  const isGrammarComplete = grammarCount === 0 || learnedGrammarCount >= grammarCount;
  const isKanjiComplete = kanjiCount === 0 || learnedKanjiCount >= kanjiCount;
  const isAllComplete = totalItems > 0 && totalLearned >= totalItems;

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
  kanjiProgress: KanjiProgressMap
): LessonsCollectionStats {
  let totalVocab = 0;
  let learnedVocab = 0;
  let totalGrammar = 0;
  let learnedGrammar = 0;
  let totalKanji = 0;
  let learnedKanji = 0;
  let completedLessons = 0;

  for (const lesson of lessons) {
    const summary = computeLessonProgress(lesson, vocabProgress, grammarProgress, kanjiProgress);
    totalVocab += summary.vocabCount;
    learnedVocab += summary.learnedVocabCount;
    totalGrammar += summary.grammarCount;
    learnedGrammar += summary.learnedGrammarCount;
    totalKanji += summary.kanjiCount;
    learnedKanji += summary.learnedKanjiCount;
    if (summary.isAllComplete) {
      completedLessons++;
    }
  }

  const totalItems = totalVocab + totalGrammar + totalKanji;
  const learnedItems = learnedVocab + learnedGrammar + learnedKanji;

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
  };
}

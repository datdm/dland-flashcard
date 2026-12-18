"use client";

import { useState, useEffect, useCallback } from "react";
import { getItem, setItem, StorageKeys, updateStreak } from "@/lib/storage";
import { autoSync, checkAuthStatus, loadProgressFromServer } from "@/lib/syncService";

export interface ExerciseProgress {
  passed: boolean;
  passedAt?: string;
  correctCount?: number;
  totalCount?: number;
  readingPassed?: boolean;
  readingPassedAt?: string;
  readingCorrectCount?: number;
  readingTotalCount?: number;
  readingPassedIds?: string[];
  testPassed?: boolean;
  testPassedAt?: string;
  testBestScore?: number;
  testCorrectCount?: number;
  testTotalCount?: number;
}

export type ExerciseProgressMap = Record<string, ExerciseProgress>;

const LEGACY_PREFIX = "flashcash-exercise-passed-";
const LEGACY_TEST_PREFIX = "flashcash-lesson-test-best-";

function readExerciseProgressFromStorage(): ExerciseProgressMap {
  if (typeof window === "undefined" || !checkAuthStatus()) return {};

  const stored = getItem<ExerciseProgressMap>(StorageKeys.EXERCISE_PROGRESS);
  const merged: ExerciseProgressMap =
    stored && typeof stored === "object" ? { ...stored } : {};

  // Backward compatibility: merge legacy per-lesson keys `flashcash-exercise-passed-${lessonId}`
  let migrated = false;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(LEGACY_PREFIX)) {
        const lessonId = key.slice(LEGACY_PREFIX.length);
        if (lessonId && localStorage.getItem(key) === "true" && !merged[lessonId]?.passed) {
          merged[lessonId] = { ...merged[lessonId], passed: true };
          migrated = true;
        }
      } else if (key && key.startsWith(LEGACY_TEST_PREFIX)) {
        const lessonId = key.slice(LEGACY_TEST_PREFIX.length);
        const score = Number(localStorage.getItem(key) || 0);
        if (lessonId && score >= 100 && !merged[lessonId]?.testPassed) {
          merged[lessonId] = {
            ...merged[lessonId],
            passed: Boolean(merged[lessonId]?.passed),
            testPassed: true,
            testBestScore: 100,
          };
          migrated = true;
        }
      }
    }
    if (migrated) {
      setItem(StorageKeys.EXERCISE_PROGRESS, merged);
    }
  } catch {
    // ignore storage iteration errors
  }

  return merged;
}

export function useExerciseProgress() {
  const [progress, setProgress] = useState<ExerciseProgressMap>(() =>
    readExerciseProgressFromStorage()
  );

  const reloadProgress = useCallback(() => {
    setProgress(readExerciseProgressFromStorage());
  }, []);

  const syncExerciseProgress = useCallback(async () => {
    reloadProgress();
    if (checkAuthStatus()) {
      try {
        const serverData = await loadProgressFromServer();
        const serverExercise = serverData?.exercise;
        if (serverExercise && typeof serverExercise === "object") {
          const localMap = readExerciseProgressFromStorage();
          const serverMap = serverExercise as ExerciseProgressMap;
          // Merge so any locally passed exercises / reading passages not yet synced aren't lost
          const merged: ExerciseProgressMap = {
            ...localMap,
            ...serverMap,
          };
          for (const lessonId of Object.keys(localMap)) {
            const localRec = localMap[lessonId];
            const serverRec = serverMap[lessonId];
            if (localRec && serverRec) {
              const unionReadingIds = Array.from(
                new Set([
                  ...(localRec.readingPassedIds || []),
                  ...(serverRec.readingPassedIds || []),
                ])
              );
              merged[lessonId] = {
                ...localRec,
                ...serverRec,
                passed: Boolean(localRec.passed || serverRec.passed),
                readingPassed: Boolean(localRec.readingPassed || serverRec.readingPassed),
                readingCorrectCount: Math.max(
                  localRec.readingCorrectCount || 0,
                  serverRec.readingCorrectCount || 0,
                  unionReadingIds.length
                ),
                readingTotalCount: serverRec.readingTotalCount || localRec.readingTotalCount,
                readingPassedIds: unionReadingIds.length > 0 ? unionReadingIds : undefined,
                testPassed: Boolean(localRec.testPassed || serverRec.testPassed),
              };
            }
          }
          setProgress(merged);
          setItem(StorageKeys.EXERCISE_PROGRESS, merged);
        }
      } catch (error) {
        console.error("Failed to load exercise progress from server:", error);
      }
    }
  }, [reloadProgress]);

  useEffect(() => {
    syncExerciseProgress();

    window.addEventListener("progress-updated", reloadProgress);
    window.addEventListener("auth-state-changed", syncExerciseProgress);
    window.addEventListener("storage", reloadProgress);
    return () => {
      window.removeEventListener("progress-updated", reloadProgress);
      window.removeEventListener("auth-state-changed", syncExerciseProgress);
      window.removeEventListener("storage", reloadProgress);
    };
  }, [reloadProgress, syncExerciseProgress]);

  const markExercisePassed = useCallback((lessonId: string) => {
    if (!lessonId) return;
    const now = new Date().toISOString();
    setProgress((prev) => {
      const base = readExerciseProgressFromStorage();
      const updated: ExerciseProgressMap = {
        ...prev,
        ...base,
        [lessonId]: {
          ...base[lessonId],
          passed: true,
          passedAt: now,
        },
      };
      setItem(StorageKeys.EXERCISE_PROGRESS, updated);
      if (typeof window !== "undefined") {
        localStorage.setItem(`${LEGACY_PREFIX}${lessonId}`, "true");
        window.dispatchEvent(new Event("progress-updated"));
      }
      updateStreak();
      autoSync(StorageKeys.EXERCISE_PROGRESS);
      return updated;
    });
  }, []);

  const markTestPassed = useCallback((lessonId: string, bestScore: number = 100) => {
    if (!lessonId || bestScore < 100) return;
    const now = new Date().toISOString();
    setProgress((prev) => {
      const base = readExerciseProgressFromStorage();
      const existing = base[lessonId] || prev[lessonId];
      const updated: ExerciseProgressMap = {
        ...prev,
        ...base,
        [lessonId]: {
          ...existing,
          passed: Boolean(existing?.passed),
          testPassed: true,
          testPassedAt: now,
          testBestScore: Math.max(bestScore, existing?.testBestScore || 0),
        },
      };
      setItem(StorageKeys.EXERCISE_PROGRESS, updated);
      if (typeof window !== "undefined") {
        localStorage.setItem(`${LEGACY_TEST_PREFIX}${lessonId}`, String(bestScore));
        window.dispatchEvent(new Event("progress-updated"));
      }
      updateStreak();
      autoSync(StorageKeys.EXERCISE_PROGRESS);
      return updated;
    });
  }, []);

  const recordExerciseResult = useCallback(
    (lessonId: string, correct: number, total: number, _passed?: boolean) => {
      if (!lessonId || total <= 0) return;
      const now = new Date().toISOString();
      // Require 100% accuracy to pass curriculum exercises
      const passed = correct === total;
      setProgress((prev) => {
        const base = readExerciseProgressFromStorage();
        const existing = base[lessonId] || prev[lessonId];
        const existingWasPerfect =
          Boolean(existing?.passed) &&
          (existing?.correctCount === undefined ||
            existing?.totalCount === undefined ||
            existing.correctCount >= existing.totalCount);
        const nextPassed = existingWasPerfect || passed;
        const nextCorrect = Math.max(correct, existing?.correctCount || 0);
        const updated: ExerciseProgressMap = {
          ...prev,
          ...base,
          [lessonId]: {
            ...existing,
            passed: nextPassed,
            passedAt: passed ? now : existingWasPerfect ? existing?.passedAt : undefined,
            correctCount: Math.min(nextCorrect, total),
            totalCount: total,
          },
        };
        setItem(StorageKeys.EXERCISE_PROGRESS, updated);
        if (typeof window !== "undefined") {
          if (nextPassed) localStorage.setItem(`${LEGACY_PREFIX}${lessonId}`, "true");
          else localStorage.removeItem(`${LEGACY_PREFIX}${lessonId}`);
          window.dispatchEvent(new Event("progress-updated"));
        }
        if (passed) updateStreak();
        autoSync(StorageKeys.EXERCISE_PROGRESS);
        return updated;
      });
    },
    []
  );

  const recordTestResult = useCallback(
    (lessonId: string, correct: number, total: number) => {
      if (!lessonId || total <= 0) return;
      const now = new Date().toISOString();
      const pct = Math.round((correct / total) * 100);
      const passed = correct === total;
      setProgress((prev) => {
        const base = readExerciseProgressFromStorage();
        const existing = base[lessonId] || prev[lessonId];
        const nextTestPassed = Boolean(existing?.testPassed) || passed;
        const nextTestCorrect = Math.max(correct, existing?.testCorrectCount || 0);
        const nextBestScore = Math.max(pct, existing?.testBestScore || 0);
        const updated: ExerciseProgressMap = {
          ...prev,
          ...base,
          [lessonId]: {
            ...existing,
            passed: Boolean(existing?.passed),
            testPassed: nextTestPassed,
            testPassedAt: passed ? now : existing?.testPassedAt,
            testBestScore: nextBestScore,
            testCorrectCount: Math.min(nextTestCorrect, total),
            testTotalCount: total,
          },
        };
        setItem(StorageKeys.EXERCISE_PROGRESS, updated);
        if (typeof window !== "undefined") {
          localStorage.setItem(`${LEGACY_TEST_PREFIX}${lessonId}`, String(nextBestScore));
          window.dispatchEvent(new Event("progress-updated"));
        }
        if (passed) updateStreak();
        autoSync(StorageKeys.EXERCISE_PROGRESS);
        return updated;
      });
    },
    []
  );

  const recordReadingResult = useCallback(
    (lessonId: string, correct: number, total: number) => {
      if (!lessonId || total <= 0) return;
      const now = new Date().toISOString();
      const passed = correct === total;
      setProgress((prev) => {
        const base = readExerciseProgressFromStorage();
        const existing = base[lessonId] || prev[lessonId];
        const nextReadingPassed = Boolean(existing?.readingPassed) || passed;
        const nextReadingCorrect = Math.max(correct, existing?.readingCorrectCount || 0);
        const updated: ExerciseProgressMap = {
          ...prev,
          ...base,
          [lessonId]: {
            ...existing,
            passed: Boolean(existing?.passed),
            readingPassed: nextReadingPassed,
            readingPassedAt: passed ? now : existing?.readingPassedAt,
            readingCorrectCount: Math.min(nextReadingCorrect, total),
            readingTotalCount: total,
          },
        };
        setItem(StorageKeys.EXERCISE_PROGRESS, updated);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("progress-updated"));
        }
        if (passed) updateStreak();
        autoSync(StorageKeys.EXERCISE_PROGRESS);
        return updated;
      });
    },
    []
  );

  const recordReadingPassagePassed = useCallback(
    (lessonId: string, exerciseIds: string[], totalReadingQuestions: number) => {
      if (!lessonId || exerciseIds.length === 0 || totalReadingQuestions <= 0) return;
      const now = new Date().toISOString();
      setProgress((prev) => {
        const base = readExerciseProgressFromStorage();
        const existing = base[lessonId] || prev[lessonId];
        const mergedIds = Array.from(
          new Set([...(existing?.readingPassedIds || []), ...exerciseIds.filter(Boolean)])
        );
        const passedAll = mergedIds.length >= totalReadingQuestions;
        const nextReadingPassed = Boolean(existing?.readingPassed) || passedAll;
        const nextReadingCorrect = Math.min(
          totalReadingQuestions,
          Math.max(mergedIds.length, existing?.readingCorrectCount || 0)
        );
        const updated: ExerciseProgressMap = {
          ...prev,
          ...base,
          [lessonId]: {
            ...existing,
            passed: Boolean(existing?.passed),
            readingPassed: nextReadingPassed,
            readingPassedAt: passedAll ? now : existing?.readingPassedAt,
            readingCorrectCount: nextReadingPassed ? totalReadingQuestions : nextReadingCorrect,
            readingTotalCount: totalReadingQuestions,
            readingPassedIds: mergedIds,
          },
        };
        setItem(StorageKeys.EXERCISE_PROGRESS, updated);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("progress-updated"));
        }
        updateStreak();
        autoSync(StorageKeys.EXERCISE_PROGRESS);
        return updated;
      });
    },
    []
  );

  const isExercisePassed = useCallback(
    (lessonId: string): boolean => {
      const rec = progress[lessonId];
      if (!rec) return false;
      if (rec.correctCount !== undefined && rec.totalCount !== undefined && rec.totalCount > 0) {
        return rec.correctCount >= rec.totalCount;
      }
      return Boolean(rec.passed);
    },
    [progress]
  );

  const isTestPassed = useCallback(
    (lessonId: string): boolean => Boolean(progress[lessonId]?.testPassed),
    [progress]
  );

  return {
    progress,
    markExercisePassed,
    recordExerciseResult,
    recordReadingResult,
    recordReadingPassagePassed,
    isExercisePassed,
    markTestPassed,
    recordTestResult,
    isTestPassed,
  };
}

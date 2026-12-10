"use client";

import { useState, useEffect, useCallback } from "react";
import { getItem, setItem, StorageKeys, updateStreak } from "@/lib/storage";
import { autoSync, checkAuthStatus, loadProgressFromServer } from "@/lib/syncService";

export interface ExerciseProgress {
  passed: boolean;
  passedAt?: string;
}

export type ExerciseProgressMap = Record<string, ExerciseProgress>;

const LEGACY_PREFIX = "flashcash-exercise-passed-";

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
          merged[lessonId] = { passed: true };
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
          // Merge so any locally passed exercises not yet migrated aren't lost
          const merged: ExerciseProgressMap = {
            ...localMap,
            ...(serverExercise as ExerciseProgressMap),
          };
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
      autoSync();
      return updated;
    });
  }, []);

  const isExercisePassed = useCallback(
    (lessonId: string): boolean => Boolean(progress[lessonId]?.passed),
    [progress]
  );

  return {
    progress,
    markExercisePassed,
    isExercisePassed,
  };
}

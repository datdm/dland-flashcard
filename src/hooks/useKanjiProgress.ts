"use client";

import { useState, useEffect, useCallback } from "react";
import { getItem, setItem, StorageKeys, updateStreak } from "@/lib/storage";
import { autoSync, checkAuthStatus, loadProgressFromServer } from "@/lib/syncService";

export interface KanjiProgress {
  learned: boolean;
  favorite: boolean;
  learnedAt?: string;
}

export type KanjiProgressMap = Record<string, KanjiProgress>;

const defaultKanjiProgress = (): KanjiProgress => ({
  learned: false,
  favorite: false,
});

export function useKanjiProgress() {
  const [progress, setProgress] = useState<KanjiProgressMap>(() => {
    if (typeof window !== "undefined" && checkAuthStatus()) {
      return getItem<KanjiProgressMap>(StorageKeys.KANJI_PROGRESS) || {};
    }
    return {};
  });
  const [isLoading, setIsLoading] = useState(true);

  const reloadProgress = useCallback(() => {
    if (!checkAuthStatus()) {
      setProgress({});
      return;
    }
    const data = getItem<KanjiProgressMap>(StorageKeys.KANJI_PROGRESS);
    setProgress(data && typeof data === "object" ? data : {});
  }, []);

  const syncKanjiProgress = useCallback(async () => {
    try {
      reloadProgress();
    } finally {
      setIsLoading(false);
    }

    if (checkAuthStatus()) {
      try {
        const serverData = await loadProgressFromServer();
        const serverKanji = serverData?.kanji;
        if (serverKanji && typeof serverKanji === "object") {
          setProgress(serverKanji as KanjiProgressMap);
          setItem(StorageKeys.KANJI_PROGRESS, serverKanji as KanjiProgressMap);
        }
      } catch (error) {
        console.error("Failed to load kanji progress from server:", error);
      }
    }
  }, [reloadProgress]);

  useEffect(() => {
    syncKanjiProgress();

    window.addEventListener("progress-updated", reloadProgress);
    window.addEventListener("auth-state-changed", syncKanjiProgress);
    window.addEventListener("storage", reloadProgress);
    return () => {
      window.removeEventListener("progress-updated", reloadProgress);
      window.removeEventListener("auth-state-changed", syncKanjiProgress);
      window.removeEventListener("storage", reloadProgress);
    };
  }, [reloadProgress, syncKanjiProgress]);

  const updateProgress = useCallback(
    (kanjiId: string, patch: Partial<KanjiProgress>) => {
      setProgress((prev) => {
        const current = prev[kanjiId] ?? defaultKanjiProgress();
        const updated: KanjiProgressMap = {
          ...prev,
          [kanjiId]: { ...current, ...patch },
        };
        setItem(StorageKeys.KANJI_PROGRESS, updated);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("progress-updated"));
        }
        autoSync(); // Auto-sync after save
        return updated;
      });
    },
    []
  );

  const toggleLearned = useCallback(
    (kanjiId: string) => {
      setProgress((prev) => {
        const current = prev[kanjiId] ?? defaultKanjiProgress();
        const learned = !current.learned;
        const updated: KanjiProgressMap = {
          ...prev,
          [kanjiId]: {
            ...current,
            learned,
            learnedAt: learned ? new Date().toISOString() : undefined,
          },
        };
        if (learned) {
          updateStreak();
        }
        setItem(StorageKeys.KANJI_PROGRESS, updated);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("progress-updated"));
        }
        autoSync(); // Auto-sync after save
        return updated;
      });
    },
    []
  );

  const toggleFavorite = useCallback(
    (kanjiId: string) => {
      setProgress((prev) => {
        const current = prev[kanjiId] ?? defaultKanjiProgress();
        const updated: KanjiProgressMap = {
          ...prev,
          [kanjiId]: { ...current, favorite: !current.favorite },
        };
        setItem(StorageKeys.KANJI_PROGRESS, updated);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("progress-updated"));
        }
        autoSync(); // Auto-sync after save
        return updated;
      });
    },
    []
  );

  const getKanjiProgress = useCallback(
    (kanjiId: string): KanjiProgress => progress[kanjiId] ?? defaultKanjiProgress(),
    [progress]
  );

  return {
    isLoading,
    progress,
    toggleLearned,
    toggleFavorite,
    updateProgress,
    getKanjiProgress,
  };
}

"use client";

import { useState, useEffect, useCallback } from "react";
import { getItem, setItem, StorageKeys, updateStreak } from "@/lib/storage";
import {
  autoSync,
  checkAuthStatus,
  loadProgressFromServer,
  patchKanjiProgressOnServer,
} from "@/lib/syncService";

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
    async (kanjiId: string, patch: Partial<KanjiProgress>) => {
      const currentMap = getItem<KanjiProgressMap>(StorageKeys.KANJI_PROGRESS) || progress;
      const current = currentMap[kanjiId] ?? defaultKanjiProgress();
      const isLearned = patch.learned !== undefined ? patch.learned : current.learned;
      const learnedAt = isLearned
        ? (patch.learnedAt || current.learnedAt || new Date().toISOString())
        : undefined;

      const updated: KanjiProgressMap = {
        ...currentMap,
        [kanjiId]: { ...current, ...patch, learned: isLearned, learnedAt },
      };

      setItem(StorageKeys.KANJI_PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (checkAuthStatus()) {
        await patchKanjiProgressOnServer(kanjiId, {
          ...patch,
          learned: isLearned,
          learnedAt: isLearned ? learnedAt : null,
        });
      } else {
        autoSync(StorageKeys.KANJI_PROGRESS);
      }
    },
    [progress]
  );

  const toggleLearned = useCallback(
    async (kanjiId: string) => {
      const currentMap = getItem<KanjiProgressMap>(StorageKeys.KANJI_PROGRESS) || progress;
      const current = currentMap[kanjiId] ?? defaultKanjiProgress();
      const learned = !current.learned;
      const learnedAt = learned ? new Date().toISOString() : undefined;

      const updated: KanjiProgressMap = {
        ...currentMap,
        [kanjiId]: {
          ...current,
          learned,
          learnedAt,
        },
      };

      setItem(StorageKeys.KANJI_PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (learned) {
        updateStreak();
      }

      if (checkAuthStatus()) {
        await patchKanjiProgressOnServer(kanjiId, {
          learned,
          learnedAt: learned ? learnedAt : null,
        });
      } else {
        autoSync(StorageKeys.KANJI_PROGRESS);
      }
    },
    [progress]
  );

  const toggleFavorite = useCallback(
    async (kanjiId: string) => {
      const currentMap = getItem<KanjiProgressMap>(StorageKeys.KANJI_PROGRESS) || progress;
      const current = currentMap[kanjiId] ?? defaultKanjiProgress();
      const favorite = !current.favorite;

      const updated: KanjiProgressMap = {
        ...currentMap,
        [kanjiId]: { ...current, favorite },
      };

      setItem(StorageKeys.KANJI_PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (checkAuthStatus()) {
        await patchKanjiProgressOnServer(kanjiId, { favorite });
      } else {
        autoSync(StorageKeys.KANJI_PROGRESS);
      }
    },
    [progress]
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

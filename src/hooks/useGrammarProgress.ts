"use client";

import { useState, useEffect, useCallback } from "react";
import { GrammarProgress, GrammarProgressMap } from "@/types";
import { getItem, setItem, StorageKeys, updateStreak } from "@/lib/storage";
import {
  autoSync,
  checkAuthStatus,
  loadProgressFromServer,
  patchGrammarProgressOnServer,
} from "@/lib/syncService";

const defaultGrammarProgress = (): GrammarProgress => ({
  learned: false,
  favorite: false,
  masteryLevel: 0,
});

export function useGrammarProgress() {
  const [progress, setProgress] = useState<GrammarProgressMap>(() => {
    if (typeof window !== "undefined" && checkAuthStatus()) {
      return getItem<GrammarProgressMap>(StorageKeys.GRAMMAR_PROGRESS) || {};
    }
    return {};
  });
  const [isLoading, setIsLoading] = useState(true);

  const reloadProgress = useCallback(() => {
    if (!checkAuthStatus()) {
      setProgress({});
      return;
    }
    const data = getItem<GrammarProgressMap>(StorageKeys.GRAMMAR_PROGRESS);
    setProgress(data && typeof data === "object" ? data : {});
  }, []);

  const syncGrammarProgress = useCallback(async () => {
    try {
      reloadProgress();
    } finally {
      setIsLoading(false);
    }

    if (checkAuthStatus()) {
      try {
        const serverData = await loadProgressFromServer();
        const serverGrammar = serverData?.grammar;
        if (serverGrammar && typeof serverGrammar === "object") {
          setProgress(serverGrammar as GrammarProgressMap);
          setItem(StorageKeys.GRAMMAR_PROGRESS, serverGrammar as GrammarProgressMap);
        }
      } catch (error) {
        console.error("Failed to load grammar progress from server:", error);
      }
    }
  }, [reloadProgress]);

  useEffect(() => {
    syncGrammarProgress();

    window.addEventListener("progress-updated", reloadProgress);
    window.addEventListener("auth-state-changed", syncGrammarProgress);
    window.addEventListener("storage", reloadProgress);
    return () => {
      window.removeEventListener("progress-updated", reloadProgress);
      window.removeEventListener("auth-state-changed", syncGrammarProgress);
      window.removeEventListener("storage", reloadProgress);
    };
  }, [reloadProgress, syncGrammarProgress]);

  const updateProgress = useCallback(
    async (grammarId: string, patch: Partial<GrammarProgress>) => {
      const currentMap = getItem<GrammarProgressMap>(StorageKeys.GRAMMAR_PROGRESS) || progress;
      const current = currentMap[grammarId] ?? defaultGrammarProgress();
      const isLearned = patch.learned !== undefined ? patch.learned : current.learned;
      const learnedAt = isLearned
        ? (patch.learnedAt || current.learnedAt || new Date().toISOString())
        : undefined;

      const updated: GrammarProgressMap = {
        ...currentMap,
        [grammarId]: { ...current, ...patch, learned: isLearned, learnedAt },
      };

      setItem(StorageKeys.GRAMMAR_PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (checkAuthStatus()) {
        await patchGrammarProgressOnServer(grammarId, {
          ...patch,
          learned: isLearned,
          learnedAt: isLearned ? learnedAt : null,
        });
      } else {
        autoSync(StorageKeys.GRAMMAR_PROGRESS);
      }
    },
    [progress]
  );

  const toggleLearned = useCallback(
    async (grammarId: string, options?: { waitForServer?: boolean }): Promise<boolean> => {
      const currentMap = getItem<GrammarProgressMap>(StorageKeys.GRAMMAR_PROGRESS) || progress;
      const current = currentMap[grammarId] ?? defaultGrammarProgress();
      const learned = !current.learned;
      const learnedAt = learned ? new Date().toISOString() : undefined;

      const commitLocal = () => {
        const latestMap = getItem<GrammarProgressMap>(StorageKeys.GRAMMAR_PROGRESS) || currentMap;
        const latestCurrent = latestMap[grammarId] ?? defaultGrammarProgress();
        const updated: GrammarProgressMap = {
          ...latestMap,
          [grammarId]: {
            ...latestCurrent,
            learned,
            learnedAt,
          },
        };

        setItem(StorageKeys.GRAMMAR_PROGRESS, updated);
        setProgress(updated);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("progress-updated"));
        }

        if (learned) {
          updateStreak();
        }
      };

      if (options?.waitForServer && checkAuthStatus()) {
        const res = await patchGrammarProgressOnServer(grammarId, {
          learned,
          learnedAt: learned ? learnedAt : null,
        });
        if (!res.success) return false;
        commitLocal();
        return true;
      }

      commitLocal();

      if (checkAuthStatus()) {
        const res = await patchGrammarProgressOnServer(grammarId, {
          learned,
          learnedAt: learned ? learnedAt : null,
        });
        return res.success;
      } else {
        autoSync(StorageKeys.GRAMMAR_PROGRESS);
        return true;
      }
    },
    [progress]
  );

  const toggleFavorite = useCallback(
    async (grammarId: string) => {
      const currentMap = getItem<GrammarProgressMap>(StorageKeys.GRAMMAR_PROGRESS) || progress;
      const current = currentMap[grammarId] ?? defaultGrammarProgress();
      const favorite = !current.favorite;

      const updated: GrammarProgressMap = {
        ...currentMap,
        [grammarId]: { ...current, favorite },
      };

      setItem(StorageKeys.GRAMMAR_PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (checkAuthStatus()) {
        await patchGrammarProgressOnServer(grammarId, { favorite });
      } else {
        autoSync(StorageKeys.GRAMMAR_PROGRESS);
      }
    },
    [progress]
  );

  const updateMastery = useCallback(
    async (grammarId: string, level: number) => {
      const currentMap = getItem<GrammarProgressMap>(StorageKeys.GRAMMAR_PROGRESS) || progress;
      const current = currentMap[grammarId] ?? defaultGrammarProgress();
      const masteryLevel = Math.max(0, Math.min(5, level));

      const updated: GrammarProgressMap = {
        ...currentMap,
        [grammarId]: {
          ...current,
          masteryLevel,
        },
      };

      setItem(StorageKeys.GRAMMAR_PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (checkAuthStatus()) {
        await patchGrammarProgressOnServer(grammarId, { masteryLevel });
      } else {
        autoSync(StorageKeys.GRAMMAR_PROGRESS);
      }
    },
    [progress]
  );

  const markPracticed = useCallback(
    async (grammarId: string) => {
      const currentMap = getItem<GrammarProgressMap>(StorageKeys.GRAMMAR_PROGRESS) || progress;
      const current = currentMap[grammarId] ?? defaultGrammarProgress();
      const lastPracticedAt = new Date().toISOString();

      const updated: GrammarProgressMap = {
        ...currentMap,
        [grammarId]: {
          ...current,
          lastPracticedAt,
        },
      };

      setItem(StorageKeys.GRAMMAR_PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (checkAuthStatus()) {
        await patchGrammarProgressOnServer(grammarId, { lastPracticedAt });
      } else {
        autoSync(StorageKeys.GRAMMAR_PROGRESS);
      }
    },
    [progress]
  );

  const getGrammarProgress = useCallback(
    (grammarId: string): GrammarProgress =>
      progress[grammarId] ?? defaultGrammarProgress(),
    [progress]
  );

  return {
    isLoading,
    progress,
    updateProgress,
    toggleLearned,
    toggleFavorite,
    updateMastery,
    markPracticed,
    getGrammarProgress,
  };
}

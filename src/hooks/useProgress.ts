"use client";

import { useState, useEffect, useCallback } from "react";
import { ProgressMap, VocabProgress } from "@/types";
import { getItem, setItem, StorageKeys, updateStreak } from "@/lib/storage";
import { autoSync, checkAuthStatus, loadProgressFromServer, patchProgressOnServer } from "@/lib/syncService";

const defaultProgress = (): VocabProgress => ({ learned: false, favorite: false });

export function useProgress() {
  const [progress, setProgress] = useState<ProgressMap>(() => {
    if (typeof window !== "undefined" && checkAuthStatus()) {
      return getItem<ProgressMap>(StorageKeys.PROGRESS) || {};
    }
    return {};
  });

  const reloadProgress = useCallback(() => {
    if (!checkAuthStatus()) {
      setProgress({});
      return;
    }
    const data = getItem<ProgressMap>(StorageKeys.PROGRESS);
    setProgress(data && typeof data === "object" ? data : {});
  }, []);

  const syncProgressFromServer = useCallback(async () => {
    reloadProgress();
    if (checkAuthStatus()) {
      try {
        const serverData = await loadProgressFromServer();
        const serverVocab = serverData?.vocabulary;
        if (serverVocab && typeof serverVocab === "object") {
          setProgress(serverVocab as ProgressMap);
          setItem(StorageKeys.PROGRESS, serverVocab as ProgressMap);
        }
      } catch (error) {
        console.error("Failed to load progress from server:", error);
      }
    }
  }, [reloadProgress]);

  useEffect(() => {
    syncProgressFromServer();

    window.addEventListener("progress-updated", reloadProgress);
    window.addEventListener("auth-state-changed", syncProgressFromServer);
    window.addEventListener("storage", reloadProgress);
    return () => {
      window.removeEventListener("progress-updated", reloadProgress);
      window.removeEventListener("auth-state-changed", syncProgressFromServer);
      window.removeEventListener("storage", reloadProgress);
    };
  }, [reloadProgress, syncProgressFromServer]);

  const updateProgress = useCallback(
    async (id: string, patch: Partial<VocabProgress>) => {
      const currentMap = getItem<ProgressMap>(StorageKeys.PROGRESS) || progress;
      const current = currentMap[id] ?? defaultProgress();
      const isLearned = patch.learned !== undefined ? patch.learned : current.learned;
      const learnedAt = isLearned
        ? (patch.learnedAt || current.learnedAt || new Date().toISOString())
        : undefined;

      const updated: ProgressMap = {
        ...currentMap,
        [id]: { ...current, ...patch, learned: isLearned, learnedAt },
      };

      setItem(StorageKeys.PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (checkAuthStatus()) {
        await patchProgressOnServer(id, {
          ...patch,
          learned: isLearned,
          learnedAt: isLearned ? learnedAt : null,
        });
      } else {
        autoSync(StorageKeys.PROGRESS);
      }
    },
    [progress]
  );

  const toggleLearned = useCallback(
    async (id: string) => {
      const currentMap = getItem<ProgressMap>(StorageKeys.PROGRESS) || progress;
      const current = currentMap[id] ?? defaultProgress();
      const learned = !current.learned;
      const learnedAt = learned ? new Date().toISOString() : undefined;

      // Update strictly for this exact vocabulary ID (independent per curriculum)
      const updated: ProgressMap = {
        ...currentMap,
        [id]: { ...current, learned, learnedAt },
      };

      setItem(StorageKeys.PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (learned) {
        updateStreak();
      }

      if (checkAuthStatus()) {
        await patchProgressOnServer(id, {
          learned,
          learnedAt: learned ? learnedAt : null,
        });
      } else {
        autoSync(StorageKeys.PROGRESS);
      }
    },
    [progress]
  );

  const toggleFavorite = useCallback(
    async (id: string) => {
      const currentMap = getItem<ProgressMap>(StorageKeys.PROGRESS) || progress;
      const current = currentMap[id] ?? defaultProgress();
      const newPatch = { favorite: !current.favorite };

      const updated: ProgressMap = {
        ...currentMap,
        [id]: { ...current, ...newPatch },
      };

      setItem(StorageKeys.PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (checkAuthStatus()) {
        await patchProgressOnServer(id, newPatch);
      } else {
        autoSync(StorageKeys.PROGRESS);
      }
    },
    [progress]
  );

  const getVocabProgress = useCallback(
    (id: string): VocabProgress => progress[id] ?? defaultProgress(),
    [progress]
  );

  return { progress, toggleLearned, toggleFavorite, updateProgress, getVocabProgress };
}


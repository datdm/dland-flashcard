"use client";

import { useState, useEffect, useCallback } from "react";
import { ProgressMap, VocabProgress } from "@/types";
import { getItem, setItem, StorageKeys, updateStreak } from "@/lib/storage";
import { autoSync, checkAuthStatus, loadProgressFromServer, patchProgressOnServer } from "@/lib/syncService";
import { getEquivalentVocabIds, loadAllSystemCurriculums } from "@/lib/curriculumRegistry";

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
    // Prime system curriculum signature maps for cross-textbook word sync
    loadAllSystemCurriculums().catch(() => {});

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

  const updateProgress = useCallback((id: string, patch: Partial<VocabProgress>) => {
    const targetIds = getEquivalentVocabIds(id);
    if (!targetIds.includes(id)) targetIds.push(id);

    const currentMap = getItem<ProgressMap>(StorageKeys.PROGRESS) || progress;
    const updated: ProgressMap = { ...currentMap };
    for (const targetId of targetIds) {
      const current = updated[targetId] ?? defaultProgress();
      const isLearned = patch.learned !== undefined ? patch.learned : current.learned;
      const learnedAt = isLearned
        ? (patch.learnedAt || current.learnedAt || new Date().toISOString())
        : undefined;

      updated[targetId] = { ...current, ...patch, learned: isLearned, learnedAt };
    }

    setItem(StorageKeys.PROGRESS, updated);
    setProgress(updated);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("progress-updated"));
    }
    autoSync(); // Auto-sync after save
  }, [progress]);

  const toggleLearned = useCallback(
    async (id: string) => {
      const targetIds = getEquivalentVocabIds(id);
      if (!targetIds.includes(id)) targetIds.push(id);

      const currentMap = getItem<ProgressMap>(StorageKeys.PROGRESS) || progress;
      const current = currentMap[id] ?? defaultProgress();
      const learned = !current.learned;
      const newPatch = {
        learned,
        learnedAt: learned ? new Date().toISOString() : undefined,
      };

      // 2. Update locally first for all matching vocabulary IDs across textbooks
      const updated: ProgressMap = { ...currentMap };
      for (const targetId of targetIds) {
        const itemCurrent = updated[targetId] ?? defaultProgress();
        updated[targetId] = { ...itemCurrent, ...newPatch };
      }

      setItem(StorageKeys.PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      if (learned) {
        updateStreak();
      }

      // 3. Delta sync to server for all matching IDs
      if (checkAuthStatus()) {
        for (const targetId of targetIds) {
          await patchProgressOnServer(targetId, newPatch);
        }
      } else {
        autoSync();
      }
    },
    [progress]
  );

  const toggleFavorite = useCallback(
    async (id: string) => {
      const targetIds = getEquivalentVocabIds(id);
      if (!targetIds.includes(id)) targetIds.push(id);

      const currentMap = getItem<ProgressMap>(StorageKeys.PROGRESS) || progress;
      const current = currentMap[id] ?? defaultProgress();
      const newPatch = { favorite: !current.favorite };

      // Update locally for all matching IDs
      const updated: ProgressMap = { ...currentMap };
      for (const targetId of targetIds) {
        const itemCurrent = updated[targetId] ?? defaultProgress();
        updated[targetId] = { ...itemCurrent, ...newPatch };
      }

      setItem(StorageKeys.PROGRESS, updated);
      setProgress(updated);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("progress-updated"));
      }

      // Delta sync to server
      if (checkAuthStatus()) {
        for (const targetId of targetIds) {
          await patchProgressOnServer(targetId, newPatch);
        }
      } else {
        autoSync();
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


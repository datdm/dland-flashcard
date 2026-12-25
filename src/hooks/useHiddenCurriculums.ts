"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { FlashCardSettings, DEFAULT_SETTINGS } from "@/types";
import { getItem, setItem, StorageKeys } from "@/lib/storage";
import { autoSync, getAuthToken } from "@/lib/syncService";

export const ADMIN_HIDDEN_CURRICULUMS_KEY = "dland_admin_hidden_curriculums";
export const HIDDEN_CURRICULUMS_EVENT = "hidden-curriculums-changed";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
const CACHE_TTL_MS = 2 * 60 * 1000;
const SUPER_MASTER_N5_ID = "default-n5-super-master-tango";

interface CachedHiddenState {
  at: number;
  hiddenIds: string[];
  hasServerConfig: boolean;
}

let cachedHidden: CachedHiddenState | null = null;
let inFlightFetch: Promise<CachedHiddenState> | null = null;

function sanitizeIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (trimmed.length > 0 && trimmed.length <= 160 && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
  }
  return result;
}

function readLegacyLocalHiddenIds(): string[] {
  if (typeof window === "undefined") return [];
  const combined = new Set<string>();
  try {
    const rawAdmin = localStorage.getItem(ADMIN_HIDDEN_CURRICULUMS_KEY);
    if (rawAdmin) {
      for (const id of sanitizeIds(JSON.parse(rawAdmin))) {
        combined.add(id);
      }
    }
  } catch {
    // ignore invalid localStorage JSON
  }

  try {
    const saved = getItem<FlashCardSettings>(StorageKeys.SETTINGS);
    if (saved) {
      for (const id of sanitizeIds(saved.hiddenCurriculumIds)) {
        combined.add(id);
      }
      if (saved.hideSuperMasterN5) {
        combined.add(SUPER_MASTER_N5_ID);
      }
    }
  } catch {
    // ignore storage errors
  }

  return Array.from(combined);
}

function readLocalCacheOnly(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(ADMIN_HIDDEN_CURRICULUMS_KEY);
    if (raw) {
      return sanitizeIds(JSON.parse(raw));
    }
  } catch {
    // ignore invalid JSON
  }
  return readLegacyLocalHiddenIds();
}

function writeLocalCache(hiddenIds: string[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(ADMIN_HIDDEN_CURRICULUMS_KEY, JSON.stringify(hiddenIds));
  } catch {
    // ignore quota errors
  }
}

function getEffectiveInitialHiddenIds(): string[] {
  if (cachedHidden) {
    return cachedHidden.hasServerConfig
      ? cachedHidden.hiddenIds
      : readLegacyLocalHiddenIds();
  }
  return readLegacyLocalHiddenIds();
}

export async function fetchHiddenCurriculumsFromServer(
  forceRefresh = false
): Promise<string[]> {
  if (
    !forceRefresh &&
    cachedHidden &&
    Date.now() - cachedHidden.at < CACHE_TTL_MS
  ) {
    return cachedHidden.hasServerConfig
      ? cachedHidden.hiddenIds
      : readLegacyLocalHiddenIds();
  }
  if (!forceRefresh && inFlightFetch) {
    const res = await inFlightFetch;
    return res.hasServerConfig ? res.hiddenIds : readLegacyLocalHiddenIds();
  }

  inFlightFetch = (async (): Promise<CachedHiddenState> => {
    try {
      const res = await fetch(`${API_URL}/api/admin/hidden-curriculums`, {
        headers: { "X-Silent-Loading": "1" },
      });
      if (!res.ok) {
        const fallback = cachedHidden?.hiddenIds ?? readLocalCacheOnly();
        return {
          at: Date.now(),
          hiddenIds: fallback,
          hasServerConfig: cachedHidden?.hasServerConfig ?? false,
        };
      }
      const data = await res.json();
      const hasServerConfig = Boolean(data?.hasServerConfig);
      const serverIds = sanitizeIds(data?.hiddenIds);

      if (hasServerConfig) {
        cachedHidden = { at: Date.now(), hiddenIds: serverIds, hasServerConfig: true };
        writeLocalCache(serverIds);
        return cachedHidden;
      }

      const legacyLocal = readLegacyLocalHiddenIds();
      cachedHidden = { at: Date.now(), hiddenIds: legacyLocal, hasServerConfig: false };
      return cachedHidden;
    } catch {
      const fallback = cachedHidden?.hiddenIds ?? readLocalCacheOnly();
      return {
        at: Date.now(),
        hiddenIds: fallback,
        hasServerConfig: cachedHidden?.hasServerConfig ?? false,
      };
    } finally {
      inFlightFetch = null;
    }
  })();

  const resolved = await inFlightFetch;
  return resolved.hasServerConfig ? resolved.hiddenIds : readLegacyLocalHiddenIds();
}

export async function saveHiddenCurriculumsToServer(
  hiddenIds: string[]
): Promise<{ success: boolean; hiddenIds?: string[]; error?: string }> {
  const token = getAuthToken();
  if (!token) {
    return { success: false, error: "Bạn cần đăng nhập bằng tài khoản Admin." };
  }

  const sanitized = sanitizeIds(hiddenIds);
  try {
    const res = await fetch(`${API_URL}/api/admin/hidden-curriculums`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ hiddenIds: sanitized }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        error: data?.error || "Không thể lưu cài đặt ẩn/hiện giáo trình.",
      };
    }

    const saved = sanitizeIds(data?.hiddenIds ?? sanitized);
    cachedHidden = { at: Date.now(), hiddenIds: saved, hasServerConfig: true };
    writeLocalCache(saved);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(HIDDEN_CURRICULUMS_EVENT));
    }
    return { success: true, hiddenIds: saved };
  } catch {
    return { success: false, error: "Lỗi kết nối máy chủ khi lưu cài đặt ẩn/hiện giáo trình." };
  }
}

function syncLegacyPersonalSettings(nextHiddenIds: string[]): void {
  if (typeof window === "undefined") return;
  const saved = getItem<FlashCardSettings>(StorageKeys.SETTINGS) || DEFAULT_SETTINGS;
  const nextSettings: FlashCardSettings = {
    ...saved,
    hiddenCurriculumIds: nextHiddenIds,
    hideSuperMasterN5: nextHiddenIds.includes(SUPER_MASTER_N5_ID),
  };
  setItem(StorageKeys.SETTINGS, nextSettings);
  window.dispatchEvent(new Event("settings-updated"));
  autoSync(StorageKeys.SETTINGS);
}

export function useHiddenCurriculums() {
  const [hiddenIds, setHiddenIds] = useState<string[]>(() =>
    getEffectiveInitialHiddenIds()
  );
  const [savingBookId, setSavingBookId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    fetchHiddenCurriculumsFromServer().then((ids) => {
      if (active) {
        setHiddenIds(ids);
      }
    });

    const syncLocal = () => {
      setHiddenIds(getEffectiveInitialHiddenIds());
    };

    window.addEventListener(HIDDEN_CURRICULUMS_EVENT, syncLocal);
    window.addEventListener("settings-updated", syncLocal);
    window.addEventListener("storage", syncLocal);
    return () => {
      active = false;
      window.removeEventListener(HIDDEN_CURRICULUMS_EVENT, syncLocal);
      window.removeEventListener("settings-updated", syncLocal);
      window.removeEventListener("storage", syncLocal);
    };
  }, []);

  const hiddenIdSet = useMemo(() => new Set(hiddenIds), [hiddenIds]);

  const isCurriculumHidden = useCallback(
    (bookId: string): boolean => {
      if (hiddenIdSet.has(bookId)) return true;
      if (
        bookId === "default-speed-master-n5-tango" &&
        hiddenIdSet.has(SUPER_MASTER_N5_ID)
      ) {
        return true;
      }
      return false;
    },
    [hiddenIdSet]
  );

  const setCurriculumHidden = useCallback(
    async (
      bookId: string,
      hidden: boolean
    ): Promise<{ success: boolean; error?: string }> => {
      const current = getEffectiveInitialHiddenIds();
      const currentlyHidden = current.includes(bookId);
      if (currentlyHidden === hidden) {
        // Still ensure server has persisted state if it has never been saved yet
        if (cachedHidden?.hasServerConfig) {
          return { success: true };
        }
      }

      const previous = [...current];
      const next = hidden
        ? sanitizeIds([...current, bookId])
        : current.filter((id) => id !== bookId);

      setSavingBookId(bookId);
      // Update cache & localStorage BEFORE dispatching events so all listeners read fresh state
      cachedHidden = {
        at: Date.now(),
        hiddenIds: next,
        hasServerConfig: cachedHidden?.hasServerConfig ?? false,
      };
      writeLocalCache(next);
      setHiddenIds(next);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(HIDDEN_CURRICULUMS_EVENT));
      }

      try {
        const result = await saveHiddenCurriculumsToServer(next);
        if (!result.success) {
          // Rollback local state on failure
          cachedHidden = {
            at: Date.now(),
            hiddenIds: previous,
            hasServerConfig: cachedHidden?.hasServerConfig ?? false,
          };
          writeLocalCache(previous);
          setHiddenIds(previous);
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent(HIDDEN_CURRICULUMS_EVENT));
          }
          return { success: false, error: result.error };
        }

        const savedIds = result.hiddenIds ?? next;
        setHiddenIds(savedIds);
        syncLegacyPersonalSettings(savedIds);
        return { success: true };
      } finally {
        setSavingBookId(null);
      }
    },
    []
  );

  const toggleCurriculumHidden = useCallback(
    async (bookId: string): Promise<{ success: boolean; error?: string }> => {
      const currentlyHidden = isCurriculumHidden(bookId);
      return setCurriculumHidden(bookId, !currentlyHidden);
    },
    [isCurriculumHidden, setCurriculumHidden]
  );

  return {
    hiddenIds,
    hiddenIdSet,
    savingBookId,
    isCurriculumHidden,
    setCurriculumHidden,
    toggleCurriculumHidden,
  };
}

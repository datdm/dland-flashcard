"use client";

import { useCallback, useEffect, useState } from "react";
import { getAuthToken } from "@/lib/syncService";

export type FinalExamAccessMode = "open" | "close";
export type FinalExamOverridesMap = Record<string, FinalExamAccessMode>;

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";
const CACHE_KEY = "dland_final_exam_overrides";
const OVERRIDES_EVENT = "final-exam-overrides-changed";
const CACHE_TTL_MS = 2 * 60 * 1000;

let cachedOverrides: { at: number; value: FinalExamOverridesMap } | null = null;
let inFlightFetch: Promise<FinalExamOverridesMap> | null = null;

function sanitizeOverrides(raw: unknown): FinalExamOverridesMap {
  const result: FinalExamOverridesMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const [bookId, status] of Object.entries(raw as Record<string, unknown>)) {
    if (
      typeof bookId === "string" &&
      bookId.trim().length > 0 &&
      bookId.length <= 160 &&
      bookId !== "__proto__" &&
      bookId !== "constructor" &&
      bookId !== "prototype" &&
      (status === "open" || status === "close")
    ) {
      result[bookId.trim()] = status;
    }
  }
  return result;
}

function readLocalCache(): FinalExamOverridesMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    return sanitizeOverrides(JSON.parse(raw));
  } catch {
    return {};
  }
}

function writeLocalCache(overrides: FinalExamOverridesMap): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(overrides));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchFinalExamOverridesFromServer(
  forceRefresh = false
): Promise<FinalExamOverridesMap> {
  if (
    !forceRefresh &&
    cachedOverrides &&
    Date.now() - cachedOverrides.at < CACHE_TTL_MS
  ) {
    return cachedOverrides.value;
  }
  if (!forceRefresh && inFlightFetch) {
    return inFlightFetch;
  }

  inFlightFetch = (async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/curriculum-final-exam-overrides`, {
        headers: { "X-Silent-Loading": "1" },
      });
      if (!res.ok) {
        return cachedOverrides?.value ?? readLocalCache();
      }
      const data = await res.json();
      const value = sanitizeOverrides(data?.overrides);
      cachedOverrides = { at: Date.now(), value };
      writeLocalCache(value);
      return value;
    } catch {
      return cachedOverrides?.value ?? readLocalCache();
    } finally {
      inFlightFetch = null;
    }
  })();

  return inFlightFetch;
}

export async function saveFinalExamOverridesToServer(
  overrides: FinalExamOverridesMap
): Promise<{ success: boolean; overrides?: FinalExamOverridesMap; error?: string }> {
  const token = getAuthToken();
  if (!token) {
    return { success: false, error: "Bạn cần đăng nhập bằng tài khoản Admin." };
  }

  const sanitized = sanitizeOverrides(overrides);
  try {
    const res = await fetch(`${API_URL}/api/admin/curriculum-final-exam-overrides`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ overrides: sanitized }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        error: data?.error || "Không thể lưu trạng thái kiểm tra cuối khóa.",
      };
    }

    const saved = sanitizeOverrides(data?.overrides ?? sanitized);
    cachedOverrides = { at: Date.now(), value: saved };
    writeLocalCache(saved);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(OVERRIDES_EVENT));
    }
    return { success: true, overrides: saved };
  } catch {
    return { success: false, error: "Lỗi kết nối máy chủ khi cập nhật trạng thái." };
  }
}

export function useFinalExamOverrides() {
  const [overrides, setOverrides] = useState<FinalExamOverridesMap>(
    () => cachedOverrides?.value ?? readLocalCache()
  );
  const [savingBookId, setSavingBookId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    fetchFinalExamOverridesFromServer().then((serverOverrides) => {
      if (active) {
        setOverrides(serverOverrides);
      }
    });

    const syncLocal = () => {
      setOverrides(cachedOverrides?.value ?? readLocalCache());
    };

    window.addEventListener(OVERRIDES_EVENT, syncLocal);
    window.addEventListener("storage", syncLocal);
    return () => {
      active = false;
      window.removeEventListener(OVERRIDES_EVENT, syncLocal);
      window.removeEventListener("storage", syncLocal);
    };
  }, []);

  const getBookFinalExamMode = useCallback(
    (bookId: string): FinalExamAccessMode => {
      return overrides[bookId] === "open" ? "open" : "close";
    },
    [overrides]
  );

  const setBookFinalExamMode = useCallback(
    async (
      bookId: string,
      mode: FinalExamAccessMode
    ): Promise<{ success: boolean; error?: string }> => {
      const current = cachedOverrides?.value ?? overrides;
      if ((current[bookId] === "open" ? "open" : "close") === mode) {
        return { success: true };
      }

      const previous = { ...current };
      const next: FinalExamOverridesMap = { ...current, [bookId]: mode };

      setSavingBookId(bookId);
      setOverrides(next);
      try {
        const result = await saveFinalExamOverridesToServer(next);
        if (!result.success) {
          setOverrides(previous);
          return { success: false, error: result.error };
        }
        if (result.overrides) {
          setOverrides(result.overrides);
        }
        return { success: true };
      } finally {
        setSavingBookId(null);
      }
    },
    [overrides]
  );

  return {
    overrides,
    savingBookId,
    getBookFinalExamMode,
    setBookFinalExamMode,
  };
}

"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { flushAutoSyncNow, autoSync, getAuthToken } from "@/lib/syncService";

export type LanguageStatus = "active" | "coming_soon";
export type LanguageStatusOverrides = Record<string, LanguageStatus>;

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
  description: string;
  status: LanguageStatus;
  levels: string[];
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  {
    code: "ja",
    name: "Tiếng Nhật",
    nativeName: "日本語",
    flag: "🇯🇵",
    description: "Lộ trình học JLPT N5 ➔ N2 (Giáo trình Minna, Soumatome, Kanji SVG, Từ vựng, Ngữ pháp)",
    status: "active",
    levels: ["N5", "N4", "N3", "N2", "N1"],
  },
  {
    code: "en",
    name: "Tiếng Anh",
    nativeName: "English",
    flag: "🇬🇧",
    description: "Lộ trình IELTS 7.0 (12 Tháng / 52 Tuần): Foundation ➔ Format ➔ Advanced ➔ Target 7.0+",
    status: "active",
    levels: ["GĐ 1", "GĐ 2", "GĐ 3", "GĐ 4"],
  },
  {
    code: "de",
    name: "Tiếng Đức",
    nativeName: "Deutsch",
    flag: "🇩🇪",
    description: "Từ vựng Goethe A1 ➔ B2, Quán từ Der/Die/Das, Chia động từ & Cấu trúc câu",
    status: "active",
    levels: ["A1", "A2", "B1", "B2"],
  },
  {
    code: "ko",
    name: "Tiếng Hàn",
    nativeName: "한국어",
    flag: "🇰🇷",
    description: "Từ vựng TOPIK I & II, Bảng chữ cái Hangul, Kính ngữ & Ngữ pháp",
    status: "coming_soon",
    levels: ["TOPIK 1", "TOPIK 2", "TOPIK 3", "TOPIK 4"],
  },
  {
    code: "zh",
    name: "Tiếng Trung",
    nativeName: "中文",
    flag: "🇨🇳",
    description: "Từ vựng HSK 1 ➔ HSK 6, Pinyin, Nét vẽ Hán tự & Ngữ pháp",
    status: "coming_soon",
    levels: ["HSK 1", "HSK 2", "HSK 3", "HSK 4", "HSK 5"],
  },
];

const LANGUAGE_STORAGE_KEY = "dland_target_language";
const PRIMARY_LANGUAGE_STORAGE_KEY = "dland_primary_language";
const LANGUAGE_STATUS_CACHE_KEY = "dland_language_status_overrides";
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

let cachedLanguageStatusOverrides: LanguageStatusOverrides | null = null;
let inFlightStatusFetch: Promise<LanguageStatusOverrides> | null = null;
// Fetched once per TTL and shared by every useLanguageSetting() instance (~30 components)
const LANGUAGE_STATUS_TTL_MS = 5 * 60 * 1000;
let lastStatusFetchAt = 0;

function sanitizeOverrides(raw: unknown): LanguageStatusOverrides {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: LanguageStatusOverrides = {};
  for (const [code, status] of Object.entries(raw as Record<string, unknown>)) {
    if (status === "active" || status === "coming_soon") {
      result[code] = status;
    }
  }
  return result;
}

function loadCachedLanguageStatusOverrides(): LanguageStatusOverrides {
  if (cachedLanguageStatusOverrides) return cachedLanguageStatusOverrides;
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(LANGUAGE_STATUS_CACHE_KEY);
    if (!raw) return {};
    const parsed = sanitizeOverrides(JSON.parse(raw));
    cachedLanguageStatusOverrides = parsed;
    return parsed;
  } catch {
    return {};
  }
}

function persistLanguageStatusCache(overrides: LanguageStatusOverrides) {
  cachedLanguageStatusOverrides = overrides;
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LANGUAGE_STATUS_CACHE_KEY, JSON.stringify(overrides));
    window.dispatchEvent(new Event("language-status-overrides-changed"));
  } catch {
    // ignore storage errors
  }
}

export async function fetchLanguageStatusOverridesFromServer(
  forceRefresh = false
): Promise<LanguageStatusOverrides> {
  if (!forceRefresh && inFlightStatusFetch) {
    return inFlightStatusFetch;
  }
  if (!forceRefresh && lastStatusFetchAt && Date.now() - lastStatusFetchAt < LANGUAGE_STATUS_TTL_MS) {
    return loadCachedLanguageStatusOverrides();
  }

  inFlightStatusFetch = (async () => {
    try {
      const res = await fetch(`${API_URL}/api/admin/language-status-overrides`, {
        headers: { "X-Silent-Loading": "1" },
      });
      if (!res.ok) return loadCachedLanguageStatusOverrides();
      const data = await res.json();
      const sanitized = sanitizeOverrides(data.overrides);
      lastStatusFetchAt = Date.now();
      persistLanguageStatusCache(sanitized);
      return sanitized;
    } catch {
      return loadCachedLanguageStatusOverrides();
    } finally {
      inFlightStatusFetch = null;
    }
  })();

  return inFlightStatusFetch;
}

export async function saveLanguageStatusOverridesToServer(
  overrides: LanguageStatusOverrides
): Promise<LanguageStatusOverrides> {
  const token = getAuthToken();
  if (!token) {
    throw new Error("Bạn cần đăng nhập bằng tài khoản Admin để lưu cài đặt.");
  }

  const res = await fetch(`${API_URL}/api/admin/language-status-overrides`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ overrides }),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || "Không thể lưu trạng thái ngôn ngữ lên máy chủ.");
  }

  const data = await res.json().catch(() => ({}));
  return sanitizeOverrides(data.overrides ?? overrides);
}

/** Returns true if the user has explicitly saved a language preference. */
export function hasLanguageBeenChosen(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const match = document.cookie.match(new RegExp("(^| )" + LANGUAGE_STORAGE_KEY + "=([^;]+)"));
    if (match) {
      const val = decodeURIComponent(match[2]);
      if (SUPPORTED_LANGUAGES.some((l) => l.code === val)) return true;
    }
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed === "string" && SUPPORTED_LANGUAGES.some((l) => l.code === parsed)) return true;
      } catch {
        if (SUPPORTED_LANGUAGES.some((l) => l.code === raw)) return true;
      }
    }
  } catch { /* ignore */ }
  return false;
}

export function getSavedLanguage(): string {
  if (typeof window === "undefined") return "ja";
  try {
    // 1. Check cookie first
    const match = document.cookie.match(new RegExp("(^| )" + LANGUAGE_STORAGE_KEY + "=([^;]+)"));
    if (match) {
      const val = decodeURIComponent(match[2]);
      if (SUPPORTED_LANGUAGES.some((l) => l.code === val)) {
        return val;
      }
    }
    // 2. Check localStorage (supports both raw string and JSON-stringified)
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed === "string" && SUPPORTED_LANGUAGES.some((l) => l.code === parsed)) {
          return parsed;
        }
      } catch {
        if (SUPPORTED_LANGUAGES.some((l) => l.code === raw)) {
          return raw;
        }
      }
    }
  } catch {
    return "ja";
  }
  return "ja";
}

export function getPrimaryLanguage(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PRIMARY_LANGUAGE_STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed === "string" && SUPPORTED_LANGUAGES.some((l) => l.code === parsed)) {
        return parsed;
      }
    } catch {
      if (SUPPORTED_LANGUAGES.some((l) => l.code === raw)) {
        return raw;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function clearLanguageSelection() {
  if (typeof window !== "undefined") {
    localStorage.removeItem(LANGUAGE_STORAGE_KEY);
    document.cookie = `${LANGUAGE_STORAGE_KEY}=; path=/; max-age=0; SameSite=Lax`;
    window.dispatchEvent(new Event("language-changed"));
  }
}

export function useLanguageSetting() {
  const [activeLangCode, setActiveLangCode] = useState<string>(() => getSavedLanguage());
  const [draftLangCode, setDraftLangCode] = useState<string>(() => getSavedLanguage());
  const [primaryLangCode, setPrimaryLangCode] = useState<string | null>(() => getPrimaryLanguage());
  const [isLanguageChosen, setIsLanguageChosen] = useState<boolean>(() =>
    typeof window !== "undefined" ? hasLanguageBeenChosen() : false
  );
  const [languageStatusOverrides, setLanguageStatusOverrides] = useState<LanguageStatusOverrides>(() =>
    loadCachedLanguageStatusOverrides()
  );

  useEffect(() => {
    const handleLangUpdate = () => {
      const saved = getSavedLanguage();
      const chosen = hasLanguageBeenChosen();
      const primary = getPrimaryLanguage();
      setActiveLangCode(saved);
      setDraftLangCode(saved);
      setIsLanguageChosen(chosen);
      setPrimaryLangCode(primary);
    };

    const handleStatusOverridesUpdate = () => {
      setLanguageStatusOverrides(loadCachedLanguageStatusOverrides());
    };

    handleLangUpdate();
    handleStatusOverridesUpdate();

    fetchLanguageStatusOverridesFromServer().then((overrides) => {
      setLanguageStatusOverrides(overrides);
    });

    window.addEventListener("language-changed", handleLangUpdate);
    window.addEventListener("auth-state-changed", handleLangUpdate);
    window.addEventListener("storage", handleLangUpdate);
    window.addEventListener("language-status-overrides-changed", handleStatusOverridesUpdate);
    return () => {
      window.removeEventListener("language-changed", handleLangUpdate);
      window.removeEventListener("auth-state-changed", handleLangUpdate);
      window.removeEventListener("storage", handleLangUpdate);
      window.removeEventListener("language-status-overrides-changed", handleStatusOverridesUpdate);
    };
  }, []);

  const supportedLanguages = useMemo<LanguageOption[]>(() => {
    return SUPPORTED_LANGUAGES.map((lang) => ({
      ...lang,
      status: languageStatusOverrides[lang.code] ?? lang.status,
    }));
  }, [languageStatusOverrides]);

  const setLanguageStatus = useCallback(
    async (langCode: string, nextStatus: LanguageStatus): Promise<void> => {
      const prevOverrides = loadCachedLanguageStatusOverrides();
      const targetDefault = SUPPORTED_LANGUAGES.find((l) => l.code === langCode);
      if (!targetDefault) return;

      const updated: LanguageStatusOverrides = { ...prevOverrides };
      if (nextStatus === targetDefault.status) {
        delete updated[langCode];
      } else {
        updated[langCode] = nextStatus;
      }

      // Ensure at least one language remains active
      const activeCount = SUPPORTED_LANGUAGES.filter(
        (l) => (updated[l.code] ?? l.status) === "active"
      ).length;
      if (activeCount === 0) {
        throw new Error("Phải có ít nhất 1 ngôn ngữ ở trạng thái Hoạt động.");
      }

      persistLanguageStatusCache(updated);
      setLanguageStatusOverrides(updated);

      try {
        const saved = await saveLanguageStatusOverridesToServer(updated);
        persistLanguageStatusCache(saved);
        setLanguageStatusOverrides(saved);
      } catch (err) {
        persistLanguageStatusCache(prevOverrides);
        setLanguageStatusOverrides(prevOverrides);
        throw err;
      }
    },
    []
  );

  const toggleLanguageStatus = useCallback(
    async (langCode: string): Promise<void> => {
      const current = supportedLanguages.find((l) => l.code === langCode);
      if (!current) return;
      const nextStatus: LanguageStatus = current.status === "active" ? "coming_soon" : "active";
      await setLanguageStatus(langCode, nextStatus);
    },
    [supportedLanguages, setLanguageStatus]
  );

  const resetLanguageStatuses = useCallback(async (): Promise<void> => {
    const prevOverrides = loadCachedLanguageStatusOverrides();
    const empty: LanguageStatusOverrides = {};
    persistLanguageStatusCache(empty);
    setLanguageStatusOverrides(empty);

    try {
      const saved = await saveLanguageStatusOverridesToServer(empty);
      persistLanguageStatusCache(saved);
      setLanguageStatusOverrides(saved);
    } catch (err) {
      persistLanguageStatusCache(prevOverrides);
      setLanguageStatusOverrides(prevOverrides);
      throw err;
    }
  }, []);

  const selectDraftLanguage = useCallback((code: string) => {
    setDraftLangCode(code);
  }, []);

  const saveLanguage = useCallback(async (overrideCode?: string) => {
    const targetCode = overrideCode || draftLangCode;
    setActiveLangCode(targetCode);
    setDraftLangCode(targetCode);
    if (typeof window !== "undefined") {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, JSON.stringify(targetCode));
      document.cookie = `${LANGUAGE_STORAGE_KEY}=${encodeURIComponent(targetCode)}; path=/; max-age=31536000; SameSite=Lax`;

      window.dispatchEvent(new Event("language-changed"));

      // Sync immediately to server before reload so DB holds new target language
      try {
        await flushAutoSyncNow(LANGUAGE_STORAGE_KEY);
      } catch (err) {
        console.error("Failed to sync language setting to server:", err);
      }

      window.location.href = "/";
    }
  }, [draftLangCode]);

  const setPrimaryLanguage = useCallback(
    async (code: string | null, options?: { switchNow?: boolean }): Promise<void> => {
      if (typeof window === "undefined") return;

      if (code === null) {
        localStorage.removeItem(PRIMARY_LANGUAGE_STORAGE_KEY);
        setPrimaryLangCode(null);
        window.dispatchEvent(new Event("language-changed"));
        autoSync(PRIMARY_LANGUAGE_STORAGE_KEY);
        return;
      }

      const target = supportedLanguages.find((l) => l.code === code);
      if (!target || target.status === "coming_soon") return;

      localStorage.setItem(PRIMARY_LANGUAGE_STORAGE_KEY, JSON.stringify(code));
      setPrimaryLangCode(code);

      if (options?.switchNow && code !== activeLangCode) {
        setActiveLangCode(code);
        setDraftLangCode(code);
        localStorage.setItem(LANGUAGE_STORAGE_KEY, JSON.stringify(code));
        document.cookie = `${LANGUAGE_STORAGE_KEY}=${encodeURIComponent(code)}; path=/; max-age=31536000; SameSite=Lax`;
        window.dispatchEvent(new Event("language-changed"));
        try {
          await flushAutoSyncNow([PRIMARY_LANGUAGE_STORAGE_KEY, LANGUAGE_STORAGE_KEY]);
        } catch (err) {
          console.error("Failed to sync primary language to server:", err);
        }
        window.location.href = "/";
        return;
      }

      window.dispatchEvent(new Event("language-changed"));
      autoSync(PRIMARY_LANGUAGE_STORAGE_KEY);
    },
    [supportedLanguages, activeLangCode]
  );

  const resetLanguage = useCallback(() => {
    clearLanguageSelection();
    if (typeof window !== "undefined") {
      window.location.href = "/";
    }
  }, []);

  const activeLanguage = supportedLanguages.find((l) => l.code === activeLangCode) || supportedLanguages[0];
  const draftLanguage = supportedLanguages.find((l) => l.code === draftLangCode) || supportedLanguages[0];
  const primaryLanguage = primaryLangCode
    ? supportedLanguages.find((l) => l.code === primaryLangCode) || null
    : null;

  const hasUnsavedChanges = draftLangCode !== activeLangCode;
  const hasCustomLanguageStatuses = Object.keys(languageStatusOverrides).length > 0;

  return {
    activeLangCode,
    draftLangCode,
    primaryLangCode,
    activeLanguage,
    draftLanguage,
    primaryLanguage,
    hasUnsavedChanges,
    isLanguageChosen,
    supportedLanguages,
    languageStatusOverrides,
    hasCustomLanguageStatuses,
    setLanguageStatus,
    toggleLanguageStatus,
    resetLanguageStatuses,
    selectDraftLanguage,
    saveLanguage,
    setPrimaryLanguage,
    resetLanguage,
  };
}


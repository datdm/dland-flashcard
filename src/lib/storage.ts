import { Curriculum, CurriculumsData } from "@/types";

const LESSONS_KEY = "flashcash-lessons";
const PROGRESS_KEY = "flashcash-progress";
const SETTINGS_KEY = "flashcash-settings";
const NOTEBOOKS_KEY = "flashcash-notebooks";
const CURRICULUMS_KEY = "flashcash-curriculums";
const GRAMMAR_COLLECTIONS_KEY = "flashcash-grammar-collections";
const GRAMMAR_PROGRESS_KEY = "flashcash-grammar-progress";
const KANJI_PROGRESS_KEY = "flashcash-kanji-progress";
const EXERCISE_PROGRESS_KEY = "flashcash-exercise-progress";
const CURRICULUM_HISTORY_KEY = "flashcash-curriculum-history";
const PRACTICE_HISTORY_KEY = "flashcash-practice-history";
const TARGET_LANGUAGE_KEY = "dland_target_language";
const PRIMARY_LANGUAGE_KEY = "dland_primary_language";
const KAIWA_PROGRESS_KEY = "dland_kaiwa_completed";
export const STREAK_KEY = "flashcash-streak";
const NAV_MENU_SETTINGS_KEY = "dland_nav_menu_settings";
const CUSTOM_EXAMS_KEY = "dland_custom_exams";
const EXAM_RESULTS_KEY = "dland_exam_results";
const BATTLE_HISTORY_KEY = "dland_battle_history";
const MAZII_HISTORY_KEY = "dland_mazii_history";

export const StorageKeys = {
  LESSONS: LESSONS_KEY,
  PROGRESS: PROGRESS_KEY,
  SETTINGS: SETTINGS_KEY,
  NOTEBOOKS: NOTEBOOKS_KEY,
  CURRICULUMS: CURRICULUMS_KEY,
  GRAMMAR_COLLECTIONS: GRAMMAR_COLLECTIONS_KEY,
  GRAMMAR_PROGRESS: GRAMMAR_PROGRESS_KEY,
  KANJI_PROGRESS: KANJI_PROGRESS_KEY,
  EXERCISE_PROGRESS: EXERCISE_PROGRESS_KEY,
  CURRICULUM_HISTORY: CURRICULUM_HISTORY_KEY,
  PRACTICE_HISTORY: PRACTICE_HISTORY_KEY,
  TARGET_LANGUAGE: TARGET_LANGUAGE_KEY,
  PRIMARY_LANGUAGE: PRIMARY_LANGUAGE_KEY,
  KAIWA_PROGRESS: KAIWA_PROGRESS_KEY,
  STREAK: STREAK_KEY,
  NAV_MENU_SETTINGS: NAV_MENU_SETTINGS_KEY,
  CUSTOM_EXAMS: CUSTOM_EXAMS_KEY,
  EXAM_RESULTS: EXAM_RESULTS_KEY,
  BATTLE_HISTORY: BATTLE_HISTORY_KEY,
  MAZII_HISTORY: MAZII_HISTORY_KEY,
  EXAM_PROGRESS_PREFIX: "dland_exam_progress_",
} as const;

export const ALL_STORAGE_KEYS = [
  LESSONS_KEY,
  PROGRESS_KEY,
  SETTINGS_KEY,
  NOTEBOOKS_KEY,
  CURRICULUMS_KEY,
  GRAMMAR_COLLECTIONS_KEY,
  GRAMMAR_PROGRESS_KEY,
  KANJI_PROGRESS_KEY,
  EXERCISE_PROGRESS_KEY,
  CURRICULUM_HISTORY_KEY,
  PRACTICE_HISTORY_KEY,
  TARGET_LANGUAGE_KEY,
  PRIMARY_LANGUAGE_KEY,
  KAIWA_PROGRESS_KEY,
  STREAK_KEY,
  NAV_MENU_SETTINGS_KEY,
  CUSTOM_EXAMS_KEY,
  EXAM_RESULTS_KEY,
  BATTLE_HISTORY_KEY,
  MAZII_HISTORY_KEY,
];

export function getItem<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function setItem<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(key, JSON.stringify(value));
}

export function removeItem(key: string): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(key);
}

export interface BackupPayload {
  version: string;
  scope: string;
  scopeName: string;
  exportedAt: string;
  data: Record<string, unknown>;
}

export interface ImportResult {
  success: boolean;
  scope: string;
  scopeName: string;
  notebookCount: number;
  vocabCount: number;
  practiceCount: number;
  message?: string;
  error?: string;
}

export function exportDataByScope(scope: "all" | "ja" | "en" | "de" | "ko" | "zh" = "all"): string {
  if (typeof window === "undefined") return "{}";

  const scopeNames: Record<string, string> = {
    all: "Toàn bộ hệ thống (Tất cả ngôn ngữ)",
    ja: "Tiếng Nhật (Japanese)",
    en: "Tiếng Anh (English)",
    de: "Tiếng Đức (German)",
    ko: "Tiếng Hàn (Korean)",
    zh: "Tiếng Trung (Chinese)",
  };

  const rawData: Record<string, unknown> = {};

  if (scope === "all") {
    for (const key of ALL_STORAGE_KEYS) {
      const raw = localStorage.getItem(key);
      if (raw) {
        try {
          rawData[key] = JSON.parse(raw);
        } catch {
          rawData[key] = raw;
        }
      }
    }
  } else {
    // 1. Notebooks: Filter by language
    const notebooksRaw = localStorage.getItem(StorageKeys.NOTEBOOKS);
    if (notebooksRaw) {
      try {
        const nbData = JSON.parse(notebooksRaw) as { notebooks: any[] };
        const filtered = (nbData.notebooks || []).filter(
          (nb: any) => (nb.lang || "ja") === scope
        );
        rawData[StorageKeys.NOTEBOOKS] = { notebooks: filtered };
      } catch {}
    }

    // 2. Practice History: Filter by language
    const practiceRaw = localStorage.getItem(StorageKeys.PRACTICE_HISTORY);
    if (practiceRaw) {
      try {
        const list = JSON.parse(practiceRaw) as any[];
        const filtered = list.filter((item: any) => (item.lang || "ja") === scope);
        rawData[StorageKeys.PRACTICE_HISTORY] = filtered;
      } catch {}
    }

    // 3. Language-specific Curriculum, Kaiwa, Grammar & Kanji
    if (scope === "ja") {
      const curriculums = localStorage.getItem(StorageKeys.CURRICULUMS);
      if (curriculums) rawData[StorageKeys.CURRICULUMS] = JSON.parse(curriculums);

      const kaiwa = localStorage.getItem(StorageKeys.KAIWA_PROGRESS);
      if (kaiwa) rawData[StorageKeys.KAIWA_PROGRESS] = JSON.parse(kaiwa);

      const grammar = localStorage.getItem(StorageKeys.GRAMMAR_COLLECTIONS);
      if (grammar) rawData[StorageKeys.GRAMMAR_COLLECTIONS] = JSON.parse(grammar);

      const grammarProg = localStorage.getItem(StorageKeys.GRAMMAR_PROGRESS);
      if (grammarProg) rawData[StorageKeys.GRAMMAR_PROGRESS] = JSON.parse(grammarProg);

      const kanjiProg = localStorage.getItem(StorageKeys.KANJI_PROGRESS);
      if (kanjiProg) rawData[StorageKeys.KANJI_PROGRESS] = JSON.parse(kanjiProg);

      const maziiHist = localStorage.getItem(StorageKeys.MAZII_HISTORY);
      if (maziiHist) {
        try {
          rawData[StorageKeys.MAZII_HISTORY] = JSON.parse(maziiHist);
        } catch {}
      }
    }

    // 4. Progress & History maps
    const curriculumHist = localStorage.getItem(StorageKeys.CURRICULUM_HISTORY);
    if (curriculumHist) {
      try {
        rawData[StorageKeys.CURRICULUM_HISTORY] = JSON.parse(curriculumHist);
      } catch {}
    }

    const progress = localStorage.getItem(StorageKeys.PROGRESS);
    if (progress) {
      try {
        rawData[StorageKeys.PROGRESS] = JSON.parse(progress);
      } catch {}
    }

    // 5. Global Streak & Settings
    const streak = localStorage.getItem(StorageKeys.STREAK);
    if (streak) rawData[StorageKeys.STREAK] = JSON.parse(streak);

    const settings = localStorage.getItem(StorageKeys.SETTINGS);
    if (settings) rawData[StorageKeys.SETTINGS] = JSON.parse(settings);

    rawData[StorageKeys.TARGET_LANGUAGE] = scope;
  }

  const payload: BackupPayload = {
    version: "2.0",
    scope,
    scopeName: scopeNames[scope] || scope,
    exportedAt: new Date().toISOString(),
    data: rawData,
  };

  return JSON.stringify(payload, null, 2);
}

export function exportAllData(): string {
  return exportDataByScope("all");
}

export function importScopedData(jsonString: string, mode: "merge" | "replace" = "merge"): ImportResult {
  if (typeof window === "undefined") {
    return { success: false, scope: "all", scopeName: "Lỗi", notebookCount: 0, vocabCount: 0, practiceCount: 0, error: "Window undefined" };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return { success: false, scope: "all", scopeName: "Lỗi", notebookCount: 0, vocabCount: 0, practiceCount: 0, error: "File backup JSON không hợp lệ." };
  }

  // Detect format: version 2.0 wrapped vs legacy flat format
  const isV2 = parsed && parsed.version && parsed.data;
  const payloadData: Record<string, unknown> = isV2 ? parsed.data : parsed;
  const scope = isV2 && parsed.scope ? parsed.scope : "all";
  const scopeName = isV2 && parsed.scopeName ? parsed.scopeName : (scope === "all" ? "Toàn bộ hệ thống" : scope.toUpperCase());

  let notebookCount = 0;
  let vocabCount = 0;
  let practiceCount = 0;

  if (mode === "replace" || scope === "all") {
    // Direct replacement
    for (const key of ALL_STORAGE_KEYS) {
      if (payloadData[key] !== undefined) {
        if (typeof payloadData[key] === "string") {
          localStorage.setItem(key, payloadData[key] as string);
        } else {
          localStorage.setItem(key, JSON.stringify(payloadData[key]));
        }
      }
    }
  } else {
    // Smart merge for specific language backup
    // 1. Merge Notebooks: Keep other languages, update/append this language's notebooks
    if (payloadData[StorageKeys.NOTEBOOKS]) {
      const incomingNbData = payloadData[StorageKeys.NOTEBOOKS] as { notebooks?: any[] };
      const incomingList = incomingNbData.notebooks || [];
      const currentNbRaw = localStorage.getItem(StorageKeys.NOTEBOOKS);
      const currentNbData = currentNbRaw ? JSON.parse(currentNbRaw) : { notebooks: [] };
      const currentList: any[] = currentNbData.notebooks || [];

      // Keep notebooks not matching this scope
      const otherNotebooks = currentList.filter((nb: any) => (nb.lang || "ja") !== scope);
      const mergedNotebooks = [...otherNotebooks, ...incomingList];
      localStorage.setItem(StorageKeys.NOTEBOOKS, JSON.stringify({ notebooks: mergedNotebooks }));

      notebookCount = incomingList.length;
      vocabCount = incomingList.reduce((acc: number, nb: any) => acc + (nb.vocabulary?.length || 0), 0);
    }

    // 2. Merge Practice History: Filter incoming and merge uniquely by ID
    if (payloadData[StorageKeys.PRACTICE_HISTORY]) {
      const incomingHistory = (payloadData[StorageKeys.PRACTICE_HISTORY] as any[]) || [];
      const currentHistRaw = localStorage.getItem(StorageKeys.PRACTICE_HISTORY);
      const currentHist: any[] = currentHistRaw ? JSON.parse(currentHistRaw) : [];

      const existingIds = new Set(currentHist.map((item: any) => item.id));
      const newItems = incomingHistory.filter((item: any) => !existingIds.has(item.id));
      const mergedHistory = [...newItems, ...currentHist].slice(0, 150);
      localStorage.setItem(StorageKeys.PRACTICE_HISTORY, JSON.stringify(mergedHistory));
      practiceCount = incomingHistory.length;
    }

    // 3. Merge Curriculum History
    if (payloadData[StorageKeys.CURRICULUM_HISTORY]) {
      const incomingCurHist = (payloadData[StorageKeys.CURRICULUM_HISTORY] as any[]) || [];
      const currentCurRaw = localStorage.getItem(StorageKeys.CURRICULUM_HISTORY);
      const currentCurHist: any[] = currentCurRaw ? JSON.parse(currentCurRaw) : [];
      const existingLessonIds = new Set(currentCurHist.map((item: any) => item.lessonId));
      const newLessons = incomingCurHist.filter((item: any) => !existingLessonIds.has(item.lessonId));
      localStorage.setItem(StorageKeys.CURRICULUM_HISTORY, JSON.stringify([...currentCurHist, ...newLessons]));
    }

    // 4. Merge Progress Map
    if (payloadData[StorageKeys.PROGRESS]) {
      const incomingProgress = (payloadData[StorageKeys.PROGRESS] as Record<string, any>) || {};
      const currentProgRaw = localStorage.getItem(StorageKeys.PROGRESS);
      const currentProgress = currentProgRaw ? JSON.parse(currentProgRaw) : {};
      const mergedProg = { ...currentProgress, ...incomingProgress };
      localStorage.setItem(StorageKeys.PROGRESS, JSON.stringify(mergedProg));
    }

    // 5. If Japanese scope, merge Kaiwa, Grammar & Kanji
    if (scope === "ja") {
      if (payloadData[StorageKeys.KAIWA_PROGRESS]) {
        localStorage.setItem(StorageKeys.KAIWA_PROGRESS, JSON.stringify(payloadData[StorageKeys.KAIWA_PROGRESS]));
      }
      if (payloadData[StorageKeys.GRAMMAR_COLLECTIONS]) {
        localStorage.setItem(StorageKeys.GRAMMAR_COLLECTIONS, JSON.stringify(payloadData[StorageKeys.GRAMMAR_COLLECTIONS]));
      }
      if (payloadData[StorageKeys.GRAMMAR_PROGRESS]) {
        localStorage.setItem(StorageKeys.GRAMMAR_PROGRESS, JSON.stringify(payloadData[StorageKeys.GRAMMAR_PROGRESS]));
      }
      if (payloadData[StorageKeys.KANJI_PROGRESS]) {
        localStorage.setItem(StorageKeys.KANJI_PROGRESS, JSON.stringify(payloadData[StorageKeys.KANJI_PROGRESS]));
      }
      if (payloadData[StorageKeys.MAZII_HISTORY]) {
        const incomingMazii = Array.isArray(payloadData[StorageKeys.MAZII_HISTORY])
          ? (payloadData[StorageKeys.MAZII_HISTORY] as any[])
          : [];
        const currentMaziiRaw = localStorage.getItem(StorageKeys.MAZII_HISTORY);
        let currentMazii: any[] = [];
        try {
          const parsedCurr = currentMaziiRaw ? JSON.parse(currentMaziiRaw) : [];
          if (Array.isArray(parsedCurr)) currentMazii = parsedCurr;
        } catch {}
        const seenQueries = new Set(incomingMazii.map((item: any) => item?.query));
        const mergedMazii = [
          ...incomingMazii,
          ...currentMazii.filter((item: any) => !seenQueries.has(item?.query)),
        ].slice(0, 50);
        localStorage.setItem(StorageKeys.MAZII_HISTORY, JSON.stringify(mergedMazii));
      }
    }
  }

  // Count if all format
  if (scope === "all" && payloadData[StorageKeys.NOTEBOOKS]) {
    const nbData = payloadData[StorageKeys.NOTEBOOKS] as { notebooks?: any[] };
    const nbs = nbData?.notebooks || [];
    notebookCount = nbs.length;
    vocabCount = nbs.reduce((acc: number, nb: any) => acc + (nb.vocabulary?.length || 0), 0);
    if (Array.isArray(payloadData[StorageKeys.PRACTICE_HISTORY])) {
      practiceCount = (payloadData[StorageKeys.PRACTICE_HISTORY] as any[]).length;
    }
  }

  // Dispatch all UI sync events across browser
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("notebooks-updated"));
    window.dispatchEvent(new Event("practice-history-updated"));
    window.dispatchEvent(new Event("settings-updated"));
    window.dispatchEvent(new Event("curriculum-updated"));
    window.dispatchEvent(new Event("language-changed"));
    window.dispatchEvent(new Event("storage"));
  }

  return {
    success: true,
    scope,
    scopeName,
    notebookCount,
    vocabCount,
    practiceCount,
  };
}

export function importAllData(jsonString: string): void {
  importScopedData(jsonString, "merge");
}

export interface CurriculumImportFormat {
  curriculum: string;
  lessons: Array<{
    name: string;
    vocabulary: Array<{
      kanji?: string;
      hiragana?: string;
      onyomi?: string;
      meaning?: string;
      phonetic?: string;
    }>;
  }>;
}

/**
 * Import curriculum JSON into both Lessons and Curriculums systems
 * Returns { lessonCount, vocabularyCount, error? }
 */
export function importCurriculumJson(jsonString: string): { lessonCount: number; vocabularyCount: number; error?: string } {
  if (typeof window === "undefined") return { lessonCount: 0, vocabularyCount: 0 };

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return { lessonCount: 0, vocabularyCount: 0, error: "JSON không hợp lệ." };
  }

  const data = parsed as CurriculumImportFormat;
  if (!data.curriculum || !Array.isArray(data.lessons)) {
    return { lessonCount: 0, vocabularyCount: 0, error: 'JSON phải có "curriculum" và "lessons".' };
  }

  let totalVocab = 0;

  // Import into Lessons system
  const lessonData = getItem<Record<string, unknown>>(LESSONS_KEY) || {};
  const lessons = (lessonData.lessons as unknown[]) || [];

  for (const lesson of data.lessons) {
    if (!lesson.name || !Array.isArray(lesson.vocabulary)) continue;

    const lessonId = `lesson-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const vocabulary = lesson.vocabulary.map((v, idx) => ({
      id: `v-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      kanji: v.kanji || undefined,
      hiragana: v.hiragana || undefined,
      onyomi: v.onyomi || undefined,
      meaning: v.meaning || undefined,
      phonetic: v.phonetic || undefined,
    }));

    totalVocab += vocabulary.length;
    (lessons as unknown[]).push({
      id: lessonId,
      name: lesson.name,
      curriculum: data.curriculum,
      level: undefined,
      vocabulary,
    });
  }

  if (lessons.length > 0) {
    setItem(LESSONS_KEY, { lessons });
  }

  // Return counts for UI
  return { lessonCount: data.lessons.length, vocabularyCount: totalVocab };
}

/**
 * Legacy no-op: sample curriculum injection disabled so user accounts only display real data.
 */
export function initializeSampleData(): void {
  // Intentionally disabled — do not inject sample data into user storage.
}

// Streak tracking (per-language)
export interface StreakData {
  currentStreak: number;
  longestStreak: number;
  lastStreakDate: string;
}

interface StoredStreakPayload extends Partial<StreakData> {
  byLanguage?: Record<string, Partial<StreakData> & { bestStreak?: number; lastStudyDate?: string | null }>;
  bestStreak?: number;
  lastStudyDate?: string | null;
}

export function getActiveLanguageCode(): string {
  if (typeof window === "undefined") return "ja";
  const raw = localStorage.getItem(TARGET_LANGUAGE_KEY);
  if (!raw) return "ja";
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === "string" && parsed.trim()) {
      return parsed.trim();
    }
  } catch {
    const cleaned = raw.replace(/^"|"$/g, "").trim();
    if (cleaned) return cleaned;
  }
  return "ja";
}

function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeDateKey(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    const prefix = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
    return prefix ? prefix[1] : "";
  }
  return getLocalDateKey(parsed);
}

function diffCalendarDays(fromDateKey: string, toDateKey: string): number | null {
  const normFrom = normalizeDateKey(fromDateKey);
  const normTo = normalizeDateKey(toDateKey);
  const fromMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normFrom);
  const toMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normTo);
  if (!fromMatch || !toMatch) return null;
  const fromUtc = Date.UTC(
    Number(fromMatch[1]),
    Number(fromMatch[2]) - 1,
    Number(fromMatch[3])
  );
  const toUtc = Date.UTC(
    Number(toMatch[1]),
    Number(toMatch[2]) - 1,
    Number(toMatch[3])
  );
  return Math.round((toUtc - fromUtc) / (1000 * 60 * 60 * 24));
}

function sanitizeStreakEntry(
  raw?: Partial<StreakData> & { bestStreak?: number; lastStudyDate?: string | null }
): StreakData {
  if (!raw || typeof raw !== "object") {
    return { currentStreak: 0, longestStreak: 0, lastStreakDate: "" };
  }
  const currentStreak =
    typeof raw.currentStreak === "number" && Number.isFinite(raw.currentStreak) && raw.currentStreak >= 0
      ? Math.floor(raw.currentStreak)
      : 0;
  const rawLongest =
    typeof raw.longestStreak === "number" && Number.isFinite(raw.longestStreak)
      ? raw.longestStreak
      : typeof raw.bestStreak === "number" && Number.isFinite(raw.bestStreak)
      ? raw.bestStreak
      : 0;
  const longestStreak = Math.max(currentStreak, Math.max(0, Math.floor(rawLongest)));
  const rawDate =
    typeof raw.lastStreakDate === "string" && raw.lastStreakDate
      ? raw.lastStreakDate
      : typeof raw.lastStudyDate === "string" && raw.lastStudyDate
      ? raw.lastStudyDate
      : "";
  const lastStreakDate = normalizeDateKey(rawDate);
  return { currentStreak, longestStreak, lastStreakDate };
}

function readStoredStreakPayload(): StoredStreakPayload {
  if (typeof window === "undefined") return {};
  const data = localStorage.getItem(STREAK_KEY);
  if (!data) return {};
  try {
    const parsed = JSON.parse(data);
    return parsed && typeof parsed === "object" ? (parsed as StoredStreakPayload) : {};
  } catch {
    return {};
  }
}

function readRawStoredStreak(langCode: string): StreakData {
  const payload = readStoredStreakPayload();
  if (payload.byLanguage && typeof payload.byLanguage === "object") {
    const langEntry = payload.byLanguage[langCode];
    if (langEntry) {
      return sanitizeStreakEntry(langEntry);
    }
    // If byLanguage exists but this language has no entry yet, only fall back to legacy top-level for "ja"
    if (langCode === "ja" && Object.keys(payload.byLanguage).length === 0) {
      return sanitizeStreakEntry(payload);
    }
    return { currentStreak: 0, longestStreak: 0, lastStreakDate: "" };
  }
  // Legacy single-object format (pre-multi-language): attribute to Japanese ("ja")
  if (langCode === "ja") {
    return sanitizeStreakEntry(payload);
  }
  return { currentStreak: 0, longestStreak: 0, lastStreakDate: "" };
}

function inferLanguageFromItemId(id: string): string {
  const lower = id.toLowerCase();
  if (
    lower.startsWith("en-") ||
    lower.startsWith("en_") ||
    lower.startsWith("ielts-") ||
    lower.startsWith("eviu-") ||
    lower.includes("-en-")
  ) {
    return "en";
  }
  if (
    lower.startsWith("de-") ||
    lower.startsWith("de_") ||
    lower.startsWith("goethe-") ||
    lower.includes("-de-")
  ) {
    return "de";
  }
  if (
    lower.startsWith("ko-") ||
    lower.startsWith("ko_") ||
    lower.startsWith("topik-") ||
    lower.includes("-ko-")
  ) {
    return "ko";
  }
  if (
    lower.startsWith("zh-") ||
    lower.startsWith("zh_") ||
    lower.startsWith("hsk-") ||
    lower.includes("-zh-")
  ) {
    return "zh";
  }
  return "ja";
}

function buildLocalItemLanguageMaps(): {
  vocabLangMap: Map<string, string>;
  grammarLangMap: Map<string, string>;
} {
  const vocabLangMap = new Map<string, string>();
  const grammarLangMap = new Map<string, string>();
  if (typeof window === "undefined") {
    return { vocabLangMap, grammarLangMap };
  }

  const rawNotebooks = localStorage.getItem(NOTEBOOKS_KEY);
  if (rawNotebooks) {
    try {
      const notebooks = JSON.parse(rawNotebooks) as Array<{
        lang?: string;
        vocabulary?: Array<{ id?: string }>;
      }>;
      if (Array.isArray(notebooks)) {
        for (const nb of notebooks) {
          const lang = nb?.lang || "ja";
          for (const v of nb?.vocabulary || []) {
            if (v?.id) vocabLangMap.set(v.id, lang);
          }
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  const rawGrammarCollections = localStorage.getItem(GRAMMAR_COLLECTIONS_KEY);
  if (rawGrammarCollections) {
    try {
      const collections = JSON.parse(rawGrammarCollections) as Array<{
        lang?: string;
        grammarPoints?: Array<{ id?: string }>;
      }>;
      if (Array.isArray(collections)) {
        for (const col of collections) {
          const lang = col?.lang || "ja";
          for (const g of col?.grammarPoints || []) {
            if (g?.id) grammarLangMap.set(g.id, lang);
          }
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  return { vocabLangMap, grammarLangMap };
}

function collectLocalActivityDates(today: string, langCode: string): string[] {
  if (typeof window === "undefined") return [];
  const dateSet = new Set<string>();
  const { vocabLangMap, grammarLangMap } = buildLocalItemLanguageMaps();

  const addTimestamp = (ts: unknown) => {
    if (typeof ts !== "string" || !ts) return;
    const key = normalizeDateKey(ts);
    if (!key) return;
    const diff = diffCalendarDays(key, today);
    if (diff !== null && diff >= 0) {
      dateSet.add(key);
    }
  };

  const scanLearnedMap = (storageKey: string, explicitLangMap?: Map<string, string>) => {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Record<string, { learned?: boolean; learnedAt?: string }>;
      if (!parsed || typeof parsed !== "object") return;
      for (const [id, entry] of Object.entries(parsed)) {
        if (!entry || !entry.learned || !entry.learnedAt) continue;
        const itemLang = explicitLangMap?.get(id) ?? inferLanguageFromItemId(id);
        if (itemLang !== langCode) continue;
        addTimestamp(entry.learnedAt);
      }
    } catch {
      // Ignore malformed JSON
    }
  };

  scanLearnedMap(PROGRESS_KEY, vocabLangMap);
  scanLearnedMap(GRAMMAR_PROGRESS_KEY, grammarLangMap);
  scanLearnedMap(KANJI_PROGRESS_KEY);

  const rawExercises = localStorage.getItem(EXERCISE_PROGRESS_KEY);
  if (rawExercises) {
    try {
      const parsed = JSON.parse(rawExercises) as Record<
        string,
        { passedAt?: string; testPassedAt?: string; readingPassedAt?: string }
      >;
      if (parsed && typeof parsed === "object") {
        for (const [lessonId, entry] of Object.entries(parsed)) {
          if (!entry || typeof entry !== "object") continue;
          if (inferLanguageFromItemId(lessonId) !== langCode) continue;
          if (entry.passedAt) addTimestamp(entry.passedAt);
          if (entry.testPassedAt) addTimestamp(entry.testPassedAt);
          if (entry.readingPassedAt) addTimestamp(entry.readingPassedAt);
        }
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  return Array.from(dateSet).sort();
}

interface DerivedActivityStreak {
  currentStreak: number;
  streakEndingYesterday: number;
  longestStreak: number;
  lastStreakDate: string;
}

function deriveStreakFromActivity(today: string, langCode: string): DerivedActivityStreak {
  const sortedDates = collectLocalActivityDates(today, langCode);
  if (sortedDates.length === 0) {
    return {
      currentStreak: 0,
      streakEndingYesterday: 0,
      longestStreak: 0,
      lastStreakDate: "",
    };
  }

  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < sortedDates.length; i++) {
    const diff = diffCalendarDays(sortedDates[i - 1], sortedDates[i]);
    if (diff === 1) {
      run += 1;
    } else if (diff !== 0) {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
  }

  const lastStreakDate = sortedDates[sortedDates.length - 1];
  const diffToToday = diffCalendarDays(lastStreakDate, today);

  // Compute consecutive run ending at the latest recorded date (if today or yesterday)
  let currentStreak = 0;
  if (diffToToday === 0 || diffToToday === 1) {
    currentStreak = 1;
    for (let i = sortedDates.length - 2; i >= 0; i--) {
      const diff = diffCalendarDays(sortedDates[i], sortedDates[i + 1]);
      if (diff === 1) {
        currentStreak += 1;
      } else {
        break;
      }
    }
  }

  // Compute consecutive run ending strictly at yesterday (for safe updateStreak calculation)
  let streakEndingYesterday = 0;
  const yesterdayIdx = sortedDates.findIndex((d) => diffCalendarDays(d, today) === 1);
  if (yesterdayIdx !== -1) {
    streakEndingYesterday = 1;
    for (let i = yesterdayIdx - 1; i >= 0; i--) {
      const diff = diffCalendarDays(sortedDates[i], sortedDates[i + 1]);
      if (diff === 1) {
        streakEndingYesterday += 1;
      } else {
        break;
      }
    }
  }

  return {
    currentStreak,
    streakEndingYesterday,
    longestStreak,
    lastStreakDate,
  };
}

export function getStreak(langCode?: string): StreakData {
  if (typeof window === "undefined") {
    return { currentStreak: 0, longestStreak: 0, lastStreakDate: "" };
  }
  const targetLang = langCode || getActiveLanguageCode();
  const today = getLocalDateKey();
  const stored = readRawStoredStreak(targetLang);
  const derived = deriveStreakFromActivity(today, targetLang);

  const storedDiff = stored.lastStreakDate ? diffCalendarDays(stored.lastStreakDate, today) : null;
  // Stored streak remains active if user studied today (0), yesterday (1), or clock shifted slightly backwards (<= 0).
  // If user missed at least one full day (daysDiff > 1), stored streak has expired (0).
  const storedActive = storedDiff !== null && storedDiff <= 1 ? stored.currentStreak : 0;

  let currentStreak: number;
  let lastStreakDate: string;

  if (storedDiff === 1 && derived.lastStreakDate === today) {
    // Stored streak was up-to-date through yesterday and activity already exists for today
    currentStreak = Math.max(storedActive + 1, derived.currentStreak);
    lastStreakDate = today;
  } else if (derived.currentStreak > storedActive) {
    currentStreak = derived.currentStreak;
    lastStreakDate = derived.lastStreakDate;
  } else if (storedActive > 0) {
    currentStreak = storedActive;
    lastStreakDate =
      derived.lastStreakDate && stored.lastStreakDate && derived.lastStreakDate > stored.lastStreakDate
        ? derived.lastStreakDate
        : stored.lastStreakDate;
  } else {
    currentStreak = 0;
    lastStreakDate =
      derived.lastStreakDate && stored.lastStreakDate
        ? derived.lastStreakDate > stored.lastStreakDate
          ? derived.lastStreakDate
          : stored.lastStreakDate
        : stored.lastStreakDate || derived.lastStreakDate;
  }

  const longestStreak = Math.max(stored.longestStreak, derived.longestStreak, currentStreak);
  return { currentStreak, longestStreak, lastStreakDate };
}

function writeStreakForLanguage(langCode: string, next: StreakData): void {
  const existingPayload = readStoredStreakPayload();
  const byLanguage: Record<string, StreakData> = {};

  if (existingPayload.byLanguage && typeof existingPayload.byLanguage === "object") {
    for (const [k, v] of Object.entries(existingPayload.byLanguage)) {
      byLanguage[k] = sanitizeStreakEntry(v);
    }
  } else if (existingPayload.lastStreakDate || existingPayload.lastStudyDate || existingPayload.currentStreak) {
    // Preserve legacy top-level streak under "ja" before writing multi-language map
    byLanguage["ja"] = sanitizeStreakEntry(existingPayload);
  }

  byLanguage[langCode] = next;

  const updatedPayload: StoredStreakPayload = {
    byLanguage,
    // Keep top-level fields aligned with the most recently updated language for compatibility
    currentStreak: next.currentStreak,
    longestStreak: next.longestStreak,
    lastStreakDate: next.lastStreakDate,
  };

  localStorage.setItem(STREAK_KEY, JSON.stringify(updatedPayload));
  window.dispatchEvent(new Event("streak-updated"));
}

export function updateStreak(langCode?: string): void {
  if (typeof window === "undefined") return;
  const targetLang = langCode || getActiveLanguageCode();
  const today = getLocalDateKey();
  const stored = readRawStoredStreak(targetLang);
  const derived = deriveStreakFromActivity(today, targetLang);

  if (stored.lastStreakDate === today) {
    const reconciledCurrent = Math.max(1, stored.currentStreak, derived.currentStreak);
    const reconciledLongest = Math.max(stored.longestStreak, derived.longestStreak, reconciledCurrent);
    if (reconciledCurrent === stored.currentStreak && reconciledLongest === stored.longestStreak) {
      return;
    }
    writeStreakForLanguage(targetLang, {
      currentStreak: reconciledCurrent,
      longestStreak: reconciledLongest,
      lastStreakDate: today,
    });
    return;
  }

  let fromStored = 1;
  if (stored.lastStreakDate) {
    const daysDiff = diffCalendarDays(stored.lastStreakDate, today);
    if (daysDiff === 1) {
      fromStored = Math.max(1, stored.currentStreak + 1);
    } else if (daysDiff !== null && daysDiff <= 0) {
      // Clock/timezone shifted backwards: preserve current streak without resetting
      fromStored = Math.max(1, stored.currentStreak);
    } else {
      fromStored = 1;
    }
  }

  const fromDerived =
    derived.streakEndingYesterday > 0
      ? derived.streakEndingYesterday + 1
      : Math.max(1, derived.currentStreak);

  const currentStreak = Math.max(fromStored, fromDerived);
  const longestStreak = Math.max(stored.longestStreak, derived.longestStreak, currentStreak);

  writeStreakForLanguage(targetLang, {
    currentStreak,
    longestStreak,
    lastStreakDate: today,
  });
}

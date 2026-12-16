import { BattleLevel, BattleScriptMode, BattleWord } from "@/types/battle";
import { getAuthToken } from "./syncService";

const RAW_API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

/** Persistent single-process Express backend URL for real-time Battle rooms & SSE */
export const BATTLE_API_BASE = `${RAW_API_URL.replace(/\/+$/, "")}/api/battle`;

/** Build JSON headers with Bearer JWT token for authenticated Battle API requests */
export function getBattleAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getAuthToken();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {}),
  };
}

const RECENT_WORDS_STORAGE_KEY = "dland_battle_recent_ai_words_v2";

function readClientRecentWords(cacheKey: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_WORDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    return Array.isArray(parsed[cacheKey]) ? parsed[cacheKey] : [];
  } catch {
    return [];
  }
}

function saveClientRecentWords(cacheKey: string, words: BattleWord[]): void {
  if (typeof window === "undefined" || words.length === 0) return;
  try {
    const raw = window.localStorage.getItem(RECENT_WORDS_STORAGE_KEY);
    const parsed: Record<string, string[]> = raw ? JSON.parse(raw) : {};
    const prev = Array.isArray(parsed[cacheKey]) ? parsed[cacheKey] : [];
    const incoming: string[] = [];
    for (const w of words) {
      if (w.kanji) incoming.push(w.kanji);
      if (w.hiragana) incoming.push(w.hiragana);
    }
    parsed[cacheKey] = Array.from(new Set([...prev, ...incoming])).slice(-120);
    window.localStorage.setItem(RECENT_WORDS_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage errors
  }
}

export async function generateBattleWordsForRoom(params: {
  level: BattleLevel;
  topicId: string;
  topicName: string;
  wordCount: number;
  scriptMode: BattleScriptMode;
}): Promise<{ words: BattleWord[]; generatedByAI: boolean; topicName: string }> {
  const cacheKey = `${params.level}::${params.topicName.trim().toLowerCase()}`;
  const excludeWords = readClientRecentWords(cacheKey);

  try {
    const res = await fetch("/api/battle/words/generate", {
      method: "POST",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-Silent-Loading": "1",
      },
      body: JSON.stringify({
        ...params,
        excludeWords,
        nonce: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      }),
    });
    if (!res.ok) {
      return { words: [], generatedByAI: false, topicName: params.topicName };
    }
    const data = await res.json();
    const words = Array.isArray(data.words) ? (data.words as BattleWord[]) : [];
    const resolvedTopicName =
      typeof data.topicName === "string" && data.topicName.trim() ? data.topicName : params.topicName;
    if (words.length > 0) {
      saveClientRecentWords(`${params.level}::${resolvedTopicName.trim().toLowerCase()}`, words);
    }
    return {
      words,
      generatedByAI: Boolean(data.generatedByAI),
      topicName: resolvedTopicName,
    };
  } catch {
    return { words: [], generatedByAI: false, topicName: params.topicName };
  }
}

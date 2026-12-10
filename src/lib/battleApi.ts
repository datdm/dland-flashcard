import { BattleLevel, BattleScriptMode, BattleWord } from "@/types/battle";

const RAW_API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

/** Persistent single-process Express backend URL for real-time Battle rooms & SSE */
export const BATTLE_API_BASE = `${RAW_API_URL.replace(/\/+$/, "")}/api/battle`;

const RECENT_WORDS_STORAGE_KEY = "dland_battle_recent_ai_words_v1";

function readClientRecentWords(cacheKey: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(RECENT_WORDS_STORAGE_KEY);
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
    const raw = window.sessionStorage.getItem(RECENT_WORDS_STORAGE_KEY);
    const parsed: Record<string, string[]> = raw ? JSON.parse(raw) : {};
    const prev = Array.isArray(parsed[cacheKey]) ? parsed[cacheKey] : [];
    const incoming = words.map((w) => w.kanji || w.hiragana).filter(Boolean);
    parsed[cacheKey] = Array.from(new Set([...prev, ...incoming])).slice(-60);
    window.sessionStorage.setItem(RECENT_WORDS_STORAGE_KEY, JSON.stringify(parsed));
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
      headers: {
        "Content-Type": "application/json",
        "X-Silent-Loading": "1",
      },
      body: JSON.stringify({
        ...params,
        excludeWords,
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

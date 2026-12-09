import { BattleLevel, BattleScriptMode, BattleWord } from "@/types/battle";

const RAW_API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

/** Persistent single-process Express backend URL for real-time Battle rooms & SSE */
export const BATTLE_API_BASE = `${RAW_API_URL.replace(/\/+$/, "")}/api/battle`;

export async function generateBattleWordsForRoom(params: {
  level: BattleLevel;
  topicId: string;
  topicName: string;
  wordCount: number;
  scriptMode: BattleScriptMode;
}): Promise<{ words: BattleWord[]; generatedByAI: boolean; topicName: string }> {
  try {
    const res = await fetch("/api/battle/words/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Silent-Loading": "1",
      },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      return { words: [], generatedByAI: false, topicName: params.topicName };
    }
    const data = await res.json();
    return {
      words: Array.isArray(data.words) ? (data.words as BattleWord[]) : [],
      generatedByAI: Boolean(data.generatedByAI),
      topicName: typeof data.topicName === "string" && data.topicName.trim() ? data.topicName : params.topicName,
    };
  } catch {
    return { words: [], generatedByAI: false, topicName: params.topicName };
  }
}

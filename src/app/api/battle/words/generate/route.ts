import { NextRequest, NextResponse } from "next/server";
import { generateBattleWordsWithAI, resolveBasicTopicName } from "@/lib/battleAiVocab";
import { BattleLevel, BattleScriptMode } from "@/types/battle";
import { enforceNextApiRateLimit } from "@/lib/apiSecurity";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const rateLimited = enforceNextApiRateLimit(req, {
    key: "battle-ai-words",
    limit: 20,
    windowMs: 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
    }

    const rawLevel = typeof body.level === "string" ? body.level : "N5";
    const level: BattleLevel = (["N5", "N4", "N3", "N2", "ALL"].includes(rawLevel)
      ? rawLevel
      : "N5") as BattleLevel;

    const rawScript = typeof body.scriptMode === "string" ? body.scriptMode : "auto";
    const scriptMode: BattleScriptMode = (["auto", "kanji", "kana"].includes(rawScript)
      ? rawScript
      : "auto") as BattleScriptMode;

    const rawWordCount = typeof body.wordCount === "number" ? body.wordCount : Number(body.wordCount);
    const wordCount = Number.isFinite(rawWordCount)
      ? Math.max(5, Math.min(100, Math.round(rawWordCount)))
      : 20;

    const topicId =
      typeof body.topicId === "string" && body.topicId.trim() ? body.topicId.trim() : "daily-life";
    const rawTopicName = typeof body.topicName === "string" ? body.topicName.trim() : "";
    const topicName = resolveBasicTopicName(topicId, rawTopicName);

    const excludeWords = Array.isArray(body.excludeWords)
      ? body.excludeWords
          .filter((w): w is string => typeof w === "string" && w.trim().length > 0)
          .slice(-120)
      : [];

    const { words, generatedByAI } = await generateBattleWordsWithAI({
      level,
      topicId,
      topicName,
      wordCount,
      scriptMode,
      excludeWords,
    });

    return NextResponse.json(
      { words, generatedByAI, topicName },
      { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
    );
  } catch (err) {
    console.error("Failed to generate battle words:", err);
    return NextResponse.json(
      { error: "Không thể sinh bộ từ vựng lúc này." },
      { status: 500 }
    );
  }
}

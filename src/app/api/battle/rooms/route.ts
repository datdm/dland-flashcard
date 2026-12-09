import { NextRequest, NextResponse } from "next/server";
import { createBattleRoom, listBattleRooms } from "@/lib/battleServerStore";
import { generateBattleWordsWithAI, resolveBasicTopicName } from "@/lib/battleAiVocab";
import { BattleLevel, BattleScriptMode } from "@/types/battle";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const rooms = listBattleRooms();
    return NextResponse.json({ rooms });
  } catch (err) {
    console.error("Failed to list battle rooms:", err);
    return NextResponse.json(
      { error: "Không thể tải danh sách phòng đấu." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
    }

    const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";
    const playerName = typeof body.playerName === "string" ? body.playerName.trim() : "";

    if (!playerId) {
      return NextResponse.json({ error: "Thiếu mã định danh người chơi." }, { status: 400 });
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

    const topicId = typeof body.topicId === "string" && body.topicId.trim() ? body.topicId.trim() : "daily-life";
    const rawTopicName = typeof body.topicName === "string" ? body.topicName.trim() : "";
    const topicName = resolveBasicTopicName(topicId, rawTopicName);

    const { words, generatedByAI } = await generateBattleWordsWithAI({
      level,
      topicId,
      topicName,
      wordCount,
      scriptMode,
    });

    const result = createBattleRoom({
      roomName: typeof body.roomName === "string" ? body.roomName : undefined,
      level,
      topicId,
      topicName,
      customWords: words,
      wordCount,
      maxHp: typeof body.maxHp === "number" ? body.maxHp : Number(body.maxHp),
      scriptMode,
      answerMode: typeof body.answerMode === "string" ? body.answerMode : "input",
      playerId,
      playerName: playerName || "Võ sĩ Đỏ",
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ room: result.room, generatedByAI }, { status: 201 });
  } catch (err) {
    console.error("Failed to create battle room:", err);
    return NextResponse.json(
      { error: "Không thể tạo phòng đấu lúc này." },
      { status: 500 }
    );
  }
}

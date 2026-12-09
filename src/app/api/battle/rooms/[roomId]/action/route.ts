import { NextRequest, NextResponse } from "next/server";
import { getBattleRoomPublic, isValidRoomId, performBattleAction } from "@/lib/battleServerStore";
import { generateBattleWordsWithAI } from "@/lib/battleAiVocab";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_ACTIONS = new Set([
  "toggle_ready",
  "start",
  "submit_answer",
  "skip_word",
  "leave",
  "rematch",
  "switch_to_player",
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await context.params;
  const code = (roomId || "").toUpperCase();
  if (!isValidRoomId(code)) {
    return NextResponse.json({ error: "Mã phòng không hợp lệ." }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const action = typeof body.action === "string" ? body.action : "";
  const answer = typeof body.answer === "string" ? body.answer : undefined;

  if (!userId || !ALLOWED_ACTIONS.has(action)) {
    return NextResponse.json({ error: "Hành động không hợp lệ." }, { status: 400 });
  }

  let rematchWords = undefined;
  if (action === "rematch") {
    const existingRoom = getBattleRoomPublic(code);
    if (existingRoom && existingRoom.status === "finished" && existingRoom.player1 && existingRoom.player2) {
      const generated = await generateBattleWordsWithAI({
        level: existingRoom.config.level,
        topicId: existingRoom.config.topicId,
        topicName: existingRoom.config.topicName,
        wordCount: existingRoom.config.wordCount,
        scriptMode: existingRoom.config.scriptMode,
      });
      rematchWords = generated.words;
    }
  }

  const result = performBattleAction({
    roomId: code,
    userId,
    action: action as
      | "toggle_ready"
      | "start"
      | "submit_answer"
      | "skip_word"
      | "leave"
      | "rematch"
      | "switch_to_player",
    answer,
    rematchWords,
  });

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json(result);
}

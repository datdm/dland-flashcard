import { NextRequest, NextResponse } from "next/server";
import { createBattleRoom, listBattleRooms } from "@/lib/battleServerStore";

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

    const result = createBattleRoom({
      roomName: typeof body.roomName === "string" ? body.roomName : undefined,
      level: typeof body.level === "string" ? body.level : "N5",
      topicId: typeof body.topicId === "string" ? body.topicId : "ALL",
      wordCount: typeof body.wordCount === "number" ? body.wordCount : Number(body.wordCount),
      maxHp: typeof body.maxHp === "number" ? body.maxHp : Number(body.maxHp),
      scriptMode: typeof body.scriptMode === "string" ? body.scriptMode : "auto",
      playerId,
      playerName: playerName || "Võ sĩ Đỏ",
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ room: result.room }, { status: 201 });
  } catch (err) {
    console.error("Failed to create battle room:", err);
    return NextResponse.json(
      { error: "Không thể tạo phòng đấu lúc này." },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getBattleRoomPublic, isValidRoomId } from "@/lib/battleServerStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await context.params;
  const code = (roomId || "").toUpperCase();
  if (!isValidRoomId(code)) {
    return NextResponse.json({ error: "Mã phòng không hợp lệ." }, { status: 400 });
  }

  const room = getBattleRoomPublic(code);
  if (!room) {
    return NextResponse.json(
      { error: "Phòng đấu không tồn tại hoặc đã đóng." },
      { status: 404 }
    );
  }

  return NextResponse.json({ room });
}

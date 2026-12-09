import { NextRequest, NextResponse } from "next/server";
import { isValidRoomId, sendRoomChatMessage } from "@/lib/battleServerStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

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
  const userName = typeof body.userName === "string" ? body.userName.trim() : "Khách";
  const text = typeof body.text === "string" ? body.text : "";

  if (!userId || !text.trim()) {
    return NextResponse.json({ error: "Thiếu thông tin tin nhắn." }, { status: 400 });
  }

  const result = sendRoomChatMessage({
    roomId: code,
    userId,
    userName,
    text,
  });

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({ message: result.message });
}

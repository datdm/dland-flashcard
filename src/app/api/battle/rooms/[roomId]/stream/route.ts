import { NextRequest, NextResponse } from "next/server";
import {
  getBattleRoomPublic,
  isValidRoomId,
  subscribeToRoom,
} from "@/lib/battleServerStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await context.params;
  const code = (roomId || "").toUpperCase();
  if (!isValidRoomId(code)) {
    return NextResponse.json({ error: "Mã phòng không hợp lệ." }, { status: 400 });
  }

  const userId = (req.nextUrl.searchParams.get("userId") || "").trim().slice(0, 64) || undefined;

  const initial = getBattleRoomPublic(code);
  if (!initial) {
    return NextResponse.json(
      { error: "Phòng đấu không tồn tại hoặc đã đóng." },
      { status: 404 }
    );
  }

  const encoder = new TextEncoder();
  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          const chunk = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
          cleanup();
        }
      };

      const unsubscribe = subscribeToRoom(code, sendEvent, userId);
      if (!unsubscribe) {
        sendEvent("room:closed", { roomId: code, reason: "Phòng đấu đã đóng." });
        try {
          controller.close();
        } catch {
          // ignore
        }
        return;
      }

      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          closed = true;
          cleanup();
        }
      }, 10000);

      const cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      cleanupFn = cleanup;
      req.signal.addEventListener("abort", () => {
        closed = true;
        cleanup();
      });

      sendEvent("room:state", initial);
    },
    cancel() {
      cleanupFn?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

import express, { Request, Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import {
  createBattleRoom,
  getBattleHistory,
  getBattleRoomPublic,
  isValidRoomId,
  joinBattleRoom,
  listBattleRooms,
  performBattleAction,
  sendRoomChatMessage,
  subscribeToLobby,
  subscribeToRoom,
} from "../battle/battleStore";

const router = express.Router();

const battleCreateLimiter = createRateLimiter({
  keyPrefix: "battle-create",
  windowMs: 60 * 1000,
  max: 15,
  message: "Bạn tạo phòng quá nhanh. Vui lòng thử lại sau ít giây.",
});

const battleChatLimiter = createRateLimiter({
  keyPrefix: "battle-chat",
  windowMs: 10 * 1000,
  max: 15,
  message: "Bạn gửi tin nhắn quá nhanh. Vui lòng chậm lại.",
});

const ALLOWED_ACTIONS = new Set([
  "toggle_ready",
  "start",
  "submit_answer",
  "skip_word",
  "leave",
  "rematch",
  "switch_to_player",
]);

function parseBody(req: Request): Record<string, unknown> {
  if (req.body && typeof req.body === "object") {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === "string") {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return {};
}

// GET /api/battle/history
router.get("/history", (_req: Request, res: Response) => {
  res.json({ history: getBattleHistory() });
});

// GET /api/battle/rooms
router.get("/rooms", (_req: Request, res: Response) => {
  res.json({ rooms: listBattleRooms() });
});

// POST /api/battle/rooms
router.post("/rooms", battleCreateLimiter, authenticate, (req: AuthRequest, res: Response) => {
  const body = parseBody(req);
  const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";
  const playerName = typeof body.playerName === "string" ? body.playerName.trim() : "";

  if (!playerId) {
    return res.status(400).json({ error: "Thiếu mã định danh người chơi." });
  }

  const result = createBattleRoom({
    roomName: typeof body.roomName === "string" ? body.roomName : undefined,
    level: typeof body.level === "string" ? body.level : "N5",
    topicId: typeof body.topicId === "string" ? body.topicId : "daily-life",
    topicName: typeof body.topicName === "string" ? body.topicName : "Giao tiếp & Đời sống",
    customWords: body.customWords,
    wordCount: typeof body.wordCount === "number" ? body.wordCount : Number(body.wordCount),
    maxHp: typeof body.maxHp === "number" ? body.maxHp : Number(body.maxHp),
    scriptMode: typeof body.scriptMode === "string" ? body.scriptMode : "auto",
    answerMode: typeof body.answerMode === "string" ? body.answerMode : "input",
    playerId,
    playerName: playerName || "Võ sĩ Đỏ",
  });

  if ("error" in result) {
    return res.status(400).json({ error: result.error });
  }

  return res.status(201).json({ room: result.room });
});

// GET /api/battle/rooms/stream (SSE lobby room list)
router.get("/rooms/stream", (req: Request, res: Response) => {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let closed = false;
  const sendEvent = (event: string, data: unknown) => {
    if (closed) return;
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      cleanup();
    }
  };

  const unsubscribe = subscribeToLobby(sendEvent);
  const heartbeat = setInterval(() => {
    if (closed) return;
    try {
      res.write(": ping\n\n");
    } catch {
      cleanup();
    }
  }, 10000);

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    unsubscribe();
    try {
      res.end();
    } catch {
      // ignore
    }
  };

  req.on("close", cleanup);
  req.on("aborted", cleanup);

  sendEvent("lobby:rooms", { rooms: listBattleRooms() });
});

// GET /api/battle/rooms/:roomId
router.get("/rooms/:roomId", (req: Request, res: Response) => {
  const code = String(req.params.roomId || "").toUpperCase();
  if (!isValidRoomId(code)) {
    return res.status(400).json({ error: "Mã phòng không hợp lệ." });
  }

  const room = getBattleRoomPublic(code);
  if (!room) {
    return res.status(404).json({ error: "Phòng đấu không tồn tại hoặc đã đóng." });
  }

  return res.json({ room });
});

// POST /api/battle/rooms/:roomId/join
router.post("/rooms/:roomId/join", authenticate, (req: AuthRequest, res: Response) => {
  const code = String(req.params.roomId || "").toUpperCase();
  if (!isValidRoomId(code)) {
    return res.status(400).json({ error: "Mã phòng không hợp lệ." });
  }

  const body = parseBody(req);
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const userName = typeof body.userName === "string" ? body.userName.trim() : "Khách";
  const desiredRole = body.desiredRole === "player" ? "player" : "spectator";

  if (!userId) {
    return res.status(400).json({ error: "Thiếu mã định danh người dùng." });
  }

  const result = joinBattleRoom({
    roomId: code,
    userId,
    userName,
    desiredRole,
  });

  if ("error" in result) {
    return res.status(result.status || 400).json({ error: result.error });
  }

  return res.json(result);
});

// GET /api/battle/rooms/:roomId/stream (SSE live room state)
router.get("/rooms/:roomId/stream", (req: Request, res: Response) => {
  const code = String(req.params.roomId || "").toUpperCase();
  if (!isValidRoomId(code)) {
    return res.status(400).json({ error: "Mã phòng không hợp lệ." });
  }

  const rawUserId = typeof req.query.userId === "string" ? req.query.userId.trim().slice(0, 64) : "";
  const userId = rawUserId || undefined;

  const initial = getBattleRoomPublic(code);
  if (!initial) {
    return res.status(404).json({ error: "Phòng đấu không tồn tại hoặc đã đóng." });
  }

  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let closed = false;
  const sendEvent = (event: string, data: unknown) => {
    if (closed) return;
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      cleanup();
    }
  };

  const unsubscribe = subscribeToRoom(code, sendEvent, userId);
  if (!unsubscribe) {
    sendEvent("room:closed", { roomId: code, reason: "Phòng đấu đã đóng." });
    try {
      res.end();
    } catch {
      // ignore
    }
    return;
  }

  const heartbeat = setInterval(() => {
    if (closed) return;
    try {
      res.write(": ping\n\n");
    } catch {
      cleanup();
    }
  }, 10000);

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    unsubscribe();
    try {
      res.end();
    } catch {
      // ignore
    }
  };

  req.on("close", cleanup);
  req.on("aborted", cleanup);

  sendEvent("room:state", initial);
});

// POST /api/battle/rooms/:roomId/action
router.post("/rooms/:roomId/action", authenticate, (req: AuthRequest, res: Response) => {
    const code = String(req.params.roomId || "").toUpperCase();
    if (!isValidRoomId(code)) {
      return res.status(400).json({ error: "Mã phòng không hợp lệ." });
    }

    const body = parseBody(req);
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    const action = typeof body.action === "string" ? body.action.trim() : "";

    if (!userId || !ALLOWED_ACTIONS.has(action)) {
      return res.status(400).json({ error: "Thiếu thông tin hành động hợp lệ." });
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
      answer: typeof body.answer === "string" ? body.answer : undefined,
      rematchWords: body.rematchWords,
    });

    if (result.error) {
      return res.status(400).json({ error: result.error });
    }

    return res.json(result);
});

// POST /api/battle/rooms/:roomId/chat
router.post("/rooms/:roomId/chat", battleChatLimiter, authenticate, (req: AuthRequest, res: Response) => {
  const code = String(req.params.roomId || "").toUpperCase();
  if (!isValidRoomId(code)) {
    return res.status(400).json({ error: "Mã phòng không hợp lệ." });
  }

  const body = parseBody(req);
  const userId = typeof body.userId === "string" ? body.userId.trim() : "";
  const userName = typeof body.userName === "string" ? body.userName.trim() : "Khách";
  const text = typeof body.text === "string" ? body.text : "";

  if (!userId) {
    return res.status(400).json({ error: "Thiếu mã định danh người dùng." });
  }

  const result = sendRoomChatMessage({
    roomId: code,
    userId,
    userName,
    text,
  });

  if (result.error) {
    return res.status(400).json({ error: result.error });
  }

  return res.json(result);
});

export default router;

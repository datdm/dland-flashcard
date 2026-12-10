import crypto from "crypto";
import {
  BattleAnswerMode,
  BattleChatMessage,
  BattleCombatEvent,
  BattleLevel,
  BattleMatchRecord,
  BattleMissEvent,
  BattlePlayerState,
  BattleQuizChoice,
  BattleRole,
  BattleRoomConfig,
  BattleRoomPublicState,
  BattleRoomStatus,
  BattleRoomSummary,
  BattleScriptMode,
  BattleSkillType,
  BattleSolvedWord,
  BattleSpectatorState,
  BattleWord,
  BattleWordPrompt,
} from "./battleTypes";
import {
  cleanBattleAnswer,
  finalizeRomaji,
  hiraganaToKatakana,
  isMostlyKatakana,
  katakanaToHiragana,
  normalizeForComparison,
  splitChars,
} from "./japaneseRomaji";

type StreamSubscriber = {
  id: string;
  userId?: string;
  send: (event: string, data: unknown) => void;
};

interface ServerBattleRoom {
  id: string;
  name: string;
  status: BattleRoomStatus;
  config: BattleRoomConfig;
  hostId: string;
  player1: BattlePlayerState | null;
  player2: BattlePlayerState | null;
  spectators: Map<string, BattleSpectatorState>;
  words: BattleWord[];
  wordIndex: { 1: number; 2: number };
  currentWordStartedAt: { 1: number; 2: number };
  wordOrder: { 1: number[]; 2: number[] };
  playerLastSolvedWords: { 1: BattleSolvedWord | null; 2: BattleSolvedWord | null };
  lastSolvedWord: BattleSolvedWord | null;
  lastCombatEvent: BattleCombatEvent | null;
  lastMissEvent: BattleMissEvent | null;
  combatSeq: number;
  combatLog: BattleCombatEvent[];
  messages: BattleChatMessage[];
  winnerSlot: 1 | 2 | 0 | null;
  winnerName: string | null;
  finishReason: "ko" | "words_completed" | "forfeit" | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  lastActivityAt: number;
  subscribers: Map<string, StreamSubscriber>;
  disconnectTimers: Map<string, ReturnType<typeof setTimeout>>;
  emptyRoomTimer: ReturnType<typeof setTimeout> | null;
}

interface BattleStoreState {
  rooms: Map<string, ServerBattleRoom>;
  history: BattleMatchRecord[];
  lobbySubscribers: Map<string, StreamSubscriber>;
  reaperInterval?: ReturnType<typeof setInterval>;
}

const VALID_LEVELS = new Set<BattleLevel>(["N5", "N4", "N3", "N2", "ALL"]);
const VALID_SCRIPT_MODES = new Set<BattleScriptMode>(["auto", "kanji", "kana"]);
const VALID_ANSWER_MODES = new Set<BattleAnswerMode>(["input", "quiz"]);
const ROOM_IDLE_TTL_MS = 30 * 60 * 1000; // 30 mins inactivity cleanup
const USER_DISCONNECT_GRACE_MS = 12 * 1000; // 12s grace for reload / SSE reconnect before auto-leave
const EMPTY_ROOM_GRACE_MS = 15 * 1000; // 15s grace when 0 active connections before auto-deleting room
const INITIAL_CONNECT_GRACE_MS = 45 * 1000; // 45s grace after creation/join before initial SSE connects
const REAPER_INTERVAL_MS = 15 * 1000;
const MAX_CHAT_MESSAGES = 120;
const MAX_HISTORY_RECORDS = 100;

const EMERGENCY_FALLBACK_WORDS: Array<{ kanji: string; hiragana: string; meaning: string; level: string }> = [
  { kanji: "学校", hiragana: "がっこう", meaning: "Trường học", level: "N5" },
  { kanji: "先生", hiragana: "せんせい", meaning: "Giáo viên", level: "N5" },
  { kanji: "友達", hiragana: "ともだち", meaning: "Bạn bè", level: "N5" },
  { kanji: "家族", hiragana: "かぞく", meaning: "Gia đình", level: "N5" },
  { kanji: "時間", hiragana: "じかん", meaning: "Thời gian", level: "N5" },
  { kanji: "天気", hiragana: "てんき", meaning: "Thời tiết", level: "N5" },
  { kanji: "食事", hiragana: "しょくじ", meaning: "Bữa ăn", level: "N5" },
  { kanji: "電車", hiragana: "でんしゃ", meaning: "Tàu điện", level: "N5" },
  { kanji: "仕事", hiragana: "しごと", meaning: "Công việc", level: "N5" },
  { kanji: "会社", hiragana: "かいしゃ", meaning: "Công ty", level: "N5" },
  { kanji: "会議", hiragana: "かいぎ", meaning: "Cuộc họp", level: "N4" },
  { kanji: "約束", hiragana: "やくそく", meaning: "Cuộc hẹn, lời hứa", level: "N4" },
  { kanji: "旅行", hiragana: "りょこう", meaning: "Du lịch", level: "N5" },
  { kanji: "空港", hiragana: "くうこう", meaning: "Sân bay", level: "N4" },
  { kanji: "料理", hiragana: "りょうり", meaning: "Món ăn, nấu ăn", level: "N5" },
  { kanji: "映画", hiragana: "えいが", meaning: "Phim ảnh", level: "N5" },
  { kanji: "音楽", hiragana: "おんがく", meaning: "Âm nhạc", level: "N5" },
  { kanji: "病院", hiragana: "びょういん", meaning: "Bệnh viện", level: "N5" },
  { kanji: "図書館", hiragana: "としょかん", meaning: "Thư viện", level: "N5" },
  { kanji: "買い物", hiragana: "かいもの", meaning: "Mua sắm", level: "N5" },
  { kanji: "練習", hiragana: "れんしゅう", meaning: "Luyện tập", level: "N5" },
  { kanji: "勉強", hiragana: "べんきょう", meaning: "Học tập", level: "N5" },
  { kanji: "質問", hiragana: "しつもん", meaning: "Câu hỏi", level: "N5" },
  { kanji: "準備", hiragana: "じゅんび", meaning: "Chuẩn bị", level: "N4" },
  { kanji: "経験", hiragana: "けいけん", meaning: "Kinh nghiệm", level: "N4" },
  { kanji: "生活", hiragana: "せいかつ", meaning: "Cuộc sống", level: "N4" },
  { kanji: "文化", hiragana: "ぶんか", meaning: "Văn hóa", level: "N4" },
  { kanji: "計画", hiragana: "けいかく", meaning: "Kế hoạch", level: "N4" },
  { kanji: "健康", hiragana: "けんこう", meaning: "Sức khỏe", level: "N3" },
  { kanji: "環境", hiragana: "かんきょう", meaning: "Môi trường", level: "N3" },
];

const store: BattleStoreState = {
  rooms: new Map(),
  history: [],
  lobbySubscribers: new Map(),
};

function ensureReaper(): void {
  if (!store.reaperInterval) {
    const timer = setInterval(() => {
      cleanupStaleRooms();
    }, REAPER_INTERVAL_MS);
    if (typeof timer.unref === "function") {
      timer.unref();
    }
    store.reaperInterval = timer;
  }
}

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 20; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[bytes[i] % chars.length];
    }
    if (!store.rooms.has(code)) return code;
  }
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

export function isValidRoomId(roomId: string): boolean {
  return typeof roomId === "string" && /^[A-Z0-9]{4,12}$/.test(roomId);
}

function sanitizeName(raw: unknown, fallback: string, maxLen = 28): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\r\n]+/g, " ").trim().slice(0, 240);
}

function sanitizeWords(
  rawWords: unknown,
  level: BattleLevel,
  topicId: string,
  topicName: string,
  wordCount: number
): BattleWord[] {
  const out: BattleWord[] = [];
  const seen = new Set<string>();

  if (Array.isArray(rawWords)) {
    for (let i = 0; i < rawWords.length; i++) {
      const w = rawWords[i] as Record<string, unknown> | null;
      if (!w || typeof w !== "object") continue;
      const meaning = typeof w.meaning === "string" ? w.meaning.trim().slice(0, 80) : "";
      const rawKanji = cleanBattleAnswer(typeof w.kanji === "string" ? w.kanji : "");
      const rawHira = cleanBattleAnswer(typeof w.hiragana === "string" ? w.hiragana : "");
      const effectiveKana = rawHira || rawKanji;
      if (!meaning || !effectiveKana) continue;
      const kanji = rawKanji && rawKanji !== effectiveKana ? rawKanji : "";
      const key = `${kanji}|${effectiveKana}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: typeof w.id === "string" && w.id.trim() ? w.id.trim() : `w-${i}-${Date.now()}`,
        kanji,
        hiragana: effectiveKana,
        meaning,
        level: typeof w.level === "string" && w.level ? w.level : level,
        topicId,
        topicName,
        phonetic: typeof w.phonetic === "string" ? w.phonetic : undefined,
      });
      if (out.length >= wordCount) break;
    }
  }

  if (out.length < Math.min(5, wordCount)) {
    const shuffled = [...EMERGENCY_FALLBACK_WORDS].sort(() => Math.random() - 0.5);
    for (let i = 0; i < shuffled.length && out.length < wordCount; i++) {
      const fb = shuffled[i];
      const key = `${fb.kanji}|${fb.hiragana}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: `fb-${i}-${Date.now()}`,
        kanji: fb.kanji,
        hiragana: fb.hiragana,
        meaning: fb.meaning,
        level: fb.level,
        topicId,
        topicName,
      });
    }
  }

  return out;
}

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function formatQuizChoice(
  word: { kanji: string; hiragana: string },
  scriptMode: BattleScriptMode,
  idx: number
): BattleQuizChoice {
  const kanji = word.kanji || "";
  const hiragana = word.hiragana || kanji;
  if (scriptMode === "kana") {
    return {
      id: `ch-${idx}-${hiragana}`,
      kanji,
      hiragana,
      displayMain: hiragana,
      answer: hiragana,
    };
  }
  if (scriptMode === "kanji") {
    const main = kanji || hiragana;
    return {
      id: `ch-${idx}-${main}`,
      kanji,
      hiragana,
      displayMain: main,
      answer: main,
    };
  }
  const main = kanji || hiragana;
  return {
    id: `ch-${idx}-${main}-${hiragana}`,
    kanji,
    hiragana,
    displayMain: main,
    displaySub: kanji && kanji !== hiragana ? hiragana : undefined,
    answer: main,
  };
}

function shuffledIndexOrder(n: number): number[] {
  const arr = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Each fighter gets an independent shuffled question stream over the room's word list */
function resetPlayerProgress(room: ServerBattleRoom): void {
  const n = room.words.length;
  const now = Date.now();
  const order1 = shuffledIndexOrder(n);
  const order2 = shuffledIndexOrder(n);
  // Guarantee distinct words at every position (especially index 0) when n > 1
  if (n > 1) {
    for (let i = 0; i < n; i++) {
      if (order2[i] === order1[i]) {
        const swapIdx = (i + 1) % n;
        [order2[i], order2[swapIdx]] = [order2[swapIdx], order2[i]];
      }
    }
  }
  room.wordOrder = { 1: order1, 2: order2 };
  room.wordIndex = { 1: 0, 2: 0 };
  room.currentWordStartedAt = { 1: now, 2: now };
  room.playerLastSolvedWords = { 1: null, 2: null };
}

function getPlayerWord(room: ServerBattleRoom, slot: 1 | 2): BattleWord | null {
  const orderIdx = room.wordOrder[slot][room.wordIndex[slot]];
  if (orderIdx === undefined) return null;
  return room.words[orderIdx] ?? null;
}

function advancePlayerWord(room: ServerBattleRoom, slot: 1 | 2): void {
  room.wordIndex[slot] += 1;
  room.currentWordStartedAt[slot] = Date.now();
}

/** Match ends by word completion only after BOTH fighters finish their own streams */
function resolveWordsCompleted(room: ServerBattleRoom): boolean {
  if (room.wordIndex[1] < room.words.length || room.wordIndex[2] < room.words.length) {
    return false;
  }
  const p1 = room.player1;
  const p2 = room.player2;
  if (!p1 || !p2) return false;
  const winSlot: 1 | 2 | 0 =
    p1.hp > p2.hp
      ? 1
      : p2.hp > p1.hp
      ? 2
      : p1.totalDamage > p2.totalDamage
      ? 1
      : p2.totalDamage > p1.totalDamage
      ? 2
      : 0;
  finalizeMatch(room, winSlot, "words_completed");
  return true;
}

function buildQuizChoices(
  room: ServerBattleRoom,
  targetWord: BattleWord,
  slot: 1 | 2
): BattleQuizChoice[] {
  const seedBase = `${room.id}:${slot}:${room.wordIndex[slot]}:${targetWord.hiragana}:${targetWord.meaning}`;
  const usedKeys = new Set<string>([`${targetWord.kanji}|${targetWord.hiragana}`]);

  const pool: Array<{ kanji: string; hiragana: string }> = [];
  for (const w of room.words) {
    const key = `${w.kanji}|${w.hiragana}`;
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    pool.push({ kanji: w.kanji, hiragana: w.hiragana });
  }
  for (const fb of EMERGENCY_FALLBACK_WORDS) {
    if (pool.length >= 12) break;
    const key = `${fb.kanji}|${fb.hiragana}`;
    if (usedKeys.has(key)) continue;
    usedKeys.add(key);
    pool.push({ kanji: fb.kanji, hiragana: fb.hiragana });
  }

  // Deterministic sort so both P1 and P2 always receive the exact same 4 choices
  const sortedDistractors = pool
    .map((item) => ({
      item,
      score: deterministicHash(`${seedBase}:d:${item.kanji}|${item.hiragana}`),
    }))
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map((x) => x.item);

  const combined = [
    { kanji: targetWord.kanji, hiragana: targetWord.hiragana },
    ...sortedDistractors,
  ];

  return combined
    .map((item, idx) => ({
      choice: formatQuizChoice(item, room.config.scriptMode, idx),
      order: deterministicHash(`${seedBase}:o:${item.kanji}|${item.hiragana}`),
    }))
    .sort((a, b) => a.order - b.order)
    .map((x, i) => ({ ...x.choice, id: `opt-${slot}-${room.wordIndex[slot]}-${i}` }));
}

function buildCurrentWordPrompt(room: ServerBattleRoom, slot: 1 | 2): BattleWordPrompt | null {
  if (room.status !== "playing") return null;
  const word = getPlayerWord(room, slot);
  if (!word) return null;
  return {
    index: room.wordIndex[slot],
    total: room.words.length,
    meaning: word.meaning,
    level: word.level,
    topicName: word.topicName,
    hasKanji: word.kanji.length > 0,
    kanjiLength: splitChars(word.kanji).length,
    kanaLength: splitChars(word.hiragana).length,
    isKatakana: isMostlyKatakana(word.hiragana),
    startedAt: room.currentWordStartedAt[slot],
    choices: room.config.answerMode === "quiz" ? buildQuizChoices(room, word, slot) : undefined,
  };
}

export function toPublicRoomState(room: ServerBattleRoom): BattleRoomPublicState {
  return {
    id: room.id,
    name: room.name,
    status: room.status,
    config: room.config,
    hostId: room.hostId,
    player1: room.player1 ? { ...room.player1 } : null,
    player2: room.player2 ? { ...room.player2 } : null,
    spectators: Array.from(room.spectators.values()),
    playerWords: {
      1: buildCurrentWordPrompt(room, 1),
      2: buildCurrentWordPrompt(room, 2),
    },
    playerLastSolvedWords: {
      1: room.playerLastSolvedWords[1] ? { ...room.playerLastSolvedWords[1] } : null,
      2: room.playerLastSolvedWords[2] ? { ...room.playerLastSolvedWords[2] } : null,
    },
    lastSolvedWord: room.lastSolvedWord ? { ...room.lastSolvedWord } : null,
    lastCombatEvent: room.lastCombatEvent ? { ...room.lastCombatEvent } : null,
    lastMissEvent: room.lastMissEvent ? { ...room.lastMissEvent } : null,
    combatLog: room.combatLog.slice(-16),
    messages: room.messages.slice(-MAX_CHAT_MESSAGES),
    winnerSlot: room.winnerSlot,
    winnerName: room.winnerName,
    finishReason: room.finishReason,
    createdAt: room.createdAt,
    startedAt: room.startedAt,
    finishedAt: room.finishedAt,
  };
}

export function toRoomSummary(room: ServerBattleRoom): BattleRoomSummary {
  const playerCount = (room.player1 ? 1 : 0) + (room.player2 ? 1 : 0);
  return {
    id: room.id,
    name: room.name,
    status: room.status,
    hostName: room.player1?.name || room.player2?.name || "Chủ phòng",
    player1Name: room.player1?.name || null,
    player2Name: room.player2?.name || null,
    level: room.config.level,
    topicName: room.config.topicName,
    wordCount: room.config.wordCount,
    maxHp: room.config.maxHp,
    scriptMode: room.config.scriptMode,
    answerMode: room.config.answerMode,
    playerCount,
    spectatorCount: room.spectators.size,
    createdAt: room.createdAt,
  };
}

function broadcastRoom(room: ServerBattleRoom, eventName = "room:state", payload?: unknown): void {
  const data = payload ?? toPublicRoomState(room);
  for (const [subId, sub] of room.subscribers.entries()) {
    try {
      sub.send(eventName, data);
    } catch {
      room.subscribers.delete(subId);
    }
  }
}

function getSortedRoomSummaries(): BattleRoomSummary[] {
  return Array.from(store.rooms.values())
    .sort((a, b) => {
      const rank = (s: BattleRoomStatus) => (s === "waiting" ? 0 : s === "playing" ? 1 : 2);
      const diff = rank(a.status) - rank(b.status);
      if (diff !== 0) return diff;
      return b.createdAt - a.createdAt;
    })
    .map(toRoomSummary);
}

function broadcastLobby(): void {
  const summaries = getSortedRoomSummaries();
  for (const [subId, sub] of store.lobbySubscribers.entries()) {
    try {
      sub.send("lobby:rooms", { rooms: summaries });
    } catch {
      store.lobbySubscribers.delete(subId);
    }
  }
}

function pushSystemMessage(room: ServerBattleRoom, text: string): void {
  const msg: BattleChatMessage = {
    id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    senderId: "system",
    senderName: "Hệ thống",
    role: "system",
    text,
    timestamp: Date.now(),
  };
  room.messages.push(msg);
  if (room.messages.length > MAX_CHAT_MESSAGES) {
    room.messages = room.messages.slice(-MAX_CHAT_MESSAGES);
  }
}

function clearEmptyRoomTimer(room: ServerBattleRoom): void {
  if (room.emptyRoomTimer) {
    clearTimeout(room.emptyRoomTimer);
    room.emptyRoomTimer = null;
  }
}

function clearUserDisconnectTimer(room: ServerBattleRoom, userId: string): void {
  const existing = room.disconnectTimers.get(userId);
  if (existing) {
    clearTimeout(existing);
    room.disconnectTimers.delete(userId);
  }
}

function hasActiveSubscriberForUser(room: ServerBattleRoom, userId: string): boolean {
  for (const sub of room.subscribers.values()) {
    if (sub.userId === userId) return true;
  }
  return false;
}

function scheduleEmptyRoomDeletion(room: ServerBattleRoom, delayMs: number): void {
  clearEmptyRoomTimer(room);
  const roomId = room.id;
  room.emptyRoomTimer = setTimeout(() => {
    const current = store.rooms.get(roomId);
    if (!current) return;
    current.emptyRoomTimer = null;
    const noPlayers = !current.player1 && !current.player2;
    const noActiveConnections = current.subscribers.size === 0;
    if (noPlayers || noActiveConnections) {
      closeAndPurgeRoom(roomId, "Phòng đấu đã tự động xóa vì không còn người dùng nào trong phòng.");
      broadcastLobby();
    }
  }, delayMs);
  if (typeof room.emptyRoomTimer.unref === "function") {
    room.emptyRoomTimer.unref();
  }
}

function cleanupStaleRooms(): void {
  const now = Date.now();
  let changed = false;

  for (const [roomId, room] of store.rooms.entries()) {
    const noPlayers = !room.player1 && !room.player2;
    const noUsersAtAll = noPlayers && room.spectators.size === 0;
    const abandonedNoStream =
      room.subscribers.size === 0 && now - room.lastActivityAt > INITIAL_CONNECT_GRACE_MS;
    const isExpired = now - room.lastActivityAt > ROOM_IDLE_TTL_MS;
    if (noPlayers || noUsersAtAll || abandonedNoStream || isExpired) {
      closeAndPurgeRoom(roomId, "Phòng đã tự động xóa do không còn người dùng.");
      changed = true;
    }
  }

  if (changed) {
    broadcastLobby();
  }
}

function closeAndPurgeRoom(roomId: string, reason: string): void {
  const room = store.rooms.get(roomId);
  if (!room) return;

  clearEmptyRoomTimer(room);
  for (const timer of room.disconnectTimers.values()) {
    clearTimeout(timer);
  }
  room.disconnectTimers.clear();

  broadcastRoom(room, "room:closed", { roomId, reason });
  room.messages = [];
  room.spectators.clear();
  room.subscribers.clear();
  store.rooms.delete(roomId);
}

export function listBattleRooms(): BattleRoomSummary[] {
  ensureReaper();
  cleanupStaleRooms();
  return getSortedRoomSummaries();
}

export function getBattleRoomPublic(roomId: string): BattleRoomPublicState | null {
  ensureReaper();
  cleanupStaleRooms();
  const room = store.rooms.get(roomId.toUpperCase());
  return room ? toPublicRoomState(room) : null;
}

export function getBattleHistory(): BattleMatchRecord[] {
  return [...store.history];
}

export function createBattleRoom(params: {
  roomName?: string;
  level?: string;
  topicId?: string;
  topicName?: string;
  customWords?: unknown;
  wordCount?: number;
  maxHp?: number;
  scriptMode?: string;
  answerMode?: string;
  playerId: string;
  playerName: string;
}): { room: BattleRoomPublicState } | { error: string } {
  ensureReaper();
  cleanupStaleRooms();

  const level: BattleLevel = VALID_LEVELS.has(params.level as BattleLevel)
    ? (params.level as BattleLevel)
    : "N5";
  const scriptMode: BattleScriptMode = VALID_SCRIPT_MODES.has(params.scriptMode as BattleScriptMode)
    ? (params.scriptMode as BattleScriptMode)
    : "auto";
  const answerMode: BattleAnswerMode = VALID_ANSWER_MODES.has(params.answerMode as BattleAnswerMode)
    ? (params.answerMode as BattleAnswerMode)
    : "input";
  const topicId =
    typeof params.topicId === "string" && params.topicId.trim()
      ? params.topicId.trim().slice(0, 120)
      : "daily-life";
  const topicName = sanitizeName(params.topicName, "Giao tiếp & Đời sống", 80);

  const rawWordCount = Number(params.wordCount);
  const wordCount = Number.isFinite(rawWordCount)
    ? Math.max(5, Math.min(100, Math.round(rawWordCount)))
    : 20;

  const rawMaxHp = Number(params.maxHp);
  const maxHp = Number.isFinite(rawMaxHp)
    ? Math.max(20, Math.min(1000, Math.round(rawMaxHp)))
    : 100;

  const playerId = sanitizeName(params.playerId, `u-${crypto.randomBytes(4).toString("hex")}`, 64);
  const playerName = sanitizeName(params.playerName, "Võ sĩ Đỏ", 28);
  const roomName = sanitizeName(params.roomName, `Võ đài ${level} · ${topicName}`, 60);

  const words = sanitizeWords(params.customWords, level, topicId, topicName, wordCount);
  if (words.length === 0) {
    return { error: "Không tìm thấy từ vựng phù hợp cho chủ đề đã chọn." };
  }

  const roomId = generateRoomCode();
  const now = Date.now();

  const player1: BattlePlayerState = {
    id: playerId,
    name: playerName,
    slot: 1,
    ready: false,
    hp: maxHp,
    maxHp,
    combo: 0,
    maxCombo: 0,
    correctCount: 0,
    wrongCount: 0,
    totalDamage: 0,
    skipVoted: false,
    joinedAt: now,
  };

  const room: ServerBattleRoom = {
    id: roomId,
    name: roomName,
    status: "waiting",
    config: {
      level,
      topicId,
      topicName,
      wordCount: words.length,
      maxHp,
      scriptMode,
      answerMode,
    },
    hostId: playerId,
    player1,
    player2: null,
    spectators: new Map(),
    words,
    wordIndex: { 1: 0, 2: 0 },
    currentWordStartedAt: { 1: now, 2: now },
    wordOrder: { 1: [], 2: [] },
    playerLastSolvedWords: { 1: null, 2: null },
    lastSolvedWord: null,
    lastCombatEvent: null,
    lastMissEvent: null,
    combatSeq: 0,
    combatLog: [],
    messages: [],
    winnerSlot: null,
    winnerName: null,
    finishReason: null,
    createdAt: now,
    startedAt: null,
    finishedAt: null,
    lastActivityAt: now,
    subscribers: new Map(),
    disconnectTimers: new Map(),
    emptyRoomTimer: null,
  };

  resetPlayerProgress(room);
  pushSystemMessage(room, `${playerName} đã tạo phòng đấu (${level} · ${words.length} từ · ${maxHp} HP).`);
  store.rooms.set(roomId, room);
  scheduleEmptyRoomDeletion(room, INITIAL_CONNECT_GRACE_MS);
  broadcastLobby();

  return { room: toPublicRoomState(room) };
}

export function joinBattleRoom(params: {
  roomId: string;
  userId: string;
  userName: string;
  desiredRole?: "player" | "spectator";
}): { room: BattleRoomPublicState; assignedRole: BattleRole } | { error: string; status?: number } {
  ensureReaper();
  const code = params.roomId.toUpperCase();
  const room = store.rooms.get(code);
  if (!room) {
    return { error: "Phòng đấu không tồn tại hoặc đã đóng.", status: 404 };
  }

  const userId = sanitizeName(params.userId, `u-${crypto.randomBytes(4).toString("hex")}`, 64);
  const userName = sanitizeName(params.userName, "Khách", 28);
  room.lastActivityAt = Date.now();
  clearUserDisconnectTimer(room, userId);

  // Protect freshly joined room while SSE stream establishes
  if (room.subscribers.size > 0) {
    clearEmptyRoomTimer(room);
  } else {
    scheduleEmptyRoomDeletion(room, INITIAL_CONNECT_GRACE_MS);
  }

  if (room.player1?.id === userId) {
    room.player1.name = userName;
    broadcastRoom(room);
    return { room: toPublicRoomState(room), assignedRole: "player1" };
  }
  if (room.player2?.id === userId) {
    room.player2.name = userName;
    broadcastRoom(room);
    return { room: toPublicRoomState(room), assignedRole: "player2" };
  }

  if (params.desiredRole === "player") {
    if (room.status === "waiting" && !room.player2) {
      room.spectators.delete(userId);
      room.player2 = {
        id: userId,
        name: userName,
        slot: 2,
        ready: false,
        hp: room.config.maxHp,
        maxHp: room.config.maxHp,
        combo: 0,
        maxCombo: 0,
        correctCount: 0,
        wrongCount: 0,
        totalDamage: 0,
        skipVoted: false,
        joinedAt: Date.now(),
      };
      pushSystemMessage(room, `${userName} đã vào vị trí Võ sĩ 2.`);
      broadcastRoom(room);
      broadcastLobby();
      return { room: toPublicRoomState(room), assignedRole: "player2" };
    }

    if (room.status === "waiting" && !room.player1) {
      room.spectators.delete(userId);
      room.player1 = {
        id: userId,
        name: userName,
        slot: 1,
        ready: false,
        hp: room.config.maxHp,
        maxHp: room.config.maxHp,
        combo: 0,
        maxCombo: 0,
        correctCount: 0,
        wrongCount: 0,
        totalDamage: 0,
        skipVoted: false,
        joinedAt: Date.now(),
      };
      room.hostId = userId;
      pushSystemMessage(room, `${userName} đã vào vị trí Võ sĩ 1 (Chủ phòng).`);
      broadcastRoom(room);
      broadcastLobby();
      return { room: toPublicRoomState(room), assignedRole: "player1" };
    }
  }

  const alreadySpec = room.spectators.has(userId);
  room.spectators.set(userId, {
    id: userId,
    name: userName,
    joinedAt: Date.now(),
  });
  if (!alreadySpec) {
    pushSystemMessage(room, `${userName} đang xem trận đấu (Khán giả).`);
  }
  broadcastRoom(room);
  broadcastLobby();

  return { room: toPublicRoomState(room), assignedRole: "spectator" };
}

function pickSkillForHit(
  combo: number,
  elapsedMs: number,
  hitIndex: number
): { skill: BattleSkillType; nameVi: string; isCrit: boolean } {
  if (combo >= 4 || elapsedMs <= 2600) {
    return { skill: "dragon_kick", nameVi: "Long Cước Liên Hoàn", isCrit: true };
  }
  if (combo >= 3) {
    return { skill: "roundhouse_kick", nameVi: "Đá Xoáy Thần Tốc", isCrit: true };
  }
  if (hitIndex % 2 === 1) {
    return { skill: "front_kick", nameVi: "Cước Đá Thẳng", isCrit: false };
  }
  if (combo === 2) {
    return { skill: "power_hook", nameVi: "Cú Đấm Móc Sấm Sét", isCrit: false };
  }
  return { skill: "jab_punch", nameVi: "Cú Đấm Xuyên Phá", isCrit: false };
}

function computeDamage(maxHp: number, wordCount: number, combo: number, elapsedMs: number): number {
  const baseDamage = Math.max(8, Math.round(maxHp / Math.max(8, Math.min(14, Math.ceil(wordCount * 0.65)))));
  const comboBonus = Math.min(8, Math.max(0, combo - 1) * 2);
  const speedBonus = elapsedMs <= 3200 ? 3 : elapsedMs <= 5500 ? 1 : 0;
  return baseDamage + comboBonus + speedBonus;
}

function finalizeMatch(
  room: ServerBattleRoom,
  winnerSlot: 1 | 2 | 0,
  reason: "ko" | "words_completed" | "forfeit"
): void {
  room.status = "finished";
  room.winnerSlot = winnerSlot;
  room.finishReason = reason;
  room.finishedAt = Date.now();

  const p1 = room.player1;
  const p2 = room.player2;

  room.winnerName =
    winnerSlot === 1
      ? p1?.name || "Võ sĩ 1"
      : winnerSlot === 2
      ? p2?.name || "Võ sĩ 2"
      : "Hòa";

  const durationSec = room.startedAt ? Math.max(1, Math.round((room.finishedAt - room.startedAt) / 1000)) : 0;

  if (p1 && p2) {
    const record: BattleMatchRecord = {
      id: `match-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roomId: room.id,
      roomName: room.name,
      level: room.config.level,
      topicName: room.config.topicName,
      maxHp: room.config.maxHp,
      wordCount: room.config.wordCount,
      wordsPlayed: Math.min(
        room.words.length,
        Math.max(room.wordIndex[1], room.wordIndex[2]) + (reason === "ko" ? 1 : 0)
      ),
      player1: {
        id: p1.id,
        name: p1.name,
        hpLeft: p1.hp,
        correctCount: p1.correctCount,
        wrongCount: p1.wrongCount,
        maxCombo: p1.maxCombo,
        totalDamage: p1.totalDamage,
      },
      player2: {
        id: p2.id,
        name: p2.name,
        hpLeft: p2.hp,
        correctCount: p2.correctCount,
        wrongCount: p2.wrongCount,
        maxCombo: p2.maxCombo,
        totalDamage: p2.totalDamage,
      },
      winnerSlot,
      winnerName: room.winnerName,
      reason,
      durationSec,
      finishedAt: new Date(room.finishedAt).toISOString(),
    };

    store.history.unshift(record);
    if (store.history.length > MAX_HISTORY_RECORDS) {
      store.history = store.history.slice(0, MAX_HISTORY_RECORDS);
    }
  }

  const reasonText =
    reason === "ko"
      ? `K.O.! ${room.winnerName} hạ gục đối thủ!`
      : reason === "forfeit"
      ? `${room.winnerName} thắng do đối thủ rời võ đài.`
      : winnerSlot === 0
      ? "Hết từ vựng — Trận đấu kết thúc Hòa!"
      : `Hết từ vựng — ${room.winnerName} giành chiến thắng nhờ lượng máu cao hơn!`;

  pushSystemMessage(room, reasonText);
}

function matchesBattleWord(userInput: string, word: BattleWord): boolean {
  const trimmed = (userInput || "").trim();
  if (!trimmed) return false;

  const isKata = isMostlyKatakana(word.hiragana);
  const converted = finalizeRomaji(trimmed, isKata);

  const candidates = new Set<string>();
  candidates.add(normalizeForComparison(trimmed));
  candidates.add(normalizeForComparison(converted));
  candidates.add(normalizeForComparison(katakanaToHiragana(trimmed)));
  candidates.add(normalizeForComparison(katakanaToHiragana(converted)));
  candidates.add(normalizeForComparison(hiraganaToKatakana(converted)));

  const validTargets = new Set<string>();
  if (word.kanji) {
    validTargets.add(normalizeForComparison(word.kanji));
  }
  if (word.hiragana) {
    validTargets.add(normalizeForComparison(word.hiragana));
    validTargets.add(normalizeForComparison(katakanaToHiragana(word.hiragana)));
    validTargets.add(normalizeForComparison(hiraganaToKatakana(word.hiragana)));
  }

  for (const c of candidates) {
    if (c && validTargets.has(c)) return true;
  }
  return false;
}

export function performBattleAction(params: {
  roomId: string;
  userId: string;
  action: "toggle_ready" | "start" | "submit_answer" | "skip_word" | "leave" | "rematch" | "switch_to_player";
  answer?: string;
  rematchWords?: unknown;
}): { room?: BattleRoomPublicState; closed?: boolean; correct?: boolean; error?: string } {
  const code = params.roomId.toUpperCase();
  const room = store.rooms.get(code);
  if (!room) {
    return { error: "Phòng đấu không tồn tại hoặc đã đóng." };
  }

  const userId = params.userId;
  room.lastActivityAt = Date.now();

  const isP1 = room.player1?.id === userId;
  const isP2 = room.player2?.id === userId;
  const actor = isP1 ? room.player1 : isP2 ? room.player2 : null;
  const opponent = isP1 ? room.player2 : isP2 ? room.player1 : null;

  if (params.action === "leave") {
    clearUserDisconnectTimer(room, userId);

    if (room.spectators.has(userId)) {
      const spec = room.spectators.get(userId);
      room.spectators.delete(userId);
      if (spec) pushSystemMessage(room, `${spec.name} đã rời khỏi hàng ghế khán giả.`);
      if (!room.player1 && !room.player2 && room.spectators.size === 0) {
        closeAndPurgeRoom(room.id, "Phòng đấu đã tự động xóa vì không còn người dùng nào.");
        broadcastLobby();
        return { closed: true };
      }
      broadcastRoom(room);
      broadcastLobby();
      return { room: toPublicRoomState(room) };
    }

    if (actor) {
      const leavingName = actor.name;
      if (room.status === "playing" && opponent) {
        finalizeMatch(room, opponent.slot, "forfeit");
      }

      if (isP1) {
        room.player1 = null;
        if (room.player2) {
          room.hostId = room.player2.id;
        }
      } else if (isP2) {
        room.player2 = null;
      }

      if (!room.player1 && !room.player2) {
        closeAndPurgeRoom(room.id, "Tất cả người chơi đã rời phòng. Lịch sử chat đã được xóa.");
        broadcastLobby();
        return { closed: true };
      }

      pushSystemMessage(room, `${leavingName} đã rời phòng.`);
      if (room.status === "waiting") {
        if (room.player1) room.player1.ready = false;
        if (room.player2) room.player2.ready = false;
      }
      broadcastRoom(room);
      broadcastLobby();
      return { room: toPublicRoomState(room) };
    }

    return { room: toPublicRoomState(room) };
  }

  if (params.action === "switch_to_player") {
    const spec = room.spectators.get(userId);
    if (!spec) return { error: "Bạn không ở trong danh sách khán giả." };
    if (room.status !== "waiting") return { error: "Chỉ có thể vào đấu khi phòng đang chờ." };
    if (room.player1 && room.player2) return { error: "Phòng đã đủ 2 võ sĩ." };

    room.spectators.delete(userId);
    const slot: 1 | 2 = !room.player1 ? 1 : 2;
    const newPlayer: BattlePlayerState = {
      id: spec.id,
      name: spec.name,
      slot,
      ready: false,
      hp: room.config.maxHp,
      maxHp: room.config.maxHp,
      combo: 0,
      maxCombo: 0,
      correctCount: 0,
      wrongCount: 0,
      totalDamage: 0,
      skipVoted: false,
      joinedAt: Date.now(),
    };
    if (slot === 1) {
      room.player1 = newPlayer;
      room.hostId = newPlayer.id;
    } else {
      room.player2 = newPlayer;
    }
    pushSystemMessage(room, `${spec.name} đã bước lên võ đài (Võ sĩ ${slot}).`);
    broadcastRoom(room);
    broadcastLobby();
    return { room: toPublicRoomState(room) };
  }

  if (!actor) {
    return { error: "Khán giả chỉ có thể theo dõi và trò chuyện, không thể thao tác thi đấu." };
  }

  if (params.action === "toggle_ready") {
    if (room.status !== "waiting") return { error: "Trận đấu đang diễn ra." };
    actor.ready = !actor.ready;
    pushSystemMessage(
      room,
      actor.ready ? `${actor.name} đã sẵn sàng thi đấu!` : `${actor.name} đã hủy trạng thái sẵn sàng.`
    );
    broadcastRoom(room);
    return { room: toPublicRoomState(room) };
  }

  if (params.action === "start") {
    if (room.status !== "waiting") return { error: "Trận đấu đã bắt đầu." };
    if (room.hostId !== userId) return { error: "Chỉ chủ phòng mới có thể bắt đầu trận đấu." };
    if (!room.player1 || !room.player2) return { error: "Cần đủ 2 võ sĩ trong phòng để bắt đầu." };
    if (!room.player1.ready || !room.player2.ready) {
      return { error: "Tất cả võ sĩ trong phòng phải bấm Sẵn sàng trước khi bắt đầu trận đấu." };
    }

    room.status = "playing";
    room.startedAt = Date.now();
    room.finishedAt = null;
    resetPlayerProgress(room);
    room.winnerSlot = null;
    room.winnerName = null;
    room.finishReason = null;
    room.lastSolvedWord = null;
    room.lastCombatEvent = null;
    room.lastMissEvent = null;
    room.combatLog = [];

    for (const p of [room.player1, room.player2]) {
      p.hp = room.config.maxHp;
      p.maxHp = room.config.maxHp;
      p.combo = 0;
      p.maxCombo = 0;
      p.correctCount = 0;
      p.wrongCount = 0;
      p.totalDamage = 0;
      p.skipVoted = false;
    }

    pushSystemMessage(room, "Trận đấu bắt đầu! Hãy gõ thật nhanh từ tiếng Nhật tương ứng!");
    broadcastRoom(room);
    broadcastLobby();
    return { room: toPublicRoomState(room) };
  }

  if (params.action === "rematch") {
    if (room.status !== "finished") return { error: "Trận đấu chưa kết thúc." };
    if (!room.player1 || !room.player2) {
      room.status = "waiting";
      broadcastRoom(room);
      broadcastLobby();
      return { room: toPublicRoomState(room) };
    }

    if (Array.isArray(params.rematchWords) && params.rematchWords.length > 0) {
      room.words = sanitizeWords(
        params.rematchWords,
        room.config.level,
        room.config.topicId,
        room.config.topicName,
        room.config.wordCount
      );
    } else {
      room.words = [...room.words].sort(() => Math.random() - 0.5);
    }
    room.config.wordCount = room.words.length;
    room.status = "waiting";
    room.startedAt = null;
    room.finishedAt = null;
    resetPlayerProgress(room);
    room.winnerSlot = null;
    room.winnerName = null;
    room.finishReason = null;
    room.lastSolvedWord = null;
    room.lastCombatEvent = null;
    room.lastMissEvent = null;
    room.combatLog = [];

    for (const p of [room.player1, room.player2]) {
      p.hp = room.config.maxHp;
      p.maxHp = room.config.maxHp;
      p.combo = 0;
      p.maxCombo = 0;
      p.correctCount = 0;
      p.wrongCount = 0;
      p.totalDamage = 0;
      p.skipVoted = false;
      p.ready = false;
    }

    pushSystemMessage(room, `${actor.name} đã tạo ván đấu lại! Cả hai võ sĩ hãy bấm Sẵn sàng để bắt đầu.`);
    broadcastRoom(room);
    broadcastLobby();
    return { room: toPublicRoomState(room) };
  }

  if (params.action === "skip_word") {
    if (room.status !== "playing" || !opponent) {
      return { error: "Trận đấu không hoạt động." };
    }
    const skipSlot = actor.slot;
    const skippedWord = getPlayerWord(room, skipSlot);
    if (!skippedWord) {
      return { room: toPublicRoomState(room) };
    }

    // Independent question streams: each fighter skips only their own question
    actor.combo = 0;
    actor.skipVoted = false;
    const skippedEntry: BattleSolvedWord = {
      meaning: skippedWord.meaning,
      kanji: skippedWord.kanji,
      hiragana: skippedWord.hiragana,
      solvedBySlot: 0,
      solvedByName: `${actor.name} (bỏ qua)`,
      timestamp: Date.now(),
    };
    room.playerLastSolvedWords[skipSlot] = skippedEntry;
    room.lastSolvedWord = skippedEntry;
    pushSystemMessage(room, `${actor.name} đã bỏ qua một từ.`);
    advancePlayerWord(room, skipSlot);

    if (resolveWordsCompleted(room)) {
      broadcastLobby();
    }
    broadcastRoom(room);
    return { room: toPublicRoomState(room) };
  }

  if (params.action === "submit_answer") {
    if (room.status !== "playing" || !opponent) {
      return { error: "Trận đấu chưa bắt đầu hoặc đã kết thúc." };
    }
    const answerSlot = actor.slot;
    const word = getPlayerWord(room, answerSlot);
    if (!word) return { error: "Bạn đã hoàn thành toàn bộ từ vựng, hãy chờ đối thủ." };

    const rawAnswer = typeof params.answer === "string" ? params.answer.slice(0, 60) : "";
    const isCorrect = matchesBattleWord(rawAnswer, word);

    if (!isCorrect) {
      actor.wrongCount += 1;
      actor.combo = 0;
      room.combatSeq += 1;
      const missEvent: BattleMissEvent = {
        id: `miss-${Date.now()}-${room.combatSeq}`,
        seq: room.combatSeq,
        playerSlot: actor.slot,
        playerName: actor.name,
        timestamp: Date.now(),
      };
      room.lastMissEvent = missEvent;
      broadcastRoom(room);
      return { room: toPublicRoomState(room), correct: false };
    }

    const now = Date.now();
    const elapsedMs = now - room.currentWordStartedAt[answerSlot];
    actor.correctCount += 1;
    actor.combo += 1;
    if (actor.combo > actor.maxCombo) actor.maxCombo = actor.combo;
    actor.skipVoted = false;

    const damage = computeDamage(room.config.maxHp, room.config.wordCount, actor.combo, elapsedMs);
    opponent.hp = Math.max(0, opponent.hp - damage);
    actor.totalDamage += damage;

    const picked = pickSkillForHit(actor.combo, elapsedMs, actor.correctCount);
    room.combatSeq += 1;

    const combatEvent: BattleCombatEvent = {
      id: `hit-${now}-${room.combatSeq}`,
      seq: room.combatSeq,
      attackerSlot: actor.slot,
      defenderSlot: opponent.slot,
      attackerName: actor.name,
      defenderName: opponent.name,
      skill: picked.skill,
      skillNameVi: picked.nameVi,
      damage,
      isCrit: picked.isCrit,
      combo: actor.combo,
      wordAnswered: word.kanji || word.hiragana,
      wordKanji: word.kanji,
      wordHiragana: word.hiragana,
      wordMeaning: word.meaning,
      timestamp: now,
    };

    room.lastCombatEvent = combatEvent;
    room.combatLog.push(combatEvent);
    if (room.combatLog.length > 40) {
      room.combatLog = room.combatLog.slice(-40);
    }

    const solvedEntry: BattleSolvedWord = {
      meaning: word.meaning,
      kanji: word.kanji,
      hiragana: word.hiragana,
      solvedBySlot: actor.slot,
      solvedByName: actor.name,
      skill: picked.skill,
      skillNameVi: picked.nameVi,
      damage,
      timestamp: now,
    };
    room.playerLastSolvedWords[answerSlot] = solvedEntry;
    room.lastSolvedWord = solvedEntry;

    if (opponent.hp <= 0) {
      finalizeMatch(room, actor.slot, "ko");
      broadcastRoom(room);
      broadcastLobby();
      return { room: toPublicRoomState(room), correct: true };
    }

    advancePlayerWord(room, answerSlot);
    if (resolveWordsCompleted(room)) {
      broadcastLobby();
    }

    broadcastRoom(room);
    return { room: toPublicRoomState(room), correct: true };
  }

  return { error: "Hành động không hợp lệ." };
}

export function sendRoomChatMessage(params: {
  roomId: string;
  userId: string;
  userName: string;
  text: string;
}): { message?: BattleChatMessage; error?: string } {
  const code = params.roomId.toUpperCase();
  const room = store.rooms.get(code);
  if (!room) {
    return { error: "Phòng đã đóng nên không thể gửi tin nhắn." };
  }

  const cleanText = sanitizeChatText(params.text);
  if (!cleanText) {
    return { error: "Nội dung tin nhắn không được trống." };
  }

  let role: BattleRole = "spectator";
  let senderName = sanitizeName(params.userName, "Khán giả", 28);

  if (room.player1?.id === params.userId) {
    role = "player1";
    senderName = room.player1.name;
  } else if (room.player2?.id === params.userId) {
    role = "player2";
    senderName = room.player2.name;
  } else if (room.spectators.has(params.userId)) {
    role = "spectator";
    senderName = room.spectators.get(params.userId)!.name;
  }

  const message: BattleChatMessage = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    senderId: params.userId,
    senderName,
    role,
    text: cleanText,
    timestamp: Date.now(),
  };

  room.lastActivityAt = Date.now();
  room.messages.push(message);
  if (room.messages.length > MAX_CHAT_MESSAGES) {
    room.messages = room.messages.slice(-MAX_CHAT_MESSAGES);
  }

  broadcastRoom(room, "room:chat", { message });
  return { message };
}

export function subscribeToLobby(send: (event: string, data: unknown) => void): () => void {
  ensureReaper();
  const id = `lobby-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  store.lobbySubscribers.set(id, { id, send });
  return () => {
    store.lobbySubscribers.delete(id);
  };
}

export function subscribeToRoom(
  roomId: string,
  send: (event: string, data: unknown) => void,
  userId?: string
): (() => void) | null {
  ensureReaper();
  const code = roomId.toUpperCase();
  const room = store.rooms.get(code);
  if (!room) return null;

  const cleanUserId = userId ? userId.trim().slice(0, 64) : undefined;
  clearEmptyRoomTimer(room);
  if (cleanUserId) {
    clearUserDisconnectTimer(room, cleanUserId);
  }
  room.lastActivityAt = Date.now();

  const id = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  room.subscribers.set(id, { id, userId: cleanUserId, send });

  return () => {
    const currentRoom = store.rooms.get(code);
    if (!currentRoom) return;
    currentRoom.subscribers.delete(id);

    if (cleanUserId && !hasActiveSubscriberForUser(currentRoom, cleanUserId)) {
      clearUserDisconnectTimer(currentRoom, cleanUserId);
      const timer = setTimeout(() => {
        const latestRoom = store.rooms.get(code);
        if (!latestRoom) return;
        latestRoom.disconnectTimers.delete(cleanUserId);
        if (hasActiveSubscriberForUser(latestRoom, cleanUserId)) return;
        performBattleAction({
          roomId: code,
          userId: cleanUserId,
          action: "leave",
        });
      }, USER_DISCONNECT_GRACE_MS);
      if (typeof timer.unref === "function") {
        timer.unref();
      }
      currentRoom.disconnectTimers.set(cleanUserId, timer);
    }

    if (currentRoom.subscribers.size === 0) {
      scheduleEmptyRoomDeletion(currentRoom, EMPTY_ROOM_GRACE_MS);
    }
  };
}

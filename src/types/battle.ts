export type BattleLevel = "N5" | "N4" | "N3" | "N2" | "ALL";

export type BattleScriptMode = "auto" | "kanji" | "kana";

export type BattleAnswerMode = "input" | "quiz";

export interface BattleQuizChoice {
  id: string;
  kanji: string;
  hiragana: string;
  displayMain: string;
  displaySub?: string;
  answer: string;
}

export type BattleRole = "player1" | "player2" | "spectator";

export type BattleRoomStatus = "waiting" | "playing" | "finished";

export type BattleSkillType =
  | "jab_punch"
  | "power_hook"
  | "front_kick"
  | "roundhouse_kick"
  | "dragon_kick";

export interface BattleTopicOption {
  id: string;
  name: string;
  level: BattleLevel;
  wordCount: number;
}

export interface BattleWord {
  id: string;
  kanji: string;
  hiragana: string;
  meaning: string;
  level: string;
  topicId: string;
  topicName: string;
  phonetic?: string;
}

/** Public word prompt sent to clients (answers stay on server until solved/skipped) */
export interface BattleWordPrompt {
  index: number;
  total: number;
  meaning: string;
  level: string;
  topicName: string;
  hasKanji: boolean;
  kanjiLength: number;
  kanaLength: number;
  isKatakana: boolean;
  startedAt: number;
  choices?: BattleQuizChoice[];
}

export interface BattleSolvedWord {
  meaning: string;
  kanji: string;
  hiragana: string;
  solvedBySlot: 1 | 2 | 0; // 0 = skipped
  solvedByName: string;
  skill?: BattleSkillType;
  skillNameVi?: string;
  damage?: number;
  timestamp: number;
}

export interface BattlePlayerState {
  id: string;
  name: string;
  slot: 1 | 2;
  ready: boolean;
  hp: number;
  maxHp: number;
  combo: number;
  maxCombo: number;
  correctCount: number;
  wrongCount: number;
  totalDamage: number;
  skipVoted: boolean;
  joinedAt: number;
}

export interface BattleSpectatorState {
  id: string;
  name: string;
  joinedAt: number;
}

export interface BattleCombatEvent {
  id: string;
  seq: number;
  attackerSlot: 1 | 2;
  defenderSlot: 1 | 2;
  attackerName: string;
  defenderName: string;
  skill: BattleSkillType;
  skillNameVi: string;
  damage: number;
  isCrit: boolean;
  combo: number;
  wordAnswered: string;
  wordKanji: string;
  wordHiragana: string;
  wordMeaning: string;
  timestamp: number;
}

export interface BattleMissEvent {
  id: string;
  seq: number;
  playerSlot: 1 | 2;
  playerName: string;
  timestamp: number;
}

export interface BattleChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  role: BattleRole | "system";
  text: string;
  timestamp: number;
}

export interface BattleRoomConfig {
  level: BattleLevel;
  topicId: string;
  topicName: string;
  wordCount: number;
  maxHp: number;
  scriptMode: BattleScriptMode;
  answerMode: BattleAnswerMode;
}

export interface BattleRoomPublicState {
  id: string;
  name: string;
  status: BattleRoomStatus;
  config: BattleRoomConfig;
  hostId: string;
  player1: BattlePlayerState | null;
  player2: BattlePlayerState | null;
  spectators: BattleSpectatorState[];
  /** Each fighter has an independent question stream */
  playerWords: { 1: BattleWordPrompt | null; 2: BattleWordPrompt | null };
  /** Per-player last solved/skipped word so one player's progress never spoils or overwrites the other's UI */
  playerLastSolvedWords?: { 1: BattleSolvedWord | null; 2: BattleSolvedWord | null };
  lastSolvedWord: BattleSolvedWord | null;
  lastCombatEvent: BattleCombatEvent | null;
  lastMissEvent: BattleMissEvent | null;
  combatLog: BattleCombatEvent[];
  messages: BattleChatMessage[];
  winnerSlot: 1 | 2 | 0 | null;
  winnerName: string | null;
  finishReason: "ko" | "words_completed" | "forfeit" | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
}

export interface BattleRoomSummary {
  id: string;
  name: string;
  status: BattleRoomStatus;
  hostName: string;
  player1Name: string | null;
  player2Name: string | null;
  level: BattleLevel;
  topicName: string;
  wordCount: number;
  maxHp: number;
  scriptMode: BattleScriptMode;
  answerMode: BattleAnswerMode;
  playerCount: number;
  spectatorCount: number;
  createdAt: number;
}

export interface BattleMatchRecord {
  id: string;
  roomId: string;
  roomName: string;
  level: BattleLevel;
  topicName: string;
  maxHp: number;
  wordCount: number;
  wordsPlayed: number;
  player1: {
    id: string;
    name: string;
    hpLeft: number;
    correctCount: number;
    wrongCount: number;
    maxCombo: number;
    totalDamage: number;
  };
  player2: {
    id: string;
    name: string;
    hpLeft: number;
    correctCount: number;
    wrongCount: number;
    maxCombo: number;
    totalDamage: number;
  };
  winnerSlot: 1 | 2 | 0;
  winnerName: string;
  reason: "ko" | "words_completed" | "forfeit";
  durationSec: number;
  finishedAt: string;
}

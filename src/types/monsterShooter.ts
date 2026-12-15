import { BattleAnswerMode, BattleLevel, BattleWord } from "@/types/battle";

export type ShooterSourceMode = "ai" | "curriculum" | "notebook";

export interface ShooterStageConfig {
  stage: number; // 1..10
  wordCount: number; // 10, 12, 14, ..., 28
  monsterName: string;
  monsterTitle: string;
  monsterType:
    | "slime"
    | "bat"
    | "goblin"
    | "oni"
    | "golem"
    | "wyrm"
    | "tengu"
    | "knight"
    | "dragon"
    | "overlord";
  primaryColor: string;
  accentColor: string;
  glowColor: string;
  approachDurationSec: number; // Time for monster to reach defense line
  isBossStage: boolean;
}

export const TOTAL_SHOOTER_STAGES = 10;

export const SHOOTER_STAGES: ShooterStageConfig[] = [
  {
    stage: 1,
    wordCount: 10,
    monsterName: "Slime Năng Lượng",
    monsterTitle: "Đội quân tiên phong",
    monsterType: "slime",
    primaryColor: "#34D399",
    accentColor: "#059669",
    glowColor: "rgba(52, 211, 153, 0.45)",
    approachDurationSec: 20,
    isBossStage: false,
  },
  {
    stage: 2,
    wordCount: 12,
    monsterName: "Dơi Bóng Đêm",
    monsterTitle: "Bầy dơi trinh sát",
    monsterType: "bat",
    primaryColor: "#A78BFA",
    accentColor: "#7C3AED",
    glowColor: "rgba(167, 139, 250, 0.45)",
    approachDurationSec: 19,
    isBossStage: false,
  },
  {
    stage: 3,
    wordCount: 14,
    monsterName: "Goblin Cơ Giới",
    monsterTitle: "Lính đột kích",
    monsterType: "goblin",
    primaryColor: "#FBBF24",
    accentColor: "#D97706",
    glowColor: "rgba(251, 191, 36, 0.45)",
    approachDurationSec: 18,
    isBossStage: false,
  },
  {
    stage: 4,
    wordCount: 16,
    monsterName: "Quỷ Oni Lửa",
    monsterTitle: "Chiến binh địa ngục",
    monsterType: "oni",
    primaryColor: "#FB7185",
    accentColor: "#E11D48",
    glowColor: "rgba(251, 113, 133, 0.48)",
    approachDurationSec: 17.5,
    isBossStage: false,
  },
  {
    stage: 5,
    wordCount: 18,
    monsterName: "Golem Băng Giá",
    monsterTitle: "Tiểu Boss · Hộ vệ tầng 5",
    monsterType: "golem",
    primaryColor: "#38BDF8",
    accentColor: "#0284C7",
    glowColor: "rgba(56, 189, 248, 0.5)",
    approachDurationSec: 17,
    isBossStage: true,
  },
  {
    stage: 6,
    wordCount: 20,
    monsterName: "Hỏa Long Con",
    monsterTitle: "Đội quân bầu trời",
    monsterType: "wyrm",
    primaryColor: "#FB923C",
    accentColor: "#EA580C",
    glowColor: "rgba(251, 146, 60, 0.48)",
    approachDurationSec: 16.5,
    isBossStage: false,
  },
  {
    stage: 7,
    wordCount: 22,
    monsterName: "Thiên Cẩu Cyber",
    monsterTitle: "Sát thủ tốc độ",
    monsterType: "tengu",
    primaryColor: "#F472B6",
    accentColor: "#DB2777",
    glowColor: "rgba(244, 114, 182, 0.48)",
    approachDurationSec: 16,
    isBossStage: false,
  },
  {
    stage: 8,
    wordCount: 24,
    monsterName: "Hiệp Sĩ Hư Không",
    monsterTitle: "Cận vệ bóng tối",
    monsterType: "knight",
    primaryColor: "#818CF8",
    accentColor: "#4F46E5",
    glowColor: "rgba(129, 140, 248, 0.5)",
    approachDurationSec: 15.5,
    isBossStage: false,
  },
  {
    stage: 9,
    wordCount: 26,
    monsterName: "Huyết Long Cổ Đại",
    monsterTitle: "Hộ vệ cổng cuối",
    monsterType: "dragon",
    primaryColor: "#F87171",
    accentColor: "#DC2626",
    glowColor: "rgba(248, 113, 113, 0.52)",
    approachDurationSec: 15,
    isBossStage: false,
  },
  {
    stage: 10,
    wordCount: 28,
    monsterName: "Ma Vương Ngôn Ngữ",
    monsterTitle: "Boss Cuối · Màn 10",
    monsterType: "overlord",
    primaryColor: "#FF3B6B",
    accentColor: "#9F1239",
    glowColor: "rgba(255, 59, 107, 0.6)",
    approachDurationSec: 14.5,
    isBossStage: true,
  },
];

export const TOTAL_CAMPAIGN_WORDS = SHOOTER_STAGES.reduce((sum, s) => sum + s.wordCount, 0);

export interface ShooterRoomConfig {
  roomName: string;
  sourceMode: ShooterSourceMode;
  level: BattleLevel;
  topicId: string;
  topicName: string;
  maxHp: number;
  answerMode: BattleAnswerMode;
  /** Full pool for curriculum / notebook modes; for AI mode, initial stage 1 words */
  initialPool: BattleWord[];
}

export interface ShooterWordReview {
  kanji: string;
  hiragana: string;
  meaning: string;
  status: "correct" | "missed" | "skipped";
  stage: number;
}

export interface ShooterRunRecord {
  id: string;
  roomName: string;
  sourceMode: ShooterSourceMode;
  level: BattleLevel;
  topicName: string;
  answerMode: BattleAnswerMode;
  maxStageReached: number;
  clearedAll: boolean;
  score: number;
  kills: number;
  wrongCount: number;
  maxCombo: number;
  durationSec: number;
  finishedAt: string;
}

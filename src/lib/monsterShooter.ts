import { BattleQuizChoice, BattleWord, BattleWordPrompt } from "@/types/battle";
import { ShooterRunRecord } from "@/types/monsterShooter";
import {
  cleanBattleAnswer,
  hasKanjiChars,
  isMostlyKatakana,
  katakanaToHiragana,
  normalizeForComparison,
  splitChars,
} from "@/lib/japaneseRomaji";

export function shuffleList<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Sample `count` words from a pool, preferring unused words first.
 * Cycles reshuffled copies if the pool has fewer unique words than needed.
 */
export function sampleStageWords(
  pool: BattleWord[],
  count: number,
  usedKeys: Set<string>
): BattleWord[] {
  if (pool.length === 0) return [];

  const getKey = (w: BattleWord) => `${w.kanji || ""}|${w.hiragana || ""}|${w.meaning}`;
  const unused = shuffleList(pool.filter((w) => !usedKeys.has(getKey(w))));
  const result: BattleWord[] = [];

  for (const w of unused) {
    if (result.length >= count) break;
    usedKeys.add(getKey(w));
    result.push(w);
  }

  // If still short, cycle reshuffled pool
  while (result.length < count) {
    const batch = shuffleList(pool);
    for (const w of batch) {
      if (result.length >= count) break;
      result.push({ ...w, id: `${w.id}-st-${result.length}-${Date.now()}` });
    }
  }

  return result;
}

/** Build 4-choice quiz options for a target word from the available pool */
export function buildQuizChoices(
  target: BattleWord,
  distractorPool: BattleWord[]
): BattleQuizChoice[] {
  const targetHira = cleanBattleAnswer(target.hiragana || target.kanji);
  const targetKanji = cleanBattleAnswer(target.kanji || "");
  const targetHasKanji = Boolean(targetKanji && targetKanji !== targetHira && hasKanjiChars(targetKanji));

  const toChoice = (w: BattleWord, idx: number): BattleQuizChoice => {
    const hira = cleanBattleAnswer(w.hiragana || w.kanji);
    const kj = cleanBattleAnswer(w.kanji || "");
    const hasKj = Boolean(kj && kj !== hira && hasKanjiChars(kj));
    return {
      id: `${w.id || idx}-${idx}`,
      kanji: hasKj ? kj : "",
      hiragana: hira,
      displayMain: hasKj ? kj : hira,
      displaySub: hasKj ? hira : undefined,
      answer: hasKj ? kj : hira,
    };
  };

  const correctChoice = toChoice(target, 0);
  const seenAnswers = new Set<string>([
    normalizeForComparison(targetHira),
    targetHasKanji ? normalizeForComparison(targetKanji) : "",
  ]);

  const distractors: BattleQuizChoice[] = [];
  for (const candidate of shuffleList(distractorPool)) {
    if (distractors.length >= 3) break;
    const hira = cleanBattleAnswer(candidate.hiragana || candidate.kanji);
    const kj = cleanBattleAnswer(candidate.kanji || "");
    const normHira = normalizeForComparison(hira);
    const normKj = normalizeForComparison(kj);
    if (!normHira || seenAnswers.has(normHira) || (normKj && seenAnswers.has(normKj))) {
      continue;
    }
    seenAnswers.add(normHira);
    if (normKj) seenAnswers.add(normKj);
    distractors.push(toChoice(candidate, distractors.length + 1));
  }

  // Fallback synthetic distractors if pool is tiny
  const fallbackKana = ["みず", "やま", "そら", "かぜ", "はな", "ほし", "つき", "うみ"];
  let fbIdx = 0;
  while (distractors.length < 3 && fbIdx < fallbackKana.length) {
    const kana = fallbackKana[fbIdx++];
    if (seenAnswers.has(kana)) continue;
    seenAnswers.add(kana);
    distractors.push({
      id: `fb-${fbIdx}`,
      kanji: "",
      hiragana: kana,
      displayMain: kana,
      answer: kana,
    });
  }

  return shuffleList([correctChoice, ...distractors]);
}

/** Convert a BattleWord into BattleWordPrompt compatible with JapaneseSlotInput */
export function buildShooterWordPrompt(
  word: BattleWord,
  index: number,
  total: number,
  answerMode: "input" | "quiz",
  distractorPool: BattleWord[]
): BattleWordPrompt {
  const cleanHira = cleanBattleAnswer(word.hiragana || word.kanji);
  const cleanKanji = cleanBattleAnswer(word.kanji || "");
  const hasKanji = Boolean(cleanKanji && cleanKanji !== cleanHira && hasKanjiChars(cleanKanji));

  return {
    index,
    total,
    meaning: word.meaning,
    level: word.level || "N5",
    topicName: word.topicName || "Từ vựng",
    hasKanji,
    kanjiLength: hasKanji ? splitChars(cleanKanji).length : 0,
    kanaLength: Math.max(1, splitChars(cleanHira).length),
    isKatakana: isMostlyKatakana(cleanHira),
    startedAt: Date.now(),
    choices: answerMode === "quiz" ? buildQuizChoices(word, distractorPool) : undefined,
  };
}

/** Check if user's submitted answer matches the target word (Kanji, Hiragana, or Katakana equivalent) */
export function isShooterAnswerCorrect(userAnswer: string, target: BattleWord): boolean {
  const normInput = normalizeForComparison(userAnswer);
  if (!normInput) return false;

  const normInputHira = katakanaToHiragana(normInput);
  const cleanKanji = normalizeForComparison(target.kanji || "");
  const cleanHira = normalizeForComparison(target.hiragana || "");
  const cleanHiraAsHira = katakanaToHiragana(cleanHira);

  if (cleanKanji && normInput === cleanKanji) return true;
  if (cleanHira && (normInput === cleanHira || normInputHira === cleanHiraAsHira)) return true;

  return false;
}

const HISTORY_STORAGE_PREFIX = "learnd_monster_shooter_history_v1";

export function loadShooterHistory(userKey?: string): ShooterRunRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const key = `${HISTORY_STORAGE_PREFIX}_${userKey || "guest"}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ShooterRunRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveShooterHistoryRecord(record: ShooterRunRecord, userKey?: string): ShooterRunRecord[] {
  if (typeof window === "undefined") return [record];
  const key = `${HISTORY_STORAGE_PREFIX}_${userKey || "guest"}`;
  const existing = loadShooterHistory(userKey);
  const next = [record, ...existing.filter((r) => r.id !== record.id)].slice(0, 30);
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
}

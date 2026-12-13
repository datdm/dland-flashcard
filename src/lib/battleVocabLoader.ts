import fs from "fs";
import path from "path";
import { BattleLevel, BattleTopicOption, BattleWord } from "@/types/battle";
import { cleanBattleAnswer } from "./japaneseRomaji";

interface RawVocab {
  id?: string;
  kanji?: string;
  hiragana?: string;
  meaning?: string;
  phonetic?: string;
}

interface RawLesson {
  id: string;
  name: string;
  level?: string;
  vocabulary?: RawVocab[];
}

interface CachedVocabBank {
  loadedAt: number;
  topics: BattleTopicOption[];
  words: BattleWord[];
}

declare global {
  // eslint-disable-next-line no-var
  var __learndBattleVocabCache: CachedVocabBank | undefined;
}

const DATA_FILES: Array<{ level: Exclude<BattleLevel, "ALL">; file: string; type: "curriculum" | "supermaster" }> = [
  { level: "N5", file: "n5-curriculum.json", type: "curriculum" },
  { level: "N5", file: "n5-super-master.json", type: "supermaster" },
  { level: "N4", file: "n4-curriculum.json", type: "curriculum" },
  { level: "N3", file: "n3-mimi-kara-oboeru.json", type: "curriculum" },
  { level: "N2", file: "n2-mimi-kara-oboeru.json", type: "curriculum" },
];

function sanitizeDisplayWord(w: RawVocab): { kanji: string; hiragana: string; meaning: string } | null {
  const meaning = (w.meaning || "").trim();
  if (!meaning) return null;

  const rawKanji = cleanBattleAnswer(w.kanji || "");
  const rawHiragana = cleanBattleAnswer(w.hiragana || "");

  // Must have at least a Hiragana/Katakana or Kanji form with reasonable length (1..12 chars)
  const effectiveKana = rawHiragana || rawKanji;
  if (!effectiveKana) return null;

  const kanaLen = Array.from(effectiveKana).length;
  if (kanaLen < 1 || kanaLen > 12) return null;

  const kanji = rawKanji && rawKanji !== effectiveKana && Array.from(rawKanji).length <= 10 ? rawKanji : "";

  return {
    kanji,
    hiragana: effectiveKana,
    meaning,
  };
}

function loadVocabBank(): CachedVocabBank {
  if (globalThis.__learndBattleVocabCache) {
    return globalThis.__learndBattleVocabCache;
  }

  const dataDir = path.join(process.cwd(), "public", "data");
  const topics: BattleTopicOption[] = [];
  const words: BattleWord[] = [];
  const seenTopicIds = new Set<string>();

  for (const entry of DATA_FILES) {
    const filePath = path.join(dataDir, entry.file);
    if (!fs.existsSync(filePath)) continue;

    try {
      const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      let lessons: RawLesson[] = [];

      if (entry.type === "curriculum" && Array.isArray(raw.lessons)) {
        lessons = raw.lessons;
      } else if (entry.type === "supermaster" && Array.isArray(raw.curriculums)) {
        lessons = raw.curriculums[0]?.lessons || [];
      }

      for (const lesson of lessons) {
        if (!lesson?.id || !lesson?.name || !Array.isArray(lesson.vocabulary)) continue;
        const topicId = `${entry.level.toLowerCase()}__${lesson.id}`;
        if (seenTopicIds.has(topicId)) continue;

        const lessonWords: BattleWord[] = [];
        const seenInLesson = new Set<string>();

        for (let i = 0; i < lesson.vocabulary.length; i++) {
          const item = lesson.vocabulary[i];
          const cleaned = sanitizeDisplayWord(item);
          if (!cleaned) continue;

          const dedupeKey = `${cleaned.kanji}|${cleaned.hiragana}`;
          if (seenInLesson.has(dedupeKey)) continue;
          seenInLesson.add(dedupeKey);

          lessonWords.push({
            id: item.id || `${topicId}-${i}`,
            kanji: cleaned.kanji,
            hiragana: cleaned.hiragana,
            meaning: cleaned.meaning,
            level: entry.level,
            topicId,
            topicName: lesson.name,
            phonetic: item.phonetic,
          });
        }

        if (lessonWords.length >= 4) {
          seenTopicIds.add(topicId);
          topics.push({
            id: topicId,
            name: lesson.name,
            level: entry.level,
            wordCount: lessonWords.length,
          });
          words.push(...lessonWords);
        }
      }
    } catch (err) {
      console.error(`[BattleVocabLoader] Failed to parse ${entry.file}:`, err);
    }
  }

  const bank: CachedVocabBank = {
    loadedAt: Date.now(),
    topics,
    words,
  };
  globalThis.__learndBattleVocabCache = bank;
  return bank;
}

export function getBattleTopicsCatalog(): {
  levels: Array<{ level: BattleLevel; label: string; wordCount: number; topicCount: number }>;
  topics: BattleTopicOption[];
} {
  const bank = loadVocabBank();
  const levelOrder: Array<{ level: BattleLevel; label: string }> = [
    { level: "N5", label: "JLPT N5 (Sơ cấp)" },
    { level: "N4", label: "JLPT N4 (Sơ trung cấp)" },
    { level: "N3", label: "JLPT N3 (Trung cấp)" },
    { level: "N2", label: "JLPT N2 (Trung cao cấp)" },
    { level: "ALL", label: "Tất cả trình độ (N5–N2)" },
  ];

  const levels = levelOrder.map((l) => {
    const matchingWords = l.level === "ALL" ? bank.words : bank.words.filter((w) => w.level === l.level);
    const matchingTopics = l.level === "ALL" ? bank.topics : bank.topics.filter((t) => t.level === l.level);
    return {
      level: l.level,
      label: l.label,
      wordCount: matchingWords.length,
      topicCount: matchingTopics.length,
    };
  });

  return { levels, topics: bank.topics };
}

export function getTopicNameById(level: BattleLevel, topicId: string): string {
  if (!topicId || topicId === "ALL") {
    return level === "ALL" ? "Tất cả chủ đề (N5–N2)" : `Tổng hợp ${level}`;
  }
  const bank = loadVocabBank();
  const found = bank.topics.find((t) => t.id === topicId);
  return found ? found.name : `Chủ đề ${level}`;
}

export function sampleBattleWords(
  level: BattleLevel,
  topicId: string,
  requestedCount: number,
  scriptMode: "auto" | "kanji" | "kana" = "auto"
): BattleWord[] {
  const bank = loadVocabBank();

  let pool = bank.words.filter((w) => {
    if (topicId && topicId !== "ALL") {
      return w.topicId === topicId;
    }
    if (level !== "ALL") {
      return w.level === level;
    }
    return true;
  });

  // If user specifically chose "kanji" script mode, prefer words that have Kanji (fallback to full pool if too few)
  if (scriptMode === "kanji") {
    const kanjiOnly = pool.filter((w) => w.kanji.length > 0);
    if (kanjiOnly.length >= Math.min(5, requestedCount)) {
      pool = kanjiOnly;
    }
  }

  // Fallback to level pool if topic had too few words
  if (pool.length === 0) {
    pool = level === "ALL" ? [...bank.words] : bank.words.filter((w) => w.level === level);
  }
  if (pool.length === 0) {
    pool = [...bank.words];
  }

  // Deduplicate by meaning + hiragana
  const deduped: BattleWord[] = [];
  const seen = new Set<string>();
  for (const w of pool) {
    const key = `${w.hiragana}|${w.meaning}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(w);
    }
  }

  // Fisher-Yates shuffle
  const shuffled = [...deduped];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const targetCount = Math.max(5, Math.min(100, requestedCount));
  if (shuffled.length >= targetCount) {
    return shuffled.slice(0, targetCount);
  }

  // If pool is smaller than requestedCount, cycle shuffled copies so match has enough words
  const result: BattleWord[] = [...shuffled];
  while (result.length < targetCount && shuffled.length > 0) {
    const nextBatch = [...shuffled];
    for (let i = nextBatch.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [nextBatch[i], nextBatch[j]] = [nextBatch[j], nextBatch[i]];
    }
    for (const item of nextBatch) {
      if (result.length >= targetCount) break;
      result.push({ ...item, id: `${item.id}-r${result.length}` });
    }
  }

  return result;
}

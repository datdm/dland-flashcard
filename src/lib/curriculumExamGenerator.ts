import { CurriculumBook, KanjiItem, LessonExercise } from "@/lib/repositories/types";
import { GrammarPoint } from "@/types";
import {
  ExamData,
  ExamMajorSection,
  ExamMondai,
  ExamQuestion,
  ExamSection,
} from "@/types/exam";
import { getJLPTLevelStructure } from "@/data/jlptStructure";
import { JLPT_SECTION_TIME_MINUTES } from "@/lib/examUtils";

const KANJI_REGEX = /[\u4e00-\u9faf]/;
const VALID_JLPT_LEVELS = new Set(["N5", "N4", "N3", "N2", "N1"]);

interface NormalizedVocabEntry {
  id: string;
  kanji: string;
  hiragana: string;
  meaning: string;
  onyomi?: string;
  wordType?: string;
  lessonName: string;
}

interface GrammarWithLesson {
  point: GrammarPoint;
  lessonName: string;
}

interface ExerciseWithLesson {
  exercise: LessonExercise;
  lessonName: string;
}

interface KanjiWithLesson {
  item: KanjiItem;
  lessonName: string;
}

export interface CurriculumExamPreview {
  level: string;
  canGenerate: boolean;
  estimatedQuestions: number;
  estimatedMinutes: number;
  sections: Array<{
    id: "vocab" | "grammar" | "reading";
    label: string;
    japaneseName: string;
    questionCount: number;
  }>;
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeLevel(rawLevel?: string): "N5" | "N4" | "N3" | "N2" | "N1" {
  const upper = (rawLevel || "N5").toUpperCase();
  if (VALID_JLPT_LEVELS.has(upper)) {
    return upper as "N5" | "N4" | "N3" | "N2" | "N1";
  }
  return "N5";
}

function cleanText(value?: string): string {
  return (value || "").replace(/\s+/g, " ").trim();
}

function isCleanLookupWord(word: string): boolean {
  if (!word) return false;
  if (word.includes("～") || word.includes("~") || word.includes("…") || word.includes("/")) {
    return false;
  }
  return word.length >= 1 && word.length <= 12;
}

function hasKanji(text: string): boolean {
  return KANJI_REGEX.test(text);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function pickDistractors<T>(
  pool: T[],
  correctKey: string,
  getKey: (item: T) => string,
  count: number,
  preferFn?: (item: T) => boolean
): string[] {
  const seen = new Set<string>([correctKey]);
  const preferred: string[] = [];
  const fallback: string[] = [];

  for (const item of shuffle(pool)) {
    const key = cleanText(getKey(item));
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (preferFn && preferFn(item)) {
      preferred.push(key);
    } else {
      fallback.push(key);
    }
  }

  return [...preferred, ...fallback].slice(0, count);
}

function buildShuffledOptions(correct: string, distractors: string[]): {
  options: string[];
  correctIndex: number;
} {
  const indexed = [
    { text: correct, isCorrect: true },
    ...distractors.map((text) => ({ text, isCorrect: false })),
  ];
  const mixed = shuffle(indexed);
  const correctIndex = mixed.findIndex((item) => item.isCorrect);
  return {
    options: mixed.map((item) => item.text),
    correctIndex: correctIndex >= 0 ? correctIndex : 0,
  };
}

function collectBookPools(book: CurriculumBook) {
  const lessons = book.lessons || [];
  const vocabList: NormalizedVocabEntry[] = [];
  const seenVocabKey = new Set<string>();
  const kanjiList: KanjiWithLesson[] = [];
  const seenKanji = new Set<string>();
  const grammarList: GrammarWithLesson[] = [];
  const seenGrammar = new Set<string>();
  const vocabExercises: ExerciseWithLesson[] = [];
  const grammarExercises: ExerciseWithLesson[] = [];
  const readingExercises: ExerciseWithLesson[] = [];
  const seenExercisePrompt = new Set<string>();
  const exampleSentences: string[] = [];

  for (const lesson of lessons) {
    const lessonName = lesson.name || "";

    for (const v of lesson.vocabulary || []) {
      const kanji = cleanText(v.kanji);
      const hiragana = cleanText(v.hiragana);
      const meaning = cleanText(v.meaning);
      const key = `${kanji}|${hiragana}`;
      if (!meaning || (!kanji && !hiragana) || seenVocabKey.has(key)) continue;
      seenVocabKey.add(key);
      vocabList.push({
        id: v.id,
        kanji,
        hiragana,
        meaning,
        onyomi: cleanText(v.onyomi),
        wordType: cleanText(v.wordType),
        lessonName,
      });
    }

    for (const k of lesson.kanjiItems || []) {
      const char = cleanText(k.kanji);
      if (char && !seenKanji.has(char)) {
        seenKanji.add(char);
        kanjiList.push({ item: k, lessonName });
      }
      // Also feed kanji compound words into vocab pool so Kanji books get authentic Mondai 1 & 2
      for (const comp of k.compounds || []) {
        const cKanji = cleanText(comp.kanji);
        const cHira = cleanText(comp.hiragana);
        const cMeaning = cleanText(comp.meaning);
        const key = `${cKanji}|${cHira}`;
        if (!cKanji || !cHira || !cMeaning || seenVocabKey.has(key)) continue;
        seenVocabKey.add(key);
        vocabList.push({
          id: `${k.id}-comp-${cKanji}`,
          kanji: cKanji,
          hiragana: cHira,
          meaning: cMeaning,
          onyomi: cleanText(k.hanViet),
          wordType: "Từ ghép Kanji",
          lessonName,
        });
      }
    }

    for (const g of lesson.grammarPoints || []) {
      const struct = cleanText(g.structure);
      if (!struct || seenGrammar.has(struct)) continue;
      seenGrammar.add(struct);
      grammarList.push({ point: g, lessonName });
      for (const ex of g.examples || []) {
        const sentence = cleanText(ex.sentence);
        if (sentence.length >= 6) {
          exampleSentences.push(sentence);
        }
      }
    }

    for (const ex of lesson.exercises || []) {
      const prompt = cleanText(ex.prompt);
      if (
        !prompt ||
        !Array.isArray(ex.options) ||
        ex.options.length < 4 ||
        typeof ex.correctIndex !== "number" ||
        ex.correctIndex < 0 ||
        ex.correctIndex >= ex.options.length
      ) {
        continue;
      }
      if (seenExercisePrompt.has(prompt)) continue;
      seenExercisePrompt.add(prompt);

      if (ex.type === "vocab") {
        vocabExercises.push({ exercise: ex, lessonName });
      } else if (ex.type === "reading") {
        readingExercises.push({ exercise: ex, lessonName });
      } else {
        grammarExercises.push({ exercise: ex, lessonName });
      }
    }
  }

  return {
    vocabList,
    kanjiList,
    grammarList,
    vocabExercises,
    grammarExercises,
    readingExercises,
    exampleSentences,
  };
}

function findSentenceWithWord(word: string, sentences: string[]): string | null {
  if (!word || word.length < 2) return null;
  for (const s of sentences) {
    if (s.includes(word) && s.length <= 55) {
      return s;
    }
  }
  return null;
}

/**
 * Splits a Japanese sentence into 4 meaningful chunks for JLPT ★ (文の組み立て) questions.
 * Returns null if the sentence cannot be cleanly split into 4 distinct chunks.
 */
function splitJapaneseSentenceIntoFourChunks(sentence: string): {
  prefix: string;
  chunks: [string, string, string, string];
  suffix: string;
} | null {
  const clean = cleanText(sentence)
    .replace(/^[「『（(]/, "")
    .replace(/[」』）)]$/, "");

  // Require reasonable length so 4 chunks are meaningful
  if (clean.length < 12 || clean.length > 44) return null;
  if (clean.includes("…") || clean.includes("／") || clean.includes("/")) return null;

  // Strip trailing punctuation to use as clean suffix
  let suffix = "";
  let body = clean;
  const endMatch = body.match(/([。？！?!]+)$/);
  if (endMatch) {
    suffix = endMatch[1];
    body = body.slice(0, -suffix.length);
  }

  // Tokenize Japanese sentence into phrase-like bunsetsu chunks at punctuation/particles
  const rawTokens: string[] = [];
  let buf = "";
  const breakAfterParticles = new Set(["は", "が", "を", "に", "で", "へ", "と", "も", "の", "から", "まで", "より", "、", "て", "で"]);

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    buf += ch;
    const next = body[i + 1] || "";

    const isComma = ch === "、";
    const isParticleBoundary =
      buf.length >= 2 &&
      breakAfterParticles.has(ch) &&
      next !== "" &&
      !breakAfterParticles.has(next) &&
      next !== "。" &&
      next !== "、";

    if (isComma || isParticleBoundary) {
      rawTokens.push(buf);
      buf = "";
    }
  }
  if (buf) rawTokens.push(buf);

  // Merge ultra-short tokens (< 2 chars) into neighbors
  const tokens: string[] = [];
  for (const tok of rawTokens) {
    if (tokens.length > 0 && tok.length === 1) {
      tokens[tokens.length - 1] += tok;
    } else {
      tokens.push(tok);
    }
  }

  // Need at least 4 tokens; if > 6, merge smallest adjacent pair until 4..6 tokens
  while (tokens.length > 6) {
    let minIdx = 0;
    let minLen = Infinity;
    for (let i = 0; i < tokens.length - 1; i++) {
      const combinedLen = tokens[i].length + tokens[i + 1].length;
      if (combinedLen < minLen) {
        minLen = combinedLen;
        minIdx = i;
      }
    }
    tokens.splice(minIdx, 2, tokens[minIdx] + tokens[minIdx + 1]);
  }

  if (tokens.length < 4) return null;

  let prefix = "";
  let working = [...tokens];
  if (working.length === 6) {
    prefix = working.shift()!;
    suffix = working.pop()! + suffix;
  } else if (working.length === 5) {
    prefix = working.shift()!;
  }

  if (working.length !== 4) return null;
  const trimmed = working.map((t) => t.trim()) as [string, string, string, string];
  if (new Set(trimmed).size !== 4 || trimmed.some((t) => t.length < 2)) {
    return null;
  }

  return { prefix, chunks: trimmed, suffix };
}

function buildExerciseQuestion(
  id: number,
  entry: ExerciseWithLesson,
  mondaiLabel: string,
  mondaiNumber: number,
  majorSection: "vocab" | "grammar" | "reading"
): ExamQuestion {
  const { exercise, lessonName } = entry;
  const correctText = exercise.options[exercise.correctIndex];
  const distractors = exercise.options.filter((_, idx) => idx !== exercise.correctIndex).slice(0, 3);
  const { options, correctIndex } = buildShuffledOptions(correctText, distractors);

  // Format prompt blanks into clean JLPT style （　　　）
  const formattedPrompt = exercise.prompt
    .replace(/（\s*_+\s*）/g, "（　　　）")
    .replace(/\(\s*_+\s*\)/g, "（　　　）")
    .replace(/_{3,}/g, "（　　　）");

  return {
    id,
    question: formattedPrompt,
    type: "single",
    options,
    answers: [correctIndex],
    explanation: exercise.explanation
      ? `${exercise.explanation}${lessonName ? ` (${lessonName})` : ""}`
      : lessonName
      ? `Kiến thức từ: ${lessonName}`
      : undefined,
    mondai: mondaiLabel,
    mondaiNumber,
    majorSection,
  };
}

function getLevelMondaiConfig(level: "N5" | "N4" | "N3" | "N2" | "N1") {
  const struct = getJLPTLevelStructure(level);
  const allMajorSections = struct.sections.flatMap((s) => s.majorSections);
  const vocabMajor = allMajorSections.find((m) => m.id === "vocab");
  const grammarMajor = allMajorSections.find((m) => m.id === "grammar");
  const readingMajor = allMajorSections.find((m) => m.id === "reading");

  return {
    vocabMondais: vocabMajor?.mondais || [],
    grammarMondais: grammarMajor?.mondais || [],
    readingMondais: readingMajor?.mondais || [],
  };
}

export function getCurriculumExamPreview(book: CurriculumBook): CurriculumExamPreview {
  const level = normalizeLevel(book.level);
  const pools = collectBookPools(book);
  const cfg = getLevelMondaiConfig(level);

  const kanjiVocabCount = pools.vocabList.filter(
    (v) => hasKanji(v.kanji) && v.hiragana && isCleanLookupWord(v.kanji)
  ).length;
  const hasVocabData = pools.vocabList.length >= 4 || pools.kanjiList.length >= 4 || pools.vocabExercises.length >= 4;
  const hasGrammarData = pools.grammarExercises.length >= 4 || pools.grammarList.length >= 4;
  const hasReadingData = pools.readingExercises.length > 0;

  const sections: CurriculumExamPreview["sections"] = [];
  let totalQ = 0;

  if (hasVocabData) {
    const m1Target = cfg.vocabMondais[0]?.questionCount ?? 8;
    const m2Target = cfg.vocabMondais[1]?.questionCount ?? 6;
    const m3Target = cfg.vocabMondais[2]?.questionCount ?? 8;
    const m4Target = cfg.vocabMondais[3]?.questionCount ?? 5;

    const m1 = Math.min(m1Target, Math.floor(kanjiVocabCount / 2));
    const m2 = Math.min(m2Target, Math.max(0, kanjiVocabCount - m1));
    const m3 = Math.min(
      m3Target,
      pools.vocabExercises.length > 0
        ? pools.vocabExercises.length
        : pools.kanjiList.length >= 4
        ? pools.kanjiList.length
        : Math.max(0, pools.vocabList.length - m1 - m2)
    );
    const m4 =
      pools.vocabList.length >= 12
        ? Math.min(m4Target, Math.max(0, pools.vocabList.length - m1 - m2))
        : 0;

    const vocabCount = Math.max(0, m1 + m2 + m3 + m4);
    if (vocabCount > 0) {
      sections.push({
        id: "vocab",
        label: "Chữ Hán & Từ vựng",
        japaneseName: "文字・語彙",
        questionCount: vocabCount,
      });
      totalQ += vocabCount;
    }
  }

  if (hasGrammarData) {
    const g1Target = cfg.grammarMondais[0]?.questionCount ?? 12;
    const g2Target = cfg.grammarMondais[1]?.questionCount ?? 5;
    const g1 = Math.min(g1Target, pools.grammarExercises.length + pools.grammarList.length);
    const g2 = Math.min(g2Target, pools.grammarList.length);
    const grammarCount = g1 + g2;
    if (grammarCount > 0) {
      sections.push({
        id: "grammar",
        label: "Ngữ pháp & Dựng câu ★",
        japaneseName: "文法",
        questionCount: grammarCount,
      });
      totalQ += grammarCount;
    }
  }

  if (hasReadingData) {
    const rCount = Math.min(6, pools.readingExercises.length);
    sections.push({
      id: "reading",
      label: "Đọc hiểu",
      japaneseName: "読解",
      questionCount: rCount,
    });
    totalQ += rCount;
  }

  const levelTimeMap = JLPT_SECTION_TIME_MINUTES[level];
  const estimatedMinutes =
    levelTimeMap && sections.length > 0
      ? sections.reduce((sum, s) => sum + (levelTimeMap[s.id] ?? 20), 0)
      : Math.max(15, Math.min(75, Math.ceil((totalQ * 1.15) / 5) * 5));

  return {
    level,
    canGenerate: totalQ >= 5,
    estimatedQuestions: totalQ,
    estimatedMinutes,
    sections,
  };
}

/**
 * Generates a full JLPT-structured ExamData strictly from the given CurriculumBook's own data.
 */
export function generateCurriculumFinalExam(
  book: CurriculumBook,
  options?: { examNumber?: number }
): ExamData {
  const level = normalizeLevel(book.level);
  const pools = collectBookPools(book);
  const cfg = getLevelMondaiConfig(level);

  const questions: ExamQuestion[] = [];
  const majorSections: ExamMajorSection[] = [];
  const flatSections: ExamSection[] = [];
  let nextQId = 1;

  // =========================================================================
  // 1. MAJOR SECTION: VOCAB & KANJI (文字・語彙)
  // =========================================================================
  const vocabMondaisOut: ExamMondai[] = [];
  const vocabQuestionIdsAll: number[] = [];
  const usedVocabIds = new Set<string>();

  const kanjiVocabPool = pools.vocabList.filter(
    (v) =>
      hasKanji(v.kanji) &&
      v.hiragana &&
      v.kanji !== v.hiragana &&
      isCleanLookupWord(v.kanji) &&
      isCleanLookupWord(v.hiragana)
  );

  // --- Mondai 1: 漢字読み (Cách đọc Kanji) ---
  const m1Meta = cfg.vocabMondais[0];
  const m1Num = m1Meta?.mondaiNumber ?? 1;
  const m1Target = m1Meta?.questionCount ?? (level === "N5" ? 10 : level === "N4" ? 9 : 8);
  const m1Title = `問題 ${m1Num}: 漢字読み (Cách đọc chữ Hán)`;
  const m1Instruction = "【　】の 言葉の 読み方として 最もよいものを、1・2・3・4から 一つ選びなさい。";
  const m1QIds: number[] = [];

  for (const item of shuffle(kanjiVocabPool)) {
    if (m1QIds.length >= m1Target) break;
    if (usedVocabIds.has(item.id)) continue;

    const distractors = pickDistractors(
      kanjiVocabPool,
      item.hiragana,
      (v) => v.hiragana,
      3,
      (v) =>
        Math.abs(v.hiragana.length - item.hiragana.length) <= 2 &&
        (!item.wordType || v.wordType === item.wordType)
    );
    if (distractors.length < 3) continue;

    usedVocabIds.add(item.id);
    const { options, correctIndex } = buildShuffledOptions(item.hiragana, distractors);
    const ctxSentence = findSentenceWithWord(item.kanji, pools.exampleSentences);
    const prompt = ctxSentence
      ? ctxSentence.replace(new RegExp(escapeRegExp(item.kanji)), `【${item.kanji}】`)
      : `【${item.kanji}】の 読み方は どれですか。`;

    const qId = nextQId++;
    questions.push({
      id: qId,
      question: prompt,
      type: "single",
      options,
      answers: [correctIndex],
      explanation: `「${item.kanji}（${item.hiragana}）」${item.onyomi ? ` [${item.onyomi}]` : ""}: ${item.meaning}. (${item.lessonName})`,
      mondai: m1Title,
      mondaiNumber: m1Num,
      majorSection: "vocab",
    });
    m1QIds.push(qId);
    vocabQuestionIdsAll.push(qId);
  }

  if (m1QIds.length > 0) {
    vocabMondaisOut.push({
      id: `vocab-mondai-${m1Num}`,
      mondaiNumber: m1Num,
      title: m1Title,
      instruction: m1Instruction,
      questionIds: m1QIds,
    });
  }

  // --- Mondai 2: 表記 (Cách viết Kanji từ Hiragana) ---
  const m2Meta = cfg.vocabMondais[1];
  const m2Num = m2Meta?.mondaiNumber ?? 2;
  const m2Target = m2Meta?.questionCount ?? (level === "N5" ? 8 : 6);
  const m2Title = `問題 ${m2Num}: 表記 (Cách viết chữ Hán)`;
  const m2Instruction = "【　】の 言葉を 漢字で 書くとき、最もよいものを 1・2・3・4から 一つ選びなさい。";
  const m2QIds: number[] = [];

  for (const item of shuffle(kanjiVocabPool)) {
    if (m2QIds.length >= m2Target) break;
    if (usedVocabIds.has(item.id)) continue;

    const distractors = pickDistractors(
      kanjiVocabPool,
      item.kanji,
      (v) => v.kanji,
      3,
      (v) => Math.abs(v.kanji.length - item.kanji.length) <= 1
    );
    if (distractors.length < 3) continue;

    usedVocabIds.add(item.id);
    const { options, correctIndex } = buildShuffledOptions(item.kanji, distractors);
    const ctxSentence = findSentenceWithWord(item.kanji, pools.exampleSentences);
    const prompt = ctxSentence
      ? ctxSentence.replace(new RegExp(escapeRegExp(item.kanji)), `【${item.hiragana}】`)
      : `【${item.hiragana}】（${item.meaning}）の 漢字は どれですか。`;

    const qId = nextQId++;
    questions.push({
      id: qId,
      question: prompt,
      type: "single",
      options,
      answers: [correctIndex],
      explanation: `「${item.hiragana}」 viết bằng chữ Hán là 「${item.kanji}」${item.onyomi ? ` [${item.onyomi}]` : ""} (${item.meaning}). (${item.lessonName})`,
      mondai: m2Title,
      mondaiNumber: m2Num,
      majorSection: "vocab",
    });
    m2QIds.push(qId);
    vocabQuestionIdsAll.push(qId);
  }

  if (m2QIds.length > 0) {
    vocabMondaisOut.push({
      id: `vocab-mondai-${m2Num}`,
      mondaiNumber: m2Num,
      title: m2Title,
      instruction: m2Instruction,
      questionIds: m2QIds,
    });
  }

  // --- Mondai 3: 文脈規定 (Điền từ theo mạch văn — ưu tiên bài tập thật của sách) ---
  const m3Meta = cfg.vocabMondais[2];
  const m3Num = m3Meta?.mondaiNumber ?? 3;
  const m3Target = m3Meta?.questionCount ?? (level === "N3" ? 11 : level === "N5" ? 10 : 8);
  const m3QIds: number[] = [];

  if (pools.vocabExercises.length > 0) {
    const m3Title = `問題 ${m3Num}: 文脈規定 (Điền từ theo mạch văn)`;
    const m3Instruction = "（　　　）に 入れるのに 最もよいものを、1・2・3・4から 一つ選びなさい。";
    const shuffledVocabEx = shuffle(pools.vocabExercises);

    for (const entry of shuffledVocabEx.slice(0, m3Target)) {
      const qId = nextQId++;
      questions.push(buildExerciseQuestion(qId, entry, m3Title, m3Num, "vocab"));
      m3QIds.push(qId);
      vocabQuestionIdsAll.push(qId);
    }

    if (m3QIds.length > 0) {
      vocabMondaisOut.push({
        id: `vocab-mondai-${m3Num}`,
        mondaiNumber: m3Num,
        title: m3Title,
        instruction: m3Instruction,
        questionIds: m3QIds,
      });
    }
  } else if (pools.kanjiList.length >= 4) {
    // Kanji-focused books (e.g. Luyện chữ Hán Minna N5/N4): test Kanji meaning & Han-Viet / readings
    const m3Title = `問題 ${m3Num}: 漢字の意味・漢越 (Nghĩa & Âm Hán tự)`;
    const m3Instruction = "【　】の 漢字の 意味・漢越音として 最もよいものを、1・2・3・4から 一つ選びなさい。";
    const kanjiTarget = Math.min(10, pools.kanjiList.length);

    for (const { item, lessonName } of shuffle(pools.kanjiList).slice(0, kanjiTarget)) {
      const correctLabel = `${item.hanViet} — ${item.meaning}`;
      const distractors = pickDistractors(
        pools.kanjiList,
        correctLabel,
        (k) => `${k.item.hanViet} — ${k.item.meaning}`,
        3
      );
      if (distractors.length < 3) continue;

      const { options, correctIndex } = buildShuffledOptions(correctLabel, distractors);
      const readingHint = [
        item.onyomi?.length ? `On: ${item.onyomi.slice(0, 2).join("・")}` : "",
        item.kunyomi?.length ? `Kun: ${item.kunyomi.slice(0, 2).join("・")}` : "",
      ]
        .filter(Boolean)
        .join(" / ");

      const qId = nextQId++;
      questions.push({
        id: qId,
        question: `漢字【${item.kanji}】${readingHint ? `（${readingHint}）` : ""}の意味・漢越音は どれですか。`,
        type: "single",
        options,
        answers: [correctIndex],
        explanation: `Chữ Hán 「${item.kanji}」 (${item.hanViet}): ${item.meaning}${item.radical ? ` · Bộ: ${item.radical}` : ""}. (${lessonName})`,
        mondai: m3Title,
        mondaiNumber: m3Num,
        majorSection: "vocab",
      });
      m3QIds.push(qId);
      vocabQuestionIdsAll.push(qId);
    }

    if (m3QIds.length > 0) {
      vocabMondaisOut.push({
        id: `vocab-mondai-${m3Num}`,
        mondaiNumber: m3Num,
        title: m3Title,
        instruction: m3Instruction,
        questionIds: m3QIds,
      });
    }
  } else if (pools.vocabList.length >= 4) {
    // Fallback for vocab-only books without exercises: meaning -> word
    const m3Title = `問題 ${m3Num}: 語彙選択 (Chọn từ vựng phù hợp nghĩa)`;
    const m3Instruction = "次の意味に 最も合う言葉を、1・2・3・4から 一つ選びなさい。";

    for (const item of shuffle(pools.vocabList)) {
      if (m3QIds.length >= m3Target) break;
      if (usedVocabIds.has(item.id)) continue;

      const label = item.kanji && item.hiragana && item.kanji !== item.hiragana
        ? `${item.kanji}（${item.hiragana}）`
        : item.kanji || item.hiragana;

      const distractors = pickDistractors(
        pools.vocabList,
        label,
        (v) =>
          v.kanji && v.hiragana && v.kanji !== v.hiragana
            ? `${v.kanji}（${v.hiragana}）`
            : v.kanji || v.hiragana,
        3,
        (v) => Boolean(item.wordType && v.wordType === item.wordType)
      );
      if (distractors.length < 3) continue;

      usedVocabIds.add(item.id);
      const { options, correctIndex } = buildShuffledOptions(label, distractors);
      const qId = nextQId++;
      questions.push({
        id: qId,
        question: `「${item.meaning}」を表す言葉として 最もよいものは どれですか。`,
        type: "single",
        options,
        answers: [correctIndex],
        explanation: `「${label}」 có nghĩa là: ${item.meaning}. (${item.lessonName})`,
        mondai: m3Title,
        mondaiNumber: m3Num,
        majorSection: "vocab",
      });
      m3QIds.push(qId);
      vocabQuestionIdsAll.push(qId);
    }

    if (m3QIds.length > 0) {
      vocabMondaisOut.push({
        id: `vocab-mondai-${m3Num}`,
        mondaiNumber: m3Num,
        title: m3Title,
        instruction: m3Instruction,
        questionIds: m3QIds,
      });
    }
  }

  // --- Mondai 4: 言い換え類義・意味 (Nghĩa tương đương của từ) ---
  const m4Meta = cfg.vocabMondais[3];
  const m4Num = m4Meta?.mondaiNumber ?? 4;
  const m4Target = m4Meta?.questionCount ?? 5;
  const m4Title = `問題 ${m4Num}: 語彙の意味・言い換え (Nghĩa tương đương)`;
  const m4Instruction = "【　】の 言葉と 意味が 最も近いものを、1・2・3・4から 一つ選びなさい。";
  const m4QIds: number[] = [];

  const remainingVocab = shuffle(pools.vocabList.filter((v) => !usedVocabIds.has(v.id)));
  for (const item of remainingVocab) {
    if (m4QIds.length >= m4Target) break;

    const distractors = pickDistractors(
      pools.vocabList,
      item.meaning,
      (v) => v.meaning,
      3,
      (v) => Boolean(item.wordType && v.wordType === item.wordType)
    );
    if (distractors.length < 3) continue;

    usedVocabIds.add(item.id);
    const { options, correctIndex } = buildShuffledOptions(item.meaning, distractors);
    const displayWord =
      item.kanji && item.hiragana && item.kanji !== item.hiragana
        ? `${item.kanji}（${item.hiragana}）`
        : item.kanji || item.hiragana;

    const qId = nextQId++;
    questions.push({
      id: qId,
      question: `【${displayWord}】の意味として 最もよいものは どれですか。`,
      type: "single",
      options,
      answers: [correctIndex],
      explanation: `「${displayWord}」: ${item.meaning}. (${item.lessonName})`,
      mondai: m4Title,
      mondaiNumber: m4Num,
      majorSection: "vocab",
    });
    m4QIds.push(qId);
    vocabQuestionIdsAll.push(qId);
  }

  if (m4QIds.length > 0) {
    vocabMondaisOut.push({
      id: `vocab-mondai-${m4Num}`,
      mondaiNumber: m4Num,
      title: m4Title,
      instruction: m4Instruction,
      questionIds: m4QIds,
    });
  }

  if (vocabMondaisOut.length > 0) {
    majorSections.push({
      id: "vocab",
      name: "文字・語彙 (Chữ Hán & Từ vựng)",
      japaneseName: "言語知識（文字・語彙）",
      icon: "🔤",
      mondais: vocabMondaisOut,
    });
    flatSections.push({
      name: "文字・語彙 (Chữ Hán & Từ vựng)",
      mondai:
        vocabMondaisOut.length > 1
          ? `問題 ${vocabMondaisOut[0].mondaiNumber}-${vocabMondaisOut[vocabMondaisOut.length - 1].mondaiNumber}`
          : `問題 ${vocabMondaisOut[0].mondaiNumber}`,
      questionIds: vocabQuestionIdsAll,
    });
  }

  // =========================================================================
  // 2. MAJOR SECTION: GRAMMAR (文法)
  // =========================================================================
  const grammarMondaisOut: ExamMondai[] = [];
  const grammarQuestionIdsAll: number[] = [];

  // --- Grammar Mondai 1: 文法形式の判断 (Phán đoán dạng ngữ pháp) ---
  const g1Meta = cfg.grammarMondais[0];
  const g1Num = g1Meta?.mondaiNumber ?? (level === "N5" ? 5 : level === "N2" ? 7 : 6);
  const g1Target = g1Meta?.questionCount ?? 13;
  const g1Title = `問題 ${g1Num}: 文法形式の判断 (Chọn dạng ngữ pháp)`;
  const g1Instruction = "次の文の（　　　）に 入れるのに 最もよいものを、1・2・3・4から 一つ選びなさい。";
  const g1QIds: number[] = [];

  const shuffledGrammarEx = shuffle(pools.grammarExercises);
  for (const entry of shuffledGrammarEx.slice(0, g1Target)) {
    const qId = nextQId++;
    questions.push(buildExerciseQuestion(qId, entry, g1Title, g1Num, "grammar"));
    g1QIds.push(qId);
    grammarQuestionIdsAll.push(qId);
  }

  // Top up with grammar structure recognition if exercises < target
  if (g1QIds.length < g1Target && pools.grammarList.length >= 4) {
    for (const { point, lessonName } of shuffle(pools.grammarList)) {
      if (g1QIds.length >= g1Target) break;
      const structure = cleanText(point.structure);
      const meaning = cleanText(point.meaning);
      if (!structure || !meaning) continue;

      const distractors = pickDistractors(
        pools.grammarList,
        structure,
        (g) => g.point.structure,
        3
      );
      if (distractors.length < 3) continue;

      const { options, correctIndex } = buildShuffledOptions(structure, distractors);
      const qId = nextQId++;
      questions.push({
        id: qId,
        question: `次の意味を表す文型として 最もよいものを 選びなさい：「${meaning}」`,
        type: "single",
        options,
        answers: [correctIndex],
        explanation: `Mẫu ngữ pháp 「${structure}」: ${meaning}.${point.explanation ? ` ${point.explanation}` : ""} (${lessonName})`,
        mondai: g1Title,
        mondaiNumber: g1Num,
        majorSection: "grammar",
      });
      g1QIds.push(qId);
      grammarQuestionIdsAll.push(qId);
    }
  }

  if (g1QIds.length > 0) {
    grammarMondaisOut.push({
      id: `grammar-mondai-${g1Num}`,
      mondaiNumber: g1Num,
      title: g1Title,
      instruction: g1Instruction,
      questionIds: g1QIds,
    });
  }

  // --- Grammar Mondai 2: 文の組み立て（★星問題 — Sắp xếp câu tìm vị trí ★） ---
  const g2Meta = cfg.grammarMondais[1];
  const g2Num = g2Meta?.mondaiNumber ?? g1Num + 1;
  const g2Target = g2Meta?.questionCount ?? 5;
  const g2Title = `問題 ${g2Num}: 文の組み立て（★星問題）`;
  const g2Instruction = "次の文の ★ に 入る 最もよいものを、1・2・3・4から 一つ選びなさい。";
  const g2QIds: number[] = [];

  const starCandidates: Array<{
    sentence: string;
    meaning: string;
    structure: string;
    lessonName: string;
  }> = [];

  for (const { point, lessonName } of pools.grammarList) {
    for (const ex of point.examples || []) {
      const s = cleanText(ex.sentence);
      if (s.length >= 12 && s.length <= 44) {
        starCandidates.push({
          sentence: s,
          meaning: cleanText(ex.meaning),
          structure: cleanText(point.structure),
          lessonName,
        });
      }
    }
  }

  const usedStarStructures = new Set<string>();
  for (const cand of shuffle(starCandidates)) {
    if (g2QIds.length >= g2Target) break;
    if (usedStarStructures.has(cand.structure) && starCandidates.length > g2Target * 2) continue;

    const split = splitJapaneseSentenceIntoFourChunks(cand.sentence);
    if (!split) continue;

    usedStarStructures.add(cand.structure);
    const starPos = Math.floor(Math.random() * 4); // 0..3
    const slots = [0, 1, 2, 3].map((idx) => (idx === starPos ? "★" : "＿＿")).join("　");
    const correctChunk = split.chunks[starPos];
    const otherChunks = split.chunks.filter((_, idx) => idx !== starPos);
    const { options, correctIndex } = buildShuffledOptions(correctChunk, otherChunks);

    const qId = nextQId++;
    questions.push({
      id: qId,
      question: `${split.prefix}${split.prefix ? " " : ""}${slots}${split.suffix}`,
      type: "single",
      options,
      answers: [correctIndex],
      explanation: `Câu hoàn chỉnh: 「${cand.sentence}」${cand.meaning ? ` — ${cand.meaning}` : ""} (Mẫu: ${cand.structure} · ${cand.lessonName})`,
      mondai: g2Title,
      mondaiNumber: g2Num,
      majorSection: "grammar",
    });
    g2QIds.push(qId);
    grammarQuestionIdsAll.push(qId);
  }

  if (g2QIds.length > 0) {
    grammarMondaisOut.push({
      id: `grammar-mondai-${g2Num}`,
      mondaiNumber: g2Num,
      title: g2Title,
      instruction: g2Instruction,
      questionIds: g2QIds,
    });
  }

  // --- Grammar Mondai 3 (for grammar-focused books like Soumatome): extra meaning/usage check ---
  if (vocabMondaisOut.length === 0 && pools.grammarList.length >= 8) {
    const g3Meta = cfg.grammarMondais[2];
    const g3Num = g3Meta?.mondaiNumber ?? g2Num + 1;
    const g3Target = g3Meta?.questionCount ?? 5;
    const g3Title = `問題 ${g3Num}: 文法の意味・応用 (Ý nghĩa & Ứng dụng ngữ pháp)`;
    const g3Instruction = "【　】の 文型の 意味として 最もよいものを、1・2・3・4から 一つ選びなさい。";
    const g3QIds: number[] = [];

    for (const { point, lessonName } of shuffle(pools.grammarList)) {
      if (g3QIds.length >= g3Target) break;
      const structure = cleanText(point.structure);
      const meaning = cleanText(point.meaning);
      if (!structure || !meaning) continue;

      const distractors = pickDistractors(
        pools.grammarList,
        meaning,
        (g) => g.point.meaning,
        3
      );
      if (distractors.length < 3) continue;

      const { options, correctIndex } = buildShuffledOptions(meaning, distractors);
      const sample = point.examples?.[0]?.sentence ? `（例：${cleanText(point.examples[0].sentence)}）` : "";
      const qId = nextQId++;
      questions.push({
        id: qId,
        question: `文型【${structure}】の意味は どれですか。${sample}`,
        type: "single",
        options,
        answers: [correctIndex],
        explanation: `「${structure}」: ${meaning}.${point.explanation ? ` ${point.explanation}` : ""} (${lessonName})`,
        mondai: g3Title,
        mondaiNumber: g3Num,
        majorSection: "grammar",
      });
      g3QIds.push(qId);
      grammarQuestionIdsAll.push(qId);
    }

    if (g3QIds.length > 0) {
      grammarMondaisOut.push({
        id: `grammar-mondai-${g3Num}`,
        mondaiNumber: g3Num,
        title: g3Title,
        instruction: g3Instruction,
        questionIds: g3QIds,
      });
    }
  }

  if (grammarMondaisOut.length > 0) {
    majorSections.push({
      id: "grammar",
      name: "文法 (Ngữ pháp & Dựng câu)",
      japaneseName: "言語知識（文法）",
      icon: "📖",
      mondais: grammarMondaisOut,
    });
    flatSections.push({
      name: "文法 (Ngữ pháp & Dựng câu)",
      mondai:
        grammarMondaisOut.length > 1
          ? `問題 ${grammarMondaisOut[0].mondaiNumber}-${grammarMondaisOut[grammarMondaisOut.length - 1].mondaiNumber}`
          : `問題 ${grammarMondaisOut[0].mondaiNumber}`,
      questionIds: grammarQuestionIdsAll,
    });
  }

  // =========================================================================
  // 3. MAJOR SECTION: READING (読解 — if book has reading exercises)
  // =========================================================================
  if (pools.readingExercises.length > 0) {
    const rMeta = cfg.readingMondais[0];
    const rNum = rMeta?.mondaiNumber ?? 8;
    const rTitle = `問題 ${rNum}: 読解 (Đọc hiểu)`;
    const rInstruction = "次の文章を読んで、質問に 答えなさい。";
    const rQIds: number[] = [];

    for (const entry of shuffle(pools.readingExercises).slice(0, 6)) {
      const qId = nextQId++;
      questions.push(buildExerciseQuestion(qId, entry, rTitle, rNum, "reading"));
      rQIds.push(qId);
    }

    if (rQIds.length > 0) {
      majorSections.push({
        id: "reading",
        name: "読解 (Đọc hiểu)",
        japaneseName: "読解",
        icon: "📄",
        mondais: [
          {
            id: `reading-mondai-${rNum}`,
            mondaiNumber: rNum,
            title: rTitle,
            instruction: rInstruction,
            questionIds: rQIds,
          },
        ],
      });
      flatSections.push({
        name: "読解 (Đọc hiểu)",
        mondai: `問題 ${rNum}`,
        questionIds: rQIds,
      });
    }
  }

  const totalQuestions = questions.length;
  const levelTimeMap = JLPT_SECTION_TIME_MINUTES[level];
  const timeMinutes =
    levelTimeMap && majorSections.length > 0
      ? majorSections.reduce((sum, s) => sum + (levelTimeMap[s.id] ?? 20), 0)
      : Math.max(15, Math.min(75, Math.ceil((totalQuestions * 1.15) / 5) * 5));
  const examSuffix = options?.examNumber && options.examNumber > 1 ? ` (Đề #${options.examNumber})` : "";
  const nowDate = new Date().toLocaleDateString("vi-VN");

  return {
    meta: {
      title: `Kiểm tra cuối khóa: ${book.name}${examSuffix}`,
      subject: "JLPT",
      level,
      exam: `Đề cuối khóa ${book.name} (Chuẩn cấu trúc JLPT ${level})`,
      version: "1.0",
      year: `Cuối khóa · ${nowDate}`,
      category: "mock",
      sourceType: "curriculum_final",
      sourceBookId: book.id,
      sourceBookName: book.name,
      description: `Đề kiểm tra tổng hợp cuối khóa được tạo tự động từ toàn bộ dữ liệu giáo trình ${book.name} theo đúng cấu trúc JLPT ${level}.`,
      totalQuestions,
      timeLimit: timeMinutes * 60,
      passMark: level === "N5" ? 80 : level === "N4" ? 90 : level === "N3" ? 95 : 90,
      sections: flatSections,
      majorSections,
    },
    questions,
  };
}

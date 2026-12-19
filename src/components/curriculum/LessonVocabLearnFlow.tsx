"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { Vocabulary, VocabProgress, getSpeechLangCode } from "@/types";
import { VolumeIcon } from "@/components/NavIcons";

interface Props {
  vocabulary: Vocabulary[];
  extendedVocabulary?: Vocabulary[];
  getVocabProgress: (id: string) => VocabProgress;
  updateProgress: (id: string, patch: Partial<VocabProgress>) => void;
  langCode?: string;
  onExit: () => void;
}

type FacetKey = "kanji" | "hiragana" | "katakana" | "meaning" | "word" | "phonetic";

interface WordFacet {
  key: FacetKey;
  label: string;
  value: string;
}

type QuizSlotKind = "target" | "other_new" | "old_review";

interface Phase1Question {
  id: string;
  vocab: Vocabulary;
  slotKind: QuizSlotKind;
  isTargetWord: boolean;
  questionFacet: WordFacet;
  answerFacet: WordFacet;
  options: string[];
}

interface TileItem {
  id: string;
  char: string;
}

interface Phase2Step {
  id: string;
  vocab: Vocabulary;
  round: 1 | 2;
  scriptLabel: string;
  promptMeaning: string;
  targetAnswer: string;
  targetChars: string[];
}

type Stage = "select" | "quiz" | "tiles" | "summary";

interface QuizSlot {
  kind: QuizSlotKind;
  wordId: string;
}

const MAX_WORDS_PER_SESSION = 3;
const QUIZ_TARGET_WORD_SLOTS = 30;
const QUIZ_OTHER_NEW_SLOTS = 8;
const QUIZ_OLD_REVIEW_SLOTS = 10;
const QUIZ_MAX_MISTAKES = 3;
const AUTO_ADVANCE_CORRECT_MS = 2000;
const AUTO_ADVANCE_WRONG_MS = 3000;

const KANJI_RE = /[\u4E00-\u9FFF\u3400-\u4DBF]/;
const HIRAGANA_RE = /[\u3040-\u309F]/;
const KATAKANA_RE = /[\u30A0-\u30FF]/;

const FALLBACK_HIRAGANA = Array.from(
  "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんっゃゅょ"
);
const FALLBACK_KATAKANA = Array.from(
  "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンーッャュョ"
);
const FALLBACK_KANJI = Array.from(
  "日一国人年大十二本中長出三時行見月分後前生五間上東四今金九入学高円子外八六下来気小七山話女北午百書先名川千水半男西電校語土木聞食車何南万毎白天母火右読友左休父雨"
);
const FALLBACK_LATIN = Array.from("abcdefghijklmnopqrstuvwxyz");

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Clean trailing parenthetical hints or whitespace so character tiles stay crisp */
function cleanSpellTarget(raw: string): string {
  return (raw || "")
    .replace(/（[^）]*）/g, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/[〜～・\s\u3000]/g, "")
    .trim();
}

function hasKanji(text?: string): boolean {
  return Boolean(text && KANJI_RE.test(text));
}

function hasKatakana(text?: string): boolean {
  return Boolean(text && KATAKANA_RE.test(text));
}

function hasHiragana(text?: string): boolean {
  return Boolean(text && HIRAGANA_RE.test(text));
}

function extractWordFacets(v: Vocabulary, isJa: boolean): WordFacet[] {
  const facets: WordFacet[] = [];
  const meaning = (v.meaning || "").trim();
  const kanjiRaw = (v.kanji || "").trim();
  const hiraRaw = (v.hiragana || "").trim();
  const phonetic = (v.phonetic || "").trim();

  if (isJa) {
    if (kanjiRaw && hasKanji(kanjiRaw)) {
      facets.push({ key: "kanji", label: "Kanji", value: kanjiRaw });
    }
    if (hiraRaw && hasHiragana(hiraRaw)) {
      facets.push({ key: "hiragana", label: "Hiragana", value: hiraRaw });
    }
    const kataSource =
      kanjiRaw && hasKatakana(kanjiRaw) && !hasKanji(kanjiRaw)
        ? kanjiRaw
        : hiraRaw && hasKatakana(hiraRaw) && !hasHiragana(hiraRaw)
        ? hiraRaw
        : "";
    if (kataSource) {
      facets.push({ key: "katakana", label: "Katakana", value: kataSource });
    }
    // Fallback if Japanese word didn't match any script regex
    if (facets.length === 0) {
      const primary = kanjiRaw || hiraRaw;
      if (primary) {
        facets.push({ key: "hiragana", label: "Hiragana", value: primary });
      }
    }
    if (meaning) {
      facets.push({ key: "meaning", label: "Nghĩa", value: meaning });
    }
  } else {
    const primary = kanjiRaw || hiraRaw;
    if (primary) facets.push({ key: "word", label: "Từ vựng", value: primary });
    if (phonetic && phonetic !== primary) {
      facets.push({ key: "phonetic", label: "Phiên âm", value: phonetic });
    }
    if (meaning) facets.push({ key: "meaning", label: "Nghĩa", value: meaning });
  }

  return facets;
}

function getFacetValueForWord(v: Vocabulary, key: FacetKey, isJa: boolean): string | null {
  const facets = extractWordFacets(v, isJa);
  const exact = facets.find((f) => f.key === key);
  if (exact) return exact.value;
  if (key === "hiragana" || key === "katakana") {
    return (v.hiragana || v.kanji || "").trim() || null;
  }
  if (key === "kanji") {
    return (v.kanji || v.hiragana || "").trim() || null;
  }
  if (key === "meaning") {
    return (v.meaning || "").trim() || null;
  }
  return (v.kanji || v.hiragana || v.meaning || "").trim() || null;
}

function deduplicateVocabList(list: Vocabulary[]): Vocabulary[] {
  const seenIds = new Set<string>();
  const seenTexts = new Set<string>();
  const result: Vocabulary[] = [];

  for (const v of list) {
    if (!v || !v.id) continue;
    if (seenIds.has(v.id)) continue;
    const textKey = `${(v.kanji || "").trim()}_${(v.hiragana || "").trim()}_${(v.meaning || "").trim()}`.toLowerCase();
    if (textKey !== "__" && seenTexts.has(textKey)) continue;
    seenIds.add(v.id);
    if (textKey !== "__") seenTexts.add(textKey);
    result.push(v);
  }

  return result;
}

function shuffleSlotsAvoidConsecutive(slots: QuizSlot[]): QuizSlot[] {
  const shuffled = shuffleArray(slots);
  // Light pass to reduce adjacent identical wordIds where possible
  for (let i = 1; i < shuffled.length; i++) {
    if (shuffled[i].wordId === shuffled[i - 1].wordId) {
      const swapIdx = shuffled.findIndex(
        (candidate, idx) =>
          idx > i &&
          candidate.wordId !== shuffled[i - 1].wordId &&
          (idx + 1 >= shuffled.length || candidate.wordId !== shuffled[idx + 1].wordId)
      );
      if (swapIdx !== -1) {
        [shuffled[i], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[i]];
      }
    }
  }
  return shuffled;
}

function pickBalancedPoolWords(
  primary: Vocabulary[],
  secondary: Vocabulary[],
  count: number
): Vocabulary[] {
  if (count <= 0) return [];
  const shuffledPrimary = shuffleArray(primary);
  const shuffledSecondary = shuffleArray(secondary);

  if (shuffledPrimary.length >= count) {
    return shuffledPrimary.slice(0, count);
  }

  const picked: Vocabulary[] = [...shuffledPrimary];
  if (shuffledSecondary.length > 0) {
    const needed = count - picked.length;
    for (let i = 0; i < needed; i++) {
      picked.push(shuffledSecondary[i % shuffledSecondary.length]);
    }
    return picked;
  }

  if (shuffledPrimary.length > 0) {
    while (picked.length < count) {
      picked.push(shuffledPrimary[picked.length % shuffledPrimary.length]);
    }
    return picked;
  }

  return [];
}

function buildPhase1Pools(
  currentVocab: Vocabulary[],
  extendedVocab: Vocabulary[],
  targetWords: Vocabulary[],
  getVocabProgress: (id: string) => VocabProgress,
  isJa: boolean
): {
  eligibleTargets: Vocabulary[];
  currentOtherNew: Vocabulary[];
  broaderOtherNew: Vocabulary[];
  currentLearned: Vocabulary[];
  broaderLearned: Vocabulary[];
  allLookupVocab: Vocabulary[];
} {
  const eligibleCurrent = deduplicateVocabList(currentVocab).filter(
    (v) => extractWordFacets(v, isJa).length >= 2
  );
  const currentIdSet = new Set(eligibleCurrent.map((v) => v.id));
  const currentTextSet = new Set(
    eligibleCurrent.map((v) =>
      `${(v.kanji || "").trim()}_${(v.hiragana || "").trim()}_${(v.meaning || "").trim()}`.toLowerCase()
    )
  );

  const eligibleExtended = deduplicateVocabList(extendedVocab).filter((v) => {
    if (extractWordFacets(v, isJa).length < 2) return false;
    if (currentIdSet.has(v.id)) return false;
    const tk = `${(v.kanji || "").trim()}_${(v.hiragana || "").trim()}_${(v.meaning || "").trim()}`.toLowerCase();
    if (tk !== "__" && currentTextSet.has(tk)) return false;
    return true;
  });

  const targetIdSet = new Set(targetWords.map((w) => w.id));
  const eligibleTargets = eligibleCurrent.filter((v) => targetIdSet.has(v.id));

  // 8 slots: Unlearned new words OUTSIDE the current target words being learned
  const currentOtherNew = eligibleCurrent.filter(
    (v) => !getVocabProgress(v.id).learned && !targetIdSet.has(v.id)
  );
  const broaderOtherNew = eligibleExtended.filter(
    (v) => !getVocabProgress(v.id).learned && !targetIdSet.has(v.id)
  );

  // 10 slots: Review OLD (already learned) words — prioritize current lesson/notebook, supplement from broader book/notebooks
  const currentLearned = eligibleCurrent.filter(
    (v) => getVocabProgress(v.id).learned && !targetIdSet.has(v.id)
  );
  const broaderLearned = eligibleExtended.filter(
    (v) => getVocabProgress(v.id).learned && !targetIdSet.has(v.id)
  );

  return {
    eligibleTargets,
    currentOtherNew,
    broaderOtherNew,
    currentLearned,
    broaderLearned,
    allLookupVocab: [...eligibleCurrent, ...eligibleExtended],
  };
}

function buildPhase1SlotQueue(
  eligibleTargets: Vocabulary[],
  currentOtherNew: Vocabulary[],
  broaderOtherNew: Vocabulary[],
  currentLearned: Vocabulary[],
  broaderLearned: Vocabulary[]
): QuizSlot[] {
  const slots: QuizSlot[] = [];

  // 1. 30 turns: Target new words currently being learned
  if (eligibleTargets.length > 0) {
    const shuffledTargets = shuffleArray(eligibleTargets);
    for (let i = 0; i < QUIZ_TARGET_WORD_SLOTS; i++) {
      slots.push({
        kind: "target",
        wordId: shuffledTargets[i % shuffledTargets.length].id,
      });
    }
  }

  // 2. 8 turns: Unlearned new words NOT in the target words currently being learned
  const pickedOtherNew = pickBalancedPoolWords(
    currentOtherNew,
    broaderOtherNew,
    QUIZ_OTHER_NEW_SLOTS
  );
  for (const w of pickedOtherNew) {
    slots.push({ kind: "other_new", wordId: w.id });
  }

  // 3. 10 turns: Review old (already learned) words
  const pickedOldReview = pickBalancedPoolWords(
    currentLearned,
    broaderLearned,
    QUIZ_OLD_REVIEW_SLOTS
  );
  for (const w of pickedOldReview) {
    slots.push({ kind: "old_review", wordId: w.id });
  }

  return shuffleSlotsAvoidConsecutive(slots);
}

function buildPhase1QuestionForSlot(
  currentVocab: Vocabulary[],
  allLookupVocab: Vocabulary[],
  slot: QuizSlot,
  isJa: boolean,
  prevSignature: string | null,
  questionNumber: number
): Phase1Question | null {
  if (allLookupVocab.length === 0) return null;

  const exactWord = allLookupVocab.find((v) => v.id === slot.wordId) || allLookupVocab[0];
  if (!exactWord) return null;

  const facets = extractWordFacets(exactWord, isJa);
  if (facets.length < 2) return null;

  let qFacet: WordFacet | null = null;
  let aFacet: WordFacet | null = null;

  for (let attempt = 0; attempt < 12; attempt++) {
    const qIdx = Math.floor(Math.random() * facets.length);
    const qf = facets[qIdx];
    const remaining = facets.filter((f) => f.key !== qf.key && f.value !== qf.value);
    if (remaining.length === 0) continue;

    const af = remaining[Math.floor(Math.random() * remaining.length)];
    const sig = `${exactWord.id}:${qf.key}:${af.key}`;
    qFacet = qf;
    aFacet = af;
    if (sig !== prevSignature) break;
  }

  if (!qFacet || !aFacet) return null;

  const correctAnswer = aFacet.value;
  const distractorPool = new Set<string>();
  const distractorSources = [
    ...shuffleArray(currentVocab),
    ...shuffleArray(allLookupVocab),
  ];

  // 1st pass: exact same facet from other words
  for (const other of distractorSources) {
    if (other.id === exactWord.id) continue;
    const otherFacets = extractWordFacets(other, isJa);
    const matched = otherFacets.find((f) => f.key === aFacet!.key);
    if (matched && matched.value && matched.value !== correctAnswer) {
      distractorPool.add(matched.value);
      if (distractorPool.size >= 3) break;
    }
  }

  // 2nd pass: compatible fallback facet from other words
  if (distractorPool.size < 3) {
    for (const other of distractorSources) {
      if (other.id === exactWord.id) continue;
      const val = getFacetValueForWord(other, aFacet.key, isJa);
      if (val && val !== correctAnswer && val !== qFacet.value) {
        distractorPool.add(val);
        if (distractorPool.size >= 3) break;
      }
    }
  }

  // 3rd pass: static fallbacks if pool has < 4 words
  const fallbackPool =
    aFacet.key === "meaning"
      ? ["Học sinh", "Giáo viên", "Trường học", "Thời gian", "Công ty"]
      : aFacet.key === "kanji"
      ? ["学生", "先生", "学校", "会社", "時間"]
      : aFacet.key === "katakana"
      ? ["コーヒー", "テレビ", "パソコン", "カメラ", "ホテル"]
      : ["がくせい", "せんせい", "がっこう", "かいしゃ", "じかん"];

  for (const fb of fallbackPool) {
    if (distractorPool.size >= 3) break;
    if (fb !== correctAnswer && fb !== qFacet.value) {
      distractorPool.add(fb);
    }
  }

  const options = shuffleArray([correctAnswer, ...Array.from(distractorPool).slice(0, 3)]);

  return {
    id: `p1-${questionNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    vocab: exactWord,
    slotKind: slot.kind,
    isTargetWord: slot.kind === "target",
    questionFacet: qFacet,
    answerFacet: aFacet,
    options,
  };
}

function buildPhase2Steps(targetWords: Vocabulary[], isJa: boolean): Phase2Step[] {
  const steps: Phase2Step[] = [];

  for (const w of targetWords) {
    const meaning = (w.meaning || w.kanji || w.hiragana || "").trim();
    const hiraClean = cleanSpellTarget(w.hiragana || "");
    const kanjiClean = cleanSpellTarget(w.kanji || "");

    if (isJa) {
      // Round 1: Meaning -> Hiragana (or Katakana if no Hiragana)
      const round1Target = hiraClean || kanjiClean;
      const round1IsKata = hasKatakana(round1Target) && !hasHiragana(round1Target);
      steps.push({
        id: `${w.id}-r1`,
        vocab: w,
        round: 1,
        scriptLabel: round1IsKata ? "Katakana" : "Hiragana",
        promptMeaning: meaning,
        targetAnswer: round1Target,
        targetChars: Array.from(round1Target),
      });

      // Round 2: Meaning -> Kanji (or 2nd Kana check if word has no Kanji)
      const wordHasKanji = Boolean(kanjiClean && hasKanji(kanjiClean));
      const round2Target = wordHasKanji ? kanjiClean : round1Target;
      steps.push({
        id: `${w.id}-r2`,
        vocab: w,
        round: 2,
        scriptLabel: wordHasKanji
          ? "Kanji"
          : round1IsKata
          ? "Katakana (Lần 2)"
          : "Hiragana (Lần 2)",
        promptMeaning: meaning,
        targetAnswer: round2Target,
        targetChars: Array.from(round2Target),
      });
    } else {
      const target = cleanSpellTarget(w.kanji || w.hiragana || "");
      steps.push({
        id: `${w.id}-r1`,
        vocab: w,
        round: 1,
        scriptLabel: "Ghép từ (Lần 1)",
        promptMeaning: meaning,
        targetAnswer: target,
        targetChars: Array.from(target),
      });
      steps.push({
        id: `${w.id}-r2`,
        vocab: w,
        round: 2,
        scriptLabel: "Ghép từ (Lần 2)",
        promptMeaning: meaning,
        targetAnswer: target,
        targetChars: Array.from(target),
      });
    }
  }

  return steps;
}

function buildTileBank(step: Phase2Step, allVocab: Vocabulary[], isJa: boolean): TileItem[] {
  const targetChars = step.targetChars;
  const targetSet = new Set(targetChars);
  const distractorCount = Math.min(6, Math.max(4, Math.ceil(targetChars.length * 0.9)));

  const candidateChars: string[] = [];
  const targetHasKanji = hasKanji(step.targetAnswer);
  const targetIsKata = hasKatakana(step.targetAnswer) && !hasHiragana(step.targetAnswer) && !targetHasKanji;

  for (const w of shuffleArray(allVocab)) {
    if (w.id === step.vocab.id) continue;
    const source = targetHasKanji
      ? cleanSpellTarget(w.kanji || "")
      : cleanSpellTarget(w.hiragana || w.kanji || "");
    for (const ch of Array.from(source)) {
      if (targetSet.has(ch)) continue;
      if (isJa) {
        if (targetHasKanji && !KANJI_RE.test(ch) && !HIRAGANA_RE.test(ch)) continue;
        if (targetIsKata && !KATAKANA_RE.test(ch)) continue;
        if (!targetHasKanji && !targetIsKata && !HIRAGANA_RE.test(ch)) continue;
      }
      if (!candidateChars.includes(ch)) {
        candidateChars.push(ch);
      }
    }
  }

  const fallbackChars = isJa
    ? targetHasKanji
      ? FALLBACK_KANJI
      : targetIsKata
      ? FALLBACK_KATAKANA
      : FALLBACK_HIRAGANA
    : FALLBACK_LATIN;

  for (const ch of shuffleArray(fallbackChars)) {
    if (candidateChars.length >= distractorCount + 4) break;
    if (!targetSet.has(ch) && !candidateChars.includes(ch)) {
      candidateChars.push(ch);
    }
  }

  const distractors = shuffleArray(candidateChars).slice(0, distractorCount);
  const combined = shuffleArray([...targetChars, ...distractors]);

  return combined.map((char, idx) => ({
    id: `${step.id}-t-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    char,
  }));
}

function createEmptySlots(length: number): (string | null)[] {
  return Array.from({ length }, () => null);
}

function findNextEmptySlot(slots: (string | null)[], startAfterIdx: number): number | null {
  for (let i = startAfterIdx + 1; i < slots.length; i++) {
    if (slots[i] === null) return i;
  }
  for (let i = 0; i <= startAfterIdx && i < slots.length; i++) {
    if (slots[i] === null) return i;
  }
  return null;
}

export default function LessonVocabLearnFlow({
  vocabulary,
  extendedVocabulary = [],
  getVocabProgress,
  updateProgress,
  langCode = "ja",
  onExit,
}: Props) {
  const isJa = (langCode || "").toLowerCase() === "ja";

  const pickRandomUnlearnedWords = useCallback((): Vocabulary[] => {
    const unlearned = vocabulary.filter((v) => !getVocabProgress(v.id).learned);
    if (unlearned.length === 0) return [];
    return shuffleArray(unlearned).slice(0, Math.min(MAX_WORDS_PER_SESSION, unlearned.length));
  }, [vocabulary, getVocabProgress]);

  const [stage, setStage] = useState<Stage>("select");
  const [sessionWords, setSessionWords] = useState<Vocabulary[]>([]);

  // Phase 1 (Quiz: 30 target new words + 8 other unlearned words + 10 old learned words review)
  const [quizSlotQueue, setQuizSlotQueue] = useState<QuizSlot[]>([]);
  const [quizLookupVocab, setQuizLookupVocab] = useState<Vocabulary[]>([]);
  const [quizTotalTarget, setQuizTotalTarget] = useState<number>(
    QUIZ_TARGET_WORD_SLOTS + QUIZ_OTHER_NEW_SLOTS + QUIZ_OLD_REVIEW_SLOTS
  );
  const [quizCorrect, setQuizCorrect] = useState(0);
  const [quizAttempts, setQuizAttempts] = useState(0);
  const [quizWrong, setQuizWrong] = useState(0);
  const [quizFailed, setQuizFailed] = useState(false);
  const [currentQuiz, setCurrentQuiz] = useState<Phase1Question | null>(null);
  const [selectedQuizOption, setSelectedQuizOption] = useState<string | null>(null);

  // Phase 2 (Tile selection, 2 rounds per word, 8 turns total for 3 words) states
  const [phase2Steps, setPhase2Steps] = useState<Phase2Step[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [turnsUsed, setTurnsUsed] = useState(0);
  const [tileBank, setTileBank] = useState<TileItem[]>([]);
  const [chosenTileIds, setChosenTileIds] = useState<(string | null)[]>([]);
  const [activeSlotIdx, setActiveSlotIdx] = useState<number | null>(0);
  const [tileFeedback, setTileFeedback] = useState<"idle" | "correct" | "wrong" | "skipped">("idle");
  const [autoAdvanceTick, setAutoAdvanceTick] = useState(0);
  const [wordRoundStatus, setWordRoundStatus] = useState<
    Record<string, { round1: boolean; round2: boolean }>
  >({});

  const autoAdvanceTimerRef = useRef<number | null>(null);

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearAutoAdvance();
  }, [clearAutoAdvance]);

  const selectedWords = sessionWords;

  const maxTurns =
    selectedWords.length === 3 ? 8 : Math.max(selectedWords.length * 2 + 2, 4);

  const speakText = useCallback(
    (text: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || !text) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = getSpeechLangCode(langCode);
      utterance.rate = 0.85;
      window.speechSynthesis.speak(utterance);
    },
    [langCode]
  );

  // Reset when switching lesson
  useEffect(() => {
    clearAutoAdvance();
    setSessionWords([]);
    setStage("select");
  }, [vocabulary, clearAutoAdvance]);

  // ==================== START SESSION (PHASE 1) ====================
  const startSessionWithWords = useCallback(
    (words: Vocabulary[]) => {
      if (words.length === 0) return;
      clearAutoAdvance();
      const initialStatus: Record<string, { round1: boolean; round2: boolean }> = {};
      words.forEach((w) => {
        initialStatus[w.id] = { round1: false, round2: false };
      });
      const {
        eligibleTargets,
        currentOtherNew,
        broaderOtherNew,
        currentLearned,
        broaderLearned,
        allLookupVocab,
      } = buildPhase1Pools(
        vocabulary,
        extendedVocabulary,
        words,
        getVocabProgress,
        isJa
      );
      const initialQueue = buildPhase1SlotQueue(
        eligibleTargets,
        currentOtherNew,
        broaderOtherNew,
        currentLearned,
        broaderLearned
      );
      const firstQ = initialQueue[0]
        ? buildPhase1QuestionForSlot(vocabulary, allLookupVocab, initialQueue[0], isJa, null, 1)
        : null;
      setSessionWords(words);
      setWordRoundStatus(initialStatus);
      setQuizLookupVocab(allLookupVocab);
      setQuizSlotQueue(initialQueue);
      setQuizTotalTarget(initialQueue.length);
      setQuizCorrect(0);
      setQuizAttempts(0);
      setQuizWrong(0);
      setQuizFailed(false);
      setSelectedQuizOption(null);
      setCurrentQuiz(firstQ);
      setStage("quiz");
    },
    [vocabulary, extendedVocabulary, getVocabProgress, isJa, clearAutoAdvance]
  );

  const handleStartRandomUnlearned = useCallback(() => {
    const picked = pickRandomUnlearnedWords();
    if (picked.length === 0) return;
    startSessionWithWords(picked);
  }, [pickRandomUnlearnedWords, startSessionWithWords]);

  const handleStartPhase2 = useCallback(
    (words: Vocabulary[]) => {
      clearAutoAdvance();
      const steps = buildPhase2Steps(words, isJa);
      const initialStatus: Record<string, { round1: boolean; round2: boolean }> = {};
      words.forEach((w) => {
        initialStatus[w.id] = { round1: false, round2: false };
      });
      setPhase2Steps(steps);
      setStepIndex(0);
      setTurnsUsed(0);
      setWordRoundStatus(initialStatus);
      setChosenTileIds(steps[0] ? createEmptySlots(steps[0].targetChars.length) : []);
      setActiveSlotIdx(steps[0] && steps[0].targetChars.length > 0 ? 0 : null);
      setTileFeedback("idle");
      if (steps[0]) {
        setTileBank(buildTileBank(steps[0], vocabulary, isJa));
      }
      setStage("tiles");
    },
    [vocabulary, isJa, clearAutoAdvance]
  );

  const finishSessionAndPersist = useCallback(
    (finalStatus: Record<string, { round1: boolean; round2: boolean }>) => {
      clearAutoAdvance();
      const now = new Date().toISOString();
      selectedWords.forEach((w) => {
        const st = finalStatus[w.id];
        if (st && st.round1 && st.round2) {
          if (!getVocabProgress(w.id).learned) {
            updateProgress(w.id, { learned: true, learnedAt: now });
          }
        }
      });
      setStage("summary");
    },
    [selectedWords, getVocabProgress, updateProgress, clearAutoAdvance]
  );

  // ==================== PHASE 1 HANDLERS (AUTO-ADVANCE) ====================
  const handleChooseQuizOption = (option: string) => {
    if (!currentQuiz || selectedQuizOption !== null) return;

    const isRight = option === currentQuiz.answerFacet.value;
    const nextCorrect = isRight ? quizCorrect + 1 : quizCorrect;
    const nextAttempts = quizAttempts + 1;
    const nextWrong = isRight ? quizWrong : quizWrong + 1;
    const hasFailedQuiz = !isRight && nextWrong >= QUIZ_MAX_MISTAKES;
    const currentSig = `${currentQuiz.vocab.id}:${currentQuiz.questionFacet.key}:${currentQuiz.answerFacet.key}`;

    let nextQueue: QuizSlot[];
    if (isRight) {
      nextQueue = quizSlotQueue.slice(1);
    } else if (quizSlotQueue.length > 1) {
      const [failedSlot, ...rest] = quizSlotQueue;
      const insertAt = Math.floor(Math.random() * rest.length) + 1;
      nextQueue = [...rest.slice(0, insertAt), failedSlot, ...rest.slice(insertAt)];
    } else {
      nextQueue = quizSlotQueue;
    }

    setSelectedQuizOption(option);
    setQuizAttempts(nextAttempts);

    if (isRight) {
      setQuizCorrect(nextCorrect);
      const speakWord = currentQuiz.vocab.kanji || currentQuiz.vocab.hiragana || "";
      if (speakWord) speakText(speakWord);
    } else {
      setQuizWrong(nextWrong);
      if (hasFailedQuiz) {
        setQuizFailed(true);
      }
    }

    clearAutoAdvance();
    setAutoAdvanceTick((t) => t + 1);
    const delayMs = isRight ? AUTO_ADVANCE_CORRECT_MS : AUTO_ADVANCE_WRONG_MS;
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      autoAdvanceTimerRef.current = null;
      if (hasFailedQuiz) {
        setQuizSlotQueue([]);
        finishSessionAndPersist(wordRoundStatus);
        return;
      }
      if (nextQueue.length === 0 || nextCorrect >= quizTotalTarget) {
        setQuizSlotQueue([]);
        handleStartPhase2(selectedWords);
        return;
      }
      setQuizSlotQueue(nextQueue);
      const nextQ = buildPhase1QuestionForSlot(
        vocabulary,
        quizLookupVocab.length > 0 ? quizLookupVocab : vocabulary,
        nextQueue[0],
        isJa,
        currentSig,
        nextAttempts + 1
      );
      setSelectedQuizOption(null);
      setCurrentQuiz(nextQ);
    }, delayMs);
  };

  // ==================== PHASE 2 HANDLERS (AUTO-EVALUATE & AUTO-ADVANCE) ====================
  const currentStep = phase2Steps[stepIndex] || null;

  const evaluateTiles = useCallback(
    (finalChosenIds: string[]) => {
      if (!currentStep) return;

      const tileMap = new Map(tileBank.map((t) => [t.id, t.char]));
      const assembled = finalChosenIds.map((id) => tileMap.get(id) || "").join("");
      const isCorrect = assembled === currentStep.targetAnswer;
      const nextTurnsUsed = turnsUsed + 1;

      let nextStatus = wordRoundStatus;
      if (isCorrect) {
        const cur = wordRoundStatus[currentStep.vocab.id] || { round1: false, round2: false };
        nextStatus = {
          ...wordRoundStatus,
          [currentStep.vocab.id]: {
            ...cur,
            [currentStep.round === 1 ? "round1" : "round2"]: true,
          },
        };
        setWordRoundStatus(nextStatus);
        setTileFeedback("correct");
        const speakWord = currentStep.vocab.kanji || currentStep.vocab.hiragana || "";
        if (speakWord) speakText(speakWord);
      } else {
        setTileFeedback("wrong");
      }

      setTurnsUsed(nextTurnsUsed);

      clearAutoAdvance();
      setAutoAdvanceTick((t) => t + 1);
      const delayMs = isCorrect ? AUTO_ADVANCE_CORRECT_MS : AUTO_ADVANCE_WRONG_MS;
      autoAdvanceTimerRef.current = window.setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        const isOutOfTurns = nextTurnsUsed >= maxTurns;

        if (isCorrect) {
          const isLastStep = stepIndex + 1 >= phase2Steps.length;
          if (isLastStep || isOutOfTurns) {
            finishSessionAndPersist(nextStatus);
            return;
          }
          const nextIdx = stepIndex + 1;
          setStepIndex(nextIdx);
          setChosenTileIds(createEmptySlots(phase2Steps[nextIdx].targetChars.length));
          setActiveSlotIdx(phase2Steps[nextIdx].targetChars.length > 0 ? 0 : null);
          setTileFeedback("idle");
          setTileBank(buildTileBank(phase2Steps[nextIdx], vocabulary, isJa));
        } else {
          if (isOutOfTurns) {
            finishSessionAndPersist(nextStatus);
            return;
          }
          setChosenTileIds(createEmptySlots(currentStep.targetChars.length));
          setActiveSlotIdx(currentStep.targetChars.length > 0 ? 0 : null);
          setTileFeedback("idle");
          setTileBank(buildTileBank(currentStep, vocabulary, isJa));
        }
      }, delayMs);
    },
    [
      currentStep,
      tileBank,
      turnsUsed,
      wordRoundStatus,
      speakText,
      clearAutoAdvance,
      maxTurns,
      stepIndex,
      phase2Steps,
      finishSessionAndPersist,
      vocabulary,
      isJa,
    ]
  );

  const handleSkipTileStep = useCallback(() => {
    if (!currentStep || tileFeedback !== "idle") return;

    const nextTurnsUsed = turnsUsed + 1;
    setTurnsUsed(nextTurnsUsed);
    setTileFeedback("skipped");
    setAutoAdvanceTick((t) => t + 1);

    const speakWord = currentStep.vocab.kanji || currentStep.vocab.hiragana || "";
    if (speakWord) speakText(speakWord);

    clearAutoAdvance();
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      autoAdvanceTimerRef.current = null;
      const isOutOfTurns = nextTurnsUsed >= maxTurns;
      const isLastStep = stepIndex + 1 >= phase2Steps.length;
      if (isLastStep || isOutOfTurns) {
        finishSessionAndPersist(wordRoundStatus);
        return;
      }
      const nextIdx = stepIndex + 1;
      setStepIndex(nextIdx);
      setChosenTileIds(createEmptySlots(phase2Steps[nextIdx].targetChars.length));
      setActiveSlotIdx(phase2Steps[nextIdx].targetChars.length > 0 ? 0 : null);
      setTileFeedback("idle");
      setTileBank(buildTileBank(phase2Steps[nextIdx], vocabulary, isJa));
    }, AUTO_ADVANCE_WRONG_MS);
  }, [
    currentStep,
    tileFeedback,
    turnsUsed,
    speakText,
    clearAutoAdvance,
    maxTurns,
    stepIndex,
    phase2Steps,
    finishSessionAndPersist,
    wordRoundStatus,
    vocabulary,
    isJa,
  ]);

  const handleSelectTile = (tileId: string) => {
    if (!currentStep || tileFeedback !== "idle") return;
    if (chosenTileIds.includes(tileId)) return;

    const totalLen = currentStep.targetChars.length;
    const slots =
      chosenTileIds.length === totalLen
        ? [...chosenTileIds]
        : Array.from({ length: totalLen }, (_, idx) => chosenTileIds[idx] ?? null);

    let targetIdx: number;
    if (activeSlotIdx !== null && activeSlotIdx >= 0 && activeSlotIdx < totalLen && slots[activeSlotIdx] === null) {
      targetIdx = activeSlotIdx;
    } else {
      targetIdx = slots.findIndex((id) => id === null);
    }
    if (targetIdx === -1) return;

    slots[targetIdx] = tileId;
    setChosenTileIds(slots);

    const nextEmpty = findNextEmptySlot(slots, targetIdx);
    setActiveSlotIdx(nextEmpty);

    if (nextEmpty === null && slots.every((id): id is string => id !== null)) {
      evaluateTiles(slots);
    }
  };

  const handleSlotClick = (slotIdx: number) => {
    if (!currentStep || tileFeedback !== "idle") return;
    const totalLen = currentStep.targetChars.length;
    if (slotIdx < 0 || slotIdx >= totalLen) return;

    const slots =
      chosenTileIds.length === totalLen
        ? [...chosenTileIds]
        : Array.from({ length: totalLen }, (_, idx) => chosenTileIds[idx] ?? null);

    if (slots[slotIdx] !== null) {
      slots[slotIdx] = null;
      setChosenTileIds(slots);
    }
    setActiveSlotIdx(slotIdx);
  };

  const handleClearTiles = () => {
    if (!currentStep || tileFeedback !== "idle") return;
    setChosenTileIds(createEmptySlots(currentStep.targetChars.length));
    setActiveSlotIdx(currentStep.targetChars.length > 0 ? 0 : null);
  };

  // Backspace shortcut to clear the current or last filled slot without shifting other slots
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (stage === "tiles" && tileFeedback === "idle" && e.key === "Backspace") {
        setChosenTileIds((prev) => {
          const next = [...prev];
          let target = -1;
          if (activeSlotIdx !== null && next[activeSlotIdx] !== null && next[activeSlotIdx] !== undefined) {
            target = activeSlotIdx;
          } else {
            for (let i = next.length - 1; i >= 0; i--) {
              if (next[i] !== null) {
                target = i;
                break;
              }
            }
          }
          if (target === -1) return prev;
          next[target] = null;
          setActiveSlotIdx(target);
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [stage, tileFeedback, activeSlotIdx]);

  const completedStepsCount = useMemo(() => {
    return Object.values(wordRoundStatus).reduce(
      (sum, st) => sum + (st.round1 ? 1 : 0) + (st.round2 ? 1 : 0),
      0
    );
  }, [wordRoundStatus]);

  // =========================================================================
  // STAGE 0: SIMPLE START SCREEN (RANDOM UNLEARNED WORDS + SESSION BREAKDOWN)
  // =========================================================================
  if (stage === "select") {
    const unlearnedWords = vocabulary.filter((v) => !getVocabProgress(v.id).learned);
    const unlearnedCount = unlearnedWords.length;
    const previewTargetCount = Math.min(MAX_WORDS_PER_SESSION, unlearnedCount);
    const previewSampleTargets = unlearnedWords.slice(0, previewTargetCount);
    const previewPools = buildPhase1Pools(
      vocabulary,
      extendedVocabulary,
      previewSampleTargets,
      getVocabProgress,
      isJa
    );
    const hasOtherNew =
      previewPools.currentOtherNew.length + previewPools.broaderOtherNew.length > 0;
    const hasOldReview =
      previewPools.currentLearned.length + previewPools.broaderLearned.length > 0;
    const previewTotalQuiz =
      (previewPools.eligibleTargets.length > 0 ? QUIZ_TARGET_WORD_SLOTS : 0) +
      (hasOtherNew ? QUIZ_OTHER_NEW_SLOTS : 0) +
      (hasOldReview ? QUIZ_OLD_REVIEW_SLOTS : 0);

    return (
      <div className="max-w-xl lg:max-w-2xl mx-auto">
        <div className="bg-white rounded-2xl border border-[#EAECEF] p-8 sm:p-10 md:p-12 text-center space-y-6 shadow-xs">
          {unlearnedCount > 0 ? (
            <>
              <div className="space-y-2.5">
                <h3 className="text-lg sm:text-xl md:text-2xl font-extrabold text-[#111827]">
                  Học từ vựng bài học
                </h3>
                <p className="text-xs sm:text-sm md:text-base text-[#6B7280] leading-relaxed">
                  Hệ thống sẽ chọn ngẫu nhiên{" "}
                  <strong>{previewTargetCount} từ chưa học</strong>{" "}
                  (còn {unlearnedCount} từ chưa học trong bài).
                </p>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-[#4B5563] tabular-nums">
                  <span className="font-bold text-[#111827]">Vòng 1 ({previewTotalQuiz} câu):</span>
                  <span>{QUIZ_TARGET_WORD_SLOTS} từ đang học</span>
                  {hasOtherNew && (
                    <>
                      <span aria-hidden="true" className="text-[#D1D5DB]">·</span>
                      <span>{QUIZ_OTHER_NEW_SLOTS} từ mới mở rộng</span>
                    </>
                  )}
                  <span aria-hidden="true" className="text-[#D1D5DB]">·</span>
                  <span>
                    {hasOldReview
                      ? `${QUIZ_OLD_REVIEW_SLOTS} ôn từ cũ`
                      : "Ôn từ cũ (mở khi đã học ≥ 1 từ)"}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleStartRandomUnlearned}
                className="px-7 py-3 md:px-9 md:py-3.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm md:text-base font-extrabold cursor-pointer transition-colors shadow-sm"
              >
                Bắt đầu học
              </button>
            </>
          ) : (
            <>
              <div className="w-12 h-12 md:w-14 md:h-14 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center text-xl md:text-2xl font-black">
                ✓
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base sm:text-lg md:text-xl font-extrabold text-[#111827]">
                  Bạn đã học hết từ vựng trong bài này
                </h3>
                <p className="text-xs md:text-sm text-[#6B7280]">
                  Không còn từ chưa học nào để bắt đầu lượt mới.
                </p>
              </div>
              <button
                type="button"
                onClick={onExit}
                className="px-5 py-2.5 md:px-6 md:py-3 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#374151] text-xs sm:text-sm md:text-base font-bold cursor-pointer transition-colors"
              >
                Quay lại danh sách
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 1: 4-CHOICE QUIZ (30 TARGET NEW + 8 OTHER NEW + 10 OLD REVIEW)
  // =========================================================================
  if (stage === "quiz" && currentQuiz) {
    const isAnswered = selectedQuizOption !== null;
    const isRight = selectedQuizOption === currentQuiz.answerFacet.value;
    const progressPct =
      quizTotalTarget > 0 ? Math.min(100, Math.round((quizCorrect / quizTotalTarget) * 100)) : 0;
    const quizLivesLeft = Math.max(0, QUIZ_MAX_MISTAKES - quizWrong);
    const slotKindMeta =
      currentQuiz.slotKind === "old_review"
        ? { label: "Ôn từ cũ", tone: "text-emerald-700" }
        : currentQuiz.slotKind === "other_new"
        ? { label: "Từ mới mở rộng", tone: "text-blue-700" }
        : { label: "Từ đang học", tone: "text-[#C81E45]" };

    return (
      <div className="max-w-2xl lg:max-w-3xl mx-auto space-y-4">
        <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 sm:p-6 md:p-8 space-y-5 md:space-y-6 shadow-xs">
          {/* Header & Progress */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-xs md:text-sm font-extrabold text-[#111827] tabular-nums">
                  Vòng 1/2 · {quizCorrect}/{quizTotalTarget}
                </span>
                <span aria-hidden="true" className="text-[#D1D5DB]">·</span>
                <span className={`text-xs md:text-sm font-extrabold ${slotKindMeta.tone}`}>
                  {slotKindMeta.label}
                </span>
                <div
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#FAFAFB] border border-[#EAECEF]"
                  title={`Sai tối đa ${QUIZ_MAX_MISTAKES} lượt (đã sai ${quizWrong}/${QUIZ_MAX_MISTAKES})`}
                  aria-label={`Còn ${quizLivesLeft}/${QUIZ_MAX_MISTAKES} lượt`}
                >
                  {Array.from({ length: QUIZ_MAX_MISTAKES }).map((_, idx) => {
                    const isRemaining = idx < quizLivesLeft;
                    return (
                      <span
                        key={idx}
                        className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full transition-colors duration-200 ${
                          isRemaining ? "bg-[#C81E45]" : "bg-[#E5E7EB]"
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => finishSessionAndPersist(wordRoundStatus)}
                className="px-3.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs md:text-sm font-bold cursor-pointer transition-colors shrink-0"
              >
                Kết thúc
              </button>
            </div>

            <div className="w-full h-2.5 rounded-full bg-[#F3F4F6] overflow-hidden">
              <div
                className="h-full bg-[#C81E45] rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Question Box */}
          <div className="rounded-2xl bg-[#FAFAFB] border border-[#EAECEF] px-5 py-8 md:py-10 text-center">
            <div className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-[#111827] font-jp tracking-tight leading-snug">
              {currentQuiz.questionFacet.value}
            </div>
          </div>

          {/* 4 Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:gap-3.5">
            {currentQuiz.options.map((opt, idx) => {
              const isSelected = selectedQuizOption === opt;
              const isCorrectOpt = opt === currentQuiz.answerFacet.value;

              let cls =
                "border-[#EAECEF] bg-white text-[#111827] hover:border-[#C81E45] hover:bg-[#FFF7F9] cursor-pointer";
              if (isAnswered) {
                if (isCorrectOpt) {
                  cls =
                    "border-emerald-500 bg-emerald-50 text-emerald-900 font-bold ring-2 ring-emerald-200";
                } else if (isSelected) {
                  cls =
                    "border-rose-500 bg-rose-50 text-rose-900 font-bold ring-2 ring-rose-200";
                } else {
                  cls = "border-[#F3F4F6] bg-[#F9FAFB] text-[#9CA3AF] opacity-60";
                }
              }

              return (
                <button
                  key={`${opt}-${idx}`}
                  type="button"
                  disabled={isAnswered}
                  onClick={() => handleChooseQuizOption(opt)}
                  className={`p-3.5 md:p-4.5 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${cls}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 md:w-8 md:h-8 rounded-lg bg-black/5 flex items-center justify-center text-xs md:text-sm font-extrabold shrink-0">
                      {["A", "B", "C", "D"][idx]}
                    </span>
                    <span className="text-base md:text-lg font-bold font-jp break-words">
                      {opt}
                    </span>
                  </div>
                  {isAnswered && isCorrectOpt && (
                    <span className="text-emerald-600 font-extrabold text-base md:text-lg shrink-0">✓</span>
                  )}
                  {isAnswered && isSelected && !isCorrectOpt && (
                    <span className="text-rose-600 font-extrabold text-base md:text-lg shrink-0">✕</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Brief Auto-Advance Feedback + Timing Bar */}
          {isAnswered && (
            <div
              className={`rounded-xl border overflow-hidden ${
                isRight
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-rose-900"
              }`}
            >
              <div className="p-4 text-xs md:text-sm flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="font-extrabold">
                    {isRight
                      ? "Chính xác!"
                      : quizFailed
                      ? `Bạn đã sai ${QUIZ_MAX_MISTAKES}/${QUIZ_MAX_MISTAKES} lượt! Không hoàn thành lượt học này.`
                      : "Chưa đúng! Lượt này không được tính."}
                  </div>
                  <div className="text-xs md:text-sm opacity-90 font-jp">
                    <strong>{currentQuiz.vocab.kanji || currentQuiz.vocab.hiragana}</strong>
                    {currentQuiz.vocab.kanji &&
                      currentQuiz.vocab.hiragana &&
                      currentQuiz.vocab.kanji !== currentQuiz.vocab.hiragana && (
                        <span> ({currentQuiz.vocab.hiragana})</span>
                      )}{" "}
                    · {currentQuiz.vocab.meaning}
                  </div>
                </div>

                <span className="text-xs md:text-sm font-bold opacity-75 shrink-0">
                  {quizFailed
                    ? "Đang kết thúc lượt học..."
                    : quizCorrect >= quizTotalTarget
                    ? "Đang sang Vòng 2..."
                    : "Đang chuyển câu..."}
                </span>
              </div>

              <div className="w-full h-1.5 bg-black/5 overflow-hidden">
                <div
                  key={`quiz-timer-${autoAdvanceTick}`}
                  className={`h-full w-full ${
                    isRight
                      ? "bg-emerald-500 animate-vocab-advance-fast"
                      : "bg-rose-500 animate-vocab-advance-slow"
                  }`}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 2: TILE SELECTION (2 ROUNDS PER WORD, 8 TURNS TOTAL FOR 3 WORDS)
  // =========================================================================
  if (stage === "tiles" && currentStep) {
    const turnsLeft = Math.max(0, maxTurns - turnsUsed);
    const tileMap = new Map(tileBank.map((t) => [t.id, t.char]));
    const hasAnyChosen = chosenTileIds.some((id) => id !== null);
    const isAllSlotsFilled =
      chosenTileIds.length === currentStep.targetChars.length &&
      chosenTileIds.every((id) => id !== null);

    return (
      <div className="max-w-2xl lg:max-w-3xl mx-auto space-y-4">
        <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 sm:p-6 md:p-8 space-y-5 md:space-y-6 shadow-xs">
          {/* Header: Turns Budget (8 turns) & Progress */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="px-3 py-1 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-xs md:text-sm font-extrabold">
                  Vòng 2/2 · Chọn ô chữ
                </span>
                <span className="text-xs md:text-sm font-bold text-[#6B7280] tabular-nums">
                  Đã qua {completedStepsCount}/{phase2Steps.length} bước
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div
                  className={`px-3 py-1 rounded-full text-xs md:text-sm font-extrabold border tabular-nums ${
                    turnsLeft <= 2
                      ? "bg-rose-50 border-rose-200 text-rose-700"
                      : "bg-amber-50 border-amber-200 text-amber-800"
                  }`}
                >
                  Còn {turnsLeft}/{maxTurns} lượt
                </div>
                <button
                  type="button"
                  onClick={() => finishSessionAndPersist(wordRoundStatus)}
                  className="px-3.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs md:text-sm font-bold cursor-pointer transition-colors"
                >
                  Kết thúc
                </button>
              </div>
            </div>

            {/* 8 Turns Visual Dots */}
            <div className="flex items-center gap-1.5">
              {Array.from({ length: maxTurns }).map((_, idx) => {
                const used = idx < turnsUsed;
                return (
                  <div
                    key={idx}
                    className={`h-2.5 flex-1 rounded-full transition-colors ${
                      used ? "bg-[#E5E7EB]" : "bg-[#C81E45]"
                    }`}
                  />
                );
              })}
            </div>

            {/* Per-Word 2-Round Status Chips */}
            <div className="grid grid-cols-3 gap-2.5">
              {selectedWords.map((w, idx) => {
                const st = wordRoundStatus[w.id] || { round1: false, round2: false };
                const isCurrentWord = currentStep.vocab.id === w.id;
                const isDone = st.round1 && st.round2;
                return (
                  <div
                    key={w.id}
                    className={`rounded-xl border px-3 py-2.5 text-center transition-colors ${
                      isDone
                        ? "bg-emerald-50 border-emerald-200"
                        : isCurrentWord
                        ? "bg-[#FFF7F9] border-[#C81E45]"
                        : "bg-[#F9FAFB] border-[#EAECEF]"
                    }`}
                  >
                    <div className="text-[11px] md:text-xs font-bold text-[#6B7280] truncate">
                      Từ {idx + 1}
                    </div>
                    <div className="flex items-center justify-center gap-1.5 mt-1 text-[11px] md:text-xs font-extrabold">
                      <span
                        className={`px-2 py-0.5 rounded ${
                          st.round1
                            ? "bg-emerald-600 text-white"
                            : isCurrentWord && currentStep.round === 1
                            ? "bg-[#C81E45] text-white"
                            : "bg-white border border-[#E5E7EB] text-[#9CA3AF]"
                        }`}
                      >
                        L1
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded ${
                          st.round2
                            ? "bg-emerald-600 text-white"
                            : isCurrentWord && currentStep.round === 2
                            ? "bg-[#C81E45] text-white"
                            : "bg-white border border-[#E5E7EB] text-[#9CA3AF]"
                        }`}
                      >
                        L2
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Question Prompt */}
          <div className="rounded-2xl bg-[#FAFAFB] border border-[#EAECEF] px-5 py-6 md:py-7 text-center space-y-2.5">
            <div className="flex items-center justify-center text-xs md:text-sm font-bold">
              <span className="px-2.5 py-0.5 rounded-md bg-white border border-[#EAECEF] text-[#4B5563]">
                Lần {currentStep.round}/2
              </span>
            </div>

            <div className="text-xl sm:text-2xl md:text-3xl font-extrabold text-[#111827] leading-snug">
              {currentStep.promptMeaning}
            </div>
          </div>

          {/* Assembled Answer Slots */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs md:text-sm font-semibold text-[#6B7280]">
              <span>Đáp án của bạn:</span>
              {hasAnyChosen && tileFeedback === "idle" && (
                <button
                  type="button"
                  onClick={handleClearTiles}
                  className="text-[#C81E45] font-bold hover:underline cursor-pointer"
                >
                  Xóa tất cả
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 min-h-[68px] md:min-h-[82px] p-3.5 rounded-2xl bg-[#F8F9FA] border border-dashed border-[#D1D5DB]">
              {currentStep.targetChars.map((_, idx) => {
                const chosenId = chosenTileIds[idx] ?? null;
                const char = chosenId ? tileMap.get(chosenId) || "" : "";
                const isActiveTarget = tileFeedback === "idle" && activeSlotIdx === idx && !char;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={tileFeedback !== "idle"}
                    onClick={() => handleSlotClick(idx)}
                    className={`w-12 h-13 sm:w-14 sm:h-15 md:w-16 md:h-16 rounded-xl border-2 flex items-center justify-center text-2xl md:text-3xl font-extrabold font-jp transition-all ${
                      tileFeedback === "correct"
                        ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                        : tileFeedback === "wrong"
                        ? "border-rose-500 bg-rose-50 text-rose-800"
                        : tileFeedback === "skipped"
                        ? "border-amber-400 bg-amber-50 text-amber-800"
                        : char
                        ? "border-[#C81E45] bg-[#FFF1F3] text-[#111827] cursor-pointer hover:bg-[#FFE4E8]"
                        : isActiveTarget
                        ? "border-[#C81E45] bg-[#FFF7F9] text-[#C81E45] ring-2 ring-[#FBD5DC] cursor-pointer"
                        : "border-[#D1D5DB] bg-white text-[#9CA3AF] hover:border-[#FBD5DC] cursor-pointer"
                    }`}
                  >
                    {char || (
                      <span
                        className={`text-xs md:text-sm font-mono ${
                          isActiveTarget ? "font-extrabold opacity-90" : "opacity-45"
                        }`}
                      >
                        {idx + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selectable Character Tile Bank */}
          <div className="space-y-2.5">
            <div className="text-xs md:text-sm font-semibold text-[#6B7280]">
              Chọn các ô ký tự theo đúng thứ tự:
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {tileBank.map((tile) => {
                const isUsed = chosenTileIds.includes(tile.id);
                return (
                  <button
                    key={tile.id}
                    type="button"
                    disabled={isUsed || tileFeedback !== "idle" || isAllSlotsFilled}
                    onClick={() => handleSelectTile(tile.id)}
                    className={`min-w-[46px] h-12 sm:min-w-[52px] sm:h-13 md:min-w-[58px] md:h-14 px-3 rounded-xl border-2 text-xl md:text-2xl font-extrabold font-jp transition-all ${
                      isUsed
                        ? "border-dashed border-[#E5E7EB] bg-[#F3F4F6] text-transparent cursor-default"
                        : tileFeedback !== "idle" || isAllSlotsFilled
                        ? "border-[#EAECEF] bg-white text-[#9CA3AF] opacity-60 cursor-not-allowed"
                        : "border-[#EAECEF] bg-white text-[#111827] hover:border-[#C81E45] hover:bg-[#FFF7F9] active:scale-95 cursor-pointer shadow-2xs"
                    }`}
                  >
                    {tile.char}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Auto-Evaluate Status + Skip Button, or Brief Feedback + Timing Bar */}
          {tileFeedback === "idle" ? (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-1">
              <span className="text-xs md:text-sm text-[#6B7280] font-medium text-center sm:text-left">
                Chọn đủ {currentStep.targetChars.length} ô ký tự để tự động kiểm tra và chuyển tiếp.
              </span>
              <button
                type="button"
                onClick={handleSkipTileStep}
                className="px-4 py-2 rounded-xl border border-[#D1D5DB] bg-white hover:bg-[#F9FAFB] hover:border-[#9CA3AF] text-[#4B5563] text-xs md:text-sm font-bold cursor-pointer transition-colors shrink-0"
              >
                Bỏ qua →
              </button>
            </div>
          ) : (
            <div
              className={`rounded-xl border overflow-hidden ${
                tileFeedback === "correct"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : tileFeedback === "skipped"
                  ? "bg-amber-50 border-amber-200 text-amber-900"
                  : "bg-rose-50 border-rose-200 text-rose-900"
              }`}
            >
              <div className="p-4 text-xs md:text-sm flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-1">
                  <div className="font-extrabold">
                    {tileFeedback === "correct"
                      ? `Chính xác! Hoàn thành Lần ${currentStep.round}/2 (${currentStep.scriptLabel}).`
                      : tileFeedback === "skipped"
                      ? "Đã bỏ qua! Lượt này không được tính."
                      : "Sai rồi! Lượt này không được tính."}
                  </div>
                  <div className="text-xs md:text-sm font-jp">
                    Đáp án đúng:{" "}
                    <strong className="text-base md:text-lg">{currentStep.targetAnswer}</strong>
                  </div>
                </div>
                <span className="text-xs md:text-sm font-bold opacity-75 shrink-0">
                  {turnsUsed >= maxTurns ||
                  ((tileFeedback === "correct" || tileFeedback === "skipped") &&
                    stepIndex + 1 >= phase2Steps.length)
                    ? "Đang tổng kết..."
                    : tileFeedback === "correct" || tileFeedback === "skipped"
                    ? "Đang chuyển tiếp..."
                    : "Đang tạo lại lượt..."}
                </span>
              </div>

              <div className="w-full h-1.5 bg-black/5 overflow-hidden">
                <div
                  key={`tile-timer-${autoAdvanceTick}`}
                  className={`h-full w-full ${
                    tileFeedback === "correct"
                      ? "bg-emerald-500 animate-vocab-advance-fast"
                      : tileFeedback === "skipped"
                      ? "bg-amber-500 animate-vocab-advance-slow"
                      : "bg-rose-500 animate-vocab-advance-slow"
                  }`}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 3: COMPLETION SUMMARY (ĐÃ HỌC / CHƯA HỌC)
  // =========================================================================
  const passedWords = selectedWords.filter((w) => {
    const st = wordRoundStatus[w.id];
    return Boolean(st && st.round1 && st.round2);
  });
  const unpassedWords = selectedWords.filter((w) => {
    const st = wordRoundStatus[w.id];
    return !(st && st.round1 && st.round2);
  });
  const allPassed = passedWords.length === selectedWords.length;

  return (
    <div className="max-w-2xl lg:max-w-3xl mx-auto space-y-4">
      <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 sm:p-6 md:p-8 space-y-5 shadow-xs">
        <div className="text-center space-y-2 border-b border-[#F3F4F6] pb-4">
          <div
            className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center text-2xl font-black ${
              allPassed
                ? "bg-emerald-50 text-emerald-600 border border-emerald-200"
                : quizFailed
                ? "bg-rose-50 text-rose-600 border border-rose-200"
                : "bg-amber-50 text-amber-600 border border-amber-200"
            }`}
          >
            {allPassed ? "✓" : quizFailed ? "✕" : "!"}
          </div>
          <h3 className="text-lg sm:text-xl md:text-2xl font-extrabold text-[#111827]">
            {allPassed
              ? `Hoàn thành xuất sắc! Đã học ${passedWords.length}/${selectedWords.length} từ`
              : quizFailed
              ? "Không hoàn thành lượt học"
              : `Kết thúc phiên học · Đã học ${passedWords.length}/${selectedWords.length} từ`}
          </h3>
          <p className="text-xs md:text-sm text-[#6B7280] tabular-nums">
            {quizFailed
              ? `Bạn đã sai ${QUIZ_MAX_MISTAKES}/${QUIZ_MAX_MISTAKES} lượt ở Vòng 1 (đúng ${quizCorrect}/${quizAttempts} câu).`
              : `Vòng 1: đúng ${quizCorrect}/${quizAttempts} câu · Vòng 2: sử dụng ${turnsUsed}/${maxTurns} lượt`}
          </p>
        </div>

        {/* Per-word Status List */}
        <div className="space-y-3">
          {selectedWords.map((w) => {
            const st = wordRoundStatus[w.id] || { round1: false, round2: false };
            const isWordPassed = st.round1 && st.round2;
            const main = w.kanji || w.hiragana || "";
            const sub = w.kanji && w.hiragana && w.kanji !== w.hiragana ? w.hiragana : "";

            return (
              <div
                key={w.id}
                className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
                  isWordPassed
                    ? "bg-emerald-50/50 border-emerald-200"
                    : "bg-amber-50/40 border-amber-200"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-base md:text-xl font-extrabold text-[#111827] font-jp">
                      {main}
                    </span>
                    {sub && (
                      <span className="text-xs md:text-sm text-[#6B7280] font-jp">{sub}</span>
                    )}
                  </div>
                  <div className="text-xs md:text-sm font-semibold text-[#C81E45] mt-0.5">
                    {w.meaning}
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 text-[11px] md:text-xs font-bold">
                    <span className={st.round1 ? "text-emerald-700" : "text-rose-600"}>
                      Lần 1 (Kana): {st.round1 ? "✓ Đạt" : "✕ Chưa đạt"}
                    </span>
                    <span className="text-[#D1D5DB]">·</span>
                    <span className={st.round2 ? "text-emerald-700" : "text-rose-600"}>
                      Lần 2 ({hasKanji(w.kanji) ? "Kanji" : "Kana"}):{" "}
                      {st.round2 ? "✓ Đạt" : "✕ Chưa đạt"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => speakText(main)}
                    className="w-9 h-9 rounded-lg bg-white border border-[#EAECEF] text-[#4B5563] hover:text-[#C81E45] flex items-center justify-center cursor-pointer"
                    title="Nghe phát âm"
                  >
                    <VolumeIcon className="w-4 h-4" />
                  </button>
                  <span
                    className={`px-3 py-1.5 rounded-lg text-xs md:text-sm font-extrabold border ${
                      isWordPassed
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-white text-amber-700 border-amber-300"
                    }`}
                  >
                    {isWordPassed ? "Đã học" : "Chưa học"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Summary Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          {vocabulary.some((v) => !getVocabProgress(v.id).learned) && (
            <button
              type="button"
              onClick={handleStartRandomUnlearned}
              className="flex-1 py-3 px-4 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm md:text-base font-extrabold cursor-pointer transition-colors"
            >
              Bắt đầu học lượt mới →
            </button>
          )}

          {unpassedWords.length > 0 && (
            <button
              type="button"
              onClick={() => startSessionWithWords(unpassedWords)}
              className="flex-1 py-3 px-4 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] text-sm md:text-base font-bold cursor-pointer transition-colors"
            >
              Học lại từ chưa đạt
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            className="py-3 px-5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#374151] text-sm md:text-base font-bold cursor-pointer transition-colors"
          >
            Danh sách từ
          </button>
        </div>
      </div>
    </div>
  );
}

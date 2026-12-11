"use client";

import { useState, useMemo, useEffect, useCallback } from "react";
import { Vocabulary, VocabProgress, getSpeechLangCode } from "@/types";
import { VolumeIcon } from "@/components/NavIcons";

interface Props {
  vocabulary: Vocabulary[];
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

interface Phase1Question {
  id: string;
  vocab: Vocabulary;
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

const MAX_WORDS_PER_SESSION = 3;
const QUIZ_TARGET_CORRECT = 10;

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

function buildPhase1Question(
  allVocab: Vocabulary[],
  targetWords: Vocabulary[],
  isJa: boolean,
  prevSignature: string | null,
  questionNumber: number
): Phase1Question | null {
  const eligibleAll = allVocab.filter((v) => extractWordFacets(v, isJa).length >= 2);
  if (eligibleAll.length === 0) return null;

  const targetIdSet = new Set(targetWords.map((w) => w.id));
  const eligibleTargets = eligibleAll.filter((v) => targetIdSet.has(v.id));

  // Ensure target words are heavily practiced while mixing random words from the entire lesson
  const pickFromTarget =
    eligibleTargets.length > 0 &&
    (eligibleAll.length <= eligibleTargets.length || Math.random() < 0.65);

  const pool = pickFromTarget ? eligibleTargets : eligibleAll;

  let chosenWord = pool[Math.floor(Math.random() * pool.length)];
  let qFacet: WordFacet | null = null;
  let aFacet: WordFacet | null = null;

  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = pool[Math.floor(Math.random() * pool.length)];
    const facets = extractWordFacets(candidate, isJa);
    if (facets.length < 2) continue;

    const qIdx = Math.floor(Math.random() * facets.length);
    const qf = facets[qIdx];
    const remaining = facets.filter((f) => f.key !== qf.key && f.value !== qf.value);
    if (remaining.length === 0) continue;

    const af = remaining[Math.floor(Math.random() * remaining.length)];
    const sig = `${candidate.id}:${qf.key}:${af.key}`;
    chosenWord = candidate;
    qFacet = qf;
    aFacet = af;
    if (sig !== prevSignature) break;
  }

  if (!qFacet || !aFacet) return null;

  const correctAnswer = aFacet.value;
  const distractorPool = new Set<string>();

  // 1st pass: exact same facet from other words in the lesson
  for (const other of shuffleArray(allVocab)) {
    if (other.id === chosenWord.id) continue;
    const otherFacets = extractWordFacets(other, isJa);
    const matched = otherFacets.find((f) => f.key === aFacet!.key);
    if (matched && matched.value && matched.value !== correctAnswer) {
      distractorPool.add(matched.value);
      if (distractorPool.size >= 3) break;
    }
  }

  // 2nd pass: compatible fallback facet from other words in the lesson
  if (distractorPool.size < 3) {
    for (const other of shuffleArray(allVocab)) {
      if (other.id === chosenWord.id) continue;
      const val = getFacetValueForWord(other, aFacet.key, isJa);
      if (val && val !== correctAnswer && val !== qFacet.value) {
        distractorPool.add(val);
        if (distractorPool.size >= 3) break;
      }
    }
  }

  // 3rd pass: static fallbacks if lesson has < 4 words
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
    vocab: chosenWord,
    isTargetWord: targetIdSet.has(chosenWord.id),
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

export default function LessonVocabLearnFlow({
  vocabulary,
  getVocabProgress,
  updateProgress,
  langCode = "ja",
  onExit,
}: Props) {
  const isJa = (langCode || "").toLowerCase() === "ja";

  const pickDefaultThreeIds = useCallback(
    (excludeIds: string[] = []): string[] => {
      const excludeSet = new Set(excludeIds);
      const unlearned = vocabulary.filter(
        (v) => !getVocabProgress(v.id).learned && !excludeSet.has(v.id)
      );
      if (unlearned.length >= MAX_WORDS_PER_SESSION) {
        return unlearned.slice(0, MAX_WORDS_PER_SESSION).map((v) => v.id);
      }
      const fallbackUnlearned = vocabulary.filter((v) => !getVocabProgress(v.id).learned);
      if (fallbackUnlearned.length > 0) {
        return fallbackUnlearned.slice(0, MAX_WORDS_PER_SESSION).map((v) => v.id);
      }
      const notExcluded = vocabulary.filter((v) => !excludeSet.has(v.id));
      const pool = notExcluded.length >= MAX_WORDS_PER_SESSION ? notExcluded : vocabulary;
      return pool.slice(0, Math.min(MAX_WORDS_PER_SESSION, pool.length)).map((v) => v.id);
    },
    [vocabulary, getVocabProgress]
  );

  const [stage, setStage] = useState<Stage>("select");
  const [selectedIds, setSelectedIds] = useState<string[]>(() => pickDefaultThreeIds());

  // Phase 1 (Quiz to 10 correct) states
  const [quizCorrect, setQuizCorrect] = useState(0);
  const [quizAttempts, setQuizAttempts] = useState(0);
  const [currentQuiz, setCurrentQuiz] = useState<Phase1Question | null>(null);
  const [selectedQuizOption, setSelectedQuizOption] = useState<string | null>(null);
  const [lastQuizSignature, setLastQuizSignature] = useState<string | null>(null);

  // Phase 2 (Tile selection, 2 rounds per word, 8 turns total for 3 words) states
  const [phase2Steps, setPhase2Steps] = useState<Phase2Step[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [turnsUsed, setTurnsUsed] = useState(0);
  const [tileBank, setTileBank] = useState<TileItem[]>([]);
  const [chosenTileIds, setChosenTileIds] = useState<string[]>([]);
  const [tileFeedback, setTileFeedback] = useState<"idle" | "correct" | "wrong">("idle");
  const [wordRoundStatus, setWordRoundStatus] = useState<
    Record<string, { round1: boolean; round2: boolean }>
  >({});

  const selectedWords = useMemo(() => {
    const idMap = new Map(vocabulary.map((v) => [v.id, v]));
    return selectedIds
      .map((id) => idMap.get(id))
      .filter((v): v is Vocabulary => Boolean(v));
  }, [vocabulary, selectedIds]);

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

  // Keep selectedIds synced if vocabulary changes (e.g. switching lesson)
  useEffect(() => {
    setSelectedIds(pickDefaultThreeIds());
    setStage("select");
  }, [vocabulary]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleToggleSelectWord = (wordId: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(wordId)) {
        return prev.filter((id) => id !== wordId);
      }
      if (prev.length >= MAX_WORDS_PER_SESSION) {
        return prev;
      }
      return [...prev, wordId];
    });
  };

  const handlePickRandomThree = () => {
    const unlearned = vocabulary.filter((v) => !getVocabProgress(v.id).learned);
    const pool = unlearned.length >= MAX_WORDS_PER_SESSION ? unlearned : vocabulary;
    const picked = shuffleArray(pool)
      .slice(0, Math.min(MAX_WORDS_PER_SESSION, pool.length))
      .map((v) => v.id);
    setSelectedIds(picked);
  };

  // ==================== START SESSION (PHASE 1) ====================
  const startSessionWithWords = useCallback(
    (words: Vocabulary[]) => {
      if (words.length === 0) return;
      const firstQ = buildPhase1Question(vocabulary, words, isJa, null, 1);
      setQuizCorrect(0);
      setQuizAttempts(0);
      setSelectedQuizOption(null);
      setCurrentQuiz(firstQ);
      setLastQuizSignature(
        firstQ ? `${firstQ.vocab.id}:${firstQ.questionFacet.key}:${firstQ.answerFacet.key}` : null
      );
      setStage("quiz");
    },
    [vocabulary, isJa]
  );

  const handleStartPhase2 = useCallback(
    (words: Vocabulary[]) => {
      const steps = buildPhase2Steps(words, isJa);
      const initialStatus: Record<string, { round1: boolean; round2: boolean }> = {};
      words.forEach((w) => {
        initialStatus[w.id] = { round1: false, round2: false };
      });
      setPhase2Steps(steps);
      setStepIndex(0);
      setTurnsUsed(0);
      setWordRoundStatus(initialStatus);
      setChosenTileIds([]);
      setTileFeedback("idle");
      if (steps[0]) {
        setTileBank(buildTileBank(steps[0], vocabulary, isJa));
      }
      setStage("tiles");
    },
    [vocabulary, isJa]
  );

  // ==================== PHASE 1 HANDLERS ====================
  const handleChooseQuizOption = (option: string) => {
    if (!currentQuiz || selectedQuizOption !== null) return;
    setSelectedQuizOption(option);
    setQuizAttempts((prev) => prev + 1);

    const isRight = option === currentQuiz.answerFacet.value;
    if (isRight) {
      setQuizCorrect((prev) => prev + 1);
      const speakWord = currentQuiz.vocab.kanji || currentQuiz.vocab.hiragana || "";
      if (speakWord) speakText(speakWord);
    }
  };

  const handleNextQuiz = useCallback(() => {
    if (quizCorrect >= QUIZ_TARGET_CORRECT) {
      handleStartPhase2(selectedWords);
      return;
    }
    const nextQ = buildPhase1Question(
      vocabulary,
      selectedWords,
      isJa,
      lastQuizSignature,
      quizAttempts + 1
    );
    setSelectedQuizOption(null);
    setCurrentQuiz(nextQ);
    setLastQuizSignature(
      nextQ ? `${nextQ.vocab.id}:${nextQ.questionFacet.key}:${nextQ.answerFacet.key}` : null
    );
  }, [
    quizCorrect,
    handleStartPhase2,
    selectedWords,
    vocabulary,
    isJa,
    lastQuizSignature,
    quizAttempts,
  ]);

  // ==================== PHASE 2 HANDLERS ====================
  const currentStep = phase2Steps[stepIndex] || null;

  const finishSessionAndPersist = useCallback(
    (finalStatus: Record<string, { round1: boolean; round2: boolean }>) => {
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
    [selectedWords, getVocabProgress, updateProgress]
  );

  const handleSelectTile = (tileId: string) => {
    if (!currentStep || tileFeedback !== "idle") return;
    if (chosenTileIds.includes(tileId)) return;
    if (chosenTileIds.length >= currentStep.targetChars.length) return;
    setChosenTileIds((prev) => [...prev, tileId]);
  };

  const handleRemoveSlot = (slotIdx: number) => {
    if (tileFeedback !== "idle") return;
    setChosenTileIds((prev) => prev.filter((_, idx) => idx !== slotIdx));
  };

  const handleClearTiles = () => {
    if (tileFeedback !== "idle") return;
    setChosenTileIds([]);
  };

  const handleSubmitTiles = useCallback(() => {
    if (!currentStep || tileFeedback !== "idle") return;
    if (chosenTileIds.length < currentStep.targetChars.length) return;

    const tileMap = new Map(tileBank.map((t) => [t.id, t.char]));
    const assembled = chosenTileIds.map((id) => tileMap.get(id) || "").join("");
    const isCorrect = assembled === currentStep.targetAnswer;
    const nextTurnsUsed = turnsUsed + 1;

    setTurnsUsed(nextTurnsUsed);

    if (isCorrect) {
      setTileFeedback("correct");
      const speakWord = currentStep.vocab.kanji || currentStep.vocab.hiragana || "";
      if (speakWord) speakText(speakWord);

      setWordRoundStatus((prev) => {
        const cur = prev[currentStep.vocab.id] || { round1: false, round2: false };
        return {
          ...prev,
          [currentStep.vocab.id]: {
            ...cur,
            [currentStep.round === 1 ? "round1" : "round2"]: true,
          },
        };
      });
    } else {
      setTileFeedback("wrong");
    }
  }, [currentStep, tileFeedback, chosenTileIds, tileBank, turnsUsed, speakText]);

  const handleAdvanceAfterTileCheck = useCallback(() => {
    if (!currentStep || tileFeedback === "idle") return;

    const isOutOfTurns = turnsUsed >= maxTurns;

    if (tileFeedback === "correct") {
      const isLastStep = stepIndex + 1 >= phase2Steps.length;
      if (isLastStep || isOutOfTurns) {
        finishSessionAndPersist(wordRoundStatus);
        return;
      }
      const nextIdx = stepIndex + 1;
      setStepIndex(nextIdx);
      setChosenTileIds([]);
      setTileFeedback("idle");
      setTileBank(buildTileBank(phase2Steps[nextIdx], vocabulary, isJa));
    } else {
      // Wrong: turn was consumed and step did NOT pass
      if (isOutOfTurns) {
        finishSessionAndPersist(wordRoundStatus);
        return;
      }
      // Retry the same step with freshly shuffled tiles
      setChosenTileIds([]);
      setTileFeedback("idle");
      setTileBank(buildTileBank(currentStep, vocabulary, isJa));
    }
  }, [
    currentStep,
    tileFeedback,
    turnsUsed,
    maxTurns,
    stepIndex,
    phase2Steps,
    finishSessionAndPersist,
    wordRoundStatus,
    vocabulary,
    isJa,
  ]);

  // Keyboard shortcuts for snappy desktop play
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (stage === "quiz" && selectedQuizOption !== null && e.key === "Enter") {
        e.preventDefault();
        handleNextQuiz();
      } else if (stage === "tiles") {
        if (tileFeedback === "idle" && e.key === "Backspace") {
          setChosenTileIds((prev) => prev.slice(0, -1));
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (tileFeedback === "idle") {
            handleSubmitTiles();
          } else {
            handleAdvanceAfterTileCheck();
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    stage,
    selectedQuizOption,
    handleNextQuiz,
    tileFeedback,
    handleSubmitTiles,
    handleAdvanceAfterTileCheck,
  ]);

  const completedStepsCount = useMemo(() => {
    return Object.values(wordRoundStatus).reduce(
      (sum, st) => sum + (st.round1 ? 1 : 0) + (st.round2 ? 1 : 0),
      0
    );
  }, [wordRoundStatus]);

  // =========================================================================
  // STAGE 0: SELECT 3 WORDS TO LEARN
  // =========================================================================
  if (stage === "select") {
    const unlearnedTotal = vocabulary.filter((v) => !getVocabProgress(v.id).learned).length;
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F3F4F6] pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[10px] font-extrabold uppercase tracking-wider">
                  Học chuyên sâu · Tối đa 3 từ / lượt
                </span>
                <span className="text-[11px] font-semibold text-[#6B7280]">
                  Còn {unlearnedTotal} từ chưa học
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#111827] mt-1">
                Chọn 3 từ vựng cho phiên học này
              </h3>
              <p className="text-xs text-[#6B7280] mt-0.5 leading-relaxed">
                <strong>Vòng 1:</strong> Trắc nghiệm 4 đáp án ngẫu nhiên đến khi đúng <strong>10 lần</strong> ·{" "}
                <strong>Vòng 2:</strong> Ghép ô Hiragana &amp; Kanji (2 lần/từ, tối đa <strong>{maxTurns} lượt</strong>) để hoàn thành.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePickRandomThree}
                className="px-3 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] hover:bg-[#F3F4F6] text-xs font-bold text-[#374151] cursor-pointer transition-colors"
              >
                Chọn ngẫu nhiên 3 từ
              </button>
              <button
                type="button"
                disabled={selectedWords.length === 0}
                onClick={() => startSessionWithWords(selectedWords)}
                className="px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-45 text-white text-xs sm:text-sm font-extrabold cursor-pointer transition-colors shadow-xs"
              >
                Bắt đầu học ({selectedWords.length}/{Math.min(MAX_WORDS_PER_SESSION, vocabulary.length)}) →
              </button>
            </div>
          </div>

          {/* Selected 3 Words Preview Strip */}
          {selectedWords.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {selectedWords.map((w, idx) => {
                const main = w.kanji || w.hiragana || "";
                const sub = w.kanji && w.hiragana && w.kanji !== w.hiragana ? w.hiragana : "";
                return (
                  <div
                    key={w.id}
                    className="rounded-xl bg-[#FFF7F9] border border-[#FBD5DC] p-3 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold text-[#C81E45] uppercase">
                        Từ {idx + 1}
                      </div>
                      <div className="text-base font-extrabold text-[#111827] font-jp truncate mt-0.5">
                        {main}
                      </div>
                      {sub && (
                        <div className="text-[11px] text-[#6B7280] font-jp truncate">{sub}</div>
                      )}
                      <div className="text-xs font-semibold text-[#C81E45] truncate mt-0.5">
                        {w.meaning}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => speakText(main)}
                        className="w-7 h-7 rounded-lg bg-white border border-[#FBD5DC] text-[#C81E45] hover:bg-[#FFE4E8] flex items-center justify-center cursor-pointer"
                        title="Nghe phát âm"
                      >
                        <VolumeIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleSelectWord(w.id)}
                        className="text-[10px] font-bold text-[#6B7280] hover:text-[#C81E45] cursor-pointer"
                      >
                        Bỏ chọn
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Full Lesson Vocab Picker (Max 3 selectable) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#6B7280]">
              <span>
                Danh sách từ trong bài (đã chọn {selectedIds.length}/{Math.min(MAX_WORDS_PER_SESSION, vocabulary.length)} từ)
              </span>
              <button
                type="button"
                onClick={onExit}
                className="text-[#6B7280] hover:text-[#111827] cursor-pointer"
              >
                ← Quay lại danh sách
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-1">
              {vocabulary.map((v) => {
                const isSelected = selectedIds.includes(v.id);
                const isLearned = getVocabProgress(v.id).learned;
                const disabled = !isSelected && selectedIds.length >= MAX_WORDS_PER_SESSION;
                const main = v.kanji || v.hiragana || "";
                const sub = v.kanji && v.hiragana && v.kanji !== v.hiragana ? v.hiragana : "";

                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleToggleSelectWord(v.id)}
                    className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                      isSelected
                        ? "bg-[#FFF1F3] border-[#C81E45] ring-1 ring-[#C81E45]/30 cursor-pointer"
                        : disabled
                        ? "bg-[#F9FAFB] border-[#EAECEF] opacity-45 cursor-not-allowed"
                        : "bg-white border-[#EAECEF] hover:border-[#FBD5DC] cursor-pointer"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-[#111827] font-jp truncate">
                          {main}
                        </span>
                        {sub && (
                          <span className="text-[11px] text-[#6B7280] font-jp truncate">
                            ({sub})
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#C81E45] font-semibold truncate mt-0.5">
                        {v.meaning}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isLearned && (
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                          Đã học
                        </span>
                      )}
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center text-[11px] font-extrabold ${
                          isSelected
                            ? "bg-[#C81E45] border-[#C81E45] text-white"
                            : "bg-white border-[#D1D5DB] text-transparent"
                        }`}
                      >
                        ✓
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 1: RANDOM 4-CHOICE QUIZ UNTIL 10 CORRECT ANSWERS
  // =========================================================================
  if (stage === "quiz" && currentQuiz) {
    const isAnswered = selectedQuizOption !== null;
    const isRight = selectedQuizOption === currentQuiz.answerFacet.value;
    const progressPct = Math.min(100, Math.round((quizCorrect / QUIZ_TARGET_CORRECT) * 100));

    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 sm:p-6 space-y-5 shadow-xs">
          {/* Header & Progress */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[11px] font-extrabold">
                  Vòng 1/2 · Trắc nghiệm
                </span>
                <span className="text-xs font-extrabold text-[#111827] tabular-nums">
                  Đúng {quizCorrect}/{QUIZ_TARGET_CORRECT} lần
                </span>
              </div>
              <button
                type="button"
                onClick={() => setStage("select")}
                className="text-xs font-semibold text-[#6B7280] hover:text-[#111827] cursor-pointer"
              >
                Đổi 3 từ
              </button>
            </div>

            <div className="w-full h-2 rounded-full bg-[#F3F4F6] overflow-hidden">
              <div
                className="h-full bg-[#C81E45] rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* 3 Target Words Compact Reminder */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B7280]">
              <span className="font-semibold">3 từ mục tiêu:</span>
              {selectedWords.map((w) => (
                <span
                  key={w.id}
                  className="px-2 py-0.5 rounded-md bg-[#F8F9FA] border border-[#EAECEF] text-[#374151] font-jp font-semibold"
                >
                  {w.kanji || w.hiragana}
                </span>
              ))}
            </div>
          </div>

          {/* Question Box */}
          <div className="rounded-2xl bg-[#FAFAFB] border border-[#EAECEF] px-4 py-6 text-center space-y-2">
            <div className="flex items-center justify-center gap-2 text-[11px] font-bold">
              <span className="px-2 py-0.5 rounded-md bg-white border border-[#EAECEF] text-[#4B5563]">
                Câu hỏi: {currentQuiz.questionFacet.label}
              </span>
              <span className="text-[#9CA3AF]">→</span>
              <span className="px-2 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45]">
                Chọn: {currentQuiz.answerFacet.label}
              </span>
            </div>

            <div className="text-2xl sm:text-4xl font-extrabold text-[#111827] font-jp tracking-tight pt-1">
              {currentQuiz.questionFacet.value}
            </div>

            <div className="text-[11px] text-[#6B7280]">
              {currentQuiz.isTargetWord ? "Thuộc 3 từ mục tiêu phiên này" : "Câu hỏi ngẫu nhiên trong bài học"}
            </div>
          </div>

          {/* 4 Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                  className={`p-3.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2.5 ${cls}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-black/5 flex items-center justify-center text-xs font-extrabold shrink-0">
                      {["A", "B", "C", "D"][idx]}
                    </span>
                    <span className="text-sm sm:text-base font-bold font-jp break-words">
                      {opt}
                    </span>
                  </div>
                  {isAnswered && isCorrectOpt && (
                    <span className="text-emerald-600 font-extrabold text-sm shrink-0">✓</span>
                  )}
                  {isAnswered && isSelected && !isCorrectOpt && (
                    <span className="text-rose-600 font-extrabold text-sm shrink-0">✕</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Feedback & Continue */}
          {isAnswered && (
            <div className="space-y-3 pt-1">
              <div
                className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  isRight
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-rose-50 border-rose-200 text-rose-900"
                }`}
              >
                <div className="space-y-0.5">
                  <div className="font-extrabold">
                    {isRight
                      ? `Chính xác! (${quizCorrect}/${QUIZ_TARGET_CORRECT})`
                      : "Chưa đúng! Lượt này không được tính."}
                  </div>
                  <div className="text-[11px] opacity-90 font-jp">
                    <strong>{currentQuiz.vocab.kanji || currentQuiz.vocab.hiragana}</strong>
                    {currentQuiz.vocab.kanji &&
                      currentQuiz.vocab.hiragana &&
                      currentQuiz.vocab.kanji !== currentQuiz.vocab.hiragana && (
                        <span> ({currentQuiz.vocab.hiragana})</span>
                      )}{" "}
                    · {currentQuiz.vocab.meaning}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    speakText(currentQuiz.vocab.kanji || currentQuiz.vocab.hiragana || "")
                  }
                  className="w-8 h-8 rounded-lg bg-white/90 border border-black/10 flex items-center justify-center text-[#111827] hover:text-[#C81E45] cursor-pointer shrink-0"
                  title="Nghe phát âm"
                >
                  <VolumeIcon className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleNextQuiz}
                className="w-full py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-extrabold cursor-pointer transition-colors shadow-xs"
              >
                {quizCorrect >= QUIZ_TARGET_CORRECT
                  ? "Sang Vòng 2: Ghép ô chữ (8 lượt) →"
                  : "Câu tiếp theo →"}
              </button>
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
    const isAllSlotsFilled = chosenTileIds.length >= currentStep.targetChars.length;

    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 sm:p-6 space-y-5 shadow-xs">
          {/* Header: Turns Budget (8 turns) & Progress */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[11px] font-extrabold">
                  Vòng 2/2 · Chọn ô chữ
                </span>
                <span className="text-xs font-bold text-[#6B7280] tabular-nums">
                  Đã qua {completedStepsCount}/{phase2Steps.length} bước
                </span>
              </div>

              <div
                className={`px-3 py-1 rounded-full text-xs font-extrabold border tabular-nums ${
                  turnsLeft <= 2
                    ? "bg-rose-50 border-rose-200 text-rose-700"
                    : "bg-amber-50 border-amber-200 text-amber-800"
                }`}
              >
                Còn {turnsLeft}/{maxTurns} lượt
              </div>
            </div>

            {/* 8 Turns Visual Dots */}
            <div className="flex items-center gap-1.5">
              {Array.from({ length: maxTurns }).map((_, idx) => {
                const used = idx < turnsUsed;
                return (
                  <div
                    key={idx}
                    className={`h-2 flex-1 rounded-full transition-colors ${
                      used ? "bg-[#E5E7EB]" : "bg-[#C81E45]"
                    }`}
                  />
                );
              })}
            </div>

            {/* Per-Word 2-Round Status Chips */}
            <div className="grid grid-cols-3 gap-2">
              {selectedWords.map((w, idx) => {
                const st = wordRoundStatus[w.id] || { round1: false, round2: false };
                const isCurrentWord = currentStep.vocab.id === w.id;
                const isDone = st.round1 && st.round2;
                return (
                  <div
                    key={w.id}
                    className={`rounded-xl border px-2.5 py-2 text-center transition-colors ${
                      isDone
                        ? "bg-emerald-50 border-emerald-200"
                        : isCurrentWord
                        ? "bg-[#FFF7F9] border-[#C81E45]"
                        : "bg-[#F9FAFB] border-[#EAECEF]"
                    }`}
                  >
                    <div className="text-[10px] font-bold text-[#6B7280] truncate">
                      Từ {idx + 1}
                    </div>
                    <div className="flex items-center justify-center gap-1 mt-1 text-[10px] font-extrabold">
                      <span
                        className={`px-1.5 py-0.5 rounded ${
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
                        className={`px-1.5 py-0.5 rounded ${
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
          <div className="rounded-2xl bg-[#FAFAFB] border border-[#EAECEF] px-4 py-5 text-center space-y-2">
            <div className="flex items-center justify-center gap-2 text-[11px] font-bold">
              <span className="px-2 py-0.5 rounded-md bg-white border border-[#EAECEF] text-[#4B5563]">
                Lần {currentStep.round}/2
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45]">
                Nghĩa → {currentStep.scriptLabel} ({currentStep.targetChars.length} ô)
              </span>
            </div>

            <div className="text-xl sm:text-2xl font-extrabold text-[#111827] leading-snug">
              {currentStep.promptMeaning}
            </div>
          </div>

          {/* Assembled Answer Slots */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#6B7280]">
              <span>Đáp án của bạn (bấm vào ô để bỏ chọn):</span>
              {chosenTileIds.length > 0 && tileFeedback === "idle" && (
                <button
                  type="button"
                  onClick={handleClearTiles}
                  className="text-[#C81E45] font-bold hover:underline cursor-pointer"
                >
                  Xóa tất cả
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 min-h-[60px] p-3 rounded-2xl bg-[#F8F9FA] border border-dashed border-[#D1D5DB]">
              {currentStep.targetChars.map((_, idx) => {
                const chosenId = chosenTileIds[idx];
                const char = chosenId ? tileMap.get(chosenId) || "" : "";
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!chosenId || tileFeedback !== "idle"}
                    onClick={() => handleRemoveSlot(idx)}
                    className={`w-11 h-12 sm:w-13 sm:h-14 rounded-xl border-2 flex items-center justify-center text-xl sm:text-2xl font-extrabold font-jp transition-all ${
                      tileFeedback === "correct"
                        ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                        : tileFeedback === "wrong"
                        ? "border-rose-500 bg-rose-50 text-rose-800"
                        : char
                        ? "border-[#C81E45] bg-[#FFF1F3] text-[#111827] cursor-pointer hover:bg-[#FFE4E8]"
                        : "border-[#D1D5DB] bg-white text-[#9CA3AF]"
                    }`}
                  >
                    {char || <span className="text-xs font-mono opacity-45">{idx + 1}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selectable Character Tile Bank */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-[#6B7280]">
              Chọn các ô ký tự theo đúng thứ tự:
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {tileBank.map((tile) => {
                const isUsed = chosenTileIds.includes(tile.id);
                return (
                  <button
                    key={tile.id}
                    type="button"
                    disabled={isUsed || tileFeedback !== "idle" || isAllSlotsFilled}
                    onClick={() => handleSelectTile(tile.id)}
                    className={`min-w-[44px] h-11 sm:min-w-[50px] sm:h-12 px-2.5 rounded-xl border-2 text-lg sm:text-xl font-extrabold font-jp transition-all ${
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

          {/* Submit or Feedback Bar */}
          {tileFeedback === "idle" ? (
            <button
              type="button"
              disabled={!isAllSlotsFilled}
              onClick={handleSubmitTiles}
              className="w-full py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-extrabold cursor-pointer transition-colors shadow-xs"
            >
              Kiểm tra đáp án (dùng 1 lượt)
            </button>
          ) : (
            <div className="space-y-3">
              <div
                className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                  tileFeedback === "correct"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-rose-50 border-rose-200 text-rose-900"
                }`}
              >
                <div className="space-y-0.5">
                  <div className="font-extrabold">
                    {tileFeedback === "correct"
                      ? `Chính xác! Hoàn thành Lần ${currentStep.round}/2 (${currentStep.scriptLabel}).`
                      : "Sai rồi! Lượt này không được tính."}
                  </div>
                  <div className="text-[11px] font-jp">
                    Đáp án đúng:{" "}
                    <strong className="text-sm">{currentStep.targetAnswer}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    speakText(currentStep.vocab.kanji || currentStep.vocab.hiragana || "")
                  }
                  className="w-8 h-8 rounded-lg bg-white/90 border border-black/10 flex items-center justify-center text-[#111827] hover:text-[#C81E45] cursor-pointer shrink-0"
                  title="Nghe phát âm"
                >
                  <VolumeIcon className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAdvanceAfterTileCheck}
                className="w-full py-3 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-sm font-extrabold cursor-pointer transition-colors"
              >
                {turnsUsed >= maxTurns ||
                (tileFeedback === "correct" && stepIndex + 1 >= phase2Steps.length)
                  ? "Xem kết quả hoàn thành →"
                  : tileFeedback === "correct"
                  ? "Bước tiếp theo →"
                  : `Thử lại bước này (còn ${Math.max(0, maxTurns - turnsUsed)} lượt) →`}
              </button>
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
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="bg-white rounded-2xl border border-[#EAECEF] p-5 sm:p-6 space-y-5 shadow-xs">
        <div className="text-center space-y-2 border-b border-[#F3F4F6] pb-4">
          <div
            className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center text-2xl font-black ${
              allPassed
                ? "bg-emerald-50 text-emerald-600 border border-emerald-200"
                : "bg-amber-50 text-amber-600 border border-amber-200"
            }`}
          >
            {allPassed ? "✓" : "!"}
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold text-[#111827]">
            {allPassed
              ? `Hoàn thành xuất sắc! Đã học ${passedWords.length}/${selectedWords.length} từ`
              : `Kết thúc phiên học · Đã học ${passedWords.length}/${selectedWords.length} từ`}
          </h3>
          <p className="text-xs text-[#6B7280] tabular-nums">
            Vòng 1: đúng {quizCorrect}/{quizAttempts} câu · Vòng 2: sử dụng {turnsUsed}/{maxTurns} lượt
          </p>
        </div>

        {/* Per-word Status List */}
        <div className="space-y-2.5">
          {selectedWords.map((w) => {
            const st = wordRoundStatus[w.id] || { round1: false, round2: false };
            const isWordPassed = st.round1 && st.round2;
            const main = w.kanji || w.hiragana || "";
            const sub = w.kanji && w.hiragana && w.kanji !== w.hiragana ? w.hiragana : "";

            return (
              <div
                key={w.id}
                className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                  isWordPassed
                    ? "bg-emerald-50/50 border-emerald-200"
                    : "bg-amber-50/40 border-amber-200"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-base font-extrabold text-[#111827] font-jp">
                      {main}
                    </span>
                    {sub && (
                      <span className="text-xs text-[#6B7280] font-jp">{sub}</span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-[#C81E45] mt-0.5">
                    {w.meaning}
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 text-[10px] font-bold">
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
                    className="w-8 h-8 rounded-lg bg-white border border-[#EAECEF] text-[#4B5563] hover:text-[#C81E45] flex items-center justify-center cursor-pointer"
                    title="Nghe phát âm"
                  >
                    <VolumeIcon className="w-3.5 h-3.5" />
                  </button>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-xs font-extrabold border ${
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
          <button
            type="button"
            onClick={() => {
              const nextIds = pickDefaultThreeIds(selectedWords.map((w) => w.id));
              setSelectedIds(nextIds);
              setStage("select");
            }}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs sm:text-sm font-extrabold cursor-pointer transition-colors"
          >
            Học 3 từ tiếp theo →
          </button>

          {unpassedWords.length > 0 && (
            <button
              type="button"
              onClick={() => startSessionWithWords(selectedWords)}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] text-xs sm:text-sm font-bold cursor-pointer transition-colors"
            >
              Học lại 3 từ này
            </button>
          )}

          <button
            type="button"
            onClick={onExit}
            className="py-2.5 px-4 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#374151] text-xs sm:text-sm font-bold cursor-pointer transition-colors"
          >
            Danh sách từ
          </button>
        </div>
      </div>
    </div>
  );
}

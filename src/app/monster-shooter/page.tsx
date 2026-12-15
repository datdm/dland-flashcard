"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AuthGuard from "@/components/AuthGuard";
import { useAuth } from "@/context/AuthContext";
import { BattleWord } from "@/types/battle";
import {
  SHOOTER_STAGES,
  ShooterRoomConfig,
  ShooterRunRecord,
  ShooterWordReview,
  TOTAL_CAMPAIGN_WORDS,
  TOTAL_SHOOTER_STAGES,
} from "@/types/monsterShooter";
import {
  buildShooterWordPrompt,
  isShooterAnswerCorrect,
  loadShooterHistory,
  sampleStageWords,
  saveShooterHistoryRecord,
} from "@/lib/monsterShooter";
import { generateBattleWordsForRoom } from "@/lib/battleApi";
import { shooterAudio } from "@/lib/shooterAudio";
import { formatDurationSec } from "@/lib/battleClient";
import CreateShooterModal from "@/components/shooter/CreateShooterModal";
import MonsterShooterCanvas, {
  ShooterActionEvent,
} from "@/components/shooter/MonsterShooterCanvas";
import JapaneseSlotInput from "@/components/battle/JapaneseSlotInput";

type GamePhase = "lobby" | "playing" | "stage_clear" | "victory" | "gameover";

const WRONG_DAMAGE = 10;
const BREACH_DAMAGE = 20;
const SKIP_DAMAGE = 10;
const STAGE_CLEAR_HEAL = 20;

function MonsterShooterContent() {
  const { user } = useAuth();
  const userKey = user?.username || "guest";

  // Lobby & modal states
  const [phase, setPhase] = useState<GamePhase>("lobby");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [history, setHistory] = useState<ShooterRunRecord[]>([]);

  // Active campaign config & word pools
  const [config, setConfig] = useState<ShooterRoomConfig | null>(null);
  const [stageIndex, setStageIndex] = useState(0); // 0..9
  const [stageWords, setStageWords] = useState<BattleWord[]>([]);
  const [wordIndex, setWordIndex] = useState(0);
  const [loadingNextStage, setLoadingNextStage] = useState(false);
  const [nextStageError, setNextStageError] = useState<string | null>(null);

  // Combat & stats states
  const [hp, setHp] = useState(150);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [kills, setKills] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [stageKills, setStageKills] = useState(0);
  const [stageWrong, setStageWrong] = useState(0);
  const [wordReviews, setWordReviews] = useState<ShooterWordReview[]>([]);
  const [stageReviews, setStageReviews] = useState<ShooterWordReview[]>([]);

  // UI & Arena helpers
  const [muted, setMuted] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [actionEvent, setActionEvent] = useState<ShooterActionEvent | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: "hit" | "miss" | "breach" | "skip";
    text: string;
  } | null>(null);

  const arenaContainerRef = useRef<HTMLDivElement | null>(null);
  const usedWordKeysRef = useRef<Set<string>>(new Set());
  const prefetchedNextWordsRef = useRef<{ stage: number; words: BattleWord[] } | null>(null);
  const prefetchInFlightRef = useRef<number | null>(null);
  const runStartTimeRef = useRef<number>(Date.now());
  const actionSeqRef = useRef<number>(0);
  const savedRunRef = useRef<boolean>(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load history for current user
  useEffect(() => {
    setHistory(loadShooterHistory(userKey));
  }, [userKey]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Warn before closing tab while actively playing
  useEffect(() => {
    if (phase !== "playing" && phase !== "stage_clear") return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [phase]);

  const currentStageConfig = SHOOTER_STAGES[stageIndex] || SHOOTER_STAGES[0];
  const currentWord = stageWords[wordIndex] || null;

  // Build distractor pool from config.initialPool + current stageWords
  const distractorPool = useMemo(() => {
    const combined: BattleWord[] = [];
    if (stageWords.length > 0) combined.push(...stageWords);
    if (config?.initialPool?.length) combined.push(...config.initialPool);
    return combined;
  }, [stageWords, config]);

  // Build prompt for JapaneseSlotInput
  const currentWordPrompt = useMemo(() => {
    if (!currentWord || !config) return null;
    return buildShooterWordPrompt(
      currentWord,
      wordIndex,
      stageWords.length,
      config.answerMode,
      distractorPool
    );
  }, [currentWord, config, wordIndex, stageWords.length, distractorPool]);

  const showBanner = useCallback(
    (type: "hit" | "miss" | "breach" | "skip", text: string) => {
      setFeedbackBanner({ type, text });
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = setTimeout(() => {
        setFeedbackBanner(null);
      }, 2400);
    },
    []
  );

  const emitAction = useCallback((ev: Omit<ShooterActionEvent, "seq">) => {
    actionSeqRef.current += 1;
    setActionEvent({ ...ev, seq: actionSeqRef.current });
  }, []);

  // Prefetch next stage AI words in background so stage transitions feel instant
  const prefetchNextAiStage = useCallback(
    (activeConfig: ShooterRoomConfig, targetStageIdx: number) => {
      if (activeConfig.sourceMode !== "ai") return;
      if (targetStageIdx >= TOTAL_SHOOTER_STAGES) return;
      const targetStageNum = targetStageIdx + 1;
      if (
        prefetchedNextWordsRef.current?.stage === targetStageNum ||
        prefetchInFlightRef.current === targetStageNum
      ) {
        return;
      }

      prefetchInFlightRef.current = targetStageNum;
      const needed = SHOOTER_STAGES[targetStageIdx].wordCount;

      generateBattleWordsForRoom({
        level: activeConfig.level,
        topicId: activeConfig.topicId,
        topicName: activeConfig.topicName,
        wordCount: needed + 2,
        scriptMode: "auto",
      })
        .then((res) => {
          if (res.words && res.words.length >= 4) {
            prefetchedNextWordsRef.current = {
              stage: targetStageNum,
              words: res.words,
            };
          }
        })
        .catch(() => {})
        .finally(() => {
          if (prefetchInFlightRef.current === targetStageNum) {
            prefetchInFlightRef.current = null;
          }
        });
    },
    []
  );

  // Persist finished run record once
  const finalizeRun = useCallback(
    (
      finalPhase: "victory" | "gameover",
      finalStats: {
        stageReached: number;
        scoreVal: number;
        killsVal: number;
        wrongVal: number;
        maxComboVal: number;
      }
    ) => {
      if (!config || savedRunRef.current) return;
      savedRunRef.current = true;
      const durationSec = Math.max(1, Math.round((Date.now() - runStartTimeRef.current) / 1000));
      const record: ShooterRunRecord = {
        id: `shooter-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        roomName: config.roomName,
        sourceMode: config.sourceMode,
        level: config.level,
        topicName: config.topicName,
        answerMode: config.answerMode,
        maxStageReached: finalStats.stageReached,
        clearedAll: finalPhase === "victory",
        score: finalStats.scoreVal,
        kills: finalStats.killsVal,
        wrongCount: finalStats.wrongVal,
        maxCombo: finalStats.maxComboVal,
        durationSec,
        finishedAt: new Date().toISOString(),
      };
      const updated = saveShooterHistoryRecord(record, userKey);
      setHistory(updated);
    },
    [config, userKey]
  );

  // Start a fresh campaign from Stage 1
  const startCampaign = useCallback(
    (newConfig: ShooterRoomConfig) => {
      usedWordKeysRef.current = new Set();
      prefetchedNextWordsRef.current = null;
      prefetchInFlightRef.current = null;
      savedRunRef.current = false;
      runStartTimeRef.current = Date.now();

      const stage1Count = SHOOTER_STAGES[0].wordCount;
      const firstWords = sampleStageWords(
        newConfig.initialPool,
        stage1Count,
        usedWordKeysRef.current
      );

      setConfig(newConfig);
      setStageIndex(0);
      setStageWords(firstWords);
      setWordIndex(0);
      setHp(newConfig.maxHp);
      setScore(0);
      setCombo(0);
      setMaxCombo(0);
      setKills(0);
      setWrongCount(0);
      setStageKills(0);
      setStageWrong(0);
      setWordReviews([]);
      setStageReviews([]);
      setIsPaused(false);
      setNextStageError(null);
      setShowCreateModal(false);
      setPhase("playing");

      // Kick off background prefetch for Stage 2 if AI mode
      prefetchNextAiStage(newConfig, 1);
    },
    [prefetchNextAiStage]
  );

  // Advance to next monster OR clear current stage
  const advanceAfterWord = useCallback(
    (nextHp: number, nextScore: number, nextKills: number, nextWrong: number, nextMaxCombo: number) => {
      if (nextHp <= 0) {
        shooterAudio.playGameOver();
        setPhase("gameover");
        finalizeRun("gameover", {
          stageReached: stageIndex + 1,
          scoreVal: nextScore,
          killsVal: nextKills,
          wrongVal: nextWrong,
          maxComboVal: nextMaxCombo,
        });
        return;
      }

      const nextIdx = wordIndex + 1;
      if (nextIdx < stageWords.length) {
        setWordIndex(nextIdx);
        return;
      }

      // Finished all words in current stage!
      shooterAudio.playStageClear();
      if (stageIndex + 1 >= TOTAL_SHOOTER_STAGES) {
        setPhase("victory");
        finalizeRun("victory", {
          stageReached: TOTAL_SHOOTER_STAGES,
          scoreVal: nextScore,
          killsVal: nextKills,
          wrongVal: nextWrong,
          maxComboVal: nextMaxCombo,
        });
      } else {
        // Heal bonus HP between stages
        if (config) {
          setHp(Math.min(config.maxHp, nextHp + STAGE_CLEAR_HEAL));
          prefetchNextAiStage(config, stageIndex + 1);
        }
        setPhase("stage_clear");
      }
    },
    [stageIndex, wordIndex, stageWords.length, config, finalizeRun, prefetchNextAiStage]
  );

  // Handle player submitting an answer (either quiz click or typed slot input)
  const handleSubmitAnswer = useCallback(
    async (answer: string): Promise<boolean> => {
      if (phase !== "playing" || isPaused || !currentWord || !config) return false;

      const correct = isShooterAnswerCorrect(answer, currentWord);
      if (correct) {
        const nextCombo = combo + 1;
        const nextMaxCombo = Math.max(maxCombo, nextCombo);
        const isCrit = nextCombo >= 3;
        const points = 100 + Math.min(nextCombo, 10) * 20 + stageIndex * 15;
        const nextScore = score + points;
        const nextKills = kills + 1;

        shooterAudio.playLaserShoot(isCrit);
        setCombo(nextCombo);
        setMaxCombo(nextMaxCombo);
        setScore(nextScore);
        setKills(nextKills);
        setStageKills((k) => k + 1);

        const reviewItem: ShooterWordReview = {
          kanji: currentWord.kanji,
          hiragana: currentWord.hiragana,
          meaning: currentWord.meaning,
          status: "correct",
          stage: stageIndex + 1,
        };
        setWordReviews((prev) => [...prev, reviewItem]);
        setStageReviews((prev) => [...prev, reviewItem]);

        emitAction({
          type: "shoot_hit",
          isCrit,
          damageText: isCrit ? `CRIT +${points}!` : `+${points}`,
        });

        const jpLabel =
          currentWord.kanji && currentWord.kanji !== currentWord.hiragana
            ? `${currentWord.kanji} (${currentWord.hiragana})`
            : currentWord.hiragana;
        showBanner("hit", `Tiêu diệt! ${jpLabel} — ${currentWord.meaning}`);

        advanceAfterWord(hp, nextScore, nextKills, wrongCount, nextMaxCombo);
        return true;
      }

      // Wrong answer -> player takes counter-hit damage, combo resets
      shooterAudio.playPlayerHit();
      const nextHp = Math.max(0, hp - WRONG_DAMAGE);
      const nextWrong = wrongCount + 1;
      setHp(nextHp);
      setCombo(0);
      setWrongCount(nextWrong);
      setStageWrong((w) => w + 1);

      emitAction({
        type: "shoot_miss",
        damageText: `-${WRONG_DAMAGE} HP`,
      });
      showBanner("miss", `Bắn trượt! Quái phản đòn -${WRONG_DAMAGE} HP`);

      if (nextHp <= 0) {
        shooterAudio.playGameOver();
        setPhase("gameover");
        finalizeRun("gameover", {
          stageReached: stageIndex + 1,
          scoreVal: score,
          killsVal: kills,
          wrongVal: nextWrong,
          maxComboVal: maxCombo,
        });
      }
      return false;
    },
    [
      phase,
      isPaused,
      currentWord,
      config,
      combo,
      maxCombo,
      stageIndex,
      score,
      kills,
      hp,
      wrongCount,
      emitAction,
      showBanner,
      advanceAfterWord,
      finalizeRun,
    ]
  );

  // Handle monster reaching the player defense line
  const handleMonsterBreach = useCallback(() => {
    if (phase !== "playing" || isPaused || !currentWord) return;

    shooterAudio.playPlayerHit();
    const nextHp = Math.max(0, hp - BREACH_DAMAGE);
    const nextWrong = wrongCount + 1;
    setHp(nextHp);
    setCombo(0);
    setWrongCount(nextWrong);
    setStageWrong((w) => w + 1);

    const reviewItem: ShooterWordReview = {
      kanji: currentWord.kanji,
      hiragana: currentWord.hiragana,
      meaning: currentWord.meaning,
      status: "missed",
      stage: stageIndex + 1,
    };
    setWordReviews((prev) => [...prev, reviewItem]);
    setStageReviews((prev) => [...prev, reviewItem]);

    emitAction({
      type: "monster_breach",
      damageText: `-${BREACH_DAMAGE} HP`,
    });

    const jpLabel =
      currentWord.kanji && currentWord.kanji !== currentWord.hiragana
        ? `${currentWord.kanji} (${currentWord.hiragana})`
        : currentWord.hiragana;
    showBanner("breach", `Quái áp sát (-${BREACH_DAMAGE} HP)! Đáp án: ${jpLabel}`);

    advanceAfterWord(nextHp, score, kills, nextWrong, maxCombo);
  }, [
    phase,
    isPaused,
    currentWord,
    hp,
    wrongCount,
    stageIndex,
    score,
    kills,
    maxCombo,
    emitAction,
    showBanner,
    advanceAfterWord,
  ]);

  // Handle skipping current monster
  const handleSkipWord = useCallback(() => {
    if (phase !== "playing" || isPaused || !currentWord) return;

    shooterAudio.playPlayerHit();
    const nextHp = Math.max(0, hp - SKIP_DAMAGE);
    const nextWrong = wrongCount + 1;
    setHp(nextHp);
    setCombo(0);
    setWrongCount(nextWrong);
    setStageWrong((w) => w + 1);

    const reviewItem: ShooterWordReview = {
      kanji: currentWord.kanji,
      hiragana: currentWord.hiragana,
      meaning: currentWord.meaning,
      status: "skipped",
      stage: stageIndex + 1,
    };
    setWordReviews((prev) => [...prev, reviewItem]);
    setStageReviews((prev) => [...prev, reviewItem]);

    emitAction({
      type: "skip",
      damageText: `-${SKIP_DAMAGE} HP`,
    });

    const jpLabel =
      currentWord.kanji && currentWord.kanji !== currentWord.hiragana
        ? `${currentWord.kanji} (${currentWord.hiragana})`
        : currentWord.hiragana;
    showBanner("skip", `Đã bỏ qua (-${SKIP_DAMAGE} HP) · Đáp án: ${jpLabel}`);

    advanceAfterWord(nextHp, score, kills, nextWrong, maxCombo);
  }, [
    phase,
    isPaused,
    currentWord,
    hp,
    wrongCount,
    stageIndex,
    score,
    kills,
    maxCombo,
    emitAction,
    showBanner,
    advanceAfterWord,
  ]);

  // Proceed to next stage (Stage 2..10)
  const handleProceedNextStage = async () => {
    if (!config) return;
    const nextStageIdx = stageIndex + 1;
    if (nextStageIdx >= TOTAL_SHOOTER_STAGES) return;

    const nextStageNum = nextStageIdx + 1;
    const neededCount = SHOOTER_STAGES[nextStageIdx].wordCount;
    setNextStageError(null);

    let nextWords: BattleWord[] = [];

    if (config.sourceMode === "ai") {
      if (
        prefetchedNextWordsRef.current &&
        prefetchedNextWordsRef.current.stage === nextStageNum &&
        prefetchedNextWordsRef.current.words.length >= 4
      ) {
        nextWords = sampleStageWords(
          prefetchedNextWordsRef.current.words,
          neededCount,
          usedWordKeysRef.current
        );
        prefetchedNextWordsRef.current = null;
      } else {
        setLoadingNextStage(true);
        try {
          const generated = await generateBattleWordsForRoom({
            level: config.level,
            topicId: config.topicId,
            topicName: config.topicName,
            wordCount: neededCount + 2,
            scriptMode: "auto",
          });
          if (generated.words && generated.words.length >= 4) {
            nextWords = sampleStageWords(
              generated.words,
              neededCount,
              usedWordKeysRef.current
            );
          } else {
            // Fallback to existing pool if AI hiccups
            nextWords = sampleStageWords(
              config.initialPool,
              neededCount,
              usedWordKeysRef.current
            );
          }
        } catch {
          nextWords = sampleStageWords(
            config.initialPool,
            neededCount,
            usedWordKeysRef.current
          );
        } finally {
          setLoadingNextStage(false);
        }
      }
    } else {
      nextWords = sampleStageWords(
        config.initialPool,
        neededCount,
        usedWordKeysRef.current
      );
    }

    if (nextWords.length === 0) {
      setNextStageError("Không đủ từ vựng để tải màn tiếp theo.");
      return;
    }

    setStageIndex(nextStageIdx);
    setStageWords(nextWords);
    setWordIndex(0);
    setStageKills(0);
    setStageWrong(0);
    setStageReviews([]);
    setIsPaused(false);
    setPhase("playing");

    // Start prefetching stage after next
    prefetchNextAiStage(config, nextStageIdx + 1);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await arenaContainerRef.current?.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore unsupported fullscreen errors
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    shooterAudio.setMuted(next);
  };

  const exitToLobby = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setShowExitConfirm(false);
    setIsPaused(false);
    setPhase("lobby");
  };

  // Aggregate lobby stats
  const lobbyStats = useMemo(() => {
    const bestScore = history.reduce((m, r) => Math.max(m, r.score), 0);
    const bestStage = history.reduce((m, r) => Math.max(m, r.maxStageReached), 0);
    const totalKills = history.reduce((s, r) => s + r.kills, 0);
    return { bestScore, bestStage, totalKills, runs: history.length };
  }, [history]);

  // =========================================================================
  // LOBBY VIEW
  // =========================================================================
  if (phase === "lobby" || !config) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] text-[#111827] pb-20">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
          {/* Header */}
          <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#C81E45]">
                Chế độ chơi đơn · 10 màn chiến dịch
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827] mt-1">
                Bắn Quái Vật
              </h1>
              <p className="text-sm text-[#4B5563] mt-1 max-w-2xl">
                Chinh phục 10 màn quái vật liên tiếp (Màn 1: 10 từ, Màn 2: 12 từ ... Màn 10: 28 từ). Trả lời đúng bằng trắc nghiệm hoặc gõ từng ô ký tự để bắn hạ quái trước khi chúng áp sát chiến tuyến!
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-bold shadow-xs cursor-pointer transition-colors inline-flex items-center gap-2"
              >
                <span>🎯</span>
                <span>Tạo phòng &amp; Bắt đầu</span>
              </button>
            </div>
          </header>

          {/* Compact Stats Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-[#EAECEF] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                Điểm cao nhất
              </div>
              <div className="text-2xl font-extrabold text-[#C81E45] mt-1 tabular-nums">
                {lobbyStats.bestScore.toLocaleString()}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#EAECEF] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                Màn cao nhất
              </div>
              <div className="text-2xl font-extrabold text-[#111827] mt-1 tabular-nums">
                {lobbyStats.bestStage} / {TOTAL_SHOOTER_STAGES}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#EAECEF] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                Quái đã tiêu diệt
              </div>
              <div className="text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">
                {lobbyStats.totalKills.toLocaleString()}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#EAECEF] p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                Số lượt chinh phục
              </div>
              <div className="text-2xl font-extrabold text-[#111827] mt-1 tabular-nums">
                {lobbyStats.runs}
              </div>
            </div>
          </section>

          {/* 10-Stage Campaign Roadmap */}
          <section className="bg-white rounded-2xl border border-[#EAECEF] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-[#111827]">
                  Lộ trình 10 màn Bắn Quái Vật
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Độ khó tăng dần qua mỗi màn · Tổng {TOTAL_CAMPAIGN_WORDS} từ vựng · Hồi +{STAGE_CLEAR_HEAL} HP sau mỗi màn vượt qua
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="px-3.5 py-1.5 rounded-lg bg-[#FFF1F3] hover:bg-[#FFE4E8] border border-[#FBD5DC] text-[#C81E45] text-xs font-bold cursor-pointer transition-colors"
              >
                Chọn chủ đề &amp; Chơi ngay →
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {SHOOTER_STAGES.map((st) => (
                <div
                  key={st.stage}
                  className={`rounded-xl border p-3 transition-colors ${
                    st.isBossStage
                      ? "bg-[#FFF5F6] border-[#FBD5DC]"
                      : "bg-[#FAFAFB] border-[#EAECEF]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md ${
                        st.isBossStage
                          ? "bg-[#C81E45] text-white"
                          : "bg-white border border-[#EAECEF] text-[#374151]"
                      }`}
                    >
                      Màn {st.stage}
                    </span>
                    <span className="text-xs font-extrabold text-[#111827] tabular-nums">
                      {st.wordCount} từ
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: st.primaryColor }}
                    />
                    <span className="text-xs font-bold text-[#111827] truncate">
                      {st.monsterName}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-0.5 truncate">
                    {st.monsterTitle}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Recent Run History */}
          <section className="bg-white rounded-2xl border border-[#EAECEF] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EAECEF] flex items-center justify-between">
              <h2 className="text-base font-extrabold text-[#111827]">
                Lịch sử chiến dịch gần đây
              </h2>
              <span className="text-xs text-[#6B7280] font-semibold">
                {history.length} lượt chơi
              </span>
            </div>

            {history.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <p className="text-sm font-semibold text-[#374151]">
                  Chưa có lượt chơi nào.
                </p>
                <p className="text-xs text-[#6B7280]">
                  Nhấn &ldquo;Tạo phòng &amp; Bắt đầu&rdquo; để chọn chủ đề AI, Giáo trình hoặc Sổ tay và chinh phục 10 màn quái vật!
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#EAECEF]">
                {history.slice(0, 10).map((run) => {
                  const totalAttempts = run.kills + run.wrongCount;
                  const acc = totalAttempts > 0 ? Math.round((run.kills / totalAttempts) * 100) : 0;
                  return (
                    <div
                      key={run.id}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-[#FAFAFB]"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                              run.clearedAll
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC]"
                            }`}
                          >
                            {run.clearedAll
                              ? "🏆 Phá đảo 10/10"
                              : `Màn ${run.maxStageReached}/10`}
                          </span>
                          <span className="text-sm font-bold text-[#111827] truncate">
                            {run.roomName}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#6B7280] mt-1">
                          <span>{run.answerMode === "quiz" ? "Trắc nghiệm" : "Nhập ô ký tự"}</span>
                          <span>·</span>
                          <span>Diệt {run.kills} quái ({acc}%)</span>
                          <span>·</span>
                          <span>Max Combo x{run.maxCombo}</span>
                          <span>·</span>
                          <span>{formatDurationSec(run.durationSec)}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-base font-extrabold text-[#C81E45] tabular-nums">
                          {run.score.toLocaleString()} điểm
                        </div>
                        <div className="text-[11px] text-[#9CA3AF]">
                          {new Date(run.finishedAt).toLocaleDateString("vi-VN")}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <CreateShooterModal
          isOpen={showCreateModal}
          onClose={() => setShowCreateModal(false)}
          onStart={startCampaign}
        />
      </div>
    );
  }

  // =========================================================================
  // ACTIVE ARENA VIEW (Playing / Stage Clear / Victory / Game Over)
  // =========================================================================
  const hpPercent = Math.max(0, Math.min(100, Math.round((hp / config.maxHp) * 100)));
  const totalAttempts = kills + wrongCount;
  const overallAccuracy = totalAttempts > 0 ? Math.round((kills / totalAttempts) * 100) : 100;
  const stageAttempts = stageKills + stageWrong;
  const stageAccuracy = stageAttempts > 0 ? Math.round((stageKills / stageAttempts) * 100) : 100;
  const nextStageConfig = SHOOTER_STAGES[stageIndex + 1] || null;
  const missedOrSkippedWords = wordReviews.filter((w) => w.status !== "correct");

  return (
    <div className="min-h-screen bg-[#0B0F1A] text-white">
      <div
        ref={arenaContainerRef}
        className={`relative w-full overflow-hidden flex flex-col justify-between select-none ${
          isFullscreen
            ? "h-screen"
            : "h-[calc(100dvh-64px)] min-h-[620px]"
        }`}
      >
        {/* Background Interactive Canvas */}
        <MonsterShooterCanvas
          stageConfig={currentStageConfig}
          monsterIndex={wordIndex}
          totalMonsters={stageWords.length}
          monsterLabel={currentStageConfig.monsterName}
          isPlaying={phase === "playing"}
          isPaused={isPaused || showExitConfirm}
          playerHpPercent={hpPercent}
          actionEvent={actionEvent}
          onMonsterBreach={handleMonsterBreach}
        />

        {/* TOP HUD OVERLAY */}
        <div className="relative z-20 px-3 sm:px-5 pt-3 pb-2 flex flex-wrap items-center justify-between gap-2.5 bg-gradient-to-b from-[#090D18]/92 via-[#090D18]/65 to-transparent">
          {/* Left: Player HP Bar + Campaign Info */}
          <div className="flex items-center gap-3 min-w-[220px] flex-1 max-w-md">
            <div className="flex-1 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-slate-200 truncate max-w-[180px]">
                  🛡️ {config.roomName}
                </span>
                <span
                  className={`tabular-nums font-extrabold ${
                    hpPercent > 45
                      ? "text-emerald-400"
                      : hpPercent > 20
                      ? "text-amber-400"
                      : "text-red-400"
                  }`}
                >
                  HP {hp} / {config.maxHp}
                </span>
              </div>
              <div className="w-full h-3 rounded-full bg-slate-800/90 border border-slate-700 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    hpPercent > 45
                      ? "bg-gradient-to-r from-emerald-500 to-teal-400"
                      : hpPercent > 20
                      ? "bg-gradient-to-r from-amber-500 to-yellow-400"
                      : "bg-gradient-to-r from-red-600 to-rose-400"
                  }`}
                  style={{ width: `${hpPercent}%` }}
                />
              </div>
            </div>
          </div>

          {/* Center: Stage & Monster Counter */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0D111C]/85 border border-[#343E57]">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: currentStageConfig.primaryColor }}
            />
            <span className="text-xs font-extrabold text-white">
              Màn {currentStageConfig.stage}/{TOTAL_SHOOTER_STAGES}
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-xs font-bold text-[#FF6B81] tabular-nums">
              Quái {Math.min(wordIndex + 1, stageWords.length)}/{stageWords.length}
            </span>
          </div>

          {/* Right: Score, Combo & Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            {combo >= 2 && (
              <div className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-black tabular-nums animate-pulse">
                COMBO x{combo}
              </div>
            )}
            <div className="px-3 py-1 rounded-lg bg-[#0D111C]/85 border border-[#343E57] text-xs font-extrabold text-white tabular-nums">
              {score.toLocaleString()} đ
            </div>
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              disabled={phase !== "playing"}
              className="w-8 h-8 rounded-lg bg-[#0D111C]/85 hover:bg-[#1A2133] border border-[#343E57] text-xs font-bold text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              title={isPaused ? "Tiếp tục" : "Tạm dừng"}
            >
              {isPaused ? "▶" : "⏸"}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              className="w-8 h-8 rounded-lg bg-[#0D111C]/85 hover:bg-[#1A2133] border border-[#343E57] text-xs font-bold text-slate-200 flex items-center justify-center cursor-pointer"
              title={muted ? "Bật âm thanh" : "Tắt âm thanh"}
            >
              {muted ? "🔇" : "🔊"}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="w-8 h-8 rounded-lg bg-[#0D111C]/85 hover:bg-[#1A2133] border border-[#343E57] text-xs font-bold text-slate-200 flex items-center justify-center cursor-pointer"
              title={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
            >
              {isFullscreen ? "⤢" : "⛶"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (phase === "playing" || phase === "stage_clear") {
                  setShowExitConfirm(true);
                } else {
                  exitToLobby();
                }
              }}
              className="px-2.5 h-8 rounded-lg bg-red-500/20 hover:bg-red-500/35 border border-red-400/40 text-red-200 text-xs font-bold cursor-pointer"
            >
              Thoát
            </button>
          </div>
        </div>

        {/* FLOATING FEEDBACK TOAST */}
        {feedbackBanner && phase === "playing" && (
          <div className="relative z-20 flex justify-center px-4 pointer-events-none">
            <div
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold border backdrop-blur-md shadow-lg ${
                feedbackBanner.type === "hit"
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                  : feedbackBanner.type === "miss"
                  ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                  : "bg-red-500/25 border-red-400/50 text-red-200"
              }`}
            >
              {feedbackBanner.text}
            </div>
          </div>
        )}

        {/* BOTTOM EMBEDDED INPUT PANEL (inside arena) */}
        <div className="relative z-20 mt-auto px-3 sm:px-5 pb-3 sm:pb-4 max-w-4xl w-full mx-auto">
          {phase === "playing" && currentWordPrompt && (
            <JapaneseSlotInput
              word={currentWordPrompt}
              answerMode={config.answerMode}
              defaultScriptMode="auto"
              skipVoted={false}
              disabled={isPaused || showExitConfirm}
              embedded={true}
              onSubmitAnswer={handleSubmitAnswer}
              onSkipWord={handleSkipWord}
            />
          )}
        </div>

        {/* PAUSE OVERLAY */}
        {isPaused && phase === "playing" && !showExitConfirm && (
          <div className="absolute inset-0 z-30 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#11172A] border border-[#343E57] p-6 text-center space-y-4 shadow-2xl">
              <div className="text-2xl">⏸️</div>
              <h3 className="text-lg font-extrabold text-white">Đã tạm dừng</h3>
              <p className="text-xs text-slate-300">
                Màn {currentStageConfig.stage} · Quái {wordIndex + 1}/{stageWords.length} · Điểm {score.toLocaleString()}
              </p>
              <div className="flex items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setIsPaused(false)}
                  className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold cursor-pointer"
                >
                  Tiếp tục bắn ▶
                </button>
                <button
                  type="button"
                  onClick={() => setShowExitConfirm(true)}
                  className="px-4 py-2.5 rounded-xl bg-[#1E273D] hover:bg-[#293450] border border-[#343E57] text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Thoát
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STAGE CLEAR OVERLAY */}
        {phase === "stage_clear" && nextStageConfig && (
          <div className="absolute inset-0 z-30 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg max-h-[88dvh] rounded-2xl bg-[#11172A] border border-[#343E57] shadow-2xl flex flex-col overflow-hidden">
              <div className="px-6 py-5 bg-gradient-to-r from-[#C81E45]/25 to-emerald-500/15 border-b border-[#343E57] text-center">
                <div className="text-xs font-extrabold uppercase tracking-widest text-emerald-400">
                  Hoàn thành Màn {currentStageConfig.stage} / {TOTAL_SHOOTER_STAGES}
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-white mt-1">
                  Đã đánh bại {currentStageConfig.monsterName}!
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Hồi phục <strong className="text-emerald-400">+{STAGE_CLEAR_HEAL} HP</strong> · Điểm hiện tại:{" "}
                  <strong className="text-amber-300">{score.toLocaleString()}</strong>
                </p>
              </div>

              <div className="p-5 overflow-y-auto space-y-4">
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-xl bg-[#182035] border border-[#2C3650] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Tiêu diệt</div>
                    <div className="text-lg font-extrabold text-white tabular-nums mt-0.5">
                      {stageKills}/{stageWords.length}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#182035] border border-[#2C3650] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Chính xác</div>
                    <div className="text-lg font-extrabold text-emerald-400 tabular-nums mt-0.5">
                      {stageAccuracy}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#182035] border border-[#2C3650] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">HP hiện tại</div>
                    <div className="text-lg font-extrabold text-sky-400 tabular-nums mt-0.5">
                      {hp}/{config.maxHp}
                    </div>
                  </div>
                </div>

                {/* Compact Stage Words Review */}
                {stageReviews.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-slate-300">
                      Từ vựng Màn {currentStageConfig.stage} ({stageReviews.length} từ)
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-xl bg-[#0D111C] border border-[#2A334B] divide-y divide-[#1E273D]">
                      {stageReviews.map((item, idx) => (
                        <div
                          key={`${item.hiragana}-${idx}`}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-bold text-white">
                              {item.kanji || item.hiragana}
                            </span>
                            {item.kanji && item.kanji !== item.hiragana && (
                              <span className="text-slate-400 ml-1.5">({item.hiragana})</span>
                            )}
                            <span className="text-slate-300 ml-2">— {item.meaning}</span>
                          </div>
                          <span
                            className={`text-[10px] font-bold shrink-0 ${
                              item.status === "correct"
                                ? "text-emerald-400"
                                : "text-red-400"
                            }`}
                          >
                            {item.status === "correct" ? "✓ Diệt" : "✕ Lọt"}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {nextStageError && (
                  <div className="px-3 py-2 rounded-xl bg-red-500/20 border border-red-400/40 text-xs text-red-200">
                    {nextStageError}
                  </div>
                )}
              </div>

              <div className="px-6 py-4 bg-[#0D111C] border-t border-[#2A334B] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setShowExitConfirm(true)}
                  className="px-4 py-2.5 rounded-xl bg-[#182035] hover:bg-[#232D48] border border-[#343E57] text-xs font-bold text-slate-300 cursor-pointer"
                >
                  Dừng lại
                </button>
                <button
                  type="button"
                  disabled={loadingNextStage}
                  onClick={handleProceedNextStage}
                  className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold cursor-pointer inline-flex items-center gap-2 shadow-lg"
                >
                  {loadingNextStage && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>
                    {loadingNextStage
                      ? `Đang chuẩn bị Màn ${nextStageConfig.stage}...`
                      : `Qua Màn ${nextStageConfig.stage} (${nextStageConfig.wordCount} từ) →`}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VICTORY / GAME OVER OVERLAY */}
        {(phase === "victory" || phase === "gameover") && (
          <div className="absolute inset-0 z-30 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg max-h-[90dvh] rounded-2xl bg-[#11172A] border border-[#343E57] shadow-2xl flex flex-col overflow-hidden">
              <div
                className={`px-6 py-5 border-b border-[#343E57] text-center ${
                  phase === "victory"
                    ? "bg-gradient-to-r from-amber-500/25 via-[#C81E45]/25 to-emerald-500/20"
                    : "bg-gradient-to-r from-red-600/25 to-slate-900/50"
                }`}
              >
                <div className="text-3xl mb-1">{phase === "victory" ? "🏆" : "💥"}</div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-white">
                  {phase === "victory"
                    ? "CHIẾN THẮNG! PHÁ ĐẢO 10 MÀN!"
                    : `THẤT BẠI TẠI MÀN ${stageIndex + 1}/${TOTAL_SHOOTER_STAGES}`}
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  {config.roomName} · {config.answerMode === "quiz" ? "Trắc nghiệm" : "Nhập ô ký tự"}
                </p>
              </div>

              <div className="p-5 overflow-y-auto space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                  <div className="rounded-xl bg-[#182035] border border-[#2C3650] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Tổng điểm</div>
                    <div className="text-base font-extrabold text-amber-300 tabular-nums mt-0.5">
                      {score.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#182035] border border-[#2C3650] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Quái diệt</div>
                    <div className="text-base font-extrabold text-emerald-400 tabular-nums mt-0.5">
                      {kills}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#182035] border border-[#2C3650] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Chính xác</div>
                    <div className="text-base font-extrabold text-white tabular-nums mt-0.5">
                      {overallAccuracy}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#182035] border border-[#2C3650] p-3">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Max Combo</div>
                    <div className="text-base font-extrabold text-[#FF6B81] tabular-nums mt-0.5">
                      x{maxCombo}
                    </div>
                  </div>
                </div>

                {missedOrSkippedWords.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-red-300">
                      Từ cần ôn lại ({missedOrSkippedWords.length} từ)
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-xl bg-[#0D111C] border border-[#2A334B] divide-y divide-[#1E273D]">
                      {missedOrSkippedWords.map((item, idx) => (
                        <div
                          key={`${item.hiragana}-${idx}`}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-bold text-white">
                              {item.kanji || item.hiragana}
                            </span>
                            {item.kanji && item.kanji !== item.hiragana && (
                              <span className="text-slate-400 ml-1.5">({item.hiragana})</span>
                            )}
                            <span className="text-slate-300 ml-2">— {item.meaning}</span>
                          </div>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            Màn {item.stage}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-6 py-4 bg-[#0D111C] border-t border-[#2A334B] flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={exitToLobby}
                  className="px-4 py-2.5 rounded-xl bg-[#182035] hover:bg-[#232D48] border border-[#343E57] text-xs font-bold text-slate-200 cursor-pointer"
                >
                  Về sảnh
                </button>
                <button
                  type="button"
                  onClick={() => {
                    exitToLobby();
                    setShowCreateModal(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#182035] hover:bg-[#232D48] border border-[#FF5A79]/50 text-xs font-bold text-[#FF8FA3] cursor-pointer"
                >
                  Tạo phòng mới
                </button>
                <button
                  type="button"
                  onClick={() => startCampaign(config)}
                  className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-extrabold cursor-pointer"
                >
                  Chơi lại từ Màn 1
                </button>
              </div>
            </div>
          </div>
        )}

        {/* EXIT CONFIRM MODAL */}
        {showExitConfirm && (
          <div className="absolute inset-0 z-40 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#11172A] border border-[#343E57] p-5 space-y-4 shadow-2xl">
              <h3 className="text-base font-extrabold text-white">
                Thoát màn Bắn Quái Vật?
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Bạn đang ở <strong>Màn {stageIndex + 1}/{TOTAL_SHOOTER_STAGES}</strong>. Nếu thoát ngay bây giờ, tiến độ chiến dịch hiện tại sẽ kết thúc.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowExitConfirm(false)}
                  className="px-4 py-2 rounded-xl bg-[#182035] hover:bg-[#232D48] border border-[#343E57] text-xs font-bold text-slate-200 cursor-pointer"
                >
                  Ở lại chơi tiếp
                </button>
                <button
                  type="button"
                  onClick={exitToLobby}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                >
                  Xác nhận thoát
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function MonsterShooterPage() {
  return (
    <AuthGuard>
      <MonsterShooterContent />
    </AuthGuard>
  );
}

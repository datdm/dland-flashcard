"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import AuthGuard from "@/components/AuthGuard";
import { useAuth } from "@/context/AuthContext";
import { Vocabulary } from "@/types";
import {
  BattleAnswerMode,
  BattleLevel,
  BattleWord,
  BattleWordPrompt,
} from "@/types/battle";
import {
  ActiveMonster,
  SHOOTER_STAGES,
  ShooterLane,
  ShooterRoomConfig,
  ShooterRunRecord,
  ShooterSourceMode,
  ShooterWordReview,
  TOTAL_CAMPAIGN_WORDS,
  TOTAL_SHOOTER_STAGES,
} from "@/types/monsterShooter";
import {
  buildShooterWordPrompt,
  isShooterAnswerCorrect,
  loadShooterHistory,
  mergeShooterHistory,
  sampleStageWords,
  saveShooterHistoryRecord,
  writeShooterHistoryCache,
} from "@/lib/monsterShooter";
import {
  loadMonsterShooterHistoryFromServer,
  saveMonsterShooterRunToServer,
} from "@/lib/syncService";
import { generateBattleWordsForRoom } from "@/lib/battleApi";
import { getCurriculumRepository } from "@/lib/repositories";
import { fetchHiddenCurriculumsFromServer } from "@/hooks/useHiddenCurriculums";
import { CurriculumBook } from "@/lib/repositories/types";
import { useNotebooks } from "@/hooks/useNotebooks";
import { shooterAudio } from "@/lib/shooterAudio";
import { formatDurationSec } from "@/lib/battleClient";
import MonsterShooterCanvas, {
  ShooterActionEvent,
} from "@/components/shooter/MonsterShooterCanvas";
import JapaneseSlotInput from "@/components/battle/JapaneseSlotInput";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshIcon,
  TargetIcon,
  VolumeIcon,
} from "@/components/NavIcons";

import arenaBgImg from "@/assets/images/game_cover_monster_shooter_1797680700409.jpg";
import mikoDefenderImg from "@/assets/images/shooter_miko_defender_1797680863964.jpg";
import yokaiBossImg from "@/assets/images/shooter_yokai_boss_1797680865000.jpg";

type GamePhase = "lobby" | "playing" | "stage_clear" | "victory" | "gameover";
type LobbySheet = "none" | "roadmap" | "history";

const WRONG_DAMAGE = 10;
const BREACH_DAMAGE = 15;
const SKIP_DAMAGE = 10;
const STAGE_CLEAR_HEAL = 25;

const LEVEL_OPTIONS: Array<{ value: BattleLevel; short: string; desc: string }> = [
  { value: "N5", short: "N5", desc: "Cơ bản" },
  { value: "N4", short: "N4", desc: "Đời sống" },
  { value: "N3", short: "N3", desc: "Trung cấp" },
  { value: "N2", short: "N2", desc: "Cao thủ" },
  { value: "ALL", short: "Tổng hợp", desc: "N5–N2" },
];

const BASIC_TOPIC_OPTIONS = [
  {
    id: "daily-life",
    name: "Giao tiếp & Đời sống",
    desc: "Gia đình, chào hỏi, sinh hoạt",
  },
  {
    id: "work-office",
    name: "Công việc & Công sở",
    desc: "Văn phòng, họp hành, nghề nghiệp",
  },
  {
    id: "travel-food",
    name: "Du lịch & Ẩm thực",
    desc: "Đi lại, nhà hàng, món ăn",
  },
] as const;

const HP_PRESETS = [100, 150, 200, 300] as const;

function pickRandomLane(lastLane: ShooterLane | null): ShooterLane {
  const lanes: ShooterLane[] = [0, 1, 2];
  if (lastLane !== null && Math.random() < 0.8) {
    const others = lanes.filter((l) => l !== lastLane);
    return others[Math.floor(Math.random() * others.length)];
  }
  return lanes[Math.floor(Math.random() * lanes.length)];
}

function normalizeToBattleWords(
  vocabList: Vocabulary[],
  meta: { level: string; topicId: string; topicName: string }
): BattleWord[] {
  const seen = new Set<string>();
  const result: BattleWord[] = [];

  for (const v of vocabList) {
    const meaning = (v.meaning || "").trim();
    const rawKanji = (v.kanji || "").trim();
    const rawHira = (v.hiragana || "").trim();
    if (!meaning || (!rawKanji && !rawHira)) continue;

    const kanji = rawKanji || rawHira;
    const hiragana = rawHira || rawKanji;
    const dedupKey = `${kanji}::${hiragana}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    result.push({
      id: v.id || `shooter-${result.length}-${Date.now()}`,
      kanji,
      hiragana,
      meaning,
      level: meta.level,
      topicId: meta.topicId,
      topicName: meta.topicName,
      phonetic: v.phonetic,
    });
  }

  return result;
}

function toBattleLevel(raw?: string): BattleLevel {
  const up = (raw || "").toUpperCase();
  if (up === "N5" || up === "N4" || up === "N3" || up === "N2") return up;
  return "ALL";
}

function MonsterShooterContent() {
  const { user } = useAuth();
  const { notebooks } = useNotebooks();
  const userKey = user?.username || "guest";

  // Lobby & Inline Setup states (Kyoto Dojo style matching Shiritori)
  const [phase, setPhase] = useState<GamePhase>("lobby");
  const [activeSheet, setActiveSheet] = useState<LobbySheet>("none");
  const [history, setHistory] = useState<ShooterRunRecord[]>([]);

  // Inline campaign builder states
  const [roomName, setRoomName] = useState("");
  const [sourceMode, setSourceMode] = useState<ShooterSourceMode>("ai");
  const [level, setLevel] = useState<BattleLevel>("N5");
  const [selectedPresetId, setSelectedPresetId] = useState<string>(BASIC_TOPIC_OPTIONS[0].id);
  const [customTopic, setCustomTopic] = useState<string>("");
  const [curriculumBooks, setCurriculumBooks] = useState<CurriculumBook[]>([]);
  const [loadingCurriculums, setLoadingCurriculums] = useState(false);
  const [selectedBookId, setSelectedBookId] = useState<string>("");
  const [selectedLessonId, setSelectedLessonId] = useState<string>("all");
  const [selectedNotebookId, setSelectedNotebookId] = useState<string>("all");
  const [maxHp, setMaxHp] = useState<number>(150);
  const [answerMode, setAnswerMode] = useState<BattleAnswerMode>("quiz");
  const [startingCampaign, setStartingCampaign] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  // Image fallback states
  const [bgFailed, setBgFailed] = useState(false);
  const [mikoFailed, setMikoFailed] = useState(false);
  const [yokaiFailed, setYokaiFailed] = useState(false);

  // Active campaign config & continuous wave states
  const [config, setConfig] = useState<ShooterRoomConfig | null>(null);
  const [stageIndex, setStageIndex] = useState(0);
  const [stageWords, setStageWords] = useState<BattleWord[]>([]);
  const [activeMonsters, setActiveMonsters] = useState<ActiveMonster[]>([]);
  const [lockedMonsterUid, setLockedMonsterUid] = useState<string | null>(null);
  const [resolvedCount, setResolvedCount] = useState(0);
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
    answerReveal?: {
      meaning: string;
      kanji: string;
      hiragana: string;
    };
  } | null>(null);

  const [hudInsets, setHudInsets] = useState<{ top: number; bottom: number }>({
    top: 0,
    bottom: 0,
  });
  const [mobileVisualHeight, setMobileVisualHeight] = useState<number | null>(null);

  const loadedCurriculumsRef = useRef(false);
  const arenaContainerRef = useRef<HTMLDivElement | null>(null);
  const topHudRef = useRef<HTMLDivElement | null>(null);
  const bottomPanelRef = useRef<HTMLDivElement | null>(null);
  const usedWordKeysRef = useRef<Set<string>>(new Set());
  const prefetchedNextWordsRef = useRef<{ stage: number; words: BattleWord[] } | null>(null);
  const prefetchInFlightRef = useRef<number | null>(null);
  const runStartTimeRef = useRef<number>(Date.now());
  const actionSeqRef = useRef<number>(0);
  const savedRunRef = useRef<boolean>(false);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Wave spawner refs
  const stageWordsRef = useRef<BattleWord[]>([]);
  const nextSpawnIdxRef = useRef<number>(0);
  const lastSpawnAtRef = useRef<number>(0);
  const lastLaneRef = useRef<ShooterLane | null>(null);
  const activeMonstersRef = useRef<ActiveMonster[]>([]);
  const resolvedCountRef = useRef<number>(0);
  const hpRef = useRef<number>(150);
  const scoreRef = useRef<number>(0);
  const killsRef = useRef<number>(0);
  const wrongCountRef = useRef<number>(0);
  const maxComboRef = useRef<number>(0);
  const promptCacheRef = useRef<Map<string, BattleWordPrompt>>(new Map());

  activeMonstersRef.current = activeMonsters;
  stageWordsRef.current = stageWords;
  hpRef.current = hp;
  scoreRef.current = score;
  killsRef.current = kills;
  wrongCountRef.current = wrongCount;
  maxComboRef.current = maxCombo;

  // Load history for current user
  useEffect(() => {
    let active = true;
    const localList = loadShooterHistory(userKey);
    setHistory(localList);

    if (user) {
      loadMonsterShooterHistoryFromServer()
        .then((serverList) => {
          if (!active || !serverList) return;
          const merged = mergeShooterHistory(
            serverList as ShooterRunRecord[],
            loadShooterHistory(userKey)
          );
          writeShooterHistoryCache(merged);
          setHistory(merged);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [user, userKey]);

  // Load Japanese curriculum books when user selects Curriculum source
  useEffect(() => {
    if (sourceMode !== "curriculum" || loadedCurriculumsRef.current) return;
    let active = true;
    setLoadingCurriculums(true);
    const repo = getCurriculumRepository();
    Promise.all([
      repo.getCurriculums("ja"),
      fetchHiddenCurriculumsFromServer(),
    ])
      .then(([groups, hiddenIds]) => {
        if (!active) return;
        const hiddenSet = new Set(hiddenIds);
        const books = groups
          .flatMap((g) => g.books || [])
          .filter(
            (b) =>
              !hiddenSet.has(b.id) &&
              b.status !== "updating" &&
              (b.lessons || []).some((l) => (l.vocabulary?.length || 0) > 0)
          );
        loadedCurriculumsRef.current = true;
        setCurriculumBooks(books);
        if (books.length > 0) {
          setSelectedBookId((prev) => prev || books[0].id);
        }
        setLoadingCurriculums(false);
      })
      .catch(() => {
        if (active) setLoadingCurriculums(false);
      });
    return () => {
      active = false;
    };
  }, [sourceMode]);

  const jaNotebooks = useMemo(() => {
    return notebooks.filter(
      (nb) => (!nb.lang || nb.lang === "ja") && (nb.vocabulary?.length || 0) > 0
    );
  }, [notebooks]);

  useEffect(() => {
    if (
      selectedNotebookId !== "all" &&
      !jaNotebooks.some((nb) => nb.id === selectedNotebookId)
    ) {
      setSelectedNotebookId(jaNotebooks.length === 1 ? jaNotebooks[0].id : "all");
    }
  }, [jaNotebooks, selectedNotebookId]);

  const selectedBook = useMemo(
    () => curriculumBooks.find((b) => b.id === selectedBookId) || curriculumBooks[0] || null,
    [curriculumBooks, selectedBookId]
  );

  const selectedBookLessons = useMemo(
    () => (selectedBook?.lessons || []).filter((l) => (l.vocabulary?.length || 0) > 0),
    [selectedBook]
  );

  const curriculumVocabPool = useMemo(() => {
    if (!selectedBook) return [];
    if (selectedLessonId === "all") {
      return selectedBookLessons.flatMap((l) => l.vocabulary || []);
    }
    const lesson = selectedBookLessons.find((l) => l.id === selectedLessonId);
    return lesson?.vocabulary || [];
  }, [selectedBook, selectedBookLessons, selectedLessonId]);

  const notebookVocabPool = useMemo(() => {
    if (selectedNotebookId === "all") {
      return jaNotebooks.flatMap((nb) => nb.vocabulary || []);
    }
    const nb = jaNotebooks.find((n) => n.id === selectedNotebookId);
    return nb?.vocabulary || [];
  }, [jaNotebooks, selectedNotebookId]);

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

  // Lock background page scrolling on mobile while inside the immersive active arena
  useEffect(() => {
    if (phase === "lobby" || !config) return;
    const prevOverflow = document.body.style.overflow;
    const syncBodyLock = () => {
      if (window.innerWidth < 768) {
        document.body.style.overflow = "hidden";
      } else {
        document.body.style.overflow = prevOverflow;
      }
    };
    syncBodyLock();
    window.addEventListener("resize", syncBodyLock);

    const vv = window.visualViewport;
    const syncVisualViewport = () => {
      if (!vv || window.innerWidth >= 768) {
        setMobileVisualHeight(null);
        return;
      }
      if (vv.height > 260 && vv.height < window.innerHeight - 60) {
        setMobileVisualHeight(Math.floor(vv.height));
      } else {
        setMobileVisualHeight(null);
      }
    };
    syncVisualViewport();
    vv?.addEventListener("resize", syncVisualViewport);

    return () => {
      window.removeEventListener("resize", syncBodyLock);
      vv?.removeEventListener("resize", syncVisualViewport);
      setMobileVisualHeight(null);
      document.body.style.overflow = prevOverflow;
    };
  }, [phase, config]);

  // Dynamically measure top HUD & bottom input panel heights
  useEffect(() => {
    if (phase === "lobby" || !config) return;
    const updateInsets = () => {
      const topH = Math.ceil(topHudRef.current?.getBoundingClientRect().height || 0);
      const bottomH = Math.ceil(bottomPanelRef.current?.getBoundingClientRect().height || 0);
      setHudInsets((prev) =>
        prev.top === topH && prev.bottom === bottomH ? prev : { top: topH, bottom: bottomH }
      );
    };
    updateInsets();
    const ro = new ResizeObserver(updateInsets);
    if (topHudRef.current) ro.observe(topHudRef.current);
    if (bottomPanelRef.current) ro.observe(bottomPanelRef.current);
    window.addEventListener("resize", updateInsets);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", updateInsets);
    };
  }, [phase, config, lockedMonsterUid, combo]);

  const currentStageConfig = SHOOTER_STAGES[stageIndex] || SHOOTER_STAGES[0];

  const lockedMonster = useMemo(() => {
    if (activeMonsters.length === 0) return null;
    if (lockedMonsterUid) {
      const found = activeMonsters.find((m) => m.uid === lockedMonsterUid);
      if (found) return found;
    }
    return activeMonsters[0];
  }, [activeMonsters, lockedMonsterUid]);

  useEffect(() => {
    if (lockedMonster && lockedMonster.uid !== lockedMonsterUid) {
      setLockedMonsterUid(lockedMonster.uid);
    } else if (!lockedMonster && lockedMonsterUid !== null) {
      setLockedMonsterUid(null);
    }
  }, [lockedMonster, lockedMonsterUid]);

  const distractorPool = useMemo(() => {
    const combined: BattleWord[] = [];
    if (stageWords.length > 0) combined.push(...stageWords);
    if (config?.initialPool?.length) combined.push(...config.initialPool);
    return combined;
  }, [stageWords, config]);

  const currentWordPrompt = useMemo(() => {
    if (!lockedMonster || !config) return null;
    const cached = promptCacheRef.current.get(lockedMonster.uid);
    if (cached) return cached;
    const built = buildShooterWordPrompt(
      lockedMonster.word,
      lockedMonster.wordNumber - 1,
      stageWords.length,
      config.answerMode,
      distractorPool
    );
    promptCacheRef.current.set(lockedMonster.uid, built);
    return built;
  }, [lockedMonster, config, stageWords.length, distractorPool]);

  const showBanner = useCallback(
    (
      type: "hit" | "miss" | "breach" | "skip",
      text: string,
      answerReveal?: { meaning: string; kanji: string; hiragana: string }
    ) => {
      setFeedbackBanner({ type, text, answerReveal });
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      const durationMs = answerReveal ? 4500 : 2400;
      feedbackTimerRef.current = setTimeout(() => {
        setFeedbackBanner(null);
      }, durationMs);
    },
    []
  );

  const emitAction = useCallback((ev: Omit<ShooterActionEvent, "seq">) => {
    actionSeqRef.current += 1;
    setActionEvent({ ...ev, seq: actionSeqRef.current });
  }, []);

  const spawnNextMonster = useCallback((stageNum: number): ActiveMonster | null => {
    const words = stageWordsRef.current;
    const idx = nextSpawnIdxRef.current;
    if (idx >= words.length) return null;

    const lane = pickRandomLane(lastLaneRef.current);
    lastLaneRef.current = lane;
    nextSpawnIdxRef.current = idx + 1;
    lastSpawnAtRef.current = Date.now();

    const monster: ActiveMonster = {
      uid: `m-s${stageNum}-${idx}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      word: words[idx],
      wordNumber: idx + 1,
      lane,
      progress: 0,
      spawnedAt: Date.now(),
    };

    setActiveMonsters((prev) => [...prev, monster]);
    return monster;
  }, []);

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
        wordCount: Math.min(100, needed + 2),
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

  // Continuous wave spawner loop
  useEffect(() => {
    if (phase !== "playing" || isPaused || showExitConfirm) return;

    const intervalMs = currentStageConfig.spawnIntervalSec * 1000;
    const maxConcurrent = currentStageConfig.maxConcurrent;
    const stageNum = currentStageConfig.stage;

    const timer = setInterval(() => {
      const words = stageWordsRef.current;
      if (nextSpawnIdxRef.current >= words.length) return;

      const currentCount = activeMonstersRef.current.length;
      const elapsed = Date.now() - lastSpawnAtRef.current;

      if (currentCount === 0 || (currentCount < maxConcurrent && elapsed >= intervalMs)) {
        spawnNextMonster(stageNum);
      }
    }, 320);

    return () => clearInterval(timer);
  }, [phase, isPaused, showExitConfirm, currentStageConfig, spawnNextMonster]);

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

      if (user) {
        saveMonsterShooterRunToServer(record as unknown as Record<string, unknown>)
          .then((res) => {
            if (res.success && Array.isArray(res.data)) {
              const merged = mergeShooterHistory(
                res.data as ShooterRunRecord[],
                loadShooterHistory(userKey)
              );
              writeShooterHistoryCache(merged);
              setHistory(merged);
            }
          })
          .catch(() => {});
      }
    },
    [config, user, userKey]
  );

  const beginStageWave = useCallback((words: BattleWord[], stageIdx: number) => {
    promptCacheRef.current.clear();
    stageWordsRef.current = words;
    nextSpawnIdxRef.current = 0;
    resolvedCountRef.current = 0;
    lastLaneRef.current = null;
    lastSpawnAtRef.current = Date.now();

    const firstLane = pickRandomLane(null);
    lastLaneRef.current = firstLane;
    const firstMonster: ActiveMonster = {
      uid: `m-s${stageIdx + 1}-0-${Date.now()}`,
      word: words[0],
      wordNumber: 1,
      lane: firstLane,
      progress: 0,
      spawnedAt: Date.now(),
    };
    nextSpawnIdxRef.current = 1;

    setStageIndex(stageIdx);
    setStageWords(words);
    setResolvedCount(0);
    setActiveMonsters([firstMonster]);
    setLockedMonsterUid(firstMonster.uid);
    setStageKills(0);
    setStageWrong(0);
    setStageReviews([]);
    setIsPaused(false);
    setPhase("playing");
  }, []);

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
      setHp(newConfig.maxHp);
      setScore(0);
      setCombo(0);
      setMaxCombo(0);
      setKills(0);
      setWrongCount(0);
      setWordReviews([]);
      setNextStageError(null);
      setActiveSheet("none");

      beginStageWave(firstWords, 0);
      prefetchNextAiStage(newConfig, 1);
    },
    [beginStageWave, prefetchNextAiStage]
  );

  // Resolved setup metadata for inline builder
  const trimmedCustom = customTopic.trim();
  const activePreset =
    BASIC_TOPIC_OPTIONS.find((t) => t.id === selectedPresetId) || BASIC_TOPIC_OPTIONS[0];

  let resolvedLevel: BattleLevel = level;
  let resolvedTopicId = trimmedCustom ? "custom" : activePreset.id;
  let resolvedTopicName = trimmedCustom || activePreset.name;

  if (sourceMode === "curriculum" && selectedBook) {
    resolvedLevel = toBattleLevel(selectedBook.level);
    const chosenLesson =
      selectedLessonId !== "all"
        ? selectedBookLessons.find((l) => l.id === selectedLessonId)
        : null;
    resolvedTopicId = chosenLesson
      ? `curriculum:${selectedBook.id}:${chosenLesson.id}`
      : `curriculum:${selectedBook.id}`;
    resolvedTopicName = chosenLesson
      ? `${selectedBook.name} · ${chosenLesson.name}`
      : selectedBook.name;
  } else if (sourceMode === "notebook") {
    resolvedLevel = "ALL";
    const chosenNb =
      selectedNotebookId !== "all"
        ? jaNotebooks.find((n) => n.id === selectedNotebookId)
        : null;
    resolvedTopicId = chosenNb ? `notebook:${chosenNb.id}` : "notebook:all";
    resolvedTopicName = chosenNb
      ? `Sổ tay: ${chosenNb.name}`
      : "Tất cả sổ tay Tiếng Nhật";
  }

  // Launch campaign directly from inline Kyoto Setup card
  const handleStartFromSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (startingCampaign) return;
    setSetupError(null);
    setStartingCampaign(true);

    try {
      const clampedHp = Math.max(20, Math.min(1000, Number(maxHp) || 150));
      let initialPool: BattleWord[] = [];
      let finalTopicName = resolvedTopicName;

      if (sourceMode === "ai") {
        const stage1Count = SHOOTER_STAGES[0].wordCount;
        const generated = await generateBattleWordsForRoom({
          level: resolvedLevel,
          topicId: resolvedTopicId,
          topicName: resolvedTopicName,
          wordCount: stage1Count + 4,
          scriptMode: "auto",
        });
        if (!generated.words || generated.words.length < 4) {
          setSetupError("Không thể sinh bộ từ vựng cho Màn 1. Vui lòng thử lại.");
          setStartingCampaign(false);
          return;
        }
        initialPool = generated.words;
        finalTopicName = generated.topicName;
      } else if (sourceMode === "curriculum") {
        const normalized = normalizeToBattleWords(curriculumVocabPool, {
          level: resolvedLevel,
          topicId: resolvedTopicId,
          topicName: resolvedTopicName,
        });
        if (normalized.length < 4) {
          setSetupError("Giáo trình hoặc bài học đã chọn cần ít nhất 4 từ vựng hợp lệ để bắt đầu.");
          setStartingCampaign(false);
          return;
        }
        initialPool = normalized;
      } else {
        const normalized = normalizeToBattleWords(notebookVocabPool, {
          level: "ALL",
          topicId: resolvedTopicId,
          topicName: resolvedTopicName,
        });
        if (normalized.length < 4) {
          setSetupError("Sổ tay đã chọn cần ít nhất 4 từ vựng hợp lệ để bắt đầu.");
          setStartingCampaign(false);
          return;
        }
        initialPool = normalized;
      }

      const finalRoomName =
        roomName.trim() || `Chiến dịch ${resolvedLevel} · ${finalTopicName}`;

      startCampaign({
        roomName: finalRoomName,
        sourceMode,
        level: resolvedLevel,
        topicId: resolvedTopicId,
        topicName: finalTopicName,
        maxHp: clampedHp,
        answerMode,
        initialPool,
      });
      setStartingCampaign(false);
    } catch {
      setSetupError("Có lỗi xảy ra khi khởi tạo màn chơi. Vui lòng thử lại.");
      setStartingCampaign(false);
    }
  };

  const checkPostResolution = useCallback(
    (
      nextHp: number,
      nextResolved: number,
      nextScore: number,
      nextKills: number,
      nextWrong: number,
      nextMaxCombo: number,
      remainingCountOnField: number
    ) => {
      if (nextHp <= 0) {
        shooterAudio.playGameOver();
        setActiveMonsters([]);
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

      if (nextResolved >= stageWordsRef.current.length) {
        shooterAudio.playStageClear();
        setActiveMonsters([]);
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
          if (config) {
            setHp(Math.min(config.maxHp, nextHp + STAGE_CLEAR_HEAL));
            prefetchNextAiStage(config, stageIndex + 1);
          }
          setPhase("stage_clear");
        }
        return;
      }

      if (remainingCountOnField === 0 && nextSpawnIdxRef.current < stageWordsRef.current.length) {
        const spawned = spawnNextMonster(stageIndex + 1);
        if (spawned) {
          setLockedMonsterUid(spawned.uid);
        }
      }
    },
    [stageIndex, config, finalizeRun, prefetchNextAiStage, spawnNextMonster]
  );

  const handleSubmitAnswer = useCallback(
    async (answer: string): Promise<boolean> => {
      if (phase !== "playing" || isPaused || !lockedMonster || !config) return false;

      const target = lockedMonster;
      const correct = isShooterAnswerCorrect(answer, target.word);

      if (correct) {
        const nextCombo = combo + 1;
        const nextMaxCombo = Math.max(maxComboRef.current, nextCombo);
        const isCrit = nextCombo >= 3;
        const points = 100 + Math.min(nextCombo, 10) * 20 + stageIndex * 15;
        const nextScore = scoreRef.current + points;
        const nextKills = killsRef.current + 1;
        const nextResolved = resolvedCountRef.current + 1;
        resolvedCountRef.current = nextResolved;

        shooterAudio.playLaserShoot(isCrit);
        setCombo(nextCombo);
        setMaxCombo(nextMaxCombo);
        setScore(nextScore);
        setKills(nextKills);
        setResolvedCount(nextResolved);
        setStageKills((k) => k + 1);

        const reviewItem: ShooterWordReview = {
          kanji: target.word.kanji,
          hiragana: target.word.hiragana,
          meaning: target.word.meaning,
          status: "correct",
          stage: stageIndex + 1,
        };
        setWordReviews((prev) => [...prev, reviewItem]);
        setStageReviews((prev) => [...prev, reviewItem]);

        emitAction({
          type: "shoot_hit",
          targetUid: target.uid,
          lane: target.lane,
          isCrit,
          damageText: isCrit ? `CRIT +${points}!` : `+${points}`,
        });

        const remaining = activeMonstersRef.current.filter((m) => m.uid !== target.uid);
        promptCacheRef.current.delete(target.uid);
        setActiveMonsters(remaining);
        setLockedMonsterUid(remaining[0]?.uid ?? null);

        const jpLabel =
          target.word.kanji && target.word.kanji !== target.word.hiragana
            ? `${target.word.kanji} (${target.word.hiragana})`
            : target.word.hiragana;
        showBanner("hit", `Hàng ${target.lane + 1} · Tiêu diệt ${jpLabel} — ${target.word.meaning}`);

        checkPostResolution(
          hpRef.current,
          nextResolved,
          nextScore,
          nextKills,
          wrongCountRef.current,
          nextMaxCombo,
          remaining.length
        );
        return true;
      }

      shooterAudio.playPlayerHit();
      const nextHp = Math.max(0, hpRef.current - WRONG_DAMAGE);
      const nextWrong = wrongCountRef.current + 1;
      setHp(nextHp);
      setCombo(0);
      setWrongCount(nextWrong);
      setStageWrong((w) => w + 1);

      emitAction({
        type: "shoot_miss",
        targetUid: target.uid,
        lane: target.lane,
        damageText: `-${WRONG_DAMAGE} HP`,
      });
      showBanner("miss", `Bắn trượt! Quái Hàng ${target.lane + 1} phản đòn -${WRONG_DAMAGE} HP`);

      if (nextHp <= 0) {
        shooterAudio.playGameOver();
        setActiveMonsters([]);
        setPhase("gameover");
        finalizeRun("gameover", {
          stageReached: stageIndex + 1,
          scoreVal: scoreRef.current,
          killsVal: killsRef.current,
          wrongVal: nextWrong,
          maxComboVal: maxComboRef.current,
        });
      }
      return false;
    },
    [
      phase,
      isPaused,
      lockedMonster,
      config,
      combo,
      stageIndex,
      emitAction,
      showBanner,
      checkPostResolution,
      finalizeRun,
    ]
  );

  const handleMonsterBreach = useCallback(
    (monsterUid: string) => {
      if (phase !== "playing" || isPaused) return;
      const target = activeMonstersRef.current.find((m) => m.uid === monsterUid);
      if (!target) return;

      shooterAudio.playPlayerHit();
      const nextHp = Math.max(0, hpRef.current - BREACH_DAMAGE);
      const nextWrong = wrongCountRef.current + 1;
      const nextResolved = resolvedCountRef.current + 1;
      resolvedCountRef.current = nextResolved;

      setHp(nextHp);
      setCombo(0);
      setWrongCount(nextWrong);
      setResolvedCount(nextResolved);
      setStageWrong((w) => w + 1);

      const reviewItem: ShooterWordReview = {
        kanji: target.word.kanji,
        hiragana: target.word.hiragana,
        meaning: target.word.meaning,
        status: "missed",
        stage: stageIndex + 1,
      };
      setWordReviews((prev) => [...prev, reviewItem]);
      setStageReviews((prev) => [...prev, reviewItem]);

      emitAction({
        type: "monster_breach",
        targetUid: target.uid,
        lane: target.lane,
        damageText: `-${BREACH_DAMAGE} HP`,
      });

      const remaining = activeMonstersRef.current.filter((m) => m.uid !== target.uid);
      promptCacheRef.current.delete(target.uid);
      setActiveMonsters(remaining);
      if (lockedMonsterUid === target.uid) {
        setLockedMonsterUid(remaining[0]?.uid ?? null);
      }

      showBanner(
        "breach",
        `Mất lượt (-${BREACH_DAMAGE} HP) · Quái lọt chiến tuyến`,
        {
          meaning: target.word.meaning,
          kanji: target.word.kanji,
          hiragana: target.word.hiragana,
        }
      );

      checkPostResolution(
        nextHp,
        nextResolved,
        scoreRef.current,
        killsRef.current,
        nextWrong,
        maxComboRef.current,
        remaining.length
      );
    },
    [
      phase,
      isPaused,
      stageIndex,
      lockedMonsterUid,
      emitAction,
      showBanner,
      checkPostResolution,
    ]
  );

  const handleSkipWord = useCallback(() => {
    if (phase !== "playing" || isPaused || !lockedMonster) return;
    const target = lockedMonster;

    shooterAudio.playPlayerHit();
    const nextHp = Math.max(0, hpRef.current - SKIP_DAMAGE);
    const nextWrong = wrongCountRef.current + 1;
    const nextResolved = resolvedCountRef.current + 1;
    resolvedCountRef.current = nextResolved;

    setHp(nextHp);
    setCombo(0);
    setWrongCount(nextWrong);
    setResolvedCount(nextResolved);
    setStageWrong((w) => w + 1);

    const reviewItem: ShooterWordReview = {
      kanji: target.word.kanji,
      hiragana: target.word.hiragana,
      meaning: target.word.meaning,
      status: "skipped",
      stage: stageIndex + 1,
    };
    setWordReviews((prev) => [...prev, reviewItem]);
    setStageReviews((prev) => [...prev, reviewItem]);

    emitAction({
      type: "skip",
      targetUid: target.uid,
      lane: target.lane,
      damageText: `-${SKIP_DAMAGE} HP`,
    });

    const remaining = activeMonstersRef.current.filter((m) => m.uid !== target.uid);
    promptCacheRef.current.delete(target.uid);
    setActiveMonsters(remaining);
    setLockedMonsterUid(remaining[0]?.uid ?? null);

    showBanner("skip", `Bỏ qua (-${SKIP_DAMAGE} HP)`, {
      meaning: target.word.meaning,
      kanji: target.word.kanji,
      hiragana: target.word.hiragana,
    });

    checkPostResolution(
      nextHp,
      nextResolved,
      scoreRef.current,
      killsRef.current,
      nextWrong,
      maxComboRef.current,
      remaining.length
    );
  }, [
    phase,
    isPaused,
    lockedMonster,
    stageIndex,
    emitAction,
    showBanner,
    checkPostResolution,
  ]);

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
            wordCount: Math.min(100, neededCount + 2),
            scriptMode: "auto",
          });
          if (generated.words && generated.words.length >= 4) {
            nextWords = sampleStageWords(
              generated.words,
              neededCount,
              usedWordKeysRef.current
            );
          } else {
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

    beginStageWave(nextWords, nextStageIdx);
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
      // ignore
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
    setActiveMonsters([]);
    setPhase("lobby");
  };

  const lobbyStats = useMemo(() => {
    const bestScore = history.reduce((m, r) => Math.max(m, r.score), 0);
    const bestStage = history.reduce((m, r) => Math.max(m, r.maxStageReached), 0);
    const totalKills = history.reduce((s, r) => s + r.kills, 0);
    return { bestScore, bestStage, totalKills, runs: history.length };
  }, [history]);

  // =========================================================================
  // PHASE 1: KYOTO DOJO LOBBY & INLINE CAMPAIGN SETUP (MATCHING SHIRITORI UI)
  // =========================================================================
  if (phase === "lobby" || !config) {
    return (
      <div className="min-h-[calc(100dvh-112px)] md:min-h-screen bg-[#F4F2EC] text-[#111827] px-3 py-3 sm:px-6 sm:py-6 lg:px-8 pb-20">
        <div className="w-full space-y-3 sm:space-y-5">
          {/* Illustrated Kyoto Shrine Defense Banner */}
          <section className="relative rounded-2xl sm:rounded-3xl overflow-hidden border-2 border-[#7C5A2B]/60 bg-[#12192B] text-[#FFFBF2] shadow-xl">
            {!bgFailed && (
              <img
                src={arenaBgImg.src}
                alt="Trận địa Bắn Quái Vật phong cách đền thần Nhật Bản"
                referrerPolicy="no-referrer"
                onError={() => setBgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover opacity-55"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-[#0F1525]/92 via-[#0F1525]/78 to-[#0F1525]/90" />

            <div className="relative p-4 sm:p-6 lg:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5 sm:space-y-2.5 max-w-xl">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <Link
                    href="/entertainment"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-[#FFFBF2] transition-colors whitespace-nowrap shrink-0"
                  >
                    <ChevronLeftIcon className="w-3.5 h-3.5" />
                    <span>Quay lại Giải trí</span>
                  </Link>
                  <div className="flex items-center gap-2 text-[11px] sm:text-xs font-semibold text-[#FDE68A]">
                    <TargetIcon className="w-4 h-4" />
                    <span>Chiến dịch 10 màn</span>
                    <span aria-hidden="true">·</span>
                    <span>3 hàng liên tục</span>
                  </div>
                </div>

                <h1 className="text-xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
                  Bắn Quái Vật <span className="text-[#FDE68A]">妖怪ハンター</span>
                </h1>

                <p className="text-xs sm:text-sm text-[#E2E8F0] leading-relaxed hidden sm:block">
                  Phòng thủ 3 hàng chiến tuyến qua 10 màn từ vựng tăng dần độ khó (20 → 65 từ/màn). Chọn nguồn từ AI, Giáo trình JLPT hoặc Sổ tay để bắn hạ yêu quái trước khi chúng áp sát!
                </p>

                {/* Unboxed tabular stats strip */}
                <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] sm:text-xs text-[#CBD5E1] tabular-nums">
                  <span>
                    Điểm cao: <strong className="text-[#FDE68A] font-extrabold">{lobbyStats.bestScore.toLocaleString()}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Màn cao nhất: <strong className="text-white font-extrabold">{lobbyStats.bestStage}/{TOTAL_SHOOTER_STAGES}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Đã diệt: <strong className="text-white font-extrabold">{lobbyStats.totalKills.toLocaleString()} quái</strong>
                  </span>
                </div>
              </div>

              {/* Duel Portraits Face-Off: Miko Defender vs Oni Yokai */}
              <div className="flex items-center justify-center md:justify-end gap-3 sm:gap-4 shrink-0">
                <div className="flex items-center gap-2 sm:flex-col sm:gap-1.5">
                  <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-[#E11D48] bg-[#2D1420] shadow-lg shrink-0">
                    {!mikoFailed ? (
                      <img
                        src={mikoDefenderImg.src}
                        alt="Miko Thủ Thành"
                        referrerPolicy="no-referrer"
                        onError={() => setMikoFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-sm font-bold text-white">
                        Bạn
                      </div>
                    )}
                  </div>
                  <div className="text-left sm:text-center">
                    <div className="text-xs font-extrabold text-white">Miko Thủ Thành</div>
                    <div className="text-[10px] text-[#CBD5E1] tabular-nums">{maxHp} HP</div>
                  </div>
                </div>

                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#C81E45] border-2 border-[#FDE68A] flex items-center justify-center font-extrabold text-xs sm:text-sm text-white shadow-md shrink-0">
                  VS
                </div>

                <div className="flex items-center gap-2 sm:flex-col sm:gap-1.5">
                  <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-[#D4A65A] bg-[#1B243B] shadow-lg shrink-0">
                    {!yokaiFailed ? (
                      <img
                        src={yokaiBossImg.src}
                        alt="Quân đoàn Yêu Quái 10 màn"
                        referrerPolicy="no-referrer"
                        onError={() => setYokaiFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-sm font-bold text-[#FDE68A]">
                        Boss
                      </div>
                    )}
                  </div>
                  <div className="text-left sm:text-center">
                    <div className="text-xs font-extrabold text-[#FDE68A]">10 Màn Yêu Quái</div>
                    <div className="text-[10px] text-[#CBD5E1] tabular-nums">{TOTAL_CAMPAIGN_WORDS} từ</div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Main Setup Grid (8/4 Split matching Shiritori) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
            {/* Inline Kyoto Washi Setup Card */}
            <form
              onSubmit={handleStartFromSetup}
              className="lg:col-span-8 bg-[#FFFBF2] rounded-2xl border-2 border-[#DFD2B5] p-4 sm:p-6 space-y-4 shadow-sm"
            >
              {/* Source Mode Header + Mobile Quick Sheet Triggers */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#1F2937]">
                    Nguồn từ vựng chiến dịch
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-semibold text-[#6B7280] hidden sm:inline tabular-nums">
                      {sourceMode === "ai"
                        ? "AI sinh ngẫu nhiên từng màn"
                        : sourceMode === "curriculum"
                        ? `${curriculumVocabPool.length} từ khả dụng`
                        : `${notebookVocabPool.length} từ khả dụng`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveSheet("roadmap")}
                      className="lg:hidden text-xs font-bold text-[#C81E45] underline underline-offset-4 cursor-pointer"
                    >
                      10 màn
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSheet("history")}
                      className="lg:hidden text-xs font-bold text-[#1F2937] underline underline-offset-4 cursor-pointer tabular-nums"
                    >
                      Lịch sử ({history.length})
                    </button>
                  </div>
                </div>

                {/* 3-Tab Segmented Control (Shiritori Dark-Indigo/Gold Style) */}
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#EFE7D6] rounded-xl">
                  {(
                    [
                      { id: "ai", label: "Chủ đề AI" },
                      { id: "curriculum", label: "Giáo trình" },
                      { id: "notebook", label: "Sổ tay" },
                    ] as Array<{ id: ShooterSourceMode; label: string }>
                  ).map((tab) => {
                    const active = sourceMode === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setSourceMode(tab.id);
                          setSetupError(null);
                        }}
                        className={`min-h-[40px] px-2 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                            : "text-[#4B5563] hover:text-[#111827]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SOURCE 1: AI TOPICS */}
              {sourceMode === "ai" && (
                <div className="space-y-3">
                  {/* Tactile 3D Level Grid matching Shiritori */}
                  <div className="space-y-1.5">
                    <span className="block text-xs font-extrabold text-[#1F2937]">
                      Trình độ JLPT
                    </span>
                    <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                      {LEVEL_OPTIONS.map((opt) => {
                        const active = level === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setLevel(opt.value)}
                            className={`min-h-[44px] px-1.5 py-1.5 rounded-xl border-2 text-center transition-all cursor-pointer ${
                              active
                                ? "bg-[#C81E45] border-[#9F1239] text-white shadow-[0_3px_0_#7F102B]"
                                : "bg-white border-[#E5D8B8] text-[#1F2937] hover:border-[#C9A86A]"
                            }`}
                          >
                            <div className="text-xs sm:text-sm font-extrabold whitespace-nowrap">
                              {opt.short}
                            </div>
                            <div
                              className={`text-[10px] truncate ${
                                active ? "text-[#FFE4E8]" : "text-[#6B7280]"
                              }`}
                            >
                              {opt.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Topic Preset Cards + Custom Topic */}
                  <div className="space-y-2">
                    <span className="block text-xs font-extrabold text-[#1F2937]">
                      Chủ đề từ vựng
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {BASIC_TOPIC_OPTIONS.map((topic) => {
                        const isSelected = !trimmedCustom && selectedPresetId === topic.id;
                        return (
                          <button
                            key={topic.id}
                            type="button"
                            onClick={() => {
                              setSelectedPresetId(topic.id);
                              setCustomTopic("");
                            }}
                            className={`p-2.5 rounded-xl border-2 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? "bg-[#FFF1F3] border-[#C81E45]"
                                : "bg-white border-[#E5D8B8] hover:border-[#C9A86A]"
                            }`}
                          >
                            <div
                              className={`text-xs font-extrabold ${
                                isSelected ? "text-[#C81E45]" : "text-[#111827]"
                              }`}
                            >
                              {topic.name}
                            </div>
                            <div className="text-[11px] text-[#6B7280] mt-0.5 leading-snug">
                              {topic.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="relative">
                      <input
                        type="text"
                        value={customTopic}
                        onChange={(e) => setCustomTopic(e.target.value)}
                        maxLength={80}
                        placeholder="Hoặc tự nhập chủ đề bất kỳ (VD: Bóng đá, IT, Bệnh viện, Anime...)"
                        className={`w-full px-3.5 py-2.5 pr-9 rounded-xl border-2 text-xs sm:text-sm text-[#111827] placeholder-[#9CA3AF] focus:outline-none transition-colors ${
                          trimmedCustom
                            ? "bg-white border-[#C81E45]"
                            : "bg-white border-[#E5D8B8] focus:border-[#C81E45]"
                        }`}
                      />
                      {customTopic && (
                        <button
                          type="button"
                          onClick={() => setCustomTopic("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md text-[#6B7280] hover:text-[#111827] text-xs font-bold cursor-pointer"
                          title="Xóa chủ đề tự nhập"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* SOURCE 2: CURRICULUM */}
              {sourceMode === "curriculum" && (
                <div className="p-3.5 rounded-xl bg-white border-2 border-[#E5D8B8] space-y-3">
                  {loadingCurriculums ? (
                    <div className="py-4 text-center text-xs font-semibold text-[#6B7280]">
                      Đang tải danh sách giáo trình...
                    </div>
                  ) : curriculumBooks.length === 0 ? (
                    <div className="py-4 text-center text-xs font-semibold text-[#6B7280]">
                      Không tìm thấy giáo trình có từ vựng.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-extrabold text-[#4B5563]">
                          Chọn giáo trình
                        </label>
                        <select
                          value={selectedBook?.id || ""}
                          onChange={(e) => {
                            setSelectedBookId(e.target.value);
                            setSelectedLessonId("all");
                          }}
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DFD2B5] bg-[#FFFBF2] text-xs font-bold text-[#111827] focus:outline-none focus:border-[#C81E45]"
                        >
                          {curriculumBooks.map((book) => {
                            const totalV = (book.lessons || []).reduce(
                              (sum, l) => sum + (l.vocabulary?.length || 0),
                              0
                            );
                            return (
                              <option key={book.id} value={book.id}>
                                [{book.level}] {book.name} ({totalV} từ)
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-extrabold text-[#4B5563]">
                          Chọn bài học
                        </label>
                        <select
                          value={selectedLessonId}
                          onChange={(e) => setSelectedLessonId(e.target.value)}
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DFD2B5] bg-[#FFFBF2] text-xs font-bold text-[#111827] focus:outline-none focus:border-[#C81E45]"
                        >
                          <option value="all">
                            Toàn bộ giáo trình (
                            {selectedBookLessons.reduce((s, l) => s + (l.vocabulary?.length || 0), 0)} từ)
                          </option>
                          {selectedBookLessons.map((lesson) => (
                            <option key={lesson.id} value={lesson.id}>
                              {lesson.name} ({lesson.vocabulary?.length || 0} từ)
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* SOURCE 3: NOTEBOOK */}
              {sourceMode === "notebook" && (
                <div className="p-3.5 rounded-xl bg-white border-2 border-[#E5D8B8]">
                  {jaNotebooks.length === 0 ? (
                    <div className="py-3 text-center text-xs font-semibold text-[#6B7280]">
                      Bạn chưa có sổ tay Tiếng Nhật nào có từ vựng. Hãy thêm từ vào Sổ tay trước nhé!
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-extrabold text-[#4B5563]">
                        Chọn sổ tay cá nhân
                      </label>
                      <select
                        value={selectedNotebookId}
                        onChange={(e) => setSelectedNotebookId(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DFD2B5] bg-[#FFFBF2] text-xs font-bold text-[#111827] focus:outline-none focus:border-[#C81E45]"
                      >
                        {jaNotebooks.length > 1 && (
                          <option value="all">
                            Tất cả sổ tay (
                            {jaNotebooks.reduce((s, n) => s + (n.vocabulary?.length || 0), 0)} từ)
                          </option>
                        )}
                        {jaNotebooks.map((nb) => (
                          <option key={nb.id} value={nb.id}>
                            {nb.name} ({nb.vocabulary?.length || 0} từ)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* Mode + HP Row (Mirrors Shiritori's Mode + Timer Row) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <span className="block text-xs font-extrabold text-[#1F2937]">
                    Chế độ bắn quái
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EFE7D6] rounded-xl">
                    <button
                      type="button"
                      onClick={() => setAnswerMode("quiz")}
                      className={`min-h-[40px] px-2.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                        answerMode === "quiz"
                          ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                          : "text-[#4B5563] hover:text-[#111827]"
                      }`}
                    >
                      Trắc nghiệm 1–4
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnswerMode("input")}
                      className={`min-h-[40px] px-2.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                        answerMode === "input"
                          ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                          : "text-[#4B5563] hover:text-[#111827]"
                      }`}
                    >
                      Gõ ô ký tự
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#1F2937]">
                      Thanh máu phòng thủ
                    </span>
                    <span className="text-[11px] font-bold text-[#6B7280] tabular-nums">
                      {maxHp} HP
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 p-1 bg-[#EFE7D6] rounded-xl">
                    {HP_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setMaxHp(preset)}
                        className={`min-h-[40px] px-1 rounded-lg text-xs font-extrabold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                          maxHp === preset
                            ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                            : "text-[#4B5563] hover:text-[#111827]"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {setupError && (
                <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                  {setupError}
                </div>
              )}

              {/* Optional Room Name + Tactile Primary Start CTA */}
              <div className="pt-2 border-t border-[#E5D8B8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  maxLength={60}
                  placeholder={`Tên chiến dịch (mặc định: ${resolvedLevel} · ${resolvedTopicName})`}
                  className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#E5D8B8] text-xs font-semibold text-[#1F2937] placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45]"
                />

                <button
                  type="submit"
                  disabled={startingCampaign}
                  className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-60 text-white text-sm font-extrabold shadow-[0_4px_0_#7F102B] active:translate-y-[2px] active:shadow-[0_2px_0_#7F102B] transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  {startingCampaign && (
                    <span className="w-4 h-4 border-2 border-white/80 border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>
                    {startingCampaign
                      ? sourceMode === "ai"
                        ? "AI đang sinh Màn 1..."
                        : "Đang khởi tạo..."
                      : `Vào trận Màn 1 (${SHOOTER_STAGES[0].wordCount} từ)`}
                  </span>
                  {!startingCampaign && <ChevronRightIcon className="w-4 h-4" />}
                </button>
              </div>
            </form>

            {/* Desktop Aside: 10-Stage Roadmap + Recent History (Matching Shiritori Aside) */}
            <aside className="hidden lg:block lg:col-span-4 space-y-4">
              {/* 10-Stage Roadmap Card */}
              <div className="bg-[#FFFBF2] rounded-2xl border-2 border-[#DFD2B5] p-5 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-[#1F2937]">
                    Lộ trình 10 màn yêu quái
                  </h2>
                  <span className="text-[11px] font-bold text-[#C81E45] tabular-nums">
                    +{STAGE_CLEAR_HEAL} HP/màn
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {SHOOTER_STAGES.map((st) => (
                    <div
                      key={st.stage}
                      className={`rounded-xl border px-2.5 py-2 transition-colors ${
                        st.isBossStage
                          ? "bg-[#FFF1F3] border-[#FBD5DC]"
                          : "bg-white border-[#E5D8B8]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <span
                          className={`font-extrabold ${
                            st.isBossStage ? "text-[#C81E45]" : "text-[#1F2937]"
                          }`}
                        >
                          Màn {st.stage}
                        </span>
                        <span className="font-mono font-bold text-[#6B7280] tabular-nums">
                          {st.wordCount} từ
                        </span>
                      </div>
                      <div className="text-[11px] font-bold text-[#374151] truncate mt-0.5">
                        {st.monsterName}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Campaign History Card */}
              {history.length > 0 && (
                <div className="bg-[#FFFBF2] rounded-2xl border-2 border-[#DFD2B5] p-5 space-y-2.5">
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-sm font-extrabold text-[#1F2937]">
                      Chiến dịch gần đây
                    </h2>
                    <span className="text-[11px] font-semibold text-[#6B7280] tabular-nums">
                      {history.length} lượt
                    </span>
                  </div>
                  <div className="divide-y divide-[#E5D8B8]">
                    {history.slice(0, 4).map((run) => {
                      const attempts = run.kills + run.wrongCount;
                      const acc = attempts > 0 ? Math.round((run.kills / attempts) * 100) : 0;
                      return (
                        <div
                          key={run.id}
                          className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#111827] truncate">
                              {run.clearedAll
                                ? "Phá đảo 10/10"
                                : `Màn ${run.maxStageReached}/10`}{" "}
                              <span className="text-[#6B7280] font-normal">
                                · {run.roomName}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#6B7280] tabular-nums">
                              Diệt {run.kills} ({acc}%) · x{run.maxCombo} ·{" "}
                              {formatDurationSec(run.durationSec)}
                            </div>
                          </div>
                          <span className="font-extrabold text-[#C81E45] tabular-nums shrink-0">
                            {run.score.toLocaleString()}đ
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </aside>
          </div>
        </div>

        {/* MOBILE BOTTOM SHEETS (ROADMAP / HISTORY) MATCHING SHIRITORI */}
        {activeSheet !== "none" && (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end justify-center"
            onClick={() => setActiveSheet("none")}
          >
            <div
              className="w-full max-w-lg bg-[#141C30] text-[#FFFBF2] rounded-t-3xl border-t-2 border-[#D4A65A]/50 max-h-[78dvh] flex flex-col overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1.5 bg-white/25 rounded-full mx-auto mt-3 mb-2 shrink-0" />

              <div className="px-5 pb-3 border-b border-white/10 flex items-center justify-between">
                <h3 className="text-sm font-extrabold text-[#FDE68A]">
                  {activeSheet === "roadmap"
                    ? `Lộ trình 10 màn (${TOTAL_CAMPAIGN_WORDS} từ)`
                    : `Lịch sử chiến dịch (${history.length})`}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveSheet("none")}
                  className="min-h-[36px] px-3 rounded-lg bg-white/10 text-xs font-bold text-white cursor-pointer"
                >
                  Đóng
                </button>
              </div>

              <div className="p-4 overflow-y-auto space-y-2.5 pb-[max(20px,env(safe-area-inset-bottom))]">
                {activeSheet === "roadmap" && (
                  <div className="grid grid-cols-2 gap-2">
                    {SHOOTER_STAGES.map((st) => (
                      <div
                        key={st.stage}
                        className={`p-3 rounded-xl border ${
                          st.isBossStage
                            ? "bg-[#C81E45]/20 border-[#E11D48]/50"
                            : "bg-white/5 border-white/10"
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-extrabold text-[#FDE68A]">
                            Màn {st.stage}
                          </span>
                          <span className="font-mono font-bold text-white tabular-nums">
                            {st.wordCount} từ
                          </span>
                        </div>
                        <div className="text-xs font-bold text-white mt-1 truncate">
                          {st.monsterName}
                        </div>
                        <div className="text-[11px] text-[#CBD5E1] truncate">
                          {st.monsterTitle}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {activeSheet === "history" &&
                  (history.length === 0 ? (
                    <p className="text-xs text-[#CBD5E1] text-center py-6">
                      Chưa có lượt chơi nào. Chọn chủ đề và bắt đầu chinh phục 10 màn nhé!
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {history.slice(0, 10).map((run) => {
                        const attempts = run.kills + run.wrongCount;
                        const acc = attempts > 0 ? Math.round((run.kills / attempts) * 100) : 0;
                        return (
                          <div
                            key={run.id}
                            className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-white truncate">
                                {run.clearedAll
                                  ? "Phá đảo 10/10"
                                  : `Màn ${run.maxStageReached}/10`}{" "}
                                · {run.roomName}
                              </div>
                              <div className="text-[11px] text-[#CBD5E1] mt-0.5 tabular-nums">
                                Diệt {run.kills} ({acc}%) · x{run.maxCombo} ·{" "}
                                {formatDurationSec(run.durationSec)}
                              </div>
                            </div>
                            <span className="text-xs font-extrabold text-[#FDE68A] tabular-nums shrink-0">
                              {run.score.toLocaleString()}đ
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // PHASE 2: ACTIVE ARENA VIEW (KYOTO LACQUER & GOLD HUD + 3-LANE CANVAS)
  // =========================================================================
  const hpPercent = Math.max(0, Math.min(100, Math.round((hp / config.maxHp) * 100)));
  const totalAttempts = kills + wrongCount;
  const overallAccuracy = totalAttempts > 0 ? Math.round((kills / totalAttempts) * 100) : 100;
  const stageAttempts = stageKills + stageWrong;
  const stageAccuracy = stageAttempts > 0 ? Math.round((stageKills / stageAttempts) * 100) : 100;
  const nextStageConfig = SHOOTER_STAGES[stageIndex + 1] || null;
  const missedOrSkippedWords = wordReviews.filter((w) => w.status !== "correct");

  return (
    <div className="bg-[#101626] text-[#FFFBF2] md:min-h-screen">
      <div
        ref={arenaContainerRef}
        style={mobileVisualHeight ? { height: `${mobileVisualHeight}px` } : undefined}
        className={`overflow-hidden flex flex-col justify-between select-none bg-[#101626] ${
          isFullscreen
            ? "fixed inset-0 z-[115] h-[100dvh] w-full"
            : "fixed inset-0 z-[115] h-[100dvh] w-full md:relative md:inset-auto md:z-auto md:h-[calc(100dvh-64px)] md:min-h-[620px]"
        }`}
      >
        {/* Background 3-Lane Continuous Canvas */}
        <MonsterShooterCanvas
          stageConfig={currentStageConfig}
          monsters={activeMonsters}
          lockedMonsterUid={lockedMonster?.uid ?? null}
          isPlaying={phase === "playing"}
          isPaused={isPaused || showExitConfirm}
          playerHpPercent={hpPercent}
          actionEvent={actionEvent}
          topInset={hudInsets.top}
          bottomInset={hudInsets.bottom}
          onMonsterBreach={handleMonsterBreach}
          onSelectMonster={(uid) => setLockedMonsterUid(uid)}
        />

        {/* TOP HUD OVERLAY (Kyoto Indigo & Gold Bar matching Shiritori HUD) */}
        <div
          ref={topHudRef}
          className="relative z-20 px-2.5 sm:px-5 pt-[max(0.5rem,env(safe-area-inset-top))] sm:pt-3 pb-2 bg-[#0C1220]/90 backdrop-blur-md border-b border-[#D4A65A]/25 space-y-1.5 sm:space-y-0 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5"
        >
          {/* Row 1 on mobile / Left on desktop: Back + HP Bar + Mobile Quick Controls */}
          <div className="flex items-center justify-between gap-2 sm:flex-1 sm:min-w-[230px] sm:max-w-md">
            <button
              type="button"
              onClick={() => {
                if (phase === "playing" || phase === "stage_clear") {
                  setShowExitConfirm(true);
                } else {
                  exitToLobby();
                }
              }}
              title="Quay lại cài đặt"
              aria-label="Quay lại cài đặt"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/10 hover:bg-white/15 text-[#FFFBF2] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <ChevronLeftIcon className="w-4 h-4" />
            </button>

            <div className="flex-1 min-w-0 space-y-0.5 sm:space-y-1">
              <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-bold">
                <span className="text-[#FFFBF2] truncate max-w-[130px] sm:max-w-[190px]">
                  {config.roomName}
                </span>
                <span
                  className={`tabular-nums font-extrabold shrink-0 ${
                    hpPercent > 45
                      ? "text-emerald-400"
                      : hpPercent > 20
                      ? "text-[#FDE68A]"
                      : "text-red-400"
                  }`}
                >
                  HP {hp}/{config.maxHp}
                </span>
              </div>
              <div className="w-full h-2 sm:h-2.5 rounded-full bg-white/10 border border-white/15 overflow-hidden">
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

            {/* Mobile-only compact controls */}
            <div className="flex sm:hidden items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                disabled={phase !== "playing"}
                className="w-8 h-8 rounded-xl bg-white/10 text-xs font-bold text-[#FFFBF2] flex items-center justify-center cursor-pointer touch-manipulation disabled:opacity-40"
                title={isPaused ? "Tiếp tục" : "Tạm dừng"}
              >
                {isPaused ? "▶" : "⏸"}
              </button>
              <button
                type="button"
                onClick={toggleMute}
                className="w-8 h-8 rounded-xl bg-white/10 text-[#FFFBF2] flex items-center justify-center cursor-pointer touch-manipulation"
                title={muted ? "Bật âm thanh" : "Tắt âm thanh"}
              >
                <VolumeIcon className={`w-4 h-4 ${muted ? "opacity-40" : "text-[#FDE68A]"}`} />
              </button>
            </div>
          </div>

          {/* Row 2 on mobile / Center on desktop: Stage, Progress, Target & Mobile Score */}
          <div className="flex items-center justify-between gap-2 sm:justify-center">
            <div className="flex items-center gap-1.5 sm:gap-2.5 text-[11px] sm:text-xs font-extrabold tabular-nums min-w-0">
              <span className="text-[#FDE68A] whitespace-nowrap">
                Màn {currentStageConfig.stage}/{TOTAL_SHOOTER_STAGES}
              </span>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span className="text-white whitespace-nowrap">
                {resolvedCount}/{stageWords.length} từ
              </span>
              {lockedMonster && (
                <>
                  <span aria-hidden="true" className="text-white/25">·</span>
                  <span className="text-[#FDA4AF] whitespace-nowrap">
                    Hàng {lockedMonster.lane + 1}
                  </span>
                </>
              )}
            </div>

            {/* Mobile-only Score & Combo */}
            <div className="flex sm:hidden items-center gap-2 text-[11px] font-extrabold tabular-nums shrink-0">
              {combo >= 2 && (
                <span className="text-[#FDE68A]">x{combo}</span>
              )}
              <span className="text-white">{score.toLocaleString()}đ</span>
            </div>
          </div>

          {/* Desktop Right: Score, Combo & Action Buttons */}
          <div className="hidden sm:flex items-center gap-2 shrink-0">
            {combo >= 2 && (
              <span className="text-xs font-extrabold text-[#FDE68A] tabular-nums pr-1">
                Combo x{combo}
              </span>
            )}
            <div className="px-3 py-1.5 rounded-xl bg-white/10 border border-[#D4A65A]/30 text-xs font-extrabold text-[#FDE68A] tabular-nums">
              {score.toLocaleString()} đ
            </div>
            <button
              type="button"
              onClick={() => setIsPaused((p) => !p)}
              disabled={phase !== "playing"}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-[#FFFBF2] flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
              title={isPaused ? "Tiếp tục" : "Tạm dừng"}
            >
              {isPaused ? "▶" : "⏸"}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 text-[#FFFBF2] flex items-center justify-center cursor-pointer transition-colors"
              title={muted ? "Bật âm thanh" : "Tắt âm thanh"}
            >
              <VolumeIcon className={`w-4 h-4 ${muted ? "opacity-40" : "text-[#FDE68A]"}`} />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-[#FFFBF2] flex items-center justify-center cursor-pointer transition-colors"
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
              className="px-3 h-9 rounded-xl bg-[#C81E45]/25 hover:bg-[#C81E45]/40 border border-[#E11D48]/45 text-[#FFE4E8] text-xs font-extrabold cursor-pointer transition-colors"
            >
              Dừng
            </button>
          </div>
        </div>

        {/* FLOATING FEEDBACK TOAST */}
        {feedbackBanner && phase === "playing" && (
          <div
            className="absolute inset-x-0 z-20 flex justify-center px-3 pointer-events-none"
            style={{ top: `${Math.max(64, hudInsets.top + 6)}px` }}
          >
            {feedbackBanner.answerReveal ? (
              <div className="max-w-[94%] sm:max-w-lg px-4 py-2.5 rounded-2xl bg-[#1C0F16]/95 border border-[#D4A65A]/60 text-[#FFFBF2] shadow-xl backdrop-blur-md text-center space-y-0.5">
                <div className="text-[10px] sm:text-[11px] font-bold text-red-300">
                  {feedbackBanner.text}
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-white flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5">
                  <span className="text-[#FDE68A]">Đáp án:</span>
                  <span>
                    {feedbackBanner.answerReveal.kanji || feedbackBanner.answerReveal.hiragana}
                  </span>
                  {feedbackBanner.answerReveal.kanji &&
                    feedbackBanner.answerReveal.kanji !== feedbackBanner.answerReveal.hiragana && (
                      <span className="text-slate-300 font-semibold">
                        ({feedbackBanner.answerReveal.hiragana})
                      </span>
                    )}
                  <span className="text-slate-400">—</span>
                  <span className="text-slate-200 font-semibold">
                    {feedbackBanner.answerReveal.meaning}
                  </span>
                </div>
              </div>
            ) : (
              <div
                className={`max-w-[94%] truncate px-3.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold border backdrop-blur-md shadow-lg ${
                  feedbackBanner.type === "hit"
                    ? "bg-emerald-950/85 border-emerald-400/50 text-emerald-200"
                    : feedbackBanner.type === "miss"
                    ? "bg-amber-950/85 border-amber-400/50 text-[#FDE68A]"
                    : "bg-red-950/85 border-red-400/50 text-red-200"
                }`}
              >
                {feedbackBanner.text}
              </div>
            )}
          </div>
        )}

        {/* BOTTOM EMBEDDED INPUT PANEL */}
        <div
          ref={bottomPanelRef}
          className="relative z-20 mt-auto px-2 sm:px-5 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-4 max-w-4xl w-full mx-auto"
        >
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
          <div className="absolute inset-0 z-30 bg-[#0A0F1D]/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#141C30] border-2 border-[#D4A65A]/50 p-6 text-center space-y-4 shadow-2xl">
              <h3 className="text-lg font-extrabold text-[#FFFBF2]">Đã tạm dừng</h3>
              <p className="text-xs text-[#CBD5E1] tabular-nums">
                Màn {currentStageConfig.stage}/{TOTAL_SHOOTER_STAGES} · Đã xử lý {resolvedCount}/
                {stageWords.length} · Điểm {score.toLocaleString()}
              </p>
              <div className="flex items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setIsPaused(false)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-extrabold shadow-[0_3px_0_#7F102B] cursor-pointer"
                >
                  Tiếp tục bắn
                </button>
                <button
                  type="button"
                  onClick={() => setShowExitConfirm(true)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[#FFFBF2] text-xs font-bold cursor-pointer"
                >
                  Thoát
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STAGE CLEAR OVERLAY */}
        {phase === "stage_clear" && nextStageConfig && (
          <div className="absolute inset-0 z-30 bg-[#0A0F1D]/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg max-h-[88dvh] rounded-2xl bg-[#141C30] border-2 border-[#D4A65A]/55 shadow-2xl flex flex-col overflow-hidden">
              <div className="px-6 py-5 bg-gradient-to-r from-[#C81E45]/25 via-[#18223A] to-emerald-500/15 border-b border-[#D4A65A]/30 text-center">
                <div className="text-xs font-extrabold text-emerald-400">
                  Hoàn thành Màn {currentStageConfig.stage} / {TOTAL_SHOOTER_STAGES}
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-white mt-1">
                  Đã đánh bại {currentStageConfig.monsterName}!
                </h2>
                <p className="text-xs text-[#CBD5E1] mt-1 tabular-nums">
                  Hồi phục <strong className="text-emerald-400">+{STAGE_CLEAR_HEAL} HP</strong> · Điểm hiện tại:{" "}
                  <strong className="text-[#FDE68A]">{score.toLocaleString()}</strong>
                </p>
              </div>

              <div className="p-5 overflow-y-auto space-y-4">
                <div className="grid grid-cols-3 divide-x divide-white/10 rounded-xl bg-[#0C1220] border border-white/10 text-center py-3">
                  <div>
                    <div className="text-[11px] text-[#CBD5E1]">Tiêu diệt</div>
                    <div className="text-lg font-extrabold text-white tabular-nums mt-0.5">
                      {stageKills}/{stageWords.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#CBD5E1]">Chính xác</div>
                    <div className="text-lg font-extrabold text-emerald-400 tabular-nums mt-0.5">
                      {stageAccuracy}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#CBD5E1]">HP hiện tại</div>
                    <div className="text-lg font-extrabold text-[#FDE68A] tabular-nums mt-0.5">
                      {hp}/{config.maxHp}
                    </div>
                  </div>
                </div>

                {stageReviews.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[#FDE68A]">
                      Từ vựng Màn {currentStageConfig.stage} ({stageReviews.length} từ)
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-xl bg-[#0C1220] border border-white/10 divide-y divide-white/10">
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
                              <span className="text-[#CBD5E1] ml-1.5">({item.hiragana})</span>
                            )}
                            <span className="text-[#E2E8F0] ml-2">— {item.meaning}</span>
                          </div>
                          <span
                            className={`text-[11px] font-bold shrink-0 ${
                              item.status === "correct" ? "text-emerald-400" : "text-red-400"
                            }`}
                          >
                            {item.status === "correct" ? "Diệt" : "Lọt"}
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

              <div className="px-6 py-4 bg-[#0C1220] border-t border-white/10 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setShowExitConfirm(true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-[#E2E8F0] cursor-pointer"
                >
                  Dừng lại
                </button>
                <button
                  type="button"
                  disabled={loadingNextStage}
                  onClick={handleProceedNextStage}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold shadow-[0_3px_0_#7F102B] cursor-pointer inline-flex items-center gap-2"
                >
                  {loadingNextStage && (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>
                    {loadingNextStage
                      ? `Đang chuẩn bị Màn ${nextStageConfig.stage}...`
                      : `Qua Màn ${nextStageConfig.stage} (${nextStageConfig.wordCount} từ)`}
                  </span>
                  {!loadingNextStage && <ChevronRightIcon className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VICTORY / GAME OVER OVERLAY */}
        {(phase === "victory" || phase === "gameover") && (
          <div className="absolute inset-0 z-30 bg-[#0A0F1D]/88 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg max-h-[90dvh] rounded-2xl bg-[#141C30] border-2 border-[#D4A65A]/55 shadow-2xl flex flex-col overflow-hidden">
              <div className="px-6 py-5 border-b border-[#D4A65A]/30 bg-[#0F1525] flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-[#D4A65A] shrink-0 bg-[#1B243B]">
                  <img
                    src={phase === "victory" ? mikoDefenderImg.src : yokaiBossImg.src}
                    alt={phase === "victory" ? "Chiến thắng" : "Thất bại"}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <div
                    className={`text-xs font-extrabold ${
                      phase === "victory" ? "text-emerald-400" : "text-red-400"
                    }`}
                  >
                    {phase === "victory"
                      ? "Phá đảo 10/10 màn"
                      : `Dừng bước tại Màn ${stageIndex + 1}/${TOTAL_SHOOTER_STAGES}`}
                  </div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
                    {phase === "victory"
                      ? "Chiến thắng hoàn hảo!"
                      : "Chiến tuyến đã thất thủ!"}
                  </h2>
                  <p className="text-xs text-[#CBD5E1] truncate mt-0.5">
                    {config.roomName} · {config.answerMode === "quiz" ? "Trắc nghiệm" : "Nhập ô ký tự"}
                  </p>
                </div>
              </div>

              <div className="p-5 overflow-y-auto space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 rounded-xl bg-[#0C1220] border border-white/10 text-center">
                  <div className="p-3">
                    <div className="text-[11px] text-[#CBD5E1]">Tổng điểm</div>
                    <div className="text-base font-extrabold text-[#FDE68A] tabular-nums mt-0.5">
                      {score.toLocaleString()}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="text-[11px] text-[#CBD5E1]">Quái diệt</div>
                    <div className="text-base font-extrabold text-emerald-400 tabular-nums mt-0.5">
                      {kills}
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="text-[11px] text-[#CBD5E1]">Chính xác</div>
                    <div className="text-base font-extrabold text-white tabular-nums mt-0.5">
                      {overallAccuracy}%
                    </div>
                  </div>
                  <div className="p-3">
                    <div className="text-[11px] text-[#CBD5E1]">Max Combo</div>
                    <div className="text-base font-extrabold text-[#FDA4AF] tabular-nums mt-0.5">
                      x{maxCombo}
                    </div>
                  </div>
                </div>

                {missedOrSkippedWords.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[#FDE68A]">
                      Từ cần ôn lại ({missedOrSkippedWords.length} từ)
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-xl bg-[#0C1220] border border-white/10 divide-y divide-white/10">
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
                              <span className="text-[#CBD5E1] ml-1.5">({item.hiragana})</span>
                            )}
                            <span className="text-[#E2E8F0] ml-2">— {item.meaning}</span>
                          </div>
                          <span className="text-[11px] text-[#CBD5E1] shrink-0 tabular-nums">
                            Màn {item.stage}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-5 py-4 bg-[#0C1220] border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <Link
                  href="/entertainment"
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/15 text-xs font-bold text-[#E2E8F0] whitespace-nowrap"
                >
                  <ChevronLeftIcon className="w-3.5 h-3.5" />
                  <span>Về Giải trí</span>
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={exitToLobby}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                  >
                    Đổi cài đặt
                  </button>
                  <button
                    type="button"
                    onClick={() => startCampaign(config)}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-extrabold shadow-[0_3px_0_#7F102B] cursor-pointer whitespace-nowrap"
                  >
                    <RefreshIcon className="w-3.5 h-3.5" />
                    <span>Chơi lại Màn 1</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* EXIT CONFIRM MODAL */}
        {showExitConfirm && (
          <div className="absolute inset-0 z-40 bg-[#0A0F1D]/80 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#141C30] border-2 border-[#D4A65A]/50 p-5 space-y-4 shadow-2xl">
              <h3 className="text-base font-extrabold text-[#FFFBF2]">
                Thoát màn Bắn Quái Vật?
              </h3>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                Bạn đang ở <strong className="text-white">Màn {stageIndex + 1}/{TOTAL_SHOOTER_STAGES}</strong>. Nếu thoát ngay bây giờ, tiến độ chiến dịch hiện tại sẽ kết thúc.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowExitConfirm(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-[#FFFBF2] cursor-pointer"
                >
                  Ở lại chơi tiếp
                </button>
                <button
                  type="button"
                  onClick={exitToLobby}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-extrabold cursor-pointer"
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

"use client";

import { useMemo, useState, useEffect } from "react";
import { useProgress } from "@/hooks/useProgress";
import { useGrammarProgress } from "@/hooks/useGrammarProgress";
import { useKanjiProgress } from "@/hooks/useKanjiProgress";
import { useExerciseProgress } from "@/hooks/useExerciseProgress";
import { useCurriculums, isCurriculumMatchLang } from "@/hooks/useCurriculums";
import { useNotebooks } from "@/hooks/useNotebooks";
import { useGrammarCollections } from "@/hooks/useGrammarCollections";
import { useStreak } from "@/hooks/useStreak";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { getSpeechLangCode } from "@/types";
import Link from "next/link";
import AuthGuard from "@/components/AuthGuard";
import BreadcrumbNav from "@/components/BreadcrumbNav";

type TimelineItemType = "vocab" | "grammar" | "kanji" | "exercise" | "test";

interface TimelineItem {
  id: string;
  type: TimelineItemType;
  title: string;
  subTitle?: string;
  meaning: string;
  extraMeta?: string;
  scoreBadge?: string;
  ttsText?: string;
  href?: string;
  learnedAt: string;
  source: string;
  sourceType?: "curriculum" | "notebook" | "grammar" | "other";
  sourceId?: string;
  sourceTitle?: string;
  lang?: string;
}

interface CompletedLesson {
  lessonId: string;
  lessonName: string;
  curriculumName: string;
  completedAt: string;
}

import { getCurriculumRepository } from "@/lib/repositories";
import { 
  loadPracticeHistoryFromServer, 
  loadCurriculumHistoryFromServer, 
  checkAuthStatus 
} from "@/lib/syncService";

export default function HistoryPage() {
  const { progress } = useProgress();
  const { progress: grammarProgress } = useGrammarProgress();
  const { progress: kanjiProgress } = useKanjiProgress();
  const { progress: exerciseProgress } = useExerciseProgress();
  const { curriculums } = useCurriculums();
  const { notebooks } = useNotebooks();
  const { collections: grammarCollections } = useGrammarCollections();
  const { activeLanguage, supportedLanguages } = useLanguageSetting();
  const streak = useStreak();

  const [completedLessons, setCompletedLessons] = useState<CompletedLesson[]>([]);
  const [timeFilter, setTimeFilter] = useState<"all" | "1day" | "3days" | "1month" | "3months" | "1year" | "thisYear" | number>("all");
  const [sourceTypeFilter, setSourceTypeFilter] = useState<"all" | "notebook" | "curriculum" | "grammar">("all");
  const [activityTypeFilter, setActivityTypeFilter] = useState<"all" | TimelineItemType>("all");
  const [timelineSearch, setTimelineSearch] = useState<string>("");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [specificSourceFilter, setSpecificSourceFilter] = useState<string>("all");
  const [selectedCustomDate, setSelectedCustomDate] = useState<string>("");
  const [curriculumTabFilter, setCurriculumTabFilter] = useState<"all" | "in_progress" | "completed">("all");
  const [systemVocabList, setSystemVocabList] = useState<any[]>([]);
  const [systemGrammarList, setSystemGrammarList] = useState<any[]>([]);
  const [systemKanjiList, setSystemKanjiList] = useState<any[]>([]);
  const [systemLessonsList, setSystemLessonsList] = useState<any[]>([]);
  const [practiceHistory, setPracticeHistory] = useState<any[]>([]);
  const [repoBooks, setRepoBooks] = useState<any[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const ITEMS_PER_PAGE = 7;

  const effectiveLang = activeLanguage.code;

  const playTts = (text: string, lang?: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = getSpeechLangCode(lang || effectiveLang);
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [timeFilter, sourceTypeFilter, activityTypeFilter, timelineSearch, specificSourceFilter, selectedCustomDate, effectiveLang]);

  useEffect(() => {
    async function loadRepoBooks() {
      try {
        const repo = getCurriculumRepository();
        const groups = await repo.getAllCurriculums();
        const allBooks = groups.flatMap((g) => g.books || []);
        setRepoBooks(allBooks);
      } catch (err) {
        console.error("Failed to load repo books in history page:", err);
      }
    }
    loadRepoBooks();
  }, [effectiveLang]);

  useEffect(() => {
    const loadData = async () => {
      if (!checkAuthStatus()) {
        setCompletedLessons([]);
        setPracticeHistory([]);
        return;
      }

      // 1. Load local data first for instant UI responsiveness (reset to [] if cleared)
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("flashcash-curriculum-history");
        if (stored) {
          try { setCompletedLessons(JSON.parse(stored)); } catch { setCompletedLessons([]); }
        } else {
          setCompletedLessons([]);
        }
        const pracStored = localStorage.getItem("flashcash-practice-history");
        if (pracStored) {
          try { setPracticeHistory(JSON.parse(pracStored)); } catch { setPracticeHistory([]); }
        } else {
          setPracticeHistory([]);
        }
      }

      // 2. Sync from backend API for authenticated account
      try {
        const [serverPrac, serverCurr] = await Promise.all([
          loadPracticeHistoryFromServer(),
          loadCurriculumHistoryFromServer()
        ]);

        if (Array.isArray(serverPrac)) {
          setPracticeHistory(serverPrac);
          localStorage.setItem("flashcash-practice-history", JSON.stringify(serverPrac));
        }
        if (Array.isArray(serverCurr)) {
          setCompletedLessons(serverCurr);
          localStorage.setItem("flashcash-curriculum-history", JSON.stringify(serverCurr));
        }
      } catch (err) {
        console.error("Failed to load history from server API:", err);
      }
    };
    loadData();

    window.addEventListener("practice-history-updated", loadData);
    window.addEventListener("curriculum-history-updated", loadData);
    window.addEventListener("auth-state-changed", loadData);
    window.addEventListener("storage", loadData);
    return () => {
      window.removeEventListener("practice-history-updated", loadData);
      window.removeEventListener("curriculum-history-updated", loadData);
      window.removeEventListener("auth-state-changed", loadData);
      window.removeEventListener("storage", loadData);
    };
  }, []);

  // Fetch all system curriculums to populate lookup tables for all languages
  useEffect(() => {
    async function loadAllSystemData() {
      try {
        const urls = [
          { url: "/data/n5-curriculum.json", name: "Minna no Nihongo I (N5)", lang: "ja" },
          { url: "/data/n4-curriculum.json", name: "Minna no Nihongo II (N4)", lang: "ja" },
          { url: "/data/n5-kanji-minna.json", name: "Luyện chữ Hán Minna Sơ cấp 1 (N5)", lang: "ja" },
          { url: "/data/n4-kanji-minna.json", name: "Luyện chữ Hán Minna Sơ cấp 2 (N4)", lang: "ja" },
          { url: "/data/n5-super-master.json", name: "N5 Speed Master (Từ vựng & Ngữ pháp)", lang: "ja" },
        ];

        const allVocab: any[] = [];
        const allGrammar: any[] = [];
        const allKanji: any[] = [];
        const allLessons: any[] = [];

        await Promise.all(
          urls.map(async ({ url, name, lang }) => {
            const res = await fetch(url);
            if (!res.ok) return;
            const data = await res.json();
            const lessons = data.lessons || data.curriculums?.[0]?.lessons || [];
            const titleLabel = data.title || data.curriculums?.[0]?.name || name;

            lessons.forEach((lesson: any) => {
              allLessons.push({
                ...lesson,
                lang,
                curriculumTitle: titleLabel,
                curriculumName: lesson.curriculum || titleLabel
              });

              if (lesson.vocabulary) {
                lesson.vocabulary.forEach((v: any) => {
                  allVocab.push({
                    ...v,
                    lang,
                    lessonId: lesson.id,
                    curriculumTitle: titleLabel,
                    curriculumName: lesson.curriculum || titleLabel,
                    sourceName: `${lesson.curriculum || titleLabel} • ${lesson.name}`
                  });
                });
              }
              if (lesson.grammarPoints) {
                lesson.grammarPoints.forEach((g: any) => {
                  allGrammar.push({
                    ...g,
                    lang,
                    lessonId: lesson.id,
                    curriculumTitle: titleLabel,
                    curriculumName: lesson.curriculum || titleLabel,
                    sourceName: `${lesson.curriculum || titleLabel} • ${lesson.name}`
                  });
                });
              }
              if (lesson.kanjiItems) {
                lesson.kanjiItems.forEach((k: any) => {
                  allKanji.push({
                    ...k,
                    lang,
                    lessonId: lesson.id,
                    curriculumTitle: titleLabel,
                    curriculumName: lesson.curriculum || titleLabel,
                    sourceName: `${lesson.curriculum || titleLabel} • ${lesson.name}`
                  });
                });
              }
            });
          })
        );

        setSystemVocabList(allVocab);
        setSystemGrammarList(allGrammar);
        setSystemKanjiList(allKanji);
        setSystemLessonsList(allLessons);
      } catch (err) {
        console.error("Error loading system curriculum data for history lookup:", err);
      }
    }
    loadAllSystemData();
  }, []);

  // 1. Build lookup tables for vocabulary
  const vocabLookup = useMemo(() => {
    const map = new Map<string, {
      kanji?: string;
      hiragana?: string;
      onyomi?: string;
      phonetic?: string;
      meaning?: string;
      source: string;
      lang: string;
      sourceType: "curriculum" | "notebook" | "other";
      sourceId: string;
      sourceTitle: string;
      href?: string;
    }>();

    curriculums.forEach((c) => {
      const curriculumLang = (c as any).lang || (
        isCurriculumMatchLang(c, "en") ? "en" :
        isCurriculumMatchLang(c, "de") ? "de" :
        isCurriculumMatchLang(c, "ko") ? "ko" :
        isCurriculumMatchLang(c, "zh") ? "zh" : "ja"
      );
      c.lessons.forEach((l) => {
        l.vocabulary?.forEach((v) => {
          map.set(v.id, {
            kanji: v.kanji,
            hiragana: v.hiragana,
            onyomi: v.onyomi,
            phonetic: v.phonetic,
            meaning: v.meaning,
            source: `${c.name} • ${l.name}`,
            lang: curriculumLang,
            sourceType: "curriculum",
            sourceId: c.id,
            sourceTitle: c.name,
            href: `/curriculum/${l.id}`,
          });
        });
      });
    });

    notebooks.forEach((nb) => {
      nb.vocabulary?.forEach((v) => {
        map.set(v.id, {
          kanji: v.kanji,
          hiragana: v.hiragana,
          onyomi: v.onyomi,
          phonetic: v.phonetic,
          meaning: v.meaning,
          source: `Sổ tay: ${nb.name}`,
          lang: nb.lang || "ja",
          sourceType: "notebook",
          sourceId: nb.id,
          sourceTitle: nb.name,
          href: `/notebooks/${nb.id}`,
        });
      });
    });

    systemVocabList.forEach((v) => {
      if (!map.has(v.id)) {
        const title = v.curriculumName || v.curriculumTitle || (v.sourceName ? v.sourceName.split("•")[0].trim() : "Giáo trình");
        map.set(v.id, {
          kanji: v.kanji || v.word,
          hiragana: v.hiragana || v.type || "",
          onyomi: v.onyomi,
          phonetic: v.phonetic,
          meaning: v.meaning,
          source: v.sourceName || title,
          lang: v.lang || "ja",
          sourceType: "curriculum",
          sourceId: title,
          sourceTitle: title,
          href: v.lessonId ? `/curriculum/${v.lessonId}` : undefined,
        });
      }
    });

    return map;
  }, [curriculums, notebooks, systemVocabList]);

  const grammarLookup = useMemo(() => {
    const map = new Map<string, {
      structure: string;
      meaning: string;
      explanation?: string;
      source: string;
      lang: string;
      sourceType: "grammar" | "curriculum" | "other";
      sourceId: string;
      sourceTitle: string;
      href?: string;
    }>();

    grammarCollections.forEach((c) => {
      c.grammarPoints?.forEach((gp) => {
        map.set(gp.id, {
          structure: gp.structure,
          meaning: gp.meaning,
          explanation: gp.explanation,
          source: `Ngữ pháp: ${c.name}`,
          lang: (c as any).lang || "ja",
          sourceType: "grammar",
          sourceId: c.id,
          sourceTitle: c.name,
          href: `/grammar/${c.id}`,
        });
      });
    });

    systemGrammarList.forEach((g) => {
      if (!map.has(g.id)) {
        const title = g.curriculumName || g.curriculumTitle || (g.sourceName ? g.sourceName.split("•")[0].trim() : "Giáo trình");
        map.set(g.id, {
          structure: g.structure,
          meaning: g.meaning,
          explanation: g.explanation,
          source: g.sourceName || title,
          lang: g.lang || "ja",
          sourceType: "curriculum",
          sourceId: title,
          sourceTitle: title,
          href: g.lessonId ? `/curriculum/${g.lessonId}` : undefined,
        });
      }
    });

    return map;
  }, [grammarCollections, systemGrammarList]);

  const kanjiLookup = useMemo(() => {
    const map = new Map<string, {
      kanji: string;
      hanViet: string;
      meaning: string;
      onyomi?: string[];
      kunyomi?: string[];
      source: string;
      sourceTitle: string;
      href?: string;
    }>();
    systemKanjiList.forEach((k) => {
      if (!map.has(k.id)) {
        const title = k.curriculumName || k.curriculumTitle || "Luyện chữ Hán";
        map.set(k.id, {
          kanji: k.kanji,
          hanViet: k.hanViet || "",
          meaning: k.meaning || "",
          onyomi: k.onyomi,
          kunyomi: k.kunyomi,
          source: k.sourceName || title,
          sourceTitle: title,
          href: k.lessonId ? `/curriculum/${k.lessonId}` : "/kanji",
        });
      }
    });
    return map;
  }, [systemKanjiList]);

  const lessonLookup = useMemo(() => {
    const map = new Map<string, { name: string; curriculumName: string; lang: string }>();
    systemLessonsList.forEach((l) => {
      map.set(l.id, {
        name: l.name,
        curriculumName: l.curriculumName || l.curriculumTitle || "Giáo trình",
        lang: l.lang || "ja",
      });
    });
    return map;
  }, [systemLessonsList]);

  const activeRepoBooks = useMemo(() => {
    const map = new Map<string, any>();
    const seenNormNames = new Set<string>();

    repoBooks.forEach((b) => {
      const norm = b.name.toLowerCase().replace("super master", "speed master").trim();
      map.set(b.id, b);
      seenNormNames.add(norm);
    });

    curriculums.forEach((c) => {
      const norm = c.name.toLowerCase().replace("super master", "speed master").trim();
      if (map.has(c.id) || seenNormNames.has(norm)) return;

      const cleanName = c.name.replace(/Super Master/gi, "Speed Master");
      map.set(c.id, { id: c.id, name: cleanName, lessons: c.lessons });
      seenNormNames.add(norm);
    });

    return Array.from(map.values());
  }, [repoBooks, curriculums]);

function getItemLevel(c: { id: string; name: string; level?: string }): string {
  if (c.level) return c.level;
  const nameUpper = c.name.toUpperCase();
  const idUpper = c.id.toUpperCase();
  if (nameUpper.includes("N5") || idUpper.includes("N5")) return "N5";
  if (nameUpper.includes("N4") || idUpper.includes("N4")) return "N4";
  if (nameUpper.includes("N3") || idUpper.includes("N3")) return "N3";
  if (nameUpper.includes("N2") || idUpper.includes("N2")) return "N2";
  if (nameUpper.includes("N1") || idUpper.includes("N1")) return "N1";
  if (nameUpper.includes("IELTS") || idUpper.includes("EN-")) return "IELTS";
  if (nameUpper.includes("DEUTSCH") || idUpper.includes("DE-") || nameUpper.includes("NETZWERK") || nameUpper.includes("SCHRITTE")) return "CEFR A1-B2";
  return "N5";
}

  // 3. Compute Curriculum progress
  const curriculumProgresses = useMemo(() => {
    const filteredCurriculums = activeRepoBooks.filter((c) => {
      if (effectiveLang === "all") return true;
      return isCurriculumMatchLang(c, effectiveLang);
    });

    return filteredCurriculums.map((c) => {
      let totalVocab = 0;
      let learnedVocab = 0;

      c.lessons?.forEach((l: any) => {
        l.vocabulary?.forEach((v: any) => {
          totalVocab++;
          if (progress[v.id]?.learned) {
            learnedVocab++;
          }
        });
      });

      if (totalVocab === 0 && (c as any).totalVocab) {
        totalVocab = (c as any).totalVocab;
      }

      return {
        id: c.id,
        name: c.name,
        level: getItemLevel(c),
        total: totalVocab,
        learned: learnedVocab,
        percentage: totalVocab > 0 ? Math.round((learnedVocab / totalVocab) * 100) : 0,
      };
    });
  }, [activeRepoBooks, progress, effectiveLang]);

  const groupedCurriculumProgresses = useMemo(() => {
    const groupsMap = new Map<string, typeof curriculumProgresses>();
    const levelOrder = ["N5", "N4", "N3", "N2", "N1", "IELTS", "CEFR A1-B2", "Khác"];

    curriculumProgresses.forEach((item) => {
      const lvl = item.level || "N5";
      if (!groupsMap.has(lvl)) {
        groupsMap.set(lvl, []);
      }
      groupsMap.get(lvl)!.push(item);
    });

    const sortedLevels = Array.from(groupsMap.keys()).sort((a, b) => {
      const idxA = levelOrder.indexOf(a) !== -1 ? levelOrder.indexOf(a) : 99;
      const idxB = levelOrder.indexOf(b) !== -1 ? levelOrder.indexOf(b) : 99;
      return idxA - idxB;
    });

    return sortedLevels.map((lvl) => {
      const items = groupsMap.get(lvl) || [];
      const totalVocab = items.reduce((acc, i) => acc + i.total, 0);
      const learnedVocab = items.reduce((acc, i) => acc + i.learned, 0);
      const percentage = totalVocab > 0 ? Math.round((learnedVocab / totalVocab) * 100) : 0;

      return {
        level: lvl,
        items,
        totalVocab,
        learnedVocab,
        percentage,
      };
    });
  }, [curriculumProgresses]);

  // 4. Compute Notebook progress
  const notebookProgresses = useMemo(() => {
    const filteredNotebooks = notebooks.filter((nb) => {
      if (effectiveLang === "all") return true;
      return (nb.lang || "ja") === effectiveLang;
    });

    return filteredNotebooks.map((nb) => {
      let totalVocab = nb.vocabulary?.length || 0;
      let learnedVocab = 0;

      nb.vocabulary?.forEach((v) => {
        if (progress[v.id]?.learned) {
          learnedVocab++;
        }
      });

      return {
        id: nb.id,
        name: nb.name,
        total: totalVocab,
        learned: learnedVocab,
        percentage: totalVocab > 0 ? Math.round((learnedVocab / totalVocab) * 100) : 0,
      };
    });
  }, [notebooks, progress, effectiveLang]);

  // 5. Build Activity Timeline (Vocab + Grammar + Kanji + Exercise + Test)
  const timelineItems = useMemo(() => {
    const items: TimelineItem[] = [];

    // Add learned vocabulary
    Object.entries(progress).forEach(([id, p]) => {
      if (p.learned) {
        const details = vocabLookup.get(id);
        if (!details) return;

        const itemLang = details.lang;
        if (effectiveLang === "all" || itemLang === effectiveLang) {
          const metaParts: string[] = [];
          if (details.onyomi) metaParts.push(`Hán Việt: ${details.onyomi}`);
          if (details.phonetic && details.phonetic !== details.hiragana) metaParts.push(details.phonetic);

          items.push({
            id,
            type: "vocab",
            title: details.kanji || details.hiragana || "Từ vựng",
            subTitle: details.kanji && details.hiragana && details.kanji !== details.hiragana ? details.hiragana : undefined,
            meaning: details.meaning || "",
            extraMeta: metaParts.join(" • ") || undefined,
            ttsText: details.hiragana || details.kanji || undefined,
            href: details.href,
            learnedAt: p.learnedAt || new Date(0).toISOString(),
            source: details.source || "Từ vựng cá nhân",
            sourceType: details.sourceType || "other",
            sourceId: details.sourceId || "",
            sourceTitle: details.sourceTitle || details.source || "Khác",
            lang: itemLang
          });
        }
      }
    });

    // Add learned grammar
    Object.entries(grammarProgress).forEach(([id, p]) => {
      if (p.learned) {
        const details = grammarLookup.get(id);
        const itemLang = details?.lang || (
          id.startsWith("en-") ? "en" :
          id.startsWith("de-") ? "de" :
          id.startsWith("ko-") ? "ko" :
          id.startsWith("zh-") ? "zh" : "ja"
        );
        if (effectiveLang === "all" || itemLang === effectiveLang) {
          items.push({
            id,
            type: "grammar",
            title: details?.structure || "Ngữ pháp",
            meaning: details?.meaning || "",
            extraMeta: details?.explanation ? details.explanation.slice(0, 120) + (details.explanation.length > 120 ? "…" : "") : undefined,
            ttsText: details?.structure || undefined,
            href: details?.href,
            learnedAt: p.learnedAt || new Date(0).toISOString(),
            source: details?.source || "Ngữ pháp cá nhân",
            sourceType: details?.sourceType || "grammar",
            sourceId: details?.sourceId || "",
            sourceTitle: details?.sourceTitle || details?.source || "Khác",
            lang: itemLang
          });
        }
      }
    });

    // Add learned kanji
    if (effectiveLang === "all" || effectiveLang === "ja") {
      Object.entries(kanjiProgress).forEach(([id, p]) => {
        if (p.learned) {
          const details = kanjiLookup.get(id);
          if (!details) return;
          const reads: string[] = [];
          if (details.onyomi?.length) reads.push(`On: ${details.onyomi.join("・")}`);
          if (details.kunyomi?.length) reads.push(`Kun: ${details.kunyomi.join("・")}`);
          items.push({
            id,
            type: "kanji",
            title: details.kanji,
            subTitle: details.hanViet || undefined,
            meaning: details.meaning,
            extraMeta: reads.join(" • ") || undefined,
            ttsText: details.kanji,
            href: details.href,
            learnedAt: p.learnedAt || new Date(0).toISOString(),
            source: details.source,
            sourceType: "curriculum",
            sourceId: details.sourceTitle,
            sourceTitle: details.sourceTitle,
            lang: "ja",
          });
        }
      });
    }

    // Add completed exercises & tests
    Object.entries(exerciseProgress).forEach(([lessonId, ex]) => {
      const lessonInfo = lessonLookup.get(lessonId);
      const itemLang = lessonInfo?.lang || (lessonId.startsWith("en-") ? "en" : lessonId.startsWith("de-") ? "de" : "ja");
      if (effectiveLang !== "all" && itemLang !== effectiveLang) return;

      const lessonLabel = lessonInfo?.name || lessonId;
      const currLabel = lessonInfo?.curriculumName || "Giáo trình";

      if (ex?.passed && ex.passedAt) {
        const scoreText =
          ex.correctCount !== undefined && ex.totalCount
            ? `${ex.correctCount}/${ex.totalCount} câu đúng`
            : "Đạt";
        items.push({
          id: `ex-${lessonId}`,
          type: "exercise",
          title: `Hoàn thành Bài tập nhanh — ${lessonLabel}`,
          meaning: `Đã vượt qua phần bài tập tổng hợp của bài học (${scoreText}).`,
          scoreBadge: scoreText,
          href: `/curriculum/${lessonId}`,
          learnedAt: ex.passedAt,
          source: `${currLabel} • ${lessonLabel}`,
          sourceType: "curriculum",
          sourceId: currLabel,
          sourceTitle: currLabel,
          lang: itemLang,
        });
      }

      if (ex?.testPassed && ex.testPassedAt) {
        const scoreText =
          ex.testCorrectCount !== undefined && ex.testTotalCount
            ? `${ex.testCorrectCount}/${ex.testTotalCount} (100%)`
            : "100%";
        items.push({
          id: `test-${lessonId}`,
          type: "test",
          title: `Đạt 100% Kiểm tra — ${lessonLabel}`,
          meaning: `Trả lời chính xác toàn bộ câu hỏi kiểm tra của bài học.`,
          scoreBadge: scoreText,
          href: `/curriculum/${lessonId}`,
          learnedAt: ex.testPassedAt,
          source: `${currLabel} • ${lessonLabel}`,
          sourceType: "curriculum",
          sourceId: currLabel,
          sourceTitle: currLabel,
          lang: itemLang,
        });
      }
    });

    // Sort by learnedAt descending
    return items.sort((a, b) => new Date(b.learnedAt).getTime() - new Date(a.learnedAt).getTime());
  }, [progress, grammarProgress, kanjiProgress, exerciseProgress, vocabLookup, grammarLookup, kanjiLookup, lessonLookup, effectiveLang]);

  // Compute real-time curriculum lesson progress breakdown
  const curriculumProgressDetails = useMemo(() => {
    const manualCompletedMap = new Map<string, string>();
    completedLessons.forEach((item) => {
      manualCompletedMap.set(item.lessonId, item.completedAt);
    });

    const filteredLessons = effectiveLang === "all"
      ? systemLessonsList
      : systemLessonsList.filter((l) => isCurriculumMatchLang({ id: l.id || "", name: l.curriculumName || l.curriculumTitle || "", lang: l.lang }, effectiveLang));

    const lessonItems = filteredLessons.map((lesson) => {
      const vocabList = lesson.vocabulary || [];
      const grammarList = lesson.grammarPoints || [];
      const kanjiList = lesson.kanjiItems || [];

      const learnedVocab = vocabList.filter((v: any) => progress[v.id]?.learned).length;
      const learnedGrammar = grammarList.filter((g: any) => grammarProgress[g.id]?.learned).length;
      const learnedKanji = kanjiList.filter((k: any) => kanjiProgress[k.id]?.learned).length;

      const totalItems = vocabList.length + grammarList.length + kanjiList.length;
      const totalLearned = learnedVocab + learnedGrammar + learnedKanji;
      let percentage = totalItems > 0 ? Math.round((totalLearned / totalItems) * 100) : 0;
      
      const isManuallyCompleted = manualCompletedMap.has(lesson.id);
      if (isManuallyCompleted) percentage = 100;
      const isFinished = percentage === 100;

      return {
        id: lesson.id,
        name: lesson.name,
        curriculumName: lesson.curriculumName || lesson.curriculum || lesson.level || "Giáo trình",
        level: lesson.level,
        lang: lesson.lang,
        learnedVocab,
        totalVocab: vocabList.length,
        learnedGrammar,
        totalGrammar: grammarList.length,
        learnedKanji,
        totalKanji: kanjiList.length,
        totalItems,
        totalLearned,
        percentage,
        isFinished,
        isManuallyCompleted,
        completedAt: manualCompletedMap.get(lesson.id)
      };
    }).filter((item) => item.totalLearned > 0 || item.isFinished);

    const inProgressList = lessonItems.filter((item) => !item.isFinished);
    const completedList = lessonItems.filter((item) => item.isFinished);

    return {
      allActiveLessons: lessonItems,
      inProgressList,
      completedList,
      totalActiveCount: lessonItems.length,
      inProgressCount: inProgressList.length,
      completedCount: completedList.length
    };
  }, [systemLessonsList, progress, grammarProgress, kanjiProgress, completedLessons, effectiveLang]);

  // 2. Count Total Stats from matched timeline items to ensure counts are fully synchronized
  const vocabTimelineStats = useMemo(() => {
    const todayStr = new Date().toDateString();
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let total = 0;
    let today = 0;
    let thisWeek = 0;
    let fromCurriculum = 0;
    let fromNotebook = 0;

    timelineItems.forEach((item) => {
      if (item.type !== "vocab") return;
      total++;
      const d = new Date(item.learnedAt);
      if (d.toDateString() === todayStr) today++;
      if (d.getTime() >= weekAgo) thisWeek++;
      if (item.sourceType === "notebook") fromNotebook++;
      else fromCurriculum++;
    });

    return { total, today, thisWeek, fromCurriculum, fromNotebook };
  }, [timelineItems]);

  const totalVocabLearned = vocabTimelineStats.total;

  const totalGrammarLearned = useMemo(() => {
    return timelineItems.filter((item) => item.type === "grammar").length;
  }, [timelineItems]);

  const totalKanjiLearned = useMemo(() => {
    return timelineItems.filter((item) => item.type === "kanji").length;
  }, [timelineItems]);

  const activityTypeCounts = useMemo(() => {
    const counts: Record<"all" | TimelineItemType, number> = {
      all: timelineItems.length,
      vocab: 0,
      grammar: 0,
      kanji: 0,
      exercise: 0,
      test: 0,
    };
    timelineItems.forEach((it) => {
      counts[it.type]++;
    });
    return counts;
  }, [timelineItems]);

  // Extract all unique years present in the study history
  const availableYears = useMemo(() => {
    const years = new Set<number>();
    timelineItems.forEach((item) => {
      const yr = new Date(item.learnedAt).getFullYear();
      if (!isNaN(yr)) years.add(yr);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [timelineItems]);

  // Options for the combobox selector (Sổ tay / Giáo trình / Bộ ngữ pháp)
  const availableSourceOptions = useMemo(() => {
    const list: { key: string; label: string; group: string; type: "notebook" | "curriculum" | "grammar" }[] = [];
    const seenKeys = new Set<string>();

    // 1. Notebooks
    notebooks.forEach((nb) => {
      const key = `notebook:${nb.id}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        list.push({ key, label: `📓 ${nb.name}`, group: "Sổ tay cá nhân", type: "notebook" });
      }
    });

    // 2. Curriculums
    activeRepoBooks.forEach((c) => {
      const key = `curriculum:${c.name}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        list.push({ key, label: `📚 ${c.name}`, group: "Giáo trình", type: "curriculum" });
      }
    });

    // System curriculums fallback
    systemVocabList.forEach((v) => {
      const title = v.curriculumTitle || v.curriculumName;
      if (title) {
        const key = `curriculum:${title}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          list.push({ key, label: `📚 ${title}`, group: "Giáo trình", type: "curriculum" });
        }
      }
    });

    // 3. Grammar Collections
    grammarCollections.forEach((c) => {
      const key = `grammar:${c.id}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        list.push({ key, label: `📖 ${c.name}`, group: "Bộ ngữ pháp", type: "grammar" });
      }
    });

    return list;
  }, [notebooks, activeRepoBooks, systemVocabList, grammarCollections]);

  const filteredSourceOptions = useMemo(() => {
    if (sourceTypeFilter === "all") return availableSourceOptions;
    return availableSourceOptions.filter((opt) => opt.type === sourceTypeFilter);
  }, [availableSourceOptions, sourceTypeFilter]);

  // Filter timeline items based on active timeFilter, sourceTypeFilter, specificSourceFilter & selectedCustomDate
  const filteredTimelineItems = useMemo(() => {
    const now = Date.now();
    const oneDayMs = 24 * 60 * 60 * 1000;
    
    return timelineItems.filter((item) => {
      const learnedTime = new Date(item.learnedAt).getTime();
      const learnedDateObj = new Date(item.learnedAt);
      
      // 0. Activity Type Filter & Search Query
      if (activityTypeFilter !== "all" && item.type !== activityTypeFilter) {
        return false;
      }
      if (timelineSearch.trim()) {
        const q = timelineSearch.trim().toLowerCase();
        const hay = `${item.title} ${item.subTitle || ""} ${item.meaning} ${item.extraMeta || ""} ${item.source}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      // 1. Source Type Filter
      if (sourceTypeFilter !== "all" && item.sourceType !== sourceTypeFilter) {
        return false;
      }

      // 2. Specific Combobox Source Filter
      if (specificSourceFilter !== "all") {
        const colonIdx = specificSourceFilter.indexOf(":");
        if (colonIdx !== -1) {
          const targetType = specificSourceFilter.substring(0, colonIdx);
          const targetValue = specificSourceFilter.substring(colonIdx + 1);

          if (targetType === "notebook" && (item.sourceType !== "notebook" || item.sourceId !== targetValue)) {
            return false;
          }
          if (targetType === "curriculum" && (item.sourceType !== "curriculum" || (item.sourceTitle !== targetValue && item.sourceId !== targetValue && !item.source.includes(targetValue)))) {
            return false;
          }
          if (targetType === "grammar" && (item.sourceType !== "grammar" || item.sourceId !== targetValue)) {
            return false;
          }
        }
      }

      // 3. Custom Date Filter (exact YYYY-MM-DD date)
      if (selectedCustomDate) {
        const yyyy = learnedDateObj.getFullYear();
        const mm = String(learnedDateObj.getMonth() + 1).padStart(2, "0");
        const dd = String(learnedDateObj.getDate()).padStart(2, "0");
        const itemDateStr = `${yyyy}-${mm}-${dd}`;
        if (itemDateStr !== selectedCustomDate) {
          return false;
        }
      }

      // 4. Time Range Filter (only if no specific custom date is selected)
      if (!selectedCustomDate) {
        if (timeFilter === "1day" && (now - learnedTime) > oneDayMs) return false;
        if (timeFilter === "3days" && (now - learnedTime) > 3 * oneDayMs) return false;
        if (timeFilter === "1month" && (now - learnedTime) > 30 * oneDayMs) return false;
        if (timeFilter === "3months" && (now - learnedTime) > 90 * oneDayMs) return false;
        if (timeFilter === "1year" && (now - learnedTime) > 365 * oneDayMs) return false;
        if (timeFilter === "thisYear" && learnedDateObj.getFullYear() !== new Date().getFullYear()) return false;
        if (typeof timeFilter === "number" && learnedDateObj.getFullYear() !== timeFilter) return false;
      }

      return true;
    });
  }, [timelineItems, activityTypeFilter, timelineSearch, sourceTypeFilter, specificSourceFilter, selectedCustomDate, timeFilter]);

  // Group timeline by date (e.g. "Hôm nay", "Hôm qua", "DD/MM/YYYY")
  const groupedTimeline = useMemo(() => {
    const groups: { [key: string]: TimelineItem[] } = {};
    const today = new Date().toDateString();
    const yesterday = new Date(Date.now() - 86400000).toDateString();

    filteredTimelineItems.forEach((item) => {
      const dateObj = new Date(item.learnedAt);
      const dateStr = dateObj.toDateString();
      let label = "";

      if (dateStr === today) {
        label = "Hôm nay";
      } else if (dateStr === yesterday) {
        label = "Hôm qua";
      } else {
        label = dateObj.toLocaleDateString("vi-VN", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        });
      }

      if (!groups[label]) {
        groups[label] = [];
      }
      groups[label].push(item);
    });

    return Object.entries(groups);
  }, [filteredTimelineItems]);

  const totalPages = Math.ceil(groupedTimeline.length / ITEMS_PER_PAGE) || 1;
  const paginatedTimeline = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return groupedTimeline.slice(start, start + ITEMS_PER_PAGE);
  }, [groupedTimeline, currentPage]);

  const filteredPracticeHistory = useMemo(() => {
    return practiceHistory.filter((item) => {
      if (effectiveLang === "all") return true;
      const itemLang = item.lang || (
        item.id?.startsWith("en-") || item.topic?.toLowerCase().includes("ielts") || item.topic?.toLowerCase().includes("english") ? "en" :
        item.id?.startsWith("de-") || item.topic?.toLowerCase().includes("netzwerk") || item.topic?.toLowerCase().includes("deutsch") ? "de" :
        item.id?.startsWith("ko-") || item.topic?.toLowerCase().includes("topik") ? "ko" :
        item.id?.startsWith("zh-") || item.topic?.toLowerCase().includes("hsk") ? "zh" :
        "ja"
      );
      return itemLang === effectiveLang;
    });
  }, [practiceHistory, effectiveLang]);

  const activeLangName = effectiveLang === "all" 
    ? "Tất cả ngôn ngữ" 
    : supportedLanguages.find(l => l.code === effectiveLang)?.name || "Ngôn ngữ";

  return (
    <AuthGuard featureName="Lịch Sử & Nhật Ký Học Tập" description="Đăng nhập để theo dõi bảng tiến độ từ vựng, ngữ pháp, kanji, chuỗi streak và lịch sử học tập cá nhân.">
      <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
        <BreadcrumbNav items={[{ label: "Lịch sử & Tiến độ" }]} />

        {/* Page Title Row (Curriculum Editorial Style) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight">
              Lịch sử & Tiến độ học tập
            </h1>
            <p className="text-xs sm:text-[13px] text-[#6B7280] mt-0.5">
              Theo dõi tiến độ hoàn thành giáo trình, từ vựng và ngữ pháp {activeLanguage.name} theo tài khoản của bạn.
            </p>
          </div>
          <span className="inline-flex items-center self-start sm:self-auto px-3.5 py-1.5 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-xs font-bold shrink-0">
            Streak: {streak.currentStreak} ngày
          </span>
        </div>

        {/* Blush Summary Hero with 4 Detailed Stat Cards */}
        <div className="rounded-2xl bg-gradient-to-r from-[#FFF6F8] via-[#FFF1F4] to-[#FFE9EE] border border-[#FBD5DC] p-4 sm:p-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white/95 rounded-xl p-4 border border-white shadow-2xs flex flex-col justify-between gap-2.5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#6B7280]">Từ vựng đã thuộc</span>
                  {vocabTimelineStats.today > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold tabular-nums">
                      +{vocabTimelineStats.today} hôm nay
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-bold text-[#C81E45] tabular-nums">{totalVocabLearned}</span>
                  <span className="text-xs text-[#6B7280]">từ vựng</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="px-2 py-0.5 rounded-md bg-gray-50 border border-gray-200/80 text-[10px] font-semibold text-gray-600 tabular-nums">
                    Giáo trình: <strong className="text-gray-900">{vocabTimelineStats.fromCurriculum}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-gray-50 border border-gray-200/80 text-[10px] font-semibold text-gray-600 tabular-nums">
                    Sổ tay: <strong className="text-gray-900">{vocabTimelineStats.fromNotebook}</strong>
                  </span>
                  {vocabTimelineStats.thisWeek > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC]/80 text-[10px] font-semibold text-[#C81E45] tabular-nums">
                      7 ngày: +{vocabTimelineStats.thisWeek}
                    </span>
                  )}
                </div>
              </div>
              {totalVocabLearned > 0 ? (
                <Link
                  href="/flashcard/learned"
                  className="inline-flex items-center justify-center px-3 py-1.5 bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] font-semibold rounded-xl transition-colors text-xs"
                >
                  Ôn tập Flashcard →
                </Link>
              ) : (
                <div className="text-[11px] text-[#9CA3AF]">Đồng bộ theo tài khoản của bạn</div>
              )}
            </div>

            <div className="bg-white/95 rounded-xl p-4 border border-white shadow-2xs flex flex-col justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-[#6B7280]">Ngữ pháp đã nắm vững</div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-bold text-[#111827] tabular-nums">{totalGrammarLearned}</span>
                  <span className="text-xs text-[#6B7280]">cấu trúc</span>
                </div>
              </div>
              <div className="text-[11px] text-[#9CA3AF]">Tổng hợp từ giáo trình & bộ sưu tập</div>
            </div>

            <div className="bg-white/95 rounded-xl p-4 border border-white shadow-2xs flex flex-col justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-[#6B7280]">Chữ Hán (Kanji) đã thuộc</div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-bold text-purple-700 tabular-nums">{totalKanjiLearned}</span>
                  <span className="text-xs text-[#6B7280]">chữ Hán</span>
                </div>
              </div>
              <Link
                href="/kanji"
                className="text-[11px] font-semibold text-purple-700 hover:underline"
              >
                Mở kho Kanji →
              </Link>
            </div>

            <div className="bg-white/95 rounded-xl p-4 border border-white shadow-2xs flex flex-col justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-[#6B7280]">Chuỗi ngày học liên tiếp</div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-bold text-[#C81E45] tabular-nums">{streak.currentStreak}</span>
                  <span className="text-xs text-[#6B7280]">ngày</span>
                </div>
              </div>
              <div className="text-[11px] text-[#9CA3AF]">Kỷ lục dài nhất: {streak.longestStreak} ngày</div>
            </div>
          </div>
        </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Curriculums Progress */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100">
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <span>📚</span> Tiến độ Giáo trình
            </h2>
            <span className="text-[10px] font-extrabold text-[#C81E45] bg-[#FFF1F3] border border-[#FBD5DC] px-2.5 py-0.5 rounded-full">
              Phân loại Cấp độ
            </span>
          </div>

          {curriculumProgresses.length === 0 ? (
            <p className="text-xs text-gray-400 italic">Chưa có giáo trình nào.</p>
          ) : (
            <div className="space-y-4 flex-1 max-h-[460px] overflow-y-auto pr-1 no-scrollbar">
              {groupedCurriculumProgresses.map((group) => {
                const badgeColor = 
                  group.level === "N5" ? "bg-[#FFE4E8] text-[#C81E45] border-[#FBD5DC]" :
                  group.level === "N4" ? "bg-emerald-100 text-emerald-700 border-emerald-200" :
                  group.level === "N3" ? "bg-amber-100 text-amber-800 border-amber-200" :
                  group.level === "N2" ? "bg-rose-100 text-rose-700 border-rose-200" :
                  group.level === "N1" ? "bg-[#FFE4E8] text-[#C81E45] border-[#FBD5DC]" :
                  group.level === "IELTS" ? "bg-amber-500 text-white" :
                  "bg-blue-100 text-blue-700 border-blue-200";

                return (
                  <div key={group.level} className="space-y-2.5 bg-gray-50/70 rounded-2xl p-3 border border-gray-100">
                    {/* Level Group Header */}
                    <div className="flex items-center justify-between pb-1.5 border-b border-gray-200/50">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 text-[10px] font-black rounded-md border ${badgeColor}`}>
                          {group.level}
                        </span>
                        <span className="text-xs font-bold text-gray-800">
                          {group.level.startsWith("N") ? `Cấp độ JLPT ${group.level}` : group.level}
                        </span>
                        <span className="text-[10px] text-gray-400 font-medium">
                          ({group.items.length} sách)
                        </span>
                      </div>

                      <span className="text-xs font-extrabold text-[#C81E45]">
                        {group.learnedVocab}/{group.totalVocab} từ ({group.percentage}%)
                      </span>
                    </div>

                    {/* Book items under this level */}
                    <div className="space-y-2 pt-0.5">
                      {group.items.map((c) => (
                        <div key={c.id} className="space-y-1 bg-white p-2.5 rounded-xl border border-gray-100 shadow-3xs">
                          <div className="flex justify-between items-center text-xs">
                            <span className="font-bold text-gray-700 truncate max-w-[200px] flex items-center gap-1.5">
                              <span className="text-[10px] text-gray-400">📖</span>
                              {c.name}
                            </span>
                            <span className="font-bold text-[#C81E45] shrink-0 text-[11px]">
                              {c.learned}/{c.total} từ ({c.percentage}%)
                            </span>
                          </div>
                          <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                            <div
                              className="bg-[#C81E45] h-1.5 rounded-full transition-all duration-300"
                              style={{ width: `${c.percentage}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Notebooks Progress */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-100">
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <span>📓</span> Tiến độ Sổ tay
            </h2>
            <span className="text-[11px] text-gray-400 font-medium">Nhấn để xem từ đã học</span>
          </div>
          {notebookProgresses.length === 0 ? (
            <p className="text-xs text-gray-400 italic">Chưa tạo sổ tay nào.</p>
          ) : (
            <div className="space-y-2 flex-1 max-h-[460px] overflow-y-auto pr-1 no-scrollbar">
              {notebookProgresses.map((nb) => (
                <Link
                  key={nb.id}
                  href={`/notebooks/${nb.id}?tab=learned`}
                  className="block p-2.5 rounded-xl hover:bg-[#FFF1F3]/70 border border-transparent hover:border-[#FBD5DC] transition-all group cursor-pointer"
                  title={`Xem danh sách các từ vựng đã học trong ${nb.name}`}
                >
                  <div className="flex justify-between items-center text-xs mb-1.5">
                    <span className="font-bold text-gray-700 group-hover:text-[#C81E45] truncate max-w-[200px]">
                      {nb.name}
                    </span>
                    <span className="font-bold text-[#C81E45] shrink-0 flex items-center gap-1 group-hover:underline">
                      <span>{nb.learned}/{nb.total} từ ({nb.percentage}%)</span>
                      <span className="text-[10px] text-[#E11D48] group-hover:text-[#C81E45] group-hover:translate-x-0.5 transition-transform">→</span>
                    </span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="bg-[#C81E45] h-1.5 rounded-full transition-all duration-300"
                      style={{ width: `${nb.percentage}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-gray-400 group-hover:text-[#C81E45] mt-1 flex items-center justify-between font-medium">
                    <span>{nb.learned > 0 ? "✨ Xem từ vựng đã học" : "Chưa có từ đã học (xem sổ)"}</span>
                    <span className="text-[9px] bg-[#FFF1F3] group-hover:bg-[#FFE4E8] text-[#C81E45] px-1.5 py-0.5 rounded font-bold">Đã học</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Detailed Curriculum Lessons Progress */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
          <div>
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <span>🎓</span> Tiến độ Chi tiết Bài học Giáo trình
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Theo dõi chi tiết các bài học đang học một phần hoặc đã hoàn thành
            </p>
          </div>

          {/* Sub-tabs Filter */}
          <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-2xl shrink-0">
            {[
              { id: "all", label: `Tất cả (${curriculumProgressDetails.totalActiveCount})` },
              { id: "in_progress", label: `⭕ Đang học (${curriculumProgressDetails.inProgressCount})` },
              { id: "completed", label: `✅ Hoàn thành (${curriculumProgressDetails.completedCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setCurriculumTabFilter(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  curriculumTabFilter === tab.id
                    ? "bg-white text-[#C81E45] shadow-3xs"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Display Items List */}
        {(() => {
          const displayList =
            curriculumTabFilter === "in_progress"
              ? curriculumProgressDetails.inProgressList
              : curriculumTabFilter === "completed"
              ? curriculumProgressDetails.completedList
              : curriculumProgressDetails.allActiveLessons;

          if (displayList.length === 0) {
            return (
              <div className="flex flex-col items-center justify-center py-10 text-center text-gray-400">
                <span className="text-3xl mb-2">📖</span>
                <p className="text-xs font-semibold">Chưa có dữ liệu bài học nào ở mục này.</p>
                <p className="text-[10px] text-gray-400 mt-0.5">
                  Vào các bài học trong Lộ trình để bắt đầu tích lũy tiến độ từ vựng & ngữ pháp!
                </p>
              </div>
            );
          }

          return (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {displayList.map((item) => (
                <div
                  key={item.id}
                  className={`p-4 rounded-2xl border transition-all flex flex-col justify-between space-y-3 ${
                    item.isFinished
                      ? "bg-emerald-50/40 border-emerald-200/80 shadow-3xs"
                      : "bg-[#FFF1F3]/30 border-[#FBD5DC] shadow-3xs"
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {item.level && (
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border ${
                            item.level === "N5" ? "bg-[#FFE4E8] text-[#C81E45] border-[#FBD5DC]" :
                            item.level === "N4" ? "bg-emerald-100 text-emerald-700 border-emerald-200" :
                            item.level === "N3" ? "bg-amber-100 text-amber-800 border-amber-200" :
                            item.level === "N2" ? "bg-rose-100 text-rose-700 border-rose-200" :
                            item.level === "N1" ? "bg-[#FFE4E8] text-[#C81E45] border-[#FBD5DC]" :
                            "bg-blue-100 text-blue-700 border-blue-200"
                          }`}>
                            {item.level}
                          </span>
                        )}
                        <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-md bg-white border border-gray-200 text-[#C81E45] shadow-3xs">
                          📖 {item.curriculumName}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          item.isFinished
                            ? "bg-emerald-600 text-white"
                            : "bg-[#C81E45] text-white"
                        }`}
                      >
                        {item.isFinished ? "✅ Hoàn thành 100%" : `⭕ Đang học (${item.percentage}%)`}
                      </span>
                    </div>

                    <h4 className="font-extrabold text-sm text-gray-800 leading-snug">{item.name}</h4>

                    {/* Real-time Progress Bar */}
                    <div className="space-y-1 pt-1">
                      <div className="flex justify-between items-center text-[10px] font-bold text-gray-500">
                        <span>Tiến độ tổng thể bài:</span>
                        <span className={item.isFinished ? "text-emerald-700 font-extrabold" : "text-[#C81E45] font-extrabold"}>
                          {item.totalLearned}/{item.totalItems} mục ({item.percentage}%)
                        </span>
                      </div>
                      <div className="w-full bg-white rounded-full h-2 overflow-hidden border border-gray-100">
                        <div
                          className={`h-2 rounded-full transition-all duration-300 ${
                            item.isFinished ? "bg-emerald-500" : "bg-[#C81E45]"
                          }`}
                          style={{ width: `${item.percentage}%` }}
                        />
                      </div>
                    </div>

                    {/* Breakdown Badges */}
                    <div className="flex flex-wrap items-center gap-2 pt-1.5 text-[10px] font-semibold text-gray-600">
                      {item.totalVocab > 0 && (
                        <span className="bg-white/80 px-2 py-0.5 rounded-md border border-gray-100">
                          📝 {item.learnedVocab}/{item.totalVocab} từ
                        </span>
                      )}
                      {item.totalGrammar > 0 && (
                        <span className="bg-white/80 px-2 py-0.5 rounded-md border border-gray-100">
                          📖 {item.learnedGrammar}/{item.totalGrammar} ngữ pháp
                        </span>
                      )}
                      {item.totalKanji > 0 && (
                        <span className="bg-white/80 px-2 py-0.5 rounded-md border border-gray-100">
                          🉐 {item.learnedKanji}/{item.totalKanji} kanji
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-gray-100/60 flex items-center justify-between">
                    <span className="text-[9px] text-gray-400">
                      {item.completedAt
                        ? `✓ Hoàn thành: ${new Date(item.completedAt).toLocaleDateString("vi-VN")}`
                        : "Đang lưu tiến độ liên tục"}
                    </span>
                    <Link
                      href={`/curriculum/${item.id}`}
                      className="text-xs font-extrabold text-[#C81E45] hover:text-[#881337] bg-white px-3 py-1.5 rounded-xl border border-gray-200 shadow-3xs transition-colors"
                    >
                      {item.isFinished ? "Xem lại bài →" : "Học tiếp bài này →"}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </div>

      {/* Practice Center Scoring & History Section */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
          <div>
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <span>🎯</span> Lịch Sử Luyện Tập & Chấm Điểm (Practice Hub)
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Kết quả chấm điểm tự động từ Shadowing, Dịch thuật 2 chiều, Đọc hiểu và Thuyết trình
            </p>
          </div>
          <Link
            href="/practice"
            className="px-3.5 py-1.5 bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors self-start sm:self-auto"
          >
            <span>🚀</span>
            <span>Vào Trung Tâm Luyện Tập</span>
          </Link>
        </div>

        {filteredPracticeHistory.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center text-gray-400">
            <span className="text-3xl mb-2">📊</span>
            <p className="text-xs font-semibold">Chưa có bản ghi điểm nào cho ngôn ngữ này.</p>
            <p className="text-[10px] text-gray-400 mt-0.5">
              Luyện tập Shadowing, Dịch hoặc Đọc hiểu để hệ thống tự động chấm điểm và lưu vào đây!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-3.5">
            {filteredPracticeHistory.slice(0, 8).map((entry) => (
              <div key={entry.id} className="p-3 sm:p-3.5 rounded-xl border border-gray-100 bg-gray-50/50 shadow-3xs space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-md bg-white border border-gray-200 text-gray-800 shadow-3xs">
                      {entry.typeName}
                    </span>
                    <span className="text-xs font-bold text-gray-900">{entry.topic}</span>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-black ${
                    entry.score >= 80 ? "bg-emerald-100 text-emerald-800" : entry.score >= 50 ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"
                  }`}>
                    🎯 {entry.score}/100
                  </span>
                </div>

                <div className="space-y-1.5 text-xs bg-white p-2.5 rounded-lg border border-gray-100/80">
                  {entry.userAnswer && (
                    <div>
                      <span className="font-bold text-gray-400 text-[10px] uppercase block">Bài làm của bạn:</span>
                      <span className="text-gray-900 font-semibold">{entry.userAnswer}</span>
                    </div>
                  )}
                  {entry.correctAnswer && (
                    <div className="pt-1.5 border-t border-gray-100">
                      <span className="font-bold text-teal-700 text-[10px] uppercase block">Đáp án chuẩn:</span>
                      <span className="text-teal-900 font-bold">{entry.correctAnswer}</span>
                    </div>
                  )}
                  {entry.feedback && (
                    <div className="pt-1 text-[11px] text-[#C81E45] italic">
                      💡 {entry.feedback}
                    </div>
                  )}
                </div>

                <div className="text-[10px] text-gray-400 text-right">
                  {new Date(entry.completedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Activity Timeline */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100">
          <div>
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <span>⏱️</span> Nhật ký hoạt động gần đây
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Chi tiết lịch sử học từ vựng, ngữ pháp, chữ Hán, bài tập nhanh và bài kiểm tra theo thời gian thực
            </p>
          </div>
          <span className="inline-flex items-center self-start sm:self-auto px-3 py-1 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-xs font-bold tabular-nums">
            {filteredTimelineItems.length} hoạt động khớp lọc
          </span>
        </div>

        {/* Compact 2-Row Editorial Filter Toolbar */}
        <div className="bg-[#F9FAFB] rounded-2xl p-3 border border-[#EAECEF] space-y-2.5">
          {/* Row 1: Activity Type Tabs + Search */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "all", label: "Tất cả" },
                { id: "vocab", label: "Từ vựng" },
                { id: "grammar", label: "Ngữ pháp" },
                { id: "kanji", label: "Kanji" },
                { id: "exercise", label: "Bài tập" },
                { id: "test", label: "Kiểm tra" },
              ].map((t) => {
                const cnt = activityTypeCounts[t.id as "all" | TimelineItemType] || 0;
                const active = activityTypeFilter === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActivityTypeFilter(t.id as "all" | TimelineItemType);
                      setCurrentPage(1);
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all border cursor-pointer inline-flex items-center gap-1 ${
                      active
                        ? "bg-[#C81E45] text-white border-[#C81E45]"
                        : "bg-white text-gray-600 border-[#E5E7EB] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className={`text-[10px] tabular-nums ${active ? "text-white/85" : "text-gray-400"}`}>
                      {cnt}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72 shrink-0">
              <input
                type="text"
                value={timelineSearch}
                onChange={(e) => {
                  setTimelineSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Tìm từ, nghĩa, cấu trúc, bài học..."
                className="w-full h-9 rounded-xl border border-[#E5E7EB] bg-white px-3 pr-7 text-xs text-gray-800 placeholder-gray-400 outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10"
              />
              {timelineSearch && (
                <button
                  type="button"
                  onClick={() => setTimelineSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Compact Dropdown Filters (Source, Specific Book, Time, Exact Date) */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EAECEF]">
            <select
              value={sourceTypeFilter}
              onChange={(e) => {
                setSourceTypeFilter(e.target.value as any);
                setSpecificSourceFilter("all");
                setCurrentPage(1);
              }}
              aria-label="Lọc theo loại nguồn"
              className="h-8 px-2.5 rounded-xl text-xs font-semibold bg-white border border-[#E5E7EB] text-gray-700 outline-none cursor-pointer focus:border-[#C81E45]"
            >
              <option value="all">Tất cả nguồn</option>
              <option value="curriculum">📚 Giáo trình</option>
              <option value="notebook">📓 Sổ tay</option>
              <option value="grammar">📖 Bộ ngữ pháp</option>
            </select>

            <select
              value={specificSourceFilter}
              onChange={(e) => {
                setSpecificSourceFilter(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Chọn giáo trình hoặc sổ tay"
              className="h-8 px-2.5 rounded-xl text-xs font-semibold bg-white border border-[#E5E7EB] text-gray-700 outline-none cursor-pointer focus:border-[#C81E45] max-w-[240px] truncate"
            >
              <option value="all">Tất cả giáo trình & sổ tay</option>
              {filteredSourceOptions.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={selectedCustomDate ? "" : String(timeFilter)}
              onChange={(e) => {
                const v = e.target.value;
                setSelectedCustomDate("");
                setTimeFilter(/^\d{4}$/.test(v) ? parseInt(v, 10) : (v as any));
                setCurrentPage(1);
              }}
              aria-label="Lọc theo thời gian"
              className="h-8 px-2.5 rounded-xl text-xs font-semibold bg-white border border-[#E5E7EB] text-gray-700 outline-none cursor-pointer focus:border-[#C81E45]"
            >
              <option value="all">Mọi thời gian</option>
              <option value="1day">Hôm nay (24h)</option>
              <option value="3days">3 ngày qua</option>
              <option value="1month">30 ngày qua</option>
              <option value="3months">3 tháng qua</option>
              <option value="thisYear">Năm nay</option>
              {availableYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  Năm {yr}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={selectedCustomDate}
              onChange={(e) => {
                setSelectedCustomDate(e.target.value);
                setCurrentPage(1);
              }}
              aria-label="Chọn ngày cụ thể"
              className="h-8 px-2.5 rounded-xl text-xs font-semibold bg-white border border-[#E5E7EB] text-gray-700 outline-none cursor-pointer focus:border-[#C81E45]"
            />

            {(activityTypeFilter !== "all" ||
              sourceTypeFilter !== "all" ||
              specificSourceFilter !== "all" ||
              timeFilter !== "all" ||
              selectedCustomDate ||
              timelineSearch) && (
              <button
                type="button"
                onClick={() => {
                  setActivityTypeFilter("all");
                  setSourceTypeFilter("all");
                  setSpecificSourceFilter("all");
                  setTimeFilter("all");
                  setSelectedCustomDate("");
                  setTimelineSearch("");
                  setCurrentPage(1);
                }}
                className="h-8 px-2.5 rounded-xl text-xs font-bold text-[#C81E45] hover:bg-[#FFF1F3] transition-colors cursor-pointer ml-auto"
              >
                Đặt lại bộ lọc
              </button>
            )}
          </div>
        </div>

        {groupedTimeline.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <span className="text-4xl mb-3">🌱</span>
            <h3 className="font-bold text-gray-700 text-sm">Chưa ghi nhận hoạt động phù hợp</h3>
            <p className="text-xs text-gray-400 mt-1 max-w-sm">
              Không tìm thấy hoạt động nào khớp với bộ lọc hiện tại.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {paginatedTimeline.map(([date, items]) => {
              const dayVocab = items.filter((i) => i.type === "vocab").length;
              const dayGrammar = items.filter((i) => i.type === "grammar").length;
              const dayKanji = items.filter((i) => i.type === "kanji").length;
              const dayQuiz = items.filter((i) => i.type === "exercise" || i.type === "test").length;

              // Group items within the same day by source/lesson so lesson headers don't repeat 100 times
              const sourceGroupMap = new Map<string, { source: string; href?: string; items: TimelineItem[] }>();
              items.forEach((it) => {
                const key = it.source || "Khác";
                if (!sourceGroupMap.has(key)) {
                  sourceGroupMap.set(key, { source: key, href: it.href, items: [] });
                }
                const g = sourceGroupMap.get(key)!;
                if (!g.href && it.href) g.href = it.href;
                g.items.push(it);
              });
              const sourceGroups = Array.from(sourceGroupMap.values());

              const typeBadgeMap: Record<TimelineItemType, { label: string; cls: string }> = {
                vocab: { label: "Từ vựng", cls: "bg-blue-50 text-blue-700 border-blue-200/80" },
                grammar: { label: "Ngữ pháp", cls: "bg-[#FFF1F3] text-[#C81E45] border-[#FBD5DC]" },
                kanji: { label: "Kanji", cls: "bg-purple-50 text-purple-700 border-purple-200/80" },
                exercise: { label: "Bài tập", cls: "bg-amber-50 text-amber-800 border-amber-200/80" },
                test: { label: "Kiểm tra", cls: "bg-emerald-50 text-emerald-700 border-emerald-200/80" },
              };

              return (
                <div key={date} className="space-y-3">
                  {/* Clean Day Divider Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#EAECEF]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#C81E45]" />
                      <h3 className="font-extrabold text-xs text-gray-900 uppercase tracking-wider mr-1">
                        {date}
                      </h3>
                      <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-700 text-[11px] font-bold tabular-nums">
                        {items.length} mục
                      </span>
                      {dayVocab > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[10px] font-bold">
                          {dayVocab} Từ vựng
                        </span>
                      )}
                      {dayGrammar > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#FFF1F3] text-[#C81E45] text-[10px] font-bold">
                          {dayGrammar} Ngữ pháp
                        </span>
                      )}
                      {dayKanji > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 text-[10px] font-bold">
                          {dayKanji} Kanji
                        </span>
                      )}
                      {dayQuiz > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                          {dayQuiz} Bài tập/Kiểm tra
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Lesson/Source Grouped Cards */}
                  <div className="space-y-3">
                    {sourceGroups.map((group) => {
                      const groupKey = `${date}::${group.source}`;
                      const isExpanded = Boolean(expandedGroups[groupKey]);
                      const INITIAL_SHOW = 8;
                      const displayedItems = isExpanded ? group.items : group.items.slice(0, INITIAL_SHOW);
                      const hiddenCount = group.items.length - displayedItems.length;

                      return (
                        <div
                          key={groupKey}
                          className="rounded-2xl border border-[#EAECEF] bg-white overflow-hidden"
                        >
                          {/* Source / Lesson Group Header */}
                          <div className="px-4 py-2.5 bg-[#FAFAFB] border-b border-[#F1F3F5] flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-extrabold text-[#111827] truncate">
                                {group.source}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-white border border-[#E5E7EB] text-[10px] font-bold text-gray-500 tabular-nums shrink-0">
                                {group.items.length} mục
                              </span>
                            </div>

                            {group.href && (
                              <Link
                                href={group.href}
                                className="text-[11px] font-bold text-[#C81E45] hover:underline shrink-0"
                              >
                                Mở bài học →
                              </Link>
                            )}
                          </div>

                          {/* 2-Column Compact Item Grid */}
                          <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                            {displayedItems.map((item) => {
                              const timeStr = new Date(item.learnedAt).toLocaleTimeString("vi-VN", {
                                hour: "2-digit",
                                minute: "2-digit",
                              });
                              const badge = typeBadgeMap[item.type];

                              return (
                                <div
                                  key={item.id + item.type}
                                  className="rounded-xl p-3 bg-[#F9FAFB]/80 hover:bg-[#FFF8FA] border border-[#F1F3F5] hover:border-[#FBD5DC] transition-colors flex flex-col justify-between gap-1.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                      <span
                                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${badge.cls}`}
                                      >
                                        {badge.label}
                                      </span>
                                      <span className="font-extrabold text-[#111827] text-[13px] leading-snug break-words">
                                        {item.title}
                                      </span>
                                      {item.subTitle && (
                                        <span className="text-[11px] text-gray-500 font-medium">
                                          ({item.subTitle})
                                        </span>
                                      )}
                                      {item.scoreBadge && (
                                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                          ✓ {item.scoreBadge}
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {item.ttsText && (
                                        <button
                                          type="button"
                                          onClick={() => playTts(item.ttsText!, item.lang)}
                                          className="w-6 h-6 rounded-md bg-white hover:bg-[#FFF1F3] text-gray-400 hover:text-[#C81E45] border border-[#EAECEF] inline-flex items-center justify-center text-[10px] cursor-pointer transition-colors"
                                          title="Nghe phát âm"
                                        >
                                          🔊
                                        </button>
                                      )}
                                      <span className="text-[10px] font-semibold text-gray-400 tabular-nums">
                                        {timeStr}
                                      </span>
                                    </div>
                                  </div>

                                  {item.meaning && (
                                    <p className="text-xs text-gray-700 leading-relaxed line-clamp-2">
                                      {item.meaning}
                                    </p>
                                  )}

                                  {item.extraMeta && item.type !== "grammar" && (
                                    <p className="text-[10px] text-gray-400 truncate">
                                      {item.extraMeta}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {/* Expand / Collapse Footer */}
                          {(hiddenCount > 0 || (isExpanded && group.items.length > INITIAL_SHOW)) && (
                            <div className="px-4 py-2 bg-[#FAFAFB] border-t border-[#F1F3F5] text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedGroups((prev) => ({
                                    ...prev,
                                    [groupKey]: !prev[groupKey],
                                  }))
                                }
                                className="text-xs font-bold text-[#C81E45] hover:underline cursor-pointer"
                              >
                                {isExpanded
                                  ? "Thu gọn danh sách ↑"
                                  : `Xem thêm ${hiddenCount} mục khác ↓`}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-6 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="px-3.5 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-all"
                >
                  ← Trước
                </button>
                <div className="flex items-center gap-1 flex-wrap">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setCurrentPage(pageNum)}
                      className={`w-8 h-8 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        currentPage === pageNum
                          ? "bg-[#C81E45] text-white shadow-3xs"
                          : "border border-gray-200 text-gray-600 hover:bg-gray-50"
                      }`}
                    >
                      {pageNum}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3.5 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-all"
                >
                  Sau →
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  </AuthGuard>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useNotebooks } from "@/hooks/useNotebooks";
import { useProgress } from "@/hooks/useProgress";
import { useGrammarProgress } from "@/hooks/useGrammarProgress";
import { useKanjiProgress } from "@/hooks/useKanjiProgress";
import { useAuth } from "@/context/AuthContext";
import { initializeSampleData } from "@/lib/storage";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { getCurriculumRepository } from "@/lib/repositories";
import LanguageLandingPage from "@/components/LanguageLandingPage";
import {
  SearchIcon,
  ShuffleIcon,
  FileTextIcon,
  GlobeIcon,
  VolumeIcon,
  BookOpenIcon,
  StarIcon,
  BookmarkIcon,
  RefreshIcon,
} from "@/components/NavIcons";

interface DailyWordItem {
  word: string;
  reading?: string;
  romaji?: string;
  meta: string;
  meaning: string;
  example?: string;
  exampleVi?: string;
  ttsLang: string;
  notebookId?: string;
  notebookName?: string;
  fromNotebook?: boolean;
}

const DAILY_WORDS_BY_LANG: Record<string, DailyWordItem[]> = {
  ja: [
    {
      word: "継続",
      reading: "けいぞく",
      romaji: "keizoku",
      meta: "Hán Việt: KẾ TỤC · JLPT N3",
      meaning: "Sự duy trì, liên tục không bỏ cuộc",
      example: "継続は力なり。",
      exampleVi: "Kiên trì liên tục chính là sức mạnh.",
      ttsLang: "ja-JP",
    },
    {
      word: "挑戦",
      reading: "ちょうせん",
      romaji: "chousen",
      meta: "Hán Việt: THIÊU CHIẾN · JLPT N3",
      meaning: "Thử thách, dám đương đầu với điều mới",
      example: "新しい目標に挑戦します。",
      exampleVi: "Tôi sẽ thử thách bản thân với mục tiêu mới.",
      ttsLang: "ja-JP",
    },
    {
      word: "習慣",
      reading: "しゅうかん",
      romaji: "shuukan",
      meta: "Hán Việt: TẬP QUÁN · JLPT N4",
      meaning: "Thói quen hàng ngày",
      example: "毎日日本語を勉強する習慣をつけたい。",
      exampleVi: "Tôi muốn tạo thói quen học tiếng Nhật mỗi ngày.",
      ttsLang: "ja-JP",
    },
  ],
  en: [
    {
      word: "Perseverance",
      reading: "/ˌpɜː.sɪˈvɪə.rəns/",
      romaji: "noun",
      meta: "IELTS Band 7.0+ · Academic",
      meaning: "Sự kiên trì, bền bỉ theo đuổi mục tiêu",
      example: "Success requires patience and perseverance.",
      exampleVi: "Thành công đòi hỏi sự kiên nhẫn và bền bỉ.",
      ttsLang: "en-US",
    },
    {
      word: "Consistent",
      reading: "/kənˈsɪs.tənt/",
      romaji: "adjective",
      meta: "IELTS Band 6.5 · Core",
      meaning: "Nhất quán, đều đặn, bền vững",
      example: "Consistent daily practice improves fluency quickly.",
      exampleVi: "Luyện tập đều đặn mỗi ngày giúp tăng sự trôi chảy nhanh chóng.",
      ttsLang: "en-US",
    },
  ],
  de: [
    {
      word: "die Ausdauer",
      reading: "/ˈaʊ̯sˌdaʊ̯ɐ/",
      romaji: "Nomen (f.)",
      meta: "Goethe B1 · Alltag",
      meaning: "Sự kiên trì, sức bền bỉ",
      example: "Mit Ausdauer erreicht man jedes Ziel.",
      exampleVi: "Với sự kiên trì, bạn sẽ đạt được mọi mục tiêu.",
      ttsLang: "de-DE",
    },
  ],
  ko: [
    {
      word: "꾸준히",
      reading: "kkujunhi",
      romaji: "phó từ",
      meta: "TOPIK II · Thông dụng",
      meaning: "Một cách đều đặn, kiên trì",
      example: "매일 꾸준히 한국어를 공부해요.",
      exampleVi: "Tôi học tiếng Hàn đều đặn mỗi ngày.",
      ttsLang: "ko-KR",
    },
  ],
  zh: [
    {
      word: "坚持",
      reading: "jiānchí",
      romaji: "động từ",
      meta: "Hán Việt: KIÊN TRÌ · HSK 4",
      meaning: "Kiên trì, không bỏ cuộc",
      example: "只要坚持，就一定会成功。",
      exampleVi: "Chỉ cần kiên trì thì nhất định sẽ thành công.",
      ttsLang: "zh-CN",
    },
  ],
};

interface ActiveLessonSummary {
  title: string;
  href: string;
  percent: number;
  learned: number;
  total: number;
}

export default function HomePage() {
  const { notebooks } = useNotebooks();
  const { progress } = useProgress();
  const { progress: grammarProgress } = useGrammarProgress();
  const { progress: kanjiProgress } = useKanjiProgress();
  const { user, isAuthenticated } = useAuth();
  const { activeLanguage, isLanguageChosen } = useLanguageSetting();
  const [inProgressLesson, setInProgressLesson] = useState<ActiveLessonSummary | null>(null);
  const [dailyWordOffset, setDailyWordOffset] = useState<number>(0);

  useEffect(() => {
    setDailyWordOffset(0);
  }, [activeLanguage.code]);

  useEffect(() => {
    initializeSampleData();
  }, []);

  // Compute daily learned progress (default daily target: 20 words)
  const DAILY_TARGET = 20;
  const { learnedToday, dailyPercent } = useMemo(() => {
    if (!isAuthenticated) {
      return { learnedToday: 0, dailyPercent: 0 };
    }
    const todayStr = new Date().toISOString().slice(0, 10);
    let count = 0;
    for (const item of Object.values(progress)) {
      if (item?.learned && item.learnedAt && item.learnedAt.startsWith(todayStr)) {
        count++;
      }
    }
    const pct = Math.min(100, Math.round((count / DAILY_TARGET) * 100));
    return { learnedToday: count, dailyPercent: pct };
  }, [progress, isAuthenticated]);

  // Resolve current in-progress lesson strictly for the logged-in account
  useEffect(() => {
    if (!isLanguageChosen || !isAuthenticated || !user) {
      setInProgressLesson(null);
      return;
    }

    let mounted = true;
    async function resolveContinueLesson() {
      try {
        const repo = getCurriculumRepository();
        const groups = await repo.getCurriculums(activeLanguage.code);

        let bestMatch: (ActiveLessonSummary & { latestLearnedAt: number }) | null = null;

        for (const group of groups || []) {
          for (const book of group.books || []) {
            for (const lesson of book.lessons || []) {
              const vocabIds = (lesson.vocabulary || []).map((v: any) => v.id).filter(Boolean);
              const grammarIds = (lesson.grammarPoints || []).map((g: any) => g.id).filter(Boolean);
              const kanjiIds = (lesson.kanjiItems || []).map((k: any) => k.id).filter(Boolean);

              const totalItems = vocabIds.length + grammarIds.length + kanjiIds.length;
              if (totalItems === 0) continue;

              let learnedItems = 0;
              let latestLearnedAt = 0;

              for (const id of vocabIds) {
                const p = progress[id];
                if (p?.learned) {
                  learnedItems++;
                  if (p.learnedAt) {
                    const ts = Date.parse(p.learnedAt);
                    if (!Number.isNaN(ts) && ts > latestLearnedAt) latestLearnedAt = ts;
                  }
                }
              }

              for (const id of grammarIds) {
                const p = grammarProgress[id];
                if (p?.learned) {
                  learnedItems++;
                  if (p.learnedAt) {
                    const ts = Date.parse(p.learnedAt);
                    if (!Number.isNaN(ts) && ts > latestLearnedAt) latestLearnedAt = ts;
                  }
                }
              }

              for (const id of kanjiIds) {
                const p = kanjiProgress[id];
                if (p?.learned) {
                  learnedItems++;
                  if (p.learnedAt) {
                    const ts = Date.parse(p.learnedAt);
                    if (!Number.isNaN(ts) && ts > latestLearnedAt) latestLearnedAt = ts;
                  }
                }
              }

              // Only show lessons that the logged-in user has actually started and not yet finished
              if (learnedItems > 0 && learnedItems < totalItems) {
                const pct = Math.round((learnedItems / totalItems) * 100);
                if (!bestMatch || latestLearnedAt > bestMatch.latestLearnedAt) {
                  bestMatch = {
                    title: `${lesson.name} · ${book.name}`,
                    href: `/curriculum/${lesson.id}`,
                    percent: pct,
                    learned: learnedItems,
                    total: totalItems,
                    latestLearnedAt,
                  };
                }
              }
            }
          }
        }

        if (mounted) {
          if (bestMatch) {
            setInProgressLesson({
              title: bestMatch.title,
              href: bestMatch.href,
              percent: bestMatch.percent,
              learned: bestMatch.learned,
              total: bestMatch.total,
            });
          } else {
            setInProgressLesson(null);
          }
        }
      } catch {
        if (mounted) setInProgressLesson(null);
      }
    }

    resolveContinueLesson();
    return () => {
      mounted = false;
    };
  }, [activeLanguage.code, isLanguageChosen, isAuthenticated, user, progress, grammarProgress, kanjiProgress]);

  const ttsLang =
    activeLanguage.code === "en"
      ? "en-US"
      : activeLanguage.code === "de"
      ? "de-DE"
      : activeLanguage.code === "ko"
      ? "ko-KR"
      : activeLanguage.code === "zh"
      ? "zh-CN"
      : "ja-JP";

  // Build Word of the Day pool from user's notebooks for the active language (prioritize unlearned words)
  const dailyWordPool = useMemo<DailyWordItem[]>(() => {
    const unlearned: DailyWordItem[] = [];
    const allNotebookWords: DailyWordItem[] = [];

    for (const nb of notebooks) {
      for (const v of nb.vocabulary || []) {
        const mainWord = (v.kanji || v.hiragana || "").trim();
        if (!mainWord) continue;

        const reading =
          v.kanji && v.hiragana && v.kanji.trim() !== v.hiragana.trim()
            ? v.hiragana.trim()
            : undefined;

        const metaParts: string[] = [];
        if (v.wordType) metaParts.push(v.wordType);
        if (v.onyomi) metaParts.push(`Hán Việt: ${v.onyomi}`);
        if (v.phonetic && v.phonetic !== reading) metaParts.push(v.phonetic);

        const item: DailyWordItem = {
          word: mainWord,
          reading,
          meta: metaParts.join(" · ") || `Sổ tay ${activeLanguage.name}`,
          meaning: v.meaning || "Chưa có nghĩa",
          ttsLang,
          notebookId: nb.id,
          notebookName: nb.name,
          fromNotebook: true,
        };

        allNotebookWords.push(item);
        if (!progress[v.id]?.learned) {
          unlearned.push(item);
        }
      }
    }

    if (unlearned.length > 0) return unlearned;
    if (allNotebookWords.length > 0) return allNotebookWords;
    return DAILY_WORDS_BY_LANG[activeLanguage.code] || DAILY_WORDS_BY_LANG.ja;
  }, [notebooks, progress, activeLanguage.code, activeLanguage.name, ttsLang]);

  // Show the language-agnostic landing page for first-time / no-language-set users
  if (!isLanguageChosen) {
    return <LanguageLandingPage />;
  }

  // Pick deterministic word for today + user manual offset
  const todaySeed = (() => {
    const d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  })();
  const dailyWord = dailyWordPool[(todaySeed + dailyWordOffset) % dailyWordPool.length];

  const speakWord = (text: string, lang: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  };

  const levelBadgeText =
    activeLanguage.code === "en"
      ? "IELTS 7.0 · Lộ trình Tiếng Anh"
      : activeLanguage.code === "de"
      ? "Goethe A1–B2 · Lộ trình Tiếng Đức"
      : activeLanguage.code === "ko"
      ? "TOPIK I–II · Lộ trình Tiếng Hàn"
      : activeLanguage.code === "zh"
      ? "HSK 1–6 · Lộ trình Tiếng Trung"
      : "JLPT N5–N2 · Lộ trình Tiếng Nhật";

  const LEVEL_CARDS =
    activeLanguage.code === "de"
      ? [
          { level: "A1", title: "Goethe A1", desc: "Từ vựng Sơ cấp A1, Quán từ Der/Die/Das, Chia động từ hiện tại" },
          { level: "A2", title: "Goethe A2", desc: "Từ vựng A2, Mệnh đề phụ weil/dass, Động từ tình thái quá khứ" },
          { level: "B1", title: "Goethe B1", desc: "Từ vựng B1, Động từ giả định Konjunktiv II, Thụ động Passiv" },
          { level: "B2", title: "Goethe B2", desc: "Từ vựng B2 nâng cao, Cấu trúc câu kép phức hợp" },
        ]
      : activeLanguage.code === "en"
      ? [
          { level: "A1", title: "Beginner A1", desc: "Từ vựng & Cấu trúc cơ bản nhất của Oxford 3000" },
          { level: "A2", title: "Elementary A2", desc: "Giao tiếp hàng ngày cơ bản, thì Quá khứ đơn & Tương lai" },
          { level: "B1", title: "Intermediate B1", desc: "Từ vựng học thuật trung cấp, thì Hiện tại hoàn thành" },
          { level: "B2", title: "Upper-Int B2", desc: "Từ vựng IELTS/TOEIC phổ thông, câu điều kiện phức tạp" },
        ]
      : [
          { level: "N5", title: "Sơ cấp 1", desc: "Minna no Nihongo I (Bài 1–25) & 100 Kanji sơ cấp" },
          { level: "N4", title: "Sơ cấp 2", desc: "Minna no Nihongo II (Bài 26–50) & 300 Kanji sơ cấp" },
          { level: "N3", title: "Trung cấp 1", desc: "Soumatome / Shinkanzen N3 & 650 Kanji trung cấp" },
          { level: "N2", title: "Trung cấp 2", desc: "Shinkanzen Master N2, Kính ngữ & 1,000+ Kanji" },
        ];

  // Progress Ring geometry
  const ringRadius = 32;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (dailyPercent / 100) * ringCircumference;
  const remainingToday = Math.max(0, DAILY_TARGET - learnedToday);

  return (
    <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
      {/* Row 1: Top Bento Grid (Hero Welcome + Word of the Day) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Left: Hero Welcome Card */}
        <div className="lg:col-span-7 rounded-2xl bg-[#F4F8FF] border border-[#DCE7FF] p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5">
          <div className="flex items-start justify-between gap-3 sm:gap-4">
            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#FFE4E8] text-[#C81E45] text-[10px] sm:text-[11px] font-semibold">
                {levelBadgeText}
              </span>
              <h1 className="text-lg sm:text-2xl font-bold text-[#111827] tracking-tight mt-2.5 sm:mt-3">
                Xin chào, {user ? user.username : "Học viên"}!
              </h1>
              <p className="text-xs sm:text-[13px] text-[#4B5563] mt-1.5 leading-relaxed max-w-md">
                {remainingToday > 0
                  ? `Hôm nay bạn đã ôn ${learnedToday} từ. Hoàn thành thêm ${remainingToday} từ nữa để đạt mục tiêu ngày và giữ vững chuỗi streak.`
                  : `Xuất sắc! Bạn đã hoàn thành mục tiêu ${DAILY_TARGET} từ hôm nay và duy trì chuỗi streak học tập.`}
              </p>
            </div>

            {/* Circular Daily Goal Ring */}
            <div className="relative w-[84px] h-[84px] shrink-0 hidden xs:flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 80 80">
                <circle
                  cx="40"
                  cy="40"
                  r={ringRadius}
                  fill="none"
                  stroke="#DDE6F5"
                  strokeWidth="6.5"
                />
                <circle
                  cx="40"
                  cy="40"
                  r={ringRadius}
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-sm font-bold text-[#111827] leading-none">{dailyPercent}%</span>
                <span className="text-[10px] font-medium text-[#6B7280] mt-1 leading-none">
                  {learnedToday}/{DAILY_TARGET} từ
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/flashcard/all?daily50=true"
              className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs sm:text-[13px] font-semibold transition-colors"
            >
              Ôn Flashcard ngay
            </Link>
            <Link
              href="/curriculum"
              className="px-5 py-2.5 rounded-xl bg-white hover:bg-gray-50 text-[#374151] border border-[#D1D5DB] text-xs sm:text-[13px] font-semibold transition-colors"
            >
              Tiếp tục giáo trình
            </Link>
          </div>
        </div>

        {/* Right: Word of the Day Card (Pulled from User's Notebooks) */}
        <div className="lg:col-span-5 rounded-2xl bg-white border border-[#EAECEF] p-4 sm:p-6 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="inline-flex items-center px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10px] sm:text-[11px] font-semibold shrink-0">
                  Từ vựng hôm nay
                </span>
                {dailyWord.fromNotebook && (
                  <span className="text-[10px] font-semibold text-[#6B7280] truncate">
                    · Sổ tay
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {dailyWordPool.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setDailyWordOffset((prev) => prev + 1)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[#E5E7EB] bg-white hover:bg-gray-50 text-[#6B7280] hover:text-[#111827] text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer"
                    title="Đổi từ khác trong sổ tay"
                  >
                    <RefreshIcon className="w-3 h-3" />
                    <span className="hidden sm:inline">Đổi</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => speakWord(dailyWord.word, dailyWord.ttsLang)}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-xl border border-[#E5E7EB] bg-white hover:bg-gray-50 text-[#374151] text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer"
                >
                  <VolumeIcon className="w-3.5 h-3.5 text-[#6B7280]" />
                  <span>Nghe</span>
                </button>
              </div>
            </div>

            {dailyWord.reading && (
              <div className="text-[11px] font-semibold text-[#C81E45] tracking-wider font-jp">
                {dailyWord.reading}
              </div>
            )}
            <div className="text-xl sm:text-[26px] font-bold text-[#111827] font-jp leading-tight mt-0.5">
              {dailyWord.word}
            </div>
            <div className="text-[11px] text-[#6B7280] mt-1">
              {dailyWord.romaji ? `${dailyWord.romaji} · ${dailyWord.meta}` : dailyWord.meta}
            </div>
            <p className="text-[13px] sm:text-sm font-semibold text-[#111827] mt-2">
              {dailyWord.meaning}
            </p>
          </div>

          {dailyWord.fromNotebook && dailyWord.notebookId ? (
            <Link
              href={`/notebooks/${dailyWord.notebookId}`}
              className="rounded-xl bg-[#F8F9FA] hover:bg-[#FFF1F3]/60 border border-[#F1F3F5] hover:border-[#FBD5DC] px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors"
            >
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Nguồn từ vựng
                </div>
                <div className="text-xs font-semibold text-[#111827] truncate mt-0.5">
                  Sổ tay: {dailyWord.notebookName}
                </div>
              </div>
              <span className="text-xs font-semibold text-[#C81E45] shrink-0">Mở sổ →</span>
            </Link>
          ) : (
            <div className="rounded-xl bg-[#F8F9FA] border border-[#F1F3F5] px-3.5 py-2.5">
              {dailyWord.example && (
                <div className="text-xs font-semibold text-[#111827] font-jp">{dailyWord.example}</div>
              )}
              {dailyWord.exampleVi && (
                <div className="text-[11px] text-[#6B7280] mt-0.5">{dailyWord.exampleVi}</div>
              )}
              <Link
                href="/notebooks"
                className="inline-block text-[11px] font-semibold text-[#C81E45] hover:underline mt-1.5"
              >
                + Lưu từ vào sổ tay để học từ của riêng bạn →
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Row 2: 4 Quick Action Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          href="/search"
          className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#FBD5DC] hover:shadow-xs transition-all flex items-center gap-3.5"
        >
          <div className="w-10 h-10 rounded-xl bg-[#FFF1F3] text-[#C81E45] flex items-center justify-center shrink-0">
            <SearchIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#C81E45] transition-colors truncate">
              Tra từ điển
            </h3>
            <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Tra cứu & lưu từ</p>
          </div>
        </Link>

        {activeLanguage.code === "ja" ? (
          <Link
            href="/conjugation"
            className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#FDE68A] hover:shadow-xs transition-all flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
              <ShuffleIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#B45309] transition-colors truncate">
                Chia 13 thể
              </h3>
              <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Bảng & đố vui</p>
            </div>
          </Link>
        ) : (
          <Link
            href="/practice"
            className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#FDE68A] hover:shadow-xs transition-all flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
              <StarIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#B45309] transition-colors truncate">
                Luyện chuyên sâu
              </h3>
              <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Phản xạ & bài tập</p>
            </div>
          </Link>
        )}

        {activeLanguage.code === "ja" ? (
          <Link
            href="/exam"
            className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#C7D2FE] hover:shadow-xs transition-all flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] text-[#4338CA] flex items-center justify-center shrink-0">
              <FileTextIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#4338CA] transition-colors truncate">
                Luyện thi JLPT
              </h3>
              <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Trắc nghiệm nhanh</p>
            </div>
          </Link>
        ) : (
          <Link
            href="/curriculum"
            className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#C7D2FE] hover:shadow-xs transition-all flex items-center gap-3.5"
          >
            <div className="w-10 h-10 rounded-xl bg-[#EEF2FF] text-[#4338CA] flex items-center justify-center shrink-0">
              <BookOpenIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#4338CA] transition-colors truncate">
                Giáo trình
              </h3>
              <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Học theo lộ trình</p>
            </div>
          </Link>
        )}

        <Link
          href="/translate"
          className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#A7F3D0] hover:shadow-xs transition-all flex items-center gap-3.5"
        >
          <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] text-[#047857] flex items-center justify-center shrink-0">
            <GlobeIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-[13px] font-bold text-[#111827] group-hover:text-[#047857] transition-colors truncate">
              Dịch văn bản
            </h3>
            <p className="text-[11px] text-[#6B7280] truncate mt-0.5">Song ngữ tức thì</p>
          </div>
        </Link>
      </div>

      {/* Row 3: Continue In-Progress Lesson Card */}
      {inProgressLesson && (
        <div className="bg-white rounded-2xl p-5 border border-[#EAECEF] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#9CA3AF]">
              BÀI HỌC DANG DỞ
            </div>
            <h3 className="text-sm sm:text-[15px] font-bold text-[#111827] mt-1 truncate">
              {inProgressLesson.title}
            </h3>
            <div className="mt-2.5 w-full max-w-sm h-1.5 bg-[#F1F3F5] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#C81E45] rounded-full transition-all duration-500"
                style={{ width: `${inProgressLesson.percent}%` }}
              />
            </div>
          </div>

          <Link
            href={inProgressLesson.href}
            className="px-4 py-2 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] border border-[#FBD5DC] text-xs font-bold transition-colors shrink-0 text-center"
          >
            Học tiếp ({inProgressLesson.percent}%)
          </Link>
        </div>
      )}

      {/* Row 4: Roadmap Levels + Personal Notebooks */}
      <div className={`grid grid-cols-1 ${notebooks.length > 0 ? "lg:grid-cols-12" : ""} gap-5 items-start pt-1`}>
        {/* Left: Roadmap Level Cards */}
        <div className={`${notebooks.length > 0 ? "lg:col-span-8" : "w-full"} space-y-3`}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#111827]">
              Lộ trình theo cấp độ · {activeLanguage.name}
            </h2>
            <Link href="/curriculum" className="text-xs font-semibold text-[#C81E45] hover:underline">
              Xem giáo trình →
            </Link>
          </div>

          <div className={`grid grid-cols-1 sm:grid-cols-2 ${notebooks.length > 0 ? "" : "lg:grid-cols-4"} gap-3.5`}>
            {LEVEL_CARDS.map((card) => (
              <Link
                key={card.level}
                href={`/curriculum?level=${card.level}`}
                className="group bg-white rounded-2xl p-4 border border-[#EAECEF] hover:border-[#FBD5DC] hover:shadow-xs transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="px-2.5 py-1 rounded-lg bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] text-xs font-bold">
                      {card.level}
                    </span>
                    <span className="text-xs text-[#9CA3AF] group-hover:text-[#C81E45] transition-colors font-semibold">
                      Vào lộ trình →
                    </span>
                  </div>
                  <h3 className="font-bold text-[#111827] text-sm group-hover:text-[#C81E45] transition-colors">
                    {card.title}
                  </h3>
                  <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">{card.desc}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Right: Personal Notebooks */}
        {notebooks.length > 0 && (
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF]">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-[#111827] text-sm flex items-center gap-2">
                  <BookmarkIcon className="w-4 h-4 text-[#C81E45]" />
                  <span>Sổ tay {activeLanguage.name} ({notebooks.length})</span>
                </h3>
                <Link href="/notebooks" className="text-xs text-[#C81E45] font-semibold hover:underline">
                  Tất cả →
                </Link>
              </div>
              <div className="space-y-2">
                {notebooks.slice(0, 4).map((n) => (
                  <Link
                    key={n.id}
                    href={`/notebooks/${n.id}`}
                    className="p-3 rounded-xl bg-[#F8F9FA] hover:bg-[#FFF1F3]/60 border border-transparent hover:border-[#FBD5DC] transition-all flex items-center justify-between"
                  >
                    <div className="min-w-0">
                      <h4 className="font-semibold text-xs text-[#111827] truncate">{n.name}</h4>
                      <p className="text-[11px] text-[#6B7280] mt-0.5">{n.vocabulary.length} từ vựng</p>
                    </div>
                    <span className="text-xs text-[#C81E45] font-semibold shrink-0 ml-2">Mở →</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

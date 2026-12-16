"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  CONJUGATION_FORMS_THEORY,
  CONJUGATION_FORM_KEYS,
  ConjugationFormKey,
  JapaneseVerbItem,
  PRESET_JAPANESE_VERBS,
  VERB_GROUPS_OVERVIEW,
  VerbGroup,
} from "@/lib/japaneseConjugation";
import AddToNotebookModal from "@/components/AddToNotebookModal";
import { checkAuthStatus } from "@/lib/syncService";

type ActiveTab = "theory" | "practice" | "ai-vocab";
type TheoryViewMode = "detail" | "cheatsheet";
type PracticeMode = "quiz" | "typing" | "matrix";

interface QuizQuestion {
  verb: JapaneseVerbItem;
  targetFormKey: ConjugationFormKey;
  targetFormTitle: string;
  targetFormJp: string;
  correctKanji: string;
  correctHiragana: string;
  correctRomaji: string;
  ruleApplied: string;
  options: {
    kanji: string;
    hiragana: string;
    formLabel: string;
    isCorrect: boolean;
  }[];
}

const STORAGE_KEY_AI_VERBS = "dland_japanese_conjugation_ai_verbs_v1";

const VOWEL_COLUMNS = [
  {
    col: "Cột A (あ段)",
    accent: "text-[#C81E45]",
    items: [
      "Thể ない (+ ない)",
      "Bị động (+ れる)",
      "Sai khiến (+ せる)",
      "Sai khiến BĐ (+ される)",
    ],
    note: "Riêng う đổi thành わ",
  },
  {
    col: "Cột I (い段)",
    accent: "text-[#111827]",
    items: [
      "Thể ます (+ ます)",
      "Gốc ghép 〜たい, 〜ながら, 〜やすい",
      "Biến âm sang Thể て / Thể た",
    ],
  },
  {
    col: "Cột U (う段)",
    accent: "text-[#111827]",
    items: ["Thể Từ điển (nguyên mẫu)", "Thể Cấm chỉ (nguyên mẫu + な)"],
  },
  {
    col: "Cột E (え段)",
    accent: "text-[#111827]",
    items: [
      "Thể Khả năng (+ る)",
      "Thể Điều kiện (+ ば)",
      "Thể Mệnh lệnh (giữ nguyên cột E)",
    ],
  },
  {
    col: "Cột O (お段)",
    accent: "text-[#111827]",
    items: ["Thể Ý chí (+ う)", "VD: 書く → 書こう, 行く → 行こう"],
  },
];

function SpeakerIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  );
}

export default function JapaneseConjugationPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("theory");

  // Verb bank: Preset + AI generated
  const [aiVerbs, setAiVerbs] = useState<JapaneseVerbItem[]>([]);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiBannerMsg, setAiBannerMsg] = useState<string | null>(null);

  // AI Generator Filters
  const [aiLevel, setAiLevel] = useState<string>("ALL");
  const [aiGroup, setAiGroup] = useState<string>("ALL");
  const [aiCount, setAiCount] = useState<number>(6);
  const [aiTopic, setAiTopic] = useState<string>("");

  // Theory Tab State
  const [theoryViewMode, setTheoryViewMode] = useState<TheoryViewMode>("detail");
  const [showFoundation, setShowFoundation] = useState(false);
  const [theorySearch, setTheorySearch] = useState("");
  const [activeTheoryKey, setActiveTheoryKey] = useState<ConjugationFormKey>(
    CONJUGATION_FORMS_THEORY[0].key
  );

  // AI Vocab Explorer State
  const [vocabSearch, setVocabSearch] = useState("");
  const [vocabGroupFilter, setVocabGroupFilter] = useState<string>("ALL");
  const [vocabSourceFilter, setVocabSourceFilter] = useState<"ALL" | "ai" | "preset">("ALL");
  const [selectedVerbId, setSelectedVerbId] = useState<string>(
    PRESET_JAPANESE_VERBS[0]?.id || ""
  );
  const [notebookWord, setNotebookWord] = useState<{
    kanji: string;
    hiragana: string;
    meaning: string;
    wordType?: "Động từ";
  } | null>(null);

  // Practice Tab State
  const [practiceMode, setPracticeMode] = useState<PracticeMode>("quiz");
  const [showPracticeFilters, setShowPracticeFilters] = useState(false);
  const [practiceGroupFilter, setPracticeGroupFilter] = useState<string>("ALL");
  const [practiceSelectedForms, setPracticeSelectedForms] = useState<ConjugationFormKey[]>(
    CONJUGATION_FORM_KEYS
  );

  // Quiz & Typing State
  const [currentQuestion, setCurrentQuestion] = useState<QuizQuestion | null>(null);
  const [selectedOptionIdx, setSelectedOptionIdx] = useState<number | null>(null);
  const [typingInput, setTypingInput] = useState("");
  const [typingChecked, setTypingChecked] = useState(false);
  const [typingIsCorrect, setTypingIsCorrect] = useState(false);
  const [showTypingHint, setShowTypingHint] = useState(false);
  const [score, setScore] = useState({ correct: 0, total: 0, streak: 0 });

  // Matrix (Full 13 forms) Drill State
  const [matrixVerb, setMatrixVerb] = useState<JapaneseVerbItem>(
    PRESET_JAPANESE_VERBS[0]
  );
  const [matrixInputs, setMatrixInputs] = useState<Record<ConjugationFormKey, string>>(
    {} as Record<ConjugationFormKey, string>
  );
  const [matrixChecked, setMatrixChecked] = useState(false);

  // Load saved AI verbs from localStorage (scoped to logged-in user)
  useEffect(() => {
    const loadAiVerbs = () => {
      if (!checkAuthStatus()) {
        setAiVerbs([]);
        return;
      }
      try {
        const raw = localStorage.getItem(STORAGE_KEY_AI_VERBS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setAiVerbs(parsed);
            return;
          }
        }
        setAiVerbs([]);
      } catch {
        setAiVerbs([]);
      }
    };
    loadAiVerbs();
    window.addEventListener("auth-state-changed", loadAiVerbs);
    window.addEventListener("storage", loadAiVerbs);
    return () => {
      window.removeEventListener("auth-state-changed", loadAiVerbs);
      window.removeEventListener("storage", loadAiVerbs);
    };
  }, []);

  // Combined non-duplicate verb bank
  const allVerbs = useMemo(() => {
    const map = new Map<string, JapaneseVerbItem>();
    for (const v of aiVerbs) {
      const key = `${v.kanji}|${v.hiragana}`;
      if (!map.has(key)) map.set(key, v);
    }
    for (const v of PRESET_JAPANESE_VERBS) {
      const key = `${v.kanji}|${v.hiragana}`;
      if (!map.has(key)) map.set(key, v);
    }
    return Array.from(map.values());
  }, [aiVerbs]);

  const speakJapanese = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ja-JP";
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  }, []);

  // Generate new unique AI verbs
  const handleGenerateAiVerbs = useCallback(
    async (options?: { customCount?: number; switchToVerb?: boolean; forPractice?: boolean }) => {
      if (isGeneratingAi) return;
      setIsGeneratingAi(true);
      setAiError(null);
      setAiBannerMsg(null);

      try {
        const excludeWords = allVerbs.flatMap((v) => [v.kanji, v.hiragana]);
        const countToRequest = options?.customCount || aiCount;

        const res = await fetch("/api/conjugation/generate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Silent-Loading": "1",
          },
          body: JSON.stringify({
            count: countToRequest,
            jlptLevel: aiLevel,
            groupFilter: options?.forPractice ? practiceGroupFilter : aiGroup,
            excludeWords,
            topic: aiTopic,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Lỗi khi tạo từ vựng AI.");
        }

        const newVerbs: JapaneseVerbItem[] = Array.isArray(data.verbs) ? data.verbs : [];

        if (newVerbs.length === 0) {
          setAiError("Không tìm thấy thêm động từ mới phù hợp bộ lọc. Hãy thử đổi nhóm hoặc cấp độ.");
          return;
        }

        setAiVerbs((prev) => {
          const existingKeys = new Set(prev.map((v) => `${v.kanji}|${v.hiragana}`));
          const uniqueNew = newVerbs.filter(
            (v) => !existingKeys.has(`${v.kanji}|${v.hiragana}`)
          );
          const updated = [...uniqueNew, ...prev];
          try {
            localStorage.setItem(STORAGE_KEY_AI_VERBS, JSON.stringify(updated));
          } catch {
            // ignore quota error
          }
          return updated;
        });

        setAiBannerMsg(
          `Đã tạo thành công ${newVerbs.length} động từ mới (không trùng) kèm đầy đủ 13 thể.`
        );

        if (options?.switchToVerb !== false && newVerbs[0]) {
          setSelectedVerbId(newVerbs[0].id);
        }

        if (options?.forPractice && newVerbs[0] && practiceMode === "matrix") {
          setMatrixVerb(newVerbs[0]);
          setMatrixInputs({} as Record<ConjugationFormKey, string>);
          setMatrixChecked(false);
        }
      } catch (err: unknown) {
        setAiError(err instanceof Error ? err.message : "Không thể kết nối AI lúc này.");
      } finally {
        setIsGeneratingAi(false);
      }
    },
    [allVerbs, aiCount, aiGroup, aiLevel, aiTopic, isGeneratingAi, practiceGroupFilter, practiceMode]
  );

  // Filtered pool for practice
  const practiceVerbPool = useMemo(() => {
    return allVerbs.filter((v) => {
      if (practiceGroupFilter === "ALL") return true;
      if (practiceGroupFilter === "EXCEPTION") return !!v.isException;
      return String(v.group) === practiceGroupFilter;
    });
  }, [allVerbs, practiceGroupFilter]);

  // Build a random quiz/typing question
  const generateNextQuestion = useCallback(() => {
    const pool = practiceVerbPool.length > 0 ? practiceVerbPool : allVerbs;
    const activeForms =
      practiceSelectedForms.length > 0 ? practiceSelectedForms : CONJUGATION_FORM_KEYS;

    const randomVerb = pool[Math.floor(Math.random() * pool.length)];
    const targetFormKey = activeForms[Math.floor(Math.random() * activeForms.length)];
    const theoryMeta = CONJUGATION_FORMS_THEORY.find((f) => f.key === targetFormKey)!;
    const correctDetail = randomVerb.conjugations[targetFormKey];

    const distractorKeys = CONJUGATION_FORM_KEYS.filter(
      (k) =>
        k !== targetFormKey &&
        randomVerb.conjugations[k].hiragana !== correctDetail.hiragana
    ).sort(() => Math.random() - 0.5);

    const chosenDistractors = distractorKeys.slice(0, 3).map((k) => {
      const meta = CONJUGATION_FORMS_THEORY.find((f) => f.key === k)!;
      const d = randomVerb.conjugations[k];
      return {
        kanji: d.kanji,
        hiragana: d.hiragana,
        formLabel: meta.shortName,
        isCorrect: false,
      };
    });

    const options = [
      {
        kanji: correctDetail.kanji,
        hiragana: correctDetail.hiragana,
        formLabel: theoryMeta.shortName,
        isCorrect: true,
      },
      ...chosenDistractors,
    ].sort(() => Math.random() - 0.5);

    setCurrentQuestion({
      verb: randomVerb,
      targetFormKey,
      targetFormTitle: theoryMeta.nameVi,
      targetFormJp: theoryMeta.nameJp,
      correctKanji: correctDetail.kanji,
      correctHiragana: correctDetail.hiragana,
      correctRomaji: correctDetail.romaji,
      ruleApplied: correctDetail.ruleApplied,
      options,
    });
    setSelectedOptionIdx(null);
    setTypingInput("");
    setTypingChecked(false);
    setTypingIsCorrect(false);
    setShowTypingHint(false);
  }, [allVerbs, practiceSelectedForms, practiceVerbPool]);

  useEffect(() => {
    if (!currentQuestion) {
      generateNextQuestion();
    }
  }, [currentQuestion, generateNextQuestion]);

  const handleSelectQuizOption = (idx: number) => {
    if (selectedOptionIdx !== null || !currentQuestion) return;
    setSelectedOptionIdx(idx);
    const isCorrect = currentQuestion.options[idx].isCorrect;
    setScore((prev) => ({
      correct: prev.correct + (isCorrect ? 1 : 0),
      total: prev.total + 1,
      streak: isCorrect ? prev.streak + 1 : 0,
    }));
  };

  const handleCheckTyping = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!currentQuestion || typingChecked) return;
    const clean = typingInput.trim().toLowerCase();
    if (!clean) return;

    const isMatch =
      clean === currentQuestion.correctKanji.toLowerCase() ||
      clean === currentQuestion.correctHiragana.toLowerCase() ||
      clean === currentQuestion.correctRomaji.toLowerCase();

    setTypingChecked(true);
    setTypingIsCorrect(isMatch);
    setScore((prev) => ({
      correct: prev.correct + (isMatch ? 1 : 0),
      total: prev.total + 1,
      streak: isMatch ? prev.streak + 1 : 0,
    }));
  };

  const pickRandomMatrixVerb = () => {
    const pool = practiceVerbPool.length > 0 ? practiceVerbPool : allVerbs;
    const candidates = pool.filter((v) => v.id !== matrixVerb.id);
    const next =
      candidates.length > 0
        ? candidates[Math.floor(Math.random() * candidates.length)]
        : pool[0];
    setMatrixVerb(next);
    setMatrixInputs({} as Record<ConjugationFormKey, string>);
    setMatrixChecked(false);
  };

  const checkMatrixFormMatch = (
    verb: JapaneseVerbItem,
    key: ConjugationFormKey,
    inputVal: string
  ) => {
    const clean = (inputVal || "").trim().toLowerCase();
    if (!clean) return false;
    const detail = verb.conjugations[key];
    return (
      clean === detail.kanji.toLowerCase() ||
      clean === detail.hiragana.toLowerCase() ||
      clean === detail.romaji.toLowerCase()
    );
  };

  // Filtered theory forms
  const filteredTheoryForms = useMemo(() => {
    const q = theorySearch.toLowerCase().trim();
    if (!q) return CONJUGATION_FORMS_THEORY;
    return CONJUGATION_FORMS_THEORY.filter(
      (form) =>
        form.nameVi.toLowerCase().includes(q) ||
        form.nameJp.toLowerCase().includes(q) ||
        form.shortName.toLowerCase().includes(q) ||
        form.summary.toLowerCase().includes(q) ||
        form.rules.group1.toLowerCase().includes(q)
    );
  }, [theorySearch]);

  const activeTheoryForm = useMemo(() => {
    return (
      filteredTheoryForms.find((f) => f.key === activeTheoryKey) ||
      filteredTheoryForms[0] ||
      CONJUGATION_FORMS_THEORY[0]
    );
  }, [filteredTheoryForms, activeTheoryKey]);

  const activeTheoryIndex = CONJUGATION_FORMS_THEORY.findIndex(
    (f) => f.key === activeTheoryForm.key
  );

  // Filtered vocab list in Tab 3
  const filteredVocabList = useMemo(() => {
    return allVerbs.filter((v) => {
      if (vocabSourceFilter !== "ALL" && v.source !== vocabSourceFilter) return false;
      if (vocabGroupFilter === "EXCEPTION" && !v.isException) return false;
      if (
        vocabGroupFilter !== "ALL" &&
        vocabGroupFilter !== "EXCEPTION" &&
        String(v.group) !== vocabGroupFilter
      ) {
        return false;
      }
      if (!vocabSearch.trim()) return true;
      const q = vocabSearch.toLowerCase();
      return (
        v.kanji.toLowerCase().includes(q) ||
        v.hiragana.toLowerCase().includes(q) ||
        v.romaji.toLowerCase().includes(q) ||
        v.meaning.toLowerCase().includes(q)
      );
    });
  }, [allVerbs, vocabGroupFilter, vocabSearch, vocabSourceFilter]);

  const selectedVerb = useMemo(() => {
    return (
      allVerbs.find((v) => v.id === selectedVerbId) ||
      filteredVocabList[0] ||
      allVerbs[0]
    );
  }, [allVerbs, filteredVocabList, selectedVerbId]);

  const togglePracticeForm = (key: ConjugationFormKey) => {
    setPracticeSelectedForms((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev;
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
    setCurrentQuestion(null);
  };

  const getGroupBadge = (group: VerbGroup, isException?: boolean) => {
    if (group === 1) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#F3F4F6] text-[#374151] border border-[#E5E7EB]">
          Nhóm I (五段){isException ? " · Ngoại lệ" : ""}
        </span>
      );
    }
    if (group === 2) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          Nhóm II (一段)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC]">
        Nhóm III (Bất quy tắc)
      </span>
    );
  };

  return (
    <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 pb-20 space-y-5">
      {/* Compact Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight">
            Luyện chia 13 thể động từ Tiếng Nhật
          </h1>
          <p className="text-xs sm:text-[13px] text-[#6B7280] mt-0.5">
            Phân nhóm động từ, công thức 13 thể chuẩn JLPT, luyện phản xạ và kho động từ AI ({allVerbs.length} từ).
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab("ai-vocab");
            handleGenerateAiVerbs({ switchToVerb: true });
          }}
          disabled={isGeneratingAi}
          className="self-start sm:self-auto px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs transition-colors disabled:opacity-60 cursor-pointer shrink-0"
        >
          {isGeneratingAi ? "Đang tạo động từ..." : "+ AI Tạo động từ mới"}
        </button>
      </div>

      {/* Underline Tab Bar */}
      <div className="flex items-center justify-between gap-4 border-b border-[#EAECEF]">
        <div className="flex items-center gap-6 overflow-x-auto no-scrollbar">
          {(
            [
              { id: "theory", label: "Lý thuyết 13 thể" },
              { id: "practice", label: "Thực hành chia thể" },
              { id: "ai-vocab", label: `Kho động từ AI (${allVerbs.length})` },
            ] as Array<{ id: ActiveTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`pb-2.5 text-xs sm:text-[13px] transition-colors border-b-2 -mb-[1px] whitespace-nowrap cursor-pointer ${
                activeTab === t.id
                  ? "border-[#C81E45] text-[#C81E45] font-bold"
                  : "border-transparent text-[#6B7280] hover:text-[#111827] font-semibold"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === "theory" && (
          <div className="hidden sm:flex items-center gap-1 pb-2 shrink-0">
            <button
              type="button"
              onClick={() => setTheoryViewMode("detail")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                theoryViewMode === "detail"
                  ? "bg-[#111827] text-white"
                  : "text-[#6B7280] hover:bg-[#F3F4F6]"
              }`}
            >
              Chi tiết từng thể
            </button>
            <button
              type="button"
              onClick={() => setTheoryViewMode("cheatsheet")}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                theoryViewMode === "cheatsheet"
                  ? "bg-[#111827] text-white"
                  : "text-[#6B7280] hover:bg-[#F3F4F6]"
              }`}
            >
              Bảng tóm tắt 13 thể
            </button>
          </div>
        )}
      </div>

      {/* =====================================================================
          TAB 1: LÝ THUYẾT 13 THỂ ĐỘNG TỪ (GỌN GÀNG, ĐẦY ĐỦ KIẾN THỨC)
         ===================================================================== */}
      {activeTab === "theory" && (
        <div className="space-y-4">
          {/* Collapsible Foundation Strip: 3 Verb Groups + 5 Vowel Columns */}
          <div className="rounded-2xl bg-white border border-[#EAECEF] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowFoundation((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FAFAFB] transition-colors cursor-pointer text-left"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold uppercase tracking-wider shrink-0">
                  Nền tảng
                </span>
                <span className="text-xs sm:text-[13px] font-bold text-[#111827]">
                  Cách phân biệt 3 Nhóm động từ & Sơ đồ 5 cột nguyên âm (a · i · u · e · o)
                </span>
              </div>
              <span className="text-xs font-semibold text-[#C81E45] shrink-0">
                {showFoundation ? "Thu gọn ▲" : "Xem kiến thức nền ▼"}
              </span>
            </button>

            {showFoundation && (
              <div className="px-4 pb-4 pt-3 border-t border-[#EAECEF] space-y-4 bg-[#FAFAFB]/50">
                {/* 3 Verb Groups */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                  {VERB_GROUPS_OVERVIEW.map((g) => (
                    <div
                      key={g.group}
                      className="rounded-xl p-3.5 bg-white border border-[#EAECEF] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        {getGroupBadge(g.group)}
                        <span className="text-[11px] font-semibold text-[#9CA3AF]">
                          Nhóm {g.group}
                        </span>
                      </div>
                      <h3 className="text-xs sm:text-[13px] font-bold text-[#111827]">
                        {g.title}
                      </h3>
                      <p className="text-xs text-[#6B7280] leading-relaxed">
                        {g.description}
                      </p>
                      <ul className="space-y-1 text-xs text-[#374151] pt-1 border-t border-[#F3F4F6]">
                        {g.identification.map((rule, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-[#C81E45] font-bold">·</span>
                            <span>{rule}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                {/* 5-Column Vowel Map for Group I */}
                <div className="rounded-xl bg-[#FFF5F6] border border-[#FBD5DC] p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-[#881337]">
                    Sơ đồ 5 cột nguyên âm (a · i · u · e · o) áp dụng cho Động từ Nhóm I
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                    {VOWEL_COLUMNS.map((c) => (
                      <div
                        key={c.col}
                        className="rounded-lg bg-white border border-[#FBD5DC]/70 p-2.5 space-y-1"
                      >
                        <div className={`text-xs font-extrabold ${c.accent}`}>{c.col}</div>
                        <ul className="space-y-0.5 text-[11px] text-[#4B5563]">
                          {c.items.map((item, i) => (
                            <li key={i}>• {item}</li>
                          ))}
                        </ul>
                        {c.note && (
                          <div className="text-[10.5px] font-semibold text-[#C81E45] pt-0.5">
                            *{c.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Mobile View Switcher */}
          <div className="flex sm:hidden items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTheoryViewMode("detail")}
              className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                theoryViewMode === "detail"
                  ? "bg-[#111827] text-white border-[#111827]"
                  : "bg-white text-[#4B5563] border-[#EAECEF]"
              }`}
            >
              Chi tiết từng thể
            </button>
            <button
              type="button"
              onClick={() => setTheoryViewMode("cheatsheet")}
              className={`flex-1 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                theoryViewMode === "cheatsheet"
                  ? "bg-[#111827] text-white border-[#111827]"
                  : "bg-white text-[#4B5563] border-[#EAECEF]"
              }`}
            >
              Bảng tóm tắt 13 thể
            </button>
          </div>

          {/* VIEW A: MASTER-DETAIL (Compact Index Left + Full Knowledge Sheet Right) */}
          {theoryViewMode === "detail" ? (
            <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-4 items-start">
              {/* Left Sidebar: Searchable 13-Form Index */}
              <div className="rounded-2xl bg-white border border-[#EAECEF] p-3 space-y-2.5 lg:sticky lg:top-4">
                <input
                  type="text"
                  value={theorySearch}
                  onChange={(e) => setTheorySearch(e.target.value)}
                  placeholder="Tìm nhanh thể (て, bị động...)"
                  className="w-full px-3 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-xs text-[#111827] focus:outline-none focus:bg-white focus:border-[#C81E45]"
                />
                <div className="space-y-0.5 max-h-[260px] lg:max-h-[560px] overflow-y-auto pr-0.5">
                  {filteredTheoryForms.map((f) => {
                    const isActive = f.key === activeTheoryForm.key;
                    return (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setActiveTheoryKey(f.key)}
                        className={`w-full px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          isActive
                            ? "bg-[#FFF1F3] text-[#C81E45] font-bold border border-[#FBD5DC]"
                            : "text-[#374151] hover:bg-[#F3F4F6] font-medium border border-transparent"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                              isActive
                                ? "bg-[#C81E45] text-white"
                                : "bg-[#F3F4F6] text-[#6B7280]"
                            }`}
                          >
                            {f.index}
                          </span>
                          <span className="text-xs truncate">{f.shortName}</span>
                          {f.nonVerbRules && (
                            <span
                              className={`px-1.5 py-0.2 rounded text-[9px] font-bold shrink-0 ${
                                isActive
                                  ? "bg-[#C81E45]/15 text-[#C81E45]"
                                  : "bg-blue-50 text-blue-700"
                              }`}
                              title="Có quy tắc chia cho Tính từ & Danh từ"
                            >
                              +TT/DT
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-[11px] shrink-0 ${
                            isActive ? "text-[#C81E45]/80" : "text-[#9CA3AF]"
                          }`}
                        >
                          {f.nameJp}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Panel: Focused Complete Form Sheet */}
              <div className="rounded-2xl bg-white border border-[#EAECEF] p-5 sm:p-6 space-y-5">
                {/* Form Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#EAECEF]">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-[#C81E45] text-white text-[11px] font-bold tabular-nums">
                        Thể {activeTheoryForm.index}/13
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-xs font-bold">
                        {activeTheoryForm.nameJp}
                      </span>
                    </div>
                    <h2 className="text-lg sm:text-xl font-extrabold text-[#111827] tracking-tight">
                      {activeTheoryForm.nameVi}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-[#4B5563] leading-relaxed">
                      {activeTheoryForm.summary}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={activeTheoryIndex <= 0}
                      onClick={() =>
                        setActiveTheoryKey(
                          CONJUGATION_FORMS_THEORY[activeTheoryIndex - 1].key
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-[#EAECEF] bg-white hover:bg-[#F3F4F6] disabled:opacity-40 text-xs font-bold text-[#374151] cursor-pointer"
                      title="Thể trước"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      disabled={activeTheoryIndex >= CONJUGATION_FORMS_THEORY.length - 1}
                      onClick={() =>
                        setActiveTheoryKey(
                          CONJUGATION_FORMS_THEORY[activeTheoryIndex + 1].key
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-[#EAECEF] bg-white hover:bg-[#F3F4F6] disabled:opacity-40 text-xs font-bold text-[#374151] cursor-pointer"
                      title="Thể tiếp theo"
                    >
                      →
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPracticeSelectedForms([activeTheoryForm.key]);
                        setCurrentQuestion(null);
                        setActiveTab("practice");
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      Luyện thể này →
                    </button>
                  </div>
                </div>

                {/* Section A: Structured 3-Group Conjugation Rules Table */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                    Quy tắc chia theo 3 nhóm động từ
                  </div>
                  <div className="rounded-xl border border-[#EAECEF] divide-y divide-[#EAECEF] overflow-hidden text-xs sm:text-[13px]">
                    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] bg-white">
                      <div className="px-3.5 py-2.5 bg-[#FAFAFB] font-bold text-[#111827] sm:border-r border-[#EAECEF]">
                        Nhóm I (五段)
                      </div>
                      <div className="px-3.5 py-2.5 text-[#374151] whitespace-pre-line leading-relaxed">
                        {activeTheoryForm.rules.group1}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] bg-white">
                      <div className="px-3.5 py-2.5 bg-[#FAFAFB] font-bold text-emerald-700 sm:border-r border-[#EAECEF]">
                        Nhóm II (一段)
                      </div>
                      <div className="px-3.5 py-2.5 text-[#374151] leading-relaxed">
                        {activeTheoryForm.rules.group2}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] bg-white">
                      <div className="px-3.5 py-2.5 bg-[#FAFAFB] font-bold text-[#C81E45] sm:border-r border-[#EAECEF]">
                        Nhóm III (Bất quy tắc)
                      </div>
                      <div className="px-3.5 py-2.5 text-[#374151] leading-relaxed">
                        {activeTheoryForm.rules.group3}
                      </div>
                    </div>
                  </div>

                  {activeTheoryForm.rules.exceptions && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 leading-relaxed">
                      <span className="font-bold">Lưu ý / Ngoại lệ: </span>
                      {activeTheoryForm.rules.exceptions}
                    </div>
                  )}
                </div>

                {/* Section A2: Adjective & Noun Conjugation Rules (when applicable) */}
                {activeTheoryForm.nonVerbRules && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                        Quy tắc chia cho Tính từ &amp; Danh từ (い · な · N)
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200/80 text-blue-700 text-[10px] font-bold">
                        Áp dụng cho Tính từ &amp; Danh từ
                      </span>
                    </div>

                    <div className="rounded-xl border border-[#EAECEF] divide-y divide-[#EAECEF] overflow-hidden text-xs sm:text-[13px]">
                      <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] bg-white">
                        <div className="px-3.5 py-2.5 bg-[#FAFAFB] font-bold text-blue-700 sm:border-r border-[#EAECEF]">
                          Tính từ い (い形容詞)
                        </div>
                        <div className="px-3.5 py-2.5 text-[#374151] leading-relaxed">
                          {activeTheoryForm.nonVerbRules.iAdj}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] bg-white">
                        <div className="px-3.5 py-2.5 bg-[#FAFAFB] font-bold text-teal-700 sm:border-r border-[#EAECEF]">
                          Tính từ な (な形容詞)
                        </div>
                        <div className="px-3.5 py-2.5 text-[#374151] leading-relaxed">
                          {activeTheoryForm.nonVerbRules.naAdj}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-[150px_1fr] bg-white">
                        <div className="px-3.5 py-2.5 bg-[#FAFAFB] font-bold text-violet-700 sm:border-r border-[#EAECEF]">
                          Danh từ (名詞)
                        </div>
                        <div className="px-3.5 py-2.5 text-[#374151] leading-relaxed">
                          {activeTheoryForm.nonVerbRules.noun}
                        </div>
                      </div>
                    </div>

                    {activeTheoryForm.nonVerbRules.note && (
                      <div className="px-3.5 py-2 rounded-xl bg-blue-50/70 border border-blue-200/80 text-xs text-blue-900 leading-relaxed">
                        {activeTheoryForm.nonVerbRules.note}
                      </div>
                    )}

                    {/* Adjective & Noun Examples Strip */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      {activeTheoryForm.nonVerbRules.examples.map((ex, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-[#EAECEF] bg-[#FAFAFB] px-3 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="inline-block text-[10px] font-bold px-1.5 py-0.2 rounded bg-white border border-[#EAECEF] text-[#4B5563]">
                              {ex.type}
                            </span>
                            <div className="mt-1 flex items-baseline flex-wrap gap-x-1 text-xs">
                              <span className="text-[#6B7280]">{ex.before}</span>
                              <span className="text-[#9CA3AF]">→</span>
                              <span className="font-extrabold text-[#C81E45]">{ex.after}</span>
                            </div>
                            <div className="text-[11px] text-[#6B7280] truncate">
                              ({ex.afterReading}) · {ex.meaning}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => speakJapanese(ex.after)}
                            title="Nghe phát âm"
                            className="w-7 h-7 rounded-lg border border-[#EAECEF] bg-white hover:bg-[#FFF1F3] hover:border-[#FBD5DC] text-[#C81E45] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          >
                            <SpeakerIcon className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Section B: Usages & Examples Side by Side */}
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 pt-1">
                  {/* Usages */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                      Mẫu câu ứng dụng thường gặp
                    </div>
                    <ul className="rounded-xl border border-[#EAECEF] bg-[#FAFAFB] p-3.5 space-y-2 text-xs sm:text-[13px] text-[#374151]">
                      {activeTheoryForm.usages.map((u, idx) => (
                        <li key={idx} className="flex items-start gap-2 leading-relaxed">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C81E45] mt-1.5 shrink-0" />
                          <span>{u}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Examples */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280]">
                      Ví dụ minh họa
                    </div>
                    <div className="rounded-xl border border-[#EAECEF] divide-y divide-[#EAECEF] overflow-hidden bg-white">
                      {activeTheoryForm.examples.map((ex, idx) => (
                        <div
                          key={idx}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-[#FAFAFB] transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-baseline flex-wrap gap-x-1.5 text-xs">
                              <span className="text-[10.5px] font-semibold text-[#6B7280] px-1.5 py-0.2 rounded bg-[#F3F4F6]">
                                {ex.group}
                              </span>
                              <span className="text-[#6B7280]">{ex.before}</span>
                              <span className="text-[#9CA3AF]">→</span>
                              <span className="font-extrabold text-[#C81E45] text-sm">
                                {ex.after}
                              </span>
                              <span className="text-[#6B7280]">({ex.afterReading})</span>
                            </div>
                            <div className="text-xs text-[#4B5563] mt-0.5">{ex.meaning}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => speakJapanese(ex.after)}
                            title="Nghe phát âm"
                            className="w-8 h-8 rounded-lg border border-[#EAECEF] bg-white hover:bg-[#FFF1F3] hover:border-[#FBD5DC] text-[#C81E45] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                          >
                            <SpeakerIcon />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* VIEW B: COMPACT 13-FORM CHEAT SHEET TABLE */
            <div className="rounded-2xl bg-white border border-[#EAECEF] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#FAFAFB] text-[#6B7280] border-b border-[#EAECEF]">
                      <th className="py-3 px-3.5 font-bold w-10">#</th>
                      <th className="py-3 px-3.5 font-bold min-w-[150px]">Thể động từ</th>
                      <th className="py-3 px-3.5 font-bold min-w-[230px]">Nhóm I (五段)</th>
                      <th className="py-3 px-3.5 font-bold min-w-[140px]">Nhóm II (一段)</th>
                      <th className="py-3 px-3.5 font-bold min-w-[160px]">Nhóm III (する・来る)</th>
                      <th className="py-3 px-3.5 font-bold min-w-[210px]">Tính từ (い・な) &amp; Danh từ (N)</th>
                      <th className="py-3 px-3.5 font-bold text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECEF]">
                    {CONJUGATION_FORMS_THEORY.map((f) => (
                      <tr key={f.key} className="hover:bg-[#FFF5F6]/50 transition-colors align-top">
                        <td className="py-3 px-3.5 font-bold text-[#9CA3AF] tabular-nums">
                          {f.index}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="font-bold text-[#111827]">{f.shortName}</div>
                          <div className="text-[11px] text-[#C81E45] font-semibold">{f.nameJp}</div>
                        </td>
                        <td className="py-3 px-3.5 text-[#374151] whitespace-pre-line leading-relaxed">
                          {f.rules.group1}
                        </td>
                        <td className="py-3 px-3.5 text-[#374151] leading-relaxed">
                          {f.rules.group2}
                        </td>
                        <td className="py-3 px-3.5 text-[#374151] leading-relaxed">
                          {f.rules.group3}
                        </td>
                        <td className="py-3 px-3.5 text-[#374151] leading-relaxed">
                          {f.nonVerbRules ? (
                            <div className="space-y-1 text-[11px]">
                              <div>
                                <span className="font-bold text-blue-700">Aい:</span>{" "}
                                {f.nonVerbRules.examples[0]?.after} ({f.nonVerbRules.iAdj.split(".")[0]})
                              </div>
                              <div>
                                <span className="font-bold text-teal-700">Aな / N:</span>{" "}
                                {f.nonVerbRules.examples[1]?.after} · {f.nonVerbRules.examples[2]?.after}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[#9CA3AF]">— (Chỉ động từ)</span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTheoryKey(f.key);
                              setTheoryViewMode("detail");
                            }}
                            className="text-[#C81E45] hover:underline font-bold cursor-pointer"
                          >
                            Chi tiết →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 2: BÀI TẬP THỰC HÀNH CHIA 13 THỂ
         ===================================================================== */}
      {activeTab === "practice" && (
        <div className="space-y-4">
          {/* Compact Single-Row Control Bar */}
          <div className="rounded-2xl bg-white border border-[#EAECEF] p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* 3 Sub-modes */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "quiz", label: "Trắc nghiệm (4 đáp án)" },
                    { id: "typing", label: "Tự gõ đáp án" },
                    { id: "matrix", label: "Điền đủ 13 thể" },
                  ] as Array<{ id: PracticeMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPracticeMode(m.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      practiceMode === m.id
                        ? "bg-[#C81E45] text-white"
                        : "bg-[#F3F4F6] text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Right Utilities: Score + Filter Toggle + AI Add */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="px-3 py-1.5 rounded-xl bg-[#FAFAFB] border border-[#EAECEF] text-xs font-bold tabular-nums flex items-center gap-2">
                  <span className="text-emerald-700">
                    Đúng {score.correct}/{score.total}
                  </span>
                  <span className="text-[#D1D5DB]">·</span>
                  <span className="text-[#C81E45]">Chuỗi {score.streak}</span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPracticeFilters((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                    showPracticeFilters
                      ? "bg-[#FFF1F3] border-[#FBD5DC] text-[#C81E45]"
                      : "bg-white border-[#EAECEF] text-[#4B5563] hover:bg-[#F8F9FA]"
                  }`}
                >
                  Bộ lọc ({practiceSelectedForms.length}/13)
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleGenerateAiVerbs({
                      customCount: 5,
                      switchToVerb: false,
                      forPractice: true,
                    })
                  }
                  disabled={isGeneratingAi}
                  className="px-3 py-1.5 rounded-xl bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-bold disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {isGeneratingAi ? "Đang tạo..." : "+ AI 5 từ mới"}
                </button>
              </div>
            </div>

            {aiBannerMsg && (
              <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold flex items-center justify-between">
                <span>{aiBannerMsg}</span>
                <button
                  type="button"
                  onClick={() => setAiBannerMsg(null)}
                  className="text-emerald-700 hover:underline ml-2 cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            )}

            {/* Collapsible Filter Drawer */}
            {showPracticeFilters && (
              <div className="pt-3 border-t border-[#EAECEF] space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-[#6B7280] mr-1">Nhóm động từ:</span>
                  {[
                    { id: "ALL", label: "Tất cả" },
                    { id: "1", label: "Nhóm I" },
                    { id: "2", label: "Nhóm II" },
                    { id: "3", label: "Nhóm III" },
                    { id: "EXCEPTION", label: "Ngoại lệ" },
                  ].map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => {
                        setPracticeGroupFilter(g.id);
                        setCurrentQuestion(null);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer border ${
                        practiceGroupFilter === g.id
                          ? "bg-[#FFF1F3] text-[#C81E45] border-[#FBD5DC]"
                          : "bg-[#FAFAFB] text-[#4B5563] border-[#EAECEF]"
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>

                {practiceMode !== "matrix" && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#6B7280]">
                        Các thể luyện ({practiceSelectedForms.length}/13):
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPracticeSelectedForms(CONJUGATION_FORM_KEYS);
                          setCurrentQuestion(null);
                        }}
                        className="text-xs font-bold text-[#C81E45] hover:underline cursor-pointer"
                      >
                        Chọn tất cả
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {CONJUGATION_FORMS_THEORY.map((f) => {
                        const active = practiceSelectedForms.includes(f.key);
                        return (
                          <button
                            key={f.key}
                            type="button"
                            onClick={() => togglePracticeForm(f.key)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              active
                                ? "bg-[#C81E45] text-white"
                                : "bg-[#F3F4F6] text-[#6B7280] hover:bg-[#E5E7EB]"
                            }`}
                          >
                            {f.index}. {f.shortName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* MODE 1 & 2: QUIZ OR TYPING */}
          {(practiceMode === "quiz" || practiceMode === "typing") && currentQuestion && (
            <div className="rounded-2xl bg-white border border-[#EAECEF] p-5 sm:p-7 max-w-3xl mx-auto space-y-5">
              {/* Top Meta */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {getGroupBadge(currentQuestion.verb.group, currentQuestion.verb.isException)}
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FAFAFB] text-[#4B5563] border border-[#EAECEF]">
                    JLPT {currentQuestion.verb.jlptLevel}
                  </span>
                  {currentQuestion.verb.source === "ai" && (
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC]">
                      AI Gen
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => speakJapanese(currentQuestion.verb.hiragana)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] text-xs font-bold cursor-pointer transition-colors"
                >
                  <SpeakerIcon />
                  <span>Nghe từ gốc</span>
                </button>
              </div>

              {/* Word Prompt Card */}
              <div className="text-center py-5 px-4 rounded-2xl bg-[#FAFAFB] border border-[#EAECEF] space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                  Động từ nguyên mẫu (辞書形)
                </div>
                <div className="text-3xl sm:text-4xl font-black text-[#111827]">
                  {currentQuestion.verb.kanji}
                </div>
                <div className="text-base font-bold text-[#C81E45]">
                  {currentQuestion.verb.hiragana}{" "}
                  <span className="text-xs font-normal text-[#9CA3AF]">
                    ({currentQuestion.verb.romaji})
                  </span>
                </div>
                <div className="text-sm font-medium text-[#4B5563]">
                  {currentQuestion.verb.meaning}
                </div>

                <div className="pt-3.5 mt-3.5 border-t border-[#EAECEF]">
                  <span className="text-xs text-[#6B7280] mr-2">Chia sang:</span>
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-xl bg-[#C81E45] text-white font-bold text-xs sm:text-sm">
                    <span>{currentQuestion.targetFormTitle}</span>
                    <span className="text-[#FFE4E8]">({currentQuestion.targetFormJp})</span>
                  </span>
                </div>
              </div>

              {/* Quiz 4 Options */}
              {practiceMode === "quiz" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {currentQuestion.options.map((opt, idx) => {
                    const isAnswered = selectedOptionIdx !== null;
                    const isSelected = selectedOptionIdx === idx;
                    let btnStyle =
                      "border-[#EAECEF] bg-white hover:border-[#C81E45] hover:bg-[#FFF5F6]";

                    if (isAnswered) {
                      if (opt.isCorrect) {
                        btnStyle = "border-emerald-500 bg-emerald-50 text-emerald-900";
                      } else if (isSelected && !opt.isCorrect) {
                        btnStyle = "border-rose-500 bg-rose-50 text-rose-900";
                      } else {
                        btnStyle = "border-[#EAECEF] opacity-50";
                      }
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSelectQuizOption(idx)}
                        disabled={isAnswered}
                        className={`p-3.5 rounded-xl border-2 text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${btnStyle}`}
                      >
                        <div>
                          <div className="text-base sm:text-lg font-extrabold text-[#111827]">
                            {opt.kanji}
                          </div>
                          <div className="text-xs text-[#6B7280] font-medium">
                            {opt.hiragana}
                          </div>
                        </div>
                        {isAnswered && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white border border-[#EAECEF] shrink-0">
                            {opt.isCorrect ? "Đúng" : opt.formLabel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Typing Input */}
              {practiceMode === "typing" && (
                <form onSubmit={handleCheckTyping} className="space-y-3">
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={typingInput}
                      onChange={(e) => setTypingInput(e.target.value)}
                      disabled={typingChecked}
                      placeholder="Nhập Kanji, Hiragana hoặc Romaji (VD: 書きます / かきます / kakimasu)..."
                      className="flex-1 px-4 py-3 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-sm font-bold text-[#111827] focus:outline-none focus:bg-white focus:border-[#C81E45]"
                      autoFocus
                    />
                    {!typingChecked ? (
                      <button
                        type="submit"
                        className="px-5 py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs sm:text-sm cursor-pointer transition-colors"
                      >
                        Kiểm tra
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={generateNextQuestion}
                        className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm cursor-pointer transition-colors"
                      >
                        Câu tiếp theo →
                      </button>
                    )}
                  </div>

                  {!typingChecked && (
                    <div className="flex items-center justify-between text-xs text-[#6B7280]">
                      <button
                        type="button"
                        onClick={() => setShowTypingHint((v) => !v)}
                        className="text-[#C81E45] font-bold hover:underline cursor-pointer"
                      >
                        {showTypingHint ? "Ẩn gợi ý công thức" : "Xem gợi ý công thức"}
                      </button>
                      <span>Chấp nhận Kanji, Hiragana hoặc Romaji</span>
                    </div>
                  )}

                  {showTypingHint && !typingChecked && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      <span className="font-bold">Gợi ý quy tắc: </span>
                      {currentQuestion.ruleApplied}
                    </div>
                  )}
                </form>
              )}

              {/* Answer Explanation Banner */}
              {(selectedOptionIdx !== null || typingChecked) && (
                <div className="p-4 rounded-xl bg-[#FFF5F6] border border-[#FBD5DC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 text-xs sm:text-[13px]">
                    <div className="font-bold text-[#111827] flex items-center flex-wrap gap-2">
                      <span className="text-[#C81E45]">
                        {(practiceMode === "quiz" &&
                          selectedOptionIdx !== null &&
                          currentQuestion.options[selectedOptionIdx]?.isCorrect) ||
                        (practiceMode === "typing" && typingIsCorrect)
                          ? "Chính xác!"
                          : "Đáp án chuẩn:"}
                      </span>
                      <span className="font-extrabold text-[#111827]">
                        {currentQuestion.correctKanji} ({currentQuestion.correctHiragana} /{" "}
                        {currentQuestion.correctRomaji})
                      </span>
                      <button
                        type="button"
                        onClick={() => speakJapanese(currentQuestion.correctHiragana)}
                        className="w-7 h-7 rounded-lg bg-white border border-[#FBD5DC] text-[#C81E45] inline-flex items-center justify-center cursor-pointer"
                        title="Nghe đáp án"
                      >
                        <SpeakerIcon className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="text-[#4B5563]">
                      <span className="font-semibold">Quy tắc: </span>
                      {currentQuestion.ruleApplied}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={generateNextQuestion}
                    className="px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs shrink-0 cursor-pointer transition-colors"
                  >
                    Câu tiếp theo →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* MODE 3: FULL 13-FORM MATRIX DRILL */}
          {practiceMode === "matrix" && matrixVerb && (
            <div className="rounded-2xl bg-white border border-[#EAECEF] p-5 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#EAECEF]">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    {getGroupBadge(matrixVerb.group, matrixVerb.isException)}
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FAFAFB] text-[#4B5563] border border-[#EAECEF]">
                      JLPT {matrixVerb.jlptLevel}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-xl sm:text-2xl font-black text-[#111827]">
                      {matrixVerb.kanji}
                    </h3>
                    <span className="text-sm sm:text-base font-bold text-[#C81E45]">
                      {matrixVerb.hiragana}
                    </span>
                    <span className="text-xs sm:text-sm text-[#6B7280]">
                      — {matrixVerb.meaning}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakJapanese(matrixVerb.hiragana)}
                      className="w-7 h-7 rounded-lg bg-[#FFF1F3] text-[#C81E45] inline-flex items-center justify-center cursor-pointer"
                      title="Nghe phát âm"
                    >
                      <SpeakerIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {matrixVerb.exceptionNote && (
                    <p className="text-xs text-amber-700 font-medium mt-1">
                      Lưu ý: {matrixVerb.exceptionNote}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={pickRandomMatrixVerb}
                    className="px-3 py-2 rounded-xl border border-[#EAECEF] bg-white hover:bg-[#F3F4F6] text-xs font-bold text-[#374151] cursor-pointer"
                  >
                    Đổi động từ
                  </button>
                  <button
                    type="button"
                    onClick={() => setMatrixChecked(true)}
                    className="px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold cursor-pointer"
                  >
                    Chấm điểm 13 thể
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const filled = {} as Record<ConjugationFormKey, string>;
                      for (const k of CONJUGATION_FORM_KEYS) {
                        filled[k] = matrixVerb.conjugations[k].kanji;
                      }
                      setMatrixInputs(filled);
                      setMatrixChecked(true);
                    }}
                    className="px-3 py-2 rounded-xl bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] text-xs font-bold cursor-pointer"
                  >
                    Hiện đáp án
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {CONJUGATION_FORMS_THEORY.map((form) => {
                  const detail = matrixVerb.conjugations[form.key];
                  const val = matrixInputs[form.key] || "";
                  const isOk =
                    matrixChecked && checkMatrixFormMatch(matrixVerb, form.key, val);

                  return (
                    <div
                      key={form.key}
                      className={`p-3 rounded-xl border transition-colors ${
                        matrixChecked
                          ? isOk
                            ? "border-emerald-400 bg-emerald-50/40"
                            : "border-rose-300 bg-rose-50/40"
                          : "border-[#EAECEF] bg-[#FAFAFB]"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold mb-1.5 gap-2">
                        <span className="text-[#111827] truncate">
                          {form.index}. {form.shortName}
                        </span>
                        <span className="text-[11px] text-[#9CA3AF] shrink-0">
                          {form.nameJp}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={val}
                        onChange={(e) =>
                          setMatrixInputs((prev) => ({
                            ...prev,
                            [form.key]: e.target.value,
                          }))
                        }
                        placeholder="Kanji / Hiragana / Romaji..."
                        className="w-full px-3 py-2 rounded-lg border border-[#EAECEF] bg-white text-xs sm:text-sm font-bold text-[#111827] focus:outline-none focus:border-[#C81E45]"
                      />
                      {matrixChecked && (
                        <div className="mt-1.5 flex items-center justify-between text-[11px] gap-1">
                          <span
                            className={`truncate ${
                              isOk ? "text-emerald-700 font-bold" : "text-rose-600 font-bold"
                            }`}
                          >
                            {isOk ? "Đúng · " : "Đáp án: "}
                            {detail.kanji} ({detail.hiragana})
                          </span>
                          <button
                            type="button"
                            onClick={() => speakJapanese(detail.hiragana)}
                            className="text-[#C81E45] hover:underline shrink-0 cursor-pointer"
                          >
                            Nghe
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 3: KHO ĐỘNG TỪ AI (GỌN GÀNG, BẢNG 13 THỂ ĐẦY ĐỦ)
         ===================================================================== */}
      {activeTab === "ai-vocab" && (
        <div className="space-y-4">
          {/* Compact Inline AI Generator Bar */}
          <div className="rounded-2xl bg-white border border-[#EAECEF] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs sm:text-[13px] font-bold text-[#111827]">
                Tạo động từ mới bằng AI{" "}
                <span className="font-normal text-[#6B7280]">
                  (tự động tránh trùng {allVerbs.length} từ hiện có)
                </span>
              </div>
              {aiVerbs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm("Xóa lịch sử từ AI đã lưu trên trình duyệt?")) {
                      setAiVerbs([]);
                      localStorage.removeItem(STORAGE_KEY_AI_VERBS);
                    }
                  }}
                  className="text-xs font-semibold text-[#6B7280] hover:text-rose-600 cursor-pointer"
                >
                  Xóa từ AI đã lưu ({aiVerbs.length})
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <select
                value={aiLevel}
                onChange={(e) => setAiLevel(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#C81E45]"
              >
                <option value="ALL">JLPT: Tất cả (N5–N1)</option>
                <option value="N5">JLPT N5</option>
                <option value="N4">JLPT N4</option>
                <option value="N3">JLPT N3</option>
                <option value="N2">JLPT N2</option>
                <option value="N1">JLPT N1</option>
              </select>

              <select
                value={aiGroup}
                onChange={(e) => setAiGroup(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#C81E45]"
              >
                <option value="ALL">Nhóm: Cả 3 nhóm</option>
                <option value="1">Nhóm I (五段)</option>
                <option value="2">Nhóm II (一段)</option>
                <option value="3">Nhóm III (する・来る)</option>
              </select>

              <select
                value={aiCount}
                onChange={(e) => setAiCount(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-xs font-semibold text-[#111827] focus:outline-none focus:border-[#C81E45]"
              >
                <option value={5}>5 động từ</option>
                <option value={6}>6 động từ</option>
                <option value={10}>10 động từ</option>
                <option value={12}>12 động từ</option>
              </select>

              <input
                type="text"
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder="Chủ đề (công sở, nấu ăn...)"
                className="px-3 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-xs text-[#111827] focus:outline-none focus:bg-white focus:border-[#C81E45]"
              />

              <button
                type="button"
                onClick={() => handleGenerateAiVerbs({ switchToVerb: true })}
                disabled={isGeneratingAi}
                className="col-span-2 sm:col-span-1 py-2 px-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs disabled:opacity-60 cursor-pointer transition-colors"
              >
                {isGeneratingAi ? "Đang tạo..." : `AI Tạo +${aiCount} từ`}
              </button>
            </div>

            {aiError && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {aiError}
              </div>
            )}
            {aiBannerMsg && (
              <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                {aiBannerMsg}
              </div>
            )}
          </div>

          {/* Master-Detail: Verb List Left + 13-Form Table Right */}
          <div className="grid grid-cols-1 lg:grid-cols-[310px_1fr] gap-4 items-start">
            {/* Left Verb List */}
            <div className="rounded-2xl bg-white border border-[#EAECEF] p-3.5 flex flex-col max-h-[760px] space-y-2.5">
              <input
                type="text"
                value={vocabSearch}
                onChange={(e) => setVocabSearch(e.target.value)}
                placeholder="Tìm Kanji, Hiragana, nghĩa..."
                className="w-full px-3 py-2 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] text-xs text-[#111827] focus:outline-none focus:bg-white focus:border-[#C81E45]"
              />

              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: "ALL", label: `Tất cả (${allVerbs.length})` },
                    { id: "ai", label: `AI (${aiVerbs.length})` },
                    { id: "preset", label: `Cơ bản (${PRESET_JAPANESE_VERBS.length})` },
                  ] as Array<{ id: "ALL" | "ai" | "preset"; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setVocabSourceFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      vocabSourceFilter === tab.id
                        ? "bg-[#C81E45] text-white"
                        : "bg-[#F3F4F6] text-[#4B5563]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1">
                {[
                  { id: "ALL", label: "Mọi nhóm" },
                  { id: "1", label: "Nhóm I" },
                  { id: "2", label: "Nhóm II" },
                  { id: "3", label: "Nhóm III" },
                  { id: "EXCEPTION", label: "Ngoại lệ" },
                ].map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setVocabGroupFilter(g.id)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                      vocabGroupFilter === g.id
                        ? "bg-[#FFF1F3] text-[#C81E45]"
                        : "text-[#6B7280] hover:bg-[#F3F4F6]"
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
                {filteredVocabList.map((verb) => {
                  const isSelected = selectedVerb?.id === verb.id;
                  return (
                    <button
                      key={verb.id}
                      type="button"
                      onClick={() => setSelectedVerbId(verb.id)}
                      className={`w-full text-left p-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                        isSelected
                          ? "border-[#C81E45] bg-[#FFF5F6]"
                          : "border-[#EAECEF] hover:bg-[#FAFAFB]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-sm text-[#111827] truncate">
                            {verb.kanji}
                          </span>
                          <span className="text-xs text-[#C81E45] font-medium truncate">
                            {verb.hiragana}
                          </span>
                        </div>
                        <div className="text-xs text-[#6B7280] truncate">{verb.meaning}</div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#F3F4F6] text-[#4B5563] shrink-0">
                        N{verb.group} · {verb.jlptLevel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Detail: Full 13-Form Table */}
            {selectedVerb && (
              <div className="rounded-2xl bg-white border border-[#EAECEF] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#EAECEF]">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                      {getGroupBadge(selectedVerb.group, selectedVerb.isException)}
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FAFAFB] text-[#4B5563] border border-[#EAECEF]">
                        JLPT {selectedVerb.jlptLevel}
                      </span>
                      {selectedVerb.source === "ai" && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC]">
                          AI Gen
                        </span>
                      )}
                    </div>
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <h3 className="text-2xl sm:text-3xl font-black text-[#111827]">
                        {selectedVerb.kanji}
                      </h3>
                      <span className="text-lg font-bold text-[#C81E45]">
                        {selectedVerb.hiragana}
                      </span>
                      <span className="text-xs text-[#9CA3AF]">[{selectedVerb.romaji}]</span>
                    </div>
                    <p className="text-sm font-semibold text-[#374151] mt-0.5">
                      {selectedVerb.meaning}
                    </p>
                    {selectedVerb.exceptionNote && (
                      <p className="text-xs text-amber-700 font-medium mt-1">
                        Lưu ý: {selectedVerb.exceptionNote}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => speakJapanese(selectedVerb.hiragana)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] text-xs font-bold cursor-pointer"
                    >
                      <SpeakerIcon />
                      <span>Nghe</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setNotebookWord({
                          kanji: selectedVerb.kanji,
                          hiragana: selectedVerb.hiragana,
                          meaning: selectedVerb.meaning,
                          wordType: "Động từ",
                        })
                      }
                      className="px-3 py-1.5 rounded-xl border border-[#EAECEF] bg-white hover:bg-[#F3F4F6] text-[#374151] text-xs font-bold cursor-pointer"
                    >
                      Lưu sổ tay
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMatrixVerb(selectedVerb);
                        setMatrixInputs({} as Record<ConjugationFormKey, string>);
                        setMatrixChecked(false);
                        setPracticeMode("matrix");
                        setActiveTab("practice");
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold cursor-pointer"
                    >
                      Luyện 13 thể từ này
                    </button>
                  </div>
                </div>

                {/* Example Sentence */}
                <div className="px-3.5 py-3 rounded-xl bg-[#FAFAFB] border border-[#EAECEF] flex items-center justify-between gap-3">
                  <div className="space-y-0.5 text-xs">
                    <div className="font-bold text-[#111827] text-sm">
                      {selectedVerb.exampleJa}
                    </div>
                    <div className="text-[#C81E45]">{selectedVerb.exampleReading}</div>
                    <div className="text-[#4B5563]">{selectedVerb.exampleVi}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => speakJapanese(selectedVerb.exampleJa)}
                    className="w-8 h-8 rounded-lg bg-white border border-[#EAECEF] text-[#C81E45] hover:bg-[#FFF1F3] flex items-center justify-center shrink-0 cursor-pointer"
                    title="Nghe câu ví dụ"
                  >
                    <SpeakerIcon />
                  </button>
                </div>

                {/* Complete 13-Form Table */}
                <div className="overflow-x-auto rounded-xl border border-[#EAECEF]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#FAFAFB] text-[#6B7280] border-b border-[#EAECEF]">
                        <th className="py-2.5 px-3 font-bold">#</th>
                        <th className="py-2.5 px-3 font-bold">Tên thể</th>
                        <th className="py-2.5 px-3 font-bold">Kanji</th>
                        <th className="py-2.5 px-3 font-bold">Hiragana / Romaji</th>
                        <th className="py-2.5 px-3 font-bold">Ý nghĩa & Công thức</th>
                        <th className="py-2.5 px-3 font-bold text-center">Nghe</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAECEF]">
                      {CONJUGATION_FORMS_THEORY.map((formMeta) => {
                        const detail = selectedVerb.conjugations[formMeta.key];
                        return (
                          <tr
                            key={formMeta.key}
                            className="hover:bg-[#FFF5F6]/50 transition-colors"
                          >
                            <td className="py-2.5 px-3 font-bold text-[#9CA3AF] tabular-nums">
                              {formMeta.index}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-[#111827]">{formMeta.shortName}</div>
                              <div className="text-[11px] text-[#9CA3AF]">{formMeta.nameJp}</div>
                            </td>
                            <td className="py-2.5 px-3 font-extrabold text-[#C81E45] text-sm">
                              {detail.kanji}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-[#111827]">{detail.hiragana}</div>
                              <div className="text-[11px] text-[#9CA3AF]">{detail.romaji}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-[#111827]">{detail.meaningVi}</div>
                              <div className="text-[11px] text-[#6B7280]">{detail.ruleApplied}</div>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <button
                                type="button"
                                onClick={() => speakJapanese(detail.hiragana)}
                                className="w-7 h-7 rounded-lg hover:bg-[#FFF1F3] text-[#C81E45] inline-flex items-center justify-center cursor-pointer"
                                title="Nghe phát âm"
                              >
                                <SpeakerIcon className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {notebookWord && (
        <AddToNotebookModal
          selectedWord={notebookWord}
          onClose={() => setNotebookWord(null)}
        />
      )}
    </div>
  );
}

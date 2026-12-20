"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { katakanaToHiragana } from "@/lib/japaneseRomaji";
import { SHIRITORI_WORD_BANK } from "@/lib/shiritori";

type KeyboardTab = "hiragana" | "katakana" | "kanji";

interface Stroke {
  x: number[];
  y: number[];
}

interface JapaneseVirtualKeyboardProps {
  currentValue: string;
  onInsert: (char: string) => void;
  onReplaceTrailingKana: (oldKana: string, replacement: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onTransformLast: (transformer: (lastChar: string) => string) => void;
  onClose: () => void;
  disabled?: boolean;
  /** Optional required starting kana (hiragana) to subtly highlight when input is empty */
  highlightKana?: string | null;
}

const HIRAGANA_ROWS: string[][] = [
  ["あ", "か", "さ", "た", "な", "は", "ま", "や", "ら", "わ"],
  ["い", "き", "し", "ち", "に", "ひ", "み", "ゃ", "り", "を"],
  ["う", "く", "す", "つ", "ぬ", "ふ", "む", "ゆ", "る", "ん"],
  ["え", "け", "せ", "て", "ね", "へ", "め", "ゅ", "れ", "ょ"],
  ["お", "こ", "そ", "と", "の", "ほ", "も", "よ", "ろ", "っ"],
];

const KATAKANA_ROWS: string[][] = [
  ["ア", "カ", "サ", "タ", "ナ", "ハ", "マ", "ヤ", "ラ", "ワ"],
  ["イ", "キ", "シ", "チ", "ニ", "ヒ", "ミ", "ャ", "リ", "ヲ"],
  ["ウ", "ク", "ス", "ツ", "ヌ", "フ", "ム", "ユ", "ル", "ン"],
  ["エ", "ケ", "セ", "テ", "ネ", "ヘ", "メ", "ュ", "レ", "ョ"],
  ["オ", "コ", "ソ", "ト", "ノ", "ホ", "モ", "ヨ", "ロ", "ッ"],
];

const DAKUTEN_CYCLE_MAP: Record<string, string> = {
  か: "が", が: "か", き: "ぎ", ぎ: "き", く: "ぐ", ぐ: "く", け: "げ", げ: "け", こ: "ご", ご: "こ",
  さ: "ざ", ざ: "さ", し: "じ", じ: "し", す: "ず", ず: "す", せ: "ぜ", ぜ: "せ", そ: "ぞ", ぞ: "そ",
  た: "だ", だ: "た", ち: "ぢ", ぢ: "ち", つ: "づ", づ: "つ", て: "で", で: "て", と: "ど", ど: "と",
  は: "ば", ば: "ぱ", ぱ: "は", ひ: "び", び: "ぴ", ぴ: "ひ", ふ: "ぶ", ぶ: "ぷ", ぷ: "ふ", へ: "べ", べ: "ぺ", ぺ: "へ", ほ: "ぼ", ぼ: "ぽ", ぽ: "ほ",
  う: "ゔ", ゔ: "う",
  カ: "ガ", ガ: "カ", キ: "ギ", ギ: "キ", ク: "グ", グ: "ク", ケ: "ゲ", ゲ: "ケ", コ: "ゴ", ゴ: "コ",
  サ: "ザ", ザ: "サ", シ: "ジ", ジ: "シ", ス: "ズ", ズ: "ス", セ: "ゼ", ゼ: "セ", ソ: "ゾ", ゾ: "ソ",
  タ: "ダ", ダ: "タ", チ: "ヂ", ヂ: "チ", ツ: "ヅ", ヅ: "ツ", テ: "デ", デ: "テ", ト: "ド", ド: "ト",
  ハ: "バ", バ: "パ", パ: "ハ", ヒ: "ビ", ビ: "ピ", ピ: "ヒ", フ: "ブ", ブ: "プ", プ: "フ", ヘ: "ベ", ベ: "ペ", ペ: "ヘ", ホ: "ボ", ボ: "ポ", ポ: "ホ",
  ウ: "ヴ", ヴ: "ウ",
};

const SMALL_KANA_CYCLE_MAP: Record<string, string> = {
  あ: "ぁ", ぁ: "あ", い: "ぃ", ぃ: "い", う: "ぅ", ぅ: "う", え: "ぇ", ぇ: "え", お: "ぉ", ぉ: "お",
  つ: "っ", っ: "つ", や: "ゃ", ゃ: "や", ゆ: "ゅ", ゅ: "ゆ", よ: "ょ", ょ: "よ", わ: "ゎ", ゎ: "わ",
  ア: "ァ", ァ: "ア", イ: "ィ", ィ: "イ", ウ: "ゥ", ゥ: "ウ", エ: "ェ", ェ: "エ", オ: "ォ", ォ: "オ",
  ツ: "ッ", ッ: "ツ", ヤ: "ャ", ャ: "ヤ", ユ: "ュ", ュ: "ユ", ヨ: "ョ", ョ: "ヨ", ワ: "ヮ", ヮ: "ワ",
};

const VOICED_TO_BASE_HIRAGANA: Record<string, string> = {
  が: "か", ぎ: "き", ぐ: "く", げ: "け", ご: "こ",
  ざ: "さ", じ: "し", ず: "す", ぜ: "せ", ぞ: "そ",
  だ: "た", ぢ: "ち", づ: "つ", で: "て", ど: "と",
  ば: "は", び: "ひ", ぶ: "ふ", べ: "へ", ぼ: "ほ",
  ぱ: "は", ぴ: "ひ", ぷ: "ふ", ぺ: "へ", ぽ: "ほ",
  ゔ: "う",
};

// Client-side IME cache for instant repeated conversions
const IME_CANDIDATE_CACHE = new Map<string, string[]>();

// Fast local exact-match index from bundled Shiritori vocabulary for 0ms suggestions
const LOCAL_READING_INDEX: Map<string, string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const item of SHIRITORI_WORD_BANK) {
    const key = katakanaToHiragana(item.hiragana);
    const existing = map.get(key) || [];
    if (item.kanji && !existing.includes(item.kanji)) {
      existing.push(item.kanji);
    }
    map.set(key, existing);
  }
  return map;
})();

function hiraganaToKatakanaChar(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0x3041 && code <= 0x3096) {
    return String.fromCharCode(code + 0x60);
  }
  return ch;
}

function hasKanjiChar(text: string): boolean {
  return /[\u4e00-\u9faf\u3400-\u4dbf]/.test(text);
}

function mergeCandidates(localList: string[], remoteList: string[], reading: string): string[] {
  const merged: string[] = [];
  const seen = new Set<string>();
  const add = (val: string) => {
    const clean = val.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    merged.push(clean);
  };

  // Put Kanji candidates first so users immediately see Kanji options
  for (const c of [...remoteList, ...localList]) {
    if (hasKanjiChar(c)) add(c);
  }
  for (const c of [...remoteList, ...localList]) {
    if (c !== reading) add(c);
  }
  return merged.slice(0, 10);
}

export default function JapaneseVirtualKeyboard({
  currentValue,
  onInsert,
  onReplaceTrailingKana,
  onBackspace,
  onClear,
  onTransformLast,
  onClose,
  disabled = false,
  highlightKana = null,
}: JapaneseVirtualKeyboardProps) {
  const [activeTab, setActiveTab] = useState<KeyboardTab>("hiragana");

  // IME Kanji Conversion State (for Hiragana / Katakana tabs)
  const [imeCandidates, setImeCandidates] = useState<string[]>([]);
  const [imeLoading, setImeLoading] = useState(false);

  // Handwriting Kanji State (for 漢 tab)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const currentStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef(false);
  const [strokeCount, setStrokeCount] = useState(0);
  const [handwritingCandidates, setHandwritingCandidates] = useState<string[]>([]);
  const [handwritingLoading, setHandwritingLoading] = useState(false);

  const lastChar = useMemo(() => {
    const chars = Array.from(currentValue);
    return chars.length > 0 ? chars[chars.length - 1] : "";
  }, [currentValue]);

  // Extract trailing Kana segment for live Kana -> Kanji IME conversion
  const trailingKana = useMemo(() => {
    const match = currentValue.match(/([\u3041-\u3096\u30A1-\u30F6ー]+)$/);
    return match ? match[1] : "";
  }, [currentValue]);

  const trailingHira = useMemo(() => {
    return trailingKana ? katakanaToHiragana(trailingKana) : "";
  }, [trailingKana]);

  // Live Kana -> Kanji candidate fetching (with instant local matches + cache)
  useEffect(() => {
    if (activeTab === "kanji") return;
    if (!trailingHira) {
      setImeCandidates([]);
      setImeLoading(false);
      return;
    }

    const localMatches = LOCAL_READING_INDEX.get(trailingHira) || [];
    const cached = IME_CANDIDATE_CACHE.get(trailingHira);
    if (cached) {
      setImeCandidates(mergeCandidates(localMatches, cached, trailingKana));
      setImeLoading(false);
      return;
    }

    if (localMatches.length > 0) {
      setImeCandidates(mergeCandidates(localMatches, [], trailingKana));
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setImeLoading(true);
      try {
        const res = await fetch(`/api/japanese-ime?text=${encodeURIComponent(trailingHira)}`, {
          headers: { "X-Silent-Loading": "1" },
          signal: controller.signal,
        });
        if (!res.ok) {
          setImeLoading(false);
          return;
        }
        const data = (await res.json()) as { candidates?: string[] };
        const remote = Array.isArray(data.candidates) ? data.candidates : [];
        IME_CANDIDATE_CACHE.set(trailingHira, remote);
        if (IME_CANDIDATE_CACHE.size > 150) {
          const oldestKey = IME_CANDIDATE_CACHE.keys().next().value;
          if (oldestKey) IME_CANDIDATE_CACHE.delete(oldestKey);
        }
        setImeCandidates(mergeCandidates(localMatches, remote, trailingKana));
      } catch {
        // Aborted or network error — keep local matches
      } finally {
        if (!controller.signal.aborted) {
          setImeLoading(false);
        }
      }
    }, 120);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trailingHira, trailingKana, activeTab]);

  // Redraw handwriting canvas when switching to Kanji tab or updating strokes
  const redrawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);

    // Subtle Kanji guide crosshair
    ctx.save();
    ctx.strokeStyle = "rgba(212, 166, 90, 0.22)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(width / 2, 0);
    ctx.lineTo(width / 2, height);
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    ctx.restore();

    // Draw strokes
    ctx.save();
    ctx.strokeStyle = "#FFFBF2";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const stroke of strokesRef.current) {
      if (stroke.x.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(stroke.x[0], stroke.y[0]);
      for (let i = 1; i < stroke.x.length; i++) {
        ctx.lineTo(stroke.x[i], stroke.y[i]);
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  useEffect(() => {
    if (activeTab === "kanji") {
      requestAnimationFrame(() => redrawCanvas());
    }
  }, [activeTab]);

  const recognizeHandwriting = async (strokes: Stroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas || strokes.length === 0) {
      setHandwritingCandidates([]);
      return;
    }

    setHandwritingLoading(true);
    try {
      const res = await fetch("/api/handwriting", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Silent-Loading": "1",
        },
        body: JSON.stringify({
          strokes,
          width: canvas.width,
          height: canvas.height,
        }),
      });
      const data = (await res.json().catch(() => null)) as { candidates?: string[] } | null;
      if (res.ok && Array.isArray(data?.candidates)) {
        setHandwritingCandidates(data.candidates.slice(0, 12));
      }
    } catch {
      // Silent fail
    } finally {
      setHandwritingLoading(false);
    }
  };

  const clearCanvas = () => {
    strokesRef.current = [];
    currentStrokeRef.current = null;
    isDrawingRef.current = false;
    setStrokeCount(0);
    setHandwritingCandidates([]);
    redrawCanvas();
  };

  const undoLastStroke = () => {
    if (strokesRef.current.length === 0) return;
    strokesRef.current = strokesRef.current.slice(0, -1);
    setStrokeCount(strokesRef.current.length);
    redrawCanvas();
    if (strokesRef.current.length === 0) {
      setHandwritingCandidates([]);
    } else {
      void recognizeHandwriting(strokesRef.current);
    }
  };

  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    const { x, y } = getCanvasCoords(e);
    const stroke: Stroke = { x: [x], y: [y] };
    currentStrokeRef.current = stroke;
    strokesRef.current = [...strokesRef.current, stroke];
    isDrawingRef.current = true;
    redrawCanvas();
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !currentStrokeRef.current) return;
    e.preventDefault();
    const { x, y } = getCanvasCoords(e);
    currentStrokeRef.current.x.push(x);
    currentStrokeRef.current.y.push(y);
    redrawCanvas();
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    currentStrokeRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    setStrokeCount(strokesRef.current.length);
    void recognizeHandwriting(strokesRef.current);
  };

  const rows = activeTab === "katakana" ? KATAKANA_ROWS : HIRAGANA_ROWS;
  const canDakuten = !!lastChar && !!DAKUTEN_CYCLE_MAP[lastChar];
  const canSmall = !!lastChar && !!SMALL_KANA_CYCLE_MAP[lastChar];

  const targetHighlightChar = (() => {
    if (!highlightKana || activeTab === "kanji") return null;
    const first = Array.from(highlightKana)[0];
    if (!first) return null;
    const baseHira = VOICED_TO_BASE_HIRAGANA[first] || first;
    return activeTab === "hiragana" ? baseHira : hiraganaToKatakanaChar(baseHira);
  })();

  const handleDakuten = () => {
    if (disabled || !canDakuten) return;
    onTransformLast((ch) => DAKUTEN_CYCLE_MAP[ch] || ch);
  };

  const handleSmall = () => {
    if (disabled || !canSmall) return;
    onTransformLast((ch) => SMALL_KANA_CYCLE_MAP[ch] || ch);
  };

  const displayedCandidates = activeTab === "kanji" ? handwritingCandidates : imeCandidates;
  const isCandidateLoading = activeTab === "kanji" ? handwritingLoading : imeLoading;

  return (
    <div
      className="pt-1.5 border-t border-[#D4A65A]/20 select-none touch-manipulation space-y-1.5"
      aria-label="Bàn phím tiếng Nhật ảo"
    >
      {/* Live Kanji Conversion / Handwriting Candidate Bar */}
      <div className="h-8 rounded-lg bg-[#141C31] border border-[#D4A65A]/25 px-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        <span className="text-[10px] font-extrabold text-[#FDE68A] shrink-0">
          {activeTab === "kanji" ? "Kanji" : "変換"}
        </span>

        {displayedCandidates.length > 0 ? (
          <div className="flex items-center gap-1.5 min-w-0">
            {displayedCandidates.map((cand, idx) => (
              <button
                key={`${cand}-${idx}`}
                type="button"
                disabled={disabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (activeTab === "kanji") {
                    onInsert(cand);
                    clearCanvas();
                  } else if (trailingKana) {
                    onReplaceTrailingKana(trailingKana, cand);
                  } else {
                    onInsert(cand);
                  }
                }}
                className={`h-6 px-2.5 rounded-md text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  idx === 0
                    ? "bg-[#C81E45] hover:bg-[#A61738] text-white"
                    : "bg-white/10 hover:bg-white/20 text-[#FFFBF2]"
                }`}
              >
                {cand}
              </button>
            ))}
          </div>
        ) : isCandidateLoading ? (
          <span className="text-[11px] text-[#94A3B8] truncate">Đang tìm chữ Kanji...</span>
        ) : (
          <span className="text-[11px] text-[#94A3B8] truncate">
            {activeTab === "kanji"
              ? "Vẽ chữ Kanji vào ô bên dưới để chọn"
              : "Gõ Kana để hiện gợi ý chuyển sang Kanji"}
          </span>
        )}
      </div>

      {/* Utility Row: あ / ア / 漢 Switch + Modifiers + Backspace/Clear/Hide */}
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1 min-w-0">
          {/* Hiragana / Katakana / Kanji Draw Switch */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#161F36] border border-white/10 shrink-0">
            {(
              [
                { id: "hiragana", label: "あ", title: "Bàn phím Hiragana (có gợi ý Kanji)" },
                { id: "katakana", label: "ア", title: "Bàn phím Katakana" },
                { id: "kanji", label: "漢", title: "Vẽ tay nhận diện Kanji" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                title={tab.title}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setActiveTab(tab.id)}
                className={`h-7 px-2 rounded-md text-[11px] sm:text-xs font-extrabold transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-[#C81E45] text-white"
                    : "text-[#CBD5E1] hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab !== "kanji" ? (
            <>
              <button
                type="button"
                disabled={disabled || !canDakuten}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleDakuten}
                title="Thêm / đổi dấu ゛・゜ cho ký tự vừa nhập"
                className={`h-8 px-2 rounded-lg border text-xs sm:text-sm font-extrabold transition-colors cursor-pointer shrink-0 ${
                  canDakuten
                    ? "bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 border-[#F59E0B]/60 text-[#FDE68A]"
                    : "bg-white/5 border-white/10 text-[#64748B] cursor-not-allowed"
                }`}
              >
                ゛゜
              </button>

              <button
                type="button"
                disabled={disabled || !canSmall}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleSmall}
                title="Chuyển chữ nhỏ / lớn (っ, ゃ, ゅ, ょ, ぁ...)"
                className={`h-8 px-2 rounded-lg border text-xs sm:text-sm font-extrabold transition-colors cursor-pointer shrink-0 ${
                  canSmall
                    ? "bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 border-[#F59E0B]/60 text-[#FDE68A]"
                    : "bg-white/5 border-white/10 text-[#64748B] cursor-not-allowed"
                }`}
              >
                小
              </button>

              <button
                type="button"
                disabled={disabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onInsert("ー")}
                title="Dấu kéo dài âm (ー)"
                className="h-8 px-2 rounded-lg bg-[#1A243C] hover:bg-[#243252] active:bg-[#C81E45] border border-white/15 text-xs sm:text-sm font-extrabold text-[#FFFBF2] transition-colors cursor-pointer shrink-0"
              >
                ー
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={disabled || strokeCount === 0}
                onMouseDown={(e) => e.preventDefault()}
                onClick={undoLastStroke}
                className="h-8 px-2 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-40 border border-white/10 text-[11px] font-bold text-[#FFFBF2] cursor-pointer shrink-0"
              >
                Hoàn tác
              </button>
              <button
                type="button"
                disabled={disabled || strokeCount === 0}
                onMouseDown={(e) => e.preventDefault()}
                onClick={clearCanvas}
                className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 border border-white/10 text-[11px] font-bold text-[#CBD5E1] cursor-pointer shrink-0"
              >
                Xóa nét
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onBackspace}
            title="Xóa 1 ký tự"
            aria-label="Xóa 1 ký tự"
            className="h-8 px-2.5 rounded-lg bg-[#1A243C] hover:bg-[#243252] active:bg-red-600/80 border border-white/15 text-xs font-extrabold text-[#FFFBF2] transition-colors cursor-pointer"
          >
            ⌫
          </button>

          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClear}
            title="Xóa hết ô nhập"
            className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-[#CBD5E1] transition-colors cursor-pointer"
          >
            Xóa
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClose}
            title="Ẩn bàn phím ảo"
            aria-label="Ẩn bàn phím ảo"
            className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-[#94A3B8] hover:text-white transition-colors cursor-pointer"
          >
            Ẩn
          </button>
        </div>
      </div>

      {/* Main Input Surface: Either 10x5 Kana Grid OR Kanji Handwriting Pad */}
      {activeTab !== "kanji" ? (
        <div className="space-y-1">
          {rows.map((row, rIdx) => (
            <div key={rIdx} className="grid grid-cols-10 gap-1">
              {row.map((kana) => {
                const isHighlighted = targetHighlightChar === kana;
                const isSmallKey =
                  kana === "ゃ" ||
                  kana === "ゅ" ||
                  kana === "ょ" ||
                  kana === "っ" ||
                  kana === "ャ" ||
                  kana === "ュ" ||
                  kana === "ョ" ||
                  kana === "ッ";

                return (
                  <button
                    key={kana}
                    type="button"
                    disabled={disabled}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onInsert(kana)}
                    className={`h-[30px] sm:h-9 rounded-lg border text-sm sm:text-base font-bold leading-none flex items-center justify-center transition-all active:scale-95 cursor-pointer disabled:opacity-50 ${
                      isHighlighted
                        ? "bg-[#C81E45]/35 hover:bg-[#C81E45]/50 border-[#FDE68A] text-[#FDE68A] shadow-[0_0_0_1px_rgba(253,230,138,0.35)]"
                        : isSmallKey
                        ? "bg-[#151D31] hover:bg-[#222F4D] active:bg-[#C81E45] border-white/10 text-[#CBD5E1]"
                        : "bg-[#1C2640] hover:bg-[#27365B] active:bg-[#C81E45] border-white/12 text-[#FFFBF2]"
                    }`}
                  >
                    {kana}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ) : (
        <div className="relative h-[166px] sm:h-[196px] rounded-xl bg-[#141C31] border border-[#D4A65A]/30 overflow-hidden">
          <canvas
            ref={canvasRef}
            width={420}
            height={196}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            className="w-full h-full touch-none cursor-crosshair block"
          />
          {strokeCount === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-[#64748B] font-semibold">
              Vẽ chữ Kanji vào đây
            </div>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";

type KanaScript = "hiragana" | "katakana";

interface JapaneseVirtualKeyboardProps {
  onInsert: (char: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onTransformLast: (transformer: (lastChar: string) => string) => void;
  onClose: () => void;
  disabled?: boolean;
  /** Current last character in the input, used to preview/enable ゛゜ and 小 buttons */
  lastChar?: string;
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
  // Hiragana k -> g
  か: "が", が: "か",
  き: "ぎ", ぎ: "き",
  く: "ぐ", ぐ: "く",
  け: "げ", げ: "け",
  こ: "ご", ご: "こ",
  // Hiragana s -> z
  さ: "ざ", ざ: "さ",
  し: "じ", じ: "し",
  す: "ず", ず: "す",
  せ: "ぜ", ぜ: "せ",
  そ: "ぞ", ぞ: "そ",
  // Hiragana t -> d
  た: "だ", だ: "た",
  ち: "ぢ", ぢ: "ち",
  つ: "づ", づ: "つ",
  て: "で", で: "て",
  と: "ど", ど: "と",
  // Hiragana h -> b -> p -> h
  は: "ば", ば: "ぱ", ぱ: "は",
  ひ: "び", び: "ぴ", ぴ: "ひ",
  ふ: "ぶ", ぶ: "ぷ", ぷ: "ふ",
  へ: "べ", べ: "ぺ", ぺ: "へ",
  ほ: "ぼ", ぼ: "ぽ", ぽ: "ほ",
  // Hiragana u -> vu
  う: "ゔ", ゔ: "う",
  // Katakana k -> g
  カ: "ガ", ガ: "カ",
  キ: "ギ", ギ: "キ",
  ク: "グ", グ: "ク",
  ケ: "ゲ", ゲ: "ケ",
  コ: "ゴ", ゴ: "コ",
  // Katakana s -> z
  サ: "ザ", ザ: "サ",
  シ: "ジ", ジ: "シ",
  ス: "ズ", ズ: "ス",
  セ: "ゼ", ゼ: "セ",
  ソ: "ゾ", ゾ: "ソ",
  // Katakana t -> d
  タ: "ダ", ダ: "タ",
  チ: "ヂ", ヂ: "チ",
  ツ: "ヅ", ヅ: "ツ",
  テ: "デ", デ: "テ",
  ト: "ド", ド: "ト",
  // Katakana h -> b -> p -> h
  ハ: "バ", バ: "パ", パ: "ハ",
  ヒ: "ビ", ビ: "ピ", ピ: "ヒ",
  フ: "ブ", ブ: "プ", プ: "フ",
  ヘ: "ベ", ベ: "ペ", ペ: "ヘ",
  ホ: "ボ", ボ: "ポ", ポ: "ホ",
  // Katakana u -> vu
  ウ: "ヴ", ヴ: "ウ",
};

const SMALL_KANA_CYCLE_MAP: Record<string, string> = {
  // Hiragana
  あ: "ぁ", ぁ: "あ",
  い: "ぃ", ぃ: "い",
  う: "ぅ", ぅ: "う",
  え: "ぇ", ぇ: "え",
  お: "ぉ", ぉ: "お",
  つ: "っ", っ: "つ",
  や: "ゃ", ゃ: "や",
  ゆ: "ゅ", ゅ: "ゆ",
  よ: "ょ", ょ: "よ",
  わ: "ゎ", ゎ: "わ",
  // Katakana
  ア: "ァ", ァ: "ア",
  イ: "ィ", ィ: "イ",
  ウ: "ゥ", ゥ: "ウ",
  エ: "ェ", ェ: "エ",
  オ: "ォ", ォ: "オ",
  ツ: "ッ", ッ: "ツ",
  ヤ: "ャ", ャ: "ヤ",
  ユ: "ュ", ュ: "ユ",
  ヨ: "ョ", ョ: "ヨ",
  ワ: "ヮ", ヮ: "ワ",
};

// Base-kana lookup so voiced required kana like 「ぎ」 highlights its base key 「き」
const VOICED_TO_BASE_HIRAGANA: Record<string, string> = {
  が: "か", ぎ: "き", ぐ: "く", げ: "け", ご: "こ",
  ざ: "さ", じ: "し", ず: "す", ぜ: "せ", ぞ: "そ",
  だ: "た", ぢ: "ち", づ: "つ", で: "て", ど: "と",
  ば: "は", び: "ひ", ぶ: "ふ", べ: "へ", ぼ: "ほ",
  ぱ: "は", ぴ: "ひ", ぷ: "ふ", ぺ: "へ", ぽ: "ほ",
  ゔ: "う",
};

function hiraganaToKatakanaChar(ch: string): string {
  const code = ch.charCodeAt(0);
  if (code >= 0x3041 && code <= 0x3096) {
    return String.fromCharCode(code + 0x60);
  }
  return ch;
}

export default function JapaneseVirtualKeyboard({
  onInsert,
  onBackspace,
  onClear,
  onTransformLast,
  onClose,
  disabled = false,
  lastChar = "",
  highlightKana = null,
}: JapaneseVirtualKeyboardProps) {
  const [script, setScript] = useState<KanaScript>("hiragana");

  const rows = script === "hiragana" ? HIRAGANA_ROWS : KATAKANA_ROWS;
  const canDakuten = !!lastChar && !!DAKUTEN_CYCLE_MAP[lastChar];
  const canSmall = !!lastChar && !!SMALL_KANA_CYCLE_MAP[lastChar];

  // Determine which base key to subtly highlight if highlightKana is provided
  const targetHighlightChar = (() => {
    if (!highlightKana) return null;
    const first = Array.from(highlightKana)[0];
    if (!first) return null;
    const baseHira = VOICED_TO_BASE_HIRAGANA[first] || first;
    return script === "hiragana" ? baseHira : hiraganaToKatakanaChar(baseHira);
  })();

  const handleDakuten = () => {
    if (disabled || !canDakuten) return;
    onTransformLast((ch) => DAKUTEN_CYCLE_MAP[ch] || ch);
  };

  const handleSmall = () => {
    if (disabled || !canSmall) return;
    onTransformLast((ch) => SMALL_KANA_CYCLE_MAP[ch] || ch);
  };

  return (
    <div
      className="pt-2 border-t border-[#D4A65A]/20 select-none touch-manipulation"
      aria-label="Bàn phím tiếng Nhật ảo"
    >
      {/* Top Utility Row: Script toggle + Dakuten/Small/Long-mark + Backspace/Clear/Hide */}
      <div className="flex items-center justify-between gap-1.5 mb-1.5">
        <div className="flex items-center gap-1 min-w-0">
          {/* Hiragana / Katakana Switch */}
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[#161F36] border border-white/10 shrink-0">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setScript("hiragana")}
              className={`h-7 px-2 rounded-md text-[11px] sm:text-xs font-extrabold transition-colors cursor-pointer ${
                script === "hiragana"
                  ? "bg-[#C81E45] text-white"
                  : "text-[#CBD5E1] hover:text-white"
              }`}
            >
              あ
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setScript("katakana")}
              className={`h-7 px-2 rounded-md text-[11px] sm:text-xs font-extrabold transition-colors cursor-pointer ${
                script === "katakana"
                  ? "bg-[#C81E45] text-white"
                  : "text-[#CBD5E1] hover:text-white"
              }`}
            >
              ア
            </button>
          </div>

          {/* Dakuten / Handakuten cycle */}
          <button
            type="button"
            disabled={disabled || !canDakuten}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleDakuten}
            title="Thêm / đổi dấu ゛・゜ cho ký tự vừa nhập"
            className={`h-8 px-2.5 rounded-lg border text-xs sm:text-sm font-extrabold transition-colors cursor-pointer shrink-0 ${
              canDakuten
                ? "bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 border-[#F59E0B]/60 text-[#FDE68A]"
                : "bg-white/5 border-white/10 text-[#64748B] cursor-not-allowed"
            }`}
          >
            ゛゜
          </button>

          {/* Small Kana toggle */}
          <button
            type="button"
            disabled={disabled || !canSmall}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleSmall}
            title="Chuyển chữ nhỏ / lớn (っ, ゃ, ゅ, ょ, ぁ...)"
            className={`h-8 px-2.5 rounded-lg border text-xs sm:text-sm font-extrabold transition-colors cursor-pointer shrink-0 ${
              canSmall
                ? "bg-[#F59E0B]/20 hover:bg-[#F59E0B]/30 border-[#F59E0B]/60 text-[#FDE68A]"
                : "bg-white/5 border-white/10 text-[#64748B] cursor-not-allowed"
            }`}
          >
            小
          </button>

          {/* Prolonged sound mark ー */}
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onInsert("ー")}
            title="Dấu kéo dài âm (ー)"
            className="h-8 px-2.5 rounded-lg bg-[#1A243C] hover:bg-[#243252] active:bg-[#C81E45] border border-white/15 text-xs sm:text-sm font-extrabold text-[#FFFBF2] transition-colors cursor-pointer shrink-0"
          >
            ー
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Backspace */}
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

          {/* Clear */}
          <button
            type="button"
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClear}
            title="Xóa hết"
            className="h-8 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-bold text-[#CBD5E1] transition-colors cursor-pointer"
          >
            Xóa
          </button>

          {/* Hide Keyboard */}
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

      {/* 10x5 Gojūon Grid */}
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
                  className={`h-8 sm:h-9 rounded-lg border text-sm sm:text-base font-bold leading-none flex items-center justify-center transition-all active:scale-95 cursor-pointer disabled:opacity-50 ${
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
    </div>
  );
}

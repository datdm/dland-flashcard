// Lightweight Japanese text normalization & Romaji -> Hiragana / Katakana converter
// Allows players to type directly with a Japanese IME OR with standard Romaji keys.

const ROMAJI_TO_HIRAGANA: Array<[string, string]> = [
  // 3-char combinations
  ["kya", "きゃ"], ["kyu", "きゅ"], ["kyo", "きょ"],
  ["sha", "しゃ"], ["shu", "しゅ"], ["sho", "しょ"],
  ["sya", "しゃ"], ["syu", "しゅ"], ["syo", "しょ"],
  ["cha", "ちゃ"], ["chu", "ちゅ"], ["cho", "ちょ"],
  ["tya", "ちゃ"], ["tyu", "ちゅ"], ["tyo", "ちょ"],
  ["nya", "にゃ"], ["nyu", "にゅ"], ["nyo", "にょ"],
  ["hya", "ひゃ"], ["hyu", "ひゅ"], ["hyo", "ひょ"],
  ["mya", "みゃ"], ["myu", "みゅ"], ["myo", "みょ"],
  ["rya", "りゃ"], ["ryu", "りゅ"], ["ryo", "りょ"],
  ["gya", "ぎゃ"], ["gyu", "ぎゅ"], ["gyo", "ぎょ"],
  ["jya", "じゃ"], ["jyu", "じゅ"], ["jyo", "じょ"],
  ["zya", "じゃ"], ["zyu", "じゅ"], ["zyo", "じょ"],
  ["bya", "びゃ"], ["byu", "びゅ"], ["byo", "びょ"],
  ["pya", "ぴゃ"], ["pyu", "ぴゅ"], ["pyo", "ぴょ"],
  ["shi", "し"], ["chi", "ち"], ["tsu", "つ"],
  ["xtu", "っ"], ["ltu", "っ"], ["xtsu", "っ"], ["ltsu", "っ"],
  ["xya", "ゃ"], ["xyu", "ゅ"], ["xyo", "ょ"],
  ["lya", "ゃ"], ["lyu", "ゅ"], ["lyo", "ょ"],
  // 2-char combinations
  ["ka", "か"], ["ki", "き"], ["ku", "く"], ["ke", "け"], ["ko", "こ"],
  ["sa", "さ"], ["si", "し"], ["su", "す"], ["se", "せ"], ["so", "そ"],
  ["ta", "た"], ["ti", "ち"], ["tu", "つ"], ["te", "て"], ["to", "と"],
  ["na", "な"], ["ni", "に"], ["nu", "ぬ"], ["ne", "ね"], ["no", "の"],
  ["ha", "は"], ["hi", "ひ"], ["fu", "ふ"], ["hu", "ふ"], ["he", "へ"], ["ho", "ほ"],
  ["ma", "ま"], ["mi", "み"], ["mu", "む"], ["me", "め"], ["mo", "も"],
  ["ya", "や"], ["yu", "ゆ"], ["yo", "よ"],
  ["ra", "ら"], ["ri", "り"], ["ru", "る"], ["re", "れ"], ["ro", "ろ"],
  ["wa", "わ"], ["wo", "を"],
  ["ga", "が"], ["gi", "ぎ"], ["gu", "ぐ"], ["ge", "げ"], ["go", "ご"],
  ["za", "ざ"], ["zi", "じ"], ["ji", "じ"], ["zu", "ず"], ["ze", "ぜ"], ["zo", "ぞ"],
  ["ja", "じゃ"], ["ju", "じゅ"], ["jo", "じょ"],
  ["da", "だ"], ["di", "ぢ"], ["du", "づ"], ["de", "で"], ["do", "ど"],
  ["ba", "ば"], ["bi", "び"], ["bu", "ぶ"], ["be", "べ"], ["bo", "ぼ"],
  ["pa", "ぱ"], ["pi", "ぴ"], ["pu", "ぷ"], ["pe", "ぺ"], ["po", "ぽ"],
  ["fa", "ふぁ"], ["fi", "ふぃ"], ["fe", "ふぇ"], ["fo", "ふぉ"],
  ["va", "ゔぁ"], ["vi", "ゔぃ"], ["vu", "ゔ"], ["ve", "ゔぇ"], ["vo", "ゔぉ"],
  ["wi", "うぃ"], ["we", "うぇ"],
  ["nn", "ん"], ["n'", "ん"],
  ["xa", "ぁ"], ["xi", "ぃ"], ["xu", "ぅ"], ["xe", "ぇ"], ["xo", "ぉ"],
  ["la", "ぁ"], ["li", "ぃ"], ["lu", "ぅ"], ["le", "ぇ"], ["lo", "ぉ"],
  // 1-char vowels & prolongation
  ["a", "あ"], ["i", "い"], ["u", "う"], ["e", "え"], ["o", "お"],
  ["-", "ー"],
];

const ROMAJI_MAP = new Map<string, string>(ROMAJI_TO_HIRAGANA);
const CONSONANTS = new Set(["k", "s", "t", "h", "m", "y", "r", "w", "g", "z", "j", "d", "b", "p", "c", "f", "v"]);
const VOWELS_OR_Y = new Set(["a", "i", "u", "e", "o", "y"]);

export function hiraganaToKatakana(str: string): string {
  let out = "";
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x3041 && code <= 0x3096) {
      out += String.fromCharCode(code + 0x60);
    } else {
      out += str[i];
    }
  }
  return out;
}

export function katakanaToHiragana(str: string): string {
  let out = "";
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else {
      out += str[i];
    }
  }
  return out;
}

/**
 * Live-converts ASCII romaji sequences inside a string to Hiragana (or Katakana if targetKatakana=true),
 * preserving any already-entered Japanese characters and incomplete trailing romaji buffers.
 */
export function convertRomajiLive(input: string, targetKatakana = false): string {
  let result = "";
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];
    const lower = ch.toLowerCase();

    // Non-ASCII / non-romaji character -> preserve directly
    if (!/[a-zA-Z\-']/.test(ch)) {
      result += ch;
      i++;
      continue;
    }

    // Double consonant (small tsu っ), e.g. kk, tt, pp, ss (not nn)
    if (
      i + 1 < len &&
      lower === input[i + 1].toLowerCase() &&
      CONSONANTS.has(lower)
    ) {
      result += targetKatakana ? "ッ" : "っ";
      i++;
      continue;
    }

    // Check 4, 3, 2, 1 char matches
    let matched = false;
    for (let size = 4; size >= 1; size--) {
      if (i + size > len) continue;
      const chunk = input.slice(i, i + size).toLowerCase();
      const kana = ROMAJI_MAP.get(chunk);
      if (kana) {
        result += targetKatakana ? hiraganaToKatakana(kana) : kana;
        i += size;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    // 'n' followed by consonant (not vowel/y/n/') converts to ん
    if (lower === "n" && i + 1 < len) {
      const next = input[i + 1].toLowerCase();
      if (/[a-z]/.test(next) && !VOWELS_OR_Y.has(next) && next !== "n") {
        result += targetKatakana ? "ン" : "ん";
        i++;
        continue;
      }
    }

    // Incomplete romaji buffer -> keep as-is so user can finish typing
    result += ch;
    i++;
  }

  return result;
}

/** Finalize trailing single 'n' -> 'ん' when submitting */
export function finalizeRomaji(input: string, targetKatakana = false): string {
  let converted = convertRomajiLive(input, targetKatakana);
  converted = converted.replace(/n$/i, targetKatakana ? "ン" : "ん");
  return converted;
}

export function hasKanjiChars(text: string): boolean {
  return /[\u4e00-\u9faf\u3400-\u4dbf]/.test(text);
}

export function isMostlyKatakana(text: string): boolean {
  const cleaned = text.replace(/[\s・ー〜～()（）]/g, "");
  if (!cleaned) return false;
  let kata = 0;
  for (const ch of cleaned) {
    if (/[\u30a0-\u30ff]/.test(ch)) kata++;
  }
  return kata / cleaned.length >= 0.6;
}

/** Clean vocabulary field for playable battle answers (strips parenthetical notes, spaces, tilde) */
export function cleanBattleAnswer(raw: string): string {
  return (raw || "")
    .replace(/（[^）]*）/g, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/[～〜~・\s\u3000]/g, "")
    .trim();
}

/** Normalize user answer for fair server-side comparison */
export function normalizeForComparison(raw: string): string {
  return cleanBattleAnswer(raw).toLowerCase();
}

/** Split string into visual Unicode characters (code points) */
export function splitChars(text: string): string[] {
  return Array.from(text);
}

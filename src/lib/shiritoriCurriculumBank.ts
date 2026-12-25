import fs from "fs";
import path from "path";
import {
  endsWithN,
  extractPureKana,
  matchesRequiredKana,
  normalizeReadingToHiragana,
  ShiritoriLevel,
  ShiritoriNextKanaInfo,
  ShiritoriWordEntry,
} from "@/lib/shiritori";

interface RawVocabItem {
  kanji?: string;
  hiragana?: string;
  meaning?: string;
  wordType?: string;
  example?: string;
  exampleMeaning?: string;
}

interface RawLesson {
  vocabulary?: RawVocabItem[];
}

interface RawCurriculumFile {
  lessons?: RawLesson[];
  curriculums?: Array<{ lessons?: RawLesson[] }>;
}

interface CurriculumBankCache {
  playableByLevel: Record<ShiritoriLevel, ShiritoriWordEntry[]>;
  lookupByReading: Map<string, ShiritoriWordEntry>;
  lookupByKanji: Map<string, ShiritoriWordEntry>;
}

const CURRICULUM_FILES: Record<ShiritoriLevel, string[]> = {
  N5: ["n5-curriculum.json", "n5-super-master.json"],
  N4: ["n4-curriculum.json"],
  N3: [
    "n3-mimi-kara-oboeru.json",
    "n3-soumatome-goi.json",
    "n3-soumatome-kanji.json",
    "n3-soumatome-dokkai.json",
  ],
  N2: [
    "n2-mimi-kara-oboeru.json",
    "n2-shinkanzen-goi.json",
    "n2-shinkanzen-dokkai.json",
  ],
};

const LEVEL_ORDER: ShiritoriLevel[] = ["N5", "N4", "N3", "N2"];

// Non-noun pure-kana words commonly present in N5/N4 datasets without wordType metadata
const NON_NOUN_READINGS = new Set([
  // Demonstratives, pronouns & interrogatives
  "これ", "それ", "あれ", "どれ", "ここ", "そこ", "あそこ", "どこ",
  "こちら", "そちら", "あちら", "どちら", "こっち", "そっち", "あっち", "どっち",
  "だれ", "どなた", "なに", "なん", "いつ", "どう", "なぜ", "どうして", "いかが",
  "いくら", "いくつ", "どの", "この", "その", "あの", "こんな", "そんな", "あんな", "どんな",
  "あなた", "わたし", "わたくし", "ぼく", "かれ", "かのじょ", "みんな", "みなさん",
  // Adverbs & conjunctions
  "とても", "あまり", "ぜんぜん", "すこし", "ちょっと", "たくさん", "おおぜい",
  "もう", "まだ", "これから", "それから", "そして", "でも", "しかし", "だから", "それで",
  "けれど", "けれども", "また", "たぶん", "きっと", "ぜひ", "ずっと", "すぐ", "すぐに",
  "そろそろ", "だんだん", "よく", "たいてい", "ときどき", "いつも", "まず", "つぎに",
  "はじめて", "もっとも", "とくに", "やはり", "やっぱり", "ちょうど", "ほぼ", "だいたい",
  "なかなか", "やっと", "ようやく", "きちんと", "しっかり", "ゆっくり", "はっきり",
  "びっくり", "うっかり", "すっかり", "そっくり", "にっこり", "がっかり", "ほっと",
  "じっと", "もっと", "そっと", "ぱっと", "さっと", "ふっと", "いっしょ", "いっしょに",
  "いちばん", "ぜんぶ", "べつべつ", "いろいろ", "まっすぐ", "だいぶ", "ずいぶん",
  "かならず", "ぜったい", "たしか", "たしかに", "もちろん", "わざと", "おもわず",
  "つい", "まるで", "さっき", "さきほど", "まもなく", "もうすぐ", "しばらく",
  // Greetings & interjections
  "はい", "いいえ", "ええ", "まあ", "ああ", "そう", "そうです", "そうですね",
  "ありがとう", "ありがとうございます", "すみません", "ごめんなさい", "ごめん",
  "おはよう", "おはようございます", "こんにちは", "こんばんは", "さようなら",
  "おやすみ", "おやすみなさい", "ただいま", "おかえり", "おかえりなさい",
  "いってきます", "いってらっしゃい", "いらっしゃい", "いらっしゃいませ",
  "しつれいします", "おつかれさま", "おめでとう", "どうぞ", "どうも", "よろしく",
  "はじめまして", "いただきます", "ごちそうさま", "もしもし", "おねがいします",
  // Common N5/N4 i-adjectives & na-adjectives that may appear in hiragana
  "おおきい", "ちいさい", "あたらしい", "ふるい", "いい", "よい", "わるい",
  "あつい", "さむい", "つめたい", "むずかしい", "やさしい", "たかい", "やすい", "ひくい",
  "おもしろい", "おいしい", "いそがしい", "たのしい", "しろい", "くろい", "あかい", "あおい",
  "おおきな", "ちいさな", "おなじ", "きれい", "しずか", "にぎやか", "ゆうめい",
  "しんせつ", "げんき", "ひま", "べんり", "すてき", "たいへん", "じょうず", "へた",
  "すき", "きらい", "だいすき", "だいきらい", "たいせつ", "だいじょうぶ", "むり",
  "ふべん", "あんぜん", "きけん", "ていねい", "ざんねん", "かんたん", "ふくざつ",
  "とくべつ", "ふつう", "ひつよう", "じゅうぶん", "まじめ", "ねっしん", "りっぱ",
  "じゃま", "じょうぶ", "うるさい", "きたない", "きれい", "すごい", "ひどい",
  "こわい", "ねむい", "あぶない", "わかい", "ながい", "みじかい", "あかるい", "くらい",
  "おもい", "かるい", "はやい", "おそい", "ひろい", "せまい", "つよい", "よわい",
  "あまい", "からい", "にがい", "すっぱい", "しょっぱい", "いたい", "かゆい",
  "うまい", "まずい", "ほしい", "うれしい", "かなしい", "さびしい", "はずかしい",
  "めずらしい", "すばらしい", "うつくしい", "ただしい", "くわしい", "したしい",
  "きびしい", "やわらかい", "かたい", "あたたかい", "すずしい", "ぬるい", "ちかい", "とおい",
  "おおい", "すくない", "まるい", "しかくい", "ほそい", "ふとい", "あさい", "ふかい",
  "うすい", "あつい", "こい", "まずい", "眠い",
  // Basic counters/numbers that feel awkward as Shiritori words
  "ひとつ", "ふたつ", "みっつ", "よっつ", "いつつ", "むっつ", "ななつ", "やっつ", "ここのつ", "とお",
  "ひとり", "ふたり", "ついたち", "ふつか", "みっか", "よっか", "いつか", "むいか", "なのか", "ようか", "ここのか", "とおか",
]);

const DISALLOWED_RAW_PATTERN = /[～〜~\[\]［］○〇…0-9０-９?？!！。、「」『』－―\-＝=]/;
const POLITE_OR_PHRASE_SUFFIX =
  /(ます|ません|ました|です|でした|する|します|ください|ましょう|ない|がいい|をする|がある|になる|をみる|がすき|がきらい|がじょうず|がへた)$/;
const FICTIONAL_MEANING_PATTERN = /(giả định|tên người|tên công ty|tên nhân vật|họ người|tên bệnh viện|tên ngân hàng|tên nhà hàng|tên trường|tên cửa hàng)/i;

let cachedBank: CurriculumBankCache | null = null;

function stripParens(raw: string): string {
  return raw
    .replace(/（[^）]*）/g, "")
    .replace(/\([^)]*\)/g, "")
    .trim();
}

function takeFirstVariant(raw: string): string {
  const withoutParens = stripParens(raw);
  const parts = withoutParens.split(/[\s\u3000・／/,、]/);
  return (parts[0] || "").trim();
}

function extractLessons(data: RawCurriculumFile): RawLesson[] {
  const lessons: RawLesson[] = [];
  if (Array.isArray(data.lessons)) {
    lessons.push(...data.lessons);
  }
  if (Array.isArray(data.curriculums)) {
    for (const curr of data.curriculums) {
      if (Array.isArray(curr.lessons)) {
        lessons.push(...curr.lessons);
      }
    }
  }
  return lessons;
}

function cleanMeaning(raw?: string): string {
  if (!raw) return "";
  return raw.replace(/\s+/g, " ").trim();
}

function isPlayableNoun(
  rawKanji: string,
  rawHira: string,
  displayForm: string,
  pureHira: string,
  meaning: string,
  wordType: string
): boolean {
  if (!pureHira || pureHira.length < 2 || pureHira.length > 8) return false;
  if (endsWithN(pureHira)) return false;
  if (pureHira.endsWith("っ")) return false;
  const strippedKanji = stripParens(rawKanji);
  const strippedHira = stripParens(rawHira);
  if (DISALLOWED_RAW_PATTERN.test(strippedKanji) || DISALLOWED_RAW_PATTERN.test(strippedHira)) return false;
  if (!meaning || FICTIONAL_MEANING_PATTERN.test(meaning)) return false;
  // Reject Latin letters or whitespace in display form (e.g. IMC, AKC, A社, multi-word phrases)
  if (/[a-zA-Z\s\u3000]/.test(displayForm)) return false;
  if (POLITE_OR_PHRASE_SUFFIX.test(pureHira)) return false;
  if (NON_NOUN_READINGS.has(pureHira)) return false;

  const wt = wordType.toLowerCase();
  if (wt) {
    // Datasets with explicit wordType (N3, N2) — strictly require noun ("danh")
    if (!wt.includes("danh")) return false;
    if (
      wt.includes("tính từ") ||
      wt.includes("phó từ") ||
      wt.includes("cụm từ") ||
      wt.includes("biểu hiện") ||
      wt.includes("thành ngữ") ||
      wt.includes("quán dụng") ||
      wt.includes("liên từ") ||
      wt.includes("trợ từ")
    ) {
      return false;
    }
    return true;
  }

  // Datasets without wordType (N5, N4) — filter out verbs & i-adjectives by okurigana pattern
  if (/[\u4e00-\u9faf][ぁ-ん]*[うくぐすつぬぶむるい]$/.test(displayForm)) {
    return false;
  }
  // Reject obvious Vietnamese verb/adjective-only glosses if pure hiragana
  if (/^[\u3041-\u3096]+$/.test(displayForm)) {
    if (pureHira.endsWith("い") && pureHira.length >= 3) {
      // Allow known pure-hiragana nouns like やさい/とけい/おかし? They usually have kanji,
      // and common i-adjectives in hiragana end in い
      if (/^(あつ|さむ|たか|やす|ひろ|せま|はや|おそ|なが|みじか|おも|かる|あか|あお|しろ|くろ|あま|から|にが|いた|こわ|ねむ|わか|まる|うす|あさ|ふか|つよ|よわ|ちか|とお|おお|すくな|うま|まず|ほし|うれし|かなし|さびし|たのし|おいし|いそがし|おもしろ|むずかし|やさし|あたらし|めずらし|すばらし|うつくし|はずかし|きびし|あぶな|きたな|うるさ|すずし|あたたか|やわらか)い$/.test(pureHira)) {
        return false;
      }
    }
  }

  return true;
}

function buildCurriculumBank(): CurriculumBankCache {
  const playableByLevel: Record<ShiritoriLevel, ShiritoriWordEntry[]> = {
    N5: [],
    N4: [],
    N3: [],
    N2: [],
  };
  const lookupByReading = new Map<string, ShiritoriWordEntry>();
  const lookupByKanji = new Map<string, ShiritoriWordEntry>();
  const seenPlayableReadings = new Set<string>();

  const dataDir = path.join(process.cwd(), "public", "data");

  for (const level of LEVEL_ORDER) {
    const files = CURRICULUM_FILES[level];
    for (const filename of files) {
      const fullPath = path.join(dataDir, filename);
      if (!fs.existsSync(fullPath)) continue;

      let parsed: RawCurriculumFile;
      try {
        parsed = JSON.parse(fs.readFileSync(fullPath, "utf8")) as RawCurriculumFile;
      } catch (err) {
        console.error(`[ShiritoriCurriculumBank] Failed to read ${filename}:`, err);
        continue;
      }

      const lessons = extractLessons(parsed);
      for (const lesson of lessons) {
        if (!Array.isArray(lesson.vocabulary)) continue;

        for (const item of lesson.vocabulary) {
          const rawKanji = (item.kanji || "").trim();
          const rawHira = (item.hiragana || "").trim();
          const meaning = cleanMeaning(item.meaning);
          const wordType = (item.wordType || "").trim();

          const firstKanji = takeFirstVariant(rawKanji);
          const firstHira = takeFirstVariant(rawHira);
          const displayForm = firstKanji || firstHira;
          const readingSource = firstHira || firstKanji;
          const pureHira = extractPureKana(normalizeReadingToHiragana(readingSource));

          if (!displayForm || !pureHira || pureHira.length < 2) continue;
          if (FICTIONAL_MEANING_PATTERN.test(meaning)) continue;

          const entry: ShiritoriWordEntry = {
            kanji: displayForm,
            hiragana: pureHira,
            meaning: meaning || "từ vựng tiếng Nhật",
            level,
            exampleJa: item.example?.trim() || undefined,
            exampleVi: item.exampleMeaning?.trim() || undefined,
          };

          // Index into lookup maps using lowest JLPT level first (N5 -> N4 -> N3 -> N2)
          if (!lookupByReading.has(pureHira)) {
            lookupByReading.set(pureHira, entry);
          }
          if (firstKanji && !lookupByKanji.has(firstKanji)) {
            lookupByKanji.set(firstKanji, entry);
          }

          // Add to strict per-level playable noun pool ONLY if not already claimed by a lower level
          if (
            !seenPlayableReadings.has(pureHira) &&
            isPlayableNoun(rawKanji, rawHira, displayForm, pureHira, meaning, wordType)
          ) {
            seenPlayableReadings.add(pureHira);
            playableByLevel[level].push(entry);
          }
        }
      }
    }
  }

  return {
    playableByLevel,
    lookupByReading,
    lookupByKanji,
  };
}

export function getCurriculumBank(): CurriculumBankCache {
  if (!cachedBank) {
    cachedBank = buildCurriculumBank();
  }
  return cachedBank;
}

/**
 * Look up a word in the app's N5–N2 curriculum datasets to get its authoritative JLPT level and meaning.
 */
export function lookupCurriculumWord(
  input: string,
  reading?: string
): ShiritoriWordEntry | undefined {
  const bank = getCurriculumBank();
  const trimmed = takeFirstVariant(input.trim());
  if (trimmed && bank.lookupByKanji.has(trimmed)) {
    return bank.lookupByKanji.get(trimmed);
  }
  const pureFromReading = reading ? extractPureKana(normalizeReadingToHiragana(reading)) : "";
  if (pureFromReading && bank.lookupByReading.has(pureFromReading)) {
    return bank.lookupByReading.get(pureFromReading);
  }
  const pureFromInput = extractPureKana(normalizeReadingToHiragana(trimmed));
  if (pureFromInput && bank.lookupByReading.has(pureFromInput)) {
    return bank.lookupByReading.get(pureFromInput);
  }
  return undefined;
}

/**
 * Pick a clean, fun opening noun strictly from the chosen JLPT level's curriculum.
 */
export function pickCurriculumStarterWord(level: ShiritoriLevel): ShiritoriWordEntry | null {
  const bank = getCurriculumBank();
  const pool = bank.playableByLevel[level];
  if (!pool || pool.length === 0) return null;

  // Prefer words whose ending kana also has plenty of follow-ups (avoid rare endings on turn 0)
  const comfortable = pool.filter((w) => {
    const chars = Array.from(w.hiragana);
    const last = chars[chars.length - 1];
    return chars.length >= 2 && chars.length <= 5 && !["ゐ", "ゑ", "を", "づ", "ぢ"].includes(last);
  });
  const source = comfortable.length > 0 ? comfortable : pool;
  return source[Math.floor(Math.random() * source.length)];
}

/**
 * Shuffle an array using Fisher-Yates (returns a shallow copy).
 */
function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Find unused curriculum nouns strictly at the requested JLPT level matching the required kana.
 */
export function findCurriculumCandidates(
  required: ShiritoriNextKanaInfo,
  usedReadings: Set<string>,
  level: ShiritoriLevel,
  maxCount = 12
): ShiritoriWordEntry[] {
  const bank = getCurriculumBank();
  const pool = bank.playableByLevel[level] || [];
  const matches = pool.filter((w) => {
    if (usedReadings.has(w.hiragana) || endsWithN(w.hiragana)) return false;
    return matchesRequiredKana(w.hiragana, required);
  });
  return shuffle(matches).slice(0, maxCount);
}

import { GoogleGenerativeAI } from "@google/generative-ai";
import { BattleLevel, BattleScriptMode, BattleWord } from "@/types/battle";
import { cleanBattleAnswer } from "./japaneseRomaji";
import { sampleBattleWords } from "./battleVocabLoader";

export interface BattleBasicTopic {
  id: string;
  name: string;
  desc: string;
}

export const BATTLE_BASIC_TOPICS: BattleBasicTopic[] = [
  {
    id: "daily-life",
    name: "Giao tiếp & Đời sống",
    desc: "Chào hỏi, gia đình, sinh hoạt hàng ngày",
  },
  {
    id: "work-office",
    name: "Công việc & Công sở",
    desc: "Văn phòng, họp hành, nghề nghiệp, IT",
  },
  {
    id: "travel-food",
    name: "Du lịch & Ẩm thực",
    desc: "Đi lại, nhà hàng, mua sắm, món ăn",
  },
];

export function resolveBasicTopicName(topicId: string, customTopicName?: string): string {
  const custom = (customTopicName || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 80);
  if (custom) return custom;
  const preset = BATTLE_BASIC_TOPICS.find((t) => t.id === topicId);
  if (preset) return preset.name;
  return BATTLE_BASIC_TOPICS[0].name;
}

const CANDIDATE_MODELS = [
  "gemini-3.8-flash",
  "gemini-3-flash-preview",
  "gemini-3.7-flash",
  "gemini-flash-lite-latest",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];

const RANDOM_SUB_ANGLES = [
  "động từ hành động thực tế trong đời sống",
  "tính từ và trạng từ miêu tả sắc thái",
  "đồ vật, dụng cụ và vật dụng cụ thể",
  "tình huống giao tiếp bất ngờ hoặc ít gặp hơn",
  "cảm xúc, tâm trạng và phản ứng tự nhiên",
  "địa điểm, không gian và di chuyển",
  "từ ghép Kanji giàu ý nghĩa",
  "từ vay mượn Katakana hiện đại thông dụng",
  "thói quen sinh hoạt, cuối tuần và sở thích",
  "xử lý sự cố, hỏi thăm và nhờ vả",
  "thời gian, thời tiết và mùa trong năm",
  "mua bán, giá cả và dịch vụ",
  "sức khỏe, nghỉ ngơi và thói quen tốt",
  "học tập, công nghệ và kết nối bạn bè",
];

declare global {
  // eslint-disable-next-line no-var
  var __learndRecentBattleWords: Map<string, string[]> | undefined;
}

function getRecentCache(): Map<string, string[]> {
  if (!globalThis.__learndRecentBattleWords) {
    globalThis.__learndRecentBattleWords = new Map();
  }
  return globalThis.__learndRecentBattleWords;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface RawAiBattleWord {
  kanji?: string;
  hiragana?: string;
  meaning?: string;
}

function parseAiWordArray(rawText: string): RawAiBattleWord[] {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (text: string): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  };

  let parsed = tryParse(cleaned);
  if (!parsed) {
    const startObj = cleaned.indexOf("{");
    const endObj = cleaned.lastIndexOf("}");
    if (startObj !== -1 && endObj > startObj) {
      parsed = tryParse(cleaned.slice(startObj, endObj + 1));
    }
  }
  if (!parsed) {
    const startArr = cleaned.indexOf("[");
    const endArr = cleaned.lastIndexOf("]");
    if (startArr !== -1 && endArr > startArr) {
      parsed = tryParse(cleaned.slice(startArr, endArr + 1));
    }
  }

  if (Array.isArray(parsed)) {
    return parsed as RawAiBattleWord[];
  }
  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.words)) return obj.words as RawAiBattleWord[];
    if (Array.isArray(obj.vocabulary)) return obj.vocabulary as RawAiBattleWord[];
  }
  return [];
}

function sanitizeAiWord(
  raw: RawAiBattleWord,
  index: number,
  level: BattleLevel,
  topicId: string,
  topicName: string,
  scriptMode: BattleScriptMode
): BattleWord | null {
  const meaning =
    typeof raw.meaning === "string"
      ? raw.meaning.replace(/[\r\n\t]+/g, " ").trim().slice(0, 80)
      : "";
  if (!meaning) return null;

  const rawKanji = cleanBattleAnswer(typeof raw.kanji === "string" ? raw.kanji : "");
  const rawKana = cleanBattleAnswer(typeof raw.hiragana === "string" ? raw.hiragana : "");
  const effectiveKana = rawKana || rawKanji;
  if (!effectiveKana) return null;

  if (/[a-zA-Z]/.test(effectiveKana)) return null;

  const kanaLen = Array.from(effectiveKana).length;
  if (kanaLen < 1 || kanaLen > 12) return null;

  const hasDistinctKanji =
    Boolean(rawKanji) &&
    rawKanji !== effectiveKana &&
    Array.from(rawKanji).length <= 10 &&
    !/[a-zA-Z]/.test(rawKanji);

  if (scriptMode === "kanji" && !hasDistinctKanji) {
    return null;
  }

  return {
    id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${index}`,
    kanji: hasDistinctKanji ? rawKanji : "",
    hiragana: effectiveKana,
    meaning,
    level: level === "ALL" ? "N4" : level,
    topicId,
    topicName,
  };
}

export async function generateBattleWordsWithAI(params: {
  level: BattleLevel;
  topicId: string;
  topicName: string;
  wordCount: number;
  scriptMode: BattleScriptMode;
  excludeWords?: string[];
}): Promise<{ words: BattleWord[]; generatedByAI: boolean }> {
  const targetCount = Math.max(5, Math.min(100, Math.round(params.wordCount) || 20));
  const requestCount = Math.min(100, targetCount + 14);
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

  const cacheKey = `${params.level}::${params.topicName.trim().toLowerCase()}`;
  const recentCache = getRecentCache();
  const serverRecent = recentCache.get(cacheKey) || [];
  const clientExcluded = Array.isArray(params.excludeWords)
    ? params.excludeWords
        .filter((w): w is string => typeof w === "string" && w.trim().length > 0)
        .map((w) => cleanBattleAnswer(w))
        .filter(Boolean)
    : [];

  const excludeList = Array.from(new Set([...clientExcluded, ...serverRecent])).slice(-60);
  const excludeSet = new Set(excludeList);

  const pickedAngles = shuffleArray(RANDOM_SUB_ANGLES).slice(0, 3);
  const randomSeed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const levelDesc =
    params.level === "ALL" ? "JLPT N5 đến N2 (đa dạng cấp độ)" : `JLPT ${params.level}`;
  const scriptHint =
    params.scriptMode === "kanji"
      ? "BẮT BUỘC ưu tiên các từ có chữ Hán (Kanji) thông dụng (1–6 ký tự Kanji) và kèm cách đọc Hiragana chính xác."
      : params.scriptMode === "kana"
      ? "Ưu tiên các từ đọc ngắn gọn bằng Hiragana/Katakana (2–8 ký tự Kana)."
      : "Kết hợp tự nhiên từ có Kanji và từ dùng Katakana/Hiragana phù hợp chủ đề.";

  const excludePromptLine =
    excludeList.length > 0
      ? `- TUYỆT ĐỐI KHÔNG DÙNG LẠI bất kỳ từ nào trong danh sách đã xuất hiện ở các ván trước: ${excludeList.join(", ")}. Hãy chọn các từ MỚI LẠ, ĐA DẠNG khác hẳn trong cùng chủ đề này!`
      : "- Hãy chọn bộ từ đa dạng, mới mẻ, tránh chỉ lặp lại những từ quá sáo rỗng quen thuộc nhất.";

  let aiWords: BattleWord[] = [];

  if (apiKey) {
    const genAI = new GoogleGenerativeAI(apiKey);
    const prompt = `Bạn là giáo viên tiếng Nhật chuyên luyện thi JLPT (Mã phiên ngẫu nhiên: ${randomSeed}).
Hãy tạo đúng ${requestCount} từ vựng tiếng Nhật KHÔNG TRÙNG LẶP thuộc chủ đề: "${params.topicName}", trình độ ${levelDesc}.

Hướng khai thác ngẫu nhiên cho ván đấu này (hãy phân bổ từ vựng xoay quanh các khía cạnh sau để tạo sự mới mẻ):
1. ${pickedAngles[0]}
2. ${pickedAngles[1]}
3. ${pickedAngles[2]}

Yêu cầu nghiêm ngặt:
- ${scriptHint}
${excludePromptLine}
- Mỗi từ phải có:
  + "kanji": chữ Hán chuẩn của từ (nếu từ thuần Hiragana hoặc Katakana thì để chuỗi rỗng ""). Không thêm furigana, dấu ngoặc, hay dấu câu.
  + "hiragana": cách đọc thuần Hiragana hoặc Katakana (tối đa 10 ký tự, tuyệt đối không chứa chữ Latin/romaji hay dấu ngoặc).
  + "meaning": nghĩa tiếng Việt ngắn gọn, rõ ràng, dễ hiểu để người chơi đoán nhanh (tối đa 55 ký tự).
- Trả về DUY NHẤT một đối tượng JSON hợp lệ (không giải thích thêm, không markdown):
{
  "words": [
    { "kanji": "会議", "hiragana": "かいぎ", "meaning": "Cuộc họp" }
  ]
}`;

    for (const modelName of CANDIDATE_MODELS) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 1.15,
            topP: 0.95,
          },
        });
        const result = await model.generateContent(prompt);
        const text = result.response.text();
        if (!text) continue;

        const parsed = parseAiWordArray(text);
        const seen = new Set<string>();
        const freshList: BattleWord[] = [];
        const repeatedList: BattleWord[] = [];

        for (let i = 0; i < parsed.length; i++) {
          const item = sanitizeAiWord(
            parsed[i],
            i,
            params.level,
            params.topicId,
            params.topicName,
            params.scriptMode
          );
          if (!item) continue;
          const key = `${item.kanji}|${item.hiragana}`;
          if (seen.has(key)) continue;
          seen.add(key);

          const isRepeated =
            excludeSet.has(item.hiragana) || (item.kanji ? excludeSet.has(item.kanji) : false);
          if (isRepeated) {
            repeatedList.push(item);
          } else {
            freshList.push(item);
          }
        }

        // Prioritize brand-new shuffled words first, only use repeated ones if needed to meet targetCount
        const combined = [...shuffleArray(freshList), ...shuffleArray(repeatedList)];
        if (combined.length >= Math.min(5, targetCount)) {
          aiWords = combined.slice(0, targetCount);
          break;
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`[Battle AI] Model ${modelName} failed:`, message);
      }
    }
  }

  // Top up with curriculum vocab fallback ONLY if AI returned fewer words or failed
  if (aiWords.length < targetCount) {
    const seen = new Set(aiWords.map((w) => `${w.kanji}|${w.hiragana}`));
    const fallbackPool = shuffleArray(
      sampleBattleWords(params.level, "ALL", targetCount + 25, params.scriptMode)
    );
    for (const w of fallbackPool) {
      const key = `${w.kanji}|${w.hiragana}`;
      if (seen.has(key)) continue;
      if (excludeSet.has(w.hiragana) || (w.kanji && excludeSet.has(w.kanji))) continue;
      seen.add(key);
      aiWords.push({
        ...w,
        topicId: params.topicId,
        topicName: params.topicName,
      });
      if (aiWords.length >= targetCount) break;
    }
    // Second pass without exclude filter if still short
    if (aiWords.length < targetCount) {
      for (const w of fallbackPool) {
        const key = `${w.kanji}|${w.hiragana}`;
        if (seen.has(key)) continue;
        seen.add(key);
        aiWords.push({
          ...w,
          topicId: params.topicId,
          topicName: params.topicName,
        });
        if (aiWords.length >= targetCount) break;
      }
    }
  }

  const finalWords = shuffleArray(aiWords).slice(0, targetCount);

  // Record generated words in rolling server cache so subsequent rooms get different vocabulary
  if (finalWords.length > 0) {
    const tokens = finalWords.map((w) => w.kanji || w.hiragana).filter(Boolean);
    const updated = Array.from(new Set([...serverRecent, ...tokens])).slice(-80);
    recentCache.set(cacheKey, updated);
  }

  return {
    words: finalWords,
    generatedByAI: finalWords.some((w) => w.id.startsWith("ai-")),
  };
}

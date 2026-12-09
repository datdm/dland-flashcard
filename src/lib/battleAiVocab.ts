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
  const meaning = typeof raw.meaning === "string" ? raw.meaning.replace(/[\r\n\t]+/g, " ").trim().slice(0, 80) : "";
  if (!meaning) return null;

  const rawKanji = cleanBattleAnswer(typeof raw.kanji === "string" ? raw.kanji : "");
  const rawKana = cleanBattleAnswer(typeof raw.hiragana === "string" ? raw.hiragana : "");
  const effectiveKana = rawKana || rawKanji;
  if (!effectiveKana) return null;

  // Reject Latin letters inside kana reading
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
    id: `ai-${Date.now()}-${index}`,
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
}): Promise<{ words: BattleWord[]; generatedByAI: boolean }> {
  const targetCount = Math.max(5, Math.min(100, Math.round(params.wordCount) || 20));
  const requestCount = Math.min(100, targetCount + 6);
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

  const levelDesc =
    params.level === "ALL" ? "JLPT N5 đến N2 (đa dạng cấp độ)" : `JLPT ${params.level}`;
  const scriptHint =
    params.scriptMode === "kanji"
      ? "BẮT BUỘC ưu tiên các từ có chữ Hán (Kanji) thông dụng (1–6 ký tự Kanji) và kèm cách đọc Hiragana chính xác."
      : params.scriptMode === "kana"
      ? "Ưu tiên các từ đọc ngắn gọn bằng Hiragana/Katakana (2–8 ký tự Kana)."
      : "Kết hợp tự nhiên từ có Kanji và từ dùng Katakana/Hiragana phù hợp chủ đề.";

  let aiWords: BattleWord[] = [];

  if (apiKey) {
    const genAI = new GoogleGenerativeAI(apiKey);
    const prompt = `Bạn là giáo viên tiếng Nhật chuyên luyện thi JLPT.
Hãy tạo đúng ${requestCount} từ vựng tiếng Nhật KHÔNG TRÙNG LẶP thuộc chủ đề: "${params.topicName}", trình độ ${levelDesc}.

Yêu cầu nghiêm ngặt:
- ${scriptHint}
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
            temperature: 0.9,
          },
        });
        const result = await model.generateContent(prompt);
        const text = result.response.text();
        if (!text) continue;

        const parsed = parseAiWordArray(text);
        const seen = new Set<string>();
        const cleanedList: BattleWord[] = [];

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
          cleanedList.push(item);
          if (cleanedList.length >= targetCount) break;
        }

        if (cleanedList.length >= Math.min(5, targetCount)) {
          aiWords = cleanedList;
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
    const needed = targetCount - aiWords.length;
    const seen = new Set(aiWords.map((w) => `${w.kanji}|${w.hiragana}`));
    const fallbackPool = sampleBattleWords(params.level, "ALL", targetCount + 10, params.scriptMode);
    for (const w of fallbackPool) {
      const key = `${w.kanji}|${w.hiragana}`;
      if (seen.has(key)) continue;
      seen.add(key);
      aiWords.push({
        ...w,
        topicId: params.topicId,
        topicName: params.topicName,
      });
      if (aiWords.length >= targetCount || aiWords.length >= targetCount - needed + needed) {
        if (aiWords.length >= targetCount) break;
      }
    }
  }

  return {
    words: aiWords.slice(0, targetCount),
    generatedByAI: aiWords.some((w) => w.id.startsWith("ai-")),
  };
}

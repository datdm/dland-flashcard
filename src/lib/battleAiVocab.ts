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

// Fast, reliable Gemini models prioritized first
const CANDIDATE_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.0-flash",
  "gemini-flash-lite-latest",
  "gemini-3-flash-preview",
];

// Concrete micro-scenarios per preset topic to force genuine lexical variety every generation
const TOPIC_MICRO_SCENARIOS: Record<string, string[]> = {
  "daily-life": [
    "dọn dẹp nhà cửa, giặt giũ và đồ gia dụng",
    "khám bệnh, hiệu thuốc, triệu chứng và chăm sóc sức khỏe",
    "thuê nhà, nội thất căn hộ và hàng xóm",
    "mua sắm quần áo, phụ kiện và đổi trả hàng",
    "thời tiết 4 mùa, thiên nhiên và cây cối xung quanh",
    "cảm xúc, tâm trạng, tính cách và mối quan hệ bạn bè",
    "thể thao, tập gym, sở thích cuối tuần và giải trí",
    "ngân hàng, bưu điện, thủ tục hành chính và giấy tờ",
    "thú cưng, công viên và hoạt động ngoài trời",
    "trường học, thi cử, thư viện và kỹ năng tự học",
    "sửa chữa đồ đạc, điện nước và sinh hoạt chung cư",
    "giao tiếp hàng ngày, mời mọc, từ chối và xin lỗi",
  ],
  "work-office": [
    "phỏng vấn xin việc, hồ sơ CV và tuyển dụng",
    "họp giao ban, thuyết trình và báo cáo số liệu",
    "email thương mại, gọi điện và tiếp đón khách hàng",
    "lập trình phần mềm, mạng, bảo mật và sự cố IT",
    "quản lý dự án, tiến độ, deadline và phân công",
    "hợp đồng, đàm phán giá cả và đối tác kinh doanh",
    "lương thưởng, nghỉ phép, tăng ca và phúc lợi nhân sự",
    "văn phòng phẩm, thiết bị công sở và in ấn tài liệu",
    "kinh doanh, tiếp thị, quảng cáo và bán hàng",
    "kế toán, hóa đơn, ngân sách và chi phí doanh nghiệp",
    "đào tạo nhân viên mới, quy trình và văn hóa công ty",
    "khởi nghiệp, đổi mới sáng tạo và xu hướng thị trường",
  ],
  "travel-food": [
    "sân bay, xuất nhập cảnh, hành lý và chuyến bay",
    "tàu điện, shinkansen, đổi tuyến và mua vé đi lại",
    "khách sạn, ryokan, đặt phòng và suối nước nóng onsen",
    "quán ăn bình dân, gọi món, gia vị và hương vị món ăn",
    "nguyên liệu nấu ăn, rau củ, hải sản và dụng cụ bếp",
    "quán cà phê, đồ uống, tráng miệng và bánh ngọt Nhật",
    "tham quan đền chùa, bảo tàng, lễ hội và di tích",
    "mua quà lưu niệm, chợ đêm và đặc sản vùng miền",
    "hỏi đường, bản đồ, lạc đường và nhờ giúp đỡ khẩn cấp",
    "cắm trại, biển đảo, leo núi và chụp ảnh phong cảnh",
    "thuê xe, luật giao thông và di chuyển trong thành phố",
    "đặt bàn nhà hàng, dị ứng thực phẩm và thanh toán hóa đơn",
  ],
};

const GENERIC_SUB_ANGLES = [
  "động từ hành động cụ thể trong thực tế",
  "tính từ và trạng từ miêu tả sắc thái chi tiết",
  "đồ vật, công cụ và vật dụng ít gặp hơn",
  "tình huống phát sinh sự cố hoặc hỏi đáp thực tế",
  "cảm xúc, đánh giá và phản ứng tự nhiên",
  "địa điểm, không gian và hoạt động liên quan",
  "từ ghép Kanji giàu ý nghĩa theo đúng chủ đề",
  "từ Katakana hiện đại thông dụng trong chủ đề",
  "thói quen, quy trình và các bước thực hiện",
  "con người, vai trò và giao tiếp trong chủ đề",
];

const KANA_ROW_GROUPS = [
  "あ・か・さ (a, ka, sa)",
  "た・な・は (ta, na, ha)",
  "ま・や・ら・わ (ma, ya, ra, wa)",
  "か・た・ま (ka, ta, ma)",
  "さ・は・ら (sa, ha, ra)",
  "あ・な・や (a, na, ya)",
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
  // Request extra candidate words so after strict filtering + shuffling we still have a fresh full set
  const requestCount = Math.min(80, Math.max(targetCount + 16, Math.round(targetCount * 1.7)));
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

  const excludeList = Array.from(new Set([...clientExcluded, ...serverRecent])).slice(-120);
  const excludeSet = new Set(excludeList);

  const presetScenarios = TOPIC_MICRO_SCENARIOS[params.topicId];
  const chosenScenarios = presetScenarios
    ? shuffleArray(presetScenarios).slice(0, 2)
    : shuffleArray(GENERIC_SUB_ANGLES).slice(0, 3);
  const chosenKanaGroup = KANA_ROW_GROUPS[Math.floor(Math.random() * KANA_ROW_GROUPS.length)];
  const randomSeed = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9).toUpperCase()}`;

  const levelDesc =
    params.level === "ALL" ? "JLPT N5 đến N2 (đa dạng cấp độ)" : `JLPT ${params.level}`;
  const scriptHint =
    params.scriptMode === "kanji"
      ? "BẮT BUỘC ưu tiên các từ có chữ Hán (Kanji) thông dụng (1–6 ký tự Kanji) và kèm cách đọc Hiragana chính xác."
      : params.scriptMode === "kana"
      ? "Ưu tiên các từ đọc ngắn gọn bằng Hiragana/Katakana (2–8 ký tự Kana)."
      : "Kết hợp tự nhiên từ có Kanji và từ dùng Katakana/Hiragana phù hợp chủ đề.";

  const excludePromptBlock =
    excludeList.length > 0
      ? `- DANH SÁCH CẤM (TUYỆT ĐỐI KHÔNG ĐƯỢC SINH LẠI BẤT KỲ TỪ NÀO SAU ĐÂY): ${excludeList.join(", ")}.
- Hãy đào sâu vào kho từ vựng phong phú khác của chủ đề "${params.topicName}" để bộ từ lần này KHÁC HẲN các lần trước!`
      : `- Tránh chỉ liệt kê các từ quá rập khuôn/cũ kỹ; hãy chọn bộ từ vựng phong phú, sinh động và bất ngờ hơn trong chủ đề "${params.topicName}".`;

  let aiWords: BattleWord[] = [];

  if (apiKey) {
    const genAI = new GoogleGenerativeAI(apiKey);
    const prompt = `Bạn là giáo viên tiếng Nhật chuyên luyện thi JLPT.
[PHIÊN SINH NGẪU NHIÊN #${randomSeed}]
Hãy tạo đúng ${requestCount} từ vựng tiếng Nhật HOÀN TOÀN MỚI, KHÔNG TRÙNG LẶP thuộc chủ đề: "${params.topicName}", trình độ ${levelDesc}.

Bối cảnh ngẫu nhiên bắt buộc tập trung cho ván đấu này (để mỗi lần tạo ra một bộ từ khác nhau):
${chosenScenarios.map((s, idx) => `${idx + 1}. ${s}`).join("\n")}
- Phân bổ đa dạng chữ cái đầu, ưu tiên khai thác thêm các từ thuộc hàng âm ${chosenKanaGroup} bên cạnh các hàng âm khác.

Yêu cầu nghiêm ngặt:
- ${scriptHint}
${excludePromptBlock}
- Mỗi từ phải có:
  + "kanji": chữ Hán chuẩn của từ (nếu từ thuần Hiragana hoặc Katakana thì để chuỗi rỗng ""). Không thêm furigana, dấu ngoặc, hay dấu câu.
  + "hiragana": cách đọc thuần Hiragana hoặc Katakana (tối đa 10 ký tự, tuyệt đối không chứa chữ Latin/romaji hay dấu ngoặc).
  + "meaning": nghĩa tiếng Việt ngắn gọn, rõ ràng, dễ hiểu để người chơi đoán nhanh (tối đa 55 ký tự).
- Trả về DUY NHẤT một đối tượng JSON hợp lệ (không giải thích thêm, không markdown):
{
  "words": [
    { "kanji": "領収書", "hiragana": "りょうしゅうしょ", "meaning": "Hóa đơn biên nhận" }
  ]
}`;

    for (const modelName of CANDIDATE_MODELS) {
      try {
        const model = genAI.getGenerativeModel({
          model: modelName,
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 1.35,
            topP: 0.95,
            topK: 64,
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

  // Fallback top-up if AI returned fewer words or failed
  if (aiWords.length < targetCount) {
    const seen = new Set(aiWords.map((w) => `${w.kanji}|${w.hiragana}`));
    const fallbackPool = shuffleArray(
      sampleBattleWords(params.level, "ALL", targetCount + 40, params.scriptMode)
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

  if (finalWords.length > 0) {
    const tokens: string[] = [];
    for (const w of finalWords) {
      if (w.kanji) tokens.push(w.kanji);
      if (w.hiragana) tokens.push(w.hiragana);
    }
    const updated = Array.from(new Set([...serverRecent, ...tokens])).slice(-140);
    recentCache.set(cacheKey, updated);
  }

  return {
    words: finalWords,
    generatedByAI: finalWords.some((w) => w.id.startsWith("ai-")),
  };
}

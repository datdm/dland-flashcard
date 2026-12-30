import { NextRequest, NextResponse } from "next/server";
import { enforceNextApiRateLimit } from "@/lib/apiSecurity";
import { cleanJsonOutput, generateGeminiText } from "@/lib/geminiClient";
import type { WordType } from "@/types";

export interface AnalyzedNewsParagraph {
  text: string; // For ja: ruby-annotated "{漢字|かんじ}" string; for en: clear English paragraph
  plainText: string; // Clean text for TTS
  vi: string; // Vietnamese translation
}

export interface AnalyzedNewsVocab {
  kanji: string; // ja: kanji/word | en: English word
  hiragana: string; // ja: hiragana reading | en: IPA pronunciation
  onyomi?: string; // ja: Âm Hán Việt | en: POS (n., v., adj.)
  meaning: string;
  wordType: WordType;
  level?: string;
}

export interface AnalyzedNewsGrammar {
  pattern: string;
  meaning: string;
  explanation: string;
}

export interface AnalyzedNewsResult {
  easyTitle: string;
  plainTitle: string;
  titleVi: string;
  paragraphs: AnalyzedNewsParagraph[];
  vocabulary: AnalyzedNewsVocab[];
  grammarNotes: AnalyzedNewsGrammar[];
}

const VALID_WORD_TYPES = new Set<WordType>([
  "Danh từ",
  "Tính từ",
  "Động từ",
  "Phó từ",
  "Liên từ",
  "Trợ từ",
  "Khác",
]);

function stripRubyMarkup(text: string): string {
  return String(text || "").replace(/\{([^|{}]+)\|([^|{}]+)\}/g, "$1");
}

export async function POST(req: NextRequest) {
  const rateLimited = enforceNextApiRateLimit(req, {
    key: "next:news-analyze",
    limit: 20,
    windowMs: 60 * 1000,
    message: "Bạn gửi yêu cầu phân tích báo quá nhanh. Vui lòng thử lại sau 1 phút.",
  });
  if (rateLimited) return rateLimited;

  try {
    const body = await req.json();
    const lang: "ja" | "en" = body?.lang === "en" ? "en" : "ja";
    const mode: "easy" | "original" = body?.mode === "original" ? "original" : "easy";
    const title = String(body?.title || "").trim().slice(0, 300);
    const content = String(body?.content || "").trim().slice(0, 4000);

    if (!title && !content) {
      return NextResponse.json(
        { error: "Vui lòng cung cấp tiêu đề hoặc nội dung bài báo để phân tích." },
        { status: 400 }
      );
    }

    const prompt =
      lang === "ja"
        ? `Bạn là giáo viên tiếng Nhật chuyên biên soạn bài đọc theo phong cách NHK News Web Easy (やさしい日本語).
Hãy phân tích bản tin sau và trả về DUY NHẤT 1 JSON object hợp lệ (không markdown, không text ngoài JSON).

Chế độ: ${
            mode === "easy"
              ? "EASY (Viết lại thành 3–4 đoạn văn tiếng Nhật dễ hiểu trình độ N4–N3 giống NHK News Web Easy, câu ngắn rõ ràng, lịch sự です/ます, giữ nguyên thông tin sự kiện chính xác)."
              : "ORIGINAL (Giữ nguyên nội dung tiếng Nhật gốc người dùng cung cấp, chia đoạn hợp lý và gắn Furigana đầy đủ)."
          }

QUY TẮC QUAN TRỌNG VỀ FURIGANA:
- Mọi từ có Kanji trong "easyTitle" và "paragraphs[].text" PHẢI được bọc đúng cú pháp {Kanji|hiragana}, ví dụ: {天気|てんき}が{悪|わる}くなります hoặc {日本|にほん}の{会社|かいしゃ}.
- KHÔNG bọc chữ hiragana/katakana thuần túy.

Cấu trúc JSON bắt buộc:
{
  "easyTitle": "Tiêu đề tiếng Nhật có {Kanji|furigana}",
  "titleVi": "Tiêu đề dịch sang tiếng Việt tự nhiên",
  "paragraphs": [
    {
      "text": "Đoạn văn tiếng Nhật có {Kanji|furigana}",
      "vi": "Bản dịch tiếng Việt tương ứng"
    }
  ],
  "vocabulary": [
    {
      "kanji": "Từ Kanji hoặc từ gốc",
      "hiragana": "Cách đọc Hiragana",
      "onyomi": "Âm Hán Việt IN HOA (nếu có Kanji, vd: THIÊN KHÍ)",
      "meaning": "Nghĩa tiếng Việt ngắn gọn",
      "wordType": "Chỉ chọn 1 trong: Danh từ, Tính từ, Động từ, Phó từ, Liên từ, Trợ từ, Khác",
      "level": "N5 | N4 | N3 | N2"
    }
  ],
  "grammarNotes": [
    {
      "pattern": "Mẫu ngữ pháp xuất hiện trong bài (vd: ～によると)",
      "meaning": "Nghĩa tiếng Việt ngắn gọn",
      "explanation": "Giải thích cách dùng ngắn gọn 1–2 câu"
    }
  ]
}
Hãy trích 8–12 từ vựng trọng tâm nhất trong bài và 2–4 điểm ngữ pháp hữu ích.

Tiêu đề: ${title}
Nội dung:
${content}`
        : `You are an expert English teacher creating a learner-friendly bilingual news lesson (Cambridge B1–B2 style).
Analyze the following English news item and return ONLY a single valid JSON object (no markdown, no extra text).

Mode: ${
            mode === "easy"
              ? "EASY (Rewrite/expand into 3–4 clear, natural B1-level English paragraphs preserving all facts accurately)."
              : "ORIGINAL (Keep the provided English text split into clear paragraphs and translate accurately to Vietnamese)."
          }

Required JSON schema:
{
  "easyTitle": "Clear English title",
  "titleVi": "Natural Vietnamese translation of title",
  "paragraphs": [
    {
      "text": "English paragraph",
      "vi": "Natural Vietnamese translation"
    }
  ],
  "vocabulary": [
    {
      "kanji": "English word or collocation",
      "hiragana": "/IPA pronunciation/",
      "onyomi": "n. | v. | adj. | adv. | phrase",
      "meaning": "Concise Vietnamese meaning",
      "wordType": "Strictly one of: Danh từ, Tính từ, Động từ, Phó từ, Liên từ, Trợ từ, Khác",
      "level": "A2 | B1 | B2 | C1"
    }
  ],
  "grammarNotes": [
    {
      "pattern": "Key grammar structure or collocation from the article",
      "meaning": "Vietnamese meaning",
      "explanation": "Brief explanation in Vietnamese (1–2 sentences)"
    }
  ]
}
Extract 8–12 key vocabulary items and 2–4 useful grammar/collocation notes.

Title: ${title}
Content:
${content}`;

    const raw = await generateGeminiText({
      input: prompt,
      json: true,
      speed: "fast",
      maxOutputTokens: 3200,
      label: "news-analyze",
    });

    const cleaned = cleanJsonOutput(raw, "object");
    const parsed = JSON.parse(cleaned);

    const easyTitle = String(parsed.easyTitle || title).trim();
    const titleVi = String(parsed.titleVi || "").trim();

    const paragraphs: AnalyzedNewsParagraph[] = Array.isArray(parsed.paragraphs)
      ? parsed.paragraphs
          .filter((p: unknown): p is { text?: string; vi?: string } => !!p && typeof p === "object")
          .map((p: { text?: string; vi?: string }) => {
            const text = String(p.text || "").trim();
            return {
              text,
              plainText: stripRubyMarkup(text),
              vi: String(p.vi || "").trim(),
            };
          })
          .filter((p: AnalyzedNewsParagraph) => p.text.length > 0)
      : [];

    const vocabulary: AnalyzedNewsVocab[] = Array.isArray(parsed.vocabulary)
      ? parsed.vocabulary
          .filter((v: unknown): v is Record<string, unknown> => !!v && typeof v === "object")
          .map((v: Record<string, unknown>) => {
            const rawWt = String(v.wordType || "Khác") as WordType;
            return {
              kanji: String(v.kanji || "").trim(),
              hiragana: String(v.hiragana || "").trim(),
              onyomi: String(v.onyomi || "").trim(),
              meaning: String(v.meaning || "").trim(),
              wordType: VALID_WORD_TYPES.has(rawWt) ? rawWt : "Khác",
              level: String(v.level || "").trim() || undefined,
            };
          })
          .filter((v: AnalyzedNewsVocab) => v.kanji && v.meaning)
      : [];

    const grammarNotes: AnalyzedNewsGrammar[] = Array.isArray(parsed.grammarNotes)
      ? parsed.grammarNotes
          .filter((g: unknown): g is Record<string, unknown> => !!g && typeof g === "object")
          .map((g: Record<string, unknown>) => ({
            pattern: String(g.pattern || "").trim(),
            meaning: String(g.meaning || "").trim(),
            explanation: String(g.explanation || "").trim(),
          }))
          .filter((g: AnalyzedNewsGrammar) => g.pattern && g.meaning)
      : [];

    const result: AnalyzedNewsResult = {
      easyTitle,
      plainTitle: stripRubyMarkup(easyTitle),
      titleVi,
      paragraphs,
      vocabulary,
      grammarNotes,
    };

    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Không thể phân tích bài báo lúc này.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

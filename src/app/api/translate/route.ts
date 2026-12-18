import { NextRequest, NextResponse } from "next/server";
import { enforceNextApiRateLimit } from "@/lib/apiSecurity";
import { cleanJsonOutput, generateGeminiText, getGeminiApiKey } from "@/lib/geminiClient";

interface WordBreakdownItem {
  word: string;
  reading?: string;
  romaji?: string;
  pos?: string;
  meaning: string;
  level?: string;
}

function getSourceLangName(code: string): string {
  if (code === "ja") return "tiếng Nhật";
  if (code === "en") return "tiếng Anh";
  if (code === "de") return "tiếng Đức";
  if (code === "zh") return "tiếng Trung";
  if (code === "ko") return "tiếng Hàn";
  return "ngôn ngữ nguồn";
}

async function fetchWordBreakdown(
  trimmedText: string,
  sourceCode: string
): Promise<WordBreakdownItem[]> {
  try {
    const srcLangName = getSourceLangName(sourceCode);
    const breakdownPrompt = `Bạn là từ điển và chuyên gia phân tích ngữ pháp ${srcLangName}.
Hãy phân tích các từ vựng chính yếu xuất hiện trong văn bản sau:
"${trimmedText}"

Yêu cầu xuất ra JSON hợp lệ (mảng JSON, không có markdown):
[
  {
    "word": "từ gốc/chữ Hán",
    "reading": "cách đọc kana/pinyin/IPA",
    "romaji": "phiên âm la-tinh",
    "pos": "loại từ (Danh từ, Động từ, Tính từ...)",
    "meaning": "nghĩa tiếng Việt ngắn gọn",
    "level": "cấp độ JLPT/HSK/CEFR nếu có (vd N5, N4, A1, B1...)"
  }
]`;

    const rawJson = await generateGeminiText({
      input: breakdownPrompt,
      json: true,
      speed: "fast",
      label: "translate-breakdown",
    });
    const parsed = JSON.parse(cleanJsonOutput(rawJson, "array"));
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as WordBreakdownItem[];
    }
  } catch (err: unknown) {
    console.warn("Failed to generate word breakdown:", err instanceof Error ? err.message : err);
  }
  return [];
}

export async function POST(req: NextRequest) {
  const rateLimited = enforceNextApiRateLimit(req, {
    key: "ai-translate",
    limit: 30,
    windowMs: 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    const {
      q,
      source = "auto",
      target = "vi",
      format = "text",
      includeBreakdown = false,
      api_key,
    } = await req.json();

    if (!q || typeof q !== "string" || !q.trim()) {
      return NextResponse.json({ error: "Missing text to translate" }, { status: 400 });
    }

    const trimmedText = q.trim();
    const apiKey = getGeminiApiKey();
    let translatedText = "";
    let detectedSource = source === "auto" ? "" : source;
    let romanization = "";
    let provider = "google-gtx";

    // Start vocab breakdown in parallel with translation so users do not wait sequentially
    const breakdownPromise: Promise<WordBreakdownItem[]> =
      includeBreakdown && apiKey && trimmedText.length <= 600
        ? fetchWordBreakdown(trimmedText, detectedSource || source)
        : Promise.resolve([]);

    // 1. Primary Ultra-fast Provider: Google Translate (GTX)
    try {
      const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
        source
      )}&tl=${encodeURIComponent(target)}&dt=t&dt=bd&dt=rm&q=${encodeURIComponent(trimmedText)}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);

      const gtxRes = await fetch(gtxUrl, {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        },
      });
      clearTimeout(timeoutId);

      if (gtxRes.ok) {
        const data = await gtxRes.json();

        if (Array.isArray(data[0])) {
          const textChunks: string[] = [];
          for (const item of data[0]) {
            if (Array.isArray(item)) {
              if (item[0]) textChunks.push(item[0]);
              if (item[3] && typeof item[3] === "string" && !romanization) {
                romanization = item[3];
              }
            }
          }
          translatedText = textChunks.join("");
        }

        if (data[2] && typeof data[2] === "string") {
          detectedSource = data[2];
        }
      }
    } catch (gtxErr: any) {
      console.warn("Google GTX translation request failed:", gtxErr?.message);
    }

    // 2. Fallback: LibreTranslate API
    if (!translatedText) {
      const libreUrl = process.env.LIBRETRANSLATE_URL || "https://libretranslate.com/translate";
      const libreKey = api_key || process.env.LIBRETRANSLATE_API_KEY || "";

      try {
        const libreRes = await fetch(libreUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            q: trimmedText,
            source: source === "auto" ? "auto" : source,
            target,
            format: format || "text",
            api_key: libreKey,
          }),
          signal: AbortSignal.timeout(3500),
        });

        if (libreRes.ok) {
          const libreData = await libreRes.json();
          if (libreData.translatedText) {
            translatedText = libreData.translatedText;
            provider = "libretranslate";
            if (libreData.detectedLanguage?.language) {
              detectedSource = libreData.detectedLanguage.language;
            }
          }
        }
      } catch (libreErr: any) {
        console.warn("LibreTranslate fallback failed:", libreErr?.message);
      }
    }

    // 3. Fallback: Fast Google Gemini AI
    if (!translatedText && apiKey) {
      try {
        const prompt = `Bạn là chuyên gia dịch thuật cao cấp. Hãy dịch chính xác, tự nhiên đoạn văn bản sau từ ngôn ngữ ${
          source === "auto" ? "tự động nhận diện" : source
        } sang ngôn ngữ đích ${target}.
Chỉ trả về DUY NHẤT văn bản đã dịch, không kèm lời giải thích, không kèm markdown code block:

${trimmedText}`;

        const aiText = await generateGeminiText({
          input: prompt,
          speed: "fast",
          label: "translate-fallback",
        });
        if (aiText) {
          translatedText = aiText;
          provider = "gemini-ai";
        }
      } catch (mErr: any) {
        console.warn("Translate Gemini fallback error:", mErr?.message);
      }
    }

    if (!translatedText) {
      throw new Error("Không thể dịch văn bản. Vui lòng thử lại sau.");
    }

    const words = await breakdownPromise;

    return NextResponse.json({
      translatedText,
      detectedSource: detectedSource || (source === "auto" ? "auto" : source),
      romanization: romanization || undefined,
      provider,
      words: words.length > 0 ? words : undefined,
    });
  } catch (error: any) {
    console.error("Translation API error:", error);
    return NextResponse.json(
      { error: error?.message || "Đã xảy ra lỗi khi dịch văn bản." },
      { status: 500 }
    );
  }
}

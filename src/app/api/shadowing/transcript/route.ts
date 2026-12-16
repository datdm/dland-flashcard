import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { enforceNextApiRateLimit } from "@/lib/apiSecurity";

export async function POST(req: NextRequest) {
  const rateLimited = enforceNextApiRateLimit(req, {
    key: "ai-shadowing",
    limit: 15,
    windowMs: 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    const { youtubeUrl, title, languageCode = "ja", level = "N2" } = await req.json();

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Chưa cấu hình GEMINI_API_KEY" }, { status: 500 });
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const candidateModels = [
      "gemini-3.8-flash",
      "gemini-3-flash-preview",
      "gemini-3.7-flash",
      "gemini-flash-lite-latest",
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash",
    ];

    const systemPrompt = `Bạn là chuyên gia biên soạn giáo trình luyện Shadowing video tiếng Nhật / đa ngôn ngữ.
Nhiệm vụ của bạn là tạo các câu phụ đề chia theo từng câu ngắn (mỗi câu 3-6 giây) chuẩn cho phương pháp Shadowing (Luyện nói đuổi) từ video YouTube có chủ đề: "${title || youtubeUrl}".

Hãy tạo 5 đến 8 câu phụ đề mẫu chất lượng cao, có độ khó phù hợp cấp độ ${level}.
Mỗi câu phụ đề BẮT BUỘC có cấu trúc JSON:
- id: số thứ tự (1, 2, 3...)
- startTime: thời gian bắt đầu (giây, ví dụ 0.5)
- endTime: thời gian kết thúc (giây, ví dụ 4.8)
- japanese: câu tiếng Nhật hoàn chỉnh
- vietnamese: bản dịch tiếng Việt mượt mà
- romaji: phiên âm romaji
- furiganaTokens: mảng các từ phân tích Furigana (surface: chữ gốc, reading: cách đọc hiragana cho Kanji nếu có, isKanji: true/false, meaning: ý nghĩa ngắn)
- highlightPhrases: mảng các cụm từ quan trọng / điểm ngữ pháp (phrase, type: "grammar"|"vocabulary"|"key", meaning)

Định dạng JSON trả về:
{
  "title": "${title || "Luyện Shadowing Video"}",
  "level": "${level}",
  "subtitles": [
    ...
  ]
}
Chỉ trả về JSON thuần túy, không kèm markdown backticks.`;

    let rawText = "";
    let lastError: any = null;
    for (const modelName of candidateModels) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName });
        const result = await model.generateContent(systemPrompt);
        const responseText = result.response.text();
        if (responseText) {
          rawText = responseText;
          break;
        }
      } catch (mErr: any) {
        lastError = mErr;
        console.warn(`Shadowing transcript route model ${modelName} error:`, mErr);
        const errMsg = (mErr?.message || "").toLowerCase();
        if (mErr?.status === 503 || mErr?.status === 429 || errMsg.includes("503") || errMsg.includes("high demand") || errMsg.includes("quota")) {
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
      }
    }

    if (!rawText) {
      const isOverloaded = lastError?.status === 503 || (lastError?.message || "").includes("503") || (lastError?.message || "").includes("high demand");
      throw new Error(
        isOverloaded
          ? "Hệ thống AI của Google đang bị quá tải tạm thời (503 High Demand). Vui lòng thử lại sau giây lát!"
          : (lastError?.message || "Không thể tạo phụ đề Shadowing")
      );
    }

    rawText = rawText.replace(/\`\`\`json/g, "").replace(/\`\`\`/g, "").trim();

    const data = JSON.parse(rawText);
    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("Shadowing transcript generation error:", error);
    return NextResponse.json({ error: error?.message || "Lỗi tạo phụ đề Shadowing" }, { status: 500 });
  }
}

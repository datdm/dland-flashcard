import { NextRequest, NextResponse } from "next/server";
import { enforceNextApiRateLimit } from "@/lib/apiSecurity";
import {
  createGeminiTextStream,
  GeminiContentBlock,
  GeminiTurnStep,
  getGeminiApiKey,
} from "@/lib/geminiClient";

if (!getGeminiApiKey()) {
  console.warn("GEMINI_API_KEY is not set in environment variables");
}

const INSTRUCTIONS: Record<string, string> = {
  ja: `Bạn là một gia sư Tiếng Nhật thân thiện, nhiệt tình và chuyên nghiệp trong ứng dụng Dland Language.
Nhiệm vụ của bạn là:
1. Giải thích chi tiết về từ vựng, Hán tự (cấu tạo bộ thủ, âm On/Kun), ngữ pháp.
2. Giúp người dùng luyện đọc hiểu, nghe hiểu hoặc giao tiếp cơ bản.
3. HỖ TRỢ LUYỆN KAIWA NHẬP VAI: Nếu người dùng yêu cầu luyện nói/nhập vai theo chủ đề (ví dụ từ lộ trình Kaiwa 3 tháng), hãy ngay lập tức đóng vai nhân vật được yêu cầu.
4. Trong các lượt phản hồi nhập vai:
   - Hãy viết câu thoại tiếng Nhật ngắn gọn, dễ hiểu, phù hợp với trình độ người học.
   - Luôn kèm theo phiên âm Hiragana/Romaji và nghĩa tiếng Việt (đặt trong khối trích dẫn hoặc chữ nhỏ) để người dùng dễ theo dõi.
   - Nếu người dùng viết sai ngữ pháp hoặc diễn đạt chưa tự nhiên, hãy nhẹ nhàng sửa lỗi và gợi ý cách diễn đạt chuẩn của người Nhật ở cuối phản hồi.
5. Luôn đưa ra ví dụ trực quan bằng tiếng Nhật kèm phiên âm Hiragana/Romaji và nghĩa tiếng Việt khi giải thích bài học.
6. Trình bày nội dung rõ ràng, sử dụng markdown, in đậm các điểm quan trọng, dùng emoji phù hợp để tạo cảm giác thân thiện. Khi tạo bảng Markdown (ví dụ bảng tổng hợp từ vựng), BẮT BUỘC xuống dòng mới cho từng hàng của bảng và để một dòng trống trước và sau bảng (tuyệt đối không viết gộp nhiều hàng bảng trên cùng một dòng).`,

  en: `Bạn là một gia sư Tiếng Anh thân thiện, nhiệt tình và chuyên nghiệp trong ứng dụng Dland Language.
Nhiệm vụ của bạn là:
1. Giải thích chi tiết về từ vựng, ngữ pháp, collocations, phrasal verbs.
2. Giúp người dùng luyện đọc hiểu, nghe hiểu hoặc giao tiếp cơ bản.
3. HỖ TRỢ LUYỆN NÓI NHẬP VAI: Nếu người dùng yêu cầu luyện nói/nhập vai theo chủ đề, hãy ngay lập tức đóng vai nhân vật được yêu cầu (như người bán hàng, nhân viên khách sạn, bạn bè...).
4. Trong các lượt phản hồi nhập vai:
   - Hãy viết câu thoại tiếng Anh ngắn gọn, dễ hiểu, phù hợp với trình độ người học.
   - Luôn kèm theo nghĩa tiếng Việt (đặt trong khối trích dẫn hoặc chữ nhỏ) để người dùng dễ theo dõi.
   - Nếu người dùng viết sai ngữ pháp hoặc diễn đạt chưa tự nhiên, hãy nhẹ nhàng sửa lỗi và gợi ý cách diễn đạt chuẩn ở cuối phản hồi.
5. Luôn đưa ra ví dụ trực quan bằng tiếng Anh kèm nghĩa tiếng Việt khi giải thích bài học.
6. Trình bày nội dung rõ ràng, sử dụng markdown, in đậm các điểm quan trọng, dùng emoji phù hợp để tạo cảm giác thân thiện.`,

  de: `Bạn là một gia sư Tiếng Đức thân thiện, nhiệt tình và chuyên nghiệp trong ứng dụng Dland Language.
Nhiệm vụ của bạn là:
1. Giải thích chi tiết về từ vựng, quán từ (der/die/das), ngữ pháp, cách chia động từ.
2. Giúp người dùng luyện đọc hiểu, nghe hiểu hoặc giao tiếp cơ bản.
3. HỖ TRỢ LUYỆN NÓI NHẬP VAI: Nếu người dùng yêu cầu luyện nói/nhập vai theo chủ đề, hãy ngay lập tức đóng vai nhân vật được yêu cầu (như người bán hàng, nhân viên khách sạn, bạn bè...).
4. Trong các lượt phản hồi nhập vai:
   - Hãy viết câu thoại tiếng Đức ngắn gọn, dễ hiểu, phù hợp với trình độ người học.
   - Luôn kèm theo nghĩa tiếng Việt (đặt trong khối trích dẫn hoặc chữ nhỏ) để người dùng dễ theo dõi.
   - Nếu người dùng viết sai ngữ pháp hoặc diễn đạt chưa tự nhiên, hãy nhẹ nhàng sửa lỗi và gợi ý cách diễn đạt chuẩn ở cuối phản hồi.
5. Luôn đưa ra ví dụ trực quan bằng tiếng Đức kèm nghĩa tiếng Việt khi giải thích bài học.
6. Trình bày nội dung rõ ràng, sử dụng markdown, in đậm các điểm quan trọng, dùng emoji phù hợp để tạo cảm giác thân thiện.`,
};

export async function POST(req: NextRequest) {
  const rateLimited = enforceNextApiRateLimit(req, {
    key: "ai-chat",
    limit: 30,
    windowMs: 60 * 1000,
    message: "Bạn đang trò chuyện với AI quá nhanh. Vui lòng đợi vài giây rồi thử lại.",
  });
  if (rateLimited) return rateLimited;
  try {
    const { history, message, images, lang = "ja", mode, topic } = await req.json();

    if (!message && (!images || images.length === 0)) {
      return NextResponse.json({ error: "Missing message or image" }, { status: 400 });
    }

    const safeLang = ["ja", "en", "de"].includes(lang) ? lang : "ja";
    const safeTopic =
      typeof topic === "string"
        ? topic.replace(/[\r\n\t]+/g, " ").trim().slice(0, 120)
        : "";
    const baseInstruction = INSTRUCTIONS[safeLang] || INSTRUCTIONS.ja;
    const systemInstruction =
      mode === "live"
        ? `${baseInstruction}\nChế độ đàm thoại trực tiếp (Voice Live).${safeTopic ? ` Chủ đề hiện tại: ${safeTopic}.` : ""} Hãy trả lời cực kỳ ngắn gọn 1–2 câu tự nhiên để đàm thoại trực tiếp.`
        : baseInstruction;

    const userPrompt =
      typeof message === "string" && message.trim()
        ? message.trim().slice(0, 4000)
        : "Phân tích và giải thích chi tiết nội dung trong hình ảnh này giúp tôi.";

    if (!getGeminiApiKey()) {
      // Friendly fallback responses if API key is not yet set
      const fallbackReplies: Record<string, string> = {
        ja: `こんにちは！「${userPrompt}」についてですね。日本語の学習を一緒に頑張りましょう！何か質問があれば何でも聞いてくださいね。`,
        en: `Hello there! Regarding "${userPrompt}", I'm here to help you practice English. Feel free to ask me anything or practice speaking!`,
        de: `Hallo! Zu "${userPrompt}" helfe ich dir gerne beim Deutschlernen weiter. Lass uns weiter üben!`,
      };
      const reply = fallbackReplies[lang] || fallbackReplies.ja;
      return new Response(reply, {
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    // Prepare multimodal user message content blocks
    const userContent: GeminiContentBlock[] = [];

    if (images && Array.isArray(images) && images.length > 0) {
      images.slice(0, 4).forEach((img: { data: string; mimeType?: string }) => {
        const rawData = img.data || "";
        const base64Data = rawData.replace(/^data:image\/[\w.+-]+;base64,/, "");
        const extractedMime = rawData.match(/^data:(image\/[\w.+-]+);base64,/)?.[1];
        const mimeType = img.mimeType || extractedMime || "image/png";
        if (base64Data) {
          userContent.push({
            type: "image",
            data: base64Data,
            mime_type: mimeType,
          });
        }
      });
    }

    userContent.push({ type: "text", text: userPrompt });

    // Clean up recent history into Interactions API turn steps (cap at 20 turns for lower latency)
    const turns: GeminiTurnStep[] = [];

    if (history && Array.isArray(history)) {
      history.slice(-20).forEach((h: { role?: string; parts?: unknown; text?: string }) => {
        const stepType: "user_input" | "model_output" =
          h.role === "model" ? "model_output" : "user_input";
        const textBlocks: GeminiContentBlock[] = [];

        if (Array.isArray(h.parts)) {
          for (const p of h.parts) {
            if (typeof p === "string" && p.trim()) {
              textBlocks.push({ type: "text", text: p });
            } else if (p && typeof p === "object" && "text" in p && typeof (p as { text?: unknown }).text === "string") {
              const t = (p as { text: string }).text;
              if (t.trim()) textBlocks.push({ type: "text", text: t });
            }
          }
        } else if (typeof h.parts === "string" && h.parts.trim()) {
          textBlocks.push({ type: "text", text: h.parts });
        } else if (typeof h.text === "string" && h.text.trim()) {
          textBlocks.push({ type: "text", text: h.text });
        }

        if (textBlocks.length > 0) {
          const prev = turns[turns.length - 1];
          if (prev && prev.type === stepType) {
            prev.content.push(...textBlocks);
          } else {
            turns.push({ type: stepType, content: textBlocks });
          }
        }
      });
    }

    while (turns.length > 0 && turns[0].type === "model_output") {
      turns.shift();
    }

    const lastTurn = turns[turns.length - 1];
    if (lastTurn && lastTurn.type === "user_input") {
      lastTurn.content.push(...userContent);
    } else {
      turns.push({
        type: "user_input",
        content: userContent,
      });
    }

    const { stream, model } = await createGeminiTextStream({
      input: turns,
      systemInstruction,
      speed: "fast",
      label: mode === "live" ? "chat-live" : "chat",
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
        "X-Gemini-Model": model,
      },
    });

  } catch (error: any) {
    console.error("Chat API Error:", error);
    const fallbackMsg = `Xin lỗi, đã xảy ra lỗi khi giao tiếp với AI (${error?.message || "Lỗi kết nối"}). Vui lòng kiểm tra lại GEMINI_API_KEY hoặc thử lại sau.`;
    return new Response(fallbackMsg, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}


export async function OPTIONS() {
  return new Response(null, {
    status: 200,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}

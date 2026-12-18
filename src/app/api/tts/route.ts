import { NextRequest, NextResponse } from "next/server";
import { enforceNextApiRateLimit } from "@/lib/apiSecurity";

const ALLOWED_TTS_LANGS = new Set(["ja", "en", "de", "ko", "zh", "zh-CN", "zh-TW", "vi", "fr", "es"]);
const MAX_TTS_TEXT_LENGTH = 800;

function sanitizeTtsLang(raw: string): string {
  const clean = (raw || "ja").trim();
  return ALLOWED_TTS_LANGS.has(clean) ? clean : "ja";
}

export async function POST(req: NextRequest) {
  const rateLimited = enforceNextApiRateLimit(req, {
    key: "tts",
    limit: 60,
    windowMs: 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    const { text, lang = "ja" } = await req.json();
    if (!text || typeof text !== "string") {
      return NextResponse.json({ error: "Missing text" }, { status: 400 });
    }
    if (text.length > MAX_TTS_TEXT_LENGTH) {
      return NextResponse.json(
        { error: `Văn bản phát âm quá dài (tối đa ${MAX_TTS_TEXT_LENGTH} ký tự)` },
        { status: 400 }
      );
    }

    const audioBuffer = await generateTtsBuffer(text, sanitizeTtsLang(lang));
    return new NextResponse(new Uint8Array(audioBuffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": audioBuffer.byteLength.toString(),
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (error: any) {
    console.error("TTS generation error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to generate TTS" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const rateLimited = enforceNextApiRateLimit(req, {
    key: "tts",
    limit: 60,
    windowMs: 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    const text = req.nextUrl.searchParams.get("text");
    const lang = req.nextUrl.searchParams.get("lang") || "ja";

    if (!text) {
      return NextResponse.json({ error: "Missing text parameter" }, { status: 400 });
    }
    if (text.length > MAX_TTS_TEXT_LENGTH) {
      return NextResponse.json(
        { error: `Văn bản phát âm quá dài (tối đa ${MAX_TTS_TEXT_LENGTH} ký tự)` },
        { status: 400 }
      );
    }

    const audioBuffer = await generateTtsBuffer(text, sanitizeTtsLang(lang));
    return new NextResponse(new Uint8Array(audioBuffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": audioBuffer.byteLength.toString(),
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (error: any) {
    console.error("TTS GET error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to generate TTS" },
      { status: 500 }
    );
  }
}

async function generateTtsBuffer(rawText: string, lang: string): Promise<Buffer> {
  const clean = rawText.replace(/<[^>]+>/g, "").trim();
  const sentences = clean.split(/([。\n！？\.\!\?]+)/).filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    if ((current + s).length > 150 && current.length > 0) {
      chunks.push(current.trim());
      current = s;
    } else {
      current += s;
    }
  }
  if (current.trim()) chunks.push(current.trim());

  const buffers = await Promise.all(
    chunks
      .filter(Boolean)
      .map(async (chunk) => {
        const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${lang}&client=tw-ob&q=${encodeURIComponent(chunk)}`;
        const res = await fetch(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
          },
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) {
          throw new Error(`Google TTS request failed with status ${res.status}`);
        }
        const ab = await res.arrayBuffer();
        return Buffer.from(ab);
      })
  );

  return Buffer.concat(buffers);
}

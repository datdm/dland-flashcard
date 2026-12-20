import { NextRequest, NextResponse } from "next/server";
import { enforceNextApiRateLimit } from "@/lib/apiSecurity";
import { katakanaToHiragana } from "@/lib/japaneseRomaji";

const MAX_IME_TEXT_LENGTH = 40;

function extractCandidates(data: unknown): string[] {
  if (!Array.isArray(data) || data.length === 0) return [];

  const segments: Array<{ source: string; options: string[] }> = [];
  for (const item of data) {
    if (!Array.isArray(item) || typeof item[0] !== "string" || !Array.isArray(item[1])) {
      continue;
    }
    const opts = item[1].filter((c): c is string => typeof c === "string" && c.trim().length > 0);
    if (opts.length > 0) {
      segments.push({ source: item[0], options: opts });
    }
  }

  if (segments.length === 0) return [];

  const result: string[] = [];
  const seen = new Set<string>();
  const addCandidate = (value: string) => {
    const clean = value.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    result.push(clean);
  };

  if (segments.length === 1) {
    for (const opt of segments[0].options) {
      addCandidate(opt);
      if (result.length >= 10) break;
    }
    return result;
  }

  // Multi-segment reading: build combined top candidates cleanly
  const topJoined = segments.map((s) => s.options[0] || s.source).join("");
  addCandidate(topJoined);

  // Vary each segment across its top alternatives to give natural compound options
  for (let segIdx = 0; segIdx < segments.length && result.length < 10; segIdx++) {
    const seg = segments[segIdx];
    for (let optIdx = 1; optIdx < Math.min(seg.options.length, 4) && result.length < 10; optIdx++) {
      const combined = segments
        .map((s, idx) => (idx === segIdx ? seg.options[optIdx] : s.options[0] || s.source))
        .join("");
      addCandidate(combined);
    }
  }

  return result;
}

export async function GET(req: NextRequest) {
  const rateLimited = enforceNextApiRateLimit(req, {
    key: "japanese-ime",
    limit: 180,
    windowMs: 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  const rawText = (req.nextUrl.searchParams.get("text") || "").trim().slice(0, MAX_IME_TEXT_LENGTH);
  if (!rawText) {
    return NextResponse.json({ candidates: [] });
  }

  const hira = katakanaToHiragana(rawText).replace(/[^\u3041-\u3096ー]/g, "");
  if (!hira) {
    return NextResponse.json({ candidates: [] });
  }

  try {
    const url = `https://www.google.com/transliterate?langpair=ja-Hira|ja&text=${encodeURIComponent(hira)}`;
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(3500),
    });

    if (!res.ok) {
      return NextResponse.json({ candidates: [] });
    }

    const data = await res.json();
    const candidates = extractCandidates(data);
    return NextResponse.json({ candidates });
  } catch {
    return NextResponse.json({ candidates: [] });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { enforceNextApiRateLimit } from "@/lib/apiSecurity";
import { benchmarkUserGeminiModels } from "@/lib/geminiClient";

export async function GET(req: NextRequest) {
  const rateLimited = enforceNextApiRateLimit(req, {
    key: "ai-model-check",
    limit: 6,
    windowMs: 60 * 1000,
    message: "Vui lòng đợi vài giây trước khi kiểm tra lại tốc độ model AI.",
  });
  if (rateLimited) return rateLimited;

  try {
    const report = await benchmarkUserGeminiModels();
    return NextResponse.json(report, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Không thể kiểm tra danh sách model AI." },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { getBattleTopicsCatalog } from "@/lib/battleVocabLoader";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const topics = getBattleTopicsCatalog();
    return NextResponse.json({ topics });
  } catch (err) {
    console.error("Failed to load battle topics:", err);
    return NextResponse.json(
      { error: "Không thể tải danh sách chủ đề từ vựng." },
      { status: 500 }
    );
  }
}

import { NextResponse } from "next/server";
import { getBattleHistory } from "@/lib/battleServerStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const history = getBattleHistory();
    return NextResponse.json({ history });
  } catch (err) {
    console.error("Failed to fetch battle history:", err);
    return NextResponse.json(
      { error: "Không thể tải lịch sử đấu." },
      { status: 500 }
    );
  }
}

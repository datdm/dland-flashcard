import { NextRequest, NextResponse } from "next/server";
import { cleanJsonOutput, generateGeminiText } from "@/lib/geminiClient";
import {
  endsWithN,
  extractPureKana,
  findLocalCandidates,
  findWordInLocalBank,
  getNextKanaInfo,
  matchesRequiredKana,
  normalizeReadingToHiragana,
  ShiritoriHintItem,
  ShiritoriLevel,
  ShiritoriWordEntry,
} from "@/lib/shiritori";

const ALLOWED_LEVELS = new Set<ShiritoriLevel>(["N5", "N4", "N3", "N2"]);
const ALLOWED_WORD_LEVELS = new Set(["N5", "N4", "N3", "N2", "N1", "Phổ thông"]);

function sanitizeLevel(raw: unknown): ShiritoriLevel {
  if (typeof raw === "string" && ALLOWED_LEVELS.has(raw as ShiritoriLevel)) {
    return raw as ShiritoriLevel;
  }
  return "N5";
}

function sanitizeWordLevel(raw: unknown, fallback: ShiritoriLevel): ShiritoriLevel | "N1" | "Phổ thông" {
  if (typeof raw === "string" && ALLOWED_WORD_LEVELS.has(raw)) {
    return raw as ShiritoriLevel | "N1" | "Phổ thông";
  }
  return fallback;
}

function normalizeUsedList(raw: unknown): Set<string> {
  const set = new Set<string>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string") {
        const clean = extractPureKana(item);
        if (clean) set.add(clean);
      }
    }
  }
  return set;
}

function parseJsonSafe<T>(raw: string): T | null {
  try {
    return JSON.parse(cleanJsonOutput(raw, "object")) as T;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body?.action === "hint" ? "hint" : "turn";
    const level = sanitizeLevel(body?.level);
    const prevHiragana = typeof body?.prevHiragana === "string" ? body.prevHiragana : "";
    const usedReadings = normalizeUsedList(body?.usedReadings);

    if (!prevHiragana.trim()) {
      return NextResponse.json(
        { success: false, error: "Thiếu từ trước đó để nối chữ." },
        { status: 400 }
      );
    }

    const requiredForPlayer = getNextKanaInfo(prevHiragana);
    if (requiredForPlayer.endedWithN) {
      return NextResponse.json(
        { success: false, error: "Từ trước đã kết thúc bằng 「ん」." },
        { status: 400 }
      );
    }

    // -------------------------------------------------------------------------
    // ACTION: HINT — Return 3 valid, unused Shiritori words for the player
    // -------------------------------------------------------------------------
    if (action === "hint") {
      const localMatches = findLocalCandidates(requiredForPlayer, usedReadings, level);
      const recentUsedList = Array.from(usedReadings).slice(-60);

      try {
        const hintPrompt = `Bạn là trợ lý học tiếng Nhật cho game nối chữ Shiritori (しりとり).
Hãy gợi ý đúng 3 từ tiếng Nhật quen thuộc, hữu ích ở trình độ ${level} (hoặc dễ hơn) hợp lệ cho lượt nối chữ:
- BẮT BUỘC bắt đầu bằng âm Hiragana: ${requiredForPlayer.alternatives.join(" hoặc ")}.
- KHÔNG ĐƯỢC kết thúc bằng 「ん」.
- Có ít nhất 2 âm tiết Kana.
- KHÔNG ĐƯỢC trùng với các từ đã dùng sau: [${recentUsedList.join(", ")}].

Trả về duy nhất JSON hợp lệ theo cấu trúc:
{
  "hints": [
    { "kanji": "桜", "hiragana": "さくら", "meaning": "hoa anh đào", "level": "${level}" }
  ]
}`;

        const raw = await generateGeminiText({
          input: hintPrompt,
          json: true,
          speed: "fast",
          maxOutputTokens: 320,
          label: "shiritori-hint",
        });

        const parsed = parseJsonSafe<{ hints?: Array<Partial<ShiritoriWordEntry>> }>(raw);
        const aiHints: ShiritoriHintItem[] = [];
        const seen = new Set<string>(usedReadings);

        if (Array.isArray(parsed?.hints)) {
          for (const item of parsed.hints) {
            const hira = extractPureKana(item.hiragana || "");
            if (!hira || hira.length < 2 || endsWithN(hira) || seen.has(hira)) continue;
            if (!matchesRequiredKana(hira, requiredForPlayer)) continue;
            seen.add(hira);
            const chars = Array.from(hira);
            aiHints.push({
              kanji: (item.kanji || hira).trim(),
              hiragana: hira,
              meaning: (item.meaning || "từ vựng tiếng Nhật").trim(),
              level: sanitizeWordLevel(item.level, level),
              firstKana: chars[0] || requiredForPlayer.primary,
              kanaLength: chars.length,
            });
            if (aiHints.length >= 3) break;
          }
        }

        // Top up with local curated words if fewer than 3 valid AI hints
        for (const loc of localMatches) {
          if (aiHints.length >= 3) break;
          const hira = extractPureKana(loc.hiragana);
          if (seen.has(hira)) continue;
          seen.add(hira);
          const chars = Array.from(hira);
          aiHints.push({
            kanji: loc.kanji,
            hiragana: hira,
            meaning: loc.meaning,
            level: loc.level,
            firstKana: chars[0] || requiredForPlayer.primary,
            kanaLength: chars.length,
          });
        }

        if (aiHints.length > 0) {
          return NextResponse.json({ success: true, hints: aiHints });
        }
      } catch (err) {
        if (localMatches.length > 0) {
          const fallbackHints: ShiritoriHintItem[] = localMatches.slice(0, 3).map((loc) => {
            const hira = extractPureKana(loc.hiragana);
            const chars = Array.from(hira);
            return {
              kanji: loc.kanji,
              hiragana: hira,
              meaning: loc.meaning,
              level: loc.level,
              firstKana: chars[0] || requiredForPlayer.primary,
              kanaLength: chars.length,
            };
          });
          return NextResponse.json({ success: true, hints: fallbackHints });
        }
        const message = err instanceof Error ? err.message : "Không thể tải gợi ý lúc này.";
        return NextResponse.json({ success: false, error: message }, { status: 500 });
      }

      return NextResponse.json(
        { success: false, error: `Chưa tìm thấy gợi ý phù hợp cho âm 「${requiredForPlayer.primary}」.` },
        { status: 404 }
      );
    }

    // -------------------------------------------------------------------------
    // ACTION: TURN — Validate ANY real Japanese word from player & generate
    // level-scoped counter-word from AI
    // -------------------------------------------------------------------------
    const rawUserInput = typeof body?.word === "string" ? body.word.trim() : "";
    if (!rawUserInput) {
      return NextResponse.json(
        { success: false, error: "Vui lòng nhập một từ tiếng Nhật." },
        { status: 400 }
      );
    }

    const turnCount = typeof body?.turnCount === "number" ? body.turnCount : 1;
    const recentUsedList = Array.from(usedReadings).slice(-80);
    const localHit = findWordInLocalBank(rawUserInput);

    // Quick local duplicate/link pre-check when user typed pure kana
    const directKana = extractPureKana(rawUserInput);
    if (directKana && !/[\u4e00-\u9faf\u3400-\u4dbfa-zA-Z]/.test(rawUserInput)) {
      if (usedReadings.has(directKana)) {
        return NextResponse.json({
          success: true,
          valid: false,
          reason: `Từ 「${rawUserInput}」 đã được sử dụng trong ván này rồi. Hãy chọn từ khác nhé!`,
        });
      }
      if (!matchesRequiredKana(directKana, requiredForPlayer)) {
        return NextResponse.json({
          success: true,
          valid: false,
          reason: `Từ phải bắt đầu bằng âm 「${requiredForPlayer.displayLabel}」 (bạn vừa nhập bắt đầu bằng 「${Array.from(directKana)[0] || "?"}」).`,
        });
      }
    }

    const turnPrompt = `Bạn là trọng tài kiêm đối thủ AI trong trò chơi Nối chữ tiếng Nhật Shiritori (しりとり).

THÔNG TIN LƯỢT HIỆN TẠI:
- Từ ngay trước đó: ${prevHiragana}
- Âm bắt đầu BẮT BUỘC cho người chơi: ${requiredForPlayer.alternatives.join(" hoặc ")}
- Người chơi vừa nhập: "${rawUserInput}"
- Trình độ khuôn khổ của AI: ${level}
- Các từ ĐÃ DÙNG (cấm lặp lại): [${recentUsedList.join(", ")}]

NHIỆM VỤ CỦA BẠN (trả về JSON gọn, chính xác):
1. Kiểm tra từ của NGƯỜI CHƠI "${rawUserInput}" (THOÁNG VÀ RỘNG RÃI — người chơi được dùng MỌI từ tiếng Nhật có thật mà họ nhớ!):
   - KHÔNG giới hạn trình độ JLPT của người chơi: chấp nhận mọi từ vựng tiếng Nhật có thật từ N5 đến N1, từ đời sống, từ mượn Katakana, đồ ăn, địa danh, động vật, văn hóa Nhật, danh từ, tính từ hoặc động từ thể từ điển miễn là từ tiếng Nhật CÓ THẬT trong từ điển / đời sống Nhật Bản.
   - Chấp nhận gõ bằng Kanji, Hiragana, Katakana hoặc Romaji.
   - CHỈ từ chối ("valid": false) khi: chuỗi ký tự vô nghĩa/gõ bừa không phải từ tiếng Nhật, không bắt đầu bằng 「${requiredForPlayer.alternatives.join(" hoặc ")}」, ngắn hơn 2 ký tự Kana, hoặc trùng danh sách đã dùng.
   - Chuyển cách đọc về thuần Hiragana (ví dụ: りんご, かめら, たいよう, コーヒー -> こーひー).
   - Nếu hợp lệ (kể cả khi kết thúc bằng 「ん」) -> đặt "valid": true, điền đầy đủ playerWord (kanji, hiragana, meaning tiếng Việt ngắn gọn, level là 1 trong: "N5"|"N4"|"N3"|"N2"|"N1"|"Phổ thông", exampleJa 1 câu ví dụ tiếng Nhật ngắn tự nhiên, exampleVi dịch nghĩa tiếng Việt).
2. Nếu từ người chơi hợp lệ VÀ KHÔNG kết thúc bằng 「ん」:
   - Tính âm cuối theo luật Shiritori (bỏ dấu 「ー」 ở cuối, đổi ゃ/ゅ/ょ nhỏ thành や/ゆ/よ).
   - Chọn 1 danh từ tiếng Nhật ĐỐI ĐÁP cho AI TRONG KHUÔN KHỔ trình độ ${level} (ưu tiên từ vựng chuẩn JLPT ${level} hoặc dễ hơn, phổ biến, hữu ích cho người học):
     * BẮT BUỘC bắt đầu bằng đúng âm cuối từ của người chơi.
     * KHÔNG ĐƯỢC trùng với từ người chơi vừa nhập hay danh sách đã dùng.
     * KHÔNG ĐƯỢC kết thúc bằng 「ん」.
     * Có ít nhất 2 âm tiết Kana.
     * Với các âm hiếm trong từ thuần Nhật (như 「る」「ぬ」「ぷ」「ぺ」「ぽ」「ざ」「ず」...), hãy thoải mái dùng từ mượn Katakana phổ biến (ví dụ: ルール → るーる, ルビー → るびー, ルーム → るーむ, ルート → るーと) miễn là ghi đúng trường hiragana và KHÔNG kết thúc bằng 「ん」.
     * Điền đầy đủ aiWord (kanji, hiragana, meaning tiếng Việt, level trong phạm vi ${level} hoặc "Phổ thông", exampleJa, exampleVi).

CHỈ TRẢ VỀ JSON HỢP LỆ THEO ĐÚNG CẤU TRÚC SAU:
{
  "valid": true,
  "reason": "",
  "playerWord": {
    "kanji": "りんご",
    "hiragana": "りんご",
    "meaning": "quả táo",
    "level": "N5",
    "exampleJa": "赤いりんごを食べます。",
    "exampleVi": "Tôi ăn quả táo đỏ."
  },
  "aiWord": {
    "kanji": "ご飯",
    "hiragana": "ごはん",
    "meaning": "cơm",
    "level": "${level}",
    "exampleJa": "朝ご飯を食べました。",
    "exampleVi": "Tôi đã ăn sáng rồi."
  }
}`;

    const rawAiResponse = await generateGeminiText({
      input: turnPrompt,
      json: true,
      speed: "fast",
      maxOutputTokens: 900,
      label: "shiritori-turn",
    });

    interface GeminiTurnPayload {
      valid?: boolean;
      reason?: string;
      playerWord?: Partial<ShiritoriWordEntry>;
      aiWord?: Partial<ShiritoriWordEntry>;
    }

    const parsed = parseJsonSafe<GeminiTurnPayload>(rawAiResponse);
    if (!parsed || typeof parsed.valid !== "boolean") {
      return NextResponse.json(
        { success: false, error: "AI phản hồi không đúng định dạng. Vui lòng thử gửi lại!" },
        { status: 502 }
      );
    }

    if (!parsed.valid) {
      if (localHit) {
        const locHira = extractPureKana(localHit.hiragana);
        if (!usedReadings.has(locHira) && matchesRequiredKana(locHira, requiredForPlayer)) {
          parsed.valid = true;
          parsed.playerWord = localHit;
        }
      }
      if (!parsed.valid) {
        return NextResponse.json({
          success: true,
          valid: false,
          reason:
            parsed.reason?.trim() ||
            `「${rawUserInput}」 chưa phải là từ tiếng Nhật hợp lệ cho lượt này.`,
        });
      }
    }

    // Strict server-side verification of player's resolved word
    const resolvedPlayerHira = normalizeReadingToHiragana(
      parsed.playerWord?.hiragana || localHit?.hiragana || rawUserInput
    );
    const purePlayerHira = extractPureKana(resolvedPlayerHira);

    if (!purePlayerHira || purePlayerHira.length < 2) {
      return NextResponse.json({
        success: true,
        valid: false,
        reason: "Từ tiếng Nhật trong Shiritori cần có ít nhất 2 ký tự Kana.",
      });
    }

    if (usedReadings.has(purePlayerHira)) {
      return NextResponse.json({
        success: true,
        valid: false,
        reason: `Từ 「${parsed.playerWord?.kanji || purePlayerHira}」 (${purePlayerHira}) đã được dùng trước đó rồi!`,
      });
    }

    if (!matchesRequiredKana(purePlayerHira, requiredForPlayer)) {
      return NextResponse.json({
        success: true,
        valid: false,
        reason: `Từ 「${parsed.playerWord?.kanji || rawUserInput}」 đọc là 「${purePlayerHira}」, không bắt đầu bằng 「${requiredForPlayer.displayLabel}」.`,
      });
    }

    const playerWord: ShiritoriWordEntry = {
      kanji: (parsed.playerWord?.kanji || localHit?.kanji || rawUserInput).trim(),
      hiragana: purePlayerHira,
      meaning: (parsed.playerWord?.meaning || localHit?.meaning || "từ vựng tiếng Nhật").trim(),
      level: sanitizeWordLevel(parsed.playerWord?.level || localHit?.level, level),
      exampleJa: (parsed.playerWord?.exampleJa || localHit?.exampleJa || "").trim() || undefined,
      exampleVi: (parsed.playerWord?.exampleVi || localHit?.exampleVi || "").trim() || undefined,
    };

    const nextForAi = getNextKanaInfo(playerWord.hiragana);

    // Check if player ended in ん -> Player loses!
    if (nextForAi.endedWithN) {
      return NextResponse.json({
        success: true,
        valid: true,
        playerWord,
        playerLostByN: true,
        aiWord: null,
        aiConceded: false,
      });
    }

    // Track used readings including player's new word
    const updatedUsed = new Set(usedReadings);
    updatedUsed.add(purePlayerHira);

    // Strictly verify AI's proposed counter-word against Shiritori rules!
    let verifiedAiWord: ShiritoriWordEntry | null = null;
    if (parsed.aiWord?.hiragana) {
      const aiPureHira = extractPureKana(normalizeReadingToHiragana(parsed.aiWord.hiragana));
      if (
        aiPureHira.length >= 2 &&
        !endsWithN(aiPureHira) &&
        !updatedUsed.has(aiPureHira) &&
        matchesRequiredKana(aiPureHira, nextForAi)
      ) {
        verifiedAiWord = {
          kanji: (parsed.aiWord.kanji || aiPureHira).trim(),
          hiragana: aiPureHira,
          meaning: (parsed.aiWord.meaning || "danh từ tiếng Nhật").trim(),
          level: sanitizeLevel(parsed.aiWord.level || level),
          exampleJa: parsed.aiWord.exampleJa?.trim() || undefined,
          exampleVi: parsed.aiWord.exampleVi?.trim() || undefined,
        };
      }
    }

    // If AI's word violated a rule (wrong starting kana, repeated, or ended with ん),
    // pick a guaranteed rule-safe word from our curated dictionary so gameplay never breaks!
    if (!verifiedAiWord) {
      const localCounterPool = findLocalCandidates(nextForAi, updatedUsed, level);
      if (localCounterPool.length > 0) {
        const picked = localCounterPool[Math.floor(Math.random() * localCounterPool.length)];
        verifiedAiWord = { ...picked };
      } else {
        // Rare case: ask Gemini once for 3 valid candidates (including Katakana loanwords) starting with nextForAi
        try {
          const retryRaw = await generateGeminiText({
            input: `Chọn 3 danh từ tiếng Nhật phổ biến (được phép dùng cả từ mượn Katakana quen thuộc như ルール/ルビー/ルーム/ルート... nếu âm hiếm) bắt đầu bằng âm 「${nextForAi.alternatives.join(" hoặc ")}」, KHÔNG kết thúc bằng 「ん」, có ít nhất 2 âm tiết Kana, và KHÔNG nằm trong danh sách đã dùng: [${Array.from(updatedUsed).slice(-60).join(", ")}].
Trả về JSON: {"candidates":[{"kanji":"...","hiragana":"...","meaning":"...","level":"${level}","exampleJa":"...","exampleVi":"..."}]}`,
            json: true,
            speed: "fast",
            maxOutputTokens: 650,
            label: "shiritori-ai-retry",
          });
          const retryPayload = parseJsonSafe<
            Partial<ShiritoriWordEntry> & {
              candidates?: Array<Partial<ShiritoriWordEntry>>;
            }
          >(retryRaw);
          const candidateList: Array<Partial<ShiritoriWordEntry>> = Array.isArray(retryPayload?.candidates)
            ? retryPayload.candidates
            : retryPayload?.hiragana
              ? [retryPayload]
              : [];

          for (const retryWord of candidateList) {
            if (!retryWord?.hiragana) continue;
            const hira = extractPureKana(normalizeReadingToHiragana(retryWord.hiragana));
            if (
              hira.length >= 2 &&
              !endsWithN(hira) &&
              !updatedUsed.has(hira) &&
              matchesRequiredKana(hira, nextForAi)
            ) {
              verifiedAiWord = {
                kanji: (retryWord.kanji || hira).trim(),
                hiragana: hira,
                meaning: (retryWord.meaning || "danh từ tiếng Nhật").trim(),
                level: sanitizeWordLevel(retryWord.level, level),
                exampleJa: retryWord.exampleJa?.trim() || undefined,
                exampleVi: retryWord.exampleVi?.trim() || undefined,
              };
              break;
            }
          }
        } catch {
          // Fall through to AI concession -> player wins!
        }
      }
    }

    // Calculate player points for this turn (longer words + higher level + streak bonus)
    const kanaLen = Array.from(playerWord.hiragana).length;
    const basePoints = 10 + Math.max(0, kanaLen - 2) * 5;
    const streakBonus = Math.min(25, Math.floor(turnCount / 3) * 5);
    const playerPoints = basePoints + streakBonus;

    if (!verifiedAiWord) {
      return NextResponse.json({
        success: true,
        valid: true,
        playerWord,
        playerPoints,
        playerLostByN: false,
        aiWord: null,
        aiConceded: true,
      });
    }

    return NextResponse.json({
      success: true,
      valid: true,
      playerWord,
      playerPoints,
      playerLostByN: false,
      aiWord: verifiedAiWord,
      aiConceded: false,
    });
  } catch (err: unknown) {
    console.error("[Shiritori API] Error:", err);
    const message =
      err instanceof Error ? err.message : "Đã xảy ra lỗi khi kết nối máy chủ AI.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

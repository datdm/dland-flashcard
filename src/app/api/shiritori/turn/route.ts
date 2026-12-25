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
  pickStarterWord,
  ShiritoriHintItem,
  ShiritoriLevel,
  ShiritoriWordEntry,
  ShiritoriWordLevel,
} from "@/lib/shiritori";
import {
  findCurriculumCandidates,
  lookupCurriculumWord,
  pickCurriculumStarterWord,
} from "@/lib/shiritoriCurriculumBank";

const ALLOWED_LEVELS = new Set<ShiritoriLevel>(["N5", "N4", "N3", "N2"]);
const ALLOWED_WORD_LEVELS = new Set<ShiritoriWordLevel>([
  "N5",
  "N4",
  "N3",
  "N2",
  "N1",
  "Phổ thông",
]);

function sanitizeLevel(raw: unknown): ShiritoriLevel {
  if (typeof raw === "string" && ALLOWED_LEVELS.has(raw as ShiritoriLevel)) {
    return raw as ShiritoriLevel;
  }
  return "N5";
}

function sanitizeWordLevel(raw: unknown, fallback: ShiritoriWordLevel): ShiritoriWordLevel {
  if (typeof raw === "string" && ALLOWED_WORD_LEVELS.has(raw as ShiritoriWordLevel)) {
    return raw as ShiritoriWordLevel;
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

function toHintItem(entry: ShiritoriWordEntry, fallbackKana: string): ShiritoriHintItem {
  const hira = extractPureKana(entry.hiragana);
  const chars = Array.from(hira);
  return {
    kanji: entry.kanji,
    hiragana: hira,
    meaning: entry.meaning,
    level: entry.level,
    firstKana: chars[0] || fallbackKana,
    kanaLength: chars.length,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawAction = body?.action;
    const action =
      rawAction === "starter" ? "starter" : rawAction === "hint" ? "hint" : "turn";
    const level = sanitizeLevel(body?.level);

    // -------------------------------------------------------------------------
    // ACTION: STARTER — Pick opening word strictly from the selected level's curriculum
    // -------------------------------------------------------------------------
    if (action === "starter") {
      const curriculumStarter = pickCurriculumStarterWord(level);
      if (curriculumStarter) {
        return NextResponse.json({
          success: true,
          starterWord: curriculumStarter,
          source: "curriculum",
        });
      }
      return NextResponse.json({
        success: true,
        starterWord: pickStarterWord(level),
        source: "fallback",
      });
    }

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
    // ACTION: HINT — Check curriculum FIRST; only ask AI to generate if < 3 words
    // -------------------------------------------------------------------------
    if (action === "hint") {
      const hints: ShiritoriHintItem[] = [];
      const seen = new Set<string>(usedReadings);

      const curriculumMatches = findCurriculumCandidates(requiredForPlayer, seen, level, 6);
      for (const item of curriculumMatches) {
        if (hints.length >= 3) break;
        const hira = extractPureKana(item.hiragana);
        if (!hira || seen.has(hira)) continue;
        seen.add(hira);
        hints.push(toHintItem(item, requiredForPlayer.primary));
      }

      if (hints.length >= 3) {
        return NextResponse.json({ success: true, hints, source: "curriculum" });
      }

      // Fewer than 3 matching words in curriculum for this kana -> ask Gemini strictly for remaining words at `level`
      const needed = 3 - hints.length;
      const localMatches = findLocalCandidates(requiredForPlayer, seen, level);
      const recentUsedList = Array.from(seen).slice(-60);

      try {
        const hintPrompt = `Bạn là trợ lý học tiếng Nhật cho game nối chữ Shiritori (しりとり).
Giáo trình trình độ ${level} hiện không đủ từ bắt đầu bằng 「${requiredForPlayer.alternatives.join(" hoặc ")}」.
Hãy gợi ý đúng ${needed} danh từ tiếng Nhật CÓ THẬT đúng chuẩn trình độ JLPT ${level} (không lấy từ quá dễ của N5 nếu trình độ là N3/N2, trừ khi âm cực hiếm cần từ mượn Katakana):
- BẮT BUỘC bắt đầu bằng âm Hiragana: ${requiredForPlayer.alternatives.join(" hoặc ")}.
- KHÔNG ĐƯỢC kết thúc bằng 「ん」.
- Có ít nhất 2 âm tiết Kana.
- KHÔNG ĐƯỢC trùng với các từ đã dùng sau: [${recentUsedList.join(", ")}].
- Ghi đúng trình độ thực tế của từng từ ("N5"|"N4"|"N3"|"N2"|"N1"|"Phổ thông").

Trả về duy nhất JSON hợp lệ theo cấu trúc:
{
  "hints": [
    { "kanji": "桜", "hiragana": "さくら", "meaning": "hoa anh đào", "level": "N5" }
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

        if (Array.isArray(parsed?.hints)) {
          for (const item of parsed.hints) {
            const hira = extractPureKana(normalizeReadingToHiragana(item.hiragana || ""));
            if (!hira || hira.length < 2 || endsWithN(hira) || seen.has(hira)) continue;
            if (!matchesRequiredKana(hira, requiredForPlayer)) continue;
            seen.add(hira);
            const kanji = (item.kanji || hira).trim();
            const currMatch = lookupCurriculumWord(kanji, hira);
            const chars = Array.from(hira);
            hints.push({
              kanji,
              hiragana: hira,
              meaning: (item.meaning || currMatch?.meaning || "từ vựng tiếng Nhật").trim(),
              level: currMatch ? currMatch.level : sanitizeWordLevel(item.level, level),
              firstKana: chars[0] || requiredForPlayer.primary,
              kanaLength: chars.length,
            });
            if (hints.length >= 3) break;
          }
        }
      } catch (err) {
        if (hints.length === 0 && localMatches.length === 0) {
          const message = err instanceof Error ? err.message : "Không thể tải gợi ý lúc này.";
          return NextResponse.json({ success: false, error: message }, { status: 500 });
        }
      }

      // Final fallback from curated local bank if still < 3
      for (const loc of localMatches) {
        if (hints.length >= 3) break;
        const hira = extractPureKana(loc.hiragana);
        if (!hira || seen.has(hira)) continue;
        seen.add(hira);
        hints.push(toHintItem(loc, requiredForPlayer.primary));
      }

      if (hints.length > 0) {
        return NextResponse.json({ success: true, hints });
      }

      return NextResponse.json(
        {
          success: false,
          error: `Chưa tìm thấy gợi ý phù hợp cho âm 「${requiredForPlayer.primary}」.`,
        },
        { status: 404 }
      );
    }

    // -------------------------------------------------------------------------
    // ACTION: TURN — Validate ANY real Japanese word from player & counter with
    // curriculum word at `level` FIRST, falling back to AI generation strictly at `level`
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
    const curriculumHit = lookupCurriculumWord(rawUserInput);
    const localHit = findWordInLocalBank(rawUserInput);
    const knownPlayerHit = curriculumHit || localHit;

    // Quick local duplicate/link pre-check when user typed pure kana
    const directKana = extractPureKana(rawUserInput);
    const isPureKanaInput =
      Boolean(directKana) && !/[\u4e00-\u9faf\u3400-\u4dbfa-zA-Z]/.test(rawUserInput);

    if (isPureKanaInput) {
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

    // Pre-fetch curriculum counter candidates when player's reading is already known
    const knownReadingForPrecheck = isPureKanaInput
      ? directKana
      : knownPlayerHit?.hiragana || "";
    let precomputedCurriculumCandidates: ShiritoriWordEntry[] = [];
    if (knownReadingForPrecheck && !endsWithN(knownReadingForPrecheck)) {
      const preNext = getNextKanaInfo(knownReadingForPrecheck);
      if (!preNext.endedWithN) {
        const preUsed = new Set(usedReadings);
        preUsed.add(extractPureKana(knownReadingForPrecheck));
        precomputedCurriculumCandidates = findCurriculumCandidates(preNext, preUsed, level, 10);
      }
    }

    const curriculumPromptSection =
      precomputedCurriculumCandidates.length > 0
        ? `DANH SÁCH TỪ VỰNG TRONG GIÁO TRÌNH ${level} CỦA ỨNG DỤNG (ƯU TIÊN CHỌN TỪ NÀY TRƯỚC!):
${precomputedCurriculumCandidates
  .map((w, i) => `${i + 1}. ${w.kanji} (${w.hiragana}) — ${w.meaning} [${w.level}]`)
  .join("\n")}
-> BẮT BUỘC kiểm tra danh sách giáo trình ${level} phía trên TRƯỚC: nếu có từ bắt đầu đúng bằng âm cuối của người chơi (và chưa dùng), hãy CHỌN 1 từ tự nhiên nhất từ danh sách này làm aiWord (giữ nguyên kanji, hiragana, meaning, level="${level}") và viết thêm exampleJa + exampleVi thật tự nhiên.
-> CHỈ tự sinh từ mới ở trình độ JLPT ${level} nếu danh sách trên không có từ nào khớp âm cuối thực tế của người chơi.`
        : `LƯU Ý GIÁO TRÌNH: Giáo trình ${level} hiện không có sẵn từ chưa dùng cho âm tiếp theo (hoặc cần xác định âm cuối sau khi đọc Kanji của người chơi). Hãy tự sinh 1 danh từ tiếng Nhật CÓ THẬT đúng chuẩn trình độ JLPT ${level} (không lấy từ quá dễ cấp N5 nếu trình độ phòng là N3/N2, trừ khi âm hiếm cần từ mượn Katakana phổ biến).`;

    const turnPrompt = `Bạn là trọng tài kiêm đối thủ AI trong trò chơi Nối chữ tiếng Nhật Shiritori (しりとり).

THÔNG TIN LƯỢT HIỆN TẠI:
- Từ ngay trước đó: ${prevHiragana}
- Âm bắt đầu BẮT BUỘC cho người chơi: ${requiredForPlayer.alternatives.join(" hoặc ")}
- Người chơi vừa nhập: "${rawUserInput}"
- Trình độ phòng hiện tại của AI: JLPT ${level}
- Các từ ĐÃ DÙNG (cấm lặp lại): [${recentUsedList.join(", ")}]

${curriculumPromptSection}

NHIỆM VỤ CỦA BẠN (trả về JSON gọn, chính xác):
1. Kiểm tra từ của NGƯỜI CHƠI "${rawUserInput}" (THOÁNG VÀ RỘNG RÃI — người chơi được dùng MỌI từ tiếng Nhật có thật mà họ nhớ!):
   - KHÔNG giới hạn trình độ JLPT của người chơi: chấp nhận mọi từ vựng tiếng Nhật có thật từ N5 đến N1, từ đời sống, từ mượn Katakana, đồ ăn, địa danh, động vật, văn hóa Nhật, danh từ, tính từ hoặc động từ thể từ điển miễn là từ tiếng Nhật CÓ THẬT trong từ điển / đời sống Nhật Bản.
   - Chấp nhận gõ bằng Kanji, Hiragana, Katakana hoặc Romaji.
   - CHỈ từ chối ("valid": false) khi: chuỗi ký tự vô nghĩa/gõ bừa không phải từ tiếng Nhật, không bắt đầu bằng 「${requiredForPlayer.alternatives.join(" hoặc ")}」, ngắn hơn 2 ký tự Kana, hoặc trùng danh sách đã dùng.
   - Chuyển cách đọc về thuần Hiragana (ví dụ: りんご, かめら, たいよう, コーヒー -> こーひー).
   - Nếu hợp lệ (kể cả khi kết thúc bằng 「ん」) -> đặt "valid": true, điền đầy đủ playerWord (kanji, hiragana, meaning tiếng Việt ngắn gọn, level là trình độ JLPT THỰC TẾ của từ đó: "N5"|"N4"|"N3"|"N2"|"N1"|"Phổ thông", exampleJa 1 câu ví dụ tiếng Nhật ngắn tự nhiên, exampleVi dịch nghĩa tiếng Việt).
2. Nếu từ người chơi hợp lệ VÀ KHÔNG kết thúc bằng 「ん」:
   - Tính âm cuối theo luật Shiritori (bỏ dấu 「ー」 ở cuối, đổi ゃ/ゅ/ょ nhỏ thành や/ゆ/よ).
   - Chọn 1 danh từ tiếng Nhật ĐỐI ĐÁP cho AI theo đúng trình độ JLPT ${level} (ưu tiên chọn từ danh sách giáo trình ${level} ở trên nếu có; nếu không có thì sinh danh từ chuẩn JLPT ${level}):
     * BẮT BUỘC bắt đầu bằng đúng âm cuối từ của người chơi.
     * KHÔNG ĐƯỢC trùng với từ người chơi vừa nhập hay danh sách đã dùng.
     * KHÔNG ĐƯỢC kết thúc bằng 「ん」.
     * Có ít nhất 2 âm tiết Kana.
     * Với các âm hiếm trong từ thuần Nhật (như 「る」「ぬ」「ぷ」「ぺ」「ぽ」「ざ」「ず」...), nếu giáo trình không có thì thoải mái dùng từ mượn Katakana hoặc từ Hán-Nhật đúng cấp ${level} miễn ghi đúng trường hiragana và KHÔNG kết thúc bằng 「ん」.
     * Trường "level" của aiWord phải phản ánh ĐÚNG trình độ thực tế của từ đó ("N5"|"N4"|"N3"|"N2"|"N1"|"Phổ thông"), KHÔNG tự ý dán nhãn sai.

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
    "level": "N5",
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
      if (knownPlayerHit) {
        const hitHira = extractPureKana(knownPlayerHit.hiragana);
        if (!usedReadings.has(hitHira) && matchesRequiredKana(hitHira, requiredForPlayer)) {
          parsed.valid = true;
          parsed.playerWord = knownPlayerHit;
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
      parsed.playerWord?.hiragana || knownPlayerHit?.hiragana || rawUserInput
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

    const resolvedPlayerKanji = (
      parsed.playerWord?.kanji ||
      knownPlayerHit?.kanji ||
      rawUserInput
    ).trim();
    const playerCurriculumMatch =
      lookupCurriculumWord(resolvedPlayerKanji, purePlayerHira) || curriculumHit;

    const playerWord: ShiritoriWordEntry = {
      kanji: resolvedPlayerKanji,
      hiragana: purePlayerHira,
      meaning: (
        parsed.playerWord?.meaning ||
        playerCurriculumMatch?.meaning ||
        localHit?.meaning ||
        "từ vựng tiếng Nhật"
      ).trim(),
      // Prefer authoritative curriculum JLPT level when the word exists in our textbooks
      level: playerCurriculumMatch
        ? playerCurriculumMatch.level
        : sanitizeWordLevel(parsed.playerWord?.level || localHit?.level, "Phổ thông"),
      exampleJa:
        (parsed.playerWord?.exampleJa || playerCurriculumMatch?.exampleJa || localHit?.exampleJa || "").trim() ||
        undefined,
      exampleVi:
        (parsed.playerWord?.exampleVi || playerCurriculumMatch?.exampleVi || localHit?.exampleVi || "").trim() ||
        undefined,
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

    // Always look up authoritative curriculum candidates for the ACTUAL nextForAi kana at `level`
    const curriculumCounterPool = findCurriculumCandidates(nextForAi, updatedUsed, level, 12);
    const curriculumCounterMap = new Map(
      curriculumCounterPool.map((w) => [extractPureKana(w.hiragana), w])
    );

    // Strictly verify AI's proposed counter-word against Shiritori rules AND curriculum level!
    let verifiedAiWord: ShiritoriWordEntry | null = null;
    let aiWordSource: "curriculum" | "ai" | "fallback" = "ai";

    if (parsed.aiWord?.hiragana) {
      const aiPureHira = extractPureKana(normalizeReadingToHiragana(parsed.aiWord.hiragana));
      if (
        aiPureHira.length >= 2 &&
        !endsWithN(aiPureHira) &&
        !updatedUsed.has(aiPureHira) &&
        matchesRequiredKana(aiPureHira, nextForAi)
      ) {
        const aiKanji = (parsed.aiWord.kanji || aiPureHira).trim();
        const exactCurriculumHit = curriculumCounterMap.get(aiPureHira);
        const anyCurriculumHit = exactCurriculumHit || lookupCurriculumWord(aiKanji, aiPureHira);
        const trueLevel: ShiritoriWordLevel = anyCurriculumHit
          ? anyCurriculumHit.level
          : sanitizeWordLevel(parsed.aiWord.level, level);

        if (exactCurriculumHit) {
          // Best case: Gemini picked a word directly from our exact-level curriculum + wrote an example!
          verifiedAiWord = {
            kanji: exactCurriculumHit.kanji,
            hiragana: aiPureHira,
            meaning: exactCurriculumHit.meaning,
            level: exactCurriculumHit.level,
            exampleJa: parsed.aiWord.exampleJa?.trim() || exactCurriculumHit.exampleJa,
            exampleVi: parsed.aiWord.exampleVi?.trim() || exactCurriculumHit.exampleVi,
          };
          aiWordSource = "curriculum";
        } else if (curriculumCounterPool.length === 0 && trueLevel === level) {
          // Curriculum had no word for this kana, and AI generated a valid exact-level word
          verifiedAiWord = {
            kanji: aiKanji,
            hiragana: aiPureHira,
            meaning: (parsed.aiWord.meaning || "danh từ tiếng Nhật").trim(),
            level: trueLevel,
            exampleJa: parsed.aiWord.exampleJa?.trim() || undefined,
            exampleVi: parsed.aiWord.exampleVi?.trim() || undefined,
          };
          aiWordSource = "ai";
        } else if (curriculumCounterPool.length === 0) {
          // Curriculum had no word for this kana, AI generated a word from another level:
          // keep as backup candidate in case the focused exact-level retry doesn't find a better one
          verifiedAiWord = {
            kanji: aiKanji,
            hiragana: aiPureHira,
            meaning: (parsed.aiWord.meaning || anyCurriculumHit?.meaning || "danh từ tiếng Nhật").trim(),
            level: trueLevel,
            exampleJa: parsed.aiWord.exampleJa?.trim() || undefined,
            exampleVi: parsed.aiWord.exampleVi?.trim() || undefined,
          };
          aiWordSource = "ai";
        }
        // Note: if curriculumCounterPool.length > 0 AND Gemini ignored our curriculum list
        // (e.g. returned an N5 word in an N2 room), we intentionally leave verifiedAiWord = null
        // so the curriculum-first enforcement block below selects an authentic exact-level curriculum word!
      }
    }

    // Step 1: If curriculum has exact-level unused words and Gemini didn't use one, pick from curriculum!
    if (!verifiedAiWord && curriculumCounterPool.length > 0) {
      const picked =
        curriculumCounterPool[Math.floor(Math.random() * curriculumCounterPool.length)];
      verifiedAiWord = { ...picked };
      aiWordSource = "curriculum";
    }

    // Step 2: If curriculum has NO word for nextForAi at `level`, and we either have no valid word
    // OR Gemini's first attempt drifted to a different JLPT level, ask Gemini specifically to generate
    // a genuine JLPT `${level}` noun!
    const needsFocusedLevelRetry =
      curriculumCounterPool.length === 0 &&
      (!verifiedAiWord || verifiedAiWord.level !== level);

    if (needsFocusedLevelRetry) {
      try {
        const retryRaw = await generateGeminiText({
          input: `Giáo trình JLPT ${level} hiện không có sẵn danh từ chưa dùng bắt đầu bằng 「${nextForAi.alternatives.join(" hoặc ")}」.
Hãy tự sinh 3 danh từ tiếng Nhật CÓ THẬT đúng chuẩn trình độ JLPT ${level} (nếu âm hiếm có thể dùng từ mượn Katakana quen thuộc), bắt đầu bằng âm 「${nextForAi.alternatives.join(" hoặc ")}」, KHÔNG kết thúc bằng 「ん」, có ít nhất 2 âm tiết Kana, và KHÔNG nằm trong danh sách đã dùng: [${Array.from(updatedUsed).slice(-60).join(", ")}].
Trả về đúng trình độ JLPT thực tế của từng từ trong trường "level".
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
        const candidateList: Array<Partial<ShiritoriWordEntry>> = Array.isArray(
          retryPayload?.candidates
        )
          ? retryPayload.candidates
          : retryPayload?.hiragana
            ? [retryPayload]
            : [];

        let fallbackValidRetry: ShiritoriWordEntry | null = null;
        for (const retryWord of candidateList) {
          if (!retryWord?.hiragana) continue;
          const hira = extractPureKana(normalizeReadingToHiragana(retryWord.hiragana));
          if (
            hira.length < 2 ||
            endsWithN(hira) ||
            updatedUsed.has(hira) ||
            !matchesRequiredKana(hira, nextForAi)
          ) {
            continue;
          }
          const kanji = (retryWord.kanji || hira).trim();
          const currCheck = lookupCurriculumWord(kanji, hira);
          const trueLvl: ShiritoriWordLevel = currCheck
            ? currCheck.level
            : sanitizeWordLevel(retryWord.level, level);

          const entry: ShiritoriWordEntry = {
            kanji,
            hiragana: hira,
            meaning: (retryWord.meaning || currCheck?.meaning || "danh từ tiếng Nhật").trim(),
            level: trueLvl,
            exampleJa: retryWord.exampleJa?.trim() || undefined,
            exampleVi: retryWord.exampleVi?.trim() || undefined,
          };

          if (trueLvl === level) {
            verifiedAiWord = entry;
            aiWordSource = "ai";
            break;
          }
          if (!fallbackValidRetry) {
            fallbackValidRetry = entry;
          }
        }

        if (!verifiedAiWord && fallbackValidRetry) {
          verifiedAiWord = fallbackValidRetry;
          aiWordSource = "ai";
        }
      } catch {
        // Fall through to local curated fallback or AI concession
      }
    }

    // Step 3: Last-resort fallback to curated local bank if AI retry also failed
    if (!verifiedAiWord) {
      const localCounterPool = findLocalCandidates(nextForAi, updatedUsed, level);
      if (localCounterPool.length > 0) {
        const picked = localCounterPool[Math.floor(Math.random() * localCounterPool.length)];
        verifiedAiWord = { ...picked };
        aiWordSource = "fallback";
      }
    }

    // Calculate player points for this turn (longer words + streak bonus)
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
      aiWordSource,
      aiConceded: false,
    });
  } catch (err: unknown) {
    console.error("[Shiritori API] Error:", err);
    const message =
      err instanceof Error ? err.message : "Đã xảy ra lỗi khi kết nối máy chủ AI.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

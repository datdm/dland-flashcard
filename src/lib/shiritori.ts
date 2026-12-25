import { katakanaToHiragana } from "@/lib/japaneseRomaji";

export type ShiritoriLevel = "N5" | "N4" | "N3" | "N2";
export type ShiritoriWordLevel = ShiritoriLevel | "N1" | "Phổ thông";

export interface ShiritoriWordEntry {
  kanji: string;
  hiragana: string;
  meaning: string;
  level: ShiritoriWordLevel;
  exampleJa?: string;
  exampleVi?: string;
}

export interface ShiritoriChainItem extends ShiritoriWordEntry {
  id: string;
  speaker: "ai" | "player" | "starter";
  turnNumber: number;
  points?: number;
  nextRequiredKana: string;
  timestamp: number;
}

export interface ShiritoriHintItem {
  kanji: string;
  hiragana: string;
  meaning: string;
  level: ShiritoriWordLevel;
  firstKana: string;
  kanaLength: number;
}

export interface ShiritoriNextKanaInfo {
  primary: string;
  alternatives: string[];
  displayLabel: string;
  endedWithN: boolean;
}

const SMALL_TO_LARGE_KANA: Record<string, string> = {
  ゃ: "や",
  ゅ: "ゆ",
  ょ: "よ",
  ぁ: "あ",
  ぃ: "い",
  ぅ: "う",
  ぇ: "え",
  ぉ: "お",
  っ: "つ",
  ゎ: "わ",
};

const SMALL_YOON = new Set(["ゃ", "ゅ", "ょ"]);

/**
 * Normalize a Japanese reading string to clean Hiragana (keeps ー for internal long vowels).
 */
export function normalizeReadingToHiragana(raw: string): string {
  const hira = katakanaToHiragana((raw || "").trim())
    .replace(/（[^）]*）/g, "")
    .replace(/\([^)]*\)/g, "")
    .replace(/[\s\u3000・。、.,!?！？「」『』~〜]/g, "");
  return hira;
}

/**
 * Strip non-kana characters to check pure kana length & boundaries.
 */
export function extractPureKana(raw: string): string {
  const normalized = normalizeReadingToHiragana(raw);
  return normalized.replace(/[^\u3041-\u3096ー]/g, "");
}

/**
 * Check if the reading ends with ん (losing condition in Shiritori).
 */
export function endsWithN(hiragana: string): boolean {
  const clean = extractPureKana(hiragana).replace(/ー+$/g, "");
  return clean.endsWith("ん");
}

/**
 * Compute the next required starting kana according to authentic Japanese Shiritori rules:
 * - Trailing ー is ignored (e.g. こーひー -> ひ, かれー -> れ)
 * - Trailing small kana (ゃ/ゅ/ょ/ぁ/ぃ/ぅ/ぇ/ぉ/っ) converts to large kana (や/ゆ/よ...),
 *   and for yoon digraphs like しゃ/ちゅ/ぎょ, players may start with EITHER the large kana (や)
 *   OR the full digraph (しゃ).
 */
export function getNextKanaInfo(hiragana: string): ShiritoriNextKanaInfo {
  const clean = extractPureKana(hiragana).replace(/ー+$/g, "");
  if (!clean) {
    return { primary: "あ", alternatives: ["あ"], displayLabel: "あ", endedWithN: false };
  }

  const chars = Array.from(clean);
  const last = chars[chars.length - 1];

  if (last === "ん") {
    return { primary: "ん", alternatives: [], displayLabel: "ん", endedWithN: true };
  }

  if (SMALL_TO_LARGE_KANA[last]) {
    const enlarged = SMALL_TO_LARGE_KANA[last];
    const alternatives = [enlarged];
    let displayLabel = enlarged;

    if (SMALL_YOON.has(last) && chars.length >= 2) {
      const digraph = `${chars[chars.length - 2]}${last}`;
      alternatives.push(digraph);
      displayLabel = `${enlarged} (hoặc ${digraph})`;
    }

    return { primary: enlarged, alternatives, displayLabel, endedWithN: false };
  }

  if (last === "ぢ") {
    return { primary: "じ", alternatives: ["じ", "ぢ"], displayLabel: "じ (hoặc ぢ)", endedWithN: false };
  }
  if (last === "づ") {
    return { primary: "ず", alternatives: ["ず", "づ"], displayLabel: "ず (hoặc づ)", endedWithN: false };
  }

  return { primary: last, alternatives: [last], displayLabel: last, endedWithN: false };
}

/**
 * Check whether a candidate word reading validly follows the previous word reading.
 */
export function matchesShiritoriLink(candidateHiragana: string, prevHiragana: string): boolean {
  const nextInfo = getNextKanaInfo(prevHiragana);
  if (nextInfo.endedWithN) return false;

  const cleanCandidate = extractPureKana(candidateHiragana);
  if (cleanCandidate.length < 2) return false;

  return nextInfo.alternatives.some((prefix) => cleanCandidate.startsWith(prefix));
}

/**
 * Check whether a candidate word reading matches a required kana info directly.
 */
export function matchesRequiredKana(candidateHiragana: string, required: ShiritoriNextKanaInfo): boolean {
  const cleanCandidate = extractPureKana(candidateHiragana);
  if (cleanCandidate.length < 2) return false;
  return required.alternatives.some((prefix) => cleanCandidate.startsWith(prefix));
}

/**
 * Curated, high-frequency JLPT N5–N2 Japanese nouns covering almost every kana row
 * (none end in ん!). Used for instant opening words, reliable validation lookup,
 * and guaranteed rule-safe AI fallback when needed.
 */
export const SHIRITORI_WORD_BANK: ShiritoriWordEntry[] = [
  // あ行
  { kanji: "朝", hiragana: "あさ", meaning: "buổi sáng", level: "N5", exampleJa: "毎朝六時に起きます。", exampleVi: "Mỗi sáng tôi dậy lúc 6 giờ." },
  { kanji: "雨", hiragana: "あめ", meaning: "mưa", level: "N5", exampleJa: "外は雨が降っています。", exampleVi: "Ngoài trời đang mưa." },
  { kanji: "秋", hiragana: "あき", meaning: "mùa thu", level: "N5", exampleJa: "秋は紅葉がきれいです。", exampleVi: "Mùa thu lá đỏ rất đẹp." },
  { kanji: "案内", hiragana: "あんない", meaning: "hướng dẫn, chỉ đường", level: "N4", exampleJa: "駅まで案内してくれますか。", exampleVi: "Bạn chỉ đường ra ga giúp tôi được không?" },
  { kanji: "犬", hiragana: "いぬ", meaning: "con chó", level: "N5", exampleJa: "白い犬を飼っています。", exampleVi: "Tôi nuôi một chú chó trắng." },
  { kanji: "池", hiragana: "いけ", meaning: "cái ao", level: "N5", exampleJa: "公園の池に魚がいます。", exampleVi: "Trong ao công viên có cá." },
  { kanji: "医者", hiragana: "いしゃ", meaning: "bác sĩ", level: "N5", exampleJa: "姉は病院で医者をしています。", exampleVi: "Chị tôi làm bác sĩ ở bệnh viện." },
  { kanji: "意味", hiragana: "いみ", meaning: "ý nghĩa", level: "N5", exampleJa: "この言葉の意味を教えてください。", exampleVi: "Hãy cho tôi biết nghĩa của từ này." },
  { kanji: "海", hiragana: "うみ", meaning: "biển", level: "N5", exampleJa: "夏休みに海へ泳ぎに行きます。", exampleVi: "Kỳ nghỉ hè tôi đi bơi ở biển." },
  { kanji: "歌", hiragana: "うた", meaning: "bài hát", level: "N5", exampleJa: "日本の古い歌が好きです。", exampleVi: "Tôi thích các bài hát cổ của Nhật." },
  { kanji: "兎", hiragana: "うさぎ", meaning: "con thỏ", level: "N4", exampleJa: "うさぎは耳がとても長いです。", exampleVi: "Con thỏ có đôi tai rất dài." },
  { kanji: "駅", hiragana: "えき", meaning: "nhà ga", level: "N5", exampleJa: "家から駅まで歩いて十分です。", exampleVi: "Từ nhà đi bộ ra ga mất 10 phút." },
  { kanji: "映画", hiragana: "えいが", meaning: "phim điện ảnh", level: "N5", exampleJa: "週末に友達と映画を見ました。", exampleVi: "Cuối tuần tôi đã xem phim với bạn." },
  { kanji: "笑顔", hiragana: "えがお", meaning: "nụ cười", level: "N3", exampleJa: "彼女の笑顔はとても明るいです。", exampleVi: "Nụ cười của cô ấy rất rạng rỡ." },
  { kanji: "お茶", hiragana: "おちゃ", meaning: "trà", level: "N5", exampleJa: "温かいお茶を一杯ください。", exampleVi: "Cho tôi một chén trà nóng." },
  { kanji: "音楽", hiragana: "おんがく", meaning: "âm nhạc", level: "N5", exampleJa: "勉強しながら音楽を聴きます。", exampleVi: "Tôi nghe nhạc trong khi học." },
  { kanji: "お菓子", hiragana: "おかし", meaning: "bánh kẹo", level: "N5", exampleJa: "日本のお菓子を買いました。", exampleVi: "Tôi đã mua bánh kẹo Nhật." },

  // か行
  { kanji: "傘", hiragana: "かさ", meaning: "cái ô, dù", level: "N5", exampleJa: "雨が降りそうなので傘を持ちます。", exampleVi: "Trời sắp mưa nên tôi mang theo ô." },
  { kanji: "風", hiragana: "かぜ", meaning: "gió", level: "N5", exampleJa: "今日は涼しい風が吹いています。", exampleVi: "Hôm nay có gió mát thổi." },
  { kanji: "家族", hiragana: "かぞく", meaning: "gia đình", level: "N5", exampleJa: "家族と一緒に晩ご飯を食べます。", exampleVi: "Tôi ăn tối cùng gia đình." },
  { kanji: "カメラ", hiragana: "かめら", meaning: "máy ảnh", level: "N5", exampleJa: "新しいカメラで写真を撮りました。", exampleVi: "Tôi chụp ảnh bằng máy ảnh mới." },
  { kanji: "切手", hiragana: "きって", meaning: "tem thư", level: "N5", exampleJa: "郵便局で切手を買いました。", exampleVi: "Tôi đã mua tem ở bưu điện." },
  { kanji: "季節", hiragana: "きせつ", meaning: "mùa trong năm", level: "N4", exampleJa: "どの季節が一番好きですか。", exampleVi: "Bạn thích mùa nào nhất?" },
  { kanji: "気持ち", hiragana: "きもち", meaning: "tâm trạng, cảm giác", level: "N4", exampleJa: "今朝はとても気持ちがいいです。", exampleVi: "Sáng nay cảm giác rất dễ chịu." },
  { kanji: "車", hiragana: "くるま", meaning: "xe ô tô", level: "N5", exampleJa: "父は毎日車で会社へ行きます。", exampleVi: "Bố tôi đi làm bằng ô tô mỗi ngày." },
  { kanji: "雲", hiragana: "くも", meaning: "đám mây", level: "N4", exampleJa: "空に白い雲が浮かんでいます。", exampleVi: "Trên trời có những đám mây trắng trôi." },
  { kanji: "薬", hiragana: "くすり", meaning: "thuốc", level: "N5", exampleJa: "ご飯の後で薬を飲みました。", exampleVi: "Tôi đã uống thuốc sau bữa cơm." },
  { kanji: "靴", hiragana: "くつ", meaning: "giày", level: "N5", exampleJa: "玄関で靴を脱いでください。", exampleVi: "Xin hãy cởi giày ở lối vào." },
  { kanji: "景色", hiragana: "けしき", meaning: "phong cảnh", level: "N4", exampleJa: "山頂からの景色は最高でした。", exampleVi: "Phong cảnh từ đỉnh núi thật tuyệt vời." },
  { kanji: "ケーキ", hiragana: "けーき", meaning: "bánh kem", level: "N5", exampleJa: "誕生日にいちごケーキを食べました。", exampleVi: "Tôi đã ăn bánh kem dâu vào sinh nhật." },
  { kanji: "言葉", hiragana: "ことば", meaning: "từ ngữ, lời nói", level: "N5", exampleJa: "新しい言葉をノートに書きます。", exampleVi: "Tôi ghi từ mới vào sổ tay." },
  { kanji: "声", hiragana: "こえ", meaning: "giọng nói", level: "N5", exampleJa: "もう少し大きい声で話してください。", exampleVi: "Hãy nói to hơn một chút." },
  { kanji: "心", hiragana: "こころ", meaning: "trái tim, tấm lòng", level: "N4", exampleJa: "優しい心の持ち主ですね。", exampleVi: "Bạn thật có tấm lòng nhân hậu." },
  { kanji: "子供", hiragana: "こども", meaning: "trẻ em", level: "N5", exampleJa: "公園で子供たちが遊んでいます。", exampleVi: "Lũ trẻ đang chơi trong công viên." },
  { kanji: "学校", hiragana: "がっこう", meaning: "trường học", level: "N5", exampleJa: "学校は八時半に始まります。", exampleVi: "Trường học bắt đầu lúc 8 giờ rưỡi." },
  { kanji: "楽器", hiragana: "がっき", meaning: "nhạc cụ", level: "N3", exampleJa: "何か楽器を弾くことができますか。", exampleVi: "Bạn có biết chơi nhạc cụ nào không?" },
  { kanji: "銀行", hiragana: "ぎんこう", meaning: "ngân hàng", level: "N5", exampleJa: "銀行でお金をおろします。", exampleVi: "Tôi rút tiền ở ngân hàng." },
  { kanji: "技術", hiragana: "ぎじゅつ", meaning: "kỹ thuật, công nghệ", level: "N4", exampleJa: "日本の技術は進んでいます。", exampleVi: "Công nghệ của Nhật rất tiên tiến." },
  { kanji: "具合", hiragana: "ぐあい", meaning: "tình trạng sức khỏe", level: "N4", exampleJa: "体の具合はどうですか。", exampleVi: "Tình trạng sức khỏe của bạn thế nào?" },
  { kanji: "元気", hiragana: "げんき", meaning: "khỏe mạnh, tràn đầy năng lượng", level: "N5", exampleJa: "お元気ですか。", exampleVi: "Bạn có khỏe không?" },
  { kanji: "言語", hiragana: "げんご", meaning: "ngôn ngữ", level: "N3", exampleJa: "外国の言語を学ぶのは楽しいです。", exampleVi: "Học ngoại ngữ thật thú vị." },
  { kanji: "ゴミ", hiragana: "ごみ", meaning: "rác", level: "N4", exampleJa: "ゴミをきちんと分別します。", exampleVi: "Tôi phân loại rác cẩn thận." },
  { kanji: "午後", hiragana: "ごご", meaning: "buổi chiều", level: "N5", exampleJa: "午後に会議があります。", exampleVi: "Buổi chiều có cuộc họp." },

  // さ行
  { kanji: "桜", hiragana: "さくら", meaning: "hoa anh đào", level: "N5", exampleJa: "春になると桜が咲きます。", exampleVi: "Mùa xuân đến hoa anh đào nở rộ." },
  { kanji: "魚", hiragana: "さかな", meaning: "con cá", level: "N5", exampleJa: "新鮮な魚をスーパーで買いました。", exampleVi: "Tôi đã mua cá tươi ở siêu thị." },
  { kanji: "財布", hiragana: "さいふ", meaning: "ví tiền", level: "N5", exampleJa: "かばんの中に財布を入れました。", exampleVi: "Tôi đã bỏ ví tiền vào trong túi." },
  { kanji: "仕事", hiragana: "しごと", meaning: "công việc", level: "N5", exampleJa: "仕事が終わってからジムへ行きます。", exampleVi: "Sau khi tan làm tôi đi tập gym." },
  { kanji: "塩", hiragana: "しお", meaning: "muối", level: "N5", exampleJa: "スープに少し塩を入れます。", exampleVi: "Tôi cho một ít muối vào súp." },
  { kanji: "社会", hiragana: "しゃかい", meaning: "xã hội", level: "N4", exampleJa: "社会に出る準備をしています。", exampleVi: "Tôi đang chuẩn bị bước vào đời." },
  { kanji: "寿司", hiragana: "すし", meaning: "sushi", level: "N5", exampleJa: "お寿司の中でサーモンが好きです。", exampleVi: "Trong các loại sushi tôi thích cá hồi." },
  { kanji: "砂", hiragana: "すな", meaning: "cát", level: "N4", exampleJa: "砂浜を裸足で歩きました。", exampleVi: "Tôi đi chân trần trên bãi cát." },
  { kanji: "世界", hiragana: "せかい", meaning: "thế giới", level: "N4", exampleJa: "世界中を旅行したいです。", exampleVi: "Tôi muốn đi du lịch vòng quanh thế giới." },
  { kanji: "背中", hiragana: "せなか", meaning: "lưng", level: "N4", exampleJa: "長い時間座ったので背中が痛いです。", exampleVi: "Ngồi lâu nên lưng tôi bị đau." },
  { kanji: "空", hiragana: "そら", meaning: "bầu trời", level: "N5", exampleJa: "今日は青い空が広がっています。", exampleVi: "Hôm nay bầu trời xanh ngắt trải rộng." },
  { kanji: "掃除", hiragana: "そうじ", meaning: "dọn dẹp", level: "N5", exampleJa: "日曜日に部屋を掃除します。", exampleVi: "Chủ nhật tôi dọn dẹp phòng." },
  { kanji: "雑誌", hiragana: "ざっし", meaning: "tạp chí", level: "N5", exampleJa: "カフェで雑誌を読みました。", exampleVi: "Tôi đã đọc tạp chí ở quán cà phê." },
  { kanji: "辞書", hiragana: "じしょ", meaning: "từ điển", level: "N5", exampleJa: "分からない言葉は辞書で調べます。", exampleVi: "Từ không biết thì tôi tra từ điển." },
  { kanji: "時代", hiragana: "じだい", meaning: "thời đại", level: "N4", exampleJa: "今はAIの時代です。", exampleVi: "Bây giờ là thời đại của AI." },
  { kanji: "図書", hiragana: "としょ", meaning: "sách vở", level: "N3", exampleJa: "学校の図書室で本を借りました。", exampleVi: "Tôi đã mượn sách ở thư viện trường." },
  { kanji: "頭痛", hiragana: "ずつう", meaning: "đau đầu", level: "N3", exampleJa: "少し頭痛がするので休みます。", exampleVi: "Tôi hơi đau đầu nên nghỉ một chút." },
  { kanji: "全国", hiragana: "ぜんこく", meaning: "toàn quốc", level: "N3", exampleJa: "全国から観光客が集まります。", exampleVi: "Du khách từ khắp toàn quốc đổ về." },
  { kanji: "象", hiragana: "ぞう", meaning: "con voi", level: "N4", exampleJa: "動物園で大きな象を見ました。", exampleVi: "Tôi đã thấy con voi lớn ở sở thú." },

  // た行
  { kanji: "卵", hiragana: "たまご", meaning: "trứng", level: "N5", exampleJa: "朝ご飯に卵焼きを作りました。", exampleVi: "Tôi làm trứng cuộn cho bữa sáng." },
  { kanji: "太陽", hiragana: "たいよう", meaning: "mặt trời", level: "N4", exampleJa: "太陽が東から昇ります。", exampleVi: "Mặt trời mọc ở hướng đông." },
  { kanji: "地図", hiragana: "ちず", meaning: "bản đồ", level: "N5", exampleJa: "スマホの地図を見ながら歩きます。", exampleVi: "Tôi vừa xem bản đồ điện thoại vừa đi." },
  { kanji: "力", hiragana: "ちから", meaning: "sức mạnh, năng lực", level: "N4", exampleJa: "みんなで力を合わせましょう。", exampleVi: "Hãy cùng nhau hợp sức nhé." },
  { kanji: "月", hiragana: "つき", meaning: "mặt trăng, tháng", level: "N5", exampleJa: "今夜は満月がとてもきれいです。", exampleVi: "Đêm nay trăng tròn thật đẹp." },
  { kanji: "机", hiragana: "つくえ", meaning: "cái bàn học", level: "N5", exampleJa: "机の上に本が三冊あります。", exampleVi: "Trên bàn có ba quyển sách." },
  { kanji: "手紙", hiragana: "てがみ", meaning: "bức thư", level: "N5", exampleJa: "母に誕生日のお祝い手紙を書きました。", exampleVi: "Tôi đã viết thư chúc mừng sinh nhật mẹ." },
  { kanji: "天気", hiragana: "てんき", meaning: "thời tiết", level: "N5", exampleJa: "明日はいい天気になりそうです。", exampleVi: "Ngày mai có vẻ thời tiết sẽ đẹp." },
  { kanji: "時計", hiragana: "とけい", meaning: "đồng hồ", level: "N5", exampleJa: "壁の時計が十時を指しています。", exampleVi: "Đồng hồ treo tường đang chỉ 10 giờ." },
  { kanji: "友達", hiragana: "ともだち", meaning: "bạn bè", level: "N5", exampleJa: "友達とカフェでおしゃべりしました。", exampleVi: "Tôi đã trò chuyện với bạn ở quán cà phê." },
  { kanji: "大学", hiragana: "だいがく", meaning: "đại học", level: "N5", exampleJa: "大学で経済学を勉強しています。", exampleVi: "Tôi đang học kinh tế ở đại học." },
  { kanji: "電車", hiragana: "でんしゃ", meaning: "tàu điện", level: "N5", exampleJa: "朝の電車はとても混んでいます。", exampleVi: "Tàu điện buổi sáng rất đông." },
  { kanji: "電話", hiragana: "でんわ", meaning: "điện thoại", level: "N5", exampleJa: "後で電話をかけますね。", exampleVi: "Lát nữa tôi sẽ gọi điện nhé." },
  { kanji: "動物", hiragana: "どうぶつ", meaning: "động vật", level: "N5", exampleJa: "動物の中で猫が一番好きです。", exampleVi: "Trong các loài động vật tôi thích mèo nhất." },
  { kanji: "努力", hiragana: "どりょく", meaning: "nỗ lực", level: "N3", exampleJa: "毎日の努力が結果につながります。", exampleVi: "Nỗ lực mỗi ngày sẽ dẫn tới kết quả." },

  // な行
  { kanji: "夏", hiragana: "なつ", meaning: "mùa hè", level: "N5", exampleJa: "日本の夏は蒸し暑いです。", exampleVi: "Mùa hè ở Nhật nóng ẩm." },
  { kanji: "名前", hiragana: "なまえ", meaning: "tên", level: "N5", exampleJa: "ここに名前を書いてください。", exampleVi: "Xin hãy viết tên vào đây." },
  { kanji: "虹", hiragana: "にじ", meaning: "cầu vồng", level: "N3", exampleJa: "雨上がりにきれいな虹が出ました。", exampleVi: "Sau cơn mưa một chiếc cầu vồng tuyệt đẹp xuất hiện." },
  { kanji: "日記", hiragana: "にっき", meaning: "nhật ký", level: "N4", exampleJa: "毎晩日本語で日記を書いています。", exampleVi: "Mỗi tối tôi viết nhật ký bằng tiếng Nhật." },
  { kanji: "荷物", hiragana: "にもつ", meaning: "hành lý", level: "N5", exampleJa: "重い荷物を運ぶのを手伝いました。", exampleVi: "Tôi đã giúp mang hành lý nặng." },
  { kanji: "布", hiragana: "ぬの", meaning: "vải", level: "N3", exampleJa: "柔らかい布でメガネを拭きます。", exampleVi: "Tôi lau kính bằng vải mềm." },
  { kanji: "猫", hiragana: "ねこ", meaning: "con mèo", level: "N5", exampleJa: "隣の家の猫が遊びに来ました。", exampleVi: "Con mèo nhà hàng xóm sang chơi." },
  { kanji: "熱", hiragana: "ねつ", meaning: "cơn sốt, nhiệt", level: "N4", exampleJa: "少し熱があるので早く寝ます。", exampleVi: "Tôi hơi sốt nên đi ngủ sớm." },
  { kanji: "飲み物", hiragana: "のみもの", meaning: "đồ uống", level: "N5", exampleJa: "冷たい飲み物を買ってきました。", exampleVi: "Tôi vừa mua đồ uống lạnh về." },
  { kanji: "ノート", hiragana: "のーと", meaning: "quyển vở", level: "N5", exampleJa: "新しいノートに単語をまとめました。", exampleVi: "Tôi tổng hợp từ vựng vào quyển vở mới." },

  // は行
  { kanji: "花", hiragana: "はな", meaning: "bông hoa", level: "N5", exampleJa: "部屋にきれいな花を飾りました。", exampleVi: "Tôi cắm hoa đẹp trang trí phòng." },
  { kanji: "春", hiragana: "はる", meaning: "mùa xuân", level: "N5", exampleJa: "春は暖かくて過ごしやすいです。", exampleVi: "Mùa xuân ấm áp và dễ chịu." },
  { kanji: "橋", hiragana: "はし", meaning: "cây cầu", level: "N5", exampleJa: "あの赤い橋を渡って右へ曲がります。", exampleVi: "Qua cây cầu đỏ kia rồi rẽ phải." },
  { kanji: "光", hiragana: "ひかり", meaning: "ánh sáng", level: "N4", exampleJa: "窓から朝の光が差し込みます。", exampleVi: "Ánh sáng buổi sáng rọi qua cửa sổ." },
  { kanji: "飛行機", hiragana: "ひこうき", meaning: "máy bay", level: "N5", exampleJa: "飛行機で東京へ行きました。", exampleVi: "Tôi đã đi Tokyo bằng máy bay." },
  { kanji: "秘密", hiragana: "ひみつ", meaning: "bí mật", level: "N3", exampleJa: "これは二人だけの秘密ですよ。", exampleVi: "Đây là bí mật của riêng hai chúng ta thôi nhé." },
  { kanji: "冬", hiragana: "ふゆ", meaning: "mùa đông", level: "N5", exampleJa: "冬は北海道でスキーをします。", exampleVi: "Mùa đông tôi đi trượt tuyết ở Hokkaido." },
  { kanji: "船", hiragana: "ふね", meaning: "con tàu, thuyền", level: "N4", exampleJa: "港に大きな船が停まっています。", exampleVi: "Có một con tàu lớn đang neo ở cảng." },
  { kanji: "部屋", hiragana: "へや", meaning: "căn phòng", level: "N5", exampleJa: "私の部屋は二階にあります。", exampleVi: "Phòng tôi ở tầng hai." },
  { kanji: "平和", hiragana: "へいわ", meaning: "hòa bình", level: "N3", exampleJa: "世界の平和を願っています。", exampleVi: "Tôi cầu mong hòa bình cho thế giới." },
  { kanji: "星", hiragana: "ほし", meaning: "ngôi sao", level: "N4", exampleJa: "夜空にたくさんの星が輝いています。", exampleVi: "Trên bầu trời đêm có rất nhiều ngôi sao lấp lánh." },
  { kanji: "ホテル", hiragana: "ほてる", meaning: "khách sạn", level: "N5", exampleJa: "駅の近くのホテルを予約しました。", exampleVi: "Tôi đã đặt khách sạn gần nhà ga." },
  { kanji: "場所", hiragana: "ばしょ", meaning: "địa điểm, nơi chốn", level: "N4", exampleJa: "待ち合わせの場所を決めましょう。", exampleVi: "Hãy quyết định địa điểm hẹn gặp nhé." },
  { kanji: "バナナ", hiragana: "ばなな", meaning: "quả chuối", level: "N5", exampleJa: "朝ご飯にバナナとヨーグルトを食べます。", exampleVi: "Bữa sáng tôi ăn chuối và sữa chua." },
  { kanji: "美術", hiragana: "びじゅつ", meaning: "mỹ thuật", level: "N4", exampleJa: "週末に美術館へ行きました。", exampleVi: "Cuối tuần tôi đã đi bảo tàng mỹ thuật." },
  { kanji: "文化", hiragana: "ぶんか", meaning: "văn hóa", level: "N4", exampleJa: "日本の伝統文化に興味があります。", exampleVi: "Tôi có hứng thú với văn hóa truyền thống Nhật Bản." },
  { kanji: "勉強", hiragana: "べんきょう", meaning: "việc học tập", level: "N5", exampleJa: "毎日少しずつ日本語を勉強します。", exampleVi: "Mỗi ngày tôi học tiếng Nhật từng chút một." },
  { kanji: "帽子", hiragana: "ぼうし", meaning: "cái mũ", level: "N5", exampleJa: "日差しが強いので帽子をかぶります。", exampleVi: "Nắng gắt nên tôi đội mũ." },
  { kanji: "ピアノ", hiragana: "ぴあの", meaning: "đàn piano", level: "N4", exampleJa: "子供のころピアノを習っていました。", exampleVi: "Hồi nhỏ tôi từng học đàn piano." },
  { kanji: "プール", hiragana: "ぷーる", meaning: "hồ bơi", level: "N5", exampleJa: "暑い日はプールで泳ぎたいです。", exampleVi: "Ngày nóng tôi muốn bơi ở hồ bơi." },
  { kanji: "ページ", hiragana: "ぺーじ", meaning: "trang sách", level: "N5", exampleJa: "教科書の十ページを開いてください。", exampleVi: "Hãy mở trang 10 sách giáo khoa." },
  { kanji: "ポケット", hiragana: "ぽけっと", meaning: "túi áo, túi quần", level: "N5", exampleJa: "コートのポケットに鍵がありました。", exampleVi: "Chìa khóa nằm trong túi áo khoác." },
  { kanji: "パーティー", hiragana: "ぱーてぃー", meaning: "bữa tiệc", level: "N5", exampleJa: "土曜日に歓迎パーティーを開きます。", exampleVi: "Thứ bảy chúng tôi tổ chức tiệc chào mừng." },

  // ま行
  { kanji: "窓", hiragana: "まど", meaning: "cửa sổ", level: "N5", exampleJa: "空気を入れ替えるために窓を開けました。", exampleVi: "Tôi mở cửa sổ để thay đổi không khí." },
  { kanji: "町", hiragana: "まち", meaning: "thị trấn, phố", level: "N5", exampleJa: "ここはとても静かな町です。", exampleVi: "Đây là một thị trấn rất yên tĩnh." },
  { kanji: "水", hiragana: "みず", meaning: "nước", level: "N5", exampleJa: "冷たい水をください。", exampleVi: "Cho tôi một ly nước lạnh." },
  { kanji: "道", hiragana: "みち", meaning: "con đường", level: "N5", exampleJa: "この道をまっすぐ行ってください。", exampleVi: "Xin hãy đi thẳng con đường này." },
  { kanji: "未来", hiragana: "みらい", meaning: "tương lai", level: "N3", exampleJa: "明るい未来を信じています。", exampleVi: "Tôi tin vào một tương lai tươi sáng." },
  { kanji: "虫", hiragana: "むし", meaning: "côn trùng", level: "N4", exampleJa: "夏になると森に虫が増えます。", exampleVi: "Mùa hè đến côn trùng trong rừng nhiều lên." },
  { kanji: "村", hiragana: "むら", meaning: "ngôi làng", level: "N4", exampleJa: "祖父は山の近くの小さな村に住んでいます。", exampleVi: "Ông tôi sống ở một ngôi làng nhỏ gần núi." },
  { kanji: "眼鏡", hiragana: "めがね", meaning: "mắt kính", level: "N5", exampleJa: "本を読むときは眼鏡をかけます。", exampleVi: "Khi đọc sách tôi đeo kính." },
  { kanji: "目標", hiragana: "もくひょう", meaning: "mục tiêu", level: "N3", exampleJa: "今年の目標はJLPTに合格することです。", exampleVi: "Mục tiêu năm nay là đỗ kỳ thi JLPT." },
  { kanji: "森", hiragana: "もり", meaning: "khu rừng", level: "N4", exampleJa: "朝の森を散歩するのは気持ちいいです。", exampleVi: "Đi dạo trong rừng buổi sáng thật dễ chịu." },

  // や行
  { kanji: "山", hiragana: "やま", meaning: "ngọn núi", level: "N5", exampleJa: "晴れた日には富士山が見えます。", exampleVi: "Ngày nắng đẹp có thể nhìn thấy núi Phú Sĩ." },
  { kanji: "野菜", hiragana: "やさい", meaning: "rau củ", level: "N5", exampleJa: "健康のために野菜をたくさん食べます。", exampleVi: "Vì sức khỏe tôi ăn nhiều rau củ." },
  { kanji: "夢", hiragana: "ゆめ", meaning: "giấc mơ, ước mơ", level: "N4", exampleJa: "私の夢は日本で働くことです。", exampleVi: "Ước mơ của tôi là làm việc tại Nhật." },
  { kanji: "雪", hiragana: "ゆき", meaning: "tuyết", level: "N5", exampleJa: "昨夜から雪が降り続いています。", exampleVi: "Từ đêm qua tuyết vẫn rơi liên tục." },
  { kanji: "夜", hiragana: "よる", meaning: "ban đêm", level: "N5", exampleJa: "夜はゆっくり本を読みます。", exampleVi: "Buổi tối tôi thong thả đọc sách." },
  { kanji: "予定", hiragana: "よてい", meaning: "dự định, lịch trình", level: "N4", exampleJa: "来週の予定を確認しましょう。", exampleVi: "Hãy kiểm tra lịch trình tuần sau nhé." },

  // Additional high-frequency words for rare & voiced/semi-voiced kana
  { kanji: "グラス", hiragana: "ぐらす", meaning: "ly thủy tinh", level: "N5", exampleJa: "冷たい水をグラスに注ぎます。", exampleVi: "Tôi rót nước lạnh vào ly thủy tinh." },
  { kanji: "グループ", hiragana: "ぐるーぷ", meaning: "nhóm", level: "N4", exampleJa: "三人のグループで発表します。", exampleVi: "Chúng tôi thuyết trình theo nhóm ba người." },
  { kanji: "座席", hiragana: "ざせき", meaning: "chỗ ngồi", level: "N3", exampleJa: "窓側の座席を予約しました。", exampleVi: "Tôi đã đặt chỗ ngồi cạnh cửa sổ." },
  { kanji: "残業", hiragana: "ざんぎょう", meaning: "làm thêm giờ", level: "N4", exampleJa: "今週は毎日残業があります。", exampleVi: "Tuần này ngày nào cũng phải làm thêm giờ." },
  { kanji: "図解", hiragana: "ずかい", meaning: "minh họa bằng sơ đồ", level: "N2", exampleJa: "図解付きの本は分かりやすいです。", exampleVi: "Sách có hình minh họa sơ đồ rất dễ hiểu." },
  { kanji: "贅沢", hiragana: "ぜいたく", meaning: "xa xỉ, sang trọng", level: "N3", exampleJa: "たまには少し贅沢な食事をします。", exampleVi: "Thỉnh thoảng tôi ăn một bữa hơi sang một chút." },
  { kanji: "ゼリー", hiragana: "ぜりー", meaning: "thạch rau câu", level: "N4", exampleJa: "食後にフルーツゼリーを食べました。", exampleVi: "Sau bữa ăn tôi ăn thạch trái cây." },
  { kanji: "臓器", hiragana: "ぞうき", meaning: "nội tạng, cơ quan", level: "N2", exampleJa: "健康診断で内臓の状態を調べます。", exampleVi: "Tôi kiểm tra tình trạng nội tạng khi khám sức khỏe." },
  { kanji: "増加", hiragana: "ぞうか", meaning: "sự gia tăng", level: "N3", exampleJa: "外国人観光客が増加しています。", exampleVi: "Khách du lịch nước ngoài đang tăng lên." },
  { kanji: "台所", hiragana: "だいどころ", meaning: "nhà bếp", level: "N5", exampleJa: "母は台所で晩ご飯を作っています。", exampleVi: "Mẹ tôi đang nấu bữa tối trong bếp." },
  { kanji: "大事", hiragana: "だいじ", meaning: "quan trọng, quý giá", level: "N4", exampleJa: "健康は何より大事です。", exampleVi: "Sức khỏe quan trọng hơn bất cứ điều gì." },
  { kanji: "ぬいぐるみ", hiragana: "ぬいぐるみ", meaning: "thú nhồi bông", level: "N4", exampleJa: "妹にくまのぬいぐるみをあげました。", exampleVi: "Tôi đã tặng em gái một chú gấu bông." },
  { kanji: "沼", hiragana: "ぬま", meaning: "đầm lầy", level: "N3", exampleJa: "山の奥に静かな沼があります。", exampleVi: "Sâu trong núi có một đầm nước yên tĩnh." },
  { kanji: "ぬり絵", hiragana: "ぬりえ", meaning: "tranh tô màu", level: "N4", exampleJa: "子供が楽しそうにぬり絵をしています。", exampleVi: "Đứa trẻ đang vui vẻ tô màu tranh." },
  { kanji: "ビール", hiragana: "びーる", meaning: "bia", level: "N5", exampleJa: "仕事終わりに冷たいビールを飲みます。", exampleVi: "Tan làm tôi uống một ly bia lạnh." },
  { kanji: "ビデオ", hiragana: "びでお", meaning: "video, băng hình", level: "N5", exampleJa: "旅行のビデオを家族で見ました。", exampleVi: "Tôi cùng gia đình xem video chuyến du lịch." },
  { kanji: "葡萄", hiragana: "ぶどう", meaning: "quả nho", level: "N4", exampleJa: "秋になると甘いぶどうが食べられます。", exampleVi: "Đến mùa thu có thể ăn nho ngọt." },
  { kanji: "部長", hiragana: "ぶちょう", meaning: "trưởng phòng", level: "N4", exampleJa: "部長にレポートを提出しました。", exampleVi: "Tôi đã nộp báo cáo cho trưởng phòng." },
  { kanji: "ベッド", hiragana: "べっど", meaning: "cái giường", level: "N5", exampleJa: "疲れたので早くベッドに入ります。", exampleVi: "Mệt rồi nên tôi lên giường ngủ sớm." },
  { kanji: "弁当", hiragana: "べんとう", meaning: "cơm hộp bento", level: "N5", exampleJa: "毎朝自分でお弁当を作ります。", exampleVi: "Mỗi sáng tôi tự làm cơm hộp." },
  { kanji: "ボール", hiragana: "ぼーる", meaning: "quả bóng", level: "N5", exampleJa: "公園でボールを蹴って遊びます。", exampleVi: "Tôi đá bóng chơi trong công viên." },
  { kanji: "貿易", hiragana: "ぼうえき", meaning: "thương mại, mậu dịch", level: "N4", exampleJa: "将来は貿易の仕事をしたいです。", exampleVi: "Tương lai tôi muốn làm việc trong ngành thương mại." },
  { kanji: "パンダ", hiragana: "ぱんだ", meaning: "gấu trúc", level: "N5", exampleJa: "動物園でかわいいパンダを見ました。", exampleVi: "Tôi đã thấy gấu trúc dễ thương ở sở thú." },
  { kanji: "パスタ", hiragana: "ぱすた", meaning: "mì Ý pasta", level: "N5", exampleJa: "昼ご飯にトマトパスタを食べました。", exampleVi: "Bữa trưa tôi ăn mì Ý sốt cà chua." },
  { kanji: "ピザ", hiragana: "ぴざ", meaning: "bánh pizza", level: "N5", exampleJa: "友達とピザを注文しました。", exampleVi: "Tôi đã đặt bánh pizza cùng bạn." },
  { kanji: "ピンク", hiragana: "ぴんく", meaning: "màu hồng", level: "N5", exampleJa: "桜の花は淡いピンク色です。", exampleVi: "Hoa anh đào có màu hồng nhạt." },
  { kanji: "プレゼント", hiragana: "ぷれぜんと", meaning: "món quà", level: "N5", exampleJa: "友達に誕生日プレゼントを贈りました。", exampleVi: "Tôi đã tặng quà sinh nhật cho bạn." },
  { kanji: "プロ", hiragana: "ぷろ", meaning: "chuyên nghiệp", level: "N4", exampleJa: "彼はプロのサッカー選手です。", exampleVi: "Anh ấy là cầu thủ bóng đá chuyên nghiệp." },
  { kanji: "ペット", hiragana: "ぺっと", meaning: "thú cưng", level: "N5", exampleJa: "アパートではペットを飼えません。", exampleVi: "Ở chung cư không được nuôi thú cưng." },
  { kanji: "ペンキ", hiragana: "ぺんき", meaning: "sơn tường", level: "N3", exampleJa: "白いペンキで壁を塗りました。", exampleVi: "Tôi sơn tường bằng sơn trắng." },
  { kanji: "ポスト", hiragana: "ぽすと", meaning: "hòm thư bưu điện", level: "N5", exampleJa: "角のポストに手紙を入れました。", exampleVi: "Tôi đã bỏ thư vào hòm thư ở góc phố." },
  { kanji: "ポスター", hiragana: "ぽすたー", meaning: "áp phích, poster", level: "N4", exampleJa: "部屋に映画のポスターを貼りました。", exampleVi: "Tôi dán poster phim trong phòng." },
  { kanji: "メニュー", hiragana: "めにゅー", meaning: "thực đơn", level: "N5", exampleJa: "すみません、メニューを見せてください。", exampleVi: "Xin lỗi, cho tôi xem thực đơn ạ." },
  { kanji: "メール", hiragana: "めーる", meaning: "thư điện tử (email)", level: "N5", exampleJa: "先生にメールで質問を送りました。", exampleVi: "Tôi đã gửi câu hỏi cho thầy qua email." },

  // ら行
  { kanji: "来週", hiragana: "らいしゅう", meaning: "tuần sau", level: "N5", exampleJa: "来週の火曜日にテストがあります。", exampleVi: "Thứ ba tuần sau có bài kiểm tra." },
  { kanji: "ラジオ", hiragana: "らじお", meaning: "đài radio", level: "N5", exampleJa: "毎朝ラジオでニュースを聞きます。", exampleVi: "Mỗi sáng tôi nghe tin tức trên radio." },
  { kanji: "来月", hiragana: "らいげつ", meaning: "tháng sau", level: "N5", exampleJa: "来月から新しい仕事を始めます。", exampleVi: "Tháng sau tôi bắt đầu công việc mới." },
  { kanji: "りんご", hiragana: "りんご", meaning: "quả táo", level: "N5", exampleJa: "赤いりんごを二つ買いました。", exampleVi: "Tôi đã mua hai quả táo đỏ." },
  { kanji: "料理", hiragana: "りょうり", meaning: "món ăn, nấu ăn", level: "N5", exampleJa: "休みの日に日本料理を作ります。", exampleVi: "Ngày nghỉ tôi nấu món ăn Nhật." },
  { kanji: "旅行", hiragana: "りょこう", meaning: "du lịch", level: "N5", exampleJa: "京都へ旅行に行きたいです。", exampleVi: "Tôi muốn đi du lịch Kyoto." },
  { kanji: "留守", hiragana: "るす", meaning: "vắng nhà", level: "N4", exampleJa: "電話しましたが留守でした。", exampleVi: "Tôi đã gọi điện nhưng không có ai ở nhà." },
  { kanji: "ルール", hiragana: "るーる", meaning: "quy tắc, luật lệ", level: "N4", exampleJa: "ゲームのルールをよく読んでください。", exampleVi: "Hãy đọc kỹ luật chơi nhé." },
  { kanji: "ルビー", hiragana: "るびー", meaning: "đá hồng ngọc (ruby)", level: "Phổ thông", exampleJa: "母にルビーの指輪を贈りました。", exampleVi: "Tôi đã tặng mẹ một chiếc nhẫn hồng ngọc." },
  { kanji: "ルーム", hiragana: "るーむ", meaning: "căn phòng (room)", level: "N5", exampleJa: "ホテルのルームキーを受け取りました。", exampleVi: "Tôi đã nhận chìa khóa phòng khách sạn." },
  { kanji: "ルート", hiragana: "るーと", meaning: "tuyến đường, lộ trình (route)", level: "N3", exampleJa: "渋滞を避けて別のルートで行きます。", exampleVi: "Tôi đi tuyến đường khác để tránh tắc đường." },
  { kanji: "ルーレット", hiragana: "るーれっと", meaning: "vòng quay roulette", level: "Phổ thông", exampleJa: "ルーレットを回して順番を決めます。", exampleVi: "Quay vòng roulette để quyết định thứ tự." },
  { kanji: "ループ", hiragana: "るーぷ", meaning: "vòng lặp (loop)", level: "N3", exampleJa: "好きな曲をループ再生しています。", exampleVi: "Tôi đang bật phát lặp lại bài hát yêu thích." },
  { kanji: "ルーター", hiragana: "るーたー", meaning: "bộ định tuyến Wi-Fi (router)", level: "Phổ thông", exampleJa: "Wi-Fiルーターを再起動しました。", exampleVi: "Tôi đã khởi động lại bộ phát Wi-Fi." },
  { kanji: "ルーズリーフ", hiragana: "るーずりーふ", meaning: "giấy rời (sổ còng)", level: "Phổ thông", exampleJa: "授業のメモをルーズリーフに書きます。", exampleVi: "Tôi ghi chép bài học vào giấy sổ còng." },
  { kanji: "ルージュ", hiragana: "るーじゅ", meaning: "son môi (rouge)", level: "Phổ thông", exampleJa: "新しい赤いルージュを買いました。", exampleVi: "Tôi đã mua một thỏi son đỏ mới." },
  { kanji: "類語", hiragana: "るいご", meaning: "từ đồng nghĩa", level: "N2", exampleJa: "辞書で類語を調べて表現を広げます。", exampleVi: "Tôi tra từ đồng nghĩa trong từ điển để mở rộng cách diễn đạt." },
  { kanji: "類似", hiragana: "るいじ", meaning: "sự tương tự, giống nhau", level: "N2", exampleJa: "二つの事件には類似点が多いです。", exampleVi: "Hai sự việc có nhiều điểm tương đồng." },
  { kanji: "累計", hiragana: "るいけい", meaning: "tổng cộng lũy kế", level: "N2", exampleJa: "この本の累計販売数は百万部を超えました。", exampleVi: "Tổng số bản bán ra lũy kế của cuốn sách vượt một triệu bản." },
  { kanji: "歴史", hiragana: "れきし", meaning: "lịch sử", level: "N4", exampleJa: "日本の歴史の本を読むのが好きです。", exampleVi: "Tôi thích đọc sách lịch sử Nhật Bản." },
  { kanji: "練習", hiragana: "れんしゅう", meaning: "luyện tập", level: "N5", exampleJa: "毎日会話の練習をしています。", exampleVi: "Mỗi ngày tôi đều luyện hội thoại." },
  { kanji: "冷蔵庫", hiragana: "れいぞうこ", meaning: "tủ lạnh", level: "N5", exampleJa: "冷蔵庫の中に牛乳が入っています。", exampleVi: "Trong tủ lạnh có sữa tươi." },
  { kanji: "廊下", hiragana: "ろうか", meaning: "hành lang", level: "N5", exampleJa: "学校の廊下を走らないでください。", exampleVi: "Đừng chạy ngoài hành lang trường học." },
  { kanji: "ロボット", hiragana: "ろぼっと", meaning: "người máy", level: "N4", exampleJa: "レストランでロボットが料理を運びます。", exampleVi: "Robot mang đồ ăn ra ở nhà hàng." },
  { kanji: "ロビー", hiragana: "ろびー", meaning: "sảnh chờ (lobby)", level: "N4", exampleJa: "ホテルのロビーで待ち合わせしましょう。", exampleVi: "Hãy hẹn gặp nhau ở sảnh khách sạn nhé." },

  // わ行
  { kanji: "若者", hiragana: "わかもの", meaning: "giới trẻ", level: "N3", exampleJa: "この音楽は若者に人気があります。", exampleVi: "Bản nhạc này rất nổi tiếng với giới trẻ." },
  { kanji: "話題", hiragana: "わだい", meaning: "chủ đề nói chuyện", level: "N3", exampleJa: "その映画は今とても話題です。", exampleVi: "Bộ phim đó hiện đang là chủ đề bàn tán sôi nổi." },
  { kanji: "和食", hiragana: "わしょく", meaning: "ẩm thực Nhật Bản", level: "N4", exampleJa: "健康のために和食をよく食べます。", exampleVi: "Vì sức khỏe tôi hay ăn đồ ăn Nhật." },
  { kanji: "私", hiragana: "わたし", meaning: "tôi", level: "N5", exampleJa: "私は日本語を勉強しています。", exampleVi: "Tôi đang học tiếng Nhật." },
];

const LEVEL_WEIGHT: Record<ShiritoriWordLevel, number> = {
  N5: 1,
  N4: 2,
  N3: 3,
  N2: 4,
  N1: 5,
  "Phổ thông": 2,
};

/**
 * Pick a clean, fun opening word from the curated bank for the chosen JLPT level.
 */
export function pickStarterWord(level: ShiritoriLevel): ShiritoriWordEntry {
  const exactMatches = SHIRITORI_WORD_BANK.filter(
    (w) => w.level === level && !endsWithN(w.hiragana)
  );
  if (exactMatches.length > 0) {
    return exactMatches[Math.floor(Math.random() * exactMatches.length)];
  }
  const maxWeight = LEVEL_WEIGHT[level];
  const eligible = SHIRITORI_WORD_BANK.filter(
    (w) => LEVEL_WEIGHT[w.level] <= maxWeight && !endsWithN(w.hiragana)
  );
  const pool = eligible.length > 0 ? eligible : SHIRITORI_WORD_BANK;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Find unused candidate words in the local curated bank matching required starting kana.
 */
export function findLocalCandidates(
  required: ShiritoriNextKanaInfo,
  usedReadings: Set<string>,
  level: ShiritoriLevel
): ShiritoriWordEntry[] {
  const maxWeight = LEVEL_WEIGHT[level];
  const allMatches = SHIRITORI_WORD_BANK.filter((w) => {
    const clean = extractPureKana(w.hiragana);
    if (!clean || usedReadings.has(clean) || endsWithN(clean)) return false;
    return matchesRequiredKana(clean, required);
  });

  // Prefer words at the exact selected level first, then at or below selected level
  const exactMatches = allMatches.filter((w) => w.level === level);
  if (exactMatches.length > 0) return exactMatches;

  const levelMatches = allMatches.filter((w) => LEVEL_WEIGHT[w.level] <= maxWeight);
  return levelMatches.length > 0 ? levelMatches : allMatches;
}

/**
 * Look up a user's input directly in the curated bank (by kanji or hiragana) for instant hit.
 */
export function findWordInLocalBank(input: string): ShiritoriWordEntry | undefined {
  const trimmed = input.trim();
  const hira = extractPureKana(trimmed);
  return SHIRITORI_WORD_BANK.find(
    (w) => w.kanji === trimmed || extractPureKana(w.hiragana) === hira
  );
}

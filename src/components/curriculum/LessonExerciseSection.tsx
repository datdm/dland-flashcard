"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { DetailedLesson } from "@/lib/repositories/types";
import { Vocabulary, GrammarPoint, getSpeechLangCode, getLanguageMetadata } from "@/types";

interface Props {
  lesson: DetailedLesson;
  isPassed: boolean;
  onPass: () => void;
  onResult?: (correct: number, total: number, passed: boolean) => void;
  passedReadingIds?: string[];
  onPassReadingPassage?: (exerciseIds: string[], totalReadingQuestions: number) => void;
  langCode?: string;
  exerciseFilter?: "all" | "non-reading" | "reading";
}

export interface DialogueLine {
  speaker: "A" | "B";
  textJa: string;
  textVi: string;
}

interface Question {
  id: number;
  exerciseId?: string;
  type: "vocab" | "grammar" | "particle" | "conjugation" | "reading";
  title: string;
  passageTitle?: string;
  passage?: string;
  passageTranslation?: string;
  prompt: string;
  dialogue?: DialogueLine[];
  options: string[];
  correctIndex: number;
  correctIndices?: number[];
  explanation: string;
  isOfficialMondai?: boolean;
}

interface ReadingPassageGroup {
  index: number;
  key: string;
  title: string;
  passage: string;
  passageTranslation?: string;
  questions: Question[];
}

export function generateVocabDialogue(v: Vocabulary, langCode: string = "ja"): DialogueLine[] {
  const meaning = (v.meaning || "").toLowerCase();
  const word = v.kanji || v.hiragana || "";
  const reading = v.hiragana || v.kanji || "";

  if (langCode === "ja") {
    // 1. Chào hỏi & Giao tiếp
    if (meaning.includes("cảm ơn") || reading.includes("ありがとう")) {
      return [
        { speaker: "A", textJa: "手伝ってくれて、本当にありがとうございます。", textVi: "Cảm ơn bạn rất nhiều vì đã giúp đỡ tôi." },
        { speaker: "B", textJa: "いいえ、どういたしまして。", textVi: "Không có chi, đừng bận tâm nhé." },
      ];
    }
    if (meaning.includes("xin lỗi") || reading.includes("すみません") || reading.includes("ごめん")) {
      return [
        { speaker: "A", textJa: "遅れてしまって、すみません！", textVi: "Tôi xin lỗi vì đã đến muộn!" },
        { speaker: "B", textJa: "大丈夫ですよ。気にしないでください。", textVi: "Không sao đâu, bạn đừng bận tâm." },
      ];
    }
    if (meaning.includes("chào buổi sáng") || reading.includes("おはよう")) {
      return [
        { speaker: "A", textJa: "田中さん、おはようございます！", textVi: "Chào buổi sáng anh Tanaka!" },
        { speaker: "B", textJa: "おはようございます。今日も頑張りましょう。", textVi: "Chào buổi sáng. Hôm nay chúng ta cùng cố gắng nhé." },
      ];
    }
    if (meaning.includes("tạm biệt") || reading.includes("さようなら") || reading.includes("じゃあ")) {
      return [
        { speaker: "A", textJa: "それでは、また明日！さようなら。", textVi: "Hẹn gặp lại vào ngày mai nhé! Tạm biệt." },
        { speaker: "B", textJa: "はい、また明日会いましょう。", textVi: "Vâng, hẹn ngày mai gặp lại." },
      ];
    }
    if (meaning.includes("chào") || reading.includes("こんにちは") || reading.includes("こんばんは")) {
      return [
        { speaker: "A", textJa: "みなさん、こんにちは！お元気ですか。", textVi: "Xin chào mọi người! Các bạn có khỏe không?" },
        { speaker: "B", textJa: "こんにちは！とても元気ですよ。", textVi: "Xin chào! Tôi rất khỏe ạ." },
      ];
    }

    // 2. Đại từ & Con người / Nghề nghiệp
    if (meaning === "tôi" || word === "私" || reading === "わたし") {
      return [
        { speaker: "A", textJa: "はじめまして、お名前は何ですか。", textVi: "Rất vui được gặp bạn, tên bạn là gì vậy?" },
        { speaker: "B", textJa: "私はナムです。ベトナムから来ました。", textVi: "Tôi là Nam. Tôi đến từ Việt Nam." },
      ];
    }
    if (meaning.includes("chúng tôi") || reading.includes("わたしたち")) {
      return [
        { speaker: "A", textJa: "皆さんは留学生ですか。", textVi: "Các bạn là du học sinh phải không?" },
        { speaker: "B", textJa: "はい、私たちは東京の大学で勉強しています。", textVi: "Vâng, chúng tôi đang học tại một trường đại học ở Tokyo." },
      ];
    }
    if ((meaning.includes("bạn") && !meaning.includes("bạn bè")) || word === "貴方" || reading === "あなた") {
      return [
        { speaker: "A", textJa: "あなたの趣味は何ですか。", textVi: "Sở thích của bạn là gì vậy?" },
        { speaker: "B", textJa: "私の趣味は音楽を聴くことです。", textVi: "Sở thích của tôi là nghe nhạc." },
      ];
    }
    if (meaning.includes("giáo viên") || meaning.includes("thầy") || meaning.includes("cô") || word === "先生" || word === "教師") {
      return [
        { speaker: "A", textJa: "あの方はどなたですか。", textVi: "Vị kia là ai thế ạ?" },
        { speaker: "B", textJa: "あの方は日本語の先生ですよ。", textVi: "Vị đó là giáo viên tiếng Nhật đấy." },
      ];
    }
    if (meaning.includes("học sinh") || meaning.includes("sinh viên") || word === "学生") {
      return [
        { speaker: "A", textJa: "マイクさんは学生ですか。", textVi: "Mike có phải là học sinh không?" },
        { speaker: "B", textJa: "はい、マイクさんはさくら大学の学生です。", textVi: "Vâng, Mike là sinh viên của trường đại học Sakura." },
      ];
    }
    if (meaning.includes("nhân viên") || meaning.includes("công ty") || word === "会社員" || word === "社員") {
      return [
        { speaker: "A", textJa: "お仕事は何をしていますか。", textVi: "Bạn đang làm nghề gì vậy?" },
        { speaker: "B", textJa: "私はIT会社の会社員です。", textVi: "Tôi là nhân viên của một công ty IT." },
      ];
    }
    if (meaning.includes("bác sĩ") || word === "医者") {
      return [
        { speaker: "A", textJa: "父の仕事は医者です。", textVi: "Công việc của bố tôi là bác sĩ." },
        { speaker: "B", textJa: "病院で働いているんですね。素晴らしいですね。", textVi: "Bác làm việc ở bệnh viện nhỉ. Thật tuyệt vời." },
      ];
    }
    if (meaning.includes("bạn bè") || meaning.includes("bạn thân") || word === "友達") {
      return [
        { speaker: "A", textJa: "昨日、誰と映画を見ましたか。", textVi: "Hôm qua bạn đã xem phim cùng ai vậy?" },
        { speaker: "B", textJa: "大学の友達と一緒に見ましたよ。", textVi: "Tôi đã xem cùng với bạn đại học đấy." },
      ];
    }
    if (meaning.includes("gia đình") || word === "家族") {
      return [
        { speaker: "A", textJa: "ご家族は何人ですか。", textVi: "Gia đình bạn có mấy người vậy?" },
        { speaker: "B", textJa: "家族は４人です。両親と妹がいます。", textVi: "Gia đình tôi có 4 người. Có bố mẹ và em gái." },
      ];
    }

    // 3. Địa điểm / Nơi chốn
    if ((meaning.includes("nhà") && !meaning.includes("nhà hàng") && !meaning.includes("nhà ga")) || word === "家" || word === "うち") {
      return [
        { speaker: "A", textJa: "週末はどこへ行きますか。", textVi: "Cuối tuần này bạn sẽ đi đâu?" },
        { speaker: "B", textJa: "どこへも行きません。家で休みます。", textVi: "Tôi không đi đâu cả. Tôi sẽ nghỉ ngơi ở nhà." },
      ];
    }
    if (meaning.includes("trường") || word === "学校" || word === "大学") {
      return [
        { speaker: "A", textJa: "毎朝、何時に学校へ行きますか。", textVi: "Mỗi sáng bạn đến trường lúc mấy giờ?" },
        { speaker: "B", textJa: "毎朝、８時に学校へ行きますよ。", textVi: "Mỗi sáng tôi đến trường lúc 8 giờ." },
      ];
    }
    if (meaning.includes("bệnh viện") || word === "病院") {
      return [
        { speaker: "A", textJa: "体調が悪そうですね。病院へ行きましたか。", textVi: "Trông bạn mệt mỏi thế. Bạn đã đi bệnh viện chưa?" },
        { speaker: "B", textJa: "はい、今朝近くの病院で診てもらいました。", textVi: "Có, sáng nay tôi đã khám ở bệnh viện gần nhà rồi." },
      ];
    }
    if (meaning.includes("ngân hàng") || word === "銀行") {
      return [
        { speaker: "A", textJa: "銀行は何時から何時までですか。", textVi: "Ngân hàng mở cửa từ mấy giờ đến mấy giờ vậy?" },
        { speaker: "B", textJa: "朝９時から午後３時までですよ。", textVi: "Từ 9 giờ sáng đến 3 giờ chiều đấy." },
      ];
    }
    if (meaning.includes("ga") || word === "駅") {
      return [
        { speaker: "A", textJa: "すみません、駅はどこですか。", textVi: "Xin lỗi, nhà ga ở đâu vậy ạ?" },
        { speaker: "B", textJa: "あそこを右に曲がると、駅がありますよ。", textVi: "Rẽ phải ở đằng kia là có nhà ga đấy." },
      ];
    }
    if (meaning.includes("nhật bản") || word === "日本") {
      return [
        { speaker: "A", textJa: "いつ日本へ来ましたか。", textVi: "Bạn đã đến Nhật Bản khi nào vậy?" },
        { speaker: "B", textJa: "去年の秋に日本へ来ました。", textVi: "Tôi đã đến Nhật Bản vào mùa thu năm ngoái." },
      ];
    }

    // 4. Đồ ăn & Đồ uống
    if ((meaning.includes("nước") && !meaning.includes("nước nào")) || word === "水" || reading === "みず") {
      return [
        { speaker: "A", textJa: "喉が渇きましたね。お水を飲みませんか。", textVi: "Khát nước quá nhỉ. Bạn có uống nước không?" },
        { speaker: "B", textJa: "ええ、冷たいお水を一杯お願いします。", textVi: "Vâng, cho tôi xin một cốc nước lạnh nhé." },
      ];
    }
    if (meaning.includes("trà") || word === "お茶" || word === "茶") {
      return [
        { speaker: "A", textJa: "日本のお茶をどうぞ。", textVi: "Xin mời bạn dùng trà Nhật Bản." },
        { speaker: "B", textJa: "ありがとうございます。いただきます。", textVi: "Cảm ơn bạn. Tôi xin phép thưởng thức." },
      ];
    }
    if (meaning.includes("cơm") || meaning.includes("bữa ăn") || word === "ご飯") {
      return [
        { speaker: "A", textJa: "もうお昼ご飯を食べましたか。", textVi: "Bạn đã ăn cơm trưa chưa?" },
        { speaker: "B", textJa: "はい、食堂で友達とご飯を食べました。", textVi: "Rồi, tôi đã ăn cơm cùng bạn ở nhà ăn." },
      ];
    }

    // 5. Đồ vật / Phương tiện
    if (meaning.includes("sách") || word === "本") {
      return [
        { speaker: "A", textJa: "これは何の教科書ですか。", textVi: "Đây là sách giáo khoa gì vậy?" },
        { speaker: "B", textJa: "これは日本語を勉強するための本です。", textVi: "Đây là cuốn sách dùng để học tiếng Nhật." },
      ];
    }
    if (meaning.includes("xe") || meaning.includes("ô tô") || word === "車" || word === "自動車") {
      return [
        { speaker: "A", textJa: "新しい車を買いましたか。", textVi: "Bạn đã mua xe ô tô mới à?" },
        { speaker: "B", textJa: "はい、先月白い車を買いましたよ。", textVi: "Vâng, tháng trước tôi đã mua một chiếc xe màu trắng." },
      ];
    }
    if (meaning.includes("điện thoại") || word === "電話" || word === "携帯") {
      return [
        { speaker: "A", textJa: "電話番号を教えてもらえますか。", textVi: "Bạn có thể cho tôi số điện thoại được không?" },
        { speaker: "B", textJa: "はい、私の携帯電話の番号はこれです。", textVi: "Vâng, số điện thoại di động của tôi là đây nhé." },
      ];
    }

    // 6. Thời gian
    if (meaning.includes("hôm nay") || word === "今日") {
      return [
        { speaker: "A", textJa: "今日は天気がとてもいいですね。", textVi: "Hôm nay thời tiết đẹp thật đấy nhỉ." },
        { speaker: "B", textJa: "そうですね。散歩に行きましょうか。", textVi: "Đúng thế thật. Chúng ta cùng đi dạo nhé?" },
      ];
    }
    if (meaning.includes("ngày mai") || word === "明日") {
      return [
        { speaker: "A", textJa: "明日は休みですか。", textVi: "Ngày mai bạn có được nghỉ không?" },
        { speaker: "B", textJa: "いいえ、明日も仕事があります。", textVi: "Không, ngày mai tôi vẫn có công việc." },
      ];
    }
    if (meaning.includes("giờ") || meaning.includes("thời gian") || word === "時間" || word === "時") {
      return [
        { speaker: "A", textJa: "今、何時ですか。", textVi: "Bây giờ là mấy giờ rồi?" },
        { speaker: "B", textJa: "ちょうど午後３時ですよ。", textVi: "Đúng 3 giờ chiều rồi đấy." },
      ];
    }

    // 7. Động từ thông dụng
    if (meaning.includes("ăn") || word.includes("食")) {
      return [
        { speaker: "A", textJa: "日本料理を食べたことがありますか。", textVi: "Bạn đã từng ăn món ăn Nhật Bản bao giờ chưa?" },
        { speaker: "B", textJa: "はい、寿司や天ぷらをよく食べますよ。", textVi: "Rồi, tôi rất hay ăn sushi và tempura đấy." },
      ];
    }
    if (meaning.includes("uống") || word.includes("飲")) {
      return [
        { speaker: "A", textJa: "何を飲みますか。", textVi: "Bạn sẽ uống gì thế?" },
        { speaker: "B", textJa: "冷たいコーヒーを飲みます。", textVi: "Tôi sẽ uống cà phê lạnh." },
      ];
    }
    if (meaning.includes("đi") || word.includes("行")) {
      return [
        { speaker: "A", textJa: "これからどこへ行きますか。", textVi: "Bây giờ bạn sẽ đi đâu?" },
        { speaker: "B", textJa: "スーパーへ買い物に行きます。", textVi: "Tôi sẽ đi siêu thị để mua đồ." },
      ];
    }
    if (meaning.includes("đến") || word.includes("来")) {
      return [
        { speaker: "A", textJa: "明日、パーティーに来ますか。", textVi: "Ngày mai bạn có đến bữa tiệc không?" },
        { speaker: "B", textJa: "はい、ぜひ行きますよ！楽しみにしています。", textVi: "Có, nhất định tôi sẽ đến! Rất mong chờ đấy." },
      ];
    }
    if (meaning.includes("học") || word.includes("勉") || word.includes("習")) {
      return [
        { speaker: "A", textJa: "毎日、日本語を勉強していますか。", textVi: "Mỗi ngày bạn đều học tiếng Nhật à?" },
        { speaker: "B", textJa: "はい、２時間くらい一生懸命勉強しています。", textVi: "Vâng, tôi chăm chỉ học khoảng 2 tiếng mỗi ngày." },
      ];
    }
    if (meaning.includes("mua") || word.includes("買")) {
      return [
        { speaker: "A", textJa: "そのカバンはどこで買いましたか。", textVi: "Chiếc cặp đó bạn đã mua ở đâu vậy?" },
        { speaker: "B", textJa: "デパートで買いました。とても使いやすいですよ。", textVi: "Tôi đã mua ở trung tâm thương mại. Dùng rất tiện đấy." },
      ];
    }

    // 8. Tính từ thông dụng
    if (meaning.includes("mới") || word.includes("新")) {
      return [
        { speaker: "A", textJa: "新しい部屋はどうですか。", textVi: "Căn phòng mới của bạn thế nào?" },
        { speaker: "B", textJa: "とても広くてきれいです。", textVi: "Rất là rộng rãi và sạch đẹp." },
      ];
    }
    if (meaning.includes("thích") || word.includes("好")) {
      return [
        { speaker: "A", textJa: "どんなスポーツが好きですか。", textVi: "Bạn thích môn thể thao nào?" },
        { speaker: "B", textJa: "サッカーを見るのが大好きです。", textVi: "Tôi rất thích xem bóng đá." },
      ];
    }
    if (meaning.includes("khó") || word.includes("難")) {
      return [
        { speaker: "A", textJa: "漢字の勉強は難しいですか。", textVi: "Việc học chữ Hán có khó không?" },
        { speaker: "B", textJa: "難しいですが、とても面白いですよ。", textVi: "Khó đấy, nhưng mà rất thú vị." },
      ];
    }

    // Universal Fallback for Japanese
    return [
      {
        speaker: "A",
        textJa: `会話の中で「${word}」という言葉はよく耳にしますね。`,
        textVi: `Trong các cuộc trò chuyện, chúng ta rất hay nghe thấy từ "${word}" (${v.meaning}) nhỉ.`,
      },
      {
        speaker: "B",
        textJa: `ええ、日常でとてもよく使われる大切な単語ですよ。`,
        textVi: `Đúng vậy, đó là một từ vựng rất quan trọng và thường gặp trong đời sống đấy.`,
      },
    ];
  } else if (langCode === "de") {
    const wLower = word.toLowerCase();
    if (wLower.includes("hallo") || wLower.includes("tag") || wLower.includes("morgen") || meaning.includes("xin chào") || meaning.includes("chào")) {
      return [
        { speaker: "A", textJa: "Hallo! Wie geht es Ihnen?", textVi: "Xin chào! Bạn có khỏe không?" },
        { speaker: "B", textJa: "Guten Tag! Mir geht es sehr gut, danke.", textVi: "Xin chào! Tôi rất khỏe, cảm ơn bạn." },
      ];
    }
    if (wLower.includes("danke") || meaning.includes("cảm ơn")) {
      return [
        { speaker: "A", textJa: "Vielen Dank für deine Hilfe!", textVi: "Cảm ơn bạn rất nhiều vì đã giúp đỡ!" },
        { speaker: "B", textJa: "Gern geschehen! Keine Ursache.", textVi: "Không có chi! Rất sẵn lòng." },
      ];
    }
    if (wLower.includes("bitte") || meaning.includes("làm ơn") || meaning.includes("xin mời")) {
      return [
        { speaker: "A", textJa: "Können Sie mir bitte helfen?", textVi: "Bạn có thể làm ơn giúp tôi được không?" },
        { speaker: "B", textJa: "Ja, natürlich. Sehr gerne!", textVi: "Vâng, tất nhiên rồi. Rất sẵn lòng!" },
      ];
    }
    if (wLower.includes("tschüss") || wLower.includes("wiedersehen") || meaning.includes("tạm biệt")) {
      return [
        { speaker: "A", textJa: "Auf Wiedersehen! Bis morgen.", textVi: "Tạm biệt! Hẹn gặp lại vào ngày mai." },
        { speaker: "B", textJa: "Tschüss! Einen schönen Tag noch.", textVi: "Tạm biệt! Chúc một ngày tốt lành nhé." },
      ];
    }
    if (wLower.includes("heißen") || wLower.includes("name") || meaning.includes("tên")) {
      return [
        { speaker: "A", textJa: "Wie heißen Sie?", textVi: "Bạn tên là gì vậy?" },
        { speaker: "B", textJa: "Ich heiße Anna. Freut mich!", textVi: "Tôi tên là Anna. Rất vui được gặp bạn!" },
      ];
    }
    if (wLower.includes("kommen") || meaning.includes("đến từ") || meaning.includes("quê")) {
      return [
        { speaker: "A", textJa: "Woher kommen Sie?", textVi: "Bạn đến từ đâu vậy?" },
        { speaker: "B", textJa: "Ich komme aus Vietnam.", textVi: "Tôi đến từ Việt Nam." },
      ];
    }
    if (wLower.includes("wohnen") || meaning.includes("sống") || meaning.includes("ở")) {
      return [
        { speaker: "A", textJa: "Wo wohnen Sie im Moment?", textVi: "Hiện tại bạn đang sống ở đâu?" },
        { speaker: "B", textJa: "Ich wohne in Berlin.", textVi: "Tôi đang sống ở Berlin." },
      ];
    }
    if (wLower.includes("deutsch") || meaning.includes("tiếng đức")) {
      return [
        { speaker: "A", textJa: "Lernen Sie Deutsch?", textVi: "Bạn đang học tiếng Đức à?" },
        { speaker: "B", textJa: "Ja, Deutsch ist sehr interessant!", textVi: "Vâng, tiếng Đức rất là thú vị!" },
      ];
    }

    return [
      {
        speaker: "A",
        textJa: `Wie verwendet man das Wort „${word}“ im Alltag?`,
        textVi: `Từ "${word}" (${v.meaning}) được dùng như thế nào trong đời sống?`,
      },
      {
        speaker: "B",
        textJa: `Das Wort „${word}“ ist sehr nützlich und bedeutet „${v.meaning}“.`,
        textVi: `Từ "${word}" rất hữu dụng và mang nghĩa là "${v.meaning}".`,
      },
    ];
  } else if (langCode === "en") {
    const wLower = word.toLowerCase();
    if (meaning.includes("xin chào") || meaning.includes("chào") || wLower.includes("hello") || wLower.includes("hi")) {
      return [
        { speaker: "A", textJa: "Hello, how are you today?", textVi: "Xin chào, hôm nay bạn thế nào?" },
        { speaker: "B", textJa: "I am doing well, thank you!", textVi: "Tôi khỏe, cảm ơn bạn nhé!" },
      ];
    }
    if (meaning.includes("cảm ơn") || wLower.includes("thank")) {
      return [
        { speaker: "A", textJa: "Thank you so much for your support!", textVi: "Cảm ơn bạn rất nhiều vì đã giúp đỡ!" },
        { speaker: "B", textJa: "You are very welcome!", textVi: "Không có chi, rất sẵn lòng!" },
      ];
    }
    return [
      {
        speaker: "A",
        textJa: `How do you use the word "${word}" in daily conversation?`,
        textVi: `Từ "${word}" (${v.meaning}) được dùng như thế nào trong giao tiếp hàng ngày?`,
      },
      {
        speaker: "B",
        textJa: `We often use "${word}" to talk about ${v.meaning}.`,
        textVi: `Chúng ta thường dùng "${word}" để diễn đạt về ${v.meaning}.`,
      },
    ];
  } else {
    return [
      {
        speaker: "A",
        textJa: `How is the word "${word}" used?`,
        textVi: `Từ "${word}" (${v.meaning}) được dùng như thế nào?`,
      },
      {
        speaker: "B",
        textJa: `It means "${v.meaning}".`,
        textVi: `Từ đó có nghĩa là "${v.meaning}".`,
      },
    ];
  }
}

function generateGrammarDialogue(g: GrammarPoint, langCode: string = "ja"): DialogueLine[] {
  const struct = g.structure || "";
  const meaning = g.meaning || "";

  if (langCode === "de") {
    if (g.examples && g.examples.length >= 1) {
      const ex = g.examples[0];
      return [
        {
          speaker: "A",
          textJa: `Können Sie mir ein natürliches Beispiel für „${struct}“ geben?`,
          textVi: `Bạn có thể cho tôi một ví dụ tự nhiên với cấu trúc ngữ pháp "${struct}" (${meaning}) không?`,
        },
        {
          speaker: "B",
          textJa: `Zum Beispiel: „${ex.sentence}“.`,
          textVi: `Ví dụ như câu: "${ex.sentence}" (${ex.meaning}).`,
        },
      ];
    }

    return [
      {
        speaker: "A",
        textJa: `Was bedeutet die Grammatikstruktur „${struct}“?`,
        textVi: `Cấu trúc ngữ pháp "${struct}" này có ý nghĩa gì vậy?`,
      },
      {
        speaker: "B",
        textJa: `„${struct}“ wird oft verwendet für: ${meaning}.`,
        textVi: `"${struct}" thường được dùng với ý nghĩa: ${meaning}.`,
      },
    ];
  }

  if (langCode === "en") {
    if (g.examples && g.examples.length >= 1) {
      const ex = g.examples[0];
      return [
        {
          speaker: "A",
          textJa: `Could you give me a natural example using "${struct}"?`,
          textVi: `Bạn có thể cho tôi một ví dụ tự nhiên dùng ngữ pháp "${struct}" (${meaning}) không?`,
        },
        {
          speaker: "B",
          textJa: `For example: "${ex.sentence}".`,
          textVi: `Ví dụ như câu: "${ex.sentence}" (${ex.meaning}).`,
        },
      ];
    }

    return [
      {
        speaker: "A",
        textJa: `What does the grammar structure "${struct}" mean?`,
        textVi: `Cấu trúc ngữ pháp "${struct}" này có ý nghĩa gì vậy?`,
      },
      {
        speaker: "B",
        textJa: `"${struct}" is commonly used to express: ${meaning}.`,
        textVi: `"${struct}" thường được dùng với ý nghĩa: ${meaning}.`,
      },
    ];
  }

  // Default: Japanese (ja)
  if (g.examples && g.examples.length >= 1) {
    const ex = g.examples[0];
    return [
      {
        speaker: "A",
        textJa: `文法「${struct}」を使った自然な例文を教えてください。`,
        textVi: `Hãy cho tôi một câu ví dụ tự nhiên dùng ngữ pháp "${struct}" (${meaning}) nhé.`,
      },
      {
        speaker: "B",
        textJa: `例えば、「${ex.sentence}」のように使いますよ。`,
        textVi: `Ví dụ như câu: "${ex.sentence}" (${ex.meaning}).`,
      },
    ];
  }

  return [
    {
      speaker: "A",
      textJa: `この文法「${struct}」はどういう意味ですか。`,
      textVi: `Cấu trúc ngữ pháp "${struct}" này có ý nghĩa gì vậy?`,
    },
    {
      speaker: "B",
      textJa: `「${struct}」は「${meaning}」という意味でよく使われます。`,
      textVi: `"${struct}" thường được dùng với ý nghĩa là "${meaning}".`,
    },
  ];
}

export default function LessonExerciseSection({
  lesson,
  isPassed,
  onPass,
  onResult,
  passedReadingIds = [],
  onPassReadingPassage,
  langCode = "ja",
  exerciseFilter = "all",
}: Props) {
  const langMeta = useMemo(() => getLanguageMetadata(langCode), [langCode]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number[]>>({});
  const [showTranslation, setShowTranslation] = useState<Record<number, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [score, setScore] = useState(0);

  // Per-passage states for Reading Comprehension (exerciseFilter === "reading")
  const [activePassageIdx, setActivePassageIdx] = useState(0);
  const [passageSubmitted, setPassageSubmitted] = useState<Record<string, boolean>>({});
  const [passageScores, setPassageScores] = useState<Record<string, number>>({});
  const [localPassedPassages, setLocalPassedPassages] = useState<Record<string, boolean>>({});

  const toggleTranslation = (qId: number) => {
    setShowTranslation((prev) => ({
      ...prev,
      [qId]: !prev[qId],
    }));
  };

  const playSpeech = (text: string) => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = getSpeechLangCode(langCode);
      utterance.rate = 0.9;
      window.speechSynthesis.speak(utterance);
    }
  };

  // Generate interactive exercise questions from official Mondai exercises (if available) or lesson vocab & grammar
  const generateQuestions = useCallback(() => {
    const rawOfficial = lesson.exercises || [];
    const officialExercises =
      exerciseFilter === "reading"
        ? rawOfficial.filter((ex) => ex.type === "reading")
        : exerciseFilter === "non-reading"
        ? rawOfficial.filter((ex) => ex.type !== "reading")
        : rawOfficial;
    if (officialExercises.length > 0 || exerciseFilter === "reading") {
      const mapped: Question[] = officialExercises.map((ex, idx) => {
        const hasMultiCorrect = Array.isArray(ex.correctIndices) && ex.correctIndices.length > 1;
        // Keep exact printed order for reading comprehension and multi-select questions
        if (ex.type === "reading" || hasMultiCorrect) {
          return {
            id: idx + 1,
            exerciseId: ex.id,
            type: ex.type,
            title: ex.title,
            passageTitle: ex.passageTitle,
            passage: ex.passage,
            passageTranslation: ex.passageTranslation,
            prompt: ex.prompt,
            options: ex.options,
            correctIndex: ex.correctIndex,
            correctIndices: hasMultiCorrect ? [...ex.correctIndices!].sort((a, b) => a - b) : undefined,
            explanation: ex.explanation,
            isOfficialMondai: true,
          };
        }
        // Shuffle options while preserving correctIndex
        const tagged = ex.options.map((text, i) => ({ text, isCorrect: i === ex.correctIndex }));
        const shuffled = [...tagged].sort(() => Math.random() - 0.5);
        const newCorrectIdx = shuffled.findIndex((o) => o.isCorrect);
        return {
          id: idx + 1,
          exerciseId: ex.id,
          type: ex.type,
          title: ex.title,
          passageTitle: ex.passageTitle,
          passage: ex.passage,
          passageTranslation: ex.passageTranslation,
          prompt: ex.prompt,
          options: shuffled.map((o) => o.text),
          correctIndex: newCorrectIdx >= 0 ? newCorrectIdx : 0,
          explanation: ex.explanation,
          isOfficialMondai: true,
        };
      });
      setQuestions(mapped);
      setSelectedAnswers({});
      setShowTranslation({});
      setSubmitted(false);
      setScore(0);
      setActivePassageIdx(0);
      setPassageSubmitted({});
      setPassageScores({});
      setLocalPassedPassages({});
      return;
    }

    const list: Question[] = [];
    const vocabs = lesson.vocabulary || [];
    const grammars = lesson.grammarPoints || [];

    let qId = 1;

    // 1. Generate Vocab questions
    vocabs.slice(0, 5).forEach((v, idx) => {
      const jp = v.kanji || v.hiragana || "";
      const meaning = v.meaning || "";

      // Distractors from other vocabs
      const distractors = vocabs
        .filter((item) => item.id !== v.id && item.meaning)
        .map((item) => item.meaning!)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);

      const defaultFallbacks = ["Trường học", "Cảm ơn", "Bạn bè", "Gia đình", "Thời gian"];
      while (distractors.length < 3) {
        const fb = defaultFallbacks[distractors.length];
        if (!distractors.includes(fb) && fb !== meaning) distractors.push(fb);
      }

      const options = [meaning, ...distractors].sort(() => Math.random() - 0.5);
      const correctIdx = options.indexOf(meaning);
      const dialogue = generateVocabDialogue(v, langCode);

      const readingPart = (langCode === "ja" && v.hiragana && v.hiragana !== jp) ? ` (${v.hiragana})` : "";
      list.push({
        id: qId++,
        type: "vocab",
        title: `Từ vựng ${idx + 1}`,
        prompt: `Nghĩa chính xác của từ "${jp}"${readingPart} là gì?`,
        dialogue,
        options,
        correctIndex: correctIdx,
        explanation: `Từ "${jp}" mang nghĩa là "${meaning}".`,
      });
    });

    // 2. Generate Grammar questions
    grammars.slice(0, 4).forEach((g, idx) => {
      const struct = g.structure || "";
      const meaning = g.meaning || "";

      const distractors = grammars
        .filter((item) => item.id !== g.id && item.meaning)
        .map((item) => item.meaning!)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);

      const defaultFallbacks = [
        "Diễn tả hành động đang diễn ra",
        "Dùng để giải thích lý do",
        "Biểu thị khả năng hoặc đề nghị",
        "Dùng để hỏi ý kiến người nghe"
      ];
      while (distractors.length < 3) {
        const fb = defaultFallbacks[distractors.length];
        if (!distractors.includes(fb) && fb !== meaning) distractors.push(fb);
      }

      const options = [meaning, ...distractors].sort(() => Math.random() - 0.5);
      const correctIdx = options.indexOf(meaning);
      const dialogue = generateGrammarDialogue(g, langCode);

      list.push({
        id: qId++,
        type: "grammar",
        title: `Ngữ pháp ${idx + 1}`,
        prompt: `Ý nghĩa và cách dùng của mẫu câu "${struct}" là gì?`,
        dialogue,
        options,
        correctIndex: correctIdx,
        explanation: `Cấu trúc "${struct}" được dùng để: ${meaning}.`,
      });
    });

    // Shuffle questions
    setQuestions(list.sort(() => Math.random() - 0.5));
    setSelectedAnswers({});
    setShowTranslation({});
    setSubmitted(false);
    setScore(0);
  }, [lesson, langCode, exerciseFilter]);

  useEffect(() => {
    generateQuestions();
  }, [generateQuestions]);

  const getExpectedIndices = (q: Question): number[] =>
    q.correctIndices && q.correctIndices.length > 0 ? q.correctIndices : [q.correctIndex];

  const isMultiSelectQuestion = (q: Question): boolean =>
    Boolean(q.correctIndices && q.correctIndices.length > 1);

  const isQuestionCorrect = (q: Question, selected: number[] = []): boolean => {
    const expected = getExpectedIndices(q);
    return selected.length === expected.length && expected.every((idx) => selected.includes(idx));
  };

  const handleSelectOption = (q: Question, optIdx: number, locked: boolean = submitted) => {
    if (locked) return;
    setSelectedAnswers((prev) => {
      if (isMultiSelectQuestion(q)) {
        const current = prev[q.id] || [];
        const next = current.includes(optIdx)
          ? current.filter((i) => i !== optIdx)
          : [...current, optIdx].sort((a, b) => a - b);
        return { ...prev, [q.id]: next };
      }
      return { ...prev, [q.id]: [optIdx] };
    });
  };

  const handleSubmit = () => {
    if (questions.length === 0) return;

    let correct = 0;
    questions.forEach((q) => {
      if (isQuestionCorrect(q, selectedAnswers[q.id] || [])) {
        correct++;
      }
    });

    setScore(correct);
    setSubmitted(true);

    const passed = correct === questions.length;
    if (onResult) {
      onResult(correct, questions.length, passed);
    }
    // Pass only when 100% of questions are answered correctly
    if (passed) {
      onPass();
    }
  };

  // Group consecutive reading questions sharing the same passage into independent reading items
  const readingPassages = useMemo<ReadingPassageGroup[]>(() => {
    if (exerciseFilter !== "reading") return [];
    const groups: ReadingPassageGroup[] = [];
    for (const q of questions) {
      const last = groups[groups.length - 1];
      if (last && q.passage && last.passage === q.passage) {
        last.questions.push(q);
      } else {
        const idx = groups.length;
        groups.push({
          index: idx,
          key: `passage-${idx}-${q.exerciseId || q.id}`,
          title: q.passageTitle || `Bài đọc ${idx + 1}`,
          passage: q.passage || "",
          passageTranslation: q.passageTranslation,
          questions: [q],
        });
      }
    }
    return groups;
  }, [exerciseFilter, questions]);

  const passedReadingSet = useMemo(() => new Set(passedReadingIds || []), [passedReadingIds]);

  const isPassageCompleted = useCallback(
    (p: ReadingPassageGroup): boolean => {
      if (isPassed || localPassedPassages[p.key]) return true;
      if (p.questions.length === 0) return false;
      return p.questions.every((q) => Boolean(q.exerciseId && passedReadingSet.has(q.exerciseId)));
    },
    [isPassed, localPassedPassages, passedReadingSet]
  );

  const handleSubmitPassage = (passage: ReadingPassageGroup) => {
    if (passage.questions.length === 0) return;

    let correct = 0;
    passage.questions.forEach((q) => {
      if (isQuestionCorrect(q, selectedAnswers[q.id] || [])) {
        correct++;
      }
    });

    setPassageScores((prev) => ({ ...prev, [passage.key]: correct }));
    setPassageSubmitted((prev) => ({ ...prev, [passage.key]: true }));

    const passedPassage = correct === passage.questions.length;
    if (passedPassage) {
      setLocalPassedPassages((prev) => ({ ...prev, [passage.key]: true }));
      const exerciseIds = passage.questions
        .map((q) => q.exerciseId)
        .filter((eid): eid is string => Boolean(eid));
      if (onPassReadingPassage && exerciseIds.length > 0) {
        onPassReadingPassage(exerciseIds, questions.length);
      } else if (onResult) {
        const completedQuestionsCount = readingPassages.reduce((acc, g) => {
          const done = g.key === passage.key || isPassageCompleted(g);
          return acc + (done ? g.questions.length : 0);
        }, 0);
        const allDone = completedQuestionsCount >= questions.length;
        onResult(completedQuestionsCount, questions.length, allDone);
        if (allDone) onPass();
      }
    }
  };

  const handleRetryPassage = (passage: ReadingPassageGroup) => {
    setSelectedAnswers((prev) => {
      const next = { ...prev };
      passage.questions.forEach((q) => {
        delete next[q.id];
      });
      return next;
    });
    setPassageSubmitted((prev) => ({ ...prev, [passage.key]: false }));
    setPassageScores((prev) => ({ ...prev, [passage.key]: 0 }));
  };

  if (questions.length === 0) {
    return (
      <div className="bg-white rounded-3xl p-8 border border-gray-100 text-center text-gray-400 text-xs">
        Bài học này không có câu hỏi bài tập tự động.
      </div>
    );
  }

  // =========================================================================
  // READING COMPREHENSION MODE: COMPLETE EACH PASSAGE INDEPENDENTLY
  // =========================================================================
  if (exerciseFilter === "reading" && readingPassages.length > 0) {
    const safeIdx = Math.min(activePassageIdx, readingPassages.length - 1);
    const activePassage = readingPassages[safeIdx];
    const completedPassagesCount = readingPassages.filter((p) => isPassageCompleted(p)).length;
    const allPassagesCompleted = isPassed || completedPassagesCount >= readingPassages.length;
    const passageProgressPct = Math.round((completedPassagesCount / readingPassages.length) * 100);

    const isActiveSubmitted = Boolean(passageSubmitted[activePassage.key]);
    const activeScore = passageScores[activePassage.key] || 0;
    const isActivePassScore =
      isActiveSubmitted && activeScore === activePassage.questions.length;
    const isActiveAlreadyCompleted = isPassageCompleted(activePassage);
    const activeAnsweredCount = activePassage.questions.filter(
      (q) => (selectedAnswers[q.id]?.length || 0) > 0
    ).length;

    const nextUncompletedIdx = readingPassages.findIndex(
      (p, idx) => idx !== safeIdx && !isPassageCompleted(p)
    );
    const nextPassageTargetIdx =
      safeIdx + 1 < readingPassages.length
        ? safeIdx + 1
        : nextUncompletedIdx >= 0
        ? nextUncompletedIdx
        : null;

    const passageTranslationKey = activePassage.questions[0]?.id ?? activePassage.index;

    return (
      <div className="space-y-5 max-w-4xl mx-auto">
        {/* Reading Banner */}
        <div className="rounded-3xl p-5 sm:p-6 text-white shadow-xl bg-gradient-to-r from-emerald-950 via-teal-900 to-slate-900 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/20 border border-emerald-300/60 text-emerald-100">
                📖 LUYỆN ĐỌC HIỂU (DOKKAI)
              </span>
              <h2 className="text-xl font-black mt-2">Bài Đọc Hiểu & Câu Hỏi</h2>
              <p className="text-xs text-gray-300 mt-1 max-w-xl leading-relaxed">
                Hoàn thành riêng từng bài đọc bên dưới (trả lời đúng <strong>100%</strong> câu hỏi của mỗi bài). Đạt đủ{" "}
                <strong>{readingPassages.length}/{readingPassages.length} bài đọc</strong> để hoàn thành phần Đọc hiểu.
              </p>
            </div>

            <div className="shrink-0 text-left sm:text-right">
              {allPassagesCompleted ? (
                <span className="px-4 py-2 bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 rounded-2xl font-black text-xs inline-flex items-center gap-1.5 shadow-md">
                  ✓ ĐÃ ĐẠT ĐỌC HIỂU ({completedPassagesCount}/{readingPassages.length})
                </span>
              ) : (
                <span className="px-4 py-2 bg-amber-500/20 border border-amber-400/40 text-amber-300 rounded-2xl font-black text-xs inline-flex items-center gap-1.5 tabular-nums">
                  ⏳ {completedPassagesCount}/{readingPassages.length} BÀI ĐÃ ĐẠT
                </span>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-100/90 tabular-nums">
              <span>Tiến độ hoàn thành bài đọc</span>
              <span>
                {completedPassagesCount}/{readingPassages.length} bài ({passageProgressPct}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-emerald-400 rounded-full transition-all duration-300"
                style={{ width: `${passageProgressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Independent Reading Passage Selector */}
        <div className="bg-white rounded-3xl p-4 sm:p-5 border border-[#EAECEF] shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#111827]">
              Chọn bài đọc ({readingPassages.length} bài riêng biệt)
            </span>
            <span className="text-[11px] font-semibold text-[#6B7280] tabular-nums">
              Đã hoàn thành {completedPassagesCount}/{readingPassages.length}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {readingPassages.map((p, idx) => {
              const done = isPassageCompleted(p);
              const isSelected = idx === safeIdx;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setActivePassageIdx(idx)}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                    isSelected
                      ? "bg-emerald-50 border-emerald-500 ring-2 ring-emerald-200/80"
                      : done
                      ? "bg-emerald-50/40 border-emerald-200/80 hover:border-emerald-400"
                      : "bg-[#FAFAFB] border-[#EAECEF] hover:border-emerald-300 hover:bg-white"
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-black shrink-0 ${
                      done
                        ? "bg-emerald-600 text-white"
                        : isSelected
                        ? "bg-emerald-800 text-white"
                        : "bg-white border border-[#E5E7EB] text-[#4B5563]"
                    }`}
                  >
                    {done ? "✓" : idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`text-xs font-extrabold truncate ${
                          isSelected ? "text-emerald-950" : "text-[#111827]"
                        }`}
                      >
                        Bài đọc {idx + 1}
                      </span>
                      <span className="text-[10px] font-bold text-[#6B7280] shrink-0 tabular-nums">
                        {p.questions.length} câu
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6B7280] truncate mt-0.5">{p.title}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Reading Passage Card */}
        <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-3xl p-5 sm:p-6 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2 flex-wrap border-b border-emerald-200/60 pb-3">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-lg bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider shrink-0">
                Bài đọc {safeIdx + 1}/{readingPassages.length}
              </span>
              <span className="text-xs sm:text-sm font-black text-emerald-950 tracking-wide">
                {activePassage.title}
              </span>
              {isActiveAlreadyCompleted ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-extrabold shrink-0">
                  ✓ Đã hoàn thành
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold shrink-0">
                  Chưa hoàn thành
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {activePassage.passage && (
                <button
                  type="button"
                  onClick={() => playSpeech(activePassage.passage)}
                  className="px-2.5 py-1 rounded-xl bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  title="Nghe bài đọc"
                >
                  <span>🔊</span>
                  <span>Nghe</span>
                </button>
              )}
              {activePassage.passageTranslation && (
                <button
                  type="button"
                  onClick={() => toggleTranslation(passageTranslationKey)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border ${
                    showTranslation[passageTranslationKey]
                      ? "bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800"
                      : "bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                  }`}
                >
                  <span>{showTranslation[passageTranslationKey] ? "🇯🇵" : "🌐"}</span>
                  <span>
                    {showTranslation[passageTranslationKey] ? "Xem bản gốc" : "Dịch tiếng Việt"}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="text-sm sm:text-[15px] text-gray-900 leading-relaxed whitespace-pre-line font-medium bg-white/85 rounded-2xl p-4 sm:p-5 border border-emerald-100 font-jp">
            {showTranslation[passageTranslationKey] && activePassage.passageTranslation
              ? activePassage.passageTranslation
              : activePassage.passage}
          </div>
        </div>

        {/* Per-Passage Result Banner (when THIS passage has been submitted) */}
        {isActiveSubmitted && (
          <div
            className={`p-5 sm:p-6 rounded-3xl border shadow-sm space-y-3 text-center ${
              isActivePassScore
                ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                : "bg-rose-50 border-rose-200 text-rose-950"
            }`}
          >
            <div className="text-3xl">{isActivePassScore ? "🎉" : "⚠️"}</div>
            <h3 className="text-base sm:text-lg font-black">
              {isActivePassScore
                ? `Hoàn thành Bài đọc ${safeIdx + 1}!`
                : `Chưa đạt Bài đọc ${safeIdx + 1}`}
            </h3>
            <p className="text-xs font-medium leading-relaxed">
              Bạn trả lời đúng{" "}
              <strong className="text-sm font-black">
                {activeScore} / {activePassage.questions.length}
              </strong>{" "}
              câu.{" "}
              {isActivePassScore
                ? allPassagesCompleted
                  ? "Bạn đã hoàn thành tất cả các bài đọc trong phần Đọc hiểu này!"
                  : `Bài đọc ${safeIdx + 1} đã được lưu hoàn thành. Hãy tiếp tục hoàn thành các bài đọc còn lại.`
                : `Cần trả lời đúng 100% (${activePassage.questions.length}/${activePassage.questions.length} câu) để hoàn thành bài đọc này.`}
            </p>
            <div className="pt-1 flex flex-wrap justify-center gap-2.5">
              {isActivePassScore && nextPassageTargetIdx !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setActivePassageIdx(nextPassageTargetIdx);
                    if (typeof window !== "undefined") {
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }
                  }}
                  className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs rounded-xl shadow-sm transition-colors cursor-pointer"
                >
                  Sang Bài đọc {nextPassageTargetIdx + 1} →
                </button>
              )}
              <button
                type="button"
                onClick={() => handleRetryPassage(activePassage)}
                className={`px-5 py-2.5 font-extrabold text-xs rounded-xl transition-colors cursor-pointer ${
                  isActivePassScore
                    ? "bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300"
                    : "bg-[#C81E45] hover:bg-[#A61738] text-white shadow-sm"
                }`}
              >
                🔄 Làm lại bài đọc này
              </button>
            </div>
          </div>
        )}

        {/* Questions belonging ONLY to the active reading passage */}
        <div className="space-y-4">
          {activePassage.questions.map((q, qIdx) => {
            const selectedOpts = selectedAnswers[q.id] || [];
            const isMulti = isMultiSelectQuestion(q);
            const expectedIndices = getExpectedIndices(q);
            const questionCorrect = isQuestionCorrect(q, selectedOpts);

            return (
              <div
                key={q.id}
                className="bg-white rounded-3xl p-5 sm:p-6 border border-gray-100 shadow-2xs space-y-4"
              >
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Câu {qIdx + 1} • {q.title}
                    </span>
                    {isMulti && (
                      <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                        Chọn {expectedIndices.length} đáp án đúng
                      </span>
                    )}
                  </div>

                  {isActiveSubmitted && (
                    <span
                      className={`text-xs font-black ${
                        questionCorrect ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {questionCorrect ? "✓ Đúng" : "✕ Sai"}
                    </span>
                  )}
                </div>

                <div className="flex items-start justify-between gap-3">
                  <h4 className="text-sm font-extrabold text-gray-900 leading-relaxed whitespace-pre-line flex-1">
                    {q.prompt}
                  </h4>
                  <button
                    type="button"
                    onClick={() => playSpeech(q.prompt.replace(/（\s*___\s*）/g, "、"))}
                    className="w-8 h-8 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] flex items-center justify-center text-xs transition-colors border border-[#FBD5DC] shrink-0 cursor-pointer"
                    title="Nghe câu hỏi"
                  >
                    🔊
                  </button>
                </div>

                {/* Answer Choices */}
                <div className="grid grid-cols-1 gap-2.5">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = selectedOpts.includes(optIdx);
                    const isCorrect = expectedIndices.includes(optIdx);

                    let style =
                      "bg-gray-50/60 border-gray-150 text-gray-800 hover:bg-[#FFF1F3]/40 hover:border-[#FBD5DC] cursor-pointer";

                    if (isActiveSubmitted) {
                      if (isCorrect) {
                        style =
                          "bg-emerald-50 border-emerald-400 text-emerald-950 font-bold ring-2 ring-emerald-200";
                      } else if (isSelected) {
                        style =
                          "bg-rose-50 border-rose-400 text-rose-950 font-bold ring-2 ring-rose-200";
                      } else {
                        style = "bg-gray-50 border-gray-100 text-gray-400 opacity-60";
                      }
                    } else if (isSelected) {
                      style =
                        "bg-[#FFF1F3] border-[#C81E45] text-[#881337] font-bold ring-2 ring-[#FBD5DC]";
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        disabled={isActiveSubmitted}
                        onClick={() => handleSelectOption(q, optIdx, isActiveSubmitted)}
                        className={`p-3.5 rounded-2xl border text-left text-xs transition-all flex items-center justify-between gap-2 ${style}`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-[10px] shrink-0 ${
                              isMulti && isSelected && !isActiveSubmitted
                                ? "bg-[#C81E45] text-white"
                                : "bg-black/5"
                            }`}
                          >
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                          <span className="font-semibold leading-relaxed">{opt}</span>
                        </div>
                        {isActiveSubmitted && isCorrect && (
                          <span className="text-emerald-600 font-black shrink-0">✓</span>
                        )}
                        {isActiveSubmitted && isSelected && !isCorrect && (
                          <span className="text-rose-600 font-black shrink-0">✕</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Explanation on submit */}
                {isActiveSubmitted && (
                  <div className="pt-2 text-xs text-gray-600 bg-gray-50 p-3.5 rounded-2xl border border-gray-100 leading-relaxed whitespace-pre-line">
                    <span className="font-bold text-[#C81E45]">💡 Giải thích:</span> {q.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Per-Passage Submit Button */}
        {!isActiveSubmitted && (
          <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span className="text-xs text-gray-500 font-medium">
              Bài đọc {safeIdx + 1}: Đã chọn{" "}
              <strong className="text-[#C81E45] font-extrabold">
                {activeAnsweredCount} / {activePassage.questions.length}
              </strong>{" "}
              câu
            </span>

            <button
              type="button"
              onClick={() => handleSubmitPassage(activePassage)}
              className="px-7 py-3 bg-gradient-to-r from-emerald-700 to-teal-700 hover:opacity-95 text-white font-black text-xs rounded-2xl shadow-md transition-all cursor-pointer"
            >
              ✓ Kiểm tra Bài đọc {safeIdx + 1}
            </button>
          </div>
        )}

        {/* Prev / Next Passage Navigation */}
        {readingPassages.length > 1 && (
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={safeIdx === 0}
              onClick={() => {
                setActivePassageIdx(Math.max(0, safeIdx - 1));
                if (typeof window !== "undefined") {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
              className="px-4 py-2 rounded-xl bg-white border border-[#EAECEF] text-xs font-bold text-[#374151] hover:border-emerald-300 hover:text-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              ← Bài đọc trước
            </button>

            <span className="text-xs font-bold text-[#6B7280] tabular-nums">
              Bài đọc {safeIdx + 1} / {readingPassages.length}
            </span>

            <button
              type="button"
              disabled={safeIdx >= readingPassages.length - 1}
              onClick={() => {
                setActivePassageIdx(Math.min(readingPassages.length - 1, safeIdx + 1));
                if (typeof window !== "undefined") {
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }
              }}
              className="px-4 py-2 rounded-xl bg-white border border-[#EAECEF] text-xs font-bold text-[#374151] hover:border-emerald-300 hover:text-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              Bài đọc tiếp theo →
            </button>
          </div>
        )}
      </div>
    );
  }

  const answeredCount = questions.filter((q) => (selectedAnswers[q.id]?.length || 0) > 0).length;
  const isAllAnswered = answeredCount === questions.length;
  const passPercentage = Math.round((score / questions.length) * 100);
  const isPassScore = questions.length > 0 && score === questions.length;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Exercise Banner */}
      <div className={`rounded-3xl p-6 text-white shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
        exerciseFilter === "reading"
          ? "bg-gradient-to-r from-emerald-950 via-teal-900 to-slate-900"
          : "bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900"
      }`}>
        <div>
          <span className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${
            exerciseFilter === "reading"
              ? "bg-emerald-500/20 border border-emerald-300/60 text-emerald-100"
              : "bg-[#C81E45]/20 border border-[#FBD5DC] text-[#FFE4E8]"
          }`}>
            {exerciseFilter === "reading"
              ? "📖 LUYỆN ĐỌC HIỂU (DOKKAI)"
              : "✏️ BÀI TẬP BẮT BUỘC HOÀN THÀNH BÀI HỌC"}
          </span>
          <h2 className="text-xl font-black mt-2">
            {exerciseFilter === "reading" ? "Bài Đọc Hiểu & Câu Hỏi" : "Bài Tập Tổng Hợp Bài Học"}
          </h2>
          <p className="text-xs text-gray-300 mt-1 max-w-xl">
            {exerciseFilter === "reading" ? (
              <>
                Đọc kỹ từng đoạn văn (có thể bấm <strong>Nghe</strong> hoặc <strong>Dịch tiếng Việt</strong>) và trả lời đúng <strong>100%</strong> ({questions.length}/{questions.length} câu) để hoàn thành phần Đọc hiểu.
              </>
            ) : (
              <>
                Hoàn thành chính xác <strong>100%</strong> ({questions.length}/{questions.length} câu) các câu hỏi kiểm tra từ vựng & ngữ pháp bên dưới để đạt điều kiện Bài tập.
              </>
            )}
          </p>
        </div>

        <div className="shrink-0 text-right">
          {isPassed ? (
            <span className="px-4 py-2 bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 rounded-2xl font-black text-xs inline-flex items-center gap-1.5 shadow-md">
              {exerciseFilter === "reading" ? "✓ ĐÃ ĐẠT ĐỌC HIỂU" : "✓ ĐÃ PASS BÀI TẬP"}
            </span>
          ) : (
            <span className="px-4 py-2 bg-amber-500/20 border border-amber-400/40 text-amber-300 rounded-2xl font-black text-xs inline-flex items-center gap-1.5">
              ⏳ CHƯA ĐẠT (Cần Pass)
            </span>
          )}
        </div>
      </div>

      {/* Submitted Result Summary */}
      {submitted && (
        <div className={`p-6 rounded-3xl border shadow-md space-y-3 text-center ${
          isPassScore ? "bg-emerald-50 border-emerald-200 text-emerald-950" : "bg-rose-50 border-rose-200 text-rose-950"
        }`}>
          <div className="text-4xl">{isPassScore ? "🎉" : "⚠️"}</div>
          <h3 className="text-lg font-black">
            {isPassScore ? "Chúc Mừng! Bạn Đã Đạt Bài Tập!" : "Chưa Đạt Điểm Yêu Cầu!"}
          </h3>
          <p className="text-xs font-medium">
            Bạn đã trả lời đúng <strong className="text-sm font-black">{score} / {questions.length}</strong> câu ({passPercentage}%).
            {isPassScore
              ? " Điều kiện Bài tập của bài học này đã được ghi nhận hoàn thành!"
              : ` Cần làm đúng 100% (${questions.length}/${questions.length} câu) để Đạt. Vui lòng xem lại các câu sai và thử làm lại.`}
          </p>

          <div className="pt-2 flex justify-center gap-3">
            <button
              onClick={generateQuestions}
              className="px-5 py-2.5 bg-[#C81E45] hover:bg-[#A61738] text-white font-extrabold text-xs rounded-xl shadow-md transition-all"
            >
              🔄 Làm lại bài tập
            </button>
          </div>
        </div>
      )}

      {/* Questions List */}
      <div className="space-y-4">
        {questions.map((q, idx) => {
          const selectedOpts = selectedAnswers[q.id] || [];
          const isAnswered = selectedOpts.length > 0;
          const isMulti = isMultiSelectQuestion(q);
          const expectedIndices = getExpectedIndices(q);
          const questionCorrect = isQuestionCorrect(q, selectedOpts);
          const prevPassage = idx > 0 ? questions[idx - 1].passage : undefined;
          const showFullPassage = Boolean(q.passage && q.passage !== prevPassage);
          const isSharedPassage = Boolean(q.passage && q.passage === prevPassage);

          return (
            <div key={q.id} className="space-y-3">
              {/* Reading Comprehension Passage Card (shown once per shared passage) */}
              {showFullPassage && q.passage && (
                <div className="bg-emerald-50/50 border border-emerald-200/80 rounded-3xl p-5 sm:p-6 space-y-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap border-b border-emerald-200/60 pb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base">📄</span>
                      <span className="text-xs font-black text-emerald-900 tracking-wide truncate">
                        {q.passageTitle || "Bài đọc hiểu"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => playSpeech(q.passage!)}
                        className="px-2.5 py-1 rounded-xl bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                        title="Nghe bài đọc"
                      >
                        <span>🔊</span>
                        <span>Nghe</span>
                      </button>
                      {q.passageTranslation && (
                        <button
                          type="button"
                          onClick={() => toggleTranslation(q.id)}
                          className={`px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border ${
                            showTranslation[q.id]
                              ? "bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800"
                              : "bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                          }`}
                        >
                          <span>{showTranslation[q.id] ? "🇯🇵" : "🌐"}</span>
                          <span>{showTranslation[q.id] ? "Xem bản gốc" : "Dịch tiếng Việt"}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-sm sm:text-[15px] text-gray-900 leading-relaxed whitespace-pre-line font-medium bg-white/80 rounded-2xl p-4 border border-emerald-100">
                    {showTranslation[q.id] && q.passageTranslation ? q.passageTranslation : q.passage}
                  </div>
                </div>
              )}

              <div className="bg-white rounded-3xl p-6 border border-gray-100 shadow-2xs space-y-4">
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase ${
                    q.type === "reading"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC]"
                  }`}>
                    Câu {idx + 1} • {q.title}
                  </span>
                  {isMulti && (
                    <span className="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                      Chọn {expectedIndices.length} đáp án đúng
                    </span>
                  )}
                  {isSharedPassage && (
                    <span className="text-[11px] font-semibold text-emerald-700">
                      ↑ Dựa vào bài đọc phía trên
                    </span>
                  )}
                </div>

                {submitted && (
                  <span className={`text-xs font-black ${
                    questionCorrect ? "text-emerald-600" : "text-rose-600"
                  }`}>
                    {questionCorrect ? "✓ Đúng" : "✕ Sai"}
                  </span>
                )}
              </div>

              <div className="flex items-start justify-between gap-3">
                <h4 className="text-sm font-extrabold text-gray-900 leading-relaxed whitespace-pre-line flex-1">
                  {q.prompt}
                </h4>
                {q.isOfficialMondai && (
                  <button
                    type="button"
                    onClick={() => playSpeech(q.prompt.replace(/（\s*___\s*）/g, "、"))}
                    className="w-8 h-8 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] flex items-center justify-center text-xs transition-colors border border-[#FBD5DC] shrink-0 cursor-pointer"
                    title="Nghe câu hỏi"
                  >
                    🔊
                  </button>
                )}
              </div>

              {/* Dialogue Box (A & B with translation toggle button) */}
              {q.dialogue && q.dialogue.length > 0 && (
                <div className="bg-slate-50/90 border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 space-y-2.5 shadow-3xs">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200/60 pb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs">💬</span>
                      <span className="text-[11px] font-black text-slate-700 uppercase tracking-wider">
                        Đoạn hội thoại mẫu (A & B)
                      </span>
                    </div>

                    {/* Switch Target Language / Vietnamese button */}
                    <button
                      type="button"
                      onClick={() => toggleTranslation(q.id)}
                      className={`px-3 py-1 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-3xs border ${
                        showTranslation[q.id]
                          ? "bg-[#C81E45] text-white border-[#C81E45] hover:bg-[#A61738]"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-[#FFF1F3] hover:text-[#C81E45] hover:border-[#FBD5DC]"
                      }`}
                      title={`Bấm để chuyển đổi giữa ${langMeta.name} và Tiếng Việt`}
                    >
                      <span>{showTranslation[q.id] ? langMeta.flag : "🌐"}</span>
                      <span>{showTranslation[q.id] ? langMeta.name : "Dịch"}</span>
                    </button>
                  </div>

                  {/* Lines A and B */}
                  <div className="space-y-2 pt-0.5">
                    {q.dialogue.map((line, lIdx) => (
                      <div key={lIdx} className="flex items-start gap-2.5">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center font-black text-[11px] shrink-0 shadow-2xs mt-0.5 ${
                            line.speaker === "A"
                              ? "bg-blue-600 text-white"
                              : "bg-emerald-600 text-white"
                          }`}
                        >
                          {line.speaker}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">
                            {showTranslation[q.id] ? line.textVi : line.textJa}
                          </p>
                        </div>
                        {/* Audio speech button */}
                        {!showTranslation[q.id] && (
                          <button
                            type="button"
                            onClick={() => playSpeech(line.textJa)}
                            className="text-xs text-slate-400 hover:text-[#C81E45] p-1 rounded-lg hover:bg-white transition-colors cursor-pointer shrink-0"
                            title="Nghe phát âm câu này"
                          >
                            🔊
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Answer Choices (supports 2..N options & multi-select) */}
              <div className={q.type === "reading" ? "grid grid-cols-1 gap-2.5" : "grid grid-cols-1 sm:grid-cols-2 gap-2.5"}>
                {q.options.map((opt, optIdx) => {
                  const isSelected = selectedOpts.includes(optIdx);
                  const isCorrect = expectedIndices.includes(optIdx);

                  let style = "bg-gray-50/60 border-gray-150 text-gray-800 hover:bg-[#FFF1F3]/40 hover:border-[#FBD5DC] cursor-pointer";

                  if (submitted) {
                    if (isCorrect) {
                      style = "bg-emerald-50 border-emerald-400 text-emerald-950 font-bold ring-2 ring-emerald-200";
                    } else if (isSelected) {
                      style = "bg-rose-50 border-rose-400 text-rose-950 font-bold ring-2 ring-rose-200";
                    } else {
                      style = "bg-gray-50 border-gray-100 text-gray-400 opacity-60";
                    }
                  } else if (isSelected) {
                    style = "bg-[#FFF1F3] border-[#C81E45] text-[#881337] font-bold ring-2 ring-[#FBD5DC]";
                  }

                  return (
                    <button
                      key={optIdx}
                      disabled={submitted}
                      onClick={() => handleSelectOption(q, optIdx)}
                      className={`p-3.5 rounded-2xl border text-left text-xs transition-all flex items-center justify-between gap-2 ${style}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-[10px] shrink-0 ${
                          isMulti && isSelected && !submitted
                            ? "bg-[#C81E45] text-white"
                            : "bg-black/5"
                        }`}>
                          {String.fromCharCode(65 + optIdx)}
                        </span>
                        <span className={q.type === "reading" ? "font-semibold leading-relaxed" : "font-semibold truncate"}>{opt}</span>
                      </div>
                      {submitted && isCorrect && <span className="text-emerald-600 font-black shrink-0">✓</span>}
                      {submitted && isSelected && !isCorrect && <span className="text-rose-600 font-black shrink-0">✕</span>}
                    </button>
                  );
                })}
              </div>

              {/* Explanation on submit */}
              {submitted && (
                <div className="pt-2 text-xs text-gray-600 bg-gray-50 p-3 rounded-2xl border border-gray-100 leading-relaxed">
                  <span className="font-bold text-[#C81E45]">💡 Giải thích:</span> {q.explanation}
                </div>
              )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Submit Button */}
      {!submitted && (
        <div className="bg-white rounded-3xl p-5 border border-gray-100 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <span className="text-xs text-gray-500 font-medium">
            Đã trả lời <strong className="text-[#C81E45] font-extrabold">{answeredCount} / {questions.length}</strong> câu
          </span>

          <button
            type="button"
            onClick={() => {
              handleSubmit();
              if (typeof window !== "undefined") {
                window.scrollTo({ top: 0, behavior: "smooth" });
              }
            }}
            className="px-8 py-3 bg-gradient-to-r from-[#C81E45] to-[#A61738] text-white font-black text-xs rounded-2xl shadow-md shadow-[#FBD5DC]/50 hover:opacity-95 transition-all cursor-pointer"
          >
            🚀 Nộp Bài Tập & Tính Điểm
          </button>
        </div>
      )}
    </div>
  );
}

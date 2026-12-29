import {
  ICurriculumRepository,
  IVocabularyRepository,
  IGrammarRepository,
  IKanjiRepository,
  CurriculumLevelGroup,
  CurriculumBook,
  DetailedLesson,
  KanjiItem,
  JLPTLevel
} from "./types";
import { Vocabulary, GrammarPoint } from "@/types";

const LEVEL_FILES: Record<string, string> = {
  N5: "/data/n5-curriculum.json",
  N4: "/data/n4-curriculum.json",
};

function getActiveLanguageCode(): string {
  if (typeof window !== "undefined") {
    const saved = localStorage.getItem("dland_target_language");
    if (saved) return JSON.parse(saved);
  }
  return "ja";
}

// Client-side in-memory cache + in-flight deduplication for static /data/*.json files
const jsonDataCache = new Map<string, unknown>();
const jsonInFlightRequests = new Map<string, Promise<unknown>>();
const curriculumsCache = new Map<string, CurriculumLevelGroup[]>();
const curriculumsInFlight = new Map<string, Promise<CurriculumLevelGroup[]>>();

export async function fetchStaticJson<T>(url: string): Promise<T | null> {
  if (typeof window !== "undefined") {
    if (jsonDataCache.has(url)) {
      return jsonDataCache.get(url) as T;
    }
    const existing = jsonInFlightRequests.get(url);
    if (existing) {
      return existing as Promise<T | null>;
    }

    const request = (async (): Promise<T | null> => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const parsed = (await res.json()) as T;
        jsonDataCache.set(url, parsed);
        return parsed;
      } catch (error) {
        console.error(`Error loading JSON data from ${url}:`, error);
        return null;
      } finally {
        jsonInFlightRequests.delete(url);
      }
    })();

    jsonInFlightRequests.set(url, request);
    return request;
  }

  try {
    const fs = require("fs");
    const path = require("path");
    const filePath = path.join(process.cwd(), "public", url);
    if (!fs.existsSync(filePath)) return null;
    const fileData = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(fileData) as T;
  } catch (error) {
    console.error(`Error loading JSON data from ${url}:`, error);
    return null;
  }
}

async function fetchJsonData<T>(url: string): Promise<T | null> {
  return fetchStaticJson<T>(url);
}

export class JsonCurriculumRepository implements ICurriculumRepository {
  async getCurriculums(lang?: string): Promise<CurriculumLevelGroup[]> {
    const requestedLang = lang || getActiveLanguageCode();
    if (requestedLang !== "ja" && requestedLang !== "en" && requestedLang !== "de") {
      return [];
    }

    if (typeof window !== "undefined") {
      const cached = curriculumsCache.get(requestedLang);
      if (cached) return cached;
      const inFlight = curriculumsInFlight.get(requestedLang);
      if (inFlight) return inFlight;

      const promise = this.loadCurriculumsByLang(requestedLang)
        .then((result) => {
          curriculumsCache.set(requestedLang, result);
          return result;
        })
        .finally(() => {
          curriculumsInFlight.delete(requestedLang);
        });
      curriculumsInFlight.set(requestedLang, promise);
      return promise;
    }

    return this.loadCurriculumsByLang(requestedLang);
  }

  private async loadCurriculumsByLang(langCode: string): Promise<CurriculumLevelGroup[]> {
    const groups: CurriculumLevelGroup[] = [];

    if (langCode === "en") {
      type EnCurriculumFile = {
        level?: string;
        title?: string;
        description?: string;
        lessons?: DetailedLesson[];
      };

      const [evuData, evuPreIntData, evuUpperData, evuAdvData] = await Promise.all([
        fetchJsonData<EnCurriculumFile>("/data/en-vocab-in-use-elementary.json"),
        fetchJsonData<EnCurriculumFile>("/data/en-vocab-in-use-pre-intermediate.json"),
        fetchJsonData<EnCurriculumFile>("/data/en-vocab-in-use-upper-intermediate.json"),
        fetchJsonData<EnCurriculumFile>("/data/en-vocab-in-use-advanced.json"),
      ]);

      const evuLessons: DetailedLesson[] = Array.isArray(evuData?.lessons) ? evuData!.lessons : [];
      const evuTotalVocab = evuLessons.reduce((sum, l) => sum + (l.vocabulary?.length || 0), 0);

      const evuPreIntLessons: DetailedLesson[] = Array.isArray(evuPreIntData?.lessons)
        ? evuPreIntData!.lessons
        : [];
      const evuPreIntTotalVocab = evuPreIntLessons.reduce(
        (sum, l) => sum + (l.vocabulary?.length || 0),
        0
      );

      const evuUpperLessons: DetailedLesson[] = Array.isArray(evuUpperData?.lessons)
        ? evuUpperData!.lessons
        : [];
      const evuUpperTotalVocab = evuUpperLessons.reduce(
        (sum, l) => sum + (l.vocabulary?.length || 0),
        0
      );

      const evuAdvLessons: DetailedLesson[] = Array.isArray(evuAdvData?.lessons)
        ? evuAdvData!.lessons
        : [];
      const evuAdvTotalVocab = evuAdvLessons.reduce(
        (sum, l) => sum + (l.vocabulary?.length || 0),
        0
      );

      const books: CurriculumBook[] = [
        {
          id: "en-vocab-in-use-elementary",
          name: "English Vocabulary in Use: Elementary (3rd Ed.)",
          level: "A1–A2",
          publisher: "Cambridge University Press",
          tag: "Từ vựng A1–A2",
          icon: "🇬🇧",
          description:
            evuData?.description ||
            "Trọn bộ 60 Unit giáo trình từ vựng Tiếng Anh Cambridge Elementary (A1–A2) kèm phiên âm IPA chuẩn và nghĩa tiếng Việt.",
          totalLessons: evuLessons.length,
          totalVocab: evuTotalVocab,
          totalGrammar: 0,
          totalKanji: 0,
          lessons: evuLessons,
          status: evuLessons.length > 0 ? "completed" : "updating",
        },
        {
          id: "en-vocab-in-use-pre-intermediate",
          name: "English Vocabulary in Use: Pre-intermediate & Intermediate (4th Ed.)",
          level: "B1",
          publisher: "Cambridge University Press",
          tag: "Từ vựng B1",
          icon: "📗",
          description:
            evuPreIntData?.description ||
            "Trọn bộ 100 Unit giáo trình từ vựng Tiếng Anh Cambridge Pre-intermediate & Intermediate (B1) kèm phiên âm IPA chuẩn và nghĩa tiếng Việt.",
          totalLessons: evuPreIntLessons.length,
          totalVocab: evuPreIntTotalVocab,
          totalGrammar: 0,
          totalKanji: 0,
          lessons: evuPreIntLessons,
          status: evuPreIntLessons.length > 0 ? "completed" : "updating",
        },
        {
          id: "en-vocab-in-use-upper-intermediate",
          name: "English Vocabulary in Use: Upper-Intermediate (4th Ed.)",
          level: "B2",
          publisher: "Cambridge University Press",
          tag: "Từ vựng B2",
          icon: "📙",
          description:
            evuUpperData?.description ||
            "Trọn bộ 101 Unit giáo trình từ vựng Tiếng Anh Cambridge Upper-Intermediate (B2) kèm phiên âm IPA chuẩn và nghĩa tiếng Việt.",
          totalLessons: evuUpperLessons.length,
          totalVocab: evuUpperTotalVocab,
          totalGrammar: 0,
          totalKanji: 0,
          lessons: evuUpperLessons,
          status: evuUpperLessons.length > 0 ? "completed" : "updating",
        },
        {
          id: "en-vocab-in-use-advanced",
          name: "English Vocabulary in Use: Advanced (3rd Ed.)",
          level: "C1–C2",
          publisher: "Cambridge University Press",
          tag: "Từ vựng C1–C2",
          icon: "📕",
          description:
            evuAdvData?.description ||
            "Trọn bộ 101 Unit giáo trình từ vựng Tiếng Anh Cambridge Advanced (C1–C2) kèm phiên âm IPA chuẩn và nghĩa tiếng Việt.",
          totalLessons: evuAdvLessons.length,
          totalVocab: evuAdvTotalVocab,
          totalGrammar: 0,
          totalKanji: 0,
          lessons: evuAdvLessons,
          status: evuAdvLessons.length > 0 ? "completed" : "updating",
        },
        {
          id: "en-ielts-52w",
          name: "Lộ Trình IELTS 7.0 (52 Tuần)",
          level: "IELTS",
          publisher: "Cambridge & IELTS Official",
          tag: "Lộ trình 52 Tuần",
          icon: "🏆",
          description: "Chương trình luyện thi IELTS 7.0 toàn diện 4 giai đoạn trong 12 tháng (52 tuần).",
          totalLessons: 0,
          totalVocab: 0,
          totalGrammar: 0,
          totalKanji: 0,
          lessons: [],
          status: "updating"
        },
        {
          id: "en-mindset-ielts",
          name: "Mindset for IELTS (Foundation ➔ Band 7.5)",
          level: "IELTS",
          publisher: "Cambridge University Press",
          tag: "Cambridge Official",
          icon: "📘",
          description: "Bộ giáo trình chuẩn Cambridge rèn luyện 4 kỹ năng Nghe - Nói - Đọc - Viết theo từng Band điểm.",
          totalLessons: 0,
          totalVocab: 0,
          totalGrammar: 0,
          totalKanji: 0,
          lessons: [],
          status: "updating"
        },
        {
          id: "en-cambridge-vocab",
          name: "Cambridge Grammar & Vocabulary for IELTS",
          level: "IELTS",
          publisher: "Cambridge University Press",
          tag: "Từ vựng & Ngữ pháp",
          icon: "📖",
          description: "25 chuyên đề ngữ pháp và từ vựng trọng tâm thường xuất hiện nhất trong bài thi IELTS Academic.",
          totalLessons: 0,
          totalVocab: 0,
          totalGrammar: 0,
          totalKanji: 0,
          lessons: [],
          status: "updating"
        }
      ];

      groups.push({
        level: "N5",
        title: "Giáo trình Tiếng Anh (A1–C2 & IELTS)",
        description: "Trọn bộ giáo trình Tiếng Anh chuẩn Cambridge từ Sơ cấp (A1–A2), Trung cấp (B1–B2), Cao cấp (C1–C2) đến luyện thi IELTS 7.0.",
        totalLessons: evuLessons.length + evuPreIntLessons.length + evuUpperLessons.length + evuAdvLessons.length,
        totalVocab: evuTotalVocab + evuPreIntTotalVocab + evuUpperTotalVocab + evuAdvTotalVocab,
        totalGrammar: 0,
        totalKanji: 0,
        books,
        lessons: [...evuLessons, ...evuPreIntLessons, ...evuUpperLessons, ...evuAdvLessons]
      });
      return groups;
    }

    if (langCode === "de") {
      const books: CurriculumBook[] = [
        {
          id: "de-netzwerk-a1",
          name: "Netzwerk Neu A1",
          level: "A1",
          publisher: "Klett Sprachen",
          tag: "Chuẩn Goethe/Telc",
          icon: "🇩🇪",
          description: "Giáo trình Tiếng Đức sơ cấp A1 chuẩn khung tham chiếu Châu Âu CEFR và kỳ thi Goethe-Zertifikat A1.",
          totalLessons: 0,
          totalVocab: 0,
          totalGrammar: 0,
          totalKanji: 0,
          lessons: [],
          status: "updating"
        },
        {
          id: "de-schritte-a1",
          name: "Schritte International Neu A1",
          level: "A1",
          publisher: "Hueber Verlag",
          tag: "Giao tiếp đời sống",
          icon: "📙",
          description: "Phương pháp học tiếng Đức thực hành qua các câu chuyện ảnh và tình huống sinh hoạt hàng ngày tại Đức.",
          totalLessons: 0,
          totalVocab: 0,
          totalGrammar: 0,
          totalKanji: 0,
          lessons: [],
          status: "updating"
        },
        {
          id: "de-aspekte-b1",
          name: "Aspekte Neu B1-B2",
          level: "B1-B2",
          publisher: "Klett Sprachen",
          tag: "Trung cấp B1-B2",
          icon: "📗",
          description: "Tiếng Đức trung cấp chuyên sâu phục vụ du học, làm việc và định cư tại CHLB Đức.",
          totalLessons: 0,
          totalVocab: 0,
          totalGrammar: 0,
          totalKanji: 0,
          lessons: [],
          status: "updating"
        }
      ];

      groups.push({
        level: "N5",
        title: "Giáo trình Tiếng Đức (A1–B2)",
        description: "Nội dung giáo trình Tiếng Đức đang được biên soạn chuẩn theo sách gốc và sẽ sớm ra mắt.",
        totalLessons: 0,
        totalVocab: 0,
        totalGrammar: 0,
        totalKanji: 0,
        books,
        lessons: []
      });
      return groups;
    }

    // Default Japanese N5 -> N1
    const levels: JLPTLevel[] = ["N5", "N4", "N3", "N2", "N1"];

    for (const level of levels) {
      if (level === "N1") {
        groups.push({
          level: "N1",
          title: "N1 - Cao cấp (JLPT N1)",
          description: "Chương trình giáo trình JLPT N1 cao cấp đang được chuẩn hóa và biên soạn nội dung.",
          totalLessons: 0,
          totalVocab: 0,
          totalGrammar: 0,
          totalKanji: 0,
          books: [],
          lessons: []
        });
        continue;
      }

      if (level === "N3") {
        const [mimiN3Data, souN3GoiData, souN3BunpouData, souN3DokkaiData, souN3KanjiData] = await Promise.all([
          fetchJsonData<{ lessons: DetailedLesson[] }>("/data/n3-mimi-kara-oboeru.json"),
          fetchJsonData<{ lessons: DetailedLesson[] }>("/data/n3-soumatome-goi.json"),
          fetchJsonData<{ lessons: DetailedLesson[] }>("/data/n3-soumatome-bunpou.json"),
          fetchJsonData<{ lessons: DetailedLesson[] }>("/data/n3-soumatome-dokkai.json"),
          fetchJsonData<{ lessons: DetailedLesson[] }>("/data/n3-soumatome-kanji.json"),
        ]);
        const mimiN3Lessons = mimiN3Data?.lessons || [];
        const mimiN3Vocab = mimiN3Lessons.reduce((acc, l) => acc + (l.vocabulary?.length || 0), 0);
        const mimiN3Grammar = mimiN3Lessons.reduce((acc, l) => acc + (l.grammarPoints?.length || 0), 0);
        const mimiN3Kanji = mimiN3Lessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

        const souN3GoiLessons = souN3GoiData?.lessons || [];
        const souN3GoiVocab = souN3GoiLessons.reduce((acc, l) => acc + (l.vocabulary?.length || 0), 0);
        const souN3GoiGrammar = souN3GoiLessons.reduce((acc, l) => acc + (l.grammarPoints?.length || 0), 0);
        const souN3GoiKanji = souN3GoiLessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

        const souN3Lessons = souN3BunpouData?.lessons || [];
        const souN3Vocab = souN3Lessons.reduce((acc, l) => acc + (l.vocabulary?.length || 0), 0);
        const souN3Grammar = souN3Lessons.reduce((acc, l) => acc + (l.grammarPoints?.length || 0), 0);
        const souN3Kanji = souN3Lessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

        const souN3DokkaiLessons = souN3DokkaiData?.lessons || [];
        const souN3DokkaiVocab = souN3DokkaiLessons.reduce((acc, l) => acc + (l.vocabulary?.length || 0), 0);
        const souN3DokkaiGrammar = souN3DokkaiLessons.reduce((acc, l) => acc + (l.grammarPoints?.length || 0), 0);
        const souN3DokkaiKanji = souN3DokkaiLessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

        const souN3KanjiLessons = souN3KanjiData?.lessons || [];
        const souN3KanjiVocab = souN3KanjiLessons.reduce((acc, l) => acc + (l.vocabulary?.length || 0), 0);
        const souN3KanjiGrammar = souN3KanjiLessons.reduce((acc, l) => acc + (l.grammarPoints?.length || 0), 0);
        const souN3KanjiTotal = souN3KanjiLessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

        const n3Books: CurriculumBook[] = [
          {
            id: "n3-mimikara",
            name: "Mimi Kara Oboeru N3 (Từ vựng & Bài tập)",
            level: "N3",
            publisher: "ALC Press",
            tag: "Từ vựng & Bài tập",
            icon: "🎧",
            description: "Trọn bộ 12 Unit giáo trình Mimi Kara Oboeru N3 Goi gồm 880 từ vựng trọng tâm JLPT N3 dịch nghĩa tiếng Việt và 238 câu bài tập luyện tập.",
            totalLessons: mimiN3Lessons.length,
            totalVocab: mimiN3Vocab,
            totalGrammar: mimiN3Grammar,
            totalKanji: mimiN3Kanji,
            lessons: mimiN3Lessons,
            status: mimiN3Lessons.length > 0 ? "completed" : "updating"
          },
          {
            id: "n3-soumatome-goi",
            name: "Nihongo Soumatome N3 (Từ vựng Goi)",
            level: "N3",
            publisher: "ASK Publishing",
            tag: "Từ vựng 6 tuần",
            icon: "📗",
            description: "Trọn bộ 6 tuần (42 ngày: 36 bài từ vựng theo chủ đề + 6 bài 実戦問題 tổng kết tuần) giáo trình Nihongo Soumatome N3 Goi gồm 1.153 từ vựng chuẩn sách gốc và 438 câu bài tập luyện tập.",
            totalLessons: souN3GoiLessons.length,
            totalVocab: souN3GoiVocab,
            totalGrammar: souN3GoiGrammar,
            totalKanji: souN3GoiKanji,
            lessons: souN3GoiLessons,
            status: souN3GoiLessons.length > 0 ? "completed" : "updating",
            seriesId: "n3-soumatome",
            seriesName: "Bộ giáo trình Nihongo Soumatome N3",
            seriesIcon: "📚",
            seriesDescription: "Trọn bộ 4 quyển Nihongo Soumatome N3 theo lộ trình 6 tuần: Từ vựng (Goi), Ngữ pháp (Bunpou), Đọc hiểu (Dokkai) và Hán tự (Kanji) chuẩn sách gốc.",
            skillLabel: "Từ vựng"
          },
          {
            id: "n3-soumatome-bunpou",
            name: "Nihongo Soumatome N3 (Ngữ pháp Bunpou)",
            level: "N3",
            publisher: "ASK Publishing",
            tag: "Ngữ pháp 6 tuần",
            icon: "📙",
            description: "Trọn bộ 6 tuần (42 ngày: 36 bài ngữ pháp + 6 bài 実戦問題 tổng kết tuần) giáo trình Nihongo Soumatome N3 Bunpou gồm 132 mẫu ngữ pháp trọng tâm JLPT N3, 324 ví dụ và 398 câu bài tập.",
            totalLessons: souN3Lessons.length,
            totalVocab: souN3Vocab,
            totalGrammar: souN3Grammar,
            totalKanji: souN3Kanji,
            lessons: souN3Lessons,
            status: souN3Lessons.length > 0 ? "completed" : "updating",
            seriesId: "n3-soumatome",
            seriesName: "Bộ giáo trình Nihongo Soumatome N3",
            seriesIcon: "📚",
            seriesDescription: "Trọn bộ 4 quyển Nihongo Soumatome N3 theo lộ trình 6 tuần: Từ vựng (Goi), Ngữ pháp (Bunpou), Đọc hiểu (Dokkai) và Hán tự (Kanji) chuẩn sách gốc.",
            skillLabel: "Ngữ pháp"
          },
          {
            id: "n3-soumatome-dokkai",
            name: "Nihongo Soumatome N3 (Đọc hiểu Dokkai)",
            level: "N3",
            publisher: "ASK Publishing",
            tag: "Đọc hiểu 6 tuần",
            icon: "📖",
            description: "Trọn bộ 6 tuần (42 ngày: 36 bài luyện đọc + 6 bài 実戦問題) giáo trình Nihongo Soumatome N3 Đọc hiểu Dokkai gồm 83 bài đọc kèm bản dịch tiếng Việt, 452 từ vựng đọc hiểu và 132 câu hỏi chuẩn sách gốc (hỗ trợ câu 5 đáp án chọn nhiều đáp án đúng).",
            totalLessons: souN3DokkaiLessons.length,
            totalVocab: souN3DokkaiVocab,
            totalGrammar: souN3DokkaiGrammar,
            totalKanji: souN3DokkaiKanji,
            lessons: souN3DokkaiLessons,
            status: souN3DokkaiLessons.length > 0 ? "completed" : "updating",
            seriesId: "n3-soumatome",
            seriesName: "Bộ giáo trình Nihongo Soumatome N3",
            seriesIcon: "📚",
            seriesDescription: "Trọn bộ 4 quyển Nihongo Soumatome N3 theo lộ trình 6 tuần: Từ vựng (Goi), Ngữ pháp (Bunpou), Đọc hiểu (Dokkai) và Hán tự (Kanji) chuẩn sách gốc.",
            skillLabel: "Đọc hiểu"
          },
          {
            id: "n3-soumatome-kanji",
            name: "Nihongo Soumatome N3 (Hán tự Kanji)",
            level: "N3",
            publisher: "ASK Publishing",
            tag: "Hán tự 6 tuần",
            icon: "✍️",
            description: "Trọn bộ 6 tuần (42 ngày: 36 bài Hán tự theo chủ đề + 6 bài 実戦問題 tổng kết tuần) giáo trình Nihongo Soumatome N3 Kanji gồm 293 chữ Hán, 742 từ vựng ghép và 688 câu bài tập chuẩn sách gốc.",
            totalLessons: souN3KanjiLessons.length,
            totalVocab: souN3KanjiVocab,
            totalGrammar: souN3KanjiGrammar,
            totalKanji: souN3KanjiTotal,
            lessons: souN3KanjiLessons,
            status: souN3KanjiLessons.length > 0 ? "completed" : "updating",
            seriesId: "n3-soumatome",
            seriesName: "Bộ giáo trình Nihongo Soumatome N3",
            seriesIcon: "📚",
            seriesDescription: "Trọn bộ 4 quyển Nihongo Soumatome N3 theo lộ trình 6 tuần: Từ vựng (Goi), Ngữ pháp (Bunpou), Đọc hiểu (Dokkai) và Hán tự (Kanji) chuẩn sách gốc.",
            skillLabel: "Hán tự"
          },
          {
            id: "n3-shinkanzen",
            name: "Shinkanzen Master N3 (Ngữ pháp & Từ vựng)",
            level: "N3",
            publisher: "3A Corporation",
            tag: "Chinh phục JLPT",
            icon: "📕",
            description: "Phân tích ngữ pháp chuyên sâu, phân biệt các cặp mẫu câu dễ nhầm lẫn và bài tập chuẩn đề thi thật JLPT N3.",
            totalLessons: 0,
            totalVocab: 0,
            totalGrammar: 0,
            totalKanji: 0,
            lessons: [],
            status: "updating"
          },
          {
            id: "n3-try",
            name: "Try! JLPT N3 (Ngữ pháp theo chủ đề)",
            level: "N3",
            publisher: "ASK Publishing",
            tag: "Ngữ pháp theo chủ đề",
            icon: "📗",
            description: "Học ngữ pháp qua các bài văn, thư điện tử và đoạn hội thoại tự nhiên trong đời sống thực tế.",
            totalLessons: 0,
            totalVocab: 0,
            totalGrammar: 0,
            totalKanji: 0,
            lessons: [],
            status: "updating"
          }
        ];

        const allN3Lessons = [...mimiN3Lessons, ...souN3GoiLessons, ...souN3Lessons, ...souN3DokkaiLessons, ...souN3KanjiLessons];
        groups.push({
          level: "N3",
          title: "N3 - Trung cấp (Mimi Kara & Soumatome N3)",
          description: "Chinh phục từ vựng, ngữ pháp, Hán tự và đọc hiểu trung cấp JLPT N3 theo giáo trình chuẩn Nhật Bản.",
          totalLessons: allN3Lessons.length,
          totalVocab: mimiN3Vocab + souN3GoiVocab + souN3Vocab + souN3DokkaiVocab + souN3KanjiVocab,
          totalGrammar: mimiN3Grammar + souN3GoiGrammar + souN3Grammar + souN3DokkaiGrammar + souN3KanjiGrammar,
          totalKanji: mimiN3Kanji + souN3GoiKanji + souN3Kanji + souN3DokkaiKanji + souN3KanjiTotal,
          books: n3Books,
          lessons: allN3Lessons
        });
        continue;
      }

      if (level === "N2") {
        const [mimiN2Data, skmN2GoiData, skmN2BunpouData, skmN2DokkaiData] = await Promise.all([
          fetchJsonData<{ lessons: DetailedLesson[] }>("/data/n2-mimi-kara-oboeru.json"),
          fetchJsonData<{ lessons: DetailedLesson[] }>("/data/n2-shinkanzen-goi.json"),
          fetchJsonData<{ lessons: DetailedLesson[] }>("/data/n2-shinkanzen-bunpou.json"),
          fetchJsonData<{ lessons: DetailedLesson[] }>("/data/n2-shinkanzen-dokkai.json"),
        ]);
        const mimiN2Lessons = mimiN2Data?.lessons || [];
        const mimiN2Vocab = mimiN2Lessons.reduce((acc, l) => acc + (l.vocabulary?.length || 0), 0);
        const mimiN2Grammar = mimiN2Lessons.reduce((acc, l) => acc + (l.grammarPoints?.length || 0), 0);
        const mimiN2Kanji = mimiN2Lessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

        const skmN2GoiLessons = skmN2GoiData?.lessons || [];
        const skmN2GoiVocab = skmN2GoiLessons.reduce((acc, l) => acc + (l.vocabulary?.length || 0), 0);
        const skmN2GoiGrammar = skmN2GoiLessons.reduce((acc, l) => acc + (l.grammarPoints?.length || 0), 0);
        const skmN2GoiKanji = skmN2GoiLessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

        const skmN2BunpouLessons = skmN2BunpouData?.lessons || [];
        const skmN2BunpouVocab = skmN2BunpouLessons.reduce((acc, l) => acc + (l.vocabulary?.length || 0), 0);
        const skmN2BunpouGrammar = skmN2BunpouLessons.reduce((acc, l) => acc + (l.grammarPoints?.length || 0), 0);
        const skmN2BunpouKanji = skmN2BunpouLessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

        const skmN2DokkaiLessons = skmN2DokkaiData?.lessons || [];
        const skmN2DokkaiVocab = skmN2DokkaiLessons.reduce((acc, l) => acc + (l.vocabulary?.length || 0), 0);
        const skmN2DokkaiGrammar = skmN2DokkaiLessons.reduce((acc, l) => acc + (l.grammarPoints?.length || 0), 0);
        const skmN2DokkaiKanji = skmN2DokkaiLessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

        const n2Books: CurriculumBook[] = [
          {
            id: "n2-mimikara",
            name: "Mimi Kara Oboeru N2 (Từ vựng & Bài tập)",
            level: "N2",
            publisher: "ALC Press",
            tag: "Từ vựng & Bài tập",
            icon: "🎧",
            description: "Trọn bộ 14 Unit giáo trình Mimi Kara Oboeru N2 Goi gồm 1.160 từ vựng trọng tâm JLPT N2 dịch nghĩa tiếng Việt và 252 câu bài tập luyện tập.",
            totalLessons: mimiN2Lessons.length,
            totalVocab: mimiN2Vocab,
            totalGrammar: mimiN2Grammar,
            totalKanji: mimiN2Kanji,
            lessons: mimiN2Lessons,
            status: mimiN2Lessons.length > 0 ? "completed" : "updating"
          },
          {
            id: "n2-shinkanzen-goi",
            name: "Shin Kanzen Master N2 (Từ vựng Goi)",
            level: "N2",
            publisher: "3A Corporation",
            tag: "Từ vựng JLPT N2",
            icon: "📘",
            description: "Trọn bộ 39 bài giáo trình Shin Kanzen Master N2 Từ vựng Goi (Phần 1–2 & 2 đề thi thử 模擬試験): 2.620 từ vựng dịch tiếng Việt và 547 câu bài tập thực chiến chuẩn JLPT N2.",
            totalLessons: skmN2GoiLessons.length,
            totalVocab: skmN2GoiVocab,
            totalGrammar: skmN2GoiGrammar,
            totalKanji: skmN2GoiKanji,
            lessons: skmN2GoiLessons,
            status: skmN2GoiLessons.length > 0 ? "completed" : "updating",
            seriesId: "n2-shinkanzen",
            seriesName: "Bộ giáo trình Shin Kanzen Master N2",
            seriesIcon: "📕",
            seriesDescription: "Bộ giáo trình luyện thi JLPT N2 chuyên sâu của 3A Corporation gồm Từ vựng (Goi), Ngữ pháp (Bunpou) và Đọc hiểu (Dokkai) chuẩn sách gốc.",
            skillLabel: "Từ vựng"
          },
          {
            id: "n2-shinkanzen-bunpou",
            name: "Shin Kanzen Master N2 (Ngữ pháp Bunpou)",
            level: "N2",
            publisher: "3A Corporation",
            tag: "Ngữ pháp JLPT N2",
            icon: "📙",
            description: "Trọn bộ 33 bài giáo trình Shin Kanzen Master N2 Ngữ pháp Bunpou (26 bài ngữ pháp, 5 bài ôn tập & 2 đề thi thử 模擬試験): 141 nhóm ngữ pháp, 532 ví dụ dịch tiếng Việt và 747 câu bài tập.",
            totalLessons: skmN2BunpouLessons.length,
            totalVocab: skmN2BunpouVocab,
            totalGrammar: skmN2BunpouGrammar,
            totalKanji: skmN2BunpouKanji,
            lessons: skmN2BunpouLessons,
            status: skmN2BunpouLessons.length > 0 ? "completed" : "updating",
            seriesId: "n2-shinkanzen",
            seriesName: "Bộ giáo trình Shin Kanzen Master N2",
            seriesIcon: "📕",
            seriesDescription: "Bộ giáo trình luyện thi JLPT N2 chuyên sâu của 3A Corporation gồm Từ vựng (Goi), Ngữ pháp (Bunpou) và Đọc hiểu (Dokkai) chuẩn sách gốc.",
            skillLabel: "Ngữ pháp"
          },
          {
            id: "n2-shinkanzen-dokkai",
            name: "Shin Kanzen Master N2 (Đọc hiểu Dokkai)",
            level: "N2",
            publisher: "3A Corporation",
            tag: "Đọc hiểu JLPT N2",
            icon: "📖",
            description: "Trọn bộ 20 bài giáo trình Shin Kanzen Master N2 Đọc hiểu Dokkai (Phần 1–3 & Đề thi thử 模擬試験): 114 bài đọc kèm bản dịch tiếng Việt và 159 câu hỏi chuẩn JLPT N2 có giải thích chi tiết.",
            totalLessons: skmN2DokkaiLessons.length,
            totalVocab: skmN2DokkaiVocab,
            totalGrammar: skmN2DokkaiGrammar,
            totalKanji: skmN2DokkaiKanji,
            lessons: skmN2DokkaiLessons,
            status: skmN2DokkaiLessons.length > 0 ? "completed" : "updating",
            seriesId: "n2-shinkanzen",
            seriesName: "Bộ giáo trình Shin Kanzen Master N2",
            seriesIcon: "📕",
            seriesDescription: "Bộ giáo trình luyện thi JLPT N2 chuyên sâu của 3A Corporation gồm Từ vựng (Goi), Ngữ pháp (Bunpou) và Đọc hiểu (Dokkai) chuẩn sách gốc.",
            skillLabel: "Đọc hiểu"
          },
          {
            id: "n2-soumatome",
            name: "Nihongo Soumatome N2 (8 tuần)",
            level: "N2",
            publisher: "ASK Publishing",
            tag: "Trọng tâm JLPT N2",
            icon: "📙",
            description: "Chương trình 8 tuần cô đọng từ vựng học thuật, thành ngữ và mẫu câu phức hợp N2.",
            totalLessons: 0,
            totalVocab: 0,
            totalGrammar: 0,
            totalKanji: 0,
            lessons: [],
            status: "updating"
          },
          {
            id: "n2-try",
            name: "Try! JLPT N2 (Ngữ pháp văn cảnh)",
            level: "N2",
            publisher: "ASK Publishing",
            tag: "Ngữ pháp văn cảnh",
            icon: "📗",
            description: "Tổng hợp ngữ pháp N2 qua các bài viết tin tức, báo chí và hội thoại trang trọng.",
            totalLessons: 0,
            totalVocab: 0,
            totalGrammar: 0,
            totalKanji: 0,
            lessons: [],
            status: "updating"
          }
        ];

        const allN2Lessons = [...mimiN2Lessons, ...skmN2GoiLessons, ...skmN2BunpouLessons, ...skmN2DokkaiLessons];
        groups.push({
          level: "N2",
          title: "N2 - Trung cao cấp (Mimi Kara & Shin Kanzen N2)",
          description: "Chinh phục từ vựng, ngữ pháp và đọc hiểu trung cao cấp JLPT N2 theo bộ giáo trình chuẩn Nhật Bản Mimi Kara Oboeru N2 và Shin Kanzen Master N2.",
          totalLessons: allN2Lessons.length,
          totalVocab: mimiN2Vocab + skmN2GoiVocab + skmN2BunpouVocab + skmN2DokkaiVocab,
          totalGrammar: mimiN2Grammar + skmN2GoiGrammar + skmN2BunpouGrammar + skmN2DokkaiGrammar,
          totalKanji: mimiN2Kanji + skmN2GoiKanji + skmN2BunpouKanji + skmN2DokkaiKanji,
          books: n2Books,
          lessons: allN2Lessons
        });
        continue;
      }

      const data = await fetchJsonData<{
        level: JLPTLevel;
        title: string;
        description: string;
        lessons: DetailedLesson[];
      }>(LEVEL_FILES[level]);

      if (data) {
        let totalVocab = 0;
        let totalGrammar = 0;
        let totalKanji = 0;

        data.lessons.forEach((lesson) => {
          totalVocab += lesson.vocabulary?.length || 0;
          totalGrammar += lesson.grammarPoints?.length || 0;
          totalKanji += lesson.kanjiItems?.length || 0;
        });

        // Construct multi-textbook collection for this level
        const books: CurriculumBook[] = [];

        if (level === "N5") {
          const kanjiN5Data = await fetchJsonData<{
            lessons: DetailedLesson[];
          }>("/data/n5-kanji-minna.json");
          const kanjiN5Lessons = kanjiN5Data?.lessons || [];
          const kanjiN5Total = kanjiN5Lessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

          const superMasterData = await fetchJsonData<{
            curriculums: Array<{
              id: string;
              name: string;
              lessons: DetailedLesson[];
            }>;
          }>("/data/n5-super-master.json");

          let superMasterLessons: DetailedLesson[] = [];
          if (superMasterData?.curriculums?.[0]?.lessons) {
            superMasterLessons = superMasterData.curriculums[0].lessons.map((l) => ({
              ...l,
              level: "N5" as JLPTLevel,
              curriculum: "N5 Speed Master (Từ vựng & Ngữ pháp)"
            }));
          }

          let smVocab = 0;
          let smGrammar = 0;
          superMasterLessons.forEach((l) => {
            smVocab += l.vocabulary?.length || 0;
            smGrammar += l.grammarPoints?.length || 0;
          });

          books.push(
            {
              id: "n5-minna-1",
              name: "Minna no Nihongo I (Bài 1 ➔ 25)",
              level: "N5",
              publisher: "3A Corporation",
              tag: "Phổ biến nhất",
              icon: "📘",
              description: "Bộ giáo trình chuẩn mực và phổ biến nhất thế giới để bắt đầu học tiếng Nhật: 25 bài học từ vựng và ngữ pháp N5.",
              totalLessons: data.lessons.length,
              totalVocab,
              totalGrammar,
              totalKanji,
              lessons: data.lessons,
              status: "completed",
              seriesId: "n5-minna",
              seriesName: "Bộ giáo trình Minna no Nihongo I (N5)",
              seriesIcon: "📘",
              seriesDescription: "Trọn bộ Minna no Nihongo Sơ cấp 1 (N5) gồm giáo trình chính 25 bài Từ vựng - Ngữ pháp - Kiểm tra và bộ Luyện chữ Hán 20 bài.",
              skillLabel: "Từ vựng & Ngữ pháp"
            },
            {
              id: "n5-kanji-minna",
              name: "Luyện chữ Hán Minna Sơ cấp 1 (Bài 1 ➔ 20)",
              level: "N5",
              publisher: "3A Corporation / VNJPCLUB",
              tag: "Hán tự N5",
              icon: "✍️",
              description: "Trọn bộ 20 bài Luyện chữ Hán Minna no Nihongo Sơ cấp 1 gồm âm Hán Việt, âm On/Kun, bộ thủ, nét vẽ SVG và từ ghép.",
              totalLessons: kanjiN5Lessons.length,
              totalVocab: 0,
              totalGrammar: 0,
              totalKanji: kanjiN5Total,
              lessons: kanjiN5Lessons,
              status: "completed",
              seriesId: "n5-minna",
              seriesName: "Bộ giáo trình Minna no Nihongo I (N5)",
              seriesIcon: "📘",
              seriesDescription: "Trọn bộ Minna no Nihongo Sơ cấp 1 (N5) gồm giáo trình chính 25 bài Từ vựng - Ngữ pháp - Kiểm tra và bộ Luyện chữ Hán 20 bài.",
              skillLabel: "Luyện chữ Hán"
            },
            {
              id: "default-n5-super-master-tango",
              name: "N5 Speed Master (Từ vựng & Ngữ pháp)",
              level: "N5",
              publisher: "Natsumesha (Speed Master)",
              tag: "Từ vựng & Ngữ pháp",
              icon: "🎴",
              description: "Trọn bộ Speed Master N5 gồm 30 bài Từ vựng theo chủ đề và 31 bài Ngữ pháp trọng tâm ôn thi JLPT N5 cấp tốc.",
              totalLessons: superMasterLessons.length,
              totalVocab: smVocab,
              totalGrammar: smGrammar,
              totalKanji: 0,
              lessons: superMasterLessons,
              status: "completed"
            },
            {
              id: "n5-genki-1",
              name: "Genki I (Sơ Cấp 1)",
              level: "N5",
              publisher: "The Japan Times",
              tag: "Giao tiếp & Đời sống",
              icon: "📗",
              description: "Giáo trình tiếng Nhật đại học quốc tế tập trung vào kỹ năng phản xạ hội thoại, giao tiếp sinh hoạt và văn hóa Nhật Bản.",
              totalLessons: 0,
              totalVocab: 0,
              totalGrammar: 0,
              totalKanji: 0,
              lessons: [],
              status: "updating"
            },
            {
              id: "n5-soumatome",
              name: "Nihongo Soumatome N5",
              level: "N5",
              publisher: "ASK Publishing",
              tag: "Trọng tâm JLPT N5",
              icon: "📙",
              description: "Lộ trình 6 tuần ôn thi cấp tốc tổng hợp toàn diện Từ vựng, Ngữ pháp và Hán tự trọng tâm thi JLPT N5.",
              totalLessons: 0,
              totalVocab: 0,
              totalGrammar: 0,
              totalKanji: 0,
              lessons: [],
              status: "updating"
            },
            {
              id: "n5-marugoto-a1",
              name: "Marugoto A1 (Katsudou & Rikai)",
              level: "N5",
              publisher: "The Japan Foundation",
              tag: "Tình huống thực tế",
              icon: "📕",
              description: "Chuẩn giáo dục tiếng Nhật JF Standard: rèn luyện năng lực sử dụng ngôn ngữ thực tế và tương tác đa văn hóa.",
              totalLessons: 0,
              totalVocab: 0,
              totalGrammar: 0,
              totalKanji: 0,
              lessons: [],
              status: "updating"
            }
          );
        } else if (level === "N4") {
          const kanjiN4Data = await fetchJsonData<{
            lessons: DetailedLesson[];
          }>("/data/n4-kanji-minna.json");
          const kanjiN4Lessons = kanjiN4Data?.lessons || [];
          const kanjiN4Total = kanjiN4Lessons.reduce((acc, l) => acc + (l.kanjiItems?.length || 0), 0);

          books.push(
            {
              id: "n4-minna-2",
              name: "Minna no Nihongo II (Bài 26 ➔ 50)",
              level: "N4",
              publisher: "3A Corporation",
              tag: "Phổ biến nhất",
              icon: "📘",
              description: "Hoàn thiện toàn bộ từ vựng và ngữ pháp sơ cấp với 25 bài học từ Bài 26 đến Bài 50, tạo nền tảng vững chắc lên trung cấp N3.",
              totalLessons: data.lessons.length,
              totalVocab,
              totalGrammar,
              totalKanji,
              lessons: data.lessons,
              status: "completed",
              seriesId: "n4-minna",
              seriesName: "Bộ giáo trình Minna no Nihongo II (N4)",
              seriesIcon: "📘",
              seriesDescription: "Trọn bộ Minna no Nihongo Sơ cấp 2 (N4) gồm giáo trình chính 25 bài Từ vựng - Ngữ pháp - Kiểm tra và bộ Luyện chữ Hán 30 bài.",
              skillLabel: "Từ vựng & Ngữ pháp"
            },
            {
              id: "n4-kanji-minna",
              name: "Luyện chữ Hán Minna Sơ cấp 2 (Bài 21 ➔ 50)",
              level: "N4",
              publisher: "3A Corporation / VNJPCLUB",
              tag: "Hán tự N4",
              icon: "✍️",
              description: "Trọn bộ 30 bài Luyện chữ Hán Minna no Nihongo Sơ cấp 2 gồm âm Hán Việt, âm On/Kun, bộ thủ, nét vẽ SVG và từ ghép.",
              totalLessons: kanjiN4Lessons.length,
              totalVocab: 0,
              totalGrammar: 0,
              totalKanji: kanjiN4Total,
              lessons: kanjiN4Lessons,
              status: "completed",
              seriesId: "n4-minna",
              seriesName: "Bộ giáo trình Minna no Nihongo II (N4)",
              seriesIcon: "📘",
              seriesDescription: "Trọn bộ Minna no Nihongo Sơ cấp 2 (N4) gồm giáo trình chính 25 bài Từ vựng - Ngữ pháp - Kiểm tra và bộ Luyện chữ Hán 30 bài.",
              skillLabel: "Luyện chữ Hán"
            },
            {
              id: "n4-genki-2",
              name: "Genki II (Sơ Cấp 2)",
              level: "N4",
              publisher: "The Japan Times",
              tag: "Giao tiếp mở rộng",
              icon: "📗",
              description: "11 bài học tiếp nối Genki I với các cấu trúc ngữ pháp phức hợp, kính ngữ và mẫu câu biểu cảm phong phú.",
              totalLessons: 0,
              totalVocab: 0,
              totalGrammar: 0,
              totalKanji: 0,
              lessons: [],
              status: "updating"
            },
            {
              id: "n4-soumatome",
              name: "Nihongo Soumatome N4",
              level: "N4",
              publisher: "ASK Publishing",
              tag: "Trọng tâm JLPT N4",
              icon: "📙",
              description: "Tổng hợp các dạng câu hỏi, từ vựng và ngữ pháp then chốt giúp đạt điểm tối đa kỳ thi JLPT N4.",
              totalLessons: 0,
              totalVocab: 0,
              totalGrammar: 0,
              totalKanji: 0,
              lessons: [],
              status: "updating"
            }
          );
        }

        groups.push({
          level,
          title: data.title,
          description: data.description,
          totalLessons: data.lessons.length,
          totalVocab,
          totalGrammar,
          totalKanji,
          books,
          lessons: data.lessons
        });
      }
    }

    return groups;
  }

  async getAllCurriculums(): Promise<CurriculumLevelGroup[]> {
    const [jaGroups, enGroups, deGroups] = await Promise.all([
      this.getCurriculums("ja"),
      this.getCurriculums("en"),
      this.getCurriculums("de"),
    ]);
    return [...jaGroups, ...enGroups, ...deGroups];
  }

  async getLessonById(id: string): Promise<DetailedLesson | null> {
    const decodedId = decodeURIComponent(id);
    const groups = await this.getAllCurriculums();
    for (const group of groups) {
      const foundInMain = group.lessons.find((l) => l.id === id || l.id === decodedId);
      if (foundInMain) return foundInMain;

      if (group.books) {
        for (const book of group.books) {
          const foundInBook = book.lessons.find((l) => l.id === id || l.id === decodedId);
          if (foundInBook) return foundInBook;
        }
      }
    }

    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("flashcash-curriculums");
        if (raw) {
          const parsed = JSON.parse(raw);
          const list = parsed.curriculums || [];
          for (const c of list) {
            const foundInUser = c.lessons?.find((l: any) => l.id === id || l.id === decodedId);
            if (foundInUser) return foundInUser;
          }
        }
      } catch (e) {
        console.error("Error searching custom curriculums in getLessonById:", e);
      }
    }

    return null;
  }

  async getLessonsByLevel(level: JLPTLevel): Promise<DetailedLesson[]> {
    const groups = await this.getCurriculums("ja");
    const group = groups.find((g) => g.level === level);
    return group?.lessons || [];
  }
}

export class JsonVocabularyRepository implements IVocabularyRepository {
  async getAllVocabulary(level?: JLPTLevel, lang?: string): Promise<Vocabulary[]> {
    const curriculumRepo = new JsonCurriculumRepository();
    const groups = await curriculumRepo.getCurriculums(lang);
    let result: Vocabulary[] = [];
    const seenIds = new Set<string>();

    groups.forEach((group) => {
      if (!level || group.level === level) {
        group.lessons.forEach((lesson) => {
          lesson.vocabulary?.forEach((v) => {
            if (!seenIds.has(v.id)) {
              seenIds.add(v.id);
              result.push(v);
            }
          });
        });
        group.books?.forEach((book) => {
          book.lessons?.forEach((lesson) => {
            lesson.vocabulary?.forEach((v) => {
              if (!seenIds.has(v.id)) {
                seenIds.add(v.id);
                result.push(v);
              }
            });
          });
        });
      }
    });

    return result;
  }

  async searchVocabulary(query: string, lang?: string): Promise<Vocabulary[]> {
    const all = await this.getAllVocabulary(undefined, lang);
    const q = query.toLowerCase().trim();
    if (!q) return all;
    return all.filter(
      (v) =>
        v.kanji?.toLowerCase().includes(q) ||
        v.hiragana?.toLowerCase().includes(q) ||
        v.meaning?.toLowerCase().includes(q) ||
        v.onyomi?.toLowerCase().includes(q) ||
        v.phonetic?.toLowerCase().includes(q)
    );
  }
}

export class JsonGrammarRepository implements IGrammarRepository {
  async getAllGrammar(level?: JLPTLevel, lang?: string): Promise<GrammarPoint[]> {
    const curriculumRepo = new JsonCurriculumRepository();
    const groups = await curriculumRepo.getCurriculums(lang);
    let result: GrammarPoint[] = [];
    const seenIds = new Set<string>();

    groups.forEach((group) => {
      if (!level || group.level === level) {
        group.lessons.forEach((lesson) => {
          lesson.grammarPoints?.forEach((g) => {
            if (!seenIds.has(g.id)) {
              seenIds.add(g.id);
              result.push(g);
            }
          });
        });
        group.books?.forEach((book) => {
          book.lessons?.forEach((lesson) => {
            lesson.grammarPoints?.forEach((g) => {
              if (!seenIds.has(g.id)) {
                seenIds.add(g.id);
                result.push(g);
              }
            });
          });
        });
      }
    });

    return result;
  }

  async getGrammarById(id: string): Promise<GrammarPoint | null> {
    const all = await this.getAllGrammar();
    return all.find((g) => g.id === id) || null;
  }

  async searchGrammar(query: string, lang?: string): Promise<GrammarPoint[]> {
    const all = await this.getAllGrammar(undefined, lang);
    const cleanQuery = query.trim();
    if (!cleanQuery) return all;

    const normalize = (str: string = "") =>
      str
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[～〜~]/g, "")
        .replace(/[\s\u3000\u00a0\t\r\n]+/g, " ")
        .replace(/[・、。，,;；:：\(\)\[\]「」『』]/g, "")
        .trim();

    const q = normalize(cleanQuery);
    if (!q) return all;

    return all.filter((g) => {
      const structNorm = normalize(g.structure);
      const meanNorm = normalize(g.meaning);
      const expNorm = normalize(g.explanation || "");
      const exMatch = g.examples?.some(
        (ex) =>
          normalize(ex.sentence).includes(q) ||
          normalize(ex.meaning).includes(q) ||
          normalize(ex.romaji || "").includes(q)
      );

      return (
        structNorm.includes(q) ||
        meanNorm.includes(q) ||
        expNorm.includes(q) ||
        !!exMatch
      );
    });
  }
}

export class JsonKanjiRepository implements IKanjiRepository {
  async getAllKanji(level?: JLPTLevel): Promise<KanjiItem[]> {
    const data = await fetchJsonData<KanjiItem[]>("/data/kanji-n5-n2.json");
    if (!data) return [];
    if (!level) return data;
    return data.filter((k) => k.level === level);
  }

  async getKanjiByChar(char: string): Promise<KanjiItem | null> {
    const all = await this.getAllKanji();
    return all.find((k) => k.kanji === char) || null;
  }

  async searchKanji(query: string): Promise<KanjiItem[]> {
    const all = await this.getAllKanji();
    const q = query.toLowerCase().trim();
    if (!q) return all;
    return all.filter(
      (k) =>
        k.kanji.includes(q) ||
        k.hanViet.toLowerCase().includes(q) ||
        k.meaning.toLowerCase().includes(q) ||
        k.onyomi.some((o) => o.toLowerCase().includes(q)) ||
        k.kunyomi.some((ku) => ku.toLowerCase().includes(q))
    );
  }
}

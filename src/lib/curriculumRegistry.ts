import type { Curriculum } from "@/types";
import { JsonCurriculumRepository, fetchStaticJson } from "@/lib/repositories/jsonProvider";

export interface RegistryBook {
  id: string;
  name: string;
  level: string;
  file: string;
  format: "curriculums" | "level";
  publisher: string;
  tag: string;
  icon: string;
  totalLessons: number;
  totalVocab: number;
  totalGrammar: number;
  description: string;
}

export interface RegistryLanguage {
  code: string;
  name: string;
  flag: string;
  description: string;
  books: RegistryBook[];
}

export interface CurriculumRegistryData {
  version: string;
  updatedAt: string;
  languages: Record<string, RegistryLanguage>;
}

let cachedRegistry: CurriculumRegistryData | null = null;
let cachedSystemCurriculums: Curriculum[] | null = null;
let inFlightSystemCurriculums: Promise<Curriculum[]> | null = null;
let cachedVocabToBookMap: Map<string, Set<string>> | null = null;
let cachedVocabSignatureMap: Map<string, Set<string>> | null = null;
let cachedIdToSignatureMap: Map<string, string> | null = null;

export function buildVocabSignatureMaps(curriculums: Curriculum[]) {
  const keyToIds = new Map<string, Set<string>>();
  const idToKey = new Map<string, string>();

  for (const c of curriculums) {
    for (const l of c.lessons || []) {
      for (const v of l.vocabulary || []) {
        if (!v || !v.id) continue;
        const normHiragana = (v.hiragana || "").trim().toLowerCase();
        const normKanji = (v.kanji || "").trim();
        if (!normHiragana && !normKanji) continue;

        const signature = normKanji ? `${normHiragana}:${normKanji}` : normHiragana;
        idToKey.set(v.id, signature);

        if (!keyToIds.has(signature)) {
          keyToIds.set(signature, new Set<string>());
        }
        keyToIds.get(signature)!.add(v.id);
      }
    }
  }

  cachedVocabSignatureMap = keyToIds;
  cachedIdToSignatureMap = idToKey;
}

export function getEquivalentVocabIds(id: string): string[] {
  // Each curriculum tracks its own vocabulary progress independently
  return [id];
}

export async function fetchCurriculumRegistry(): Promise<CurriculumRegistryData | null> {
  if (cachedRegistry) return cachedRegistry;

  const data = await fetchStaticJson<CurriculumRegistryData>("/data/curriculum-registry.json");
  if (data) {
    cachedRegistry = data;
  }
  return data;
}

export function getAllBooksFromRegistry(registry: CurriculumRegistryData): RegistryBook[] {
  const books: RegistryBook[] = [];
  if (!registry || !registry.languages) return books;
  for (const langKey of Object.keys(registry.languages)) {
    const langObj = registry.languages[langKey];
    if (langObj && Array.isArray(langObj.books)) {
      books.push(...langObj.books);
    }
  }
  return books;
}

/**
 * Infer studied books based on a user's progress vocab IDs
 * Uses systemCurriculums dynamic vocab membership lookup when provided, with fallback rules.
 */
export function inferStudiedBooksFromVocabIds(
  vocabIds: string[],
  registryBooks: RegistryBook[],
  systemCurriculums?: Curriculum[]
): Array<{ book: RegistryBook; count: number }> {
  if (!vocabIds || vocabIds.length === 0) return [];

  const bookCounts: Record<string, number> = {};

  // Build lookup map from systemCurriculums or cache if available
  let vocabToBookIds = cachedVocabToBookMap;
  if (!vocabToBookIds && systemCurriculums && systemCurriculums.length > 0) {
    vocabToBookIds = new Map<string, Set<string>>();
    for (const sc of systemCurriculums) {
      for (const l of sc.lessons || []) {
        for (const v of l.vocabulary || []) {
          if (!vocabToBookIds.has(v.id)) {
            vocabToBookIds.set(v.id, new Set<string>());
          }
          vocabToBookIds.get(v.id)!.add(sc.id);
        }
      }
    }
    cachedVocabToBookMap = vocabToBookIds;
  }

  for (const id of vocabIds) {
    const matchingBookIds = vocabToBookIds?.get(id);
    if (matchingBookIds && matchingBookIds.size > 0) {
      matchingBookIds.forEach((bId) => {
        bookCounts[bId] = (bookCounts[bId] || 0) + 1;
      });
    } else {
      // Fallback matching
      let matchedBookId: string | null = null;
      if (id.startsWith("de-")) {
        matchedBookId = "de-netzwerk-a1";
      } else if (id.startsWith("en-evu-adv-")) {
        matchedBookId = "en-vocab-in-use-advanced";
      } else if (id.startsWith("en-evu-upper-")) {
        matchedBookId = "en-vocab-in-use-upper-intermediate";
      } else if (id.startsWith("en-evu-pre-")) {
        matchedBookId = "en-vocab-in-use-pre-intermediate";
      } else if (id.startsWith("en-evu-")) {
        matchedBookId = "en-vocab-in-use-elementary";
      } else if (id.startsWith("en-")) {
        matchedBookId = "en-ielts-52w";
      } else if (id.startsWith("n2-")) {
        matchedBookId = "n2-shinkanzen";
      } else if (id.startsWith("mimi-n3-") || id.startsWith("n3-")) {
        matchedBookId = "n3-mimikara";
      } else if (id.startsWith("n4-")) {
        matchedBookId = "n4-minna-2";
      } else if (id.startsWith("n5-")) {
        const parts = id.split("-");
        if (parts.length === 2 && !isNaN(Number(parts[1]))) {
          matchedBookId = "default-n5-super-master-tango";
        } else {
          matchedBookId = "n5-minna-1";
        }
      }
      if (matchedBookId) {
        bookCounts[matchedBookId] = (bookCounts[matchedBookId] || 0) + 1;
      }
    }
  }

  return registryBooks
    .filter((book) => (bookCounts[book.id] || 0) > 0)
    .map((book) => ({
      book,
      count: bookCounts[book.id] || 0
    }));
}

/**
 * Load all available system curricula as Curriculum[] objects
 * Delegates to JsonCurriculumRepository to guarantee 100% 1-to-1 mapping with the curriculum page.
 */
export async function loadAllSystemCurriculums(): Promise<Curriculum[]> {
  if (cachedSystemCurriculums) return cachedSystemCurriculums;
  if (inFlightSystemCurriculums) return inFlightSystemCurriculums;

  inFlightSystemCurriculums = (async () => {
    try {
      const repo = new JsonCurriculumRepository();
      const groups = await repo.getAllCurriculums();

      const list: Curriculum[] = [];
      const vocabMap = new Map<string, Set<string>>();

      for (const group of groups) {
        for (const book of group.books || []) {
          let bookLang = "ja";
          if (book.id.startsWith("de-")) bookLang = "de";
          else if (book.id.startsWith("en-")) bookLang = "en";

          const formattedLessons = (book.lessons || []).map((l: any) => {
            (l.vocabulary || []).forEach((v: any) => {
              if (!vocabMap.has(v.id)) {
                vocabMap.set(v.id, new Set<string>());
              }
              vocabMap.get(v.id)!.add(book.id);
            });

            return {
              id: l.id,
              name: l.name,
              vocabulary: l.vocabulary || []
            };
          });

          list.push({
            id: book.id,
            name: book.name,
            lang: bookLang,
            level: book.level,
            createdAt: new Date().toISOString(),
            lessons: formattedLessons
          });
        }
      }

      cachedVocabToBookMap = vocabMap;
      buildVocabSignatureMaps(list);
      cachedSystemCurriculums = list;
      return list;
    } catch (err) {
      console.error("Error loading system curriculums:", err);
      return [];
    } finally {
      inFlightSystemCurriculums = null;
    }
  })();

  return inFlightSystemCurriculums;
}



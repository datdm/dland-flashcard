"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { GrammarCollection, GrammarCollectionsData, GrammarPoint, GrammarExample } from "@/types";
import { getItem, setItem, StorageKeys } from "@/lib/storage";
import { autoSync, checkAuthStatus, loadGrammarCollectionsFromServer } from "@/lib/syncService";
import { getSavedLanguage } from "@/hooks/useLanguageSetting";

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeGrammarCollectionForExport(collection: GrammarCollection) {
  return {
    name: collection.name,
    description: collection.description,
    grammarPoints: collection.grammarPoints,
  };
}

export function useGrammarCollections() {
  const [collections, setCollections] = useState<GrammarCollection[]>(() => {
    if (typeof window !== "undefined" && checkAuthStatus()) {
      const data = getItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS);
      if (data?.collections && Array.isArray(data.collections)) {
        return data.collections;
      }
    }
    return [];
  });
  const [isLoading, setIsLoading] = useState(true);

  const refreshCollections = useCallback(async () => {
    if (!checkAuthStatus()) {
      setCollections([]);
      setIsLoading(false);
      return;
    }

    try {
      const data = getItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS);
      setCollections(Array.isArray(data?.collections) ? data.collections : []);
    } finally {
      setIsLoading(false);
    }

    try {
      const serverList = await loadGrammarCollectionsFromServer();
      if (serverList !== null) {
        setCollections(serverList);
        setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: serverList });
      }
    } catch (error) {
      console.error("Failed to load grammar collections from server:", error);
    }
  }, []);

  useEffect(() => {
    refreshCollections();

    const handleLocalUpdate = () => {
      if (!checkAuthStatus()) {
        setCollections([]);
        return;
      }
      const data = getItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS);
      setCollections(Array.isArray(data?.collections) ? data.collections : []);
    };

    const handleAuthChange = () => {
      refreshCollections();
    };

    window.addEventListener("grammar-collections-updated", handleLocalUpdate);
    window.addEventListener("auth-state-changed", handleAuthChange);
    window.addEventListener("storage", handleLocalUpdate);
    return () => {
      window.removeEventListener("grammar-collections-updated", handleLocalUpdate);
      window.removeEventListener("auth-state-changed", handleAuthChange);
      window.removeEventListener("storage", handleLocalUpdate);
    };
  }, [refreshCollections]);

  const save = useCallback((updated: GrammarCollection[]) => {
    setCollections(updated);
    setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: updated });
    autoSync(StorageKeys.GRAMMAR_COLLECTIONS); // Auto-sync after save
  }, []);

  // --- Collection CRUD ---

  const addCollection = useCallback(
    (name: string, description?: string): GrammarCollection => {
      const collection: GrammarCollection = {
        id: generateId("gc"),
        name: name.trim(),
        description: description?.trim(),
        createdAt: new Date().toISOString(),
        grammarPoints: [],
        lang: getSavedLanguage(),
      };
      setCollections((prev) => {
        const updated = [...prev, collection];
        setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: updated });
        autoSync(StorageKeys.GRAMMAR_COLLECTIONS);
        return updated;
      });
      return collection;
    },
    []
  );

  const updateCollection = useCallback(
    (id: string, updates: { name?: string; description?: string }) => {
      setCollections((prev) => {
        const updated = prev.map((c) =>
          c.id === id
            ? {
                ...c,
                ...(updates.name !== undefined && { name: updates.name.trim() }),
                ...(updates.description !== undefined && { description: updates.description.trim() }),
              }
            : c
        );
        setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: updated });
        autoSync(StorageKeys.GRAMMAR_COLLECTIONS);
        return updated;
      });
    },
    []
  );

  const deleteCollection = useCallback(
    (id: string) => {
      setCollections((prev) => {
        const updated = prev.filter((c) => c.id !== id);
        setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: updated });
        autoSync(StorageKeys.GRAMMAR_COLLECTIONS);
        return updated;
      });
    },
    []
  );

  const getCollectionById = useCallback(
    (id: string) => collections.find((c) => c.id === id),
    [collections]
  );

  // --- Grammar Point CRUD ---

  const addGrammarPoint = useCallback(
    (
      collectionId: string,
      data: {
        structure: string;
        meaning: string;
        explanation?: string;
        mnemonic?: string;
        level?: string;
        notes?: string;
        examples?: GrammarExample[];
      }
    ): GrammarPoint => {
      const grammarPoint: GrammarPoint = {
        id: generateId("gp"),
        structure: data.structure.trim(),
        meaning: data.meaning.trim(),
        explanation: data.explanation?.trim(),
        mnemonic: data.mnemonic?.trim(),
        level: data.level,
        notes: data.notes?.trim(),
        examples: data.examples || [],
        relatedGrammar: [],
      };

      setCollections((prev) => {
        const updated = prev.map((c) =>
          c.id === collectionId
            ? { ...c, grammarPoints: [grammarPoint, ...c.grammarPoints] }
            : c
        );
        setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: updated });
        autoSync(StorageKeys.GRAMMAR_COLLECTIONS);
        return updated;
      });

      return grammarPoint;
    },
    []
  );

  const updateGrammarPoint = useCallback(
    (
      collectionId: string,
      grammarId: string,
      updates: Partial<Omit<GrammarPoint, "id" | "examples">>
    ) => {
      setCollections((prev) => {
        const updated = prev.map((c) =>
          c.id === collectionId
            ? {
                ...c,
                grammarPoints: c.grammarPoints.map((gp) =>
                  gp.id === grammarId ? { ...gp, ...updates } : gp
                ),
              }
            : c
        );
        setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: updated });
        autoSync(StorageKeys.GRAMMAR_COLLECTIONS);
        return updated;
      });
    },
    []
  );

  const deleteGrammarPoint = useCallback(
    (collectionId: string, grammarId: string) => {
      setCollections((prev) => {
        const updated = prev.map((c) =>
          c.id === collectionId
            ? {
                ...c,
                grammarPoints: c.grammarPoints.filter((gp) => gp.id !== grammarId),
              }
            : c
        );
        setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: updated });
        autoSync(StorageKeys.GRAMMAR_COLLECTIONS);
        return updated;
      });
    },
    []
  );

  const getGrammarPointById = useCallback(
    (collectionId: string, grammarId: string) => {
      const collection = collections.find((c) => c.id === collectionId);
      return collection?.grammarPoints.find((gp) => gp.id === grammarId);
    },
    [collections]
  );

  // --- Example CRUD ---

  const addExample = useCallback(
    (
      collectionId: string,
      grammarId: string,
      data: {
        sentence: string;
        meaning: string;
        romaji?: string;
        breakdown?: string;
      }
    ): GrammarExample => {
      const example: GrammarExample = {
        id: generateId("ex"),
        sentence: data.sentence.trim(),
        meaning: data.meaning.trim(),
        romaji: data.romaji?.trim(),
        breakdown: data.breakdown?.trim(),
      };

      setCollections((prev) => {
        const updated = prev.map((c) =>
          c.id === collectionId
            ? {
                ...c,
                grammarPoints: c.grammarPoints.map((gp) =>
                  gp.id === grammarId
                    ? { ...gp, examples: [...gp.examples, example] }
                    : gp
                ),
              }
            : c
        );
        setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: updated });
        autoSync(StorageKeys.GRAMMAR_COLLECTIONS);
        return updated;
      });

      return example;
    },
    []
  );

  const updateExample = useCallback(
    (
      collectionId: string,
      grammarId: string,
      exampleId: string,
      updates: Partial<Omit<GrammarExample, "id">>
    ) => {
      setCollections((prev) => {
        const updated = prev.map((c) =>
          c.id === collectionId
            ? {
                ...c,
                grammarPoints: c.grammarPoints.map((gp) =>
                  gp.id === grammarId
                    ? {
                        ...gp,
                        examples: gp.examples.map((ex) =>
                          ex.id === exampleId ? { ...ex, ...updates } : ex
                        ),
                      }
                    : gp
                ),
              }
            : c
        );
        setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: updated });
        autoSync(StorageKeys.GRAMMAR_COLLECTIONS);
        return updated;
      });
    },
    []
  );

  const deleteExample = useCallback(
    (collectionId: string, grammarId: string, exampleId: string) => {
      setCollections((prev) => {
        const updated = prev.map((c) =>
          c.id === collectionId
            ? {
                ...c,
                grammarPoints: c.grammarPoints.map((gp) =>
                  gp.id === grammarId
                    ? {
                        ...gp,
                        examples: gp.examples.filter((ex) => ex.id !== exampleId),
                      }
                    : gp
                ),
              }
            : c
        );
        setItem<GrammarCollectionsData>(StorageKeys.GRAMMAR_COLLECTIONS, { collections: updated });
        autoSync(StorageKeys.GRAMMAR_COLLECTIONS);
        return updated;
      });
    },
    []
  );

  // --- Export / Import ---

  const exportCollection = useCallback(
    (collectionId: string): string => {
      const collection = collections.find((c) => c.id === collectionId);
      if (!collection) return "{}";
      const data = {
        collection: sanitizeGrammarCollectionForExport(collection),
      };
      return JSON.stringify(data, null, 2);
    },
    [collections]
  );

  const exportAllCollections = useCallback(
    (): string => {
      const data = {
        collections: collections.map(sanitizeGrammarCollectionForExport),
      };
      return JSON.stringify(data, null, 2);
    },
    [collections]
  );

  const [activeLang, setActiveLang] = useState<string>(() => getSavedLanguage());

  useEffect(() => {
    const handleLangUpdate = () => setActiveLang(getSavedLanguage());
    handleLangUpdate();
    window.addEventListener("language-changed", handleLangUpdate);
    window.addEventListener("storage", handleLangUpdate);
    return () => {
      window.removeEventListener("language-changed", handleLangUpdate);
      window.removeEventListener("storage", handleLangUpdate);
    };
  }, []);

  const activeCollections = useMemo(() => {
    return collections.filter((c) => {
      const collectionLang = (c as any).lang || (
        c.id.startsWith("en-") || c.name.toLowerCase().includes("english") ? "en" :
        c.id.startsWith("de-") || c.name.toLowerCase().includes("deutsch") ? "de" :
        c.id.startsWith("ko-") || c.name.toLowerCase().includes("topik") ? "ko" :
        c.id.startsWith("zh-") || c.name.toLowerCase().includes("hsk") ? "zh" :
        "ja"
      );
      return collectionLang === activeLang;
    });
  }, [collections, activeLang]);

  return {
    collections: activeCollections,
    rawCollections: collections,
    isLoading,
    save,
    addCollection,
    updateCollection,
    deleteCollection,
    getCollectionById,
    addGrammarPoint,
    updateGrammarPoint,
    deleteGrammarPoint,
    getGrammarPointById,
    addExample,
    updateExample,
    deleteExample,
    exportCollection,
    exportAllCollections,
  };
}

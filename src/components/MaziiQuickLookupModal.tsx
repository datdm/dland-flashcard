"use client";

import { useCallback, useEffect, useState } from "react";
import KanjiDrawModal from "@/components/KanjiDrawModal";
import AddToNotebookModal from "@/components/AddToNotebookModal";
import type { WordType } from "@/types";
import { StorageKeys } from "@/lib/storage";
import {
  autoSync,
  checkAuthStatus,
  flushAutoSyncNow,
  invalidateSyncHash,
  loadMaziiHistoryFromServer,
} from "@/lib/syncService";

export interface MaziiWordResult {
  kanji?: string;
  hiragana?: string;
  onyomi?: string; // Hán việt
  meaning?: string;
  level?: string;
  source?: string;
  examples?: { japanese: string; vietnamese: string }[];
}

export interface MaziiNotebookWordPayload {
  kanji: string;
  hiragana: string;
  onyomi?: string;
  meaning: string;
  wordType?: WordType;
}

export interface MaziiHistoryEntry {
  query: string;
  kanji: string;
  hiragana: string;
  meaning: string;
  timestamp: string;
}

interface MaziiQuickLookupModalProps {
  isOpen: boolean;
  onClose: () => void;
  queryWord: string;
  initialFurigana?: string;
  initialMeaning?: string;
  hideAddToNotebook?: boolean;
  onAddToNotebook?: (word: MaziiNotebookWordPayload) => void;
}

export default function MaziiQuickLookupModal({
  isOpen,
  onClose,
  queryWord,
  initialFurigana,
  initialMeaning,
  hideAddToNotebook = false,
  onAddToNotebook,
}: MaziiQuickLookupModalProps) {
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<MaziiWordResult[]>([]);
  const [activeTab, setActiveTab] = useState<number>(0);
  const [searchTerm, setSearchTerm] = useState<string>(queryWord);
  const [searchedWord, setSearchedWord] = useState<string>(queryWord);
  const [showDrawModal, setShowDrawModal] = useState<boolean>(false);
  const [showHistoryPanel, setShowHistoryPanel] = useState<boolean>(false);
  const [maziiHistory, setMaziiHistory] = useState<MaziiHistoryEntry[]>([]);
  const [syncingHistoryDelete, setSyncingHistoryDelete] = useState<boolean>(false);
  const [internalNotebookWord, setInternalNotebookWord] = useState<MaziiNotebookWordPayload | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const readLocalMaziiHistory = useCallback((): MaziiHistoryEntry[] => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(StorageKeys.MAZII_HISTORY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as MaziiHistoryEntry[]) : [];
    } catch {
      return [];
    }
  }, []);

  // Sync searchedWord when queryWord prop or isOpen changes
  useEffect(() => {
    if (isOpen && queryWord) {
      setSearchTerm(queryWord);
      setSearchedWord(queryWord);
    }
    if (!isOpen) {
      setInternalNotebookWord(null);
      setShowHistoryPanel(false);
    }
  }, [isOpen, queryWord]);

  // Keep Mazii lookup history synced with localStorage & database
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const refreshLocal = () => {
      setMaziiHistory(readLocalMaziiHistory());
    };

    const syncFromServer = async () => {
      refreshLocal();
      if (!isOpen || !checkAuthStatus()) return;
      const beforeRaw = localStorage.getItem(StorageKeys.MAZII_HISTORY);
      try {
        const serverHistory = await loadMaziiHistoryFromServer();
        if (!cancelled && Array.isArray(serverHistory)) {
          const currentRaw = localStorage.getItem(StorageKeys.MAZII_HISTORY);
          let nextHistory = serverHistory as MaziiHistoryEntry[];
          // If a lookup completed while serverHistory was loading, keep newly added local entries on top
          if (currentRaw && currentRaw !== beforeRaw) {
            const localNow = readLocalMaziiHistory();
            const beforeQueries = new Set(
              (() => {
                try {
                  const parsed = beforeRaw ? JSON.parse(beforeRaw) : [];
                  return Array.isArray(parsed) ? parsed.map((h: MaziiHistoryEntry) => h.query) : [];
                } catch {
                  return [];
                }
              })()
            );
            const newlyAdded = localNow.filter((h) => !beforeQueries.has(h.query));
            if (newlyAdded.length > 0) {
              const newQueries = new Set(newlyAdded.map((h) => h.query));
              nextHistory = [
                ...newlyAdded,
                ...nextHistory.filter((h) => !newQueries.has(h.query)),
              ].slice(0, 50);
            }
          }
          setMaziiHistory(nextHistory);
          localStorage.setItem(StorageKeys.MAZII_HISTORY, JSON.stringify(nextHistory));
        }
      } catch (err) {
        console.warn("Failed to sync Mazii history from server:", err);
      }
    };

    syncFromServer();

    window.addEventListener("mazii-history-updated", refreshLocal);
    window.addEventListener("storage", refreshLocal);
    window.addEventListener("auth-state-changed", syncFromServer);
    return () => {
      cancelled = true;
      window.removeEventListener("mazii-history-updated", refreshLocal);
      window.removeEventListener("storage", refreshLocal);
      window.removeEventListener("auth-state-changed", syncFromServer);
    };
  }, [isOpen, readLocalMaziiHistory]);

  useEffect(() => {
    if (!savedToast) return;
    const timer = setTimeout(() => setSavedToast(null), 3000);
    return () => clearTimeout(timer);
  }, [savedToast]);

  const handleCloseInternalNotebook = useCallback(() => {
    setInternalNotebookWord(null);
    onClose();
  }, [onClose]);

  const handleSuccessInternalNotebook = useCallback(() => {
    setSavedToast("Đã thêm từ vựng vào sổ tay thành công!");
  }, []);

  // Fetch dictionary whenever isOpen or searchedWord changes
  useEffect(() => {
    if (!isOpen || !searchedWord || !searchedWord.trim()) return;

    let isMounted = true;
    setLoading(true);
    setActiveTab(0);

    async function fetchMazii() {
      try {
        const cleanWord = searchedWord.trim();
        const res = await fetch(`/api/dictionary?keyword=${encodeURIComponent(cleanWord)}&lang=ja`);
        if (!res.ok) throw new Error("Failed to search dictionary");
        const json = await res.json();
        
        if (isMounted) {
          const list = json.data || [];
          if (list.length === 0 && (initialMeaning || initialFurigana)) {
            // Use fallback from reading data
            setResults([
              {
                kanji: cleanWord,
                hiragana: initialFurigana || cleanWord,
                meaning: initialMeaning || "Đang cập nhật giải nghĩa...",
                source: "Giáo trình JLPT",
              },
            ]);
          } else {
            setResults(list);
          }
          setLoading(false);

          // Save to shared Mazii lookup history & sync to database (and Chrome Extension)
          try {
            const rawHist = localStorage.getItem(StorageKeys.MAZII_HISTORY);
            const parsedHist = rawHist ? JSON.parse(rawHist) : [];
            const hist: MaziiHistoryEntry[] = Array.isArray(parsedHist) ? parsedHist : [];
            const topItem = list[0] || {};
            const newEntry: MaziiHistoryEntry = {
              query: cleanWord,
              kanji: topItem.kanji || cleanWord,
              hiragana: topItem.hiragana || initialFurigana || "",
              meaning: topItem.meaning || initialMeaning || "",
              timestamp: new Date().toISOString(),
            };
            const updatedHist = [newEntry, ...hist.filter((h) => h.query !== cleanWord)].slice(0, 50);
            localStorage.setItem(StorageKeys.MAZII_HISTORY, JSON.stringify(updatedHist));
            setMaziiHistory(updatedHist);
            window.dispatchEvent(new CustomEvent("mazii-history-updated"));
            if (checkAuthStatus()) {
              autoSync(StorageKeys.MAZII_HISTORY);
            }
          } catch (e) {
            console.warn("Error saving Mazii history:", e);
          }
        }
      } catch (err) {
        console.error("Mazii lookup error:", err);
        if (isMounted) {
          setResults([
            {
              kanji: searchedWord,
              hiragana: initialFurigana || searchedWord,
              meaning: initialMeaning || "Không tìm thấy dữ liệu từ điển. Vui lòng mở Mazii trực tiếp.",
              source: "Mazii Search",
            },
          ]);
          setLoading(false);
        }
      }
    }

    fetchMazii();

    return () => {
      isMounted = false;
    };
  }, [isOpen, searchedWord, initialFurigana, initialMeaning]);

  if (!isOpen && !internalNotebookWord && !savedToast) return null;

  if (internalNotebookWord) {
    return (
      <AddToNotebookModal
        selectedWord={{
          id: `mazii-${Date.now()}`,
          kanji: internalNotebookWord.kanji,
          hiragana: internalNotebookWord.hiragana,
          onyomi: internalNotebookWord.onyomi,
          meaning: internalNotebookWord.meaning,
          wordType: internalNotebookWord.wordType,
        }}
        onClose={handleCloseInternalNotebook}
        onSuccess={handleSuccessInternalNotebook}
      />
    );
  }

  if (!isOpen) {
    return savedToast ? (
      <div className="fixed bottom-5 right-5 z-[60] px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-bold shadow-xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
        <span>✓</span>
        <span>{savedToast}</span>
      </div>
    ) : null;
  }

  const handleManualSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (searchTerm.trim()) {
      setShowHistoryPanel(false);
      setSearchedWord(searchTerm.trim());
    }
  };

  const persistHistoryDeletion = async (nextHistory: MaziiHistoryEntry[]) => {
    if (syncingHistoryDelete) return;
    setSyncingHistoryDelete(true);
    try {
      setMaziiHistory(nextHistory);
      if (typeof window !== "undefined") {
        localStorage.setItem(StorageKeys.MAZII_HISTORY, JSON.stringify(nextHistory));
        if (checkAuthStatus()) {
          invalidateSyncHash();
          const result = await flushAutoSyncNow(StorageKeys.MAZII_HISTORY);
          if (!result.success) {
            autoSync(StorageKeys.MAZII_HISTORY);
          }
        }
        window.dispatchEvent(new CustomEvent("mazii-history-updated"));
      }
    } finally {
      setSyncingHistoryDelete(false);
    }
  };

  const handleRemoveHistoryItem = async (queryToRemove: string) => {
    const nextHistory = maziiHistory.filter((item) => item.query !== queryToRemove);
    await persistHistoryDeletion(nextHistory);
  };

  const handleClearMaziiHistory = async () => {
    if (maziiHistory.length === 0 || syncingHistoryDelete) return;
    if (!window.confirm("Bạn có chắc chắn muốn xóa toàn bộ lịch sử tra từ Mazii không?")) return;
    await persistHistoryDeletion([]);
  };

  const playSpeech = (text: string) => {
    if (typeof window === "undefined") return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ja-JP";
    window.speechSynthesis.speak(utterance);
  };

  const currentItem = results[activeTab] || {
    kanji: searchedWord,
    hiragana: initialFurigana || searchedWord,
    meaning: initialMeaning || "Đang tra cứu...",
  };

  const handleAddToNotebookClick = () => {
    const cleanSearched = searchedWord.trim();
    if (!cleanSearched) return;
    const isInitialWord = cleanSearched === (queryWord || "").trim();
    const selectedResult = results[activeTab];
    const fallbackFurigana = isInitialWord ? initialFurigana || "" : "";
    const fallbackMeaning = isInitialWord ? initialMeaning || "" : "";

    const wordPayload: MaziiNotebookWordPayload = {
      kanji: selectedResult?.kanji || cleanSearched,
      hiragana: selectedResult?.hiragana || fallbackFurigana || cleanSearched,
      onyomi: selectedResult?.onyomi || "",
      meaning: selectedResult?.meaning || fallbackMeaning,
      wordType: "Danh từ",
    };

    if (onAddToNotebook) {
      onAddToNotebook(wordPayload);
      onClose();
    } else {
      setInternalNotebookWord(wordPayload);
    }
  };

  return (
    <div onClick={onClose} className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#111827]/60 backdrop-blur-[4px] animate-in fade-in duration-200">
      <div 
        className={`bg-white w-full ${showDrawModal ? "max-w-3xl" : "max-w-[500px]"} rounded-[20px] shadow-2xl border border-[#EAECEF] overflow-hidden flex flex-col max-h-[88dvh] transition-all duration-200 animate-in zoom-in-95`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header (LearnD Crimson-Blush Editorial Theme - synced with Extension) */}
        <div className="px-5 py-4 bg-[#FFF5F6] border-b border-[#FBD5DC] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-extrabold text-[15px] text-[#111827] flex items-center gap-1.5">
                <span>📖</span>
                <span>Tra Cứu Từ Điển Mazii</span>
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-white border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold">
                Mazii.net
              </span>
            </div>
            <p className="text-[11px] text-[#6B7280] font-medium mt-0.5">
              Nhật - Việt · Hán Tự · Furigana & lưu nhanh vào Sổ tay
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-[9px] hover:bg-white flex items-center justify-center text-[#6B7280] hover:text-[#C81E45] transition-colors font-bold text-base cursor-pointer shrink-0"
            title="Đóng tra cứu"
          >
            ✕
          </button>
        </div>

        {/* Quick Search Bar */}
        <div className="px-5 py-3 bg-[#FAFAFB] border-b border-[#EAECEF] flex items-center gap-2 shrink-0">
          <form onSubmit={handleManualSearch} className="flex-1 flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-[#EAECEF] focus-within:border-[#C81E45] focus-within:ring-2 focus-within:ring-[#C81E45]/15 transition-all">
            <span className="text-xs text-[#C81E45]">🔍</span>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Nhập từ vựng, Kanji cần tra..."
              className="w-full text-xs font-semibold text-[#111827] placeholder-[#9CA3AF] focus:outline-none bg-transparent"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="text-xs text-[#9CA3AF] hover:text-[#374151] p-0.5 cursor-pointer"
                title="Xóa chữ"
              >
                ✕
              </button>
            )}
            <button
              type="submit"
              className="px-2.5 py-1 bg-[#C81E45] hover:bg-[#A61738] text-white rounded-lg text-[11px] font-bold transition-colors cursor-pointer shrink-0"
            >
              Tra từ
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setShowHistoryPanel((prev) => !prev);
              setShowDrawModal(false);
            }}
            className={`px-2.5 py-2 border rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer shrink-0 ${
              showHistoryPanel
                ? "bg-[#C81E45] text-white border-[#C81E45]"
                : "bg-white hover:bg-[#FFF5F6] text-[#374151] hover:text-[#C81E45] border-[#EAECEF] hover:border-[#FBD5DC]"
            }`}
            title="Lịch sử tra từ gần đây"
          >
            <span>🕒</span>
            <span className="hidden sm:inline">{maziiHistory.length > 0 ? maziiHistory.length : "Lịch sử"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowDrawModal((prev) => !prev);
              setShowHistoryPanel(false);
            }}
            className={`px-3 py-2 border rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
              showDrawModal
                ? "bg-[#C81E45] text-white border-[#C81E45]"
                : "bg-white hover:bg-[#FFF5F6] text-[#374151] hover:text-[#C81E45] border-[#EAECEF] hover:border-[#FBD5DC]"
            }`}
            title={showDrawModal ? "Đóng bảng vẽ" : "Vẽ Kanji để tra từ"}
          >
            <span>🖌️</span>
            <span className="hidden sm:inline">{showDrawModal ? "Đang vẽ" : "Vẽ Kanji"}</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1 min-h-0">
          {showHistoryPanel && (
            <div className="bg-[#FAFAFB] rounded-[14px] border border-[#EAECEF] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[11px] font-extrabold text-[#374151] uppercase tracking-wider flex items-center gap-1.5">
                  <span>🕒</span>
                  <span>Lịch sử tra gần đây ({maziiHistory.length}/50)</span>
                </h4>
                {maziiHistory.length > 0 && (
                  <button
                    type="button"
                    disabled={syncingHistoryDelete}
                    onClick={handleClearMaziiHistory}
                    className="text-[11px] font-bold text-red-600 hover:text-red-800 disabled:opacity-50 cursor-pointer"
                  >
                    {syncingHistoryDelete ? "Đang xóa..." : "Xóa tất cả"}
                  </button>
                )}
              </div>

              {maziiHistory.length === 0 ? (
                <p className="text-xs text-[#6B7280] py-2 text-center">
                  Chưa có từ nào trong lịch sử tra cứu.
                </p>
              ) : (
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
                  {maziiHistory.map((item) => (
                    <div
                      key={item.query}
                      className="flex items-center justify-between gap-2 bg-white hover:bg-[#FFF5F6] border border-[#EAECEF] hover:border-[#FBD5DC] rounded-xl px-3 py-2 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm(item.query);
                          setSearchedWord(item.query);
                          setShowHistoryPanel(false);
                        }}
                        className="min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span className="text-xs font-extrabold text-[#111827]">{item.kanji || item.query}</span>
                          {item.hiragana && item.hiragana !== (item.kanji || item.query) && (
                            <span className="text-[11px] font-semibold text-[#C81E45]">【{item.hiragana}】</span>
                          )}
                        </div>
                        {item.meaning && (
                          <p className="text-[11px] text-[#6B7280] truncate">{item.meaning}</p>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={syncingHistoryDelete}
                        onClick={() => handleRemoveHistoryItem(item.query)}
                        className="w-6 h-6 rounded-lg text-[#9CA3AF] hover:text-red-600 hover:bg-red-50 flex items-center justify-center text-xs shrink-0 cursor-pointer disabled:opacity-40"
                        title="Xóa khỏi lịch sử"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {showDrawModal && (
            <KanjiDrawModal
              isOpen={showDrawModal}
              onClose={() => setShowDrawModal(false)}
              variant="inline"
              onSelectKanji={(kanji) => {
                setSearchTerm(kanji);
                setSearchedWord(kanji);
                setShowDrawModal(false);
              }}
            />
          )}
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 space-y-3">
              <div className="w-8 h-8 border-3 border-[#C81E45] border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-bold text-[#6B7280]">Đang tra cứu từ điển Mazii cho &ldquo;{searchedWord}&rdquo;...</p>
            </div>
          ) : results.length === 0 ? (
            <div className="text-center py-8 space-y-3">
              <span className="text-3xl">📖</span>
              <p className="text-xs text-[#4B5563] font-bold">Chưa tìm thấy giải nghĩa cho từ &ldquo;{searchedWord}&rdquo;</p>
              <a
                href={`https://mazii.net/search/word?dict=javi&query=${encodeURIComponent(searchedWord)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
              >
                🌐 Mở tìm kiếm trên Mazii.net →
              </a>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Word Preview Card (matching Extension .dland-preview-box) */}
              <div className="bg-[#FFF5F6] p-4 rounded-[14px] border border-[#FBD5DC] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-2xl font-black text-[#111827] leading-tight">
                      {currentItem.kanji || currentItem.hiragana || searchedWord}
                    </span>
                    {currentItem.hiragana && currentItem.kanji !== currentItem.hiragana && (
                      <span className="text-sm font-bold text-[#C81E45] font-mono">
                        【{currentItem.hiragana}】
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                    {currentItem.onyomi && (
                      <span className="px-2 py-0.5 bg-white border border-[#FBD5DC] text-[#881337] text-[10px] font-extrabold rounded-md uppercase">
                        Hán Việt: {currentItem.onyomi}
                      </span>
                    )}
                    {currentItem.level && (
                      <span className="px-2 py-0.5 bg-[#C81E45] text-white text-[10px] font-extrabold rounded-md">
                        {currentItem.level}
                      </span>
                    )}
                    <span className="text-[10px] text-[#6B7280] font-medium">
                      {currentItem.source || "Mazii Dictionary"}
                    </span>
                  </div>
                </div>

                {/* Pronounce button (matching Extension .dland-speak-btn) */}
                <button
                  type="button"
                  onClick={() => playSpeech(currentItem.kanji || currentItem.hiragana || searchedWord)}
                  className="w-9 h-9 rounded-[11px] bg-white hover:bg-[#C81E45] text-[#C81E45] hover:text-white border border-[#FBD5DC] hover:border-[#C81E45] flex items-center justify-center transition-all shrink-0 cursor-pointer text-base"
                  title="Phát âm từ này"
                >
                  🔊
                </button>
              </div>

              {/* Multiple definitions selector (if multiple matches) */}
              {results.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  <span className="text-[10px] font-bold text-[#6B7280] whitespace-nowrap mr-1">Kết quả:</span>
                  {results.slice(0, 5).map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveTab(idx)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-all border cursor-pointer ${
                        activeTab === idx
                          ? "bg-[#C81E45] text-white border-[#C81E45]"
                          : "bg-[#FAFAFB] text-[#374151] border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45]"
                      }`}
                    >
                      {item.kanji || item.hiragana} (#{idx + 1})
                    </button>
                  ))}
                </div>
              )}

              {/* Meanings & Explanations */}
              <div className="bg-white p-4 rounded-[14px] border border-[#EAECEF] space-y-2">
                <h4 className="text-[11px] font-extrabold text-[#6B7280] uppercase tracking-wider">
                  Nghĩa tiếng Việt
                </h4>
                <div className="text-[13px] font-semibold text-[#111827] leading-relaxed whitespace-pre-line">
                  {currentItem.meaning?.split("; ").map((mean, mIdx) => (
                    <div key={mIdx} className="flex items-start gap-2 py-0.5">
                      <span className="text-[#C81E45] font-bold">•</span>
                      <span>{mean}</span>
                    </div>
                  )) || currentItem.meaning}
                </div>
              </div>

              {/* Real Mazii Examples Section */}
              {currentItem.examples && currentItem.examples.length > 0 && (
                <div className="bg-[#FAFAFB] p-4 rounded-[14px] border border-[#EAECEF] space-y-2.5">
                  <h4 className="text-[11px] font-extrabold text-[#881337] uppercase tracking-wider flex items-center gap-1.5">
                    <span>💬</span> Câu ví dụ (Mazii)
                  </h4>
                  <div className="space-y-2">
                    {currentItem.examples.map((ex, exIdx) => (
                      <div key={exIdx} className="bg-white p-3 rounded-xl border border-[#EAECEF] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#111827] leading-relaxed">{ex.japanese}</span>
                          <button
                            type="button"
                            onClick={() => playSpeech(ex.japanese)}
                            className="p-1 text-[#9CA3AF] hover:text-[#C81E45] transition-colors shrink-0 cursor-pointer"
                            title="Nghe câu ví dụ"
                          >
                            🔊
                          </button>
                        </div>
                        <div className="text-[11px] text-[#6B7280] italic leading-relaxed">
                          {ex.vietnamese}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer Actions (matching Extension .dland-modal-footer) */}
        <div className="px-5 py-3.5 bg-[#FAFAFB] border-t border-[#EAECEF] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <a
            href={`https://mazii.net/search/word?dict=javi&query=${encodeURIComponent(searchedWord)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-bold text-[#C81E45] hover:text-[#881337] flex items-center gap-1 transition-colors"
          >
            <span>🌐 Mazii.net</span>
            <span>↗</span>
          </a>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-[#FFF5F6] border border-[#EAECEF] hover:border-[#FBD5DC] text-[#374151] hover:text-[#C81E45] text-xs font-bold rounded-[11px] transition-colors cursor-pointer"
            >
              Đóng
            </button>

            {!hideAddToNotebook && (
              <button
                type="button"
                disabled={loading || !searchedWord.trim()}
                onClick={handleAddToNotebookClick}
                className="px-4 py-2 bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-extrabold rounded-[11px] shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span>💾</span>
                <span>Lưu vào Sổ tay</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

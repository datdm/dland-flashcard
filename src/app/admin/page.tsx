"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { checkAuthStatus, getUser } from "@/lib/syncService";
import {
  fetchAdminUsers,
  fetchAdminUserDetail,
  toggleAdminUserLock,
  deleteAdminUser,
  revokeAdminUserSession,
  AdminUser,
  AdminUserDetail,
} from "@/lib/adminService";
import { DEFAULT_VOCABULARY } from "@/data";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import CurriculumDisplaySettings from "@/components/CurriculumDisplaySettings";
import NavMenuSettingsPanel from "@/components/NavMenuSettingsPanel";
import LanguageStatusSettingsPanel from "@/components/LanguageStatusSettingsPanel";
import ExportImportPanel from "@/components/ExportImportPanel";
import BackupHistoryPanel from "@/components/BackupHistoryPanel";
import SystemCurriculumRegistryPanel from "@/components/SystemCurriculumRegistryPanel";
import FullScreenLoading from "@/components/FullScreenLoading";
import {
  fetchCurriculumRegistry,
  getAllBooksFromRegistry,
  loadAllSystemCurriculums,
  RegistryBook,
} from "@/lib/curriculumRegistry";
import type { Curriculum } from "@/types";

type LearnedSourceType = "curriculum" | "notebook" | "other";

interface LearnedVocabEntry {
  id: string;
  word: string;
  reading: string;
  meaning: string;
  sourceType: LearnedSourceType;
  sourceId: string;
  sourceName: string;
  lessonName?: string;
  lang: string;
  learnedAt?: string;
}

interface SourceOption {
  id: string;
  name: string;
  type: LearnedSourceType;
  lang: string;
  count: number;
}

function inferLangCode(explicitLang?: string, id?: string, fallback = "ja"): string {
  if (explicitLang && typeof explicitLang === "string") {
    return explicitLang.toLowerCase();
  }
  if (id) {
    const lower = id.toLowerCase();
    if (lower.startsWith("de-") || lower.startsWith("de_")) return "de";
    if (lower.startsWith("en-") || lower.startsWith("en_") || lower.startsWith("ielts")) return "en";
    if (lower.startsWith("ko-") || lower.startsWith("ko_")) return "ko";
    if (lower.startsWith("zh-") || lower.startsWith("zh_")) return "zh";
    if (lower.startsWith("ja-") || lower.startsWith("ja_")) return "ja";
  }
  return fallback;
}

export default function AdminDashboardPage() {
  const { supportedLanguages } = useLanguageSetting();

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userDetail, setUserDetail] = useState<AdminUserDetail | null>(null);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [lockingUserId, setLockingUserId] = useState<string | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [userLangFilter, setUserLangFilter] = useState<string>("all");

  // Filters inside User Detail -> Learned Vocabulary
  const [learnedSearch, setLearnedSearch] = useState("");
  const [learnedLangFilter, setLearnedLangFilter] = useState<string>("all");
  const [learnedSourceTypeFilter, setLearnedSourceTypeFilter] = useState<"all" | "curriculum" | "notebook">("all");
  const [learnedSourceIdFilter, setLearnedSourceIdFilter] = useState<string>("all");

  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [adminView, setAdminView] = useState<"users" | "curriculums" | "config" | "backup">("users");
  const [registryBooks, setRegistryBooks] = useState<RegistryBook[]>([]);
  const [systemCurriculums, setSystemCurriculums] = useState<Curriculum[]>([]);

  // Only languages currently open ("active") in system settings
  const openLanguages = useMemo(
    () => supportedLanguages.filter((l) => l.status === "active"),
    [supportedLanguages]
  );

  const openLangCodes = useMemo(
    () => new Set(openLanguages.map((l) => l.code)),
    [openLanguages]
  );

  // Reset language filters if previously selected language was closed
  useEffect(() => {
    if (userLangFilter !== "all" && !openLangCodes.has(userLangFilter)) {
      setUserLangFilter("all");
    }
    if (learnedLangFilter !== "all" && !openLangCodes.has(learnedLangFilter)) {
      setLearnedLangFilter("all");
    }
  }, [userLangFilter, learnedLangFilter, openLangCodes]);

  useEffect(() => {
    fetchCurriculumRegistry().then((reg) => {
      if (reg) {
        setRegistryBooks(getAllBooksFromRegistry(reg));
      }
    });
    loadAllSystemCurriculums().then((list) => {
      setSystemCurriculums(list);
    });
  }, []);

  // Authenticate admin user
  useEffect(() => {
    const authenticated = checkAuthStatus();
    setIsAuthenticated(authenticated);
    if (authenticated) {
      const user = getUser();
      if (user?.isAdmin) {
        setIsAdmin(true);
        loadUsers();
      } else {
        setIsAdmin(false);
        setLoadingUsers(false);
      }
    } else {
      setLoadingUsers(false);
    }
  }, []);

  const loadUsers = async () => {
    setLoadingUsers(true);
    setError(null);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("sync-loading-start"));
    }
    try {
      const data = await fetchAdminUsers();
      setUsers(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể tải danh sách người dùng.";
      setError(msg);
    } finally {
      setLoadingUsers(false);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("sync-loading-stop"));
      }
    }
  };

  const loadUserDetail = async (userId: string) => {
    setSelectedUserId(userId);
    setLoadingDetail(true);
    setError(null);
    setUserDetail(null);
    setLearnedSearch("");
    setLearnedLangFilter("all");
    setLearnedSourceTypeFilter("all");
    setLearnedSourceIdFilter("all");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("sync-loading-start"));
    }
    try {
      const detail = await fetchAdminUserDetail(userId);
      setUserDetail(detail);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể tải thông tin chi tiết của người dùng.";
      setError(msg);
    } finally {
      setLoadingDetail(false);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("sync-loading-stop"));
      }
    }
  };

  const handleToggleLockUser = async (target: { id: string; username: string; isLocked: boolean }) => {
    const nextLocked = !target.isLocked;
    const confirmMsg = nextLocked
      ? `Bạn có chắc muốn KHÓA tài khoản "${target.username}"? Người dùng này sẽ không thể đăng nhập hoặc đồng bộ cho tới khi được mở khóa.`
      : `Bạn có chắc muốn MỞ KHÓA tài khoản "${target.username}"?`;

    if (typeof window !== "undefined" && !window.confirm(confirmMsg)) {
      return;
    }

    setLockingUserId(target.id);
    setError(null);
    setActionNotice(null);

    try {
      const updated = await toggleAdminUserLock(target.id, nextLocked);
      setUsers((prev) =>
        prev.map((u) => (u.id === updated.id ? { ...u, isLocked: updated.isLocked } : u))
      );
      setUserDetail((prev) =>
        prev && prev.user.id === updated.id
          ? { ...prev, user: { ...prev.user, isLocked: updated.isLocked } }
          : prev
      );
      setActionNotice(
        updated.isLocked
          ? `Đã khóa tài khoản "${updated.username}".`
          : `Đã mở khóa tài khoản "${updated.username}".`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể cập nhật trạng thái khóa tài khoản.";
      setError(msg);
    } finally {
      setLockingUserId(null);
    }
  };

  const handleDeleteUser = async (target: { id: string; username: string }) => {
    const confirmMsg = `CẢNH BÁO: Bạn có chắc muốn XÓA VĨNH VIỄN tài khoản "${target.username}"?\nToàn bộ dữ liệu tiến độ, sổ tay và bản sao lưu của người dùng này sẽ bị xóa và không thể khôi phục.`;

    if (typeof window !== "undefined" && !window.confirm(confirmMsg)) {
      return;
    }

    setDeletingUserId(target.id);
    setError(null);
    setActionNotice(null);

    try {
      const deleted = await deleteAdminUser(target.id);
      setUsers((prev) => prev.filter((u) => u.id !== deleted.id));
      if (selectedUserId === deleted.id) {
        setSelectedUserId(null);
        setUserDetail(null);
      }
      setActionNotice(`Đã xóa vĩnh viễn tài khoản "${deleted.username}".`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể xóa tài khoản người dùng.";
      setError(msg);
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleRevokeUserSession = async (userId: string, sessionId: string, deviceName: string) => {
    setRevokingSessionId(sessionId);
    setError(null);
    setActionNotice(null);
    try {
      await revokeAdminUserSession(userId, sessionId);
      setUserDetail((prev) =>
        prev && prev.user.id === userId
          ? {
              ...prev,
              sessions: (prev.sessions || []).filter((s) => s.sessionId !== sessionId),
            }
          : prev
      );
      setUsers((prev) =>
        prev.map((u) =>
          u.id === userId
            ? { ...u, activeDeviceCount: Math.max(0, (u.activeDeviceCount || 0) - 1) }
            : u
        )
      );
      setActionNotice(`Đã đăng xuất thiết bị "${deviceName}".`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Không thể đăng xuất thiết bị này.";
      setError(msg);
    } finally {
      setRevokingSessionId(null);
    }
  };

  // Non-admin users belonging ONLY to currently open languages
  const openUsers = useMemo(() => {
    return users.filter((u) => {
      if (u.isAdmin) return false;
      const langCode = u.activeLanguage || "ja";
      return openLangCodes.has(langCode);
    });
  }, [users, openLangCodes]);

  // Clear selected user if their language is no longer open
  useEffect(() => {
    if (selectedUserId && openUsers.length > 0) {
      const stillVisible = openUsers.some((u) => u.id === selectedUserId);
      if (!stillVisible) {
        setSelectedUserId(null);
        setUserDetail(null);
      }
    }
  }, [selectedUserId, openUsers]);

  // Count users per open language
  const openLangCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    openLanguages.forEach((l) => {
      counts[l.code] = 0;
    });
    openUsers.forEach((u) => {
      const code = u.activeLanguage || "ja";
      if (counts[code] !== undefined) {
        counts[code] += 1;
      }
    });
    return counts;
  }, [openUsers, openLanguages]);

  // Filter openUsers by selected open language + search term
  const filteredUsers = useMemo(() => {
    let list = openUsers;
    if (userLangFilter !== "all") {
      list = list.filter((u) => (u.activeLanguage || "ja") === userLangFilter);
    }
    if (!searchTerm.trim()) return list;
    const term = searchTerm.toLowerCase().trim();
    return list.filter(
      (u) =>
        u.username.toLowerCase().includes(term) ||
        u.id.toLowerCase().includes(term)
    );
  }, [openUsers, userLangFilter, searchTerm]);

  // Overall stats scoped to open-language learners
  const stats = useMemo(() => {
    const total = openUsers.length;
    const lockedCount = openUsers.filter((u) => u.isLocked).length;
    const activeToday = openUsers.filter((u) => {
      if (!u.lastSyncAt) return false;
      return new Date(u.lastSyncAt).toDateString() === new Date().toDateString();
    }).length;

    let totalWordsLearned = 0;
    openUsers.forEach((u) => {
      totalWordsLearned += u.vocabLearnedCount;
    });

    return {
      total,
      lockedCount,
      activeToday,
      totalWordsLearned,
    };
  }, [openUsers]);

  // Merged curriculums (Default + System + User synced) for resolving learned vocab details
  const mergedCurriculums = useMemo(() => {
    const map = new Map<string, Curriculum>();
    (DEFAULT_VOCABULARY.curriculums || []).forEach((dc) => map.set(dc.id, dc));
    systemCurriculums.forEach((sc) => map.set(sc.id, sc));
    if (userDetail?.data && Array.isArray(userDetail.data.curriculums)) {
      userDetail.data.curriculums.forEach((uc: Curriculum) => {
        if (uc?.id) map.set(uc.id, uc);
      });
    }
    return Array.from(map.values());
  }, [userDetail, systemCurriculums]);

  // Learned vocabulary list ONLY (from progress where learned === true), scoped to open languages
  const learnedVocabList = useMemo<LearnedVocabEntry[]>(() => {
    if (!userDetail) return [];
    const progress = userDetail.data.progress || {};
    const userActiveLang = userDetail.data.settings?.activeLangCode || "ja";

    const vocabLookup = new Map<
      string,
      {
        kanji?: string;
        hiragana?: string;
        meaning?: string;
        sourceType: LearnedSourceType;
        sourceId: string;
        sourceName: string;
        lessonName?: string;
        lang: string;
      }
    >();

    mergedCurriculums.forEach((c) => {
      const curLang = inferLangCode(c.lang, c.id, "ja");
      (c.lessons || []).forEach((l) => {
        (l.vocabulary || []).forEach((v) => {
          vocabLookup.set(v.id, {
            kanji: v.kanji,
            hiragana: v.hiragana,
            meaning: v.meaning,
            sourceType: "curriculum",
            sourceId: `cur:${c.id}`,
            sourceName: c.name,
            lessonName: l.name,
            lang: curLang,
          });
        });
      });
    });

    const notebooks = Array.isArray(userDetail.data.notebooks)
      ? userDetail.data.notebooks
      : [];
    notebooks.forEach(
      (nb: {
        id?: string;
        name?: string;
        lang?: string;
        language?: string;
        vocabulary?: Array<{ id: string; kanji?: string; hiragana?: string; meaning?: string }>;
      }) => {
        const nbId = nb.id || nb.name || "default";
        const nbLang = inferLangCode(nb.lang || nb.language, nbId, userActiveLang);
        (nb.vocabulary || []).forEach((v) => {
          if (!vocabLookup.has(v.id)) {
            vocabLookup.set(v.id, {
              kanji: v.kanji,
              hiragana: v.hiragana,
              meaning: v.meaning,
              sourceType: "notebook",
              sourceId: `nb:${nbId}`,
              sourceName: nb.name || "Sổ tay cá nhân",
              lang: nbLang,
            });
          }
        });
      }
    );

    const entries: LearnedVocabEntry[] = [];
    Object.entries(progress).forEach(([id, p]) => {
      if (!p?.learned) return;
      const info = vocabLookup.get(id);
      const lang = info?.lang || inferLangCode(undefined, id, userActiveLang);
      if (openLangCodes.size > 0 && !openLangCodes.has(lang)) {
        return;
      }
      const word = info?.kanji || info?.hiragana || id;
      const reading =
        info?.kanji && info?.hiragana && info.kanji !== info.hiragana ? info.hiragana : "";
      entries.push({
        id,
        word,
        reading,
        meaning: info?.meaning || "Chưa có nghĩa trong dữ liệu giáo trình",
        sourceType: info?.sourceType || "other",
        sourceId: info?.sourceId || "other",
        sourceName: info?.sourceName || "Tiến độ đã lưu",
        lessonName: info?.lessonName,
        lang,
        learnedAt: p.learnedAt,
      });
    });

    entries.sort((a, b) => {
      const ta = a.learnedAt ? new Date(a.learnedAt).getTime() : 0;
      const tb = b.learnedAt ? new Date(b.learnedAt).getTime() : 0;
      return tb - ta;
    });

    return entries;
  }, [userDetail, mergedCurriculums, openLangCodes]);

  // Count learned words per open language
  const learnedLangCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    openLanguages.forEach((l) => {
      counts[l.code] = 0;
    });
    learnedVocabList.forEach((item) => {
      counts[item.lang] = (counts[item.lang] || 0) + 1;
    });
    return counts;
  }, [learnedVocabList, openLanguages]);

  // Step 1: filter learned vocab by language
  const learnedByLang = useMemo(() => {
    if (learnedLangFilter === "all") return learnedVocabList;
    return learnedVocabList.filter((item) => item.lang === learnedLangFilter);
  }, [learnedVocabList, learnedLangFilter]);

  // Counts by source type within selected language
  const learnedSourceTypeCounts = useMemo(() => {
    let curriculum = 0;
    let notebook = 0;
    learnedByLang.forEach((item) => {
      if (item.sourceType === "curriculum") curriculum += 1;
      else if (item.sourceType === "notebook") notebook += 1;
    });
    return { all: learnedByLang.length, curriculum, notebook };
  }, [learnedByLang]);

  // Step 2: filter learned vocab by source type (curriculum / notebook)
  const learnedByType = useMemo(() => {
    if (learnedSourceTypeFilter === "all") return learnedByLang;
    return learnedByLang.filter((item) => item.sourceType === learnedSourceTypeFilter);
  }, [learnedByLang, learnedSourceTypeFilter]);

  // Available specific curriculums / notebooks to filter within current language & type
  const availableSources = useMemo<SourceOption[]>(() => {
    const map = new Map<string, SourceOption>();
    learnedByType.forEach((item) => {
      if (item.sourceType === "other") return;
      const existing = map.get(item.sourceId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(item.sourceId, {
          id: item.sourceId,
          name: item.sourceName,
          type: item.sourceType,
          lang: item.lang,
          count: 1,
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [learnedByType]);

  // Reset specific source filter if no longer valid
  useEffect(() => {
    if (
      learnedSourceIdFilter !== "all" &&
      !availableSources.some((s) => s.id === learnedSourceIdFilter)
    ) {
      setLearnedSourceIdFilter("all");
    }
  }, [learnedSourceIdFilter, availableSources]);

  // Step 3: filter by specific curriculum/notebook + search term
  const filteredLearnedVocab = useMemo(() => {
    let list = learnedByType;
    if (learnedSourceIdFilter !== "all") {
      list = list.filter((item) => item.sourceId === learnedSourceIdFilter);
    }
    if (!learnedSearch.trim()) return list;
    const term = learnedSearch.toLowerCase().trim();
    return list.filter(
      (item) =>
        item.word.toLowerCase().includes(term) ||
        item.reading.toLowerCase().includes(term) ||
        item.meaning.toLowerCase().includes(term) ||
        item.sourceName.toLowerCase().includes(term) ||
        (item.lessonName || "").toLowerCase().includes(term) ||
        item.id.toLowerCase().includes(term)
    );
  }, [learnedByType, learnedSourceIdFilter, learnedSearch]);

  const getOpenLanguageInfo = (code?: string) => {
    const resolvedCode = code || "ja";
    return (
      openLanguages.find((l) => l.code === resolvedCode) ||
      supportedLanguages.find((l) => l.code === resolvedCode)
    );
  };

  if (loadingUsers) {
    return (
      <div className="w-full px-4 py-20 text-center">
        <FullScreenLoading
          show={true}
          delayMs={5000}
          title="Đang tải Admin Dashboard..."
          subtitle="Hệ thống đang chờ phản hồi từ API Backend, quá trình này lâu hơn bình thường."
          onRetry={loadUsers}
        />
        <div className="bg-white rounded-3xl p-12 border border-[#EAECEF] shadow-2xs max-w-sm mx-auto flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-[#C81E45] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-600 font-bold animate-pulse">Đang tải danh sách người dùng...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-center p-6 max-w-md mx-auto">
        <span className="text-5xl mb-4">⛔</span>
        <h1 className="text-xl font-extrabold text-gray-900">Truy Cập Bị Từ Chối</h1>
        <p className="text-sm text-gray-500 mt-2 leading-relaxed">
          Tài khoản của bạn không được phân quyền Quản trị viên (is_admin = false).
          Vui lòng đăng nhập tài khoản admin để truy cập khu vực này.
        </p>
        <Link
          href="/"
          className="mt-6 px-5 py-2.5 bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-sm rounded-xl shadow-sm transition-colors"
        >
          Quay lại Trang chủ
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-7 min-h-screen pb-28 space-y-6">
      {/* Header Banner - LearnD Crimson Editorial */}
      <div className="bg-[#FFF5F6] rounded-2xl border border-[#FBD5DC] p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-[#FBD5DC] text-[#C81E45] rounded-lg text-[11px] font-bold uppercase tracking-wide">
            🛡️ LearnD Administrator
          </span>
          <h1 className="text-2xl sm:text-[26px] font-black text-gray-900 mt-2 tracking-tight">
            Bảng Điều Khiển Quản Trị Viên
          </h1>
          <p className="text-sm text-gray-600 mt-1 leading-relaxed">
            Quản lý tài khoản học viên theo các ngôn ngữ đang mở, khóa/mở khóa hoặc xóa tài khoản và theo dõi từ vựng đã học.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadUsers}
            className="px-4 py-2.5 bg-white hover:bg-gray-50 text-gray-800 font-bold text-xs rounded-xl transition border border-[#EAECEF] cursor-pointer"
          >
            🔄 Tải lại dữ liệu
          </button>
          <Link
            href="/settings"
            className="px-4 py-2.5 bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs rounded-xl transition shadow-sm"
          >
            ⚙️ Cài đặt tài khoản
          </Link>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF]">
          <div className="text-gray-400 text-[11px] font-bold uppercase tracking-wider">
            Học viên (Ngôn ngữ đang mở)
          </div>
          <div className="text-2xl font-black text-gray-900 mt-1">{stats.total}</div>
          <div className="text-xs text-gray-500 mt-1 truncate">
            {openLanguages.map((l) => `${l.flag} ${l.name}`).join(" · ") || "Chưa mở ngôn ngữ"}
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF]">
          <div className="text-gray-400 text-[11px] font-bold uppercase tracking-wider">
            Hoạt động hôm nay
          </div>
          <div className="text-2xl font-black text-[#C81E45] mt-1">{stats.activeToday}</div>
          <div className="text-xs text-emerald-600 font-semibold mt-1">✓ Đồng bộ dữ liệu mới</div>
        </div>
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF]">
          <div className="text-gray-400 text-[11px] font-bold uppercase tracking-wider">
            Tài khoản bị khóa
          </div>
          <div className="text-2xl font-black text-red-600 mt-1">{stats.lockedCount}</div>
          <div className="text-xs text-gray-500 mt-1">Đang bị vô hiệu hóa truy cập</div>
        </div>
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF]">
          <div className="text-gray-400 text-[11px] font-bold uppercase tracking-wider">
            Tổng từ vựng đã học
          </div>
          <div className="text-2xl font-black text-[#C81E45] mt-1">{stats.totalWordsLearned}</div>
          <div className="text-xs text-gray-500 mt-1">Từ các học viên đang hiển thị</div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-2xl text-xs font-bold flex items-center justify-between gap-2">
          <span>✕ {error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-500 hover:text-red-700 cursor-pointer px-1.5"
          >
            ✕
          </button>
        </div>
      )}

      {actionNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-bold flex items-center justify-between gap-2">
          <span>✓ {actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-emerald-600 hover:text-emerald-800 cursor-pointer px-1.5"
          >
            ✕
          </button>
        </div>
      )}

      {/* View Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#EAECEF] pb-3">
        <button
          type="button"
          onClick={() => setAdminView("users")}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer flex items-center gap-2 ${
            adminView === "users"
              ? "bg-[#C81E45] text-white shadow-sm"
              : "bg-white text-gray-700 hover:bg-gray-50 border border-[#EAECEF]"
          }`}
        >
          <span>👥</span>
          <span>Học viên & Từ vựng đã học</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold ${
              adminView === "users" ? "bg-white/20 text-white" : "bg-gray-100 text-gray-600"
            }`}
          >
            {openUsers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAdminView("curriculums")}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer flex items-center gap-2 ${
            adminView === "curriculums"
              ? "bg-[#C81E45] text-white shadow-sm"
              : "bg-white text-gray-700 hover:bg-gray-50 border border-[#EAECEF]"
          }`}
        >
          <span>📚</span>
          <span>Giáo trình Hệ thống</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold ${
              adminView === "curriculums" ? "bg-white/20 text-white" : "bg-gray-100 text-gray-600"
            }`}
          >
            {registryBooks.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setAdminView("config")}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer flex items-center gap-2 ${
            adminView === "config"
              ? "bg-[#C81E45] text-white shadow-sm"
              : "bg-white text-gray-700 hover:bg-gray-50 border border-[#EAECEF]"
          }`}
        >
          <span>⚙️</span>
          <span>Cấu hình Hệ thống</span>
        </button>

        <button
          type="button"
          onClick={() => setAdminView("backup")}
          className={`px-4 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer flex items-center gap-2 ${
            adminView === "backup"
              ? "bg-[#C81E45] text-white shadow-sm"
              : "bg-white text-gray-700 hover:bg-gray-50 border border-[#EAECEF]"
          }`}
        >
          <span>💾</span>
          <span>Sao Lưu, Phục Hồi & Đồng Bộ DB</span>
        </button>
      </div>

      {adminView === "users" ? (
        /* Main Grid: Open-language User List & Learned Vocabulary Detail */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left column: Users list (only open languages) */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-2xl p-5 border border-[#EAECEF]">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-extrabold text-sm text-gray-900">Danh sách Học viên</h3>
                <span className="text-[11px] px-2 py-0.5 bg-[#FFF1F3] text-[#C81E45] rounded-lg font-bold">
                  {filteredUsers.length} học viên
                </span>
              </div>

              {/* Open Languages Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5 mb-3">
                <button
                  type="button"
                  onClick={() => setUserLangFilter("all")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    userLangFilter === "all"
                      ? "bg-[#C81E45] text-white"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  Tất cả ({openUsers.length})
                </button>
                {openLanguages.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setUserLangFilter(lang.code)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                      userLangFilter === lang.code
                        ? "bg-[#C81E45] text-white"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                    }`}
                  >
                    <span>{lang.flag}</span>
                    <span>{lang.name}</span>
                    <span className="opacity-80">({openLangCounts[lang.code] || 0})</span>
                  </button>
                ))}
              </div>

              {/* Search Input */}
              <div className="mb-4">
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Tìm theo username hoặc ID..."
                  className="w-full text-xs border border-[#EAECEF] rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-[#C81E45] bg-[#FAFAFB]"
                />
              </div>

              {/* List items */}
              <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1 no-scrollbar">
                {openLanguages.length === 0 ? (
                  <div className="text-center py-8 text-xs text-gray-400 italic">
                    Hiện không có ngôn ngữ nào đang mở.
                  </div>
                ) : filteredUsers.length === 0 ? (
                  <div className="text-center py-8 text-xs text-gray-400 italic">
                    Không tìm thấy học viên nào thuộc ngôn ngữ đang mở.
                  </div>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelected = selectedUserId === u.id;
                    const langInfo = getOpenLanguageInfo(u.activeLanguage);
                    const isLockBusy = lockingUserId === u.id;
                    const isDeleteBusy = deletingUserId === u.id;
                    const isBusy = isLockBusy || isDeleteBusy;

                    return (
                      <div
                        key={u.id}
                        className={`w-full p-3 rounded-2xl border transition-all flex items-center justify-between gap-2 ${
                          isSelected
                            ? "bg-[#FFF5F6] border-[#FBD5DC]"
                            : u.isLocked
                            ? "bg-red-50/40 border-red-200/80 hover:bg-red-50/70"
                            : "bg-white border-[#EAECEF] hover:bg-gray-50"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => loadUserDetail(u.id)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-extrabold text-sm text-gray-900 truncate">
                              {u.username}
                            </span>
                            {u.isLocked && (
                              <span className="px-1.5 py-0.5 bg-red-100 text-red-700 text-[10px] font-bold rounded-md">
                                🔒 Đã khóa
                              </span>
                            )}
                          </div>
                          <div className="flex items-center flex-wrap gap-2 mt-1">
                            {langInfo && (
                              <span className="text-[11px] font-semibold text-gray-700 bg-gray-100 px-2 py-0.5 rounded-md">
                                {langInfo.flag} {langInfo.name}
                              </span>
                            )}
                            <span className="text-[11px] font-bold text-[#C81E45]">
                              📚 {u.vocabLearnedCount} từ
                            </span>
                            <span className="text-[11px] font-semibold text-gray-600 bg-gray-100 px-1.5 py-0.5 rounded-md tabular-nums">
                              💻 {u.activeDeviceCount ?? 0}/2 thiết bị
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-400 mt-1">
                            {u.lastSyncAt
                              ? `Đồng bộ: ${new Date(u.lastSyncAt).toLocaleDateString("vi-VN")}`
                              : "Chưa đồng bộ"}
                          </p>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleLockUser(u)}
                            title={u.isLocked ? "Mở khóa tài khoản" : "Khóa tài khoản"}
                            className={`px-2 py-1.5 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                              u.isLocked
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                            }`}
                          >
                            {isLockBusy ? "..." : u.isLocked ? "🔓 Mở" : "🔒 Khóa"}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteUser(u)}
                            title="Xóa vĩnh viễn tài khoản"
                            className="px-2 py-1.5 rounded-xl text-[11px] font-bold border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {isDeleteBusy ? "..." : "🗑️"}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right column: User Details (Profile + ONLY Learned Vocabulary with filters) */}
          <div className="lg:col-span-8">
            <FullScreenLoading
              show={loadingDetail}
              title="Đang tải từ vựng đã học của học viên..."
              subtitle="Đang kết nối API Server để truy xuất danh sách từ vựng đã học của học viên."
              onRetry={() => selectedUserId && loadUserDetail(selectedUserId)}
            />

            {loadingDetail ? (
              <div className="bg-white rounded-2xl p-16 border border-[#EAECEF] text-center flex flex-col items-center justify-center gap-3 min-h-[420px]">
                <div className="w-8 h-8 border-3 border-[#C81E45] border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-gray-500 font-bold animate-pulse">
                  Đang tải thông tin từ vựng đã học...
                </p>
              </div>
            ) : userDetail ? (
              <div className="space-y-4">
                {/* Profile Card with Lock/Unlock & Delete Actions */}
                <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#EAECEF] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-xl font-black text-gray-900">
                        {userDetail.user.username}
                      </h2>
                      {userDetail.user.isLocked ? (
                        <span className="px-2.5 py-0.5 bg-red-100 text-red-700 text-[11px] font-bold rounded-lg">
                          🔒 Đã khóa
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold rounded-lg">
                          ● Đang hoạt động
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-400 mt-1 font-mono truncate">
                      ID: {userDetail.user.id}
                    </p>
                    <div className="flex flex-wrap items-center gap-2.5 mt-2.5">
                      {(() => {
                        const lang = getOpenLanguageInfo(userDetail.data.settings?.activeLangCode || "ja");
                        return lang ? (
                          <span className="px-2.5 py-1 bg-gray-100 text-gray-700 text-xs font-bold rounded-lg">
                            {lang.flag} {lang.name}
                          </span>
                        ) : null;
                      })()}
                      <span className="px-2.5 py-1 bg-[#FFF1F3] text-[#C81E45] text-xs font-bold rounded-lg">
                        📚 {learnedVocabList.length} từ vựng đã học
                      </span>
                      <span className="text-xs text-gray-400">
                        Đăng ký:{" "}
                        {new Date(userDetail.user.createdAt).toLocaleDateString("vi-VN")}
                      </span>
                    </div>
                  </div>

                  {!userDetail.user.isAdmin && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={
                          lockingUserId === userDetail.user.id ||
                          deletingUserId === userDetail.user.id
                        }
                        onClick={() => handleToggleLockUser(userDetail.user)}
                        className={`px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 border ${
                          userDetail.user.isLocked
                            ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
                            : "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200"
                        }`}
                      >
                        {lockingUserId === userDetail.user.id
                          ? "Đang cập nhật..."
                          : userDetail.user.isLocked
                          ? "🔓 Mở khóa tài khoản"
                          : "🔒 Khóa tài khoản"}
                      </button>

                      <button
                        type="button"
                        disabled={
                          lockingUserId === userDetail.user.id ||
                          deletingUserId === userDetail.user.id
                        }
                        onClick={() => handleDeleteUser(userDetail.user)}
                        className="px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700"
                      >
                        {deletingUserId === userDetail.user.id
                          ? "Đang xóa..."
                          : "🗑️ Xóa tài khoản"}
                      </button>
                    </div>
                  )}
                </div>

                {/* Active Logged-in Devices Card (stored in user_sessions) */}
                <div className="bg-white rounded-2xl p-5 border border-[#EAECEF] space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h3 className="text-sm font-extrabold text-gray-900">
                        Thiết bị đang đăng nhập
                      </h3>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Thông tin thiết bị được lưu trong database (giới hạn tối đa {userDetail.maxDevices || 2} thiết bị).
                      </p>
                    </div>
                    <span className="px-2.5 py-1 bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-xs font-extrabold rounded-xl tabular-nums">
                      {(userDetail.sessions || []).length} / {userDetail.maxDevices || 2} thiết bị
                    </span>
                  </div>

                  {!userDetail.sessions || userDetail.sessions.length === 0 ? (
                    <div className="p-3.5 rounded-xl bg-[#FAFAFB] border border-[#EAECEF] text-xs text-gray-400">
                      Hiện không có thiết bị nào đang đăng nhập.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {userDetail.sessions.map((session) => (
                        <div
                          key={session.sessionId}
                          className="p-3 rounded-xl bg-[#FAFAFB] border border-[#EAECEF] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-gray-900">
                                {session.deviceType === "mobile"
                                  ? "📱"
                                  : session.deviceType === "tablet"
                                  ? "📲"
                                  : session.deviceType === "extension"
                                  ? "🧩"
                                  : "💻"}{" "}
                                {session.deviceName}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[10px] font-semibold">
                                {session.browser} · {session.os}
                              </span>
                            </div>
                            <div className="text-[11px] text-gray-500 flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-1">
                              {session.ipAddress && <span>IP: {session.ipAddress}</span>}
                              <span>
                                Đăng nhập: {new Date(session.createdAt).toLocaleString("vi-VN")}
                              </span>
                              <span>
                                Hoạt động: {new Date(session.lastActiveAt).toLocaleString("vi-VN")}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={revokingSessionId === session.sessionId}
                            onClick={() =>
                              handleRevokeUserSession(
                                userDetail.user.id,
                                session.sessionId,
                                session.deviceName
                              )
                            }
                            className="self-start sm:self-auto px-3 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            {revokingSessionId === session.sessionId
                              ? "Đang đăng xuất..."
                              : "Đăng xuất thiết bị"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* ONLY Learned Vocabulary Section with Language + Curriculum/Notebook Filters */}
                <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#EAECEF] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EAECEF] pb-4">
                    <div>
                      <h3 className="text-base font-extrabold text-gray-900">
                        Từ vựng đã học
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Lọc theo ngôn ngữ đang mở, giáo trình hoặc sổ tay cá nhân của học viên.
                      </p>
                    </div>
                    <span className="self-start sm:self-auto px-3 py-1 bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-xs font-extrabold rounded-xl">
                      {filteredLearnedVocab.length} / {learnedVocabList.length} từ
                    </span>
                  </div>

                  {learnedVocabList.length > 0 && (
                    <div className="space-y-3 bg-[#FAFAFB] p-3.5 rounded-xl border border-[#EAECEF]">
                      {/* Row 1: Filter by Open Languages */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mr-1">
                          Ngôn ngữ:
                        </span>
                        <button
                          type="button"
                          onClick={() => setLearnedLangFilter("all")}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                            learnedLangFilter === "all"
                              ? "bg-[#C81E45] text-white"
                              : "bg-white text-gray-600 border border-[#EAECEF] hover:bg-gray-100"
                          }`}
                        >
                          🌐 Tất cả ({learnedVocabList.length})
                        </button>
                        {openLanguages.map((lang) => (
                          <button
                            key={lang.code}
                            type="button"
                            onClick={() => setLearnedLangFilter(lang.code)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                              learnedLangFilter === lang.code
                                ? "bg-[#C81E45] text-white"
                                : "bg-white text-gray-600 border border-[#EAECEF] hover:bg-gray-100"
                            }`}
                          >
                            <span>{lang.flag}</span>
                            <span>{lang.name}</span>
                            <span className="opacity-80">({learnedLangCounts[lang.code] || 0})</span>
                          </button>
                        ))}
                      </div>

                      {/* Row 2: Filter by Source Type (Curriculum vs Notebook) */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mr-1">
                          Nguồn:
                        </span>
                        <button
                          type="button"
                          onClick={() => setLearnedSourceTypeFilter("all")}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                            learnedSourceTypeFilter === "all"
                              ? "bg-gray-900 text-white"
                              : "bg-white text-gray-600 border border-[#EAECEF] hover:bg-gray-100"
                          }`}
                        >
                          Tất cả ({learnedSourceTypeCounts.all})
                        </button>
                        <button
                          type="button"
                          onClick={() => setLearnedSourceTypeFilter("curriculum")}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                            learnedSourceTypeFilter === "curriculum"
                              ? "bg-[#C81E45] text-white"
                              : "bg-white text-gray-600 border border-[#EAECEF] hover:bg-gray-100"
                          }`}
                        >
                          📚 Giáo trình ({learnedSourceTypeCounts.curriculum})
                        </button>
                        <button
                          type="button"
                          onClick={() => setLearnedSourceTypeFilter("notebook")}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                            learnedSourceTypeFilter === "notebook"
                              ? "bg-amber-600 text-white"
                              : "bg-white text-gray-600 border border-[#EAECEF] hover:bg-gray-100"
                          }`}
                        >
                          📓 Sổ tay ({learnedSourceTypeCounts.notebook})
                        </button>
                      </div>

                      {/* Row 3: Specific Curriculums & Notebooks Filter */}
                      {availableSources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#EAECEF]">
                          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mr-1">
                            Chi tiết:
                          </span>
                          <button
                            type="button"
                            onClick={() => setLearnedSourceIdFilter("all")}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                              learnedSourceIdFilter === "all"
                                ? "bg-gray-800 text-white"
                                : "bg-white text-gray-600 border border-[#EAECEF] hover:bg-gray-100"
                            }`}
                          >
                            Tất cả ({learnedByType.length})
                          </button>
                          {availableSources.map((src) => {
                            const isActive = learnedSourceIdFilter === src.id;
                            return (
                              <button
                                key={src.id}
                                type="button"
                                onClick={() => setLearnedSourceIdFilter(src.id)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1 max-w-full ${
                                  isActive
                                    ? src.type === "notebook"
                                      ? "bg-amber-600 text-white"
                                      : "bg-[#C81E45] text-white"
                                    : "bg-white text-gray-700 border border-[#EAECEF] hover:bg-gray-100"
                                }`}
                              >
                                <span>{src.type === "notebook" ? "📓" : "📚"}</span>
                                <span className="truncate max-w-[200px]">{src.name}</span>
                                <span className="opacity-80">({src.count})</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Search input */}
                      <div className="pt-1">
                        <input
                          type="text"
                          value={learnedSearch}
                          onChange={(e) => setLearnedSearch(e.target.value)}
                          placeholder="Tìm từ vựng, cách đọc, nghĩa, giáo trình hoặc sổ tay..."
                          className="w-full text-xs border border-[#EAECEF] rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-[#C81E45] bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {learnedVocabList.length === 0 ? (
                    <div className="text-center py-14 text-sm text-gray-400">
                      Học viên này chưa học từ vựng nào thuộc các ngôn ngữ đang mở.
                    </div>
                  ) : filteredLearnedVocab.length === 0 ? (
                    <div className="text-center py-10 text-sm text-gray-400">
                      Không có từ vựng đã học nào khớp với bộ lọc hiện tại.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[540px] overflow-y-auto pr-1 no-scrollbar">
                      {filteredLearnedVocab.map((item) => {
                        const langInfo = getOpenLanguageInfo(item.lang);
                        return (
                          <div
                            key={item.id}
                            className="p-4 rounded-xl border border-[#EAECEF] bg-[#FAFAFB]/60 hover:border-[#FBD5DC] hover:bg-[#FFF5F6]/40 transition-colors flex flex-col justify-between gap-2"
                          >
                            <div>
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {langInfo && (
                                    <span className="px-1.5 py-0.5 bg-white border border-[#EAECEF] text-gray-700 text-[10px] font-bold rounded-md">
                                      {langInfo.flag} {langInfo.name}
                                    </span>
                                  )}
                                  {item.sourceType === "curriculum" ? (
                                    <span className="px-1.5 py-0.5 bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold rounded-md">
                                      📚 Giáo trình
                                    </span>
                                  ) : item.sourceType === "notebook" ? (
                                    <span className="px-1.5 py-0.5 bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold rounded-md">
                                      📓 Sổ tay
                                    </span>
                                  ) : (
                                    <span className="px-1.5 py-0.5 bg-gray-100 text-gray-600 text-[10px] font-bold rounded-md">
                                      Tiến độ
                                    </span>
                                  )}
                                </div>
                                <span className="shrink-0 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold rounded-md">
                                  ✓ Đã học
                                </span>
                              </div>

                              {item.reading && (
                                <div className="text-[11px] font-medium text-gray-400">
                                  {item.reading}
                                </div>
                              )}
                              <div className="text-base font-extrabold text-gray-900 break-words">
                                {item.word}
                              </div>
                              <p className="text-sm font-bold text-[#C81E45] mt-1">
                                {item.meaning}
                              </p>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EAECEF] text-[11px] text-gray-500">
                              <span className="truncate font-medium">
                                {item.sourceName}
                                {item.lessonName ? ` • ${item.lessonName}` : ""}
                              </span>
                              {item.learnedAt && (
                                <span className="shrink-0 text-gray-400">
                                  {new Date(item.learnedAt).toLocaleDateString("vi-VN")}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl p-16 border border-[#EAECEF] text-center flex flex-col items-center justify-center gap-3 min-h-[420px]">
                <span className="text-4xl">📚</span>
                <h3 className="font-bold text-gray-900 text-base">Chưa chọn Học viên</h3>
                <p className="text-sm text-gray-500 max-w-sm">
                  Chọn một học viên ở cột bên trái để xem từ vựng đã học, lọc theo ngôn ngữ / giáo trình / sổ tay hoặc khóa/xóa tài khoản.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : adminView === "curriculums" ? (
        /* System Curriculum Registry View */
        <SystemCurriculumRegistryPanel />
      ) : adminView === "config" ? (
        /* System Configuration View */
        <div className="space-y-6">
          {/* Open / Coming Soon Languages Control */}
          <LanguageStatusSettingsPanel />

          {/* Nav Menu Settings Panel (with dev features controls) */}
          <NavMenuSettingsPanel />

          {/* Sample Curriculum Display Settings */}
          <CurriculumDisplaySettings />
        </div>
      ) : (
        /* Database Backup, Restore & Sync View - Admin Only */
        <div className="space-y-6">
          <div className="bg-white rounded-2xl p-6 border border-[#EAECEF]">
            <h2 className="text-base font-extrabold text-gray-900 mb-1 flex items-center gap-2">
              <span>💾</span>
              <span>Quản Lý Sao Lưu, Phục Hồi & Đồng Bộ System Database</span>
            </h2>
            <p className="text-xs text-gray-500 mb-6">
              Công cụ dành riêng cho Quản trị viên: Xuất/Nhập toàn bộ Database hệ thống (bao gồm tất cả học viên & bảng dữ liệu Cloud), tạo Snapshot và đồng bộ 2 chiều.
            </p>
            <ExportImportPanel />
          </div>

          <div className="bg-white rounded-2xl p-6 border border-[#EAECEF]">
            <BackupHistoryPanel />
          </div>
        </div>
      )}
    </div>
  );
}

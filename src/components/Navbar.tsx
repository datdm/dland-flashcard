"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, useEffect, Suspense } from "react";
import SyncDialog from "./SyncDialog";
import LanguageSelectModal from "./LanguageSelectModal";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { useAuth } from "@/context/AuthContext";
import { useNavMenuSettings } from "@/hooks/useNavMenuSettings";
import {
  BrandLogoIcon,
  NavHrefIcon,
  ChevronsUpDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  UserIcon,
  RefreshIcon,
  HomeIcon,
  BookOpenIcon,
  BarChartIcon,
  BookmarkIcon,
} from "./NavIcons";

export type NavGroupKey = "study" | "practice" | "personal";

export interface NavItem {
  id?: string;
  href: string;
  label: string;
  icon: string;
  group?: NavGroupKey;
  /** Label shown in the highlighted overview pill inside a drill-down submenu (e.g. "Trang Giáo trình") */
  overviewLabel?: string;
  /** Optional short pill tag shown beside label (e.g. "N5", "N4") */
  shortTag?: string;
  /** Optional status badge (e.g. "Sắp ra mắt") */
  badge?: string;
  isComingSoon?: boolean;
  isDevOnly?: boolean;
  openInNewTab?: boolean;
  /** Recursive nested submenu children (supports unlimited depth) */
  children?: NavItem[];
}

const JA_CURRICULUM_CHILDREN: NavItem[] = [
  {
    id: "ja-n5",
    href: "/curriculum?level=N5",
    label: "Sơ cấp nền tảng",
    icon: "📚",
    shortTag: "N5",
  },
  {
    id: "ja-n4",
    href: "/curriculum?level=N4",
    label: "Sơ trung cấp",
    icon: "📚",
    shortTag: "N4",
  },
  {
    id: "ja-n3",
    href: "/curriculum?level=N3",
    label: "Trung cấp thực chiến",
    icon: "📚",
    shortTag: "N3",
  },
  {
    id: "ja-n2",
    href: "/curriculum?level=N2",
    label: "Trung cao cấp",
    icon: "📚",
    shortTag: "N2",
  },
];

const JA_EXAM_CHILDREN: NavItem[] = [
  {
    id: "exam-n5",
    href: "/exam?level=N5",
    label: "Sơ cấp",
    icon: "📝",
    shortTag: "N5",
  },
  {
    id: "exam-n4",
    href: "/exam?level=N4",
    label: "Sơ trung cấp",
    icon: "📝",
    shortTag: "N4",
  },
  {
    id: "exam-n3",
    href: "/exam?level=N3",
    label: "Trung cấp",
    icon: "📝",
    shortTag: "N3",
  },
  {
    id: "exam-n2",
    href: "/exam?level=N2",
    label: "Trung cao cấp",
    icon: "📝",
    shortTag: "N2",
  },
  {
    id: "exam-n1",
    href: "/exam?level=N1",
    label: "Cao cấp",
    icon: "📝",
    shortTag: "N1",
  },
];

const JA_ENTERTAINMENT_CHILDREN: NavItem[] = [
  {
    id: "entertainment-battle",
    href: "/battle",
    label: "Đấu trường online",
    icon: "⚔️",
    shortTag: "1v1",
  },
  {
    id: "entertainment-monster-shooter",
    href: "/monster-shooter",
    label: "Bắn Quái Vật",
    icon: "🎯",
    shortTag: "10 màn",
  },
  {
    id: "entertainment-shiritori",
    href: "/shiritori",
    label: "Nối chữ Shiritori",
    icon: "🔗",
    shortTag: "Đấu AI",
  },
];

function SearchParamsSync({ onChange }: { onChange: (search: string) => void }) {
  const searchParams = useSearchParams();
  const str = searchParams.toString();
  useEffect(() => {
    onChange(str);
  }, [str, onChange]);
  return null;
}

function isHrefActive(href: string, pathname: string, currentSearch: string): boolean {
  if (!href) return false;
  if (href.includes("?")) {
    const [targetPath, targetQuery] = href.split("?");
    if (pathname !== targetPath) return false;
    const currentParams = new URLSearchParams(currentSearch);
    const targetParams = new URLSearchParams(targetQuery);
    for (const [k, v] of targetParams.entries()) {
      if (currentParams.get(k) !== v) return false;
    }
    return true;
  }
  if (href === "/") return pathname === "/";
  if (href === "/curriculum" || href === "/exam") {
    return pathname === href && !currentSearch;
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isBranchActive(item: NavItem, pathname: string, currentSearch: string): boolean {
  if (isHrefActive(item.href, pathname, currentSearch)) return true;
  if (
    (item.href === "/curriculum" || item.href === "/exam") &&
    (pathname === item.href || pathname.startsWith(`${item.href}/`))
  ) {
    return true;
  }
  if (item.href.includes("?")) {
    const [targetPath, targetQuery] = item.href.split("?");
    if (pathname === targetPath) {
      const currentParams = new URLSearchParams(currentSearch);
      const targetParams = new URLSearchParams(targetQuery);
      let allMatch = true;
      for (const [k, v] of targetParams.entries()) {
        if (currentParams.get(k) !== v) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) return true;
    }
  }
  if (item.children?.length) {
    return item.children.some((child) => isBranchActive(child, pathname, currentSearch));
  }
  return false;
}

const NAV_GROUP_LABELS: Record<NavGroupKey, string> = {
  study: "HỌC TẬP",
  practice: "LUYỆN TẬP",
  personal: "CÁ NHÂN",
};

const NAV_GROUP_ORDER: NavGroupKey[] = ["study", "practice", "personal"];

function inferNavGroup(item: NavItem): NavGroupKey {
  if (item.group) return item.group;
  const href = item.href;
  if (
    href === "/" ||
    href === "/search" ||
    href.startsWith("/curriculum") ||
    href.startsWith("/exam") ||
    href === "/grammar" ||
    href === "/kanji" ||
    href === "/vocabulary"
  ) {
    return "study";
  }
  if (
    href.startsWith("/practice") ||
    href.startsWith("/entertainment") ||
    href.startsWith("/battle") ||
    href.startsWith("/monster-shooter") ||
    href.startsWith("/shiritori") ||
    href === "/conjugation" ||
    href === "/translate" ||
    href.startsWith("/flashcard") ||
    href === "/shadowing" ||
    href === "/kaiwa" ||
    href === "/ipa"
  ) {
    return "practice";
  }
  return "personal";
}

function getLangBadgeCode(code: string): string {
  if (code === "ja") return "JP";
  return code.toUpperCase();
}

function getLangRoadmapSubtitle(code: string): string {
  switch (code) {
    case "en":
      return "Lộ trình IELTS 7.0";
    case "de":
      return "Lộ trình Goethe";
    case "ko":
      return "Lộ trình TOPIK";
    case "zh":
      return "Lộ trình HSK";
    case "ja":
    default:
      return "Lộ trình JLPT";
  }
}

export function getNavItemsForLanguage(langCode: string): NavItem[] {
  switch (langCode) {
    case "en":
      return [
        { href: "/", label: "Trang chủ", icon: "🏠", group: "study" },
        { href: "/search", label: "Tra cứu từ điển", icon: "🔍", group: "study" },
        { href: "/curriculum", label: "Lộ trình IELTS 7.0", icon: "📚", group: "study" },
        { href: "/practice", label: "Luyện chuyên sâu", icon: "🏆", group: "practice" },
        { href: "/translate", label: "Dịch văn bản", icon: "🌐", group: "practice" },
        { href: "/flashcard/all", label: "Ôn tập Flashcard", icon: "🎴", group: "practice" },
        { href: "/notebooks", label: "Sổ tay Tiếng Anh", icon: "📓", group: "personal" },
        { href: "/history", label: "Lịch sử học tập", icon: "📊", group: "personal" },
        { href: "/shadowing", label: "Shadowing Video", icon: "🎬", group: "practice", isDevOnly: true },
        { href: "/ipa", label: "Luyện phát âm IPA", icon: "🎙️", group: "practice", isDevOnly: true },
        { href: "/grammar", label: "Ngữ pháp Tiếng Anh", icon: "📖", group: "study", isDevOnly: true },
        { href: "/vocabulary", label: "Kho Từ Vựng Tiếng Anh", icon: "📝", group: "study", isDevOnly: true },
        { href: "/admin", label: "Quản trị hệ thống", icon: "🛡️", group: "personal", isDevOnly: true },
        { href: "/practice/ai-voice-room", label: "Phòng Luyện Voice AI", icon: "🎙️", group: "practice", isComingSoon: true, isDevOnly: true },
        { href: "/practice/mock-interview", label: "Phỏng Vấn Xin Việc AI", icon: "💼", group: "practice", isComingSoon: true, isDevOnly: true },
        { href: "/profile", label: "Hồ sơ cá nhân", icon: "👤", group: "personal" },
        { href: "/settings", label: "Cài đặt hệ thống", icon: "⚙️", group: "personal" },
      ];

    case "de":
      return [
        { href: "/", label: "Trang chủ", icon: "🏠", group: "study" },
        { href: "/search", label: "Tra cứu từ điển", icon: "🔍", group: "study" },
        { href: "/curriculum", label: "Giáo trình Tiếng Đức", icon: "📚", group: "study" },
        { href: "/practice", label: "Luyện chuyên sâu", icon: "🏆", group: "practice" },
        { href: "/translate", label: "Dịch văn bản", icon: "🌐", group: "practice" },
        { href: "/flashcard/all", label: "Ôn tập Flashcard", icon: "🎴", group: "practice" },
        { href: "/notebooks", label: "Sổ tay Tiếng Đức", icon: "📓", group: "personal" },
        { href: "/history", label: "Lịch sử học tập", icon: "📊", group: "personal" },
        { href: "/shadowing", label: "Shadowing Video", icon: "🎬", group: "practice", isDevOnly: true },
        { href: "/grammar", label: "Ngữ pháp Tiếng Đức", icon: "📖", group: "study", isDevOnly: true },
        { href: "/vocabulary", label: "Kho Từ Vựng Tiếng Đức", icon: "📝", group: "study", isDevOnly: true },
        { href: "/admin", label: "Quản trị hệ thống", icon: "🛡️", group: "personal", isDevOnly: true },
        { href: "/profile", label: "Hồ sơ cá nhân", icon: "👤", group: "personal" },
        { href: "/settings", label: "Cài đặt hệ thống", icon: "⚙️", group: "personal" },
      ];

    case "ko":
      return [
        { href: "/", label: "Trang chủ", icon: "🏠", group: "study" },
        { href: "/search", label: "Tra cứu từ điển", icon: "🔍", group: "study" },
        { href: "/curriculum", label: "Giáo trình TOPIK", icon: "📚", group: "study" },
        { href: "/translate", label: "Dịch văn bản", icon: "🌐", group: "practice" },
        { href: "/flashcard/all", label: "Ôn tập Flashcard", icon: "🎴", group: "practice" },
        { href: "/notebooks", label: "Sổ tay Tiếng Hàn", icon: "📓", group: "personal" },
        { href: "/history", label: "Lịch sử học tập", icon: "📊", group: "personal" },
        { href: "/shadowing", label: "Shadowing Video", icon: "🎬", group: "practice", isDevOnly: true },
        { href: "/grammar", label: "Ngữ pháp Tiếng Hàn", icon: "📖", group: "study", isDevOnly: true },
        { href: "/vocabulary", label: "Kho Từ Vựng Tiếng Hàn", icon: "📝", group: "study", isDevOnly: true },
        { href: "/admin", label: "Quản trị hệ thống", icon: "🛡️", group: "personal", isDevOnly: true },
        { href: "/profile", label: "Hồ sơ cá nhân", icon: "👤", group: "personal" },
        { href: "/settings", label: "Cài đặt hệ thống", icon: "⚙️", group: "personal" },
      ];

    case "zh":
      return [
        { href: "/", label: "Trang chủ", icon: "🏠", group: "study" },
        { href: "/search", label: "Tra cứu từ điển", icon: "🔍", group: "study" },
        { href: "/curriculum", label: "Giáo trình HSK", icon: "📚", group: "study" },
        { href: "/translate", label: "Dịch văn bản", icon: "🌐", group: "practice" },
        { href: "/flashcard/all", label: "Ôn tập Flashcard", icon: "🎴", group: "practice" },
        { href: "/notebooks", label: "Sổ tay Tiếng Trung", icon: "📓", group: "personal" },
        { href: "/history", label: "Lịch sử học tập", icon: "📊", group: "personal" },
        { href: "/shadowing", label: "Shadowing Video", icon: "🎬", group: "practice", isDevOnly: true },
        { href: "/grammar", label: "Ngữ pháp Tiếng Trung", icon: "📖", group: "study", isDevOnly: true },
        { href: "/kanji", label: "Hán tự Hanzi", icon: "🉐", group: "study", isDevOnly: true },
        { href: "/vocabulary", label: "Kho Từ Vựng Tiếng Trung", icon: "📝", group: "study", isDevOnly: true },
        { href: "/admin", label: "Quản trị hệ thống", icon: "🛡️", group: "personal", isDevOnly: true },
        { href: "/profile", label: "Hồ sơ cá nhân", icon: "👤", group: "personal" },
        { href: "/settings", label: "Cài đặt hệ thống", icon: "⚙️", group: "personal" },
      ];

    case "ja":
    default:
      return [
        { href: "/", label: "Trang chủ", icon: "🏠", group: "study" },
        { href: "/search", label: "Tra cứu từ điển", icon: "🔍", group: "study" },
        {
          href: "/curriculum",
          label: "Giáo trình (N5–N2)",
          icon: "📚",
          group: "study",
          overviewLabel: "Trang Giáo trình",
          children: JA_CURRICULUM_CHILDREN,
        },
        {
          href: "/exam",
          label: "Luyện thi JLPT",
          icon: "📝",
          group: "study",
          overviewLabel: "Trang Luyện thi JLPT",
          children: JA_EXAM_CHILDREN,
        },
        {
          href: "/entertainment",
          label: "Giải trí",
          icon: "🎮",
          group: "practice",
          overviewLabel: "Trang Giải trí",
          children: JA_ENTERTAINMENT_CHILDREN,
        },
        { href: "/practice", label: "Luyện chuyên sâu", icon: "🏆", group: "practice" },
        { href: "/conjugation", label: "Luyện chia 13 thể", icon: "🔀", group: "practice" },
        { href: "/translate", label: "Dịch văn bản", icon: "🌐", group: "practice" },
        { href: "/flashcard/all", label: "Ôn tập Flashcard", icon: "🎴", group: "practice" },
        { href: "/notebooks", label: "Sổ tay Tiếng Nhật", icon: "📓", group: "personal" },
        { href: "/history", label: "Lịch sử học tập", icon: "📊", group: "personal" },
        { href: "/shadowing", label: "Shadowing Video", icon: "🎬", group: "practice", isDevOnly: true },
        { href: "/kaiwa", label: "Lộ trình Kaiwa", icon: "🗣️", group: "practice", isDevOnly: true },
        { href: "/grammar", label: "Ngữ pháp JLPT", icon: "📖", group: "study", isDevOnly: true },
        { href: "/kanji", label: "Tập viết Kanji", icon: "🉐", group: "study", isDevOnly: true },
        { href: "/vocabulary", label: "Kho Từ Vựng Tiếng Nhật", icon: "📝", group: "study", isDevOnly: true },
        { href: "/admin", label: "Quản trị hệ thống", icon: "🛡️", group: "personal", isDevOnly: true },
        { href: "/practice/ai-voice-room", label: "Phòng Luyện Voice AI", icon: "🎙️", group: "practice", isComingSoon: true, isDevOnly: true },
        { href: "/practice/mock-interview", label: "Phỏng Vấn Xin Việc AI", icon: "💼", group: "practice", isComingSoon: true, isDevOnly: true },
        { href: "/profile", label: "Hồ sơ cá nhân", icon: "👤", group: "personal" },
        { href: "/settings", label: "Cài đặt hệ thống", icon: "⚙️", group: "personal" },
      ];
  }
}

export default function Navbar() {
  const pathname = usePathname();
  const [showSyncDialog, setShowSyncDialog] = useState(false);
  const [showLangModal, setShowLangModal] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [menuStack, setMenuStack] = useState<NavItem[]>([]);
  const [currentSearch, setCurrentSearch] = useState("");
  const { activeLanguage, primaryLangCode, isLanguageChosen } = useLanguageSetting();

  useEffect(() => {
    setIsMobileDrawerOpen(false);
  }, [pathname, currentSearch]);

  // Reset submenu drill-down when switching active language
  useEffect(() => {
    setMenuStack([]);
  }, [activeLanguage.code]);

  useEffect(() => {
    if (isMobileDrawerOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isMobileDrawerOpen]);

  const { user, isAuthenticated, openAuthModal, logout } = useAuth();
  const isAdmin = !!user?.isAdmin;

  const navItems = getNavItemsForLanguage(activeLanguage.code);
  const { isVisible, isItemDevOnly } = useNavMenuSettings();
  const visibleNavItems = navItems.filter((item) => {
    const defaultDev = !!item.isDevOnly || !!item.isComingSoon;
    const isDev = isItemDevOnly(activeLanguage.code, item.href, defaultDev);
    if (isDev) return false;
    return isVisible(activeLanguage.code, item.href, isAdmin, defaultDev);
  });

  const rawDisplayNavItems = isLanguageChosen
    ? visibleNavItems
    : visibleNavItems.filter((item) => item.href === "/" || item.href === "/settings");

  const settingsItem = rawDisplayNavItems.find((item) => item.href === "/settings");
  const otherDisplayItems = rawDisplayNavItems.filter((item) => item.href !== "/settings");
  const displayNavItems = settingsItem ? [...otherDisplayItems, settingsItem] : rawDisplayNavItems;

  const groupedItems = NAV_GROUP_ORDER.map((groupKey) => ({
    key: groupKey,
    label: NAV_GROUP_LABELS[groupKey],
    items: displayNavItems.filter((item) => inferNavGroup(item) === groupKey),
  })).filter((g) => g.items.length > 0);

  const findActiveNavItem = (items: NavItem[]): NavItem | undefined => {
    for (const item of items) {
      if (item.children?.length) {
        const childMatch = findActiveNavItem(item.children);
        if (childMatch) return childMatch;
      }
      if (
        item.href === "/"
          ? pathname === "/"
          : pathname === item.href || (item.href !== "/" && pathname.startsWith(`${item.href}/`))
      ) {
        return item;
      }
    }
    return undefined;
  };

  const activeNavItem = findActiveNavItem(navItems);

  useEffect(() => {
    if (activeNavItem && typeof document !== "undefined") {
      document.title = `${activeNavItem.label} | LearnD - Học ngôn ngữ mọi thứ mà bạn biết`;
    }
  }, [activeNavItem, pathname]);

  useEffect(() => {
    const saved = localStorage.getItem("sidebar_collapsed");
    if (saved === "true") setIsCollapsed(true);

    const handleOpenLangModal = () => setShowLangModal(true);
    window.addEventListener("open-language-modal", handleOpenLangModal);
    return () => {
      window.removeEventListener("open-language-modal", handleOpenLangModal);
    };
  }, []);

  useEffect(() => {
    if (!isLanguageChosen) {
      setIsMobileDrawerOpen(false);
    }
  }, [isLanguageChosen]);

  useEffect(() => {
    const mainEl = document.getElementById("main-content");
    if (mainEl) {
      mainEl.classList.remove("md:pl-64", "md:pl-20", "md:pl-60", "md:pl-[72px]");
      if (isLanguageChosen) {
        if (isCollapsed) {
          mainEl.classList.add("md:pl-[72px]");
        } else {
          mainEl.classList.add("md:pl-60");
        }
      }
    }
  }, [isCollapsed, isLanguageChosen]);

  const toggleSidebar = () => {
    const newVal = !isCollapsed;
    setIsCollapsed(newVal);
    if (newVal) {
      setMenuStack([]);
    }
    localStorage.setItem("sidebar_collapsed", String(newVal));
  };

  const openSubmenu = (item: NavItem) => {
    if (isCollapsed) {
      setIsCollapsed(false);
      localStorage.setItem("sidebar_collapsed", "false");
    }
    setMenuStack((prev) => [...prev, item]);
  };

  const popSubmenu = () => {
    setMenuStack((prev) => prev.slice(0, -1));
  };

  const currentSubmenuParent = menuStack.length > 0 ? menuStack[menuStack.length - 1] : null;
  const previousSubmenuLabel =
    menuStack.length > 1 ? menuStack[menuStack.length - 2].label : "Danh mục chính";

  const renderDrilldownSubmenu = (isMobile: boolean) => {
    if (!currentSubmenuParent) return null;
    const overviewHref = currentSubmenuParent.href;
    const overviewLabel =
      currentSubmenuParent.overviewLabel || `Trang ${currentSubmenuParent.label}`;
    const isOverviewActive = isHrefActive(overviewHref, pathname, currentSearch);

    return (
      <div className="flex flex-col flex-1 min-h-0 animate-in fade-in slide-in-from-right-2 duration-150">
        {/* Submenu Header with Back Action */}
        <div className="pb-2.5 mb-3 border-b border-[#EAECEF] space-y-1">
          <button
            type="button"
            onClick={popSubmenu}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6B7280] hover:text-[#C81E45] transition-colors cursor-pointer px-1 py-0.5 -ml-1 rounded-md"
          >
            <ChevronLeftIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{previousSubmenuLabel}</span>
          </button>
          <div className="px-1 flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-extrabold text-[#111827] tracking-tight truncate">
              {currentSubmenuParent.label}
            </h3>
            {currentSubmenuParent.shortTag && (
              <span className="px-2 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[10px] font-bold shrink-0">
                {currentSubmenuParent.shortTag}
              </span>
            )}
          </div>
        </div>

        {/* Highlighted Overview Link Pill (Matches Reference UI) */}
        <Link
          href={overviewHref}
          onClick={() => {
            if (isMobile) setIsMobileDrawerOpen(false);
          }}
          className={`mb-2.5 flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-bold transition-colors ${
            isOverviewActive
              ? "bg-[#C81E45] text-white shadow-2xs"
              : "bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45]"
          }`}
        >
          <span className="truncate">{overviewLabel}</span>
          <span className="text-sm leading-none shrink-0" aria-hidden="true">
            →
          </span>
        </Link>

        {/* Submenu Children List */}
        <div className="space-y-1 overflow-y-auto flex-1 pr-0.5 no-scrollbar">
          {(currentSubmenuParent.children || []).map((child) => {
            const hasGrandChildren = Boolean(child.children && child.children.length > 0);
            const active = hasGrandChildren
              ? isBranchActive(child, pathname, currentSearch)
              : isHrefActive(child.href, pathname, currentSearch);
            const key = child.id || child.href + child.label;

            if (hasGrandChildren) {
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => openSubmenu(child)}
                  className={`w-full group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] transition-all cursor-pointer text-left ${
                    active
                      ? "bg-[#FFF1F3]/80 text-[#C81E45] font-semibold border border-[#FBD5DC]/70"
                      : "text-[#374151] hover:text-[#111827] hover:bg-[#F3F4F6] font-medium border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {child.shortTag && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                          active
                            ? "bg-[#C81E45] text-white"
                            : "bg-[#F3F4F6] text-[#4B5563] group-hover:bg-white"
                        }`}
                      >
                        {child.shortTag}
                      </span>
                    )}
                    <span className="truncate leading-snug">{child.label}</span>
                  </div>
                  <ChevronRightIcon
                    className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                      active ? "text-[#C81E45]" : "text-[#9CA3AF] group-hover:text-[#4B5563]"
                    }`}
                  />
                </button>
              );
            }

            return (
              <Link
                key={key}
                href={child.href}
                onClick={() => {
                  if (isMobile) setIsMobileDrawerOpen(false);
                }}
                className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] transition-all ${
                  active
                    ? "bg-[#FFF1F3] text-[#C81E45] font-semibold border border-[#FBD5DC]/80"
                    : "text-[#374151] hover:text-[#111827] hover:bg-[#F3F4F6] font-medium border border-transparent"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {child.shortTag && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                        active
                          ? "bg-[#C81E45] text-white"
                          : "bg-[#F3F4F6] text-[#4B5563] group-hover:bg-white"
                      }`}
                    >
                      {child.shortTag}
                    </span>
                  )}
                  <span className="truncate leading-snug">{child.label}</span>
                </div>
                {child.badge && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[9.5px] font-bold shrink-0">
                    {child.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </div>
    );
  };

  const handleSyncClick = () => {
    setShowSyncDialog(true);
  };

  const handleLogout = () => {
    if (confirm("Bạn có chắc muốn đăng xuất?")) {
      logout();
    }
  };

  const langBadgeCode = getLangBadgeCode(activeLanguage.code);
  const langRoadmap = getLangRoadmapSubtitle(activeLanguage.code);

  // Hide main app navbar when user has not chosen a learning language yet
  // (LanguageLandingPage renders its own dedicated navbar)
  if (!isLanguageChosen) {
    return (
      <>
        <SyncDialog
          isOpen={showSyncDialog}
          onClose={() => setShowSyncDialog(false)}
          onSyncComplete={() => window.location.reload()}
        />
        <LanguageSelectModal
          isOpen={showLangModal}
          onClose={() => setShowLangModal(false)}
        />
      </>
    );
  }

  return (
    <>
      <Suspense fallback={null}>
        <SearchParamsSync onChange={setCurrentSearch} />
      </Suspense>

      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden md:flex fixed top-0 left-0 bottom-0 ${
          isCollapsed ? "w-[72px] px-2.5 py-4" : "w-60 px-3.5 py-4"
        } bg-white border-r border-[#EAECEF] flex-col justify-between z-30 transition-all duration-300`}
      >
        <div className="flex flex-col flex-1 min-h-0 w-full">
          {/* Brand Row + Collapse Toggle */}
          <div className={`flex items-center ${isCollapsed ? "justify-center" : "justify-between"} mb-4 px-1`}>
            <Link href="/" className="flex items-center gap-2.5 min-w-0 group">
              <div className="w-8 h-8 shrink-0 rounded-xl bg-[#C81E45] flex items-center justify-center text-white shadow-xs group-hover:bg-[#A61738] transition-colors">
                <BrandLogoIcon className="w-[18px] h-[18px]" />
              </div>
              {!isCollapsed && (
                <div className="min-w-0 leading-tight">
                  <div className="font-extrabold text-[#111827] text-[15px] tracking-tight truncate">
                    LearnD
                  </div>
                  <div className="text-[10px] text-[#6B7280] font-medium truncate">
                    Học ngôn ngữ mọi thứ mà bạn biết
                  </div>
                </div>
              )}
            </Link>

            {!isCollapsed && (
              <button
                type="button"
                onClick={toggleSidebar}
                className="w-6 h-6 rounded-full border border-[#EAECEF] bg-white hover:bg-gray-50 text-[#6B7280] hover:text-[#111827] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title="Thu gọn thanh bên"
              >
                <ChevronLeftIcon className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {isCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              className="mx-auto mb-3 w-7 h-7 rounded-full border border-[#EAECEF] bg-white hover:bg-gray-50 text-[#6B7280] hover:text-[#111827] flex items-center justify-center transition-colors cursor-pointer"
              title="Mở rộng thanh bên"
            >
              <ChevronRightIcon className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Language Switcher Pill Card (Under Brand - Exact Mockup Placement) */}
          <button
            type="button"
            onClick={() => setShowLangModal(true)}
            title={isCollapsed ? `${activeLanguage.name} — Đổi ngôn ngữ` : "Đổi ngôn ngữ học tập"}
            className={`w-full mb-5 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] hover:bg-[#F3F4F6] hover:border-[#FBD5DC] transition-all flex items-center cursor-pointer ${
              isCollapsed ? "justify-center p-1.5" : "justify-between px-2.5 py-2 gap-2.5"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#C81E45] text-white font-bold text-xs flex items-center justify-center shrink-0 tracking-wide">
                {isLanguageChosen ? langBadgeCode : "GL"}
              </div>
              {!isCollapsed && (
                <div className="text-left min-w-0">
                  <div className="text-xs font-bold text-[#111827] truncate leading-tight flex items-center gap-1">
                    <span className="truncate">{isLanguageChosen ? activeLanguage.name : "Chọn ngôn ngữ"}</span>
                    {isLanguageChosen && primaryLangCode === activeLanguage.code && (
                      <span title="Ngôn ngữ học chính" className="text-amber-500 text-[11px] shrink-0">★</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#6B7280] truncate leading-tight mt-0.5">
                    {isLanguageChosen ? langRoadmap : "Nhấn để chọn"}
                  </div>
                </div>
              )}
            </div>
            {!isCollapsed && <ChevronsUpDownIcon className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />}
          </button>

          {/* Grouped Navigation Sections OR Drilled-Down Submenu */}
          {!isCollapsed && currentSubmenuParent ? (
            renderDrilldownSubmenu(false)
          ) : (
            <nav className="space-y-4 overflow-y-auto flex-1 pr-0.5 no-scrollbar">
              {groupedItems.map((group) => (
                <div key={group.key} className="space-y-0.5">
                  {!isCollapsed && (
                    <div className="px-2.5 pb-1.5 text-[10px] font-bold text-[#9CA3AF] uppercase tracking-[0.08em]">
                      {group.label}
                    </div>
                  )}
                  {group.items.map((item) => {
                    const { href, label } = item;
                    const hasChildren = Boolean(item.children && item.children.length > 0);
                    const isActive = hasChildren
                      ? isBranchActive(item, pathname, currentSearch)
                      : pathname === href || (href !== "/" && pathname.startsWith(href));

                    if (hasChildren) {
                      return (
                        <button
                          key={href + label}
                          type="button"
                          onClick={() => openSubmenu(item)}
                          title={isCollapsed ? label : undefined}
                          className={`w-full group relative flex items-center gap-2.5 py-2 rounded-xl text-[13px] transition-all cursor-pointer ${
                            isCollapsed ? "justify-center px-0" : "px-2.5"
                          } ${
                            isActive
                              ? "bg-[#FFF1F3] text-[#C81E45] font-semibold border border-[#FBD5DC]/70"
                              : "text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6]/80 font-medium border border-transparent"
                          }`}
                        >
                          {isActive && !isCollapsed && (
                            <span className="absolute -left-3.5 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-[#C81E45]" />
                          )}
                          <NavHrefIcon
                            href={href}
                            className={`w-[16px] h-[16px] shrink-0 ${
                              isActive ? "text-[#C81E45]" : "text-[#6B7280]"
                            }`}
                          />
                          {!isCollapsed && (
                            <>
                              <span className="flex-1 text-left whitespace-nowrap overflow-hidden text-ellipsis leading-snug">
                                {label}
                              </span>
                              <ChevronRightIcon
                                className={`w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                                  isActive
                                    ? "text-[#C81E45]"
                                    : "text-[#9CA3AF] group-hover:text-[#4B5563]"
                                }`}
                              />
                            </>
                          )}
                        </button>
                      );
                    }

                    return (
                      <Link
                        key={href + label}
                        href={href}
                        target={item.openInNewTab ? "_blank" : undefined}
                        rel={item.openInNewTab ? "noopener noreferrer" : undefined}
                        title={isCollapsed ? label : undefined}
                        className={`relative flex items-center gap-2.5 py-2 rounded-xl text-[13px] transition-all cursor-pointer ${
                          isCollapsed ? "justify-center px-0" : "px-2.5"
                        } ${
                          isActive
                            ? "bg-[#FFF1F3] text-[#C81E45] font-semibold border border-[#FBD5DC]/70"
                            : "text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6]/80 font-medium border border-transparent"
                        }`}
                      >
                        {isActive && !isCollapsed && (
                          <span className="absolute -left-3.5 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-[#C81E45]" />
                        )}
                        <NavHrefIcon
                          href={href}
                          className={`w-[16px] h-[16px] shrink-0 ${
                            isActive ? "text-[#C81E45]" : "text-[#6B7280]"
                          }`}
                        />
                        {!isCollapsed && (
                          <span className="whitespace-nowrap overflow-hidden text-ellipsis leading-snug">
                            {label}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          )}
        </div>

        {/* Bottom Pinned Account Card (Exact Mockup Design) */}
        <div className="pt-3 mt-2 border-t border-[#EAECEF] shrink-0">
          {isAuthenticated && user ? (
            isCollapsed ? (
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={handleSyncClick}
                  className="w-9 h-9 rounded-xl bg-[#F8F9FA] hover:bg-[#F3F4F6] border border-[#EAECEF] text-[#4B5563] flex items-center justify-center cursor-pointer"
                  title="Đồng bộ dữ liệu"
                >
                  <RefreshIcon className="w-4 h-4" />
                </button>
                <Link
                  href="/profile"
                  className="w-9 h-9 rounded-xl bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] font-bold text-xs flex items-center justify-center overflow-hidden hover:ring-2 hover:ring-[#C81E45]/20 transition-all"
                  title={`Hồ sơ cá nhân (${user.displayName || user.username})`}
                >
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.displayName || user.username}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    (user.displayName || user.username).slice(0, 1).toUpperCase()
                  )}
                </Link>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#EAECEF] bg-white p-3 space-y-2.5">
                <Link
                  href="/profile"
                  className="flex items-center gap-2.5 min-w-0 group rounded-xl -m-1 p-1 hover:bg-[#F8F9FA] transition-colors"
                  title="Mở hồ sơ cá nhân"
                >
                  <div className="w-8 h-8 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] font-bold text-xs flex items-center justify-center shrink-0 overflow-hidden">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.displayName || user.username}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      (user.displayName || user.username).slice(0, 1).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#111827] group-hover:text-[#C81E45] truncate leading-tight transition-colors">
                      {user.displayName || user.username}
                    </p>
                    <p className="text-[10px] text-[#6B7280] mt-0.5 leading-tight truncate">
                      {user.isAdmin ? "Quản trị viên" : user.email || "Hồ sơ cá nhân"}
                    </p>
                  </div>
                </Link>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSyncClick}
                    className="flex-1 py-1.5 px-2.5 rounded-xl bg-[#F8F9FA] hover:bg-[#F3F4F6] border border-[#EAECEF] text-[#374151] text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RefreshIcon className="w-3.5 h-3.5 text-[#6B7280]" />
                    <span>Đồng bộ</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="py-1.5 px-2.5 rounded-xl bg-[#FFF1F3] hover:bg-[#FFE4E8] border border-[#FBD5DC] text-[#C81E45] text-[11px] font-semibold transition-colors cursor-pointer"
                  >
                    Thoát
                  </button>
                </div>
              </div>
            )
          ) : isCollapsed ? (
            <button
              type="button"
              onClick={() => openAuthModal("Đăng nhập để lưu từ vựng, quản lý sổ tay và đồng bộ tiến độ học tập")}
              className="w-full h-10 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Đăng nhập"
            >
              <UserIcon className="w-4 h-4" />
            </button>
          ) : (
            <div className="rounded-2xl border border-[#EAECEF] bg-white p-3 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#FFF1F3] text-[#C81E45] flex items-center justify-center shrink-0">
                  <UserIcon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#111827] truncate leading-tight">Tài khoản học viên</p>
                  <p className="text-[10px] text-[#6B7280] truncate mt-0.5 leading-tight">Đăng nhập để lưu tiến độ</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openAuthModal("Đăng nhập để lưu từ vựng, quản lý sổ tay và đồng bộ tiến độ học tập")}
                className="w-full py-2 bg-[#C81E45] hover:bg-[#A61738] text-white rounded-xl transition-colors text-xs font-bold cursor-pointer"
              >
                Đăng nhập
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between bg-white border-b border-[#EAECEF] px-3.5 h-14">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsMobileDrawerOpen(true)}
            className="w-9 h-9 rounded-xl bg-[#F8F9FA] hover:bg-[#FFF1F3] text-[#374151] hover:text-[#C81E45] flex items-center justify-center text-base font-bold border border-[#EAECEF] transition-colors shrink-0 cursor-pointer"
            title="Mở menu danh mục"
          >
            ☰
          </button>
          <Link href="/" className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-[#C81E45] flex items-center justify-center text-white shrink-0">
              <BrandLogoIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-extrabold text-[#111827] tracking-tight">
                LearnD
              </div>
              <div className="truncate text-[9.5px] font-medium text-[#6B7280] hidden xs:block">
                Học ngôn ngữ mọi thứ mà bạn biết
              </div>
            </div>
          </Link>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowLangModal(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#FFF1F3] hover:bg-[#FFE4E8] text-[#C81E45] rounded-xl font-bold text-xs border border-[#FBD5DC] transition-all cursor-pointer"
            title="Đổi ngôn ngữ học tập"
          >
            <span className="text-[11px] font-extrabold uppercase">{langBadgeCode}</span>
            <ChevronsUpDownIcon className="w-3 h-3" />
          </button>

          {isAuthenticated && user ? (
            <button
              type="button"
              onClick={handleSyncClick}
              className="w-8 h-8 bg-[#F8F9FA] hover:bg-[#F3F4F6] text-[#4B5563] rounded-xl flex items-center justify-center border border-[#EAECEF] shrink-0 cursor-pointer"
              title="Đồng bộ dữ liệu"
            >
              <RefreshIcon className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal("Đăng nhập để lưu từ vựng và đồng bộ tiến độ học tập")}
              className="h-8 px-3 bg-[#C81E45] hover:bg-[#A61738] text-white rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors"
            >
              Đăng nhập
            </button>
          )}
        </div>
      </header>

      {/* Mobile Left Sidebar Drawer */}
      {isMobileDrawerOpen && (
        <div className="md:hidden fixed inset-0 z-[120] flex animate-in fade-in duration-150">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setIsMobileDrawerOpen(false)}
          />

          <div className="relative w-[82%] max-w-[300px] bg-white h-full shadow-2xl flex flex-col justify-between z-10">
            <div className="p-4 flex flex-col flex-1 min-h-0">
              {/* Drawer Header */}
              <div className="flex items-center justify-between pb-3 border-b border-[#EAECEF] mb-3.5">
                <Link
                  href="/"
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className="flex items-center gap-2.5"
                >
                  <div className="w-8 h-8 rounded-xl bg-[#C81E45] flex items-center justify-center text-white">
                    <BrandLogoIcon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="font-extrabold text-[#111827] text-sm tracking-tight">LearnD</div>
                    <div className="text-[10px] text-[#6B7280] font-medium truncate">Học ngôn ngữ mọi thứ mà bạn biết</div>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className="w-8 h-8 rounded-xl bg-[#F8F9FA] hover:bg-[#F3F4F6] text-[#6B7280] flex items-center justify-center text-sm font-bold cursor-pointer"
                  title="Đóng menu"
                >
                  ✕
                </button>
              </div>

              {/* Language Switcher Card Inside Drawer */}
              <button
                type="button"
                onClick={() => {
                  setShowLangModal(true);
                  setIsMobileDrawerOpen(false);
                }}
                className="w-full mb-4 p-2.5 rounded-xl bg-[#F8F9FA] border border-[#EAECEF] flex items-center justify-between text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#C81E45] text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {langBadgeCode}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#111827] truncate flex items-center gap-1">
                      <span className="truncate">{activeLanguage.name}</span>
                      {primaryLangCode === activeLanguage.code && (
                        <span title="Ngôn ngữ học chính" className="text-amber-500 text-[11px] shrink-0">★</span>
                      )}
                    </p>
                    <p className="text-[11px] text-[#6B7280] truncate">{langRoadmap}</p>
                  </div>
                </div>
                <ChevronsUpDownIcon className="w-4 h-4 text-[#9CA3AF] shrink-0" />
              </button>

              {/* Grouped Navigation Items OR Drilled-Down Submenu */}
              {currentSubmenuParent ? (
                renderDrilldownSubmenu(true)
              ) : (
                <nav className="space-y-4 overflow-y-auto flex-1 pr-1 no-scrollbar">
                  {groupedItems.map((group) => (
                    <div key={group.key} className="space-y-0.5">
                      <div className="px-2 pb-1 text-[10px] font-bold text-[#9CA3AF] uppercase tracking-[0.08em]">
                        {group.label}
                      </div>
                      {group.items.map((item) => {
                        const { href, label } = item;
                        const hasChildren = Boolean(item.children && item.children.length > 0);
                        const isActive = hasChildren
                          ? isBranchActive(item, pathname, currentSearch)
                          : pathname === href || (href !== "/" && pathname.startsWith(href));

                        if (hasChildren) {
                          return (
                            <button
                              key={href + label}
                              type="button"
                              onClick={() => openSubmenu(item)}
                              className={`w-full group flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] transition-all cursor-pointer text-left ${
                                isActive
                                  ? "bg-[#FFF1F3] text-[#C81E45] font-semibold border border-[#FBD5DC]/80"
                                  : "text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] font-medium"
                              }`}
                            >
                              <NavHrefIcon
                                href={href}
                                className={`w-4 h-4 shrink-0 ${isActive ? "text-[#C81E45]" : "text-[#6B7280]"}`}
                              />
                              <span className="flex-1 truncate">{label}</span>
                              <ChevronRightIcon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isActive ? "text-[#C81E45]" : "text-[#9CA3AF]"
                                }`}
                              />
                            </button>
                          );
                        }

                        return (
                          <Link
                            key={href + label}
                            href={href}
                            target={item.openInNewTab ? "_blank" : undefined}
                            rel={item.openInNewTab ? "noopener noreferrer" : undefined}
                            onClick={() => setIsMobileDrawerOpen(false)}
                            className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] transition-all cursor-pointer ${
                              isActive
                                ? "bg-[#FFF1F3] text-[#C81E45] font-semibold border border-[#FBD5DC]/80"
                                : "text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] font-medium"
                            }`}
                          >
                            <NavHrefIcon
                              href={href}
                              className={`w-4 h-4 shrink-0 ${isActive ? "text-[#C81E45]" : "text-[#6B7280]"}`}
                            />
                            <span className="flex-1 truncate">{label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  ))}
                </nav>
              )}
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-[#EAECEF] bg-[#F8F9FA] space-y-2 shrink-0">
              {isAuthenticated && user ? (
                <>
                  <div className="flex items-center justify-between gap-2 pb-1">
                    <Link
                      href="/profile"
                      onClick={() => setIsMobileDrawerOpen(false)}
                      className="flex items-center gap-2 min-w-0 group"
                    >
                      <span className="w-7 h-7 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] font-bold text-xs flex items-center justify-center shrink-0 overflow-hidden">
                        {user.avatarUrl ? (
                          <img
                            src={user.avatarUrl}
                            alt={user.displayName || user.username}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          (user.displayName || user.username).slice(0, 1).toUpperCase()
                        )}
                      </span>
                      <span className="text-xs font-bold text-[#111827] group-hover:text-[#C81E45] truncate">
                        {user.displayName || user.username}
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileDrawerOpen(false);
                        handleLogout();
                      }}
                      className="text-[11px] font-semibold text-[#C81E45] px-2 py-1 rounded-lg hover:bg-[#FFF1F3]"
                    >
                      Đăng xuất
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileDrawerOpen(false);
                      handleSyncClick();
                    }}
                    className="w-full py-2 px-3 bg-white border border-[#EAECEF] text-[#374151] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshIcon className="w-3.5 h-3.5" />
                    <span>Đồng bộ dữ liệu</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    openAuthModal("Đăng nhập để lưu từ vựng và đồng bộ tiến độ học tập");
                  }}
                  className="w-full py-2.5 px-3 bg-[#C81E45] hover:bg-[#A61738] text-white rounded-xl transition text-xs font-bold cursor-pointer"
                >
                  Đăng nhập
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#EAECEF] flex items-center justify-around w-full h-14 px-1 select-none">
        <Link
          href="/"
          className={`flex-1 flex flex-col items-center justify-center py-1 rounded-xl transition-colors ${
            pathname === "/" ? "text-[#C81E45] font-bold" : "text-[#6B7280] hover:text-[#111827]"
          }`}
        >
          <HomeIcon className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 font-medium">Trang chủ</span>
        </Link>

        <Link
          href="/curriculum"
          className={`flex-1 flex flex-col items-center justify-center py-1 rounded-xl transition-colors ${
            pathname.startsWith("/curriculum") ? "text-[#C81E45] font-bold" : "text-[#6B7280] hover:text-[#111827]"
          }`}
        >
          <BookOpenIcon className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 font-medium">Giáo trình</span>
        </Link>

        <Link
          href="/history"
          className={`flex-1 flex flex-col items-center justify-center py-1 rounded-xl transition-colors ${
            pathname.startsWith("/history") ? "text-[#C81E45] font-bold" : "text-[#6B7280] hover:text-[#111827]"
          }`}
        >
          <BarChartIcon className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 font-medium">Lịch sử</span>
        </Link>

        <Link
          href="/notebooks"
          className={`flex-1 flex flex-col items-center justify-center py-1 rounded-xl transition-colors ${
            pathname.startsWith("/notebooks") ? "text-[#C81E45] font-bold" : "text-[#6B7280] hover:text-[#111827]"
          }`}
        >
          <BookmarkIcon className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 font-medium">Sổ tay</span>
        </Link>

        <button
          type="button"
          onClick={() => setIsMobileDrawerOpen(true)}
          className={`flex-1 flex flex-col items-center justify-center py-1 rounded-xl transition-colors cursor-pointer ${
            isMobileDrawerOpen ? "text-[#C81E45] font-bold" : "text-[#6B7280] hover:text-[#111827]"
          }`}
        >
          <span className="text-lg leading-none">☰</span>
          <span className="text-[10px] mt-0.5 font-medium">Menu</span>
        </button>
      </nav>

      {/* Sync Dialog */}
      <SyncDialog
        isOpen={showSyncDialog}
        onClose={() => setShowSyncDialog(false)}
        onSyncComplete={() => window.location.reload()}
      />

      {/* Language Select Modal Dialog */}
      <LanguageSelectModal
        isOpen={showLangModal}
        onClose={() => setShowLangModal(false)}
      />
    </>
  );
}

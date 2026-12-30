"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { useStreak } from "@/hooks/useStreak";
import { useAuth } from "@/context/AuthContext";
import { SearchIcon, FlameIcon } from "./NavIcons";

interface PageMeta {
  section: string;
  title: string;
}

function resolvePageMeta(pathname: string, langName: string): PageMeta {
  if (pathname === "/") return { section: "Học tập", title: "Trang chủ" };
  if (pathname.startsWith("/search")) return { section: "Học tập", title: "Tra cứu từ điển" };
  if (pathname.startsWith("/curriculum")) {
    return {
      section: "Học tập",
      title: langName === "Tiếng Nhật" ? "Giáo trình (N5–N2)" : "Giáo trình",
    };
  }
  if (pathname.startsWith("/exam")) return { section: "Học tập", title: "Luyện thi JLPT" };
  if (pathname.startsWith("/news")) return { section: "Học tập", title: "Đọc báo" };
  if (pathname.startsWith("/grammar")) return { section: "Học tập", title: "Thư viện Ngữ pháp" };
  if (pathname.startsWith("/kanji")) return { section: "Học tập", title: "Thư viện Kanji" };
  if (pathname.startsWith("/vocabulary")) return { section: "Học tập", title: `Kho từ vựng ${langName}` };
  if (pathname.startsWith("/practice")) return { section: "Luyện tập", title: "Luyện chuyên sâu" };
  if (pathname.startsWith("/entertainment")) return { section: "Luyện tập", title: "Giải trí" };
  if (pathname.startsWith("/battle")) return { section: "Giải trí", title: "Đấu trường online" };
  if (pathname.startsWith("/monster-shooter")) return { section: "Giải trí", title: "Bắn Quái Vật" };
  if (pathname.startsWith("/shiritori")) return { section: "Giải trí", title: "Nối chữ Shiritori" };
  if (pathname.startsWith("/temple-run")) return { section: "Giải trí", title: "Temple Run Từ Vựng" };
  if (pathname.startsWith("/conjugation")) return { section: "Luyện tập", title: "Luyện chia 13 thể" };
  if (pathname.startsWith("/translate")) return { section: "Luyện tập", title: "Dịch văn bản" };
  if (pathname.startsWith("/flashcard")) return { section: "Luyện tập", title: "Ôn tập Flashcard" };
  if (pathname.startsWith("/shadowing")) return { section: "Luyện tập", title: "Luyện nghe Shadowing" };
  if (pathname.startsWith("/kaiwa")) return { section: "Luyện tập", title: "Lộ trình Kaiwa" };
  if (pathname.startsWith("/ipa")) return { section: "Luyện tập", title: "Luyện phát âm IPA" };
  if (pathname.startsWith("/notebooks")) return { section: "Cá nhân", title: `Sổ tay ${langName}` };
  if (pathname.startsWith("/history")) return { section: "Cá nhân", title: "Lịch sử học tập" };
  if (pathname.startsWith("/profile")) return { section: "Cá nhân", title: "Hồ sơ cá nhân" };
  if (pathname.startsWith("/settings")) return { section: "Cá nhân", title: "Cài đặt hệ thống" };
  if (pathname.startsWith("/admin")) return { section: "Quản trị", title: "Quản trị hệ thống" };
  if (pathname.startsWith("/blog")) return { section: "Cẩm nang", title: "Blog học ngôn ngữ" };
  return { section: "Học tập", title: "LearnD" };
}

export default function TopHeaderBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { activeLanguage, isLanguageChosen } = useLanguageSetting();
  const { user, isAuthenticated, openAuthModal } = useAuth();
  const streak = useStreak();
  const [quickQuery, setQuickQuery] = useState("");

  useEffect(() => {
    const clearInput = () => setQuickQuery("");
    window.addEventListener("user-logged-out", clearInput);
    window.addEventListener("auth-session-expired", clearInput);
    return () => {
      window.removeEventListener("user-logged-out", clearInput);
      window.removeEventListener("auth-session-expired", clearInput);
    };
  }, []);

  // Hide when no language has been chosen yet (LanguageLandingPage has its own navbar) or on immersive chat pages
  if (!isLanguageChosen) return null;
  if (pathname.startsWith("/chat")) return null;

  const { section, title } = resolvePageMeta(pathname, activeLanguage.name);

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickQuery.trim();
    if (!trimmed) {
      router.push("/search");
      return;
    }
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    setQuickQuery("");
  };

  return (
    <header className="hidden md:flex sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-[#EAECEF] h-[64px] px-6 lg:px-8 items-center justify-between gap-4 shrink-0">
      {/* Left: Section breadcrumb + Page title */}
      <div className="min-w-0">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] font-medium text-[#9CA3AF] leading-tight">
          <Link href="/" className="hover:text-[#C81E45] transition-colors">
            {activeLanguage.name}
          </Link>
          <span className="text-gray-300">/</span>
          <span>{section}</span>
          {pathname !== "/" && (
            <>
              <span className="text-gray-300">/</span>
              <span className="text-[#C81E45] font-semibold truncate">{title}</span>
            </>
          )}
        </nav>
        <h2 className="text-[15px] font-bold text-[#111827] tracking-tight truncate mt-0.5 leading-snug">
          {title}
        </h2>
      </div>

      {/* Right: Quick search input + Streak/Login control */}
      <div className="flex items-center gap-2.5 shrink-0">
        <form onSubmit={handleQuickSearch} className="relative w-52 lg:w-64">
          <SearchIcon className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="Tra nhanh từ vựng..."
            className="w-full h-9 pl-9 pr-3.5 rounded-full bg-[#F3F4F6]/80 hover:bg-[#F3F4F6] focus:bg-white border border-transparent focus:border-[#E5E7EB] text-xs text-[#111827] placeholder-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#C81E45]/10 transition-all"
          />
        </form>

        {isAuthenticated ? (
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/history"
              className="h-9 px-3.5 rounded-full bg-[#FEF3C7] hover:bg-[#FDE68A]/80 border border-[#FDE68A] text-[#92400E] text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0"
              title={`Chuỗi ngày học liên tiếp (${activeLanguage.name})`}
            >
              <FlameIcon className="w-3.5 h-3.5 text-[#D97706]" />
              <span>{streak.currentStreak} ngày</span>
            </Link>
            {user && (
              <Link
                href="/profile"
                className="w-9 h-9 rounded-full bg-[#FFF1F3] hover:ring-2 hover:ring-[#C81E45]/25 border border-[#FBD5DC] text-[#C81E45] font-bold text-xs flex items-center justify-center overflow-hidden transition-all shrink-0"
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
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => openAuthModal("Đăng nhập để lưu tiến độ và đồng bộ trên mọi thiết bị")}
            className="h-9 px-4 rounded-full bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold transition-colors shrink-0 cursor-pointer"
          >
            Đăng nhập
          </button>
        )}
      </div>
    </header>
  );
}

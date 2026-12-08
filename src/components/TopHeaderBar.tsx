"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { useStreak } from "@/hooks/useStreak";
import { useAuth } from "@/context/AuthContext";
import { SearchIcon, FlameIcon, BrandLogoIcon, ChevronsUpDownIcon } from "./NavIcons";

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
  if (pathname.startsWith("/grammar")) return { section: "Học tập", title: "Thư viện Ngữ pháp" };
  if (pathname.startsWith("/kanji")) return { section: "Học tập", title: "Thư viện Kanji" };
  if (pathname.startsWith("/vocabulary")) return { section: "Học tập", title: `Kho từ vựng ${langName}` };
  if (pathname.startsWith("/practice")) return { section: "Luyện tập", title: "Luyện chuyên sâu" };
  if (pathname.startsWith("/conjugation")) return { section: "Luyện tập", title: "Luyện chia 13 thể" };
  if (pathname.startsWith("/translate")) return { section: "Luyện tập", title: "Dịch văn bản" };
  if (pathname.startsWith("/flashcard")) return { section: "Luyện tập", title: "Ôn tập Flashcard" };
  if (pathname.startsWith("/shadowing")) return { section: "Luyện tập", title: "Luyện nghe Shadowing" };
  if (pathname.startsWith("/kaiwa")) return { section: "Luyện tập", title: "Lộ trình Kaiwa" };
  if (pathname.startsWith("/ipa")) return { section: "Luyện tập", title: "Luyện phát âm IPA" };
  if (pathname.startsWith("/notebooks")) return { section: "Cá nhân", title: `Sổ tay ${langName}` };
  if (pathname.startsWith("/history")) return { section: "Cá nhân", title: "Lịch sử học tập" };
  if (pathname.startsWith("/settings")) return { section: "Cá nhân", title: "Cài đặt hệ thống" };
  if (pathname.startsWith("/admin")) return { section: "Quản trị", title: "Quản trị hệ thống" };
  if (pathname.startsWith("/blog")) return { section: "Cẩm nang", title: "Blog học ngôn ngữ" };
  return { section: "Học tập", title: "LearnD" };
}

export default function TopHeaderBar() {
  const pathname = usePathname();
  const router = useRouter();
  const { activeLanguage, isLanguageChosen } = useLanguageSetting();
  const { isAuthenticated, openAuthModal } = useAuth();
  const streak = useStreak();
  const [quickQuery, setQuickQuery] = useState("");

  // Hide on first-time language landing page or immersive chat/live pages
  if (!isLanguageChosen && pathname === "/") return null;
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
      {/* Left: Brand (when logged out & sidebar hidden) + Section breadcrumb + Page title */}
      <div className="flex items-center gap-4 min-w-0">
        {!isAuthenticated && (
          <>
            <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
              <div className="w-8 h-8 rounded-xl bg-[#C81E45] flex items-center justify-center text-white shadow-xs group-hover:bg-[#A61738] transition-colors">
                <BrandLogoIcon className="w-[18px] h-[18px]" />
              </div>
              <div className="leading-tight">
                <div className="font-extrabold text-[#111827] text-sm tracking-tight">LearnD</div>
                <div className="text-[10px] text-[#6B7280] font-medium">
                  Học ngôn ngữ mọi thứ mà bạn biết
                </div>
              </div>
            </Link>
            <div className="h-7 w-px bg-[#EAECEF] shrink-0" />
          </>
        )}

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
      </div>

      {/* Right: Quick search input + Auth/Streak controls */}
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
          <Link
            href="/history"
            className="h-9 px-3.5 rounded-full bg-[#FEF3C7] hover:bg-[#FDE68A]/80 border border-[#FDE68A] text-[#92400E] text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0"
            title="Chuỗi ngày học liên tiếp"
          >
            <FlameIcon className="w-3.5 h-3.5 text-[#D97706]" />
            <span>{streak.currentStreak} ngày</span>
          </Link>
        ) : (
          <>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("open-language-modal"))}
              className="h-9 px-3 rounded-full bg-[#FFF1F3] hover:bg-[#FFE4E8] border border-[#FBD5DC] text-[#C81E45] text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
              title="Đổi ngôn ngữ học tập"
            >
              <span>{activeLanguage.name}</span>
              <ChevronsUpDownIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => openAuthModal("Đăng nhập để mở menu học tập đầy đủ và đồng bộ tiến độ cá nhân")}
              className="h-9 px-4 rounded-full bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold transition-colors shrink-0 cursor-pointer"
            >
              Đăng nhập
            </button>
          </>
        )}
      </div>
    </header>
  );
}

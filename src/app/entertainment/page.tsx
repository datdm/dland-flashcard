"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "@/components/NavIcons";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";

import battleCoverImg from "@/assets/images/game_cover_battle_arena_1797680700455.jpg";
import monsterCoverImg from "@/assets/images/game_cover_monster_shooter_1797680700409.jpg";
import shiritoriCoverImg from "@/assets/images/shiritori_arena_bg_1797672380040.jpg";

interface GameItem {
  id: "temple-run" | "shiritori" | "battle" | "monster-shooter";
  href: string;
  title: string;
  mode: string;
  description: string;
  coverSrc: string;
  coverAlt: string;
  fallbackGradient: string;
  languages: "all" | string[];
}

const GAMES: GameItem[] = [
  {
    id: "temple-run",
    href: "/temple-run",
    title: "Temple Run Từ Vựng",
    mode: "Chạy vô tận · 3 làn",
    description: "Chuyển làn, nhảy rào, trượt xà và chạy qua cổng từ vựng đúng trên đường đền Torii.",
    coverSrc: "/images/game_cover_temple_run.svg",
    coverAlt: "Temple Run Từ Vựng",
    fallbackGradient: "from-[#0F172A] via-[#2D1B4E] to-[#881337]",
    languages: "all",
  },
  {
    id: "shiritori",
    href: "/shiritori",
    title: "Nối chữ Shiritori",
    mode: "Chơi đơn · Đấu AI",
    description: "Nối từ tiếng Nhật cùng Kitsune Sensei, hỗ trợ gõ Romaji, Kana và Kanji.",
    coverSrc: shiritoriCoverImg.src,
    coverAlt: "Nối chữ Shiritori",
    fallbackGradient: "from-[#12192B] via-[#1E2946] to-[#4A1C2C]",
    languages: ["ja"],
  },
  {
    id: "battle",
    href: "/battle",
    title: "Đấu trường online",
    mode: "Đối kháng 1v1",
    description: "Tạo phòng và so tài tốc độ gõ từ vựng trực tiếp cùng bạn bè.",
    coverSrc: battleCoverImg.src,
    coverAlt: "Đấu trường online",
    fallbackGradient: "from-[#191A32] via-[#2B1F3F] to-[#5B182C]",
    languages: ["ja"],
  },
  {
    id: "monster-shooter",
    href: "/monster-shooter",
    title: "Bắn Quái Vật",
    mode: "Chơi đơn · 10 màn",
    description: "Trả lời nhanh từ vựng từ AI, Giáo trình hoặc Sổ tay để hạ quái vật.",
    coverSrc: monsterCoverImg.src,
    coverAlt: "Bắn Quái Vật",
    fallbackGradient: "from-[#131C31] via-[#27203B] to-[#6B1D2F]",
    languages: ["ja"],
  },
];

export default function EntertainmentPage() {
  const { activeLanguage } = useLanguageSetting();
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const visibleGames = useMemo(
    () =>
      GAMES.filter(
        (g) => g.languages === "all" || g.languages.includes(activeLanguage.code)
      ),
    [activeLanguage.code]
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] pb-16">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Giải trí
          </h1>
          <p className="text-sm text-[#6B7280]">
            Chọn trò chơi để luyện từ vựng {activeLanguage.name}.
          </p>
        </header>

        <section
          aria-label="Danh sách trò chơi"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
        >
          {visibleGames.map((game) => (
            <Link
              key={game.id}
              href={game.href}
              className="group bg-white rounded-2xl border border-[#EAECEF] overflow-hidden flex flex-col hover:border-[#D1D5DB] hover:shadow-sm transition-all"
            >
              <div
                className={`relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br ${game.fallbackGradient}`}
              >
                {!failedImages[game.id] && (
                  <img
                    src={game.coverSrc}
                    alt={game.coverAlt}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [game.id]: true }))
                    }
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                )}
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-[#C81E45]">
                    {game.mode}
                  </div>
                  <h2 className="text-lg font-extrabold text-[#111827] tracking-tight">
                    {game.title}
                  </h2>
                  <p className="text-sm text-[#6B7280] leading-relaxed">
                    {game.description}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#F1F3F5] flex items-center justify-between text-sm font-bold text-[#111827] group-hover:text-[#C81E45] transition-colors">
                  <span>Chơi ngay</span>
                  <ChevronRightIcon className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </div>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}

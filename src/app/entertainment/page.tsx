"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BATTLE_API_BASE } from "@/lib/battleApi";
import { BattleRoomSummary } from "@/types/battle";
import {
  SwordsIcon,
  TargetIcon,
  LinkChainIcon,
  ChevronRightIcon,
} from "@/components/NavIcons";

import battleCoverImg from "@/assets/images/game_cover_battle_arena_1797680700455.jpg";
import monsterCoverImg from "@/assets/images/game_cover_monster_shooter_1797680700409.jpg";
import shiritoriCoverImg from "@/assets/images/shiritori_arena_bg_1797672380040.jpg";
import kitsuneAvatarImg from "@/assets/images/shiritori_ai_kitsune_1797672380713.jpg";

type GameFilter = "all" | "solo" | "pvp";

interface ShiritoriSavedStats {
  bestStreak: number;
  bestScore: number;
  totalWordsPlayed: number;
}

interface GameCatalogItem {
  id: "shiritori" | "battle" | "monster-shooter";
  category: "solo" | "pvp";
  href: string;
  title: string;
  subtitleJa?: string;
  kickerParts: string[];
  description: string;
  ctaLabel: string;
  coverSrc: string;
  coverAlt: string;
  fallbackGradient: string;
  highlights: Array<{ label: string; detail: string }>;
}

const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: "shiritori",
    category: "solo",
    href: "/shiritori",
    title: "Nối chữ Shiritori",
    subtitleJa: "しりとり",
    kickerParts: ["Chơi đơn đấu AI", "JLPT N5–N2", "Romaji · Kana · Kanji"],
    description:
      "Đấu trí nối từ truyền thống Nhật Bản cùng Kitsune Sensei trên bàn cờ Karuta. AI dùng từ theo trình độ bạn chọn, còn bạn tự do dùng mọi từ mình nhớ, có gợi ý theo nghĩa và lưu ngay từ mới vào Sổ tay.",
    ctaLabel: "Chơi Shiritori đấu AI",
    coverSrc: shiritoriCoverImg.src,
    coverAlt: "Bàn cờ Karuta trò chơi Nối chữ Shiritori đấu AI",
    fallbackGradient: "from-[#12192B] via-[#1E2946] to-[#4A1C2C]",
    highlights: [
      { label: "Chuẩn luật Nhật", detail: "Xử lý âm kéo dài 「ー」, âm nhỏ ゃ/ゅ/ょ và luật cấm 「ん」." },
      { label: "Gợi ý thông minh", detail: "Gợi ý 3 từ theo nghĩa khi bí và đề xuất từ mới sau mỗi ván thua." },
      { label: "Học ngay trong ván", detail: "Phát âm chuẩn, câu ví dụ tiếng Nhật và lưu thẳng vào Sổ tay." },
    ],
  },
  {
    id: "battle",
    category: "pvp",
    href: "/battle",
    title: "Đấu trường online",
    kickerParts: ["Đối kháng 1v1 thời gian thực", "JLPT N5–N2", "Võ đài 3D"],
    description:
      "Tạo phòng chọn chủ đề giáo trình, trình độ và thanh máu tùy chỉnh để so tài tốc độ gõ từ vựng trực tiếp. Hỗ trợ mời bạn bè bằng mã phòng 6 ký tự và chế độ khán giả theo dõi.",
    ctaLabel: "Vào Đấu trường online",
    coverSrc: battleCoverImg.src,
    coverAlt: "Võ đài đối kháng 1v1 Đấu trường online tiếng Nhật",
    fallbackGradient: "from-[#191A32] via-[#2B1F3F] to-[#5B182C]",
    highlights: [
      { label: "Tùy chỉnh linh hoạt", detail: "Chọn cấp độ N5–N2, chủ đề giáo trình, chế độ chữ viết & HP." },
      { label: "So tài 1v1 trực tiếp", detail: "Gõ chính xác từng ký tự để tung đòn và tích lũy combo." },
      { label: "Phòng riêng & Khán giả", detail: "Chia sẻ mã phòng 6 ký tự hoặc vào xem trực tiếp trận đấu." },
    ],
  },
  {
    id: "monster-shooter",
    category: "solo",
    href: "/monster-shooter",
    title: "Bắn Quái Vật",
    kickerParts: ["Chơi đơn · 10 màn chiến dịch", "20 → 65 từ/màn", "Trắc nghiệm & Gõ ô"],
    description:
      "Tự chọn nguồn từ vựng từ AI, Giáo trình JLPT hoặc Sổ tay cá nhân để phòng thủ qua 10 màn quái vật tăng dần độ khó. Trả lời đúng thật nhanh để bắn hạ quái trước khi chúng áp sát!",
    ctaLabel: "Chơi Bắn Quái Vật",
    coverSrc: monsterCoverImg.src,
    coverAlt: "Trò chơi Bắn Quái Vật học từ vựng 10 màn",
    fallbackGradient: "from-[#131C31] via-[#27203B] to-[#6B1D2F]",
    highlights: [
      { label: "10 màn leo độ khó", detail: "Màn 1 từ 20 từ tăng dần đến Boss cuối Màn 10 với 65 từ." },
      { label: "Nguồn từ đa dạng", detail: "Hỗ trợ từ AI ngẫu nhiên, Giáo trình JLPT hoặc Sổ tay của bạn." },
      { label: "2 kiểu điều khiển", detail: "Chọn nhanh 4 đáp án bằng phím 1–4 hoặc gõ từng ô Kanji/Kana." },
    ],
  },
];

function renderGameIcon(id: GameCatalogItem["id"]) {
  if (id === "battle") return <SwordsIcon className="w-5 h-5" />;
  if (id === "monster-shooter") return <TargetIcon className="w-5 h-5" />;
  return <LinkChainIcon className="w-5 h-5" />;
}

export default function EntertainmentPage() {
  const [filter, setFilter] = useState<GameFilter>("all");
  const [rooms, setRooms] = useState<BattleRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [shiritoriStats, setShiritoriStats] = useState<ShiritoriSavedStats | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    fetch(`${BATTLE_API_BASE}/rooms`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setRooms(Array.isArray(data.rooms) ? data.rooms : []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingRooms(false);
      });

    try {
      const raw = window.localStorage.getItem("learnd-shiritori-stats-v1");
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ShiritoriSavedStats>;
        if ((parsed.totalWordsPlayed || 0) > 0 || (parsed.bestStreak || 0) > 0) {
          setShiritoriStats({
            bestStreak: parsed.bestStreak || 0,
            bestScore: parsed.bestScore || 0,
            totalWordsPlayed: parsed.totalWordsPlayed || 0,
          });
        }
      }
    } catch {
      // Ignore storage error
    }

    return () => {
      active = false;
    };
  }, []);

  const waitingRoomsCount = rooms.filter((r) => r.status === "waiting").length;
  const playingRoomsCount = rooms.filter((r) => r.status === "playing").length;

  const filteredGames = useMemo(() => {
    if (filter === "all") return GAME_CATALOG;
    return GAME_CATALOG.filter((g) => g.category === filter);
  }, [filter]);

  const spotlightGame = filter === "all" ? filteredGames[0] : null;
  const gridGames = filter === "all" ? filteredGames.slice(1) : filteredGames;

  const markImageFailed = (key: string) => {
    setFailedImages((prev) => ({ ...prev, [key]: true }));
  };

  const renderLiveMeta = (gameId: GameCatalogItem["id"]) => {
    if (gameId === "battle") {
      return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B7280] tabular-nums">
          {loadingRooms ? (
            <span>Đang cập nhật phòng đấu...</span>
          ) : (
            <>
              <span>
                Phòng mở: <strong className="text-[#111827] font-bold">{rooms.length}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Đang chờ: <strong className="text-emerald-700 font-bold">{waitingRoomsCount}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Đang đấu: <strong className="text-[#C81E45] font-bold">{playingRoomsCount}</strong>
              </span>
            </>
          )}
        </div>
      );
    }

    if (gameId === "shiritori") {
      return (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B7280] tabular-nums">
          {shiritoriStats ? (
            <>
              <span>
                Kỷ lục chuỗi: <strong className="text-[#111827] font-bold">{shiritoriStats.bestStreak} lượt</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Điểm cao nhất: <strong className="text-[#C81E45] font-bold">{shiritoriStats.bestScore}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Từ đã gặp: <strong className="text-[#111827] font-bold">{shiritoriStats.totalWordsPlayed}</strong>
              </span>
            </>
          ) : (
            <span>Sẵn sàng thách đấu Kitsune Sensei · Hỗ trợ gõ Romaji trực tiếp</span>
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B7280] tabular-nums">
        <span>
          Chiến dịch: <strong className="text-[#111827] font-bold">10 màn</strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          Nguồn từ: <strong className="text-[#111827] font-bold">AI / Giáo trình / Sổ tay</strong>
        </span>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] pb-20">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
        {/* Page Header + Interactive Filter Controls */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-2 border-b border-[#EAECEF]">
          <div className="space-y-1.5 max-w-2xl">
            <div className="text-xs font-semibold text-[#C81E45]">
              Học qua trò chơi tương tác
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
              Giải trí
            </h1>
            <p className="text-sm text-[#4B5563] leading-relaxed">
              Rèn phản xạ từ vựng, tốc độ gõ và gọi từ chủ động qua các chế độ chơi đơn đấu AI và đối kháng trực tuyến.
            </p>
          </div>

          {/* Interactive Segmented Filter */}
          <div
            role="tablist"
            aria-label="Lọc theo chế độ chơi"
            className="inline-flex items-center gap-1 p-1 bg-[#EAECEF]/80 rounded-xl self-start md:self-auto shrink-0"
          >
            {(
              [
                { key: "all", label: `Tất cả (${GAME_CATALOG.length})` },
                { key: "solo", label: "Chơi đơn (2)" },
                { key: "pvp", label: "Đối kháng 1v1 (1)" },
              ] as const
            ).map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.key)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-white text-[#111827] shadow-2xs"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </header>

        {/* SPOTLIGHT FEATURED GAME (Asymmetric 2-Column Split when viewing All) */}
        {spotlightGame && (
          <section className="group bg-white rounded-3xl border border-[#EAECEF] overflow-hidden shadow-xs hover:border-[#D1D5DB] transition-colors">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
              {/* Left: Full-bleed Illustrated Artwork */}
              <Link
                href={spotlightGame.href}
                className={`lg:col-span-6 relative min-h-[220px] sm:min-h-[270px] lg:min-h-[340px] overflow-hidden bg-gradient-to-br ${spotlightGame.fallbackGradient} block`}
              >
                {!failedImages[spotlightGame.id] && (
                  <img
                    src={spotlightGame.coverSrc}
                    alt={spotlightGame.coverAlt}
                    referrerPolicy="no-referrer"
                    onError={() => markImageFailed(spotlightGame.id)}
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0D1322]/90 via-[#0D1322]/25 to-transparent" />

                {/* Kitsune Mascot Portrait inset for Shiritori Spotlight */}
                {spotlightGame.id === "shiritori" && !failedImages["kitsune"] && (
                  <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden border-2 border-[#FDE68A] shadow-lg bg-[#141C30] shrink-0">
                        <img
                          src={kitsuneAvatarImg.src}
                          alt="Kitsune Sensei AI"
                          referrerPolicy="no-referrer"
                          onError={() => markImageFailed("kitsune")}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="text-white">
                        <div className="text-[11px] font-bold text-[#FDE68A]">
                          Trò chơi nổi bật · Mới ra mắt
                        </div>
                        <div className="text-sm sm:text-base font-extrabold leading-tight">
                          Thách đấu Kitsune Sensei
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </Link>

              {/* Right: Editorial Details & Primary Action */}
              <div className="lg:col-span-6 p-6 sm:p-8 flex flex-col justify-between gap-5">
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#6B7280]">
                    {spotlightGame.kickerParts.map((part, i) => (
                      <span key={part} className="inline-flex items-center gap-2">
                        {i > 0 && <span aria-hidden="true">·</span>}
                        <span className={i === 0 ? "font-bold text-[#C81E45]" : ""}>{part}</span>
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] flex items-center justify-center shrink-0">
                      {renderGameIcon(spotlightGame.id)}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#111827]">
                      {spotlightGame.title}{" "}
                      {spotlightGame.subtitleJa && (
                        <span className="text-[#C81E45] font-bold">({spotlightGame.subtitleJa})</span>
                      )}
                    </h2>
                  </div>

                  <p className="text-sm text-[#4B5563] leading-relaxed">
                    {spotlightGame.description}
                  </p>

                  {/* Unboxed Feature List */}
                  <div className="pt-1 grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-[#EAECEF]">
                    {spotlightGame.highlights.map((h) => (
                      <div key={h.label} className="pt-2.5">
                        <div className="text-xs font-bold text-[#111827]">{h.label}</div>
                        <p className="text-[11px] text-[#6B7280] mt-0.5 leading-relaxed">
                          {h.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#EAECEF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {renderLiveMeta(spotlightGame.id)}

                  <Link
                    href={spotlightGame.href}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{spotlightGame.ctaLabel}</span>
                    <ChevronRightIcon className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ILLUSTRATED ARCADE CARDS GRID */}
        <section
          aria-label="Danh sách trò chơi"
          className={`grid grid-cols-1 gap-6 ${
            gridGames.length === 1 ? "max-w-2xl" : "md:grid-cols-2"
          }`}
        >
          {gridGames.map((game) => (
            <article
              key={game.id}
              className="group bg-white rounded-3xl border border-[#EAECEF] overflow-hidden flex flex-col justify-between shadow-xs hover:border-[#D1D5DB] transition-colors"
            >
              <div>
                {/* 16:9 Illustrated Game Cover */}
                <Link
                  href={game.href}
                  className={`relative block aspect-[16/9] w-full overflow-hidden bg-gradient-to-br ${game.fallbackGradient}`}
                >
                  {!failedImages[game.id] && (
                    <img
                      src={game.coverSrc}
                      alt={game.coverAlt}
                      referrerPolicy="no-referrer"
                      onError={() => markImageFailed(game.id)}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0D1322]/85 via-[#0D1322]/20 to-transparent" />

                  {/* Clean Title Overlay on Scrim */}
                  <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-[#FDE68A]">
                        {game.kickerParts[0]}
                      </div>
                      <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight truncate">
                        {game.title}
                        {game.subtitleJa ? ` (${game.subtitleJa})` : ""}
                      </h2>
                    </div>
                    <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shrink-0">
                      {renderGameIcon(game.id)}
                    </div>
                  </div>
                </Link>

                {/* Card Body */}
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#6B7280]">
                    {game.kickerParts.slice(1).map((part, i) => (
                      <span key={part} className="inline-flex items-center gap-2">
                        {i > 0 && <span aria-hidden="true">·</span>}
                        <span>{part}</span>
                      </span>
                    ))}
                  </div>

                  <p className="text-sm text-[#4B5563] leading-relaxed">
                    {game.description}
                  </p>

                  {/* Compact Hairline Highlights */}
                  <div className="divide-y divide-[#F1F3F5] border-t border-[#EAECEF]">
                    {game.highlights.map((h) => (
                      <div key={h.label} className="py-2.5 flex items-baseline justify-between gap-3 text-xs">
                        <span className="font-bold text-[#111827] shrink-0">{h.label}</span>
                        <span className="text-[#6B7280] text-right leading-snug">{h.detail}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Card Footer: Live Metadata + Single-line Primary CTA */}
              <div className="px-5 sm:px-6 py-4 border-t border-[#EAECEF] bg-[#FAFAFB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {renderLiveMeta(game.id)}

                <Link
                  href={game.href}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{game.ctaLabel}</span>
                  <ChevronRightIcon className="w-4 h-4" />
                </Link>
              </div>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}

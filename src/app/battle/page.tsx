"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import AuthGuard from "@/components/AuthGuard";
import { ChevronLeftIcon, TargetIcon } from "@/components/NavIcons";
import {
  BattleLevel,
  BattleMatchRecord,
  BattleRoomSummary,
  BattleTopicOption,
} from "@/types/battle";
import {
  formatDurationSec,
  getBattleClientId,
  getBattleNickname,
  loadLocalBattleHistory,
  mergeBattleHistory,
  setBattleNickname,
} from "@/lib/battleClient";
import { BATTLE_API_BASE } from "@/lib/battleApi";
import { CreateRoomPanel } from "@/components/battle/CreateRoomModal";

import battleCoverImg from "@/assets/images/game_cover_battle_arena_1797680700455.jpg";
import playerAvatarImg from "@/assets/images/shiritori_player_avatar_1797672383399.jpg";
import mikoDefenderImg from "@/assets/images/shooter_miko_defender_1797680863964.jpg";

type RightPanelTab = "rooms" | "history";

function BattleLobbyContent() {
  const router = useRouter();
  const { user } = useAuth();

  const [clientId, setClientId] = useState("");
  const [nickname, setNickname] = useState("");
  const [editingName, setEditingName] = useState(false);

  const [activeTab, setActiveTab] = useState<RightPanelTab>("rooms");
  const [levelFilter, setLevelFilter] = useState<BattleLevel | "ALL_FILTER">("ALL_FILTER");
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);

  const [rooms, setRooms] = useState<BattleRoomSummary[]>([]);
  const [topics, setTopics] = useState<BattleTopicOption[]>([]);
  const [history, setHistory] = useState<BattleMatchRecord[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);

  const [bgFailed, setBgFailed] = useState(false);
  const [p1ImgFailed, setP1ImgFailed] = useState(false);
  const [p2ImgFailed, setP2ImgFailed] = useState(false);

  const createSectionRef = useRef<HTMLDivElement | null>(null);

  // Initialize tab client ID & nickname
  useEffect(() => {
    setClientId(getBattleClientId());
    setNickname(getBattleNickname(user?.username));
  }, [user?.username]);

  // Load topics catalog + match history
  useEffect(() => {
    let active = true;
    fetch("/api/battle/topics")
      .then((r) => r.json())
      .then((d) => {
        if (active && Array.isArray(d.topics)) setTopics(d.topics);
      })
      .catch(() => {});

    fetch(`${BATTLE_API_BASE}/history`)
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        const serverList = Array.isArray(d.history) ? (d.history as BattleMatchRecord[]) : [];
        const localList = loadLocalBattleHistory();
        setHistory(mergeBattleHistory(serverList, localList));
      })
      .catch(() => {
        if (active) setHistory(loadLocalBattleHistory());
      });

    return () => {
      active = false;
    };
  }, [activeTab]);

  // Subscribe to real-time SSE room list
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const fetchFallback = () => {
      fetch(`${BATTLE_API_BASE}/rooms`)
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.rooms)) setRooms(d.rooms);
          setLoadingRooms(false);
        })
        .catch(() => setLoadingRooms(false));
    };

    try {
      eventSource = new EventSource(`${BATTLE_API_BASE}/rooms/stream`);
      eventSource.addEventListener("lobby:rooms", (ev) => {
        try {
          const parsed = JSON.parse((ev as MessageEvent).data);
          if (Array.isArray(parsed.rooms)) {
            setRooms(parsed.rooms);
            setLoadingRooms(false);
          }
        } catch {
          // ignore
        }
      });
      eventSource.onerror = () => {
        fetchFallback();
      };
    } catch {
      fetchFallback();
    }

    pollTimer = setInterval(fetchFallback, 15000);

    return () => {
      eventSource?.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, []);

  const filteredRooms = useMemo(() => {
    if (levelFilter === "ALL_FILTER") return rooms;
    return rooms.filter((r) => r.level === levelFilter);
  }, [rooms, levelFilter]);

  const waitingRoomsCount = useMemo(
    () => rooms.filter((r) => r.status === "waiting" && r.playerCount < 2).length,
    [rooms]
  );

  const handleSaveNickname = () => {
    const saved = setBattleNickname(nickname);
    if (saved) setNickname(saved);
    setEditingName(false);
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    const code = joinCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,12}$/.test(code)) {
      setJoinError("Vui lòng nhập mã phòng hợp lệ (ví dụ: K7M2P9).");
      return;
    }
    router.push(`/battle/${code}?role=player`);
  };

  const statusLabel = (status: BattleRoomSummary["status"]) => {
    if (status === "waiting") return "Đang chờ đối thủ";
    if (status === "playing") return "Đang thi đấu";
    return "Vừa kết thúc";
  };

  const statusTone = (status: BattleRoomSummary["status"]) => {
    if (status === "waiting") return "text-emerald-700 bg-emerald-50 border-emerald-200";
    if (status === "playing") return "text-[#C81E45] bg-[#FFF1F3] border-[#FBD5DC]";
    return "text-[#6B7280] bg-[#F3F4F6] border-[#E5E7EB]";
  };

  return (
    <div className="min-h-[calc(100dvh-112px)] md:min-h-screen bg-[#F4F2EC] text-[#111827] px-3 py-3 sm:px-6 sm:py-6 lg:px-8 pb-20">
      <div className="w-full space-y-3 sm:space-y-5">
        {/* Illustrated Kyoto Dojo Banner (Matching Monster Shooter & Shiritori) */}
        <section className="relative rounded-2xl sm:rounded-3xl overflow-hidden border-2 border-[#7C5A2B]/60 bg-[#12192B] text-[#FFFBF2] shadow-xl">
          {!bgFailed && (
            <img
              src={battleCoverImg.src}
              alt="Võ đài Đấu trường online phong cách Nhật Bản"
              referrerPolicy="no-referrer"
              onError={() => setBgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#0F1525]/92 via-[#0F1525]/78 to-[#0F1525]/90" />

          <div className="relative p-4 sm:p-6 lg:p-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 sm:space-y-2.5 max-w-2xl">
              <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2.5">
                <Link
                  href="/entertainment"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-[#FFFBF2] transition-colors whitespace-nowrap shrink-0"
                >
                  <ChevronLeftIcon className="w-3.5 h-3.5" />
                  <span>Quay lại Giải trí</span>
                </Link>
                <div className="flex items-center gap-2 text-[11px] sm:text-xs font-semibold text-[#FDE68A]">
                  <TargetIcon className="w-4 h-4" />
                  <span>Đối kháng thời gian thực 1v1</span>
                  <span aria-hidden="true">·</span>
                  <span>JLPT N5–N2</span>
                </div>
              </div>

              <h1 className="text-xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
                Đấu trường online <span className="text-[#FDE68A]">単語決闘</span>
              </h1>

              <p className="text-xs sm:text-sm text-[#E2E8F0] leading-relaxed hidden sm:block">
                Tạo phòng chọn nguồn từ AI, Giáo trình hoặc Sổ tay, tùy chỉnh thanh máu và số lượng từ. Trả lời nhanh và chính xác để tung đòn hạ gục đối thủ trực tuyến!
              </p>

              {/* Inline Stats + Editable Fighter Nickname */}
              <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] sm:text-xs text-[#CBD5E1] tabular-nums">
                <span>
                  Phòng đang mở:{" "}
                  <strong className="text-[#FDE68A] font-extrabold">{rooms.length}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Chờ đối thủ:{" "}
                  <strong className="text-emerald-300 font-extrabold">{waitingRoomsCount}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Trận đã đấu:{" "}
                  <strong className="text-white font-extrabold">{history.length}</strong>
                </span>
                <span aria-hidden="true" className="hidden sm:inline">
                  ·
                </span>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15">
                  <span className="text-[#CBD5E1]">Tên võ sĩ:</span>
                  {editingName ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSaveNickname();
                      }}
                      className="inline-flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        maxLength={28}
                        autoFocus
                        className="w-28 px-1.5 py-0.5 text-xs font-bold text-[#111827] bg-white border border-[#FDE68A] rounded focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="text-xs font-extrabold text-[#FDE68A] hover:underline cursor-pointer"
                      >
                        Lưu
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setEditingName(true)}
                      className="font-extrabold text-white hover:text-[#FDE68A] cursor-pointer"
                      title="Nhấn để đổi tên hiển thị"
                    >
                      {nickname || "Võ sĩ"}{" "}
                      <span className="text-[#FDE68A]/80 font-normal ml-0.5">✎</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Duel Portraits Face-Off */}
            <div className="flex items-center justify-center md:justify-end gap-3 sm:gap-4 shrink-0">
              <div className="flex items-center gap-2 sm:flex-col sm:gap-1.5">
                <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-[#E11D48] bg-[#2D1420] shadow-lg shrink-0">
                  {!p1ImgFailed ? (
                    <img
                      src={playerAvatarImg.src}
                      alt="Võ sĩ 1"
                      referrerPolicy="no-referrer"
                      onError={() => setP1ImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-sm font-bold text-white">
                      P1
                    </div>
                  )}
                </div>
                <div className="text-left sm:text-center">
                  <div className="text-xs font-extrabold text-white max-w-[90px] truncate">
                    {nickname || "Võ sĩ 1"}
                  </div>
                  <div className="text-[10px] text-[#CBD5E1]">Chủ phòng</div>
                </div>
              </div>

              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#C81E45] border-2 border-[#FDE68A] flex items-center justify-center font-extrabold text-xs sm:text-sm text-white shadow-md shrink-0">
                VS
              </div>

              <div className="flex items-center gap-2 sm:flex-col sm:gap-1.5">
                <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 border-[#D4A65A] bg-[#1B243B] shadow-lg shrink-0">
                  {!p2ImgFailed ? (
                    <img
                      src={mikoDefenderImg.src}
                      alt="Đối thủ 1v1"
                      referrerPolicy="no-referrer"
                      onError={() => setP2ImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-sm font-bold text-[#FDE68A]">
                      P2
                    </div>
                  )}
                </div>
                <div className="text-left sm:text-center">
                  <div className="text-xs font-extrabold text-[#FDE68A]">Đối thủ 1v1</div>
                  <div className="text-[10px] text-[#CBD5E1]">Thách đấu</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Main 12-Col Kyoto Washi Grid (Full Content Width on Desktop) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* LEFT (7 cols on desktop): Inline Create Room Setup Card (Matching Monster Shooter & Shiritori) */}
          <section
            ref={createSectionRef}
            className="lg:col-span-7 bg-[#FFFBF2] rounded-2xl border-2 border-[#DFD2B5] p-4 sm:p-6 space-y-4 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5D8B8]">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-[#1F2937] tracking-tight">
                  Tạo phòng đấu mới
                </h2>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Thiết lập bộ từ vựng, chế độ trả lời và thanh máu để mở võ đài 1v1 ngay lập tức.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#EFE7D6] text-[11px] font-extrabold text-[#161F36]">
                Chủ phòng: {nickname || "Võ sĩ"}
              </span>
            </div>

            <CreateRoomPanel
              topics={topics}
              playerId={clientId}
              playerName={nickname}
              onCreated={(roomId) => {
                router.push(`/battle/${roomId}?role=player`);
              }}
              submitLabel="Tạo phòng đấu ngay"
            />
          </section>

          {/* RIGHT (5 cols on desktop): Live Room List, Quick Join Code & Match History */}
          <aside className="lg:col-span-5 space-y-4">
            <div className="bg-[#FFFBF2] rounded-2xl border-2 border-[#DFD2B5] p-4 sm:p-5 space-y-4 shadow-sm">
              {/* Segmented Tabs (Danh sách phòng / Lịch sử đấu) */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EFE7D6] rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveTab("rooms")}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    activeTab === "rooms"
                      ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  Danh sách phòng ({rooms.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("history")}
                  className={`min-h-[40px] px-3 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    activeTab === "history"
                      ? "bg-[#161F36] text-[#FDE68A] shadow-sm"
                      : "text-[#4B5563] hover:text-[#111827]"
                  }`}
                >
                  Lịch sử đấu ({history.length})
                </button>
              </div>

              {/* Quick Join by Room Code */}
              <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                    setJoinError(null);
                  }}
                  maxLength={12}
                  placeholder="Nhập mã phòng để vào nhanh (VD: K7M2P9)..."
                  className="flex-1 min-w-0 min-h-[40px] px-3 py-2 rounded-xl border-2 border-[#E5D8B8] bg-white text-xs font-mono font-bold tracking-wider uppercase text-[#111827] placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:font-medium placeholder-[#9CA3AF] focus:outline-none focus:border-[#C81E45]"
                />
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#161F36] hover:bg-[#1E2946] text-[#FDE68A] text-xs font-extrabold cursor-pointer transition-colors shrink-0"
                >
                  Vào mã
                </button>
              </form>

              {joinError && (
                <div className="px-3.5 py-2 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  {joinError}
                </div>
              )}

              {/* TAB 1: LIVE ROOM LIST */}
              {activeTab === "rooms" && (
                <div className="space-y-3">
                  {/* Level Filter Strip */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "ALL_FILTER", label: "Tất cả" },
                        { id: "N5", label: "N5" },
                        { id: "N4", label: "N4" },
                        { id: "N3", label: "N3" },
                        { id: "N2", label: "N2" },
                        { id: "ALL", label: "Tổng hợp" },
                      ] as Array<{ id: BattleLevel | "ALL_FILTER"; label: string }>
                    ).map((item) => {
                      const active = levelFilter === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setLevelFilter(item.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border transition-colors cursor-pointer ${
                            active
                              ? "bg-[#C81E45] text-white border-[#9F1239]"
                              : "bg-white text-[#4B5563] border-[#E5D8B8] hover:border-[#C9A86A]"
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>

                  {loadingRooms ? (
                    <div className="rounded-xl bg-white border-2 border-[#E5D8B8] p-8 text-center text-xs font-semibold text-[#6B7280]">
                      Đang tải danh sách phòng đấu...
                    </div>
                  ) : filteredRooms.length === 0 ? (
                    <div className="rounded-xl bg-white border-2 border-[#E5D8B8] p-7 text-center space-y-2.5">
                      <h3 className="text-sm font-extrabold text-[#1F2937]">
                        Chưa có phòng đấu nào đang mở
                      </h3>
                      <p className="text-xs text-[#6B7280] leading-relaxed">
                        Dùng bảng <strong className="text-[#111827]">Tạo phòng đấu mới</strong> để mời bạn bè thi đấu 1v1 hoặc mở thêm 1 tab khác để thử vai trò Võ sĩ 2.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          createSectionRef.current?.scrollIntoView({ behavior: "smooth" })
                        }
                        className="lg:hidden mt-1 px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-extrabold shadow-[0_3px_0_#7F102B] cursor-pointer"
                      >
                        Lên mục Tạo phòng
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-0.5">
                      {filteredRooms.map((room) => {
                        const canJoinAsPlayer = room.status === "waiting" && room.playerCount < 2;
                        return (
                          <div
                            key={room.id}
                            className="p-3.5 rounded-xl bg-white border-2 border-[#E5D8B8] hover:border-[#C9A86A] transition-colors space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-[11px] font-extrabold text-[#6B7280] bg-[#F5EFE2] px-1.5 py-0.5 rounded">
                                    #{room.id}
                                  </span>
                                  <span
                                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${statusTone(
                                      room.status
                                    )}`}
                                  >
                                    {statusLabel(room.status)}
                                  </span>
                                </div>
                                <h3 className="text-sm font-extrabold text-[#111827] truncate mt-1">
                                  {room.name}
                                </h3>
                              </div>

                              <span className="shrink-0 px-2 py-0.5 rounded-md bg-[#161F36] text-[#FDE68A] text-[11px] font-extrabold">
                                {room.level === "ALL" ? "N5–N2" : room.level}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#6B7280] tabular-nums">
                              <span className="truncate max-w-[180px] font-semibold text-[#374151]">
                                {room.topicName}
                              </span>
                              <span>·</span>
                              <span className="font-bold text-[#C81E45]">
                                {room.answerMode === "quiz" ? "Trắc nghiệm" : "Nhập ô chữ"}
                              </span>
                              <span>·</span>
                              <span>{room.wordCount} từ</span>
                              <span>·</span>
                              <span>{room.maxHp} HP</span>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F1E9D6]">
                              <div className="text-xs text-[#4B5563] min-w-0 truncate">
                                <span className="font-extrabold text-[#C81E45]">
                                  {room.player1Name || "Trống"}
                                </span>
                                <span className="mx-1.5 text-[#9CA3AF]">vs</span>
                                <span className="font-extrabold text-[#2563EB]">
                                  {room.player2Name || "Chờ đối thủ"}
                                </span>
                                <span className="ml-2 text-[11px] text-[#6B7280] tabular-nums">
                                  ({room.playerCount}/2 · {room.spectatorCount} xem)
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {canJoinAsPlayer && (
                                  <button
                                    type="button"
                                    onClick={() => router.push(`/battle/${room.id}?role=player`)}
                                    className="px-3.5 py-1.5 rounded-lg bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-extrabold shadow-[0_2px_0_#7F102B] active:translate-y-[1px] cursor-pointer transition-all"
                                  >
                                    Vào đấu
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => router.push(`/battle/${room.id}?role=spectator`)}
                                  className="px-3 py-1.5 rounded-lg border border-[#DFD2B5] bg-[#FFFBF2] hover:bg-[#EFE7D6] text-[#374151] text-xs font-bold cursor-pointer transition-colors"
                                >
                                  Xem
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <p className="text-[11px] text-[#6B7280] leading-relaxed">
                    Phòng và lịch sử chat tự động xóa khi không còn võ sĩ nào trong phòng.
                  </p>
                </div>
              )}

              {/* TAB 2: MATCH HISTORY */}
              {activeTab === "history" && (
                <div className="space-y-2.5">
                  {history.length === 0 ? (
                    <div className="rounded-xl bg-white border-2 border-[#E5D8B8] p-7 text-center space-y-1.5">
                      <h3 className="text-sm font-extrabold text-[#1F2937]">
                        Chưa có lịch sử đấu nào
                      </h3>
                      <p className="text-xs text-[#6B7280]">
                        Sau khi một trận đấu 1v1 kết thúc, kết quả chi tiết sẽ được lưu tại đây.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#E5D8B8] rounded-xl bg-white border-2 border-[#E5D8B8] px-3.5 max-h-[540px] overflow-y-auto">
                      {history.map((rec) => {
                        const finishedDate = new Date(rec.finishedAt);
                        const dateText = isNaN(finishedDate.getTime())
                          ? ""
                          : finishedDate.toLocaleString("vi-VN", {
                              day: "2-digit",
                              month: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                            });
                        const reasonText =
                          rec.reason === "ko"
                            ? "K.O."
                            : rec.reason === "forfeit"
                            ? "Rời đài"
                            : rec.winnerSlot === 0
                            ? "Hòa"
                            : "Thắng HP";

                        return (
                          <div key={rec.id} className="py-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280] tabular-nums">
                              <div className="flex items-center gap-1.5 min-w-0 truncate">
                                <span className="font-mono font-extrabold text-[#111827]">
                                  #{rec.roomId}
                                </span>
                                <span>·</span>
                                <span className="font-bold text-[#374151]">{rec.level}</span>
                                <span>·</span>
                                <span className="truncate">{rec.topicName}</span>
                              </div>
                              <span className="shrink-0 font-extrabold text-[#C81E45]">
                                {reasonText}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <div className="min-w-0 truncate">
                                <span
                                  className={`font-extrabold ${
                                    rec.winnerSlot === 1 ? "text-[#C81E45]" : "text-[#374151]"
                                  }`}
                                >
                                  {rec.player1.name} ({rec.player1.hpLeft}HP)
                                </span>
                                <span className="mx-1.5 text-[#9CA3AF]">vs</span>
                                <span
                                  className={`font-extrabold ${
                                    rec.winnerSlot === 2 ? "text-[#2563EB]" : "text-[#374151]"
                                  }`}
                                >
                                  {rec.player2.name} ({rec.player2.hpLeft}HP)
                                </span>
                              </div>
                              <span className="text-[11px] text-[#6B7280] tabular-nums shrink-0">
                                {formatDurationSec(rec.durationSec)}
                                {dateText ? ` · ${dateText}` : ""}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

export default function BattleLobbyPage() {
  return (
    <AuthGuard
      featureName="Đấu trường online"
      description="Đăng nhập để tạo phòng, thách đấu từ vựng 1v1 trực tuyến cùng bạn bè và lưu lịch sử thi đấu."
    >
      <BattleLobbyContent />
    </AuthGuard>
  );
}

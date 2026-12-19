"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import AuthGuard from "@/components/AuthGuard";
import { ChevronLeftIcon } from "@/components/NavIcons";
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
import CreateRoomModal from "@/components/battle/CreateRoomModal";

type LobbyTab = "rooms" | "history";

function BattleLobbyContent() {
  const router = useRouter();
  const { user } = useAuth();

  const [clientId, setClientId] = useState("");
  const [nickname, setNickname] = useState("");
  const [editingName, setEditingName] = useState(false);

  const [activeTab, setActiveTab] = useState<LobbyTab>("rooms");
  const [levelFilter, setLevelFilter] = useState<BattleLevel | "ALL_FILTER">("ALL_FILTER");
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);

  const [rooms, setRooms] = useState<BattleRoomSummary[]>([]);
  const [topics, setTopics] = useState<BattleTopicOption[]>([]);
  const [history, setHistory] = useState<BattleMatchRecord[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);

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

    // Light safety refresh in case SSE reconnects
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
    if (status === "waiting") return "text-emerald-700";
    if (status === "playing") return "text-[#C81E45]";
    return "text-[#6B7280]";
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] pb-20">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
        {/* Clean Editorial Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/entertainment"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#F3F4F6] border border-[#EAECEF] text-xs font-bold text-[#374151] hover:text-[#111827] transition-colors whitespace-nowrap shrink-0"
              >
                <ChevronLeftIcon className="w-3.5 h-3.5" />
                <span>Quay lại Giải trí</span>
              </Link>
              <span className="text-xs font-bold text-[#C81E45]">
                Đối kháng thời gian thực 1v1
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
              Đấu trường online
            </h1>
            <p className="text-sm text-[#4B5563] max-w-2xl">
              Tạo phòng chọn chủ đề, trình độ JLPT và thanh máu tùy chỉnh. Nhập chính xác từng ô Kanji hoặc Hiragana/Katakana để tung đòn đấm đá hạ gục đối thủ.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Nickname editor */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-[#EAECEF]">
              <span className="text-[11px] font-semibold text-[#6B7280]">Tên võ sĩ:</span>
              {editingName ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveNickname();
                  }}
                  className="flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    maxLength={28}
                    autoFocus
                    className="w-32 px-2 py-0.5 text-xs font-bold text-[#111827] border border-[#C81E45] rounded-md focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="text-xs font-bold text-[#C81E45] hover:underline cursor-pointer"
                  >
                    Lưu
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingName(true)}
                  className="text-xs font-bold text-[#111827] hover:text-[#C81E45] cursor-pointer"
                  title="Nhấn để đổi tên hiển thị"
                >
                  {nickname || "Võ sĩ"} <span className="text-[#9CA3AF] font-normal ml-0.5">✎</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="px-4 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer"
            >
              + Tạo phòng đấu
            </button>
          </div>
        </header>

        {/* Underline Tabs + Quick Join by Code */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EAECEF]">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab("rooms")}
              className={`pb-3 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                activeTab === "rooms"
                  ? "border-[#C81E45] text-[#C81E45]"
                  : "border-transparent text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              Danh sách phòng ({rooms.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={`pb-3 text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                activeTab === "history"
                  ? "border-[#C81E45] text-[#C81E45]"
                  : "border-transparent text-[#6B7280] hover:text-[#111827]"
              }`}
            >
              Lịch sử đấu ({history.length})
            </button>
          </div>

          <form onSubmit={handleJoinByCode} className="pb-2.5 flex items-center gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => {
                setJoinCode(e.target.value.toUpperCase());
                setJoinError(null);
              }}
              maxLength={12}
              placeholder="Nhập mã phòng..."
              className="w-36 sm:w-40 px-3 py-1.5 rounded-lg border border-[#EAECEF] bg-white text-xs font-mono font-bold tracking-wider uppercase text-[#111827] focus:outline-none focus:border-[#C81E45]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              Vào mã
            </button>
          </form>
        </div>

        {joinError && (
          <div className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            {joinError}
          </div>
        )}

        {/* TAB 1: LIVE ROOM LIST */}
        {activeTab === "rooms" && (
          <section className="space-y-4">
            {/* Level filter bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "ALL_FILTER", label: "Tất cả trình độ" },
                    { id: "N5", label: "N5" },
                    { id: "N4", label: "N4" },
                    { id: "N3", label: "N3" },
                    { id: "N2", label: "N2" },
                    { id: "ALL", label: "Tổng hợp" },
                  ] as Array<{ id: BattleLevel | "ALL_FILTER"; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLevelFilter(item.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      levelFilter === item.id
                        ? "bg-[#111827] text-white border-[#111827]"
                        : "bg-white text-[#4B5563] border-[#EAECEF] hover:bg-[#F3F4F6]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[#6B7280]">
                Phòng và lịch sử chat tự động xóa khi không còn võ sĩ nào trong phòng.
              </p>
            </div>

            {loadingRooms ? (
              <div className="rounded-2xl bg-white border border-[#EAECEF] p-12 text-center text-sm text-[#6B7280]">
                Đang tải danh sách phòng đấu...
              </div>
            ) : filteredRooms.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#EAECEF] p-10 sm:p-14 text-center space-y-3">
                <h3 className="text-base font-extrabold text-[#111827]">
                  Chưa có phòng đấu nào đang mở
                </h3>
                <p className="text-sm text-[#6B7280] max-w-md mx-auto">
                  Tạo phòng mới để mời bạn bè thi đấu 1v1 theo chủ đề JLPT hoặc mở thêm 1 tab trình duyệt khác để trải nghiệm ngay vai trò Võ sĩ 2 và Khán giả.
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    + Tạo phòng đấu đầu tiên
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-white border border-[#EAECEF] divide-y divide-[#EAECEF] overflow-hidden">
                {filteredRooms.map((room) => {
                  const canJoinAsPlayer = room.status === "waiting" && room.playerCount < 2;
                  return (
                    <div
                      key={room.id}
                      className="p-4 sm:px-5 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAFAFB] transition-colors"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="font-mono text-xs font-bold text-[#6B7280] tracking-wider">
                            #{room.id}
                          </span>
                          <h3 className="text-sm sm:text-base font-bold text-[#111827] truncate">
                            {room.name}
                          </h3>
                          <span className={`text-xs font-bold ${statusTone(room.status)}`}>
                            {statusLabel(room.status)}
                          </span>
                        </div>

                        {/* Clean horizontal dot-separated metadata (zero badge clutter) */}
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6B7280] tabular-nums">
                          <span className="font-bold text-[#374151]">
                            {room.level === "ALL" ? "N5–N2" : room.level}
                          </span>
                          <span>·</span>
                          <span className="truncate max-w-[240px]">{room.topicName}</span>
                          <span>·</span>
                          <span className="font-semibold text-[#C81E45]">
                            {room.answerMode === "quiz" ? "Trắc nghiệm" : "Nhập ô chữ"}
                          </span>
                          <span>·</span>
                          <span>{room.wordCount} từ</span>
                          <span>·</span>
                          <span>Máu: {room.maxHp} HP</span>
                          <span>·</span>
                          <span>Võ sĩ: {room.playerCount}/2</span>
                          <span>·</span>
                          <span>Khán giả: {room.spectatorCount}</span>
                        </div>

                        <div className="text-xs text-[#4B5563]">
                          <span className="font-semibold text-[#C81E45]">
                            {room.player1Name || "Trống"}
                          </span>
                          <span className="mx-2 text-[#9CA3AF]">vs</span>
                          <span className="font-semibold text-[#2563EB]">
                            {room.player2Name || "Đang chờ đối thủ"}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {canJoinAsPlayer && (
                          <button
                            type="button"
                            onClick={() => router.push(`/battle/${room.id}?role=player`)}
                            className="px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold cursor-pointer transition-colors"
                          >
                            Vào đấu
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => router.push(`/battle/${room.id}?role=spectator`)}
                          className="px-3.5 py-2 rounded-xl border border-[#EAECEF] bg-white hover:bg-[#F3F4F6] text-[#374151] text-xs font-bold cursor-pointer transition-colors"
                        >
                          Xem (Khán giả)
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 2: MATCH HISTORY */}
        {activeTab === "history" && (
          <section className="space-y-3">
            {history.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#EAECEF] p-12 text-center space-y-2">
                <h3 className="text-base font-extrabold text-[#111827]">
                  Chưa có lịch sử đấu nào
                </h3>
                <p className="text-sm text-[#6B7280]">
                  Sau khi một trận đấu 1v1 kết thúc (K.O. hoặc hoàn thành bộ từ vựng), kết quả chi tiết sẽ được lưu tại đây.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-white border border-[#EAECEF] divide-y divide-[#EAECEF] overflow-hidden">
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
                      ? "Đối thủ rời đài"
                      : rec.winnerSlot === 0
                      ? "Hòa"
                      : "Thắng HP";

                  return (
                    <div
                      key={rec.id}
                      className="p-4 sm:px-5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6B7280] tabular-nums">
                          <span className="font-mono font-bold text-[#111827]">#{rec.roomId}</span>
                          <span>·</span>
                          <span className="font-semibold text-[#374151]">{rec.level}</span>
                          <span>·</span>
                          <span className="truncate max-w-[220px]">{rec.topicName}</span>
                          <span>·</span>
                          <span>{rec.wordsPlayed}/{rec.wordCount} từ</span>
                          <span>·</span>
                          <span>{formatDurationSec(rec.durationSec)}</span>
                          {dateText && (
                            <>
                              <span>·</span>
                              <span>{dateText}</span>
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-sm">
                          <span
                            className={`font-bold ${
                              rec.winnerSlot === 1 ? "text-[#C81E45]" : "text-[#374151]"
                            }`}
                          >
                            {rec.player1.name}
                            <span className="ml-1.5 text-xs font-mono text-[#6B7280] tabular-nums">
                              ({rec.player1.hpLeft}/{rec.maxHp} HP · {rec.player1.correctCount} đúng)
                            </span>
                          </span>
                          <span className="text-xs font-bold text-[#9CA3AF]">vs</span>
                          <span
                            className={`font-bold ${
                              rec.winnerSlot === 2 ? "text-[#2563EB]" : "text-[#374151]"
                            }`}
                          >
                            {rec.player2.name}
                            <span className="ml-1.5 text-xs font-mono text-[#6B7280] tabular-nums">
                              ({rec.player2.hpLeft}/{rec.maxHp} HP · {rec.player2.correctCount} đúng)
                            </span>
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <div className="text-xs font-extrabold text-[#111827]">
                            {rec.winnerSlot === 0 ? "Hòa" : `Thắng: ${rec.winnerName}`}
                          </div>
                          <div className="text-[11px] font-semibold text-[#C81E45]">
                            {reasonText} · Combo tối đa {Math.max(rec.player1.maxCombo, rec.player2.maxCombo)}x
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      <CreateRoomModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        topics={topics}
        playerId={clientId}
        playerName={nickname}
        onCreated={(roomId) => {
          setShowCreateModal(false);
          router.push(`/battle/${roomId}?role=player`);
        }}
      />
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

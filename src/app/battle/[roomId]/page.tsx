"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import AuthGuard from "@/components/AuthGuard";
import {
  BattleChatMessage,
  BattleMatchRecord,
  BattleRole,
  BattleRoomPublicState,
} from "@/types/battle";
import {
  getBattleClientId,
  getBattleNickname,
  saveLocalBattleHistoryRecord,
} from "@/lib/battleClient";
import { BATTLE_API_BASE, generateBattleWordsForRoom, getBattleAuthHeaders } from "@/lib/battleApi";
import BattleArena3D from "@/components/battle/BattleArena3D";
import JapaneseSlotInput from "@/components/battle/JapaneseSlotInput";
import RoomChatPanel from "@/components/battle/RoomChatPanel";

function BattleRoomContent() {
  const params = useParams<{ roomId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();

  const roomId = (params?.roomId || "").toUpperCase();
  const desiredRoleParam = searchParams.get("role") === "spectator" ? "spectator" : "player";

  const [clientId, setClientId] = useState("");
  const [nickname, setNickname] = useState("");
  const [room, setRoom] = useState<BattleRoomPublicState | null>(null);
  const [role, setRole] = useState<BattleRole>("spectator");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [rematchLoading, setRematchLoading] = useState(false);
  const [showLeaveConfirmModal, setShowLeaveConfirmModal] = useState(false);
  const [pendingExitHref, setPendingExitHref] = useState<string | null>(null);
  const [showLiveChat, setShowLiveChat] = useState(false);

  const clientIdRef = useRef("");
  const nicknameRef = useRef("");
  const hasLeftRef = useRef(false);
  const isPlayingRef = useRef(false);
  const savedFinishedAtRef = useRef<number | null>(null);

  // Initialize identity
  useEffect(() => {
    const id = getBattleClientId();
    const name = getBattleNickname(user?.username);
    clientIdRef.current = id;
    nicknameRef.current = name;
    setClientId(id);
    setNickname(name);
  }, [user?.username]);

  // Join room + open live SSE stream
  useEffect(() => {
    if (!roomId || !clientId) return;
    let active = true;
    let eventSource: EventSource | null = null;
    hasLeftRef.current = false;

    const connect = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        let joinRes: Response | null = null;
        let joinData: { room?: BattleRoomPublicState; assignedRole?: BattleRole; error?: string } = {};

        for (let attempt = 0; attempt < 2; attempt++) {
          joinRes = await fetch(`${BATTLE_API_BASE}/rooms/${roomId}/join`, {
            method: "POST",
            headers: getBattleAuthHeaders(),
            body: JSON.stringify({
              userId: clientId,
              userName: nicknameRef.current || "Võ sĩ",
              desiredRole: desiredRoleParam,
            }),
          });
          joinData = await joinRes.json().catch(() => ({}));
          if (joinRes.ok && !joinData.error) break;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 450));
            if (!active) return;
          }
        }
        if (!active) return;

        if (!joinRes || !joinRes.ok || joinData.error || !joinData.room) {
          setErrorMsg(joinData.error || "Không tìm thấy phòng đấu.");
          setLoading(false);
          return;
        }

        setRoom(joinData.room);
        setRole(joinData.assignedRole || "spectator");
        setLoading(false);

        eventSource = new EventSource(
          `${BATTLE_API_BASE}/rooms/${roomId}/stream?userId=${encodeURIComponent(clientId)}`
        );
        eventSource.addEventListener("room:state", (ev) => {
          if (!active) return;
          try {
            const nextState = JSON.parse((ev as MessageEvent).data) as BattleRoomPublicState;
            setRoom(nextState);
            if (nextState.player1?.id === clientId) setRole("player1");
            else if (nextState.player2?.id === clientId) setRole("player2");
            else setRole("spectator");
          } catch {
            // ignore malformed frame
          }
        });

        eventSource.addEventListener("room:chat", (ev) => {
          if (!active) return;
          try {
            const parsed = JSON.parse((ev as MessageEvent).data) as { message?: BattleChatMessage };
            if (!parsed.message) return;
            const incoming = parsed.message;
            setRoom((prev) => {
              if (!prev) return prev;
              if (prev.messages.some((m) => m.id === incoming.id)) return prev;
              return {
                ...prev,
                messages: [...prev.messages, incoming].slice(-120),
              };
            });
          } catch {
            // ignore
          }
        });

        eventSource.addEventListener("room:closed", (ev) => {
          if (!active) return;
          try {
            const parsed = JSON.parse((ev as MessageEvent).data) as { reason?: string };
            setClosedReason(parsed.reason || "Phòng đấu đã đóng và toàn bộ tin nhắn chat đã được xóa.");
          } catch {
            setClosedReason("Phòng đấu đã đóng và toàn bộ tin nhắn chat đã được xóa.");
          }
          eventSource?.close();
        });
      } catch {
        if (active) {
          setErrorMsg("Lỗi kết nối tới phòng đấu.");
          setLoading(false);
        }
      }
    };

    connect();

    // Only send leave signal on pagehide (AFTER user actually confirms closing/leaving tab)
    const handlePageHide = () => {
      if (hasLeftRef.current || !clientIdRef.current) return;
      hasLeftRef.current = true;
      const payload = JSON.stringify({
        userId: clientIdRef.current,
        action: "leave",
      });
      const leaveUrl = `${BATTLE_API_BASE}/rooms/${roomId}/action`;
      try {
        fetch(leaveUrl, {
          method: "POST",
          headers: getBattleAuthHeaders(),
          body: payload,
          keepalive: true,
        }).catch(() => {});
      } catch {
        if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
          navigator.sendBeacon(leaveUrl, new Blob([payload], { type: "text/plain" }));
        }
      }
    };

    // Show browser confirmation dialog when closing/reloading tab during active match
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isPlayingRef.current && !hasLeftRef.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };

    window.addEventListener("pagehide", handlePageHide);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      active = false;
      window.removeEventListener("pagehide", handlePageHide);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      eventSource?.close();
    };
  }, [roomId, clientId, desiredRoleParam]);

  // Keep live playing ref synced & guard in-app link clicks + browser Back during active match
  useEffect(() => {
    const playingNow = room?.status === "playing" && !closedReason;
    isPlayingRef.current = playingNow;

    if (!playingNow) return;

    // Push a history guard entry so browser Back button triggers our confirm modal instead of immediately leaving
    try {
      window.history.pushState({ battleMatchGuard: true }, "", window.location.href);
    } catch {
      // ignore history errors
    }

    const handlePopState = () => {
      if (!isPlayingRef.current || hasLeftRef.current) return;
      try {
        window.history.pushState({ battleMatchGuard: true }, "", window.location.href);
      } catch {
        // ignore
      }
      setPendingExitHref("/battle");
      setShowLeaveConfirmModal(true);
    };

    const handleDocumentClick = (e: MouseEvent) => {
      if (!isPlayingRef.current || hasLeftRef.current) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href") || "";
      if (!rawHref || rawHref.startsWith("#")) return;
      try {
        const destUrl = new URL(anchor.href, window.location.href);
        if (destUrl.origin === window.location.origin && destUrl.pathname === window.location.pathname) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        setPendingExitHref(
          destUrl.origin === window.location.origin
            ? `${destUrl.pathname}${destUrl.search}${destUrl.hash}`
            : anchor.href
        );
        setShowLeaveConfirmModal(true);
      } catch {
        // ignore malformed href
      }
    };

    window.addEventListener("popstate", handlePopState);
    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [room?.status, closedReason]);

  // Lock background page scrolling during full-browser active battle (both desktop & mobile)
  useEffect(() => {
    if (typeof document === "undefined") return;
    const playingNow = room?.status === "playing" && !closedReason;
    if (playingNow) {
      setShowLiveChat(false);
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    } else if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, [room?.status, closedReason]);

  // Persist completed match locally into LearnD battle history
  useEffect(() => {
    if (
      !room ||
      room.status !== "finished" ||
      !room.finishedAt ||
      !room.player1 ||
      !room.player2 ||
      room.winnerSlot === null ||
      !room.finishReason
    ) {
      return;
    }
    if (savedFinishedAtRef.current === room.finishedAt) return;
    savedFinishedAtRef.current = room.finishedAt;

    const durationSec = room.startedAt
      ? Math.max(1, Math.round((room.finishedAt - room.startedAt) / 1000))
      : 0;

    const record: BattleMatchRecord = {
      id: `local-${room.id}-${room.finishedAt}`,
      roomId: room.id,
      roomName: room.name,
      level: room.config.level,
      topicName: room.config.topicName,
      maxHp: room.config.maxHp,
      wordCount: room.config.wordCount,
      wordsPlayed: room.combatLog.length,
      player1: {
        id: room.player1.id,
        name: room.player1.name,
        hpLeft: room.player1.hp,
        correctCount: room.player1.correctCount,
        wrongCount: room.player1.wrongCount,
        maxCombo: room.player1.maxCombo,
        totalDamage: room.player1.totalDamage,
      },
      player2: {
        id: room.player2.id,
        name: room.player2.name,
        hpLeft: room.player2.hp,
        correctCount: room.player2.correctCount,
        wrongCount: room.player2.wrongCount,
        maxCombo: room.player2.maxCombo,
        totalDamage: room.player2.totalDamage,
      },
      winnerSlot: room.winnerSlot,
      winnerName: room.winnerName || "Hòa",
      reason: room.finishReason,
      durationSec,
      finishedAt: new Date(room.finishedAt).toISOString(),
    };
    saveLocalBattleHistoryRecord(record);
  }, [room]);

  const sendAction = useCallback(
    async (
      action:
        | "toggle_ready"
        | "start"
        | "submit_answer"
        | "skip_word"
        | "leave"
        | "rematch"
        | "switch_to_player",
      answer?: string,
      rematchWords?: unknown
    ): Promise<{ ok: boolean; correct?: boolean; error?: string }> => {
      try {
        const res = await fetch(`${BATTLE_API_BASE}/rooms/${roomId}/action`, {
          method: "POST",
          headers: getBattleAuthHeaders(
            action === "rematch" ? { "X-Silent-Loading": "1" } : undefined
          ),
          body: JSON.stringify({
            userId: clientId,
            action,
            answer,
            ...(rematchWords ? { rematchWords } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok || data.error) {
          return { ok: false, error: data.error };
        }
        if (data.room) {
          setRoom(data.room);
        }
        return { ok: true, correct: data.correct };
      } catch {
        return { ok: false, error: "Lỗi kết nối máy chủ." };
      }
    },
    [roomId, clientId]
  );

  const executeLeaveAndNavigate = async (destination = "/battle") => {
    setShowLeaveConfirmModal(false);
    setPendingExitHref(null);
    hasLeftRef.current = true;
    isPlayingRef.current = false;
    await sendAction("leave");
    if (destination.startsWith("http://") || destination.startsWith("https://")) {
      window.location.href = destination;
    } else {
      router.push(destination);
    }
  };

  const handleLeaveRoom = async () => {
    if (room?.status === "playing" && !closedReason) {
      setPendingExitHref("/battle");
      setShowLeaveConfirmModal(true);
      return;
    }
    await executeLeaveAndNavigate("/battle");
  };

  const handleRematch = async () => {
    setRematchLoading(true);
    setActionError(null);
    let rematchWords: unknown = undefined;
    if (room?.config) {
      const generated = await generateBattleWordsForRoom({
        level: room.config.level,
        topicId: room.config.topicId,
        topicName: room.config.topicName,
        wordCount: room.config.wordCount,
        scriptMode: room.config.scriptMode,
      });
      if (generated.words.length > 0) {
        rematchWords = generated.words;
      }
    }
    const res = await sendAction("rematch", undefined, rematchWords);
    setRematchLoading(false);
    if (!res.ok && res.error) {
      setActionError(res.error);
    }
  };

  const handleSendChat = async (text: string) => {
    await fetch(`${BATTLE_API_BASE}/rooms/${roomId}/chat`, {
      method: "POST",
      headers: getBattleAuthHeaders(),
      body: JSON.stringify({
        userId: clientId,
        userName: nicknameRef.current || nickname || "Khách",
        text,
      }),
    });
  };

  const handleCopyInvite = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(roomId).catch(() => {});
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="text-sm font-semibold text-[#6B7280]">
          Đang bước vào võ đài #{roomId}...
        </div>
      </div>
    );
  }

  if (closedReason || errorMsg || !room) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white border border-[#EAECEF] p-8 text-center space-y-4">
          <h2 className="text-lg font-extrabold text-[#111827]">
            {closedReason ? "Phòng đấu đã đóng" : "Không thể vào phòng"}
          </h2>
          <p className="text-sm text-[#6B7280]">
            {closedReason || errorMsg || "Phòng đấu không tồn tại hoặc đã bị xóa."}
          </p>
          <div className="pt-2">
            <Link
              href="/battle"
              className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold transition-colors"
            >
              Quay về danh sách phòng
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const p1 = room.player1;
  const p2 = room.player2;

  const isHost = room.hostId === clientId;
  const isPlayer = role === "player1" || role === "player2";
  const myPlayer = role === "player1" ? p1 : role === "player2" ? p2 : null;
  const myWord =
    role === "player1"
      ? room.playerWords?.[1] ?? null
      : role === "player2"
      ? room.playerWords?.[2] ?? null
      : null;
  const myLastSolvedWord =
    role === "player1"
      ? room.playerLastSolvedWords?.[1] ?? null
      : role === "player2"
      ? room.playerLastSolvedWords?.[2] ?? null
      : room.lastSolvedWord;
  const bothSeated = Boolean(p1 && p2);
  const allPlayersReady = Boolean(p1 && p2 && p1.ready && p2.ready);
  const canStart = isHost && room.status === "waiting" && allPlayersReady;
  const canSpectatorTakeSeat =
    role === "spectator" && room.status === "waiting" && (!p1 || !p2);

  const handleStartMatch = async () => {
    setActionError(null);
    const res = await sendAction("start");
    if (!res.ok && res.error) {
      setActionError(res.error);
    }
  };

  const handleToggleReady = async () => {
    setActionError(null);
    const res = await sendAction("toggle_ready");
    if (!res.ok && res.error) {
      setActionError(res.error);
    }
  };

  const isMatchActive = room.status === "playing" && !closedReason;

  return (
    <div
      className={
        isMatchActive
          ? "fixed inset-0 z-[115] h-[100dvh] w-full flex flex-col overflow-hidden bg-[#0D111C] text-white"
          : "min-h-screen bg-[#F8F9FA] text-[#111827] pb-20"
      }
    >
      <div
        className={
          isMatchActive
            ? "flex-1 min-h-0 flex flex-col w-full overflow-hidden"
            : "w-full px-3 sm:px-5 lg:px-8 py-4 space-y-4"
        }
      >
        {/* Top Room Utility Bar */}
        <div
          className={
            isMatchActive
              ? "shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2 bg-[#090D16] border-b border-[#23293A]"
              : "flex flex-wrap items-center justify-between gap-2.5"
          }
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleLeaveRoom}
              className={
                isMatchActive
                  ? "px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 hover:bg-white/15 text-xs font-bold text-white cursor-pointer transition-colors"
                  : "px-3 py-1.5 rounded-xl bg-white border border-[#EAECEF] hover:bg-[#F3F4F6] text-xs font-bold text-[#374151] cursor-pointer"
              }
            >
              ← Rời phòng
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1
                  className={`text-sm sm:text-base font-extrabold truncate ${
                    isMatchActive ? "text-white" : "text-[#111827]"
                  }`}
                >
                  {room.name}
                </h1>
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className={
                    isMatchActive
                      ? "px-2 py-0.5 rounded-md bg-white/10 border border-white/15 hover:border-[#FF5A79] font-mono text-[11px] font-bold text-slate-200 cursor-pointer"
                      : "px-2 py-0.5 rounded-md bg-white border border-[#EAECEF] hover:border-[#C81E45] font-mono text-[11px] font-bold text-[#374151] cursor-pointer"
                  }
                  title="Nhấn để sao chép mã phòng"
                >
                  {copiedCode ? "Đã chép!" : `#${room.id}`}
                </button>
              </div>
              <div
                className={`text-[11px] flex flex-wrap items-center gap-1.5 tabular-nums ${
                  isMatchActive ? "text-slate-400" : "text-[#6B7280]"
                }`}
              >
                <span className={`font-bold ${isMatchActive ? "text-slate-200" : "text-[#374151]"}`}>
                  {room.config.level}
                </span>
                <span>·</span>
                <span className="truncate max-w-[200px]">{room.config.topicName}</span>
                <span>·</span>
                <span>{room.config.wordCount} từ</span>
                <span>·</span>
                <span>{room.config.maxHp} HP</span>
                <span className="hidden sm:inline">·</span>
                <span
                  className={`hidden sm:inline font-semibold ${
                    isMatchActive ? "text-slate-200" : "text-[#374151]"
                  }`}
                >
                  {room.config.answerMode === "quiz" ? "Trắc nghiệm" : "Nhập ô chữ"}
                </span>
                <span>·</span>
                <span className={`font-semibold ${isMatchActive ? "text-[#FF8FA3]" : "text-[#C81E45]"}`}>
                  Vai trò: {role === "player1" ? "Võ sĩ 1" : role === "player2" ? "Võ sĩ 2" : "Khán giả"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isMatchActive && (
              <button
                type="button"
                onClick={() => setShowLiveChat((prev) => !prev)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                  showLiveChat
                    ? "bg-[#C81E45] border-[#FF5A79] text-white"
                    : "bg-white/10 border-white/15 hover:bg-white/15 text-slate-100"
                }`}
              >
                {showLiveChat ? "Đóng Chat" : `Chat (${room.messages.length})`}
              </button>
            )}

            {canSpectatorTakeSeat && (
              <button
                type="button"
                onClick={() => sendAction("switch_to_player")}
                className="px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Lên võ đài thi đấu
              </button>
            )}
          </div>
        </div>

        {/* Main Split Layout: Integrated 3D Arena + HP HUD + Input Dock (left) | Ephemeral Chat Panel (right) */}
        <div
          className={
            isMatchActive
              ? "relative flex-1 min-h-0 flex overflow-hidden"
              : "grid grid-cols-1 lg:grid-cols-[1fr_330px] gap-4 items-start"
          }
        >
          <div
            className={
              isMatchActive
                ? "flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden"
                : "space-y-4 min-w-0"
            }
          >
            {/* Three.js 3D Interactive Fighting Arena with Integrated Dual HP HUD & Embedded Answer Dock */}
            <BattleArena3D
              status={room.status}
              lastCombatEvent={room.lastCombatEvent}
              lastMissEvent={room.lastMissEvent}
              winnerSlot={room.winnerSlot}
              finishReason={room.finishReason}
              player1={p1}
              player2={p2}
              maxHp={room.config.maxHp}
              playerWords={room.playerWords}
              fullViewport={isMatchActive}
              overlayBottom={
                room.status === "playing" ? (
                  isPlayer && myWord ? (
                    <JapaneseSlotInput
                      word={myWord}
                      answerMode={room.config.answerMode || "input"}
                      defaultScriptMode={room.config.scriptMode}
                      skipVoted={false}
                      embedded
                      onSubmitAnswer={async (ans) => {
                        const res = await sendAction("submit_answer", ans);
                        return Boolean(res.correct);
                      }}
                      onSkipWord={async () => {
                        await sendAction("skip_word");
                      }}
                    />
                  ) : isPlayer ? (
                    <div className="rounded-2xl bg-[#0D111C]/88 backdrop-blur-md border border-[#343E57]/90 px-4 py-3 text-center text-white shadow-2xl">
                      <div className="text-sm sm:text-base font-extrabold text-emerald-300">
                        Bạn đã hoàn thành toàn bộ câu hỏi của mình!
                      </div>
                      <div className="text-[11px] text-slate-300 mt-0.5">
                        Đang chờ đối thủ trả lời nốt — trận đấu sẽ tính điểm theo thanh máu.
                      </div>
                    </div>
                  ) : (
                    /* Spectator live view: both fighters answer their own independent questions */
                    <div className="rounded-2xl bg-[#0D111C]/86 backdrop-blur-md border border-[#343E57]/90 px-4 py-3 text-white shadow-2xl space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                        <span className="text-emerald-300 uppercase tracking-wider">
                          Chế độ khán giả · {room.config.answerMode === "quiz" ? "Trắc nghiệm" : "Nhập ô chữ"}
                        </span>
                        <span className="text-slate-400">Mỗi võ sĩ có câu hỏi riêng</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {([1, 2] as const).map((slot) => {
                          const w = room.playerWords?.[slot] ?? null;
                          const pl = slot === 1 ? p1 : p2;
                          return (
                            <div
                              key={slot}
                              className={`rounded-xl border px-3 py-2 ${
                                slot === 1
                                  ? "border-[#C81E45]/60 bg-[#2A1019]/70"
                                  : "border-[#2563EB]/60 bg-[#0F1E36]/70"
                              }`}
                            >
                              <div className="flex items-center justify-between text-[10px] font-bold text-slate-300">
                                <span>
                                  <span className={slot === 1 ? "text-[#FF8FA3]" : "text-[#93C5FD]"}>
                                    P{slot}
                                  </span>{" "}
                                  {pl?.name || "—"}
                                </span>
                                <span className="font-mono tabular-nums">
                                  {w ? `Từ ${w.index + 1}/${w.total}` : "Đã xong"}
                                </span>
                              </div>
                              <div className="text-sm sm:text-base font-extrabold text-white truncate mt-0.5">
                                {w ? w.meaning : "Chờ đối thủ..."}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )
                ) : undefined
              }
            />

            {/* Bottom Battle Dock depending on Room Status */}
            {room.status === "waiting" && (
              <div className="rounded-2xl bg-white border border-[#EAECEF] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-base font-extrabold text-[#111827]">
                      {allPlayersReady
                        ? "Tất cả võ sĩ đã sẵn sàng — có thể bắt đầu trận đấu!"
                        : bothSeated
                        ? "Đang chờ tất cả võ sĩ bấm Sẵn sàng..."
                        : "Đang chờ đối thủ tham gia phòng..."}
                    </h2>
                    <p className="text-xs text-[#6B7280]">
                      Chia sẻ mã phòng <span className="font-mono font-bold text-[#111827]">#{room.id}</span> để bạn bè vào đấu hoặc xem với tư cách khán giả.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isPlayer && (
                      <button
                        type="button"
                        onClick={handleToggleReady}
                        className={`px-4 py-2.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                          myPlayer?.ready
                            ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                            : "bg-[#FFF5F6] border-[#FBD5DC] text-[#C81E45] hover:bg-[#FFE4E8]"
                        }`}
                      >
                        {myPlayer?.ready ? "✓ Đã sẵn sàng (Hủy)" : "Báo sẵn sàng"}
                      </button>
                    )}

                    {isHost && (
                      <button
                        type="button"
                        disabled={!canStart}
                        onClick={handleStartMatch}
                        className="px-5 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold cursor-pointer transition-colors"
                      >
                        {!bothSeated
                          ? "Chờ đủ 2 võ sĩ"
                          : !allPlayersReady
                          ? "Chờ tất cả sẵn sàng"
                          : "Bắt đầu trận đấu"}
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Ready Status Row for Both Players */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-[#F3F4F6] text-xs">
                  <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#FAFAFB] border border-[#EAECEF]">
                    <span className="font-bold text-[#111827] truncate">
                      <span className="text-[#C81E45] mr-1.5">P1</span>
                      {p1 ? p1.name : "Đang trống"}
                      {p1 && p1.id === room.hostId && (
                        <span className="ml-1.5 text-[10px] font-semibold text-[#6B7280]">(Chủ phòng)</span>
                      )}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                        !p1
                          ? "bg-gray-100 text-gray-500"
                          : p1.ready
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}
                    >
                      {!p1 ? "Chờ vào" : p1.ready ? "✓ Sẵn sàng" : "Chưa sẵn sàng"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#FAFAFB] border border-[#EAECEF]">
                    <span className="font-bold text-[#111827] truncate">
                      <span className="text-[#2563EB] mr-1.5">P2</span>
                      {p2 ? p2.name : "Đang chờ đối thủ"}
                      {p2 && p2.id === room.hostId && (
                        <span className="ml-1.5 text-[10px] font-semibold text-[#6B7280]">(Chủ phòng)</span>
                      )}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                        !p2
                          ? "bg-gray-100 text-gray-500"
                          : p2.ready
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-amber-50 text-amber-700 border border-amber-200"
                      }`}
                    >
                      {!p2 ? "Chờ vào" : p2.ready ? "✓ Sẵn sàng" : "Chưa sẵn sàng"}
                    </span>
                  </div>
                </div>

                {actionError && (
                  <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                    {actionError}
                  </div>
                )}
              </div>
            )}

            {room.status === "finished" && (
              <div className="rounded-2xl bg-white border border-[#EAECEF] p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EAECEF] pb-4">
                  <div>
                    <div className="text-xs font-extrabold uppercase tracking-wider text-[#C81E45]">
                      {room.finishReason === "ko"
                        ? "K.O. — HẠ GỤC ĐỐI THỦ"
                        : room.finishReason === "forfeit"
                        ? "CHIẾN THẮNG DO ĐỐI THỦ RỜI ĐÀI"
                        : room.winnerSlot === 0
                        ? "TRẬN ĐẤU HÒA"
                        : "HẾT TỪ VỰNG — THẮNG ĐIỂM HP"}
                    </div>
                    <h2 className="text-xl font-extrabold text-[#111827] mt-1">
                      {room.winnerSlot === 0
                        ? "Hai võ sĩ ngang tài ngang sức!"
                        : `${room.winnerName} giành chiến thắng!`}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isPlayer && p1 && p2 && (
                      <button
                        type="button"
                        disabled={rematchLoading}
                        onClick={handleRematch}
                        className="px-4 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition-colors"
                      >
                        {rematchLoading ? "AI đang sinh từ mới..." : "Đấu lại ngay"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleLeaveRoom}
                      className="px-4 py-2.5 rounded-xl border border-[#EAECEF] bg-white hover:bg-[#F8F9FA] text-[#374151] text-xs font-bold cursor-pointer"
                    >
                      Về danh sách phòng
                    </button>
                  </div>
                </div>

                {/* Match summary stats */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {[
                    { label: "Võ sĩ 1", player: p1, accent: "text-[#C81E45]" },
                    { label: "Võ sĩ 2", player: p2, accent: "text-[#2563EB]" },
                  ].map(({ label, player, accent }) => (
                    <div
                      key={label}
                      className="p-3.5 rounded-xl bg-[#F8F9FA] border border-[#EAECEF] space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className={`font-extrabold ${accent}`}>
                          {label}: {player?.name || "Đã rời phòng"}
                        </span>
                        <span className="font-mono font-bold text-[#111827] tabular-nums">
                          {player ? `${player.hp}/${player.maxHp} HP` : "—"}
                        </span>
                      </div>
                      {player && (
                        <div className="flex items-center gap-3 text-[#6B7280] tabular-nums">
                          <span>Đúng: {player.correctCount}</span>
                          <span>·</span>
                          <span>Sai: {player.wrongCount}</span>
                          <span>·</span>
                          <span>Max Combo: {player.maxCombo}x</span>
                          <span>·</span>
                          <span>Sát thương: {player.totalDamage}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Last solved word bar (isolated per player so opponent actions never leak or change your view) */}
            {myLastSolvedWord && room.status === "playing" && (
              <div
                className={
                  isMatchActive
                    ? "shrink-0 px-3 sm:px-5 py-1.5 bg-[#090D16] border-t border-[#23293A] flex flex-wrap items-center justify-between gap-2 text-xs"
                    : "px-4 py-2.5 rounded-xl bg-white border border-[#EAECEF] flex flex-wrap items-center justify-between gap-2 text-xs"
                }
              >
                <div className={isMatchActive ? "text-slate-300" : "text-[#4B5563]"}>
                  <span
                    className={`font-semibold mr-1.5 ${
                      isMatchActive ? "text-slate-400" : "text-[#6B7280]"
                    }`}
                  >
                    {isPlayer ? "Từ vừa qua của bạn:" : "Từ vừa qua:"}
                  </span>
                  <span className={`font-bold ${isMatchActive ? "text-white" : "text-[#111827]"}`}>
                    {myLastSolvedWord.meaning}
                  </span>
                  <span className="mx-1.5 text-slate-500">→</span>
                  <span
                    className={`font-extrabold ${
                      isMatchActive ? "text-[#FF8FA3]" : "text-[#C81E45]"
                    }`}
                  >
                    {myLastSolvedWord.kanji || myLastSolvedWord.hiragana}
                  </span>
                  {myLastSolvedWord.kanji &&
                    myLastSolvedWord.hiragana &&
                    myLastSolvedWord.kanji !== myLastSolvedWord.hiragana && (
                      <span className={isMatchActive ? "text-slate-400" : "text-[#6B7280]"}>
                        {" "}
                        ({myLastSolvedWord.hiragana})
                      </span>
                    )}
                </div>
                <div
                  className={`text-[11px] font-semibold ${
                    isMatchActive ? "text-slate-400" : "text-[#6B7280]"
                  }`}
                >
                  {myLastSolvedWord.solvedBySlot === 0
                    ? "Đã bỏ qua"
                    : `${myLastSolvedWord.solvedByName} · ${myLastSolvedWord.skillNameVi} (-${myLastSolvedWord.damage} HP)`}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Ephemeral Chat + Combat Log */}
          {!isMatchActive ? (
            <RoomChatPanel
              messages={room.messages}
              combatLog={room.combatLog}
              spectators={room.spectators}
              onSendMessage={handleSendChat}
              disabled={Boolean(closedReason)}
            />
          ) : (
            showLiveChat && (
              <>
                <div
                  onClick={() => setShowLiveChat(false)}
                  className="lg:hidden fixed inset-0 z-[121] bg-black/50 backdrop-blur-[1px]"
                />
                <div className="fixed inset-y-0 right-0 z-[122] w-[88vw] max-w-[340px] lg:static lg:z-auto lg:w-[330px] h-full shrink-0 shadow-2xl lg:shadow-none">
                  <RoomChatPanel
                    messages={room.messages}
                    combatLog={room.combatLog}
                    spectators={room.spectators}
                    onSendMessage={handleSendChat}
                    disabled={Boolean(closedReason)}
                    className="bg-white text-[#111827] border-l border-[#23293A] flex flex-col h-full overflow-hidden"
                  />
                </div>
              </>
            )
          )}
        </div>
      </div>

      {/* Confirm Leave Match Dialog (during active match) */}
      {showLeaveConfirmModal && (
        <div className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#EAECEF] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#FFF5F6] border-b border-[#FBD5DC]">
              <h3 className="text-base font-extrabold text-[#111827]">
                Xác nhận thoát trận đấu?
              </h3>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                {isPlayer
                  ? "Trận đấu đang diễn ra! Nếu bạn rời phòng bây giờ, bạn sẽ bị xử thua (Forfeit) và trận đấu sẽ kết thúc."
                  : "Trận đấu đang diễn ra trực tiếp. Bạn có chắc chắn muốn rời khỏi phòng đấu không?"}
              </p>
            </div>
            <div className="px-5 py-4 flex items-center justify-end gap-2.5 bg-[#FAFAFB]">
              <button
                type="button"
                onClick={() => {
                  setShowLeaveConfirmModal(false);
                  setPendingExitHref(null);
                }}
                className="px-4 py-2 rounded-xl border border-[#EAECEF] bg-white hover:bg-gray-50 text-xs font-bold text-[#374151] cursor-pointer transition-colors"
              >
                Ở lại trận đấu
              </button>
              <button
                type="button"
                onClick={() => executeLeaveAndNavigate(pendingExitHref || "/battle")}
                className="px-4 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Xác nhận thoát
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function BattleRoomPage() {
  return (
    <AuthGuard
      featureName="Đấu trường online"
      description="Đăng nhập để vào phòng Đấu trường online, tham gia đối kháng từ vựng 1v1 hoặc theo dõi trận đấu trực tiếp."
    >
      <BattleRoomContent />
    </AuthGuard>
  );
}

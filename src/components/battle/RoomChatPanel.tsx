"use client";

import React, { useEffect, useRef, useState } from "react";
import { BattleChatMessage, BattleCombatEvent, BattleSpectatorState } from "@/types/battle";

interface RoomChatPanelProps {
  messages: BattleChatMessage[];
  combatLog: BattleCombatEvent[];
  spectators: BattleSpectatorState[];
  onSendMessage: (text: string) => Promise<void>;
  disabled?: boolean;
  className?: string;
}

export default function RoomChatPanel({
  messages,
  combatLog,
  spectators,
  onSendMessage,
  disabled = false,
  className,
}: RoomChatPanelProps) {
  const [tab, setTab] = useState<"chat" | "combat">("chat");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (tab === "chat" && messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  }, [messages.length, tab]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending || disabled) return;
    setSending(true);
    setDraft("");
    try {
      await onSendMessage(trimmed);
    } finally {
      setSending(false);
    }
  };

  const roleTag = (role: BattleChatMessage["role"]) => {
    if (role === "player1") return { label: "P1", cls: "text-[#C81E45]" };
    if (role === "player2") return { label: "P2", cls: "text-[#2563EB]" };
    if (role === "spectator") return { label: "Khán giả", cls: "text-emerald-700" };
    return { label: "Hệ thống", cls: "text-[#6B7280]" };
  };

  return (
    <aside
      className={
        className ||
        "rounded-2xl bg-white border border-[#EAECEF] flex flex-col h-[460px] lg:h-[680px] overflow-hidden"
      }
    >
      {/* Header tabs */}
      <div className="px-4 pt-3 border-b border-[#EAECEF] flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setTab("chat")}
            className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              tab === "chat"
                ? "border-[#C81E45] text-[#C81E45]"
                : "border-transparent text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            Chat phòng ({messages.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("combat")}
            className={`pb-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              tab === "combat"
                ? "border-[#C81E45] text-[#C81E45]"
                : "border-transparent text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            Chiêu thức ({combatLog.length})
          </button>
        </div>

        <span className="pb-2.5 text-[11px] font-semibold text-[#6B7280] tabular-nums">
          {spectators.length} khán giả
        </span>
      </div>

      {/* Ephemeral notice */}
      <div className="px-4 py-1.5 bg-[#F8F9FA] border-b border-[#EAECEF] text-[11px] text-[#6B7280]">
        Tin nhắn chỉ tồn tại trong phiên phòng này và tự xóa khi phòng đóng.
      </div>

      {/* Body */}
      {tab === "chat" ? (
        <>
          <div
            ref={messagesContainerRef}
            className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5"
          >
            {messages.length === 0 ? (
              <div className="text-xs text-[#9CA3AF] text-center py-8">
                Chưa có tin nhắn nào. Hãy gửi lời chào võ sĩ hoặc cổ vũ trận đấu!
              </div>
            ) : (
              messages.map((msg) => {
                if (msg.role === "system") {
                  return (
                    <div
                      key={msg.id}
                      className="text-[11px] text-[#6B7280] bg-[#F8F9FA] rounded-lg px-2.5 py-1.5 leading-relaxed"
                    >
                      {msg.text}
                    </div>
                  );
                }
                const tag = roleTag(msg.role);
                const timeStr = new Date(msg.timestamp).toLocaleTimeString("vi-VN", {
                  hour: "2-digit",
                  minute: "2-digit",
                });
                return (
                  <div key={msg.id} className="text-xs leading-relaxed">
                    <div className="flex items-baseline gap-1.5">
                      <span className={`text-[10px] font-extrabold uppercase ${tag.cls}`}>
                        [{tag.label}]
                      </span>
                      <span className="font-bold text-[#111827] truncate max-w-[140px]">
                        {msg.senderName}
                      </span>
                      <span className="text-[10px] text-[#9CA3AF] font-mono ml-auto shrink-0">
                        {timeStr}
                      </span>
                    </div>
                    <p className="text-[#374151] mt-0.5 break-words">{msg.text}</p>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleSend}
            className="p-3 border-t border-[#EAECEF] bg-[#F8F9FA] flex items-center gap-2"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={240}
              disabled={disabled || sending}
              placeholder="Nhắn tin trong phòng..."
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#EAECEF] bg-white text-xs text-[#111827] focus:outline-none focus:border-[#C81E45]"
            />
            <button
              type="submit"
              disabled={disabled || sending || !draft.trim()}
              className="px-3.5 py-2 rounded-xl bg-[#111827] hover:bg-[#1F2937] disabled:opacity-45 text-white text-xs font-bold cursor-pointer transition-colors shrink-0"
            >
              Gửi
            </button>
          </form>
        </>
      ) : (
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
          {combatLog.length === 0 ? (
            <div className="text-xs text-[#9CA3AF] text-center py-8">
              Chưa có đòn đánh nào được tung ra.
            </div>
          ) : (
            [...combatLog].reverse().map((ev) => (
              <div
                key={ev.id}
                className="p-2.5 rounded-xl border border-[#EAECEF] bg-[#F8F9FA] space-y-1 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-bold ${
                      ev.attackerSlot === 1 ? "text-[#C81E45]" : "text-[#2563EB]"
                    }`}
                  >
                    {ev.attackerName}
                  </span>
                  <span className="font-mono font-bold text-[#C81E45] tabular-nums">
                    -{ev.damage} HP
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-[#111827]">
                  {ev.skillNameVi}
                  {ev.combo >= 2 && (
                    <span className="ml-1.5 text-amber-600 font-mono">
                      ({ev.combo}x combo)
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#6B7280]">
                  {ev.wordKanji || ev.wordHiragana}
                  {ev.wordKanji && ev.wordHiragana && ev.wordKanji !== ev.wordHiragana
                    ? ` (${ev.wordHiragana})`
                    : ""}{" "}
                  — {ev.wordMeaning}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Spectator Roster Footer */}
      {spectators.length > 0 && (
        <div className="px-4 py-2 border-t border-[#EAECEF] bg-white text-[11px] text-[#6B7280] truncate">
          <span className="font-semibold text-[#374151]">Khán giả: </span>
          {spectators.map((s) => s.name).join(", ")}
        </div>
      )}
    </aside>
  );
}

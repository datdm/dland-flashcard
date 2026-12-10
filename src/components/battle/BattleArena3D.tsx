"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  BattleCombatEvent,
  BattleMissEvent,
  BattlePlayerState,
  BattleRoomStatus,
  BattleWordPrompt,
} from "@/types/battle";
import { BattleDojoScene, CameraPreset } from "@/lib/battle3d/arenaScene";
import { combatAudio } from "@/lib/battle3d/combatAudio";

interface BattleArena3DProps {
  status: BattleRoomStatus;
  lastCombatEvent: BattleCombatEvent | null;
  lastMissEvent: BattleMissEvent | null;
  winnerSlot: 1 | 2 | 0 | null;
  finishReason: "ko" | "words_completed" | "forfeit" | null;
  player1: BattlePlayerState | null;
  player2: BattlePlayerState | null;
  maxHp: number;
  playerWords: { 1: BattleWordPrompt | null; 2: BattleWordPrompt | null };
  overlayBottom?: React.ReactNode;
}

export default function BattleArena3D({
  status,
  lastCombatEvent,
  lastMissEvent,
  winnerSlot,
  finishReason,
  player1,
  player2,
  maxHp,
  playerWords,
  overlayBottom,
}: BattleArena3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<BattleDojoScene | null>(null);
  const lastCombatIdRef = useRef<string | null>(null);
  const lastMissIdRef = useRef<string | null>(null);
  const prevStatusRef = useRef<BattleRoomStatus>(status);

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("cinematic");
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bannerEvent, setBannerEvent] = useState<BattleCombatEvent | null>(null);

  // Mount Three.js scene once in isolated DOM container
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    const dojo = new BattleDojoScene(el);
    sceneRef.current = dojo;

    return () => {
      dojo.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Track native Fullscreen state
  useEffect(() => {
    const handleFsChange = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement;
      setIsFullscreen(Boolean(fsEl && containerRef.current && fsEl === containerRef.current));
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
    };
  }, []);

  const toggleFullscreen = async () => {
    const target = containerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!target) return;

    const doc = document as Document & {
      webkitFullscreenElement?: Element;
      webkitExitFullscreen?: () => Promise<void> | void;
    };

    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement) {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } else {
        if (target.requestFullscreen) {
          await target.requestFullscreen();
        } else if (target.webkitRequestFullscreen) {
          await target.webkitRequestFullscreen();
        }
      }
    } catch {
      // ignore browser fullscreen denial
    }
  };

  // Sync camera preset
  useEffect(() => {
    sceneRef.current?.setCameraPreset(cameraPreset);
  }, [cameraPreset]);

  // Sync sound mute
  useEffect(() => {
    combatAudio.setMuted(muted);
  }, [muted]);

  // Match status transitions (start gong / reset on rematch)
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;

    if (status === "playing" && prev !== "playing") {
      sceneRef.current?.setMatchWinner(null);
      combatAudio.playStartGong();
      setBannerEvent(null);
    } else if (status === "waiting") {
      sceneRef.current?.setMatchWinner(null);
      setBannerEvent(null);
    } else if (status === "finished" && winnerSlot !== null) {
      sceneRef.current?.setMatchWinner(winnerSlot);
      if (finishReason !== "ko") {
        combatAudio.playKO();
      }
    }
  }, [status, winnerSlot, finishReason]);

  // Trigger 3D punch/kick animation & audio on new combat hit
  useEffect(() => {
    if (!lastCombatEvent) return;
    if (lastCombatEvent.id === lastCombatIdRef.current) return;
    lastCombatIdRef.current = lastCombatEvent.id;

    const isKO = status === "finished" && finishReason === "ko";
    sceneRef.current?.playAttack(
      lastCombatEvent.attackerSlot,
      lastCombatEvent.skill,
      lastCombatEvent.isCrit,
      isKO
    );
    combatAudio.playSkillHit(lastCombatEvent.skill, lastCombatEvent.isCrit);
    if (isKO) {
      window.setTimeout(() => combatAudio.playKO(), 280);
    }

    setBannerEvent(lastCombatEvent);
    const timer = window.setTimeout(() => {
      setBannerEvent((cur) => (cur?.id === lastCombatEvent.id ? null : cur));
    }, 2300);

    return () => window.clearTimeout(timer);
  }, [lastCombatEvent, status, finishReason]);

  // Trigger miss wobble & thud
  useEffect(() => {
    if (!lastMissEvent) return;
    if (lastMissEvent.id === lastMissIdRef.current) return;
    lastMissIdRef.current = lastMissEvent.id;

    sceneRef.current?.playMiss(lastMissEvent.playerSlot);
    combatAudio.playMiss();
  }, [lastMissEvent]);

  const p1HpPct = player1
    ? Math.max(0, Math.min(100, (player1.hp / Math.max(1, player1.maxHp)) * 100))
    : 0;
  const p2HpPct = player2
    ? Math.max(0, Math.min(100, (player2.hp / Math.max(1, player2.maxHp)) * 100))
    : 0;

  return (
    <div
      ref={containerRef}
      className={`relative w-full overflow-hidden bg-[#1b2030] select-none ${
        isFullscreen
          ? "h-screen rounded-none border-0"
          : "h-[560px] sm:h-[620px] lg:h-[680px] rounded-2xl border border-[#23293A]"
      }`}
    >
      {/* Isolated WebGL canvas mount — React never renders children inside this div */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {/* Integrated Top Dual HP Bar HUD inside Arena Viewport */}
      <div className="pointer-events-none absolute top-0 inset-x-0 z-10 px-3 sm:px-4 pt-3 pb-7 bg-gradient-to-b from-[#0D111C]/95 via-[#0D111C]/72 to-transparent text-white">
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2.5 sm:gap-4">
          {/* Player 1 HP Bar */}
          <div className="space-y-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="px-1.5 py-0.5 rounded bg-[#C81E45]/30 border border-[#FF5A79]/50 text-[10px] font-black text-[#FF8FA3] uppercase shrink-0">
                  P1
                </span>
                <span className="text-xs sm:text-sm font-extrabold truncate">
                  {player1 ? player1.name : "Đang chờ võ sĩ 1"}
                </span>
                {status === "waiting" && player1 && (
                  <span
                    className={`hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                      player1.ready
                        ? "bg-emerald-500/25 text-emerald-300 border border-emerald-400/40"
                        : "bg-amber-500/20 text-amber-200 border border-amber-400/30"
                    }`}
                  >
                    {player1.ready ? "✓ Sẵn sàng" : "Chưa sẵn sàng"}
                  </span>
                )}
                {player1 && player1.combo >= 2 && (
                  <span className="text-[10px] sm:text-[11px] font-mono font-bold text-amber-300 shrink-0">
                    {player1.combo}x COMBO
                  </span>
                )}
              </div>
              <span className="font-mono text-[11px] sm:text-xs font-extrabold tabular-nums text-white shrink-0">
                {player1 ? `${player1.hp}/${player1.maxHp}` : `0/${maxHp}`}
              </span>
            </div>

            <div className="h-3 sm:h-3.5 w-full rounded-full bg-[#1C2233] overflow-hidden border border-[#343E57] shadow-inner">
              <div
                className="h-full bg-gradient-to-r from-[#E11D48] via-[#F43F5E] to-[#FF6B81] transition-all duration-300"
                style={{ width: `${p1HpPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-300/90 tabular-nums">
              <span>Đúng: {player1?.correctCount ?? 0}</span>
              {status === "playing" && (
                <span className="font-mono font-bold text-amber-200">
                  {playerWords?.[1] ? `Từ ${playerWords[1].index + 1}/${playerWords[1].total}` : "Đã xong"}
                </span>
              )}
              <span>Sát thương: {player1?.totalDamage ?? 0}</span>
            </div>
          </div>

          {/* Center VS & Live Progress */}
          <div className="flex flex-col items-center justify-center px-1.5 sm:px-2.5 pt-0.5 text-center shrink-0">
            <span className="text-sm sm:text-base font-black tracking-widest text-amber-300 drop-shadow">
              VS
            </span>
            <span className="mt-0.5 px-2 py-0.5 rounded-full bg-[#141926]/90 border border-[#343E57] text-[10px] font-mono font-bold text-slate-200 tabular-nums whitespace-nowrap">
              {status === "playing"
                ? "ĐANG ĐẤU"
                : status === "finished"
                ? "KẾT THÚC"
                : "CHỜ ĐẤU"}
            </span>
          </div>

          {/* Player 2 HP Bar */}
          <div className="space-y-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-[11px] sm:text-xs font-extrabold tabular-nums text-white shrink-0">
                {player2 ? `${player2.hp}/${player2.maxHp}` : `0/${maxHp}`}
              </span>
              <div className="flex items-center gap-1.5 min-w-0 justify-end">
                {player2 && player2.combo >= 2 && (
                  <span className="text-[10px] sm:text-[11px] font-mono font-bold text-amber-300 shrink-0">
                    {player2.combo}x COMBO
                  </span>
                )}
                {status === "waiting" && player2 && (
                  <span
                    className={`hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                      player2.ready
                        ? "bg-emerald-500/25 text-emerald-300 border border-emerald-400/40"
                        : "bg-amber-500/20 text-amber-200 border border-amber-400/30"
                    }`}
                  >
                    {player2.ready ? "✓ Sẵn sàng" : "Chưa sẵn sàng"}
                  </span>
                )}
                <span className="text-xs sm:text-sm font-extrabold truncate">
                  {player2 ? player2.name : "Đang chờ đối thủ"}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#2563EB]/30 border border-[#60A5FA]/50 text-[10px] font-black text-[#93C5FD] uppercase shrink-0">
                  P2
                </span>
              </div>
            </div>

            <div className="h-3 sm:h-3.5 w-full rounded-full bg-[#1C2233] overflow-hidden border border-[#343E57] shadow-inner flex justify-end">
              <div
                className="h-full bg-gradient-to-l from-[#2563EB] via-[#3B82F6] to-[#38BDF8] transition-all duration-300"
                style={{ width: `${p2HpPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-300/90 tabular-nums">
              <span>Sát thương: {player2?.totalDamage ?? 0}</span>
              {status === "playing" && (
                <span className="font-mono font-bold text-amber-200">
                  {playerWords?.[2] ? `Từ ${playerWords[2].index + 1}/${playerWords[2].total}` : "Đã xong"}
                </span>
              )}
              <span>Đúng: {player2?.correctCount ?? 0}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-top Compact Controls Bar: Camera Presets + Sound + Fullscreen */}
      <div className="pointer-events-none absolute top-[82px] sm:top-[88px] inset-x-3 flex items-center justify-center sm:justify-end gap-1.5 z-10">
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5">
          <div className="flex items-center rounded-lg bg-[#141926]/90 backdrop-blur-xs border border-[#2D3548] p-0.5 text-[10px] sm:text-[11px] font-semibold">
            {(
              [
                { id: "cinematic", label: "Điện ảnh" },
                { id: "arcade", label: "Đối kháng" },
                { id: "closeup", label: "Cận cảnh" },
              ] as Array<{ id: CameraPreset; label: string }>
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => setCameraPreset(cam.id)}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer ${
                  cameraPreset === cam.id
                    ? "bg-[#C81E45] text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="px-2.5 py-1 rounded-lg bg-[#141926]/90 backdrop-blur-xs border border-[#2D3548] text-slate-200 hover:text-white text-[10px] sm:text-[11px] font-semibold cursor-pointer"
            title={muted ? "Bật âm thanh chiến đấu" : "Tắt âm thanh chiến đấu"}
          >
            {muted ? "Tắt tiếng" : "Âm thanh"}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#141926]/90 backdrop-blur-xs border border-[#2D3548] hover:border-[#FF5A79] text-slate-100 hover:text-white text-[10px] sm:text-[11px] font-semibold cursor-pointer transition-colors"
            title={isFullscreen ? "Thoát toàn màn hình (Esc)" : "Mở toàn màn hình"}
          >
            {isFullscreen ? (
              <>
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                </svg>
                <span>Thu nhỏ</span>
              </>
            ) : (
              <>
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                </svg>
                <span>Toàn màn hình</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Transient Combat Skill Impact Callout */}
      {bannerEvent && (
        <div className="pointer-events-none absolute top-[122px] sm:top-[128px] left-1/2 -translate-x-1/2 z-10 flex flex-col items-center">
          <div
            className={`px-4 py-1.5 rounded-xl border text-center shadow-lg ${
              bannerEvent.attackerSlot === 1
                ? "bg-[#2A1019]/95 border-[#FF4D6D] text-white"
                : "bg-[#0F1E36]/95 border-[#38BDF8] text-white"
            }`}
          >
            <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold tracking-tight whitespace-nowrap">
              <span>{bannerEvent.attackerName}</span>
              <span className="text-amber-300">{bannerEvent.skillNameVi}!</span>
              <span className="font-mono text-[#FF6B81] tabular-nums">
                -{bannerEvent.damage} HP
              </span>
              {bannerEvent.combo >= 2 && (
                <span className="text-amber-300 font-mono text-[11px]">
                  {bannerEvent.combo}x COMBO
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              Đáp án:{" "}
              <span className="font-bold text-white">
                {bannerEvent.wordKanji || bannerEvent.wordHiragana}
              </span>
              {bannerEvent.wordKanji &&
                bannerEvent.wordHiragana &&
                bannerEvent.wordKanji !== bannerEvent.wordHiragana && (
                  <span className="text-slate-400"> ({bannerEvent.wordHiragana})</span>
                )}{" "}
              · {bannerEvent.wordMeaning}
            </div>
          </div>
        </div>
      )}

      {/* Embedded Bottom In-Game Interactive Overlay (Slot Input / Quiz / Spectator Prompt) */}
      {overlayBottom && (
        <div className="pointer-events-auto absolute bottom-3 inset-x-3 z-20 max-w-3xl mx-auto">
          {overlayBottom}
        </div>
      )}
    </div>
  );
}

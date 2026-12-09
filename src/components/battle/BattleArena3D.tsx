"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  BattleCombatEvent,
  BattleMissEvent,
  BattleRoomStatus,
} from "@/types/battle";
import { BattleDojoScene, CameraPreset } from "@/lib/battle3d/arenaScene";
import { combatAudio } from "@/lib/battle3d/combatAudio";

interface BattleArena3DProps {
  status: BattleRoomStatus;
  lastCombatEvent: BattleCombatEvent | null;
  lastMissEvent: BattleMissEvent | null;
  winnerSlot: 1 | 2 | 0 | null;
  finishReason: "ko" | "words_completed" | "forfeit" | null;
  player1Name: string | null;
  player2Name: string | null;
}

export default function BattleArena3D({
  status,
  lastCombatEvent,
  lastMissEvent,
  winnerSlot,
  finishReason,
  player1Name,
  player2Name,
}: BattleArena3DProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<BattleDojoScene | null>(null);
  const lastCombatIdRef = useRef<string | null>(null);
  const lastMissIdRef = useRef<string | null>(null);
  const prevStatusRef = useRef<BattleRoomStatus>(status);

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("cinematic");
  const [muted, setMuted] = useState(false);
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

  return (
    <div className="relative w-full h-full min-h-[300px] sm:min-h-[360px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-[#23293A] bg-[#1b2030] select-none">
      {/* Isolated WebGL canvas mount — React never renders children inside this div */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {/* Minimal corner fighter labels (opaque solid pills, zero backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute bottom-3 left-3 flex items-center gap-2">
        <div className="px-2.5 py-1 rounded-lg bg-[#141926] border border-[#C81E45]/70 text-white text-xs font-bold shadow-sm">
          <span className="text-[#FF5A79] mr-1.5">P1</span>
          <span>{player1Name || "Đang chờ..."}</span>
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-2">
        <div className="px-2.5 py-1 rounded-lg bg-[#141926] border border-[#2563EB]/70 text-white text-xs font-bold shadow-sm">
          <span className="text-[#60A5FA] mr-1.5">P2</span>
          <span>{player2Name || "Đang chờ..."}</span>
        </div>
      </div>

      {/* Top-right compact camera & sound controls (opaque dark surface, no backdrop-filter) */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
        <div className="flex items-center rounded-lg bg-[#141926] border border-[#2D3548] p-0.5 text-[11px] font-semibold">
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
          className="px-2.5 py-1.5 rounded-lg bg-[#141926] border border-[#2D3548] text-slate-200 hover:text-white text-[11px] font-semibold cursor-pointer"
          title={muted ? "Bật âm thanh chiến đấu" : "Tắt âm thanh chiến đấu"}
        >
          {muted ? "Tắt tiếng" : "Âm thanh"}
        </button>
      </div>

      {/* Transient Combat Skill Impact Callout */}
      {bannerEvent && (
        <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center">
          <div
            className={`px-4 py-1.5 rounded-xl border text-center shadow-lg ${
              bannerEvent.attackerSlot === 1
                ? "bg-[#2A1019] border-[#FF4D6D] text-white"
                : "bg-[#0F1E36] border-[#38BDF8] text-white"
            }`}
          >
            <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold tracking-tight">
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
    </div>
  );
}

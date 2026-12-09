import { BattleMatchRecord } from "@/types/battle";
import { StorageKeys } from "./storage";

const TAB_CLIENT_ID_KEY = "dland_battle_tab_client_id";
const NICKNAME_KEY = "dland_battle_nickname";

export function getBattleClientId(): string {
  if (typeof window === "undefined") return "ssr-client";
  try {
    let id = window.sessionStorage.getItem(TAB_CLIENT_ID_KEY);
    if (!id) {
      const rand =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID().slice(0, 12)
          : Math.random().toString(36).slice(2, 12);
      id = `f-${rand}`;
      window.sessionStorage.setItem(TAB_CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return `f-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getBattleNickname(authUsername?: string | null): string {
  if (typeof window === "undefined") return authUsername || "Võ sĩ";
  try {
    const saved = window.localStorage.getItem(NICKNAME_KEY);
    if (saved && saved.trim()) return saved.trim();
    if (authUsername && authUsername.trim()) return authUsername.trim();
    const tag = getBattleClientId().slice(-4).toUpperCase();
    return `Võ sĩ ${tag}`;
  } catch {
    return authUsername || "Võ sĩ";
  }
}

export function setBattleNickname(name: string): string {
  const cleaned = name.replace(/[\r\n\t]+/g, " ").trim().slice(0, 28);
  if (typeof window !== "undefined" && cleaned) {
    try {
      window.localStorage.setItem(NICKNAME_KEY, cleaned);
    } catch {
      // ignore quota error
    }
  }
  return cleaned;
}

export function loadLocalBattleHistory(): BattleMatchRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(StorageKeys.BATTLE_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BattleMatchRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalBattleHistoryRecord(record: BattleMatchRecord): void {
  if (typeof window === "undefined") return;
  try {
    const current = loadLocalBattleHistory();
    if (current.some((r) => r.id === record.id || (r.roomId === record.roomId && r.finishedAt === record.finishedAt))) {
      return;
    }
    const next = [record, ...current].slice(0, 100);
    window.localStorage.setItem(StorageKeys.BATTLE_HISTORY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function mergeBattleHistory(
  serverRecords: BattleMatchRecord[],
  localRecords: BattleMatchRecord[]
): BattleMatchRecord[] {
  const map = new Map<string, BattleMatchRecord>();
  for (const r of [...serverRecords, ...localRecords]) {
    const key = `${r.roomId}-${r.finishedAt}`;
    if (!map.has(key)) {
      map.set(key, r);
    }
  }
  return Array.from(map.values())
    .sort((a, b) => new Date(b.finishedAt).getTime() - new Date(a.finishedAt).getTime())
    .slice(0, 100);
}

export function formatDurationSec(sec: number): string {
  if (!sec || sec < 0) return "0s";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}p ${s}s` : `${s}s`;
}

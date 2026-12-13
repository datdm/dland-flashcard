"use client";

import { useState, useEffect, useCallback } from "react";
import {
  ActiveDeviceSession,
  getActiveSessions,
  revokeDeviceSession,
} from "@/lib/syncService";
import { useAuth } from "@/context/AuthContext";

function formatDateTime(value: string): string {
  try {
    return new Date(value).toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return value;
  }
}

function getDeviceIcon(deviceType: string): string {
  switch (deviceType) {
    case "mobile":
      return "📱";
    case "tablet":
      return "📲";
    case "extension":
      return "🧩";
    default:
      return "💻";
  }
}

export default function ActiveDevicesPanel() {
  const { logout } = useAuth();
  const [sessions, setSessions] = useState<ActiveDeviceSession[]>([]);
  const [maxDevices, setMaxDevices] = useState<number>(2);
  const [loading, setLoading] = useState<boolean>(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await getActiveSessions();
    if (result.success) {
      setSessions(result.sessions);
      setMaxDevices(result.maxDevices);
    } else {
      setError(result.error || "Không thể tải danh sách thiết bị.");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleRevoke = async (session: ActiveDeviceSession) => {
    setRevokingId(session.sessionId);
    setError(null);
    const res = await revokeDeviceSession(session.sessionId);
    setRevokingId(null);

    if (!res.success) {
      setError(res.error || "Không thể đăng xuất thiết bị.");
      return;
    }

    if (res.revokedCurrent) {
      logout();
      return;
    }

    setSessions((prev) => prev.filter((s) => s.sessionId !== session.sessionId));
  };

  return (
    <div className="pt-2 border-t border-[#F1F3F5] space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className="text-xs sm:text-[13px] font-bold text-[#111827]">
            Thiết bị đang đăng nhập
          </h3>
          <p className="text-[11px] text-[#6B7280] mt-0.5">
            Tài khoản được phép đăng nhập cùng lúc tối đa {maxDevices} thiết bị. Khi đăng nhập thiết bị thứ {maxDevices + 1}, thiết bị cũ nhất sẽ tự động đăng xuất.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-md bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] text-[11px] font-bold tabular-nums">
            {sessions.length}/{maxDevices} thiết bị
          </span>
          <button
            type="button"
            onClick={loadSessions}
            disabled={loading}
            className="px-2.5 py-1 rounded-lg bg-[#F8F9FA] hover:bg-[#F1F3F5] border border-[#EAECEF] text-[11px] font-semibold text-[#4B5563] transition-colors cursor-pointer disabled:opacity-50"
          >
            {loading ? "Đang tải..." : "Làm mới"}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
          {error}
        </div>
      )}

      {loading && sessions.length === 0 ? (
        <div className="p-4 rounded-xl bg-[#F8F9FA] border border-[#F1F3F5] text-xs text-[#6B7280] text-center">
          Đang tải danh sách thiết bị đang đăng nhập...
        </div>
      ) : sessions.length === 0 ? (
        <div className="p-4 rounded-xl bg-[#F8F9FA] border border-[#F1F3F5] text-xs text-[#6B7280] text-center">
          Chưa có thiết bị nào được ghi nhận.
        </div>
      ) : (
        <div className="space-y-2">
          {sessions.map((session) => {
            const isBusy = revokingId === session.sessionId;
            return (
              <div
                key={session.sessionId}
                className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                  session.isCurrent
                    ? "bg-[#FFF8F9] border-[#FBD5DC]"
                    : "bg-[#F8F9FA] border-[#F1F3F5]"
                }`}
              >
                <div className="min-w-0 flex items-start gap-2.5">
                  <span className="text-lg leading-none mt-0.5 shrink-0">
                    {getDeviceIcon(session.deviceType)}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-[#111827] truncate">
                        {session.deviceName}
                      </span>
                      {session.isCurrent && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                          Thiết bị này
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#6B7280] flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5">
                      <span>
                        {session.browser} · {session.os}
                      </span>
                      {session.ipAddress && <span>IP: {session.ipAddress}</span>}
                      <span>Hoạt động: {formatDateTime(session.lastActiveAt)}</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleRevoke(session)}
                  className="self-start sm:self-auto px-3 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {isBusy
                    ? "Đang xử lý..."
                    : session.isCurrent
                    ? "Đăng xuất"
                    : "Đăng xuất thiết bị"}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

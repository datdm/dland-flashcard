"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import type { LoginDeviceWarning } from "@/lib/syncService";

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

function formatDeviceTime(value: string): string {
  try {
    return new Date(value).toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function AuthModal() {
  const router = useRouter();
  const { authModalConfig, closeAuthModal, login, register } = useAuth();
  const { isOpen, reason, onSuccess } = authModalConfig;

  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [deviceWarning, setDeviceWarning] = useState<LoginDeviceWarning | null>(null);
  const [selectedEvictIds, setSelectedEvictIds] = useState<string[]>([]);

  const resetForm = useCallback(() => {
    setUsername("");
    setPassword("");
    setConfirmPassword("");
    setError("");
    setDeviceWarning(null);
    setSelectedEvictIds([]);
    setMode("login");
  }, []);

  // Always clear form inputs when modal closes or user logs out / session expires
  useEffect(() => {
    if (!isOpen) {
      resetForm();
    }
  }, [isOpen, resetForm]);

  useEffect(() => {
    window.addEventListener("user-logged-out", resetForm);
    window.addEventListener("auth-session-expired", resetForm);
    return () => {
      window.removeEventListener("user-logged-out", resetForm);
      window.removeEventListener("auth-session-expired", resetForm);
    };
  }, [resetForm]);

  if (!isOpen) return null;

  const toggleEvictDevice = (sessionId: string) => {
    setSelectedEvictIds((prev) =>
      prev.includes(sessionId) ? prev.filter((id) => id !== sessionId) : [...prev, sessionId]
    );
  };

  const executeLogin = async (forceLogin: boolean) => {
    setError("");
    setLoading(true);
    try {
      const res = await login(username, password, {
        forceLogin,
        evictSessionIds: forceLogin ? selectedEvictIds : undefined,
      });
      if (res.success) {
        resetForm();
        closeAuthModal();
        if (onSuccess) onSuccess();
        router.push("/");
      } else if (res.requiresDeviceConfirm && res.deviceWarning) {
        setDeviceWarning(res.deviceWarning);
        const defaultId =
          res.deviceWarning.oldestDevice?.sessionId ||
          res.deviceWarning.activeDevices[res.deviceWarning.activeDevices.length - 1]?.sessionId;
        setSelectedEvictIds(defaultId ? [defaultId] : []);
      } else {
        setDeviceWarning(null);
        setSelectedEvictIds([]);
        setError(res.error || "Tên đăng nhập hoặc mật khẩu không chính xác");
      }
    } catch (err: any) {
      setDeviceWarning(null);
      setSelectedEvictIds([]);
      setError(err.message || "Đã xảy ra lỗi khi kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!username.trim()) {
      setError("Vui lòng nhập tên đăng nhập");
      return;
    }

    if (!password.trim()) {
      setError("Vui lòng nhập mật khẩu");
      return;
    }

    if (mode === "register" && password !== confirmPassword) {
      setError("Mật khẩu xác nhận không khớp");
      return;
    }

    if (mode === "login") {
      await executeLogin(false);
      return;
    }

    setLoading(true);
    try {
      const res = await register(username, password);
      if (res.success) {
        // Auto login after register
        const loginRes = await login(username, password, { forceLogin: true });
        resetForm();
        closeAuthModal();
        if (loginRes.success && onSuccess) onSuccess();
        router.push("/");
      } else {
        setError(res.error || "Đăng ký thất bại. Tên đăng nhập có thể đã tồn tại");
      }
    } catch (err: any) {
      setError(err.message || "Đã xảy ra lỗi khi kết nối máy chủ");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="bg-white rounded-3xl w-full max-w-md p-6 sm:p-8 shadow-2xl border border-gray-100 relative animate-in zoom-in-95 duration-200 max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button */}
        <button
          onClick={closeAuthModal}
          className="absolute top-5 right-5 p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
          title="Đóng"
        >
          ✕
        </button>

        {/* Icon & Title */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-[#FFF1F3] border border-[#FBD5DC] flex items-center justify-center text-lg font-extrabold text-[#C81E45]">
            {deviceWarning ? "⚠️" : mode === "login" ? "DL" : "+"}
          </div>
          <h2 className="text-xl font-bold text-[#111827]">
            {deviceWarning
              ? `Đã đủ ${deviceWarning.maxDevices}/${deviceWarning.maxDevices} thiết bị`
              : mode === "login"
              ? "Đăng Nhập Tài Khoản"
              : "Tạo Tài Khoản Mới"}
          </h2>
          <p className="text-xs text-[#6B7280] mt-1 max-w-xs mx-auto leading-relaxed">
            {deviceWarning
              ? "Chọn ít nhất 1 thiết bị bên dưới để đăng xuất trước khi tiếp tục"
              : reason || "Đăng nhập để lưu từ vựng vào sổ tay, theo dõi tiến độ và học tập không giới hạn!"}
          </p>
        </div>

        {/* Device Limit Warning Confirmation Step */}
        {deviceWarning ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed font-medium">
              {deviceWarning.message}
            </div>

            {deviceWarning.activeDevices.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#6B7280] uppercase tracking-wider">
                  <span>
                    Chọn thiết bị đăng xuất ({deviceWarning.activeCount}/{deviceWarning.maxDevices})
                  </span>
                  <span className="text-[#C81E45] normal-case">
                    Đã chọn: {selectedEvictIds.length}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {deviceWarning.activeDevices.map((dev, idx) => {
                    const isSelected = Boolean(dev.sessionId && selectedEvictIds.includes(dev.sessionId));
                    const isOldest = idx === deviceWarning.activeDevices.length - 1;
                    return (
                      <button
                        key={dev.sessionId || `${dev.deviceName}-${dev.lastActiveAt}-${idx}`}
                        type="button"
                        disabled={loading || !dev.sessionId}
                        onClick={() => dev.sessionId && toggleEvictDevice(dev.sessionId)}
                        className={`w-full text-left px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs transition-all cursor-pointer disabled:opacity-60 ${
                          isSelected
                            ? "bg-rose-50/85 border-[#C81E45] ring-1 ring-[#C81E45]/25"
                            : "bg-[#F8F9FA] border-[#EAECEF] hover:bg-white hover:border-[#FBD5DC]"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-4 h-4 rounded-md border flex items-center justify-center text-[10px] font-black shrink-0 transition-colors ${
                              isSelected
                                ? "bg-[#C81E45] border-[#C81E45] text-white"
                                : "bg-white border-gray-300 text-transparent"
                            }`}
                          >
                            ✓
                          </span>
                          <span className="text-base shrink-0">{getDeviceIcon(dev.deviceType)}</span>
                          <div className="min-w-0">
                            <div className="font-bold text-[#111827] truncate flex items-center gap-1.5">
                              <span className="truncate">{dev.deviceName}</span>
                              {isOldest && (
                                <span className="text-[10px] font-semibold text-[#6B7280] shrink-0">
                                  (Cũ nhất)
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#6B7280] truncate">
                              {dev.browser} · {dev.os}
                              {dev.lastActiveAt ? ` · ${formatDeviceTime(dev.lastActiveAt)}` : ""}
                            </div>
                          </div>
                        </div>
                        {isSelected && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 text-[10px] font-bold shrink-0">
                            Sẽ đăng xuất
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setDeviceWarning(null);
                  setSelectedEvictIds([]);
                }}
                className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={loading || selectedEvictIds.length === 0}
                onClick={() => executeLogin(true)}
                className="flex-1 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                {loading
                  ? "Đang đăng nhập..."
                  : selectedEvictIds.length === 0
                  ? "Hãy chọn 1 thiết bị"
                  : selectedEvictIds.length === 1
                  ? "Đăng xuất thiết bị này & Đăng nhập →"
                  : `Đăng xuất ${selectedEvictIds.length} thiết bị & Đăng nhập →`}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Tabs */}
            <div className="flex bg-[#F3F4F6] p-1 rounded-xl mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError("");
                  setDeviceWarning(null);
                }}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  mode === "login"
                    ? "bg-white text-[#C81E45] shadow-3xs"
                    : "text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                Đăng Nhập
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError("");
                  setDeviceWarning(null);
                }}
                className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  mode === "register"
                    ? "bg-white text-[#C81E45] shadow-3xs"
                    : "text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                Đăng Ký
              </button>
            </div>

            {/* Error Notification */}
            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl font-medium flex items-center gap-2 animate-shake">
                <span>⚠️</span>
                <span>{error}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Tên đăng nhập
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (deviceWarning) setDeviceWarning(null);
                  }}
                  placeholder="Nhập tên đăng nhập..."
                  autoComplete="off"
                  autoFocus
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-4 py-2.5 text-xs text-gray-800 focus:outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#FBD5DC] transition-all font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Mật khẩu
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (deviceWarning) setDeviceWarning(null);
                  }}
                  placeholder="Nhập mật khẩu..."
                  autoComplete="new-password"
                  className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-4 py-2.5 text-xs text-gray-800 focus:outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#FBD5DC] transition-all font-medium"
                />
              </div>

              {mode === "register" && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">
                    Xác nhận mật khẩu
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu..."
                    autoComplete="new-password"
                    className="w-full bg-gray-50 border border-gray-200 rounded-2xl px-4 py-2.5 text-xs text-gray-800 focus:outline-none focus:border-[#C81E45] focus:ring-2 focus:ring-[#FBD5DC] transition-all font-medium"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs tracking-wide transition-all disabled:opacity-50 flex items-center justify-center gap-2 active:scale-98 cursor-pointer"
              >
                {loading ? (
                  <span>Đang xử lý...</span>
                ) : mode === "login" ? (
                  <span>Đăng Nhập Ngay →</span>
                ) : (
                  <span>Tạo Tài Khoản & Bắt Đầu →</span>
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

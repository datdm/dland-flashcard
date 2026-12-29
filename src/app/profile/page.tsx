"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { useStreak } from "@/hooks/useStreak";
import * as syncService from "@/lib/syncService";
import ActiveDevicesPanel from "@/components/ActiveDevicesPanel";
import AuthGuard from "@/components/AuthGuard";
import { FlameIcon } from "@/components/NavIcons";

function resizeImageToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Tệp ảnh không hợp lệ."));
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Trình duyệt không hỗ trợ xử lý ảnh."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        resolve(dataUrl);
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function formatJoinDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function ProfilePageContent() {
  const { user, updateProfile, logout } = useAuth();
  const { activeLanguage } = useLanguageSetting();
  const streak = useStreak();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Profile form state
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string>("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName || "");
    setEmail(user.email || "");
    setBio(user.bio || "");
    setAvatarUrl(user.avatarUrl || "");
  }, [user]);

  if (!user) return null;

  const initialChar = (displayName || user.username || "U").trim().slice(0, 1).toUpperCase();
  const hasProfileChanges =
    displayName.trim() !== (user.displayName || "") ||
    email.trim().toLowerCase() !== (user.email || "").toLowerCase() ||
    bio.trim() !== (user.bio || "") ||
    (avatarUrl || "") !== (user.avatarUrl || "");

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setProfileMessage({ type: "error", text: "Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP...)." });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfileMessage({ type: "error", text: "Ảnh gốc tối đa 5MB." });
      return;
    }

    try {
      const resized = await resizeImageToDataUrl(file, 256);
      setAvatarUrl(resized);
      setProfileMessage(null);
    } catch (err: any) {
      setProfileMessage({ type: "error", text: err?.message || "Không thể xử lý ảnh đại diện." });
    }
  };

  const handleRemoveAvatar = () => {
    setAvatarUrl("");
    setProfileMessage(null);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);

    const trimmedEmail = email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setProfileMessage({ type: "error", text: "Địa chỉ email không đúng định dạng." });
      return;
    }

    setSavingProfile(true);
    try {
      const result = await updateProfile({
        displayName: displayName.trim(),
        email: trimmedEmail,
        bio: bio.trim(),
        avatarUrl: avatarUrl || null,
      });

      if (result.success) {
        setProfileMessage({
          type: "success",
          text: result.message || "Đã lưu thông tin hồ sơ thành công!",
        });
      } else {
        setProfileMessage({
          type: "error",
          text: result.error || "Không thể cập nhật hồ sơ.",
        });
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordMessage({ type: "error", text: "Vui lòng điền đầy đủ các trường mật khẩu." });
      return;
    }
    if (newPassword.length < 6) {
      setPasswordMessage({ type: "error", text: "Mật khẩu mới phải có ít nhất 6 ký tự." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ type: "error", text: "Mật khẩu xác nhận không khớp." });
      return;
    }
    if (currentPassword === newPassword) {
      setPasswordMessage({ type: "error", text: "Mật khẩu mới phải khác mật khẩu hiện tại." });
      return;
    }

    setSavingPassword(true);
    try {
      const result = await syncService.changePassword(currentPassword, newPassword);
      if (result.success) {
        setPasswordMessage({
          type: "success",
          text: "Đổi mật khẩu thành công! Các thiết bị khác đã được đăng xuất để bảo mật.",
        });
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        setPasswordMessage({
          type: "error",
          text: result.error || "Không thể đổi mật khẩu. Vui lòng kiểm tra mật khẩu hiện tại.",
        });
      }
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="w-full px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-[#111827] tracking-tight">
            Hồ sơ cá nhân
          </h1>
          <p className="text-xs sm:text-[13px] text-[#6B7280] mt-0.5">
            Quản lý ảnh đại diện, thông tin cá nhân, email, mật khẩu và các thiết bị đăng nhập.
          </p>
        </div>

        <Link
          href="/settings"
          className="self-start sm:self-auto px-3.5 py-1.5 bg-[#F8F9FA] border border-[#EAECEF] hover:bg-[#F3F4F6] text-[#374151] rounded-full text-xs font-semibold transition-colors shrink-0"
        >
          ← Cài đặt ứng dụng
        </Link>
      </div>

      {/* Hero Summary Card */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#EAECEF] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative shrink-0">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName || user.username}
                className="w-20 h-20 rounded-2xl object-cover border-2 border-[#FBD5DC] shadow-xs bg-[#FFF1F3]"
              />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#FFF1F3] to-[#FFE4E8] border-2 border-[#FBD5DC] text-[#C81E45] font-extrabold text-2xl flex items-center justify-center shadow-xs">
                {initialChar}
              </div>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="absolute -bottom-1.5 -right-1.5 w-8 h-8 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold flex items-center justify-center shadow-md cursor-pointer transition-colors"
              title="Đổi ảnh đại diện"
            >
              📷
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarFileChange}
              className="hidden"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-extrabold text-[#111827] truncate">
                {displayName || user.username}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC]">
                {user.isAdmin ? "Quản trị viên" : "Học viên"}
              </span>
            </div>
            <p className="text-xs text-[#6B7280] truncate">
              @{user.username}
              {email ? ` · ${email}` : ""}
            </p>
            <p className="text-[11px] text-[#9CA3AF]">
              Tham gia ngày {formatJoinDate(user.createdAt)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/history"
            className="h-9 px-3.5 rounded-full bg-[#FEF3C7] hover:bg-[#FDE68A]/80 border border-[#FDE68A] text-[#92400E] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
            title={`Chuỗi ngày học liên tiếp (${activeLanguage.name})`}
          >
            <FlameIcon className="w-3.5 h-3.5 text-[#D97706]" />
            <span>
              {streak.currentStreak} ngày ({activeLanguage.name})
            </span>
          </Link>
          <button
            type="button"
            onClick={logout}
            className="h-9 px-3.5 rounded-full bg-[#FFF1F3] hover:bg-[#FFE4E8] border border-[#FBD5DC] text-[#C81E45] text-xs font-bold transition-colors cursor-pointer"
          >
            Đăng xuất
          </button>
        </div>
      </div>

      {/* Main 2-column grid on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Profile Details Form */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 bg-white rounded-2xl p-5 border border-[#EAECEF] shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-gray-100">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#111827]">
                Thông tin cá nhân & Ảnh đại diện
              </h2>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Cập nhật tên hiển thị, email liên hệ và ảnh đại diện của bạn.
              </p>
            </div>
          </div>

          {/* Avatar controls */}
          <div className="flex flex-wrap items-center gap-2.5 bg-[#F8F9FA] p-3.5 rounded-xl border border-[#F1F3F5]">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3.5 py-1.5 bg-white hover:bg-[#FFF1F3] text-[#111827] hover:text-[#C81E45] border border-[#E5E7EB] hover:border-[#FBD5DC] rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Tải ảnh từ thiết bị
            </button>
            {avatarUrl && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                className="px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Xóa ảnh đại diện
              </button>
            )}
            <span className="text-[11px] text-[#9CA3AF]">
              Hỗ trợ PNG, JPG, WebP (tự động nén gọn 256×256).
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                Tên đăng nhập
              </label>
              <input
                type="text"
                value={user.username}
                disabled
                className="w-full px-3.5 py-2.5 rounded-xl bg-gray-100 border border-gray-200 text-xs sm:text-sm text-gray-500 cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                Tên hiển thị
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={100}
                placeholder="VD: Minh Đạt"
                className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10 text-xs sm:text-sm text-[#111827] outline-none transition-all"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#374151] mb-1.5">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={255}
              placeholder="you@example.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10 text-xs sm:text-sm text-[#111827] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#374151] mb-1.5">
              Giới thiệu ngắn
            </label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Mục tiêu học ngoại ngữ của bạn (VD: Đạt JLPT N2 trong năm nay...)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10 text-xs sm:text-sm text-[#111827] outline-none transition-all resize-none"
            />
            <div className="text-right text-[11px] text-[#9CA3AF] mt-1">
              {bio.length}/500
            </div>
          </div>

          {profileMessage && (
            <div
              className={`px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
                profileMessage.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              {profileMessage.text}
            </div>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingProfile || !hasProfileChanges}
              className="px-5 py-2.5 bg-[#C81E45] hover:bg-[#A61738] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
            >
              {savingProfile ? "Đang lưu..." : "Lưu thay đổi"}
            </button>
          </div>
        </form>

        {/* Right: Password Security Form */}
        <form
          onSubmit={handleChangePassword}
          className="lg:col-span-5 bg-white rounded-2xl p-5 border border-[#EAECEF] shadow-xs space-y-4 h-fit"
        >
          <div className="pb-2.5 border-b border-gray-100">
            <h2 className="text-sm sm:text-base font-bold text-[#111827]">
              Đổi mật khẩu
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Sau khi đổi mật khẩu, các thiết bị đăng nhập khác sẽ tự động đăng xuất.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#374151] mb-1.5">
              Mật khẩu hiện tại
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Nhập mật khẩu hiện tại"
              autoComplete="current-password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10 text-xs sm:text-sm text-[#111827] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#374151] mb-1.5">
              Mật khẩu mới
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              autoComplete="new-password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10 text-xs sm:text-sm text-[#111827] outline-none transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#374151] mb-1.5">
              Xác nhận mật khẩu mới
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Nhập lại mật khẩu mới"
              autoComplete="new-password"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-gray-200 focus:border-[#C81E45] focus:ring-2 focus:ring-[#C81E45]/10 text-xs sm:text-sm text-[#111827] outline-none transition-all"
            />
          </div>

          {passwordMessage && (
            <div
              className={`px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
                passwordMessage.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : "bg-rose-50 border-rose-200 text-rose-700"
              }`}
            >
              {passwordMessage.text}
            </div>
          )}

          <button
            type="submit"
            disabled={savingPassword}
            className="w-full py-2.5 bg-[#111827] hover:bg-[#1F2937] disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
          >
            {savingPassword ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
          </button>
        </form>
      </div>

      {/* Active Devices Section (moved from Settings) */}
      <div className="bg-white rounded-2xl p-5 border border-[#EAECEF] shadow-xs space-y-3">
        <ActiveDevicesPanel />
      </div>

      {/* Admin Shortcut (moved from Settings) */}
      {user.isAdmin && (
        <div className="p-4 rounded-2xl bg-[#FFF6F8] border border-[#FBD5DC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-[#C81E45]">
              Quyền Quản trị viên (Admin)
            </h3>
            <p className="text-[11px] sm:text-xs text-[#6B7280] mt-0.5">
              Truy cập bảng điều khiển quản trị viên để theo dõi hệ thống và cấu hình nội dung.
            </p>
          </div>
          <Link
            href="/admin"
            className="self-start sm:self-auto px-4 py-2 bg-[#C81E45] text-white font-semibold rounded-xl hover:bg-[#A61738] transition-colors text-xs shrink-0"
          >
            Vào Dashboard →
          </Link>
        </div>
      )}
    </div>
  );
}

export default function ProfilePage() {
  return (
    <AuthGuard
      featureName="Hồ sơ cá nhân"
      description="Đăng nhập để quản lý ảnh đại diện, email, mật khẩu và các thiết bị đăng nhập của tài khoản LearnD."
    >
      <ProfilePageContent />
    </AuthGuard>
  );
}

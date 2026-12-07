"use client";

import { useState } from "react";
import { useLanguageSetting, LanguageStatus } from "@/hooks/useLanguageSetting";

export default function LanguageStatusSettingsPanel() {
  const {
    supportedLanguages,
    hasCustomLanguageStatuses,
    setLanguageStatus,
    resetLanguageStatuses,
  } = useLanguageSetting();

  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const activeCount = supportedLanguages.filter((l) => l.status === "active").length;

  const handleChangeStatus = async (code: string, name: string, nextStatus: LanguageStatus) => {
    setFeedback(null);
    setSavingCode(code);
    try {
      await setLanguageStatus(code, nextStatus);
      setFeedback({
        type: "success",
        text: `Đã chuyển ${name} sang trạng thái "${nextStatus === "active" ? "Hoạt động" : "Sắp có"}" trên toàn hệ thống.`,
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Không thể cập nhật trạng thái ngôn ngữ.",
      });
    } finally {
      setSavingCode(null);
    }
  };

  const handleReset = async () => {
    setFeedback(null);
    setIsResetting(true);
    try {
      await resetLanguageStatuses();
      setFeedback({
        type: "success",
        text: "Đã khôi phục trạng thái mặc định cho tất cả ngôn ngữ.",
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Không thể đặt lại trạng thái mặc định.",
      });
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl p-4 sm:p-5 border border-gray-100 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <span>🌐</span> Quản Lý Trạng Thái Ngôn Ngữ (Hoạt động / Sắp có)
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-100 text-purple-700 border border-purple-200">
              🛡️ Dành cho Admin
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Bật hoặc khóa chế độ <strong>&ldquo;Sắp có&rdquo;</strong> cho từng ngôn ngữ trên toàn hệ thống (áp dụng ở trang chủ chọn ngôn ngữ và popup đổi ngôn ngữ).
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-bold">
            Đang mở: {activeCount}/{supportedLanguages.length}
          </span>
          {hasCustomLanguageStatuses && (
            <button
              type="button"
              onClick={handleReset}
              disabled={isResetting || savingCode !== null}
              className="text-xs text-indigo-600 font-bold hover:underline cursor-pointer disabled:opacity-50"
            >
              {isResetting ? "Đang đặt lại..." : "Đặt lại mặc định"}
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 border ${
            feedback.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-700 border-rose-200"
          }`}
        >
          <span>
            {feedback.type === "success" ? "✅ " : "⚠️ "}
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-bold opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* Language Status Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {supportedLanguages.map((lang) => {
          const isActive = lang.status === "active";
          const isBusy = savingCode === lang.code || isResetting;
          const isLastActive = isActive && activeCount <= 1;

          return (
            <div
              key={lang.code}
              className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                isActive
                  ? "bg-white border-gray-200/90 shadow-3xs"
                  : "bg-gray-50/80 border-gray-200/60"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 border ${
                    isActive
                      ? "bg-indigo-50 border-indigo-200/80"
                      : "bg-gray-100 border-gray-200 opacity-70"
                  }`}
                >
                  {lang.flag}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-extrabold text-xs sm:text-sm text-gray-900">
                      {lang.name}
                    </span>
                    <span className="text-[11px] text-gray-400 font-medium">
                      ({lang.nativeName})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                        isActive
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-700 border-amber-200"
                      }`}
                    >
                      {isActive ? "✓ Hoạt động" : "⏳ Sắp có"}
                    </span>
                  </div>
                  <p className="text-[11px] text-gray-500 truncate mt-0.5">
                    {lang.levels[0]} ➔ {lang.levels[lang.levels.length - 1]} • {lang.code.toUpperCase()}
                  </p>
                </div>
              </div>

              {/* Segmented Status Switch */}
              <div className="flex items-center bg-gray-100 p-1 rounded-xl shrink-0 gap-0.5">
                <button
                  type="button"
                  disabled={isBusy || isActive}
                  onClick={() => handleChangeStatus(lang.code, lang.name, "active")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    isActive
                      ? "bg-emerald-600 text-white shadow-3xs cursor-default"
                      : "text-gray-600 hover:text-gray-900 cursor-pointer disabled:opacity-50"
                  }`}
                >
                  Mở
                </button>
                <button
                  type="button"
                  disabled={isBusy || !isActive || isLastActive}
                  title={isLastActive ? "Cần giữ lại ít nhất 1 ngôn ngữ đang hoạt động" : "Đặt ngôn ngữ này thành Sắp có"}
                  onClick={() => handleChangeStatus(lang.code, lang.name, "coming_soon")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    !isActive
                      ? "bg-amber-500 text-white shadow-3xs cursor-default"
                      : isLastActive
                      ? "text-gray-300 cursor-not-allowed"
                      : "text-gray-600 hover:text-gray-900 cursor-pointer disabled:opacity-50"
                  }`}
                >
                  Sắp có
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

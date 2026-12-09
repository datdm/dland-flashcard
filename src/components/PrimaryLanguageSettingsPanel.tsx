"use client";

import { useState } from "react";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";
import { useAuth } from "@/context/AuthContext";

export default function PrimaryLanguageSettingsPanel() {
  const {
    activeLangCode,
    primaryLangCode,
    primaryLanguage,
    supportedLanguages,
    setPrimaryLanguage,
  } = useLanguageSetting();
  const { isAuthenticated } = useAuth();

  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeLanguages = supportedLanguages.filter((l) => l.status === "active");

  const handleSetPrimary = async (code: string, name: string, switchNow = false) => {
    setSavingCode(code);
    setFeedback(null);
    try {
      await setPrimaryLanguage(code, { switchNow });
      if (!switchNow) {
        setFeedback(
          `Đã đặt ${name} làm ngôn ngữ học chính.${
            isAuthenticated ? " Cài đặt đã được đồng bộ lên tài khoản của bạn." : ""
          }`
        );
      }
    } finally {
      setSavingCode(null);
    }
  };

  const handleClearPrimary = async () => {
    setSavingCode("__clear__");
    setFeedback(null);
    try {
      await setPrimaryLanguage(null);
      setFeedback("Đã bỏ chọn ngôn ngữ học chính.");
    } finally {
      setSavingCode(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#EAECEF] space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm sm:text-base font-bold text-[#111827] flex items-center gap-1.5">
              <span>⭐</span> Ngôn ngữ học chính
            </h2>
            {primaryLanguage && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC]">
                {primaryLanguage.flag} {primaryLanguage.name}
              </span>
            )}
          </div>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Chọn ngôn ngữ ưu tiên của bạn. Khi đăng nhập trên bất kỳ thiết bị nào, hệ thống sẽ tự động mở ngôn ngữ này.
          </p>
        </div>

        {primaryLanguage && (
          <button
            type="button"
            onClick={handleClearPrimary}
            disabled={savingCode !== null}
            className="self-start sm:self-auto text-xs font-semibold text-[#6B7280] hover:text-[#C81E45] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            Bỏ đặt chính
          </button>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div className="px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 bg-emerald-50 text-emerald-800 border border-emerald-200">
          <span>✅ {feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-bold opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* Language Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {activeLanguages.map((lang) => {
          const isPrimary = primaryLangCode === lang.code;
          const isActive = activeLangCode === lang.code;
          const isBusy = savingCode === lang.code;

          return (
            <div
              key={lang.code}
              className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-3 ${
                isPrimary
                  ? "bg-[#FFF8F9] border-[#FBD5DC] ring-1 ring-[#C81E45]/15"
                  : "bg-white border-[#EAECEF] hover:border-[#FBD5DC]"
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-extrabold shrink-0 border ${
                    isPrimary
                      ? "bg-[#C81E45] text-white border-[#C81E45]"
                      : "bg-[#F8F9FA] text-[#374151] border-[#EAECEF]"
                  }`}
                >
                  {lang.code === "ja" ? "JP" : lang.code.toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-sm text-[#111827]">{lang.name}</span>
                    <span className="text-[11px] text-[#9CA3AF] font-medium">({lang.nativeName})</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                    {isPrimary && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#C81E45] text-white">
                        ⭐ Ngôn ngữ chính
                      </span>
                    )}
                    {isActive && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Đang học
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
                {isPrimary ? (
                  !isActive ? (
                    <button
                      type="button"
                      disabled={savingCode !== null}
                      onClick={() => handleSetPrimary(lang.code, lang.name, true)}
                      className="w-full py-1.5 px-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Chuyển sang học ngay →
                    </button>
                  ) : (
                    <span className="w-full py-1.5 px-3 rounded-xl bg-[#FFF1F3] text-[#C81E45] text-xs font-bold text-center">
                      ✓ Đang là ngôn ngữ chính
                    </span>
                  )
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={savingCode !== null}
                      onClick={() => handleSetPrimary(lang.code, lang.name, false)}
                      className="flex-1 py-1.5 px-3 rounded-xl bg-[#F3F4F6] hover:bg-[#FFF1F3] hover:text-[#C81E45] text-[#374151] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? "Đang lưu..." : "☆ Đặt làm chính"}
                    </button>
                    {!isActive && (
                      <button
                        type="button"
                        disabled={savingCode !== null}
                        onClick={() => handleSetPrimary(lang.code, lang.name, true)}
                        title="Đặt làm ngôn ngữ chính và chuyển sang học ngay"
                        className="py-1.5 px-2.5 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        Chính & Học
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

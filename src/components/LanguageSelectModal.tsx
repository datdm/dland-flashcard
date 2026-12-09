"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useLanguageSetting, LanguageOption } from "@/hooks/useLanguageSetting";

interface LanguageSelectModalProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export default function LanguageSelectModal({
  isOpen: externalIsOpen,
  onClose: externalOnClose,
}: LanguageSelectModalProps) {
  const router = useRouter();
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const {
    activeLangCode,
    primaryLangCode,
    supportedLanguages,
    saveLanguage,
    setPrimaryLanguage,
    resetLanguage,
  } = useLanguageSetting();

  const isOpen = externalIsOpen !== undefined ? externalIsOpen : internalIsOpen;

  const handleClose = () => {
    if (externalOnClose) {
      externalOnClose();
    }
    setInternalIsOpen(false);
  };

  const handleBackToHome = () => {
    handleClose();
    resetLanguage();
  };

  useEffect(() => {
    const handleOpenModal = () => {
      setInternalIsOpen(true);
    };

    window.addEventListener("open-language-modal", handleOpenModal);
    return () => {
      window.removeEventListener("open-language-modal", handleOpenModal);
    };
  }, []);

  // Lock background body scroll while modal is active
  useEffect(() => {
    if (isOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSelectLanguage = async (lang: LanguageOption) => {
    if (lang.status === "coming_soon") return;
    if (lang.code === activeLangCode) {
      handleClose();
      return;
    }

    setIsSaving(true);
    await saveLanguage(lang.code);
  };

  const handleTogglePrimary = async (e: React.MouseEvent, lang: LanguageOption) => {
    e.stopPropagation();
    if (lang.status === "coming_soon" || isSaving) return;
    const nextCode = primaryLangCode === lang.code ? null : lang.code;
    await setPrimaryLanguage(nextCode);
  };

  return (
    <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl border border-gray-100 space-y-3 sm:space-y-3.5 animate-in zoom-in-95 duration-200 relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Glow Effects */}
        <div className="absolute -top-12 -right-12 w-36 h-36 bg-[#C81E45]/10 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute -bottom-12 -left-12 w-36 h-36 bg-[#C81E45]/10 rounded-full blur-2xl pointer-events-none" />

        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#C81E45] flex items-center justify-center text-white text-sm font-bold shrink-0">
              🌐
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#111827] tracking-tight">Chọn Ngôn Ngữ Học Tập</h2>
              <p className="text-[11px] text-[#6B7280] mt-0.5">Thay đổi ngôn ngữ mục tiêu của bạn</p>
            </div>
          </div>
          <button
            onClick={handleClose}
            disabled={isSaving}
            aria-label="Đóng bảng chọn ngôn ngữ"
            className="w-7 h-7 rounded-full bg-[#F3F4F6] hover:bg-gray-200 text-[#6B7280] flex items-center justify-center font-bold text-xs transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Description Banner */}
        <div className="px-3.5 py-2.5 bg-[#FFF1F3] border border-[#FBD5DC] rounded-xl text-[11px] text-[#9F1239] leading-relaxed font-medium">
          Hệ thống tự động đồng bộ giáo trình, sổ tay, từ vựng và trợ lý AI theo ngôn ngữ bạn chọn.
        </div>

        {/* Language Options Grid - Fits completely on screen without scrolling */}
        <div className="space-y-2 no-scrollbar">
          {supportedLanguages.map((lang) => {
            const isActive = lang.code === activeLangCode;
            const isPrimary = lang.code === primaryLangCode;
            const isComingSoon = lang.status === "coming_soon";

            return (
              <div
                key={lang.code}
                role="button"
                tabIndex={isComingSoon || isSaving ? -1 : 0}
                aria-disabled={isComingSoon || isSaving}
                onClick={() => {
                  if (!isComingSoon && !isSaving) handleSelectLanguage(lang);
                }}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !isComingSoon && !isSaving) {
                    e.preventDefault();
                    handleSelectLanguage(lang);
                  }
                }}
                className={`w-full text-left p-2.5 sm:p-3 rounded-2xl border transition-all flex items-center justify-between gap-2.5 ${
                  isComingSoon
                    ? "bg-gray-50/60 border-[#EAECEF] opacity-60 cursor-not-allowed"
                    : isActive
                    ? "bg-[#FFF1F3] border-[#FBD5DC] ring-1 ring-[#C81E45]/20 cursor-pointer"
                    : "bg-white border-[#EAECEF] hover:border-[#FBD5DC] hover:bg-[#FFF1F3]/40 cursor-pointer"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 text-xs font-extrabold border ${
                    isActive 
                      ? "bg-[#C81E45] text-white border-[#C81E45]" 
                      : isComingSoon
                      ? "bg-gray-100 text-gray-400 border-gray-200"
                      : "bg-[#F8F9FA] text-[#374151] border-[#EAECEF]"
                  }`}>
                    {lang.code === "ja" ? "JP" : lang.code.toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-extrabold text-xs sm:text-sm text-gray-900">{lang.name}</span>
                      <span className="text-[11px] text-gray-400 font-medium">({lang.nativeName})</span>
                      {isPrimary && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                          ⭐ Chính
                        </span>
                      )}
                      {lang.levels.length > 0 && (
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-md bg-gray-100 text-gray-600 border border-gray-200/60 hidden sm:inline-block">
                          {lang.levels[0]} ➔ {lang.levels[lang.levels.length - 1]}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500 truncate mt-0.5 font-medium leading-tight">{lang.description}</p>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-1.5">
                  {!isComingSoon && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={(e) => handleTogglePrimary(e, lang)}
                      title={isPrimary ? "Bỏ đặt làm ngôn ngữ chính" : "Đặt làm ngôn ngữ học chính"}
                      aria-label={isPrimary ? "Bỏ đặt làm ngôn ngữ chính" : "Đặt làm ngôn ngữ học chính"}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-sm transition-all cursor-pointer border ${
                        isPrimary
                          ? "bg-amber-50 border-amber-300 text-amber-500 hover:bg-amber-100"
                          : "bg-white border-[#EAECEF] text-gray-400 hover:text-amber-500 hover:border-amber-200"
                      }`}
                    >
                      {isPrimary ? "★" : "☆"}
                    </button>
                  )}
                  {isComingSoon ? (
                    <span className="px-2.5 py-1 bg-gray-200 text-gray-600 text-[10px] font-bold rounded-lg uppercase">
                      Sắp có
                    </span>
                  ) : isActive ? (
                    <span className="px-3 py-1 bg-[#C81E45] text-white text-xs font-bold rounded-xl flex items-center gap-1">
                      ✓ Đang học
                    </span>
                  ) : (
                    <span className="px-3 py-1 bg-[#F3F4F6] hover:bg-[#C81E45] hover:text-white text-[#374151] text-xs font-bold rounded-xl transition-all">
                      Chọn →
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {isSaving ? (
          <div className="flex items-center justify-center gap-2 text-xs font-bold text-[#C81E45] animate-pulse pt-1">
            <div className="w-4 h-4 border-2 border-[#C81E45] border-t-transparent rounded-full animate-spin" />
            <span>Đang lưu cài đặt ngôn ngữ...</span>
          </div>
        ) : (
          <div className="pt-1.5 border-t border-gray-100">
            <button
              type="button"
              onClick={handleBackToHome}
              className="w-full py-2.5 px-4 bg-gray-100 hover:bg-gray-200 active:scale-98 text-gray-700 font-bold text-xs rounded-2xl transition-all flex items-center justify-center gap-2 cursor-pointer shadow-3xs"
            >
              <span>🏠</span>
              <span>Quay lại trang chủ</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import React from "react";
import { useAuth } from "@/context/AuthContext";

interface AuthGuardProps {
  children: React.ReactNode;
  featureName?: string;
  description?: string;
}

export default function AuthGuard({
  children,
  featureName = "Học tập & Luyện tập",
  description = "Vui lòng đăng nhập để bắt đầu phiên học, theo dõi SRS Flashcard, lưu từ vựng vào sổ tay và đồng bộ tiến độ của bạn."
}: AuthGuardProps) {
  const { isAuthenticated, isLoading, openAuthModal } = useAuth();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-[#C81E45] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-gray-500">Đang kiểm tra tài khoản...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="max-w-xl mx-auto my-12 px-4">
        <div className="bg-white rounded-2xl p-8 border border-[#EAECEF] shadow-xs text-center flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-[#FFF1F3] border border-[#FBD5DC] flex items-center justify-center text-2xl mb-4">
            🔒
          </div>
          
          <span className="px-3.5 py-1 bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] rounded-full text-xs font-bold mb-2">
            Yêu cầu Đăng Nhập
          </span>
          
          <h2 className="text-lg font-extrabold text-[#111827] mb-2">
            Mở Khóa Tính Năng {featureName}
          </h2>
          
          <p className="text-xs text-[#6B7280] max-w-md leading-relaxed mb-6">
            {description}
          </p>

          {/* Key Benefits */}
          <div className="w-full bg-[#F8F9FA] rounded-xl p-4 border border-[#EAECEF] mb-6 text-left space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#374151]">
              <span>✨</span>
              <span>Lưu từ vựng, ngữ pháp không giới hạn vào sổ tay cá nhân</span>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#374151]">
              <span>📈</span>
              <span>Theo dõi thuật toán lặp lại ngắt quãng (SRS Flashcard)</span>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#374151]">
              <span>☁️</span>
              <span>Tự động đồng bộ tiến độ học theo tài khoản trên mọi thiết bị</span>
            </div>
          </div>

          <button
            onClick={() => openAuthModal(`Vui lòng đăng nhập để mở khóa ${featureName}`)}
            className="w-full py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white font-bold text-xs tracking-wide shadow-xs transition-all flex items-center justify-center gap-2"
          >
            <span>Đăng Nhập / Đăng Ký Ngay →</span>
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

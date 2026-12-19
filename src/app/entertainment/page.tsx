"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BATTLE_API_BASE } from "@/lib/battleApi";
import { BattleRoomSummary } from "@/types/battle";
import { SwordsIcon, TargetIcon, LinkChainIcon, ChevronRightIcon } from "@/components/NavIcons";

export default function EntertainmentPage() {
  const [rooms, setRooms] = useState<BattleRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`${BATTLE_API_BASE}/rooms`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setRooms(Array.isArray(data.rooms) ? data.rooms : []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingRooms(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const waitingRoomsCount = rooms.filter((r) => r.status === "waiting").length;
  const playingRoomsCount = rooms.filter((r) => r.status === "playing").length;

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] pb-20">
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Page Header */}
        <header className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#111827]">
            Giải trí
          </h1>
          <p className="text-sm text-[#4B5563] max-w-2xl leading-relaxed">
            Vừa giải trí vừa củng cố phản xạ ngôn ngữ qua các chế độ thi đấu và trò chơi tương tác trực tuyến.
          </p>
        </header>

        {/* Featured Activity: Đấu trường online */}
        <section className="bg-white rounded-2xl border border-[#EAECEF] overflow-hidden">
          <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-medium text-[#6B7280]">
                <span className="font-semibold text-[#C81E45]">Đối kháng 1v1 thời gian thực</span>
                <span aria-hidden="true">·</span>
                <span>JLPT N5–N2</span>
                <span aria-hidden="true">·</span>
                <span>Kanji &amp; Hiragana/Katakana</span>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] flex items-center justify-center shrink-0">
                  <SwordsIcon className="w-5 h-5" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111827]">
                  Đấu trường online
                </h2>
              </div>

              <p className="text-sm text-[#4B5563] leading-relaxed">
                Tạo phòng chọn chủ đề, trình độ JLPT và thanh máu tùy chỉnh để so tài tốc độ gõ từ vựng trực tiếp trên võ đài 3D. Hỗ trợ mời bạn bè qua mã phòng, trò chuyện trực tiếp và chế độ khán giả theo dõi trận đấu.
              </p>

              {/* Live Room Summary Metadata (unboxed tabular figures) */}
              <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B7280] tabular-nums">
                {loadingRooms ? (
                  <span>Đang cập nhật phòng đấu...</span>
                ) : (
                  <>
                    <span>
                      Tổng phòng mở: <strong className="text-[#111827] font-semibold">{rooms.length}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Đang chờ đối thủ: <strong className="text-emerald-700 font-semibold">{waitingRoomsCount}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Đang thi đấu: <strong className="text-[#C81E45] font-semibold">{playingRoomsCount}</strong>
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="shrink-0 flex items-center">
              <Link
                href="/battle"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-bold transition-colors whitespace-nowrap"
              >
                <span>Vào Đấu trường online</span>
                <ChevronRightIcon className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Highlights Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECEF] border-t border-[#EAECEF] bg-[#FAFAFB]">
            <div className="px-6 py-4">
              <div className="text-xs font-bold text-[#111827]">Tùy chỉnh trận đấu</div>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Chọn cấp độ N5–N2, chủ đề giáo trình cụ thể, chế độ chữ viết và thanh máu HP.
              </p>
            </div>
            <div className="px-6 py-4">
              <div className="text-xs font-bold text-[#111827]">Đối kháng trực tiếp 1v1</div>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Gõ chính xác từng ký tự để tung đòn tấn công, tích lũy combo và hạ gục đối thủ.
              </p>
            </div>
            <div className="px-6 py-4">
              <div className="text-xs font-bold text-[#111827]">Phòng riêng &amp; Khán giả</div>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Chia sẻ mã phòng 6 ký tự cho bạn bè hoặc vào xem trực tiếp các trận đấu đang diễn ra.
              </p>
            </div>
          </div>
        </section>

        {/* Featured Activity 2: Bắn Quái Vật (Solo 10 Stages) */}
        <section className="bg-white rounded-2xl border border-[#EAECEF] overflow-hidden">
          <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-medium text-[#6B7280]">
                <span className="font-semibold text-[#C81E45]">Chơi đơn · 10 màn chiến dịch</span>
                <span aria-hidden="true">·</span>
                <span>Màn 1: 20 từ → Màn 10: 65 từ</span>
                <span aria-hidden="true">·</span>
                <span>Trắc nghiệm &amp; Nhập ô ký tự</span>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] flex items-center justify-center shrink-0">
                  <TargetIcon className="w-5 h-5" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111827]">
                  Bắn Quái Vật
                </h2>
              </div>

              <p className="text-sm text-[#4B5563] leading-relaxed">
                Tự tạo phòng chọn chủ đề từ AI, Giáo trình hoặc Sổ tay cá nhân để chiến đấu 1 mình qua 10 màn quái vật tăng dần độ khó. Trả lời đúng bằng trắc nghiệm hoặc gõ từng ô ký tự để bắn hạ quái trước khi chúng áp sát chiến tuyến!
              </p>
            </div>

            <div className="shrink-0 flex items-center">
              <Link
                href="/monster-shooter"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-bold transition-colors whitespace-nowrap"
              >
                <span>Chơi Bắn Quái Vật</span>
                <ChevronRightIcon className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECEF] border-t border-[#EAECEF] bg-[#FAFAFB]">
            <div className="px-6 py-4">
              <div className="text-xs font-bold text-[#111827]">10 màn tăng dần độ khó</div>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Màn 1 có 20 từ, Màn 2 có 25 từ và tăng +5 từ mỗi màn cho tới Boss cuối Màn 10 (65 từ), quái ra liên tục 3 hàng.
              </p>
            </div>
            <div className="px-6 py-4">
              <div className="text-xs font-bold text-[#111827]">Tạo phòng linh hoạt</div>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Chọn nguồn từ vựng AI ngẫu nhiên, Giáo trình JLPT hoặc Sổ tay cá nhân giống Đấu trường online.
              </p>
            </div>
            <div className="px-6 py-4">
              <div className="text-xs font-bold text-[#111827]">2 chế độ bắn quái</div>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Hỗ trợ chọn nhanh trắc nghiệm 4 đáp án (phím 1–4) hoặc gõ trực tiếp vào từng ô Kanji/Kana.
              </p>
            </div>
          </div>
        </section>

        {/* Featured Activity 3: Nối chữ Shiritori (しりとり) đấu AI */}
        <section className="bg-white rounded-2xl border border-[#EAECEF] overflow-hidden">
          <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-medium text-[#6B7280]">
                <span className="font-semibold text-[#C81E45]">Chơi đơn đấu AI</span>
                <span aria-hidden="true">·</span>
                <span>JLPT N5–N2</span>
                <span aria-hidden="true">·</span>
                <span>Hỗ trợ gõ Romaji, Kana &amp; Kanji</span>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#FFF1F3] border border-[#FBD5DC] text-[#C81E45] flex items-center justify-center shrink-0">
                  <LinkChainIcon className="w-5 h-5" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111827]">
                  Nối chữ Shiritori (しりとり)
                </h2>
              </div>

              <p className="text-sm text-[#4B5563] leading-relaxed">
                Trò chơi nối chữ truyền thống của Nhật Bản cùng đối thủ AI thông minh. Gọi từ mới bắt đầu bằng âm Kana cuối của từ trước, tránh kết thúc bằng 「ん」, nghe phát âm chuẩn và lưu ngay từ mới vào Sổ tay.
              </p>
            </div>

            <div className="shrink-0 flex items-center">
              <Link
                href="/shiritori"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white text-sm font-bold transition-colors whitespace-nowrap"
              >
                <span>Chơi Shiritori đấu AI</span>
                <ChevronRightIcon className="w-4 h-4" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECEF] border-t border-[#EAECEF] bg-[#FAFAFB]">
            <div className="px-6 py-4">
              <div className="text-xs font-bold text-[#111827]">Luật Shiritori chuẩn Nhật</div>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Tự động xử lý âm kéo dài 「ー」, âm nhỏ ゃ/ゅ/ょ, kiểm tra trùng từ và luật cấm kết thúc bằng 「ん」.
              </p>
            </div>
            <div className="px-6 py-4">
              <div className="text-xs font-bold text-[#111827]">Gợi ý theo nghĩa thông minh</div>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Khi bí từ, mở gợi ý theo nghĩa tiếng Việt và số âm tiết để tự nhớ lại trước khi xem đáp án.
              </p>
            </div>
            <div className="px-6 py-4">
              <div className="text-xs font-bold text-[#111827]">Học &amp; lưu từ ngay trong trận</div>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Mỗi lượt nối đều hiển thị Kanji, Hiragana, nghĩa, câu ví dụ, nút phát âm và lưu nhanh vào Sổ tay.
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

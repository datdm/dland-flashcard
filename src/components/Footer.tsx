"use client";

import Link from "next/link";
import { BrandLogoIcon } from "./NavIcons";

export default function Footer() {
  return (
    <footer className="bg-white text-[#6B7280] border-t border-[#EAECEF] pt-10 pb-16 md:pb-10 text-xs leading-relaxed transition-all mt-auto w-full">
      <div className="w-full px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8">
          {/* Column 1: Brand & Bio */}
          <div className="space-y-3 md:col-span-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#C81E45] flex items-center justify-center text-white">
                <BrandLogoIcon className="w-4 h-4" />
              </div>
              <div className="leading-tight">
                <div className="font-extrabold text-sm text-[#111827] tracking-tight">
                  LearnD
                </div>
                <div className="text-[11px] text-[#6B7280] font-medium">
                  Học ngôn ngữ mọi thứ mà bạn biết
                </div>
              </div>
            </div>
            <p className="text-[#6B7280] text-xs leading-relaxed">
              Nền tảng học tập ngoại ngữ đa năng kết hợp thuật toán lặp lại ngắt quãng (SRS Flashcard), kho ngữ pháp, luyện thi JLPT và trợ lý AI thông minh.
            </p>
            <div className="flex items-center gap-2 pt-1 text-[#6B7280] text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span>Hệ thống hoạt động ổn định</span>
            </div>
          </div>

          {/* Column 2: Learning Hub */}
          <div>
            <h3 className="text-[#111827] font-bold text-[11px] uppercase tracking-wider mb-3.5 border-l-2 border-[#C81E45] pl-2.5">
              Học Tập & Luyện Thi
            </h3>
            <ul className="space-y-2 text-[#4B5563]">
              <li>
                <Link href="/curriculum" className="hover:text-[#C81E45] transition-colors">
                  Giáo trình & Bài học
                </Link>
              </li>
              <li>
                <Link href="/flashcard/all" className="hover:text-[#C81E45] transition-colors">
                  Ôn tập Flashcard SRS
                </Link>
              </li>
              <li>
                <Link href="/exam" className="hover:text-[#C81E45] transition-colors">
                  Luyện thi JLPT N5 – N1
                </Link>
              </li>
              <li>
                <Link href="/conjugation" className="hover:text-[#C81E45] transition-colors">
                  Luyện chia 13 thể động từ
                </Link>
              </li>
              <li>
                <Link href="/grammar" className="hover:text-[#C81E45] transition-colors">
                  Kho Ngữ pháp tiếng Nhật
                </Link>
              </li>
              <li>
                <Link href="/search" className="hover:text-[#C81E45] transition-colors">
                  Tra cứu từ điển song ngữ
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 3: Policy & Legal */}
          <div>
            <h3 className="text-[#111827] font-bold text-[11px] uppercase tracking-wider mb-3.5 border-l-2 border-[#C81E45] pl-2.5">
              Chính Sách & Pháp Lý
            </h3>
            <ul className="space-y-2 text-[#4B5563]">
              <li>
                <Link href="/privacy" className="hover:text-[#C81E45] transition-colors font-medium">
                  Chính sách Quyền riêng tư
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-[#C81E45] transition-colors">
                  Điều khoản sử dụng
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-[#C81E45] transition-colors">
                  Giới thiệu dự án LearnD
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-[#C81E45] transition-colors">
                  Liên hệ & Hỗ trợ kỹ thuật
                </Link>
              </li>
            </ul>
          </div>

          {/* Column 4: Knowledge Hub & Community */}
          <div>
            <h3 className="text-[#111827] font-bold text-[11px] uppercase tracking-wider mb-3.5 border-l-2 border-[#C81E45] pl-2.5">
              Cẩm Nang & Cộng Đồng
            </h3>
            <ul className="space-y-2 text-[#4B5563] mb-3.5">
              <li>
                <Link href="/blog" className="hover:text-[#C81E45] transition-colors font-medium">
                  Blog Cẩm nang học ngoại ngữ
                </Link>
              </li>
              <li>
                <Link href="/chat" target="_blank" rel="noopener noreferrer" className="hover:text-[#C81E45] transition-colors">
                  Trợ lý AI Chat thông minh
                </Link>
              </li>
              <li>
                <Link href="/notebooks" className="hover:text-[#C81E45] transition-colors">
                  Quản lý Sổ tay cá nhân
                </Link>
              </li>
            </ul>
            <div className="pt-2.5 border-t border-[#EAECEF] text-[11px] text-[#6B7280] space-y-1">
              <p>
                Email:{" "}
                <a href="mailto:dangminhdat.qnam@gmail.com" className="text-[#C81E45] font-semibold hover:underline">
                  dangminhdat.qnam@gmail.com
                </a>
              </p>
              <p>Hỗ trợ 24/7 trực tuyến</p>
            </div>
          </div>
        </div>

        {/* Divider & Copyright */}
        <div className="pt-6 border-t border-[#EAECEF] flex flex-col md:flex-row items-center justify-between gap-4 text-[#9CA3AF] text-[11px]">
          <div>
            © {new Date().getFullYear()} <strong className="text-[#111827] font-semibold">LearnD - Học ngôn ngữ mọi thứ mà bạn biết</strong>. Tất cả các quyền được bảo lưu.
          </div>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-[#C81E45] transition-colors">Chính sách bảo mật</Link>
            <span>•</span>
            <Link href="/terms" className="hover:text-[#C81E45] transition-colors">Điều khoản dịch vụ</Link>
            <span>•</span>
            <Link href="/contact" className="hover:text-[#C81E45] transition-colors">Liên hệ</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

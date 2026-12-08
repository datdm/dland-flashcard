"use client";

import React from "react";
import Link from "next/link";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";

export interface BreadcrumbItem {
  label: string;
  href?: string;
  icon?: string;
}

interface BreadcrumbNavProps {
  items: BreadcrumbItem[];
  extraQuickLinks?: { label: string; href: string; icon: string }[];
}

export default function BreadcrumbNav({ items, extraQuickLinks }: BreadcrumbNavProps) {
  const { activeLanguage } = useLanguageSetting();
  const langCode = activeLanguage.code;

  return (
    <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
      {/* Breadcrumb Path */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs font-medium text-[#6B7280] flex-wrap">
        <Link
          href="/"
          className="hover:text-[#C81E45] transition-colors font-semibold text-[#4B5563]"
        >
          Trang chủ
        </Link>

        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <React.Fragment key={idx}>
              <span className="text-[#D1D5DB]">/</span>
              {item.href && !isLast ? (
                <Link
                  href={item.href}
                  className="hover:text-[#C81E45] transition-colors font-semibold text-[#4B5563]"
                >
                  {item.label}
                </Link>
              ) : (
                <span className="text-[#C81E45] font-semibold">{item.label}</span>
              )}
            </React.Fragment>
          );
        })}
      </nav>

      {/* Quick Jump Links Bar */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <Link
          href="/flashcard/all"
          className="px-2.5 py-1 bg-white border border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45] text-[#4B5563] rounded-lg text-[11px] font-semibold transition-colors"
        >
          Flashcard
        </Link>
        <Link
          href="/curriculum"
          className="px-2.5 py-1 bg-white border border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45] text-[#4B5563] rounded-lg text-[11px] font-semibold transition-colors"
        >
          Giáo trình
        </Link>
        {langCode === "ja" && (
          <>
            <Link
              href="/exam"
              className="px-2.5 py-1 bg-white border border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45] text-[#4B5563] rounded-lg text-[11px] font-semibold transition-colors"
            >
              Luyện thi JLPT
            </Link>
            <Link
              href="/conjugation"
              className="px-2.5 py-1 bg-white border border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45] text-[#4B5563] rounded-lg text-[11px] font-semibold transition-colors"
            >
              Chia 13 thể
            </Link>
          </>
        )}
        <Link
          href="/notebooks"
          className="px-2.5 py-1 bg-white border border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45] text-[#4B5563] rounded-lg text-[11px] font-semibold transition-colors"
        >
          Sổ tay
        </Link>
        {extraQuickLinks &&
          extraQuickLinks.map((link, idx) => (
            <Link
              key={idx}
              href={link.href}
              className="px-2.5 py-1 bg-white border border-[#EAECEF] hover:border-[#FBD5DC] hover:text-[#C81E45] text-[#4B5563] rounded-lg text-[11px] font-semibold transition-colors"
            >
              {link.label}
            </Link>
          ))}
      </div>
    </div>
  );
}

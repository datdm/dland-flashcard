"use client";

import React from "react";

interface IconProps {
  className?: string;
}

const baseProps = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function BrandLogoIcon({ className = "w-5 h-5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v18H7.5A2.5 2.5 0 0 0 5 22V4.5Z" />
      <path d="M5 19.5A2.5 2.5 0 0 1 7.5 17H19" />
      <path d="M9 7h6" />
      <path d="M9 11h4" />
    </svg>
  );
}

export function HomeIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
      <path d="M9.5 21v-6.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V21" />
    </svg>
  );
}

export function SearchIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function BookOpenIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21V5.5Z" />
      <path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20" />
    </svg>
  );
}

export function FileTextIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v5h5" />
      <path d="M9 13h6" />
      <path d="M9 17h4" />
    </svg>
  );
}

export function StarIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.2 1 5.9L12 17l-5.2 2.8 1-5.9-4.3-4.2 5.9-.9Z" />
    </svg>
  );
}

export function ShuffleIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M16 3h5v5" />
      <path d="M4 20 21 3" />
      <path d="M21 16v5h-5" />
      <path d="m15 15 6 6" />
      <path d="m4 4 5 5" />
    </svg>
  );
}

export function GlobeIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8" />
      <path d="M3.6 15h16.8" />
      <path d="M12 3a13 13 0 0 1 0 18" />
      <path d="M12 3a13 13 0 0 0 0 18" />
    </svg>
  );
}

export function LayersIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="M3 10h18" />
    </svg>
  );
}

export function BookmarkIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18l-6-4-6 4V4Z" />
    </svg>
  );
}

export function BarChartIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M6 20V14" />
      <path d="M12 20V6" />
      <path d="M18 20v-9" />
    </svg>
  );
}

export function SettingsIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

export function UserIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <circle cx="12" cy="8" r="4" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </svg>
  );
}

export function VolumeIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M11 5 6 9H3v6h3l5 4V5Z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.5 5.5a9 9 0 0 1 0 13" />
    </svg>
  );
}

export function FlameIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M12 2c.5 3.5-2.5 5.5-2.5 8.5a2.5 2.5 0 0 0 5 0c0-1.5-.8-2.8-1-3.5 2.8 1.5 5 4.3 5 7.5a6.5 6.5 0 1 1-13 0c0-4.2 3.2-7.5 6.5-12.5Z" />
    </svg>
  );
}

export function ChevronsUpDownIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="m7 15 5 5 5-5" />
      <path d="m7 9 5-5 5 5" />
    </svg>
  );
}

export function ChevronLeftIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

export function ChevronRightIcon({ className = "w-3.5 h-3.5" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

export function RefreshIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

export function ShieldIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M12 3 4 6.5v5.5c0 5 3.4 8.7 8 10 4.6-1.3 8-5 8-10V6.5L12 3Z" />
    </svg>
  );
}

export function FilmIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 4v16" />
      <path d="M17 4v16" />
      <path d="M3 12h18" />
    </svg>
  );
}

export function MicIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 10v2a7 7 0 0 0 14 0v-2" />
      <path d="M12 19v3" />
    </svg>
  );
}

export function MessageIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M21 12a8.5 8.5 0 0 1-12.4 7.5L3 21l1.5-5.6A8.5 8.5 0 1 1 21 12Z" />
    </svg>
  );
}

export function PenIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

export function SparklesIcon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6Z" />
      <path d="m19 14 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8Z" />
    </svg>
  );
}

export function SwordsIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M14.5 17.5 3 6V3h3l11.5 11.5" />
      <path d="m13 19 6-6" />
      <path d="m16 16 4 4" />
      <path d="m19 21 2-2" />
      <path d="M14.5 6.5 18 3h3v3l-3.5 3.5" />
      <path d="M5 14 9 18" />
      <path d="M7 17 4 20" />
      <path d="m3 19 2 2" />
    </svg>
  );
}

export function GamepadIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <rect x="2" y="6" width="20" height="12" rx="5" />
      <path d="M6 12h4" />
      <path d="M8 10v4" />
      <circle cx="15.5" cy="11" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="17.5" cy="13" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TargetIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <path d="M12 2v3" />
      <path d="M12 19v3" />
      <path d="M2 12h3" />
      <path d="M19 12h3" />
    </svg>
  );
}

export function LinkChainIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

export function NewspaperIcon({ className = "w-[17px] h-[17px]" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} {...baseProps}>
      <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
      <path d="M18 14h-8" />
      <path d="M15 18h-5" />
      <path d="M10 6h8v4h-8V6Z" />
    </svg>
  );
}

export function NavHrefIcon({ href, className = "w-[17px] h-[17px]" }: { href: string; className?: string }) {
  if (href === "/") return <HomeIcon className={className} />;
  if (href === "/search") return <SearchIcon className={className} />;
  if (href.startsWith("/curriculum") || href === "/grammar" || href === "/vocabulary") return <BookOpenIcon className={className} />;
  if (href.startsWith("/exam")) return <FileTextIcon className={className} />;
  if (href.startsWith("/news")) return <NewspaperIcon className={className} />;
  if (href.startsWith("/entertainment")) return <GamepadIcon className={className} />;
  if (href.startsWith("/battle")) return <SwordsIcon className={className} />;
  if (href.startsWith("/monster-shooter")) return <TargetIcon className={className} />;
  if (href.startsWith("/shiritori")) return <LinkChainIcon className={className} />;
  if (href.startsWith("/temple-run")) return <FlameIcon className={className} />;
  if (href === "/practice") return <StarIcon className={className} />;
  if (href === "/conjugation") return <ShuffleIcon className={className} />;
  if (href === "/translate") return <GlobeIcon className={className} />;
  if (href.startsWith("/flashcard")) return <LayersIcon className={className} />;
  if (href.startsWith("/notebooks")) return <BookmarkIcon className={className} />;
  if (href === "/history") return <BarChartIcon className={className} />;
  if (href === "/profile") return <UserIcon className={className} />;
  if (href === "/settings") return <SettingsIcon className={className} />;
  if (href === "/admin") return <ShieldIcon className={className} />;
  if (href === "/shadowing") return <FilmIcon className={className} />;
  if (href === "/ipa" || href.includes("voice")) return <MicIcon className={className} />;
  if (href === "/kaiwa" || href.includes("interview") || href.startsWith("/chat")) return <MessageIcon className={className} />;
  if (href === "/kanji") return <PenIcon className={className} />;
  return <BookOpenIcon className={className} />;
}

"use client";

import { useEffect, useRef, useState } from "react";

interface FullScreenLoadingProps {
  show: boolean;
  delayMs?: number;
  reloadAfterMs?: number;
  title?: string;
  subtitle?: string;
  onRetry?: () => void;
}

export default function FullScreenLoading({
  show,
  delayMs = 5000,
  reloadAfterMs = 5000,
  title = "Đang kết nối & tải dữ liệu...",
  subtitle = "Hệ thống đang chờ phản hồi từ máy chủ.",
  onRetry,
}: FullScreenLoadingProps) {
  const [visible, setVisible] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [progress, setProgress] = useState<number>(0);
  const visibleRef = useRef(false);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    if (!show) {
      if (visibleRef.current) {
        setProgress(100);
        setFinishing(true);
        const fadeTimer = setTimeout(() => {
          setVisible(false);
          setFinishing(false);
          setElapsedSeconds(0);
          setProgress(0);
        }, 320);
        return () => clearTimeout(fadeTimer);
      }

      setVisible(false);
      setFinishing(false);
      setElapsedSeconds(0);
      setProgress(0);
      return;
    }

    setFinishing(false);
    const startTime = Date.now();
    const delaySec = delayMs / 1000;
    const initialProgress = delayMs >= 3000 ? 35 : 18;

    const delayTimer = setTimeout(() => {
      setVisible(true);
      setProgress(initialProgress);
    }, delayMs);

    const interval = setInterval(() => {
      const elapsed = (Date.now() - startTime) / 1000;
      setElapsedSeconds(Math.round(elapsed * 10) / 10);

      if (elapsed >= delaySec) {
        const extraSeconds = Math.max(0, elapsed - delaySec);
        // Smoothly ease from initialProgress toward 94% while waiting
        const nextProgress =
          initialProgress + (94 - initialProgress) * (1 - Math.exp(-extraSeconds / 8));
        setProgress(Math.min(94, nextProgress));
      }
    }, 150);

    return () => {
      clearTimeout(delayTimer);
      clearInterval(interval);
    };
  }, [show, delayMs]);

  if (!visible) return null;

  const showReloadIcon = elapsedSeconds >= reloadAfterMs / 1000;

  return (
    <div
      role="progressbar"
      aria-label={title}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress)}
      className={`fixed top-0 left-0 right-0 z-[100000] pointer-events-none transition-opacity duration-300 ${
        finishing ? "opacity-0" : "opacity-100"
      }`}
    >
      {/* Slim Header Progress Bar */}
      <div className="h-[3.5px] w-full bg-[#FBD5DC]/60 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#C81E45] via-[#E11D48] to-[#F59E0B] transition-[width] duration-300 ease-out relative shadow-[0_0_8px_rgba(200,30,69,0.55)]"
          style={{ width: `${progress}%` }}
        >
          <div className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/60 to-transparent animate-header-progress-shimmer" />
        </div>
      </div>

      {/* Compact Non-Blocking Status Pill on Header */}
      <div className="flex justify-center px-3 pt-2">
        <div
          title={subtitle}
          className="pointer-events-auto inline-flex items-center gap-2 max-w-[92vw] sm:max-w-lg px-3 py-1.5 rounded-full bg-white/95 backdrop-blur-md border border-[#FBD5DC] shadow-md text-[11px] font-semibold text-[#111827]"
        >
          <span className="w-3 h-3 rounded-full border-2 border-[#FBD5DC] border-t-[#C81E45] animate-spin shrink-0" />
          <span className="truncate">{title}</span>
          <span className="shrink-0 font-mono text-[10px] font-bold text-[#C81E45] bg-[#FFF1F3] border border-[#FBD5DC] px-1.5 py-0.5 rounded-full tabular-nums">
            {elapsedSeconds.toFixed(1)}s
          </span>
          {showReloadIcon && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              title="Tải lại trang"
              aria-label="Tải lại trang"
              className="shrink-0 w-5 h-5 rounded-full bg-[#FFF1F3] hover:bg-[#C81E45] text-[#C81E45] hover:text-white border border-[#FBD5DC] hover:border-[#C81E45] flex items-center justify-center transition-colors cursor-pointer"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3 h-3"
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            </button>
          )}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="shrink-0 ml-0.5 px-2 py-0.5 rounded-full bg-[#C81E45] hover:bg-[#A61738] text-white text-[10px] font-bold transition-colors cursor-pointer"
            >
              Thử lại
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

interface FullScreenLoadingProps {
  show: boolean;
  delayMs?: number;
  title?: string;
  subtitle?: string;
  onRetry?: () => void;
}

export default function FullScreenLoading({
  show,
  delayMs = 5000,
  title = "Đang kết nối Server & tải dữ liệu...",
  subtitle = "Hệ thống đang chờ phản hồi từ API Server, quá trình này lâu hơn bình thường.",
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

    // Only show header progress bar if API takes longer than delayMs (default 5s)
    const delayTimer = setTimeout(() => {
      setVisible(true);
      setProgress(35);
    }, delayMs);

    const interval = setInterval(() => {
      const elapsed = (Date.now() - startTime) / 1000;
      setElapsedSeconds(Math.round(elapsed * 10) / 10);

      if (elapsed >= delaySec) {
        const extraSeconds = Math.max(0, elapsed - delaySec);
        // Smoothly ease from 35% toward 94% while waiting
        const nextProgress = 35 + 59 * (1 - Math.exp(-extraSeconds / 12));
        setProgress(Math.min(94, nextProgress));
      }
    }, 150);

    return () => {
      clearTimeout(delayTimer);
      clearInterval(interval);
    };
  }, [show, delayMs]);

  if (!visible) return null;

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
          <span className="shrink-0 font-mono text-[10px] font-bold text-[#C81E45] bg-[#FFF1F3] border border-[#FBD5DC] px-1.5 py-0.5 rounded-full">
            {elapsedSeconds.toFixed(1)}s
          </span>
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

"use client";

import React, { useEffect, useState, useRef } from "react";

interface Props {
  initialSeconds: number;
  onTimeUp: () => void;
  onTick?: (remainingSeconds: number) => void;
}

export default function ExamTimer({ initialSeconds, onTimeUp, onTick }: Props) {
  const [seconds, setSeconds] = useState(initialSeconds);
  const onTimeUpRef = useRef(onTimeUp);
  onTimeUpRef.current = onTimeUp;
  const onTickRef = useRef(onTick);
  onTickRef.current = onTick;

  useEffect(() => {
    setSeconds(initialSeconds);
  }, [initialSeconds]);

  useEffect(() => {
    if (seconds <= 0) {
      onTimeUpRef.current();
      return;
    }

    const timer = setInterval(() => {
      setSeconds((prev) => {
        const next = prev - 1;
        if (onTickRef.current) onTickRef.current(next);
        if (next <= 0) {
          clearInterval(timer);
          onTimeUpRef.current();
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const formatTime = (totalSeconds: number) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, "0")}:${mins
        .toString()
        .padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
    return `${mins.toString().padStart(2, "0")}:${secs
      .toString()
      .padStart(2, "0")}`;
  };

  const isLowTime = seconds <= 180; // 3 mins
  const isWarningTime = seconds <= 600 && seconds > 180; // 10 mins

  let badgeStyle = "bg-[#FFF1F3] border-[#FBD5DC] text-[#C81E45]";
  if (isLowTime) {
    badgeStyle = "bg-rose-600 border-rose-600 text-white animate-pulse";
  } else if (isWarningTime) {
    badgeStyle = "bg-amber-50 border-amber-300 text-amber-800";
  }

  return (
    <div
      className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 tracking-wider font-mono tabular-nums ${badgeStyle}`}
      title="Thời gian còn lại"
    >
      <svg
        className="w-3.5 h-3.5 shrink-0"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2.2}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z"
        />
      </svg>
      <span>{formatTime(seconds)}</span>
    </div>
  );
}

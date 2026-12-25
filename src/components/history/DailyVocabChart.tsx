"use client";

import { useMemo, useState } from "react";

export interface DailyVocabChartItem {
  learnedAt: string;
  sourceType?: "curriculum" | "notebook" | "grammar" | "other";
}

interface DailyVocabChartProps {
  items: DailyVocabChartItem[];
  selectedDate: string; // YYYY-MM-DD or ""
  onSelectDate: (dateKey: string) => void;
  languageName?: string;
}

type ChartRange = 7 | 14 | 30;

interface DayBucket {
  dateKey: string; // YYYY-MM-DD (local)
  shortLabel: string; // DD/MM
  weekdayLabel: string; // T2..CN
  fullLabel: string; // Th 4, 24/12/2026
  isToday: boolean;
  curriculum: number;
  notebook: number;
  total: number;
}

const WEEKDAY_SHORT = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

function toLocalDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getNiceMax(rawMax: number): number {
  if (rawMax <= 4) return 4;
  if (rawMax <= 10) return Math.ceil(rawMax / 2) * 2;
  if (rawMax <= 20) return Math.ceil(rawMax / 4) * 4;
  if (rawMax <= 50) return Math.ceil(rawMax / 10) * 10;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const step = magnitude / 2;
  return Math.ceil(rawMax / step) * step;
}

export default function DailyVocabChart({
  items,
  selectedDate,
  onSelectDate,
  languageName,
}: DailyVocabChartProps) {
  const [rangeDays, setRangeDays] = useState<ChartRange>(14);
  const [windowOffset, setWindowOffset] = useState<number>(0); // 0 = ending today, 1 = previous window, etc.
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);

  // Pre-aggregate items by local YYYY-MM-DD
  const countsByDate = useMemo(() => {
    const map = new Map<string, { curriculum: number; notebook: number; total: number }>();
    for (const item of items) {
      const d = new Date(item.learnedAt);
      if (isNaN(d.getTime()) || d.getFullYear() < 2000) continue;
      const key = toLocalDateKey(d);
      const current = map.get(key) || { curriculum: 0, notebook: 0, total: 0 };
      if (item.sourceType === "notebook") {
        current.notebook += 1;
      } else {
        current.curriculum += 1;
      }
      current.total += 1;
      map.set(key, current);
    }
    return map;
  }, [items]);

  // Build ordered buckets for the active window
  const buckets = useMemo<DayBucket[]>(() => {
    const now = new Date();
    const endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    endDate.setDate(endDate.getDate() - windowOffset * rangeDays);

    const list: DayBucket[] = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(endDate);
      d.setDate(endDate.getDate() - i);
      const key = toLocalDateKey(d);
      const counts = countsByDate.get(key) || { curriculum: 0, notebook: 0, total: 0 };
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const wd = WEEKDAY_SHORT[d.getDay()];

      list.push({
        dateKey: key,
        shortLabel: `${dd}/${mm}`,
        weekdayLabel: wd,
        fullLabel: `${wd}, ${dd}/${mm}/${d.getFullYear()}`,
        isToday: key === todayKey,
        curriculum: counts.curriculum,
        notebook: counts.notebook,
        total: counts.total,
      });
    }
    return list;
  }, [countsByDate, rangeDays, windowOffset, todayKey]);

  const summary = useMemo(() => {
    let totalInRange = 0;
    let activeDays = 0;
    let peakDay: DayBucket | null = null;
    let hasNotebook = false;
    let hasCurriculum = false;

    for (const b of buckets) {
      totalInRange += b.total;
      if (b.total > 0) activeDays++;
      if (b.notebook > 0) hasNotebook = true;
      if (b.curriculum > 0) hasCurriculum = true;
      if (!peakDay || b.total > peakDay.total) {
        peakDay = b;
      }
    }

    const avgPerDay = rangeDays > 0 ? totalInRange / rangeDays : 0;
    return {
      totalInRange,
      activeDays,
      avgPerDay,
      peakDay: peakDay && peakDay.total > 0 ? peakDay : null,
      hasNotebook,
      hasCurriculum,
    };
  }, [buckets, rangeDays]);

  const activeBucket = useMemo(() => {
    if (hoveredKey) {
      const found = buckets.find((b) => b.dateKey === hoveredKey);
      if (found) return found;
    }
    if (selectedDate) {
      const found = buckets.find((b) => b.dateKey === selectedDate);
      if (found) return found;
    }
    return null;
  }, [buckets, hoveredKey, selectedDate]);

  // SVG coordinate system
  const SVG_WIDTH = 760;
  const SVG_HEIGHT = 200;
  const PAD_LEFT = 34;
  const PAD_RIGHT = 14;
  const PAD_TOP = 20;
  const PAD_BOTTOM = 30;
  const plotWidth = SVG_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotHeight = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;

  const rawMax = Math.max(0, ...buckets.map((b) => b.total));
  const yMax = getNiceMax(rawMax);
  const yTicks = [0, Math.round(yMax * 0.5), yMax];

  const slotWidth = plotWidth / buckets.length;
  const barWidth =
    rangeDays === 7
      ? Math.min(34, slotWidth * 0.44)
      : rangeDays === 14
        ? Math.min(24, slotWidth * 0.56)
        : Math.min(14, slotWidth * 0.64);

  const avgY =
    summary.avgPerDay > 0
      ? PAD_TOP + plotHeight - (Math.min(summary.avgPerDay, yMax) / yMax) * plotHeight
      : null;

  const rangeDateCaption =
    buckets.length > 0
      ? `${buckets[0].shortLabel} – ${buckets[buckets.length - 1].shortLabel}`
      : "";

  const handleBarClick = (dateKey: string) => {
    if (selectedDate === dateKey) {
      onSelectDate("");
    } else {
      onSelectDate(dateKey);
    }
  };

  return (
    <div className="bg-[#FAFAFB] rounded-2xl border border-[#EAECEF] p-4 space-y-3">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            <h3 className="text-[13px] font-bold text-[#111827] tracking-tight">
              Biểu đồ học từ vựng theo ngày
            </h3>
            <span className="text-xs text-[#6B7280] tabular-nums">
              {rangeDateCaption}
            </span>
          </div>

          {/* Unboxed Tabular Metrics */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B7280] mt-1 tabular-nums">
            <span>
              Tổng:{" "}
              <strong className="font-bold text-[#111827]">
                {summary.totalInRange} từ
              </strong>
            </span>
            <span aria-hidden="true" className="text-[#D1D5DB]">
              ·
            </span>
            <span>
              TB/ngày:{" "}
              <strong className="font-bold text-[#111827]">
                {summary.avgPerDay >= 10
                  ? Math.round(summary.avgPerDay)
                  : summary.avgPerDay.toFixed(1)}{" "}
                từ
              </strong>
            </span>
            <span aria-hidden="true" className="text-[#D1D5DB]">
              ·
            </span>
            <span>
              Ngày học:{" "}
              <strong className="font-bold text-[#111827]">
                {summary.activeDays}/{rangeDays}
              </strong>
            </span>
            {summary.peakDay && (
              <>
                <span aria-hidden="true" className="text-[#D1D5DB]">
                  ·
                </span>
                <span>
                  Cao nhất:{" "}
                  <strong className="font-bold text-[#C81E45]">
                    {summary.peakDay.total} từ
                  </strong>{" "}
                  ({summary.peakDay.shortLabel})
                </span>
              </>
            )}
          </div>
        </div>

        {/* Interactive Range & Period Controls */}
        <div className="flex items-center gap-1.5 self-start sm:self-auto shrink-0">
          <div className="inline-flex items-center p-0.5 bg-[#ECEEF2] rounded-lg">
            {([7, 14, 30] as ChartRange[]).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => {
                  setRangeDays(days);
                  setWindowOffset(0);
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  rangeDays === days
                    ? "bg-white text-[#111827] shadow-xs"
                    : "text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                {days} ngày
              </button>
            ))}
          </div>

          <div className="inline-flex items-center border border-[#E5E7EB] bg-white rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setWindowOffset((o) => o + 1)}
              className="px-2 py-1 text-xs font-bold text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] transition-colors cursor-pointer"
              title="Kỳ trước"
              aria-label="Xem kỳ trước"
            >
              ‹
            </button>
            <button
              type="button"
              disabled={windowOffset === 0}
              onClick={() => setWindowOffset((o) => Math.max(0, o - 1))}
              className="px-2 py-1 text-xs font-bold text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] disabled:opacity-35 disabled:cursor-not-allowed transition-colors border-l border-[#E5E7EB] cursor-pointer"
              title="Kỳ sau"
              aria-label="Xem kỳ sau"
            >
              ›
            </button>
          </div>

          {windowOffset > 0 && (
            <button
              type="button"
              onClick={() => setWindowOffset(0)}
              className="px-2 py-1 text-xs font-semibold text-[#C81E45] hover:bg-[#FFF1F3] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Hôm nay
            </button>
          )}
        </div>
      </div>

      {/* Active Day Readout + Legend Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] min-h-[20px]">
        <div className="flex items-center gap-3 text-[#4B5563]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-[#C81E45] inline-block" />
            <span>Giáo trình</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-[3px] bg-[#F59E0B] inline-block" />
            <span>Sổ tay</span>
          </span>
          {avgY !== null && (
            <span className="inline-flex items-center gap-1.5 text-[#6B7280]">
              <span className="w-3.5 border-t border-dashed border-[#9CA3AF] inline-block" />
              <span>Trung bình</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[#4B5563] tabular-nums">
          {activeBucket ? (
            <>
              <span className="font-semibold text-[#111827]">
                {activeBucket.isToday ? `Hôm nay (${activeBucket.shortLabel})` : activeBucket.fullLabel}:
              </span>
              <span className="font-bold text-[#C81E45]">{activeBucket.total} từ</span>
              {activeBucket.total > 0 && (
                <span className="text-[#6B7280]">
                  (Giáo trình {activeBucket.curriculum} · Sổ tay {activeBucket.notebook})
                </span>
              )}
            </>
          ) : (
            <span className="text-[#9CA3AF]">
              Nhấn vào cột ngày để lọc danh sách từ vựng bên dưới
            </span>
          )}

          {selectedDate && (
            <button
              type="button"
              onClick={() => onSelectDate("")}
              className="text-[#C81E45] font-semibold hover:underline cursor-pointer ml-1"
            >
              Bỏ lọc ngày
            </button>
          )}
        </div>
      </div>

      {/* SVG Bar Chart */}
      {summary.totalInRange === 0 ? (
        <div className="py-7 px-4 rounded-xl bg-white border border-dashed border-[#E5E7EB] text-center space-y-1.5">
          <p className="text-xs font-semibold text-[#374151]">
            Chưa có từ vựng {languageName ? `${languageName} ` : ""}nào được học trong khoảng {rangeDateCaption}
          </p>
          <p className="text-[11px] text-[#9CA3AF]">
            {windowOffset > 0
              ? "Thử chuyển sang kỳ khác hoặc quay về khoảng thời gian gần nhất."
              : "Mỗi từ vựng bạn đánh dấu đã thuộc trong Giáo trình hoặc Sổ tay sẽ tự động hiển thị tại đây."}
          </p>
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <div className="min-w-[520px] sm:min-w-0">
            <svg
              viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
              className="w-full h-[185px] sm:h-[205px] select-none overflow-visible"
              role="img"
              aria-label={`Biểu đồ lượng từ vựng học theo ngày trong ${rangeDays} ngày`}
              onMouseLeave={() => setHoveredKey(null)}
            >
              {/* Horizontal Grid Lines & Y-Axis Labels */}
              {yTicks.map((tick) => {
                const y = PAD_TOP + plotHeight - (tick / yMax) * plotHeight;
                return (
                  <g key={tick}>
                    <line
                      x1={PAD_LEFT}
                      x2={SVG_WIDTH - PAD_RIGHT}
                      y1={y}
                      y2={y}
                      stroke={tick === 0 ? "#D1D5DB" : "#E5E7EB"}
                      strokeDasharray={tick === 0 ? undefined : "3 3"}
                      strokeWidth={1}
                    />
                    <text
                      x={PAD_LEFT - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="#9CA3AF"
                      fontSize="10"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

              {/* Daily Average Reference Line */}
              {avgY !== null && (
                <g>
                  <line
                    x1={PAD_LEFT}
                    x2={SVG_WIDTH - PAD_RIGHT}
                    y1={avgY}
                    y2={avgY}
                    stroke="#9CA3AF"
                    strokeDasharray="4 4"
                    strokeWidth={1}
                  />
                </g>
              )}

              {/* Bars */}
              {buckets.map((bucket, idx) => {
                const slotX = PAD_LEFT + idx * slotWidth;
                const centerX = slotX + slotWidth / 2;
                const barX = centerX - barWidth / 2;

                const totalH = bucket.total > 0 ? Math.max(4, (bucket.total / yMax) * plotHeight) : 0;
                const currH =
                  bucket.total > 0 ? (bucket.curriculum / bucket.total) * totalH : 0;
                const nbH =
                  bucket.total > 0 ? (bucket.notebook / bucket.total) * totalH : 0;

                const currY = PAD_TOP + plotHeight - currH;
                const nbY = currY - nbH;
                const topY = PAD_TOP + plotHeight - totalH;

                const isSelected = selectedDate === bucket.dateKey;
                const isHovered = hoveredKey === bucket.dateKey;
                const isDimmed = Boolean(selectedDate) && !isSelected && !isHovered;

                // X-axis label thinning for 30-day mode so ticks never collide
                const showXLabel =
                  rangeDays <= 14 ||
                  idx === 0 ||
                  idx === buckets.length - 1 ||
                  idx % 5 === 0 ||
                  isSelected ||
                  bucket.isToday;

                const showCountAbove =
                  bucket.total > 0 &&
                  (rangeDays <= 14 || isHovered || isSelected || summary.peakDay?.dateKey === bucket.dateKey);

                return (
                  <g
                    key={bucket.dateKey}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredKey(bucket.dateKey)}
                    onClick={() => handleBarClick(bucket.dateKey)}
                    role="button"
                    tabIndex={0}
                    aria-label={`${bucket.fullLabel}: ${bucket.total} từ vựng`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleBarClick(bucket.dateKey);
                      }
                    }}
                  >
                    {/* Invisible full-slot hit area + subtle hover/selected column backdrop */}
                    <rect
                      x={slotX + 1}
                      y={PAD_TOP - 4}
                      width={Math.max(4, slotWidth - 2)}
                      height={plotHeight + 6}
                      rx={6}
                      fill={
                        isSelected
                          ? "rgba(200, 30, 69, 0.08)"
                          : isHovered
                            ? "rgba(17, 24, 39, 0.04)"
                            : "transparent"
                      }
                    />

                    {/* Zero-day baseline dot */}
                    {bucket.total === 0 ? (
                      <rect
                        x={barX}
                        y={PAD_TOP + plotHeight - 2}
                        width={barWidth}
                        height={2}
                        rx={1}
                        fill={isSelected ? "#C81E45" : "#E5E7EB"}
                      />
                    ) : (
                      <g opacity={isDimmed ? 0.42 : 1}>
                        {/* Curriculum bar segment (bottom) */}
                        {bucket.curriculum > 0 && (
                          <rect
                            x={barX}
                            y={currY}
                            width={barWidth}
                            height={Math.max(2, currH)}
                            rx={bucket.notebook > 0 ? 1.5 : 4}
                            fill={isSelected || isHovered ? "#A61738" : "#C81E45"}
                          />
                        )}
                        {/* Notebook bar segment (stacked top) */}
                        {bucket.notebook > 0 && (
                          <rect
                            x={barX}
                            y={nbY}
                            width={barWidth}
                            height={Math.max(2, nbH)}
                            rx={4}
                            fill={isSelected || isHovered ? "#D97706" : "#F59E0B"}
                          />
                        )}
                      </g>
                    )}

                    {/* Value count above bar */}
                    {showCountAbove && (
                      <text
                        x={centerX}
                        y={Math.max(11, topY - 5)}
                        textAnchor="middle"
                        fill={isSelected || isHovered ? "#C81E45" : "#374151"}
                        fontSize="10"
                        fontWeight={isSelected || isHovered ? "700" : "600"}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {bucket.total}
                      </text>
                    )}

                    {/* X-Axis date label */}
                    {showXLabel && (
                      <text
                        x={centerX}
                        y={SVG_HEIGHT - 10}
                        textAnchor="middle"
                        fill={
                          isSelected
                            ? "#C81E45"
                            : bucket.isToday
                              ? "#111827"
                              : "#6B7280"
                        }
                        fontSize={rangeDays === 30 ? "9.5" : "10"}
                        fontWeight={isSelected || bucket.isToday ? "700" : "500"}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {bucket.isToday ? "Nay" : bucket.shortLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}

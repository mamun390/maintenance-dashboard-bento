"use client";

import React, { useId } from "react";

interface TrendAreaChartProps {
  title: string;
  unit: string;
  values: number[];
  labels: string[];
  target: number;
  targetLabel: string;
  strokeColor: string;
  yMax?: number;
}

export function TrendAreaChart({
  title,
  unit,
  values,
  labels,
  target,
  targetLabel,
  strokeColor,
  yMax,
}: TrendAreaChartProps) {
  const gradId = useId().replace(/:/g, "");
  const W = 440;
  const H = 200;
  const L = 38;
  const R = 16;
  const T = 22;
  const B = 28;
  const n = values.length;

  const maxVal = Math.max(yMax || 0, ...values, target) * 1.15 || 1;
  const xPos = (i: number) =>
    n < 2 ? L + (W - L - R) / 2 : L + (i * (W - L - R)) / (n - 1);
  const yPos = (v: number) => T + (H - T - B) * (1 - v / maxVal);

  // Build smooth quadratic bezier path
  const points = values.map((v, i) => ({ x: xPos(i), y: yPos(v), v }));
  const linePath = points.reduce((acc, pt, idx) => {
    if (idx === 0) return `M ${pt.x} ${pt.y}`;
    const prev = points[idx - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
  }, "");

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${H - B} L ${points[0].x} ${H - B} Z`
      : "";

  const latest = values.length > 0 ? values[values.length - 1] : 0;

  return (
    <div className="glass-card rounded-bento p-5 transition-transform duration-200 hover:-translate-y-1">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
            {title}
          </h4>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-ink tabular-nums">
              {latest}
            </span>
            <span className="text-xs font-medium text-muted">{unit} (latest)</span>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
          {targetLabel}
        </span>
      </div>

      {n === 0 ? (
        <div className="flex h-[180px] items-center justify-center rounded-xl bg-slate-50/70 text-xs text-muted">
          No monthly data recorded in selected range
        </div>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[185px] w-full overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((g) => {
            const gv = maxVal * g;
            const gy = yPos(gv);
            return (
              <g key={g}>
                <line
                  x1={L}
                  x2={W - R}
                  y1={gy}
                  y2={gy}
                  stroke="#E2E8F0"
                  strokeDasharray={g === 0 ? undefined : "2 4"}
                />
                <text
                  x={L - 8}
                  y={gy + 3}
                  textAnchor="end"
                  className="fill-[#6E7185] text-[10px]"
                >
                  {Math.round(gv)}
                </text>
              </g>
            );
          })}

          {/* Target dashed reference line */}
          <line
            x1={L}
            x2={W - R}
            y1={yPos(target)}
            y2={yPos(target)}
            stroke="#14112E"
            strokeOpacity="0.45"
            strokeWidth="1.25"
            strokeDasharray="5 4"
          />

          {/* Area fill + smooth curve */}
          <path d={areaPath} fill={`url(#${gradId})`} />
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth="2.6"
            strokeLinecap="round"
          />

          {points.map((pt, i) => (
            <g key={`${labels[i]}-${i}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r="4"
                fill="#FFFFFF"
                stroke={strokeColor}
                strokeWidth="2.2"
              />
              <text
                x={pt.x}
                y={pt.y - 9}
                textAnchor="middle"
                className="fill-[#181826] text-[10px] font-semibold tabular-nums"
              >
                {Math.round(pt.v * 10) / 10}
              </text>
              <text
                x={pt.x}
                y={H - 8}
                textAnchor="middle"
                className="fill-[#6E7185] text-[10px] font-medium"
              >
                {labels[i]}
              </text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

export function SegmentedTickBar({
  plannedPct,
  totalTicks = 32,
}: {
  plannedPct: number;
  totalTicks?: number;
}) {
  const clamped = Math.max(0, Math.min(100, plannedPct));
  const filledCount = Math.round((clamped / 100) * totalTicks);

  return (
    <div className="flex items-center gap-[4px] py-2" aria-label={`Planned work ${clamped}%`}>
      {Array.from({ length: totalTicks }).map((_, idx) => {
        const filled = idx < filledCount;
        return (
          <span
            key={idx}
            className="h-7 flex-1 rounded-full transition-colors duration-300"
            style={{
              backgroundColor: filled ? "#14112E" : "#E5E7EB",
              opacity: filled ? 0.92 : 0.75,
            }}
          />
        );
      })}
    </div>
  );
}

export function PlannedWorkDonut({ plannedPct }: { plannedPct: number }) {
  const pw = Math.max(0, Math.min(100, plannedPct));
  const r = 36;
  const c = 2 * Math.PI * r;
  const dash = (pw / 100) * c;

  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg width="96" height="96" viewBox="0 0 96 96" className="-rotate-90">
        <circle
          cx="48"
          cy="48"
          r={r}
          fill="none"
          stroke="#FEE2E2"
          strokeWidth="12"
        />
        <circle
          cx="48"
          cy="48"
          r={r}
          fill="none"
          stroke="#5CB8A6"
          strokeWidth="12"
          strokeDasharray={`${dash} ${c - dash}`}
          strokeLinecap="round"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-lg font-bold text-ink tabular-nums">{pw}%</span>
        <span className="text-[9px] font-semibold uppercase tracking-wider text-muted">
          Planned
        </span>
      </div>
    </div>
  );
}

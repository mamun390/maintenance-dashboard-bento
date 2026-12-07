"use client";

import React from "react";
import {
  buildKeyTakeaways,
  computeCausePareto,
  computeMonthlySeries,
  statusBadge,
} from "@/lib/kpi-engine";
import type { DowntimeCategory, MachineDetail } from "@/lib/types";

const BAR_COLORS = [
  "#c8242b",
  "#d9531e",
  "#ee7d1a",
  "#f0a21c",
  "#e7b416",
  "#3b9be8",
  "#8b5cf6",
  "#64748b",
];

function MiniLineSvg({
  vals,
  labs,
  tgt,
  col,
  ymax,
  lbl,
}: {
  vals: number[];
  labs: string[];
  tgt: number;
  col: string;
  ymax: number;
  lbl: string;
}) {
  const W = 200;
  const H = 150;
  const L = 26;
  const B = 18;
  const T = 12;
  const R = 6;
  const n = vals.length;
  if (!n) return <svg width={W} height={H} />;

  const mx = Math.max(ymax || 0, ...vals, tgt) * 1.12 || 1;
  const X = (i: number) => L + (n < 2 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const Y = (v: number) => T + (H - T - B) * (1 - v / mx);

  return (
    <svg width={W} height={H} style={{ fontFamily: "Arial", fontSize: 8 }}>
      {[0, 1, 2, 3, 4].map((g) => {
        const gv = (mx * g) / 4;
        const gy = Y(gv);
        return (
          <g key={g}>
            <line x1={L} x2={W - R} y1={gy} y2={gy} stroke="#eef2f6" />
            <text x={L - 3} y={gy + 3} textAnchor="end" fill="#64748b">
              {Math.round(gv)}
            </text>
          </g>
        );
      })}
      <line
        x1={L}
        x2={W - R}
        y1={Y(tgt)}
        y2={Y(tgt)}
        stroke="#475569"
        strokeDasharray="4 3"
      />
      <text x={W - R} y={Y(tgt) - 3} textAnchor="end" fill="#475569">
        {lbl}
      </text>
      <polyline
        fill="none"
        stroke={col}
        strokeWidth="2"
        points={vals.map((v, i) => `${X(i)},${Y(v)}`).join(" ")}
      />
      {vals.map((v, i) => (
        <g key={`${labs[i]}-${i}`}>
          <circle cx={X(i)} cy={Y(v)} r="2.5" fill={col} />
          <text x={X(i)} y={Y(v) - 5} textAnchor="middle" fill="#0f172a" fontSize="7">
            {Math.round(v * 10) / 10}
          </text>
          <text x={X(i)} y={H - 5} textAnchor="middle" fill="#64748b">
            {labs[i]}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function ClassicReportCanvas({
  machine,
  categories,
}: {
  machine: MachineDetail;
  categories: DowntimeCategory[];
}) {
  const s = machine.summary;
  const activeSeries = computeMonthlySeries(machine.monthly).filter((r) => r.isActive);
  const labs = activeSeries.map((r) => r.label);
  const rng = labs.length ? `${labs[0]} – ${labs[labs.length - 1]}` : "";

  const { active: activeCauses, totalHours } = computeCausePareto(
    machine.downtimeEvents,
    categories
  );
  const maxCause = activeCauses.length ? activeCauses[0].hours : 1;
  const takeaways = buildKeyTakeaways(machine, s, activeCauses);

  const kpis = [
    ["OEE", s.oeePct, "%", statusBadge(s.oeePct, machine.oeeTarget, true)],
    [`MTBF (${machine.yearLabel} Avg)`, s.mtbfAvg, "hrs", statusBadge(s.mtbfAvg, machine.mtbfTarget, true)],
    [`MTTR (${machine.yearLabel} Avg)`, s.mttrAvg, "hrs", statusBadge(s.mttrAvg, machine.mttrTarget, false)],
    ["Maint. Cost Avg", s.costAvg, "k€", statusBadge(s.costAvg, machine.costTarget, false)],
    [
      "Total Downtime",
      s.totalDowntimeHrs,
      "hrs",
      s.totalDowntimeHrs > 0
        ? { label: "Action", color: "#dc2626" }
        : { label: "On Track", color: "#16a34a" },
    ],
    [
      "Breakdowns",
      s.breakdownsCount,
      "events",
      s.breakdownsCount > Math.max(1, s.activeMonthCount) * 2
        ? { label: "Watch", color: "#d97706" }
        : { label: "On Track", color: "#16a34a" },
    ],
  ] as const;

  const pw = s.plannedWorkPct;
  const ew = s.emergencyWorkPct;
  const ang = (pw / 100) * 360;
  const rad = (a: number) => ((a - 90) * Math.PI) / 180;
  const arc = (a0: number, a1: number, c: string) => {
    const r = 40;
    const x0 = 50 + r * Math.cos(rad(a0));
    const y0 = 50 + r * Math.sin(rad(a0));
    const x1 = 50 + r * Math.cos(rad(a1));
    const y1 = 50 + r * Math.sin(rad(a1));
    return (
      <path
        d={`M${x0} ${y0} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`}
        fill="none"
        stroke={c}
        strokeWidth="16"
      />
    );
  };

  let cum = 0;
  const statusColors: Record<string, string> = {
    Ongoing: "#0369a1",
    Planned: "#c2680a",
    "On Time": "#15803d",
  };

  return (
    <div
      id="classic-report-capture"
      style={{
        width: 900,
        background: "#f1f5f9",
        color: "#0f172a",
        padding: 14,
        fontFamily: "Arial, Helvetica, sans-serif",
      }}
    >
      {/* Header */}
      <div
        style={{
          background: "#fff",
          border: "1px solid #dbe3ec",
          borderRadius: 6,
          padding: 12,
          marginBottom: 12,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div>
          <div style={{ fontSize: 26, fontWeight: 700 }}>{machine.title}</div>
          <div style={{ fontSize: 12, marginTop: 4 }}>{machine.subtitle}</div>
        </div>
        <div
          style={{
            background: "#0369a1",
            color: "#fff",
            borderRadius: 16,
            padding: "10px 22px",
            fontWeight: 700,
            fontSize: 12,
            textAlign: "center",
            maxWidth: 190,
          }}
        >
          {machine.badge}
        </div>
      </div>

      {/* Machine Overview + Asset Info */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.3fr 1fr",
          gap: 12,
          marginBottom: 12,
        }}
      >
        <div
          style={{
            background: "#fff",
            border: "1px solid #dbe3ec",
            borderRadius: 6,
            padding: 12,
          }}
        >
          <h4
            style={{
              margin: "0 0 8px",
              fontSize: 11,
              textTransform: "uppercase",
              color: "#334155",
              textAlign: "center",
            }}
          >
            Equipment Overview — {machine.equipmentName}
          </h4>
          <div
            style={{
              height: 170,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {machine.photoUrl ? (
              <img
                src={machine.photoUrl}
                alt={machine.equipmentName}
                style={{ maxWidth: "100%", maxHeight: 170 }}
              />
            ) : (
              <svg width="260" height="130" viewBox="0 0 300 150">
                <rect
                  x="20"
                  y="30"
                  width="260"
                  height="90"
                  rx="6"
                  fill="#e2e8f0"
                  stroke="#cbd5e1"
                  strokeWidth="2"
                />
                <rect x="80" y="45" width="40" height="60" fill="#0284c7" opacity=".8" />
                <circle cx="150" cy="75" r="20" fill="#64748b" />
                <rect x="190" y="50" width="70" height="50" fill="#94a3b8" />
              </svg>
            )}
          </div>
        </div>

        <div
          style={{
            background: "#fff",
            border: "1px solid #dbe3ec",
            borderRadius: 6,
            padding: 12,
          }}
        >
          <h4
            style={{
              margin: "0 0 8px",
              fontSize: 11,
              textTransform: "uppercase",
              color: "#334155",
            }}
          >
            Asset Information
          </h4>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <tbody>
              {[
                ["Asset ID", machine.assetId, false],
                ["Equipment Type", machine.equipmentType, false],
                ["Area / Line", machine.areaLine, false],
                ["Criticality", machine.criticality, true],
                ["Owner", machine.owner, false],
              ].map(([k, v, red]) => (
                <tr key={String(k)}>
                  <td style={{ padding: "5px 4px", borderTop: "1px solid #eef2f6" }}>
                    {k}
                  </td>
                  <td
                    style={{
                      padding: "5px 4px",
                      borderTop: "1px solid #eef2f6",
                      fontWeight: 700,
                      color: red ? "#b91c1c" : "#0f172a",
                    }}
                  >
                    {v}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* KPI Summary */}
      <div
        style={{
          background: "#fff",
          border: "1px solid #dbe3ec",
          borderRadius: 6,
          padding: 12,
          marginBottom: 12,
        }}
      >
        <h4
          style={{
            margin: "0 0 8px",
            fontSize: 11,
            textTransform: "uppercase",
            color: "#334155",
          }}
        >
          KPI Summary
        </h4>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 8 }}>
          {kpis.map(([label, val, unit, st]) => (
            <div
              key={label}
              style={{
                background: "#f8fafc",
                border: "1px solid #dbe3ec",
                borderRadius: 8,
                padding: 10,
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: 10, color: "#475569" }}>{label}</div>
              <div style={{ fontSize: 22, fontWeight: 700, margin: "6px 0" }}>
                {val} <small style={{ fontSize: 10, fontWeight: 400, color: "#64748b" }}>{unit}</small>
              </div>
              <div style={{ fontSize: 10 }}>
                <span
                  style={{
                    display: "inline-block",
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    marginRight: 4,
                    background: st.color,
                  }}
                />
                {st.label}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Performance Trends */}
      <div
        style={{
          background: "#fff",
          border: "1px solid #dbe3ec",
          borderRadius: 6,
          padding: 12,
          marginBottom: 12,
        }}
      >
        <h4
          style={{
            margin: "0 0 8px",
            fontSize: 11,
            textTransform: "uppercase",
            color: "#334155",
          }}
        >
          Performance Trends ({rng} {machine.yearLabel})
        </h4>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
          {[
            ["MTBF (hrs)", activeSeries.map((r) => r.mtbf), machine.mtbfTarget, "#15803d", 0, `Target: ${machine.mtbfTarget} hrs`],
            ["MTTR (hrs)", activeSeries.map((r) => r.mttr), machine.mttrTarget, "#c2410c", 0, `Target ≤ ${machine.mttrTarget} hrs`],
            ["PM Adherence (%)", activeSeries.map((r) => r.pmPct), machine.pmTarget, "#0369a1", 100, `Target ≥ ${machine.pmTarget}%`],
            ["Maintenance Cost (k€)", activeSeries.map((r) => r.costKeur), machine.costTarget, "#7e22ce", 0, `Target ≤ ${machine.costTarget} k€`],
          ].map(([title, vals, tgt, col, ymax, lbl]) => (
            <div key={String(title)}>
              <div style={{ textAlign: "center", fontSize: 11, fontWeight: 700 }}>
                {title}
              </div>
              <MiniLineSvg
                vals={vals as number[]}
                labs={labs}
                tgt={tgt as number}
                col={col as string}
                ymax={ymax as number}
                lbl={lbl as string}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Top Downtime Causes + Action Focus */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 12,
          marginBottom: 12,
        }}
      >
        <div
          style={{
            background: "#fff",
            border: "1px solid #dbe3ec",
            borderRadius: 6,
            padding: 12,
          }}
        >
          <h4
            style={{
              margin: "0 0 8px",
              fontSize: 11,
              textTransform: "uppercase",
              color: "#334155",
            }}
          >
            Top Downtime Causes ({machine.yearLabel} YTD — {totalHours.toFixed(2)} hrs)
          </h4>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr>
                <th style={{ color: "#64748b", fontSize: 10, textAlign: "left", padding: 4 }}>Cause</th>
                <th style={{ color: "#64748b", fontSize: 10, textAlign: "left", padding: 4 }}>Downtime (hrs)</th>
                <th style={{ color: "#64748b", fontSize: 10, textAlign: "left", padding: 4 }}>% of Total</th>
                <th style={{ color: "#64748b", fontSize: 10, textAlign: "left", padding: 4 }}>Cum. %</th>
              </tr>
            </thead>
            <tbody>
              {activeCauses.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: 6, color: "#64748b" }}>
                    No downtime recorded
                  </td>
                </tr>
              ) : (
                activeCauses.slice(0, 5).map((c, i) => {
                  cum += c.hours;
                  return (
                    <tr key={c.name}>
                      <td style={{ padding: "5px 4px", borderTop: "1px solid #eef2f6", width: 90 }}>
                        {c.name}
                      </td>
                      <td style={{ padding: "5px 4px", borderTop: "1px solid #eef2f6", width: 200 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <div
                            style={{
                              height: 14,
                              width: Math.max(2, (maxCause ? c.hours / maxCause : 0) * 140),
                              background: BAR_COLORS[i % BAR_COLORS.length],
                            }}
                          />
                          <span>{c.hours.toFixed(2)}</span>
                        </div>
                      </td>
                      <td style={{ padding: "5px 4px", borderTop: "1px solid #eef2f6" }}>
                        {totalHours ? ((c.hours / totalHours) * 100).toFixed(1) : 0}%
                      </td>
                      <td style={{ padding: "5px 4px", borderTop: "1px solid #eef2f6" }}>
                        {totalHours ? ((cum / totalHours) * 100).toFixed(1) : 0}%
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div
          style={{
            background: "#fff",
            border: "1px solid #dbe3ec",
            borderRadius: 6,
            padding: 12,
          }}
        >
          <h4
            style={{
              margin: "0 0 8px",
              fontSize: 11,
              textTransform: "uppercase",
              color: "#334155",
            }}
          >
            Action Focus &amp; Plan
          </h4>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr>
                <th style={{ color: "#64748b", fontSize: 10, textAlign: "left", padding: 4 }}>Issue / Item</th>
                <th style={{ color: "#64748b", fontSize: 10, textAlign: "left", padding: 4 }}>Action</th>
                <th style={{ color: "#64748b", fontSize: 10, textAlign: "left", padding: 4 }}>Owner</th>
                <th style={{ color: "#64748b", fontSize: 10, textAlign: "left", padding: 4 }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {machine.actionPlans.map((a) => (
                <tr key={a.id}>
                  <td style={{ padding: "5px 4px", borderTop: "1px solid #eef2f6" }}>{a.issueItem}</td>
                  <td style={{ padding: "5px 4px", borderTop: "1px solid #eef2f6" }}>{a.actionText}</td>
                  <td style={{ padding: "5px 4px", borderTop: "1px solid #eef2f6" }}>{a.owner}</td>
                  <td
                    style={{
                      padding: "5px 4px",
                      borderTop: "1px solid #eef2f6",
                      color: statusColors[a.status] || "#334155",
                      fontWeight: 700,
                    }}
                  >
                    {a.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Row: Key Takeaways + Planned vs Emergency + Legend */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.2fr 1fr 1fr",
          gap: 12,
          marginBottom: 8,
        }}
      >
        <div
          style={{
            background: "#fff",
            border: "1px solid #dbe3ec",
            borderRadius: 6,
            padding: 12,
          }}
        >
          <h4 style={{ margin: "0 0 8px", fontSize: 11, textTransform: "uppercase", color: "#334155" }}>
            Key Takeaways
          </h4>
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11, lineHeight: 1.7 }}>
            {takeaways.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>

        <div
          style={{
            background: "#fff",
            border: "1px solid #dbe3ec",
            borderRadius: 6,
            padding: 12,
          }}
        >
          <h4 style={{ margin: "0 0 8px", fontSize: 11, textTransform: "uppercase", color: "#334155" }}>
            Planned vs Emergency Work
          </h4>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <svg width="110" height="110" viewBox="0 0 100 100">
              {pw >= 100 ? (
                <circle cx="50" cy="50" r="40" fill="none" stroke="#16a34a" strokeWidth="16" />
              ) : pw <= 0 ? (
                <circle cx="50" cy="50" r="40" fill="none" stroke="#dc2626" strokeWidth="16" />
              ) : (
                <>
                  {arc(0, ang, "#16a34a")}
                  {arc(ang, 360, "#dc2626")}
                </>
              )}
              <text x="50" y="54" textAnchor="middle" fontSize="14" fontWeight="700" fontFamily="Arial">
                {pw}%
              </text>
            </svg>
            <div style={{ fontSize: 11, lineHeight: 2 }}>
              <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", marginRight: 4, background: "#16a34a" }} />
              Planned Work: {pw}%
              <br />
              <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", marginRight: 4, background: "#dc2626" }} />
              Emergency Work: {ew}%
            </div>
          </div>
        </div>

        <div
          style={{
            background: "#fff",
            border: "1px solid #dbe3ec",
            borderRadius: 6,
            padding: 12,
          }}
        >
          <h4 style={{ margin: "0 0 8px", fontSize: 11, textTransform: "uppercase", color: "#334155" }}>
            Legend
          </h4>
          <div style={{ fontSize: 11, lineHeight: 2 }}>
            <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", marginRight: 4, background: "#16a34a" }} />
            <b>On Track</b> – Meeting or exceeding target
            <br />
            <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", marginRight: 4, background: "#d97706" }} />
            <b>Watch</b> – Within threshold / monitor
            <br />
            <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", marginRight: 4, background: "#dc2626" }} />
            <b>Action</b> – Below target / immediate focus
          </div>
        </div>
      </div>

      <div style={{ fontSize: 10, color: "#475569", padding: "2px 4px" }}>
        {machine.footerText}
      </div>
    </div>
  );
}

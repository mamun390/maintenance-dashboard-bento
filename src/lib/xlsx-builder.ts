import ExcelJS from "exceljs";
import {
  computeCausePareto,
  computeMonthlySeries,
} from "./kpi-engine";
import type { DowntimeCategory, MachineDetail } from "./types";

export async function buildMaintenanceWorkbook(
  machines: MachineDetail[],
  categories: DowntimeCategory[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Maintenance Dashboard V21";
  wb.created = new Date();

  const headerFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF14112E" },
  };
  const headerFont: Partial<ExcelJS.Font> = {
    bold: true,
    color: { argb: "FFFFFFFF" },
    name: "Calibri",
    size: 11,
  };
  const boldFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF1F5F9" },
  };
  const borderThin: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: "FFCBD5E1" } },
    left: { style: "thin", color: { argb: "FFCBD5E1" } },
    bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
    right: { style: "thin", color: { argb: "FFCBD5E1" } },
  };

  // 1. Summary Sheet
  const sumSheet = wb.addWorksheet("Summary", {
    views: [{ state: "frozen", xSplit: 2, ySplit: 2, topLeftCell: "C3" }],
  });
  const titleRow = sumSheet.addRow(["Summary — one row per active machine"]);
  titleRow.font = { bold: true, size: 13, color: { argb: "FF14112E" } };

  const sumHeaders = [
    "#",
    "Equipment",
    "Asset ID",
    "Area / Line",
    "Criticality",
    "Owner",
    "Year",
    "Run hrs (YTD)",
    "Breakdown hrs (YTD)",
    "Breakdowns (no.)",
    "MTBF avg (h)",
    "MTTR avg (h)",
    "MTBF target (h)",
    "MTTR target (h)",
    "PM avg %",
    "PM target %",
    "Cost avg k€",
    "Cost target k€",
    "OEE %",
    "OEE target %",
    "Planned work %",
    "Emergency work %",
    "Total downtime (h)",
    "Last saved",
  ];
  const hRow = sumSheet.addRow(sumHeaders);
  hRow.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.border = borderThin;
    cell.alignment = { vertical: "middle", wrapText: true };
  });

  machines.forEach((m, idx) => {
    const s = m.summary;
    const row = sumSheet.addRow([
      idx + 1,
      m.equipmentName,
      m.assetId,
      m.areaLine,
      m.criticality,
      m.owner,
      m.yearLabel,
      s.activeMonthCount ? s.runHrsYtd : "",
      s.activeMonthCount ? s.breakdownHrsYtd : "",
      s.activeMonthCount ? s.breakdownsCount : "",
      s.mtbfAvg || "",
      s.mttrAvg || "",
      m.mtbfTarget,
      m.mttrTarget,
      s.activeMonthCount ? s.pmAvg : "",
      m.pmTarget,
      s.activeMonthCount ? s.costAvg : "",
      m.costTarget,
      s.oeePct,
      m.oeeTarget,
      s.plannedWorkPct,
      s.emergencyWorkPct,
      s.totalDowntimeHrs,
      new Date(m.updatedAt).toLocaleString(),
    ]);
    row.eachCell((cell) => {
      cell.border = borderThin;
      cell.alignment = { vertical: "top", wrapText: true };
    });
  });

  sumSheet.columns.forEach((col) => {
    col.width = 16;
  });
  sumSheet.getColumn(1).width = 6;
  sumSheet.getColumn(2).width = 28;
  sumSheet.getColumn(3).width = 22;

  // 2. One Sheet Per Machine
  machines.forEach((m, idx) => {
    const safeName = `${idx + 1} ${m.equipmentName}`
      .replace(/[\\/?*[\]:]/g, "-")
      .slice(0, 31);
    const ws = wb.addWorksheet(safeName);

    const addBlock = (
      title: string,
      head: string[],
      rows: (string | number)[][],
      opts?: { boldFirst?: boolean; boldLast?: boolean }
    ) => {
      const t = ws.addRow([title]);
      t.font = { bold: true, size: 12, color: { argb: "FF14112E" } };
      const hr = ws.addRow(head);
      hr.eachCell((c) => {
        c.fill = headerFill;
        c.font = headerFont;
        c.border = borderThin;
      });
      rows.forEach((r, ri) => {
        const dr = ws.addRow(r);
        const isBoldLast = Boolean(opts?.boldLast && ri === rows.length - 1);
        dr.eachCell((c, ci) => {
          c.border = borderThin;
          if (isBoldLast) {
            c.fill = boldFill;
            c.font = { bold: true };
          } else if (opts?.boldFirst && ci === 1) {
            c.font = { bold: true };
          }
        });
      });
      ws.addRow([]);
    };

    addBlock(
      `Machine ${idx + 1} — ${m.equipmentName} — Machine Information`,
      ["Field", "Value"],
      [
        ["Dashboard title", m.title],
        ["Subtitle", m.subtitle],
        ["Badge text", m.badge],
        ["Equipment name", m.equipmentName],
        ["Asset ID", m.assetId],
        ["Equipment type", m.equipmentType],
        ["Area / Line", m.areaLine],
        ["Criticality", m.criticality],
        ["Owner", m.owner],
        ["Year label", m.yearLabel],
        ["Data source footer", m.footerText],
      ],
      { boldFirst: true }
    );

    addBlock(
      "Targets & Work Ratio",
      ["Field", "Value"],
      [
        ["MTBF target (h)", m.mtbfTarget],
        ["MTTR target (h)", m.mttrTarget],
        ["PM adherence target (%)", m.pmTarget],
        ["Cost target (k€)", m.costTarget],
        ["OEE target (%)", m.oeeTarget],
        ["OEE (%) — manual entry", m.oeeManual !== null ? m.oeeManual : "(auto)"],
        ["Planned work (%)", m.plannedWorkPct],
        ["Emergency work (%)", Number((100 - m.plannedWorkPct).toFixed(1))],
      ],
      { boldFirst: true }
    );

    const series = computeMonthlySeries(m.monthly);
    const monRows: (string | number)[][] = series.map((r) => [
      r.label,
      r.runHrs,
      r.ef,
      r.ef ? r.mtbf : "",
      r.breakdownHrs,
      r.ef ? r.mttr : "",
      r.pmPct,
      r.costKeur,
    ]);
    monRows.push([
      "YTD (PM & Cost = avg)",
      m.summary.runHrsYtd,
      series.reduce((a, r) => a + r.ef, 0),
      m.summary.mtbfAvg || "",
      m.summary.breakdownHrsYtd,
      m.summary.mttrAvg || "",
      m.summary.pmAvg,
      m.summary.costAvg,
    ]);
    addBlock(
      "Monthly Data",
      ["Month", "Run hrs", "Freq (eff)", "MTBF (h)", "Breakdown hrs", "MTTR (h)", "PM %", "Cost k€"],
      monRows,
      { boldLast: true }
    );

    const dtRows: (string | number)[][] = m.downtimeEvents.length
      ? m.downtimeEvents.map((e) => [
          e.eventDate || "",
          e.reason,
          e.categoryName,
          e.breakdownHrs,
        ])
      : [["(no entries)", "", "", ""]];
    addBlock("Downtime Log", ["Date", "Reason", "Category", "B. Hour (hrs)"], dtRows);

    const { all, totalHours } = computeCausePareto(m.downtimeEvents, categories);
    const causeRows: (string | number)[][] = all.map((c) => [
      c.name,
      c.hours,
      c.pctOfTotal,
    ]);
    causeRows.push(["Total", totalHours, totalHours > 0 ? 100 : 0]);
    addBlock(
      "Downtime by Cause (Auto-Calculated)",
      ["Cause (fixed list)", "Hours", "% of total"],
      causeRows,
      { boldLast: true }
    );

    const actRows: (string | number)[][] = m.actionPlans.length
      ? m.actionPlans.map((a) => [a.issueItem, a.actionText, a.owner, a.status])
      : [["(no entries)", "", "", ""]];
    addBlock("Action Focus & Plan", ["Issue / Item", "Action", "Owner", "Status"], actRows);

    ws.columns.forEach((col) => {
      col.width = 20;
    });
    ws.getColumn(1).width = 24;
    ws.getColumn(2).width = 34;
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

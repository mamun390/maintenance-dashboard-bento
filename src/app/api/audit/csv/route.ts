import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";

function csvQuote(v: unknown): string {
  return `"${String(v ?? "").replace(/"/g, '""')}"`;
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth("users");
  if ("response" in auth) return auth.response;
  const sp = req.nextUrl.searchParams;
  const logs = await dataStore.listAuditLogs({
    user: sp.get("user") || undefined,
    action: sp.get("action") || undefined,
    machineLabel: sp.get("machine") || undefined,
    q: sp.get("q") || undefined,
  });

  const rows = [
    ["Time", "User", "Name", "Level", "Action", "Machine", "Details", "Changes"],
    ...logs.map((e) => [
      new Date(e.occurredAt).toISOString().replace("T", " ").slice(0, 19),
      e.actorLoginId,
      e.actorName,
      e.actorRole,
      e.action,
      e.machineLabel,
      e.details,
      (e.changes ?? []).join(" | "),
    ]),
  ];

  const csv = "\ufeff" + rows.map((r) => r.map(csvQuote).join(",")).join("\r\n");
  const dateStr = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="maintenance-history-${dateStr}.csv"`,
    },
  });
}

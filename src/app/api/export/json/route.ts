import { requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";
import { hasPermission } from "@/lib/kpi-engine";

export async function GET() {
  const auth = await requireAuth("export");
  if ("response" in auth) return auth.response;
  const snap = await dataStore.exportV20Snapshot(hasPermission(auth.user.role, "users"));
  const dateStr = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(snap), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="maintenance-dashboard-data-${dateStr}.json"`,
    },
  });
}

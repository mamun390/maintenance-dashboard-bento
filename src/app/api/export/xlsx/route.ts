import { requireAuth } from "@/lib/api-auth";
import { dataStore } from "@/lib/data-store";
import { buildMaintenanceWorkbook } from "@/lib/xlsx-builder";

export async function GET() {
  const auth = await requireAuth("export");
  if ("response" in auth) return auth.response;
  const [machines, categories] = await Promise.all([
    dataStore.listAllMachineDetails(),
    dataStore.listCategories(),
  ]);
  const buffer = await buildMaintenanceWorkbook(machines, categories);
  const dateStr = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="maintenance-data-sheet-${dateStr}.xlsx"`,
    },
  });
}

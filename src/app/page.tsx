import { DashboardShell } from "@/components/DashboardShell";
import { getServerSession } from "@/lib/auth-crypto";
import { dataStore } from "@/lib/data-store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getServerSession();
  const initialUser = session
    ? {
        id: session.id,
        loginId: session.loginId,
        fullName: session.fullName,
        role: session.role,
      }
    : null;

  return (
    <DashboardShell
      initialUser={initialUser}
      initialMode={dataStore.mode()}
    />
  );
}

import { requireStore } from "@/lib/auth";
import { StaffShell } from "@/components/staff/nav";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const { store, role, email } = await requireStore();
  return (
    <StaffShell storeName={store.name} role={role} email={email}>
      {children}
    </StaffShell>
  );
}

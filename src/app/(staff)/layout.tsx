import { requireStore } from "@/lib/auth";
import { one } from "@/lib/db";
import { StaffNav } from "@/components/staff/nav";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const { store, role, email } = await requireStore();
  const low = await one<{ n: number }>("select count(*)::int n from ingredients where store_id = $1 and current_stock <= min_stock", [store.id]);
  return (
    <div className="flex min-h-dvh flex-col bg-stone-100 md:flex-row">
      <StaffNav storeName={store.name} role={role} email={email} lowStock={low?.n ?? 0} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

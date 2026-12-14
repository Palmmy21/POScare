import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { canManage, requireStore } from "@/lib/auth";
import { isLocalDb, query } from "@/lib/db";
import { slipProvider } from "@/lib/slip-verify";
import { listStaff } from "@/actions/staff";
import SettingsScreen from "./settings-screen";

export const metadata = { title: "ตั้งค่า" };

export default async function SettingsPage() {
  const { store, role } = await requireStore();
  if (!canManage(role)) redirect("/pos");
  const h = await headers();
  const tables = await query<{ name: string }>("select name from dining_tables where store_id = $1 and is_active order by sort_order, name", [store.id]);
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  return (
    <SettingsScreen
      store={{ name: store.name, slug: store.slug, promptpay_id: store.promptpay_id ?? "", order_prefix: store.order_prefix, qr_payment_mode: store.qr_payment_mode, hasApiKey: !!store.api_key_hash }}
      tableNames={tables.map((t) => t.name)}
      baseUrl={base}
      isOwner={role === "owner"}
      localDb={isLocalDb()}
      slipAuto={!!slipProvider()}
      staff={await listStaff()}
    />
  );
}

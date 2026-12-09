import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { canManage, requireStore } from "@/lib/auth";
import { isLocalDb } from "@/lib/db";
import SettingsScreen from "./settings-screen";

export const metadata = { title: "ตั้งค่า" };

export default async function SettingsPage() {
  const { store, role } = await requireStore();
  if (!canManage(role)) redirect("/pos");
  const h = await headers();
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  return (
    <SettingsScreen
      store={{ name: store.name, slug: store.slug, promptpay_id: store.promptpay_id ?? "", order_prefix: store.order_prefix, hasApiKey: !!store.api_key_hash }}
      baseUrl={base}
      isOwner={role === "owner"}
      localDb={isLocalDb()}
    />
  );
}

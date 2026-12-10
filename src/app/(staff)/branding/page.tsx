import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { canManage, requireStore } from "@/lib/auth";
import { query } from "@/lib/db";
import { parseQrDesign, parseTheme } from "@/lib/theme";
import BrandingScreen from "./branding-screen";

export const metadata = { title: "แบรนด์ & QR" };

export default async function BrandingPage({ searchParams }: { searchParams: Promise<{ table?: string }> }) {
  const { table } = await searchParams;
  const { store, role } = await requireStore();
  if (!canManage(role)) redirect("/pos");
  const h = await headers();
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const tables = await query<{ id: string; name: string; zone: string | null }>(
    "select id, name, zone from dining_tables where store_id = $1 and is_active order by sort_order, name",
    [store.id],
  );
  return (
    <BrandingScreen
      store={{ name: store.name, slug: store.slug }}
      menuUrl={`${base}/s/${store.slug}`}
      initialTheme={parseTheme(store.theme)}
      initialLogo={store.logo_url}
      initialQr={parseQrDesign(store.qr_design)}
      tables={tables}
      focusTable={tables.some((t) => t.id === table) ? table! : null}
    />
  );
}

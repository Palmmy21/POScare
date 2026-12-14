import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { one, rpc } from "@/lib/db";
import type { PublicMenu } from "@/lib/types";
import CustomerMenu from "./customer-menu";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string; mode?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const menu = await rpc<PublicMenu | null>("get_public_menu", { p_slug: (await params).slug });
  return { title: menu ? `สั่งอาหาร · ${menu.store.name}` : "ไม่พบร้าน" };
}

export default async function StoreMenuPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { t, mode } = await searchParams;
  const online = mode === "online";
  const menu = await rpc<PublicMenu | null>("get_public_menu", { p_slug: slug });
  if (!menu) notFound();
  return <CustomerMenu menu={menu} table={online ? null : await resolveTable(slug, t)} online={online} />;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Table QR codes carry the table id, so they keep working after a table is renamed.
 *  Older printed codes carry the name; any other text is used as-is (e.g. "กลับบ้าน"). */
async function resolveTable(slug: string, t: string | undefined): Promise<string | null> {
  if (!t) return null;
  if (!UUID.test(t)) return t.slice(0, 30);
  const row = await one<{ name: string }>(
    "select t.name from dining_tables t join stores s on s.id = t.store_id where t.id = $1 and s.slug = $2 and t.is_active",
    [t, slug.toLowerCase()],
  );
  return row?.name ?? null;
}

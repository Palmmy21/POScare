import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { rpc } from "@/lib/db";
import type { PublicMenu } from "@/lib/types";
import CustomerMenu from "./customer-menu";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ t?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const menu = await rpc<PublicMenu | null>("get_public_menu", { p_slug: (await params).slug });
  return { title: menu ? `สั่งอาหาร · ${menu.store.name}` : "ไม่พบร้าน" };
}

export default async function StoreMenuPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { t } = await searchParams;
  const menu = await rpc<PublicMenu | null>("get_public_menu", { p_slug: slug });
  if (!menu) notFound();
  return <CustomerMenu menu={menu} table={t?.slice(0, 30) ?? null} />;
}

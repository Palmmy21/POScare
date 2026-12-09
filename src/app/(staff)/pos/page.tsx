import { requireStore } from "@/lib/auth";
import { query, rpc } from "@/lib/db";
import type { PublicMenu } from "@/lib/types";
import PosScreen from "./pos-screen";

export const metadata = { title: "ขายหน้าร้าน" };

export default async function PosPage() {
  const { store } = await requireStore();
  const [menu, low] = await Promise.all([
    rpc<PublicMenu>("get_public_menu", { p_slug: store.slug }),
    query<{ name: string; current_stock: number; unit: string }>(
      "select name, current_stock::float8, unit from ingredients where store_id = $1 and current_stock <= min_stock order by current_stock / nullif(min_stock, 0)",
      [store.id],
    ),
  ]);
  return <PosScreen menu={menu} promptpayId={store.promptpay_id} lowStock={low} />;
}

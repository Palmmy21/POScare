import { requireStore } from "@/lib/auth";
import { query, rpc } from "@/lib/db";
import type { PublicMenu } from "@/lib/types";
import PosScreen from "./pos-screen";

export const metadata = { title: "ขายหน้าร้าน" };

export default async function PosPage({ searchParams }: { searchParams: Promise<{ table?: string }> }) {
  const { store } = await requireStore();
  const { table } = await searchParams;
  const [menu, low, tables] = await Promise.all([
    rpc<PublicMenu>("get_public_menu", { p_slug: store.slug }),
    query<{ name: string; current_stock: number; unit: string }>(
      "select name, current_stock::float8, unit from ingredients where store_id = $1 and current_stock <= min_stock order by current_stock / nullif(min_stock, 0)",
      [store.id],
    ),
    query<{ id: string; name: string; zone: string; busy: boolean }>(
      `select t.id, t.name, t.zone,
              exists (select 1 from orders o where o.table_id = t.id and o.status <> 'CANCELLED' and (o.paid_at is null or o.status <> 'COMPLETED')) busy
         from dining_tables t where t.store_id = $1 and t.is_active order by t.sort_order, t.name`,
      [store.id],
    ),
  ]);
  return (
    <PosScreen
      menu={menu}
      promptpayId={store.promptpay_id}
      lowStock={low}
      tables={tables.map(({ id, name, zone }) => ({ id, name, zone }))}
      busyTables={tables.filter((t) => t.busy).map((t) => t.id)}
      initialTable={table ?? null}
    />
  );
}

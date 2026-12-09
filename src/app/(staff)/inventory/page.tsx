import { canManage, requireStore } from "@/lib/auth";
import { query } from "@/lib/db";
import type { Ingredient } from "@/lib/types";
import InventoryScreen from "./inventory-screen";

export const metadata = { title: "คลังวัตถุดิบ" };

export default async function InventoryPage() {
  const { store, role } = await requireStore();
  const rows = await query<Ingredient & { used_14d: number; recipe_count: number }>(
    `select i.id, i.store_id, i.name, i.unit, i.current_stock::float8, i.min_stock::float8, i.cost_per_unit::float8,
            coalesce((select sum(-l.change_amount) from stock_logs l
                       where l.ingredient_id = i.id and l.type in ('SALE','VOID') and l.created_at >= now() - interval '14 days'), 0)::float8 as used_14d,
            (select count(*)::int from recipes r where r.ingredient_id = i.id) as recipe_count
       from ingredients i where i.store_id = $1 order by i.name`,
    [store.id],
  );
  return <InventoryScreen ingredients={rows} canEdit={canManage(role)} />;
}

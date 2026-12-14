import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireStore } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Every table of this store, as one JSON file. Owner only. Menu pictures are left out (they are large). */
const TABLES = [
  "categories", "products", "product_sizes", "ingredients", "recipes", "size_recipes",
  "modifier_groups", "modifiers", "modifier_recipes", "product_modifier_groups",
  "dining_tables", "customers", "orders", "order_items", "payment_slips", "stock_logs", "expenses",
] as const;

export async function GET() {
  const { store, role } = await requireStore();
  if (role !== "owner") return NextResponse.json({ error: "owner only" }, { status: 403 });

  const data: Record<string, unknown[]> = {};
  for (const t of TABLES) data[t] = await query(`select * from ${t} where store_id = $1`, [store.id]);
  const [info] = await query(
    "select id, name, slug, promptpay_id, order_prefix, timezone, qr_payment_mode, theme, logo_url, qr_design, created_at from stores where id = $1",
    [store.id],
  );
  const body = JSON.stringify({ format: "carevix-export-v1", exported_at: new Date().toISOString(), store: info, tables: data });
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="carevix-${store.slug}-${day}.json"`,
      "cache-control": "no-store",
    },
  });
}
